<script lang="ts">
  import type { Snippet } from 'svelte';

  let { label, labelledBy, open, onCancel, alert = false, class: extra, children }: {
    open: boolean; onCancel: () => void; alert?: boolean; class?: string; children: Snippet;
  } & ({ label: string; labelledBy?: string } | { label?: string; labelledBy: string }) = $props();
  let dialog: HTMLDialogElement;

  $effect(() => {
    if (!open) return;
    const modal = dialog;
    if (!modal.open) modal.showModal();
    return () => { if (modal.open) modal.close(); };
  });
</script>

<dialog class={extra} data-system-dialog bind:this={dialog} role={alert ? 'alertdialog' : 'dialog'} aria-label={label} aria-labelledby={labelledBy} aria-modal="true"
  oncancel={(event) => { event.preventDefault(); onCancel(); }}>
  {#if open}{@render children()}{/if}
</dialog>

<style>
  dialog { box-sizing: border-box; width: max-content; max-width: min(440px, calc(100vw - 32px)); padding: 18px; border: 1px solid var(--theme-separator); border-radius: var(--radius-sheet); box-shadow: var(--shadow-sheet); }
  dialog::backdrop { background: var(--theme-scrim); }
</style>
