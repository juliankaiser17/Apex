/**
 * D49 rarity: a small dot. Mythic = the yellow highlight, legendary = gold, every other tier the neutral grey.
 * One helper for every place that shows a tier (cards, Garage chips and list, Home carousel, Profile tiles; D52).
 * Labels say the tier; colour is never the only signal.
 */
import { THEME } from '../utils/designTokens';

export type RarityLike = string | null | undefined;

export function rarityDot(rarity: RarityLike): string {
  const r = (rarity || '').toLowerCase();
  return r === 'mythic' ? THEME.highlight : r === 'legendary' ? THEME.legend : THEME.dot;
}

/** "Mythic", "Legendary", … for a tier string; "Common" when unknown. */
export function rarityLabel(rarity: RarityLike): string {
  const r = (rarity || 'common').toLowerCase();
  return r.charAt(0).toUpperCase() + r.slice(1);
}
