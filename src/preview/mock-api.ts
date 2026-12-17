// Deterministic in-memory mock of src/lib/api.ts used ONLY by vite.preview.config.ts.
import type { AccessState } from '../lib/types/AccessState';
import type { ActivationResult } from '../lib/types/ActivationResult';
import type { AppSettings } from '../lib/types/AppSettings';
import type { Appearance } from '../lib/types/Appearance';
import type { AppVersion } from '../lib/types/AppVersion';
import type { AudioApp } from '../lib/types/AudioApp';
import type { ClearSessionsResult } from '../lib/types/ClearSessionsResult';
import type { CoachAvailability } from '../lib/types/CoachAvailability';
import type { CoachCancelled } from '../lib/types/CoachCancelled';
import type { CoachDraft } from '../lib/types/CoachDraft';
import type { CoachProgress } from '../lib/types/CoachProgress';
import type { CoachReply } from '../lib/types/CoachReply';
import type { CoachResult } from '../lib/types/CoachResult';
import type { CoachSample } from '../lib/types/CoachSample';
import type { Heartbeat } from '../lib/types/Heartbeat';
import type { InputMode } from '../lib/types/InputMode';
import type { LockReason } from '../lib/types/LockReason';
import type { ModelProgress } from '../lib/types/ModelProgress';
import type { ModelSpec } from '../lib/types/ModelSpec';
import type { OnboardingState } from '../lib/types/OnboardingState';
import type { Privacy } from '../lib/types/Privacy';
import type { Prompt } from '../lib/types/Prompt';
import type { PromptList } from '../lib/types/PromptList';
import type { RecordingSettings } from '../lib/types/RecordingSettings';
import type { RecordingSource } from '../lib/types/RecordingSource';
import type { RecordingState } from '../lib/types/RecordingState';
import type { Session } from '../lib/types/Session';
import type { SessionCoachChat } from '../lib/types/SessionCoachChat';
import type { SessionCoachResult } from '../lib/types/SessionCoachResult';
import type { SessionCoachStage } from '../lib/types/SessionCoachStage';
import type { SessionCoachStopped } from '../lib/types/SessionCoachStopped';
import type { SessionCoachStylePreview } from '../lib/types/SessionCoachStylePreview';
import type { SessionLevel } from '../lib/types/SessionLevel';
import type { SessionListItem } from '../lib/types/SessionListItem';
import type { SessionPatch } from '../lib/types/SessionPatch';
import type { SessionProgress } from '../lib/types/SessionProgress';
import type { SessionSegments } from '../lib/types/SessionSegments';
import type { ShortcutRegistrationState } from '../lib/types/ShortcutRegistrationState';
import type { ShortcutSettings } from '../lib/types/ShortcutSettings';
import type { SummaryAvailability } from '../lib/types/SummaryAvailability';
import type { SummaryDelta } from '../lib/types/SummaryDelta';
import type { SummaryModel } from '../lib/types/SummaryModel';
import type { SystemAudioPermissionStatus } from '../lib/types/SystemAudioPermissionStatus';
import type { TranscriptSegment } from '../lib/types/TranscriptSegment';
import type { TranscriptWaiting } from '../lib/types/TranscriptWaiting';
import type { UpdateState } from '../lib/types/UpdateState';
import {
  buildPreviewConfig,
  createSilentWav,
  DAP_NOTE,
  NARRATIVE_NOTE,
  sessionToListItem,
  type PreviewConfig,
} from './fixtures';

type UnlistenFn = () => void;
export type ZoomAction = 'in' | 'out' | 'reset';
const zoomLevels = [0.75, 0.85, 0.9, 1, 1.1, 1.25, 1.4, 1.5];
let zoom = 1;
export async function adjustZoom(action: ZoomAction): Promise<number> {
  if (action === 'reset') zoom = 1;
  else zoom = zoomLevels[Math.max(0, Math.min(zoomLevels.length - 1, zoomLevels.indexOf(zoom) + (action === 'in' ? 1 : -1)))];
  return zoom;
}
type SpeakerMap = Record<string, string>;
export type FileDrop = { type: 'over' | 'drop' | 'leave'; paths: string[]; x: number; y: number };

const config: PreviewConfig = buildPreviewConfig(typeof location !== 'undefined' ? location.search : '');
const sessions = new Map<string, Session>(config.sessions.map((s) => [s.id, structuredClone(s)]));
const redoSnapshots = new Map<string, { summary: string; promptId: string | null; modelId: string | null }>();
let appearanceState: Appearance = structuredClone(config.appearance);
let promptList: PromptList = structuredClone(config.prompts);
let nextPromptSeq = 1;
let appSettingsState: AppSettings = {
  notifySummaryComplete: true,
  showBackgroundAnimation: false,
  checkForUpdatesAutomatically: false,
};
let recordingSourceState: RecordingSource = config.screen === 'rec-05'
  ? { location: 'onCall', targetApp: 'Zoom' }
  : { location: 'inRoom', targetApp: null };
