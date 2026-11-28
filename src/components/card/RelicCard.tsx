import React, { useMemo, useState } from 'react';
import { RotateCw } from 'lucide-react';
import type { CarCard } from '../../types/apex';
import { getRarityToken, COLORS } from '../../utils/designTokens';
import { RARITY_CONFIG } from '../../utils/rarity';
import { getOptimizedImageUrl } from '../../utils/imageUrl';
import { getEstimatedMarketValue } from '../../utils/marketValuation';
import { useApexStore } from '../../store/useApexStore';
import { TornFrame } from './TornFrame';
import { SegmentedStatBar } from './SegmentedStatBar';
import { CarSilhouetteFallback } from './CarSilhouetteFallback';
import { useDisplayCard } from '../../features/corrections/useDisplayCard';
import { OwnerIdentifiedTag } from '../../features/corrections/OwnerIdentifiedTag';
import { CardSparkles } from './CardSparkles';
import { getCardSkin } from '../../utils/cardSkins';

interface RelicCardProps {
  card: CarCard;
  index?: number;
  onClick?: () => void;
  /** Which trading-card face to render. Defaults to the photo-forward front. */
  face?: 'front' | 'back';
  /** 'full' = New Find / flip-detail size (all specs). 'mini' = Garage grid / Home row (3 stats, no spec grid). */
  variant?: 'full' | 'mini';
  /** Glow strength multiplier, 0–1. Dimmed for carousel side cards; full-strength everywhere else. */
  intensity?: number;
  className?: string;
}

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

