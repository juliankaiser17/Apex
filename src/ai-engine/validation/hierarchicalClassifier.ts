/**
 * APEX — Production Hierarchical Vehicle Classifier & Contradiction Engine
 * 
 * Enforces hierarchical specificity: Make -> Model Family -> Generation -> Variant.
 * Eliminates catastrophic false positives (e.g. BMW M4 -> Ferrari Daytona SP3) via
 * strict architectural contradiction penalties, viewpoint visibility constraints,
 * and calibrated candidate separation.
 */

import type {
  CandidateComparison,
  HierarchicalIdentification,
  SpecificityLevel,
  ViewpointType,
  VisualEvidence
} from '../types';
import { fineGrainedModelDiscriminator } from './fineGrainedModelDiscriminator';
import { canonicalVehicleRegistry } from '../canonical/canonicalVehicleRegistry';
import { APEX_LOCAL_VEHICLE_DATABASE } from '../../data/vehicleDatabase';

export interface HierarchicalClassificationInput {
  visual_evidence: VisualEvidence;
  viewpoint: ViewpointType;
  raw_make: string | null;
  raw_model: string | null;
  raw_generation: string | null;
  raw_variant: string | null;
  raw_candidates: CandidateComparison[];
  raw_confidence?: number;
  adversarial_result?: {
    verified: boolean;
    demote_to?: string | null;
    reason?: string;
  };
}

export interface HierarchicalClassificationResult {
  identification: HierarchicalIdentification;
  specificity_level: SpecificityLevel;
  specificity_level_numeric?: number;
  calibrated_candidates: CandidateComparison[];
  top_candidate: CandidateComparison | null;
  candidate_separation: number;
  contradictions: string[];
  reason: string;
  needs_adversarial_verification: boolean;
  needs_neutral_verification?: boolean;
  raw_conflict?: boolean;
  discriminator_identity?: string;
  canonical_vehicle_id?: string;
  canonical_display_name?: string;
  evidence_grounded?: boolean;
  gate_customized?: boolean;
}

// Known architectural signatures for contradiction enforcement
export const ARCHITECTURAL_SIGNATURES: Record<
  string,
  {
    typical_body_styles: string[];
    proportions: string[];
    signature_grilles: string[];
    disallowed_features: string[];
  }
> = {
  bmw: {
    typical_body_styles: ['coupe', 'sedan', 'suv', 'wagon', 'convertible', 'hatchback'],
    proportions: ['front-engine', 'long-hood', 'short-deck', 'hofmeister'],
    signature_grilles: ['kidney', 'twin kidney', 'vertical kidney', 'horizontal kidney'],
    disallowed_features: ['wedge hypercar', 'mid-engine rear strakes', 'rear engine flat-six']
  },
  ferrari: {
    typical_body_styles: ['supercar', 'hypercar', 'coupe', 'convertible'],
    proportions: ['mid-engine', 'cab-forward', 'low-slung', 'wedge'],
    signature_grilles: ['shark nose', 'prancing horse', 'center intake', 'horizontal slats'],
    disallowed_features: ['twin kidney grille', 'tall vertical kidney', 'hofmeister kink', 'tall sedan', 'upright boxy suv']
  },
  porsche: {
    typical_body_styles: ['coupe', 'convertible', 'sedan', 'suv', 'wagon'],
    proportions: ['rear-engine', 'sloping flyline', 'bulbous front fenders', 'teardrop'],
    signature_grilles: ['lower bumper air intakes', 'no upper grille', 'tripartite intake'],
    disallowed_features: ['twin kidney grille', 'massive vertical grille', 'wedge angular doors']
  },
  lamborghini: {
    typical_body_styles: ['supercar', 'hypercar', 'suv'],
    proportions: ['extreme wedge', 'cab-forward', 'hexagonal', 'y-shape', 'angular'],
    signature_grilles: ['hexagonal lower intakes', 'sharp angular splitter'],
    disallowed_features: ['twin kidney grille', 'classic upright chrome grille', 'curved classic oval']
  },
  audi: {
    typical_body_styles: ['sedan', 'coupe', 'wagon', 'suv', 'sportback'],
    proportions: ['front-engine', 'quattro blisters', 'sleek modern'],
    signature_grilles: ['singleframe', 'hexagonal singleframe', 'honeycomb singleframe'],
    disallowed_features: ['twin kidney grille', 'rear-engine teardrop']
  },
  mercedes: {
    typical_body_styles: ['sedan', 'coupe', 'suv', 'wagon', 'convertible'],
    proportions: ['front-engine', 'prestige long-dash-to-axle'],
    signature_grilles: ['panamericana', 'slatted grille with star', 'diamond grille'],
    disallowed_features: ['twin kidney grille', 'extreme cab-forward wedge']
  },
  nissan: {
    typical_body_styles: ['coupe', 'sedan', 'suv', 'sports car'],
    proportions: ['front-engine', 'muscular haunches', 'quad circular taillights', 'coupe silhouette'],
    signature_grilles: ['v-motion', 'rectangular intercooler opening', 'gt-r dual tier grille'],
    disallowed_features: ['twin kidney grille', 'panamericana grille', 'mid-engine wedge', 'rear-engine flyline']
  },
  honda: {
    typical_body_styles: ['hatchback', 'sedan', 'coupe', 'sports car'],
    proportions: ['front-engine', 'compact front-wheel-drive/all-wheel-drive', 'fastback coupe'],
    signature_grilles: ['slim horizontal bar', 'h-emblem grille', 'mesh intake with red r badge'],
    disallowed_features: ['twin kidney grille', 'side strakes', 'rear-engine flat-six', 'active longtail airbrake']
  },
  toyota: {
    typical_body_styles: ['coupe', 'sedan', 'suv', 'hatchback'],
    proportions: ['front-engine', 'long-hood short-deck', 'double bubble roof', 'rear ducktail spoiler'],
    signature_grilles: ['tripartite lower mesh', 'prominent central nose cone', 'gr trapezoidal grille'],
    disallowed_features: ['twin kidney grille', 'quad round taillights', 'vertical swept-back headlights', 'extreme cab-forward wedge']
  },
  mclaren: {
    typical_body_styles: ['supercar', 'hypercar', 'coupe', 'spider', 'convertible'],
    proportions: ['mid-engine', 'cab-forward', 'tear-drop cockpit', 'dihedral doors'],
    signature_grilles: ['p1 crescent intakes', 'deep eye-socket intakes', 'high center dual exhaust exits'],
    disallowed_features: ['twin kidney grille', 'tall sedan', 'box-like upright grille', 'three-pointed star', 'quad round taillights']
  },
  maserati: {
    typical_body_styles: ['supercar', 'coupe', 'convertible', 'sedan', 'suv'],
    proportions: ['front-engine grand tourer or mid-engine monocoque', 'flowing organic curves', 'side fender triple portholes'],
    signature_grilles: ['concave oval grille with vertical slats and trident', 'wide low-mounted trident intake'],
    disallowed_features: ['twin kidney grille', 'extreme angular wedge', 'active longtail airbrake']
  },
  koenigsegg: {
    typical_body_styles: ['hypercar', 'megacar'],
    proportions: ['mid-engine', 'wraparound fighter-jet canopy', 'dihedral synchro-helix doors'],
    signature_grilles: ['wide low front oval intake'],
    disallowed_features: ['tall sedan', 'twin kidney grille']
  },
  aston_martin: {
    typical_body_styles: ['coupe', 'convertible'],
    proportions: ['front-engine', 'long-hood', 'short-deck', 'grand tourer proportions'],
    signature_grilles: ['traditional aston inverted trapezoid grille', 'horizontal mesh grille', 'carbon front splitter'],
    disallowed_features: ['twin kidney grille', 'panamericana grille', 'mid-engine wedge', 'rear-engine flat-six']
  },
  rolls_royce: {
    typical_body_styles: ['sedan', 'coupe', 'convertible', 'suv'],
    proportions: ['front-engine', 'monolithic formal upright greenhouse', 'coach doors'],
    signature_grilles: ['pantheon grille', 'upright polished chrome vertical slats', 'spirit of ecstasy'],
    disallowed_features: ['twin kidney grille', 'mid-engine wedge', 'active rear airbrake', 'carbon front splitter']
  },
  bentley: {
    typical_body_styles: ['coupe', 'convertible', 'sedan', 'suv'],
    proportions: ['front-engine', 'muscular rear haunches', 'grand tourer silhouette'],
    signature_grilles: ['large rectangular matrix mesh grille', 'dual twin round headlights'],
    disallowed_features: ['twin kidney grille', 'vertical slit headlights', 'extreme cab-forward wedge']
  }
};