let recordingSettingsState: RecordingSettings = {
  inputMode: 'mic',
  targetApp: null,
  promptId: promptList.activeId,
  keepAudio: true,
  multiSpeaker: true,
};

const progressListeners = new Set<(p: SessionProgress) => void>();
const appearanceListeners = new Set<(a: Appearance) => void>();
const noopUnlisten = async (): Promise<UnlistenFn> => () => {};

export function getPreviewConfig(): PreviewConfig {
  return config;
}

export function emitPreviewProgress(progress: SessionProgress): void {
  for (const listener of progressListeners) listener(progress);
}

export async function appVersion(): Promise<AppVersion> { return { name: 'Scribular', version: '0.1.0' }; }
let onboardingCompleted = config.screen !== 'onboard-01';
let firstNoteTipDismissed = config.screen !== 'onboard-05';
export async function getOnboardingState(): Promise<OnboardingState> {
  return { completed: onboardingCompleted, appAudioExplainerShown: true, firstNoteTipDismissed };
}
export async function completeOnboarding(): Promise<void> { onboardingCompleted = true; }
export async function markAppAudioExplainerShown(): Promise<void> {}
export async function systemAudioPermissionStatus(): Promise<SystemAudioPermissionStatus> { return 'granted'; }
export async function microphonePermissionBlocked(): Promise<boolean> { return false; }
export async function getDefaultMicrophoneName(): Promise<string | null> { return 'MacBook Pro Microphone'; }
export async function openCallApp(_appName: string): Promise<void> {}
export async function getFirstNoteTipSession(): Promise<string | null> {
  return firstNoteTipDismissed ? null : config.targetSessionId;
}
export async function dismissFirstNoteTip(): Promise<void> { firstNoteTipDismissed = true; }
export async function restoreSampleSessions(): Promise<string> { return 'sess-sample'; }
export async function getDiagnostics(): Promise<string> { return ''; }
export async function viewLogs(): Promise<void> {}
export async function getTelemetrySetting(): Promise<'on' | 'off' | 'undecided'> { return 'off'; }
export async function setTelemetrySetting(_enabled: boolean): Promise<void> {}
export async function reportFrontendError(_kind: string, _frames: string[]): Promise<void> {}
export async function reportTestError(): Promise<void> {}
export async function triggerTestPanic(): Promise<void> {}

export async function checkForUpdates(): Promise<void> {}
export async function getUpdateState(): Promise<UpdateState> { return { state: 'idle', installable: false }; }
export async function installUpdate(): Promise<void> {}
export async function showUpdateReadyAlert(_version: string): Promise<boolean | null> { return null; }
export const onUpdateState = (_handler: (state: UpdateState) => void) => noopUnlisten();
export const onHeartbeat = (_handler: (beat: Heartbeat) => void) => noopUnlisten();

export async function openSettings(_pane = 'General'): Promise<void> {}
export async function setMainWindowVisible(_visible: boolean): Promise<void> {}
export async function setShellMenuState(_state: { selected: boolean; hasNote: boolean; recording: boolean; recoverable: boolean; locked: boolean }): Promise<void> {}
export const onShellMenu = (_handler: (id: string) => void) => noopUnlisten();
export const onSettingsPane = (_handler: (pane: string) => void) => noopUnlisten();
export const onAppSettingsChanged = (_handler: (settings: AppSettings) => void) => noopUnlisten();
export async function onAppearanceChanged(handler: (appearance: Appearance) => void): Promise<UnlistenFn> {
  appearanceListeners.add(handler);
  return () => { appearanceListeners.delete(handler); };
}

