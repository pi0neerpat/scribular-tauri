<script lang="ts">
  // What the next recording captures and how it is summarized.
  // Every change saves immediately.
  import { onMount } from 'svelte';
  import {
    downloadModel,
    getRecordingSettings,
    modelsStatus,
    onModelsProgress,
    openPrivacySettings,
    setRecordingPreferences,
    appVersion,
    checkForUpdates,
    getUpdateState,
    installUpdate,
    onUpdateState,
    getAppSettings,
    setAppSettings,
    requestNotificationPermission,
    onSettingsPane,
    getDiagnostics,
    getTelemetrySetting,
    setTelemetrySetting,
    subscribeSummaryAvailability,
    retrySummaryModel,
    viewLogs,
    reportTestError,
    triggerTestPanic,
  } from '../api';
  import { appSettings } from '../app-settings';
  import { effectiveAppearance, startAppearance } from '../appearance-store';
  import AppearancePane from './AppearancePane.svelte';
  import LicenseSettings from './LicenseSettings.svelte';
  import ShortcutsSettings from './ShortcutsSettings.svelte';
  import SummaryUnavailable from './SummaryUnavailable.svelte';
  import type { AppSettings } from '../types/AppSettings';
  import type { Privacy } from '../types/Privacy';
  import type { RecordingSettings } from '../types/RecordingSettings';
  import type { ModelProgress } from '../types/ModelProgress';
  import type { UpdateState } from '../types/UpdateState';
  import type { SummaryAvailability } from '../types/SummaryAvailability';
  import { updateStatus } from './update-status';
  import { navigationLockedBy } from '../navigation';
  import { Button, Callout, Card, FormRow, Gear, Keyboard, LicenseCard, Mic, Paintbrush, ProgressBar, SectionLabel, Switch } from '../ui';

  let { navigationLocked: lockedProp = false }: { navigationLocked?: boolean } = $props();
  onMount(() => {
    let stop: (() => void) | undefined;
    let disposed = false;
    void startAppearance().then((cleanup) => { if (disposed) cleanup(); else stop = cleanup; });
    return () => { disposed = true; stop?.(); };
  });
  // The Settings webview has no App.svelte, so it tracks model work itself.
  let models = $state<Record<string, ModelProgress>>({});
  let navigationLocked = $derived(lockedProp || navigationLockedBy(Object.values(models)));

  const SPEAKER_MODEL = 'speaker-campplus';

  let settings = $state<RecordingSettings | null>(null);
  let error = $state<string | null>(null);
  let denied = $state<Privacy | null>(null);
  let speakerModel = $state<ModelProgress | null>(null);
  let version = $state<string>('');
  let update = $state<UpdateState>({ state: 'idle', installable: false });
  let persistedAppSettings = $state<AppSettings | null>(null);
  let appSettingsSaving = $state(false);
  const tabs = { General: Gear, Appearance: Paintbrush, Recording: Mic, 'Keyboard Shortcuts': Keyboard, License: LicenseCard };
  type Category = keyof typeof tabs;
  const categories = Object.keys(tabs) as Category[];
  const notifyLabel = 'Show summarization complete alert';
  const updatesLabel = 'Check for updates automatically';
  const telemetryLabel = 'Share anonymous usage and crash data';
  let category = $state<Category>((new URLSearchParams(location.search).get('pane') as Category) || 'General');
  let telemetryOn = $state(false);
  let telemetryKnown = $state(false);
  let telemetrySaving = $state(false);
  let diagnosticsStatus = $state<string | null>(null);
  let summaryAvailability = $state<SummaryAvailability>('downloading');
  let summaryAvailabilityError = $state(false);
  let summaryAvailabilityRetrying = $state(false);
  let retrySummaryAvailability = $state<(() => void) | null>(null);

  function chooseCategory(next: typeof category) {
    if (navigationLocked && next !== 'Appearance') return;
    if (next === category) return;
    category = next;
  }

  onMount(() => {
    const paneListener = onSettingsPane((pane) => {
      if (['General', 'Appearance', 'Recording', 'Keyboard Shortcuts', 'License'].includes(pane)) category = pane as Category;
    });
    let unlisten: (() => void) | undefined;
    let updateUnlisten: (() => void) | undefined;
    let summaryUnlisten: (() => void) | undefined;
    let disposed = false;
    let summaryAttempt = 0;
    let progressVersion = 0;
    let sawUpdate = false;
    const subscribeSummary = async () => {
      const attempt = ++summaryAttempt;
      summaryAvailabilityRetrying = true;
      summaryUnlisten?.();
      summaryUnlisten = undefined;
      try {
        const remove = await subscribeSummaryAvailability((state) => {
          if (attempt !== summaryAttempt) return;
          summaryAvailability = state;
          summaryAvailabilityError = false;
        }, () => { if (!disposed && attempt === summaryAttempt) summaryAvailabilityError = true; });
        if (disposed || attempt !== summaryAttempt) remove(); else summaryUnlisten = remove;
      } catch {
        if (!disposed && attempt === summaryAttempt) summaryAvailabilityError = true;
      } finally {
        if (attempt === summaryAttempt) summaryAvailabilityRetrying = false;
      }
    };
    retrySummaryAvailability = subscribeSummary;
    void (async () => {
      subscribeSummary();
      try {
        const app = await getAppSettings();
        appSettings.set(app);
        persistedAppSettings = app;
      } catch (e) { error = String(e); }
      try {
        const remove = await onUpdateState((state) => { sawUpdate = true; update = state; });
        if (disposed) remove(); else updateUnlisten = remove;
      } catch { /* The snapshot below still supplies the update state. */ }
      try {
        const [app, current] = await Promise.all([appVersion(), getUpdateState()]);
        version = app.version;
        // An event that arrived meanwhile is newer than the snapshot.
        if (!sawUpdate) update = current;
      } catch { /* Update status is optional while the rest of Settings loads. */ }
      try {
        telemetryOn = (await getTelemetrySetting()) === 'on';
        telemetryKnown = true;
      } catch {
        diagnosticsStatus = 'Could not read telemetry setting';
      }
      try {
        try {
          const removeListener = await onModelsProgress((p) => {
            models[p.modelId] = p;
            if (p.modelId === SPEAKER_MODEL) {
              progressVersion++;
              speakerModel = p;
            }
          });
          if (disposed) removeListener();
          else unlisten = removeListener;
        } catch { /* The status snapshot still supplies model state. */ }
        settings = await getRecordingSettings();
        const version = progressVersion;
        const status = await modelsStatus();
        for (const m of status) models[m.modelId] ??= m;
        if (version === progressVersion) speakerModel = status.find((m) => m.modelId === SPEAKER_MODEL) ?? null;
      } catch (e) {
        error = String(e);
      }
    })();
    return () => { disposed = true; summaryAttempt++; unlisten?.(); updateUnlisten?.(); summaryUnlisten?.(); paneListener.then((fn) => fn()); retrySummaryAvailability = null; };
  });

  async function save() {
    if (!settings) return;
    try {
      await setRecordingPreferences(settings.keepAudio, settings.multiSpeaker);
      error = null;
    } catch (e) {
      error = String(e);
    }
  }

  async function saveAppSettings(key: keyof AppSettings, enabled: boolean) {
    if (!persistedAppSettings || appSettingsSaving) return;
    const next = { ...persistedAppSettings, [key]: enabled };
    appSettingsSaving = true;
    appSettings.set(next);
    error = null;
    try {
      if (next.notifySummaryComplete && !persistedAppSettings.notifySummaryComplete) {
        if (!(await requestNotificationPermission())) {
          next.notifySummaryComplete = false;
          denied = 'notifications';
        } else {
          denied = null;
        }
      }
      await setAppSettings(next);
      persistedAppSettings = next;
      appSettings.set(next);
    } catch (e) {
      error = String(e);
      appSettings.set(persistedAppSettings);
    } finally {
      appSettingsSaving = false;
    }
  }

  async function changeTelemetry() {
    if (telemetrySaving) return;
    telemetrySaving = true;
    try {
      await setTelemetrySetting(telemetryOn);
      telemetryKnown = true;
      diagnosticsStatus = null;
    } catch (e) {
      const setting = await getTelemetrySetting().catch(() => 'unknown');
      telemetryKnown = setting !== 'unknown';
      telemetryOn = setting === 'on';
      diagnosticsStatus = String(e);
    } finally {
      telemetrySaving = false;
    }
  }

  async function copyDiagnostics() {
    try {
      await navigator.clipboard.writeText(await getDiagnostics());
      diagnosticsStatus = 'Diagnostics copied';
    } catch { diagnosticsStatus = 'Failed to copy diagnostics'; }
  }

  async function retrySummary() {
    try { await retrySummaryModel(); }
    catch (e) { error = String(e); }
  }

  async function openLogs() {
    try { await viewLogs(); diagnosticsStatus = null; }
    catch { diagnosticsStatus = 'Failed to open logs'; }
  }
