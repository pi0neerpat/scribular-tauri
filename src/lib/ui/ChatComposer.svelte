<script lang="ts">
  import { on } from 'svelte/events';
  import type { CoachVoiceState } from '../coach-voice.svelte';
  import IconButton from './IconButton.svelte';
  import Mic from './icons/Mic.svelte';
  import Spinner from './Spinner.svelte';
  import VoiceWaveform from './VoiceWaveform.svelte';

  let { value = $bindable(''), label, placeholder, describedBy, hideValue = false, disabled = false, maxlength, onSend, onStop, oninput,
    voiceState = 'idle', voiceBars, voiceDisabled = false, voiceError, onVoiceToggle, onVoiceCancel }: {
    value?: string;
    label: string;
    placeholder?: string;
    describedBy?: string;
    hideValue?: boolean;
    disabled?: boolean;
    maxlength?: number;
    onSend: (text: string) => void;
    onStop?: () => void;
    oninput?: () => void;
    voiceState?: CoachVoiceState;
    voiceBars?: readonly number[];
    voiceDisabled?: boolean;
    voiceError?: string | null;
    onVoiceToggle?: () => void;
    onVoiceCancel?: () => void;
  } = $props();

  const voiceActive = $derived(voiceState !== 'idle');
  const transcribing = $derived(voiceState === 'transcribing');
  const micLabel = $derived(transcribing ? 'Transcribing…' : voiceActive ? 'Stop dictating' : 'Dictate message');
  const canSend = $derived(!disabled && !onStop && !voiceActive && !!value.trim());
  let form = $state<HTMLFormElement>();
  let input = $state<HTMLInputElement>();
  let wasVoiceActive = false;

  $effect(() => {
    if (transcribing) form?.focus();
    if (wasVoiceActive && !voiceActive && !disabled && !onStop) input?.focus();
    wasVoiceActive = voiceActive;
  });

  $effect(() => {
    if (form && onVoiceCancel) return on(form, 'keydown', cancelVoice);
  });

  function cancelVoice(event: KeyboardEvent) {
    if (event.key !== 'Escape' || !voiceActive || !onVoiceCancel) return;
    event.preventDefault();
    event.stopPropagation();
    onVoiceCancel();
  }
</script>

<div class="chat-composer">
  <form bind:this={form} tabindex="-1" class:dimmed={disabled && !onStop && !describedBy} class:unavailable={!!describedBy} onsubmit={(event) => {
    event.preventDefault();
    if (canSend) onSend(value.trim());
  }}>
    <input bind:this={input} bind:value={() => hideValue ? '' : value, (text) => (value = text)}
      aria-label={label} aria-describedby={describedBy} title={describedBy ? placeholder : undefined}
      placeholder={transcribing ? 'Transcribing…' : voiceActive ? 'Listening… Click mic to transcribe' : placeholder}
      {maxlength} disabled={disabled || !!onStop || transcribing} {oninput} />
    {#if voiceState === 'recording'}<VoiceWaveform bars={voiceBars ?? []} />{/if}
    {#if onVoiceToggle}
      <IconButton class={voiceState === 'recording' ? 'recording' : undefined} aria-label={micLabel}
        title={micLabel} aria-pressed={voiceState === 'recording'}
        disabled={disabled || !!onStop || voiceDisabled || transcribing} onclick={onVoiceToggle}>
        {#if transcribing}<Spinner label={micLabel} />{:else}<Mic size={18} />{/if}
      </IconButton>
    {/if}
    <IconButton class={onStop || canSend ? 'active' : undefined}
      aria-label={onStop ? 'Stop' : 'Send'} type={onStop ? 'button' : 'submit'}
      disabled={!onStop && !canSend} onclick={onStop}>
      {#if onStop}
        <span class="stop" aria-hidden="true"></span>
      {:else}
        <span class="arrow" aria-hidden="true"></span>
      {/if}
    </IconButton>
  </form>
  {#if voiceError}<div class="voice-error" role="alert">{voiceError}</div>{/if}
</div>

<style>
  form { --control-height: 34px; display: flex; align-items: center; min-height: 46px; box-sizing: border-box; gap: 8px; border: 1px solid var(--theme-separator); border-radius: 999px; background: var(--theme-surface); padding: 5px 6px 5px 10px; }
  form:has(input:focus-visible) { outline: 2px solid var(--focus-ink, Highlight); }
  input { flex: 1; min-width: 0; border: 0; outline: none; padding-inline-start: 6px; background: transparent; color: var(--theme-text); font-size: 15px; line-height: 1.35; }
  input:focus-visible { outline: none; }
  input::placeholder { color: var(--theme-secondary-text); }
  form.dimmed { opacity: .55; }
  form.unavailable { background: var(--theme-card); }
  form.unavailable input, form.unavailable input::placeholder { opacity: 1; }
  form :global(button) { flex: none; background: var(--theme-separator); }
  form :global(button.icon) { width: 34px; height: 34px; min-height: 34px; }
  form :global(.recording) { background: var(--theme-record); color: var(--theme-on-accent); box-shadow: none; }
  .voice-error { color: var(--theme-danger); font-size: 12.5px; margin: 4px 10px 0; }
  @media (prefers-reduced-motion: no-preference) {
    form :global(.recording) { animation: pulse 1.6s ease-in-out infinite; }
    @keyframes pulse { 50% { opacity: .82; } }
  }
  form :global(.active) { background: var(--theme-accent); color: var(--theme-on-accent); }
  .stop { width: 11px; height: 11px; border-radius: 2px; background: currentColor; }
  .arrow { position: relative; width: 2.2px; height: 14px; border-radius: 2px; background: currentColor; }
  .arrow::before { content: ''; position: absolute; top: 0; left: 50%; width: 8px; height: 8px; border: solid currentColor; border-width: 2.2px 0 0 2.2px; transform: translateX(-50%) rotate(45deg); }
</style>
