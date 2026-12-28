/**
 * Full-screen social layers, opened from anywhere (navigation map, owner 2026-12-11; DECISIONS D54). One stack,
 * drawn by SocialLayerHost.tsx (mounted once in App, new UI only): another user's profile, a chat, the messages
 * inbox, spotter search, a post, the rank ladder, the leaderboard, Friends · Requests, All stats, Edit profile and
 * Profile looks (D62).
 *
 * Rules: back is top left on every layer; Android back / Escape close the top one (each layer registers with the
 * overlay stack). Opening a layer that is already in the stack (same kind and key) closes everything above it instead
 * of stacking a copy (profile → chat → "view profile" goes back to that profile).
 */
import { create } from 'zustand';
import type { ConversationRecipient } from '../profile/PublicProfileScreen';

export interface ProfileTarget {
  userId?: string | null;
  username?: string | null;
}

export type SocialLayer =
  | { kind: 'profile'; target: ProfileTarget }
  | { kind: 'chat'; recipient: ConversationRecipient }
  | { kind: 'inbox' }
  | { kind: 'search' }
  | { kind: 'post'; postId: string; comments?: boolean }
  | { kind: 'ladder' }
  | { kind: 'rankBoard' }
  | { kind: 'friends' }
  | { kind: 'stats' }
  | { kind: 'editProfile' }
  | { kind: 'looks' }
  | { kind: 'animations' };

export type StackedLayer = SocialLayer & { id: number };

interface SocialLayersState {
  stack: StackedLayer[];
}

export const useSocialLayers = create<SocialLayersState>(() => ({ stack: [] }));

let seq = 1;

function keyOf(l: SocialLayer): string {
  if (l.kind === 'profile') return `profile:${l.target.userId || ''}|${(l.target.username || '').toLowerCase()}`;
  if (l.kind === 'chat') return `chat:${l.recipient.id}`;
  if (l.kind === 'post') return `post:${l.postId}`;
  return l.kind;
}

export function openLayer(layer: SocialLayer): void {
  const { stack } = useSocialLayers.getState();
  const k = keyOf(layer);
  const at = stack.findIndex(l => keyOf(l) === k);
  if (at >= 0) {
    useSocialLayers.setState({ stack: stack.slice(0, at + 1) });
    return;
  }
  useSocialLayers.setState({ stack: [...stack, { ...layer, id: seq++ } as StackedLayer] });
}

export function closeLayer(id: number): void {
  useSocialLayers.setState(s => ({ stack: s.stack.filter(l => l.id !== id) }));
}

export function closeAllLayers(): void {
  useSocialLayers.setState({ stack: [] });
}

export const openProfile = (target: ProfileTarget) => openLayer({ kind: 'profile', target });
export const openChat = (recipient: ConversationRecipient) => openLayer({ kind: 'chat', recipient });
export const openInbox = () => openLayer({ kind: 'inbox' });
export const openSearch = () => openLayer({ kind: 'search' });
export const openPost = (postId: string, comments = false) => openLayer({ kind: 'post', postId, comments });
export const openLadder = () => openLayer({ kind: 'ladder' });
export const openRankBoard = () => openLayer({ kind: 'rankBoard' });
export const openFriends = () => openLayer({ kind: 'friends' });
export const openAllStats = () => openLayer({ kind: 'stats' });
export const openEditProfile = () => openLayer({ kind: 'editProfile' });
export const openLooks = () => openLayer({ kind: 'looks' });
/** Settings › App › Animations (D67); also opened by the one-time tip. */
export const openAnimations = () => openLayer({ kind: 'animations' });
