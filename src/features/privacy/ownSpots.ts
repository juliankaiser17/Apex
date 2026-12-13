/**
 * Your own spots at their true position (A2; DECISIONS D19 "you always see your own spots", D22).
 *
 * Since the location-sharing migration, `garage.latitude/longitude` hold only the PUBLIC point (none for 5 minutes,
 * then the centre of its ~1.5 km grid cell; never for Hidden). The position the phone recorded is in
 * `spot_locations`, which only its owner can read. This store loads yours, so the Map can draw your own cards there. It is the position the phone sent:
 * until A2 step 2 (protected scanner change) the scanner still blurs it 1.5–2.2 km on the phone before sending, so
 * for now "true" means "as recorded", not the exact spot.
 */
import { create } from 'zustand';
import { isValidUuid, supabase } from '../../lib/supabase';
import { useApexStore } from '../../store/useApexStore';

export interface OwnPosition {
  lat: number;
  lng: number;
}

interface OwnSpotsState {
  positions: Record<string, OwnPosition>;
  userId: string | null;
}

export const useOwnSpots = create<OwnSpotsState>(() => ({ positions: {}, userId: null }));

let token = 0;

export async function loadOwnSpots(): Promise<void> {
  const t = ++token;
  const id = useApexStore.getState().user?.id;
  if (!id || !isValidUuid(id)) {
    useOwnSpots.setState({ positions: {}, userId: null });
    return;
  }
  const { data, error } = await supabase.from('spot_locations').select('card_id, lat, lng').eq('user_id', id).limit(2000);
  if (t !== token) return;
  if (error || !Array.isArray(data)) return; // offline / not readable: keep what we had
  const positions: Record<string, OwnPosition> = {};
  for (const r of data as Array<{ card_id?: string; lat?: number; lng?: number }>) {
    if (r.card_id && Number.isFinite(r.lat) && Number.isFinite(r.lng)) positions[r.card_id] = { lat: Number(r.lat), lng: Number(r.lng) };
  }
  useOwnSpots.setState({ positions, userId: id });
}

let started = false;
let timer: number | undefined;

/** Loads at start, on every account change, and shortly after your garage grows (a new spot was saved). */
export function startOwnSpotsSync(): void {
  if (started) return;
  started = true;
  let account = useApexStore.getState().user?.id ?? null;
  let count = useApexStore.getState().garage.length;
  let auth = useApexStore.getState().authStatus;
  void loadOwnSpots();
  useApexStore.subscribe(state => {
    const id = state.user?.id ?? null;
    // the cached user id can appear before the session is restored: read again once signed in (RLS returns
    // nothing without the session)
    const authChanged = state.authStatus !== auth;
    auth = state.authStatus;
    if (id !== account || (authChanged && state.authStatus === 'AUTHENTICATED')) {
      account = id;
      count = state.garage.length;
      useOwnSpots.setState({ positions: {}, userId: null });
      void loadOwnSpots();
      return;
    }
    if (state.garage.length > count) {
      window.clearTimeout(timer);
      timer = window.setTimeout(() => void loadOwnSpots(), 2000); // the garage write is not awaited by the store
    }
    count = state.garage.length;
  });
}
