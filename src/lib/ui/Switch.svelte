<script lang="ts">
  import type { HTMLInputAttributes } from 'svelte/elements';

  let { checked = $bindable(false), ...attrs }: Omit<HTMLInputAttributes, 'type'> = $props();
</script>

<input {...attrs} type="checkbox" bind:checked />

<style>
  input {
    appearance: none; display: inline-grid; align-items: center; flex: none;
    box-sizing: border-box; width: 34px; height: 20px; margin: 0;
    padding: 2px; border: 1px solid var(--theme-separator); border-radius: 999px;
    background: var(--theme-card);
  }
  input::before { content: ''; width: 14px; height: 14px; border-radius: 50%; background: var(--theme-switch-thumb); box-shadow: 0 0 0 1px var(--theme-separator); }
  input:checked { background: var(--theme-switch-on); }
  input:checked::before { translate: 14px; }
  input:disabled { opacity: .55; }
  @media (forced-colors: active) { input { appearance: auto; } input::before { content: none; } }
</style>
