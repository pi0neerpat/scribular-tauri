// Typed wrappers over Tauri IPC. Components call these, never `invoke` or
// `listen` directly. A Rust test (src-tauri/src/lib.rs) checks that every
// registered command and emitted event has a wrapper here.
import { invoke } from '@tauri-apps/api/core';
import { listen, type UnlistenFn } from '@tauri-apps/api/event';
import { getCurrentWebview } from '@tauri-apps/api/webview';
import { getCurrentWindow } from '@tauri-apps/api/window';
import type { AccessState } from './types/AccessState';
import type { ActivationResult } from './types/ActivationResult';
import type { AppSettings } from './types/AppSettings';
import type { ShortcutSettings } from './types/ShortcutSettings';
import type { ShortcutRegistrationState } from './types/ShortcutRegistrationState';
import type { Appearance } from './types/Appearance';
import type { AppVersion } from './types/AppVersion';
import type { AudioApp } from './types/AudioApp';
import type { CoachAvailability } from './types/CoachAvailability';
import type { CoachCancelled } from './types/CoachCancelled';
import type { CoachDraft } from './types/CoachDraft';
import type { CoachProgress } from './types/CoachProgress';
import type { CoachReply } from './types/CoachReply';
import type { CoachResult } from './types/CoachResult';
import type { CoachSample } from './types/CoachSample';
import type { SessionCoachChat } from './types/SessionCoachChat';
import type { SessionCoachProgress } from './types/SessionCoachProgress';
import type { SessionCoachResult } from './types/SessionCoachResult';
import type { SessionCoachStage } from './types/SessionCoachStage';
import type { SessionCoachStopped } from './types/SessionCoachStopped';
import type { SessionCoachStylePreview } from './types/SessionCoachStylePreview';
import type { ClearSessionsResult } from './types/ClearSessionsResult';
import type { Heartbeat } from './types/Heartbeat';
import type { InputMode } from './types/InputMode';
import type { LockReason } from './types/LockReason';
import type { ModelProgress } from './types/ModelProgress';
import type { OnboardingState } from './types/OnboardingState';
import type { SystemAudioPermissionStatus } from './types/SystemAudioPermissionStatus';
import type { ModelSpec } from './types/ModelSpec';
import type { Privacy } from './types/Privacy';
import type { Prompt } from './types/Prompt';
import type { PromptList } from './types/PromptList';
import type { RecordingSettings } from './types/RecordingSettings';
import type { RecordingSource } from './types/RecordingSource';
import type { RecordingState } from './types/RecordingState';
import type { SessionLevel } from './types/SessionLevel';
import type { Session } from './types/Session';
import type { SessionListItem } from './types/SessionListItem';
import type { SessionPatch } from './types/SessionPatch';
import type { SessionProgress } from './types/SessionProgress';
import type { SessionSegments } from './types/SessionSegments';
import type { TranscriptWaiting } from './types/TranscriptWaiting';
import type { SummaryDelta } from './types/SummaryDelta';
import type { SummaryAvailability } from './types/SummaryAvailability';
import type { SummaryModel } from './types/SummaryModel';
import type { TranscriptSegment } from './types/TranscriptSegment';
import type { UpdateState } from './types/UpdateState';

type SpeakerMap = Record<string, string>;

export function appVersion(): Promise<AppVersion> {
  return invoke<AppVersion>('app_version');
}

export function getOnboardingState(): Promise<OnboardingState> {
  return invoke<OnboardingState>('get_onboarding_state');
}

export function completeOnboarding(): Promise<void> {
  return invoke<void>('complete_onboarding');
}

export function markAppAudioExplainerShown(): Promise<void> {
  return invoke<void>('mark_app_audio_explainer_shown');
}

export function systemAudioPermissionStatus(): Promise<SystemAudioPermissionStatus> {
  return invoke<SystemAudioPermissionStatus>('system_audio_permission_status');
}

export function microphonePermissionBlocked(): Promise<boolean> {
  return invoke<boolean>('microphone_permission_blocked');
}

/** The name of macOS's default microphone, or null when none is connected. */
export function getDefaultMicrophoneName(): Promise<string | null> {
  return invoke<string | null>('get_default_microphone_name');
}

/** Launches or focuses one of the known call apps (Zoom, Teams, ...). */
export function openCallApp(appName: string): Promise<void> {
  return invoke<void>('open_call_app', { appName });
}

