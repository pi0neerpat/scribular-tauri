<script lang="ts">
  import { onDestroy, tick, untrack, type Snippet } from 'svelte';
  import {
    retrySummaryModel, sessionCoachAccept, sessionCoachChat, sessionCoachClear, sessionCoachClose, sessionCoachKeep,
    sessionCoachPrefill, sessionCoachStart, sessionCoachStop, sessionCoachStyleDiscard,
  } from '../api';
  import { appendDictation, createCoachVoice } from '../coach-voice.svelte';
  import type { CoachAvailability } from '../types/CoachAvailability';
  import type { Session } from '../types/Session';
  import type { SessionCoachChat } from '../types/SessionCoachChat';
  import type { SessionCoachMessage } from '../types/SessionCoachMessage';
  import type { SessionCoachProposal } from '../types/SessionCoachProposal';
  import type { SessionCoachStage } from '../types/SessionCoachStage';
  import { Button, ChatBubble, ChatComposer, DiffView, IconButton, ReplyChips, SegmentedControl, Sparkles } from '../ui';

  let { session, availability, onUpdate, onClear, beforeAccept, beforeSend, styleOffer, styleOfferPrompt, children, visible = true }: {
    session: Session;
    availability: CoachAvailability | null;
    beforeAccept?: () => Promise<boolean>;
    beforeSend?: () => Promise<boolean>;
    onClear?: () => void;
    onUpdate?: (session: Session, acceptedEditId: string) => void;
    styleOffer?: Snippet;
    styleOfferPrompt?: Snippet<[string]>;
    children?: Snippet<[Snippet]>;
    visible?: boolean;
  } = $props();
  let input = $state('');
  const chatLifetime = 12 * 60 * 60 * 1000;
  let messages = $state<(SessionCoachMessage & { acceptedEditId?: string })[]>([]);
  let history = $state<SessionCoachMessage[]>([]);
  let restoring = $state(false);
  let expiresAt = $state<number | null>(null);
  let proposalViews = $state<Record<string, string>>({});
  let chatLoading: Promise<void> | undefined;
  let panelId = '';
  let chatGeneration = $state(0);
  let prefillReady: Promise<void> | undefined;
  let candidate = $state<{ id: string; base: string } | null>(null);
  let job = $state<string | null>(null);
  let pending = $state(false);
  let stopping = $state(false);
  let accepting = $state(false);
  let backendStage = $state(0);
  let displayStage = $state(0);
  let stageTimer: ReturnType<typeof setTimeout> | undefined;
  const stageLabels = ['Reviewing your request', 'Checking the transcript', 'Applying your changes'];
  const stageIndices: Record<SessionCoachStage, number> = { reviewing_request: 0, checking_transcript: 1, applying_changes: 2 };
  const currentProposalId = $derived((restoring ? history : messages)
    .filter(({ proposal }) => proposal?.accepted === true && proposal.note.trim() === savedSummary.trim())
    .at(-1)?.proposal?.id);

  function clearStageTimer() {
    clearTimeout(stageTimer);
    stageTimer = undefined;
  }

  function advanceDisplayStage() {
    if (!pending || displayStage >= backendStage) { clearStageTimer(); return; }
    if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) { displayStage = backendStage; return; }
    if (!stageTimer) stageTimer = setTimeout(() => { stageTimer = undefined; displayStage++; advanceDisplayStage(); }, 240);
  }

  onDestroy(clearStageTimer);
  let chatEnd = $state<HTMLDivElement>();
  const userMessageCount = $derived(messages.filter(({ side, text }) =>
    side === 'person' && text !== 'Use This' && text !== 'Keep the Old One').length);
  const showTop = $derived(userMessageCount >= 3 && messages.some((message) => message.proposal));

  function scrollToTop() {
    const reduced = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    chatEnd?.closest('.session-scroll')?.scrollTo({ top: 0, behavior: reduced ? 'instant' : 'smooth' });
  }

  const tabs = ['Changes', 'Before', 'After'].map((label) => ({ value: label, label }));
  function noteHeadings(...notes: string[]) {
    return [...new Set(notes.flatMap((note) => {
      const lines = note.split('\n');
      return lines.filter((line, index) => /^(?:#{1,6} +.+|\*\*.+?\*\*:?|[\p{L}][\p{L} /&’'-]{0,48}:)$/u.test(line)
        || (!lines[index - 1]?.trim() && lines[index + 1]?.trim() && /^\p{Lu}[\p{L} /&’'-]{0,48}$/u.test(line)));
    }))];
  }
  let unlisten: (() => void) | null = null;
  let starting: ReturnType<typeof sessionCoachStart> | null = null;
  let sequence = 0;
  const sessionId = $derived(session.id);
  const savedSummary = $derived(session.summary);
  const savedTranscript = $derived(session.transcript);
  const hasSavedNote = $derived(Boolean(savedSummary.trim()));
  const blocked = $derived(!availability || availability.reason !== null);
  const canPrefill = $derived(availability?.reason === null || availability?.reason === 'busy');
  const reason = $derived(availability?.reason === 'recording'
    ? "Recording in progress · The coach isn't available while you're recording."
    : availability?.reason === 'unsupported' || availability?.reason === 'loadFailed'
      ? 'Summaries unavailable · Coach unavailable.'
      : availability?.sessionMessage ?? 'Checking whether the coach is available…');
  const reasonId = $props.id();
  const voice = createCoachVoice({
    isDisabled: () => !visible || restoring || blocked || pending || stopping || accepting,
    onTranscript: (text) => { input = appendDictation(input, text); },
  });

  $effect(() => {
    sessionId;
    return () => {
      voice.cancel();
      voice.clearError();
    };
  });

  $effect(() => {
    if (!visible || restoring || blocked || pending || stopping || accepting) untrack(voice.cancel);
  });

  function reply(text: string) {
    messages.push({ side: 'coach', text, proposal: null });
  }

  function installChat(chat: SessionCoachChat | null) {
    if (!chat) {
      messages = []; history = []; candidate = null; expiresAt = null;
      return;
    }
    if (chat.expiresAt === null || chat.expiresAt <= Date.now()) {
      history = chat.messages;
      messages = [];
      candidate = null;
      expiresAt = null;
      return;
    }
    history = [];
    messages = chat.messages;
    const proposal = messages.find((message) => message.proposal?.id === chat.candidateId)?.proposal;
    candidate = proposal && proposal.base === session.summary ? proposal : null;
    expiresAt = chat.expiresAt;
  }

  $effect(() => {
    const id = sessionId;
    if (!hasSavedNote) {
      installChat(null);
      return;
    }
    let open = true;
    const loading = sessionCoachChat(id).then((chat) => {
      if (open) installChat(chat);
    }).catch((error) => {
      if (open) reply(String(error));
    }).finally(() => {
      if (chatLoading === loading) chatLoading = undefined;
    });
    chatLoading = loading;
    return () => { open = false; sequence++; };
  });

  $effect(() => {
    if (!visible) return;
    return () => {
      if (pending) void stop();
      restoring = false;
    };
  });

  $effect(() => {
    if (!visible || restoring || !canPrefill) return;
    // A saved note/transcript change invalidates the previous prefill.
    const id = sessionId;
    const summary = savedSummary;
    const transcript = savedTranscript;
    if (!summary || transcript == null) return;
    const current = `${chatGeneration}-${crypto.randomUUID()}`;
    panelId = current;
    const prefill = sessionCoachPrefill(id, current).catch(() => {});
    prefillReady = prefill;
    return () => {
      if (prefillReady === prefill) prefillReady = undefined;
      void prefill.then(() => sessionCoachClose(current)).catch(() => {});
    };
  });

  $effect(() => {
    if (!visible || expiresAt === null || pending || accepting) return;
    const timer = setTimeout(expireChat, Math.max(0, expiresAt - Date.now()));
    return () => clearTimeout(timer);
  });

  function expireChat() {
    installChat({ messages: $state.snapshot(messages), candidateId: null, expiresAt: null });
  }

  function touchChat() {
    expiresAt = Date.now() + chatLifetime;
  }

  async function revealEnd() {
    await tick();
    chatEnd?.scrollIntoView?.({ block: 'nearest' });
  }

  function selectView(id: string, value: string) {
    proposalViews[id] = value;
    // A taller diff can push the last proposal’s actions behind the composer.
    if (!restoring && messages.at(-1)?.proposal?.id === id) void revealEnd();
  }

  $effect(() => {
    if ((messages.length || restoring) && chatEnd) void revealEnd();
  });

  $effect(() => {
    if (blocked && availability?.reason !== 'busy' && pending) void stop();
  });

  $effect(() => {
    if (candidate && candidate.base !== session.summary) {
      candidate = null;
      untrack(() => reply('The note changed. Ask for a new revision to review.'));
    }
  });

  async function send(request: string) {
    if (!request || pending || stopping || accepting || blocked || restoring) return;
    voice.cancel();
    voice.clearError();
    const current = ++sequence;
    let requestStart: typeof starting = null;
    pending = true;
    backendStage = displayStage = 0;
    clearStageTimer();
    input = '';
    try {
      if (chatLoading) await chatLoading;
      if (current !== sequence) return;
      if (expiresAt !== null && expiresAt <= Date.now()) expireChat();
      if (beforeSend && !await beforeSend()) throw new Error('Save the note before asking the Coach.');
      if (prefillReady) await prefillReady;
      if (current !== sequence) return;
      const base = session.summary;
      messages.push({ side: 'person', text: request, proposal: null });
      requestStart = sessionCoachStart(session.id, request, (result) => {
        if (current !== sequence || result.sessionId !== session.id || (job && job !== result.jobId)) return;
        clearStageTimer();
        pending = false;
        touchChat();
        history = [];
        job = null;
        unlisten?.(); unlisten = null;
        if (result.outcome.kind === 'candidate') {
          if (session.summary !== base) {
            reply('The note changed. Ask for a new revision to review.');
            return;
          }
          messages.push({
            side: 'coach', text: "Here's the change. Use it, or keep the old one?",
            proposal: { id: result.outcome.candidateId, note: result.outcome.note, base, section: '', accepted: false },
          });
          candidate = { id: result.outcome.candidateId, base };
        } else reply(result.outcome.message);
      }, (stopped) => {
        if (current !== sequence || stopped.sessionId !== session.id || (job && job !== stopped.jobId)) return;
        clearStageTimer();
        pending = false; job = null; history = []; touchChat(); stoppedReply();
        unlisten?.(); unlisten = null;
      }, candidate?.id ?? null, panelId, (stage: SessionCoachStage) => {
        if (current !== sequence || !pending) return;
        backendStage = Math.max(backendStage, stageIndices[stage]);
        advanceDisplayStage();
      });
      starting = requestStart;
      const started = await requestStart;
      if (current === sequence) { history = []; touchChat(); }
      if (current === sequence && pending) { job = started.jobId; unlisten = started.unlisten; }
      else started.unlisten();
    } catch (error) {
      if (current === sequence) { clearStageTimer(); pending = false; job = null; reply(String(error)); input = request; }
    } finally {
      if (starting === requestStart) starting = null;
    }
  }

  function stoppedReply() {
    reply(candidate ? 'Stopped. Your note and earlier proposal are unchanged.' : 'Stopped. Your note is unchanged.');
  }

  async function stop() {
    if (stopping) return;
    const id = job;
    const start = starting;
    sequence++;
    stopping = true;
    clearStageTimer();
    pending = false;
    job = null;
    unlisten?.(); unlisten = null;
    try {
      const jobId = id ?? (await start)?.jobId;
      if (jobId) { await sessionCoachStop(jobId); history = []; touchChat(); }
      stoppedReply();
    } catch (error) {
      reply(String(error));
    } finally {
      stopping = false;
    }
  }

  async function clearChat() {
    if (pending || stopping || accepting || restoring) return;
    voice.cancel();
    voice.clearError();
    accepting = true;
    const current = ++sequence;
    try {
      await sessionCoachClear(sessionId, panelId);
      if (current !== sequence) return;
      installChat(null);
      chatGeneration++;
      input = '';
      proposalViews = {};
      onClear?.();
    } catch (error) {
      if (current === sequence) reply(String(error));
    } finally {
      accepting = false;
    }
  }

  async function accept() {
    if (!candidate || pending || stopping || blocked || accepting || restoring) return;
    accepting = true;
    const { id } = candidate;
    const current = sequence;
    messages.push({ side: 'person', text: 'Use This', proposal: null });
    try {
      const draftSaved = !beforeAccept || await beforeAccept();
      if (current !== sequence || candidate?.id !== id) return;
      if (!draftSaved) {
        reply('I couldn’t save your draft, so I didn’t apply the change. Try Use This again.');
        return;
      }
      if (blocked) return;
      if (candidate.base !== session.summary) {
        candidate = null;
        reply('The note changed. Ask for a new revision to review.');
        return;
      }
      const updated = await sessionCoachAccept(session.id, id);
      if (current !== sequence) {
        void sessionCoachStyleDiscard(id).catch(() => {});
        return;
      }
      candidate = null;
      onUpdate?.(updated, id);
      touchChat();
      const proposal = messages.find((message) => message.proposal?.id === id)?.proposal;
      if (proposal) proposal.accepted = true;
      messages.push({ side: 'coach', text: 'Updated this session note.', acceptedEditId: id, proposal: null });
    } catch (error) {
      const text = String(error);
      reply(text);
      if (text.includes('changed') || text.includes('no longer')) candidate = null;
    } finally {
      accepting = false;
    }
  }
  async function keepOldNote() {
    if (!candidate || pending || stopping || accepting || restoring) return;
    const current = sequence;
    accepting = true;
    try {
      await sessionCoachKeep(session.id, candidate.id);
      if (current !== sequence) return;
      candidate = null;
      touchChat();
      messages.push({ side: 'person', text: 'Keep the Old One', proposal: null });
      reply('Kept your note as it was. What else would you like to change?');
    } catch (error) {
      if (current === sequence) reply(String(error));
    } finally {
      accepting = false;
    }
  }
</script>

{#snippet turn(message: (typeof messages)[number], activeId?: string)}
  <ChatBubble side={message.side}>{message.text}{#if message.acceptedEditId && !restoring}{@render styleOfferPrompt?.(message.acceptedEditId)}{/if}</ChatBubble>
  {#if message.proposal}
    {@const active = message.proposal.id === activeId}
    <section class="candidate" aria-label={active ? 'Candidate note' : 'Earlier proposal'}>
      {@render comparison(message.proposal)}
      {#if active && !restoring && !accepting}{@render proposalActions(pending || stopping)}{/if}
    </section>
  {/if}
{/snippet}

{#snippet comparison(proposal: Pick<SessionCoachProposal, 'id' | 'note' | 'base'>)}
  {@const tab = proposalViews[proposal.id] ?? 'Changes'}
  <div class="proposal" class:current={currentProposalId === proposal.id}>
    {#if currentProposalId === proposal.id}
      <div class="current-note" role="status" aria-label="Selected — matches current session note">
        <svg viewBox="0 0 16 16" aria-hidden="true"><circle cx="8" cy="8" r="7" /><path d="m4.5 8 2.2 2.2 4.8-5" /></svg>
        <span>Current note</span>
      </div>
    {/if}
    <SegmentedControl label="Compare notes" options={tabs}
      bind:value={() => tab, (value) => selectView(proposal.id, value)} fullWidth />
    <!-- svelte-ignore a11y_no_noninteractive_tabindex (The full note scrolls independently.) -->
    <div class="comparison" role="region" aria-label="Note comparison" tabindex="0">
      <DiffView before={tab === 'Changes' ? proposal.base : undefined}
        after={tab === 'Before' ? proposal.base : proposal.note} headings={noteHeadings(proposal.base, proposal.note)} separateBulletLines />
    </div>
  </div>
{/snippet}

{#snippet proposalActions(disabled: boolean)}
  <ReplyChips options={['Use This']} primary skipFirst skipLabel="Keep the Old One" onSkip={keepOldNote}
    onReply={accept} {disabled} replyDisabled={blocked} />
{/snippet}

{#snippet conversation()}
  <div class="conversation">
    {#if !restoring && messages.length}
      <div><Button variant="link" disabled={pending || stopping || accepting} onclick={clearChat}>Clear chat</Button></div>
    {/if}
    <div class="messages" role="log" aria-label="Coach conversation">
      {#each restoring ? history : messages as message}
        {@render turn(message, restoring ? undefined : candidate?.id)}
      {/each}
      {#if pending}
        <div class="live-status" role="status" aria-live="polite" aria-label="Coach progress">
          <div class="speaker"><Sparkles size={12} /> Coach</div>
          <ol class="status-steps">
            {#each stageLabels as label, index}
              <li aria-current={index === displayStage ? 'step' : undefined} class:complete={index < displayStage}
                class:active={index === displayStage} class:upcoming={index > displayStage}>
                <span class="step-indicator">
                  {#if index < displayStage}
                    <svg viewBox="0 0 16 16" aria-hidden="true"><path d="m3.5 8 3 3 6-6" /></svg>
                  {/if}
                </span>
                <span>{label}</span>
              </li>
            {/each}
          </ol>
        </div>
      {/if}
    </div>
    {#if !restoring}{@render styleOffer?.()}{/if}
    <div class="chat-end" bind:this={chatEnd}></div>
  </div>
{/snippet}

<section class="coach-layout" aria-label={visible ? 'Session Coach' : undefined}>
  {#if children}{@render children(conversation)}
  {:else if visible}{@render conversation()}{/if}
  {#if visible}
    <div class="coach-slot">
      {#if blocked}<span id={reasonId} hidden>{reason}</span>{/if}
      {#if !restoring && showTop}
        <IconButton aria-label="Scroll to top of session" onclick={scrollToTop}>↑</IconButton>
      {/if}
      <ChatComposer bind:value={input} label="Ask Coach to change the note"
        placeholder={restoring ? 'Chat history is read-only' : blocked && !pending ? reason : 'Ask about this session or change the note…'}
        describedBy={blocked && !pending ? reasonId : undefined} hideValue={blocked && !pending}
        disabled={restoring || blocked || stopping || accepting} oninput={voice.clearError}
        voiceState={voice.status} voiceError={voice.error} onVoiceToggle={voice.toggle} onVoiceCancel={voice.cancel}
        onSend={send} onStop={pending ? stop : undefined} />
      {#if restoring}
        <Button onclick={() => { restoring = false; proposalViews = {}; }}>Close chat history</Button>
      {:else}
        {#if history.length}
          <Button disabled={pending || stopping} onclick={() => { restoring = true; }}>Restore chat history</Button>
        {/if}
        {#if availability?.retry === 'tryAgain'}
          <Button onclick={() => void retrySummaryModel().catch((error) => reply(String(error)))}>Try Again</Button>
        {/if}
      {/if}
    </div>
  {/if}
</section>

<style>
  .coach-layout { flex: 1; min-height: 0; display: flex; flex-direction: column; }
  .coach-slot { flex: none; border-block-start: 1px solid var(--theme-separator); padding: 7px 4px 0; display: flex; align-items: center; gap: 6px; }
  .coach-slot :global(.chat-composer) { flex: 1; min-width: 0; }
  .coach-slot > :global(button) { flex: none; }
  .conversation, .messages, .candidate { display: flex; flex-direction: column; gap: 5px; }
  .live-status { width: fit-content; padding: 4px 7px; }
  .speaker { display: flex; align-items: center; gap: 4px; margin: 0 0 5px; font-size: var(--font-size-caption); color: var(--theme-secondary-text); }
  .speaker :global(svg) { color: var(--theme-accent); }
  .status-steps { list-style: none; margin: 0; padding: 0; display: grid; gap: 5px; }
  .status-steps li { display: flex; align-items: center; gap: 7px; font-size: var(--font-size-caption); }
  .step-indicator { width: 14px; height: 14px; box-sizing: border-box; flex: none; display: grid; place-items: center; border: 1.5px solid var(--theme-separator); border-radius: 50%; }
  .step-indicator svg { width: 11px; height: 11px; fill: none; stroke: var(--theme-on-accent); stroke-width: 2; stroke-linecap: round; stroke-linejoin: round; }
  .complete .step-indicator { background: var(--theme-switch-on); border-color: var(--theme-switch-on); }
  .complete { color: var(--theme-secondary-text); }
  .active { color: var(--theme-text); }
  .active .step-indicator { border-block-start-color: var(--theme-accent); border-inline-end-color: var(--theme-accent); }
  .upcoming { color: var(--theme-secondary-text); }
  .current-note { display: flex; align-items: center; gap: 5px; margin: 0 0 6px; color: var(--theme-text); font-size: var(--font-size-caption); }
  .current-note svg { width: 15px; height: 15px; fill: var(--theme-switch-on); stroke: var(--theme-on-accent); stroke-width: 1.5; stroke-linecap: round; stroke-linejoin: round; }
  .current-note circle { stroke: none; }
  .proposal.current { border-color: color-mix(in srgb, var(--theme-switch-on) 48%, var(--theme-separator)); }
  @media (prefers-reduced-motion: no-preference) {
    .live-status { animation: unfurl 180ms ease-out both; }
    .active .step-indicator { animation: spin 1s linear infinite; }
  }
  @media (prefers-reduced-motion: reduce) {
    .live-status { transition: none; }
  }
  @keyframes spin { to { transform: rotate(360deg); } }
  @keyframes unfurl { from { opacity: 0; clip-path: inset(0 0 100%); } to { opacity: 1; clip-path: inset(0); } }
  /* The design's 16px gap between the last reply buttons and the composer line, scrolled to the end, is this 4px
     plus the 12px bottom padding of the scroll area (SummaryPanel's .session-scroll); .chat-end cancels its flex gap. */
  .conversation:has(:global(.message)) { border-block-start: 1px solid var(--theme-separator); padding-block: 8px 4px; }
  .chat-end { margin-block-start: -5px; scroll-margin-block-end: 16px; }
  .proposal { border: 1px solid var(--theme-separator); border-radius: var(--radius-card); padding: 8px; background: var(--theme-surface); }
  .comparison { max-height: 14rem; overflow: auto; padding: 4px; font-size: var(--font-size-caption); }
</style>
