/**
 * Data and copy for the new Settings screen (png/Settings.png). Real values only: the mockup's titles with levels and
 * its privacy delays are sample data (DECISIONS D2).
 */

import { sharingCopy, type LocationSharing } from '../privacy/locationSharing';

/** Same list as src/components/profile/ProfileCustomizationModal.tsx (the old screen keeps its own copy until cutover). */
export const DRIVER_TITLES = [
  'Apex Spotter',
  'Hypercar Hunter',
  'Track Day Purist',
  'Midnight Scout',
  'Stuttgart Disciple',
  'JDM Connoisseur',
  'M Power Pilot',
  'Exotic Collector',
] as const;

export type LocationMode = 'exact' | 'radius' | 'hidden';

/**
 * The privacy radios keep the mockup's layout. Since A2 they are the location-sharing setting saved on your account
 * and applied by the server (src/features/privacy/locationSharing.ts; DECISIONS D19, D22): Approx. or Hidden. The
 * mockup's "Exact · after 15 minutes" is not offered (D19).
 */
export const settingsCopy = {
  title: 'Settings',
  back: 'Back',
  profile: 'Profile',
  viewProfile: 'View your profile',
  username: 'Username',
  usernameSaved: 'Username saved',
  usernameInvalid: 'Use 3–24 letters, numbers, dots or underscores.',
  driverTitle: 'Driver title',
  preferences: 'Preferences',
  speedUnits: 'Speed units',
  sound: 'Sound effects',
  soundDesc: 'Shutter, target lock, reveals',
  haptics: 'Haptics',
  hapticsDesc: 'Vibration on scans and rewards',
  privacy: 'Privacy',
  privacyDesc: sharingCopy.title,
  privacyNote: sharingCopy.note,
  locationOptions: [
    { value: 'approx' as LocationSharing, label: sharingCopy.approx, description: sharingCopy.approxDesc },
    { value: 'hidden' as LocationSharing, label: sharingCopy.hidden, description: sharingCopy.hiddenDesc },
  ],
  allowComments: 'Allow comments',
  allowCommentsDesc: 'On your posts',
  blockedUsers: 'Blocked users',
  blockedEmpty: 'You have not blocked anyone.',
  blockedLocalNote: "Blocked people can't see your posts, comments or cards, or message you. They are not told.",
  blockedUnknown: 'A spotter',
  unblock: 'Unblock',
  account: 'Account',
  signOut: 'Sign out',
  deleteAccount: 'Delete account',
  deleteTitle: 'Delete your account?',
  deleteBody: 'This deletes your account, cards, posts, photos, comments and the messages you sent, then signs you out. It cannot be undone.',
  cancel: 'Cancel',
  confirmDelete: 'Delete account',
  saved: 'Saved',
  // Old screen's functions the mockup doesn't show, kept as extra rows in the mockup's style (D2)
  appearance: 'Appearance',
  appearanceRow: 'Profile appearance',
  appearanceDesc: 'Photo, display name, bio, accent colour, showcase',
  localRarity: 'Local rarity',
  localRarityRow: 'Local sighting rarity',
  localRarityDesc: 'Rarity from verified sightings in your area (about 12–25 km²)',
  localRarityNoLocation: 'Needs location access',
  localXp: 'Local XP bonus',
  localXpDesc: 'Up to +50% XP for locally rare spots',
  coinsMembership: 'Coins & membership',
  coins: 'Coins',
  coinsDesc: 'Earned from daily missions',
  membership: 'Membership',
  membershipActive: 'Apex Pro',
  membershipFree: 'Free',
  membershipActiveDesc: 'Active',
  // review fix 4 (D26): nothing is on sale yet; no "upgrade" wording until Part C sells Apex Pro
  membershipFreeDesc: "Apex Pro isn't available yet",
  subscription: 'Subscription',
  proSection: 'Apex Pro',
  manageSubscription: 'Manage subscription',
  restorePurchases: 'Restore purchases',
  restoringPurchases: 'Restoring…',
  restoreSignIn: 'Sign in to restore an existing subscription.',
  restoreSuccess: 'Apex Pro subscription restored.',
  restorePending: 'Purchase found. It can take a minute to confirm.',
  restoreNone: 'No active Apex Pro plan was found for this Google account.',
  restoreOffline: 'You’re offline. Try again when connected.',
  stats: 'Stats',
  statLabels: { spotted: 'Spotted', unique: 'Unique', badges: 'Badges', rare: 'Rare', epic: 'Epic', legendary: 'Legendary', highestTier: 'Highest tier', topSpeed: 'Top speed', totalHp: 'Total HP' },
  about: 'About',
  privacyPolicy: 'Privacy Policy',
  terms: 'Terms of Use',
  poweredBy: 'Car recognition powered by CarNET',
  clearCache: 'Clear cache',
  clearCacheDesc: 'Removes temporary crops and cached map places',
  cacheCleared: 'Cache cleared',
  email: 'Email',
  emailGuest: 'Guest (this device only)',
  session: 'Session',
  sessionLoading: 'Checking…',
  sessionCloud: 'Signed in, synced',
  sessionLocal: 'This device only',
  footer: 'Apex · Beta',
} as const;

export const USERNAME_RE = /^[a-z0-9_.]{3,24}$/i;

/** Public legal pages on the main site, apexcars.app (same URLs as ProfileSettingsModal and onboarding). */
export const LEGAL_LINKS = {
  /** Help centre (D54). The owner confirms the exact path before release; keep it in this one place. */
  help: 'https://apexcars.app/help',
  privacy: 'https://apexcars.app/privacy.html',
  terms: 'https://apexcars.app/terms.html',
  /** Attribution CarNET requires: a tappable link, not plain text. */
  carnet: 'https://carnet.ai',
} as const;
