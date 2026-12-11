/**
 * Data for the Rank board (work queue item 5; DECISIONS D14, D53).
 *
 * Since Update 1 the board ranks by the season's rank points (profiles.rank_points, written only by the server through
 * award_rank_points / sync_my_rank_points), shown with each spotter's rank and tier. It reads only public rank columns
 * plus handle and avatar, never other users' level / XP / spots (which unblocks the later column lock).
 * - a spotter with 0 rank points is "Unranked" (D10) and not listed;
 * - Country / City use the `profiles.country` / `city` columns; Friends = you and your accepted friends;
 * - your own position = 1 + the number of spotters with more rank points in that scope (a count, no rows).
 * Nothing is invented: no weekly score and no rank change (no history exists).
 */
import { isValidUuid, supabase } from '../../lib/supabase';
import type { RankName, RankTier } from '../../types/dbUpdate1';
import { RANK_NAMES } from './rankMath';

export type RankScope = 'global' | 'country' | 'city' | 'friends';

export const RANK_LIMIT = 200;

export interface RankRow {
  id: string;
  handle: string;
  avatarUrl: string | null;
  points: number;
  rank: RankName | null;
  tier: RankTier | null;
}

export const rankCopy = {
  scopes: { global: 'Global', country: 'Country', city: 'City', friends: 'Friends' } as Record<RankScope, string>,
  caption: (scope: RankScope, place: string | null, season: string | null) => {
    const what = `${season ?? 'This season'} · rank points`;
    return scope === 'global' ? `All spotters · ${what}` : scope === 'friends' ? `You and your friends · ${what}` : `${place ?? ''} · ${what}`;
  },
  unranked: 'Unranked',
  unrankedSub: 'Scan a car to get ranked',
  guestSub: 'Sign in to appear in the rankings',
  you: '(you)',
  points: (n: number) => `${n.toLocaleString('en-US')} RP`,
  noPlace: (scope: 'country' | 'city') => `Your ${scope} is not set, so there is no ${scope} ranking yet.`,
  empty: 'No ranked spotters here yet.',
  emptyFriends: 'Add friends in the Friends tab to compare your rank.',
  error: 'Could not load the rankings. Check your connection.',
  retry: 'Retry',
  unavailable: 'Unavailable',
  list: 'Rankings',
  openProfile: (h: string, rank: number) => `#${rank} @${h}. Open profile`,
} as const;

/** D10 / D53: no rank points this season means not ranked. */
export function isUnranked(points: number | null | undefined): boolean {
  return !(typeof points === 'number' && points > 0);
}

type Row = Record<string, unknown>;
const num = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) ? Math.max(0, Math.floor(v)) : 0);

export function toRankRow(r: Row): RankRow {
  const rank = typeof r.rank === 'string' && (RANK_NAMES as readonly string[]).includes(r.rank) ? (r.rank as RankName) : null;
  const tier = r.rank_tier === 1 || r.rank_tier === 2 || r.rank_tier === 3 ? (r.rank_tier as RankTier) : null;
  return {
    id: String(r.id ?? ''),
    handle: String(r.username ?? '').replace(/^@/, ''),
    avatarUrl: typeof r.avatar_url === 'string' && r.avatar_url ? r.avatar_url : null,
    points: num(r.rank_points),
    rank,
    tier,
  };
}

export interface ScopeInput {
  scope: RankScope;
  city?: string | null;
  country?: string | null;
  /** Account ids of accepted friends (Friends scope). */
  friendIds?: string[];
  meId?: string | null;
}

/** Why a scope cannot be ranked before any read (no place set), or null. */
export function scopeBlocked(input: ScopeInput): 'noPlace' | null {
  if (input.scope === 'city' && !(input.city || '').trim()) return 'noPlace';
  if (input.scope === 'country' && !(input.country || '').trim()) return 'noPlace';
  return null;
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any -- the query builder type is not exported in a usable form
function scoped(q: any, input: ScopeInput) {
  if (input.scope === 'city') return q.ilike('city', (input.city || '').trim());
  if (input.scope === 'country') return q.ilike('country', (input.country || '').trim());
  if (input.scope === 'friends') {
    const ids = [...new Set([...(input.friendIds ?? []), input.meId ?? ''])].filter(isValidUuid);
    return q.in('id', ids.length ? ids : ['00000000-0000-0000-0000-000000000000']);
  }
  return q;
}

/** The top of a scope by rank points, best first (ties: handle). Throws on a failed read. */
export async function fetchBoard(input: ScopeInput): Promise<RankRow[]> {
  const q = supabase.from('profiles').select('id, username, avatar_url, rank_points, rank, rank_tier').gt('rank_points', 0);
  const { data, error } = await scoped(q, input).order('rank_points', { ascending: false }).order('username', { ascending: true }).limit(RANK_LIMIT);
  if (error) throw error;
  return ((data as Row[]) ?? []).map(toRankRow);
}

/**
 * Your position in a scope: 1 + spotters with more rank points.
 * Null when it cannot be known (guest, unranked, read failed).
 */
export async function fetchMyRank(input: ScopeInput & { points: number }): Promise<number | null> {
  if (!input.meId || !isValidUuid(input.meId) || isUnranked(input.points)) return null;
  try {
    const q = supabase.from('profiles').select('id', { count: 'exact', head: true }).gt('rank_points', Math.floor(input.points));
    const { count, error } = await scoped(q, input);
    return error || typeof count !== 'number' ? null : count + 1;
  } catch {
    return null;
  }
}
