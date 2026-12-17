<script lang="ts">
  import { onMount, untrack, type Snippet } from 'svelte';
  import { cancelJob, copyText, getPromptList, getSession, markNoteCopied, openSettings, redoSummary, regenerateSummary, retrySummaryModel, subscribeSummaryAvailability, undoSummary, updateSession } from '../api';
  import type { PromptList } from '../types/PromptList';
  import type { SummaryAvailability } from '../types/SummaryAvailability';
  import type { Session } from '../types/Session';
  import type { SessionProgress } from '../types/SessionProgress';
  import type { ModelProgress } from '../types/ModelProgress';
  import type { SessionCoachStylePreview } from '../types/SessionCoachStylePreview';
  import { sessionCoachStyleDiscard, sessionCoachStylePreview, sessionCoachStyleSave } from '../api';
  import type { NoteTab } from './note-tabs';
  import SessionAudio from './SessionAudio.svelte';
  import SpeakersCard from './SpeakersCard.svelte';
  import StylePicker from './StylePicker.svelte';
  import SummaryUnavailable from './SummaryUnavailable.svelte';
  import LicenseGate from './LicenseGate.svelte';
  import { accessState, allows } from '../license';
  import { getCoachContext } from '../coach-context';
  import { audioUnavailable } from './session-audio';
  import CoachEntry from './CoachEntry.svelte';
  import SessionCoach from './SessionCoach.svelte';
  import SampleBanner from './SampleBanner.svelte';
  import { Button, Callout, Card, ChatBubble, IconButton, Popover, ProgressBar, ReplyChips, Sparkles, Spinner } from '../ui';

  const coach = getCoachContext();
  const availability = $derived(coach?.availability() ?? null);

  // `active` is false while the session page is hidden behind another view.
  let {
    session,
    active = true,
    management = false,
    prompts: promptList = null,
    progress = undefined,
    summaryModelProgress,
    onUpdate,
    onCopied,
  }: { session: Session; active?: boolean; management?: boolean; prompts?: PromptList | null; progress?: SessionProgress; summaryModelProgress?: ModelProgress; onUpdate?: (session: Session) => void; onCopied?: (id: string) => void } = $props();
  const downloadPercent = $derived(
    session.status === 'awaitingModel' && summaryModelProgress?.state === 'downloading' &&
    Number.isFinite(summaryModelProgress.totalBytes) && summaryModelProgress.totalBytes > 0 &&
    Number.isFinite(summaryModelProgress.downloadedBytes)
      ? Math.round(100 * Math.min(1, Math.max(0, summaryModelProgress.downloadedBytes / summaryModelProgress.totalBytes)))
      : undefined,
  );
  let prompts = $state<PromptList | null>(null);
  let selectedPrompt = $state<string | null>(null);
  let copied = $state(false);
  let transcriptCopied = $state(false);
  let error = $state<string | null>(null);
  let busy = $state(false);
  let tab = $state<NoteTab>('note');
  // Seeded here, not only in the effect, so the first paint (and SSR) shows the note.
  let draft = $state(untrack(() => session.summary));
  let draftFor = untrack(() => session.id);
  let lastSaved = untrack(() => session.summary);
  // Copy dismisses the rewrite strip. A Coach edit keeps its Undo beside the copied note.
  let undoLine = $state<'coach' | 'rewrite' | null>(null);
  let rewrittenStyle = $state<string | null>(null);
  let styleEdit = $state<{ id: string; note: string; prompt: string | null; model: string | null } | null>(null);
  let stylePreview = $state<SessionCoachStylePreview | null>(null);
  let stylePhase = $state<'checking' | 'offered' | 'createStyle' | 'review' | 'saving' | null>(null);
  let styleError = $state('');
  let copyOffer = $state(false);
  let copyOfferShown = false;
  let chatStyleOffer = $state<HTMLElement>();
  let previewHeading = $state<HTMLElement>();
  let copyAction = $state<HTMLDivElement>();
  const audioHint = $props.id();
  const copyOfferId = `${audioHint}-copy-offer`;
  /** The note a pending rewrite replaces; null when no rewrite is pending. */
  let rewriteFrom = $state<string | null>(null);
  let summaryAvailability = $state<SummaryAvailability>('downloading');
  let summaryAvailabilityError = $state(false);
  let summaryAvailabilityRetrying = $state(false);
  let modelRetrying = $state(false);
  let retrySummaryAvailability: (() => void) | null = null;
  let copyTimer: ReturnType<typeof setTimeout> | undefined;
  const sessionId = $derived(session.id);
  const savedSummary = $derived(session.summary);
  const showSessionCoach = $derived(active && tab === 'note' && session.status === 'done' && !!session.summary);
  const working = $derived(['recording', 'finalizing', 'summarizing', 'awaitingModel'].includes(session.status));
  const writable = $derived(allows($accessState));
  const canSaveStyle = $derived(writable && availability?.reason === null);
  const unavailable = $derived(summaryAvailability === 'unsupported' || summaryAvailability === 'loadFailed');
  const showTip = $derived(coach && active && tab === 'note' && !!session.summary && !session.isSample && coach.firstNoteTip(session.id));
  const dirty = $derived(draft !== savedSummary);
  const noAudio = $derived(audioUnavailable(session));
  const styleName = $derived(session.promptId && prompts
    ? (prompts.prompts.find((p) => p.id === session.promptId)?.name ?? 'Deleted style')
    : null);
  const offeredStyle = $derived(styleName ?? 'this style');
  const carryStyleLabel = $derived(styleName ? `Also use this for my ${styleName} style` : 'Also use this for my style');
  const pendingStyle = $derived(prompts?.prompts.find((p) => p.id === selectedPrompt)?.name ?? styleName);
  const speakerSummary = $derived(session.diarizationState === 'confirmed' && session.speakerMap
    ? new Intl.ListFormat('en', { type: 'conjunction' }).format([...new Set(Object.values(session.speakerMap))]) : '');
  const when = $derived.by(() => {
    const date = new Date(session.createdAt);
    const day = date.toDateString() === new Date().toDateString()
      ? 'Today'
      : date.toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
    const minutes = session.durationMs == null ? null : Math.round(session.durationMs / 60_000);
    return minutes === null ? day : `${day} · ${minutes < 1 ? '<1' : minutes} min`;
  });

  $effect(() => {
    const styles = coach?.styles() ?? promptList;
    if (styles) prompts = styles;
    selectedPrompt = styles?.prompts.some((p) => p.id === session.promptId)
      ? session.promptId
      : styles?.activeId ?? styles?.prompts.find((p) => p.showInStyleMenu)?.id ?? null;
  });

  // Navigation: a new session opens on Note; unsaved edits of the old one are saved first.
  $effect(() => {
    const id = sessionId;
    untrack(() => {
      if (draftFor && draftFor !== id && draft !== lastSaved) void save(draftFor, draft);
      draftFor = id;
      draft = session.summary;
      lastSaved = session.summary;
      tab = 'note';
      copied = false;
      transcriptCopied = false;
      undoLine = null;
      rewriteFrom = null;
      error = null;
      busy = false;
      clearTimeout(copyTimer);
    });
  });

  // A saved note that changed underneath (rewrite, Undo, Coach) replaces a clean draft.
  $effect(() => {
    const summary = savedSummary;
    untrack(() => {
      if (draft === lastSaved) draft = summary;
      lastSaved = summary;
    });
  });

  $effect(() => {
    // The job may not have started when regenerateSummary resolves (status still 'done'), so wait for the saved note to change.
    if (rewriteFrom === null || working) return;
    if (session.status !== 'done') rewriteFrom = null;
    else if (session.summary !== rewriteFrom) {
      rewriteFrom = null;
      undoLine = session.previousSummary ? 'rewrite' : null;
      rewrittenStyle = styleName ?? pendingStyle;
    }
  });

  $effect(() => {
    void sessionId;
    void active;
    return () => untrack(clearStyleOffer);
  });

  $effect(() => {
    if (styleEdit && (styleEdit.note !== session.summary || styleEdit.prompt !== session.promptId
      || styleEdit.model !== session.modelId || session.status !== 'done' || session.canRedo)) clearStyleOffer();
  });

  $effect(() => {
    if ((stylePhase === 'offered' || stylePhase === 'createStyle') && !copyOffer) chatStyleOffer?.scrollIntoView?.({ block: 'nearest' });
  });

  $effect(() => {
    if (stylePhase === 'review' && previewHeading) previewHeading.focus();
  });

  onMount(() => {
    let disposed = false;
    let summaryAttempt = 0;
    let unlistenAvailability: (() => void) | undefined;
    const subscribe = async () => {
      const attempt = ++summaryAttempt;
      summaryAvailabilityRetrying = true;
      unlistenAvailability?.();
      unlistenAvailability = undefined;
      try {
        const remove = await subscribeSummaryAvailability((state) => {
          if (attempt !== summaryAttempt) return;
          summaryAvailability = state;
          summaryAvailabilityError = false;
        }, () => { if (!disposed && attempt === summaryAttempt) summaryAvailabilityError = true; });
        if (disposed || attempt !== summaryAttempt) remove(); else unlistenAvailability = remove;
      } catch {
        if (!disposed && attempt === summaryAttempt) summaryAvailabilityError = true;
      } finally {
        if (attempt === summaryAttempt) summaryAvailabilityRetrying = false;
      }
    };
    retrySummaryAvailability = subscribe;
    subscribe();
    if (management && !prompts) getPromptList().then((p) => (prompts = p)).catch(() => {});
    return () => {
      disposed = true;
      summaryAttempt++;
      unlistenAvailability?.();
      retrySummaryAvailability = null;
      clearTimeout(copyTimer);
    };
  });

  // The in-flight save, so history actions run after it instead of racing it.
  let saving: Promise<boolean> | null = null;
  function save(id: string, summary: string): Promise<boolean> {
    const pending = persist(id, summary);
    saving = pending;
    void pending.finally(() => { if (saving === pending) saving = null; });
    return pending;
  }

  /** Waits for any in-flight save, then saves an unsaved draft; false when a save failed. */
  async function flushDraft(): Promise<boolean> {
    if (saving && !(await saving)) return false;
    return !dirty || save(session.id, draft);
  }

  async function persist(id: string, summary: string): Promise<boolean> {
    try {
      const updated = await updateSession(id, { summary });
      // A manual save also cancels a pending rewrite's Undo line: the next note change is this edit.
      if (id === sessionId) { lastSaved = updated.summary; undoLine = null; rewriteFrom = null; onUpdate?.(updated); }
      return true;
    } catch (e) { error = String(e); return false; }
  }

  async function commitEdit() {
    if (dirty && writable && !working) await save(session.id, draft);
  }

  async function writeClipboard(text: string) {
    if (navigator.clipboard?.writeText) await navigator.clipboard.writeText(text);
    else await copyText(text);
  }

  /** Copies the final note; copied_at is set only after the clipboard write succeeds (R13). */
  export async function copy() {
    if (working || !session.summary) return;
    if (writable && !working && !(await flushDraft())) return;
    const { id, summary } = session;
    const edit = styleEdit?.id;
    copied = false;
    try {
      await writeClipboard(summary);
      if (!copyOfferShown && styleEdit?.id === edit && (stylePhase === 'offered' || stylePhase === 'checking') && styleEdit?.note === summary) {
        copyOffer = true;
        copyOfferShown = true;
      }
      await markNoteCopied(id, summary);
      copied = true;
      if (undoLine === 'rewrite') undoLine = null;
      onCopied?.(id);
      clearTimeout(copyTimer);
      copyTimer = setTimeout(() => (copied = false), 2000);
    } catch (e) { error = String(e); }
  }

  /** Copy Transcript never marks the note copied (R13). */
  async function copyTranscript() {
    try {
      await writeClipboard(session.transcript);
      transcriptCopied = true;
      clearTimeout(copyTimer);
      copyTimer = setTimeout(() => (transcriptCopied = false), 2000);
    } catch (e) { error = String(e); }
  }

  /** Picking a style rewrites at once, saving an unsaved edit first (R12). */
  async function rewrite(promptId: string) {
    selectedPrompt = promptId;
    if (!canRewrite) return;
    if (dirty && !(await save(session.id, draft))) return;
    error = null; busy = true; undoLine = null;
    const { id, summary: from } = session;
    // The user may navigate away while the request is in flight.
    try { await regenerateSummary(id, promptId); if (session.id === id) rewriteFrom = from; }
    catch (e) { error = String(e); }
    finally { busy = false; }
  }
  const canRewrite = $derived(writable && summaryAvailability === 'ready' && !working && !busy && !!session.transcript);

  export function showTab(next: NoteTab) {
    if (next === 'audio' && noAudio) return;
    tab = next;
  }

  /** Note Undo: true when a step was undone. */
  export async function undo(): Promise<boolean> {
    if (!session.previousSummary || !writable || working) return false;
    if (!(await flushDraft()) || !session.previousSummary) return false;
    try { const updated = await undoSummary(session.id); clearStyleOffer(); undoLine = null; onUpdate?.(updated); return true; }
    catch (e) { error = String(e); return false; }
  }

  export async function redo(): Promise<boolean> {
    if (!session.canRedo || !writable || working) return false;
    if (!(await flushDraft()) || !session.canRedo) return false;
    try { const updated = await redoSummary(session.id); onUpdate?.(updated); return true; }
    catch (e) { error = String(e); return false; }
  }

  async function retryModel() {
    modelRetrying = true;
    try { await retrySummaryModel(); } catch (e) { error = String(e); }
    finally { modelRetrying = false; }
  }

  async function stop() {
    try {
      await cancelJob(session.id);
      rewriteFrom = null;
      const updated = await getSession(session.id);
      if (updated) onUpdate?.(updated);
    }
    catch (e) { error = String(e); }
  }

  function clearStyleOffer() {
    const id = styleEdit?.id;
    copyOfferShown = false;
    styleEdit = null; stylePreview = null; stylePhase = null; copyOffer = false; styleError = '';
    if (id) void sessionCoachStyleDiscard(id).catch(() => {});
  }

  function closeCopyOffer() {
    copyOffer = false;
    copyAction?.querySelector('button')?.focus();
  }

  function dismissStyle() {
    clearStyleOffer();
    closeCopyOffer();
  }

  async function loadStyle(id: string, review = false) {
    try {
      const result = await sessionCoachStylePreview(id);
      if (styleEdit?.id !== id) return;
      if (!result && !review) {
        if (coach && styleEdit.note.trim()) {
          stylePreview = null;
          stylePhase = 'createStyle';
          styleError = '';
        } else {
          clearStyleOffer();
        }
        return;
      }
      stylePreview = result;
      stylePhase = review ? 'review' : 'offered';
      styleError = result ? '' : 'This style is no longer available to update.';
    } catch (error) {
      if (styleEdit?.id !== id) return;
      if (!review) { clearStyleOffer(); return; }
      styleError = String(error);
      stylePhase = 'review';
    }
  }

  function reviewStyle() {
    copyOffer = false;
    stylePhase = 'review';
  }

  async function saveStyle() {
    if (stylePhase !== 'review' || !styleEdit || !stylePreview || !canSaveStyle) return;
    const id = styleEdit.id;
    stylePhase = 'saving';
    try {
      const updated = await sessionCoachStyleSave(stylePreview.previewId);
      if (!updated) {
        if (styleEdit?.id === id) {
          stylePreview = null;
          stylePhase = 'review';
          styleError = 'This style or note changed. Request a fresh preview before saving.';
        }
        return;
      }
      coach?.updateStyles(updated);
      prompts = updated;
      if (styleEdit?.id === id) { dismissStyle(); styleError = 'Style saved for future notes.'; }
    } catch (error) {
      if (styleEdit?.id !== id) return;
      stylePhase = 'review';
      styleError = String(error);
    }
  }

  function coachAccepted(updated: Session, id: string) {
    clearStyleOffer();
    onUpdate?.(updated);
    undoLine = updated.previousSummary ? 'coach' : null;
    rewrittenStyle = null;
    styleEdit = { id, note: updated.summary, prompt: updated.promptId, model: updated.modelId };
    stylePhase = 'checking';
    void loadStyle(id);
  }

  const tabs: [NoteTab, string][] = [['note', 'Note'], ['transcript', 'Transcript'], ['audio', 'Audio']];
