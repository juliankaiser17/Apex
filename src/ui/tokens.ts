/**
 * Apex new UI design tokens, typed mirror of src/ui/theme.css and src/ui/motion.css (brief §4, §4A.1).
 * Components use CSS variables (`var(--accent)`) or the `ui-` Tailwind utilities; this file exists for code that
 * needs the raw values (canvas export, contrast checks, Framer Motion transitions).
 * scripts/ui-migration/check-contrast.mjs fails if a value here differs from the CSS.
 */

export const color = {
  bg: '#0a0b0d',
  surface: '#14161a',
  surfaceGlass: 'rgba(20, 22, 26, 0.78)',
  surfaceRaised: '#1b1d21',
  hairline: 'rgba(238, 238, 236, 0.1)',
  text: '#eeeeec',
  textMuted: '#8e9199',
  accent: '#ffd23f',
  onAccent: '#0a0b0d',
  accentSoft: 'rgba(255, 210, 63, 0.16)',
  scrim: 'rgba(0, 0, 0, 0.62)',
  danger: '#e0909e',
  success: '#7fae94',
  warn: '#d9a441',
  streak: '#f5c542',
  streakPillBg: 'rgba(245, 197, 66, 0.14)',
  streakPillBorder: 'rgba(245, 197, 66, 0.45)',
  streakPillText: '#f8d676',
  outlineBorder: 'rgba(238, 238, 236, 0.25)',
  outlineBorderHover: 'rgba(238, 238, 236, 0.5)',
  chipBorder: 'rgba(238, 238, 236, 0.2)',
  radioOff: 'rgba(238, 238, 236, 0.3)',
  switchOff: '#2a2a2e',
  segmentedThumb: 'rgba(255, 210, 63, 0.2)',
  spinnerRing: 'rgba(10, 11, 13, 0.25)',
  skeletonBase: '#14161a',
  skeletonHighlight: '#1f2227',
  sheetBorder: 'rgba(255, 210, 63, 0.35)',
  sheetHandle: 'rgba(238, 238, 236, 0.25)',
} as const;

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
  common: '#9b978d',
  uncommon: '#7fae94',
  rare: '#7ea6c9',
  epic: '#a48bc9',
  legendary: '#c8a97a',
  mythic: '#efe6da',
} as const;
export const mythicPrism = ['#e9c9d9', '#9fd0e8', '#c9b8f0'] as const;
export type RarityTier = keyof typeof rarity;

export const font = {
  display: "'Apex Barlow Condensed', 'Arial Narrow', sans-serif",
  body: "'Apex Barlow', system-ui, sans-serif",
  cardDisplay: "'Apex Cormorant Garamond', Georgia, serif",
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
