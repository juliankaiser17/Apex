/**
 * Bridge from the old Feed's Share button (FeedScrollList, old UI) to the new share sheet, which SocialScreen hosts
 * (the store is protected, so no store field is added). Fires only with NEW_UI on. Also loads the sheet's chunk on
 * first intent (pointerdown), as F09 asks ("the sheet opens within 100 ms"). DECISIONS D17.
 */
import type { FeedPost } from '../../types/apex';

const EVENT = 'apex:share-post';

export const loadShareSheet = () => import('./ShareSheet');

export function preloadShareSheet(): void {
  void loadShareSheet();
}

export function requestPostShare(post: FeedPost): void {
  window.dispatchEvent(new CustomEvent<FeedPost>(EVENT, { detail: post }));
}

export function onPostShareRequest(handler: (post: FeedPost) => void): () => void {
  const fn = (e: Event) => handler((e as CustomEvent<FeedPost>).detail);
  window.addEventListener(EVENT, fn);
  return () => window.removeEventListener(EVENT, fn);
}
