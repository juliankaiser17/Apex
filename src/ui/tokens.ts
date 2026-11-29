/**
 * Apex new UI design tokens, typed mirror of src/ui/theme.css and src/ui/motion.css (brief §4, §4A.1).
 * Components use CSS variables (`var(--accent)`) or the `ui-` Tailwind utilities; this file exists for code that
 * needs the raw values (canvas export, contrast checks, Framer Motion transitions).
 * scripts/ui-migration/check-contrast.mjs fails if a value here differs from the CSS.
 */

/** LIGHT theme, the default (DECISIONS D49). */
export const color = {
  bg: '#ffffff',
  surface: '#f3f3f1',
  surfaceGlass: 'rgba(255, 255, 255, 0.94)',
  surfaceRaised: '#ffffff',
  hairline: 'rgba(17, 17, 17, 0.1)',
  text: '#111111',
  textMuted: '#5c5c5a',
  accent: '#111111',
  onAccent: '#ffffff',
  accentSoft: 'rgba(17, 17, 17, 0.08)',
  scrim: 'rgba(0, 0, 0, 0.4)',
  danger: '#b3261e',
  success: '#2e7d4f',
  warn: '#8a5a00',
  streak: '#c98a00',
  streakPillBg: 'rgba(255, 210, 63, 0.28)',
  streakPillBorder: 'rgba(201, 138, 0, 0.45)',
  streakPillText: '#5c3f00',
  outlineBorder: 'rgba(17, 17, 17, 0.25)',
  outlineBorderHover: 'rgba(17, 17, 17, 0.5)',
  chipBorder: 'rgba(17, 17, 17, 0.2)',
  radioOff: 'rgba(17, 17, 17, 0.3)',
  switchOff: '#d6d6d2',
  segmentedThumb: 'rgba(17, 17, 17, 0.1)',
  spinnerRing: 'rgba(255, 255, 255, 0.35)',
  skeletonBase: '#ececea',
  skeletonHighlight: '#f6f6f4',
  sheetBorder: 'rgba(17, 17, 17, 0.12)',
  sheetHandle: 'rgba(17, 17, 17, 0.25)',
} as const;

/** DARK theme (Settings > Appearance; `:root[data-theme="dark"]`). Same keys. */
export const colorDark: Record<keyof typeof color, string> = {
  bg: '#000000',
  surface: '#111111',
  surfaceGlass: 'rgba(17, 17, 17, 0.94)',
  surfaceRaised: '#1a1a1a',
  hairline: 'rgba(255, 255, 255, 0.12)',
  text: '#ffffff',
  textMuted: '#a3a3a0',
  accent: '#ffffff',
  onAccent: '#000000',
  accentSoft: 'rgba(255, 255, 255, 0.12)',
  scrim: 'rgba(0, 0, 0, 0.62)',
  danger: '#e0909e',
  success: '#7fae94',
  warn: '#d9a441',
  streak: '#f5c542',
  streakPillBg: 'rgba(245, 197, 66, 0.14)',
  streakPillBorder: 'rgba(245, 197, 66, 0.45)',
  streakPillText: '#f8d676',
  outlineBorder: 'rgba(255, 255, 255, 0.25)',
  outlineBorderHover: 'rgba(255, 255, 255, 0.5)',
  chipBorder: 'rgba(255, 255, 255, 0.2)',
  radioOff: 'rgba(255, 255, 255, 0.3)',
  switchOff: '#2a2a2e',
  segmentedThumb: 'rgba(255, 255, 255, 0.16)',
  spinnerRing: 'rgba(0, 0, 0, 0.25)',
  skeletonBase: '#111111',
  skeletonHighlight: '#1c1c1c',
  sheetBorder: 'rgba(255, 255, 255, 0.14)',
  sheetHandle: 'rgba(255, 255, 255, 0.25)',
};

/** The only yellow (D49): small highlights, the mythic dot and border. The legendary dot uses legendGold. */
export const highlight = '#ffd23f';
export const legendGold = '#c8a97a';

