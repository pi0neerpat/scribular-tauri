<script lang="ts">
  import { onMount, tick } from 'svelte';
  import {
    createPrompt,
    deletePrompt,
    duplicatePrompt,
    getPromptList,
    setPromptVisibility,
    openSettings,
    openExternalLink,
    retrySummaryModel,
    updatePrompt,
  } from '../api';
  import type { Prompt } from '../types/Prompt';
  import type { PromptList } from '../types/PromptList';
  import NoteStyleEditor from './NoteStyleEditor.svelte';
  import CoachEntry from './CoachEntry.svelte';
  import StyleVisibility from './StyleVisibility.svelte';
  import LicenseGate from './LicenseGate.svelte';
  import { Badge, Button, Callout, Card, Doc, LicenseCard, SectionHeader, Sparkles } from '../ui';
  import Warning from '../ui/icons/Warning.svelte';
  import { accessState, allows, deniedReason, PRICING_URL } from '../license';
  import { getCoachContext } from '../coach-context';

  const coach = getCoachContext();
  const availability = $derived(coach?.availability() ?? null);

  // `openId` of a new style not yet saved.
  const DRAFT = '';

  let list = $state<PromptList | null>(null);
  let openId = $state<string | null>(null);
  let name = $state('');
  let text = $state('');
  let showInStyleMenu = $state(true);
  let detachDecision = $state<((allow: boolean) => void) | null>(null);
  // The action waiting on the discard dialog.
  let pending = $state<(() => void) | null>(null);
  let deleting = $state<Prompt | null>(null);
  let error = $state<string | null>(null);
  let saving = $state(false);
  let retrying = $state(false);
  let retryError = $state(false);
  let dialogElement = $state<HTMLDivElement | undefined>();
  let dialogOpener = $state<HTMLElement | null>(null);
  let dialogFallback = $state<HTMLElement | null>(null);
  let heading = $state<HTMLHeadingElement>();

  let open = $derived(list?.prompts.find((p) => p.id === openId) ?? null);
  let dirty = $derived(
    openId !== null && !open?.isDefault && (name !== (open?.name ?? '') || text !== (open?.text ?? '') || showInStyleMenu !== (open?.showInStyleMenu ?? true)),
  );
  let groups = $derived<[string, Prompt[]][]>([
    ['Custom', list?.prompts.filter((p) => !p.isDefault) ?? []],
    ['Built-in', list?.prompts.filter((p) => p.isDefault) ?? []],
  ]);

  onMount(() => { void call(getPromptList, false); });

  $effect(() => {
    const updated = coach?.styles();
    if (updated) list = updated;
  });

  $effect(() => {
    if (pending || deleting || detachDecision) {
      const selector = pending && saving && !detachDecision ? '[data-dialog-save]' : '[data-dialog-initial-focus]';
      void tick().then(() => dialogElement?.querySelector<HTMLElement>(selector)?.focus());
    } else if (dialogOpener) {
      const opener = dialogOpener;
      const fallback = dialogFallback;
      dialogOpener = null;
      dialogFallback = null;
      void tick().then(() => {
        if (opener.isConnected) opener.focus();
        else fallback?.focus();
      });
    }
  });

  async function call(fn: () => Promise<PromptList>, broadcast = true): Promise<boolean> {
    try {
      list = await fn();
      if (broadcast) coach?.updateStyles(list);
      error = null;
      return true;
    } catch (e) {
      error = String(e);
      return false;
    }
  }

  $effect(() => {
    availability;
    retryError = false;
  });

  async function retrySummaries() {
    const requested = availability;
    retrying = true;
    retryError = false;
    try { await retrySummaryModel(); }
    catch { if (availability === requested) retryError = true; }
    finally { retrying = false; }
  }

  function edit(id: string | null) {
    const p = list?.prompts.find((x) => x.id === id);
    openId = id;
    name = p?.name ?? '';
    text = p?.text ?? '';
    showInStyleMenu = p?.showInStyleMenu ?? true;
  }

  function guard(action: () => void, opener = document.activeElement) {
    if (dirty) {
      dialogOpener = opener instanceof HTMLElement ? opener : null;
      pending = action;
    }
    else action();
  }

  export function requestLeave(action: () => void, opener?: HTMLElement) {
    guard(action, opener);
  }

  export function focusHeading() {
    heading?.focus();
  }

  export function newBlank() { if (allows($accessState)) guard(() => { edit(DRAFT); void tick().then(() => document.querySelector<HTMLElement>('[data-style-name]')?.focus()); }); }

  let savePromise: Promise<boolean> | null = null;

  function save(): Promise<boolean> {
    if (savePromise) return savePromise;
    if (!allows($accessState)) return Promise.resolve(false);
    saving = true;
    savePromise = (async () => {
      try {
        if (openId === DRAFT) {
          if (!(await call(() => createPrompt(name, text, showInStyleMenu)))) return false;
          edit(list!.createdId);
          return true;
        }
        const id = openId!;
        const detaches = !!open?.styleSpec && text !== open.text;
        if (detaches && !(await new Promise<boolean>((resolve) => (detachDecision = resolve)))) return false;
        if (!(await call(() => updatePrompt(id, name, text, showInStyleMenu, detaches)))) return false;
        edit(id);
        return true;
      } finally {
        saving = false;
        savePromise = null;
      }
    })();
    return savePromise;
  }

  async function duplicate(id: string) {
    if (await call(() => duplicatePrompt(id))) edit(list!.createdId);
  }

  async function confirmDelete(id: string) {
    const fallback = dialogFallback;
    deleting = null;
    const deleted = await call(() => deletePrompt(id));
    if (deleted && openId === id) edit(null);
    if (deleted && fallback?.isConnected) {
      await tick();
      fallback.focus();
    }
  }

  async function resolve(choice: 'save' | 'discard' | 'cancel') {
    const action = pending;
    if (choice === 'cancel') { pending = null; return; }
    if (choice === 'save' && !(await save())) return;
    if (choice === 'discard') edit(open?.id ?? null);
    pending = null;
    const opener = dialogOpener;
    dialogOpener = null;
    if (opener?.isConnected) opener.focus();
    action?.();
  }

  function confirmDetach(allow: boolean) {
    const resolve = detachDecision;
    detachDecision = null;
    resolve?.(allow);
    if (!pending) void tick().then(() => document.querySelector<HTMLElement>('[data-save-style]')?.focus());
  }

  function toggleVisibility(p: Prompt, value: boolean) {
    if (p.id === openId && dirty) {
      showInStyleMenu = value;
      return;
    }
    void call(() => setPromptVisibility(p.id, value)).then((ok) => {
      if (ok && p.id === openId) showInStyleMenu = value;
    });
  }

  function dialogKeydown(event: KeyboardEvent) {
    if (event.key === 'Escape') {
      if (detachDecision) confirmDetach(false);
      else if (pending) void resolve('cancel');
      else deleting = null;
    } else if (event.key === 'Tab') {
      const buttons = [...(dialogElement?.querySelectorAll<HTMLButtonElement>('button:not(:disabled)') ?? [])];
      const first = buttons[0];
      const last = buttons.at(-1);
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last?.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first?.focus();
      }
    }
  }
