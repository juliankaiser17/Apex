/** The small tag on a corrected card ("Owner-identified"), or the state of a correction still being sent. */
import React from 'react';
import type { DisplayInfo } from './useDisplayCard';

export const OwnerIdentifiedTag: React.FC<{ info: DisplayInfo; small?: boolean }> = ({ info, small }) => {
  if (info.identitySource !== 'user') return null;
  const text = info.pendingFailed ? 'Correction not saved' : info.pending ? 'Correction pending' : 'Owner-identified';
  return (
    <span
      className="inline-block rounded-full border px-2 py-0.5 font-apex-ui"
      title={info.pendingFailed || undefined}
      // D49: plain tag in the card's own colours
      style={{ fontSize: small ? 8 : 10, fontWeight: 600, letterSpacing: '0.04em', color: info.pendingFailed ? '#b3261e' : 'var(--apex-text)', borderColor: 'var(--apex-line)', background: 'var(--apex-card)' }}
      data-testid="owner-identified"
    >
      {text}
    </span>
  );
};
