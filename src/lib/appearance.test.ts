// @ts-expect-error Vitest runs in Node; the app's tsconfig only exposes browser types.
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { accentText, backgroundSource, customize, defaultAppearance, presetValues, resetMyTheme, resolveAppearance, selectPreset } from './appearance';
import type { Appearance } from './types/Appearance';
import type { Tint } from './types/Tint';

describe('appearance state', () => {
  it('resolves built-ins under system and explicit mode changes', () => {
    for (const selected of ['default', 'sage', 'scribularV1'] as const) {
      const state: Appearance = { ...defaultAppearance, selected };
      const light = resolveAppearance(state, false, '#123456');
      const dark = resolveAppearance(state, true, '#123456');
      expect(dark.dark).toBe(true);
      expect(light.dark).toBe(selected === 'scribularV1');
      expect(light.modeEditable).toBe(selected !== 'scribularV1');
      expect(resolveAppearance({ ...state, mode: 'light' }, true, '#123456').dark).toBe(selected === 'scribularV1');
      expect(resolveAppearance({ ...state, mode: 'dark' }, false, '#123456').dark).toBe(true);
    }
    expect(resolveAppearance({ ...defaultAppearance, selected: 'scribularV1' }, false, '#123456')).toMatchObject({ accent: '#057dcd', tint: '#000000', text: '#e8eef1' });
    expect(resolveAppearance({ ...defaultAppearance, selected: 'sage' }, false, '#123456')).toMatchObject({ accent: '#467c63', tint: '#fcfbf8' });
    expect(resolveAppearance({ ...defaultAppearance, selected: 'sage' }, true, '#123456')).toMatchObject({ accent: '#59a682', tint: '#110f0d' });
  });

  it('provides surface colors for every preset and mode', () => {
    const keys = ['sidebar', 'page', 'pageBorder', 'secondaryText', 'heading', 'selectedBg', 'selectedBorder', 'separator', 'card', 'onAccent', 'info'] as const;
    for (const [state, dark] of [
      [defaultAppearance, false], [defaultAppearance, true],
      [{ ...defaultAppearance, selected: 'scribularV1' }, true],
      [{ ...defaultAppearance, selected: 'sage' }, false], [{ ...defaultAppearance, selected: 'sage' }, true],
      [customize(defaultAppearance, 'default'), false], [customize(defaultAppearance, 'default'), true],
    ] as const) {
      const resolved = resolveAppearance(state, dark, '#007aff');
      expect(resolved.dark).toBe(dark);
      for (const key of keys) expect(resolved[key]).toMatch(/^(?:#[\da-f]{3,6}$|rgba?\(.+\)$|color-mix\(.+\)$)/i);
      expect(resolved.onAccent).toBe(state.selected === 'sage' && dark ? '#000' : '#fff');
      expect(resolved.info).toBe(dark ? '#4da3ff' : '#005ec4');
    }
    expect(resolveAppearance({ ...defaultAppearance, selected: 'scribularV1' }, false, '#007aff')).toMatchObject({
      sidebar: '#1a1a1a', page: '#0d0d0d', pageBorder: '#2a2a2a', secondaryText: '#999', heading: '#bfdff1',
      selectedBg: 'rgba(5,125,205,.25)', selectedBorder: '#057dcd', onAccent: '#fff', info: '#4da3ff',
    });
    expect(resolveAppearance({ ...defaultAppearance, mode: 'light' }, true, '#007aff').info).toBe('#005ec4');
    expect(resolveAppearance({ ...defaultAppearance, mode: 'dark' }, false, '#007aff').info).toBe('#4da3ff');
    expect(resolveAppearance({ ...defaultAppearance, selected: 'sage' }, false, '#007aff').sidebar).toBe('#f1efe9');
  });

  it('computes high-contrast accent ink for hex, rgb, sRGB, Display-P3, and fallback inputs', () => {
    for (const whiteInk of ['#007aff', '#0a84ff', '#057dcd', '#af52de', '#467c63', '#07f', 'rgb(0, 122, 255)', 'rgba(0, 122, 255, 1)', 'rgb(0 122 255)', 'color(srgb 0 0.4784 1)', 'color(display-p3 0 0.48 1)', '', 'AccentColor']) {
      expect(accentText(whiteInk), whiteInk).toBe('#fff');
    }
    for (const blackInk of ['#ff3b30', '#ff2d55', '#ff9500', '#ffcc00', '#34a853', '#8e8e93', '#59a682', '#ffff00', '#ff0', 'rgb(255, 204, 0)', 'color(srgb 1 0.8 0)']) {
      expect(accentText(blackInk), blackInk).toBe('#000');
    }
    // Display-P3 uses P3 luminance coefficients rather than sRGB ones near the WCAG crossover.
    expect(accentText('color(srgb 0.9 0 0)')).toBe('#fff');
    expect(accentText('color(display-p3 0.9 0 0)')).toBe('#000');
    expect(accentText('color(srgb 0 0.54 0)')).toBe('#000');
    expect(accentText('color(display-p3 0 0.54 0)')).toBe('#fff');
    expect(resolveAppearance(defaultAppearance, false, 'rgb(0, 122, 255)').onAccent).toBe('#fff');
    expect(resolveAppearance(defaultAppearance, false, 'color(srgb 0 0.4784 1)').onAccent).toBe('#fff');
    expect(resolveAppearance(defaultAppearance, false, 'rgb(255, 204, 0)').onAccent).toBe('#000');
  });

  it('derives custom surfaces and selection from the chosen tint and accent', () => {
    const copied = customize(defaultAppearance, 'scribularV1');
    const myTheme = { ...copied.myTheme!, values: { ...copied.myTheme!.values, tint: 'rose', accent: { custom: '#ffff00' } } } as const;
    const resolved = resolveAppearance({ ...copied, myTheme }, true, '#007aff');
    expect(resolved.page).toBe(resolved.tint);
    expect(resolved.sidebar).toContain(resolved.tint);
    expect(resolved.card).toContain(resolved.tint);
    expect(resolved.selectedBg).toContain('#ffff00');
    expect(resolved.selectedBorder).toBe('#ffff00');
    expect(resolved.onAccent).toBe('#000');
    expect(resolveAppearance({ ...copied, myTheme: { ...myTheme, values: { ...myTheme.values, accent: { custom: '#000033' } } } }, true, '#007aff').onAccent).toBe('#fff');
  });

  it('derives My Theme surfaces from its base tint even without a tint override', () => {
    for (const preset of ['default', 'scribularV1'] as const) {
      const resolved = resolveAppearance(customize(defaultAppearance, preset), true, '#007aff');
      expect(resolved.page).toBe(resolved.tint);
      expect(resolved.sidebar).toContain(resolved.tint);
      expect(resolved.card).toContain(resolved.tint);
    }
  });

  it('preserves My Theme, canceling replacement, and resets to its origin', () => {
    const copied = customize(defaultAppearance, 'sage');
    const edited: Appearance = { ...copied, myTheme: { ...copied.myTheme!, values: { ...copied.myTheme!.values, tint: 'rose' } } };
    const selectedDefault = selectPreset(edited, 'default');
    expect(selectedDefault.selected).toBe('default');
    expect(selectedDefault.myTheme).toEqual(edited.myTheme);
    expect(selectPreset(selectedDefault, 'myTheme')).toEqual(edited);
    expect(customize(edited, 'scribularV1')).toEqual(edited);
    expect(customize(edited, 'scribularV1', true).myTheme).toEqual({ origin: 'scribularV1', copiedMode: 'dark', values: presetValues('scribularV1') });
    expect(resetMyTheme(edited)).toEqual(copied);
    for (const mode of ['light', 'dark'] as const) {
      const override = customize({ ...defaultAppearance, mode }, 'sage');
      expect(override.myTheme?.values.mode).toBe(mode);
      const changed: Appearance = { ...override, myTheme: { ...override.myTheme!, values: { ...override.myTheme!.values, mode: 'automatic' } } };
      expect(resetMyTheme(changed).myTheme?.values.mode).toBe(mode);
    }
    const legacy: Appearance = { ...copied, myTheme: { ...copied.myTheme!, copiedMode: null, values: { ...copied.myTheme!.values, mode: 'dark', tint: 'rose' } } };
    expect(resetMyTheme(legacy).myTheme?.values).toEqual({ ...presetValues('sage'), mode: 'dark' });
  });

  it('updates accents and every tint without changing text or record colors', () => {
    const base = customize(defaultAppearance, 'default');
    const values = base.myTheme!.values;
    const withValues = (patch: Partial<typeof values>): Appearance => ({ ...base, myTheme: { ...base.myTheme!, values: { ...values, ...patch } } });
    expect(resolveAppearance(base, false, '#123456').accent).toBe('#123456');
    expect(resolveAppearance(base, false, '#654321').accent).toBe('#654321');
    expect(resolveAppearance(withValues({ accent: 'purple' }), false, '#123456').accent).toBe('#af52de');
    expect(resolveAppearance(withValues({ accent: { custom: '#abcdef' } }), false, '#123456').accent).toBe('#abcdef');
    const reference = resolveAppearance(base, false, '#123456');
    const expected = {
      none: ['#ffffff', '#1c1c1e'], warm: ['#fff2e6', '#33271f'], cool: ['#edf4ff', '#1d2938'],
      sage: ['#fcfbf8', '#110f0d'], rose: ['#fff0f3', '#38252d'],
    } as const;
    for (const tint of ['none', 'warm', 'cool', 'sage', 'rose'] as Tint[]) {
      for (const [dark, token] of [[false, expected[tint][0]], [true, expected[tint][1]]] as const) {
        const resolved = resolveAppearance(withValues({ tint }), dark, '#123456');
        expect(resolved.tint).toBe(token);
        expect(resolved.text).toBe(resolveAppearance(base, dark, '#123456').text);
        expect(resolved.record).toBe(reference.record);
      }
    }
  });

  it('keeps copied preset colors while allowing color and mode edits', () => {
    for (const preset of ['sage', 'scribularV1'] as const) {
      const source = { ...defaultAppearance, selected: preset };
      const copied = customize(source, preset);
      for (const dark of [false, true]) {
        const builtIn = resolveAppearance(source, dark, '#123456');
        expect(resolveAppearance(copied, dark, '#123456')).toMatchObject({
          dark: builtIn.dark, accent: builtIn.accent, tint: builtIn.tint, text: builtIn.text,
          record: builtIn.record, background: builtIn.background,
        });
      }
      const edited: Appearance = { ...copied, myTheme: { ...copied.myTheme!, values: { ...copied.myTheme!.values, accent: 'purple', tint: 'rose', mode: 'light' } } };
      expect(resolveAppearance(edited, true, '#123456')).toMatchObject({ dark: false, modeEditable: true, accent: '#af52de', tint: '#fff0f3' });
    }
  });
});

it('defines system fallbacks, the type scale and a zero-specificity selection underline', () => {
  const app = readFileSync(new URL('../App.svelte', import.meta.url), 'utf8');
  const theme = readFileSync(new URL('../theme.css', import.meta.url), 'utf8');
  const tokens = [...app.matchAll(/style:(--theme-[\w-]+)=/g)].map(([, name]) => name);
  expect(new Set(tokens).size).toBe(15);
  const root = [...theme.split('@media')[0].matchAll(/:root[^{]*\{([^}]+)\}/g)].map(([, rules]) => rules).join('\n');
  expect(root).toContain('font-family: -apple-system, BlinkMacSystemFont, system-ui, sans-serif;');
  expect(root).toContain('font-size: var(--font-size-body);');
  const darkRoot = theme.match(/@media \(prefers-color-scheme: dark\)\s*\{\s*:root\s*\{([^}]+)\}/)?.[1];
  for (const token of tokens) expect(root).toMatch(new RegExp(`${token}:\\s*[^;]+;`));
  for (const token of ['surface', 'text', 'sidebar', 'page', 'secondary-text', 'separator', 'card']) {
    expect(root).toContain(`--system-${token}:`);
    expect(darkRoot).toMatch(new RegExp(`--system-${token}:\\s*[^;]+;`));
  }
  for (const [name, size] of Object.entries({ caption: 11, body: 13, headline: 13, title: 17, 'page-title': 22 })) {
    expect(root).toContain(`--font-size-${name}: ${size}px;`);
  }
  for (const token of ['font-weight-headline', 'radius-control', 'radius-card', 'radius-sheet', 'control-height', 'shadow-popover', 'shadow-sheet']) {
    expect(root).toMatch(new RegExp(`--${token}:\\s*[^;]+;`));
  }
  expect(root).toContain('--system-on-accent: #ffffff;');
  expect(root).toContain('--theme-on-accent: var(--system-on-accent);');
  expect(theme).toMatch(/\[data-system-dialog\]:not\(\.theme-dialog\)[^{]*\{\s*color-scheme:\s*var\(--system-scheme\);\s*background:\s*Canvas;\s*color:\s*CanvasText;/);
  expect(theme).not.toContain('AccentColorText');
  expect(theme).toMatch(/:where\([^{}]*\[aria-pressed[^{}]*\[aria-current[^{}]*\[aria-selected[^{}]*\)\s*\{\s*box-shadow: inset/);
});

it('keeps the alert region on the system palette even under a preset', () => {
  const app = readFileSync(new URL('../App.svelte', import.meta.url), 'utf8');
  const alerts = app.match(/^\s*\.alerts\s*\{([^}]+)\}/m)?.[1];
  expect(alerts).toMatch(/color-scheme:\s*var\(--system-scheme\);/);
  expect(alerts).toMatch(/background:\s*var\(--system-card\);/);
  expect(alerts).toMatch(/(?:^|[;\s])color:\s*var\(--system-text\);/);
  expect(alerts).toMatch(/accent-color:\s*auto;/);
  expect(alerts).toMatch(/--focus-ink:\s*Highlight;/);
});

describe('background sources', () => {
  it('uses bundled assets, the scoped owned-picture scheme, and nothing for None or Stars', () => {
    expect(backgroundSource('none')).toBeNull();
    expect(backgroundSource('stars')).toBeNull();
    for (const name of ['dawn', 'seaGlass', 'linen'] as const) expect(backgroundSource(name)).toMatch(/\.jpg$/);
    expect(backgroundSource({ owned: 'a1b2' })).toBe('scribular-bg://localhost/a1b2');
  });
});
