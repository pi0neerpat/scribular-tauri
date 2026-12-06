<script lang="ts">
  import type { Snippet } from 'svelte';

  let { label, children }: { label: string; children: Snippet } = $props();
</script>

<div class="bar" role="group" aria-label={label}>
  <span>{label}</span>
  <div class="actions">{@render children()}</div>
</div>

<style>
  .bar { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 6px; padding-top: 8px; border-top: 1px solid var(--theme-separator); color: var(--theme-secondary-text); }
  .actions { display: flex; flex-wrap: wrap; justify-content: flex-end; gap: 5px; margin-inline-start: auto; }
</style>
