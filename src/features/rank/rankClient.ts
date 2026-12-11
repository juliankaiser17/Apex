/**
 * The signed-in user's rank (Update 1 Profile + ranks, DECISIONS D53).
 *
 * sync_my_rank_points() is the only writer, and it runs on the server: it pays the caller's missing spot /
 * first-of-model / pre-B-5 keys and answers with points, rank, tier and the season. The app calls it at launch, on
 * every account change, when it comes back to the front, and after each finished scan (one new card while the scanner
 * is open). It never sends points or a rarity: there is nothing to send.
 *
 * Missing RPC (migration not applied yet) or offline: the profile row's cached rank columns, then this phone's last
 * answer for this account. Nothing breaks; Profile shows Rookie III / 0 RP at worst.
 * The ladder (rank_definitions), the current season (rank_seasons) and "How to earn" (rank_point_rules) are public
 * reads, loaded once per launch; fallbacks are the 2026-12-12 values.
 */
import { create } from 'zustand';
import { isValidUuid, supabase } from '../../lib/supabase';
import { useApexStore } from '../../store/useApexStore';
import {
  LADDER_FALLBACK,
  RULES_FALLBACK,
  parseLadder,
  parseRules,
  parseSeason,
  parseSync,
  rankText,
  rankView,
  type EarnRule,
  type LadderStep,
  type Season,
} from './rankMath';
import type { RankName, RankTier } from '../../types/dbUpdate1';

export interface MyRank {
  points: number;
  rank: RankName | null;
  tier: RankTier | null;
}

export interface RankState {
  /** the account the numbers belong to */
  userId: string | null;
  mine: MyRank | null;
  /** true when `mine` came from the server in this session */
  fresh: boolean;
  season: Season | null;
  ladder: readonly LadderStep[];
  rules: readonly EarnRule[];
  /** a short message for the rank toast ("+25 RP", "You're now Hunter II"); shown once the scanner is closed */
  toast: { id: number; text: string } | null;
}

export const useRank = create<RankState>(() => ({
  userId: null,
  mine: null,
  fresh: false,
  season: null,
  ladder: LADDER_FALLBACK,
  rules: RULES_FALLBACK,
  toast: null,
}));

export const rankCacheKey = (uid: string) => `apex.rank.v1.${uid}`;

function signedInUser(): string | null {
  const id = useApexStore.getState().user?.id;
  return id && isValidUuid(id) ? id : null;
}

function readCache(uid: string): MyRank | null {
  try {
    const raw = localStorage.getItem(rankCacheKey(uid));
    const o = raw ? (JSON.parse(raw) as MyRank) : null;
    return o && typeof o.points === 'number' ? o : null;
  } catch {
    return null;
  }
}

function writeCache(uid: string, r: MyRank): void {
  try {
    localStorage.setItem(rankCacheKey(uid), JSON.stringify(r));
  } catch {
    /* storage unavailable */
  }
}

let toastSeq = 1;
const pendingToasts: string[] = [];

function flushToasts(): void {
  if (useApexStore.getState().scannerOpen || !pendingToasts.length) return;
  // one message: "+45 RP · You're now Hunter II"
  useRank.setState({ toast: { id: toastSeq++, text: pendingToasts.splice(0).join(' · ') } });
}

export function dismissRankToast(): void {
  useRank.setState({ toast: null });
}

let token = 0;

/**
 * Sync (pays missing keys on the server) and read back. `announce`: show "+N RP" / a rank change (after a scan or a
 * resume; not for the first load of an account, whose old spots arrive all at once).
 */
