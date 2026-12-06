// Kept-audio playback (parity spec 01 R19/R22): what the player shows.
import { requestSessionAudio } from '../api';
import type { PlaybackError } from '../types/PlaybackError';
import type { Session } from '../types/Session';
import type { SessionStatus } from '../types/SessionStatus';

export type AudioView =
  | { kind: 'hidden' }
  | { kind: 'player'; url: string }
  | { kind: 'message'; text: string };

const messages: Record<PlaybackError, string | null> = {
  notFound: null,
  expired: 'This recording has been deleted',
  tooLarge: 'Recording too long to play in the app',
  failed: "Couldn't load the recording",
};

/** Fetches the WAV and wraps it in a blob URL; the caller revokes it. Never throws. */
export async function openAudio(id: string): Promise<AudioView> {
  try {
    const bytes = await requestSessionAudio(id);
    return { kind: 'player', url: URL.createObjectURL(new Blob([bytes], { type: 'audio/wav' })) };
  } catch (e) {
    const text = typeof e === 'string' && e in messages ? messages[e as PlaybackError] : messages.failed;
    return text === null ? { kind: 'hidden' } : { kind: 'message', text };
  }
}

/** "Recording deletes Nov 11", or "Recording deletes today" on the last day. */
export function retentionLine(expiresAt: number, now: number = Date.now()): string {
  const at = new Date(expiresAt);
  if (at.toDateString() === new Date(now).toDateString() || expiresAt < now) {
    return 'Recording deletes today';
  }
  return `Recording deletes ${at.toLocaleDateString('en-US', { month: 'short', day: 'numeric' })}`;
}

export const SPEEDS = [0.75, 1, 1.25, 1.5, 2];

/** Match timed segments to speaker turns only when their text aligns in order. */
export function timedSpeakers(lines: readonly { text: string; startMs: number }[], session: Pick<Session, 'diarizationState' | 'rawTranscript' | 'speakerMap'>) {
  if (session.diarizationState !== 'confirmed' || !session.rawTranscript || !session.speakerMap) return [];
  const turns = session.rawTranscript.split('\n').map((line) => /^([^:]+): (.+)$/.exec(line));
  const speakers: ({ name: string; index: number } | undefined)[] = [];
  const ids = Object.keys(session.speakerMap);
  let index = 0;
  let remaining = turns[0]?.[2] ?? '';
  for (const [i, line] of lines.entries()) {
    const text = line.text.replace(/\[[^\]]*\]/g, '').trim();
    if (!text) { speakers.push(undefined); continue; }
    // Tied timestamps can have different source ordering in the two transcripts.
    if (i > 0 && line.startMs === lines[i - 1].startMs) return [];
    const id = turns[index]?.[1];
    if (!id || !ids.includes(id) || (remaining !== text && !remaining.startsWith(text + ' '))) return [];
    speakers.push({ name: session.speakerMap[id].trim() || id, index: ids.indexOf(id) });
    remaining = remaining.slice(text.length).trimStart();
    if (!remaining) remaining = turns[++index]?.[2] ?? '';
  }
  return index === turns.length ? speakers : [];
}

/** Index of the line playing at `ms`: the last one that has started, or -1 before the first. */
export function currentLine(lines: { startMs: number }[], ms: number): number {
  let found = -1;
  for (let i = 0; i < lines.length && lines[i].startMs <= ms; i++) found = i;
  return found;
}

/** "1:05" from seconds. */
export function formatTime(seconds: number): string {
  const s = Math.max(0, Math.floor(seconds || 0));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}

type AudioState = { hasAudio: boolean; audioExpiresAt: number | null; status: SessionStatus };

/**
 * True while the transcript is still being saved: the keep-or-delete decision
 * (R13a/b) happens at that save, so a missing `hasAudio` does not yet mean
 * the audio was not kept.
 */
export function audioPending(session: AudioState): boolean {
  return !session.hasAudio && (session.status === 'recording' || session.status === 'finalizing');
}

/** Why the Audio tab is disabled (R15), or null when audio can play or is still pending. */
export function audioUnavailable(session: AudioState, now: number = Date.now()): string | null {
  if (session.audioExpiresAt !== null && now >= session.audioExpiresAt) return "This session's audio was deleted after seven days. The note and transcript are still here.";
  if (audioPending(session)) return null;
  if (!session.hasAudio) return 'No audio was kept for this session. Turn on Keep audio in Settings to keep future recordings on this Mac for seven days.';
  return null;
}
