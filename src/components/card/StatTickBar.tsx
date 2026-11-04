import React from 'react';

interface StatTickBarProps {
  pct: number;
  color: string;
  tickCount?: number;
}

/** Segmented tick-mark meter (not a solid bar) — many thin vertical ticks, filled up to pct. */
export const StatTickBar: React.FC<StatTickBarProps> = React.memo(({ pct, color, tickCount = 22 }) => {
  const filledCount = Math.round((Math.max(0, Math.min(100, pct)) / 100) * tickCount);
  return (
    <div className="flex items-center gap-[2px] flex-1 min-w-0">
      {Array.from({ length: tickCount }).map((_, i) => (
        <span
          key={i}
          className="shrink-0"
          style={{
            width: 2,
            height: 6,
            backgroundColor: i < filledCount ? color : 'rgba(255,255,255,0.08)',
          }}
        />
      ))}
    </div>
  );
});

StatTickBar.displayName = 'StatTickBar';
