/**
 * Direct-message inbox (navigation map, D54: the paper-plane in the Home header). Reads only, and only what row
 * security already lets a member read (SECURITY_AUDIT: conversations, members and messages are members-only):
 * 1. your conversation ids (`conversation_members`, your rows);
 * 2. the other member of each (`conversation_members` of those conversations);
 * 3. their public profiles;
 * 4. the newest messages of those conversations (last message + your unread count).
 * One-to-one chats only (the app creates nothing else). Sorted by the last message, newest first.
 */
import { useCallback, useEffect, useState } from 'react';
import { create } from 'zustand';
import { isValidUuid, supabase } from '../../lib/supabase';
import type { ConversationRecipient } from '../profile/PublicProfileScreen';

export interface InboxThread {
  conversationId: string;
  other: ConversationRecipient;
  lastText: string;
  lastAt: string | null;
  lastFromMe: boolean;
  unread: number;
}

export type InboxStatus = 'guest' | 'loading' | 'ready' | 'error';

export const inboxCopy = {
  title: 'Messages',
  open: (h: string, unread: number) => (unread > 0 ? `@${h}, ${unread} unread` : `@${h}`),
  you: 'You: ',
  empty: 'No messages yet.',
  emptySub: 'Open a spotter’s profile and tap Message to start a chat.',
  guest: 'Sign in to send and read messages.',
  error: 'Could not load your messages.',
  retry: 'Try again',
  unreadLabel: (n: number) => (n > 0 ? `Messages, ${n} unread` : 'Messages'),
  noMessage: 'No messages yet',
} as const;

const MESSAGE_WINDOW = 300;

type Row = Record<string, unknown>;
const str = (v: unknown) => (typeof v === 'string' ? v : '');

/** Unread count for the header dot (refreshed when the inbox loads). */
export const useInboxUnread = create<{ unread: number }>(() => ({ unread: 0 }));

export async function fetchInbox(meId: string): Promise<InboxThread[]> {
  const mine = await supabase.from('conversation_members').select('conversation_id').eq('user_id', meId);
  if (mine.error) throw mine.error;
  const convIds = [...new Set(((mine.data as Row[]) || []).map(r => str(r.conversation_id)).filter(Boolean))];
  if (!convIds.length) return [];

  const [others, msgs] = await Promise.all([
    supabase.from('conversation_members').select('conversation_id, user_id').in('conversation_id', convIds).neq('user_id', meId),
    supabase
      .from('messages')
      .select('conversation_id, sender_id, content, created_at, read_at')
      .in('conversation_id', convIds)
      .order('created_at', { ascending: false })
      .limit(MESSAGE_WINDOW),
  ]);
  if (others.error) throw others.error;
  if (msgs.error) throw msgs.error;

  const otherOf = new Map<string, string>();
  for (const r of (others.data as Row[]) || []) {
    const c = str(r.conversation_id);
    if (c && !otherOf.has(c)) otherOf.set(c, str(r.user_id));
  }
  const otherIds = [...new Set([...otherOf.values()].filter(isValidUuid))];
  const profs = otherIds.length
    ? await supabase.from('profiles').select('id, username, avatar_url, level').in('id', otherIds)
    : { data: [], error: null };
  if (profs.error) throw profs.error;
  const profile = new Map(((profs.data as Row[]) || []).map(p => [str(p.id), p]));

  const last = new Map<string, Row>();
  const unread = new Map<string, number>();
  for (const m of (msgs.data as Row[]) || []) {
    const c = str(m.conversation_id);
    if (!last.has(c)) last.set(c, m);
    if (str(m.sender_id) !== meId && !m.read_at) unread.set(c, (unread.get(c) || 0) + 1);
  }

  const threads: InboxThread[] = [];
  for (const c of convIds) {
    const oid = otherOf.get(c);
    const p = oid ? profile.get(oid) : undefined;
    if (!oid || !p) continue; // a chat with a deleted account: nothing to open
    const m = last.get(c);
    const username = str(p.username) || 'spotter';
    threads.push({
      conversationId: c,
      other: { id: oid, username, displayName: username, avatarUrl: str(p.avatar_url), level: Number(p.level) || 1 },
      lastText: m ? str(m.content) : '',
      lastAt: m ? str(m.created_at) : null,
      lastFromMe: m ? str(m.sender_id) === meId : false,
      unread: unread.get(c) || 0,
    });
  }
  threads.sort((a, b) => (b.lastAt ? Date.parse(b.lastAt) : 0) - (a.lastAt ? Date.parse(a.lastAt) : 0));
  return threads;
}

/** "14:05" today, "Mon" this week, "3 Dec" before. */
export function threadTime(iso: string | null, now: Date = new Date()): string {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  if (d.toDateString() === now.toDateString()) return d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  const days = (now.getTime() - d.getTime()) / 86400000;
  if (days < 6) return d.toLocaleDateString([], { weekday: 'short' });
  return d.toLocaleDateString([], { day: 'numeric', month: 'short' });
}

export function useInbox(meId: string | undefined) {
  const signedIn = isValidUuid(meId);
  const [status, setStatus] = useState<InboxStatus>(signedIn ? 'loading' : 'guest');
  const [threads, setThreads] = useState<InboxThread[]>([]);
  const load = useCallback(async () => {
    if (!signedIn || !meId) {
      setStatus('guest');
      return;
    }
    setStatus('loading');
    try {
      const t = await fetchInbox(meId);
      setThreads(t);
      setStatus('ready');
      useInboxUnread.setState({ unread: t.reduce((n, x) => n + x.unread, 0) });
    } catch {
      setStatus('error');
    }
  }, [meId, signedIn]);
  useEffect(() => {
    void load();
  }, [load]);
  return { status, threads, retry: load };
}

/** The header's unread dot: read once at start and whenever asked (after a chat closes). */
export async function refreshInboxUnread(meId: string | undefined): Promise<void> {
  if (!isValidUuid(meId) || !meId) {
    useInboxUnread.setState({ unread: 0 });
    return;
  }
  const mine = await supabase.from('conversation_members').select('conversation_id').eq('user_id', meId);
  const ids = ((mine.data as Row[]) || []).map(r => str(r.conversation_id)).filter(Boolean);
  if (mine.error || !ids.length) {
    useInboxUnread.setState({ unread: 0 });
    return;
  }
  const res = await supabase
    .from('messages')
    .select('id', { count: 'exact', head: true })
    .in('conversation_id', ids)
    .neq('sender_id', meId)
    .is('read_at', null);
  if (!res.error) useInboxUnread.setState({ unread: res.count || 0 });
}
