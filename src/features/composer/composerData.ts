/**
 * Data for the new post composer (work queue item 7; fix brief F07; png/PostComposer.png; DECISIONS D16).
 *
 * Writes what the old Feed composer wrote (`MediaPostComposerModal`): files to the `social-media` storage bucket under
 * `<user id>/…`, then one `posts` row (user_id, car_id, caption, media_type, media_url, thumbnail_url). Changes:
 * - a failed upload or write is shown with Retry; nothing is "posted" on this phone only (the old one did that);
 * - "Tag a car" fills `car_id` (the old composer always sent null);
 * - with COMPOSER_EXTRAS on (after the owner applies docs/ui-migration/db/migrations/2026-11-19_posts_composer.sql):
 *   up to 10 items in `post_media` (alt text, crop), and the post options (visibility, who can comment, sharing,
 *   location label and delay). With it off the app writes only today's columns.
 * "Start a hunt" is not offered: hunts have no server side (DECISIONS D16).
 */
import { isValidUuid, supabase } from '../../lib/supabase';
import type { CarCard, FeedPost, UserProfile } from '../../types/apex';
import { prepareImage, UNSUPPORTED_PHOTO, UnsupportedPhotoError, UPLOAD_CACHE_CONTROL, VIDEO_MAX_SECONDS, videoDuration } from '../media/prepareImage';
import { prepareVideoForUpload } from '../media/stripMp4Metadata';
import type { BlurRect } from '../media/prepareImage';

export const CAPTION_MAX = 500;
export const ALT_MAX = 300;
export const MAX_MEDIA_EXTRAS = 10;
export const IMAGE_MAX_BYTES = 15 * 1024 * 1024;
export const VIDEO_MAX_BYTES = 50 * 1024 * 1024;
export const BUCKET = 'social-media';
export const ACCEPT = 'image/jpeg,image/png,image/webp,video/mp4,video/quicktime,video/webm';

export type Aspect = '1:1' | '4:5' | '16:9' | 'original';
export const ASPECTS: Aspect[] = ['1:1', '4:5', '16:9', 'original'];
export type CommentPolicy = 'everyone' | 'friends' | 'nobody';
export type Visibility = 'public' | 'friends';
export type LocationMode = 'exact' | 'radius' | 'hidden';

export interface MediaItem {
  key: string;
  file: File | null;
  kind: 'image' | 'video';
  previewUrl: string;
  /** Local frame for a video (data URL), uploaded next to it. */
  thumbDataUrl: string | null;
  status: 'uploading' | 'done' | 'failed';
  path: string | null;
  url: string | null;
  thumbPath: string | null;
  thumbUrl: string | null;
  alt: string;
  aspect: Aspect;
  /** legal sprint A5: areas the poster blurred (plates, faces); baked into the uploaded photo */
  blur?: BlurRect[];
}

export interface ComposerOptions {
  showLocation: boolean;
  allowSharing: boolean;
  commentPolicy: CommentPolicy;
  visibility: Visibility;
}

export const DEFAULT_OPTIONS: ComposerOptions = { showLocation: false, allowSharing: true, commentPolicy: 'everyone', visibility: 'public' };

