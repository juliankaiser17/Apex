import React, { useState, useMemo, useEffect } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { Bell, X, Zap, Trash2, Compass, Award } from 'lucide-react';
import { useApexStore } from '../../store/useApexStore';
import { sounds } from '../../utils/audio';
import { getPerformanceToggle } from '../../utils/performanceToggles';

export const NotificationCenterModal: React.FC = () => {
  const notificationModalOpen = useApexStore(s => s.notificationModalOpen);
  const setNotificationModalOpen = useApexStore(s => s.setNotificationModalOpen);
  const notifications = useApexStore(s => s.notifications);
  const markNotificationAsRead = useApexStore(s => s.markNotificationAsRead);
  const clearAllNotifications = useApexStore(s => s.clearAllNotifications);
  const setActiveTab = useApexStore(s => s.setActiveTab);
  const setStreakModalOpen = useApexStore(s => s.setStreakModalOpen);

  const [activeFilter, setActiveFilter] = useState<'all' | 'hunts' | 'community'>('all');
  const [renderAll, setRenderAll] = useState(false);

  // Staged mounting: render first 8 notifications during slide animation, defer remainder
  useEffect(() => {
    if (notificationModalOpen) {
      const timer = setTimeout(() => setRenderAll(true), 240);
      return () => clearTimeout(timer);
    } else {
      setRenderAll(false);
    }
  }, [notificationModalOpen]);

  const filteredNotifications = useMemo(() => {
    if (!notificationModalOpen) return [];
    if (activeFilter === 'hunts') return notifications.filter(n => n.type === 'hunt');
    if (activeFilter === 'community') return notifications.filter(n => n.type !== 'hunt');
    return notifications;
  }, [notificationModalOpen, notifications, activeFilter]);

  const visibleNotifications = useMemo(() => {
    if (!renderAll && filteredNotifications.length > 8) {
      return filteredNotifications.slice(0, 8);
    }
    return filteredNotifications;
  }, [filteredNotifications, renderAll]);

  const liveHunts = useMemo(
    () => visibleNotifications.filter(n => n.type === 'hunt'),
    [visibleNotifications]
  );
  const communityItems = useMemo(
    () => visibleNotifications.filter(n => n.type !== 'hunt'),
    [visibleNotifications]
  );

  const unreadCount = useMemo(() => {
    return notifications.filter(n => !n.read).length;
  }, [notifications]);

  const handleNotificationClick = (item: typeof notifications[0]) => {
    sounds.playTargetLock();
    markNotificationAsRead(item.id);
    setNotificationModalOpen(false);

    // If streak or daily reward notification, directly open Daily Streak & XP claim modal
    if (
      item.id === 'notif-streak-1' || 
      item.type === 'reward' || 
      item.title.toLowerCase().includes('streak') || 
      item.title.toLowerCase().includes('daily')
    ) {
      setStreakModalOpen(true);
      return;
    }

    if (item.actionTab) {
      setActiveTab(item.actionTab);
    }
  };

  const getIcon = (type: string) => {
    switch (type) {
      case 'hunt':
        return <Compass className="w-4 h-4" style={{ color: 'var(--accent-color)' }} />;
      case 'reward':
        return <Award className="w-4 h-4" style={{ color: 'var(--accent-color)' }} />;
      case 'system':
        return <Zap className="w-4 h-4 text-[#8a5a00]" />;
      default:
        return <Bell className="w-4 h-4 text-[var(--apex-muted)]" />;
    }
  };

  return (
    <AnimatePresence>
      {notificationModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 select-none">
          {/* Lightweight Solid Translucent Backdrop (Zero expensive live blur) */}
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.18 }}
            onClick={() => setNotificationModalOpen(false)}
            className={`absolute inset-0 ${getPerformanceToggle('NOTIFICATION_BACKDROP_ENABLED') ? 'bg-[var(--apex-bg)]' : 'bg-transparent'}`}
            style={{ willChange: 'opacity' }}
          />

          {/* Modal Sheet Container */}
          <motion.div
            initial={{ opacity: 0, scale: 0.96, y: 15 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.96, y: 15 }}
            transition={{ duration: 0.2, ease: [0.16, 1, 0.3, 1] }}
            className="relative w-full max-w-md rounded-3xl bg-[var(--apex-surface)] border border-[var(--apex-line)] p-5 font-apex-ui overflow-hidden flex flex-col max-h-[82vh]"
            style={{ contain: 'paint layout', willChange: 'transform, opacity' }}
          >
          {/* Minimal Clean Header */}
          <div className="flex items-center justify-between pb-3 border-b border-[var(--apex-line)]">
            <div className="flex items-center gap-2.5">
              <h3 className="text-lg font-display italic text-[var(--apex-text)] tracking-tight">
                Notifications
              </h3>
              {unreadCount > 0 && (
                <span className="text-[10px] font-label font-bold" style={{ color: 'var(--accent-color)' }}>
                  {unreadCount} NEW
                </span>
              )}
            </div>

            <div className="flex items-center gap-2.5">
              {notifications.length > 0 && (
                <button
                  onClick={() => {
                    sounds.playTargetLock();
                    notifications.forEach(n => markNotificationAsRead(n.id));
                  }}
                  className="text-[11px] font-semibold hover:underline"
                  style={{ color: 'var(--accent-color)' }}
                >
                  Mark all read
                </button>
              )}
              <button
                onClick={() => setNotificationModalOpen(false)}
                className="w-7 h-7 rounded-full bg-[var(--apex-surface)] hover:bg-[var(--apex-surface)] border border-[var(--apex-line)] flex items-center justify-center text-[var(--apex-muted)] hover:text-[var(--apex-text)] transition-colors"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>

          {/* Clean Minimal Segmented Tabs */}
          <div className="flex items-center gap-1.5 my-3 p-1 rounded-2xl bg-[var(--apex-surface)] border border-[var(--apex-line)]">
            {[
              { id: 'all' as const, label: 'All' },
              { id: 'hunts' as const, label: 'Hunts' },
              { id: 'community' as const, label: 'Community' }
            ].map((tab) => (
              <button
                key={tab.id}
                onClick={() => {
                  sounds.playTargetLock();
                  setActiveFilter(tab.id);
                }}
                className={`flex-1 py-1.5 rounded-xl text-xs font-semibold transition-all ${
                  activeFilter === tab.id
                    ? 'text-black'
                    : 'text-[var(--apex-muted)] hover:text-[var(--apex-text)]'
                }`}
                style={activeFilter === tab.id ? { backgroundColor: 'var(--accent-color)' } : undefined}
              >
                {tab.label}
              </button>
            ))}
          </div>

          {/* Grouped Notification List: Live Hunts, then Community */}
          <div className="flex-1 overflow-y-auto space-y-4 pr-1 -mr-1">
            {visibleNotifications.length > 0 ? (
              <>
                {liveHunts.length > 0 && (activeFilter === 'all' || activeFilter === 'hunts') && (
                  <div className="space-y-2">
                    <span className="text-[10px] font-label text-[var(--apex-muted)]">LIVE HUNTS</span>
                    <div className="space-y-2">
                      {liveHunts.map((n) => (
                        <div
                          key={n.id}
                          onClick={() => handleNotificationClick(n)}
                          className={`p-3 rounded-2xl border transition-all cursor-pointer flex items-center gap-3 relative ${
                            !n.read
                              ? 'bg-amber-400/[0.08] border-[#e0b84d] hover:border-[#e0b84d]'
                              : 'bg-[var(--apex-surface)] border-[var(--apex-line)] hover:border-[var(--apex-line)]'
                          }`}
                        >
                          <div className="p-2.5 rounded-xl shrink-0 bg-[var(--apex-surface)] border border-[var(--apex-line)]">
                            {getIcon(n.type)}
                          </div>

                          <div className="flex-1 min-w-0">
                            <span className="text-[9px] font-label text-[var(--apex-muted)] block">
                              {n.timestamp} · +{n.xpReward || 750} XP
                            </span>
                            <h4 className={`text-xs font-bold truncate ${!n.read ? 'text-[var(--apex-text)]' : 'text-[var(--apex-muted)]'}`}>
                              {n.title}
                            </h4>
                            <p className="text-[11px] text-[var(--apex-muted)] mt-0.5 line-clamp-1 leading-relaxed">
                              {n.message}
                            </p>
                          </div>

                          <button
                            onClick={(e) => { e.stopPropagation(); handleNotificationClick(n); }}
                            className="shrink-0 px-3 py-1.5 rounded-xl text-xs font-bold text-black"
                            style={{ backgroundColor: 'var(--accent-color)' }}
                          >
                            JOIN
                          </button>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {communityItems.length > 0 && (activeFilter === 'all' || activeFilter === 'community') && (
                  <div className="space-y-2">
                    <span className="text-[10px] font-label text-[var(--apex-muted)]">COMMUNITY</span>
                    <div className="space-y-2">
                      {communityItems.map((n) => (
                        <div
                          key={n.id}
                          onClick={() => handleNotificationClick(n)}
                          className={`p-3 rounded-2xl border transition-all cursor-pointer flex items-start gap-3 relative ${
                            !n.read
                              ? 'bg-amber-400/[0.08] border-[#e0b84d] hover:border-[#e0b84d]'
                              : 'bg-[var(--apex-surface)] border-[var(--apex-line)] hover:border-[var(--apex-line)]'
                          }`}
                        >
                          <div className={`p-2 rounded-xl shrink-0 mt-0.5 ${
                            !n.read ? 'bg-amber-400/20 border border-[#e0b84d]' : 'bg-[var(--apex-surface)] border border-[var(--apex-line)]'
                          }`}>
                            {getIcon(n.type)}
                          </div>

                          <div className="flex-1 min-w-0">
                            <div className="flex items-center justify-between gap-1">
                              <h4 className={`text-xs font-bold truncate ${!n.read ? 'text-[var(--apex-text)]' : 'text-[var(--apex-muted)]'}`}>
                                {n.title}
                              </h4>
                              <span className="text-[10px] text-[var(--apex-muted)] shrink-0 font-data">{n.timestamp}</span>
                            </div>

                            <p className="text-xs text-[var(--apex-muted)] mt-0.5 line-clamp-2 leading-relaxed">
                              {n.message}
                            </p>
                          </div>

                          {!n.read && (
                            <div className="w-1.5 h-1.5 rounded-full shrink-0 mt-1.5" style={{ backgroundColor: 'var(--accent-color)' }} />
                          )}
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </>
            ) : (
              <div className="text-center py-12 text-[var(--apex-muted)] space-y-1.5">
                <Bell className="w-6 h-6 mx-auto opacity-30 text-[var(--apex-muted)]" />
                <p className="text-xs">No alerts in this view.</p>
              </div>
            )}
          </div>

          {/* Footer Actions */}
          {notifications.length > 0 && (
            <div className="pt-3 mt-2 border-t border-[var(--apex-line)] flex items-center justify-end text-xs">
              <button
                onClick={() => {
                  sounds.playTargetLock();
                  clearAllNotifications();
                }}
                className="text-[var(--apex-muted)] hover:text-[var(--apex-text)] flex items-center gap-1 transition-colors"
              >
                <Trash2 className="w-3 h-3" /> Clear all
              </button>
            </div>
          )}
        </motion.div>
      </div>
      )}
    </AnimatePresence>
  );
};
