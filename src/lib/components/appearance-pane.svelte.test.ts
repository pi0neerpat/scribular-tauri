// @vitest-environment jsdom
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { flushSync, mount, unmount } from 'svelte';
import { customize, defaultAppearance } from '../appearance';
import { appearanceError, startAppearance } from '../appearance-store';
import type { Appearance } from '../types/Appearance';
import AppearancePane from './AppearancePane.svelte';

const api = vi.hoisted(() => ({ getAppearance: vi.fn(), onAppearanceChanged: vi.fn(), setAppearance: vi.fn(), onFileDrop: vi.fn() }));
vi.mock('../api', () => api);
vi.mock('../appearance', async (original) => ({
  ...await original<typeof import('../appearance')>(),
  watchSystemAppearance: (onChange: (dark: boolean, accent: string) => void) => {
    onChange(false, 'rgb(175, 82, 222)');
    return () => {};
  },
}));

let cleanup: (() => Promise<void>) | undefined;

beforeEach(() => {
  appearanceError.set(null);
  api.onAppearanceChanged.mockResolvedValue(() => {});
  api.onFileDrop.mockResolvedValue(() => {});
  api.setAppearance.mockReset().mockImplementation(async (appearance: Appearance) => appearance);
});
afterEach(async () => {
  await cleanup?.();
  cleanup = undefined;
  document.body.replaceChildren();
});

async function render(appearance: Appearance) {
  api.getAppearance.mockResolvedValue(appearance);
  const stop = await startAppearance();
  const target = document.body.appendChild(document.createElement('div'));
  const app = mount(AppearancePane, { target });
  cleanup = async () => { stop(); await unmount(app); };
  flushSync();
  return {
    target,
    mode: target.querySelector('select')!,
    click: (name: string) => [...target.querySelectorAll('button')].find((button) => button.textContent === name)!.click(),
  };
}

it('makes V1 dark-only and leaves its picture and colors read-only', async () => {
  const { target, mode, click } = await render({ ...defaultAppearance, selected: 'scribularV1' });
  expect(mode.value).toBe('dark');
  expect(target.querySelectorAll('input:enabled, select:enabled')).toHaveLength(0);
  click('Customize');
  await vi.waitFor(() => expect(mode.disabled).toBe(false));
  expect(mode.value).toBe('dark');
});

it('restores a failed native selection to its committed value and shows only safe error text', async () => {
  const { target, mode } = await render(customize(defaultAppearance, 'default'));
  api.setAppearance.mockRejectedValueOnce(new Error('/private/data'));
  mode.value = 'dark';
  mode.dispatchEvent(new Event('change', { bubbles: true }));
  await vi.waitFor(() => expect(target.querySelector('[role=alert]')?.textContent).toBe('Could not save Appearance. Try again.'));
  expect(mode.value).toBe('automatic');

  mode.value = 'dark';
  mode.dispatchEvent(new Event('change', { bubbles: true }));
  await vi.waitFor(() => expect(target.querySelector('[role=alert]')).toBeNull());
  expect(mode.value).toBe('dark');
});

it.each(['The background picture is missing. Choose it again.', 'Choose valid appearance settings.'])('shows the actionable save error: %s', async (message) => {
  const { target, click } = await render(defaultAppearance);
  api.setAppearance.mockRejectedValueOnce(message);
  click('Sage');
  await vi.waitFor(() => expect(target.querySelector('[role=alert]')?.textContent).toBe(message));
});

it('uses the system RGB accent as the starting color for a custom accent', async () => {
  const { target } = await render(customize(defaultAppearance, 'default'));
  expect(target.querySelector<HTMLInputElement>('input[type=color]')?.value).toBe('#af52de');
});
