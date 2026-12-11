/**
 * Rarest finds as large photo tiles (D52 Direction A): one big tile and up to two small ones, each with a white
 * caption (D49 rarity dot, tier, make + model). Photos are the user's own scans only (DECISIONS D52 photo rule); a
 * card without a photo shows a plain grey tile. Tapping opens the card.
 * Also: ProfileCover, Direction B's cover (the rarest card's photo across the top) and its empty state.
 */
import { useState, type ReactNode } from 'react';
import type { CarCard } from '../../types/apex';
import { rarityDot, rarityLabel } from '../../ui/rarity';
import { profileCopy as t, rarestCards, tierOf } from './profileData';

const carName = (c: CarCard) => [c.make, c.model].filter(Boolean).join(' ') || t.unavailable;

function Photo({ src }: { src?: string }) {
  const [failed, setFailed] = useState(false);
  if (!src || failed) return <span className="pf-tile-blank" aria-hidden="true" />;
  return <img src={src} alt="" loading="lazy" decoding="async" onError={() => setFailed(true)} />;
}

export function RareTiles({ cards, onOpen }: { cards: CarCard[]; onOpen: (card: CarCard) => void }) {
  return (
    <div className={`pf-tiles pf-tiles-${Math.min(3, cards.length)}`}>
      {cards.slice(0, 3).map((card, i) => {
        const tier = tierOf(card);
        return (
          <button
            key={card.id}
            type="button"
            className={`pf-tile ui-press-card${i === 0 ? ' big' : ''}`}
            data-testid="pf-mini"
            data-tier={tier}
            aria-label={t.openCard(carName(card), rarityLabel(tier))}
            onClick={() => onOpen(card)}
          >
            <Photo src={card.imageUrl} />
            <span className="pf-tile-cap">
              <span>
                <i className="pf-dot" style={{ background: rarityDot(tier) }} aria-hidden="true" />
                {rarityLabel(tier)}
              </span>
              <b>{carName(card)}</b>
            </span>
          </button>
        );
      })}
    </div>
  );
}

/** The cover's card: the rarest card that has a photo, else the rarest card (grey cover with its caption). */
export function coverCard(cards: CarCard[]): CarCard | null {
  if (!cards.length) return null;
  const ordered = rarestCards(cards, cards.length);
  return ordered.find(c => !!c.imageUrl) ?? ordered[0];
}

export function ProfileCover({ card, icons, onScan, emptyText = 'Your first spot goes here' }: { card: CarCard | null; icons: ReactNode; onScan?: () => void; emptyText?: string | null }) {
  const [failed, setFailed] = useState(false);
  const photo = card?.imageUrl && !failed ? card.imageUrl : null;
  return (
    <div className={`pf-cover${photo ? '' : ' empty'}`} data-testid="pf-cover" data-has-photo={photo ? 'true' : 'false'}>
      {photo && <img src={photo} alt={`Rarest find: ${carName(card!)}`} onError={() => setFailed(true)} />}
      <div className="pf-cover-icons">{icons}</div>
      {card ? (
        <span className="pf-cover-src" data-testid="pf-cover-caption">
          <i className="pf-dot" style={{ background: rarityDot(tierOf(card)) }} aria-hidden="true" />
          Rarest find · {card.model || carName(card)}
        </span>
      ) : (
        <div className="pf-cover-empty" data-testid="pf-cover-empty">
          {emptyText && <p>{emptyText}</p>}
          {onScan && (
            <button type="button" className="pf-cover-scan ui-press" onClick={onScan}>
              Scan a car
            </button>
          )}
        </div>
      )}
    </div>
  );
}
