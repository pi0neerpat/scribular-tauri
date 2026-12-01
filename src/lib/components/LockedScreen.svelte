<script lang="ts">
  // Shown instead of the app when the encrypted store can't be opened (spec 01 R7).
  // Nothing else mounts, so no command that needs the store is ever called.
  import { quitApp, startFresh } from '../api';
  import type { LockReason } from '../types/LockReason';
  import { confirmsStartFresh, lockedCopy, START_FRESH_PHRASE } from './locked';
  import { Button, Callout, Card, Sheet } from '../ui';

  let { reason }: { reason: LockReason } = $props();
  let copy = $derived(lockedCopy(reason));
  let confirming = $state(false);
  let typed = $state('');
  let error = $state<string | null>(null);

  function cancel() {
    confirming = false;
    typed = '';
  }

  async function confirm() {
    error = null;
    try {
      await startFresh(typed);
    } catch (e) {
      error = String(e);
    }
  }
</script>

<main>
  <Card>
    <h1>{copy.title}</h1>
    <p>{copy.body}</p>
    <div class="actions">
      <Button onclick={() => quitApp()}>Quit</Button>
      {#if copy.canStartFresh}
        <Button variant="primary" onclick={() => (confirming = true)}>Start fresh…</Button>
      {/if}
    </div>
    {#if error && !confirming}<Callout tone="error" role="alert">{error}</Callout>{/if}
  </Card>
  {#if confirming}
    <Sheet open labelledBy="fresh-title" onCancel={cancel}>
      <h2 id="fresh-title">Start fresh?</h2>
      <p>
        Your earlier sessions can't be recovered. The unreadable file is kept on this Mac, not
        deleted, and Scribular starts with an empty history.
      </p>
      <label>
        Type “{START_FRESH_PHRASE}” to confirm
        <!-- svelte-ignore a11y_autofocus (modal initial focus) -->
        <input bind:value={typed} autocomplete="off" autofocus />
      </label>
      {#if error}<Callout tone="error" role="alert">{error}</Callout>{/if}
      <div class="actions">
        <Button onclick={cancel}>Cancel</Button>
        <Button variant="destructive" onclick={confirm} disabled={!confirmsStartFresh(typed)}>Start fresh</Button>
      </div>
    </Sheet>
  {/if}
</main>

<style>
  main { display: grid; place-items: center; min-height: min(60vh, 32rem); }
  main > :global(div) { max-width: 32rem; padding: 18px; }
  h1 { margin-top: 0; font-size: var(--font-size-page-title); }
  h2 { margin-top: 0; font-size: var(--font-size-title); }
  label { display: grid; gap: 4px; margin-bottom: 12px; }
  input { padding: 5px 8px; border: 1px solid var(--theme-separator); border-radius: var(--radius-control); background: var(--theme-surface); color: var(--theme-text); }
  .actions { display: flex; flex-wrap: wrap; justify-content: end; gap: 8px; margin-top: 12px; }
</style>