export const getFirstNoteTipSession = () => invoke<string | null>('get_first_note_tip_session');
export const dismissFirstNoteTip = () => invoke<void>('dismiss_first_note_tip');

export function restoreSampleSessions(): Promise<string> {
  return invoke<string>('restore_sample_sessions');
}

export function getDiagnostics(): Promise<string> { return invoke<string>('get_diagnostics'); }
export function viewLogs(): Promise<void> { return invoke<void>('view_logs'); }
export function getTelemetrySetting(): Promise<'on' | 'off' | 'undecided'> { return invoke<'on' | 'off' | 'undecided'>('get_telemetry_setting'); }
export function setTelemetrySetting(enabled: boolean): Promise<void> { return invoke<void>('set_telemetry_setting', { enabled }); }
export function reportFrontendError(kind: string, frames: string[]): Promise<void> { return invoke<void>('report_frontend_error', { kind, frames }); }
export function reportTestError(): Promise<void> { return invoke<void>('report_test_error'); }
export function triggerTestPanic(): Promise<void> { return invoke<void>('trigger_test_panic'); }

export function checkForUpdates(): Promise<void> { return invoke<void>('check_for_updates'); }
export function getUpdateState(): Promise<UpdateState> { return invoke<UpdateState>('get_update_state'); }
export function installUpdate(): Promise<void> { return invoke<void>('install_update'); }
export function showUpdateReadyAlert(version: string): Promise<boolean | null> {
  return invoke<boolean | null>('show_update_ready_alert', { version });
}
export function onUpdateState(handler: (state: UpdateState) => void): Promise<UnlistenFn> {
  return listen<UpdateState>('update://state', (event) => handler(event.payload));
}

export function onHeartbeat(handler: (beat: Heartbeat) => void): Promise<UnlistenFn> {
  return listen<Heartbeat>('app://heartbeat', (event) => handler(event.payload));
}

export function openSettings(pane = 'General'): Promise<void> { return invoke('open_settings', { pane }); }

export type ZoomAction = 'in' | 'out' | 'reset';
export const adjustZoom = (action: ZoomAction) => invoke<number>('adjust_zoom', { action });
export function setMainWindowVisible(visible: boolean): Promise<void> { return invoke('set_main_window_visible', { visible }); }
export function setShellMenuState(state: { selected: boolean; hasNote: boolean; recording: boolean; recoverable: boolean; locked: boolean }): Promise<void> {
  return invoke('set_shell_menu_state', state);
}
export function onShellMenu(handler: (id: string) => void): Promise<UnlistenFn> {
  return listen<string>('shell://menu', (event) => handler(event.payload));
}
export function onSettingsPane(handler: (pane: string) => void): Promise<UnlistenFn> {
  return listen<string>('shell://settings-pane', (event) => handler(event.payload));
}
export function onAppSettingsChanged(handler: (settings: AppSettings) => void): Promise<UnlistenFn> {
  return listen<AppSettings>('app-settings://changed', (event) => handler(event.payload));
}
export function onAppearanceChanged(handler: (appearance: Appearance) => void): Promise<UnlistenFn> {
  return listen<Appearance>('appearance://changed', (event) => handler(event.payload));
}

export function listSessions(): Promise<SessionListItem[]> {
  return invoke<SessionListItem[]>('list_sessions');
}

export function countSessions(): Promise<number> {
  return invoke<number>('count_sessions');
}

export function searchSessions(query: string): Promise<SessionListItem[]> {
  return invoke<SessionListItem[]>('search_sessions', { query });
}

export function getSession(id: string): Promise<Session | null> {
  return invoke<Session | null>('get_session', { id });
}

/** Timed transcript lines from both sources, in time order (R15 playback). */
export function getSessionSegments(id: string): Promise<TranscriptSegment[]> {
  return invoke<TranscriptSegment[]>('get_session_segments', { id });
}

export function updateSession(id: string, patch: SessionPatch): Promise<Session> {
  return invoke<Session>('update_session', { id, patch });
}

/**
 * A session's kept audio as WAV bytes. Rejects with a `PlaybackError`
 * (`'notFound' | 'expired' | 'tooLarge' | 'failed'`).
 */
export async function requestSessionAudio(id: string): Promise<Uint8Array<ArrayBuffer>> {
  // The macOS webview can deliver a raw IPC Response as a plain number[] (seen in the
  // release app); `new Blob([number[]])` would turn it into text, so normalise to bytes.
  return new Uint8Array(await invoke<ArrayBuffer | number[]>('request_session_audio', { id }));
}

