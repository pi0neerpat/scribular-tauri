<script lang="ts">
  let { label, options, value = $bindable(), disabled = false, fullWidth = false }: {
    label: string;
    options: { value: string; label: string; disabled?: boolean }[];
    value?: string;
    disabled?: boolean;
    fullWidth?: boolean;
  } = $props();
  const name = $props.id();
</script>

<fieldset role="radiogroup" aria-label={label} {disabled} class:fullWidth>
  {#each options as option (option.value)}
    <label>
      <input type="radio" {name} value={option.value} disabled={option.disabled} bind:group={value} />
      <span>{option.label}</span>
    </label>
  {/each}
</fieldset>

<style>
  fieldset { display: inline-flex; margin: 0; padding: 2px; border: 0; border-radius: var(--radius-control); background: var(--theme-card); }
  .fullWidth { display: flex; box-sizing: border-box; width: 100%; min-inline-size: 0; }
  .fullWidth label { flex: 1; text-align: center; }
  .fullWidth input { inset: 0; width: 100%; height: 100%; margin: 0; cursor: inherit; }
  label { position: relative; }
  input { position: absolute; opacity: 0; }
  span { display: block; padding: 3px 9px; border-radius: var(--radius-control); color: var(--theme-secondary-text); }
  input:checked + span { background: var(--theme-surface); color: var(--theme-text); box-shadow: 0 0 0 1px var(--theme-separator); }
  .fullWidth:disabled input:checked + span { background: transparent; box-shadow: none; }
  input:focus-visible + span { outline: 2px solid var(--focus-ink, Highlight); }
  input:disabled + span { color: var(--theme-secondary-text); opacity: .5; }
</style>
