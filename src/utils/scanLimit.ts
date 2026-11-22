import type { UserProfile } from '../types/apex';

export const FREE_DAILY_SCAN_LIMIT = 10;

/** Local calendar-day string, e.g. "2026-11-04" — used to detect day rollover. */
export function todayDateString(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

/** Scans used today, accounting for a day rollover the caller hasn't persisted yet. */
export function getScansUsedToday(user: Pick<UserProfile, 'freeScansUsedToday' | 'freeScansResetDate'>): number {
  if (user.freeScansResetDate !== todayDateString()) return 0;
  return user.freeScansUsedToday || 0;
}

export function getFreeScansRemaining(user: Pick<UserProfile, 'freeScansUsedToday' | 'freeScansResetDate'>): number {
  return Math.max(0, FREE_DAILY_SCAN_LIMIT - getScansUsedToday(user));
}

export function canStartScan(user: Pick<UserProfile, 'isPremium' | 'freeScansUsedToday' | 'freeScansResetDate'>): boolean {
  return Boolean(user.isPremium) || getFreeScansRemaining(user) > 0;
}
