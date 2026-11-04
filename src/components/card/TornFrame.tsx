import React, { useLayoutEffect, useMemo, useRef, useState } from 'react';
import {
  TORN_CARD_W,
  TORN_CARD_H,
  generateCardPoints,
  insetPoints,
  cssPathFromPoints,
} from '../../utils/tornCardShape';
import { GOLD_FRAME_GRADIENT, COLORS } from '../../utils/designTokens';

// The jagged outline is a single fixed shape (same bite pattern on every card), so compute
// it once at module scope rather than per instance.
const OUTER_POINTS = generateCardPoints();
const OUTER_CLIP = cssPathFromPoints(OUTER_POINTS);

interface TornFrameProps {
  glowColor: string;
  /** Gold-edge inset, in design-space px (300×440 box). Full card: 3, mini: 2. */
  insetPx?: number;
  /** Override the gold edge fill — used for the greyed-out "locked slot" card. */
  edgeBackground?: string;
  pressed?: boolean;
  onClick?: () => void;
  children: React.ReactNode;
  className?: string;
}

/**
 * The card silhouette: a fixed jagged, torn-edge shield-shape clip-path
 * (rounded top corners, straight sides, pointed bottom) — the exact same
 * bite pattern on every card — with a gold edge ring and a rarity-colored
 * glow that follows the silhouette (via filter: drop-shadow, which hugs the
 * clipped alpha shape rather than the rectangular box a box-shadow would
 * use).
 */
export const TornFrame: React.FC<TornFrameProps> = ({ glowColor, insetPx = 3, edgeBackground, pressed, onClick, children, className = '' }) => {
  const wrapperRef = useRef<HTMLDivElement>(null);
  // null (not yet measured) avoids a one-frame flash at the wrong scale —
  // useLayoutEffect measures synchronously before paint, so the card never
  // renders at scale=1 first.
  const [scale, setScale] = useState<number | null>(null);

  useLayoutEffect(() => {
    const el = wrapperRef.current;
    if (!el) return;
    const update = () => setScale(el.clientWidth / TORN_CARD_W);
    update();
    const ro = new ResizeObserver(update);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const innerPoints = useMemo(() => insetPoints(OUTER_POINTS, insetPx), [insetPx]);
  const innerClip = useMemo(() => cssPathFromPoints(innerPoints), [innerPoints]);

  return (
    <div
      ref={wrapperRef}
      onClick={onClick}
      className={`relative w-full select-none ${onClick ? 'cursor-pointer' : ''} ${className}`}
      style={{ aspectRatio: `${TORN_CARD_W} / ${TORN_CARD_H}`, transition: 'filter 0.15s ease' }}
    >
      <div
        style={{
          position: 'absolute',
          top: 0,
          left: 0,
          width: TORN_CARD_W,
          height: TORN_CARD_H,
          transform: `scale(${scale ?? 0}) ${pressed ? 'scale(0.98)' : ''}`,
          transformOrigin: 'top left',
          opacity: scale === null ? 0 : 1,
          transition: 'transform 0.12s ease',
        }}
      >
        {/* Layer 1: gold edge, wrapped in an unclipped filter host.
            drop-shadow and clip-path must NOT sit on the same element — combined,
            the blur gets hard-clipped to the path's own bounds with no bleed. */}
        <div
          style={{
            position: 'absolute',
            inset: 0,
            filter: `drop-shadow(0 0 ${pressed ? 5 : 4}px ${glowColor}) drop-shadow(0 0 ${pressed ? 11 : 9}px ${glowColor}) drop-shadow(0 0 ${pressed ? 18 : 15}px ${glowColor})`,
          }}
        >
          <div
            style={{
              position: 'absolute',
              inset: 0,
              clipPath: OUTER_CLIP,
              background: edgeBackground || GOLD_FRAME_GRADIENT,
            }}
          />
        </div>

        {/* Layer 2: card body, inset inside the gold edge */}
        <div
          style={{
            position: 'absolute',
            inset: 0,
            clipPath: innerClip,
            background: COLORS.cardInner,
            overflow: 'hidden',
          }}
        >
          <div className="relative w-full h-full flex flex-col">{children}</div>
        </div>
      </div>
    </div>
  );
};
