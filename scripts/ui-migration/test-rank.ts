// Ranks (Update 1, D53): offline unit tests for src/features/rank/rankMath.ts. No network, no browser, no Supabase.
// Run: npm run test:rank
import {
  LADDER_FALLBACK,
  RULES_FALLBACK,
  chevrons,
  daysLeft,
  earnLines,
  parseLadder,
  parseRules,
  parseSeason,
  parseSync,
  rankLabel,
  rankText,
  rankView,
  seasonLine,
  stepFor,
} from '../../src/features/rank/rankMath';

let passed = 0;
let failed = 0;
const check = (name: string, ok: boolean, detail?: unknown) => {
  if (ok) passed++;
  else failed++;
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${ok || detail === undefined ? '' : `\n      ${JSON.stringify(detail)}`}`);
};
const eq = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

// the rank_definitions rows as the migration leaves them (shuffled: the parser sorts by sort_order)
const DEF_ROWS = LADDER_FALLBACK.map((s, i) => ({ rank: s.rank, tier: s.tier, min_points: s.minPoints, sort_order: i + 1 })).reverse();

// ---------- ladder ----------
check('fallback ladder: 22 steps, Rookie III at 0, Apex at 30,000, strictly rising',
  LADDER_FALLBACK.length === 22 && LADDER_FALLBACK[0].minPoints === 0 && LADDER_FALLBACK[21].rank === 'Apex' && LADDER_FALLBACK[21].minPoints === 30000
  && LADDER_FALLBACK.every((s, i) => i === 0 || s.minPoints > LADDER_FALLBACK[i - 1].minPoints));
check('parseLadder: the server rows → the same ladder as the fallback', eq(parseLadder(DEF_ROWS), LADDER_FALLBACK));
check('parseLadder: bad input → null', parseLadder(null) === null && parseLadder([]) === null
  && parseLadder([{ rank: 'Boss', tier: 1, min_points: 0, sort_order: 1 }]) === null
  && parseLadder([{ rank: 'Rookie', tier: 3, min_points: 5, sort_order: 1 }]) === null /* must start at 0 */
  && parseLadder([{ rank: 'Rookie', tier: 3, min_points: 0, sort_order: 1 }, { rank: 'Rookie', tier: 2, min_points: 0, sort_order: 2 }]) === null);
const tuned = parseLadder(DEF_ROWS.map(r => (r.rank === 'Spotter' && r.tier === 3 ? { ...r, min_points: 400 } : r)))!;
check('parseLadder: a tuned threshold is used (Spotter III at 400)', stepFor(420, tuned).rank === 'Spotter' && stepFor(420).rank === 'Rookie');

// ---------- labels and chevrons ----------
check('rankLabel: Hunter II; Apex without a numeral', rankLabel('Hunter', 2) === 'Hunter II' && rankLabel('Rookie', 3) === 'Rookie III' && rankLabel('Apex', 1) === 'Apex');
check('chevrons: III = 1, II = 2, I = 3, Apex = 0 (solid)', chevrons('Ace', 3) === 1 && chevrons('Ace', 2) === 2 && chevrons('Ace', 1) === 3 && chevrons('Apex', 1) === 0);

// ---------- steps ----------
check('stepFor: boundaries (0 / 99 / 100 / 449 / 450 / 29,999 / 30,000)',
  eq([0, 99, 100, 449, 450, 29999, 30000].map(p => rankLabel(stepFor(p).rank, stepFor(p).tier)),
    ['Rookie III', 'Rookie III', 'Rookie II', 'Rookie I', 'Spotter III', 'Legend I', 'Apex']));
check('stepFor: negative / NaN → Rookie III', stepFor(-5).rank === 'Rookie' && stepFor(NaN).tier === 3);

// ---------- the plate ----------
const v0 = rankView(0);
check('no points (or no rank): Rookie III, 1 chevron, 100 RP to Rookie II, tick at 0',
  v0.label === 'Rookie III' && v0.chevrons === 1 && v0.fraction === 0 && rankText.toNext(v0) === '100 RP to Rookie II', v0);
const v = rankView(2140);
check('2,140 RP: Hunter II, segments III / II reached, I not; 360 RP to Hunter I',
  v.label === 'Hunter II' && eq(v.segments.map(s => s.reached), [true, true, false]) && rankText.toNext(v) === '360 RP to Hunter I', v);
check('… tick = (2140 − 1400) / (3200 − 1400) along Hunter', Math.abs(v.fraction - 740 / 1800) < 1e-9, v.fraction);
check('… segments by each tier\'s own range: III full, II at (2140 − 1900) / 600 = 0.4 (current), I empty',
  eq(v.segments.map(s => [s.minPoints, s.maxPoints, Math.round(s.fill * 1000) / 1000, s.current]), [[1400, 1900, 1, false], [1900, 2500, 0.4, true], [2500, 3200, 0, false]]), v.segments);
const vTopTier = rankView(5600);
check('Tracker I: next is the next rank (Ace III)', vTopTier.label === 'Tracker I' && vTopTier.next?.label === 'Ace III' && vTopTier.next.pointsToGo === 600);
const vApex = rankView(41000);
check('Apex: one segment, full bar, no next, "Top rank", solid badge',
  vApex.label === 'Apex' && vApex.segments.length === 1 && vApex.fraction === 1 && vApex.next === null && vApex.isTop && rankText.toNext(vApex) === 'Top rank' && vApex.chevrons === 0);
check('the server\'s cached rank wins when it is on the ladder (a threshold changed since)',
  rankView(1500, LADDER_FALLBACK, { rank: 'Spotter', tier: 1 }).label === 'Spotter I');
check('… a server rank not on the ladder is ignored', rankView(1500, LADDER_FALLBACK, { rank: 'Boss', tier: 1 }).label === 'Hunter III');
check('… a null server rank (not ranked yet) → from points', rankView(0, LADDER_FALLBACK, { rank: null, tier: null }).label === 'Rookie III');

// ---------- season ----------
const NOW = Date.parse('2026-12-11T18:00:00Z');
const S = { id: 'x', name: 'Season 1', starts_at: '2026-12-10T16:00:00Z', ends_at: '2027-03-10T16:00:00Z' };
check('parseSeason: real row; missing name / bad date → null', parseSeason(S)?.name === 'Season 1' && parseSeason({ ...S, name: ' ' }) === null && parseSeason({ ...S, ends_at: 'soon' }) === null && parseSeason(null) === null);
check('daysLeft: rounded up; 0 once ended', daysLeft(S.ends_at, NOW) === 89 && daysLeft('2026-12-11T21:00:00Z', NOW) === 1 && daysLeft('2026-12-01T00:00:00Z', NOW) === 0);
check('seasonLine: "Season 1 · 89 days left", "1 day left", "ended", none without a season',
  seasonLine(parseSeason(S), NOW) === 'Season 1 · 89 days left'
  && seasonLine(parseSeason({ ...S, ends_at: '2026-12-12T10:00:00Z' }), NOW) === 'Season 1 · 1 day left'
  && seasonLine(parseSeason({ ...S, ends_at: '2026-12-01T00:00:00Z' }), NOW) === 'Season 1 · ended'
  && seasonLine(null, NOW) === null);

// ---------- sync answer ----------
const SYNC = { rank_points: 955, rank: 'Spotter', rank_tier: 2, rank_changed: true, season: S,
  awarded: [{ card_id: 'a', reason: 'spot', points: 25 }, { card_id: 'a', reason: 'first_model', points: 20 }, { bad: true }] };
const ps = parseSync(SYNC)!;
check('parseSync: the real answer shape', ps.points === 955 && ps.rank === 'Spotter' && ps.tier === 2 && ps.rankChanged && ps.awarded.length === 2 && ps.season?.name === 'Season 1', ps);
check('parseSync: unusable → null; unknown rank → null rank', parseSync(null) === null && parseSync({ rank_points: -1 }) === null && parseSync({ rank_points: 1.5 }) === null
  && parseSync({ rank_points: 0, rank: 'Boss', rank_tier: 9 })?.rank === null);
check('award toast: "+45 RP"; nothing new → no toast', rankText.awardToast(ps.awarded) === '+45 RP' && rankText.awardToast([]) === null);
check('rank-up toast', rankText.rankUpToast(rankView(955)) === "You're now Spotter II");

// ---------- rules ----------
const RULE_ROWS = [
  { key: 'legacy_card', value: 10, label: 'Card from before ranked scans (one time)', sort_order: 9 },
  { key: 'spot_common', value: 10, label: 'Common spot', sort_order: 1 },
  { key: 'same_model_per_day', value: 3, label: 'Spots of one model per day that score', sort_order: 8 },
  { key: 'spot_mythic', value: 300, label: 'Mythic spot', sort_order: 6 },
];
const rules = parseRules(RULE_ROWS)!;
check('parseRules: sorted by sort_order', eq(rules.map(r => r.key), ['spot_common', 'spot_mythic', 'same_model_per_day', 'legacy_card']));
check('earnLines: "+N RP", the daily limit as a sentence, legacy rules left out',
  eq(earnLines(rules), [{ label: 'Common spot', value: '+10 RP' }, { label: 'Mythic spot', value: '+300 RP' }, { label: 'Same model, same day: the first 3 score', value: '' }]));
check('fallback rules match the migration (spots 10…300, first model 20, 3 a day)',
  eq(RULES_FALLBACK.map(r => r.value), [10, 15, 25, 50, 120, 300, 20, 3]));
check('parseRules: nothing usable → null', parseRules([]) === null && parseRules([{ key: 1 }]) === null);

// ---------- share ----------
check('share text: handle, rank, points and the store link',
  rankText.shareText('@kai', rankView(2140), 'https://play.google.com/store/apps/details?id=org.juliankaiser.apex')
  === '@kai is Hunter II on Apex with 2,140 rank points. Spot cars, collect cards: https://play.google.com/store/apps/details?id=org.juliankaiser.apex');
check('share text without a handle', rankText.shareText('', rankView(0), 'U').startsWith('I am Rookie III on Apex'));

console.log(`\n${passed} passed, ${failed} failed`);
if (failed) process.exit(1);
