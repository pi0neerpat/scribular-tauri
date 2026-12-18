// @vitest-environment jsdom
// Parity spec 03 AS10: the discard dialog guards a dirty editor.
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { flushSync, mount, unmount } from 'svelte';
import { COACH_CONTEXT, type CoachContext } from '../coach-context';
import type { CoachAvailability } from '../types/CoachAvailability';
import type { PromptList } from '../types/PromptList';
import type { StyleSpec } from '../types/StyleSpec';
import { fromStore, writable } from 'svelte/store';

const prompt = (id: string, name: string, isDefault = false) =>
  ({ id, name, description: '', text: `${name} text`, isDefault, showInStyleMenu: true, styleSpec: null as StyleSpec | null });
const list: PromptList = {
  prompts: [prompt('a', 'Alpha'), prompt('b', 'Beta')], activeId: 'a', createdId: null, noteStyleIntroCompleted: true,
};

const getPromptList = vi.fn();
const updatePrompt = vi.fn();
const dismissNoteStyleIntro = vi.fn();
const deletePrompt = vi.fn();
const retrySummaryModel = vi.fn();
const setPromptVisibility = vi.fn();
const ready: CoachAvailability = { reason: null, retry: null, message: null, sessionMessage: null };
const availability = writable(ready);
const openCoach = vi.fn();
const availabilityState = fromStore(availability);
const coach: CoachContext = {
  availability: () => availabilityState.current,
  open: openCoach,
  styles: () => null,
  updateStyles: vi.fn(),
  firstNoteTip: () => false, tipSaving: () => false, tipSaveFailed: () => false,
  dismissTip: vi.fn(),
};

vi.mock('../api', () => ({
  getPromptList, updatePrompt, dismissNoteStyleIntro, deletePrompt, duplicatePrompt: vi.fn(),
  setPromptVisibility,
  openSettings: vi.fn(), openExternalLink: vi.fn(), retrySummaryModel,
}));
const { default: NoteStyles } = await import('./NoteStyles.svelte');
const { accessState } = await import('../license');

let target: HTMLElement;
let app: ReturnType<typeof NoteStyles>;

const button = (label: string) =>
  [...target.querySelectorAll('button')].find((b) => b.textContent?.trim() === label || ['Edit', 'View'].some((action) => b.getAttribute('aria-label') === `${action} ${label}`))!;
const input = () => target.querySelector<HTMLInputElement>('li [data-style-name]')!;
const dialog = () => target.querySelector('[role="dialog"]');

beforeEach(async () => {
  accessState.set(null);
  availability.set(ready);
  getPromptList.mockResolvedValue(list);
  target = document.createElement('div');
  document.body.append(target);
  app = mount(NoteStyles, { target, context: new Map([[COACH_CONTEXT, coach]]) });
  await vi.waitFor(() => expect(button('Alpha')).toBeTruthy());
  button('Alpha').click();
  flushSync();
});

afterEach(() => { unmount(app); target.remove(); vi.clearAllMocks(); });

it('focuses the single Note Styles page heading on request', () => {
  const headings = target.querySelectorAll('h1');
  expect(headings).toHaveLength(1);
  expect(headings[0].textContent).toBe('Note Styles');
  expect(headings[0].closest('header[role="toolbar"]')).not.toBeNull();
  app.focusHeading();
  expect(document.activeElement).toBe(headings[0]);
});

it('keeps saved styles readable and deletable while disabling style changes after licence lapse', async () => {
  accessState.set({ kind: 'licenseLapsed' });
  flushSync();
  expect(target.textContent).toContain('Connect to the internet to re-verify it.');
  expect(target.textContent).toContain('You can still view your sessions and notes.');
  expect(button('New Blank Style')).toBeUndefined();
  expect(target.querySelector<HTMLInputElement>('[role=switch]')?.disabled).toBe(true);
  expect(button('Make default')).toBeUndefined();
  expect(input().readOnly).toBe(true);
  expect(button('Delete').disabled).toBe(false);
});

