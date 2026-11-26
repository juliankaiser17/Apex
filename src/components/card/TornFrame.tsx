import React, { useLayoutEffect, useMemo, useRef, useState } from 'react';
import {
  TORN_CARD_W,
  TORN_CARD_H,
  generateCardPoints,
  insetPoints,
  cssPathFromPoints,
} from '../../utils/tornCardShape';
import { SHIELD_EDGE_GRADIENT, SHIELD_CHARRED_BAND, COLORS } from '../../utils/designTokens';

// One fixed shield silhouette shared by every card — compute once at module scope.
const OUTER_POINTS = generateCardPoints();
const OUTER_CLIP = cssPathFromPoints(OUTER_POINTS);

const GOLD_STROKE_PX = 1.5;

/** Extracts an "r,g,b" triplet from a #hex or rgb(a)(...) color string, falling back to gold. */
function toRgbTriplet(color: string): string {
  const rgbaMatch = color.match(/rgba?\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)/i);
  if (rgbaMatch) return `${rgbaMatch[1]},${rgbaMatch[2]},${rgbaMatch[3]}`;
  const hexMatch = color.match(/^#([0-9a-f]{6})$/i);
  if (hexMatch) {
    const n = parseInt(hexMatch[1], 16);
    return `${(n >> 16) & 255},${(n >> 8) & 255},${n & 255}`;
  }
  return '255,184,64';
}

interface TornFrameProps {
  glowColor: string;
  /** Gold-edge inset, in design-space px (300×465 box) — total width of the gold stroke + charred band. Full card: 4, mini: 3. */
  insetPx?: number;
  /** Override the gold edge fill — used for the greyed-out "locked slot" card. */
  edgeBackground?: string;
  /** Glow strength multiplier, 0–1. Side/background carousel cards use a dimmed value (~0.3). */
  intensity?: number;
  pressed?: boolean;
  onClick?: () => void;
  children: React.ReactNode;
  className?: string;
  /** Two glow layers instead of three (small cards in grids, D38). */
  lite?: boolean;
}

/**
 * The card silhouette: a fixed 7-point shield clip-path (chamfered top
 * corners, straight sides, pointed bottom) — the exact same shape on every
 * card — with a thin gold stroke, a dark charred band, and a rarity-colored
 * glow that follows the silhouette (via filter: drop-shadow, which hugs the
 * clipped alpha shape rather than the rectangular box a box-shadow would
 * use).
 */
export const TornFrame: React.FC<TornFrameProps> = ({ glowColor, insetPx = 4, edgeBackground, intensity = 1, pressed, onClick, children, className = '', lite = false }) => {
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

  const strokePx = Math.min(insetPx * 0.4, GOLD_STROKE_PX);
  const midPoints = useMemo(() => insetPoints(OUTER_POINTS, strokePx), [strokePx]);
  const midClip = useMemo(() => cssPathFromPoints(midPoints), [midPoints]);
  const innerPoints = useMemo(() => insetPoints(OUTER_POINTS, insetPx), [insetPx]);
  const innerClip = useMemo(() => cssPathFromPoints(innerPoints), [innerPoints]);

  const glowIntensity = pressed ? intensity * 1.25 : intensity;
  const glowRgb = useMemo(() => toRgbTriplet(glowColor), [glowColor]);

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
            // `lite` (Garage grid, D38): the widest 42 px layer is barely visible at that size and the most expensive
            filter: lite
              ? `drop-shadow(0 0 ${6 * glowIntensity}px rgba(${glowRgb},${0.75 * glowIntensity})) drop-shadow(0 0 ${18 * glowIntensity}px rgba(${glowRgb},${0.5 * glowIntensity}))`
              : `drop-shadow(0 0 ${6 * glowIntensity}px rgba(${glowRgb},${0.75 * glowIntensity})) drop-shadow(0 0 ${18 * glowIntensity}px rgba(${glowRgb},${0.45 * glowIntensity})) drop-shadow(0 0 ${42 * glowIntensity}px rgba(${glowRgb},${0.25 * glowIntensity}))`,
          }}
        >
          {/* Outer: thin gold stroke, full silhouette */}
          <div
            style={{
              position: 'absolute',
              inset: 0,
              clipPath: OUTER_CLIP,
              background: edgeBackground || SHIELD_EDGE_GRADIENT,
            }}
          />
          {/* Middle: dark charred band, inset by the gold stroke width */}
          <div
            style={{
              position: 'absolute',
              inset: 0,
              clipPath: midClip,
              background: edgeBackground ? edgeBackground : SHIELD_CHARRED_BAND,
            }}
          />
        </div>

        {/* Layer 2: card body, inset inside the gold edge + charred band */}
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
