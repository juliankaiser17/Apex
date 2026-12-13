import React, { useState, useMemo, useDeferredValue, useCallback } from 'react';
import { Search, X, ChevronDown, Clock, CloudOff, Plus } from 'lucide-react';
import { useApexStore } from '../../store/useApexStore';
import type { CarCard, RarityTier } from '../../types/apex';
import { RARITY_CONFIG } from '../../utils/rarity';
import { sounds } from '../../utils/audio';
import { getOptimizedImageUrl } from '../../utils/imageUrl';
import { hapticTap, hapticImpact } from '../../utils/haptics';
import { RelicCard } from '../card/RelicCard';
import { THEME } from '../../utils/designTokens';
import { rarityDot } from '../../ui/rarity';
import { isNewUiEnabled } from '../../ui/flags';
import { activeCards, sortCards, useGaragePrefs } from '../../features/garage/garagePrefs';

// D54: sort / view / restore bin sheet behind the header's sliders button (new UI)
const GarageFilterSheet = React.lazy(() => import('../../features/garage/GarageFilterSheet'));

const INITIAL_RENDER_LIMIT = 24;
const RARITY_FILTERS: RarityTier[] = ['mythic', 'legendary', 'epic', 'rare', 'uncommon', 'common'];

/* ══════════════════════════════════════════════════════════════════ */
/* MEMOIZED LIST CARD ITEM (list view)                                 */
/* ══════════════════════════════════════════════════════════════════ */
const GarageListCard = React.memo<{ card: CarCard; onClick: (card: CarCard) => void }>(({ card, onClick }) => {
  const rarityConf = RARITY_CONFIG[card.rarity] || RARITY_CONFIG.rare;
  const optimizedUrl = getOptimizedImageUrl(card.imageUrl, 'thumbnail');

  return (
    <div
      onClick={() => onClick(card)}
      data-testid="garage-list-card"
      data-id={card.id}
      className="p-3 rounded-2xl flex items-center justify-between gap-3 cursor-pointer active:scale-[0.98] transition-all"
      style={{ background: THEME.surface, border: `1px solid ${card.pendingDeletionUntil ? 'rgba(245,158,11,0.5)' : THEME.line}` }}
    >
      <div className="flex items-center gap-3.5 min-w-0">
        <img
          src={optimizedUrl}
          alt={card.model}
          loading="lazy"
          decoding="async"
          className="w-16 h-16 rounded-xl object-cover shrink-0"
          style={{ border: `1px solid ${THEME.line}` }}
        />
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            {/* D49 / D52: a small dot + the tier name, no coloured badge */}
            <span className="text-[11px] font-semibold flex items-center gap-1.5" style={{ color: THEME.muted }} data-testid="garage-list-rarity">
              <span aria-hidden="true" className="w-[7px] h-[7px] rounded-full shrink-0" style={{ background: rarityDot(card.rarity) }} />
              {rarityConf.label}
            </span>
            {card.pendingDeletionUntil && (
              <span className="text-[9px] font-bold px-1.5 py-0.5 rounded bg-amber-500/90 text-black flex items-center gap-0.5">
                <Clock className="w-2.5 h-2.5" /> Deleting in 3d
              </span>
            )}
            {(card.serverRecorded === false || card.cloudSyncError) && !card.pendingDeletionUntil && (
              <span className="text-[9px] font-bold px-1.5 py-0.5 rounded bg-amber-500/90 text-black flex items-center gap-0.5">
                <CloudOff className="w-2.5 h-2.5" /> Sync Pending
              </span>
            )}
          </div>
          <h3 className="text-sm font-bold truncate mt-1" style={{ color: THEME.text }}>
            {card.make} {card.model}
          </h3>
        </div>
      </div>
    </div>
  );
});

GarageListCard.displayName = 'GarageListCard';

