/**
 * The feed inside Home (navigation map, D54; street look, D67): All · Friends · Cards · Photos, then one big post at a
 * time and the next page when you near the end ("You're all caught up" at the end).
 * - All: every post, newest first (not personalised yet; DECISIONS D54). Friends: posts by your accepted friends.
 * - Cards / Photos: the same posts as All, one kind only (feedKinds.ts); no extra server query.
 * Tap a tab or swipe sideways. A post opens its detail screen; the author opens their profile; the cube opens the card.
 * The composer and the share sheet are hosted once, app-wide (SocialLayerHost).
 */
import { useEffect, useMemo, useRef, useState, type KeyboardEvent, type ReactNode } from 'react';
import { useEntryWindow } from './homeEntry';
import { useApexStore } from '../../store/useApexStore';
import type { FeedPost } from '../../types/apex';
import { isValidUuid } from '../../lib/supabase';
import { hapticSelection } from '../../utils/haptics';
import { ModerationModal } from '../../components/moderation/ModerationModal';
import { requestFeedUpload } from '../header/feedUpload';
import { preloadComposer } from '../composer/composerLoader';
import { deleteOwnPost } from '../composer/deletePost';
import { toggleLikeSaved } from '../feed/likes';
import { FEED_TABS, feedCopy, loadFriendIds, loadMore, setFeedTab, sourceOf, useFeedPages, type FeedTab } from '../feed/feedPages';
import { openFriends, openPost, openProfile } from '../social/socialLayers';
import { postsFor } from './feedKinds';
import { useFeedSwipe } from './feedSwipe';
import { PostSkeleton } from './HomeSkeleton';
import { StreetPost } from './StreetPost';

/** Pages loaded in a row without a new post for this tab; then it asks instead of reading everything. */
const MAX_DRY_PAGES = 5;
/** The store loads the first page; if nothing came after this, read it here (which also reports "offline"). */
const FIRST_LOAD_MS = 6000;

function EndOfList({ tab, count }: { tab: FeedTab; count: number }) {
  const source = sourceOf(tab);
  const state = useFeedPages(s => s[source]);
  const ref = useRef<HTMLDivElement>(null);
  const dryPages = useRef(0);
  const [asked, setAsked] = useState(false);
  useEffect(() => {
    dryPages.current = 0; // the last page did bring something for this tab
  }, [count]);
  useEffect(() => {
    const el = ref.current;
    if (state !== 'idle' || asked || !el || typeof IntersectionObserver === 'undefined') return;
    // start the next page a screen before the end; watched again after each page, because a filter may add nothing
    const io = new IntersectionObserver(
      ([e]) => {
        if (!e.isIntersecting) return;
        if (dryPages.current >= MAX_DRY_PAGES) return setAsked(true);
        dryPages.current++;
        void loadMore(source);
      },
      { rootMargin: '0px 0px 800px 0px' },
    );
    io.observe(el);
    return () => io.disconnect();
  }, [source, state, asked]);
  const again = () => {
    dryPages.current = 0;
    setAsked(false);
    if (state === 'error') useFeedPages.setState({ [source]: 'idle' });
    void loadMore(source);
  };
  return (
    <div ref={ref} className="st-end" data-testid="feed-end" data-state={state}>
      {state === 'loading' && <PostSkeleton label={feedCopy.more} />}
      {state === 'end' && count > 0 && (
        <p className="st-caught-up">
          <svg width="34" height="34" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <path d="M4 12.5l5.5 5.5L20 7" pathLength={1} />
          </svg>
          {feedCopy.caughtUp}
        </p>
      )}
      {state === 'error' && (
        <>
          <span>{feedCopy.retry}</span>
          <button type="button" className="st-btn ui-press" data-testid="feed-retry" onClick={again}>
            {feedCopy.retryButton}
          </button>
        </>
      )}
      {state === 'idle' && asked && (
        <button type="button" className="st-btn ui-press" data-testid="feed-older" onClick={again}>
          {feedCopy.older}
        </button>
      )}
    </div>
  );
}

function Empty({ testId, title, text, children }: { testId: string; title: string; text?: string; children?: ReactNode }) {
  return (
    <div className="st-empty" data-testid={testId}>
      <h2>{title}</h2>
      {text && <p>{text}</p>}
      {children && <div className="st-empty-actions">{children}</div>}
    </div>
  );
}

function FeedTabs({ tab, onPick }: { tab: FeedTab; onPick: (t: FeedTab) => void }) {
  const refs = useRef<Partial<Record<FeedTab, HTMLButtonElement | null>>>({});
  const onKeyDown = (e: KeyboardEvent) => {
    const d = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0;
    if (!d) return;
    e.preventDefault();
    const next = FEED_TABS[(FEED_TABS.indexOf(tab) + d + FEED_TABS.length) % FEED_TABS.length];
    onPick(next);
    refs.current[next]?.focus();
  };
  return (
    <div className="st-tabs" role="tablist" aria-label={feedCopy.tabs} onKeyDown={onKeyDown}>
      {FEED_TABS.map(t => (
        <button
          key={t}
          ref={el => {
            refs.current[t] = el;
          }}
          type="button"
          role="tab"
          id={`hm-feed-tab-${t}`}
          aria-controls={t === tab ? `hm-feed-panel-${t}` : undefined}
          aria-selected={t === tab}
          tabIndex={t === tab ? 0 : -1}
          onClick={() => onPick(t)}
        >
          <span>{feedCopy.tab[t]}</span>
        </button>
      ))}
    </div>
  );
}

const remove = (postId: string) =>
  void deleteOwnPost(postId).then(ok => {
    if (!ok) window.alert(feedCopy.deleteFailed);
  });
