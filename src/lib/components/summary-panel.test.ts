// @vitest-environment jsdom
import { afterEach, expect, it, vi } from 'vitest';
import { flushSync, mount, unmount } from 'svelte';
import { fromStore, writable } from 'svelte/store';
import { COACH_CONTEXT, type CoachContext } from '../coach-context';
import type { Session } from '../types/Session';

const api = vi.hoisted(() => ({
  cancelJob: vi.fn(), copyText: vi.fn(), markNoteCopied: vi.fn().mockResolvedValue(undefined), getPromptList: vi.fn(),
  sessionCoachStart: vi.fn(), sessionCoachStop: vi.fn(), sessionCoachAccept: vi.fn(), retrySummaryModel: vi.fn(),
  sessionCoachChat: vi.fn().mockResolvedValue(null), sessionCoachPrefill: vi.fn().mockResolvedValue(undefined),
  sessionCoachClose: vi.fn().mockResolvedValue(undefined),
  sessionCoachStylePreview: vi.fn(), sessionCoachStyleSave: vi.fn(), sessionCoachStyleDiscard: vi.fn().mockResolvedValue(undefined),
  getSummaryAvailability: vi.fn().mockResolvedValue('ready'), onSummaryAvailability: vi.fn(async () => () => {}),
  subscribeSummaryAvailability: vi.fn(async (callback: (state: string) => void, _onError: (error: unknown) => void) => { callback(await api.getSummaryAvailability()); return () => {}; }),
  openSettings: vi.fn(), openExternalLink: vi.fn(), regenerateSummary: vi.fn(), undoSummary: vi.fn(), redoSummary: vi.fn(), updateSession: vi.fn(), getSession: vi.fn(),
}));
vi.mock('../api', () => api);
const { default: SummaryPanel } = await import('./SummaryPanel.svelte');
const { accessState } = await import('../license');

const session: Session = {
  id: 'session-1', title: 'Session', createdAt: 1, inputMode: 'mic', status: 'done', error: null,
  promptId: 'prompt-1', modelId: null, transcript: 'transcript text', plainTranscript: null, rawTranscript: null,
  speakerMap: null, diarizationState: 'none', summary: 'saved summary', durationMs: 1000, timings: null,
  hasAudio: false, audioExpiresAt: null, previousSummary: null, previousPromptId: null, previousModelId: null, canRedo: false, copiedAt: null, isSample: false,
};
const prompts = { prompts: [{ id: 'prompt-1', name: 'Style', description: '', text: '', isDefault: false, showInStyleMenu: true, styleSpec: null }], activeId: 'prompt-1', createdId: null, noteStyleIntroCompleted: true };

afterEach(() => accessState.set(null));
const named = (target: HTMLElement, label: string) => [...target.querySelectorAll('button')].find((b) => b.textContent?.trim().replace(/^✓\s*/, '') === label);
const noteBox = (target: HTMLElement) => target.querySelector<HTMLTextAreaElement>('textarea[aria-label="Note"]');
const styleSelect = (target: HTMLElement) => target.querySelector<HTMLSelectElement>('select')!;
function pick(target: HTMLElement, id: string) {
  const select = styleSelect(target);
  select.value = id;
  select.dispatchEvent(new Event('change', { bubbles: true }));
}

