import { adjustZoom } from './api';
import type { ZoomAction } from './api';

export function zoomActionFromKey(event: Pick<KeyboardEvent, 'metaKey' | 'ctrlKey' | 'altKey' | 'shiftKey' | 'key' | 'code' | 'defaultPrevented'>): ZoomAction | null {
  if (event.defaultPrevented || (!event.metaKey && !event.ctrlKey) || event.altKey) return null;
  if (event.key === '+' || event.key === '=' || event.code === 'Equal' || event.code === 'NumpadAdd') return 'in';
  if (event.key === '-' || event.key === '_' || event.code === 'Minus' || event.code === 'NumpadSubtract') return 'out';
  if (!event.shiftKey && (event.key === '0' || event.code === 'Digit0' || event.code === 'Numpad0')) return 'reset';
  return null;
}

export function installZoomShortcuts(onZoom = adjustZoom): () => void {
  const listener = (event: KeyboardEvent) => {
    const action = zoomActionFromKey(event);
    if (action) { event.preventDefault(); void onZoom(action).catch(() => {}); }
  };
  window.addEventListener('keydown', listener);
  return () => window.removeEventListener('keydown', listener);
}
