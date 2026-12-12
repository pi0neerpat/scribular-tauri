import dawn from '../assets/backgrounds/dawn.jpg';
import linen from '../assets/backgrounds/linen.jpg';
import seaGlass from '../assets/backgrounds/sea-glass.jpg';
import type { Accent } from './types/Accent';
import type { Background } from './types/Background';
import type { Appearance } from './types/Appearance';
import type { Mode } from './types/Mode';
import type { Preset } from './types/Preset';
import type { Selection } from './types/Selection';
import type { ThemeValues } from './types/ThemeValues';
import type { Tint } from './types/Tint';

export const defaultAppearance: Appearance = { version: 1, selected: 'default', mode: 'automatic', myTheme: null };

export function presetValues(preset: Preset): ThemeValues {
  switch (preset) {
    case 'scribularV1': return { mode: 'dark', accent: 'blue', tint: 'none', background: 'stars', blur: 0, brightness: 100, starsMotion: true };
    case 'sage': return { mode: 'automatic', accent: 'green', tint: 'sage', background: 'none', blur: 0, brightness: 100, starsMotion: false };
    default: return { mode: 'automatic', accent: 'system', tint: 'none', background: 'none', blur: 0, brightness: 100, starsMotion: false };
  }
}

export function selectPreset(state: Appearance, selected: Selection): Appearance {
  if (selected === 'myTheme' && !state.myTheme) return state;
  return { ...state, selected };
}

export function customize(state: Appearance, preset: Preset, replaceConfirmed = false): Appearance {
  if (state.myTheme && !replaceConfirmed) return state;
  const copiedMode = preset === 'scribularV1' ? 'dark' : state.mode;
  return { ...state, selected: 'myTheme', myTheme: { origin: preset, copiedMode, values: { ...presetValues(preset), mode: copiedMode } } };
}

export function resetMyTheme(state: Appearance): Appearance {
  if (!state.myTheme) return state;
  const { origin, copiedMode, values } = state.myTheme;
  return { ...state, selected: 'myTheme', myTheme: { origin, copiedMode, values: { ...presetValues(origin), mode: copiedMode ?? values.mode } } };
}

const accents: Record<Exclude<Accent, { custom: string }>, string> = {
  system: '', blue: '#007aff', purple: '#af52de', pink: '#ff2d55', red: '#ff3b30',
  orange: '#ff9500', yellow: '#ffcc00', green: '#34a853', graphite: '#8e8e93',
};
const tints: Record<Exclude<Tint, 'none'>, { light: string; dark: string }> = {
  warm: { light: '#fff2e6', dark: '#33271f' }, cool: { light: '#edf4ff', dark: '#1d2938' },
  sage: { light: '#fcfbf8', dark: '#110f0d' }, rose: { light: '#fff0f3', dark: '#38252d' },
};

function parseRgb(color: string): { space: 'srgb' | 'display-p3'; channels: [number, number, number] } | null {
  const value = color.trim();
  const hex = /^#(?:([\da-f]{2})([\da-f]{2})([\da-f]{2})|([\da-f])([\da-f])([\da-f]))$/i.exec(value);
  if (hex) {
    return {
      space: 'srgb',
      channels: hex[1]
        ? [parseInt(hex[1], 16) / 255, parseInt(hex[2], 16) / 255, parseInt(hex[3], 16) / 255]
        : [parseInt(hex[4], 16) / 15, parseInt(hex[5], 16) / 15, parseInt(hex[6], 16) / 15],
    };
  }
  const rgb = /^rgba?\(\s*([\d.]+%?)[,\s]+([\d.]+%?)[,\s]+([\d.]+%?)(?:\s*[,/]\s*[\d.]+%?)?\s*\)$/i.exec(value);
  if (rgb) {
    return {
      space: 'srgb',
      channels: [rgb[1], rgb[2], rgb[3]].map((part) => (part.endsWith('%') ? parseFloat(part) / 100 : parseFloat(part) / 255)) as [number, number, number],
    };
  }
  const space = /^color\(\s*(srgb|display-p3)\s+([\d.]+)\s+([\d.]+)\s+([\d.]+)(?:\s*\/\s*[\d.]+%?)?\s*\)$/i.exec(value);
  if (space) {
    return {
      space: space[1].toLowerCase() as 'srgb' | 'display-p3',
      channels: [parseFloat(space[2]), parseFloat(space[3]), parseFloat(space[4])],
    };
  }
  return null;
}

