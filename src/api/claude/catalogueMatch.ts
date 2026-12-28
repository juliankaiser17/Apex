/**
 * Haiku's answer → an Apex catalogue record, or null when the car is not in the catalogue. Read-only use of the registry.
 *
 * Strict on purpose, because wrong specs are worse than estimated ones. The registry's own text lookup is fuzzy (a 1974
 * Countach can become the 2021 LPI 800-4) and its aliases are broad ("BMW M4" is an alias of the M4 CSL). Here the
 * model words must be equal, trim included, and the years or the generation code must fit.
 */
import { canonicalVehicleRegistry, type CanonicalVehicleRecord } from '../../ai-engine/canonical/canonicalVehicleRegistry';
import { mapCarnet, normMake, normName } from '../carnet/carnetMapping';

export interface NamedCar { make: string; model: string; generation: string; years: string }
export interface CatalogueMatch {
  id: string;
  variantUncertain: boolean;
  /** The record carries no real specs (see hasPlaceholderSpecs): identity from the catalogue, specs from elsewhere. */
  placeholderSpecs: boolean;
}

/** "2013-2016" → [2013, 2016]; "2018-", "2018 - present" → [2018, 9999]; "1995" → [1995, 1995]; null without a year. */
export function yearRange(years: unknown): [number, number] | null {
  const s = String(years ?? '');
  const found = s.match(/\d{4}/g)?.map(Number);
  if (!found) return null;
  if (found.length > 1) return [found[0], Math.max(found[0], found[found.length - 1])];
  return [found[0], /now|present|[-–—]\s*$/i.test(s) ? 9999 : found[0]];
}

/**
 * Some registry records were never filled in: all of them say "OEM Verified Spec", 450 hp, 290 km/h, "2015–present",
 * whatever the car (a Kia Forte included). Their specs and years must not be shown or matched on.
 */
export function hasPlaceholderSpecs(rec: Pick<CanonicalVehicleRecord, 'engine'>): boolean {
  return /^(oem verified spec|not known)$/i.test(String(rec.engine ?? '').trim());
}

/** Words that do not make a different car (the registry's trim words for a model's normal version included). */
const NEUTRAL = new Set(['base', 'coupe', 'premium', 'standard', 'icona', 'series', 'attack', 'w12', 'p400']);
const wordsKey = (s: string) => [...new Set(normName(s).split(' '))].filter(w => w && !NEUTRAL.has(w)).sort().join(' ');
/** Generation codes: "2nd gen (KF)" → kf; "7th Generation (CN7)" → cn7; "C8" → c8. */
const genCodes = (s: string) => normName(s).split(' ').filter(w => /^(?=.*[a-z])[a-z0-9]{2,5}$/.test(w) && !/^(\d+(st|nd|rd|th)|gen|mk|one|two|first|third|coupe|sedan|early|late|phase|serie|the|and|with)$/.test(w));

export function matchCatalogue(car: NamedCar): CatalogueMatch | null {
  const make = normMake(car.make);
  const model = wordsKey(car.model);
  const years = yearRange(car.years);
  if (!make || !model || !years) return null;

  const named = canonicalVehicleRegistry.getAll().filter(rec =>
    normMake(rec.make) === make && wordsKey(`${rec.model} ${rec.trim ?? ''}`) === model);

  const real = named.filter(rec => {
    if (hasPlaceholderSpecs(rec)) return false;
    const made = yearRange(rec.productionYears) ?? [rec.yearStart, 9999];
    return years[0] >= made[0] - 2 && years[0] <= made[1];
  });
  if (real.length) {
    real.sort((a, b) => Math.abs(years[0] - a.yearStart) - Math.abs(years[0] - b.yearStart));
    return { id: real[0].vehicleId, variantUncertain: false, placeholderSpecs: false };
  }

  // The table the owner approved for CarNET: generic names ("Huracan", "M4") by first year, base record first
  const mapped = mapCarnet({ make_name: car.make, model_name: car.model, generation_name: car.generation, years: car.years });
  if ('ids' in mapped) {
    const rec = canonicalVehicleRegistry.getById(mapped.ids[0])!;
    return { id: rec.vehicleId, variantUncertain: mapped.ids.length > 1, placeholderSpecs: hasPlaceholderSpecs(rec) };
  }

  // Unfilled records have no usable years: only the generation code can confirm them
  const codes = new Set(genCodes(car.generation));
  const byCode = named.find(rec => hasPlaceholderSpecs(rec) && genCodes(rec.generation).some(c => codes.has(c)));
  return byCode ? { id: byCode.vehicleId, variantUncertain: false, placeholderSpecs: true } : null;
}
