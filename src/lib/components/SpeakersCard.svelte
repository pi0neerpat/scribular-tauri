<script lang="ts" module>
  // R14: unsaved speaker choices survive closing and reopening the session (per app run).
  const drafts = new Map<string, Record<string, string>>();
</script>

<script lang="ts">
  import { onDestroy, tick, untrack, type Snippet } from 'svelte';
  import { Button, SegmentedControl } from '../ui';
  import { confirmSpeakerLabels, getSession, skipDiarization, updateSpeakerMap } from '../api';
  import type { Session } from '../types/Session';
  import { accessState, allows } from '../license';
  type SpeakerMap = Record<string, string>;

  // part='transcript' renders only the speaker-labelled transcript (Transcript tab).
  let { session: incoming, onUpdate, part = 'controls', header }: {
    session: Session; onUpdate?: (session: Session) => void; part?: 'controls' | 'transcript';
    header?: Snippet<[Snippet]>;
  } = $props();
  let current = $state<Session | null>(null);
  let overrides = $state<SpeakerMap | null>(null);
  let editing = $state(false);
  let other = $state<string[]>([]);
  let card = $state<HTMLElement>();
  const titleId = $props.id();
  const choices = [{ label: 'Me', value: 'You' }, { label: 'Client', value: 'Client' }, { label: 'Other…', value: 'other' }];
  let addingLater = $state(false);
  let busy = $state(false);
  let error = $state<string | null>(null);
  let disposed = false;
  onDestroy(() => { disposed = true; });
  $effect(() => {
    if (untrack(() => current?.id) !== incoming.id) { other = []; addingLater = false; }
    current = incoming;
    overrides = drafts.get(incoming.id) ?? null;
    editing = incoming.diarizationState === 'pending' || (overrides !== null && incoming.diarizationState === 'confirmed');
  });
  const writable = $derived(allows($accessState));
  let session = $derived(current ?? incoming);
  let names = $derived(overrides ?? session.speakerMap ?? {});
  let speakers = $derived(Object.entries(names));

  // Mirrors the backend's default_speaker_map: SPEAKER_0 starts as "Speaker 1".
  function defaultName(id: string) {
    const n = Number(id.replace(/^SPEAKER_/, ''));
    return `Speaker ${Number.isInteger(n) ? n + 1 : 1}`;
  }

  function quote(raw: string | null, id: string) {
    const line = raw?.split('\n').find((row) => row.startsWith(`${id}:`));
    return line?.slice(id.length + 1).trim().slice(0, 100) ?? '';
  }

  function colorIndex(line: string) {
    const name = line.slice(0, line.indexOf(':'));
    return Math.max(0, Object.values(session.speakerMap ?? {}).indexOf(name)) % 5;
  }

  function setName(id: string, name: string) {
    overrides = { ...names, [id]: name };
    drafts.set(session.id, overrides);
  }

  async function choose(id: string, choice: string | undefined) {
    if (choice === 'other') {
      if (!other.includes(id)) other = [...other, id];
      await tick();
      Array.from(card?.querySelectorAll<HTMLInputElement>('input[data-speaker]') ?? []).find((input) => input.getAttribute('data-speaker') === id)?.focus();
    } else if (choice) {
      other = other.filter((speaker) => speaker !== id);
      setName(id, choice);
    }
  }

  async function refresh() {
    const id = session.id;
    const updated = await getSession(id);
    if (updated && !disposed && incoming.id === id) {
      current = updated;
      overrides = null;
      drafts.delete(id);
      addingLater = false;
      other = [];
      onUpdate?.(updated);
    }
  }

  async function confirm() {
    busy = true;
    try {
      await confirmSpeakerLabels(session.id, names);
      editing = false;
      await refresh();
    } catch (e) { error = String(e); }
    finally { busy = false; }
  }

  async function skip() {
    busy = true;
    try { await skipDiarization(session.id); await refresh(); }
    catch (e) { error = String(e); }
    finally { busy = false; }
  }

  /** Names apply only on Done (R14). */
  async function done() {
    if (!overrides) { editing = false; other = []; return; }
    busy = true;
    try { await updateSpeakerMap(session.id, names); editing = false; await refresh(); }
    catch (e) { error = String(e); }
    finally { busy = false; }
  }
</script>

