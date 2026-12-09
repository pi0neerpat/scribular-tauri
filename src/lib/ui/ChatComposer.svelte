<script lang="ts">
  import IconButton from './IconButton.svelte';

  let { value = $bindable(''), label, placeholder, describedBy, hideValue = false, disabled = false, maxlength, onSend, onStop }: {
    value?: string;
    label: string;
    placeholder?: string;
    describedBy?: string;
    hideValue?: boolean;
    disabled?: boolean;
    maxlength?: number;
    onSend: (text: string) => void;
    onStop?: () => void;
  } = $props();
</script>

<form class:dimmed={disabled && !onStop && !describedBy} class:unavailable={!!describedBy} onsubmit={(event) => {
  event.preventDefault();
  if (!disabled && !onStop && value.trim()) onSend(value.trim());
}}>
  <input bind:value={() => hideValue ? '' : value, (text) => (value = text)}
    aria-label={label} aria-describedby={describedBy} title={describedBy ? placeholder : undefined} {placeholder} {maxlength} disabled={disabled || !!onStop} />
  <IconButton class={onStop || (!disabled && value.trim()) ? 'active' : undefined}
    aria-label={onStop ? 'Stop' : 'Send'} type={onStop ? 'button' : 'submit'}
    disabled={!onStop && (disabled || !value.trim())} onclick={onStop}>
    {#if onStop}
      <span class="stop" aria-hidden="true"></span>
    {:else}
      <span class="arrow" aria-hidden="true"></span>
    {/if}
  </IconButton>
</form>

<style>
  form { display: flex; align-items: center; gap: 4px; border: 1px solid var(--theme-separator); border-radius: 999px; background: var(--theme-surface); padding: 3px; }
  form:has(input:focus-visible) { outline: 2px solid var(--focus-ink, Highlight); }
  input { flex: 1; min-width: 0; border: 0; outline: none; padding-inline-start: 8px; background: transparent; color: var(--theme-text); font-size: var(--font-size-caption); }
  input:focus-visible { outline: none; }
  input::placeholder { color: var(--theme-secondary-text); }
  form.dimmed { opacity: .55; }
  form.unavailable { background: var(--theme-card); }
  form.unavailable input, form.unavailable input::placeholder { opacity: 1; }
  form :global(button) { flex: none; background: var(--theme-separator); }
  form :global(.active) { background: var(--theme-accent); color: var(--theme-on-accent); }
  .stop { width: 8px; height: 8px; border-radius: 1px; background: currentColor; }
  .arrow { position: relative; width: 2px; height: 11px; border-radius: 2px; background: currentColor; }
  .arrow::before { content: ''; position: absolute; top: 0; left: 50%; width: 6px; height: 6px; border: solid currentColor; border-width: 2px 0 0 2px; transform: translateX(-50%) rotate(45deg); }
</style>