/** CSS variable name for each `color` key (same order), used by the drift check. */
export const colorVar: Record<keyof typeof color, string> = {
  bg: '--bg',
  surface: '--surface',
  surfaceGlass: '--surface-glass',
  surfaceRaised: '--surface-raised',
  hairline: '--hairline',
  text: '--text',
  textMuted: '--text-muted',
  accent: '--accent',
  onAccent: '--on-accent',
  accentSoft: '--accent-soft',
  scrim: '--scrim',
  danger: '--danger',
  success: '--success',
  warn: '--warn',
  streak: '--streak',
  streakPillBg: '--streak-pill-bg',
  streakPillBorder: '--streak-pill-border',
  streakPillText: '--streak-pill-text',
  outlineBorder: '--outline-border',
  outlineBorderHover: '--outline-border-hover',
  chipBorder: '--chip-border',
  radioOff: '--radio-off',
  switchOff: '--switch-off',
  segmentedThumb: '--segmented-thumb',
  spinnerRing: '--spinner-ring',
  skeletonBase: '--skeleton-base',
  skeletonHighlight: '--skeleton-highlight',
  sheetBorder: '--sheet-border',
  sheetHandle: '--sheet-handle',
};

/** Rarity colors: functional only, never decoration; unaffected by accent themes. Gold means Legendary only. */
export const rarity = {
  common: '#6b6b66',
  uncommon: '#3f7a5a',
  rare: '#3d6a91',
  epic: '#6a4f99',
  legendary: '#7d5f33',
  mythic: '#6e5300',
} as const;
/** Rarity label colors on the dark theme. */
export const rarityDark: Record<keyof typeof rarity, string> = {
  common: '#a3a3a0',
  uncommon: '#7fae94',
  rare: '#7ea6c9',
  epic: '#a48bc9',
  legendary: '#c8a97a',
  mythic: '#ffd23f',
};
export const mythicPrism = ['#ffd23f', '#ffd23f', '#ffd23f'] as const;
export type RarityTier = keyof typeof rarity;

export const font = {
  display: "'Apex Manrope', system-ui, sans-serif",
  body: "'Apex Manrope', system-ui, sans-serif",
  cardDisplay: "'Apex Manrope', system-ui, sans-serif",
  cardText: "'Apex Manrope', system-ui, sans-serif",
} as const;

export const radius = { button: 6, panel: 8, card: 10, pill: 16, sheet: 16 } as const;
export const space = { unit: 4, gutter: 20, touch: 44 } as const;

/** §4A.1 (ms). Easing strings are CSS cubic-bezier(); `bezier` arrays are for Framer Motion. */
export const motion = {
  ease: {
    out: 'cubic-bezier(0.2, 0.8, 0.2, 1)',
    spring: 'cubic-bezier(0.3, 1.4, 0.5, 1)',
    in: 'cubic-bezier(0.4, 0, 1, 1)',
  },
  bezier: {
    out: [0.2, 0.8, 0.2, 1],
    spring: [0.3, 1.4, 0.5, 1],
    in: [0.4, 0, 1, 1],
  },
  duration: {
    pressIn: 60,
    pressOut: 90,
    hover: 150,
    chip: 180,
    scrim: 200,
    segmented: 220,
    sheet: 250,
    switch: 240,
    pop: 380,
    enter: 380,
    flip: 600,
    revealRise: 900,
    revealFlash: 600,
    shimmer: 1400,
    breathe: 2400,
    glowPulse: 3200,
    sheen: 4200,
    spinner: 700,
    shake: 300,
    progress: 400,
  },
  /** Button success hold (Motion board: 1.2 s loading + 1.4 s success in the demo). */
  successHold: 1400,
  errorHold: 400,
  stagger: 60,
  staggerCap: 12,
} as const;

/** CSS variable for each duration key, used by the drift check. */
export const durationVar: Record<keyof typeof motion.duration, string> = {
  pressIn: '--d-press-in',
  pressOut: '--d-press-out',
  hover: '--d-hover',
  chip: '--d-chip',
  scrim: '--d-scrim',
  segmented: '--d-segmented',
  sheet: '--d-sheet',
  switch: '--d-switch',
  pop: '--d-pop',
  enter: '--d-enter',
  flip: '--d-flip',
  revealRise: '--d-reveal-rise',
  revealFlash: '--d-reveal-flash',
  shimmer: '--d-shimmer',
  breathe: '--d-breathe',
  glowPulse: '--d-glow-pulse',
  sheen: '--d-sheen',
  spinner: '--d-spinner',
  shake: '--d-shake',
  progress: '--d-progress',
};
