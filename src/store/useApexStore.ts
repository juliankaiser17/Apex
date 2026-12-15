import { create } from 'zustand';
import type { 
  UserProfile, 
  CarCard, 
  Hunt, 
  DailyQuest, 
  Mission, 
  Badge, 
  FeedPost, 
  PostComment, 
  LeaderboardEntry, 
  Persona, 
  PrivacyLevel, 
  FriendUser,
  FriendRequest,
  NotificationItem,
  AuthStatus,
  AuthUser,
  LocalRarityInfo,
  RarityExplanationDebug,
  EconomyLedgerEntry,
  RarityTier
} from '../types/apex';
import { calculateDiscoveryXp, processXpGain } from '../utils/mastery';
import { sounds, setSoundEnabled } from '../utils/audio';
import { supabase, isValidUuid } from '../lib/supabase';
import { cardImageStorage } from '../lib/cardImageStorage';
import { computeImageSha256 } from '../ai-engine/crypto/sha256';
import { localRarityTracer } from '../ai-engine/observability/localRarityTracer';
import { featureFlags } from '../utils/featureFlags';
import { localRarityCache } from '../utils/localRarityCache';
import { LOCAL_RARITY_CONFIG } from '../utils/localRarityEngine';
import { persistItem, removeItem } from '../lib/capacitorStorage';
import { logAuthTransition } from '../utils/authLogger';
import { getAuthoritativeStreak } from '../utils/streak';
import { 
  getRegisteredUsers, 
  registerOrUpdateUser, 
  getIncomingRequests, 
  getOutgoingRequests,
  getUserFriends,
  saveUserFriends,
  sendFriendRequest as apiSendFriendRequest,
  acceptFriendRequest as apiAcceptFriendRequest,
  denyFriendRequest as apiDenyFriendRequest,
  cancelFriendRequest as apiCancelFriendRequest,
  removeFriendship as apiRemoveFriendship,
  normalizeUsername
} from '../services/userService';
import { computeAuthoritativeStats } from '../utils/userStats';
import { evaluateBadgeCatalog } from '../utils/badgeCatalog';
import { generateAuthoritativeQuests, processQuestScan, getDailyExpirationTimestamp } from '../utils/questEngine';
import { setHapticsEnabled } from '../utils/haptics';
import { getCoinPack } from '../utils/coinPacks';
import { getCardSkin } from '../utils/cardSkins';
import { canStartScan, todayDateString } from '../utils/scanLimit';
import { PROFILE_EXTRA_WAIT_MS, profileAnswered, profileLooksEstablished } from '../features/auth/sessionRules';

// PERSISTENT GLOBAL EVENT EXPIRATION TIMESTAMPS (Pinned to UTC midnight daily boundary)
export const GLOBAL_QUEST_EXPIRES_AT = getDailyExpirationTimestamp();
export const GLOBAL_EVENT_EXPIRES_AT = Date.now() + 14 * 3600 * 1000 + 32 * 60 * 1000 + 9 * 1000;

interface ApexState {
  // Authoritative Authentication State
  authStatus: AuthStatus;
  authUser: AuthUser | null;
  setAuthStatus: (status: AuthStatus, authUser?: AuthUser | null) => void;

  // Navigation & Modals
  activeTab: 'home' | 'map' | 'garage' | 'social' | 'profile';
  garageSearchOpen: boolean;
  garageViewMode: 'grid' | 'list';
  scannerOpen: boolean;
  onboardingCompleted: boolean;
  enthusiastModalOpen: boolean;
  coinShopOpen: boolean;
  skinShopCardId: string | null;
  activeHuntAlert: Hunt | null;
  activeHuntModal: Hunt | null;
  selectedCardForDetail: CarCard | null;
  locationDisplayMode: 'exact' | 'radius' | 'hidden';
  setLocationDisplayMode: (mode: 'exact' | 'radius' | 'hidden') => void;
  localRarityEnabled: boolean;
  setLocalRarityEnabled: (enabled: boolean) => void;
  localRarityXpEnabled: boolean;
  setLocalRarityXpEnabled: (enabled: boolean) => void;
  levelUpLevel: number | null;
  user: UserProfile;

  // Collection & Content
  garage: CarCard[];
  activeHunts: Hunt[];
  dailyQuests: DailyQuest[];
  activeTimedQuest: {
    questId: string;
    questTitle: string;
    startedAt: number;
    expiresAt: number;
    targetCount: number;
    currentCount: number;
    windowMinutes: number;
  } | null;
  startTimedQuest: (questId: string) => void;
  cancelTimedQuest: () => void;
  dailyMissions: Mission[];
  badges: Badge[];
  feedPosts: FeedPost[];
  leaderboards: LeaderboardEntry[];
  liveEventExpiresAt: number;
  friends: FriendUser[];

  // Friend Requests (Real Two-Way System)
  incomingRequests: FriendRequest[];
  outgoingRequests: FriendRequest[];
  fetchFriendRequests: () => void;
  sendFriendRequest: (targetUsername: string) => Promise<{ success: boolean; message: string; error?: string }>;
  acceptFriendRequest: (requestId: string) => Promise<{ success: boolean; error?: string }>;
  denyFriendRequest: (requestId: string) => Promise<{ success: boolean }>;
  cancelFriendRequest: (requestId: string) => Promise<{ success: boolean }>;
  switchAccount: (userId: string) => Promise<void>;
  refreshLeaderboards: () => void;

  settingsModalOpen: boolean;
  setSettingsModalOpen: (open: boolean) => void;
  streakModalOpen: boolean;
  setStreakModalOpen: (open: boolean) => void;
  notificationModalOpen: boolean;
  setNotificationModalOpen: (open: boolean) => void;
  notifications: NotificationItem[];
  markNotificationAsRead: (id: string) => void;
  clearAllNotifications: () => void;
  claimDailyStreak: () => { xp: number; coins: number; streak: number; alreadyClaimed?: boolean };
  updateUserProfile: (profile: Partial<UserProfile>) => void;
  logoutUser: () => void;
  deleteAccount: () => Promise<void>;
  clearStorageCache: () => void;
  addFriend: (friend: FriendUser) => void;
  removeFriend: (username: string) => void;
  setActiveTab: (tab: 'home' | 'map' | 'garage' | 'social' | 'profile') => void;
  setGarageSearchOpen: (open: boolean) => void;
  setGarageViewMode: (mode: 'grid' | 'list') => void;
  setScannerOpen: (open: boolean) => void;
  setPersona: (persona: Persona) => void;
  initializeSession: (userId: string, authEmail?: string, provider?: string, userMetadata?: any) => Promise<void>;
  fetchFeedPosts: () => Promise<void>;
  completeOnboarding: () => void;
  addCardToGarage: (
    newCard: CarCard, 
    customCaption?: string,
    options?: {
      publishToFeed?: boolean;
      privacyMode?: 'exact_delayed_15' | 'approx_delayed_5' | 'private_hidden';
      allowComments?: boolean;
      allowHunts?: boolean;
      geoBucket?: string | null;
    }
  ) => Promise<void>;
  deletePost: (postId: string) => Promise<void>;
  addXp: (amount: number, reason?: string) => void;
  toggleLikePost: (postId: string) => void;
  addCommentToPost: (postId: string, text: string) => void;
  toggleLikeComment: (postId: string, commentId: string) => void;
  toggleEnthusiastModal: (open?: boolean) => void;
  toggleCoinShop: (open?: boolean) => void;
  openSkinShop: (cardId: string | null) => void;
  closeSkinShop: () => void;
  setSelectedCardForDetail: (card: CarCard | null) => void;
  dismissHuntAlert: () => void;
  openHuntModal: (hunt: Hunt) => void;
  closeHuntModal: () => void;
  abandonHunt: (huntId?: string) => void;
  triggerMockHunt: (card: CarCard) => void;
  completeMission: (missionId: string) => void;
  claimMissionReward: (missionId: string) => Promise<{ success: boolean; error?: string; xpAwarded?: number; coinsAwarded?: number }>;
  onScanCompleted: (card: CarCard) => void;
  rehydrateCardImages: (cards: CarCard[]) => void;
  dismissLevelUp: () => void;
  toggleAllowHunts: () => void;
  setDefaultPrivacyLevel: (level: PrivacyLevel) => void;
  scheduleCardDeletion: (cardId: string) => Promise<void>;
  cancelCardDeletion: (cardId: string) => Promise<void>;
  purgeExpiredDeletedCards: () => Promise<void>;
  resetDevelopmentState: () => void;
  economyLedger: EconomyLedgerEntry[];
  awardCoins: (amount: number, reason: string, metadata?: any) => void;
  purchaseStreakFreeze: () => { success: boolean; error?: string };
  purchaseHuntBooster: () => { success: boolean; error?: string };
  purchaseReScan: () => { success: boolean; error?: string };
  purchaseCoinPack: (packId: string) => { success: boolean; error?: string };
  purchaseCardSkin: (skinId: string) => { success: boolean; error?: string };
  equipCardSkin: (cardId: string, skinId: string | null) => { success: boolean; error?: string };
  canStartFreeScan: () => boolean;
  recordFreeScanUsed: () => void;
  subscribeEnthusiast: () => { success: boolean; error?: string };
  updateCardInGarage: (cardId: string, updates: Partial<CarCard>) => void;
  updateCardUserMetadata: (
    cardId: string,
    metadata: {
      notes?: string;
      privacyLevel?: PrivacyLevel;
      suggestedCorrection?: { make?: string; model?: string; trim?: string; reason?: string };
    }
  ) => void;
  blockUser: (targetUserId: string) => void;
  unblockUser: (targetUserId: string) => void;
}

export const createFreshUser = (): UserProfile => ({
  id: `user_${Date.now()}_${Math.random().toString(36).substring(2, 8)}`,
  username: '',
  displayName: '',
  email: '',
  avatarUrl: 'https://images.unsplash.com/photo-1534528741775-53994a69daeb?q=80&w=400&auto=format&fit=crop',
  persona: 'unspecified',
  level: 1,
  xp: 0,
  coins: 0,
  streakDays: 0,
  streakLastAt: undefined,
  streakFreezes: 0,
  activeHuntBoosterUntil: undefined,
  rescanTokens: 0,
  blockedUsers: [],
  rankGlobal: 1,
  rankCountry: 1,
  rankCity: 1,
  city: '',
  country: '',
  latitude: 0,
  longitude: 0,
  countryCode: 'GLOBAL',
  isPremium: false,
  unlockedSkinIds: [],
  freeScansUsedToday: 0,
  freeScansResetDate: undefined,
  totalSpots: 0,
  rarestFind: 'common',
  badgesUnlocked: 0,
  citiesExplored: 0,
  allowHunts: true,
  defaultPrivacyLevel: 'public_blurred',
  bio: '',
  driverTitle: 'Apex Spotter',
  favoriteCar: '',
  favoriteBrand: '',
  cardThemeColor: '#E8B84B',
  speedUnits: 'kmh',
  soundEffectsEnabled: true,
  hapticsEnabled: true
});

const INITIAL_USER: UserProfile = createFreshUser();

export const INITIAL_HUNTS: Hunt[] = [];

export function generatePersonaQuests(persona: Persona = 'unspecified'): DailyQuest[] {
  const baseSpotlight: DailyQuest = {
    id: 'quest-daily-spotlight',
    title: 'Daily Spotlight: 3 Vehicle Scans',
    description: 'Spot and photograph 3 real vehicles in the wild today.',
    targetCount: 3,
    currentCount: 0,
    xpReward: 500,
    coinReward: 100,
    badgeName: 'Apex Spotter',
    expiresInSeconds: 13642,
    expiresAtTimestamp: GLOBAL_QUEST_EXPIRES_AT,
    allowedMakes: [],
    isCompleted: false
  };

  if (persona === 'finder') {
    return [
      baseSpotlight,
      {
        id: 'quest-hunter-supercar',
        title: 'Predator: 500+ HP Exotic',
        description: 'Track down and verify a vehicle pushing 500+ horsepower or Epic/Legendary rarity.',
        targetCount: 1,
        currentCount: 0,
        xpReward: 600,
        coinReward: 120,
        badgeName: 'Apex Predator',
        expiresInSeconds: 86400,
        expiresAtTimestamp: GLOBAL_QUEST_EXPIRES_AT,
        allowedMakes: ['Ferrari', 'Lamborghini', 'Porsche', 'McLaren', 'Aston Martin'],
        isCompleted: false
      },
      {
        id: 'quest-hunter-time-attack',
        title: 'Speed Hunt: High-Performance Coupe',
        description: 'Spot an aggressive performance coupe before tonight’s radar reset.',
        targetCount: 2,
        currentCount: 0,
        xpReward: 450,
        coinReward: 90,
        badgeName: 'Time Attack',
        expiresInSeconds: 86400,
        expiresAtTimestamp: GLOBAL_QUEST_EXPIRES_AT,
        allowedBodyStyles: ['Coupe'],
        isCompleted: false
      }
    ];
  }

  if (persona === 'spotter') {
    return [
      baseSpotlight,
      {
        id: 'quest-spotter-diversity',
        title: 'Sector Survey: 2 Different Body Styles',
        description: 'Document at least 2 distinct vehicle body styles (e.g. Sedan & SUV).',
        targetCount: 2,
        currentCount: 0,
        xpReward: 400,
        coinReward: 80,
        badgeName: 'Field Scout',
        expiresInSeconds: 86400,
        expiresAtTimestamp: GLOBAL_QUEST_EXPIRES_AT,
        allowedMakes: [],
        isCompleted: false
      },
      {
        id: 'quest-spotter-global',
        title: 'Continental Scout: German & Japanese Pair',
        description: 'Photograph 1 German and 1 Japanese vehicle in your city today.',
        targetCount: 2,
        currentCount: 0,
        xpReward: 450,
        coinReward: 90,
        badgeName: 'Global Eye',
        expiresInSeconds: 86400,
        expiresAtTimestamp: GLOBAL_QUEST_EXPIRES_AT,
        allowedMakes: ['Toyota', 'Nissan', 'Honda', 'BMW', 'Porsche', 'Audi', 'Mercedes-Benz'],
        isCompleted: false
      }
    ];
  }

  if (persona === 'love_of_cars') {
    return [
      baseSpotlight,
      {
        id: 'quest-love-heritage',
        title: 'Heritage Preservation: Naturally Aspirated Icon',
        description: 'Spot a heritage naturally aspirated or iconic high-revving sports car.',
        targetCount: 1,
        currentCount: 0,
        xpReward: 500,
        coinReward: 100,
        badgeName: 'Purist',
        expiresInSeconds: 86400,
        expiresAtTimestamp: GLOBAL_QUEST_EXPIRES_AT,
        allowedMakes: ['Porsche', 'Ferrari', 'Mazda', 'Honda', 'BMW'],
        isCompleted: false
      },
      {
        id: 'quest-love-oem',
        title: 'Factory Specimen: Clean OEM Build',
        description: 'Photograph an authentic, unmodified factory production vehicle.',
        targetCount: 2,
        currentCount: 0,
        xpReward: 400,
        coinReward: 80,
        badgeName: 'Connoisseur',
        expiresInSeconds: 86400,
        expiresAtTimestamp: GLOBAL_QUEST_EXPIRES_AT,
        allowedMakes: [],
        isCompleted: false
      }
    ];
  }

  // Safe fallback for 'unspecified'
  return [
    baseSpotlight,
    {
      id: 'quest-german-precision',
      title: 'German Engineering: 2 Sports Cars',
      description: 'Spot 2 German performance cars (Porsche, BMW, Mercedes, or Audi).',
      targetCount: 2,
      currentCount: 0,
      xpReward: 400,
      coinReward: 80,
      badgeName: 'Autobahn Scout',
      expiresInSeconds: 86400,
      expiresAtTimestamp: GLOBAL_QUEST_EXPIRES_AT,
      allowedMakes: ['Porsche', 'BMW', 'Mercedes-Benz', 'Mercedes', 'Audi'],
      isCompleted: false
    },
    {
      id: 'quest-jdm-royalty',
      title: 'JDM Legend: Japanese Icon',
      description: 'Spot a Japanese performance icon (Toyota, Nissan, Honda, Mazda, or Subaru).',
      targetCount: 1,
      currentCount: 0,
      xpReward: 350,
      coinReward: 70,
      badgeName: 'Tokyo Drifter',
      expiresInSeconds: 86400,
      expiresAtTimestamp: GLOBAL_QUEST_EXPIRES_AT,
      allowedMakes: ['Toyota', 'Nissan', 'Honda', 'Mazda', 'Subaru', 'Lexus'],
      isCompleted: false
    }
  ];
}

