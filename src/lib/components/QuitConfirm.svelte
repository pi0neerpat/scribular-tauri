<script lang="ts">
  import { confirmQuit } from '../api';
  import { Alert, Callout } from '../ui';
  import Warning from '../ui/icons/Warning.svelte';
  let { close, restart = false }: { close: () => void; restart?: boolean } = $props();
  let error = $state<string | null>(null);
  let confirming = $state(false);
  async function confirm() {
    confirming = true;
    error = null;
    try { await confirmQuit(restart); }
    catch (e) { error = String(e); }
    finally { confirming = false; }
  }
</script>

<Alert open label={restart ? 'Restart to update?' : 'Work is in progress'}
  message={`${restart ? 'Restarting' : 'Quitting'} will interrupt the work in progress. Scribular will keep what it has recorded so far.`}
  confirmLabel={restart ? 'Restart Now' : 'Quit'} onCancel={close} onConfirm={confirm} cancelDefault pending={confirming}>
  {#snippet icon()}<span class="warning"><Warning /></span>{/snippet}
  {#if error}<Callout tone="error" role="alert">{error}</Callout>{/if}
</Alert>

<style>
  .warning { color: var(--theme-warning); }
</style>
