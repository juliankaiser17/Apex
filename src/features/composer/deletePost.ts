/**
 * Deleting your own post for real (owner question, 2026-11-26; DECISIONS D39).
 *
 * The protected store's `deletePost` deletes from a `feed_posts` table that does not exist, so a deleted post (and its
 * photo / video) stayed on the server and only vanished from the phone. This deletes the files (only inside your own
 * upload folder), the post's media rows and the post row, then lets the store update the phone as before.
 */
import { forgetPost } from '../feed/feedPages';
import { isValidUuid, supabase } from '../../lib/supabase';
import { useApexStore } from '../../store/useApexStore';
import { sounds } from '../../utils/audio';
import { BUCKET } from './composerData';

const PUBLIC_PREFIX = `/storage/v1/object/public/${BUCKET}/`;

/** The storage path of one of our public file URLs, only when it lies in `<uid>/`. */
export function ownStoragePath(url: unknown, uid: string): string | null {
  if (typeof url !== 'string' || !url) return null;
  const i = url.indexOf(PUBLIC_PREFIX);
  if (i === -1) return null;
  let path = url.slice(i + PUBLIC_PREFIX.length).split('?')[0];
  try { path = decodeURIComponent(path); } catch { return null; }
  if (!path.startsWith(`${uid}/`) || path.includes('..')) return null;
  return path;
}

/** Returns false when the server copy could not be deleted (the post stays, nothing is removed on the phone). */
export async function deleteOwnPost(postId: string): Promise<boolean> {
  const uid = useApexStore.getState().user?.id;
  if (!isValidUuid(uid) || !isValidUuid(postId)) {
    await useApexStore.getState().deletePost(postId); // a phone-only post
    return true;
  }
  const post = await supabase.from('posts').select('id, user_id, media_url, thumbnail_url').eq('id', postId).maybeSingle();
  if (post.error) return false;
  if (post.data && post.data.user_id !== uid) return false;
  const media = await supabase.from('post_media').select('media_url, thumbnail_url').eq('post_id', postId);
  const urls = [post.data?.media_url, post.data?.thumbnail_url, ...((media.data ?? []) as { media_url?: string; thumbnail_url?: string }[]).flatMap(m => [m.media_url, m.thumbnail_url])];
  const paths = [...new Set(urls.map(u => ownStoragePath(u, uid)).filter((p): p is string => !!p))];

  if (post.data) {
    await supabase.from('post_media').delete().eq('post_id', postId);
    // .select(): row security can refuse a delete silently (0 rows, no error), e.g. a post kept as evidence under an
    // open child-safety report (2026-11-27_moderation_admin.sql). Its files must then stay too.
    const del = await supabase.from('posts').delete().eq('id', postId).eq('user_id', uid).select('id');
    if (del.error || !Array.isArray(del.data) || del.data.length === 0) return false;
  }
  if (paths.length) await supabase.storage.from(BUCKET).remove(paths).catch(() => undefined);
  removeFromPhone(postId); // not the store's deletePost: that also sends a DELETE to the missing feed_posts table
  return true;
}

/** What the store's deletePost does on the phone (sound, list, saved copy), without its feed_posts request. */
function removeFromPhone(postId: string): void {
  forgetPost(postId);
  sounds.playTargetAcquired();
  const feedPosts = useApexStore.getState().feedPosts.filter(p => p.id !== postId);
  try { localStorage.setItem('apex_user_posts', JSON.stringify(feedPosts)); } catch { /* storage full or blocked */ }
  useApexStore.setState({ feedPosts });
}