export class HierarchicalClassifier {
  /**
   * Evaluates evidence against candidates, applies contradiction penalties,
   * determines candidate separation, and bounds specificity.
   */
  public classify(input: HierarchicalClassificationInput): HierarchicalClassificationResult {
    const { visual_evidence, viewpoint, adversarial_result } = input;
    const globalContradictions: string[] = [];

    // MANDATE 2: CANONICAL VEHICLE IDS MUST BE UNIFIED BEFORE SCORING
    // Ferrari Daytona SP3 and Ferrari Daytona SP3 (Icona) must resolve to the same canonical identity
    // before candidate scoring/evidence aggregation.
    // The duplicate-candidate problem must disappear at the candidate representation layer.
    const unifiedCandidateMap = new Map<string, CandidateComparison>();
    for (const c of (input.raw_candidates || [])) {
      const canon = canonicalVehicleRegistry.lookupByTextOrAlias(c.name, input.raw_make || undefined);
      const canonKey = canon ? canon.vehicleId : c.name.toLowerCase().trim();
      const unifiedName = (canon && canon.displayName) ? canon.displayName : (c.name || 'Unknown');

      const existing = unifiedCandidateMap.get(canonKey);
      if (existing) {
        existing.score = Math.max(existing.score, c.score || 0.5);
        for (const s of (c.supporting_evidence || [])) {
          if (!existing.supporting_evidence.includes(s)) existing.supporting_evidence.push(s);
        }
        for (const ct of (c.contradictions || [])) {
          if (!existing.contradictions.includes(ct)) existing.contradictions.push(ct);
        }
        for (const u of (c.unobservable_features || [])) {
          if (!existing.unobservable_features?.includes(u)) existing.unobservable_features?.push(u);
        }
      } else {
        unifiedCandidateMap.set(canonKey, {
          name: unifiedName,
          score: c.score || 0.5,
          supporting_evidence: [...(c.supporting_evidence || [])],
          contradictions: [...(c.contradictions || [])],
          unobservable_features: [...(c.unobservable_features || [])],
          invalid: c.invalid,
          canonicalVehicleId: canon ? canon.vehicleId : undefined
        });
      }
    }
    const raw_candidates = Array.from(unifiedCandidateMap.values());

    // 1. Normalize visual evidence for rapid cross-examination
    const evidenceText = [
      visual_evidence.body_style || '',
      visual_evidence.grille || '',
      visual_evidence.headlights || '',
      visual_evidence.taillights || '',
      visual_evidence.hood || '',
      visual_evidence.roofline || '',
      visual_evidence.windows || '',
      visual_evidence.wheels || '',
      visual_evidence.exhaust || '',
      visual_evidence.aero || '',
      visual_evidence.badges || '',
      visual_evidence.body_proportions || '',
      ...(visual_evidence.distinctive_details || [])
    ].join(' ').toLowerCase();

    const observedBody = (visual_evidence.body_style || '').toLowerCase();
    const observedRoof = (visual_evidence.roofline || '').toLowerCase();
    const openTopPattern = /\b(convertible|spider|spyder|cabriolet|cabrio|roadster|soft[\s-]?top|canvas[\s-]?(?:roof|top)|fabric[\s-]?(?:roof|top)|open[\s-]?top|speedster|boxster|barchetta|drophead|grancabrio)\b/i;
    const isObservedOpenTop =
      openTopPattern.test(observedBody) ||
      openTopPattern.test(observedRoof) ||
      openTopPattern.test(evidenceText) ||
      (openTopPattern.test(input.raw_model || '') && !observedBody.includes('fixed') && !observedRoof.includes('fixed')) ||
      (openTopPattern.test(input.raw_variant || '') && !observedBody.includes('fixed') && !observedRoof.includes('fixed'));
    const isObservedCoupe =
      (/\b(coupe|hardtop|fixed[\s-]?roof)\b/i.test(observedBody) || /\b(coupe|fixed[\s-]?roof)\b/i.test(observedRoof)) &&
      !isObservedOpenTop;
    const isObservedSuv = /\b(suv|crossover)\b/i.test(observedBody);
    const isObservedSedan = /\b(sedan|saloon)\b/i.test(observedBody);

    // 1b. AMENDMENT 1: Corroborated Visual Manufacturer Evidence Detection
    // Raw make alone is NOT authoritative. Hard lock requires corroborated visual evidence
    // or high independent manufacturer confidence (>= 0.70).
    const brandVisualEvidence: Record<string, boolean> = {
      nissan: /\b(nissan|skyline|gt-?r|gtr|nismo|v-?spec|r32|r33|r34|r35|twin\s+round\s+tail|quad\s+round\s+tail|circular\s+tail)\b/i.test(evidenceText),
      honda: /\b(honda|integra|type-?r|vtec|dc2|dc5|nsx|civic|s2000)\b/i.test(evidenceText),
      toyota: /\b(toyota|supra|gr\s+supra|gazoo|2jz|a90|a80|crown\s+comfort|taxi)\b/i.test(evidenceText),
      mclaren: /\b(mclaren|570s|540c|600lt|sports\s+series|650s|675lt|720s|765lt|artura|p11|p14|senna|p1|dihedral(?:\s+doors?)?|longtail\s+airbrake|floating\s+(?:door\s+)?tendons?)\b/i.test(evidenceText),
      maserati: /\b(maserati|trident|mc20|grancabrio|granturismo|nettuno|triple\s+portholes?)\b/i.test(evidenceText),
      porsche: /\b(porsche|911|carrera|boxster|cayman|718|gt3|gt2|918|macan|sloping\s+flyline|teardrop\s+roofline|bulbous\s+front\s+fenders?|rear-engine)\b/i.test(evidenceText),
      ferrari: /\b(ferrari|prancing\s+horse|458|488|f8|sf90|daytona\s+sp3|icona|mustache\s+aero|f40|laferrari)\b/i.test(evidenceText),
      lamborghini: /\b(lamborghini|hurac[aá]n|gallardo|aventador|revuelto|sto|svj|bull\s+emblem|y-shaped\s+drl|hexagonal\s+intakes?)\b/i.test(evidenceText),
      bmw: /\b(kidney|hofmeister|bmw|m3|m4|m5|m8|7\s*series)\b/i.test(evidenceText),
      mercedes: /\b(panamericana|three-pointed\s+star|mercedes(?:-benz)?|amg\s+grille|maybach|vertical\s+chrome\s+(?:pinstripe\s+)?grille|s-class|s\s*class|amg\s+gt|amg\s+one)\b/i.test(evidenceText),
      audi: /\b(singleframe|quattro|audi|r8|rs6)\b/i.test(evidenceText),
      aston_martin: /\b(aston\s+martin|dbs|db9|db7|db11|db12|vantage|vanquish|valkyrie|swan\s+doors?|aeroblade|curlicue)\b/i.test(evidenceText),
      rolls_royce: /\b(rolls[- ]royce|phantom|ghost|cullinan|wraith|spirit\s+of\s+ecstasy|pantheon)\b/i.test(evidenceText),
      bentley: /\b(bentley|continental\s+gt|flying\s+spur|bentayga|flying\s+b|matrix\s+grille)\b/i.test(evidenceText),
      koenigsegg: /\b(koenigsegg|gemera|jesko|agera|regera|cc850|ccx|synchro-helix)\b/i.test(evidenceText),
      chevrolet: /\b(chevrolet|chevy|corvette|z06|c8|stingray)\b/i.test(evidenceText),
      ford: /\b(ford|ford\s+gt|ecoboost|mustang)\b/i.test(evidenceText),
      kia: /\b(kia|ev9|tiger\s+face|star\s+map)\b/i.test(evidenceText),
      rimac: /\b(rimac|nevera|c_two)\b/i.test(evidenceText),
      bugatti: /\b(bugatti|chiron|veyron|horseshoe\s+grille|tourbillon)\b/i.test(evidenceText),
      lexus: /\b(lexus|lfa|spindle\s+grille|1lr-gue)\b/i.test(evidenceText)
    };

    const normalizeBrandKey = (make: string): string => {
      const m = (make || '').toLowerCase().trim();
      if (m.includes('mercedes')) return 'mercedes';
      if (m.includes('aston')) return 'aston_martin';
      if (m.includes('rolls')) return 'rolls_royce';
      if (m.includes('bentley')) return 'bentley';
      return m;
    };

    const visuallyCorroboratedMakes = Object.entries(brandVisualEvidence)
      .filter(([_, hasCues]) => hasCues)
      .map(([make]) => make);

    const rawMakeNorm = normalizeBrandKey(input.raw_make || '');

    // Permit manufacturer locking only for manufacturers this engine actually models.
    const KNOWN_MANUFACTURERS = new Set(Object.keys(brandVisualEvidence));

    // Determine if manufacturer is locked
    let lockedManufacturer: string | null = null;
    if (visuallyCorroboratedMakes.length === 1) {
      // Direct corroborated visual evidence overrides or confirms raw_make
      lockedManufacturer = visuallyCorroboratedMakes[0];
    } else if (visuallyCorroboratedMakes.length > 1) {
      if (visuallyCorroboratedMakes.includes(rawMakeNorm)) {
        lockedManufacturer = rawMakeNorm;
      } else {
        // Visual cues for multiple brands without raw_make match: keep candidate set open
        lockedManufacturer = null;
      }
    } else {
      // Fall back to normalized raw provider make if recognized
      if (rawMakeNorm && KNOWN_MANUFACTURERS.has(rawMakeNorm)) {
        lockedManufacturer = rawMakeNorm;
      }
    }

    // ── SERVICE / LIVERY SCENE DETECTION (hoisted: also governs candidate generation) ──
    // A commercial service vehicle (taxi, hire car, transit) is a fundamentally different class
    // from a privately owned passenger/sports car. Detecting it here lets the engine abstain
    // instead of confidently naming an unrelated car whose generic tokens happened to match.
    const sceneStructuredClass = (visual_evidence as any)?.vehicle_classification;
    const isServiceLiveryScene = sceneStructuredClass === 'taxi_livery'
      || /\b(taxi|urban\s+taxi|crown\s+comfort|cab\s+livery|for\s+hire|medallion|roof\s+sign|taxi\s+(roof\s+)?light|public\s+transit|transit\s+bus|shuttle|tram)\b/i.test(evidenceText);

    // A candidate may only survive a commercial-livery scene if it is itself a documented
    // service/livery vehicle record.
    const isDocumentedServiceVehicle = (nameLower: string): boolean =>
      /\b(taxi|crown\s+comfort|comfort|transit|shuttle|bus|van|hire|ambulance|police|limousine)\b/i.test(nameLower);

    // 2. Score and calibrate each candidate using the Contradiction Engine
    const calibratedCandidates: CandidateComparison[] = raw_candidates.map((candidate) => {
      let score = Math.max(0.1, Math.min(0.99, candidate.score || 0.5));
      const candNameLower = candidate.name.toLowerCase();
      const candSupporting: string[] = [...(candidate.supporting_evidence || [])];
      const candContradictions: string[] = [...(candidate.contradictions || [])];
      const candUnobservable: string[] = [...(candidate.unobservable_features || [])];

      // Detect candidate manufacturer
      let candidateMake = '';
      if (candNameLower.includes('bmw')) candidateMake = 'bmw';
      else if (candNameLower.includes('ferrari')) candidateMake = 'ferrari';
      else if (candNameLower.includes('porsche')) candidateMake = 'porsche';
      else if (candNameLower.includes('lamborghini')) candidateMake = 'lamborghini';
      else if (candNameLower.includes('audi')) candidateMake = 'audi';
      else if (candNameLower.includes('mercedes') || candNameLower.includes('amg')) candidateMake = 'mercedes';
      else if (candNameLower.includes('toyota')) candidateMake = 'toyota';
      else if (candNameLower.includes('mclaren')) candidateMake = 'mclaren';
      else if (candNameLower.includes('ford')) candidateMake = 'ford';
      else if (candNameLower.includes('honda')) candidateMake = 'honda';
      else if (candNameLower.includes('nissan')) candidateMake = 'nissan';
      else if (candNameLower.includes('maserati')) candidateMake = 'maserati';
      else if (candNameLower.includes('koenigsegg')) candidateMake = 'koenigsegg';
      else if (candNameLower.includes('aston')) candidateMake = 'aston_martin';
      else if (candNameLower.includes('rolls')) candidateMake = 'rolls_royce';
      else if (candNameLower.includes('bentley')) candidateMake = 'bentley';
      else if (candNameLower.includes('chevrolet') || candNameLower.includes('corvette')) candidateMake = 'chevrolet';
      else if (candNameLower.includes('kia')) candidateMake = 'kia';
      else if (candNameLower.includes('rimac')) candidateMake = 'rimac';
      else if (candNameLower.includes('bugatti')) candidateMake = 'bugatti';
      else if (candNameLower.includes('lexus')) candidateMake = 'lexus';

      // ── CONTRADICTION ENGINE RULE 0: BUS / COMMERCIAL FLEET ELIMINATION ──
      const structuredClass = (visual_evidence as any)?.vehicle_classification;
      const isStructuredBus = structuredClass === 'commercial_bus' || structuredClass === 'commercial_truck';
      const isWordBoundaryBus = 
        /\bbus(es)?\b/i.test(evidenceText) || 
        /\b(public\s+transit|transit\s+bus|metro\s+bus|city\s+bus)\b/i.test(evidenceText) || 
        /\bcoach(?!built|line)\b/i.test(evidenceText) || 
        /\b(semi-truck|heavy\s+truck|lorry)\b/i.test(evidenceText) ||
        /\bbus\b/i.test((visual_evidence.body_style || '').toLowerCase());

      const isBusOrHeavyVehicle = isStructuredBus || isWordBoundaryBus;
      if (isBusOrHeavyVehicle) {
        candContradictions.push(
          `Severe vehicle-type mismatch: Observed subject is public transit/bus, which completely contradicts automobile candidate ${candidate.name}`
        );
        if (!globalContradictions.includes('Observed subject is public transit/heavy vehicle, not a consumer automobile.')) {
          globalContradictions.push('Observed subject is public transit/heavy vehicle, not a consumer automobile.');
        }
        return {
          name: candidate.name,
          score: 0.0,
          supporting_evidence: candSupporting,
          contradictions: candContradictions,
          unobservable_features: candUnobservable,
          invalid: true
        };
      }

      // ── CONTRADICTION ENGINE RULE 0B: COMMERCIAL SERVICE / LIVERY CONTRADICTION ──
      // Only a documented service/livery vehicle may be returned for a service/livery subject.
      const isExoticSupercar = candNameLower.includes('hurac') || candNameLower.includes('lamborghini') || candNameLower.includes('ferrari') || candNameLower.includes('mclaren') || candNameLower.includes('chiron') || candNameLower.includes('bugatti');
      if (isServiceLiveryScene && !isDocumentedServiceVehicle(candNameLower)) {
        candContradictions.push(
          isExoticSupercar
            ? `Severe vehicle-type mismatch: Observed subject has commercial taxi livery/architecture, which contradicts exotic sports car candidate ${candidate.name}`
            : `Severe vehicle-type mismatch: Observed subject is a commercial service/livery vehicle, which contradicts private passenger car candidate ${candidate.name}`
        );
        // The scene-level summary is only recorded when an exotic candidate had to be rejected;
        // for a legitimate service-vehicle winner it would otherwise leak into the winner's
        // user-facing contradictions.
        if (isExoticSupercar && !globalContradictions.includes('Observed subject displays commercial taxi livery/features.')) {
          globalContradictions.push('Observed subject displays commercial taxi livery/features.');
        }
        return {
          name: candidate.name,
          score: 0.0,
          supporting_evidence: candSupporting,
          contradictions: candContradictions,
          unobservable_features: candUnobservable,
          invalid: true
        };
      }

      // ── AMENDMENT 2: HARD MANUFACTURER MISMATCH EXCLUSION STATE ──
      // If manufacturer is corroborated, any candidate with a contradictory make is excluded from model ranking
      if (lockedManufacturer && candidateMake && candidateMake !== lockedManufacturer) {
        candContradictions.push(
          `Hard manufacturer mismatch: Candidate brand ${candidateMake} contradicts corroborated manufacturer ${lockedManufacturer}`
        );
        return {
          name: candidate.name,
          score: 0.0,
          supporting_evidence: candSupporting,
          contradictions: candContradictions,
          unobservable_features: candUnobservable,
          invalid: true
        };
      }

      // ── CONTRADICTION ENGINE RULE B: BODY STYLE CONTRADICTION ──
      // Determine candidate canonical body style
      const canonCand = canonicalVehicleRegistry.lookupByTextOrAlias(candidate.name, candidateMake || undefined);
      const candBodyLower = (canonCand?.bodyStyle || '').toLowerCase();
      const isCandidateTarga = candBodyLower === 'targa' || /\btarga\b/i.test(candNameLower);
      const isCandidateOpenTop =
        candBodyLower === 'convertible' ||
        candBodyLower === 'roadster' ||
        isCandidateTarga ||
        /\b(spider|spyder|cabriolet|cabrio|convertible|roadster|speedster|boxster|barchetta|miata|cielo|grancabrio)\b/i.test(candNameLower);
      const isCandidateCoupe =
        (candBodyLower === 'coupe' || (!candBodyLower && (candNameLower.includes('coupe') || candNameLower.includes('gt3')))) &&
        !isCandidateOpenTop;
      const isCandidateSuv =
        candBodyLower === 'suv' ||
        /\b(suv|crossover|macan|cayenne|urac?an\s+sterrato|purosangue|cullinan|bentayga|dbx)\b/i.test(candNameLower);
      const isCandidateSedan =
        candBodyLower === 'sedan' ||
        /\b(sedan|saloon|limousine|panamera|taycan|flying\s+spur|phantom|ghost)\b/i.test(candNameLower);

      if (isObservedOpenTop) {
        const getFamilyToken = (name: string, model?: string | null): string => {
          if (model) {
            const cleanModel = model.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
            return cleanModel.split(' ')[0] || cleanModel;
          }
          let cleanName = name.toLowerCase().replace(/\([^)]*\)/g, '').trim();
          if (candidateMake && cleanName.startsWith(candidateMake.toLowerCase())) {
            cleanName = cleanName.slice(candidateMake.length).trim();
          }
          cleanName = cleanName.replace(/^(?:ferrari|porsche|mclaren|koenigsegg|lamborghini|aston\s+martin|bentley|rolls\s+royce|bmw|mercedes\s+benz|mercedes|audi|ford|chevrolet|toyota|nissan|maserati|bugatti)\s+/i, '').trim();
          return cleanName.split(/[\s-]+/)[0] || cleanName;
        };

        const candFamily = getFamilyToken(candidate.name, canonCand?.model);
        const hasOpenTopSibling = raw_candidates.some(c => {
          if (c.name === candidate.name) return false;
          const cCanon = canonicalVehicleRegistry.lookupByTextOrAlias(c.name, candidateMake || undefined);
          const cFamily = getFamilyToken(c.name, cCanon?.model);
          if (cFamily !== candFamily) return false;
          const cBody = (cCanon?.bodyStyle || '').toLowerCase();
          return cBody === 'convertible' || cBody === 'targa' || cBody === 'roadster' || /\b(spider|spyder|cabriolet|cabrio|convertible|roadster|targa|speedster|boxster|barchetta|miata|cielo|grancabrio)\b/i.test(c.name.toLowerCase());
        });
        if (isCandidateCoupe && hasOpenTopSibling) {
          candContradictions.push(`Body style mismatch: Observed convertible/open-top architecture vs candidate fixed coupe`);
          score -= 0.60;
        } else if (isCandidateOpenTop) {
          candSupporting.push(`Observed convertible/open-top architecture matches candidate body style`);
          score += 0.10;
        }
      } else if (isObservedCoupe) {
        // Targa has a removable roof panel; when installed, the car looks like a fixed-roof coupe.
        // Therefore, a targa must NEVER be penalized as an open-top convertible when observed as a coupe!
        // Similarly, retractable hardtop convertibles (458 Spider, etc.) look like coupes when closed,
        // so generic coupe observation without explicit fixed glass cover proof must not disqualify them.
        const isRetractableHardtopSpider = /\b(458\s+spider|488\s+spider|f8\s+spider|california|portofino)\b/i.test(candNameLower);
        const hasExplicitFixedGlassProof = /\b(?:glass\s+(?:rear\s+)?(?:engine\s+cover|hatch|screen)|fixed\s+coupe\s+roof)\b/i.test(evidenceText);
        if (isCandidateOpenTop && !isCandidateTarga && !(isRetractableHardtopSpider && !hasExplicitFixedGlassProof)) {
          candContradictions.push(`Body style mismatch: Observed fixed-roof coupe vs candidate open-top convertible`);
          score -= 0.60;
        } else if (isCandidateSuv) {
          candContradictions.push(`Body style mismatch: Observed coupe vs candidate SUV`);
          score -= 0.60;
        } else if (isCandidateSedan) {
          candContradictions.push(`Body style mismatch: Observed coupe vs candidate sedan`);
          score -= 0.60;
        }
      } else if (isObservedSuv) {
        if (isCandidateCoupe || candNameLower.includes('gt3')) {
          candContradictions.push(`Body style mismatch: Observed SUV vs candidate sports coupe`);
          score -= 0.60;
        }
      } else if (isObservedSedan) {
        if (isCandidateOpenTop || candNameLower.includes('spyder')) {
          candContradictions.push(`Body style mismatch: Observed sedan vs candidate open-top spyder`);
          score -= 0.60;
        }
      }

      // ── CONTRADICTION ENGINE RULE C: UNOBSERVABLE VIEWPOINT RESTRICTIONS ──
      if (viewpoint === 'front' || viewpoint === 'front_3q') {
        if (candNameLower.includes('csl') && !evidenceText.includes('csl') && !evidenceText.includes('red grille') && !evidenceText.includes('yellow drl')) {
          candUnobservable.push('CSL-specific ducktail spoiler and laser taillights are unobservable from front viewpoint');
          score -= 0.20;
        }
        if (candNameLower.includes('gt3')) {
          const hasFrontGt3Proof = evidenceText.includes('gt3') || evidenceText.includes('drs') || evidenceText.includes('hood nostril') || evidenceText.includes('fender vent');
          if (!hasFrontGt3Proof) {
            candUnobservable.push('GT3 high-mounted rear wing is unobservable from front viewpoint and front fascia lacks GT3 air extractor');
            score -= 0.25;
          }
        }
      }

      if (viewpoint === 'rear' || viewpoint === 'rear_3q') {
        if (candNameLower.includes('sto') && !evidenceText.includes('sto') && !evidenceText.includes('swan-neck') && !evidenceText.includes('snorkel')) {
          candContradictions.push('Huracán STO requires prominent roof air scoop/snorkel and giant swan-neck wing, absent from observed rear');
          score -= 0.60;
        }
      }

      // ── CONTRADICTION ENGINE RULE D: SPECIFIC VARIANT EVIDENCE CHECK ──
      const isUltraVariant = candNameLower.includes('csl') || 
                             candNameLower.includes('gt3 rs') || 
                             candNameLower.includes('svj') || 
                             candNameLower.includes('sto') ||
                             candNameLower.includes('black series');

      if (isUltraVariant) {
        const hasSpecificVariantCue = 
          evidenceText.includes('csl') ||
          evidenceText.includes('weissach') ||
          evidenceText.includes('svj') ||
          evidenceText.includes('drs') ||
          evidenceText.includes('yellow drl') ||
          evidenceText.includes('red contour') ||
          evidenceText.includes('carbon ducktail');

        if (!hasSpecificVariantCue) {
          candUnobservable.push(`Mandatory distinguishing aero/trim features for ${candidate.name} are not confirmed in visible evidence`);
          score -= 0.25;
        }
      }

      // ── CONTRADICTION ENGINE RULE E: FERRARI MODEL-FAMILY DISAMBIGUATION ──
      const hasNegativeStrakes = /\b(?:without|no|lacks?|devoid\s+of)\s+(?:horizontal\s+)?strakes?\b/i.test(evidenceText);
      // Model-specific Daytona Icona architectural cues (sculptural prototype bodywork, double-crested fenders, wraparound canopy, butterfly doors, horizontal strakes/slits, horizontal blade splitter)
      const hasDaytonaIconaCues = !hasNegativeStrakes &&
        /\b(horizontal\s+strakes?|horizontal\s+slats?|slatted\s+grille|slatted\s+bumper|headlight\s+eyelids?|eyelid\s+covers?|partial\s+covers?|wraparound\s+(?:visor|canopy|cabin|windshield|glass)|visor\s+canopy|fender-mounted\s+mirrors?|door\s+tops?\s+mirrors?|icona|horizontal\s+blade\s+splitter|double-?crested\s+(?:front\s+)?fenders?|prototype-?inspired(?:\s+sculptural)?|sculptural\s+bodywork|butterfly\s+doors?\s+(?:with\s+)?(?:integrated\s+)?(?:air\s+)?(?:intakes?|channels?)|(?:full[- ]width\s+)?horizontal\s+rear\s+strakes)\b/i.test(evidenceText);

      // Model-specific SF90 Stradale architectural cues (strictly physical C-shaped matrix / brake intake integration / shut-off Gurney)
      const hasExplicitSf90Cues = /\b(shut-?off\s+gurney|c-shaped\s+(?:matrix\s+)?(?:led\s+)?headlights?|c-clamp\s+headlights?|c-shaped\s+headlight\s+and\s+brake\s+intake|c-shaped\s+headlight\s+integration|c-shaped\s+brake\s+intake|sf90\s+stradale|sf90\s+spider)\b/i.test(evidenceText);
      const isFrontViewpoint = viewpoint === 'front' || viewpoint === 'front_3q';

      if (hasDaytonaIconaCues) {
        if (candNameLower.includes('daytona') || candNameLower.includes('sp3')) {
          candSupporting.push('Observed prototype-inspired bodywork, double-crested fenders, horizontal strakes, headlight eyelids, or wraparound canopy uniquely match Ferrari Daytona SP3 Icona design');
          score += 0.25;
        } else if (candidateMake === 'ferrari' && (candNameLower.includes('sf90') || candNameLower.includes('296') || candNameLower.includes('f8') || candNameLower.includes('roma') || candNameLower.includes('portofino') || candNameLower.includes('488') || candNameLower.includes('458'))) {
          candContradictions.push(`Observed prototype-inspired bodywork, double-crested fenders, horizontal strakes, or wraparound canopy contradict ${candidate.name} architecture`);
          score -= 0.45;
        }
      }

      if (hasExplicitSf90Cues) {
        if (candNameLower.includes('sf90')) {
          candSupporting.push('Observed C-shaped headlight/brake-intake integration or shut-off Gurney match Ferrari SF90 Stradale architecture');
          score += 0.25;
        } else if (candNameLower.includes('daytona') || candNameLower.includes('sp3')) {
          candContradictions.push('Observed C-shaped headlight/brake-intake integration or shut-off Gurney contradict Ferrari Daytona SP3 architecture');
          score -= 0.50;
        }
      } else if (hasNegativeStrakes && !isFrontViewpoint && (candNameLower.includes('daytona') || candNameLower.includes('sp3'))) {
        // Only penalize Daytona for absent strakes when the rear fascia is confirmed in view
        candContradictions.push('Confirmed absence of characteristic horizontal rear strakes contradicts Ferrari Daytona SP3');
        score -= 0.50;
      }

      const has458Cues = 
        /\b(triple\s+(?:central\s+)?exhaust|three\s+(?:central\s+)?exhaust|mustache\s+aero|deformable\s+winglets|vertical\s+swept-?back\s+headlights?)\b/i.test(evidenceText);

      if (has458Cues) {
        if (candNameLower.includes('458')) {
          candSupporting.push('Observed vertical swept-back headlights, deformable mustache aero, or triple central exhaust match Ferrari 458 architecture');
          score += 0.25;
        } else if (candidateMake === 'ferrari' && (candNameLower.includes('daytona') || candNameLower.includes('sp3'))) {
          candContradictions.push(`Observed vertical swept-back headlights or triple central exhaust contradict Ferrari Daytona SP3 horizontal strake architecture`);
          score -= 0.50;
        }
      }

      // ── CONTRADICTION ENGINE RULE F: MCLAREN 650S vs 675LT vs 720S vs 570S DISAMBIGUATION ──
      const has720sCues = /\b(eye-?socket|deep-?set\s+(?:head)?lights?|double-?skinned|p14)\b/i.test(evidenceText);
      const hasP11CrescentCues = /\b(crescent\s+(?:head)?lights?|p1-?(?:style|inspired)\s+(?:head)?lights?|c-shape(?:d)?\s+(?:head)?lights?|turning\s+vanes?|large\s+open\s+side\s+(?:radiator\s+)?scoop|p11)\b/i.test(evidenceText);
      const hasSportsSeriesCues = /\b(570s|540c|600lt|sports\s+series|floating\s+tendons?|tendon\s+doors?|teardrop\s+(?:swept\s+)?headlights?)\b/i.test(evidenceText);
      // GENERIC-MORPHOLOGY DISCIPLINE (Phase 4 invariant): a bare "front splitter" or "longtail"
      // mention is not 675LT-specific — every supercar has a splitter and "longtail" wording can
      // describe any LT generation. Only structurally LT-specific cues may boost 675LT / penalize 650S.
      const has675ltCues = /\b(675lt|active\s+longtail|longtail\s+airbrake|dual\s+high-?exit|titanium\s+circular\s+exhaust|circular\s+titanium|front\s+fender\s+louvers?|fender\s+louvers?|splitter\s+endplates?|carbon\s+endplates?|extended\s+carbon|upturned\s+endplates|blade\s+with\s+endplates|winglets?\s+at\s+the\s+outer\s+corners)\b/i.test(evidenceText);

      if (hasSportsSeriesCues) {
        if (candNameLower.includes('570s') || candNameLower.includes('540c') || candNameLower.includes('600lt')) {
          candSupporting.push('Observed floating aerodynamic tendon doors or teardrop headlights match McLaren Sports Series (570S)');
          score += 0.25;
        } else if (candNameLower.includes('650s') || candNameLower.includes('675lt') || candNameLower.includes('720s')) {
          candContradictions.push('Observed floating tendon door architecture contradicts McLaren Super Series');
          score -= 0.50;
        }
      }

      if (hasP11CrescentCues) {
        if (candNameLower.includes('650s') || (candNameLower.includes('675lt') && !has720sCues)) {
          candSupporting.push('Observed P1-style crescent headlights and turning vane scoops match McLaren P11 architecture');
          score += 0.25;
        } else if (candNameLower.includes('720s') || candNameLower.includes('p14') || candNameLower.includes('570s')) {
          candContradictions.push('Observed P1-style crescent headlights and turning vane scoops contradict candidate architecture');
          score -= 0.50;
        }
      }
      if (has720sCues) {
        if (candNameLower.includes('720s') || candNameLower.includes('p14')) {
          candSupporting.push('Observed eye-socket headlights and double-skinned aero doors match McLaren 720S architecture');
          score += 0.25;
        } else if (candNameLower.includes('650s') || candNameLower.includes('675lt')) {
          candContradictions.push('Observed eye-socket headlights and smooth double-skinned doors contradict McLaren P11 architecture');
          score -= 0.50;
        }
      }
      if (has675ltCues) {
        if (candNameLower.includes('675lt')) {
          candSupporting.push('Observed active Longtail airbrake, high-exit titanium exhausts, or carbon aero match 675LT');
          score += 0.25;
        } else if (candNameLower.includes('650s') || candNameLower.includes('720s')) {
          candContradictions.push(`Observed active Longtail airbrake or circular titanium exhausts contradict ${candidate.name} architecture`);
          score -= 0.50;
        }
      }


      // ── CONTRADICTION ENGINE RULE H: MASERATI MC20 vs GRANCABRIO / GRANTURISMO ──
      const hasMc20Cues = /\b(butterfly\s+doors?|mid-engine|cab-forward|nettuno|rear\s+engine\s+trident\s+vents?|vertical\s+(?:led\s+)?(?:slit|headlights?)|compact\s+vertical|short\s+front\s+hood|hood\s+(?:nostrils?|vents?|extractors?)|rear\s+(?:fender\s+)?shoulder\s+intakes?|mid-bumper\s+exhaust|trident\s+louver)\b/i.test(evidenceText);
      const hasGtCabrioCues = /\b(front-engine|long\s+(?:hood|bonnet)|soft\s+top|canvas\s+roof|fabric\s+roof|oval\s+concave\s+slatted\s+grille|concave\s+oval|vertical\s+slats?|chrome\s+surround|triple\s+portholes?|triple\s+(?:front\s+)?fender\s+(?:vents?|gills)|swept-back\s+almond|almond\s+headlights?|2\+2)\b/i.test(evidenceText);

      if (hasGtCabrioCues && !hasMc20Cues) {
        if (candNameLower.includes('grancabrio') || candNameLower.includes('granturismo')) {
          candSupporting.push('Observed front-engine GT proportions, oval slatted grille, or triple fender gills match GranTurismo/GranCabrio architecture');
          score += 0.25;
        } else if (candNameLower.includes('mc20')) {
          candContradictions.push('Observed front-engine GT proportions, oval slatted grille, or soft top contradict MC20 mid-engine monocoque architecture');
          score -= 0.50;
        }
      }
      if (hasMc20Cues && !hasGtCabrioCues) {
        if (candNameLower.includes('mc20')) {
          candSupporting.push('Observed mid-engine / cab-forward proportions or compact vertical lamps match Maserati MC20 architecture');
          score += 0.25;
        } else if (candNameLower.includes('grancabrio') || candNameLower.includes('granturismo')) {
          candContradictions.push('Observed mid-engine proportions or compact vertical lamps contradict front-engine GranTurismo/GranCabrio architecture');
          score -= 0.50;
        }
      }

      // ── CONTRADICTION ENGINE RULE I: PORSCHE 911 CABRIOLET vs 718 BOXSTER ──
      const has911Cues = /\b(rear-engine|sloping\s+flyline|911\s+oval|carrera)\b/i.test(evidenceText);
      const has718BoxsterCues = /\b(mid-engine\s+side\s+(?:air\s+)?intakes?|horizontal\s+front\s+led|roadster\s+proportions?|718\s+boxster)\b/i.test(evidenceText);

      if (has911Cues && candNameLower.includes('boxster')) {
        candContradictions.push('Observed rear-engine sloping flyline and 911 oval headlights contradict 718 mid-engine roadster architecture');
        score -= 0.50;
      }
      if (has718BoxsterCues && candNameLower.includes('911')) {
        candContradictions.push('Observed mid-engine side air intakes contradict 911 rear-engine architecture');
        score -= 0.50;
      }

      // ── CONTRADICTION ENGINE RULE J: NISSAN SKYLINE GT-R vs HONDA INTEGRA ──
      const hasSkylineGtrCues = /\b(quad\s+round\s+tail|twin\s+round\s+tail|circular\s+tail|skyline|gt-?r|r34|r32|r33)\b/i.test(evidenceText);
      if (hasSkylineGtrCues && candidateMake === 'honda') {
        candContradictions.push('Hard manufacturer mismatch: Observed Nissan Skyline GT-R quad round taillights and architecture contradict Honda Integra');
        return {
          name: candidate.name,
          score: 0.0,
          supporting_evidence: candSupporting,
          contradictions: candContradictions,
          unobservable_features: candUnobservable,
          invalid: true
        };
      }


      const boundedScore = Math.max(0.01, Math.min(0.99, Number(score.toFixed(3))));

      return {
        name: candidate.name,
        score: boundedScore,
        supporting_evidence: candSupporting,
        contradictions: candContradictions,
        unobservable_features: candUnobservable,
        invalid: false
      };
    });