export async function listSessions(): Promise<SessionListItem[]> {
  return [...sessions.values()].map(sessionToListItem);
}
export async function countSessions(): Promise<number> { return sessions.size; }
export async function searchSessions(query: string): Promise<SessionListItem[]> {
  const q = query.trim().toLowerCase();
  return [...sessions.values()]
    .filter((s) => s.title.toLowerCase().includes(q) || s.summary.toLowerCase().includes(q))
    .map(sessionToListItem);
}
export async function getSession(id: string): Promise<Session | null> {
  const s = sessions.get(id);
  return s ? structuredClone(s) : null;
}
export async function getSessionSegments(id: string): Promise<TranscriptSegment[]> {
  return structuredClone(config.segmentsBySession[id] ?? []);
}
export async function updateSession(id: string, patch: SessionPatch): Promise<Session> {
  const current = sessions.get(id);
  if (!current) throw new Error(`Session not found: ${id}`);
  const summaryChanged = patch.summary !== null && patch.summary !== undefined && patch.summary !== current.summary;
  if (summaryChanged) {
    redoSnapshots.delete(id);
    clearAcceptedStyleEditFor(id);
  }
  const next: Session = {
    ...current,
    ...(patch.title !== null && patch.title !== undefined ? { title: patch.title } : {}),
    ...(patch.summary !== null && patch.summary !== undefined ? { summary: patch.summary } : {}),
    ...(summaryChanged ? { canRedo: false, copiedAt: null } : {}),
  };
  sessions.set(id, next);
  return structuredClone(next);
}
export async function requestSessionAudio(id: string): Promise<Uint8Array<ArrayBuffer>> {
  const s = sessions.get(id);
  if (!s?.hasAudio) throw 'notFound';
  return createSilentWav(50);
}
export async function lockedState(): Promise<LockReason | null> { return null; }
export async function startFresh(_confirmation: string): Promise<void> {}
export async function quitApp(): Promise<void> {}
export async function confirmQuit(_restartForUpdate: boolean): Promise<void> {}
export async function showQuitAlert(): Promise<boolean> { return false; }
export async function notifyTrayStartFailure(_message: string): Promise<void> {}
export async function cancelTrayStart(_request: number): Promise<void> {}
export const onTrayStartRecording = (_handler: (request: number) => void) => noopUnlisten();
export const onQuitRequested = (_handler: (restartForUpdate: boolean) => void) => noopUnlisten();
export const onWindowCloseRequested = (_handler: () => void) => noopUnlisten();
export const onTrayStopFailed = (_handler: (message: string) => void) => noopUnlisten();
export async function takeEncryptionNotice(): Promise<boolean> { return false; }
export async function deleteSession(id: string): Promise<boolean> {
  redoSnapshots.delete(id);
  clearAcceptedStyleEditFor(id);
  return sessions.delete(id);
}
export async function clearAllSessions(): Promise<ClearSessionsResult | null> {
  const deleted = sessions.size;
  sessions.clear();
  redoSnapshots.clear();
  clearAcceptedStyleEdit();
  return { deleted, skipped: 0 };
}
export async function undoSummary(id: string): Promise<Session> {
  const s = sessions.get(id);
  if (!s || !s.previousSummary) throw new Error('Nothing to undo');
  redoSnapshots.set(id, { summary: s.summary, promptId: s.promptId, modelId: s.modelId });
  clearAcceptedStyleEditFor(id);
  const next: Session = {
    ...s,
    summary: s.previousSummary,
    promptId: s.previousPromptId ?? s.promptId,
    modelId: s.previousModelId ?? s.modelId,
    previousSummary: null,
    previousPromptId: null,
    previousModelId: null,
    copiedAt: null,
    canRedo: true,
  };
  sessions.set(id, next);
  return structuredClone(next);
}
export async function redoSummary(id: string): Promise<Session> {
  const s = sessions.get(id);
  if (!s) throw new Error('Session not found');
  const redo = redoSnapshots.get(id);
  if (!redo) throw new Error('Nothing to redo');
  redoSnapshots.delete(id);
  const next: Session = {
    ...s,
    previousSummary: s.summary,
    previousPromptId: s.promptId,
    previousModelId: s.modelId,
    summary: redo.summary,
    promptId: redo.promptId,
    modelId: redo.modelId,
    copiedAt: null,
    canRedo: false,
  };
  sessions.set(id, next);
  return structuredClone(next);
}
export async function markNoteCopied(id: string, _summary: string): Promise<void> {
  const s = sessions.get(id);
  if (s) s.copiedAt = Date.now();
}
export async function copyText(_text: string): Promise<void> {}