/** Why the store couldn't be opened, or null when it did. Ask this first. */
export function lockedState(): Promise<LockReason | null> {
  return invoke<LockReason | null>('locked_state');
}

/** Sets the unreadable database aside and restarts with an empty one. */
export function startFresh(confirmation: string): Promise<void> {
  return invoke<void>('start_fresh', { confirmation });
}

export function quitApp(): Promise<void> {
  return invoke<void>('quit_app');
}
export function confirmQuit(restartForUpdate: boolean): Promise<void> {
  return invoke<void>('confirm_quit', { restartForUpdate });
}
export function showQuitAlert(): Promise<boolean> {
  return invoke<boolean>('show_quit_alert');
}
export function notifyTrayStartFailure(message: string): Promise<void> { return invoke<void>('notify_tray_start_failure', { message }); }
export function cancelTrayStart(request: number): Promise<void> {
  return invoke('cancel_tray_start', { request });
}
export function onTrayStartRecording(handler: (request: number) => void): Promise<UnlistenFn> {
  return listen<number>('tray-start-recording', (event) => handler(event.payload));
}
export function onQuitRequested(handler: (restartForUpdate: boolean) => void): Promise<UnlistenFn> {
  return listen<boolean>('quit-requested', (event) => handler(event.payload));
}
export function onWindowCloseRequested(handler: () => void): Promise<UnlistenFn> {
  return listen('window-close-requested', () => handler());
}
export function onTrayStopFailed(handler: (message: string) => void): Promise<UnlistenFn> {
  return listen<string>('tray-stop-failed', (event) => handler(event.payload));
}

/** True once, after the prototype database was encrypted. */
export function takeEncryptionNotice(): Promise<boolean> {
  return invoke<boolean>('take_encryption_notice');
}

/** Resolves to whether the session existed. */
export function deleteSession(id: string): Promise<boolean> {
  return invoke<boolean>('delete_session', { id });
}

export function clearAllSessions(): Promise<ClearSessionsResult | null> {
  return invoke<ClearSessionsResult | null>('clear_all_sessions');
}

export function undoSummary(id: string): Promise<Session> {
  return invoke<Session>('undo_summary', { id });
}
export function redoSummary(id: string): Promise<Session> { return invoke<Session>('redo_summary', { id }); }
export function markNoteCopied(id: string, summary: string): Promise<void> { return invoke<void>('mark_note_copied', { id, summary }); }

export function copyText(text: string): Promise<void> {
  return invoke<void>('copy_text', { text });
}

export function listPrompts(): Promise<Prompt[]> {
  return invoke<Prompt[]>('list_prompts');
}

/** Every style plus the active id. The style commands below return the same. */
export function getPromptList(): Promise<PromptList> {
  return invoke<PromptList>('get_prompt_list');
}

export const dismissNoteStyleIntro = () => invoke<void>('dismiss_note_style_intro');

export function duplicatePrompt(id: string): Promise<PromptList> {
  return invoke<PromptList>('duplicate_prompt', { id });
}

export function updatePrompt(id: string, name: string, text: string, showInStyleMenu?: boolean, detachCoach?: boolean): Promise<PromptList> {
  return invoke<PromptList>('update_prompt', { id, name, text, showInStyleMenu, detachCoach });
}

export function deletePrompt(id: string): Promise<PromptList> {
  return invoke<PromptList>('delete_prompt', { id });
}

export function setPromptVisibility(id: string, showInStyleMenu: boolean): Promise<PromptList> {
  return invoke<PromptList>('set_prompt_visibility', { id, showInStyleMenu });
}

/** Makes `id` the style new sessions use. */
export function setActivePrompt(id: string): Promise<PromptList> {
  return invoke<PromptList>('set_active_prompt', { id });
}

export const startCoachDictation = () => invoke<string>('start_coach_dictation');
export const stopCoachDictation = (id: string) => invoke<string>('stop_coach_dictation', { id });
export const cancelCoachDictation = (id?: string) => invoke<void>('cancel_coach_dictation', { id });
export type CoachDictationLevel = { id: string; rms: number };
export const onCoachDictationLevel = (handler: (level: CoachDictationLevel) => void): Promise<UnlistenFn> =>
  listen<CoachDictationLevel>('coach-dictation://level', (event) => handler(event.payload));

