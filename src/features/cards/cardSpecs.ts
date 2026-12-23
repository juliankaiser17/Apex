/**
 * Estimated specs after a restart (Haiku scanner). The server keeps one row of specs per car it had no catalogue
 * numbers for (`outside_specs`, 2026-12-22_claude_scan.sql). The store rebuilds cards from `garage`, which has no
 * engine, torque or weight, so this reads the player's own rows once per load and puts them back on the cards, marked
 * as estimates. A card that has verified specs is left alone. Before the migration the read fails and nothing changes.
 */
import { isValidUuid, supabase } from '../../lib/supabase';
import { useApexStore } from '../../store/useApexStore';
import type { CarCard } from '../../types/apex';

export type SpecsRow = {
  card_id: string; version: string | null; engine: string | null; horsepower: number | null; torque_nm: number | null;
  top_speed_kmh: number | null; zero_to_hundred_seconds: number | string | null; kerb_weight_kg: number | null;
  production_years: string | null; origin_country: string | null; body_style: string | null;
};
/** What the scanner and this file add to a card at runtime (the card type itself is a protected file). */
export type EstimatedSpecs = { specsEstimated?: boolean; specsVersion?: string | null };
type Card = CarCard & EstimatedSpecs & { serverRecorded?: boolean };

/** The garage with estimated specs filled in, or null when nothing changes. Pure, for tests. */
export function applySpecs(garage: Card[], rows: SpecsRow[]): Card[] | null {
  const byId = new Map(rows.filter(r => r && (r.engine || r.horsepower)).map(r => [r.card_id, r]));
  let changed = false;
  const next = garage.map(c => {
    const r = byId.get(c.id);
    if (!r || !c.serverRecorded || c.specsEstimated || c.torqueNm) return c;
    changed = true;
    return {
      ...c,
      engine: r.engine ?? c.engine,
      horsepower: r.horsepower ?? undefined,
      torqueNm: r.torque_nm ?? undefined,
      topSpeedKmH: r.top_speed_kmh ?? undefined,
      zeroToHundredSec: r.zero_to_hundred_seconds == null ? undefined : Number(r.zero_to_hundred_seconds),
      kerbWeightKg: r.kerb_weight_kg ?? undefined,
      productionYears: r.production_years ?? c.productionYears,
      originCountry: r.origin_country ?? c.originCountry,
      bodyStyle: (r.body_style ?? c.bodyStyle) as CarCard['bodyStyle'],
      specsEstimated: true,
      specsVersion: r.version,
    } as Card;
  });
  return changed ? next : null;
}

let started = false;

export function startCardSpecsSync(): void {
  if (started) return;
  started = true;
  let account: string | null = null;
  let rows: SpecsRow[] | null = null; // null: not read yet for this account
  let reading = false;

  const run = async () => {
    const s = useApexStore.getState();
    const uid = s.user?.id ?? null;
    if (!uid || !isValidUuid(uid) || s.authStatus !== 'AUTHENTICATED') return;
    if (uid !== account) {
      account = uid;
      rows = null;
    }
    if (rows === null) {
      if (reading || !(s.garage as Card[]).some(c => c.serverRecorded && !c.torqueNm)) return;
      reading = true;
      let read: SpecsRow[] = []; // a failure is not repeated until the next app start
      try {
        const { data, error } = await supabase.rpc('my_outside_specs');
        if (!error && Array.isArray(data)) read = data as SpecsRow[];
      } catch {
        /* never in the way of the app */
      } finally {
        reading = false;
      }
      if (uid !== account) return;
      rows = read;
    }
    const now = useApexStore.getState();
    if ((now.user?.id ?? null) !== uid || rows.length === 0) return;
    const next = applySpecs(now.garage as Card[], rows);
    if (next) useApexStore.setState({ garage: next as CarCard[] });
  };

  let timer: ReturnType<typeof setTimeout> | undefined;
  const soon = () => {
    if (timer) clearTimeout(timer);
    timer = setTimeout(() => void run(), 900);
  };
  soon();
  useApexStore.subscribe((state, prev) => {
    if (state.garage !== prev.garage || state.user?.id !== prev.user?.id || state.authStatus !== prev.authStatus) soon();
  });
}
