<script lang="ts">
  import { onMount, tick, type ComponentProps, type Snippet } from 'svelte';
  import { cancelJob, clearAllSessions, countSessions, deleteSession, getPromptList, getSession, listSessions, onRecordingState, onSessionLevels, onSessionProgress, recordingState, recoverSession, searchSessions, setShellMenuState } from '../api';
  import { navigationDisabled, type AppView } from '../navigation';
  import type { Session } from '../types/Session';
  import type { SessionListItem } from '../types/SessionListItem';
  import type { SessionProgress } from '../types/SessionProgress';
  import type { RecordingState } from '../types/RecordingState';
  import type { SessionLevel } from '../types/SessionLevel';
  import type { ModelProgress } from '../types/ModelProgress';
  import type { NoteTab } from './note-tabs';
  import SummaryPanel from './SummaryPanel.svelte';
  import SampleBadge from './SampleBadge.svelte';
  import { accessState, allows } from '../license';
  import { effectiveAppearance } from '../appearance-store';
  import { Alert, Badge, Button, Callout, Doc, Menu, RecordDot, Ring, SearchField, SectionHeader, SidebarRow, Toolbar, Trash } from '../ui';
  import Warning from '../ui/icons/Warning.svelte';

  let { view = 'history', navigationLocked = false, recording = false, recoverable = false, summaryModelProgress, onNavigate = () => {}, onSessionsChanged, onContentCenterChange, toolbar, children }: {
    view?: AppView; navigationLocked?: boolean; recording?: boolean; recoverable?: boolean; onNavigate?: (view: AppView, opener?: HTMLElement, action?: () => void) => void;
    summaryModelProgress?: ModelProgress; onSessionsChanged?: () => void; onContentCenterChange?: (centerX: number | undefined) => void; toolbar?: Snippet; children?: Snippet;
  } = $props();
  let sessions = $state<SessionListItem[]>([]);
  let hasSessions = $state(false);
  let selected = $state<Session | null>(null);
  let progress = $state<Record<string, SessionProgress>>({});
  let error = $state<string | null>(null);
  let clearResult = $state('');
  let clearing = $state(false);
  let query = $state('');
  let searchField = $state<HTMLInputElement>();
  let sidebar: HTMLElement;
  let contentEl = $state<HTMLDivElement>();
  let sidebarVisible = $state(true);
  let request = 0;
  let summaryPanel = $state<{ copy: () => Promise<void>; showTab: (tab: NoteTab) => void; undo: () => Promise<boolean>; redo: () => Promise<boolean> } | undefined>();
  let confirmingDelete = $state<string | null>(null);
  let recovering = $state(false);
  let capture = $state<RecordingState | null>(null);
  let micLevel = $state<SessionLevel | null>(null);
  let elapsed = $derived(Math.floor((capture && micLevel?.sessionId === capture.sessionId && capture.status !== 'paused'
    ? Math.max(micLevel.activeElapsedMs, capture.activeElapsedMs) : capture?.activeElapsedMs ?? 0) / 1000));
  let elapsedText = $derived(`${Math.floor(elapsed / 60)}:${String(elapsed % 60).padStart(2, '0')}`);
  let context = $state<{ id: string; x: number; y: number; confirming: boolean } | null>(null);
  let contextMenu = $state<HTMLDivElement>();
  let contextItem = $derived(sessions.find((item) => item.id === context?.id));
  let prompts = $state<Awaited<ReturnType<typeof getPromptList>> | null>(null);
  const working = (status: string) => ['recording', 'finalizing', 'summarizing', 'awaitingModel'].includes(status);
  const canDelete = (status: SessionListItem['status']) => status !== 'recording' && status !== 'finalizing';
  // R16: an interrupted recording whose saved chunks can still be processed.
  const needsRecovery = (s: Session) => s.status === 'failed' && s.error === 'interrupted' && s.hasAudio;
  const canRecover = (item: SessionListItem) => item.interrupted && item.hasAudio && item.status === 'failed';
  $effect(() => {
    // Refresh native availability after a list change, even when search hides every row.
    sessions; $accessState;
    void setShellMenuState({ selected: view === 'history' && !!selected && canDelete(selected.status), hasNote: view === 'history' && !!selected?.summary && !working(selected.status), recording, recoverable, locked: navigationLocked }).catch(() => {});
  });
  const shortTime = new Intl.DateTimeFormat(undefined, { hour: 'numeric', minute: '2-digit' });
  const shortDate = new Intl.DateTimeFormat(undefined, { month: 'short', day: 'numeric', year: 'numeric' });
  let groups = $derived.by(() => {
    const today = new Date(); today.setHours(0, 0, 0, 0);
    const yesterday = new Date(today); yesterday.setDate(today.getDate() - 1);
    return [
      { label: 'Today', rows: sessions.filter((s) => s.createdAt >= today.getTime()) },
      { label: 'Yesterday', rows: sessions.filter((s) => s.createdAt >= yesterday.getTime() && s.createdAt < today.getTime()) },
      { label: 'Earlier', rows: sessions.filter((s) => s.createdAt < yesterday.getTime()) },
    ];
  });

  async function refresh() {
    const current = ++request;
    const filter = query;
    try {
      const result = filter ? await searchSessions(filter) : await listSessions();
      if (current !== request) return;
      sessions = result;
      error = null;
      if (!filter && selected && !result.some((s) => s.id === selected?.id)) selected = null;
      if (filter && !result.length) {
        const count = await countSessions();
        if (current === request) hasSessions = count > 0;
      } else {
        hasSessions = result.length > 0;
      }
    } catch (e) { if (current === request) error = String(e); }
  }

  function open(item: SessionListItem, opener: HTMLElement) {
    if (!navigationLocked) onNavigate('history', opener, () => openSession(item.id));
  }

  function openMenu(event: MouseEvent | KeyboardEvent, item: SessionListItem) {
    event.preventDefault();
    if (!menuItems(item).length) return;
    const container = event.currentTarget as HTMLLIElement;
    const row = navigationLocked ? container : container.querySelector<HTMLButtonElement>('button.session')!;
    const bounds = row.getBoundingClientRect();
    row.focus();
    const pointer = event instanceof MouseEvent && (event.clientX || event.clientY);
    context = { id: item.id, x: pointer ? event.clientX : bounds.left, y: pointer ? event.clientY : bounds.bottom, confirming: false };
  }

  function menuItems(item: SessionListItem, confirming = false): ComponentProps<typeof Menu>['items'] {
    if (confirming && canDelete(item.status)) return [
      { label: 'Confirm Delete', destructive: true, action: () => void remove(item.id) },
      { label: 'Cancel', action: () => {} },
    ];
    const items: ComponentProps<typeof Menu>['items'] = [];
    if (canRecover(item)) items.push({ label: 'Recover', action: () => recover(item.id), disabled: !allows($accessState) });
    if (item.status === 'awaitingModel') items.push({ label: 'Cancel', action: () => cancel(item.id) });
    if (item.status === 'finalizing' || item.status === 'summarizing') items.push({ label: 'Stop', action: () => cancel(item.id) });
    if (item.interrupted && !item.hasAudio) items.push({ label: 'Audio no longer available', action: () => {}, disabled: true });
    if (canDelete(item.status)) items.push({
      label: 'Delete', keepOpen: true, action: () => { if (context?.id === item.id) context.confirming = true; },
    });
    return items;
  }

  /** Shows a session's page, such as the one Stop just returned (R10). */
  export function openSession(id: string) {
    confirmingDelete = null;
    void getSession(id).then((session) => { selected = session; void refresh(); }).catch((e) => (error = String(e)));
  }

  export async function focusSearch() {
    sidebarVisible = true;
    await tick();
    searchField?.focus();
    searchField?.select();
  }
  export function toggleSidebar() { context = null; sidebarVisible = !sidebarVisible; }
  export function moveSession(direction: -1 | 1) {
    if (navigationLocked || !sessions.length) return;
    const index = sessions.findIndex((item) => item.id === selected?.id);
    const next = sessions[Math.max(0, Math.min(sessions.length - 1, index + direction))];
    const button = [...sidebar.querySelectorAll<HTMLButtonElement>('button.session')].find((row) => row.dataset.sessionId === next.id);
    if (button) open(next, button);
  }
  function sidebarKeydown(event: KeyboardEvent) {
    if (navigationLocked) return;
    const rows = [...sidebar.querySelectorAll<HTMLButtonElement>('button.session')];
    const index = rows.indexOf(event.target as HTMLButtonElement);
    if (index < 0 || event.metaKey || event.ctrlKey || event.altKey || event.shiftKey || (event.key !== 'ArrowUp' && event.key !== 'ArrowDown')) return;
    event.preventDefault();
    rows[Math.max(0, Math.min(rows.length - 1, index + (event.key === 'ArrowDown' ? 1 : -1)))]?.focus();
  }
  export function confirmDeleteSelected() { if (view === 'history' && selected && canDelete(selected.status)) confirmingDelete = selected.id; }
  export async function copySelectedNote() { if (view === 'history' && selected?.summary && !working(selected.status)) await summaryPanel?.copy(); }
  export function showTab(tab: NoteTab) { if (view === 'history') summaryPanel?.showTab(tab); }
  /** Note-level Undo/Redo for the Edit menu; false when there is nothing to do here. */
  export async function undoNote() { return view === 'history' && !!summaryPanel && await summaryPanel.undo(); }
  export async function redoNote() { return view === 'history' && !!summaryPanel && await summaryPanel.redo(); }
  /** Recovers the open interrupted session, or opens the first one so its page explains recovery. */
  export async function recoverFirst() {
    try {
      if (selected && needsRecovery(selected)) { await recover(selected.id); return; }
      const first = (await listSessions()).find((s) => s.interrupted && s.hasAudio && s.status === 'failed');
      if (first) openSession(first.id);
    } catch (e) { error = String(e); }
  }
  export function refreshSessions() { void refresh(); }

  async function applyProgress(p: SessionProgress) {
    progress[p.sessionId] = p;
    const index = sessions.findIndex((s) => s.id === p.sessionId);
    if (index < 0 || ['done', 'failed', 'cancelled'].includes(p.state)) {
      await refresh();
    } else {
      sessions = sessions.map((s) => s.id === p.sessionId
        ? { ...s, status: p.state, snippet: p.state === 'summarizing' ? 'Summarizing…' : s.snippet }
        : s);
    }
    if (selected?.id === p.sessionId) selected = await getSession(p.sessionId);
  }

  function reportContentCenter() {
    if (!onContentCenterChange || !contentEl) return;
    const rect = contentEl.getBoundingClientRect();
    onContentCenterChange(rect.width > 0 ? rect.left + rect.width / 2 : undefined);
  }

  $effect(() => {
    void sidebarVisible;
    void tick().then(reportContentCenter);
  });

  onMount(() => {
    window.addEventListener('keydown', sidebarKeydown);
    window.addEventListener('resize', reportContentCenter);
    const observer = typeof ResizeObserver !== 'undefined' && contentEl ? new ResizeObserver(reportContentCenter) : null;
    if (observer && contentEl) observer.observe(contentEl);
    reportContentCenter();
    void refresh();
    getPromptList().then((p) => (prompts = p)).catch(() => {});
    const unlisten = onSessionProgress((p) => { void applyProgress(p).catch((e) => (error = String(e))); });
    let heardCapture = false;
    const unlistenCapture = onRecordingState((state) => { heardCapture = true; capture = state; });
    const unlistenLevels = onSessionLevels((level) => { if (level.source === 'mic') micLevel = level; });
    void recordingState().then((state) => { if (!heardCapture) capture = state; }).catch(() => {});
    return () => {
      window.removeEventListener('keydown', sidebarKeydown);
      window.removeEventListener('resize', reportContentCenter);
      observer?.disconnect();
      onContentCenterChange?.(undefined);
      for (const remove of [unlisten, unlistenCapture, unlistenLevels]) void remove.then((fn) => fn(), () => {});
    };
  });

  async function recover(id: string) {
    error = null;
    recovering = true;
    let failure: string | null = null;
    try { await recoverSession(id); }
    catch (e) { failure = String(e); }
    finally {
      recovering = false;
      await refresh();
      if (selected?.id === id) selected = await getSession(id).catch(() => selected);
      // refresh() clears error on success; keep the recovery failure visible.
      if (failure) error = failure;
    }
  }

  async function cancel(id: string) {
    try { await cancelJob(id); await refresh(); if (selected?.id === id) selected = await getSession(id); }
    catch (e) { error = String(e); }
  }

  async function remove(id: string) {
    confirmingDelete = null;
    try { await deleteSession(id); if (selected?.id === id) selected = null; await refresh(); onSessionsChanged?.(); }
    catch (e) { error = String(e); }
  }

  export async function confirmDeleteAll() {
    if (recording || clearing) return;
    clearing = true;
    clearResult = '';
    try {
      const result = await clearAllSessions();
      if (!result) return;
      clearResult = `${result.deleted} deleted; ${result.skipped} skipped`;
      if (!result.skipped) selected = null;
      await refresh();
      const id = selected?.id;
      if (query && id) {
        const session = await getSession(id);
        if (selected?.id === id) selected = session;
      }
      onSessionsChanged?.();
    } catch (e) {
      await refresh();
      onSessionsChanged?.();
      error = String(e);
    } finally {
      clearing = false;
    }
  }

