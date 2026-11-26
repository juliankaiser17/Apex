/**
 * Moderation queue (legal sprint A3): an internal tool for admins, opened from Settings. No mockup exists for it, so it
 * uses the app's own primitives (Sheet, Segmented, Button, toast) and the Settings row vocabulary. Every action goes
 * through `admin_act` on the server, which records it in the audit log; the list reloads after each action.
 * Child-safety reports come first (server order).
 */
import { useCallback, useEffect, useState } from 'react';
import { Button, Segmented, Sheet, toast } from '../../ui';
import { REPORT_REASONS } from '../moderation/moderationData';
import { actOnReport, liftRestriction, listReports, type AdminAction, type QueueItem, type QueueStatus } from './adminData';

const reasonLabel = (code: string) => REPORT_REASONS.find(r => r.code === code)?.label ?? code;
const when = (iso: string) => {
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? '' : d.toLocaleString(undefined, { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
};

const copy = {
  title: 'Moderation queue',
  tabs: [
    { value: 'open' as const, label: 'Open' },
    { value: 'actioned' as const, label: 'Actioned' },
    { value: 'dismissed' as const, label: 'Dismissed' },
  ],
  empty: 'Nothing here.',
  error: "Couldn't load the queue. Check your connection.",
  retry: 'Retry',
  failed: "That didn't go through. Try again.",
  done: (a: AdminAction) => ({ hide: 'Hidden', restore: 'Restored', dismiss: 'Dismissed', warn: 'Warning sent', suspend: 'Suspended for 7 days', ban: 'Banned' })[a],
  confirm: {
    suspend: (h: string) => `Suspend @${h} for 7 days? They can't post, comment, message or add friends until then.`,
    ban: (h: string) => `Ban @${h}? They can't post, comment, message or add friends until you lift it.`,
  },
};

export function ModerationQueue({ open, onClose }: { open: boolean; onClose: () => void }) {
  const [status, setStatus] = useState<QueueStatus>('open');
  const [items, setItems] = useState<QueueItem[]>([]);
  const [state, setState] = useState<'loading' | 'ready' | 'error'>('loading');
  const [busy, setBusy] = useState<string | null>(null);

  const load = useCallback(async () => {
    setState('loading');
    try {
      setItems(await listReports(status));
      setState('ready');
    } catch {
      setState('error');
    }
  }, [status]);

  useEffect(() => {
    if (open) void load();
  }, [open, load]);

  const run = async (item: QueueItem, action: AdminAction) => {
    const handle = item.targetUsername || 'spotter';
    if ((action === 'suspend' || action === 'ban') && !window.confirm(copy.confirm[action](handle))) return;
    setBusy(item.reportId);
    try {
      await actOnReport(item.reportId, action, undefined, action === 'suspend' ? 7 : undefined);
      toast(copy.done(action), 'success');
      await load();
    } catch {
      toast(copy.failed, 'error');
    } finally {
      setBusy(null);
    }
  };

  const lift = async (item: QueueItem) => {
    if (!item.targetUserId) return;
    setBusy(item.reportId);
    try {
      await liftRestriction(item.targetUserId);
      toast('Restriction lifted', 'success');
      await load();
    } catch {
      toast(copy.failed, 'error');
    } finally {
      setBusy(null);
    }
  };

  return (
    <Sheet open={open} onClose={onClose} label={copy.title} size="full">
      <div data-testid="mod-queue" data-status={state} style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
        <div className="ui-caps">{copy.title}</div>
        <Segmented options={copy.tabs} value={status} onChange={setStatus} aria-label="Report status" kind="tabs" />
        {state === 'loading' && <p style={{ fontSize: 13, color: 'var(--text-muted)' }}>Loading…</p>}
        {state === 'error' && (
          <div>
            <p style={{ fontSize: 13, color: 'var(--text-muted)' }}>{copy.error}</p>
            <Button variant="outline" onClick={() => void load()}>{copy.retry}</Button>
          </div>
        )}
        {state === 'ready' && items.length === 0 && <p style={{ fontSize: 13, color: 'var(--text-muted)' }}>{copy.empty}</p>}
        {state === 'ready' &&
          items.map(item => {
            const canHide = item.targetType === 'post' || item.targetType === 'comment' || item.targetType === 'spot';
            const urgent = item.reasonCode === 'child_safety';
            return (
              <article
                key={item.reportId}
                data-testid="mq-item"
                data-report={item.reportId}
                style={{ borderTop: '1px solid var(--hairline)', paddingTop: 12, display: 'flex', flexDirection: 'column', gap: 6 }}
              >
                <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8, fontSize: 12 }}>
                  <strong style={{ color: urgent ? 'var(--danger, #ff5a5a)' : undefined }}>{reasonLabel(item.reasonCode)}</strong>
                  <span style={{ color: 'var(--text-muted)' }}>{when(item.createdAt)}</span>
                </div>
                <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>
                  {item.targetType} by @{item.targetUsername ?? 'unknown'} · reported by @{item.reporterName ?? 'unknown'}
                  {item.reportsOnTarget > 1 ? ` · ${item.reportsOnTarget} reporters` : ''}
                  {item.hidden ? ' · hidden' : ''}
                  {item.restriction ? ` · ${item.restriction}` : ''}
                </div>
                {item.preview && <p style={{ margin: 0, fontSize: 14, wordBreak: 'break-word' }}>{item.preview}</p>}
                {item.mediaUrl && <img src={item.mediaUrl} alt="" style={{ maxWidth: 160, borderRadius: 8 }} />}
                {item.details && <p style={{ margin: 0, fontSize: 12, color: 'var(--text-muted)' }}>“{item.details}”</p>}
                {item.status === 'open' && (
                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, marginTop: 4 }}>
                    {canHide && !item.hidden && <Button variant="outline" disabled={busy === item.reportId} onClick={() => void run(item, 'hide')} data-testid="mq-hide">Hide</Button>}
                    <Button variant="outline" disabled={busy === item.reportId} onClick={() => void run(item, 'dismiss')} data-testid="mq-dismiss">Dismiss</Button>
                    {item.targetUserId && <Button variant="outline" disabled={busy === item.reportId} onClick={() => void run(item, 'warn')} data-testid="mq-warn">Warn</Button>}
                    {item.targetUserId && <Button variant="outline" disabled={busy === item.reportId} onClick={() => void run(item, 'suspend')} data-testid="mq-suspend">Suspend 7 days</Button>}
                    {item.targetUserId && <Button variant="outline" disabled={busy === item.reportId} onClick={() => void run(item, 'ban')} data-testid="mq-ban">Ban</Button>}
                  </div>
                )}
                {item.status !== 'open' && (
                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, marginTop: 4 }}>
                    {canHide && item.hidden && <Button variant="outline" disabled={busy === item.reportId} onClick={() => void run(item, 'restore')} data-testid="mq-restore">Restore</Button>}
                    {item.restriction && item.restriction !== 'warn' && <Button variant="outline" disabled={busy === item.reportId} onClick={() => void lift(item)} data-testid="mq-lift">Lift {item.restriction}</Button>}
                  </div>
                )}
              </article>
            );
          })}
      </div>
    </Sheet>
  );
}