export async function listPrompts(): Promise<Prompt[]> { return structuredClone(promptList.prompts); }
export async function getPromptList(): Promise<PromptList> { return structuredClone(promptList); }
export async function dismissNoteStyleIntro(): Promise<void> { promptList.noteStyleIntroCompleted = true; }
export async function createPrompt(name: string, text: string, showInStyleMenu = true): Promise<PromptList> {
  const created: Prompt = {
    id: `custom-${nextPromptSeq++}`,
    name: name.trim() || 'Untitled Style',
    description: '',
    text,
    isDefault: false,
    showInStyleMenu,
    styleSpec: null,
  };
  promptList = { ...promptList, prompts: [...promptList.prompts, created], createdId: null, noteStyleIntroCompleted: true };
  return { ...structuredClone(promptList), createdId: created.id };
}
export async function duplicatePrompt(id: string): Promise<PromptList> {
  const src = promptList.prompts.find((p) => p.id === id);
  if (!src) throw new Error(`Prompt not found: ${id}`);
  const copy: Prompt = {
    ...structuredClone(src),
    id: `custom-${nextPromptSeq++}`,
    name: `${src.name} (Copy)`,
    isDefault: false,
    showInStyleMenu: true,
    styleSpec: null,
  };
  promptList = { ...promptList, prompts: [...promptList.prompts, copy], createdId: null, noteStyleIntroCompleted: true };
  return { ...structuredClone(promptList), createdId: copy.id };
}
export async function updatePrompt(
  id: string,
  name: string,
  text: string,
  showInStyleMenu?: boolean,
  _detachCoach?: boolean,
): Promise<PromptList> {
  const idx = promptList.prompts.findIndex((p) => p.id === id);
  if (idx === -1) throw new Error(`Prompt not found: ${id}`);
  const existing = promptList.prompts[idx];
  if (existing.isDefault) throw new Error('Cannot edit built-in prompt');
  const updated: Prompt = {
    ...existing,
    name: name.trim() || existing.name,
    text,
    showInStyleMenu: showInStyleMenu ?? existing.showInStyleMenu,
    styleSpec: text === existing.text ? existing.styleSpec : null,
  };
  const nextPrompts = [...promptList.prompts];
  nextPrompts[idx] = updated;
  promptList = { ...promptList, prompts: nextPrompts, createdId: null };
  return structuredClone(promptList);
}
export async function deletePrompt(id: string): Promise<PromptList> {
  const existing = promptList.prompts.find((p) => p.id === id);
  if (!existing) throw new Error(`Prompt not found: ${id}`);
  if (existing.isDefault) throw new Error('Cannot delete built-in prompt');
  const nextPrompts = promptList.prompts.filter((p) => p.id !== id);
  const activeId = promptList.activeId === id ? (nextPrompts[0]?.id ?? '') : promptList.activeId;
  promptList = { ...promptList, activeId, prompts: nextPrompts, createdId: null };
  return structuredClone(promptList);
}
export async function setPromptVisibility(id: string, showInStyleMenu: boolean): Promise<PromptList> {
  const idx = promptList.prompts.findIndex((p) => p.id === id);
  if (idx === -1) throw new Error(`Prompt not found: ${id}`);
  const nextPrompts = [...promptList.prompts];
  nextPrompts[idx] = { ...nextPrompts[idx], showInStyleMenu };
  promptList = { ...promptList, prompts: nextPrompts, createdId: null };
  return structuredClone(promptList);
}
export async function setActivePrompt(id: string): Promise<PromptList> {
  promptList = { ...promptList, activeId: id, createdId: null };
  return structuredClone(promptList);
}

export type CoachDictationLevel = { id: string; rms: number };
const dictationListeners = new Set<(level: CoachDictationLevel) => void>();
const speechLevels = [
  0.03, 0.08, 0.16, 0.3, 0.19, 0.09, 0.12, 0.27, 0.31, 0.15, 0.07, 0.025,
  0.012, 0.02, 0.09, 0.21, 0.14, 0.065, 0.15, 0.34, 0.24, 0.1, 0.035, 0.015,
];
let dictation: { id: string; timer: ReturnType<typeof setInterval> } | undefined;

export async function onCoachDictationLevel(handler: (level: CoachDictationLevel) => void): Promise<UnlistenFn> {
  dictationListeners.add(handler);
  if (dictation) handler({ id: dictation.id, rms: 0.12 });
  return () => { dictationListeners.delete(handler); };
}

export async function startCoachDictation(): Promise<string> {
  void cancelCoachDictation();
  const id = crypto.randomUUID();
  let frame = 0;
  const timer = setInterval(() => {
    const rms = speechLevels[frame++ % speechLevels.length];
    dictationListeners.forEach((handler) => handler({ id, rms }));
  }, 35);
  dictation = { id, timer };
  return id;
}

export async function stopCoachDictation(id: string): Promise<string> {
  await cancelCoachDictation(id);
  return 'Make the note more concise.';
}

export async function cancelCoachDictation(id?: string): Promise<void> {
  if (dictation && (id === undefined || id === dictation.id)) {
    clearInterval(dictation.timer);
    dictation = undefined;
  }
}

const coachDrafts = new Map<string, CoachDraft>();
const coachResultListeners = new Set<(result: CoachResult) => void>();
let nextCoachDraftSeq = 1;

function getCoachDraft(id: string): CoachDraft {
  const draft = coachDrafts.get(id);
  if (!draft) throw new Error('Coach draft not found');
  return draft;
}

export async function coachSamples(): Promise<CoachSample[]> {
  return [
    { name: 'Brief DAP', text: DAP_NOTE },
    { name: 'Narrative', text: NARRATIVE_NOTE },
  ];
}

