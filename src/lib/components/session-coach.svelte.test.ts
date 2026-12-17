// @vitest-environment jsdom
import { afterEach, expect, it, vi } from 'vitest';
import { flushSync, mount, unmount } from 'svelte';
import type { Session } from '../types/Session';
import type { CoachAvailability } from '../types/CoachAvailability';

const api = vi.hoisted(() => ({
  startCoachDictation: vi.fn(), stopCoachDictation: vi.fn(), cancelCoachDictation: vi.fn(),
  sessionCoachStart: vi.fn(), sessionCoachStop: vi.fn().mockResolvedValue(undefined),
  sessionCoachAccept: vi.fn(), retrySummaryModel: vi.fn(),
  sessionCoachClear: vi.fn().mockResolvedValue(undefined),
  sessionCoachChat: vi.fn().mockResolvedValue(null),
  sessionCoachPrefill: vi.fn().mockResolvedValue(undefined),
  sessionCoachClose: vi.fn().mockResolvedValue(undefined),
  sessionCoachKeep: vi.fn().mockResolvedValue(undefined),
}));
vi.mock('../api', () => api);
const { default: SessionCoach } = await import('./SessionCoach.svelte');
const saved = { id: 'one', summary: 'Saved note', status: 'done' } as Session;
const ready = { reason: null, message: null, sessionMessage: null, retry: null };

function setup(beforeAccept?: () => Promise<boolean>) {
  const target = document.createElement('div');
  const state = $state<{ session: Session; availability: CoachAvailability }>({ session: saved, availability: ready });
  const app = mount(SessionCoach, { target, props: { beforeAccept, onUpdate: (session: Session) => { state.session = session; }, get session() { return state.session; }, get availability() { return state.availability; } } });
  const button = (label: string, scope: ParentNode = target) => [...scope.querySelectorAll('button')].find((item) => (item.getAttribute('aria-label') ?? item.textContent?.trim()) === label)!;
  const send = (request: string) => {
    const input = target.querySelector<HTMLInputElement>('input[aria-label="Ask Coach to change the note"]')!;
    input.value = request;
    input.dispatchEvent(new Event('input', { bubbles: true }));
    flushSync();
    target.querySelector('form')!.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
  };
  return { target, state, app, button, send };
}

afterEach(() => {
  api.startCoachDictation.mockReset();
  api.stopCoachDictation.mockReset();
  api.cancelCoachDictation.mockReset();
  api.sessionCoachStart.mockReset();
  api.sessionCoachChat.mockReset().mockResolvedValue(null);
  api.sessionCoachAccept.mockReset();
  api.sessionCoachStop.mockReset().mockResolvedValue(undefined);
});

it('explains a failed draft save in chat and lets the person retry the same proposal', async () => {
  const beforeAccept = vi.fn().mockResolvedValueOnce(false).mockResolvedValueOnce(true);
  api.sessionCoachStart.mockImplementationOnce(async (_id, _request, onResult) => {
    onResult({ jobId: 'job', sessionId: 'one', outcome: { kind: 'candidate', candidateId: 'a', note: 'Proposed note' } });
    return { jobId: 'job', unlisten: vi.fn() };
  });
  api.sessionCoachAccept.mockResolvedValueOnce({ ...saved, summary: 'Proposed note' });
  const ui = setup(beforeAccept);
  try {
    ui.send('Shorten Plan');
    await vi.waitFor(() => expect(ui.button('Use This')).toBeDefined());
    ui.button('Use This').click();
    const chat = ui.target.querySelector('[role="log"]');
    await vi.waitFor(() => expect(chat?.textContent).toContain('I couldn’t save your draft, so I didn’t apply the change. Try Use This again.'));
    expect(api.sessionCoachAccept).not.toHaveBeenCalled();
    expect(ui.button('Use This').disabled).toBe(false);
    ui.button('Use This').click();
    await vi.waitFor(() => expect(chat?.textContent).toContain('Updated this session note.'));
    expect(api.sessionCoachAccept).toHaveBeenCalledExactlyOnceWith('one', 'a');
    const proposal = chat?.querySelector('[aria-label="Earlier proposal"]');
    expect(proposal?.querySelector('.comparison')?.textContent).toContain('Proposed note');
    expect(ui.button('Use This')).toBeUndefined();
    expect(ui.button('Keep the Old One')).toBeUndefined();
    expect(proposal?.querySelector('[aria-label="Selected — matches current session note"]')?.textContent).toContain('Current note');
  } finally {
    await unmount(ui.app);
  }
});

