<script lang="ts">
  import type { HTMLInputAttributes } from 'svelte/elements';
  import Search from './icons/Search.svelte';

  let { value = $bindable(''), input = $bindable(), ...attrs }: Omit<HTMLInputAttributes, 'type'> & {
    'aria-label': string; input?: HTMLInputElement;
  } = $props();
</script>

<label><Search size={14} /><input {...attrs} type="search" bind:value bind:this={input} /></label>

<style>
  label { display: flex; align-items: center; gap: 5px; padding: 0 7px; border: 1px solid var(--theme-separator); border-radius: var(--radius-control); background: var(--theme-card); color: var(--theme-secondary-text); }
  label:focus-within { outline: 2px solid var(--focus-ink, Highlight); }
  input { box-sizing: border-box; width: 100%; min-height: var(--control-height); border: 0; outline: none; padding: 0; background: transparent; color: var(--theme-text); }
</style>
