// @vitest-environment jsdom
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
// @ts-expect-error Vitest runs in Node; the app's tsconfig only exposes browser types.
import { readFileSync } from 'node:fs';
import { mount, tick, unmount } from 'svelte';
import { accessState } from '../license';

const api = vi.hoisted(() => ({
  listSessions: vi.fn(), countSessions: vi.fn(), searchSessions: vi.fn(), getSession: vi.fn(), getPromptList: vi.fn(), listSummaryModels: vi.fn(),
  onSessionProgress: vi.fn(), cancelJob: vi.fn(), clearAllSessions: vi.fn(), deleteSession: vi.fn(), recoverSession: vi.fn(),
  setShellMenuState: vi.fn().mockResolvedValue(undefined),
  onRecordingState: vi.fn(), onSessionLevels: vi.fn(), recordingState: vi.fn(),
  progress: undefined as ((p: unknown) => void) | undefined,
}));
vi.mock('../api', () => ({
  ...api,
  onSessionProgress: (handler: (p: unknown) => void) => { api.progress = handler; return Promise.resolve(() => {}); },
}));
vi.mock('./SummaryPanel.svelte', () => ({ default: () => null }));
const { default: SessionHistory } = await import('./SessionHistory.svelte');
afterEach(() => accessState.set(null));

beforeEach(() => {
  vi.resetAllMocks();
  api.setShellMenuState.mockResolvedValue(undefined);
  api.onRecordingState.mockResolvedValue(() => {});
  api.onSessionLevels.mockResolvedValue(() => {});
  api.recordingState.mockResolvedValue(null);
  api.getPromptList.mockResolvedValue({ prompts: [], activeId: null, createdId: null });
  api.listSummaryModels.mockResolvedValue([]);
});

const row = (id: string, status = 'done') => ({ id, title: id, createdAt: Date.now(), status, durationMs: null, hasAudio: true, snippet: '', interrupted: false, isSample: false, copiedAt: null as number | null });

it('shows the time for recent sessions and a short date for older sessions', async () => {
  const recent = row('Renamed session');
  const earlier = new Date(2020, 10, 4, 13, 30);
  api.listSessions.mockResolvedValue([recent, { ...row('Older session'), createdAt: earlier.getTime(), durationMs: 20_000 }]);
  const target = document.createElement('div');
  const app = mount(SessionHistory, { target });
  await vi.waitFor(() => expect(target.querySelectorAll('time')).toHaveLength(2));
  const [recentTime, earlierDate] = target.querySelectorAll('time');
  expect(recentTime.textContent).toBe(new Intl.DateTimeFormat(undefined, { hour: 'numeric', minute: '2-digit' }).format(recent.createdAt));
  expect(earlierDate.textContent).toBe(new Intl.DateTimeFormat(undefined, { month: 'short', day: 'numeric', year: 'numeric' }).format(earlier));
  expect(earlierDate.parentElement?.textContent).toContain('<1 min');
  unmount(app);
});

it('shows the saved copy marker after reopening and clears it when the list changes', async () => {
  api.listSessions.mockResolvedValue([{ ...row('Copied note'), copiedAt: 123 }]);
  const target = document.createElement('div');
  const first = mount(SessionHistory, { target });
  await vi.waitFor(() => expect(target.querySelector('[aria-label="Copied"]')).not.toBeNull());
  unmount(first);

  const reopened = mount(SessionHistory, { target });
  await vi.waitFor(() => expect(target.querySelector('[aria-label="Copied"]')).not.toBeNull());
  api.listSessions.mockResolvedValue([row('Copied note')]);
  reopened.refreshSessions();
  await vi.waitFor(() => expect(target.querySelector('[aria-label="Copied"]')).toBeNull());
  unmount(reopened);
});

it('refreshes the list when a progress event names an unknown session', async () => {
  api.listSessions.mockResolvedValueOnce([]).mockResolvedValueOnce([row('new', 'failed')]);
  const target = document.createElement('div');
  const app = mount(SessionHistory, { target });
  await vi.waitFor(() => expect(api.listSessions).toHaveBeenCalledTimes(1));
  api.progress?.({ sessionId: 'new', state: 'failed', stepIndex: 1, stepCount: 1, message: 'Done' });
  await vi.waitFor(() => expect(target.textContent).toContain('new'));
  unmount(app);
});

