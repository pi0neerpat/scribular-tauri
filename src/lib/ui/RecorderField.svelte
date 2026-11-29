<script lang="ts">
  import type { HTMLButtonAttributes } from 'svelte/elements';

  let { recording = false, children, ...attrs }: HTMLButtonAttributes & { recording?: boolean } = $props();
</script>

<button {...attrs} type="button" aria-pressed={recording}>{@render children?.()}</button>

<style>
  button { min-height: var(--control-height); padding: 2px 8px; border: 1px solid var(--theme-separator); border-radius: var(--radius-control); background: var(--theme-card); color: var(--theme-text); box-shadow: none; }
  button[aria-pressed='true'] { border-color: var(--theme-accent); }
  button:disabled { opacity: .55; }
</style>
