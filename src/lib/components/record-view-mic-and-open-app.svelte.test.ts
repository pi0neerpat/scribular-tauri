// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { mount, unmount } from 'svelte';

const getDefaultMicrophoneName = vi.fn();
const openCallApp = vi.fn();
const listAudioApps = vi.fn();
const getRecordingSource = vi.fn();
const setRecordingSource = vi.fn();
const microphonePermissionBlocked = vi.fn();

vi.mock('../api', () => ({
  accessDenied: () => null,
  cancelJob: vi.fn(),
  cancelTrayStart: vi.fn(async () => {}),
  currentRecording: vi.fn(async () => null),
  deniedPrivacy: vi.fn(() => null),
  getRecordingSettings: vi.fn(async () => ({ inputMode: 'mic', targetApp: null, multiSpeaker: true, promptId: 'default', keepAudio: false })),
  getSession: vi.fn(async () => null),
  getRecordingSource,
  setRecordingSource,
  getOnboardingState: vi.fn(async () => ({ completed: true, appAudioExplainerShown: true, firstNoteTipDismissed: true })),
  markAppAudioExplainerShown: vi.fn(async () => {}),
  microphonePermissionBlocked,
  getDefaultMicrophoneName,
  openCallApp,
  systemAudioPermissionStatus: vi.fn(async () => 'granted'),
  recordingState: vi.fn(async () => null),
  onRecordingState: vi.fn(async () => () => {}),
  onSessionLevels: vi.fn(async () => () => {}),
  listAudioApps,
  openPrivacySettings: vi.fn(async () => {}),
  pauseRecording: vi.fn(),
  resumeRecording: vi.fn(),
  onSessionProgress: vi.fn(async () => () => {}),
  onSessionTranscriptWaiting: vi.fn(async () => () => {}),
  onSessionSegments: vi.fn(async () => () => {}),
  startRecording: vi.fn(),
  stopRecording: vi.fn(),
  getPromptList: vi.fn(() => new Promise(() => {})),
  listSummaryModels: vi.fn(async () => []),
  setActivePrompt: vi.fn(),
  getSummaryAvailability: vi.fn(async () => 'ready'),
  onSummaryAvailability: vi.fn(async () => () => {}),
  notifyTrayStartFailure: vi.fn(async () => {}),
  subscribeSummaryAvailability: async (callback: (state: string) => void) => { callback('ready'); return () => {}; },
}));
const { default: RecordView } = await import('./RecordView.svelte');

let mounted: { target: HTMLElement; app: ReturnType<typeof mount> } | null = null;

beforeEach(() => {
  sessionStorage.clear();
  getDefaultMicrophoneName.mockResolvedValue('MacBook Pro Microphone');
  openCallApp.mockResolvedValue(undefined);
  listAudioApps.mockResolvedValue([]);
  getRecordingSource.mockResolvedValue({ location: 'inRoom', targetApp: null });
  setRecordingSource.mockResolvedValue(undefined);
  microphonePermissionBlocked.mockResolvedValue(false);
});
afterEach(() => {
  if (mounted) { unmount(mounted.app); mounted.target.remove(); mounted = null; }
  vi.clearAllMocks();
});

async function renderRecordView() {
  const target = document.createElement('div');
  document.body.append(target);
  const app = mount(RecordView, { target, props: { speech: { modelId: 'whisper-base', state: 'ready', downloadedBytes: 100, totalBytes: 100, error: null } } });
  mounted = { target, app };
  await vi.waitFor(() => expect(target.querySelector('input:enabled[value="onCall"]')).not.toBeNull());
  return target;
}

const micRow = (target: HTMLElement) => target.querySelector<HTMLElement>('.mic-name');
const openButton = (target: HTMLElement, name = 'Open Zoom') =>
  [...target.querySelectorAll<HTMLButtonElement>('.closed-app button')].find((b) => b.textContent?.trim() === name);

