/**
 * Window 6 offline tests (no network, no protected file changed).
 * Run: node node_modules/tsx/dist/cli.mjs --import ./scripts/ui-migration/no-network.mjs scripts/scan-verify/window6/test-decisionV6.ts
 * Fixtures: scripts/scan-verify/fixtures/window6/golden-baseline.json and golden-v6-on.json are the FULL /api/analyze
 * responses for the 41 recorded benchmark photos (recorded Llama / Scout answers, unmodified baseline handler vs the
 * handler with window6.patch and SCANNER_DECISION_V6=on), written by scripts/scan-verify/window6/golden.ts.
 */
import fs from 'node:fs';
import path from 'node:path';
import { REPO } from '../bench/lib/manifest.mjs';
import { decisionV6, scannerDecisionMode, agreesViaCatalogue } from '../../../src/scanner-decision/decisionV6';

let failed = 0, passed = 0;
const check = (ok: boolean, name: string, detail = '') => { if (ok) { passed++; console.log(`  PASS ${name}`); } else { failed++; console.log(`  FAIL ${name} ${detail}`); } };

async function main() {
  const { canonicalVehicleRegistry } = await import('../../../src/ai-engine/canonical/canonicalVehicleRegistry');
  const lookup = (n: string, m: string) => canonicalVehicleRegistry.lookupByTextOrAlias(n, m) as any;
  const base = JSON.parse(fs.readFileSync(path.join(REPO, 'scripts/scan-verify/fixtures/window6/golden-baseline.json'), 'utf8')).bodies;
  const on = JSON.parse(fs.readFileSync(path.join(REPO, 'scripts/scan-verify/fixtures/window6/golden-v6-on.json'), 'utf8')).bodies;

  console.log('\n== flag parsing');
  check(scannerDecisionMode(undefined) === 'off' && scannerDecisionMode('') === 'off' && scannerDecisionMode('ON') === 'on' && scannerDecisionMode(' shadow ') === 'shadow' && scannerDecisionMode('yes') === 'off', 'only "on" / "shadow" switch it on; anything else is off');

  console.log('\n== post-processing rules');
  const guess = { status: 'not_in_catalogue', make: 'Mclaren', model: 'F1', generation: 'Unknown', identification: { make: 'Mclaren', model_family: 'F1', generation: 'Unknown' }, canonical_display_name: 'Mclaren F1', reason: 'AI guess: Mclaren F1. Two AI models agreed, but ...', specificity_level: 'model_family' };
  const r = decisionV6(guess, { rawIdentity: 'McLaren F1', aiGuess: 'F1', aiGuessConfirmed: true, lookup });
  check(r.payload.generation === null && r.payload.identification.generation === null, 'placeholder generation "Unknown" becomes null (no made-up depth)');
  check(r.payload.make === 'McLaren' && r.payload.canonical_display_name === 'McLaren F1' && r.payload.reason.startsWith('AI guess: McLaren F1'), 'make keeps the model\'s own spelling');
  check(r.payload.status === 'not_in_catalogue' && r.payload.model === 'F1', 'status and model unchanged');
  check(guess.generation === 'Unknown', 'input object is not mutated');
  const real = decisionV6({ ...guess, generation: '992', identification: { ...guess.identification, generation: '992' } }, { rawIdentity: 'McLaren F1', aiGuess: 'F1' });
  check(real.payload.generation === '992', 'a real generation code is kept');
  const id = decisionV6({ status: 'identified', make: 'Ferrari', model: 'F40', generation: 'F120' }, { rawIdentity: 'Ferrari F40' });
  check(id.payload.make === 'Ferrari' && id.payload.generation === 'F120' && !('catalogue_candidate_id' in id.payload) && id.trace.changes.length === 0, 'an identified catalogue result is untouched (only decision_v6 added)');
  check(decisionV6({ status: 'not_in_catalogue', make: 'Ferrari', model: 'F40' }, { aiGuess: 'F40', lookup }).payload.catalogue_candidate_id === 'ferrari-f40', 'catalogue_candidate_id for a guessed catalogue car');
  check(decisionV6({ status: 'not_in_catalogue', make: 'Ferrari', model: 'F40' }, { aiGuess: 'F40', lookup: () => { throw new Error('x'); } }).payload.catalogue_candidate_id === null, 'a failing lookup never throws');
  const a = decisionV6(guess, { rawIdentity: 'McLaren F1', aiGuess: 'F1', lookup }), b = decisionV6(guess, { rawIdentity: 'McLaren F1', aiGuess: 'F1', lookup });
  check(JSON.stringify(a) === JSON.stringify(b), 'deterministic: same input, same output');

  console.log('\n== catalogue agreement (real registry)');
  check(agreesViaCatalogue(lookup, 'Mercedes-Benz', 'AMG One', { make: 'Mercedes-AMG', model: 'Project One' }) === true, 'AMG One = Project One (recorded pair, both resolve to mercedes-amg-one)');
  check(agreesViaCatalogue(lookup, 'Lamborghini', 'Sian', { make: 'Lamborghini', model: 'Revuelto' }) === false, 'Sián vs Revuelto: no agreement');
  check(agreesViaCatalogue(lookup, 'Ferrari', 'F40', { make: 'Ferrari', model: 'F50' }) === false, 'F40 vs F50: no agreement');
  check(agreesViaCatalogue(lookup, 'Ferrari', 'LaFerrari', { make: 'Ferrari', model: '812 Superfast' }) === false, 'LaFerrari vs 812 (recorded pair): no agreement');
  check(agreesViaCatalogue(lookup, 'Czinger', '21C', { make: 'Czinger', model: 'V-16T' }) === false, 'a car outside the catalogue never agrees through the catalogue');
  check(agreesViaCatalogue(lookup, 'Ferrari', 'F40', null) === false && agreesViaCatalogue(undefined, 'Ferrari', 'F40', { make: 'Ferrari', model: 'F40' }) === false, 'no second opinion or no lookup: no agreement');
  const pairs: [string, string, string, string][] = [['Mercedes-Benz', 'AMG One', 'Mercedes-AMG', 'Project One'], ['Ferrari', 'F40', 'Ferrari', 'F50'], ['Bugatti', 'Chiron', 'Bugatti', 'La Voiture Noire'], ['Koenigsegg', 'Agera RS', 'Pagani', 'Huayra'], ['McLaren', 'P1', 'McLaren', '720S']];
  check(pairs.every(([m1, g1, m2, g2]) => agreesViaCatalogue(lookup, m1, g1, { make: m2, model: g2 }) === agreesViaCatalogue(lookup, m2, g2, { make: m1, model: g1 })), 'order of the two answers never changes the result');

  console.log('\n== bundle copy identical to the TypeScript module');
  const inlineSrc = fs.readFileSync(path.join(REPO, 'scripts/scan-verify/window6/decisionV6.inline.js'), 'utf8');
  check(!/^\s*export\b/m.test(inlineSrc), 'inline copy has no export lines (it is pasted into the bundle)');
  const inline = new Function(`${inlineSrc}\nreturn { decisionV6, scannerDecisionMode, agreesViaCatalogue };`)();
  let same = 0;
  for (const k of Object.keys(base)) {
    const ctx = { rawIdentity: `${base[k].body.make} ${base[k].body.model}`, aiGuess: base[k].body.model, aiGuessConfirmed: true, lookup };
    if (JSON.stringify(decisionV6(base[k].body, ctx)) === JSON.stringify(inline.decisionV6(base[k].body, ctx))) same++;
  }
  check(same === Object.keys(base).length, `inline decisionV6 = TS decisionV6 on all ${Object.keys(base).length} recorded responses`, String(same));
  check(['on', 'shadow', 'off', 'x'].every(v => inline.scannerDecisionMode(v) === scannerDecisionMode(v)), 'inline scannerDecisionMode = TS');
  check(pairs.every(([m1, g1, m2, g2]) => inline.agreesViaCatalogue(lookup, m1, g1, { make: m2, model: g2 }) === agreesViaCatalogue(lookup, m1, g1, { make: m2, model: g2 })), 'inline agreesViaCatalogue = TS');

  console.log('\n== response schema (handler with V6 on vs baseline, 41 recorded photos)');
  const typeOf = (v: any) => (v === null ? 'null' : Array.isArray(v) ? 'array' : typeof v);
  const problems: string[] = [];
  const walk = (x: any, y: any, p: string) => {
    if (x && typeof x === 'object' && !Array.isArray(x)) {
      for (const k of Object.keys(x)) {
        if (!(k in (y || {}))) problems.push(`missing ${p}.${k}`);
        // Allowed: "Unknown" generation -> null, and a null filled in (the catalogue-alias rescue). Never a value removed.
        else if (typeOf(x[k]) !== typeOf(y[k]) && !(k === 'generation' && x[k] === 'Unknown' && y[k] === null) && !(x[k] === null && typeOf(y[k]) === 'string')) problems.push(`type ${p}.${k}: ${typeOf(x[k])} -> ${typeOf(y[k])}`);
        else walk(x[k], y[k], `${p}.${k}`);
      }
    }
  };
  for (const k of Object.keys(base)) walk(base[k].body, on[k].body, k);
  check(problems.length === 0, 'every baseline field is still present with the same type (only "Unknown" generation -> null)', problems.slice(0, 5).join('; '));
  check(Object.keys(on).every(k => on[k].body.decision_v6 && Array.isArray(on[k].body.decision_v6.changes)), 'decision_v6 trace added to every response');
  const statusChanges = Object.keys(base).filter(k => base[k].body.status !== on[k].body.status);
  const amg = 'WhatsApp Image 2026-11-27 at 8.08.01 AM (1).jpeg'; // Mercedes-AMG ONE: Llama "AMG One", Scout "Project One"
  check(statusChanges.length === 1 && statusChanges[0] === amg && on[amg].body.status === 'not_in_catalogue' && on[amg].body.model === 'AMG One', `exactly one status change, the AMG One catalogue-alias rescue: ${statusChanges.join(', ')}`);
  const removed = Object.keys(base).filter(k => base[k].body.model && !on[k].body.model);
  check(removed.length === 0, 'no shown model is ever removed', removed.join(', '));
  check(Object.keys(on).every(k => on[k].body.collectible_eligible === base[k].body.collectible_eligible && JSON.stringify(on[k].body.rarity) === JSON.stringify(base[k].body.rarity)), 'collectible eligibility and rarity never change');
  check(Object.keys(on).every(k => on[k].body.horsepower === base[k].body.horsepower && on[k].body.top_speed_kmh === base[k].body.top_speed_kmh), 'no specs invented or changed');

  console.log(failed ? `\n${failed} FAILED, ${passed} passed` : `\nALL PASSED (${passed})`);
  process.exitCode = failed ? 1 : 0;
  setTimeout(() => process.exit(process.exitCode ?? 0), 50);
}
main().catch(e => { console.error(e); process.exit(1); });