it('preserves sidebar rows, status details and actions across session transitions', async () => {
  const item = { ...row('Current'), title: 'A long title for the current recording and its completed session' };
  const neighbor = row('Neighbor');
  api.listSessions.mockResolvedValue([item, neighbor]);
  api.getSession.mockResolvedValue(item);
  const target = document.createElement('div');
  const app = mount(SessionHistory, { target });
  await vi.waitFor(() => expect(target.querySelectorAll('.session')).toHaveLength(2));
  const [button, next] = target.querySelectorAll('.session');
  app.openSession(item.id);
  await vi.waitFor(() => expect(button.getAttribute('aria-current')).toBe('page'));
  const status = button.querySelector('.row-status');
  expect(status?.querySelector('time')).toBeTruthy();
  const transitions = [
    ['recording', 'Recording started', []],
    ['finalizing', 'Preparing your transcript', ['Stop']],
    ['summarizing', 'Writing your note', ['Stop', 'Delete']],
    ['awaitingModel', 'Waiting for the summary model download…', ['Cancel', 'Delete']],
    ['failed', 'A long error message that cannot fit in a narrow sidebar row', ['Delete']],
    ['done', 'Note saved', ['Delete']],
  ] as const;
  for (const [state, message, actions] of transitions) {
    api.listSessions.mockResolvedValue([{ ...item, status: state }, neighbor]);
    api.progress!({ sessionId: item.id, state, stepIndex: 0, stepCount: 1, message });
    await tick();
    expect([...target.querySelectorAll('.session')]).toEqual([button, next]);
    expect(button.querySelector('.row-status')).toBe(status);
    expect(button.querySelectorAll('.row-copy > *')).toHaveLength(2);
    if (state === 'done') expect(status?.querySelector('time')).toBeTruthy();
    else expect(status?.textContent).toContain(message);
    expect(button.getAttribute('aria-label')).toContain(message);
    if (state === 'awaitingModel' || state === 'summarizing') {
      const ring = status?.querySelector('[role="progressbar"][aria-label="Writing note…"]');
      expect(button.getAttribute('aria-current')).toBe('page');
      expect(ring?.getAttribute('aria-valuenow')).toBe('0');
      api.progress!({ sessionId: item.id, state, stepIndex: 1, stepCount: 2, message });
      await tick();
      expect(ring?.getAttribute('aria-valuenow')).toBe('50');
      expect(ring?.querySelector('circle + circle')?.getAttribute('stroke-dasharray')).toBe('50 100');
    }
    button.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true }));
    await tick();
    expect([...target.querySelectorAll('[role="menuitem"]')].map((action) => action.textContent)).toEqual(actions);
    target.querySelector('[role="menu"]')?.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    await tick();
  }
  unmount(app);
});

it('reports partial deletion from the native command on the recording view even with a lapsed license', async () => {
  accessState.set({ kind: 'licenseLapsed' });
  api.listSessions.mockResolvedValue([row('one'), row('two')]);
  api.clearAllSessions.mockResolvedValueOnce(null).mockResolvedValueOnce({ deleted: 1, skipped: 1 });
  const target = document.createElement('div');
  const props = $state({ view: 'record' as const, recording: true });
  const app = mount(SessionHistory, { target, props });
  await vi.waitFor(() => expect(target.querySelectorAll('.session')).toHaveLength(2));
  await app.confirmDeleteAll();
  expect(api.clearAllSessions).not.toHaveBeenCalled();
  props.recording = false;
  await app.confirmDeleteAll();
  expect(target.textContent).not.toContain('deleted');
  api.listSessions.mockResolvedValue([row('two')]);
  await app.confirmDeleteAll();
  await vi.waitFor(() => expect(target.querySelectorAll('.session')).toHaveLength(1));
  expect(target.querySelector('aside [role="status"]')?.textContent).toContain('1 deleted; 1 skipped');
  unmount(app);
});

