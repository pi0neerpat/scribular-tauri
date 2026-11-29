<script lang="ts">
  let { size = 18, label }: { size?: number; label?: string } = $props();
</script>

<svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7"
  stroke-linecap="round" stroke-linejoin="round" role={label ? 'img' : undefined} aria-label={label} aria-hidden={!label}>
  <path d="M10 3h4l.6 2.3 1.8 1 2.3-.6 2 3.5-1.7 1.7v2.2l1.7 1.7-2 3.5-2.3-.6-1.8 1-.6 2.3h-4l-.6-2.3-1.8-1-2.3.6-2-3.5L5 13v-2.2L3.3 9.1l2-3.5 2.3.6 1.8-1Z"/><circle cx="12" cy="12" r="3"/>
</svg>