it('places the first-note tip after the session header in reading order', () => {
  const dismissTip = vi.fn();
  const coach: CoachContext = {
    availability: () => ({ reason: null, message: null, sessionMessage: null, retry: null }),
    open: vi.fn(), firstNoteTip: () => true, tipSaving: () => false, tipSaveFailed: () => false,
    dismissTip, styles: () => prompts, updateStyles: vi.fn(),
  };
  const target = document.createElement('div');
  const app = mount(SummaryPanel, { target, props: { session, prompts }, context: new Map([[COACH_CONTEXT, coach]]) });
  flushSync();
  const tip = target.querySelector('aside[aria-label="Note style tip"]')!;
  expect(target.querySelector('h1')!.compareDocumentPosition(tip) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  expect(tip.compareDocumentPosition(target.querySelector('[role="tablist"]')!) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  tip.querySelector<HTMLButtonElement>('button[aria-label="Dismiss tip"]')!.click();
  expect(dismissTip).toHaveBeenCalledOnce();
  unmount(app);
});

it('separates the duration, speakers, and style in the session header', () => {
  const target = document.createElement('div');
  const app = mount(SummaryPanel, { target, props: { prompts, session: {
    ...session, createdAt: Date.now(), durationMs: 60_000,
    diarizationState: 'confirmed', speakerMap: { 'Speaker 1': 'You', 'Speaker 2': 'Client' },
  } } });
  flushSync();
  const toolbar = target.querySelector('header[role="toolbar"]')!;
  expect(toolbar.querySelector('h1')?.textContent).toBe(session.title);
  expect(target.querySelectorAll('h1')).toHaveLength(1);
  expect(target.querySelector('.session-scroll h1')).toBeNull();
  expect(target.querySelector('.metadata span')?.textContent).toBe('Today · 1 min · You and Client · Style');
  unmount(app);
});

it('shows Copied only after a copy in this view, never from the saved marker (R13)', () => {
  const target = document.createElement('div');
  const app = mount(SummaryPanel, { target, props: { session: { ...session, copiedAt: 123 }, management: true, prompts } });
  flushSync();
  expect(named(target, 'Copy Note')).toBeDefined();
  expect(named(target, 'Copied')).toBeUndefined();
  unmount(app);
});

it('keeps view and copy but blocks edits and rewrites for a lapsed licence', async () => {
  accessState.set({ kind: 'licenseLapsed' });
  const target = document.createElement('div');
  const app = mount(SummaryPanel, { target, props: { session, management: true, prompts } });
  await vi.waitFor(() => expect(target.textContent).toContain('Your existing notes are still available.'));
  expect(named(target, 'Copy Note')!.disabled).toBe(false);
  expect(styleSelect(target).disabled).toBe(true);
  expect(noteBox(target)).toBeNull();
  expect(target.querySelector('pre[aria-label="Note"]')?.textContent).toBe('saved summary');
  expect(named(target, 'Regenerate')).toBeUndefined();
  expect(named(target, 'Delete')).toBeUndefined();
  unmount(app);
  accessState.set(null);
});

it('copies the saved summary, reports success, and rewrites when a style is picked (R12)', async () => {
  const writeText = vi.fn().mockResolvedValue(undefined);
  api.regenerateSummary.mockClear().mockResolvedValue(undefined);
  Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText } });
  const target = document.createElement('div');
  const app = mount(SummaryPanel, { target, props: { session, management: true, prompts } });
  named(target, 'Copy Note')!.click();
  await vi.waitFor(() => expect(writeText).toHaveBeenCalledWith('saved summary'));
  await vi.waitFor(() => expect(api.markNoteCopied).toHaveBeenCalledWith('session-1', 'saved summary'));
  await vi.waitFor(() => expect(named(target, 'Copied')).toBeDefined());
  // The check mark is spaced by its own box, so flex layout can't collapse it into "✓Copied".
  const check = named(target, 'Copied')!.querySelector('.copied-check');
  expect(check?.textContent).toBe('✓');
  expect(check?.getAttribute('aria-hidden')).toBe('true');
  await vi.waitFor(() => expect(styleSelect(target).disabled).toBe(false));
  pick(target, 'prompt-1');
  await vi.waitFor(() => expect(api.regenerateSummary).toHaveBeenCalledWith('session-1', 'prompt-1'));
  expect(named(target, 'Regenerate')).toBeUndefined();
  unmount(app);
});

it('saves an in-place edit on blur and before a rewrite (R12)', async () => {
  api.updateSession.mockClear().mockImplementation(async (_id: string, patch: { summary: string }) => ({ ...session, summary: patch.summary }));
  api.regenerateSummary.mockClear().mockResolvedValue(undefined);
  const onUpdate = vi.fn();
  const target = document.createElement('div');
  const app = mount(SummaryPanel, { target, props: { session, management: true, prompts, onUpdate } });
  const box = noteBox(target)!;
  box.value = 'my edit';
  box.dispatchEvent(new Event('input', { bubbles: true }));
  box.dispatchEvent(new Event('blur'));
  await vi.waitFor(() => expect(api.updateSession).toHaveBeenCalledWith('session-1', { summary: 'my edit' }));
  await vi.waitFor(() => expect(onUpdate).toHaveBeenCalledWith(expect.objectContaining({ summary: 'my edit' })));
  box.value = 'second edit';
  box.dispatchEvent(new Event('input', { bubbles: true }));
  await vi.waitFor(() => expect(styleSelect(target).disabled).toBe(false));
  pick(target, 'prompt-1');
  await vi.waitFor(() => expect(api.regenerateSummary).toHaveBeenCalled());
  expect(api.updateSession).toHaveBeenLastCalledWith('session-1', { summary: 'second edit' });
  expect(api.updateSession.mock.invocationCallOrder.at(-1)!).toBeLessThan(api.regenerateSummary.mock.invocationCallOrder[0]);
  unmount(app);
});

