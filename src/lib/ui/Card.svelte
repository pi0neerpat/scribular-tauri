<script lang="ts">
  import type { Snippet } from 'svelte';

  let { children, label }: { children: Snippet; label?: string } = $props();
</script>

<div role={label ? 'group' : undefined} aria-label={label}>{@render children()}</div>

<style>
  div { border: 1px solid var(--theme-separator); border-radius: var(--radius-card); background: var(--theme-card); }
</style>
