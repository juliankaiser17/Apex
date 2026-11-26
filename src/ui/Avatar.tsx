/**
 * Avatar (Feed post header, friends, profile): a circle on --surface-raised with a hairline border; shows the photo
 * when there is one, otherwise the initial in Barlow Condensed on the accent (Feed.dc.html).
 */
import { useState } from 'react';
import { cx } from './internal';
import { isStockAvatar } from '../utils/avatar';

export interface AvatarProps {
  name: string;
  src?: string | null;
  size?: number;
  className?: string;
  /** Set when a visible name is next to the avatar, so screen readers don't hear it twice. */
  decorative?: boolean;
}

export function Avatar({ name, src, size = 36, className, decorative }: AvatarProps) {
  const [failed, setFailed] = useState(false);
  const initial = name.replace(/^@/, '').trim().charAt(0) || '?';
  // legal sprint A7: the old stock portrait counts as "no photo" (initial shown instead)
  const showImage = !!src && !failed && !isStockAvatar(src);
  return (
    <span
      className={cx('ui-avatar', className)}
      style={{ width: size, height: size, fontSize: Math.round(size * 0.39) }}
      role={decorative ? undefined : 'img'}
      aria-label={decorative ? undefined : name}
      aria-hidden={decorative || undefined}
    >
      {showImage ? <img src={src} alt="" loading="lazy" decoding="async" onError={() => setFailed(true)} /> : initial}
    </span>
  );
}