it('shows Undo after a rewrite finishes and clears it on copy (R12)', async () => {
  api.regenerateSummary.mockClear().mockResolvedValue(undefined);
  const rewritten: Session = { ...session, summary: 'rewritten', previousSummary: 'saved summary' };
  api.undoSummary.mockClear().mockResolvedValue({ ...session, canRedo: true });
  Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText: vi.fn().mockResolvedValue(undefined) } });
  const current = writable<Session>(session);
  const state = fromStore(current);
  const onUpdate = vi.fn((next: Session) => current.set(next));
  const target = document.createElement('div');
  const app = mount(SummaryPanel, { target, props: {
    get session() { return state.current; }, management: true, prompts, onUpdate,
    progress: { sessionId: session.id, state: 'summarizing', stepIndex: 2, stepCount: 2, message: 'Generating summary...' },
  } });
  await vi.waitFor(() => expect(styleSelect(target).disabled).toBe(false));
  pick(target, 'prompt-1');
  await vi.waitFor(() => expect(api.regenerateSummary).toHaveBeenCalled());
  current.set({ ...session, status: 'summarizing' });
  flushSync();
  expect(named(target, 'Stop')).toBeDefined();
  expect(named(target, 'Copy Note')?.disabled).toBe(true);
  expect(target.textContent).toContain('Writing your note in Style…');
  expect(target.querySelector('.writing-status')?.textContent?.replace(/\s+/g, ' ').trim())
    .toBe('✓ Transcribed · Writing note · About a minute left');
  expect(target.querySelector('.style-pill.dimmed')).not.toBeNull();
  expect(target.querySelector('progress')?.position).toBe(0.5);
  current.set(rewritten);
  await vi.waitFor(() => expect(named(target, 'Undo')).toBeDefined());
  expect(target.querySelector('.undo span')?.textContent).toBe('Rewritten as Style.');
  expect(target.querySelector('.undo > svg')).not.toBeNull();
  expect(target.querySelector('.undo')?.nextElementSibling?.classList.contains('note-editor')).toBe(true);
  expect(noteBox(target)!.value).toBe('rewritten');
  await app.copy();
  await vi.waitFor(() => expect(named(target, 'Undo')).toBeUndefined());
  expect(await app.undo()).toBe(true);
  expect(api.undoSummary).toHaveBeenCalledWith('session-1');
  unmount(app);
});

it('opens on Note, copies the transcript without marking the note, and disables Audio without kept audio (R11, R13, R15)', async () => {
  api.markNoteCopied.mockClear();
  const writeText = vi.fn().mockResolvedValue(undefined);
  Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText } });
  const target = document.createElement('div');
  const app = mount(SummaryPanel, { target, props: { session, management: true, prompts } });
  flushSync();
  const tabs = [...target.querySelectorAll<HTMLButtonElement>('[role="tab"]')];
  expect(tabs.map((t) => t.textContent)).toEqual(['Note', 'Transcript', 'Audio']);
  expect(tabs[0].getAttribute('aria-selected')).toBe('true');
  expect(tabs[2].getAttribute('aria-disabled')).toBe('true');
  expect(tabs[2].getAttribute('aria-describedby')).toBe(target.querySelector('[role="tooltip"]')?.id);
  expect(target.querySelector('[role="tooltip"]')?.textContent).toBe("Audio isn't kept for this session. To keep audio for new sessions, turn on Keep audio in Settings ▸ Recording.");
  tabs[2].click();
  flushSync();
  expect(tabs[0].getAttribute('aria-selected')).toBe('true');
  app.showTab('transcript');
  flushSync();
  expect(target.querySelector('[role="tabpanel"]')?.getAttribute('aria-label')).toBe('Transcript');
  named(target, 'Copy Transcript')!.click();
  await vi.waitFor(() => expect(writeText).toHaveBeenCalledWith('transcript text'));
  expect(api.markNoteCopied).not.toHaveBeenCalled();
  app.showTab('audio');
  flushSync();
  expect(target.querySelector('[role="tabpanel"]')?.getAttribute('aria-label')).toBe('Transcript');
  unmount(app);
});

it('keeps Audio enabled while the transcript is still processing (R15)', () => {
  const target = document.createElement('div');
  const app = mount(SummaryPanel, { target, props: { session: { ...session, status: 'finalizing', summary: '' }, management: true, prompts } });
  flushSync();
  const audioTab = [...target.querySelectorAll<HTMLButtonElement>('[role="tab"]')][2];
  expect(audioTab.hasAttribute('aria-disabled')).toBe(false);
  expect(target.querySelector('[role="tooltip"]')).toBeNull();
  app.showTab('audio');
  flushSync();
  expect(target.querySelector('[role="tabpanel"]')?.getAttribute('aria-label')).toBe('Audio');
  expect(target.textContent).toContain('Audio will be ready when the transcript is saved.');
  unmount(app);
});

it('does not mark a failed clipboard copy as copied', async () => {
  const writeText = vi.fn().mockRejectedValue(new Error('clipboard denied'));
  api.markNoteCopied.mockClear();
  Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText } });
  const target = document.createElement('div');
  const app = mount(SummaryPanel, { target, props: { session, management: true, prompts } });
  await app.copy();
  expect(api.markNoteCopied).not.toHaveBeenCalled();
  expect(target.textContent).toContain('clipboard denied');
  expect(target.textContent).not.toContain('Copied');
  unmount(app);
});