export const getSavedDailyQuests = (userId?: string, city?: string, country?: string): DailyQuest[] => {
  try {
    if (typeof localStorage !== 'undefined') {
      const today = new Date().toISOString().slice(0, 10);
      const userKey = userId ? `apex_daily_quests_${userId}` : 'apex_daily_quests';
      const dateKey = userId ? `apex_daily_quests_date_${userId}` : 'apex_daily_quests_date';
      const savedDate = localStorage.getItem(dateKey);
      if (savedDate === today) {
        const saved = localStorage.getItem(userKey);
        if (saved) {
          const parsed = JSON.parse(saved);
          if (Array.isArray(parsed) && parsed.length > 0) return parsed;
        }
      } else {
        localStorage.setItem(dateKey, today);
      }
    }
  } catch (e) {}
  return generateAuthoritativeQuests({
    userId: userId || 'guest',
    userCity: city,
    userCountry: country
  });
};

const INITIAL_QUESTS: DailyQuest[] = generateAuthoritativeQuests({ userId: 'guest' });

const INITIAL_MISSIONS: Mission[] = [
  { id: 'm1', title: 'Scan 1 car today', xpReward: 50, completed: false, type: 'scan' },
  { id: 'm2', title: 'Identify 1 Rare or higher', xpReward: 100, completed: false, type: 'rarity' },
  { id: 'm3', title: 'Daily Login Bonus', xpReward: 25, completed: false, type: 'login' },
  { id: 'm4', title: 'Spot an SUV or Coupe', xpReward: 75, completed: false, type: 'body' },
  { id: 'm5', title: 'Scan a car you\'ve never seen', xpReward: 200, completed: false, type: 'new_car' },
  { id: 'm6', title: 'Spot a car with 400+ HP', xpReward: 120, completed: false, type: 'power' },
  { id: 'm7', title: 'Spot an Aero or Tuned car', xpReward: 100, completed: false, type: 'mods' }
];

export const getSavedDailyMissions = (): Mission[] => {
  try {
    if (typeof localStorage !== 'undefined') {
      const today = new Date().toISOString().slice(0, 10);
      const savedDate = localStorage.getItem('apex_daily_missions_date');
      if (savedDate === today) {
        const saved = localStorage.getItem('apex_daily_missions');
        if (saved) {
          const parsed = JSON.parse(saved);
          if (Array.isArray(parsed) && parsed.length > 0) return parsed;
        }
      } else {
        localStorage.setItem('apex_daily_missions_date', today);
      }
    }
  } catch (e) {}
  return INITIAL_MISSIONS;
};

export const INITIAL_BADGES: Badge[] = evaluateBadgeCatalog([], undefined);

const INITIAL_NOTIFICATIONS: NotificationItem[] = [
  {
    id: 'notif-streak-1',
    title: 'Daily Streak Ready to Claim',
    message: 'Log in and spot cars daily to maintain your streak multiplier and earn bonus coins.',
    type: 'reward',
    timestamp: '1h ago',
    read: false,
    actionTab: 'home',
    xpReward: 150
  },
  {
    id: 'notif-event-1',
    title: 'Weekend Supercar Event Live',
    message: 'Supercar Sunday is active: 2× XP on all rare supercar scans.',
    type: 'system',
    timestamp: '3h ago',
    read: true,
    actionTab: 'home'
  }
];

/**
 * Compute real-time leaderboard entries from registered users.
 */
export const computeLeaderboard = (currentUser: UserProfile): LeaderboardEntry[] => {
  const registered = getRegisteredUsers();
  const currentClean = normalizeUsername(currentUser.username);
  let allProfiles: UserProfile[] = [...registered];

  if (currentClean) {
    const existingIdx = allProfiles.findIndex(
      u => normalizeUsername(u.username) === currentClean || u.id === currentUser.id
    );
    if (existingIdx >= 0) {
      allProfiles[existingIdx] = { ...allProfiles[existingIdx], ...currentUser };
    } else {
      allProfiles.push(currentUser);
    }
  }

  // Filter out any entries without a valid username
  allProfiles = allProfiles.filter(u => !!u.username && u.username.trim() !== '');

  if (allProfiles.length === 0) {
    return [
      {
        rank: 1,
        username: currentUser.username || 'you',
        displayName: currentUser.displayName || 'You',
        avatarUrl: currentUser.avatarUrl || 'https://images.unsplash.com/photo-1534528741775-53994a69daeb?q=80&w=400',
        xp: currentUser.xp || 0,
        level: currentUser.level || 1,
        rankChange: 'same',
        isUser: true,
        rarestCard: (currentUser.rarestFind as string) !== 'None' && currentUser.rarestFind ? currentUser.rarestFind : 'None Yet'
      }
    ];
  }

  // Sort by XP descending, then total spots descending
  allProfiles.sort((a, b) => (b.xp || 0) - (a.xp || 0) || (b.totalSpots || 0) - (a.totalSpots || 0));

  return allProfiles.map((p, idx) => {
    const isMe = normalizeUsername(p.username) === currentClean || p.id === currentUser.id;
    return {
      rank: idx + 1,
      username: p.username,
      displayName: p.displayName || p.username,
      avatarUrl: p.avatarUrl || 'https://images.unsplash.com/photo-1534528741775-53994a69daeb?q=80&w=400',
      xp: p.xp || 0,
      level: p.level || 1,
      city: p.city || 'Global',
      country: p.country || 'Global',
      rankChange: 'same',
      isUser: isMe,
      rarestCard: (p.rarestFind as string) !== 'None' && p.rarestFind ? p.rarestFind : 'None Yet'
    };
  });
};

const getSavedUser = (): UserProfile => {
  try {
    if (typeof localStorage !== 'undefined') {
      const saved = localStorage.getItem('apex_user_session');
      if (saved) {
        const parsed = JSON.parse(saved);
        if (parsed && typeof parsed === 'object' && (parsed.id || parsed.username || parsed.displayName)) {
          return {
            ...INITIAL_USER,
            ...parsed
          };
        }
      }
    }
  } catch (e) {
    console.warn('Error reading saved user session:', e);
  }
  return INITIAL_USER;
};

// A card photo address that still works after the app restarts: an inline photo or a web link.
// `blob:` addresses (made by cardImageStorage from IndexedDB) and `indexeddb://` keys only work on this phone, and a
// `blob:` address only until the app closes (fix/card-photos, 2026-11-28).
export const isDurableImageUrl = (u: string | undefined | null): boolean =>
  Boolean(u) && (u!.startsWith('data:') || u!.startsWith('https://') || u!.startsWith('http://'));

export const persistLightweightGarage = (userId: string | undefined, garage: CarCard[]) => {
  try {
    if (typeof localStorage === 'undefined') return;
    // Strip heavy base64 strings to prevent QuotaExceededError in localStorage
    const lightweightGarage = garage.map(c => {
      if (c.imageUrl && c.imageUrl.startsWith('data:')) {
        // Persist binary into IndexedDB asynchronously
        cardImageStorage.storeImage(c.id, c.imageUrl).catch(() => {});
        return {
          ...c,
          imageUrl: `indexeddb://${c.id}`
        };
      }
      // A `blob:` card photo only ever comes from cardImageStorage, i.e. the photo is already in IndexedDB under the
      // card id. The address itself dies when the app closes, so save the durable key instead (fix/card-photos).
      if (c.imageUrl && c.imageUrl.startsWith('blob:')) {
        return {
          ...c,
          imageUrl: `indexeddb://${c.id}`
        };
      }
      return c;
    });

    const json = JSON.stringify(lightweightGarage);
    if (userId) {
      localStorage.setItem(`apex_garage_cards_${userId}`, json);
    }
    localStorage.setItem('apex_garage_cards', json);
  } catch (e) {
    console.warn('[Storage] Failed to persist lightweight garage:', e);
  }
};

const getSavedGarage = (userId?: string): CarCard[] => {
  const mergedCardsMap = new Map<string, CarCard>();
  try {
    if (typeof localStorage !== 'undefined') {
      // 1. User-scoped cards
      if (userId) {
        const userSaved = localStorage.getItem(`apex_garage_cards_${userId}`);
        if (userSaved) {
          const parsed = JSON.parse(userSaved);
          if (Array.isArray(parsed)) {
            parsed.forEach(c => { if (c?.id) mergedCardsMap.set(c.id, c); });
          }
        }
      }

      // 2. Merge legacy global cards (apex_garage_cards)
      const legacySaved = localStorage.getItem('apex_garage_cards');
      if (legacySaved) {
        const parsed = JSON.parse(legacySaved);
        if (Array.isArray(parsed)) {
          parsed.forEach(c => {
            if (c?.id && !mergedCardsMap.has(c.id)) {
              mergedCardsMap.set(c.id, c);
            }
          });
        }
      }

      // 3. Merge legacy apex_garage_items
      const oldItemsSaved = localStorage.getItem('apex_garage_items');
      if (oldItemsSaved) {
        const parsed = JSON.parse(oldItemsSaved);
        if (Array.isArray(parsed)) {
          parsed.forEach(c => {
            if (c?.id && !mergedCardsMap.has(c.id)) {
              mergedCardsMap.set(c.id, c);
            }
          });
        }
      }
    }
  } catch (e) {
    console.warn('Error reading saved garage cards:', e);
  }

  const result = Array.from(mergedCardsMap.values());
  // Asynchronously rehydrate images from cardImageStorage for any card with indexeddb://, a `blob:` address saved by an
  // earlier session (dead after a restart; fix/card-photos), or a missing image
  if (typeof window !== 'undefined' && result.length > 0) {
    setTimeout(async () => {
      // New card objects, never edited in place: the same objects may already sit in the store, and an in-place edit
      // would not re-render the garage (fix/card-photos).
      const restored: CarCard[] = [];
      for (const card of result) {
        if (!card.imageUrl || card.imageUrl.startsWith('indexeddb://') || card.imageUrl.startsWith('blob:')) {
          const storedUrl = await cardImageStorage.getImage(card.id);
          if (storedUrl) restored.push({ ...card, imageUrl: storedUrl });
        }
      }
      if (restored.length > 0) {
        try {
          useApexStore.getState().rehydrateCardImages(restored);
        } catch (_) {}
      }
    }, 100);
  }

  return result;
};

const createSampleCard = (partial: Partial<CarCard> & { id: string; make: string; model: string; imageUrl: string }): CarCard => ({
  cardNumber: `#APX-${Math.floor(100000 + Math.random() * 900000)}`,
  yearEstimate: '2023',
  color: 'Standard',
  bodyStyle: 'Coupe',
  rarity: 'rare',
  rarityScore: 75,
  horsepower: 400,
  topSpeedKmH: 280,
  zeroToHundredSec: 3.8,
  originCountry: 'Germany',
  interestingFact: 'Precision track-tested engineering.',
  briefHistory: 'Iconic performance heritage model.',
  modsDetected: [],
  latApprox: 0,
  lngApprox: 0,
  city: '',
  country: '',
  xpEarned: 250,
  marketValueLowUsd: 85000,
  marketValueHighUsd: 120000,
  scanValidated: true,
  isPublic: true,
  huntTriggered: false,
  privacyLevel: 'public_blurred',
  aiConfidence: 0.98,
  createdAt: new Date().toISOString(),
  ...partial
});

export const SAMPLE_FEED_POSTS: FeedPost[] = [
  {
    id: 'post-sample-1',
    user: {
      id: 'usr-daikoku-1',
      username: 'daikoku_spotter',
      avatarUrl: 'https://images.unsplash.com/photo-1534528741775-53994a69daeb?q=80&w=400&auto=format&fit=crop',
      level: 14
    },
    card: createSampleCard({
      id: 'card-gt3rs-1',
      cardNumber: '#APX-009921',
      make: 'Porsche',
      model: '911 GT3 RS',
      yearEstimate: '2023',
      bodyStyle: 'Coupe',
      rarity: 'legendary',
      rarityScore: 96,
      color: 'Signal Yellow / Carbon',
      topSpeedKmH: 296,
      horsepower: 525,
      zeroToHundredSec: 3.2,
      torqueNm: 465,
      kerbWeightKg: 1450,
      city: 'Tokyo',
      country: 'Japan',
      originCountry: 'Germany',
      interestingFact: 'Equipped with active DRS aero wing.',
      briefHistory: 'The pinnacle of Porsche naturally aspirated motorsport engineering.',
      imageUrl: 'https://images.unsplash.com/photo-1614162692292-7ac56d7f7f1e?q=80&w=1200&auto=format&fit=crop'
    }),
    caption: 'Weissach Package GT3 RS rolling through Daikoku Futo at sunset — Massive active DRS wing in person is insane.',
    likesCount: 142,
    commentsCount: 2,
    comments: [
      {
        id: 'cmt-sample-1',
        user: {
          id: 'usr-milan-1',
          username: 'tifosi_scout',
          avatarUrl: 'https://images.unsplash.com/photo-1507003211169-0a1dd7228f2d?q=80&w=400&auto=format&fit=crop',
          level: 9
        },
        text: 'That Weissach DRS wing looks even wilder in person 🔥',
        createdAt: '1h ago',
        likesCount: 12,
        isLiked: false
      },
      {
        id: 'cmt-sample-2',
        user: {
          id: 'usr-cali-1',
          username: 'cali_apex',
          avatarUrl: 'https://images.unsplash.com/photo-1500648767791-00dcc994a43e?q=80&w=400&auto=format&fit=crop',
          level: 16
        },
        text: 'Daikoku Futo at sunset is peak car culture. Great spot!',
        createdAt: '45m ago',
        likesCount: 8,
        isLiked: true
      }
    ],
    isLiked: false,
    createdAt: '2h ago'
  },
  {
    id: 'post-sample-2',
    user: {
      id: 'usr-milan-1',
      username: 'tifosi_scout',
      avatarUrl: 'https://images.unsplash.com/photo-1507003211169-0a1dd7228f2d?q=80&w=400&auto=format&fit=crop',
      level: 9
    },
    card: createSampleCard({
      id: 'card-296gtb-1',
      cardNumber: '#APX-002960',
      make: 'Ferrari',
      model: '296 GTB Assetto Fiorano',
      yearEstimate: '2024',
      bodyStyle: 'Supercar',
      rarity: 'legendary',
      rarityScore: 94,
      color: 'Rosso Corsa',
      topSpeedKmH: 330,
      horsepower: 830,
      zeroToHundredSec: 2.9,
      torqueNm: 740,
      kerbWeightKg: 1470,
      city: 'Milan',
      country: 'Italy',
      originCountry: 'Italy',
      interestingFact: '120-degree hot-V twin-turbo with MGU-K hybrid.',
      briefHistory: 'Modern Ferrari mid-rear engine masterpiece.',
      imageUrl: 'https://images.unsplash.com/photo-1592198084033-aade902d1aae?q=80&w=1200&auto=format&fit=crop'
    }),
    caption: 'Twin-turbo V6 hybrid screaming through the streets of Milan. Sounds like a mini V12.',
    likesCount: 98,
    commentsCount: 0,
    comments: [],
    isLiked: false,
    createdAt: '5h ago'
  },
  {
    id: 'post-sample-3',
    user: {
      id: 'usr-cali-1',
      username: 'cali_apex',
      avatarUrl: 'https://images.unsplash.com/photo-1500648767791-00dcc994a43e?q=80&w=400&auto=format&fit=crop',
      level: 16
    },
    card: createSampleCard({
      id: 'card-sto-1',
      cardNumber: '#APX-006400',
      make: 'Lamborghini',
      model: 'Huracán STO',
      yearEstimate: '2023',
      bodyStyle: 'Supercar',
      rarity: 'legendary',
      rarityScore: 95,
      color: 'Blu Laufey / Arancio Xanto',
      topSpeedKmH: 310,
      horsepower: 640,
      zeroToHundredSec: 3.0,
      torqueNm: 565,
      kerbWeightKg: 1339,
      city: 'Los Angeles',
      country: 'United States',
      originCountry: 'Italy',
      interestingFact: 'Over 75% of the body panels are carbon fibre.',
      briefHistory: 'Homologated road version of the Super Trofeo race car.',
      imageUrl: 'https://images.unsplash.com/photo-1544829099-b9a0c07fad1a?q=80&w=1200&auto=format&fit=crop'
    }),
    caption: 'Track weapon parked on Sunset Blvd. The roof snorkel and carbon cofango are wild.',
    likesCount: 215,
    commentsCount: 0,
    comments: [],
    isLiked: true,
    createdAt: '1d ago'
  },
  {
    id: 'post-sample-4',
    user: {
      id: 'usr-bimmer-1',
      username: 'bimmer_hunter',
      avatarUrl: 'https://images.unsplash.com/photo-1522075469751-3a6694fb2f61?q=80&w=400&auto=format&fit=crop',
      level: 8
    },
    card: createSampleCard({
      id: 'card-m4csl-1',
      cardNumber: '#APX-004550',
      make: 'BMW',
      model: 'M4 CSL',
      yearEstimate: '2024',
      bodyStyle: 'Coupe',
      rarity: 'epic',
      rarityScore: 89,
      color: 'Frozen Brooklyn Grey',
      topSpeedKmH: 307,
      horsepower: 550,
      zeroToHundredSec: 3.7,
      torqueNm: 650,
      kerbWeightKg: 1625,
      city: 'Munich',
      country: 'Germany',
      originCountry: 'Germany',
      interestingFact: 'Strictly limited to 1,000 units worldwide.',
      briefHistory: 'Coupe Sport Leichtbau celebrating 50 years of BMW M.',
      imageUrl: 'https://images.unsplash.com/photo-1580273916550-e323be2ae537?q=80&w=1200&auto=format&fit=crop'
    }),
    caption: '1 of 1,000 worldwide. Yellow laserlights and the carbon ducktail in the Munich rain.',
    likesCount: 76,
    commentsCount: 0,
    comments: [],
    isLiked: false,
    createdAt: '1d ago'
  },
  {
    id: 'post-sample-5',
    user: {
      id: 'usr-jdm-1',
      username: 'jdm_legends',
      avatarUrl: 'https://images.unsplash.com/photo-1494790108377-be9c29b29330?q=80&w=400&auto=format&fit=crop',
      level: 11
    },
    card: createSampleCard({
      id: 'card-gtr-1',
      cardNumber: '#APX-003500',
      make: 'Nissan',
      model: 'GT-R Nismo (R35)',
      yearEstimate: '2022',
      bodyStyle: 'Coupe',
      rarity: 'epic',
      rarityScore: 91,
      color: 'Stealth Gray / Carbon',
      topSpeedKmH: 330,
      horsepower: 600,
      zeroToHundredSec: 2.8,
      torqueNm: 652,
      kerbWeightKg: 1720,
      city: 'Yokohama',
      country: 'Japan',
      originCountry: 'Japan',
      interestingFact: 'Handbuilt VR38DETT twin-turbo engine crafted by Takumi master artisans.',
      briefHistory: 'The ultimate evolution of the legendary R35 GT-R platform.',
      imageUrl: 'https://images.unsplash.com/photo-1617814076367-b759c7d7e738?q=80&w=1200&auto=format&fit=crop'
    }),
    caption: 'Godzilla spotted outside the Nismo Omori Factory. The dry carbon hood is art.',
    likesCount: 189,
    commentsCount: 0,
    comments: [],
    isLiked: false,
    createdAt: '2d ago'
  }
];

