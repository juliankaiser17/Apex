import React from 'react';

interface SegmentedStatBarProps {
  pct: number;
  color: string;
  width: number;
  height?: number;
}

/** Dashed stat meter: 3px filled segments with 2px gaps, filled up to pct. */
export const SegmentedStatBar: React.FC<SegmentedStatBarProps> = React.memo(({ pct, color, width, height = 6 }) => {
  const clamped = Math.max(0, Math.min(100, pct));
  return (
    <span
      style={{
        position: 'relative',
        display: 'block',
        width,
        height,
        background: 'repeating-linear-gradient(90deg, #2C2D33 0 3px, transparent 3px 5px)',
      }}
    >
      <span
        style={{
          position: 'absolute',
          left: 0,
          top: 0,
          bottom: 0,
          width: `${clamped}%`,
          background: `repeating-linear-gradient(90deg, ${color} 0 3px, transparent 3px 5px)`,
        }}
      />
    </span>
  );
});

SegmentedStatBar.displayName = 'SegmentedStatBar';
