import React, { useMemo, useState } from 'react';
import { RotateCw } from 'lucide-react';
import type { CarCard } from '../../types/apex';
import { THEME } from '../../utils/designTokens';
import { RARITY_CONFIG } from '../../utils/rarity';
import { rarityDot } from '../../ui/rarity'; // D52: one shared D49 rarity dot
import { getOptimizedImageUrl } from '../../utils/imageUrl';
import { getEstimatedMarketValue } from '../../utils/marketValuation';
import { useApexStore } from '../../store/useApexStore';
import { CarSilhouetteFallback } from './CarSilhouetteFallback';
import { useDisplayCard } from '../../features/corrections/useDisplayCard';
import type { EstimatedSpecs } from '../../features/cards/cardSpecs';
import { OwnerIdentifiedTag } from '../../features/corrections/OwnerIdentifiedTag';
import { TORN_CARD_W, TORN_CARD_H } from '../../utils/tornCardShape';

interface RelicCardProps {
  card: CarCard;
  index?: number;
  onClick?: () => void;
  /** Which trading-card face to render. Defaults to the photo-forward front. */
  face?: 'front' | 'back';
  /** 'full' = New Find / flip-detail size (all specs). 'mini' = Garage grid / Home row (3 stats, no spec grid). */
  variant?: 'full' | 'mini';
  /** Kept for callers; the plain card (D49) has no glow to dim. */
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

function formatNumber(n: number | undefined): string {
  return typeof n === 'number' ? n.toLocaleString() : '';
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

interface StatSpec {
  label: string;
  value: number;
  unit: string;
  pct: number;
  decimals?: number;
}

/** Thin plain bar: black (light) / white (dark) fill on a quiet track. */
const Bar: React.FC<{ pct: number }> = ({ pct }) => (
  <span className="block rounded-full overflow-hidden" style={{ height: 4, background: THEME.track }}>
    <span className="block h-full rounded-full" style={{ width: `${Math.max(0, Math.min(100, pct))}%`, background: THEME.primary }} />
  </span>
);

const Label: React.FC<{ children: React.ReactNode; size?: number }> = ({ children, size = 10 }) => (
  <span className="block uppercase" style={{ fontSize: size, fontWeight: 600, letterSpacing: '0.08em', color: THEME.muted }}>{children}</span>
);

/**
 * The collectible card, plain (DECISIONS D49, sample A "Photo on top", docs/ui-migration/redesign/card-samples.html):
 * a white (dark: #111) card with a 1 px border, the photo on top, make in small caps, model in bold, thin black stat
 * bars, and a footer with the rarity dot and the XP. Mythic gets a yellow border. No torn frame, glow or sparkles.
 * Same outline size as before, so the reveal, the flip in the detail view and the garage grid keep their layout.
 */
export const RelicCard: React.FC<RelicCardProps> = React.memo(({ card, index = 0, onClick, face = 'front', variant = 'full', className = '' }) => {
  const isMini = variant === 'mini';
  const [pressed, setPressed] = useState(false);
  const [photoFailed, setPhotoFailed] = useState(false);
  const currentUsername = useApexStore(s => s.user.username);
  // "Wrong car?" (D48): what the card shows after its owner corrected it. Display only — rarity, XP and the value
  // below keep the stored (AI) card.
  const display = useDisplayCard(card);
  const shown = display.card;

  const score = (val: number | undefined, fn: (v: number) => number): number => {
    if (typeof val !== 'number' || val <= 0) return -1;
    return Math.max(0, Math.min(1, fn(val))) * 100;
  };

  const allStats: StatSpec[] = [
    { label: isMini ? 'Speed' : 'Top speed', value: shown.topSpeedKmH ?? -1, unit: 'km/h', pct: score(shown.topSpeedKmH, v => v / 530) },
    { label: 'Power', value: shown.horsepower ?? -1, unit: 'hp', pct: score(shown.horsepower, v => v / 1600) },
    { label: '0–100', value: shown.zeroToHundredSec ?? -1, unit: 's', pct: score(shown.zeroToHundredSec, v => (6.5 - v) / (6.5 - 1.8)), decimals: 1 },
    { label: 'Torque', value: shown.torqueNm ?? -1, unit: 'Nm', pct: score(shown.torqueNm, v => v / 1200) },
    { label: 'Weight', value: shown.kerbWeightKg ?? -1, unit: 'kg', pct: score(shown.kerbWeightKg, v => (2200 - v) / (2200 - 800)) },
  ].filter(s => s.pct >= 0);
  const stats = isMini ? allStats.slice(0, 3) : allStats;

  const hasPhoto = Boolean(card.imageUrl) && !photoFailed;
  const optimizedUrl = hasPhoto ? getOptimizedImageUrl(card.imageUrl, 'card') : '';
  const modelLabel = shown.model && !isMissing(shown.model) ? shown.model : null;
  const bigName = modelLabel || shown.make;
  const xpValue = card.xpEarned ?? 0;
  const serialDigits = card.cardNumber ? card.cardNumber.replace(/\D/g, '').slice(-4) : String(getDeterministicSerial(card.id));
  const serialNo = index > 0 ? String(index + 1).padStart(4, '0') : serialDigits.padStart(4, '0');
  const rarityLabel = RARITY_CONFIG[card.rarity]?.label || card.rarity;

  const bodyStyleText = shown.bodyStyle && !isMissing(shown.bodyStyle) ? shown.bodyStyle : null;
  const yearsText = shown.productionYears || shown.yearEstimate;
  const yearsClean = yearsText && !isMissing(yearsText) ? yearsText : null;
  const engineText = shown.engine && !isMissing(shown.engine) ? shown.engine : null;
  const scarcityText = card.localRarity?.localXpModifier ? `×${card.localRarity.localXpModifier.toFixed(2)}` : null;

  const valuation = useMemo(() => getEstimatedMarketValue({
    make: card.make,
    model: card.model,
    rarity: card.rarity,
    marketValueLowUsd: card.marketValueLowUsd,
    marketValueHighUsd: card.marketValueHighUsd
  }), [card.make, card.model, card.rarity, card.marketValueLowUsd, card.marketValueHighUsd]);

  const frameStyle: React.CSSProperties = {
    aspectRatio: `${TORN_CARD_W} / ${TORN_CARD_H}`,
    background: THEME.card,
    border: `1px solid ${card.rarity === 'mythic' ? THEME.highlight : THEME.line}`,
    borderRadius: isMini ? 12 : 16,
    color: THEME.text,
    transform: pressed ? 'scale(0.985)' : undefined,
    transition: 'transform 120ms ease-out',
  };
  const frameProps = {
    onClick,
    onPointerDown: () => setPressed(true),
    onPointerUp: () => setPressed(false),
    onPointerLeave: () => setPressed(false),
    className: `relative w-full overflow-hidden flex flex-col text-left font-apex-ui ${onClick ? 'cursor-pointer' : ''} ${className}`,
    style: frameStyle,
    'data-rarity': card.rarity,
  };
  const pad = isMini ? 10 : 18;

  const footer = (
    <div className="flex items-center justify-between" style={{ fontSize: isMini ? 11 : 13, fontWeight: 600, color: THEME.muted }}>
      <span className="flex items-center gap-1.5" style={{ color: THEME.text }}>
        <span aria-hidden="true" className="rounded-full" style={{ width: isMini ? 7 : 8, height: isMini ? 7 : 8, background: rarityDot(card.rarity) }} />
        {rarityLabel}
      </span>
      <span className="tabular-nums" style={{ color: THEME.text }}>+{formatNumber(xpValue)} XP</span>
    </div>
  );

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
    const localRarityPct = Math.min(100, (RARITY_CONFIG[card.rarity]?.tierIndex || 1) * 16);
    const row = { borderTop: `1px solid ${THEME.line}`, paddingTop: 10, marginTop: 10 } as const;
    const cell = (label: string, value: React.ReactNode, wide = false) => (
      <div className={wide ? 'min-w-0 col-span-2' : 'min-w-0'}>
        <Label size={9}>{label}</Label>
        <span className="block truncate" style={{ fontSize: 13, fontWeight: 500 }}>{value}</span>
      </div>
    );

    return (
      <div {...frameProps}>
        <div className="flex flex-col h-full" style={{ padding: pad }}>
          <div className="flex items-center justify-between">
            <Label size={9}>Apex</Label>
            <span className="tabular-nums" style={{ fontSize: 10, color: THEME.muted }}>No. {serialNo}</span>
          </div>

          <div style={{ marginTop: 10 }}>
            <Label>{card.make}</Label>
            <h3 className="truncate" style={{ fontSize: 22, fontWeight: 700, lineHeight: 1.15 }}>{bigName}</h3>
            {(bodyStyleText || yearsClean) && (
              <span className="block" style={{ fontSize: 12, color: THEME.muted, marginTop: 2 }}>{[bodyStyleText, yearsClean].filter(Boolean).join(' · ')}</span>
            )}
          </div>

          {(engineText || typeof card.horsepower === 'number' || typeof card.torqueNm === 'number') && (
            <div className="grid grid-cols-2 gap-x-4 gap-y-2" style={row}>
              {engineText && cell('Engine', engineText)}
              {typeof card.horsepower === 'number' && card.horsepower > 0 && cell('Power', `${formatNumber(card.horsepower)} hp`)}
              {typeof card.torqueNm === 'number' && card.torqueNm > 0 && cell('Torque', `${formatNumber(card.torqueNm)} Nm`)}
              {display.identitySource === 'ai' && display.specsEstimated && cell('Estimated specs', <span data-testid="card-specs-estimated">{(card as EstimatedSpecs).specsVersion || 'Typical version'}</span>, true)}
            </div>
          )}

          <div className="grid grid-cols-2 gap-x-4 gap-y-2" style={row}>
            {cell('Spotted by', `@${currentUsername || 'you'}`)}
            {cell('Where', whereLabel)}
            {cell('When', formatRelativeTime(card.createdAt))}
            {cell('AI match', <span data-testid="card-ai-match">{aiMatchLabel}</span>, aiMatchLabel === relicCopy.carnetOutside)}
          </div>

          <div className="flex items-center gap-3" style={row}>
            <div className="flex-1">
              <Label size={9}>Local rarity</Label>
              <div style={{ marginTop: 5 }}><Bar pct={localRarityPct} /></div>
            </div>
            <span className="shrink-0" style={{ fontSize: 12, color: THEME.muted }}>{scarcityText || 'Established'}</span>
          </div>

          <div className="flex items-center justify-between" style={row}>
            {/* legal sprint A8: a value range is an estimate, not a valuation (the card detail says "Est. Market Value Range") */}
            <Label size={9}>Est. market value</Label>
            <span className="tabular-nums" style={{ fontSize: 13, fontWeight: 600 }}>{valuation.formattedRange || 'Unavailable'}</span>
          </div>

          <div className="mt-auto pt-3 text-center">
            <span style={{ fontSize: 10, fontWeight: 600, letterSpacing: '0.06em', color: THEME.muted }}>Tap to flip back</span>
          </div>
        </div>
      </div>
    );
  }

  // ── FRONT FACE ──
  return (
    <div {...frameProps}>
      {/* Photo on top */}
      <div className="relative w-full shrink-0 overflow-hidden" style={{ height: isMini ? '46%' : '44%', background: THEME.photo }}>
        {hasPhoto ? (
          <img
            src={optimizedUrl}
            alt={bigName}
            loading="lazy"
            decoding="async"
            onError={() => setPhotoFailed(true)}
            className="absolute inset-0 w-full h-full object-cover"
          />
        ) : (
          <CarSilhouetteFallback color="#8a8a86" />
        )}
      </div>

      <div className="flex flex-col flex-1 min-h-0" style={{ padding: isMini ? '9px 10px 10px' : '14px 18px 16px' }}>
        <div className="flex flex-col min-w-0">
          <span className="block uppercase truncate" style={{ fontSize: isMini ? 10 : 12, fontWeight: 600, letterSpacing: '0.08em', color: THEME.muted }}>
            {shown.make}
          </span>
          {display.identitySource === 'user' && (
            <span className="block" style={{ marginTop: 3 }}><OwnerIdentifiedTag info={display} small={isMini} /></span>
          )}
          <h2 className="truncate" style={{ fontSize: isMini ? 16 : 26, fontWeight: 700, lineHeight: 1.15, marginTop: 1 }}>
            {bigName}
          </h2>
          {!isMini && (bodyStyleText || yearsClean) && (
            <span className="block truncate" style={{ fontSize: 12, color: THEME.muted, marginTop: 2 }}>
              {[bodyStyleText, yearsClean].filter(Boolean).join(' · ')}
            </span>
          )}
        </div>

        {/* Corrected card (D48): registry specs are labelled "Est."; no registry specs → "Specs unavailable", no bars. */}
        {display.specsUnavailable && (
          <p style={{ fontSize: isMini ? 10 : 12, color: THEME.muted, marginTop: 8 }} data-testid="specs-unavailable">
            Specs unavailable
          </p>
        )}
        {display.specsEstimated && stats.length > 0 && (
          <span className="uppercase" style={{ fontSize: isMini ? 8 : 9, fontWeight: 600, color: THEME.muted, letterSpacing: '0.08em', marginTop: 6 }} data-testid="specs-estimated">
            Est.
          </span>
        )}

        {stats.length > 0 && (
          <div className="flex flex-col" style={{ marginTop: isMini ? 6 : 10, gap: isMini ? 4 : 8 }}>
            {stats.map(s => (
              <div
                key={s.label}
                className="grid items-center"
                style={{ gridTemplateColumns: isMini ? '36px 1fr' : '76px 1fr 74px', gap: isMini ? 6 : 10, fontSize: isMini ? 10 : 12, color: THEME.muted }}
              >
                <span className="truncate">{s.label}</span>
                <Bar pct={s.pct} />
                {!isMini && (
                  <span className="text-right tabular-nums" style={{ color: THEME.text, fontWeight: 600 }}>
                    {`${s.value.toLocaleString(undefined, { minimumFractionDigits: s.decimals || 0, maximumFractionDigits: s.decimals || 0 })} ${s.unit}`}
                  </span>
                )}
              </div>
            ))}
          </div>
        )}

        <div className="mt-auto" style={{ paddingTop: isMini ? 8 : 12 }}>
          {footer}
          {!isMini && (
            <div className="flex items-center justify-between" style={{ marginTop: 8, fontSize: 10, color: THEME.muted }}>
              <span className="tabular-nums">No. {serialNo}</span>
              <span className="flex items-center gap-1"><RotateCw className="w-2.5 h-2.5" /> Tap to flip</span>
            </div>
          )}
        </div>
      </div>
    </div>
  );
});

RelicCard.displayName = 'RelicCard';
