/**
 * Purchasable coin packs. priceLabel is display-only until real App Store /
 * Google Play IAP products are wired in — see purchaseCoinPack in the store.
 */

export interface CoinPack {
  id: string;
  coins: number;
  priceLabel: string;
  bonusLabel?: string;
}

export const COIN_PACKS: CoinPack[] = [
  { id: 'coins_small', coins: 500, priceLabel: '$1.99' },
  { id: 'coins_medium', coins: 1500, priceLabel: '$4.99', bonusLabel: '+20% bonus' },
  { id: 'coins_large', coins: 4000, priceLabel: '$9.99', bonusLabel: '+35% bonus' },
  { id: 'coins_mega', coins: 9000, priceLabel: '$19.99', bonusLabel: '+50% bonus' },
];

export function getCoinPack(packId: string): CoinPack | null {
  return COIN_PACKS.find(p => p.id === packId) || null;
}
