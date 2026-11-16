/**
 * Bridge from the new Profile to the old Feed screen's sub-tabs (Ranks, Friends). Those tabs are local state inside
 * the old SocialScreen and the store is protected (OQ-1), so the request is parked here and SocialScreen takes it
 * when it mounts. Only the new UI sets it, so nothing changes with NEW_UI off. Removed when Rank (item 5) and
 * Friends (item 6) are rebuilt.
 */
import { useApexStore } from '../../store/useApexStore';

export type SocialSubTab = 'activity' | 'leaderboard' | 'friends' | 'profile';

let pending: SocialSubTab | null = null;

export function openSocialSubTab(tab: SocialSubTab): void {
  pending = tab;
  useApexStore.getState().setActiveTab('social');
}

/** Called once by SocialScreen for its initial sub-tab. */
export function takePendingSocialSubTab(): SocialSubTab | null {
  const tab = pending;
  pending = null;
  return tab;
}