const getSavedPosts = (): FeedPost[] => {
  try {
    if (typeof localStorage !== 'undefined') {
      const saved = localStorage.getItem('apex_user_posts');
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed) && parsed.length > 0) {
          const sampleIds = new Set(SAMPLE_FEED_POSTS.map(s => s.id));
          const filtered = parsed.filter((p: any) => p && p.id && !sampleIds.has(p.id) && !p.id.startsWith('post-sample-'));
          if (filtered.length !== parsed.length) {
            localStorage.setItem('apex_user_posts', JSON.stringify(filtered));
          }
          return filtered;
        }
      }
    }
  } catch (e) {}
  return [];
};

const getSavedOnboarding = (): boolean => {
  try {
    if (typeof localStorage !== 'undefined') {
      const saved = localStorage.getItem('apex_onboarding_v2_completed');
      if (saved === 'true') return true;
    }
  } catch (e) {}
  return false;
};

const getSavedActiveTimedQuest = (): {
  questId: string;
  questTitle: string;
  startedAt: number;
  expiresAt: number;
  targetCount: number;
  currentCount: number;
  windowMinutes: number;
} | null => {
  if (typeof localStorage === 'undefined') return null;
  try {
    const raw = localStorage.getItem('apex_active_timed_quest');
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (parsed && typeof parsed.expiresAt === 'number') {
      if (Date.now() < parsed.expiresAt) {
        return parsed;
      } else {
        localStorage.removeItem('apex_active_timed_quest');
      }
    }
  } catch {}
  return null;
};

const initialSavedUser = getSavedUser();
const initialSavedGarage = getSavedGarage(initialSavedUser.id);
const initialUnlockedSlugs = new Set<string>();
try {
  if (typeof localStorage !== 'undefined' && initialSavedUser.id) {
    const bSaved = localStorage.getItem(`apex_unlocked_badges_${initialSavedUser.id}`);
    if (bSaved) {
      const parsed = JSON.parse(bSaved);
      if (Array.isArray(parsed)) parsed.forEach((s: string) => initialUnlockedSlugs.add(s));
    }
  }
} catch {}
const initialEvaluatedBadges = evaluateBadgeCatalog(initialSavedGarage, initialSavedUser, undefined, initialUnlockedSlugs);
const initialStats = computeAuthoritativeStats(initialSavedGarage, initialEvaluatedBadges, initialSavedUser);
initialSavedUser.totalSpots = initialStats.totalCarsSpotted;
initialSavedUser.badgesUnlocked = initialStats.badgesUnlockedCount;

let activeInitializePromise: Promise<void> | null = null;
let activeInitializeUserId: string | null = null;

