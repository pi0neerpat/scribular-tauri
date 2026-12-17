<script lang="ts">
  import { onMount, tick } from 'svelte';

  type Item = { label: string; action: () => void; disabled?: boolean; keepOpen?: boolean; destructive?: boolean };

  let { label, items, onDismiss }: {
    label: string;
    items: Item[];
    onDismiss: () => void;
  } = $props();
  let menu: HTMLDivElement;
  let opener: HTMLElement | null;
  let closing = false;
  const entries = () => [...menu.querySelectorAll<HTMLButtonElement>('button')];

  onMount(() => {
    opener = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    (entries()[0] ?? menu).focus();
  });

  function dismiss(restoreFocus = false) {
    if (closing) return;
    closing = true;
    if (restoreFocus) opener?.focus();
    onDismiss();
  }

  async function activate(item: Item) {
    if (item.disabled) return;
    if (!item.keepOpen) {
      dismiss(true);
      item.action();
      return;
    }
    // Move focus before the active button can be replaced.
    menu.focus();
    item.action();
    await tick();
    if (!closing && document.activeElement === menu) {
      entries().find((button) => button.getAttribute('aria-disabled') !== 'true')?.focus();
    }
  }

  function navigate(event: KeyboardEvent) {
    if (event.key === 'Escape') { event.preventDefault(); event.stopPropagation(); dismiss(true); return; }
    const buttons = entries();
    const index = buttons.indexOf(document.activeElement as HTMLButtonElement);
    const last = buttons.length - 1;
    const next = { ArrowDown: index === last ? 0 : index + 1, ArrowUp: index <= 0 ? last : index - 1, Home: 0, End: last }[event.key];
    if (next === undefined) return;
    event.preventDefault();
    buttons[next]?.focus();
  }
</script>

<div bind:this={menu} role="menu" aria-label={label} tabindex="-1" onkeydown={navigate}
  onfocusout={(event) => { if (!menu.contains(event.relatedTarget as Node | null)) dismiss(); }}>
  {#each items as item}
    <button type="button" role="menuitem" tabindex="-1" aria-disabled={item.disabled || undefined}
      class:destructive={item.destructive} onclick={() => activate(item)}>{item.label}</button>
  {/each}
</div>

<style>
  button { display: block; width: 100%; padding: 4px 10px; border: 0; border-radius: var(--radius-control); text-align: start; background: transparent; color: var(--theme-text); }
  button:focus, button:hover { background: var(--theme-selected-bg); }
  button.destructive { color: var(--theme-danger); }
  button[aria-disabled='true'] { color: var(--theme-secondary-text); }
</style>