</script>

<section class="styles-page theme-paper">
  <div inert={!!(pending || deleting || detachDecision)}>
    <SectionHeader label="Note Styles" level="h1" bind:heading>
      {#if list}
        <div class="actions">
          <Button data-new-blank-style disabled={!allows($accessState)} onclick={(event) => guard(() => edit(DRAFT), event.currentTarget)}>New Blank Style</Button>
          {#if coach}
            <CoachEntry {availability} label="New from Example Note…" variant="primary" icon="plus" onOpen={(opener) => coach.open({}, opener)} />
          {/if}
        </div>
      {/if}
    </SectionHeader>
    <p class="intro">Choose a style from the style menu on New Recording. Styles with “Show in style menu” switched on appear in each note’s style menu.</p>

    {#if $accessState?.kind === 'licenseLapsed'}
      <Callout role="alert">
        <div class="banner">
          <LicenseCard />
          <p><strong>{deniedReason($accessState)}</strong> You can still view your sessions and notes. Recording, rewriting notes and changing note styles are unavailable while your licence is unverified.</p>
          <div class="actions">
            <Button data-renew-license onclick={() => void openSettings('License').catch((e) => (error = String(e)))}>Enter License…</Button>
            <Button variant="primary" onclick={() => void openExternalLink(PRICING_URL).catch((e) => (error = String(e)))}>Buy</Button>
          </div>
        </div>
      </Callout>
    {:else}
      <LicenseGate access={$accessState} onEnter={() => { void openSettings('License').catch((e) => (error = String(e))); }} showWarning={false} />
    {/if}
    {#if allows($accessState) && (availability?.reason === 'unsupported' || availability?.reason === 'loadFailed')}
      <Callout tone="warning" role="status">
        <div class="banner">
          <Warning />
          <p><strong>{availability.reason === 'unsupported' ? 'Summaries aren’t available on this Mac.' : 'Summaries couldn’t load.'}</strong> Recording and transcription still work.</p>
          {#if availability.retry === 'tryAgain'}<Button disabled={retrying} onclick={retrySummaries}>Try Again</Button>{/if}
        </div>
        {#if retryError}<p role="alert">Couldn’t try again. Please try in a moment.</p>{/if}
      </Callout>
    {/if}

    {#if list}
      {#if coach && !groups[0][1].length}
        <aside class="invitation">
          <span class="sparkle"><Sparkles size={20} /></span>
          <div>
            <h3>Make notes that look like yours</h3>
            <p>Paste a note you already like. Scribular learns its sections, length and voice, then shows you a practice note before anything changes. Everything stays on this Mac.</p>
            <div class="actions">
              <CoachEntry {availability} variant="primary" onOpen={(opener) => coach.open({}, opener)} />
              <CoachEntry {availability} label="Use a Sample Note" onOpen={(opener) => coach.open({ samples: true }, opener)} />
            </div>
          </div>
        </aside>
      {/if}
      {#if openId === DRAFT}
        <NoteStyleEditor bind:name bind:text bind:showInStyleMenu showVisibility readonly={!allows($accessState)} {dirty} {saving} onSave={save} />
      {/if}
      {#each groups as [heading, prompts] (heading)}
        {#if prompts.length}
          <div class="group-heading">
            <h3>{heading}</h3>
            <span>Show in style menu</span>
          </div>
          <Card>
            <ul>
              {#each prompts as p (p.id)}
                <li>
                  <div class="style-row" class:coached={!!p.styleSpec && !!coach && !p.isDefault}>
                    <div class="style-copy">
                      <div class="style-name">
                        <strong>{p.name}</strong>
                        {#if p.styleSpec}<Badge tone="blue">Made with the coach</Badge>{:else if p.isDefault}<Badge>Built-in</Badge>{/if}
                      </div>
                      {#if p.description}<p title={p.description}>{p.description}</p>{/if}
                    </div>
                    <div class="actions">
                      <Button aria-label={`${p.isDefault || !allows($accessState) ? 'View' : 'Edit'} ${p.name}`} aria-expanded={openId === p.id} onclick={(event) => guard(() => edit(openId === p.id ? null : p.id), event.currentTarget)}>
                        {p.isDefault || !allows($accessState) ? 'View' : 'Edit'}
                      </Button>
                      {#if coach && p.styleSpec && !p.isDefault}
                        <CoachEntry {availability} label="Adjust with the Coach…" icon="sparkles" onOpen={(opener) => coach.open({ styleId: p.id }, opener)} />
                      {/if}
                    </div>
                    <StyleVisibility checked={p.id === openId ? showInStyleMenu : p.showInStyleMenu} disabled={!allows($accessState) || saving} label={`Show ${p.name} in style menu`} onChange={(value) => toggleVisibility(p, value)} />
                  </div>
                  {#if openId === p.id}
                    <NoteStyleEditor
                      bind:name
                      bind:text
                      bind:showInStyleMenu
                      readonly={p.isDefault || !allows($accessState)}
                      {dirty}
                      {saving}
                      onSave={save}
                      onDuplicate={allows($accessState) ? (opener) => guard(() => duplicate(p.id), opener) : undefined}
                      onDelete={p.isDefault ? undefined : (opener) => guard(() => {
                        dialogOpener = opener.closest('li')?.querySelector<HTMLElement>('button[aria-expanded]') ?? opener;
                        dialogFallback = opener.closest('section')?.querySelector<HTMLElement>('[data-new-blank-style]:enabled, [data-renew-license]') ?? null;
                        edit(null);
                        deleting = p;
                      }, opener)}
                    />
                  {/if}
                </li>
              {/each}
            </ul>
          </Card>
        {/if}
      {/each}
    {/if}
  </div>
  {#if detachDecision}
    <div class="veil" bind:this={dialogElement} role="dialog" aria-modal="true" aria-label={`Edit “${open?.name}” by hand?`} tabindex="-1" onkeydown={dialogKeydown}>
      <div class="alert-card">
        <span class="alert-icon"><Doc size={22} /></span>
        <h3>Edit “{open?.name}” by hand?</h3>
        <p>This style was made with the coach. If you change its text yourself, it becomes a normal custom style and “Adjust with the Coach” goes away. It keeps working for your notes either way.</p>
        <Button variant="primary" onclick={() => confirmDetach(true)}>Edit by Hand</Button>
        <Button onclick={() => confirmDetach(false)} data-dialog-initial-focus>Cancel</Button>
      </div>
    </div>
  {:else if pending}
    <div class="veil" bind:this={dialogElement} role="dialog" aria-modal="true" aria-label="Discard changes?" tabindex="-1" onkeydown={dialogKeydown}>
      <div class="alert-card">
        <span class="alert-icon"><Doc size={22} /></span>
        <h3>Discard changes?</h3>
        <Button variant="primary" onclick={() => resolve('save')} disabled={!allows($accessState)} data-dialog-save>Save</Button>
        <Button onclick={() => resolve('discard')} disabled={saving}>Discard</Button>
        <Button onclick={() => resolve('cancel')} disabled={saving} data-dialog-initial-focus>Cancel</Button>
      </div>
    </div>
  {/if}
  {#if deleting}
    {@const target = deleting}
    <div class="veil" bind:this={dialogElement} role="dialog" aria-modal="true" aria-label="Delete style" tabindex="-1" onkeydown={dialogKeydown}>
      <div class="alert-card">
        <span class="alert-icon"><Doc size={22} /></span>
        <h3>Delete “{target.name}”?</h3>
        <p>This cannot be undone.</p>
        <Button variant="destructive" onclick={() => confirmDelete(target.id)}>Delete</Button>
        <Button onclick={() => (deleting = null)} data-dialog-initial-focus>Cancel</Button>
      </div>
    </div>
  {/if}
  {#if error}<p role="alert">{error}</p>{/if}
</section>


<style>
  .styles-page { padding: 12px 16px; }
  .styles-page :global(header) { flex-wrap: wrap; }
  .styles-page :global(header h2) { flex: none; }
  .intro { color: var(--theme-secondary-text); margin: 12px 0; }
  .actions, .banner, .style-name { display: flex; flex-wrap: wrap; align-items: center; gap: 6px; }
  .banner p { margin: 0; flex: 1 1 12rem; }
  .group-heading { display: flex; justify-content: space-between; align-items: baseline; gap: 8px; margin: 16px 10px 5px; color: var(--theme-secondary-text); font-size: var(--font-size-caption); }
  .group-heading h3 { margin: 0; font-size: inherit; }
  ul { list-style: none; margin: 0; padding: 0; }
  li { padding: 8px 10px; container-type: inline-size; }
  li + li { border-top: 1px solid var(--theme-separator); }
  .style-row { display: flex; align-items: center; gap: 10px; }
  .style-copy { flex: 1; min-width: 0; }
  .style-name strong { min-width: 0; overflow-wrap: anywhere; }
  .style-name :global(span) { white-space: nowrap; }
  @container (max-width: 380px) {
    .style-row.coached { flex-wrap: wrap; }
    .coached .style-copy { flex-basis: 100%; }
    .coached .actions { margin-inline-end: auto; }
  }
  .style-copy p { color: var(--theme-secondary-text); margin: 1px 0 0; overflow: hidden; white-space: nowrap; text-overflow: ellipsis; }
  .style-row + :global(.editor) { margin-top: 8px; }
  .invitation { display: flex; gap: 10px; margin-block: 12px; padding: 14px; background: color-mix(in srgb, var(--theme-info) 10%, var(--theme-surface)); border: 1px solid color-mix(in srgb, var(--theme-info) 20%, var(--theme-surface)); border-radius: var(--radius-card); }
  .invitation h3 { margin: 0; font-size: var(--font-size-title); }
  .invitation p { margin: 4px 0 10px; }
  .sparkle { color: var(--theme-info); }
  .styles-page .veil { position: fixed; inset: 0; z-index: 3; display: grid; place-items: center; background: var(--theme-scrim); }
  .alert-card { display: grid; gap: 7px; width: min(230px, calc(100vw - 54px)); padding: 16px; border-radius: var(--radius-sheet); background: var(--theme-surface); color: var(--theme-text); text-align: center; box-shadow: var(--shadow-sheet); }
  .alert-icon { display: grid; place-items: center; margin-inline: auto; width: 44px; height: 44px; border-radius: var(--radius-card); background: var(--theme-accent); color: var(--theme-on-accent); }
  .alert-card h3, .alert-card p { margin: 0; }
  .alert-card p { margin-bottom: 5px; color: var(--theme-secondary-text); }
</style>