    const allInitialCandidatesDisqualified = calibratedCandidates.length > 0 &&
      calibratedCandidates.every((c) => c.invalid || c.contradictions.some((ct) =>
        ct.includes('Severe vehicle-type mismatch') ||
        ct.includes('Hard manufacturer mismatch') ||
        ct.includes('Severe manufacturer mismatch')
      ));

    // 2b. Generalized Fine-Grained Model Discrimination
    const fgResult = fineGrainedModelDiscriminator.discriminate({
      visualEvidence: visual_evidence,
      viewpoint,
      evidenceList: [
        ...(visual_evidence.distinctive_details || []),
        visual_evidence.body_style || '',
        visual_evidence.body_proportions || '',
        visual_evidence.headlights || '',
        visual_evidence.grille || '',
        visual_evidence.roofline || '',
        visual_evidence.aero || '',
        visual_evidence.exhaust || ''
      ].filter(Boolean),
      candidates: calibratedCandidates.filter((c) => !c.invalid).map((c) => ({ name: c.name, score: c.score })),
      fallbackMake: (lockedManufacturer === 'mercedes' ? 'Mercedes-Benz' : lockedManufacturer === 'aston_martin' ? 'Aston Martin' : lockedManufacturer === 'rolls_royce' ? 'Rolls-Royce' : lockedManufacturer) || input.raw_make || undefined,
      fallbackModel: input.raw_model || undefined
    });

