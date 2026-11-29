import { getTotalXpProgress } from '../../features/progress/totalXp';
import React, { useState, useEffect, useMemo } from 'react';
import {
  Flame,
  Users,
  Zap,
  Crown, 
  Award, 
  Search, 
  Target, 
  Flag, 
  Globe, 
  UserPlus, 
  X, 
  Check, 
  UserCheck, 
  AlertCircle,
  Clock,
  Plus,
  Sparkles,
  Video,
  Play
} from 'lucide-react';
import { useApexStore } from '../../store/useApexStore';
import { avatarSrc } from '../../utils/avatar';
import type { FeedPost, CarCard, LeaderboardEntry } from '../../types/apex';
import { Card3DDetail } from '../garage/Card3DDetail';
import { CommentsModal } from './CommentsModal';
import { FeedScrollList } from './FeedScrollList';
import { MediaPostComposerModal } from './MediaPostComposerModal';
import { PublicProfileModal } from '../profile/PublicProfileModal';
import { DirectMessageModal } from './DirectMessageModal';
import { SpatialCreationSheet } from './SpatialCreationSheet';
import { ProfileCustomizationModal } from '../profile/ProfileCustomizationModal';
import { BadgesModal } from '../profile/BadgesModal';
import { sounds } from '../../utils/audio';
import { hapticImpact, hapticTap } from '../../utils/haptics';
import { computeAuthoritativeStats } from '../../utils/userStats';
import { THEME } from '../../utils/designTokens';
import { onFeedUploadRequest } from '../../features/header/feedUpload';
import { takePendingSocialSubTab } from '../../features/profile/socialNav';
import { isNewUiEnabled } from '../../ui/flags';
import { fetchIncomingCount } from '../../features/friends/incomingCount';
import { loadComposer, preloadComposer } from '../../features/composer/composerLoader';
import { loadShareSheet, onPostShareRequest } from '../../features/share/shareBridge';

// NEW_UI: other users' profiles open the new screen (item 4b, DECISIONS D13); lazy so the old UI does not load it.
const PublicProfileScreen = React.lazy(() => import('../../features/profile/PublicProfileScreen'));
// NEW_UI: the Ranks sub-tab is the new Rank board (item 5, DECISIONS D14).
const RankBoard = React.lazy(() => import('../../features/rank/RankBoard'));
// NEW_UI: the Friends sub-tab and direct messages are the new Friends board and Chat (item 6, DECISIONS D15).
const FriendsBoard = React.lazy(() => import('../../features/friends/FriendsBoard'));
const ChatScreen = React.lazy(() => import('../../features/chat/ChatScreen'));
// NEW_UI: Upload and "+" open the new post composer (item 7, DECISIONS D16); its chunk loads on pointerdown.
const PostComposerSheet = React.lazy(loadComposer);
// NEW_UI: the Feed's Share opens the new share sheet (item 8, DECISIONS D17).
const ShareSheet = React.lazy(loadShareSheet);

