<script lang="ts">
  import { Switch } from '../ui';
  let { checked, disabled, label, onChange }:
    { checked: boolean; disabled: boolean; label: string; onChange: (checked: boolean) => void } = $props();
</script>

<Switch role="switch" aria-checked={checked} aria-label={label} {checked} {disabled} onclick={(event) => { event.preventDefault(); onChange(!checked); }} />
