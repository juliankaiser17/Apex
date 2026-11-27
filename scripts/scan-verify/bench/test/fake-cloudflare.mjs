// Fake Workers AI for the offline e2e test. Answers like Llama 3.2 / Scout would for a Lamborghini Countach,
// a car that is NOT in the Apex catalogue, so the real pipeline's downgrade and window 5 paths are exercised.
export const calls = [];

export async function respond({ kind, model }) {
  calls.push({ kind, model });
  const usage = { prompt_tokens: 6500, completion_tokens: 180, total_tokens: 6680 };
  if (kind === 'second_opinion') {
    return { status: 200, json: { choices: [{ message: { content: '{"make":"Lamborghini","model":"Countach"}' } }], usage: { prompt_tokens: 1400, completion_tokens: 12 } } };
  }
  if (kind === 'main') {
    const answer = {
      status: 'identified', vehicle_present: true, viewpoint: 'front_3q',
      pass1_observations: {
        body_silhouette: 'low wedge two-door coupe', dominant_color: 'red', lighting_cues: 'pop-up headlamps',
        intake_and_grille_cues: 'slatted intakes behind the doors', exhaust_and_rear_lamps: 'four pipes low in the centre',
        hood_aerodynamics: 'flat front lid', aero_and_bodywork: 'large rear wing', distinctive_design_cues: ['scissor doors'],
      },
      pass2_identification: { make: 'Lamborghini', model: 'Countach', generation: 'LP5000 QV', variant: null, confidence: 0.86, evidence: ['wedge body', 'scissor doors'] },
    };
    return { status: 200, json: { success: true, result: { response: JSON.stringify(answer), usage } } };
  }
  // Verify A / pairwise / anything else: a flat answer with the same identity
  return { status: 200, json: { success: true, result: { response: JSON.stringify({ vehicle_present: true, status: 'identified', make: 'Lamborghini', model: 'Countach', confidence: 0.8, selected_winner: 'neither', winner_name: null, evidence: ['wedge'] }), usage } } };
}
