import React, { useMemo } from 'react';
import { seededRandom } from '../../utils/tornCardShape';

/**
 * Soft warm-gold radial glow behind the hero card area, plus a handful of
 * slow-drifting gold particles. Purely decorative — absolutely positioned,
 * non-interactive, sits behind the header/level/carousel content.
 */
export const AmbientGlow: React.FC = React.memo(() => {
  const particles = useMemo(() => {
    const rand = seededRandom('apex-home-ambient-v1');
    return Array.from({ length: 14 }).map((_, i) => ({
      left: 8 + rand() * 84,
      top: 10 + rand() * 70,
      size: 1.5 + rand() * 2.5,
      duration: 7 + rand() * 6,
      delay: rand() * 8,
      opacity: 0.35 + rand() * 0.45,
      key: i,
    }));
  }, []);

  return (
    <div className="absolute inset-x-0 top-0 h-[640px] pointer-events-none overflow-hidden" aria-hidden="true" style={{ zIndex: 0 }}>
      <div
        className="absolute left-1/2"
        style={{
          top: 180,
          width: 520,
          height: 520,
          marginLeft: -260,
          background: 'radial-gradient(circle, rgba(245,190,60,0.18) 0%, rgba(245,190,60,0.08) 38%, transparent 70%)',
          filter: 'blur(4px)',
        }}
      />
      {particles.map((p) => (
        <span
          key={p.key}
          className="apex-drift-particle absolute rounded-full"
          style={{
            left: `${p.left}%`,
            top: `${p.top}%`,
            width: p.size,
            height: p.size,
            background: '#F5C542',
            boxShadow: `0 0 ${p.size * 3}px 1px rgba(245,197,66,0.8)`,
            animationDuration: `${p.duration}s`,
            animationDelay: `${p.delay}s`,
            ['--drift-opacity' as string]: p.opacity,
          }}
        />
      ))}
    </div>
  );
});

AmbientGlow.displayName = 'AmbientGlow';