it('keeps the saved note, keeps the old note and shows the next proposal', async () => {
  const callbacks: ((result: unknown) => void)[] = [];
  api.sessionCoachStart.mockImplementation(async (_id, _request, onResult) => {
    callbacks.push(onResult);
    return { jobId: `job-${callbacks.length}`, unlisten: vi.fn() };
  });
  const ui = setup();
  ui.send('Shorten Plan');
  await vi.waitFor(() => expect(ui.button('Stop')).toBeDefined());
  callbacks[0]({ jobId: 'job-1', sessionId: 'one', outcome: { kind: 'candidate', candidateId: 'a', note: 'First note' } });
  flushSync();
  expect(ui.target.textContent).toContain('First note');
  ui.button('Keep the Old One').click();
  await vi.waitFor(() => expect([...ui.target.querySelectorAll('[role="log"] .person')].at(-1)?.textContent?.trim()).toBe('Keep the Old One'));
  expect(ui.button('Use This')).toBeUndefined();
  expect(ui.button('Keep the Old One')).toBeUndefined();
  expect(ui.target.querySelector('[role="log"]')?.textContent).toContain('Kept your note as it was.');
  ui.send('Use bullet points');
  await vi.waitFor(() => expect(callbacks).toHaveLength(2));
  callbacks[1]({ jobId: 'job-2', sessionId: 'one', outcome: { kind: 'candidate', candidateId: 'b', note: 'Second note' } });
  flushSync();
  expect(ui.target.textContent).toContain('Second note');
  expect(ui.target.textContent).toContain('First note');
  expect([...ui.target.querySelectorAll<HTMLButtonElement>('button')].filter((button) =>
    button.textContent?.trim() === 'Use This').map((button) => button.disabled)).toEqual([false]);
  expect(ui.state.session.summary).toBe('Saved note');
  unmount(ui.app);
  const fresh = setup();
  expect(fresh.target.textContent).not.toContain('Second note');
  unmount(fresh.app);
});

it('disables candidate actions during follow-up and ignores a stopped late result', async () => {
  const callbacks: ((result: unknown) => void)[] = [];
  let finishStop!: () => void;
  api.sessionCoachStop.mockReturnValue(new Promise<void>((resolve) => { finishStop = resolve; }));
  api.sessionCoachAccept.mockResolvedValue({ ...saved, summary: 'First note' });
  api.sessionCoachStart.mockImplementation(async (_id, _request, onResult) => {
    callbacks.push(onResult);
    return { jobId: `job-${callbacks.length}`, unlisten: vi.fn() };
  });
  const ui = setup();
  ui.send('Shorten Plan');
  await vi.waitFor(() => expect(ui.button('Stop')).toBeDefined());
  callbacks[0]({ jobId: 'job-1', sessionId: 'one', outcome: { kind: 'candidate', candidateId: 'a', note: 'First note' } });
  flushSync();
  ui.send('Add bullets');
  await vi.waitFor(() => expect(callbacks).toHaveLength(2));
  expect(ui.target.querySelector('[role="status"]')?.textContent).toContain('Reviewing your request');
  expect(ui.button('Use This').disabled).toBe(true);
  ui.button('Stop').click();
  flushSync();
  expect(ui.button('Use This').disabled).toBe(true);
  callbacks[1]({ jobId: 'job-2', sessionId: 'one', outcome: { kind: 'candidate', candidateId: 'b', note: 'Late note' } });
  flushSync();
  expect(ui.target.textContent).not.toContain('Late note');
  expect(ui.state.session.summary).toBe('Saved note');
  expect(api.sessionCoachStop).toHaveBeenCalledWith('job-2');
  finishStop();
  await vi.waitFor(() => expect(ui.button('Use This').disabled).toBe(false));
  expect(ui.target.querySelector('[role="log"]')?.textContent).toContain('Stopped. Your note and earlier proposal are unchanged.');
  ui.button('Use This').click();
  expect(api.sessionCoachAccept).toHaveBeenCalledWith('one', 'a');
  await vi.waitFor(() => expect(ui.target.querySelector('[role="log"]')?.textContent).toContain('Updated this session note.'));
  expect([...ui.target.querySelectorAll('[role="log"] .person')].at(-1)?.textContent?.trim()).toBe('Use This');
  unmount(ui.app);
});

