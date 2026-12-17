import { beforeEach, describe, expect, it, vi } from 'vitest';
import { buildPreviewConfig, DAP_NOTE, NARRATIVE_NOTE, PREVIEW_EPOCH } from './fixtures';
import {
  createPrompt,
  deletePrompt,
  duplicatePrompt,
  getDefaultMicrophoneName,
  getPromptList,
  getSession,
  markNoteCopied,
  redoSummary,
  regenerateSummary,
  setPromptVisibility,
  undoSummary,
  updatePrompt,
  updateSession,
} from './mock-api';

describe('preview fixtures and mock-api', () => {
  it('names the preview microphone and registers the call-app-not-open screen', async () => {
    expect(await getDefaultMicrophoneName()).toBe('MacBook Pro Microphone');
    expect(buildPreviewConfig('?screen=rec-05&theme=dark')).toMatchObject({ screen: 'rec-05', theme: 'dark' });
  });

  it('derives fixture timestamps from fixed PREVIEW_EPOCH and matches sess-main duration to 50s audio', () => {
    const a = buildPreviewConfig('?screen=rec-21&theme=light');
    const b = buildPreviewConfig('?screen=rec-21&theme=light');
    expect(a.sessions.map((s) => s.createdAt)).toEqual(b.sessions.map((s) => s.createdAt));
    const main = a.sessions.find((s) => s.id === 'sess-main')!;
    expect(main.durationMs).toBe(50_000);
    expect(main.audioExpiresAt).toBe(PREVIEW_EPOCH + 7 * 86_400_000);
  });

  it('sets the first-note preview clock and note to Tuesday while other previews keep their dates', () => {
    const onboarding = buildPreviewConfig('?screen=onboard-05');
    const note = onboarding.sessions.find((session) => session.id === onboarding.targetSessionId)!;
    expect(note.title).toBe('Tuesday, 10:42 AM');
    expect(note.createdAt).toBe(new Date(2026, 10, 17, 10, 42).getTime());
    expect(new Date(onboarding.epoch).toDateString()).toBe(new Date(note.createdAt).toDateString());

    const recording = buildPreviewConfig('?screen=rec-21');
    expect(recording.epoch).toBe(PREVIEW_EPOCH);
    expect(recording.sessions[0].createdAt).toBe(new Date(2026, 10, 16, 10, 42).getTime());
  });

  it('stashes and restores undone summary in undoSummary/redoSummary and clears redo on manual edit', async () => {
    await markNoteCopied('sess-main', DAP_NOTE);
    expect((await getSession('sess-main'))?.copiedAt).not.toBeNull();
    await regenerateSummary('sess-main', 'narrative');
    const regen = (await getSession('sess-main'))!;
    expect(regen.summary).toBe(NARRATIVE_NOTE);
    expect(regen.copiedAt).toBeNull();

    const undone = await undoSummary('sess-main');
    expect(undone.summary).toBe(DAP_NOTE);
    expect(undone.promptId).toBe('brief-dap');
    expect(undone.canRedo).toBe(true);

    const redone = await redoSummary('sess-main');
    expect(redone.summary).toBe(NARRATIVE_NOTE);
    expect(redone.promptId).toBe('narrative');
    expect(redone.canRedo).toBe(false);
    expect(redone.previousSummary).toBe(DAP_NOTE);

    await undoSummary('sess-main');
    const edited = await updateSession('sess-main', { summary: 'Manual edit' });
    expect(edited.canRedo).toBe(false);
    await expect(redoSummary('sess-main')).rejects.toThrow('Nothing to redo');
  });

  it('mutates promptList across create, duplicate, update, visibility, and delete', async () => {
    const untitled = await createPrompt('   ', 'Blank name test', true);
    expect(untitled.prompts.find((p) => p.id === untitled.createdId)?.name).toBe('Untitled Style');
    await deletePrompt(untitled.createdId!);

    const created = await createPrompt('SOAP', 'Write SOAP note', false);
    expect(created.createdId).toBeTruthy();
    const id = created.createdId!;
    expect(created.prompts.find((p) => p.id === id)?.showInStyleMenu).toBe(false);

    const updated = await updatePrompt(id, 'SOAP v2', 'Updated SOAP', true);
    expect(updated.createdId).toBeNull();
    expect(updated.prompts.find((p) => p.id === id)).toMatchObject({ name: 'SOAP v2', text: 'Updated SOAP', showInStyleMenu: true });

    const hidden = await setPromptVisibility(id, false);
    expect(hidden.prompts.find((p) => p.id === id)?.showInStyleMenu).toBe(false);

    const dup = await duplicatePrompt(id);
    expect(dup.createdId).toBeTruthy();
    expect(dup.prompts.find((p) => p.id === dup.createdId)?.name).toBe('SOAP v2 (Copy)');

    await deletePrompt(dup.createdId!);
    const afterDelete = await deletePrompt(id);
    expect(afterDelete.prompts.some((p) => p.id === id)).toBe(false);
    expect((await getPromptList()).prompts.some((p) => p.id === id)).toBe(false);
  });
});