it('copies the saved note while a candidate stays pending', async () => {
  let result!: (value: unknown) => void;
  api.sessionCoachStart.mockImplementation(async (_id, _request, onResult) => {
    result = onResult;
    return { jobId: 'job', unlisten: vi.fn() };
  });
  const writeText = vi.fn().mockResolvedValue(undefined);
  Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText } });
  const coach: CoachContext = {
    availability: () => ({ reason: null, message: null, sessionMessage: null, retry: null }),
    open: vi.fn(), firstNoteTip: () => false, tipSaving: () => false, tipSaveFailed: () => false, dismissTip: vi.fn(), styles: () => prompts, updateStyles: vi.fn(),
  };
  const target = document.createElement('div');
  const app = mount(SummaryPanel, { target, props: { session, management: true, prompts }, context: new Map([[COACH_CONTEXT, coach]]) });
  const input = target.querySelector<HTMLInputElement>('input[aria-label="Ask Coach to change the note"]')!;
  input.value = 'Shorten Plan';
  input.dispatchEvent(new Event('input', { bubbles: true }));
  target.querySelector('form')!.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
  await vi.waitFor(() => expect(result).toBeDefined());
  result({ jobId: 'job', sessionId: 'session-1', outcome: { kind: 'candidate', candidateId: 'candidate', note: 'Revised note' } });
  flushSync();
  await app.copy();
  expect(writeText).toHaveBeenCalledWith('saved summary');
  expect(target.textContent).toContain('Revised note');
  expect(target.textContent).toContain('Use This');
  unmount(app);
});

it('keeps the progress skeleton visible while rewriting and shows the completed note in place', async () => {
  api.regenerateSummary.mockClear().mockResolvedValue(undefined);
  const current = writable<Session>({ ...session, status: 'awaitingModel', summary: '' });
  const state = fromStore(current);
  const coach: CoachContext = {
    availability: () => ({ reason: null, message: null, sessionMessage: null, retry: null }),
    open: vi.fn(), firstNoteTip: () => false, tipSaving: () => false, tipSaveFailed: () => false, dismissTip: vi.fn(), styles: () => prompts, updateStyles: vi.fn(),
  };
  const target = document.createElement('div');
  const app = mount(SummaryPanel, { target, props: { get session() { return state.current; } }, context: new Map([[COACH_CONTEXT, coach]]) });
  flushSync();
  try {
    expect(named(target, 'Cancel')).toBeDefined();
    expect(named(target, 'Style')?.disabled).toBe(true);
    // The completed first summary replaces the pending session without remounting the panel.
    current.set(session);
    await vi.waitFor(() => expect(named(target, 'Style')?.disabled).toBe(false));
    expect(target.querySelector('.skeleton')).toBeNull();
    named(target, 'Style')!.click();
    await vi.waitFor(() => expect(api.regenerateSummary).toHaveBeenCalledWith(session.id, 'prompt-1'));
    current.set({ ...session, status: 'summarizing' });
    flushSync();
    expect(named(target, 'Stop')).toBeDefined();
    expect(named(target, 'Copy Note')?.disabled).toBe(true);
    expect(target.querySelector('.skeleton')).not.toBeNull();
    expect(target.textContent).toContain('The transcript is ready now. You can start another recording while this note is written.');
    current.set({ ...session, summary: 'regenerated summary' });
    flushSync();
    expect(noteBox(target)?.value).toBe('regenerated summary');
    expect(target.querySelector('.skeleton')).toBeNull();
  } finally {
    unmount(app);
  }
});

it('shows Undo after a rewrite whose job starts after regenerateSummary resolves', async () => {
  api.regenerateSummary.mockClear().mockResolvedValue(undefined);
  const current = writable<Session>({ ...session, previousSummary: null });
  const state = fromStore(current);
  const coach: CoachContext = {
    availability: () => ({ reason: null, message: null, sessionMessage: null, retry: null }),
    open: vi.fn(), firstNoteTip: () => false, tipSaving: () => false, tipSaveFailed: () => false, dismissTip: vi.fn(), styles: () => prompts, updateStyles: vi.fn(),
  };
  const target = document.createElement('div');
  const app = mount(SummaryPanel, { target, props: { get session() { return state.current; } }, context: new Map([[COACH_CONTEXT, coach]]) });
  flushSync();
  try {
    await vi.waitFor(() => expect(named(target, 'Style')?.disabled).toBe(false));
    named(target, 'Style')!.click();
    await vi.waitFor(() => expect(api.regenerateSummary).toHaveBeenCalled());
    await vi.waitFor(() => expect(named(target, 'Style')?.disabled).toBe(false));
    flushSync();
    // Status is still 'done' here: the job has not started yet.
    expect(target.textContent).not.toContain('Rewritten as');
    current.set({ ...session, status: 'summarizing', previousSummary: null });
    flushSync();
    current.set({ ...session, summary: 'rewritten summary', previousSummary: session.summary });
    flushSync();
    expect(target.textContent).toContain('Rewritten as Style.');
    expect(named(target, 'Undo')).toBeDefined();
  } finally {
    unmount(app);
  }
});

