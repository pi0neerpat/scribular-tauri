import { beforeEach, describe, expect, it, vi } from 'vitest';

const invoke = vi.fn();
const listen = vi.fn();
const onDragDropEvent = vi.fn();
const outerSize = vi.fn();
vi.mock('@tauri-apps/api/core', () => ({ invoke }));
vi.mock('@tauri-apps/api/event', () => ({ listen }));
vi.mock('@tauri-apps/api/webview', () => ({ getCurrentWebview: () => ({ onDragDropEvent }) }));
vi.mock('@tauri-apps/api/window', () => ({
  getCurrentWindow: () => ({ outerSize }),
}));

const {
  accessDenied,
  appVersion,
  completeOnboarding,
  getOnboardingState,
  markAppAudioExplainerShown,
  systemAudioPermissionStatus,
  getTelemetrySetting,
  restoreSampleSessions,
  setTelemetrySetting,
  checkForUpdates,
  getUpdateState,
  installUpdate,
  deniedPrivacy,
  onHeartbeat,
  onFileDrop,
  onSessionSegments,
  onUpdateState,
  requestSessionAudio,
  startFresh,
  startRecording,
  sessionCoachStart,
} = await import('./api');

describe('api', () => {
  beforeEach(() => {
    invoke.mockReset();
    listen.mockReset();
    onDragDropEvent.mockReset();
    outerSize.mockReset().mockResolvedValue({ width: 1360, height: 1120 });
  });

  it('appVersion invokes app_version', async () => {
    invoke.mockResolvedValue({ name: 'scribular', version: '0.1.0' });
    await expect(appVersion()).resolves.toEqual({ name: 'scribular', version: '0.1.0' });
    expect(invoke).toHaveBeenCalledWith('app_version');
  });

  it('wraps onboarding, sample restore, and telemetry setting commands', async () => {
    invoke.mockResolvedValueOnce({ completed: false, appAudioExplainerShown: false, firstNoteTipDismissed: false })
      .mockResolvedValueOnce(undefined)
      .mockResolvedValueOnce(undefined)
      .mockResolvedValueOnce('unknown')
      .mockResolvedValueOnce('sample-id')
      .mockResolvedValueOnce('undecided')
      .mockResolvedValueOnce(undefined);
    await expect(getOnboardingState()).resolves.toEqual({ completed: false, appAudioExplainerShown: false, firstNoteTipDismissed: false });
    await completeOnboarding();
    await markAppAudioExplainerShown();
    await expect(systemAudioPermissionStatus()).resolves.toBe('unknown');
    await expect(restoreSampleSessions()).resolves.toBe('sample-id');
    await expect(getTelemetrySetting()).resolves.toBe('undecided');
    await setTelemetrySetting(false);
    expect(invoke.mock.calls.map(([name]) => name)).toEqual([
      'get_onboarding_state', 'complete_onboarding', 'mark_app_audio_explainer_shown',
      'system_audio_permission_status', 'restore_sample_sessions',
      'get_telemetry_setting', 'set_telemetry_setting',
    ]);
    expect(invoke).toHaveBeenLastCalledWith('set_telemetry_setting', { enabled: false });
  });

  it('onHeartbeat unwraps the event payload', async () => {
    listen.mockResolvedValue(() => {});
    const seen: number[] = [];
    await onHeartbeat((beat) => seen.push(beat.seq));
    const [name, cb] = listen.mock.calls[0];
    expect(name).toBe('app://heartbeat');
    cb({ payload: { seq: 3 } });
    expect(seen).toEqual([3]);
  });

  it.each([
    ['Macintosh', { x: 323, y: 329 }, false],
    ['Windows', { x: 646, y: 594 }, false],
    ['Macintosh', { x: 323, y: 297 }, true],
  ])('maps a %s drop at %j (failed measurement: %s)', async (userAgent, position, failed) => {
    vi.stubGlobal('navigator', { userAgent });
    vi.stubGlobal('window', { devicePixelRatio: 2, innerHeight: 528 });
    try {
      if (failed) outerSize.mockRejectedValueOnce(new Error('measurement unavailable'));
      const unlisten = vi.fn();
      onDragDropEvent.mockResolvedValue(unlisten);
      const seen = vi.fn();
      expect(await onFileDrop(seen)).toBe(unlisten);
      const [[emit]] = onDragDropEvent.mock.calls;
      emit({ payload: { type: 'drop', position, paths: ['fixture.png'] } });
      expect(seen).toHaveBeenCalledWith({ type: 'drop', x: 323, y: 297, paths: ['fixture.png'] });
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('subscribes to all session coach events before invoking start', async () => {
    const order: string[] = [];
    const unlisten = vi.fn();
    listen.mockImplementation(async (name) => { order.push(name); return unlisten; });
    invoke.mockImplementation(async (name) => { order.push(name); return 'job-1'; });
    const started = await sessionCoachStart('session-1', 'Shorten this', vi.fn(), vi.fn());
    expect(order).toEqual([
      'session-coach://result', 'session-coach://stopped', 'session-coach://progress', 'session_coach_start',
    ]);
    expect(invoke).toHaveBeenCalledWith('session_coach_start', {
      sessionId: 'session-1', request: 'Shorten this', priorCandidateId: null, panelId: '',
    });
    expect(started.jobId).toBe('job-1');
    started.unlisten();
    expect(unlisten).toHaveBeenCalledTimes(3);
  });

  it.each(['result', 'stopped'])('buffers early coach progress and %s, then removes all listeners', async (terminalEvent) => {
    const job = { jobId: 'job-1', sessionId: 'session-1' };
    const terminal = terminalEvent === 'result'
      ? { ...job, outcome: { kind: 'reply', message: 'Done.' } }
      : job;
    const seen = vi.fn();
    const unlisten = vi.fn();
    listen.mockResolvedValue(unlisten);
    const emit = (event: string, payload: object) =>
      listen.mock.calls.find(([name]) => name === `session-coach://${event}`)?.[1]({ payload });
    invoke.mockImplementation(async () => {
      emit('progress', { ...job, stage: 'reviewing_request' });
      emit('progress', { ...job, jobId: 'old-job', stage: 'applying_changes' });
      emit('progress', { ...job, sessionId: 'other-session', stage: 'applying_changes' });
      emit('progress', { ...job, stage: 'checking_transcript' });
      emit(terminalEvent, terminal);
      emit('progress', { ...job, stage: 'applying_changes' });
      return job.jobId;
    });

    const started = await sessionCoachStart('session-1', 'Shorten this', seen, seen, null, '', seen);
    expect(seen.mock.calls).toEqual([['reviewing_request'], ['checking_transcript'], [terminal]]);
    expect(unlisten).toHaveBeenCalledTimes(3);
    started.unlisten();
    expect(unlisten).toHaveBeenCalledTimes(3);
  });

  it('delivers an immediate session coach reply during start', async () => {
    const reply = { jobId: 'job-1', sessionId: 'session-1', outcome: { kind: 'reply', message: 'Try another request.' } };
    const onResult = vi.fn();
    listen.mockResolvedValue(() => {});
    invoke.mockImplementation(async () => {
      const handler = listen.mock.calls.find(([name]) => name === 'session-coach://result')?.[1];
      handler({ payload: reply });
      return reply.jobId;
    });
    await sessionCoachStart('session-1', 'Diagnose this', onResult, vi.fn());
    expect(onResult).toHaveBeenCalledWith(reply);
  });

  it('ignores a stop from the previous job while a new session coach request starts', async () => {
    const onStopped = vi.fn();
    listen.mockResolvedValue(() => {});
    invoke.mockImplementation(async () => {
      const stopped = listen.mock.calls.find(([name]) => name === 'session-coach://stopped')?.[1];
      stopped({ payload: { jobId: 'old-job', sessionId: 'session-1' } });
      return 'new-job';
    });
    const started = await sessionCoachStart('session-1', 'Shorten this', vi.fn(), onStopped);
    expect(started.jobId).toBe('new-job');
    expect(onStopped).not.toHaveBeenCalled();
  });

  it('wraps updater commands and event', async () => {
    invoke.mockResolvedValue({ state: 'idle', installable: false });
    await checkForUpdates();
    await expect(getUpdateState()).resolves.toEqual({ state: 'idle', installable: false });
    await installUpdate();
    expect(invoke.mock.calls.map(([name]) => name)).toEqual(['check_for_updates', 'get_update_state', 'install_update']);
    listen.mockResolvedValue(() => {});
    const handler = vi.fn();
    await onUpdateState(handler);
    expect(listen.mock.calls[0][0]).toBe('update://state');
    listen.mock.calls[0][1]({ payload: { state: 'idle', installable: false } });
    expect(handler).toHaveBeenCalledWith({ state: 'idle', installable: false });
  });

  it('onSessionSegments listens on session://segments', async () => {
    listen.mockResolvedValue(() => {});
    const seen: string[] = [];
    await onSessionSegments((s) => seen.push(s.source));
    const [name, cb] = listen.mock.calls[0];
    expect(name).toBe('session://segments');
    cb({ payload: { sessionId: 's1', source: 'mic', segments: [] } });
    expect(seen).toEqual(['mic']);
  });

  it('requestSessionAudio returns bytes from an ArrayBuffer or a number[] and passes typed errors through', async () => {
    invoke.mockResolvedValue(new Uint8Array([82, 73, 70, 70]).buffer);
    await expect(requestSessionAudio('s1')).resolves.toEqual(new Uint8Array([82, 73, 70, 70]));
    invoke.mockResolvedValue([82, 73, 70, 70]); // what the release webview actually delivered
    await expect(requestSessionAudio('s1')).resolves.toEqual(new Uint8Array([82, 73, 70, 70]));
    expect(invoke).toHaveBeenCalledWith('request_session_audio', { id: 's1' });
    invoke.mockRejectedValue('expired');
    await expect(requestSessionAudio('s1')).rejects.toBe('expired');
  });

  it('startFresh passes the typed confirmation', async () => {
    invoke.mockResolvedValue(undefined);
    await startFresh('start fresh');
    expect(invoke).toHaveBeenCalledWith('start_fresh', { confirmation: 'start fresh' });
  });

  it('startRecording sends camelCase arguments', async () => {
    invoke.mockResolvedValue({ id: 's1' });
    await startRecording('micAndSystem', 'Zoom', 'Session');
    expect(invoke).toHaveBeenCalledWith('start_recording', {
      mode: 'micAndSystem',
      appId: 'Zoom',
      title: 'Session',
    });
  });

  it('deniedPrivacy maps permission errors to their pane', () => {
    expect(deniedPrivacy('audio: microphone permission denied')).toBe('microphone');
    expect(deniedPrivacy('audio: system audio recording permission denied')).toBe('systemAudio');
    expect(deniedPrivacy('choose an app to record in Settings')).toBeNull();
  });

  it('accessDenied reads the licence refusal and nothing else', () => {
    const state = { kind: 'trialEnded' };
    expect(accessDenied(JSON.stringify({ kind: 'accessDenied', state }))).toEqual(state);
    expect(accessDenied('microphone permission denied')).toBeNull();
    expect(accessDenied(JSON.stringify({ kind: 'other', state }))).toBeNull();
    expect(accessDenied('null')).toBeNull();
  });
});
