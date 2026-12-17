// @vitest-environment jsdom
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { flushSync, mount, unmount } from 'svelte';
import narrative from '../../../src-tauri/src/coach/samples/narrative-three-part.md?raw';
import dap from '../../../src-tauri/src/coach/samples/dap-concise.md?raw';
import soap from '../../../src-tauri/src/coach/samples/soap-structured.md?raw';
import cbt from '../../../src-tauri/src/coach/samples/cbt-brief.md?raw';
import type { CoachTarget } from '../coach-context';
import type { CoachDraft } from '../types/CoachDraft';
import type { CoachQuestion } from '../types/CoachQuestion';
import type { CoachResult } from '../types/CoachResult';
import type { PracticeNote } from '../types/PracticeNote';
import type { PromptList } from '../types/PromptList';

const rpc = vi.hoisted(() => ({
  listSessions: vi.fn(), getSession: vi.fn(),
  startCoachDictation: vi.fn(), stopCoachDictation: vi.fn(), cancelCoachDictation: vi.fn(),
  coachOpen: vi.fn(), coachSamples: vi.fn(), coachBuild: vi.fn(), coachAnswer: vi.fn(),
  coachPractice: vi.fn(), coachInterpret: vi.fn(), coachChoose: vi.fn(), coachSave: vi.fn(),
  coachCancel: vi.fn(), onCoachProgress: vi.fn(), onCoachResult: vi.fn(),
}));
vi.mock('../api', () => rpc);
const { default: NoteStyleCoach } = await import('./NoteStyleCoach.svelte');

const exampleFixtures = [
  { name: 'Narrative', text: narrative },
  { name: 'DAP', text: dap },
  { name: 'SOAP', text: soap },
  { name: 'Brief CBT', text: cbt },
];

const original: CoachDraft = {
  id: 'draft', name: 'My note style', isAdjustment: false, acceptedChange: false,
  spec: null, question: null, note: null, proposal: null,
};
const spec: NonNullable<CoachDraft['spec']> = {
  compilerVersion: 1, sentenceMin: 1, sentenceMax: 3, quoteMax: 0, quoteRequired: false,
  voice: 'thirdPerson', pronouns: 'neutral', emphasis: [],
  sections: [{ heading: 'Assessment', required: true, guidance: 'Use relevant details.' }],
};
const question: CoachQuestion = {
  text: 'Should quotes appear?', options: ['No quotes', 'Include one when available'], allowSkip: true,
};
const before: PracticeNote = { text: 'Assessment:\nThe client found a routine.', passed: 8, total: 9, failed: ['length'] };
const after: PracticeNote = { text: 'Assessment:\nThe client took a break.', passed: 9, total: 9, failed: [] };
const active = { ...original, spec, note: before };
const proposed = { ...active, proposal: { id: 'revision', change: 'Use fewer sentences.', note: after } };

let target: HTMLElement;
let app: ReturnType<typeof NoteStyleCoach>;
let resultHandler: (result: CoachResult) => void;
let onSaved: (styles: PromptList) => void;

function button(name: string) {
  return [...target.querySelectorAll('button')].find((b) => (b.getAttribute('aria-label') ?? b.textContent?.trim()) === name)!;
}

function textInput(input: HTMLInputElement | HTMLTextAreaElement, value: string) {
  input.value = value;
  input.dispatchEvent(new Event('input'));
  flushSync();
}

async function start(coachTarget: CoachTarget = {}, onClose = vi.fn()) {
  onSaved = vi.fn();
  app = mount(NoteStyleCoach, { target, props: {
    target: coachTarget, onClose, onDraft: () => true, onSaved,
    availability: { reason: null, message: null, sessionMessage: null, retry: null },
  } });
  if (!coachTarget.styleId) await vi.waitFor(() => expect(target.querySelector<HTMLTextAreaElement>('textarea')?.disabled).toBe(false));
  else await vi.waitFor(() => expect(rpc.coachPractice).toHaveBeenCalledWith('draft'));
}

