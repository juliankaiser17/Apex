/**
 * Likes that survive a restart (owner report 2026-11-26; DECISIONS D41). The protected store's toggleLikePost only
 * changes the phone; this saves the like in `post_likes` (2026-11-26_post_likes.sql; posts.likes_count is kept by a
 * trigger), undoes the change on screen if the server refuses, and marks your likes again whenever the feed loads.
 */
import { isValidUuid, supabase } from '../../lib/supabase';
import { useApexStore } from '../../store/useApexStore';

const pending = new Set<string>(); // likes being saved: the read-back leaves them alone

/** Like / unlike on screen at once, then on the server; reverted on failure. */
export async function toggleLikeSaved(postId: string): Promise<void> {
  const store = useApexStore.getState();
  const before = store.feedPosts.find(p => p.id === postId);
  if (!before) return;
  store.toggleLikePost(postId);
  const uid = store.user?.id;
  if (!isValidUuid(uid) || !isValidUuid(postId)) return; // guest or phone-only post: stays local, as before
  const like = !before.isLiked;
  pending.add(postId);
  try {
    const { error } = like
      ? await supabase.from('post_likes').insert({ post_id: postId, user_id: uid })
      : await supabase.from('post_likes').delete().eq('post_id', postId).eq('user_id', uid);
    // a duplicate like (23505) means the server already has it: keep the screen as is
    if (error && error.code !== '23505') {
      const now = useApexStore.getState().feedPosts.find(p => p.id === postId);
      if (now && now.isLiked === like) useApexStore.getState().toggleLikePost(postId);
    }
  } finally {
    pending.delete(postId);
  }
}

let started = false;
let ownUpdate = false;
let timer: ReturnType<typeof setTimeout> | null = null;

async function sync(): Promise<void> {
  const s = useApexStore.getState();
  const uid = s.user?.id;
  const ids = s.feedPosts.map(p => p.id).filter(isValidUuid).slice(0, 200);
  if (ids.length === 0) return;
  // D43: the store never copies a server post's caption; fill the missing ones (guests too)
  const noCaption = s.feedPosts.filter(p => isValidUuid(p.id) && !p.caption).map(p => p.id).slice(0, 200);
  const [likesRes, capRes] = await Promise.all([
    isValidUuid(uid) ? supabase.from('post_likes').select('post_id').eq('user_id', uid).in('post_id', ids) : Promise.resolve({ data: null, error: null }),
    noCaption.length ? supabase.from('posts').select('id, caption').in('id', noCaption) : Promise.resolve({ data: null, error: null }),
  ]);
  const liked = !likesRes.error && Array.isArray(likesRes.data) ? new Set((likesRes.data as { post_id: string }[]).map(r => r.post_id)) : null;
  const captions = new Map(
    (!capRes.error && Array.isArray(capRes.data) ? (capRes.data as { id: string; caption: string | null }[]) : [])
      .filter(r => r.caption)
      .map(r => [r.id, r.caption as string]),
  );
  if (!liked && captions.size === 0) return;
  const cur = useApexStore.getState();
  if (liked && cur.user?.id !== uid) return;
  let changed = false;
  const feedPosts = cur.feedPosts.map(p => {
    if (!isValidUuid(p.id)) return p;
    let next = p;
    const cap = captions.get(p.id);
    if (cap && !p.caption) next = { ...next, caption: cap };
    if (liked && !pending.has(p.id)) {
      const want = liked.has(p.id);
      if (next.isLiked !== want) next = { ...next, isLiked: want };
    }
    if (next !== p) changed = true;
    return next;
  });
  if (changed) {
    ownUpdate = true;
    useApexStore.setState({ feedPosts });
    ownUpdate = false;
  }
}

/** After every feed load (and account change), marks the posts you have liked; the store loads all as not liked. */
export function startLikesSync(): void {
  if (started) return;
  started = true;
  void sync();
  useApexStore.subscribe((state, prev) => {
    if (ownUpdate || (state.feedPosts === prev.feedPosts && state.user?.id === prev.user?.id)) return;
    if (timer) clearTimeout(timer);
    timer = setTimeout(() => void sync(), 400);
  });
}
