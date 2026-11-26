/**
 * Stack of open sheets, drawers and modals. Escape and the Android back button close the top layer only (brief 4A.3,
 * §10). Back works without a native plugin: each open layer owns one history entry, so Capacitor's default back
 * handling (history.back) pops it and we close the layer; closing from the UI removes that entry again.
 *
 * History is reconciled once per task (sync), not on every push/release. React StrictMode mounts, unmounts and mounts
 * again in dev; applying push → back → push immediately let the queued back() land after the second push, so a later
 * close went one entry too far (out of the app). Reconciling the net difference avoids that.
 */
type Layer = { close: () => void };

const stack: Layer[] = [];
let pushedDepth = 0; // history entries we own and have not popped
let ignorePops = 0; // popstate events caused by our own history.go(-n)
let scheduled = false;
let listening = false;

function sync() {
  scheduled = false;
  try {
    while (pushedDepth < stack.length) {
      pushedDepth++;
      window.history.pushState({ ...window.history.state, apexLayer: pushedDepth }, '');
    }
    if (pushedDepth > stack.length) {
      const n = pushedDepth - stack.length;
      pushedDepth = stack.length;
      ignorePops++;
      window.history.go(-n);
    }
  } catch {
    /* history unavailable (e.g. sandboxed iframe): Escape and the UI still close layers */
  }
}

function schedule() {
  if (scheduled) return;
  scheduled = true;
  setTimeout(sync, 0);
}

// Below the layers: app-level back (tabs, double back to exit; src/features/nav/backNavigation.ts). It only ever sees a
// back press when no layer is open, so sheets keep their behaviour.
let rootBack: ((state: unknown) => void) | null = null;

export function setRootBackHandler(fn: (state: unknown) => void): void {
  rootBack = fn;
  listen();
}

/** Adds an app-level history entry (a tab change) when no layer is open; false while layers own the top. */
export function pushRootEntry(state: Record<string, unknown>): boolean {
  if (stack.length > 0 || pushedDepth > 0) return false;
  try {
    window.history.pushState(state, '');
    return true;
  } catch {
    return false;
  }
}

function onPopState(e: PopStateEvent) {
  if (ignorePops > 0) {
    ignorePops--;
    return;
  }
  if (stack.length === 0 && pushedDepth === 0) {
    rootBack?.(e.state);
    return;
  }
  // the user pressed back: our top entry is gone; close the top layer
  if (pushedDepth > 0) pushedDepth--;
  stack.pop()?.close();
  schedule();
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
  const layer: Layer = { close };
  stack.push(layer);
  schedule();
  return () => {
    const i = stack.indexOf(layer);
    if (i === -1) return; // already popped by the back button
    stack.splice(i, 1);
    schedule();
  };
}

/** Number of open layers (for tests and the dev gallery). */
export function openLayerCount(): number {
  return stack.length;
}
