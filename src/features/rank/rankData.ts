/**
 * Data for the Rank board (work queue item 5; fix brief F10; png/Rank.png; DECISIONS D14).
 *
 * The old Ranks tab ranked only the accounts saved on this phone (`computeLeaderboard` over
 * `apex_registered_users`) and sorted them by `xp`, which is the XP inside the current level, so a brand-new user
 * was "#1 Global". The board reads the real ranking from `profiles` instead:
 * - order: level, then XP in that level (the same as total XP); score shown = total XP from the app's level table;
 * - a spotter with no XP and no spots is "Unranked" (D10) and not listed;
 * - Country / City use the `profiles.country` / `city` columns; Friends = you and your accepted friends;
 * - your own position = 1 + the number of spotters ahead of you in that scope (a count, no rows).
 * Nothing is invented: no weekly score and no rank change (no history exists), no titles for other users.
 */
import { isValidUuid, supabase } from '../../lib/supabase';
import { getXPRequired } from '../../utils/mastery';

export type RankScope = 'global' | 'country' | 'city' | 'friends';

export const RANK_LIMIT = 200;

export interface RankRow {
  id: string;
  handle: string;
  avatarUrl: string | null;
  level: number;
  totalXp: number;
  spots: number;
}

export const rankCopy = {
  scopes: { global: 'Global', country: 'Country', city: 'City', friends: 'Friends' } as Record<RankScope, string>,
  caption: (scope: RankScope, place: string | null) =>
    scope === 'global' ? 'All spotters · all-time XP' : scope === 'friends' ? 'You and your friends · all-time XP' : `${place ?? ''} · all-time XP`,
  unranked: 'Unranked',
  unrankedSub: 'Scan a car to get ranked',
  guestSub: 'Sign in to appear in the rankings',
  you: '(you)',
  sub: (level: number, spots: number) => `L${level} · ${spots.toLocaleString('en-US')} ${spots === 1 ? 'spot' : 'spots'}`,
  ownSub: (title: string, level: number) => `${title} · L${level}`,
  noPlace: (scope: 'country' | 'city') => `Your ${scope} is not set, so there is no ${scope} ranking yet.`,
  empty: 'No ranked spotters here yet.',
  emptyFriends: 'Add friends in the Friends tab to compare your XP.',
  error: 'Could not load the rankings. Check your connection.',
  retry: 'Retry',
  unavailable: 'Unavailable',
  list: 'Rankings',
  openProfile: (h: string, rank: number) => `#${rank} @${h}. Open profile`,
} as const;

/** Total XP: every full level below plus the XP inside the current level (the app's level table). */
export function totalXp(level: number, xpInLevel: number): number {
  let sum = 0;
  for (let l = 1; l < Math.max(1, Math.min(100, Math.floor(level || 1))); l++) sum += getXPRequired(l);
  return sum + Math.max(0, Math.floor(xpInLevel || 0));
}

/** D10: no XP and no spots means not ranked. */
export function isUnranked(u: { level?: number; xp?: number; totalSpots?: number }): boolean {
  return (u.level ?? 1) <= 1 && (u.xp ?? 0) <= 0 && (u.totalSpots ?? 0) <= 0;
}

type Row = Record<string, unknown>;
const num = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) ? v : 0);

export function toRankRow(r: Row): RankRow {
  const level = Math.max(1, num(r.level));
  return {
    id: String(r.id ?? ''),
    handle: String(r.username ?? '').replace(/^@/, ''),
    avatarUrl: typeof r.avatar_url === 'string' && r.avatar_url ? r.avatar_url : null,
    level,
    totalXp: totalXp(level, num(r.xp)),
    spots: num(r.total_spots),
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

// PostgREST filters: a spotter is ranked when they have any XP or spots.
const RANKED = 'level.gt.1,xp.gt.0,total_spots.gt.0';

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

/** The top of a scope, best first. Throws on a failed read. */
export async function fetchBoard(input: ScopeInput): Promise<RankRow[]> {
  const q = supabase.from('profiles').select('id, username, avatar_url, level, xp, total_spots').or(RANKED);
  const { data, error } = await scoped(q, input).order('level', { ascending: false }).order('xp', { ascending: false }).order('total_spots', { ascending: false }).limit(RANK_LIMIT);
  if (error) throw error;
  return ((data as Row[]) ?? []).map(toRankRow);
}

/**
 * Your position in a scope: 1 + spotters ahead of you (higher level, or same level and more XP).
 * Null when it cannot be known (guest, unranked, read failed).
 */
export async function fetchMyRank(input: ScopeInput & { level: number; xp: number; unranked: boolean }): Promise<number | null> {
  if (!input.meId || !isValidUuid(input.meId) || input.unranked) return null;
  try {
    const L = Math.max(1, Math.floor(input.level || 1));
    const X = Math.max(0, Math.floor(input.xp || 0));
    const q = supabase.from('profiles').select('id', { count: 'exact', head: true }).or(`level.gt.${L},and(level.eq.${L},xp.gt.${X})`);
    const { count, error } = await scoped(q, input);
    return error || typeof count !== 'number' ? null : count + 1;
  } catch {
    return null;
  }
}