it('restores a candidate after failure and compares a successful follow-up to the saved note', async () => {
  const callbacks: ((result: unknown) => void)[] = [];
  api.sessionCoachStart.mockImplementation(async (_id, _request, onResult) => {
    callbacks.push(onResult);
    return { jobId: `job-${callbacks.length}`, unlisten: vi.fn() };
  });
  const ui = setup();
  ui.send('Shorten Plan');
  await vi.waitFor(() => expect(ui.button('Stop')).toBeDefined());
  callbacks[0]({ jobId: 'job-1', sessionId: 'one', outcome: { kind: 'candidate', candidateId: 'a', note: 'First note' } });
  flushSync();
  ui.send('Add bullets');
  await vi.waitFor(() => expect(ui.button('Use This').disabled).toBe(true));
  callbacks[1]({ jobId: 'job-2', sessionId: 'one', outcome: { kind: 'reply', message: 'Try again.' } });
  flushSync();
  expect(ui.button('Use This').disabled).toBe(false);
  expect(ui.target.textContent).toContain('First note');
  expect(ui.target.textContent).toContain('Try again.');
  expect(ui.state.session.summary).toBe('Saved note');

  ui.send('Use bullet points');
  await vi.waitFor(() => expect(callbacks).toHaveLength(3));
  expect(api.sessionCoachStart.mock.lastCall?.[4]).toBe('a');
  callbacks[2]({ jobId: 'job-3', sessionId: 'one', outcome: { kind: 'candidate', candidateId: 'b', note: 'Combined note' } });
  flushSync();
  const active = ui.target.querySelector('[aria-label="Candidate note"]');
  expect(active?.querySelector('del')?.textContent).toBe('Saved');
  expect(active?.querySelector('ins')?.textContent).toBe('Combined');
  expect(ui.button('Use This', active!).disabled).toBe(false);
  unmount(ui.app);
});

it('shows stale acceptance and the shared availability reason', async () => {
  let result!: (result: unknown) => void;
  api.sessionCoachStart.mockImplementation(async (_id, _request, onResult) => {
    result = onResult;
    return { jobId: 'job', unlisten: vi.fn() };
  });
  api.sessionCoachAccept.mockRejectedValue('The note changed. Ask for a new revision to review.');
  const ui = setup();
  ui.send('Shorten Plan');
  await vi.waitFor(() => expect(ui.button('Stop'), ui.target.innerHTML).toBeDefined());
  result({ jobId: 'job', sessionId: 'one', outcome: { kind: 'candidate', candidateId: 'a', note: 'New note' } });
  flushSync();
  ui.button('Use This').click();
  await vi.waitFor(() => expect(ui.target.textContent).toContain('note changed'));
  expect(ui.target.querySelector('[aria-label="Candidate note"]')).toBeNull();
  expect(ui.button('Use This')).toBeUndefined();
  ui.state.availability = { reason: 'loadFailed', message: 'Failed', sessionMessage: 'Summaries could not load', retry: 'tryAgain' };
  flushSync();
  const input = ui.target.querySelector<HTMLInputElement>('input[aria-label="Ask Coach to change the note"]')!;
  expect(input.disabled).toBe(true);
  expect(input.placeholder).toBe('Summaries unavailable · Coach unavailable.');
  expect(ui.target.querySelector('[hidden]')?.textContent).toBe(input.placeholder);
  expect(input.getAttribute('aria-describedby')).toBe(ui.target.querySelector('[hidden]')?.id);
  unmount(ui.app);
});

