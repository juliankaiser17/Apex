/**
 * Data for another user's Profile (work queue item 4b; fix brief F10; DECISIONS D13, D53). Moved out of the old
 * `PublicProfileModal` with the same tables and actions, minus its invented values:
 * - profile: get_public_profile(uid) (D53; the server applies blocks and the owner's privacy: level / XP / spots only
 *   when the collection is visible; rank and rank points always). The id comes from the uuid or from the username
 *   (public id / username / created_at columns). null from the server → "not found" (also when blocked); a failed
 *   read → "error" with Retry. Without the RPC (older database) the old direct read of public columns is used;
 * - cards: the user's latest `garage` rows (count = all their rows); unknown fields stay empty, never defaulted;
 * - posts: the user's own `posts`; followers: `follows` count (same helper as your own Profile);
 * - follow (`follows`) and friend request (`friend_requests`) state and actions, with the same realtime channel.
 * Sample users without a uuid (the app's offline leaderboard) are not looked up by id; by username they are
 * "not found" unless a real profile has that name.
 */
import { getTotalXpProgress } from '../progress/totalXp';
import { useCallback, useEffect, useRef, useState } from 'react';
import { isValidUuid, supabase } from '../../lib/supabase';
import type { CarCard, FeedPost } from '../../types/apex';
import type { ProfileVisibility, RankName, RankTier } from '../../types/dbUpdate1';
import { fetchFollowerCount, profileCopy, rarestCards } from './profileData';
import { RANK_NAMES } from '../rank/rankMath';

export type FriendStatus = 'none' | 'pending_sent' | 'pending_received' | 'friends';

export interface PublicProfile {
  id: string;
  handle: string;
  /** Only when it says more than the @handle (D10 rule). */
  displayName: string | null;
  avatarUrl: string | null;
  /** null when the owner keeps the collection private (the server sends no level / XP / spots then) */
  level: number | null;
  progress: number;
  xpText: string;
  totalSpots: number | null;
  /** "Mon YYYY", or null when unknown. */
  joined: string | null;
  rank: RankName | null;
  tier: RankTier | null;
  points: number;
  visibility: ProfileVisibility;
  /** false: the owner's collection is private to this viewer (no stats, cards or tiles) */
  collectionVisible: boolean;
}

export interface PublicProfileTarget {
  userId?: string | null;
  username?: string | null;
}

/** Latest cards read for the rarest row (the count tile uses the exact total). */
export const PUBLIC_CARD_SAMPLE = 60;
/** The garage columns a public card is built from (toPublicCard). */
export const PUBLIC_CARD_COLUMNS = 'id, make, model, rarity, image_url, card_number, year_estimate, year, color, body_style, horsepower, top_speed_kmh, xp_earned, confidence, city, country, scanned_at';
export const PUBLIC_POST_LIMIT = 60;

export const publicCopy = {
  back: 'Back',
  moderation: 'Report or block',
  follow: 'Follow',
  following: 'Following',
  message: 'Message',
  addFriend: 'Add friend',
  requestSent: 'Request sent · Cancel',
  accept: 'Accept friend request',
  friends: 'Friends',
  removeFriend: (h: string) => `Remove @${h} from your friends?`,
  joined: (d: string) => `Joined ${d}`,
  notFoundTitle: 'Profile not found',
  notFound: 'This profile does not exist or has been removed.',
  privateCollection: 'This collection is private.',
  friendsCollection: 'Only friends can see this collection.',
  errorTitle: 'Could not load this profile',
  error: 'Check your connection and try again.',
  retry: 'Retry',
  noCards: 'No cards yet.',
  signInToFollow: 'Sign in to follow and message spotters.',
} as const;

type Row = Record<string, unknown>;
const str = (v: unknown) => (typeof v === 'string' ? v.trim() : '');
const num = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) ? v : 0);

