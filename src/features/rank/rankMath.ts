/**
 * Rank maths (Update 1 Profile + ranks, DECISIONS D53). Pure: no network, no store, so
 * scripts/ui-migration/test-rank.ts runs it in Node.
 *
 * The server decides points and rank (sync_my_rank_points(), award_rank_points()); this only turns its numbers into
 * what the Profile plate, the ladder and the board show. The ladder comes from rank_definitions; LADDER_FALLBACK (the
 * 2026-12-12 thresholds) is used only until it has loaded or when the read fails.
 */
import type { RankName, RankTier } from '../../types/dbUpdate1';

export const RANK_NAMES: readonly RankName[] = ['Rookie', 'Spotter', 'Hunter', 'Tracker', 'Ace', 'Elite', 'Legend', 'Apex'];

export interface LadderStep {
  rank: RankName;
  tier: RankTier;
  minPoints: number;
}

/** rank_definitions as set by 2026-12-12_rank_points_sync.sql, lowest first. */
export const LADDER_FALLBACK: readonly LadderStep[] = (
  [
    ['Rookie', 0, 100, 250],
    ['Spotter', 450, 700, 1000],
    ['Hunter', 1400, 1900, 2500],
    ['Tracker', 3200, 4000, 5000],
    ['Ace', 6200, 7600, 9200],
    ['Elite', 11000, 13000, 15500],
    ['Legend', 18500, 22000, 26000],
  ] as const
)
  .flatMap(([rank, a, b, c]): LadderStep[] => [
    { rank, tier: 3 as RankTier, minPoints: a },
    { rank, tier: 2 as RankTier, minPoints: b },
    { rank, tier: 1 as RankTier, minPoints: c },
  ])
  .concat([{ rank: 'Apex', tier: 1, minPoints: 30000 }]);

const isRank = (x: unknown): x is RankName => typeof x === 'string' && (RANK_NAMES as readonly string[]).includes(x);
const isTier = (x: unknown): x is RankTier => x === 1 || x === 2 || x === 3;
const nonNegInt = (x: unknown): number | null => (typeof x === 'number' && Number.isInteger(x) && x >= 0 ? x : null);

/** rank_definitions rows → ladder (lowest first). Null when the rows are not a usable ladder. */
export function parseLadder(rows: unknown): LadderStep[] | null {
  if (!Array.isArray(rows) || rows.length === 0) return null;
  const steps: (LadderStep & { sort: number })[] = [];
  for (const r of rows) {
    if (!r || typeof r !== 'object') return null;
    const o = r as Record<string, unknown>;
    const min = nonNegInt(o.min_points);
    const sort = typeof o.sort_order === 'number' ? o.sort_order : null;
    if (!isRank(o.rank) || !isTier(o.tier) || min === null || sort === null) return null;
    steps.push({ rank: o.rank, tier: o.tier, minPoints: min, sort });
  }
  steps.sort((a, b) => a.sort - b.sort);
  if (steps[0].minPoints !== 0) return null;
  for (let i = 1; i < steps.length; i++) if (steps[i].minPoints <= steps[i - 1].minPoints) return null;
  return steps.map(({ rank, tier, minPoints }) => ({ rank, tier, minPoints }));
}

export const ROMAN: Record<RankTier, string> = { 1: 'I', 2: 'II', 3: 'III' };

/** "Hunter II"; Apex has no tier numeral. */
export function rankLabel(rank: RankName, tier: RankTier): string {
  return rank === 'Apex' ? 'Apex' : `${rank} ${ROMAN[tier]}`;
}

/** Badge chevrons: III = 1, II = 2, I = 3. Apex: 0 (a solid badge). */
export function chevrons(rank: RankName, tier: RankTier): 0 | 1 | 2 | 3 {
  if (rank === 'Apex') return 0;
  return (4 - tier) as 1 | 2 | 3;
}

/** The step a points total sits on. Below the first step (never, the first is 0) → the first. */
export function stepFor(points: number, ladder: readonly LadderStep[] = LADDER_FALLBACK): LadderStep {
  const p = Math.max(0, Math.floor(points || 0));
  let at = ladder[0];
  for (const s of ladder) if (p >= s.minPoints) at = s;
  return at;
}

