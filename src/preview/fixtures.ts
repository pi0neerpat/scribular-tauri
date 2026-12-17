import type { AccessState } from '../lib/types/AccessState';
import type { Appearance } from '../lib/types/Appearance';
import type { CoachAvailability } from '../lib/types/CoachAvailability';
import type { PromptList } from '../lib/types/PromptList';
import type { Session } from '../lib/types/Session';
import type { SessionListItem } from '../lib/types/SessionListItem';
import type { SummaryAvailability } from '../lib/types/SummaryAvailability';
import type { TranscriptSegment } from '../lib/types/TranscriptSegment';

const SESSION_COACH_SCREENS = ['sc-10', 'sc-14', 'sc-15', 'sc-16', 'sc-17', 'sc-18', 'sc-19', 'sc-20', 'sc-21', 'sc-22', 'sc-history'] as const;

export type PreviewScreenId =
  | 'app-shell-01'
  | 'rec-01'
  | 'rec-05'
  | 'rec-12'
  | 'rec-21'
  | 'onboard-01'
  | 'onboard-05'
  | 'nsc-01'
  | (typeof SESSION_COACH_SCREENS)[number];

export type PreviewThemeId = 'light' | 'dark' | 'v1' | 'sage' | 'dawn';

export interface PreviewConfig {
  screen: PreviewScreenId;
  theme: PreviewThemeId;
  epoch: number;
  targetSessionId: string;
  appearance: Appearance;
  access: AccessState;
  summaryAvailability: SummaryAvailability;
  coachAvailability: CoachAvailability;
  prompts: PromptList;
  sessions: Session[];
  segmentsBySession: Record<string, TranscriptSegment[]>;
}

const VALID_SCREENS = new Set<PreviewScreenId>([
  'app-shell-01',
  'rec-01',
  'rec-05',
  'rec-12',
  'rec-21',
  'onboard-01',
  'onboard-05',
  'nsc-01',
  ...SESSION_COACH_SCREENS,
]);

const VALID_THEMES = new Set<PreviewThemeId>(['light', 'dark', 'v1', 'sage', 'dawn']);

const RealDate = Date;

/** Fixed local preview clock (Nov 16, 2026 14:00) so date groups, audio retention, and timestamps are reproducible across days. */
export const PREVIEW_EPOCH = new RealDate(2026, 10, 16, 14, 0, 0, 0).getTime();
const FIRST_NOTE_EPOCH = new RealDate(2026, 10, 17, 14, 0, 0, 0).getTime();

/** Freezes Date.now() and zero-arg Date() so UI date buckets and audio retention match the fixture epoch. */
export function installPreviewClock(epoch = PREVIEW_EPOCH): void {
  globalThis.Date = new Proxy(RealDate, {
    construct(target, args) {
      return Reflect.construct(target, args.length === 0 ? [epoch] : args);
    },
    apply() {
      return new RealDate(epoch).toString();
    },
    get(target, prop, receiver) {
      if (prop === 'now') return () => epoch;
      return Reflect.get(target, prop, receiver);
    },
  });
}

function todayAt(hours: number, minutes: number, epoch = PREVIEW_EPOCH): number {
  const d = new RealDate(epoch);
  d.setHours(hours, minutes, 0, 0);
  return d.getTime();
}

function yesterdayAt(hours: number, minutes: number, epoch = PREVIEW_EPOCH): number {
  const d = new RealDate(epoch);
  d.setDate(d.getDate() - 1);
  d.setHours(hours, minutes, 0, 0);
  return d.getTime();
}

function daysAgo(days: number, epoch = PREVIEW_EPOCH): number {
  const d = new RealDate(epoch);
  d.setDate(d.getDate() - days);
  d.setHours(11, 0, 0, 0);
  return d.getTime();
}

