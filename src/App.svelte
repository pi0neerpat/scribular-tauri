<script lang="ts">
  import { onMount, setContext, tick } from 'svelte';
  import { cancelTrayStart, checkForUpdates, confirmQuit, currentRecording, lockedState, onRecordingState, onShellMenu, openExternalLink, openSettings, recordingState, restoreSampleSessions, setShellMenuState, onSessionProgress, onQuitRequested, quitApp, showQuitAlert, onTrayStartRecording, onTrayStopFailed, onWindowCloseRequested, takeEncryptionNotice, getAppSettings, onAppSettingsChanged, listSessions } from './lib/api';
  import RecordView from './lib/components/RecordView.svelte';
  import LockedScreen from './lib/components/LockedScreen.svelte';
  import NoteStyles from './lib/components/NoteStyles.svelte';
  import UpdateAlert from './lib/components/UpdateAlert.svelte';
  import SessionHistory from './lib/components/SessionHistory.svelte';
  import ThemeBackground from './lib/components/ThemeBackground.svelte';
  import QuitConfirm from './lib/components/QuitConfirm.svelte';
  import TrialBadge from './lib/components/TrialBadge.svelte';
  import { Button, Callout } from './lib/ui';
  import { appSettings } from './lib/app-settings';
  import { effectiveAppearance, pictureUnavailable, PICTURE_UNAVAILABLE, startAppearance } from './lib/appearance-store';
  import { navigation, navigationDisabled, navigationLockedBy, type AppView } from './lib/navigation';
  import { downloadModels, listSummaryModels, modelsStatus, onModelsProgress, onSummaryModelChanged, setMainWindowVisible } from './lib/api';
  import { mergeSnapshot } from './lib/models';
  import WelcomeSheet from './lib/components/WelcomeSheet.svelte';
  import type { ModelProgress } from './lib/types/ModelProgress';
  import type { LockReason } from './lib/types/LockReason';
  import { accessState, allows } from './lib/license';

  import { COACH_CONTEXT, type CoachContext, type CoachTarget } from './lib/coach-context';
  import { dismissFirstNoteTip, getFirstNoteTipSession, onCoachCancelled, subscribeCoachAvailability } from './lib/api';
  import NoteStyleCoach from './lib/components/NoteStyleCoach.svelte';
  import type { CoachAvailability } from './lib/types/CoachAvailability';
  import type { PromptList } from './lib/types/PromptList';
  import type { NoteTab } from './lib/components/note-tabs';

  onMount(() => {
    let stop: (() => void) | undefined;
    let disposed = false;
    void startAppearance().then((cleanup) => { if (disposed) cleanup(); else stop = cleanup; });
    return () => { disposed = true; stop?.(); };
  });

  // Asked before anything that needs the store mounts.
  let gate = $state<'loading' | 'open' | { locked: LockReason }>('loading');
  let notice = $state(false);

  let error = $state<string | null>(null);
  let interrupted = $state(0);
  let modelProgress = $state<ModelProgress[]>([]);
  let speech = $derived(modelProgress.find((m) => m.modelId === 'whisper-base'));
  let summaryModelId = $state<string>();
  let summaryModelProgress = $derived(modelProgress.find((m) => m.modelId === summaryModelId));
  let navigationLocked = $derived(navigationLockedBy(modelProgress.filter((m) => m.modelId !== summaryModelId)));
  let modelError = $state(false);
  let preparingModels = $state(false);
  let retryModels = $state<() => void>(() => {});
  let view = $derived($navigation.view);
  $effect(() => navigation.update((n) => ({ ...n, navigationLocked })));
  $effect(() => { if (typeof gate === 'object') void setShellMenuState({ selected: false, hasNote: false, recording: false, recoverable: false, locked: true }).catch(() => {}); });
  let recording = $state(false);
  let recordingPaused = $state(false);
  let recordingKnown = $state(false);
  let quitIntent = $state<'quit' | 'restart' | null>(null);
  let welcomeOpen = $state(false);
  let welcome = $state<{ show: () => void }>();
  let noteStyles = $state<ReturnType<typeof NoteStyles>>();
  let history = $state<{ focusSearch: () => Promise<void>; toggleSidebar: () => void; moveSession: (direction: -1 | 1) => void; confirmDeleteAll: () => void; confirmDeleteSelected: () => void; copySelectedNote: () => Promise<void>; recoverFirst: () => void; refreshSessions: () => void; openSession: (id: string) => void; showTab: (tab: NoteTab) => void; undoNote: () => Promise<boolean>; redoNote: () => Promise<boolean> } | undefined>();
  let recordView = $state<{ toggleRecording: () => void; toggleRecordingPause: () => void; cancelDialog: () => boolean; refreshAfterDeletion: () => Promise<void> } | undefined>();

  let coach = $state<CoachTarget | null>(null);
  let coachAvailability = $state<CoachAvailability | null>(null);
  let coachInterrupted = $state(false);
  let pendingCoachInterruption = false;
  let firstNoteTipId = $state<string | null>(null);
  let tipDismissed = false;
  let tipSaving = $state(false);
  let tipSaveFailed = $state(false);
  let tipLoadFailed = $state(false);
  let tipRequest = 0;
  let sharedStyles = $state<PromptList | null>(null);
  let coachOpener: HTMLElement | null = null;
  let coachDraftId: string | null = null;
  let cancelledDraftId: string | null = null;
  let coachOpened: (() => void) | undefined;

  setContext<CoachContext>(COACH_CONTEXT, {
    availability: () => coachAvailability,
    open: openCoach,
    openStyles: (opener) => navigate('styles', opener, () => {
      void tick().then(() => noteStyles?.focusHeading());
    }),
    firstNoteTip: (id) => firstNoteTipId === id,
    tipSaving: () => tipSaving,
    tipSaveFailed: () => tipSaveFailed,
    dismissTip,
    styles: () => sharedStyles,
    updateStyles: (styles) => (sharedStyles = styles),
  });

  async function loadFirstNoteTip() {
    if (tipDismissed) return;
    const request = ++tipRequest;
    try {
      const id = await getFirstNoteTipSession();
      if (!tipDismissed && request === tipRequest) {
        if (id !== firstNoteTipId) tipSaveFailed = false;
        firstNoteTipId = id;
        tipLoadFailed = false;
      }
    } catch {
      if (!tipDismissed && request === tipRequest) tipLoadFailed = true;
    }
  }

  async function dismissTip() {
    if (tipSaving || tipDismissed) return;
    tipSaving = true;
    tipSaveFailed = false;
    try {
      await dismissFirstNoteTip();
      tipDismissed = true;
      firstNoteTipId = null;
      tipLoadFailed = false;
    } catch {
      tipSaveFailed = true;
    } finally {
      tipSaving = false;
    }
  }

  function openCoach(target: CoachTarget, opener?: HTMLElement, onOpen?: () => void) {
    if (coach || gate !== 'open' || !coachAvailability || coachAvailability.reason) return;
    const open = () => {
      if (coach || coachAvailability?.reason !== null) return;
      coachOpener = opener ?? (document.activeElement instanceof HTMLElement ? document.activeElement : null);
      coachDraftId = null;
      cancelledDraftId = null;
      coachOpened = onOpen;
      coach = target;
    };
    if (view === 'styles' && noteStyles) noteStyles.requestLeave(open, opener);
    else open();
  }

  function closeCoach(restoreFocus = true) {
    const opener = coachOpener;
    coach = null;
    coachOpener = null;
    coachDraftId = null;
    coachOpened = undefined;
    if (restoreFocus) void tick().then(() => {
      if (opener?.isConnected && !opener.closest('[hidden]')) opener.focus();
      else if (view === 'styles') noteStyles?.focusNewStyle();
    });
  }

  function coachCancelled(id: string, interrupted: boolean) {
    if (!coach || (coachDraftId && id !== coachDraftId)) return;
    cancelledDraftId = id;
    if (coachDraftId === id) closeCoach(!interrupted);
    if (interrupted) {
      if (recording) coachInterrupted = true;
      else pendingCoachInterruption = true;
      navigation.update((state) => ({ ...state, view: 'record' }));
    }
  }

  $effect(() => {
    if (gate !== 'open') return;
    let mounted = true;
    const availability = subscribeCoachAvailability((state) => {
      if (mounted) coachAvailability = state;
    }).catch((e) => { if (mounted) error = String(e); return () => {}; });
    const cancelled = onCoachCancelled(({ draftId, reason }) => {
      if (mounted) coachCancelled(draftId, reason === 'recording');
    });
    return () => {
      mounted = false;
      void availability.then((off) => off()).catch(() => {});
      void cancelled.then((off) => off()).catch(() => {});
    };
  });

  function navigate(next: AppView, opener?: HTMLElement, after?: () => void) {
    if (coach || navigationDisabled(navigationLocked, next, view)) return;
    go(next, opener, after);
  }

  // Skips the navigation lock: Stop must open the stopped session even while a model downloads (R10).
  function go(next: AppView, opener?: HTMLElement, after?: () => void) {
    const action = () => { navigation.update((n) => ({ ...n, view: next })); after?.(); };
    if (view === 'styles' && next !== 'styles' && noteStyles) noteStyles.requestLeave(action, opener);
    else action();
  }

  function openLicense() {
    void openSettings('License').catch((e) => (error = String(e)));
  }

  /** Edit > Undo/Redo: a focused text field keeps its own undo; otherwise undo the note (R12). */
  function textUndo(redo: boolean): boolean {
    const el = document.activeElement;
    if (!(el instanceof HTMLInputElement || el instanceof HTMLTextAreaElement || (el instanceof HTMLElement && el.isContentEditable))) return false;
    document.execCommand(redo ? 'redo' : 'undo');
    return true;
  }

  function editUndo(redo: boolean) {
    if (!textUndo(redo)) void (redo ? history?.redoNote() : history?.undoNote());
  }

  async function refreshInterrupted() {
    interrupted = (await listSessions()).filter((s) => s.interrupted && s.hasAudio && s.status === 'failed').length;
  }

  function sessionsChanged() {
    void refreshInterrupted().catch(() => {});
    void recordView?.refreshAfterDeletion().catch((e) => (error = String(e)));
    void loadFirstNoteTip();
  }

  function modalOpen() {
    return !!(quitIntent || [...document.querySelectorAll('dialog[open], [role="dialog"], [role="alertdialog"]')].some((dialog) => !dialog.closest('[hidden]')));
  }

  onMount(() => {
    const showRecord = () => { pendingCoachInterruption = false; navigate('record'); };
    window.addEventListener('tray-start-failed', showRecord);
    const find = (event: KeyboardEvent) => {
      if (event.metaKey && event.key === '.') {
        const dialog = document.querySelector<HTMLDialogElement>('dialog[open]');
        if (dialog) { event.preventDefault(); dialog.dispatchEvent(new Event('cancel', { cancelable: true })); return; }
        const ownerDialog = (event.target as HTMLElement | null)?.closest('[role="dialog"], [role="alertdialog"]');
        if (ownerDialog) { event.preventDefault(); ownerDialog.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })); return; }
        if (recordView?.cancelDialog()) event.preventDefault();
        return;
      }
      if (!coach && !welcomeOpen && !modalOpen() && (event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'f') {
        event.preventDefault(); void history?.focusSearch();
      }
    };
    window.addEventListener('keydown', find);
    const menuRequest = onShellMenu((id) => {
      // A focused text field keeps native undo even inside a modal; only note undo waits for it to close.
      if ((id === 'shell-undo' || id === 'shell-redo') && textUndo(id === 'shell-redo')) return;
      if (coach || welcomeOpen || modalOpen()) return;
      switch (id) {
        case 'shell-example-style':
        case 'shell-coach': openCoach({}); break;
        case 'shell-find': void history?.focusSearch(); break;
        case 'shell-record': if (recording) recordView?.toggleRecording(); else navigate('record', undefined, () => recordView?.toggleRecording()); break;
        case 'shell-pause': recordView?.toggleRecordingPause(); break;
        case 'shell-previous': history?.moveSession(-1); break;
        case 'shell-next': history?.moveSession(1); break;
        case 'shell-sidebar': history?.toggleSidebar(); break;
        case 'shell-manage-styles': navigate('styles'); break;
        case 'shell-new-recording': if (!recording && allows($accessState)) navigate('record'); break;
        case 'shell-delete-all': if (!recording) void history?.confirmDeleteAll(); break;
        case 'shell-delete-session': if (!recording) navigate('history', undefined, () => history?.confirmDeleteSelected()); break;
        case 'shell-copy-note': void history?.copySelectedNote(); break;
        case 'shell-note': history?.showTab('note'); break;
        case 'shell-transcript': history?.showTab('transcript'); break;
        case 'shell-audio': history?.showTab('audio'); break;
        case 'shell-undo': case 'shell-redo': editUndo(id === 'shell-redo'); break;
        case 'shell-recover': if (!recording && allows($accessState)) navigate('history', undefined, () => history?.recoverFirst()); break;
        case 'shell-update': void checkForUpdates().catch((e) => (error = String(e))); break;
        case 'shell-welcome': welcome?.show(); break;
        case 'shell-restore-sample': if (allows($accessState)) void restoreSampleSessions().then(() => history?.refreshSessions()).catch((e) => (error = String(e))); break;
        case 'shell-support': void openExternalLink('mailto:support@scribular.com').catch((e) => (error = String(e))); break;
        case 'shell-privacy': void openExternalLink('https://www.scribular.com/privacy').catch((e) => (error = String(e))); break;
        case 'shell-site': void openExternalLink('https://www.scribular.com').catch((e) => (error = String(e))); break;
      }
    });
    setMainWindowVisible(true).catch(() => {});
    const quitRequest = onQuitRequested(async (restart) => {
      if (typeof gate === 'object') { void quitApp(); return; }
      if (quitIntent) return;
      quitIntent = restart ? 'restart' : 'quit';
      if (restart) return;
      try {
        if (await showQuitAlert()) await confirmQuit(false);
      } catch (e) { error = String(e); }
      finally { quitIntent = null; }
    });
    const trayStart = onTrayStartRecording((request) => {
      if (!welcomeOpen && recordView) {
        window.dispatchEvent(new CustomEvent('tray-start-recording', { detail: request }));
        return;
      }
      void cancelTrayStart(request).catch((e) => (error = String(e)));
      if (welcomeOpen) void setMainWindowVisible(true).catch((e) => (error = String(e)));
    });
    const closeRequest = onWindowCloseRequested(() => {
      if (coach) closeCoach(false);
      const hide = () => { void setMainWindowVisible(false).catch((e) => (error = String(e))); };
      if (view === 'styles' && noteStyles) noteStyles.requestLeave(hide);
      else hide();
    });
    const trayStopFailure = onTrayStopFailed((message) => {
      error = message;
      void setMainWindowVisible(true).catch((e) => (error = `${message} (${String(e)})`));
    });
    let settingsEventSeen = false;
    const settingsChanged = onAppSettingsChanged((s) => { settingsEventSeen = true; appSettings.set(s); });
    settingsChanged.then(() => getAppSettings()).then((s) => { if (!settingsEventSeen) appSettings.set(s); }).catch((e) => (error = String(e)));
    let recordingStateEventSeen = false;
    const captureState = onRecordingState((state) => {
      recordingStateEventSeen = true;
      recordingPaused = state?.status === 'paused';
    });
    captureState.then(() => recordingState()).then((state) => {
      if (!recordingStateEventSeen) recordingPaused = state?.status === 'paused';
    }).catch(() => {});
    let recordingSessionId: string | null = null;
    let recordingEvents = 0;
    let latestProgress: import('./lib/types/SessionProgress').SessionProgress | null = null;
    const progress = onSessionProgress((p) => {
      refreshInterrupted().catch(() => {});
      recordingEvents++;
      latestProgress = p;
      if (p.state === 'done') void loadFirstNoteTip();
      if (p.state === 'recording') {
        recordingSessionId = p.sessionId;
        recording = true;
        if (pendingCoachInterruption) {
          pendingCoachInterruption = false;
          coachInterrupted = true;
        }
      } else if (p.sessionId === recordingSessionId) recording = false;
    });
    progress.then(() => {
      const eventsAtSnapshot = recordingEvents;
      return currentRecording().then((id) => {
        if (recordingEvents > eventsAtSnapshot && latestProgress?.state === 'recording') id = latestProgress.sessionId;
        recordingSessionId = id;
        recording = id !== null && (latestProgress?.sessionId !== id || latestProgress.state === 'recording');
      });
    }).catch(() => {}).finally(() => { recordingKnown = true; });
    lockedState()
      .then((reason) => {
        gate = reason ? { locked: reason } : 'open';
        if (!reason) {
          void loadFirstNoteTip();
          takeEncryptionNotice()
            .then((n) => (notice = n))
            .catch((e) => (error = String(e)));
        }
      })
      .catch((e) => (error = String(e)));
    refreshInterrupted().catch(() => {});
    return () => {
      window.removeEventListener('tray-start-failed', showRecord);
      window.removeEventListener('keydown', find);
      menuRequest.then((fn) => fn());
      captureState.then((fn) => fn());
      progress.then((fn) => fn());
      quitRequest.then((fn) => fn());
      trayStart.then((fn) => fn());
      closeRequest.then((fn) => fn());
      trayStopFailure.then((fn) => fn());
      settingsChanged.then((fn) => fn());
    };
  });

  $effect(() => {
    if (gate !== 'open') return;
    let disposed = false;
    let changed = false;
    const listener = onSummaryModelChanged((id) => {
      if (disposed) return;
      changed = true;
      summaryModelId = id;
    }).catch(() => undefined);
    void listener.then(async () => {
      if (disposed || changed) return;
      const models = await listSummaryModels();
      if (!disposed && !changed) summaryModelId = models.find((m) => m.selected)?.spec.id;
    }).catch(() => {});
    return () => { disposed = true; void listener.then((unlisten) => unlisten?.()); };
  });

  $effect(() => {
    if (gate !== 'open') return;
    let disposed = false;
    let remove: (() => void) | undefined;
    let snapshotLoaded = false;
    const prepare = async () => {
      if (disposed || preparingModels) return;
      preparingModels = true;
      try {
        remove ??= await onModelsProgress((progress) => {
          if (disposed) return;
          modelProgress = [...modelProgress.filter((m) => m.modelId !== progress.modelId), progress];
          if (progress.modelId === 'whisper-base' && (progress.state === 'ready' || progress.state === 'failed')) preparingModels = false;
        });
        if (disposed) { remove(); return; }
        if (!snapshotLoaded) {
          const snapshot = await modelsStatus();
          if (disposed) return;
          modelProgress = mergeSnapshot(snapshot, modelProgress);
          snapshotLoaded = true;
        }
        await downloadModels();
        if (!disposed) modelError = false;
      } catch {
        if (!disposed) { modelError = true; preparingModels = false; }
      }
    };
    retryModels = prepare;
    // Start with a live listener so a delayed snapshot cannot overwrite progress.
    void Promise.resolve().then(prepare);
    return () => { disposed = true; remove?.(); };
  });
