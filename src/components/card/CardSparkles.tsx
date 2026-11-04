import React, { useMemo } from 'react';
import { seededRandom } from '../../utils/tornCardShape';

interface CardSparklesProps {
  seed: string;
  color: string;
  count?: number;
}

const STAR_PATH = 'M12 0c.6 6.5 5.5 11.4 12 12-6.5.6-11.4 5.5-12 12-.6-6.5-5.5-11.4-12-12C6.5 11.4 11.4 6.5 12 0z';

/** Twinkling dots and four-point stars scattered just outside the card edge — reserved for the higher rarity tiers. */
export const CardSparkles: React.FC<CardSparklesProps> = React.memo(({ seed, color, count = 10 }) => {
  const sparkles = useMemo(() => {
    const rand = seededRandom(`${seed}-sparkle`);
    return Array.from({ length: count }).map((_, i) => {
      const angle = rand() * Math.PI * 2;
      const radius = 48 + rand() * 14; // percent, centered on the card so most land just outside it
      return {
        left: 50 + Math.cos(angle) * radius,
        top: 50 + Math.sin(angle) * radius,
        size: 2 + rand() * 3,
        isStar: i % 3 === 0,
        delay: rand() * 3,
      };
    });
  }, [seed, count]);

  return (
    <div className="absolute inset-0 pointer-events-none" style={{ zIndex: 1 }}>
      {sparkles.map((s, i) =>
        s.isStar ? (
          <svg
            key={i}
            className="apex-sparkle absolute"
            width={s.size * 4}
            height={s.size * 4}
            viewBox="0 0 24 24"
            style={{ left: `${s.left}%`, top: `${s.top}%`, animationDelay: `${s.delay}s` }}
          >
            <path d={STAR_PATH} fill={color} />
          </svg>
        ) : (
          <span
            key={i}
            className="apex-sparkle absolute rounded-full"
            style={{
              left: `${s.left}%`,
              top: `${s.top}%`,
              width: s.size,
              height: s.size,
              background: color,
              boxShadow: `0 0 ${s.size * 2}px 1px ${color}`,
              animationDelay: `${s.delay}s`,
            }}
          />
        )
      )}
    </div>
  );
});

CardSparkles.displayName = 'CardSparkles';
