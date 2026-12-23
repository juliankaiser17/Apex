/**
 * The spending limit (migration 2026-12-22_claude_scan.sql). Every call reserves its highest possible price first and
 * is corrected to the real price afterwards. If the database cannot confirm the money, no call is made.
 */
import type { ClaudeConfig } from './claudeConfig';

export type Rpc = { rpc: (fn: string, args: Record<string, unknown>) => PromiseLike<{ data: any; error: any }> };
export type Reservation = { ok: true; day: string } | { ok: false; reason: 'daily_limit' | 'total_limit' | 'budget_unavailable' };

/** One database call: its data, or null on any failure. */
export async function call(db: Rpc | null, fn: string, args: Record<string, unknown>): Promise<any> {
  if (!db) return null;
  try {
    const { data, error } = await db.rpc(fn, args);
    return error ? null : data ?? null;
  } catch {
    return null;
  }
}

export async function reserve(db: Rpc | null, cfg: ClaudeConfig, kind: 'scan' | 'specs', microUsd: number): Promise<Reservation> {
  const r = await call(db, 'claude_reserve', {
    p_kind: kind, p_micro: microUsd, p_daily_micro: cfg.dailyMicroUsd, p_total_micro: cfg.totalMicroUsd,
  });
  if (r?.ok === true && typeof r.day === 'string') return { ok: true, day: r.day };
  return { ok: false, reason: r?.reason === 'daily_limit' || r?.reason === 'total_limit' ? r.reason : 'budget_unavailable' };
}

export async function settle(db: Rpc | null, day: string, reserved: number, actual: number): Promise<void> {
  await call(db, 'claude_settle', { p_day: day, p_reserved: reserved, p_actual: actual });
}
