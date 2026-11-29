<script lang="ts">
  let { size = 18, label }: { size?: number; label?: string } = $props();
</script>

<svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7"
  stroke-linecap="round" stroke-linejoin="round" role={label ? 'img' : undefined} aria-label={label} aria-hidden={!label}>
  <rect x="2" y="6" width="20" height="12" rx="2"/><path d="M5.5 10h1m3 0h1m3 0h1m3 0h1m-12 4h1m3 0h5m3 0h1"/>
</svg>
