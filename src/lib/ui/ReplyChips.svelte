<script lang="ts">
  import Button from './Button.svelte';

  let { options, onReply, skipLabel, onSkip, disabled = false }: {
    options: string[];
    onReply: (answer: string) => void;
    skipLabel?: string;
    onSkip?: () => void;
    disabled?: boolean;
  } = $props();
</script>

<div class="chips">
  {#each options as option (option)}
    <Button class="chip" {disabled} onclick={() => onReply(option)}>{option}</Button>
  {/each}
  {#if skipLabel && onSkip}
    <Button class="skip" {disabled} onclick={onSkip}>{skipLabel}</Button>
  {/if}
</div>

<style>
  .chips { display: flex; flex-wrap: wrap; justify-content: flex-end; gap: 4px; }
  .chips :global(button) { max-width: 100%; overflow-wrap: anywhere; }
  .chips :global(.chip) { background: color-mix(in srgb, var(--theme-accent) 13%, var(--theme-surface)); color: color-mix(in srgb, var(--theme-accent) 55%, var(--theme-text)); border-color: color-mix(in srgb, var(--theme-accent) 32%, var(--theme-surface)); }
  .chips :global(.skip) { background: var(--theme-surface); color: var(--theme-secondary-text); border-color: var(--theme-separator); }
</style>
