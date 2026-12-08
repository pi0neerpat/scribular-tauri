<script lang="ts">
  import { openSettings, retrySummaryModel } from '../api';
  import { Button, Plus, Sparkles } from '../ui';
  import type { CoachAvailability } from '../types/CoachAvailability';

  let { availability, label = 'New Style from Example Note…', onOpen, showRetry = false, variant = 'pill', icon }:
    { availability: CoachAvailability | null; label?: string; onOpen: (opener: HTMLElement) => void; showRetry?: boolean; variant?: 'pill' | 'primary' | 'link'; icon?: 'plus' | 'sparkles' } = $props();
  const descriptionId = $props.id();
  let blocked = $derived(!availability || availability.reason !== null);
  let message = $derived(availability?.message ?? (blocked ? 'Checking whether the coach is available…' : ''));
  let retrying = $state(false);
  let retryError = $state(false);

  $effect(() => {
    availability;
    retryError = false;
  });

  async function retry() {
    const requested = availability;
    retrying = true;
    retryError = false;
    try {
      if (requested?.retry === 'license') await openSettings('License');
      else if (requested?.retry === 'tryAgain') await retrySummaryModel();
    } catch {
      if (availability === requested) retryError = true;
    } finally {
      retrying = false;
    }
  }
</script>

{#snippet contents()}
  {#if icon === 'plus'}<Plus size={13} />{:else if icon === 'sparkles'}<Sparkles size={13} />{/if}
  {label}
{/snippet}

<span class="entry" title={message || undefined}>
  <Button {variant} class="coach-entry" aria-disabled={blocked} aria-describedby={blocked ? descriptionId : undefined}
    onclick={(event) => { if (!blocked) onOpen(event.currentTarget); }}>{@render contents()}</Button>
  {#if blocked}<span class="coach-entry-description" id={descriptionId}>{message}</span>{/if}
</span>
{#if showRetry && availability?.retry}
  <Button disabled={retrying} onclick={retry}>{availability.retry === 'license' ? 'Enter License…' : 'Try Again'}</Button>
{/if}
{#if retryError && showRetry && availability?.retry}<span role="alert">Couldn’t try again. Please try in a moment.</span>{/if}

<style>
  .entry { display: inline-block; }
  .entry :global(.coach-entry) { display: inline-flex; align-items: center; gap: 4px; }
  .entry :global(button[aria-disabled='true']) { opacity: .52; cursor: default; }
  .coach-entry-description { position: absolute; width: 1px; height: 1px; overflow: hidden; clip-path: inset(50%); }
</style>
