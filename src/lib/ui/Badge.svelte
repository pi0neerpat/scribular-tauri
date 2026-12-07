<script lang="ts">
  import type { HTMLAttributes } from 'svelte/elements';

  let { tone = 'gray', children, ...attrs }: HTMLAttributes<HTMLSpanElement> & { tone?: 'gray' | 'blue' } = $props();
</script>

<span {...attrs} class:blue={tone === 'blue'}>{@render children?.()}</span>

<style>
  span { display: inline-block; border-radius: 999px; padding: 2px 8px; font-size: var(--font-size-caption); background: var(--theme-card); color: var(--theme-secondary-text); }
  .blue { background: color-mix(in srgb, var(--theme-info) 14%, var(--theme-surface)); color: color-mix(in srgb, var(--theme-info) 80%, var(--theme-text)); }
</style>