it('shares coach availability and only offers retry for recoverable failures', () => {
  availability.set({ reason: 'unsupported', retry: null, message: "Summaries aren't available on this Mac.", sessionMessage: null });
  flushSync();
  expect(button('+ New Note Style').getAttribute('aria-disabled')).toBe('true');
  expect(target.textContent).toContain("Summaries aren’t available on this Mac.");
  expect(button('+ New Note Style').parentElement?.title).toBe("Summaries aren't available on this Mac.");
  expect(button('Try Again')).toBeUndefined();
  availability.set({ reason: 'loadFailed', retry: 'tryAgain', message: "Summaries couldn't load.", sessionMessage: null });
  flushSync();
  expect(button('Try Again')).toBeDefined();
  expect(button('Alpha')).toBeDefined();
  availability.set(ready);
  flushSync();
  button('+ New Note Style').click();
  expect(openCoach).toHaveBeenCalled();
});

it('offers both Coach entries and persists Hide only after the setting saves', async () => {
  unmount(app);
  const builtIns = { ...list, prompts: [prompt('a', 'Alpha', true)], noteStyleIntroCompleted: false };
  getPromptList.mockResolvedValue(builtIns);
  const context = new Map([[COACH_CONTEXT, coach]]);
  app = mount(NoteStyles, { target, context });
  const invitation = () => target.querySelector('[aria-label="Note style invitation"]');
  await vi.waitFor(() => expect(invitation()).not.toBeNull());
  expect(invitation()?.querySelector('h3')?.textContent).toBe('Make notes that look like yours');
  expect(invitation()?.querySelector('p')?.textContent).toBe(
    'Paste a note you already like. Scribular learns its sections, length and voice, then shows you a practice note before anything changes. Everything stays on this Mac.',
  );
  const headerAction = target.querySelector<HTMLButtonElement>('header .coach-entry')!;
  const cardAction = invitation()!.querySelector<HTMLButtonElement>('.coach-entry')!;
  const hide = button('Hide');
  expect([...invitation()!.querySelectorAll('button')].map((action) => action.textContent?.trim()))
    .toEqual(['+ New Note Style', 'Hide']);
  for (const [reason, message] of [
    ['recording', 'Finish recording first.'],
    ['busy', 'Wait for your queued notes.'],
    ['accessDenied', 'Enter a license to use the coach.'],
  ] as const) {
    availability.set({ ...ready, reason, message });
    flushSync();
    for (const action of [headerAction, cardAction]) {
      expect(action.getAttribute('aria-disabled')).toBe('true');
      const description = action.getAttribute('aria-describedby');
      expect(target.querySelector(`[id="${description}"]`)?.textContent).toBe(message);
      action.click();
    }
    expect(openCoach).not.toHaveBeenCalled();
  }

  availability.set(ready);
  flushSync();
  headerAction.click();
  cardAction.click();
  expect(openCoach.mock.calls).toEqual([[{}, headerAction], [{}, cardAction]]);
  expect(invitation()).not.toBeNull();

  dismissNoteStyleIntro.mockRejectedValueOnce(new Error('Could not hide invitation'));
  hide.click();
  await vi.waitFor(() => expect(target.textContent).toContain('Could not hide invitation'));
  expect(invitation()).not.toBeNull();

  dismissNoteStyleIntro.mockResolvedValueOnce(undefined);
  hide.click();
  await vi.waitFor(() => expect(invitation()).toBeNull());
  expect(document.activeElement).toBe(headerAction);

  unmount(app);
  getPromptList.mockResolvedValue({ ...builtIns, noteStyleIntroCompleted: true });
  app = mount(NoteStyles, { target, context });
  await vi.waitFor(() => expect(button('+ New Note Style')).toBeDefined());
  expect(invitation()).toBeNull();
});

