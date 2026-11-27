/**
 * Window 6 rule probes (offline, zero neurons). SYNTHETIC: the pass-1 observation text below was written by hand to
 * exercise one rule at a time; it is not a recorded model response. Each probe runs the UNMODIFIED handler twice or more,
 * changing only one thing, so any difference in the result is caused by that rule.
 * Run like replay.ts (same --import flags, BENCH_E2E_FAKE=scripts/scan-verify/replay-fake.mjs, BENCH_STUB_RATELIMIT=off).
 */
import fs from 'node:fs';
import path from 'node:path';
import { REPO } from './bench/lib/manifest.mjs';
import { rng } from './bench/lib/stats.mjs';
import { prepareEnv } from './bench/run-e2e.mjs';
import { scan } from './replay.ts';

const NEUTRAL = {
  body_silhouette: 'low two-door coupe with a wedge profile', dominant_color: 'red',
  lighting_cues: 'headlamps that fold away into the nose, small clear lamps below', intake_and_grille_cues: 'slim openings in the nose',
  exhaust_and_rear_lamps: 'three pipes in the middle of the rear, round lamps', hood_aerodynamics: 'two recessed ducts in the front lid',
  aero_and_bodywork: 'a large fixed wing across the tail', distinctive_design_cues: ['slatted clear rear engine cover'],
};
const KEYWORDS = {
  ...NEUTRAL,
  lighting_cues: 'pop-up headlights with perspex driving lamps', exhaust_and_rear_lamps: 'triple central exhaust',
  hood_aerodynamics: 'naca ducts', aero_and_bodywork: 'tall rectangular rear wing', distinctive_design_cues: ['louvered lexan engine cover'],
};
const F40 = { make: 'Ferrari', model: 'F40', generation_or_variant: null, confidence: 0.9 };
const F40_SCOUT = { make: 'Ferrari', model: 'F40' };
const PHANTOM = { make: 'Rolls-Royce', model: 'Phantom', generation_or_variant: null, confidence: 0.9 };
const RR_OBS = { body_silhouette: 'large four-door luxury saloon', dominant_color: 'black', lighting_cues: 'rectangular headlamps beside a tall upright chrome grille', intake_and_grille_cues: 'tall upright chrome grille with a statuette on top', exhaust_and_rear_lamps: null, hood_aerodynamics: 'long flat bonnet', aero_and_bodywork: null, distinctive_design_cues: [] };

const id = (b: any) => `${b.status} ${[b.make, b.model, b.generation].filter(Boolean).join(' ')}`.trim();

async function main() {
  prepareEnv({ live: false, cred: null });
  const handler = (await import('../../src/api/analyze')).default;
  const out: any[] = [];
  let n = 9000;
  const run = async (probe: string, variant: string, cur: any, guess = false) => {
    const r = await scan(handler, `${probe}:${variant}`, n++, 1, { verify: 'echo', pairwise: 'raw', scout: F40_SCOUT, ...cur }, guess);
    const row = { probe, variant, result: id(r.body), reason: r.body.reason, calls: r.calls.join('+'), overall: r.body.confidence?.overall_score ?? null, logs: r.logs.slice(0, 3) };
    out.push(row);
    console.log(`${probe.padEnd(26)} ${variant.padEnd(34)} -> ${row.result.padEnd(40)} calls ${row.calls}`);
    return row;
  };

  // P1 (audit #2 / H1): the same F40 described in the model's own words vs in the fingerprint's exact phrases.
  await run('P1 wording', 'neutral words', { llama: F40, observations: NEUTRAL });
  await run('P1 wording', 'fingerprint phrases', { llama: F40, observations: KEYWORDS });
  // P2 (H2): round tail lamps -> Nissan lock?
  await run('P2 round tail lamps', 'fingerprint phrases + quad round tail lamps', { llama: F40, observations: { ...KEYWORDS, exhaust_and_rear_lamps: 'triple central exhaust, quad round tail lamps' } });
  // P3 (H2): taxi -> Toyota lock / livery filter?
  await run('P3 taxi', 'fingerprint phrases + taxi roof sign', { llama: F40, observations: { ...KEYWORDS, distinctive_road_cues: 'taxi roof sign', distinctive_design_cues: ['louvered lexan engine cover', 'taxi roof sign'] } });
  // P4 (H2): coach doors on a Rolls-Royce
  await run('P4 coach doors', 'Phantom, no doors mentioned', { llama: PHANTOM, scout: { make: 'Rolls-Royce', model: 'Phantom' }, observations: RR_OBS });
  await run('P4 coach doors', 'Phantom + rear-hinged coach doors', { llama: PHANTOM, scout: { make: 'Rolls-Royce', model: 'Phantom' }, observations: { ...RR_OBS, distinctive_design_cues: ['rear-hinged coach doors'] } });
  await run('P4 coach doors', 'Phantom + coach doors, window 5 on', { llama: PHANTOM, scout: { make: 'Rolls-Royce', model: 'Phantom' }, observations: { ...RR_OBS, distinctive_design_cues: ['rear-hinged coach doors'] } }, true);
  // P5 (H3): a right raw answer marked suspicious ("spindle grille" on a non-Lexus) and a verifier that disagrees / is off-topic
  const SUSP = { ...KEYWORDS, intake_and_grille_cues: 'spindle grille' };
  await run('P5 verifier', 'suspicious, verifier echoes F40', { llama: F40, observations: SUSP, verify: 'echo' });
  await run('P5 verifier', 'suspicious, verifier says F50', { llama: F40, observations: SUSP, verify: 'other', verifyOther: { make: 'Ferrari', model: 'F50' } });
  await run('P5 verifier', 'suspicious, verifier off-topic', { llama: F40, observations: SUSP, verify: 'irrelevant' });

  // P6 (H4): pairwise order. F40 with mixed F40 + LaFerrari phrases (confusable pair), 20 RNG seeds, two verifier stubs.
  const MIXED = { ...KEYWORDS, intake_and_grille_cues: 'arrowhead nose, central vertical pylon in front grille', aero_and_bodywork: 'tall rectangular rear wing, black roof canopy' };
  const realRandom = Math.random;
  const p6: any = {};
  for (const mode of ['raw', 'first']) {
    p6[mode] = {};
    for (let s = 1; s <= 20; s++) {
      Math.random = rng(s);
      const r = await run('P6 pairwise order', `verifier=${mode} seed=${s}`, { llama: F40, observations: MIXED, pairwise: mode });
      p6[mode][r.result] = (p6[mode][r.result] || 0) + 1;
    }
  }
  Math.random = realRandom;
  const pairwiseCalls = (globalThis as any).__replayPairwise || [];
  console.log('\nP6 results by verifier stub:', JSON.stringify(p6), `pairwise calls: ${pairwiseCalls.length}`);
  fs.writeFileSync(path.join(REPO, 'docs/ui-migration/recognition/REPLAY_PROBES.json'), JSON.stringify({ _about: 'SYNTHETIC observation text, recorded-style answers; unmodified handler; offline.', probes: out, p6, pairwiseCalls: pairwiseCalls.slice(0, 40) }, null, 1));
  setTimeout(() => process.exit(0), 50);
}
main().catch(e => { console.error(e); process.exit(1); });
