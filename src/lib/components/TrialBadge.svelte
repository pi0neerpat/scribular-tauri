<script lang="ts">
  import { accessState, badgeText } from '../license';
  import Button from '../ui/Button.svelte';

  let { onclick }: { onclick: () => void } = $props();
</script>

{#if $accessState}
  <Button class="trial-pill" {onclick} data-testid="license-badge">{badgeText($accessState)}</Button>
{/if}

<style>
  :global(button.trial-pill) {
    min-height: var(--control-height, 28px);
    padding: 0 12px;
    border-color: color-mix(in srgb, var(--theme-text) 12%, transparent);
    background: var(--theme-surface);
    color: var(--theme-secondary-text);
    font-size: var(--font-size-body);
    font-weight: 500;
    white-space: nowrap;
  }
</style>
