// Stub for any direct @tauri-apps/* imports during Vite visual preview.
export type UnlistenFn = () => void;

export async function invoke<T>(): Promise<T> {
  return undefined as T;
}

export async function listen(): Promise<UnlistenFn> {
  return () => {};
}

export function getCurrentWebview() {
  return { onDragDropEvent: async () => () => {} };
}

export function getCurrentWindow() {
  return { outerSize: async () => ({ width: 780, height: 520 }) };
}