it('stops a job whose start response arrives after Stop', async () => {
  let finish!: (value: { jobId: string; unlisten: () => void }) => void;
  const unlisten = vi.fn();
  api.sessionCoachStart.mockReturnValue(new Promise((resolve) => { finish = resolve; }));
  const ui = setup();
  ui.send('Shorten Plan');
  await vi.waitFor(() => expect(api.sessionCoachStart).toHaveBeenCalled());
  ui.button('Stop').click();
  finish({ jobId: 'late-job', unlisten });
  await vi.waitFor(() => expect(api.sessionCoachStop).toHaveBeenCalledWith('late-job'));
  expect(unlisten).toHaveBeenCalledOnce();
  unmount(ui.app);
});

it('hides candidate actions while acceptance is pending', async () => {
  let result!: (value: unknown) => void;
  let finish!: (value: Session) => void;
  api.sessionCoachStart.mockImplementation(async (_id, _request, onResult) => {
    result = onResult;
    return { jobId: 'job', unlisten: vi.fn() };
  });
  api.sessionCoachAccept.mockReturnValue(new Promise((resolve) => { finish = resolve; }));
  const ui = setup();
  ui.send('Shorten Plan');
  await vi.waitFor(() => expect(result).toBeDefined());
  result({ jobId: 'job', sessionId: 'one', outcome: { kind: 'candidate', candidateId: 'a', note: 'New note' } });
  flushSync();
  ui.button('Use This').click();
  flushSync();
  expect(ui.button('Use This')).toBeUndefined();
  expect(ui.button('Keep the Old One')).toBeUndefined();
  finish({ ...saved, summary: 'New note' });
  await vi.waitFor(() => expect(ui.target.querySelector('[role="log"]')?.textContent).toContain('Updated this session note.'));
  unmount(ui.app);
});

it('shows moved and repeated lines in their actual order', async () => {
  let result!: (value: unknown) => void;
  api.sessionCoachStart.mockImplementation(async (_id, _request, onResult) => {
    result = onResult;
    return { jobId: 'job', unlisten: vi.fn() };
  });
  const ui = setup();
  ui.state.session = { ...saved, summary: 'A\nB\nA' };
  ui.send('Reorder');
  await vi.waitFor(() => expect(result).toBeDefined());
  result({ jobId: 'job', sessionId: 'one', outcome: { kind: 'candidate', candidateId: 'a', note: 'A\nA\nB' } });
  flushSync();
  const comparison = () => ui.target.querySelector('.comparison .note')!;
  expect([...comparison().querySelectorAll('del, ins')].map((part) => [part.tagName, part.textContent])).toEqual([
    ['DEL', 'B'], ['INS', 'B'],
  ]);
  ui.target.querySelector<HTMLInputElement>('input[type="radio"][value="Before"]')!.dispatchEvent(new Event('change'));
  flushSync();
  expect([...comparison().children].map((row) => row.textContent)).toEqual(['A', 'B', 'A']);
  const end = ui.target.querySelector<HTMLElement>('.chat-end')!;
  end.scrollIntoView = vi.fn();
  ui.target.querySelector<HTMLInputElement>('input[type="radio"][value="After"]')!.dispatchEvent(new Event('change'));
  flushSync();
  expect([...comparison().children].map((row) => row.textContent)).toEqual(['A', 'A', 'B']);
  await vi.waitFor(() => expect(end.scrollIntoView).toHaveBeenCalledWith({ block: 'nearest' }));
  unmount(ui.app);
});

it.each([
  ['recording', "Recording in progress · The coach isn't available while you're recording."],
  ['accessDenied', 'License ended · Coach unavailable.'],
  ['unsupported', 'Summaries unavailable · Coach unavailable.'],
] as const)('puts %s availability in the disabled composer', (reason, placeholder) => {
  const ui = setup();
  const input = ui.target.querySelector<HTMLInputElement>('input[aria-label="Ask Coach to change the note"]')!;
  input.value = 'Draft request';
  input.dispatchEvent(new Event('input', { bubbles: true }));
  ui.state.availability = { ...ready, reason, sessionMessage: placeholder };
  flushSync();
  expect(input.value).toBe('');
  expect(input.placeholder).toBe(placeholder);
  expect(input.disabled).toBe(true);
  expect(ui.button('Send').disabled).toBe(true);
  expect(ui.target.querySelector('[role="log"]')?.textContent?.trim()).toBe('');
  ui.state.availability = ready;
  flushSync();
  expect(input.value).toBe('Draft request');
  unmount(ui.app);
});