</script>

<section class="theme-settings" style:--theme-accent={$effectiveAppearance.accent} style:--theme-on-accent={$effectiveAppearance.onAccent}>
  <header>
    <!-- Name the heading separately so the exact pane name still identifies the toolbar button. -->
    <h1 class="pane-title" data-tauri-drag-region aria-label={`${category} settings`}><span aria-hidden="true">{category}</span></h1>
    <nav aria-label="Settings categories">
      {#each categories as item}
        {@const Icon = tabs[item]}
        <button aria-pressed={category === item} disabled={navigationLocked && item !== 'Appearance'} onclick={() => chooseCategory(item)}><Icon />{item}</button>
      {/each}
    </nav>
  </header>
  <div class="pane" role="region" aria-label={`${category} preferences`}>
  {#if summaryAvailability === 'unsupported' || summaryAvailability === 'loadFailed'}
    <Callout tone="warning">
      <SummaryUnavailable loadFailed={summaryAvailability === 'loadFailed'} onRetry={retrySummary} />
    </Callout>
  {/if}
  {#if summaryAvailabilityError}
    <Callout tone="error">
      <span role="alert">Couldn't check summary availability.</span>
      <Button disabled={summaryAvailabilityRetrying} onclick={() => retrySummaryAvailability?.()}>Check again</Button>
    </Callout>
  {/if}
  {#if category === 'Recording' && settings}
    <Card>
      {#if speakerModel?.state === 'ready'}
        <FormRow for="identify-speakers" title="Identify speakers" caption="Ask how many people spoke when stopping any session." controlNamesTitle>
          <Switch id="identify-speakers" aria-label="Identify speakers" bind:checked={settings.multiSpeaker} onchange={save} />
        </FormRow>
      {:else}
        {@const downloading = speakerModel?.state === 'downloading' || speakerModel?.state === 'verifying'}
        <FormRow title="Identify speakers" caption="The speaker model downloads once and stays on this Mac.">
          <Button onclick={() => downloadModel(SPEAKER_MODEL)} disabled={downloading}>
            {downloading ? 'Downloading speaker model…' : 'Download speaker model'}
          </Button>
        </FormRow>
        {#if speakerModel?.state === 'downloading'}
          <FormRow>
            <ProgressBar aria-label="Speaker model download progress" value={speakerModel.downloadedBytes} max={speakerModel.totalBytes} />
          </FormRow>
        {/if}
        {#if speakerModel?.error}
          <Callout tone="error" role="alert">{speakerModel.error}</Callout>
        {/if}
      {/if}
    </Card>
    <Card>
      <FormRow
        for="keep-audio"
        title="Keep audio after the transcript is ready"
        caption={settings.keepAudio
          ? 'Stored encrypted on this Mac and deleted after 7 days. Recordings are removed with the session if you delete it.'
          : 'Existing recordings are deleted on their own schedule.'}
        controlNamesTitle
      >
        <Switch id="keep-audio" aria-label="Keep audio after the transcript is ready"
          bind:checked={settings.keepAudio} onchange={save} />
      </FormRow>
    </Card>
  {/if}

  {#if category === 'Appearance'}<AppearancePane />{/if}
  {#if category === 'License'}<LicenseSettings />{/if}
  {#if category === 'Keyboard Shortcuts'}<ShortcutsSettings />{/if}

  {#if category === 'General'}
    {#if persistedAppSettings}
      <Card>
        <!-- WebKit exposes the separate label as another AX target unless only the checkbox announces it. -->
        <FormRow for="notify-summary" title={notifyLabel} controlNamesTitle>
          <Switch id="notify-summary" aria-label={notifyLabel} checked={$appSettings.notifySummaryComplete} disabled={appSettingsSaving} onchange={(e) => saveAppSettings('notifySummaryComplete', e.currentTarget.checked)} />
        </FormRow>
      </Card>
    {/if}
    {#if denied === 'notifications'}
      <Callout role="status" tone="warning">
        Notifications are disabled. Allow Scribular in System Settings to show summary alerts.
        <Button onclick={() => openPrivacySettings('notifications')}>Open System Settings</Button>
      </Callout>
    {/if}
    <div>
      <SectionLabel label="Updates" />
      <Card label="Updates">
        {#if persistedAppSettings}
          <FormRow for="automatic-updates" title={updatesLabel} caption={`Current version: ${version || 'Loading…'}`} controlNamesTitle>
            <Switch id="automatic-updates" aria-label={updatesLabel} checked={$appSettings.checkForUpdatesAutomatically} disabled={appSettingsSaving} onchange={(e) => saveAppSettings('checkForUpdatesAutomatically', e.currentTarget.checked)} />
          </FormRow>
        {/if}
        <FormRow>
          <span role="status">{updateStatus(update)}</span>
          <Button onclick={() => checkForUpdates().catch((e) => (error = String(e)))} disabled={update.state === 'checking' || update.state === 'downloading'}>Check for updates</Button>
          {#if update.state === 'ready'}
            <Button variant="primary" onclick={() => installUpdate().catch((e) => (error = String(e)))} disabled={!update.installable} title={!update.installable ? 'Finish your recording or summary first' : undefined}>Restart to update</Button>
            {#if !update.installable}<span>Finish your recording or summary first</span>{/if}
          {/if}
        </FormRow>
      </Card>
    </div>
    <div>
      <SectionLabel label="Privacy & diagnostics" />
      <Card label="Privacy & diagnostics">
        <FormRow for="telemetry" title={telemetryLabel} controlNamesTitle>
          <Switch id="telemetry" aria-label={telemetryLabel} checked={telemetryOn} disabled={!telemetryKnown || telemetrySaving} onchange={(e) => { telemetryOn = e.currentTarget.checked; void changeTelemetry(); }} />
        </FormRow>
        <FormRow>
          <Button onclick={copyDiagnostics}>Copy diagnostics</Button>
          <Button onclick={openLogs}>View logs</Button>
          {#if diagnosticsStatus}<span role="status">{diagnosticsStatus}</span>{/if}
        </FormRow>
      </Card>
    </div>
    {#if import.meta.env.DEV}
      <div>
        <SectionLabel label="Developer" />
        <Card label="Developer">
          <FormRow>
            <Button onclick={() => reportTestError().catch(() => (diagnosticsStatus = 'Failed to send test error'))}>Send test error</Button>
            <Button variant="destructive" onclick={() => triggerTestPanic().catch(() => (diagnosticsStatus = 'Failed to trigger test panic'))}>Trigger test panic</Button>
          </FormRow>
        </Card>
      </div>
    {/if}
  {/if}

  {#if denied && denied !== 'notifications'}
    <Callout role="alert" tone="warning">
      Scribular needs permission to record app audio.
      <Button onclick={() => openPrivacySettings(denied!)}>Open System Settings</Button>
    </Callout>
  {/if}
  {#if denied === 'notifications' && category !== 'General'}
    <Callout role="status" tone="warning">
      Notifications are disabled. Allow them for Scribular in System Settings.
      <Button onclick={() => openPrivacySettings('notifications').catch((e) => (error = String(e)))}>Open System Settings</Button>
    </Callout>
  {/if}
  {#if error}
    <Callout role="alert" tone="error">{error}</Callout>
  {/if}
  </div>
</section>

<style>
  .theme-settings { box-sizing: border-box; display: flex; flex-direction: column; height: 100dvh; padding: 0; background: var(--theme-surface); color: var(--theme-text); }
  header { flex: none; background: var(--theme-card); border-bottom: 1px solid var(--theme-separator); }
  .pane-title { display: grid; place-items: center; height: 40px; margin: 0; font-size: var(--font-size-title); font-weight: var(--font-weight-headline); user-select: none; }
  .pane-title span { pointer-events: none; }
  nav { display: flex; justify-content: center; gap: 4px; padding: 0 10px 5px; }
  nav button { display: grid; justify-items: center; gap: 3px; min-width: 80px; padding: 5px 9px; border: 0; border-radius: var(--radius-control); background: transparent; color: var(--theme-secondary-text); font-size: var(--font-size-caption); box-shadow: none; }
  nav button:not(:disabled):hover { background: var(--theme-surface); }
  nav button[aria-pressed='true'] { background: color-mix(in srgb, var(--theme-accent) 16%, var(--theme-card)); color: var(--focus-ink); }
  nav button[aria-pressed='true'] :global(svg) { color: color-mix(in srgb, var(--theme-accent) 60%, var(--theme-text)); }
  nav button:disabled { opacity: .55; }
  .pane { display: flex; flex-direction: column; gap: 10px; min-height: 0; padding: 14px 24px; overflow: auto; }
  .pane > :global(*) { flex-shrink: 0; }
  @media (max-width: 540px) {
    nav button { min-width: 0; padding-inline: 7px; }
    .pane { padding-inline: 12px; }
    .pane :global([data-form-row] > div) { min-width: 0; }
    .pane :global([data-form-row] > div:last-child:has(input[type='checkbox'])) { flex-shrink: 0; }
    .pane :global([data-form-row]:has(> div + div button)) { flex-wrap: wrap; }
  }
</style>
