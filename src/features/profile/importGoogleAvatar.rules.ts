/** Pure rules for importGoogleAvatar.ts (1.1.1 item 4), kept apart so they run in Node tests. */
import { avatarToSave } from '../../utils/avatar';

const FINAL = new Set(['imported', 'already', 'has_photo', 'no_picture', 'refused']);

export type ImportState = {
  authenticated: boolean;
  uid: string | null;
  onboardingCompleted: boolean;
  avatarUrl: string | null | undefined;
  providers: string[];
  alreadyDone: boolean;
};

/** Pure: should this phone ask the server to import the Google photo now? */
export function shouldImportGoogleAvatar(s: ImportState): boolean {
  return Boolean(
    s.authenticated && s.uid && s.onboardingCompleted && !s.alreadyDone &&
      !avatarToSave(s.avatarUrl) && s.providers.includes('google'),
  );
}

/** Pure: a server answer that ends the asking for this account on this phone. */
export function isFinalImportStatus(status: unknown): boolean {
  return typeof status === 'string' && FINAL.has(status);
}
