<script lang="ts">
  import { onMount, tick, untrack } from 'svelte';
  import { coachAnswer, coachBuild, coachCancel, coachChoose, coachInterpret, coachOpen, coachPractice, coachSamples, coachSave, getSession, listSessions, onCoachProgress, onCoachResult, retrySummaryModel } from '../api';
  import { Button, ChatBubble, ChatComposer, ChevronDown, DiffView, Doc, Menu, Popover, ProgressBar, ReplyBar, ReplyChips, SegmentedControl, Sheet, Sparkles } from '../ui';
  import { appendDictation, createCoachVoice } from '../coach-voice.svelte';
  import { exampleError, readExample } from '../coach-example';
  import type { CoachTarget } from '../coach-context';
  import type { Check } from '../types/Check';
  import type { CoachAvailability } from '../types/CoachAvailability';
  import type { CoachDraft } from '../types/CoachDraft';
  import type { CoachQuestion } from '../types/CoachQuestion';
  import type { CoachResult } from '../types/CoachResult';
  import type { CoachSample } from '../types/CoachSample';
  import type { PracticeNote } from '../types/PracticeNote';
  import type { PromptList } from '../types/PromptList';
  import type { SessionListItem } from '../types/SessionListItem';

  let { target, availability, onClose, onSaved, onDraft }: {
    target: CoachTarget;
    availability: CoachAvailability | null;
    onClose: () => void;
    onSaved: (list: PromptList) => void;
    onDraft: (id: string) => boolean;
  } = $props();

  let transcript = $state<HTMLDivElement>();
  let step = $state(untrack(() => target.styleId ? 2 : 1));
  let draft = $state<CoachDraft | null>(null);
  let ready = $state(false);
  let example = $state(untrack(() => target.exampleText ?? ''));
  let samples = $state<CoachSample[] | null>(null);
  let showSamples = $state(false);
  let loadingFile = $state(false);
  let sessions = $state<SessionListItem[] | null>(null);
  let showSessions = $state(false);
  let listingSessions = false;
  let loadingSession = $state(false);
  let loadingExample = $derived(loadingFile || loadingSession);
  let name = $state('');
  let useNext = $state(true);
  let error = $state('');
  let work = $state<'opening' | 'reading' | 'writing' | 'reply' | 'choosing' | 'saving' | null>('opening');
  let attempt = $state(0);
  let messages = $state<(
    | { side: 'coach' | 'person' | 'status'; text: string }
    | { side: 'description'; sections: string[]; length: string; voice: string }
  )[]>([]);
  let reply = $state('');
  let clarify = $state<CoachQuestion | null>(null);
  let options = $state<string[]>([]);
  let contrast = $state('Changes');
  const comparisonOptions = ['Changes', 'Before', 'After'].map((label) => ({ value: label, label }));
  let confirmStop = $state(false);
  let lastFocus: HTMLElement | null = null;
  let disposed = false;
  let committed = false;

  const suggestions = [
    'Shorter', 'One sentence per section', 'Include an exact quote when available',
    'Add a section', 'Remove a section', 'Make a section optional',
  ];
  // "Shorter" matches the design; its spoken name, and the request it sends, stay the fuller one.
  const chipNames: Record<string, string> = { Shorter: 'Make it shorter' };
  const checkNames: Record<Check, string> = {
    sectionsPresent: 'required sections', noRepeats: 'repeated headings',
    optionalOmission: 'optional sections', length: 'section length',
    exactQuotes: 'exact quotes', quoteAttribution: 'who said each quote',
    noNames: 'personal names', pronouns: 'pronouns', noPreamble: 'opening text',
  };

  let blocked = $derived(!availability || availability.reason !== null);
  let question = $derived(draft?.question ?? clarify);
  let note = $derived(draft?.note ?? null);
  let proposal = $derived(draft?.proposal ?? null);
  let canContinue = $derived(note && !work && !blocked && !proposal && (!draft?.isAdjustment || draft.acceptedChange));
  let pasteArea = $state<HTMLTextAreaElement>();
  let stepTitle = $state<HTMLHeadingElement>();
  let fileInput = $state<HTMLInputElement>();
  let nameInput = $state<HTMLInputElement>();
  const saveForm = $props.id();
  const voiceDisabled = $derived(step !== 2 || !!proposal || blocked || !!work || (!question && !note));
  const voice = createCoachVoice({
    isDisabled: () => voiceDisabled,
    onTranscript: (text) => { reply = appendDictation(reply, text, 500); },
  });

  $effect(() => {
    if (voiceDisabled) untrack(voice.cancel);
  });

  // The event can arrive before the launch request resolves, especially with a fake engine.
  onMount(() => {
    const progress = onCoachProgress((event) => {
      if (event.draftId !== draft?.id || disposed) return;
      attempt = event.attempt;
    });
    const result = onCoachResult(finishPractice);
    void Promise.all([progress, result]).then(open).catch(() => {
      if (!disposed) {
        work = null;
        error = 'I couldn’t open the coach. Close it and try again.';
      }
    });

    return () => {
      disposed = true;
      voice.cancel();
      void progress.then((remove) => remove()).catch(() => {});
      void result.then((remove) => remove()).catch(() => {});
      if (draft && !committed) void coachCancel(draft.id).catch(() => {});
    };
  });

  async function open() {
    const opened = await coachOpen(target.styleId ?? null);
    if (disposed || !onDraft(opened.id)) {
      void coachCancel(opened.id).catch(() => {});
      return;
    }
    draft = opened;
    name = opened.name;
    ready = true;
    work = null;
    if (opened.isAdjustment) {
      await practice();
    } else {
      await tick();
      if (!confirmStop) pasteArea?.focus();
    }
  }

  function say(text: string, side: 'coach' | 'person' | 'status' = 'coach') {
    messages.push({ text, side });
  }

  $effect(() => {
    if (messages.length || work) {
      void tick().then(() => { if (transcript) transcript.scrollTop = transcript.scrollHeight; });
    }
  });

  async function loadSamples() {
    showSessions = false;
    showSamples = true;
    if (samples) return;
    try { samples = await coachSamples(); }
    catch {
      if (!disposed) {
        showSamples = false;
        error = 'I couldn’t open the sample notes. Try again.';
      }
    }
  }

  async function loadSessions() {
    showSamples = false;
    showSessions = true;
    if (sessions || listingSessions) return;
    listingSessions = true;
    error = '';
    try {
      const items = await listSessions();
      if (!disposed) sessions = items.filter((item) => item.status === 'done' && item.snippet !== 'No summary available');
    } catch {
      if (!disposed && showSessions) {
        showSessions = false;
        error = 'I couldn’t open the past sessions. Try again.';
      }
    } finally {
      listingSessions = false;
    }
  }

  function sessionLabel(item: SessionListItem) {
    const date = new Date(item.createdAt);
    const day = date.toDateString() === new Date().toDateString()
      ? 'Today' : date.toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
    return `${item.title.trim() || 'Untitled session'} · ${day}`;
  }

  async function loadSession(id: string) {
    if (loadingExample || work) return;
    loadingSession = true;
    error = '';
    try {
      const full = await getSession(id);
      if (disposed) return;
      if (!full?.summary.trim()) {
        error = 'That session doesn’t have a saved note yet.';
        return;
      }
      example = full.summary;
    } catch {
      if (!disposed) error = 'I couldn’t open that session. Try again.';
    } finally {
      loadingSession = false;
    }
    await tick();
    if (!disposed && !confirmStop && !error) pasteArea?.focus();
  }

  async function loadFile(input: HTMLInputElement) {
    const file = input.files?.[0];
    input.value = '';
    if (!file || loadingSession) return;
    loadingFile = true;
    error = '';
    try {
      const text = await readExample(file);
      if (!disposed) example = text;
    } catch (problem) {
      if (!disposed) error = problem instanceof Error ? problem.message : 'I couldn’t read that file.';
    } finally {
      loadingFile = false;
    }
  }

  function describe(current: CoachDraft) {
    const spec = current.spec;
    if (!spec) return;
    const range = spec.sentenceMin === spec.sentenceMax ? spec.sentenceMin : `${spec.sentenceMin}–${spec.sentenceMax}`;
    messages.push({
      side: 'description',
      sections: spec.sections.map((section) => section.heading),
      length: `${range} ${range === 1 ? 'sentence' : 'sentences'}`,
      voice: spec.voice === 'clinicianFirstPerson' ? 'write from the clinician’s perspective' : 'write in third person',
    });
  }

  function ask(current: CoachQuestion | null | undefined) {
    if (current) say(current.text);
  }

  async function build() {
    if (!draft || work || blocked || loadingExample) return;
    error = exampleError(example) ?? '';
    if (error) return;
    work = 'reading';
    step = 2;
    await tick();
    if (!confirmStop) stepTitle?.focus();
    if (disposed) return;
    try {
      // Keep the progress cue readable when local extraction finishes almost instantly.
      // Debug builds leave extra time for Accessibility discovery and window capture.
      const minimumReadingMs = import.meta.env.DEV ? 4000 : 1600;
      const [built] = await Promise.all([
        coachBuild(example, draft.id),
        new Promise((resolve) => setTimeout(resolve, minimumReadingMs)),
      ]);
      if (disposed) return;
      draft = built;
      example = '';
      describe(built);
      if (built.question) say('A few quick questions, then I’ll write a practice note.');
      ask(built.question);
      work = null;
      if (!built.question) await practice();
    } catch (problem) {
      if (disposed) return;
      work = null;
      step = 1;
      error = String(problem);
    }
  }

  async function practice() {
    if (!draft) return;
    work = 'writing';
    error = '';
    attempt = 0;
    try { await coachPractice(draft.id); }
    catch (problem) {
      if (disposed) return;
      error = String(problem);
      work = null;
    }
  }

  function reportFormatting(result: PracticeNote) {
    say(`Matches your style: ${result.passed} of ${result.total} formatting checks passed.${result.failed.length ? ` Needs another look: ${result.failed.map((check) => checkNames[check]).join(', ')}.` : ''}`);
  }

  function finishPractice(result: CoachResult) {
    if (disposed || draft?.id !== result.draft.id) return;
    draft = result.draft;
    work = null;
    if (result.error) {
      error = result.error;
      return;
    }
    if (draft.note && !draft.proposal && !messages.some((message) => message.side === 'status')) {
      say('Practice note ready', 'status');
    }
    if (draft.proposal) {
      contrast = 'Changes';
      say(draft.proposal.change);
      reportFormatting(draft.proposal.note);
      say('Which version would you like to keep?');
    } else if (draft.note) {
      reportFormatting(draft.note);
      say(draft.isAdjustment ? 'What would you like to change?' : 'Anything you’d like different?');
    }
  }

  async function respond(answer: string | null) {
    if (!draft || blocked || work || proposal) return;
    const exampleQuestion = draft.question;
    const message = answer?.trim() ?? null;
    if (message === '' || (message === null && !exampleQuestion)) return;
    voice.cancel();
    voice.clearError();
    work = 'reply';
    attempt = 0;
    error = '';
    clarify = null;
    options = [];
    reply = '';
    try {
      if (exampleQuestion) {
        const received = await coachAnswer(draft.id, message);
        if (disposed || received.kind !== 'answer') return;
        say(message ?? 'Skip, use your best guess', 'person');
        draft = received.draft;
        say(received.message);
        ask(draft.question);
        work = null;
        if (!draft.question) await practice();
        return;
      }
      say(message!, 'person');
      // Mark the job as writing before calling Rust so that a fast result wins.
      work = 'writing';
      const received = await coachInterpret(draft.id, message!);
      if (disposed) return;
      if (received.kind === 'writing') return;
      work = null;
      if (received.kind === 'question') {
        clarify = received.question;
        ask(clarify);
      } else if (received.kind === 'unsupported') {
        options = received.suggestions;
        say('I can change length, quotes and sections. Try one of these.');
      }
    } catch (problem) {
      if (disposed) return;
      work = null;
      error = String(problem);
      reply = message ?? '';
    }
  }

  async function choose(useThis: boolean) {
    if (!draft || !proposal || blocked || work) return;
    work = 'choosing';
    error = '';
    try {
      const chosen = await coachChoose(draft.id, proposal.id, useThis);
      if (disposed) return;
      draft = chosen;
      say(useThis ? 'Use This' : 'Keep the Old One', 'person');
      say(useThis ? 'Done. I’ll use that change. Anything else?' : 'I’ll keep the earlier version. Anything else?');
    } catch (problem) { if (!disposed) error = String(problem); }
    finally { if (!disposed) work = null; }
  }

  async function continueToSave() {
    if (!canContinue) return;
    step = 3;
    error = '';
    await tick();
    nameInput?.focus();
  }

  async function save() {
    if (!draft || blocked || work || !name.trim()) return;
    work = 'saving';
    error = '';
    try {
      const saved = await coachSave(draft.id, name, useNext);
      if (disposed) return;
      committed = true;
      onSaved(saved);
    } catch (problem) {
      if (disposed) return;
      error = String(problem);
      work = null;
    }
  }

  async function toggleCancel() {
    if (work === 'saving') return;
    if (!confirmStop && step === 1 && !loadingExample && example.trim() === (target.exampleText ?? '').trim()) {
      onClose();
      return;
    }
    if (confirmStop) {
      confirmStop = false;
      await tick();
      if (lastFocus?.isConnected) lastFocus.focus();
      else stepTitle?.focus();
    } else {
      lastFocus = document.activeElement instanceof HTMLElement ? document.activeElement : null;
      confirmStop = true;
    }
  }

  let headings = $derived(draft?.spec?.sections.map((section) => section.heading) ?? []);

  function startsCoachRun(index: number) {
    const previous = messages[index - 1]?.side;
    return previous !== 'coach' && previous !== 'description';
  }
  let showingChanges = $derived(!!proposal && contrast === 'Changes');