describe('Note Style Coach and dictation preview commands', () => {
  beforeEach(() => vi.resetModules());

  it('fills a draft from an example, publishes a practice note, and saves the style', async () => {
    const api = await import('./mock-api');
    const opened = await api.coachOpen(null);
    const samples = await api.coachSamples();
    const built = await api.coachBuild(samples[0].text, opened.id);
    expect(built.spec?.sections[0].heading).toBe('Data');
    const onResult = vi.fn();
    const remove = await api.onCoachResult(onResult);
    const jobId = await api.coachPractice(built.id);
    expect(onResult).toHaveBeenCalledWith(expect.objectContaining({
      jobId, draft: expect.objectContaining({ id: built.id, note: expect.objectContaining({ text: expect.any(String) }) }),
    }));
    remove();
    const saved = await api.coachSave(built.id, 'Custom preview style', true);
    expect(saved.activeId).toBe(saved.createdId);
    expect(saved.prompts.find((prompt) => prompt.id === saved.createdId)?.styleSpec).toEqual(built.spec);
    const abandoned = await api.coachOpen(null);
    await api.coachCancel(abandoned.id);
    await expect(api.coachPractice(abandoned.id)).rejects.toThrow();
  });

  it('emits changing dictation levels and stops emitting after stop or cancel', async () => {
    vi.useFakeTimers();
    try {
      const api = await import('./mock-api');
      const listener = vi.fn();
      const remove = await api.onCoachDictationLevel(listener);
      const id = await api.startCoachDictation();
      await vi.advanceTimersByTimeAsync(105);
      expect(listener).toHaveBeenCalledTimes(3);
      expect(listener.mock.calls.every(([level]) => level.id === id && level.rms >= 0 && level.rms <= 1)).toBe(true);
      expect(new Set(listener.mock.calls.map(([level]) => level.rms)).size).toBeGreaterThan(1);
      await api.stopCoachDictation(id);
      await vi.advanceTimersByTimeAsync(70);
      expect(listener).toHaveBeenCalledTimes(3);
      const nextId = await api.startCoachDictation();
      const lateListener = vi.fn();
      const removeLate = await api.onCoachDictationLevel(lateListener);
      expect(lateListener).toHaveBeenCalledExactlyOnceWith({ id: nextId, rms: expect.any(Number) });
      expect(lateListener.mock.calls[0][0].rms).toBeGreaterThan(0.08);
      await api.cancelCoachDictation(nextId);
      await vi.advanceTimersByTimeAsync(70);
      expect(listener).toHaveBeenCalledTimes(3);
      expect(lateListener).toHaveBeenCalledTimes(1);
      removeLate();
      remove();
    } finally {
      vi.useRealTimers();
    }
  });
});

