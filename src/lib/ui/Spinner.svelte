<script lang="ts">
  let { label }: { label: string } = $props();
</script>

<span role="status" aria-label={label}></span>

<style>
  span { display: inline-block; width: 14px; height: 14px; border: 2px solid var(--theme-separator); border-top-color: var(--theme-accent); border-radius: 50%; animation: spin .8s linear infinite; }
  @keyframes spin { to { rotate: 360deg; } }
  @media (prefers-reduced-motion: reduce) { span { animation: none; } }
</style>