it('keeps Delete All available for real sessions even when search hides them and the license lapses', async () => {
  accessState.set({ kind: 'licenseLapsed' });
  api.listSessions.mockResolvedValue([row('one'), row('two')]);
  api.countSessions.mockResolvedValueOnce(2).mockResolvedValueOnce(0);
  api.searchSessions.mockResolvedValue([]);
  let cancelClear!: (value: null) => void;
  api.clearAllSessions
    .mockReturnValueOnce(new Promise<null>((resolve) => { cancelClear = resolve; }))
    .mockResolvedValueOnce({ deleted: 2, skipped: 0 });
  const target = document.createElement('div');
  const props = $state({ recording: false });
  const app = mount(SessionHistory, { target, props });
  const button = target.querySelector<HTMLButtonElement>('.delete-all')!;
  expect(button.disabled).toBe(true);
  await vi.waitFor(() => expect(button.disabled).toBe(false));
  props.recording = true;
  await vi.waitFor(() => expect(button.disabled).toBe(true));
  button.click();
  expect(api.clearAllSessions).not.toHaveBeenCalled();
  props.recording = false;
  const search = target.querySelector<HTMLInputElement>('input[type="search"]')!;
  search.value = 'no match';
  search.dispatchEvent(new Event('input', { bubbles: true }));
  await vi.waitFor(() => expect(target.querySelectorAll('.session')).toHaveLength(0));
  expect(button.disabled).toBe(false);
  button.click();
  await vi.waitFor(() => expect(button.disabled).toBe(true));
  expect(api.clearAllSessions).toHaveBeenCalledTimes(1);
  cancelClear(null);
  await vi.waitFor(() => expect(button.disabled).toBe(false));
  api.listSessions.mockResolvedValue([]);
  button.click();
  await vi.waitFor(() => expect(target.textContent).toContain('2 deleted; 0 skipped'));
  await vi.waitFor(() => expect(button.disabled).toBe(true));
  search.value = '';
  search.dispatchEvent(new Event('input', { bubbles: true }));
  await vi.waitFor(() => expect(api.listSessions).toHaveBeenCalledTimes(2));
  expect(api.countSessions).toHaveBeenCalledTimes(2);
  expect(target.querySelectorAll('.session')).toHaveLength(0);
  unmount(app);
});

it('shows an empty search result even when checking the total session count fails', async () => {
  api.listSessions.mockResolvedValue([row('one')]);
  api.searchSessions.mockResolvedValue([]);
  api.countSessions.mockRejectedValue(new Error('count unavailable'));
  const target = document.createElement('div');
  const app = mount(SessionHistory, { target });
  await vi.waitFor(() => expect(target.querySelectorAll('.session')).toHaveLength(1));
  const search = target.querySelector<HTMLInputElement>('input[type="search"]')!;
  search.value = 'no match';
  search.dispatchEvent(new Event('input', { bubbles: true }));
  await vi.waitFor(() => expect(target.textContent).toContain('count unavailable'));
  expect(target.querySelectorAll('.session')).toHaveLength(0);
  expect(target.querySelector<HTMLButtonElement>('.delete-all')!.disabled).toBe(false);
  expect(api.listSessions).toHaveBeenCalledTimes(1);
  unmount(app);
});

it('keeps selected detail when search hides it or fails and retries through the sidebar alert', async () => {
  const interrupted = { ...row('Interrupted', 'failed'), interrupted: true };
  const queued = row('Queued', 'awaitingModel');
  const complete = row('Complete');
  api.listSessions.mockResolvedValue([interrupted, queued, complete]);
  api.searchSessions.mockResolvedValueOnce([queued]).mockRejectedValueOnce(new Error('offline'));
  api.getSession.mockResolvedValue({ ...complete, summary: 'Saved note' });
  const target = document.createElement('div');
  const app = mount(SessionHistory, { target, props: { onNavigate: (_view: unknown, _opener: unknown, action?: () => void) => action?.() } });
  await vi.waitFor(() => expect(target.textContent).toContain('Complete'));
  expect(target.textContent).toContain('Recover');
  expect(target.textContent).toContain('Writing note…');
  (target.querySelectorAll('.session')[2] as HTMLButtonElement).click();
  await vi.waitFor(() => expect(target.querySelector('[aria-current="page"]')?.textContent).toContain('Complete'));
  const input = target.querySelector('input[type="search"]') as HTMLInputElement;
  input.value = 'queued'; input.dispatchEvent(new Event('input', { bubbles: true }));
  await vi.waitFor(() => expect(target.querySelectorAll('.session')).toHaveLength(1));
  expect(target.textContent).toContain('Queued');
  input.value = 'other'; input.dispatchEvent(new Event('input', { bubbles: true }));
  await vi.waitFor(() => expect(target.textContent).toContain('Could not update sidebar'));
  expect(target.querySelectorAll('.session')).toHaveLength(1);
  api.searchSessions.mockResolvedValueOnce([complete]);
  [...target.querySelectorAll<HTMLButtonElement>('[role="alert"] button')].find((button) => button.textContent === 'Retry')!.click();
  await vi.waitFor(() => expect(target.querySelector('[role="alert"]')).toBeNull());
  expect(api.searchSessions).toHaveBeenLastCalledWith('other');
  input.value = ''; input.dispatchEvent(new Event('input', { bubbles: true }));
  await vi.waitFor(() => expect(target.querySelectorAll('.session')).toHaveLength(3));
  expect(target.querySelector('[aria-current="page"]')?.textContent).toContain('Complete');
  unmount(app);
});