const comments = (p: FeedPost) => openPost(p.id, true);
const detail = (p: FeedPost) => openPost(p.id);
const profile = (userId: string, username: string) => openProfile({ userId, username });

export default function HomeFeed({ enter = false }: { enter?: boolean }) {
  const posts = useApexStore(s => s.feedPosts);
  const me = useApexStore(s => s.user);
  const friends = useApexStore(s => s.friends);
  const sendFriendRequest = useApexStore(s => s.sendFriendRequest);
  const setScannerOpen = useApexStore(s => s.setScannerOpen);
  const openCard = useApexStore(s => s.setSelectedCardForDetail);
  const tab = useFeedPages(s => s.tab);
  const friendIds = useFeedPages(s => s.friendIds);
  const state = useFeedPages(s => s[sourceOf(s.tab)]);
  const [report, setReport] = useState<FeedPost | null>(null);
  const signedIn = isValidUuid(me.id);

  const section = useRef<HTMLElement>(null);
  const area = useRef<HTMLDivElement>(null);
  const panel = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (tab === 'friends') void loadFriendIds();
  }, [tab, me.id]);

  const shown = useMemo(() => postsFor(tab, posts, friendIds, me.blockedUsers), [posts, tab, friendIds, me.blockedUsers]);
  const friendNames = useMemo(() => new Set(friends.map(f => f.username.toLowerCase())), [friends]);

  // nothing came from the store's own first load (offline, or it failed quietly): read the first page here
  const waiting = posts.length === 0 && state === 'idle' && tab !== 'friends';
  useEffect(() => {
    if (!waiting) return;
    const t = setTimeout(() => void loadMore('forYou'), FIRST_LOAD_MS);
    return () => clearTimeout(t);
  }, [waiting]);

  const pick = (next: FeedTab) => {
    if (next === tab) return;
    void hapticSelection();
    setFeedTab(next);
    // deep in the feed, another tab starts at its first post, with the tabs still on top
    const top = section.current?.getBoundingClientRect().top ?? 0;
    if (top < 0) window.scrollTo(0, window.scrollY + top);
  };
  const neighbour = (dir: 1 | -1): FeedTab | undefined => FEED_TABS[FEED_TABS.indexOf(tab) + dir];
  useFeedSwipe(
    area,
    panel,
    dir => {
      const next = neighbour(dir);
      if (next) pick(next);
      return Boolean(next);
    },
    dir => Boolean(neighbour(dir)),
  );

  // D55: the first posts stagger in on Home's first entry only; switching the tab ends it at once
  const startTab = useRef(tab);
  const entering = useEntryWindow(enter, shown.length > 0, tab !== startTab.current);

  const guest = tab === 'friends' && !signedIn;
  const scan = (
    <button type="button" className="st-btn ui-press" onClick={() => setScannerOpen(true)}>
      {feedCopy.scan}
    </button>
  );
  const find = (
    <button type="button" className="st-btn is-line ui-press" onClick={openFriends}>
      {feedCopy.findFriends}
    </button>
  );

  let body: ReactNode = null;
  if (guest) body = <Empty testId="feed-friends-guest" title={feedCopy.tab.friends} text={feedCopy.friendsEmptyGuest} />;
  else if (shown.length > 0)
    body = (
      <div className="feed-posts st-posts">
        {shown.map(p => (
          <StreetPost
            key={p.id}
            post={p}
            meId={me.id}
            meName={me.username}
            isFriend={friendNames.has((p.user.username || '').toLowerCase())}
            mph={me.speedUnits === 'mph'}
            onOpenCard={openCard}
            onOpenComments={comments}
            onOpenPost={detail}
            onOpenProfile={profile}
            onLike={toggleLikeSaved}
            onDelete={remove}
            onReport={setReport}
            onAddFriend={sendFriendRequest}
          />
        ))}
      </div>
    );
  else if (waiting) body = <PostSkeleton label={feedCopy.first} />;
  else if (state === 'end') {
    if (tab === 'friends') body = <Empty testId="feed-friends-empty" title={feedCopy.friendsEmpty}>{find}</Empty>;
    else if (tab === 'cards') body = <Empty testId="feed-cards-empty" title={feedCopy.cardsEmpty} text={feedCopy.cardsEmptyText}>{scan}</Empty>;
    else if (tab === 'photos')
      body = (
        <Empty testId="feed-photos-empty" title={feedCopy.photosEmpty} text={feedCopy.photosEmptyText}>
          <button type="button" className="st-btn ui-press" onClick={requestFeedUpload} onPointerDown={preloadComposer}>
            {feedCopy.share}
          </button>
        </Empty>
      );
    else
      body = (
        <Empty testId="feed-empty" title={feedCopy.emptyTitle} text={feedCopy.emptyText}>
          {scan}
          {find}
        </Empty>
      );
  }

  return (
    <section ref={section} aria-label={feedCopy.tabs} className="st-feed" data-testid="home-feed" data-tab={tab}>
      <FeedTabs tab={tab} onPick={pick} />
      <div ref={area} className="st-swipe">
        <div ref={panel} key={tab} id={`hm-feed-panel-${tab}`} role="tabpanel" aria-labelledby={`hm-feed-tab-${tab}`} className={entering ? 'hm-enter' : undefined}>
          {body}
          {/* while the very first page is still coming from the store, do not ask for it a second time */}
          {!guest && !waiting && <EndOfList tab={tab} count={shown.length} />}
        </div>
      </div>
      {report && (
        <ModerationModal look="street" isOpen={true} targetType="post" targetId={report.id} targetUserId={report.user.id} targetUsername={report.user.username} onClose={() => setReport(null)} />
      )}
    </section>
  );
}
