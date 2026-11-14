/**
 * Copy and helpers for the new Notifications & hunts drawer (fix brief F03, main prompt 8.6, png/Notifications.png).
 * Real data only: live hunts come from the store's `activeHunts`; everything else from the local `notifications` store
 * (OPEN_QUESTIONS #2: there is no notifications table). Mockup data (usernames, thumbnails, Follow back) is sample data.
 */
import type { Hunt, NotificationItem, RarityTier } from '../../types/apex';

export type NotifTab = 'all' | 'hunts' | 'community';

export const notifCopy = {
  title: 'Notifications',
  newCount: (n: number) => `${n} new`,
  markAllRead: 'Mark all read',
  tabs: [
    { value: 'all' as NotifTab, label: 'All' },
    { value: 'hunts' as NotifTab, label: 'Hunts' },
    { value: 'community' as NotifTab, label: 'Community' },
  ],
  tabsLabel: 'Notification filter',
  liveHunts: 'Live hunts',
  community: 'Community',
  huntOpen: 'Hunt open',
  left: 'left',
  join: 'Join',
  joinLabel: (car: string) => `Join the hunt for ${car}`,
  tierHunt: (tier: string) => `${tier} hunt`,
  hunt: 'Hunt',
  clearAll: 'Clear all',
  empty: {
    all: 'No notifications yet.',
    hunts: 'No live hunts right now.',
    community: 'Nothing from the community yet.',
  } as Record<NotifTab, string>,
  close: 'Close notifications',
} as const;

const TIER_NAMES: Record<RarityTier, string> = {
  common: 'Common',
  uncommon: 'Uncommon',
  rare: 'Rare',
  epic: 'Epic',
  legendary: 'Legendary',
  mythic: 'Mythic',
};

export function tierName(tier: RarityTier | undefined): string {
  return (tier && TIER_NAMES[tier]) || notifCopy.hunt;
}

/** "MM:SS" from milliseconds left (never negative). */
export function formatCountdown(msLeft: number): string {
  const s = Math.max(0, Math.floor(msLeft / 1000));
  const m = Math.floor(s / 60);
  return `${String(m).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`;
}

const hasCoords = (lat?: number, lng?: number) => typeof lat === 'number' && typeof lng === 'number' && lat !== 0 && lng !== 0;

/** Great-circle distance in km, or null when either position is unknown (then no distance is shown). */
export function distanceKm(fromLat?: number, fromLng?: number, toLat?: number, toLng?: number): number | null {
  if (!hasCoords(fromLat, fromLng) || !hasCoords(toLat, toLng)) return null;
  const rad = (d: number) => (d * Math.PI) / 180;
  const dLat = rad(toLat! - fromLat!);
  const dLng = rad(toLng! - fromLng!);
  const a = Math.sin(dLat / 2) ** 2 + Math.cos(rad(fromLat!)) * Math.cos(rad(toLat!)) * Math.sin(dLng / 2) ** 2;
  return 6371 * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

export function formatKm(km: number): string {
  return `${km < 10 ? km.toFixed(1) : Math.round(km)} km`;
}

/** Live = active and not yet expired. */
export function liveHunts(hunts: Hunt[], now: number): Hunt[] {
  return hunts.filter(h => h.status === 'active' && Date.parse(h.expiresAt) > now);
}

/** Hunt notifications that are not backed by a live hunt keep the old drawer's behaviour (shown as hunt cards). */
export function orphanHuntNotifications(notifications: NotificationItem[], live: Hunt[]): NotificationItem[] {
  const ids = new Set(live.map(h => h.id));
  return notifications.filter(n => n.type === 'hunt' && !(n.huntId && ids.has(n.huntId)));
}
