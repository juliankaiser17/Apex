import React, { useMemo, useState } from 'react';
import type { CarCard } from '../../types/apex';
import { RARITY_CONFIG } from '../../utils/rarity';
import { getOptimizedImageUrl } from '../../utils/imageUrl';
import { getEstimatedMarketValue } from '../../utils/marketValuation';
import { useApexStore } from '../../store/useApexStore';
import { CarSilhouetteFallback } from './CarSilhouetteFallback';
import { useDisplayCard } from '../../features/corrections/useDisplayCard';
import type { EstimatedSpecs } from '../../features/cards/cardSpecs';
import { OwnerIdentifiedTag } from '../../features/corrections/OwnerIdentifiedTag';
import { tierVars } from '../../features/home/tierLook';
import '../../ui/styles';

interface RelicCardProps {
  card: CarCard;
  index?: number;
  onClick?: () => void;
  /** Which trading-card face to render. Defaults to the photo-forward front. */
  face?: 'front' | 'back';
  /** 'full' = New Find / flip-detail size. 'mini' = Garage grid. */
  variant?: 'full' | 'mini';
  /** Kept for callers; the card has no glow to dim. */
  intensity?: number;
  className?: string;
}

/** Window 10 (D59): the card back of a CarNET card for a car outside the catalogue. */
export const relicCopy = { carnetOutside: 'CarNET · Not a catalogue card' } as const;

const PLACEHOLDER_VALUES = new Set(['unspecified', 'unknown', 'verified specs unavailable', 'n/a', '']);

/** True for a missing/placeholder value — these must never render on the card. */
function isMissing(v: string | null | undefined): boolean {
  if (!v) return true;
  return PLACEHOLDER_VALUES.has(v.trim().toLowerCase());
}

function getDeterministicSerial(id: string | undefined): number {
  if (!id) return 1;
  let hash = 0;
  for (let i = 0; i < id.length; i++) {
    hash = ((hash << 5) - hash) + id.charCodeAt(i);
    hash |= 0;
  }
  return (Math.abs(hash) % 9000) + 1;
}

function serialNo(card: CarCard, index = 0): string {
  const digits = card.cardNumber ? card.cardNumber.replace(/\D/g, '').slice(-4) : String(getDeterministicSerial(card.id));
  return index > 0 ? String(index + 1).padStart(4, '0') : digits.padStart(4, '0');
}

function formatRelativeTime(iso: string | undefined): string {
  if (!iso) return 'recently';
  const diffMs = Date.now() - new Date(iso).getTime();
  if (!Number.isFinite(diffMs) || diffMs < 0) return 'recently';
  const mins = Math.floor(diffMs / 60000);
  if (mins < 1) return 'just now';
  if (mins < 60) return `${mins}m ago`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return `${hrs}h ago`;
  const days = Math.floor(hrs / 24);
  return `${days}d ago`;
}

const positive = (n: number | null | undefined): n is number => typeof n === 'number' && n > 0;

/** Body and years, or null: "Coupe · 1974–1990". */
function bodyAndYears(shown: CarCard): string | null {
  const years = shown.productionYears || shown.yearEstimate;
  return [shown.bodyStyle, years].filter(v => !isMissing(v)).join(' · ') || null;
}

/**
 * The collectible card (D68, the owner's approved street design): a metal frame in the rarity's own shape, the photo,
 * make, model and tier. The numbers stand under it (CardSpecs), not on it. The look is `.sk-card` in ui/street.css,
 * the shapes are in features/home/tierLook.ts. The back has the same shape, so a flip keeps the outline.
 */
