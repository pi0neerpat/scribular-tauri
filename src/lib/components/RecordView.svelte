<script lang="ts">
  // Records with the source chosen here and the remaining saved preferences.
  import { onMount, tick, type Snippet } from 'svelte';
  import scribularIcon from '../../../src-tauri/icons/32x32.png';
  import {
    accessDenied,
    cancelTrayStart,
    currentRecording,
    deniedPrivacy,
    getPromptList,
    getRecordingSettings,
    getRecordingSource,
    setRecordingSource,
    listAudioApps,
    getOnboardingState,
    markAppAudioExplainerShown,
    microphonePermissionBlocked,
    getDefaultMicrophoneName,
    openCallApp,
    systemAudioPermissionStatus,
    openPrivacySettings,
    recordingState,
    onRecordingState,
    onSessionLevels,
    pauseRecording,
    resumeRecording,
    getSession,
    onSessionProgress,
    onSessionTranscriptWaiting,
    setActivePrompt,
    startRecording,
    stopRecording,
    notifyTrayStartFailure,
  } from '../api';
  import type { ModelProgress } from '../types/ModelProgress';
  import type { Privacy } from '../types/Privacy';
  import type { PromptList } from '../types/PromptList';
  import type { SessionProgress } from '../types/SessionProgress';
  import type { SessionStatus } from '../types/SessionStatus';
  import type { RecordingSource } from '../types/RecordingSource';
  import type { RecordingState } from '../types/RecordingState';
  import type { SystemAudioPermissionStatus } from '../types/SystemAudioPermissionStatus';
  import type { SessionLevel } from '../types/SessionLevel';
  import LiveTranscript from './LiveTranscript.svelte';
  import StylePicker from './StylePicker.svelte';
  import PermissionNotice from './PermissionNotice.svelte';
  import LicenseGate from './LicenseGate.svelte';
  import { accessState, allows } from '../license';
  import { getCoachContext } from '../coach-context';
  import { Button, Callout, Card, ChevronDown, IconButton, Info, LevelMeter, Mic, Popover, RecordDot, Ring, SegmentedControl, Sheet, Spinner, Switch, Toolbar } from '../ui';

  const coach = getCoachContext();

  let {
    speech,
    modelError = false,
    preparingModels = false,
    onRetryModels = () => {},
    active = true,
    onEnterLicense = () => {},
    onStopped = () => {},
    coachInterrupted = false,
    onStartFailed = () => {},
    onDismissCoachInterruption = () => {},
    toolbarTrailing,
  }: { speech?: ModelProgress; modelError?: boolean; preparingModels?: boolean; onRetryModels?: () => void; active?: boolean; onEnterLicense?: () => void; onStopped?: (sessionId: string) => void; coachInterrupted?: boolean; onDismissCoachInterruption?: () => void; onStartFailed?: () => void; toolbarTrailing?: Snippet } = $props();

  let speechReady = $derived(speech?.state === 'ready');
  let speechPercent = $derived(speech && speech.totalBytes > 0
    ? Math.min(100, Math.floor(speech.downloadedBytes / speech.totalBytes * 100))
    : 0);
  const recordViewId = $props.id();
  const modelStatusId = `${recordViewId}-speech-model`;
  const speakerTitleId = `${recordViewId}-speaker-count`;
  const pickerId = `${recordViewId}-call-apps`;
  const hearingDetailsId = `${recordViewId}-hearing-details`;
  let modelFailure = $derived(!speechReady && (speech?.state === 'failed' || modelError));
  let modelStatus = $derived(speech?.state === 'failed'
    ? `Speech model download failed${speech.error ? `: ${speech.error}` : '.'}`
    : modelError ? 'Could not start or check the speech model download.'
    : speech?.state === 'verifying' ? 'Verifying the speech model…'
    : `Downloading the speech model${speech?.state === 'downloading' && speech.totalBytes > 0 ? ` (${speechPercent}%)` : '…'}`);

  // The session in flight, kept across a window reload. The backend reports
  // only the one recording, not a session after Stop. A window session, not
  // local storage, so a crashed app's session isn't picked up on relaunch.
  const IN_FLIGHT_KEY = 'scribular.inFlightSession';
  const IN_FLIGHT_SPEAKERS_KEY = 'scribular.inFlightMultiSpeaker';
  const IN_FLIGHT_START_KEY = 'scribular.inFlightStartAttempt';

  function remember(id: string | null) {
    if (id) sessionStorage.setItem(IN_FLIGHT_KEY, id);
    else {
      sessionStorage.removeItem(IN_FLIGHT_KEY);
      if (!sessionStorage.getItem(IN_FLIGHT_START_KEY)) sessionStorage.removeItem(IN_FLIGHT_SPEAKERS_KEY);
    }
  }

  let sessionId = $state<string | null>(null);
  // Advanced by start, stop and progress events; never by a fetch, whose
  // reply could be older than the last event.
  let status = $state<SessionStatus | null>(null);
  let progress = $state<SessionProgress | null>(null);
  let transcriptWaiting = $state<{ sessionId: string; waiting: boolean } | null>(null);
  export function toggleRecording() {
    if (busy || askSpeakerCount) return;
    if (recording) void stop();
    else if (!microphoneBlocked && (source.location !== 'onCall' || source.targetApp) && allows($accessState)) void start();
  }
  export function toggleRecordingPause() {
    if (recording && !busy && !askSpeakerCount) void togglePause();
  }
  export function cancelDialog() {
    if (askSpeakerCount) { askSpeakerCount = false; return true; }
    if (hearingDetailsOpen) { closeHearingDetails(); return true; }
    if (pickerOpen) { closePicker(); return true; }
    return false;
  }
  export async function refreshAfterDeletion() {
    const id = sessionId;
    if (!id || await getSession(id)) return;
    if (sessionId === id) release();
  }
  // R10: after Stop the session page owns progress, so the record screen is ready again.
  function release() {
    resultFetch++;
    sessionId = null;
    status = null;
    progress = null;
    transcriptWaiting = null;
    remember(null);
  }
  let resultFetch = 0;
  let busy = $state(false);
  let stopping = $state(false);
  let error = $state<string | null>(null);
  let denied = $state<Privacy | null>(null);
  let microphoneBlockedBySystem = $state(false);
  let microphoneBlocked = $derived(microphoneBlockedBySystem || denied === 'microphone');
  let startedAt = $state(0);
  // Two sources show speaker labels.
  let labeled = $state(false);
  let now = $state(Date.now());
  let source = $state<RecordingSource>({ location: 'inRoom', targetApp: null });
  let sourceReady = $state(false);
  let changingSource = $state(false);
  let pickerOpen = $state(false);
  let firstCall = $state(false);
  let explainerShown = $state(false);
  let onboardingReady = $state(false);
  let explainerError = $state<string | null>(null);
  let permissionStatus = $state<SystemAudioPermissionStatus>('unknown');
  let statusError = $state<string | null>(null);
  let helperError = $state<string | null>(null);
  let apps = $state<string[]>([]);
  let level = $state<Partial<Record<'mic' | 'system', SessionLevel>>>({});
  let capture = $state<RecordingState | null>(null);
  const commonApps = ['Zoom', 'Microsoft Teams', 'FaceTime', 'Slack', 'Discord', 'Google Chrome', 'Safari', 'Firefox'];
  const locations = [{ value: 'inRoom', label: 'In the room' }, { value: 'onCall', label: 'On a call' }];
  let selectedApp = $derived(source.targetApp);
  let selectedAppOpen = $derived(!!selectedApp && apps.includes(selectedApp));
  let appSections = $derived([
    { title: 'Open now', names: apps.filter((name) => commonApps.includes(name) || name === selectedApp) },
    { title: 'Not open', names: [...new Set([...commonApps, ...(selectedApp ? [selectedApp] : [])])].filter((name) => !apps.includes(name)) },
    { title: 'Other App…', names: apps.filter((name) => !commonApps.includes(name) && name !== selectedApp) },
  ]);
  let micName = $state<string | null>(null);
  let micNameReady = $state(false);
  let openingApp = $state(false);
  let openAppError = $state<{ app: string; message: string } | null>(null);
  let openableApp = $derived(selectedApp && commonApps.includes(selectedApp) ? selectedApp : null);
  let askSpeakerCount = $state(false);
  let hearingDetailsOpen = $state(false);
  let styles = $state<PromptList | null>(null);
  let styleName = $derived(styles?.prompts.find((prompt) => prompt.id === styles?.activeId)?.name);

  // Re-read when shown, since Settings may have changed styles or the model.
  $effect(() => {
    if (!active) return;
    let current = true;
    const currentStyles = coach?.styles();
    if (currentStyles) styles = currentStyles;
    else getPromptList().then((l) => { if (current) styles = l; }).catch(() => {});
    return () => { current = false; };
  });

  async function chooseStyle(id: string) {
    try {
      styles = await setActivePrompt(id);
      coach?.updateStyles(styles);
    } catch (e) {
      error = String(e);
      try { styles = await getPromptList(); } catch {}
    }
  }
  let stopButton = $state<HTMLButtonElement | undefined>();
  let pickerAnchor = $state<HTMLDivElement>();
  let hearingDetailsAnchor = $state<HTMLDivElement>();
  let returnFocus = $state<HTMLElement | null>(null);

  function closeHearingDetails(restoreFocus = true) {
    hearingDetailsOpen = false;
    if (restoreFocus) hearingDetailsAnchor?.querySelector<HTMLButtonElement>('.hearing-details-btn')?.focus();
  }

  $effect(() => {
    if (!askSpeakerCount && returnFocus) {
      returnFocus.focus();
      returnFocus = null;
    }
  });

  function confineDialogFocus(event: KeyboardEvent & { currentTarget: HTMLDivElement }) {
    const dialog = event.currentTarget;
    if (event.key === 'Escape') {
      event.preventDefault();
      event.stopPropagation();
      askSpeakerCount = false;
      return;
    }
    if (event.key === 'Enter' && event.target === dialog) { void stopWithCount(2); return; }
    if (event.key !== 'Tab') return;
    const buttons = dialog.querySelectorAll('button');
    if (event.shiftKey && (document.activeElement === buttons[0] || document.activeElement === dialog)) {
      event.preventDefault();
      buttons[buttons.length - 1]?.focus();
    } else if (!event.shiftKey && (document.activeElement === buttons[buttons.length - 1] || document.activeElement === dialog)) {
      event.preventDefault();
      buttons[0]?.focus();
    }
  }

  let recording = $derived(status === 'recording');
  let recordingApp = $derived(capture?.targetApp ?? source.targetApp ?? 'app audio');
  let pauseLabel = $derived(capture?.status === 'paused' ? 'Resume' : 'Pause');
  let clockCaption = $derived(capture?.status === 'paused' ? 'Paused' : (progress?.message ?? 'Recording…'));
  let hearingText = $derived(labeled ? `Hearing you and ${recordingApp}` : 'Hearing you');
  let appAudioUnavailable = $derived(capture?.sessionId === sessionId && capture?.appAudioStatus === 'unavailable');
  let hearingWarning = $derived(labeled && level.system?.hearing === 'warning');
  let inlineAudioWarning = $derived(appAudioUnavailable || hearingWarning);
  $effect(() => {
    if (!recording || !inlineAudioWarning || askSpeakerCount) hearingDetailsOpen = false;
  });
  let appAudioPermissionRequired = $derived(capture?.sessionId === sessionId && capture?.appAudioStatus === 'permissionRequired');
  let callPermissionStatus = $derived(capture?.sessionId === sessionId && capture?.appAudioStatus === 'capturing' ? 'granted' : permissionStatus);
  let elapsedMs = $derived(capture?.sessionId === sessionId
    ? (capture.status === 'paused' ? capture.activeElapsedMs : (level.mic?.activeElapsedMs ?? capture.activeElapsedMs))
    : Math.max(0, now - startedAt));
  let elapsed = $derived(Math.floor(elapsedMs / 1000));

  $effect(() => {
    if (!active || recording) return;
    let request = 0;
    const refresh = async () => {
      const latest = ++request;
      const blocked = await microphonePermissionBlocked().catch(() => undefined);
      if (latest !== request || typeof blocked !== 'boolean') return;
      microphoneBlockedBySystem = blocked;
      if (!blocked && denied === 'microphone') denied = error = null;
    };
    void refresh();
    window.addEventListener('focus', refresh);
    return () => { request++; window.removeEventListener('focus', refresh); };
  });

  // The default microphone can change in System Settings while Scribular is in the background.
  $effect(() => {
    if (!active || recording) return;
    let request = 0;
    const refresh = async () => {
      const latest = ++request;
      try {
        const name = await getDefaultMicrophoneName();
        if (latest !== request) return;
        micName = name;
        micNameReady = true;
      } catch {}
    };
    const refreshIfVisible = () => { if (document.visibilityState === 'visible') void refresh(); };
    void refresh();
    window.addEventListener('focus', refresh);
    document.addEventListener('visibilitychange', refreshIfVisible);
    return () => {
      request++;
      window.removeEventListener('focus', refresh);
      document.removeEventListener('visibilitychange', refreshIfVisible);
    };
  });

  // Coming back from a call app that was just opened should show whether it is now playing.
  $effect(() => {
    if (!active || !sourceReady || changingSource || recording || source.location !== 'onCall' || firstCall || pickerOpen || !selectedApp || selectedAppOpen) return;
    const refresh = () => void refreshApps(false);
    window.addEventListener('focus', refresh);
    return () => window.removeEventListener('focus', refresh);
  });

  // A launch error belongs to the app it was for; choosing another app clears it.
  $effect(() => {
    void selectedApp;
    openAppError = null;
  });

  async function openSelectedApp() {
    const app = openableApp;
    if (!app || openingApp) return;
    openingApp = true;
    openAppError = null;
    try {
      await openCallApp(app);
      await refreshApps(false);
    } catch (e) {
      if (selectedApp === app) openAppError = { app, message: e instanceof Error ? e.message : String(e) };
    } finally {
      openingApp = false;
    }
  }

  $effect(() => {
    if (!active || !sourceReady || changingSource || recording || source.location !== 'onCall' || firstCall || pickerOpen) return;
    const refresh = () => {
      if (document.visibilityState === 'visible') void refreshApps(false);
    };
    refresh();
    document.addEventListener('visibilitychange', refresh);
    return () => document.removeEventListener('visibilitychange', refresh);
  });

  // The clock only ticks during a recording.
  $effect(() => {
    if (!recording) return;
    now = Date.now();
    const tick = setInterval(() => (now = Date.now()), 1000);
    return () => clearInterval(tick);
  });

  onMount(() => {
    getRecordingSource().then((saved) => { source = saved; sourceReady = true; }).catch((e) => (error = String(e)));
    void loadOnboarding();
    const startFromTray = (event: Event) => {
      const request: number = (event as CustomEvent<number>).detail;
      if (busy) void cancelTrayStart(request).catch(() => {});
      else void start(request).finally(() => cancelTrayStart(request).catch(() => {}));
    };
    window.addEventListener('tray-start-recording', startFromTray);
    const unlisten = onSessionProgress((p) => {
      if (p.sessionId !== sessionId) {
        if (p.state !== 'recording' || busy) return;
        sessionId = p.sessionId;
        remember(sessionId);
        startedAt = Date.now();
        const fetch = ++resultFetch;
        void getSession(p.sessionId).then((session) => {
          if (session && fetch === resultFetch && p.sessionId === sessionId) {
            labeled = session.inputMode === 'micAndSystem';
            startedAt = session.createdAt;
          }
        }).catch(() => {});
      }
      if (p.state === 'recording') firstCall = false;
      else askSpeakerCount = false;
      // A background or menu-bar Stop also hands the session to its page.
      // busy: a direct Stop is in flight and calls onStopped itself.
      if (p.state !== 'recording') { release(); if (!busy) onStopped(p.sessionId); return; }
      progress = p;
      status = p.state;
    });
    const unlistenTranscriptWaiting = onSessionTranscriptWaiting((state) => {
      if (state.waiting) transcriptWaiting = state;
      else if (transcriptWaiting?.sessionId === state.sessionId) transcriptWaiting = null;
    });
    const unlistenState = onRecordingState((state) => {
      capture = state;
      if (state?.appAudioStatus === 'capturing' && denied === 'systemAudio') denied = null;
      if (state?.sessionId === sessionId) status = 'recording';
    });
    const unlistenLevels = onSessionLevels((next) => {
      if (next.sessionId === sessionId) level[next.source] = next;
    });
    recordingState().then((state) => { if (state) capture = state; }).catch(() => {});
    // The window may reload while a session runs.
    currentRecording().then(async (recording) => {
      const id = recording ?? sessionStorage.getItem(IN_FLIGHT_KEY);
      if (!id) return;
      const fetch = ++resultFetch;
      sessionId = id;
      if (recording) status = 'recording';
      const session = await getSession(id);
      // Start may have begun a new session while this fetch ran.
      if (sessionId !== id || resultFetch !== fetch) return;
      if (!recording) {
        // It stopped while the window reloaded; its page shows the rest.
        release();
        return;
      }
      if (session && status === null) status = session.status;
      labeled = session?.inputMode === 'micAndSystem';
      if (recording) sessionStorage.setItem(IN_FLIGHT_SPEAKERS_KEY, sessionStorage.getItem(IN_FLIGHT_SPEAKERS_KEY) ?? 'false');
      startedAt = session?.createdAt ?? Date.now();
    });
    return () => {
      window.removeEventListener('tray-start-recording', startFromTray);
      unlisten.then((fn) => fn());
      unlistenTranscriptWaiting.then((fn) => fn());
      unlistenState.then((fn) => fn());
      unlistenLevels.then((fn) => fn());
    };
  });

  async function loadOnboarding() {
    try {
      explainerShown = (await getOnboardingState()).appAudioExplainerShown;
      onboardingReady = true;
      explainerError = null;
    } catch (e) { explainerError = String(e); }
  }

  async function showCallExplainer() {
    if (!firstCall) {
      firstCall = true;
      permissionStatus = 'unknown';
      statusError = helperError = null;
    }
    if (!explainerShown) {
      try {
        await markAppAudioExplainerShown();
        explainerShown = true;
        explainerError = null;
      } catch (e) { explainerError = String(e); return; }
    }
  }

  $effect(() => {
    if (!firstCall || !active) return;
    let current = true;
    const refresh = async () => {
      if (document.visibilityState !== 'visible') return;
      try {
        const status = await systemAudioPermissionStatus();
        if (current) { if (status === 'granted' || permissionStatus !== 'granted') permissionStatus = status; statusError = null; }
      } catch (e) { if (current) statusError = String(e); }
    };
    void refresh();
    const timer = setInterval(refresh, 2000);
    document.addEventListener('visibilitychange', refresh);
    return () => { current = false; clearInterval(timer); document.removeEventListener('visibilitychange', refresh); };
  });

  async function openCallSettings() {
    try { await openPrivacySettings('systemAudio'); explainerError = null; }
    catch (e) { explainerError = String(e); }
  }

  async function notNow() {
    await chooseLocation('inRoom');
  }

  async function start(trayRequest?: number) {
    if (busy || changingSource) return;
    if (!speechReady) {
      onStartFailed();
      const message = "The speech model isn't downloaded yet.";
      error = message;
      if (trayRequest !== undefined) {
        window.dispatchEvent(new Event('tray-start-failed'));
        try { await notifyTrayStartFailure(message); } catch (e) { error = `${message} (notification failed: ${String(e)})`; }
      }
      return;
    }
    busy = true;
    resultFetch++;
    error = denied = null;
    progress = null;
    let attempt: string | null = null;
    try {
      const settings = await getRecordingSettings();
      const chosenSource = sourceReady ? source : await getRecordingSource();
      const app = chosenSource.location === 'onCall' ? chosenSource.targetApp : null;
      if (chosenSource.location === 'onCall' && !app) throw new Error('Choose an app before recording a call.');
      const title = `Session at ${new Date().toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' })}`;
      attempt = crypto.randomUUID();
      sessionStorage.setItem(IN_FLIGHT_START_KEY, attempt);
      sessionStorage.setItem(IN_FLIGHT_SPEAKERS_KEY, String(settings.multiSpeaker));
      const mode = chosenSource.location === 'onCall' ? 'micAndSystem' : 'mic';
      const session = await startRecording(mode, app, title, trayRequest);
      if (sessionStorage.getItem(IN_FLIGHT_START_KEY) === attempt) sessionStorage.removeItem(IN_FLIGHT_START_KEY);
      resultFetch++;
      sessionId = session.id;
      firstCall = false;
      remember(session.id);
      labeled = session.inputMode === 'micAndSystem';
      status = session.status;
      startedAt = Date.now();
      level = {};
      capture = await recordingState().catch(() => null);
    } catch (e) {
      onStartFailed();
      if (attempt && sessionStorage.getItem(IN_FLIGHT_START_KEY) === attempt) {
        sessionStorage.removeItem(IN_FLIGHT_START_KEY);
        sessionStorage.removeItem(IN_FLIGHT_SPEAKERS_KEY);
      }
      const refused = accessDenied(e);
      const reason = e instanceof Error ? e.message : String(e);
      if (refused) {
        accessState.set(refused);
      } else {
        denied = deniedPrivacy(reason);
        error = reason;
      }
      if (trayRequest !== undefined) {
        const message = refused ? 'Scribular cannot start recording because account access is restricted.' : reason;
        window.dispatchEvent(new Event('tray-start-failed'));
        try { await notifyTrayStartFailure(message); }
        catch (noticeError) { error = `${message} (notification failed: ${String(noticeError)})`; }
      }
    } finally {
      busy = false;
    }
  }

  async function stop() {
    try {
      if (sessionStorage.getItem(IN_FLIGHT_SPEAKERS_KEY) === 'true') {
        returnFocus = stopButton ?? (document.activeElement instanceof HTMLElement ? document.activeElement : null);
        askSpeakerCount = true;
        await tick();
        positionSpeakerPopover()?.querySelector('button')?.focus({ preventScroll: true });
        return;
      }
    } catch (e) {
      error = String(e);
      return;
    }
    await stopWithCount(null);
  }

  function positionSpeakerPopover() {
    const popover = stopButton?.parentElement?.querySelector<HTMLDivElement>('.speaker-popover');
    if (!popover) return;
    popover.classList.remove('above-stop');
    if (popover.getBoundingClientRect().bottom > window.innerHeight - 8) {
      popover.classList.add('above-stop');
      popover.scrollIntoView({ block: 'nearest', inline: 'nearest' });
    }
    return popover;
  }

  async function stopWithCount(numSpeakers: number | null) {
    if (busy) return;
    askSpeakerCount = false;
    busy = true;
    stopping = true;
    try {
      const id = await stopRecording(numSpeakers);
      capture = null;
      release();
      onStopped(id);
    } catch (e) {
      error = String(e);
    } finally {
      busy = false;
      stopping = false;
    }
  }

  async function chooseLocation(location: RecordingSource['location']) {
    if (changingSource) return;
    changingSource = true;
    const next = { ...source, location };
    try {
      if (location === 'onCall') {
        if (!explainerShown) {
          source = next;
          void showCallExplainer();
          // Listing apps asks the bundled helper to request native audio access.
          void refreshApps(false, true);
          return;
        }
        const access = await refreshApps();
        if (access === 'systemAudio') {
          source = next;
          void showCallExplainer();
          return;
        }
        if (!next.targetApp) {
          source = next;
          await openPicker();
          return;
        }
      }
      await setRecordingSource(next);
      source = next;
      if (location === 'inRoom') {
        firstCall = pickerOpen = false;
        if (denied === 'systemAudio') denied = null;
      }
      error = null;
    } catch (e) { error = String(e); }
    finally { changingSource = false; }
  }

  function positionPicker() {
    const menu = document.getElementById(pickerId);
    if (!menu || !pickerAnchor) return;
    const anchor = pickerAnchor.getBoundingClientRect();
    const inset = 8;
    const below = window.innerHeight - anchor.bottom - 2 * inset;
    const above = anchor.top - 2 * inset;
    const opensAbove = below < 260 && above > below;
    menu.classList.toggle('above-picker', opensAbove);
    menu.style.maxHeight = `${Math.max(0, opensAbove ? above : below)}px`;
    menu.style.top = opensAbove ? 'auto' : `${anchor.bottom + inset}px`;
    menu.style.bottom = opensAbove ? `${window.innerHeight - anchor.top + inset}px` : 'auto';
    menu.style.left = `${Math.max(inset, Math.min(anchor.left, window.innerWidth - menu.offsetWidth - inset))}px`;
  }

  async function openPicker() {
    if (busy) return;
    pickerOpen = true;
    void refreshApps(true);
    await tick();
    const menu = document.getElementById(pickerId);
    if (!pickerOpen || !menu) return;
    menu.showPopover?.();
    positionPicker();
    menu.focus();
  }

  function closePicker(restoreFocus = true) {
    pickerOpen = false;
    if (restoreFocus) pickerAnchor?.querySelector('button')?.focus();
  }

  $effect(() => {
    if (!pickerOpen) return;
    window.addEventListener('scroll', positionPicker, true);
    window.addEventListener('resize', positionPicker);
    return () => {
      window.removeEventListener('scroll', positionPicker, true);
      window.removeEventListener('resize', positionPicker);
    };
  });

  let appRequest = 0;
  async function refreshApps(reportError = false, promptForPermission = false) {
    const request = ++appRequest;
    try {
      const listed = await listAudioApps(promptForPermission);
      if (request === appRequest) {
        apps = [...new Set(listed.map((app) => app.name))];
        if (promptForPermission && firstCall && active) {
          permissionStatus = 'granted';
          helperError = null;
        }
        if (reportError && pickerOpen) denied = error = null;
      }
      return 'granted';
    } catch (e) {
      const message = e instanceof Error ? e.message : String(e);
      const pane = deniedPrivacy(message);
      if (request === appRequest) {
        if (promptForPermission && firstCall && active) helperError = pane === 'systemAudio' ? null : message;
        if (reportError && pickerOpen) {
          denied = pane;
          error = message;
        }
      }
      return pane;
    }
  }

  function chooseCallApp() {
    firstCall = false;
    void openPicker();
  }

  async function chooseApp(name: string) {
    if (busy) return;
    const next = { location: 'onCall' as const, targetApp: name };
    try { await setRecordingSource(next); source = next; closePicker(); firstCall = false; error = null; }
    catch (e) { error = String(e); }
  }

  async function togglePause() {
    try {
      if (capture?.status === 'paused') await resumeRecording();
      else await pauseRecording();
      capture = await recordingState();
      error = null;
    } catch (e) { error = String(e); }
  }