function emitNote(draft: CoachDraft, error: string | null = null) {
  resultHandler({ jobId: draft.proposal?.id ?? 'practice', draft, error });
  flushSync();
}

beforeEach(() => {
  vi.resetAllMocks();
  target = document.createElement('div');
  document.body.append(target);
  if (!HTMLDialogElement.prototype.showModal) {
    HTMLDialogElement.prototype.showModal = function () { this.open = true; };
  }
  HTMLDialogElement.prototype.close ??= function () { this.open = false; };
  rpc.coachOpen.mockResolvedValue(original);
  rpc.onCoachProgress.mockResolvedValue(() => {});
  rpc.onCoachResult.mockImplementation(async (handler) => { resultHandler = handler; return () => {}; });
  rpc.coachPractice.mockResolvedValue('practice');
  rpc.coachCancel.mockResolvedValue(undefined);
});

afterEach(() => {
  vi.useRealTimers();
  unmount(app);
  target.remove();
});

it('opens files and selects fictional examples from keyboard-focusable controls', async () => {
  rpc.coachSamples.mockResolvedValue(exampleFixtures);
  await start();
  const file = vi.spyOn(target.querySelector<HTMLInputElement>('input[type=file]')!, 'click');
  const openFile = button('Open File…');
  openFile.focus();
  expect(document.activeElement).toBe(openFile);
  openFile.click();
  expect(file).toHaveBeenCalledOnce();

  const picker = button('Use an Example Note');
  for (const [index, example] of exampleFixtures.entries()) {
    picker.focus();
    expect(document.activeElement).toBe(picker);
    picker.click();
    await vi.waitFor(() => expect(target.querySelector('[aria-label="Fictional sample notes"]')).not.toBeNull());
    const items = target.querySelectorAll<HTMLButtonElement>('[role=menuitem]');
    expect(items).toHaveLength(4);
    expect(document.activeElement).toBe(items[0]);
    for (let i = 0; i < index; i++) {
      document.activeElement?.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true }));
    }
    expect(document.activeElement).toBe(items[index]);
    items[index].click();
    flushSync();
    expect(target.querySelector('textarea')?.value).toBe(example.text);
  }
});

it('prefills an accepted example and closes cleanly when it is unchanged', async () => {
  const onClose = vi.fn();
  await start({ exampleText: narrative }, onClose);
  expect(target.querySelector('textarea')?.value).toBe(narrative);
  button('Cancel').click();
  flushSync();
  expect(onClose).toHaveBeenCalledOnce();
  expect(target.querySelector('[role=alertdialog]')).toBeNull();
});

it('builds a style from the full note of a completed past session', async () => {
  const completed = { id: 'saved', title: 'Follow-up', status: 'done', snippet: 'Note excerpt', createdAt: Date.now() };
  rpc.listSessions.mockResolvedValue([
    completed,
    { ...completed, id: 'unfinished', status: 'recording' },
    { ...completed, id: 'empty', snippet: 'No summary available' },
  ]);
  rpc.getSession.mockResolvedValue({ summary: narrative });
  rpc.coachBuild.mockResolvedValue(active);
  await start();
  expect(rpc.listSessions).not.toHaveBeenCalled();
  button('Use a Past Session').click();
  await vi.waitFor(() => expect(target.querySelector('[role=menuitem]')?.textContent).toBe('Follow-up · Today'));
  expect(target.querySelectorAll('[role=menuitem]')).toHaveLength(1);
  target.querySelector<HTMLButtonElement>('[role=menuitem]')!.click();
  await vi.waitFor(() => expect(target.querySelector('textarea')?.value).toBe(narrative));
  expect(rpc.getSession).toHaveBeenCalledWith('saved');
  expect(document.activeElement).toBe(target.querySelector('textarea'));
  button('Build My Style').click();
  await vi.waitFor(() => expect(rpc.coachBuild).toHaveBeenCalledWith(narrative, 'draft'));
});

