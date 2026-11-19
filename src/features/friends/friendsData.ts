/**
 * Data for the Friends screen (work queue item 6; fix brief F10; png/Friends.png; DECISIONS D15).
 *
 * The old Friends tab kept friends and friend requests on this phone only (`userService` over localStorage), so a
 * request never reached the other person. Other users' profiles already use the server (`friend_requests`,
 * `follows`; publicProfileData.ts), so the new screen reads the same tables:
 * - friends: `friend_requests` rows with status "accepted" where you are the sender or the receiver;
 * - requests: "pending" rows (to you: Accept / Decline; from you: Cancel);
 * - Follow / Following: your `follows` rows; spotter search: `profiles` by username.
 * Nothing is invented: no online / last-seen status (the app stores none), no titles for other users.
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import { isValidUuid, supabase } from '../../lib/supabase';

export interface Spotter {
  id: string;
  handle: string;
  avatarUrl: string | null;
  level: number;
  city: string | null;
}

export interface PendingRequest {
  id: string;
  direction: 'in' | 'out';
  spotter: Spotter;
}

export interface FriendsGraph {
  friends: Spotter[];
  incoming: PendingRequest[];
  outgoing: PendingRequest[];
}

export const SEARCH_LIMIT = 20;

export const friendsCopy = {
  search: 'Search spotters',
  tabs: 'Friends and requests',
  friendsTab: (n: number) => `Friends · ${n.toLocaleString('en-US')}`,
  requestsTab: 'Requests',
  banner: (others: number) => (others > 0 ? ` and ${others} other${others === 1 ? '' : 's'} want to be friends` : ' wants to be friends'),
  bannerLabel: (n: number) => `${n} friend ${n === 1 ? 'request' : 'requests'}. Open requests`,
  friendsCap: 'Friends',
  incomingCap: 'Want to be friends',
  outgoingCap: 'Sent',
  resultsCap: 'Spotters',
  message: 'Message',
  follow: 'Follow',
  following: 'Following',
  accept: 'Accept',
  decline: 'Decline',
  cancel: 'Cancel',
  sub: (s: Spotter) => `L${s.level}${s.city ? ` · ${s.city}` : ''}`,
  wantsSub: 'Wants to be friends',
  sentSub: 'Waiting for an answer',
  openProfile: (h: string) => `@${h}. Open profile`,
  emptyFriends: 'No friends yet. Search for a spotter, open their profile and tap Add friend.',
  emptyRequests: 'No friend requests.',
  emptySearch: (q: string) => `No spotters called "${q}".`,
  guest: 'Sign in to add friends and send messages.',
  error: 'Could not load your friends. Check your connection.',
  searchError: 'Could not search. Check your connection.',
  retry: 'Retry',
} as const;

type Row = Record<string, unknown>;
const str = (v: unknown) => (typeof v === 'string' ? v : v == null ? '' : String(v));

export function toSpotter(r: Row): Spotter {
  return {
    id: str(r.id),
    handle: str(r.username).replace(/^@/, ''),
    avatarUrl: typeof r.avatar_url === 'string' && r.avatar_url ? r.avatar_url : null,
    level: Math.max(1, typeof r.level === 'number' && Number.isFinite(r.level) ? r.level : 1),
    city: typeof r.city === 'string' && r.city.trim() ? r.city.trim() : null,
  };
}

const byHandle = (a: { handle: string }, b: { handle: string }) => a.handle.localeCompare(b.handle);

/** Your accepted friends and pending requests. Throws on a failed read. */
export async function fetchFriendsGraph(meId: string): Promise<FriendsGraph> {
  const { data, error } = await supabase
    .from('friend_requests')
    .select('id, sender_id, receiver_id, status')
    .or(`sender_id.eq.${meId},receiver_id.eq.${meId}`)
    .in('status', ['pending', 'accepted']);
  if (error) throw error;
  const rows = (data as Row[] | null) ?? [];
  const other = (r: Row) => (str(r.sender_id) === meId ? str(r.receiver_id) : str(r.sender_id));
  const ids = [...new Set(rows.map(other))].filter(isValidUuid);
  const people = new Map<string, Spotter>();
  if (ids.length) {
    const res = await supabase.from('profiles').select('id, username, avatar_url, level, city').in('id', ids);
    if (res.error) throw res.error;
    for (const p of (res.data as Row[] | null) ?? []) people.set(str(p.id), toSpotter(p));
  }
  const friends = new Map<string, Spotter>();
  const incoming: PendingRequest[] = [];
  const outgoing: PendingRequest[] = [];
  for (const r of rows) {
    const spotter = people.get(other(r));
    if (!spotter) continue; // deleted account
    if (r.status === 'accepted') friends.set(spotter.id, spotter);
    else (str(r.sender_id) === meId ? outgoing : incoming).push({ id: str(r.id), direction: str(r.sender_id) === meId ? 'out' : 'in', spotter });
  }
  // a pending row next to an accepted one (old double requests) is not a request any more
  const open = (q: PendingRequest) => !friends.has(q.spotter.id);
  return {
    friends: [...friends.values()].sort(byHandle),
    incoming: incoming.filter(open).sort((a, b) => byHandle(a.spotter, b.spotter)),
    outgoing: outgoing.filter(open).sort((a, b) => byHandle(a.spotter, b.spotter)),
  };
}

