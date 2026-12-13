/** CarNET answer → Apex registry generation (window 9, D57). Read-only use of the registry. */
import { canonicalVehicleRegistry } from '../../ai-engine/canonical/canonicalVehicleRegistry';
import { CARNET_MAP, CARNET_MAKE_ALIASES, type CarnetMapRow } from './carnetMappingTable';

export interface CarnetMmg {
  make_name?: string;
  model_name?: string;
  generation_name?: string;
  years?: string;
  probability?: number;
}

export interface CarnetMapping {
  row: CarnetMapRow;
  ids: string[];          // ids that exist in the registry, base first
  firstYear: number;
}

export type CarnetMapMiss = 'other' | 'no_years' | 'pre_1995' | 'unmapped' | 'not_in_registry';

export function normName(s: unknown): string {
  return String(s ?? '')
    .normalize('NFD').replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

export function normMake(s: unknown): string {
  const n = normName(s);
  return CARNET_MAKE_ALIASES[n] ?? n;
}

/** First year of CarNET's "years" field ("2017-", "2009-2015", "2016 - Now"); null when missing. */
export function firstYear(years: unknown): number | null {
  const m = String(years ?? '').match(/(\d{4})/);
  return m ? Number(m[1]) : null;
}

export function mapCarnet(mmg: CarnetMmg | null | undefined): CarnetMapping | { miss: CarnetMapMiss } {
  const make = normMake(mmg?.make_name);
  const model = normName(mmg?.model_name);
  if (!make || !model || make === 'other' || model === 'other') return { miss: 'other' };
  const year = firstYear(mmg?.years);
  if (year === null) return { miss: 'no_years' };
  if (year < 1995) return { miss: 'pre_1995' };
  const row = CARNET_MAP.find(r => r.make === make && r.models.includes(model) && year >= r.from && year <= r.to);
  if (!row) return { miss: 'unmapped' };
  const ids = row.ids.filter(id => canonicalVehicleRegistry.getById(id));
  if (!ids.length) return { miss: 'not_in_registry' };
  return { row, ids, firstYear: year };
}