export const coachSamples = () => invoke<CoachSample[]>('coach_samples');
export const coachOpen = (styleId: string | null) => invoke<CoachDraft>('coach_open', { styleId });
export const coachBuild = (exampleText: string, draftId?: string) => invoke<CoachDraft>('coach_build', { exampleText, draftId });
export const coachAnswer = (draftId: string, answer: string | null) => invoke<CoachReply>('coach_answer', { draftId, answer });
export const coachPractice = (draftId: string) => invoke<string>('coach_practice', { draftId });
export const coachInterpret = (draftId: string, request: string) => invoke<CoachReply>('coach_interpret', { draftId, request });
export const coachChoose = (draftId: string, proposalId: string, useThis: boolean) => invoke<CoachDraft>('coach_choose', { draftId, proposalId, useThis });
export const coachSave = (draftId: string, name: string, useNext: boolean) => invoke<PromptList>('coach_save', { draftId, name, useNext });
export const coachCancel = (draftId: string) => invoke<void>('coach_cancel', { draftId });
export const getCoachAvailability = () => invoke<CoachAvailability>('get_coach_availability');
export async function sessionCoachStart(
  sessionId: string, request: string, onResult: (result: SessionCoachResult) => void,
  onStopped: (stopped: SessionCoachStopped) => void,
  priorCandidateId: string | null = null, panelId = "",
  onProgress?: (stage: SessionCoachStage) => void,
): Promise<{ jobId: string; unlisten: () => void }> {
  let jobId: string | undefined;
  let closed = false;
  const early = new Map<string, (() => void)[]>();
  const listeners: UnlistenFn[] = [];
  function unlisten() {
    closed = true;
    early.clear();
    for (const stop of listeners.splice(0)) stop();
  }
  function deliver(event: SessionCoachResult | SessionCoachStopped | SessionCoachProgress, callback: () => void) {
    if (closed || event.sessionId !== sessionId) return;
    if (jobId === undefined) {
      const callbacks = early.get(event.jobId);
      if (callbacks) callbacks.push(callback);
      else early.set(event.jobId, [callback]);
    } else if (event.jobId === jobId) callback();
  }
  try {
    listeners.push(await onSessionCoachResult((result) => deliver(result, () => {
      unlisten();
      onResult(result);
    })));
    listeners.push(await onSessionCoachStopped((stopped) => deliver(stopped, () => {
      unlisten();
      onStopped(stopped);
    })));
    listeners.push(await listen<SessionCoachProgress>('session-coach://progress', ({ payload }) => {
      if (onProgress) deliver(payload, () => onProgress(payload.stage));
    }));
    jobId = await invoke<string>('session_coach_start', { sessionId, request, priorCandidateId, panelId });
    for (const callback of early.get(jobId) ?? []) {
      if (closed) break;
      callback();
    }
    early.clear();
    return { jobId, unlisten };
  } catch (error) {
    unlisten();
    throw error;
  }
}
export const sessionCoachChat = (sessionId: string) => invoke<SessionCoachChat | null>('session_coach_chat', { sessionId });
export const sessionCoachPrefill = (sessionId: string, panelId: string) => invoke<void>('session_coach_prefill', { sessionId, panelId });
export const sessionCoachClear = (sessionId: string, panelId: string) => invoke<void>('session_coach_clear', { sessionId, panelId });
export const sessionCoachClose = (panelId: string) => invoke<void>('session_coach_close', { panelId });
export const sessionCoachKeep = (sessionId: string, candidateId: string) => invoke<void>('session_coach_keep', { sessionId, candidateId });
export const sessionCoachStop = (jobId: string) => invoke<void>('session_coach_stop', { jobId });
export const sessionCoachAccept = (sessionId: string, candidateId: string) => invoke<Session>('session_coach_accept', { sessionId, candidateId });
export const sessionCoachStylePreview = (acceptedEditId: string) => invoke<SessionCoachStylePreview | null>('session_coach_style_preview', { acceptedEditId });
export const sessionCoachStyleSave = (previewId: string) => invoke<PromptList | null>('session_coach_style_save', { previewId });
export const sessionCoachStyleDiscard = (acceptedEditId: string) => invoke<void>('session_coach_style_discard', { acceptedEditId });
export const onSessionCoachResult = (handler: (result: SessionCoachResult) => void): Promise<UnlistenFn> =>
  listen<SessionCoachResult>('session-coach://result', (event) => handler(event.payload));
