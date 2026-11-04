/**
 * Purchasable card skins — alternate frame finishes for collectible cards.
 * The default (no skinId / 'classic') finish is the gold frame everyone has for free.
 */

export interface CardSkin {
  id: string;
  name: string;
  description: string;
  priceCoins: number;
  enthusiastOnly: boolean;
  /** Replaces the gold edge gradient (TornFrame's edgeBackground). */
  edgeGradient: string;
  /** Replaces the glow color regardless of rarity, so the skin reads clearly on any card. */
  glowColor: string;
}

export const CARD_SKINS: CardSkin[] = [
  {
    id: 'chrome',
    name: 'Chrome',
    description: 'A cold brushed-steel frame with a white-blue glow.',
    priceCoins: 600,
    enthusiastOnly: false,
    edgeGradient: 'linear-gradient(145deg, #E4E7EB 0%, #9AA5B1 35%, #F4F6F8 55%, #7B8794 80%, #CBD2D9 100%)',
    glowColor: 'rgba(190, 210, 230, 0.55)',
  },
  {
    id: 'neon',
    name: 'Neon',
    description: 'An electric magenta-cyan frame for cards that need to stand out.',
    priceCoins: 900,
    enthusiastOnly: false,
    edgeGradient: 'linear-gradient(145deg, #FF2FD0 0%, #7A2FFF 35%, #2FE8FF 60%, #FF2FD0 100%)',
    glowColor: 'rgba(255, 47, 208, 0.55)',
  },
  {
    id: 'carbon',
    name: 'Carbon',
    description: 'A matte woven-carbon frame with a subtle red edge glow.',
    priceCoins: 750,
    enthusiastOnly: false,
    edgeGradient: 'linear-gradient(145deg, #3A3A3D 0%, #1A1A1C 35%, #4A4A4E 55%, #141416 80%, #2E2E31 100%)',
    glowColor: 'rgba(220, 60, 60, 0.4)',
  },
  {
    id: 'aurora',
    name: 'Aurora',
    description: 'Enthusiast exclusive — a shifting green-violet holographic frame.',
    priceCoins: 0,
    enthusiastOnly: true,
    edgeGradient: 'linear-gradient(145deg, #4CFFB0 0%, #7A6CFF 30%, #FF6CD9 55%, #4CFFB0 80%, #7A6CFF 100%)',
    glowColor: 'rgba(124, 255, 189, 0.55)',
  },
  {
    id: 'obsidian-gold',
    name: 'Obsidian Gold',
    description: 'Enthusiast exclusive — near-black frame with a razor-thin gold edge.',
    priceCoins: 0,
    enthusiastOnly: true,
    edgeGradient: 'linear-gradient(145deg, #0A0A0B 0%, #E8B84B 8%, #0A0A0B 16%, #0A0A0B 84%, #E8B84B 92%, #0A0A0B 100%)',
    glowColor: 'rgba(232, 184, 75, 0.5)',
  },
];

export function getCardSkin(skinId: string | undefined): CardSkin | null {
  if (!skinId) return null;
  return CARD_SKINS.find(s => s.id === skinId) || null;
}