describe('Record screen microphone name', () => {
  it('shows the default microphone on In the room with its full name as the title', async () => {
    const long = 'Extremely Long External USB Audio Interface Microphone Input Channel 1';
    getDefaultMicrophoneName.mockResolvedValue(long);
    const target = await renderRecordView();
    await vi.waitFor(() => expect(micRow(target)?.textContent?.trim()).toBe(long));
    expect(micRow(target)!.getAttribute('title')).toBe(long);
    expect(micRow(target)!.querySelector('svg')).not.toBeNull();
  });

  it('falls back to No microphone found when there is no input device', async () => {
    getDefaultMicrophoneName.mockResolvedValue(null);
    const target = await renderRecordView();
    await vi.waitFor(() => expect(micRow(target)?.textContent?.trim()).toBe('No microphone found'));
  });

  it('refreshes the name when the window regains focus and ignores stale replies', async () => {
    const target = await renderRecordView();
    await vi.waitFor(() => expect(micRow(target)?.textContent?.trim()).toBe('MacBook Pro Microphone'));
    let resolveStale!: (name: string) => void;
    getDefaultMicrophoneName.mockImplementationOnce(() => new Promise((resolve) => { resolveStale = resolve; }));
    getDefaultMicrophoneName.mockResolvedValueOnce('AirPods Pro');
    window.dispatchEvent(new Event('focus'));
    window.dispatchEvent(new Event('focus'));
    await vi.waitFor(() => expect(micRow(target)?.textContent?.trim()).toBe('AirPods Pro'));
    resolveStale('Old Microphone');
    await Promise.resolve();
    await Promise.resolve();
    expect(micRow(target)?.textContent?.trim()).toBe('AirPods Pro');
  });

  it('refreshes the name when the document becomes visible again', async () => {
    const target = await renderRecordView();
    await vi.waitFor(() => expect(micRow(target)?.textContent?.trim()).toBe('MacBook Pro Microphone'));
    const visibility = vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('visible');
    getDefaultMicrophoneName.mockResolvedValue('Studio Display Microphone');
    document.dispatchEvent(new Event('visibilitychange'));
    await vi.waitFor(() => expect(micRow(target)?.textContent?.trim()).toBe('Studio Display Microphone'));
    visibility.mockRestore();
  });

  it('hides the name on On a call and when microphone access is blocked', async () => {
    getRecordingSource.mockResolvedValue({ location: 'onCall', targetApp: 'Zoom' });
    const call = await renderRecordView();
    await vi.waitFor(() => expect(getDefaultMicrophoneName).toHaveBeenCalled());
    expect(micRow(call)).toBeNull();
    unmount(mounted!.app); mounted!.target.remove(); mounted = null;

    getRecordingSource.mockResolvedValue({ location: 'inRoom', targetApp: null });
    microphonePermissionBlocked.mockResolvedValue(true);
    const blocked = await renderRecordView();
    await vi.waitFor(() => expect(blocked.textContent).toContain('Microphone access is off.'));
    expect(micRow(blocked)).toBeNull();
  });
});

