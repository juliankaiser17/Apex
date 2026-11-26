# Owner actions: legal sprint

> Things only the owner can do. Ticked items are confirmed done. Order = urgency.

## Do now
- [x] Delete `GEMINI_API_KEY` in Vercel and redeploy (done 2026-11-26).
- [ ] Set `VLM_FIRST_ENABLED` = `false` in Vercel (Production, Preview, Development) and redeploy. Check that `AI_PIPELINE` is not `vlm-first`.
- [ ] Optional: `GLOBAL_DAILY_SCAN_BUDGET` = `250`, so Apex stops before Cloudflare's free 10k neurons a day.
- [x] Apply `2026-11-27_moderation.sql` and `2026-11-27_moderation_admin.sql` (confirmed live 2026-11-26).
- [ ] Add yourself as admin:
  `insert into public.apex_admins (user_id) select id from public.profiles where username = '<your username>';`
  It must say `INSERT 0 1`.
- [ ] Check the Moderation queue **every day** until a child-safety alert exists (CHILD_SAFETY_PROCEDURE).
- [ ] Build and release 1.0.19 (version code 27). I check the AAB.

## Decide
- [ ] **Age policy:** A (18+) or B (13+ with Teen mode). See AGE_DECISION.md (OQ-L3).
- [ ] **Map tile provider** with commercial terms and an API key (OQ-L4). Then set the `VITE_MAP_*` env values.
- [ ] **Store-screenshot car photos** and `auth-bg.jpg`: prove the source or replace. Re-upload the Play screenshots with your own photos, plates blurred (ASSET_LICENCES §1).
- [ ] Delete the 11 unused `public/` images of unknown source (ASSET_LICENCES §1).
- [ ] Approve the wording of `drafts/child-safety.html`, `drafts/community-guidelines.html` and `drafts/TERMS_PRIVACY_v2.1.md` (after a lawyer has read them). Then I publish them.
- [ ] A guard window for the protected scanner/store items:
  - blur and checks for scan card photos;
  - the app User-Agent in `capacitor.config.ts`;
  - removing the dead `SAMPLE_FEED_POSTS`.

## Business and legal
1. **Incorporate** (HK company planned). Move the Play developer account, domain and repo into the company.
2. **IP assignment:** both co-founders, and anyone who made code, art or the logo, sign the rights over to the company.
3. **Trademark clearance** for "Apex" in HK, UK and India before filing. "Apex" is a crowded name.
4. **Lawyer review:** Terms, Privacy, Child Safety, Community Guidelines, Age decision, CSAM procedure, the Online Safety Act assessments.
5. **UK representative** (UK GDPR Art. 27) and the **Online Safety Act accountable person**, if confirmed as needed. UNVERIFIED.
6. **Play Console declarations:** Data safety (must match the privacy policy), Child Safety Standards (page plus contact), content rating (UGC, user interaction, location sharing, digital purchases), Families (do not target children).
7. **Font licences:** add the OFL text for each shipped font (D-P1-3).
8. **Insurance** once incorporated: tech E&O, cyber, media liability.
9. Keep this log: review every 3 months and whenever a feature changes.
