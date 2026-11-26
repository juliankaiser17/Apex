# Apex: images, fonts and third-party media

> **DRAFT — FOR LAWYER REVIEW.** Engineering inventory (legal sprint A7, 2026-11-26).
> "UNKNOWN" means nobody has shown where the file came from. Treat it as not licensed until the owner proves otherwise.
> Dependency licences are listed separately in `OSS_LICENCES.md`.

## How the inventory was made
- Every file in `public/`, `src/assets/` and `src/ui/fonts/`.
- Every `images.unsplash.com` link in `src/`.
- Every font load in `index.html`, the CSS files and `package.json`.
- Everything in `public/` ships inside the app and the website, **used or not**.

## 1. Images in `public/` (shipped)

**Store-screenshot car photos**
- Files: `spot_ferrari458.jpg`, `spot_mclaren.jpg`, `spot_porsche996.jpg`, `spot_porsche997.jpg`, `spot_supra.jpg`, `bugatti-chiron.png`.
- Used by `src/components/dev/StoreScreenshotFixtures.tsx`. That screen exists only in the dev build and is used to make the **Play Store screenshots**. `bugatti-chiron.png` is also a preset in `src/data/carDatabase.ts`.
- Source: **UNKNOWN**. Licence: **UNKNOWN**.
- Risk: these may be press or web photos. They show manufacturer badges and possibly readable number plates, and they appear in the **public store listing**.
- **Action (owner):** prove the source and licence. Otherwise replace them with your own photos (plates blurred), re-take the store screenshots and re-upload them to Play.

**`auth-bg.jpg`**
- The onboarding background (`OnboardingModal.tsx`), live in the app.
- Source and licence: **UNKNOWN**. **Action (owner):** prove or replace.

**Unused images**
- Files: `hero_auth.png`, `role_hunter.png`, `role_hunter_bg.png`, `role_love.png`, `role_love_bg.png`, `role_spotter.png`, `role_spotter_bg.png`, `role_collector_bg.png`, `leather_dark.png`, `paper_texture.png`, `icons.svg`.
- Nothing in `src/` or `index.html` references them, but they still ship.
- Source and licence: **UNKNOWN**.
- **Action (owner):** delete them from `public/` (I did not delete them without your OK), or prove their source.

**Apex's own brand files**
- Files: `favicon.png`, `favicon.svg`, `apple-touch-icon.png`, and `src/assets/apex-logo.png` (header, App).
- These are taken to be your own work.
- **Action (owner):** confirm who made the logo, and that the maker assigned the rights to you or the company. The "Apex" trademark clearance is OWNER_ACTIONS item 3.

**`avatar-default.svg`**
- The new default avatar (A7), drawn in this repo. Our own work.

## 2. `src/assets/` (bundled only if imported)
- `apex-logo.png`: imported (see above).
- `hero.png`, `react.svg`, `vite.svg`: not imported, so not shipped. They are template leftovers and can be deleted.

## 3. Unsplash photos (hot-linked from images.unsplash.com)
Unsplash licence and terms, read 2026-11-26 (https://unsplash.com/license, https://unsplash.com/terms, https://unsplash.com/api-terms):
- Free for commercial use; attribution is not required under the licence.
- No selling of unmodified copies, and no compiling photos "to replicate a similar or competing service".
- **The licence does not cover** trademarks or logos in a photo, recognisable people, or works of art (Terms §5).
- Apps using the *API* must attribute and must hot-link. Apex does not use the API; the links are plain image URLs.

| Use | Photo | Status |
|---|---|---|
| **Default avatar** for every user without a photo: a portrait of a real person | `photo-1534528741775-53994a69daeb` | **FIXED (A7).** Our own neutral icon is shown and is never saved. Old stored values are recognised and replaced on screen. The protected store's fallback still produces the URL, and the screens replace it. |
| Comments sheet thumbnail fallback (a post with no image) | `photo-1503376780353-7e6692767b70` | A car photo. It shows badges, which Unsplash's licence does not cover. **To replace:** no image, or our own placeholder (small change). |
| Car presets in `src/data/carDatabase.ts` (5) | `photo-1583121274602…`, `…1511919884226…`, `…1614162692292…`, `…1555215695…`, `…1617814076367…` | Used for preset specs and value. Not shown in a screen I could find; to confirm. Manufacturer cars with badges. **Recommend removing the image URLs.** |
| `SAMPLE_FEED_POSTS` in the protected store (faces and cars) | several | **Not shown.** The list is only used to *remove* old sample posts from phones. Dead data: remove it in a protected-file window. |

## 4. Fonts

| Font | Where | Shipped as | Licence (to verify) |
|---|---|---|---|
| Barlow, Barlow Condensed | UI (design rule 8) | self-hosted `src/ui/fonts/` | SIL OFL 1.1, **UNVERIFIED** (licence file not in repo) |
| Cormorant Garamond (italic) | cards, scanner panel | self-hosted `src/ui/fonts/`, `public/fonts/` | SIL OFL 1.1, **UNVERIFIED** |
| Manrope | cards, scanner panel | self-hosted `src/ui/fonts/` | SIL OFL 1.1, **UNVERIFIED** |
| Archivo, IBM Plex Mono | older screens | self-hosted `public/fonts/` | SIL OFL 1.1, **UNVERIFIED** |
| Big Shoulders Display, Inter, JetBrains Mono | `@fontsource` packages | npm (`package.json`) | SIL OFL 1.1 (package metadata, see OSS_LICENCES.md) |
| Barlow Condensed, Bebas Neue, Cormorant Garamond, DM Sans, Inter, Newsreader, Playfair Display | **Google Fonts CDN** (`index.html`) | loaded from fonts.googleapis.com at every start | SIL OFL 1.1, **UNVERIFIED** |

**Actions:**
- **Owner (already D-P1-3):** add the OFL licence text for every shipped font, to the repo and to an in-app "Open-source licences" screen.
- **Privacy:** the Google Fonts CDN link sends each user's IP address to Google when the app starts. Either self-host those fonts and remove the link (the new UI's fonts are already self-hosted), or list Google Fonts as a recipient in the privacy policy (A8). I have not removed it: older screens may still use those families, so checking the look needs a visual pass.

## 5. Manufacturer brands
- Cards and the catalogue use plain-text make and model names. No manufacturer logo files exist in `public/` or `src/assets/`.
- Users' photos naturally show badges. A "not affiliated with or endorsed by any manufacturer" line goes into the Terms and an About screen (A8).
- Never use "official", "licensed" or "certified" about a car brand.
