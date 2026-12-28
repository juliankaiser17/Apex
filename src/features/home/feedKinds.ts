/**
 * What a post is, and which posts each Home tab shows (DECISIONS D67).
 * - card: the author posted the card itself: "Post to feed" after a scan (no upload of its own; the feed query then
 *   falls back to the card's photo), or "Post" on a card in the Garage (the card's photo, uploaded as CARD_PHOTO);
 * - photo: the author posted a picture or a video. It stays a picture, also with a tagged car (owner, 2026-12-28).
 */
import type { FeedPost } from '../../types/apex';
import type { FeedTab } from '../feed/feedPages';

export type PostKind = 'card' | 'photo';

/** The name the composer gives a posted card's photo; uploads are stored as <user>/<time>_<index>_<name>. */
export const CARD_PHOTO = 'card.jpg';
const CARD_UPLOAD = /\/\d+_\d+_card\.[a-z0-9]+(\?|$)/i;

export function postKind(p: FeedPost): PostKind {
  if (!p.card || p.mediaType === 'video') return 'photo';
  return !p.mediaUrl || p.mediaUrl === p.card.imageUrl || CARD_UPLOAD.test(p.mediaUrl) ? 'card' : 'photo';
}

export function postsFor(tab: FeedTab, posts: FeedPost[], friendIds: string[] | null, blocked: string[] = []): FeedPost[] {
  const hidden = new Set(blocked);
  const seen = hidden.size ? posts.filter(p => !hidden.has(p.user.id)) : posts;
  if (tab === 'forYou') return seen;
  if (tab === 'friends') {
    const ids = new Set(friendIds ?? []);
    return seen.filter(p => ids.has(p.user.id));
  }
  const kind: PostKind = tab === 'cards' ? 'card' : 'photo';
  return seen.filter(p => postKind(p) === kind);
}

/** The real specs of a card; missing ones are left out, never made up. */
export function realSpecs(card: { horsepower?: number; topSpeedKmH?: number; zeroToHundredSec?: number }, mph = false): [string, string][] {
  const out: [string, string][] = [];
  const has = (n: number | undefined): n is number => typeof n === 'number' && Number.isFinite(n) && n > 0;
  if (has(card.horsepower)) out.push([Math.round(card.horsepower).toLocaleString('en-US'), 'hp']);
  if (has(card.topSpeedKmH)) out.push([String(Math.round(mph ? card.topSpeedKmH * 0.621371 : card.topSpeedKmH)), mph ? 'mph' : 'km/h']);
  if (has(card.zeroToHundredSec)) out.push([card.zeroToHundredSec.toFixed(1), mph ? 's to 62' : 's to 100']);
  return out;
}

const known = (s: string | undefined) => (s && !/^unknown$/i.test(s.trim()) ? s.trim() : '');

export function carName(card: { make?: string; model?: string } | undefined): { make: string; model: string } {
  return { make: known(card?.make), model: known(card?.model) };
}

export const placeOf = (city: string | undefined) => known(city);
