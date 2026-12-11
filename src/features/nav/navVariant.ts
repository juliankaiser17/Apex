/**
 * Tab bar variants for the Profile tab (owner, 2026-12-11; DECISIONS D53). TEMPORARY: three ways to reach Profile,
 * built for screenshots. The owner picks one; then the other two and this switch are removed.
 *
 * - 'current'       today's bar: Home · Map · [Scan] · Feed · Garage (default until the pick)
 * - 'replace-map'   Home · Feed · [Scan] · Garage · Profile; a Map button in the Home header
 * - 'replace-feed'  Home · Map · [Scan] · Garage · Profile; a Feed button in the Home header
 * - 'header-avatar' the bar unchanged; a round avatar button at the top right of every screen (Home, Map, Feed,
 *                   Garage, Profile)
 *
 * Dev switch: localStorage['apex.navVariant'] (read at launch).
 */
export type NavVariant = 'current' | 'replace-map' | 'replace-feed' | 'header-avatar';

export const NAV_VARIANTS: readonly NavVariant[] = ['current', 'replace-map', 'replace-feed', 'header-avatar'];
export const NAV_VARIANT_KEY = 'apex.navVariant';

let cached: NavVariant | null = null;

export function navVariant(): NavVariant {
  if (cached) return cached;
  let v: string | null = null;
  try {
    v = typeof localStorage !== 'undefined' ? localStorage.getItem(NAV_VARIANT_KEY) : null;
  } catch {
    /* storage unavailable */
  }
  cached = (NAV_VARIANTS as readonly string[]).includes(v ?? '') ? (v as NavVariant) : 'current';
  return cached;
}

export type BarTab = 'home' | 'map' | 'social' | 'garage' | 'profile';

/** The four side tabs of the bar, left to right (the Scan button sits in the middle). */
export function barTabs(v: NavVariant = navVariant()): [BarTab, BarTab, BarTab, BarTab] {
  if (v === 'replace-map') return ['home', 'social', 'garage', 'profile'];
  if (v === 'replace-feed') return ['home', 'map', 'garage', 'profile'];
  return ['home', 'map', 'social', 'garage'];
}

/** The tab the bar no longer has, reached from a Home header button instead. */
export function headerShortcut(v: NavVariant = navVariant()): 'map' | 'social' | null {
  return v === 'replace-map' ? 'map' : v === 'replace-feed' ? 'social' : null;
}

export const showHeaderAvatar = (v: NavVariant = navVariant()) => v === 'header-avatar';
