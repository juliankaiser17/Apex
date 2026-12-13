/**
 * Garage (navigation map, D54 P6): sort, the filter sheet, favourites and the restore bin.
 * - Sort: newest (default), oldest, rarity, A–Z; kept on this phone.
 * - Favourites: a per-account list on this phone (apex.favourites.v1.<uid>); no Favourites tab until Update 2, when a
 *   server column comes with it. CarCard is protected (types/apex.ts), so nothing is added to the card.
 * - Restore bin: cards in their 3-day deletion grace period (pendingDeletionUntil in the future; the store's
 *   scheduleCardDeletion / cancelCardDeletion). The new UI lists them under "Recently deleted", not in the grid.
 */
import { create } from 'zustand';
import type { CarCard } from '../../types/apex';

export type GarageSort = 'newest' | 'oldest' | 'rarity' | 'az';
export const GARAGE_SORTS: GarageSort[] = ['newest', 'oldest', 'rarity', 'az'];

export const garageCopy = {
  sheetTitle: 'Sort and filter',
  sort: 'Sort',
  sorts: { newest: 'Newest', oldest: 'Oldest', rarity: 'Rarity', az: 'A–Z' } as Record<GarageSort, string>,
  view: 'View',
  grid: 'Grid',
  list: 'List',
  bin: (n: number) => `Recently deleted (${n})`,
  binTitle: 'Recently deleted',
  binNote: 'Deleted cards stay here for 3 days, then they are removed.',
  binEmpty: 'Nothing here.',
  restore: 'Restore',
  left: (ms: number) => {
    const h = Math.max(0, Math.floor(ms / 3600e3));
    return h >= 24 ? `${Math.floor(h / 24)}d ${h % 24}h left` : `${h}h ${Math.max(0, Math.floor((ms % 3600e3) / 60e3))}m left`;
  },
  back: 'Back',
} as const;

const SORT_KEY = 'apex.garageSort.v1';
const FAV_KEY = (uid: string) => `apex.favourites.v1.${uid || 'guest'}`;

const readSort = (): GarageSort => {
  try {
    const v = localStorage.getItem(SORT_KEY) as GarageSort | null;
    return v && GARAGE_SORTS.includes(v) ? v : 'newest';
  } catch {
    return 'newest';
  }
};

const readFavs = (uid: string): string[] => {
  try {
    const v = JSON.parse(localStorage.getItem(FAV_KEY(uid)) || '[]');
    return Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : [];
  } catch {
    return [];
  }
};

interface GaragePrefs {
  sort: GarageSort;
  sheetOpen: boolean;
  favUid: string | null;
  favourites: string[];
  setSort: (s: GarageSort) => void;
  openSheet: () => void;
  closeSheet: () => void;
  /** loads the account's favourites (call with the signed-in or guest id) */
  loadFavourites: (uid: string) => void;
  toggleFavourite: (uid: string, cardId: string) => void;
}

export const useGaragePrefs = create<GaragePrefs>((set, get) => ({
  sort: readSort(),
  sheetOpen: false,
  favUid: null,
  favourites: [],
  setSort: sort => {
    try {
      localStorage.setItem(SORT_KEY, sort);
    } catch {
      /* private mode: the choice lasts for this session */
    }
    set({ sort });
  },
  openSheet: () => set({ sheetOpen: true }),
  closeSheet: () => set({ sheetOpen: false }),
  loadFavourites: uid => {
    if (get().favUid === uid) return;
    set({ favUid: uid, favourites: readFavs(uid) });
  },
  toggleFavourite: (uid, cardId) => {
    const base = get().favUid === uid ? get().favourites : readFavs(uid);
    const next = base.includes(cardId) ? base.filter(x => x !== cardId) : [...base, cardId];
    try {
      localStorage.setItem(FAV_KEY(uid), JSON.stringify(next));
    } catch {
      /* kept for this session */
    }
    set({ favUid: uid, favourites: next });
  },
}));

export const openGarageSheet = () => useGaragePrefs.getState().openSheet();

const RANK: Record<string, number> = { mythic: 6, legendary: 5, epic: 4, rare: 3, uncommon: 2, common: 1 };
const time = (c: Pick<CarCard, 'createdAt'>) => {
  const t = Date.parse(String(c.createdAt || ''));
  return Number.isFinite(t) ? t : 0;
};

/** A new array in the chosen order (ties: newest first, then name). */
export function sortCards<T extends Pick<CarCard, 'make' | 'model' | 'rarity' | 'createdAt'>>(cards: T[], sort: GarageSort): T[] {
  const name = (c: T) => `${c.make || ''} ${c.model || ''}`.trim().toLowerCase();
  const byNew = (a: T, b: T) => time(b) - time(a) || name(a).localeCompare(name(b));
  const out = cards.slice();
  if (sort === 'newest') out.sort(byNew);
  else if (sort === 'oldest') out.sort((a, b) => time(a) - time(b) || name(a).localeCompare(name(b)));
  else if (sort === 'rarity') out.sort((a, b) => (RANK[String(b.rarity).toLowerCase()] || 0) - (RANK[String(a.rarity).toLowerCase()] || 0) || byNew(a, b));
  else out.sort((a, b) => name(a).localeCompare(name(b)) || byNew(a, b));
  return out;
}

export const isPendingDeletion = (c: Pick<CarCard, 'pendingDeletionUntil'>, now = Date.now()) =>
  !!c.pendingDeletionUntil && Date.parse(c.pendingDeletionUntil) > now;

/** Cards for the grid (not in the bin). */
export const activeCards = <T extends Pick<CarCard, 'pendingDeletionUntil'>>(cards: T[], now = Date.now()) => cards.filter(c => !isPendingDeletion(c, now));
/** Cards in the restore bin, the soonest to go first. */
export const binCards = <T extends Pick<CarCard, 'pendingDeletionUntil'>>(cards: T[], now = Date.now()) =>
  cards.filter(c => isPendingDeletion(c, now)).sort((a, b) => Date.parse(a.pendingDeletionUntil!) - Date.parse(b.pendingDeletionUntil!));
