/**
 * Bridge from the new Feed header's Upload button to the old Feed screen's create sheet, which is local state in
 * SocialScreen (the store is protected, OQ-1, so no store field is added). Only the new header sends it; with NEW_UI
 * off nothing fires. Replaced when the Feed is rebuilt (item 14). DECISIONS D4.
 */
const EVENT = 'apex:feed-upload';

/** D54: card detail "Post" opens the composer with this car picked and its photo added. */
export interface FeedUploadRequest {
  carId?: string;
  photoUrl?: string | null;
}

// Also used directly as an onClick handler: a click event is not a request (no carId), so it opens an empty composer.
export function requestFeedUpload(req?: unknown): void {
  const r = req && typeof req === 'object' && typeof (req as FeedUploadRequest).carId === 'string' ? (req as FeedUploadRequest) : {};
  window.dispatchEvent(new CustomEvent<FeedUploadRequest>(EVENT, { detail: { carId: r.carId, photoUrl: r.photoUrl ?? null } }));
}

export function onFeedUploadRequest(handler: (req: FeedUploadRequest) => void): () => void {
  const h = (e: Event) => handler((e as CustomEvent<FeedUploadRequest>).detail ?? {});
  window.addEventListener(EVENT, h);
  return () => window.removeEventListener(EVENT, h);
}
