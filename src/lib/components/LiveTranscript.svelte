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

  let preEl = $state<HTMLPreElement | undefined>();
  let pinnedToBottom = true;

  $effect(() => {
    if (text && shownAtMs === null) shownAtMs = activeElapsedMs;
  });

  $effect(() => {
    void text;
    if (!collapsed && preEl && pinnedToBottom) {
      preEl.scrollTop = preEl.scrollHeight;
    }
  });

  $effect(() => {
    const id = sessionId;
    segments = { mic: [], system: [] };
    manuallyVisible = null;
    shownAtMs = null;
    pinnedToBottom = true;
    const unlisten = onSessionSegments((s) => {
      if (s.sessionId === id) segments[s.source].push(...s.segments);
    });
    return () => {
      unlisten.then((fn) => fn());
    };
  });

  function onTranscriptScroll() {
    if (!preEl) return;
    pinnedToBottom = preEl.scrollHeight - preEl.scrollTop - preEl.clientHeight <= 16;
  }

  function toggleTranscript() {
    if (collapsed) pinnedToBottom = true;
    manuallyVisible = collapsed;
  }
</script>

{#if text}
  <div class="transcript" class:is-collapsed={collapsed}>
    <Button class={['disclosure', collapsed && 'collapsed-pill']} aria-expanded={!collapsed} aria-controls={collapsed ? undefined : transcriptId} onclick={toggleTranscript}>
      <span class="disclosure-chevron" class:collapsed aria-hidden="true"><ChevronDown size={13} /></span>
      {collapsed ? 'Show Transcript' : 'Hide Transcript'}
    </Button>
    {#if !collapsed}
      <Card><pre bind:this={preEl} id={transcriptId} onscroll={onTranscriptScroll}>{text}</pre></Card>
    {/if}
  </div>
{:else if waiting}
  <p class="waiting">Live transcript will start when the current summary finishes.</p>
{/if}

<style>
  .transcript {
    width: 100%;
    max-width: 514px;
    max-height: 100%;
    min-height: 0;
    display: flex;
    flex-direction: column;
    align-items: stretch;
    gap: 5px;
    margin-block-end: 0;
  }
  .transcript.is-collapsed {
    width: auto;
    align-items: center;
  }
  .transcript > :global(div) {
    flex: 0 1 auto;
    min-height: 0;
    width: 100%;
    max-width: 100%;
    display: flex;
    flex-direction: column;
    overflow: hidden;
    border-color: color-mix(in srgb, var(--theme-text) 10%, var(--theme-separator));
    background: color-mix(in srgb, var(--theme-card) 84%, transparent);
    backdrop-filter: blur(12px);
  }
  .transcript :global(.disclosure) {
    align-self: flex-start;
    display: inline-flex;
    align-items: center;
    gap: 4px;
    min-height: 20px;
    padding: 0 4px;
    background: transparent;
    color: var(--theme-secondary-text);
    font-size: var(--font-size-caption);
    font-weight: 500;
    white-space: nowrap;
  }
  .transcript :global(.disclosure.collapsed-pill) {
    align-self: center;
    gap: 6px;
    height: 30px;
    min-height: 30px;
    padding: 0 13px 0 11px;
    border: 1px solid color-mix(in srgb, var(--theme-text) 12%, var(--theme-separator));
    border-radius: 999px;
    background: color-mix(in srgb, var(--theme-card) 84%, transparent);
    backdrop-filter: blur(12px);
    box-shadow: var(--shadow-record-disc);
    color: color-mix(in srgb, var(--theme-text) 90%, transparent);
    font-size: 11.5px;
    font-weight: 500;
  }
  .transcript :global(.disclosure.collapsed-pill:hover) {
    border-color: color-mix(in srgb, var(--theme-text) 22%, var(--theme-separator));
    background: color-mix(in srgb, var(--theme-card) 92%, transparent);
  }
  .disclosure-chevron { display: inline-flex; color: var(--theme-secondary-text); }
  .collapsed { rotate: -90deg; }
  pre {
    flex: 1 1 auto;
    min-height: 0;
    margin: 0;
    padding: 9px 13px 10px;
    overflow-y: auto;
    overscroll-behavior: contain;
    mask-image: linear-gradient(to bottom, transparent 0, black 10px, black 100%);
    font: inherit;
    font-size: 12px;
    line-height: 1.45;
    overflow-wrap: anywhere;
    white-space: pre-wrap;
    color: var(--theme-heading);
  }
  .waiting {
    margin: 0;
    text-align: center;
    font-size: var(--font-size-caption);
    color: var(--theme-secondary-text);
  }
</style>
