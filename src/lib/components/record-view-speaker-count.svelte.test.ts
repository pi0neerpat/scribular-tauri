// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { mount, tick, unmount } from 'svelte';
import type { SessionProgress } from '../types/SessionProgress';
import type { Session } from '../types/Session';
import type { SessionLevel } from '../types/SessionLevel';

const cancelJob = vi.fn();
const currentRecording = vi.fn();
const getRecordingSettings = vi.fn();
const getRecordingSource = vi.fn();
const getOnboardingState = vi.fn();
const markAppAudioExplainerShown = vi.fn();
const microphonePermissionBlocked = vi.fn();
const systemAudioPermissionStatus = vi.fn();
const openPrivacySettings = vi.fn();
const setRecordingSource = vi.fn();
const recordingState = vi.fn();
const onRecordingState = vi.fn();
const onSessionLevels = vi.fn();
const listAudioApps = vi.fn();
const deniedPrivacy = vi.fn(() => null as 'microphone' | 'systemAudio' | null);
const getSession = vi.fn();
const notifyTrayStartFailure = vi.fn(async () => {});
const onSessionProgress = vi.fn();
const onSessionTranscriptWaiting = vi.fn(async (_handler: (state: { sessionId: string; waiting: boolean }) => void) => () => {});
const onSessionSegments = vi.fn();
const startRecording = vi.fn();
const stopRecording = vi.fn();
const getSummaryAvailability = vi.fn().mockResolvedValue('ready');
const onSummaryAvailability = vi.fn(async () => () => {});
let emitProgress: ((progress: SessionProgress) => void) | undefined;
let emitRecordingState: ((state: { sessionId: string; status: 'running'; activeElapsedMs: number; targetApp: string; appAudioStatus: 'permissionRequired' | 'capturing' | 'unavailable' }) => void) | undefined;
let emitTranscriptWaiting: ((state: { sessionId: string; waiting: boolean }) => void) | undefined;
vi.mock('../api', () => ({
  accessDenied: () => null, cancelJob, cancelTrayStart: vi.fn(async () => {}), currentRecording, deniedPrivacy, getRecordingSettings, getSession,
  getRecordingSource, setRecordingSource, getOnboardingState, markAppAudioExplainerShown,
  microphonePermissionBlocked, getDefaultMicrophoneName: vi.fn(async () => 'MacBook Pro Microphone'), openCallApp: vi.fn(async () => {}), systemAudioPermissionStatus, recordingState, onRecordingState, onSessionLevels,
  listAudioApps, openPrivacySettings, pauseRecording: vi.fn(), resumeRecording: vi.fn(),
  onSessionProgress, onSessionTranscriptWaiting, onSessionSegments, startRecording, stopRecording,
  getPromptList: vi.fn(() => new Promise(() => {})), listSummaryModels: vi.fn(async () => []), setActivePrompt: vi.fn(),
  getSummaryAvailability, onSummaryAvailability,
  notifyTrayStartFailure,
  subscribeSummaryAvailability: async (callback: (state: string) => void) => { callback(await getSummaryAvailability()); return () => {}; },
}));
const { default: RecordView } = await import('./RecordView.svelte');

const settings = (multiSpeaker: boolean) => ({
  inputMode: 'mic', targetApp: null, multiSpeaker, promptId: 'default', keepAudio: false,
});
const recording = { id: 'recording-1', inputMode: 'mic', status: 'recording', createdAt: 0 };

beforeEach(() => {
  HTMLDialogElement.prototype.showModal ??= function () { this.open = true; };
  HTMLDialogElement.prototype.close ??= function () { this.open = false; };
  sessionStorage.clear();
  currentRecording.mockResolvedValue(null);
  getRecordingSettings.mockResolvedValue(settings(true));
  getRecordingSource.mockResolvedValue({ location: 'inRoom', targetApp: null });
  getOnboardingState.mockResolvedValue({ completed: true, appAudioExplainerShown: false, firstNoteTipDismissed: false });
  markAppAudioExplainerShown.mockResolvedValue(undefined);
  microphonePermissionBlocked.mockResolvedValue(false);
  systemAudioPermissionStatus.mockResolvedValue('unknown');
  openPrivacySettings.mockResolvedValue(undefined);
  recordingState.mockResolvedValue(null);
  onRecordingState.mockResolvedValue(() => {});
  emitRecordingState = undefined;
  onSessionLevels.mockResolvedValue(() => {});
  listAudioApps.mockResolvedValue([{ name: 'Playing Other App', icon: null }]);
  setRecordingSource.mockResolvedValue(undefined);
  getSession.mockResolvedValue(null);
  onSessionProgress.mockResolvedValue(() => {});
  emitProgress = undefined;
  emitTranscriptWaiting = undefined;
  onSessionSegments.mockResolvedValue(() => {});
  onSessionTranscriptWaiting.mockImplementation(async (handler) => {
    emitTranscriptWaiting = handler;
    return () => {};
  });
  startRecording.mockResolvedValue(recording);
  stopRecording.mockResolvedValue(undefined);
  deniedPrivacy.mockReturnValue(null);
});
afterEach(() => vi.clearAllMocks());

async function renderRecordView(extra: Record<string, unknown> = {}) {
  const target = document.createElement('div');
  document.body.append(target);
  const app = mount(RecordView, { target, props: { speech: { modelId: 'whisper-base', state: 'ready', downloadedBytes: 100, totalBytes: 100, error: null }, ...extra } });
  await vi.waitFor(() => expect(target.querySelector('button')).not.toBeNull());
  return { target, app };
}

async function clickButton(target: HTMLElement, name: string) {
  const button = [...target.querySelectorAll('button')].find((node) => (node.getAttribute('aria-label') ?? node.textContent?.trim()) === name);
  expect(button, `button ${name}`).toBeTruthy();
  button!.click();
  await Promise.resolve();
}

