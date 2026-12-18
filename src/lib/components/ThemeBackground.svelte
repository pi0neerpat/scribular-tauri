<script lang="ts">
  // Theme R7/R8/R10: the window picture. Only bundled files and the app-owned
  // scheme are shown; Stars is the live canvas.
  import BackgroundAnimation from './BackgroundAnimation.svelte';
  import { backgroundSource } from '../appearance';
  import { pictureUnavailable } from '../appearance-store';
  import type { Background } from '../types/Background';
  let { background, motion = false, recording = false, paused = false, blur = 0, brightness = 100, checkOnly = false, centerX }: {
    background: Background; motion?: boolean; recording?: boolean; paused?: boolean; blur?: number; brightness?: number; checkOnly?: boolean; centerX?: number;
  } = $props();
  let source = $derived(backgroundSource(background));
  let failed = $state<string | null>(null);
  $effect.pre(() => { if (source !== null) failed = null; });
  // R12: a missing or corrupt picture leaves the solid window background.
  let shown = $derived(source && failed !== source ? source : null);
  function failedToLoad(src: string | null) {
    if (!src || src !== source) return;
    failed = src;
    if (typeof background === 'object') pictureUnavailable.set(true);
  }
</script>

{#if background === 'stars' && !checkOnly}
  <BackgroundAnimation {motion} {recording} {paused} {centerX} />
{:else if shown}
  {#key shown}
    <img class="theme-picture" hidden={checkOnly} src={shown} alt="" aria-hidden="true" onerror={(e) => failedToLoad(e.currentTarget.getAttribute('src'))}
      style:--overscan={`${blur}px`}
      style:filter={`blur(${Math.min(100, blur) * 0.3}px) brightness(${Math.min(100, brightness)}%)`} />
  {/key}
{/if}

<style>
  .theme-picture { position: fixed; inset: calc(-1 * var(--overscan)); width: calc(100% + 2 * var(--overscan)); height: calc(100% + 2 * var(--overscan)); object-fit: cover; pointer-events: none; z-index: -1; }
</style>
