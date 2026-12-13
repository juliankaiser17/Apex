/**
 * Your friends' recent scans on the Map (owner request, 2026-11-26; DECISIONS D36).
 *
 * Only what the server already publishes for every card: `garage.latitude/longitude` hold the PUBLIC point
 * (the centre of the ~1.5 km grid cell holding the real one, set no earlier than 5 minutes after the scan, and never
 * for Hidden spots; 2026-11-20_location_sharing.sql, 2026-12-13_location_grid.sql). Friends see the same
 * approximate area as anyone else, never the exact place.
 * The photo column is not loaded for the pins (it can be large); a tapped card loads its full row.
 */
import { create } from 'zustand';
import { isValidUuid, supabase } from '../../lib/supabase';
import type { CarCard } from '../../types/apex';
import { fetchFriendsGraph } from '../friends/friendsData';
import { toPublicCard } from '../profile/publicProfileData';

export type FriendSpot = CarCard & { ownerId: string; ownerName: string };

export const FRIEND_SPOT_DAYS = 30;
export const FRIEND_SPOT_LIMIT = 300;
const PIN_COLUMNS = 'id, user_id, card_number, make, model, rarity, city, country, scanned_at, latitude, longitude, xp_earned';

export const useFriendSpots = create<{ spots: FriendSpot[]; forUser: string | null }>(() => ({ spots: [], forUser: null }));

let inflight: Promise<void> | null = null;

/** Loads (or reloads) the signed-in user's friends' public spots. A read error keeps the last list. */
export function loadFriendSpots(meId: string | null | undefined): Promise<void> {
  if (!isValidUuid(meId)) {
    useFriendSpots.setState({ spots: [], forUser: null });
    return Promise.resolve();
  }
  if (inflight) return inflight;
  inflight = (async () => {
    try {
      const graph = await fetchFriendsGraph(meId);
      const friends = graph.friends.filter(f => isValidUuid(f.id)).slice(0, 200);
      if (friends.length === 0) {
        useFriendSpots.setState({ spots: [], forUser: meId });
        return;
      }
      const names = new Map(friends.map(f => [f.id, f.handle]));
      const since = new Date(Date.now() - FRIEND_SPOT_DAYS * 86400000).toISOString();
      const { data, error } = await supabase
        .from('garage')
        .select(PIN_COLUMNS)
        .in('user_id', friends.map(f => f.id))
        .not('latitude', 'is', null)
        .gte('scanned_at', since)
        .order('scanned_at', { ascending: false })
        .limit(FRIEND_SPOT_LIMIT);
      if (error || !Array.isArray(data)) return;
      const spots: FriendSpot[] = [];
      for (const row of data as Record<string, unknown>[]) {
        const lat = Number(row.latitude);
        const lng = Number(row.longitude);
        if (!Number.isFinite(lat) || !Number.isFinite(lng) || (lat === 0 && lng === 0)) continue;
        const ownerId = String(row.user_id);
        spots.push({ ...toPublicCard(row), latApprox: lat, lngApprox: lng, ownerId, ownerName: names.get(ownerId) || 'friend' });
      }
      useFriendSpots.setState({ spots, forUser: meId });
    } catch {
      /* offline: keep the last list */
    } finally {
      inflight = null;
    }
  })();
  return inflight;
}

/** The full card (with its photo) for the detail view, or null. */
export async function loadFriendCard(cardId: string): Promise<CarCard | null> {
  if (!isValidUuid(cardId)) return null;
  const { data, error } = await supabase.from('garage').select('*').eq('id', cardId).maybeSingle();
  if (error || !data) return null;
  const card = toPublicCard(data as Record<string, unknown>);
  const lat = Number((data as Record<string, unknown>).latitude);
  const lng = Number((data as Record<string, unknown>).longitude);
  return Number.isFinite(lat) && Number.isFinite(lng) ? { ...card, latApprox: lat, lngApprox: lng } : card;
}
