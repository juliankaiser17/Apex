/**
 * How each rarity looks on the street Home (DECISIONS D67): ground colour, metal frame, card shape, and how wide the
 * giant tier word runs per 1 px of font size (measured in Barlow Condensed 800), so every word fills the post.
 */
import type { CSSProperties } from 'react';
import type { RarityTier } from '../../types/apex';

export interface TierLook {
  color: string;
  /** the same colour mixed into the night ground (13%) */
  night: string;
  frame: string;
  shape: string;
  wordEm: number;
}

export const TIER_LOOK: Record<RarityTier, TierLook> = {
  common: {
    color: '#a0a3aa',
    night: '#252731',
    frame: 'linear-gradient(125deg, #e9ebef, #7c8088 30%, #d5d8dd 48%, #6e727a 70%, #c9ccd2)',
    shape: 'polygon(0.0% 5.7%, 0.5% 3.2%, 2.0% 1.4%, 4.5% 0.4%, 8.0% 0.0%, 92.0% 0.0%, 95.5% 0.4%, 98.0% 1.4%, 99.5% 3.2%, 100.0% 5.7%, 100.0% 94.3%, 99.5% 96.8%, 98.0% 98.6%, 95.5% 99.6%, 92.0% 100.0%, 8.0% 100.0%, 4.5% 99.6%, 2.0% 98.6%, 0.5% 96.8%, 0.0% 94.3%)',
    wordEm: 2.95,
  },
  uncommon: {
    color: '#cdd1d6',
    night: '#2b2d37',
    frame: 'linear-gradient(125deg, #ffffff, #8f959e 28%, #f1f3f5 48%, #7f858e 70%, #e4e7ea)',
    shape: 'polygon(6.9% 1.5%, 8.0% 0.9%, 9.2% 0.4%, 10.6% 0.1%, 12.0% 0.0%, 88.0% 0.0%, 89.4% 0.1%, 90.8% 0.4%, 92.0% 0.9%, 93.1% 1.5%, 97.9% 4.9%, 98.8% 5.7%, 99.5% 6.6%, 99.9% 7.5%, 100.0% 8.6%, 100.0% 91.4%, 99.9% 92.5%, 99.5% 93.4%, 98.8% 94.3%, 97.9% 95.1%, 93.1% 98.5%, 92.0% 99.1%, 90.8% 99.6%, 89.4% 99.9%, 88.0% 100.0%, 12.0% 100.0%, 10.6% 99.9%, 9.2% 99.6%, 8.0% 99.1%, 6.9% 98.5%, 2.1% 95.1%, 1.2% 94.3%, 0.5% 93.4%, 0.1% 92.5%, 0.0% 91.4%, 0.0% 8.6%, 0.1% 7.5%, 0.5% 6.6%, 1.2% 5.7%, 2.1% 4.9%)',
    wordEm: 3.91,
  },
  rare: {
    color: '#6fa8ff',
    night: '#1f283c',
    frame: 'linear-gradient(125deg, #d3e4ff, #2f6fd6 30%, #9cc3ff 48%, #2459b4 70%, #86b5ff)',
    shape: 'polygon(0.0% 7.9%, 2.4% 7.7%, 4.8% 7.1%, 6.9% 6.1%, 8.6% 4.9%, 9.9% 3.4%, 10.7% 1.7%, 11.0% 0.0%, 89.0% 0.0%, 89.3% 1.7%, 90.1% 3.4%, 91.4% 4.9%, 93.1% 6.1%, 95.2% 7.1%, 97.6% 7.7%, 100.0% 7.9%, 100.0% 92.1%, 97.6% 92.3%, 95.2% 92.9%, 93.1% 93.9%, 91.4% 95.1%, 90.1% 96.6%, 89.3% 98.3%, 89.0% 100.0%, 11.0% 100.0%, 10.7% 98.3%, 9.9% 96.6%, 8.6% 95.1%, 6.9% 93.9%, 4.8% 92.9%, 2.4% 92.3%, -0.0% 92.1%)',
    wordEm: 1.84,
  },
  epic: {
    color: '#b794ff',
    night: '#28263c',
    frame: 'linear-gradient(125deg, #efe5ff, #7443dd 30%, #cdb3ff 48%, #5d31bd 70%, #b794ff)',
    shape: 'polygon(16.5% 2.5%, 18.3% 1.4%, 20.4% 0.6%, 22.6% 0.2%, 25.0% 0.0%, 75.0% 0.0%, 77.4% 0.2%, 79.6% 0.6%, 81.7% 1.4%, 83.5% 2.5%, 96.5% 11.8%, 98.0% 13.1%, 99.1% 14.5%, 99.8% 16.1%, 100.0% 17.9%, 100.0% 82.1%, 99.8% 83.9%, 99.1% 85.5%, 98.0% 86.9%, 96.5% 88.2%, 83.5% 97.5%, 81.7% 98.6%, 79.6% 99.4%, 77.4% 99.8%, 75.0% 100.0%, 25.0% 100.0%, 22.6% 99.8%, 20.4% 99.4%, 18.3% 98.6%, 16.5% 97.5%, 3.5% 88.2%, 2.0% 86.9%, 0.9% 85.5%, 0.2% 83.9%, 0.0% 82.1%, 0.0% 17.9%, 0.2% 16.1%, 0.9% 14.5%, 2.0% 13.1%, 3.5% 11.8%)',
    wordEm: 1.54,
  },
  legendary: {
    color: '#f2c14e',
    night: '#302b25',
    frame: 'linear-gradient(125deg, #fff3c4, #b87d08 30%, #ffdf7c 48%, #9a6504 70%, #ffcf4a)',
    shape: 'polygon(0.0% 3.6%, 0.3% 2.0%, 1.2% 0.9%, 2.8% 0.2%, 5.0% 0.0%, 95.0% 0.0%, 97.2% 0.2%, 98.8% 0.9%, 99.7% 2.0%, 100.0% 3.6%, 100.0% 72.4%, 99.7% 74.1%, 99.0% 75.6%, 97.7% 76.9%, 95.8% 78.0%, 54.2% 98.0%, 52.1% 98.8%, 50.0% 99.0%, 47.9% 98.8%, 45.8% 98.0%, 4.2% 78.0%, 2.3% 76.9%, 1.0% 75.6%, 0.3% 74.1%, 0.0% 72.4%)',
    wordEm: 4.05,
  },
  mythic: {
    color: '#ff7a9a',
    night: '#32222f',
    frame: 'linear-gradient(125deg, #ffe0e8, #c72b55 30%, #ff9db5 48%, #a41d43 70%, #ff7a9a)',
    shape: 'polygon(45.4% 1.5%, 47.7% 0.9%, 50.0% 0.7%, 52.3% 0.9%, 54.6% 1.5%, 95.4% 14.5%, 97.4% 15.4%, 98.9% 16.5%, 99.7% 17.9%, 100.0% 19.6%, 100.0% 80.4%, 99.7% 82.1%, 98.9% 83.5%, 97.4% 84.6%, 95.4% 85.5%, 54.6% 98.5%, 52.3% 99.1%, 50.0% 99.3%, 47.7% 99.1%, 45.4% 98.5%, 4.6% 85.5%, 2.6% 84.6%, 1.1% 83.5%, 0.3% 82.1%, 0.0% 80.4%, 0.0% 19.6%, 0.3% 17.9%, 1.1% 16.5%, 2.6% 15.4%, 4.6% 14.5%)',
    wordEm: 2.61,
  },
};

/** The look as CSS variables, for `.street-tier` and `.sk-card` (ui/street.css). */
export function tierVars(rarity: string | undefined): CSSProperties {
  const t = tierLook(rarity);
  return { '--tier': t.color, '--tier-night': t.night, '--frame': t.frame, '--shape': t.shape, '--word-em': t.wordEm } as CSSProperties;
}

export function tierLook(rarity: string | undefined): TierLook & { tier: RarityTier } {
  const tier = (rarity && rarity in TIER_LOOK ? rarity : 'common') as RarityTier;
  return { ...TIER_LOOK[tier], tier };
}
