<script lang="ts">
  import type { HTMLProgressAttributes } from 'svelte/elements';

  let attrs: HTMLProgressAttributes = $props();
</script>

<progress {...attrs}></progress>

<style>
  progress { width: 100%; height: 8px; accent-color: var(--theme-accent); }
</style>
