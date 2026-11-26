/**
 * New Notifications & hunts drawer (fix brief F03; main prompt 8.6; png/Notifications.png,
 * source_dc/Notifications.dc.html). Bottom drawer from 96 px (sheet motion: 250 ms slide, 200 ms scrim; drag the
 * handle down to close), focus trap, Escape and Android back close it (Sheet primitive). Header: "Notifications" +
 * "N new" + Mark all read. Tabs All / Hunts / Community (220 ms underline). Shown instead of the old
 * NotificationCenterModal only when NEW_UI is on (App.tsx); it keeps the old drawer's functions (open an item, clear all).
 */
import { useEffect, useMemo, useState } from 'react';
import { useApexStore } from '../../store/useApexStore';
import { Drawer, Tabs, UiRoot } from '../../ui';
import type { Hunt, NotificationItem } from '../../types/apex';
import { CommunityRow } from './CommunityRow';
import { HuntCard } from './HuntCard';
import { distanceKm, formatCountdown, formatKm, liveHunts, notifCopy as t, orphanHuntNotifications, tierName, type NotifTab } from './notificationsData';
import './notifications.css';
import { huntsEnabled, visibleHunts } from '../hunts/huntsFlag';

export interface NotificationsDrawerProps {
  open: boolean;
  onClose: () => void;
}

export default function NotificationsDrawer({ open, onClose }: NotificationsDrawerProps) {
  return (
    <UiRoot>
      <Drawer open={open} onClose={onClose} labelledBy="ntf-title" className="ntf-drawer">
        <DrawerContent onClose={onClose} />
      </Drawer>
    </UiRoot>
  );
}

/** Ticks once a second while there is a live hunt to count down. */
function useNow(active: boolean) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!active) return;
    const id = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, [active]);
  return now;
}

function DrawerContent({ onClose }: { onClose: () => void }) {
  const notifications = useApexStore(s => s.notifications);
  // legal sprint A4: no Hunts (simulated) while the flag is off: no Hunt cards, no Hunts tab
  const storeHunts = useApexStore(s => s.activeHunts);
  const hunts = visibleHunts(storeHunts);
  const userLat = useApexStore(s => s.user.latitude);
  const userLng = useApexStore(s => s.user.longitude);
  const markRead = useApexStore(s => s.markNotificationAsRead);
  const clearAll = useApexStore(s => s.clearAllNotifications);
  const openHuntModal = useApexStore(s => s.openHuntModal);
  const setStreakModalOpen = useApexStore(s => s.setStreakModalOpen);
  const setActiveTab = useApexStore(s => s.setActiveTab);
  const [tab, setTab] = useState<NotifTab>('all');

  const now = useNow(hunts.length > 0);
  const live = useMemo(() => liveHunts(hunts, now), [hunts, now]);
  const orphanHunts = useMemo(() => (huntsEnabled() ? orphanHuntNotifications(notifications, live) : []), [notifications, live]);
  const community = useMemo(() => notifications.filter(n => n.type !== 'hunt'), [notifications]);
  const tabs = huntsEnabled() ? t.tabs : t.tabs.filter(x => x.value !== 'hunts');
  const unread = notifications.filter(n => !n.read).length;

  const showHunts = tab !== 'community' && (live.length > 0 || orphanHunts.length > 0);
  const showCommunity = tab !== 'hunts' && community.length > 0;

  /** Same behaviour as the old drawer: mark read, close, then open the streak modal or the item's tab. */
  const openItem = (item: NotificationItem) => {
    markRead(item.id);
    onClose();
    const title = item.title.toLowerCase();
    if (item.id === 'notif-streak-1' || item.type === 'reward' || title.includes('streak') || title.includes('daily')) {
      setStreakModalOpen(true);
      return;
    }
    if (item.actionTab) setActiveTab(item.actionTab);
  };

  const joinHunt = (hunt: Hunt) => {
    notifications.filter(n => n.huntId === hunt.id && !n.read).forEach(n => markRead(n.id));
    onClose();
    openHuntModal(hunt);
  };

  const huntLabel = (hunt: Hunt) => {
    const km = distanceKm(userLat, userLng, hunt.latApprox, hunt.lngApprox);
    return km === null ? t.tierHunt(tierName(hunt.rarity)) : `${t.tierHunt(tierName(hunt.rarity))} · ${formatKm(km)}`;
  };

  return (
    <>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '6px 8px 0 24px' }}>
        <div style={{ display: 'flex', alignItems: 'baseline', gap: 12, minWidth: 0 }}>
          <h2 id="ntf-title" className="ui-display" style={{ margin: 0, fontSize: 28 }}>{t.title}</h2>
          {unread > 0 && (
            <span data-testid="ntf-new" style={{ fontSize: 9, letterSpacing: '.2em', textTransform: 'uppercase', color: 'var(--accent)', whiteSpace: 'nowrap' }}>
              {t.newCount(unread)}
            </span>
          )}
        </div>
        <button
          type="button"
          className="ui-press"
          disabled={unread === 0}
          onClick={() => notifications.forEach(n => !n.read && markRead(n.id))}
          style={{ height: 44, padding: '0 16px', background: 'none', border: 0, color: unread ? 'var(--accent)' : 'var(--text-muted)', font: '600 11px var(--font-body)', cursor: unread ? 'pointer' : 'default', flex: 'none' }}
        >
          {t.markAllRead}
        </button>
      </div>
      <Tabs aria-label={t.tabsLabel} options={tabs} value={tab} onChange={setTab} idPrefix="ntf" className="ntf-tabs" />
      <div className="ntf-list" role="tabpanel" id={`ntf-panel-${tab}`} aria-labelledby={`ntf-tab-${tab}`}>
        {showHunts && (
          <section aria-label={t.liveHunts}>
            <div className="ntf-caps" style={{ marginBottom: 12 }}>{t.liveHunts}</div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
              {live.map(h => (
                <HuntCard
                  key={h.id}
                  title={h.carName}
                  tier={h.rarity}
                  label={huntLabel(h)}
                  countdown={formatCountdown(Date.parse(h.expiresAt) - now)}
                  imageUrl={h.imageUrl}
                  unread={notifications.some(n => n.huntId === h.id && !n.read)}
                  onJoin={() => joinHunt(h)}
                />
              ))}
              {orphanHunts.map(n => (
                <HuntCard key={n.id} title={n.targetCarName || n.title} label={t.hunt} timeText={n.timestamp} unread={!n.read} onJoin={() => openItem(n)} />
              ))}
            </div>
          </section>
        )}
        {showCommunity && (
          <section aria-label={t.community} style={{ marginTop: showHunts ? 30 : 0 }}>
            <div className="ntf-caps" style={{ marginBottom: 6 }}>{t.community}</div>
            {community.map(n => (
              <CommunityRow key={n.id} item={n} onOpen={() => openItem(n)} />
            ))}
          </section>
        )}
        {!showHunts && !showCommunity && (
          <p data-testid="ntf-empty" style={{ margin: '40px 0', textAlign: 'center', fontSize: 13, color: 'var(--text-muted)' }}>{t.empty[tab]}</p>
        )}
        {notifications.length > 0 && (
          <div style={{ textAlign: 'center', marginTop: 24 }}>
            <button type="button" className="ui-press ntf-caps" onClick={clearAll} style={{ height: 44, padding: '0 16px', background: 'none', border: 0, cursor: 'pointer' }}>
              {t.clearAll}
            </button>
          </div>
        )}
      </div>
    </>
  );
}
