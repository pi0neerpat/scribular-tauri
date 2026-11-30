<script lang="ts">
  // The transcript so far, from `session://segments` while the session
  // records and drains. Segments from before a window reload are not shown.
  import { onSessionSegments } from '../api';
  import { liveTranscript, wordCount, type SourceSegments } from '../transcript';
  import { Button, Card, ChevronDown } from '../ui';

  let { sessionId, labeled, waiting = false, activeElapsedMs = 0 }: { sessionId: string; labeled: boolean; waiting?: boolean; activeElapsedMs?: number } = $props();
  const transcriptId = $props.id();

  let segments = $state<SourceSegments>({ mic: [], system: [] });
  let text = $derived(liveTranscript(segments, labeled));
  let manuallyVisible = $state<boolean | null>(null);
  // Active time when text first showed; transcription arrives in batches, so keep it up 20s before auto-hiding.
  let shownAtMs = $state<number | null>(null);
  let collapsed = $derived(manuallyVisible === null
    ? shownAtMs !== null && activeElapsedMs - shownAtMs >= 20_000
      && (activeElapsedMs >= 60_000 || (wordCount(liveTranscript({ mic: segments.mic, system: [] }, false), false) >= 20
        && (!labeled || wordCount(liveTranscript({ mic: [], system: segments.system }, false), false) >= 20)))
    : !manuallyVisible);

  $effect(() => {
    if (text && shownAtMs === null) shownAtMs = activeElapsedMs;
  });

  $effect(() => {
    const id = sessionId;
    segments = { mic: [], system: [] };
    manuallyVisible = null;
    shownAtMs = null;
    const unlisten = onSessionSegments((s) => {
      if (s.sessionId === id) segments[s.source].push(...s.segments);
    });
    return () => {
      unlisten.then((fn) => fn());
    };
  });
</script>

{#if text}
  <div class="transcript">
    <Button class="disclosure" aria-label={collapsed ? 'Show Transcript' : 'Hide Transcript'} aria-expanded={!collapsed} aria-controls={collapsed ? undefined : transcriptId} onclick={() => (manuallyVisible = collapsed)}>
      <span class:collapsed aria-hidden="true"><ChevronDown size={14} /></span>
      {collapsed ? 'Show transcript' : 'Hide transcript'}
    </Button>
    {#if !collapsed}<Card><pre id={transcriptId}>{text}</pre></Card>{/if}
  </div>
{:else if waiting}
  <p class="waiting">Live transcript will start when the current summary finishes.</p>
{/if}

<style>
  .transcript { display: grid; justify-items: center; gap: 4px; margin-block-end: 12px; }
  .transcript :global(.disclosure) {
    display: flex; align-items: center; gap: 4px; background: transparent;
    color: var(--theme-secondary-text); font-size: var(--font-size-caption);
    text-transform: capitalize;
  }
  .transcript span { display: inline-flex; }
  .collapsed { rotate: -90deg; }
  pre {
    margin: 0;
    padding: 10px 14px;
    max-width: 56ch;
    font: inherit;
    line-height: 1.5;
    overflow-wrap: anywhere;
    white-space: pre-wrap;
    color: var(--theme-heading);
  }
  .waiting { text-align: center; color: var(--theme-secondary-text); }
</style>
