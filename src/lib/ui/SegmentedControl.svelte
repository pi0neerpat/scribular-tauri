<script lang="ts">
  let { label, options, value = $bindable(), disabled = false }: {
    label: string;
    options: { value: string; label: string; disabled?: boolean }[];
    value?: string;
    disabled?: boolean;
  } = $props();
  const name = $props.id();
</script>

<fieldset role="radiogroup" aria-label={label} {disabled}>
  {#each options as option (option.value)}
    <label>
      <input type="radio" {name} value={option.value} disabled={option.disabled} bind:group={value} />
      <span>{option.label}</span>
    </label>
  {/each}
</fieldset>

<style>
  fieldset { display: inline-flex; margin: 0; padding: 2px; border: 0; border-radius: var(--radius-control); background: var(--theme-card); }
  label { position: relative; }
  input { position: absolute; opacity: 0; }
  span { display: block; padding: 3px 9px; border-radius: var(--radius-control); color: var(--theme-secondary-text); }
  input:checked + span { background: var(--theme-surface); color: var(--theme-text); box-shadow: 0 0 0 1px var(--theme-separator); }
  input:focus-visible + span { outline: 2px solid var(--focus-ink, Highlight); }
  input:disabled + span { color: var(--theme-secondary-text); opacity: .5; }
</style>