export function toPublicProfile(row: Row): PublicProfile {
  const handle = str(row.username).replace(/^@/, '');
  const name = str(row.display_name);
  const created = str(row.created_at) ? new Date(str(row.created_at)) : null;
  // get_public_profile() sends collection_visible; the old direct read has no such field (then: visible)
  const collectionVisible = row.collection_visible !== false;
  const hasXp = collectionVisible && typeof row.xp === 'number';
  const mastery = getTotalXpProgress(num(row.xp)); // D42: total XP
  const vis = str(row.profile_visibility);
  return {
    id: str(row.id),
    handle,
    displayName: name && name.toLowerCase() !== handle.toLowerCase() && name.toLowerCase() !== 'apex spotter' ? name : null,
    avatarUrl: str(row.avatar_url) || null,
    level: hasXp ? mastery.level : null,
    progress: hasXp ? mastery.percentage / 100 : 0,
    xpText: !hasXp ? '' : mastery.isMaxLevel ? profileCopy.maxLevel : profileCopy.xp(mastery.currentXp, mastery.requiredXp),
    totalSpots: collectionVisible && typeof row.total_spots === 'number' ? num(row.total_spots) : null,
    joined: created && !Number.isNaN(created.getTime()) ? created.toLocaleDateString('en-US', { year: 'numeric', month: 'short' }) : null,
    rank: typeof row.rank === 'string' && (RANK_NAMES as readonly string[]).includes(row.rank) ? (row.rank as RankName) : null,
    tier: row.rank_tier === 1 || row.rank_tier === 2 || row.rank_tier === 3 ? (row.rank_tier as RankTier) : null,
    points: Math.max(0, Math.floor(num(row.rank_points))),
    visibility: vis === 'friends' || vis === 'private' ? vis : 'public',
    collectionVisible,
  };
}

/** A `garage` row as a card. Unknown values stay empty or 0; nothing is invented (B-1). */
export function toPublicCard(c: Row): CarCard {
  return {
    id: str(c.id),
    cardNumber: str(c.card_number),
    make: str(c.make),
    model: str(c.model),
    yearEstimate: str(c.year_estimate) || (c.year ? String(c.year) : ''),
    color: str(c.color),
    bodyStyle: str(c.body_style),
    rarity: (str(c.rarity) || 'common') as CarCard['rarity'],
    rarityScore: 0,
    topSpeedKmH: num(c.top_speed_kmh) || undefined,
    horsepower: num(c.horsepower) || undefined,
    originCountry: '',
    interestingFact: '',
    briefHistory: '',
    modsDetected: [],
    imageUrl: str(c.image_url),
    latApprox: 0,
    lngApprox: 0,
    city: str(c.city),
    country: str(c.country),
    xpEarned: num(c.xp_earned),
    scanValidated: true,
    isPublic: true,
    huntTriggered: false,
    privacyLevel: 'public_blurred',
    aiConfidence: num(c.confidence),
    createdAt: str(c.scanned_at),
    marketValueLowUsd: 0,
    marketValueHighUsd: 0,
  } as CarCard;
}

export function toPublicPost(p: Row, profile: PublicProfile): FeedPost {
  const card = (p.garage as Row | null) ?? null;
  return {
    id: str(p.id),
    user: { id: profile.id, username: profile.handle, avatarUrl: profile.avatarUrl ?? '', level: profile.level ?? 1 },
    mediaType: str(p.media_type) === 'video' ? 'video' : 'image',
    mediaUrl: str(p.media_url) || str(card?.image_url),
    thumbnailUrl: str(p.thumbnail_url) || str(card?.image_url) || undefined,
    caption: str(p.caption),
    likesCount: num(p.likes_count),
    commentsCount: num(p.comments_count),
    isLiked: false,
    createdAt: str(p.created_at),
  } as FeedPost;
}

export interface PublicProfileState {
  status: 'loading' | 'ready' | 'notFound' | 'error';
  profile: PublicProfile | null;
  rarest: CarCard[];
  cardCount: number | null;
  posts: FeedPost[] | null;
  followers: number | null;
  following: boolean;
  friend: FriendStatus;
  busy: boolean;
}

const INITIAL: PublicProfileState = { status: 'loading', profile: null, rarest: [], cardCount: null, posts: null, followers: null, following: false, friend: 'none', busy: false };
/** The old direct read (public columns), for a database without get_public_profile(). */
const PROFILE_COLUMNS = 'id, username, display_name, avatar_url, level, xp, total_spots, created_at, rank, rank_tier, rank_points';

const isMissingRpc = (e: { code?: string; message?: string } | null) =>
  !!e && (e.code === 'PGRST202' || e.code === '42883' || /could not find the function|does not exist/i.test(e.message ?? ''));