export async function coachOpen(styleId: string | null): Promise<CoachDraft> {
  const style = promptList.prompts.find((prompt) => prompt.id === styleId);
  const draft: CoachDraft = {
    id: `preview-coach-draft-${nextCoachDraftSeq++}`,
    name: style?.name ?? 'My Note Style',
    isAdjustment: !!style?.styleSpec,
    acceptedChange: false,
    spec: style?.styleSpec ?? null,
    question: null,
    note: null,
    proposal: null,
  };
  coachDrafts.set(draft.id, draft);
  return structuredClone(draft);
}

export async function coachBuild(exampleText: string, draftId?: string): Promise<CoachDraft> {
  const draft = draftId ? getCoachDraft(draftId) : await coachOpen(null);
  // shortcut: only recognize fixture-style headings, use the real extraction pipeline if the preview needs arbitrary formats.
  const headings = exampleText.trim().split(/\r?\n\s*\r?\n/)
    .filter((section) => section.includes('\n'))
    .map((section) => section.split('\n')[0].trim());
  draft.spec = {
    sections: (headings.length ? headings : ['Session Summary'])
      .map((heading) => ({ heading, required: true, guidance: '' })),
    compilerVersion: 1, sentenceMin: 1, sentenceMax: 3, quoteMax: 0, quoteRequired: false,
    pronouns: 'neutral', voice: 'thirdPerson', emphasis: [],
  };
  coachDrafts.set(draft.id, draft);
  return structuredClone(draft);
}
export async function coachAnswer(_draftId: string, _answer: string | null): Promise<CoachReply> { throw new Error('Preview stub'); }
export async function coachPractice(draftId: string): Promise<string> {
  const draft = getCoachDraft(draftId);
  if (!draft.spec) throw new Error('The draft needs an example note');
  const practiceLines = [
    'The client reported taking short walks after lunch and feeling more rested.',
    'The client identified a routine they can sustain on busier days.',
    'Continue walks three times this week and check in at the next session.',
    'No risk indicators reported.',
  ];
  const text = draft.spec.sections.map(({ heading }, index) =>
    `${heading}\n${practiceLines[index] ?? practiceLines[0]}`).join('\n\n');
  draft.note = { text, passed: 3, total: 3, failed: [] };
  const jobId = `${draftId}-practice`;
  coachResultListeners.forEach((handler) => handler({ jobId, draft: structuredClone(draft), error: null }));
  return jobId;
}
export async function coachInterpret(_draftId: string, _request: string): Promise<CoachReply> { throw new Error('Preview stub'); }
export async function coachChoose(_draftId: string, _proposalId: string, _useThis: boolean): Promise<CoachDraft> { throw new Error('Preview stub'); }
export async function coachSave(draftId: string, name: string, useNext: boolean): Promise<PromptList> {
  const draft = getCoachDraft(draftId);
  if (!draft.spec) throw new Error('The draft needs an example note');
  const headings = draft.spec.sections.map(({ heading }) => heading).join(', ');
  const created: Prompt = {
    id: `custom-${nextPromptSeq++}`,
    name: name.trim(),
    text: `Use these sections: ${headings}.`,
    description: '',
    isDefault: false,
    showInStyleMenu: true,
    styleSpec: draft.spec,
  };
  promptList = {
    ...promptList,
    activeId: useNext ? created.id : promptList.activeId,
    prompts: [...promptList.prompts, created],
    createdId: null,
    noteStyleIntroCompleted: true,
  };
  coachDrafts.delete(draftId);
  return { ...structuredClone(promptList), createdId: created.id };
}
export async function coachCancel(draftId: string): Promise<void> { coachDrafts.delete(draftId); }
export async function getCoachAvailability(): Promise<CoachAvailability> { return structuredClone(config.coachAvailability); }
const assessmentProposal = DAP_NOTE.replace(
  'The client is noticing body cues sooner and used paced breathing to settle. Mood appears brighter than last session.',
  '• Notices body cues sooner.\n• Used paced breathing to settle.\n• Mood brighter than last session.',
);
const combinedProposal = assessmentProposal.replace(
  'Continue the Friday planning slot. Notice one more early cue before the next session.',
  'Continue Friday planning and notice one more early cue before next session.',
);
let acceptedStyleEditId: string | null = null;
let acceptedStyleSessionId: string | null = null;
let acceptedStylePromptId: string | null = null;
let stylePreview: SessionCoachStylePreview | null = null;
let nextStylePreviewSeq = 1;
const lastSessionCoachRequests = new Map<string, string>();

