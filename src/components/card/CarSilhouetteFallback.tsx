import React from 'react';

interface CarSilhouetteFallbackProps {
  color: string;
}

/** Thin line-art side-profile car silhouette, used when a card has no photo. */
export const CarSilhouetteFallback: React.FC<CarSilhouetteFallbackProps> = React.memo(({ color }) => (
  <div className="absolute inset-0 flex items-center justify-center">
    <svg viewBox="0 0 200 90" className="w-[78%]" fill="none" style={{ opacity: 0.5 }}>
      <line x1="10" y1="30" x2="190" y2="30" stroke={color} strokeWidth="0.75" strokeDasharray="2 3" opacity="0.6" />
      <line x1="10" y1="66" x2="190" y2="66" stroke={color} strokeWidth="0.75" strokeDasharray="2 3" opacity="0.6" />
      <path
        d="M18 60 C18 50 28 44 40 43 L58 28 C64 23 72 20 82 20 L128 20 C138 20 146 23 152 28 L166 43 C176 44 184 49 184 58 C184 61 182 63 179 63 L170 63 C170 54 163 47 154 47 C145 47 138 54 138 63 L66 63 C66 54 59 47 50 47 C41 47 34 54 34 63 L23 63 C20 63 18 62 18 60 Z"
        stroke={color}
        strokeWidth="1"
      />
      <circle cx="50" cy="63" r="12" stroke={color} strokeWidth="1" />
      <circle cx="154" cy="63" r="12" stroke={color} strokeWidth="1" />
      <line x1="58" y1="28" x2="58" y2="43" stroke={color} strokeWidth="0.75" />
      <line x1="110" y1="20" x2="110" y2="43" stroke={color} strokeWidth="0.75" />
    </svg>
  </div>
));

CarSilhouetteFallback.displayName = 'CarSilhouetteFallback';
