/**
 * The card's recognition source after a restart (window 10, D64; owner 2026-12-21).
 *
 * The server saves it with the card (`garage.recognition_source`: carnet | pipeline | ai_guess, and
 * `garage.in_catalogue`), set only by record_car_scan from its own rows, never by the app
 * (2026-12-21_carnet_outside.sql). The protected store rebuilds cards from `garage` field by field and drops both, so
 * a card outside the catalogue came back as a plain "Certain" card. This sync reads the cards outside the catalogue
 * once per load and puts the two fields back on the store's cards:
 *   - `identificationStatus` 'not_in_catalogue' (the card back says "AI guess"),
 *   - `recognitionSource` 'carnet' when the server confirmed CarNET's answer ("CarNET · Not a catalogue card").
 * A card that already carries a status (just scanned, or local only) is left as it is. Before the migration is
 * applied the read fails and nothing changes.
 */
import { isValidUuid, supabase } from '../../lib/supabase';
import { useApexStore } from '../../store/useApexStore';
import type { CarCard } from '../../types/apex';

export type SourceRow = { id: string; recognition_source: string | null; in_catalogue: boolean | null };
type Card = CarCard & { serverRecorded?: boolean; recognitionSource?: string | null };

/** The cards to patch: server cards without a status whose row says "outside the catalogue". Pure, for tests. */
export function applySources(garage: Card[], rows: SourceRow[]): Card[] | null {
  const byId = new Map(rows.filter(r => r && r.in_catalogue === false).map(r => [r.id, r]));
  let changed = false;
  const next = garage.map(c => {
    const r = byId.get(c.id);
    if (!r || c.identificationStatus) return c;
    changed = true;
    return {
      ...c,
      identificationStatus: 'not_in_catalogue' as unknown as CarCard['identificationStatus'],
      recognitionSource: r.recognition_source === 'carnet' ? 'carnet' : null,
    };
  });
  return changed ? next : null;
}

/** Server cards that still need a look (no status yet, not looked at for this account). Pure, for tests. */
export function cardsToCheck(garage: Card[], checked: Set<string>): string[] {
  return garage.filter(c => c.serverRecorded && !c.identificationStatus && !checked.has(c.id)).map(c => c.id);
}

let started = false;

export function startCardSourceSync(): void {
  if (started) return;
  started = true;
  let account: string | null = null;
  const checked = new Set<string>();
  let busy = false;

  const run = async () => {
    const s = useApexStore.getState();
    const uid = s.user?.id ?? null;
    // only with the session: without it RLS answers nothing and the cards would count as looked at
    if (!uid || !isValidUuid(uid) || s.authStatus !== 'AUTHENTICATED') return;
    if (uid !== account) {
      account = uid;
      checked.clear();
    }
    if (busy) return;
    const ids = cardsToCheck(s.garage as Card[], checked);
    if (ids.length === 0) return;
    busy = true;
    ids.forEach(id => checked.add(id)); // once per card and load: no repeated reads while offline
    try {
      const { data, error } = await supabase
        .from('garage')
        .select('id, recognition_source, in_catalogue')
        .eq('user_id', uid)
        .eq('in_catalogue', false)
        .limit(1000);
      if (error || !Array.isArray(data)) return; // offline, or the migration is not applied: next app start
      const now = useApexStore.getState();
      if ((now.user?.id ?? null) !== uid) return;
      const next = applySources(now.garage as Card[], data as SourceRow[]);
      if (next) useApexStore.setState({ garage: next as CarCard[] });
    } catch {
      /* never in the way of the app */
    } finally {
      busy = false;
    }
  };

  let timer: ReturnType<typeof setTimeout> | undefined;
  const soon = () => {
    if (timer) clearTimeout(timer);
    timer = setTimeout(() => void run(), 800);
  };
  soon();
  useApexStore.subscribe((state, prev) => {
    if (state.garage !== prev.garage || state.user?.id !== prev.user?.id || state.authStatus !== prev.authStatus) soon();
  });
}
