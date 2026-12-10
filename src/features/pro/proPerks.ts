/**
 * What Apex Pro includes, for the plans screen (plan 2026-12-10, owner answers). Pure.
 *
 * Only perks the build really delivers are shown: nothing says "coming soon" (Play may reject a paywall that lists
 * features the app does not have). A perk that is not built yet stays in this list with `ready` false and is hidden.
 * - Scans: shown only once the server enforces 5 / 20 / 300 (`scan_tiers_live` from get_app_config(), flipped on
 *   release day with scan_tiers), so the app never advertises limits the server is not enforcing yet.
 * - A better, faster scanner; rank cosmetics (badge styles, profile extras; Pro never earns Rank Points): not built.
 * With nothing ready, the screen shows NO_PERKS_LINE instead of an empty list.
 */
import type { AppConfig } from '../update/appConfig';

/** The values in docs/ui-migration/db/migrations/2026-12-06_scan_tiers.sql. */
export const SCAN_TIERS = { freeDaily: 5, proDaily: 20, proMonthly: 300 } as const;

export type Perk = { id: 'scans' | 'scanner' | 'rank_cosmetics'; title: string; detail: string; ready: (c: AppConfig) => boolean };

export const PRO_PERKS: readonly Perk[] = [
  {
    id: 'scans',
    title: `${SCAN_TIERS.proDaily} scans a day`,
    detail: `Free: ${SCAN_TIERS.freeDaily} a day`,
    ready: c => c.scanTiersLive,
  },
  { id: 'scanner', title: 'A better, faster scanner', detail: 'Sharper IDs, quicker results', ready: () => false },
  { id: 'rank_cosmetics', title: 'Rank badge styles and profile extras', detail: 'Cosmetic only: Pro never buys rank', ready: () => false },
];

export const NO_PERKS_LINE = 'Pro unlocks more scans and upcoming perks';

export function visiblePerks(c: AppConfig): Perk[] {
  return PRO_PERKS.filter(p => p.ready(c));
}
