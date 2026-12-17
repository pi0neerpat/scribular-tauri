// @vitest-environment jsdom
import { beforeEach, expect, it, vi } from 'vitest';

const rpc = vi.hoisted(() => ({
  startCoachDictation: vi.fn<() => Promise<string>>(),
  stopCoachDictation: vi.fn<(id: string) => Promise<string>>(),
  cancelCoachDictation: vi.fn<(id?: string) => Promise<void>>(),
}));
vi.mock('./api', () => rpc);

import { appendDictation, createCoachVoice } from './coach-voice.svelte';

beforeEach(() => {
  vi.resetAllMocks();
  rpc.startCoachDictation.mockResolvedValue('dictation');
  rpc.cancelCoachDictation.mockResolvedValue(undefined);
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
