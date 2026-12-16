<script lang="ts">
  import { Button } from '../ui';

  // Inline editor for one style. Built-ins are read-only.
  let {
    name = $bindable(),
    text = $bindable(),
    readonly,
    dirty,
    saving = false,
    onSave,
    onDuplicate,
    onDelete,
  }: {
    name: string;
    text: string;
    readonly: boolean;
    dirty: boolean;
    saving?: boolean;
    onSave: () => void;
    onDuplicate?: (opener: HTMLElement) => void;
    onDelete?: (opener: HTMLElement) => void;
  } = $props();
</script>

<div class="editor" role="group" aria-label="Note style editor">
  <label>Name <input data-style-name bind:value={name} {readonly} /></label>
  <label>Note Style Text <textarea bind:value={text} {readonly} rows="10"></textarea></label>
  <div class="actions">
    {#if readonly}
      {#if onDuplicate}<Button onclick={(event) => onDuplicate(event.currentTarget)}>Duplicate to edit</Button>{/if}
    {:else}
      <Button variant="primary" data-save-style onclick={onSave} disabled={!dirty || !text.trim() || saving}>Save</Button>
      {#if dirty}<span>Unsaved changes</span>{/if}
    {/if}
    {#if onDelete}<Button variant="destructive" onclick={(event) => onDelete(event.currentTarget)}>Delete</Button>{/if}
  </div>
</div>

<style>
  .editor { display: grid; gap: 10px; padding: 14px; border: 1px solid var(--theme-separator); border-radius: var(--radius-card); background: var(--theme-card); }
  label { display: grid; gap: 4px; color: var(--theme-secondary-text); }
  input, textarea { box-sizing: border-box; width: 100%; border: 1px solid var(--theme-separator); border-radius: var(--radius-control); padding: 7px 9px; background: var(--theme-surface); color: var(--theme-text); }
  textarea { resize: vertical; }
  .actions { display: flex; align-items: center; gap: 8px; color: var(--theme-secondary-text); }
</style>