export interface RankView {
  rank: RankName;
  tier: RankTier;
  label: string;
  points: number;
  chevrons: 0 | 1 | 2 | 3;
  /** The current rank's tier steps, lowest first (3 for most ranks, 1 for Apex): the bar's segments. */
  segments: { tier: RankTier; minPoints: number; maxPoints: number | null; reached: boolean; fill: number; current: boolean }[];
  /** 0..1 along the current rank (from its first step to the next rank's first step); 1 for Apex. The tick sits here. */
  fraction: number;
  /** The next step (tier or rank), or null at the top. */
  next: { rank: RankName; tier: RankTier; label: string; minPoints: number; pointsToGo: number } | null;
  isTop: boolean;
}

/**
 * The plate's view for a points total. The server's cached rank / tier win when given and consistent with the
 * ladder (they were computed with the same rank_definitions); otherwise the ladder decides.
 */
export function rankView(points: number, ladder: readonly LadderStep[] = LADDER_FALLBACK, server?: { rank?: unknown; tier?: unknown }): RankView {
  const p = Math.max(0, Math.floor(points || 0));
  let step = stepFor(p, ladder);
  if (server && isRank(server.rank) && isTier(server.tier)) {
    const s = ladder.find(x => x.rank === server.rank && x.tier === server.tier);
    if (s) step = s;
  }
  const idx = ladder.indexOf(step);
  const inRank = ladder.filter(s => s.rank === step.rank);
  const start = inRank[0].minPoints;
  const after = ladder[ladder.indexOf(inRank[inRank.length - 1]) + 1];
  const nextStep = ladder[idx + 1] ?? null;
  const fraction = after ? Math.min(1, Math.max(0, (p - start) / (after.minPoints - start))) : 1;
  return {
    rank: step.rank,
    tier: step.tier,
    label: rankLabel(step.rank, step.tier),
    points: p,
    chevrons: chevrons(step.rank, step.tier),
    segments: inRank.map(s => {
      const max = ladder[ladder.indexOf(s) + 1]?.minPoints ?? null;
      const fill = p >= (max ?? Infinity) ? 1 : p < s.minPoints ? 0 : max === null ? 1 : (p - s.minPoints) / (max - s.minPoints);
      return { tier: s.tier, minPoints: s.minPoints, maxPoints: max, reached: p >= s.minPoints, fill, current: s === step };
    }),
    fraction,
    next: nextStep
      ? { rank: nextStep.rank, tier: nextStep.tier, label: rankLabel(nextStep.rank, nextStep.tier), minPoints: nextStep.minPoints, pointsToGo: Math.max(0, nextStep.minPoints - p) }
      : null,
    isTop: !nextStep,
  };
}

// ---------- season ----------
export interface Season {
  id: string | null;
  name: string;
  startsAt: string | null;
  endsAt: string;
}

export function parseSeason(raw: unknown): Season | null {
  if (!raw || typeof raw !== 'object') return null;
  const o = raw as Record<string, unknown>;
  const endsAt = typeof o.ends_at === 'string' && !Number.isNaN(Date.parse(o.ends_at)) ? o.ends_at : null;
  if (typeof o.name !== 'string' || !o.name.trim() || !endsAt) return null;
  return {
    id: typeof o.id === 'string' ? o.id : null,
    name: o.name.trim(),
    startsAt: typeof o.starts_at === 'string' && !Number.isNaN(Date.parse(o.starts_at)) ? o.starts_at : null,
    endsAt,
  };
}

/** Whole days left, rounded up (a season ending in 3 hours has 1 day left); 0 once it has ended. */
export function daysLeft(endsAt: string, now: number = Date.now()): number {
  const ms = Date.parse(endsAt) - now;
  return ms <= 0 ? 0 : Math.ceil(ms / 86_400_000);
}

export function seasonLine(season: Season | null, now: number = Date.now()): string | null {
  if (!season) return null;
  const d = daysLeft(season.endsAt, now);
  return d === 0 ? `${season.name} · ended` : `${season.name} · ${d} ${d === 1 ? 'day' : 'days'} left`;
}

// ---------- sync_my_rank_points() ----------
export interface Award {
  cardId: string;
  reason: 'spot' | 'first_model' | 'legacy_card' | string;
  points: number;
}

export interface SyncResult {
  points: number;
  rank: RankName | null;
  tier: RankTier | null;
  rankChanged: boolean;
  awarded: Award[];
  season: Season | null;
}