</script>

{#snippet appTile(name: string)}
  <span class="app-tile" aria-hidden="true">{name.slice(0, 1).toUpperCase() || '…'}</span>
{/snippet}

{#snippet meter(label: string, value: number, warning = false)}
  <span class="level" class:quiet={warning}><LevelMeter {label} {value} /></span>
{/snippet}

{#snippet recordingAlerts()}
  {#if coachInterrupted}
    <Callout role="status" class="coach-notice">
      The note style coach closed because a recording started. You can start it again from Note Styles after your recording.
      <Button variant="link" onclick={onDismissCoachInterruption}>Dismiss</Button>
    </Callout>
  {/if}
  {#if source.location === 'onCall' && (denied === 'systemAudio' || appAudioPermissionRequired)}
    <PermissionNotice pane="systemAudio" />
  {/if}
  {#if error && !denied}<Callout tone="error" role="alert">{error}</Callout>{/if}
  {#if !onboardingReady && explainerError}
    <Callout tone="error" role="alert">{explainerError} <Button onclick={loadOnboarding}>Retry onboarding state</Button></Callout>
  {/if}
{/snippet}

{#snippet idleNotices()}
  <div class="record-notices">
    {#if microphoneBlocked}
      <PermissionNotice pane="microphone" />
    {:else if source.location === 'onCall' && (denied === 'systemAudio' || appAudioPermissionRequired)}
      <PermissionNotice pane="systemAudio" />
    {/if}
    {#if error && !denied}<Callout tone="error" role="alert">{error}</Callout>{/if}
    {#if !onboardingReady && explainerError}
      <Callout tone="error" role="alert">{explainerError} <Button onclick={loadOnboarding}>Retry onboarding state</Button></Callout>
    {/if}
  </div>
{/snippet}

<svelte:window onresize={positionSpeakerPopover} onpointerdown={(event) => {
  if (pickerOpen && event.target instanceof Node && !pickerAnchor?.contains(event.target)) closePicker(false);
  if (hearingDetailsOpen && event.target instanceof Node && !hearingDetailsAnchor?.contains(event.target)) hearingDetailsOpen = false;
}} onkeydown={(event) => {
  if (hearingDetailsOpen && event.key === 'Escape') {
    event.preventDefault();
    event.stopPropagation();
    closeHearingDetails();
  }
}} />

<section class="record-plate" class:is-recording={recording} aria-label="Record">
  <div class="record-toolbar" inert={askSpeakerCount}>
    <Toolbar label="Main window">
      <div class="toolbar-actions">
        {#if styles}
          <div class="style-pill">
            <StylePicker prompts={styles.prompts} selectedId={styles.activeId} disabled={!allows($accessState)} onSelect={chooseStyle} />
          </div>
        {/if}
        {@render toolbarTrailing?.()}
      </div>
    </Toolbar>
    {#if coachInterrupted && !recording}
      <Callout role="status" class="coach-notice">
        The note style coach closed because a recording started. You can start it again from Note Styles after your recording.
        <Button variant="link" onclick={onDismissCoachInterruption}>Dismiss</Button>
      </Callout>
    {/if}
  </div>

  {#if recording}
    <div class="record-stage">
      <div class="record-top" inert={askSpeakerCount}>
        {@render recordingAlerts()}
      </div>
      <div class="record-controls">
      <div class="recording" inert={askSpeakerCount}>
        <p class="clock-caption" title={clockCaption}>{clockCaption}</p>
        <p class="clock">{Math.floor(elapsed / 60)}:{String(elapsed % 60).padStart(2, '0')}</p>
        <div class="levels">
          <span class="meter-label"><Mic size={14} /> <span class="meter-label-text">{labeled ? 'You' : 'In the room'}</span></span>
          {@render meter('Microphone level', level.mic?.level ?? 0)}
          {#if labeled}
            <span class="meter-label" title={recordingApp}>{@render appTile(recordingApp)} <span class="meter-label-text">{recordingApp}</span></span>
            {@render meter('App audio level', level.system?.level ?? 0, inlineAudioWarning)}
          {/if}
        </div>
        <div class="hearing-slot">
          {#if inlineAudioWarning}
            {@const warningTitle = appAudioUnavailable ? 'App audio unavailable' : `Not hearing ${recordingApp} yet`}
            <div class="hearing-warning-anchor" bind:this={hearingDetailsAnchor}>
              <div class="hearing-warning" role="status">
                <span class="hearing-warning-icon" aria-hidden="true">⚠</span>
                <span class="hearing-warning-text" title={`${warningTitle} · Mic recording`}>
                  <strong>{warningTitle}</strong>
                  <span class="hearing-warning-sep" aria-hidden="true">·</span>
                  Mic recording
                </span>
                <button type="button" class="hearing-details-btn" aria-expanded={hearingDetailsOpen} aria-controls={hearingDetailsOpen ? hearingDetailsId : undefined} onclick={() => (hearingDetailsOpen = !hearingDetailsOpen)}>
                  Details <Info size={11} />
                </button>
              </div>
              <Popover open={hearingDetailsOpen} id={hearingDetailsId} class="hearing-details-popover" aria-label="App audio details">
                {#if appAudioUnavailable}
                  <p><strong>App audio is unavailable.</strong> Your microphone is still recording.</p>
                {:else}
                  <p><strong>Not hearing {recordingApp} yet.</strong> Your microphone is recording. If your client is talking and this bar stays empty, check that your call is connected in {recordingApp}.</p>
                {/if}
              </Popover>
            </div>
          {:else if !labeled || level.system?.hearing === 'hearing'}
            <p class="hearing" title={hearingText}><span class="status-dot open" aria-hidden="true"></span><span class="hearing-text">{hearingText}</span></p>
          {/if}
        </div>
      </div>

      <div class="record-actions">
        <div class="action" inert={askSpeakerCount}>
          <IconButton class="pause-button" aria-label={pauseLabel} onclick={togglePause} disabled={busy}>
            <span class={pauseLabel === 'Pause' ? 'pause-mark' : 'resume-mark'} aria-hidden="true"></span>
          </IconButton>
          <span aria-hidden="true">{pauseLabel}</span>
        </div>
        <div class="action stop-anchor">
          <button class="disc stop-button" bind:this={stopButton} aria-label="Stop" onclick={stop} disabled={busy || askSpeakerCount}>
            <span class="stop-mark" aria-hidden="true"></span>
          </button>
          <span role={stopping ? 'status' : undefined} aria-hidden={!stopping} inert={askSpeakerCount}>{stopping ? 'Stopping…' : 'Stop'}</span>
          <Popover open={askSpeakerCount} class="speaker-popover" role="dialog" aria-modal="true" aria-labelledby={speakerTitleId} tabindex={-1} onkeydown={confineDialogFocus}>
            <h3 id={speakerTitleId}>How many people spoke?</h3>
            <p>You can fix names afterwards.</p>
            <Button variant="primary" onclick={() => stopWithCount(2)}>2 people</Button>
            <Button onclick={() => stopWithCount(3)}>3 people</Button>
            <Button onclick={() => stopWithCount(null)}>4 or more</Button>
            <Button variant="link" onclick={() => (askSpeakerCount = false)}>Keep Recording</Button>
          </Popover>
        </div>
      </div>
      </div>
      <div class="record-notices" inert={askSpeakerCount}>
        {#if sessionId}
          <LiveTranscript {sessionId} {labeled} activeElapsedMs={elapsedMs} waiting={transcriptWaiting?.sessionId === sessionId && transcriptWaiting.waiting} />
        {/if}
      </div>
    </div>
  {:else}
    <LicenseGate access={$accessState} onEnter={onEnterLicense} />
    <div class="idle">
      <div class="record-ring" class:verifying={speech?.state === 'verifying' && !modelFailure}>
        {#if !speechReady && !modelFailure}
          <div class="progress-ring" aria-hidden="true"><Ring label="Speech model progress" value={speech?.state === 'verifying' ? 28 : speechPercent} /></div>
        {/if}
        <button class="disc start-button" aria-label="Start recording" title="Click to record, or press ⌘R" aria-describedby={speechReady ? undefined : modelStatusId} onclick={() => void start()} disabled={busy || changingSource || !sourceReady || microphoneBlocked || (source.location === 'onCall' && !source.targetApp) || !speechReady || !allows($accessState)}>
          <RecordDot size={90} />
          <span class="sr-only" aria-hidden="true">Start recording</span>
        </button>
      </div>
      {#if speechReady}
        <p class="caption">Click to record</p>
      {:else}
        <p id={modelStatusId} class="sr-only" role={modelFailure ? undefined : 'status'}>{modelStatus}</p>
        {#if modelFailure}
          <Callout tone="error" role="alert">
            {modelStatus}
            <Button onclick={onRetryModels} disabled={preparingModels}>Retry speech model download</Button>
          </Callout>
        {:else}
          <strong>{speech?.state === 'verifying' ? 'Verifying…' : `Getting ready… ${speechPercent}%`}</strong>
          <p class="caption getting-ready">Scribular is downloading its speech model. This only happens once, and you can look around while it finishes.</p>
        {/if}
      {/if}

      <div class="source-control">
        <SegmentedControl label="Recording source" options={locations} disabled={!sourceReady || !onboardingReady || busy || changingSource}
          bind:value={() => source.location, (value) => void chooseLocation(value === 'onCall' ? 'onCall' : 'inRoom')} />
        <span class="source-icon room-icon" aria-hidden="true"><Mic size={14} /></span>
      </div>

      {#if source.location === 'inRoom' && !microphoneBlocked && micNameReady}
        <p class="caption mic-name" title={micName ?? 'No microphone found'}>
          <span class="mic-name-icon" aria-hidden="true"><Mic size={12} /></span>
          <span class="mic-name-text">{micName ?? 'No microphone found'}</span>
        </p>
      {/if}

      {#if source.location === 'onCall'}
        <div class="call-source">
          <div class="picker-anchor" bind:this={pickerAnchor}>
            <Button class="app-picker" aria-label={`App: ${selectedApp ?? 'Choose an app…'}`} aria-haspopup="dialog" aria-expanded={pickerOpen} aria-controls={pickerOpen ? pickerId : undefined} onclick={() => pickerOpen ? closePicker() : openPicker()} disabled={busy}>
              {@render appTile(selectedApp ?? '')}
              {selectedApp ?? 'Choose an app…'}
              <ChevronDown size={14} />
            </Button>
            <Popover open={pickerOpen} id={pickerId} class="picker-popover theme-dialog" popover="manual" role="dialog" aria-label="Choose a call app" tabindex={-1}
              onkeydown={(event) => { if (event.key === 'Escape') { event.preventDefault(); event.stopPropagation(); closePicker(); } }}>
              <div class="app-options">
                {#each appSections as { title, names } (title)}
                  <div class="app-section" role="group" aria-label={title}>
                    <p>{title}</p>
                    {#each names as name (name)}
                      <Button class={["app-option", name === selectedApp && "selected"]} aria-label={name} disabled={busy} onclick={() => chooseApp(name)}>
                        {@render appTile(name)}
                        <span>{name}</span>
                        {#if name === selectedApp}<span class="app-check" aria-hidden="true">✓</span>{/if}
                      </Button>
                    {/each}
                  </div>
                {/each}
              </div>
              <div class="picker-footer">
                <Button variant="link" disabled={busy} onclick={() => refreshApps(true)}>Refresh</Button>
                <Button variant="link" disabled={busy} onclick={() => closePicker()}>Close</Button>
              </div>
            </Popover>
          </div>
          {#if selectedApp}
            <span class="app-status caption">
              <span class="status-dot" class:open={selectedAppOpen} aria-hidden="true"></span>
              {selectedAppOpen ? `${selectedApp} is open` : `${selectedApp} isn't open`}
            </span>
          {/if}
        </div>
        {#if selectedApp && !selectedAppOpen}
          <Callout tone="warning" class="closed-app">
            <span class="closed-app-icon"><Info size={15} /></span>
            <span class="closed-app-text">You can start now. Scribular records your microphone straight away and starts hearing {selectedApp} as soon as your call has sound.</span>
            {#if openableApp}
              <Button class="open-app" disabled={openingApp} onclick={() => void openSelectedApp()}>Open {openableApp}</Button>
            {/if}
            {#if openAppError?.app === selectedApp}
              <span class="open-app-error" role="alert">{openAppError.message}</span>
            {/if}
          </Callout>
        {/if}
        {#if /Chrome|Safari|Firefox|Edge|Brave/i.test(selectedApp ?? '')}
          <p class="caption">Audio from all browser tabs will be recorded.</p>
        {/if}
      {/if}
      {#if styleName}<p class="caption style-note">Your note will be written in <strong>{styleName}</strong>.</p>{/if}
    </div>
    {@render idleNotices()}
  {/if}
</section>

{#if firstCall}
  <Sheet class="app-audio-sheet" label="App audio access" open={firstCall} onCancel={() => void notNow()}>
    <Card>
      <div class="settings-preview" aria-hidden="true" inert>
        <strong>System Settings › Privacy &amp; Security › Screen &amp; System Audio Recording</strong>
        <div class="settings-row"><img src={scribularIcon} alt="" width="18" height="18" /> Scribular <Switch checked={callPermissionStatus === 'granted'} disabled /></div>
        {#if selectedApp}<div class="settings-row">{@render appTile(selectedApp)} {selectedApp} <Switch disabled /></div>{/if}
      </div>
    </Card>
    <h3>Let Scribular hear app audio</h3>
    <p>To record the other side of a call, turn on Scribular in System Settings. Scribular only listens while you are recording.</p>
    <p class="permission-status">
      {#if callPermissionStatus === 'granted'}
        <span class="permission-tick" aria-hidden="true">✓</span>
        <span role="status">App audio access: Granted</span>
      {:else if !helperError}
        <span aria-hidden="true"><Spinner label="Waiting for you to turn it on…" /></span>
        <span role="status">Waiting for you to turn it on… <span class="sr-only">Permission unconfirmed — check System Settings or try recording.</span></span>
      {/if}
    </p>
    {#if explainerError || helperError || statusError}
      <Callout tone="error" role="alert">
        {explainerError ?? helperError ?? statusError}
        <Button onclick={explainerError ? (explainerShown ? openCallSettings : showCallExplainer) : helperError ? () => refreshApps(false, true) : () => systemAudioPermissionStatus().then((status) => { permissionStatus = status; statusError = null; }).catch((e) => { statusError = String(e); })}>Retry</Button>
      </Callout>
    {/if}
    <div class="sheet-actions">
      <Button onclick={notNow}>Not Now</Button>
      {#if callPermissionStatus === 'granted'}
        <Button variant="primary" aria-label="Choose an app to try recording" disabled={!explainerShown} onclick={chooseCallApp}>Choose an app</Button>
      {:else}
        <Button variant="primary" disabled={!explainerShown} onclick={openCallSettings}>Open System Settings</Button>
      {/if}
    </div>
  </Sheet>
{/if}

<style>
  .record-plate {
    position: relative;
    container-type: inline-size;
    display: flex;
    flex-direction: column;
    min-height: 100%;
    color: var(--theme-text);
    background: color-mix(in srgb, var(--theme-surface) 94%, transparent);
    backdrop-filter: blur(16px);
  }
  :global(.theme-window[data-background='stars']) .record-plate {
    background: transparent;
    backdrop-filter: none;
  }
  .record-plate.is-recording { height: 100%; overflow: hidden; }
  .record-toolbar { flex: none; }
  h3, p { margin: 0; }
  h3 { font-size: var(--font-size-headline); }
  .idle, .record-controls { text-align: center; overflow-wrap: anywhere; }
  .idle {
    margin-block: auto;
    display: grid;
    justify-items: center;
    gap: 10px;
    padding: 24px 16px;
  }
  .record-stage {
    flex: 1 1 0;
    min-height: 0;
    display: grid;
    grid-template-rows: minmax(0, 1fr) auto minmax(0, 1fr);
  }
  .record-top {
    grid-row: 1;
    min-height: 0;
    max-height: 100%;
    align-self: start;
    overflow-y: auto;
    display: grid;
    gap: 6px;
    padding: 8px 18px 0;
    box-sizing: border-box;
  }
  .record-top:empty { padding: 0; }
  .record-top :global(.coach-notice) { margin: 0; }
  .record-controls {
    grid-row: 2;
    position: relative;
    z-index: 2;
    align-self: center;
    margin-block: 0;
  }
  .caption { font-size: 12px; }
  .caption, .clock-caption, .action > span, .stop-anchor p {
    color: var(--theme-secondary-text);
  }
  .clock-caption, .action > span, .stop-anchor p { font-size: var(--font-size-caption); }
  .getting-ready { max-width: 28ch; line-height: 1.4; }
  .style-note { margin-block-start: 12px; }
  .style-note strong { color: var(--theme-text); }

  .record-ring { display: grid; place-items: center; }
  .record-ring > * { grid-area: 1 / 1; }
  .disc {
    display: grid;
    place-items: center;
    box-sizing: border-box;
    border: 1px solid var(--theme-separator);
    border-radius: 50%;
    padding: 0;
    background: var(--theme-record-disc);
    color: var(--theme-record);
    box-shadow: var(--shadow-record-disc);
  }
  .disc:not(:disabled) { cursor: pointer; }
  .disc:not(:disabled):active { transform: scale(.96); }
  .start-button { width: 88px; height: 88px; border-width: 0.5px; place-content: center; }
  .start-button:disabled { color: var(--theme-separator); }
  .progress-ring { pointer-events: none; }
  .progress-ring :global(svg) { display: block; width: 128px; height: 128px; stroke-width: .65; }
  .progress-ring :global(circle) { stroke-linecap: round; }
  .verifying .progress-ring { animation: ring-turn 1.1s linear infinite; }
  @keyframes ring-turn { to { rotate: 360deg; } }
  @media (prefers-reduced-motion: reduce) { .verifying .progress-ring { animation: none; } }
  .sr-only { position: absolute; width: 1px; height: 1px; padding: 0; overflow: hidden; clip-path: inset(50%); white-space: nowrap; }

  .source-control { position: relative; margin-block-start: 3px; }
  .source-control :global(label) { cursor: pointer; }
  .source-control :global(input[type='radio']) { inset: 0; width: 100%; height: 100%; margin: 0; cursor: inherit; }
  .source-control :global(label > span) { padding: 4px 10px 4px 28px; white-space: nowrap; }
  @container (max-width: 320px) {
    .source-control :global(label > span) { padding-inline-end: 7px; }
  }
  .source-icon { position: absolute; top: 50%; translate: 0 -50%; pointer-events: none; }
  .room-icon { left: 10px; display: grid; }
  .source-control :global(label:nth-of-type(2) > span)::before,
  .source-control :global(label:nth-of-type(2) > span)::after {
    content: ''; position: absolute; top: 50%; translate: 0 -50%; pointer-events: none;
    height: 7px; border: 1px solid currentColor; border-radius: 2px;
  }
  .source-control :global(label:nth-of-type(2) > span)::before { left: 7px; width: 9px; }
  .source-control :global(label:nth-of-type(2) > span)::after { left: 17px; width: 4px; height: 5px; }
  .call-source { display: flex; flex-wrap: wrap; align-items: center; justify-content: center; gap: 8px; }
  .picker-anchor { position: relative; }
  .picker-anchor :global(.app-picker), .app-status, .meter-label {
    display: flex; align-items: center; gap: 6px;
  }
  .picker-anchor :global(.app-picker) { border-color: var(--theme-separator); }
  .app-tile {
    display: inline-grid; place-items: center; inline-size: 18px; block-size: 18px; flex: none;
    border-radius: 4px; background: var(--theme-accent); color: var(--theme-on-accent); font-weight: 600; font-size: var(--font-size-caption);
  }
  .status-dot { display: inline-block; width: 7px; height: 7px; flex: none; border-radius: 50%; background: var(--theme-secondary-text); }
  .status-dot.open { background: var(--theme-switch-on); }
  .picker-anchor :global(.picker-popover) {
    position: fixed;
    inset: auto;
    box-sizing: border-box;
    width: min(256px, 85vw);
    margin: 0;
    overflow: visible;
    text-align: start;
  }
  .picker-anchor :global(.picker-popover:popover-open) { display: flex; flex-direction: column; }
  .picker-anchor :global(.picker-popover.above-picker)::before { top: auto; bottom: -5px; rotate: 225deg; }
  .app-options { min-height: 0; max-height: 255px; overflow-y: auto; overscroll-behavior: contain; }
  .app-options::-webkit-scrollbar { width: 8px; }
  .app-options::-webkit-scrollbar-thumb { border: 2px solid var(--theme-surface); border-radius: 6px; background: var(--theme-secondary-text); }
  .app-section { padding: 3px; }
  .app-section + .app-section { border-block-start: 1px solid var(--theme-separator); }
  .app-section p { padding: 4px 6px; color: var(--theme-secondary-text); font-size: var(--font-size-caption); }
  .app-section :global(.app-option) {
    display: flex; align-items: center; gap: 6px; width: 100%; padding-inline: 6px;
    border-radius: var(--radius-control); background: transparent; text-align: start;
  }
  .app-section :global(.app-option.selected), .app-section :global(.app-option:hover),
  .app-section :global(.app-option:focus-visible) { background: var(--theme-selected-bg); }
  .app-check { margin-inline-start: auto; }
  .picker-footer { display: flex; justify-content: space-between; border-block-start: 1px solid var(--theme-separator); }
  /* Design rec 05: `.hintline.warn` — thin orange hairline on all sides, info icon, small pill action. */
  .idle :global(.closed-app) {
    display: flex; flex-wrap: wrap; align-items: flex-start; gap: 4px 8px;
    box-sizing: border-box; max-width: min(420px, 100%); margin-top: 4px; padding: 7px 10px 7px 12px;
    border: 0; border-radius: 10px; text-align: start; font-size: 12px; line-height: 1.35;
    background: color-mix(in srgb, var(--theme-warning) 10%, var(--theme-surface));
    box-shadow: inset 0 0 0 .5px color-mix(in srgb, var(--theme-warning) 45%, transparent);
  }
  .closed-app-icon { display: inline-flex; flex: none; padding-top: 1px; }
  .closed-app-text { flex: 1 1 24ch; min-width: 0; }
  .idle :global(.closed-app .open-app) {
    flex: none; min-height: 22px; padding: 0 10px; font-size: 11px; font-weight: 500; border-radius: 11px;
    background: color-mix(in srgb, var(--theme-text) 7%, transparent);
  }
  .open-app-error { flex-basis: 100%; padding-inline-start: 23px; color: var(--theme-danger); }
  .mic-name {
    display: inline-flex; align-items: center; gap: 5px; max-width: min(320px, 100%); margin: 0;
  }
  .mic-name-icon { display: inline-flex; flex: none; }
  .mic-name-text { overflow: hidden; white-space: nowrap; text-overflow: ellipsis; }
  @container (max-width: 520px) {
    .picker-anchor :global(.picker-popover)::before { inset-inline-start: calc(50% - 4px); }
  }

  .recording {
    display: grid;
    grid-template-columns: minmax(0, 1fr);
    justify-items: center;
    gap: 8px;
    padding-inline: 16px;
  }
  .clock {
    font-size: 46px;
    letter-spacing: 0.5px;
    line-height: 1;
    font-variant-numeric: tabular-nums;
    font-weight: 300;
    color: var(--theme-heading);
  }
  .clock-caption { height: 18px; line-height: 18px; max-width: 100%; }
  .clock-caption, .meter-label-text, .hearing-text { overflow: hidden; white-space: nowrap; text-overflow: ellipsis; }
  .levels { display: grid; align-items: center; grid-template-columns: minmax(0, auto) minmax(80px, 220px); gap: 6px 10px; max-width: 100%; }
  .meter-label { height: 18px; line-height: 18px; min-width: 0; max-width: min(180px, 45cqi); font-size: 12px; }
  .meter-label .app-tile { inline-size: 14px; block-size: 14px; border-radius: 3px; }
  .level { display: block; min-width: 80px; }
  .level :global(meter) {
    display: block;
    height: 8px;
    mask-image: repeating-linear-gradient(to right, currentColor 0 calc(5% - 2px), transparent calc(5% - 2px) 5%);
  }
  .level :global(meter::-webkit-meter-bar) { border: 0; background: var(--theme-separator); }
  .level :global(meter::-webkit-meter-optimum-value) { border-radius: 0; }
  .quiet :global(meter::-webkit-meter-optimum-value) { background: var(--theme-separator); }
  .hearing-slot {
    height: 28px;
    min-height: 28px;
    max-height: 28px;
    width: 100%;
    max-width: 100%;
    display: flex;
    align-items: center;
    justify-content: center;
  }
  .hearing { display: inline-flex; align-items: center; gap: 6px; max-width: 100%; min-width: 0; font-size: 12px; line-height: 20px; }
  .hearing-warning-anchor {
    position: relative;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    max-width: 100%;
    min-width: 0;
  }
  .hearing-warning {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    box-sizing: border-box;
    height: 26px;
    max-width: 100%;
    min-width: 0;
    padding: 0 5px 0 10px;
    border-radius: 999px;
    border: 1px solid color-mix(in srgb, var(--theme-warning) 36%, transparent);
    background: color-mix(in srgb, var(--theme-warning) 14%, var(--theme-surface));
    color: color-mix(in srgb, var(--theme-warning) 55%, var(--theme-text));
    font-size: 11.5px;
    line-height: 1;
    white-space: nowrap;
  }
  .hearing-warning-icon { flex: none; color: var(--theme-warning); }
  .hearing-warning-text {
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .hearing-warning-text strong {
    color: color-mix(in srgb, var(--theme-warning) 75%, var(--theme-text));
    font-weight: 600;
  }
  .hearing-warning-sep { opacity: 0.5; margin-inline: 2px; }
  .hearing-details-btn {
    flex: none;
    display: inline-flex;
    align-items: center;
    gap: 3px;
    height: 18px;
    padding: 0 7px;
    border: 0;
    border-radius: 999px;
    background: color-mix(in srgb, var(--theme-warning) 20%, transparent);
    color: color-mix(in srgb, var(--theme-warning) 75%, var(--theme-text));
    font-size: 10.5px;
    font-weight: 600;
    line-height: 1;
    white-space: nowrap;
    cursor: pointer;
  }
  .hearing-details-btn:hover { background: color-mix(in srgb, var(--theme-warning) 30%, transparent); }
  .hearing-warning-anchor :global(.hearing-details-popover) {
    inset-block-start: calc(100% + 6px);
    inset-inline-start: 50%;
    translate: -50% 0;
    z-index: 4;
    width: min(340px, calc(100cqi - 32px));
    padding: 10px 12px;
    border-color: color-mix(in srgb, var(--theme-warning) 40%, var(--theme-separator));
    background: color-mix(in srgb, var(--theme-surface) 96%, var(--theme-card));
    color: var(--theme-text);
    text-align: start;
    font-size: 12px;
    line-height: 1.45;
  }
  .hearing-warning-anchor :global(.hearing-details-popover)::before {
    inset-inline-start: calc(50% - 4px);
    border-top-color: color-mix(in srgb, var(--theme-warning) 40%, var(--theme-separator));
    border-left-color: color-mix(in srgb, var(--theme-warning) 40%, var(--theme-separator));
  }
  .record-actions { display: flex; justify-content: center; align-items: end; gap: 20px; padding: 10px 16px 2px; }
  .action { display: grid; justify-items: center; gap: 5px; min-width: 56px; }
  .action > span { height: 16px; line-height: 16px; white-space: nowrap; }
  .action :global(.pause-button) { width: 44px; height: 44px; }
  .pause-mark { width: 12px; height: 15px; border-inline: 4px solid currentColor; box-sizing: border-box; }
  .resume-mark { width: 0; height: 0; border-block: 10px solid transparent; border-inline-start: 16px solid currentColor; }
  .stop-anchor { position: relative; }
  .stop-button { width: 70px; height: 70px; border-width: 0.5px; }
  .stop-mark { width: 26px; height: 26px; border-radius: var(--radius-control); background: var(--theme-record); }
  .stop-anchor :global(.speaker-popover) {
    z-index: 3; inset-inline-start: 50%; translate: -50% 0; display: grid; gap: 4px;
    padding: 10px 12px; width: min(210px, 72cqi); background: var(--theme-surface); color: var(--theme-text);
  }
  .stop-anchor :global(.speaker-popover)::before { inset-inline-start: calc(50% - 4px); }
  .stop-anchor :global(.speaker-popover.above-stop) {
    inset-block-start: auto; inset-block-end: calc(100% + 8px);
  }
  .stop-anchor :global(.speaker-popover.above-stop)::before { top: auto; bottom: -5px; rotate: 225deg; }
  .stop-anchor p { margin-block-end: 4px; }
  .record-notices { display: grid; gap: 8px; margin: 0 12px 12px; }
  .record-plate.is-recording .record-notices {
    grid-row: 3;
    position: relative;
    z-index: 1;
    min-height: 0;
    height: 100%;
    margin: 0;
    padding: 4px 18px 10px;
    box-sizing: border-box;
    overflow: hidden;
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: flex-end;
  }
  @media (max-height: 320px) {
    .record-plate.is-recording { height: auto; min-height: 100%; overflow: visible; }
    .record-stage { flex: 0 0 auto; display: flex; flex-direction: column; }
    .record-plate.is-recording .record-notices { height: auto; overflow: visible; }
  }
  .record-toolbar :global(.coach-notice) { margin: 8px 12px 0; }

  :global(dialog.app-audio-sheet) {
    width: 430px;
    padding: 20px 24px 18px;
    border-radius: 22px;
    background: var(--theme-surface);
    color: var(--theme-text);
  }
  .settings-preview { display: grid; padding: 2px; font-size: var(--font-size-caption); }
  .settings-preview strong { padding-block-end: 7px; color: var(--theme-secondary-text); font-weight: 600; }
  .settings-row { display: flex; align-items: center; gap: 8px; padding: 7px 10px; font-size: 12.5px; background: var(--theme-surface); }
  .settings-row:first-of-type { border-start-start-radius: 8px; border-start-end-radius: 8px; }
  .settings-row:last-child { border-end-start-radius: 8px; border-end-end-radius: 8px; }
  .settings-row + .settings-row { border-block-start: 0.5px solid var(--theme-separator); }
  .settings-row :global(input) { margin-inline-start: auto; }
  .settings-preview :global(input:disabled) { opacity: 1; }
  :global(dialog.app-audio-sheet) h3 { margin-block: 14px 3px; font-size: 18px; font-weight: 700; }
  :global(dialog.app-audio-sheet) > p { font-size: 12.5px; line-height: 1.4; }
  .permission-status { display: flex; align-items: center; gap: 6px; margin-block: 10px; color: var(--theme-secondary-text); }
  .permission-status > :first-child { display: inline-flex; }
  .permission-tick { color: var(--theme-switch-on); }
  .sheet-actions { display: flex; flex-wrap: wrap; justify-content: end; gap: 6px; }
</style>
