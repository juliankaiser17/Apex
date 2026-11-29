import React, { useEffect, useLayoutEffect, useMemo, useState } from 'react';
import { motion, useMotionValue, animate, type PanInfo } from 'framer-motion';
import { Camera, Plus } from 'lucide-react';
import type { CarCard } from '../../types/apex';
import { useApexStore } from '../../store/useApexStore';
import { RelicCard } from '../card/RelicCard';
import { TornFrame } from '../card/TornFrame';
import { THEME } from '../../utils/designTokens';
import { RARITY_CONFIG } from '../../utils/rarity';
import { sounds } from '../../utils/audio';
import { hapticImpact, hapticTap } from '../../utils/haptics';
import { SPRING_SETTLE } from '../../utils/animationConfig';
import { TORN_CARD_W, TORN_CARD_H } from '../../utils/tornCardShape';

const CARD_ASPECT = TORN_CARD_H / TORN_CARD_W;
const SIDE_SCALE_RATIO = 0.82;
// D49: flat carousel. No 3D tilt, perspective, brightness filter or aura: each of those forced a full repaint of
// three cards on every drag frame, which was the Home lag.
const SIDE_OPACITY = 0.5;

/** Tracks window.innerWidth so the hero card can size itself off the viewport, not its container. */
function useViewportWidth(): number | null {
  const [width, setWidth] = useState<number | null>(() => (typeof window !== 'undefined' ? window.innerWidth : null));
  useEffect(() => {
    const update = () => setWidth(window.innerWidth);
    update();
    window.addEventListener('resize', update);
    return () => window.removeEventListener('resize', update);
  }, []);
  return width;
}

/**
 * Sorts the garage by rarity (rarest first), using the card's own rarityScore as a tiebreak
 * within the same tier, then id for full determinism. No rarity math is recomputed here.
 */
function sortByRarity(cards: CarCard[]): CarCard[] {
  return [...cards].sort((a, b) => {
    const ta = RARITY_CONFIG[a.rarity]?.tierIndex ?? 0;
    const tb = RARITY_CONFIG[b.rarity]?.tierIndex ?? 0;
    if (tb !== ta) return tb - ta;
    const sa = a.rarityScore ?? 0;
    const sb = b.rarityScore ?? 0;
    if (sb !== sa) return sb - sa;
    return a.id.localeCompare(b.id);
  });
}

interface HeroCardCarouselProps {
  /** Attached to the hero info row — the Home header pins once this scrolls out of view. */
  infoRowRef: React.RefObject<HTMLDivElement | null>;
  /** Fires whenever the centered hero card changes, so the pinned header can show its name. */
  onHeroChange?: (card: CarCard | null) => void;
}