export const onSessionCoachStopped = (handler: (stopped: SessionCoachStopped) => void): Promise<UnlistenFn> =>
  listen<SessionCoachStopped>('session-coach://stopped', (event) => handler(event.payload));

export function onCoachProgress(handler: (progress: CoachProgress) => void): Promise<UnlistenFn> {
  return listen<CoachProgress>('coach-progress', (event) => handler(event.payload));
}
export function onCoachResult(handler: (result: CoachResult) => void): Promise<UnlistenFn> {
  return listen<CoachResult>('coach-result', (event) => handler(event.payload));
}
export function onCoachCancelled(handler: (cancelled: CoachCancelled) => void): Promise<UnlistenFn> {
  return listen<CoachCancelled>('coach-cancelled', (event) => handler(event.payload));
}

export async function subscribeCoachAvailability(handler: (state: CoachAvailability) => void): Promise<UnlistenFn> {
  let eventSeen = false;
  const unlisten = await listen<CoachAvailability>('coach-availability', (event) => {
    eventSeen = true;
    handler(event.payload);
  });
  try {
    const state = await getCoachAvailability();
    if (!eventSeen) handler(state);
    return unlisten;
  } catch (error) {
    unlisten();
    throw error;
  }
}

export function listSummaryModels(): Promise<SummaryModel[]> {
  return invoke<SummaryModel[]>('list_summary_models');
}

/** Switches the summary model; a missing one downloads via `onModelsProgress`. */
export function setSummaryModel(modelId: string): Promise<void> {
  return invoke<void>('set_summary_model', { modelId });
}

export function getSummaryAvailability(): Promise<SummaryAvailability> {
  return invoke<SummaryAvailability>('get_summary_availability');
}

export function retrySummaryModel(): Promise<void> {
  return invoke<void>('retry_summary_model');
}

export function onSummaryAvailability(handler: (state: SummaryAvailability) => void): Promise<UnlistenFn> {
  return listen<SummaryAvailability>('summary-availability', (event) => handler(event.payload));
}

export async function subscribeSummaryAvailability(
  handler: (state: SummaryAvailability) => void,
  onError: (error: unknown) => void,
): Promise<UnlistenFn> {
  let version = 0;
  let unlisten: UnlistenFn | undefined;
  let listenerFailed = false;
  let listenerError: unknown;
  try {
    unlisten = await onSummaryAvailability((state) => { version++; handler(state); });
  } catch (error) {
    listenerFailed = true;
    listenerError = error;
  }
  try {
    const current = await getSummaryAvailability();
    if (version === 0) handler(current);
  } catch (e) {
    if (version === 0) onError(e);
  }
  if (listenerFailed) onError(listenerError);
  return () => unlisten?.();
}

/** The pinned models with their license terms, in download order. */
export function listModels(): Promise<ModelSpec[]> {
  return invoke<ModelSpec[]>('list_models');
}

export function modelsStatus(): Promise<ModelProgress[]> {
  return invoke<ModelProgress[]>('models_status');
}

/** Starts any missing downloads; progress arrives through `onModelsProgress`. */
export function downloadModels(): Promise<void> {
  return invoke<void>('download_models');
}

export function downloadModel(modelId: string): Promise<void> {
  return invoke<void>('download_model', { modelId });
}

export function confirmSpeakerLabels(id: string, speakerMap: SpeakerMap): Promise<string> {
  return invoke<string>('confirm_speaker_labels', { id, speakerMap });
}

export function skipDiarization(id: string): Promise<string> {
  return invoke<string>('skip_diarization', { id });
}

export function updateSpeakerMap(id: string, speakerMap: SpeakerMap): Promise<string> {
  return invoke<string>('update_speaker_map', { id, speakerMap });
}

export function onModelsProgress(handler: (progress: ModelProgress) => void): Promise<UnlistenFn> {
  return listen<ModelProgress>('models://progress', (event) => handler(event.payload));
}

export function onSummaryModelChanged(handler: (modelId: string) => void): Promise<UnlistenFn> {
  return listen<string>('summary-model://changed', (event) => handler(event.payload));
}

/** Queues a fresh summary; progress arrives through `onSessionProgress`. */
export function regenerateSummary(sessionId: string, promptId: string): Promise<void> {
  return invoke<void>('regenerate_summary', { sessionId, promptId });
}

