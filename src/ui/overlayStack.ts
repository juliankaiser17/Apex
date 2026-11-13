/**
 * Stack of open sheets, drawers and modals. Escape and the Android back button close the top layer only (brief 4A.3,
 * §10). Back works without a native plugin: opening a layer pushes a history entry, so Capacitor's default back
 * handling (history.back) pops it and we close the layer; closing from the UI removes that entry again.
 */
type Layer = { id: number; close: () => void };

const stack: Layer[] = [];
let nextId = 1;
let ignorePops = 0;
let listening = false;

function onPopState() {
  if (ignorePops > 0) {
    ignorePops--;
    return;
  }
  stack.pop()?.close();
}

function onKeyDown(e: KeyboardEvent) {
  if (e.key !== 'Escape' || stack.length === 0) return;
  e.preventDefault();
  stack[stack.length - 1].close();
}

function listen() {
  if (listening || typeof window === 'undefined') return;
  listening = true;
  window.addEventListener('popstate', onPopState);
  window.addEventListener('keydown', onKeyDown);
}

/** Registers an open layer. Call the returned function when the layer closes (for any reason). */
export function pushLayer(close: () => void): () => void {
  listen();
  const layer: Layer = { id: nextId++, close };
  stack.push(layer);
  try {
    window.history.pushState({ ...window.history.state, apexLayer: layer.id }, '');
  } catch {
    /* history unavailable (e.g. sandboxed iframe): Escape and the UI still close it */
  }
  return () => {
    const i = stack.indexOf(layer);
    if (i === -1) return; // already popped by the back button
    stack.splice(i, 1);
    ignorePops++;
    try {
      window.history.back();
    } catch {
      ignorePops--;
    }
  };
}

/** Number of open layers (for tests and the dev gallery). */
export function openLayerCount(): number {
  return stack.length;
}
