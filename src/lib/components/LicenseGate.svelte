<script lang="ts">
  // Spec 04 R11: why new recordings are refused, or a non-blocking warning.
  // RecordView disables Start itself; this only explains and offers a way on.
  import { openExternalLink } from '../api';
  import {
    PRICING_URL,
    deniedReason,
    dismissForToday,
    dismissedToday,
    warning,
  } from '../license';
  import type { AccessState } from '../types/AccessState';
  import { Button, Callout, LicenseCard } from '../ui';

  let { access, onEnter, showWarning = true }: { access: AccessState | null; onEnter: () => void; showWarning?: boolean } = $props();

  let dismissed = $state(dismissedToday());
  let reason = $derived(deniedReason(access));
  let notice = $derived(warning(access));
  let error = $state<string | null>(null);

  function buy() {
    error = null;
    openExternalLink(PRICING_URL).catch((e) => (error = String(e)));
  }

  function dismiss() {
    dismissForToday();
    dismissed = true;
  }
</script>

{#if reason}
  <Callout tone="warning" role="alert">
    <div class="banner">
      <LicenseCard />
      <p><strong>{reason}</strong> Creating or editing content needs a licence. Your existing notes are still available.</p>
      <div class="actions">
        <Button variant="primary" onclick={onEnter}>Enter licence</Button>
        <Button onclick={buy}>Buy licence</Button>
      </div>
    </div>
    {#if error}<p class="error">{error}</p>{/if}
  </Callout>
{:else if showWarning && notice && !(notice.dismissible && dismissed && dismissedToday())}
  <Callout role="status">
    {notice.text}
    {#if notice.dismissible}
      <Button onclick={buy}>Buy licence</Button>
      <Button onclick={dismiss}>Dismiss</Button>
    {/if}
    {#if error}<span role="alert">{error}</span>{/if}
  </Callout>
{/if}

<style>
  p { margin: 0; }
  .banner { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; }
  .banner p { flex: 1 1 14rem; }
  .actions { display: flex; flex-wrap: wrap; gap: 6px; }
  .error { margin-top: 6px; }
</style>