export async function sessionCoachStart(
  sessionId: string,
  request: string,
  onResult: (result: SessionCoachResult) => void,
  _onStopped: (stopped: SessionCoachStopped) => void,
  priorCandidateId: string | null = null,
  _panelId = "",
  onProgress?: (stage: SessionCoachStage) => void,
): Promise<{ jobId: string; unlisten: () => void }> {
  lastSessionCoachRequests.set(sessionId, request);
  const jobId = 'preview-coach-job';
  const stages: SessionCoachStage[] = ['reviewing_request', 'checking_transcript', 'applying_changes'];
  const timers = stages.map((stage, index) => setTimeout(() => onProgress?.(stage), index * 300));
  const unlisten = () => timers.forEach((timer) => clearTimeout(timer));
  const hold = priorCandidateId && (config.screen === 'sc-17' || config.screen === 'sc-22');
  if (!hold) {
    timers.push(setTimeout(() => {
      unlisten();
      onResult({
        jobId,
        sessionId,
        outcome: config.screen === 'sc-14'
          ? { kind: 'reply', message: 'The client used paced breathing to settle.' }
          : priorCandidateId
            ? { kind: 'candidate', candidateId: 'combined', note: combinedProposal }
            : { kind: 'candidate', candidateId: 'assessment', note: assessmentProposal },
      });
    }, stages.length * 300));
  }
  return { jobId, unlisten };
}

export async function sessionCoachChat(sessionId: string): Promise<SessionCoachChat | null> {
  if (config.screen !== 'sc-history' || sessionId !== config.targetSessionId) return null;
  return {
    expiresAt: null, candidateId: null,
    messages: [
      { side: 'person', text: 'What helped the client settle?', proposal: null },
      { side: 'coach', text: 'The client used paced breathing to settle.', proposal: null },
      { side: 'person', text: 'Use bullet points in Assessment.', proposal: null },
      { side: 'coach', text: "Here's the change. Use it, or keep the old one?",
        proposal: { id: 'assessment', base: sessions.get(sessionId)!.summary, note: assessmentProposal, section: 'Assessment', accepted: false } },
    ],
  };
}
export async function sessionCoachPrefill(_sessionId: string, _panelId: string) {}
export async function sessionCoachClear(sessionId: string, _panelId: string) { clearAcceptedStyleEditFor(sessionId); }
export async function sessionCoachClose(_panelId: string) {}
export async function sessionCoachKeep(_sessionId: string, _candidateId: string) {}
export async function sessionCoachStop(_jobId: string): Promise<void> {}
export async function sessionCoachAccept(sessionId: string, candidateId: string): Promise<Session> {
  const current = sessions.get(sessionId);
  if (!current) throw new Error('Session not found');
  const updated = {
    ...current,
    summary: candidateId === 'combined' ? combinedProposal : assessmentProposal,
    previousSummary: current.summary,
    previousPromptId: current.promptId,
    previousModelId: current.modelId,
    canRedo: false,
    copiedAt: null,
  };
  redoSnapshots.delete(sessionId);
  sessions.set(sessionId, updated);
  acceptedStyleEditId = candidateId;
  acceptedStyleSessionId = sessionId;
  acceptedStylePromptId = lastSessionCoachRequests.get(sessionId) === 'future-style-demo' ? null : current.promptId;
  stylePreview = null;
  return structuredClone(updated);
}