    if (!allInitialCandidatesDisqualified && fgResult.scoredCandidates.length > 0) {
      for (const fgCand of fgResult.scoredCandidates) {
        const fgMakeNorm = normalizeBrandKey(fgCand.make);
        if (lockedManufacturer && fgMakeNorm !== lockedManufacturer) {
          continue; // Exclude candidates outside locked manufacturer
        }

        // A commercial service/livery subject must never be resolved to a private passenger car
        // that the discriminator fabricated by peer expansion — such a candidate carries no
        // supporting observation of its own, and naming it would be a confident guess.
        if (isServiceLiveryScene && !isDocumentedServiceVehicle(fgCand.displayName.toLowerCase())) {
          continue;
        }

        const existingIdx = calibratedCandidates.findIndex((c) => {
          const cNameLower = c.name.toLowerCase();
          const fgDisplayLower = fgCand.displayName.toLowerCase();
          const fgMakeModel = `${fgCand.make} ${fgCand.model}`.toLowerCase();
          const fgModelLower = fgCand.model.toLowerCase();

          // Authoritative canonical vehicle ID match
          if (c.canonicalVehicleId && c.canonicalVehicleId === fgCand.vehicleId) {
            return true;
          }
          const cCanon = canonicalVehicleRegistry.lookupByTextOrAlias(c.name, fgCand.make);
          if (cCanon && cCanon.vehicleId === fgCand.vehicleId) {
            return true;
          }

          // Strict body style gating: A convertible/spider must never match a fixed-roof coupe candidate!
          const isCSpider = /\b(spider|spyder|cabriolet|cabrio|convertible|roadster|grancabrio|cielo)\b/i.test(cNameLower);
          const isFgSpider = /\b(spider|spyder|cabriolet|cabrio|convertible|roadster|grancabrio|cielo)\b/i.test(fgDisplayLower) || /\b(spider|spyder|cabriolet|cabrio|convertible|roadster|grancabrio|cielo)\b/i.test(fgModelLower);
          if (isCSpider !== isFgSpider) {
            return false;
          }

          // Exact displayName match is authoritative
          if (cNameLower === fgDisplayLower) {
            return true;
          }

          // Strict generation gating: If the discriminator candidate specifies a generation,
          // it must ONLY match an existing candidate that explicitly shares that EXACT same generation.
          // It must NEVER merge into an un-generationed parent candidate (which would collapse multiple
          // generation candidates into one, or overwrite sibling generations).
          const cGenMatch = cNameLower.match(/\(([^)]+)\)/);
          const fgGenMatch = fgDisplayLower.match(/\(([^)]+)\)/);
          if (fgGenMatch) {
            if (!cGenMatch || cGenMatch[1].trim() !== fgGenMatch[1].trim()) {
              return false;
            }
          } else if (cGenMatch) {
            return false;
          }

          const cleanC = cNameLower.replace(/\s*\([^)]*\)/g, '').trim();
          const cleanFg = fgDisplayLower.replace(/\s*\([^)]*\)/g, '').trim();
          if (cleanC === cleanFg || cleanC === fgMakeModel || cleanC === fgModelLower) {
            return true;
          }