it('searches the current input text on each keystroke and restores the full list when cleared', async () => {
  const a = row('Alpha');
  const b = row('Beta');
  api.listSessions.mockResolvedValue([a, b]);
  api.searchSessions.mockImplementation(async (q: string) => [a, b].filter((r) => r.title.toLowerCase().startsWith(q)));
  const target = document.createElement('div');
  const app = mount(SessionHistory, { target });
  await vi.waitFor(() => expect(target.querySelectorAll('.session')).toHaveLength(2));
  const input = target.querySelector('input[type="search"]') as HTMLInputElement;
  const type = (v: string) => { input.value = v; input.dispatchEvent(new Event('input', { bubbles: true })); };
  type('a');
  await vi.waitFor(() => expect(api.searchSessions).toHaveBeenLastCalledWith('a'));
  await vi.waitFor(() => expect(target.querySelectorAll('.session')).toHaveLength(1));
  type('');
  await vi.waitFor(() => expect(target.querySelectorAll('.session')).toHaveLength(2));
  expect(api.searchSessions).toHaveBeenCalledTimes(1);
  unmount(app);
});

it('keeps Copy Note off on the Record page even with a retained history selection (R10)', async () => {
  api.listSessions.mockResolvedValue([row('History')]);
  api.getSession.mockResolvedValue({ ...row('History'), summary: 'Old note' });
  const target = document.createElement('div');
  const app = mount(SessionHistory, { target, props: {
    view: 'record',
    onNavigate: (_view: unknown, _opener: unknown, action?: () => void) => action?.(),
  } });
  await vi.waitFor(() => expect(target.querySelector('.session')).not.toBeNull());
  (target.querySelector('.session') as HTMLButtonElement).click();
  await vi.waitFor(() => expect(api.getSession).toHaveBeenCalledWith('History'));
  await vi.waitFor(() => expect(api.setShellMenuState).toHaveBeenLastCalledWith(expect.objectContaining({ hasNote: false, selected: false })));
  unmount(app);
});

it('opens an interrupted session on its Recover page (R16)', async () => {
  api.listSessions.mockResolvedValue([{ ...row('Lost', 'failed'), interrupted: true }]);
  api.getSession.mockResolvedValue({ ...row('Lost', 'failed'), error: 'interrupted', summary: '', transcript: '' });
  api.recoverSession.mockResolvedValue(undefined);
  const target = document.createElement('div');
  const app = mount(SessionHistory, { target, props: { view: 'history', onNavigate: (_view: unknown, _opener: unknown, action?: () => void) => action?.() } });
  await vi.waitFor(() => expect(target.querySelector('.session')).not.toBeNull());
  expect(target.querySelector('.session')?.textContent).toContain('Recover');
  expect(target.querySelector('.session .row-status')?.textContent).toContain('failed');
  (target.querySelector('.session') as HTMLButtonElement).click();
  await vi.waitFor(() => expect(target.querySelector('[aria-label="Recover recording"]')).not.toBeNull());
  expect(target.textContent).toContain('This recording stopped unexpectedly.');
  [...target.querySelectorAll('button')].find((b) => b.textContent === 'Recover Recording')!.click();
  await vi.waitFor(() => expect(api.recoverSession).toHaveBeenCalledWith('Lost'));
  unmount(app);
});

