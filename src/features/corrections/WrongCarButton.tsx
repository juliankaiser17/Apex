/** "Wrong car?" on a minted card (reveal and garage detail), for the card's owner only. Off unless the flag is on. */
import React, { useState } from 'react';
import type { CarCard } from '../../types/apex';
import { correctionsEnabled } from './flag';
import { CorrectionSheet } from './CorrectionSheet';

export const WrongCarButton: React.FC<{ card: CarCard; className?: string }> = ({ card, className = '' }) => {
  const [open, setOpen] = useState(false);
  if (!correctionsEnabled()) return null;
  return (
    <>
      <button
        type="button"
        onClick={e => { e.stopPropagation(); setOpen(true); }}
        className={`min-h-[44px] px-4 rounded-full border border-[var(--apex-line)] text-sm text-[var(--apex-muted)] ${className}`}
        data-testid="wrong-car"
      >
        Wrong car?
      </button>
      <CorrectionSheet card={card} open={open} onClose={() => setOpen(false)} />
    </>
  );
};
