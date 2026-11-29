<script lang="ts">
  let { key, label }: { key: string; label?: string } = $props();
</script>

<kbd role={label ? 'img' : undefined} aria-label={label}>{key}</kbd>

<style>
  kbd { display: inline-grid; place-items: center; min-width: 18px; padding: 1px 3px; border: 1px solid var(--theme-separator); border-radius: var(--radius-control); background: var(--theme-card); color: var(--theme-text); font: inherit; }
</style>
