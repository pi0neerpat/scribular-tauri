export const WAVEFORM_BAR_COUNT = 16;
export const WAVEFORM_SCROLL_MS = 72;

const RELEASE_SECONDS = 0.09;

export function createVoiceWaveform() {
  let noiseFloor = -45;
  let smoothedLevel = 0;
  let lastTimeSec: number | null = null;
  let lastScrollSec = 0;
  const bars = Array<number>(WAVEFORM_BAR_COUNT).fill(0);

  return {
    feedRms(rms: number, nowSec: number) {
      const levelDb = rms > 0 ? 20 * Math.log10(rms) : -120;
      const elapsed = lastTimeSec === null ? 0 : Math.max(0, nowSec - lastTimeSec);
      lastTimeSec = nowSec;
      if (levelDb > -120) noiseFloor = Math.min(levelDb, noiseFloor + elapsed, -22);
      const gate = noiseFloor + 6;
      const raw = Math.min(1, Math.max(0, (levelDb - gate) / (-15 - gate)));
      const target = raw * raw;
      smoothedLevel = Math.max(target, target + (smoothedLevel - target) * Math.exp(-elapsed / RELEASE_SECONDS));
      bars[WAVEFORM_BAR_COUNT - 1] = smoothedLevel;
      return smoothedLevel;
    },
    scroll(nowSec: number) {
      if (lastTimeSec !== null) {
        const idleTime = Math.max(0, nowSec - Math.max(lastScrollSec, lastTimeSec + 0.12));
        smoothedLevel *= Math.exp(-idleTime / RELEASE_SECONDS);
      }
      lastScrollSec = nowSec;
      for (let i = 0; i < WAVEFORM_BAR_COUNT - 1; i++) bars[i] = bars[i + 1];
      bars[WAVEFORM_BAR_COUNT - 1] = smoothedLevel;
      return [...bars];
    },
    reset() {
      noiseFloor = -45;
      smoothedLevel = 0;
      lastTimeSec = null;
      lastScrollSec = 0;
      return [...bars.fill(0)];
    },
  };
}
