/**
 * Community row (D71, the street look): a cream box with a dark icon circle, the text with a bold lead, and the time.
 * An unread one is yellow with a dot. The store's notifications have no actor, avatar or thumbnail (OPEN_QUESTIONS #2),
 * so the circle shows the notification type's icon and the bold lead is its title. Follow back appears only for follow
 * events, and none exist in the data yet (DECISIONS D5).
 */
import { Award, Bell, Camera, Users, Zap } from 'lucide-react';
import type { NotificationItem } from '../../types/apex';
import { UnreadDot } from './HuntCard';

const ICONS = { reward: Award, system: Zap, social: Users, spot: Camera, hunt: Bell } as const;

export function CommunityRow({ item, onOpen }: { item: NotificationItem; onOpen: () => void }) {
  const Icon = ICONS[item.type] ?? Bell;
  return (
    <button type="button" className="ui-press ntf-row" data-testid="community-row" data-unread={!item.read} onClick={onOpen}>
      <UnreadDot show={!item.read} />
      <span className="ntf-icon" aria-hidden="true">
        <Icon size={19} strokeWidth={2} />
      </span>
      <span style={{ flex: 1, minWidth: 0 }}>
        <span style={{ display: '-webkit-box', WebkitLineClamp: 3, WebkitBoxOrient: 'vertical', overflow: 'hidden' }}>
          <b style={{ fontWeight: 700 }}>{item.title}</b> {item.message}
        </span>
        <span className="ntf-time">{item.timestamp}</span>
      </span>
    </button>
  );
}