</script>

<Sheet class="note-coach-sheet" label="Note Style Coach" open onCancel={toggleCancel}>
  <div class="sheet">
      <ol class="steps" aria-label="Steps">
        {#each ['Your example note', 'Check and adjust', 'Save'] as label, i (label)}
          <li aria-current={step === i + 1 ? 'step' : undefined} class:complete={step > i + 1}>
            <span aria-hidden="true"></span>{label}
          </li>
        {/each}
      </ol>
      {#if step === 1}
        <div class="intake">
          <div>
            <h2 bind:this={stepTitle} tabindex="-1">Start from a note you like</h2>
            <p>Paste a note written the way you want your notes to read. Scribular copies its layout, not its content.</p>
          </div>
          <textarea bind:this={pasteArea} bind:value={example} aria-label="Example note" disabled={!ready || loadingExample} placeholder="Paste an example note…"></textarea>
          <div class="input-actions">
            <input type="file" hidden bind:this={fileInput} accept=".txt,.md" disabled={!ready || loadingExample} onchange={(event) => void loadFile(event.currentTarget)} />
            <Button class="intake-button" disabled={!ready || loadingExample} onclick={() => fileInput?.click()}><Doc size={16} /> Open File…</Button>
            <div class="sample-action">
              <Button class="intake-button" aria-haspopup="menu" aria-expanded={showSamples && !!samples} disabled={!ready || loadingExample}
                onclick={() => showSamples ? (showSamples = false) : void loadSamples()}>Use an Example Note <ChevronDown size={14} /></Button>
              <Popover open={showSamples && !!samples} class="sample-menu">
                <Menu label="Fictional sample notes" items={(samples ?? []).map((sample) => ({
                  label: sample.name,
                  action: () => { example = sample.text; error = ''; pasteArea?.focus(); },
                }))} onDismiss={() => (showSamples = false)} />
              </Popover>
            </div>
            <div class="sample-action">
              <Button class="intake-button" aria-haspopup="menu" aria-expanded={showSessions && !!sessions} disabled={!ready || loadingExample}
                onclick={() => showSessions ? (showSessions = false) : void loadSessions()}>Use a Past Session <ChevronDown size={14} /></Button>
              <Popover open={showSessions && !!sessions} class="sample-menu">
                <div class="past-session-list">
                  <Menu label="Past sessions with notes" items={sessions?.length ? sessions.map((item) => ({
                    label: sessionLabel(item),
                    action: () => void loadSession(item.id),
                  })) : [{ label: 'No past sessions with notes yet', disabled: true, action: () => {} }]}
                    onDismiss={() => (showSessions = false)} />
                </div>
              </Popover>
            </div>
          </div>
        </div>
      {:else if step === 2}
        <h2 class:sr-only={!target.styleId} class="adjust-title" bind:this={stepTitle} tabindex="-1">
          {target.styleId && ready ? `Adjust “${draft?.name}”` : 'Check and adjust'}
        </h2>
        <div class="preview">
          <section class="conversation" aria-label="Coach conversation">
            <div class="messages" role="log" aria-live="polite" aria-label="Coach messages" bind:this={transcript}>
              <div class="thread">
                {#each messages as message, index}
                  {#if message.side === 'status'}
                    <div class="ready" role="status"><span aria-hidden="true">✓</span> {message.text}</div>
                  {:else if message.side === 'description'}
                    <ChatBubble showLabel={startsCoachRun(index)}>I found <strong>{message.sections.length} {message.sections.length === 1 ? 'section' : 'sections'}</strong> ({message.sections.join(', ')}). I’ll use <strong>{message.length}</strong> per section and {message.voice}.</ChatBubble>
                  {:else}
                    <ChatBubble side={message.side} showLabel={startsCoachRun(index)}>{message.text}</ChatBubble>
                  {/if}
                {/each}
                {#if work === 'opening' || work === 'reading' || work === 'writing'}
                  <ChatBubble showLabel={startsCoachRun(messages.length)}>
                    <div class="progress" role="status">
                      <span>{work === 'reading' ? 'Thanks. I’m reading your example note to see how it’s laid out.' : work === 'opening' ? 'Opening your style…' : 'I’m writing your practice note.'}</span>
                      <ProgressBar aria-label={work === 'reading' ? 'Reading your example' : 'Preparing your practice note'} max={3} value={attempt || undefined} />
                      <span class="progress-detail">
                        {#if work === 'reading'}Reading your example…
                        {:else if work === 'writing'}{attempt > 0 ? `${attempt} of 3 · ` : ''}Writing your practice note… This can take a minute or two.
                        {:else}Loading your saved style…{/if}
                      </span>
                    </div>
                  </ChatBubble>
                {/if}
              </div>
            </div>
            {#if proposal}
              <ReplyBar label="Choose one:">
                <Button class="keep-reply" disabled={blocked || !!work} onclick={() => void choose(false)}>Keep the Old One</Button>
                <Button variant="primary" disabled={blocked || !!work} onclick={() => void choose(true)}>Use This</Button>
              </ReplyBar>
            {:else}
              {#if !work && (question || note)}
                <div class="answers">
                  <ReplyChips options={question?.options ?? (options.length ? options : suggestions)} names={chipNames} disabled={blocked}
                    onReply={(answer) => void respond(chipNames[answer] ?? answer)} skipLabel="Skip, use your best guess"
                    onSkip={question?.allowSkip ? () => void respond(null) : undefined} />
                </div>
              {/if}
              {#if draft?.spec && !question && !note && !work}
                <Button disabled={blocked} onclick={practice}>Try writing the practice note again</Button>
              {/if}
              <ChatComposer bind:value={reply} label="Reply to the coach" maxlength={500}
                placeholder={work === 'reading' ? 'The coach is reading your example…' : question ? 'Or type your own answer…' : note ? 'What would you like different?' : 'You can ask for changes once the note is ready'}
                disabled={voiceDisabled} oninput={voice.clearError}
                voiceState={voice.status} voiceBars={voice.bars} voiceError={voice.error} onVoiceToggle={voice.toggle} onVoiceCancel={voice.cancel}
                onSend={(answer) => void respond(answer)} />
            {/if}
          </section>
          <section class="practice-note" aria-label="Practice note">
            <SegmentedControl label="Compare the notes" options={comparisonOptions}
              bind:value={contrast} disabled={!proposal || !!work} fullWidth />
            <div class="paper" class:marked={showingChanges} class:empty={!note}>
              {#if proposal && showingChanges}
                <DiffView before={note?.text ?? ''} after={proposal.note.text} {headings} />
              {:else if note}
                <DiffView after={proposal && contrast === 'After' ? proposal.note.text : note.text} {headings} />
              {:else}
                <div class="placeholder">
                  <div class="skeleton" aria-hidden="true"><i></i><i></i><i></i><i></i><i></i><i></i></div>
                  <strong>Your practice note will appear here {work === 'writing' || target.styleId ? 'when it’s written' : 'after a few questions'}</strong>
                </div>
              {/if}
            </div>
          </section>
        </div>
      {:else}
        <form class="save" id={saveForm} onsubmit={(event) => { event.preventDefault(); void save(); }}>
          <div>
            <h2 bind:this={stepTitle} tabindex="-1">Save your style</h2>
            <p>Give it a name you’ll recognise in the style menu.</p>
          </div>
          <label class="name">Name: <input bind:this={nameInput} bind:value={name} maxlength="100" disabled={!!work} /></label>
          <div>
            <label class="use-next"><input type="checkbox" bind:checked={useNext} disabled={!!work} aria-describedby={saveForm + '-hint'} /> Use it for my next sessions</label>
            <small id={saveForm + '-hint'}>You can change this any time from the style menu.</small>
          </div>
          {#if draft?.spec}
            {@const spec = draft.spec}
            {@const range = spec.sentenceMin === spec.sentenceMax ? spec.sentenceMin : `${spec.sentenceMin}–${spec.sentenceMax}`}
            {@const voices = spec.voice === 'clinicianFirstPerson' ? 'From the clinician’s perspective' : 'About the client in the third person'}
            {@const quotes = spec.quoteMax === 0 ? 'No quotes' : spec.quoteRequired ? 'Include an exact quote when available' : `Up to ${spec.quoteMax} exact ${spec.quoteMax === 1 ? 'quote' : 'quotes'}`}
            <div class="style-summary">
              <strong>Your style</strong>
              <p>{spec.sections.length} {spec.sections.length === 1 ? 'section' : 'sections'}: {spec.sections.map(({ heading, required }) => required ? heading : `${heading} (only when it came up)`).join(', ')}</p>
              <p>{range} {range === 1 ? 'sentence' : 'sentences'} in each · {voices} · {quotes}</p>
            </div>
          {/if}
          <p class="adjust-hint"><Sparkles size={16} /><span>Want to change it later? Choose <strong>Adjust with the Coach…</strong> next to it in Note Styles.</span></p>
        </form>
      {/if}
      {#if error}<p class="error" role="alert">{error}</p>{/if}
      {#if availability?.message}
        <div class="availability" role="status">
          {availability.message}
          {#if availability.retry === 'tryAgain'}<button onclick={() => void retrySummaryModel().catch(() => (error = 'Couldn’t try again.'))}>Try Again</button>{/if}
        </div>
      {/if}
      <footer>
        <Button class="footer-action" onclick={toggleCancel} disabled={work === 'saving'}>Cancel</Button>
        {#if step === 1}
          <Button class="footer-action" variant="primary" onclick={build} disabled={!ready || blocked || loadingExample || !!work || !example.trim()}>Build My Style</Button>
        {:else if step === 2}
          <Button class="footer-action" variant="primary" onclick={continueToSave} disabled={!canContinue}>Continue</Button>
        {:else}
          <Button class="footer-action" variant="primary" type="submit" form={saveForm} disabled={blocked || !!work || !name.trim()}>Save</Button>
        {/if}
      </footer>
  </div>
  {#if confirmStop}
    <Sheet class="coach-stop-alert" label="Stop making this style?" open alert onCancel={toggleCancel}>
      <div class="discard">
        <span class="alert-icon"><Doc size={22} /></span>
        <h2>Stop making this style?</h2>
        <p>Your answers and changes won’t be kept.</p>
        <!-- svelte-ignore a11y_autofocus (modal default action) -->
        <Button variant="primary" autofocus onclick={toggleCancel}>Keep Going</Button>
        <Button onclick={onClose}>Stop</Button>
      </div>
    </Sheet>
  {/if}
</Sheet>

<style>
  :global(dialog.note-coach-sheet) { width: min(850px, calc(100vw - 32px)); max-width: none; height: min(650px, calc(100vh - 30px)); padding: 0; border: 0; border-radius: calc(var(--radius-sheet) + 4px); }
  .sheet { height: 100%; display: flex; flex-direction: column; }
  .steps { counter-reset: coach-step; display: flex; flex-wrap: wrap; justify-content: center; gap: 6px; margin: 0; padding: 13px 16px 5px; list-style: none; font-size: var(--font-size-caption); }
  .steps li { counter-increment: coach-step; display: flex; align-items: center; gap: 4px; padding: 3px 6px; border-radius: 999px; color: var(--theme-secondary-text); }
  .steps li span { display: grid; place-items: center; width: 16px; height: 16px; border-radius: 50%; background: var(--theme-card); color: var(--theme-text); }
  .steps li span::before { content: counter(coach-step); }
  .steps .complete span::before { content: "✓"; }
  .steps [aria-current] { background: var(--theme-selected-bg); color: var(--theme-heading); font-weight: 650; }
  .steps [aria-current] span { color: var(--theme-on-accent); background: var(--theme-accent); }
  .steps .complete span { color: var(--theme-switch-thumb); background: var(--theme-switch-on); }
  h2 { margin: 0 0 3px; font-size: var(--font-size-page-title); }
  .intake, .save { box-sizing: border-box; flex: 1; min-height: 0; overflow: auto; display: flex; flex-direction: column; gap: 10px; padding: 14px 24px; }
  .intake { padding-top: 28px; }
  .intake textarea, .name input { box-sizing: border-box; border: 1px solid var(--theme-separator); background: var(--theme-card); border-radius: var(--radius-card); color: var(--theme-text); }
  .intake textarea { flex: 0 0 clamp(90px, 38vh, 220px); resize: none; font-size: calc(var(--font-size-body) + 2px); padding: 14px 16px; }
  .intake p, .save p { margin: 0; }
  .intake p, .save > div:first-child p, .save small, .adjust-hint { color: var(--theme-secondary-text); }
  .input-actions { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; }
  .sample-action { position: relative; }
  .past-session-list { max-height: 220px; overflow-y: auto; }
  .sample-action :global(.sample-menu) { inset-block: auto calc(100% + 8px); }
  .sample-action :global(.sample-menu::before) { top: auto; bottom: -5px; rotate: 225deg; }
  .intake :global(.intake-button) { display: inline-flex; align-items: center; gap: 4px; min-height: calc(var(--control-height) + 8px); padding-inline: 12px; font-size: var(--font-size-body); }
  .adjust-hint { display: flex; align-items: start; gap: 6px; }
  .adjust-hint :global(svg) { flex: none; }
  .adjust-title { font-weight: var(--font-weight-headline); margin: 5px 24px 0; font-size: var(--font-size-title); }
  .adjust-title:focus { outline: none; }
  .preview { flex: 1; min-height: 0; display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 10px; padding: 8px 16px 10px; color: var(--theme-text); }
  @media (max-width: 560px) {
    .preview { grid-template-columns: minmax(0, 1fr); grid-template-rows: minmax(175px, 1fr) minmax(160px, 1fr); overflow: auto; }
  }
  .practice-note { padding: 8px; background: var(--theme-surface); border: 1px solid var(--theme-separator); border-radius: var(--radius-sheet); }
  .conversation, .practice-note { min-height: 0; display: flex; flex-direction: column; gap: 6px; }
  .conversation { padding: 10px; gap: 8px; border: 1px solid var(--theme-separator); border-radius: var(--radius-sheet); background: var(--theme-surface); }
  .paper, .messages { min-height: 0; flex: 1; overflow: auto; }
  .messages { padding-inline-end: 8px; }
  .thread { min-height: 100%; display: flex; flex-direction: column; justify-content: flex-end; gap: 9px; }
  .ready { display: flex; align-items: center; justify-content: center; gap: 4px; color: var(--theme-secondary-text); font-size: 12.5px; }
  .ready span { display: grid; place-items: center; width: 12px; height: 12px; border-radius: 50%; background: var(--theme-switch-on); color: var(--theme-switch-thumb); }
  .progress { display: grid; gap: 5px; }
  .progress-detail { font-size: 12.5px; color: var(--theme-secondary-text); }
  .answers { max-height: 42%; overflow: auto; padding: 2px; }
  .answers :global(.chips) { gap: 6px; }
  .answers :global(.chips button) { min-height: 30px; padding: 4px 12px; font-size: 13px; }
  .conversation :global(.keep-reply) { background: var(--theme-surface); border-color: var(--theme-separator); }
  .paper { padding: 12px; border: 1px solid var(--theme-separator); background: var(--theme-surface); border-radius: var(--radius-sheet); font-size: var(--font-size-body); line-height: 1.4; }
  .paper.marked { border-color: var(--theme-accent); box-shadow: inset 0 0 0 1px var(--theme-accent); }
  .paper.empty { display: grid; align-items: safe center; justify-items: center; background: var(--theme-card); }
  .placeholder { width: min(100%, 270px); display: grid; gap: 16px; text-align: center; }
  .placeholder strong { font-size: var(--font-size-body); font-weight: 500; }
  .skeleton { width: min(90%, 220px); margin-inline: auto; display: grid; gap: 5px; }
  .skeleton i { display: block; block-size: 7px; border-radius: 999px; background: var(--theme-separator); }
  .skeleton i:nth-child(1), .skeleton i:nth-child(4) { width: 34%; }
  .skeleton i:nth-child(3), .skeleton i:nth-child(6) { width: 60%; }
  .skeleton i:nth-child(4) { margin-top: 4px; }
  .save { margin-inline: auto; width: min(100%, 480px); }
  .name { display: grid; gap: 6px; padding-block: 10px; }
  .name input { padding: 12px; font-size: calc(var(--font-size-body) + 2px); background: var(--theme-surface); }
  .use-next { display: flex; align-items: center; gap: 5px; }
  .save small { margin-inline-start: 1.55rem; }
  .style-summary { padding: 10px 12px; border-radius: var(--radius-card); background: var(--theme-card); }
  .style-summary p { margin-top: 3px; }
  .save .adjust-hint { margin-top: auto; }
  :global(dialog.coach-stop-alert) { width: min(255px, calc(100vw - 36px)); border: 0; }
  .discard { display: grid; gap: 7px; text-align: center; }
  .alert-icon { display: grid; place-items: center; margin-inline: auto; width: 44px; height: 44px; border-radius: var(--radius-card); background: var(--theme-accent); color: var(--theme-on-accent); }
  .discard h2 { font-size: var(--font-size-title); }
  .discard p { margin: 0 0 4px; color: var(--theme-secondary-text); }
  footer { display: flex; justify-content: space-between; gap: 8px; padding: 10px 24px; border-top: 1px solid var(--theme-separator); }
  footer :global(.footer-action) { min-height: calc(var(--control-height) + 6px); padding-inline: 14px; }
  .error, .availability { margin: 4px 24px; font-size: var(--font-size-body); }
  .error { color: var(--theme-danger); }
  .sr-only { position: absolute; width: 1px; height: 1px; overflow: hidden; clip-path: inset(50%); }
</style>
