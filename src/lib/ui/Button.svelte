<script lang="ts">
  import type { HTMLButtonAttributes } from 'svelte/elements';

  let { variant = 'pill', type = 'button', children, class: extra, ...attrs }: HTMLButtonAttributes & {
    variant?: 'pill' | 'primary' | 'destructive' | 'link' | 'icon';
  } = $props();
</script>

<button {...attrs} {type} class={[variant, extra]}>{@render children?.()}</button>

<style>
  button { min-height: var(--control-height); padding: 2px 10px; border: 1px solid transparent; border-radius: 999px; background: var(--theme-card); color: var(--theme-text); }
  button:not(:disabled):hover { border-color: var(--theme-separator); }
  button:disabled { opacity: .55; }
  button:disabled:not(.primary) { color: var(--theme-secondary-text); }
  .primary { background: var(--theme-accent); color: var(--theme-on-accent); }
  .primary:disabled { background: var(--theme-card); color: var(--theme-secondary-text); border-color: var(--theme-separator); opacity: 1; }
  .destructive { color: var(--theme-danger); }
  .link { padding-inline: 4px; background: transparent; color: var(--theme-info); text-decoration: underline; }
  .icon { padding: 0; width: var(--control-height); display: inline-grid; place-items: center; vertical-align: middle; }
</style>
