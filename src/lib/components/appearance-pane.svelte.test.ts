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
    mode: (name: string) => target.querySelector<HTMLInputElement>(`input[type=radio][value=${name}]`)!,
    click: (name: string) => [...target.querySelectorAll('button')].find((button) => (button.getAttribute('aria-label') ?? button.textContent?.trim()) === name)!.click(),
  };
}

it('makes V1 dark-only and leaves its picture and colors read-only', async () => {
  const { target, mode, click } = await render({ ...defaultAppearance, selected: 'scribularV1' });
  expect(mode('dark').checked).toBe(true);
  expect(target.querySelectorAll('input:enabled, .swatch:enabled')).toHaveLength(0);
  click('Customize…');
  await vi.waitFor(() => expect(mode('dark').matches(':enabled')).toBe(true));
  expect(mode('dark').checked).toBe(true);
});

it('restores a failed native selection to its committed value and shows only safe error text', async () => {
  const { target, mode } = await render(customize(defaultAppearance, 'default'));
  api.setAppearance.mockRejectedValueOnce(new Error('/private/data'));
  mode('dark').click();
  await vi.waitFor(() => expect(target.querySelector('[role=alert]')?.textContent).toBe('Could not save Appearance. Try again.'));
  expect(mode('automatic').checked).toBe(true);

  mode('dark').click();
  await vi.waitFor(() => expect(target.querySelector('[role=alert]')).toBeNull());
  expect(mode('dark').checked).toBe(true);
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

it('selects Stars with motion enabled and resets My Theme to its source preset', async () => {
  const { target, click } = await render(customize(defaultAppearance, 'default'));
  const picture = (name: string) => target.querySelector(`fieldset:nth-of-type(3) button[aria-label="${name}"]`);
  click('Stars');
  await vi.waitFor(() => expect(picture('Stars')?.getAttribute('aria-pressed')).toBe('true'));
  expect(target.querySelector<HTMLInputElement>('input[type=checkbox]')?.checked).toBe(true);
  expect(target.querySelector('input[type=range]')).toBeNull();

  click('Dawn');
  await vi.waitFor(() => expect(target.querySelectorAll('input[type=range]')).toHaveLength(2));
  expect(target.querySelector('input[type=checkbox]')).toBeNull();

  click('Reset to Default');
  await vi.waitFor(() => expect(picture('None')?.getAttribute('aria-pressed')).toBe('true'));
  expect(target.querySelector('button[aria-label="My Theme"]')?.getAttribute('aria-pressed')).toBe('true');
});

it('keeps the saved My Theme on cancel and replaces it only after confirmation', async () => {
  HTMLDialogElement.prototype.showModal ??= function () { this.open = true; };
  HTMLDialogElement.prototype.close ??= function () { this.open = false; };
  const { target, click } = await render({ ...customize(defaultAppearance, 'default'), selected: 'sage' });
  const dialog = target.querySelector('dialog')!;

  click('Customize…');
  await vi.waitFor(() => expect(dialog.open).toBe(true));
  click('Cancel');
  await vi.waitFor(() => expect(dialog.open).toBe(false));
  expect(target.querySelector('button[aria-label="Sage"]')?.getAttribute('aria-pressed')).toBe('true');
  expect(target.querySelector('button[aria-label="My Theme"] small')?.textContent).toBe('from Default');
  expect(api.setAppearance).not.toHaveBeenCalled();

  click('Customize…');
  await vi.waitFor(() => expect(dialog.open).toBe(true));
  click('Replace');
  await vi.waitFor(() => expect(target.querySelector('button[aria-label="My Theme"]')?.getAttribute('aria-pressed')).toBe('true'));
  expect(api.setAppearance).toHaveBeenCalledWith(expect.objectContaining({
    selected: 'myTheme', myTheme: expect.objectContaining({ origin: 'sage' }),
  }));
});