</script>

<svelte:window onkeydown={(event) => {
  if (event.key === 'Escape' && copyOffer) {
    event.preventDefault();
    closeCopyOffer();
  }
}} />

<article class="session-page" class:tip-open={showTip}>
  <div class="actions" role="group" aria-label="Session actions" data-tauri-drag-region>
    {#if unavailable && !session.summary}
      <Button variant="primary" onclick={copyTranscript} disabled={!session.transcript}>{transcriptCopied ? 'Copied' : 'Copy Transcript'}</Button>
    {:else}
      <div class="copy-action" bind:this={copyAction}>
        <Button variant="primary" onclick={copy} disabled={!session.summary || working}
          aria-expanded={stylePhase === 'offered' ? copyOffer : undefined}
          aria-controls={stylePhase === 'offered' && copyOffer ? copyOfferId : undefined}>{#if copied}<span class="copied-check" aria-hidden="true">✓</span>Copied{:else}Copy Note{/if}</Button>
        <Popover open={stylePhase === 'offered' && copyOffer} class="copy-offer" id={copyOfferId}
          role="group" aria-label="Style offer after copying">
          <strong>Update “{offeredStyle}” for future notes?</strong>
          <p class="secondary copy-explanation">These changes could be used in future notes. Built-in styles get a custom copy. This note is already copied.</p>
          <div class="copy-choices">
            <Button variant="primary" onclick={reviewStyle} disabled={!canSaveStyle}>Update Style</Button>
            <Button onclick={dismissStyle}>Just This Note</Button>
          </div>
        </Popover>
      </div>
    {/if}
    {#if prompts}
      <div class="style-pill" class:dimmed={working || unavailable || !writable}>
        <StylePicker prompts={prompts.prompts} selectedId={selectedPrompt} disabled={!canRewrite || unavailable}
          onSelect={(id) => void rewrite(id)} coachEntry={coach ? newStyle : undefined} />
      </div>
    {/if}
    {#snippet newStyle()}
      {#if coach}<CoachEntry {availability} onOpen={(opener) => coach.open({}, opener)} showRetry />{/if}
    {/snippet}
  </div>

  {#key sessionId}
    {#key active}
      <SessionCoach {session} {availability} onUpdate={coachAccepted} onClear={clearStyleOffer} beforeAccept={flushDraft} beforeSend={flushDraft} {styleOffer} {styleOfferPrompt}
        visible={showSessionCoach}>
        {#snippet children(conversation)}
          {@render sessionBody(conversation)}
        {/snippet}
      </SessionCoach>
    {/key}
  {/key}
</article>

{#snippet sessionBody(conversation: Snippet)}
  <div class="session-scroll">
    {#if session.isSample}<SampleBanner />{/if}
    {#if management}<LicenseGate access={$accessState} onEnter={() => { void openSettings('License').catch((e) => (error = String(e))); }} showWarning={false} />{/if}
    <SpeakersCard {session} {onUpdate}>
      {#snippet header(speakerLink)}
        <header>
          <h1>{session.title}</h1>
          <div class="metadata">
            <span>{[when, speakerSummary, styleName].filter(Boolean).join(' · ')}</span>
            {@render speakerLink()}
          </div>
        </header>
      {/snippet}
    </SpeakersCard>

    {#if coach && showTip}
      <Popover open class={prompts ? 'first-note-tip anchored' : 'first-note-tip'}>
        <aside class="tip" aria-label="Note style tip">
          <span class="tip-icon"><Sparkles size={22} /></span>
          <div>
            <strong>Want notes that look like yours?</strong>
            <p>Paste a note you like and Scribular learns its layout.{prompts ? ' You can also switch to another style here.' : ''}</p>
            <CoachEntry {availability} variant="link" onOpen={(opener) => coach.open({}, opener, coach.dismissTip)} showRetry />
            {#if coach.tipSaveFailed()}<p role="alert">Couldn’t save the dismissal. Try Dismiss tip again.</p>{/if}
          </div>
          <IconButton class="tip-close" aria-label="Dismiss tip" disabled={coach.tipSaving()} onclick={coach.dismissTip}>
            <svg width="12" height="12" viewBox="0 0 12 12" fill="none" stroke="currentColor" stroke-linecap="round" aria-hidden="true">
              <path d="m2 2 8 8M10 2l-8 8" />
            </svg>
          </IconButton>
        </aside>
      </Popover>
    {/if}

    <div class="session-tabs" role="tablist" aria-label="Session">
      {#each tabs as [id, label] (id)}
        {@const unavailableAudio = id === 'audio' && noAudio}
        <div class="tab">
          <button role="tab" aria-selected={tab === id} aria-disabled={unavailableAudio ? true : undefined}
            aria-describedby={unavailableAudio ? audioHint : undefined} onclick={() => showTab(id)}>{label}</button>
          {#if unavailableAudio}<div class="audio-tooltip" id={audioHint} role="tooltip">{unavailableAudio}</div>{/if}
        </div>
      {/each}
    </div>

    {#if tab === 'note'}
      <div role="tabpanel" aria-label="Note">
        {#if session.status === 'failed'}
          <p role="alert">{session.error}</p>
        {:else if session.status === 'cancelled'}
          <p>Stopped.</p>
        {/if}
        {#if working && !unavailable}
          <section class="writing-card" aria-label="Note progress">
            <div class="writing-heading">
              <Spinner label="Processing session" />
              <strong>{session.status === 'summarizing'
                ? (pendingStyle ? `Writing your note in ${pendingStyle}…` : 'Writing your note…')
                : session.status === 'awaitingModel' ? 'Waiting for the summary model download…' : 'Preparing your transcript…'}</strong>
              {#if session.status === 'summarizing' || session.status === 'awaitingModel'}
                <Button class="writing-stop" onclick={stop}>{session.status === 'summarizing' ? 'Stop' : 'Cancel'}</Button>
              {/if}
            </div>
            {#if downloadPercent !== undefined}
              <ProgressBar aria-label="Summary model download" max={100} value={downloadPercent} />
            {:else}
              <ProgressBar aria-label="Note progress" max={progress?.stepCount || 1}
                value={progress && progress.stepCount > 1 ? Math.max(0, progress.stepIndex - 1) : undefined} />
            {/if}
            <p class="writing-status" role="status">
              {#if session.transcript}<span class="transcribed">✓ Transcribed</span>{/if}
              {#if downloadPercent !== undefined}
                {#if session.transcript}{' · '}{/if}<span class="current-step">{downloadPercent}% downloaded</span>
              {:else if session.status === 'summarizing'}
                {#if session.transcript}{' · '}{/if}<span class="current-step">Writing note</span>{' · About a minute left'}
              {:else if progress?.message}
                {#if session.transcript}{' · '}{/if}<span class="current-step">{progress.message}</span>
              {/if}
            </p>
          </section>
          <div class="skeleton" aria-hidden="true"><span></span><span></span><span></span><span></span><span></span></div>
          {#if session.transcript}<p class="secondary">The transcript is ready now. You can start another recording while this note is written.</p>{/if}
        {/if}
        {#if summaryAvailabilityError}
          <p role="alert">Couldn't check summary availability.</p>
          <Button disabled={summaryAvailabilityRetrying} onclick={() => retrySummaryAvailability?.()}>Check again</Button>
        {/if}
        {#if unavailable}
          <Callout class="note-unavailable">
            <span class="info-icon" aria-hidden="true">ⓘ</span>
            <div>
              <SummaryUnavailable inSession transcriptReady={!!session.transcript}
                loadFailed={summaryAvailability === 'loadFailed'} retrying={modelRetrying} onRetry={retryModel} />
              {#if session.summary}<Button onclick={copyTranscript} disabled={!session.transcript}>{transcriptCopied ? 'Copied' : 'Copy Transcript'}</Button>{/if}
            </div>
          </Callout>
          {#if session.transcript}<p class="secondary">Open the Transcript tab to read it, or use Copy Transcript.</p>{/if}
        {/if}
        {#if undoLine && session.previousSummary}
          <div class="undo" role="status">
            <Sparkles size={13} />
            {#if undoLine === 'coach'}
              <span>Changed with the Coach ·</span>
              <Button variant="link" onclick={() => void undo()} disabled={!writable}>Undo</Button>
            {:else}
              <span class="rewrite-undo">{#if rewrittenStyle}Rewritten as <strong>{rewrittenStyle}</strong>.{:else}Note rewritten.{/if}</span>
              <Button onclick={() => void undo()} disabled={!writable}>Undo</Button>
            {/if}
          </div>
        {/if}
        {#if session.summary && !working}
          {#if writable}
            <div class="note-editor">
              <pre class="note-text" aria-hidden="true">{@render noteText(draft)}</pre>
              <textarea aria-label="Note" bind:value={draft} onblur={() => void commitEdit()}></textarea>
            </div>
          {:else}
            <pre class="note-text" aria-label="Note">{@render noteText(session.summary)}</pre>
          {/if}
        {/if}
        {#if showSessionCoach}
          {@render conversation()}
        {/if}
      </div>
    {:else if tab === 'transcript'}
      <div class="transcript-panel" role="tabpanel" aria-label="Transcript">
        {#if !unavailable || session.summary}
          <div class="transcript-actions">
            <Button onclick={copyTranscript} disabled={!session.transcript}>{transcriptCopied ? 'Copied' : 'Copy Transcript'}</Button>
          </div>
        {/if}
        {#if session.diarizationState === 'confirmed'}
          <SpeakersCard {session} part="transcript" />
        {:else if session.transcript}
          <pre>{session.transcript}</pre>
        {:else}
          <p>{working ? 'The transcript appears here when it is saved.' : 'No transcript.'}</p>
        {/if}
      </div>
    {:else}
      <div role="tabpanel" aria-label="Audio">
        <SessionAudio {session} {active} />
      </div>
    {/if}
    {#if error}<p role="alert">{error}</p>{/if}
  </div>
{/snippet}

{#snippet noteText(note: string)}
  {@const lines = note.split('\n')}
  {#each lines as line, i (i)}
    {@const heading = /^(?:#{1,6} +(.+)|\*\*(.+?)\*\*(:?)|([\p{L}][\p{L} /&’'-]{0,48}:))$/u.exec(line)}
    {@const sectionTitle = !lines[i - 1]?.trim() && lines[i + 1]?.trim() && /^\p{Lu}[\p{L} /&’'-]{0,48}$/u.test(line)}
    {#if heading || sectionTitle}<strong>{heading ? heading[1] ?? heading[4] ?? heading[2] + heading[3] : line}</strong>{:else}{line}{/if}{#if i + 1 < lines.length}{'\n'}{/if}
  {/each}
{/snippet}

{#snippet styleOfferPrompt(acceptedEditId: string)}
  {#if stylePhase === 'offered' && styleEdit?.id === acceptedEditId}
    {' '}Also use these changes for your {styleName ? `${styleName} style` : 'style'}?
  {:else if stylePhase === 'createStyle' && styleEdit?.id === acceptedEditId}
    {' '}Do you want to use this style for future sessions?
  {/if}
{/snippet}

{#snippet styleOffer()}
  {#if stylePhase === 'offered'}
    <div class="style-offer" bind:this={chatStyleOffer} role="group" aria-label="Style offer in Coach">
      <ReplyChips options={[carryStyleLabel]} primary skipFirst
        skipLabel="Just this note" onSkip={dismissStyle} onReply={reviewStyle} replyDisabled={!canSaveStyle} />
    </div>
  {:else if stylePhase === 'createStyle' && coach && styleEdit}
    <div class="style-offer" bind:this={chatStyleOffer} role="group" aria-label="Style offer in Coach">
      <ReplyChips options={['Create New Style']} primary skipFirst skipLabel="Not now" onSkip={dismissStyle}
        onReply={() => {
          if (!styleEdit) return;
          const exampleText = styleEdit.note;
          const opener = chatStyleOffer?.querySelector<HTMLElement>('button') ?? undefined;
          clearStyleOffer();
          coach.open({ exampleText }, opener);
        }} replyDisabled={!canSaveStyle} />
    </div>
  {:else if stylePhase === 'review' || stylePhase === 'saving'}
    <Card label="Style preview">
      <div class="style-preview">
        <h5 bind:this={previewHeading} tabindex="-1">Style preview</h5>
        {#if stylePreview}
          <p>{stylePreview.createsCopy ? 'Create and use a custom copy for future notes:' : 'Update this style for future notes:'} <strong>{stylePreview.styleName}</strong></p>
          <ul>{#each stylePreview.instructions as instruction}<li>{instruction}</li>{/each}</ul>
        {/if}
        <div class="style-preview-actions">
          <Button onclick={dismissStyle} disabled={stylePhase === 'saving'}>Cancel Style Update</Button>
          {#if stylePreview}
            <Button variant="primary" onclick={saveStyle} disabled={!canSaveStyle || stylePhase === 'saving'}>Save Style</Button>
          {:else if styleEdit && styleError}
            <Button variant="primary" onclick={() => { if (styleEdit) { styleError = ''; void loadStyle(styleEdit.id, true); } }} disabled={!canSaveStyle}>Get Fresh Preview</Button>
          {/if}
        </div>
      </div>
    </Card>
  {/if}
  {#if styleError}<div role="status"><ChatBubble>{styleError}</ChatBubble></div>{/if}
{/snippet}

<style>
  .session-page { position: relative; display: flex; flex-direction: column; height: 100%; container-type: inline-size; }
  .session-scroll { --session-content-inset: 8px; flex: 1; min-height: 0; overflow: auto; padding: 0 4px 12px; }
  header { margin-block: 12px; }
  h1 { margin: 0; font-size: clamp(var(--font-size-page-title), 3.5vw, 32px); color: var(--theme-heading); overflow-wrap: anywhere; }
  .tip-open h1 { font-size: var(--font-size-page-title); }
  .metadata { margin-top: 4px; color: var(--theme-secondary-text); }
  .metadata :global(.edit-speakers) { margin-inline-start: 4px; }
  pre { white-space: pre-wrap; overflow-wrap: anywhere; }
  .transcript-panel > :is(.transcript-actions, pre, p) { padding-inline: var(--session-content-inset); }
  .note-editor { display: grid; margin-block: 8px; }
  .note-editor > * { grid-area: 1 / 1; min-width: 0; }
  .note-text, textarea {
    box-sizing: border-box; margin: 0; padding: 8px; border: 1px solid transparent;
    padding-inline: calc(var(--session-content-inset) - 1px);
    font: inherit; font-size: 15px; line-height: 1.5; white-space: pre-wrap; overflow-wrap: anywhere;
  }
  textarea { width: 100%; height: 100%; min-height: 6em; resize: none; border-radius: var(--radius-control); background: transparent; color: transparent; }
  textarea:focus { background: var(--theme-page); color: var(--theme-text); border-color: var(--theme-accent); outline: 1px solid var(--theme-accent); }
  .session-tabs { display: inline-flex; padding: 2px; margin-bottom: 12px; border-radius: var(--radius-control); background: var(--theme-card); }
  .tab { position: relative; }
  [role='tab'] { min-height: var(--control-height); padding: 2px 12px; border: 1px solid transparent; border-radius: var(--radius-control); background: transparent; color: var(--theme-text); }
  [role='tab'][aria-selected='true'] { background: var(--theme-surface); border-color: var(--theme-separator); box-shadow: none; font-weight: 600; }
  [role='tab'][aria-disabled='true'] { opacity: .55; cursor: default; }
  .audio-tooltip {
    position: absolute; z-index: 2; top: calc(100% + 6px); left: 50%; transform: translateX(-50%);
    width: min(13rem, 42vw); padding: 7px 9px; border-radius: var(--radius-control);
    background: var(--theme-text); color: var(--theme-surface); box-shadow: var(--shadow-popover);
    font-size: var(--font-size-caption); visibility: hidden; pointer-events: none;
  }
  .audio-tooltip::before {
    content: ''; position: absolute; top: -4px; left: 50%; width: 8px; height: 8px;
    transform: translateX(-50%) rotate(45deg); background: inherit;
  }
  .tab:hover .audio-tooltip, .tab:focus-within .audio-tooltip { visibility: visible; }
  /* The top bar of the session page: one row, opaque so scrolled content never shows beneath it. */
  .actions {
    position: relative; z-index: 1; display: flex; justify-content: flex-end; gap: 8px; align-items: center; flex-wrap: nowrap;
    padding: 0 4px 8px var(--toolbar-leading-space, 4px); background: var(--theme-surface);
  }
  .actions > * { flex: none; }
  .actions > .style-pill { flex: 0 1 auto; min-width: 0; }
  @container (max-width: 300px) {
    .actions { gap: 4px; }
    .copy-action :global(button), [role='tab'] { padding-inline: 8px; white-space: nowrap; }
  }
  .copied-check { margin-inline-end: 4px; }
  .style-pill :global(summary), .style-pill :global(.select-pill) { border: 1px solid var(--theme-separator); }
  .style-pill.dimmed :global(summary), .style-pill.dimmed :global(.select-pill) { opacity: .5; }
  .style-pill :global(.native-picker > span:first-child) { position: absolute; width: 1px; height: 1px; overflow: hidden; clip-path: inset(50%); }
  .copy-action { position: relative; }
  .copy-action :global(.copy-offer) { inset-inline: auto 0; max-inline-size: min(20rem, 60vw); padding: 12px; }
  .copy-action :global(.copy-offer)::before { inset-inline: auto 16px; }
  .copy-explanation { margin-block: 4px; }
  .copy-choices, .style-preview-actions { display: flex; flex-wrap: wrap; gap: 6px; }
  .copy-choices { margin-block-start: 8px; }
  .style-preview { padding: 10px; }
  .style-preview h5 { margin: 0; font-size: inherit; }
  .style-preview-actions { justify-content: flex-end; border-block-start: 1px solid var(--theme-separator); padding-block-start: 8px; }
  .writing-card { padding: 12px; border-radius: var(--radius-card); border: 1px solid var(--theme-separator); background: var(--theme-card); }
  .writing-heading, .undo { display: flex; align-items: center; gap: 8px; }
  .writing-heading strong, .rewrite-undo { flex: 1; }
  .writing-heading :global(.writing-stop) { background: color-mix(in srgb, var(--theme-text) 9%, var(--theme-card)); }
  .writing-status { margin: 4px 0 0; }
  .writing-status, .secondary { color: var(--theme-secondary-text); font-size: var(--font-size-caption); }
  .writing-status .transcribed { color: var(--theme-switch-on); }
  .current-step { color: var(--theme-info); font-weight: 600; }
  .skeleton { display: grid; gap: 7px; margin-block: 14px; }
  .skeleton span { height: 7px; width: 93%; border-radius: 999px; background: var(--theme-card); }
  .skeleton span:nth-child(3) { width: 78%; }
  .skeleton span:nth-child(4) { margin-top: 7px; }
  .skeleton span:nth-child(1), .skeleton span:nth-child(4) { width: 30%; }
  .skeleton span:last-child { width: 85%; }
  .session-scroll :global(.note-unavailable) {
    display: flex; align-items: center; gap: 10px; border: 1px solid var(--theme-separator);
    background: var(--theme-card);
  }
  .session-scroll :global(.note-unavailable p) { margin: 0; }
  .session-scroll :global(.note-unavailable button) { margin-top: 6px; }
  .info-icon { flex: none; color: var(--theme-secondary-text); }
  .undo { padding: 4px 8px; border-radius: var(--radius-control); background: color-mix(in srgb, var(--theme-accent) 12%, var(--theme-surface)); }
  .tip-open .style-pill :global(details:not([open]) > summary) { box-shadow: 0 0 0 2px var(--theme-selected-bg); }
  .tip-open:has(.style-pill :global(details[open])) :global(.first-note-tip) { display: none; }
  .session-scroll :global(.first-note-tip) {
    position: relative;
    inset: auto;
    z-index: auto;
    box-sizing: border-box;
    width: min(100%, 290px);
    margin-block-end: 12px;
    padding: 12px 30px 12px 14px;
    border-radius: var(--radius-sheet);
  }
  .session-scroll :global(.first-note-tip::before) { display: none; }
  @container (min-width: 500px) {
    .tip-open header { padding-inline-end: 302px; }
    .session-scroll :global(.first-note-tip) {
      position: absolute;
      inset-block-start: calc(var(--control-height) + 8px);
      inset-inline-end: 4px;
      z-index: 1;
      margin-block-end: 0;
    }
    .session-scroll :global(.first-note-tip.anchored::before) { display: block; inset-inline: auto 44px; }
  }
  .tip { display: flex; gap: 10px; }
  .tip-icon { flex: none; color: var(--theme-info); }
  .tip strong { font-weight: var(--font-weight-headline); }
  .tip p { margin: 3px 0 6px; color: var(--theme-secondary-text); font-size: 12px; line-height: 1.35; }
  .tip :global(.coach-entry) { min-height: 18px; padding: 0; text-decoration: none; text-align: start; }
  .tip :global(.coach-entry:hover:not([aria-disabled="true"])) { text-decoration: underline; }
  .tip :global(.tip-close) { position: absolute; inset-block-start: 4px; inset-inline-end: 4px; background: transparent; color: var(--theme-secondary-text); }
  /* Scrolled into view with the design's gap above the composer line (sc-19). */
  .style-offer { scroll-margin-block-end: 16px; }
</style>
