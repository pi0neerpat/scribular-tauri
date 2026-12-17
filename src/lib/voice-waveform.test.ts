import { expect, it } from 'vitest';
import { createVoiceWaveform, WAVEFORM_BAR_COUNT } from './voice-waveform';

it('scrolls silence, attacks instantly, and releases over 90 ms', () => {
  const waveform = createVoiceWaveform();
  const silence = Array(WAVEFORM_BAR_COUNT).fill(0);
  waveform.feedRms(0, 0);
  expect(waveform.scroll(0)).toEqual(silence);
  waveform.feedRms(0.3, 0.01);
  expect(waveform.scroll(0.01).slice(-3)).toEqual([0, 1, 1]);
  waveform.feedRms(0, 0.1);
  const released = waveform.scroll(0.1);
  expect(released.at(-1)).toBeCloseTo(Math.exp(-1));
  expect(waveform.scroll(0.25).at(-1)).toBeLessThan(released.at(-1)!);
  expect(waveform.reset()).toEqual(silence);
});

it('uses a quiet signal to lower the noise floor', () => {
  const waveform = createVoiceWaveform();
  waveform.feedRms(0.001, 1);
  expect(waveform.scroll(1).at(-1)).toBe(0);
  waveform.feedRms(0.01, 1.01);
  expect(waveform.scroll(1.01).at(-1)).toBeGreaterThan(0.1);
});
