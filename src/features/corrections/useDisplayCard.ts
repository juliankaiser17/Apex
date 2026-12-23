/**
 * What a card SHOWS once a user corrected it ("Wrong car?", DECISIONS D48). Display only: rarity, XP, value and the
 * stored AI identity (badges, quests, leaderboards) are never changed. Specs come from the canonical registry when the
 * picked model is in it ("Est."), otherwise "Specs unavailable"; AI-only details that would describe the wrong car
 * (engine, body, years, origin) are not shown.
 */
import { useEffect } from 'react';
import type { CarCard } from '../../types/apex';
import type { EstimatedSpecs } from '../cards/cardSpecs';
import { correctionsEnabled } from './flag';
import { useIdentityStore, queuedFor, type CardIdentity } from './identityStore';
import { findRegistryEntry } from './pickerIndex';

export interface DisplayInfo {
  card: CarCard;
  identitySource: 'ai' | 'user';
  pending: boolean;
  pendingFailed: string | null;
  specsUnavailable: boolean;
  specsEstimated: boolean;
}

export function applyIdentity(card: CarCard, identity: CardIdentity): Omit<DisplayInfo, 'pending' | 'pendingFailed'> {
  const entry = identity.isOther ? null : findRegistryEntry(identity.registryId);
  const s = entry?.gen.specs || null;
  const val = (v: number | null | undefined) => (typeof v === 'number' && v > 0 ? v : undefined);
  const shown: CarCard = {
    ...card,
    make: identity.make,
    model: identity.isOther ? '' : identity.model,
    generation: identity.generation || undefined,
    trim: undefined,
    productionYears: entry?.gen.years || undefined,
    yearEstimate: undefined as any,
    engine: undefined,
    bodyStyle: undefined as any,
    originCountry: undefined as any,
    horsepower: val(s?.horsepower) as any,
    topSpeedKmH: val(s?.topSpeedKmH) as any,
    zeroToHundredSec: val(s?.zeroToHundredSec) as any,
    torqueNm: val(s?.torqueNm),
    kerbWeightKg: val(s?.kerbWeightKg),
  };
  const hasSpecs = Boolean(s && (s.horsepower || s.topSpeedKmH || s.zeroToHundredSec || s.torqueNm || s.kerbWeightKg));
  return { card: shown, identitySource: 'user', specsUnavailable: !hasSpecs, specsEstimated: hasSpecs };
}

export function useDisplayCard(card: CarCard): DisplayInfo {
  // Haiku scanner: specs the server's AI estimated (none in the catalogue) get the same "Est." label
  const specsEstimated = (card as EstimatedSpecs).specsEstimated === true;
  const enabled = correctionsEnabled();
  const identity = useIdentityStore(s => (enabled ? s.identities[card.id] : undefined));
  const queue = useIdentityStore(s => s.queue);
  const request = useIdentityStore(s => s.request);
  useEffect(() => { if (enabled && card.id) request(card.id); }, [enabled, card.id, request]);
  if (!enabled) return { card, identitySource: 'ai', pending: false, pendingFailed: null, specsUnavailable: false, specsEstimated };
  const queued = queuedFor(card, queue);
  if (queued) {
    const pickIdentity: CardIdentity = { make: queued.pick.make, model: queued.pick.model || '', generation: queued.pick.generation ?? null, registryId: queued.pick.registryId ?? null, isOther: Boolean(queued.pick.other) };
    return { ...applyIdentity(card, pickIdentity), pending: !queued.failed, pendingFailed: queued.failed || null };
  }
  if (identity) return { ...applyIdentity(card, identity), pending: false, pendingFailed: null };
  return { card, identitySource: 'ai', pending: false, pendingFailed: null, specsUnavailable: false, specsEstimated };
}
