/**
 * Bridge from the new Feed header's Upload button to the old Feed screen's create sheet, which is local state in
 * SocialScreen (the store is protected, OQ-1, so no store field is added). Only the new header sends it; with NEW_UI
 * off nothing fires. Replaced when the Feed is rebuilt (item 14). DECISIONS D4.
 */
const EVENT = 'apex:feed-upload';

export function requestFeedUpload(): void {
  window.dispatchEvent(new Event(EVENT));
}

export function onFeedUploadRequest(handler: () => void): () => void {
  window.addEventListener(EVENT, handler);
  return () => window.removeEventListener(EVENT, handler);
}