it('shows a disabled menu item when there are no past session notes', async () => {
  rpc.listSessions.mockResolvedValue([]);
  await start();
  button('Use a Past Session').click();
  await vi.waitFor(() => expect(target.querySelector('[role=menuitem]')?.textContent).toBe('No past sessions with notes yet'));
  expect(target.querySelector('[role=menuitem]')?.getAttribute('aria-disabled')).toBe('true');
  expect(rpc.getSession).not.toHaveBeenCalled();
});

it('keeps intake open when a past session fails to load while confirming cancellation', async () => {
  rpc.listSessions.mockResolvedValue([{ id: 'saved', title: 'Follow-up', status: 'done', snippet: 'Note excerpt', createdAt: Date.now() }]);
  let fail!: (error: Error) => void;
  rpc.getSession.mockReturnValue(new Promise((_resolve, reject) => { fail = reject; }));
  const onClose = vi.fn();
  await start({}, onClose);
  button('Use a Past Session').click();
  await vi.waitFor(() => expect(target.querySelector('[role=menuitem]')).not.toBeNull());
  target.querySelector<HTMLButtonElement>('[role=menuitem]')!.click();
  flushSync();
  button('Cancel').click();
  flushSync();
  fail(new Error('Session unavailable'));
  await vi.waitFor(() => expect(target.querySelector('[role=alert]')?.textContent).toBe('I couldn’t open that session. Try again.'));
  button('Keep Going').click();
  flushSync();
  expect(onClose).not.toHaveBeenCalled();
  expect(target.querySelector('[role=alertdialog]')).toBeNull();
});

it('validates intake, asks in order, and only shows formatting results in the conversation', async () => {
  const reply = () => target.querySelector<HTMLInputElement>('input[aria-label="Reply to the coach"]')!;
  let finishReading!: (draft: CoachDraft) => void;
  rpc.coachBuild.mockReturnValue(new Promise<CoachDraft>((resolve) => (finishReading = resolve)));
  rpc.coachAnswer.mockResolvedValue({ kind: 'answer', draft: { ...original, spec }, message: 'I’ll allow up to two exact quotes.' });
  await start();
  expect(button('Build My Style').disabled).toBe(true);
  expect(target.textContent).not.toMatch(/\d+ characters/);
  textInput(target.querySelector('textarea')!, 'Too short');
  button('Build My Style').click();
  flushSync();
  expect(target.querySelector('[role=alert]')?.textContent).toContain('at least 100 characters');
  expect(rpc.coachBuild).not.toHaveBeenCalled();
  const example = 'é'.repeat(100);
  textInput(target.querySelector('textarea')!, example);
  expect(target.textContent).not.toContain('Scribular reads how the note is laid out');
  expect(button('Build My Style').disabled).toBe(false);
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
  button('Build My Style').click();
  await vi.waitFor(() => expect(rpc.coachBuild).toHaveBeenCalledWith(example, 'draft'));
  expect(target.querySelectorAll('progress')).toHaveLength(1);
  expect(target.textContent).toContain('Reading your example');
  expect(target.textContent).toContain('after a few questions');
  expect(target.querySelector('fieldset[aria-label="Compare the notes"]:disabled')).not.toBeNull();
  expect(reply().disabled).toBe(true);
  expect(button('Continue').disabled).toBe(true);
  expect(button('Cancel').disabled).toBe(false);
  expect(target.querySelector('textarea')).toBeNull();

  finishReading({ ...original, spec, question });
  await vi.runAllTimersAsync();
  vi.useRealTimers();
  expect(button('No quotes')).toBeDefined();
  expect(target.querySelectorAll('[role="log"] .speaker')).toHaveLength(1);
  expect(button('Skip, use your best guess')).toBeDefined();
  textInput(reply(), '2 quotes');
  button('Send').click();
  await vi.waitFor(() => expect(rpc.coachPractice).toHaveBeenCalledWith('draft'));
  expect(rpc.coachAnswer).toHaveBeenCalledWith('draft', '2 quotes');
  expect(target.textContent).toContain('I’ll allow up to two exact quotes.');
  expect(target.querySelectorAll('progress')).toHaveLength(1);
  expect(target.textContent).toContain('when it’s written');
  emitNote(active);
  expect(target.querySelector('[role=log] [role=status]')?.textContent).toContain('Practice note ready');
  expect(target.querySelector('[role=log]')?.textContent).toContain('8 of 9 formatting checks passed');
  const paper = target.querySelector('[aria-label="Practice note"]')!;
  expect(paper.textContent).not.toContain('Practice session, not a real client');
  expect(paper.textContent).toContain('The client found a routine.');
  expect(paper.textContent).not.toContain('formatting checks');
  expect(button('Continue').disabled).toBe(false);
});