export const DAP_NOTE = [
  'Data',
  'The client reported that Sunday evenings bring “a knot in my stomach” before the work week, and noticed tension in the shoulders earlier this week. The client did not skip lunch on Monday.',
  '',
  'Assessment',
  'The client is noticing body cues sooner and used paced breathing to settle. Mood appears brighter than last session.',
  '',
  'Plan',
  'Continue the Friday planning slot. Notice one more early cue before the next session.',
  '',
  'Risk',
  'No risk indicators reported.',
].join('\n');

export const NARRATIVE_NOTE = [
  'Client Discussed',
  'Sunday evenings still bring “a knot in my stomach”, but the client noticed the bracing earlier this week and did not skip lunch on Monday.',
  '',
  'Therapist Contribution',
  'Explored the first body cue and how the “never doing enough” story shows up while packing for Monday.',
  '',
  'Next Actions',
  'Notice one more early cue before the next session.',
].join('\n');

const RAW_TRANSCRIPT = [
  'SPEAKER_0: It’s been better since we talked about the Sunday thing.',
  'SPEAKER_0: I still get the knot, but I noticed it earlier this week.',
  'SPEAKER_1: What did you notice first?',
  'SPEAKER_0: Mostly my shoulders. I was packing my bag for Monday and I felt them go up, like I was bracing.',
  'SPEAKER_1: And what did you do with that?',
  'SPEAKER_0: I tried the breathing thing. It helped a bit. I didn’t skip lunch on Monday, which is a first.',
].join('\n');

const CONFIRMED_TRANSCRIPT = RAW_TRANSCRIPT
  .replaceAll('SPEAKER_0:', 'Client:')
  .replaceAll('SPEAKER_1:', 'You:');

const TIMED_SEGMENTS: TranscriptSegment[] = [
  { startMs: 0, endMs: 13_500, text: 'It’s been better since we talked about the Sunday thing.' },
  { startMs: 14_000, endMs: 20_500, text: 'I still get the knot, but I noticed it earlier this week.' },
  { startMs: 21_000, endMs: 27_500, text: 'What did you notice first?' },
  { startMs: 28_000, endMs: 36_500, text: 'Mostly my shoulders. I was packing my bag for Monday and I felt them go up, like I was bracing.' },
  { startMs: 37_000, endMs: 42_000, text: 'And what did you do with that?' },
  { startMs: 42_500, endMs: 49_000, text: 'I tried the breathing thing. It helped a bit. I didn’t skip lunch on Monday, which is a first.' },
];

export function buildPrompts(): PromptList {
  return {
    activeId: 'brief-dap',
    createdId: null,
    noteStyleIntroCompleted: true,
    prompts: [
      {
        id: 'narrative',
        name: 'Narrative Therapy',
        description: 'Client-centered narrative summary.',
        text: 'Write a narrative therapy note with Client Discussed, Therapist Contribution, and Next Actions.',
        isDefault: false,
        showInStyleMenu: true,
        styleSpec: null,
      },
      {
        id: 'brief-dap',
        name: 'Brief DAP',
        description: 'Concise Data, Assessment, Plan, and Risk clinical note.',
        text: 'Write a concise DAP note with Data, Assessment, Plan, and Risk sections.',
        isDefault: true,
        showInStyleMenu: true,
        styleSpec: null,
      },
      {
        id: 'therapy-dora',
        name: 'Therapy (DORA)',
        description: 'Data, Observation, Response, Action.',
        text: 'Write a DORA clinical note.',
        isDefault: true,
        showInStyleMenu: true,
        styleSpec: null,
      },
    ],
  };
}

export function appearanceForTheme(theme: PreviewThemeId): Appearance {
  switch (theme) {
    case 'dark':
      return { version: 1, selected: 'default', mode: 'dark', myTheme: null };
    case 'v1':
      return { version: 1, selected: 'scribularV1', mode: 'dark', myTheme: null };
    case 'sage':
      return { version: 1, selected: 'sage', mode: 'light', myTheme: null };
    case 'dawn':
      return {
        version: 1,
        selected: 'myTheme',
        mode: 'light',
        myTheme: {
          origin: 'default',
          copiedMode: 'light',
          values: {
            mode: 'light',
            accent: 'blue',
            tint: 'none',
            background: 'dawn',
            blur: 0,
            brightness: 100,
            starsMotion: false,
          },
        },
      };
    case 'light':
    default:
      return { version: 1, selected: 'default', mode: 'light', myTheme: null };
  }
}

