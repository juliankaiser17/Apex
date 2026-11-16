/**
 * Data and copy for the new Profile screen (fix brief F10; png/Profile.png). Real values only (DECISIONS D9):
 * - level and XP from the app's own level table (`getProgressToNextLevel`);
 * - Spots from `computeAuthoritativeStats`, Garage = the cards in the garage, Streak = the running streak;
 * - Followers only when the count could be read for a signed-in account (the store keeps none);
 * - rarest cards = the three highest tiers in the garage; badges = the unlocked ones; posts = the user's own.
 */
import { isValidUuid, supabase } from '../../lib/supabase';
import type { Badge, CarCard, FeedPost, LeaderboardEntry, UserProfile } from '../../types/apex';
import { getProgressToNextLevel } from '../../utils/mastery';
import { getAuthoritativeStreak } from '../../utils/streak';
import { computeAuthoritativeStats, normalizeRarityTier } from '../../utils/userStats';
import type { RarityTier } from '../../ui/tokens';
import { DRIVER_TITLES } from '../settings/settingsData';

export const profileCopy = {
  screen: 'Your profile',
  settings: 'Settings',
  share: 'Share profile',
  level: (n: number) => `Level ${n}`,
  xp: (cur: number, max: number) => `${cur.toLocaleString('en-US')} / ${max.toLocaleString('en-US')} XP`,
  maxLevel: 'Max level',
  dreamCar: 'Dream car',
  spots: 'Spots',
  garage: 'Garage',
  streak: 'Streak',
  followers: 'Followers',
  editProfile: 'Edit profile',
  rank: (n: number | null) => (n ? `Rank · #${n.toLocaleString('en-US')}` : 'Rank'),
  rarest: 'Rarest cards',
  toGarage: 'Garage →',
  noCards: 'No cards yet. Scan a car to start your garage.',
  badges: 'Badges',
  noBadges: 'No badges yet.',
  allBadges: 'All badges',
  moreBadges: (n: number) => `+${n} more`,
  posts: (n: number) => `Posts · ${n.toLocaleString('en-US')}`,
  noPosts: 'No posts yet.',
  openPost: (caption?: string) => (caption ? `Open post: ${caption}` : 'Open post'),
  openCard: (name: string, tier: string) => `${name}, ${tier}. Open card`,
  video: 'Video',
  unavailable: 'Unavailable',
} as const;

/** Chips shown before the "+N more" chip. */
export const BADGE_PREVIEW = 6;

const TIER_WEIGHT: Record<RarityTier, number> = { mythic: 6, legendary: 5, epic: 4, rare: 3, uncommon: 2, common: 1 };

export interface ProfileStat {
  key: 'spots' | 'garage' | 'streak';
  label: string;
  value: string;
  accent?: boolean;
}

export interface ProfileView {
  handle: string;
  initial: string;
  avatarUrl: string | null;
  title: string;
  /** What the user wrote about themselves (D10): null when not set, and then not shown. */
  displayName: string | null;
  bio: string | null;
  dreamCar: string | null;
  level: number;
  /** 0..1 */
  progress: number;
  xpText: string;
  stats: ProfileStat[];
  /** The user's position in the app's leaderboard, when it lists them. */
  rank: number | null;
  rarest: CarCard[];
  unlockedBadges: Badge[];
  posts: FeedPost[];
}

/** The old Customize window stores this when the name field is left empty; it is not something the user wrote. */
const EMPTY_NAME_FILL = 'apex spotter';

/** Display name, only when the user set one that says more than the @handle already does. */
export function writtenDisplayName(user: Pick<UserProfile, 'displayName' | 'username'>): string | null {
  const name = (user.displayName || '').trim();
  const handle = (user.username || '').replace(/^@/, '').trim().toLowerCase();
  if (!name || name.toLowerCase() === handle || name.toLowerCase() === EMPTY_NAME_FILL) return null;
  return name;
}

