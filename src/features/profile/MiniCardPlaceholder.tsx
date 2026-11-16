/**
 * Sized stand-in (99 × 152 px, the mockup's mini-card box) for the "Rarest cards" row until the card system lands
 * (work queue item 9: tier shapes, wear, front/back). It shows only real card data: tier, photo, make, model, XP.
 * Swap for `MiniCard` when item 9 is done.
 */
import { useState } from 'react';
import type { CSSProperties } from 'react';
import type { CarCard } from '../../types/apex';
import { tokens } from '../../ui';
import { profileCopy as t, tierOf } from './profileData';

export function MiniCardPlaceholder({ card, onOpen }: { card: CarCard; onOpen: (card: CarCard) => void }) {
  const [failed, setFailed] = useState(false);
  const tier = tierOf(card);
  const tierName = tier.charAt(0).toUpperCase() + tier.slice(1);
  const name = [card.make, card.model].filter(Boolean).join(' ') || t.unavailable;
  return (
    <button
      type="button"
      className="pf-mini ui-press-card"
      data-testid="pf-mini"
      data-tier={tier}
      data-placeholder="mini-card"
      aria-label={t.openCard(name, tierName)}
      onClick={() => onOpen(card)}
      style={{ '--tier': tokens.rarity[tier] } as CSSProperties}
    >
      <span className="pf-mini-tier">{tierName}</span>
      <span className="pf-mini-photo">
        {card.imageUrl && !failed && <img src={card.imageUrl} alt="" loading="lazy" decoding="async" onError={() => setFailed(true)} />}
      </span>
      <span className="pf-mini-make">{card.make || t.unavailable}</span>
      <span className="pf-mini-model">{card.model || t.unavailable}</span>
      {card.xpEarned > 0 && <span className="pf-mini-xp">+{card.xpEarned.toLocaleString('en-US')} XP</span>}
    </button>
  );
}