export const useApexStore = create<ApexState>((set, get) => ({
  authStatus: 'AUTH_LOADING',
  authUser: (initialSavedUser.email && isValidUuid(initialSavedUser.id)) ? { id: initialSavedUser.id, email: initialSavedUser.email } : null,
  setAuthStatus: (status, authUser) => set(state => ({
    authStatus: status,
    authUser: authUser !== undefined ? authUser : state.authUser
  })),

  activeTab: 'home',
  garageSearchOpen: false,
  garageViewMode: 'grid',
  scannerOpen: false,
  onboardingCompleted: getSavedOnboarding(),
  enthusiastModalOpen: false,
  coinShopOpen: false,
  skinShopCardId: null,
  activeHuntAlert: null,
  activeHuntModal: null,
  selectedCardForDetail: null,
  locationDisplayMode: 'radius',
  localRarityEnabled: typeof localStorage !== 'undefined' ? localStorage.getItem('apex_local_rarity_enabled') !== 'false' : true,
  setLocalRarityEnabled: (enabled: boolean) => {
    try {
      localStorage.setItem('apex_local_rarity_enabled', String(enabled));
    } catch {}
    featureFlags.setLocalRarityEnabled(enabled);
    set({ localRarityEnabled: enabled });
  },
  localRarityXpEnabled: typeof localStorage !== 'undefined' ? localStorage.getItem('apex_local_rarity_xp_enabled') !== 'false' : true,
  setLocalRarityXpEnabled: (enabled: boolean) => {
    try {
      localStorage.setItem('apex_local_rarity_xp_enabled', String(enabled));
    } catch {}
    featureFlags.setLocalRarityXpEnabled(enabled);
    set({ localRarityXpEnabled: enabled });
  },

  user: initialSavedUser,
  garage: initialSavedGarage,
  friends: getUserFriends(initialSavedUser.username),
  activeHunts: [],
  dailyQuests: getSavedDailyQuests(initialSavedUser.id, initialSavedUser.city, initialSavedUser.country),
  activeTimedQuest: getSavedActiveTimedQuest(),
  startTimedQuest: (questId: string) => {
    const quest = get().dailyQuests.find(q => q.id === questId);
    if (!quest) return;
    const windowMinutes = quest.windowMinutes || 15;
    const startedAt = Date.now();
    const expiresAt = startedAt + windowMinutes * 60 * 1000;
    const timedSession = {
      questId: quest.id,
      questTitle: quest.title,
      startedAt,
      expiresAt,
      targetCount: quest.targetCount,
      currentCount: quest.currentCount,
      windowMinutes
    };
    try {
      localStorage.setItem('apex_active_timed_quest', JSON.stringify(timedSession));
    } catch {}
    const updatedQuests = get().dailyQuests.map(q => q.id === questId ? { ...q, startedAtTimestamp: startedAt } : q);
    set({
      activeTimedQuest: timedSession,
      dailyQuests: updatedQuests,
      scannerOpen: true
    });
  },
  cancelTimedQuest: () => {
    try {
      localStorage.removeItem('apex_active_timed_quest');
    } catch {}
    set({ activeTimedQuest: null });
  },
  dailyMissions: getSavedDailyMissions(),
  badges: initialEvaluatedBadges,
  feedPosts: getSavedPosts(),
  economyLedger: [],
  leaderboards: computeLeaderboard(initialSavedUser),
  liveEventExpiresAt: GLOBAL_EVENT_EXPIRES_AT,

  incomingRequests: getIncomingRequests(initialSavedUser.username),
  outgoingRequests: getOutgoingRequests(initialSavedUser.username),

  levelUpLevel: null,
  dismissLevelUp: () => set({ levelUpLevel: null }),

  settingsModalOpen: false,
  setSettingsModalOpen: (open) => set({ settingsModalOpen: open }),
  streakModalOpen: false,
  setStreakModalOpen: (open) => set({ streakModalOpen: open }),
  notificationModalOpen: false,
  setNotificationModalOpen: (open) => set({ notificationModalOpen: open }),
  notifications: INITIAL_NOTIFICATIONS,
  markNotificationAsRead: (id: string) => {
    set((state) => ({
      notifications: state.notifications.map(n => n.id === id ? { ...n, read: true } : n)
    }));
  },
  clearAllNotifications: () => {
    set({ notifications: [] });
  },
  claimDailyStreak: () => {
    const currentUser = get().user;
    const now = new Date();
    const streakInfo = getAuthoritativeStreak(currentUser.streakDays, currentUser.streakLastAt, now);

    if (!streakInfo.canClaim) {
      return { xp: 0, coins: 0, streak: streakInfo.currentStreak, alreadyClaimed: true };
    }

    const newStreak = streakInfo.targetStreak;
    const reward = streakInfo.reward;

    // Single atomic state update for immediate 60 FPS response
    const xpResult = processXpGain(currentUser, reward.xp, `Daily Streak Day ${streakInfo.displayDayNumber}`);
    const updatedUser: UserProfile = {
      ...xpResult.updatedUser,
      streakDays: newStreak,
      coins: (currentUser.coins || 0) + reward.coins,
      streakLastAt: now.toISOString()
    };

    set({
      user: updatedUser,
      levelUpLevel: xpResult.leveledUp ? updatedUser.level : get().levelUpLevel
    });

    try {
      persistItem('apex_user_session', JSON.stringify(updatedUser));
      localStorage.setItem(`apex_last_streak_popup_${currentUser.id || currentUser.username}`, now.toDateString());
    } catch (e) {}

    // Defer remote Supabase network sync and leaderboard recomputation to background
    setTimeout(() => {
      registerOrUpdateUser(updatedUser);
      supabase.auth.updateUser({
        data: {
          streak_days: newStreak,
          streak_last_at: now.toISOString()
        }
      }).catch(() => {});
      set({ leaderboards: computeLeaderboard(updatedUser) });
    }, 250);

    return { xp: reward.xp, coins: reward.coins, streak: newStreak, alreadyClaimed: false };
  },
  setLocationDisplayMode: (mode) => set({ locationDisplayMode: mode }),

  refreshLeaderboards: () => {
    set((state) => ({ leaderboards: computeLeaderboard(state.user) }));
  },

  fetchFriendRequests: () => {
    const currentUsername = get().user.username;
    if (!currentUsername) return;
    set({
      incomingRequests: getIncomingRequests(currentUsername),
      outgoingRequests: getOutgoingRequests(currentUsername),
      friends: getUserFriends(currentUsername)
    });
  },

  sendFriendRequest: async (targetUsername: string) => {
    const currentUser = get().user;
    const res = await apiSendFriendRequest(currentUser, targetUsername);
    get().fetchFriendRequests();
    return res;
  },

  acceptFriendRequest: async (requestId: string) => {
    sounds.playTargetLock();
    const currentUser = get().user;
    const res = await apiAcceptFriendRequest(requestId, currentUser);
    if (res.success) {
      const updatedFriends = getUserFriends(currentUser.username);
      set({ 
        friends: updatedFriends,
        incomingRequests: getIncomingRequests(currentUser.username)
      });
    }
    return res;
  },

  denyFriendRequest: async (requestId: string) => {
    const res = await apiDenyFriendRequest(requestId);
    const currentUsername = get().user.username;
    set({ incomingRequests: getIncomingRequests(currentUsername) });
    return res;
  },

  cancelFriendRequest: async (requestId: string) => {
    const res = await apiCancelFriendRequest(requestId);
    const currentUsername = get().user.username;
    set({ outgoingRequests: getOutgoingRequests(currentUsername) });
    return res;
  },

  switchAccount: async (userId: string) => {
    const users = getRegisteredUsers();
    const targetUser = users.find(u => u.id === userId);
    if (!targetUser) return;

    try {
      persistItem('apex_user_session', JSON.stringify(targetUser));
      persistItem('apex_onboarding_v2_completed', 'true');
    } catch (e) {}

    const userFriends = getUserFriends(targetUser.username);
    const userGarage = getSavedGarage(targetUser.id);

    set({
      user: targetUser,
      garage: userGarage,
      friends: userFriends,
      incomingRequests: getIncomingRequests(targetUser.username),
      outgoingRequests: getOutgoingRequests(targetUser.username),
      leaderboards: computeLeaderboard(targetUser),
      onboardingCompleted: true
    });
  },

  updateUserProfile: (profile) => set((state) => {
    if (profile.hapticsEnabled !== undefined) {
      setHapticsEnabled(profile.hapticsEnabled);
    }
    if (profile.soundEffectsEnabled !== undefined) {
      setSoundEnabled(profile.soundEffectsEnabled);
    }
    const updatedUser = { ...state.user, ...profile };
    try {
      persistItem('apex_user_session', JSON.stringify(updatedUser));
    } catch (e) {}
    
    registerOrUpdateUser(updatedUser);

    // Cloud persistence: sync customization to Supabase profiles & auth metadata
    if (isValidUuid(updatedUser.id) && get().authStatus === 'AUTHENTICATED') {
      const profileUpdates: any = {
        display_name: updatedUser.displayName,
        username: updatedUser.username,
        avatar_url: updatedUser.avatarUrl
      };
      if (updatedUser.city) profileUpdates.city = updatedUser.city;
      if (updatedUser.country) profileUpdates.country = updatedUser.country;

      supabase.from('profiles').update(profileUpdates).eq('id', updatedUser.id).then(
        ({ error }) => {
          if (error && (error.code === '42703' || error.message?.includes('city') || error.message?.includes('does not exist'))) {
            // City column missing on remote table, fallback without city/country
            Promise.resolve(
              supabase.from('profiles').update({
                display_name: updatedUser.displayName,
                username: updatedUser.username,
                avatar_url: updatedUser.avatarUrl
              }).eq('id', updatedUser.id)
            ).catch(() => {});
          }
        },
        () => {}
      );

      supabase.auth.updateUser({
        data: {
          bio: updatedUser.bio,
          driver_title: updatedUser.driverTitle,
          favorite_car: updatedUser.favoriteCar,
          favorite_brand: updatedUser.favoriteBrand,
          card_theme_color: updatedUser.cardThemeColor,
          speed_units: updatedUser.speedUnits,
          sound_effects_enabled: updatedUser.soundEffectsEnabled,
          haptics_enabled: updatedUser.hapticsEnabled !== false,
          city: updatedUser.city,
          country: updatedUser.country
        }
      }).catch(() => {});
    }
    
    return { 
      user: updatedUser,
      leaderboards: computeLeaderboard(updatedUser),
      friends: getUserFriends(updatedUser.username),
      incomingRequests: getIncomingRequests(updatedUser.username),
      outgoingRequests: getOutgoingRequests(updatedUser.username)
    };
  }),

  addFriend: (friend) => {
    set((state) => {
      const cleanTarget = normalizeUsername(friend.username);
      const cleanUser = normalizeUsername(state.user.username);
      const exists = state.friends.some(f => normalizeUsername(f.username) === cleanTarget);
      if (exists) return state;
      const updated = [...state.friends, { ...friend, isFollowing: true }];
      saveUserFriends(cleanUser, updated);
      return { friends: updated };
    });
  },

  removeFriend: (username) => {
    set((state) => {
      const cleanTarget = normalizeUsername(username);
      const cleanUser = normalizeUsername(state.user.username);
      apiRemoveFriendship(cleanUser, cleanTarget);
      const updated = state.friends.filter(f => normalizeUsername(f.username) !== cleanTarget);
      return { friends: updated };
    });
  },

  clearStorageCache: () => {
    try {
      localStorage.removeItem('apex_temp_crop');
      localStorage.removeItem('apex_cached_locations');
    } catch (e) {}
  },

  logoutUser: async () => {
    logAuthTransition('SIGNED_OUT');
    const freshUser = createFreshUser();
    removeItem('apex_user_session');
    removeItem('apex_onboarding_v2_completed');
    removeItem('apex_onboarding_completed');

    set({
      authStatus: 'GUEST',
      authUser: null,
      onboardingCompleted: false,
      settingsModalOpen: false,
      user: freshUser,
      garage: [],
      friends: [],
      incomingRequests: [],
      outgoingRequests: []
    });

    try {
      await supabase.auth.signOut({ scope: 'local' });
    } catch (e) {
      console.warn('Signout error', e);
    }
  },

  deleteAccount: async () => {
    logAuthTransition('ACCOUNT_DELETED');
    const state = get();
    const userId = state.user?.id || state.authUser?.id;

    try {
      // 1. Get current session token for authenticated deletion
      const { data: sessionData } = await supabase.auth.getSession();
      const token = sessionData?.session?.access_token;

      // 2. Call backend deletion API if online
      if (token) {
        try {
          const apiBase = (typeof window !== 'undefined' && window.location.hostname === 'apex-spotter.vercel.app')
            ? ''
            : 'https://apex-spotter.vercel.app';
          await fetch(`${apiBase}/api/account/delete`, {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              'Authorization': `Bearer ${token}`
            }
          });
        } catch (apiErr) {
          console.warn('Backend delete endpoint notice:', apiErr);
        }
      }

      // 3. Trigger Supabase RPC delete_user_account or profile purge directly
      if (userId) {
        try {
          await supabase.rpc('delete_user_account');
        } catch (rpcErr) {
          try {
            await supabase.from('profiles').delete().eq('id', userId);
          } catch (e) {
            console.warn('Profile deletion notice:', e);
          }
        }
      }

      // 4. Sign out auth session
      try {
        await supabase.auth.signOut({ scope: 'global' });
      } catch (soErr) {
        console.warn('Signout after delete notice:', soErr);
      }
    } catch (err) {
      console.warn('Account deletion process notice:', err);
    } finally {
      // 5. Purge all persistent storage caches and local keys
      removeItem('apex_user_session');
      removeItem('apex_onboarding_v2_completed');
      removeItem('apex_onboarding_completed');
      removeItem('apex_user_profile');
      removeItem('apex_garage_items');
      removeItem('apex_registered_users');
      removeItem('apex_theme_color');

      try {
        localStorage.clear();
      } catch (e) {}

      // 6. Reset state to pristine Guest
      const freshUser = createFreshUser();
      set({
        authStatus: 'GUEST',
        authUser: null,
        onboardingCompleted: false,
        settingsModalOpen: false,
        user: freshUser,
        garage: [],
        friends: [],
        incomingRequests: [],
        outgoingRequests: [],
        activeHunts: [],
        feedPosts: [],
        notifications: []
      });
    }
  },

  resetDevelopmentState: async () => {
    const isDev = Boolean((import.meta as any)?.env?.DEV) ||
      (typeof (globalThis as any).process !== 'undefined' && (globalThis as any).process?.env?.NODE_ENV !== 'production');
    if (!isDev) {
      console.warn('[Security] resetDevelopmentState is forbidden in production environments.');
      return;
    }
    try {
      localStorage.clear();
    } catch (e) {}
    const freshUser = createFreshUser();
    set({
      authStatus: 'GUEST',
      authUser: null,
      onboardingCompleted: false,
      settingsModalOpen: false,
      user: freshUser,
      garage: [],
      friends: [],
      incomingRequests: [],
      outgoingRequests: [],
      activeHunts: [],
      feedPosts: [],
      economyLedger: [],
      leaderboards: computeLeaderboard(freshUser),
      dailyQuests: INITIAL_QUESTS,
      dailyMissions: INITIAL_MISSIONS,
      badges: INITIAL_BADGES,
    });
    try {
      await supabase.auth.signOut({ scope: 'global' });
    } catch (e) {}
  },

  awardCoins: (amount: number, reason: string, metadata?: any) => {
    const currentUser = get().user;
    const newBalance = Math.max(0, (currentUser.coins || 0) + amount);
    const entry: EconomyLedgerEntry = {
      id: `ledg_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`,
      timestamp: new Date().toISOString(),
      userId: currentUser.id,
      type: 'credit',
      amount,
      balanceAfter: newBalance,
      item: metadata?.item || 'quest_reward',
      description: reason,
      metadata
    };
    set((state) => ({
      user: { ...state.user, coins: newBalance },
      economyLedger: [entry, ...(state.economyLedger || []).slice(0, 99)]
    }));
  },

  purchaseStreakFreeze: () => {
    const COST = 250;
    const user = get().user;
    if ((user.coins || 0) < COST) {
      return { success: false, error: `Insufficient coins. Streak Freeze costs ${COST} coins (you have ${user.coins || 0}).` };
    }
    const newBalance = user.coins - COST;
    const currentFreezes = user.streakFreezes || 0;
    const entry: EconomyLedgerEntry = {
      id: `ledg_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`,
      timestamp: new Date().toISOString(),
      userId: user.id,
      type: 'debit',
      amount: COST,
      balanceAfter: newBalance,
      item: 'streak_freeze',
      description: 'Purchased Streak Freeze (+1 protection)',
      metadata: { previousFreezes: currentFreezes, newFreezes: currentFreezes + 1 }
    };
    set((state) => ({
      user: { ...state.user, coins: newBalance, streakFreezes: currentFreezes + 1 },
      economyLedger: [entry, ...(state.economyLedger || []).slice(0, 99)]
    }));
    return { success: true };
  },

  purchaseHuntBooster: () => {
    const COST = 500;
    const user = get().user;
    if ((user.coins || 0) < COST) {
      return { success: false, error: `Insufficient coins. Radar Booster costs ${COST} coins (you have ${user.coins || 0}).` };
    }
    const newBalance = user.coins - COST;
    const boostExpiry = new Date(Date.now() + 2 * 60 * 60 * 1000).toISOString();
    const entry: EconomyLedgerEntry = {
      id: `ledg_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`,
      timestamp: new Date().toISOString(),
      userId: user.id,
      type: 'debit',
      amount: COST,
      balanceAfter: newBalance,
      item: 'hunt_booster',
      description: 'Activated 2-Hour Radar Hunt Booster',
      metadata: { activeUntil: boostExpiry }
    };
    set((state) => ({
      user: { ...state.user, coins: newBalance, activeHuntBoosterUntil: boostExpiry },
      economyLedger: [entry, ...(state.economyLedger || []).slice(0, 99)]
    }));
    return { success: true };
  },

  purchaseReScan: () => {
    const COST = 100;
    const user = get().user;
    if ((user.coins || 0) < COST) {
      return { success: false, error: `Insufficient coins. Re-Scan token costs ${COST} coins (you have ${user.coins || 0}).` };
    }
    const newBalance = user.coins - COST;
    const currentTokens = user.rescanTokens || 0;
    const entry: EconomyLedgerEntry = {
      id: `ledg_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`,
      timestamp: new Date().toISOString(),
      userId: user.id,
      type: 'debit',
      amount: COST,
      balanceAfter: newBalance,
      item: 'rescan_token',
      description: 'Purchased Neural Re-Scan Token (+1)',
      metadata: { newTokens: currentTokens + 1 }
    };
    set((state) => ({
      user: { ...state.user, coins: newBalance, rescanTokens: currentTokens + 1 },
      economyLedger: [entry, ...(state.economyLedger || []).slice(0, 99)]
    }));
    return { success: true };
  },

  purchaseCoinPack: (packId: string) => {
    const pack = getCoinPack(packId);
    if (!pack) {
      return { success: false, error: 'Unknown coin pack.' };
    }
    // Mocked purchase: grants coins immediately. Swap for real StoreKit /
    // Google Play Billing purchase verification before shipping to stores.
    const user = get().user;
    const newBalance = (user.coins || 0) + pack.coins;
    const entry: EconomyLedgerEntry = {
      id: `ledg_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`,
      timestamp: new Date().toISOString(),
      userId: user.id,
      type: 'credit',
      amount: pack.coins,
      balanceAfter: newBalance,
      item: 'coin_pack_purchase',
      description: `Purchased ${pack.coins.toLocaleString()} coins (${pack.priceLabel})`,
      metadata: { packId }
    };
    set((state) => ({
      user: { ...state.user, coins: newBalance },
      economyLedger: [entry, ...(state.economyLedger || []).slice(0, 99)]
    }));
    sounds.playXpPop();
    return { success: true };
  },

  purchaseCardSkin: (skinId: string) => {
    const skin = getCardSkin(skinId);
    const user = get().user;
    if (!skin) {
      return { success: false, error: 'Unknown skin.' };
    }
    if ((user.unlockedSkinIds || []).includes(skinId)) {
      return { success: false, error: 'You already own this skin.' };
    }
    if (skin.enthusiastOnly && !user.isPremium) {
      return { success: false, error: 'This skin is exclusive to Enthusiast members.' };
    }
    if ((user.coins || 0) < skin.priceCoins) {
      return { success: false, error: `Insufficient coins. ${skin.name} costs ${skin.priceCoins} coins (you have ${user.coins || 0}).` };
    }
    const newBalance = user.coins - skin.priceCoins;
    const entry: EconomyLedgerEntry = {
      id: `ledg_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`,
      timestamp: new Date().toISOString(),
      userId: user.id,
      type: 'debit',
      amount: skin.priceCoins,
      balanceAfter: newBalance,
      item: 'card_skin',
      description: `Unlocked ${skin.name} card skin`,
      metadata: { skinId }
    };
    set((state) => ({
      user: {
        ...state.user,
        coins: newBalance,
        unlockedSkinIds: [...(state.user.unlockedSkinIds || []), skinId]
      },
      economyLedger: [entry, ...(state.economyLedger || []).slice(0, 99)]
    }));
    sounds.playXpPop();
    return { success: true };
  },

  equipCardSkin: (cardId: string, skinId: string | null) => {
    const user = get().user;
    if (skinId) {
      const skin = getCardSkin(skinId);
      if (!skin) {
        return { success: false, error: 'Unknown skin.' };
      }
      const owned = (user.unlockedSkinIds || []).includes(skinId);
      if (!owned && !(skin.enthusiastOnly && user.isPremium)) {
        return { success: false, error: 'You do not own this skin yet.' };
      }
    }
    set((state) => {
      const updatedGarage = state.garage.map((c) =>
        c.id === cardId ? { ...c, skinId: skinId || undefined } : c
      );
      // The safe save: photos go to IndexedDB, never raw `data:` / `blob:` into localStorage (fix/card-photos).
      persistLightweightGarage(state.user?.id, updatedGarage);
      return { garage: updatedGarage };
    });
    return { success: true };
  },

  canStartFreeScan: () => canStartScan(get().user),

  recordFreeScanUsed: () => {
    set((state) => {
      const today = todayDateString();
      const usedToday = state.user.freeScansResetDate === today ? (state.user.freeScansUsedToday || 0) : 0;
      return {
        user: {
          ...state.user,
          freeScansUsedToday: usedToday + 1,
          freeScansResetDate: today
        }
      };
    });
  },

  subscribeEnthusiast: () => {
    // Mocked purchase: activates Enthusiast immediately for 30 days. Swap for
    // real StoreKit / Google Play Billing subscription verification before
    // shipping to stores.
    const user = get().user;
    const premiumUntil = new Date(Date.now() + 30 * 24 * 60 * 60 * 1000).toISOString();
    const entry: EconomyLedgerEntry = {
      id: `ledg_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`,
      timestamp: new Date().toISOString(),
      userId: user.id,
      type: 'credit',
      amount: 0,
      balanceAfter: user.coins || 0,
      item: 'enthusiast_subscription',
      description: 'Started Enthusiast Mode (7-day free trial)',
      metadata: { premiumUntil }
    };
    set((state) => ({
      user: { ...state.user, isPremium: true, premiumUntil },
      economyLedger: [entry, ...(state.economyLedger || []).slice(0, 99)]
    }));
    sounds.playXpPop();
    return { success: true };
  },

  updateCardInGarage: (cardId: string, updates: Partial<CarCard>) => {
    set((state) => {
      const updatedGarage = state.garage.map((c) =>
        c.id === cardId ? { ...c, ...updates } : c
      );
      // The safe save: photos go to IndexedDB, never raw `data:` / `blob:` into localStorage (fix/card-photos).
      persistLightweightGarage(state.user?.id, updatedGarage);
      return { garage: updatedGarage };
    });
  },

  updateCardUserMetadata: (cardId, metadata) => {
    const currentUserId = get().user?.id;
    set((state) => {
      const card = state.garage.find(c => c.id === cardId);
      if (!card) return state;

      const cardOwnerId = (card as any).userId || (card as any).user_id || state.user.id;
      if (cardOwnerId && currentUserId && cardOwnerId !== currentUserId) {
        console.warn('[updateCardUserMetadata] Rejected: user is not card owner');
        return state;
      }

      const updatedGarage = state.garage.map((c) => {
        if (c.id !== cardId) return c;
        return {
          ...c,
          notes: metadata.notes !== undefined ? metadata.notes : c.notes,
          privacyLevel: metadata.privacyLevel || c.privacyLevel,
          userCorrectionReport: metadata.suggestedCorrection || c.userCorrectionReport
        };
      });

      try {
        persistLightweightGarage(currentUserId || 'default', updatedGarage);
      } catch (e) {}

      if (currentUserId && !currentUserId.startsWith('user_')) {
        supabase.from('garage').update({
          notes: metadata.notes,
          specs: {
            ...((card as any).specs || {}),
            userCorrectionReport: metadata.suggestedCorrection
          }
        }).eq('id', cardId).then(() => {}, () => {});
      }

      return { garage: updatedGarage };
    });
  },

  blockUser: (targetUserId: string) => {
    set((state) => {
      const currentBlocked = state.user.blockedUsers || [];
      if (currentBlocked.includes(targetUserId)) return state;
      const updatedBlocked = [...currentBlocked, targetUserId];
      return {
        user: { ...state.user, blockedUsers: updatedBlocked },
        feedPosts: state.feedPosts.filter((p) => p.user.id !== targetUserId)
      };
    });
  },

  unblockUser: (targetUserId: string) => {
    set((state) => ({
      user: {
        ...state.user,
        blockedUsers: (state.user.blockedUsers || []).filter((id) => id !== targetUserId)
      }
    }));
  },

  setActiveTab: (tab) => set({ activeTab: tab }),
  setGarageSearchOpen: (open) => set({ garageSearchOpen: open }),
  setGarageViewMode: (mode) => set({ garageViewMode: mode }),

  setScannerOpen: (open) => set({ scannerOpen: open }),

  setPersona: (persona) => set((state) => ({
    user: { ...state.user, persona },
    dailyQuests: getSavedDailyQuests(state.user.id, state.user.city, state.user.country)
  })),
  
  initializeSession: async (userId: string, authEmail?: string, provider?: string, userMetadata?: any) => {
    if (!isValidUuid(userId)) {
      console.warn('[initializeSession] Rejected non-UUID userId:', userId);
      return;
    }
    if (activeInitializePromise && activeInitializeUserId === userId) {
      return activeInitializePromise;
    }
    activeInitializeUserId = userId;
    activeInitializePromise = (async () => {
      logAuthTransition('PROFILE_LOADING', userId, authEmail);
      const resolvedEmail = authEmail || '';
      const determinedProvider = provider || (resolvedEmail.includes('gmail') || resolvedEmail.includes('google') ? 'google' : 'email');

      set({ 
        authStatus: 'AUTHENTICATED_PROFILE_LOADING',
        authUser: {
          id: userId,
          email: resolvedEmail,
          provider: determinedProvider
        }
      });

      try {
        const cached = getSavedUser();
        const isCachedSameUser = cached.id === userId;

        // 1. Authoritatively fetch profile from Supabase with resilient 4s timeout & schema fallback
        let profile: any = null;
        let garage: any[] | null = null;
        let profileWasAnswered = false;
        try {
          const fullColumns = 'id, username, display_name, avatar_url, level, xp, coins, streak_days, last_scan_at, total_spots, rarest_find, created_at, daily_scans_count, daily_scans_reset_at, last_login_at, city, country';
          const coreColumns = 'id, username, display_name, avatar_url, level, xp, coins, streak_days, last_scan_at, total_spots, rarest_find, created_at, daily_scans_count, daily_scans_reset_at, last_login_at';

          // Promise.resolve: one request shared by both waits (a query builder re-sends on every then)
          const profilePromise = Promise.resolve(supabase
            .rpc('get_my_profile')
            .select(fullColumns)
            .maybeSingle());
          const profileTimeout = new Promise<any>((resolve) =>
            setTimeout(() => resolve({ data: null, error: new Error('TIMEOUT') }), 4000)
          );
          let res = await Promise.race([profilePromise, profileTimeout]);
          if (res?.error?.message === 'TIMEOUT') {
            // D60: a slow answer is not "no profile". Wait a little longer for the same request.
            res = await Promise.race([profilePromise, new Promise<any>((resolve) =>
              setTimeout(() => resolve({ data: null, error: new Error('TIMEOUT') }), PROFILE_EXTRA_WAIT_MS))]);
          }
          if (res?.error && (res.error.code === '42703' || res.error.message?.includes('city') || res.error.message?.includes('does not exist'))) {
            // Fallback to core columns if city/country does not exist in the remote database yet
            res = await supabase
              .rpc('get_my_profile')
              .select(coreColumns)
              .maybeSingle();
          }
          if (res?.data) profile = res.data;
          profileWasAnswered = profileAnswered(res);
        } catch (err) {
          console.warn('[initializeSession] Profile query error/timeout:', err);
        }

        // 2. Fetch garage cars belonging to this auth user with resilient 12s timeout + retry
        try {
          const fetchGarage = () => supabase
            .from('garage')
            .select('*')
            .eq('user_id', userId)
            .order('scanned_at', { ascending: false })
            .limit(1000);
          const garageTimeout = (ms: number) => new Promise<any>((resolve) => 
            setTimeout(() => resolve({ data: null, error: new Error('TIMEOUT') }), ms)
          );
          let res = await Promise.race([fetchGarage(), garageTimeout(12000)]);
          if (!res?.data || res?.error) {
            console.warn('[initializeSession] Garage query retry attempt 2...');
            res = await Promise.race([fetchGarage(), garageTimeout(6000)]);
          }
          if (res?.data) garage = res.data;
        } catch (err) {
          console.warn('[initializeSession] Garage query error/timeout:', err);
        }

        // Determine derived username & display name
        const derivedUsername = profile?.username || 
          (isCachedSameUser && cached.username && !cached.username.startsWith('hunter_') ? cached.username : null) ||
          userMetadata?.username || 
          (resolvedEmail ? resolvedEmail.split('@')[0].replace(/[^a-z0-9_]/gi, '').toLowerCase() : `hunter_${userId.substring(0, 6)}`);

        const derivedDisplayName = profile?.display_name || 
          (isCachedSameUser && cached.displayName ? cached.displayName : null) ||
          userMetadata?.full_name || 
          userMetadata?.display_name || 
          'Apex Hunter';

        // If missing profile row in Supabase and we have network, create one idempotently
        // IMPORTANT: NEVER send xp, level, coins, total_spots, rarest_find in client upsert!
        // Client modification of those protected stats violates protect_profile_stats_trigger.
        if (!profile && profileWasAnswered && isValidUuid(userId)) {
          const newProfileRow = {
            id: userId,
            username: derivedUsername,
            display_name: derivedDisplayName
          };
          try {
            await supabase.from('profiles').upsert([newProfileRow], { onConflict: 'id' });
          } catch (insertErr) {
            console.warn('Idempotent profile creation notice:', insertErr);
          }
        }

        // Determine if this account is an established existing active profile
        const isExistingActiveUser = Boolean(
          profileLooksEstablished(profile) ||
          (garage && garage.length > 0) ||
          (isCachedSameUser && (cached.totalSpots > 0 || cached.xp > 0)) ||
          getSavedOnboarding()
        );

        // Authoritative onboarding state: never revert completed onboarding to false
        const isOnboardingDone = 
          userMetadata?.onboarding_completed === true || 
          getSavedOnboarding() === true ||
          (isExistingActiveUser && userMetadata?.onboarding_completed !== false);

        if (isOnboardingDone && userMetadata?.onboarding_completed !== true) {
          supabase.auth.updateUser({ data: { onboarding_completed: true } }).catch(() => {});
        }
      const resolvedStreakDays = (profile?.streak_days && profile.streak_days > 0)
        ? profile.streak_days
        : (userMetadata?.streak_days || (cached.id === userId ? cached.streakDays : 0) || 0);

      const resolvedStreakLastAt = userMetadata?.streak_last_at || 
        (profile as any)?.streak_last_at || 
        profile?.last_scan_at || 
        (cached.id === userId ? cached.streakLastAt : undefined) || 
        undefined;

      const resolvedHaptics = userMetadata?.haptics_enabled !== undefined 
        ? userMetadata.haptics_enabled !== false 
        : true;
      setHapticsEnabled(resolvedHaptics);

      const resolvedSound = userMetadata?.sound_effects_enabled !== false;
      setSoundEnabled(resolvedSound);

      // Hydrate local cache and remote garage cards
      const localCards = getSavedGarage(userId);
      const cardMap = new Map<string, CarCard>();

      // Check for orphaned guest cards from before authentication
      try {
        const guestCards = getSavedGarage();
        if (guestCards && guestCards.length > 0) {
          guestCards.forEach(c => {
            if (c?.id && !cardMap.has(c.id)) {
              (c as any).userId = userId;
              cardMap.set(c.id, c);
            }
          });
        }
      } catch (e) {}

      localCards.forEach(c => { if (c?.id) cardMap.set(c.id, c); });

      if (garage && garage.length > 0) {
        garage.forEach(g => {
          const existing = cardMap.get(g.id);
          const specs = (typeof g.specs === 'object' && g.specs !== null) ? g.specs : {};
          const remoteCard: CarCard = {
            id: g.id,
            cardNumber: g.card_number || existing?.cardNumber || `#APX-${g.id.substring(0, 6).toUpperCase()}`,
            make: g.make,
            model: g.model,
            generation: specs.generation || existing?.generation,
            trim: specs.trim || existing?.trim,
            yearEstimate: String(g.year_estimate || g.year || specs.yearEstimate || existing?.yearEstimate || '2023'),
            releasedYear: String(g.year_estimate || g.year || specs.yearEstimate || existing?.releasedYear || '2023'),
            productionYears: specs.productionYears || existing?.productionYears,
            discontinuedStatus: existing?.discontinuedStatus,
            color: g.color || existing?.color || 'Standard',
            bodyStyle: (g.body_style as any) || specs.bodyStyle || existing?.bodyStyle || 'Coupe',
            rarity: (g.rarity || existing?.rarity || 'rare').toLowerCase() as RarityTier,
            rarityScore: specs.rarityScore || g.rarity_score || existing?.rarityScore || 75,
            horsepower: g.horsepower || specs.horsepower || existing?.horsepower || 0,
            topSpeedKmH: g.top_speed_kmh || specs.topSpeedKmH || existing?.topSpeedKmH || 0,
            engine: specs.engine || existing?.engine,
            zeroToHundredSec: specs.zeroToHundredSec || g.zero_to_hundred_sec || existing?.zeroToHundredSec || 3.8,
            torqueNm: specs.torqueNm || existing?.torqueNm,
            kerbWeightKg: specs.kerbWeightKg || existing?.kerbWeightKg,
            originCountry: specs.originCountry || g.origin_country || existing?.originCountry || g.country || 'Global',
            interestingFact: specs.interestingFact || g.interesting_fact || existing?.interestingFact || 'Precision engineering.',
            briefHistory: specs.briefHistory || g.brief_history || existing?.briefHistory || `${g.make} ${g.model}`,
            modsDetected: specs.modsDetected || g.mods_detected || existing?.modsDetected || [],
            imageUrl: g.image_url || existing?.imageUrl || '',
            imageHash: g.image_hash || specs.imageHash || existing?.imageHash,
            latApprox: g.latitude || existing?.latApprox || 0,
            lngApprox: g.longitude || existing?.lngApprox || 0,
            city: g.city || existing?.city || 'Local Area',
            country: g.country || existing?.country || 'Global',
            xpEarned: g.xp_earned || existing?.xpEarned || 250,
            marketValueLowUsd: specs.marketValueLowUsd || existing?.marketValueLowUsd || 30000,
            marketValueHighUsd: specs.marketValueHighUsd || existing?.marketValueHighUsd || 45000,
            scanValidated: true,
            isPublic: true,
            huntTriggered: false,
            privacyLevel: specs.privacyLevel || existing?.privacyLevel || 'public_blurred',
            aiConfidence: g.confidence || specs.aiConfidence || existing?.aiConfidence || 0.95,
            createdAt: g.scanned_at || g.created_at || existing?.createdAt || new Date().toISOString()
          };
          (remoteCard as any).serverRecorded = true;
          if (existing?.imageUrl && (!remoteCard.imageUrl || remoteCard.imageUrl.startsWith('indexeddb://'))) {
            remoteCard.imageUrl = existing.imageUrl;
          }
          cardMap.set(g.id, remoteCard);
        });
      }
      const hydratedGarage: CarCard[] = Array.from(cardMap.values());

      // Cloud Persistence: If user has unrecorded local cards, sync them to Supabase in background
      if (userId && !userId.startsWith('user_')) {
        const unrecordedCards = hydratedGarage.filter(c => !(c as any).serverRecorded);
        if (unrecordedCards.length > 0) {
          const syncPayloads = unrecordedCards.map(c => ({
            id: c.id,
            user_id: userId,
            make: c.make,
            model: c.model,
            year_estimate: String(c.yearEstimate || '2023'),
            year: String(c.yearEstimate || '2023'),
            color: c.color || 'Standard',
            rarity: (c.rarity || 'common').toLowerCase(),
            card_number: c.cardNumber || `#APX-${Math.floor(100000 + Math.random() * 900000)}`,
            // Only a photo that works on other phones is uploaded; a local `blob:` / `indexeddb://` address is not
            // (fix/card-photos)
            image_url: isDurableImageUrl(c.imageUrl) ? c.imageUrl : '',
            city: c.city || 'Local Area',
            country: c.country || 'Global',
            // A2 / B-14: a Hidden spot is saved without a position
            latitude: c.privacyLevel === 'no_hunt_private' ? null : (c.latApprox || null),
            longitude: c.privacyLevel === 'no_hunt_private' ? null : (c.lngApprox || null),
            horsepower: c.horsepower || 0,
            top_speed_kmh: c.topSpeedKmH || 0,
            xp_earned: c.xpEarned || 250,
            is_minted: true,
            scanned_at: c.createdAt || new Date().toISOString(),
            body_style: c.bodyStyle || 'Coupe',
            confidence: c.aiConfidence || 0.95,
            specs: {
              ...(c as any).specs,
              imageHash: c.imageHash || null,
              generation: c.generation,
              trim: c.trim,
              productionYears: c.productionYears,
              discontinuedStatus: c.discontinuedStatus,
              engine: c.engine,
              torqueNm: c.torqueNm,
              zeroToHundredSec: c.zeroToHundredSec,
              kerbWeightKg: c.kerbWeightKg,
              originCountry: c.originCountry,
              interestingFact: c.interestingFact,
              briefHistory: c.briefHistory,
              modsDetected: c.modsDetected,
              rarityScore: c.rarityScore,
              privacyLevel: c.privacyLevel,
              marketValueLowUsd: c.marketValueLowUsd,
              marketValueHighUsd: c.marketValueHighUsd
            }
          }));

          supabase.from('garage').upsert(syncPayloads, { onConflict: 'id' }).then(
            ({ error: syncErr }) => {
              if (!syncErr) {
                const syncedIds = new Set(unrecordedCards.map(c => c.id));
                set((s) => ({
                  garage: s.garage.map(c => syncedIds.has(c.id) ? { ...c, serverRecorded: true, cloudSyncError: undefined } : c),
                  selectedCardForDetail: s.selectedCardForDetail && syncedIds.has(s.selectedCardForDetail.id)
                    ? { ...s.selectedCardForDetail, serverRecorded: true, cloudSyncError: undefined }
                    : s.selectedCardForDetail
                }));
                persistLightweightGarage(userId, get().garage);
              } else {
                console.warn('[SyncUnsyncedCards] Background upsert notice:', syncErr.message);
                const errMsg = syncErr.message;
                const syncedIds = new Set(unrecordedCards.map(c => c.id));
                set((s) => ({
                  garage: s.garage.map(c => syncedIds.has(c.id) ? { ...c, serverRecorded: false, cloudSyncError: errMsg } : c),
                  selectedCardForDetail: s.selectedCardForDetail && syncedIds.has(s.selectedCardForDetail.id)
                    ? { ...s.selectedCardForDetail, serverRecorded: false, cloudSyncError: errMsg }
                    : s.selectedCardForDetail
                }));
              }
            },
            (err: any) => {
              console.warn('[SyncUnsyncedCards] Background upsert exception:', err);
              const errMsg = err?.message || 'Network exception';
              const syncedIds = new Set(unrecordedCards.map(c => c.id));
              set((s) => ({
                garage: s.garage.map(c => syncedIds.has(c.id) ? { ...c, serverRecorded: false, cloudSyncError: errMsg } : c),
                selectedCardForDetail: s.selectedCardForDetail && syncedIds.has(s.selectedCardForDetail.id)
                  ? { ...s.selectedCardForDetail, serverRecorded: false, cloudSyncError: errMsg }
                  : s.selectedCardForDetail
              }));
            }
          );
        }
      }

      // Restore unlocked badge slugs from metadata and local storage
      const unlockedBadgesSet = new Set<string>();
      if (Array.isArray(userMetadata?.unlocked_badges)) {
        userMetadata.unlocked_badges.forEach((s: string) => unlockedBadgesSet.add(s));
      }
      try {
        const localUnlocked = localStorage.getItem(`apex_unlocked_badges_${userId}`);
        if (localUnlocked) {
          const parsed = JSON.parse(localUnlocked);
          if (Array.isArray(parsed)) parsed.forEach((s: string) => unlockedBadgesSet.add(s));
        }
      } catch {}

      const mergedUser: UserProfile = {
        ...INITIAL_USER,
        id: userId,
        username: derivedUsername,
        displayName: derivedDisplayName,
        email: resolvedEmail,
        avatarUrl: profile?.avatar_url || (isCachedSameUser ? cached.avatarUrl : null) || INITIAL_USER.avatarUrl,
        level: profile?.level ?? (isCachedSameUser && cached.level > 1 ? cached.level : 1),
        xp: profile?.xp ?? (isCachedSameUser && cached.xp > 0 ? cached.xp : 0),
        coins: profile?.coins ?? (isCachedSameUser && cached.coins > 50 ? cached.coins : 50),
        streakDays: resolvedStreakDays,
        streakLastAt: resolvedStreakLastAt,
        city: profile?.city || (isCachedSameUser ? cached.city : '') || userMetadata?.city || '',
        country: profile?.country || (isCachedSameUser ? cached.country : '') || userMetadata?.country || '',
        bio: userMetadata?.bio || (isCachedSameUser ? cached.bio : '') || '',
        driverTitle: userMetadata?.driver_title || (isCachedSameUser ? cached.driverTitle : 'Apex Spotter'),
        favoriteCar: userMetadata?.favorite_car || (isCachedSameUser ? cached.favoriteCar : ''),
        favoriteBrand: userMetadata?.favorite_brand || (isCachedSameUser ? cached.favoriteBrand : ''),
        cardThemeColor: userMetadata?.card_theme_color || (isCachedSameUser ? cached.cardThemeColor : '#E8B84B'),
        speedUnits: userMetadata?.speed_units || (isCachedSameUser ? cached.speedUnits : 'kmh'),
        soundEffectsEnabled: userMetadata?.sound_effects_enabled !== false,
        hapticsEnabled: resolvedHaptics
      };

      // Authoritatively evaluate 106+ badge catalog against real spotted history
      const evaluatedBadges = evaluateBadgeCatalog(hydratedGarage, mergedUser, undefined, unlockedBadgesSet);

      // Compute unified authoritative statistics
      const authoritativeStats = computeAuthoritativeStats(hydratedGarage, evaluatedBadges, mergedUser);
      mergedUser.totalSpots = authoritativeStats.totalCarsSpotted;
      mergedUser.badgesUnlocked = authoritativeStats.badgesUnlockedCount;
      mergedUser.rarestFind = authoritativeStats.highestTier !== 'none' ? authoritativeStats.highestTier : 'common';

      // Restore or generate 3-tier location-aware quests
      const serverDailyScans = profile?.daily_scans_count ?? 0;
      const userQuests = getSavedDailyQuests(userId, mergedUser.city, mergedUser.country).map(q => {
        if (q.id.includes('3scans') || q.id === 'quest-daily-spotlight') {
          return {
            ...q,
            currentCount: Math.max(q.currentCount, serverDailyScans),
            isCompleted: Math.max(q.currentCount, serverDailyScans) >= q.targetCount
          };
        }
        return q;
      });

      // Persist to local storage for offline durability
      try {
        persistItem('apex_user_session', JSON.stringify(mergedUser));
        persistLightweightGarage(mergedUser.id, hydratedGarage);
        if (isOnboardingDone) {
          persistItem('apex_onboarding_v2_completed', 'true');
        }
      } catch (e) {}

      await registerOrUpdateUser(mergedUser, { syncServer: profileWasAnswered });
      logAuthTransition('PROFILE_LOADED', userId, resolvedEmail);

      set({
        authStatus: 'AUTHENTICATED',
        authUser: {
          id: userId,
          email: resolvedEmail,
          provider: determinedProvider
        },
        user: mergedUser,
        garage: hydratedGarage,
        badges: evaluatedBadges,
        dailyQuests: userQuests,
        friends: getUserFriends(mergedUser.username),
        incomingRequests: getIncomingRequests(mergedUser.username),
        outgoingRequests: getOutgoingRequests(mergedUser.username),
        leaderboards: computeLeaderboard(mergedUser),
        onboardingCompleted: isOnboardingDone
      });

      try {
        await get().fetchFeedPosts();
      } catch (e) {}

      try {
        await get().purgeExpiredDeletedCards();
      } catch (e) {}
    } catch (err) {
      console.warn('Error during initializeSession:', err);
      logAuthTransition('AUTH_ERROR', userId, authEmail, { error: err });
      if (!isValidUuid(userId)) {
        set({ authStatus: 'GUEST', authUser: null });
        return;
      }
      const cached = getSavedUser();
      const fallbackUser: UserProfile = {
        ...cached,
        id: userId,
        email: resolvedEmail || cached.email
      };
      set({
        authStatus: 'AUTHENTICATED',
        authUser: {
          id: userId,
          email: fallbackUser.email,
          provider: determinedProvider
        },
        user: fallbackUser,
        garage: getSavedGarage(userId),
        onboardingCompleted: getSavedOnboarding()
      });
    }
  })().finally(() => {
    activeInitializePromise = null;
    activeInitializeUserId = null;
  });
  return activeInitializePromise;
},

  fetchFeedPosts: async () => {
    try {
      let postsData: any[] | null = null;
      const { data, error } = await supabase
        .from('posts')
        .select(`
          id, caption, likes_count, comments_count, created_at, media_type, media_url, thumbnail_url,
          profiles ( id, username, avatar_url, level ),
          garage ( * )
        `)
        .order('created_at', { ascending: false })
        .limit(30);

      if (error) {
        if (error.message?.includes('media_type') || error.message?.includes('column')) {
          // Graceful fallback for unmigrated database instances
          const { data: legacyData, error: legacyError } = await supabase
            .from('posts')
            .select(`
              id, caption, likes_count, comments_count, created_at,
              profiles ( id, username, avatar_url, level ),
              garage ( * )
            `)
            .order('created_at', { ascending: false })
            .limit(30);
          if (!legacyError && legacyData) {
            postsData = legacyData;
          }
        } else {
          console.error("Error fetching feed posts:", error.message);
          return;
        }
      } else {
        postsData = data;
      }

      if (postsData && postsData.length > 0) {
        const mappedPosts: FeedPost[] = postsData.map((p: any) => ({
          id: p.id,
          user: {
            id: p.profiles?.id || 'unknown',
            username: p.profiles?.username || 'unknown',
            avatarUrl: p.profiles?.avatar_url || 'https://images.unsplash.com/photo-1534528741775-53994a69daeb?w=100&h=100&fit=crop',
            level: p.profiles?.level || 1
          },
          mediaType: p.media_type || (p.garage ? 'image' : 'image'),
          mediaUrl: p.media_url || p.garage?.image_url,
          thumbnailUrl: p.thumbnail_url || p.garage?.image_url,
          card: p.garage ? {
            id: p.garage.id || 'unknown',
            cardNumber: p.garage.card_number || '#APX-UNKNOWN',
            make: p.garage.make || 'Unknown',
            model: p.garage.model || 'Unknown',
            yearEstimate: p.garage.year_estimate || 'Unknown',
            color: p.garage.color || 'Unknown',
            rarity: p.garage.rarity || 'common',
            rarityScore: 50,
            imageUrl: p.garage.image_url || '',
            city: p.garage.city || 'Unknown',
            country: p.garage.country || 'Unknown',
            latApprox: p.garage.latitude || 0,
            lngApprox: p.garage.longitude || 0,
            horsepower: p.garage.horsepower || 0,
            topSpeedKmH: p.garage.top_speed_kmh || 0,
            xpEarned: p.garage.xp_earned || 0,
            isMinted: p.garage.is_minted || false,
            createdAt: p.garage.scanned_at || new Date().toISOString(),
            bodyStyle: 'Coupe',
            originCountry: 'Unknown',
            interestingFact: p.caption || 'No fact provided.',
            briefHistory: '',
            modsDetected: [],
            marketValueLowUsd: 0,
            marketValueHighUsd: 0,
            scanValidated: true,
            isPublic: true,
            huntTriggered: false,
            privacyLevel: 'public_blurred',
            aiConfidence: 0.99
          } : undefined,
          likesCount: p.likes_count || 0,
          commentsCount: p.comments_count || 0,
          isLiked: false,
          createdAt: p.created_at
        }));
        
        const localSaved = getSavedPosts();
        const serverPostIds = new Set(mappedPosts.map(p => p.id));
        const localOnly = localSaved.filter(p => !serverPostIds.has(p.id));
        const mergedAll = [...localOnly, ...mappedPosts];
        set({ feedPosts: mergedAll });
      } else {
        set({ feedPosts: getSavedPosts() });
      }
    } catch (e) {
      console.error('Failed to fetch feed posts:', e);
      set({ feedPosts: getSavedPosts() });
    }
  },

  completeOnboarding: () => {
    try {
      persistItem('apex_onboarding_v2_completed', 'true');
      supabase.auth.updateUser({
        data: { onboarding_completed: true }
      }).catch((e) => {
        console.warn('Notice updating onboarding metadata:', e);
      });
    } catch (e) {}
    const currentUser = get().user;
    registerOrUpdateUser(currentUser);
    set({ 
      onboardingCompleted: true,
      leaderboards: computeLeaderboard(currentUser)
    });
  },

  addCardToGarage: async (newCard, customCaption, options) => {
    sounds.playXpPop();
    const shouldPublishToFeed = options?.publishToFeed === true;
    const postCaption = shouldPublishToFeed ? (customCaption?.trim() || `Just discovered this ${newCard.make} ${newCard.model} in ${newCard.city}!`) : null;
    
    // Count previous spots of this vehicle model in current user's garage
    const previousSpotsOfModel = get().garage.filter(
      c => c.make.toLowerCase() === newCard.make.toLowerCase() && c.model.toLowerCase() === newCard.model.toLowerCase()
    ).length;
    const isFirstEverDiscovery = previousSpotsOfModel === 0;

    const discoveryXpResult = calculateDiscoveryXp({
      rarity: newCard.rarity,
      isFirstEverDiscovery,
      previousSpotsOfModel,
      identificationQuality: {
        hasMake: Boolean(newCard.make),
        hasModel: Boolean(newCard.model),
        hasGeneration: Boolean(newCard.generation),
        hasYearRange: Boolean(newCard.yearEstimate || newCard.productionYears),
        hasTrim: Boolean(newCard.trim)
      },
      context: {
        isNewLocation: !get().garage.some(c => c.city && c.city.toLowerCase() === (newCard.city || '').toLowerCase()),
        isNight: new Date().getHours() >= 20 || new Date().getHours() < 6
      }
    });

    let authoritativeXp = discoveryXpResult.finalAwardedXp;
    let authoritativeRarity = newCard.rarity;
    let serverCardId = newCard.id;

    // Apply location privacy configuration
    const privacyMode = options?.privacyMode || 'approx_delayed_5';
    let cardPrivacyLevel: PrivacyLevel = 'public_blurred';
    let isPublicCard = true;

    if (privacyMode === 'private_hidden') {
      cardPrivacyLevel = 'no_hunt_private';
      isPublicCard = false;
    } else if (privacyMode === 'exact_delayed_15') {
      cardPrivacyLevel = 'approximate_only';
      isPublicCard = true;
    } else {
      cardPrivacyLevel = 'public_blurred';
      isPublicCard = true;
    }

    let localRarityData: LocalRarityInfo | undefined = newCard.localRarity;

    // Location Correctness: Reconcile scan location with genuine captured coordinates
    const currentUser = get().user;
    const hasRealUserCoords = Boolean(currentUser.latitude && currentUser.longitude && currentUser.latitude !== 0 && currentUser.longitude !== 0);
    const isMockOrScannerFallback = (
      (!newCard.latApprox || newCard.latApprox === 0) ||
      (Math.abs(newCard.latApprox - 35.6762) < 0.05 && Math.abs(newCard.lngApprox - 139.6503) < 0.05 && (newCard.city === 'Tokyo' || !currentUser.city || currentUser.city !== 'Tokyo')) ||
      (Math.abs(newCard.latApprox - 22.2855) < 0.05 && Math.abs(newCard.lngApprox - 114.1577) < 0.05 && (newCard.city === 'Hong Kong' || !currentUser.city || currentUser.city !== 'Hong Kong'))
    );

    let resolvedLat = newCard.latApprox || 0;
    let resolvedLng = newCard.lngApprox || 0;
    let resolvedCity = newCard.city || '';
    let resolvedCountry = newCard.country || '';

    if (hasRealUserCoords && (isMockOrScannerFallback || !resolvedLat || !resolvedLng)) {
      resolvedLat = currentUser.latitude;
      resolvedLng = currentUser.longitude;
      resolvedCity = currentUser.city || 'Local Area';
      resolvedCountry = currentUser.country || 'Global';
    } else if (!hasRealUserCoords && isMockOrScannerFallback) {
      resolvedLat = 0;
      resolvedLng = 0;
      resolvedCity = 'Location Unavailable';
      resolvedCountry = '';
    }

    newCard = {
      ...newCard,
      latApprox: resolvedLat,
      lngApprox: resolvedLng,
      city: resolvedCity,
      country: resolvedCountry
    };

    // Check if scan was already recorded authoritatively during onScanCompleted
    if ((newCard as any).serverRecorded) {
      if ((newCard as any).serverCardId) {
        serverCardId = (newCard as any).serverCardId;
      }
      if (shouldPublishToFeed && postCaption) {
        try {
          supabase.from('posts').insert([{
            user_id: get().user?.id,
            car_id: serverCardId,
            caption: postCaption,
            likes_count: 0,
            comments_count: 0
          }]);
        } catch (_) {}
      }
    } else {
      // Invoke Authoritative Server-Side PostgreSQL RPC if connected
      try {
        const canonicalId = (newCard as any).canonicalVehicleId || 
          `${newCard.make}-${newCard.model}`.toLowerCase().replace(/[^a-z0-9]+/g, '-');

        const { data: rpcResult, error: rpcError } = await supabase.rpc('record_car_scan', {
        p_make: newCard.make,
        p_model: newCard.model,
        p_year_estimate: newCard.yearEstimate || 'Unknown',
        p_color: newCard.color || 'Unknown',
        p_image_url: newCard.imageUrl,
        p_city: newCard.city || 'Local Area',
        p_country: newCard.country || 'Global',
        p_latitude: isPublicCard && newCard.latApprox !== 0 ? (newCard.latApprox || null) : null,
        p_longitude: isPublicCard && newCard.lngApprox !== 0 ? (newCard.lngApprox || null) : null,
        p_horsepower: newCard.horsepower || 0,
        p_top_speed_kmh: newCard.topSpeedKmH || 0,
        p_caption: postCaption,
        p_image_hash: newCard.imageHash || computeImageSha256(newCard.imageUrl) || `hash_${newCard.make}_${newCard.model}_${newCard.id}`,
        p_canonical_vehicle_id: canonicalId,
        p_geography_bucket: options?.geoBucket || (newCard as any).geoBucket || (newCard.localRarity as any)?.geographyBucket || null,
        p_scanner_status: newCard.identificationStatus || 'identified',
        p_ai_confidence: newCard.aiConfidence || 0.95,
        p_local_rarity_enabled: featureFlags.isLocalRarityEnabled() && get().localRarityEnabled !== false
      });

      if (!rpcError && rpcResult?.success) {
        authoritativeXp = rpcResult.xp_earned || authoritativeXp;
        authoritativeRarity = rpcResult.global_rarity || rpcResult.rarity || authoritativeRarity;
        serverCardId = rpcResult.card_id || serverCardId;

        if (rpcResult.local_rarity_tier && rpcResult.confidence_state && featureFlags.isLocalRarityEnabled()) {
          const isXpEnabled = featureFlags.isLocalRarityXpEnabled() && get().localRarityXpEnabled !== false;
          const xpModifier = isXpEnabled ? (rpcResult.local_xp_modifier || 1.0) : 1.0;
          const bonusXp = isXpEnabled ? (rpcResult.local_bonus_xp || 0) : 0;
          const coarseName = rpcResult.coarse_area_name || newCard.city || 'Your Area';
          const geoBucketId = options?.geoBucket || (newCard as any).geoBucket || (newCard.localRarity as any)?.geographyBucket || 'global';

          const isDev = Boolean((import.meta as any)?.env?.DEV) || 
            (typeof (globalThis as any).process !== 'undefined' && (globalThis as any).process?.env?.NODE_ENV !== 'production');
          let explanationDebug: RarityExplanationDebug | undefined;

          if (isDev) {
            explanationDebug = {
              canonicalVehicleId: canonicalId,
              coarseAreaName: coarseName,
              geographyBucketId: geoBucketId,
              globalRarityTier: rpcResult.global_rarity || authoritativeRarity,
              globalRarityScore: rpcResult.global_rarity_score || 50,
              globalPrevalencePrior: 0.05,
              localObservationMass: rpcResult.local_observation_mass || 0,
              bucketTotalMass: rpcResult.bucket_total_mass || 0,
              uniqueContributors: rpcResult.unique_contributors || 0,
              bucketTotalContributors: rpcResult.bucket_unique_contributors || 0,
              confidenceState: rpcResult.confidence_state,
              confidenceWeight: rpcResult.confidence_weight || 0,
              localSightingPrevalence: rpcResult.local_prevalence || 0,
              prevalenceRatio: rpcResult.prevalence_ratio || 1.0,
              rawLocalScore: rpcResult.raw_local_score || rpcResult.local_rarity_score || 50,
              blendedScore: rpcResult.local_rarity_score || 50,
              localRarityTier: rpcResult.local_rarity_tier,
              localXpModifier: xpModifier,
              localBonusXp: bonusXp,
              modelVersion: rpcResult.model_version || LOCAL_RARITY_CONFIG.MODEL_VERSION,
              priorWeightAlpha: LOCAL_RARITY_CONFIG.BAYESIAN_PRIOR_WEIGHT_ALPHA,
              decisionReason: rpcResult.confidence_state === 'LOCAL_UNKNOWN'
                ? 'Sparse local data: universal rarity baseline applied'
                : 'Empirical local prevalence calculated with Bayesian Dirichlet shrinkage',
              calculatedAt: new Date().toISOString()
            };
          }

          localRarityData = {
            localRarityTier: rpcResult.local_rarity_tier,
            localRarityScore: rpcResult.local_rarity_score || 50,
            globalRarityTier: rpcResult.global_rarity || authoritativeRarity,
            globalRarityScore: rpcResult.global_rarity_score || 50,
            confidenceState: rpcResult.confidence_state,
            coarseAreaName: coarseName,
            localXpModifier: xpModifier,
            localBonusXp: bonusXp,
            explanation: rpcResult.confidence_state === 'LOCAL_UNKNOWN'
              ? 'Not enough local sighting data in your broader area yet. Universal rarity applies.'
              : `Local prevalence in ${coarseName}: ${rpcResult.local_rarity_tier.toUpperCase()}`,
            explanationDebug
          };

          // Cache authoritative server response with model version key
          localRarityCache.set(canonicalId, geoBucketId, {
            localRarityTier: localRarityData.localRarityTier,
            localRarityScore: localRarityData.localRarityScore,
            globalRarityTier: localRarityData.globalRarityTier,
            globalRarityScore: localRarityData.globalRarityScore,
            confidenceState: localRarityData.confidenceState,
            confidenceWeight: rpcResult.confidence_weight || 0,
            localPrevalence: rpcResult.local_prevalence || 0,
            globalPrevalencePrior: 0.05,
            prevalenceRatio: rpcResult.prevalence_ratio || 1.0,
            localXpModifier: localRarityData.localXpModifier,
            explanation: localRarityData.explanation,
            coarseAreaName: localRarityData.coarseAreaName,
            modelVersion: LOCAL_RARITY_CONFIG.MODEL_VERSION,
            debug: explanationDebug
          }, undefined, LOCAL_RARITY_CONFIG.MODEL_VERSION);

          localRarityTracer.recordCalculation({
            durationMs: 45,
            geographyBucket: geoBucketId,
            coarseAreaName: localRarityData.coarseAreaName,
            confidenceState: localRarityData.confidenceState,
            globalTier: localRarityData.globalRarityTier,
            localTier: localRarityData.localRarityTier,
            xpModifier: localRarityData.localXpModifier,
            bonusXp: localRarityData.localBonusXp
          });
        }
      } else if (rpcResult && !rpcResult.success) {
        localRarityTracer.recordAbuseRejection(
          rpcResult.error || 'Scan validation failed',
          options?.geoBucket || (newCard as any).geoBucket
        );
      }
    } catch (dbErr) {
      console.warn('RPC record_car_scan execution fallback:', dbErr);
    }
  }

    const authoritativeCard: CarCard = {
      ...newCard,
      id: serverCardId,
      rarity: authoritativeRarity,
      xpEarned: authoritativeXp,
      isPublic: isPublicCard,
      privacyLevel: cardPrivacyLevel,
      localRarity: localRarityData,
      explanationDebug: localRarityData?.explanationDebug
    };

    // Trigger Hunt if requested and allowed
    if (options?.allowHunts && isPublicCard && authoritativeRarity !== 'common') {
      get().triggerMockHunt(authoritativeCard);
    }

    set((state) => {
      const updatedGarage = [authoritativeCard, ...state.garage];
      persistLightweightGarage(state.user.id, updatedGarage);

      // 2b (item 11; needed once B-5 is fixed): onScanCompleted already awarded this scan's XP when the server
      // recorded it; award it here only for a scan the server did not record
      const alreadyAwarded = (newCard as any).serverRecorded === true;
      const xpResult = processXpGain(state.user, alreadyAwarded ? 0 : authoritativeXp, `${authoritativeRarity.toUpperCase()} Discovery`);
      const updatedUser: UserProfile = {
        ...xpResult.updatedUser,
        totalSpots: (state.user.totalSpots || 0) + 1
      };

      // item 11: onScanCompleted already counted this scan for the daily quests at scan time (always, recorded or
      // not); counting it again here doubled every quest step
      const updatedQuests = state.dailyQuests;

      // Missions must be authoritatively verified and claimed via claimMissionReward
      const updatedMissions = state.dailyMissions;

      let updatedPosts = state.feedPosts;
      if (shouldPublishToFeed && postCaption) {
        const newPost: FeedPost = {
          id: `post-${Date.now()}`,
          user: {
            id: updatedUser.id,
            username: updatedUser.username || 'driver',
            avatarUrl: updatedUser.avatarUrl,
            level: updatedUser.level
          },
          card: authoritativeCard,
          caption: postCaption,
          likesCount: 0,
          commentsCount: 0,
          isLiked: false,
          createdAt: 'Just now',
          comments: []
        };
        updatedPosts = [newPost, ...state.feedPosts];
        try {
          localStorage.setItem('apex_user_posts', JSON.stringify(updatedPosts));
        } catch (e) {}
      }

      // Evaluate 106+ Badges dynamically against updated garage
      const currentUnlocked = new Set<string>();
      state.badges.filter(b => b.isUnlocked).forEach(b => currentUnlocked.add(b.slug));
      const evaluatedBadges = evaluateBadgeCatalog(updatedGarage, updatedUser, {
        scansInCurrentSession: updatedGarage.length
      }, currentUnlocked);

      // Persist unlocked badges
      const newUnlockedList = evaluatedBadges.filter(b => b.isUnlocked).map(b => b.slug);
      try {
        localStorage.setItem(`apex_unlocked_badges_${updatedUser.id}`, JSON.stringify(newUnlockedList));
      } catch {}

      // Authoritative unified statistics calculation
      const authoritativeStats = computeAuthoritativeStats(updatedGarage, evaluatedBadges, updatedUser);
      updatedUser.totalSpots = authoritativeStats.totalCarsSpotted;
      updatedUser.badgesUnlocked = authoritativeStats.badgesUnlockedCount;
      updatedUser.rarestFind = authoritativeStats.highestTier !== 'none' ? authoritativeStats.highestTier : 'common';

      try {
        localStorage.setItem('apex_user_session', JSON.stringify(updatedUser));
      } catch (e) {}
      registerOrUpdateUser(updatedUser);

      // Cloud persistence: save vehicle to Supabase garage table with verified Postgres columns
      if (isValidUuid(updatedUser.id) && get().authStatus === 'AUTHENTICATED') {
        const garagePayload = {
          id: authoritativeCard.id,
          user_id: updatedUser.id,
          make: authoritativeCard.make,
          model: authoritativeCard.model,
          year_estimate: String(authoritativeCard.yearEstimate || '2023'),
          year: String(authoritativeCard.yearEstimate || '2023'),
          color: authoritativeCard.color || 'Standard',
          rarity: (authoritativeCard.rarity || 'common').toLowerCase(),
          card_number: authoritativeCard.cardNumber || `#APX-${Math.floor(100000 + Math.random() * 900000)}`,
          image_url: authoritativeCard.imageUrl || '',
          city: authoritativeCard.city || 'Local Area',
          country: authoritativeCard.country || 'Global',
          // A2 / B-14: a Hidden spot is saved without a position
          latitude: cardPrivacyLevel === 'no_hunt_private' ? null : (authoritativeCard.latApprox || null),
          longitude: cardPrivacyLevel === 'no_hunt_private' ? null : (authoritativeCard.lngApprox || null),
          horsepower: authoritativeCard.horsepower || 0,
          top_speed_kmh: authoritativeCard.topSpeedKmH || 0,
          xp_earned: authoritativeCard.xpEarned || 250,
          is_minted: true,
          scanned_at: authoritativeCard.createdAt || new Date().toISOString(),
          body_style: authoritativeCard.bodyStyle || 'Coupe',
          confidence: authoritativeCard.aiConfidence || 0.95,
          specs: {
            imageHash: authoritativeCard.imageHash || null,
            // A2 (D20): the spot's own choice; the server uses it over the profile default
            locationSharing: cardPrivacyLevel === 'no_hunt_private' ? 'hidden' : 'approx',
            generation: authoritativeCard.generation,
            trim: authoritativeCard.trim,
            productionYears: authoritativeCard.productionYears,
            discontinuedStatus: authoritativeCard.discontinuedStatus,
            engine: authoritativeCard.engine,
            torqueNm: authoritativeCard.torqueNm,
            zeroToHundredSec: authoritativeCard.zeroToHundredSec,
            kerbWeightKg: authoritativeCard.kerbWeightKg,
            originCountry: authoritativeCard.originCountry,
            interestingFact: authoritativeCard.interestingFact,
            briefHistory: authoritativeCard.briefHistory,
            modsDetected: authoritativeCard.modsDetected,
            rarityScore: authoritativeCard.rarityScore,
            privacyLevel: authoritativeCard.privacyLevel,
            marketValueLowUsd: authoritativeCard.marketValueLowUsd,
            marketValueHighUsd: authoritativeCard.marketValueHighUsd
          }
        };

        supabase.from('garage').upsert([garagePayload], { onConflict: 'id' }).then(
          ({ error: upsertErr }) => {
            if (upsertErr) {
              console.warn('[Garage Cloud Persistence] Direct upsert warning:', upsertErr.message || upsertErr);
              (authoritativeCard as any).serverRecorded = false;
              (authoritativeCard as any).cloudSyncError = upsertErr.message;
              set((s) => ({
                garage: s.garage.map(c => c.id === authoritativeCard.id ? { ...c, serverRecorded: false, cloudSyncError: upsertErr.message } : c),
                selectedCardForDetail: s.selectedCardForDetail?.id === authoritativeCard.id
                  ? { ...s.selectedCardForDetail, serverRecorded: false, cloudSyncError: upsertErr.message }
                  : s.selectedCardForDetail
              }));
            } else {
              (authoritativeCard as any).serverRecorded = true;
              (authoritativeCard as any).cloudSyncError = undefined;
              set((s) => ({
                garage: s.garage.map(c => c.id === authoritativeCard.id ? { ...c, serverRecorded: true, cloudSyncError: undefined } : c),
                selectedCardForDetail: s.selectedCardForDetail?.id === authoritativeCard.id
                  ? { ...s.selectedCardForDetail, serverRecorded: true, cloudSyncError: undefined }
                  : s.selectedCardForDetail
              }));
              persistLightweightGarage(updatedUser.id, get().garage);
            }
          },
          (err: any) => {
            console.warn('[Garage Cloud Persistence] Exception:', err);
            const errMsg = err?.message || 'Network exception';
            (authoritativeCard as any).serverRecorded = false;
            (authoritativeCard as any).cloudSyncError = errMsg;
            set((s) => ({
              garage: s.garage.map(c => c.id === authoritativeCard.id ? { ...c, serverRecorded: false, cloudSyncError: errMsg } : c),
              selectedCardForDetail: s.selectedCardForDetail?.id === authoritativeCard.id
                ? { ...s.selectedCardForDetail, serverRecorded: false, cloudSyncError: errMsg }
                : s.selectedCardForDetail
            }));
          }
        );

        // Sync unlocked badges to user metadata
        supabase.auth.updateUser({
          data: { unlocked_badges: newUnlockedList }
        }).catch(() => {});
      }

      let updatedTimedQuest = state.activeTimedQuest;
      if (updatedTimedQuest) {
        const matchingQuest = updatedQuests.find(q => q.id === updatedTimedQuest!.questId);
        if (matchingQuest) {
          if (matchingQuest.isCompleted || Date.now() > updatedTimedQuest.expiresAt) {
            updatedTimedQuest = null;
            try { localStorage.removeItem('apex_active_timed_quest'); } catch {}
          } else {
            updatedTimedQuest = {
              ...updatedTimedQuest,
              currentCount: matchingQuest.currentCount
            };
            try { localStorage.setItem('apex_active_timed_quest', JSON.stringify(updatedTimedQuest)); } catch {}
          }
        }
      }

      return {
        garage: updatedGarage,
        user: updatedUser,
        badges: evaluatedBadges,
        levelUpLevel: xpResult.leveledUp ? updatedUser.level : state.levelUpLevel,
        dailyQuests: updatedQuests,
        activeTimedQuest: updatedTimedQuest,
        dailyMissions: updatedMissions,
        feedPosts: updatedPosts,
        leaderboards: computeLeaderboard(updatedUser)
      };
    });
  },

  deletePost: async (postId: string) => {
    sounds.playTargetAcquired();
    set((state) => {
      const updatedPosts = state.feedPosts.filter(p => p.id !== postId);
      try {
        localStorage.setItem('apex_user_posts', JSON.stringify(updatedPosts));
      } catch (e) {}
      return { feedPosts: updatedPosts };
    });

    try {
      await supabase.from('feed_posts').delete().eq('id', postId);
    } catch (e) {
      console.warn('Supabase delete post error:', e);
    }
  },

  scheduleCardDeletion: async (cardId: string) => {
    sounds.playTargetAcquired();
    const threeDaysFromNow = new Date(Date.now() + 3 * 24 * 60 * 60 * 1000).toISOString();
    const currentGarage = get().garage;
    const updatedGarage = currentGarage.map(card => 
      card.id === cardId ? { ...card, pendingDeletionUntil: threeDaysFromNow } : card
    );

    const selected = get().selectedCardForDetail;
    const updatedSelected = selected && selected.id === cardId 
      ? { ...selected, pendingDeletionUntil: threeDaysFromNow } 
      : selected;

    set({ garage: updatedGarage, selectedCardForDetail: updatedSelected });

    const userId = get().user.id;
    try {
      persistItem(`apex_garage_cards_${userId}`, JSON.stringify(updatedGarage));
      persistItem('apex_garage_cards', JSON.stringify(updatedGarage));
    } catch (e) {}

    try {
      await supabase.from('garage').update({
        pending_deletion_until: threeDaysFromNow
      } as any).eq('id', cardId);
    } catch (err) {
      console.warn('Notice syncing card deletion schedule to Supabase:', err);
    }
  },

  cancelCardDeletion: async (cardId: string) => {
    sounds.playTargetLock();
    const currentGarage = get().garage;
    const updatedGarage = currentGarage.map(card => {
      if (card.id === cardId) {
        const { pendingDeletionUntil: _pendingDeletionUntil, ...rest } = card;
        return rest;
      }
      return card;
    });

    const selected = get().selectedCardForDetail;
    let updatedSelected = selected;
    if (selected && selected.id === cardId) {
      const { pendingDeletionUntil: _pendingDeletionUntil, ...rest } = selected;
      updatedSelected = rest;
    }

    set({ garage: updatedGarage, selectedCardForDetail: updatedSelected });

    const userId = get().user.id;
    try {
      persistItem(`apex_garage_cards_${userId}`, JSON.stringify(updatedGarage));
      persistItem('apex_garage_cards', JSON.stringify(updatedGarage));
    } catch (e) {}

    try {
      await supabase.from('garage').update({
        pending_deletion_until: null
      } as any).eq('id', cardId);
    } catch (err) {
      console.warn('Notice syncing card restoration to Supabase:', err);
    }
  },

  purgeExpiredDeletedCards: async () => {
    const currentGarage = get().garage;
    const now = Date.now();
    const expiredCards = currentGarage.filter(c => 
      c.pendingDeletionUntil && new Date(c.pendingDeletionUntil).getTime() <= now
    );

    if (expiredCards.length === 0) return;

    const remainingGarage = currentGarage.filter(c => 
      !c.pendingDeletionUntil || new Date(c.pendingDeletionUntil).getTime() > now
    );

    set({ garage: remainingGarage });
    const userId = get().user.id;
    try {
      persistItem(`apex_garage_cards_${userId}`, JSON.stringify(remainingGarage));
      persistItem('apex_garage_cards', JSON.stringify(remainingGarage));
    } catch (e) {}

    for (const card of expiredCards) {
      try {
        await supabase.from('garage').delete().eq('id', card.id);
      } catch (e) {}
    }
  },


  addXp: (amount, reason) => {
    sounds.playXpPop();
    const xpResult = processXpGain(get().user, amount, reason);
    const updatedUser = xpResult.updatedUser;

    try {
      persistItem('apex_user_session', JSON.stringify(updatedUser));
    } catch (e) {}

    set({
      user: updatedUser,
      levelUpLevel: xpResult.leveledUp ? updatedUser.level : get().levelUpLevel
    });

    // Defer network sync and leaderboards recomputation so animation frame is never blocked
    setTimeout(() => {
      registerOrUpdateUser(updatedUser);
      set({ leaderboards: computeLeaderboard(updatedUser) });
    }, 250);
  },

  toggleLikePost: (postId) => {
    set((state) => {
      const updatedPosts = state.feedPosts.map((post) => {
        if (post.id === postId) {
          const isLiked = !post.isLiked;
          return {
            ...post,
            isLiked,
            likesCount: isLiked ? post.likesCount + 1 : post.likesCount - 1
          };
        }
        return post;
      });
      try {
        localStorage.setItem('apex_user_posts', JSON.stringify(updatedPosts));
      } catch (e) {}
      return { feedPosts: updatedPosts };
    });
  },

  addCommentToPost: (postId, text) => {
    sounds.playXpPop();
    set((state) => {
      const newComment: PostComment = {
        id: `c-${Date.now()}`,
        user: {
          id: state.user.id,
          username: state.user.username || 'driver',
          avatarUrl: state.user.avatarUrl,
          level: state.user.level
        },
        text: text.trim(),
        createdAt: 'Just now',
        likesCount: 0,
        isLiked: false
      };

      const updatedPosts = state.feedPosts.map((post) => {
        if (post.id === postId) {
          const existingComments = post.comments || [];
          return {
            ...post,
            commentsCount: post.commentsCount + 1,
            comments: [newComment, ...existingComments]
          };
        }
        return post;
      });

      try {
        localStorage.setItem('apex_user_posts', JSON.stringify(updatedPosts));
      } catch (e) {}

      return { feedPosts: updatedPosts };
    });
  },

  toggleLikeComment: (postId, commentId) => {
    set((state) => {
      const updatedPosts = state.feedPosts.map((post) => {
        if (post.id === postId && post.comments) {
          return {
            ...post,
            comments: post.comments.map((comment) => {
              if (comment.id === commentId) {
                const isLiked = !comment.isLiked;
                return {
                  ...comment,
                  isLiked,
                  likesCount: isLiked ? comment.likesCount + 1 : comment.likesCount - 1
                };
              }
              return comment;
            })
          };
        }
        return post;
      });
      try {
        localStorage.setItem('apex_user_posts', JSON.stringify(updatedPosts));
      } catch (e) {}
      return { feedPosts: updatedPosts };
    });
  },

  toggleEnthusiastModal: (open) => set((state) => ({
    enthusiastModalOpen: open !== undefined ? open : !state.enthusiastModalOpen
  })),

  toggleCoinShop: (open) => set((state) => ({
    coinShopOpen: open !== undefined ? open : !state.coinShopOpen
  })),

  openSkinShop: (cardId) => set({ skinShopCardId: cardId }),
  closeSkinShop: () => set({ skinShopCardId: null }),

  setSelectedCardForDetail: (card) => set({ selectedCardForDetail: card }),

  dismissHuntAlert: () => set({ activeHuntAlert: null }),

  openHuntModal: (hunt) => set({ activeHuntModal: hunt }),

  closeHuntModal: () => set({ activeHuntModal: null }),

  abandonHunt: (huntId) => {
    set((state) => {
      const remaining = huntId ? state.activeHunts.filter(h => h.id !== huntId) : [];
      return {
        activeHunts: remaining,
        activeHuntAlert: state.activeHuntAlert?.id === huntId ? null : state.activeHuntAlert,
        activeHuntModal: state.activeHuntModal?.id === huntId ? null : state.activeHuntModal
      };
    });
  },

  triggerMockHunt: (card) => {
    const user = get().user;
    const isRealCardLoc = card.latApprox && card.lngApprox && card.latApprox !== 0 && card.lngApprox !== 0;
    const isRealUserLoc = user.latitude && user.longitude && user.latitude !== 0 && user.longitude !== 0;
    const lat = isRealCardLoc ? card.latApprox : (isRealUserLoc ? user.latitude : 0);
    const lng = isRealCardLoc ? card.lngApprox : (isRealUserLoc ? user.longitude : 0);
    const city = (isRealCardLoc && card.city && card.city !== 'Location Unavailable')
      ? card.city
      : (isRealUserLoc && user.city ? user.city : (card.city || 'Location Unavailable'));

    const mockHunt: Hunt = {
      id: `hunt-${Date.now()}`,
      cardId: card.id,
      creatorId: user.id,
      creatorUsername: user.username || user.displayName || 'You',
      carName: `${card.make} ${card.model}`,
      make: card.make,
      model: card.model,
      rarity: card.rarity,
      latApprox: lat,
      lngApprox: lng,
      radiusKm: 1.0,
      startedAt: new Date().toISOString(),
      expiresAt: new Date(Date.now() + 15 * 60 * 1000).toISOString(),
      participantsCount: 8,
      city: city,
      imageUrl: card.imageUrl,
      status: 'active'
    };
    set((state) => ({
      activeHunts: [mockHunt, ...state.activeHunts.filter(h => h.cardId !== card.id)],
      activeHuntAlert: mockHunt,
      activeHuntModal: null
    }));
  },

  onScanCompleted: async (card: CarCard) => {
    // 1. Authoritative Server Path: record_car_scan transaction on database
    try {
      const currentUser = get().user;
      const hasRealUserCoords = Boolean(currentUser.latitude && currentUser.longitude && currentUser.latitude !== 0 && currentUser.longitude !== 0);
      const isMockOrScannerFallback = (
        (!card.latApprox || card.latApprox === 0) ||
        (Math.abs(card.latApprox - 35.6762) < 0.05 && Math.abs(card.lngApprox - 139.6503) < 0.05 && (card.city === 'Tokyo' || !currentUser.city || currentUser.city !== 'Tokyo')) ||
        (Math.abs(card.latApprox - 22.2855) < 0.05 && Math.abs(card.lngApprox - 114.1577) < 0.05 && (card.city === 'Hong Kong' || !currentUser.city || currentUser.city !== 'Hong Kong'))
      );

      if (hasRealUserCoords && (isMockOrScannerFallback || !card.latApprox || !card.lngApprox)) {
        card.latApprox = currentUser.latitude;
        card.lngApprox = currentUser.longitude;
        card.city = currentUser.city || 'Local Area';
        card.country = currentUser.country || 'Global';
      } else if (!hasRealUserCoords && isMockOrScannerFallback) {
        card.latApprox = 0;
        card.lngApprox = 0;
        card.city = 'Location Unavailable';
        card.country = '';
      }

      const canonicalId = (card as any).canonicalVehicleId || 
        `${card.make}-${card.model}`.toLowerCase().replace(/[^a-z0-9]+/g, '-');
      const imageHash = card.imageHash || computeImageSha256(card.imageUrl) || `hash_${card.make}_${card.model}_${card.id}`;

      const { data: rpcResult, error: rpcError } = await supabase.rpc('record_car_scan', {
        p_make: card.make,
        p_model: card.model,
        p_year_estimate: card.yearEstimate || 'Unknown',
        p_color: card.color || 'Unknown',
        p_image_url: card.imageUrl,
        p_city: card.city || 'Local Area',
        p_country: card.country || 'Global',
        // A2 / B-14: no position at scan time. The card is minted before you pick Approx. or Hidden; the position
        // goes up only with the save (addCardToGarage), which knows your choice.
        p_latitude: null,
        p_longitude: null,
        p_horsepower: card.horsepower || 0,
        p_top_speed_kmh: card.topSpeedKmH || 0,
        p_caption: null, // Hard invariant: scan event never auto-publishes to community feed
        p_image_hash: imageHash,
        p_canonical_vehicle_id: canonicalId,
        p_geography_bucket: (card as any).geoBucket || (card.localRarity as any)?.geographyBucket || null,
        p_scanner_status: card.identificationStatus || 'identified',
        p_ai_confidence: card.aiConfidence || 0.95,
        p_local_rarity_enabled: featureFlags.isLocalRarityEnabled() && get().localRarityEnabled !== false
      });

      if (!rpcError && rpcResult?.success) {
        (card as any).serverRecorded = true;
        (card as any).cloudSyncError = undefined;
        if (rpcResult.card_id) {
          (card as any).serverCardId = rpcResult.card_id;
          card.id = rpcResult.card_id;
        }

        const currentUser = get().user;
        if (currentUser && currentUser.id) {
          // Same fix as claimMissionReward: new_total_xp/new_level use the
          // server's cumulative-total curve, incompatible with the client's
          // per-level mastery curve. Use the RPC's per-action xp_earned
          // (same field addCarToGarage already reads) through processXpGain.
          const xpResult = processXpGain(currentUser, rpcResult.xp_earned || 0, 'Car Scan Discovery');
          const updatedUser: UserProfile = {
            ...xpResult.updatedUser,
            totalSpots: (currentUser.totalSpots || 0) + 1
          };
          set({
            user: updatedUser,
            leaderboards: computeLeaderboard(updatedUser)
          });
          registerOrUpdateUser(updatedUser);
        }
      } else {
        const failureReason = rpcError?.message || rpcResult?.error || 'Database transaction rejected scan';
        console.warn('[onScanCompleted] RPC record_car_scan failure:', failureReason);
        (card as any).serverRecorded = false;
        (card as any).cloudSyncError = failureReason;
      }
    } catch (scanErr: any) {
      console.warn('[onScanCompleted] RPC record_car_scan exception:', scanErr?.message || scanErr);
      (card as any).serverRecorded = false;
      (card as any).cloudSyncError = scanErr?.message || 'Network exception during scan recording';
    }

    // 2. Authoritative UI Quest State Update via 3-Tier Quest Engine
    set((state) => {
      const questScanContext = {
        card,
        scanTimestamp: Date.now(),
        city: card.city,
        country: card.country,
        isSessionConsecutive: true
      };
      const questEval = processQuestScan(state.dailyQuests as any, questScanContext);
      const updatedQuests = questEval.updatedQuests;

      try {
        const today = new Date().toISOString().slice(0, 10);
        const userKey = state.user.id ? `apex_daily_quests_${state.user.id}` : 'apex_daily_quests';
        const dateKey = state.user.id ? `apex_daily_quests_date_${state.user.id}` : 'apex_daily_quests_date';
        localStorage.setItem(dateKey, today);
        localStorage.setItem(userKey, JSON.stringify(updatedQuests));
      } catch (e) {}

      return { dailyQuests: updatedQuests };
    });
  },

  rehydrateCardImages: (cards: CarCard[]) => {
    // Fill in photos card by card. Replacing the whole garage with the phone's saved list (the old behaviour) threw
    // away the server's photos that initializeSession had loaded meanwhile, so all cards but one lost their photo
    // (fix/card-photos, 2026-11-28). Only cards already in the garage are touched; a card that already has a durable
    // photo (inline or web link) keeps it.
    const found = new Map<string, string>();
    for (const c of cards) {
      if (c?.id && c.imageUrl && !c.imageUrl.startsWith('indexeddb://')) found.set(c.id, c.imageUrl);
    }
    if (found.size === 0) return;
    let changed = false;
    const garage = get().garage.map(card => {
      const url = found.get(card.id);
      if (!url || isDurableImageUrl(card.imageUrl) || card.imageUrl === url) return card;
      changed = true;
      return { ...card, imageUrl: url };
    });
    if (changed) set({ garage });
  },

  claimMissionReward: async (missionId: string) => {
    const currentUser = get().user;
    if (!currentUser || !currentUser.id) {
      return { success: false, error: 'Authentication required to claim rewards.' };
    }

    try {
      // 1. Authoritative Server RPC verification
      const { data: rpcData, error: rpcError } = await supabase.rpc('claim_mission_reward', {
        p_mission_id: missionId
      });

      if (!rpcError && rpcData?.success) {
        sounds.playXpPop();
        const xpGain = rpcData.xp_awarded || 0;
        const coinsGain = rpcData.coins_awarded || 0;
        const updatedMissions = get().dailyMissions.map(m =>
          m.id === missionId ? { ...m, completed: true } : m
        );
        // The server's new_xp/new_level use a different (cumulative-total) formula
        // than the client's per-level mastery curve, so trusting them verbatim can
        // leave level visually "stuck" even though XP increased. Apply the awarded
        // XP amount through the single canonical client formula instead.
        const xpResult = processXpGain(currentUser, xpGain, 'Daily Mission Reward');
        const updatedUser: UserProfile = {
          ...xpResult.updatedUser,
          coins: rpcData.new_coins ?? ((currentUser.coins || 0) + coinsGain)
        };

        set({
          dailyMissions: updatedMissions,
          user: updatedUser,
          levelUpLevel: (updatedUser.level > currentUser.level) ? updatedUser.level : get().levelUpLevel,
          leaderboards: computeLeaderboard(updatedUser)
        });

        try {
          const today = new Date().toISOString().slice(0, 10);
          localStorage.setItem('apex_daily_missions_date', today);
          localStorage.setItem('apex_daily_missions', JSON.stringify(updatedMissions));
          localStorage.setItem('apex_user_session', JSON.stringify(updatedUser));
        } catch (e) {}

        registerOrUpdateUser(updatedUser);
        return { success: true, xpAwarded: xpGain, coinsAwarded: coinsGain };
      }

      if (rpcError) {
        const notFound = rpcError.message?.includes('Could not find the function') || rpcError.code === 'PGRST202';
        if (!notFound) {
          return { success: false, error: rpcError.message };
        }
        console.warn('[claimMissionReward] RPC not in schema cache, trying /api/missions/claim fallback');
      }
    } catch (err: any) {
      console.warn('[claimMissionReward] RPC exception, trying API fallback:', err);
    }

    // 2. Serverless API Fallback
    try {
      const isLocalOrNative = typeof window !== 'undefined' && 
        (window.location.hostname === 'localhost' || 
         window.location.protocol === 'capacitor:' || 
         window.location.protocol === 'ionic:');
      const apiBase = isLocalOrNative 
        ? 'https://apex-spotter.vercel.app' 
        : ((typeof window !== 'undefined' && window.location?.origin) ? window.location.origin : 'https://apex-spotter.vercel.app');
      const endpoint = `${apiBase}/api/missions/claim`;
      const session = (await supabase.auth.getSession()).data.session;
      const res = await fetch(endpoint, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(session?.access_token ? { Authorization: `Bearer ${session.access_token}` } : {})
        },
        body: JSON.stringify({ missionId })
      });
      const json = await res.json();
      if (res.ok && json.success) {
        sounds.playXpPop();
        const updatedMissions = get().dailyMissions.map(m =>
          m.id === missionId ? { ...m, completed: true } : m
        );
        // Same reasoning as the RPC path above: derive level/xp from the client's
        // canonical formula using the awarded amount, not the server's newXp/newLevel
        // (which use an incompatible cumulative-total curve).
        const xpResult = processXpGain(currentUser, json.xpAwarded || 0, 'Daily Mission Reward');
        const updatedUser: UserProfile = {
          ...xpResult.updatedUser,
          coins: json.newCoins ?? ((currentUser.coins || 0) + (json.coinsAwarded || 0))
        };
        set({
          dailyMissions: updatedMissions,
          user: updatedUser,
          levelUpLevel: (updatedUser.level > currentUser.level) ? updatedUser.level : get().levelUpLevel,
          leaderboards: computeLeaderboard(updatedUser)
        });

        try {
          const today = new Date().toISOString().slice(0, 10);
          localStorage.setItem('apex_daily_missions_date', today);
          localStorage.setItem('apex_daily_missions', JSON.stringify(updatedMissions));
          localStorage.setItem('apex_user_session', JSON.stringify(updatedUser));
        } catch (e) {}

        registerOrUpdateUser(updatedUser);
        return { success: true, xpAwarded: json.xpAwarded, coinsAwarded: json.coinsAwarded };
      }
      return { success: false, error: json.error || 'Server rejected reward claim.' };
    } catch (fallbackErr: any) {
      return { success: false, error: fallbackErr?.message || 'Network error claiming reward.' };
    }
  },

  completeMission: (missionId: string) => {
    get().claimMissionReward(missionId);
  },

  toggleAllowHunts: () => set((state) => ({
    user: {
      ...state.user,
      allowHunts: !state.user.allowHunts,
      defaultPrivacyLevel: !state.user.allowHunts ? 'public_blurred' : 'no_hunt_private'
    }
  })),

  setDefaultPrivacyLevel: (level) => set((state) => ({
    user: {
      ...state.user,
      defaultPrivacyLevel: level,
      allowHunts: level !== 'no_hunt_private'
    }
  }))
}));
