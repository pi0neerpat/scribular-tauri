<script lang="ts">
  import type { HTMLInputAttributes } from 'svelte/elements';

  let { value = $bindable(''), input = $bindable(), ...attrs }: Omit<HTMLInputAttributes, 'type'> & {
    'aria-label': string; input?: HTMLInputElement;
  } = $props();
</script>

<!-- Matches the design's source-list search: a borderless tinted field with the ⌕ glyph. -->
<label><span class="glyph" aria-hidden="true">⌕</span><input {...attrs} type="search" bind:value bind:this={input} /></label>

<style>
  label { display: flex; align-items: center; gap: 6px; height: 26px; box-sizing: border-box; padding: 0 8px; border-radius: 8px; background: color-mix(in srgb, var(--theme-text) 5%, transparent); color: var(--theme-secondary-text); font-size: 12px; }
  label:focus-within { box-shadow: inset 0 0 0 2px var(--focus-ink, Highlight); }
  .glyph { flex: none; line-height: 1; }
  input { box-sizing: border-box; width: 100%; height: 100%; border: 0; outline: none; padding: 0; background: transparent; color: var(--theme-text); font-size: inherit; }
  input:focus-visible { outline: none; }
  @media (forced-colors: active) {
    label:focus-within { outline: 2px solid Highlight; }
  }
  input::placeholder { color: var(--theme-secondary-text); }
  input::-webkit-search-decoration { appearance: none; }
</style>
