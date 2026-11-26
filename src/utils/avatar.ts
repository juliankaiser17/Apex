/**
 * Default avatar (legal sprint A7; docs/legal/ASSET_LICENCES.md).
 * Until now a user without a photo was shown with an Unsplash portrait of a real person
 * (photo-1534528741775-53994a69daeb), the same face for everyone. The Unsplash licence does not cover using a
 * recognisable person like that (Terms §5), and it made many accounts look like one real woman. Now: our own neutral
 * icon. Old values (stored in profiles or still produced by the protected store's fallback) are recognised and
 * replaced on screen; nothing new is saved with it.
 */
export const STOCK_AVATAR_ID = 'photo-1534528741775-53994a69daeb';
export const DEFAULT_AVATAR = '/avatar-default.svg';

/** True for "no real photo": the old stock portrait or our own default icon. */
export function isStockAvatar(url: unknown): boolean {
  return typeof url === 'string' && (url.includes(STOCK_AVATAR_ID) || url === DEFAULT_AVATAR);
}

/** The picture to show: the user's own photo, or our neutral default. */
export function avatarSrc(url: string | null | undefined): string {
  return !url || isStockAvatar(url) ? DEFAULT_AVATAR : url;
}

/** What to save: never the stock portrait or the default icon (null = "no photo"). */
export function avatarToSave(url: string | null | undefined): string | null {
  return !url || isStockAvatar(url) ? null : url;
}
