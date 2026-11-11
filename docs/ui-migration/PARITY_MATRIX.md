# Feature parity matrix (old UI → new UI)

Base: `91ba2d0`. Old locations are relative to `src/components/`. The "New location" column is filled in as each phase lands. The new UI must not drop any row.

**Status values:**
- `old`: exists in the old UI only.
- `missing`: a module the brief expects but the code does not have today.
- `orphan`: built but never rendered.
- `new`: built in the new UI.
- `verified`: new UI checked with evidence.

**Navigation today:** a Zustand `activeTab` value (`home | map | garage | social | profile`) plus `*Open` flags in `src/App.tsx`. There is no router and there are no deep links.

| # | Feature | Old location | How opened | Data source | Module | New location | Status |
|---|---|---|---|---|---|---|---|
| 1 | Boot splash | inline `src/App.tsx` | `isAuthReady=false` | `supabase.auth.getSession` | 1 |  | old |
| 2 | Onboarding / auth (auth → email OTP → profile → camera/location/notification permissions → celebration) | `onboarding/OnboardingModal.tsx` | `onboardingCompleted=false` | Supabase auth, Google sign-in (`services/googleAuthService.ts`), `profiles` upsert, Capacitor permissions | 1 |  | old |
| 3 | Guest sign-in ("explore as Guest Spotter") | same, `handleGuestSignIn` | auth step button | local only | 1 |  | old |
| 4 | Home: level panel, hero carousel, daily spotlight, quests/missions | `home/HomeScreen.tsx`, `HomeHeader`, `HeroCardCarousel`, `HeroCardAura`, `AmbientGlow` | tab `home` | store `dailyQuests` (`utils/questEngine.ts`), `dailyMissions`, `garage`, user level/XP; RPC `claim_mission_reward`, fallback `/api/missions/claim` | 8 |  | old |
| 5 | Mastery tier ladder | `home/MasteryTierModal.tsx` | tap level panel | `utils/mastery.ts` (protected, read-only) | 12 |  | old |
| 6 | Timed quest confirm, then launch scanner | `home/TimedQuestConfirmModal.tsx` | tap quest | `startTimedQuest` | 8 |  | old |
| 7 | Daily streak (7-day track, claim, freezes) | `common/DailyStreakModal.tsx` | `streakModalOpen`; auto-opens once a day; flame chip | `claimDailyStreak`, `utils/streak.ts` (local) | 8 |  | old |
| 8 | Notification center (all/hunts/community) | `common/NotificationCenterModal.tsx` | bell, `notificationModalOpen` | store `notifications` (seeded with 2 static items) plus hunts | 8 |  | old |
| 9 | Level-up celebration | `common/LevelUpModal.tsx`, `ConfettiCelebration.tsx` | `levelUpLevel` | store | 12 |  | old |
| 10 | Header (streak, bell, avatar → settings) | `common/HeaderBar.tsx`, `home/HomeHeader.tsx` | always (hidden on Home/Map) | store | 8 |  | old |
| 11 | Tab bar (Home · Map · Scan · Feed · Garage) | `common/TabBar.tsx` | always | `setActiveTab`, `setScannerOpen` | — |  | old |
| 12 | Scanner viewfinder: HUD, zoom, torch, flip, shutter, timed-quest badge | `scanner/ScannerModal.tsx` (**protected**), `HunterOverlay`, `FocusExposureReticle`, `ScanningReticle` | `scannerOpen` | `useNativeCamera`, `useScannerStateMachine` (17 phases), `hunterSceneEngine` (all protected) | 2 |  | old |
| 13 | Free-scan limit and paywall | `scanner/ScanLimitPaywall.tsx` | `canStartFreeScan()` false | `utils/scanLimit.ts` (protected) | 12 |  | old |
| 14 | Scan error overlay (retry / retake) | inline in `ScannerModal.tsx` | phase `ERROR` | — | 2 |  | old |
| 15 | Progressive analysis overlay (frozen photo, stage list, part callouts) | `scanner/ProgressiveAnalysisOverlay.tsx` | phases `CAPTURED`…`VERIFYING` | `aiVisionService` → `/api/analyze`, `/api/scans/status` | 3 |  | old |
| 16 | Discovery reveal (identified/probable/uncertain chip, card, local rarity, Add to garage / Share / Continue) | `scanner/DiscoveryReveal.tsx` | phases `REVEALING`, `DISCOVERED`, `ALREADY_COLLECTED` | `addCardToGarage` → RPC `record_car_scan` | 4, 6 |  | old |
| 17 | Post composer from reveal (caption, location privacy, comments, start hunt) | `scanner/PostComposer.tsx` | Share in reveal | `addCardToGarage({publishToFeed, privacyMode, allowHunts})`, `triggerMockHunt` | 7, 9, 11 |  | old |
| 18 | Cinematic 11-phase unboxing | `scanner/UnboxingReveal.tsx` | **never rendered** | — | 4 |  | orphan |
| 19 | Manual vehicle picker | `scanner/VehicleSelectorModal.tsx` | **never rendered** | — | 2 |  | orphan |
| 20 | Collectible card, front and back | `card/RelicCard.tsx`, `TornFrame`, `CardSparkles`, `SegmentedStatBar`, `CarSilhouetteFallback` (`StatTickBar` orphan) | embedded | `CarCard`, `utils/cardSkins.ts`, `utils/tornCardShape.ts` | 5, 6 |  | old |
| 21 | Card detail: tilt/flip, tabs Overview/Mods/History/Specs, correction, delete, skin | `garage/Card3DDetail.tsx` | `selectedCardForDetail` (also a local copy in SocialScreen) | store, `garage` table | 5 |  | old |
| 22 | Suggest correction | `garage/CorrectionModal.tsx` | edit icon in detail | `updateCardUserMetadata` | 5 |  | old |
| 23 | Delete with 3-day grace, restore | `garage/DeleteCardConfirmModal.tsx` | trash icon | `scheduleCardDeletion`, `cancelCardDeletion` | 5 |  | old |
| 24 | Garage: grid/list, rarity filters, search, locked next slot, load more | `garage/GarageScreen.tsx` | tab `garage` | store `garage` (localStorage, IndexedDB images, `garage` table) | 5 |  | old |
| 25 | Card skin shop | `premium/SkinShopModal.tsx` | `openSkinShop(id)` | `purchaseCardSkin`, `equipCardSkin` (local coins) | 12 |  | old |
| 26 | Coin shop | `premium/CoinShopModal.tsx` | `toggleCoinShop` | `purchaseCoinPack` (local, no billing) | 12 |  | old |
| 27 | Enthusiast subscription | `premium/EnthusiastModal.tsx` | `toggleEnthusiastModal` | `subscribeEnthusiast` (local) | 12 |  | old |
| 28 | Map: Leaflet, rarity pins, circles, Exact/~1 km/Hidden switch, recenter, pin sheet, "found nearby" sheet, hunt card | `map/MapScreen.tsx` | tab `map` | `feedPosts`/`garage` coordinates, `activeHunts`, `locationDisplayMode`, `utils/geolocation.ts` | 11, 7 |  | old |
| 29 | City search | `map/CitySearchModal.tsx` | search bar / globe | static `FAMOUS_CITIES` | 11 |  | old |
| 30 | Fly-over HUD after a city pick | `map/Gta5SatelliteHud.tsx` | `gtaAnimationPhase` | — | 11 |  | old |
| 31 | Hunt screen (zone, rival hunters, hints, end/quit) | `hunts/HuntScreen.tsx` | `openHuntModal` | local `Hunt` from `triggerMockHunt`; participants are mock (`participantsCount: 8`) | 11 |  | old |
| 32 | Active hunt toast | `hunts/ActiveHuntNotification.tsx` | `activeHuntAlert` | store | 11 |  | old |
| 33 | Post-scan hunt prompt | `hunts/PostScanHuntModal.tsx` | **never rendered** | — | 11 |  | orphan |
| 34 | Feed (like, double-tap, comment, share, 3D card, report/delete, empty state) | `social/SocialScreen.tsx`, `FeedScrollList.tsx` | tab `social`, sub-tab `activity` | `posts` + `profiles` + `garage`, merged with local `apex_user_posts`; `toggleLikePost`, `deletePost` | 9 |  | old |
| 35 | Create sheet (AI scan / camera / gallery) | `social/SpatialCreationSheet.tsx` | "+" (Create Post) | Capacitor camera | 9 |  | old |
| 36 | Media post composer (photo/video) | `social/MediaPostComposerModal.tsx` | create sheet | storage bucket `social-media`, `posts` insert | 9 |  | old |
| 37 | Comments sheet (nested, realtime) | `social/CommentsModal.tsx` | comment icon | `post_comments`, realtime `post_comments_<id>` | 9 |  | old |
| 38 | Report / block | `moderation/ModerationModal.tsx` | feed, comments, profile | reports go to localStorage only; `blockUser` | 9 |  | old |
| 39 | Leaderboard ("Ranks": global/city/country/friends) | inline in `SocialScreen.tsx` | sub-tab `leaderboard` | `computeLeaderboard` over on-device users (no server leaderboard) | 12 |  | old |
| 40 | Friends (list, requests, add friend) | inline in `SocialScreen.tsx` | sub-tab `friends` | `userService` (localStorage), `findUserByUsername` → `profiles` | 10 |  | old |
| 41 | My profile (header, level, stats, badges, uploads) | inline in `SocialScreen.tsx` | sub-tab `profile` | store, `utils/userStats.ts` | 10, 12 |  | old |
| 42 | Profile customization (name, bio, title, avatar, favourites, showcase, badge, 6 theme colours) | `profile/ProfileCustomizationModal.tsx` | "Customize Profile" | `updateUserProfile` | 13 |  | old |
| 43 | Badges showcase (100+ badges) | `profile/BadgesModal.tsx` | profile badges | `utils/badgeCatalog.ts` | 12 |  | old |
| 44 | Public profile (follow, friend request, garage, DM) | `profile/PublicProfileModal.tsx` | tap user | `profiles`, `garage`, `follows`, `friend_requests`, realtime | 10 |  | old |
| 45 | Direct messages | `social/DirectMessageModal.tsx` | public profile | RPC `get_or_create_direct_conversation`, `messages`, realtime | 10 |  | old |
| 46 | Settings (coins/Enthusiast, stats, haptics, units, SFX, map privacy, local-rarity toggles, account, legal, clear cache, logout, delete account) | `profile/ProfileSettingsModal.tsx` | `settingsModalOpen` | store; `/api/account/delete`, fallback RPC `delete_user_account` | 13, 6, 7 |  | old |
| 47 | Avatar cropper | `profile/ImageCropModal.tsx` | **never rendered** (`react-image-crop` unused) | — | 13 |  | orphan |
| 48 | AI Control Center | `admin/AiControlCenterModal.tsx` (**protected**) | **never rendered**; the `virtual:ai-control-modal` gate is unused | `apexEngine` telemetry | 13 |  | orphan |
| 49 | Performance overlay | `admin/PerformanceOverlay.tsx` | **never rendered** | `utils/performanceMode.ts` | 13 |  | orphan |
| 50 | Auth diagnostics chip ("AUTH: GUEST") | `admin/AuthDiagnosticPanel.tsx` | DEV builds only | `supabase.auth`, `runAllAuthTests` | 13 |  | old |
| 51 | Error boundary per tab | `common/ModuleErrorBoundary.tsx` | wraps tabs | — | — |  | old |
| 52 | Theme accent picker | `ProfileCustomizationModal` (6 `THEME_COLORS`); `utils/theme.ts` (7 `THEME_ACCENT_PALETTES`, unused) | customization | `applyAppTheme(user.cardThemeColor)` | 13 |  | old |
| 53 | Paper-throw feed physics | — | — | — | 9 |  | **missing** (feed is a plain scroll list) |
| 54 | Soundboard | `utils/audio.ts` synthesised SFX plus an on/off toggle only | — | — | 12 |  | **missing** as a feature |
| 55 | Play Integrity UI / flow | `services/playIntegrityService.ts` (protected, not imported), `api/verifyIntegrity` | — | — | 13 |  | **missing** in the client |
| 56 | Server leaderboard | — | — | — | 12 |  | **missing** (on-device only) |
| 57 | Deep links / push deep links | — | — | no `appUrlOpen`, no push action handler | — |  | **missing** |
| 58 | Dev screenshot fixtures | `dev/StoreScreenshotFixtures.tsx` | `?fixture=screenshot` (DEV) | static mock data | — |  | old |