/* ══════════════════════════════════════════════════════════════════ */
/* MAIN GARAGE SCREEN                                                 */
/* ══════════════════════════════════════════════════════════════════ */
export const GarageScreen: React.FC = () => {
  const allCards = useApexStore(s => s.garage);
  const newUi = isNewUiEnabled();
  const sort = useGaragePrefs(s => s.sort);
  // D54: the new UI sorts and keeps cards in their deletion grace period in "Recently deleted", not the grid
  const garage = useMemo(() => (newUi ? sortCards(activeCards(allCards), sort) : allCards), [allCards, newUi, sort]);
  const setScannerOpen = useApexStore(s => s.setScannerOpen);
  const setSelectedCardForDetail = useApexStore(s => s.setSelectedCardForDetail);
  const viewMode = useApexStore(s => s.garageViewMode);
  const searchOpen = useApexStore(s => s.garageSearchOpen);
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedRarity, setSelectedRarity] = useState<RarityTier | 'all'>('all');
  const [visibleCount, setVisibleCount] = useState(INITIAL_RENDER_LIMIT);

  const deferredSearch = useDeferredValue(searchQuery);

  const totalCardXp = useMemo(() => garage.reduce((sum, c) => sum + (c.xpEarned || 0), 0), [garage]);

  const filteredGarage = useMemo(() => {
    const cleanSearch = deferredSearch.toLowerCase().trim();
    return garage.filter((card) => {
      const matchesSearch = !cleanSearch || `${card.make} ${card.model} ${card.generation || ''}`.toLowerCase().includes(cleanSearch);
      const matchesRarity = selectedRarity === 'all' || card.rarity === selectedRarity;
      return matchesSearch && matchesRarity;
    });
  }, [garage, deferredSearch, selectedRarity]);

  const visibleCards = useMemo(() => filteredGarage.slice(0, visibleCount), [filteredGarage, visibleCount]);

  const handleCardClick = useCallback((card: CarCard) => {
    hapticTap();
    sounds.playTargetLock();
    setSelectedCardForDetail(card);
  }, [setSelectedCardForDetail]);

  const handleLoadMore = () => {
    hapticTap();
    sounds.playTargetLock();
    setVisibleCount(prev => prev + 24);
  };

  return (
    <div className="flex-1 w-full pb-40 px-5 pt-3 flex flex-col gap-4 font-apex-ui max-w-lg mx-auto" style={{ background: THEME.bg, color: THEME.text }}>

      {/* ─── TITLE, COUNT + XP ─── */}
      <div className="flex flex-col gap-3">
        <div className="flex items-baseline gap-2.5 min-w-0">
          <h1 className="font-apex-heading text-[32px] leading-none shrink-0">Garage</h1>
          <span className="text-[13px] truncate" style={{ color: THEME.muted }}>
            {garage.length} {garage.length === 1 ? 'card' : 'cards'} · {totalCardXp.toLocaleString()} XP
          </span>
        </div>

        {searchOpen && (
          <div className="relative flex items-center">
            <Search className="absolute left-3.5 w-4 h-4 pointer-events-none" style={{ color: THEME.muted }} />
            <input
              type="text"
              autoFocus
              placeholder="Search make, model, or year..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="w-full rounded-2xl pl-10 pr-9 py-2.5 text-xs focus:outline-none transition-colors"
              style={{ background: THEME.surface, border: `1px solid ${THEME.line}`, color: THEME.text }}
            />
            {searchQuery && (
              <button onClick={() => { hapticTap(); setSearchQuery(''); }} className="absolute right-3 p-1" style={{ color: THEME.muted }}>
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
        )}

        {/* Rarity filter pills */}
        <div role="group" aria-label="Filter by tier" className="flex gap-2 overflow-x-auto no-scrollbar py-0.5">
          <button
            onClick={() => { hapticTap(); sounds.playTargetLock(); setSelectedRarity('all'); }}
            aria-pressed={selectedRarity === 'all'}
            className="shrink-0 h-9 px-4 rounded-full text-[14px] font-semibold whitespace-nowrap active:scale-95 cursor-pointer transition-colors"
            style={selectedRarity === 'all'
              ? { border: `1px solid ${THEME.text}`, background: THEME.text, color: THEME.bg }
              : { border: `1px solid ${THEME.line}`, background: 'transparent', color: THEME.text }}
          >
            All
          </button>
          {RARITY_FILTERS.map((r) => {
            const isSelected = selectedRarity === r;
            return (
              <button
                key={r}
                onClick={() => { hapticTap(); sounds.playTargetLock(); setSelectedRarity(r); }}
                aria-pressed={isSelected}
                className="shrink-0 h-9 px-3.5 rounded-full text-[14px] font-medium whitespace-nowrap flex items-center gap-2 active:scale-95 cursor-pointer transition-colors"
                style={isSelected
                  ? { border: `1px solid ${THEME.text}`, background: THEME.text, color: THEME.bg }
                  : { border: `1px solid ${THEME.line}`, background: 'transparent', color: THEME.text }}
              >
                {/* D49: rarity is a small round dot; yellow only for mythic */}
                <span className="w-[7px] h-[7px] rounded-full shrink-0" data-dot={r} style={{ background: isSelected ? THEME.bg : rarityDot(r) }} />
                {RARITY_CONFIG[r].label}
              </button>
            );
          })}
        </div>
      </div>

      {/* ─── CARDS DISPLAY ─── */}
      {filteredGarage.length > 0 ? (
        <div className="flex flex-col gap-4">
          {viewMode === 'grid' ? (
            <div className="grid grid-cols-2" style={{ columnGap: 12, rowGap: 14 }}>
              {visibleCards.map((card, i) => (
                <RelicCard key={card.id} card={card} index={i} variant="mini" onClick={() => handleCardClick(card)} />
              ))}
              {/* Locked next-slot card */}
              <button
                onClick={() => { hapticImpact('medium'); sounds.playTargetLock(); setScannerOpen(true); }}
                className="cursor-pointer w-full flex flex-col items-center justify-center gap-2.5 rounded-[12px]"
                aria-label="Scan a car to unlock the next card"
                style={{ aspectRatio: '300 / 465', border: `1.5px dashed ${THEME.line}`, background: THEME.bg }}
              >
                <Plus className="w-[22px] h-[22px]" style={{ color: THEME.muted }} strokeWidth={2} />
                <span className="text-[15px] font-semibold" style={{ color: THEME.text }}>Card #{String(garage.length + 1).padStart(3, '0')}</span>
                <span className="text-[13px]" style={{ color: THEME.muted }}>Scan a car to unlock</span>
              </button>
            </div>
          ) : (
            <div className="flex flex-col gap-2.5">
              {visibleCards.map((card) => (
                <GarageListCard key={card.id} card={card} onClick={handleCardClick} />
              ))}
            </div>
          )}

          {visibleCards.length < filteredGarage.length && (
            <button
              onClick={handleLoadMore}
              className="w-full py-3 rounded-2xl font-medium text-xs flex items-center justify-center gap-1.5 transition-all active:scale-[0.99] cursor-pointer"
              style={{ border: `1px solid ${THEME.line}`, color: THEME.text }}
            >
              <span>Show More Vehicles ({filteredGarage.length - visibleCards.length} remaining)</span>
              <ChevronDown className="w-3.5 h-3.5" />
            </button>
          )}
        </div>
      ) : (
        <div className="text-center py-16 flex flex-col gap-4 rounded-3xl p-6" style={{ border: `1px solid ${THEME.line}` }}>
          <div className="flex flex-col gap-1">
            <h3 className="text-base font-bold">{searchQuery ? 'No matching vehicles' : 'Your Garage is Empty'}</h3>
            <p className="text-xs max-w-xs mx-auto" style={{ color: THEME.muted }}>
              {searchQuery
                ? `No cars found for "${searchQuery}". Try a different search term.`
                : 'Point your camera at real vehicles on the street to start building your collection.'}
            </p>
          </div>
          <button
            onClick={() => { hapticImpact('medium'); sounds.playTargetLock(); if (searchQuery) setSearchQuery(''); else setScannerOpen(true); }}
            className="px-6 py-3 rounded-2xl font-semibold text-xs transition-all active:scale-95 inline-flex items-center gap-2 justify-center cursor-pointer"
            style={{ background: THEME.text, color: THEME.bg }}
          >
            {searchQuery ? 'Clear Search' : 'Scan Your First Car →'}
          </button>
        </div>
      )}
      {newUi && (
        <React.Suspense fallback={null}>
          <GarageFilterSheet />
        </React.Suspense>
      )}
    </div>
  );
};
