/**
 * The user-chosen identity of cards ("Wrong car?", DECISIONS D48). The card itself (garage make / model / rarity / XP)
 * is never changed: this store only says what to SHOW. No entry = the AI's identity (identity_source 'ai').
 *
 * - Names are read from card_identity (readable exactly where the card is) in small batches, on demand, per card shown.
 * - A correction made before the card is saved (the reveal) is queued per user in localStorage and sent once the card
 *   is in the garage; a failed send is retried (backoff while the app is open, and on the next start). Never dropped
 *   silently: the card shows "Correction pending" until it is sent, and a final refusal is kept with its message.
 */
import { create } from 'zustand';
import { supabase } from '../../lib/supabase';
import { useApexStore } from '../../store/useApexStore';
import type { CarCard } from '../../types/apex';
import { sendCorrection, type CorrectionPick, type ServerIdentity } from './correctionsApi';
import { correctionsEnabled } from './flag';

export interface CardIdentity { make: string; model: string; generation: string | null; registryId: string | null; isOther: boolean }
export interface QueuedCorrection {
  localId: string;
  serverCardId?: string | null;
  imageHash?: string | null;
  pick: CorrectionPick;
  queuedAt: number;
  attempts: number;
  nextAttemptAt: number;
  failed?: string | null; // a final refusal (shown to the user, never silently dropped)
}

interface IdentityState {
  identities: Record<string, CardIdentity | null>;
  queue: QueuedCorrection[];
  setIdentity: (cardId: string, identity: CardIdentity | null) => void;
  request: (cardId: string) => void;
  enqueue: (card: CarCard, pick: CorrectionPick) => void;
  dismissFailed: (localId: string) => void;
  flush: () => Promise<void>;
}

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const queueKey = () => `apex_correction_queue_${useApexStore.getState().user?.id || 'guest'}`;
const loadQueue = (): QueuedCorrection[] => {
  try { const v = JSON.parse(localStorage.getItem(queueKey()) || '[]'); return Array.isArray(v) ? v : []; } catch { return []; }
};
const saveQueue = (q: QueuedCorrection[]) => { try { localStorage.setItem(queueKey(), JSON.stringify(q)); } catch { /* storage full: kept in memory */ } };

export const fromServer = (i: ServerIdentity | any): CardIdentity => ({
  make: i.make, model: i.model || '', generation: i.generation ?? null, registryId: i.registryId ?? i.registry_id ?? null, isOther: Boolean(i.isOther ?? i.is_other),
});

const wanted = new Set<string>();
let batchTimer: ReturnType<typeof setTimeout> | null = null;
let flushTimer: ReturnType<typeof setTimeout> | null = null;
let started = false;

async function loadBatch() {
  batchTimer = null;
  const ids = [...wanted].filter(id => UUID_RE.test(id));
  wanted.clear();
  for (let i = 0; i < ids.length; i += 100) {
    const chunk = ids.slice(i, i + 100);
    try {
      const { data, error } = await supabase.from('card_identity').select('card_id, make, model, generation, registry_id, is_other').in('card_id', chunk);
      if (error || !Array.isArray(data)) continue;
      const found: Record<string, CardIdentity | null> = {};
      for (const id of chunk) found[id] = null;
      for (const row of data as any[]) found[row.card_id] = fromServer(row);
      useIdentityStore.setState(s => ({ identities: { ...s.identities, ...found } }));
    } catch { /* offline: shown as the AI identity until the next look */ }
  }
}

/** The garage card a queued correction belongs to (its id may change when the card is saved). */
export function resolveQueuedCard(q: QueuedCorrection, garage: CarCard[]): CarCard | null {
  return garage.find(c => q.serverCardId && c.id === q.serverCardId)
    || garage.find(c => c.id === q.localId)
    || (q.imageHash ? garage.find(c => c.imageHash === q.imageHash) : undefined)
    || null;
}

function scheduleFlush(delayMs: number) {
  if (flushTimer) clearTimeout(flushTimer);
  flushTimer = setTimeout(() => { flushTimer = null; void useIdentityStore.getState().flush(); }, Math.max(250, delayMs));
}

function start() {
  if (started || typeof window === 'undefined') return;
  started = true;
  useIdentityStore.setState({ queue: loadQueue() });
  window.addEventListener('online', () => scheduleFlush(250));
  // a queued correction is sent as soon as its card reaches the garage; the queue is per user, so it is reloaded when
  // the signed-in user changes (the session can arrive after the first card is shown)
  useApexStore.subscribe((s, prev) => {
    if (s.user?.id !== prev.user?.id) { useIdentityStore.setState({ queue: loadQueue() }); scheduleFlush(500); }
    else if (s.garage !== prev.garage && useIdentityStore.getState().queue.length) scheduleFlush(500);
  });
  scheduleFlush(1500);
}

export const useIdentityStore = create<IdentityState>((set, get) => ({
  identities: {},
  queue: [],
  setIdentity: (cardId, identity) => set(s => ({ identities: { ...s.identities, [cardId]: identity } })),
  request: cardId => {
    if (!correctionsEnabled()) return;
    start();
    if (!cardId || cardId in get().identities || wanted.has(cardId)) return;
    wanted.add(cardId);
    if (!batchTimer) batchTimer = setTimeout(loadBatch, 60);
  },
  enqueue: (card, pick) => {
    start();
    const entry: QueuedCorrection = {
      localId: card.id, serverCardId: (card as any).serverCardId ?? null, imageHash: card.imageHash ?? null,
      pick, queuedAt: Date.now(), attempts: 0, nextAttemptAt: Date.now(), failed: null,
    };
    const queue = [...get().queue.filter(q => q.localId !== card.id), entry];
    saveQueue(queue);
    set({ queue });
    scheduleFlush(300);
  },
  dismissFailed: localId => {
    const queue = get().queue.filter(q => !(q.localId === localId && q.failed));
    saveQueue(queue);
    set({ queue });
  },
  flush: async () => {
    const garage = useApexStore.getState().garage;
    let queue = [...get().queue];
    let soonest = Infinity;
    for (const q of queue) {
      if (q.failed) continue;
      const card = resolveQueuedCard(q, garage);
      const now = Date.now();
      if (!card || now < q.nextAttemptAt) { soonest = Math.min(soonest, card ? q.nextAttemptAt - now : 5000); continue; }
      const r = await sendCorrection(card.id, 'correct', q.pick);
      if (r.ok) {
        queue = queue.filter(x => x !== q);
        get().setIdentity(card.id, r.identity ? fromServer(r.identity) : null);
      } else if (r.retry) {
        const attempts = q.attempts + 1;
        const wait = Math.min(10 * 60_000, 2000 * 2 ** Math.min(attempts, 8));
        queue = queue.map(x => (x === q ? { ...x, attempts, nextAttemptAt: Date.now() + wait } : x));
        soonest = Math.min(soonest, wait);
      } else {
        queue = queue.map(x => (x === q ? { ...x, failed: r.message } : x));
      }
    }
    saveQueue(queue);
    set({ queue });
    if (Number.isFinite(soonest)) scheduleFlush(soonest);
  },
}));

/** The queued (not yet sent) correction for a card, matched the same way as when it is sent. */
export function queuedFor(card: CarCard, queue: QueuedCorrection[]): QueuedCorrection | null {
  return queue.find(q => q.localId === card.id || (q.serverCardId && q.serverCardId === card.id) || (q.imageHash && q.imageHash === card.imageHash)) || null;
}
