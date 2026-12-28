/**
 * Share sheet (work queue item 8; fix brief F09; source_dc/Feed.dc.html "Share" sheet): title "Share" (condensed,
 * street look, D70), then rows with a hairline above and a chevron: Send to a friend, Copy link, More…
 * ("Share to story" waits for item 9, owner decision). Opened by the Feed's Share button behind NEW_UI (SocialScreen
 * hosts it; it stays mounted after the first use so its toasts outlive the sheet). DECISIONS D17.
 */
import { useEffect, useState } from 'react';
import { isValidUuid } from '../../lib/supabase';
import { useApexStore } from '../../store/useApexStore';
import type { FeedPost } from '../../types/apex';
import { Avatar, Sheet, ToastHost, UiRoot, toast } from '../../ui';
import { fetchFriendsGraph, type Spotter } from '../friends/friendsData';
import { copyText, postLink, readAllowSharing, sendToFriend, shareCopy as t, shareNative } from './shareData';
import './share.css';

export interface ShareSheetProps {
  /** The post last asked for; kept while the sheet slides out. */
  post: FeedPost | null;
  open: boolean;
  onClose: () => void;
}

const Chevron = () => (
  <svg width="14" height="14" viewBox="0 0 16 16" fill="none" stroke="var(--text-muted)" strokeWidth="1.5" aria-hidden="true">
    <path d="M6 3l5 5-5 5" />
  </svg>
);

type Friends = { status: 'loading' } | { status: 'error' } | { status: 'ready'; rows: Spotter[] };

export default function ShareSheet({ post, open, onClose }: ShareSheetProps) {
  const meId = useApexStore(s => s.user.id);
  const [view, setView] = useState<'menu' | 'friends'>('menu');
  const [allowed, setAllowed] = useState<boolean | null>(null);
  const [friends, setFriends] = useState<Friends>({ status: 'loading' });
  const [sending, setSending] = useState<string | null>(null);

  const postId = post?.id ?? '';
  const hasLink = isValidUuid(postId);
  const isMine = !!post && post.user.id === meId;
  const signedIn = isValidUuid(meId);

  // a fresh sheet per post; the author's sharing choice is read once (allow_sharing)
  useEffect(() => {
    setView('menu');
    setAllowed(null);
    if (!post || !hasLink || isMine) {
      setAllowed(true);
      return;
    }
    let alive = true;
    void readAllowSharing(post.id).then(a => alive && setAllowed(a));
    return () => {
      alive = false;
    };
  }, [post, open, hasLink, isMine]);

  useEffect(() => {
    if (view !== 'friends' || !signedIn) return;
    let alive = true;
    setFriends({ status: 'loading' });
    fetchFriendsGraph(meId).then(
      g => alive && setFriends({ status: 'ready', rows: g.friends }),
      () => alive && setFriends({ status: 'error' }),
    );
    return () => {
      alive = false;
    };
  }, [view, signedIn, meId]);

  if (!post) return <UiRoot className="sh-root street"><ToastHost /></UiRoot>;
  const link = postLink(post.id);
  const shareable = hasLink && allowed !== false;

  const copy = async () => {
    const ok = await copyText(link);
    toast(ok ? t.linkCopied : t.copyFailed, ok ? 'success' : 'error');
    if (ok) onClose();
  };
  const more = async () => {
    const r = await shareNative({ title: 'Apex', text: t.text(post), url: link });
    if (r === 'copied') toast(t.linkCopied, 'success');
    else if (r === 'failed') toast(t.shareFailed, 'error');
    if (r !== 'failed') onClose();
  };
  const send = async (f: Spotter) => {
    setSending(f.id);
    try {
      await sendToFriend(meId, f.id, t.message(post, link));
      toast(t.sent(f.handle), 'success');
      onClose();
    } catch {
      toast(t.sendFailed, 'error');
    } finally {
      setSending(null);
    }
  };

  return (
    <UiRoot className="sh-root street">
      <ToastHost />
      <Sheet open={open} onClose={onClose} labelledBy="sh-title">
        <div data-testid="share-sheet" data-view={view} data-allowed={allowed === null ? 'loading' : String(allowed)}>
          {view === 'menu' ? (
            <>
              <h2 id="sh-title" className="sh-h">{t.title}</h2>
              {!hasLink && <p className="sh-note" data-testid="sh-nolink">{t.noLink}</p>}
              {hasLink && allowed === false && <p className="sh-note" data-testid="sh-off">{t.sharingOff(post.user.username)}</p>}
              {shareable && (
                <>
                  <button type="button" className="sh-row ui-press" data-testid="sh-friend" disabled={allowed === null} onClick={() => setView('friends')}>
                    <span>{t.sendToFriend}</span>
                    <Chevron />
                  </button>
                  <button type="button" className="sh-row ui-press" data-testid="sh-copy" disabled={allowed === null} onClick={() => void copy()}>
                    <span>{t.copyLink}</span>
                    <Chevron />
                  </button>
                  <button type="button" className="sh-row ui-press" data-testid="sh-more" disabled={allowed === null} onClick={() => void more()}>
                    <span>{t.more}</span>
                    <Chevron />
                  </button>
                </>
              )}
            </>
          ) : (
            <>
              <h2 id="sh-title" className="sh-h">
                <button type="button" className="sh-back ui-press" aria-label={t.back} data-testid="sh-back" onClick={() => setView('menu')}>
                  <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                    <path d="M15 18l-6-6 6-6" />
                  </svg>
                </button>
                {t.chooseFriend}
              </h2>
              {!signedIn && <p className="sh-note" data-testid="sh-signin">{t.signIn}</p>}
              {signedIn && friends.status === 'loading' && <p className="sh-note" aria-busy="true">…</p>}
              {signedIn && friends.status === 'error' && <p className="sh-note" data-testid="sh-friends-error">{t.friendsError}</p>}
              {signedIn && friends.status === 'ready' && friends.rows.length === 0 && <p className="sh-note" data-testid="sh-nofriends">{t.noFriends}</p>}
              {signedIn &&
                friends.status === 'ready' &&
                friends.rows.map(f => (
                  <button key={f.id} type="button" className="sh-row sh-row--friend ui-press" data-testid="sh-friend-row" disabled={sending !== null} onClick={() => void send(f)}>
                    <span className="sh-who">
                      <Avatar name={f.handle || '?'} src={f.avatarUrl} size={32} decorative />
                      <span>@{f.handle}</span>
                    </span>
                    {sending === f.id ? <span className="sh-note sh-inline">…</span> : <Chevron />}
                  </button>
                ))}
            </>
          )}
        </div>
      </Sheet>
    </UiRoot>
  );
}