it('updates the switch only after visibility is saved', async () => {
  const control = target.querySelector<HTMLInputElement>('[aria-label="Show Beta in style menu"]')!;
  setPromptVisibility.mockRejectedValueOnce(new Error('Could not save visibility'));
  control.click();
  await vi.waitFor(() => expect(target.textContent).toContain('Could not save visibility'));
  expect(control.checked).toBe(true);

  setPromptVisibility.mockResolvedValueOnce({
    ...list, prompts: [list.prompts[0], { ...list.prompts[1], showInStyleMenu: false }],
  });
  control.click();
  await vi.waitFor(() => expect(control.checked).toBe(false));
  expect(setPromptVisibility).toHaveBeenLastCalledWith('b', false);
});

it('clears a coach retry error on the next attempt and when availability changes', async () => {
  const loadFailed: CoachAvailability = { reason: 'loadFailed', retry: 'tryAgain', message: "Summaries couldn't load.", sessionMessage: null };
  const error = 'Couldn’t try again.';
  retrySummaryModel.mockRejectedValueOnce(new Error('failed'));
  availability.set(loadFailed);
  flushSync();
  button('Try Again').click();
  await vi.waitFor(() => expect(target.textContent).toContain(error));

  let reject!: (error: Error) => void;
  retrySummaryModel.mockReturnValueOnce(new Promise<void>((_, fail) => { reject = fail; }));
  button('Try Again').click();
  flushSync();
  expect(target.textContent).not.toContain(error);
  reject(new Error('failed again'));
  await vi.waitFor(() => expect(target.textContent).toContain(error));

  availability.set(ready);
  flushSync();
  availability.set(loadFailed);
  flushSync();
  expect(button('Try Again')).toBeDefined();
  expect(target.textContent).not.toContain(error);
});

function typeName(value: string) {
  input().value = value;
  input().dispatchEvent(new Event('input'));
  flushSync();
}

it('opens another style without a dialog when nothing changed', () => {
  button('Beta').click();
  flushSync();
  expect(dialog()).toBeNull();
  expect(input().value).toBe('Beta');
});

it('keeps a single visibility control for each saved style', () => {
  expect(target.querySelectorAll('[role=switch]')).toHaveLength(2);
  expect(target.querySelectorAll('[role=switch][aria-label="Show in style menu"]')).toHaveLength(0);
});

it('cancel keeps the draft open', () => {
  typeName('Alpha 2');
  expect(target.textContent).toContain('Unsaved changes');
  button('Beta').click();
  flushSync();
  expect(dialog()?.textContent).toContain('Discard changes?');
  button('Cancel').click();
  flushSync();
  expect(dialog()).toBeNull();
  expect(input().value).toBe('Alpha 2');
});

it('discard drops the edits and opens the other style', () => {
  typeName('Alpha 2');
  button('Beta').click();
  flushSync();
  button('Discard').click();
  flushSync();
  expect(input().value).toBe('Beta');
  expect(updatePrompt).not.toHaveBeenCalled();
});

it('save keeps the edits, then opens the other style', async () => {
  updatePrompt.mockResolvedValue({ ...list, prompts: [{ ...list.prompts[0], name: 'Alpha 2' }, list.prompts[1]] });
  typeName('Alpha 2');
  button('Beta').click();
  flushSync();
  dialog()!.querySelector<HTMLButtonElement>('button')!.click();
  await vi.waitFor(() => expect(input().value).toBe('Beta'));
  expect(updatePrompt).toHaveBeenCalledWith('a', 'Alpha 2', 'Alpha text', true, false);
  expect(target.textContent).toContain('Alpha 2');
});

it('asks before deleting a dirty style', () => {
  typeName('Alpha 2');
  button('Delete').click();
  flushSync();
  expect(dialog()?.textContent).toContain('Discard changes?');
  expect(deletePrompt).not.toHaveBeenCalled();
});

it('focuses the discard dialog and lets Escape cancel it', async () => {
  typeName('Alpha 2');
  button('Beta').click();
  flushSync();
  await vi.waitFor(() => expect(dialog()?.contains(document.activeElement)).toBe(true));
  dialog()!.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
  flushSync();
  expect(dialog()).toBeNull();
  expect(input().value).toBe('Alpha 2');
});

