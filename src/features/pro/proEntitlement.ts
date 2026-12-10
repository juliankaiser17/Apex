/**
 * The one place the Apex Pro entitlement id lives (owner, 2026-12-10).
 *
 * RevenueCat project setup this matches:
 * - Entitlement: `apex_pro` (NOT `pro`).
 * - Offering: `default`. The app reads its Monthly and Annual packages; it never names a product itself:
 *   - Monthly = Play subscription `apex_pro_monthly`, base plan `monthly` (`apex_pro_monthly:monthly`), no trial
 *   - Annual  = Play subscription `apex_pro_annual`, base plan `annual` (`apex_pro_annual:annual`), free trial
 *   The trial text on the paywall comes from the store's free phase, so it shows only where Play offers one (annual).
 *
 * Server side, the same id is the literal in `apex_apply_revenuecat_event()`
 * (docs/ui-migration/db/migrations/2026-12-10_revenuecat_entitlement_id.sql, and 2026-12-06_entitlement_status.sql for
 * Update 1). SQL cannot import this file, so scripts/ui-migration/test-revenuecat-entitlement-sql.mjs reads the value
 * from here and fails if any of those migrations checks a different id.
 */
export const PRO_ENTITLEMENT_ID = 'apex_pro';
