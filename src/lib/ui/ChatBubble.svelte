<script lang="ts">
  import type { Snippet } from 'svelte';
  import Sparkles from './icons/Sparkles.svelte';

  let { side = 'coach', showLabel = true, children }: {
    side?: 'coach' | 'person';
    showLabel?: boolean;
    children: Snippet;
  } = $props();
</script>

<div class="message" class:person={side === 'person'}>
  {#if side === 'coach' && showLabel}
    <div class="speaker"><Sparkles size={14} /> Coach</div>
  {/if}
  <div class="bubble">{@render children()}</div>
</div>

<style>
  .message { max-width: 87%; width: fit-content; }
  .speaker { display: flex; align-items: center; gap: 5px; margin: 0 0 4px 8px; font-size: 12.5px; color: var(--theme-secondary-text); }
  .speaker :global(svg) { color: var(--theme-accent); }
  .bubble { border-radius: 16px; padding: 10px 14px; font-size: 14.5px; line-height: 1.45; background: color-mix(in srgb, var(--theme-text) 9%, var(--theme-surface)); overflow-wrap: anywhere; }
  .person { margin-inline-start: auto; }
  .person .bubble { background: var(--theme-accent); color: var(--theme-on-accent); }
</style>