{#if part === 'controls'}
  {@const canEdit = session.diarizationState === 'confirmed' && !editing}
  {#if session.rawTranscript && !canEdit && (session.diarizationState === 'pending' || editing)}
    {@const locked = session.diarizationState !== 'pending' && !writable}
    {@const pending = session.diarizationState === 'pending' || addingLater}
    <section bind:this={card} aria-labelledby={titleId}>
      <h2 id={titleId}>Who's who?</h2>
      <p class="instructions">Scribular heard {speakers.length} {speakers.length === 1 ? 'voice' : 'voices'}. Pick who said each line so the note and transcript use the right names.</p>
      {#each speakers as [id, name], i (id)}
        {@const custom = name !== 'You' && name !== 'Client'}
        {@const naming = other.includes(id) || (custom && session.diarizationState === 'confirmed')}
        <div class="speaker">
          <strong>Voice {i + 1}</strong>
          <q>{quote(session.rawTranscript, id)}</q>
          <SegmentedControl label={`Voice ${i + 1}`} options={choices} disabled={locked}
            bind:value={() => naming ? 'other' : custom ? undefined : name,
              (value) => void choose(id, value)} />
          {#if naming}
            <label>{id}<input data-speaker={id} value={name} disabled={locked} oninput={(event) => setName(id, event.currentTarget.value)} /></label>
          {:else if custom && name !== id && name !== defaultName(id)}
            <!-- Unedited default labels ("Speaker 1") repeat the voice number, so only show names the user typed. -->
            <span class="speaker-name">{name}</span>
          {/if}
        </div>
      {/each}
      <div class="speaker-actions">
        {#if pending}
          <Button class="skip" onclick={skip} disabled={busy || locked}>Skip</Button>
          <Button variant="primary" onclick={confirm} disabled={busy || locked}>Done</Button>
        {:else}
          <Button variant="primary" onclick={done} disabled={busy || locked}>Done</Button>
        {/if}
      </div>
    </section>
  {/if}
  {#snippet speakerLink()}
    {#if session.rawTranscript && canEdit}
      <Button variant="link" class="edit-speakers" onclick={() => (editing = true)} disabled={!writable}>Edit Speakers…</Button>
    {:else if session.rawTranscript && session.diarizationState === 'skipped' && !addingLater}
      <Button variant="link" class="edit-speakers" disabled={!writable} onclick={() => { addingLater = true; editing = true; }}>Add speakers</Button>
    {/if}
  {/snippet}
  {#if header}{@render header(speakerLink)}{:else}{@render speakerLink()}{/if}
{:else if session.diarizationState === 'confirmed' && session.transcript}
  <div class="transcript" aria-label="Speaker-labelled transcript">
    {#each session.transcript.split('\n') as line, i (i)}
      <p class="color-{colorIndex(line)}">{line}</p>
    {/each}
  </div>
{/if}
{#if error}<p role="alert">{error}</p>{/if}

<style>
  section {
    margin-block: 12px; padding: 12px; border: 1px solid var(--theme-separator);
    border-radius: var(--radius-card); background: var(--theme-surface); color: var(--theme-text);
  }
  h2 { margin: 0; font-size: var(--font-size-headline); }
  .instructions { margin: 4px 0 8px; color: var(--theme-secondary-text); }
  .speaker { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; padding-block: 8px; border-bottom: 1px solid var(--theme-separator); }
  .speaker strong, .speaker :global(fieldset) { flex: none; }
  .speaker q { flex: 1 1 0; min-width: 0; font-style: italic; overflow-wrap: anywhere; }
  .speaker label { display: flex; flex: 1 1 100%; align-items: center; gap: 8px; }
  .speaker-name { flex-basis: 100%; color: var(--theme-secondary-text); font-size: var(--font-size-caption); }
  .speaker-actions { display: flex; justify-content: flex-end; gap: 8px; margin-top: 8px; }
  .speaker-actions :global(.skip) { background: transparent; color: var(--theme-secondary-text); }
  .color-0 { --speaker-ink: var(--theme-accent); }
  .color-1 { --speaker-ink: var(--theme-danger); }
  .color-2 { --speaker-ink: var(--theme-switch-on); }
  .color-3 { --speaker-ink: var(--theme-warning); }
  .color-4 { --speaker-ink: var(--theme-info); }
  .transcript p {
    border-inline-start: 3px solid var(--speaker-ink);
    padding-inline: calc(var(--session-content-inset, 8px) - 3px) var(--session-content-inset, 8px);
    white-space: pre-wrap; overflow-wrap: anywhere;
  }
</style>