function mountLive(initial: Session) {
  const current = writable<Session>(initial);
  const state = fromStore(current);
  const coach: CoachContext = {
    availability: () => ({ reason: null, message: null, sessionMessage: null, retry: null }),
    open: vi.fn(), firstNoteTip: () => false, tipSaving: () => false, tipSaveFailed: () => false, dismissTip: vi.fn(), styles: () => prompts, updateStyles: vi.fn(),
  };
  const target = document.createElement('div');
  const app = mount(SummaryPanel, { target, props: { get session() { return state.current; }, onUpdate: (s: Session) => current.set(s) }, context: new Map([[COACH_CONTEXT, coach]]) });
  flushSync();
  return { current, target, app, coach };
}

async function acceptStyleEdit(target: HTMLElement, current: ReturnType<typeof mountLive>['current'], id: string) {
  const before = fromStore(current).current;
  const note = `accepted ${id}`;
  api.sessionCoachStart.mockImplementationOnce(async (_session, _request, result) => {
    result({ jobId: id, sessionId: session.id, outcome: { kind: 'candidate', candidateId: id, note } });
    return { jobId: id, unlisten: vi.fn() };
  });
  api.sessionCoachAccept.mockResolvedValueOnce({ ...before, summary: note, previousSummary: before.summary, canRedo: false });
  const input = target.querySelector<HTMLInputElement>('input[aria-label="Ask Coach to change the note"]')!;
  input.value = 'Shorten Plan';
  input.dispatchEvent(new Event('input', { bubbles: true }));
  flushSync();
  target.querySelector('form')!.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
  const active = () => target.querySelector<HTMLElement>('[aria-label="Candidate note"]');
  await vi.waitFor(() => expect(active()).not.toBeNull());
  named(active()!, 'Use This')!.click();
  await vi.waitFor(() => expect(target.querySelector('[aria-label="Style offer in Coach"]')).not.toBeNull());
}

it('offers to create a style from an accepted note when no update is available', async () => {
  api.sessionCoachStylePreview.mockReset().mockResolvedValue(null);
  const { current, target, app, coach } = mountLive(session);
  try {
    await acceptStyleEdit(target, current, 'A');
    expect(target.querySelector('[role="log"]')?.textContent).toContain('Updated this session note. Do you want to use this style for future sessions?');
    named(target, 'Not now')!.click();
    flushSync();
    expect(named(target, 'Create New Style')).toBeUndefined();
    expect(coach.open).not.toHaveBeenCalled();

    await acceptStyleEdit(target, current, 'B');
    const create = named(target, 'Create New Style')!;
    create.click();
    flushSync();
    expect(coach.open).toHaveBeenCalledWith({ exampleText: 'accepted B' }, expect.any(HTMLElement));
    expect(named(target, 'Create New Style')).toBeUndefined();
  } finally {
    await unmount(app);
  }
});

