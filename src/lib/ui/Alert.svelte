<script lang="ts">
  import type { Snippet } from 'svelte';
  import Sheet from './Sheet.svelte';
  import Button from './Button.svelte';

  let { label, open, onCancel, onConfirm, confirmLabel, destructive = false, cancelDefault = destructive,
    pending = false, message, icon, children }: {
    label: string; open: boolean; onCancel: () => void; onConfirm: () => void;
    confirmLabel: string; destructive?: boolean; cancelDefault?: boolean; pending?: boolean;
    message?: string; icon?: Snippet; children?: Snippet;
  } = $props();
</script>

<Sheet {label} {open} onCancel={() => { if (!pending) onCancel(); }} alert>
  {#if message}
    {@render icon?.()}
    <h2>{label}</h2>
    <p>{message}</p>
  {:else}
    <p>{label}</p>
  {/if}
  {@render children?.()}
  <div>
    <!-- svelte-ignore a11y_autofocus (modal initial focus) -->
    <Button autofocus={cancelDefault} onclick={onCancel} disabled={pending}>Cancel</Button>
    <!-- svelte-ignore a11y_autofocus (modal initial focus) -->
    <Button autofocus={!cancelDefault} variant={destructive ? 'destructive' : 'primary'} onclick={onConfirm} disabled={pending}>{confirmLabel}</Button>
  </div>
</Sheet>

<style>
  h2 { margin: 4px 0 6px; font-size: var(--font-size-title); }
  p { margin: 0 0 14px; }
  div { display: flex; justify-content: end; gap: 8px; }
</style>