// Mirrors SESSION_RULES in src-tauri/src/store/prompts.rs.
const SESSION_RULES = '\n\nFuture-note format preferences (newest takes precedence; grounding still applies):\n';
function acceptedStyleBasePrompt(): Prompt | null {
  if (!acceptedStylePromptId) return null;
  return promptList.prompts.find((prompt) => prompt.id === acceptedStylePromptId) ?? null;
}
function clearAcceptedStyleEdit(): void {
  acceptedStyleEditId = null;
  acceptedStyleSessionId = null;
  acceptedStylePromptId = null;
  stylePreview = null;
}
function clearAcceptedStyleEditFor(sessionId: string): void {
  if (acceptedStyleSessionId === sessionId) clearAcceptedStyleEdit();
}
export async function sessionCoachStylePreview(acceptedEditId: string): Promise<SessionCoachStylePreview | null> {
  if (acceptedEditId !== acceptedStyleEditId) return null;
  const base = acceptedStyleBasePrompt();
  if (!base) return null;
  stylePreview = {
    previewId: `coach-style-${nextStylePreviewSeq++}`,
    styleName: `${base.name} — My version`,
    createsCopy: true,
    instructions: ['Use bullets in Assessment.', 'Keep the Plan section concise.'],
  };
  return structuredClone(stylePreview);
}
export async function sessionCoachStyleSave(previewId: string): Promise<PromptList | null> {
  if (stylePreview?.previewId !== previewId) return null;
  const original = acceptedStyleBasePrompt();
  if (!original) return null;
  const created: Prompt = {
    ...original,
    id: `custom-${nextPromptSeq++}`,
    name: stylePreview.styleName,
    text: `${original.text}${SESSION_RULES}${stylePreview.instructions.join('\n')}`,
    isDefault: false,
    showInStyleMenu: true,
  };
  clearAcceptedStyleEdit();
  promptList = { activeId: created.id, createdId: null, prompts: [...promptList.prompts, created], noteStyleIntroCompleted: true };
  return { ...structuredClone(promptList), createdId: created.id };
}
export async function sessionCoachStyleDiscard(acceptedEditId: string): Promise<void> {
  if (acceptedEditId !== acceptedStyleEditId) return;
  clearAcceptedStyleEdit();
}
export const onSessionCoachResult = (_handler: (result: SessionCoachResult) => void) => noopUnlisten();
export const onSessionCoachStopped = (_handler: (stopped: SessionCoachStopped) => void) => noopUnlisten();
export const onCoachProgress = (_handler: (progress: CoachProgress) => void) => noopUnlisten();
export async function onCoachResult(handler: (result: CoachResult) => void): Promise<UnlistenFn> {
  coachResultListeners.add(handler);
  return () => { coachResultListeners.delete(handler); };
}
export const onCoachCancelled = (_handler: (cancelled: CoachCancelled) => void) => noopUnlisten();
export async function subscribeCoachAvailability(handler: (state: CoachAvailability) => void): Promise<UnlistenFn> {
  handler(structuredClone(config.coachAvailability));
  return () => {};
}

export async function listSummaryModels(): Promise<SummaryModel[]> { return []; }
export async function setSummaryModel(_modelId: string): Promise<void> {}
export async function getSummaryAvailability(): Promise<SummaryAvailability> { return config.summaryAvailability; }
export async function retrySummaryModel(): Promise<void> {}
export const onSummaryAvailability = (_handler: (state: SummaryAvailability) => void) => noopUnlisten();
export async function subscribeSummaryAvailability(
  handler: (state: SummaryAvailability) => void,
  _onError: (error: unknown) => void,
): Promise<UnlistenFn> {
  handler(config.summaryAvailability);
  return () => {};
}

export async function listModels(): Promise<ModelSpec[]> { return []; }
export async function modelsStatus(): Promise<ModelProgress[]> {
  return config.screen === 'onboard-01'
    ? [{ modelId: 'whisper-base', state: 'downloading', downloadedBytes: 42, totalBytes: 100, error: null }]
    : [{ modelId: 'whisper-base', state: 'ready', downloadedBytes: 1, totalBytes: 1, error: null }];
}
export async function downloadModels(): Promise<void> {}
export async function downloadModel(_modelId: string): Promise<void> {}

export async function confirmSpeakerLabels(id: string, speakerMap: SpeakerMap): Promise<string> {
  const s = sessions.get(id);
  if (s) {
    s.speakerMap = { ...speakerMap };
    s.diarizationState = 'confirmed';
  }
  return id;
}
export async function skipDiarization(id: string): Promise<string> {
  const s = sessions.get(id);
  if (s) s.diarizationState = 'skipped';
  return id;
}
export async function updateSpeakerMap(id: string, speakerMap: SpeakerMap): Promise<string> {
  const s = sessions.get(id);
  if (s) s.speakerMap = { ...speakerMap };
  return id;
}
export const onModelsProgress = (_handler: (progress: ModelProgress) => void) => noopUnlisten();
export const onSummaryModelChanged = (_handler: (modelId: string) => void) => noopUnlisten();

export async function regenerateSummary(sessionId: string, promptId: string): Promise<void> {
  const s = sessions.get(sessionId);
  if (!s) return;
  redoSnapshots.delete(sessionId);
  clearAcceptedStyleEditFor(sessionId);
  const previousSummary = s.summary;
  const previousPromptId = s.promptId;
  const previousModelId = s.modelId;
  const nextSummary = promptId === 'narrative' ? NARRATIVE_NOTE : DAP_NOTE;
  sessions.set(sessionId, {
    ...s,
    promptId,
    summary: nextSummary,
    previousSummary,
    previousPromptId,
    previousModelId,
    copiedAt: null,
    status: 'done',
    canRedo: false,
  });
  setTimeout(() => {
    emitPreviewProgress({
      sessionId,
      state: 'done',
      stepIndex: 1,
      stepCount: 1,
      message: '',
    });
  }, 10);
}

