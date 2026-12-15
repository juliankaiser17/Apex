/**
 * How long, and how often, the app checks the server for Pro after a purchase or a restore (2026-12-16).
 *
 * The webhook usually turns Pro on within seconds. Before this, the app checked for 12 s (7.5 s on restore), said
 * "Payment done" and stopped until the app was reopened, so a slower confirmation never showed on screen.
 * Now one shared check runs for about 2 minutes: quick at first, then slower. Screens may stop waiting
 * sooner (Restore shows its answer after 15 s); the check itself keeps going in the background. When Pro turns on,
 * the Pro status store updates and the scan count reloads (scanQuotaClient subscribes to it).
 */

/** The whole background check. */
export const CONFIRM_WINDOW_MS = 120_000;
/** How long a Restore button waits on screen before it answers "Purchase found, confirming". */
export const RESTORE_SCREEN_WAIT_MS = 15_000;

const STEPS = [1500, 2000, 2000, 3000, 3000, 5000, 5000, 8000, 10_000, 15_000, 15_000, 20_000, 30_000];

/** Delays between checks: quick first, then slower, adding up to at most `windowMs`. */
export function confirmDelays(windowMs: number = CONFIRM_WINDOW_MS): number[] {
  const out: number[] = [];
  let sum = 0;
  for (const d of STEPS) {
    if (sum + d > windowMs) break;
    out.push(d);
    sum += d;
  }
  return out;
}

export type WatchDeps = {
  /** One server check: true once Pro is on. A throw counts as "not yet". */
  check: () => Promise<boolean>;
  sleep: (ms: number) => Promise<void>;
  /** False once the account changed or signed out: the watch stops. */
  stillValid: () => boolean;
  /** True when a new purchase or restore asked again: the schedule starts over. Read once per step. */
  takeRestart: () => boolean;
};

/** Checks now, then after each delay, until Pro is on (true), the account changes or the schedule ends (false). */
export async function watchUntilPro(delays: number[], deps: WatchDeps): Promise<boolean> {
  const once = async () => {
    try {
      return await deps.check();
    } catch {
      return false;
    }
  };
  if (!deps.stillValid()) return false;
  if (await once()) return true;
  for (let i = 0; i < delays.length; i++) {
    await deps.sleep(delays[i]);
    if (!deps.stillValid()) return false;
    if (await once()) return true;
    if (deps.takeRestart()) i = -1;
  }
  return false;
}
