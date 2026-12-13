/**
 * Rank badge (D52 Direction A; the review page's emblem(), redesign/refresh/index.html): a hexagon with tier chevrons
 * (III = 1, II = 2, I = 3) or, for Apex, an "A" mark. D49: black and white only (rank colours are Update 2,
 * Direction C). Drawn in currentColor: an outline, or with `filled` a solid hexagon with the mark in `markColor`
 * (default the page background), e.g. a white badge with a black mark inside the black pill.
 */
import type { RankName, RankTier } from '../../types/dbUpdate1';
import { chevrons, rankLabel } from './rankMath';

const HEX = 'M32 3 L57 17.5 V46.5 L32 61 L7 46.5 V17.5 Z';

export interface RankBadgeProps {
  rank: RankName;
  tier: RankTier;
  size?: 20 | 24 | 32 | 58 | number;
  filled?: boolean;
  markColor?: string;
  /** decorative when the rank name is written next to it (the usual case) */
  title?: string;
  /** rank-up moment (D55): the newest mark fades in after the badge lands (rank.css .rk-badge-new) */
  newMark?: boolean;
}

export function RankBadge({ rank, tier, size = 24, filled = false, markColor = 'var(--bg)', title, newMark = false }: RankBadgeProps) {
  const ink = 'currentColor';
  const mark = filled ? markColor : 'currentColor';
  const n = chevrons(rank, tier);
  const marks: string[] = [];
  if (n === 0) marks.push('M19 42 L32 20 L45 42 M25 35 H39');
  else for (let i = 0; i < n; i++) {
    const y = 26 + i * 8 - (n - 1) * 4;
    marks.push(`M21 ${y} L32 ${y + 7} L43 ${y}`);
  }
  return (
    <svg
      className="rk-badge"
      width={size}
      height={size}
      viewBox="0 0 64 64"
      role={title ? 'img' : undefined}
      aria-label={title}
      aria-hidden={title ? undefined : true}
      data-rank={rank}
      data-tier={tier}
      data-chevrons={n}
      style={{ flex: 'none', display: 'block' }}
    >
      <path d={HEX} fill={filled ? ink : 'none'} stroke={ink} strokeWidth={4} strokeLinejoin="round" />
      {marks.map((d, i) => (
        <path
          key={d}
          d={d}
          className={newMark && i === marks.length - 1 ? 'rk-badge-new' : undefined}
          fill="none"
          stroke={mark}
          strokeWidth={n === 0 ? 5 : 4.5}
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      ))}
    </svg>
  );
}

/** "Hunter II" with a small filled badge: the pill used on covers and other users' profiles. */
export function RankPill({ rank, tier }: { rank: RankName; tier: RankTier }) {
  return (
    <span className="rk-pill" data-testid="rank-pill">
      <RankBadge rank={rank} tier={tier} size={20} filled markColor="var(--text)" />
      {rankLabel(rank, tier)}
    </span>
  );
}
