<script lang="ts">
  import type { Snippet } from 'svelte';

  let { label, open, onCancel, alert = false, children }: {
    label: string; open: boolean; onCancel: () => void; alert?: boolean; children: Snippet;
  } = $props();
  let dialog: HTMLDialogElement;

  $effect(() => {
    if (open && !dialog.open) dialog.showModal();
    else if (!open && dialog.open) dialog.close();
  });
</script>

<dialog bind:this={dialog} role={alert ? 'alertdialog' : 'dialog'} aria-label={label} aria-modal="true"
  oncancel={(event) => { event.preventDefault(); onCancel(); }}>
  {#if open}{@render children()}{/if}
</dialog>

<style>
  dialog { box-sizing: border-box; width: max-content; max-width: min(440px, calc(100vw - 32px)); padding: 18px; border: 1px solid var(--theme-separator); border-radius: var(--radius-sheet); background: var(--theme-surface); color: var(--theme-text); box-shadow: var(--shadow-sheet); }
  dialog::backdrop { background: var(--theme-scrim); }
</style>
