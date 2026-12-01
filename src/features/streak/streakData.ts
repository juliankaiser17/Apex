/**
 * Data and copy for the new Daily streak sheet (png/StreakModal.png). Real values only (DECISIONS D7):
 * - streak state and today's reward come from the app's own engine (`getAuthoritativeStreak`, `STREAK_REWARDS`);
 * - the week strip is the current calendar week, with the days the running streak covers marked as claimed;
 * - milestones are the app's real streak badges (the mockup's "×1.10 XP" multipliers do not exist in the app);
 * - no "best" streak is stored anywhere, so it is not shown.
 */
import { APEX_BADGE_DEFINITIONS } from '../../utils/badgeCatalog';
import { getAuthoritativeStreak, STREAK_REWARDS, type StreakReward } from '../../utils/streak';
import { isMonetizationEnabled } from '../../ui/flags';

export const streakCopy = {
  title: 'Daily streak',
  close: 'Close',
  dayStreak: 'Day streak',
  todaysBonus: "Today's bonus",
  tomorrowsBonus: "Tomorrow's bonus",
  resetsIn: (t: string) => `Resets in ${t}`,
  availableIn: (t: string) => `Available in ${t}`,
  reward: (r: StreakReward) =>
    isMonetizationEnabled()
      ? `+${r.xp.toLocaleString('en-US')} XP · ${r.coins.toLocaleString('en-US')} coins`
      : `+${r.xp.toLocaleString('en-US')} XP`,
  claim: 'Claim',
  claimed: 'Claimed',
  claimedToday: 'Claimed today',
  week: 'This week',
  dayState: { claimed: 'claimed', today: 'today, not claimed yet', open: 'not claimed' },
  freezes: (n: number) => `${n} streak ${n === 1 ? 'freeze' : 'freezes'}`,
  freezesDesc: 'Protects your streak if you miss a day',
  getMore: 'Get more',
  milestones: 'Milestones',
  days: (n: number) => `${n} days`,
  next: (have: number, need: number) => `Next · ${have} / ${need}`,
  reached: 'reached',
} as const;

const DAY_MS = 86_400_000;
const WEEKDAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'] as const;
const midnight = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();

export type DayState = 'claimed' | 'today' | 'open';
export interface WeekDay {
  label: string;
  state: DayState;
  isToday: boolean;
}
export interface Milestone {
  days: number;
  /** The badge this streak length unlocks. */
  badge: string;
  reached: boolean;
  next: boolean;
}
export interface StreakView {
  /** The running streak: 0 when it was never started or has lapsed. */
  streak: number;
  claimedToday: boolean;
  /** Today's reward while it can be claimed; tomorrow's once today is claimed. */
  reward: StreakReward;
  week: WeekDay[];
  milestones: Milestone[];
  /** Milliseconds to the next local midnight (when the claim resets). */
  resetMs: number;
}

/** The app's streak badges ("streak_7" → 7 days), in ascending order. */
const STREAK_BADGES = APEX_BADGE_DEFINITIONS.map(b => ({ days: Number(/^streak_(\d+)$/.exec(b.slug)?.[1]), badge: b.name }))
  .filter(b => Number.isFinite(b.days))
  .sort((a, b) => a.days - b.days);

export function buildStreakView(streakDays: number, streakLastAt: string | null | undefined, now: Date): StreakView {
  const info = getAuthoritativeStreak(streakDays, streakLastAt ?? null, now);
  // The streak is still running if it was claimed today or yesterday; otherwise the next claim starts again at 1.
  const alive = info.isClaimedToday || info.diffDays === 1;
  const streak = alive ? info.currentStreak : 0;
  const reward = info.isClaimedToday ? STREAK_REWARDS[info.currentStreak % 7] ?? STREAK_REWARDS[0] : info.reward;

  const today = midnight(now);
  const lastDay = info.isClaimedToday ? today : today - DAY_MS; // the last claimed day of a running streak
  const firstDay = lastDay - (streak - 1) * DAY_MS;
  const monday = today - ((now.getDay() + 6) % 7) * DAY_MS;
  const week = WEEKDAYS.map((label, i): WeekDay => {
    const day = midnight(new Date(monday + i * DAY_MS + DAY_MS / 2)); // midday keeps DST days on the right date
    const isToday = day === today;
    const claimed = streak > 0 && day >= firstDay - DAY_MS / 2 && day <= lastDay + DAY_MS / 2 && day <= today;
    return { label, isToday, state: claimed ? 'claimed' : isToday ? 'today' : 'open' };
  });

  const nextIndex = STREAK_BADGES.findIndex(b => streak < b.days);
  const milestones = STREAK_BADGES.map((b, i) => ({ ...b, reached: streak >= b.days, next: i === nextIndex }));

  return { streak, claimedToday: info.isClaimedToday, reward, week, milestones, resetMs: today + DAY_MS - now.getTime() };
}

/** 18760000 → "05:12:40" */
export function formatClock(ms: number): string {
  const s = Math.max(0, Math.floor(ms / 1000));
  const p = (n: number) => String(n).padStart(2, '0');
  return `${p(Math.floor(s / 3600))}:${p(Math.floor((s % 3600) / 60))}:${p(s % 60)}`;
}
