/**
 * Home's first-entry stagger (polish 2d, DECISIONS D55): plays the first time Home appears in an app session (cold
 * start, or right after onboarding), never on a tab return, For you ↔ Friends, paging or refresh. Home is opened many
 * times a day, so after that everything just appears.
 * The motion itself is CSS (home.css, .hm-enter): transform + opacity keyframes run on the compositor while Home's data
 * is still loading. A group's class is dropped a little after its items finished, so later items (a refresh, the next
 * page, the other feed tab) mount without it.
 */
import { useEffect, useState } from 'react';

let entered = false;

/** True on Home's first mount in this app session. Pure initializer; the flag is set in an effect (StrictMode-safe). */
export function useFirstHomeEntry(): boolean {
  const [first] = useState(() => !entered);
  useEffect(() => {
    entered = true;
  }, []);
  return first;
}

/** The longest group (posts 1–3) ends at 180 + 260 ms; the class goes after that. */
export const ENTRY_WINDOW_MS = 700;
/** After this, a group that is still waiting for its items gives up the entrance. */
export const ENTRY_MAX_MS = 2500;

/**
 * Whether a group still carries the entry class: from `first` until ENTRY_WINDOW_MS after its items are on screen
 * (`ready`), or at once when `cancel` turns true (e.g. the user switched the feed tab).
 */
export function useEntryWindow(first: boolean, ready: boolean, cancel = false): boolean {
  const [on, setOn] = useState(first);
  useEffect(() => {
    if (!on) return;
    if (cancel) return setOn(false);
    if (!ready) return;
    const id = setTimeout(() => setOn(false), ENTRY_WINDOW_MS);
    return () => clearTimeout(id);
  }, [on, ready, cancel]);
  // a feed that loads late (slow network) just appears: no entrance seconds after Home opened
  useEffect(() => {
    if (!first) return;
    const id = setTimeout(() => setOn(false), ENTRY_MAX_MS);
    return () => clearTimeout(id);
  }, [first]);
  return on;
}

/** Test hook: let the next Home mount play the entry again. */
export function resetHomeEntryForTests(): void {
  entered = false;
}