export async function syncRank(announce = false): Promise<void> {
  const mine = ++token;
  const uid = signedInUser();
  if (!uid) {
    useRank.setState({ userId: null, mine: null, fresh: false });
    return;
  }
  if (useRank.getState().userId !== uid) useRank.setState({ userId: uid, mine: readCache(uid), fresh: false });
  let raw: unknown = null;
  try {
    const { data, error } = await supabase.rpc('sync_my_rank_points');
    if (!error) raw = data;
  } catch {
    /* offline */
  }
  let next: MyRank | null = null;
  const res = parseSync(raw);
  if (res) {
    next = { points: res.points, rank: res.rank, tier: res.tier };
  } else {
    // no sync on the server yet: the profile's cached rank columns (public, written only by the server)
    try {
      const { data, error } = await supabase.from('profiles').select('rank_points, rank, rank_tier').eq('id', uid).maybeSingle();
      const row = (error ? null : data) as { rank_points?: unknown; rank?: unknown; rank_tier?: unknown } | null;
      if (row && typeof row.rank_points === 'number') {
        next = { points: row.rank_points, rank: (row.rank as RankName) ?? null, tier: (row.rank_tier as RankTier) ?? null };
      }
    } catch {
      /* offline */
    }
  }
  if (mine !== token || signedInUser() !== uid) return; // a newer load or another account meanwhile
  if (res?.season) useRank.setState({ season: res.season });
  if (!next) return;
  writeCache(uid, next);
  const before = useRank.getState();
  useRank.setState({ userId: uid, mine: next, fresh: true });
  if (announce && res && before.fresh && before.userId === uid) {
    const t = rankText.awardToast(res.awarded);
    if (t) pendingToasts.push(t);
    if (res.rankChanged) pendingToasts.push(rankText.rankUpToast(rankView(next.points, useRank.getState().ladder, { rank: next.rank, tier: next.tier })));
    flushToasts();
  }
}

/** The ladder, the season and the rules: public reads, once per launch (and again if a read failed). */
let metaLoaded = false;
export async function loadRankMeta(): Promise<void> {
  if (metaLoaded) return;
  let ok = true;
  try {
    const [defs, seasons, rules] = await Promise.all([
      supabase.from('rank_definitions').select('rank, tier, min_points, sort_order').order('sort_order'),
      supabase.from('rank_seasons').select('id, name, starts_at, ends_at').eq('is_current', true).limit(1),
      supabase.from('rank_point_rules').select('key, value, label, sort_order').order('sort_order'),
    ]);
    const ladder = defs.error ? null : parseLadder(defs.data);
    const season = seasons.error ? null : parseSeason((seasons.data as unknown[] | null)?.[0]);
    const parsedRules = rules.error ? null : parseRules(rules.data);
    useRank.setState(s => ({
      ladder: ladder ?? s.ladder,
      season: s.season ?? season,
      rules: parsedRules ?? s.rules,
    }));
    ok = !!ladder && !!season;
  } catch {
    ok = false;
  }
  metaLoaded = ok;
}

let started = false;

/** Call once at app start (App.tsx). Safe to call twice. */
export function startRankSync(): void {
  if (started) return;
  started = true;
  void loadRankMeta();
  void syncRank(false);

  let account = signedInUser();
  let scannerOpen = useApexStore.getState().scannerOpen;
  let garageCount = useApexStore.getState().garage?.length ?? 0;
  useApexStore.subscribe(state => {
    const now = state.user?.id && isValidUuid(state.user.id) ? state.user.id : null;
    const count = state.garage?.length ?? 0;
    // only one new card while the scanner is open is a scan (the garage also grows when it is first loaded)
    const scanned = now !== null && now === account && state.scannerOpen && count === garageCount + 1;
    const closed = scannerOpen && !state.scannerOpen;
    scannerOpen = state.scannerOpen;
    garageCount = count;
    if (now !== account) {
      account = now;
      pendingToasts.length = 0;
      useRank.setState({ toast: null });
      void syncRank(false);
      return;
    }
    if (scanned) void syncRank(true);
    if (closed) flushToasts();
  });

  const onFront = () => {
    void loadRankMeta();
    void syncRank(true);
  };
  void import('@capacitor/app').then(({ App }) => App.addListener('resume', onFront)).catch(() => {});
  if (typeof document !== 'undefined') {
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'visible') onFront();
    });
  }
}

/** The plate's view for the signed-in user (Rookie III / 0 RP before any answer). */
export function useMyRankView() {
  const mine = useRank(s => s.mine);
  const ladder = useRank(s => s.ladder);
  return rankView(mine?.points ?? 0, ladder, mine ? { rank: mine.rank, tier: mine.tier } : undefined);
}

/** A short message in the rank toast (e.g. "Link copied" after Share on the web). */
export function notifyRank(text: string): void {
  useRank.setState({ toast: { id: toastSeq++, text } });
}
