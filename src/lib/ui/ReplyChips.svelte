<script lang="ts">
  import Button from './Button.svelte';

  let { options, names = {}, onReply, skipLabel, onSkip, disabled = false, replyDisabled = false, primary = false, skipFirst = false }: {
    options: string[];
    /** Fuller accessible names for terse chips; each must contain the chip's visible text. */
    names?: Record<string, string>;
    onReply: (answer: string) => void;
    skipLabel?: string;
    onSkip?: () => void;
    disabled?: boolean;
    replyDisabled?: boolean;
    primary?: boolean;
    skipFirst?: boolean;
  } = $props();
</script>

{#snippet skip()}
  {#if skipLabel && onSkip}
    <Button class="skip" {disabled} onclick={onSkip}>{skipLabel}</Button>
  {/if}
{/snippet}

<div class="chips">
  {#if skipFirst}{@render skip()}{/if}
  {#each options as option (option)}
    <Button class={primary ? undefined : "chip"} variant={primary ? "primary" : "pill"} disabled={disabled || replyDisabled} aria-label={names[option]} onclick={() => onReply(option)}>{option}</Button>
  {/each}
  {#if !skipFirst}{@render skip()}{/if}
</div>

<style>
  .chips { display: flex; flex-wrap: wrap; justify-content: flex-end; gap: 4px; }
  .chips :global(button) { max-width: 100%; overflow-wrap: anywhere; }
  .chips :global(.chip) { background: color-mix(in srgb, var(--theme-accent) 13%, var(--theme-surface)); color: color-mix(in srgb, var(--theme-accent) 55%, var(--theme-text)); border-color: color-mix(in srgb, var(--theme-accent) 32%, var(--theme-surface)); }
  .chips :global(.skip) { background: var(--theme-surface); color: var(--theme-secondary-text); border-color: var(--theme-separator); }
</style>
