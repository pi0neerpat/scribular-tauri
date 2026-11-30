// @vitest-environment jsdom
import { expect, it, vi } from 'vitest';
import { mount, unmount } from 'svelte';

const confirmQuit = vi.fn().mockResolvedValue(undefined);
vi.mock('../api', () => ({ confirmQuit }));
const { default: QuitConfirm } = await import('./QuitConfirm.svelte');

it.each([false, true])('supports Escape and confirms the requested exit (restart=%s)', async (restart) => {
  HTMLDialogElement.prototype.showModal ??= function () {
    this.open = true;
    this.querySelector<HTMLElement>('[autofocus]')?.focus();
  };
  HTMLDialogElement.prototype.close ??= function () { this.open = false; };
  confirmQuit.mockClear();
  const close = vi.fn();
  const target = document.createElement('div');
  document.body.append(target);
  const app = mount(QuitConfirm, { target, props: { restart, close } });
  const dialog = target.querySelector('[role="alertdialog"]')!;
  const [cancel, confirm] = dialog.querySelectorAll('button');
  await vi.waitFor(() => expect(document.activeElement).toBe(cancel));
  expect(dialog.getAttribute('aria-modal')).toBe('true');
  dialog.dispatchEvent(new Event('cancel', { cancelable: true }));
  expect(close).toHaveBeenCalledOnce();
  expect(confirmQuit).not.toHaveBeenCalled();
  expect(confirm.textContent).toBe(restart ? 'Restart Now' : 'Quit');
  confirm.click();
  expect(confirmQuit).toHaveBeenCalledExactlyOnceWith(restart);
  unmount(app);
  target.remove();
});
