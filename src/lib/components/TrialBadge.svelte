<script lang="ts">
  import { accessState, badgeText } from '../license';
  import Button from '../ui/Button.svelte';

  let { onclick }: { onclick: () => void } = $props();
</script>

{#if $accessState}
  <Button {onclick} data-testid="license-badge">{badgeText($accessState)}</Button>
{/if}