</script>

<div class="theme-window" data-background={$effectiveAppearance.background === 'stars' ? 'stars' : undefined} style:color-scheme={$effectiveAppearance.dark ? 'dark' : 'light'}
  style:--theme-text={$effectiveAppearance.text} style:--theme-surface={$effectiveAppearance.tint}
  style:--theme-accent={$effectiveAppearance.accent} style:--theme-record={$effectiveAppearance.record}
  style:--theme-sidebar={$effectiveAppearance.sidebar} style:--theme-page={$effectiveAppearance.page}
  style:--theme-page-border={$effectiveAppearance.pageBorder} style:--theme-secondary-text={$effectiveAppearance.secondaryText}
  style:--theme-heading={$effectiveAppearance.heading} style:--theme-selected-bg={$effectiveAppearance.selectedBg}
  style:--theme-selected-border={$effectiveAppearance.selectedBorder} style:--theme-separator={$effectiveAppearance.separator}
  style:--theme-card={$effectiveAppearance.card} style:--theme-on-accent={$effectiveAppearance.onAccent}
  style:--theme-info={$effectiveAppearance.info}>
  <ThemeBackground background={$effectiveAppearance.background} motion={$effectiveAppearance.starsMotion} {recording} paused={recordingPaused} blur={$effectiveAppearance.blur} brightness={$effectiveAppearance.brightness} />
  <svelte:element this={typeof gate === 'object' ? 'div' : 'main'} class="frame">
    <div class="titlebar" data-tauri-drag-region></div>
    <div class="frame-content">
      {#snippet alerts()}
        <div class="alerts">
          {#if $pictureUnavailable}
            <Callout tone="warning" role="alert">{PICTURE_UNAVAILABLE}
              <Button onclick={() => openSettings('Appearance').catch(() => (error = 'Could not open Appearance settings.'))}>Open Appearance</Button>
            </Callout>
          {/if}
          {#if gate === 'open'}
            <UpdateAlert recording={recording || !recordingKnown} />
            {#if notice}
              <Callout role="status">
                Your earlier test sessions were encrypted. Turn on FileVault to protect copies of the old file
                that macOS may still hold.
                <Button onclick={() => (notice = false)}>Dismiss</Button>
              </Callout>
            {/if}
            {#if tipLoadFailed}
              <Callout tone="error" role="alert">Couldn’t check whether to show the first-note tip. <Button onclick={loadFirstNoteTip}>Retry</Button></Callout>
            {/if}
          {/if}
          {#if error}<Callout tone="error" role="alert">{error}</Callout>{/if}
        </div>
      {/snippet}
      {#if gate !== 'open'}{@render alerts()}{/if}
      {#if typeof gate === 'object'}
        <div class="theme-paper"><LockedScreen reason={gate.locked} /></div>
      {:else if gate === 'open'}
        <SessionHistory bind:this={history} {view} {navigationLocked} {recording} {summaryModelProgress} recoverable={interrupted > 0} onNavigate={navigate} onSessionsChanged={sessionsChanged}>
          {#snippet toolbar()}
            <!-- Record has its own toolbar; other views keep a top strip for dragging the window. -->
            {#if view !== 'record'}<div class="drag-strip" data-tauri-drag-region></div>{/if}
            {@render alerts()}
          {/snippet}
          <!-- Keep the recorder mounted so its progress survives navigation. -->
          <div class="record-page" hidden={view !== 'record'}><RecordView bind:this={recordView}
              {speech}
              {modelError}
              {preparingModels}
              onRetryModels={retryModels}
              {coachInterrupted}
              onDismissCoachInterruption={() => (coachInterrupted = false)}
              onStartFailed={() => (pendingCoachInterruption = false)}
              active={view === 'record'}
              onEnterLicense={openLicense}
              onStopped={(id) => go('history', undefined, () => history?.openSession(id))}
            >
              {#snippet toolbarTrailing()}<TrialBadge onclick={openLicense} />{/snippet}
            </RecordView>
          </div>
          {#if view === 'styles'}<NoteStyles bind:this={noteStyles} />{/if}
        </SessionHistory>
      {/if}
    </div>
    {#if gate === 'open'}
      {#if quitIntent === 'restart'}<QuitConfirm close={() => (quitIntent = null)} />{/if}
      <WelcomeSheet bind:this={welcome} bind:open={welcomeOpen} suspended={!!quitIntent} />
    {/if}
  </svelte:element>
  {#if gate === 'open' && coach}
    <NoteStyleCoach target={coach} availability={coachAvailability} onClose={() => closeCoach()}
      onDraft={(id) => {
        if (!coach || cancelledDraftId === id) { closeCoach(false); return false; }
        coachDraftId = id;
        coachOpened?.();
        return true;
      }}
      onSaved={(styles) => { sharedStyles = styles; closeCoach(); }}
    />
  {/if}
</div>
<style>
  .record-page { height: 100%; }
  .frame { display: flex; flex-direction: column; height: 100%; }
  .titlebar { flex: 0 0 52px; user-select: none; }
  .frame-content { flex: 1; min-height: 0; overflow: auto; padding: 0 1rem 1rem; }
  .alerts {
    display: grid;
    gap: 4px;
    color-scheme: var(--system-scheme);
    background: var(--system-card);
    color: var(--system-text);
    accent-color: auto;
    --focus-ink: Highlight;
    --theme-surface: var(--system-surface);
    --theme-card: var(--system-card);
    --theme-text: var(--system-text);
    --theme-separator: var(--system-separator);
  }
  .frame-content > .theme-paper { padding: .5rem 1rem; }
  /* In flow above the scrolling content (which drops its top padding), so it never covers the notes. */
  .drag-strip { flex: none; height: 1rem; }
</style>
