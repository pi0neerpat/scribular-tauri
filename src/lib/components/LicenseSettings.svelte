<script lang="ts">
  // Spec 04 R11/R13/R15: the License section of Settings.
  import { onMount } from 'svelte';
  import { activateLicense, deactivateLicense, getMaskedLicenseKey } from '../api';
  import { accessState, activationText, PRICING_URL } from '../license';
  import { Badge, Button, Callout, Card, FormRow } from '../ui';

  let masked = $state<string | null>(null);
  let key = $state('');
  let busy = $state(false);
  let message = $state<string | null>(null);
  let confirming = $state(false);

  let s = $derived($accessState);
  // Lapsed can be only "offline too long", so it isn't called invalid.
  let validity = $derived(
    s?.kind === 'licensed' || s?.kind === 'licensedGrace'
      ? 'Valid'
      : s?.kind === 'licenseLapsed'
        ? 'Not verified'
        : 'Invalid',
  );

  onMount(refresh);

  async function refresh() {
    try {
      masked = await getMaskedLicenseKey();
    } catch (e) {
      message = String(e);
    }
  }

  async function save(e: SubmitEvent) {
    e.preventDefault();
    busy = true;
    message = null;
    try {
      const result = await activateLicense(key);
      message = activationText(result);
      if (result.kind === 'valid') key = '';
      await refresh();
    } catch (err) {
      message = String(err);
    } finally {
      busy = false;
    }
  }

  async function remove() {
    confirming = false;
    message = null;
    try {
      await deactivateLicense();
      await refresh();
    } catch (e) {
      message = String(e);
    }
  }
</script>

<Card label="License">
  {#if s?.kind === 'trial' || s?.kind === 'trialWarning'}
    <FormRow title={`Free trial: ${s.daysLeft} ${s.daysLeft === 1 ? 'day' : 'days'} remaining`} />
  {:else if s?.kind === 'trialEnded'}
    <FormRow title="Your free trial has ended. Please purchase a license to continue." />
  {/if}

  {#if masked}
    <FormRow>
      <Badge data-testid="license-validity" tone={validity === 'Valid' ? 'blue' : 'gray'}>{validity}</Badge>
      <code>{masked}</code>
      {#if confirming}
        <span>Remove the licence from this Mac?</span>
        <Button variant="destructive" onclick={remove}>Remove</Button>
        <Button onclick={() => (confirming = false)}>Cancel</Button>
      {:else}
        <Button variant="destructive" onclick={() => (confirming = true)}>Remove</Button>
      {/if}
    </FormRow>
  {:else}
    <form onsubmit={save}>
      <FormRow for="licence-key" title="Licence key">
        <input id="licence-key" bind:value={key} autocomplete="off" spellcheck="false" />
        <Button type="submit" variant="primary" disabled={busy || !key.trim()}>Save</Button>
      </FormRow>
    </form>
  {/if}
  <FormRow caption="Your licence key and a random device ID are sent to scribular.com to confirm your licence. Your recordings and notes never leave this Mac.">
    <a href={PRICING_URL}>Buy</a>
  </FormRow>
</Card>
{#if message}<Callout role="status">{message}</Callout>{/if}

<style>
  input { box-sizing: border-box; min-height: var(--control-height); padding: 2px 6px; border: 1px solid var(--theme-separator); border-radius: var(--radius-control); background: var(--theme-surface); color: var(--theme-text); }
  form { border-block-start: 1px solid var(--theme-separator); }
  form:first-child { border-block-start: 0; }
  form + :global(div) { border-block-start: 1px solid var(--theme-separator); }
  a { color: LinkText; padding-inline: 4px; }
</style>
