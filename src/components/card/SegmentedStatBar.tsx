import React from 'react';

interface SegmentedStatBarProps {
  /** 0–100. Segments filled = round(pct/100 * segments). */
  pct: number;
  color: string;
  width: number;
  height?: number;
  /** Number of discrete blocks. */
  segments?: number;
  /** Gap between blocks, in the same design-space units as width/height. */
  gap?: number;
  /** Soft glow on filled segments. The 235pt-reference stat rows want none (crisp, off-white). */
  glow?: boolean;
  /** Reveal delay (ms) for this row's first segment — rows stagger, segments within a row cascade 18ms apart. */
  revealDelayMs?: number;
}

/** A row of discrete square-cornered blocks, filled left-to-right up to pct — not a continuous bar. */
export const SegmentedStatBar: React.FC<SegmentedStatBarProps> = React.memo(({ pct, color, width, height = 6, segments = 12, gap = 2, glow = false, revealDelayMs = 0 }) => {
  const clamped = Math.max(0, Math.min(100, pct));
  const filledCount = Math.round((clamped / 100) * segments);
  const segW = Math.max(0.5, (width - (segments - 1) * gap) / segments);
  return (
    <span style={{ display: 'flex', alignItems: 'center', width, height, gap }}>
      {Array.from({ length: segments }).map((_, i) => {
        const filled = i < filledCount;
        return (
          <span
            key={i}
            className={filled ? 'apex-segment-reveal' : undefined}
            style={{
              width: segW,
              height,
              flexShrink: 0,
              background: filled ? color : 'rgba(242,238,230,0.14)',
              boxShadow: glow && filled ? `0 0 4px ${color}` : undefined,
              animationDelay: filled ? `${revealDelayMs + i * 18}ms` : undefined,
            }}
          />
        );
      })}
    </span>
  );
});

SegmentedStatBar.displayName = 'SegmentedStatBar';