/** Account ids of your accepted friends (Rank's Friends scope). Throws on a failed read. */
export async function fetchFriendIds(meId: string): Promise<string[]> {
  if (!isValidUuid(meId)) return [];
  const { data, error } = await supabase.from('friend_requests').select('sender_id, receiver_id').eq('status', 'accepted').or(`sender_id.eq.${meId},receiver_id.eq.${meId}`);
  if (error) throw error;
  return [...new Set(((data as Row[] | null) ?? []).map(r => (str(r.sender_id) === meId ? str(r.receiver_id) : str(r.sender_id))))].filter(isValidUuid);
}

/** Only handle characters reach the filter (PostgREST `or` / `ilike` syntax characters are dropped). */
export function cleanQuery(q: string): string {
  return q.replace(/^@/, '').toLowerCase().replace(/[^a-z0-9_.]/g, '').slice(0, 30);
}

async function readFollowing(meId: string, ids: string[]): Promise<Set<string>> {
  if (!ids.length) return new Set();
  const { data, error } = await supabase.from('follows').select('following_id').eq('follower_id', meId).in('following_id', ids);
  if (error) throw error;
  return new Set(((data as Row[] | null) ?? []).map(r => str(r.following_id)));
}

export type FriendsStatus = 'guest' | 'loading' | 'ready' | 'error';
export type SearchState = { status: 'idle' } | { status: 'loading'; q: string } | { status: 'error'; q: string } | { status: 'ready'; q: string; rows: Spotter[] };

/**
 * Friends, requests, follow state and spotter search for the signed-in user, with the actions. Changes show at once
 * and are put back if the write fails. Live updates for requests to or from you (as on other users' profiles).
 */
