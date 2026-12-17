// @vitest-environment jsdom
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

const rpc = vi.hoisted(() => ({
  startCoachDictation: vi.fn<() => Promise<string>>(),
  stopCoachDictation: vi.fn<(id: string) => Promise<string>>(),
  cancelCoachDictation: vi.fn<(id?: string) => Promise<void>>(),
  onCoachDictationLevel: vi.fn<(handler: (level: { id: string; rms: number }) => void) => Promise<() => void>>(),
}));
vi.mock('./api', () => rpc);

import { appendDictation, createCoachVoice } from './coach-voice.svelte';

beforeEach(() => {
  vi.useFakeTimers();
  vi.resetAllMocks();
  rpc.startCoachDictation.mockResolvedValue('dictation');
  rpc.cancelCoachDictation.mockResolvedValue(undefined);
  rpc.onCoachDictationLevel.mockResolvedValue(vi.fn());
});

afterEach(() => vi.useRealTimers());

it('shows only levels from the current recording and resets on stop', async () => {
  const voice = createCoachVoice({ onTranscript: vi.fn(), isDisabled: () => false });
  const unlisten = vi.fn();
  rpc.onCoachDictationLevel.mockResolvedValueOnce(unlisten);
  await voice.toggle();
  const level = rpc.onCoachDictationLevel.mock.calls[0][0];
  level({ id: 'old recording', rms: 0.3 });
  vi.advanceTimersByTime(72);
  expect(voice.bars.every((bar) => bar === 0)).toBe(true);
  level({ id: 'dictation', rms: 0.3 });
  expect(voice.bars.at(-1)).toBe(1);
  expect(voice.bars.at(-2)).toBe(0);
  vi.advanceTimersByTime(72);
  expect(voice.bars.at(-2)).toBe(1);

  rpc.stopCoachDictation.mockResolvedValueOnce('speech');
  const stop = voice.toggle();
  expect(voice.status).toBe('transcribing');
  expect(voice.bars.every((bar) => bar === 0)).toBe(true);
  expect(unlisten).toHaveBeenCalledOnce();
  expect(vi.getTimerCount()).toBe(0);
  await stop;
});

it('releases a listener that resolves after cancel', async () => {
  const voice = createCoachVoice({ onTranscript: vi.fn(), isDisabled: () => false });
  let resolveListener!: (unlisten: () => void) => void;
  rpc.onCoachDictationLevel.mockReturnValueOnce(new Promise((resolve) => { resolveListener = resolve; }));
  await voice.toggle();
  voice.cancel();
  const unlisten = vi.fn();
  resolveListener(unlisten);
  await Promise.resolve();
  expect(unlisten).toHaveBeenCalledOnce();
  expect(voice.bars.every((bar) => bar === 0)).toBe(true);
  expect(vi.getTimerCount()).toBe(0);
});

it('joins dictation to a typed draft and respects the input limit', () => {
  expect(appendDictation('Use bullets  ', ' and keep quotes ')).toBe('Use bullets and keep quotes');
  expect(appendDictation('  ', 'Use bullets')).toBe('Use bullets');
  expect(appendDictation('Use bullets', 'and keep quotes', 15)).toBe('Use bullets and');
  expect(appendDictation('Use bullets', '   ')).toBe('Use bullets');
  expect(appendDictation('Keep it', '👍', 9)).toBe('Keep it');
  expect(appendDictation('Keep it', '👍', 10)).toBe('Keep it 👍');
});

it('records, transcribes, and reports empty speech or command failures', async () => {
  const onTranscript = vi.fn();
  let disabled = true;
  const voice = createCoachVoice({ onTranscript, isDisabled: () => disabled });
  await voice.toggle();
  expect(rpc.startCoachDictation).not.toHaveBeenCalled();

  disabled = false;
  await voice.toggle();
  expect(voice.status).toBe('recording');
  rpc.stopCoachDictation.mockResolvedValueOnce('  Use bullets  ');
  const stop = voice.toggle();
  expect(voice.status).toBe('transcribing');
  await stop;
  expect(rpc.stopCoachDictation).toHaveBeenCalledExactlyOnceWith('dictation');
  expect(onTranscript).toHaveBeenCalledExactlyOnceWith('Use bullets');
  expect(voice.status).toBe('idle');

  await voice.toggle();
  rpc.stopCoachDictation.mockResolvedValueOnce('   ');
  await voice.toggle();
  expect(voice.error).toBe('Didn’t catch any speech. Try again.');
  voice.clearError();
  expect(voice.error).toBeNull();

  rpc.startCoachDictation.mockRejectedValueOnce('Microphone unavailable');
  await voice.toggle();
  expect(voice.error).toBe('Microphone unavailable');
  expect(voice.status).toBe('idle');
});

it('ignores work cancelled before start or transcription settles', async () => {
  const onTranscript = vi.fn();
  const voice = createCoachVoice({ onTranscript, isDisabled: () => false });
  let rejectStart!: (error: string) => void;
  rpc.startCoachDictation.mockReturnValueOnce(new Promise((_resolve, reject) => { rejectStart = reject; }));
  const first = voice.toggle();
  voice.cancel();
  expect(rpc.cancelCoachDictation).toHaveBeenCalledOnce();

  await voice.toggle();
  rejectStart('stale error');
  await first;
  expect(voice.status).toBe('recording');
  expect(voice.error).toBeNull();

  let resolveTranscript!: (text: string) => void;
  rpc.stopCoachDictation.mockReturnValueOnce(new Promise((resolve) => { resolveTranscript = resolve; }));
  const stop = voice.toggle();
  await Promise.resolve();
  expect(rpc.stopCoachDictation).toHaveBeenCalledOnce();
  voice.cancel();
  resolveTranscript('stale transcript');
  await stop;
  expect(onTranscript).not.toHaveBeenCalled();
  expect(voice.status).toBe('idle');
  expect(rpc.cancelCoachDictation).toHaveBeenCalledTimes(2);
});

it('releases a late capture without cancelling the new generation', async () => {
  const voice = createCoachVoice({ onTranscript: vi.fn(), isDisabled: () => false });
  let resolveStart!: (id: string) => void;
  rpc.startCoachDictation.mockReturnValueOnce(new Promise((resolve) => { resolveStart = resolve; }));
  const first = voice.toggle();
  voice.cancel();
  await voice.toggle();
  resolveStart('late capture');
  await first;
  expect(rpc.cancelCoachDictation.mock.calls).toEqual([[], ['late capture']]);
  expect(voice.status).toBe('recording');
});
