import { render } from 'svelte/server';
import { describe, expect, it, vi } from 'vitest';
import SpeakersCard from './SpeakersCard.svelte';
import type { Session } from '../types/Session';

vi.mock('../api', () => ({
  confirmSpeakerLabels: vi.fn(),
  getSession: vi.fn(),
  skipDiarization: vi.fn(),
  updateSpeakerMap: vi.fn(),
}));

const names = Object.fromEntries(Array.from({ length: 6 }, (_, i) => [`SPEAKER_${i}`, `Speaker ${i + 1}`]));
const session: Session = {
  id: 'session-1', title: 'Test', createdAt: 0, inputMode: 'mic', status: 'done', error: null,
  promptId: null, modelId: null, transcript: '', plainTranscript: 'plain',
  rawTranscript: Object.keys(names).map((id, i) => `${id}: quote ${i + 1}`).join('\n'), speakerMap: names,
  diarizationState: 'pending', summary: '', durationMs: 1000, timings: null, hasAudio: false, isSample: false,
  audioExpiresAt: null, previousSummary: null, previousPromptId: null, previousModelId: null, canRedo: false, copiedAt: null,
};

describe('speaker assignment card', () => {
  it('shows quotes and naming choices for every detected voice', () => {
    const { body } = render(SpeakersCard, { props: { session } });
    for (let i = 1; i <= 6; i++) {
      expect(body).toContain(`Speaker ${i}`);
      expect(body).toContain(`quote ${i}`);
    }
    for (const label of ['Me', 'Client', 'Other…', 'Done']) expect(body).toContain(label);
    expect(body).toContain('Skip');
  });

  it('cycles five speaker colors in the confirmed transcript', () => {
    const transcript = Object.values(names).map((name) => `${name}: hello`).join('\n');
    const { body } = render(SpeakersCard, {
      props: { session: { ...session, diarizationState: 'confirmed', transcript }, part: 'transcript' },
    });
    expect(body.match(/\bcolor-[0-4]\b/g)).toEqual(['color-0', 'color-1', 'color-2', 'color-3', 'color-4', 'color-0']);
  });
});
