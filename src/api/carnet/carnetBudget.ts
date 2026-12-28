/**
 * CarNET free-plan budget through the database (window 9, D57; migration 2026-12-14_carnet_budget.sql).
 * One row per CarNET day: the daily count and the next 1-per-second slot, shared by every server instance.
 * Any failure means "no slot": CarNET is never called uncounted.
 */
import type { CarnetConfig } from './carnetConfig';

export type SlotResult = { ok: true; waitMs: number } | { ok: false; reason: 'quota_exhausted' | 'busy' | 'budget_unavailable' };

type Rpc = { rpc: (fn: string, args: Record<string, unknown>) => PromiseLike<{ data: any; error: any }> };

export async function takeSlot(db: Rpc | null, cfg: Pick<CarnetConfig, 'dailyLimit' | 'resetUtcHour' | 'maxWaitMs' | 'spacingMs'>): Promise<SlotResult> {
  if (!db) return { ok: false, reason: 'budget_unavailable' };
  try {
    const { data, error } = await db.rpc('carnet_take_slot', {
      p_daily_limit: cfg.dailyLimit, p_reset_utc_hour: cfg.resetUtcHour, p_max_wait_ms: cfg.maxWaitMs, p_spacing_ms: cfg.spacingMs,
    });
    if (error || !data || typeof data !== 'object') return { ok: false, reason: 'budget_unavailable' };
    if (data.ok === true) return { ok: true, waitMs: Math.max(0, Math.min(cfg.maxWaitMs, Number(data.wait_ms) || 0)) };
    if (data.reason === 'quota_exhausted' || data.reason === 'busy') return { ok: false, reason: data.reason };
    return { ok: false, reason: 'budget_unavailable' };
  } catch {
    return { ok: false, reason: 'budget_unavailable' };
  }
}

/** Counts which path answered, for `select * from carnet_usage`. Best effort. */
export async function countPath(db: Rpc | null, cfg: CarnetConfig, path: string): Promise<void> {
  if (!db) return;
  try { await db.rpc('carnet_count_path', { p_path: path, p_reset_utc_hour: cfg.resetUtcHour }); } catch { /* usage view only */ }
}

/** Keeps CarNET's answer next to the image hash for the weekly "Wrong car?" review. No user, photo or location. */
export async function recordAnswer(db: Rpc | null, row: {
  imageSha256: string; make: string; model: string; generation: string; years: string; probability: number; canonicalId: string;
}): Promise<void> {
  if (!db) return;
  try {
    await db.rpc('carnet_record_answer', {
      p_image_sha256: row.imageSha256, p_make: row.make, p_model: row.model, p_generation: row.generation,
      p_years: row.years, p_probability: row.probability, p_canonical_id: row.canonicalId,
    });
  } catch { /* review data only */ }
}

/**
 * Window 10 (D59): keeps CarNET's outside answer for this photo (no canonical id) and returns the card's rarity from
 * apex_outside_rarity (migration 2026-12-21_carnet_outside.sql). Called only after the make check. Null on any
 * failure: the scan then keeps the pipeline's answer.
 */
export async function recordOutside(db: Rpc | null, row: {
  imageSha256: string; make: string; model: string; generation: string; years: string; probability: number;
}): Promise<OutsideRarity | null> {
  if (!db) return null;
  try {
    const { data, error } = await db.rpc('carnet_record_outside', {
      p_image_sha256: row.imageSha256, p_make: row.make, p_model: row.model, p_generation: row.generation,
      p_years: row.years, p_probability: row.probability,
    });
    return !error && typeof data === 'string' && (OUTSIDE_RARITIES as readonly string[]).includes(data) ? (data as OutsideRarity) : null;
  } catch {
    return null;
  }
}

export const OUTSIDE_RARITIES = ['common', 'uncommon', 'rare', 'epic', 'legendary'] as const;
export type OutsideRarity = (typeof OUTSIDE_RARITIES)[number];