it('AS7: one offer shared by chat and copy, cleared by dismissal, Undo, or navigation', async () => {
  const writeText = vi.fn().mockResolvedValue(undefined);
  Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText } });
  api.sessionCoachStylePreview.mockReset().mockImplementation(async (id: string) => ({
    previewId: `preview-${id}`, styleName: 'Style — My version', createsCopy: true, instructions: ['Keep the Plan section concise.'],
  }));
  api.sessionCoachStyleSave.mockReset().mockResolvedValue(prompts);
  api.sessionCoachStyleDiscard.mockClear();
  const { current, target, app } = mountLive(session);
  const chat = () => target.querySelector<HTMLElement>('[aria-label="Style offer in Coach"]');
  const copy = () => target.querySelector<HTMLElement>('[aria-label="Style offer after copying"]');
  const review = () => target.querySelector<HTMLElement>('[aria-label="Style preview"]');
  const accept = (id: string) => acceptStyleEdit(target, current, id);

  try {
    await accept('A');
    expect(target.querySelector('.undo span')?.textContent).toBe('Changed with the Coach ·');
    expect(noteBox(target)?.value).toBe('accepted A');
    const offerBubbles = () => [...target.querySelectorAll('[role="log"] .bubble')].map((bubble) => bubble.textContent);
    expect(offerBubbles()).toContain('Updated this session note. Also use these changes for your Style style?');
    expect(chat()?.querySelector('.bubble')).toBeNull();
    named(target, 'Transcript')!.click();
    flushSync();
    named(target, 'Note')!.click();
    flushSync();
    expect(target.querySelector('[role="log"]')?.textContent).toContain('Updated this session note.');
    writeText.mockRejectedValueOnce('Clipboard refused');
    await app.copy();
    expect(copy()).toBeNull();
    await app.copy();
    flushSync();
    expect(copy()?.querySelector('strong')?.textContent).toBe('Update “Style” for future notes?');
    expect(copy()?.querySelector('p')?.textContent).toBe('These changes could be used in future notes. Built-in styles get a custom copy. This note is already copied.');
    expect(named(target, 'Undo')).toBeDefined();
    expect(writeText).toHaveBeenLastCalledWith('accepted A');
    named(copy()!, 'Just This Note')!.click();
    await app.copy();
    flushSync();
    expect(api.sessionCoachStyleDiscard).toHaveBeenCalledWith('A');
    expect(chat()).toBeNull();
    expect(copy()).toBeNull();

    await accept('B');
    expect(offerBubbles().filter((text) => text === 'Updated this session note.')).toHaveLength(1);
    expect(offerBubbles().filter((text) => text?.includes('Also use these changes'))).toHaveLength(1);
    await app.copy();
    flushSync();
    named(chat()!, 'Also use this for my Style style')!.click();
    flushSync();
    expect(chat()).toBeNull();
    expect(copy()).toBeNull();
    expect(review()?.textContent).toContain('Keep the Plan section concise.');
    expect(api.sessionCoachStyleSave).not.toHaveBeenCalled();
    api.sessionCoachStyleSave.mockRejectedValueOnce('Couldn’t save the style.');
    named(review()!, 'Save Style')!.click();
    await vi.waitFor(() => expect(target.textContent).toContain('Couldn’t save the style.'));
    expect(review()?.textContent).toContain('Keep the Plan section concise.');
    expect(named(review()!, 'Save Style')?.disabled).toBe(false);
    api.sessionCoachStyleSave.mockResolvedValueOnce(null);
    named(review()!, 'Save Style')!.click();
    await vi.waitFor(() => expect(named(review()!, 'Get Fresh Preview')).toBeDefined());
    expect(named(review()!, 'Save Style')).toBeUndefined();
    expect(api.sessionCoachStyleSave.mock.calls).toEqual([['preview-B'], ['preview-B']]);
    api.sessionCoachStylePreview.mockClear();
    api.sessionCoachStylePreview.mockResolvedValueOnce({
      previewId: 'fresh-B', styleName: 'Style — My version', createsCopy: true, instructions: ['Keep the Plan section concise.'],
    });
    named(review()!, 'Get Fresh Preview')!.click();
    await vi.waitFor(() => expect(named(review()!, 'Save Style')).toBeDefined());
    expect(api.sessionCoachStylePreview.mock.calls).toEqual([['B']]);
    named(review()!, 'Save Style')!.click();
    await vi.waitFor(() => expect(target.textContent).toContain('Style saved for future notes.'));
    expect(api.sessionCoachStyleSave).toHaveBeenLastCalledWith('fresh-B');
    await app.copy();
    expect(copy()).toBeNull();

    await accept('C');
    api.undoSummary.mockResolvedValueOnce({ ...session, summary: 'accepted B', canRedo: true });
    named(target, 'Undo')!.click();
    await vi.waitFor(() => expect(chat()).toBeNull());
    expect(api.sessionCoachStyleDiscard).toHaveBeenCalledWith('C');
    await app.copy();
    expect(copy()).toBeNull();

    await accept('D');
    const saved = fromStore(current).current;
    current.set({ ...session, id: 'other' });
    flushSync();
    current.set(saved);
    flushSync();
    expect(api.sessionCoachStyleDiscard).toHaveBeenCalledWith('D');
    expect(chat()).toBeNull();
    await app.copy();
    expect(copy()).toBeNull();
  } finally {
    await unmount(app);
  }
});

it('preserves an in-place edit when accepting a stale Coach proposal', async () => {
  const { current, target, app } = mountLive(session);
  const revised = 'Proposed note';
  api.sessionCoachStart.mockImplementationOnce(async (_id, _request, result) => {
    result({ jobId: 'edit', sessionId: session.id, outcome: { kind: 'candidate', candidateId: 'edit', note: revised } });
    return { jobId: 'edit', unlisten: vi.fn() };
  });
  api.sessionCoachAccept.mockClear();
  api.updateSession.mockImplementationOnce(async (_id, patch) => ({ ...session, summary: patch.summary }));
  const input = target.querySelector<HTMLInputElement>('input[aria-label="Ask Coach to change the note"]')!;
  input.value = 'Shorten Plan';
  input.dispatchEvent(new Event('input', { bubbles: true }));
  target.querySelector('form')!.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
  await vi.waitFor(() => expect(named(target, 'Use This')).toBeDefined());

  const note = noteBox(target)!;
  note.value = 'My own edit';
  note.dispatchEvent(new Event('input', { bubbles: true }));
  flushSync();
  named(target, 'Use This')!.click();
  await vi.waitFor(() => expect(target.textContent).toContain('The note changed. Ask for a new revision to review.'));
  expect(api.sessionCoachAccept).not.toHaveBeenCalled();
  expect(fromStore(current).current.summary).toBe('My own edit');
  await unmount(app);
});

