import { afterEach, describe, expect, it, vi } from 'vitest';

const requestSessionAudio = vi.fn();
vi.mock('../api', () => ({ requestSessionAudio }));
const { audioPending, audioUnavailable, currentLine, formatTime, openAudio, retentionLine, timedSpeakers } = await import('./session-audio');

describe('session audio (AS19)', () => {
  afterEach(() => requestSessionAudio.mockReset());

  it('wraps the bytes in a revocable blob URL', async () => {
    requestSessionAudio.mockResolvedValue(new Uint8Array(44));
    const view = await openAudio('s1');
    expect(requestSessionAudio).toHaveBeenCalledWith('s1');
    if (view.kind !== 'player') throw new Error(`got ${view.kind}`);
    expect(view.url).toMatch(/^blob:/);
    URL.revokeObjectURL(view.url);
  });

  it.each([
    ['notFound', { kind: 'hidden' }],
    ['expired', { kind: 'message', text: 'This recording has been deleted' }],
    ['tooLarge', { kind: 'message', text: 'Recording too long to play in the app' }],
    ['failed', { kind: 'message', text: "Couldn't load the recording" }],
    [new Error('boom'), { kind: 'message', text: "Couldn't load the recording" }],
  ])('maps %s without throwing', async (error, view) => {
    requestSessionAudio.mockRejectedValue(error);
    await expect(openAudio('s1')).resolves.toEqual(view);
  });

  it('shows the date, or today on the last day', () => {
    const now = new Date(2026, 10, 4, 9).getTime();
    expect(retentionLine(new Date(2026, 10, 11, 9).getTime(), now)).toBe('Recording deletes Nov 11');
    expect(retentionLine(new Date(2026, 10, 4, 23).getTime(), now)).toBe('Recording deletes today');
  });
});

describe('player helpers (R15)', () => {
  it('shows speaker names only when the timed text matches the confirmed speaker turns', () => {
    const session = {
      diarizationState: 'confirmed',
      rawTranscript: 'SPEAKER_0: Hello. How are you?\nSPEAKER_1: Fine.',
      speakerMap: { SPEAKER_0: 'You', SPEAKER_1: 'Client' },
    } as const;
    const lines = [
      { startMs: 0, text: 'Hello. [pause]' },
      { startMs: 600, text: 'How are you?' },
      { startMs: 1800, text: 'Fine.' },
    ];
    expect(timedSpeakers(lines, session).map((speaker) => speaker?.name)).toEqual(['You', 'You', 'Client']);
    expect(timedSpeakers(lines.slice(1), session)).toEqual([]);
    expect(timedSpeakers(lines.map((line) => ({ ...line, startMs: 0 })), session)).toEqual([]);
  });

  it('highlights the last started line and formats times', () => {
    const lines = [{ startMs: 0 }, { startMs: 4000 }, { startMs: 9000 }];
    expect(currentLine(lines, 3999)).toBe(0);
    expect(currentLine(lines, 4000)).toBe(1);
    expect(currentLine([{ startMs: 500 }], 0)).toBe(-1);
    expect(formatTime(65.9)).toBe('1:05');
    expect(formatTime(NaN)).toBe('0:00');
  });

  it('explains why the Audio tab is disabled', () => {
    expect(audioUnavailable({ hasAudio: true, audioExpiresAt: 2000, status: 'done' }, 1000)).toBeNull();
    expect(audioUnavailable({ hasAudio: true, audioExpiresAt: 2000, status: 'done' }, 2000)).toContain('deleted after seven days');
    expect(audioUnavailable({ hasAudio: false, audioExpiresAt: null, status: 'done' })).toContain("Audio isn't kept for this session.");
    expect(audioUnavailable({ hasAudio: false, audioExpiresAt: null, status: 'summarizing' })).toContain("Audio isn't kept for this session.");
  });

  it('does not claim audio was not kept before the transcript is saved (R15)', () => {
    for (const status of ['recording', 'finalizing'] as const) {
      expect(audioPending({ hasAudio: false, audioExpiresAt: null, status })).toBe(true);
      expect(audioUnavailable({ hasAudio: false, audioExpiresAt: null, status })).toBeNull();
    }
    expect(audioPending({ hasAudio: true, audioExpiresAt: 2000, status: 'finalizing' })).toBe(false);
    expect(audioPending({ hasAudio: false, audioExpiresAt: null, status: 'done' })).toBe(false);
  });
});
