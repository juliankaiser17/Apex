/** The "Wrong car?" picker data (generated from the canonical registry by scripts/build-correction-index.mjs). */
import index from './pickerIndex.json';

export interface PickerSpecs {
  horsepower: number | null;
  topSpeedKmH: number | null;
  zeroToHundredSec: number | null;
  torqueNm: number | null;
  kerbWeightKg: number | null;
}
export interface PickerGeneration { id: string; generation: string | null; years: string | null; specs: PickerSpecs | null }
export interface PickerModel { model: string; generations: PickerGeneration[] }
export interface PickerMake { make: string; models: PickerModel[] }

export const PICKER_MAKES: PickerMake[] = (index as { makes: PickerMake[] }).makes;

const norm = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();

export function searchMakes(query: string): PickerMake[] {
  const q = norm(query);
  if (!q) return PICKER_MAKES;
  return PICKER_MAKES.filter(m => norm(m.make).includes(q) || m.models.some(x => norm(`${m.make} ${x.model}`).includes(q)));
}

export function searchModels(make: PickerMake, query: string): PickerModel[] {
  const q = norm(query);
  return q ? make.models.filter(m => norm(m.model).includes(q)) : make.models;
}

/** The registry entry for an id, with its make and model. */
export function findRegistryEntry(id: string | null | undefined): { make: string; model: string; gen: PickerGeneration } | null {
  if (!id) return null;
  for (const m of PICKER_MAKES) for (const x of m.models) for (const g of x.generations) if (g.id === id) return { make: m.make, model: x.model, gen: g };
  return null;
}