describe('Open <App> in the app-not-open callout', () => {
  it('opens a known closed app, disables while launching, and refreshes app audio', async () => {
    getRecordingSource.mockResolvedValue({ location: 'onCall', targetApp: 'Zoom' });
    let finish!: () => void;
    openCallApp.mockImplementationOnce(() => new Promise<void>((resolve) => { finish = resolve; }));
    const target = await renderRecordView();
    await vi.waitFor(() => expect(openButton(target)).toBeTruthy());
    const button = openButton(target)!;
    const listed = listAudioApps.mock.calls.length;
    button.click();
    await vi.waitFor(() => expect(button.disabled).toBe(true));
    expect(openCallApp).toHaveBeenCalledExactlyOnceWith('Zoom');
    listAudioApps.mockResolvedValue([{ name: 'Zoom', icon: null }]);
    finish();
    await vi.waitFor(() => expect(listAudioApps.mock.calls.length).toBeGreaterThan(listed));
    await vi.waitFor(() => expect(target.querySelector('.closed-app')).toBeNull());
    expect(target.textContent).toContain('Zoom is open');
  });

  it('refreshes app audio when Scribular regains focus', async () => {
    getRecordingSource.mockResolvedValue({ location: 'onCall', targetApp: 'Zoom' });
    const target = await renderRecordView();
    await vi.waitFor(() => expect(openButton(target)).toBeTruthy());
    listAudioApps.mockResolvedValue([{ name: 'Zoom', icon: null }]);
    window.dispatchEvent(new Event('focus'));
    await vi.waitFor(() => expect(target.querySelector('.closed-app')).toBeNull());
  });

  it('shows a launch error inline and clears it on retry', async () => {
    getRecordingSource.mockResolvedValue({ location: 'onCall', targetApp: 'Discord' });
    openCallApp.mockRejectedValueOnce('Couldn’t open Discord. Make sure it’s installed and try again.');
    const target = await renderRecordView();
    await vi.waitFor(() => expect(openButton(target, 'Open Discord')).toBeTruthy());
    openButton(target, 'Open Discord')!.click();
    await vi.waitFor(() => expect(target.querySelector('.open-app-error')?.textContent).toBe('Couldn’t open Discord. Make sure it’s installed and try again.'));
    expect(openButton(target, 'Open Discord')!.disabled).toBe(false);
    let finish!: () => void;
    openCallApp.mockImplementationOnce(() => new Promise<void>((resolve) => { finish = resolve; }));
    openButton(target, 'Open Discord')!.click();
    await vi.waitFor(() => expect(target.querySelector('.open-app-error')).toBeNull());
    finish();
  });

  it('clears a launch error when a different app is chosen', async () => {
    getRecordingSource.mockResolvedValue({ location: 'onCall', targetApp: 'Discord' });
    openCallApp.mockRejectedValueOnce('Couldn’t open Discord. Make sure it’s installed and try again.');
    const target = await renderRecordView();
    await vi.waitFor(() => expect(openButton(target, 'Open Discord')).toBeTruthy());
    openButton(target, 'Open Discord')!.click();
    await vi.waitFor(() => expect(target.querySelector('.open-app-error')).not.toBeNull());
    const choose = async (name: string) => {
      target.querySelector<HTMLButtonElement>('.app-picker')!.click();
      await vi.waitFor(() => expect(target.querySelector(`.app-option[aria-label="${name}"]`)).not.toBeNull());
      target.querySelector<HTMLButtonElement>(`.app-option[aria-label="${name}"]`)!.click();
      await vi.waitFor(() => expect(target.querySelector('.app-picker')?.getAttribute('aria-label')).toBe(`App: ${name}`));
    };
    await choose('Zoom');
    await vi.waitFor(() => expect(openButton(target)).toBeTruthy());
    await choose('Discord');
    await vi.waitFor(() => expect(openButton(target, 'Open Discord')).toBeTruthy());
    expect(target.querySelector('.open-app-error')).toBeNull();
  });

  it('hides the button when the app is open or is not a known call app', async () => {
    getRecordingSource.mockResolvedValue({ location: 'onCall', targetApp: 'Zoom' });
    listAudioApps.mockResolvedValue([{ name: 'Zoom', icon: null }]);
    const open = await renderRecordView();
    await vi.waitFor(() => expect(open.textContent).toContain('Zoom is open'));
    expect(open.querySelector('.closed-app')).toBeNull();
    unmount(mounted!.app); mounted!.target.remove(); mounted = null;

    getRecordingSource.mockResolvedValue({ location: 'onCall', targetApp: 'afplay' });
    listAudioApps.mockResolvedValue([]);
    const other = await renderRecordView();
    await vi.waitFor(() => expect(other.querySelector('.closed-app')).not.toBeNull());
    expect(other.querySelector('.closed-app button')).toBeNull();
    expect(other.textContent).not.toContain('Open afplay');
  });

  it('lays out the callout like the design: info icon, message, then the Open button', async () => {
    getRecordingSource.mockResolvedValue({ location: 'onCall', targetApp: 'Zoom' });
    listAudioApps.mockResolvedValue([]);
    const target = await renderRecordView();
    await vi.waitFor(() => expect(openButton(target)).toBeDefined());
    const children = [...target.querySelector('.closed-app')!.children];
    expect(children[0].classList.contains('closed-app-icon')).toBe(true);
    expect(children[0].querySelector('svg circle')).not.toBeNull();
    expect(children[1].classList.contains('closed-app-text')).toBe(true);
    expect(children[2]).toBe(openButton(target));
  });
});
