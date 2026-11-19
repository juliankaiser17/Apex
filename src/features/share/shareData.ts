/**
 * Data and actions for the share sheet (work queue item 8; fix brief F09; source_dc/Feed.dc.html share sheet;
 * DECISIONS D17).
 * - Link: https://apex-spotter.vercel.app/api/p/<post id> (the public preview, api/p/[id].js). The id is the post's
 *   random uuid; no user id or email is in it. Posts without a server id (old phone-only posts) have no link.
 * - More…: the Capacitor Share plugin in the app, `navigator.share` on a supporting browser, otherwise the link is
 *   copied. Cancelling is not an error.
 * - Copy link: the clipboard, with an old-browser fallback; "Link copied" or an honest failure.
 * - Send to a friend: a direct message with the link, through the same calls as Chat.
 * - Allow sharing (COMPOSER_EXTRAS): a post whose author switched sharing off offers no link to others.
 * "Share to story" waits for the card export renderer (work queue item 9; owner decision).
 */
import { Capacitor } from '@capacitor/core';
import { Share } from '@capacitor/share';
import { isValidUuid, supabase } from '../../lib/supabase';
import type { FeedPost } from '../../types/apex';

export const SITE = 'https://apex-spotter.vercel.app';
export const postLink = (id: string) => `${SITE}/api/p/${encodeURIComponent(id)}`;

export const shareCopy = {
  title: 'Share',
  sendToFriend: 'Send to a friend',
  copyLink: 'Copy link',
  more: 'More…',
  back: 'Back',
  chooseFriend: 'Send to',
  linkCopied: 'Link copied',
  copyFailed: 'Could not copy the link',
  shareFailed: 'Could not open sharing',
  sent: (h: string) => `Sent to @${h}`,
  sendFailed: 'Could not send. Check your connection.',
  noLink: 'This post was only saved on this phone, so it has no link to share.',
  sharingOff: (h: string) => `@${h} turned off sharing for this post.`,
  signIn: 'Sign in to send posts to friends.',
  noFriends: 'No friends yet. Add friends in Feed › Friends.',
  friendsError: 'Could not load your friends.',
  text: (p: Pick<FeedPost, 'user' | 'card'>) =>
    p.card ? `${p.card.make} ${p.card.model} spotted by @${p.user.username} on Apex` : `A spot by @${p.user.username} on Apex`,
  message: (p: Pick<FeedPost, 'user' | 'card'>, link: string) => `${shareCopy.text(p)}: ${link}`,
} as const;

/** Whether the post's author allows sharing (null while unknown, true when the column cannot be read). */
export async function readAllowSharing(postId: string): Promise<boolean> {
  try {
    const { data, error } = await supabase.from('posts').select('allow_sharing').eq('id', postId).maybeSingle();
    if (error || !data) return true;
    return (data as { allow_sharing?: unknown }).allow_sharing !== false;
  } catch {
    return true;
  }
}

/** Copies text; true when it worked. */
export async function copyText(text: string): Promise<boolean> {
  try {
    if (navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    /* fall through to the old way */
  }
  try {
    const ta = document.createElement('textarea');
    ta.value = text;
    ta.setAttribute('readonly', '');
    ta.style.position = 'fixed';
    ta.style.opacity = '0';
    document.body.appendChild(ta);
    ta.select();
    const ok = document.execCommand('copy');
    ta.remove();
    return ok;
  } catch {
    return false;
  }
}

export type NativeShareResult = 'shared' | 'cancelled' | 'copied' | 'failed';

const isCancel = (e: unknown) => {
  const m = String((e as { message?: unknown; name?: unknown })?.message ?? e ?? '').toLowerCase();
  return m.includes('cancel') || (e as { name?: unknown })?.name === 'AbortError';
};

/** The system share sheet: Capacitor in the app, the Web Share API in a browser, else the link is copied. */
export async function shareNative(input: { title: string; text: string; url: string }): Promise<NativeShareResult> {
  try {
    if (Capacitor.isNativePlatform()) {
      await Share.share({ title: input.title, text: input.text, url: input.url, dialogTitle: input.title });
      return 'shared';
    }
    if (typeof navigator.share === 'function') {
      await navigator.share(input);
      return 'shared';
    }
  } catch (e) {
    return isCancel(e) ? 'cancelled' : 'failed';
  }
  return (await copyText(input.url)) ? 'copied' : 'failed';
}

/** Sends the link as a direct message (same RPC and table as Chat). Throws when it was not sent. */
export async function sendToFriend(meId: string, friendId: string, content: string): Promise<void> {
  if (!isValidUuid(meId) || !isValidUuid(friendId)) throw new Error('not signed in');
  const { data, error } = await supabase.rpc('get_or_create_direct_conversation', { p_recipient_id: friendId });
  const convId = (data as { conversation_id?: string } | null)?.conversation_id;
  if (error || !convId) throw error ?? new Error('no conversation');
  const nonce = `msg_${Date.now()}_${Math.random().toString(36).slice(2, 9)}`;
  const ins = await supabase.from('messages').insert([{ conversation_id: convId, sender_id: meId, content, client_nonce: nonce }]);
  if (ins.error) throw ins.error;
}
