<script lang="ts">
  let { label, value, max = 1 }: { label: string; value: number; max?: number } = $props();
</script>

<meter aria-label={label} {value} {max}></meter>

<style>
  meter { width: 100%; height: 8px; }
  meter::-webkit-meter-bar { background: var(--theme-card); border: 1px solid var(--theme-separator); }
  meter::-webkit-meter-optimum-value { background: var(--theme-switch-on); }
</style>
