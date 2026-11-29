<script lang="ts">
  let { label }: { label: string } = $props();
</script>

<span class="spinner" role="status" aria-label={label}><span class="sr-only">{label}</span></span>

<style>
  .spinner { display: inline-block; width: 14px; height: 14px; border: 2px solid var(--theme-separator); border-top-color: var(--theme-accent); border-radius: 50%; animation: spin .8s linear infinite; }
  .sr-only { position: absolute; width: 1px; height: 1px; overflow: hidden; clip-path: inset(50%); }
  @keyframes spin { to { rotate: 360deg; } }
  @media (prefers-reduced-motion: reduce) { .spinner { animation: none; } }
</style>
