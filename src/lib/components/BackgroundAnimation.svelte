<script lang="ts">
  import { onMount, untrack } from 'svelte';
  import { createStarField, starsState } from './background-animation';
  let { motion, recording, paused = false, centerX }: { motion: boolean; recording: boolean; paused?: boolean; centerX?: number } = $props();
  let canvas: HTMLCanvasElement;
  let raf = 0;
  let lastTime: number | null = null;
  let renderFrame = (_advance: boolean, _now?: number) => {};
  const reducedMotion = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
  let ready = false;
  function update() {
    cancelAnimationFrame(raf);
    raf = 0;
    lastTime = null;
    // No 2D context means nothing to draw, so never start the frame loop.
    if (!ready) return;
    // Recording and pause state are read live per frame so toggling them never restarts RAF.
    const state = starsState('stars', motion, false, document.hidden, reducedMotion());
    if (state.animate) {
      const frame = (now: number) => {
        renderFrame(true, now);
        raf = requestAnimationFrame(frame);
      };
      raf = requestAnimationFrame(frame);
    } else {
      untrack(() => renderFrame(false));
    }
  }

  onMount(() => {
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    const reduced = matchMedia('(prefers-reduced-motion: reduce)');
    const stars = createStarField();
    let width = 0;
    let height = 0;
    const resize = () => {
      const dpr = devicePixelRatio || 1;
      width = canvas.width = innerWidth * dpr;
      height = canvas.height = innerHeight * dpr;
      renderFrame(false);
    };
    renderFrame = (advance, now) => {
      if (advance) {
        const dt = lastTime !== null && now !== undefined && now > lastTime
          ? Math.min(2, (now - lastTime) / (1000 / 60))
          : 1;
        lastTime = now ?? null;
        const { speed } = starsState('stars', motion, recording, false, false, paused);
        stars.step(speed > 0, dt);
      }
      const dpr = devicePixelRatio || 1;
      const cx = centerX !== undefined && Number.isFinite(centerX) ? centerX * dpr : undefined;
      stars.draw(ctx, width, height, dpr, cx);
    };
    ready = true;
    const refresh = () => { resize(); update(); };
    resize(); update();
    addEventListener('resize', resize); document.addEventListener('visibilitychange', refresh); reduced.addEventListener('change', update);
    return () => { ready = false; cancelAnimationFrame(raf); raf = 0; removeEventListener('resize', resize); document.removeEventListener('visibilitychange', refresh); reduced.removeEventListener('change', update); };
  });

  $effect(() => {
    void motion;
    if (canvas) update();
    return () => { cancelAnimationFrame(raf); raf = 0; };
  });

  $effect(() => {
    void centerX;
    if (ready && !raf) untrack(() => renderFrame(false));
  });
</script>

<canvas bind:this={canvas} aria-hidden="true"></canvas>

<style>
  canvas { position: fixed; inset: 0; width: 100%; height: 100vh; pointer-events: none; z-index: -1; }
</style>
