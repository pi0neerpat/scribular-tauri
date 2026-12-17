<script lang="ts">
  import { Button, ChevronDown, Doc, Popover } from '../ui';
  import { getCoachContext } from '../coach-context';
  import CoachEntry from './CoachEntry.svelte';
  import type { Snippet } from 'svelte';
  import type { Prompt } from '../types/Prompt';

  let {
    prompts,
    selectedId,
    label = 'Note style',
    disabled = false,
    onSelect,
    coachEntry,
  }: {
    prompts: Prompt[];
    selectedId: string | null;
    label?: string;
    disabled?: boolean;
    onSelect: (id: string) => void;
    coachEntry?: Snippet;
  } = $props();

  let shown = $derived(prompts.filter((p) => p.showInStyleMenu));
  let selected = $derived(prompts.find((p) => p.id === selectedId));
  const coach = getCoachContext();
  let summary = $state<HTMLElement>();
  let expanded = $state(false);

  function dismiss(restoreFocus = false) {
    if (restoreFocus) summary?.focus();
    expanded = false;
  }

  function closeOnBlur(event: FocusEvent) {
    if (event.relatedTarget instanceof Node &&
      !(event.currentTarget as HTMLElement).contains(event.relatedTarget) &&
      !document.querySelector('dialog[open]')) dismiss();
  }
</script>

{#if coachEntry}
  <!-- svelte-ignore a11y_no_noninteractive_element_interactions (the disclosure handles Escape while focus is in its content) -->
  <details bind:open={expanded}
    onkeydown={(event) => {
      if (expanded && event.key === 'Escape') {
        event.preventDefault();
        event.stopPropagation();
        dismiss(true);
      }
    }}
    onfocusout={closeOnBlur}>
    <summary bind:this={summary} aria-label={label + (selected ? ` · ${selected.name}` : '')}>
      <Doc size={14} /> <span>{selected?.name ?? label}</span> <ChevronDown size={14} />
    </summary>
    <Popover open class="style-options">
      <div class="choices">
        <span class="menu-caption">Rewrite this note as</span>
        {#each shown as prompt (prompt.id)}
          <Button disabled={disabled} aria-current={selectedId === prompt.id ? 'true' : undefined}
            onclick={() => { dismiss(true); onSelect(prompt.id); }}>
            <span class="check" aria-hidden="true"></span>{prompt.name}
          </Button>
        {/each}
        <div class="coach-actions">
          {#if coach && selected?.styleSpec}
            {@const style = selected}
            <CoachEntry availability={coach.availability()} label={`Adjust “${style.name}” with the Coach…`} icon="sparkles"
              onOpen={(opener) => coach.open({ styleId: style.id }, opener)} />
          {/if}
          {@render coachEntry()}
        </div>
        {#if coach?.openStyles}
          <div class="manage">
            <Button onclick={() => { dismiss(true); if (summary) coach.openStyles?.(summary); }}>Manage Note Styles…</Button>
          </div>
        {/if}
      </div>
    </Popover>
  </details>
{:else}
  <label class="native-picker">
    <span>{label}</span>
    <span class="select-pill">
      <Doc size={14} />
      <select value={selectedId} {disabled} onchange={(e) => onSelect(e.currentTarget.value)}>
        {#if !shown.some((p) => p.id === selectedId)}
          <option value={selectedId ?? ''} disabled>{selected?.name ?? 'Choose a style'}</option>
        {/if}
        {#each shown as prompt (prompt.id)}
          <option value={prompt.id}>{prompt.name}</option>
        {/each}
      </select>
      <ChevronDown size={14} />
    </span>
  </label>
{/if}

<style>
  details { display: inline-block; max-width: 100%; position: relative; vertical-align: top; }
  summary, .select-pill { display: inline-flex; align-items: center; gap: 5px; border-radius: 999px; background: var(--theme-card); color: var(--theme-text); }
  summary { box-sizing: border-box; cursor: pointer; min-height: var(--control-height); max-width: 100%; padding: 0 8px; }
  summary span { min-width: 0; overflow: hidden; white-space: nowrap; text-overflow: ellipsis; }
  summary :global(svg) { flex: none; }
  summary::-webkit-details-marker { display: none; }
  .native-picker { display: inline-flex; max-width: 100%; align-items: center; gap: 6px; white-space: nowrap; }
  .native-picker > span:first-child { flex: none; }
  .select-pill { display: inline-grid; min-width: 0; max-width: 100%; grid-template-columns: minmax(0, max-content); }
  .select-pill > :global(*) { grid-area: 1 / 1; }
  .select-pill :global(svg) { pointer-events: none; z-index: 1; }
  .select-pill :global(svg:first-child) { justify-self: start; margin-inline-start: 8px; }
  .select-pill :global(svg:last-child) { justify-self: end; margin-inline-end: 8px; }
  .native-picker .select-pill select { appearance: none; min-width: 0; border: 0; border-radius: 999px; padding: 2px 26px; min-height: var(--control-height); background: transparent; color: inherit; text-overflow: ellipsis; }
  details :global(.style-options) { inset-inline: auto 0; }
  details :global(.style-options::before) { inset-inline: auto 12px; }
  .choices, .coach-actions, .manage { display: grid; }
  .menu-caption { color: var(--theme-secondary-text); font-size: var(--font-size-caption); padding: 3px 8px; }
  .coach-actions, .manage { border-top: 1px solid var(--theme-separator); margin-top: 3px; padding-top: 3px; }
  .choices :global(button) { display: flex; width: 100%; align-items: center; gap: 6px; border-radius: var(--radius-control); padding-inline: 8px; background: transparent; text-align: start; }
  .choices :global(button:hover), .choices :global(button:focus-visible) { background: var(--theme-selected-bg); }
  .coach-actions :global(.coach-entry-description) {
    position: static; display: block; width: auto; max-width: 17rem; height: auto; clip-path: none;
    padding: 0 8px 4px; color: var(--theme-secondary-text); font-size: var(--font-size-caption);
  }
  .check { width: 10px; flex: none; }
  :global(button[aria-current="true"]) .check::before { content: "✓"; }
</style>
