/**
 * NEW_UI flag (brief §13): the new UI is built in parallel and stays off by default until the P12 cutover.
 * On when VITE_NEW_UI=true at build time, or (dev/testing) when localStorage "apex.newUi" is "1".
 * Nothing reads it yet in P1; screens will switch on it from P3 onward.
 */
const STORAGE_KEY = 'apex.newUi';

export function isNewUiEnabled(): boolean {
  if (import.meta.env.VITE_NEW_UI === 'true') return true;
  try {
    return typeof localStorage !== 'undefined' && localStorage.getItem(STORAGE_KEY) === '1';
  } catch {
    return false;
  }
}

/**
 * Features shown in the mockups that have no backend yet. They stay hidden (off) until one exists, so nothing
 * pretends to work (APEX_SESSION_PROMPT §3.4). DECISIONS D2.
 */
export const featureFlags = {
  /** Settings "Allow comments": no setting is stored anywhere. */
  commentSettings: false,
  /**
   * Streak sheet "N streak freezes · Get more": the store can sell a freeze (`purchaseStreakFreeze`), but nothing
   * ever uses one (`claimDailyStreak` never passes `hasStreakFreeze`), so the row would promise protection that
   * does not exist. OPEN_QUESTIONS B-9.
   */
  streakFreeze: false,
  /**
   * Profile header "share" icon: profiles have no link or share target yet. It appears with the share sheet
   * (work queue item 8).
   */
  profileShare: false,
} as const;

export function setNewUiEnabled(on: boolean): void {
  try {
    if (on) localStorage.setItem(STORAGE_KEY, '1');
    else localStorage.removeItem(STORAGE_KEY);
  } catch {
    /* storage unavailable: the flag stays at its build-time value */
  }
}
