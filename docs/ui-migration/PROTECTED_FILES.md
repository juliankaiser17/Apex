# Protected files: Scanner AI (do not edit, format, move, rename or delete)

The base commit is in `BASELINE.md`. The checker is `scripts/check-protected-diff.mjs` (`npm run check:protected`).
The checker reads only the fenced `protected` and `guard` blocks below. Comments in a block start with `#`.
Glob syntax: `**` matches any number of path segments and `*` matches within one segment. Paths are relative to the repo root.

**Rule: if you are unsure whether a file is protected, treat it as protected.** If a protected file blocks UI work, do not edit it. Write the problem in `OPEN_QUESTIONS.md`, work around it with an adapter in a new file, or stop that task.

The inventory was taken on 2026-11-11 at base `91ba2d02e635b4027c38df5b6c26f5cfb17e93ed`.

## Protected set (with reasons)

```protected
# --- A. AI engine and recognition data ---
src/ai-engine/**                      # providers, v2 pipeline (stages A-F, vlmFirst), validation (evidenceNormalizer, fineGrainedModelDiscriminator, hierarchicalClassifier), canonical registry + tier1Registry.json, pipelineConfig (USER_DAILY_SCAN_CAP, VISION_PROVIDER, AI_PIPELINE, VLM_FIRST_ENABLED, COMBINED_ESCALATION_ENABLED), queue/idempotency, caching, observability, evaluation, __tests__
src/data/vehicleDatabase.ts           # on-device fallback data (registry, classifier, offline engine)
src/data/carDatabase.ts               # bundled into api/analyze.js, api/scans/*, api/admin/ai-control.js
src/utils/vehicleSpecs.ts             # verified-specs-only rule; bundled into api/analyze.js
src/utils/marketValuation.ts          # imported by the Gemini/Cloudflare providers; in every scanner API bundle
src/utils/scanLimit.ts                # client free-scan gate used by the store and ScannerModal

# --- B. Server endpoints and their sources ---
src/api/analyze.ts                    # /api/analyze: size limit, fail-closed provider, daily cap, 429->503 SCANNER_BUSY
src/api/verifyIntegrity.ts            # Play Integrity verdict + request-hash check
api/analyze.js                        # esbuild output of src/api/analyze.ts
api/verifyIntegrity.js                # esbuild output of src/api/verifyIntegrity.ts
api/scans/**                          # ingest/correct/status: bundle-only (no TS source in repo)
api/admin/**                          # ai-control: bundle-only
scripts/build_api.mjs                 # regenerates the api/*.js bundles

# --- C. Scan record pipeline ---
src/store/useApexStore.ts             # the only caller of record_car_scan; sha256 dedupe; canStartScan; already frozen in frozen-paths.U
docs/ai/proposals/20261010_stage_g_flywheel_schema.sql   # only SQL in repo (draft scan-feedback schema)

# --- D. Scanner logic (client) ---
src/hooks/useScannerStateMachine.ts   # ScannerPhase state machine (17 states)
src/hooks/useNativeCamera.ts          # camera bridge (ApexCamera plugin + getUserMedia), 1280px / JPEG 0.85
src/hooks/useLocalRarity.ts           # local rarity tracer consumer used by ScannerModal
src/services/aiVisionService.ts       # identifyVehicleWithAi, /api/analyze + /api/scans/status, error decoding, offline fallback
src/services/hunterSceneEngine.ts     # luminance/edge scene engine (reticle suppression)
src/services/offlineRecognitionEngine.ts  # edge-density offline matcher
src/services/playIntegrityService.ts  # request hash + Play Integrity token
src/utils/authenticityPipeline.ts     # EXIF/authenticity check
src/utils/privacyPipeline.ts          # spatial offset for spot privacy tiers (frozen in U)
src/utils/localRarityEngine.ts        # local rarity / scarcity multiplier (frozen in U)
src/utils/localRarityCache.ts         # local rarity cache used in card build
src/utils/mastery.ts                  # level/XP table (frozen in U)
src/components/scanner/ScannerModal.tsx   # NOT skin: optimizeScanImage, executeInferencePipeline (35s timeout), error mapping, offline fallback >=0.80, sha256, minting -> onScanCompleted
src/types/apex.ts                     # CarCard = resolved scan result (identificationStatus, aiConfidence, canonical id)
src/lib/supabase.ts                   # auth token for /api/analyze
src/lib/cardImageStorage.ts           # card image persistence
src/components/admin/AiControlCenterModal.tsx  # scanner control surface (/api/admin/ai-control)
vite.config.ts                        # contains apexVisionApiPlugin (/api/analyze -> Gemini dev proxy) and adminToolsPlugin; protected whole-file
capacitor.config.ts                   # native shell config
vercel.json                           # deployment region/config
.env*                                 # never edit/commit

# --- Native camera ---
android/app/src/main/java/**          # ApexCameraPlugin.java (CameraX, 1280px, JPEG 85); MainActivity.java (untracked, local only)
android/app/build.gradle              # CameraX dependencies
android/app/capacitor.build.gradle    # generated plugin wiring
ios/App/App/ApexCameraPlugin.swift    # iOS twin (1280px, 0.85)
android/app/src/main/assets/**        # generated copy of the web bundle + capacitor config: never hand-edit

# --- E. Evaluation assets, fixtures, AI docs ---
eval/**                               # golden benchmark, held-out test split, gallery, provenance, registry evidence
scratch/**                            # evaluation ground truth / acceptance checkpoint / cars inventory
real_world_car_test_report.md         # scanner acceptance report
docs/ai/**                            # AI decisions, gates, cost log, canary log
OWNER_DECISIONS.md                    # AI gate tracker
POSTPONED_ISSUES.md                   # AI/postponed issue log

# --- Scanner tests, benchmarks, builders, live probes, boundary guards (scripts/) ---
scripts/audit_fingerprint_coverage_priority.ts
scripts/audit_launch_catalog.ts
scripts/audit_raw_vlm_adjudication.mjs
scripts/audit_registry_evidence_hardening.ts
scripts/benchmark_fine_grained_discrimination.ts
scripts/benchmark_learned_embeddings.mjs
scripts/benchmark_learning_curve.ts
scripts/benchmark_vlm_adjudication_v2.mjs
scripts/build_full_eval_dataset.mjs
scripts/build_retrieval_v2_gallery.mjs
scripts/build_tier1_registry.mjs
scripts/check-client-bundle.mjs
scripts/check-frozen.mjs
scripts/check-frozen.sh
scripts/check_gallery_test_disjoint.mjs
scripts/check_gemini_raw.ts
scripts/check_leakage.mjs
scripts/checkpointManager.ts
scripts/compute_combined_policy_offline.ts
scripts/compute_final_hashes.mjs
scripts/daily_vision_canary.mjs
scripts/debug_gemini_raw.ts
scripts/diagnose_real003.ts
scripts/diagnose_retrieval_validation.mjs
scripts/dynamic_security_test_runner.mjs
scripts/frozen-paths.*.txt
scripts/generate_blind_dataset.ts
scripts/inventory_cars.ts
scripts/lint-boundaries.mjs
scripts/poll_until_live.ts
scripts/poll_vercel_deployment.ts
scripts/preflight_check.ts
scripts/runTests.ts
scripts/run_blind_global_benchmark.ts
scripts/run_final_test_benchmark.mjs
scripts/run_production_parity_eval.ts
scripts/run_real_world_acceptance.ts
scripts/run_release_grade_validation.mjs
scripts/seed_checkpoint.ts
scripts/smoke_critical_cases.ts
scripts/spotcheck_tier1_registry.mjs
scripts/test_acceptance_infrastructure.ts
scripts/test_all_endpoints.ts
scripts/test_api_contract_v2.mjs
scripts/test_beta_defaults.ts
scripts/test_candidate_coverage_audit.ts
scripts/test_cloudflare_provider.ts
scripts/test_cost_blast_radius_guardrails.ts
scripts/test_cross_scan_independence.ts
scripts/test_daytona_sp3_e2e_regression.ts
scripts/test_empty_model_regression.ts
scripts/test_engine_ingest.ts
scripts/test_fine_grained_regression.ts
scripts/test_flash_latest.ts
scripts/test_gemini25.ts
scripts/test_gemini25_pro.ts
scripts/test_gemini36.ts
scripts/test_gemini_preflight.ts
scripts/test_image_repeatability_suite.ts
scripts/test_live_physical_scans_and_smoke.ts
scripts/test_live_vercel_analyze.ts
scripts/test_m4_csl_collapse_prevention.ts
scripts/test_models.ts
scripts/test_real_world_forensics_regression.ts
scripts/test_registry_and_prompt_invariants.ts
scripts/test_sha256_verification.ts
scripts/test_shadow_mode.mjs
scripts/test_targeted_release_matrix.ts
scripts/test_verified_specs_only.ts
scripts/test_web_crypto.ts
scripts/validate_tier1_registry.mjs
scripts/verify_image_pipeline_hotfix.ts
```

