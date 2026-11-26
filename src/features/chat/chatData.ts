/**
 * Data for the Chat screen (work queue item 6; fix brief F10: "DMs use the same bubble style as Comments";
 * png/Chat.png; DECISIONS D15). Same server calls as the old `DirectMessageModal`:
 * - the two-person channel from the `get_or_create_direct_conversation` RPC;
 * - history from `messages` (now the latest 100, oldest first; the old window loaded the first 50 and never the newest);
 * - new messages live (realtime INSERT), sent with a client nonce, shown at once, "Not sent" + retry on failure.
 * Added: their messages are marked read when you open the chat (`read_at`), and read receipts arrive live
 * (realtime UPDATE), so "Seen 19:12" can show. A guest, or a sample spotter without an account, cannot message
 * (the old window saved those messages on the phone only, where nobody else could read them).
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import { isValidUuid, supabase } from '../../lib/supabase';
import { sounds } from '../../utils/audio';
import type { DirectMessage } from '../../types/apex';

export const HISTORY_LIMIT = 100;
export const MAX_LENGTH = 2000;

export const chatCopy = {
  back: 'Back',
  more: 'More',
  viewProfile: 'View profile',
  report: 'Report or block',
  placeholder: 'Message',
  send: 'Send message',
  today: 'Today',
  yesterday: 'Yesterday',
  seen: (time: string) => `Seen ${time}`,
  sent: 'Sent',
  sending: 'Sending',
  notSent: 'Not sent · Tap to retry',
  sub: (level: number) => `Level ${level}`,
  empty: (h: string) => `No messages yet. Say hello to @${h}.`,
  signIn: 'Sign in to message spotters.',
  noAccount: 'This spotter has no account, so they cannot get messages.',
  blocked: "You can't message this spotter. One of you has blocked the other.",
  error: 'Could not open this chat. Check your connection.',
  retry: 'Retry',
  list: (h: string) => `Messages with @${h}`,
} as const;

export type ChatStatus = 'loading' | 'ready' | 'error' | 'signIn' | 'noAccount' | 'blocked';

type Row = Record<string, unknown>;
const str = (v: unknown) => (typeof v === 'string' ? v : v == null ? '' : String(v));

export function toMessage(m: Row): DirectMessage {
  return {
    id: str(m.id),
    conversationId: str(m.conversation_id),
    senderId: str(m.sender_id),
    content: str(m.content),
    clientNonce: m.client_nonce ? str(m.client_nonce) : undefined,
    createdAt: str(m.created_at),
    readAt: m.read_at ? str(m.read_at) : undefined,
  };
}

/** "Today", "Yesterday" or "12 Mar" (with the year when it is not this year). */
export function dayLabel(iso: string, now = new Date()): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  const start = (x: Date) => new Date(x.getFullYear(), x.getMonth(), x.getDate()).getTime();
  const diff = Math.round((start(now) - start(d)) / 86400000);
  if (diff === 0) return chatCopy.today;
  if (diff === 1) return chatCopy.yesterday;
  return d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', ...(d.getFullYear() === now.getFullYear() ? {} : { year: 'numeric' }) });
}

export const clock = (iso: string) => {
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? '' : d.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' });
};

/**
 * The conversation with `recipientId` for the signed-in `meId`: messages, status and send / retry.
 */