it('keeps a failed recovery error visible after the list refreshes (R16)', async () => {
  api.listSessions.mockResolvedValue([{ ...row('Lost', 'failed'), interrupted: true }]);
  api.getSession.mockResolvedValue({ ...row('Lost', 'failed'), error: 'interrupted', summary: '', transcript: '' });
  api.recoverSession.mockRejectedValue('no speech found');
  const target = document.createElement('div');
  const app = mount(SessionHistory, { target, props: { view: 'history', onNavigate: (_view: unknown, _opener: unknown, action?: () => void) => action?.() } });
  await vi.waitFor(() => expect(target.querySelector('.session')).not.toBeNull());
  (target.querySelector('.session') as HTMLButtonElement).click();
  await vi.waitFor(() => expect(target.querySelector('[aria-label="Recover recording"]')).not.toBeNull());
  [...target.querySelectorAll('button')].find((b) => b.textContent === 'Recover Recording')!.click();
  await vi.waitFor(() => expect(target.querySelector('[role="alert"]')?.textContent).toContain('no speech found'));
  unmount(app);
});

it('hides (keeps mounted) the session page behind the delete confirmation, and clears a vanished session', async () => {
  HTMLDialogElement.prototype.showModal ??= function () { this.open = true; };
  HTMLDialogElement.prototype.close ??= function () { this.open = false; };
  api.listSessions.mockResolvedValue([{ ...row('Lost', 'failed'), interrupted: true }]);
  api.getSession.mockResolvedValue({ ...row('Lost', 'failed'), error: 'interrupted', summary: '', transcript: '' });
  const target = document.createElement('div');
  const app = mount(SessionHistory, { target, props: { view: 'history', onNavigate: (_view: unknown, _opener: unknown, action?: () => void) => action?.() } });
  await vi.waitFor(() => expect(target.querySelector('.session')).not.toBeNull());
  (target.querySelector('.session') as HTMLButtonElement).click();
  await vi.waitFor(() => expect(target.querySelector('[aria-label="Recover recording"]')).not.toBeNull());
  app.confirmDeleteSelected();
  await vi.waitFor(() => expect(target.querySelector('[role="alertdialog"][aria-label="Delete session"]')).not.toBeNull());
  expect(target.querySelector('[aria-label="Recover recording"]')!.closest('[hidden]')).not.toBeNull();
  const cancel = target.querySelector<HTMLButtonElement>('[role="alertdialog"] button[autofocus]')!;
  expect(cancel.textContent).toBe('Cancel');
  cancel.click();
  await vi.waitFor(() => expect(target.querySelector('[role="alertdialog"]')).toBeNull());
  expect(target.querySelector('[aria-label="Recover recording"]')?.closest('[hidden]')).toBeNull();
  app.confirmDeleteSelected();
  await tick();
  api.deleteSession.mockResolvedValue(true);
  api.listSessions.mockResolvedValue([]);
  target.querySelector<HTMLButtonElement>('[role="alertdialog"] button:last-child')!.click();
  await vi.waitFor(() => expect(target.textContent).toContain('Select a session'));
  expect(api.deleteSession).toHaveBeenCalledWith('Lost');
  unmount(app);
});

it('includes the reported failure reason in the session button name', async () => {
  api.listSessions.mockResolvedValueOnce([row('Short recording', 'finalizing')])
    .mockResolvedValue([row('Short recording', 'failed')]);
  const target = document.createElement('div');
  const app = mount(SessionHistory, { target });
  const button = () => target.querySelector('button[data-session-id="Short recording"]');
  await vi.waitFor(() => expect(button()?.getAttribute('aria-label')).toContain('finalizing'));

  const message = 'Audio capture insufficient. Please record a bit more.';
  api.progress!({ sessionId: 'Short recording', state: 'failed', stepIndex: 1, stepCount: 1, message });
  await vi.waitFor(() => expect(button()?.getAttribute('aria-label')).toContain(`failed ${message}`));
  unmount(app);
});