## Guard tooling (changes need owner approval)
These files enforce the protection. They are new in Phase 0, so the checker compares them against `GUARD_COMMIT` in `BASELINE.md` (the Phase 0 commit) instead of the base commit. If guard files exist but `GUARD_COMMIT` is missing, the check fails. A new untracked file under a guard glob also fails it. The PreToolUse hook asks before any edit to `BASELINE.md`, `.git/config` or `.git/hooks/`, and before any command that skips or disables the pre-commit hook.

```guard
docs/ui-migration/db/record_car_scan.sql
docs/ui-migration/PROTECTED_FILES.md
docs/ui-migration/PROTECTED_CHECKSUMS.txt
scripts/check-protected-diff.mjs
scripts/gen-protected-checksums.mjs
scripts/ui-migration/protected-lib.mjs
scripts/ui-migration/guard-hook.mjs
scripts/ui-migration/run-scanner-tests.mjs
scripts/ui-migration/no-network.mjs
.claude/settings.json
```

## Never run (live network, paid API, held-out split, or writes protected/generated files)
The PreToolUse hook blocks running any of these:
- **Gemini or Cloudflare live calls:** `check_gemini_raw`, `debug_gemini_raw`, `test_flash_latest`, `test_gemini25`, `test_gemini25_pro`, `test_gemini36`, `test_models`, `test_gemini_preflight`, `preflight_check`, `diagnose_real003`, `run_real_world_acceptance`, `audit_raw_vlm_adjudication`, `benchmark_vlm_adjudication_v2`, `spotcheck_tier1_registry`, `run_production_parity_eval`.
- **Production `/api/analyze` and Vercel:** `test_live_vercel_analyze`, `test_live_physical_scans_and_smoke`, `verify_image_pipeline_hotfix`, `poll_until_live`, `poll_vercel_deployment`.
- **v2 pipeline on real images or the held-out split:** `daily_vision_canary`, `run_release_grade_validation`, `run_final_test_benchmark`, `test_api_contract_v2`, `test_shadow_mode`.
- **Downloads Hugging Face models:** `benchmark_learned_embeddings`, `benchmark_learning_curve`.
- **Production Supabase reads or writes:** `check_live_db`, `test_rls_policies`, `test_two_users`, `realtime_messaging_test`, `live_social_e2e_test`, `seed_test_posts`, `comments_deep_audit`, `media_stress_test`, `realtime_reconnection_test`, `two_user_realtime_e2e`, `e2e_playwright_audit`, `performance_metrics_profiling`, `baseline_measurement`, `verify_final_ux_pass`.
- **Writers of protected or generated files:** `build_api`, `build_tier1_registry`, `build_full_eval_dataset`, `generate_blind_dataset`, `build_retrieval_v2_gallery`, `audit_registry_evidence_hardening`, `compute_combined_policy_offline`, `build-android-release`, `build-ios-debug`, `npx cap sync`/`cap copy`.

## Boundary consumers (NOT protected; they may only *read* from the scanner)
| File | Why it is a boundary |
|---|---|
| `src/App.tsx` | Mounts `<ScannerModal />`. Must keep mounting it unchanged. |
| `src/components/scanner/DiscoveryReveal.tsx`, `PostComposer.tsx` | Call store `addCardToGarage` (record path). Any replacement must call it with identical arguments. |
| `src/components/scanner/HunterOverlay.tsx`, `FocusExposureReticle.tsx`, `ProgressiveAnalysisOverlay.tsx`, `ScanningReticle.tsx` | Presentational. They import scanner types only. |
| `src/components/card/RelicCard.tsx`, `src/components/garage/Card3DDetail.tsx` | `getEstimatedMarketValue` (read-only) |
| `src/utils/badgeCatalog.ts`, `src/utils/userStats.ts` | `resolveCanonicalVehicleSpecs` (read-only) |
| `src/components/profile/ProfileSettingsModal.tsx` | `useLocalRarity` consumer |

New UI code must import scanner modules read-only: types, hooks, selectors and existing store actions. It must never change their behaviour.
