import React, { useMemo } from 'react';
import { seededRandom } from '../../utils/tornCardShape';

interface HeroCardAuraProps {
  /** "r,g,b" triplet (e.g. rarity.auraRgb) driving the halo, rim light and embers. */
  rgb: string;
  seed: string;
  children: React.ReactNode;
}

/**
 * Wraps the active (centered) hero card only: an ambient halo behind it,
 * a rim-light highlight along the top edge, a handful of drifting ember
 * particles, and a slow breathing pulse on the halo. Side/background
 * carousel cards skip this entirely — they only get TornFrame's own
 * (dimmed) edge glow.
 */
export const HeroCardAura: React.FC<HeroCardAuraProps> = React.memo(({ rgb, seed, children }) => {
  const embers = useMemo(() => {
    const rand = seededRandom(`${seed}-ember`);
    return Array.from({ length: 5 }).map((_, i) => ({
      left: 6 + rand() * 88,
      top: 8 + rand() * 86,
      size: 2 + rand() * 1.5,
      duration: 6 + rand() * 4,
      delay: rand() * 6,
      opacity: 0.3 + rand() * 0.7,
      key: i,
    }));
  }, [seed]);

  return (
    <div className="relative w-full h-full">
      {/* Ambient halo — elliptical radial bloom behind the card, breathing slowly */}
      <div
        className="absolute pointer-events-none"
        style={{
          left: '50%',
          top: '46%',
          width: '170%',
          height: '130%',
          transform: 'translate(-50%, -50%)',
          background: `radial-gradient(ellipse at center, rgba(${rgb},0.38) 0%, rgba(${rgb},0.14) 45%, transparent 72%)`,
          filter: 'blur(40px)',
          animation: 'apex-pulse-glow 3s ease-in-out infinite',
          zIndex: 0,
        }}
      />

      {/* Card content (TornFrame-wrapped RelicCard) */}
      <div className="relative" style={{ zIndex: 1 }}>
        {children}
      </div>

      {/* Rim light — soft highlight along the top edge */}
      <div
        className="absolute pointer-events-none"
        style={{
          left: '18%',
          right: '18%',
          top: '1%',
          height: 2,
          background: 'linear-gradient(90deg, transparent 0%, rgba(255,227,160,0.6) 50%, transparent 100%)',
          filter: 'blur(1px)',
          zIndex: 2,
        }}
      />

      {/* Ember particles drifting around the card edges */}
      <div className="absolute inset-0 pointer-events-none" style={{ zIndex: 2 }}>
        {embers.map((e) => (
          <span
            key={e.key}
            className="apex-drift-particle absolute rounded-full"
            style={{
              left: `${e.left}%`,
              top: `${e.top}%`,
              width: e.size,
              height: e.size,
              background: `rgb(${rgb})`,
              boxShadow: `0 0 6px 1px rgba(${rgb},0.9)`,
              animationDuration: `${e.duration}s`,
              animationDelay: `${e.delay}s`,
              ['--drift-opacity' as string]: e.opacity,
            }}
          />
        ))}
      </div>
    </div>
  );
});

HeroCardAura.displayName = 'HeroCardAura';
