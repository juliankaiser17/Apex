/**
 * "Rank this week" for the Home Today strip (navigation map, D54): the rank points you earned since Monday 00:00 UTC.
 * Summed on the phone from your own `economy_ledger` rows (row security: own rows readable; only server functions
 * write them). Guests and offline: null (the card then shows your rank without a weekly number).
 */
import { create } from 'zustand';
import { isValidUuid, supabase } from '../../lib/supabase';

/** Monday 00:00 UTC of the week containing `now`. */
export function weekStartUtc(now: Date = new Date()): Date {
  const d = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));
  const back = (d.getUTCDay() + 6) % 7; // Monday = 0
  d.setUTCDate(d.getUTCDate() - back);
  return d;
}

export function sumPoints(rows: unknown): number {
  if (!Array.isArray(rows)) return 0;
  let n = 0;
  for (const r of rows) {
    const a = Number((r as { amount?: unknown })?.amount);
    if (Number.isFinite(a)) n += a;
  }
  return Math.max(0, Math.round(n));
}

export const useRankWeek = create<{ points: number | null; loadedFor: string | null }>(() => ({ points: null, loadedFor: null }));

export async function loadRankWeek(meId: string | undefined, now: Date = new Date()): Promise<void> {
  if (!isValidUuid(meId) || !meId) {
    useRankWeek.setState({ points: null, loadedFor: null });
    return;
  }
  const { data, error } = await supabase
    .from('economy_ledger')
    .select('amount')
    .eq('user_id', meId)
    .eq('currency_type', 'rank_points')
    .gte('created_at', weekStartUtc(now).toISOString())
    .limit(1000);
  if (error) return; // keep what we had
  useRankWeek.setState({ points: sumPoints(data), loadedFor: meId });
}

export const weekCopy = {
  label: 'This week',
  points: (n: number) => `+${n.toLocaleString()} RP`,
  sheetTitle: 'Rank this week',
  sheetLine: (n: number | null) => (n === null ? 'Sign in to earn rank points.' : n === 0 ? 'No rank points yet this week. Scan a car to earn some.' : `You earned ${n.toLocaleString()} rank points since Monday.`),
  resets: 'Weeks start on Monday (UTC).',
  ladder: 'Rank ladder',
  board: 'Leaderboard',
} as const;