describe('session Coach preview commands', () => {
  beforeEach(() => vi.resetModules());

  it('saves the preview as an active style for future notes and keeps the accepted note', async () => {
    const api = await import('./mock-api');
    const id = api.getPreviewConfig().targetSessionId;
    const original = await api.getPromptList();
    const accepted = await api.sessionCoachAccept(id, 'combined');
    const preview = await api.sessionCoachStylePreview('combined');
    expect(preview).not.toBeNull();
    expect(await api.sessionCoachStyleSave('invalid')).toBeNull();
    expect(await api.getPromptList()).toEqual(original);

    const saved = await api.sessionCoachStyleSave(preview!.previewId);
    expect(saved?.activeId).toBe(saved?.createdId);
    const style = saved?.prompts.find((p) => p.id === saved.createdId);
    expect(style).toMatchObject({ name: preview!.styleName, isDefault: false, showInStyleMenu: true });
    for (const instruction of preview!.instructions) expect(style?.text).toContain(instruction);
    expect(await api.getPromptList()).toEqual({ ...saved, createdId: null });
    expect(await api.getSession(id)).toEqual(accepted);
    expect(await api.sessionCoachStyleSave(preview!.previewId)).toBeNull();
  });

  it('skips an existing-style preview for the future-style demo request', async () => {
    const api = await import('./mock-api');
    const id = api.getPreviewConfig().targetSessionId;
    const { unlisten } = await api.sessionCoachStart(id, 'future-style-demo', vi.fn(), vi.fn());
    unlisten();
    await api.sessionCoachAccept(id, 'assessment');
    expect(await api.sessionCoachStylePreview('assessment')).toBeNull();
  });

  it('rejects a discarded style preview', async () => {
    const api = await import('./mock-api');
    const original = await api.getPromptList();
    await api.sessionCoachAccept(api.getPreviewConfig().targetSessionId, 'combined');
    const preview = await api.sessionCoachStylePreview('combined');
    expect(preview).not.toBeNull();
    await api.sessionCoachStyleDiscard('combined');
    expect(await api.sessionCoachStyleSave(preview!.previewId)).toBeNull();
    expect(await api.getPromptList()).toEqual(original);
  });

  it('derives the style copy from the accepted session prompt, not Brief DAP', async () => {
    const api = await import('./mock-api');
    const before = await api.getPromptList();
    const narrative = before.prompts.find((p) => p.id === 'narrative')!;
    expect((await api.getSession('sess-yesterday'))?.promptId).toBe('narrative');
    await api.sessionCoachAccept('sess-yesterday', 'assessment');
    const preview = await api.sessionCoachStylePreview('assessment');
    expect(preview?.styleName).toBe(`${narrative.name} — My version`);

    const saved = await api.sessionCoachStyleSave(preview!.previewId);
    const style = saved?.prompts.find((p) => p.id === saved.createdId);
    expect(style?.name).not.toContain('Brief DAP');
    expect(style?.text).toBe(
      `${narrative.text}\n\nFuture-note format preferences (newest takes precedence; grounding still applies):\n${preview!.instructions.join('\n')}`,
    );
  });

  it('returns no preview when the accepted session prompt is missing', async () => {
    const api = await import('./mock-api');
    const id = api.getPreviewConfig().targetSessionId;
    const created = await api.createPrompt('Temporary style', 'Write a short note.');
    const promptId = created.createdId!;
    await api.regenerateSummary(id, promptId);
    await api.sessionCoachAccept(id, 'combined');
    expect(await api.sessionCoachStylePreview('combined')).not.toBeNull();
    await api.deletePrompt(promptId);
    expect(await api.sessionCoachStylePreview('combined')).toBeNull();
  });

  it('returns no preview after the accepted session is deleted', async () => {
    const api = await import('./mock-api');
    const id = api.getPreviewConfig().targetSessionId;
    await api.sessionCoachAccept(id, 'combined');
    const preview = await api.sessionCoachStylePreview('combined');
    expect(preview).not.toBeNull();
    await api.deleteSession(id);
    expect(await api.sessionCoachStylePreview('combined')).toBeNull();
    expect(await api.sessionCoachStyleSave(preview!.previewId)).toBeNull();
  });

  it('returns no preview after all sessions are cleared', async () => {
    const api = await import('./mock-api');
    const id = api.getPreviewConfig().targetSessionId;
    await api.sessionCoachAccept(id, 'combined');
    const preview = await api.sessionCoachStylePreview('combined');
    expect(preview).not.toBeNull();
    await api.clearAllSessions();
    expect(await api.sessionCoachStylePreview('combined')).toBeNull();
    expect(await api.sessionCoachStyleSave(preview!.previewId)).toBeNull();
  });

  it('invalidates the accepted edit after undo or a summary edit', async () => {
    const api = await import('./mock-api');
    const id = api.getPreviewConfig().targetSessionId;
    const original = await api.getPromptList();

    await api.sessionCoachAccept(id, 'combined');
    const undone = await api.sessionCoachStylePreview('combined');
    await api.undoSummary(id);
    expect(await api.sessionCoachStylePreview('combined')).toBeNull();
    expect(await api.sessionCoachStyleSave(undone!.previewId)).toBeNull();

    await api.sessionCoachAccept(id, 'combined');
    const edited = await api.sessionCoachStylePreview('combined');
    await api.updateSession(id, { summary: 'Hand-edited note.' });
    expect(await api.sessionCoachStylePreview('combined')).toBeNull();
    expect(await api.sessionCoachStyleSave(edited!.previewId)).toBeNull();
    expect(await api.getPromptList()).toEqual(original);
  });

  it('clears an earlier redo snapshot when applying a new Coach proposal', async () => {
    const api = await import('./mock-api');
    const id = api.getPreviewConfig().targetSessionId;
    await api.sessionCoachAccept(id, 'assessment');
    expect((await api.undoSummary(id)).canRedo).toBe(true);

    const accepted = await api.sessionCoachAccept(id, 'combined');
    expect(accepted.canRedo).toBe(false);
    await expect(api.redoSummary(id)).rejects.toThrow('Nothing to redo');
    expect(await api.getSession(id)).toEqual(accepted);
  });
});
