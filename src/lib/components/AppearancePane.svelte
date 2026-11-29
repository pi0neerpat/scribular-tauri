<script lang="ts">
  // Theme pane: preset choice, My Theme, and its background picture.
  import { onMount } from 'svelte';
  import { onFileDrop } from '../api';
  import { customize, presetValues, resetMyTheme, selectPreset } from '../appearance';
  import { appearance, appearanceError, chooseBackground, dropBackground, effectiveAppearance, pictureUnavailable, PICTURE_UNAVAILABLE, saveAppearance } from '../appearance-store';
  import type { Accent } from '../types/Accent';
  import type { Background } from '../types/Background';
  import type { Mode } from '../types/Mode';
  import type { Selection } from '../types/Selection';
  import type { ThemeValues } from '../types/ThemeValues';
  import type { Tint } from '../types/Tint';
  import ThemeBackground from './ThemeBackground.svelte';

  const themes: [Selection, string][] = [['default', 'Default'], ['scribularV1', 'Scribular V1'], ['sage', 'Sage'], ['myTheme', 'My Theme']];
  const pictures: [Exclude<Background, { owned: string }>, string][] = [['none', 'None'], ['stars', 'Stars'], ['dawn', 'Dawn'], ['seaGlass', 'Sea Glass'], ['linen', 'Linen']];
  const modes: [Mode, string][] = [['automatic', 'Automatic'], ['light', 'Light'], ['dark', 'Dark']];
  const accents: [Exclude<Accent, { custom: string }>, string][] = [
    ['system', 'Same as your Mac'], ['blue', 'Blue'], ['purple', 'Purple'], ['pink', 'Pink'], ['red', 'Red'],
    ['orange', 'Orange'], ['yellow', 'Yellow'], ['green', 'Green'], ['graphite', 'Graphite'],
  ];
  const tints: [Tint, string][] = [['none', 'None'], ['warm', 'Warm'], ['cool', 'Cool'], ['sage', 'Sage'], ['rose', 'Rose']];

  let selected = $derived($appearance.selected);
  let editable = $derived(selected === 'myTheme' && !!$appearance.myTheme);
  let values = $derived(selected === 'myTheme' && $appearance.myTheme ? $appearance.myTheme.values : presetValues(selected === 'myTheme' ? 'default' : selected));
  let pictureKey = $derived(typeof values.background === 'object' ? 'owned' : values.background);
  let mode = $derived(selected === 'myTheme' || selected === 'scribularV1' ? values.mode : $appearance.mode);
  let accentKey = $derived(typeof values.accent === 'object' ? 'custom' : values.accent);
  let customColor = $derived(colorInputValue($effectiveAppearance.accent));
  let replaceDialog: HTMLDialogElement;
  let pictureRow = $state<HTMLElement>();
  let dropping = $state(false);

  function colorInputValue(color: string): string {
    if (/^#[\da-f]{6}$/i.test(color)) return color;
    const rgb = /^rgba?\((\d+),\s*(\d+),\s*(\d+)(?:,\s*[\d.]+)?\)$/.exec(color);
    return rgb ? `#${rgb.slice(1).map((channel) => Number(channel).toString(16).padStart(2, '0')).join('')}` : '#007aff';
  }

  // Edits apply to the latest saved appearance, so a picture import still in
  // flight is not reverted by an edit made meanwhile.
  function edit(change: Partial<ThemeValues>) {
    if (!editable) return;
    return saveAppearance((latest) => latest.selected === 'myTheme' && latest.myTheme
      ? { ...latest, myTheme: { ...latest.myTheme, values: { ...latest.myTheme.values, ...change } } }
      : latest);
  }
  function choosePicture(key: string) {
    const background = pictures.find(([value]) => value === key)?.[0];
    if (!background) return;
    // R8: Animated motion starts on whenever Stars is chosen.
    return edit(background === 'stars' ? { background, starsMotion: true } : { background });
  }
  function changeMode(mode: Mode) {
    if (editable) return edit({ mode });
    return saveAppearance((latest) => latest.selected === 'default' || latest.selected === 'sage' ? { ...latest, mode } : latest);
  }
  function customizeTheme(replace = false) {
    if (selected === 'myTheme') return;
    if ($appearance.myTheme && !replace) { replaceDialog.showModal(); return; }
    const preset = selected;
    void saveAppearance((latest) => customize(latest, preset, replace));
  }
  // Restore the native control even when a failed write leaves the store unchanged.
  async function changeValue(control: HTMLInputElement | HTMLSelectElement, save: (value: string) => unknown, committed: () => string) {
    await save(control.value);
    control.value = committed();
  }
  const inside = (x: number, y: number) => {
    const rect = pictureRow?.getBoundingClientRect();
    return !!rect && x >= rect.left && x <= rect.right && y >= rect.top && y <= rect.bottom;
  };

  onMount(() => {
    let stop: (() => void) | undefined;
    let disposed = false;
    onFileDrop((drop) => {
      dropping = drop.type === 'over' && editable && inside(drop.x, drop.y);
      if (drop.type === 'drop' && editable && inside(drop.x, drop.y) && drop.paths.length) void dropBackground(drop.paths[0]);
    }).then((unlisten) => { if (disposed) unlisten(); else stop = unlisten; }).catch(() => {});
    return () => { disposed = true; stop?.(); };
  });
</script>

<fieldset>
  <legend>Theme</legend>
  {#each themes as [value, label]}
    <button aria-pressed={selected === value} disabled={value === 'myTheme' && !$appearance.myTheme}
      onclick={() => saveAppearance((latest) => selectPreset(latest, value))}>{label}</button>
  {/each}
  {#if selected !== 'myTheme'}
    <button onclick={() => customizeTheme()}>Customize</button>
  {:else}
    <button onclick={() => saveAppearance(resetMyTheme)}>Reset</button>
  {/if}
  <label>Appearance mode
    <select value={mode} disabled={!$effectiveAppearance.modeEditable} onchange={(e) => changeValue(e.currentTarget, (v) => changeMode(v as Mode), () => mode)}>
      {#each modes as [value, label]}<option {value}>{label}</option>{/each}
    </select>
  </label>
</fieldset>

<dialog bind:this={replaceDialog} aria-label="Replace My Theme?">
  <p>Replace My Theme with a copy of this theme?</p>
  <form method="dialog">
    <button>Cancel</button>
    <button onclick={() => customizeTheme(true)}>Replace</button>
  </form>
</dialog>

<fieldset>
  <legend>Colors</legend>
  <label>Accent
    <select value={accentKey} disabled={!editable} onchange={(e) => changeValue(e.currentTarget, (v) => edit({ accent: v as Accent }), () => accentKey)}>
      {#each accents as [value, label]}<option {value}>{label}</option>{/each}
      {#if accentKey === 'custom'}<option value="custom">Custom</option>{/if}
    </select>
  </label>
  <label>Custom accent <input type="color" value={customColor} disabled={!editable}
    onchange={(e) => changeValue(e.currentTarget, (custom) => edit({ accent: { custom } }), () => customColor)} /></label>
  <label>Tint
    <select value={values.tint} disabled={!editable} onchange={(e) => changeValue(e.currentTarget, (v) => edit({ tint: v as Tint }), () => values.tint)}>
      {#each tints as [value, label]}<option {value}>{label}</option>{/each}
    </select>
  </label>
</fieldset>

<fieldset>
  <legend>Background picture</legend>
  <div class="picture-row" class:dropping bind:this={pictureRow}>
    <select aria-label="Background picture" value={pictureKey} disabled={!editable} onchange={(e) => changeValue(e.currentTarget, choosePicture, () => pictureKey)}>
      {#each pictures as [value, label]}<option {value}>{label}</option>{/each}
      {#if pictureKey === 'owned'}<option value="owned">Your picture</option>{/if}
    </select>
    <button disabled={!editable} onclick={() => chooseBackground()}>Choose Picture…</button>
    {#if editable}<span>or drop a picture here</span>{/if}
  </div>
  {#if values.background === 'stars'}
    <label><input type="checkbox" checked={values.starsMotion} disabled={!editable} onchange={async ({ currentTarget }) => {
      await edit({ starsMotion: currentTarget.checked });
      currentTarget.checked = values.starsMotion;
    }} /> Animated motion</label>
  {:else if values.background !== 'none'}
    <label>Blur <input type="range" min="0" max="100" value={values.blur} disabled={!editable} onchange={(e) => changeValue(e.currentTarget, (v) => edit({ blur: Number(v) }), () => String(values.blur))} /></label>
    <label>Brightness <input type="range" min="0" max="100" value={values.brightness} disabled={!editable} onchange={(e) => changeValue(e.currentTarget, (v) => edit({ brightness: Number(v) }), () => String(values.brightness))} /></label>
  {/if}
  {#if $appearanceError}<p role="alert">{$appearanceError}</p>{/if}
  {#if $pictureUnavailable}<p role="alert">{PICTURE_UNAVAILABLE}</p>{/if}
</fieldset>
<ThemeBackground background={$effectiveAppearance.background} checkOnly />

<style>
  fieldset { margin-block: .75rem; }
  label { display: inline-flex; flex-wrap: wrap; gap: .4rem; align-items: center; margin: .3rem; }
  .picture-row { display: flex; flex-wrap: wrap; gap: 8px; align-items: center; padding: 6px; border: 1px dashed transparent; border-radius: 6px; }
  .picture-row.dropping { border-color: var(--theme-accent); }
</style>
