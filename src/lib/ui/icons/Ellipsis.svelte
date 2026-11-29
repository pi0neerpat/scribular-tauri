<script lang="ts">
  let { size = 18, label }: { size?: number; label?: string } = $props();
</script>

<svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7"
  stroke-linecap="round" stroke-linejoin="round" role={label ? 'img' : undefined} aria-label={label} aria-hidden={!label}>
  <path d="M5 12h.1m6.9 0h.1m6.9 0h.1" stroke-width="3"/>
</svg>
