import React, { useEffect, useLayoutEffect, useMemo, useState } from 'react';
import { motion, useMotionValue, animate, type PanInfo } from 'framer-motion';
import { Camera, Plus } from 'lucide-react';
import type { CarCard } from '../../types/apex';
import { useApexStore } from '../../store/useApexStore';
import { RelicCard } from '../card/RelicCard';
import { TornFrame } from '../card/TornFrame';
import { getRarityToken, COLORS } from '../../utils/designTokens';
import { RARITY_CONFIG } from '../../utils/rarity';
import { sounds } from '../../utils/audio';
import { hapticImpact, hapticTap } from '../../utils/haptics';
import { SPRING_SETTLE } from '../../utils/animationConfig';

const CARD_ASPECT = 440 / 300;
/** Side cards peek at this fraction of the hero card's own scale (reference ≈ 0.56 / 0.80). */
const SIDE_SCALE_RATIO = 0.56 / 0.8;
const SIDE_OPACITY = 0.62;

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
      <section aria-label="Your garage" className="flex flex-col items-center justify-center gap-3 text-center py-10 px-6 rounded-[22px]" style={{ border: `1px solid ${COLORS.border}`, background: COLORS.surface }}>
        <Camera className="w-7 h-7" style={{ color: COLORS.textMuted }} />
        <p className="text-[14px]" style={{ color: COLORS.textMuted }}>Scan your first car to mint your first card.</p>
        <button
          onClick={() => { hapticImpact('medium'); sounds.playTargetLock(); setScannerOpen(true); }}
          className="h-11 px-5 rounded-full text-[13px] font-bold cursor-pointer"
          style={{ background: COLORS.text, color: COLORS.background }}
        >
          Open scanner
        </button>
      </section>
    );
  }

  const rarity = getRarityToken(heroCard.rarity);
  const rarityLabel = RARITY_CONFIG[heroCard.rarity]?.label || heroCard.rarity;

  const centerWidth = containerWidth ? Math.round(containerWidth * 0.64) : null;
  const sideWidth = centerWidth ? Math.round(centerWidth * SIDE_SCALE_RATIO) : null;
  const cardHeight = centerWidth ? Math.round(centerWidth * CARD_ASPECT) : null;
  // Side cards sit just past the hero's edge, mostly cropped by the container — only a sliver peeks in.
  const gap = containerWidth && sideWidth ? Math.round(containerWidth / 2 - sideWidth * 0.22) : 0;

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
              return (
                <motion.div
                  key={key}
                  className="absolute cursor-pointer"
                  style={{ width: centerWidth, transformOrigin: 'center' }}
                  initial={false}
                  animate={{
                    x: offset * gap,
                    scale: isHero ? 1 : SIDE_SCALE_RATIO,
                    opacity: isHero ? 1 : SIDE_OPACITY,
                    zIndex: isHero ? 2 : 1,
                  }}
                  transition={SPRING_SETTLE}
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
                  {card ? (
                    <RelicCard card={card} variant={isHero ? 'full' : 'mini'} />
                  ) : (
                    <div aria-label="Scan a car to unlock the next card" style={{ aspectRatio: '300 / 440' }}>
                      <TornFrame glowColor="transparent" insetPx={1.5} edgeBackground={COLORS.borderStrong}>
                        <div className="w-full h-full flex flex-col items-center justify-center gap-2">
                          <Plus className="w-[18px] h-[18px]" style={{ color: '#C9CACF' }} strokeWidth={2} />
                          <span className="text-[11px] font-semibold text-center px-2" style={{ color: COLORS.text }}>
                            Card #{String(nextSlotNumber).padStart(3, '0')}
                          </span>
                        </div>
                      </TornFrame>
                    </div>
                  )}
                </motion.div>
              );
            })}
          </motion.div>
        )}
      </div>

      <div ref={infoRowRef} className="flex flex-col gap-1.5 px-1">
        <div className="flex items-baseline justify-between">
          <span className="text-[10px] font-bold uppercase" style={{ letterSpacing: '0.18em', color: COLORS.textMuted }}>
            Your rarest find
          </span>
          <span className="text-[10px] font-bold uppercase" style={{ letterSpacing: '0.12em', color: rarity.textColor }}>
            {rarityLabel}
          </span>
        </div>
        <div className="flex items-baseline justify-between gap-3">
          <h2 className="font-apex-heading text-[26px] leading-none truncate" style={{ color: COLORS.text }}>
            {heroCard.make} {heroCard.model}
          </h2>
          <span className="font-apex-mono text-[16px] shrink-0" style={{ color: rarity.textColor }}>
            +{heroCard.xpEarned.toLocaleString()} XP
          </span>
        </div>
      </div>
    </section>
  );
};