export const SocialScreen: React.FC = () => {
  const user = useApexStore(s => s.user);
  const garage = useApexStore(s => s.garage);
  const feedPosts = useApexStore(s => s.feedPosts);
  const leaderboards = useApexStore(s => s.leaderboards);
  const badges = useApexStore(s => s.badges);
  const friends = useApexStore(s => s.friends);
  const removeFriend = useApexStore(s => s.removeFriend);
  const setScannerOpen = useApexStore(s => s.setScannerOpen);
  const incomingRequests = useApexStore(s => s.incomingRequests);
  const outgoingRequests = useApexStore(s => s.outgoingRequests);
  const fetchFriendRequests = useApexStore(s => s.fetchFriendRequests);
  const sendFriendRequest = useApexStore(s => s.sendFriendRequest);
  const acceptFriendRequest = useApexStore(s => s.acceptFriendRequest);
  const denyFriendRequest = useApexStore(s => s.denyFriendRequest);
  const cancelFriendRequest = useApexStore(s => s.cancelFriendRequest);
  const setSelectedCardForDetail = useApexStore(s => s.setSelectedCardForDetail);

  // NEW_UI Profile "Rank" opens this screen on a sub-tab (src/features/profile/socialNav.ts); null with NEW_UI off.
  const [subTab, setSubTab] = useState<'activity' | 'leaderboard' | 'friends' | 'profile'>(() => takePendingSocialSubTab() ?? 'activity');
  const [selectedCard, setSelectedCard] = useState<CarCard | null>(null);
  const [selectedPostForComments, setSelectedPostForComments] = useState<FeedPost | null>(null);
  const [leaderboardFilter, setLeaderboardFilter] = useState<'global' | 'city' | 'country' | 'friends'>('global');
  const [friendSearch, setFriendSearch] = useState('');
  
  // New Social Flow States
  const [isCreationSheetOpen, setIsCreationSheetOpen] = useState(false);
  // NEW_UI: the new composer (mounted on first open, then kept: F07); the old create sheet otherwise.
  const [composer, setComposer] = useState<'closed' | 'open' | null>(null);
  const openCreate = React.useCallback(() => {
    if (isNewUiEnabled()) setComposer('open');
    else setIsCreationSheetOpen(true);
  }, []);
  // NEW_UI Feed header "Upload" opens the create flow (src/features/header/feedUpload.ts); never fires with NEW_UI off.
  useEffect(() => onFeedUploadRequest(openCreate), [openCreate]);
  // NEW_UI: the share sheet (mounted on first use, then kept so its toasts outlive it)
  const [share, setShare] = useState<{ post: FeedPost; open: boolean } | null>(null);
  useEffect(() => onPostShareRequest(post => setShare({ post, open: true })), []);
  const [isMediaComposerOpen, setIsMediaComposerOpen] = useState(false);
  const [composerInitialPhoto, setComposerInitialPhoto] = useState<string | null>(null);
  const [selectedUserForProfile, setSelectedUserForProfile] = useState<{ userId?: string; username?: string } | null>(null);
  const [activeConversationUser, setActiveConversationUser] = useState<{ id: string; username: string; displayName: string; avatarUrl: string; level: number } | null>(null);

  // Profile Customization & Badges Modals
  const [isCustomizationOpen, setIsCustomizationOpen] = useState(false);
  const [isBadgesModalOpen, setIsBadgesModalOpen] = useState(false);

  // Add Friend Modal State
  const [isAddFriendModalOpen, setIsAddFriendModalOpen] = useState(false);
  const [targetUsernameInput, setTargetUsernameInput] = useState('');
  const [friendModalFeedback, setFriendModalFeedback] = useState<{ type: 'success' | 'error' | ''; message: string }>({ type: '', message: '' });
  const [isSearchingFriend, setIsSearchingFriend] = useState(false);

  // Filter leaderboard by scope (Global, City, Country, Friends)
  const filteredLeaderboard = useMemo(() => {
    let list = [...leaderboards];

    if (leaderboardFilter === 'friends') {
      const friendHandles = new Set(friends.map(f => f.username.toLowerCase()));
      list = list.filter(entry => 
        entry.isUser || 
        entry.username.toLowerCase() === (user.username || '').toLowerCase() || 
        friendHandles.has(entry.username.toLowerCase())
      );
    } else if (leaderboardFilter === 'city') {
      const userCity = (user.city || '').toLowerCase();
      if (userCity) {
        list = list.filter(entry => (entry.city || '').toLowerCase() === userCity || entry.isUser);
      }
    } else if (leaderboardFilter === 'country') {
      const userCountry = (user.country || '').toLowerCase();
      if (userCountry) {
        list = list.filter(entry => (entry.country || '').toLowerCase() === userCountry || entry.isUser);
      }
    }

    return list.map((entry, idx) => ({
      ...entry,
      scopedRank: idx + 1,
      isFriend: friends.some(f => f.username.toLowerCase() === entry.username.toLowerCase())
    }));
  }, [leaderboards, leaderboardFilter, user.city, user.country, user.username, friends]);

  // NEW_UI: requests waiting for you, from the server (the old count is from this phone only; DECISIONS D15).
  const [serverIncoming, setServerIncoming] = useState(0);
  useEffect(() => {
    if (!isNewUiEnabled()) return;
    let alive = true;
    void fetchIncomingCount(user.id).then(n => alive && setServerIncoming(n));
    return () => {
      alive = false;
    };
  }, [user.id]);

  // Poll / refresh friend requests when opening friends tab
  useEffect(() => {
    fetchFriendRequests();
  }, [subTab, fetchFriendRequests]);

  const handleSendFriendRequest = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanHandle = targetUsernameInput.trim().replace(/^@/, '').toLowerCase();
    if (!cleanHandle) return;

    sounds.playTargetLock();
    setIsSearchingFriend(true);
    setFriendModalFeedback({ type: '', message: '' });

    try {
      const res = await sendFriendRequest(cleanHandle);
      if (res.success) {
        sounds.playXpPop();
        setFriendModalFeedback({ type: 'success', message: res.message });
        setTargetUsernameInput('');
        setTimeout(() => {
          setIsAddFriendModalOpen(false);
          setFriendModalFeedback({ type: '', message: '' });
        }, 2200);
      } else {
        setFriendModalFeedback({ type: 'error', message: res.message });
      }
    } catch (err: any) {
      setFriendModalFeedback({ 
        type: 'error', 
        message: err?.message || `Failed to send friend request to @${cleanHandle}.` 
      });
    } finally {
      setIsSearchingFriend(false);
    }
  };

  const activeFeedPosts = feedPosts || [];

  return (
    <>
      {subTab === 'activity' ? (
        <div className="fixed inset-0 top-[calc(var(--sat,28px)+54px)] bottom-[74px] z-10 w-full bg-[var(--apex-bg)] select-none font-apex-ui flex flex-col">
          {/* Top 4-Way Underline Tabs + New Post Button */}
          <div className="shrink-0 px-5 pt-2.5 flex items-center gap-2 font-apex-ui" style={{ background: THEME.bg, borderBottom: `1px solid #1E1F23` }}>
            <div role="tablist" aria-label="Feed sections" className="flex-1 flex gap-6 overflow-x-auto no-scrollbar">
              {[
                { id: 'activity', label: 'Activity', badge: 0 },
                { id: 'leaderboard', label: 'Ranks', badge: 0 },
                { id: 'friends', label: 'Friends', badge: isNewUiEnabled() ? serverIncoming : incomingRequests.length },
                // NEW_UI: the new Profile is the only profile (DECISIONS D10); it opens from Settings
                ...(isNewUiEnabled() ? [] : [{ id: 'profile', label: 'Profile', badge: 0 }]),
              ].map((tab) => {
                const isActive = subTab === tab.id;
                return (
                  <button
                    key={tab.id}
                    role="tab"
                    aria-selected={isActive}
                    onClick={() => {
                      sounds.playTargetLock();
                      setSubTab(tab.id as any);
                    }}
                    className="h-12 shrink-0 text-[15px] flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
                    style={{
                      color: isActive ? THEME.text : THEME.muted,
                      fontWeight: isActive ? 600 : 500,
                      borderBottom: isActive ? `2px solid ${THEME.text}` : '2px solid transparent',
                      marginBottom: -1,
                    }}
                  >
                    {tab.label}
                    {tab.badge > 0 && (
                      <span className="w-4 h-4 rounded-full text-[9px] font-bold flex items-center justify-center" style={{ background: THEME.text, color: THEME.bg }}>
                        {tab.badge}
                      </span>
                    )}
                  </button>
                );
              })}
            </div>

            <button
              onClick={() => {
                hapticImpact('medium');
                sounds.playTargetLock();
                openCreate();
              }}
              onPointerDown={isNewUiEnabled() ? preloadComposer : undefined}
              aria-label="Create Post"
              className="w-10 h-10 rounded-full flex items-center justify-center shrink-0 cursor-pointer active:scale-90 transition-transform"
              style={{ background: THEME.surface, border: `1px solid ${THEME.line}`, color: THEME.text }}
              title="Create Post"
            >
              <Plus className="w-5 h-5" />
            </button>
          </div>

          {/* Scrollable Discovery Feed (classic post list) */}
          <div className="flex-1 min-h-0">
            <FeedScrollList
              posts={activeFeedPosts}
              onOpenCardDetail={(card) => {
                setSelectedCard(card);
                setSelectedCardForDetail(card);
              }}
              onOpenComments={(post) => setSelectedPostForComments(post)}
              onOpenProfile={(userId, username) => setSelectedUserForProfile({ userId, username })}
              onOpenScanner={() => setScannerOpen(true)}
              onFindFriends={() => setSubTab('friends')}
            />
          </div>
        </div>
      ) : (
        <div className={`flex-1 overflow-y-auto px-5 py-4 space-y-4 pb-28 font-apex-ui max-w-md mx-auto${isNewUiEnabled() ? ' w-full' : ''}`} style={{ background: THEME.bg, color: THEME.text }}>
      {/* NEW_UI: w-full, because mx-auto alone sizes this column to its content (short boards were narrow and centred) */}
      {/* Top 4-Way Underline Tabs + New Post Button */}
      <div className="flex items-center gap-2 -mx-5 px-5" style={{ borderBottom: `1px solid #1E1F23` }}>
        <div role="tablist" aria-label="Feed sections" className="flex-1 flex gap-6 overflow-x-auto no-scrollbar">
          {[
            { id: 'activity', label: 'Activity', badge: 0 },
            { id: 'leaderboard', label: 'Ranks', badge: 0 },
            { id: 'friends', label: 'Friends', badge: isNewUiEnabled() ? serverIncoming : incomingRequests.length },
            // NEW_UI: the new Profile is the only profile (DECISIONS D10); it opens from Settings
                ...(isNewUiEnabled() ? [] : [{ id: 'profile', label: 'Profile', badge: 0 }]),
          ].map((tab) => {
            const isActive = subTab === tab.id;
            return (
              <button
                key={tab.id}
                role="tab"
                aria-selected={isActive}
                onClick={() => setSubTab(tab.id as any)}
                className="h-12 shrink-0 text-[15px] flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
                style={{
                  color: isActive ? THEME.text : THEME.muted,
                  fontWeight: isActive ? 600 : 500,
                  borderBottom: isActive ? `2px solid ${THEME.text}` : '2px solid transparent',
                  marginBottom: -1,
                }}
              >
                {tab.label}
                {tab.badge > 0 && (
                  <span className="w-4 h-4 rounded-full text-[9px] font-bold flex items-center justify-center" style={{ background: THEME.text, color: THEME.bg }}>
                    {tab.badge}
                  </span>
                )}
              </button>
            );
          })}
        </div>

        <button
          onClick={() => {
            hapticImpact('medium');
            sounds.playTargetLock();
            openCreate();
          }}
          onPointerDown={isNewUiEnabled() ? preloadComposer : undefined}
          aria-label="Create Post"
          className="w-10 h-10 rounded-full flex items-center justify-center shrink-0 cursor-pointer active:scale-90 transition-transform"
          style={{ background: THEME.surface, border: `1px solid ${THEME.line}`, color: THEME.text }}
          title="Create Post"
        >
          <Plus className="w-5 h-5" />
        </button>
      </div>

      {/* SUB-TAB 2: LEADERBOARD. NEW_UI: the new Rank board (item 5, DECISIONS D14); the old list below otherwise. */}
      {subTab === 'leaderboard' && isNewUiEnabled() && (
        <React.Suspense fallback={null}>
          <RankBoard onOpenProfile={({ userId, username }) => setSelectedUserForProfile({ userId, username })} />
        </React.Suspense>
      )}
      {subTab === 'leaderboard' && !isNewUiEnabled() && (
        <div className="space-y-4">
          {/* Leaderboard Scope Filters */}
          <div className="grid grid-cols-4 gap-1.5">
            {[
              { id: 'global', label: 'Global' },
              { id: 'city', label: user.city || 'City' },
              { id: 'country', label: user.country || 'Country' },
              { id: 'friends', label: `Friends (${friends.length})` }
            ].map((tab) => (
              <button
                key={tab.id}
                onClick={() => setLeaderboardFilter(tab.id as any)}
                className={`py-2 px-1 rounded-lg text-[11px] font-data uppercase border transition-all text-center truncate ${
                  leaderboardFilter === tab.id 
                    ? 'bg-[var(--apex-bg)] text-[#FFA500] border-[#FFA500]/60 font-bold' 
                    : 'bg-[var(--apex-surface)] text-[#9A9088] border-[var(--apex-line)] hover:border-[var(--apex-line)]'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          <div className="bg-[var(--apex-surface)] border border-[var(--apex-line)] rounded-xl p-3 space-y-2">
            {filteredLeaderboard.length === 0 ? (
              <div className="text-center py-8 text-[#9A9088] font-data text-xs space-y-2">
                <p>No spotters in this ranking yet.</p>
                {leaderboardFilter === 'friends' && (
                  <p className="text-[11px] text-[#E8B84B]">
                    Add friends in the Friends tab to compete against them!
                  </p>
                )}
              </div>
            ) : (
              filteredLeaderboard.map((entry: LeaderboardEntry & { scopedRank: number; isFriend?: boolean }) => {
                const isMe = entry.isUser || entry.username.toLowerCase() === (user.username || '').toLowerCase();
                return (
                  <div
                    key={entry.username}
                    onClick={() => {
                      if (!isMe) {
                        sounds.playTargetLock();
                        setSelectedUserForProfile({ username: entry.username });
                      }
                    }}
                    className={`p-3 rounded-lg flex items-center justify-between border transition-all ${
                      isMe 
                        ? 'bg-[var(--apex-bg)] border-[#E8B84B] glow-accent' 
                        : 'bg-[var(--apex-bg)] border-[var(--apex-line)] hover:border-[var(--apex-line)] cursor-pointer active:scale-[0.99]'
                    }`}
                  >
                    <div className="flex items-center gap-3">
                      <span className={`font-display text-lg w-6 text-center ${
                        entry.scopedRank === 1 ? 'text-[#FFA500] font-bold' :
                        entry.scopedRank === 2 ? 'text-[#F0EBE3]' :
                        entry.scopedRank === 3 ? 'text-[#E8A020]' : 'text-[#5A5550]'
                      }`}>
                        #{entry.scopedRank}
                      </span>

                      <img src={avatarSrc(entry.avatarUrl)} alt={entry.displayName} className="w-10 h-10 rounded-full object-cover border border-[#2C2C2C]" />

                      <div>
                        <h4 className="text-sm font-semibold text-[#F0EBE3] flex items-center gap-1.5">
                          {entry.displayName} 
                          {isMe && <span className="text-[10px] text-[#E8B84B] font-data font-semibold">(YOU)</span>}
                          {entry.isFriend && !isMe && (
                            <span className="text-[9px] bg-[#3B82F6]/20 text-[#60A5FA] border border-[#3B82F6]/40 px-1.5 py-0.5 rounded font-data font-semibold">
                              FRIEND
                            </span>
                          )}
                        </h4>
                        <p className="text-[10px] text-[#9A9088] font-data">
                          Level {entry.level} · {entry.city || 'Global'} · Rarest: {entry.rarestCard}
                        </p>
                      </div>
                    </div>

                    <div className="text-right">
                      <span className="text-sm font-data font-semibold text-[#E8B84B] block">{entry.xp.toLocaleString()} XP</span>
                      <span className="text-[9px] font-data text-[#2ECC71]">Rank #{entry.scopedRank}</span>
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </div>
      )}

      {/* SUB-TAB 3: FRIENDS & FRIEND REQUESTS. NEW_UI: the new Friends board (item 6, DECISIONS D15); the old one below otherwise. */}
      {subTab === 'friends' && isNewUiEnabled() && (
        <React.Suspense fallback={null}>
          <FriendsBoard
            onOpenProfile={({ userId, username }) => setSelectedUserForProfile({ userId, username })}
            onOpenConversation={recipient => setActiveConversationUser(recipient)}
            onIncomingCount={setServerIncoming}
          />
        </React.Suspense>
      )}
      {subTab === 'friends' && !isNewUiEnabled() && (
        <div className="space-y-4">
          {/* Top action bar: Filter + Add Friend Button */}
          <div className="flex gap-2">
            <div className="relative flex-1">
              <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-[#9A9088]" />
              <input
                type="text"
                placeholder="Filter your friends list..."
                value={friendSearch}
                onChange={(e) => setFriendSearch(e.target.value)}
                className="w-full bg-[var(--apex-surface)] border border-[var(--apex-line)] rounded-xl pl-10 pr-4 py-2.5 text-xs text-[#F0EBE3] placeholder-[#5A5550] focus:border-[#E8B84B] outline-none font-data"
              />
            </div>
            <button
              onClick={() => {
                sounds.playTargetLock();
                setIsAddFriendModalOpen(true);
              }}
              className="px-3.5 py-2 rounded-xl bg-[#E8B84B] text-black font-apex-ui text-xs font-semibold uppercase tracking-wider flex items-center gap-1.5 hover:bg-[#D1A23F] transition-all active:scale-95 shrink-0"
            >
              <UserPlus className="w-3.5 h-3.5" /> ADD FRIEND
            </button>
          </div>

          {/* 1. INCOMING FRIEND REQUESTS SECTION */}
          {incomingRequests.length > 0 && (
            <div className="p-4 rounded-2xl bg-[var(--apex-surface)] border border-[#E8B84B]/40 space-y-3">
              <div className="flex items-center justify-between pb-1 border-b border-[var(--apex-line)]">
                <div className="flex items-center gap-2">
                  <div className="w-6 h-6 rounded-full bg-[#E8B84B]/20 flex items-center justify-center text-[#E8B84B]">
                    <Users className="w-3.5 h-3.5" />
                  </div>
                  <h4 className="font-display text-sm text-[#F0EBE3] tracking-wide">
                    INCOMING FRIEND REQUESTS ({incomingRequests.length})
                  </h4>
                </div>
                <span className="text-[10px] font-data text-[#E8B84B] font-semibold uppercase">Action Required</span>
              </div>

              <div className="space-y-2.5">
                {incomingRequests.map((req) => (
                  <div 
                    key={req.id}
                    className="p-3 rounded-xl bg-[var(--apex-surface)] border border-[var(--apex-line)] flex items-center justify-between gap-3"
                  >
                    <div 
                      onClick={() => {
                        sounds.playTargetLock();
                        setSelectedUserForProfile({ userId: req.fromUserId, username: req.fromUsername });
                      }}
                      className="flex items-center gap-2.5 min-w-0 cursor-pointer group"
                    >
                      <img
                        src={avatarSrc(req.fromAvatarUrl)}
                        alt={req.fromUsername}
                        className="w-10 h-10 rounded-full object-cover border border-[#E8B84B]/60 group-hover:border-white transition-colors shrink-0"
                      />
                      <div className="min-w-0">
                        <h5 className="text-xs font-semibold text-[#F0EBE3] group-hover:text-[#E8B84B] transition-colors truncate">
                          {req.fromDisplayName || req.fromUsername}
                        </h5>
                        <p className="text-[10px] font-data text-[#9A9088] truncate">
                          @{req.fromUsername} · Level {req.fromLevel}
                        </p>
                      </div>
                    </div>

                    <div className="flex items-center gap-2 shrink-0">
                      <button
                        onClick={async () => {
                          await acceptFriendRequest(req.id);
                        }}
                        className="px-3 py-1.5 rounded-xl bg-[var(--apex-surface)] hover:bg-[var(--apex-surface)] text-black font-data text-xs font-bold flex items-center gap-1 transition-colors"
                      >
                        <Check className="w-3.5 h-3.5" /> Accept
                      </button>
                      <button
                        onClick={async () => {
                          sounds.playTargetLock();
                          await denyFriendRequest(req.id);
                        }}
                        className="px-2.5 py-1.5 rounded-xl bg-[var(--apex-surface)] hover:bg-rose-950/60 border border-[var(--apex-line)] hover:border-rose-600/50 text-[#9A9088] hover:text-rose-300 font-data text-xs transition-colors"
                      >
                        <X className="w-3.5 h-3.5" /> Deny
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* 2. PENDING SENT REQUESTS SECTION */}
          {outgoingRequests.length > 0 && (
            <div className="p-3.5 rounded-2xl bg-[var(--apex-surface)] border border-[var(--apex-line)] space-y-2.5">
              <div className="flex items-center gap-2 pb-1 border-b border-[var(--apex-line)]">
                <Clock className="w-3.5 h-3.5 text-[#9A9088]" />
                <h5 className="font-display text-xs text-[#9A9088] tracking-wider uppercase">
                  SENT REQUESTS PENDING ({outgoingRequests.length})
                </h5>
              </div>
              <div className="space-y-1.5">
                {outgoingRequests.map((req) => (
                  <div
                    key={req.id}
                    className="p-2.5 rounded-xl bg-[var(--apex-bg)] border border-[var(--apex-line)] flex items-center justify-between text-xs"
                  >
                    <div>
                      <span className="text-[#F0EBE3] font-semibold">@{req.toUsername}</span>
                      <span className="text-[10px] text-[#9A9088] font-data ml-2">Waiting for approval</span>
                    </div>
                    <button
                      onClick={async () => {
                        sounds.playTargetLock();
                        await cancelFriendRequest(req.id);
                      }}
                      className="text-[10px] font-data text-rose-400 hover:text-rose-300 px-2 py-0.5 rounded bg-rose-950/20 border border-rose-900/40"
                    >
                      Cancel
                    </button>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* 3. CONFIRMED FRIENDS LIST */}
          <div className="space-y-2">
            <div className="flex items-center justify-between px-1">
              <span className="text-[11px] font-data font-semibold text-[#9A9088] uppercase tracking-wider">
                MY FRIENDS ({friends.length})
              </span>
            </div>

            {friends.length > 0 ? (
              <div className="space-y-2">
                {friends
                  .filter(f => f.username.toLowerCase().includes(friendSearch.toLowerCase()) || f.displayName.toLowerCase().includes(friendSearch.toLowerCase()))
                  .map((friend) => (
                    <div
                      key={friend.username}
                      className="p-3 rounded-2xl bg-[var(--apex-surface)] border border-[var(--apex-line)] flex items-center justify-between"
                    >
                      <div 
                        onClick={() => {
                          sounds.playTargetLock();
                          setSelectedUserForProfile({ userId: friend.id, username: friend.username });
                        }}
                        className="flex items-center gap-3 cursor-pointer group"
                      >
                        <img
                          src={avatarSrc(friend.avatarUrl)}
                          alt={friend.username}
                          className="w-10 h-10 rounded-full object-cover border border-[#E8B84B]/60 group-hover:border-white transition-colors"
                        />
                        <div>
                          <h4 className="text-xs font-semibold text-[#F0EBE3] group-hover:text-[#E8B84B] transition-colors">{friend.displayName}</h4>
                          <p className="text-[10px] font-data text-[#9A9088]">
                            @{friend.username} · Level {friend.level} {friend.city ? `· ${friend.city}` : ''}
                          </p>
                        </div>
                      </div>

                      <div className="flex items-center gap-2">
                        <span className="text-[10px] font-data text-[#2ECC71] bg-[var(--apex-surface)]/10 px-2 py-0.5 rounded border border-[#2ECC71]/30 font-semibold flex items-center gap-1">
                          <Check className="w-3 h-3" /> FRIEND
                        </span>
                        <button
                          onClick={() => {
                            if (window.confirm(`Remove @${friend.username} from your friends?`)) {
                              sounds.playTargetLock();
                              removeFriend(friend.username);
                            }
                          }}
                          className="text-[10px] font-data text-rose-400 hover:text-rose-300 p-1"
                          title="Remove Friend"
                        >
                          Remove
                        </button>
                      </div>
                    </div>
                  ))}
              </div>
            ) : (
              <div className="text-center py-12 px-6 space-y-4 bg-[var(--apex-surface)] rounded-2xl border border-[var(--apex-line)]">
                <div className="w-14 h-14 rounded-full bg-[var(--apex-bg)] border border-[#E8B84B] flex items-center justify-center mx-auto text-[#E8B84B]">
                  <Users className="w-7 h-7" />
                </div>
                <div className="space-y-1">
                  <h4 className="font-display text-2xl text-[#F0EBE3]">NO FRIENDS ADDED YET</h4>
                  <p className="text-xs text-[#9A9088] leading-relaxed max-w-xs mx-auto pb-2">
                    Send a friend request to any real registered user by their username. Once they accept, they will appear here.
                  </p>
                </div>
                
                <button
                  onClick={() => {
                    sounds.playTargetLock();
                    setIsAddFriendModalOpen(true);
                  }}
                  className="px-4 py-2 rounded-xl bg-[#E8B84B] text-black font-apex-ui text-xs font-semibold inline-flex items-center gap-1.5 hover:bg-[#D1A23F] active:scale-95 transition-all"
                >
                  <UserPlus className="w-3.5 h-3.5" /> Send Friend Request
                </button>
              </div>
            )}
          </div>
        </div>
      )}

      {/* SUB-TAB 4: USER PROFILE */}
      {subTab === 'profile' && (() => {
        const mastery = getTotalXpProgress(user.xp); // D42: total XP
        const authStats = computeAuthoritativeStats(garage, badges, user);
        const unlockedBadges = badges.filter(b => b.isUnlocked);
        const previewBadges = unlockedBadges.length > 0 ? unlockedBadges.slice(0, 6) : badges.slice(0, 6);

        return (
          <div className="space-y-4">
            {/* Main Profile Header Card */}
            <div 
              className="p-6 rounded-2xl bg-[var(--apex-surface)] border text-center space-y-4 relative overflow-hidden transition-colors"
              style={{ borderColor: user.cardThemeColor ? `${user.cardThemeColor}40` : 'rgba(255,255,255,0.1)' }}
            >
              {/* Ambient Glow */}
              <div 
                className="absolute top-0 left-1/2 -translate-x-1/2 w-48 h-24 blur-3xl pointer-events-none rounded-full opacity-25"
                style={{ backgroundColor: user.cardThemeColor || '#E8B84B' }}
              />

              <div className="relative inline-block mx-auto">
                <img 
                  src={avatarSrc(user.avatarUrl)} 
                  alt={user.username} 
                  className="w-20 h-20 rounded-full border-2 object-cover mx-auto" 
                  style={{ borderColor: user.cardThemeColor || 'var(--accent-color)', boxShadow: '0 0 16px var(--accent-glow)' }}
                />
                <span className={`absolute -bottom-2 left-1/2 -translate-x-1/2 px-2.5 py-0.5 rounded-full text-[9px] font-bold tracking-wider uppercase border whitespace-nowrap ${mastery.tierConfig.badgeBg} ${mastery.tierConfig.badgeBorder} ${mastery.tierConfig.textColor}`}>
                  {mastery.tierConfig.label}
                </span>
              </div>
              
              <div className="pt-1 space-y-1">
                <div className="flex items-center justify-center gap-2">
                  <h2 className="text-2xl font-bold text-[var(--apex-text)] tracking-tight">{user.displayName || 'Apex Member'}</h2>
                  {user.driverTitle && (
                    <span 
                      className="text-[9px] font-bold uppercase tracking-wider px-2 py-0.5 rounded-full border"
                      style={{ 
                        color: user.cardThemeColor || 'var(--accent-color)',
                        backgroundColor: `${user.cardThemeColor || '#E8B84B'}15`,
                        borderColor: `${user.cardThemeColor || '#E8B84B'}30`
                      }}
                    >
                      {user.driverTitle}
                    </span>
                  )}
                </div>

                <p className="text-xs text-[var(--apex-muted)] font-data">
                  @{user.username || 'driver'} · {user.city || 'Global'}
                </p>

                {user.bio && (
                  <p className="text-xs text-[var(--apex-muted)] italic mt-1 max-w-sm mx-auto">
                    "{user.bio}"
                  </p>
                )}

                {(user.favoriteCar || user.favoriteBrand) && (
                  <div className="flex items-center justify-center gap-3 pt-1.5 text-[11px] text-[var(--apex-muted)]">
                    <span className="flex items-center gap-1.5 px-2.5 py-1 rounded-xl bg-[var(--apex-surface)] border border-[var(--apex-line)]">
                      🏎️ <span className="text-[var(--apex-muted)]">Dream Machine:</span> <strong className="text-[var(--apex-text)] font-medium">{[user.favoriteBrand, user.favoriteCar].filter(Boolean).join(' ')}</strong>
                    </span>
                  </div>
                )}

                {/* Profile Customization CTA */}
                <div className="pt-2">
                  <button
                    type="button"
                    onClick={() => {
                      hapticTap();
                      sounds.playTargetLock();
                      setIsCustomizationOpen(true);
                    }}
                    className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl text-xs font-bold text-[var(--apex-text)] active:scale-95 transition-all cursor-pointer border border-[var(--apex-line)] hover:scale-[1.02]"
                    style={{
                      backgroundColor: user.cardThemeColor || 'var(--accent-color)',
                      boxShadow: '0 4px 16px var(--accent-glow)'
                    }}
                  >
                    <Sparkles className="w-3.5 h-3.5" />
                    <span>Customize Profile</span>
                  </button>
                </div>
              </div>

              {/* ─── SPOTTER LEVEL & MASTERY PROGRESSION ─── */}
              <div className="p-4 rounded-xl bg-[var(--apex-bg)] border border-[var(--apex-line)] space-y-3 text-left">
                <div className="flex items-center justify-between">
                  <div>
                    <span className="text-[10px] font-bold text-[var(--apex-muted)] tracking-[0.2em] uppercase block">
                      SPOTTER LEVEL
                    </span>
                    <div className="flex items-baseline gap-2 mt-0.5">
                      <span className="text-2xl font-black text-[var(--apex-text)] tracking-tight font-display">
                        LEVEL {mastery.level}
                      </span>
                      <span className={`text-[10px] font-bold tracking-wider uppercase px-2 py-0.5 rounded-full border ${mastery.tierConfig.badgeBg} ${mastery.tierConfig.badgeBorder} ${mastery.tierConfig.textColor}`}>
                        {mastery.tierConfig.label}
                      </span>
                    </div>
                  </div>

                  <div className="text-right">
                    <span className="text-xs font-bold text-[var(--apex-text)] font-data">
                      {mastery.isMaxLevel ? 'MAX' : `${mastery.percentage}%`}
                    </span>
                    <span className="text-[10px] text-[var(--apex-muted)] block">
                      {mastery.isMaxLevel ? 'Level 100 Reached' : `to Level ${mastery.level + 1}`}
                    </span>
                  </div>
                </div>

                {/* Progress Bar to Next Level */}
                <div>
                  <div className="w-full h-2.5 bg-[var(--apex-surface)] rounded-full overflow-hidden p-0.5 border border-[var(--apex-line)]">
                    <div 
                      className="h-full rounded-full transition-all duration-500"
                      style={{ 
                        width: `${mastery.percentage}%`,
                        backgroundColor: user.cardThemeColor || 'var(--accent-color)',
                        boxShadow: `0 0 8px ${user.cardThemeColor || 'var(--accent-color)'}`
                      }}
                    />
                  </div>
                  <div className="flex items-center justify-between text-[10px] text-[var(--apex-muted)] font-data mt-1.5">
                    <span>Progress to Next Level</span>
                    <span className="font-semibold text-[var(--apex-muted)]">
                      {mastery.currentXp.toLocaleString()} / {mastery.requiredXp.toLocaleString()} XP
                    </span>
                  </div>
                </div>
              </div>

              {/* ─── 6-METRIC AUTHORITATIVE DISCOVERY STATS GRID ─── */}
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5 pt-1 text-left font-data">
                <div className="p-3 rounded-xl bg-[var(--apex-surface)] border border-[var(--apex-line)]">
                  <span className="text-[var(--apex-muted)] text-[10px] block uppercase font-medium">Cars Spotted</span>
                  <span className="text-[var(--apex-text)] font-bold text-lg">{authStats.totalCarsSpotted}</span>
                </div>
                <div className="p-3 rounded-xl bg-[var(--apex-surface)] border border-[var(--apex-line)]">
                  <span className="text-[var(--apex-muted)] text-[10px] block uppercase font-medium">Unique Cars</span>
                  <span className="text-[#E8B84B] font-bold text-lg">{authStats.uniqueFindsCount}</span>
                </div>
                <div className="p-3 rounded-xl bg-[var(--apex-surface)] border border-[var(--apex-line)]">
                  <span className="text-[var(--apex-muted)] text-[10px] block uppercase font-medium">Rare Finds</span>
                  <span className="text-blue-400 font-bold text-lg">{authStats.rareCount}</span>
                </div>
                <div className="p-3 rounded-xl bg-[var(--apex-surface)] border border-[var(--apex-line)]">
                  <span className="text-[var(--apex-muted)] text-[10px] block uppercase font-medium">Epic Finds</span>
                  <span className="text-purple-400 font-bold text-lg">{authStats.epicCount}</span>
                </div>
                <div className="p-3 rounded-xl bg-[var(--apex-surface)] border border-[var(--apex-line)]">
                  <span className="text-[var(--apex-muted)] text-[10px] block uppercase font-medium">Legendary Finds</span>
                  <span className="text-[#8a5a00] font-bold text-lg">{authStats.legendaryCount}</span>
                </div>
                <div className="p-3 rounded-xl bg-[var(--apex-surface)] border border-[var(--apex-line)]">
                  <span className="text-[var(--apex-muted)] text-[10px] block uppercase font-medium">Badges Unlocked</span>
                  <span className="text-[#2e7d4f] font-bold text-lg">{authStats.badgesUnlockedCount}</span>
                </div>
              </div>
            </div>

            {/* Badges Showcase Section */}
            <div className="bg-[var(--apex-surface)] border border-[var(--apex-line)] rounded-xl p-5 space-y-4">
              <div className="flex items-center justify-between pb-1 border-b border-[var(--apex-line)]">
                <div className="flex items-center gap-2">
                  <Award className="w-5 h-5 text-[#FFA500]" />
                  <h3 className="font-display text-lg text-[#F0EBE3] tracking-wide">
                    BADGES UNLOCKED ({authStats.badgesUnlockedCount} / {badges.length})
                  </h3>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    hapticTap();
                    sounds.playTargetLock();
                    setIsBadgesModalOpen(true);
                  }}
                  className="text-xs font-bold text-[#FFA500] hover:text-[#8a5a00] transition-colors flex items-center gap-1 cursor-pointer bg-[#fff1c2] px-2.5 py-1 rounded-lg border border-[#e0b84d] active:scale-95"
                >
                  <span>View All ({badges.length})</span> →
                </button>
              </div>

              <div className="grid grid-cols-3 gap-2.5">
                {previewBadges.map((badge) => {
                  const IconComponent = 
                    badge.icon === 'Target' ? Target :
                    badge.icon === 'Zap' ? Zap :
                    badge.icon === 'Flag' ? Flag :
                    badge.icon === 'Crown' ? Crown :
                    badge.icon === 'Flame' ? Flame :
                    badge.icon === 'Globe' ? Globe : Award;
                    
                  return (
                    <div
                      key={badge.id}
                      onClick={() => {
                        hapticTap();
                        sounds.playTargetLock();
                        setIsBadgesModalOpen(true);
                      }}
                      className={`p-3 rounded-xl border flex flex-col items-center text-center space-y-1 transition-all cursor-pointer hover:border-[#e0b84d] active:scale-95 ${
                        badge.isUnlocked 
                          ? 'bg-[var(--apex-bg)] border-[#FFA500]/40' 
                          : 'bg-[var(--apex-bg)] border-[var(--apex-line)] opacity-40 grayscale'
                      }`}
                    >
                      <IconComponent className="w-7 h-7 mb-1 text-[#FFA500]" />
                      <h4 className="font-display text-xs text-[#F0EBE3] truncate w-full">{badge.name}</h4>
                      <span className="text-[9px] font-data text-[#FFA500]">+{badge.xpBonus} XP</span>
                    </div>
                  );
                })}
              </div>

              {/* Full Catalog Button */}
              <button
                type="button"
                onClick={() => {
                  hapticTap();
                  sounds.playTargetLock();
                  setIsBadgesModalOpen(true);
                }}
                className="w-full py-2.5 rounded-xl bg-[var(--apex-surface)] hover:bg-[var(--apex-surface)] border border-[var(--apex-line)] text-[var(--apex-muted)] hover:text-[var(--apex-text)] text-xs font-semibold flex items-center justify-center gap-2 transition-all active:scale-[0.99] cursor-pointer"
              >
                <Award className="w-4 h-4 text-[#8a5a00]" />
                <span>Open Full 100+ Badge Showcase</span>
              </button>
            </div>

            {/* My Media & Video Uploads Showcase Section */}
            {(() => {
              const myUploads = feedPosts.filter(p => 
                p.user?.id === user.id || 
                (p.user?.username && user.username && p.user.username.toLowerCase() === user.username.toLowerCase())
              );

              return (
                <div className="bg-[var(--apex-surface)] border border-[var(--apex-line)] rounded-xl p-5 space-y-4">
                  <div className="flex items-center justify-between pb-1 border-b border-[var(--apex-line)]">
                    <div className="flex items-center gap-2">
                      <Video className="w-5 h-5 text-[#E8B84B]" />
                      <h3 className="font-display text-lg text-[#F0EBE3] tracking-wide">
                        MY MEDIA & UPLOADS ({myUploads.length})
                      </h3>
                    </div>
                    <button
                      type="button"
                      onClick={() => setIsMediaComposerOpen(true)}
                      className="text-xs font-bold text-[#E8B84B] hover:text-amber-600 transition-colors flex items-center gap-1 cursor-pointer bg-[#E8B84B]/10 px-2.5 py-1 rounded-lg border border-[#E8B84B]/20 active:scale-95"
                    >
                      <Plus className="w-3.5 h-3.5" /> Post Media
                    </button>
                  </div>

                  {myUploads.length === 0 ? (
                    <div className="text-center py-6 text-[var(--apex-muted)] text-xs">
                      <p>No video or photo uploads yet.</p>
                      <p className="text-[10px] text-[var(--apex-muted)] mt-1">Capture videos or pictures of spotted cars to feature them here.</p>
                    </div>
                  ) : (
                    <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
                      {myUploads.map(post => (
                        <div 
                          key={post.id}
                          onClick={() => {
                            hapticTap();
                            setSelectedPostForComments(post);
                          }}
                          className="relative rounded-xl overflow-hidden aspect-[4/3] bg-[var(--apex-bg)] border border-[var(--apex-line)] group cursor-pointer hover:border-[var(--apex-line)] transition-all"
                        >
                          {post.mediaType === 'video' ? (
                            <>
                              <img 
                                src={post.thumbnailUrl || post.mediaUrl} 
                                alt={post.caption || 'Video upload'} 
                                className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300" 
                              />
                              <div className="absolute inset-0 bg-[var(--apex-bg)] flex items-center justify-center">
                                <div className="w-8 h-8 rounded-full bg-[var(--apex-bg)] border border-[var(--apex-line)] flex items-center justify-center text-[var(--apex-text)]">
                                  <Play className="w-4 h-4 fill-white ml-0.5" />
                                </div>
                              </div>
                              <span className="absolute top-2 left-2 px-1.5 py-0.5 rounded bg-[var(--apex-bg)] text-[9px] font-bold text-[#8a5a00] border border-[var(--apex-line)] uppercase font-data flex items-center gap-1">
                                <Video className="w-2.5 h-2.5" /> Video
                              </span>
                            </>
                          ) : (
                            <img 
                              src={post.thumbnailUrl || post.mediaUrl || post.card?.imageUrl}
                              alt={post.caption || 'Photo upload'}
                              className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300" 
                            />
                          )}
                          {post.caption && (
                            <div className="absolute inset-x-0 bottom-0 p-2 bg-[var(--apex-surface)]">
                              <p className="text-[10px] text-[var(--apex-muted)] truncate font-medium">
                                {post.caption}
                              </p>
                            </div>
                          )}
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              );
            })()}
          </div>
        );
      })()}
    </div>
  )}

      {/* 3D Card Detail Modal */}
      <Card3DDetail 
        card={selectedCard} 
        onClose={() => {
          setSelectedCard(null);
          setSelectedCardForDetail(null);
        }} 
      />

      {/* Comments Discussion Modal */}
      <CommentsModal
        post={selectedPostForComments}
        onClose={() => setSelectedPostForComments(null)}
        onOpenProfile={(userId, username) => setSelectedUserForProfile({ userId, username })}
      />

      {isNewUiEnabled() && composer && (
        <React.Suspense fallback={null}>
          <PostComposerSheet open={composer === 'open'} onClose={() => setComposer('closed')} />
        </React.Suspense>
      )}

      {isNewUiEnabled() && share && (
        <React.Suspense fallback={null}>
          <ShareSheet post={share.post} open={share.open} onClose={() => setShare(s => (s ? { ...s, open: false } : s))} />
        </React.Suspense>
      )}

      {/* Spatial Creation Action Sheet */}
      <SpatialCreationSheet
        isOpen={isCreationSheetOpen}
        onClose={() => setIsCreationSheetOpen(false)}
        onOpenScanner={() => setScannerOpen(true)}
        onOpenMediaComposer={(initialPhoto) => {
          setComposerInitialPhoto(initialPhoto || null);
          setIsMediaComposerOpen(true);
        }}
      />

      {/* Media Post Composer Modal */}
      <MediaPostComposerModal
        isOpen={isMediaComposerOpen}
        initialPhotoUrl={composerInitialPhoto}
        onClose={() => {
          setIsMediaComposerOpen(false);
          setComposerInitialPhoto(null);
        }}
      />

      {/* Public Profile Modal */}
      {isNewUiEnabled() && selectedUserForProfile && (
        <React.Suspense fallback={null}>
          <PublicProfileScreen
            key={`${selectedUserForProfile.userId ?? ''}|${selectedUserForProfile.username ?? ''}`}
            target={selectedUserForProfile}
            meId={user.id}
            onClose={() => setSelectedUserForProfile(null)}
            onOpenConversation={(recipient) => setActiveConversationUser(recipient)}
            onOpenCard={(card) => setSelectedCard(card)}
          />
        </React.Suspense>
      )}
      <PublicProfileModal
        userId={selectedUserForProfile?.userId}
        username={selectedUserForProfile?.username}
        isOpen={Boolean(selectedUserForProfile) && !isNewUiEnabled()}
        onClose={() => setSelectedUserForProfile(null)}
        onOpenConversation={(recipient) => setActiveConversationUser(recipient)}
        onOpenCardDetail={(card) => setSelectedCard(card)}
      />

      {/* Direct messages. NEW_UI: the new Chat screen (item 6, DECISIONS D15); the old window otherwise. */}
      {isNewUiEnabled() && activeConversationUser && (
        <React.Suspense fallback={null}>
          <ChatScreen
            key={activeConversationUser.id}
            recipient={activeConversationUser}
            meId={user.id}
            onClose={() => setActiveConversationUser(null)}
            onOpenProfile={(userId, username) => {
              setActiveConversationUser(null);
              setSelectedUserForProfile({ userId, username });
            }}
          />
        </React.Suspense>
      )}
      <DirectMessageModal
        recipient={activeConversationUser}
        isOpen={Boolean(activeConversationUser) && !isNewUiEnabled()}
        onClose={() => setActiveConversationUser(null)}
        onOpenProfile={(userId, username) => setSelectedUserForProfile({ userId, username })}
      />

      {/* ADD NEW FRIEND / SEND FRIEND REQUEST MODAL */}
      {isAddFriendModalOpen && (
        <div className="fixed inset-0 z-50 bg-[var(--apex-surface)]/90 flex items-center justify-center p-4">
          <div className="w-full max-w-sm bg-[var(--apex-surface)] border border-[var(--apex-line)] rounded-3xl p-6 space-y-4 relative">
            <div className="flex items-center justify-between border-b border-[var(--apex-line)] pb-3">
              <div className="flex items-center gap-2">
                <div className="w-8 h-8 rounded-full bg-[#E8B84B]/10 border border-[#E8B84B]/30 flex items-center justify-center text-[#E8B84B]">
                  <UserPlus className="w-4 h-4" />
                </div>
                <div>
                  <h3 className="font-display text-xl text-[#F0EBE3] leading-tight">SEND FRIEND REQUEST</h3>
                  <span className="text-[10px] font-data text-[#9A9088] uppercase tracking-wider block">
                    CONNECT WITH REAL REGISTERED USERS
                  </span>
                </div>
              </div>
              <button
                onClick={() => {
                  setIsAddFriendModalOpen(false);
                  setFriendModalFeedback({ type: '', message: '' });
                }}
                className="w-8 h-8 rounded-full bg-[var(--apex-surface)] border border-[var(--apex-line)] flex items-center justify-center text-[#9A9088] hover:text-[var(--apex-text)]"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSendFriendRequest} className="space-y-3.5">
              <div>
                <label className="text-[10px] font-data font-semibold text-[#9A9088] uppercase tracking-wider block mb-1">
                  ENTER REGISTERED @USERNAME
                </label>
                <div className="relative">
                  <span className="absolute left-3.5 top-3 text-[#E8B84B] font-data text-xs">@</span>
                  <input
                    type="text"
                    required
                    autoFocus
                    value={targetUsernameInput}
                    onChange={(e) => setTargetUsernameInput(e.target.value.toLowerCase().replace(/[^a-z0-9_]/g, ''))}
                    placeholder="e.g. speed_demon"
                    className="w-full h-11 bg-[var(--apex-surface)] border border-[var(--apex-line)] rounded-xl pl-8 pr-4 text-xs text-[var(--apex-text)] focus:border-[#E8B84B] outline-none font-data"
                  />
                </div>
                <p className="text-[10px] text-[#9A9088] mt-1.5">
                  The recipient must be a registered APEX user and will receive a request to accept or deny.
                </p>
              </div>

              {friendModalFeedback.message && (
                <div className={`p-3 rounded-xl border text-xs flex items-start gap-2.5 ${
                  friendModalFeedback.type === 'success'
                    ? 'bg-[var(--apex-surface)]/10 border-[#2ECC71]/30 text-[#2ECC71]'
                    : 'bg-rose-950/40 border-rose-600/40 text-rose-300'
                }`}>
                  {friendModalFeedback.type === 'success' ? (
                    <Check className="w-4 h-4 shrink-0 mt-0.5 text-[#2ECC71]" />
                  ) : (
                    <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-rose-400" />
                  )}
                  <span className="leading-snug">{friendModalFeedback.message}</span>
                </div>
              )}

              <div className="pt-2">
                <button
                  type="submit"
                  disabled={isSearchingFriend || !targetUsernameInput.trim()}
                  className="w-full h-10 rounded-xl bg-[#E8B84B] hover:bg-[#D1A23F] disabled:opacity-40 text-black font-apex-ui font-medium text-xs flex items-center justify-center gap-2 transition-all active:scale-[0.99]"
                >
                  <UserCheck className="w-4 h-4" />
                  <span>{isSearchingFriend ? 'Sending Request...' : 'Send Friend Request'}</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Profile Customization Modal */}
      <ProfileCustomizationModal
        isOpen={isCustomizationOpen}
        onClose={() => setIsCustomizationOpen(false)}
      />

      {/* 100+ Badges Full Showcase Modal */}
      <BadgesModal
        isOpen={isBadgesModalOpen}
        onClose={() => setIsBadgesModalOpen(false)}
      />
    </>
  );
};
