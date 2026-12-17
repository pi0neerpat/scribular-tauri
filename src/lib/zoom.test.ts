// @vitest-environment jsdom
import { afterEach, expect, it, vi } from 'vitest';
import { installZoomShortcuts, zoomActionFromKey } from './zoom';

const keyEvent = (init: KeyboardEventInit & { defaultPrevented?: boolean } = {}) => ({
  metaKey: false, ctrlKey: false, altKey: false, shiftKey: false,
  key: '', code: '', defaultPrevented: false, ...init,
});

it.each([
  [{ metaKey: true, key: '+' }, 'in'], [{ ctrlKey: true, key: '=' }, 'in'],
  [{ metaKey: true, code: 'Equal' }, 'in'], [{ ctrlKey: true, code: 'NumpadAdd' }, 'in'],
  [{ metaKey: true, key: '-' }, 'out'], [{ ctrlKey: true, key: '_' }, 'out'],
  [{ metaKey: true, code: 'Minus' }, 'out'], [{ ctrlKey: true, code: 'NumpadSubtract' }, 'out'],
  [{ metaKey: true, key: '0' }, 'reset'], [{ ctrlKey: true, code: 'Digit0' }, 'reset'],
  [{ metaKey: true, code: 'Numpad0' }, 'reset'],
] as const)('maps supported key combinations to %s', (init, action) => {
  expect(zoomActionFromKey(keyEvent(init))).toBe(action);
});

it.each([keyEvent({ metaKey: true, key: '+', defaultPrevented: true }), keyEvent({ altKey: true, key: '+', metaKey: true }), keyEvent({ key: '0', ctrlKey: true, shiftKey: true })])('ignores disallowed key events', (event) => {
  expect(zoomActionFromKey(event)).toBeNull();
});

afterEach(() => { vi.restoreAllMocks(); });

it('installs a bubbling shortcut listener and stops browser zoom only for handled keys', () => {
  const onZoom = vi.fn(async () => 1);
  const remove = vi.spyOn(window, 'removeEventListener');
  const uninstall = installZoomShortcuts(onZoom);
  const event = new KeyboardEvent('keydown', { key: '+', code: 'Equal', metaKey: true, bubbles: true, cancelable: true });
  window.dispatchEvent(event);
  expect(event.defaultPrevented).toBe(true);
  expect(onZoom).toHaveBeenCalledWith('in');
  uninstall();
  expect(remove).toHaveBeenCalledWith('keydown', expect.any(Function));
});

it('does not handle a shortcut stopped during capture', () => {
  const onZoom = vi.fn(async () => 1);
  const stop = (event: Event) => event.stopPropagation();
  document.addEventListener('keydown', stop, { capture: true });
  const uninstall = installZoomShortcuts(onZoom);
  document.body.dispatchEvent(new KeyboardEvent('keydown', { key: '+', code: 'Equal', metaKey: true, bubbles: true, cancelable: true }));
  uninstall();
  document.removeEventListener('keydown', stop, { capture: true });
  expect(onZoom).not.toHaveBeenCalled();
});