async function readProfile(target: PublicProfileTarget): Promise<Row | null> {
  const clean = str(target.username).replace(/^@/, '');
  const byId = target.userId && isValidUuid(target.userId);
  if (!byId && !clean) return null;
  // the id (and join date) from public columns
  const idq = supabase.from('profiles').select('id, created_at');
  const idRes = byId ? await idq.eq('id', target.userId as string).maybeSingle() : await idq.ilike('username', clean).maybeSingle();
  if (idRes.error) throw idRes.error;
  const base = (idRes.data as Row | null) ?? null;
  if (!base) return null;
  const rpc = await supabase.rpc('get_public_profile', { p_user: str(base.id) });
  if (!rpc.error) {
    const row = rpc.data as Row | null;
    return row && typeof row === 'object' ? { ...row, created_at: base.created_at } : null; // null: missing or blocked
  }
  if (!isMissingRpc(rpc.error)) throw rpc.error;
  const old = await supabase.from('profiles').select(PROFILE_COLUMNS).eq('id', str(base.id)).maybeSingle();
  if (old.error) throw old.error;
  return (old.data as Row | null) ?? null;
}

async function readPosts(id: string): Promise<Row[] | null> {
  const full = await supabase.from('posts').select('id, caption, likes_count, comments_count, created_at, media_type, media_url, thumbnail_url, garage ( image_url )').eq('user_id', id).order('created_at', { ascending: false }).limit(PUBLIC_POST_LIMIT);
  if (!full.error) return (full.data as Row[]) ?? [];
  // databases without the media columns (same fallback as the store's feed)
  const legacy = await supabase.from('posts').select('id, caption, likes_count, comments_count, created_at, garage ( image_url )').eq('user_id', id).order('created_at', { ascending: false }).limit(PUBLIC_POST_LIMIT);
  return legacy.error ? null : ((legacy.data as Row[]) ?? []);
}

async function readRelationship(me: string, them: string): Promise<{ following: boolean; friend: FriendStatus; pendingId: string | null }> {
  const [f, r] = await Promise.all([
    supabase.from('follows').select('follower_id').eq('follower_id', me).eq('following_id', them).maybeSingle(),
    supabase.from('friend_requests').select('id, sender_id, receiver_id, status').or(`and(sender_id.eq.${me},receiver_id.eq.${them}),and(sender_id.eq.${them},receiver_id.eq.${me})`),
  ]);
  const rows = (r.data as Row[] | null) ?? [];
  const pending = rows.find(x => x.status === 'pending');
  const friend: FriendStatus = rows.some(x => x.status === 'accepted') ? 'friends' : pending ? (pending.sender_id === me ? 'pending_sent' : 'pending_received') : 'none';
  return { following: Boolean(f.data), friend, pendingId: pending ? str(pending.id) : null };
}

/**
 * Loads another user's profile and owns the follow / friend actions. `meId` is the signed-in user's id (actions are
 * only offered for a uuid on both sides, as before). `confirm` asks before removing a friend.
 */
