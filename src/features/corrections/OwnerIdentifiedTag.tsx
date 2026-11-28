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
      style={{ fontSize: small ? 7 : 9, letterSpacing: '0.08em', color: info.pendingFailed ? '#fca5a5' : '#E9D3A3', borderColor: 'rgba(233,211,163,0.45)', background: 'rgba(17,18,21,0.7)' }}
      data-testid="owner-identified"
    >
      {text}
    </span>
  );
};
