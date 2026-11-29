<script lang="ts">
  import type { HTMLButtonAttributes } from 'svelte/elements';

  let { selected = false, children, ...attrs }: HTMLButtonAttributes & { selected?: boolean } = $props();
</script>

<button {...attrs} type="button" aria-current={selected ? 'page' : undefined} class:selected>{@render children?.()}</button>

<style>
  button { box-sizing: border-box; display: flex; align-items: center; gap: 8px; width: 100%; padding: 5px 8px; border: 1px solid transparent; border-radius: var(--radius-control); text-align: start; background: transparent; color: var(--theme-text); box-shadow: none; }
  button:not(:disabled):not(.selected):hover { background: var(--theme-card); }
  button.selected { background: var(--theme-selected-bg); border-color: var(--theme-selected-border); }
  button:disabled { opacity: .55; }
</style>