it('keeps model recovery available beside the disabled composer', async () => {
  api.retrySummaryModel.mockRejectedValueOnce('Summaries still could not load.');
  const ui = setup();
  ui.state.availability = { ...ready, reason: 'loadFailed', retry: 'tryAgain' };
  flushSync();
  expect(ui.button('Send').disabled).toBe(true);
  ui.button('Try Again').click();
  await vi.waitFor(() => expect(ui.target.querySelector('[role="log"]')?.textContent).toContain('Summaries still could not load.'));
  unmount(ui.app);
});


it('restores read-only history and starts a fresh conversation after closing it', async () => {
  const historical = {
    expiresAt: null, candidateId: null,
    messages: [
      { side: 'person', text: 'Did the client sleep?', proposal: null },
      { side: 'coach', text: 'They slept for six hours.', proposal: null },
      { side: 'coach', text: 'Previously accepted', proposal: { id: 'older', note: 'Saved note', base: 'First note', section: 'the note', accepted: true } },
      { side: 'coach', text: 'Suggested change', proposal: { id: 'old', note: 'Saved note', base: 'Earlier note', section: 'the note', accepted: true } },
    ],
  };
  api.sessionCoachChat.mockResolvedValueOnce(historical);
  api.sessionCoachStart.mockImplementationOnce(async (_id, _request, result) => {
    result({ jobId: 'new', sessionId: 'one', outcome: { kind: 'reply', message: 'We discussed sleep.' } });
    return { jobId: 'new', unlisten: vi.fn() };
  });
  const ui = setup();
  try {
    await vi.waitFor(() => expect(ui.button('Restore chat history')).toBeDefined());
    const input = ui.target.querySelector('input')!;
    expect(input.disabled).toBe(false);
    expect(ui.button('Send').compareDocumentPosition(ui.button('Restore chat history')) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(ui.button('Restore chat history').parentElement).toBe(ui.button('Send').closest('.chat-composer')?.parentElement);
    expect(ui.target.textContent).not.toContain('They slept for six hours.');
    ui.button('Restore chat history').click();
    flushSync();
    expect(input.disabled).toBe(true);
    expect(ui.button('Clear chat')).toBeUndefined();
    expect(ui.button('Use This')).toBeUndefined();
    expect(ui.button('Keep the Old One')).toBeUndefined();
    const proposals = ui.target.querySelectorAll('[aria-label="Earlier proposal"] .proposal');
    expect(proposals[0].classList.contains('current')).toBe(false);
    expect(proposals[1].classList.contains('current')).toBe(true);
    expect(proposals[1].querySelector('.comparison')?.textContent).toContain('Saved note');
    expect(ui.target.querySelector('[aria-label="Selected — matches current session note"]')).toBeTruthy();
    ui.state.session = { ...saved, summary: 'Manually changed note' };
    flushSync();
    expect(ui.target.querySelector('[aria-label="Selected — matches current session note"]')).toBeNull();
    expect(ui.target.textContent).toContain('They slept for six hours.');
    ui.button('Close chat history').click();
    flushSync();
    expect(input.disabled).toBe(false);
    expect(ui.button('Restore chat history')).toBeDefined();
    ui.send('What did we discuss?');
    await vi.waitFor(() => expect(ui.target.textContent).toContain('We discussed sleep.'));
    expect(api.sessionCoachStart.mock.lastCall?.[4]).toBeNull();
    expect(ui.button('Restore chat history')).toBeUndefined();
    expect(ui.target.textContent).not.toContain('They slept for six hours.');
  } finally {
    await unmount(ui.app);
  }
});

it('shows the full note in Changes and highlights only the edited text', async () => {
  const base = 'Data:\nThe client felt tired.\n\nPlan:\nReview the sleep diary.';
  api.sessionCoachStart.mockImplementationOnce(async (_id, _request, result) => {
    result({ jobId: 'new', sessionId: 'one', outcome: {
      kind: 'candidate', candidateId: 'a', note: base.replace('felt tired', 'felt rested'),
    } });
    return { jobId: 'new', unlisten: vi.fn() };
  });
  const ui = setup();
  try {
    ui.state.session = { ...saved, summary: base };
    ui.send('Update Data');
    const changes = await vi.waitFor(() => {
      const comparison = ui.target.querySelector('[aria-label="Note changes"]');
      expect(comparison).toBeTruthy();
      return comparison!;
    });
    expect(changes.textContent).toContain('Review the sleep diary.');
    expect(changes.querySelector('ins')?.textContent).toBe('rested.');
    expect(changes.querySelector('del')?.textContent).toBe('tired.');
  } finally {
    await unmount(ui.app);
  }
});

it.each([false, true])('shows coach progress and removes it immediately on stop (reduced motion: %s)', async (reduced) => {
  api.sessionCoachStart.mockResolvedValue({ jobId: 'job', unlisten: vi.fn() });
  vi.stubGlobal('matchMedia', () => ({ matches: reduced }));
  const ui = setup();
  const progress = () => ui.target.querySelector('.live-status');
  const active = () => progress()?.querySelector('[aria-current="step"]')?.textContent?.trim();
  try {
    ui.send('Shorten Plan');
    await vi.waitFor(() => expect(api.sessionCoachStart).toHaveBeenCalledOnce());
    vi.useFakeTimers();
    const [, , , onStopped, , , onProgress] = api.sessionCoachStart.mock.lastCall!;
    expect(progress()?.querySelector('.speaker')?.textContent?.trim()).toBe('Coach');
    expect(active()).toBe('Reviewing your request');
    onProgress('applying_changes');
    flushSync();
    if (!reduced) {
      expect(active()).toBe('Reviewing your request');
      vi.advanceTimersByTime(240);
      flushSync();
      expect(active()).toBe('Checking the transcript');
      vi.advanceTimersByTime(240);
      flushSync();
    }
    expect(active()).toBe('Applying your changes');
    onProgress('checking_transcript');
    flushSync();
    expect(active()).toBe('Applying your changes');
    onStopped({ jobId: 'job', sessionId: 'one' });
    flushSync();
    expect(progress()).toBeNull();
    expect(ui.target.querySelector('[role="log"]')?.textContent).toContain('Stopped. Your note is unchanged.');
  } finally {
    vi.useRealTimers();
    vi.unstubAllGlobals();
    await unmount(ui.app);
  }
});

it('anchors decisions to the preview, scrolls after three requests, and clears the thread', async () => {
  const callbacks: ((result: unknown) => void)[] = [];
  api.sessionCoachStart.mockImplementation(async (_id, _request, result) => {
    callbacks.push(result);
    return { jobId: 'job', unlisten: vi.fn() };
  });
  const ui = setup();
  ui.target.className = 'session-scroll';
  ui.target.scrollTo = vi.fn();
  const top = () => ui.button('Scroll to top of session');
  try {
    for (const [index, request] of ['Shorten Plan', 'Why?', 'What else?'].entries()) {
      ui.send(request);
      await vi.waitFor(() => expect(callbacks).toHaveLength(index + 1));
      const status = ui.target.querySelector('.live-status');
      expect(status?.textContent).toContain('Reviewing your request');
      expect(status?.textContent).toContain('Checking the transcript');
      expect(status?.textContent).toContain('Applying your changes');
      expect(status?.closest('.message')).toBeNull();
      expect(ui.button('Clear chat').disabled).toBe(true);
      callbacks[index]({ jobId: 'job', sessionId: 'one', outcome: index === 0
        ? { kind: 'candidate', candidateId: 'a', note: 'A new note' }
        : { kind: 'reply', message: 'A later reply.' } });
      flushSync();
      expect(ui.target.querySelector('.live-status')).toBeNull();
      if (index < 2) expect(top()).toBeUndefined();
    }
    const preview = ui.target.querySelector('[aria-label="Candidate note"]')!;
    expect(preview.textContent).not.toContain('A later reply.');
    expect(ui.button('Use This', preview)).toBeDefined();
    expect(ui.button('Keep the Old One', preview)).toBeDefined();
    top().click();
    expect(ui.target.scrollTo).toHaveBeenCalledWith({ top: 0, behavior: 'smooth' });
    ui.button('Clear chat').click();
    await vi.waitFor(() => expect(ui.button('Clear chat')).toBeUndefined());
    expect(api.sessionCoachClear).toHaveBeenCalledWith('one', expect.any(String));
    expect(ui.target.querySelector('[role="log"]')?.textContent?.trim()).toBe('');
    expect(top()).toBeUndefined();
    ui.send('New question');
    await vi.waitFor(() => expect(callbacks).toHaveLength(4));
    expect(api.sessionCoachStart.mock.lastCall?.[4]).toBeNull();
  } finally {
    await unmount(ui.app);
  }
});

it('appends dictation to the draft without sending and disables send while listening or transcribing', async () => {
  api.startCoachDictation.mockResolvedValueOnce('dictation');
  let resolveTranscript!: (text: string) => void;
  const transcript = new Promise<string>((resolve) => { resolveTranscript = resolve; });
  api.stopCoachDictation.mockReturnValueOnce(transcript);
  const ui = setup();
  document.body.append(ui.target);
  try {
    const field = ui.target.querySelector<HTMLInputElement>('input[aria-label="Ask Coach to change the note"]')!;
    field.value = 'Keep Plan';
    field.dispatchEvent(new Event('input', { bubbles: true }));
    flushSync();
    expect(ui.button('Dictate message').getAttribute('aria-pressed')).toBe('false');

    ui.button('Dictate message').click();
    await vi.waitFor(() => expect(ui.button('Stop dictating')).toBeDefined());
    expect(ui.button('Stop dictating').getAttribute('aria-pressed')).toBe('true');
    expect(field.placeholder).toBe('Listening… Click mic to transcribe');
    expect(field.value).toBe('Keep Plan');
    expect(ui.button('Send').disabled).toBe(true);

    ui.button('Stop dictating').click();
    flushSync();
    expect(ui.button('Transcribing…').disabled).toBe(true);
    expect(field.placeholder).toBe('Transcribing…');
    expect(field.disabled).toBe(true);
    expect(ui.button('Send').disabled).toBe(true);

    resolveTranscript(' but use bullets ');
    await vi.waitFor(() => expect(field.value).toBe('Keep Plan but use bullets'));
    expect(document.activeElement).toBe(field);
    expect(ui.button('Send').disabled).toBe(false);
    expect(api.sessionCoachStart).not.toHaveBeenCalled();

    api.startCoachDictation.mockRejectedValueOnce('Microphone unavailable');
    ui.button('Dictate message').click();
    await vi.waitFor(() => expect(ui.target.querySelector('[role="alert"]')?.textContent).toBe('Microphone unavailable'));
    field.value += ' please';
    field.dispatchEvent(new Event('input', { bubbles: true }));
    flushSync();
    expect(ui.target.querySelector('[role="alert"]')).toBeNull();
  } finally {
    await unmount(ui.app);
    ui.target.remove();
  }
});

it('cancels dictation on a session switch and ignores a stale transcript', async () => {
  api.startCoachDictation.mockResolvedValueOnce('dictation');
  api.cancelCoachDictation.mockResolvedValueOnce(undefined);
  let resolveTranscript!: (text: string) => void;
  const transcript = new Promise<string>((resolve) => { resolveTranscript = resolve; });
  api.stopCoachDictation.mockReturnValueOnce(transcript);
  const ui = setup();
  try {
    ui.button('Dictate message').click();
    await vi.waitFor(() => expect(ui.button('Stop dictating')).toBeDefined());
    ui.button('Stop dictating').click();
    await vi.waitFor(() => expect(api.stopCoachDictation).toHaveBeenLastCalledWith('dictation'));
    ui.state.session = { ...saved, id: 'two' };
    flushSync();
    expect(api.cancelCoachDictation).toHaveBeenCalledOnce();
    resolveTranscript('stale text');
    await transcript;
    flushSync();
    expect(ui.target.querySelector('input')?.value).toBe('');
  } finally {
    await unmount(ui.app);
  }
});