it('does not show Undo on another note when a rewrite resolves after navigation', async () => {
  let resolve!: () => void;
  api.regenerateSummary.mockClear().mockImplementation(() => new Promise<void>((r) => { resolve = r; }));
  const { current, target, app } = mountLive(session);
  try {
    await vi.waitFor(() => expect(named(target, 'Style')?.disabled).toBe(false));
    named(target, 'Style')!.click();
    await vi.waitFor(() => expect(api.regenerateSummary).toHaveBeenCalled());
    const other: Session = { ...session, id: 'session-2', summary: 'other note' };
    current.set(other);
    flushSync();
    resolve();
    await Promise.resolve(); await Promise.resolve();
    current.set({ ...other, summary: 'other edited', previousSummary: 'other note' });
    flushSync();
    expect(target.textContent).not.toContain('Note rewritten.');
  } finally {
    unmount(app);
  }
});

it('does not show Undo for a manual edit saved while a rewrite is queued', async () => {
  api.regenerateSummary.mockClear().mockResolvedValue(undefined);
  api.updateSession.mockReset().mockImplementation(async (_id: string, patch: { summary: string }) => ({ ...session, summary: patch.summary, previousSummary: session.summary }));
  const { target, app } = mountLive(session);
  try {
    await vi.waitFor(() => expect(named(target, 'Style')?.disabled).toBe(false));
    named(target, 'Style')!.click();
    await vi.waitFor(() => expect(api.regenerateSummary).toHaveBeenCalled());
    await vi.waitFor(() => expect(named(target, 'Style')?.disabled).toBe(false));
    // The job is only queued: status is still 'done' and the note is editable.
    const box = noteBox(target)!;
    box.value = 'my manual edit';
    box.dispatchEvent(new Event('input', { bubbles: true }));
    box.dispatchEvent(new Event('blur'));
    await vi.waitFor(() => expect(api.updateSession).toHaveBeenCalledWith(session.id, { summary: 'my manual edit' }));
    await vi.waitFor(() => expect(noteBox(target)!.value).toBe('my manual edit'));
    flushSync();
    expect(target.textContent).not.toContain('Note rewritten.');
  } finally {
    unmount(app);
  }
});

it('uses the panel copy action for menu requests', async () => {
  const writeText = vi.fn().mockResolvedValue(undefined);
  Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText } });
  const target = document.createElement('div');
  const app = mount(SummaryPanel, { target, props: { session, management: true, prompts } });
  await app.copy();
  expect(writeText).toHaveBeenCalledWith('saved summary');
  unmount(app);
});

it('disables Copy when both summary and transcript are empty', () => {
  const target = document.createElement('div');
  const app = mount(SummaryPanel, { target, props: {
    session: { ...session, summary: '', transcript: '' }, management: true, prompts,
  } });
  expect([...target.querySelectorAll('button')].find((b) => b.textContent === 'Copy Note')?.disabled).toBe(true);
  unmount(app);
});

it('does not copy a transcript as a note when the saved note is empty', async () => {
  const writeText = vi.fn().mockResolvedValue(undefined);
  Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText } });
  const target = document.createElement('div');
  const app = mount(SummaryPanel, { target, props: {
    session: { ...session, summary: '' }, management: true, prompts,
  } });
  expect([...target.querySelectorAll('button')].find((b) => b.textContent === 'Copy Note')?.disabled).toBe(true);
  expect(writeText).not.toHaveBeenCalled();
  unmount(app);
});

it('keeps an existing summary visible, offers Try Again and disables rewrites when summaries fail to load', async () => {
  api.getSummaryAvailability.mockResolvedValueOnce('loadFailed');
  api.retrySummaryModel.mockClear().mockResolvedValue(undefined);
  const target = document.createElement('div');
  const app = mount(SummaryPanel, { target, props: { session, management: true, prompts } });
  await vi.waitFor(() => expect(target.textContent).toContain("Notes couldn't load."));
  expect(noteBox(target)?.value).toBe('saved summary');
  expect(styleSelect(target).disabled).toBe(true);
  named(target, 'Try Again')!.click();
  expect(api.retrySummaryModel).toHaveBeenCalledOnce();
  unmount(app);
});

it('offers Copy Transcript as the primary action when notes are unsupported', async () => {
  api.getSummaryAvailability.mockResolvedValueOnce('unsupported');
  const target = document.createElement('div');
  const app = mount(SummaryPanel, { target, props: {
    session: { ...session, status: 'awaitingModel', summary: '' }, management: true, prompts,
  } });
  await vi.waitFor(() => expect(target.textContent).toContain("Notes can't be written on this Mac. Your transcript is ready, and you can copy it."));
  expect(target.textContent).toContain('Open the Transcript tab to read it, or use Copy Transcript.');
  expect(target.querySelector('progress')).toBeNull();
  expect(named(target, 'Try Again')).toBeUndefined();
  expect(named(target, 'Copy Note')).toBeUndefined();
  expect(named(target, 'Copy Transcript')?.classList.contains('primary')).toBe(true);
  expect(styleSelect(target).disabled).toBe(true);
  unmount(app);
});

