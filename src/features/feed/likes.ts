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
  const ids = s.feedPosts.map(p => p.id).filter(isValidUuid);
  if (!isValidUuid(uid) || ids.length === 0) return;
  const { data, error } = await supabase.from('post_likes').select('post_id').eq('user_id', uid).in('post_id', ids.slice(0, 200));
  if (error || !Array.isArray(data)) return;
  const liked = new Set((data as { post_id: string }[]).map(r => r.post_id));
  const cur = useApexStore.getState();
  if (cur.user?.id !== uid) return;
  let changed = false;
  const feedPosts = cur.feedPosts.map(p => {
    if (!isValidUuid(p.id) || pending.has(p.id)) return p;
    const want = liked.has(p.id);
    if (p.isLiked === want) return p;
    changed = true;
    return { ...p, isLiked: want };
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
