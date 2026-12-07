<script lang="ts">
  import { Button } from '../ui';

  let { inSession = false, transcriptReady = false, loadFailed = false, retrying = false, onRetry }: {
    inSession?: boolean; transcriptReady?: boolean; loadFailed?: boolean; retrying?: boolean; onRetry?: () => void;
  } = $props();
</script>

{#if inSession}
  <p><strong>{loadFailed ? "Notes couldn't load." : "Notes can't be written on this Mac."}</strong>{#if !loadFailed && transcriptReady}{' '}Your transcript is ready, and you can copy it.{/if}</p>
  {#if loadFailed && onRetry}<Button disabled={retrying} onclick={onRetry}>Try Again</Button>{/if}
{:else if loadFailed}
  <p>Summaries couldn't load. Recording and transcription still work.</p>
  {#if onRetry}<button disabled={retrying} onclick={onRetry}>Try Again</button>{/if}
{:else}
  <p>Summaries aren't available on this Mac. Recording and transcription still work.</p>
{/if}