export async function cancelJob(sessionId: string): Promise<boolean> {
  const s = sessions.get(sessionId);
  if (!s) return false;
  s.status = 'cancelled';
  return true;
}
export async function recoverSession(_id: string): Promise<void> {}
export async function transcribeFile(_path: string): Promise<TranscriptSegment[]> { return []; }
export async function getRecordingSettings(): Promise<RecordingSettings> { return structuredClone(recordingSettingsState); }
export async function getAppSettings(): Promise<AppSettings> { return structuredClone(appSettingsState); }
export async function getShortcutSettings(): Promise<ShortcutSettings> {
  return { globalShortcutsEnabled: false, toggleRecording: null };
}
export async function getShortcutBindings(): Promise<[string, string][]> { return []; }
export async function shortcutRegistrationState(): Promise<ShortcutRegistrationState> {
  return { settings: { globalShortcutsEnabled: false, toggleRecording: null }, activeChord: null, error: null };
}
export const onShortcutRegistration = (_handler: (state: ShortcutRegistrationState) => void) => noopUnlisten();
export async function setShortcutSettings(settings: ShortcutSettings): Promise<ShortcutRegistrationState> {
  return { settings, activeChord: null, error: null };
}
export async function setShortcutCapture(_capturing: boolean): Promise<ShortcutRegistrationState> {
  return shortcutRegistrationState();
}
export async function setAppSettings(settings: AppSettings): Promise<void> { appSettingsState = structuredClone(settings); }
export async function getAppearance(): Promise<Appearance> { return structuredClone(appearanceState); }
export async function setAppearance(appearance: Appearance): Promise<Appearance> {
  appearanceState = structuredClone(appearance);
  for (const listener of appearanceListeners) listener(structuredClone(appearanceState));
  return structuredClone(appearanceState);
}
export async function chooseBackgroundPicture(): Promise<Appearance> { return structuredClone(appearanceState); }
export async function importBackgroundPicture(_path: string): Promise<Appearance> { return structuredClone(appearanceState); }
export const onFileDrop = (_handler: (drop: FileDrop) => void) => noopUnlisten();
export async function requestNotificationPermission(): Promise<boolean> { return true; }
export async function setRecordingSettings(settings: RecordingSettings): Promise<void> {
  recordingSettingsState = structuredClone(settings);
}
export async function setRecordingPreferences(keepAudio: boolean, multiSpeaker: boolean): Promise<void> {
  recordingSettingsState = { ...recordingSettingsState, keepAudio, multiSpeaker };
}
export async function getRecordingSource(): Promise<RecordingSource> { return structuredClone(recordingSourceState); }
export async function setRecordingSource(source: RecordingSource): Promise<void> {
  recordingSourceState = structuredClone(source);
}
export async function listAudioApps(_promptForPermission = false): Promise<AudioApp[]> { return []; }
export async function startRecording(_mode: InputMode, _appId: string | null, _title: string, _trayRequest?: number): Promise<Session> {
  throw new Error('Preview stub');
}
export async function stopRecording(_numSpeakers: number | null = null): Promise<string> { return config.targetSessionId; }
export function deniedPrivacy(error: string): Privacy | null {
  if (/microphone permission denied/i.test(error)) return 'microphone';
  if (/system audio recording permission denied/i.test(error)) return 'systemAudio';
  return null;
}
export async function openPrivacySettings(_pane: Privacy): Promise<void> {}
export async function currentRecording(): Promise<string | null> { return null; }
export async function recordingState(): Promise<RecordingState | null> { return null; }
export async function pauseRecording(): Promise<void> {}
export async function resumeRecording(): Promise<void> {}
export const onRecordingState = (_handler: (state: RecordingState | null) => void) => noopUnlisten();
export const onSessionLevels = (_handler: (level: SessionLevel) => void) => noopUnlisten();
export async function onSessionProgress(handler: (progress: SessionProgress) => void): Promise<UnlistenFn> {
  progressListeners.add(handler);
  return () => { progressListeners.delete(handler); };
}
export const onSummaryDelta = (_handler: (delta: SummaryDelta) => void) => noopUnlisten();
export const onSessionSegments = (_handler: (segments: SessionSegments) => void) => noopUnlisten();
export const onSessionTranscriptWaiting = (_handler: (waiting: TranscriptWaiting) => void) => noopUnlisten();

export async function getAccessState(): Promise<AccessState> { return structuredClone(config.access); }
export async function getMaskedLicenseKey(): Promise<string | null> { return null; }
export async function activateLicense(_key: string): Promise<ActivationResult> { return { kind: 'valid', expiresAt: null }; }
export async function deactivateLicense(): Promise<void> {}
export async function openExternalLink(_url: string): Promise<void> {}
export const onLicenseChanged = (_handler: (state: AccessState) => void) => noopUnlisten();
export function accessDenied(_error: unknown): AccessState | null { return null; }
