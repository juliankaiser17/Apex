/**
 * Coin packs for sale: none (review fix 4, DECISIONS D26).
 *
 * The old list had four packs with prices ($1.99–$19.99) that the store's mock `purchaseCoinPack` "sold" without
 * any payment. Coin packs are not on sale, so the list is empty: `getCoinPack` finds nothing and the mock refuses
 * every pack ("Unknown coin pack"), even if something still calls it. Part C would add real Google Play products
 * here, with prices read from the store, never written in the code.
 */

export interface CoinPack {
  id: string;
  coins: number;
  priceLabel: string;
  bonusLabel?: string;
}

export const COIN_PACKS: CoinPack[] = [];

export function getCoinPack(packId: string): CoinPack | null {
  return COIN_PACKS.find(p => p.id === packId) || null;
}
