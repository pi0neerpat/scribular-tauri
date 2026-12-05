<script lang="ts">
  // Theme pane: preset choice, My Theme, and its background picture.
  import { onMount } from 'svelte';
  import { onFileDrop } from '../api';
  import { backgroundSource, customize, presetValues, resetMyTheme, resolveAppearance, selectPreset } from '../appearance';
  import { appearance, appearanceError, chooseBackground, dropBackground, effectiveAppearance, pictureUnavailable, PICTURE_UNAVAILABLE, saveAppearance } from '../appearance-store';
  import type { Accent } from '../types/Accent';
  import type { Background } from '../types/Background';
  import type { Mode } from '../types/Mode';
  import type { Selection } from '../types/Selection';
  import type { ThemeValues } from '../types/ThemeValues';
  import type { Tint } from '../types/Tint';
  import { Button, SegmentedControl, Sheet, Switch } from '../ui';
  import ThemeBackground from './ThemeBackground.svelte';

  const themes = { default: 'Default', scribularV1: 'Scribular V1', sage: 'Sage', myTheme: 'My Theme' } satisfies Record<Selection, string>;
  const selections = Object.keys(themes) as Selection[];
  const pictures: [Exclude<Background, { owned: string }>, string][] = [['none', 'None'], ['stars', 'Stars'], ['dawn', 'Dawn'], ['seaGlass', 'Sea Glass'], ['linen', 'Linen']];
  const modes = [{ value: 'automatic', label: 'Automatic' }, { value: 'light', label: 'Light' }, { value: 'dark', label: 'Dark' }];
  const accents: [Exclude<Accent, { custom: string }>, string, string][] = [
    ['system', 'Same as your Mac', 'conic-gradient(#ff3b30, #ffcc00, #34c759, #007aff, #af52de, #ff3b30)'],
    ['blue', 'Blue', '#007aff'], ['purple', 'Purple', '#af52de'], ['pink', 'Pink', '#ff2d55'], ['red', 'Red', '#ff3b30'],
    ['orange', 'Orange', '#ff9500'], ['yellow', 'Yellow', '#ffcc00'], ['green', 'Green', '#34a853'], ['graphite', 'Graphite', '#8e8e93'],
  ];
  const tints: [Tint, string, string][] = [
    ['none', 'None', 'linear-gradient(135deg, Canvas 45%, #ff3b30 46% 54%, Canvas 55%)'],
    ['warm', 'Warm', '#f2e6d5'], ['cool', 'Cool', '#dce6f2'], ['sage', 'Sage', '#dce9df'], ['rose', 'Rose', '#f1dfe4'],
  ];

  let selected = $derived($appearance.selected);
  let editable = $derived(selected === 'myTheme' && !!$appearance.myTheme);
  let values = $derived(selected === 'myTheme' && $appearance.myTheme ? $appearance.myTheme.values : presetValues(selected === 'myTheme' ? 'default' : selected));
  let pictureKey = $derived(typeof values.background === 'object' ? 'owned' : values.background);
  let mode = $derived(selected === 'myTheme' || selected === 'scribularV1' ? values.mode : $appearance.mode);
  let accentKey = $derived(typeof values.accent === 'object' ? 'custom' : values.accent);
  let customColor = $derived(colorInputValue($effectiveAppearance.accent));
  let controlMode: string = $derived(mode);
  let origin = $derived($appearance.myTheme?.origin ?? 'default');
  let accentLabel = $derived(accentKey === 'custom' ? 'Custom'
    : accentKey === 'blue' && (selected === 'scribularV1' || (editable && origin === 'scribularV1')) ? 'Scribular V1 blue'
    : accents.find(([key]) => key === accentKey)?.[1]);
  let replacing = $state(false);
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
  function choosePicture(background: Exclude<Background, { owned: string }>) {
    // R8: Animated motion starts on whenever Stars is chosen.
    return edit(background === 'stars' ? { background, starsMotion: true } : { background });
  }
  function changeMode(mode: Mode) {
    if (editable) return edit({ mode });
    return saveAppearance((latest) => latest.selected === 'default' || latest.selected === 'sage' ? { ...latest, mode } : latest);
  }
  async function selectMode(value: string | undefined) {
    if (!value) return;
    controlMode = value;
    await changeMode(value as Mode);
    controlMode = mode;
  }
  function customizeTheme(replace = false) {
    if (selected === 'myTheme') return;
    if ($appearance.myTheme && !replace) { replacing = true; return; }
    const preset = selected;
    void saveAppearance((latest) => customize(latest, preset, replace));
  }
  // Restore the native control even when a failed write leaves the store unchanged.
  async function changeValue(control: HTMLInputElement, save: (value: string) => unknown, committed: () => string) {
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

<div class="appearance">
  <fieldset>
    <legend>Theme</legend>
    <div class="card theme-card">
      <div class="presets">
        {#each selections as value (value)}
          {@const empty = value === 'myTheme' && !$appearance.myTheme}
          {@const previewState = { ...$appearance, selected: value }}
          {@const light = resolveAppearance(previewState, false, 'AccentColor')}
          {@const dark = resolveAppearance(previewState, true, 'AccentColor')}
          {@const source = backgroundSource(light.background)}
          <button class="tile" aria-label={themes[value]} aria-pressed={selected === value} disabled={empty}
            onclick={() => saveAppearance((latest) => selectPreset(latest, value))}>
            <span class="tile-art preset" class:stars={light.background === 'stars'} class:empty
              style:--preview-light-surface={light.tint} style:--preview-dark-surface={dark.tint}
              style:--preview-light-sidebar={light.sidebar} style:--preview-dark-sidebar={dark.sidebar}
              style:--preview-light-accent={light.accent} style:--preview-dark-accent={dark.accent}
              aria-hidden="true">
              {#if empty}+
              {:else}
                {#if source && !(typeof light.background === 'object' && $pictureUnavailable)}<img src={source} alt="" />{/if}
                <span class="preview-sidebar"></span><span class="preview-record"></span>
              {/if}
            </span>
            <span>{themes[value]}</span>
            {#if value === 'myTheme' && !empty}<small>from {themes[origin]}</small>{/if}
          </button>
        {/each}
      </div>
      <div class="row">
        <div>Light or dark
          {#if selected === 'scribularV1'}<small>Scribular V1 is always dark, like the original app.</small>
          {:else if mode === 'automatic'}<small>Follows your Mac.</small>{/if}
        </div>
        <SegmentedControl label="Appearance mode" options={modes} disabled={!$effectiveAppearance.modeEditable}
          bind:value={() => controlMode, selectMode} />
      </div>
      {#if selected !== 'myTheme'}
        <div class="customize">
          <Button variant="link" onclick={() => customizeTheme()}>Customize…</Button>
          <small>Copies this theme into My Theme.</small>
        </div>
      {/if}
    </div>
  </fieldset>

  <fieldset>
    <legend>Colors</legend>
    <div class="card" class:readonly={!editable}>
      <div class="row" role="group" aria-label="Accent">
        <div>Accent color<small>{accentLabel}</small></div>
        <div class="swatches">
          {#each accents as [value, label, color] (value)}
            <button class="swatch" style:--swatch={accentKey === value && value !== 'system' ? $effectiveAppearance.accent : color}
              aria-label={label} title={label} aria-pressed={accentKey === value} disabled={!editable}
              onclick={() => edit({ accent: value })}></button>
          {/each}
          <label class="swatch custom-color" class:chosen={accentKey === 'custom'} style:--swatch={accentKey === 'custom' ? customColor : 'Canvas'}>
            {#if accentKey !== 'custom'}<span aria-hidden="true">+</span>{/if}
            <input type="color" aria-label="Custom accent" title="Custom accent" value={customColor} disabled={!editable}
              onchange={(e) => changeValue(e.currentTarget, (custom) => edit({ accent: { custom } }), () => customColor)} />
          </label>
        </div>
      </div>
      <div class="row" role="group" aria-label="Tint">
        <span>Window tint</span>
        <div class="swatches">
          {#each tints as [value, label, color] (value)}
            <button class="swatch" style:--swatch={color} aria-label={label} title={label} aria-pressed={values.tint === value}
              disabled={!editable} onclick={() => edit({ tint: value })}></button>
          {/each}
        </div>
      </div>
    </div>
  </fieldset>

  <fieldset>
    <legend>Background picture</legend>
    <div class="card" class:readonly={!editable}>
      <div class="picture-row" class:dropping bind:this={pictureRow}>
        <div class="pictures">
          {#each pictures as [value, label] (value)}
            {@const source = backgroundSource(value)}
            <button class="tile" aria-label={label} title={value === 'stars' ? 'Can move' : undefined}
              aria-pressed={pictureKey === value} disabled={!editable}
              onclick={() => choosePicture(value)}>
              <span class="tile-art" class:stars={value === 'stars'} aria-hidden="true">
                {#if source}<img src={source} alt="" />
                {:else if value === 'stars'}<span class="motion-badge">▹</span>
                {:else}None{/if}
              </span>
              <span>{label}</span>
            </button>
          {/each}
          {#if typeof values.background === 'object'}
            <div class="tile owned" aria-current="true">
              <span class="tile-art" aria-hidden="true">
                {#if !$pictureUnavailable}<img src={backgroundSource(values.background)} alt="" />{/if}
              </span>
              <span>Your picture</span>
            </div>
          {/if}
          <button class="tile" aria-label="Choose Picture…" disabled={!editable} onclick={() => chooseBackground()}>
            <span class="tile-art empty" aria-hidden="true">+</span>
            <span>Choose…</span>
          </button>
        </div>
        {#if editable}<small>or drop a picture here</small>{/if}
      </div>
      {#if values.background === 'stars'}
        <label class="row">Animated motion <Switch checked={values.starsMotion} disabled={!editable} onchange={async (event) => {
          const control = event.currentTarget;
          await edit({ starsMotion: control.checked });
          control.checked = values.starsMotion;
        }} /></label>
      {:else if values.background !== 'none'}
        <label class="row">Blur <input aria-label="Blur" type="range" min="0" max="100" value={values.blur} disabled={!editable}
          onchange={(e) => changeValue(e.currentTarget, (v) => edit({ blur: Number(v) }), () => String(values.blur))} /></label>
        <label class="row">Brightness
          <span class="brightness"><small>Darker</small><input aria-label="Brightness" type="range" min="0" max="100"
            value={values.brightness} disabled={!editable}
            onchange={(e) => changeValue(e.currentTarget, (v) => edit({ brightness: Number(v) }), () => String(values.brightness))} /><small>Lighter</small></span>
        </label>
      {/if}
    </div>
  </fieldset>

  <footer>
    <Button disabled={!editable} onclick={() => saveAppearance(resetMyTheme)}>Reset to {themes[editable ? origin : selected]}</Button>
    <small><span aria-hidden="true">ⓘ</span> Shows right away. Pictures stay on this Mac.</small>
  </footer>
  {#if $appearanceError}<p role="alert">{$appearanceError}</p>{/if}
  {#if $pictureUnavailable}<p role="alert">{PICTURE_UNAVAILABLE}</p>{/if}
</div>

<Sheet open={replacing} label="Replace My Theme?" alert onCancel={() => replacing = false}>
  <h2>Replace My Theme?</h2>
  <p>Your current picture and colors will be replaced.</p>
  <div class="dialog-actions">
    <Button onclick={() => replacing = false}>Cancel</Button>
    <Button variant="primary" onclick={() => { replacing = false; customizeTheme(true); }}>Replace</Button>
  </div>
</Sheet>
<ThemeBackground background={$effectiveAppearance.background} checkOnly />

<style>
  .appearance { display: grid; gap: 8px; }
  fieldset { min-inline-size: 0; margin: 0; padding: 0; border: 0; }
  legend { padding: 0 3px 3px; color: var(--theme-secondary-text); font-size: var(--font-size-caption); font-weight: var(--font-weight-headline); }
  .card { border: 1px solid var(--theme-separator); border-radius: var(--radius-card); background: var(--theme-page); }
  .theme-card { padding: 8px 12px; }
  .row, footer { display: flex; align-items: center; justify-content: space-between; flex-wrap: wrap; gap: 4px 12px; }
  .row { padding: 6px 12px; }
  .row + .row { border-top: 1px solid var(--theme-separator); }
  .theme-card .row { padding: 8px 0 0; }
  .customize, .brightness, .dialog-actions { display: flex; align-items: center; gap: 8px; }
  .customize { margin-top: 4px; flex-wrap: wrap; }
  .customize :global(button) { padding-inline: 12px; background: var(--theme-card); text-decoration: none; }
  .dialog-actions { justify-content: end; }
  h2 { margin: 0; font-size: var(--font-size-title); }
  small { display: block; color: var(--theme-secondary-text); font-size: var(--font-size-caption); }
  .readonly { opacity: .62; }
  .presets, .pictures { display: grid; grid-template-columns: repeat(7, minmax(0, 1fr)); gap: 8px; }
  .presets { grid-template-columns: repeat(4, minmax(0, 88px)); gap: 16px; }
  .picture-row { padding: 7px 11px; border: 1px dashed transparent; border-radius: var(--radius-card); }
  .picture-row.dropping { border-color: var(--focus-ink); }
  .picture-row small { margin-top: 5px; }
  .tile { display: grid; align-content: start; justify-items: center; gap: 3px; padding: 0; border: 0; background: transparent; color: inherit; box-shadow: none; font-size: var(--font-size-caption); }
  .tile:disabled { color: var(--theme-secondary-text); }
  .tile[aria-pressed='true'], .owned { font-weight: var(--font-weight-headline); }
  .tile-art {
    box-sizing: border-box; display: grid; place-items: center; position: relative; width: 100%; aspect-ratio: 1.65;
    overflow: hidden; border: 1px solid var(--theme-separator); border-radius: var(--radius-control);
    color: var(--theme-secondary-text); background: var(--theme-surface);
  }
  .tile[aria-pressed='true'] .tile-art, .owned .tile-art { outline: 2px solid var(--theme-accent); }
  .tile-art img { width: 100%; height: 100%; position: absolute; inset: 0; object-fit: cover; }
  .tile-art.empty { border-style: dashed; background: transparent; font-size: 19px; }
  .preset {
    --preview-sidebar: var(--preview-light-sidebar);
    --preview-accent: var(--preview-light-accent);
    background: var(--preview-light-surface);
  }
  @media (prefers-color-scheme: dark) {
    .preset {
      --preview-sidebar: var(--preview-dark-sidebar);
      --preview-accent: var(--preview-dark-accent);
      background: var(--preview-dark-surface);
    }
  }
  .preview-sidebar { position: absolute; inset: 7% auto 7% 5%; width: 28%; border-radius: 4px; background: var(--preview-sidebar); }
  .preview-sidebar::after { content: ''; display: block; width: 68%; height: 4px; margin: 40% auto 0; border-radius: 4px; background: var(--preview-accent); }
  .preview-record {
    position: absolute; left: 65%; top: 50%; width: 19%; aspect-ratio: 1; translate: -50% -50%;
    border: 2px solid white; border-radius: 50%; background: var(--theme-record);
  }
  .preset.stars .preview-record { outline: 1px solid var(--preview-accent); outline-offset: 2px; border-color: black; }
  .tile-art.stars {
    background: radial-gradient(circle at 10% 22%, #aabacc 1px, transparent 1.6px),
      radial-gradient(circle at 18% 40%, #b7c2cf 1px, transparent 1.6px),
      radial-gradient(circle at 55% 70%, #b7c2cf 1px, transparent 1.6px),
      radial-gradient(circle at 65% 30%, #8695ab 1px, transparent 1.6px),
      radial-gradient(circle at 83% 15%, #aabacc 1px, transparent 1.6px),
      radial-gradient(circle at 94% 48%, #b7c2cf 1px, transparent 1.6px), #000;
  }
  .motion-badge { position: absolute; right: 3px; bottom: 3px; padding-inline: 4px; border-radius: 3px; color: #1c1c1e; background: #fff; }
  .swatches { display: flex; flex-wrap: wrap; gap: 6px; }
  .swatch {
    box-sizing: border-box; display: grid; place-items: center; width: 20px; height: 20px; padding: 0;
    border: 1px solid var(--theme-separator); border-radius: 50%; background: var(--swatch); color: var(--theme-secondary-text); box-shadow: none;
  }
  .swatch[aria-pressed='true']:not([aria-label='None'])::after, .swatch.chosen::after {
    content: ''; width: 6px; height: 6px; border-radius: 50%; background: #fff; box-shadow: 0 0 1px #000;
  }
  .swatch[aria-pressed='true'], .swatch.chosen { outline: 2px solid var(--theme-secondary-text); outline-offset: 1px; }
  .custom-color { position: relative; }
  .custom-color:focus-within { outline: 2px solid var(--focus-ink); outline-offset: 2px; }
  .custom-color input { position: absolute; inset: 0; width: 100%; height: 100%; opacity: 0; }
  input[type='range'] { width: clamp(90px, 27vw, 190px); margin: 0; }
  footer { padding-inline: 3px; }
  [role='alert'] { margin: 0; color: var(--theme-danger); }
</style>
