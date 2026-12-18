<script lang="ts">
  import type { Snippet } from 'svelte';

  let { label, children }: { label?: string; children?: Snippet } = $props();
</script>

<header role="toolbar" aria-label={label} data-tauri-drag-region>{@render children?.()}</header>

<style>
  header {
    --control-height: 28px;
    position: relative;
    z-index: 2;
    flex: none;
    display: flex;
    align-items: center;
    gap: 8px;
    box-sizing: border-box;
    min-height: 52px;
    padding: 8px 16px 8px var(--toolbar-leading-space, 16px);
    background: var(--theme-surface);
    border-bottom: 1px solid var(--theme-separator);
  }
  header :global(:is(h1, h2)) {
    flex: 1 1 auto;
    min-width: 0;
    margin: 0;
    font-size: var(--font-size-title);
    font-weight: 600;
    line-height: 1.25;
    color: var(--theme-heading);
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  header :global(.toolbar-actions) {
    display: flex;
    align-items: center;
    justify-content: flex-end;
    gap: 8px;
    flex: 0 1 auto;
    min-width: 0;
    margin-inline-start: auto;
  }
  header :global(.toolbar-actions > :is(button, .copy-action > button, .entry > button)) {
    min-height: var(--control-height);
    padding: 0 12px;
    font-size: var(--font-size-body);
    font-weight: 500;
    white-space: nowrap;
  }
  header :global(.toolbar-actions .style-pill) {
    flex: 0 1 auto;
    min-width: 0;
    max-width: 100%;
  }
  header :global(.toolbar-actions .style-pill :is(summary, .select-pill)) {
    box-sizing: border-box;
    min-height: var(--control-height);
    height: var(--control-height);
    border: 1px solid var(--theme-separator);
    font-size: var(--font-size-body);
    font-weight: 500;
  }
  header :global(.toolbar-actions .style-pill .select-pill select) {
    min-height: 0;
    height: 100%;
    padding: 0 26px;
  }
  header :global(.toolbar-actions .style-pill summary) {
    padding: 0 10px;
  }
  header :global(.toolbar-actions .style-pill .native-picker > span:first-child) {
    position: absolute;
    width: 1px;
    height: 1px;
    overflow: hidden;
    clip-path: inset(50%);
  }
</style>