/** The RPC's jsonb answer, checked field by field; null if it is not a usable answer. */
export function parseSync(raw: unknown): SyncResult | null {
  if (!raw || typeof raw !== 'object') return null;
  const o = raw as Record<string, unknown>;
  const points = nonNegInt(o.rank_points);
  if (points === null) return null;
  const awarded: Award[] = [];
  if (Array.isArray(o.awarded)) {
    for (const a of o.awarded) {
      if (!a || typeof a !== 'object') continue;
      const x = a as Record<string, unknown>;
      if (typeof x.points !== 'number' || !Number.isFinite(x.points)) continue;
      awarded.push({ cardId: String(x.card_id ?? ''), reason: String(x.reason ?? 'spot'), points: x.points });
    }
  }
  return {
    points,
    rank: isRank(o.rank) ? o.rank : null,
    tier: isTier(o.rank_tier) ? o.rank_tier : null,
    rankChanged: o.rank_changed === true,
    awarded,
    season: parseSeason(o.season),
  };
}

// ---------- rank_point_rules ("How to earn") ----------
export interface EarnRule {
  key: string;
  value: number;
  label: string;
}

/** Fallback for "How to earn" when the rules can't be read (the 2026-12-12 numbers). */
export const RULES_FALLBACK: readonly EarnRule[] = [
  { key: 'spot_common', value: 10, label: 'Common spot' },
  { key: 'spot_uncommon', value: 15, label: 'Uncommon spot' },
  { key: 'spot_rare', value: 25, label: 'Rare spot' },
  { key: 'spot_epic', value: 50, label: 'Epic spot' },
  { key: 'spot_legendary', value: 120, label: 'Legendary spot' },
  { key: 'spot_mythic', value: 300, label: 'Mythic spot' },
  { key: 'first_model', value: 20, label: 'First of a model in your collection' },
  { key: 'same_model_per_day', value: 3, label: 'Spots of one model per day that score' },
];

export function parseRules(rows: unknown): EarnRule[] | null {
  if (!Array.isArray(rows) || rows.length === 0) return null;
  const out: (EarnRule & { sort: number })[] = [];
  for (const r of rows) {
    if (!r || typeof r !== 'object') continue;
    const o = r as Record<string, unknown>;
    if (typeof o.key !== 'string' || typeof o.label !== 'string' || nonNegInt(o.value) === null) continue;
    out.push({ key: o.key, value: o.value as number, label: o.label, sort: typeof o.sort_order === 'number' ? o.sort_order : 999 });
  }
  if (!out.length) return null;
  return out.sort((a, b) => a.sort - b.sort).map(({ key, value, label }) => ({ key, value, label }));
}

/** The lines the ladder shows: points rules as "+N RP", the daily limit as a sentence; the legacy rules are left out. */
export function earnLines(rules: readonly EarnRule[]): { label: string; value: string }[] {
  const lines: { label: string; value: string }[] = [];
  for (const r of rules) {
    if (r.key.startsWith('legacy_')) continue;
    if (r.key === 'same_model_per_day') lines.push({ label: `Same model, same day: the first ${r.value} score`, value: '' });
    else lines.push({ label: r.label, value: `+${r.value.toLocaleString('en-US')} RP` });
  }
  return lines;
}

// ---------- copy ----------
export const rankText = {
  points: (n: number) => n.toLocaleString('en-US'),
  toNext: (v: RankView) => (v.next ? `${v.next.pointsToGo.toLocaleString('en-US')} RP to ${v.next.label}` : 'Top rank'),
  /** The toast after a sync that paid something; null when nothing new. */
  awardToast: (awarded: readonly Award[]): string | null => {
    const sum = awarded.reduce((s, a) => s + a.points, 0);
    return sum > 0 ? `+${sum.toLocaleString('en-US')} RP` : null;
  },
  rankUpToast: (v: RankView) => `You're now ${v.label}`,
  shareText: (handle: string, v: RankView, storeUrl: string) =>
    `${handle ? `@${handle.replace(/^@/, '')}` : 'I'} ${handle ? 'is' : 'am'} ${v.label} on Apex with ${v.points.toLocaleString('en-US')} rank points. Spot cars, collect cards: ${storeUrl}`,
} as const;