it('focuses Cancel in the delete dialog', async () => {
  const opener = button('Alpha');
  button('Delete').click();
  flushSync();
  await vi.waitFor(() => expect(dialog()?.contains(document.activeElement)).toBe(true));
  expect(document.activeElement?.textContent).toBe('Cancel');
  button('Cancel').click();
  expect(opener.isConnected).toBe(true);
  await vi.waitFor(() => expect(document.activeElement).toBe(opener), { timeout: 3000 });
});

it('moves focus to a remaining style action after deleting the style that opened the dialog', async () => {
  deletePrompt.mockResolvedValue({ ...list, prompts: [list.prompts[1]], activeId: 'b' });
  button('Delete').click();
  flushSync();
  button('Delete').click();
  await vi.waitFor(() => expect(button('+ New Note Style')).toBe(document.activeElement));
});

it('traps focus in the discard dialog and restores its opener on close', async () => {
  typeName('Alpha 2');
  const opener = button('Beta');
  opener.click();
  flushSync();
  await vi.waitFor(() => expect(dialog()?.contains(document.activeElement)).toBe(true));

  const buttons = dialog()!.querySelectorAll<HTMLButtonElement>('button');
  buttons[2].focus();
  const tabAllowed = buttons[2].dispatchEvent(new KeyboardEvent('keydown', {
    key: 'Tab', bubbles: true, cancelable: true,
  }));
  expect(tabAllowed).toBe(false);
  expect(document.activeElement).toBe(buttons[0]);

  buttons[0].focus();
  buttons[0].dispatchEvent(new KeyboardEvent('keydown', {
    key: 'Tab', shiftKey: true, bubbles: true, cancelable: true,
  }));
  expect(document.activeElement).toBe(buttons[2]);

  dialog()!.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
  flushSync();
  await vi.waitFor(() => expect(document.activeElement).toBe(opener));
});

it('restores focus before leaving Settings unmounts the editor', async () => {
  typeName('Alpha 2');
  const opener = document.createElement('button');
  document.body.append(opener);
  (app as unknown as { requestLeave: (action: () => void, opener: HTMLElement) => void })
    .requestLeave(() => {
      unmount(app);
      app = mount(NoteStyles, { target, context: new Map([[COACH_CONTEXT, coach]]) });
    }, opener);
  flushSync();
  button('Discard').click();
  await vi.waitFor(() => expect(document.activeElement).toBe(opener));
  opener.remove();
});

it('asks before closing the window with a dirty style', () => {
  const hideWindow = vi.fn();
  typeName('Alpha 2');
  app.requestLeave(hideWindow);
  flushSync();
  expect(dialog()?.textContent).toContain('Discard changes?');
  button('Cancel').click();
  flushSync();
  expect(hideWindow).not.toHaveBeenCalled();
  app.requestLeave(hideWindow);
  flushSync();
  button('Discard').click();
  expect(hideWindow).toHaveBeenCalledOnce();
  flushSync();
  expect(input().value).toBe('Alpha');
});

it('saves a dirty style before closing the window', async () => {
  const hideWindow = vi.fn();
  updatePrompt.mockResolvedValue(list);
  typeName('Alpha 2');
  app.requestLeave(hideWindow);
  flushSync();
  dialog()!.querySelector<HTMLButtonElement>('button')!.click();
  await vi.waitFor(() => expect(hideWindow).toHaveBeenCalledOnce());
  expect(updatePrompt).toHaveBeenCalledWith('a', 'Alpha 2', 'Alpha text', true, false);
});

it('keeps the window open when saving before close fails', async () => {
  const hideWindow = vi.fn();
  updatePrompt.mockRejectedValue(new Error('save failed'));
  typeName('Alpha 2');
  app.requestLeave(hideWindow);
  flushSync();
  dialog()!.querySelector<HTMLButtonElement>('button')!.click();
  await vi.waitFor(() => expect(target.textContent).toContain('save failed'));
  expect(dialog()).not.toBeNull();
  expect(input().value).toBe('Alpha 2');
  expect(hideWindow).not.toHaveBeenCalled();
});

