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
import { tierLook } from '../../features/home/tierLook';
import { isNewUiEnabled } from '../../ui/flags';
import { useStreetGround } from '../../ui/useStreetGround';
import { activeCards, sortCards, useGaragePrefs } from '../../features/garage/garagePrefs';
import './garageStreet.css';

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
    <div onClick={() => onClick(card)} data-testid="garage-list-card" data-id={card.id} className="gr-row">
      <img src={optimizedUrl} alt={card.model} loading="lazy" decoding="async" />
      <div className="min-w-0">
        <div className="flex items-center gap-2 flex-wrap">
          {/* D49 / D52: a small dot + the tier name, no coloured badge */}
          <span className="text-[14px] font-bold flex items-center gap-1.5" data-testid="garage-list-rarity">
            <span aria-hidden="true" className="w-[10px] h-[10px] rounded-full shrink-0" style={{ background: tierLook(card.rarity).color, boxShadow: '0 0 0 2px var(--apex-text)' }} />
            {rarityConf.label}
          </span>
          {card.pendingDeletionUntil && (
            <span className="gr-badge">
              <Clock className="w-3 h-3" /> Deleting in 3d
            </span>
          )}
          {(card.serverRecorded === false || card.cloudSyncError) && !card.pendingDeletionUntil && (
            <span className="gr-badge">
              <CloudOff className="w-3 h-3" /> Sync Pending
            </span>
          )}
        </div>
        <h3>{card.make} {card.model}</h3>
      </div>
    </div>
  );
});

GarageListCard.displayName = 'GarageListCard';

/* ══════════════════════════════════════════════════════════════════ */
/* MAIN GARAGE SCREEN                                                 */
/* ══════════════════════════════════════════════════════════════════ */
/** D68: the street look (garageStreet.css); the same search, tiers, grid / list, next-card slot and sheet as before. */
export const GarageScreen: React.FC = () => {
  const allCards = useApexStore(s => s.garage);
  const newUi = isNewUiEnabled();
  useStreetGround(newUi);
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
    <div className="street flex-1 w-full pb-40 px-5 pt-3 flex flex-col gap-4 font-apex-ui max-w-lg mx-auto" style={{ color: THEME.text }}>
      <div className="sk-base" aria-hidden="true" />

      {/* ─── TITLE, COUNT + XP ─── */}
      <div className="flex flex-col gap-4">
        <div>
          <h1 className="gr-title">Your garage.</h1>
          <p className="gr-count" style={{ margin: '12px 0 0' }}>
            {garage.length} {garage.length === 1 ? 'card' : 'cards'}, {totalCardXp.toLocaleString()} XP
          </p>
        </div>

        {searchOpen && (
          <div className="relative flex items-center">
            <Search className="absolute left-4 w-[18px] h-[18px] pointer-events-none" strokeWidth={2.2} aria-hidden="true" />
            <input
              type="text"
              autoFocus
              aria-label="Search your garage"
              placeholder="Search make, model, or year..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="gr-search"
            />
            {searchQuery && (
              <button onClick={() => { hapticTap(); setSearchQuery(''); }} aria-label="Clear search" className="gr-clear">
                <X className="w-[18px] h-[18px]" strokeWidth={2.2} />
              </button>
            )}
          </div>
        )}

        {/* Rarity filter */}
        <div role="group" aria-label="Filter by tier" className="gr-tiers">
          {(['all', ...RARITY_FILTERS] as const).map((r) => (
            <button
              key={r}
              onClick={() => { hapticTap(); sounds.playTargetLock(); setSelectedRarity(r); }}
              aria-pressed={selectedRarity === r}
              className="gr-tier"
            >
              {r === 'all' ? 'All' : RARITY_CONFIG[r].label}
            </button>
          ))}
        </div>
      </div>

      {/* ─── CARDS DISPLAY ─── */}
      {filteredGarage.length > 0 ? (
        <div className="flex flex-col gap-4">
          {viewMode === 'grid' ? (
            <div className="gr-grid">
              {visibleCards.map((card, i) => (
                <div key={card.id} className="gr-cell">
                  <div className="gr-tilt">
                    <RelicCard card={card} index={i} variant="mini" onClick={() => handleCardClick(card)} />
                  </div>
                </div>
              ))}
              {/* Locked next-slot card */}
              <div className="gr-cell">
                <button
                  onClick={() => { hapticImpact('medium'); sounds.playTargetLock(); setScannerOpen(true); }}
                  className="gr-locked"
                  aria-label="Scan a car to unlock the next card"
                >
                  <Plus className="w-7 h-7" strokeWidth={2.6} />
                  <b>Card #{String(garage.length + 1).padStart(3, '0')}</b>
                  <span>Scan a car to unlock</span>
                </button>
              </div>
            </div>
          ) : (
            <div className="flex flex-col">
              {visibleCards.map((card) => (
                <GarageListCard key={card.id} card={card} onClick={handleCardClick} />
              ))}
            </div>
          )}

          {visibleCards.length < filteredGarage.length && (
            <button onClick={handleLoadMore} className="gr-btn w-full">
              <span>Show More Vehicles ({filteredGarage.length - visibleCards.length} remaining)</span>
              <ChevronDown className="w-5 h-5" />
            </button>
          )}
        </div>
      ) : (
        <div className="py-10 flex flex-col items-start gap-5">
          <div className="flex flex-col gap-2">
            <h3 className="sk-h">{searchQuery ? 'No matching vehicles' : 'Your Garage is Empty'}</h3>
            <p style={{ margin: 0, fontSize: 17, lineHeight: 1.35 }}>
              {searchQuery
                ? `No cars found for "${searchQuery}". Try a different search term.`
                : 'Point your camera at real vehicles on the street to start building your collection.'}
            </p>
          </div>
          <button
            onClick={() => { hapticImpact('medium'); sounds.playTargetLock(); if (searchQuery) setSearchQuery(''); else setScannerOpen(true); }}
            className="gr-btn"
            data-solid=""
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
