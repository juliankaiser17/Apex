import type { RarityTier } from '../types/apex';

export const RARITY_CONFIG: Record<RarityTier, {
  label: string;
  color: string;
  glow: string;
  borderClass: string;
  bgGradient: string;
  badgeBg: string;
  xpBase: number;
  tierIndex: number;
  shapeClass: string;
}> = {
  common: {
    label: 'Common',
    color: '#9CA3AF',
    glow: 'rgba(156, 163, 175, 0.25)',
    borderClass: 'border-white/15',
    bgGradient: 'from-[#141414] to-[#0A0A0A]',
    badgeBg: 'bg-white/10 text-white/70 border-white/15',
    xpBase: 50,
    tierIndex: 1,
    shapeClass: 'apex-card-shape-common'
  },
  uncommon: {
    label: 'Uncommon',
    color: '#4ADE80',
    glow: 'rgba(74, 222, 128, 0.25)',
    borderClass: 'border-emerald-400/25',
    bgGradient: 'from-[#121a15] to-[#0A0A0A]',
    badgeBg: 'bg-emerald-400/10 text-emerald-300 border-emerald-400/25',
    xpBase: 100,
    tierIndex: 2,
    shapeClass: 'apex-card-shape-uncommon'
  },
  rare: {
    label: 'Rare',
    color: '#38BDF8',
    glow: 'rgba(56, 189, 248, 0.28)',
    borderClass: 'border-sky-400/30',
    bgGradient: 'from-[#0f1a22] to-[#0A0A0A]',
    badgeBg: 'bg-sky-400/10 text-sky-300 border-sky-400/30',
    xpBase: 200,
    tierIndex: 3,
    shapeClass: 'apex-card-shape-rare'
  },
  epic: {
    label: 'Epic',
    color: '#B084F5',
    glow: 'rgba(176, 132, 245, 0.3)',
    borderClass: 'border-violet-400/35',
    bgGradient: 'from-[#171023] to-[#0A0A0A]',
    badgeBg: 'bg-violet-400/10 text-violet-300 border-violet-400/35',
    xpBase: 400,
    tierIndex: 4,
    shapeClass: 'apex-card-shape-epic'
  },
  legendary: {
    label: 'Legendary',
    color: '#E8B84B',
    glow: 'rgba(232, 184, 75, 0.35)',
    borderClass: 'border-amber-400/45',
    bgGradient: 'from-[#201a0c] to-[#0A0A0A]',
    badgeBg: 'bg-amber-400/15 text-amber-300 border-amber-400/45',
    xpBase: 750,
    tierIndex: 5,
    shapeClass: 'apex-card-shape-legendary'
  },
  mythic: {
    label: 'Mythic',
    color: '#F2EFE6',
    glow: 'rgba(242, 239, 230, 0.4)',
    borderClass: 'border-[#F2EFE6]/50',
    bgGradient: 'from-[#1c1c1c] to-[#0A0A0A]',
    badgeBg: 'bg-white/15 text-white border-white/50',
    xpBase: 1500,
    tierIndex: 6,
    shapeClass: 'apex-card-shape-mythic'
  }
};

export function calculateScanXp(rarity: RarityTier, isFirstGlobal: boolean = true, isFirstCity: boolean = false): number {
  const base = RARITY_CONFIG[rarity]?.xpBase || 100;
  let xp = base;
  if (isFirstGlobal) xp += 300;
  else if (isFirstCity) xp += 150;
  return xp;
}

export function getRarityFromScore(score: number): RarityTier {
  if (score < 20) return 'common';
  if (score < 40) return 'uncommon';
  if (score < 60) return 'rare';
  if (score < 75) return 'epic';
  if (score < 90) return 'legendary';
  return 'mythic';
}

import { getProgressToNextLevel, getXPRequired } from './mastery';

export function calculateXpForLevel(level: number): number {
  return getXPRequired(level);
}

export function getLevelFromXp(xp: number, userLevel: number = 1): { level: number; currentXp: number; nextLevelXp: number; progressPercent: number } {
  const p = getProgressToNextLevel(userLevel, xp);
  return {
    level: p.level,
    currentXp: p.currentXp,
    nextLevelXp: p.requiredXp,
    progressPercent: p.percentage
  };
}