export function useConversation(recipientId: string, meId: string | undefined) {
  const blocked: ChatStatus | null = !meId || !isValidUuid(meId) ? 'signIn' : !isValidUuid(recipientId) ? 'noAccount' : null;
  const [status, setStatus] = useState<ChatStatus>(blocked ?? 'loading');
  const [conversationId, setConversationId] = useState<string | null>(null);
  const [messages, setMessages] = useState<DirectMessage[]>([]);
  const [attempt, setAttempt] = useState(0);
  const seen = useRef<Set<string>>(new Set());

  const markRead = useCallback(
    (convId: string) => {
      if (!meId) return;
      // their unread messages, through mark_conversation_read (D40: row security lets only the sender update a
      // message, so a plain update never set "Seen"); before that function exists, the old update is tried
      void supabase.rpc('mark_conversation_read', { p_conversation_id: convId }).then(({ error: rpcErr }) => {
        if (!rpcErr) return;
        void supabase
        .from('messages')
        .update({ read_at: new Date().toISOString() })
        .eq('conversation_id', convId)
        .neq('sender_id', meId)
        .is('read_at', null)
        .then(
          () => undefined,
          () => undefined,
        );
      });
    },
    [meId],
  );

  useEffect(() => {
    if (blocked) {
      setStatus(blocked);
      return;
    }
    let alive = true;
    setStatus('loading');
    seen.current.clear();
    (async () => {
      const { data: conv, error: convErr } = await supabase.rpc('get_or_create_direct_conversation', { p_recipient_id: recipientId });
      const convId = str((conv as Row | null)?.conversation_id);
      // legal sprint A2: the server refuses a chat across a block (2026-11-27_moderation.sql)
      if (convErr && /blocked/i.test(`${convErr.message ?? ''} ${(convErr as { details?: string }).details ?? ''}`)) {
        if (alive) setStatus('blocked');
        return;
      }
      if (convErr || !convId) throw convErr ?? new Error('no conversation');
      const { data, error } = await supabase
        .from('messages')
        .select('id, conversation_id, sender_id, content, client_nonce, created_at, read_at')
        .eq('conversation_id', convId)
        .order('created_at', { ascending: false })
        .limit(HISTORY_LIMIT);
      if (error) throw error;
      if (!alive) return;
      const loaded = ((data as Row[] | null) ?? []).map(toMessage).reverse();
      for (const m of loaded) {
        seen.current.add(m.id);
        if (m.clientNonce) seen.current.add(m.clientNonce);
      }
      setConversationId(convId);
      setMessages(loaded);
      setStatus('ready');
      if (loaded.some(m => m.senderId !== meId && !m.readAt)) markRead(convId);
    })().catch(() => alive && setStatus('error'));
    return () => {
      alive = false;
    };
  }, [blocked, recipientId, meId, attempt, markRead]);

  // Live: new messages and read receipts in this conversation.
  useEffect(() => {
    if (!conversationId) return;
    const channel = supabase
      .channel(`dm:${conversationId}`)
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'messages', filter: `conversation_id=eq.${conversationId}` }, payload => {
        const m = toMessage((payload.new ?? {}) as Row);
        if (!m.id || seen.current.has(m.id)) return;
        seen.current.add(m.id);
        if (m.clientNonce && seen.current.has(m.clientNonce)) {
          // our own message confirmed by the server
          setMessages(prev => prev.map(x => (x.clientNonce === m.clientNonce ? { ...x, id: m.id, createdAt: m.createdAt, isOptimistic: false, hasFailed: false } : x)));
          return;
        }
        if (m.clientNonce) seen.current.add(m.clientNonce);
        setMessages(prev => [...prev, m]);
        if (m.senderId !== meId) {
          sounds.playXpPop();
          markRead(conversationId);
        }
      })
      .on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'messages', filter: `conversation_id=eq.${conversationId}` }, payload => {
        const m = toMessage((payload.new ?? {}) as Row);
        if (m.id && m.readAt) setMessages(prev => prev.map(x => (x.id === m.id ? { ...x, readAt: m.readAt } : x)));
      })
      .subscribe();
    return () => {
      void supabase.removeChannel(channel);
    };
  }, [conversationId, meId, markRead]);

  const deliver = useCallback(
    async (nonce: string, content: string) => {
      if (!conversationId || !meId) return;
      try {
        const { data, error } = await supabase
          .from('messages')
          .insert([{ conversation_id: conversationId, sender_id: meId, content, client_nonce: nonce }])
          .select('id, created_at')
          .single();
        if (error) throw error;
        const row = (data ?? {}) as Row;
        seen.current.add(str(row.id));
        setMessages(prev => prev.map(m => (m.clientNonce === nonce ? { ...m, id: str(row.id) || m.id, createdAt: str(row.created_at) || m.createdAt, isOptimistic: false, hasFailed: false } : m)));
      } catch {
        setMessages(prev => prev.map(m => (m.clientNonce === nonce ? { ...m, isOptimistic: false, hasFailed: true } : m)));
      }
    },
    [conversationId, meId],
  );

  /** Sends a message; returns false when nothing was sent (empty, too long, not ready). */
  const send = useCallback(
    (text: string) => {
      const content = text.trim();
      if (!content || content.length > MAX_LENGTH || status !== 'ready' || !conversationId || !meId) return false;
      sounds.playTargetLock();
      const nonce = `msg_${Date.now()}_${Math.random().toString(36).slice(2, 9)}`;
      seen.current.add(nonce);
      setMessages(prev => [...prev, { id: nonce, conversationId, senderId: meId, content, clientNonce: nonce, createdAt: new Date().toISOString(), isOptimistic: true }]);
      void deliver(nonce, content);
      return true;
    },
    [status, conversationId, meId, deliver],
  );

  const resend = useCallback(
    (m: DirectMessage) => {
      if (!m.clientNonce) return;
      setMessages(prev => prev.map(x => (x.clientNonce === m.clientNonce ? { ...x, hasFailed: false, isOptimistic: true } : x)));
      void deliver(m.clientNonce, m.content);
    },
    [deliver],
  );

  const retry = useCallback(() => setAttempt(n => n + 1), []);
  return { status, messages, send, resend, retry };
}