/** "Brand Model". The old window can store the brand inside the car name too; it is not repeated. */
export function writtenDreamCar(user: Pick<UserProfile, 'favoriteCar' | 'favoriteBrand'>): string | null {
  const car = (user.favoriteCar || '').trim();
  const brand = (user.favoriteBrand || '').trim();
  if (!car) return brand || null;
  return brand && !car.toLowerCase().startsWith(brand.toLowerCase()) ? `${brand} ${car}` : car;
}

export function tierOf(card: CarCard): RarityTier {
  return normalizeRarityTier(card.rarity) as RarityTier;
}

/** The three highest-tier cards; ties go to the higher rarity score, then the newer card. */
export function rarestCards(garage: CarCard[], count = 3): CarCard[] {
  return [...garage]
    .sort(
      (a, b) =>
        TIER_WEIGHT[tierOf(b)] - TIER_WEIGHT[tierOf(a)] ||
        (b.rarityScore || 0) - (a.rarityScore || 0) ||
        String(b.createdAt || '').localeCompare(String(a.createdAt || '')),
    )
    .slice(0, count);
}

export function ownPosts(feedPosts: FeedPost[], user: Pick<UserProfile, 'id' | 'username'>): FeedPost[] {
  const name = (user.username || '').toLowerCase();
  return (feedPosts || []).filter(p => (!!user.id && p.user?.id === user.id) || (!!name && (p.user?.username || '').toLowerCase() === name));
}

export function postThumb(post: FeedPost): string | undefined {
  return post.mediaType === 'video' ? post.thumbnailUrl || post.mediaUrl : post.mediaUrl || post.card?.imageUrl;
}

export function buildProfileView(input: {
  user: UserProfile;
  garage: CarCard[];
  badges: Badge[];
  feedPosts: FeedPost[];
  leaderboards: LeaderboardEntry[];
  now?: Date;
}): ProfileView {
  const { user, garage, badges, feedPosts, leaderboards } = input;
  const mastery = getProgressToNextLevel(user.level, user.xp);
  const stats = computeAuthoritativeStats(garage, badges, user);
  const streakInfo = getAuthoritativeStreak(user.streakDays || 0, user.streakLastAt ?? null, input.now ?? new Date());
  // Same rule as the streak sheet (D7): running if claimed today or yesterday, otherwise 0.
  const streak = streakInfo.isClaimedToday || streakInfo.diffDays === 1 ? streakInfo.currentStreak : 0;
  const me = (leaderboards || []).find(e => e.isUser);
  const handle = (user.username || '').replace(/^@/, '');

  return {
    handle,
    initial: (user.displayName || handle || '?').charAt(0),
    avatarUrl: user.avatarUrl || null,
    title: user.driverTitle || DRIVER_TITLES[0],
    displayName: writtenDisplayName(user),
    bio: (user.bio || '').trim() || null,
    dreamCar: writtenDreamCar(user),
    level: mastery.level,
    progress: mastery.percentage / 100,
    xpText: mastery.isMaxLevel ? profileCopy.maxLevel : profileCopy.xp(mastery.currentXp, mastery.requiredXp),
    stats: [
      { key: 'spots', label: profileCopy.spots, value: stats.totalCarsSpotted.toLocaleString('en-US') },
      { key: 'garage', label: profileCopy.garage, value: garage.length.toLocaleString('en-US') },
      { key: 'streak', label: profileCopy.streak, value: `${streak}d`, accent: true },
    ],
    rank: me && me.rank > 0 ? me.rank : null,
    rarest: rarestCards(garage),
    unlockedBadges: badges.filter(b => b.isUnlocked),
    posts: ownPosts(feedPosts, user),
  };
}

/**
 * Followers of a signed-in account, read from the existing `follows` table (count only, no rows).
 * Returns null when it cannot be known (guest, offline, error): the tile is then not shown.
 */
export async function fetchFollowerCount(userId: string | undefined): Promise<number | null> {
  if (!userId || !isValidUuid(userId)) return null;
  try {
    const { count, error } = await supabase.from('follows').select('follower_id', { count: 'exact', head: true }).eq('following_id', userId);
    return error || typeof count !== 'number' ? null : count;
  } catch {
    return null;
  }
}