export function sessionToListItem(s: Session): SessionListItem {
  return {
    id: s.id,
    title: s.title,
    createdAt: s.createdAt,
    status: s.status,
    durationMs: s.durationMs,
    hasAudio: s.hasAudio,
    snippet: s.summary ? s.summary.slice(0, 80) : s.status === 'summarizing' ? 'Summarizing…' : '',
    interrupted: s.status === 'failed' && s.error === 'interrupted',
    isSample: s.isSample,
    copiedAt: s.copiedAt,
  };
}

export function parsePreviewParams(search: string): { screen: PreviewScreenId; theme: PreviewThemeId } {
  const params = new URLSearchParams(search);
  const rawScreen = params.get('screen') as PreviewScreenId | null;
  const rawTheme = params.get('theme') as PreviewThemeId | null;
  return {
    screen: rawScreen && VALID_SCREENS.has(rawScreen) ? rawScreen : 'app-shell-01',
    theme: rawTheme && VALID_THEMES.has(rawTheme) ? rawTheme : 'light',
  };
}

export function buildPreviewConfig(search: string, previewEpoch?: number): PreviewConfig {
  const { screen, theme } = parsePreviewParams(search);
  const epoch = previewEpoch ?? (screen === 'onboard-05' ? FIRST_NOTE_EPOCH : PREVIEW_EPOCH);
  const audioExpiresAt = epoch + 7 * 86_400_000;
  const sessions: Session[] = [
    {
      id: 'sess-main',
      title: 'Session at 10:42 AM',
      createdAt: todayAt(10, 42, epoch),
      inputMode: 'micAndSystem',
      status: 'done',
      error: null,
      promptId: 'brief-dap',
      modelId: 'gemma-3-4b',
      transcript: CONFIRMED_TRANSCRIPT,
      plainTranscript: CONFIRMED_TRANSCRIPT,
      rawTranscript: RAW_TRANSCRIPT,
      speakerMap: { SPEAKER_0: 'Client', SPEAKER_1: 'You' },
      diarizationState: 'confirmed',
      summary: DAP_NOTE,
      durationMs: 50_000,
      timings: null,
      hasAudio: true,
      audioExpiresAt,
      previousSummary: null,
      previousPromptId: null,
      previousModelId: null,
      canRedo: false,
      copiedAt: null,
      isSample: false,
    },
    {
      id: 'sess-9am',
      title: 'Session at 9:00 AM',
      createdAt: todayAt(9, 0, epoch),
      inputMode: 'mic',
      status: 'done',
      error: null,
      promptId: 'brief-dap',
      modelId: 'gemma-3-4b',
      transcript: CONFIRMED_TRANSCRIPT,
      plainTranscript: CONFIRMED_TRANSCRIPT,
      rawTranscript: null,
      speakerMap: null,
      diarizationState: 'none',
      summary: DAP_NOTE,
      durationMs: 50 * 60_000,
      timings: null,
      hasAudio: false,
      audioExpiresAt: null,
      previousSummary: null,
      previousPromptId: null,
      previousModelId: null,
      canRedo: false,
      copiedAt: todayAt(9, 55, epoch),
      isSample: false,
    },
    {
      id: 'sess-yesterday',
      title: 'Session at 3:15 PM',
      createdAt: yesterdayAt(15, 15, epoch),
      inputMode: 'micAndSystem',
      status: 'done',
      error: null,
      promptId: 'narrative',
      modelId: 'gemma-3-4b',
      transcript: CONFIRMED_TRANSCRIPT,
      plainTranscript: CONFIRMED_TRANSCRIPT,
      rawTranscript: null,
      speakerMap: null,
      diarizationState: 'none',
      summary: NARRATIVE_NOTE,
      durationMs: 45 * 60_000,
      timings: null,
      hasAudio: false,
      audioExpiresAt: null,
      previousSummary: null,
      previousPromptId: null,
      previousModelId: null,
      canRedo: false,
      copiedAt: yesterdayAt(16, 10, epoch),
      isSample: false,
    },
    {
      id: 'sess-sample',
      title: 'Sample session',
      createdAt: daysAgo(12, epoch),
      inputMode: 'mic',
      status: 'done',
      error: null,
      promptId: 'brief-dap',
      modelId: 'gemma-3-4b',
      transcript: CONFIRMED_TRANSCRIPT,
      plainTranscript: CONFIRMED_TRANSCRIPT,
      rawTranscript: null,
      speakerMap: null,
      diarizationState: 'none',
      summary: DAP_NOTE,
      durationMs: 20 * 60_000,
      timings: null,
      hasAudio: false,
      audioExpiresAt: null,
      previousSummary: null,
      previousPromptId: null,
      previousModelId: null,
      canRedo: false,
      copiedAt: null,
      isSample: true,
    },
  ];

  const prompts = buildPrompts();
  if (screen === 'onboard-01' || screen === 'onboard-05') {
    prompts.activeId = 'soap';
    prompts.prompts.unshift({
      id: 'soap', name: 'SOAP Note', description: '', text: '',
      isDefault: true, showInStyleMenu: true, styleSpec: null,
    });
    const firstNote = sessions[0];
    const date = new RealDate(firstNote.createdAt);
    const weekday = date.toLocaleDateString('en-US', { weekday: 'long' });
    const time = date.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' });
    firstNote.title = `${weekday}, ${time}`;
    firstNote.promptId = 'soap';
    firstNote.durationMs = 18 * 60_000;
    firstNote.summary = [
      'Subjective\nReports sleeping better since starting an evening routine. Work stress remains the main concern.',
      'Objective\nEngaged and on time. Speech normal in rate and tone.',
      'Assessment\nProgress toward the sleep goal; stress management still developing.',
      'Plan\nContinue the routine. Practise one boundary-setting script before next week.',
    ].join('\n\n');
  }

  const visibleSessions = screen === 'onboard-01' ? sessions.filter((session) => session.isSample)
    : screen === 'onboard-05' ? sessions.filter((session) => session.id === 'sess-main' || session.isSample)
    : sessions;

  return {
    screen,
    theme,
    epoch,
    targetSessionId: screen === 'onboard-01' ? 'sess-sample' : 'sess-main',
    appearance: appearanceForTheme(theme),
    access: { kind: 'trial', daysLeft: 12 },
    summaryAvailability: 'ready',
    coachAvailability: screen === 'sc-21'
      ? { reason: 'recording', message: "The coach isn't available while you're recording.", sessionMessage: null, retry: null }
      : { reason: null, message: null, sessionMessage: null, retry: null },
    prompts,
    sessions: visibleSessions,
    segmentsBySession: {
      'sess-main': TIMED_SEGMENTS,
    },
  };
}

/** Valid 8 kHz 8-bit mono silent WAV buffer for deterministic WebKit <audio> playback. */
export function createSilentWav(durationSeconds = 50): Uint8Array<ArrayBuffer> {
  const sampleRate = 8000;
  const dataSize = sampleRate * durationSeconds;
  const buffer = new ArrayBuffer(44 + dataSize);
  const view = new DataView(buffer);
  const writeStr = (offset: number, value: string) => {
    for (let i = 0; i < value.length; i++) view.setUint8(offset + i, value.charCodeAt(i));
  };
  writeStr(0, 'RIFF');
  view.setUint32(4, 36 + dataSize, true);
  writeStr(8, 'WAVE');
  writeStr(12, 'fmt ');
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true); // PCM
  view.setUint16(22, 1, true); // mono
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate, true);
  view.setUint16(32, 1, true);
  view.setUint16(34, 8, true);
  writeStr(36, 'data');
  view.setUint32(40, dataSize, true);
  new Uint8Array(buffer, 44).fill(0x80);
  return new Uint8Array(buffer);
}
