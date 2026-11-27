// Benchmark prompts. Each has a stable id and its SHA-256 is recorded in every run manifest.
// None of these is the production prompt; the production path is measured by run-e2e.mjs.
import { sha256 } from './hashes.mjs';

// P0: identical to scripts/scan-verify/benchmark-open.mjs PROMPT (the 2026-11-27 runs), so results stay comparable.
const P0 = 'Identify the car in this photo as precisely as you can. Reply with JSON only, no other text: ' +
  '{"make":"","model":"","generation_or_variant":"","year_range":"","confidence":0.0,"horsepower":0,"top_speed_kmh":0,"zero_to_100_s":0}. ' +
  'confidence is 0 to 1. If you cannot tell, use "unknown" for make or model.';

// P1: cue-structured, hierarchical, with abstention and top-3 candidates. No example car names (avoids bias).
const P1 = [
  'You identify road vehicles from one photo. First look, then decide.',
  'Look at: headlight and taillight shape and layout; grille and bumper openings; badges, emblems and any readable text;',
  'body proportions and silhouette; window line and roofline; rear-quarter shape; wheelbase relative to length; wheels.',
  'Use only what is visible. If a level cannot be told from this photo, set its value to null and its confidence low.',
  'Similar generations and facelifts often differ only in lamps, bumpers and badges: name a generation only if those are visible.',
  'If there is no real road vehicle (toy, model, render, drawing, motorcycle, bus, tractor) set "is_car" to false.',
  'If the vehicle is too covered, cropped, dark or far to identify, set "retake" to true.',
  'Reply with JSON only, no other text:',
  '{"is_car":true,"retake":false,',
  '"levels":{"make":{"value":"","confidence":0.0},"family":{"value":"","confidence":0.0},"model":{"value":"","confidence":0.0},',
  '"generation":{"value":"","confidence":0.0},"body_style":{"value":"","confidence":0.0},"variant":{"value":"","confidence":0.0}},',
  '"year_range":"","visible_cues":[""],',
  '"candidates":[{"make":"","model":"","generation":"","confidence":0.0},{"make":"","model":"","generation":"","confidence":0.0},{"make":"","model":"","generation":"","confidence":0.0}]}',
  'Confidences are 0 to 1. candidates are your three most likely exact models, most likely first.',
].join('\n');

/**
 * V: independent verification of a proposed identity, with counterbalanced candidate order.
 * order 'AB' lists the proposal first, 'BA' lists the alternative first. Both orders are run on every photo.
 */
export function verifyPrompt(candA, candB, order = 'AB') {
  const [first, second] = order === 'AB' ? [candA, candB] : [candB, candA];
  return [
    'Two possible identities are listed for the vehicle in this photo. Judge only from what is visible.',
    `Option 1: ${first}`,
    `Option 2: ${second}`,
    'Reply with JSON only: {"choice":"1" | "2" | "neither","confidence":0.0,"visible_cues":[""]}',
  ].join('\n');
}

export const PROMPTS = {
  P0: { id: 'P0', text: P0 },
  P1: { id: 'P1', text: P1 },
};
for (const p of Object.values(PROMPTS)) p.sha256 = sha256(p.text);

/** P2 = P1 plus the knowledge-base generations for the make the model named (only when a knowledge base exists). */
export function p2Text(generationsForMake) {
  const lines = generationsForMake.map(g => `- ${g.family} ${g.code || ''} (${g.years?.[0] ?? '?'}-${g.years?.[1] ?? 'present'})`.replace(/\s+/g, ' '));
  return `${P1}\nKnown generations for this make (use only if the visible cues support one):\n${lines.join('\n')}`;
}