export const composerCopy = {
  title: 'New post',
  close: 'Close',
  post: 'Post',
  posting: 'Posting',
  media: (n: number, max: number) => (max > 1 ? `Media · ${n} of ${max}` : 'Media'),
  add: 'Add',
  addLabel: 'Add a photo or video',
  remove: (i: number) => `Remove item ${i}`,
  select: (i: number) => `Item ${i}. Select for crop and alt text`,
  retryItem: 'Retry upload',
  reorder: 'Drag to reorder.',
  uploading: (i: number, n: number) => `Uploading ${i} of ${n}.`,
  uploaded: (n: number) => (n === 1 ? 'Uploaded.' : `${n} uploaded.`),
  failedItems: (n: number) => `${n} upload${n === 1 ? '' : 's'} failed. Tap the item to retry, or remove it.`,
  aspect: { '1:1': '1:1', '4:5': '4:5', '16:9': '16:9', original: 'Original' } as Record<Aspect, string>,
  aspectGroup: 'Crop',
  caption: 'Caption',
  captionPlaceholder: 'Tell other spotters about this car',
  counter: (n: number) => `${n} / ${CAPTION_MAX}`,
  tagCar: 'Tag a car',
  chooseCar: 'Choose a card',
  change: 'Change',
  notInGarage: 'Not in my garage',
  notInGarageSub: 'The post is not linked to a card',
  notSaved: 'Not saved to your account, cannot be linked',
  noCards: 'Your garage is empty. Scan a car to tag it.',
  options: 'Options',
  showLocation: 'Show location',
  // Exact is not offered (D19): any shown label is approximate and the server holds it back at least 5 minutes
  locationShown: (label: string) => `Shown as: ${label}, approx. · visible after 5 minutes (your privacy setting)`,
  locationHidden: 'Hidden by your privacy setting (Settings › Location).',
  locationNoCity: 'Your city is not set, so there is nothing to show.',
  allowSharing: 'Allow sharing',
  whoComments: 'Who can comment',
  commentOptions: { everyone: 'Everyone', friends: 'Friends', nobody: 'Nobody' } as Record<CommentPolicy, string>,
  visibility: 'Visibility',
  visibilityOptions: { public: 'Public', friends: 'Friends' } as Record<Visibility, string>,
  altText: 'Alt text',
  altFor: (i: number, kind: 'image' | 'video') => `· ${kind === 'video' ? 'video' : 'photo'} ${i}`,
  altPlaceholder: 'Describe the photo for people who cannot see it',
  saveDraft: 'Save draft',
  draftSaved: 'Draft saved',
  draftRestored: 'Draft restored. Photos and videos are not kept in drafts; add them again.',
  discardTitle: 'Discard this post?',
  discardBody: 'Save it as a draft to finish it later.',
  discard: 'Discard',
  keepEditing: 'Keep editing',
  posted: 'Posted',
  needMedia: 'Add a photo or video to post.',
  // legal sprint A5: a required check before every post (no number plates, faces or homes of other people)
  safetyCheck: 'No readable number plates, faces of other people or home addresses',
  safetyCheckSub: 'Blur them or pick another photo. Posts that show them can be removed.',
  safetyNeeded: 'Confirm there are no readable number plates, faces or home addresses.',
  blurButton: 'Blur plates or faces',
  blurEdit: (n: number) => (n === 1 ? 'Blurred: 1 area · Edit' : `Blurred: ${n} areas · Edit`),
  blurring: 'Applying blur…',
  blurFailed: "Couldn't apply the blur. Try again.",
  waitUploads: 'Wait for the uploads to finish.',
  fixUploads: 'An upload failed. Retry it or remove it.',
  tooLong: (n: number) => `The caption is ${n} characters too long.`,
  signIn: 'Sign in to post.',
  badType: 'Use a JPEG, PNG or WebP photo, or an MP4, MOV or WebM video.',
  tooBig: (mb: string, video: boolean) => `That file is ${mb} MB. The limit is ${video ? '50 MB for videos' : '15 MB for photos'}.`,
  tooLongVideo: (s: number) => `That video is ${s} seconds. The limit is ${VIDEO_MAX_SECONDS} seconds.`,
  tooMany: (max: number) => `You can add up to ${max} ${max === 1 ? 'item' : 'items'}.`,
  unsupportedPhoto: UNSUPPORTED_PHOTO,
  postFailed: 'Could not post. Check your connection and try again.',
  suggestions: 'Suggestions',
} as const;

// ── validation ────────────────────────────────────────────────────────────────────────────────────────────────

export function fileProblem(file: File): string | null {
  const video = file.type.startsWith('video/') || /\.(mp4|mov|webm)$/i.test(file.name);
  const image = /^image\/(jpeg|png|webp)$/.test(file.type) || /\.(jpe?g|png|webp)$/i.test(file.name);
  if (!video && !image) return composerCopy.badType;
  const limit = video ? VIDEO_MAX_BYTES : IMAGE_MAX_BYTES;
  if (file.size > limit) return composerCopy.tooBig((file.size / (1024 * 1024)).toFixed(1), video);
  return null;
}

