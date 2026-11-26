/**
 * Tells people honestly when a moderator acted on their account (legal sprint A3):
 *  - a warning: a dialog with the reason, once (acknowledged on the server with ack_my_warning);
 *  - a suspension or ban: a slim banner while it lasts. The server refuses their posts, comments, messages, friend
 *    requests and follows anyway (2026-11-27_moderation_admin.sql); this only explains why.
 * Portalled to <body> (like the paywall host) so it sits above every screen.
 */
import { useEffect } from 'react';
import { createPortal } from 'react-dom';
import { create } from 'zustand';
import { isValidUuid, supabase } from '../../lib/supabase';
import { useApexStore } from '../../store/useApexStore';
import { Button, Modal, UiRoot } from '../../ui';

type Restriction = { kind: 'warn' | 'suspend' | 'ban'; until: string | null; reason: string | null; acknowledged: boolean };
export const useMyRestriction = create<{ r: Restriction | null; forUser: string | null }>(() => ({ r: null, forUser: null }));

export async function loadMyRestriction(): Promise<void> {
  const uid = useApexStore.getState().user?.id;
  if (!isValidUuid(uid)) {
    useMyRestriction.setState({ r: null, forUser: null });
    return;
  }
  const { data, error } = await supabase.rpc('get_my_restrictions').then(x => x, e => ({ data: null, error: e }));
  if (useApexStore.getState().user?.id !== uid) return;
  const row = !error && Array.isArray(data) ? (data[0] as Restriction | undefined) : undefined;
  useMyRestriction.setState({ r: row ?? null, forUser: uid });
}

const copy = {
  warnTitle: 'A moderator warned your account',
  warnBody: 'Something you shared broke the Community Guidelines. Further reports can lead to a suspension.',
  reason: (r: string) => `Reason: ${r}`,
  ok: 'I understand',
  suspended: (until: string) => `Your account is suspended until ${until}. You can't post, comment, message or add friends.`,
  banned: "Your account is banned. You can't post, comment, message or add friends.",
  appeal: 'Think this is a mistake? Email group.rainz@gmail.com.',
};

export default function RestrictionNotice() {
  const r = useMyRestriction(s => s.r);
  const userId = useApexStore(s => s.user?.id);
  useEffect(() => {
    void loadMyRestriction();
  }, [userId]);
  if (!r || typeof document === 'undefined') return null;

  if (r.kind === 'warn') {
    if (r.acknowledged) return null;
    const ack = () => {
      useMyRestriction.setState({ r: { ...r, acknowledged: true } });
      void supabase.rpc('ack_my_warning').then(() => undefined, () => undefined);
    };
    return createPortal(
      <UiRoot>
        <Modal open onClose={ack} label={copy.warnTitle}>
          <div data-testid="restriction-warning" style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
            <strong>{copy.warnTitle}</strong>
            <p style={{ margin: 0, fontSize: 13 }}>{copy.warnBody}</p>
            {r.reason && <p style={{ margin: 0, fontSize: 12, color: 'var(--text-muted)' }}>{copy.reason(r.reason)}</p>}
            <p style={{ margin: 0, fontSize: 12, color: 'var(--text-muted)' }}>{copy.appeal}</p>
            <Button onClick={ack}>{copy.ok}</Button>
          </div>
        </Modal>
      </UiRoot>,
      document.body,
    );
  }

  const until = r.until ? new Date(r.until).toLocaleDateString(undefined, { day: 'numeric', month: 'long', year: 'numeric' }) : '';
  return createPortal(
    <div
      role="status"
      data-testid="restriction-banner"
      style={{
        position: 'fixed', left: 0, right: 0, top: 0, zIndex: 70, padding: 'calc(env(safe-area-inset-top) + 8px) 16px 8px',
        background: '#3a1212', color: '#ffd9d9', fontSize: 12, lineHeight: 1.4, textAlign: 'center',
      }}
    >
      {r.kind === 'ban' ? copy.banned : copy.suspended(until)} {copy.appeal}
    </div>,
    document.body,
  );
}