it('lets both step 2 cards inherit the system sheet palette', async () => {
  rpc.coachOpen.mockResolvedValue({ ...original, spec, isAdjustment: true });
  await start({ styleId: 'existing' });
  const sheet = target.querySelector('dialog[data-system-dialog][aria-label="Note Style Coach"]')!;
  const cards = sheet.querySelectorAll<HTMLElement>('[aria-label="Coach conversation"], [aria-label="Practice note"]');
  expect(cards).toHaveLength(2);
  for (const card of cards) {
    expect(card.closest('[style*="color-scheme:"], [style*="--theme-"], [data-system-dialog]')).toBe(sheet);
  }
});

it('keeps the accepted adjustment until Use This and preserves it after a failed rewrite', async () => {
  const adjusted = { ...active, isAdjustment: true };
  const revision = { ...proposed, isAdjustment: true };
  const accepted = { ...adjusted, acceptedChange: true, note: after };
  rpc.coachOpen.mockResolvedValue({ ...adjusted, note: null });
  rpc.coachInterpret.mockResolvedValue({ kind: 'writing', jobId: 'revision' });
  rpc.coachChoose.mockResolvedValueOnce(adjusted).mockResolvedValueOnce(accepted);
  rpc.coachSave.mockRejectedValueOnce('Couldn’t save the style.');
  rpc.coachSave.mockResolvedValue({ prompts: [], activeId: null, createdId: 'existing', noteStyleIntroCompleted: true });
  await start({ styleId: 'existing' });
  expect(target.querySelector('[aria-current=step]')?.textContent).toBe('Check and adjust');
  expect(target.querySelector('li.complete')?.textContent?.trim()).toBe('Your example note');
  expect(target.querySelector('h2')?.textContent?.trim()).toBe('Adjust “My note style”');
  emitNote(adjusted);
  expect(button('Continue').disabled).toBe(true);
  button('Make it shorter').click();
  emitNote(revision);
  expect(button('Continue').disabled).toBe(true);
  const edits = (tag: string) => [...target.querySelectorAll(tag)].map((part) => part.textContent?.trim());
  expect(edits('del')).toEqual(['found', 'routine.']);
  expect(edits('ins')).toEqual(['took', 'break.']);
  expect(target.querySelector('input[aria-label="Reply to the coach"]')).toBeNull();
  expect(target.querySelector('[role=group][aria-label="Choose one:"]')).not.toBeNull();
  const comparison = (name: string) => target.querySelector<HTMLInputElement>(`input[type=radio][value="${name}"]`)!;
  const practiceText = () => [...target.querySelectorAll('.paper .note > div')].map((line) => line.textContent).join('\n');
  expect(target.querySelector('.practice-status')).toBeNull();
  expect(target.textContent).not.toContain('Struck-through text is removed.');
  comparison('Before').click();
  flushSync();
  expect(practiceText()).toBe(before.text);
  comparison('After').click();
  flushSync();
  expect(practiceText()).toBe(after.text);
  comparison('Changes').click();
  flushSync();
  expect(edits('del')).toEqual(['found', 'routine.']);
  button('Keep the Old One').click();
  await vi.waitFor(() => expect(practiceText()).toBe(before.text));
  expect(button('Continue').disabled).toBe(true);
  expect(comparison('Changes').matches(':disabled')).toBe(true);
  expect(target.querySelector('input[aria-label="Reply to the coach"]')).not.toBeNull();
  button('Make it shorter').click();
  emitNote(adjusted, 'I couldn’t write the practice note. Try again.');
  expect(practiceText()).toBe(before.text);
  expect(target.textContent).toContain('I couldn’t write the practice note. Try again.');

  button('Make it shorter').click();
  emitNote(revision);
  button('Use This').click();
  await vi.waitFor(() => expect(button('Continue').disabled).toBe(false));
  expect(practiceText()).toBe(after.text);
  button('Continue').click();
  flushSync();
  expect(target.querySelector<HTMLInputElement>('input[type=checkbox]')?.checked).toBe(true);
  expect(target.textContent).toContain('1 section: Assessment');
  expect(target.textContent).toContain('1–3 sentences in each · About the client in the third person · No quotes');
  const name = target.querySelector<HTMLInputElement>('label.name input')!;
  await vi.waitFor(() => expect(document.activeElement).toBe(name));
  textInput(name, 'Practice DAP');
  button('Save').click();
  await vi.waitFor(() => expect(target.querySelector('[role=alert]')?.textContent).toBe('Couldn’t save the style.'));
  expect(name.value).toBe('Practice DAP');
  expect(onSaved).not.toHaveBeenCalled();
  button('Save').click();
  await vi.waitFor(() => expect(onSaved).toHaveBeenCalled());
  expect(rpc.coachSave).toHaveBeenLastCalledWith('draft', 'Practice DAP', true);
});

