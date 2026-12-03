<script lang="ts">
  import { onMount } from 'svelte';
  import { confirmQuit } from '../api';
  import { Alert, Callout } from '../ui';
  import Warning from '../ui/icons/Warning.svelte';
  let { close, restart = false }: { close: () => void; restart?: boolean } = $props();
  let title = $derived(restart ? 'Restart to update?' : 'Work is in progress');
  let error = $state<string | null>(null);
  let confirming = $state(false);
  let dialog: HTMLDivElement;

  onMount(() => {
    const previous = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    dialog.querySelector<HTMLElement>('[autofocus]')?.focus();
    return () => previous?.focus();
  });

  function keydown(event: KeyboardEvent) {
    if (event.key === 'Escape' && !confirming) {
      event.preventDefault();
      close();
    }
    if (event.key !== 'Tab') return;
    const buttons = dialog.querySelectorAll<HTMLButtonElement>('button:not(:disabled)');
    if (!buttons.length) {
      event.preventDefault();
      dialog.focus();
      return;
    }
    const first = buttons[0];
    const last = buttons[buttons.length - 1];
    const active = document.activeElement;
    if (event.shiftKey ? active === first || active === dialog : active === last || active === dialog) {
      event.preventDefault();
      (event.shiftKey ? last : first).focus();
    }
  }

  async function confirm() {
    confirming = true;
    error = null;
    dialog.focus();
    try { await confirmQuit(restart); }
    catch (e) { error = String(e); }
    finally { confirming = false; }
  }
</script>

<Alert open label={title}
  message={`${restart ? 'Restarting' : 'Quitting'} will interrupt the work in progress. Scribular will keep what it has recorded so far.`}
  confirmLabel={restart ? 'Restart Now' : 'Quit'} onCancel={close} onConfirm={confirm} cancelDefault pending={confirming}>
  {#snippet frame(content)}
    <div class="veil" role="presentation">
      <div data-system-dialog bind:this={dialog} role="alertdialog" aria-modal="true"
        aria-label={title} tabindex="-1" onkeydown={keydown}>
        {@render content()}
      </div>
    </div>
  {/snippet}
  {#snippet icon()}<span class="warning"><Warning /></span>{/snippet}
  {#if error}<Callout tone="error" role="alert">{error}</Callout>{/if}
</Alert>

<style>
  .veil { position: fixed; inset: 0; display: grid; place-items: center; background: var(--theme-scrim); z-index: 10; }
  [role="alertdialog"] { box-sizing: border-box; max-width: min(440px, calc(100vw - 32px)); padding: 18px; border: 1px solid var(--theme-separator); border-radius: var(--radius-sheet); box-shadow: var(--shadow-sheet); }
  .warning { color: var(--theme-warning); }
</style>
