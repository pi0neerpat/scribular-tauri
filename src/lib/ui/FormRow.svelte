<script lang="ts">
  import type { Snippet } from 'svelte';

  let { title, caption, for: control, controlNamesTitle = false, children }: {
    title?: string; caption?: string; for?: string; controlNamesTitle?: boolean; children?: Snippet;
  } = $props();
</script>

<div class="row" data-form-row>
  {#if title || caption}
    <div>
      {#if control}<label for={control} aria-hidden={controlNamesTitle || undefined}>{title}</label>{:else if title}<div>{title}</div>{/if}
      {#if caption}<div class="caption">{caption}</div>{/if}
    </div>
  {/if}
  {#if children}<div class="controls">{@render children()}</div>{/if}
</div>

<style>
  .row { display: flex; align-items: center; justify-content: space-between; gap: 10px; padding: 9px 12px; }
  :global([data-form-row]) + .row { border-top: 1px solid var(--theme-separator); }
  .caption { color: var(--theme-secondary-text); font-size: var(--font-size-caption); margin-top: 2px; }
  .controls { display: flex; align-items: center; gap: 6px; flex-wrap: wrap; }
</style>
