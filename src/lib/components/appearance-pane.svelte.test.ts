// @vitest-environment jsdom
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { flushSync, mount, unmount } from 'svelte';
import { customize, defaultAppearance } from '../appearance';
import { startAppearance } from '../appearance-store';
import type { Appearance } from '../types/Appearance';
import AppearancePane from './AppearancePane.svelte';

const api = vi.hoisted(() => ({ getAppearance: vi.fn(), onAppearanceChanged: vi.fn(), setAppearance: vi.fn(), onFileDrop: vi.fn() }));
vi.mock('../api', () => api);
vi.mock('../appearance', async (original) => ({ ...await original<typeof import('../appearance')>(), watchSystemAppearance: () => () => {} }));

beforeEach(() => {
  api.onAppearanceChanged.mockResolvedValue(() => {});
  api.onFileDrop.mockResolvedValue(() => {});
  api.setAppearance.mockReset().mockImplementation(async (appearance: Appearance) => appearance);
});
afterEach(() => { document.body.replaceChildren(); });

async function render(appearance: Appearance) {
  api.getAppearance.mockResolvedValue(appearance);
  const stop = await startAppearance();
  const target = document.body.appendChild(document.createElement('div'));
  const app = mount(AppearancePane, { target });
  flushSync();
  return {
    target,
    mode: target.querySelector('select')!,
    click: (name: string) => [...target.querySelectorAll('button')].find((button) => button.textContent === name)!.click(),
    close: async () => { stop(); await unmount(app); },
  };
}

it('makes V1 dark-only and leaves its picture and colors read-only', async () => {
  const { target, mode, click, close } = await render({ ...defaultAppearance, selected: 'scribularV1' });
  expect(mode.value).toBe('dark');
  expect(target.querySelectorAll('input:enabled, select:enabled')).toHaveLength(0);
  click('Customize');
  await vi.waitFor(() => expect(mode.disabled).toBe(false));
  expect(mode.value).toBe('dark');
  await close();
});

it('restores a failed native selection to its committed value and shows only safe error text', async () => {
  const { target, mode, close } = await render(customize(defaultAppearance, 'default'));
  api.setAppearance.mockRejectedValueOnce(new Error('/private/data'));
  mode.value = 'dark';
  mode.dispatchEvent(new Event('change', { bubbles: true }));
  await vi.waitFor(() => expect(target.querySelector('[role=alert]')?.textContent).toBe('Could not save Appearance. Try again.'));
  expect(mode.value).toBe('automatic');

  mode.value = 'dark';
  mode.dispatchEvent(new Event('change', { bubbles: true }));
  await vi.waitFor(() => expect(target.querySelector('[role=alert]')).toBeNull());
  expect(mode.value).toBe('dark');
  await close();
});
