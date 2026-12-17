<script lang="ts">
  let { bars }: { bars: readonly number[] } = $props();
</script>

<div class="waveform" aria-hidden="true">
  {#each bars as level}
    <span class="bar" style:--level={level}></span>
  {/each}
</div>

<style>
  .waveform {
    display: inline-flex;
    align-items: center;
    gap: 2px;
    height: 28px;
    padding: 0 8px;
    border-radius: 999px;
    background: var(--theme-waveform-bg);
    border: 1px solid color-mix(in srgb, var(--theme-text) 12%, transparent);
    box-sizing: border-box;
    flex: none;
  }

  .bar {
    width: 2.5px;
    border-radius: 999px;
    background: var(--theme-waveform-bar);
    height: calc(2.5px + var(--level, 0) * 15.5px);
    transition: height 70ms linear;
  }

  @media (prefers-reduced-motion: reduce) {
    .bar { transition: none; }
  }
</style>
