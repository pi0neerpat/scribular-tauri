<script lang="ts">
  import type { Snippet } from 'svelte';

  let { label, children }: { label: string; children?: Snippet } = $props();
</script>

<header><h2>{label}</h2>{@render children?.()}</header>

<style>
  header { display: flex; align-items: center; justify-content: space-between; gap: 8px; }
  h2 { margin: 0; color: var(--theme-heading); font-size: var(--font-size-title); }
</style>
