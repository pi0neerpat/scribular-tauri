<script lang="ts">
  import type { Snippet } from 'svelte';

  let { label, children }: { label?: string; children: Snippet } = $props();
</script>

<div role="toolbar" aria-label={label} data-tauri-drag-region>{@render children()}</div>

<style>
  div { display: flex; align-items: center; gap: 8px; box-sizing: border-box; height: 52px; padding: 0 12px; background: var(--theme-surface); border-bottom: 1px solid var(--theme-separator); }
</style>