</script>

<svelte:window onclickcapture={(event) => {
  if (contextMenu && !event.composedPath().includes(contextMenu)) context = null;
}} />

<!-- The shell itself is a drag region so the gutter around the inset sidebar still moves the window. -->
<div class="shell" class:sidebar-hidden={!sidebarVisible} data-tauri-drag-region>
  <aside bind:this={sidebar} aria-label="Sidebar" data-tour="sessions" hidden={!sidebarVisible}>
    <div data-tauri-drag-region></div>
    <div class="sidebar" style:--sidebar-selected-fill={$effectiveAppearance.sidebarSelectionFill}>
      <SearchField bind:input={searchField} aria-label="Search sessions" placeholder="Search" value={query} oninput={(e) => { query = e.currentTarget.value; void refresh(); }} />
      <nav aria-label="Main navigation">
        <div class="record-entry">
          <SidebarRow onclick={(e) => onNavigate('record', e.currentTarget)} aria-label="New Recording"
            aria-describedby={recording ? 'sidebar-recording-status' : undefined}
            selected={view === 'record'} disabled={navigationDisabled(navigationLocked, 'record', view)}>
            <span class="record-dot"><RecordDot size={16} /></span>
            <strong>New Recording</strong>
            {#if recording}<time datetime={`PT${elapsed}S`} aria-hidden="true">{elapsedText}</time>{/if}
          </SidebarRow>
          {#if recording}<span id="sidebar-recording-status" class="sr-only">Recording · {elapsedText}</span>{/if}
        </div>
        <SidebarRow onclick={(e) => onNavigate('styles', e.currentTarget)} selected={view === 'styles'}>
          <span class="styles-icon"><Doc size={14} /></span> <strong>Note Styles</strong>
        </SidebarRow>
      </nav>
      <!-- svelte-ignore a11y_no_noninteractive_tabindex (Allow keyboard users to scroll the history.) -->
      <div class="sessions" role="region" aria-label="Session history" tabindex="0">
        {#each groups as group (group.label)}
          {#if group.rows.length}
            <SectionHeader label={group.label} />
            <ul>
              {#each group.rows as item (item.id)}
                {@const event = progress[item.id]}
                {@const title = item.title || new Date(item.createdAt).toLocaleString()}
                {@const date = (group.label === 'Earlier' ? shortDate : shortTime).format(item.createdAt)}
                {@const minutes = item.durationMs === null ? null : Math.round(item.durationMs / 60_000)}
                {@const recoverable = canRecover(item)}
                {@const writing = working(item.status) && item.status !== 'recording'}
                {@const name = [title, date, item.status, item.isSample && 'Sample', recoverable && 'Recover', writing && 'Writing…', item.copiedAt !== null && 'Copied', event?.message].filter(Boolean).join(' ')}
                <!-- svelte-ignore a11y_no_noninteractive_tabindex, a11y_no_noninteractive_element_interactions (Row actions stay keyboard reachable when navigation is disabled.) -->
                <li tabindex={navigationLocked ? 0 : undefined}
                  aria-label={navigationLocked ? `Actions for ${title}` : undefined}
                  aria-keyshortcuts={navigationLocked ? 'Shift+F10' : undefined}
                  oncontextmenu={(e) => openMenu(e, item)}
                  onclick={(e) => { if (e.ctrlKey) openMenu(e, item); }}
                  onkeydown={(e) => { if (e.key === 'ContextMenu' || (e.shiftKey && e.key === 'F10')) openMenu(e, item); }}>
                  <SidebarRow class="session" data-session-id={item.id} aria-label={name}
                    aria-expanded={context?.id === item.id} disabled={navigationLocked}
                    selected={view === 'history' && selected?.id === item.id}
                    onclick={(e) => { if (!e.ctrlKey) open(item, e.currentTarget); }}>
                    <span class="row-copy">
                      <span class="row-title">
                        <strong>{title}</strong>
                        {#if item.isSample}<SampleBadge />{/if}
                        {#if recoverable}<Badge class="recover-badge">Recover</Badge>{/if}
                      </span>
                      <span class="row-status">
                        {#if writing}
                          <span class="writing"><Ring label="Writing note…" value={event?.stepCount ? 100 * event.stepIndex / event.stepCount : 0} /> Writing note…</span>
                        {/if}
                        {#if item.status !== 'done' && (event?.message || item.status === 'failed' || item.status === 'recording')}
                          <span class="status-message">{event?.message || item.status}</span>
                        {:else if !writing}
                          <span class="row-details">
                            {#if group.label === 'Earlier' || !title.startsWith('Session at ') || minutes === null}<time>{date}</time>{#if minutes !== null} · {/if}{/if}
                            {#if minutes !== null}{minutes < 1 ? '<1' : minutes} min{/if}
                          </span>
                        {/if}
                      </span>
                    </span>
                    {#if item.copiedAt !== null}
                      <svg class="copied" width="14" height="14" viewBox="0 0 16 16" role="img" aria-label="Copied">
                        <path d="m3 8 3 3 7-7" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" />
                      </svg>
                    {/if}
                  </SidebarRow>
                </li>
              {/each}
            </ul>
          {/if}
        {/each}
      </div>
      {#if error}
        <Callout tone="error" role="alert">Could not update sidebar: {error} <Button onclick={() => { void refresh(); }}>Retry</Button></Callout>
      {/if}
      {#if clearResult}<Callout role="status">{clearResult}</Callout>{/if}
      <div class="sidebar-footer">
        <Button class="delete-all" disabled={!hasSessions || recording || clearing} onclick={confirmDeleteAll}>
          <Trash size={15} /> Delete All…
        </Button>
      </div>
    </div>
  </aside>
  <div class="content" bind:this={contentEl}>
    {@render toolbar?.()}
    <div class="content-body" class:theme-paper={view !== 'record'}>
      <div class="history-page" hidden={view !== 'history'}>
        {#if selected && confirmingDelete === selected.id}
          {@const id = selected.id}
          <Alert open label="Delete session" message={`Delete “${selected.title}”? Its note, transcript and audio are removed from this Mac.`}
            confirmLabel="Delete Session" destructive onCancel={() => (confirmingDelete = null)} onConfirm={() => remove(id)}>
            {#snippet icon()}<span class="warning"><Warning /></span>{/snippet}
          </Alert>
        {/if}
        {#if selected}
          <!-- Hidden, not unmounted, behind the dialog so Undo line, tab and unsaved note survive Cancel (R12). -->
          <div class="selected-session" hidden={confirmingDelete === selected.id}>
            {#if needsRecovery(selected)}
              {@const id = selected.id}
              <div class="recovery-page">
                <Toolbar label="Session actions">
                  <h1 title={selected.title}>{selected.title}</h1>
                </Toolbar>
                <div class="recovery-body">
                  <p class="recovery-meta">{new Date(selected.createdAt).toLocaleDateString('en-US')} · Stopped unexpectedly</p>
                  <article aria-label="Recover recording">
                    <span class="warning"><Warning size={40} /></span>
                    <h2>This recording stopped unexpectedly.</h2>
                    <p>Scribular quit or your Mac restarted while you were recording. The audio is saved on this Mac. Recover it to get the transcript and note.</p>
                    <div class="recovery-actions">
                      <Button disabled={recovering} onclick={confirmDeleteSelected}>Delete</Button>
                      <Button variant="primary" disabled={recovering || !allows($accessState)} onclick={() => recover(id)}>Recover Recording</Button>
                    </div>
                  </article>
                </div>
              </div>
            {:else}
              <SummaryPanel bind:this={summaryPanel} session={selected} active={view === 'history' && confirmingDelete !== selected.id} management prompts={prompts}
                progress={progress[selected.id]} {summaryModelProgress}
                onUpdate={(s) => { selected = s; void refresh(); }} onCopied={() => { void refresh(); }} />
            {/if}
          </div>
        {:else}
          <div class="empty-history">
            <Toolbar label="Session" />
            <p class="empty-message">Select a session or start a new recording.</p>
          </div>
        {/if}
      </div>
      {@render children?.()}
    </div>
  </div>
  {#if context && contextItem}
    {@const items = menuItems(contextItem, context.confirming)}
    {#if items.length}
      {#key context}
        <div class="context-menu" bind:this={contextMenu} style:left={`clamp(4px, ${context.x}px, 100vw - 12rem)`} style:top={`clamp(4px, ${context.y}px, 100vh - 7rem)`}>
          <Menu label={`Actions for ${contextItem.title || 'session'}`} {items} onDismiss={() => (context = null)} />
        </div>
      {/key}
    {/if}
  {/if}
</div>

<style>
  /* Fill the window while the shared frame still handles the loading and locked screens. */
  .shell { position: absolute; inset: 0; display: grid; grid-template-columns: clamp(164px, 29.5vw, 230px) minmax(0, 1fr); }
  .shell.sidebar-hidden { grid-template-columns: minmax(0, 1fr); }
  .sidebar-hidden .content { --toolbar-leading-space: 96px; }
  /* Inset card sidebar (design: 8px inset, 214px wide, 14px corners) inside the 230px column. */
  aside {
    min-height: 0;
    margin: 8px;
    border-radius: 14px;
    overflow: hidden;
    background: color-mix(in srgb, var(--theme-sidebar) 96%, transparent);
    backdrop-filter: blur(16px);
    box-shadow: inset 0 0 0 .5px var(--theme-separator);
  }
  /* 30px + the 8px inset keeps the search field at its former 46px from the window top. */
  aside:not([hidden]) { display: grid; grid-template-rows: 30px minmax(0, 1fr); }
  .content { display: flex; flex-direction: column; min-width: 0; min-height: 0; }
  .content-body { flex: 1; min-height: 0; overflow: auto; }
  .history-page, .selected-session { height: 100%; }
  .recovery-page, .empty-history { display: flex; flex-direction: column; height: 100%; }
  .recovery-body { flex: 1; min-height: 0; overflow: auto; padding: 12px 16px 16px; }
  .empty-message { margin: 0; padding: 16px; color: var(--theme-secondary-text); }
  .sidebar { box-sizing: border-box; display: flex; flex-direction: column; gap: 4px; height: 100%; padding: 8px; }
  nav { display: grid; grid-template-columns: minmax(0, 1fr); gap: 1px; }
  .sidebar :global(button[aria-current='page']) { background: var(--theme-accent); color: var(--theme-on-accent); }
  .sidebar :global(button.session[aria-current='page']), .record-entry > :global(button[aria-current='page']) {
    background: var(--sidebar-selected-fill); border-color: var(--sidebar-selected-fill);
  }
  .sidebar :global(button.session), nav :global(button) { padding: 5px 9px; border-radius: 8px; }
  nav strong, .row-title strong { font-weight: 500; }
  .styles-icon { display: flex; color: var(--theme-accent); }
  nav :global([aria-current='page'] .styles-icon) { color: inherit; }
  .sessions { flex: 1; overflow-y: auto; min-height: 0; }
  .sidebar-footer { border-top: 1px solid var(--theme-separator); padding-top: 6px; }
  .sidebar-footer :global(.delete-all) {
    display: flex; align-items: center; justify-content: center; gap: 5px; width: 100%;
    padding: 5px 10px; border: 0; border-radius: 8px; font-size: 12px; font-weight: 500;
    color: var(--theme-secondary-text); background: color-mix(in srgb, var(--theme-text) 4%, transparent);
  }
  .sessions :global(header h2) { padding: 12px 10px 4px; font-size: var(--font-size-caption); font-weight: 600; color: var(--theme-secondary-text); }
  ul { padding: 0; margin: 0; list-style: none; }
  li + li { margin-top: 1px; }
  li :global(button.session:disabled) { pointer-events: none; }
  .row-copy { display: grid; grid-template-columns: minmax(0, 1fr); gap: 2px; min-width: 0; flex: 1; }
  .row-title { display: flex; align-items: center; gap: 4px; line-height: 18px; }
  .row-copy strong { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .row-status, .record-entry time { font-size: var(--font-size-caption); color: var(--theme-secondary-text); }
  .row-status { block-size: 15px; line-height: 15px; }
  .row-details, .status-message { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .sidebar :global([aria-current='page'] .row-status),
  .record-entry :global([aria-current='page'] time) {
    color: color-mix(in srgb, var(--theme-on-accent) 88%, var(--sidebar-selected-fill));
  }
  .row-title :global(.recover-badge) {
    color: var(--theme-warning);
    background: color-mix(in srgb, var(--theme-warning) 16%, var(--theme-surface));
  }
  .row-title :global(span:is(.recover-badge, .sample-badge)) { flex: none; padding: 1px 6px; border-radius: 6px; font-size: 10px; line-height: 14px; font-weight: 600; }
  .row-title :global(.sample-badge) { color: var(--theme-secondary-text); background: color-mix(in srgb, var(--theme-text) 8%, var(--theme-surface)); }
  .record-entry :global(button) { white-space: nowrap; }
  @media (max-width: 600px) {
    .record-entry strong { overflow: hidden; text-overflow: ellipsis; }
    aside :global(input[type='search']) { min-width: 0; }
  }
  .record-entry time { margin-inline-start: auto; font-variant-numeric: tabular-nums; }
  .sr-only { position: absolute; width: 1px; height: 1px; overflow: hidden; clip-path: inset(50%); white-space: nowrap; }
  .row-status, .writing { display: flex; align-items: center; gap: 4px; }
  .writing { flex: none; white-space: nowrap; }
  .record-dot { display: flex; color: var(--theme-record); }
  .writing :global(svg) { width: 13px; height: 13px; }
  .sidebar :global(button.session[aria-current='page'] .writing svg) {
    stroke: color-mix(in srgb, var(--theme-on-accent) 55%, var(--sidebar-selected-fill));
  }
  .sidebar :global(button.session[aria-current='page'] .writing svg circle + circle) {
    stroke: var(--theme-on-accent);
  }
  .copied { flex: none; color: var(--theme-switch-on); }
  .sidebar :global([aria-current='page'] .copied) { color: inherit; }
  .context-menu { position: fixed; z-index: 2; min-width: 11rem; padding: 4px; border: 1px solid var(--theme-separator); border-radius: var(--radius-card); background: var(--theme-surface); box-shadow: var(--shadow-popover); }
  article {
    display: flex; flex-direction: column; align-items: center; justify-content: center;
    min-height: 18rem; text-align: center; margin: auto; max-width: 36rem; padding: 1rem;
  }
  article h2 { margin: 12px 0 0; font-size: var(--font-size-page-title); }
  article p, .recovery-meta { color: var(--theme-secondary-text); line-height: 1.5; }
  .recovery-meta { margin: 0 0 12px; }
  .warning { color: var(--theme-warning); }
  .recovery-actions { display: flex; flex-wrap: wrap; justify-content: center; gap: 8px; }
</style>
