/**
 * Skeleton placeholder (brief 4A.3; Motion board "Loading · skeleton shimmer"): a light band sweeps every 1.4 s.
 * Shapes must match the final layout so nothing jumps when data arrives. Static under reduced motion; paused
 * off-screen. `SkeletonCardRow` is the board's card-thumbnail row (62×94 plus two text bars).
 */
import type { CSSProperties } from 'react';
import { cx } from './internal';
import { usePauseOffscreen } from './usePauseOffscreen';

export interface SkeletonProps {
  width?: CSSProperties['width'];
  height?: CSSProperties['height'];
  radius?: number;
  className?: string;
  style?: CSSProperties;
}

export function Skeleton({ width = '100%', height = 12, radius = 4, className, style }: SkeletonProps) {
  const ref = usePauseOffscreen<HTMLSpanElement>();
  return <span ref={ref} aria-hidden="true" className={cx('ui-skeleton ui-infinite', className)} style={{ width, height, borderRadius: radius, ...style }} />;
}

export function SkeletonCardRow({ label = 'Loading' }: { label?: string }) {
  return (
    <div role="status" aria-label={label} style={{ display: 'flex', gap: 12, alignItems: 'center' }}>
      <Skeleton width={62} height={94} radius={8} />
      <div style={{ flex: 1 }}>
        <Skeleton width="70%" height={12} />
        <Skeleton width="45%" height={10} style={{ marginTop: 12 }} />
      </div>
    </div>
  );
}