export function usePublicProfile(target: PublicProfileTarget, meId: string | undefined, confirm: (text: string) => boolean) {
  const [state, setState] = useState<PublicProfileState>(INITIAL);
  const [attempt, setAttempt] = useState(0);
  const pendingId = useRef<string | null>(null);
  const patch = useCallback((p: Partial<PublicProfileState>) => setState(s => ({ ...s, ...p })), []);
  const key = `${target.userId ?? ''}|${target.username ?? ''}`;

  useEffect(() => {
    let alive = true;
    setState(INITIAL);
    pendingId.current = null;
    (async () => {
      let row: Row | null;
      try {
        row = await readProfile(target);
      } catch {
        if (alive) patch({ status: 'error' });
        return;
      }
      if (!alive) return;
      if (!row) return patch({ status: 'notFound' });
      const profile = toPublicProfile(row);
      patch({ status: 'ready', profile });
      const them = profile.id;
      const showCards = profile.collectionVisible;
      const [cards, posts, followers, rel] = await Promise.all([
        !showCards ? Promise.resolve(null) : supabase.from('garage').select(PUBLIC_CARD_COLUMNS, { count: 'exact' }).eq('user_id', them).order('scanned_at', { ascending: false }).limit(PUBLIC_CARD_SAMPLE).then(r => r, () => null),
        readPosts(them).catch(() => null),
        fetchFollowerCount(them),
        meId && isValidUuid(meId) && isValidUuid(them) && meId !== them ? readRelationship(meId, them).catch(() => null) : Promise.resolve(null),
      ]);
      if (!alive) return;
      const cardRows = cards && !cards.error ? ((cards.data as Row[]) ?? []) : null;
      pendingId.current = rel?.pendingId ?? null;
      patch({
        rarest: cardRows ? rarestCards(cardRows.map(toPublicCard)) : [],
        cardCount: cardRows ? (typeof cards?.count === 'number' ? cards.count : cardRows.length) : null,
        posts: posts ? posts.map(p => toPublicPost(p, profile)) : null,
        followers,
        following: rel?.following ?? false,
        friend: rel?.friend ?? 'none',
      });
    })();
    return () => {
      alive = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- `key` stands for the target
  }, [key, meId, attempt, patch]);

  const them = state.profile?.id;
  const canAct = Boolean(meId && them && isValidUuid(meId) && isValidUuid(them) && meId !== them);

  // Live updates for the friend request and follow rows between the two users (as in the old modal).
  useEffect(() => {
    if (!canAct || !meId || !them) return;
    const channel = supabase
      .channel(`profile_rel_${them}_${meId}`)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'friend_requests' }, payload => {
        const row = (payload.new || payload.old) as Row | undefined;
        if (!row) return;
        const related = (row.sender_id === meId && row.receiver_id === them) || (row.sender_id === them && row.receiver_id === meId);
        if (!related) return;
        if (payload.eventType === 'DELETE') {
          pendingId.current = null;
          patch({ friend: 'none' });
        } else if (row.status === 'accepted') {
          pendingId.current = null;
          patch({ friend: 'friends' });
        } else if (row.status === 'pending') {
          pendingId.current = str(row.id);
          patch({ friend: row.sender_id === meId ? 'pending_sent' : 'pending_received' });
        }
      })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'follows', filter: `follower_id=eq.${meId}` }, payload => {
        const row = (payload.new || payload.old) as Row | undefined;
        if (row && row.following_id === them) patch({ following: payload.eventType !== 'DELETE' });
      })
      .subscribe();
    return () => {
      void supabase.removeChannel(channel);
    };
  }, [canAct, meId, them, patch]);

  const busyRef = useRef(false);
  const run = useCallback(
    async (fn: () => Promise<void>) => {
      if (busyRef.current) return;
      busyRef.current = true;
      patch({ busy: true });
      try {
        await fn();
      } finally {
        busyRef.current = false;
        patch({ busy: false });
      }
    },
    [patch],
  );

  /** Follow / unfollow; shown at once, put back if the write fails. */
  const toggleFollow = useCallback(
    () =>
      run(async () => {
        if (!canAct || !meId || !them) return;
        const was = state.following;
        patch({ following: !was });
        const res = was ? await supabase.from('follows').delete().eq('follower_id', meId).eq('following_id', them) : await supabase.from('follows').insert([{ follower_id: meId, following_id: them }]);
        if (res.error) patch({ following: was });
      }),
    [run, canAct, meId, them, state.following, patch],
  );

  /** Send, cancel or accept a friend request, or remove a friend (asks first). Put back if the write fails. */
  const friendAction = useCallback(
    () =>
      run(async () => {
        if (!canAct || !meId || !them || !state.profile) return;
        const was = state.friend;
        if (was === 'none') {
          patch({ friend: 'pending_sent' });
          const { data, error } = await supabase.from('friend_requests').insert([{ sender_id: meId, receiver_id: them, status: 'pending' }]).select('id').single();
          if (error) return patch({ friend: was });
          pendingId.current = str((data as Row | null)?.id) || null;
        } else if (was === 'pending_received' && pendingId.current) {
          patch({ friend: 'friends' });
          const { error } = await supabase.from('friend_requests').update({ status: 'accepted', updated_at: new Date().toISOString() }).eq('id', pendingId.current);
          if (error) return patch({ friend: was });
        } else if (was === 'pending_sent' && pendingId.current) {
          patch({ friend: 'none' });
          const { error } = await supabase.from('friend_requests').delete().eq('id', pendingId.current);
          if (error) return patch({ friend: was });
          pendingId.current = null;
        } else if (was === 'friends') {
          if (!confirm(publicCopy.removeFriend(state.profile.handle))) return;
          patch({ friend: 'none' });
          const { error } = await supabase.from('friend_requests').delete().or(`and(sender_id.eq.${meId},receiver_id.eq.${them}),and(sender_id.eq.${them},receiver_id.eq.${meId})`);
          if (error) patch({ friend: was });
        }
      }),
    [run, canAct, meId, them, state.friend, state.profile, patch, confirm],
  );

  const retry = useCallback(() => setAttempt(n => n + 1), []);
  return { ...state, canAct, toggleFollow, friendAction, retry };
}