export const HeroCardCarousel: React.FC<HeroCardCarouselProps> = ({ infoRowRef, onHeroChange }) => {
  const garage = useApexStore(s => s.garage);
  const setScannerOpen = useApexStore(s => s.setScannerOpen);
  const setSelectedCardForDetail = useApexStore(s => s.setSelectedCardForDetail);

  const cards = useMemo(() => sortByRarity(garage), [garage]);
  const [index, setIndex] = useState(0);
  const clampedIndex = Math.min(index, Math.max(0, cards.length - 1));

  const [containerEl, setContainerEl] = useState<HTMLDivElement | null>(null);
  const [containerWidth, setContainerWidth] = useState<number | null>(null);
  const viewportWidth = useViewportWidth();
  const dragX = useMotionValue(0);

  // Callback ref (not a plain useRef) — the carousel's container only exists once the garage
  // has a card to show, so a mount-time-only effect would miss it on the empty→populated
  // transition (e.g. a guest scanning their first car without leaving Home). Re-running this
  // effect whenever the DOM node itself changes keeps sizing correct across that transition.
  useLayoutEffect(() => {
    if (!containerEl) return;
    const update = () => setContainerWidth(containerEl.clientWidth);
    update();
    const ro = new ResizeObserver(update);
    ro.observe(containerEl);
    return () => ro.disconnect();
  }, [containerEl]);

  const heroCard = cards.length > 0 ? cards[clampedIndex] : null;

  useEffect(() => {
    onHeroChange?.(heroCard);
  }, [heroCard, onHeroChange]);

  if (!heroCard) {
    return (
      <section aria-label="Your garage" className="flex flex-col items-center justify-center gap-3 text-center py-10 px-6 rounded-[14px]" style={{ border: `1px solid ${THEME.line}`, background: THEME.surface }}>
        <Camera className="w-7 h-7" style={{ color: THEME.muted }} />
        <p className="text-[15px]" style={{ color: THEME.muted }}>Scan your first car to mint your first card.</p>
        <button
          onClick={() => { hapticImpact('medium'); sounds.playTargetLock(); setScannerOpen(true); }}
          className="h-11 px-5 rounded-full text-[13px] font-bold cursor-pointer"
          style={{ background: THEME.primary, color: THEME.onPrimary }}
        >
          Open scanner
        </button>
      </section>
    );
  }

  // D49: rarity is a small dot (yellow for mythic, gold for legendary), not a colour wash
  const rarityDot = heroCard.rarity === 'mythic' ? THEME.highlight : heroCard.rarity === 'legendary' ? THEME.legend : THEME.dot;
  const rarityLabel = RARITY_CONFIG[heroCard.rarity]?.label || heroCard.rarity;

  // Active card: clamp(200px, 60vw, 260px) off the viewport, not the (padded) container.
  const centerWidth = viewportWidth ? Math.round(Math.max(200, Math.min(260, viewportWidth * 0.6))) : null;
  const sideWidth = centerWidth ? Math.round(centerWidth * SIDE_SCALE_RATIO) : null;
  const cardHeight = centerWidth ? Math.round(centerWidth * CARD_ASPECT) : null;
  // Side cards sit mostly past the container's edge — only ~27% of each peeks in.
  const gap = containerWidth && sideWidth ? Math.round(containerWidth / 2 + sideWidth * 0.23) : 0;

  const goTo = (next: number) => {
    const bounded = Math.max(0, Math.min(cards.length - 1, next));
    if (bounded !== clampedIndex) {
      hapticTap();
      sounds.playTargetLock();
      setIndex(bounded);
    }
  };

  const handleDragEnd = (_: unknown, info: PanInfo) => {
    const threshold = (sideWidth || 60) * 0.5;
    if (info.offset.x < -threshold) goTo(clampedIndex + 1);
    else if (info.offset.x > threshold) goTo(clampedIndex - 1);
    animate(dragX, 0, SPRING_SETTLE);
  };

  const leftCard = clampedIndex > 0 ? cards[clampedIndex - 1] : null;
  const rightCard = clampedIndex < cards.length - 1 ? cards[clampedIndex + 1] : null;
  const nextSlotNumber = cards.length + 1;

  const slots: { key: string; offset: -1 | 0 | 1; card: CarCard | null }[] = [
    { key: 'left', offset: -1, card: leftCard },
    { key: 'center', offset: 0, card: heroCard },
    { key: 'right', offset: 1, card: rightCard },
  ];

  return (
    <section aria-label="Your garage highlights" className="flex flex-col gap-3">
      <div
        ref={setContainerEl}
        className="relative w-full flex items-center justify-center overflow-hidden"
        style={{ height: cardHeight ?? 320 }}
      >
        {centerWidth !== null && sideWidth !== null && (
          <motion.div
            className="absolute inset-0 flex items-center justify-center touch-pan-y"
            drag="x"
            dragConstraints={{ left: 0, right: 0 }}
            dragElastic={0.2}
            style={{ x: dragX }}
            onDragEnd={handleDragEnd}
          >
            {slots.map(({ key, offset, card }) => {
              const isHero = offset === 0;
              const cardNode = card ? (
                <RelicCard card={card} variant={isHero ? 'full' : 'mini'} intensity={isHero ? 1 : 0.3} />
              ) : (
                <div aria-label="Scan a car to unlock the next card" style={{ aspectRatio: `${TORN_CARD_W} / ${TORN_CARD_H}` }}>
                  <TornFrame glowColor="transparent" insetPx={1.5} edgeBackground={THEME.line}>
                    <div className="w-full h-full flex flex-col items-center justify-center gap-2">
                      <Plus className="w-[18px] h-[18px]" style={{ color: THEME.muted }} strokeWidth={2} />
                      <span className="text-[11px] font-semibold text-center px-2" style={{ color: THEME.text }}>
                        Card #{String(nextSlotNumber).padStart(3, '0')}
                      </span>
                    </div>
                  </TornFrame>
                </div>
              );
              return (
                <motion.div
                  key={key}
                  className="absolute cursor-pointer"
                  // willChange: the phone moves the card's finished image instead of redrawing its glow every frame (D38)
                  style={{ width: centerWidth, transformOrigin: 'center', willChange: 'transform, opacity' }}
                  initial={false}
                  animate={{
                    x: offset * gap,
                    scale: isHero ? 1 : SIDE_SCALE_RATIO,
                    opacity: isHero ? 1 : SIDE_OPACITY,
                    zIndex: isHero ? 2 : 1,
                  }}
                  transition={{ ...SPRING_SETTLE, duration: 0.3 }}
                  onClick={() => {
                    if (!card) {
                      hapticImpact('medium');
                      sounds.playTargetLock();
                      setScannerOpen(true);
                      return;
                    }
                    if (isHero) {
                      hapticTap();
                      sounds.playTargetLock();
                      setSelectedCardForDetail(card);
                    } else {
                      goTo(clampedIndex + offset);
                    }
                  }}
                >
                  {cardNode}
                </motion.div>
              );
            })}
          </motion.div>
        )}
      </div>

      <div ref={infoRowRef} className="flex flex-col gap-1.5 px-1">
        <div className="flex items-center justify-between">
          <span className="text-[12px] font-semibold uppercase" style={{ letterSpacing: '0.08em', color: THEME.muted }}>
            Your rarest find
          </span>
          <span className="flex items-center gap-1.5 text-[13px] font-semibold" style={{ color: THEME.text }}>
            <span aria-hidden="true" className="w-2 h-2 rounded-full" style={{ background: rarityDot }} />
            {rarityLabel}
          </span>
        </div>
        <div className="flex items-baseline justify-between gap-3">
          <h2 className="text-[28px] font-bold leading-tight truncate" style={{ color: THEME.text }}>
            {heroCard.make} {heroCard.model}
          </h2>
          <span className="text-[16px] font-bold shrink-0 tabular-nums" style={{ color: THEME.text }}>
            +{heroCard.xpEarned.toLocaleString()} XP
          </span>
        </div>
      </div>
    </section>
  );
};
