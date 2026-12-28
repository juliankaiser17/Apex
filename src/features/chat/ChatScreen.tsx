/**
 * Chat (work queue item 6; fix brief F10; png/Chat.png, html/Chat.html): a full-screen layer with a header (back,
 * avatar, @handle, sub line, "…" menu), day labels, bubbles in the Comments style (accent for yours, surface for
 * theirs), "Seen 19:12" under your last message and a pill input with a round accent send button. It replaces the
 * old `DirectMessageModal` behind NEW_UI (SocialScreen) and keeps its functions. A user without a photo shows their
 * initial (B-11). Escape and Android back close it. DECISIONS D15.
 */
import { lazy, Suspense, useEffect, useLayoutEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import { createPortal } from 'react-dom';
import { motion } from 'framer-motion';
import { Avatar, Button, Skeleton, UiRoot } from '../../ui';
import { pushLayer } from '../../ui/overlayStack';
import { useFocusTrap } from '../../ui/useFocusTrap';
import type { DirectMessage } from '../../types/apex';
import type { ConversationRecipient } from '../profile/PublicProfileScreen';
import { chatCopy as t, clock, dayLabel, MAX_LENGTH, useConversation } from './chatData';
import { ensureTermsAccepted } from '../legal/termsGate';
import './chat.css';

// The old report / block window keeps its functions until it is rebuilt. Loaded on first use.
const ModerationModal = lazy(() => import('../../components/moderation/ModerationModal').then(m => ({ default: m.ModerationModal })));

export interface ChatScreenProps {
  recipient: ConversationRecipient;
  meId: string | undefined;
  onClose: () => void;
  onOpenProfile: (userId: string, username: string) => void;
}

const stroke = { fill: 'none', stroke: 'currentColor', strokeWidth: 1.6, strokeLinecap: 'round', strokeLinejoin: 'round', 'aria-hidden': true } as const;

type Item = { kind: 'day'; key: string; label: string } | { kind: 'msg'; key: string; m: DirectMessage; mine: boolean; status: string | null };

export default function ChatScreen({ recipient, meId, onClose, onOpenProfile }: ChatScreenProps) {
  const chat = useConversation(recipient.id, meId);
  const [draft, setDraft] = useState('');
  const [menuOpen, setMenuOpen] = useState(false);
  const [reportOpen, setReportOpen] = useState(false);
  const [keyboard, setKeyboard] = useState(0);
  const ref = useRef<HTMLDivElement>(null);
  const listRef = useRef<HTMLDivElement>(null);
  const close = useRef(onClose);
  close.current = onClose;
  const handle = (recipient.username || '').replace(/^@/, '');

  useEffect(() => pushLayer(() => close.current()), []);
  useEffect(() => (menuOpen ? pushLayer(() => setMenuOpen(false)) : undefined), [menuOpen]);
  // The old report window has no Escape / back handling: give it its own layer, so Escape and back close it first.
  useEffect(() => (reportOpen ? pushLayer(() => setReportOpen(false)) : undefined), [reportOpen]);
  useFocusTrap(ref, !reportOpen);

  // The on-screen keyboard: keep the input above it (as the old window did).
  useEffect(() => {
    const vv = window.visualViewport;
    if (!vv) return;
    const on = () => setKeyboard(Math.max(0, window.innerHeight - (vv.height + vv.offsetTop)));
    vv.addEventListener('resize', on);
    vv.addEventListener('scroll', on);
    return () => {
      vv.removeEventListener('resize', on);
      vv.removeEventListener('scroll', on);
    };
  }, []);

  const items = useMemo<Item[]>(() => {
    const out: Item[] = [];
    let day = '';
    let lastMine = -1;
    chat.messages.forEach((m, i) => {
      if (m.senderId === meId) lastMine = i;
    });
    chat.messages.forEach((m, i) => {
      const label = dayLabel(m.createdAt);
      if (label && label !== day) {
        day = label;
        out.push({ kind: 'day', key: `d:${label}:${i}`, label });
      }
      const mine = m.senderId === meId;
      const status = !mine ? null : m.hasFailed ? t.notSent : m.isOptimistic ? t.sending : i === lastMine ? (m.readAt ? t.seen(clock(m.readAt)) : t.sent) : null;
      out.push({ kind: 'msg', key: m.clientNonce || m.id, m, mine, status });
    });
    return out;
  }, [chat.messages, meId]);

  // keep the newest message in view
  useLayoutEffect(() => {
    const el = listRef.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [items.length, chat.status, keyboard]);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (!draft.trim()) return;
    // legal sprint A8: accept the required Terms version first (the server refuses messages without it)
    if (!(await ensureTermsAccepted())) return;
    if (chat.send(draft)) setDraft('');
  };

  const ready = chat.status === 'ready';
  const notice = chat.status === 'signIn' ? t.signIn : chat.status === 'noAccount' ? t.noAccount : chat.status === 'blocked' ? t.blocked : null;

  return createPortal(
    <>
      <UiRoot className="ch-layer street">
        <motion.div
          ref={ref}
          role="dialog"
          aria-modal="true"
          aria-label={t.list(handle)}
          tabIndex={-1}
          className="ch-screen"
          data-testid="chat"
          data-status={chat.status}
          style={{ paddingBottom: keyboard }}
          initial={{ opacity: 0, x: 24 }}
          animate={{ opacity: 1, x: 0, transition: { duration: 0.2, ease: [0.2, 0, 0, 1] } }}
        >
          <header className="ch-top">
            <button type="button" className="ch-icon ui-press" data-testid="ch-back" aria-label={t.back} onClick={onClose}>
              <svg width="22" height="22" viewBox="0 0 24 24" {...stroke}>
                <path d="M15 18l-6-6 6-6" />
              </svg>
            </button>
            <button type="button" className="ch-who ui-press" data-testid="ch-profile" aria-label={`@${handle}. ${t.viewProfile}`} onClick={() => onOpenProfile(recipient.id, handle)}>
              <Avatar name={handle || '?'} src={recipient.avatarUrl || null} size={40} className="ch-av" decorative />
              <span className="ch-txt">
                <span className="ch-h">@{handle}</span>
                <span className="ch-sub">{t.sub(recipient.level || 1)}</span>
              </span>
            </button>
            <div className="ch-more">
              <button type="button" className="ch-icon ui-press" data-testid="ch-more" aria-label={t.more} aria-haspopup="menu" aria-expanded={menuOpen} onClick={() => setMenuOpen(o => !o)}>
                <svg width="20" height="20" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
                  <circle cx="5" cy="12" r="1.8" />
                  <circle cx="12" cy="12" r="1.8" />
                  <circle cx="19" cy="12" r="1.8" />
                </svg>
              </button>
              {menuOpen && (
                <div className="ch-menu" role="menu" data-testid="ch-menu">
                  <button type="button" role="menuitem" onClick={() => (setMenuOpen(false), onOpenProfile(recipient.id, handle))}>
                    {t.viewProfile}
                  </button>
                  {chat.status !== 'noAccount' && (
                    <button type="button" role="menuitem" data-testid="ch-report" onClick={() => (setMenuOpen(false), setReportOpen(true))}>
                      {t.report}
                    </button>
                  )}
                </div>
              )}
            </div>
          </header>

          <div className="ch-list" ref={listRef} data-testid="ch-list" role="log" aria-live="polite" aria-label={t.list(handle)}>
            {chat.status === 'loading' && (
              <div aria-busy="true">
                {[62, 48, 70, 40].map((w, i) => (
                  <div key={i} className={i % 2 ? 'ch-line ch-line--me' : 'ch-line'}>
                    <Skeleton width={`${w}%`} height={40} radius={16} />
                  </div>
                ))}
              </div>
            )}
            {notice && (
              <div className="ch-msg" data-testid="ch-notice">
                <p>{notice}</p>
              </div>
            )}
            {chat.status === 'error' && (
              <div className="ch-msg" data-testid="ch-error">
                <p>{t.error}</p>
                <Button variant="outline" data-testid="ch-retry" onClick={chat.retry}>{t.retry}</Button>
              </div>
            )}
            {ready && chat.messages.length === 0 && (
              <div className="ch-msg" data-testid="ch-empty">
                <p>{t.empty(handle)}</p>
              </div>
            )}
            {ready &&
              items.map(it =>
                it.kind === 'day' ? (
                  <div key={it.key} className="ch-day">{it.label}</div>
                ) : (
                  <div key={it.key} className={it.mine ? 'ch-line ch-line--me' : 'ch-line'} data-testid="ch-bubble-row">
                    <div className={it.mine ? 'ch-bubble ch-bubble--me' : 'ch-bubble'} data-testid={it.mine ? 'ch-mine' : 'ch-theirs'} data-pending={it.m.isOptimistic || undefined}>
                      {it.m.content}
                    </div>
                    {it.status &&
                      (it.m.hasFailed ? (
                        <button type="button" className="ch-state ch-state--bad" data-testid="ch-resend" onClick={() => chat.resend(it.m)}>
                          {it.status}
                        </button>
                      ) : (
                        <div className="ch-state" data-testid="ch-state">{it.status}</div>
                      ))}
                  </div>
                ),
              )}
          </div>

          <form className="ch-bar" onSubmit={submit}>
            <input
              className="ch-input"
              data-testid="ch-input"
              type="text"
              placeholder={t.placeholder}
              aria-label={t.placeholder}
              value={draft}
              maxLength={MAX_LENGTH}
              disabled={!ready}
              enterKeyHint="send"
              onChange={e => setDraft(e.target.value)}
            />
            <button type="submit" className="ch-send ui-press" data-testid="ch-send" aria-label={t.send} disabled={!ready} aria-disabled={!draft.trim() || undefined}>
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <path d="M22 3L11 14M22 3l-7 19-4-8-8-4 19-7z" />
              </svg>
            </button>
          </form>
        </motion.div>
      </UiRoot>
      {reportOpen && (
        <Suspense fallback={null}>
          <ModerationModal
            look="street"
            isOpen
            targetType="user"
            targetId={recipient.id}
            targetUserId={recipient.id}
            targetUsername={handle}
            onClose={() => setReportOpen(false)}
            onActionComplete={() => {
              setReportOpen(false);
              onClose();
            }}
          />
        </Suspense>
      )}
    </>,
    document.body,
  );
}
