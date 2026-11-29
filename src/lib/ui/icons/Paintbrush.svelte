<script lang="ts">
  let { size = 18, label }: { size?: number; label?: string } = $props();
</script>

<svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7"
  stroke-linecap="round" stroke-linejoin="round" role={label ? 'img' : undefined} aria-label={label} aria-hidden={!label}>
  <path d="m10 15 8-11a1.7 1.7 0 0 1 2.6 2.2L13 17m-3-2 3 2M4 20c1.5-1 1-3.5 3-4.5a3 3 0 1 1 2 5.6c-2 .6-4.5.1-5-1.1Z"/>
</svg>
