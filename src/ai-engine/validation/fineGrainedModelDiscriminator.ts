/**
 * APEX — Fine-Grained Exact Model Discriminator
 * 
 * Production evidence-grounded discriminator for confusable vehicle models.
 * Eliminates exact-model misidentifications (e.g. MC20 vs GranTurismo, 650S vs 570S,
 * SF90 vs Daytona SP3, 996 vs 997, 675LT vs 650S) using reusable morphological traits
 * and visibility-aware evidence scoring.
 * 
 * HARD CONSTRAINTS & INVARIANTS:
 * 1. Missing expected features may only create a penalty when the feature zone is confirmed VISIBLE.
 * 2. Occluded, cropped, or viewpoint-invisible traits contribute ZERO evidence and ZERO contradiction.
 * 3. Engine layout is candidate metadata, not directly observed visual evidence unless visible.
 * 4. Verification is NEUTRAL PAIRWISE COMPARISON, not an assumed-answer prompt.
 * 5. Morphological fingerprints are reusable traits across all models; ZERO pair-specific hacks.
 * 6. Candidate generation and fine-grained scoring are deterministic/local (0 Cloudflare calls).
 * 7. Visibility-aware evidence states: VISIBLE / PARTIAL / NOT_VISIBLE / OCCLUDED.
 * 8. Only VISIBLE/PARTIAL evidence may affect scoring.
 * 9. No exact-model result can be derived solely from a generic manufacturer prior.
 */

import type { ViewpointType, VisualEvidence } from '../types';
import { evidenceNormalizer } from './evidenceNormalizer';

export type TraitVisibilityState = 'VISIBLE' | 'PARTIAL' | 'NOT_VISIBLE' | 'OCCLUDED';

export type MorphologicalCategory =
  | 'headlight_shape'
  | 'front_intake_grille'
  | 'hood_geometry'
  | 'fender_architecture'
  | 'side_intake_type'
  | 'roofline_greenhouse'
  | 'rear_architecture_and_exhaust'
  | 'wing_and_spoiler_architecture'
  | 'rear_fascia_and_strakes'
  | 'door_architecture'
  | 'proportions'
  | 'aero_architecture';

export interface TraitDescriptor {
  name: string;
  positiveKeywords: string[];
  incompatibleKeywords: string[];
  isEngineMetadata?: boolean;
  isGeneric?: boolean; // If true, contributes low weight (+0.05) to prevent generic supercar priors from dominating
  // Keywords that name architecture SHARED with sibling models of the same family (e.g. the
  // 488 GTB and 488 Pista share the S-duct hood channel; both Spiders share their roof
  // mechanics with the coupe). A match on ONLY these keywords names the family, not the
  // model, and must never register as model-SPECIFIC evidence. Treated as generic-weight
  // (+0.05) support instead.
  familySharedKeywords?: string[];
  // When true, positiveKeywords matched in isolation (without at least one keyword outside
  // the family-shared set) are demoted to generic weight. Used where every positive keyword
  // is individually family-shared but co-occurrence of several is still discriminative.
  familySharedAlone?: boolean;
  // Amendment 3: Strict Visible-Absence Gating. When true, if the zone is strictly VISIBLE
  // (NOT partial) and lacks expected signature while describing normal geometry, applies absence penalty.
  requiresMandatoryAeroPresence?: boolean;
}

export interface ModelMorphologicalFingerprint {
  vehicleId: string;
  make: string;
  model: string;
  generation?: string;
  traits: Partial<Record<MorphologicalCategory, TraitDescriptor>>;
  proportionsDescription: string;
  confusableWith?: string[];
}

export interface TraitEvaluation {
  category: MorphologicalCategory;
  visibility: TraitVisibilityState;
  expectedTraitName: string;
  matched: boolean;
  contradicted: boolean;
  scoreDelta: number;
  reason: string;
}

export interface ScoredCandidateModel {
  vehicleId: string;
  make: string;
  model: string;
  generation?: string;
  displayName: string;
  baseScore: number;
  calibratedScore: number;
  genericEvidenceCount: number;
  specificEvidenceCount: number;
  contradictionCount: number;
  visibleTraitCount: number;
  evidenceDensity: number;
  evaluations: TraitEvaluation[];
  supportingEvidence: string[];
  contradictions: string[];
  unobservableTraits: string[];
}

export interface FineGrainedDiscriminationResult {
  topCandidate: ScoredCandidateModel | null;
  runnerUp: ScoredCandidateModel | null;
  margin: number;
  needsVerification: boolean;
  rawConflict: boolean;
  visibilityMatrix: Record<MorphologicalCategory, TraitVisibilityState>;
  scoredCandidates: ScoredCandidateModel[];
  evidenceGrounded: boolean;
  reason: string;
  variant: string | null;
}

// ─────────────────────────────────────────────────────────────────────────────
// VIEWPOINT VISIBILITY MATRIX
// ─────────────────────────────────────────────────────────────────────────────

export function computeVisibilityMatrix(
  viewpoint: ViewpointType,
  evidenceText: string
): Record<MorphologicalCategory, TraitVisibilityState> {
  const normEv = evidenceText.toLowerCase();

  // Check explicit occlusion cues
  const rearOccluded = normEv.includes('rear occluded') || normEv.includes('rear cropped') || normEv.includes('tail occluded') || normEv.includes('rear not visible');
  const frontOccluded = normEv.includes('front occluded') || normEv.includes('front cropped') || normEv.includes('nose occluded') || normEv.includes('front not visible');
  const sideOccluded = normEv.includes('side occluded') || normEv.includes('profile occluded');
  // For cropped / detail images, aggressively restrict observable zones only on genuine macro/component-only captures
  const isComponentOnly = /\b(wheel\s+only|door\s+only|fender\s+only|badge\s+only|emblem\s+only|macro\s+shot|extreme\s+close[\s-]?up|tight\s+crop)\b/i.test(normEv);
  const isExplicitlyCroppedDetail = viewpoint === 'unknown' && /\b(tightly\s+cropped|close[\s-]?up\s+shot|macro)\b/i.test(normEv);
  const isCroppedOrDetail = isComponentOnly || isExplicitlyCroppedDetail;

  if (isCroppedOrDetail) {
    const hasHeadlightFocus = /\b(headlights?|headlamps?|front\s+lamps?)\b/i.test(normEv);
    const hasGrilleFocus = /\b(front\s+grille|radiator\s+grille)\b/i.test(normEv);
    const hasExhaustFocus = /\b(exhaust|tailpipes?)\b/i.test(normEv);
    const hasDoorFocus = /\b(door|waist|flank)\b/i.test(normEv);

    return {
      headlight_shape: hasHeadlightFocus ? 'VISIBLE' : 'NOT_VISIBLE',
      front_intake_grille: hasGrilleFocus ? 'VISIBLE' : 'NOT_VISIBLE',
      hood_geometry: 'NOT_VISIBLE',
      fender_architecture: 'NOT_VISIBLE',
      roofline_greenhouse: 'NOT_VISIBLE',
      proportions: 'NOT_VISIBLE',
      side_intake_type: hasDoorFocus ? 'PARTIAL' : 'NOT_VISIBLE',
      door_architecture: hasDoorFocus ? 'PARTIAL' : 'NOT_VISIBLE',
      aero_architecture: 'NOT_VISIBLE',
      wing_and_spoiler_architecture: 'NOT_VISIBLE',
      rear_architecture_and_exhaust: hasExhaustFocus ? 'VISIBLE' : 'NOT_VISIBLE',
      rear_fascia_and_strakes: 'NOT_VISIBLE'
    };
  }

  let matrix: Record<MorphologicalCategory, TraitVisibilityState>;

  const hasAffirmativeRearEvidence =
    !rearOccluded &&
    /\b(?:exhaust\s+pipes?|tailpipes?|rear\s+diffuser|rear\s+strakes?|rear\s+lamps?|taillights?|exit(?:ing)?\s+low\s+in\s+the\s+centre|exit(?:ing)?\s+low\s+in\s+the\s+center|exit(?:ing)?\s+in\s+the\s+centre|exit(?:ing)?\s+in\s+the\s+center|centre\s+of\s+the\s+diffuser|center\s+of\s+the\s+diffuser)\b/i.test(normEv);

  switch (viewpoint) {
    case 'front':
      matrix = {
        headlight_shape: frontOccluded ? 'OCCLUDED' : 'VISIBLE',
        front_intake_grille: frontOccluded ? 'OCCLUDED' : 'VISIBLE',
        hood_geometry: frontOccluded ? 'OCCLUDED' : 'VISIBLE',
        fender_architecture: frontOccluded ? 'OCCLUDED' : 'VISIBLE',
        roofline_greenhouse: 'VISIBLE',
        proportions: 'PARTIAL',
        aero_architecture: 'PARTIAL',
        wing_and_spoiler_architecture: 'PARTIAL',
        side_intake_type: 'NOT_VISIBLE',
        rear_architecture_and_exhaust: 'NOT_VISIBLE',
        rear_fascia_and_strakes: 'NOT_VISIBLE',
        door_architecture: 'NOT_VISIBLE'
      };
      break;

    case 'front_3q':
      matrix = {
        headlight_shape: frontOccluded ? 'OCCLUDED' : 'VISIBLE',
        front_intake_grille: frontOccluded ? 'OCCLUDED' : 'VISIBLE',
        hood_geometry: frontOccluded ? 'OCCLUDED' : 'VISIBLE',
        fender_architecture: frontOccluded ? 'OCCLUDED' : 'VISIBLE',
        roofline_greenhouse: 'VISIBLE',
        proportions: 'VISIBLE',
        side_intake_type: sideOccluded ? 'OCCLUDED' : 'VISIBLE',
        door_architecture: sideOccluded ? 'OCCLUDED' : 'PARTIAL',
        aero_architecture: 'VISIBLE',
        wing_and_spoiler_architecture: 'VISIBLE',
        rear_architecture_and_exhaust: 'NOT_VISIBLE',
        rear_fascia_and_strakes: 'NOT_VISIBLE'
      };
      break;

    case 'side':
      matrix = {
        headlight_shape: 'NOT_VISIBLE',
        front_intake_grille: 'NOT_VISIBLE',
        hood_geometry: 'NOT_VISIBLE',
        fender_architecture: frontOccluded ? 'OCCLUDED' : 'VISIBLE',
        roofline_greenhouse: 'VISIBLE',
        proportions: 'VISIBLE',
        side_intake_type: sideOccluded ? 'OCCLUDED' : 'VISIBLE',
        door_architecture: sideOccluded ? 'OCCLUDED' : 'VISIBLE',
        aero_architecture: 'VISIBLE',
        wing_and_spoiler_architecture: 'VISIBLE',
        rear_architecture_and_exhaust: hasAffirmativeRearEvidence ? 'PARTIAL' : 'NOT_VISIBLE',
        rear_fascia_and_strakes: hasAffirmativeRearEvidence ? 'PARTIAL' : 'NOT_VISIBLE'
      };
      break;

    case 'rear_3q':
      matrix = {
        headlight_shape: 'NOT_VISIBLE',
        front_intake_grille: 'NOT_VISIBLE',
        hood_geometry: 'NOT_VISIBLE',
        fender_architecture: sideOccluded ? 'OCCLUDED' : 'PARTIAL',
        roofline_greenhouse: 'VISIBLE',
        proportions: 'VISIBLE',
        side_intake_type: sideOccluded ? 'OCCLUDED' : 'VISIBLE',
        door_architecture: sideOccluded ? 'OCCLUDED' : 'PARTIAL',
        aero_architecture: 'VISIBLE',
        wing_and_spoiler_architecture: rearOccluded ? 'OCCLUDED' : 'VISIBLE',
        rear_architecture_and_exhaust: rearOccluded ? 'OCCLUDED' : 'VISIBLE',
        rear_fascia_and_strakes: rearOccluded ? 'OCCLUDED' : 'VISIBLE'
      };
      break;

    case 'rear':
      matrix = {
        headlight_shape: 'NOT_VISIBLE',
        front_intake_grille: 'NOT_VISIBLE',
        hood_geometry: 'NOT_VISIBLE',
        fender_architecture: 'NOT_VISIBLE',
        roofline_greenhouse: 'VISIBLE',
        proportions: 'PARTIAL',
        side_intake_type: 'NOT_VISIBLE',
        door_architecture: 'NOT_VISIBLE',
        aero_architecture: rearOccluded ? 'OCCLUDED' : 'VISIBLE',
        wing_and_spoiler_architecture: rearOccluded ? 'OCCLUDED' : 'VISIBLE',
        rear_architecture_and_exhaust: rearOccluded ? 'OCCLUDED' : 'VISIBLE',
        rear_fascia_and_strakes: rearOccluded ? 'OCCLUDED' : 'VISIBLE'
      };
      break;

    case 'unknown':
    default:
      matrix = {
        headlight_shape: 'PARTIAL',
        front_intake_grille: 'PARTIAL',
        hood_geometry: 'PARTIAL',
        fender_architecture: 'PARTIAL',
        roofline_greenhouse: 'PARTIAL',
        proportions: 'PARTIAL',
        side_intake_type: 'PARTIAL',
        door_architecture: 'PARTIAL',
        aero_architecture: 'PARTIAL',
        wing_and_spoiler_architecture: 'PARTIAL',
        rear_architecture_and_exhaust: 'PARTIAL',
        rear_fascia_and_strakes: 'PARTIAL'
      };
      break;
  }

  return matrix;
}

// ─────────────────────────────────────────────────────────────────────────────
// SEMANTIC EVIDENCE ROUTING (FIELD-AWARE / VIEWPOINT-AWARE)
//
// A vision model frequently folds the rear of the car into a front field (and vice versa) —
// e.g. the `headlights` field arriving as "Front: two horizontal LED strips … Rear: two vertical
// LED strips …". Concatenating every field into one blob then lets a REAR-lamp description satisfy
// a FRONT-lamp fingerprint, which produced real exact-model misidentifications.
//
// Routing rule: a trait may not be satisfied by text that describes the OPPOSITE end of the car.
// Ambiguous clauses (carrying both front and rear cues, or neither) stay eligible everywhere, so
// proportions/roofline/side reasoning and existing evidence shapes are unaffected.
// ─────────────────────────────────────────────────────────────────────────────

export type EvidenceZone = 'front' | 'rear' | 'global';

const REAR_ZONE_RE = /\b(rear|tails?|taillights?|tail[\s-]?lights?|exhaust|diffuser|spoiler|wing|license\s+plate|number\s+plate|trunk|boot\s+lid|ducktail)\b/i;
const FRONT_ZONE_RE = /\b(front|nose|bonnet|hood|headlights?|headlamps?|grille|grill)\b/i;

/** Traits that must not be satisfied by text describing the opposite end of the vehicle. */
export const CATEGORY_EXCLUDED_ZONES: Partial<Record<MorphologicalCategory, EvidenceZone[]>> = {
  headlight_shape: ['rear'],
  front_intake_grille: ['rear'],
  hood_geometry: ['rear'],
  fender_architecture: ['rear'],
  rear_architecture_and_exhaust: ['front'],
  rear_fascia_and_strakes: ['front'],
  wing_and_spoiler_architecture: ['front'],
  aero_architecture: ['front']
};

/** Classify a single evidence clause by the end of the car it describes. */
export function zoneOfClause(clause: string): EvidenceZone {
  const hasRear = REAR_ZONE_RE.test(clause);
  const hasFront = FRONT_ZONE_RE.test(clause);
  if (hasRear && !hasFront) return 'rear';
  if (hasFront && !hasRear) return 'front';
  return 'global';
}

/**
 * Split free-text evidence into clauses and build the eligible evidence string per trait category.
 * Uses the general EvidenceNormalizer to enforce field-aware anatomical isolation across all makes.
 */
/** Universal generic tokens that cannot establish model-specific positive evidence on their own */
export const UNIVERSAL_GENERIC_TOKENS = new Set([
  'horizontal led strip', 'horizontal led', 'horizontal strip', 'horizontal lamp', 'led strip',
  'horizontal led strips', 'vertical led strip', 'led strips', 'light strip', 'strip lights',
  'slight bulge in the center', 'bulge in the center', 'smooth surface', 'sloping roofline',
  'front splitter', 'rear diffuser', 'air intakes', 'two round headlamps', 'distinctive shape',
  'sloping roofline and short rear deck', 'sloping roofline and curved rear window',
  'no visible vents or louvers', 'no visible vents', 'smooth, flat surface with no visible vents',
  'smooth flat surface', 'smooth flat hood', 'smooth hood without vents', 'clean hood surface',
  'ventless sculpted hood', 'hood without vents', 'smooth hood', 'clean hood', 'flat hood', 'clean bonnet'
]);

export function buildZonedEvidence(
  parts: string[],
  fieldBuckets?: {
    headlights?: string;
    grille?: string;
    hood?: string;
    side?: string;
    roof?: string;
    exhaust?: string;
    taillights?: string;
  }
): {
  full: string;
  forCategory: (category: MorphologicalCategory) => string;
} {
  const combined = parts.filter(Boolean).join(' . ');
  const clauses = evidenceNormalizer.decomposeText(combined);
  const full = clauses.map((c) => c.normalizedText).join(' . ');

  // Field-grounded clauses: prioritize text that came from the dedicated field itself
  const fieldClauses = fieldBuckets ? {
    headlights: evidenceNormalizer.decomposeText(fieldBuckets.headlights || ''),
    grille: evidenceNormalizer.decomposeText(fieldBuckets.grille || ''),
    hood: evidenceNormalizer.decomposeText(fieldBuckets.hood || ''),
    side: evidenceNormalizer.decomposeText(fieldBuckets.side || ''),
    roof: evidenceNormalizer.decomposeText(fieldBuckets.roof || ''),
    exhaust: evidenceNormalizer.decomposeText([fieldBuckets.exhaust, fieldBuckets.taillights].filter(Boolean).join(' . '))
  } : null;

  return {
    full,
    forCategory: (category: MorphologicalCategory) => {
      switch (category) {
        case 'headlight_shape': {
          const direct = fieldClauses ? evidenceNormalizer.filterClausesForZone(fieldClauses.headlights, 'headlights') : '';
          const global = evidenceNormalizer.filterClausesForZone(clauses, 'headlights');
          return direct ? `${direct} . ${global}` : global;
        }
        case 'front_intake_grille': {
          const direct = fieldClauses ? evidenceNormalizer.filterClausesForZone(fieldClauses.grille, 'front_grille') : '';
          const global = evidenceNormalizer.filterClausesForZone(clauses, 'front_grille');
          return direct ? `${direct} . ${global}` : global;
        }
        case 'hood_geometry': {
          const direct = fieldClauses ? evidenceNormalizer.filterClausesForZone(fieldClauses.hood, 'hood') : '';
          const global = evidenceNormalizer.filterClausesForZone(clauses, 'hood');
          return direct ? `${direct} . ${global}` : global;
        }
        case 'side_intake_type':
        case 'door_architecture': {
          const direct = fieldClauses ? evidenceNormalizer.filterClausesForZone(fieldClauses.side, 'side') : '';
          const global = evidenceNormalizer.filterClausesForZone(clauses, 'side');
          return direct ? `${direct} . ${global}` : global;
        }
        case 'roofline_greenhouse': {
          const direct = fieldClauses ? evidenceNormalizer.filterClausesForZone(fieldClauses.roof, 'roof') : '';
          const global = evidenceNormalizer.filterClausesForZone(clauses, 'roof');
          return direct ? `${direct} . ${global}` : global;
        }
        case 'rear_architecture_and_exhaust': {
          const direct = fieldClauses ? evidenceNormalizer.filterClausesForZone(fieldClauses.exhaust, 'rear_exhaust') : '';
          const global = evidenceNormalizer.filterClausesForZone(clauses, 'rear_exhaust');
          return direct ? `${direct} . ${global}` : global;
        }
        case 'rear_fascia_and_strakes':
        case 'wing_and_spoiler_architecture': {
          const direct = fieldClauses ? evidenceNormalizer.filterClausesForZone(fieldClauses.exhaust, 'rear_fascia') : '';
          const global = evidenceNormalizer.filterClausesForZone(clauses, 'rear_fascia');
          return direct ? `${direct} . ${global}` : global;
        }
        default:
          return full;
      }
    }
  };
}

// ─────────────────────────────────────────────────────────────────────────────
// REUSABLE MORPHOLOGICAL FINGERPRINT REGISTRY
// Zero pair-specific rules. Every model registers standardized structural traits.
// ─────────────────────────────────────────────────────────────────────────────

export const MORPHOLOGICAL_FINGERPRINTS: ModelMorphologicalFingerprint[] = [
  // ── MASERATI MC20 ──
  {
    vehicleId: 'maserati-mc20',
    make: 'Maserati',
    model: 'MC20',
    generation: 'M240',
    proportionsDescription: 'Mid-engine cab-forward low-slung supercar with short front hood',
    confusableWith: ['maserati-mc20-cielo', 'maserati-granturismo'],
    traits: {
      headlight_shape: {
        name: 'vertical_compact_led_slit',
        positiveKeywords: ['vertical led', 'vertical slit', 'compact vertical', 'stacked led', 'vertical headlight', 'slit headlight', 'integrated into the front fenders', 'swept back along the fenders', 'fender mounted', 'angular headlamps', 'distinctive led strip'],
        incompatibleKeywords: ['almond swept', 'curved oval', 'large swept back', 'fried egg', 'round bug eye']
      },
      front_intake_grille: {
        name: 'low_wide_horizontal_mouth_splitter',
        positiveKeywords: [
          'low wide mouth', 'carbon splitter', 'low-slung intake', 'wide lower mesh', 'front splitter',
          'horizontal lower grille', 'low mouth', 'lower lip/splitter', 'lower lip',
          'large central intake with a lower lip', 'large air intake with a mesh grille', 'mesh grille',
          'mesh pattern', 'trapezoidal grille with a mesh pattern', 'trapezoidal grille', 'flanked by two air intakes'
        ],
        incompatibleKeywords: ['upright oval grille', 'concave oval grille', 'tall vertical grille', 'prominent central chrome oval', 'vertical slats', 'chrome surround', 'chrome slatted grille']
      },
      side_intake_type: {
        name: 'rear_fender_shoulder_intake',
        positiveKeywords: [
          'shoulder intake', 'rear fender shoulder', 'rear haunch intake', 'mid-engine intake',
          'side air intake behind door', 'c-pillar intake', 'side air intakes', 'side air intake'
        ],
        incompatibleKeywords: ['triple front fender gills', 'shark gills', 'no side intake', 'smooth doors without intake']
      },
      roofline_greenhouse: {
        name: 'cab_forward_teardrop_deck',
        positiveKeywords: ['cab-forward', 'cab forward', 'short front hood', 'glass engine cover', 'teardrop cabin', 'mid-engine deck', 'trident louver'],
        incompatibleKeywords: ['long hood short deck', 'rearward cabin', 'grand tourer proportions', 'upright windshield', '2+2 coupe', 'canvas soft top', 'convertible soft top', 'smooth flat hood with no vents', 'front-engine 2+2']
      },
      door_architecture: {
        name: 'butterfly_doors',
        positiveKeywords: ['butterfly door', 'upward opening door', 'dihedral butterfly'],
        incompatibleKeywords: ['conventional front hinged']
      },
      rear_architecture_and_exhaust: {
        name: 'dual_central_mid_bumper_exhaust',
        positiveKeywords: ['dual central exhaust', 'mid-height exhaust', 'twin center exhaust', 'high diffuser', 'horizontal led blade taillight'],
        incompatibleKeywords: ['quad outer bumper exhaust', 'four tailpipes', 'vertical triangular taillight']
      },
      proportions: {
        name: 'mid_engine_cab_forward',
        positiveKeywords: [
          'cab-forward', 'cab forward', 'short front overhang', 'wide low-slung stance', 'supercar proportions',
          'sports car', 'low-slung', 'sleek low-profile', 'sleek, low-profile body', 'high-performance sports car',
          'sloping roofline and a short rear deck', 'short rear deck'
        ],
        incompatibleKeywords: ['front-engine grand tourer', 'long hood short deck', 'sedan proportions']
      }
    }
  },

  // ── MASERATI GRANTURISMO ──
  {
    vehicleId: 'maserati-granturismo',
    make: 'Maserati',
    model: 'GranTurismo',
    generation: 'Gen 1 (M145)',
    proportionsDescription: 'Front-engine grand tourer with long sweeping hood and rearward 2+2 cabin',
    confusableWith: ['maserati-mc20', 'maserati-grancabrio', 'maserati-granturismo-gen2'],
    traits: {
      headlight_shape: {
        name: 'swept_back_almond_cluster',
        positiveKeywords: ['almond', 'swept-back almond', 'curved oval', 'swept back headlight', 'elongated headlight', 'round headlights', 'chrome surround', 'horizontal led strip below', 'projector headlights'],
        incompatibleKeywords: ['vertical slit', 'vertical compact led', 'horizontal strakes', 'fried egg']
      },
      front_intake_grille: {
        name: 'large_concave_oval_trident_grille',
        positiveKeywords: [
          'concave grille', 'upright oval grille', 'slatted grille', 'vertical slats',
          'large central oval', 'oval trident grille', 'concave vertical', 'grille with vertical slats',
          'vertical slats and a chrome surround', 'distinctive grille design with vertical slats', 'chrome surround'
        ],
        incompatibleKeywords: ['low wide horizontal mouth', 'carbon front splitter without upper oval', 'horizontal strakes', 'mesh grille', 'large air intake with a mesh grille', 'mesh pattern', 'trapezoidal grille with a mesh pattern', 'trapezoidal grille']
      },
      side_intake_type: {
        name: 'front_fender_triple_gills_smooth_quarter',
        positiveKeywords: ['front fender gills', 'triple gills', 'shark gills', 'triple fender vents', 'smooth rear quarter', 'no side scoops', 'smooth door'],
        incompatibleKeywords: ['rear fender shoulder intake', 'large side scoop', 'mid-engine intake behind door', 'side air intakes', 'side air intake']
      },
      roofline_greenhouse: {
        name: 'long_hood_rearward_cabin_gt',
        positiveKeywords: ['long hood', 'rearward cabin', 'sweeping fastback', '2+2', 'grand tourer', 'upright windshield', 'long bonnet', 'sloping hood', 'sweeping fastback gt'],
        incompatibleKeywords: ['cab-forward', 'short front hood', 'glass engine cover over rear axle', 'short hood', 'short rear deck and a short front hood']
      },
      door_architecture: {
        name: 'conventional_doors',
        positiveKeywords: ['conventional door', 'front-hinged door', 'standard door'],
        incompatibleKeywords: ['butterfly door', 'upward opening door', 'dihedral']
      },
      rear_architecture_and_exhaust: {
        name: 'quad_exhaust_tips_outer_bumper',
        positiveKeywords: ['quad exhaust', 'quad tips', 'four exhaust pipes', 'outer bumper exhaust', 'triangular taillight'],
        incompatibleKeywords: ['dual central mid-height exhaust', 'single center exhaust', 'full horizontal strakes']
      },
      proportions: {
        name: 'front_engine_grand_tourer',
        positiveKeywords: ['long hood', 'rearward cabin', 'grand tourer proportions', 'long dash to axle'],
        incompatibleKeywords: ['cab-forward mid-engine', 'short front overhang', 'supercar proportions', 'cab forward', 'short front hood', 'cab-forward']
      }
    }
  },

  // ── MCLAREN 650S ──
  {
    vehicleId: 'mclaren-650s',
    make: 'McLaren',
    model: '650S',
    generation: 'P11',
    proportionsDescription: 'Mid-engine Super Series supercar with P1-style crescent headlights and large side radiator intakes',
    confusableWith: ['mclaren-650s-spider', 'mclaren-675lt', 'mclaren-675lt-spider', 'mclaren-570s', 'mclaren-720s', 'mclaren-p1'],
    traits: {
      headlight_shape: {
        name: 'p1_crescent_c_shape',
        positiveKeywords: ['crescent', 'c-shape', 'c shape', 'p1 style', 'p1-inspired', 'blade crescent', 'curved blade', 'black crescent housing', 'speedmark', 'boomerang', 'mclaren logo', 'black trim headlights', 'round headlights with black trim', 'headlights with black trim', 'black headlight housing'],
        incompatibleKeywords: ['teardrop swept cluster', 'elongated teardrop without crescent', 'vertical slit', 'round bug eye'],
        familySharedKeywords: ['crescent', 'c-shape', 'c shape', 'p1 style', 'p1-inspired', 'blade crescent', 'curved blade', 'speedmark', 'boomerang'],
        familySharedAlone: true
      },
      front_intake_grille: {
        name: 'p1_style_front_bumper',
        positiveKeywords: ['p1 bumper', 'deep dual intakes', 'bumper pods', 'p1-inspired front', 'front bumper with lower intakes', 'front intake nacelles', 'large air intake below grille'],
        incompatibleKeywords: ['three-segment aero blade', 'singleframe', 'upright oval', 'carbon endplate', 'front endplate', 'splitter endplate', 'front fender louver', 'fender louvers', 'endplate', 'endplates', 'winglet', 'winglets', 'endplates/winglets', 'splitter with endplates', 'blade with endplates', 'carbon blade with endplates', 'upturned endplates']
      },
      side_intake_type: {
        name: 'large_side_radiator_scoop',
        positiveKeywords: ['large side scoop', 'radiator intake behind door', 'prominent side scoop', 'deep door recess', 'open side radiator', 'side radiator scoop', 'side air intake', 'side air scoop', 'side radiator intake', 'side intake scoop', 'large side air intakes'],
        familySharedKeywords: ['large side scoop', 'radiator intake behind door', 'prominent side scoop', 'deep door recess', 'open side radiator', 'side radiator scoop', 'side air intake', 'side air scoop', 'side radiator intake', 'side intake scoop', 'large side air intakes', 'side air intakes', 'side intake', 'side radiator'],
        familySharedAlone: true,
        incompatibleKeywords: ['floating tendon', 'tendon duct without open scoop', 'smooth door tendon', 'fender gills only']
      },
      door_architecture: {
        name: 'dihedral_doors',
        positiveKeywords: ['dihedral door', 'dihedral doors'],
        incompatibleKeywords: ['conventional door', 'gullwing'],
        isGeneric: true,
        familySharedKeywords: ['dihedral door', 'dihedral doors'],
        familySharedAlone: true
      },
      roofline_greenhouse: {
        name: 'cab_forward_mid_engine_cockpit',
        positiveKeywords: ['cab-forward', 'mid-engine cockpit', 'glass engine bay', 'compact greenhouse'],
        incompatibleKeywords: ['flying buttress', 'wraparound visor canopy', 'long hood gt', 'convertible', 'spider', 'spyder', 'open top', 'open-top', 'retractable hardtop', 'folding hardtop', 'spider tonneau']
      },
      rear_architecture_and_exhaust: {
        name: 'dual_central_mid_bumper_exhaust_airbrake',
        positiveKeywords: ['dual central exhaust', 'mid-height exhaust', 'active rear airbrake', 'black rear fascia'],
        incompatibleKeywords: ['top-exit', 'top exit', 'titanium exhaust', 'circular titanium', 'quad exhaust', 'full width strakes']
      },
      aero_architecture: {
        name: 'active_rear_airbrake',
        positiveKeywords: ['active airbrake', 'deployable rear wing', 'airbrake', '650s airbrake'],
        incompatibleKeywords: ['fixed giant swan neck wing', 'fixed ducktail'],
        familySharedKeywords: ['airbrake', 'deployable rear wing']
      },
      proportions: {
        name: 'mid_engine_supercar',
        positiveKeywords: ['mid-engine', 'cab-forward', 'low slung', 'supercar'],
        incompatibleKeywords: ['front-engine', 'suv', 'sedan']
      }
    }
  },

  // ── MCLAREN 570S ──
  {
    vehicleId: 'mclaren-570s',
    make: 'McLaren',
    model: '570S',
    generation: 'Sports Series',
    proportionsDescription: 'Mid-engine Sports Series coupe featuring dihedral doors with floating aerodynamic tendons and teardrop lighting',
    confusableWith: ['mclaren-650s', 'mclaren-650s-spider', 'mclaren-675lt', 'mclaren-720s', 'mclaren-artura'],
    traits: {
      headlight_shape: {
        name: 'teardrop_swept_cluster',
        positiveKeywords: ['teardrop headlight', 'swept cluster', 'elongated teardrop lens', 'integrated daytime blade', 'swept back lens', 'teardrop shape', 'thin horizontal led strips', 'horizontal led strip', 'thin horizontal led', 'front lamps are thin, horizontal led strips', 'swept led headlights', 'sports series headlights'],
        incompatibleKeywords: ['crescent', 'p1-inspired', 'p1 style', 'p1 crescent', 'c-shape black housing', 'c-shape', 'deep eye-socket', 'eye socket cavity', 'round bug eye']
      },
      front_intake_grille: {
        name: 'three_segment_aero_blade_bumper',
        positiveKeywords: ['three-segment', 'aero blade', 'tripartite front splitter', 'sports series bumper', 'front splitter is a thin, horizontal blade', 'thin, horizontal blade', 'thin horizontal blade', 'horizontal opening with a mesh pattern', 'horizontal opening with mesh', 'large, horizontal opening with a mesh pattern'],
        incompatibleKeywords: ['p1 front bumper', 'p1-derived', 'p1-inspired', 'p1 bumper', 'deep eye socket', 'large concave oval', 'horizontal strakes across front']
      },
      hood_geometry: {
        name: 'smooth_front_hood_no_louvers',
        positiveKeywords: ['smooth hood', 'clean front lid', 'smooth flat surface with no vents', 'clean bonnet without vents', 'flat surface with no vents or louvers', 'smooth flat surface', 'smooth, flat surface with no vents or louvers'],
        incompatibleKeywords: ['deep carbon nostrils', 'hood air extractors', 'fender louvers and hood nostrils', 's-duct extractor']
      },
      side_intake_type: {
        name: 'dihedral_floating_tendon_intake',
        positiveKeywords: ['floating tendon', 'tendon duct', 'door channel', 'no open side scoop', 'smooth door tendon', 'floating door tendon', 'integrated door duct', 'tendon air intake', 'door air intake', 'small side air intake', 'small side intake', 'small vertical opening', 'small, vertical opening', 'side air intakes are small, vertical openings', 'small vertical openings', 'side air intakes are small', 'recessed side intake', 'tendon'],
        incompatibleKeywords: ['turning vane', 'carbon turning vane', 'large open side scoop', 'prominent open side scoop', 'crescent side scoop', 'large open turning vane', 'large side radiator scoop']
      },
      roofline_greenhouse: {
        name: 'flying_buttress_c_pillar',
        positiveKeywords: ['floating c-pillar', 'floating pillar', 'glass hatch', 'sports series roofline'],
        incompatibleKeywords: ['retractable hardtop', 'spider tonneau', 'canvas roof', 'soft top', 'p11 roofline', 'wraparound visor canopy', 'long hood gt']
      },
      aero_architecture: {
        name: 'fixed_rear_spoiler_no_airbrake',
        positiveKeywords: ['fixed rear spoiler', 'fixed aero'],
        incompatibleKeywords: ['active airbrake', 'active rear airbrake', 'deployable airbrake', 'airbrake']
      },
      rear_architecture_and_exhaust: {
        name: 'dual_lower_bumper_exhaust_tips',
        positiveKeywords: ['dual lower exhaust', 'lower bumper tips', 'curved led blade', 'fixed rear mesh', 'two exhaust pipes exit low in the centre', 'two exhaust pipes exit low'],
        incompatibleKeywords: ['active airbrake', 'dual top-exit circular titanium', 'quad exhaust']
      },
      door_architecture: {
        name: 'dihedral_doors_with_floating_tendons',
        positiveKeywords: ['dihedral door', 'dihedral doors', 'tendon door', 'floating door', 'floating tendon'],
        incompatibleKeywords: ['conventional door', 'gullwing'],
        familySharedKeywords: ['dihedral door', 'dihedral doors'],
        familySharedAlone: true
      },
      proportions: {
        name: 'mid_engine_sports_series',
        positiveKeywords: ['mid-engine', 'cab-forward', 'compact supercar'],
        incompatibleKeywords: ['front-engine gt', 'suv', 'sedan']
      }
    }
  },

  // ── MCLAREN 675LT ──
  {
    vehicleId: 'mclaren-675lt',
    make: 'McLaren',
    model: '675LT',
    generation: 'P11',
    proportionsDescription: 'Lightweight track-focused Longtail with extended carbon airbrake and dual top-exit circular titanium exhausts',
    confusableWith: ['mclaren-675lt-spider', 'mclaren-650s', 'mclaren-650s-spider', 'mclaren-570s', 'mclaren-720s', 'mclaren-765lt', 'mclaren-p1'],
    traits: {
      headlight_shape: {
        name: 'p1_crescent_c_shape',
        positiveKeywords: ['crescent', 'c-shape', 'c shape', 'p1 style', 'p1-inspired', 'blade crescent', 'curved blade', 'black crescent housing', 'speedmark', 'boomerang', 'mclaren logo', 'black trim headlights', 'round headlights with black trim', 'headlights with black trim', 'black headlight housing'],
        incompatibleKeywords: ['teardrop swept cluster', 'vertical slit', 'round bug eye'],
        familySharedKeywords: ['crescent', 'c-shape', 'c shape', 'p1 style', 'p1-inspired', 'blade crescent', 'curved blade', 'speedmark', 'boomerang'],
        familySharedAlone: true
      },
      front_intake_grille: {
        name: 'carbon_splitter_with_endplates',
        positiveKeywords: ['carbon front endplate', 'front endplate', 'carbon endplate', 'splitter endplate', 'front winglet', 'front fender louver', 'fender louvers', 'front splitter', 'carbon front splitter', 'carbon splitter',
          // Semantic variants of the extended-splitter-with-upturned-endplates geometry:
          'winglets at the outer corners', 'upturned endplates', 'upturned outer corners', 'upturned corners', 'splitter winglets', 'carbon blade with winglets', 'deep carbon blade with winglets',
          'endplate', 'endplates', 'winglet', 'winglets', 'endplates/winglets', 'splitter with endplates', 'blade with endplates', 'carbon blade with endplates', 'deep dark carbon blade with endplates'],
        // P11 FAMILY-SHARED: a plain/carbon front splitter is common to the whole Super Series;
        // only endplate/louvre/winglet geometry is LT-specific. Splitter wording alone must not
        // manufacture model-specific separation from the 650S.
        familySharedKeywords: ['front splitter', 'carbon front splitter', 'carbon splitter'],
        familySharedAlone: true,
        incompatibleKeywords: ['three-segment aero blade', 'concave oval'],
        requiresMandatoryAeroPresence: true
      },
      side_intake_type: {
        name: 'carbon_side_radiator_scoop',
        positiveKeywords: ['carbon side intake', 'extended carbon side sills', 'carbon side skirts', 'carbon side sills', 'extended carbon', 'carbon side scoop'],
        incompatibleKeywords: ['floating tendon', 'tendon duct', 'smooth door'],
        familySharedKeywords: ['large side scoop', 'radiator scoop', 'side radiator', 'side intake'],
        familySharedAlone: true
      },
      door_architecture: {
        name: 'dihedral_doors',
        positiveKeywords: ['dihedral door', 'dihedral doors'],
        incompatibleKeywords: ['conventional door', 'gullwing'],
        isGeneric: true,
        familySharedKeywords: ['dihedral door', 'dihedral doors'],
        familySharedAlone: true
      },
      roofline_greenhouse: {
        name: 'cab_forward_cockpit',
        positiveKeywords: ['cab-forward', 'glass engine cover', 'compact cockpit'],
        incompatibleKeywords: ['flying buttress', 'long hood gt', 'convertible', 'spider', 'spyder', 'open top', 'open-top', 'retractable hardtop', 'folding hardtop', 'spider tonneau'],
        isGeneric: true
      },
      rear_architecture_and_exhaust: {
        name: 'dual_circular_titanium_top_exit_exhaust',
        positiveKeywords: ['dual circular titanium exhaust', 'top-exit exhaust', 'titanium exhaust tips', 'extended longtail airbrake', 'enlarged airbrake', 'carbon rear bumper'],
        incompatibleKeywords: ['dual lower bumper exhaust', 'quad exhaust tips']
      },
      aero_architecture: {
        name: 'extended_longtail_active_airbrake',
        positiveKeywords: ['longtail airbrake', 'active longtail', '50% larger airbrake', 'extended rear wing', 'carbon airbrake', 'extended longtail'],
        incompatibleKeywords: ['no airbrake', 'fixed ducktail']
      },
      proportions: {
        name: 'mid_engine_longtail',
        positiveKeywords: ['mid-engine', 'extended rear longtail', 'low slung'],
        incompatibleKeywords: ['front-engine gt', 'sedan']
      }
    }
  },

  // ── FERRARI AMALFI ──
  {
    vehicleId: 'ferrari-amalfi',
    make: 'Ferrari',
    model: 'Amalfi',
    generation: 'F169M',
    proportionsDescription: 'Front-mid engine 2+2 grand tourer with long sweeping sculpted hood, body-color perforated front grille, clean body sides, and active 3-position rear spoiler',
    confusableWith: ['ferrari-296-gts', 'ferrari-daytona-sp3', 'ferrari-sf90-stradale', 'ferrari-458-italia', 'ferrari-296-gtb', 'ferrari-458-spider', 'ferrari-488-pista', 'ferrari-roma', 'ferrari-812-superfast', 'ferrari-laferrari'],
    traits: {
      proportions: {
        name: 'front_mid_engine_2plus2_grand_tourer',
        positiveKeywords: ['front-mid engine', 'long sweeping hood', 'grand tourer proportions', '2+2', 'cab-rearward', 'fastback', 'grand touring coupe'],
        incompatibleKeywords: ['cab-forward mid-engine', 'mid-engine', 'short front hood', 'extreme wedge monovolume', 'targa prototype']
      },
      front_intake_grille: {
        name: 'monolithic_body_color_perforated_grille',
        positiveKeywords: ['body-color perforated', 'perforated grille', 'monolithic front grille', 'integrated front grille', 'seamless grille surface', 'body-colour grille'],
        // Bare "horizontal slats" is unreliable mesh-grille wording (VLMs describe real 296
        // grilles that way), so it must not contradict the monolithic nose; the full-width
        // strakes architecture remains a genuine contradiction.
        incompatibleKeywords: ['horizontal strakes across entire grille', 'open gaping mouth with deformable winglets', 'oval trident grille']
      },
      // STRUCTURED GEOMETRY ONLY. Generic lamp wording ("slender LED", "horizontal LED strip",
      // "slim horizontal headlight") is shared by every modern Ferrari and must never be a
      // discriminating trait — it is what let a generic LED description promote the wrong model.
      // The Amalfi's discriminator is a shallow lamp BAR whose inner tip sweeps DOWN into the
      // grille's leading edge, with no closed/annular element.
      headlight_shape: {
        name: 'thin_lamp_bar_with_indown_swept_inner_tip',
        positiveKeywords: ['drl blade', 'lamp bar', 'thin horizontal lamp', 'narrow lamp bar', 'lamp bar along the nose', 'inward down swept lamp tip', 'lamp merging into the grille edge'],
        incompatibleKeywords: ['c-shaped', 'c-clamp', 'c shaped', 'annular lamp', 'ring shaped lamp', 'slotted lamp', 'elongated vertical', 'vertical lens', 'tall narrow lamp', 'eyelid', 'partial cover', 'round bug eye', 'fried egg', 'horizontal light strip bisecting', 'bisecting led strip']
      },
      hood_geometry: {
        name: 'long_sculpted_hood_without_vents',
        // "long hood" / "sweeping hood" is family-shared front-mid-engine Ferrari wording
        // (measured: bare "long hood" manufactures this trait on non-Amalfi cars); only the
        // ventless-sculpture observation may satisfy it.
        positiveKeywords: ['sculpted hood without vents', 'clean hood surface', 'ventless sculpted hood', 'hood without vents or nostrils'],
        incompatibleKeywords: ['deep hood nostrils', 'dual hood vents with strakes', 'radiator extractor in hood']
      },
      side_intake_type: {
        name: 'clean_sculpted_body_sides_without_side_scoops',
        // ABSENCE-MINING DISCIPLINE: bare negation enumerations ("no side scoops or spoilers",
        // "smooth doors") are NOT positive Amalfi architecture — from a front view they merely
        // describe an unobservable zone and previously manufactured a false +0.30 on other models.
        // Only an affirmative description of sculpted/clean flanks may satisfy this trait.
        positiveKeywords: ['clean body sides', 'clean sculpted sides', 'sculpted clean flanks', 'clean flanks', 'sculpted waistline'],
        incompatibleKeywords: ['large side radiator scoops', 'rear fender shoulder intake', 'side air boxes', 'side intake ducts behind doors']
      },
      door_architecture: {
        name: 'conventional_front_hinged_doors',
        positiveKeywords: ['conventional door', 'front hinged door', 'standard door'],
        incompatibleKeywords: ['butterfly doors', 'dihedral doors', 'gullwing doors', 'scissor doors']
      },
      wing_and_spoiler_architecture: {
        name: 'active_three_position_flush_rear_spoiler',
        positiveKeywords: ['active 3-position spoiler', 'three-position spoiler', 'flush rear spoiler', 'integrated rear spoiler at base of window'],
        incompatibleKeywords: ['towering rear wing', 'swan-neck wing', 'large fixed track wing', 'prominent ducktail spoiler']
      },
      rear_fascia_and_strakes: {
        name: 'minimalist_horizontal_led_lightbars_and_lower_diffuser',
        positiveKeywords: ['minimalist taillight', 'horizontal led lightbar', 'clean rear tail', 'lower aerodynamic diffuser'],
        incompatibleKeywords: ['full-width horizontal rear strakes', 'horizontal slats across entire rear', 'quad round taillights']
      },
      rear_architecture_and_exhaust: {
        name: 'quad_round_exhaust_tailpipes_in_dual_clusters',
        positiveKeywords: ['quad round exhaust', 'quad circular exhaust', 'dual pairs of round exhaust', 'four circular tailpipes'],
        incompatibleKeywords: [
          'triple central exhaust', 'dual high-mounted rectangular exhaust in center', 'top-exit exhaust',
          'single central exhaust', 'single centre exhaust', 'one central tailpipe',
          'central exhaust', 'centre exhaust', 'in the center of the diffuser', 'in the centre of the diffuser',
          'in the center of the rear diffuser', 'in the centre of the rear diffuser',
          'central exhaust in the diffuser', 'centre exhaust in the diffuser',
          'exit low in the centre', 'exit low in the center', 'exiting low in the centre', 'exiting low in the center'
        ]
      }
    }
  },

  // ── FERRARI DAYTONA SP3 ──
  {
    vehicleId: 'ferrari-daytona-sp3',
    make: 'Ferrari',
    model: 'Daytona SP3',
    generation: 'Icona',
    proportionsDescription: 'Icona hypercar with wraparound visor canopy, horizontal louvers/strakes, and fender-mounted mirrors',
    confusableWith: ['ferrari-sf90-spider', 'ferrari-amalfi', 'ferrari-sf90-stradale', 'ferrari-488-pista', 'ferrari-458-italia', 'ferrari-296-gtb', 'ferrari-458-spider', 'ferrari-roma', 'ferrari-812-superfast', 'ferrari-laferrari'],
    traits: {
      headlight_shape: {
        name: 'horizontal_eyelid_covers',
        positiveKeywords: [
          'eyelid', 'eyelid covers', 'partial covers', 'horizontal partial cover', 'slat headlights',
          'retractable covers', 'retractable eyelid', 'pop-up covers', 'slatted eyelid', 'eyelids',
          'thin horizontal headlamps', 'thin horizontal headlights', 'horizontal headlamps with black',
          'horizontal headlights with black', 'horizontal slit headlamps', 'horizontal slit headlights',
          'low horizontal headlamps', 'low horizontal headlights', 'recessed horizontal headlights',
          'horizontal led strip', 'horizontal led strips', 'horizontal led',
          'horizontal led strip across the front bumper', 'thin horizontal led strip across the front bumper',
          'thin horizontal led strip', 'horizontal led strip across',
          'horizontal led strips on the front bumper', 'horizontal led strip on the front bumper', 'two horizontal led strips on the front bumper',
          'distinctive led strip running along the bottom edge of the bumper', 'distinctive led strip running along the bottom edge',
          'distinctive led strip', 'led with a distinctive led strip'
        ],
        incompatibleKeywords: ['open c-shape matrix', 'c-clamp headlight', 'c-shaped', 'c-shape', 'round bug eye', 'elongated vertical', 'swept-back headlights']
      },
      front_intake_grille: {
        name: 'horizontal_strakes_slatted_grille',
        positiveKeywords: [
          'horizontal strakes', 'strake grille', 'strakes across', 'full width strakes',
          'horizontal slats across front bumper', 'slatted strakes', 'slatted grille', 'horizontal slats',
          'horizontal slat', 'large horizontal grille', 'horizontal grille with black', 'wide horizontal grille',
          'horizontal front grille', 'horizontal front intake', 'horizontal blade', 'horizontal splitter',
          'low flat front splitter', 'horizontal bumper opening',
          'front splitter with a deep, dark carbon blade', 'deep, dark carbon blade', 'deep dark carbon blade',
          'blade that rises upward into endplates', 'carbon blade that rises upward',
          'deep, dark carbon fiber piece', 'deep dark carbon fiber piece', 'front splitter is a deep, dark carbon',
          'large, horizontal grille with vertical slats', 'horizontal grille with vertical slats', 'grille with vertical slats'
        ],
        incompatibleKeywords: ['kidney grille', 'singleframe', 'front mustache', 'deformable winglets', 'shut-off gurney', 'gurney', 'body-color perforated', 'mustache bar', 'horizontal bar across grille']
      },
      hood_geometry: {
        name: 'sculpted_hood_with_deep_air_vents',
        positiveKeywords: [
          'hood vents', 'sculpted air vents on hood', 'hood air extractors', 'dual hood scoops',
          'sculpted hood', 'central spine', 'deep air vents', 'air vents on hood',
          'hood has a slight bulge in the center and a small vent', 'small vent', 'small vent on',
          'dual hood air chimneys', 'hood air chimneys'
        ],
        incompatibleKeywords: ['deep s-duct extractor', 'giant hood nostrils', 'power bulge with cowl induction']
      },
      side_intake_type: {
        name: 'door_top_sculpted_air_channel',
        positiveKeywords: ['sculpted waist', 'door top intake', 'door air duct', 'butterfly door intake box', 'waist channel'],
        incompatibleKeywords: ['triple fender gills only', 'floating tendon', 'smooth door', 'clean rear fender', 'clean body sides']
      },
      roofline_greenhouse: {
        name: 'wraparound_visor_canopy',
        positiveKeywords: ['wraparound visor', 'visor canopy', 'helmet canopy', 'targa visor', 'hidden a-pillar', 'curved glass windshield', 'wraparound cabin and windshield', 'wraparound cabin', 'wraparound windshield'],
        incompatibleKeywords: ['conventional pillars', 'standard coupe greenhouse', 'sedan roofline', 'fastback grand tourer']
      },
      door_architecture: {
        name: 'butterfly_doors_with_intake_box',
        positiveKeywords: ['butterfly door', 'fender-mounted mirror', 'door tops mirror', 'butterfly doors with integrated air intakes', 'butterfly doors with air intakes', 'butterfly doors with air channel'],
        incompatibleKeywords: ['conventional door', 'front hinged door']
      },
      wing_and_spoiler_architecture: {
        name: 'integrated_lip_spoiler_above_horizontal_strakes',
        positiveKeywords: ['integrated lip spoiler', 'rear strake wing', 'lip spoiler'],
        incompatibleKeywords: ['active 3-position spoiler', 'towering swan-neck wing']
      },
      rear_fascia_and_strakes: {
        name: 'full_width_horizontal_rear_strakes',
        positiveKeywords: [
          'horizontal rear strakes', 'rear strakes', 'horizontal slats rear', 'rear louvers',
          'horizontal led strip across the top of the rear bumper', 'horizontal led strip across the rear', 'horizontal led strip across', 'large, curved spoiler', 'curved spoiler'
        ],
        incompatibleKeywords: ['minimalist taillight', 'clean rear tail without strakes']
      },
      rear_architecture_and_exhaust: {
        name: 'full_width_horizontal_rear_strakes_twin_central_high_exit',
        positiveKeywords: [
          'horizontal rear strakes', 'rear strakes', 'horizontal slats rear', 'twin central high-exit rectangular exhaust', 'central rectangular exhaust',
          'two exhaust pipes exiting low in the centre of the rear diffuser', 'two exhaust pipes exiting low in the center of the rear diffuser', 'two exhaust pipes exiting low', 'two exhaust pipes exit low', 'exhaust pipes exiting low in the centre', 'exhaust pipes exiting low in the center'
        ],
        incompatibleKeywords: ['round twin exhaust tips', 'quad outer tips', 'round taillights', 'single round taillights', 'triple central exhaust', 'triple exhaust', 'three central exhaust', 'quad round exhaust']
      },
      proportions: {
        name: 'mid_engine_icona_prototype',
        positiveKeywords: ['cab-forward', 'prototype sports car proportions', 'sculpted waist', 'low slung', 'prototype-inspired sculptural bodywork', 'prototype-inspired', 'sculptural bodywork', 'double-crested front-fender forms', 'double-crested front fenders', 'double-crested fenders'],
        incompatibleKeywords: ['front-engine gt', 'suv', 'sedan', 'long sweeping hood and cab-rearward']
      }
    }
  },

  // ── FERRARI 458 ITALIA ──
  {
    vehicleId: 'ferrari-458-italia',
    make: 'Ferrari',
    model: '458 Italia',
    generation: 'F142',
    proportionsDescription: 'Mid-rear naturally aspirated V8 coupe with elongated vertical swept-back headlights, deformable mustache aero winglets, single round taillights, and triple central exhaust',
    confusableWith: ['ferrari-458-spider', 'ferrari-488-pista', 'ferrari-sf90-stradale', 'ferrari-daytona-sp3', 'ferrari-amalfi', 'ferrari-296-gtb', 'ferrari-roma', 'ferrari-812-superfast', 'ferrari-laferrari'],
    traits: {
      // STRUCTURED GEOMETRY ONLY: the F142 discriminator is a TALL, vertically oriented lens that
      // sweeps back along the wing — not generic "LED strip" wording.
      headlight_shape: {
        name: 'tall_vertical_swept_back_lens',
        positiveKeywords: [
          'elongated vertical', 'swept-back headlight', 'vertical lens', 'vertically oriented lamp',
          'vertical headlight', 'f142 headlight', 'tall narrow lamp',
          'angular headlamps', 'swept-back headlamps', 'vertical swept-back'
        ],
        incompatibleKeywords: [
          'horizontal eyelid covers', 'retractable covers', 'c-clamp', 'c-shaped', 'c shaped',
          'annular lamp', 'slotted lamp', 'lamp bar', 'round bug eye', 'fried egg',
          'thin horizontal headlamps', 'thin horizontal headlights', 'horizontal slit headlamps',
          'horizontal slit headlights', 'horizontal headlamps with black', 'horizontal headlights with black',
          'low horizontal headlamps', 'low horizontal headlights'
        ]
      },
      front_intake_grille: {
        name: 'single_wide_mouth_with_flexible_mustache_winglets',
        positiveKeywords: [
          'single wide mouth', 'front mustache', 'deformable winglets', 'flexible aero elastomeric',
          'central horse badge grille', 'mustache winglets',
          'trapezoidal grille with a horizontal bar', 'horizontal bar and a pair of air intakes', 'front bumper with horizontal bar', 'horizontal bar across grille'
        ],
        incompatibleKeywords: [
          'horizontal strakes', 'horizontal slats across front bumper', 'twin kidney', 'panamericana',
          'slatted front bumper', 'body-color perforated', 'perforated front grille', 'monolithic grille',
          'large horizontal grille', 'horizontal grille with black', 'wide horizontal grille', 'horizontal front grille'
        ]
      },
      hood_geometry: {
        name: 'smooth_sloping_front_lid_without_s_duct',
        positiveKeywords: [
          'smooth front lid', 'clean sloping front bonnet', 'smooth hood without vents'
        ],
        incompatibleKeywords: ['s-duct', 'hood air extractor', 'deep hood channel', 'hood nostril', 'dual nostrils', 'hood vents', 'sculpted air vents on hood', 'deep air vents']
      },
      side_intake_type: {
        name: 'clean_haunches_no_side_scoop',
        positiveKeywords: ['smooth door', 'clean rear fender', 'clean flank', 'no side intake scoop', 'smooth waist', 'unbroken haunches'],
        incompatibleKeywords: ['sculpted waist channel', 'butterfly door intake box', 'large side scoop', 'haunch intake']
      },
      roofline_greenhouse: {
        name: 'fixed_coupe_roof_sloping_rear_glass_engine_cover',
        positiveKeywords: ['fixed coupe roof', 'glass rear engine cover', 'sloping rear glass', 'mid-engine glass hatch', 'coupe roofline'],
        incompatibleKeywords: ['dual rear flying buttresses', 'buttresses', 'open top targa', 'retractable hardtop', 'wraparound visor canopy']
      },
      rear_architecture_and_exhaust: {
        name: 'triple_central_exhaust_pipes_single_round_taillights',
        positiveKeywords: ['triple central exhaust', 'triple exhaust', 'three central exhaust', '3 central exhaust', 'three exhaust tips', 'single round taillights', 'round circular taillights'],
        incompatibleKeywords: ['full width horizontal rear strakes', 'horizontal rear strakes', 'rectangular exhaust', 'twin dual outer exhaust', 'squircle taillights', 'single central exhaust', 'single centre exhaust', 'one central tailpipe', 'center of the rear diffuser', 'centre of the rear diffuser', 'exit low in the centre', 'exit low in the center', 'two exhaust pipes exit low']
      },
      rear_fascia_and_strakes: {
        name: 'single_round_taillights',
        positiveKeywords: ['single round taillights', 'round taillights', 'circular taillights'],
        incompatibleKeywords: ['horizontal and rectangular', 'rectangular rear lamps', 'horizontal rear lamps', 'horizontal led strip across the rear', 'full-width horizontal rear strakes']
      },
      proportions: {
        name: 'mid_engine_berlinetta',
        positiveKeywords: ['mid-engine', 'cab-forward', 'berlinetta', 'low slung supercar', 'swept front'],
        incompatibleKeywords: ['front-engine gt', 'suv', 'sedan']
      }
    }
  },

  // ── FERRARI 458 SPIDER ──
  {
    vehicleId: 'ferrari-458-spider',
    make: 'Ferrari',
    model: '458 Spider',
    generation: 'F142',
    proportionsDescription: 'Mid-rear naturally aspirated V8 open-top supercar with retractable aluminum hardtop, dual rear flying buttresses, single round taillights, and triple central exhaust',
    confusableWith: ['ferrari-sf90-spider', 'ferrari-296-gts', 'ferrari-458-italia', 'ferrari-488-pista', 'ferrari-sf90-stradale', 'ferrari-daytona-sp3', 'ferrari-amalfi', 'ferrari-296-gtb', 'ferrari-roma', 'ferrari-812-superfast', 'ferrari-laferrari'],
    traits: {
      // STRUCTURED GEOMETRY ONLY: the F142 discriminator is a TALL, vertically oriented lens that
      // sweeps back along the wing — not generic "LED strip" wording.
      headlight_shape: {
        name: 'tall_vertical_swept_back_lens',
        positiveKeywords: [
          'elongated vertical', 'swept-back headlight', 'vertical lens', 'vertically oriented lamp',
          'vertical headlight', 'f142 headlight', 'tall narrow lamp',
          'angular headlamps', 'swept-back headlamps', 'vertical swept-back'
        ],
        incompatibleKeywords: [
          'horizontal eyelid covers', 'retractable covers', 'c-clamp', 'c-shaped', 'c shaped',
          'annular lamp', 'slotted lamp', 'lamp bar', 'round bug eye', 'fried egg',
          'thin horizontal headlamps', 'thin horizontal headlights', 'horizontal slit headlamps',
          'horizontal slit headlights', 'horizontal headlamps with black', 'horizontal headlights with black',
          'low horizontal headlamps', 'low horizontal headlights'
        ]
      },
      front_intake_grille: {
        name: 'single_wide_mouth_with_flexible_mustache_winglets',
        positiveKeywords: [
          'single wide mouth', 'front mustache', 'deformable winglets', 'flexible aero elastomeric',
          'central horse badge grille', 'mustache winglets',
          'trapezoidal grille with a horizontal bar', 'horizontal bar and a pair of air intakes', 'front bumper with horizontal bar', 'horizontal bar across grille'
        ],
        incompatibleKeywords: [
          'horizontal strakes', 'horizontal slats across front bumper', 'twin kidney', 'panamericana',
          'slatted front bumper', 'body-color perforated', 'perforated front grille', 'monolithic grille',
          'large horizontal grille', 'horizontal grille with black', 'wide horizontal grille', 'horizontal front grille'
        ]
      },
      hood_geometry: {
        name: 'smooth_sloping_front_lid_without_s_duct',
        positiveKeywords: [
          'smooth front lid', 'clean sloping front bonnet', 'smooth hood without vents'
        ],
        incompatibleKeywords: ['s-duct', 'hood air extractor', 'deep hood channel', 'hood nostril', 'dual nostrils', 'hood vents', 'sculpted air vents on hood', 'deep air vents']
      },
      side_intake_type: {
        name: 'clean_haunches_no_side_scoop',
        positiveKeywords: ['smooth door', 'clean rear fender', 'clean flank', 'no side intake scoop', 'smooth waist', 'unbroken haunches'],
        incompatibleKeywords: ['sculpted waist channel', 'butterfly door intake box', 'large side scoop', 'haunch intake']
      },
      roofline_greenhouse: {
        name: 'dual_flying_buttresses_retractable_hardtop',
        // STRUCTURED GEOMETRY ONLY: an open-top architecture claim must rest on observable
        // roof mechanics. Bare tokens like "buttresses" or "spider" are satisfied by shared
        // family wording on CLOSED cars (296/F8/SF90 all have flying buttresses; "spider" is
        // a trim name), and let a closed-car candidate win an open-top trait it cannot have.
        positiveKeywords: ['hardtop', 'retractable roof', 'convertible roof', 'folding roof', 'soft top', 'soft-top', 'spider tonneau', 'spider engine cover', 'open-top', 'open top', 'open cockpit', 'drop-top', 'targa roofline'],
        incompatibleKeywords: ['sloping full glass rear hatch', 'coupe rear glass cover', 'wraparound visor canopy', 'fixed roof', 'fixed coupe roof']
      },
      rear_architecture_and_exhaust: {
        name: 'triple_central_exhaust_pipes_single_round_taillights',
        positiveKeywords: ['triple central exhaust', 'triple exhaust', 'three central exhaust', '3 central exhaust', 'three exhaust tips', 'single round taillights', 'round circular taillights'],
        incompatibleKeywords: ['full width horizontal rear strakes', 'horizontal rear strakes', 'rectangular exhaust', 'twin dual outer exhaust', 'squircle taillights', 'single central exhaust', 'single centre exhaust', 'one central tailpipe', 'center of the rear diffuser', 'centre of the rear diffuser', 'exit low in the centre', 'exit low in the center', 'two exhaust pipes exit low']
      },
      rear_fascia_and_strakes: {
        name: 'single_round_taillights',
        positiveKeywords: ['single round taillights', 'round taillights', 'circular taillights'],
        incompatibleKeywords: ['horizontal and rectangular', 'rectangular rear lamps', 'horizontal rear lamps', 'horizontal led strip across the rear', 'full-width horizontal rear strakes']
      },
      proportions: {
        name: 'mid_engine_spider',
        positiveKeywords: ['mid-engine spider', 'cab-forward convertible', 'open-top supercar', 'low slung spider'],
        incompatibleKeywords: ['front-engine gt', 'suv', 'sedan']
      }
    }
  },

  // ── FERRARI 488 PISTA ──
  {
    vehicleId: 'ferrari-488-pista',
    make: 'Ferrari',
    model: '488 Pista',
    generation: 'F142M',
    proportionsDescription: 'Mid-engine track-focused V8 supercar with front hood S-Duct channel, dual side intake splitters, and raised dual circular exhausts',
    confusableWith: ['ferrari-458-italia', 'ferrari-458-spider', 'ferrari-sf90-stradale', 'ferrari-daytona-sp3', 'ferrari-amalfi', 'ferrari-296-gtb', 'ferrari-roma', 'ferrari-812-superfast', 'ferrari-laferrari'],
    traits: {
      headlight_shape: {
        name: 'swept_back_projector_led',
        positiveKeywords: ['swept-back headlights', 'f142m headlights', 'elongated led headlight', 'projector led'],
        // 488 GTB shares swept/elongated/projector lamps; only the F142M code is Pista-specific.
        familySharedKeywords: ['swept-back headlights', 'elongated led headlight', 'projector led'],
        incompatibleKeywords: [
          'horizontal eyelid covers', 'retractable covers', 'c-clamp', 'c-shaped', 'horizontal strakes',
          'thin horizontal headlamps', 'thin horizontal headlights', 'horizontal slit headlamps',
          'horizontal slit headlights', 'low horizontal headlamps'
        ]
      },
      front_intake_grille: {
        name: 'f1_derived_s_duct_hood_channel',
        positiveKeywords: ['s-duct', 'front hood vent', 'bonnet scoop', 'hood air channel', 'front aerodynamic duct', 'carbon front intake'],
        // The S-duct hood channel is on every 488; only exposed-carbon intake wording is Pista-specific.
        familySharedKeywords: ['s-duct', 'front hood vent', 'bonnet scoop', 'hood air channel', 'front aerodynamic duct'],
        incompatibleKeywords: [
          'horizontal strakes', 'slatted front bumper', 'smooth unvented hood', 'kidney grille',
          'body-color perforated', 'monolithic grille', 'body-colour perforated',
          'large horizontal grille', 'horizontal grille with black', 'wide horizontal grille',
          'horizontal front grille', 'horizontal front intake'
        ]
      },
      side_intake_type: {
        name: 'dual_stage_side_intake_with_splitter_flap',
        positiveKeywords: ['side intake scoop', 'large side air scoop', 'split side intake', 'intercooler duct', 'side intake flap'],
        incompatibleKeywords: ['clean flank without scoop', 'smooth door', 'triple fender gills only']
      },
      roofline_greenhouse: {
        name: 'compact_berlinetta_cockpit_racing_livery',
        positiveKeywords: ['center racing stripe', 'sloping rear glass', 'glass engine cover', 'dolphin tail spoiler'],
        incompatibleKeywords: ['wraparound visor canopy', 'targa visor']
      },
      rear_architecture_and_exhaust: {
        name: 'dual_high_mounted_circular_exhaust_integrated_spoiler',
        positiveKeywords: ['dual circular exhaust', 'twin round exhaust', 'high exit exhaust', 'blown rear spoiler', 'rear diffuser with active flaps'],
        incompatibleKeywords: ['horizontal rear strakes', 'triple central exhaust', 'single center exhaust']
      },
      proportions: {
        name: 'mid_engine_track_special',
        positiveKeywords: ['mid-engine', 'cab-forward', 'track focused', 'low slung supercar'],
        incompatibleKeywords: ['front-engine gt', 'suv', 'sedan']
      }
    }
  },

  // ── FERRARI SF90 STRADALE ──
  {
    vehicleId: 'ferrari-sf90-stradale',
    make: 'Ferrari',
    model: 'SF90 Stradale',
    generation: 'F173',
    proportionsDescription: 'Mid-engine flagship PHEV supercar with slender C-shaped matrix headlights and shut-off Gurney flap',
    confusableWith: ['ferrari-sf90-spider', 'ferrari-daytona-sp3', 'ferrari-amalfi', 'ferrari-488-pista', 'ferrari-458-italia', 'ferrari-458-spider', 'ferrari-296-gtb', 'ferrari-roma', 'ferrari-812-superfast', 'ferrari-laferrari'],
    traits: {
      // STRUCTURED GEOMETRY ONLY: the SF90 discriminator is the CLOSED C / annular lamp with an
      // open slot — an actual shape signature, not generic "matrix LED" marketing wording.
      headlight_shape: {
        name: 'closed_c_annular_lamp_with_open_slot',
        positiveKeywords: [
          'c-shaped', 'c shaped', 'c-clamp', 'annular lamp', 'ring shaped lamp', 'open slot in the lamp', 'slotted lamp',
          'closed c daytime running light', 'c shaped daytime running light',
          'c-shaped headlight and brake intake', 'c-shaped headlight/brake-intake integration', 'c-shaped brake intake', 'c-shaped headlight integration',
          'slender c-shaped matrix headlights', 'c-shaped daytime running lights', 'slotted matrix headlights',
          'thin horizontal led strips with a black surround', 'thin horizontal led strips',
          'thin, horizontal led strips with a black surround', 'thin, horizontal led strips', 'horizontal led strips with a black surround'
        ],
        incompatibleKeywords: [
          'horizontal eyelid covers', 'retractable slat cover', 'round bug eye', 'fried egg', 'teardrop', 'teardrop headlight',
          'elongated vertical', 'vertical lens', 'tall narrow lamp', 'horizontal eyelid', 'horizontal strakes', 'horizontal slats across front bumper'
        ]
      },
      front_intake_grille: {
        name: 'open_nose_wing_diffuser',
        positiveKeywords: [
          'open nose wing', 'front diffuser channel', 'low slung slotted intake', 'lower bumper splitter', 'shut-off gurney', 'gurney',
          'trapezoidal grille with a black surround', 'trapezoidal grille with a horizontal bar', 'large, trapezoidal grille'
        ],
        incompatibleKeywords: ['horizontal strakes front', 'slatted front bumper', 'oval grille', 'full-width horizontal strakes', 'horizontal strakes', 'horizontal slat', 'horizontal slats', 'slatted grille', 'horizontal blade splitter', 'blade splitter', 'deep, dark carbon blade']
      },
      hood_geometry: {
        name: 's_duct_hood_extractor_channel',
        positiveKeywords: ['s-duct', 'hood air extractor', 'central hood duct', 'hood extractor channel', 'deep bonnet channel'],
        incompatibleKeywords: ['deep hood nostrils with strakes', 'large central scoop', 'shaker hood']
      },
      side_intake_type: {
        name: 'high_mounted_rear_haunch_intakes',
        positiveKeywords: ['haunch intake', 'rear shoulder intake', 'sculpted side waist'],
        incompatibleKeywords: ['floating tendon', 'triple fender gills']
      },
      roofline_greenhouse: {
        name: 'conventional_coupe_greenhouse',
        positiveKeywords: ['sloping coupe roof', 'conventional a-pillars', 'bubble cabin', 'compact glass engine deck'],
        incompatibleKeywords: ['wraparound visor canopy', 'targa visor', 'hidden a-pillar', 'wraparound cabin and windshield', 'wraparound cabin', 'wraparound windshield', 'retractable hardtop', 'open-top', 'open top', 'spider', 'convertible roof', 'drop-top', 'spider tonneau']
      },
      rear_architecture_and_exhaust: {
        name: 'dual_high_mounted_central_exhaust_squircle',
        positiveKeywords: ['dual high-mounted central exhaust', 'squircle taillights', 'horizontal squircle', 'shut-off gurney flap'],
        incompatibleKeywords: ['horizontal rear strakes', 'slatted rear', 'full width louvers', 'single central', 'single exhaust', 'single center', 'center of the rear diffuser', 'centre of the rear diffuser', 'exit low in the centre', 'exit low in the center', 'exiting low in the centre', 'exiting low in the center', 'exhaust pipes exit low', 'low in the rear diffuser', 'low in the centre of the rear diffuser', 'low in the center of the rear diffuser']
      },
      proportions: {
        name: 'mid_engine_flagship_supercar',
        positiveKeywords: ['cab-forward', 'mid-engine', 'wide rear haunches'],
        incompatibleKeywords: ['front-engine gt', 'suv', 'sedan', 'prototype-inspired sculptural bodywork', 'double-crested front-fender forms', 'double-crested front fenders']
      }
    }
  },

  // ── FERRARI SF90 SPIDER ──
  {
    vehicleId: 'ferrari-sf90-spider',
    make: 'Ferrari',
    model: 'SF90 Spider',
    generation: 'F173',
    proportionsDescription: 'Mid-engine flagship PHEV convertible with slender C-shaped matrix headlights, retractable aluminum hardtop, and dual high-mounted central exhaust',
    confusableWith: ['ferrari-sf90-stradale', 'ferrari-daytona-sp3', 'ferrari-458-spider'],
    traits: {
      headlight_shape: {
        name: 'closed_c_annular_lamp_with_open_slot',
        positiveKeywords: [
          'c-shaped', 'c shaped', 'c-clamp', 'annular lamp', 'ring shaped lamp', 'open slot in the lamp', 'slotted lamp',
          'closed c daytime running light', 'c shaped daytime running light',
          'c-shaped headlight and brake intake', 'c-shaped headlight/brake-intake integration', 'c-shaped brake intake', 'c-shaped headlight integration',
          'slender c-shaped matrix headlights', 'c-shaped daytime running lights', 'slotted matrix headlights',
          'thin horizontal led strips with a black surround', 'thin horizontal led strips',
          'thin, horizontal led strips with a black surround', 'thin, horizontal led strips', 'horizontal led strips with a black surround'
        ],
        incompatibleKeywords: [
          'horizontal eyelid covers', 'retractable slat cover', 'round bug eye', 'fried egg', 'teardrop', 'teardrop headlight',
          'elongated vertical', 'vertical lens', 'tall narrow lamp', 'horizontal eyelid', 'horizontal strakes', 'horizontal slats across front bumper'
        ]
      },
      front_intake_grille: {
        name: 'open_nose_wing_diffuser',
        positiveKeywords: [
          'open nose wing', 'front diffuser channel', 'low slung slotted intake', 'lower bumper splitter', 'shut-off gurney', 'gurney',
          'trapezoidal grille with a black surround', 'trapezoidal grille with a horizontal bar', 'large, trapezoidal grille'
        ],
        incompatibleKeywords: ['horizontal strakes front', 'slatted front bumper', 'oval grille', 'full-width horizontal strakes', 'horizontal strakes', 'horizontal slat', 'horizontal slats', 'slatted grille', 'horizontal blade splitter', 'blade splitter', 'deep, dark carbon blade']
      },
      hood_geometry: {
        name: 's_duct_hood_extractor_channel',
        positiveKeywords: ['s-duct', 'hood air extractor', 'central hood duct', 'hood extractor channel', 'deep bonnet channel'],
        incompatibleKeywords: ['deep hood nostrils with strakes', 'large central scoop', 'shaker hood']
      },
      side_intake_type: {
        name: 'high_mounted_rear_haunch_intakes',
        positiveKeywords: ['haunch intake', 'rear shoulder intake', 'sculpted side waist'],
        incompatibleKeywords: ['floating tendon', 'triple fender gills']
      },
      roofline_greenhouse: {
        name: 'retractable_hardtop_spider_buttresses',
        positiveKeywords: ['retractable hardtop', 'folding roof', 'open-top', 'open top', 'spider', 'convertible roof', 'drop-top', 'spider tonneau', 'rear buttresses behind roll hoops', 'buttresses behind seats'],
        incompatibleKeywords: ['fixed coupe roof', 'sloping full glass rear hatch', 'closed coupe greenhouse', 'wraparound visor canopy', 'wraparound cabin and windshield', 'wraparound cabin', 'wraparound windshield']
      },
      rear_architecture_and_exhaust: {
        name: 'dual_high_mounted_central_exhaust_squircle',
        positiveKeywords: ['dual high-mounted central exhaust', 'squircle taillights', 'horizontal squircle', 'shut-off gurney flap'],
        incompatibleKeywords: ['horizontal rear strakes', 'slatted rear', 'full width louvers', 'single central', 'single exhaust', 'single center', 'center of the rear diffuser', 'centre of the rear diffuser', 'exit low in the centre', 'exit low in the center', 'exiting low in the centre', 'exiting low in the center', 'exhaust pipes exit low', 'low in the rear diffuser', 'low in the centre of the rear diffuser', 'low in the center of the rear diffuser']
      },
      proportions: {
        name: 'mid_engine_flagship_spider',
        positiveKeywords: ['cab-forward', 'mid-engine', 'wide rear haunches', 'mid-engine spider', 'cab-forward convertible', 'open-top supercar'],
        incompatibleKeywords: ['front-engine gt', 'suv', 'sedan', 'prototype-inspired sculptural bodywork', 'double-crested front-fender forms', 'double-crested front fenders']
      }
    }
  },

  // ── FERRARI 296 GTB ──
  // Discriminators are chosen only where they separate this car from the other fingerprinted
  // Ferrari models (Amalfi, Daytona SP3, SF90 Stradale, 458 Italia, 458 Spider, 488 Pista):
  // a mid-engine TWO-seat berlinetta (not a front-mid-engined 2+2 GT), lamps recessed into
  // front-wing scoops, a flying-buttress rear deck over a shallow rear screen, and a SINGLE
  // central exhaust exiting at the centre of the diffuser.
  {
    vehicleId: 'ferrari-296-gtb',
    make: 'Ferrari',
    model: '296 GTB',
    generation: 'F171',
    proportionsDescription: 'Mid-engine two-seat berlinetta with a short low nose, recessed lamp scoops, flying-buttress rear deck and a single central exhaust',
    confusableWith: ['ferrari-296-gts', 'ferrari-sf90-stradale', 'ferrari-458-italia', 'ferrari-458-spider', 'ferrari-amalfi', 'ferrari-daytona-sp3', 'ferrari-488-pista', 'ferrari-roma', 'ferrari-812-superfast', 'ferrari-laferrari'],
    traits: {
      proportions: {
        name: 'mid_engine_two_seat_berlinetta',
        positiveKeywords: ['mid-engine two-seater', 'mid-engine berlinetta', 'short front overhang', 'cabin set forward', 'very short nose', 'compact two-seat cabin', 'berlinetta'],
        incompatibleKeywords: ['front-engine grand tourer', 'front-mid engine 2+2', 'long dash to axle', 'four-door', 'suv']
      },
      headlight_shape: {
        name: 'lamp_recessed_into_front_wing_scoop',
        positiveKeywords: ['recessed lamp', 'headlamp recessed', 'lamp recessed into', 'recessed into the wing', 'recessed into a scoop', 'lamp set into a scoop', 'lamp sunk into the wing', 'lamp housing undercut', 'lamp inside a bodywork recess', 'teardrop', 'teardrop headlight', 'teardrop headlights', 'integrated brake cooling', 'cooling duct', 'brake cooling duct'],
        incompatibleKeywords: ['c-shaped', 'c shaped', 'c-clamp', 'annular lamp', 'ring shaped lamp', 'elongated vertical', 'vertical lens', 'lamp bar', 'eyelid', 'partial cover', 'round bug eye', 'fried egg']
      },
      front_intake_grille: {
        name: 'low_wide_mesh_grille_with_exposed_radiators',
        positiveKeywords: ['low wide mesh grille', 'exposed radiators', 'two large radiator openings', 'wide lower mesh without slats', 'low short nose with a wide mesh mouth', 'single opening mouth', 'mouth intake', 'wide mouth grille', 'wide mesh grille'],
        incompatibleKeywords: ['horizontal strakes', 'horizontal slats', 'body-color perforated', 'upright oval grille', 'kidney grille']
      },
      hood_geometry: {
        name: 'short_hood_forward_of_the_cabin',
        positiveKeywords: ['short bonnet ahead of the cabin', 'brief front lid', 'short hood over a small front compartment'],
        incompatibleKeywords: ['long sweeping hood', 'long bonnet with the cabin set back', 's-duct hood channel']
      },
      roofline_greenhouse: {
        name: 'flying_buttress_deck_over_shallow_rear_screen',
        positiveKeywords: ['flying buttress rear deck', 'buttress sloping into the tail', 'shallow rear screen', 'narrow rear window above a buttress', 'rear deck buttress over the engine bay', 'flying buttress', 'flying buttresses', 'buttresses', 'shallow rear window'],
        incompatibleKeywords: ['wraparound visor canopy', 'fixed coupe roof with a full glass hatch', 'retractable hardtop', 'fabric soft top', 'long hood short deck gt', 'open-top', 'open top', 'spider', 'convertible roof', 'drop-top']
      },
      rear_architecture_and_exhaust: {
        name: 'single_central_exhaust_in_the_diffuser',
        positiveKeywords: ['single central exhaust', 'single centre exhaust', 'one central tailpipe', 'exhaust exiting the centre of the diffuser', 'centre exit exhaust', 'central exhaust', 'center exhaust', 'single central exhaust tip', 'single exhaust tip', 'central exhaust pipe', 'center exhaust pipe',
          // Semantic variants observed in real VLM rear descriptions (plural/round/in-diffuser
          // wording of the same low central exit architecture):
          'two central exhaust', 'two central pipes', 'two round central exhaust', 'pair of central exhaust', 'twin central round exhaust', 'central round exhaust', 'central exhaust pipes in the diffuser', 'exhaust in the center of the diffuser', 'exhaust in the centre of the diffuser', 'pipes in the center of the diffuser', 'exits in the center of the diffuser', 'exhaust pipes in the center of the diffuser', 'central tailpipes in the diffuser', 'exhausts in the center of the diffuser',
          'center of the rear diffuser', 'centre of the rear diffuser', 'exit low in the centre', 'exit low in the center', 'exiting low in the centre', 'exiting low in the center', 'exhaust pipes exit low', 'two exhaust pipes exit low', 'two exhaust pipes exit in the centre', 'two exhaust pipes exit in the center', 'diffuser with a central exhaust', 'diffuser with a centre exhaust', 'central exhaust outlet in the rear diffuser', 'central exhaust in the diffuser'],
        incompatibleKeywords: ['dual high-mounted central exhaust', 'quad round exhaust', 'triple central exhaust', 'twin central rectangular exhaust', 'top-exit exhaust']
      },
      rear_fascia_and_strakes: {
        name: 'horizontal_rectangular_rear_lamps_integrated_in_fascia',
        positiveKeywords: [
          'horizontal and rectangular', 'rectangular rear lamps', 'horizontal rear lamps',
          'horizontal led strip across the rear', 'rear lamps are horizontal and rectangular',
          'rear lamps are horizontal', 'horizontal slit taillights', 'horizontal slit rear lamps',
          'horizontal taillights', 'horizontal tail lamps', 'horizontal rear lights',
          'slim horizontal rear lamps', 'lightbar across the rear'
        ],
        incompatibleKeywords: [
          'round taillights', 'circular taillights', 'single round taillights', 'quad round taillights',
          'full-width horizontal rear strakes', 'horizontal slats across entire rear'
        ]
      },
      aero_architecture: {
        name: 'active_rear_spoiler_above_a_centre_exit',
        positiveKeywords: ['active rear spoiler above the centre exit', 'integrated deployable spoiler', 'body-colour rear spoiler', 'active rear spoiler', 'deployable rear spoiler'],
        incompatibleKeywords: ['towering swan-neck wing', 'full-width horizontal rear strakes', 'integrated lip spoiler above strakes']
      }
    }
  },

  // ── FERRARI 296 GTS ──
  {
    vehicleId: 'ferrari-296-gts',
    make: 'Ferrari',
    model: '296 GTS',
    generation: 'F171',
    proportionsDescription: 'Mid-engine two-seat spider with retractable hardtop, recessed lamp scoops, flying buttresses with aero bridge, and single central exhaust',
    confusableWith: ['ferrari-296-gtb', 'ferrari-amalfi', 'ferrari-458-spider'],
    traits: {
      proportions: {
        name: 'mid_engine_two_seat_spider',
        positiveKeywords: ['mid-engine two-seater', 'mid-engine spider', 'short front overhang', 'cabin set forward', 'very short nose', 'compact two-seat spider', 'open-top berlinetta'],
        incompatibleKeywords: ['front-engine grand tourer', 'front-mid engine 2+2', 'long dash to axle', 'four-door', 'suv', 'berlinetta']
      },
      headlight_shape: {
        name: 'lamp_recessed_into_front_wing_scoop',
        positiveKeywords: ['recessed lamp', 'headlamp recessed', 'lamp recessed into', 'recessed into the wing', 'recessed into a scoop', 'lamp set into a scoop', 'lamp sunk into the wing', 'lamp housing undercut', 'lamp inside a bodywork recess', 'teardrop', 'teardrop headlight', 'teardrop headlights', 'integrated brake cooling', 'cooling duct', 'brake cooling duct'],
        incompatibleKeywords: ['c-shaped', 'c shaped', 'c-clamp', 'annular lamp', 'ring shaped lamp', 'elongated vertical', 'vertical lens', 'lamp bar', 'eyelid', 'partial cover', 'round bug eye', 'fried egg']
      },
      front_intake_grille: {
        name: 'low_wide_mesh_grille_with_exposed_radiators',
        positiveKeywords: ['low wide mesh grille', 'exposed radiators', 'two large radiator openings', 'wide lower mesh without slats', 'low short nose with a wide mesh mouth', 'single opening mouth', 'mouth intake', 'wide mouth grille', 'wide mesh grille'],
        incompatibleKeywords: ['horizontal strakes', 'horizontal slats', 'body-color perforated', 'upright oval grille', 'kidney grille']
      },
      hood_geometry: {
        name: 'short_hood_forward_of_the_cabin',
        positiveKeywords: ['short bonnet ahead of the cabin', 'brief front lid', 'short hood over a small front compartment'],
        incompatibleKeywords: ['long sweeping hood', 'long bonnet with the cabin set back', 's-duct hood channel']
      },
      roofline_greenhouse: {
        name: 'retractable_hardtop_spider_with_aero_bridge',
        positiveKeywords: ['retractable hardtop', 'folding hardtop', 'open-top', 'open top', 'spider', 'convertible roof', 'aero bridge', 'tonneau cover', 'buttresses with aero bridge'],
        incompatibleKeywords: ['fixed coupe roof', 'closed coupe greenhouse', 'sloping full glass rear hatch', 'berlinetta', 'coupe']
      },
      rear_architecture_and_exhaust: {
        name: 'single_central_exhaust_in_the_diffuser',
        positiveKeywords: ['single central exhaust', 'single centre exhaust', 'one central tailpipe', 'exhaust exiting the centre of the diffuser', 'centre exit exhaust', 'central exhaust', 'center exhaust', 'single central exhaust tip', 'single exhaust tip', 'central exhaust pipe', 'center exhaust pipe', 'center of the rear diffuser', 'centre of the rear diffuser', 'exit low in the centre', 'exit low in the center', 'exiting low in the centre', 'exiting low in the center', 'exhaust pipes exit low', 'diffuser with a central exhaust'],
        incompatibleKeywords: ['dual outer exhausts', 'quad rectangular exhaust', 'quad circular titanium', 'high-mounted central dual exhaust', 'dual high-mounted', 'central dual exhaust']
      },
      rear_fascia_and_strakes: {
        name: 'horizontal_rectangular_rear_lamps_integrated_in_fascia',
        positiveKeywords: ['horizontal rectangular rear lamps', 'thin horizontal rear lamps', 'recessed horizontal taillights', 'horizontal rear lights'],
        incompatibleKeywords: ['round circular taillights', 'single round taillights', 'squircle taillights']
      }
    }
  },

  // ── FERRARI ROMA ──
  {
    vehicleId: 'ferrari-roma',
    make: 'Ferrari',
    model: 'Roma',
    generation: 'F169',
    proportionsDescription: 'Front-mid engine 2+2 grand tourer with shark-nose styling, monolithic body-color perforated front grille, horizontal DRL lightbar, and quad circular taillights',
    confusableWith: ['ferrari-amalfi', 'ferrari-daytona-sp3', 'ferrari-sf90-stradale', 'ferrari-296-gtb', 'ferrari-458-italia', 'ferrari-458-spider', 'ferrari-488-pista', 'ferrari-812-superfast', 'ferrari-laferrari'],
    traits: {
      proportions: {
        name: 'front_mid_engine_2_plus_2_grand_tourer',
        positiveKeywords: ['front-engine gt', 'front-mid engine', 'long hood short rear deck', '2+2 coupe', 'grand tourer proportions', 'shark nose', 'shark-nose'],
        incompatibleKeywords: ['mid-engine', 'cab-forward', 'rear-engine', 'suv']
      },
      headlight_shape: {
        name: 'horizontal_drl_strip_bisecting_headlamp',
        positiveKeywords: ['horizontal drl', 'horizontal light strip bisecting', 'horizontal led strip through headlight', 'bisecting led strip', 'horizontal slit drl', 'bisecting drl', 'horizontal slit lightbar bisecting'],
        incompatibleKeywords: ['vertical lens', 'swept-back headlight', 'c-shaped', 'c shaped', 'c-clamp', 'retractable covers', 'lamp bar along the nose', 'drl blade', 'thin horizontal lamp bar']
      },
      front_intake_grille: {
        name: 'monolithic_body_color_perforated_grille',
        positiveKeywords: ['body-color perforated', 'body-colour perforated', 'perforated front grille', 'monolithic grille', 'body-color mesh grille', 'perforated body color'],
        incompatibleKeywords: ['horizontal slats', 'horizontal strakes front', 'slatted front bumper', 'open nose wing', 's-duct']
      },
      rear_architecture_and_exhaust: {
        name: 'horizontal_gem_strip_taillights_quad_round_exhaust',
        positiveKeywords: ['horizontal strip taillights', 'linear taillights embedded', 'gem taillights', 'quad round exhaust', 'quad circular exhaust', 'four round exhaust tips'],
        incompatibleKeywords: ['horizontal rear strakes', 'single central exhaust', 'triple central exhaust', 'single round taillights', 'squircle taillights']
      },
      roofline_greenhouse: {
        name: 'sweeping_fastback_coupe_greenhouse',
        positiveKeywords: ['sweeping fastback', 'flowing rear window', 'integrated active mobile rear spoiler', 'mobile spoiler below rear screen'],
        incompatibleKeywords: ['flying buttress', 'targa visor', 'wraparound visor canopy', 'open-top', 'retractable hardtop']
      }
    }
  },

  // ── FERRARI 812 SUPERFAST ──
  {
    vehicleId: 'ferrari-812-superfast',
    make: 'Ferrari',
    model: '812 Superfast',
    generation: 'F152M',
    proportionsDescription: 'Front-mid engine V12 grand tourer berlinetta with long hood, hood air carving bypass ducts next to headlights, dual round taillights per side, and quad exhaust',
    confusableWith: ['ferrari-roma', 'ferrari-amalfi', 'ferrari-daytona-sp3', 'ferrari-sf90-stradale', 'ferrari-296-gtb', 'ferrari-458-italia', 'ferrari-458-spider', 'ferrari-488-pista', 'ferrari-laferrari'],
    traits: {
      proportions: {
        name: 'front_mid_engine_v12_fastback_berlinetta',
        positiveKeywords: ['front-engine v12', 'front-mid engine', 'long sculpted hood', 'high tail fastback', 'muscular front-engine berlinetta'],
        incompatibleKeywords: ['cab-forward', 'mid-engine two-seater', 'rear-engine', 'suv']
      },
      headlight_shape: {
        name: 'full_led_headlights_with_hood_intake_air_carving',
        positiveKeywords: ['headlight with hood air intake', 'hood air bypass duct next to headlight', 'carved hood vent beside headlight', 'vertical hood intake next to headlamp'],
        incompatibleKeywords: ['horizontal eyelid covers', 'retractable covers', 'c-clamp', 'c-shaped', 'c shaped']
      },
      front_intake_grille: {
        name: 'wide_open_black_mouth_active_flaps',
        positiveKeywords: ['wide black mesh mouth', 'front intake with active flaps', 'open wide lower grille'],
        incompatibleKeywords: ['body-color perforated', 'horizontal strakes front', 'slatted front bumper']
      },
      rear_architecture_and_exhaust: {
        name: 'quad_round_taillights_and_quad_exhaust_pipes',
        positiveKeywords: ['four round taillights', 'dual round taillights each side', 'quad circular taillights', 'quad round exhaust', 'four exhaust tips'],
        incompatibleKeywords: ['horizontal rear strakes', 'single central exhaust', 'squircle taillights', 'horizontal strip taillights', 'triple central exhaust']
      },
      fender_architecture: {
        name: 'sculpted_door_flank_air_extractor',
        positiveKeywords: ['aerodynamic front fender air extractor', 'deep door scalloping', 'flank air channel flowing from front wheel'],
        incompatibleKeywords: ['floating tendon', 'triple fender gills']
      }
    }
  },

  // ── FERRARI LAFERRARI ──
  {
    vehicleId: 'ferrari-laferrari',
    make: 'Ferrari',
    model: 'LaFerrari',
    generation: 'F150',
    proportionsDescription: 'Pinnacle flagship hybrid hypercar with F1 sharp arrow nose nosecone, downward-sloping hood S-duct, butterfly doors, and low canopy',
    confusableWith: ['ferrari-daytona-sp3', 'ferrari-sf90-stradale', 'ferrari-296-gtb', 'ferrari-amalfi', 'ferrari-458-italia', 'ferrari-458-spider', 'ferrari-488-pista', 'ferrari-roma', 'ferrari-812-superfast', 'ferrari-f40'],
    traits: {
      proportions: {
        name: 'f1_inspired_hypercar_proportions',
        positiveKeywords: ['f1 nose', 'f1 nosecone', 'arrowhead nose', 'f1 front wing nose', 'extremely low hypercar', 'bubble canopy'],
        incompatibleKeywords: ['front-engine gt', 'front-mid engine', 'suv', 'sedan']
      },
      headlight_shape: {
        name: 'elongated_l_shaped_swept_back_led',
        positiveKeywords: ['l-shaped headlight', 'swept-back f150 headlamp', 'elongated narrow swept-back led'],
        incompatibleKeywords: ['c-shaped', 'c-clamp', 'horizontal eyelid covers', 'retractable covers', 'round bug eye']
      },
      front_intake_grille: {
        name: 'central_f1_vertical_support_pillar_flanked_by_giant_mouths',
        positiveKeywords: ['central vertical pylon in front grille', 'f1 center wing pylon', 'f1 nosecone vertical strut', 'split front grille with central pylon'],
        incompatibleKeywords: ['horizontal slats', 'horizontal strakes front', 'slatted front bumper', 'body-color perforated']
      },
      roofline_greenhouse: {
        name: 'black_roof_narrow_cockpit_visor_canopy',
        positiveKeywords: ['black roof canopy', 'narrow cockpit bubble', 'f1 cockpit canopy', 'wraparound windshield with single wiper'],
        incompatibleKeywords: ['convertible soft top', 'front-engine coupe']
      },
      rear_architecture_and_exhaust: {
        name: 'single_round_taillights_quad_exhaust_flanking_giant_active_diffuser',
        positiveKeywords: ['single round taillights each side', 'quad exhaust tips flanking diffuser', 'prominent rear active diffuser flaps'],
        incompatibleKeywords: ['horizontal rear strakes', 'single central exhaust', 'squircle taillights']
      }
    }
  },

  // ── PORSCHE 911 GT3 RS ──
  {
    vehicleId: 'porsche-911-gt3-rs',
    make: 'Porsche',
    model: '911 GT3 RS',
    generation: '992',
    proportionsDescription: 'Extreme motorsport-derived track car with prominent swan-neck active DRS wing, dual front hood extractor nostrils, and front fender pressure louvers',
    confusableWith: ['porsche-911-gt3-992', 'porsche-911-carrera-992', 'porsche-911-turbo', 'porsche-911-carrera-997', 'porsche-911-carrera-996', 'porsche-718-boxster', 'porsche-cayman-gt4-rs'],
    traits: {
      headlight_shape: {
        name: 'round_oval_projector_headlights_4point_drl',
        positiveKeywords: ['round headlight', 'oval headlight', '4-point', 'four-point led', 'projector led'],
        incompatibleKeywords: ['fried egg', 'fried-egg', 'vertical slit', 'horizontal strakes']
      },
      hood_geometry: {
        name: 'dual_carbon_fiber_hood_air_extractor_nostrils',
        requiresMandatoryAeroPresence: true,
        positiveKeywords: ['hood nostril', 'hood extractor', 'carbon hood vents', 'dual nostrils', 'radiator extractor', 'hood vents', 'extractor ducts', 'cooling nostrils', 'nostrils'],
        incompatibleKeywords: ['smooth hood without vents', 'clean hood without nostrils', 'power bulge without nostrils', 'flat smooth luggage lid', 'smooth front hood', 'smooth contoured front', 'without hood vents']
      },
      fender_architecture: {
        name: 'front_fender_top_louvers_wheel_arch_cutouts',
        requiresMandatoryAeroPresence: true,
        positiveKeywords: ['fender louver', 'fender louvers', 'wheel arch vents', 'pressure louvers', 'fender cutouts', 'slatted fender', 'fender slats', 'louvers'],
        incompatibleKeywords: ['smooth front fenders without vents', 'unvented fenders', 'triple gills only']
      },
      wing_and_spoiler_architecture: {
        name: 'towering_swan_neck_top_mount_active_drs_wing',
        requiresMandatoryAeroPresence: true,
        positiveKeywords: ['swan neck', 'swan-neck', 'massive rear wing', 'tall rear wing', 'drs wing', 'active drs', 'top-mount wing', 'towering wing', 'gt3 rs wing', 'high-mounted wing'],
        incompatibleKeywords: ['integrated active spoiler', 'low ducktail only', 'clean decklid without wing', 'no fixed rear wing', 'retractable spoiler flush with body', 'distinctive rear spoiler']
      },
      front_intake_grille: {
        name: 'motorsport_wide_mouth_with_side_air_blades',
        positiveKeywords: ['air dam', 'side air blades', 'central radiator', 'wide lower front air dam', 'motorsport front bumper', 'front splitter'],
        incompatibleKeywords: ['panamericana', 'spindle grille', 'concave oval grille']
      },
      side_intake_type: {
        name: 'side_intake_and_front_wheel_arch_cutaways',
        positiveKeywords: ['front wheel cutaways', 'fender openings', 'side decals', 'gt3 rs side script', 'quarter panel air intake'],
        incompatibleKeywords: ['clean smooth body side without aero', 'triple gills']
      },
      rear_architecture_and_exhaust: {
        name: 'central_dual_titanium_exhaust_rear_diffuser',
        positiveKeywords: ['central dual exhaust', 'center exhaust', 'titanium exhaust', 'central twin pipes', 'underbody diffuser'],
        incompatibleKeywords: ['quad rectangular exhaust', 'quad outer exhaust', 'dual outer oval exhaust']
      },
      roofline_greenhouse: {
        name: 'coupe_flyline_with_aerodynamic_roof_fins',
        positiveKeywords: ['roof fins', 'carbon roof', 'coupe flyline'],
        incompatibleKeywords: ['roadster', 'soft top', 'speedster haunches', 'two-seat convertible', 'boxster roofline', 'convertible roof', 'canvas roof', 'convertible', 'two-door convertible', 'open-top', 'open top', 'soft-top', 'fabric roof']
      },
      proportions: {
        name: 'widebody_track_focused_911_supercar',
        positiveKeywords: ['sloping flyline', 'rear-engine', 'wide rear track', 'track-focused', 'aerodynamic guide fins', 'roof fins', 'center-lock'],
        incompatibleKeywords: ['front-engine gt', 'suv', 'sedan', 'mid-engine roadster', 'compact roadster', 'mid-engine']
      }
    }
  },

  // ── PORSCHE 911 GT3 (992) ──
  {
    vehicleId: 'porsche-911-gt3-992',
    make: 'Porsche',
    model: '911 GT3',
    generation: '992',
    proportionsDescription: 'High-revving motorsport 911 with iconic swan-neck rear wing, dual front hood extractor nostrils, smooth front fenders without RS louvers, and central twin sports exhaust',
    confusableWith: ['porsche-911-gt3-rs', 'porsche-911-carrera-992', 'porsche-911-turbo', 'porsche-911-carrera-997', 'porsche-cayman-gt4-rs'],
    traits: {
      headlight_shape: {
        name: 'round_oval_projector_headlights_4point_drl',
        positiveKeywords: ['round headlight', 'oval headlight', '4-point', 'four-point led', 'projector led'],
        incompatibleKeywords: ['fried egg', 'fried-egg', 'vertical slit', 'horizontal strakes']
      },
      hood_geometry: {
        name: 'dual_hood_air_extractor_nostrils',
        requiresMandatoryAeroPresence: true,
        positiveKeywords: ['hood nostril', 'hood extractor', 'carbon hood vents', 'dual nostrils', 'radiator extractor', 'hood vents', 'extractor ducts', 'cooling nostrils', 'nostrils'],
        incompatibleKeywords: ['smooth hood without vents', 'clean hood without nostrils', 'power bulge without nostrils', 'flat smooth luggage lid', 'smooth front hood', 'smooth contoured front', 'without hood vents']
      },
      fender_architecture: {
        name: 'clean_smooth_front_fenders_without_rs_louvers',
        positiveKeywords: ['smooth fender', 'clean fenders', 'unvented fender', 'smooth front fenders without vents'],
        incompatibleKeywords: ['fender louver', 'fender louvers', 'pressure louvers', 'fender slats', 'slatted fender']
      },
      wing_and_spoiler_architecture: {
        name: 'swan_neck_top_mounted_rear_wing',
        requiresMandatoryAeroPresence: true,
        positiveKeywords: ['swan neck', 'swan-neck', 'rear wing', 'top-mount wing', 'gt3 wing', 'fixed rear wing', 'hanging wing'],
        incompatibleKeywords: ['massive drs wing', 'integrated active spoiler', 'clean decklid without wing', 'no fixed rear wing', 'retractable spoiler flush with body']
      },
      front_intake_grille: {
        name: 'wide_mouth_front_apron_splitter',
        positiveKeywords: ['air dam', 'motorsport front bumper', 'front splitter', 'wide lower intake'],
        incompatibleKeywords: ['panamericana', 'spindle grille']
      },
      side_intake_type: {
        name: 'clean_flank_without_rs_cutaways',
        positiveKeywords: ['clean flank', 'smooth door', 'clean body side'],
        incompatibleKeywords: ['front wheel cutaways', 'fender openings', 'quarter panel air intake']
      },
      rear_architecture_and_exhaust: {
        name: 'central_dual_exhaust_diffuser',
        positiveKeywords: ['central dual exhaust', 'center exhaust', 'central twin pipes', 'underbody diffuser'],
        incompatibleKeywords: ['quad rectangular exhaust', 'quad outer exhaust', 'dual outer oval exhaust']
      },
      roofline_greenhouse: {
        name: 'coupe_flyline',
        positiveKeywords: ['coupe flyline', 'sloping roof'],
        incompatibleKeywords: ['roadster', 'soft top', 'speedster haunches', 'two-seat convertible', 'convertible roof', 'open-top']
      },
      proportions: {
        name: 'pure_naturally_aspirated_track_focused_911',
        positiveKeywords: ['sloping flyline', 'rear-engine', 'wide rear track', 'track-focused', 'center-lock'],
        incompatibleKeywords: ['front-engine gt', 'suv', 'sedan', 'mid-engine roadster']
      }
    }
  },

  // ── PORSCHE 911 CARRERA (992) ──
  {
    vehicleId: 'porsche-911-carrera-992',
    make: 'Porsche',
    model: '911 Carrera',
    generation: '992',
    proportionsDescription: 'Iconic rear-engine 2+2 sports coupe with clean unvented front hood, smooth rear haunches without intercooler scoops, horizontal slat lower bumper, and flush deployable rear spoiler',
    confusableWith: ['porsche-911-gt3-992', 'porsche-911-turbo', 'porsche-911-gt3-rs', 'porsche-911-carrera-997', 'porsche-911-carrera-996', 'porsche-718-boxster', 'porsche-cayman-gt4-rs'],
    traits: {
      headlight_shape: {
        name: 'compact_projector_four_point_led_cluster',
        positiveKeywords: [
          'four-point led', '4-point led', 'four point led', 'compact modern porsche headlight',
          'oval headlight', 'round 4-point led', 'round four-point led',
          'round headlamps with led daytime running lights', 'round headlights with led daytime running lights',
          'led daytime running lights', 'round headlamps with led'
        ],
        incompatibleKeywords: [
          'fried egg', 'fried-egg', 'classic bug eye with separate lower strip', 'vertical slit',
          'separate lower bumper indicator', 'separate horizontal led indicator', 'separate indicator strip',
          'separate indicator strips', 'thin horizontal led indicator strips in front bumper',
          'thin horizontal led indicator strips', 'separate lower bumper horizontal led', 'separate bumper indicator',
          'bi-xenon projector with separate lower indicators', 'separate horizontal indicator strips',
          'rectangular fog lights', 'rectangular fog lamps'
        ]
      },
      hood_geometry: {
        name: 'smooth_contoured_front_luggage_lid',
        isGeneric: true,
        positiveKeywords: ['smooth hood', 'clean front hood', 'smooth front hood', 'contoured hood without vents', 'unvented hood', 'smooth luggage compartment lid', 'smooth contoured front luggage lid', 'without hood vents', 'clean bonnet', 'no visible vents', 'without vents'],
        incompatibleKeywords: ['hood nostril', 'dual nostrils', 'radiator extractor', 'cooling nostrils', 'hood extractor ducts', 'nostrils']
      },
      fender_architecture: {
        name: 'smooth_front_fenders_without_louvers',
        isGeneric: true,
        positiveKeywords: ['smooth front fender', 'unvented front fender', 'smooth arches', 'fender without louvers', 'smooth front fenders without louvers'],
        incompatibleKeywords: ['fender louver', 'fender louvers', 'wheel arch vents', 'pressure louvers', 'slatted fender']
      },
      wing_and_spoiler_architecture: {
        name: 'flush_integrated_deployable_rear_spoiler',
        positiveKeywords: ['flush integrated deployable rear spoiler', 'flush spoiler', 'retractable rear spoiler', 'deployable flush rear spoiler', 'no fixed wing', 'flush rear spoiler', 'subtle active spoiler', 'clean decklid without fixed wing', 'no fixed rear wing'],
        incompatibleKeywords: ['swan neck wing', 'multi-stage extending turbo wing', 'large active rear wing', 'fixed wing', 'tall track wing', 'towering swan neck']
      },
      side_intake_type: {
        name: 'smooth_rear_fenders_without_intercooler_scoops',
        positiveKeywords: ['smooth rear haunch without scoop', 'smooth rear fender', 'clean flank without scoop', 'no side intake', 'unvented rear fenders', 'smooth rear fenders', 'clean rear quarters without scoops', 'smooth rear haunches'],
        incompatibleKeywords: ['rear fender leading edge intercooler scoops', 'intercooler scoops', 'wide rear haunch scoops', 'rear fender intercooler scoops', 'side air scoops', 'rear fender intake', 'intercooler scoop']
      },
      front_intake_grille: {
        name: 'wide_horizontal_slat_intakes_active_vanes',
        positiveKeywords: [
          'horizontal slats', 'horizontal grille with vertical slats', 'vertical slats', 'active cooling flaps',
          'large air intake below front bumper', 'wide lower air ducts', 'lateral bumper ducts',
          'active vanes', 'front air intakes with horizontal slats', 'wide horizontal slats across front lower intake',
          'continuous lower front intake'
        ],
        incompatibleKeywords: [
          'kidney grille', 'concave oval', 'hood nostrils',
          'tripartite lower intakes with separate bodywork', 'three separate bumper cutouts',
          'separate bumper indicator', 'two air intakes on either side of the front bumper',
          'two air intakes on either side'
        ]
      },
      rear_architecture_and_exhaust: {
        name: 'dual_twin_tailpipes_integrated_apron',
        positiveKeywords: ['twin oval exhaust', 'quad round exhaust tips', 'dual exhaust outlets in lower apron', 'twin exhaust pipes integrated into the rear bumper', 'carrera sports exhaust', 'dual round exhaust', 'slim full-width led light bar'],
        incompatibleKeywords: ['quad rectangular exhaust tips', 'quad rectangular exhaust', 'central dual exhaust']
      },
      roofline_greenhouse: {
        name: 'classic_fastback_coupe_flyline',
        positiveKeywords: [
          'iconic sloping flyline', 'classic porsche teardrop side window profile', 'coupe roofline',
          'fastback coupe flyline', 'sloping flyline coupe roofline', 'classic 911 flyline', 'sloping flyline',
          'sloping roofline', 'curved rear window', 'two-door coupe with sloping roofline', 'two-door coupe'
        ],
        incompatibleKeywords: ['roadster', 'soft top', 'speedster haunches', 'two-seat convertible', 'boxster roofline', 'convertible roof', 'canvas roof', 'convertible', 'two-door convertible', 'open-top', 'open top', 'soft-top', 'fabric roof']
      },
      proportions: {
        name: 'rear_engine_sports_car_proportions',
        positiveKeywords: [
          'rear-engine 2+2 coupe proportions', 'rear-engine sports car', 'rear engine', 'iconic 911 flyline',
          'sloping flyline', 'rear-engine flyline', 'rear-engine', 'two-door coupe', 'coupe with sloping roofline'
        ],
        incompatibleKeywords: ['front-engine gt', 'suv', 'sedan', 'mid-engine roadster', 'compact roadster', 'mid-engine']
      }
    }
  },

  // ── PORSCHE 911 (996) ──
  {
    vehicleId: 'porsche-911-carrera-996',
    make: 'Porsche',
    model: '911 Carrera',
    generation: '996',
    proportionsDescription: 'Rear-engine sports car with distinctive integrated fried-egg teardrop headlights',
    confusableWith: ['porsche-911-carrera-992', 'porsche-911-carrera-997', 'porsche-911-carrera-cabriolet-996', 'porsche-911-gt3-rs', 'porsche-911-turbo', 'porsche-718-boxster'],
    traits: {
      headlight_shape: {
        name: 'fried_egg_integrated_cluster',
        positiveKeywords: ['fried egg', 'fried-egg', 'integrated turn signal', 'irregular ovoid', 'teardrop cutout', 'integrated headlight turn'],
        incompatibleKeywords: ['traditional round', 'circular bug eye', 'separate indicator strip', 'vertical slit']
      },
      front_intake_grille: {
        name: 'simple_bumper_slits',
        positiveKeywords: ['lower apron intake', 'simple bumper slits', 'horizontal bumper intake'],
        incompatibleKeywords: ['large concave oval', 'horizontal strakes']
      },
      roofline_greenhouse: {
        name: 'classic_911_flyline',
        positiveKeywords: ['sloping flyline', 'teardrop flyline', 'classic 911 silhouette', 'rear-engine flyline', 'sloping roofline', 'curved rear window'],
        incompatibleKeywords: ['soft top', 'convertible roof', 'convertible', 'cabriolet', 'canvas roof', 'fabric convertible', 'wraparound visor canopy', 'mid-engine cab forward', 'long hood gt']
      },
      rear_architecture_and_exhaust: {
        name: 'narrow_horizontal_taillights_smooth_tail',
        positiveKeywords: ['narrow horizontal taillight', 'smooth rounded tail', 'dual exhaust'],
        incompatibleKeywords: ['full width strakes', 'quad outer gt tips', 'top-exit exhaust']
      },
      proportions: {
        name: 'rear_engine_sports_car',
        positiveKeywords: ['rear engine', 'sloping flyline', 'bulbous front fenders', 'two-door coupe'],
        incompatibleKeywords: ['mid-engine cab forward', 'front engine gt']
      }
    }
  },

  // ── PORSCHE 911 (997) ──
  {
    vehicleId: 'porsche-911-carrera-997',
    make: 'Porsche',
    model: '911 Carrera',
    generation: '997',
    proportionsDescription: 'Rear-engine sports car returning to classic round bug-eye headlights with separate bumper indicator strips',
    confusableWith: ['porsche-911-gt3-992', 'porsche-911-carrera-992', 'porsche-911-carrera-996', 'porsche-911-gt3-rs', 'porsche-911-turbo', 'porsche-718-boxster'],
    traits: {
      headlight_shape: {
        name: 'classic_round_bugeye_separate_indicators',
        positiveKeywords: [
          'classic round', 'circular headlight', 'bug eye', 'round headlight', 'round headlights',
          'round projector headlights', 'round projector headlight', 'projector headlights', 'projector headlight',
          'oval bi-xenon', 'bi-xenon projector', 'separate indicator strip', 'separate indicator strips',
          'separate lower indicator', 'separate lower bumper horizontal led', 'separate lower bumper horizontal',
          'separate lower bumper indicator', 'rectangular fog lights', 'rectangular fog lamps',
          'round headlights with led daytime running lights', 'round headlamps with led daytime running lights',
          'thin horizontal led indicator strips in front bumper', 'thin horizontal led indicator strips',
          'horizontal led indicator strips', 'horizontal indicator', 'separate bumper indicator'
        ],
        incompatibleKeywords: [
          'fried egg', 'fried-egg', 'integrated turn signal teardrop', 'vertical slit',
          'four-point led', '4-point led', 'four point led', '4 point led', 'integrated 4-point'
        ]
      },
      hood_geometry: {
        name: 'smooth_unvented_front_luggage_lid',
        isGeneric: true,
        positiveKeywords: [
          'smooth hood', 'clean front hood', 'smooth front hood', 'contoured hood without vents',
          'unvented hood', 'smooth luggage compartment lid', 'smooth front luggage compartment lid',
          'without hood vents', 'clean bonnet', 'no visible vents', 'without vents or nostrils',
          'without nostrils', 'without vents'
        ],
        incompatibleKeywords: ['hood nostril', 'dual nostrils', 'radiator extractor', 'cooling nostrils', 'hood extractor ducts', 'nostrils']
      },
      fender_architecture: {
        name: 'smooth_front_fenders_without_louvers',
        isGeneric: true,
        positiveKeywords: [
          'smooth front fender', 'smooth front fenders', 'unvented front fender', 'smooth arches',
          'fender without louvers', 'smooth front fenders without louvers', 'without louvers'
        ],
        incompatibleKeywords: ['fender louver', 'fender louvers', 'wheel arch vents', 'pressure louvers', 'slatted fender']
      },
      wing_and_spoiler_architecture: {
        name: 'flush_integrated_deployable_rear_spoiler',
        positiveKeywords: [
          'flush integrated deployable rear spoiler', 'flush spoiler', 'retractable rear spoiler',
          'deployable flush rear spoiler', 'no fixed wing', 'flush rear spoiler', 'subtle active spoiler',
          'clean decklid without fixed wing', 'no fixed rear wing'
        ],
        incompatibleKeywords: ['swan neck wing', 'multi-stage extending turbo wing', 'large active rear wing', 'fixed wing', 'tall track wing', 'towering swan neck']
      },
      side_intake_type: {
        name: 'smooth_rear_fenders_without_intercooler_scoops',
        positiveKeywords: [
          'smooth rear haunch without scoop', 'smooth rear fender', 'clean flank without scoop',
          'no side intake', 'unvented rear fenders', 'smooth rear fenders', 'clean rear quarters without scoops',
          'smooth rear haunches', 'without side intercooler'
        ],
        incompatibleKeywords: [
          'rear fender leading edge intercooler scoops', 'intercooler scoops', 'wide rear haunch scoops',
          'rear fender intercooler scoops', 'side air scoops', 'rear fender intake', 'intercooler scoop'
        ]
      },
      front_intake_grille: {
        name: 'tripartite_lower_intakes_with_led',
        positiveKeywords: [
          'tripartite', 'three lower intakes', 'three-part front intake', 'three-section front bumper',
          'three-part lower front bumper', 'three-part lower front bumper air intake',
          'three-section front lower bumper intakes', 'horizontal led in intake', 'horizontal turn signal bars',
          'wide bumper intakes', 'two air intakes on either side', 'two air intakes on either side of the front bumper',
          'air intakes on either side', 'lower front bumper air intake'
        ],
        incompatibleKeywords: ['large concave oval', 'horizontal strakes', 'continuous lower front intake']
      },
      roofline_greenhouse: {
        name: 'classic_911_flyline_pronounced_hips',
        positiveKeywords: [
          'sloping flyline', 'pronounced rear hips', 'wide rear fenders', 'classic 911 flyline',
          'coupe roofline', 'rounded coupe roofline', 'sloping roofline', 'curved rear window',
          'two-door coupe with sloping roofline', 'sloping roofline and curved rear window'
        ],
        incompatibleKeywords: ['soft top', 'convertible roof', 'convertible', 'cabriolet', 'canvas roof', 'fabric convertible', 'wraparound visor canopy', 'mid-engine cab forward']
      },
      rear_architecture_and_exhaust: {
        name: 'wider_angular_taillights',
        positiveKeywords: ['wider taillight', 'angular taillight', 'dual or quad exhaust tips'],
        incompatibleKeywords: ['full width strakes', 'top-exit exhaust']
      },
      proportions: {
        name: 'rear_engine_sports_car',
        positiveKeywords: [
          'rear engine', 'sloping flyline', 'pronounced rear fender arches',
          'two-door coupe', 'coupe with sloping roofline'
        ],
        incompatibleKeywords: ['mid-engine cab forward', 'front engine gt']
      }
    }
  },

  // ── KOENIGSEGG GEMERA ──
  {
    vehicleId: 'koenigsegg-gemera',
    make: 'Koenigsegg',
    model: 'Gemera',
    generation: 'Gemera',
    proportionsDescription: 'Four-seater Mega-GT hypercar with extended wheelbase, wraparound visor canopy, and giant B-pillarless KATSAD doors',
    confusableWith: ['koenigsegg-jesko'],
    traits: {
      headlight_shape: {
        name: 'slim_horizontal_quad_matrix',
        positiveKeywords: [
          'slim horizontal', 'recessed aerodynamic blade', 'matrix led', 'narrow slit cluster',
          'horizontal led', 'horizontal headlights', 'four round headlights with led', 'quad matrix',
          'slanted matrix', 'matrix headlamps'
        ],
        incompatibleKeywords: ['round bug eye', 'fried egg', 'almond swept']
      },
      roofline_greenhouse: {
        name: 'extended_wraparound_visor_canopy',
        positiveKeywords: [
          'wraparound visor', 'visor canopy', 'extended wheelbase', 'four-seater hypercar',
          'long roofline', 'mega-gt', 'curved windshield', 'sloping roofline', 'canopy',
          'wraparound windshield', 'panoramic windshield'
        ],
        incompatibleKeywords: ['compact two-seat cabin', 'upright sedan']
      },
      front_intake_grille: {
        name: 'gemera_smooth_nose_with_splitter',
        positiveKeywords: ['front splitter', 'large air intakes on the front bumper', 'splitter', 'lower front intake', 'aerodynamic front bumper intakes'],
        incompatibleKeywords: ['panamericana', 'singleframe', 'kidney grille', 'massive hood nostrils', 'deep hood extractors']
      },
      wing_and_spoiler_architecture: {
        name: 'clean_integrated_tail_or_small_ducktail',
        positiveKeywords: ['integrated rear spoiler', 'clean rear deck', 'no top-mounted wing', 'ducktail', 'subtle active spoiler'],
        incompatibleKeywords: ['giant top-mounted boomerang rear wing', 'massive rear wing', 'top-mounted rear wing', 'rear wing with top pylons']
      },
      door_architecture: {
        name: 'katsad_automated_twisted_synchro_helix_doors',
        positiveKeywords: ['katsad', 'synchro-helix', 'giant door', 'b-pillarless', 'twisted synchro helix'],
        incompatibleKeywords: ['conventional door', 'conventional front-hinged']
      },
      side_intake_type: {
        name: 'sculpted_long_wheelbase_intake',
        positiveKeywords: ['side intake behind door', 'sculpted rocker channel', 'long wheelbase intake'],
        incompatibleKeywords: ['triple front fender gills only']
      },
      rear_architecture_and_exhaust: {
        name: 'top_mounted_hot_titanium_exhaust_slits',
        positiveKeywords: ['top mounted exhaust', 'titanium exhaust slit', 'aerodynamic rear diffuser', 'full width aerodynamic blade'],
        incompatibleKeywords: ['quad outer gt tips', 'low bumper exhaust']
      },
      proportions: {
        name: 'four_seater_mega_gt',
        positiveKeywords: ['four-seater hypercar', 'extended wheelbase', 'mega-gt', 'low slung long hypercar', 'grand tourer', 'hyper gt', 'gemera', 'four-seater', 'gt hypercar'],
        incompatibleKeywords: ['compact 2-seater', 'suv', 'sedan', 'giant rear wing']
      }
    }
  },

  // ── BMW M4 (G82 / CSL) ──
  {
    vehicleId: 'bmw-m4-csl-g82',
    make: 'BMW',
    model: 'M4',
    generation: 'G82',
    proportionsDescription: 'Front-engine high-performance coupe with vertical twin kidney grilles and double-bubble carbon roof',
    confusableWith: ['bmw-m3-competition-g80'],
    traits: {
      headlight_shape: {
        name: 'slim_laserlight_with_yellow_drl',
        positiveKeywords: ['yellow drl', 'yellow racing drl', 'laserlight', 'slim headlights'],
        incompatibleKeywords: ['round bug eye', 'fried egg', 'vertical slit']
      },
      front_intake_grille: {
        name: 'vertical_twin_kidney_grille_red_contour',
        positiveKeywords: ['vertical twin kidney', 'twin kidney', 'red perimeter accents', 'kidney grille with red', 'kidney'],
        incompatibleKeywords: ['panamericana', 'singleframe', 'concave oval', 'horizontal strakes']
      },
      roofline_greenhouse: {
        name: 'double_bubble_carbon_roof_hofmeister',
        positiveKeywords: ['double-bubble carbon roof', 'hofmeister kink', 'front-engine long-hood coupe', 'carbon roof'],
        incompatibleKeywords: ['wraparound visor canopy', 'cab-forward teardrop']
      },
      aero_architecture: {
        name: 'csl_ducktail_and_carbon_splitter',
        positiveKeywords: ['ducktail spoiler', 'csl aerodynamic package', 'carbon front splitter with red', 'csl'],
        incompatibleKeywords: ['active airbrake', 'swan neck wing']
      },
      proportions: {
        name: 'front_engine_m_coupe',
        positiveKeywords: ['front-engine long-hood coupe proportions', 'front-engine coupe', 'long hood short deck'],
        incompatibleKeywords: ['mid-engine cab forward', 'suv', 'sedan']
      }
    }
  },

  // ── MERCEDES-AMG GT ──
  {
    vehicleId: 'mercedes-amg-gt',
    make: 'Mercedes-Benz',
    model: 'AMG GT',
    generation: 'C190',
    proportionsDescription: 'Front-mid engine grand tourer sports car with Panamericana vertical grille and long dash-to-axle ratio',
    confusableWith: ['mercedes-amg-gt-black-series'],
    traits: {
      front_intake_grille: {
        name: 'panamericana_vertical_slats_grille',
        positiveKeywords: ['panamericana', 'vertical chrome slats', 'amg panamericana', 'panamericana grille'],
        incompatibleKeywords: ['kidney grille', 'singleframe', 'horizontal strakes']
      },
      roofline_greenhouse: {
        name: 'long_hood_short_rear_hatch_gt',
        positiveKeywords: ['long hood', 'rearward cabin', 'sweeping fastback hatch', 'teardrop cockpit'],
        incompatibleKeywords: ['cab-forward teardrop', 'wraparound visor canopy']
      },
      proportions: {
        name: 'front_mid_engine_sports_car',
        positiveKeywords: ['long dash to axle', 'long hood proportions', 'extreme cab-rearward'],
        incompatibleKeywords: ['cab-forward mid-engine', 'suv', 'sedan']
      }
    }
  },

  // ── MASERATI GRANCABRIO ──
  {
    vehicleId: 'maserati-grancabrio',
    make: 'Maserati',
    model: 'GranCabrio',
    generation: 'Gen 1 (M145)',
    proportionsDescription: 'Front-engine grand tourer convertible with long sweeping hood, 2+2 canvas soft top, and oval trident grille',
    confusableWith: ['maserati-granturismo', 'maserati-mc20-cielo', 'maserati-granturismo-gen2'],
    traits: {
      headlight_shape: {
        name: 'swept_back_almond_cluster',
        positiveKeywords: ['almond', 'swept-back almond', 'curved oval', 'swept back headlight', 'elongated headlight'],
        incompatibleKeywords: ['vertical slit', 'vertical compact led', 'horizontal strakes', 'fried egg']
      },
      front_intake_grille: {
        name: 'large_concave_oval_trident_grille',
        positiveKeywords: ['concave grille', 'upright oval grille', 'slatted grille', 'vertical slats', 'large central oval', 'oval trident grille', 'concave vertical'],
        incompatibleKeywords: ['low wide horizontal mouth', 'carbon front splitter', 'horizontal strakes']
      },
      side_intake_type: {
        name: 'front_fender_triple_gills_smooth_quarter',
        positiveKeywords: ['front fender gills', 'triple gills', 'shark gills', 'triple fender vents', 'smooth rear haunch', 'no side scoops'],
        incompatibleKeywords: ['rear fender shoulder intake', 'large side scoop', 'mid-engine intake behind door']
      },
      roofline_greenhouse: {
        name: 'convertible_soft_top_2plus2_gt',
        positiveKeywords: ['soft top', 'canvas roof', 'convertible roof', 'open top', 'cabriolet', 'open-air 2+2'],
        incompatibleKeywords: ['fixed coupe roof', 'glass engine cover over rear axle', 'cab-forward teardrop', 'coupe', 'fixed roof', 'hardtop coupe', 'sloping fastback coupe', 'two-door coupe']
      },
      rear_architecture_and_exhaust: {
        name: 'quad_exhaust_tips_outer_bumper',
        positiveKeywords: ['quad exhaust', 'quad tips', 'four exhaust pipes', 'outer bumper exhaust', 'triangular taillight'],
        incompatibleKeywords: ['dual central mid-height exhaust', 'single center exhaust', 'full horizontal strakes']
      },
      proportions: {
        name: 'front_engine_grand_tourer_convertible',
        positiveKeywords: ['long hood', 'rearward cabin', 'grand tourer proportions', 'convertible grand tourer', 'long dash to axle'],
        incompatibleKeywords: ['cab-forward mid-engine', 'short front overhang', 'sedan']
      }
    }
  },

  // ── MASERATI MC20 CIELO ──
  {
    vehicleId: 'maserati-mc20-cielo',
    make: 'Maserati',
    model: 'MC20 Cielo',
    generation: 'M240',
    proportionsDescription: 'Mid-engine open-top supercar with electrochromic glass roof, butterfly doors, and rear haunch air intakes',
    confusableWith: ['maserati-mc20', 'maserati-grancabrio'],
    traits: {
      headlight_shape: {
        name: 'vertical_compact_led_slit',
        positiveKeywords: ['vertical led', 'vertical slit', 'compact vertical', 'stacked led', 'vertical headlight', 'slit headlight'],
        incompatibleKeywords: ['almond swept', 'curved oval', 'large swept back', 'fried egg', 'round bug eye']
      },
      front_intake_grille: {
        name: 'low_wide_horizontal_mouth_splitter',
        positiveKeywords: ['low wide mouth', 'carbon splitter', 'low-slung intake', 'wide lower mesh', 'front splitter', 'horizontal lower grille'],
        incompatibleKeywords: ['upright oval grille', 'concave oval grille', 'tall vertical grille']
      },
      side_intake_type: {
        name: 'rear_fender_shoulder_intake',
        positiveKeywords: ['shoulder intake', 'rear fender shoulder', 'rear haunch intake', 'mid-engine intake', 'side air intake behind door'],
        incompatibleKeywords: ['triple front fender gills', 'shark gills', 'no side intake']
      },
      roofline_greenhouse: {
        name: 'cielo_smart_glass_convertible_deck',
        positiveKeywords: ['cielo', 'smart glass roof', 'electrochromic glass', 'spyder engine deck', 'trident deck decal', 'convertible roofline'],
        incompatibleKeywords: ['long hood short deck', 'rearward cabin', 'grand tourer proportions', 'canvas soft top 2+2', 'coupe', 'fixed roof', 'fixed coupe roof']
      },
      proportions: {
        name: 'mid_engine_cab_forward_spyder',
        positiveKeywords: ['cab-forward', 'cab forward', 'short front hood', 'wide low-slung stance', 'supercar proportions'],
        incompatibleKeywords: ['front-engine grand tourer', 'long hood short deck', 'sedan proportions']
      }
    }
  },

  // ── MCLAREN 720S ──
  {
    vehicleId: 'mclaren-720s',
    make: 'McLaren',
    model: '720S',
    generation: 'Super Series',
    proportionsDescription: 'Mid-engine Super Series flagship with eye-socket deep headlight cavities, smooth internal door ducts, and dual high-mounted circular exhausts',
    confusableWith: ['mclaren-650s', 'mclaren-675lt', 'mclaren-570s', 'mclaren-765lt', 'mclaren-artura', 'mclaren-p1'],
    traits: {
      headlight_shape: {
        name: 'eye_socket_deep_headlight_cavities',
        positiveKeywords: ['eye socket', 'eye-socket', 'deep headlight cavity', 'socket headlight', 'eye socket intake', 'slotted light socket'],
        incompatibleKeywords: ['crescent', 'p1-inspired', 'p1 style', 'c-shape', 'c shape', 'p1 crescent', 'c-shape black housing', 'crescent headlight', 'fried egg', 'round bug eye']
      },
      front_intake_grille: {
        name: 'low_slung_aero_splitter_nose',
        positiveKeywords: ['720s front', 'carbon lower splitter', 'low pointed nose', 'smooth front fascia'],
        incompatibleKeywords: ['p1 front bumper', 'large concave oval', 'horizontal strakes']
      },
      side_intake_type: {
        name: 'dihedral_door_internal_air_channel',
        positiveKeywords: ['internal door duct', 'smooth door surface', 'integrated door channel', 'no open side scoop', 'clean body side duct', 'double skin door'],
        incompatibleKeywords: ['side radiator', 'radiator intake', 'large side scoop', 'strakes', 'prominent side scoop', 'open side radiator', 'side intake']
      },
      roofline_greenhouse: {
        name: 'monocage_ii_glass_canopy',
        positiveKeywords: ['monocage', 'glazed c-pillars', 'glass teardrop canopy', '360 degree visibility', 'glass roof panel'],
        incompatibleKeywords: ['wraparound visor canopy', 'long hood gt']
      },
      rear_architecture_and_exhaust: {
        name: 'dual_high_mounted_central_exhaust_tips',
        positiveKeywords: ['high-mounted exhaust', 'dual high exhaust', 'round high exhaust', 'central mesh grille', 'thin horizontal led taillight blade'],
        incompatibleKeywords: ['dual lower bumper exhaust', 'rectangular lower exhaust', 'quad exhaust', 'longtail airbrake', 'active longtail', 'longtail', 'circular titanium', 'titanium circular exhaust']
      },
      proportions: {
        name: 'mid_engine_super_series',
        positiveKeywords: ['mid-engine', 'cab-forward', 'low slung supercar', 'teardrop cabin'],
        incompatibleKeywords: ['front-engine gt', 'suv', 'sedan']
      }
    }
  },

  // ── MCLAREN 650S SPIDER ──
  {
    vehicleId: 'mclaren-650s-spider',
    make: 'McLaren',
    model: '650S Spider',
    generation: 'P11',
    proportionsDescription: 'Mid-engine retractable hardtop supercar with P1 crescent headlights, large side radiator scoops, and dual flying buttress tonneau cover',
    confusableWith: ['mclaren-650s', 'mclaren-675lt-spider', 'mclaren-675lt', 'mclaren-570s'],
    traits: {
      headlight_shape: {
        name: 'p1_crescent_c_shape',
        positiveKeywords: ['crescent', 'c-shape', 'c shape', 'p1 style', 'p1-inspired', 'blade crescent', 'curved blade', 'black crescent housing', 'speedmark', 'boomerang', 'mclaren logo', 'black trim headlights', 'round headlights with black trim', 'headlights with black trim', 'black headlight housing'],
        incompatibleKeywords: ['eye socket', 'eye-socket', 'teardrop swept cluster', 'vertical slit', 'round bug eye'],
        familySharedKeywords: ['crescent', 'c-shape', 'c shape', 'p1 style', 'p1-inspired', 'blade crescent', 'curved blade', 'speedmark', 'boomerang'],
        familySharedAlone: true
      },
      front_intake_grille: {
        name: 'p1_style_front_bumper',
        positiveKeywords: ['p1 bumper', 'deep dual intakes', 'bumper pods', 'p1-inspired front', 'front bumper with lower intakes', 'front intake nacelles', 'large air intake below grille'],
        incompatibleKeywords: ['three-segment aero blade', 'singleframe', 'upright oval', 'carbon endplate', 'front endplate', 'splitter endplate', 'front fender louver', 'fender louvers']
      },
      side_intake_type: {
        name: 'large_side_radiator_scoop',
        positiveKeywords: ['large side scoop', 'radiator intake', 'prominent side scoop', 'open side radiator', 'side radiator', 'strakes', 'side intake', 'side air intake', 'side air scoop', 'side radiator intake', 'side intake scoop', 'large side air intakes'],
        incompatibleKeywords: ['internal door duct', 'smooth door surface', 'floating tendon'],
        // P11 FAMILY-SHARED: the 650S and 675LT share the same large side radiator architecture.
        // Scoop wording alone is family evidence (+generic weight) and must never manufacture
        // model-specific separation between the two.
        familySharedKeywords: ['large side scoop', 'radiator intake', 'prominent side scoop', 'open side radiator', 'side radiator', 'strakes', 'side intake', 'side air intake', 'side air scoop', 'side radiator intake', 'side intake scoop', 'large side air intakes'],
        familySharedAlone: true
      },
      roofline_greenhouse: {
        name: 'retractable_hardtop_spider_tonneau',
        // Same open-top discipline as the Ferrari Spider trait: roof MECHANICS or nothing.
        positiveKeywords: ['hardtop', 'retractable roof', 'convertible roof', 'folding roof', 'soft top', 'soft-top', 'spider tonneau', 'open cockpit', 'open-top', 'open top', 'drop-top', 'convertible', 'spider', 'spyder'],
        incompatibleKeywords: ['monocage glass canopy', 'full glass rear hatch', 'long hood gt', 'fixed roof', 'fixed coupe roof'],
        // P11 FAMILY-SHARED: retractable-hardtop spider mechanics are identical on 650S Spider
        // and 675LT Spider; they establish the spider body style, not the exact model.
        familySharedKeywords: ['hardtop', 'retractable roof', 'convertible roof', 'folding roof', 'soft top', 'soft-top', 'spider tonneau', 'open cockpit', 'open-top', 'open top', 'drop-top', 'convertible', 'spider', 'spyder'],
        familySharedAlone: true
      },
      rear_architecture_and_exhaust: {
        name: 'dual_central_mid_bumper_exhaust_airbrake',
        positiveKeywords: ['dual central exhaust', 'mid-height exhaust', 'active rear airbrake'],
        incompatibleKeywords: ['top-exit', 'circular titanium', 'titanium circular exhaust', 'quad exhaust', 'high-mounted round exhaust', 'longtail airbrake', 'active longtail', 'longtail']
      },
      aero_architecture: {
        name: 'standard_650s_airbrake_body_color_sills',
        positiveKeywords: ['650s airbrake', 'body color sills'],
        incompatibleKeywords: ['extended carbon', 'carbon side skirts', 'carbon side sills', 'longtail airbrake', 'active longtail', 'longtail']
      },
      proportions: {
        name: 'mid_engine_spider_supercar',
        positiveKeywords: ['mid-engine spider', 'cab-forward convertible', 'open-top spider', 'two-door convertible', 'convertible spider', 'two-door spider'],
        incompatibleKeywords: ['front-engine gt', 'suv', 'sedan'],
        // P11 FAMILY-SHARED: mid-engine spider proportions describe the shared generation body.
        familySharedKeywords: ['mid-engine spider', 'cab-forward convertible', 'open-top spider', 'two-door convertible', 'convertible spider', 'two-door spider'],
        familySharedAlone: true
      },
      door_architecture: {
        name: 'dihedral_doors',
        positiveKeywords: ['dihedral door', 'dihedral doors'],
        incompatibleKeywords: ['conventional door', 'gullwing'],
        isGeneric: true,
        familySharedKeywords: ['dihedral door', 'dihedral doors'],
        familySharedAlone: true
      }
    }
  },

  // ── MCLAREN 675LT SPIDER ──
  {
    vehicleId: 'mclaren-675lt-spider',
    make: 'McLaren',
    model: '675LT Spider',
    generation: 'P11',
    proportionsDescription: 'Lightweight track-focused Longtail spider with 3-piece folding hardtop, enlarged carbon airbrake, and dual circular titanium exhausts',
    confusableWith: ['mclaren-675lt', 'mclaren-650s-spider', 'mclaren-650s'],
    traits: {
      headlight_shape: {
        name: 'p1_crescent_c_shape',
        positiveKeywords: ['crescent', 'c-shape', 'c shape', 'p1 style', 'p1-inspired', 'blade crescent', 'curved blade', 'black crescent housing', 'speedmark', 'boomerang', 'mclaren logo', 'black trim headlights', 'round headlights with black trim', 'headlights with black trim', 'black headlight housing'],
        incompatibleKeywords: ['eye socket', 'eye-socket', 'teardrop swept cluster', 'vertical slit', 'round bug eye'],
        familySharedKeywords: ['crescent', 'c-shape', 'c shape', 'p1 style', 'p1-inspired', 'blade crescent', 'curved blade', 'speedmark', 'boomerang'],
        familySharedAlone: true
      },
      front_intake_grille: {
        name: 'carbon_splitter_with_endplates',
        positiveKeywords: ['carbon front endplate', 'front endplate', 'carbon endplate', 'splitter endplate', 'front winglet', 'front fender louver', 'fender louvers',
          // Semantic variants of the extended-splitter-with-upturned-endplates geometry
          // observed in real VLM front descriptions:
          'winglets at the outer corners', 'winglets at the outer corners of the splitter', 'upturned endplates', 'upturned outer corners', 'upturned corners', 'splitter winglets', 'carbon blade with winglets', 'deep carbon blade with winglets'],
        incompatibleKeywords: ['three-segment aero blade', 'eye socket'],
        requiresMandatoryAeroPresence: true
      },
      side_intake_type: {
        name: 'carbon_side_radiator_scoop',
        positiveKeywords: ['carbon side intake', 'carbon side sills', 'carbon side skirts', 'extended carbon', 'carbon side scoop'],
        incompatibleKeywords: ['internal door duct', 'floating tendon', 'smooth door'],
        familySharedKeywords: ['large side scoop', 'radiator scoop', 'radiator intake', 'side radiator', 'strakes', 'side intake'],
        familySharedAlone: true
      },
      roofline_greenhouse: {
        name: 'retractable_hardtop_longtail_spider',
        positiveKeywords: ['spider tonneau', 'folding hardtop', 'retractable hardtop', 'open-top spider', 'convertible tonneau', 'flying buttress', 'flying buttresses', 'buttresses', 'convertible', 'spider', 'spyder', 'open top', 'open-top'],
        incompatibleKeywords: ['fixed coupe roof', 'monocage glass canopy', 'fixed roof'],
        // P11 FAMILY-SHARED: shared with 650S Spider — spider roof mechanics are generic across
        // the P11 spider pair and cannot create model-specific separation on their own.
        familySharedKeywords: ['spider tonneau', 'folding hardtop', 'retractable hardtop', 'open-top spider', 'convertible tonneau', 'flying buttress', 'flying buttresses', 'buttresses', 'convertible', 'spider', 'spyder', 'open top', 'open-top'],
        familySharedAlone: true
      },
      rear_architecture_and_exhaust: {
        name: 'dual_circular_titanium_top_exit_exhaust',
        positiveKeywords: ['dual circular titanium exhaust', 'top-exit exhaust', 'titanium exhaust tips', 'circular titanium', 'extended longtail airbrake', 'enlarged airbrake', 'carbon rear bumper'],
        incompatibleKeywords: ['dual lower bumper exhaust', 'quad exhaust tips', 'rectangular exhaust']
      },
      aero_architecture: {
        name: 'extended_longtail_active_airbrake',
        positiveKeywords: ['longtail airbrake', 'active longtail', '50% larger airbrake', 'extended rear wing', 'carbon airbrake', 'extended longtail'],
        incompatibleKeywords: ['no airbrake', 'fixed ducktail']
      },
      door_architecture: {
        name: 'dihedral_doors',
        positiveKeywords: ['dihedral door', 'dihedral doors'],
        incompatibleKeywords: ['conventional door', 'gullwing'],
        isGeneric: true,
        familySharedKeywords: ['dihedral door', 'dihedral doors'],
        familySharedAlone: true
      },
      proportions: {
        name: 'mid_engine_longtail_spider',
        positiveKeywords: ['extended rear longtail', 'low slung spider', 'longtail spider'],
        incompatibleKeywords: ['front-engine gt', 'sedan']
      }
    }
  },

  // ── PORSCHE 911 CARRERA CABRIOLET (996) ──
  {
    vehicleId: 'porsche-911-carrera-cabriolet-996',
    make: 'Porsche',
    model: '911 Carrera Cabriolet',
    generation: '996',
    proportionsDescription: 'Rear-engine convertible sports car with fried-egg integrated headlights and canvas soft-top flyline',
    confusableWith: ['porsche-911-carrera-996', 'porsche-718-boxster'],
    traits: {
      headlight_shape: {
        name: 'fried_egg_integrated_cluster',
        positiveKeywords: ['fried egg', 'fried-egg', 'integrated turn signal', 'irregular ovoid', 'teardrop cutout', 'integrated headlight turn', 'teardrop', 'teardrop headlights', '911 oval headlights', 'oval headlights'],
        incompatibleKeywords: ['traditional round', 'circular bug eye', 'separate indicator strip', 'vertical slit', 'four-point led']
      },
      front_intake_grille: {
        name: 'simple_bumper_slits',
        positiveKeywords: ['lower apron intake', 'simple bumper slits', 'horizontal bumper intake'],
        incompatibleKeywords: ['large concave oval', 'horizontal strakes']
      },
      roofline_greenhouse: {
        name: 'soft_top_convertible_flyline',
        positiveKeywords: ['soft top', 'canvas roof', 'convertible roof', 'cabriolet', 'black soft top', 'folding fabric roof', 'sloping rear flyline', 'convertible soft top'],
        incompatibleKeywords: ['fixed coupe roof', 'coupe', 'hardtop coupe', 'glass engine cover', 'wraparound visor canopy']
      },
      rear_architecture_and_exhaust: {
        name: 'narrow_horizontal_taillights_smooth_tail',
        positiveKeywords: ['narrow horizontal taillight', 'smooth rounded tail', 'dual exhaust'],
        incompatibleKeywords: ['full width strakes', 'top-exit exhaust']
      },
      proportions: {
        name: 'rear_engine_convertible_flyline',
        positiveKeywords: ['rear engine', 'rear-engine', 'convertible flyline', 'sloping rear soft top', 'bulbous front fenders', 'sloping rear-engine flyline', 'rear engine deck', 'wide rear haunches over rear engine deck'],
        incompatibleKeywords: ['mid-engine', 'mid-engine roadster', 'mid-engine cab forward', 'front engine gt']
      }
    }
  },

  // ── PORSCHE 718 BOXSTER (982) ──
  {
    vehicleId: 'porsche-718-boxster',
    make: 'Porsche',
    model: '718 Boxster',
    generation: '982',
    proportionsDescription: 'Mid-engine two-seater roadster with lateral side air scoops, 4-point LED DRLs, clean front hood without nostrils, and fabric roadster top',
    confusableWith: ['porsche-911-carrera-992', 'porsche-911-carrera-cabriolet-996', 'porsche-911-carrera-996', 'porsche-911-carrera-997', 'porsche-911-gt3-rs', 'porsche-911-turbo', 'porsche-cayman-gt4-rs'],
    traits: {
      headlight_shape: {
        name: 'compact_projector_four_point_led_cluster',
        positiveKeywords: ['four-point led', '4-point led', 'four point led', 'bi-xenon projector', 'compact modern porsche headlight', 'horizontal led strip', 'oval headlight'],
        incompatibleKeywords: ['fried egg', 'fried-egg', 'classic bug eye with separate lower strip', 'vertical slit']
      },
      front_intake_grille: {
        name: 'lateral_bumper_cooling_ducts_with_horizontal_fins',
        positiveKeywords: ['lateral intake', 'horizontal cooling fins', '718 front bumper', 'wide lower air ducts', 'lateral bumper ducts', 'horizontal slats', 'tripartite', 'tripartite front intakes', 'wide lower tripartite front intakes'],
        incompatibleKeywords: ['kidney grille', 'concave oval', 'hood nostrils']
      },
      hood_geometry: {
        name: 'smooth_unvented_front_luggage_lid',
        positiveKeywords: ['smooth hood', 'clean front hood', 'unvented hood', 'smooth luggage compartment lid', 'without hood vents', 'clean bonnet', 'no visible vents', 'no visible vents or louvers', 'without vents'],
        incompatibleKeywords: ['hood nostril', 'hood extractor', 'carbon hood vents', 'dual nostrils', 'radiator extractor', 'cooling nostrils', 'nostrils']
      },
      fender_architecture: {
        name: 'smooth_front_fenders_without_louvers',
        positiveKeywords: ['smooth front fender', 'unvented front fender', 'smooth arches', 'fender without louvers'],
        incompatibleKeywords: ['fender louver', 'fender louvers', 'wheel arch vents', 'pressure louvers', 'slatted fender']
      },
      wing_and_spoiler_architecture: {
        name: 'retractable_rear_spoiler_flush_with_body',
        positiveKeywords: ['retractable spoiler flush with body', 'integrated active spoiler', 'low ducktail', 'retractable rear spoiler', 'clean decklid without fixed wing', 'no fixed rear wing', 'no rear spoiler', 'clean decklid'],
        incompatibleKeywords: ['towering swan neck', 'swan-neck', 'massive rear wing', 'tall rear wing', 'drs wing', 'high-mounted wing', 'fixed giant swan neck wing']
      },
      side_intake_type: {
        name: 'prominent_mid_engine_side_scoop',
        positiveKeywords: ['side intake', 'side air scoop', 'lateral intake behind door', 'door intake scoop', 'mid-engine intake', 'side scoop', 'mid-engine side air intakes on rear fenders', 'mid-engine side air intakes', 'side air intakes on rear fenders', 'intakes on rear fenders'],
        incompatibleKeywords: ['smooth rear haunch without scoop', 'no side intake', 'smooth 911 rear quarter', 'rear fender leading edge intercooler scoops', 'intercooler scoops']
      },
      roofline_greenhouse: {
        name: 'roadster_soft_top_two_seater',
        positiveKeywords: ['roadster', 'soft top', 'speedster haunches', 'two-seat convertible', 'boxster roofline', 'convertible roof', 'canvas roof', 'fabric roadster soft top', 'fabric roadster soft top with mid-engine side air intakes', 'roadster soft top', 'convertible', 'two-door convertible', 'open-top', 'open top', 'soft-top', 'fabric roof', 'black roof'],
        incompatibleKeywords: ['rear-engine 2+2 flyline', 'fixed coupe roof', 'coupe flyline', 'sloping rear-engine flyline', 'rear-engine flyline', 'rear-engine', 'rear engine']
      },
      rear_architecture_and_exhaust: {
        name: 'central_trapezoidal_or_twin_exhaust_porsche_accent_strip',
        positiveKeywords: ['central exhaust', 'black accent strip between taillights', 'three-dimensional porsche badge', 'compact rear deck', 'porsche accent strip', '718 badge', 'porsche accent strip between rear taillights with 718 badge'],
        incompatibleKeywords: ['full width strakes', 'top-exit titanium', 'quad rectangular exhaust tips', 'quad rectangular exhaust']
      },
      proportions: {
        name: 'mid_engine_roadster_proportions',
        positiveKeywords: ['mid-engine roadster', 'compact roadster', 'short wheelbase sports car', 'roadster proportions', 'mid-engine'],
        incompatibleKeywords: ['rear-engine 911 2+2 proportions', 'front-engine gt', 'sedan', 'rear-engine', 'rear engine', 'rear-engine flyline']
      }
    }
  },

  // ── PORSCHE 911 TURBO (992) ──
  {
    vehicleId: 'porsche-911-turbo',
    make: 'Porsche',
    model: '911 Turbo',
    generation: '992',
    proportionsDescription: 'Widebody rear-engine supercar coupe with rear fender intercooler scoops, active rear wing, quad rectangular exhaust, and 4-point LED headlights',
    confusableWith: ['porsche-911-turbo-s-992', 'porsche-911-carrera-992', 'porsche-718-boxster', 'porsche-cayman-gt4-rs', 'porsche-911-carrera-997', 'porsche-911-gt3-rs', 'porsche-911-carrera-996', 'porsche-911-gt3-992'],
    traits: {
      headlight_shape: {
        name: 'compact_projector_four_point_led_cluster',
        isGeneric: true,
        positiveKeywords: ['four-point led', '4-point led', 'four point led', 'compact modern porsche headlight', 'oval headlight', 'round 4-point led', 'round four-point led'],
        incompatibleKeywords: [
          'fried egg', 'fried-egg', 'classic bug eye with separate lower strip', 'vertical slit',
          'separate lower bumper indicator', 'separate horizontal led indicator', 'separate indicator strip',
          'separate indicator strips', 'thin horizontal led indicator strips in front bumper',
          'thin horizontal led indicator strips', 'separate lower bumper horizontal led', 'separate bumper indicator',
          'bi-xenon projector'
        ]
      },
      front_intake_grille: {
        name: 'wide_horizontal_slat_intakes_active_vanes',
        isGeneric: true,
        positiveKeywords: ['horizontal slats', 'wide lower air ducts', 'lateral bumper ducts', 'active cooling flaps', 'tripartite front intakes', 'active vanes'],
        incompatibleKeywords: ['kidney grille', 'concave oval', 'hood nostrils']
      },
      hood_geometry: {
        name: 'smooth_unvented_front_luggage_lid',
        isGeneric: true,
        positiveKeywords: ['smooth hood', 'clean front hood', 'unvented hood', 'smooth contoured hood', 'without hood vents', 'clean bonnet', 'no visible vents', 'without vents'],
        incompatibleKeywords: ['hood nostril', 'hood extractor', 'carbon hood vents', 'dual nostrils', 'radiator extractor', 'cooling nostrils', 'nostrils']
      },
      fender_architecture: {
        name: 'smooth_front_fenders_without_louvers',
        isGeneric: true,
        positiveKeywords: ['smooth front fender', 'unvented front fender', 'smooth arches', 'fender without louvers', 'smooth front fenders without louvers'],
        incompatibleKeywords: ['fender louver', 'fender louvers', 'wheel arch vents', 'pressure louvers', 'slatted fender']
      },
      wing_and_spoiler_architecture: {
        name: 'prominent_active_extending_rear_wing',
        positiveKeywords: [
          'active rear wing', 'extending turbo wing', 'prominent rear wing', 'turbo rear spoiler',
          'variable rear wing', 'multi-stage extending wing', 'extending active rear spoiler',
          'extending rear wing', 'active extending rear wing', 'multi-stage extending rear wing',
          'extending active rear wing', 'prominent active extending rear wing', 'active extending wing'
        ],
        incompatibleKeywords: ['flush integrated deployable rear spoiler', 'flush spoiler without wing', 'no fixed wing', 'no rear wing']
      },
      side_intake_type: {
        name: 'rear_fender_leading_edge_intercooler_scoops',
        positiveKeywords: [
          'rear fender leading edge intercooler scoops', 'rear fender intercooler scoops', 'intercooler scoops',
          'wide rear haunch scoops', 'quarter panel intercooler scoops', 'intercooler air intakes on rear fenders',
          'rear fender intake', 'side air intake ducts', 'intercooler air intake', 'intercooler air intake scoops',
          'rear fender leading edge intercooler', 'intercooler air scoops', 'rear haunch intercooler scoops',
          'intercooler air intakes'
        ],
        incompatibleKeywords: ['mid-engine side air intakes behind doors', 'smooth rear haunch without scoop', 'no side intake', 'smooth rear fenders', 'unvented rear fenders', 'clean flank without scoop', 'clean rear quarters without scoops']
      },
      rear_architecture_and_exhaust: {
        name: 'quad_rectangular_exhaust_tips_widebody_tail',
        positiveKeywords: ['quad rectangular exhaust tips', 'quad rectangular exhaust', 'quad exhaust tips', 'rectangular exhaust tips', 'twin dual rectangular exhaust', 'widebody rear bumper'],
        incompatibleKeywords: ['central exhaust', 'top-exit titanium', 'central trapezoidal exhaust']
      },
      roofline_greenhouse: {
        name: 'widebody_fastback_coupe_flyline',
        positiveKeywords: [
          'everyday supercar widebody coupe', 'widebody coupe', 'supercar widebody coupe', 'fastback coupe',
          'sloping rear-engine flyline', 'coupe flyline', 'classic sloping flyline', 'sloping flyline coupe',
          'sloping flyline', 'classic fastback coupe flyline'
        ],
        incompatibleKeywords: ['canvas soft top', 'open top roadster', 'spider haunches']
      },
      proportions: {
        name: 'widebody_rear_engine_supercar_proportions',
        positiveKeywords: [
          'widebody coupe', 'rear-engine widebody', 'rear engine', 'everyday supercar widebody coupe',
          'widebody supercar', 'rear-engine sports car', 'rear-engine sports car proportions', 'rear-engine'
        ],
        incompatibleKeywords: ['compact roadster', 'mid-engine roadster', 'front-engine gt', 'sedan', 'suv']
      }
    }
  },

  // ── PORSCHE 718 CAYMAN GT4 RS ──
  {
    vehicleId: 'porsche-cayman-gt4-rs',
    make: 'Porsche',
    model: '718 Cayman GT4 RS',
    generation: '982',
    proportionsDescription: 'Mid-engine track coupe with fixed carbon swan-neck rear wing, side window airboxes, side intake scoops, and dual front hood NACA ducts',
    confusableWith: ['porsche-911-gt3-992', 'porsche-911-carrera-992', 'porsche-718-boxster', 'porsche-911-gt3-rs', 'porsche-911-turbo'],
    traits: {
      headlight_shape: {
        name: 'compact_projector_four_point_led_cluster',
        positiveKeywords: ['four-point led', '4-point led', 'four point led', 'bi-xenon projector', 'compact modern porsche headlight', 'horizontal led strip', 'oval headlight'],
        incompatibleKeywords: ['fried egg', 'fried-egg', 'classic bug eye with separate lower strip', 'vertical slit']
      },
      front_intake_grille: {
        name: 'lateral_bumper_cooling_ducts_with_aeroblades',
        positiveKeywords: ['lateral intake', 'horizontal cooling fins', '718 front bumper', 'wide lower air ducts', 'lateral bumper ducts', 'tripartite', 'tripartite front intakes'],
        incompatibleKeywords: ['kidney grille', 'concave oval']
      },
      hood_geometry: {
        name: 'carbon_hood_with_naca_cooling_ducts',
        requiresMandatoryAeroPresence: true,
        positiveKeywords: ['naca duct', 'naca ducts', 'carbon fiber hood', 'dual naca', 'hood naca', 'dual carbon fiber hood naca duct'],
        incompatibleKeywords: ['smooth hood without vents', 'clean hood without nostrils', 'flat smooth luggage lid']
      },
      wing_and_spoiler_architecture: {
        name: 'fixed_swan_neck_rear_wing',
        requiresMandatoryAeroPresence: true,
        positiveKeywords: ['swan-neck', 'swan neck', 'top-mount wing', 'fixed rear wing', 'gt4 rs wing', 'swan-neck top-mounted rear wing'],
        incompatibleKeywords: ['retractable spoiler', 'speed-activated spoiler', 'clean decklid without fixed wing', 'no fixed rear wing', 'no rear spoiler']
      },
      side_intake_type: {
        name: 'mid_engine_side_intakes_and_window_airboxes',
        positiveKeywords: ['side intake scoops behind doors', 'mid-engine side air intake', 'window air intakes', 'airboxes in rear quarter windows', 'process air intakes behind windows', 'side air intake scoops behind doors'],
        incompatibleKeywords: ['no side intakes on rear fenders', 'smooth rear quarter panels without scoops']
      },
      roofline_greenhouse: {
        name: 'fixed_fastback_coupe_roofline',
        positiveKeywords: ['fixed coupe roofline', 'fastback coupe roofline', 'fixed fastback', 'coupe roofline', 'fixed fastback coupe roofline tapering to rear hatch'],
        incompatibleKeywords: ['convertible', 'soft top', 'soft-top', 'open top', 'open-top', 'roadster', 'fabric roof', 'canvas roof']
      },
      proportions: {
        name: 'compact_mid_engine_track_coupe',
        positiveKeywords: ['mid-engine', 'compact roadster coupe proportions', 'track coupe stance'],
        incompatibleKeywords: ['rear-engine 911 flyline', 'front-engine gt', 'suv', 'sedan']
      }
    }
  },

  // ── LAMBORGHINI GALLARDO (L140) ──
  {
    vehicleId: 'lamborghini-gallardo',
    make: 'Lamborghini',
    model: 'Gallardo',
    generation: 'L140',
    proportionsDescription: 'Mid-engine V10 wedge supercar with upright trapezoidal headlights and angular side radiator scoops',
    confusableWith: ['lamborghini-huracan-lp610-4', 'lamborghini-huracan-evo'],
    traits: {
      headlight_shape: {
        name: 'upright_trapezoidal_lens',
        positiveKeywords: [
          'trapezoidal headlight', 'vertical rectangular lens', 'straight-edged headlight', 'tall headlight lens',
          'halogen projector', 'xenon trapezoid', 'angular bi-xenon headlights with y-leds', 'trapezoidal bi-xenon lens',
          'vertical bi-xenon', 'upright trapezoidal headlights', 'upright vertical rectangular',
          'round headlights with a black trim', 'round lamps with a black trim', 'round headlights with black trim',
          'two round headlights with a black trim', 'projector headlights with black trim'
        ],
        incompatibleKeywords: [
          'hexagonal led', 'round bug eye', 'fried egg',
          'y-shaped led', 'y-shaped daytime', 'y-shaped drl', 'y-signature', 'dual y led','slanted full led headlights', 'sharp angular led drl',
          'triangles with a rounded edge', 'triangular headlights', 'triangular lamps', 'slanted triangular headlights',
          'triangular front lamps', 'lamps are shaped like triangles'
        ]
      },
      hood_geometry: {
        name: 'smooth_sloping_wedge_hood_clean_front',
        isGeneric: true,
        familySharedKeywords: ['smooth hood', 'sloping hood', 'clean front lid', 'hood has a smooth surface', 'unvented hood', 'clean luggage lid'],
        familySharedAlone: true,
        positiveKeywords: [
          'smooth hood', 'sloping hood', 'clean front lid', 'hood has a smooth surface',
          'unvented hood', 'smooth surface with no vents', 'clean luggage lid',
          'smooth surface with no vents or louvers', 'clean wedge hood'
        ],
        incompatibleKeywords: ['hood vents', 'extractor strakes', 'naca ducts', 'deep hood nostrils']
      },
      front_intake_grille: {
        name: 'dual_rectangular_front_intakes',
        positiveKeywords: [
          'twin rectangular intake', 'straight horizontal front air scoops', 'slatted lower bumper pods', 'dual front air dams',
          'dual rectangular lower front intakes', 'twin rectangular front intakes', 'angular lower air dams',
          'trapezoidal front bumper intakes with black horizontal slats', 'twin rectangular intakes', 'dual rectangular intakes',
          'large air intake with a black mesh grille', 'black mesh grille', 'front bumper has a large air intake with a black mesh grille',
          'sharp angle at the bottom', 'distinctive shape with a sharp angle at the bottom', 'large air intake below front bumper', 'large front intake'
        ],
        incompatibleKeywords: [
          'hexagonal front splitter', 'hexagonal intake', 'y-shaped front winglets', 'y-winglet', 'omega splitter',
          'vertical splitter', 'vertical splitter in front bumper', 'horizontal grille and a vertical splitter',
          'large opening with a horizontal grille and a vertical splitter', 'unique front grille design',
          'vertical aerodynamic splitter'
        ]
      },
      side_intake_type: {
        name: 'triangular_side_intake_duct',
        positiveKeywords: ['triangular side scoop', 'angular side intake behind door', 'large side air scoop', 'lower rocker intake', 'triangular side air scoops behind doors'],
        incompatibleKeywords: ['smooth flank without scoop', 'triple fender gills']
      },
      wing_and_spoiler_architecture: {
        name: 'integrated_flush_rear_deck_lip',
        positiveKeywords: [
          'small active rear lip spoiler', 'flush rear deck lip', 'integrated rear lip', 'low profile rear deck spoiler',
          'integrated lip spoiler', 'active rear lip spoiler', 'small spoiler', 'small spoiler on the trunk lid',
          'rear wing is a small spoiler on the trunk lid', 'subtle rear spoiler'
        ],
        incompatibleKeywords: ['massive swan neck wing', 'tall fixed track wing', 'high-mounted fixed wing', 'slotted spoiler', 'slotted ducktail', 'evo ducktail']
      },
      roofline_greenhouse: {
        name: 'classic_angular_wedge_cockpit',
        familySharedKeywords: [
          'two-door convertible', 'two-door convertible with a sloping hood', 'convertible',
          'open-top spyder', 'spyder roofline', 'sloping fastback', 'glass engine cover'
        ],
        familySharedAlone: true,
        positiveKeywords: [
          'angular wedge greenhouse', 'steep raked windshield', 'short sloping rear engine glass', 'classic wedge silhouette',
          'sloping fastback coupe roofline', 'sloping fastback', 'glass engine cover', 'engine cover louvers', 'classic wedge greenhouse',
          'two-door convertible', 'two-door convertible with a sloping hood', 'convertible', 'open-top spyder', 'spyder roofline'
        ],
        incompatibleKeywords: ['wraparound visor canopy', 'long hood gt']
      },
      rear_architecture_and_exhaust: {
        name: 'tall_vertical_rectangular_taillights_dual_oval_exhaust',
        positiveKeywords: [
          'tall vertical taillight', 'rectangular rear grille', 'dual or quad round exhausts in lower bumper',
          'vertical rectangular taillight', 'dual round exhaust pipes in lower rear bumper', 'lower bumper exhaust', 'quad round exhausts'
        ],
        incompatibleKeywords: ['horizontal y-shaped taillights', 'high exit hexagonal exhaust', 'full horizontal strakes', 'elevated twin sports exhausts high bumper']
      },
      proportions: {
        name: 'classic_compact_wedge_supercar',
        positiveKeywords: [
          'angular wedge', 'compact wedge supercar', 'cab-forward v10', 'low slung supercar', 'wedge supercar',
          'mid-engine v10 coupe', 'compact mid-engine wedge', 'compact mid-engine wedge proportions',
          'sharply angled rear end'
        ],
        incompatibleKeywords: ['front-engine gt', 'suv', 'sedan']
      }
    }
  },

  // ── LAMBORGHINI HURACÁN (LP 610-4) ──
  {
    vehicleId: 'lamborghini-huracan-lp610-4',
    make: 'Lamborghini',
    model: 'Huracán LP 610-4',
    generation: 'Huracán',
    proportionsDescription: 'Modern mid-engine V10 supercar featuring signature dual Y-shaped LED daytime running lights and hexagonal styling',
    confusableWith: ['lamborghini-gallardo', 'lamborghini-huracan-evo', 'lamborghini-huracan-sto'],
    traits: {
      headlight_shape: {
        name: 'dual_y_shaped_led_drl',
        positiveKeywords: [
          'y-shaped led', 'y-shaped daytime', 'y-shaped drl', 'y-signature', 'dual y led','slanted full led headlights', 'sharp angular led drl',
          'triangles with a rounded edge', 'triangular headlights', 'triangular lamps', 'slanted triangular headlights',
          'triangular front lamps', 'lamps are shaped like triangles'
        ],
        incompatibleKeywords: [
          'upright trapezoidal lens', 'vertical rectangular lens', 'round bug eye', 'fried egg',
          'trapezoidal headlight', 'upright trapezoidal headlights', 'vertical bi-xenon',
          'round headlights', 'round headlamps', 'two round headlights', 'two round headlights with a black trim',
          'rectangular headlights', 'two rectangular headlights'
        ]
      },
      front_intake_grille: {
        name: 'hexagonal_sculpted_front_intake',
        positiveKeywords: ['hexagonal intake', 'sharp angular front splitter', 'aerodynamic front nostrils', 'hexagonal mesh'],
        incompatibleKeywords: [
          'dual rectangular front intakes', 'twin rectangular front intakes', 'twin kidney', 'singleframe',
          'rectangular front intakes', 'dual rectangular lower front intakes', 'twin rectangular intake', 'dual rectangular intakes',
          'y-shaped winglet', 'y-winglet', 'evo front bumper', 'ypsilon intake', 'y-shaped front winglets', 'front bumper y-winglets',
          'front bumper with integrated aerodynamic ypsilon winglets', 'aerodynamic winglets', 'triangular winglets', 'y-shaped lower air intakes',
          'y-shaped air intakes', 'distinctive y shape', 'distinctive "y" shape',
          'vertical splitter', 'vertical splitter in front bumper', 'horizontal grille and a vertical splitter',
          'large opening with a horizontal grille and a vertical splitter', 'unique front grille design',
          'chrome surround', 'horizontal grille with a black surround and a chrome surround'
        ]
      },
      hood_geometry: {
        name: 'smooth_sloping_hood_central_creases',
        isGeneric: true,
        familySharedKeywords: ['smooth hood', 'sloping hood', 'unvented hood', 'clean luggage lid'],
        familySharedAlone: true,
        positiveKeywords: ['smooth hood', 'sloping hood', 'angular hood creases', 'unvented hood', 'hood with sharp lines', 'clean luggage lid'],
        incompatibleKeywords: ['hood air extractor nostrils', 'dual naca ducts', 'large hood scoop', 'carbon hood vents']
      },
      side_intake_type: {
        name: 'horizontal_lower_sill_and_shoulder_ducts',
        positiveKeywords: ['lower sill intake', 'shoulder intake scoop', 'hexagonal window cutline'],
        incompatibleKeywords: ['triangular side scoop', 'triple fender gills']
      },
      roofline_greenhouse: {
        name: 'fastback_wedge_hexagon_windows',
        familySharedKeywords: [
          'two-door convertible', 'two-door convertible with a sloping hood', 'convertible',
          'open-top spyder', 'spyder roofline', 'sloping fastback', 'glass engine cover'
        ],
        familySharedAlone: true,
        positiveKeywords: [
          'sloping fastback', 'hexagonal side glass', 'louvers or glass engine cover',
          'two-door convertible', 'two-door convertible with a sloping hood', 'convertible',
          'open-top spyder', 'spyder roofline'
        ],
        incompatibleKeywords: ['wraparound visor canopy', 'upright sedan']
      },
      rear_architecture_and_exhaust: {
        name: 'horizontal_y_taillights_quad_exhausts',
        positiveKeywords: ['horizontal y-shaped taillights', 'quad lower exhaust tips', 'high diffuser', 'hexagonal rear mesh'],
        incompatibleKeywords: ['tall vertical rectangular taillights', 'single center exhaust', 'elevated twin sports exhausts high bumper', 'twin exhaust flanking license plate']
      },
      proportions: {
        name: 'modern_hexagonal_wedge_supercar',
        positiveKeywords: ['hexagonal wedge', 'low slung supercar', 'cab forward v10'],
        incompatibleKeywords: ['front-engine gt', 'suv', 'sedan']
      }
    }
  },

  // ── LAMBORGHINI HURACÁN EVO (LP 640-4) ──
  {
    vehicleId: 'lamborghini-huracan-evo',
    make: 'Lamborghini',
    model: 'Huracán EVO',
    generation: 'Huracán',
    proportionsDescription: 'Mid-engine V10 supercar with Y-shaped front bumper winglets, elevated twin center exhausts flanking license plate, and integrated slotted rear spoiler',
    confusableWith: ['lamborghini-gallardo', 'lamborghini-huracan-lp610-4', 'lamborghini-huracan-sto'],
    traits: {
      headlight_shape: {
        name: 'dual_y_shaped_led_drl',
        positiveKeywords: [
          'y-shaped led', 'y-shaped daytime', 'y-shaped drl', 'y-signature', 'dual y led','slanted full led headlights', 'sharp angular led drl',
          'triangles with a rounded edge', 'triangular headlights', 'triangular lamps', 'slanted triangular headlights',
          'triangular front lamps', 'lamps are shaped like triangles'
        ],
        incompatibleKeywords: [
          'upright trapezoidal lens', 'vertical rectangular lens', 'round bug eye', 'fried egg',
          'trapezoidal headlight', 'upright trapezoidal headlights', 'vertical bi-xenon',
          'round headlights', 'round headlamps', 'two round headlights', 'two round headlights with a black trim'
        ]
      },
      front_intake_grille: {
        name: 'front_bumper_y_winglets_and_splitter',
        positiveKeywords: [
          'y-shaped winglet', 'y-winglet', 'evo front bumper', 'integrated front splitter with winglets', 'ypsilon intake',
          'aerodynamic front nostrils', 'front bumper y-winglets', 'y-shaped front winglets',
          'front bumper with integrated aerodynamic ypsilon winglets', 'aerodynamic winglets', 'triangular winglets',
          'y-shaped lower air intakes', 'y-shaped front intakes', 'distinctive y shape', 'distinctive "y" shape',
          'y-shaped air intakes', 'front bumper winglets', 'ypsilon winglets', 'y-shaped bumper',
          'vertical splitter', 'vertical splitter in front bumper', 'horizontal grille and a vertical splitter',
          'large opening with a horizontal grille and a vertical splitter', 'unique front grille design', 'vertical aerodynamic splitter'
        ],
        incompatibleKeywords: [
          'dual rectangular front intakes', 'twin rectangular front intakes', 'twin kidney', 'singleframe',
          'rectangular front intakes', 'dual rectangular lower front intakes', 'twin rectangular intake', 'dual rectangular intakes'
        ]
      },
      hood_geometry: {
        name: 'smooth_sloping_hood_central_creases',
        isGeneric: true,
        familySharedKeywords: ['smooth hood', 'sloping hood', 'unvented hood', 'clean luggage lid'],
        familySharedAlone: true,
        positiveKeywords: ['smooth hood', 'sloping hood', 'angular hood creases', 'unvented hood', 'hood with sharp lines', 'clean luggage lid'],
        incompatibleKeywords: ['hood air extractor nostrils', 'dual naca ducts', 'large hood scoop', 'carbon hood vents']
      },
      side_intake_type: {
        name: 'hexagonal_side_air_intakes_and_lower_sill',
        positiveKeywords: [
          'lower sill intake', 'shoulder intake scoop', 'hexagonal side intake', 'evo side intake',
          'side sill', 'side sill and', 'lower sill and'
        ],
        incompatibleKeywords: ['triangular side scoop', 'triple fender gills']
      },
      wing_and_spoiler_architecture: {
        name: 'integrated_slotted_rear_spoiler',
        positiveKeywords: [
          'slotted spoiler', 'integrated rear spoiler', 'evo ducktail', 'slotted ducktail', 'integrated aerodynamic spoiler',
          'small rear wing', 'small rear wing and a side sill', 'small spoiler'
        ],
        incompatibleKeywords: ['massive swan neck wing', 'tall fixed track wing', 'no rear spoiler']
      },
      rear_architecture_and_exhaust: {
        name: 'elevated_twin_sports_exhausts_high_bumper',
        positiveKeywords: ['elevated exhaust', 'high-mounted exhaust', 'twin exhaust flanking license plate', 'performante style exhaust', 'high exit twin exhaust', 'high diffuser'],
        incompatibleKeywords: [
          'quad lower exhaust tips', 'outer lower bumper exhaust', 'single center exhaust',
          'dual round exhaust pipes in lower rear bumper', 'tall vertical rectangular taillights', 'lower bumper exhaust'
        ]
      },
      roofline_greenhouse: {
        name: 'fastback_wedge_hexagon_windows',
        familySharedKeywords: [
          'two-door convertible', 'two-door convertible with a sloping hood', 'convertible',
          'open-top spyder', 'spyder roofline', 'sloping fastback', 'glass engine cover'
        ],
        familySharedAlone: true,
        positiveKeywords: [
          'sloping fastback', 'hexagonal side glass', 'louvers or glass engine cover',
          'two-door convertible', 'two-door convertible with a sloping hood', 'convertible',
          'open-top spyder', 'spyder roofline'
        ],
        incompatibleKeywords: ['wraparound visor canopy', 'upright sedan']
      },
      proportions: {
        name: 'modern_hexagonal_wedge_supercar',
        positiveKeywords: ['hexagonal wedge', 'low slung supercar', 'cab forward v10', 'huracan evo'],
        incompatibleKeywords: ['front-engine gt', 'suv', 'sedan']
      }
    }
  },

  // ── NISSAN SKYLINE GT-R (R34) ──
  {
    vehicleId: 'nissan-skyline-gtr-r34',
    make: 'Nissan',
    model: 'Skyline GT-R',
    generation: 'R34',
    proportionsDescription: 'Front-engine all-wheel-drive Japanese icon with rectangular xenon headlights, central front intercooler, and signature quad round taillights',
    confusableWith: ['nissan-gt-r-nismo-r35'],
    traits: {
      headlight_shape: {
        name: 'rectangular_xenon_cluster',
        positiveKeywords: ['rectangular headlight', 'horizontal block lens', 'r34 xenon lens', 'sharp rectangular cluster'],
        incompatibleKeywords: ['quad round projector', 'vertical slit', 'fried egg', 'crescent']
      },
      front_intake_grille: {
        name: 'horizontal_grille_with_central_intercooler_mouth',
        positiveKeywords: ['intercooler', 'front intercooler', 'exposed intercooler', 'gt-r badge', 'horizontal upper grille', 'wide lower bumper opening'],
        incompatibleKeywords: ['kidney grille', 'panamericana', 'singleframe', 'horizontal strakes']
      },
      roofline_greenhouse: {
        name: 'three_box_coupe_greenhouse',
        positiveKeywords: ['three-box coupe', 'upright windshield', 'coupe roofline', 'japanese sports coupe'],
        incompatibleKeywords: ['cab-forward mid-engine', 'wraparound visor canopy', 'flying buttress']
      },
      rear_architecture_and_exhaust: {
        name: 'signature_dual_round_taillights_pedestal_wing',
        positiveKeywords: ['twin round taillights', 'quad round taillights', 'circular taillights', 'pedestal rear wing', 'single large canon exhaust', 'large bore exhaust'],
        incompatibleKeywords: ['full width strakes', 'vertical taillights', 'triple central exhaust']
      },
      proportions: {
        name: 'front_engine_muscular_jdm_coupe',
        positiveKeywords: ['front-engine coupe', 'blistered rear fenders', 'muscular rear quarters', 'japanese performance coupe'],
        incompatibleKeywords: ['cab-forward mid-engine', 'extreme wedge', 'suv']
      }
    }
  },

  // ── HONDA INTEGRA TYPE R (DC2) ──
  {
    vehicleId: 'honda-integra-type-r-dc2',
    make: 'Honda',
    model: 'Integra Type R',
    generation: 'DC2',
    proportionsDescription: 'Lightweight front-engine front-wheel-drive sports coupe with signature high rear pedestal wing, slim nose, and red Honda badge',
    confusableWith: [],
    traits: {
      headlight_shape: {
        name: 'quad_round_projector_or_slim_horizontal',
        positiveKeywords: ['four round headlights', 'quad round projector', 'bug eye round projector', 'slim horizontal headlights', 'dc2 headlights'],
        incompatibleKeywords: ['twin kidney', 'fried egg', 'crescent', 'vertical slit']
      },
      front_intake_grille: {
        name: 'slim_front_intake_with_red_h_badge',
        positiveKeywords: ['red h badge', 'red honda emblem', 'slim front bumper opening', 'front lip spoiler', 'integra front bumper'],
        incompatibleKeywords: ['large exposed intercooler', 'kidney grille', 'panamericana']
      },
      roofline_greenhouse: {
        name: 'compact_liftback_coupe_greenhouse',
        positiveKeywords: ['liftback coupe', 'sloping rear hatch', 'thin pillars', 'compact japanese coupe'],
        incompatibleKeywords: ['cab-forward mid-engine', 'wraparound visor canopy']
      },
      rear_architecture_and_exhaust: {
        name: 'high_pedestal_rear_spoiler_and_horizontal_taillights',
        positiveKeywords: ['pedestal rear wing', 'high rear spoiler', 'horizontal wrap-around taillights', 'single exhaust tip', 'type r wing'],
        incompatibleKeywords: ['twin round taillights', 'quad round taillights', 'quad exhaust']
      },
      proportions: {
        name: 'front_engine_fwd_sports_coupe',
        positiveKeywords: ['front-engine coupe', 'long front overhang', 'compact lightweight coupe'],
        incompatibleKeywords: ['cab-forward mid-engine', 'widebody rear haunches', 'suv']
      }
    }
  },

  // ── TOYOTA GR SUPRA (A90) ──
  {
    vehicleId: 'toyota-gr-supra-a90',
    make: 'Toyota',
    model: 'GR Supra',
    generation: 'A90 (DB)',
    proportionsDescription: 'Front-engine rear-drive sports coupe with double-bubble roof, central pointed nose, wide rear haunches, and integrated ducktail',
    confusableWith: ['toyota-camry'],
    traits: {
      headlight_shape: {
        name: 'swept_back_six_lens_led_with_drl_hook',
        positiveKeywords: [
          'six-lens led', 'downward drl hook', 'swept-back led headlights', 'slender three-projector', 'supra headlights',
          'horizontal led strip', 'swept-back headlights', 'angular led', 'projector headlights', 'horizontal led', 'led strip',
          'slender led', 'horizontal headlight'
        ],
        incompatibleKeywords: ['round bug eye', 'fried egg', 'vertical slit', 'rectangular block', 'rectangular halogen']
      },
      front_intake_grille: {
        name: 'central_pointed_f1_nose_tripartite_intake',
        positiveKeywords: [
          'central pointed nose', 'tripartite intake', 'three lower intakes', 'f1 style nose', 'gr supra front bumper',
          'trapezoidal grille', 'dark carbon blade', 'front splitter with winglets', 'front splitter and side air intakes',
          'prominent lip', 'splitter', 'front splitter', 'carbon blade', 'lower front lip', 'winglets at the outer corners'
        ],
        incompatibleKeywords: ['kidney grille', 'singleframe', 'panamericana', 'large central oval', 'chrome slatted grille']
      },
      roofline_greenhouse: {
        name: 'double_bubble_aerodynamic_roof',
        positiveKeywords: [
          'double-bubble', 'double bubble roof', 'sloping rear hatch', 'compact two-seat cabin',
          'two-door coupe', 'sloping roofline', 'coupe', 'fastback'
        ],
        incompatibleKeywords: ['canvas soft top', 'wraparound visor canopy', 'convertible roof', 'upright three-box sedan', 'tall glasshouse']
      },
      side_intake_type: {
        name: 'door_and_rear_quarter_sculpted_accent_ducts',
        positiveKeywords: ['door accent vent', 'sculpted door crease', 'rear haunch flare', 'muscular rear arches'],
        incompatibleKeywords: ['triple front fender gills only', 'large open side radiator scoop']
      },
      rear_architecture_and_exhaust: {
        name: 'integrated_ducktail_dual_circular_exhausts',
        positiveKeywords: ['integrated ducktail spoiler', 'ducktail spoiler', 'dual circular exhaust', 'central f1-style reverse light', 'slender curved led taillights'],
        incompatibleKeywords: ['quad round taillights', 'top-exit exhaust', 'horizontal rear strakes', 'vertical rectangular taillights']
      },
      proportions: {
        name: 'front_engine_short_wheelbase_widebody_coupe',
        positiveKeywords: [
          'long hood short rear deck', 'front-engine rear-wheel drive', 'golden ratio 1.55 wheelbase', 'wide rear haunches',
          'two-door coupe', 'sports car', 'long curved hood', 'sloping roofline and a long', 'front-engine sports car'
        ],
        incompatibleKeywords: ['cab-forward mid-engine', 'suv', 'sedan', 'upright sedan', 'commercial taxi']
      }
    }
  },

  // ── TOYOTA CAMRY (XV70) ──
  {
    vehicleId: 'toyota-camry',
    make: 'Toyota',
    model: 'Camry',
    generation: 'XV70',
    proportionsDescription: 'Mid-size front-engine four-door passenger sedan with wide lower bumper grille, swept-back headlights, and formal sedan roofline',
    confusableWith: ['toyota-gr-supra-a90', 'toyota-crown-comfort-taxi'],
    traits: {
      headlight_shape: {
        name: 'swept_back_slender_led_headlights',
        positiveKeywords: ['swept-back headlights', 'swept back headlights', 'slender headlights', 'led headlights', 'projector beam'],
        incompatibleKeywords: ['round bug eye', 'fried egg', 'pop-up']
      },
      front_intake_grille: {
        name: 'wide_lower_bumper_grille_catamaran_accent',
        positiveKeywords: ['wide lower grille', 'wide lower bumper grille', 'trapezoidal lower grille', 'horizontal slatted lower air dam'],
        incompatibleKeywords: ['kidney grille', 'singleframe', 'panamericana', 'spindle grille']
      },
      roofline_greenhouse: {
        name: 'formal_four_door_sedan_greenhouse',
        positiveKeywords: ['sedan roofline', 'four-door sedan', 'four-door', 'fixed steel roof', 'sedan'],
        incompatibleKeywords: ['canvas soft top', 'wraparound visor canopy', 'convertible roof', 'spider', 'targa', 'two-door coupe']
      },
      rear_architecture_and_exhaust: {
        name: 'horizontal_sedan_taillights',
        positiveKeywords: ['horizontal sedan taillights', 'wrap-around taillights', 'dual exhaust outlets'],
        incompatibleKeywords: ['quad round taillights', 'top-exit exhaust', 'horizontal rear strakes', 'swan neck wing']
      },
      proportions: {
        name: 'front_engine_four_door_passenger_sedan',
        positiveKeywords: ['four-door sedan', 'sedan', 'mid-size sedan', 'three-box sedan', 'front-wheel drive proportions'],
        incompatibleKeywords: ['cab-forward mid-engine', 'low slung supercar', 'two-seat sports coupe', 'open-top spider']
      }
    }
  },

  // ── ASTON MARTIN DBS (2007–2012 VH PLATFORM) ──
  {
    vehicleId: 'aston-martin-dbs',
    make: 'Aston Martin',
    model: 'DBS',
    generation: '2007–2012',
    proportionsDescription: 'Flagship V12 grand tourer (2007–2012) with 5-bar horizontal slatted aluminum grille, carbon front splitter, dual elongated hood cooling vents, horizontal carbon side strakes with clear LED repeaters, and carbon rear diffuser with dual round exhausts',
    confusableWith: ['aston-martin-db9', 'aston-martin-db7', 'aston-martin-db4', 'aston-martin-vanquish', 'aston-martin-vantage', 'aston-martin-dbs-superleggera'],
    traits: {
      headlight_shape: {
        name: 'elongated_swept_back_bi_xenon_headlights',
        positiveKeywords: ['swept-back headlight', 'swept-back bi-xenon', 'elongated headlight', 'bi-xenon projector', 'teardrop swept back', 'clear headlight lens', 'rectangular in shape', 'led daytime running light strip', 'led strip along the bottom edge'],
        incompatibleKeywords: ['round headlamp under glass', 'upright round headlamp', 'freestanding round lamp', 'trapezoidal lens', 'fried egg', 'split headlight']
      },
      front_intake_grille: {
        name: 'slatted_aluminum_grille_with_carbon_splitter',
        positiveKeywords: [
          'slatted aluminum grille', 'horizontal slats', 'slatted grille', 'aluminum grille',
          'inverted trapezoid grille', '5-bar grille', '5-vane grille', 'carbon front splitter',
          'carbon fiber front splitter', 'lower carbon splitter', 'carbon splitter',
          'lower mesh intake with splitter', 'horizontal grille', 'horizontal grille with vertical slats',
          'grille with vertical slats', 'grille with slats', 'horizontal grille with slats',
          'flanked by two air intakes', 'front splitter', 'lower splitter', 'prominent splitter', 'splitter and side strakes'
        ],
        incompatibleKeywords: ['massive black honeycomb grille', 'massive open mouth', 'twin kidney', 'panamericana', 'vertical waterfall grille', 'wire mesh oval grille']
      },
      hood_geometry: {
        name: 'sculpted_hood_with_dual_louvered_cooling_vents',
        positiveKeywords: [
          'hood vents', 'dual hood vents', 'dual cooling vents', 'extractor strakes', 'louvers',
          'vented bonnet', 'carbon hood vents', 'elongated cooling slots', 'hood louvers',
          'louvered cooling vents', 'dual elongated hood', 'two prominent vents', 'vents on either side',
          'hood has two prominent vents', 'cooling vents on the hood', 'bonnet vents',
          'vents on either side of the center crease', 'two vents on either side'
        ],
        incompatibleKeywords: ['smooth hood without vents', 'clean hood without vents', 'flat smooth luggage lid']
      },
      fender_architecture: {
        name: 'horizontal_carbon_side_strake_with_led',
        positiveKeywords: [
          'side strake', 'carbon side strake', 'horizontal strake', 'fender strake with indicator',
          'metal strake on fender', 'recessed fender channel', 'side fender strake',
          'side strakes', 'pair of raised panels', 'side strakes on the front bumper'
        ],
        incompatibleKeywords: ['curlicue vent', 'fender louvers']
      },
      wing_and_spoiler_architecture: {
        name: 'integrated_carbon_decklid_lip_spoiler',
        positiveKeywords: ['carbon lip spoiler', 'integrated decklid spoiler', 'carbon lip', 'subtle bootlid spoiler'],
        incompatibleKeywords: ['massive swan neck wing', 'tall fixed track wing']
      },
      rear_architecture_and_exhaust: {
        name: 'dual_round_exhaust_in_carbon_diffuser',
        positiveKeywords: ['dual exhaust', 'dual round exhaust', 'carbon diffuser', 'clear taillights', 'white taillights', 'swan-neck taillights', 'clear lens taillights'],
        incompatibleKeywords: ['quad exhaust tailpipes', 'central twin round pipes', 'triple central exhaust']
      },
      proportions: {
        name: 'muscular_v12_grand_tourer',
        positiveKeywords: ['long hood short deck', 'muscular rear haunches', 'super gt proportions', 'wide aggressive stance', 'swan wing doors'],
        incompatibleKeywords: ['mid-engine cab forward', 'sedan proportions', 'suv']
      }
    }
  },

  // ── ASTON MARTIN DBS SUPERLEGGERA (2018–2024) ──
  {
    vehicleId: 'aston-martin-dbs-superleggera',
    make: 'Aston Martin',
    model: 'DBS Superleggera',
    generation: 'DBS Superleggera',
    proportionsDescription: 'Modern flagship twin-turbo V12 super GT (2018–2024) with massive black hexagonal open-mouth honeycomb grille, curlicue fender extractors, Aeroblade II, and quad exhaust pipes',
    confusableWith: ['aston-martin-dbs', 'aston-martin-db9', 'aston-martin-vanquish', 'aston-martin-vantage'],
    traits: {
      headlight_shape: {
        name: 'elongated_swept_back_led_cluster',
        positiveKeywords: ['swept-back led', 'elongated headlight', 'teardrop swept back', 'modern led cluster', 'dbs headlights'],
        incompatibleKeywords: ['round headlamp', 'trapezoidal lens', 'fried egg']
      },
      front_intake_grille: {
        name: 'massive_black_hexagonal_honeycomb_mouth',
        positiveKeywords: ['massive front grille', 'enlarged grille', 'honeycomb grille', 'inverted trapezoid grille', 'black hexagonal open mouth', 'wide open grille', 'aggressive front mouth'],
        incompatibleKeywords: ['slatted aluminum grille', 'horizontal slats', 'small oval mouth', 'twin kidney', '5-bar grille']
      },
      hood_geometry: {
        name: 'deeply_sculpted_bonnet_with_carbon_extractors',
        positiveKeywords: ['carbon hood strakes', 'hood vents', 'extractor strakes', 'sculpted bonnet', 'dual hood vents', 'dbs hood'],
        incompatibleKeywords: ['smooth hood without vents', 'flat smooth luggage lid']
      },
      fender_architecture: {
        name: 'curlicue_front_fender_air_extractors',
        positiveKeywords: ['curlicue vent', 'side strake extractor', 'fender air extractor', 'deep fender cutout behind wheel'],
        incompatibleKeywords: ['unvented front fenders', 'triple round gills']
      },
      wing_and_spoiler_architecture: {
        name: 'aeroblade_ii_carbon_spoiler',
        positiveKeywords: ['aeroblade', 'carbon lip spoiler', 'integrated decklid spoiler', 'carbon aeroblade'],
        incompatibleKeywords: ['massive swan neck wing', 'tall fixed track wing']
      },
      rear_architecture_and_exhaust: {
        name: 'quad_exhaust_tailpipes_double_diffuser',
        positiveKeywords: ['quad exhaust', 'double diffuser', 'deep carbon diffuser', 'slim horizontal blade taillights', 'blade taillight'],
        incompatibleKeywords: ['dual round exhaust tips in bumper', 'central twin round pipes']
      },
      proportions: {
        name: 'muscular_front_engine_v12_super_gt',
        positiveKeywords: ['long hood short deck', 'muscular rear haunches', 'super gt proportions', 'wide aggressive stance'],
        incompatibleKeywords: ['mid-engine cab forward', 'sedan proportions']
      }
    }
  },

  // ── ASTON MARTIN DB9 ──
  {
    vehicleId: 'aston-martin-db9',
    make: 'Aston Martin',
    model: 'DB9',
    generation: 'VH',
    proportionsDescription: 'Classic elegant grand tourer with slatted aluminum inverted-trapezoid grille, horizontal fender strake, clean bonnet without prominent cooling extractors, and dual round exhausts',
    confusableWith: ['aston-martin-dbs', 'aston-martin-db7', 'aston-martin-db4', 'aston-martin-vanquish', 'aston-martin-vantage', 'aston-martin-dbs-superleggera'],
    traits: {
      headlight_shape: {
        name: 'sweeping_elongated_bi_xenon_lenses',
        positiveKeywords: ['sweeping headlight', 'elongated lens', 'flowing headlight', 'bi-xenon projector'],
        incompatibleKeywords: ['round headlamp under glass', 'vertical slit', 'fried egg']
      },
      front_intake_grille: {
        name: 'classic_horizontal_slatted_aluminum_grille',
        positiveKeywords: ['slatted grille', 'horizontal slats', 'aluminum slatted grille', 'classic aston martin grille', '5-vane grille', 'traditional inverted trapezoid'],
        incompatibleKeywords: ['massive black honeycomb grille', 'massive open mouth', 'enlarged honeycomb', 'twin kidney']
      },
      hood_geometry: {
        name: 'clean_bonnet_without_prominent_extractors',
        positiveKeywords: ['clean hood', 'clean bonnet', 'subtle hood creases', 'unvented hood', 'smooth bonnet'],
        incompatibleKeywords: [
          'carbon hood strakes', 'dual nostrils', 'nostrils', 'prominent hood louvers',
          'hood air extractors', 'dual elongated vents', 'dual elongated hood', 'louvered cooling vents',
          'hood vents', 'dual hood vents', 'cooling vents', 'two prominent vents', 'vents on either side',
          'bonnet vents', 'cooling vents on the hood'
        ]
      },
      fender_architecture: {
        name: 'horizontal_side_strake_with_led_indicator',
        positiveKeywords: ['side strake', 'horizontal strake', 'fender strake with indicator', 'metal strake on fender'],
        incompatibleKeywords: ['curlicue vent', 'fender louvers']
      },
      rear_architecture_and_exhaust: {
        name: 'dual_round_exhaust_tips_integrated_bumper',
        positiveKeywords: ['dual exhaust', 'dual round exhaust', 'clear swan-neck taillights', 'swan-neck taillights', 'c-shaped taillights'],
        incompatibleKeywords: ['quad exhaust tailpipes', 'double diffuser', 'deep carbon diffuser']
      },
      proportions: {
        name: 'timeless_grand_tourer_coupe_flyline',
        positiveKeywords: ['long hood', 'short rear deck', 'swan wing doors', 'grand tourer proportions', 'flowing roofline'],
        incompatibleKeywords: ['mid-engine cab forward', 'sedan']
      }
    }
  },

  // ── ASTON MARTIN DB7 ──
  {
    vehicleId: 'aston-martin-db7',
    make: 'Aston Martin',
    model: 'DB7',
    generation: 'NP',
    proportionsDescription: '1990s Ian Callum design with rounded mouth grille, glass-covered round headlights, and soft curved fastback',
    confusableWith: ['aston-martin-dbs', 'aston-martin-db9', 'aston-martin-db4', 'aston-martin-vanquish', 'aston-martin-vantage'],
    traits: {
      headlight_shape: {
        name: 'rounded_headlamps_under_aerodynamic_glass',
        positiveKeywords: ['glass-covered headlight', 'round headlights under glass', 'separate round fog lights', '90s composite headlight'],
        incompatibleKeywords: ['sharp angular led', 'swept-back led', 'elongated modern led', 'bi-xenon', 'swept-back bi-xenon']
      },
      front_intake_grille: {
        name: 'rounded_oval_mouth_mesh_grille',
        positiveKeywords: ['rounded mouth grille', 'oval mouth', 'classic oval grille', 'chrome surround oval', 'mesh mouth grille'],
        incompatibleKeywords: ['massive black honeycomb', 'sharp inverted trapezoid', 'twin kidney', 'slatted aluminum grille', '5-bar grille', 'horizontal grille with vertical slats', 'horizontal grille with slats']
      },
      hood_geometry: {
        name: 'smooth_curved_bonnet_with_power_bulge',
        positiveKeywords: ['smooth curved bonnet', 'power bulge', 'classic curved hood'],
        incompatibleKeywords: ['carbon hood strakes', 'dual nostrils', 'deep extractor vents', 'louvered cooling vents', 'hood vents', 'dual hood vents', 'two prominent vents', 'vents on either side', 'bonnet vents']
      },
      fender_architecture: {
        name: 'classic_side_flute_vent',
        positiveKeywords: ['side flute', 'classic fender vent', 'small side strake'],
        incompatibleKeywords: ['curlicue vent', 'fender louvers']
      },
      rear_architecture_and_exhaust: {
        name: 'rounded_wraparound_taillights_dual_exhaust',
        positiveKeywords: ['wraparound taillights', '90s taillight clusters', 'dual exhaust tips'],
        incompatibleKeywords: ['slim horizontal blade taillights', 'quad exhaust with double diffuser']
      },
      proportions: {
        name: '1990s_curved_grand_tourer',
        positiveKeywords: ['90s grand tourer', 'softer rounded edges', 'curved fastback'],
        incompatibleKeywords: ['sharp aggressive creases', 'widebody track']
      }
    }
  },

  // ── ASTON MARTIN DB4 ──
  {
    vehicleId: 'aston-martin-db4',
    make: 'Aston Martin',
    model: 'DB4',
    generation: 'Series I–V',
    proportionsDescription: '1950s/1960s British classic with upright covered round headlights, tall polished slatted eggcrate grille, wire wheels, and chrome bumpers',
    confusableWith: ['aston-martin-dbs', 'aston-martin-db9', 'aston-martin-db7', 'aston-martin-vanquish', 'aston-martin-vantage'],
    traits: {
      headlight_shape: {
        name: 'upright_round_headlights_under_sloping_glass',
        positiveKeywords: ['covered round headlights', 'classic round lamps', 'upright round headlamps', 'vintage round headlamps', 'covered circular lamps'],
        incompatibleKeywords: ['swept-back led', 'elongated bi-xenon', 'modern led cluster', 'sharp angular headlight', 'swept-back bi-xenon']
      },
      front_intake_grille: {
        name: 'tall_slatted_chrome_eggcrate_grille',
        positiveKeywords: ['tall slatted grille', 'chrome eggcrate grille', 'classic tall grille', 'polished aluminum vertical slats', 'vintage aston martin grille'],
        incompatibleKeywords: [
          'low wide inverted trapezoid', 'massive black honeycomb', 'carbon front splitter',
          'modern bumper intake', 'horizontal grille', 'bumper air intakes', 'air intakes on either side', 'modern lower intake'
        ]
      },
      hood_geometry: {
        name: 'curved_hood_with_hood_scoop',
        positiveKeywords: ['curved hood scoop', 'intake scoop on hood', 'vintage bonnet scoop'],
        incompatibleKeywords: ['carbon hood strakes', 'dual modern cooling vents', 'deep carbon extractors', 'louvered cooling vents', 'two prominent vents', 'vents on either side']
      },
      fender_architecture: {
        name: 'flowing_vintage_fenders_with_wire_wheels',
        positiveKeywords: ['wire wheels', 'knock-off wire wheels', 'classic chrome mirror', 'flowing vintage fenders'],
        incompatibleKeywords: ['modern carbon strake', 'curlicue vent', 'fender louvers']
      },
      rear_architecture_and_exhaust: {
        name: 'upright_vertical_cat_ear_taillights_chrome_bumper',
        positiveKeywords: ['chrome bumper', 'vertical taillights', 'cat ear taillights', 'small round taillight pods'],
        incompatibleKeywords: ['swan-neck taillights', 'clear led lens', 'carbon diffuser', 'quad exhaust']
      },
      proportions: {
        name: '1960s_carrozzeria_touring_superleggera_classic',
        positiveKeywords: ['1960s classic', 'vintage grand tourer', 'compact classic proportions', 'thin pillars', 'chrome window surround'],
        incompatibleKeywords: [
          'modern supercar', 'widebody track', 'carbon aerodynamic bodywork',
          'sloping roofline and short rear deck', 'modern sports coupe', 'super gt', 'low-slung modern'
        ]
      }
    }
  },

  // ── ASTON MARTIN VANQUISH ──
  {
    vehicleId: 'aston-martin-vanquish',
    make: 'Aston Martin',
    model: 'Vanquish',
    generation: 'VH / Carbon Body',
    proportionsDescription: 'Flagship V12 GT with full carbon fiber bodywork, elongated swept headlights with integrated LED strakes, hollow Aeroblade spoiler, and deep front carbon aero splitter',
    confusableWith: ['aston-martin-dbs', 'aston-martin-db9', 'aston-martin-db7', 'aston-martin-db4', 'aston-martin-vantage', 'aston-martin-dbs-superleggera'],
    traits: {
      headlight_shape: {
        name: 'elongated_headlights_with_integrated_led_strakes',
        positiveKeywords: ['swept-back headlights', 'elongated headlight', 'integrated led strake', 'bi-xenon projector'],
        incompatibleKeywords: ['round headlamp', 'trapezoidal lens']
      },
      front_intake_grille: {
        name: 'inverted_trapezoid_grille_with_prominent_carbon_splitter',
        positiveKeywords: ['slatted grille', 'carbon front splitter', 'inverted trapezoid grille', 'prominent front splitter with endplates', 'wide lower carbon air dam'],
        incompatibleKeywords: ['massive black honeycomb grille', 'massive open mouth', 'twin kidney']
      },
      hood_geometry: {
        name: 'sculpted_bonnet_with_elongated_strakes',
        positiveKeywords: ['hood vents', 'elongated hood vents', 'sculpted bonnet', 'dual strakes'],
        incompatibleKeywords: ['smooth hood without vents']
      },
      fender_architecture: {
        name: 'extended_carbon_side_strake',
        positiveKeywords: ['extended side strake', 'carbon side strake', 'long fender strake', 'strake running into door'],
        incompatibleKeywords: ['curlicue vent']
      },
      wing_and_spoiler_architecture: {
        name: 'hollow_carbon_aeroblade_integrated_spoiler',
        positiveKeywords: ['hollow aeroblade', 'integrated carbon rear spoiler', 'aeroblade spoiler', 'hollow decklid spoiler'],
        incompatibleKeywords: ['massive swan neck wing', 'subtle decklid lip without channel']
      },
      rear_architecture_and_exhaust: {
        name: 'light_blade_taillights_dual_exhaust_diffuser',
        positiveKeywords: ['light blade taillights', 'blade taillights', 'dual round exhaust', 'carbon rear diffuser'],
        incompatibleKeywords: ['quad exhaust tailpipes']
      },
      proportions: {
        name: 'wide_sculpted_carbon_super_gt',
        positiveKeywords: ['carbon body', 'super gt proportions', 'muscular haunches', 'long hood short deck'],
        incompatibleKeywords: ['mid-engine cab forward', 'sedan']
      }
    }
  },

  // ── ASTON MARTIN VANTAGE ──
  {
    vehicleId: 'aston-martin-vantage',
    make: 'Aston Martin',
    model: 'Vantage',
    generation: 'VH Generation (V8/V12)',
    proportionsDescription: 'Compact 2-seat sports car with shorter wheelbase, pronounced ducktail rear decklid, horizontal side strake, and dual round exhausts',
    confusableWith: ['aston-martin-dbs', 'aston-martin-db9', 'aston-martin-db7', 'aston-martin-db4', 'aston-martin-vanquish', 'aston-martin-dbs-superleggera'],
    traits: {
      headlight_shape: {
        name: 'compact_swept_bi_xenon_headlights',
        positiveKeywords: ['swept-back headlights', 'compact projector headlights', 'bi-xenon headlights'],
        incompatibleKeywords: ['round headlamp', 'fried egg']
      },
      front_intake_grille: {
        name: 'compact_slatted_inverted_trapezoid_grille',
        positiveKeywords: ['slatted grille', 'horizontal slats', 'compact aston martin grille', 'inverted trapezoid grille'],
        incompatibleKeywords: ['massive black honeycomb open mouth', 'tall chrome eggcrate']
      },
      hood_geometry: {
        name: 'compact_bonnet_with_optional_dual_vents',
        positiveKeywords: ['compact hood', 'sculpted bonnet', 'dual hood vents'],
        incompatibleKeywords: ['massive carbon extractors']
      },
      fender_architecture: {
        name: 'compact_horizontal_side_strake',
        positiveKeywords: ['side strake', 'horizontal fender strake', 'short fender strake'],
        incompatibleKeywords: ['curlicue vent']
      },
      wing_and_spoiler_architecture: {
        name: 'pronounced_integrated_ducktail_decklid',
        positiveKeywords: ['ducktail', 'ducktail spoiler', 'upturned rear decklid', 'integrated ducktail lip'],
        incompatibleKeywords: ['aeroblade', 'towering swan-neck wing']
      },
      rear_architecture_and_exhaust: {
        name: 'dual_round_exhaust_tips_compact_rear',
        positiveKeywords: ['dual exhaust', 'dual round exhaust', 'clear taillights', 'swan-neck taillights'],
        incompatibleKeywords: ['quad exhaust tailpipes']
      },
      proportions: {
        name: 'compact_two_seat_sports_coupe',
        positiveKeywords: ['compact sports coupe', 'short wheelbase', 'two-seater proportions', 'muscular compact haunches'],
        incompatibleKeywords: ['2+2 grand tourer long wheelbase', 'flagship gt length', 'mid-engine cab forward']
      }
    }
  },

  // ── MERCEDES-BENZ S-CLASS (W223) ──
  {
    vehicleId: 'mercedes-s-class-w223',
    make: 'Mercedes-Benz',
    model: 'S-Class',
    generation: 'W223',
    proportionsDescription: 'Flagship executive full-size luxury sedan with three horizontal twin-slat chrome grille, flush pop-out door handles, and triangular LED taillights',
    confusableWith: ['mercedes-maybach-s-class'],
    traits: {
      headlight_shape: {
        name: 'digital_light_led_with_eyebrow_drl',
        positiveKeywords: ['digital light', 'single eyebrow drl', 'multibeam led', 'three-dot led', 'sleek horizontal headlight'],
        incompatibleKeywords: ['split headlights', 'two-tier headlights', 'swarovski crystal drl', 'vertical slit']
      },
      front_intake_grille: {
        name: 'horizontal_twin_chrome_slats_with_radar_shield',
        positiveKeywords: ['three chrome slats', 'horizontal chrome slats', 'radar shield', 'upright three-pointed star', 's-class chrome grille', 'classic mercedes grille'],
        incompatibleKeywords: ['vertical pinstripe grille', 'maybach vertical slats', 'giant double kidney', 'panamericana vertical slats']
      },
      door_architecture: {
        name: 'flush_fitting_motorized_pop_out_handles',
        positiveKeywords: ['flush door handles', 'pop-out handles', 'retractable door handles', 'smooth door surface'],
        incompatibleKeywords: ['conventional pull handles', 'butterfly door', 'swan wing door']
      },
      roofline_greenhouse: {
        name: 'flagship_three_box_executive_sedan',
        positiveKeywords: ['executive sedan', 'three-box sedan', 'long rear passenger doors', 'standard c-pillar', 'generous greenhouse'],
        incompatibleKeywords: ['two-tone upper paint divider', 'maybach c-pillar fixed window', 'coupe flyline', 'hatchback']
      },
      rear_architecture_and_exhaust: {
        name: 'triangular_horizontal_led_taillights',
        positiveKeywords: ['two-piece triangular taillights', 'horizontal led taillights', 'chrome trim connecting taillights', 'integrated dual chrome exhaust'],
        incompatibleKeywords: ['full width strakes', 'quad circular titanium exhaust', 'round taillights']
      },
      proportions: {
        name: 'full_size_executive_luxury_sedan',
        positiveKeywords: ['flagship sedan', 'long wheelbase sedan', 'executive luxury stance', 'stately profile'],
        incompatibleKeywords: ['compact roadster', 'mid-engine supercar', 'monolithic giant upright kidney']
      }
    }
  },

  // ── MERCEDES-MAYBACH S-CLASS (Z223) ──
  {
    vehicleId: 'mercedes-maybach-s-class',
    make: 'Mercedes-Benz',
    model: 'Maybach S-Class',
    generation: 'Z223',
    proportionsDescription: 'Ultra-luxury limousine with vertical chrome pinstripe Maybach grille, dedicated C-pillar quarter window with double-M emblem, and optional two-tone finish',
    confusableWith: ['mercedes-s-class-w223'],
    traits: {
      headlight_shape: {
        name: 'digital_light_led_high_resolution',
        positiveKeywords: ['digital light', 'multibeam led', 'sleek horizontal headlight', 'eyebrow drl'],
        incompatibleKeywords: ['split headlights', 'two-tier headlights']
      },
      front_intake_grille: {
        name: 'maybach_vertical_chrome_pinstripe_grille',
        positiveKeywords: ['maybach grille', 'vertical chrome pinstripes', 'vertical slats with maybach lettering', 'fine vertical chrome', 'maybach front grille'],
        incompatibleKeywords: ['horizontal twin chrome slats', 'standard s-class grille', 'giant double kidney', 'honeycomb']
      },
      roofline_greenhouse: {
        name: 'extended_limousine_with_c_pillar_quarter_window',
        positiveKeywords: ['maybach c-pillar', 'fixed c-pillar quarter window', 'double-m emblem', 'maybach logo on c-pillar', 'extended rear door', 'ultra-long wheelbase'],
        incompatibleKeywords: ['standard sedan c-pillar without quarter window', 'coupe', 'roadster']
      },
      door_architecture: {
        name: 'two_tone_paint_finish_and_chrome_b_pillar',
        positiveKeywords: ['two-tone paint', 'two-tone finish', 'chrome b-pillar', 'flush door handles'],
        incompatibleKeywords: ['sports livery', 'carbon race doors']
      },
      rear_architecture_and_exhaust: {
        name: 'maybach_divided_exhaust_trim',
        positiveKeywords: ['maybach exhaust trim', 'horizontal divider in exhaust', 'chrome rear strip', 'triangular taillights'],
        incompatibleKeywords: ['central exhaust', 'quad round race exhaust']
      },
      proportions: {
        name: 'ultra_long_wheelbase_presidential_limousine',
        positiveKeywords: ['maybach limousine', 'ultra-luxury long wheelbase', 'presidential proportions', 'extended passenger cabin'],
        incompatibleKeywords: ['standard wheelbase', 'sports car', 'suv']
      }
    }
  },

  // ── BMW 7 SERIES (G70) ──
  {
    vehicleId: 'bmw-7-series-g70',
    make: 'BMW',
    model: '7 Series',
    generation: 'G70',
    proportionsDescription: 'Towering monolithic luxury sedan with two-tier split headlights featuring Swarovski crystal DRLs and massive upright illuminated double kidney grille',
    confusableWith: ['bmw-m5-cs-f90'],
    traits: {
      headlight_shape: {
        name: 'two_tier_split_headlights_with_crystal_drl',
        positiveKeywords: ['split headlight', 'two-tier headlight', 'slim upper drl', 'swarovski crystal drl', 'upper led strip', 'dark recessed lower headlight', 'split lighting'],
        incompatibleKeywords: ['single piece headlight', 'round bug eye', 'fried egg', 'horizontal twin chrome slats']
      },
      front_intake_grille: {
        name: 'monolithic_oversized_upright_double_kidney_grille',
        positiveKeywords: ['oversized kidney grille', 'massive double kidney', 'upright kidney', 'illuminated kidney', 'iconic glow', 'giant vertical kidney', 'monolithic front grille'],
        incompatibleKeywords: ['three horizontal chrome slats', 'maybach vertical pinstripe', 'singleframe', 'horizontal low mouth']
      },
      roofline_greenhouse: {
        name: 'monolithic_upright_executive_roofline',
        positiveKeywords: ['upright executive roofline', 'modern hofmeister kink', 'flush glass greenhouse', 'tall monolithic cabin'],
        incompatibleKeywords: ['coupe flyline', 'soft top', 'speedster haunches']
      },
      door_architecture: {
        name: 'flush_integrated_electronic_door_openers',
        positiveKeywords: ['flush door openers', 'electronic push button handles', 'automatic doors'],
        incompatibleKeywords: ['butterfly doors', 'vertical scissor doors']
      },
      rear_architecture_and_exhaust: {
        name: 'ultra_slim_horizontal_led_taillights_clean_apron',
        positiveKeywords: ['slim horizontal taillights', 'clean minimalist rear apron', 'hidden exhaust', 'concealed tailpipes'],
        incompatibleKeywords: ['triangular taillights', 'quad outer exhaust tips', 'central exhaust']
      },
      proportions: {
        name: 'towering_monolithic_full_size_executive_sedan',
        positiveKeywords: ['tall upright front fascia', 'blunt vertical nose', 'monolithic luxury sedan', 'high hoodline'],
        incompatibleKeywords: ['sloping sports car flyline', 'low slung supercar', 'two-seat roadster']
      }
    }
  },

// ── PORSCHE 911 TURBO S (992) ──
  {
    vehicleId: 'porsche-911-turbo-s-992',
    make: 'Porsche',
    model: '911 Turbo S',
    generation: '992',
    proportionsDescription: 'Widebody rear-engine supercar with rear fender intercooler scoops, active pneumatic front spoiler, extendable rear wing, and dark quad rectangular exhaust tips',
    confusableWith: ['porsche-911-turbo'],
    traits: {
      headlight_shape: {
        name: 'matrix_led_four_point_headlights',
        positiveKeywords: ['four-point led', '4-point led', 'matrix led', 'pdls plus', 'oval headlights', 'oval 911 headlights'],
        incompatibleKeywords: ['fried egg', 'horizontal slit', 'vertical slit', 'pop-up headlights']
      },
      side_intake_type: {
        name: 'rear_fender_intercooler_intakes',
        positiveKeywords: ['rear fender intake', 'intercooler intake', 'haunch air scoop', 'turbo side intake', 'rear quarter intake', 'fender scoop'],
        incompatibleKeywords: ['smooth rear haunch without intake', 'front fender gills only']
      },
      wing_and_spoiler_architecture: {
        name: 'active_variable_rear_wing',
        positiveKeywords: ['active rear wing', 'extendable rear wing', 'turbo rear wing', 'deployable spoiler with tilt'],
        incompatibleKeywords: ['swan-neck fixed giant wing', 'high fixed box wing']
      },
      rear_architecture_and_exhaust: {
        name: 'quad_rectangular_or_dual_oval_sport_exhaust',
        positiveKeywords: ['quad rectangular exhaust', 'black rectangular tailpipes', 'continuous led light bar', 'continuous taillight strip'],
        incompatibleKeywords: ['central triple exhaust', 'top-exit circular titanium', 'center exit twin circular']
      },
      proportions: {
        name: 'widebody_rear_engine_sports_car',
        positiveKeywords: ['wide rear haunches', 'rear-engine', 'sloping flyline', 'widebody 911'],
        incompatibleKeywords: ['front-engine grand tourer', 'suv proportions', 'sedan']
      }
    }
  },

  // ── PORSCHE 918 SPYDER ──
  {
    vehicleId: 'porsche-918-spyder',
    make: 'Porsche',
    model: '918 Spyder',
    generation: '918',
    proportionsDescription: 'Low-slung mid-engine plug-in hybrid hypercar with top-exit exhausts directly behind the cockpit and twin rollover fairings',
    confusableWith: ['porsche-carrera-gt'],
    traits: {
      headlight_shape: {
        name: 'quad_led_projector_lenses',
        positiveKeywords: ['four-point led', 'quad led projector', 'swept-back 918 headlights', 'elongated cluster with 4 led dots'],
        incompatibleKeywords: ['round 911 headlights', 'pop-up', 'vertical slit']
      },
      rear_architecture_and_exhaust: {
        name: 'top_exit_exhaust_behind_headrests',
        positiveKeywords: ['top pipes', 'top-exit exhaust', 'exhaust above engine bay', 'upward facing tailpipes', 'exhaust exiting behind headrest'],
        incompatibleKeywords: ['lower bumper exhaust', 'quad lower tailpipes', 'central triple exhaust']
      },
      roofline_greenhouse: {
        name: 'targa_open_cockpit_with_twin_roll_hoops',
        positiveKeywords: ['twin roll haunches', 'twin aerodynamic fairings', 'targa roof', 'carbon roll hoops'],
        incompatibleKeywords: ['fixed coupe glass fastback', 'suv roofline']
      },
      proportions: {
        name: 'mid_engine_low_slung_hypercar',
        positiveKeywords: ['low slung mid-engine', 'hypercar stance', 'carbon monocoque'],
        incompatibleKeywords: ['front-engine gt', 'high riding suv', 'three-box sedan']
      }
    }
  },

  // ── PORSCHE CARRERA GT ──
  {
    vehicleId: 'porsche-carrera-gt',
    make: 'Porsche',
    model: 'Carrera GT',
    generation: '980',
    proportionsDescription: 'Pure analog open-top mid-engine supercar with dual perforated stainless steel rear engine humps and high-mounted twin central exhausts',
    confusableWith: ['porsche-918-spyder'],
    traits: {
      headlight_shape: {
        name: 'vertical_oval_bixenon_projector',
        positiveKeywords: ['vertically elongated bixenon', 'dual round internal projectors', 'smooth organic lens covers'],
        incompatibleKeywords: ['matrix 4-point led', 'sharp angular blade', 'horizontal strip']
      },
      roofline_greenhouse: {
        name: 'twin_perforated_rear_streamliners',
        positiveKeywords: ['perforated steel engine cover', 'twin aerodynamic streamliners', 'twin roll fairings', 'analog roadster deck'],
        incompatibleKeywords: ['glass engine bay', 'sloping 911 flyline', 'fixed hardtop coupe']
      },
      rear_architecture_and_exhaust: {
        name: 'twin_high_mounted_circular_exhaust_tips',
        positiveKeywords: ['twin high-mounted circular exhausts', 'dual round tailpipes in bumper center', 'carbon rear diffuser with dual outlets'],
        incompatibleKeywords: ['top-exit exhaust', 'quad rectangular exhaust', 'central triple exhaust']
      },
      proportions: {
        name: 'analog_mid_engine_speedster',
        positiveKeywords: ['low slung haunches', 'mid-engine v10 proportions', 'long rear deck'],
        incompatibleKeywords: ['front-engine', 'sedan', 'suv']
      }
    }
  },

  // ── PORSCHE MACAN ──
  {
    vehicleId: 'porsche-macan',
    make: 'Porsche',
    model: 'Macan',
    generation: 'Type 95B',
    proportionsDescription: 'Compact luxury performance SUV with clamshell hood, continuous rear LED strip, and sloping rear tailgate',
    confusableWith: [],
    traits: {
      headlight_shape: {
        name: 'four_point_led_drl_suv_cluster',
        positiveKeywords: ['four-point led', '4-point drl', 'macan headlights', 'large swept suv cluster'],
        incompatibleKeywords: ['low slung slit', 'pop-up']
      },
      front_intake_grille: {
        name: 'large_trapezoidal_front_apron_grille',
        positiveKeywords: ['large center air intake', 'horizontal front blades', 'side air curtains', 'clamshell hood seam'],
        incompatibleKeywords: ['panamericana grille', 'double kidney', 'singleframe honeycomb']
      },
      roofline_greenhouse: {
        name: 'sloping_suv_flyline',
        positiveKeywords: ['sloping tailgate', 'suv greenhouse', 'raised ride height', 'five-door hatchback silhouette'],
        incompatibleKeywords: ['two-seat low slung', 'mid-engine engine cover', 'speedster haunches']
      },
      rear_architecture_and_exhaust: {
        name: 'three_dimensional_continuous_light_strip',
        positiveKeywords: ['continuous led light strip', 'porsche lettering across lightbar', 'dual twin exhaust tips'],
        incompatibleKeywords: ['central high exhaust', 'active giant wing']
      },
      proportions: {
        name: 'compact_performance_suv',
        positiveKeywords: ['compact suv', 'crossover proportions', 'high ground clearance', 'raised stance'],
        incompatibleKeywords: ['supercar', 'low-slung sports car', 'sedan']
      }
    }
  },

  // ── FERRARI F40 ──
  {
    vehicleId: 'ferrari-f40',
    make: 'Ferrari',
    model: 'F40',
    generation: 'F120',
    proportionsDescription: 'Iconic raw lightweight twin-turbo supercar with massive integrated rectangular rear wing, louvered Lexan rear window, and triple center exhaust',
    confusableWith: ['ferrari-laferrari'],
    traits: {
      headlight_shape: {
        name: 'twin_pop_up_with_lower_perspex_driving_lamps',
        positiveKeywords: ['pop-up headlights', 'perspex driving lamps', 'clear rectangular turn signals', 'twin lower lenses'],
        incompatibleKeywords: ['swept-back modern led', 'l-shaped led blade', 'vertical led slit']
      },
      wing_and_spoiler_architecture: {
        name: 'massive_integrated_fixed_rectangular_rear_wing',
        positiveKeywords: ['tall rectangular rear wing', 'integrated box wing', 'f40 rear wing', 'endplate embossed f40', 'high fixed rear wing'],
        incompatibleKeywords: ['retractable active spoiler', 'swan-neck wing', 'ducktail only']
      },
      rear_architecture_and_exhaust: {
        name: 'triple_central_exhaust_pipes',
        positiveKeywords: ['triple central exhaust', 'three center exhaust pipes', 'louvered lexan engine cover', 'slotted perspex hatch', 'perforated rear black mesh'],
        incompatibleKeywords: ['quad outer bumper exhaust', 'single oval exhaust', 'dual high-exit']
      },
      hood_geometry: {
        name: 'twin_naca_ducts_on_front_hood',
        positiveKeywords: ['naca ducts', 'dual naca ducts on hood', 'deep radiator extractors'],
        incompatibleKeywords: ['s-duct center hood channel', 'smooth bulbous hood']
      },
      proportions: {
        name: 'raw_wedge_racecar_for_the_road',
        positiveKeywords: ['angular wedge', 'low nose high rear wing', 'extreme low slung supercar'],
        incompatibleKeywords: ['front-engine gt', 'suv', 'curved modern hybrid']
      }
    }
  },

  // ── LAMBORGHINI HURACÁN STO ──
  {
    vehicleId: 'lamborghini-huracan-sto',
    make: 'Lamborghini',
    model: 'Huracán STO',
    generation: 'Huracán',
    proportionsDescription: 'Track-homologated super sports car with one-piece cofango front hood, roof snorkel, dorsal shark fin, and tall manually adjustable swan-neck rear wing',
    confusableWith: ['lamborghini-huracan-lp610-4', 'lamborghini-huracan-evo'],
    traits: {
      headlight_shape: {
        name: 'dual_y_shaped_led_drl',
        positiveKeywords: ['y-shaped led', 'dual y drl', 'slanted angular headlights', 'triangular headlights'],
        incompatibleKeywords: ['round bug eye', 'fried egg']
      },
      hood_geometry: {
        name: 'cofango_single_piece_hood_with_air_ducts',
        positiveKeywords: ['cofango', 'one-piece front clamshell', 'hood air extractors', 'dual front louvers'],
        incompatibleKeywords: ['smooth front trunk', 'chrome center crest']
      },
      roofline_greenhouse: {
        name: 'roof_snorkel_and_dorsal_shark_fin',
        positiveKeywords: ['roof snorkel', 'roof air scoop', 'shark fin', 'dorsal fin connecting to wing', 'central fin'],
        incompatibleKeywords: ['smooth glass roof', 'open top soft top', 'convertible spyder']
      },
      wing_and_spoiler_architecture: {
        name: 'tall_swan_neck_adjustable_rear_wing',
        positiveKeywords: ['swan-neck rear wing', 'tall carbon wing with endplates', 'adjustable rear wing', 'sto wing'],
        incompatibleKeywords: ['slotted integrated lip spoiler', 'flush active spoiler']
      },
      rear_architecture_and_exhaust: {
        name: 'elevated_twin_central_exhaust_outlets',
        positiveKeywords: ['elevated twin central exhaust', 'dual high-mounted circular exhausts', 'open titanium mesh fascia'],
        incompatibleKeywords: ['quad lower corner exhaust tips', 'hidden exhaust']
      },
      proportions: {
        name: 'hardcore_track_aero_supercar',
        positiveKeywords: ['extreme track aerodynamics', 'mid-engine wedge', 'racecar livery'],
        incompatibleKeywords: ['front-engine grand tourer', 'suv']
      }
    }
  },

  // ── LAMBORGHINI REVUELTO ──
  {
    vehicleId: 'lamborghini-revuelto',
    make: 'Lamborghini',
    model: 'Revuelto',
    generation: 'LB744',
    proportionsDescription: 'V12 hybrid high-performance electrified vehicle with massive Y-shaped daytime running lights, top-mounted exposed twin hexagonal exhausts, and flying buttresses',
    confusableWith: ['lamborghini-aventador-svj'],
    traits: {
      headlight_shape: {
        name: 'giant_y_shaped_drl_fascia_signature',
        positiveKeywords: ['giant y-shaped drl', 'large y daytime running lights', 'recessed led projector in y frame', 'y-signature headlights'],
        incompatibleKeywords: ['single slanted lens', 'round bug eye', 'horizontal twin slit']
      },
      side_intake_type: {
        name: 'aerodynamic_floating_blade_side_intakes',
        positiveKeywords: ['floating aero blades', 'massive side intake channels', 'y-shaped side aero fins'],
        incompatibleKeywords: ['smooth door without scoop', 'small gills only']
      },
      door_architecture: {
        name: 'scissor_doors',
        positiveKeywords: ['vertical scissor doors', 'lambo doors', 'upward opening doors'],
        incompatibleKeywords: ['conventional front-hinged doors', 'gullwing']
      },
      rear_architecture_and_exhaust: {
        name: 'high_exposed_twin_hexagonal_exhausts',
        positiveKeywords: ['twin hexagonal exhausts', 'high-mounted center exhaust between taillights', 'exposed v12 engine bay', 'y-shaped taillight blades'],
        incompatibleKeywords: ['lower bumper exhaust', 'single central trapezoid exhaust', 'quad round exhaust tips']
      },
      proportions: {
        name: 'flagship_v12_wedge_hypercar',
        positiveKeywords: ['flagship v12 wedge', 'wide extreme mid-engine stance', 'flying buttresses'],
        incompatibleKeywords: ['compact roadster', 'front-engine coupe', 'suv']
      }
    }
  },

  // ── LAMBORGHINI AVENTADOR SVJ ──
  {
    vehicleId: 'lamborghini-aventador-svj',
    make: 'Lamborghini',
    model: 'Aventador SVJ',
    generation: 'Aventador',
    proportionsDescription: 'Track-focused V12 flagship with Aerodinamica Lamborghini Attiva 2.0 (ALA), omega-shaped high-mounted carbon wing, and high dual round exhaust pipes',
    confusableWith: ['lamborghini-revuelto'],
    traits: {
      headlight_shape: {
        name: 'single_piece_y_accented_aventador_headlights',
        positiveKeywords: ['angular slanted bi-xenon/led', 'internal y daytime light', 'aventador headlights'],
        incompatibleKeywords: ['giant open y drl fascia', 'round headlights']
      },
      hood_geometry: {
        name: 'dual_ala_hood_intakes',
        positiveKeywords: ['dual front hood vents', 'ala 2.0 front intakes', 'front central air extractors'],
        incompatibleKeywords: ['smooth luggage lid', 'clamshell cofango']
      },
      wing_and_spoiler_architecture: {
        name: 'high_omega_carbon_wing_with_central_channel',
        positiveKeywords: ['omega rear wing', 'carbon wing with central pylon', 'ala rear wing', 'svj rear wing'],
        incompatibleKeywords: ['flush active pop-up spoiler', 'no rear wing']
      },
      rear_architecture_and_exhaust: {
        name: 'high_mounted_dual_circular_exhausts',
        positiveKeywords: ['high dual circular exhaust', 'twin round central exhaust tips', 'extreme rear diffuser fins', 'y-taillights'],
        incompatibleKeywords: ['hexagonal low central single outlet', 'quad corner exhaust']
      },
      door_architecture: {
        name: 'scissor_doors',
        positiveKeywords: ['vertical scissor doors', 'upward opening doors'],
        incompatibleKeywords: ['conventional front hinged doors']
      },
      proportions: {
        name: 'low_wide_extreme_v12_flagship',
        positiveKeywords: ['low slung extreme wedge', 'widebody v12 stance', 'svj aero'],
        incompatibleKeywords: ['front-engine gt', 'suv']
      }
    }
  },

  // ── MCLAREN ARTURA ──
  {
    vehicleId: 'mclaren-artura',
    make: 'McLaren',
    model: 'Artura',
    generation: 'HPH',
    proportionsDescription: 'High-Performance Hybrid mid-engine supercar with deep headlamp eye sockets, chimney hot-vee exhaust, and flying buttresses',
    confusableWith: ['mclaren-720s', 'mclaren-570s'],
    traits: {
      headlight_shape: {
        name: 'deep_set_eye_sockets_with_vertical_air_intake',
        positiveKeywords: ['eye-socket headlights', 'deep recessed headlamps', 'vertical intake below headlight', 'compact speedmark cluster'],
        incompatibleKeywords: ['p1 crescent c-shape', 'teardrop swept cluster']
      },
      roofline_greenhouse: {
        name: 'flying_buttress_c_pillars_with_chimney',
        positiveKeywords: ['flying buttress', 'rear chimney', 'hot-vee exhaust chimney', 'mesh engine cover'],
        familySharedKeywords: ['flying buttress'], // the 650S and 675LT Spiders have them too
        incompatibleKeywords: ['wraparound visor canopy', 'open targa']
      },
      rear_architecture_and_exhaust: {
        name: 'twin_mid_height_exhaust_outlets',
        positiveKeywords: ['twin mid-height exhaust', 'dual round central tailpipes', 'slim horizontal led taillight blades'],
        incompatibleKeywords: ['quad circular row exhaust', 'quad rectangular exhaust']
      },
      door_architecture: {
        name: 'dihedral_doors',
        positiveKeywords: ['dihedral doors', 'butterfly opening doors'],
        isGeneric: true, // every McLaren has them
        incompatibleKeywords: ['conventional doors']
      },
      proportions: {
        name: 'compact_clean_mid_engine_supercar',
        positiveKeywords: ['shrink-wrapped bodywork', 'clean carbon architecture', 'low-slung hybrid coupe'],
        incompatibleKeywords: ['front-engine grand tourer', 'suv']
      }
    }
  },

  // ── MCLAREN 765LT ──
  {
    vehicleId: 'mclaren-765lt',
    make: 'McLaren',
    model: '765LT',
    generation: 'Longtail',
    proportionsDescription: 'Extreme lightweight track-focused Longtail supercar with quad circular titanium exhausts in a single horizontal row and active elongated rear wing',
    confusableWith: ['mclaren-720s', 'mclaren-675lt'],
    traits: {
      headlight_shape: {
        name: 'eye_socket_headlight_housing_with_aero_ducts',
        positiveKeywords: ['eye-socket', 'deep-set headlights', 'air intake eye sockets', 'dark headlight pockets'],
        incompatibleKeywords: ['p1 crescent c-shape', 'round headlights']
      },
      front_intake_grille: {
        name: 'extended_carbon_front_splitter_with_side_curlicues',
        positiveKeywords: ['extended front splitter', 'carbon splitter blades', 'front fender louvers', 'front wheel arch louvers'],
        incompatibleKeywords: ['three-segment bumper without louvers', 'clean round bumper']
      },
      rear_architecture_and_exhaust: {
        name: 'quad_circular_titanium_exhaust_tips_in_line',
        positiveKeywords: ['quad circular titanium exhaust', 'four round exhaust tips in a row', 'high-mounted quad titanium', 'quad central exhaust'],
        incompatibleKeywords: ['dual exhaust', 'lower bumper exhaust', 'single center exhaust']
      },
      wing_and_spoiler_architecture: {
        name: 'active_extended_longtail_carbon_rear_wing',
        positiveKeywords: ['extended longtail rear wing', 'active longtail airbrake', 'elongated carbon rear wing'],
        incompatibleKeywords: ['fixed giant swan-neck wing', 'flush ducktail']
      },
      proportions: {
        name: 'extreme_longtail_aerodynamic_supercar',
        positiveKeywords: ['elongated rear overhang', 'carbon fiber monocoque', 'extreme aero track stance'],
        incompatibleKeywords: ['front-engine gt', 'suv']
      }
    }
  },

  // ── MCLAREN P1 ──
  {
    vehicleId: 'mclaren-p1',
    make: 'McLaren',
    model: 'P1',
    generation: 'Ultimate Series',
    proportionsDescription: 'Pioneering Ultimate Series hybrid hypercar with McLaren logo speedmark headlights, roof snorkel, active deployable high-angle rear wing, and single giant central exhaust',
    confusableWith: ['mclaren-650s', 'mclaren-675lt', 'mclaren-720s'],
    traits: {
      headlight_shape: {
        name: 'mclaren_speedmark_logo_headlights',
        positiveKeywords: ['mclaren speedmark headlights', 'mclaren logo shaped headlights', 'crescent boomerang led', 'curved speedmark lamp'],
        incompatibleKeywords: ['rectangular lamps', 'deep eye sockets']
      },
      roofline_greenhouse: {
        name: 'teardrop_cockpit_with_roof_snorkel',
        positiveKeywords: ['roof snorkel', 'roof air intake scoop', 'bubble canopy cockpit', 'carbon mono-cage'],
        incompatibleKeywords: ['convertible tonneau', 'flat roofline']
      },
      wing_and_spoiler_architecture: {
        name: 'giant_active_deployable_rear_wing',
        positiveKeywords: ['giant active rear wing', 'high extension rear wing', 'drs rear wing', 'high angle deployable wing'],
        incompatibleKeywords: ['fixed ducktail', 'no wing']
      },
      rear_architecture_and_exhaust: {
        name: 'single_giant_central_trapezoidal_exhaust',
        positiveKeywords: ['single central trapezoidal exhaust', 'giant center exhaust outlet', 'inconel exhaust in mesh fascia', 'open rear mesh'],
        incompatibleKeywords: ['quad round exhaust', 'dual separated exhausts']
      },
      proportions: {
        name: 'shrink_wrapped_ultimate_hypercar',
        positiveKeywords: ['shrink-wrapped body panels', 'extreme hypercar aero', 'low slung futuristic stance'],
        incompatibleKeywords: ['sports series', 'front-engine']
      }
    }
  },

  // ── MASERATI GRANTURISMO GEN 2 ──
  {
    vehicleId: 'maserati-granturismo-gen2',
    make: 'Maserati',
    model: 'GranTurismo',
    generation: 'Gen 2 (M161)',
    proportionsDescription: 'Modern luxury grand tourer with vertical LED headlights, long cofango clamshell hood, and concave grille with illuminated Trident',
    confusableWith: ['maserati-granturismo', 'maserati-grancabrio'],
    traits: {
      headlight_shape: {
        name: 'vertical_slim_led_cluster',
        positiveKeywords: ['vertical led headlights', 'mc20 style vertical headlights', 'vertical slit lighting', 'modern slim headlights'],
        incompatibleKeywords: ['horizontal oval bixenon', 'swept back almond from 2007']
      },
      front_intake_grille: {
        name: 'concave_oval_grille_with_large_trident',
        positiveKeywords: ['concave oval grille', 'vertical slatted grille with trident', 'prominent trident emblem', 'large oval mouth'],
        incompatibleKeywords: ['panamericana grille', 'double kidney', 'horizontal mesh only']
      },
      hood_geometry: {
        name: 'cofango_clamshell_hood_with_integrated_fenders',
        positiveKeywords: ['cofango hood', 'clamshell front bonnet', 'seamless front fenders', 'long sculpted hood'],
        incompatibleKeywords: ['short nose cab forward', 'hood scoop']
      },
      fender_architecture: {
        name: 'triple_side_air_portholes',
        positiveKeywords: ['triple side vents', 'three fender portholes', 'signature side air outlets'],
        incompatibleKeywords: ['single giant side radiator scoop']
      },
      proportions: {
        name: 'classic_grand_tourer_long_hood_short_deck',
        positiveKeywords: ['long hood short rear deck', '2+2 grand tourer', 'elegant low coupe flyline'],
        incompatibleKeywords: ['mid-engine supercar', 'suv']
      }
    }
  },

  // ── BMW M3 COMPETITION (G80) ──
  {
    vehicleId: 'bmw-m3-competition-g80',
    make: 'BMW',
    model: 'M3 Competition',
    generation: 'G80',
    proportionsDescription: 'High-performance sports sedan with massive frameless vertical kidney grille, carbon fiber double-bubble roof, flared haunches, and quad M exhaust tips',
    confusableWith: ['bmw-m4-csl-g82', 'bmw-m5-cs-f90'],
    traits: {
      headlight_shape: {
        name: 'angular_laserlight_with_l_shaped_drl',
        positiveKeywords: ['bmw laserlight', 'l-shaped daytime running lights', 'dual hexagonal led drl', 'sharp angular m headlights'],
        incompatibleKeywords: ['round twin bug eye', 'vertical slit']
      },
      front_intake_grille: {
        name: 'massive_frameless_vertical_twin_kidney_grille',
        positiveKeywords: ['massive vertical kidney grille', 'frameless kidney grille', 'tall upright kidneys', 'horizontal double slats in giant kidney'],
        incompatibleKeywords: ['traditional horizontal kidneys', 'panamericana', 'singleframe']
      },
      roofline_greenhouse: {
        name: 'four_door_sedan_with_carbon_double_bubble_roof',
        positiveKeywords: ['four-door sedan', 'carbon fiber roof with center channel', 'hofmeister kink', '4-door sports sedan'],
        incompatibleKeywords: ['two-door coupe flyline', 'convertible soft top']
      },
      rear_architecture_and_exhaust: {
        name: 'm_quad_round_exhaust_tips_and_gloss_black_diffuser',
        positiveKeywords: ['m quad exhaust', 'four round exhaust tips', 'dark l-shaped taillights', 'rear lip spoiler and fins'],
        incompatibleKeywords: ['central exhaust', 'hidden exhaust']
      },
      proportions: {
        name: 'muscular_widebody_sports_sedan',
        positiveKeywords: ['flared rear fender haunches', 'aggressive sedan stance', 'wide track sports sedan'],
        incompatibleKeywords: ['mid-engine supercar', 'tall suv']
      }
    }
  },

  // ── BMW M5 CS (F90) ──
  {
    vehicleId: 'bmw-m5-cs-f90',
    make: 'BMW',
    model: 'M5 CS',
    generation: 'F90',
    proportionsDescription: 'Ultra-exclusive executive super-sedan featuring gold bronze kidney grille surrounds, yellow racing L-shaped DRLs, vented carbon hood, and quad sport exhausts',
    confusableWith: ['bmw-m3-competition-g80', 'bmw-7-series-g70'],
    traits: {
      headlight_shape: {
        name: 'yellow_racing_l_shaped_drl_laserlight',
        positiveKeywords: ['yellow drl', 'gold daytime running lights', 'yellow racing lights', 'l-shaped laserlight', 'yellow light tubes'],
        incompatibleKeywords: ['pure white drl only', 'vertical split headlights']
      },
      front_intake_grille: {
        name: 'traditional_horizontal_twin_kidney_with_gold_bronze_surround',
        positiveKeywords: ['gold bronze kidney surround', 'gold kidney grille', 'm5 cs badge on grille', 'traditional horizontal kidneys'],
        incompatibleKeywords: ['giant vertical kidneys extending to bumper bottom', 'singleframe']
      },
      hood_geometry: {
        name: 'carbon_fiber_hood_with_dual_heat_extractors',
        positiveKeywords: ['carbon hood vents', 'dual hood air extractors', 'sculpted m power dome'],
        incompatibleKeywords: ['smooth steel hood without vents']
      },
      rear_architecture_and_exhaust: {
        name: 'quad_stainless_steel_exhaust_with_carbon_diffuser',
        positiveKeywords: ['quad round exhaust tips', 'carbon rear lip spoiler', '3d l-shaped red led taillights'],
        incompatibleKeywords: ['concealed tailpipes', 'central exhaust']
      },
      proportions: {
        name: 'executive_midsize_super_sedan',
        positiveKeywords: ['executive sedan proportions', 'four-door super sedan', 'subtle wide haunches'],
        incompatibleKeywords: ['compact coupe', 'hypercar']
      }
    }
  },

  // ── MERCEDES-AMG GT BLACK SERIES ──
  {
    vehicleId: 'mercedes-amg-gt-black-series',
    make: 'Mercedes-AMG',
    model: 'AMG GT Black Series',
    generation: 'C190',
    proportionsDescription: 'Track-focused extreme GT with gigantic two-stage adjustable carbon rear wing, massive Panamericana dark grille, vented carbon hood, and front dive planes',
    confusableWith: ['mercedes-amg-gt'],
    traits: {
      headlight_shape: {
        name: 'curved_led_blade_headlights',
        positiveKeywords: ['curved led daytime strip', 'amg gt headlights', 'slanted multibeam led'],
        incompatibleKeywords: ['vertical split headlights', 'round headlights']
      },
      front_intake_grille: {
        name: 'enormous_dark_panamericana_grille_with_carbon_splitter',
        positiveKeywords: ['massive panamericana grille', 'enormous dark vertical slatted grille', 'carbon front dive planes', 'front splitter with extension'],
        incompatibleKeywords: ['small oval grille', 'horizontal single bar grille']
      },
      hood_geometry: {
        name: 'carbon_hood_with_dual_massive_air_extractors',
        positiveKeywords: ['carbon vented hood', 'dual massive hood extractors', 'hood vents with black strakes'],
        incompatibleKeywords: ['smooth hood without vents']
      },
      wing_and_spoiler_architecture: {
        name: 'massive_two_stage_adjustable_carbon_rear_wing',
        positiveKeywords: ['gigantic rear wing', 'two-stage rear wing', 'active carbon aero flap', 'massive black series wing', 'swan neck supports'],
        incompatibleKeywords: ['flush active spoiler', 'ducktail lip only']
      },
      rear_architecture_and_exhaust: {
        name: 'quad_circular_exhausts_in_double_diffuser',
        positiveKeywords: ['quad circular exhaust tips', 'massive carbon rear diffuser', 'lateral diffuser blades'],
        incompatibleKeywords: ['trapezoidal integrated tips', 'center exhaust']
      },
      proportions: {
        name: 'long_hood_extreme_track_gt_coupe',
        positiveKeywords: ['long front hood', 'rearward cabin', 'extreme motorsport aero package'],
        incompatibleKeywords: ['mid-engine cab forward', 'sedan', 'suv']
      }
    }
  },

  // ── MERCEDES-AMG ONE ──
  {
    vehicleId: 'mercedes-amg-one',
    make: 'Mercedes-AMG',
    model: 'AMG ONE',
    generation: 'W298',
    proportionsDescription: 'Formula 1-derived hypercar with roof air intake snorkel, central motorsport shark fin, active front fender louvers, deployable rear wing, and F1 exhaust outlet',
    confusableWith: [],
    traits: {
      roofline_greenhouse: {
        name: 'f1_roof_air_intake_and_shark_fin',
        positiveKeywords: ['f1 roof snorkel', 'roof air intake', 'motorsport shark fin', 'central stabilizing fin', 'f1 livery star pattern'],
        incompatibleKeywords: ['clean coupe roofline', 'convertible soft top']
      },
      fender_architecture: {
        name: 'active_front_fender_louvers',
        positiveKeywords: ['active fender louvers', 'front wheel arch gills', 'carbon fender extractors'],
        incompatibleKeywords: ['smooth fenders without louvers']
      },
      door_architecture: {
        name: 'butterfly_doors_opening_forward_and_up',
        positiveKeywords: ['butterfly doors', 'dihedral doors'],
        incompatibleKeywords: ['conventional front hinged']
      },
      wing_and_spoiler_architecture: {
        name: 'two_stage_deployable_rear_wing_and_flaps',
        positiveKeywords: ['active two-stage rear wing', 'deployable rear wing with flap', 'race mode aero'],
        incompatibleKeywords: ['fixed giant wing without adjustment']
      },
      rear_architecture_and_exhaust: {
        name: 'central_round_f1_exhaust_with_dual_wastegate_pipes',
        positiveKeywords: ['central round exhaust outlet', 'f1 exhaust configuration', 'two small lower wastegate outlets'],
        incompatibleKeywords: ['quad outer corner exhausts', 'hidden tailpipes']
      },
      proportions: {
        name: 'formula_one_car_for_the_road',
        positiveKeywords: ['low slung prototype silhouette', 'cab forward racecar monocoque', 'f1 proportions'],
        incompatibleKeywords: ['front-engine grand tourer', 'sedan']
      }
    }
  },

  // ── AUDI R8 V10 PERFORMANCE ──
  {
    vehicleId: 'audi-r8-v10-performance',
    make: 'Audi',
    model: 'R8 V10 Performance',
    generation: 'Type 4S',
    proportionsDescription: 'Mid-engine naturally aspirated V10 supercar with angular Singleframe grille, triple hood-lip slits, carbon sideblades, and dual massive oval exhaust outlets',
    confusableWith: ['audi-rs6-avant-c8'],
    traits: {
      headlight_shape: {
        name: 'angular_laserlight_with_blue_accents',
        positiveKeywords: ['audi laser light', 'angular led headlights', 'geometric daytime running light strip'],
        incompatibleKeywords: ['round bug eye', 'fried egg']
      },
      front_intake_grille: {
        name: 'wide_singleframe_grille_with_hood_lip_slits',
        positiveKeywords: ['wide singleframe honeycomb grille', 'three horizontal hood slits', 'quattro hood slots', 'angular front bumper air inlets'],
        incompatibleKeywords: ['double kidney', 'panamericana', 'vertical oval']
      },
      side_intake_type: {
        name: 'two_piece_carbon_sideblade',
        positiveKeywords: ['carbon sideblade', 'side blade behind door', 'r8 side intake'],
        incompatibleKeywords: ['smooth doors without sideblade']
      },
      roofline_greenhouse: {
        name: 'cab_forward_with_glass_engine_cover',
        positiveKeywords: ['glass rear engine hatch', 'visible v10 engine intake manifold', 'compact cab forward cockpit'],
        incompatibleKeywords: ['long hood front engine', 'station wagon']
      },
      rear_architecture_and_exhaust: {
        name: 'dual_massive_oval_gloss_black_exhaust_pipes',
        positiveKeywords: ['massive oval exhaust tips', 'dual large oval outlets', 'fixed carbon rear wing', 'horizontal rear honeycomb mesh'],
        incompatibleKeywords: ['quad round exhaust tips', 'central triple exhaust']
      },
      proportions: {
        name: 'low_slung_mid_engine_supercar',
        positiveKeywords: ['mid-engine supercar stance', 'low and wide athletic proportions'],
        incompatibleKeywords: ['avant wagon', 'suv']
      }
    }
  },

  // ── AUDI RS6 AVANT PERFORMANCE (C8) ──
  {
    vehicleId: 'audi-rs6-avant-c8',
    make: 'Audi',
    model: 'RS6 Avant Performance',
    generation: 'C8',
    proportionsDescription: 'High-performance widebody executive estate wagon with blistered Quattro wheel arches, honeycomb Singleframe grille, and dual massive oval RS exhausts',
    confusableWith: ['audi-r8-v10-performance'],
    traits: {
      headlight_shape: {
        name: 'hd_matrix_led_with_rs_laser_light',
        positiveKeywords: ['hd matrix led', 'segmented daytime running lights', 'rs laser light'],
        incompatibleKeywords: ['simple halogen', 'pop-up']
      },
      front_intake_grille: {
        name: 'three_dimensional_honeycomb_singleframe_grille',
        positiveKeywords: ['gloss black honeycomb grille', 'singleframe with quattro lip', 'triangular front bumper intakes with vertical blades'],
        incompatibleKeywords: ['slatted chrome grille', 'kidney grille']
      },
      fender_architecture: {
        name: 'blistered_quattro_flared_fenders',
        positiveKeywords: ['flared quattro arches', 'widebody estate fenders', 'blistered wheel haunches'],
        incompatibleKeywords: ['narrow body sedan']
      },
      roofline_greenhouse: {
        name: 'estate_wagon_long_roofline_with_roof_rails',
        positiveKeywords: ['wagon roofline', 'estate body', 'avant long roof', 'roof edge spoiler', 'long tailgate'],
        incompatibleKeywords: ['two-door coupe flyline', 'mid-engine glass deck']
      },
      rear_architecture_and_exhaust: {
        name: 'signature_rs_dual_massive_oval_exhaust_outlets',
        positiveKeywords: ['dual massive oval exhaust tips', 'rs oval tailpipes', 'horizontal rear diffuser with horizontal inlay'],
        incompatibleKeywords: ['quad circular exhaust', 'central exhaust']
      },
      proportions: {
        name: 'ultra_wide_super_wagon',
        positiveKeywords: ['widebody estate wagon', 'super wagon proportions', 'long low roofline'],
        incompatibleKeywords: ['supercar', 'convertible']
      }
    }
  },

  // ── NISSAN GT-R NISMO (R35) ──
  {
    vehicleId: 'nissan-gt-r-nismo-r35',
    make: 'Nissan',
    model: 'GT-R Nismo',
    generation: 'R35',
    proportionsDescription: 'High-downforce Japanese supercar with swan-neck carbon rear wing with red accent, carbon front fender louvers, V-motion grille, and signature quad round taillights',
    confusableWith: ['nissan-skyline-gtr-r34'],
    traits: {
      headlight_shape: {
        name: 'multi_led_lightning_bolt_headlights',
        positiveKeywords: ['lightning bolt headlights', 'swept-back multi-projector led', 'vertical front lamp accents'],
        incompatibleKeywords: ['rectangular r34 halogen', 'round bug eye']
      },
      front_intake_grille: {
        name: 'v_motion_carbon_grille_with_red_accent_splitter',
        positiveKeywords: ['v-motion grille', 'carbon front bumper with red pinstripe', 'front carbon splitter with red accent'],
        incompatibleKeywords: ['chrome horizontal slatted', 'panamericana']
      },
      fender_architecture: {
        name: 'scalloped_carbon_front_fender_louvers',
        positiveKeywords: ['front fender louvers', 'carbon wheel arch vents', 'gt-r fender emblem'],
        incompatibleKeywords: ['smooth front fenders without vents']
      },
      wing_and_spoiler_architecture: {
        name: 'swan_neck_carbon_fiber_rear_wing',
        positiveKeywords: ['swan-neck rear wing', 'carbon nismo rear wing', 'tall carbon spoiler with red line'],
        incompatibleKeywords: ['flush trunk lid', 'active pop-up spoiler']
      },
      rear_architecture_and_exhaust: {
        name: 'signature_quad_round_afterburner_taillights_and_titanium_exhaust',
        positiveKeywords: ['quad round taillights', 'four circular taillight rings', 'quad massive titanium exhaust tips', 'blue heat-treated titanium exhaust'],
        incompatibleKeywords: ['horizontal led strip', 'dual rectangular exhaust']
      },
      proportions: {
        name: 'muscular_japanese_supercar_coupe',
        positiveKeywords: ['muscular front-mid engine proportions', 'square-jawed aggressive coupe stance'],
        incompatibleKeywords: ['cab forward mid engine prototype', 'sedan']
      }
    }
  },

  // ── TOYOTA CROWN COMFORT TAXI ──
  {
    vehicleId: 'toyota-crown-comfort-taxi',
    make: 'Toyota',
    model: 'Crown Comfort',
    generation: 'XS10',
    proportionsDescription: 'Upright traditional three-box commercial taxi sedan with rectangular halogen headlights, horizontal chrome slatted grille, and taxi roof light bar',
    confusableWith: ['toyota-camry'],
    traits: {
      headlight_shape: {
        name: 'upright_rectangular_halogen_headlamps',
        positiveKeywords: ['rectangular halogen', 'square glass headlights', 'amber corner marker lights', 'traditional boxy headlights', 'rectangular front lamps'],
        incompatibleKeywords: ['swept led blade', 'y-shaped drl', 'pop-up', 'horizontal led strip', 'swept-back headlights', 'angular led']
      },
      front_intake_grille: {
        name: 'horizontal_chrome_slatted_sedan_grille',
        positiveKeywords: ['chrome slatted grille', 'toyota crown emblem', 'upright chrome radiator grille', 'rectangular front grille', 'chrome grille surround'],
        incompatibleKeywords: ['carbon front splitter', 'honeycomb mesh singleframe', 'front splitter', 'dark carbon blade', 'trapezoidal grille with a horizontal led']
      },
      roofline_greenhouse: {
        name: 'boxy_upright_three_box_sedan_with_taxi_roof_sign',
        positiveKeywords: [
          'taxi roof light', 'taxi sign', 'taxi roof sign', 'upright three-box sedan', 'tall glasshouse',
          'silver roof on red body', 'white roof on green body', 'white roof on blue body', 'dual-tone taxi livery',
          'urban taxi', 'new territories taxi', 'lantau taxi', 'taxi lamp'
        ],
        incompatibleKeywords: [
          'low slung coupe flyline', 'targa roll hoops', 'mid-engine glass hatch',
          'two-door coupe', 'two-door', 'sloping roofline', 'coupe', 'fastback', 'curved hood', 'double-bubble'
        ]
      },
      rear_architecture_and_exhaust: {
        name: 'vertical_rectangular_taillights',
        positiveKeywords: ['vertical rectangular taillights', 'amber red clear tail lamp clusters', 'single modest exhaust pipe', 'passenger fare decal', '5 seats decal', '4 seats decal'],
        incompatibleKeywords: ['quad sport exhaust', 'active rear wing', 'horizontal led bar', 'ducktail spoiler']
      },
      proportions: {
        name: 'traditional_commercial_fleet_sedan',
        positiveKeywords: [
          'classic hong kong taxi', 'hong kong taxi', 'commercial taxi livery', 'upright utilitarian sedan',
          'red taxi', 'green taxi', 'blue taxi', 'hk taxi', 'urban taxi livery', 'green passenger medallion'
        ],
        incompatibleKeywords: [
          'supercar', 'widebody sports car', 'sports car', 'two-door coupe', 'coupe', 'low-slung'
        ]
      }
    }
  },

  // ── LEXUS LFA ──
  {
    vehicleId: 'lexus-lfa',
    make: 'Lexus',
    model: 'LFA',
    generation: 'LFA10',
    proportionsDescription: 'Legendary carbon-fiber V10 supercar with triangle trio triple central exhaust, hood gap air intake slit, and rear radiator air extractors',
    confusableWith: [],
    traits: {
      headlight_shape: {
        name: 'sharp_triangular_bixenon_with_subtle_drl',
        positiveKeywords: ['triangular headlights', 'sharp angular front lamps', 'hood gap air intake slit', 'intake slot below hood'],
        incompatibleKeywords: ['round bug eye', 'fried egg', 'spindle matrix cluster']
      },
      front_intake_grille: {
        name: 'minimalist_lower_intake_with_hood_intake_gap',
        positiveKeywords: ['hood intake slit', 'horizontal air gap above grille', 'clean lower bumper intake'],
        incompatibleKeywords: ['massive full-height spindle grille', 'double kidney', 'panamericana']
      },
      rear_architecture_and_exhaust: {
        name: 'triangular_trio_triple_central_exhaust_pipes',
        positiveKeywords: ['triple central exhaust in triangle', 'three center exhaust pipes in inverted triangle', 'triangular exhaust layout', 'large rear radiator exit mesh'],
        incompatibleKeywords: ['quad outer exhausts', 'dual separated exhausts']
      },
      wing_and_spoiler_architecture: {
        name: 'active_pop_up_rear_wing',
        positiveKeywords: ['active speed-sensitive rear wing', 'flush pop-up rear spoiler'],
        incompatibleKeywords: ['tall box wing', 'shark fin']
      },
      proportions: {
        name: 'front_mid_engine_v10_supercar',
        positiveKeywords: ['front-mid engine rear-drive coupe', 'carbon fiber monocoque proportions', 'sharp sculpted silhouette'],
        incompatibleKeywords: ['suv', 'sedan']
      }
    }
  },

  // ── CHEVROLET CORVETTE Z06 (C8) ──
  {
    vehicleId: 'chevrolet-corvette-z06-c8',
    make: 'Chevrolet',
    model: 'Corvette Z06',
    generation: 'C8',
    proportionsDescription: 'Widebody mid-engine American supercar with flat-plane crank V8, signature quad central exhaust tips, and wishbone side air intake trim',
    confusableWith: [],
    traits: {
      headlight_shape: {
        name: 'sharp_pointed_swept_led_headlights',
        positiveKeywords: ['sharp angular led headlights', 'pointed front headlights', 'corvette led daytime light'],
        incompatibleKeywords: ['round headlights', 'pop-up']
      },
      side_intake_type: {
        name: 'wishbone_side_air_intake_trim',
        positiveKeywords: ['wishbone side scoop', 'y-trim side intake behind door', 'widebody side air intake'],
        incompatibleKeywords: ['floating tendon', 'fender gills only']
      },
      rear_architecture_and_exhaust: {
        name: 'signature_quad_central_exhaust_pipes',
        positiveKeywords: ['quad central exhaust', 'four center exhaust pipes', 'center-exit quad exhaust', 'corvette quad center tailpipes'],
        incompatibleKeywords: ['outer dual exhaust tips', 'top exit exhaust']
      },
      proportions: {
        name: 'widebody_mid_engine_sports_car',
        positiveKeywords: ['widebody mid-engine stance', 'sculpted wide haunches', 'american supercar proportions'],
        incompatibleKeywords: ['front-engine grand tourer', 'suv']
      }
    }
  },

  // ── FORD GT (2017) ──
  {
    vehicleId: 'ford-gt-2017',
    make: 'Ford',
    model: 'Ford GT',
    generation: '2nd Gen',
    proportionsDescription: 'Aerodynamic carbon-monocoque supercar with dramatic flying buttresses, teardrop fuselage, and twin high-mounted center exhaust barrels',
    confusableWith: [],
    traits: {
      headlight_shape: {
        name: 'vertical_stacked_twin_projector_led_blades',
        positiveKeywords: ['stacked twin led', 'vertical projector headlights', 'ford gt led headlights'],
        incompatibleKeywords: ['round bug eye', 'horizontal oval']
      },
      hood_geometry: {
        name: 'twin_massive_hood_air_extractors',
        positiveKeywords: ['dual massive hood nostrils', 'twin deep hood extractors', 'center hood aero ducts'],
        incompatibleKeywords: ['smooth flat hood']
      },
      roofline_greenhouse: {
        name: 'teardrop_fuselage_cockpit_with_flying_buttresses',
        positiveKeywords: ['flying buttress', 'buttress connecting roof to rear fender', 'teardrop cabin', 'hollow aero channels'],
        incompatibleKeywords: ['full width conventional bodywork', 'three-box sedan']
      },
      rear_architecture_and_exhaust: {
        name: 'twin_high_mounted_center_exhaust_barrels',
        positiveKeywords: ['twin high-mounted center exhaust', 'dual center exhaust barrels between round taillights', 'circular hollow ring taillights'],
        incompatibleKeywords: ['lower corner quad exhaust', 'horizontal led bar']
      },
      proportions: {
        name: 'ultra_low_slung_le_mans_homologation_prototype',
        positiveKeywords: ['extreme low ride height', 'teardrop fuselage', 'racecar for the road'],
        incompatibleKeywords: ['front-engine gt', 'suv']
      }
    }
  },

  // ── RIMAC NEVERA ──
  {
    vehicleId: 'rimac-nevera',
    make: 'Rimac',
    model: 'Nevera',
    generation: 'Nevera',
    proportionsDescription: 'All-electric quad-motor hypercar with signature sculpted c-shaped side intake tie, active aero rear wing and underbody, and butterfly doors',
    confusableWith: [],
    traits: {
      headlight_shape: {
        name: 'sleek_horizontal_led_projector_blade',
        positiveKeywords: ['sleek horizontal led', 'slim led blade headlights', 'dual projector modern hypercar lights'],
        incompatibleKeywords: ['round headlights', 'pop-up']
      },
      side_intake_type: {
        name: 'sculpted_c_shaped_flank_cravat',
        positiveKeywords: ['c-shaped side signature', 'nevera side cravat', 'sculpted side aerodynamic channel', 'carbon side duct'],
        incompatibleKeywords: ['side exhaust', 'no side intake']
      },
      door_architecture: {
        name: 'butterfly_doors',
        positiveKeywords: ['butterfly doors', 'dihedral doors with roof cutouts'],
        incompatibleKeywords: ['conventional front-hinged']
      },
      rear_architecture_and_exhaust: {
        name: 'pure_electric_diffuser_no_exhaust_pipes',
        positiveKeywords: ['no exhaust pipes', 'clean electric diffuser', 'horizontal led taillight strips', 'active aerodynamic rear wing'],
        incompatibleKeywords: ['quad exhaust pipes', 'triple center exhaust', 'dual tailpipes']
      },
      proportions: {
        name: 'electric_hypercar_gran_turismo',
        positiveKeywords: ['low slung electric hypercar', 'wide aggressive carbon monocoque stance'],
        incompatibleKeywords: ['suv', 'front-engine sedan']
      }
    }
  },

  // ── KOENIGSEGG JESKO ──
  {
    vehicleId: 'koenigsegg-jesko',
    make: 'Koenigsegg',
    model: 'Jesko',
    generation: 'Jesko',
    proportionsDescription: 'Megacar track hypercar with gigantic top-mounted active boomerang rear wing, fighter jet wraparound windshield, dihedral synchro-helix doors, and central high-mounted exhaust',
    confusableWith: ['koenigsegg-gemera'],
    traits: {
      headlight_shape: {
        name: 'swept_back_aerodynamic_led_blades',
        positiveKeywords: ['swept-back led blades', 'curved led headlights', 'slanted aerodynamic headlamps', 'recessed led lights'],
        incompatibleKeywords: ['round bug eye', 'fried egg', 'pop-up']
      },
      roofline_greenhouse: {
        name: 'fighter_jet_wraparound_visor_canopy',
        positiveKeywords: ['fighter jet canopy', 'wraparound visor windshield', 'curved panoramic windshield', 'helmet visor cockpit', 'wraparound visor', 'visor canopy'],
        incompatibleKeywords: ['upright windshield', 'four-door sedan greenhouse', 'convertible soft top']
      },
      wing_and_spoiler_architecture: {
        name: 'gigantic_top_mounted_active_boomerang_rear_wing',
        positiveKeywords: ['giant top-mounted boomerang rear wing', 'boomerang wing', 'active carbon rear wing with top pylons', 'jesko rear wing', 'massive double-profile rear wing', 'top-mounted rear wing', 'large rear wing', 'massive rear wing', 'giant rear wing', 'high-mounted rear wing', 'top-mounted wing', 'large active rear wing', 'prominent rear wing', 'rear wing with top pylons', 'large wing'],
        incompatibleKeywords: ['flush active lip', 'no rear wing', 'clean rear deck', 'no top-mounted wing']
      },
      door_architecture: {
        name: 'dihedral_synchro_helix_actuation_doors',
        positiveKeywords: ['dihedral synchro-helix doors', 'koenigsegg doors', 'doors rotating outward and upward'],
        incompatibleKeywords: ['conventional front-hinged doors', 'gullwing']
      },
      front_intake_grille: {
        name: 'deep_front_splitter_with_active_flaps',
        positiveKeywords: ['deep carbon front splitter', 'active underbody flaps', 'aggressive front air intakes', 'deep front splitter', 'prominent front splitter', 'large carbon front splitter', 'aggressive front splitter'],
        incompatibleKeywords: ['panamericana', 'singleframe', 'kidney grille']
      },
      rear_architecture_and_exhaust: {
        name: 'central_high_mounted_exhaust_outlet',
        positiveKeywords: ['central high-mounted exhaust', 'center exhaust outlet in rear mesh', 'extreme carbon diffuser with strakes'],
        incompatibleKeywords: ['quad corner exhaust tips', 'no exhaust']
      },
      proportions: {
        name: 'extreme_track_megacar',
        positiveKeywords: ['extreme track hypercar stance', 'low slung cab forward silhouette', 'carbon monocoque track car', 'jesko', 'attack', 'jesko attack'],
        incompatibleKeywords: ['grand tourer', 'suv', 'sedan', 'four-seater', 'four seats', 'four-passenger']
      }
    }
  },

  // ── BUGATTI CHIRON SUPER SPORT ──
  {
    vehicleId: 'bugatti-chiron-super-sport',
    make: 'Bugatti',
    model: 'Chiron Super Sport',
    generation: 'Chiron',
    proportionsDescription: 'Aerodynamic longtail hypercar with extended rear bodywork, vertically stacked twin twin exhausts, horseshoe grille, and C-line signature',
    confusableWith: [],
    traits: {
      headlight_shape: {
        name: 'quad_led_square_projector_cluster',
        positiveKeywords: ['four square led projectors', 'quad led headlights', 'eight eyes bugatti headlights', 'horizontal quad led'],
        incompatibleKeywords: ['round headlights', 'vertical slit']
      },
      front_intake_grille: {
        name: 'signature_bugatti_horseshoe_grille',
        positiveKeywords: ['horseshoe grille', 'central bugatti horseshoe', 'arch shaped front grille', 'bugatti macaron logo'],
        familySharedKeywords: ['horseshoe grille', 'central bugatti horseshoe', 'arch shaped front grille', 'bugatti macaron logo'], // every Bugatti
        incompatibleKeywords: ['kidney grille', 'singleframe', 'panamericana']
      },
      fender_architecture: {
        name: 'circular_ventilation_holes_on_front_fenders',
        positiveKeywords: ['circular fender holes', 'nine circular exhaust holes on front fenders', 'eb110 tribute fender holes'],
        incompatibleKeywords: ['smooth fenders without holes']
      },
      side_intake_type: {
        name: 'signature_sweeping_c_line',
        positiveKeywords: ['c-line', 'bugatti c-line', 'sweeping c-shape side contour', 'horseshoe side contour'],
        familySharedKeywords: ['c-line', 'bugatti c-line', 'sweeping c-shape side contour', 'horseshoe side contour'], // every Chiron
        incompatibleKeywords: ['straight waistline without c-line']
      },
      rear_architecture_and_exhaust: {
        name: 'vertically_stacked_dual_twin_exhaust_pipes_longtail',
        positiveKeywords: ['vertically stacked exhaust tips', 'stacked twin exhausts on each side', 'quad stacked exhaust pipes', 'extended longtail rear deck', 'full width horizontal led taillight bar'],
        incompatibleKeywords: ['central single exhaust', 'lower horizontal quad exhaust']
      },
      proportions: {
        name: 'longtail_high_speed_streamliner_hypercar',
        positiveKeywords: ['extended longtail rear', 'streamlined high speed hypercar stance', 'w16 hypercar silhouette'],
        incompatibleKeywords: ['compact roadster', 'suv']
      }
    }
  },

  // ── KIA EV9 ──
  {
    vehicleId: 'kia-ev9',
    make: 'Kia',
    model: 'EV9',
    generation: 'MV',
    proportionsDescription: 'Full-size electric 3-row SUV with boxy polygonal styling, vertical cube LED projector headlights, Digital Tiger Face, and geometric rear taillights',
    confusableWith: [],
    traits: {
      headlight_shape: {
        name: 'vertical_cube_projection_led_with_star_map_drl',
        positiveKeywords: ['vertical cube led', 'small cube projectors', 'star map drl', 'vertical headlights', 'geometric daytime running lights'],
        incompatibleKeywords: ['round headlights', 'swept horizontal sports car lamps']
      },
      front_intake_grille: {
        name: 'digital_tiger_face_closed_fascia',
        positiveKeywords: ['digital tiger face', 'closed electric grille', 'body-colored front panel with active air flap'],
        incompatibleKeywords: ['open radiator grille with mesh', 'horseshoe', 'double kidney']
      },
      roofline_greenhouse: {
        name: 'boxy_three_row_suv_upright_greenhouse',
        positiveKeywords: ['boxy suv roofline', 'upright 3-row suv', 'floating roof with dark pillars', 'angular d-pillar kink'],
        incompatibleKeywords: ['sloping sports car flyline', 'convertible soft top']
      },
      rear_architecture_and_exhaust: {
        name: 'star_map_vertical_geometric_led_taillights',
        positiveKeywords: ['vertical star map taillights', 'y-split vertical taillights', 'clean flush rear tailgate without exhaust'],
        incompatibleKeywords: ['quad exhaust pipes', 'central exhaust', 'active rear wing']
      },
      door_architecture: {
        name: 'flush_auto_deployable_door_handles',
        positiveKeywords: ['flush door handles', 'smooth flat door panels with geometric polygonal creases'],
        incompatibleKeywords: ['butterfly doors', 'scissor doors']
      },
      proportions: {
        name: 'bold_full_size_electric_suv',
        positiveKeywords: ['full-size electric suv', 'boxy geometric suv', 'tall ground clearance with large aerodynamic wheels'],
        incompatibleKeywords: ['low slung sports car', 'coupe', 'sedan']
      }
    }
  },

  // ── FERRARI 812 GTS ──
  {
    vehicleId: 'ferrari-812-gts',
    make: 'Ferrari',
    model: '812 GTS',
    generation: 'F152M',
    proportionsDescription: 'Front-mid V12 open-top spider with retractable hardtop, twin aerodynamic rear buttresses, long sculpted hood, and quad round exhaust pipes',
    confusableWith: [],
    traits: {
      headlight_shape: {
        name: 'swept_back_fender_led_slits',
        positiveKeywords: ['swept-back headlights', 'vertical led drl strip', 'fender mounted headlamps', 'slanted front lights'],
        incompatibleKeywords: ['pop-up', 'round headlights', 'horizontal quad led']
      },
      front_intake_grille: {
        name: 'wide_mouth_mesh_grille_with_hood_ducts',
        positiveKeywords: ['wide front mouth grille', 'mesh radiator intake', 'hood extraction vents', 'sculpted front nose'],
        incompatibleKeywords: ['spindle grille', 'panamericana', 'kidney grille']
      },
      roofline_greenhouse: {
        name: 'retractable_hardtop_with_twin_buttresses',
        positiveKeywords: ['twin rear buttresses', 'buttresses behind seats', 'open retractable hardtop', 'flying buttresses with rollover hoops', 'spider roofline'],
        incompatibleKeywords: ['fixed fastback coupe roof', 'panoramic glass roof', 'soft top canvas']
      },
      rear_architecture_and_exhaust: {
        name: 'quad_round_exhaust_tips_with_circular_lamps',
        positiveKeywords: ['quad round exhaust', 'four round exhaust tips', 'quad circular taillights', 'two round taillights on each side', 'aggressive rear diffuser'],
        incompatibleKeywords: ['center exit exhaust', 'vertical stacked exhaust']
      },
      proportions: {
        name: 'front_mid_v12_spider',
        positiveKeywords: ['front-mid engine spider', 'long hood short deck convertible', 'grand tourer proportions'],
        incompatibleKeywords: ['suv', 'cab forward mid engine prototype', 'sedan']
      }
    }
  },

  // ── FERRARI 812 COMPETIZIONE ──
  {
    vehicleId: 'ferrari-812-competizione',
    make: 'Ferrari',
    model: '812 Competizione',
    generation: 'F152M',
    proportionsDescription: 'Hardcore front-mid V12 track special with full-width transverse carbon hood blade, vortex generator louvres replacing rear glass, and rectangular exhaust outlets',
    confusableWith: [],
    traits: {
      hood_geometry: {
        name: 'transverse_carbon_fiber_blade',
        positiveKeywords: ['transverse carbon blade', 'carbon fiber blade across hood', 'hood air extraction blade', 'carbon transverse slat'],
        incompatibleKeywords: ['smooth flat hood without blade']
      },
      roofline_greenhouse: {
        name: 'vortex_generators_replacing_rear_screen',
        positiveKeywords: ['vortex generators on rear screen', 'aluminum rear screen with louvres', 'blind rear screen', 'vortex louvres', 'no rear glass'],
        incompatibleKeywords: ['clear glass rear window', 'convertible roof', 'open spider']
      },
      wing_and_spoiler_architecture: {
        name: 'prominent_full_width_rear_ducktail_spoiler',
        positiveKeywords: ['full-width rear spoiler', 'high upturned rear ducktail', 'prominent rear lip spoiler spanning entire tail'],
        incompatibleKeywords: ['swan neck wing', 'no spoiler']
      },
      rear_architecture_and_exhaust: {
        name: 'outboard_vertical_rectangular_exhausts',
        positiveKeywords: ['outboard rectangular exhaust pipes', 'vertical rectangular exhausts at diffuser edges', 'full-width diffuser'],
        incompatibleKeywords: ['quad round exhaust tips', 'central exhaust']
      },
      proportions: {
        name: 'extreme_front_mid_v12_track_car',
        positiveKeywords: ['hardcore front-mid v12 track car', 'wide track silhouette', 'aggressive aerodynamic body'],
        incompatibleKeywords: ['suv', 'sedan']
      }
    }
  },

  // ── FERRARI ROMA SPIDER ──
  {
    vehicleId: 'ferrari-roma-spider',
    make: 'Ferrari',
    model: 'Roma Spider',
    generation: 'F169',
    proportionsDescription: 'Front-mid V8 2+2 convertible with tailored soft top fabric roof, shark-nose body-colored perforated grille, and quad exhaust tips',
    confusableWith: [],
    traits: {
      front_intake_grille: {
        name: 'shark_nose_perforated_grid_grille',
        positiveKeywords: ['perforated body-colored grille', 'shark-nose front', 'monolithic front grille with holes', 'body color grille'],
        incompatibleKeywords: ['black mesh wide mouth', 'chrome slatted grille']
      },
      headlight_shape: {
        name: 'horizontal_linear_led_drl_slit',
        positiveKeywords: ['horizontal led slit dividing headlights', 'linear led bar through headlamps', 'horizontal drl strip'],
        incompatibleKeywords: ['round headlights', 'vertical slit']
      },
      roofline_greenhouse: {
        name: 'tailored_soft_top_fabric_roof',
        positiveKeywords: ['fabric soft top', 'canvas convertible roof', 'retractable soft top', 'roma spider roof'],
        incompatibleKeywords: ['fixed metal coupe roof', 'retractable hardtop with buttresses']
      },
      rear_architecture_and_exhaust: {
        name: 'quad_oval_exhaust_with_horizontal_gem_lamps',
        positiveKeywords: ['quad oval exhaust tips', 'slim horizontal led taillights', 'flush active rear spoiler'],
        incompatibleKeywords: ['round circular taillights', 'center exhaust']
      },
      proportions: {
        name: 'front_engine_2_plus_2_spider',
        positiveKeywords: ['front-engine convertible', 'elegant 2+2 spider silhouette', 'minimalist retro grand tourer'],
        incompatibleKeywords: ['mid-engine cab-forward', 'suv']
      }
    }
  },

  // ── FERRARI PUROSANGUE ──
  {
    vehicleId: 'ferrari-purosangue',
    make: 'Ferrari',
    model: 'Purosangue',
    generation: 'F175',
    proportionsDescription: 'High-riding 4-door 4-seater front-mid V12 with rear welcome suicide doors, split front lighting, and quad exhaust pipes',
    confusableWith: [],
    traits: {
      headlight_shape: {
        name: 'split_horizontal_drl_strip_and_lower_pods',
        positiveKeywords: ['split front lighting', 'ultra-slim horizontal drl strip', 'c-shaped front aero duct around lamps', 'hidden lower headlights'],
        incompatibleKeywords: ['large round headlights', 'vertical headlight cluster']
      },
      front_intake_grille: {
        name: 'smooth_closed_upper_nose_with_lower_intake',
        positiveKeywords: ['smooth front nose without upper grille', 'wide lower front bumper intake', 'lower carbon splitter'],
        incompatibleKeywords: ['massive upper grille', 'hexagonal honeycomb upper grille']
      },
      door_architecture: {
        name: 'rear_hinged_welcome_suicide_doors',
        positiveKeywords: ['rear-hinged doors', 'welcome doors', 'suicide doors', 'four-door sports body'],
        incompatibleKeywords: ['two-door coupe', 'sliding doors']
      },
      roofline_greenhouse: {
        name: 'four_door_coupe_suv_greenhouse',
        positiveKeywords: ['high-riding four-door silhouette', 'crossover roofline', 'four-door fastback'],
        incompatibleKeywords: ['two-door supercar flyline', 'convertible soft top']
      },
      rear_architecture_and_exhaust: {
        name: 'quad_round_exhaust_in_large_rear_diffuser',
        positiveKeywords: ['quad round exhaust pipes', 'two dual round exhaust tips', 'large rear diffuser', 'horizontal taillights connected by aero duct'],
        incompatibleKeywords: ['single exhaust', 'no exhaust']
      },
      proportions: {
        name: 'high_riding_front_mid_v12_active_crossover',
        positiveKeywords: ['high ground clearance', 'sports crossover stance', 'ferrari suv proportions', 'muscular wheel arches with floating cladding'],
        incompatibleKeywords: ['low slung mid-engine supercar', 'sedan']
      }
    }
  },

  // ── FERRARI F8 TRIBUTO / SPIDER ──
  {
    vehicleId: 'ferrari-f8-tributo',
    make: 'Ferrari',
    model: 'F8 Tributo',
    generation: 'F142MFL',
    proportionsDescription: 'Mid-engine V8 berlinetta with front S-Duct hood scoop, horizontal compact twin-element LED headlamps with L-shaped brake cooling intakes, and quad round taillights',
    confusableWith: [],
    traits: {
      headlight_shape: {
        name: 'horizontal_compact_led_with_l_shaped_cooling_air_intake',
        positiveKeywords: ['compact horizontal led headlights', 'l-shaped brake cooling air intake above lamps', 'horizontal led headlamps with upper intake slot'],
        incompatibleKeywords: ['long swept-back vertical headlights', 'dual projector vertical lights', 'round headlights']
      },
      hood_geometry: {
        name: 'central_s_duct_front_aero_channel',
        positiveKeywords: ['front s-duct channel', 's-duct hood scoop', 'central hood air exit duct'],
        incompatibleKeywords: ['smooth flat hood without s-duct']
      },
      rear_architecture_and_exhaust: {
        name: 'quad_round_taillights_with_dual_mid_height_exhaust',
        positiveKeywords: ['quad round circular taillights', 'four round taillights', 'two circular lamps on each side', 'dual round exhausts flanking license plate'],
        incompatibleKeywords: ['dual single round taillights', 'horizontal led blade taillights']
      },
      side_intake_type: {
        name: 'scalloped_side_air_intake_with_central_splitter',
        positiveKeywords: ['side air intake behind door', 'scalloped side air scoop', 'side intake with horizontal divider'],
        incompatibleKeywords: ['smooth side without intake', 'floating tendon door']
      },
      proportions: {
        name: 'mid_engine_v8_berlinetta',
        positiveKeywords: ['mid-engine supercar silhouette', 'cab-forward stance', 'louvered lexan engine cover'],
        incompatibleKeywords: ['front engine grand tourer', 'suv']
      }
    }
  },
  {
    vehicleId: 'ferrari-f8-spider',
    make: 'Ferrari',
    model: 'F8 Spider',
    generation: 'F142MFL',
    proportionsDescription: 'Mid-engine V8 retractable hardtop spider with front S-Duct, compact LED lamps with cooling intakes, twin rear flying buttresses, and quad round taillights',
    confusableWith: [],
    traits: {
      headlight_shape: {
        name: 'horizontal_compact_led_with_l_shaped_intake',
        positiveKeywords: ['compact horizontal led headlights', 'l-shaped air intake above lights'],
        incompatibleKeywords: ['long swept-back vertical headlights']
      },
      roofline_greenhouse: {
        name: 'retractable_hardtop_with_twin_buttresses',
        positiveKeywords: ['twin rear buttresses', 'spider retractable hardtop', 'flying buttresses with engine louvres'],
        incompatibleKeywords: ['fixed coupe roof', 'louvered lexan fastback rear glass']
      },
      rear_architecture_and_exhaust: {
        name: 'quad_round_taillights_with_dual_exhausts',
        positiveKeywords: ['quad round circular taillights', 'four round taillights', 'dual round exhaust tips'],
        incompatibleKeywords: ['single round taillights on each side']
      },
      proportions: {
        name: 'mid_engine_v8_spider',
        positiveKeywords: ['mid-engine convertible', 'spider proportions'],
        incompatibleKeywords: ['front engine coupe', 'suv']
      }
    }
  },

  // ── FERRARI 488 GTB / SPIDER ──
  {
    vehicleId: 'ferrari-488-gtb',
    make: 'Ferrari',
    model: '488 GTB',
    generation: 'F142M',
    proportionsDescription: 'Mid-engine V8 coupe with large scalloped side air intake divided by a horizontal central strake, dual projector headlamps, and dual round taillights',
    confusableWith: [],
    traits: {
      headlight_shape: {
        name: 'long_swept_back_vertical_projector_headlights',
        positiveKeywords: ['swept-back headlights', 'dual projector lenses swept up fenders', 'vertical led light pipe along outer edge'],
        incompatibleKeywords: ['compact horizontal led with intake above', 'horizontal slit']
      },
      side_intake_type: {
        name: 'scalloped_side_intake_with_horizontal_central_strake',
        positiveKeywords: ['scalloped side air intake', 'horizontal central strake dividing intake', 'side scoop divided by winglet', 'large door haunch air scoop'],
        incompatibleKeywords: ['smooth doors without intake', 's-duct hood scoop']
      },
      rear_architecture_and_exhaust: {
        name: 'dual_single_circular_taillights_with_twin_exhausts',
        positiveKeywords: ['dual single round taillights', 'one circular lamp on each side', 'dual round exhaust tips flanking license plate'],
        incompatibleKeywords: ['quad round taillights', 'four circular taillights', 'center quad exhaust']
      },
      hood_geometry: {
        name: 'dual_longitudinal_hood_ridges_without_s_duct',
        positiveKeywords: ['hood contours', 'dual hood creases without central s-duct hole'],
        incompatibleKeywords: ['through-body s-duct', 'transverse carbon blade']
      },
      proportions: {
        name: 'mid_engine_v8_berlinetta',
        positiveKeywords: ['mid-engine supercar', 'low slung cab forward', 'glass rear engine cover'],
        incompatibleKeywords: ['front engine grand tourer', 'suv']
      }
    }
  },
  {
    vehicleId: 'ferrari-488-spider',
    make: 'Ferrari',
    model: '488 Spider',
    generation: 'F142M',
    proportionsDescription: 'Retractable hardtop convertible mid-engine V8 with scalloped side scoops divided by horizontal strake and flying buttresses',
    confusableWith: [],
    traits: {
      headlight_shape: {
        name: 'long_swept_back_vertical_headlights',
        positiveKeywords: ['swept-back headlights', 'projector headlights'],
        incompatibleKeywords: ['compact horizontal led with intake above']
      },
      side_intake_type: {
        name: 'scalloped_side_scoop_with_strake',
        positiveKeywords: ['scalloped side air scoop', 'horizontal strake in side intake'],
        incompatibleKeywords: ['smooth doors']
      },
      roofline_greenhouse: {
        name: 'retractable_hardtop_with_flying_buttresses',
        positiveKeywords: ['flying buttresses', 'retractable hardtop', 'vertical rear window between buttresses'],
        incompatibleKeywords: ['sloping glass rear engine hatch', 'fixed roof']
      },
      rear_architecture_and_exhaust: {
        name: 'single_round_taillights_with_twin_exhausts',
        positiveKeywords: ['dual single circular taillights', 'one round lamp on each side', 'dual exhaust tips'],
        incompatibleKeywords: ['quad round circular taillights']
      }
    }
  },

  // ── KOENIGSEGG JESKO ATTACK & ABSOLUT ──
  {
    vehicleId: 'koenigsegg-jesko-attack',
    make: 'Koenigsegg',
    model: 'Jesko Attack',
    generation: 'Jesko',
    proportionsDescription: 'High-downforce megacar featuring massive top-mounted active boomerang rear wing, wraparound canopy, and deep front carbon splitter',
    confusableWith: [],
    traits: {
      wing_and_spoiler_architecture: {
        name: 'gigantic_top_mounted_active_boomerang_rear_wing',
        positiveKeywords: ['giant top-mounted boomerang rear wing', 'boomerang wing', 'active carbon rear wing with top pylons', 'jesko rear wing', 'massive double-profile rear wing', 'top-mounted rear wing', 'large rear wing', 'massive rear wing'],
        incompatibleKeywords: ['twin vertical fins without wing', 'no rear wing', 'flush rear deck']
      },
      roofline_greenhouse: {
        name: 'fighter_jet_wraparound_visor_canopy',
        positiveKeywords: ['fighter jet canopy', 'wraparound visor windshield', 'curved panoramic windshield', 'helmet visor cockpit'],
        incompatibleKeywords: ['upright windshield', 'four-door sedan greenhouse']
      },
      door_architecture: {
        name: 'dihedral_synchro_helix_actuation_doors',
        positiveKeywords: ['dihedral synchro-helix doors', 'koenigsegg doors', 'doors rotating outward and upward'],
        incompatibleKeywords: ['conventional front-hinged doors', 'gullwing']
      },
      rear_architecture_and_exhaust: {
        name: 'central_high_mounted_exhaust_outlet',
        positiveKeywords: ['central high-mounted exhaust', 'center exhaust outlet in rear mesh', 'extreme carbon diffuser with strakes'],
        incompatibleKeywords: ['quad corner exhaust tips', 'no exhaust']
      },
      proportions: {
        name: 'extreme_track_megacar',
        positiveKeywords: ['extreme track hypercar stance', 'low slung cab forward silhouette', 'carbon monocoque track car', 'jesko attack'],
        incompatibleKeywords: ['grand tourer', 'suv', 'sedan']
      }
    }
  },
  {
    vehicleId: 'koenigsegg-jesko-absolut',
    make: 'Koenigsegg',
    model: 'Jesko Absolut',
    generation: 'Jesko',
    proportionsDescription: 'Low-drag maximum-velocity megacar featuring twin vertical stabilizer fins, elongated rear deck, NO giant rear wing, and rear aero dish wheels',
    confusableWith: [],
    traits: {
      wing_and_spoiler_architecture: {
        name: 'twin_vertical_stabilizer_fins_low_drag',
        positiveKeywords: ['twin vertical stabilizer fins', 'fighter-jet vertical fins', 'two vertical fins on rear deck', 'no giant rear wing', 'wingless rear deck', 'low drag tail'],
        incompatibleKeywords: ['giant top-mounted boomerang rear wing', 'boomerang wing', 'massive rear wing']
      },
      roofline_greenhouse: {
        name: 'fighter_jet_canopy_with_elongated_tail',
        positiveKeywords: ['wraparound visor canopy', 'elongated rear clamshell', 'extended streamlined tail'],
        incompatibleKeywords: ['upright sedan windshield']
      },
      door_architecture: {
        name: 'dihedral_synchro_helix_actuation_doors',
        positiveKeywords: ['dihedral synchro-helix doors', 'koenigsegg doors'],
        incompatibleKeywords: ['conventional front-hinged doors']
      },
      rear_architecture_and_exhaust: {
        name: 'central_high_mounted_exhaust_with_extended_diffuser',
        positiveKeywords: ['central exhaust outlet', 'elongated rear diffuser', 'extended low-drag tail'],
        incompatibleKeywords: ['quad exhausts']
      },
      proportions: {
        name: 'maximum_speed_streamliner_megacar',
        positiveKeywords: ['streamlined hypercar', 'low drag high speed silhouette', 'rear aero wheel covers', 'jesko absolut'],
        incompatibleKeywords: ['high downforce track wing', 'suv']
      }
    }
  },

  // ── KOENIGSEGG REGERA ──
  {
    vehicleId: 'koenigsegg-regera',
    make: 'Koenigsegg',
    model: 'Regera',
    generation: 'Regera',
    proportionsDescription: 'Direct-drive luxury megacar with single large central fish-tail oval titanium exhaust, folding top-mounted rear wing, and Autoskin hydraulics',
    confusableWith: [],
    traits: {
      rear_architecture_and_exhaust: {
        name: 'central_fish_tail_oval_titanium_exhaust',
        positiveKeywords: ['central fish-tail exhaust', 'wide oval titanium exhaust in center of diffuser', 'akrapovic titanium fish-tail exhaust', 'folding top-mounted rear wing'],
        incompatibleKeywords: ['twin round exhausts', 'quad corner exhausts', 'high mounted center exhaust']
      },
      roofline_greenhouse: {
        name: 'wraparound_visor_canopy_with_detachable_roof',
        positiveKeywords: ['wraparound visor windshield', 'detachable hardtop', 'autoskin hydraulic panels'],
        incompatibleKeywords: ['fixed metal roof without targa option']
      },
      door_architecture: {
        name: 'dihedral_synchro_helix_actuation_doors',
        positiveKeywords: ['dihedral synchro-helix doors', 'koenigsegg doors'],
        incompatibleKeywords: ['scissor doors', 'butterfly doors']
      },
      proportions: {
        name: 'luxury_grand_touring_megacar',
        positiveKeywords: ['luxury megacar stance', 'flowing streamlined body', 'clean rear deck without permanent high wing'],
        incompatibleKeywords: ['suv', 'sedan']
      }
    }
  },

  // ── KOENIGSEGG AGERA RS ──
  {
    vehicleId: 'koenigsegg-agera-rs',
    make: 'Koenigsegg',
    model: 'Agera RS',
    generation: 'Agera',
    proportionsDescription: 'Lightweight carbon hypercar with central oval exhaust, top-mounted active rear wing with endplates, and classic Agera clamshell',
    confusableWith: [],
    traits: {
      wing_and_spoiler_architecture: {
        name: 'active_rear_wing_with_carbon_endplates',
        positiveKeywords: ['active rear wing on dual pylons', 'carbon wing with endplates', 'top-exit rear wing'],
        incompatibleKeywords: ['no wing', 'twin vertical fins only']
      },
      rear_architecture_and_exhaust: {
        name: 'central_single_oval_exhaust_outlet',
        positiveKeywords: ['central oval exhaust outlet', 'single large center exhaust', 'oval led taillights'],
        incompatibleKeywords: ['quad exhausts', 'fish-tail exhaust']
      },
      roofline_greenhouse: {
        name: 'classic_agera_wraparound_visor',
        positiveKeywords: ['wraparound windshield', 'detachable hardtop roof'],
        incompatibleKeywords: ['upright windshield']
      }
    }
  },

  // ── KOENIGSEGG CC850 ──
  {
    vehicleId: 'koenigsegg-cc850',
    make: 'Koenigsegg',
    model: 'CC850',
    generation: 'CC850',
    proportionsDescription: 'CC8S 20th anniversary homage with retro teardrop greenhouse, triple round circular taillights in black horizontal panel, and phone-dial wheels',
    confusableWith: [],
    traits: {
      rear_architecture_and_exhaust: {
        name: 'triple_round_cluster_taillights_in_horizontal_panel',
        positiveKeywords: ['triple round taillights', 'three round lights on each side in black panel', 'retro round taillight cluster', 'central exhaust'],
        incompatibleKeywords: ['full width horizontal light bar', 'vertical taillights']
      },
      headlight_shape: {
        name: 'rounded_teardrop_retro_headlights',
        positiveKeywords: ['rounded teardrop headlights', 'clean retro headlamps', 'cc8s tribute lights'],
        incompatibleKeywords: ['sharp angular led blades']
      },
      roofline_greenhouse: {
        name: 'retro_clean_teardrop_cockpit',
        positiveKeywords: ['clean teardrop cockpit', 'detachable hardtop roof', 'telephone-dial wheels'],
        incompatibleKeywords: ['extreme track aero package']
      }
    }
  },

  // ── KOENIGSEGG ONE:1 ──
  {
    vehicleId: 'koenigsegg-one-1',
    make: 'Koenigsegg',
    model: 'One:1',
    generation: 'Agera',
    proportionsDescription: '1:1 power-to-weight megacar with roof-mounted air intake scoop extending directly into active swan-neck rear wing and dual front dive planes',
    confusableWith: [],
    traits: {
      roofline_greenhouse: {
        name: 'roof_mounted_air_scoop_connected_to_wing',
        positiveKeywords: ['roof-mounted air scoop', 'central roof intake running into rear wing', 'roof snorkel connected to wing pylon'],
        incompatibleKeywords: ['smooth roof without scoop']
      },
      wing_and_spoiler_architecture: {
        name: 'top_mounted_swan_neck_double_wing',
        positiveKeywords: ['top-mounted swan-neck rear wing', 'active double-surface rear wing', 'carbon rear wing linked to roof pylon'],
        incompatibleKeywords: ['flush rear spoiler', 'no wing']
      },
      fender_architecture: {
        name: 'dual_front_carbon_canards_dive_planes',
        positiveKeywords: ['carbon dive planes on front bumper', 'front canards', 'front louvres in carbon fenders'],
        incompatibleKeywords: ['smooth front bumper without dive planes']
      }
    }
  },

  // ── BUGATTI CHIRON PUR SPORT / SPORT / VEYRON / DIVO / BOLIDE / TOURBILLON ──
  {
    vehicleId: 'bugatti-chiron-pur-sport',
    make: 'Bugatti',
    model: 'Chiron Pur Sport',
    generation: 'Chiron',
    proportionsDescription: 'Agility-focused hypercar with massive fixed 1.9-metre carbon rear wing, split front splitter, enlarged horseshoe, and titanium exhaust',
    confusableWith: [],
    traits: {
      wing_and_spoiler_architecture: {
        name: 'massive_fixed_carbon_rear_wing_1_9_metre',
        positiveKeywords: ['fixed 1.9-metre rear wing', 'fixed 1.9m', 'pur sport rear wing','massive fixed carbon rear wing', 'inward-angled rear wing pylons', 'fixed rear wing with bugatti lettering'],
        incompatibleKeywords: ['active pop-up spoiler', 'no rear wing', 'twin stabilizer fins']
      },
      front_intake_grille: {
        name: 'enlarged_horseshoe_grille_with_split_splitter',
        positiveKeywords: ['enlarged horseshoe grille', 'huge front corner air intakes', 'prominent front splitter with vertical endplates'],
        incompatibleKeywords: ['small chrome horseshoe', 'kidney grille']
      },
      rear_architecture_and_exhaust: {
        name: 'dual_3d_printed_titanium_exhaust_tips',
        positiveKeywords: ['3d-printed titanium exhaust tips', 'dual round upward-angled center exhaust pipes', 'titanium central exhaust', 'full-width horizontal led taillight bar'],
        incompatibleKeywords: ['quad vertically stacked exhausts', 'quad horizontal row exhaust']
      },
      proportions: {
        name: 'hypercar_track_stance',
        positiveKeywords: ['widebody hypercar', 'magnesium aero blade wheels', 'negative camber agile track stance'],
        incompatibleKeywords: ['suv', 'sedan']
      }
    }
  },
  {
    vehicleId: 'bugatti-chiron-sport',
    make: 'Bugatti',
    model: 'Chiron Sport',
    generation: 'Chiron',
    proportionsDescription: 'Track-oriented Chiron with quad round grouped central exhaust pipes, carbon windscreen wipers, and horseshoe grille',
    confusableWith: [],
    traits: {
      rear_architecture_and_exhaust: {
        name: 'quad_round_grouped_central_exhaust_pipes',
        positiveKeywords: ['quad round exhaust pipes grouped in center', 'four circular exhaust tips in horizontal row', 'central quad round exhausts', 'active pop-up rear wing'],
        incompatibleKeywords: ['vertically stacked twin twin exhausts', 'fixed 1.9m wing', 'dual titanium tips']
      },
      front_intake_grille: {
        name: 'signature_bugatti_horseshoe_grille',
        positiveKeywords: ['horseshoe grille', 'bugatti macaron emblem', 'quad led headlights'],
        familySharedKeywords: ['horseshoe grille', 'bugatti macaron emblem', 'quad led headlights'], // every Chiron
        incompatibleKeywords: ['singleframe', 'double kidney']
      }
    }
  },
  {
    vehicleId: 'bugatti-veyron',
    make: 'Bugatti',
    model: 'Veyron 16.4',
    generation: 'EB 16.4',
    proportionsDescription: 'Iconic EB 16.4 hypercar with rounded curvaceous dome proportions, chrome-surround horseshoe grille, and dual top engine air snorkels behind cabin',
    confusableWith: [],
    traits: {
      front_intake_grille: {
        name: 'upright_chrome_surround_horseshoe_grille',
        positiveKeywords: ['upright horseshoe grille with chrome surround', 'bugatti macaron logo on chrome horseshoe', 'rounded front air intakes'],
        incompatibleKeywords: ['full width light bar', 'quad square led projectors', 'sharp angular front']
      },
      roofline_greenhouse: {
        name: 'rounded_dome_cabin_with_dual_top_air_snorkels',
        positiveKeywords: ['twin polished aluminum engine air snorkels', 'dual top engine air intakes behind headrests', 'rounded dome roofline'],
        incompatibleKeywords: ['sharp angular roof', 'flat engine cover']
      },
      rear_architecture_and_exhaust: {
        name: 'dual_circular_rear_taillight_pods',
        positiveKeywords: ['dual round taillights on each side', 'circular taillight pods', 'central rectangular exhaust pipe', 'active rear wing with airbrake function'],
        incompatibleKeywords: ['full width horizontal led light bar', 'quad stacked exhaust']
      },
      proportions: {
        name: 'rounded_voluptuous_w16_hypercar',
        positiveKeywords: ['rounded bulbous proportions', 'two-tone color scheme', 'curvaceous hypercar body'],
        incompatibleKeywords: ['sharp knife-edge creases', 'suv']
      }
    }
  },
  {
    vehicleId: 'bugatti-divo',
    make: 'Bugatti',
    model: 'Divo',
    generation: 'Divo',
    proportionsDescription: 'Coachbuilt track hypercar with 3D finned matrix taillights, angular front LED blade headlights, shortened C-line, and wide active rear wing with central shark fin',
    confusableWith: [],
    traits: {
      headlight_shape: {
        name: 'ultra_slim_horizontal_led_blades_with_outer_vents',
        positiveKeywords: ['ultra-slim horizontal led headlights', 'angular led blade headlamps', 'vertical outer air curtains in front fenders'],
        incompatibleKeywords: ['four square led eyes', 'round headlights']
      },
      rear_architecture_and_exhaust: {
        name: '3d_finned_parametric_matrix_led_taillights',
        positiveKeywords: ['3d finned taillights', 'parametric matrix rear led fins', 'central shark fin', 'wide fixed active rear wing', 'quad rectangular exhaust pipes in center'],
        incompatibleKeywords: ['continuous straight led light bar', 'round taillights']
      },
      side_intake_type: {
        name: 'shortened_angular_c_line_contour',
        positiveKeywords: ['narrowed c-line', 'shortened side c-curve', 'sculpted side air scoop with central carbon divider'],
        incompatibleKeywords: ['full traditional round c-line']
      }
    }
  },
  {
    vehicleId: 'bugatti-bolide',
    make: 'Bugatti',
    model: 'Bolide',
    generation: 'Bolide',
    proportionsDescription: 'Extreme track-only hypercar with X-shaped headlights and X-shaped taillights, massive roof scoop, and Le Mans prototype aerodynamics',
    confusableWith: [],
    traits: {
      headlight_shape: {
        name: 'x_shaped_front_led_headlights',
        positiveKeywords: ['x-shaped headlights', 'x-signature front lights', 'le mans prototype front aero'],
        incompatibleKeywords: ['horizontal square led eyes', 'round lights']
      },
      rear_architecture_and_exhaust: {
        name: 'x_shaped_led_taillights_with_central_quad_exhaust',
        positiveKeywords: ['x-shaped taillights', 'x-signature rear led lamps', 'quad central high-mounted exhausts framed by x-lights', 'towering multi-element rear wing'],
        incompatibleKeywords: ['single straight light strip', 'round taillights']
      },
      roofline_greenhouse: {
        name: 'prototype_cockpit_with_dimpled_roof_scoop',
        positiveKeywords: ['massive roof air scoop with morphable skin', 'le mans prototype cockpit', 'shark fin spine connecting scoop to wing'],
        incompatibleKeywords: ['standard road car roof']
      }
    }
  },
  {
    vehicleId: 'bugatti-tourbillon',
    make: 'Bugatti',
    model: 'Tourbillon',
    generation: 'Tourbillon',
    proportionsDescription: 'Next-gen hybrid hypercar with dihedral doors, illuminated horseshoe grille integrated into aero nose, and full-width illuminated BUGATTI rear light ribbon',
    confusableWith: [],
    traits: {
      front_intake_grille: {
        name: 'aero_integrated_illuminated_horseshoe_grille',
        positiveKeywords: ['aerodynamic horseshoe grille', 'forward-jutting nose with floating fenders', 'illuminated bugatti macaron'],
        incompatibleKeywords: ['conventional square bumper']
      },
      door_architecture: {
        name: 'dihedral_gullwing_doors',
        positiveKeywords: ['dihedral doors opening upward and forward', 'electrically actuated gullwing-dihedral doors'],
        incompatibleKeywords: ['conventional front-hinged doors']
      },
      rear_architecture_and_exhaust: {
        name: 'sweeping_curved_led_ribbon_with_illuminated_bugatti',
        positiveKeywords: ['curved sweeping led rear ribbon', 'illuminated bugatti script across rear', 'giant stepped rear diffuser'],
        incompatibleKeywords: ['straight horizontal light bar', 'stacked quad exhausts']
      }
    }
  },

  // ── MCLAREN 600LT / 750S / SENNA / SPEEDTAIL ──
  {
    vehicleId: 'mclaren-600lt',
    make: 'McLaren',
    model: '600LT',
    generation: 'Sports Series',
    proportionsDescription: 'Longtail Sports Series with signature top-exit exhausts exiting straight up through rear engine deck, fixed rear wing, and extended carbon splitter',
    confusableWith: [],
    traits: {
      rear_architecture_and_exhaust: {
        name: 'top_exit_upward_firing_exhaust_pipes',
        positiveKeywords: ['top-exit exhaust', 'exhaust exiting straight up through rear engine deck', 'top-mounted exhaust tips on rear deck', 'exhaust heat shields on engine cover'],
        incompatibleKeywords: ['lower bumper exhaust', 'exhaust exiting through diffuser', 'quad exhaust']
      },
      wing_and_spoiler_architecture: {
        name: 'fixed_carbon_fiber_rear_wing',
        positiveKeywords: ['fixed rear wing on rear deck', 'carbon rear wing with endplates', 'extended carbon rear diffuser'],
        incompatibleKeywords: ['active pop-up airbrake flush with body', 'no rear wing']
      },
      front_intake_grille: {
        name: 'extended_carbon_front_splitter_with_winglets',
        positiveKeywords: ['extended carbon front splitter', 'side aero winglets on front bumper', 'carbon side skirts with 600lt branding'],
        incompatibleKeywords: ['clean 570s bumper without splitter winglets']
      },
      proportions: {
        name: 'longtail_sports_series_stance',
        positiveKeywords: ['elongated longtail rear', 'carbon lightweight track silhouette', 'dihedral doors'],
        incompatibleKeywords: ['suv', 'sedan']
      }
    }
  },
  {
    vehicleId: 'mclaren-750s',
    make: 'McLaren',
    model: '750S',
    generation: 'Super Series',
    proportionsDescription: 'Super Series supercar with central high-exit stainless steel exhaust pipe, 20% larger raised active rear wing, and narrower eye-socket headlights',
    confusableWith: [],
    traits: {
      rear_architecture_and_exhaust: {
        name: 'central_high_exit_stainless_steel_exhaust',
        positiveKeywords: ['central high-exit exhaust', 'single central exhaust pipe exiting through upper rear mesh', 'f1-inspired central exhaust', 'raised active rear wing with central cutout'],
        incompatibleKeywords: ['dual round outer exhausts', 'quad exhaust pipes', 'top-exit vertical exhausts']
      },
      headlight_shape: {
        name: 'narrower_eye_socket_headlamps_with_body_color_surrounds',
        positiveKeywords: ['narrower eye-socket headlight recesses', 'body-colored headlight surrounds', 'integrated led headlamp sockets'],
        incompatibleKeywords: ['deep dark carbon eye sockets of 720s', 'speedmark lamps']
      },
      wing_and_spoiler_architecture: {
        name: 'raised_active_rear_wing_20_percent_larger',
        positiveKeywords: ['raised active rear wing', 'larger active airbrake wing', 'extended rear spoiler with central exhaust notch'],
        incompatibleKeywords: ['fixed giant swan-neck wing', 'no rear wing']
      }
    }
  },
  {
    vehicleId: 'mclaren-senna',
    make: 'McLaren',
    model: 'Senna',
    generation: 'Ultimate Series',
    proportionsDescription: 'Track-focused hypercar with giant top-mounted swan-neck active rear wing, glazed lower door glass panels, and triple high-exit central exhausts',
    confusableWith: [],
    traits: {
      wing_and_spoiler_architecture: {
        name: 'giant_top_mounted_swan_neck_active_rear_wing',
        positiveKeywords: ['giant swan-neck rear wing', 'top-mounted carbon active rear wing', 'massive double-element rear wing towering above roofline', 'senna rear wing'],
        incompatibleKeywords: ['flush active spoiler', 'no rear wing', 'small lip spoiler']
      },
      door_architecture: {
        name: 'dihedral_doors_with_glazed_lower_glass_panels',
        positiveKeywords: ['see-through lower door glass', 'glazed door panels', 'transparent glass insert in doors', 'dihedral doors with upper and lower glass'],
        incompatibleKeywords: ['solid carbon door panels without glass']
      },
      rear_architecture_and_exhaust: {
        name: 'triple_or_dual_high_mounted_central_exhausts',
        positiveKeywords: ['triple central high-mounted exhaust pipes', 'slash-cut exhaust tips exiting from rear deck', 'colossal stepped rear carbon diffuser'],
        incompatibleKeywords: ['lower diffuser exhausts', 'side exit exhaust']
      },
      proportions: {
        name: 'brutal_form_follows_function_track_hypercar',
        positiveKeywords: ['brutal aerodynamic track car silhouette', 'active front aero flaps in intakes', 'roof snorkel air scoop'],
        incompatibleKeywords: ['elegant grand tourer', 'suv']
      }
    }
  },
  {
    vehicleId: 'mclaren-speedtail',
    make: 'McLaren',
    model: 'Speedtail',
    generation: 'Ultimate Series',
    proportionsDescription: 'Hyper-GT streamliner with 3-seat central driving position, elongated teardrop tail, flexible carbon active ailerons, and static front wheel aero covers',
    confusableWith: [],
    traits: {
      proportions: {
        name: 'ultra_long_streamlined_teardrop_body',
        positiveKeywords: ['ultra-long teardrop streamliner body', 'extended streamlined tail', '5.2-metre hyper-gt silhouette', '3-seat central driving cockpit'],
        incompatibleKeywords: ['short rear overhang', 'tall track wing', 'suv']
      },
      wing_and_spoiler_architecture: {
        name: 'seamless_flexible_carbon_active_ailerons',
        positiveKeywords: ['flexible carbon active ailerons', 'seamless rear ailerons bending upward without panel gaps', 'flush longtail rear'],
        incompatibleKeywords: ['raised wing with pylons', 'fixed carbon wing']
      },
      fender_architecture: {
        name: 'static_aerodynamic_carbon_front_wheel_covers',
        positiveKeywords: ['static front wheel aero covers', 'enclosed carbon front wheel discs', 'smooth aerodynamic wheel covers'],
        incompatibleKeywords: ['open multi-spoke alloy wheels on all corners']
      },
      headlight_shape: {
        name: 'razor_thin_horizontal_led_slits',
        positiveKeywords: ['ultra-slim horizontal led headlamps', 'minimalist front light slits'],
        incompatibleKeywords: ['large eye socket headlamps', 'round lights']
      }
    }
  },

  // ── MASERATI MC12 ──
  {
    vehicleId: 'maserati-mc12',
    make: 'Maserati',
    model: 'MC12',
    generation: 'MC12',
    proportionsDescription: 'FIA GT homologation hypercar built on Enzo chassis with full-width rear carbon wing, removable targa roof, and elongated trident nose',
    confusableWith: [],
    traits: {
      wing_and_spoiler_architecture: {
        name: 'colossal_full_width_rear_carbon_wing',
        positiveKeywords: ['giant full-width rear wing', 'over 2-metre wide carbon rear wing', 'homologation race wing spanning full body width'],
        incompatibleKeywords: ['flush active lip', 'no rear wing']
      },
      front_intake_grille: {
        name: 'elongated_low_oval_grille_with_maserati_trident',
        positiveKeywords: ['low oval grille with prominent trident', 'elongated nose with hood extraction louvres', 'blue and white livery or dark blue paint'],
        incompatibleKeywords: ['vertical slat grille', 'panamericana']
      },
      roofline_greenhouse: {
        name: 'extended_cockpit_with_removable_targa_hardtop',
        positiveKeywords: ['removable targa roof panel', 'elongated low cockpit', 'rear windowless engine deck with air scoop'],
        incompatibleKeywords: ['four-door sedan roofline']
      },
      proportions: {
        name: 'exceptionally_long_and_wide_fia_gt_homologation',
        positiveKeywords: ['long low wide homologation racecar', 'extreme width and length', 'enzo-derived prototype proportions'],
        incompatibleKeywords: ['compact roadster', 'suv']
      }
    }
  },

  // ── PORSCHE 911 GT2 RS / 911 DAKAR / TAYCAN ──
  {
    vehicleId: 'porsche-911-gt2-rs',
    make: 'Porsche',
    model: '911 GT2 RS',
    generation: '991.2',
    proportionsDescription: 'Extreme twin-turbo flat-6 track car with dual NACA ducts on carbon hood, large side air intakes ahead of rear wheels, and massive fixed carbon wing',
    confusableWith: [],
    traits: {
      hood_geometry: {
        name: 'dual_naca_air_intake_ducts_on_carbon_hood',
        positiveKeywords: ['dual naca ducts on hood', 'twin naca vents in carbon bonnet', 'carbon fiber hood with naca ducts'],
        incompatibleKeywords: ['smooth hood without naca ducts', 'large dual extraction nostrils']
      },
      side_intake_type: {
        name: 'large_rear_fender_turbo_air_intakes',
        positiveKeywords: ['large side air intakes in rear fenders', 'turbo side scoops ahead of rear wheels', 'wide turbo rear haunches with intakes'],
        incompatibleKeywords: ['smooth rear fenders without side air intakes (gt3)']
      },
      wing_and_spoiler_architecture: {
        name: 'massive_fixed_carbon_rear_wing_with_endplates',
        positiveKeywords: ['massive fixed carbon rear wing', 'tall aluminum wing uprights', 'prominent rear wing endplates'],
        incompatibleKeywords: ['retractable pop-up spoiler', 'no rear wing', 'ducktail spoiler']
      },
      rear_architecture_and_exhaust: {
        name: 'dual_large_round_titanium_exhaust_outlets',
        positiveKeywords: ['dual large round titanium exhaust tips', 'two wide circular exhaust outlets in diffuser', 'intercooler water spray vents in rear bumper'],
        incompatibleKeywords: ['central dual exhaust (gt3)', 'quad exhaust tips']
      },
      proportions: {
        name: 'extreme_widebody_911_turbo_track_weapon',
        positiveKeywords: ['widebody 911 track stance', 'flared wheel arches with front fender vents', 'weissach package carbon roof and hood'],
        incompatibleKeywords: ['suv', 'cabriolet']
      }
    }
  },
  {
    vehicleId: 'porsche-911-dakar',
    make: 'Porsche',
    model: '911 Dakar',
    generation: '992',
    proportionsDescription: 'All-terrain 911 with +50mm lifted suspension, knobby all-terrain tires, red forged aluminum recovery hooks, and fixed CFRP ducktail spoiler',
    confusableWith: [],
    traits: {
      proportions: {
        name: 'lifted_all_terrain_off_road_sports_car',
        positiveKeywords: ['lifted ride height', 'high ground clearance', 'knobby all-terrain tires', 'pirelli scorpion all-terrain tires', 'black plastic wheel arch cladding', 'roughroads livery'],
        incompatibleKeywords: ['ultra-low slammed track car', 'low profile slick racing tires']
      },
      front_intake_grille: {
        name: 'stainless_steel_skid_plate_and_red_recovery_eye',
        positiveKeywords: ['red forged aluminum recovery hook', 'stainless steel front skid plate', 'mesh intake with rock guards'],
        incompatibleKeywords: ['low carbon track splitter']
      },
      wing_and_spoiler_architecture: {
        name: 'fixed_lightweight_cfrp_ducktail_rear_spoiler',
        positiveKeywords: ['fixed ducktail spoiler', 'cfrp rear spoiler', 'integrated rear spoiler lip'],
        incompatibleKeywords: ['massive towering swan neck wing', 'pop-up electric spoiler']
      },
      hood_geometry: {
        name: 'gt3_style_dual_air_extraction_nostrils',
        positiveKeywords: ['dual air extraction vents in front hood', 'cfra lightweight hood'],
        incompatibleKeywords: ['transverse blade', 'smooth hood']
      }
    }
  },
  {
    vehicleId: 'porsche-taycan',
    make: 'Porsche',
    model: 'Taycan',
    generation: 'J1',
    proportionsDescription: 'Pure electric sports sedan with four-point LED matrix headlights in vertical air curtains, closed aero nose, and full-width glass light strip',
    confusableWith: [],
    traits: {
      headlight_shape: {
        name: 'floating_four_point_led_in_vertical_air_curtains',
        positiveKeywords: ['four-point led headlights', 'floating headlamp units', 'vertical air curtain channel flanking headlights', 'matrix led lamps in recesses'],
        incompatibleKeywords: ['round circular headlights (911)', 'oval headlights', 'fried egg']
      },
      front_intake_grille: {
        name: 'smooth_closed_aerodynamic_nose',
        positiveKeywords: ['closed front nose', 'smooth electric front fascia with lower active louvres', 'no upper radiator grille'],
        incompatibleKeywords: ['open radiator grille with chrome slats', 'singleframe', 'double kidney']
      },
      rear_architecture_and_exhaust: {
        name: 'continuous_full_width_glass_light_strip_with_porsche_script',
        positiveKeywords: ['full-width continuous glass light strip', 'three-dimensional illuminated porsche lettering', 'clean flush rear bumper without exhaust tips', 'no exhaust'],
        incompatibleKeywords: ['dual exhaust tips', 'quad exhaust pipes', 'central exhaust']
      },
      roofline_greenhouse: {
        name: 'four_door_sports_sedan_flyline',
        positiveKeywords: ['four-door sports saloon flyline', 'sloping rear roofline with flush glass', 'panoramic fixed glass roof'],
        incompatibleKeywords: ['two-door coupe', 'tall suv roofline']
      },
      proportions: {
        name: 'wide_low_slung_electric_performance_sedan',
        positiveKeywords: ['wide low-slung electric sedan', 'muscular rear haunches', 'aerodynamic flush door handles'],
        incompatibleKeywords: ['suv', 'tall hatchback']
      }
    }
  },

  // ── LAMBORGHINI URUS ──
  {
    vehicleId: 'lamborghini-urus',
    make: 'Lamborghini',
    model: 'Urus',
    generation: 'Urus',
    proportionsDescription: 'Super SUV with hexagonal front air intakes, Y-shaped daytime running lamps, high ground clearance, coupe roofline, and quad exhaust pipes',
    confusableWith: [],
    traits: {
      front_intake_grille: {
        name: 'massive_hexagonal_mesh_intake_with_y_aero_motifs',
        positiveKeywords: ['massive hexagonal front grille', 'y-shaped horizontal aero slats in grille', 'aggressive angular front bumper intakes'],
        incompatibleKeywords: ['smooth closed front nose', 'round mouth grille', 'chrome slatted grille']
      },
      headlight_shape: {
        name: 'sharp_horizontal_led_with_y_shaped_drl',
        positiveKeywords: ['y-shaped daytime running lights', 'sharp angular led headlights', 'horizontal y-motif led'],
        incompatibleKeywords: ['round headlights', 'vertical slit headlights']
      },
      proportions: {
        name: 'high_performance_super_suv_coupe_silhouette',
        positiveKeywords: ['high ground clearance super suv', 'sloping coupe-suv roofline', 'muscular angular hexagonal wheel arches', 'tall muscular stance'],
        incompatibleKeywords: ['low slung mid engine supercar', 'sedan']
      },
      rear_architecture_and_exhaust: {
        name: 'quad_round_or_oval_exhaust_with_y_motif_taillights',
        positiveKeywords: ['quad exhaust pipes', 'four round exhaust tips in rear diffuser', 'y-shaped horizontal led taillights', 'rear roof spoiler'],
        incompatibleKeywords: ['single exhaust', 'no exhaust']
      }
    }
  },

  // ── HONG KONG ROAD CARS: EVERYDAY VEHICLES ──
  {
    vehicleId: 'toyota-corolla',
    make: 'Toyota',
    model: 'Corolla',
    generation: 'E210',
    proportionsDescription: 'Modern compact sedan/hatchback with wide trapezoidal black lower bumper grille, J-shaped LED headlights, and centered Toyota emblem',
    confusableWith: [],
    traits: {
      front_intake_grille: {
        name: 'wide_trapezoidal_lower_mesh_grille',
        positiveKeywords: ['large trapezoidal lower bumper grille', 'wide black mesh lower intake', 'slim upper horizontal grille slit with toyota emblem'],
        incompatibleKeywords: ['panamericana', 'spindle grille', 'kidney grille']
      },
      headlight_shape: {
        name: 'swept_back_j_shaped_bi_beam_led_lamps',
        positiveKeywords: ['j-shaped led daytime running lights', 'bi-beam led headlamps', 'swept-back angular headlights'],
        incompatibleKeywords: ['round headlights', 'pop-up', 'quad square led eyes']
      },
      proportions: {
        name: 'practical_compact_family_sedan_or_hatchback',
        positiveKeywords: ['compact family sedan', 'four-door passenger sedan', 'conventional hatchback', 'practical commuter proportions'],
        incompatibleKeywords: ['supercar', 'low-slung widebody', 'convertible']
      },
      rear_architecture_and_exhaust: {
        name: 'horizontal_angular_taillights_with_connecting_brow',
        positiveKeywords: ['horizontal angular taillights', 'clean trunk lid with centered toyota logo', 'subtle hidden exhaust pipe'],
        incompatibleKeywords: ['quad sport exhaust', 'massive rear wing', 'central exhaust']
      }
    }
  },
  {
    vehicleId: 'toyota-prius',
    make: 'Toyota',
    model: 'Prius',
    generation: 'XW60',
    proportionsDescription: 'Aerodynamic wedge liftback with hammerhead front fascia, ultra-slim C-shaped LED lamps, continuous rear lightbar, and high Kammback tail',
    confusableWith: [],
    traits: {
      front_intake_grille: {
        name: 'hammerhead_front_aero_fascia',
        positiveKeywords: ['hammerhead front fascia', 'ultra-slim upper intake slit', 'sharp aerodynamic nose with lower intake'],
        incompatibleKeywords: ['massive mesh grille', 'chrome waterfall grille']
      },
      headlight_shape: {
        name: 'ultra_slim_c_shaped_bracket_led_lamps',
        positiveKeywords: ['c-shaped led daytime running lights', 'ultra-slim bracket headlamps', 'thin sharp claw-like led lights'],
        incompatibleKeywords: ['round headlights', 'square halogen lamps']
      },
      roofline_greenhouse: {
        name: 'extreme_aerodynamic_wedge_liftback_kammback',
        positiveKeywords: ['aerodynamic wedge silhouette', 'steep windshield rake continuing to roof apex', 'kammback high rear deck', 'hidden rear door handles in c-pillar'],
        incompatibleKeywords: ['three-box upright sedan', 'boxy suv']
      },
      rear_architecture_and_exhaust: {
        name: 'continuous_horizontal_led_lightbar',
        positiveKeywords: ['full-width horizontal led taillight bar', 'smoked rear light strip', 'prius lettering across tailgate', 'clean flush rear bumper without visible exhaust'],
        incompatibleKeywords: ['quad exhaust', 'vertical taillights']
      },
      proportions: {
        name: 'low_drag_hybrid_liftback',
        positiveKeywords: ['aerodynamic hybrid liftback', 'sleek tear-drop profile with large aerodynamic alloy wheels'],
        incompatibleKeywords: ['suv', 'pickup truck']
      }
    }
  },
  {
    vehicleId: 'toyota-yaris',
    make: 'Toyota',
    model: 'Yaris',
    generation: 'XP210',
    proportionsDescription: 'Subcompact city hatchback with wide trapezoidal lower grille, bulbous front fenders, muscular rear haunches, and compact wheelbase',
    confusableWith: [],
    traits: {
      front_intake_grille: {
        name: 'bold_wide_trapezoidal_front_mouth_grille',
        positiveKeywords: ['large wide trapezoidal grille', 'black mouth grille filling lower bumper', 'curved upper nose with toyota badge'],
        incompatibleKeywords: ['spindle grille', 'kidney grille']
      },
      proportions: {
        name: 'chunky_subcompact_city_hatchback',
        positiveKeywords: ['compact city hatchback', 'short front and rear overhangs', 'bulbous muscular rear haunches', 'stubby subcompact proportions'],
        incompatibleKeywords: ['long luxury sedan', 'suv']
      },
      rear_architecture_and_exhaust: {
        name: 'connected_horizontal_taillight_bridge',
        positiveKeywords: ['horizontal black bridge connecting rear taillights', 'curved rear tail lamps', 'curved hatch glass'],
        incompatibleKeywords: ['quad exhaust pipes', 'vertical light bars']
      }
    }
  },
  {
    vehicleId: 'honda-civic',
    make: 'Honda',
    model: 'Civic',
    generation: 'FL',
    proportionsDescription: 'Modern C-segment sedan/hatchback with low horizontal hood, wide sleek LED headlights integrated with upper slim grille, and fastback roofline',
    confusableWith: [],
    traits: {
      front_intake_grille: {
        name: 'slim_upper_grille_with_integrated_horizontal_headlamps',
        positiveKeywords: ['slim horizontal upper grille bar', 'black horizontal bar connecting headlights', 'wide lower air intake'],
        incompatibleKeywords: ['large chrome shield grille', 'spindle grille']
      },
      headlight_shape: {
        name: 'sleek_horizontal_led_with_inverted_l_drl',
        positiveKeywords: ['horizontal sleek led headlights', 'inverted l-shaped daytime running light strip', 'linear led eyebrows'],
        incompatibleKeywords: ['round headlamps', 'vertical headlights']
      },
      roofline_greenhouse: {
        name: 'sleek_fastback_sedan_hatchback_greenhouse',
        positiveKeywords: ['sloping fastback c-pillar', 'extended rear quarter glass window', 'low horizontal beltline'],
        incompatibleKeywords: ['upright boxy roof', 'convertible soft top']
      },
      rear_architecture_and_exhaust: {
        name: 'c_shaped_or_full_width_tail_lamps',
        positiveKeywords: ['horizontal wrap-around taillights', 'clean trunk lid with centered honda badge', 'integrated subtle rear lip'],
        incompatibleKeywords: ['quad exhaust', 'massive high wing (non-type r)']
      }
    }
  },
  {
    vehicleId: 'honda-accord',
    make: 'Honda',
    model: 'Accord',
    generation: 'CY',
    proportionsDescription: 'Midsize executive sedan with fastback silhouette, full-width horizontal rear lightbar, and clean black mesh grille',
    confusableWith: [],
    traits: {
      front_intake_grille: {
        name: 'upright_gloss_black_mesh_hexagonal_grille',
        positiveKeywords: ['gloss black hexagonal mesh grille', 'upright clean front grille', 'honda emblem centered in mesh'],
        incompatibleKeywords: ['massive cascading chrome shield', 'spindle grille']
      },
      rear_architecture_and_exhaust: {
        name: 'continuous_horizontal_led_lightbar',
        positiveKeywords: ['full-width horizontal led taillight bar', 'ultra-slim rear light bar', 'centered small honda badge dividing lightbar'],
        incompatibleKeywords: ['vertical taillights', 'round exhaust cannons']
      },
      proportions: {
        name: 'long_executive_midsize_fastback_sedan',
        positiveKeywords: ['long midsize executive sedan', 'fastback roofline', 'extended elegant wheelbase'],
        incompatibleKeywords: ['hatchback', 'suv']
      }
    }
  },
  {
    vehicleId: 'honda-fit',
    make: 'Honda',
    model: 'Fit',
    generation: 'GR',
    proportionsDescription: 'Subcompact tall city hatchback with ultra-thin A-pillars, large front quarter glass windows, short steep hood, and friendly rounded LED lamps',
    confusableWith: [],
    traits: {
      roofline_greenhouse: {
        name: 'one_box_monospace_with_prominent_a_pillar_quarter_windows',
        positiveKeywords: ['large triangular front quarter glass ahead of front doors', 'ultra-thin front a-pillars', 'tall upright roofline', 'monospace city car greenhouse', 'fit', 'jazz'],
        incompatibleKeywords: ['long low hood', 'sloping sports coupe flyline']
      },
      headlight_shape: {
        name: 'friendly_rounded_projector_led_eyes',
        positiveKeywords: ['friendly rounded led headlights', 'u-shaped led daytime running lights', 'large expressive headlamp lenses'],
        incompatibleKeywords: ['aggressive razor slit lights', 'quad square led']
      },
      proportions: {
        name: 'tall_subcompact_city_monospace',
        positiveKeywords: ['tall subcompact hatchback', 'short steep hood', 'clever high-roof city car proportions'],
        incompatibleKeywords: ['long sedan', 'supercar']
      }
    }
  },
  {
    vehicleId: 'nissan-note',
    make: 'Nissan',
    model: 'Note',
    generation: 'E13',
    proportionsDescription: 'Compact series-hybrid hatchback with V-Motion front grille, slim headlights, e-POWER badging, and horizontal rear light strip',
    confusableWith: [],
    traits: {
      front_intake_grille: {
        name: 'nissan_v_motion_grille_outline',
        positiveKeywords: ['v-motion front grille', 'chrome v-bar outline', 'patterned geometric grille mesh', 'nissan emblem'],
        incompatibleKeywords: ['spindle grille', 'kidney grille']
      },
      rear_architecture_and_exhaust: {
        name: 'horizontal_connecting_rear_light_strip_with_nissan_script',
        positiveKeywords: ['horizontal led taillight strip', 'nissan lettering spaced across tailgate', 'e-power blue emblem on rear hatch'],
        incompatibleKeywords: ['quad exhausts', 'round circular taillights']
      },
      proportions: {
        name: 'subcompact_e_power_hatchback',
        positiveKeywords: ['compact hatchback', 'two-tone roof option', 'practical Japanese commuter hatchback'],
        incompatibleKeywords: ['suv', 'sports car']
      }
    }
  },
  {
    vehicleId: 'nissan-x-trail',
    make: 'Nissan',
    model: 'X-Trail',
    generation: 'T33',
    proportionsDescription: 'Crossover SUV with prominent chrome V-Motion grille, split two-tier headlamps with high DRLs, and black protective lower cladding',
    confusableWith: [],
    traits: {
      headlight_shape: {
        name: 'split_two_tier_headlamp_configuration',
        positiveKeywords: ['split headlights', 'slim horizontal upper daytime running lights', 'rectangular lower main beam headlamp pods'],
        incompatibleKeywords: ['single round headlamps', 'pop-up']
      },
      front_intake_grille: {
        name: 'bold_chrome_v_motion_horseshoe_grille',
        positiveKeywords: ['prominent chrome v-motion grille', 'thick chrome v-bar around black mesh', 'nissan badge in grille'],
        incompatibleKeywords: ['spindle grille', 'panamericana']
      },
      proportions: {
        name: 'compact_crossover_suv_stance',
        positiveKeywords: ['crossover suv proportions', 'black protective wheel arch cladding', 'silver roof rails', 'high ground clearance'],
        incompatibleKeywords: ['sedan', 'coupe']
      }
    }
  },
  {
    vehicleId: 'mazda-mazda2',
    make: 'Mazda',
    model: 'Mazda2',
    generation: 'DJ',
    proportionsDescription: 'Subcompact Kodo hatchback with signature chrome wing grille embracing swept-back headlamps and sculpted flanks',
    confusableWith: [],
    traits: {
      front_intake_grille: {
        name: 'signature_five_point_shield_grille_with_chrome_wing',
        positiveKeywords: ['five-point shield grille', 'chrome signature wing under grille', 'mesh radiator grille with mazda badge'],
        incompatibleKeywords: ['spindle grille', 'double kidney']
      },
      proportions: {
        name: 'subcompact_kodo_hatchback',
        positiveKeywords: ['subcompact 5-door hatchback', 'sculpted curved flanks', 'short overhangs'],
        incompatibleKeywords: ['sedan', 'suv']
      }
    }
  },
  {
    vehicleId: 'mazda-mazda3',
    make: 'Mazda',
    model: 'Mazda3',
    generation: 'BP',
    proportionsDescription: 'Sculptural C-segment hatchback with massive solid curved C-pillars, black mesh shield grille, and razor-thin projector headlamps',
    confusableWith: [],
    traits: {
      roofline_greenhouse: {
        name: 'massive_solid_sculptural_c_pillar',
        positiveKeywords: ['thick solid c-pillar without quarter window', 'heavy curved c-pillar', 'minimalist curved body reflections without sharp crease lines'],
        incompatibleKeywords: ['thin c-pillar with quarter glass', 'boxy upright roof']
      },
      front_intake_grille: {
        name: 'deep_concave_black_mesh_shield_grille',
        positiveKeywords: ['deep black mesh shield grille', 'dark chrome signature wing', 'large forward-leaning grille'],
        incompatibleKeywords: ['chrome horizontal slatted grille']
      },
      headlight_shape: {
        name: 'razor_thin_projector_slits_with_led_ring',
        positiveKeywords: ['slender horizontal headlights', 'circular projector lens in dark slit', 'led daytime running light ring'],
        incompatibleKeywords: ['square halogen lamps', 'quad square led']
      }
    }
  },
  {
    vehicleId: 'mazda-cx-5',
    make: 'Mazda',
    model: 'CX-5',
    generation: 'KF',
    proportionsDescription: 'Crossover SUV with concave mesh wing grille underlined by chrome wing, slender horizontal LED headlamps, and high stance',
    confusableWith: [],
    traits: {
      front_intake_grille: {
        name: 'concave_mesh_grille_with_chrome_signature_wing',
        positiveKeywords: ['concave mesh front grille', 'three-dimensional grille texture', 'chrome signature wing supporting headlights', 'mazda badge'],
        incompatibleKeywords: ['horizontal slatted chrome grille', 'spindle grille']
      },
      headlight_shape: {
        name: 'slender_horizontal_led_headlights',
        positiveKeywords: ['slender horizontal led lamps', 'dual l-shaped led running light accents'],
        incompatibleKeywords: ['split two-tier headlights', 'large halogen lights']
      },
      proportions: {
        name: 'athletic_crossover_suv',
        positiveKeywords: ['sleek compact suv', 'high ground clearance with subtle black arch trims', 'soul red crystal or metallic paint'],
        incompatibleKeywords: ['hatchback', 'sedan']
      }
    }
  },
  {
    vehicleId: 'volkswagen-golf',
    make: 'Volkswagen',
    model: 'Golf',
    generation: 'Mk8',
    proportionsDescription: 'Iconic European hatchback with connecting LED front light bar, thick forward-leaning C-pillar, and clean horizontal lines',
    confusableWith: [],
    traits: {
      roofline_greenhouse: {
        name: 'trademark_forward_leaning_hockey_stick_c_pillar',
        positiveKeywords: ['forward-leaning thick c-pillar', 'hockey stick shaped c-pillar', 'trademark golf c-pillar', 'two-box European hatchback greenhouse'],
        incompatibleKeywords: ['flowing pillarless curved haunch', 'three-box sedan']
      },
      front_intake_grille: {
        name: 'ultra_slim_upper_grille_with_connecting_led_lightbar',
        positiveKeywords: ['connecting horizontal led front light strip', 'slim upper grille slit with centered vw roundel', 'wide lower front air intake with body colored strakes'],
        incompatibleKeywords: ['massive shield grille', 'vertical kidney grille']
      },
      rear_architecture_and_exhaust: {
        name: 'geometric_horizontal_taillights',
        positiveKeywords: ['angular geometric horizontal taillights', 'clean rear hatch with large centered vw roundel handle'],
        incompatibleKeywords: ['quad exhaust pipes', 'massive rear wing']
      }
    }
  },
  {
    vehicleId: 'volkswagen-tiguan',
    make: 'Volkswagen',
    model: 'Tiguan',
    generation: 'Mk3',
    proportionsDescription: 'Compact crossover SUV with glass-covered horizontal grille bar, continuous rear LED strip, and upright SUV proportions',
    confusableWith: [],
    traits: {
      front_intake_grille: {
        name: 'glass_covered_horizontal_grille_strip_with_led_bar',
        positiveKeywords: ['glass-covered upper grille strip', 'horizontal led light bar connecting headlamps', 'large lower bumper air intake with chrome or black accents'],
        incompatibleKeywords: ['spindle grille', 'waterfall grille']
      },
      rear_architecture_and_exhaust: {
        name: 'continuous_horizontal_led_taillight_bar',
        positiveKeywords: ['full-width horizontal rear led light strip', 'tiguan lettering on tailgate', 'integrated rear roof spoiler'],
        incompatibleKeywords: ['vertical taillights']
      },
      proportions: {
        name: 'upright_european_compact_suv',
        positiveKeywords: ['upright suv silhouette', 'silver roof rails', 'high beltline with clean character line'],
        incompatibleKeywords: ['low hatchback', 'coupe']
      }
    }
  },

  // ── HONG KONG ROAD CARS: SUVS & MPVS ──
  {
    vehicleId: 'toyota-alphard',
    make: 'Toyota',
    model: 'Alphard',
    generation: 'AH40',
    proportionsDescription: 'Flagship luxury boxy Japanese MPV with colossal cascading forward-jutting chrome shield grille, split B-pillar fin, and executive sliding doors',
    confusableWith: [],
    traits: {
      front_intake_grille: {
        name: 'colossal_cascading_chrome_shield_grille',
        positiveKeywords: [
          'massive chrome shield grille', 'cascading forward-jutting chrome grille', 'chrome block pattern grille filling entire front',
          'alphard emblem', 'colossal front grille', 'cascading chrome bars'
        ],
        incompatibleKeywords: ['spindle body', 'split horizontal dark chrome bars', 'smooth closed nose']
      },
      roofline_greenhouse: {
        name: 'ultra_tall_luxury_box_with_shark_fin_b_pillar',
        positiveKeywords: [
          'ultra tall boxy mpv', 'forward-leaning shark fin b-pillar', 'prominent rear roof spoiler',
          'executive luxury minivan greenhouse', 'alphard silhouette'
        ],
        incompatibleKeywords: ['low slung sports car', 'sedan', 'coupe']
      },
      door_architecture: {
        name: 'dual_power_sliding_passenger_doors',
        positiveKeywords: ['dual sliding doors', 'power sliding side passenger doors', 'recessed door slide tracks'],
        incompatibleKeywords: ['gullwing doors', 'scissor doors', 'two-door coupe']
      },
      rear_architecture_and_exhaust: {
        name: 'geometric_wing_like_taillights',
        positiveKeywords: ['wing-like led rear taillight clusters', 'large vertical tailgate', 'horizontal chrome garnish between taillights'],
        incompatibleKeywords: ['quad sport exhausts', 'active wing']
      },
      proportions: {
        name: 'premier_hong_kong_executive_mpv',
        positiveKeywords: ['hong kong luxury mpv', 'alphard', 'monolithic high-roof luxury transport', 'executive boxy minivan'],
        incompatibleKeywords: ['sports car', 'suv', 'compact sedan']
      }
    }
  },
  {
    vehicleId: 'toyota-vellfire',
    make: 'Toyota',
    model: 'Vellfire',
    generation: 'AH40',
    proportionsDescription: 'Sport-luxury sister MPV of Alphard with split horizontal-blade dual-tier headlights, bold dark chrome horizontal grille bars, and clear tail bar',
    confusableWith: [],
    traits: {
      headlight_shape: {
        name: 'split_two_tier_horizontal_blade_led_lamps',
        positiveKeywords: ['split horizontal headlights', 'two-tier horizontal blade led headlamps', 'distinctive double-deck front lights'],
        incompatibleKeywords: ['single cluster headlamps', 'round lights']
      },
      front_intake_grille: {
        name: 'bold_horizontal_dark_chrome_slatted_grille',
        positiveKeywords: ['bold horizontal dark chrome bars', 'wide horizontal grille slats across entire front', 'vellfire dark chrome front'],
        incompatibleKeywords: ['cascading vertical chrome block grille (alphard)', 'spindle body']
      },
      door_architecture: {
        name: 'dual_power_sliding_passenger_doors',
        positiveKeywords: ['dual sliding doors', 'side sliding passenger doors'],
        incompatibleKeywords: ['two-door']
      },
      rear_architecture_and_exhaust: {
        name: 'horizontal_clear_lens_taillight_bar',
        positiveKeywords: ['clear lens taillights', 'horizontal clear led rear bar spanning tailgate', 'vellfire badging'],
        incompatibleKeywords: ['red wing-like taillights (alphard)']
      },
      proportions: {
        name: 'sport_luxury_boxy_mpv',
        positiveKeywords: ['sporty luxury mpv', 'boxy high-roof minivan silhouette'],
        incompatibleKeywords: ['supercar', 'sedan']
      }
    }
  },
  {
    vehicleId: 'honda-stepwgn',
    make: 'Honda',
    model: 'Stepwgn',
    generation: 'RP6-8',
    proportionsDescription: 'Ultra-boxy Japanese midsize family minivan with clean slab sides, flat vertical front face with horizontal chrome bars, and vertical taillights',
    confusableWith: [],
    traits: {
      proportions: {
        name: 'uncompromisingly_boxy_japanese_family_minivan',
        positiveKeywords: ['ultra boxy minivan', 'clean slab-sided body', 'flat vertical nose', 'boxy Japanese family van', 'stepwgn', 'stepwagon'],
        incompatibleKeywords: ['aerodynamic sports car', 'curved aggressive coupe']
      },
      front_intake_grille: {
        name: 'clean_horizontal_chrome_bar_grille',
        positiveKeywords: ['clean horizontal chrome bar grille', 'rectangular headlights integrated with upper chrome bar', 'simple honest minivan face'],
        incompatibleKeywords: ['cascading shield grille', 'v-motion grille']
      },
      door_architecture: {
        name: 'dual_sliding_side_doors',
        positiveKeywords: ['dual sliding doors', 'sliding passenger doors'],
        incompatibleKeywords: ['conventional swing rear doors only', 'two-door']
      },
      rear_architecture_and_exhaust: {
        name: 'slender_vertical_led_taillight_strips',
        positiveKeywords: ['slender vertical rear taillights framing tailgate', 'flat vertical rear tailgate', 'clean upright rear'],
        incompatibleKeywords: ['horizontal light bar spanning full width', 'quad exhausts']
      }
    }
  },
  {
    vehicleId: 'honda-odyssey',
    make: 'Honda',
    model: 'Odyssey',
    generation: 'RC',
    proportionsDescription: 'Lower-riding Japanese executive MPV with wide multi-slat chrome grille, sculpted side character lines, and dual sliding doors',
    confusableWith: [],
    traits: {
      front_intake_grille: {
        name: 'wide_horizontal_multi_slat_chrome_shield',
        positiveKeywords: ['wide multi-slat chrome grille', 'thick upper chrome brow over jewel-eye headlights', 'cascading horizontal chrome bars'],
        incompatibleKeywords: ['spindle grille', 'split two-tier headlights']
      },
      proportions: {
        name: 'sleek_lower_slung_executive_mpv',
        positiveKeywords: ['lower-riding executive mpv', 'sleeker stance than stepwgn', 'sculpted dynamic character line on flank'],
        incompatibleKeywords: ['ultra boxy van', 'suv']
      },
      door_architecture: {
        name: 'dual_sliding_passenger_doors',
        positiveKeywords: ['dual sliding doors', 'power sliding passenger doors'],
        incompatibleKeywords: ['two-door coupe']
      }
    }
  },
  {
    vehicleId: 'nissan-serena',
    make: 'Nissan',
    model: 'Serena',
    generation: 'C28',
    proportionsDescription: 'Family MPV with large V-Motion grille integrating horizontal LED slats, dual-tone floating roof, dual sliding doors, and vertical rear lights',
    confusableWith: [],
    traits: {
      front_intake_grille: {
        name: 'illuminated_horizontal_slat_v_motion_grille',
        positiveKeywords: ['large v-motion grille integrating horizontal led bars', 'illuminated horizontal slats in front grille', 'bold modern nissan front face'],
        incompatibleKeywords: ['colossal chrome block shield', 'spindle body']
      },
      roofline_greenhouse: {
        name: 'floating_dual_tone_roof_with_black_pillars',
        positiveKeywords: ['two-tone black roof on boxy mpv', 'floating roof design', 'large side windows for maximum visibility'],
        incompatibleKeywords: ['sports car coupe flyline']
      },
      door_architecture: {
        name: 'hands_free_dual_sliding_doors',
        positiveKeywords: ['dual sliding doors', 'side sliding passenger doors'],
        incompatibleKeywords: ['two-door']
      },
      rear_architecture_and_exhaust: {
        name: 'tall_vertical_led_rear_pillar_lights',
        positiveKeywords: ['tall vertical taillight pillars', 'vertical led rear light bars', 'e-power emblem'],
        incompatibleKeywords: ['horizontal tail bar']
      }
    }
  },
  {
    vehicleId: 'lexus-es',
    make: 'Lexus',
    model: 'ES',
    generation: 'XZ10',
    proportionsDescription: 'Executive luxury sedan with vertical-slat spindle grille, sharp L-shaped DRLs, and elegant flowing roofline',
    confusableWith: [],
    traits: {
      front_intake_grille: {
        name: 'signature_lexus_spindle_grille_with_vertical_slats',
        positiveKeywords: ['vertical-slat spindle grille', 'radiating vertical bars in spindle grille', 'pinched hourglass front grille', 'chrome spindle frame'],
        incompatibleKeywords: ['horizontal bar grille', 'double kidney', 'closed electric nose']
      },
      headlight_shape: {
        name: 'sharp_checkmark_l_shaped_drl_with_triple_beam_leds',
        positiveKeywords: ['sharp l-shaped daytime running lights', 'checkmark led drl', 'triple-beam led projector headlights'],
        incompatibleKeywords: ['round headlights', 'split two-tier headlamps']
      },
      proportions: {
        name: 'executive_luxury_fwd_sedan',
        positiveKeywords: ['sleek executive luxury sedan', 'flowing roofline', 'chrome window trim surround'],
        incompatibleKeywords: ['boxy minivan', 'suv']
      }
    }
  },
  {
    vehicleId: 'lexus-rx',
    make: 'Lexus',
    model: 'RX',
    generation: 'ALA10',
    proportionsDescription: 'Luxury midsize SUV with Spindle Body seamless front nose, floating black C-pillar roofline, and full-width rear light blade',
    confusableWith: [],
    traits: {
      front_intake_grille: {
        name: 'seamless_spindle_body_front_fascia',
        positiveKeywords: ['seamless spindle body', 'body-colored upper nose blending into lower diamond mesh', 'spindle body grille'],
        incompatibleKeywords: ['chrome-framed spindle grille', 'waterfall grille']
      },
      roofline_greenhouse: {
        name: 'signature_floating_roof_c_pillar_design',
        positiveKeywords: ['floating roof design', 'blacked-out rear c-pillar glass', 'sharp coupe-like crossover roofline'],
        incompatibleKeywords: ['boxy upright minivan', 'two-door coupe']
      },
      rear_architecture_and_exhaust: {
        name: 'full_width_horizontal_l_shaped_rear_light_blade',
        positiveKeywords: ['full-width rear led light blade', 'horizontal light strip across tailgate', 'lexus script spaced across rear'],
        incompatibleKeywords: ['vertical taillights', 'dual round exhaust tips']
      }
    }
  },
  {
    vehicleId: 'lexus-lm',
    make: 'Lexus',
    model: 'LM',
    generation: 'AW10',
    proportionsDescription: 'Ultra-luxury flagship MPV with gigantic Spindle Body front grille covering entire face, signature L-shaped DRLs, and full-width rear light bar',
    confusableWith: [],
    traits: {
      front_intake_grille: {
        name: 'colossal_full_height_lexus_spindle_body_grille',
        positiveKeywords: ['massive lexus spindle body grille', 'spindle body grille covering entire front face', 'seamless body-colored upper spindle with interlocking diamond mesh', 'lexus emblem on hood'],
        incompatibleKeywords: ['cascading chrome block shield (alphard)', 'horizontal dark chrome bars (vellfire)']
      },
      headlight_shape: {
        name: 'triple_beam_led_with_underline_l_shaped_drl',
        positiveKeywords: ['triple-beam led headlights', 'sharp underline l-shaped drls', 'distinctive lexus front light signature'],
        incompatibleKeywords: ['split two-tier horizontal blades']
      },
      rear_architecture_and_exhaust: {
        name: 'full_width_curved_u_shaped_rear_light_bar',
        positiveKeywords: ['curved u-shaped rear led light bar spanning tailgate', 'full-width horizontal light bar with lexus lettering'],
        incompatibleKeywords: ['wing-like red taillight clusters (alphard)']
      },
      door_architecture: {
        name: 'executive_power_sliding_doors',
        positiveKeywords: ['power sliding doors', 'dual sliding doors with privacy glass'],
        incompatibleKeywords: ['two-door coupe']
      },
      proportions: {
        name: 'pinnacle_luxury_flagship_mpv',
        positiveKeywords: ['ultra-luxury flagship mpv', 'vip chauffeur transport silhouette', 'high-roof boxy limousine mpv'],
        incompatibleKeywords: ['sports car', 'sedan']
      }
    }
  },
  {
    vehicleId: 'tesla-model-3',
    make: 'Tesla',
    model: 'Model 3',
    generation: 'Highland',
    proportionsDescription: 'Aerodynamic electric compact sedan with smooth grille-less nose, razor-thin wing headlights, full glass panoramic roof, and flush door handles',
    confusableWith: [],
    traits: {
      front_intake_grille: {
        name: 'smooth_closed_aerodynamic_bumper_no_grille',
        positiveKeywords: ['smooth closed front bumper', 'completely grille-less front nose', 'minimalist bumper without radiator grille', 'clean aerodynamic front lip'],
        incompatibleKeywords: ['open radiator grille', 'chrome grille', 'honeycomb mesh']
      },
      headlight_shape: {
        name: 'sleek_horizontal_wing_led_headlamps',
        positiveKeywords: ['sleek horizontal wing led headlights', 'sharp razor-thin front headlights', 'straight lower led light blade'],
        incompatibleKeywords: ['round headlamps', 'vertical lights', 'split lights']
      },
      roofline_greenhouse: {
        name: 'continuous_all_glass_panoramic_canopy',
        positiveKeywords: ['full glass panoramic roof', 'continuous glass canopy from windshield to rear glass', 'flush frameless door windows', 'flush door handles'],
        incompatibleKeywords: ['metal roof with sunroof', 'convertible soft top', 'suv tall roof']
      },
      rear_architecture_and_exhaust: {
        name: 'c_shaped_one_piece_tail_lamps_no_exhaust',
        positiveKeywords: ['one-piece wrap-around c-shaped led taillights', 'integrated ducktail trunk lid spoiler', 'clean bumper without exhaust pipes', 'no exhaust tips'],
        incompatibleKeywords: ['quad exhausts', 'dual exhaust pipes']
      },
      proportions: {
        name: 'compact_electric_sports_sedan',
        positiveKeywords: ['aerodynamic electric sedan', 'low hood line', 'flush door handles', 'tesla silhouette'],
        incompatibleKeywords: ['tall suv', 'boxy minivan']
      }
    }
  },
  {
    vehicleId: 'tesla-model-y',
    make: 'Tesla',
    model: 'Model Y',
    generation: 'Model Y',
    proportionsDescription: 'Electric crossover SUV with taller greenhouse and ride height than Model 3, black satin exterior window trim, and hatchback rear liftgate',
    confusableWith: [],
    traits: {
      proportions: {
        name: 'tall_crossover_coupe_suv_stance',
        positiveKeywords: ['electric crossover suv', 'taller roofline than model 3', 'higher ride height', 'black satin window trim', 'thick body sides'],
        incompatibleKeywords: ['low slung sports sedan (model 3)', 'convertible']
      },
      front_intake_grille: {
        name: 'smooth_closed_crossover_nose',
        positiveKeywords: ['smooth closed front bumper', 'grille-less front nose', 'lower bumper intake slit'],
        incompatibleKeywords: ['radiator grille with mesh']
      },
      roofline_greenhouse: {
        name: 'tall_panoramic_glass_canopy_hatchback',
        positiveKeywords: ['tall panoramic all-glass roof', 'hatchback rear liftgate', 'tall greenhouse'],
        incompatibleKeywords: ['low sedan trunk lid']
      },
      rear_architecture_and_exhaust: {
        name: 'crossover_hatchback_tailgate_no_exhaust',
        positiveKeywords: ['tall hatchback tailgate', 'wrap-around led taillights', 'clean bumper without exhaust tips'],
        incompatibleKeywords: ['quad exhaust pipes']
      }
    }
  },
  {
    vehicleId: 'byd-atto-3',
    make: 'BYD',
    model: 'Atto 3',
    generation: 'Atto 3',
    proportionsDescription: 'Compact electric crossover SUV with Dragon Face 3.0 brushed silver wing connecting headlights, wave-pattern C-pillar, and continuous rear lightbar',
    confusableWith: [],
    traits: {
      front_intake_grille: {
        name: 'dragon_face_brushed_silver_wing_bar',
        positiveKeywords: ['brushed silver wing bar connecting headlights', 'dragon face 3.0 front', 'embossed byd logo on silver trim', 'closed electric nose with lower air dam'],
        incompatibleKeywords: ['completely plain smooth nose without silver bar (tesla)', 'open chrome grille']
      },
      roofline_greenhouse: {
        name: 'crossover_roofline_with_wave_pattern_d_pillar',
        positiveKeywords: ['silver textured wave-pattern d-pillar trim', 'scale pattern c-pillar trim panel', 'silver roof rails'],
        incompatibleKeywords: ['plain black pillars', 'low sports car roof']
      },
      rear_architecture_and_exhaust: {
        name: 'full_width_continuous_rear_led_lightbar',
        positiveKeywords: ['full-width continuous led taillight bar', 'build your dreams or byd lettering on tailgate', 'clean bumper without exhaust'],
        incompatibleKeywords: ['quad exhausts', 'separate round taillights']
      },
      proportions: {
        name: 'compact_electric_crossover_suv',
        positiveKeywords: ['compact electric crossover suv', 'high ground clearance', 'black wheel arch cladding'],
        incompatibleKeywords: ['sedan', 'supercar']
      }
    }
  },
  {
    vehicleId: 'byd-seal',
    make: 'BYD',
    model: 'Seal',
    generation: 'Seal',
    proportionsDescription: 'Electric sports sedan with double U-shaped floating headlights, ripple side DRLs, ducktail spoiler, and full-width waterdrop taillight bar',
    confusableWith: [],
    traits: {
      headlight_shape: {
        name: 'double_u_shaped_floating_led_with_ripple_drls',
        positiveKeywords: ['double u-shaped floating headlights', 'curved ripple led daytime running lights in bumper corners', 'ocean x front headlamps'],
        incompatibleKeywords: ['straight wing headlight blade (tesla)', 'round headlights']
      },
      front_intake_grille: {
        name: 'ocean_x_closed_sports_fascia',
        positiveKeywords: ['x-shaped front fascia contours', 'sculpted aerodynamic nose with lower air intake and side gills'],
        incompatibleKeywords: ['completely flat bumper', 'radiator grille']
      },
      rear_architecture_and_exhaust: {
        name: 'full_width_waterdrop_matrix_led_lightbar',
        positiveKeywords: ['full-width waterdrop matrix led taillight bar', 'dot-matrix waterdrop light pattern', 'ducktail rear spoiler lip', 'aggressive rear diffuser fins'],
        incompatibleKeywords: ['c-shaped two-piece tail lamps (tesla)', 'exhaust pipes']
      },
      proportions: {
        name: 'sleek_electric_sports_sedan',
        positiveKeywords: ['sleek low-slung electric sedan', 'coupe-like roofline', 'flush door handles'],
        incompatibleKeywords: ['tall suv', 'boxy minivan']
      }
    }
  },

  // ── HONG KONG TAXI: NISSAN NV200 TAXI ──
  {
    vehicleId: 'nissan-nv200-taxi',
    make: 'Nissan',
    model: 'NV200 Taxi',
    generation: 'M20',
    proportionsDescription: 'Wheelchair-accessible compact MPV Hong Kong taxi with dual sliding doors, high roof, taxi roof light sign, and red/green livery',
    confusableWith: [],
    traits: {
      proportions: {
        name: 'utilitarian_compact_van_mpv_taxi',
        positiveKeywords: [
          'compact van-based taxi', 'tall utilitarian mini-mpv', 'wheelchair accessible taxi',
          'nv200 taxi', 'high roofline compact van silhouette', 'dual sliding passenger doors'
        ],
        incompatibleKeywords: ['low slung sports car', 'traditional 3-box sedan (crown comfort)', 'coupe']
      },
      front_intake_grille: {
        name: 'slanted_front_hood_with_nissan_v_grille',
        positiveKeywords: ['slanted short front hood', 'nissan emblem on front grille', 'black or chrome nissan grille', 'steep front angle'],
        incompatibleKeywords: ['upright waterfall chrome grille (crown comfort)', 'horizontal chrome bars']
      },
      roofline_greenhouse: {
        name: 'high_roof_with_illuminated_taxi_sign',
        positiveKeywords: ['taxi roof sign', 'taxi roof light', 'high roof with dual sliding doors', 'hong kong taxi livery', 'red body silver roof', 'green body white roof'],
        incompatibleKeywords: ['low sloping roof', 'convertible']
      },
      rear_architecture_and_exhaust: {
        name: 'tall_vertical_rectangular_taillights_beside_lift_tailgate',
        positiveKeywords: ['tall vertical taillights flanking rear tailgate', 'wide vertical rear hatch', 'wheelchair ramp badge', 'taxi decal'],
        incompatibleKeywords: ['quad exhausts', 'horizontal light bar']
      }
    }
  }
];

// ─────────────────────────────────────────────────────────────────────────────
// FINE-GRAINED DISCRIMINATOR CLASS
// ─────────────────────────────────────────────────────────────────────────────

export class FineGrainedModelDiscriminator {
  private fingerprintCatalog: Map<string, ModelMorphologicalFingerprint> = new Map();

  constructor() {
    MORPHOLOGICAL_FINGERPRINTS.forEach((fp) => {
      this.fingerprintCatalog.set(fp.vehicleId.toLowerCase(), fp);
      this.fingerprintCatalog.set(`${fp.make} ${fp.model}`.toLowerCase(), fp);
      if (fp.generation) {
        this.fingerprintCatalog.set(`${fp.make} ${fp.model} ${fp.generation}`.toLowerCase(), fp);
        this.fingerprintCatalog.set(`${fp.make} ${fp.model} (${fp.generation})`.toLowerCase(), fp);
      }
    });

    // INVARIANT 4: Reject startup if confusable graph has orphaned or asymmetric edges
    const graphValidation = this.validateConfusableGraph();
    if (!graphValidation.valid) {
      throw new Error(`[FineGrainedModelDiscriminator] Confusable graph integrity invariant failed:\n${graphValidation.errors.join('\n')}`);
    }
  }

  public getFingerprint(query: string): ModelMorphologicalFingerprint | null {
    if (!query) return null;
    const norm = query.toLowerCase().trim();
    return this.fingerprintCatalog.get(norm) || this.resolveFingerprintForCandidate(norm) || null;
  }

  public findFingerprintsByMake(make: string): ModelMorphologicalFingerprint[] {
    const normMake = make.toLowerCase().trim();
    const results: ModelMorphologicalFingerprint[] = [];
    const seen = new Set<string>();

    for (const fp of MORPHOLOGICAL_FINGERPRINTS) {
      if (fp.make.toLowerCase() === normMake && !seen.has(fp.vehicleId)) {
        seen.add(fp.vehicleId);
        results.push(fp);
      }
    }
    return results;
  }

  /**
   * Discriminate between candidate models using evidence-grounded morphological comparison.
   * STRICT INVARIANTS:
   * - Trait contributes 0 if NOT_VISIBLE or OCCLUDED.
   * - Missing expected feature only penalizes if confirmed VISIBLE.
   * - No exact model derived solely from manufacturer prior.
   */
  public discriminate(params: {
    visualEvidence: VisualEvidence;
    viewpoint: ViewpointType;
    evidenceList?: string[];
    candidates?: { name: string; score?: number }[];
    fallbackMake?: string;
    fallbackModel?: string;
  }): FineGrainedDiscriminationResult {
    const { visualEvidence, viewpoint, evidenceList, fallbackMake, fallbackModel } = params;
    const candidates: { name: string; score?: number }[] = params.candidates || (params as any).rawCandidates?.map((c: any) => ({
      name: `${c.make} ${c.model}`,
      score: c.confidence
    })) || [];

    // 1. Build semantic evidence: full text plus per-category eligibility (front/rear routing).
    const zonedEvidence = buildZonedEvidence(
      [
        visualEvidence.body_style || '',
        visualEvidence.grille || '',
        visualEvidence.headlights || '',
        visualEvidence.taillights || '',
        visualEvidence.hood || '',
        visualEvidence.roofline || '',
        visualEvidence.windows || '',
        visualEvidence.wheels || '',
        visualEvidence.exhaust || '',
        visualEvidence.aero || '',
        visualEvidence.badges || '',
        visualEvidence.body_proportions || '',
        ...(visualEvidence.distinctive_details || []),
        ...(evidenceList || [])
      ],
      {
        headlights: visualEvidence.headlights || '',
        grille: visualEvidence.grille || '',
        hood: visualEvidence.hood || '',
        side: [visualEvidence.aero, visualEvidence.body_proportions].filter(Boolean).join(' . '),
        roof: [visualEvidence.roofline, visualEvidence.windows].filter(Boolean).join(' . '),
        exhaust: visualEvidence.exhaust || '',
        taillights: visualEvidence.taillights || ''
      }
    );
    const evidenceText = zonedEvidence.full;

    // 2. Compute viewpoint-aware visibility matrix
    const visibilityMatrix = computeVisibilityMatrix(viewpoint, evidenceText);

    // 3. Assemble candidate fingerprints
    const candidateFingerprints: { candidateName: string; initialScore: number; fp: ModelMorphologicalFingerprint }[] = [];
    const seenIds = new Set<string>();

    // Determine verified target make: fallbackMake takes precedence over adversarial candidate names
    const targetMake = fallbackMake || (candidates[0] ? this.resolveFingerprintForCandidate(candidates[0].name)?.make : undefined);

    // Helper to test if a candidate string matches a confusable term with token-safe boundaries
    const matchesConfusable = (text: string, term: string): boolean => {
      const cleanText = text.toLowerCase();
      const cleanTerm = term.toLowerCase().trim();
      if (!cleanTerm) return false;
      if (cleanTerm.includes(' ') || cleanTerm.includes('-')) {
        return cleanText.includes(cleanTerm);
      }
      const regex = new RegExp(`\\b${cleanTerm}\\b`, 'i');
      return regex.test(cleanText);
    };

    const candidateQueries = [
      ...candidates.map((c: { name: string; score?: number }) => c.name),
      fallbackModel || ''
    ].filter(Boolean);

    // A. Add fingerprints directly matching incoming candidates
    for (const c of candidates) {
      const fp = this.resolveFingerprintForCandidate(c.name);
      if (fp && !seenIds.has(fp.vehicleId)) {
        // If a verified target make is active, do not allow adversarial candidates from foreign makes into peer comparison!
        if (targetMake && fp.make.toLowerCase() !== targetMake.toLowerCase()) {
          continue;
        }
        seenIds.add(fp.vehicleId);
        candidateFingerprints.push({
          candidateName: c.name,
          initialScore: typeof c.score === 'number' ? c.score : 0.50,
          fp
        });
      }
    }

    // B. If fallbackModel directly matches a fingerprint of targetMake
    if (fallbackModel && targetMake) {
      const fp = this.resolveFingerprintForCandidate(fallbackModel);
      if (fp && fp.make.toLowerCase() === targetMake.toLowerCase() && !seenIds.has(fp.vehicleId)) {
        seenIds.add(fp.vehicleId);
        candidateFingerprints.push({
          candidateName: `${fp.make} ${fp.model}`,
          initialScore: 0.50,
          fp
        });
      }
    }

    // C. Confusable Peer Expansion:
    // Only pull in registered peers from targetMake if:
    // 1) Any already added candidateFingerprint lists peer.vehicleId in confusableWith, OR
    // 2) peer lists any already added candidateFingerprint in confusableWith, OR
    // 3) candidate queries match peer.model or peer.vehicleId, OR
    // 4) candidateFingerprints is empty and targetMake is specified (Amendment 3: No-Registry Fallthrough)
    if (targetMake) {
      const peers = this.findFingerprintsByMake(targetMake);
      const isUniverseFallback = candidateFingerprints.length === 0;

      for (const peer of peers) {
        if (seenIds.has(peer.vehicleId)) continue;

        const isConfusableWithCandidates = candidateFingerprints.some((cf) =>
          cf.fp.confusableWith?.includes(peer.vehicleId) || peer.confusableWith?.includes(cf.fp.vehicleId)
        );

        const isConfusableWithQuery = candidateQueries.some((q) =>
          matchesConfusable(q, peer.model) ||
          matchesConfusable(q, peer.vehicleId) ||
          (peer.confusableWith && peer.confusableWith.some((term) => matchesConfusable(q, term)))
        );

        if (isUniverseFallback || isConfusableWithCandidates || isConfusableWithQuery) {
          seenIds.add(peer.vehicleId);
          candidateFingerprints.push({
            candidateName: `${peer.make} ${peer.model}`,
            initialScore: 0.50,
            fp: peer
          });
        }
      }
    }

    // If no candidate fingerprints exist for this manufacturer, return early with empty result to avoid foreign candidate pollution!
    if (candidateFingerprints.length === 0) {
      return {
        topCandidate: null,
        runnerUp: null,
        margin: 0,
        needsVerification: false,
        rawConflict: false,
        visibilityMatrix,
        scoredCandidates: [],
        evidenceGrounded: false,
        reason: 'No morphological fingerprints catalogued for target manufacturer.',
        variant: null
      };
    }

    // 4. Score each candidate model against observable evidence
    // INVARIANT 1: RAW PROVIDER NEUTRALITY
    // All same-manufacturer candidates start at the identical neutral baseline (0.50).
    // Raw provider confidence MUST NOT create an initial score advantage.
    const neutralBaseline = 0.50;
    const scoredCandidates: ScoredCandidateModel[] = candidateFingerprints.map(({ fp }) => {
      let score = neutralBaseline;
      const evaluations: TraitEvaluation[] = [];
      const supporting: string[] = [];
      const contradictions: string[] = [];
      const unobservable: string[] = [];
      let genericEvidenceCount = 0;
      let specificEvidenceCount = 0;
      let contradictionCount = 0;
      let visibleTraitCount = 0;

      // Evaluate each morphological category
      for (const [categoryKey, visibility] of Object.entries(visibilityMatrix) as [MorphologicalCategory, TraitVisibilityState][]) {
        const expectedTrait = fp.traits[categoryKey];
        if (!expectedTrait) continue;

        // INVARIANT 6: Viewpoint Gating
        // NOT_VISIBLE / OCCLUDED = exactly zero evidence, zero contradiction, zero penalty.
        if (visibility === 'NOT_VISIBLE' || visibility === 'OCCLUDED') {
          unobservable.push(`${expectedTrait.name} (${categoryKey}) is ${visibility.toLowerCase()} from ${viewpoint} viewpoint`);
          evaluations.push({
            category: categoryKey,
            visibility,
            expectedTraitName: expectedTrait.name,
            matched: false,
            contradicted: false,
            scoreDelta: 0,
            reason: `Feature is ${visibility.toLowerCase()} from current angle. Contributes ZERO evidence and ZERO penalty.`
          });
          continue;
        }

        // Feature zone IS VISIBLE or PARTIAL
        visibleTraitCount += 1;
        const weight = visibility === 'VISIBLE' ? 1.0 : 0.5;

        // FIELD-AWARE ROUTING: this trait may only be judged on evidence that does not describe
        // the opposite end of the vehicle (a rear-lamp description can never satisfy a front trait).
        // SEMANTIC WORDING MATCH: normalize benign regional spelling variants (centre/center) on
        // both the evidence and the keyword so architecture matching is not defeated by spelling.
        const canonicalizeWording = (text: string): string => text.toLowerCase().replace(/centre/g, 'center');
        const categoryText = zonedEvidence.forCategory(categoryKey);
        const matchText = canonicalizeWording(categoryText);

        // Helper to check if a keyword match is negated by preceding tokens.
        // Handles natural language conjunctive negation:
        //   "without hood vents or nostrils" negates both "hood vents" AND "nostrils"
        //   "no side scoops, intakes, or vents" negates all three
        // Algorithm: Find keyword position, walk backwards across conjunction tokens
        //           (or, and, commas) to find a negation root word.
        const isTermNegated = (text: string, kw: string): boolean => {
          // Phase 1: Check for direct negation adjacency (fast path)
          // Word-boundary anchored: a bare substring test would treat "piano hood" as a
          // negation of "hood" because the token "no" appears inside an unrelated word.
          const escapedKw = kw.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
          const directNegRe = new RegExp(
            `\\b(?:without|lacks|lack\\s+of|absence\\s+of|not|no)\\b\\s*${escapedKw}|\\bnon-${escapedKw}`,
            'i'
          );
          if (directNegRe.test(text)) return true;

          // Phase 2: Conjunctive negation detection
          // For "without A or B", "without A, B, or C", "no A and B"
          // Walk backwards from the keyword to see if it's part of a negated conjunction.
          //
          // Negation roots MUST be matched as whole words. Substring matching here is a proven
          // defect: the token "no" is a substring of ordinary vehicle words ("nose", "nothing",
          // "notch"), so a preceding phrase such as "along the nose" silently negated every
          // following keyword and suppressed real evidence.
          const negRootRe = /\b(?:without|no|lacks|lack\s+of|absence\s+of|not)\b/;
          const kwIdx = text.indexOf(kw);
          if (kwIdx < 0) return false;

          // Negation scope never crosses a clause/sentence boundary.
          const rawPreceding = text.substring(Math.max(0, kwIdx - 120), kwIdx);
          const clauseBoundary = Math.max(
            rawPreceding.lastIndexOf('.'),
            rawPreceding.lastIndexOf(';'),
            rawPreceding.lastIndexOf('\n')
          );
          const preceding = rawPreceding.substring(clauseBoundary + 1).trimEnd();

          // Scope check: find the negation root that governs the keyword, then verify no
          // positive-scope preposition intervenes between that root and the keyword.
          // "not a convertible, with quad exhausts" — "quad exhausts" is AFFIRMED by "with"
          // and must NOT inherit the negation from "not". Without this guard, a negated
          // clause suppresses every following positive feature in the same sentence.
          const POSITIVE_SCOPE_RE = /\b(?:with|including|featuring|showing|wearing|has|have|plus)\b/i;
          const globalRootRe = new RegExp(negRootRe.source, 'gi');
          let lastRoot: RegExpExecArray | null = null;
          let rootMatch: RegExpExecArray | null;
          while ((rootMatch = globalRootRe.exec(preceding)) !== null) lastRoot = rootMatch;

          if (lastRoot) {
            const between = preceding.substring(lastRoot.index + lastRoot[0].length).trim();
            const firstToken = between.split(/\s+/)[0] ?? '';
            // "not with hood vents" — the preposition is directly governed by the negation
            // root, so the keyword is still negated.
            const prepositionGovernedByRoot =
              /\b(?:with|including|featuring|showing|wearing)\b/i.test(firstToken) &&
              (lastRoot[0] === 'not' || lastRoot[0] === 'no');
            if (!prepositionGovernedByRoot && POSITIVE_SCOPE_RE.test(between)) {
              return false; // positive scope shift: the keyword is affirmed, not negated
            }
            return true;
          }

          return false;
        };

        // Check for positive keyword match. FAMILY-SHARED & GENERIC DISCIPLINE: a keyword that names
        // architecture shared with sibling models or universal generic tokens (e.g. LED strip,
        // center bulge, front splitter) cannot register as model-specific evidence on its own.
        const matchedPositiveKws = expectedTrait.positiveKeywords.filter((kw) =>
          matchText.includes(canonicalizeWording(kw)) && !isTermNegated(matchText, canonicalizeWording(kw))
        );
        const familySharedSet = new Set((expectedTrait.familySharedKeywords ?? []).map((k) => k.toLowerCase()));
        const specificPositiveKws = matchedPositiveKws.filter((kw) =>
          !familySharedSet.has(kw.toLowerCase()) &&
          !UNIVERSAL_GENERIC_TOKENS.has(kw.toLowerCase())
        );
        const matchedOnlyFamilyShared =
          matchedPositiveKws.length > 0 && specificPositiveKws.length === 0;
        const matchesPositive = matchedPositiveKws.length > 0;

        // Check for explicit contradiction
        const matchesContradiction = expectedTrait.incompatibleKeywords.some((kw) =>
          matchText.includes(canonicalizeWording(kw)) && !isTermNegated(matchText, canonicalizeWording(kw))
        );

        if (matchesPositive && !matchesContradiction) {
          // INVARIANT 7: GENERIC VS SPECIFIC EVIDENCE
          // Generic traits contribute low weight (+0.05). Model-discriminating traits contribute high weight (+0.30).
          // Family-shared-only matches (see above) are generic-weight: they support the family,
          // but must not manufacture model-specific separation between siblings.
          const isGeneric =
            expectedTrait.isGeneric ||
            categoryKey === 'proportions' ||
            matchedOnlyFamilyShared;
          const delta = isGeneric ? (0.05 * weight) : (0.30 * weight);
          score += delta;
          if (isGeneric) {
            genericEvidenceCount += 1;
          } else {
            specificEvidenceCount += 1;
          }
          supporting.push(`Observed ${categoryKey.replace(/_/g, ' ')} matches ${fp.model} ${matchedOnlyFamilyShared ? 'family-shared architecture (not model-specific)' : `signature (${expectedTrait.name})`}`);
          evaluations.push({
            category: categoryKey,
            visibility,
            expectedTraitName: expectedTrait.name,
            matched: true,
            contradicted: false,
            scoreDelta: delta,
            reason: `Confirmed ${isGeneric ? 'generic' : 'specific'} match with ${expectedTrait.name} (+${delta.toFixed(2)})`
          });
        } else if (matchesContradiction) {
          // Explicit contradiction observed in visible zone
          contradictionCount += 1;
          const delta = -0.40 * weight;
          score += delta;
          contradictions.push(`Observed ${categoryKey.replace(/_/g, ' ')} directly contradicts ${fp.model} architecture`);
          evaluations.push({
            category: categoryKey,
            visibility,
            expectedTraitName: expectedTrait.name,
            matched: false,
            contradicted: true,
            scoreDelta: delta,
            reason: `Direct contradiction observed in visible area (${delta.toFixed(2)})`
          });
        } else if (expectedTrait.requiresMandatoryAeroPresence && visibility === 'VISIBLE' && categoryText.length >= 10) {
          // Amendment 3 (as amended): Strict Visible-Absence Penalty.
          // INVARIANT: NOT_VISIBLE / UNCONFIRMED is NOT absence. The penalty may only fire when
          // the evidence AFFIRMATIVELY describes the zone as plain/smooth/standard bodywork, or
          // explicitly negates the mandatory feature. A generic description that simply never
          // mentions the signature (e.g. "front bumper has a large opening") is UNCERTAIN, not
          // absent — treating it as absent manufactured a false contradiction.
          const affirmsFeatureAbsence =
            /\b(?:smooth|flush|plain|clean|standard|body[- ]colou?red|unvented|simple|bare|minimal)\b/i.test(categoryText) ||
            /\b(?:without|no|lacks?|absence\s+of)\b[^.;\n]{0,60}\b(?:splitter|endplates?|louvers?|louvres?|vents?|nostrils?|wing|ducts?|naca|extractors?)\b/i.test(categoryText);

          if (affirmsFeatureAbsence) {
            contradictionCount += 1;
            const delta = -0.30;
            score += delta;
            contradictions.push(`Mandatory distinguishing feature (${expectedTrait.name}) is absent from confirmed visible ${categoryKey.replace(/_/g, ' ')}`);
            evaluations.push({
              category: categoryKey,
              visibility,
              expectedTraitName: expectedTrait.name,
              matched: false,
              contradicted: true,
              scoreDelta: delta,
              reason: `Confirmed absence of mandatory feature in visible zone (${delta.toFixed(2)})`
            });
          } else {
            // Feature unconfirmed in a visible zone: neutral, zero evidence, zero penalty.
            evaluations.push({
              category: categoryKey,
              visibility,
              expectedTraitName: expectedTrait.name,
              matched: false,
              contradicted: false,
              scoreDelta: 0,
              reason: 'Neutral: mandatory feature unconfirmed (not affirmatively absent) in the visible zone. Contributes ZERO evidence and ZERO penalty.'
            });
          }
        } else {
          // Feature zone is visible or partial, but neutral
          evaluations.push({
            category: categoryKey,
            visibility,
            expectedTraitName: expectedTrait.name,
            matched: false,
            contradicted: false,
            scoreDelta: 0,
            reason: `Neutral: feature zone is ${visibility.toLowerCase()} but lacks distinctive distinguishing cues.`
          });
        }
      }

      // INVARIANT 8: DISCRIMINATIVE EVIDENCE DENSITY
      // Winner depends on specific supporting evidence minus specific contradictions
      const evidenceDensity = Number(
        ((specificEvidenceCount - (1.5 * contradictionCount)) / Math.max(1, visibleTraitCount)).toFixed(3)
      );

      // GENERIC-EVIDENCE DISCIPLINE (Phase 4 hierarchy):
      //   MODEL-EXCLUSIVE > MODEL-SPECIFIC > FAMILY > GENERIC MORPHOLOGY.
      // A candidate whose visible-zone matches are ONLY generic/family-shared carries zero
      // model-specific evidence. Generic accumulation must NOT create separation from the
      // neutral baseline (that is what let generic wording canonize a wrong exact model),
      // while contradictions still penalize as computed.
      const boundedScore = (specificEvidenceCount === 0 && contradictionCount === 0)
        ? neutralBaseline
        : Math.max(0.01, Math.min(0.99, Number(score.toFixed(3))));

      return {
        vehicleId: fp.vehicleId,
        make: fp.make,
        model: fp.model,
        generation: fp.generation,
        displayName: fp.generation ? `${fp.make} ${fp.model} (${fp.generation})` : `${fp.make} ${fp.model}`,
        baseScore: neutralBaseline,
        calibratedScore: boundedScore,
        genericEvidenceCount,
        specificEvidenceCount,
        contradictionCount,
        visibleTraitCount,
        evidenceDensity,
        evaluations,
        supportingEvidence: supporting,
        contradictions,
        unobservableTraits: unobservable
      };
    });

    // 5. Sort candidates descending by calibrated score (tie-break on evidenceDensity)
    scoredCandidates.sort((a, b) => {
      if (b.calibratedScore !== a.calibratedScore) {
        return b.calibratedScore - a.calibratedScore;
      }
      return b.evidenceDensity - a.evidenceDensity;
    });

    const topCandidate = scoredCandidates[0] || null;
    const runnerUp = scoredCandidates[1] || null;
    const margin = topCandidate && runnerUp
      ? Number((topCandidate.calibratedScore - runnerUp.calibratedScore).toFixed(3))
      : (topCandidate ? topCandidate.calibratedScore : 0);

    // INVARIANT 5: RAW-VS-DISCRIMINATOR CONFLICT
    // A disagreement between raw provider identity and discriminator winner MUST trigger verification
    const rawMatchesTop = Boolean(
      fallbackModel && topCandidate &&
      (topCandidate.model.toLowerCase().includes(fallbackModel.toLowerCase()) ||
       fallbackModel.toLowerCase().includes(topCandidate.model.toLowerCase()))
    );
    const rawConflict = Boolean(fallbackModel && !rawMatchesTop && topCandidate);

    const evidenceGrounded = Boolean(topCandidate && topCandidate.specificEvidenceCount > 0);
    const needsVerification = Boolean(
      (margin < 0.15 && scoredCandidates.length >= 2) ||
      (topCandidate && topCandidate.contradictions.length > 0) ||
      rawConflict ||
      (topCandidate && topCandidate.specificEvidenceCount === 0 && scoredCandidates.length >= 2)
    );

    let reason = 'Fine-grained model discrimination completed.';
    if (topCandidate && runnerUp) {
      if (margin >= 0.15 && evidenceGrounded) {
        reason = `Selected ${topCandidate.displayName} over ${runnerUp.displayName} based on observable morphological evidence (margin: ${margin.toFixed(2)}).`;
      } else if (rawConflict) {
        reason = `Raw provider identity (${fallbackModel}) conflicts with discriminator winner (${topCandidate.displayName}). Verification recommended.`;
      } else if (margin < 0.15) {
        reason = `Close candidate contest between ${topCandidate.displayName} and ${runnerUp.displayName} (margin: ${margin.toFixed(2)}). Verification recommended.`;
      } else if (!evidenceGrounded) {
        reason = `Distinguishing morphological traits unobservable from ${viewpoint} viewpoint; abstaining from exact variant over-confidence.`;
      }
    }

    // Invariant: variant can ONLY be asserted if evidence is grounded with positive observable traits and a decisive margin
    const resolvedVariant = (evidenceGrounded && topCandidate && margin >= 0.15)
      ? (topCandidate.generation || topCandidate.model)
      : null;

    return {
      topCandidate,
      runnerUp,
      margin,
      needsVerification,
      rawConflict,
      visibilityMatrix,
      scoredCandidates,
      evidenceGrounded,
      reason,
      variant: resolvedVariant
    };
  }

  /**
   * INVARIANT 4: CONFUSABLE GRAPH INTEGRITY
   * Validates that every confusable edge A -> B has a registered target B and reciprocal B -> A.
   */
  public validateConfusableGraph(): { valid: boolean; errors: string[] } {
    const errors: string[] = [];
    const normalizeBrandKey = (m: string) => {
      const norm = (m || '').toLowerCase().trim();
      if (norm.startsWith('mercedes')) return 'mercedes';
      if (norm.startsWith('aston')) return 'astonmartin';
      if (norm.startsWith('rolls')) return 'rollsroyce';
      return norm;
    };

    for (const fp of MORPHOLOGICAL_FINGERPRINTS) {
      if (!fp.confusableWith) continue;
      for (const targetId of fp.confusableWith) {
        const targetFp = this.fingerprintCatalog.get(targetId.toLowerCase());
        if (!targetFp) {
          errors.push(`Orphaned confusable reference: "${fp.vehicleId}" (${fp.model}) references unknown vehicleId "${targetId}"`);
          continue;
        }
        if (normalizeBrandKey(targetFp.make) !== normalizeBrandKey(fp.make)) {
          errors.push(`Cross-make confusable edge forbidden: "${fp.vehicleId}" (${fp.make}) -> "${targetId}" (${targetFp.make})`);
        }
        const hasReciprocal = targetFp.confusableWith?.includes(fp.vehicleId);
        if (!hasReciprocal) {
          errors.push(`Missing reciprocal confusable edge: "${fp.vehicleId}" -> "${targetFp.vehicleId}", but "${targetFp.vehicleId}" does not list "${fp.vehicleId}"`);
        }
      }
    }
    return { valid: errors.length === 0, errors };
  }

  private resolveFingerprintForCandidate(candidateName: string): ModelMorphologicalFingerprint | null {
    if (!candidateName) return null;
    const norm = candidateName.toLowerCase().trim();
    if (this.fingerprintCatalog.has(norm)) {
      return this.fingerprintCatalog.get(norm)!;
    }
    const cleanNorm = norm.replace(/[()]/g, ' ').replace(/\s+/g, ' ').trim();
    if (this.fingerprintCatalog.has(cleanNorm)) {
      return this.fingerprintCatalog.get(cleanNorm)!;
    }

    const sortedKeys = Array.from(this.fingerprintCatalog.keys()).sort((a, b) => b.length - a.length);
    for (const key of sortedKeys) {
      const fp = this.fingerprintCatalog.get(key)!;
      if (norm === fp.make.toLowerCase()) continue;
      if (norm.includes(key) || cleanNorm.includes(key)) {
        return fp;
      }
      if (key.includes(norm) && norm.length >= 4 && norm !== fp.make.toLowerCase()) {
        if (fp.model.toLowerCase().includes(norm) || norm.includes(fp.model.toLowerCase())) {
          return fp;
        }
      }
    }
    return null;
  }
}

export const fineGrainedModelDiscriminator = new FineGrainedModelDiscriminator();
