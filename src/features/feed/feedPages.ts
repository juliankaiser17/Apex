/**
 * The Home feed's paging and its Friends tab (navigation map, D54). The protected store loads only the newest 30
 * posts and replaces the whole list on every refresh; this module adds:
 * - older pages (20 at a time, before the oldest post shown) for "For you";
 * - your accepted friends' posts for "Friends" (newest 20, then older pages);
 * and keeps everything it added after a store refresh (feedSync calls keepPagedPosts). All posts live in the store's
 * `feedPosts`, so likes, captions (likes.ts), deletes and shares work the same on both tabs.
 * Reads only: `posts` with the same columns as the store's own query.
 */
import { create } from 'zustand';
import { isValidUuid, supabase } from '../../lib/supabase';
import { useApexStore } from '../../store/useApexStore';
import type { FeedPost } from '../../types/apex';
import { fetchFriendIds } from '../friends/friendsData';

export const PAGE_SIZE = 20;
// The author join names its foreign key: posts also reach profiles through post_likes / post_comments, and an
// unnamed `profiles ( … )` makes the server answer 300 (PGRST201) with no posts. The result key stays `profiles`.
export const POST_AUTHOR = 'profiles!posts_user_id_fkey ( id, username, avatar_url, level )';
const COLUMNS = `id, caption, likes_count, comments_count, created_at, media_type, media_url, thumbnail_url,
  ${POST_AUTHOR}, garage ( * )`;
const LEGACY_COLUMNS = `id, caption, likes_count, comments_count, created_at, ${POST_AUTHOR}, garage ( * )`;

/** The two lists read from the server. */
export type FeedSource = 'forYou' | 'friends';
/** The tabs on Home, in order (D67). Cards and Photos show the For-you list, one kind of post only. */
export const FEED_TABS = ['forYou', 'friends', 'cards', 'photos'] as const;
export type FeedTab = (typeof FEED_TABS)[number];
export const sourceOf = (tab: FeedTab): FeedSource => (tab === 'friends' ? 'friends' : 'forYou');
type LoadState = 'idle' | 'loading' | 'error' | 'end';

interface FeedPagesState {
  tab: FeedTab;
  forYou: LoadState;
  friends: LoadState;
  /** null until the friend list has been read (guests: []). */
  friendIds: string[] | null;
}

export const useFeedPages = create<FeedPagesState>(() => ({ tab: 'forYou', forYou: 'idle', friends: 'idle', friendIds: null }));

export const feedCopy = {
  tab: { forYou: 'All', friends: 'Friends', cards: 'Cards', photos: 'Photos' } satisfies Record<FeedTab, string>,
  tabs: 'Feed',
  share: 'Share a spot',
  shareLabel: 'Share a spot: post a photo or a card',
  caughtUp: "You're all caught up",
  first: 'Loading posts',
  more: 'Loading more posts',
  older: 'Load older posts',
  retry: 'Could not load more posts.',
  retryButton: 'Try again',
  friendsEmpty: 'No posts from your friends yet.',
  friendsEmptyGuest: 'Sign in to see posts from your friends.',
  findFriends: 'Find friends',
  scan: 'Scan a car',
  emptyTitle: 'No spots yet',
  emptyText: 'Scan a car or add friends to fill your feed.',
  cardsEmpty: 'No cards yet',
  cardsEmptyText: 'Scan a car and share its card here.',
  photosEmpty: 'No photos yet',
  photosEmptyText: 'Post a photo or a video of a car you saw.',
  deleteFailed: 'Could not delete the post. Check your connection and try again.',
} as const;

/** Posts this module added; put back after the store replaces the list. */
const added = new Map<string, FeedPost>();
/** Posts only the Friends pages brought in: older than the For-you list reaches, so not its paging cursor. */
const friendsOnly = new Set<string>();

// The same mapping as the store's fetchFeedPosts (protected), plus the caption, which the store does not copy.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
function mapRow(p: any): FeedPost {
  const g = p.garage;
  return {
    id: p.id,
    user: {
      id: p.profiles?.id || 'unknown',
      username: p.profiles?.username || 'unknown',
      avatarUrl: p.profiles?.avatar_url || '',
      level: p.profiles?.level || 1,
    },
    mediaType: p.media_type || 'image',
    mediaUrl: p.media_url || g?.image_url,
    thumbnailUrl: p.thumbnail_url || g?.image_url,
    caption: p.caption || undefined,
    card: g
      ? {
          id: g.id || 'unknown',
          cardNumber: g.card_number || '#APX-UNKNOWN',
          make: g.make || 'Unknown',
          model: g.model || 'Unknown',
          yearEstimate: g.year_estimate || 'Unknown',
          color: g.color || 'Unknown',
          rarity: g.rarity || 'common',
          rarityScore: 50,
          imageUrl: g.image_url || '',
          city: g.city || 'Unknown',
          country: g.country || 'Unknown',
          latApprox: g.latitude || 0,
          lngApprox: g.longitude || 0,
          horsepower: g.horsepower || 0,
          topSpeedKmH: g.top_speed_kmh || 0,
          xpEarned: g.xp_earned || 0,
          isMinted: g.is_minted || false,
          createdAt: g.scanned_at || new Date().toISOString(),
          bodyStyle: 'Coupe',
          originCountry: 'Unknown',
          interestingFact: p.caption || 'No fact provided.',
          briefHistory: '',
          modsDetected: [],
          marketValueLowUsd: 0,
          marketValueHighUsd: 0,
          scanValidated: true,
          isPublic: true,
          huntTriggered: false,
          privacyLevel: 'public_blurred',
          aiConfidence: 0.99,
        }
      : undefined,
    likesCount: p.likes_count || 0,
    commentsCount: p.comments_count || 0,
    isLiked: false,
    createdAt: p.created_at,
  } as FeedPost;
}