it.each(['', ' \n\t '])('closes intake without asking to discard for %j', async (example) => {
  const onClose = vi.fn();
  await start({}, onClose);
  textInput(target.querySelector('textarea')!, example);
  expect(button('Build My Style').disabled).toBe(true);
  button('Cancel').click();
  flushSync();
  expect(onClose).toHaveBeenCalledOnce();
  expect(target.querySelector('[role=alertdialog]')).toBeNull();
});

it('keeps the example when resuming after Cancel', async () => {
  await start();
  const example = target.querySelector('textarea')!;
  textInput(example, 'An example I want to keep editing.');
  button('Cancel').click();
  flushSync();
  expect(target.querySelector('[role=alertdialog]')?.textContent).toContain('Stop making this style?');
  button('Keep Going').click();
  flushSync();
  expect(target.querySelector('[role=alertdialog]')).toBeNull();
  expect(target.querySelector('textarea')).toBe(example);
  expect(example.value).toBe('An example I want to keep editing.');
});


it('follows a vague request with reply chips and an unsupported request with suggestions', async () => {
  rpc.coachOpen.mockResolvedValue({ ...active, isAdjustment: true, note: null });
  rpc.coachInterpret
    .mockResolvedValueOnce({ kind: 'question', question: { text: 'What should change?', options: ['Shorter'], allowSkip: false } })
    .mockResolvedValueOnce({ kind: 'unsupported', suggestions: ['Shorter', 'Add a section'] });
  await start({ styleId: 'existing' });
  emitNote({ ...active, isAdjustment: true });
  const ask = (value: string) => {
    textInput(target.querySelector('input[aria-label="Reply to the coach"]')!, value);
    button('Send').click();
  };
  ask('make it better');
  await vi.waitFor(() => expect(target.textContent).toContain('What should change?'));
  // The terse chip keeps the fuller request as its accessible name.
  expect(button('Make it shorter')?.textContent?.trim()).toBe('Shorter');
  expect(button('Add a section')).toBeUndefined();
  expect(button('Skip, use your best guess')).toBeUndefined();
  ask('sound warmer');
  await vi.waitFor(() => expect(target.textContent).toContain('I can change length, quotes and sections.'));
  expect(button('Add a section')).toBeDefined();
  expect(rpc.coachInterpret.mock.calls).toEqual([['draft', 'make it better'], ['draft', 'sound warmer']]);
  expect(target.querySelector('fieldset[aria-label="Compare the notes"]:disabled')).not.toBeNull();
});

