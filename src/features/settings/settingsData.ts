/**
 * Data and copy for the new Settings screen (png/Settings.png). Real values only: the mockup's titles with levels and
 * its privacy delays are sample data (DECISIONS D2).
 */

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
 * The privacy radios keep the mockup's layout, but describe what the setting really does today: it changes how your
 * own live position shows on the map. The mockup's "shown after a 15-minute / 5-minute delay" waits for a backend.
 */
export const settingsCopy = {
  title: 'Settings',
  back: 'Back',
  profile: 'Profile',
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
  privacyDesc: 'How your live position shows on the map',
  locationOptions: [
    { value: 'exact' as LocationMode, label: 'Exact location', description: 'Exact pin on the map' },
    { value: 'radius' as LocationMode, label: 'Approximate area', description: 'About a 1 km zone' },
    { value: 'hidden' as LocationMode, label: 'Hidden', description: 'Your position is not shown' },
  ],
  allowComments: 'Allow comments',
  allowCommentsDesc: 'On your posts',
  blockedUsers: 'Blocked users',
  blockedEmpty: 'You have not blocked anyone.',
  blockedLocalNote: 'Blocking applies on this device.',
  unblock: 'Unblock',
  account: 'Account',
  signOut: 'Sign out',
  deleteAccount: 'Delete account',
  deleteTitle: 'Delete your account?',
  deleteBody: 'This signs you out and deletes your account. It cannot be undone.',
  cancel: 'Cancel',
  confirmDelete: 'Delete account',
  saved: 'Saved',
  footer: 'Apex · Beta',
} as const;

export const USERNAME_RE = /^[a-z0-9_.]{3,24}$/i;
