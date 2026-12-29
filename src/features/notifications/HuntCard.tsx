/**
 * Live hunt card (png/Notifications.png, "Live hunts"; D71 street look): 68 px thumbnail (real photo; the tier-coloured
 * silhouette when there is none or it fails), tier + distance, painted headline, "Hunt open · MM:SS left" (updates
 * numerically, no animation; 4B), Join (primary button), unread dot.
 */
import { useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { Button, tokens } from '../../ui';
import type { RarityTier } from '../../types/apex';
import { notifCopy as t } from './notificationsData';

export interface HuntCardProps {
  title: string;
  /** Tier for the colour; undefined for a hunt notification with no live hunt behind it. */
  tier?: RarityTier;
  /** Caps label, e.g. "Legendary hunt · 1.2 km". */
  label: string;
  /** "04:32" for a live hunt; otherwise the notification's own time text. */
  countdown?: string;
  timeText?: string;
  imageUrl?: string;
  unread: boolean;
  onJoin: () => void;
}

function Silhouette({ color }: { color: string }) {
  return (
    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', height: '100%', background: '#07080a' }}>
      <svg viewBox="0 0 300 80" width="60" aria-hidden="true">
        <g fill="none" stroke={color} strokeWidth="3">
          <path d="M8 60C8 54 18 52 36 50L70 42C90 28 118 20 150 20C184 20 210 28 230 42L268 47C282 49 292 53 292 60V64H8Z" />
        </g>
      </svg>
    </div>
  );
}

export function UnreadDot({ show }: { show: boolean }) {
  return (
    <AnimatePresence initial={false}>
      {show && <motion.i key="dot" className="ntf-dot" aria-hidden="true" exit={{ opacity: 0, transition: { duration: 0.18 } }} />}
    </AnimatePresence>
  );
}

export function HuntCard({ title, tier, label, countdown, timeText, imageUrl, unread, onJoin }: HuntCardProps) {
  const [imgFailed, setImgFailed] = useState(false);
  return (
    <div className="ntf-hunt" data-testid="hunt-card" data-unread={unread}>
      <UnreadDot show={unread} />
      {/* content-box as in the mockup: 68 px image + 1 px border = 70 px */}
      <div style={{ width: 68, height: 68, boxSizing: 'content-box', borderRadius: 14, overflow: 'hidden', flex: 'none', border: '1px solid var(--hairline)' }}>
        {imageUrl && !imgFailed ? (
          <img src={imageUrl} alt={title} onError={() => setImgFailed(true)} style={{ width: '100%', height: '100%', objectFit: 'cover', display: 'block' }} />
        ) : (
          <Silhouette color={tier ? tokens.rarity[tier] : '#8e9199'} />
        )}
      </div>
      <div style={{ flex: 1, minWidth: 0 }}>
        <div style={{ fontSize: 13, fontWeight: 700 }}>{label}</div>
        <div className="ui-display" style={{ fontSize: 22, fontWeight: 800, lineHeight: 1, marginTop: 4, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{title}</div>
        <div style={{ fontSize: 13, color: 'var(--text-muted)', marginTop: 4 }}>
          {countdown ? (
            <>
              {t.huntOpen} · <span data-testid="hunt-countdown" style={{ color: 'var(--accent)', fontVariantNumeric: 'tabular-nums' }}>{countdown} {t.left}</span>
            </>
          ) : (
            timeText
          )}
        </div>
      </div>
      <Button aria-label={t.joinLabel(title)} onClick={onJoin} style={{ padding: '0 18px', flex: 'none' }}>
        {t.join}
      </Button>
    </div>
  );
}
