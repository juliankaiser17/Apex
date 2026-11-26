/**
 * XP means TOTAL XP everywhere (owner decision 2026-11-26, OQ-28 / DECISIONS D42). The level comes from the total with
 * the server's own table (`calculate_level_from_xp`, used by claim_mission_reward and the profiles trigger in
 * 2026-11-26_total_xp.sql); keep these thresholds identical to it. The protected `utils/mastery.ts` (XP inside a level)
 * is only used here for the tier name and badge colours.
 */
import { getProgressToNextLevel } from '../../utils/mastery';

/** Total XP at which each level starts: level 1 at 0, level 2 at 500 … level 10 at 20,000 (the server's maximum). */
export const LEVEL_FLOORS = [0, 500, 1200, 2200, 3500, 5200, 7500, 10500, 14500, 20000] as const;
export const MAX_LEVEL = LEVEL_FLOORS.length;

export function levelFromTotalXp(xp: number): number {
  const x = Math.max(0, Math.floor(Number.isFinite(xp) ? xp : 0));
  let level = 1;
  for (let i = 1; i < LEVEL_FLOORS.length; i++) if (x >= LEVEL_FLOORS[i]) level = i + 1;
  return level;
}

/** Same shape as `getProgressToNextLevel`, computed from total XP. */
export function getTotalXpProgress(xp: number) {
  const total = Math.max(0, Math.floor(Number.isFinite(xp) ? xp : 0));
  const level = levelFromTotalXp(total);
  const floor = LEVEL_FLOORS[level - 1];
  const isMaxLevel = level >= MAX_LEVEL;
  const next = isMaxLevel ? floor : LEVEL_FLOORS[level];
  const currentXp = total - floor;
  const requiredXp = isMaxLevel ? 0 : next - floor;
  const percentage = isMaxLevel ? 100 : Math.min(100, Math.max(0, Math.round((currentXp / requiredXp) * 100)));
  const base = getProgressToNextLevel(level, 0);
  return { ...base, level, currentXp, requiredXp, percentage, isMaxLevel, totalXp: total };
}
