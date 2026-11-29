<script lang="ts">
  let { label, detail }: { label: string; detail?: string } = $props();
</script>

<h3>{label}{#if detail}<span>{detail}</span>{/if}</h3>

<style>
  h3 { display: flex; justify-content: space-between; font-size: var(--font-size-headline); font-weight: var(--font-weight-headline); margin: 0 0 5px; }
  span { font-weight: normal; color: var(--theme-secondary-text); }
</style>