it('counts writing attempts and offers the terse Shorter chip', async () => {
  let progress!: (event: { draftId: string; jobId: string | null; attempt: number }) => void;
  rpc.onCoachProgress.mockImplementation(async (handler) => { progress = handler; return () => {}; });
  rpc.coachOpen.mockResolvedValue({ ...original, spec, isAdjustment: true });
  await start({ styleId: 'existing' });
  const detail = () => target.querySelector('.progress-detail')?.textContent?.trim();
  expect(detail()).toBe('Writing your practice note… This can take a minute or two.');
  progress({ draftId: 'draft', jobId: 'practice', attempt: 1 });
  flushSync();
  expect(detail()).toBe('1 of 3 · Writing your practice note… This can take a minute or two.');
  progress({ draftId: 'draft', jobId: 'practice', attempt: 2 });
  flushSync();
  expect(detail()).toMatch(/^2 of 3 · Writing your practice note…/);

  emitNote({ ...active, isAdjustment: true });
  const shorter = [...target.querySelectorAll('button')].find((b) => b.textContent?.trim() === 'Shorter')!;
  expect(shorter.getAttribute('aria-label')).toBe('Make it shorter');
  expect([...target.querySelectorAll('button')].some((b) => b.textContent?.trim() === 'Make it shorter')).toBe(false);

  // The chip still sends, and shows in the chat as, the fuller request.
  rpc.coachInterpret.mockResolvedValue({ kind: 'writing', jobId: 'revision' });
  shorter.click();
  await vi.waitFor(() => expect(rpc.coachInterpret).toHaveBeenCalledWith('draft', 'Make it shorter'));
  expect(target.textContent).toContain('Make it shorter');
});

it('cancels dictation with Escape and appends subsequent speech within the reply limit', async () => {
  rpc.coachOpen.mockResolvedValue({ ...original, isAdjustment: true });
  rpc.startCoachDictation.mockResolvedValue('dictation');
  rpc.stopCoachDictation.mockResolvedValue('more text than fits');
  rpc.cancelCoachDictation.mockResolvedValue(undefined);
  const onClose = vi.fn();
  await start({ styleId: 'saved' }, onClose);
  emitNote({ ...active, isAdjustment: true });
  const field = target.querySelector<HTMLInputElement>('input[aria-label="Reply to the coach"]')!;
  const typed = 'a'.repeat(494);
  textInput(field, typed);

  button('Dictate message').click();
  await vi.waitFor(() => expect(button('Stop dictating')).toBeDefined());
  const listening = button('Stop dictating');
  listening.focus();
  const escape = new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true });
  listening.dispatchEvent(escape);
  flushSync();
  expect(escape.defaultPrevented).toBe(true);
  expect(rpc.cancelCoachDictation).toHaveBeenCalledOnce();
  expect(onClose).not.toHaveBeenCalled();
  expect(target.querySelector('[aria-label="Stop making this style?"]')).toBeNull();
  expect(field.value).toBe(typed);

  button('Dictate message').click();
  await vi.waitFor(() => expect(button('Stop dictating')).toBeDefined());
  button('Stop dictating').click();
  await vi.waitFor(() => expect(field.value).toBe(typed + ' more'));
  expect(rpc.coachInterpret).not.toHaveBeenCalled();
});
