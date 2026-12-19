/**
 * The Feed always loads (owner report 2026-11-26: empty Feed although the posts were on the server; DECISIONS D43).
 * The protected store fetches posts only at the end of `initializeSession`, so any start that does not finish that
 * routine left the Feed empty. Rules, all while the Feed tab is open: an EMPTY feed is loaded when the tab opens or
 * the account changes; a feed that has posts is refreshed only if this module loaded it more than 20 s ago.
 * Nothing loads while the Feed is not open (no extra traffic for people who never open it).
 */
import { useApexStore } from '../../store/useApexStore';
import { isNewUiEnabled } from '../../ui/flags';
import { keepPagedPosts, loadMore, resetFeedPages } from './feedPages';

// D54: in the new UI the feed is part of Home (and the old Feed tab shows Home)
const feedOpen = (tab: string) => tab === 'social' || (tab === 'home' && isNewUiEnabled());

const MIN_GAP_MS = 20000;
let last = 0;
let started = false;
let bootTimer: ReturnType<typeof setTimeout> | null = null;
let inflight: Promise<void> | null = null;

/**
 * Owner report 2026-12-20 (D63): the store's query reads the author as an unnamed `profiles ( … )`. Since post_likes
 * the server sees two links from posts to profiles and refuses it (PGRST201), the store keeps an empty list, and the
 * paging (which names its link) only runs at the end of a list, so the feed stayed empty. When the list is still empty
 * after the store's load, read the first page here. Does nothing once the store's own load brings posts.
 */
async function firstPageIfEmpty(): Promise<void> {
  if (useApexStore.getState().feedPosts.length > 0) return;
  await loadMore('forYou');
}

function maybeLoad() {
  const now = Date.now();
  const empty = useApexStore.getState().feedPosts.length === 0;
  const stale = last > 0 && now - last >= MIN_GAP_MS;
  if (!(empty && now - last >= 3000) && !stale) return;
  if (typeof navigator !== 'undefined' && navigator.onLine === false) return;
  last = now;
  const p = useApexStore
    .getState()
    .fetchFeedPosts()
    .then(keepPagedPosts, () => {})
    .then(firstPageIfEmpty);
  inflight = p;
  void p.finally(() => {
    if (inflight === p) inflight = null;
  });
}

/**
 * Tests only (e2e bootApp): run the start-up load now instead of after its delay, wait for it, then forget it, so a
 * test that seeds posts right after start is not overwritten and later tab rules behave as on a fresh start.
 */
export async function settleFeedSync(): Promise<void> {
  if (bootTimer) {
    clearTimeout(bootTimer);
    bootTimer = null;
    maybeLoad();
  }
  while (inflight) await inflight;
  last = 0;
}

export function startFeedSync(): void {
  if (started) return;
  started = true;
  if (feedOpen(useApexStore.getState().activeTab))
    bootTimer = setTimeout(() => {
      bootTimer = null;
      maybeLoad();
    }, 1500);
  useApexStore.subscribe((state, prev) => {
    if (state.user?.id !== prev.user?.id) resetFeedPages();
    if (!feedOpen(state.activeTab)) return;
    if (!feedOpen(prev.activeTab) || state.user?.id !== prev.user?.id) maybeLoad();
  });
}
