/**
 * Your profile privacy (Update 1, D53; migration 2026-12-06_profile_settings.sql, live since 2026-12-10):
 * - who can see your profile's collection: Public / Friends / Private (profiles.profile_visibility);
 * - hide your collection's value (profiles.hide_collection_value).
 * Read from your own profile row (public columns), saved only through save_profile_settings(); the server enforces
 * them (get_public_profile, apex_can_see_collection, garage RLS). A failed save keeps the old value and says so.
 */
import { create } from 'zustand';
import { isValidUuid, supabase } from '../../lib/supabase';
import { useApexStore } from '../../store/useApexStore';
import type { ProfileVisibility } from '../../types/dbUpdate1';

export interface ProfilePrivacyState {
  userId: string | null;
  visibility: ProfileVisibility;
  hideValue: boolean;
  loaded: boolean;
  saving: boolean;
  error: string | null;
}

export const privacyCopy = {
  who: 'Who can see your profile',
  whoDesc: 'Your rank is always shown. Stats, cards and posts follow this setting.',
  options: [
    { value: 'public' as const, label: 'Everyone' },
    { value: 'friends' as const, label: 'Friends' },
    { value: 'private' as const, label: 'Only me' },
  ],
  hideValue: 'Hide collection value',
  hideValueDesc: 'Others never see what your garage is worth.',
  saveFailed: 'Could not save. Check your connection.',
  guest: 'Sign in to change this.',
} as const;

export const useProfilePrivacy = create<ProfilePrivacyState>(() => ({
  userId: null,
  visibility: 'public',
  hideValue: false,
  loaded: false,
  saving: false,
  error: null,
}));

function me(): string | null {
  const id = useApexStore.getState().user?.id;
  return id && isValidUuid(id) ? id : null;
}

export async function loadProfilePrivacy(): Promise<void> {
  const uid = me();
  if (!uid) {
    useProfilePrivacy.setState({ userId: null, visibility: 'public', hideValue: false, loaded: false, error: null });
    return;
  }
  try {
    const { data, error } = await supabase.from('profiles').select('profile_visibility, hide_collection_value').eq('id', uid).maybeSingle();
    if (error || !data || me() !== uid) return;
    const row = data as { profile_visibility?: unknown; hide_collection_value?: unknown };
    const v = row.profile_visibility;
    useProfilePrivacy.setState({
      userId: uid,
      visibility: v === 'friends' || v === 'private' ? v : 'public',
      hideValue: row.hide_collection_value === true,
      loaded: true,
      error: null,
    });
  } catch {
    /* offline: keep what we have */
  }
}

/** Saves one change; the screen shows it at once and goes back if the server refuses. */
export async function saveProfilePrivacy(change: { visibility?: ProfileVisibility; hideValue?: boolean }): Promise<boolean> {
  const uid = me();
  if (!uid) return false;
  const before = useProfilePrivacy.getState();
  useProfilePrivacy.setState({
    saving: true,
    error: null,
    ...(change.visibility ? { visibility: change.visibility } : {}),
    ...(change.hideValue !== undefined ? { hideValue: change.hideValue } : {}),
  });
  const args: Record<string, unknown> = {};
  if (change.visibility) args.p_profile_visibility = change.visibility;
  if (change.hideValue !== undefined) args.p_hide_collection_value = change.hideValue;
  let ok = false;
  try {
    const { error } = await supabase.rpc('save_profile_settings', args);
    ok = !error;
  } catch {
    ok = false;
  }
  if (ok) useProfilePrivacy.setState({ saving: false, userId: uid, loaded: true });
  else useProfilePrivacy.setState({ saving: false, visibility: before.visibility, hideValue: before.hideValue, error: privacyCopy.saveFailed });
  return ok;
}