/** Stops the session's transcription or summary; resolves to whether it had either. */
export function cancelJob(sessionId: string): Promise<boolean> {
  return invoke<boolean>('cancel_job', { sessionId });
}

export function recoverSession(id: string): Promise<void> {
  return invoke<void>('recover_session', { id });
}

/** Development only: transcribes a 16-bit, 16 kHz mono WAV file. */
export function transcribeFile(path: string): Promise<TranscriptSegment[]> {
  return invoke<TranscriptSegment[]>('transcribe_file', { path });
}

export function getRecordingSettings(): Promise<RecordingSettings> {
  return invoke<RecordingSettings>('get_recording_settings');
}

export function getAppSettings(): Promise<AppSettings> { return invoke<AppSettings>('get_app_settings'); }
export function getShortcutSettings(): Promise<ShortcutSettings> { return invoke<ShortcutSettings>('get_shortcut_settings'); }
export function getShortcutBindings(): Promise<[string, string][]> { return invoke<[string, string][]>('get_shortcut_bindings'); }
export function shortcutRegistrationState(): Promise<ShortcutRegistrationState> { return invoke<ShortcutRegistrationState>('shortcut_registration_state'); }
export function onShortcutRegistration(handler: (state: ShortcutRegistrationState) => void): Promise<UnlistenFn> { return listen<ShortcutRegistrationState>('shortcut://registration', (event) => handler(event.payload)); }
export function setShortcutSettings(settings: ShortcutSettings): Promise<ShortcutRegistrationState> { return invoke<ShortcutRegistrationState>('set_shortcut_settings', { settings }); }
export function setShortcutCapture(capturing: boolean): Promise<ShortcutRegistrationState> { return invoke<ShortcutRegistrationState>('set_shortcut_capture', { capturing }); }
export function setAppSettings(settings: AppSettings): Promise<void> { return invoke<void>('set_app_settings', { settings }); }
export function getAppearance(): Promise<Appearance> { return invoke<Appearance>('get_appearance'); }
export function setAppearance(appearance: Appearance): Promise<Appearance> { return invoke<Appearance>('set_appearance', { appearance }); }
// Theme R6/R10: Rust opens, validates and copies the picture; the webview never reads it.
export function chooseBackgroundPicture(): Promise<Appearance> { return invoke<Appearance>('choose_background_picture'); }
export function importBackgroundPicture(path: string): Promise<Appearance> { return invoke<Appearance>('import_background_picture', { path }); }
export type FileDrop = { type: 'over' | 'drop' | 'leave'; paths: string[]; x: number; y: number };
/** Files dragged onto this webview, in CSS pixels. Only the OS-provided paths are passed on. */
export async function onFileDrop(handler: (drop: FileDrop) => void): Promise<UnlistenFn> {
  const isMac = navigator.userAgent.includes('Macintosh');
  // Wry reports macOS drops in window points; the Settings title bar is outside the DOM viewport.
  const top = isMac ? await getCurrentWindow().outerSize().then(
    (size) => size.height / (window.devicePixelRatio || 1) - window.innerHeight,
    () => 0,
  ) : 0;
  return getCurrentWebview().onDragDropEvent(({ payload }) => {
    if (payload.type === 'leave') { handler({ type: 'leave', paths: [], x: 0, y: 0 }); return; }
    const units = isMac ? 1 : window.devicePixelRatio || 1;
    const x = payload.position.x / units;
    const y = payload.position.y / units - top;
    handler({ type: payload.type === 'drop' ? 'drop' : 'over', paths: 'paths' in payload ? payload.paths : [], x, y });
  });
}
export function requestNotificationPermission(): Promise<boolean> { return invoke<boolean>('request_notification_permission'); }

export function setRecordingSettings(settings: RecordingSettings): Promise<void> {
  return invoke<void>('set_recording_settings', { settings });
}

export function setRecordingPreferences(keepAudio: boolean, multiSpeaker: boolean): Promise<void> {
  return invoke<void>('set_recording_preferences', { keepAudio, multiSpeaker });
}

export function getRecordingSource(): Promise<RecordingSource> {
  return invoke<RecordingSource>('get_recording_source');
}

export function setRecordingSource(source: RecordingSource): Promise<void> {
  return invoke<void>('set_recording_source', { source });
}

