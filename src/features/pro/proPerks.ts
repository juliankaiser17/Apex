/**
 * What Apex Pro includes, for the plans screen (plan 2026-12-10, owner answers). Pure.
 *
 * Only perks the build really delivers are shown: nothing says "coming soon" (Play may reject a paywall that lists
 * features the app does not have). A perk that is not built yet stays in this list with `ready` false and is hidden.
 * - Scans: shown only once the server enforces the tiers (`scan_tiers_live` from get_app_config()), so the app never
 *   advertises limits the server is not enforcing yet. Its numbers are the server's caps (apex_settings via
 *   get_app_config(), 2026-12-11 one-source rule); SCAN_TIERS only when the config has no caps.
 * - Looks (DECISIONS D62): the 19 Pro banners and avatar decorations, shown only while the Looks flag is on (the caller
 *   passes isLooksEnabled(); this file stays free of build flags so Node tests can import it). Cosmetic only.
 * - A better, faster scanner: not built.
 * With nothing ready, the screen shows NO_PERKS_LINE instead of an empty list.
 */
import type { AppConfig } from '../update/appConfig';

/** Fallback only: the seeds in docs/ui-migration/db/migrations/2026-12-06_scan_tiers.sql. The live caps are in apex_settings. */
export const SCAN_TIERS = { freeDaily: 5, proDaily: 20, proMonthly: 300 } as const;

export type TierCaps = { freeDaily: number; proDaily: number; proMonthly: number };

/** The caps the server enforces (get_app_config()); a missing one falls back to SCAN_TIERS. */
export function tierCaps(c: AppConfig): TierCaps {
  const s = c.scanCaps;
  return {
    freeDaily: s?.freeDaily ?? SCAN_TIERS.freeDaily,
    proDaily: s?.proDaily ?? SCAN_TIERS.proDaily,
    proMonthly: s?.proMonthly ?? SCAN_TIERS.proMonthly,
  };
}

export type PerkId = 'scans' | 'scanner' | 'rank_cosmetics';
export type PerkOpts = { looks?: boolean };
export type Perk = { id: PerkId; title: (k: TierCaps) => string; detail: (k: TierCaps) => string; ready: (c: AppConfig, o: PerkOpts) => boolean };
export type ShownPerk = { id: PerkId; title: string; detail: string };

export const PRO_PERKS: readonly Perk[] = [
  {
    id: 'scans',
    title: k => `${k.proDaily} scans a day`,
    detail: k => `Free: ${k.freeDaily} a day`,
    ready: c => c.scanTiersLive,
  },
  { id: 'scanner', title: () => 'A better, faster scanner', detail: () => 'Sharper IDs, quicker results', ready: () => false },
  { id: 'rank_cosmetics', title: () => 'Animated profile looks', detail: () => '19 Pro banners and avatar decorations · cosmetic only', ready: (_c, o) => o.looks === true },
];

export const NO_PERKS_LINE = 'Pro unlocks more scans and upcoming perks';

export function visiblePerks(c: AppConfig, o: PerkOpts = {}): ShownPerk[] {
  const k = tierCaps(c);
  return PRO_PERKS.filter(p => p.ready(c, o)).map(p => ({ id: p.id, title: p.title(k), detail: p.detail(k) }));
}
