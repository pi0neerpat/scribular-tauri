<script lang="ts">
  import type { HTMLAttributes } from 'svelte/elements';

  let { tone = 'info', children, class: extra, ...attrs }: HTMLAttributes<HTMLDivElement> & { tone?: 'info' | 'warning' | 'error' } = $props();
</script>

<div {...attrs} class={[tone, extra]}>{@render children?.()}</div>

<style>
  div { padding: 8px 11px; border-radius: var(--radius-card); border-inline-start: 3px solid var(--signal); background: color-mix(in srgb, var(--signal) 12%, var(--theme-surface)); color: var(--theme-text); }
  .info { --signal: var(--theme-info); }
  .warning { --signal: var(--theme-warning); }
  .error { --signal: var(--theme-danger); }
</style>