it('keeps the sidebar row names, markers and context actions available with a lapsed license', async () => {
  accessState.set({ kind: 'licenseLapsed' });
  api.listSessions.mockResolvedValue([
    row('Note'),
    { ...row('Sample'), isSample: true },
    { ...row('Interrupted', 'failed'), interrupted: true },
    row('Finalizing', 'finalizing'),
    row('Queued', 'awaitingModel'),
    row('Summarizing', 'summarizing'),
    row('Recording', 'recording'),
    { ...row('Copied'), copiedAt: 123 },
    { ...row('Missing', 'failed'), interrupted: true, hasAudio: false },
  ]);
  const target = document.body.appendChild(document.createElement('div'));
  const app = mount(SessionHistory, { target, props: { navigationLocked: true } });
  await vi.waitFor(() => expect(target.querySelectorAll('.session')).toHaveLength(9));
  const actions = (label: string) => [...target.querySelectorAll<HTMLButtonElement>('[role="menuitem"]')]
    .find((item) => item.textContent === label);
  const entries = [
    { id: 'Note', name: 'done', items: ['Delete'] },
    { id: 'Sample', name: 'done Sample', items: ['Delete'] },
    { id: 'Interrupted', name: 'failed Recover', items: ['Recover', 'Delete'] },
    { id: 'Finalizing', name: 'finalizing Writing…', items: ['Stop'] },
    { id: 'Queued', name: 'awaitingModel Writing…', items: ['Cancel', 'Delete'] },
    { id: 'Summarizing', name: 'summarizing Writing…', items: ['Stop', 'Delete'] },
    { id: 'Recording', name: 'recording', items: [] },
    { id: 'Copied', name: 'done Copied', items: ['Delete'] },
    { id: 'Missing', name: 'failed', items: ['Audio no longer available', 'Delete'] },
  ];
  for (const { id, name, items } of entries) {
    const button = target.querySelector<HTMLButtonElement>(`[data-session-id="${id}"]`)!;
    expect(button.querySelectorAll('.row-copy > *')).toHaveLength(2);
    expect(button.querySelector('.row-status')?.textContent?.trim()).toBeTruthy();
    expect(button.getAttribute('aria-label')).toContain(name);
    expect(button.disabled).toBe(true);
    const row = button.closest('li')!;
    expect(row.tabIndex).toBe(0);
    row.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true }));
    await tick();
    const menu = target.querySelector('[role="menu"]');
    if (!items.length) {
      expect(menu).toBeNull();
      continue;
    }
    expect(menu).not.toBeNull();
    expect(menu!.getAttribute('aria-label')).toBe(`Actions for ${id}`);
    expect([...menu!.querySelectorAll('[role="menuitem"]')].map((item) => item.textContent)).toEqual(items);
    if (items.includes('Delete')) expect(actions('Delete')?.getAttribute('aria-disabled')).toBeNull();
    if (id === 'Interrupted') expect(actions('Recover')?.getAttribute('aria-disabled')).toBe('true');
    menu!.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }));
    await tick();
    expect(target.querySelector('[role="menu"]')).toBeNull();
    expect(document.activeElement).toBe(row);
  }
  expect(target.querySelector('[aria-label="Copied"]')).not.toBeNull();
  expect(target.querySelector('[data-session-id="Interrupted"]')?.textContent).toContain('Recover');
  expect(target.querySelector('[role="progressbar"][aria-label="Writing note…"]')).not.toBeNull();
  expect(target.querySelector('summary[aria-label^="Actions for"]')).toBeNull();

  const note = target.querySelector('[data-session-id="Note"]')!.closest('li')!;
  const openNoteMenu = async (event: Event) => {
    note.dispatchEvent(event);
    await tick();
    expect(actions('Delete')).toBeDefined();
    expect(actions('Confirm Delete')).toBeUndefined();
  };
  const requestDelete = async () => {
    const menu = target.querySelector('[role="menu"]')!;
    actions('Delete')!.click();
    await tick();
    expect(target.querySelector('[role="menu"]')).toBe(menu);
    expect([...menu.querySelectorAll('[role="menuitem"]')].map((item) => item.textContent)).toEqual(['Confirm Delete', 'Cancel']);
    expect(document.activeElement).toBe(actions('Confirm Delete'));
    expect(api.deleteSession).not.toHaveBeenCalled();
  };
  const expectClosed = async () => {
    await tick();
    expect(target.querySelector('[role="menu"]')).toBeNull();
  };

  await openNoteMenu(new KeyboardEvent('keydown', { key: 'F10', shiftKey: true, bubbles: true, cancelable: true }));
  await requestDelete();
  actions('Cancel')!.click();
  await expectClosed();
  expect(document.activeElement).toBe(note);

  await openNoteMenu(new MouseEvent('click', { ctrlKey: true, bubbles: true, cancelable: true }));
  await requestDelete();
  actions('Confirm Delete')!.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
  await expectClosed();
  expect(document.activeElement).toBe(note);

  await openNoteMenu(new KeyboardEvent('keydown', { key: 'ContextMenu', bubbles: true, cancelable: true }));
  await requestDelete();
  target.click();
  await expectClosed();

  await openNoteMenu(new MouseEvent('contextmenu', { bubbles: true, cancelable: true }));
  await requestDelete();
  target.querySelector<HTMLInputElement>('input[type="search"]')!.focus();
  await expectClosed();

  await openNoteMenu(new MouseEvent('contextmenu', { bubbles: true, cancelable: true }));
  await requestDelete();
  api.deleteSession.mockResolvedValue(true);
  actions('Confirm Delete')!.click();
  expect(api.deleteSession).toHaveBeenCalledExactlyOnceWith('Note');
  await expectClosed();
  expect(document.activeElement).toBe(note);
  unmount(app);
  target.remove();
}, 15_000);

