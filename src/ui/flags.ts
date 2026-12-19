/**
 * NEW_UI flag (brief §13). The new UI is the default in every build (D58, owner 2026-12-14: release builds must
 * never depend on the untracked .env.local). Off only with VITE_NEW_UI=false at build time, or in a dev build when
 * localStorage "apex.newUi" is "0". Release builds are checked by scripts/check-release-config.mjs.
 */
const STORAGE_KEY = 'apex.newUi';

export function isNewUiEnabled(): boolean {
  if (import.meta.env.VITE_NEW_UI === 'false') return false;
  if (import.meta.env.DEV) {
    try {
      return !(typeof localStorage !== 'undefined' && localStorage.getItem(STORAGE_KEY) === '0');
    } catch {
      return true;
    }
  }
  return true;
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
   * Profile header "share" icon (D53, owner 2026-12-11): the system share sheet with a text and the Play Store link
   * (rankText.shareText). On the web: Web Share, else the link is copied.
   */
  profileShare: true,
} as const;

/**
 * COMPOSER_EXTRAS (owner decision, DECISIONS D16): the composer controls that need the new `posts` columns and the
 * `post_media` table (docs/ui-migration/db/migrations/2026-11-19_posts_composer.sql): more than one photo, crop,
 * alt text, show location, who can comment, visibility, allow sharing. **On** since the owner confirmed on 2026-11-19
 * that the migration is applied (OPEN_QUESTIONS OQ-16). Off again with VITE_COMPOSER_EXTRAS=false at build time
 * (for example after running the rollback), or (dev/testing) localStorage "apex.composerExtras" = "0".
 */
export function isComposerExtrasEnabled(): boolean {
  if (import.meta.env.VITE_COMPOSER_EXTRAS === 'false') return false;
  try {
    return !(typeof localStorage !== 'undefined' && localStorage.getItem('apex.composerExtras') === '0');
  } catch {
    return true;
  }
}

/**
 * A2 step 2 (protected-change window 1; DECISIONS D19 B, D23): the server applies the location rules (migration
 * 2026-11-20_location_sharing.sql, live and verified 2026-11-20), so the scanner sends the measured position and the
 * server keeps it owner-only. On by default. Build with `VITE_SERVER_LOCATION_SHARING=false` BEFORE any rollback of
 * that migration: then the scanner blurs on the phone again, as before.
 */
export function isServerLocationSharingLive(): boolean {
  return import.meta.env.VITE_SERVER_LOCATION_SHARING !== 'false';
}

export function setNewUiEnabled(on: boolean): void {
  try {
    if (on) localStorage.removeItem(STORAGE_KEY);
    else localStorage.setItem(STORAGE_KEY, '0');
  } catch {
    /* storage unavailable: the flag stays at its build-time value */
  }
}

const MONETIZATION_STORAGE_KEY = 'apex.monetization';

/**
 * Master switch for all user-facing monetisation (Apex Pro paywall/upsells, Coin Shop, Skin Shop, coin reward UI,
 * and creator referrals). Off by default unless `VITE_MONETIZATION_ENABLED === 'true'` (or in dev builds with
 * `localStorage['apex.monetization'] === '1'` when `VITE_MONETIZATION_ENABLED !== 'false'`).
 * Existing subscriber entitlements (`apex_entitlements`) and purchase restoration remain active even when off.
 */
export function isMonetizationEnabled(): boolean {
  if (import.meta.env.VITE_MONETIZATION_ENABLED === 'false') return false;
  if (import.meta.env.VITE_MONETIZATION_ENABLED === 'true') return true;
  if (import.meta.env.DEV) {
    try {
      return typeof localStorage !== 'undefined' && localStorage.getItem(MONETIZATION_STORAGE_KEY) === '1';
    } catch {
      return false;
    }
  }
  return false;
}

/**
 * LOOKS (DECISIONS D62): animated profile banners, avatar decorations and the chosen cover car. Needs the migration
 * docs/ui-migration/db/migrations/2026-12-18_looks.sql (APPLY_looks.md), so it is OFF until a build sets
 * VITE_LOOKS=true. VITE_LOOKS=false always wins; otherwise (dev/testing) localStorage "apex.looks" = "1" turns it on.
 * Off: nothing about Looks shows anywhere and no Looks call is made.
 */
export function isLooksEnabled(): boolean {
  if (import.meta.env.VITE_LOOKS === 'false') return false;
  if (import.meta.env.VITE_LOOKS === 'true') return true;
  try {
    return typeof localStorage !== 'undefined' && localStorage.getItem('apex.looks') === '1';
  } catch {
    return false;
  }
}
