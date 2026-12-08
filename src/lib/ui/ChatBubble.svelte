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
    <div class="speaker"><Sparkles size={12} /> Coach</div>
  {/if}
  <div class="bubble">{@render children()}</div>
</div>

<style>
  .message { max-width: 87%; width: fit-content; }
  .speaker { display: flex; align-items: center; gap: 4px; margin: 0 0 3px 7px; font-size: var(--font-size-caption); color: var(--theme-secondary-text); }
  .speaker :global(svg) { color: var(--theme-accent); }
  .bubble { border-radius: var(--radius-sheet); padding: 7px 11px; background: color-mix(in srgb, var(--theme-text) 9%, var(--theme-surface)); overflow-wrap: anywhere; }
  .person { margin-inline-start: auto; }
  .person .bubble { background: var(--theme-accent); color: var(--theme-on-accent); }
</style>
