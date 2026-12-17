import { cancelCoachDictation, startCoachDictation, stopCoachDictation } from './api';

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
  }

  return {
    get status() { return status; },
    get error() { return error; },
    toggle,
    cancel,
    clearError() { error = null; },
  };
}
