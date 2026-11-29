import React from 'react';

/** The app's page background: one solid colour from the theme (DECISIONS D49: no glow or gradient). */
export const AmbientBackground: React.FC = () => {
  return <div className="fixed inset-0 pointer-events-none z-[-1]" style={{ background: 'var(--apex-bg)' }} />;
};