          return false;
        });

        if (existingIdx >= 0) {
          const existing = calibratedCandidates[existingIdx];
          const hasExistingContradictions = Boolean(existing.contradictions && existing.contradictions.length > 0);
          const hasExistingSupporting = Boolean(existing.supporting_evidence && existing.supporting_evidence.length > 0);

          if (hasExistingContradictions) {
            existing.score = Math.min(existing.score, fgCand.calibratedScore);
          } else if (hasExistingSupporting) {
            existing.score = Math.max(existing.score, fgCand.calibratedScore);
          } else {
            existing.score = fgCand.calibratedScore;
          }
          if (fgCand.contradictions.length > 0) {
            existing.score = Math.min(existing.score, fgCand.calibratedScore);
          }
          if (!existing.supporting_evidence) existing.supporting_evidence = [];
          if (!existing.contradictions) existing.contradictions = [];
          if (!existing.unobservable_features) existing.unobservable_features = [];
          fgCand.supportingEvidence.forEach((s) => {
            if (!existing.supporting_evidence.includes(s)) existing.supporting_evidence.push(s);
          });
          fgCand.contradictions.forEach((c) => {
            if (!existing.contradictions.includes(c)) existing.contradictions.push(c);
          });
          fgCand.unobservableTraits.forEach((u) => {
            if (!existing.unobservable_features!.includes(u)) existing.unobservable_features!.push(u);
          });
        } else {
          calibratedCandidates.push({
            name: fgCand.displayName,
            score: fgCand.calibratedScore,
            supporting_evidence: fgCand.supportingEvidence,
            contradictions: fgCand.contradictions,
            unobservable_features: fgCand.unobservableTraits,
            invalid: false,
            canonicalVehicleId: fgCand.vehicleId
          });
        }
      }
    }

    // ── RAW-PROVIDER HYPOTHESIS DISCIPLINE (ARCHITECTURAL INVARIANT) ──
    // The raw provider identity is a HYPOTHESIS, never an authority:
    //     RAW PROVIDER        -> hypothesis only
    //     DISCRIMINATOR       -> final model decision
    //     WINNER -> registry -> verified specs -> API -> card
    // A candidate the discriminator could not evaluate at all (no morphological fingerprint)
    // carries no observable model-specific evidence, so it MUST NOT outrank a winner the
    // discriminator did establish from evidence. Without this, a confident raw guess that has no
    // fingerprint silently overwrites an evidence-grounded winner downstream.
    const evidenceScopeMake = lockedManufacturer || input.raw_make || undefined;

    const isEvidenceCoveredCandidate = (candidateName: string): boolean => {
      const canon = canonicalVehicleRegistry.lookupByTextOrAlias(candidateName, evidenceScopeMake);
      if (!canon) return false;
      if (fgResult.scoredCandidates.some((c) => c.vehicleId === canon.vehicleId)) return true;
      return Boolean(
        fineGrainedModelDiscriminator.getFingerprint(canon.vehicleId) ||
        fineGrainedModelDiscriminator.getFingerprint(candidateName)
      );
    };

    const fgWinner = fgResult.topCandidate;
    const fgHasGroundedWinner = Boolean(
      fgWinner &&
      fgWinner.specificEvidenceCount > 0 &&
      fgWinner.specificEvidenceCount - fgWinner.contradictionCount > 0
    );
    const rawHypothesisDemoted = new Set<string>();

    if (fgHasGroundedWinner && fgWinner) {
      const ceiling = Math.max(0.05, Number((fgWinner.calibratedScore - 0.05).toFixed(3)));
      for (const cand of calibratedCandidates) {
        if (cand.invalid) continue;
        if (isEvidenceCoveredCandidate(cand.name)) continue;
        // Demoted to an unevaluated hypothesis: it can no longer win on provider confidence alone.
        cand.score = Math.min(cand.score, ceiling);
        rawHypothesisDemoted.add(cand.name);
      }
    }

    // 3. Extract initial resolved make
    let resolvedMake = lockedManufacturer
      ? (lockedManufacturer === 'mercedes' ? 'Mercedes-Benz'
        : lockedManufacturer === 'bmw' ? 'BMW'
        : lockedManufacturer === 'aston_martin' ? 'Aston Martin'
        : lockedManufacturer === 'rolls_royce' ? 'Rolls-Royce'
        : lockedManufacturer === 'bentley' ? 'Bentley'
        : lockedManufacturer === 'chevrolet' ? 'Chevrolet'
        : lockedManufacturer === 'kia' ? 'Kia'
        : lockedManufacturer === 'rimac' ? 'Rimac'
        : lockedManufacturer === 'bugatti' ? 'Bugatti'
        : lockedManufacturer === 'lexus' ? 'Lexus'
        : lockedManufacturer === 'ford' ? 'Ford'
        : lockedManufacturer === 'mclaren' ? 'McLaren'
        : lockedManufacturer.charAt(0).toUpperCase() + lockedManufacturer.slice(1))
      : input.raw_make;

    // INVARIANT 2: CANDIDATE COMPLETENESS GATE
    // A model cannot become final unless:
    // - canonical registry entry exists
    // - database entry exists OR morphological fingerprint exists
    // - manufacturer namespace matches
    // INVARIANT 3: NO-REGISTRY FALLTHROUGH
    // If the raw provider returns a model absent from the registry/fingerprints,
    // prioritize registered evidence-grounded models rather than unverified candidates.
    const isCompleteCandidate = (cand: CandidateComparison): boolean => {
      const canon = canonicalVehicleRegistry.lookupByTextOrAlias(cand.name, resolvedMake || undefined);
      if (!canon) return false;
      if (resolvedMake && normalizeBrandKey(canon.make) !== normalizeBrandKey(resolvedMake)) return false;
      const fp = fineGrainedModelDiscriminator.getFingerprint(canon.vehicleId) ||
                 fineGrainedModelDiscriminator.getFingerprint(canon.displayName || '') ||
                 fineGrainedModelDiscriminator.getFingerprint(cand.name);
      const inDb = APEX_LOCAL_VEHICLE_DATABASE.some((v) =>
        v.id === canon.vehicleId ||
        (normalizeBrandKey(v.manufacturer) === normalizeBrandKey(canon.make) && v.model.toLowerCase() === canon.model.toLowerCase())
      );
      return Boolean(inDb || fp);
    };

    const completeCandidates = calibratedCandidates.filter((c) => !c.invalid && isCompleteCandidate(c));
    const incompleteCandidates = calibratedCandidates.filter((c) => !c.invalid && !isCompleteCandidate(c));

    const compareCandidates = (a: CandidateComparison, b: CandidateComparison): number => {
      if (b.score !== a.score) {
        return b.score - a.score;
      }
      // Tie-breaker 1: Net model-specific evidence
      const aNet = (a.supporting_evidence?.length || 0) - (a.contradictions?.length || 0);
      const bNet = (b.supporting_evidence?.length || 0) - (b.contradictions?.length || 0);
      if (bNet !== aNet) {
        return bNet - aNet;
      }
      // MANDATE 1: THE RAW PROVIDER MUST NEVER OVERRIDE AN UNCERTAIN DISCRIMINATOR
      // Do NOT break ties using raw provider hypothesis!
      // If candidates are still tied, leave them tied (return 0).
      return 0;
    };

    completeCandidates.sort(compareCandidates);
    incompleteCandidates.sort(compareCandidates);

    // Prioritize candidates passing the completeness gate
    // A complete candidate with severe contradictions (score < 0.50, body style mismatch, hard manufacturer mismatch) cannot override an uncontradicted viable candidate
    const viableCompleteCandidates = completeCandidates.filter(
      (c) => c.score >= 0.50 && !c.contradictions.some((ct) =>
        ct.includes('Severe') ||
        ct.includes('contradicts') ||
        ct.includes('Body style mismatch') ||
        ct.includes('Hard manufacturer mismatch')
      )
    );
    // A car the AI named with evidence, whose record has no fingerprint yet, must not lose to rivals
    // that have a fingerprint but nothing observed for them (Mustang vs Ford GT, NSX vs Integra).
    const specificFor = (cand: CandidateComparison) => {
      const id = cand.canonicalVehicleId || canonicalVehicleRegistry.lookupByTextOrAlias(cand.name, resolvedMake || undefined)?.vehicleId;
      return fgResult.scoredCandidates.find((c) => c.vehicleId === id);
    };
    const evidencedUnfingerprinted = viableCompleteCandidates.some((c) => (specificFor(c)?.specificEvidenceCount ?? 0) > 0 || (c.supporting_evidence?.length ?? 0) > 0 && !specificFor(c))
      ? []
      : incompleteCandidates.filter((c) => {
          const canon = canonicalVehicleRegistry.lookupByTextOrAlias(c.name, resolvedMake || undefined);
          return Boolean(canon) &&
            (!resolvedMake || normalizeBrandKey(canon!.make) === normalizeBrandKey(resolvedMake)) &&
            c.score >= 0.70 && (c.supporting_evidence?.length ?? 0) >= 2 && c.contradictions.length === 0;
        });
    let validCandidates = evidencedUnfingerprinted.length > 0
      ? [...evidencedUnfingerprinted, ...viableCompleteCandidates]
      : viableCompleteCandidates.length > 0
      ? viableCompleteCandidates
      : (completeCandidates.length > 0 ? completeCandidates : incompleteCandidates);
    const invalidCandidates = calibratedCandidates.filter((c) => c.invalid);

    // ABSTENTION IDENTITY DISCIPLINE:
    // When NO candidate carries model-specific evidence and the top of the ranking is a full
    // tie (all peers at the neutral baseline), the ranking cannot establish an exact model.
    // The presented identity must then come from the raw provider hypothesis — which at least
    // reflects what the VLM actually observed — and never from array order among
    // indistinguishable peers. This is a hypothesis fallback, not a validated exact-model
    // result: the variant tier stays refused and the result remains at family specificity.
    // When NO candidate carries model-specific evidence and the top of the ranking is a tie,
    // the system preserves honest uncertainty at model family/generation level rather than
    // resolving by raw-provider bias or unshifting unregistered hypotheses.

    // A readable "650S" or "675LT" on the car settles the P11 pair, which otherwise stays undecided.
    const p11Badges = [...new Set((`${visual_evidence.badges || ''} ${visual_evidence.text || ''}`.toLowerCase().match(/\b(?:650s|675lt)\b/g) || []))];
    const p11Badge = p11Badges.length === 1 ? p11Badges[0] : null;
    const p11BadgeWinner = p11Badge ? validCandidates.find((c) => c.name.toLowerCase().includes(p11Badge)) : undefined;
    if (p11BadgeWinner && /650s|675lt/i.test(validCandidates[0].name)) {
      validCandidates = [p11BadgeWinner, ...validCandidates.filter((c) => c !== p11BadgeWinner)];
      p11BadgeWinner.score = Math.max(0.85, p11BadgeWinner.score, Math.min(0.99, (validCandidates[1]?.score ?? 0) + 0.05));
      const proof = `Readable ${p11Badge!.toUpperCase()} badge`;
      p11BadgeWinner.supporting_evidence = [...(p11BadgeWinner.supporting_evidence || []), proof];
    }

    calibratedCandidates.length = 0;
    calibratedCandidates.push(...validCandidates, ...completeCandidates.filter(c => !validCandidates.includes(c)), ...incompleteCandidates.filter(c => !validCandidates.includes(c)), ...invalidCandidates);

    const topCandidate = validCandidates[0] || null;
    const secondCandidate = validCandidates[1] || null;
    const separation = topCandidate ? Number((topCandidate.score - (secondCandidate?.score || 0)).toFixed(3)) : 0;

    // EVIDENCE-FLOOR GATE:
    // Exact-model resolution is only defensible when at least one candidate carries observable
    // MODEL-SPECIFIC support. On the fine-grained path, generic/family-shared supporting strings
    // are NOT model-specific evidence — counting them here previously let a generic-only match
    // bypass the specificity honesty guard and canonize a wrong exact model.
    const anyModelSpecificEvidence = fgResult.scoredCandidates.length > 0
      ? (fgResult.scoredCandidates.some((c) => c.specificEvidenceCount > 0) || validCandidates.some((c) => (c.supporting_evidence?.length ?? 0) > 0 && c.score >= 0.70))
      : validCandidates.some((c) => (c.supporting_evidence?.length ?? 0) > 0);

    // Scores stop at 0.99, so two cars can look tied when one has more model-specific evidence.
    const netSpecific = (cand: CandidateComparison | null) => {
      const fg = cand && specificFor(cand);
      return fg ? fg.specificEvidenceCount - fg.contradictionCount : 0;
    };
    const cappedButSeparated = Boolean(topCandidate && secondCandidate && topCandidate.score >= 0.99 &&
      netSpecific(topCandidate) > netSpecific(secondCandidate));
    const isTiedOrDeadlocked = validCandidates.length >= 2 && separation === 0 && !cappedButSeparated;

    const areTiedCandidatesSameFamily = isTiedOrDeadlocked && (() => {
      const first = validCandidates[0];
      const second = validCandidates[1];
      if (!first || !second) return false;
      const c1 = canonicalVehicleRegistry.lookupByTextOrAlias(first.name, resolvedMake || undefined);
      const c2 = canonicalVehicleRegistry.lookupByTextOrAlias(second.name, resolvedMake || undefined);
      if (c1 && c2 && normalizeBrandKey(c1.make) === normalizeBrandKey(c2.make) && c1.model.toLowerCase() === c2.model.toLowerCase()) {
        return true;
      }
      const n1 = first.name.toLowerCase();
      const n2 = second.name.toLowerCase();
      if ((n1.includes('650s') || n1.includes('675lt')) && (n2.includes('650s') || n2.includes('675lt'))) {
        return true;
      }
      if (n1.includes('458') && n2.includes('458')) return true;
      if (n1.includes('911') && n2.includes('911')) return true;
      if (n1.includes('hurac') && n2.includes('hurac')) return true;
      if (n1.includes('296') && n2.includes('296')) return true;
      if (n1.includes('sf90') && n2.includes('sf90')) return true;
      if ((n1.includes('granturismo') || n1.includes('grancabrio')) && (n2.includes('granturismo') || n2.includes('grancabrio'))) return true;
      if (n1.includes('mc20') && n2.includes('mc20')) return true;
      if (n1.includes('supra') && n2.includes('supra')) return true;
      if (n1.includes('gemera') && n2.includes('gemera')) return true;
      return false;
    })();

    // 4. Extract hierarchical components
    let resolvedModelFamily: string | null = null;
    let resolvedGeneration: string | null = null;
    let resolvedVariant: string | null = (input.raw_variant as string | null) || null;
    let canonicalRecord: any = null;

    // Check adversarial verification feedback
    if (adversarial_result && !adversarial_result.verified) {
      resolvedVariant = null;
      if (adversarial_result.demote_to && resolvedMake) {
        const demoteLower = adversarial_result.demote_to.toLowerCase();
        const makeLower = resolvedMake.toLowerCase();
        if (!demoteLower.includes(makeLower)) {
          // Strict Cross-Brand Demotion Prohibition (Amendment 9)
        }
      }
    }

    // Contradiction Deadlock Resolution
    const allHaveSevereMismatch = validCandidates.length === 0 || calibratedCandidates.every((c) =>
      c.contradictions.some((ct) => ct.includes('Severe manufacturer mismatch') || ct.includes('Hard manufacturer mismatch') || ct.includes('Severe vehicle-type mismatch'))
    );
    const topHasSevereMismatch = Boolean(
      topCandidate && topCandidate.contradictions.some((ct) =>
        ct.includes('Severe manufacturer mismatch') || ct.includes('Hard manufacturer mismatch') || ct.includes('Severe vehicle-type mismatch')
      )
    );

    let specificity: SpecificityLevel = 'make';
    let numericSpecificity = 0;
    let reason = 'Vehicle manufacturer identified with high visual confidence.';
    let reasonCustomizedByGate = false;

    // P11 FAMILY-PAIR RESOLUTION (650S vs 675LT):
    // When the leading candidates are the McLaren P11 pair and the evidence contains NO
    // Longtail-specific architecture (airbrake, splitter endplates/louvres, high titanium
    // exhausts), the exact trim is genuinely indistinguishable. The honest resolution is
    // McLaren Super Series family uncertainty at generation level — never a coin-flip
    // between the two, and never a raw-provider-biased exact claim.
    const p11SpecificCueRe = /\b(675lt|active\s+longtail|longtail\s+airbrake|dual\s+high-?exit|titanium\s+circular\s+exhaust|circular\s+titanium|front\s+fender\s+louvers?|fender\s+louvers?|splitter\s+endplates?|carbon\s+endplates?|extended\s+carbon|upturned\s+endplates|blade\s+with\s+endplates|winglets?\s+at\s+the\s+outer\s+corners)\b/i;
    const isP11Name = (n: string | undefined): boolean => Boolean(n && (n.toLowerCase().includes('650s') || n.toLowerCase().includes('675lt')));
    const isP11PairContest =
      isP11Name(topCandidate?.name) &&
      isP11Name(validCandidates[1]?.name) &&
      !p11BadgeWinner &&
      !p11SpecificCueRe.test(evidenceText);

    if (allHaveSevereMismatch || (topHasSevereMismatch && (topCandidate?.score || 0) < 0.50)) {
      resolvedMake = null;
      resolvedModelFamily = null;
      resolvedGeneration = null;
      resolvedVariant = null;
      specificity = 'make';
      numericSpecificity = 0;
      reason = 'Severe architectural contradiction detected: observed visual cues directly contradict proposed candidates.';
    } else if (isP11PairContest) {
      resolvedModelFamily = null;
      resolvedGeneration = 'P11';
      resolvedVariant = null;
      canonicalRecord = null;
      specificity = 'generation';
      numericSpecificity = 2;
      reason = `Identified as McLaren Super Series (P11). Specific trim (650S vs 675LT) unconfirmed without observable Longtail airbrake, splitter endplates/louvres, or high-mounted titanium exhausts.`;
      reasonCustomizedByGate = true;
    } else if (!anyModelSpecificEvidence || (isTiedOrDeadlocked && !areTiedCandidatesSameFamily)) {
      // USER MANDATE 1: THE RAW PROVIDER MUST NEVER OVERRIDE AN UNCERTAIN DISCRIMINATOR
      // If the evidence pipeline reaches tie, deadlock, insufficient model-specific evidence,
      // or disqualified candidates, the final result MUST remain uncertain at make level.
      // The raw VLM's model name is NEVER a valid fallback for exact-model resolution.
      resolvedModelFamily = null;
      resolvedGeneration = null;
      resolvedVariant = null;
      canonicalRecord = null;
      specificity = 'make';
      numericSpecificity = 0;
      reason = (isTiedOrDeadlocked && !areTiedCandidatesSameFamily)
        ? 'Candidate comparison resulted in an exact tie: insufficient model-specific evidence to separate candidates.'
        : `Model family is unconfirmed: no model-specific evidence was observable to separate ${resolvedMake || 'manufacturer'} candidates from this angle.`;
    } else if (topCandidate && topCandidate.score >= 0.50) {
      // ── AMENDMENT 3: MONOTONIC SPECIFICITY & CANONICAL REGISTRY LOOKUP ──
      // Look up canonical record for the winning candidate to prevent specificity collapse
      const canonMatch = canonicalVehicleRegistry.lookupByTextOrAlias(topCandidate.name, resolvedMake || undefined);
      if (canonMatch) {
        canonicalRecord = canonMatch;
        resolvedMake = canonMatch.make;
        resolvedModelFamily = canonMatch.model;
        if (!resolvedGeneration && canonMatch.generation) {
          resolvedGeneration = canonMatch.generation;
        }
        // INVARIANT: Variant/package requires direct evidence; do NOT backfill absent trims from canonical database
        if (canonMatch.trim && (topCandidate.name.toLowerCase().includes(canonMatch.trim.toLowerCase()) || (resolvedVariant && resolvedVariant.toLowerCase() === canonMatch.trim.toLowerCase()))) {
          resolvedVariant = canonMatch.trim;
        } else if (!topCandidate.name.toLowerCase().includes(String(resolvedVariant || '').toLowerCase())) {
          resolvedVariant = resolvedVariant || null;
        }
        numericSpecificity = canonMatch.specificityLevel ?? (resolvedVariant ? 4 : resolvedGeneration ? 2 : 1);
      } else {
        const parts = topCandidate.name.split(' ');
        if (!resolvedMake && parts.length > 0) resolvedMake = parts[0];
        const makePrefix = (resolvedMake || '').toLowerCase();
        if (topCandidate.name.toLowerCase().startsWith(makePrefix + ' ')) {
          resolvedModelFamily = topCandidate.name.slice(resolvedMake!.length + 1).trim();
        } else if (parts.length > 1) {
          resolvedModelFamily = parts.slice(1).join(' ').trim();
        }
        if (resolvedModelFamily) {
          const genParenMatch = resolvedModelFamily.match(/^(.+?)\s*\(([^)]+)\)$/);
          if (genParenMatch) {
            resolvedModelFamily = genParenMatch[1].trim();
            if (!resolvedGeneration) {
              resolvedGeneration = genParenMatch[2].trim();
            }
          }
          if (input.raw_model && resolvedModelFamily.toLowerCase().startsWith(input.raw_model.toLowerCase())) {
            const remainder = resolvedModelFamily.slice(input.raw_model.length).trim();
            resolvedModelFamily = input.raw_model;
            if (remainder && !resolvedVariant) {
              resolvedVariant = remainder;
            }
          } else if (resolvedVariant && resolvedModelFamily.toLowerCase().endsWith(' ' + resolvedVariant.toLowerCase())) {
            resolvedModelFamily = resolvedModelFamily.slice(0, -(resolvedVariant.length + 1)).trim();
          }
        }
        numericSpecificity = resolvedVariant ? 4 : resolvedGeneration ? 2 : 1;
      }

      // Tracks whether an earlier gate already wrote a case-specific reason into the ladder
      // input; the honesty guard below must not overwrite those more-specific messages.

      // AMENDMENT 5: MULTI-VIEW CONSISTENCY FOR MCLAREN 675LT
      // Only cap at generation if front view lacks distinguishing front proof
      const isMcLaren675 = topCandidate.name.toLowerCase().includes('675lt');
      const isFrontView = viewpoint === 'front' || viewpoint === 'front_3q';
      const hasFront675Proof = /\b(?:front\s+fender\s+louvers?|fender\s+louvers?|carbon\s+endplates?|splitter\s+endplates?|endplates?|winglets?\s+at\s+the\s+outer\s+corners|upturned\s+endplates|blade\s+with\s+endplates|675lt)\b/i.test(evidenceText);
      if (isMcLaren675 && isFrontView && !hasFront675Proof) {
        resolvedVariant = null;
        if (!resolvedGeneration || resolvedGeneration === 'Current') resolvedGeneration = 'P11';
        numericSpecificity = 2;
        specificity = 'generation';
        reason = `Identified as McLaren Super Series (${resolvedGeneration}). Specific trim (650S vs 675LT) unconfirmed without observable rear Longtail airbrake or front louvers.`;
        reasonCustomizedByGate = true;
      }

      // AMENDMENT 6: MULTI-VIEW CONSISTENCY FOR PORSCHE 911 TURBO
      // A front / front-3q view lacking visible rear fender intercooler scoops or extending rear wing
      // cannot assert a Turbo model; it must resolve to Porsche 911 Carrera or Porsche 911 family.
      const isPorsche911Turbo = (resolvedMake?.toLowerCase() === 'porsche') &&
        (topCandidate.name.toLowerCase().includes('turbo') || String(resolvedModelFamily).toLowerCase().includes('turbo') || String(resolvedVariant).toLowerCase().includes('turbo'));
      const hasTurboProof = /\b(?:rear\s+fender\s+(?:leading\s+edge\s+)?intercooler|side\s+(?:haunch\s+)?intercooler\s+scoops?|active\s+extending\s+rear\s+wing|quad\s+rectangular\s+exhaust)\b/i.test(evidenceText);
      if (isPorsche911Turbo && isFrontView && !hasTurboProof) {
        resolvedVariant = null;
        if (resolvedModelFamily && resolvedModelFamily.toLowerCase().includes('turbo')) {
          resolvedModelFamily = '911 Carrera';
        }
        numericSpecificity = resolvedGeneration ? 2 : 1;
        reason = `Identified as Porsche 911 (${resolvedGeneration || '992'}). Turbo variant unconfirmed without observable rear haunch intercooler scoops or extending wing.`;
        reasonCustomizedByGate = true;
      }

      // AMENDMENT 7: MULTI-VIEW CONSISTENCY & VARIANT GATING FOR FERRARI 458 (F142)
      // The Ferrari 458 Italia (coupe) and 458 Spider (retractable hardtop convertible)
      // share the identical front clip, mustache winglets, and elongated vertical headlights.
      // Exact variant separation requires observable roof/deck mechanics:
      // - Spider: open cockpit / retractable hardtop / dual rear buttresses
      // - Italia: fixed coupe roof / sloping rear glass engine cover
      // If neither is observable, the identity must honestly abstain to generation level:
      // Ferrari 458 (F142) with variant = null.
      const isF142Family = (resolvedMake?.toLowerCase() === 'ferrari') &&
        (topCandidate.name.toLowerCase().includes('458') || String(resolvedModelFamily).toLowerCase().includes('458'));

      if (isF142Family) {
        const hasExplicitSpiderProof = /\b(?:open[\s-]?top|open[\s-]?cockpit|retractable\s+(?:hardtop|aluminum\s+roof|roof)|spider\s+tonneau|dual\s+(?:rear\s+)?buttresses?|buttresses\s+behind|convertible\s+(?:spider|top)|stowed\s+roof|drop[\s-]?top)\b/i.test(evidenceText);
        const hasExplicitCoupeProof = /\b(?:sloping\s+(?:full\s+)?glass\s+(?:rear\s+)?(?:hatch|screen|engine\s+cover)|rear\s+glass\s+(?:engine\s+)?(?:cover|hatch)|fixed\s+coupe\s+roof|glass\s+engine\s+(?:lid|bonnet)|transparent\s+engine\s+cover)\b/i.test(evidenceText);

        if (hasExplicitSpiderProof && !hasExplicitCoupeProof) {
          resolvedModelFamily = '458 Spider';
          resolvedVariant = 'Spider';
          if (!resolvedGeneration) resolvedGeneration = 'F142';
          numericSpecificity = 4;
          specificity = 'variant';
          reason = `Identified as Ferrari 458 Spider (${resolvedGeneration}). Confirmed with observable open-top/spider roof architecture.`;
          reasonCustomizedByGate = true;
        } else if (hasExplicitCoupeProof && !hasExplicitSpiderProof) {
          resolvedModelFamily = '458 Italia';
          resolvedVariant = null;
          if (!resolvedGeneration) resolvedGeneration = 'F142';
          numericSpecificity = 2;
          specificity = 'generation';
          reason = `Identified as Ferrari 458 Italia (${resolvedGeneration}). Confirmed with observable fixed coupe roof and rear glass engine cover.`;
          reasonCustomizedByGate = true;
        } else {
          // Genuinely lacks enough distinguishing evidence to separate Italia vs Spider:
          // Return honest family/generation-level uncertainty!
          resolvedModelFamily = '458';
          resolvedVariant = null;
          if (!resolvedGeneration) resolvedGeneration = 'F142';
          numericSpecificity = 2;
          specificity = 'generation';
          reason = `Identified as Ferrari 458 (${resolvedGeneration}). Exact variant (Italia Coupe vs Spider) unconfirmed without observable rear glass engine cover or open-top roof mechanics.`;
          reasonCustomizedByGate = true;
        }
      }

      // Invariant: A high-performance or track variant (e.g. GT3 RS, CSL, SVJ, STO) CANNOT be asserted without grounded evidence!
      const isHighVariant = Boolean(
        (resolvedVariant && /(csl|gt3\s*rs|gt2\s*rs|svj|sto|pista|weissach)/i.test(resolvedVariant)) ||
        (topCandidate?.name && /(csl|gt3\s*rs|gt2\s*rs|svj|sto|pista)/i.test(topCandidate.name)) ||
        (resolvedModelFamily && /(csl|gt3\s*rs|gt2\s*rs|svj|sto|pista)/i.test(resolvedModelFamily))
      );
      if (isHighVariant && !fgResult.evidenceGrounded) {
        resolvedVariant = null;
        if (resolvedModelFamily && /(gt3\s*rs|gt2\s*rs)/i.test(resolvedModelFamily)) {
          resolvedModelFamily = '911';
        }
        numericSpecificity = resolvedGeneration ? 2 : 1;
        reason = `Identified as ${resolvedMake} ${resolvedModelFamily}. Track/high-performance variant unconfirmed without observable aerodynamic proof.`;
        reasonCustomizedByGate = true;
      }

      if (numericSpecificity >= 4 && resolvedVariant && !anyModelSpecificEvidence) {
        // No candidate showed model-specific evidence: the exact model is indistinguishable.
        resolvedVariant = null;
        if (numericSpecificity > 2) numericSpecificity = 2;
        specificity = resolvedGeneration ? 'generation' : 'model_family';
        reason = `Model family is the highest defensible specificity: no model-specific evidence was observable to separate ${resolvedMake} candidates from this angle.`;
      } else if (numericSpecificity >= 4 && resolvedVariant) {
        specificity = 'variant';
        reason = `Exact variant confirmed with distinctive visual evidence: ${resolvedMake} ${resolvedModelFamily} ${resolvedVariant || ''}.`;
      } else if (numericSpecificity >= 2) {
        if (!anyModelSpecificEvidence && !reasonCustomizedByGate) {
          // HONESTY GUARD: no candidate separated on evidence, so no candidate's registry record
          // can claim its generation. The identity is a hypothesis fallback at family level —
          // never "Generation confirmed" inherited from an arbitrary tie-winner's record.
          // (Reasons already customized by earlier gates — e.g. the 675LT front-view ambiguity
          // message — are more specific and are preserved.)
          specificity = 'model_family';
          reason = `Model family is the highest defensible specificity: no model-specific evidence was observable to separate ${resolvedMake} candidates from this angle.`;
        } else {
          specificity = 'generation';
          reason = `Generation confirmed (${resolvedGeneration || ''}) for ${resolvedMake} ${resolvedModelFamily}.`;
        }
      } else {
        specificity = 'model_family';
        reason = `Model family confirmed: ${resolvedMake} ${resolvedModelFamily}.`;
      }
    } else {
      resolvedVariant = null;
      specificity = 'make';
      numericSpecificity = 0;
      reason = `Candidate confidence low (${topCandidate ? topCandidate.score.toFixed(2) : 0}); identified at manufacturer level only. Specific model and trim unconfirmed.`;
    }

    if (specificity !== 'variant') {
      resolvedVariant = null;
    }

    // ── SCOPED CONTRADICTION ENGINE: ISOLATE WINNER FROM RUNNER-UP CONTRADICTIONS ──
    const activeContradictions: string[] = [...globalContradictions];
    if (topCandidate && topCandidate.contradictions) {
      topCandidate.contradictions.forEach((ct) => {
        if (!activeContradictions.includes(ct)) activeContradictions.push(ct);
      });
    } else if (allHaveSevereMismatch) {
      // In a deadlock where all candidates were disqualified, include candidates' disqualifying contradictions
      calibratedCandidates.forEach((cand) => {
        cand.contradictions?.forEach((ct) => {
          if (!activeContradictions.includes(ct)) activeContradictions.push(ct);
        });
      });
    }

    const isExoticOrHighVariant = (topCandidate?.name.toLowerCase() || '').match(/(csl|gt3|gt2|svj|sto|sp3|senna|p1|laferrari|chiron|revuelto)/i);
    const needsAdversarial = Boolean(
      isExoticOrHighVariant &&
      topCandidate &&
      topCandidate.score >= 0.65 &&
      !adversarial_result
    );

    const isF142Unconfirmed = (resolvedMake?.toLowerCase() === 'ferrari') && resolvedModelFamily === '458' && !resolvedVariant;
    const finalVehicleId = isF142Unconfirmed
      ? (canonicalRecord?.vehicleId || 'ferrari-458-italia')
      : ((resolvedModelFamily && canonicalRecord)
        ? canonicalRecord.vehicleId
        : (resolvedModelFamily && topCandidate ? canonicalVehicleRegistry.lookupByTextOrAlias(topCandidate.name, resolvedMake || undefined)?.vehicleId : undefined));
    const finalDisplayName = isF142Unconfirmed
      ? `${resolvedMake} 458 (${resolvedGeneration || 'F142'})`
      : ((resolvedModelFamily && canonicalRecord)
        ? canonicalRecord.displayName
        : (resolvedModelFamily && canonicalRecord ? `${canonicalRecord.make} ${canonicalRecord.model}` : (resolvedModelFamily && topCandidate ? topCandidate.name : (resolvedMake ? `${resolvedMake} (Model Family Uncertain)` : undefined))));

    return {
      identification: {
        make: resolvedMake,
        model_family: resolvedModelFamily,
        generation: resolvedGeneration,
        variant: resolvedVariant
      },
      specificity_level: specificity,
      specificity_level_numeric: numericSpecificity,
      calibrated_candidates: calibratedCandidates,
      top_candidate: topCandidate,
      candidate_separation: separation,
      contradictions: activeContradictions,
      reason,
      needs_adversarial_verification: needsAdversarial,
      needs_neutral_verification: Boolean(
        !reasonCustomizedByGate &&
        (anyModelSpecificEvidence || fgResult.rawConflict) &&
        (fgResult.needsVerification || fgResult.rawConflict || separation < 0.15)
      ),
      raw_conflict: fgResult.rawConflict,
      canonical_vehicle_id: finalVehicleId,
      canonical_display_name: finalDisplayName,
      discriminator_identity: (() => {
        if (!resolvedModelFamily) return resolvedMake ? `${resolvedMake} (Model Family Uncertain)` : undefined;
        if (isF142Unconfirmed) return finalDisplayName;
        if (canonicalRecord) return canonicalRecord.displayName;
        if (fgResult.topCandidate) return fgResult.topCandidate.displayName;
        return topCandidate?.name || undefined;
      })(),
      gate_customized: reasonCustomizedByGate,
      // A raw-provider hypothesis that the discriminator could not evaluate is never a validated
      // exact-model result, even if it wins because no evidence-grounded winner existed.
      evidence_grounded: (fgResult.scoredCandidates.length > 0 ? fgResult.evidenceGrounded : Boolean(topCandidate && (topCandidate.supporting_evidence?.length || 0) > 0))
        && (Boolean(anyModelSpecificEvidence) || Boolean(fgResult.rawConflict))
        && !(topCandidate && rawHypothesisDemoted.has(topCandidate.name))
    };
  }
}

export const hierarchicalClassifier = new HierarchicalClassifier();
