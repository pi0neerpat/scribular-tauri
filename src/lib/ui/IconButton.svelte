<script lang="ts">
  import type { HTMLButtonAttributes } from 'svelte/elements';
  import Button from './Button.svelte';

  let attrs: HTMLButtonAttributes & { 'aria-label': string } = $props();
</script>

<Button {...attrs} variant="icon" />
