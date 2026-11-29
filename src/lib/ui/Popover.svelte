<script lang="ts">
  import type { HTMLAttributes } from 'svelte/elements';

  let { open, children, ...attrs }: HTMLAttributes<HTMLDivElement> & { open: boolean } = $props();
</script>

{#if open}<div {...attrs}>{@render children?.()}</div>{/if}

<style>
  div { position: absolute; inset-block-start: calc(100% + 8px); inset-inline-start: 0; z-index: 1; width: max-content; max-width: calc(100vw - 24px); padding: 6px; border: 1px solid var(--theme-separator); border-radius: var(--radius-card); background: var(--theme-surface); color: var(--theme-text); box-shadow: var(--shadow-popover); }
  div::before { content: ''; position: absolute; top: -5px; inset-inline-start: 12px; width: 8px; height: 8px; rotate: 45deg; border-top: 1px solid var(--theme-separator); border-left: 1px solid var(--theme-separator); background: inherit; }
</style>