it('keeps pending navigation while a save is already in progress', async () => {
  let finish!: (value: typeof list) => void;
  updatePrompt.mockReturnValue(new Promise((resolve) => { finish = resolve; }));
  typeName('Alpha 2');
  button('Save').click();
  await vi.waitFor(() => expect(updatePrompt).toHaveBeenCalledOnce());
  button('Beta').click();
  flushSync();
  expect(dialog()).not.toBeNull();
  await vi.waitFor(() => expect(dialog()?.contains(document.activeElement)).toBe(true));
  dialog()!.querySelector<HTMLButtonElement>('button')!.click();
  finish({ ...list, prompts: [{ ...list.prompts[0], name: 'Alpha 2' }, list.prompts[1]] });
  await vi.waitFor(() => expect(input().value).toBe('Beta'));
  expect(updatePrompt).toHaveBeenCalledOnce();
});

it('guards leaving Settings while a style is dirty', () => {
  typeName('Alpha 2');
  const leave = vi.fn();
  (app as unknown as { requestLeave: (action: () => void) => void }).requestLeave(leave);
  flushSync();
  expect(dialog()?.textContent).toContain('Discard changes?');
  expect(leave).not.toHaveBeenCalled();
  button('Cancel').click();
  flushSync();
  expect(leave).not.toHaveBeenCalled();

  (app as unknown as { requestLeave: (action: () => void) => void }).requestLeave(leave);
  flushSync();
  button('Discard').click();
  expect(leave).toHaveBeenCalledOnce();
});

it('keeps coach origin for a name change and confirms before detaching changed text', async () => {
  unmount(app);
  const styleSpec: StyleSpec = {
    sections: [{ heading: 'Assessment', required: true, guidance: 'Use relevant details.' }],
    sentenceMin: 1, sentenceMax: 2, quoteMax: 0, quoteRequired: false,
    pronouns: 'neutral', voice: 'thirdPerson', emphasis: [], compilerVersion: 1,
  };
  const made = { ...list.prompts[0], styleSpec };
  const withCoach = { ...list, prompts: [made, list.prompts[1]] };
  getPromptList.mockResolvedValue(withCoach);
  updatePrompt.mockResolvedValueOnce({ ...withCoach, prompts: [{ ...made, name: 'Renamed' }, list.prompts[1]] });
  app = mount(NoteStyles, { target, context: new Map([[COACH_CONTEXT, coach]]) });
  await vi.waitFor(() => expect(button('Adjust with the Coach…')).toBeDefined());
  button('Alpha').click();
  flushSync();
  typeName('Renamed');
  button('Save').click();
  await vi.waitFor(() => expect(updatePrompt).toHaveBeenCalledWith('a', 'Renamed', 'Alpha text', true, false));
  await vi.waitFor(() => expect(button('Adjust with the Coach…')).toBeDefined());

  const text = target.querySelector('textarea')!;
  text.value = 'Hand edited';
  text.dispatchEvent(new Event('input'));
  flushSync();
  button('Save').click();
  flushSync();
  expect(dialog()?.textContent).toContain('Edit “Renamed” by hand?');
  button('Cancel').click();
  await vi.waitFor(() => expect(button('Save').disabled).toBe(false));
  expect(updatePrompt).toHaveBeenCalledTimes(1);

  updatePrompt.mockResolvedValueOnce({ ...list, prompts: [{ ...made, name: 'Renamed', text: 'Hand edited', styleSpec: null }, list.prompts[1]] });
  button('Save').click();
  flushSync();
  button('Edit by Hand').click();
  await vi.waitFor(() => expect(updatePrompt).toHaveBeenLastCalledWith('a', 'Renamed', 'Hand edited', true, true));
  await vi.waitFor(() => expect(button('Adjust with the Coach…')).toBeUndefined());
});
