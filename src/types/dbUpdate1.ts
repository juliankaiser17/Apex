/**
 * Hand-written types for the tables, columns and RPCs added or changed by the Update 1 database migrations
 * (docs/ui-migration/db/migrations/2026-12-06_*.sql). There is no generated Supabase types file in this repo, so only
 * the new / changed parts are typed here (owner decision, 2026-12-06). Keep in step with those files.
 * Not applied to production yet: until the owner applies them, these tables / RPCs do not exist live.
 */

// ---------- apex_entitlements (2026-12-06_entitlement_status.sql) ----------
export type EntitlementStatus = 'active' | 'in_trial' | 'grace' | 'on_hold' | 'canceled' | 'expired';
export type EntitlementPlan = 'free' | 'pro';
export type EntitlementSource = 'google_play' | 'app_store';

/** Own row only (RLS). Written only by the RevenueCat webhook (service role). */
export interface ApexEntitlementRow {
  user_id: string;
  /** Kept equal to "status is active / in_trial / grace"; read with pro_expires_at as before. */
  is_pro: boolean;
  pro_expires_at: string | null;
  product_id: string | null; // 'apex_pro'
  store: string | null; // RevenueCat store, e.g. 'PLAY_STORE'
  environment: string | null;
  updated_at: string;
  last_event_at: string | null;
  last_event_id: string | null;
  original_transaction_id: string | null;
  status: EntitlementStatus;
  /** Generated from status. */
  plan: EntitlementPlan;
  base_plan_id: string | null; // 'monthly'
  offer_id: string | null; // 'trial-7d'
  /** RevenueCat does not send the Play purchase token: stays null for now. */
  purchase_token: string | null;
  trial_ends_at: string | null;
  current_period_ends_at: string | null;
  auto_renewing: boolean | null;
  source: EntitlementSource | null;
}

// ---------- scan quota (2026-12-06_scan_tiers.sql) ----------
/** get_my_scan_quota(): own numbers, counts nothing. */
export interface MyScanQuota {
  is_pro: boolean;
  used: number;
  cap: number;
  /** "X scans left today" (for Pro: the smaller of today's and this month's). */
  remaining: number;
  used_month: number;
  month_cap: number | null; // Pro only
  remaining_month: number | null; // Pro only
  resets_at: string;
  month_resets_at: string;
}

// ---------- ranks (2026-12-06_ranks.sql) ----------
export type RankName = 'Rookie' | 'Spotter' | 'Hunter' | 'Tracker' | 'Ace' | 'Elite' | 'Legend' | 'Apex';
/** 3 = entry tier of a rank, 1 = top; Apex has tier 1 only. */
export type RankTier = 1 | 2 | 3;

export interface RankSeasonRow {
  id: string;
  name: string;
  starts_at: string;
  ends_at: string;
  is_current: boolean;
  created_at: string;
}

/** min_points are placeholders (TODO-tune). */
export interface RankDefinitionRow {
  rank: RankName;
  tier: RankTier;
  min_points: number;
  sort_order: number;
}

// ---------- economy_ledger (2026-12-06_rank_points.sql) ----------
export type LedgerCurrency = 'xp' | 'coins' | 'rank_points';

/** Own rows only (RLS, read). Written only by server functions. */
export interface EconomyLedgerRow {
  id: string;
  user_id: string;
  currency_type: LedgerCurrency;
  amount: number;
  reason: string;
  reference_id: string | null;
  balance_after: number;
  created_at: string;
  /** Set by award_rank_points; null for older xp / coins writers. */
  idempotency_key: string | null;
}

/** award_rank_points(...): service role / security-definer functions only, never the app. */
export interface AwardRankPointsResult {
  status: 'awarded' | 'duplicate';
  entry_id?: string;
  amount?: number;
  rank_points: number;
  rank: RankName | null;
  rank_tier: RankTier | null;
  rank_season_id?: string | null;
  rank_changed?: boolean;
}

// ---------- profiles: new columns (ranks + profile_settings) ----------
export type ProfileVisibility = 'public' | 'friends' | 'private';

/** New public columns on profiles. All are written only by server functions (the profile guard keeps them). */
export interface ProfileUpdate1Columns {
  rank_season_id: string | null;
  rank: RankName | null;
  rank_tier: RankTier | null;
  rank_points: number;
  profile_visibility: ProfileVisibility;
  hide_collection_value: boolean;
}

// ---------- profile_private (own row only) ----------
export type Interest = 'hunting' | 'collecting' | 'competing' | 'friends' | 'crowns';
export type SpottingFrequency = 'daily' | 'few_per_week' | 'weekends' | 'whenever';

export interface ProfilePrivateRow {
  user_id: string;
  interests: Interest[];
  spotting_frequency: SpottingFrequency | null;
  onboarding_completed_at: string | null;
  updated_at: string;
}

/** complete_onboarding(p_interests, p_spotting_frequency) */
export interface CompleteOnboardingArgs {
  p_interests: Interest[];
  p_spotting_frequency: SpottingFrequency | null;
}

/** save_profile_settings(...): every argument optional, omitted = unchanged. */
export interface SaveProfileSettingsArgs {
  p_profile_visibility?: ProfileVisibility;
  p_hide_collection_value?: boolean;
  p_interests?: Interest[];
  p_spotting_frequency?: SpottingFrequency;
}

/** get_public_profile(p_user): null when missing or blocked; stats only when collection_visible. */
export interface PublicProfile {
  id: string;
  username: string;
  display_name: string;
  avatar_url: string | null;
  rank: RankName | null;
  rank_tier: RankTier | null;
  profile_visibility: ProfileVisibility;
  collection_visible: boolean;
  level?: number;
  xp?: number;
  total_spots?: number;
  rarest_find?: string | null;
  hide_collection_value?: boolean;
}

// ---------- feed_preferences (own row only) ----------
export interface FeedPreferencesRow {
  user_id: string;
  /** Short lowercase tokens until the feed filter UI fixes the value lists. */
  scope: string;
  time_window: string;
  sort: string;
  verified_only: boolean;
  crown_takes_only: boolean;
  updated_at: string;
}

// ---------- reports: the app's 5 reasons mapped onto the 11 live codes (owner decision 7) ----------
export type ReportReasonCode =
  | 'privacy_plate_or_face' | 'doxxing_location' | 'harassment' | 'sexual_content' | 'child_safety'
  | 'dangerous_driving' | 'trespass' | 'spam' | 'ip_trademark' | 'fake_vehicle' | 'other';
export const REPORT_REASON_FROM_UI: Record<'spam' | 'harassment' | 'inappropriate' | 'fake_spot' | 'other', ReportReasonCode> = {
  spam: 'spam',
  harassment: 'harassment',
  inappropriate: 'sexual_content', // TODO owner: confirm, or show the full 11-reason list
  fake_spot: 'fake_vehicle',
  other: 'other',
};
