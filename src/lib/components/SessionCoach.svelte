<script lang="ts">
  import { tick, untrack, type Snippet } from 'svelte';
  import { retrySummaryModel, sessionCoachAccept, sessionCoachStart, sessionCoachStop, sessionCoachStyleDiscard } from '../api';
  import type { CoachAvailability } from '../types/CoachAvailability';
  import type { Session } from '../types/Session';
  import { Button, ChatBubble, ChatComposer, DiffView, ReplyChips, SegmentedControl } from '../ui';

  let { session, availability, onUpdate, beforeAccept, styleOffer, styleOfferPrompt, children, visible = true }: {
    session: Session;
    availability: CoachAvailability | null;
    beforeAccept?: () => Promise<boolean>;
    onUpdate?: (session: Session, acceptedEditId: string) => void;
    styleOffer?: Snippet;
    styleOfferPrompt?: Snippet<[string]>;
    children?: Snippet<[Snippet]>;
    visible?: boolean;
  } = $props();
  let input = $state('');
  let requests = $state<string[]>([]);
  let messages = $state<{ side: 'coach' | 'person'; text: string; acceptedEditId?: string }[]>([]);
  let candidate = $state<{ id: string; note: string; base: string; messageIndex: number } | null>(null);
  let job = $state<string | null>(null);
  let pending = $state(false);
  let stopping = $state(false);
  let accepting = $state(false);
  let view = $state('Changes');
  let chatEnd = $state<HTMLDivElement>();
  const tabs = ['Changes', 'Before', 'After'].map((label) => ({ value: label, label }));
  const headings = $derived.by(() => {
    const notes = [session.summary, candidate?.note ?? ''];
    return [...new Set(notes.flatMap((note) => {
      const lines = note.split('\n');
      return lines.filter((line, index) => /^(?:#{1,6} +.+|\*\*.+?\*\*:?|[\p{L}][\p{L} /&’'-]{0,48}:)$/u.test(line)
        || (!lines[index - 1]?.trim() && lines[index + 1]?.trim() && /^\p{Lu}[\p{L} /&’'-]{0,48}$/u.test(line)));
    }))];
  });
  let unlisten: (() => void) | null = null;
  let starting: ReturnType<typeof sessionCoachStart> | null = null;
  let sequence = 0;
  const blocked = $derived(!availability || availability.reason !== null);
  const reason = $derived(availability?.reason === 'recording'
    ? "Recording in progress · The coach isn't available while you're recording."
    : availability?.reason === 'unsupported' || availability?.reason === 'loadFailed'
      ? 'Summaries unavailable · Coach unavailable.'
      : availability?.sessionMessage ?? 'Checking whether the coach is available…');
  const reasonId = $props.id();

  function reply(text: string) {
    messages.push({ side: 'coach', text });
  }

  $effect(() => {
    if (messages.length && chatEnd) {
      const end = chatEnd;
      void tick().then(() => end.scrollIntoView?.({ block: 'nearest' }));
    }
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

  $effect(() => () => {
    sequence++;
    unlisten?.();
    if (stopping) return;
    if (job) void sessionCoachStop(job).catch(() => {});
    else void starting?.then(({ jobId }) => sessionCoachStop(jobId)).catch(() => {});
  });

  async function send(request: string) {
    if (!request || pending || stopping || accepting || blocked) return;
    const base = session.summary;
    const priorRequests = candidate ? requests : [];
    const current = ++sequence;
    pending = true;
    input = '';
    messages.push({ side: 'person', text: request });
    try {
      starting = sessionCoachStart(session.id, request, (result) => {
        if (current !== sequence || result.sessionId !== session.id || (job && job !== result.jobId)) return;
        pending = false;
        job = null;
        unlisten?.(); unlisten = null;
        if (result.outcome.kind === 'candidate') {
          if (session.summary !== base) {
            reply('The note changed. Ask for a new revision to review.');
            return;
          }
          reply("Here's the change. Use it, or keep the old one?");
          candidate = { id: result.outcome.candidateId, note: result.outcome.note, base, messageIndex: messages.length - 1 };
          view = 'Changes';
          requests = [...priorRequests, request].slice(-10);
        } else reply(result.outcome.message);
      }, (stopped) => {
        if (current !== sequence || stopped.sessionId !== session.id || (job && job !== stopped.jobId)) return;
        pending = false; job = null; stoppedReply();
        unlisten?.(); unlisten = null;
      }, priorRequests, candidate?.id ?? null);
      const started = await starting;
      if (current === sequence && pending) { job = started.jobId; unlisten = started.unlisten; }
      else started.unlisten();
    } catch (error) {
      if (current === sequence) { pending = false; job = null; reply(String(error)); input = request; }
    } finally {
      starting = null;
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
    pending = false;
    job = null;
    unlisten?.(); unlisten = null;
    try {
      const jobId = id ?? (await start)?.jobId;
      if (jobId) await sessionCoachStop(jobId);
      stoppedReply();
    } catch (error) {
      reply(String(error));
    } finally {
      stopping = false;
    }
  }

  async function accept() {
    if (!candidate || pending || stopping || blocked || accepting) return;
    accepting = true;
    const { id } = candidate;
    const current = sequence;
    messages.push({ side: 'person', text: 'Use This' });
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
      messages.push({ side: 'coach', text: 'Updated this session note.', acceptedEditId: id });
    } catch (error) {
      const text = String(error);
      reply(text);
      if (text.includes('changed') || text.includes('no longer')) candidate = null;
    } finally {
      accepting = false;
    }
  }
  function keepOldNote() {
    candidate = null;
    messages.push({ side: 'person', text: 'Keep the Old One' });
    reply('Kept your note as it was. What else would you like to change?');
  }
</script>

{#snippet bubble(message: (typeof messages)[number])}
  <ChatBubble side={message.side}>{message.text}{#if message.acceptedEditId}{@render styleOfferPrompt?.(message.acceptedEditId)}{/if}</ChatBubble>
{/snippet}

{#snippet preparing()}
  {#if pending}
    <ChatBubble>{candidate ? 'Updating the proposal…' : 'Preparing your change…'}</ChatBubble>
  {/if}
{/snippet}

{#snippet conversation()}
  <div class="conversation">
    <div class="messages" role="log" aria-label="Coach conversation">
      {#each candidate ? messages.slice(0, candidate.messageIndex + 1) : messages as message}
        {@render bubble(message)}
      {/each}
      {#if candidate}
        <section class="candidate" aria-label="Candidate note">
          <div class="proposal">
            <SegmentedControl label="Compare notes" options={tabs} bind:value={view} fullWidth />
            <div class="comparison">
              <DiffView before={view === 'Changes' ? candidate.base : undefined}
                after={view === 'Before' ? candidate.base : candidate.note} {headings} changesOnly />
            </div>
          </div>
          {#each messages.slice(candidate.messageIndex + 1) as message}
            {@render bubble(message)}
          {/each}
          {@render preparing()}
          <ReplyChips options={['Use This']} primary skipFirst skipLabel="Keep the Old One" onSkip={keepOldNote}
            onReply={accept} disabled={pending || stopping || accepting} replyDisabled={blocked} />
        </section>
      {:else}
        {@render preparing()}
      {/if}
    </div>
    {@render styleOffer?.()}
    <div class="chat-end" bind:this={chatEnd}></div>
  </div>
{/snippet}

<section class="coach-layout" aria-label={visible ? 'Session Coach' : undefined}>
  {#if children}{@render children(conversation)}
  {:else if visible}{@render conversation()}{/if}
  {#if visible}
    <div class="coach-slot" class:with-retry={availability?.retry === 'tryAgain'}>
      {#if blocked}<span id={reasonId} hidden>{reason}</span>{/if}
      <ChatComposer bind:value={input} label="Ask Coach to change the note"
        placeholder={blocked && !pending ? reason : 'Ask the Coach for a change…'}
        describedBy={blocked && !pending ? reasonId : undefined} hideValue={blocked && !pending}
        disabled={blocked || stopping || accepting} onSend={send} onStop={pending ? stop : undefined} />
      {#if availability?.retry === 'tryAgain'}
        <Button onclick={() => void retrySummaryModel().catch((error) => reply(String(error)))}>Try Again</Button>
      {/if}
    </div>
  {/if}
</section>

<style>
  .coach-layout { flex: 1; min-height: 0; display: flex; flex-direction: column; }
  .coach-slot { flex: none; border-block-start: 1px solid var(--theme-separator); padding: 7px 4px 0; }
  .coach-slot.with-retry { display: grid; grid-template-columns: minmax(0, 1fr) auto; align-items: center; gap: 6px; }
  .conversation, .messages, .candidate { display: flex; flex-direction: column; gap: 5px; }
  /* The design's 16px gap between the last reply buttons and the composer line, scrolled to the end, is this 4px
     plus the 12px bottom padding of the scroll area (SummaryPanel's .session-scroll); .chat-end cancels its flex gap. */
  .conversation:has(:global(.message)) { border-block-start: 1px solid var(--theme-separator); padding-block: 8px 4px; }
  .chat-end { margin-block-start: -5px; scroll-margin-block-end: 16px; }
  .proposal { border: 1px solid var(--theme-separator); border-radius: var(--radius-card); padding: 8px; background: var(--theme-surface); }
  .comparison { max-height: 14rem; overflow: auto; padding: 4px; font-size: var(--font-size-caption); }
</style>
