/**
 * Community row (png/Notifications.png, "Community"): 38 px avatar circle, 13 px text with a bold lead, 11 px muted
 * time, unread dot, hairline top border, min height 68. The store's notifications have no actor, avatar or thumbnail
 * (OPEN_QUESTIONS #2), so the circle shows the notification type's icon and the bold lead is its title. Follow back
 * appears only for follow events, and none exist in the data yet (DECISIONS D5).
 */
import { Award, Bell, Camera, Users, Zap } from 'lucide-react';
import type { NotificationItem } from '../../types/apex';
import { UnreadDot } from './HuntCard';

const ICONS = { reward: Award, system: Zap, social: Users, spot: Camera, hunt: Bell } as const;

export function CommunityRow({ item, onOpen }: { item: NotificationItem; onOpen: () => void }) {
  const Icon = ICONS[item.type] ?? Bell;
  return (
    <button
      type="button"
      className="ui-press"
      data-testid="community-row"
      data-unread={!item.read}
      onClick={onOpen}
      style={{ position: 'relative', display: 'flex', alignItems: 'center', gap: 12, width: '100%', minHeight: 68, padding: '12px 0', background: 'none', border: 0, borderTop: '1px solid var(--hairline)', color: 'var(--text)', textAlign: 'left', cursor: 'pointer', font: 'inherit' }}
    >
      <UnreadDot show={!item.read} />
      <span aria-hidden="true" style={{ width: 38, height: 38, boxSizing: 'content-box', borderRadius: '50%', background: 'var(--surface-raised)', border: '1px solid var(--hairline)', display: 'flex', alignItems: 'center', justifyContent: 'center', color: 'var(--accent)', flex: 'none' }}>
        <Icon size={16} strokeWidth={1.6} />
      </span>
      <span style={{ flex: 1, minWidth: 0, fontSize: 13, lineHeight: 1.4 }}>
        <span style={{ display: '-webkit-box', WebkitLineClamp: 3, WebkitBoxOrient: 'vertical', overflow: 'hidden' }}>
          <b style={{ fontWeight: 600 }}>{item.title}</b> {item.message}
        </span>
        <span style={{ display: 'block', fontSize: 11, color: 'var(--text-muted)', marginTop: 2 }}>{item.timestamp}</span>
      </span>
    </button>
  );
}
