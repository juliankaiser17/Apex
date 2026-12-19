/**
 * Looks (DECISIONS D62) from the server (migration 2026-12-18_looks.sql). Nothing here runs while the Looks flag is off.
 * - useLook(userId): what a profile wears. Every component's ids within one tick go out as one profile_looks call
 *   (up to 200 ids each), cached for 5 minutes. A failed call shows plain profiles (cached 1 minute, then retried).
 *   The server already drops Pro looks once that user's Pro has ended, blocked users and covers the caller may not see.
 * - useMyLooks / claimMyLooks / equipLook / setCover: the signed-in user's own looks. claim_looks grants every free look
 *   the server finds earned. After a change the user's own cache entry is updated at once.
 */
import { useEffect } from 'react';
import { create } from 'zustand';
import { isValidUuid, supabase } from '../../lib/supabase';
import { isLooksEnabled } from '../../ui/flags';
import type { LookKind } from './catalog';

export type LookEntry = { banner: string | null; fx: string | null; cover: string | null };
type Cached = LookEntry & { at: number; ttl: number };
export type MyLooks = { owned: string[]; fresh: string[]; equipped: LookEntry };

const TTL = 5 * 60 * 1000;
const TTL_ERROR = 60 * 1000;
const CHUNK = 200;
export const NO_LOOK: LookEntry = { banner: null, fx: null, cover: null };

type State = { byId: Record<string, Cached>; mine: MyLooks | null; mineFor: string | null };
export const useLooksStore = create<State>(() => ({ byId: {}, mine: null, mineFor: null }));

const pending = new Set<string>();
const inFlight = new Set<string>();
let timer: ReturnType<typeof setTimeout> | null = null;

const str = (v: unknown): string | null => (typeof v === 'string' && v ? v : null);

function stale(id: string): boolean {
  const c = useLooksStore.getState().byId[id];
  return !c || Date.now() - c.at > c.ttl;
}

async function flush(): Promise<void> {
  timer = null;
  const ids = [...pending].filter(id => !inFlight.has(id));
  pending.clear();
  for (let i = 0; i < ids.length; i += CHUNK) {
    const chunk = ids.slice(i, i + CHUNK);
    chunk.forEach(id => inFlight.add(id));
    let rows: Array<Record<string, unknown>> | null = null;
    try {
      const { data, error } = await supabase.rpc('profile_looks', { p_user_ids: chunk });
      if (!error && Array.isArray(data)) rows = data as Array<Record<string, unknown>>;
    } catch {
      rows = null;
    }
    const now = Date.now();
    const next: Record<string, Cached> = {};
    for (const id of chunk) next[id] = { ...NO_LOOK, at: now, ttl: rows ? TTL : TTL_ERROR };
    for (const r of rows ?? []) {
      const id = str(r.user_id);
      if (id && next[id]) next[id] = { banner: str(r.banner), fx: str(r.avatar_fx), cover: str(r.cover_card_id), at: now, ttl: TTL };
    }
    chunk.forEach(id => inFlight.delete(id));
    useLooksStore.setState(s => ({ byId: { ...s.byId, ...next } }));
  }
}

/** Queue ids for the next profile_looks call (one per tick). */
export function requestLooks(ids: Array<string | null | undefined>): void {
  if (!isLooksEnabled()) return;
  let added = false;
  for (const id of ids) {
    if (id && isValidUuid(id) && stale(id) && !inFlight.has(id)) {
      pending.add(id);
      added = true;
    }
  }
  if (added && !timer) timer = setTimeout(() => void flush(), 0);
}

/** What this user's profile wears; NO_LOOK while unknown, on errors, and with the flag off. */
export function useLook(userId: string | null | undefined): LookEntry {
  const on = isLooksEnabled();
  const entry = useLooksStore(s => (on && userId ? s.byId[userId] : undefined));
  useEffect(() => {
    if (on && userId) requestLooks([userId]);
  }, [on, userId]);
  return entry ?? NO_LOOK;
}

function patchOwn(uid: string, patch: Partial<LookEntry>): void {
  useLooksStore.setState(s => {
    const prev = s.byId[uid] ?? { ...NO_LOOK, at: Date.now(), ttl: TTL };
    const mine = s.mine && s.mineFor === uid ? { ...s.mine, equipped: { ...s.mine.equipped, ...patch } } : s.mine;
    return { byId: { ...s.byId, [uid]: { ...prev, ...patch, at: Date.now(), ttl: TTL } }, mine };
  });
}

/** claim_looks(): grants earned free looks, returns what the user owns and wears. Null on errors or with the flag off. */
export async function claimMyLooks(uid: string): Promise<MyLooks | null> {
  if (!isLooksEnabled() || !isValidUuid(uid)) return null;
  try {
    const { data, error } = await supabase.rpc('claim_looks');
    if (error || !data || typeof data !== 'object') return null;
    const d = data as { owned?: unknown; new?: unknown; equipped?: Record<string, unknown> };
    const list = (v: unknown) => (Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : []);
    const mine: MyLooks = {
      owned: list(d.owned),
      fresh: list(d.new),
      equipped: { banner: str(d.equipped?.banner), fx: str(d.equipped?.fx), cover: str(d.equipped?.cover) },
    };
    useLooksStore.setState({ mine, mineFor: uid });
    patchOwn(uid, mine.equipped);
    return mine;
  } catch {
    return null;
  }
}

export type LookResult = { ok: true } | { ok: false; reason: 'pro' | 'locked' | 'error' };

/** equip_look(slot, item): null takes it off. */
export async function equipLook(uid: string, slot: LookKind, item: string | null): Promise<LookResult> {
  if (!isLooksEnabled()) return { ok: false, reason: 'error' };
  try {
    const { error } = await supabase.rpc('equip_look', { p_slot: slot, p_item: item });
    if (error) {
      const pro = /Apex Pro/i.test(error.message ?? '');
      return { ok: false, reason: error.code === '42501' ? (pro ? 'pro' : 'locked') : 'error' };
    }
    patchOwn(uid, slot === 'banner' ? { banner: item } : { fx: item });
    return { ok: true };
  } catch {
    return { ok: false, reason: 'error' };
  }
}

/** set_profile_cover(card): one of your own cards; null = the rarest find again. */
export async function setCover(uid: string, cardId: string | null): Promise<LookResult> {
  if (!isLooksEnabled()) return { ok: false, reason: 'error' };
  if (cardId !== null && !isValidUuid(cardId)) return { ok: false, reason: 'locked' };
  try {
    const { error } = await supabase.rpc('set_profile_cover', { p_card: cardId });
    if (error) return { ok: false, reason: error.code === '42501' ? 'locked' : 'error' };
    patchOwn(uid, { cover: cardId });
    return { ok: true };
  } catch {
    return { ok: false, reason: 'error' };
  }
}

/** The signed-in user's own looks (claimed once per user per session, again on demand). */
export function useMyLooks(uid: string | null | undefined): MyLooks | null {
  const on = isLooksEnabled();
  const mine = useLooksStore(s => (s.mineFor === uid ? s.mine : null));
  useEffect(() => {
    if (on && uid && !mine) void claimMyLooks(uid);
  }, [on, uid, mine]);
  return on ? mine : null;
}

/** Tests only. */
export function resetLooksCache(): void {
  pending.clear();
  inFlight.clear();
  if (timer) clearTimeout(timer);
  timer = null;
  useLooksStore.setState({ byId: {}, mine: null, mineFor: null });
}
