<script lang="ts">
  import { onMount } from 'svelte';
  import appIcon from '../../../src-tauri/icons/128x128@2x.png';
  import { completeOnboarding, getOnboardingState, getTelemetrySetting, openExternalLink, setTelemetrySetting } from '../api';
  import { Button, Doc, Sheet } from '../ui';

  let { open = $bindable(false), suspended = false }: { open?: boolean; suspended?: boolean } = $props();
  let firstDisplayPending = $state(false);
  let busy = $state(false);
  let consent = $state(false);
  let error = $state('');
  let privacyError = $state(false);
  let retry = $state<(() => void) | null>(null);
  let disabled = $derived(busy || firstDisplayPending || !!error);

  onMount(() => { void load(false); });

  $effect(() => {
    if (!firstDisplayPending || suspended || busy) return;
    firstDisplayPending = false;
    void saveFirstDisplay();
  });

  export function show() {
    if (!open && !busy) void load(true);
  }

  async function run(action: () => Promise<void>, failure: string, openOnError = true) {
    busy = true;
    try {
      await action();
      error = '';
      retry = null;
    } catch {
      if (openOnError) open = true;
      error = failure;
      retry = () => { void run(action, failure, openOnError); };
    } finally {
      busy = false;
    }
  }

  function load(reopen: boolean) {
    return run(async () => {
      const { completed } = await getOnboardingState();
      if (!completed) {
        open = true;
        firstDisplayPending = true;
      } else if (reopen || open) {
        open = true;
        consent = (await getTelemetrySetting()) === 'on';
      }
    }, 'Could not read your welcome settings.', reopen);
  }

  function saveFirstDisplay() {
    return run(async () => {
      await setTelemetrySetting(false);
      // Leave welcome unseen if saving default-off consent failed.
      await completeOnboarding();
      consent = false;
    }, 'Could not save your welcome settings.');
  }

  function changeConsent(event: Event & { currentTarget: HTMLInputElement }) {
    const next = event.currentTarget.checked;
    event.currentTarget.checked = consent;
    void run(async () => {
      await setTelemetrySetting(next);
      consent = next;
    }, 'Could not save your usage-data choice.');
  }

  async function showPrivacy() {
    privacyError = false;
    try {
      await openExternalLink('https://www.scribular.com/privacy');
    } catch {
      privacyError = true;
    }
  }
</script>

{#if error && !open}
  <p role="alert">{error}</p>
  <Button onclick={() => retry?.()} disabled={busy}>Retry welcome settings</Button>
{/if}
{#if open && !suspended}
  <Sheet class="welcome-sheet" labelledBy="welcome-title" open onCancel={() => {}}>
    <div class="app-icon" aria-hidden="true">
      <img src={appIcon} width="52" height="52" alt="" />
      <svg width="34" height="32" viewBox="0 0 40 36" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round">
        <path d="M3 15v6m6-11v16m6-12v8m6-11h16m-16 7h12m-12 7h14" />
      </svg>
    </div>
    <!-- svelte-ignore a11y_autofocus (start focus at the dialog heading while the consent controls load) -->
    <h2 id="welcome-title" tabindex="-1" autofocus>Welcome to Scribular</h2>
    <ul role="list">
      <li>
        <svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true">
          <path d="M3 10.5v3M7 7.5v9M11 4v16M15 8v8M19 6v12" />
        </svg>
        <div><strong>Record any conversation</strong><p>Use your microphone, a call app like Zoom, or both at once.</p></div>
      </li>
      <li>
        <Doc size={28} />
        <div><strong>Notes, ready when you stop</strong><p>A transcript and a summary in your note style, written for you.</p></div>
      </li>
      <li>
        <svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" aria-hidden="true">
          <rect x="5" y="10.5" width="14" height="10" rx="2.5" /><path d="M8 10.5V8a4 4 0 0 1 8 0v2.5" />
        </svg>
        <div><strong>Stays on this Mac</strong><p>Transcription and summaries run on this Mac. Nothing is uploaded.</p></div>
      </li>
    </ul>
    <div class="usage">
      <input id="welcome-consent" type="checkbox" checked={consent} {disabled} onchange={changeConsent} aria-describedby="welcome-privacy" />
      <div>
        <label for="welcome-consent">Share anonymous usage and crash data</label>
        <p><span id="welcome-privacy">Never includes audio, transcripts or notes.</span>
          <Button variant="link" class="privacy-link" onclick={showPrivacy}>About Privacy…</Button>
        </p>
      </div>
    </div>
    {#if privacyError}<p role="alert">Could not open the privacy policy.</p>{/if}
    {#if error}
      <p role="alert">{error}</p>
      <Button onclick={() => retry?.()} disabled={busy}>Retry</Button>
    {/if}
    <Button variant="primary" class="welcome-continue" {disabled} onclick={() => { open = false; privacyError = false; }}>Continue</Button>
  </Sheet>
{/if}

<style>
  :global(dialog.welcome-sheet) {
    width: 440px;
    padding: 26px clamp(18px, 5vw, 36px) 22px;
    border-radius: calc(var(--radius-sheet) + 10px);
    background: var(--theme-surface);
    color: var(--theme-text);
    text-align: center;
  }
  :global(dialog.welcome-sheet::backdrop) { background: color-mix(in srgb, var(--theme-scrim) 50%, transparent); }
  .app-icon {
    display: grid;
    place-items: center;
    width: 52px;
    height: 52px;
    margin-inline: auto;
    overflow: hidden;
    border-radius: calc(var(--radius-sheet) - 2px);
    color: var(--theme-on-accent);
  }
  .app-icon > * { grid-area: 1 / 1; }
  h2 { margin: 10px 0 18px; font-size: var(--font-size-page-title); letter-spacing: -.3px; }
  .app-icon + h2:focus-visible { outline: none; }
  ul { list-style: none; padding: 0; margin: 0; display: grid; gap: 13px; text-align: start; }
  li { display: flex; align-items: flex-start; gap: 14px; }
  li :global(svg) { flex: none; margin-top: 1px; color: var(--theme-accent); }
  li strong { font-weight: var(--font-weight-headline); }
  li p { margin: 2px 0 0; color: var(--theme-secondary-text); font-size: 12px; line-height: 1.35; }
  .usage { display: flex; gap: 9px; text-align: start; font-size: 12px; margin: 16px 0 14px; padding-top: 13px; border-top: 1px solid var(--theme-separator); }
  .usage input { flex: none; width: 14px; height: 14px; margin: 1px 0 0; }
  .usage p { margin: 2px 0 0; color: var(--theme-secondary-text); font-size: var(--font-size-caption); }
  .usage :global(.privacy-link) { min-height: 0; padding: 0; text-decoration: none; }
  .usage :global(.privacy-link:hover) { text-decoration: underline; }
  :global(dialog.welcome-sheet .welcome-continue) { width: 100%; min-height: 36px; font-size: 14px; font-weight: 500; }
</style>