export function accentText(color: string): string {
  const parsed = parseRgb(color);
  if (!parsed) return '#fff';
  const [r, g, b] = parsed.channels.map((channel) => {
    const clamped = Math.max(0, Math.min(1, channel));
    return clamped <= 0.04045 ? clamped / 12.92 : ((clamped + 0.055) / 1.055) ** 2.4;
  });
  const luminance = parsed.space === 'display-p3'
    ? 0.22897 * r + 0.69174 * g + 0.07929 * b
    : 0.2126 * r + 0.7152 * g + 0.0722 * b;
  // Keep white ink on saturated macOS/V1 blues; otherwise choose the higher WCAG contrast ink.
  if (b > r && b > g && luminance <= 0.25) return '#fff';
  return (luminance + 0.05) / 0.05 > 1.05 / (luminance + 0.05) ? '#000' : '#fff';
}

export function resolveAppearance(state: Appearance, systemDark: boolean, systemAccent: string) {
  const preset = state.selected === 'myTheme' ? null : state.selected;
  const palette = preset ?? state.myTheme?.origin;
  const values = preset ? presetValues(preset) : state.myTheme?.values ?? presetValues('default');
  const mode: Mode = preset === 'scribularV1' ? 'dark' : preset ? state.mode : values.mode;
  const dark = mode === 'dark' || (mode === 'automatic' && systemDark);
  const accent = palette === 'scribularV1' && values.accent === 'blue' ? '#057dcd'
    : palette === 'sage' && values.accent === 'green' ? (dark ? '#59a682' : '#467c63')
    : typeof values.accent === 'string' ? accents[values.accent] || systemAccent : values.accent.custom;
  const onAccent = accentText(accent);
  const tint = values.tint === 'none'
    ? palette === 'scribularV1' && dark ? '#000000' : (dark ? '#1c1c1e' : '#ffffff')
    : tints[values.tint][dark ? 'dark' : 'light'];
  const text = palette === 'scribularV1' && dark ? '#e8eef1' : dark ? '#f5f5f7' : '#1d1d1f';
  const v1 = preset === 'scribularV1';
  const tintSurfaces = !preset || values.tint !== 'none';
  const separator = v1 ? '#2a2a2a' : dark ? '#424245' : '#dcdce0';
  const mixTint = (amount: number) => `color-mix(in srgb, ${tint}, ${dark ? '#fff' : '#000'} ${amount}%)`;
  return {
    dark, modeEditable: preset !== 'scribularV1', accent, tint, text, record: '#ff3b30',
    sidebar: v1 ? '#1a1a1a' : preset === 'sage' && !dark ? '#f1efe9' : tintSurfaces ? mixTint(5) : dark ? '#29292b' : '#f1f1f4',
    page: v1 ? '#0d0d0d' : tintSurfaces || !dark ? tint : '#242426',
    pageBorder: separator,
    secondaryText: v1 ? '#999' : dark ? '#98989d' : '#6e6e73',
    heading: v1 ? '#bfdff1' : text,
    selectedBg: v1 ? 'rgba(5,125,205,.25)' : `color-mix(in srgb, ${accent} 25%, transparent)`,
    selectedBorder: accent,
    separator,
    card: v1 ? '#1a1a1a' : tintSurfaces ? mixTint(3) : dark ? '#2c2c2e' : '#f5f5f7',
    onAccent,
    sidebarSelectionFill: `color-mix(in srgb, ${accent} 72%, ${onAccent === '#000' ? '#fff' : '#000'})`,
    info: dark ? '#4da3ff' : '#005ec4',
    background: values.background,
    blur: values.blur, brightness: values.brightness, starsMotion: values.starsMotion,
  };
}

// Theme R10: pictures come only from bundled files or the app-owned scheme.
const bundled = { dawn, seaGlass, linen } as const;
export function backgroundPictureUrl(id: string): string { return `scribular-bg://localhost/${encodeURIComponent(id)}`; }
export function backgroundSource(background: Background): string | null {
  if (typeof background === 'object') return backgroundPictureUrl(background.owned);
  return background in bundled ? bundled[background as keyof typeof bundled] : null;
}

// macOS updates its CSS AccentColor; sample it while a window is open because WebKit has no accent event.
export function watchSystemAppearance(onChange: (dark: boolean, accent: string) => void): () => void {
  const media = window.matchMedia?.('(prefers-color-scheme: dark)');
  const swatch = document.createElement('span');
  swatch.style.color = 'AccentColor';
  swatch.hidden = true;
  document.body.append(swatch);
  let last = '';
  const check = () => {
    const accent = getComputedStyle(swatch).color;
    const dark = media?.matches ?? false;
    const key = `${dark}:${accent}`;
    if (key !== last) { last = key; onChange(dark, accent); }
  };
  media?.addEventListener?.('change', check);
  const timer = window.setInterval(check, 1000);
  check();
  return () => { media?.removeEventListener?.('change', check); clearInterval(timer); swatch.remove(); };
}