export const RelicCard: React.FC<RelicCardProps> = React.memo(({ card, index = 0, onClick, face = 'front', variant = 'full', className = '' }) => {
  const isMini = variant === 'mini';
  const [photoFailed, setPhotoFailed] = useState(false);
  const currentUsername = useApexStore(s => s.user.username);
  // "Wrong car?" (D48): what the card shows after its owner corrected it. Display only — rarity, XP and the value
  // below keep the stored (AI) card.
  const display = useDisplayCard(card);
  const shown = display.card;

  const hasPhoto = Boolean(card.imageUrl) && !photoFailed;
  const modelLabel = shown.model && !isMissing(shown.model) ? shown.model : null;
  const bigName = modelLabel || shown.make;
  const rarityLabel = RARITY_CONFIG[card.rarity]?.label || card.rarity;

  const valuation = useMemo(() => getEstimatedMarketValue({
    make: card.make,
    model: card.model,
    rarity: card.rarity,
    marketValueLowUsd: card.marketValueLowUsd,
    marketValueHighUsd: card.marketValueHighUsd
  }), [card.make, card.model, card.rarity, card.marketValueLowUsd, card.marketValueHighUsd]);

  const frameProps = {
    onClick,
    className: `sk-card flex flex-col font-apex-ui ${onClick ? 'cursor-pointer ui-press' : ''} ${className}`,
    style: tierVars(card.rarity),
    'data-rarity': card.rarity,
    'data-variant': variant,
  };

  if (face === 'back') {
    const whereLabel = card.localRarity?.coarseAreaName || card.city || 'Local area, approx.';
    // Window 4: a car outside the catalogue is the AI's guess, never "Certain"
    // (the status type in the protected types file predates this outcome; the scanner stores it at runtime).
    // Window 10 (D59): CarNET named it, but it is still not a catalogue card.
    const aiMatchLabel = (card.identificationStatus as string | undefined) === 'not_in_catalogue'
      ? ((card as { recognitionSource?: string | null }).recognitionSource === 'carnet' ? relicCopy.carnetOutside : 'AI guess')
      : (card.aiConfidence ?? 1) >= 0.85 || card.identificationStatus === 'identified'
      ? 'Certain'
      : card.identificationStatus === 'probable' ? 'Probable' : 'Uncertain';
    const scarcityText = card.localRarity?.localXpModifier ? `×${card.localRarity.localXpModifier.toFixed(2)}` : 'Established';
    const row = (label: string, value: React.ReactNode) => (
      <div>
        <dt>{label}</dt>
        <dd>{value}</dd>
      </div>
    );
    const line = bodyAndYears(shown);
    return (
      <div {...frameProps}>
        <span className="sk-frame" aria-hidden="true" />
        <span className="sk-in" aria-hidden="true" />
        <div className="sk-back">
          <span>No. {serialNo(card, index)}</span>
          <h3 className="sk-back-name">{bigName}</h3>
          <span className="sk-back-line">{[modelLabel ? card.make : null, line].filter(Boolean).join(' · ')}</span>
          <dl className="sk-rows">
            {!isMissing(shown.engine) && row('Engine', shown.engine)}
            {display.identitySource === 'ai' && display.specsEstimated && row('Estimated specs', <span data-testid="card-specs-estimated">{(card as EstimatedSpecs).specsVersion || 'Typical version'}</span>)}
            {row('Spotted by', `@${currentUsername || 'you'}`)}
            {row('Where', whereLabel)}
            {row('When', formatRelativeTime(card.createdAt))}
            {row('AI match', <span data-testid="card-ai-match">{aiMatchLabel}</span>)}
            {row('Local rarity', scarcityText)}
            {/* legal sprint A8: a value range is an estimate, not a valuation (the card detail says "Est. Market Value Range") */}
            {row('Est. market value', valuation.formattedRange || 'Unavailable')}
          </dl>
        </div>
      </div>
    );
  }

  return (
    <div {...frameProps}>
      <span className="sk-shadow" aria-hidden="true" />
      <span className="sk-frame" aria-hidden="true" />
      <div className="sk-in">
        <div className="sk-photo">
          {hasPhoto ? (
            <img
              src={getOptimizedImageUrl(card.imageUrl, 'card')}
              alt={bigName}
              loading="lazy"
              decoding="async"
              onError={() => setPhotoFailed(true)}
            />
          ) : (
            <CarSilhouetteFallback color="#8a8a86" />
          )}
        </div>
      </div>
      <div className="sk-name flex-col">
        {modelLabel && <span className="sk-make">{shown.make}</span>}
        <h2 className="sk-model" data-long={bigName.length > (isMini ? 9 : 11) || undefined}>{bigName}</h2>
        <span className="sk-tier">{rarityLabel}</span>
        {/* Corrected card (D48): no registry specs → "Specs unavailable" */}
        {display.specsUnavailable && <span className="sk-note" data-testid="specs-unavailable">Specs unavailable</span>}
        {display.identitySource === 'user' && <span className="sk-tag"><OwnerIdentifiedTag info={display} small={isMini} /></span>}
      </div>
    </div>
  );
});

RelicCard.displayName = 'RelicCard';

/** The numbers under a full card: only what is known, "Est." when they are estimates, then body, years, XP and number. */
export const CardSpecs: React.FC<{ card: CarCard }> = ({ card }) => {
  const { card: shown, specsEstimated } = useDisplayCard(card);
  const stats = [
    positive(shown.horsepower) && [shown.horsepower.toLocaleString(), 'hp'],
    positive(shown.topSpeedKmH) && [shown.topSpeedKmH.toLocaleString(), 'km/h'],
    positive(shown.zeroToHundredSec) && [shown.zeroToHundredSec.toFixed(1), 's to 100'],
    positive(shown.torqueNm) && [shown.torqueNm.toLocaleString(), 'Nm'],
    positive(shown.kerbWeightKg) && [shown.kerbWeightKg.toLocaleString(), 'kg'],
  ].filter((s): s is string[] => Boolean(s));
  return (
    <div data-testid="card-numbers">
      {stats.length > 0 && (
        <div className="sk-specs">
          {stats.map(([value, unit]) => (
            <span key={unit}>
              <b>{value}</b>
              {unit}
            </span>
          ))}
        </div>
      )}
      <p className="sk-specs-more">
        {specsEstimated && stats.length > 0 && <span data-testid="specs-estimated">Est. </span>}
        {[bodyAndYears(shown), `+${(card.xpEarned ?? 0).toLocaleString()} XP`, `No. ${serialNo(card)}`].filter(Boolean).join(' · ')}
      </p>
    </div>
  );
};
