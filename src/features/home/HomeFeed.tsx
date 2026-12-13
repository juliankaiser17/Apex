/**
 * The feed inside Home (navigation map, D54): "For you · Friends" tabs, a "Share a spot…" row, the posts, and the
 * next page when you near the end ("You're all caught up" at the end).
 * - For you: every post, newest first (not personalised yet; DECISIONS D54).
 * - Friends: posts by your accepted friends.
 * A post opens its detail screen (comments in a sheet there); the author opens their profile; the car opens the card.
 * The composer and the share sheet are hosted once, app-wide (SocialLayerHost).
 */
import { useEffect, useMemo, useRef } from 'react';
import { useEntryWindow } from './homeEntry';
import { useApexStore } from '../../store/useApexStore';
import type { CarCard } from '../../types/apex';
import { Segmented } from '../../ui';
import { isValidUuid } from '../../lib/supabase';
import { FeedScrollList } from '../../components/social/FeedScrollList';
import { requestFeedUpload } from '../header/feedUpload';
import { preloadComposer } from '../composer/composerLoader';
import { feedCopy, loadFriendIds, loadMore, setFeedTab, useFeedPages, type FeedTab } from '../feed/feedPages';
import { openFriends, openPost, openProfile } from '../social/socialLayers';

function EndOfList({ tab }: { tab: FeedTab }) {
  const state = useFeedPages(s => s[tab]);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el || typeof IntersectionObserver === 'undefined') return;
    // start the next page a screen before the end
    const io = new IntersectionObserver(([e]) => e.isIntersecting && void loadMore(tab), { rootMargin: '0px 0px 800px 0px' });
    io.observe(el);
    return () => io.disconnect();
  }, [tab]);
  return (
    <div ref={ref} className="hm-end" data-testid="feed-end" data-state={state}>
      {state === 'loading' && (
        <span className="hm-spinner" role="status" aria-label={feedCopy.more} />
      )}
      {state === 'end' && <span>{feedCopy.caughtUp}</span>}
      {state === 'error' && (
        <>
          <span>{feedCopy.retry}</span>
          <button type="button" className="hm-btn hm-btn-small hm-btn-ghost ui-press" data-testid="feed-retry" onClick={() => { useFeedPages.setState({ [tab]: 'idle' }); void loadMore(tab); }}>
            {feedCopy.retryButton}
          </button>
        </>
      )}
    </div>
  );
}

export default function HomeFeed({ enter = false }: { enter?: boolean }) {
  const posts = useApexStore(s => s.feedPosts);
  const meId = useApexStore(s => s.user.id);
  const setScannerOpen = useApexStore(s => s.setScannerOpen);
  const setSelectedCardForDetail = useApexStore(s => s.setSelectedCardForDetail);
  const tab = useFeedPages(s => s.tab);
  const friendIds = useFeedPages(s => s.friendIds);
  const friendsState = useFeedPages(s => s.friends);
  const signedIn = isValidUuid(meId);

  useEffect(() => {
    if (tab === 'friends') void loadFriendIds();
  }, [tab, meId]);

  const shown = useMemo(() => {
    if (tab === 'forYou') return posts;
    if (!friendIds) return [];
    const set = new Set(friendIds);
    return posts.filter(p => set.has(p.user.id));
  }, [posts, tab, friendIds]);

  const openCard = (card: CarCard) => setSelectedCardForDetail(card);
  const friendsEmpty = tab === 'friends' && friendIds !== null && shown.length === 0 && friendsState === 'end';
  // D55: the first posts stagger in on Home's first entry only; switching For you ↔ Friends ends it at once
  const startTab = useRef(tab);
  const entering = useEntryWindow(enter, shown.length > 0, tab !== startTab.current);

  return (
    <section aria-label={feedCopy.tabs} className="hm-feed" data-testid="home-feed" data-tab={tab}>
      <div className="hm-feed-tabs">
        <Segmented
          layout="fill"
          kind="tabs"
          idPrefix="hm-feed"
          aria-label={feedCopy.tabs}
          options={[
            { value: 'forYou', label: feedCopy.forYou },
            { value: 'friends', label: feedCopy.friends },
          ]}
          value={tab}
          onChange={setFeedTab}
        />
      </div>
      <button type="button" className="hm-share ui-press" data-testid="feed-share-spot" aria-label={feedCopy.shareLabel} onClick={requestFeedUpload} onPointerDown={preloadComposer}>
        <span className="hm-share-text">{feedCopy.share}</span>
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" aria-hidden="true">
          <path d="M12 5v14M5 12h14" />
        </svg>
      </button>

      <div id={`hm-feed-panel-${tab}`} className={entering ? 'hm-enter' : undefined}>
        {tab === 'friends' && !signedIn ? (
          <p className="hm-empty" data-testid="feed-friends-guest">{feedCopy.friendsEmptyGuest}</p>
        ) : friendsEmpty ? (
          <div className="hm-empty" data-testid="feed-friends-empty">
            <p>{feedCopy.friendsEmpty}</p>
            <button type="button" className="hm-btn hm-btn-ghost ui-press" onClick={openFriends}>
              {feedCopy.findFriends}
            </button>
          </div>
        ) : (
          <>
            {(tab === 'forYou' || shown.length > 0) && (
              <FeedScrollList
                inline
                posts={shown}
                onOpenCardDetail={openCard}
                onOpenComments={post => openPost(post.id, true)}
                onOpenPost={post => openPost(post.id)}
                onOpenProfile={(userId, username) => openProfile({ userId, username })}
                onOpenScanner={() => setScannerOpen(true)}
                onFindFriends={openFriends}
              />
            )}
            {shown.length > 0 || tab === 'friends' ? <EndOfList key={tab} tab={tab} /> : null}
          </>
        )}
      </div>
    </section>
  );
}
