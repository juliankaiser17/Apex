/**
 * Looks on a profile (DECISIONS D62): the banner the user wears and the car they chose as their cover photo.
 * - Your own profile: the chosen card from your garage; the rarest find when none is chosen (or it was deleted).
 * - Someone else's: profile_looks gives the card id only when you may see their collection; the card is then read
 *   through the garage RLS like their other cards (one small read, only when it is not among the cards already loaded).
 * With the Looks flag off: no banner and the rarest find, as before.
 */
import { useEffect, useState } from 'react';
import type { CarCard } from '../../types/apex';
import { isValidUuid, supabase } from '../../lib/supabase';
import { effectiveLook, type Look } from '../looks/catalog';
import { useLook } from '../looks/looksClient';
import { PUBLIC_CARD_COLUMNS, toPublicCard } from './publicProfileData';

export type ProfileLooks = { banner: Look | null; cover: CarCard | null; chosen: boolean };

const remote = new Map<string, CarCard | null>();

/** `cards`: the cards already on screen (your garage, or their latest cards); `fallback`: the rarest-find cover. */
export function useProfileLooks(userId: string | null | undefined, cards: readonly CarCard[], fallback: CarCard | null, own: boolean): ProfileLooks {
  const entry = useLook(userId);
  // the server already hid a Pro banner whose owner's Pro ended; effectiveLook only checks the id and the kind
  const banner = effectiveLook(entry.banner, 'banner', true);
  const id = entry.cover;
  const local = id ? cards.find(c => c.id === id) ?? null : null;
  const [fetched, setFetched] = useState<CarCard | null>(() => (id ? remote.get(id) ?? null : null));

  useEffect(() => {
    if (!id || local || own || !isValidUuid(id)) {
      setFetched(null);
      return;
    }
    if (remote.has(id)) {
      setFetched(remote.get(id) ?? null);
      return;
    }
    let alive = true;
    void supabase
      .from('garage')
      .select(PUBLIC_CARD_COLUMNS)
      .eq('id', id)
      .maybeSingle()
      .then(
        ({ data, error }) => {
          const card = !error && data ? toPublicCard(data as Record<string, unknown>) : null;
          remote.set(id, card);
          if (alive) setFetched(card);
        },
        () => alive && setFetched(null),
      );
    return () => {
      alive = false;
    };
  }, [id, local, own]);

  const chosen = local ?? fetched;
  return { banner, cover: chosen ?? fallback, chosen: !!chosen };
}
