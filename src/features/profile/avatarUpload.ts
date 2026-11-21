/**
 * Profile photo (review fix 8, DECISIONS D26).
 *
 * The server keeps a profile photo only when it is empty or a file in our `social-media` bucket under the user's own
 * folder (the profile guard in `db/migrations/2026-11-21_cost_guards.sql`). Any other link would make every viewer's
 * phone load an image from someone else's server, which tells that server the viewer's IP address (their rough
 * area) and when they looked. So a picked photo is re-encoded on the phone (`prepareImage`: no metadata, 400 px) and
 * uploaded here; typed links and the third-party preset pictures are gone.
 */
import { isValidUuid, supabase } from '../../lib/supabase';
import { prepareImage, UNSUPPORTED_PHOTO, UPLOAD_CACHE_CONTROL } from '../media/prepareImage';

export const AVATAR_BUCKET = 'social-media';

export const avatarCopy = {
  upload: 'Upload Photo',
  uploading: 'Uploading…',
  remove: 'Remove photo',
  signIn: 'Sign in to add a profile photo.',
  failed: 'Could not upload your photo. Check your connection and try again.',
  unsupported: UNSUPPORTED_PHOTO,
} as const;

export type AvatarProblem = 'signIn' | 'unsupported' | 'failed';

export class AvatarUploadError extends Error {
  readonly problem: AvatarProblem;
  constructor(problem: AvatarProblem) {
    super(avatarCopy[problem]);
    this.problem = problem;
  }
}

/** True for what the server keeps as this user's photo: nothing, or a file in our bucket under their own folder. */
export function isOwnStorageAvatar(url: string | null | undefined, userId: string): boolean {
  if (!url) return true;
  if (!isValidUuid(userId) || url.includes('..')) return false;
  const folder = supabase.storage.from(AVATAR_BUCKET).getPublicUrl(`${userId}/`).data.publicUrl;
  return url.startsWith(folder);
}

/** Re-encodes the picked photo (400 px, no metadata) and uploads it; resolves with its public URL. */
export async function uploadAvatar(userId: string, file: Blob, now = Date.now()): Promise<string> {
  if (!isValidUuid(userId)) throw new AvatarUploadError('signIn');
  let prepared: Awaited<ReturnType<typeof prepareImage>>;
  try {
    prepared = await prepareImage(file);
  } catch {
    throw new AvatarUploadError('unsupported');
  }
  const { thumb } = prepared;
  const path = `${userId}/avatar_${now}.${thumb.ext}`;
  const up = await supabase.storage
    .from(AVATAR_BUCKET)
    .upload(path, thumb.blob, { cacheControl: UPLOAD_CACHE_CONTROL, upsert: false, contentType: thumb.type });
  if (up.error) throw new AvatarUploadError('failed');
  return supabase.storage.from(AVATAR_BUCKET).getPublicUrl(up.data?.path || path).data.publicUrl;
}