const time = (p: FeedPost) => {
  const t = Date.parse(String(p.createdAt));
  return Number.isFinite(t) ? t : Number.MAX_SAFE_INTEGER; // phone-only posts ("Just now") stay on top
};

/** Merge posts into the store's list: no duplicates, newest first. */
function mergeIntoStore(rows: FeedPost[]): void {
  if (!rows.length) return;
  for (const r of rows) added.set(r.id, r);
  const cur = useApexStore.getState().feedPosts;
  const have = new Set(cur.map(p => p.id));
  const fresh = rows.filter(r => !have.has(r.id));
  if (!fresh.length) return;
  const feedPosts = [...cur, ...fresh].sort((a, b) => time(b) - time(a));
  useApexStore.setState({ feedPosts });
}

/** After a store refresh replaced the list: put back the posts this module had added (still on the server). */
export function keepPagedPosts(): void {
  if (!added.size) return;
  const cur = useApexStore.getState().feedPosts;
  const have = new Set(cur.map(p => p.id));
  const back = [...added.values()].filter(p => !have.has(p.id));
  if (!back.length) return;
  useApexStore.setState({ feedPosts: [...cur, ...back].sort((a, b) => time(b) - time(a)) });
}

/** Forget a deleted post (deletePost.ts removes it from the store). */
export function forgetPost(id: string): void {
  added.delete(id);
  friendsOnly.delete(id);
}

async function readPosts(filter: { before?: string; authors?: string[] }): Promise<FeedPost[] | null> {
  const build = (cols: string) => {
    let q = supabase.from('posts').select(cols).order('created_at', { ascending: false }).limit(PAGE_SIZE);
    if (filter.before) q = q.lt('created_at', filter.before);
    if (filter.authors) q = q.in('user_id', filter.authors);
    return q;
  };
  let res = await build(COLUMNS);
  if (res.error && /media_type|column/.test(res.error.message || '')) res = await build(LEGACY_COLUMNS);
  if (res.error || !Array.isArray(res.data)) return null;
  return res.data.map(mapRow);
}

function oldest(posts: FeedPost[]): string | undefined {
  let min: string | undefined;
  for (const p of posts) {
    if (!isValidUuid(p.id)) continue;
    const t = Date.parse(String(p.createdAt));
    if (Number.isFinite(t) && (!min || t < Date.parse(min))) min = new Date(t).toISOString();
  }
  return min;
}

/** The friend ids for the Friends tab (read once per account). */
export async function loadFriendIds(): Promise<string[]> {
  const known = useFeedPages.getState().friendIds;
  if (known) return known;
  const me = useApexStore.getState().user?.id;
  const ids = isValidUuid(me) ? await fetchFriendIds(me).catch(() => [] as string[]) : [];
  useFeedPages.setState({ friendIds: ids });
  return ids;
}

/** The next page of a list. Called by the end-of-list sentinel; does nothing while loading or at the end. */
export async function loadMore(tab: FeedSource): Promise<void> {
  const st = useFeedPages.getState();
  if (st[tab] === 'loading' || st[tab] === 'end') return;
  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    useFeedPages.setState({ [tab]: 'error' } as Partial<FeedPagesState>);
    return;
  }
  useFeedPages.setState({ [tab]: 'loading' } as Partial<FeedPagesState>);
  const all = useApexStore.getState().feedPosts;
  let rows: FeedPost[] | null;
  if (tab === 'friends') {
    const ids = await loadFriendIds();
    if (!ids.length) {
      useFeedPages.setState({ friends: 'end' });
      return;
    }
    const set = new Set(ids);
    rows = await readPosts({ authors: ids, before: oldest(all.filter(p => set.has(p.user.id))) });
  } else {
    rows = await readPosts({ before: oldest(all.filter(p => !friendsOnly.has(p.id))) });
  }
  if (!rows) {
    useFeedPages.setState({ [tab]: 'error' } as Partial<FeedPagesState>);
    return;
  }
  const have = new Set(all.map(p => p.id));
  for (const r of rows) {
    if (tab === 'friends' && !have.has(r.id)) friendsOnly.add(r.id);
    else if (tab === 'forYou') friendsOnly.delete(r.id);
  }
  mergeIntoStore(rows);
  useFeedPages.setState({ [tab]: rows.length < PAGE_SIZE ? 'end' : 'idle' } as Partial<FeedPagesState>);
}

export function setFeedTab(tab: FeedTab): void {
  useFeedPages.setState({ tab });
}

/** A new account: start over. */
export function resetFeedPages(): void {
  added.clear();
  friendsOnly.clear();
  useFeedPages.setState({ forYou: 'idle', friends: 'idle', friendIds: null });
}
