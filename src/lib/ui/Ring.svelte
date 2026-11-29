<script lang="ts">
  let { label, value }: { label: string; value: number } = $props();
  let percent = $derived(Number.isFinite(value) ? Math.min(100, Math.max(0, value)) : 0);
</script>

<svg viewBox="0 0 24 24" role="progressbar" aria-label={label} aria-valuemin="0" aria-valuemax="100" aria-valuenow={percent}>
  <circle cx="12" cy="12" r="9" />
  <circle cx="12" cy="12" r="9" pathLength="100" stroke-dasharray={`${percent} 100`} transform="rotate(-90 12 12)" />
</svg>

<style>
  svg { display: inline-block; width: 24px; height: 24px; fill: none; stroke: var(--theme-separator); stroke-width: 2; }
  circle + circle { stroke: var(--theme-accent); }
</style>