it.each([
  ['summarizing', 'loadFailed', 'Stop', "Notes couldn't load."],
  ['awaitingModel', 'unsupported', 'Cancel', "Notes can't be written on this Mac."],
] as const)('replaces the %s progress card when availability changes to %s', async (status, unavailable, action, message) => {
  let setAvailability!: (state: string) => void;
  api.subscribeSummaryAvailability.mockImplementationOnce(async (callback) => {
    setAvailability = callback;
    callback('ready');
    return () => {};
  });
  const target = document.createElement('div');
  const app = mount(SummaryPanel, { target, props: { session: { ...session, status, summary: '' } } });
  flushSync();
  expect(target.querySelector('progress')).not.toBeNull();
  expect(named(target, action)).toBeDefined();
  setAvailability(unavailable);
  flushSync();
  expect(target.textContent).toContain(message);
  expect(target.querySelector('progress')).toBeNull();
  expect(named(target, action)).toBeUndefined();
  setAvailability('ready');
  flushSync();
  api.cancelJob.mockClear().mockResolvedValue(undefined);
  api.getSession.mockResolvedValueOnce(null);
  named(target, action)!.click();
  expect(api.cancelJob).toHaveBeenCalledExactlyOnceWith(session.id);
  await unmount(app);
});

it('formats sample note headings while preserving the exact editor value', () => {
  const summary = 'Data:\nExample.\n\nAssessment\nSupporting detail.\n\n## Plan\nAnother example.';
  const target = document.createElement('div');
  const app = mount(SummaryPanel, { target, props: { session: { ...session, summary, isSample: true } } });
  flushSync();
  expect(target.querySelector('[role="note"]')?.textContent).toContain('This is an example.');
  expect([...target.querySelectorAll('.note-text strong')].map((head) => head.textContent)).toEqual(['Data:', 'Assessment', 'Plan']);
  expect(noteBox(target)?.value).toBe(summary);
  unmount(app);
});

it('shows and retries an availability error in the normal record view', async () => {
  api.subscribeSummaryAvailability.mockImplementationOnce(async (_callback, onError) => {
    onError(new Error('IPC failed'));
    return () => {};
  });
  const target = document.createElement('div');
  const app = mount(SummaryPanel, { target, props: { session, management: false } });
  await vi.waitFor(() => expect(target.textContent).toContain("Couldn't check summary availability."));
  expect(target.textContent).not.toContain('Waiting for the summary model download');
  [...target.querySelectorAll('button')].find((button) => button.textContent === 'Check again')!.click();
  await vi.waitFor(() => expect(target.textContent).not.toContain("Couldn't check summary availability."));
  unmount(app);
});

it('copies nothing when saving an unsaved edit fails (R13)', async () => {
  const writeText = vi.fn().mockResolvedValue(undefined);
  Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText } });
  api.markNoteCopied.mockClear();
  api.updateSession.mockReset().mockRejectedValue('disk full');
  const target = document.createElement('div');
  const app = mount(SummaryPanel, { target, props: { session, management: true, prompts } });
  flushSync();
  const box = noteBox(target)!;
  box.value = 'unsaved edit';
  box.dispatchEvent(new Event('input', { bubbles: true }));
  flushSync();
  await app.copy();
  expect(writeText).not.toHaveBeenCalled();
  expect(api.markNoteCopied).not.toHaveBeenCalled();
  expect(target.textContent).toContain('disk full');
  unmount(app);
});

it('runs Undo only after an in-flight save of the draft finishes (R12)', async () => {
  let finishSave!: () => void;
  const rewritten = { ...session, previousSummary: 'older note' };
  api.updateSession.mockReset().mockImplementation((_id: string, patch: { summary: string }) =>
    new Promise((resolve) => { finishSave = () => resolve({ ...rewritten, summary: patch.summary }); }));
  api.undoSummary.mockReset().mockResolvedValue({ ...session, summary: 'older note', canRedo: true });
  const target = document.createElement('div');
  const app = mount(SummaryPanel, { target, props: { session: rewritten, management: true, prompts } });
  const box = noteBox(target)!;
  box.value = 'typed';
  box.dispatchEvent(new Event('input', { bubbles: true }));
  box.dispatchEvent(new Event('blur'));
  const undone = app.undo();
  await new Promise((resolve) => setTimeout(resolve, 0));
  expect(api.undoSummary).not.toHaveBeenCalled();
  finishSave();
  expect(await undone).toBe(true);
  expect(api.updateSession).toHaveBeenCalledTimes(1);
  expect(api.updateSession.mock.invocationCallOrder[0]).toBeLessThan(api.undoSummary.mock.invocationCallOrder[0]);
  unmount(app);
});
