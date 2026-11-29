<script lang="ts">
  import Sheet from './Sheet.svelte';
  import Button from './Button.svelte';

  let { label, open, onCancel, onConfirm, confirmLabel, destructive = false }: {
    label: string; open: boolean; onCancel: () => void; onConfirm: () => void;
    confirmLabel: string; destructive?: boolean;
  } = $props();
</script>

<Sheet {label} {open} {onCancel} alert>
  <p>{label}</p>
  <div>
    <!-- svelte-ignore a11y_autofocus (modal initial focus) -->
    <Button autofocus={destructive} onclick={onCancel}>Cancel</Button>
    <!-- svelte-ignore a11y_autofocus (modal initial focus) -->
    <Button autofocus={!destructive} variant={destructive ? 'destructive' : 'primary'} onclick={onConfirm}>{confirmLabel}</Button>
  </div>
</Sheet>

<style>
  p { margin: 0 0 14px; }
  div { display: flex; justify-content: end; gap: 8px; }
</style>