describe('recording speaker-count prompt', () => {
  it('requests app audio and reopens the sheet when access is still denied', async () => {
    listAudioApps.mockRejectedValueOnce(new Error('system audio recording permission denied'));
    deniedPrivacy.mockReturnValueOnce('systemAudio');
    const { target, app } = await renderRecordView();
    await vi.waitFor(() => expect((target.querySelector('input[type="radio"]') as HTMLInputElement).disabled).toBe(false));
    expect(target.querySelector('input[value="system"]')).toBeNull();
    const call = target.querySelectorAll<HTMLInputElement>('input[type="radio"]')[1];
    call.click();
    await vi.waitFor(() => expect(target.querySelector('[aria-label="App audio access"]')).not.toBeNull());
    expect(markAppAudioExplainerShown).toHaveBeenCalledOnce();
    expect(listAudioApps).toHaveBeenCalledExactlyOnceWith(true);
    expect(openPrivacySettings).not.toHaveBeenCalled();
    expect(target.textContent).toContain('Permission unconfirmed');
    await clickButton(target, 'Open System Settings');
    expect(openPrivacySettings).toHaveBeenCalledExactlyOnceWith('systemAudio');
    await clickButton(target, 'Not Now');
    await vi.waitFor(() => expect(target.querySelector('[aria-label="App audio access"]')).toBeNull());
    expect(setRecordingSource).toHaveBeenCalledWith({ location: 'inRoom', targetApp: null });
    expect(target.querySelectorAll<HTMLInputElement>('input[type="radio"]')[0].checked).toBe(true);
    expect(call.checked).toBe(false);
    listAudioApps.mockRejectedValueOnce(new Error('system audio recording permission denied'));
    deniedPrivacy.mockReturnValueOnce('systemAudio');
    call.click();
    await vi.waitFor(() => expect(target.querySelector('[aria-label="App audio access"]')).not.toBeNull());
    expect(markAppAudioExplainerShown).toHaveBeenCalledOnce();
    expect(call.checked).toBe(true);
    expect(target.querySelector<HTMLButtonElement>('button[aria-label="Start recording"]')?.disabled).toBe(true);
    expect(startRecording).not.toHaveBeenCalled();
    unmount(app);
    target.remove();
  });
  it('retries a failed flag write and skips the explainer on relaunch', async () => {
    markAppAudioExplainerShown.mockRejectedValueOnce(new Error('store unavailable'));
    const first = await renderRecordView();
    await vi.waitFor(() => expect((first.target.querySelector('input[type="radio"]') as HTMLInputElement).disabled).toBe(false));
    first.target.querySelectorAll<HTMLInputElement>('input[type="radio"]')[1].click();
    await vi.waitFor(() => expect(first.target.textContent).toContain('store unavailable'));
    expect(openPrivacySettings).not.toHaveBeenCalled();
    await clickButton(first.target, 'Retry');
    await vi.waitFor(() => expect(markAppAudioExplainerShown).toHaveBeenCalledTimes(2));
    expect(openPrivacySettings).not.toHaveBeenCalled();
    unmount(first.app);
    first.target.remove();

    getOnboardingState.mockResolvedValue({ completed: true, appAudioExplainerShown: true, firstNoteTipDismissed: false });
    const second = await renderRecordView();
    await vi.waitFor(() => expect((second.target.querySelector('input[type="radio"]') as HTMLInputElement).disabled).toBe(false));
    second.target.querySelectorAll<HTMLInputElement>('input[type="radio"]')[1].click();
    await vi.waitFor(() => expect(second.target.querySelector('[aria-label="Choose a call app"]')).not.toBeNull());
    expect(second.target.querySelector('[aria-label="App audio access"]')).toBeNull();
    unmount(second.app);
    second.target.remove();
  });
  it('makes the app picker the primary action once macOS grants access', async () => {
    systemAudioPermissionStatus.mockResolvedValue('granted');
    const { target, app } = await renderRecordView();
    await vi.waitFor(() => expect((target.querySelector('input[type="radio"]') as HTMLInputElement).disabled).toBe(false));
    target.querySelectorAll<HTMLInputElement>('input[type="radio"]')[1].click();
    await vi.waitFor(() => expect(target.textContent).toContain('App audio access: Granted'));
    const sheet = target.querySelector<HTMLElement>('[aria-label="App audio access"]')!;
    expect(sheet.textContent).not.toContain('Choose an app to try recording');
    expect([...sheet.querySelectorAll('button')].filter((button) => button.textContent?.includes('Choose an app'))).toHaveLength(1);
    const primary = sheet.querySelector<HTMLButtonElement>('.sheet-actions button:last-child')!;
    expect(primary.textContent?.trim()).toBe('Choose an app');
    primary.click();
    await vi.waitFor(() => expect(target.querySelector('[aria-label="Choose a call app"]')).not.toBeNull());
    expect(target.querySelector('[aria-label="App audio access"]')).toBeNull();
    expect(startRecording).not.toHaveBeenCalled();
    unmount(app);
    target.remove();
  });
  it('keeps a helper timeout visible after permission polling and retries the helper', async () => {
    listAudioApps.mockRejectedValueOnce('AudioCapCLI list timed out');
    const { target, app } = await renderRecordView();
    await vi.waitFor(() => expect(target.querySelector('input:enabled[value="onCall"]')).not.toBeNull());
    target.querySelector<HTMLInputElement>('input[value="onCall"]')!.click();
    const sheet = await vi.waitFor(() => {
      const dialog = target.querySelector<HTMLElement>('[aria-label="App audio access"]');
      expect(dialog?.querySelector('[role="alert"]')?.textContent).toContain('AudioCapCLI list timed out');
      return dialog!;
    });
    document.dispatchEvent(new Event('visibilitychange'));
    await vi.waitFor(() => expect(systemAudioPermissionStatus).toHaveBeenCalledTimes(2));
    expect(sheet.textContent).toContain('AudioCapCLI list timed out');
    expect(sheet.textContent).not.toContain('Waiting for you to turn it on');
    await clickButton(sheet, 'Retry');
    await vi.waitFor(() => expect(sheet.textContent).toContain('App audio access: Granted'));
    expect(sheet.querySelector('[role="alert"]')).toBeNull();
    expect(listAudioApps.mock.calls).toEqual([[true], [true]]);
    unmount(app);
    target.remove();
  });

  it('ignores an old helper failure after leaving and reopening the sheet', async () => {
    let rejectOldRequest!: (message: string) => void;
    listAudioApps.mockReturnValueOnce(new Promise<never>((_, reject) => { rejectOldRequest = reject; }));
    const { target, app } = await renderRecordView();
    await vi.waitFor(() => expect(target.querySelector('input:enabled[value="onCall"]')).not.toBeNull());
    const call = target.querySelector<HTMLInputElement>('input[value="onCall"]')!;
    call.click();
    await vi.waitFor(() => expect(target.querySelector('[aria-label="App audio access"]')).not.toBeNull());
    await clickButton(target, 'Not Now');
    await vi.waitFor(() => expect(target.querySelector('[aria-label="App audio access"]')).toBeNull());
    listAudioApps.mockRejectedValueOnce('system audio recording permission denied');
    deniedPrivacy.mockReturnValueOnce('systemAudio');
    call.click();
    await vi.waitFor(() => expect(target.textContent).toContain('Permission unconfirmed'));
    rejectOldRequest('Stale helper timeout');
    await tick();
    expect(target.textContent).not.toContain('Stale helper timeout');
    unmount(app);
    target.remove();
  });

  it('clears a transient permission-status read error on retry', async () => {
    systemAudioPermissionStatus.mockRejectedValueOnce(new Error('status unavailable'));
    const { target, app } = await renderRecordView();
    await vi.waitFor(() => expect((target.querySelector('input[type="radio"]') as HTMLInputElement).disabled).toBe(false));
    target.querySelectorAll<HTMLInputElement>('input[type="radio"]')[1].click();
    await vi.waitFor(() => expect(target.textContent).toContain('status unavailable'));
    await clickButton(target, 'Retry');
    await vi.waitFor(() => expect(target.textContent).not.toContain('status unavailable'));
    unmount(app);
    target.remove();
  });
  it('shows an unconfirmed app-audio permission and clears it when capture attaches', async () => {
    getRecordingSource.mockResolvedValue({ location: 'onCall', targetApp: 'Zoom' });
    onRecordingState.mockImplementation(async (handler) => { emitRecordingState = handler; return () => {}; });
    const { target, app } = await renderRecordView();
    await vi.waitFor(() => expect(target.querySelector('button[aria-label="App: Zoom"]')).not.toBeNull());
    await clickButton(target, 'Start recording');
    await vi.waitFor(() => expect(target.textContent).toContain('Stop'));
    const controls = target.querySelector('.record-controls');
    expect(controls?.querySelector('.clock')).toBeTruthy();
    expect(controls?.querySelector('[aria-label="Stop"]')).toBeTruthy();
    expect(controls?.querySelector('[role="toolbar"]')).toBeNull();
    expect(target.textContent).not.toContain('Retry app audio');
    emitRecordingState!({ sessionId: recording.id, status: 'running', activeElapsedMs: 0, targetApp: 'Zoom', appAudioStatus: 'permissionRequired' });
    await vi.waitFor(() => expect(target.querySelector('[role="alert"]')?.textContent).toContain('App audio permission is required or unconfirmed.'));
    expect(target.textContent).not.toContain('Retry app audio');
    emitRecordingState!({ sessionId: recording.id, status: 'running', activeElapsedMs: 0, targetApp: 'Zoom', appAudioStatus: 'capturing' });
    await vi.waitFor(() => expect(target.textContent).not.toContain('App audio permission is required or unconfirmed.'));
    unmount(app);
    target.remove();
  });
  it('closes the first-call sheet when a tray start succeeds before progress arrives', async () => {
    getRecordingSource.mockResolvedValue({ location: 'onCall', targetApp: 'Zoom' });
    const { target, app } = await renderRecordView();
    await vi.waitFor(() => expect(target.querySelector('button[aria-label="App: Zoom"]')).not.toBeNull());
    await vi.waitFor(() => expect(target.querySelectorAll<HTMLInputElement>('input[type="radio"]')[0].disabled).toBe(false));
    target.querySelectorAll<HTMLInputElement>('input[type="radio"]')[0].click();
    await vi.waitFor(() => expect(target.querySelectorAll<HTMLInputElement>('input[type="radio"]')[0].checked).toBe(true));
    await vi.waitFor(() => expect(target.querySelectorAll<HTMLInputElement>('input[type="radio"]')[1].disabled).toBe(false));
    target.querySelectorAll<HTMLInputElement>('input[type="radio"]')[1].click();
    await vi.waitFor(() => expect(target.querySelector('[aria-label="App audio access"]')).not.toBeNull());
    window.dispatchEvent(new CustomEvent('tray-start-recording', { detail: 7 }));
    await vi.waitFor(() => expect(startRecording).toHaveBeenCalledWith('micAndSystem', 'Zoom', expect.any(String), 7));
    await vi.waitFor(() => expect(target.querySelector('[aria-label="App audio access"]')).toBeNull());
    unmount(app);
    target.remove();
  });
  it('reports the missing call app as a specific tray start failure', async () => {
    getRecordingSource.mockResolvedValue({ location: 'onCall', targetApp: null });
    const { target, app } = await renderRecordView();
    window.dispatchEvent(new CustomEvent('tray-start-recording', { detail: 7 }));
    await vi.waitFor(() => expect(notifyTrayStartFailure).toHaveBeenCalledExactlyOnceWith('Choose an app before recording a call.'));
    expect(startRecording).not.toHaveBeenCalled();
    unmount(app);
    target.remove();
  });
  it('shows app-audio-unavailable only in the inline pill with details beside a recording error', async () => {
    let emitLevel!: (level: SessionLevel) => void;
    onSessionLevels.mockImplementation(async (handler) => { emitLevel = handler; return () => {}; });
    getRecordingSource.mockResolvedValue({ location: 'onCall', targetApp: 'Zoom' });
    onRecordingState.mockImplementation(async (handler) => { emitRecordingState = handler; return () => {}; });
    startRecording.mockResolvedValue({ ...recording, inputMode: 'micAndSystem' });
    stopRecording.mockRejectedValueOnce(new Error('stop failed'));
    const { target, app } = await renderRecordView();
    try {
      await vi.waitFor(() => expect(target.querySelector('button[aria-label="App: Zoom"]')).not.toBeNull());
      await clickButton(target, 'Start recording');
      await vi.waitFor(() => expect(target.textContent).toContain('Stop'));
      await clickButton(target, 'Stop');
      await clickButton(target, '2 people');
      await vi.waitFor(() => expect(target.textContent).toContain('stop failed'));

      emitRecordingState!({ sessionId: recording.id, status: 'running', activeElapsedMs: 0, targetApp: 'Zoom', appAudioStatus: 'unavailable' });
      emitLevel({ sessionId: recording.id, source: 'system', hearing: 'warning', level: 0, activeElapsedMs: 25_000 });
      await vi.waitFor(() => expect(target.querySelector('.hearing-slot .hearing-warning[role="status"]')?.textContent).toContain('App audio unavailable'));

      expect(target.querySelector('.record-top [role="alert"]')?.textContent).toContain('stop failed');
      expect(target.querySelector('.record-top [role="status"]')).toBeNull();
      expect(target.querySelector('.record-top')?.textContent).not.toContain('App audio is unavailable.');
      expect(target.querySelectorAll('[role="status"]')).toHaveLength(1);
      expect(target.querySelector('.hearing-slot .hearing-warning')?.textContent).toContain('Mic recording');

      const detailsBtn = target.querySelector<HTMLButtonElement>('.hearing-slot .hearing-details-btn')!;
      detailsBtn.click();
      await tick();
      expect(target.querySelector('.hearing-slot .hearing-details-popover')?.textContent).toContain('App audio is unavailable. Your microphone is still recording.');

      emitRecordingState!({ sessionId: recording.id, status: 'running', activeElapsedMs: 26_000, targetApp: 'Zoom', appAudioStatus: 'capturing' });
      emitLevel({ sessionId: recording.id, source: 'system', hearing: 'hearing', level: 0.4, activeElapsedMs: 26_000 });
      await vi.waitFor(() => expect(target.querySelector('.hearing-slot .hearing-warning')).toBeNull());
      expect(target.querySelector('.hearing-slot .hearing-details-popover')).toBeNull();
      expect(target.querySelector('.hearing-slot .hearing-text')?.textContent).toBe('Hearing you and Zoom');
    } finally {
      unmount(app);
      target.remove();
    }
  });
  it('shows only the permission notice when microphone access is denied', async () => {
    startRecording.mockRejectedValueOnce(new Error('microphone permission denied'));
    deniedPrivacy.mockReturnValueOnce('microphone');
    const { target, app } = await renderRecordView();
    await clickButton(target, 'Start recording');
    await vi.waitFor(() => expect(target.textContent).toContain('Microphone access is off.'));
    expect(target.querySelectorAll('[role="alert"]')).toHaveLength(1);
    expect(target.textContent).not.toContain('microphone permission denied');
    unmount(app);
    target.remove();
  });
  it('shows a blocked microphone on launch and checks again on return from Settings', async () => {
    microphonePermissionBlocked.mockResolvedValue(true);
    const { target, app } = await renderRecordView();
    const start = target.querySelector<HTMLButtonElement>('button[aria-label="Start recording"]')!;
    await vi.waitFor(() => expect(target.textContent).toContain('Microphone access is off.'));
    expect(start.disabled).toBe(true);
    await clickButton(target, 'Open Microphone Settings');
    expect(openPrivacySettings).toHaveBeenCalledExactlyOnceWith('microphone');
    expect(startRecording).not.toHaveBeenCalled();

    microphonePermissionBlocked.mockResolvedValue(false);
    window.dispatchEvent(new Event('focus'));
    await vi.waitFor(() => expect(start.disabled).toBe(false));
    expect(target.textContent).not.toContain('Microphone access is off.');
    unmount(app);
    target.remove();
  });
  it('chooses and persists a call app from the record screen', async () => {
    listAudioApps.mockRejectedValueOnce('System audio permission required');
    deniedPrivacy.mockReturnValueOnce('systemAudio');
    const { target, app } = await renderRecordView();
    await vi.waitFor(() => expect((target.querySelector('input[type="radio"]') as HTMLInputElement).disabled).toBe(false));
    const call = target.querySelectorAll<HTMLInputElement>('input[type="radio"]')[1];
    call.click();
    const sheet = await vi.waitFor(() => {
      const dialog = target.querySelector<HTMLElement>('[aria-label="App audio access"]');
      expect(dialog?.textContent).toContain('Let Scribular hear app audio');
      return dialog!;
    });
    expect(sheet.querySelector('.settings-row img')?.getAttribute('src')).toContain('32x32.png');
    expect([...sheet.querySelectorAll('button')].map((button) => button.textContent?.trim())).toEqual(['Not Now', 'Open System Settings']);
    await clickButton(sheet, 'Open System Settings');
    expect(openPrivacySettings).toHaveBeenCalledExactlyOnceWith('systemAudio');
    systemAudioPermissionStatus.mockResolvedValue('granted');
    document.dispatchEvent(new Event('visibilitychange'));
    await vi.waitFor(() => expect(sheet.textContent).toContain('App audio access: Granted'));
    await clickButton(sheet, 'Choose an app to try recording');
    await vi.waitFor(() => expect(target.textContent).toContain('Playing Other App'));
    await clickButton(target, 'Playing Other App');
    expect(setRecordingSource).toHaveBeenCalledWith({ location: 'onCall', targetApp: 'Playing Other App' });
    await vi.waitFor(() => expect(target.querySelector('button[aria-label="App: Playing Other App"]')).not.toBeNull());
    expect(target.textContent).toContain('Playing Other App is open');
    await clickButton(target, 'Start recording');
    expect(startRecording).toHaveBeenCalledWith('micAndSystem', 'Playing Other App', expect.any(String), undefined);
    unmount(app);
    target.remove();
  });

  it('keeps Start available for a closed app and restores picker focus on Escape', async () => {
    getRecordingSource.mockResolvedValue({ location: 'onCall', targetApp: 'Zoom' });
    const { target, app } = await renderRecordView();
    await vi.waitFor(() => expect(target.textContent).toContain("Zoom isn't open"));
    expect(target.querySelector<HTMLButtonElement>('button[aria-label="Start recording"]')?.disabled).toBe(false);
    await clickButton(target, 'App: Zoom');
    const picker = target.querySelector('[aria-label="Choose a call app"]')!;
    expect(picker.querySelector('[aria-label="Not open"] button[aria-label="Zoom"]')).not.toBeNull();
    picker.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    await vi.waitFor(() => expect(target.querySelector('[aria-label="Choose a call app"]')).toBeNull());
    expect(document.activeElement?.getAttribute('aria-label')).toBe('App: Zoom');
    unmount(app);
    target.remove();
  });

  it('keeps the app picker inactive during a slow Start', async () => {
    getRecordingSource.mockResolvedValue({ location: 'onCall', targetApp: 'Zoom' });
    startRecording.mockReturnValue(new Promise(() => {}));
    const { target, app } = await renderRecordView();
    await vi.waitFor(() => expect(target.querySelector('button[aria-label="App: Zoom"]')).not.toBeNull());
    await clickButton(target, 'Start recording');
    await vi.waitFor(() => expect(startRecording).toHaveBeenCalled());
    const picker = target.querySelector<HTMLButtonElement>('button[aria-label="App: Zoom"]')!;
    expect(picker.disabled).toBe(true);
    picker.click();
    expect(target.querySelector('[aria-label="Choose a call app"]')).toBeNull();
    unmount(app);
    target.remove();
  });

  it('dismisses the picker on an outside click and clears the permission notice in the room', async () => {
    getRecordingSource.mockResolvedValue({ location: 'onCall', targetApp: 'Zoom' });
    const { target, app } = await renderRecordView();
    await vi.waitFor(() => expect(target.querySelector('button[aria-label="App: Zoom"]')).not.toBeNull());
    await clickButton(target, 'App: Zoom');
    await vi.waitFor(() => expect(target.querySelector('[aria-label="Choose a call app"]')).not.toBeNull());
    document.body.dispatchEvent(new MouseEvent('pointerdown', { bubbles: true }));
    await vi.waitFor(() => expect(target.querySelector('[aria-label="Choose a call app"]')).toBeNull());

    await clickButton(target, 'App: Zoom');
    listAudioApps.mockRejectedValueOnce(new Error('system audio recording permission denied'));
    deniedPrivacy.mockReturnValueOnce('systemAudio');
    await clickButton(target, 'Refresh');
    await vi.waitFor(() => expect(target.textContent).toContain('App audio permission is required or unconfirmed.'));
    expect(target.textContent).not.toContain('Retry app audio');
    target.querySelectorAll<HTMLInputElement>('input[type="radio"]')[0].click();
    await vi.waitFor(() => expect(target.textContent).not.toContain('App audio permission is required or unconfirmed.'));
    unmount(app);
    target.remove();
  });

  it('keeps a short active transcript expanded after a long paused recording', async () => {
    let emitSegments!: (event: { sessionId: string; source: 'mic'; segments: { startMs: number; endMs: number; text: string }[] }) => void;
    onSessionSegments.mockImplementation(async (handler) => { emitSegments = handler; return () => {}; });
    recordingState.mockResolvedValue({ sessionId: recording.id, status: 'paused', activeElapsedMs: 10_000 });
    const clock = vi.spyOn(Date, 'now').mockReturnValue(1_000);
    const { target, app } = await renderRecordView();
    await clickButton(target, 'Start recording');
    await vi.waitFor(() => expect(target.textContent).toContain('Stop'));
    expect(target.querySelector('.hearing-slot .hearing-text')?.textContent).toBe('Hearing you');
    expect(target.querySelector('.hearing')?.getAttribute('title')).toBe('Hearing you');
    emitSegments({ sessionId: recording.id, source: 'mic', segments: [{ startMs: 0, endMs: 1000, text: 'hello there' }] });
    await vi.waitFor(() => expect(target.querySelector('pre')?.textContent).toContain('hello there'));
    const toggle = [...target.querySelectorAll('button')].find((b) => b.textContent?.trim() === 'Hide Transcript');
    expect(toggle?.getAttribute('aria-expanded')).toBe('true');
    clock.mockReturnValue(62_000);
    await new Promise((resolve) => setTimeout(resolve, 1100));
    await clickButton(target, 'Stop');
    await clickButton(target, '2 people');
    await vi.waitFor(() => expect(stopRecording).toHaveBeenCalled());
    // R10: Stop hands the session to its page, so the record screen is ready again.
    await vi.waitFor(() => expect(target.querySelector('pre')).toBeNull());
    clock.mockRestore();
    unmount(app);
    target.remove();
  });
  it('shows immediate feedback while the recording is closing', async () => {
    let complete!: (id: string) => void;
    stopRecording.mockReturnValueOnce(new Promise<string>((resolve) => { complete = resolve; }));
    const onStopped = vi.fn();
    const { target, app } = await renderRecordView({ onStopped });
    try {
      await clickButton(target, 'Start recording');
      await vi.waitFor(() => expect(target.querySelector('button[aria-label="Stop"]')).toBeTruthy());
      await clickButton(target, 'Stop');
      await clickButton(target, '2 people');
      await vi.waitFor(() => expect(stopRecording).toHaveBeenCalledTimes(1));
      expect(target.querySelector('[role="status"]')?.textContent?.trim()).toBe('Stopping…');
      complete(recording.id);
      await vi.waitFor(() => expect(onStopped).toHaveBeenCalledWith(recording.id));
    } finally {
      unmount(app);
      target.remove();
    }
  });

  it('allows starting a recording while a summary is running', async () => {
    sessionStorage.setItem('scribular.inFlightSession', 'summary-1');
    getSession.mockResolvedValueOnce({ id: 'summary-1', status: 'summarizing', inputMode: 'mic', createdAt: 0 });
    const { target, app } = await renderRecordView();
    // R10: a stopped session's progress lives on its page; the record screen lets go of it.
    await vi.waitFor(() => expect(sessionStorage.getItem('scribular.inFlightSession')).toBeNull());
    expect(target.textContent).not.toContain('Working…');
    await clickButton(target, 'Start recording');
    await vi.waitFor(() => expect(target.textContent).toContain('Stop'));
    expect(startRecording).toHaveBeenCalledTimes(1);
    unmount(app);
    target.remove();
  });

  it('shows an early transcript-waiting event after startup resolves and hides it when cleared', async () => {
    let resolveStart!: (value: typeof recording) => void;
    startRecording.mockReturnValueOnce(new Promise((resolve) => { resolveStart = resolve; }));
    const { target, app } = await renderRecordView();
    await clickButton(target, 'Start recording');
    await vi.waitFor(() => expect(startRecording).toHaveBeenCalled());

    emitTranscriptWaiting!({ sessionId: recording.id, waiting: true });
    resolveStart(recording);
    await vi.waitFor(() => expect(target.textContent).toContain('Live transcript will start when the current summary finishes.'));

    emitTranscriptWaiting!({ sessionId: recording.id, waiting: false });
    await vi.waitFor(() => expect(target.textContent).not.toContain('Live transcript will start when the current summary finishes.'));
    unmount(app);
    target.remove();
  });

  it('flips the speaker prompt above Stop when there is no room below', async () => {
    const { target, app } = await renderRecordView();
    await clickButton(target, 'Start recording');
    await vi.waitFor(() => expect(target.textContent).toContain('Stop'));
    await clickButton(target, 'Stop');
    const dialog = target.querySelector<HTMLDivElement>('.speaker-popover')!;
    const bounds = vi.spyOn(dialog, 'getBoundingClientRect').mockReturnValue(new DOMRect(0, window.innerHeight - 80, 210, 160));
    dialog.scrollIntoView = vi.fn();

    window.dispatchEvent(new Event('resize'));
    expect(dialog.classList.contains('above-stop')).toBe(true);
    expect(dialog.scrollIntoView).toHaveBeenCalled();

    bounds.mockReturnValue(new DOMRect(0, 100, 210, 160));
    window.dispatchEvent(new Event('resize'));
    expect(dialog.classList.contains('above-stop')).toBe(false);
    unmount(app);
    target.remove();
  });

  it.each([["2 people", 2], ["3 people", 3], ["4 or more", null]] as const)(
    'forwards %s to stopRecording', async (choice, count) => {
      const { target, app } = await renderRecordView();
      await clickButton(target, 'Start recording');
      await vi.waitFor(() => expect(target.textContent).toContain('Stop'));
      await clickButton(target, 'Stop');
      await clickButton(target, choice);
      await vi.waitFor(() => expect(stopRecording).toHaveBeenCalledWith(count));
      unmount(app);
      target.remove();
    },
  );

  it('keeps the recording clock running when Stop fails', async () => {
    const clock = vi.spyOn(Date, 'now').mockReturnValue(1_000);
    stopRecording.mockRejectedValueOnce(new Error('stop failed'));
    const { target, app } = await renderRecordView();
    await clickButton(target, 'Start recording');
    await vi.waitFor(() => expect(target.textContent).toContain('Stop'));
    await clickButton(target, 'Stop');
    await clickButton(target, '2 people');
    await vi.waitFor(() => expect(target.textContent).toContain('stop failed'));
    clock.mockReturnValue(4_000);
    await vi.waitFor(() => expect(target.textContent).toMatch(/Recording…\s+0:03/), { timeout: 2_000 });
    clock.mockRestore();
    unmount(app);
    target.remove();
  });

  it('stores the speaker marker before startup IPC and clears it if startup fails', async () => {
    let resolveStart!: (value: typeof recording) => void;
    startRecording.mockReturnValueOnce(new Promise((resolve) => { resolveStart = resolve; }));
    const { target, app } = await renderRecordView();
    await clickButton(target, 'Start recording');
    await vi.waitFor(() => expect(startRecording).toHaveBeenCalled());
    expect(sessionStorage.getItem('scribular.inFlightMultiSpeaker')).toBe('true');
    resolveStart(recording);
    await vi.waitFor(() => expect(sessionStorage.getItem('scribular.inFlightSession')).toBe(recording.id));
    unmount(app);
    target.remove();

    sessionStorage.clear();
    startRecording.mockRejectedValueOnce(new Error('startup failed'));
    const failed = await renderRecordView();
    await clickButton(failed.target, 'Start recording');
    await vi.waitFor(() => expect(failed.target.textContent).toContain('startup failed'));
    expect(sessionStorage.getItem('scribular.inFlightMultiSpeaker')).toBeNull();
    unmount(failed.app);
    failed.target.remove();

    sessionStorage.clear();
    let rejectOld!: (error: Error) => void;
    startRecording.mockReturnValueOnce(new Promise((_, reject) => { rejectOld = reject; }));
    const old = await renderRecordView();
    await clickButton(old.target, 'Start recording');
    await vi.waitFor(() => expect(startRecording).toHaveBeenCalledTimes(3));
    unmount(old.app);
    old.target.remove();

    let resolveNew!: (value: typeof recording) => void;
    startRecording.mockReturnValueOnce(new Promise((resolve) => { resolveNew = resolve; }));
    const fresh = await renderRecordView();
    await clickButton(fresh.target, 'Start recording');
    await vi.waitFor(() => expect(startRecording).toHaveBeenCalledTimes(4));
    const freshAttempt = sessionStorage.getItem('scribular.inFlightStartAttempt');
    rejectOld(new Error('old startup failed'));
    await vi.waitFor(() => expect(fresh.target.textContent).not.toContain('old startup failed'));
    expect(sessionStorage.getItem('scribular.inFlightMultiSpeaker')).toBe('true');
    expect(sessionStorage.getItem('scribular.inFlightStartAttempt')).toBe(freshAttempt);
    resolveNew(recording);
    await vi.waitFor(() => expect(sessionStorage.getItem('scribular.inFlightSession')).toBe(recording.id));
    unmount(fresh.app);
    fresh.target.remove();
  });

  it('opens the session after an external Stop even while another view is shown (R10)', async () => {
    onSessionProgress.mockImplementation(async (callback) => {
      emitProgress = callback;
      return () => {};
    });
    const onStopped = vi.fn();
    const { target, app } = await renderRecordView({ onStopped, active: false });
    await clickButton(target, 'Start recording');
    await vi.waitFor(() => expect(target.textContent).toContain('Stop'));
    emitProgress!({ sessionId: recording.id, state: 'finalizing', stepIndex: 1, stepCount: 3, message: 'Finalizing' });
    expect(onStopped).toHaveBeenCalledWith(recording.id);
    unmount(app);
    target.remove();
  });

  it('keeps a new attempt marker when an older session finishes', async () => {
    onSessionProgress.mockImplementation(async (callback) => {
      emitProgress = callback;
      return () => {};
    });
    const { target, app } = await renderRecordView();
    await clickButton(target, 'Start recording');
    await vi.waitFor(() => expect(target.textContent).toContain('Stop'));
    emitProgress!({ sessionId: recording.id, state: 'done', stepIndex: 1, stepCount: 1, message: 'Done' });
    await vi.waitFor(() => expect(target.querySelector('button[aria-label="Start recording"]')).not.toBeNull());

    let rejectStart!: (error: Error) => void;
    startRecording.mockReturnValueOnce(new Promise((_, reject) => { rejectStart = reject; }));
    await clickButton(target, 'Start recording');
    await vi.waitFor(() => expect(startRecording).toHaveBeenCalledTimes(2));
    const attempt = sessionStorage.getItem('scribular.inFlightStartAttempt');
    emitProgress!({ sessionId: recording.id, state: 'done', stepIndex: 1, stepCount: 1, message: 'Done' });
    expect(sessionStorage.getItem('scribular.inFlightStartAttempt')).toBe(attempt);
    expect(sessionStorage.getItem('scribular.inFlightMultiSpeaker')).toBe('true');
    rejectStart(new Error('new startup failed'));
    await vi.waitFor(() => expect(target.textContent).toContain('new startup failed'));
    expect(sessionStorage.getItem('scribular.inFlightStartAttempt')).toBeNull();
    expect(sessionStorage.getItem('scribular.inFlightMultiSpeaker')).toBeNull();
    unmount(app);
    target.remove();
  });

  it('uses the recording-start setting after the saved setting changes and closes on Escape', async () => {
    const { target, app } = await renderRecordView();
    await clickButton(target, 'Start recording');
    await vi.waitFor(() => expect(target.textContent).toContain('Stop'));

    getRecordingSettings.mockResolvedValue(settings(false));
    const stopButton = target.querySelector('button[aria-label="Stop"]');
    await clickButton(target, 'Stop');
    const dialog = target.querySelector('[role="dialog"]')!;
    await vi.waitFor(() => expect(dialog.contains(document.activeElement)).toBe(true));
    expect(dialog.getAttribute('aria-modal')).toBe('true');
    expect(document.activeElement?.textContent).toBe('2 people');
    expect(target.querySelector<HTMLElement>('.recording')!.inert).toBe(true);
    const choices = dialog.querySelectorAll('button');
    choices[choices.length - 1].focus();
    dialog.dispatchEvent(new KeyboardEvent('keydown', { key: 'Tab', bubbles: true, cancelable: true }));
    expect(document.activeElement).toBe(choices[0]);
    choices[0].focus();
    dialog.dispatchEvent(new KeyboardEvent('keydown', { key: 'Tab', shiftKey: true, bubbles: true, cancelable: true }));
    expect(document.activeElement).toBe(choices[choices.length - 1]);
    dialog.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    await vi.waitFor(() => expect(target.querySelector('[role="dialog"]')).toBeNull());
    expect(target.querySelector<HTMLElement>('.recording')!.inert).toBe(false);
    expect(stopRecording).not.toHaveBeenCalled();
    expect(document.activeElement).toBe(stopButton);
    expect(getRecordingSettings).toHaveBeenCalledTimes(1);
    unmount(app);
    target.remove();
  });

  it('uses 2 people when Return is pressed on the speaker prompt', async () => {
    const { target, app } = await renderRecordView();
    await clickButton(target, 'Start recording');
    await vi.waitFor(() => expect(target.querySelector('button[aria-label="Stop"]')).not.toBeNull());
    await clickButton(target, 'Stop');
    const dialog = target.querySelector<HTMLElement>('[role="dialog"]')!;
    dialog.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
    await vi.waitFor(() => expect(stopRecording).toHaveBeenCalledExactlyOnceWith(2));
    unmount(app);
    target.remove();
  });

  it('distinguishes an attached silent app from a delayed warning and audible app audio', async () => {
    let emitLevel!: (level: SessionLevel) => void;
    onSessionLevels.mockImplementation(async (handler) => { emitLevel = handler; return () => {}; });
    getRecordingSource.mockResolvedValue({ location: 'onCall', targetApp: 'Zoom' });
    recordingState.mockResolvedValue({ sessionId: recording.id, status: 'running', activeElapsedMs: 0, targetApp: 'Zoom', appAudioStatus: 'capturing' });
    startRecording.mockResolvedValue({ ...recording, inputMode: 'micAndSystem' });
    const { target, app } = await renderRecordView();
    await clickButton(target, 'Start recording');
    await vi.waitFor(() => expect(target.querySelector('meter[aria-label="App audio level"]')).not.toBeNull());

    const appLevel: SessionLevel = { sessionId: recording.id, source: 'system', hearing: 'silent', level: 0, activeElapsedMs: 100 };
    emitLevel(appLevel);
    await Promise.resolve();
    expect(target.textContent).not.toContain('Hearing you and Zoom');
    expect(target.querySelector('[role="status"]')).toBeNull();

    emitLevel({ ...appLevel, hearing: 'warning', activeElapsedMs: 25_000 });
    await vi.waitFor(() => expect(target.querySelector('[role="status"]')?.textContent).toContain('Not hearing Zoom yet'));
    emitLevel({ ...appLevel, hearing: 'hearing', level: .5, activeElapsedMs: 25_100 });
    await vi.waitFor(() => expect(target.textContent).toContain('Hearing you and Zoom'));
    expect(target.querySelector('[role="status"]')).toBeNull();
    expect(target.querySelector('meter[aria-label="App audio level"]')?.getAttribute('value')).toBe('0.5');
    unmount(app);
    target.remove();
  });

  it('keeps hearing and transcript updates in their recording layout regions', async () => {
    let emitLevel!: (level: SessionLevel) => void;
    let emitSegments!: (event: { sessionId: string; source: 'mic'; segments: { startMs: number; endMs: number; text: string }[] }) => void;
    onSessionLevels.mockImplementation(async (handler) => { emitLevel = handler; return () => {}; });
    onSessionSegments.mockImplementation(async (handler) => { emitSegments = handler; return () => {}; });
    const targetApp = 'Brave Browser Helper (Aperitif)';
    getRecordingSource.mockResolvedValue({ location: 'onCall', targetApp });
    recordingState.mockResolvedValue({ sessionId: recording.id, status: 'running', activeElapsedMs: 0, targetApp, appAudioStatus: 'capturing' });
    startRecording.mockResolvedValue({ ...recording, inputMode: 'micAndSystem' });
    const { target, app } = await renderRecordView();
    try {
      expect(target.querySelector('.record-plate.is-recording')).toBeNull();
      await clickButton(target, 'Start recording');
      await vi.waitFor(() => expect(target.querySelector('.record-plate.is-recording')).not.toBeNull());
      const controls = target.querySelector('.record-controls')!;
      const recordingPanel = controls.querySelector('.recording')!;
      const slot = recordingPanel.querySelector('.hearing-slot')!;
      const notices = target.querySelector('.record-notices')!;
      const appLevel: SessionLevel = { sessionId: recording.id, source: 'system', hearing: 'silent', level: 0, activeElapsedMs: 100 };
      emitLevel(appLevel);
      await tick();
      expect(slot.childElementCount).toBe(0);
      expect(notices.childElementCount).toBe(0);

      emitLevel({ ...appLevel, hearing: 'warning', activeElapsedMs: 25_000 });
      await tick();
      const warningPill = slot.querySelector('.hearing-warning[role="status"]')!;
      expect(warningPill.textContent).toContain(`Not hearing ${targetApp} yet`);
      expect(warningPill.textContent).toContain('Mic recording');
      expect(notices.querySelector('.hearing-warning')).toBeNull();
      expect(notices.childElementCount).toBe(0);
      expect(recordingPanel.querySelector('.hearing-slot')).toBe(slot);

      const detailsBtn = slot.querySelector<HTMLButtonElement>('.hearing-details-btn')!;
      expect(detailsBtn.getAttribute('aria-expanded')).toBe('false');
      expect(slot.querySelector('.hearing-details-popover')).toBeNull();
      detailsBtn.click();
      await tick();
      expect(detailsBtn.getAttribute('aria-expanded')).toBe('true');
      const popover = slot.querySelector('.hearing-details-popover')!;
      expect(popover.textContent).toContain(`Not hearing ${targetApp} yet. Your microphone is recording. If your client is talking and this bar stays empty, check that your call is connected in ${targetApp}.`);

      window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
      await tick();
      expect(slot.querySelector('.hearing-details-popover')).toBeNull();
      expect(document.activeElement).toBe(detailsBtn);

      detailsBtn.click();
      await tick();
      expect(slot.querySelector('.hearing-details-popover')).not.toBeNull();
      document.body.dispatchEvent(new MouseEvent('pointerdown', { bubbles: true }));
      await tick();
      expect(slot.querySelector('.hearing-details-popover')).toBeNull();

      detailsBtn.click();
      await tick();
      emitLevel({ ...appLevel, hearing: 'hearing', level: .5, activeElapsedMs: 25_100 });
      await tick();
      expect(slot.querySelector('.hearing-details-popover')).toBeNull();
      const hearingText = `Hearing you and ${targetApp}`;
      expect(slot.querySelector('.hearing')?.getAttribute('title')).toBe(hearingText);
      expect(slot.querySelector('.hearing-text')?.textContent).toBe(hearingText);
      const appLabel = recordingPanel.querySelector('.meter-label[title]');
      expect(appLabel?.getAttribute('title')).toBe(targetApp);
      expect(appLabel?.querySelector('.meter-label-text')?.textContent).toBe(targetApp);
      expect(notices.childElementCount).toBe(0);

      const controlChildren = [...controls.children];
      const recordingChildren = [...recordingPanel.children];
      emitTranscriptWaiting!({ sessionId: recording.id, waiting: true });
      await tick();
      expect(notices.querySelector('.waiting')?.textContent).toContain('Live transcript will start');
      expect(recordingPanel.querySelector('.waiting')).toBeNull();

      emitSegments({ sessionId: recording.id, source: 'mic', segments: [{ startMs: 0, endMs: 1000, text: 'hello there' }] });
      await tick();
      expect(notices.querySelector('.transcript pre')?.textContent).toContain('hello there');
      expect(notices.querySelector('.waiting')).toBeNull();
      await clickButton(target, 'Hide Transcript');
      await tick();
      expect(notices.querySelector('.transcript button')?.textContent?.trim()).toBe('Show Transcript');
      expect(notices.querySelector('.transcript pre')).toBeNull();
      expect(target.querySelector('.record-controls')).toBe(controls);
      expect([...controls.children]).toEqual(controlChildren);
      expect([...recordingPanel.children]).toEqual(recordingChildren);
      const stage = target.querySelector('.record-stage')!;
      expect([...stage.children].map((el) => el.className.split(' ')[0])).toEqual(['record-top', 'record-controls', 'record-notices']);
    } finally {
      unmount(app);
      target.remove();
    }
  });

  it('omits title text from the recording toolbar in both idle and recording states', async () => {
    const { target, app } = await renderRecordView({ coachInterrupted: true });
    try {
      const toolbar = target.querySelector('header[role="toolbar"]')!;
      expect(toolbar.querySelector('h1, h2')).toBeNull();
      expect(toolbar.textContent?.trim()).toBe('');

      await clickButton(target, 'Start recording');
      await vi.waitFor(() => expect(target.querySelector('.record-stage')).not.toBeNull());
      expect(toolbar.querySelector('h1, h2')).toBeNull();
      expect(toolbar.textContent?.trim()).toBe('');
      expect(target.querySelector('.record-stage .record-top .coach-notice')).not.toBeNull();
      expect(target.querySelector('.record-toolbar .coach-notice')).toBeNull();
    } finally {
      unmount(app);
      target.remove();
    }
  });
});
