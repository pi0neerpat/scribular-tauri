import { cancelCoachDictation, onCoachDictationLevel, startCoachDictation, stopCoachDictation } from './api';
import { createVoiceWaveform, WAVEFORM_SCROLL_MS } from './voice-waveform';

export type CoachVoiceState = 'idle' | 'recording' | 'transcribing';

export function appendDictation(current: string, spoken: string, maxlength?: number): string {
  const draft = current.trimEnd();
  const addition = spoken.trim();
  if (!addition) return current;
  const text = draft ? `${draft} ${addition}` : addition;
  return text.slice(0, maxlength).replace(/[\uD800-\uDBFF]$/u, '').trimEnd();
}

export function createCoachVoice({ onTranscript, isDisabled }: {
  onTranscript: (text: string) => void;
  isDisabled: () => boolean;
}) {
  let status = $state<CoachVoiceState>('idle');
  let error = $state<string | null>(null);
  let sequence = 0;
  let starting = false;
  let recordingId = '';
  const waveform = createVoiceWaveform();
  let bars = $state<number[]>(waveform.reset());
  let scrollTimer: ReturnType<typeof setInterval> | undefined;
  let unlistenLevel: (() => void) | undefined;

  async function listenForLevels(current: number, id: string) {
    try {
      if (typeof onCoachDictationLevel !== 'function') return;
      const unlisten = await onCoachDictationLevel((level) => {
        if (current === sequence && status === 'recording' && level.id === id) {
          bars[bars.length - 1] = waveform.feedRms(level.rms, performance.now() / 1000);
        }
      });
      if (current === sequence && status === 'recording') unlistenLevel = unlisten;
      else unlisten();
    } catch {
      // Dictation can continue if the waveform subscription fails.
    }
  }

  function resetWaveform() {
    clearInterval(scrollTimer);
    scrollTimer = undefined;
    unlistenLevel?.();
    unlistenLevel = undefined;
    bars = waveform.reset();
  }

  async function toggle() {
    if (isDisabled() || starting || status === 'transcribing') return;
    if (status === 'idle') {
      const current = ++sequence;
      error = null;
      starting = true;
      try {
        const id = await startCoachDictation();
        if (current === sequence) {
          recordingId = id;
          status = 'recording';
          scrollTimer = setInterval(() => {
            bars = waveform.scroll(performance.now() / 1000);
          }, WAVEFORM_SCROLL_MS);
          void listenForLevels(current, id);
        } else {
          void cancelCoachDictation(id).catch(() => {});
        }
      } catch (problem) {
        if (current === sequence) error = String(problem);
      } finally {
        if (current === sequence) starting = false;
      }
      return;
    }

    const current = sequence;
    status = 'transcribing';
    resetWaveform();
    try {
      const text = (await stopCoachDictation(recordingId)).trim();
      if (current !== sequence || isDisabled()) return;
      if (text) onTranscript(text);
      else error = 'Didn’t catch any speech. Try again.';
    } catch (problem) {
      if (current === sequence) error = String(problem);
    } finally {
      if (current === sequence) status = 'idle';
    }
  }

  function cancel() {
    sequence++;
    if (starting) void cancelCoachDictation().catch(() => {});
    if (status !== 'idle') void cancelCoachDictation(recordingId).catch(() => {});
    starting = false;
    status = 'idle';
    resetWaveform();
  }

  return {
    get status() { return status; },
    get error() { return error; },
    get bars(): readonly number[] { return bars; },
    toggle,
    cancel,
    clearError() { error = null; },
  };
}