/** Apps playing audio right now, for the system-audio picker. */
export function listAudioApps(promptForPermission = false): Promise<AudioApp[]> {
  return invoke<AudioApp[]>('list_audio_apps', { promptForPermission });
}

/**
 * Starts recording a new session. `appId` is required unless `mode` is
 * `mic`. A refused macOS permission rejects with a message that
 * `deniedPrivacy` recognizes.
 */
export function startRecording(
  mode: InputMode,
  appId: string | null,
  title: string,
  trayRequest?: number,
): Promise<Session> {
  return invoke<Session>('start_recording', { mode, appId, title, ...(trayRequest === undefined ? {} : { trayRequest }) });
}

/** Stops recording and starts transcription; resolves to the session id. */
export function stopRecording(numSpeakers: number | null = null): Promise<string> {
  return invoke<string>('stop_recording', { numSpeakers });
}

/** The privacy pane a "permission denied" error points to, if it is one. */
export function deniedPrivacy(error: string): Privacy | null {
  if (/microphone permission denied/i.test(error)) return 'microphone';
  if (/system audio recording permission denied/i.test(error)) return 'systemAudio';
  return null;
}

/** Opens the System Settings pane that grants `pane`'s permission. */
export function openPrivacySettings(pane: Privacy): Promise<void> {
  return invoke<void>('open_privacy_settings', { pane });
}

/** The id of the session being recorded, if any. */
export function currentRecording(): Promise<string | null> {
  return invoke<string | null>('current_recording');
}

export function recordingState(): Promise<RecordingState | null> {
  return invoke<RecordingState | null>('recording_state');
}

export function pauseRecording(): Promise<void> {
  return invoke<void>('pause_recording');
}

export function resumeRecording(): Promise<void> {
  return invoke<void>('resume_recording');
}

export function onRecordingState(handler: (state: RecordingState | null) => void): Promise<UnlistenFn> {
  return listen<RecordingState | null>('session://recording-state', (event) => handler(event.payload));
}

export function onSessionLevels(handler: (level: SessionLevel) => void): Promise<UnlistenFn> {
  return listen<SessionLevel>('session://levels', (event) => handler(event.payload));
}

export function onSessionProgress(
  handler: (progress: SessionProgress) => void,
): Promise<UnlistenFn> {
  return listen<SessionProgress>('session://progress', (event) => handler(event.payload));
}

/** Text of the final summary pass as it decodes. */
export function onSummaryDelta(handler: (delta: SummaryDelta) => void): Promise<UnlistenFn> {
  return listen<SummaryDelta>('session://summary-delta', (event) => handler(event.payload));
}

/** New transcript segments while a session records. */
export function onSessionSegments(
  handler: (segments: SessionSegments) => void,
): Promise<UnlistenFn> {
  return listen<SessionSegments>('session://segments', (event) => handler(event.payload));
}

/** Whether live transcription is waiting for summary work. */
export function onSessionTranscriptWaiting(
  handler: (waiting: TranscriptWaiting) => void,
): Promise<UnlistenFn> {
  return listen<TranscriptWaiting>('session://transcript-waiting', (event) => handler(event.payload));
}

/** Trial or licence state, from the last check; changes arrive through `onLicenseChanged`. */
export function getAccessState(): Promise<AccessState> {
  return invoke<AccessState>('get_access_state');
}

/** The saved key as `abcd***wxyz`, or null. */
export function getMaskedLicenseKey(): Promise<string | null> {
  return invoke<string | null>('get_masked_license_key');
}

export function activateLicense(key: string): Promise<ActivationResult> {
  return invoke<ActivationResult>('activate_license', { key });
}

/** Forgets the key on this Mac. No network call. */
export function deactivateLicense(): Promise<void> {
  return invoke<void>('deactivate_license');
}

/** Opens an http, https or mailto link in the default app. */
export function openExternalLink(url: string): Promise<void> {
  return invoke<void>('open_external_link', { url });
}

export function onLicenseChanged(handler: (state: AccessState) => void): Promise<UnlistenFn> {
  return listen<AccessState>('license://changed', (event) => handler(event.payload));
}

/** The access state inside a refused `startRecording` or `transcribeFile`, if that is why it failed. */
export function accessDenied(error: unknown): AccessState | null {
  try {
    const parsed = JSON.parse(String(error)) as { kind?: string; state: AccessState };
    return parsed?.kind === 'accessDenied' ? parsed.state : null;
  } catch {
    return null;
  }
}