/** On pick, for a video: too long (over 60 s) is refused. Unreadable length is allowed (the 50 MB cap still holds). */
export async function videoProblem(file: File): Promise<string | null> {
  const d = await videoDuration(file);
  return d !== null && d > VIDEO_MAX_SECONDS + 0.5 ? composerCopy.tooLongVideo(Math.round(d)) : null;
}

export const kindOf = (file: File): 'image' | 'video' => (file.type.startsWith('video/') || /\.(mp4|mov|webm)$/i.test(file.name) ? 'video' : 'image');

/** Why Post is not available yet, or null when it is. */
export function postProblem(input: { signedIn: boolean; media: MediaItem[]; caption: string }): string | null {
  if (!input.signedIn) return composerCopy.signIn;
  if (input.media.length === 0) return composerCopy.needMedia;
  if (input.media.some(m => m.status === 'failed')) return composerCopy.fixUploads;
  if (input.media.some(m => m.status !== 'done')) return composerCopy.waitUploads;
  if (input.caption.length > CAPTION_MAX) return composerCopy.tooLong(input.caption.length - CAPTION_MAX);
  return null;
}

// ── location ──────────────────────────────────────────────────────────────────────────────────────────────────

/** What "Show location" would show, from your privacy setting (Settings › Location) and your city. */
export function locationState(mode: LocationMode, city: string | null | undefined): { available: boolean; text: string; label: string | null } {
  const label = (city || '').trim() || null;
  if (mode === 'hidden') return { available: false, text: composerCopy.locationHidden, label: null };
  if (!label) return { available: false, text: composerCopy.locationNoCity, label: null };
  return { available: true, text: composerCopy.locationShown(label), label };
}

// ── mentions and tags ─────────────────────────────────────────────────────────────────────────────────────────