export const RelicCard: React.FC<RelicCardProps> = React.memo(({ card, index = 0, onClick, face = 'front', variant = 'full', intensity = 1, className = '' }) => {
  const rarity = getRarityToken(card.rarity);
  const skin = getCardSkin(card.skinId);
  const isMini = variant === 'mini';
  const [pressed, setPressed] = useState(false);
  const [photoFailed, setPhotoFailed] = useState(false);
  const currentUsername = useApexStore(s => s.user.username);
  // "Wrong car?" (D48): what the card shows after its owner corrected it. Display only — rarity, XP and the value
  // below keep the stored (AI) card.
  const display = useDisplayCard(card);
  const shown = display.card;

  // Fill fraction (0–1) per stat — matches the reference card's worked examples exactly
  // (531 km/h → 20/20, 1,600 hp → 20/20, 2.5s → 17/20, 1,106 Nm → 18/20, 1,420 kg → 11/20).
  const score = (val: number | undefined, fn: (v: number) => number): number => {
    if (typeof val !== 'number' || val <= 0) return -1;
    return Math.max(0, Math.min(1, fn(val))) * 100;
  };

  const allStats: StatSpec[] = [
    { label: isMini ? 'SPEED' : 'TOP SPEED', value: shown.topSpeedKmH ?? -1, unit: 'km/h', pct: score(shown.topSpeedKmH, v => v / 530) },
    { label: 'POWER', value: shown.horsepower ?? -1, unit: 'hp', pct: score(shown.horsepower, v => v / 1600) },
    { label: '0–100', value: shown.zeroToHundredSec ?? -1, unit: 's', pct: score(shown.zeroToHundredSec, v => (6.5 - v) / (6.5 - 1.8)), decimals: 1 },
    { label: 'TORQUE', value: shown.torqueNm ?? -1, unit: 'Nm', pct: score(shown.torqueNm, v => v / 1200) },
    { label: 'WEIGHT', value: shown.kerbWeightKg ?? -1, unit: 'kg', pct: score(shown.kerbWeightKg, v => (2200 - v) / (2200 - 800)) },
  ].filter(s => s.pct >= 0);
  // Mini cards show only the first 3 stats (matches the design's compact row count).
  const stats = isMini ? allStats.slice(0, 3) : allStats;

  const hasPhoto = Boolean(card.imageUrl) && !photoFailed;
  const optimizedUrl = hasPhoto ? getOptimizedImageUrl(card.imageUrl, 'card') : '';
  const modelLabel = shown.model && !isMissing(shown.model) ? shown.model : null;
  const bigName = modelLabel || shown.make;
  const xpValue = card.xpEarned ?? 0;
  const serialDigits = card.cardNumber ? card.cardNumber.replace(/\D/g, '').slice(-4) : String(getDeterministicSerial(card.id));
  const serialNo = index > 0 ? String(index + 1).padStart(4, '0') : serialDigits.padStart(4, '0');

  const bodyStyleText = shown.bodyStyle && !isMissing(shown.bodyStyle) ? shown.bodyStyle : null;
  const yearsText = shown.productionYears || shown.yearEstimate;
  const yearsClean = yearsText && !isMissing(yearsText) ? yearsText : null;
  const countryText = shown.originCountry && !isMissing(shown.originCountry) ? shown.originCountry.toUpperCase() : null;
  const engineText = shown.engine && !isMissing(shown.engine) ? shown.engine : null;
  const scarcityText = card.localRarity?.localXpModifier ? `×${card.localRarity.localXpModifier.toFixed(2)}` : null;

  const valuation = useMemo(() => getEstimatedMarketValue({
    make: card.make,
    model: card.model,
    rarity: card.rarity,
    marketValueLowUsd: card.marketValueLowUsd,
    marketValueHighUsd: card.marketValueHighUsd
  }), [card.make, card.model, card.rarity, card.marketValueLowUsd, card.marketValueHighUsd]);

  const pressHandlers = {
    onPointerDown: () => setPressed(true),
    onPointerUp: () => setPressed(false),
    onPointerLeave: () => setPressed(false),
  };

  const seed = card.id || `${card.make}-${card.model}`;
  const isShiny = card.rarity === 'legendary' || card.rarity === 'mythic';

  if (face === 'back') {
    const whereLabel = card.localRarity?.coarseAreaName || card.city || 'Local area, approx.';
    // Window 4: a car outside the catalogue is the AI's guess, never "Certain"
    // (the status type in the protected types file predates this outcome; the scanner stores it at runtime)
    const aiMatchLabel = (card.identificationStatus as string | undefined) === 'not_in_catalogue'
      ? 'AI guess'
      : (card.aiConfidence ?? 1) >= 0.85 || card.identificationStatus === 'identified'
      ? 'Certain'
      : card.identificationStatus === 'probable' ? 'Probable' : 'Uncertain';
    const localRarityPct = Math.min(100, (RARITY_CONFIG[card.rarity]?.tierIndex || 1) * 16);

    return (
      <TornFrame glowColor={skin?.glowColor || rarity.glow} edgeBackground={skin?.edgeGradient} insetPx={3} intensity={intensity} pressed={pressed} onClick={onClick} className={className}>
        <div {...pressHandlers} className="flex flex-col h-full px-5 pt-4 text-[11px] font-apex-ui" style={{ color: COLORS.text, paddingBottom: 86 }}>
          <div className="flex items-center justify-between pb-2" style={{ borderBottom: `1px solid ${COLORS.border}` }}>
            <span className="font-apex-heading text-[9px]" style={{ color: COLORS.textMuted, letterSpacing: '0.2em' }}>Apex</span>
            <span className="font-apex-mono text-[9px]" style={{ color: COLORS.textMuted, letterSpacing: '0.1em' }}>No. {serialNo}</span>
          </div>

          <div className="pt-2">
            <span className="font-apex-heading text-[9px] block" style={{ color: COLORS.textMuted, letterSpacing: '0.2em' }}>{card.make}</span>
            <h3 className="font-apex-serif text-[20px] leading-tight truncate" style={{ color: rarity.textColor }}>{bigName}</h3>
            {(bodyStyleText || yearsClean) && (
              <span className="text-[9px] block mt-0.5" style={{ color: COLORS.textMuted, letterSpacing: '0.1em' }}>
                {[bodyStyleText, yearsClean].filter(Boolean).join(' · ')}
              </span>
            )}
          </div>

          {(engineText || typeof card.horsepower === 'number' || typeof card.torqueNm === 'number') && (
            <div className="grid grid-cols-2 gap-x-4 gap-y-1 pt-2 mt-2" style={{ borderTop: `1px solid ${COLORS.border}` }}>
              {engineText && (
                <div>
                  <span className="font-apex-heading text-[8px] block" style={{ color: COLORS.textMuted, letterSpacing: '0.15em' }}>Engine</span>
                  <span className="truncate block text-[11px]">{engineText}</span>
                </div>
              )}
              {typeof card.horsepower === 'number' && card.horsepower > 0 && (
                <div>
                  <span className="font-apex-heading text-[8px] block" style={{ color: COLORS.textMuted, letterSpacing: '0.15em' }}>Power</span>
                  <span className="font-apex-mono block text-[11px]">{formatNumber(card.horsepower)} hp</span>
                </div>
              )}
              {typeof card.torqueNm === 'number' && card.torqueNm > 0 && (
                <div>
                  <span className="font-apex-heading text-[8px] block" style={{ color: COLORS.textMuted, letterSpacing: '0.15em' }}>Torque</span>
                  <span className="font-apex-mono block text-[11px]">{formatNumber(card.torqueNm)} Nm</span>
                </div>
              )}
            </div>
          )}

          <div className="pt-2 mt-2" style={{ borderTop: `1px solid ${COLORS.border}` }}>
            <span className="font-apex-heading text-[9px] block mb-1" style={{ color: rarity.textColor, letterSpacing: '0.2em' }}>Sighting</span>
            <div className="grid grid-cols-2 gap-x-4 gap-y-1">
              <div>
                <span className="font-apex-heading text-[8px] block" style={{ color: COLORS.textMuted, letterSpacing: '0.15em' }}>Spotted by</span>
                <span className="block text-[11px]">@{currentUsername || 'you'}</span>
              </div>
              <div>
                <span className="font-apex-heading text-[8px] block" style={{ color: COLORS.textMuted, letterSpacing: '0.15em' }}>Where</span>
                <span className="truncate block text-[11px]">{whereLabel}</span>
              </div>
              <div>
                <span className="font-apex-heading text-[8px] block" style={{ color: COLORS.textMuted, letterSpacing: '0.15em' }}>When</span>
                <span className="block text-[11px]">{formatRelativeTime(card.createdAt)}</span>
              </div>
              <div>
                <span className="font-apex-heading text-[8px] block" style={{ color: COLORS.textMuted, letterSpacing: '0.15em' }}>AI Match</span>
                <span className="block text-[11px]">{aiMatchLabel}</span>
              </div>
            </div>
          </div>

          <div className="pt-2 mt-2 flex items-center justify-between" style={{ borderTop: `1px solid ${COLORS.border}` }}>
            <div className="flex-1">
              <span className="font-apex-heading text-[8px] block mb-1" style={{ color: COLORS.textMuted, letterSpacing: '0.15em' }}>Local Rarity</span>
              <SegmentedStatBar pct={localRarityPct} color={rarity.color} width={120} height={6} />
            </div>
            <span className="text-[10px] ml-3 shrink-0" style={{ color: COLORS.textMuted }}>
              {scarcityText || 'Established'}
            </span>
          </div>

          <div className="pt-2 flex items-center justify-between">
            {/* legal sprint A8: a value range is an estimate, not a valuation (the card detail says "Est. Market Value Range") */}
            <span className="font-apex-heading text-[8px]" style={{ color: COLORS.textMuted, letterSpacing: '0.15em' }}>Est. Market Value</span>
            <span className="font-apex-mono text-[11px]">{valuation.formattedRange || 'Unavailable'}</span>
          </div>

          <div className="mt-auto pt-2 text-center">
            <span className="font-apex-heading text-[7px] uppercase" style={{ color: COLORS.textMuted, letterSpacing: '0.2em' }}>
              Tap to flip back
            </span>
          </div>
        </div>
      </TornFrame>
    );
  }

  // ── FRONT FACE ──
  return (
    <div className="relative">
      {isShiny && <CardSparkles seed={seed} color={rarity.color} count={isMini ? 6 : 10} />}
      <TornFrame glowColor={skin?.glowColor || rarity.glow} edgeBackground={skin?.edgeGradient} insetPx={isMini ? 2 : 3} intensity={intensity} pressed={pressed} onClick={onClick} className={className} lite={isMini}>
        <div {...pressHandlers} className="flex flex-col h-full font-apex-ui" style={{ color: COLORS.text }}>
          {/* Photo area */}
          <div className="relative w-full shrink-0" style={{ height: isMini ? '52%' : '32%' }}>
            {hasPhoto ? (
              <>
                <img
                  src={optimizedUrl}
                  alt={bigName}
                  loading="lazy"
                  decoding="async"
                  onError={() => setPhotoFailed(true)}
                  className="absolute inset-0 w-full h-full object-cover"
                />
                <div
                  className="absolute inset-0"
                  style={{ background: `linear-gradient(180deg, rgba(17,18,21,0.55) 0%, rgba(17,18,21,0) 28%, rgba(17,18,21,0) 44%, rgba(17,18,21,0.93) 88%, ${COLORS.cardInner} 100%)` }}
                />
              </>
            ) : (
              <CarSilhouetteFallback color={rarity.color} />
            )}
            <div
              className="absolute pointer-events-none"
              style={{
                inset: isMini ? '7px 7px 0 7px' : '10px 10px 0 10px',
                border: '1px solid rgba(233,211,163,0.26)',
                borderBottom: 'none',
                borderTopLeftRadius: isMini ? 24 : 28,
                borderTopRightRadius: isMini ? 24 : 28,
              }}
            />

            {/* Header row: rarity (+ dashes, + country on full) */}
            <div className="absolute flex items-center justify-between" style={{ top: isMini ? 15 : 27, left: isMini ? 15 : 28, right: isMini ? 15 : 28 }}>
              <span className="flex items-center gap-2 font-apex-heading" style={{ fontSize: isMini ? 8 : 10, letterSpacing: '0.2em', color: rarity.textColor }}>
                {card.rarity.toUpperCase()}
                {!isMini && (
                  <span style={{ width: 40, height: 1, background: `repeating-linear-gradient(90deg, ${rarity.textColor} 0 6px, transparent 6px 10px)` }} />
                )}
              </span>
              <span className="font-apex-heading" style={{ fontSize: isMini ? 8 : 10, letterSpacing: isMini ? '0.16em' : '0.2em', color: isMini ? COLORS.textMuted : '#C9CBD1' }}>
                {isMini ? `No. ${serialNo}` : (countryText || '')}
              </span>
            </div>

            {/* Name block */}
            <div className="absolute flex items-end justify-between gap-2" style={{ left: isMini ? 13 : 23, right: isMini ? 10 : 23, bottom: isMini ? 6 : 10 }}>
              <div className="flex flex-col min-w-0">
                <span
                  className={isMini ? 'font-apex-heading block' : 'font-apex-ui block'}
                  style={{
                    fontSize: isMini ? 8 : 10,
                    fontWeight: isMini ? undefined : 600,
                    letterSpacing: isMini ? '0.22em' : '3.8px',
                    textTransform: isMini ? undefined : 'uppercase',
                    color: isMini ? '#D8D9DD' : 'rgba(255,255,255,0.8)',
                    alignSelf: 'flex-start',
                    ...(isMini ? {} : { paddingBottom: 3, borderBottom: '1px solid rgba(233,211,163,0.6)' }),
                  }}
                >
                  {shown.make.toUpperCase()}
                </span>
                {display.identitySource === 'user' && (
                  <span className="block" style={{ marginTop: isMini ? 2 : 4 }}><OwnerIdentifiedTag info={display} small={isMini} /></span>
                )}
                <h2
                  className="font-apex-serif leading-none truncate"
                  style={{ fontSize: isMini ? 23 : 33, fontWeight: isMini ? undefined : 500, color: isMini ? '#FFFFFF' : '#F4F1EA', marginTop: isMini ? 0 : 5 }}
                >
                  {bigName}
                </h2>
              </div>
              {!isMini && (bodyStyleText || yearsClean) && (
                <span className="text-right shrink-0" style={{ fontSize: 11, lineHeight: 1.4, color: '#B3B5BB' }}>
                  {bodyStyleText}{bodyStyleText && yearsClean ? <br /> : null}{yearsClean}
                </span>
              )}
            </div>
          </div>

          {/* Diamond divider */}
          <div className="flex items-center gap-2" style={{ padding: isMini ? '8px 13px 6px 13px' : '14px 23px 10px 23px' }}>
            <span className="flex-1 h-px" style={{ background: 'rgba(233,211,163,0.35)' }} />
            <span style={{ width: isMini ? 5 : 7, height: isMini ? 5 : 7, transform: 'rotate(45deg)', background: rarity.color }} />
            <span className="flex-1 h-px" style={{ background: 'rgba(233,211,163,0.35)' }} />
          </div>

          {/* Corrected card (D48): registry specs are labelled "Est."; no registry specs → "Specs unavailable", no bars. */}
          {display.specsUnavailable && (
            <p className="font-apex-ui text-center" style={{ fontSize: isMini ? 8 : 11, color: COLORS.textMuted, letterSpacing: '0.12em', padding: isMini ? '2px 13px' : '6px 23px' }} data-testid="specs-unavailable">
              Specs unavailable
            </p>
          )}
          {display.specsEstimated && stats.length > 0 && (
            <span className="font-apex-heading" style={{ fontSize: isMini ? 7 : 8, color: COLORS.textMuted, letterSpacing: '0.15em', padding: isMini ? '0 13px' : '0 23px' }} data-testid="specs-estimated">
              Est.
            </span>
          )}
          {/* Stats — 5 rows, 26.8pt pitch, discrete off-white segment bars (scaled from a 235pt-wide reference card). */}
          {stats.length > 0 && (
            <div className="flex flex-col" style={{ padding: isMini ? '0 13px' : '0 23px', gap: isMini ? 3 : 0 }}>
              {stats.map((s, rowIndex) => (
                <div
                  key={s.label}
                  className="grid items-center"
                  style={{
                    gridTemplateColumns: isMini ? '38px 1fr 30px' : '82px 101px 71px',
                    gap: isMini ? 5 : 0,
                    height: isMini ? 15 : 27,
                  }}
                >
                  <span
                    className={isMini ? 'font-apex-heading' : 'font-apex-ui uppercase'}
                    style={{
                      fontSize: isMini ? 8 : 9.5,
                      fontWeight: isMini ? undefined : 500,
                      letterSpacing: isMini ? '0.1em' : '2px',
                      color: isMini ? '#8E9097' : 'rgba(235,230,220,0.45)',
                      whiteSpace: 'nowrap',
                      overflow: 'hidden',
                    }}
                  >
                    {s.label}
                  </span>
                  <SegmentedStatBar
                    pct={s.pct}
                    color={isMini ? rarity.textColor : '#F2EEE6'}
                    width={isMini ? 34 : 101}
                    height={isMini ? 6 : 5}
                    segments={isMini ? 10 : 20}
                    gap={isMini ? 2 : 1.3}
                    glow={isMini}
                    revealDelayMs={rowIndex * 60}
                  />
                  <span
                    className="text-right"
                    style={{
                      fontSize: isMini ? 11 : 12,
                      fontWeight: 600,
                      letterSpacing: isMini ? undefined : '-0.4px',
                      color: isMini ? undefined : '#F4F1EA',
                      fontVariantNumeric: isMini ? undefined : 'tabular-nums',
                      whiteSpace: 'nowrap',
                    }}
                  >
                    {isMini ? (
                      s.value.toFixed(s.decimals || 0)
                    ) : (
                      `${s.value.toLocaleString(undefined, { minimumFractionDigits: s.decimals || 0, maximumFractionDigits: s.decimals || 0 })} ${s.unit}`
                    )}
                  </span>
                </div>
              ))}
            </div>
          )}

          {/* Reward — 33pt (scaled) below the stats block, baseline-aligned label + serif-italic XP value. */}
          {!isMini && (
            <div className="flex items-baseline justify-between" style={{ margin: '42px 23px 0 23px' }}>
              <span className="font-apex-ui uppercase" style={{ fontSize: 9.5, fontWeight: 500, letterSpacing: '2px', color: 'rgba(235,230,220,0.45)' }}>
                Reward
              </span>
              <span style={{ fontFamily: "'Cormorant Garamond', Georgia, serif", fontStyle: 'italic', fontWeight: 500, fontSize: 22, color: '#F4F1EA', fontVariantNumeric: 'oldstyle-nums' }}>
                +{formatNumber(xpValue)} <span style={{ fontSize: 14 }}>XP</span>
              </span>
            </div>
          )}


          {/* Footer — bottom padding keeps content clear of the pointed tip below taperStart. */}
          <div className="flex flex-col items-center mt-auto" style={{ padding: isMini ? '9px 13px 85px 13px' : '0 20px 88px 20px' }}>
            {!isMini && <div className="w-full" style={{ marginTop: 6, paddingTop: 6, borderTop: `1px solid ${COLORS.borderStrong}` }} />}
            <div className="w-full flex items-baseline justify-between">
              {!isMini ? (
                <span className="font-apex-heading" style={{ fontSize: 10, letterSpacing: '0.16em', color: '#8E9097' }}>
                  SERIAL {serialNo}
                </span>
              ) : (
                <span className="ml-auto" style={{ fontFamily: "'Cormorant Garamond', Georgia, serif", fontStyle: 'italic', fontWeight: 600, fontSize: 17, color: rarity.textColor }}>
                  +{formatNumber(xpValue)} <span style={{ fontSize: 9 }}>XP</span>
                </span>
              )}
            </div>
            {!isMini && (
              <span className="flex items-center gap-1.5 font-apex-heading" style={{ marginTop: 6, marginBottom: 2, fontSize: 9, letterSpacing: '0.16em', color: '#8E9097' }}>
                <RotateCw className="w-2.5 h-2.5" style={{ color: '#8E9097' }} />
                TAP TO FLIP
              </span>
            )}
          </div>

          {/* Vertical edge text — full variant only */}
          {!isMini && (
            <span
              className="absolute"
              style={{
                right: 2,
                top: 60,
                writingMode: 'vertical-rl',
                fontSize: 8,
                letterSpacing: '0.3em',
                color: 'rgba(233,211,163,0.55)',
              }}
            >
              APEX · No. {serialNo}
            </span>
          )}
        </div>
      </TornFrame>
    </div>
  );
});

RelicCard.displayName = 'RelicCard';