export function useFriends(meId: string | undefined) {
  const signedIn = !!meId && isValidUuid(meId);
  const [status, setStatus] = useState<FriendsStatus>(signedIn ? 'loading' : 'guest');
  const [graph, setGraph] = useState<FriendsGraph>({ friends: [], incoming: [], outgoing: [] });
  const [following, setFollowing] = useState<Set<string>>(new Set());
  const [busy, setBusy] = useState<Set<string>>(new Set());
  const [search, setSearch] = useState<SearchState>({ status: 'idle' });
  const [attempt, setAttempt] = useState(0);
  const quiet = useRef(false);

  useEffect(() => {
    if (!signedIn || !meId) {
      setStatus('guest');
      return;
    }
    let alive = true;
    if (!quiet.current) setStatus('loading');
    quiet.current = false;
    (async () => {
      const g = await fetchFriendsGraph(meId);
      const f = await readFollowing(meId, g.friends.map(s => s.id));
      if (!alive) return;
      setGraph(g);
      setFollowing(prev => new Set([...[...prev].filter(id => !g.friends.some(s => s.id === id)), ...f]));
      setStatus('ready');
    })().catch(() => alive && setStatus('error'));
    return () => {
      alive = false;
    };
  }, [meId, signedIn, attempt]);

  // Live: a request to you arrives, or one of yours is answered (reload quietly, no skeleton).
  useEffect(() => {
    if (!signedIn || !meId) return;
    const reload = () => {
      quiet.current = true;
      setAttempt(n => n + 1);
    };
    const channel = supabase
      .channel(`friends_${meId}`)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'friend_requests', filter: `receiver_id=eq.${meId}` }, reload)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'friend_requests', filter: `sender_id=eq.${meId}` }, reload)
      .subscribe();
    return () => {
      void supabase.removeChannel(channel);
    };
  }, [meId, signedIn]);

  const run = useCallback(async (key: string, fn: () => Promise<void>) => {
    setBusy(b => new Set(b).add(key));
    try {
      await fn();
    } finally {
      setBusy(b => {
        const n = new Set(b);
        n.delete(key);
        return n;
      });
    }
  }, []);

  const toggleFollow = useCallback(
    (id: string) =>
      meId && signedIn
        ? run(`follow:${id}`, async () => {
            const was = following.has(id);
            const set = (on: boolean) =>
              setFollowing(prev => {
                const n = new Set(prev);
                if (on) n.add(id);
                else n.delete(id);
                return n;
              });
            set(!was);
            const res = was ? await supabase.from('follows').delete().eq('follower_id', meId).eq('following_id', id) : await supabase.from('follows').insert([{ follower_id: meId, following_id: id }]);
            if (res.error) set(was);
          })
        : Promise.resolve(),
    [meId, signedIn, following, run],
  );

  /** Accept (incoming), Decline (incoming) or Cancel (outgoing) a request. */
  const answer = useCallback(
    (req: PendingRequest, action: 'accept' | 'decline' | 'cancel') =>
      run(`req:${req.id}`, async () => {
        const before = graph;
        setGraph(g => ({
          friends: action === 'accept' ? [...g.friends, req.spotter].sort(byHandle) : g.friends,
          incoming: g.incoming.filter(q => q.id !== req.id),
          outgoing: g.outgoing.filter(q => q.id !== req.id),
        }));
        const res =
          action === 'accept'
            ? await supabase.from('friend_requests').update({ status: 'accepted', updated_at: new Date().toISOString() }).eq('id', req.id)
            : await supabase.from('friend_requests').delete().eq('id', req.id);
        if (res.error) setGraph(before);
      }),
    [graph, run],
  );

  const find = useCallback(
    async (raw: string) => {
      const q = cleanQuery(raw);
      if (q.length < 2 || !meId || !signedIn) {
        setSearch({ status: 'idle' });
        return;
      }
      setSearch({ status: 'loading', q });
      try {
        const { data, error } = await supabase.from('profiles').select('id, username, avatar_url, level, city').ilike('username', `%${q}%`).neq('id', meId).order('username').limit(SEARCH_LIMIT);
        if (error) throw error;
        const rows = ((data as Row[] | null) ?? []).map(toSpotter).filter(s => s.id && s.handle);
        const f = await readFollowing(meId, rows.map(s => s.id));
        setFollowing(prev => new Set([...prev, ...f]));
        setSearch(s => (s.status === 'loading' && s.q === q ? { status: 'ready', q, rows } : s));
      } catch {
        setSearch(s => (s.status === 'loading' && s.q === q ? { status: 'error', q } : s));
      }
    },
    [meId, signedIn],
  );

  const retry = useCallback(() => setAttempt(n => n + 1), []);
  return { status, ...graph, following, busy, search, find, toggleFollow, answer, retry };
}
