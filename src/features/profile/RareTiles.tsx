/**
 * Rarest finds as large photo tiles (D52 Direction A): one big tile and up to two small ones, each with a white
 * caption (D49 rarity dot, tier, make + model). Photos are the user's own scans only (DECISIONS D52 photo rule); a
 * card without a photo shows a plain grey tile. Tapping opens the card.
 * Also: ProfileCover, Direction B's cover (the rarest card's photo across the top) and its empty state. Looks (D62):
 * the cover can be a car the user chose, and with a banner equipped a tap flips between the banner and the photo.
 */
import { lazy, Suspense, useEffect, useState, type ReactNode } from 'react';
import type { Look } from '../looks/catalog';
import type { CarCard } from '../../types/apex';
import { rarityLabel } from '../../ui/rarity';
import { tierLook } from '../home/tierLook';
import { profileCopy as t, rarestCards, tierOf } from './profileData';

// the banner art is its own chunk: profiles without a banner never load it
const LookBanner = lazy(() => import('../looks/LookArt').then(m => ({ default: m.LookBanner })));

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
                <i className="pf-dot" style={{ background: tierLook(tier).color }} aria-hidden="true" />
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

export interface ProfileCoverProps {
  card: CarCard | null;
  icons: ReactNode;
  onScan?: () => void;
  emptyText?: string | null;
  /** Looks: the banner this profile wears; the cover then starts on it and a tap flips to the photo and back. */
  banner?: Look | null;
  /** Looks: the card is one the user chose, not the rarest find (changes the caption). */
  chosen?: boolean;
}

export function ProfileCover({ card, icons, onScan, emptyText = 'Your first spot goes here', banner = null, chosen = false }: ProfileCoverProps) {
  const [failed, setFailed] = useState(false);
  const [showPhoto, setShowPhoto] = useState(false);
  // a new banner (or a new card) starts on the banner again
  useEffect(() => setShowPhoto(false), [banner?.id, card?.id]);
  useEffect(() => setFailed(false), [card?.imageUrl]);
  const photo = card?.imageUrl && !failed ? card.imageUrl : null;
  const canFlip = !!banner && !!card;
  const onBanner = !!banner && !(canFlip && showPhoto);
  const label = chosen ? '' : 'Rarest find · ';
  return (
    <div
      className={`pf-cover${photo || onBanner ? '' : ' empty'}${banner ? ' has-banner' : ''}`}
      data-testid="pf-cover"
      data-has-photo={photo ? 'true' : 'false'}
      data-side={banner ? (onBanner ? 'banner' : 'photo') : undefined}
    >
      {photo && <img src={photo} alt={chosen ? `Cover: ${carName(card!)}` : `Rarest find: ${carName(card!)}`} onError={() => setFailed(true)} />}
      {banner && (
        <div className={`pf-cover-banner${onBanner ? '' : ' off'}`} data-testid="pf-cover-banner" aria-hidden={!onBanner}>
          <Suspense fallback={null}>
            <LookBanner look={banner} still={!onBanner} />
          </Suspense>
        </div>
      )}
      {canFlip && (
        <button
          type="button"
          className="pf-cover-flip"
          data-testid="pf-cover-flip"
          aria-pressed={!onBanner}
          aria-label={onBanner ? `Show the car photo: ${carName(card!)}` : `Show the banner: ${banner!.name}`}
          onClick={() => setShowPhoto(v => !v)}
        >
          <span className="pf-cover-dots" aria-hidden="true">
            <i className={onBanner ? 'on' : ''} />
            <i className={onBanner ? '' : 'on'} />
          </span>
        </button>
      )}
      <div className="pf-cover-icons">{icons}</div>
      {card && !onBanner ? (
        <span className="pf-cover-src" data-testid="pf-cover-caption">
          <i className="pf-dot" style={{ background: tierLook(tierOf(card)).color }} aria-hidden="true" />
          {label}{card.model || carName(card)}
        </span>
      ) : !card && !onBanner ? (
        <div className="pf-cover-empty" data-testid="pf-cover-empty">
          {emptyText && <p>{emptyText}</p>}
          {onScan && (
            <button type="button" className="pf-cover-scan ui-press" onClick={onScan}>
              Scan a car
            </button>
          )}
        </div>
      ) : null}
    </div>
  );
}