/** The @handle or #tag being typed at the caret, or null. */
export function tokenAt(text: string, caret: number): { kind: '@' | '#'; query: string; start: number } | null {
  const before = text.slice(0, caret);
  const m = /(^|\s)([@#])([a-z0-9_.]{0,30})$/i.exec(before);
  if (!m) return null;
  return { kind: m[2] as '@' | '#', query: m[3].toLowerCase(), start: caret - m[3].length - 1 };
}

/** #tags from your own garage (makes and models), matching the typed prefix. */
export function tagSuggestions(garage: CarCard[], query: string, limit = 5): string[] {
  const seen = new Set<string>();
  for (const c of garage) {
    for (const v of [c.make, c.model]) {
      const tag = (v || '').toLowerCase().replace(/[^a-z0-9_]/g, '');
      if (tag.length >= 2 && tag.startsWith(query)) seen.add(tag);
    }
  }
  return [...seen].sort().slice(0, limit);
}

/** @handles of spotters whose username starts with the typed prefix (server). */
export async function mentionSuggestions(query: string, meId: string, limit = 5): Promise<string[]> {
  if (query.length < 1) return [];
  const { data, error } = await supabase.from('profiles').select('username').ilike('username', `${query}%`).neq('id', meId).order('username').limit(limit);
  if (error) return [];
  return ((data as Array<{ username?: string }> | null) ?? []).map(r => String(r.username || '').replace(/^@/, '')).filter(Boolean);
}

// ── drafts (text and choices only; files cannot be kept) ──────────────────────────────────────────────────────

export interface Draft {
  caption: string;
  carId: string | null;
  notInGarage: boolean;
  options: ComposerOptions;
}

const draftKey = (userId: string) => `apex.composerDraft.${userId || 'guest'}`;

export function loadDraft(userId: string): Draft | null {
  try {
    const raw = localStorage.getItem(draftKey(userId));
    if (!raw) return null;
    const d = JSON.parse(raw) as Partial<Draft>;
    return {
      caption: typeof d.caption === 'string' ? d.caption.slice(0, CAPTION_MAX * 2) : '',
      carId: typeof d.carId === 'string' ? d.carId : null,
      notInGarage: d.notInGarage === true,
      options: { ...DEFAULT_OPTIONS, ...d.options },
    };
  } catch {
    return null;
  }
}

export function saveDraft(userId: string, d: Draft): void {
  try {
    localStorage.setItem(draftKey(userId), JSON.stringify(d));
  } catch {
    /* storage full or blocked: nothing saved */
  }
}

export function clearDraft(userId: string): void {
  try {
    localStorage.removeItem(draftKey(userId));
  } catch {
    /* ignore */
  }
}

// ── media ─────────────────────────────────────────────────────────────────────────────────────────────────────

/** A still frame from a video (after the user picked it; nothing is decoded before). Null if the browser can't. */
export function videoFrame(previewUrl: string): Promise<string | null> {
  return new Promise(resolve => {
    const v = document.createElement('video');
    let done = false;
    const finish = (r: string | null) => {
      if (done) return;
      done = true;
      v.removeAttribute('src');
      v.load();
      resolve(r);
    };
    v.preload = 'metadata';
    v.muted = true;
    v.playsInline = true;
    v.src = previewUrl;
    v.onloadeddata = () => {
      v.currentTime = Math.min(0.5, (v.duration || 1) / 2);
    };
    v.onseeked = () => {
      try {
        const w = Math.min(720, v.videoWidth || 640);
        const h = Math.round((w / (v.videoWidth || 640)) * (v.videoHeight || 360));
        const c = document.createElement('canvas');
        c.width = w;
        c.height = h;
        c.getContext('2d')?.drawImage(v, 0, 0, w, h);
        finish(c.toDataURL('image/jpeg', 0.8));
      } catch {
        finish(null);
      }
    };
    v.onerror = () => finish(null);
    window.setTimeout(() => finish(null), 5000);
  });
}

const safeName = (name: string) => name.replace(/[^a-zA-Z0-9._-]/g, '_').slice(-60);
const publicUrl = (path: string) => supabase.storage.from(BUCKET).getPublicUrl(path).data.publicUrl;

/** Uploads one item (and a video's frame). Resolves with the stored paths and URLs; throws on failure. */
export async function uploadItem(userId: string, item: MediaItem, index: number): Promise<Pick<MediaItem, 'path' | 'url' | 'thumbPath' | 'thumbUrl'>> {
  if (!item.file) throw new Error('no file');
  const stamp = `${userId}/${Date.now()}_${index}`;
  let thumbPath: string | null = null;
  let thumbUrl: string | null = null;
  // Photos: shrink to ≤1600 px / ≤300 KB and add a 400 px grid thumbnail (src/features/media/prepareImage.ts).
  // A photo this browser cannot decode is never uploaded (it would go up full size, with its metadata):
  // `UnsupportedPhotoError`, and the sheet removes the item with a message.
  if (item.kind === 'image') {
    let prepared: Awaited<ReturnType<typeof prepareImage>>;
    try {
      prepared = await prepareImage(item.file, { blur: item.blur });
    } catch {
      throw new UnsupportedPhotoError();
    }
    const { full, thumb } = prepared;
    const base = safeName(item.file.name).replace(/\.[^.]+$/, '') || 'photo';
    const path = `${stamp}_${base}.${full.ext}`;
    const up = await supabase.storage.from(BUCKET).upload(path, full.blob, { cacheControl: UPLOAD_CACHE_CONTROL, upsert: false, contentType: full.type });
    if (up.error) throw up.error;
    const stored = up.data?.path || path;
    try {
      const tp = `${stamp}_${base}_thumb.${thumb.ext}`;
      const t = await supabase.storage.from(BUCKET).upload(tp, thumb.blob, { cacheControl: UPLOAD_CACHE_CONTROL, upsert: false, contentType: thumb.type });
      if (!t.error) {
        thumbPath = t.data?.path || tp;
        thumbUrl = publicUrl(thumbPath);
      }
    } catch {
      /* grids fall back to the full image */
    }
    return { path: stored, url: publicUrl(stored), thumbPath, thumbUrl };
  }
  const path = `${stamp}_${safeName(item.file.name)}`;
  // legal sprint A5: a video goes up without its location / device metadata, or not at all (UnsupportedVideoError)
  const body = item.kind === 'video' ? await prepareVideoForUpload(item.file) : item.file;
  const up = await supabase.storage.from(BUCKET).upload(path, body, { cacheControl: UPLOAD_CACHE_CONTROL, upsert: false, contentType: item.file.type || undefined });
  if (up.error) throw up.error;
  const url = publicUrl(up.data?.path || path);
  if (item.kind === 'video' && item.thumbDataUrl) {
    try {
      const blob = await (await fetch(item.thumbDataUrl)).blob();
      const tp = `${userId}/${Date.now()}_${index}_thumb.jpg`;
      const t = await supabase.storage.from(BUCKET).upload(tp, blob, { cacheControl: UPLOAD_CACHE_CONTROL, contentType: 'image/jpeg', upsert: false });
      if (!t.error) {
        thumbPath = t.data?.path || tp;
        thumbUrl = publicUrl(thumbPath);
      }
    } catch {
      /* the post still works with the video alone */
    }
  }
  return { path: up.data?.path || path, url, thumbPath, thumbUrl };
}

/** Best effort: removes uploaded files of a discarded post. */
export async function removeUploads(items: MediaItem[]): Promise<void> {
  const paths = items.flatMap(m => [m.path, m.thumbPath]).filter((p): p is string => !!p);
  if (paths.length) await supabase.storage.from(BUCKET).remove(paths).catch(() => undefined);
}

// ── post ──────────────────────────────────────────────────────────────────────────────────────────────────────

export interface PublishInput {
  user: Pick<UserProfile, 'id' | 'username' | 'avatarUrl' | 'level'>;
  media: MediaItem[];
  caption: string;
  car: CarCard | null;
  options: ComposerOptions;
  location: { mode: LocationMode; label: string | null };
  extras: boolean;
}

/** Writes the post (and its media rows with extras). Returns the feed entry; throws when nothing was posted. */
export async function publishPost(input: PublishInput, now = new Date()): Promise<FeedPost> {
  const first = input.media[0];
  const caption = input.caption.trim();
  const row: Record<string, unknown> = {
    user_id: input.user.id,
    car_id: input.car && isValidUuid(input.car.id) ? input.car.id : null,
    caption: caption || null,
    media_type: first.kind,
    media_url: first.url,
    thumbnail_url: first.thumbUrl || first.url,
    likes_count: 0,
    comments_count: 0,
  };
  if (input.extras) {
    const loc = input.options.showLocation && input.location.label && input.location.mode !== 'hidden';
    Object.assign(row, {
      visibility: input.options.visibility,
      comment_policy: input.options.commentPolicy,
      allow_sharing: input.options.allowSharing,
      show_location: Boolean(loc),
      location_label: loc ? input.location.label : null,
      location_precision: loc ? 'approx' : null, // the server stores 'approx' whatever is sent (D19, D20)
      location_visible_at: loc ? new Date(now.getTime() + 5 * 60000).toISOString() : null,
    });
  }
  const { data, error } = await supabase.from('posts').insert([row]).select('id, created_at').single();
  if (error || !data) throw error ?? new Error('no post');
  const postId = String((data as { id: unknown }).id);
  if (input.extras) {
    const rows = input.media.map((m, i) => ({
      post_id: postId,
      item_index: i,
      media_type: m.kind,
      media_url: m.url,
      thumbnail_url: m.thumbUrl || (m.kind === 'image' ? m.url : null),
      alt_text: m.alt.trim().slice(0, ALT_MAX) || null,
      aspect: m.aspect,
    }));
    const media = await supabase.from('post_media').insert(rows);
    if (media.error) {
      // all or nothing: a post without its other photos and alt text is not what the user wrote
      await supabase.from('posts').delete().eq('id', postId);
      throw media.error;
    }
  }
  return {
    id: postId,
    user: { id: input.user.id, username: input.user.username, avatarUrl: input.user.avatarUrl, level: input.user.level || 1 },
    mediaType: first.kind,
    mediaUrl: first.url || '',
    thumbnailUrl: first.thumbUrl || first.url || '',
    caption: caption || undefined,
    likesCount: 0,
    commentsCount: 0,
    isLiked: false,
    createdAt: 'Just now',
    comments: [],
    ...(input.car && isValidUuid(input.car.id) ? { card: input.car } : {}),
  } as FeedPost;
}