it('shows the active recording clock in the sidebar and holds it while paused', async () => {
  api.listSessions.mockResolvedValue([]);
  const state = { sessionId: 'live', status: 'recording', activeElapsedMs: 61_000 };
  api.recordingState.mockResolvedValue(state);
  const target = document.createElement('div');
  const props = $state({ recording: false });
  const app = mount(SessionHistory, { target, props });
  const record = target.querySelector('button[aria-label="New Recording"]');
  expect(record?.hasAttribute('aria-describedby')).toBe(false);
  props.recording = true;
  await vi.waitFor(() => expect(target.textContent).toContain('Recording · 1:01'));
  expect(target.querySelector('button[aria-label="New Recording"]')?.getAttribute('aria-describedby')).toBe('sidebar-recording-status');
  expect(record?.querySelector('strong + time')?.textContent).toBe('1:01');
  expect(target.querySelector('#sidebar-recording-status')?.closest('button')).toBeNull();
  api.onSessionLevels.mock.calls[0][0]({ sessionId: 'live', source: 'mic', activeElapsedMs: 70_000 });
  await tick();
  expect(target.textContent).toContain('Recording · 1:10');
  api.onRecordingState.mock.calls[0][0]({ ...state, status: 'paused', activeElapsedMs: 71_000 });
  api.onSessionLevels.mock.calls[0][0]({ sessionId: 'live', source: 'mic', activeElapsedMs: 80_000 });
  await tick();
  expect(target.textContent).toContain('Recording · 1:11');
  props.recording = false;
  await tick();
  expect(target.querySelector('button[aria-label="New Recording"]')).toBe(record);
  expect(record?.hasAttribute('aria-describedby')).toBe(false);
  expect(record?.querySelector('time')).toBeNull();
  expect(target.querySelector('#sidebar-recording-status')).toBeNull();
  unmount(app);
});

it('uses theme colors throughout the shell', () => {
  const files = ['SessionHistory', 'TrialBadge', 'SampleBadge', 'LockedScreen', 'LicenseGate', 'UpdateAlert', 'QuitConfirm'];
  for (const file of [...files.map((name) => `./${name}.svelte`), '../../App.svelte']) {
    const source = readFileSync(`src/lib/components/${file}`, 'utf8');
    expect(source, file).not.toMatch(/(?:^|[\s:'"])#[\da-f]{3,8}\b|\brgba?\(|\bCanvas(?:Text)?\b/i);
  }
});

it('renders Delete All as a secondary grey button, not a destructive red one', () => {
  api.listSessions.mockResolvedValue([]);
  const target = document.createElement('div');
  const app = mount(SessionHistory, { target });
  const button = target.querySelector<HTMLButtonElement>('.delete-all')!;
  expect(button.classList.contains('destructive')).toBe(false);
  expect(button.textContent).toContain('Delete All…');
  unmount(app);
});

it('reports the main content horizontal center and updates when the sidebar toggles', async () => {
  api.listSessions.mockResolvedValue([]);
  const reported: Array<number | undefined> = [];
  const target = document.createElement('div');
  const app = mount(SessionHistory, { target, props: { onContentCenterChange: (x: number | undefined) => reported.push(x) } });
  await tick();
  const content = target.querySelector<HTMLElement>('.content')!;
  let rect = new DOMRect(230, 0, 770, 600);
  vi.spyOn(content, 'getBoundingClientRect').mockImplementation(() => rect);

  window.dispatchEvent(new Event('resize'));
  expect(reported.at(-1)).toBe(615);

  rect = new DOMRect(0, 0, 1000, 600);
  app.toggleSidebar();
  await tick();
  expect(reported.at(-1)).toBe(500);

  unmount(app);
  expect(reported.at(-1)).toBeUndefined();
});
