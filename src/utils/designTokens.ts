import type { RarityTier } from '../types/apex';

/**
 * APEX design system — single source of truth for the 2026 redesign.
 * Mirrors the exact values from the design spec (APEX Redesign/*.html).
 */

/**
 * Plain light redesign (DECISIONS D49): theme-aware colours for screens outside `.apex-ui`. They are CSS variables
 * (src/index.css `--apex-*`), so they follow Settings → Appearance. Converted screens use THEME; COLORS below is the
 * old dark palette, kept until every screen is converted.
 */
export const THEME = {
  bg: 'var(--apex-bg)',
  surface: 'var(--apex-surface)',
  card: 'var(--apex-card)',
  line: 'var(--apex-line)',
  text: 'var(--apex-text)',
  muted: 'var(--apex-muted)',
  track: 'var(--apex-track)',
  primary: 'var(--apex-primary)',
  onPrimary: 'var(--apex-on-primary)',
  highlight: 'var(--apex-highlight)',
  legend: 'var(--apex-legend)',
  dot: 'var(--apex-dot)',
  photo: 'var(--apex-photo)',
} as const;

export const COLORS = {
  background: '#0F1012',
  surface: '#17181B',
  cardInner: '#111215',
  border: '#25262B',
  borderStrong: '#2A2B30',
  text: '#F4F4F5',
  textMuted: '#9A9CA3',
  tabInactive: '#85878F',
  accentGold: '#F2C14E',
  goldLabel: '#C9A86E',
} as const;

/** Gold frame gradient used on every card's torn edge, plus the Daily Drop / mystery card. */
export const GOLD_FRAME_GRADIENT =
  'linear-gradient(160deg, #E9D3A3 0%, #B88A4E 22%, #F3E2BC 45%, #9C7440 68%, #D9BB82 100%)';

/** Card shield-edge stroke: bright gold at the top fading to dark bronze at the bottom. */
export const SHIELD_EDGE_GRADIENT = 'linear-gradient(180deg, #F7D27A 0%, #8A6A2E 100%)';

/** Dark charred band sandwiched between the gold stroke and the card body. */
export const SHIELD_CHARRED_BAND = '#1A1208';

export const GOLD_PROFILE_RING_GRADIENT =
  'linear-gradient(160deg, #E9D3A3 0%, #B88A4E 35%, #F3E2BC 60%, #9C7440 100%)';

export interface RarityToken {
  color: string;
  textColor: string;
  glow: string;
  /** "r,g,b" triplet for the aura's rgba() stacks (ambient halo, embers, rim light). */
  auraRgb: string;
}

export const RARITY_TOKENS: Record<RarityTier, RarityToken> = {
  common: { color: '#9A9CA3', textColor: '#9A9CA3', glow: 'rgba(154,156,163,0.42)', auraRgb: '200,200,200' },
  uncommon: { color: '#9A9CA3', textColor: '#9A9CA3', glow: 'rgba(154,156,163,0.42)', auraRgb: '200,200,200' },
  rare: { color: '#6FA8FF', textColor: '#8AB8FF', glow: 'rgba(111,168,255,0.42)', auraRgb: '77,163,255' },
  epic: { color: '#B794FF', textColor: '#B794FF', glow: 'rgba(183,148,255,0.42)', auraRgb: '168,107,255' },
  legendary: { color: '#F2C14E', textColor: '#F2C14E', glow: 'rgba(242,193,78,0.42)', auraRgb: '255,184,64' },
  mythic: { color: '#FF7A9A', textColor: '#FF7A9A', glow: 'rgba(255,122,154,0.42)', auraRgb: '255,184,64' },
};

export function getRarityToken(rarity: RarityTier): RarityToken {
  return RARITY_TOKENS[rarity] || RARITY_TOKENS.rare;
}

/** Fonts (DECISIONS D49): Manrope everywhere, self-hosted (src/ui/fonts.css). The old names are kept for callers. */
export const FONT_UI = "'Apex Manrope', system-ui, sans-serif";
export const FONT_SERIF_ITALIC = "'Apex Manrope', system-ui, sans-serif";
export const FONT_MONO = "'Apex Manrope', system-ui, sans-serif";
