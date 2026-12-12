/**
 * Old jumps into the Feed's sub-tabs, redirected to the new places (navigation map, D54):
 * - 'leaderboard' → the Leaderboard layer; 'friends' → the Friends layer; 'profile' → the Profile tab;
 * - 'activity' → the feed (Home).
 * With NEW_UI off the old behaviour stays: the request is parked and the old SocialScreen takes it when it mounts.
 */
import { useApexStore } from '../../store/useApexStore';
import { isNewUiEnabled } from '../../ui/flags';
import { openFriends, openRankBoard } from '../social/socialLayers';

export type SocialSubTab = 'activity' | 'leaderboard' | 'friends' | 'profile';

let pending: SocialSubTab | null = null;

export function openSocialSubTab(tab: SocialSubTab): void {
  if (isNewUiEnabled()) {
    if (tab === 'leaderboard') return openRankBoard();
    if (tab === 'friends') return openFriends();
    useApexStore.getState().setActiveTab(tab === 'profile' ? 'profile' : 'social');
    return;
  }
  pending = tab;
  useApexStore.getState().setActiveTab('social');
}

/** Called once by SocialScreen for its initial sub-tab (old UI). */
export function takePendingSocialSubTab(): SocialSubTab | null {
  const tab = pending;
  pending = null;
  return tab;
}
