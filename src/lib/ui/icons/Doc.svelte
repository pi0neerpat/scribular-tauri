<script lang="ts">
  let { size = 18, label }: { size?: number; label?: string } = $props();
</script>

<svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7"
  stroke-linecap="round" stroke-linejoin="round" role={label ? 'img' : undefined} aria-label={label} aria-hidden={!label}>
  <path d="M6 3h8l4 4v14H6ZM14 3v5h4M9 12h6m-6 4h6"/>
</svg>
