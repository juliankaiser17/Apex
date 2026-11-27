// Fake Workers AI for scripts/scan-verify/replay.ts (offline, zero neurons). It answers from globalThis.__replayCurrent,
// which replay.ts sets before each scan:
//   llama:  the RECORDED Llama 3.2 answer for this photo (benchmark P0 prompt) -> wrapped in the production schema
//           (pass2_identification). pass1_observations are EMPTY: the P0 prompt recorded none. SYNTHETIC wrapper.
//   scout:  the RECORDED Llama 4 Scout answer -> the window 5 second opinion.
//   verify: 'echo' (Verify A repeats the raw answer) | 'irrelevant' (off-topic reply) | 'other' (a different model)
//   pairwise: 'raw' (picks the candidate matching the raw answer) | 'first' (position-biased: always the first listed)
//   observations: optional SYNTHETIC pass-1 text for rule probes (H2 / H4); null for the honest replay.
// Every call is appended to globalThis.__replayCalls.
const tokens = { prompt_tokens: 6500, completion_tokens: 120, total_tokens: 6620 };
const wrap = obj => ({ status: 200, json: { success: true, result: { response: JSON.stringify(obj), usage: tokens } } });

export async function respond({ kind, prompt }) {
  const cur = globalThis.__replayCurrent || {};
  (globalThis.__replayCalls ||= []).push({ kind, photo: cur.photo });
  const L = cur.llama || {};
  if (kind === 'second_opinion') {
    const s = cur.scout;
    if (!s) return { status: 500, json: { errors: ['no recorded Scout answer'] } };
    return { status: 200, json: { choices: [{ message: { content: JSON.stringify({ make: s.make ?? 'unknown', model: s.model ?? 'unknown' }) } }], usage: { prompt_tokens: 1400, completion_tokens: 12 } } };
  }
  if (kind === 'main') {
    const isCar = L.make && !/^unknown$/i.test(L.make);
    return wrap({
      status: isCar ? 'identified' : 'uncertain',
      vehicle_present: true,
      viewpoint: 'unknown',
      pass1_observations: cur.observations || {
        body_silhouette: null, dominant_color: null, lighting_cues: null, intake_and_grille_cues: null,
        exhaust_and_rear_lamps: null, hood_aerodynamics: null, aero_and_bodywork: null, distinctive_design_cues: [],
      },
      pass2_identification: {
        make: L.make ?? 'Unknown', model: L.model ?? 'Unknown', generation: L.generation_or_variant || null, variant: null,
        confidence: typeof L.confidence === 'number' ? L.confidence : 0.5, evidence: [],
      },
    });
  }
  if (kind === 'verify_a') {
    if (cur.verify === 'irrelevant') return { status: 200, json: { success: true, result: { response: 'I am sorry, I can only describe the weather in this image.', usage: tokens } } };
    const v = cur.verify === 'other' && cur.verifyOther ? cur.verifyOther : L;
    return wrap({ vehicle_present: true, status: 'identified', make: v.make, model: v.model, generation: null, variant: null, confidence: 0.85, evidence: [] });
  }
  if (kind === 'pairwise') {
    const m = String(prompt).match(/"winner_name": "([^"]*)" \| "([^"]*)"/);
    const [a, b] = m ? [m[1], m[2]] : [null, null];
    let pick = 'Candidate A';
    if (cur.pairwise === 'raw' && a && b) {
      const raw = `${L.model ?? ''}`.toLowerCase();
      pick = b.toLowerCase().includes(raw) && !a.toLowerCase().includes(raw) ? 'Candidate B' : 'Candidate A';
    }
    const name = pick === 'Candidate A' ? a : b;
    (globalThis.__replayPairwise ||= []).push({ photo: cur.photo, a, b, pick, name });
    return wrap({ observed_zones: {}, selected_winner: pick, winner_name: name, confidence: 0.8, candidate_a_matches: [], candidate_a_contradictions: [], candidate_b_matches: [], candidate_b_contradictions: [], evidence: [], reason: 'stub' });
  }
  return wrap({ vehicle_present: true, status: 'identified', make: L.make, model: L.model, confidence: 0.5 });
}
