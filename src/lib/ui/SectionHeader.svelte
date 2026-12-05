<script lang="ts">
  import type { Snippet } from 'svelte';

  let { label, level = 'h2', heading = $bindable(), children }: {
    label: string;
    level?: 'h1' | 'h2';
    heading?: HTMLHeadingElement;
    children?: Snippet;
  } = $props();
</script>

<header>
  <svelte:element this={level} class="heading" bind:this={heading} tabindex={level === 'h1' ? -1 : undefined}>{label}</svelte:element>
  {@render children?.()}
</header>

<style>
  header { display: flex; align-items: center; justify-content: space-between; gap: 8px; }
  .heading { margin: 0; color: var(--theme-heading); font-size: var(--font-size-title); }
</style>
