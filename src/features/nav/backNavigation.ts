/**
 * Android back button at app level (owner / tester report, 2026-11-26; DECISIONS D37). No native plugin: Capacitor's
 * default back handling steps back through the WebView history and leaves the app only when there is none, so:
 *   - open sheets / modals: closed first by the layer stack (src/ui/overlayStack.ts), unchanged;
 *   - the scanner or a card's detail view: closed;
 *   - a tab you came from: back returns to it (each tab change adds one history entry);
 *   - a tab other than Home with nothing behind it: back goes to Home;
 *   - Home: the first back shows "Press back again to exit"; a second back within 2 s leaves the app.
 * History layout: [exit sentinel] [armed: current tab] [tab] [tab] … [layers…]
 */
import { useApexStore } from '../../store/useApexStore';
import { pushRootEntry, setRootBackHandler } from '../../ui/overlayStack';

type Tab = ReturnType<typeof useApexStore.getState>['activeTab'];
const EXIT_WINDOW_MS = 2000;
export const backCopy = { pressAgain: 'Press back again to exit' };

let started = false;
let fromBack = false; // the next tab change is ours (do not record it)
let exitArmedTimer: number | null = null;

function arm(tab: Tab) {
  pushRootEntry({ apexRoot: 'tab', tab });
}

function showToast(text: string) {
  if (typeof document === 'undefined') return;
  const el = document.createElement('div');
  el.setAttribute('role', 'status');
  el.setAttribute('data-testid', 'back-exit-toast');
  el.textContent = text;
  el.style.cssText =
    'position:fixed;left:50%;bottom:calc(110px + env(safe-area-inset-bottom));transform:translateX(-50%);z-index:9999;' +
    'background:rgba(20,20,22,.96);color:#f0ebe3;border:1px solid rgba(255,255,255,.12);border-radius:999px;' +
    'padding:10px 16px;font:500 13px/1.2 Barlow,system-ui,sans-serif;pointer-events:none;';
  document.body.appendChild(el);
  window.setTimeout(() => el.remove(), EXIT_WINDOW_MS);
}

function goTab(tab: Tab) {
  if (useApexStore.getState().activeTab === tab) return;
  fromBack = true;
  useApexStore.getState().setActiveTab(tab);
}

function onRootBack(state: unknown) {
  const s = useApexStore.getState();
  const st = (state ?? {}) as { apexRoot?: string; tab?: Tab };

  // full-screen views that are not layers: close them and keep the user where they were
  if (s.scannerOpen) {
    s.setScannerOpen(false);
    arm(s.activeTab);
    return;
  }
  if (s.selectedCardForDetail) {
    s.setSelectedCardForDetail(null);
    arm(s.activeTab);
    return;
  }

  if (st.apexRoot === 'tab' && st.tab) {
    goTab(st.tab);
    return;
  }

  // the exit sentinel: away from Home → go Home; on Home → ask for a second press
  if (s.activeTab !== 'home') {
    goTab('home');
    arm('home');
    return;
  }
  showToast(backCopy.pressAgain);
  if (exitArmedTimer !== null) window.clearTimeout(exitArmedTimer);
  exitArmedTimer = window.setTimeout(() => {
    exitArmedTimer = null;
    // no second press: stay in the app and re-arm
    arm(useApexStore.getState().activeTab);
  }, EXIT_WINDOW_MS);
}

/** Safe to call more than once (StrictMode). */
export function startBackNavigation(): void {
  if (started || typeof window === 'undefined') return;
  started = true;
  try {
    window.history.replaceState({ apexRoot: 'exit' }, '');
  } catch {
    return; // no history API: the app keeps the default behaviour
  }
  let tab = useApexStore.getState().activeTab;
  arm(tab);
  setRootBackHandler(onRootBack);
  useApexStore.subscribe(state => {
    if (state.activeTab === tab) return;
    tab = state.activeTab;
    if (fromBack) {
      fromBack = false;
      return;
    }
    if (exitArmedTimer !== null) {
      // the user navigated during the 2 s window: cancel the exit prompt, the new entry re-arms
      window.clearTimeout(exitArmedTimer);
      exitArmedTimer = null;
    }
    pushRootEntry({ apexRoot: 'tab', tab });
  });
  void listenToNativeBack();
}

/**
 * On the phone the back key goes through Capacitor's App plugin. Without a listener it only steps back in the WebView
 * history and does nothing when there is none, so it could never leave the app; with this listener: history left →
 * step back (the layers and onRootBack above decide what that means); none left (the exit sentinel) → leave the app
 * if the "press again" prompt is showing, otherwise show it.
 */
async function listenToNativeBack(): Promise<void> {
  try {
    const { Capacitor } = await import('@capacitor/core');
    if (!Capacitor.isNativePlatform()) return;
    const { App } = await import('@capacitor/app');
    await App.addListener('backButton', ({ canGoBack }) => {
      if (canGoBack) {
        window.history.back();
        return;
      }
      if (exitArmedTimer !== null) {
        void App.exitApp();
        return;
      }
      onRootBack({ apexRoot: 'exit' });
    });
  } catch {
    /* plugin missing in an older build: Android keeps its default (back closes the app) */
  }
}
