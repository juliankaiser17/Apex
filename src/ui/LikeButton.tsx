/**
 * Like (brief 4A.3; Motion board "Like · pop + burst"): the heart scales 1 → 1.34 → 1 over 380 ms on every toggle;
 * on like only, six 4 px accent particles at 60° steps travel 26 px and fade over 500 ms. Light haptic on like.
 * Optimistic: the UI flips at once and rolls back if `onToggle` rejects.
 * The feed's double-tap big-heart burst is separate and stays unchanged (P7).
 */
import { useEffect, useRef, useState } from 'react';
import { cx, feedback } from './internal';
import { uiStrings } from './strings';

export interface LikeButtonProps {
  liked: boolean;
  count?: number;
  /** Persist the new state; reject (or throw) to roll back. */
  onToggle: (next: boolean) => Promise<void> | void;
  /** What is being liked, for the accessible name, e.g. "post by @nightdrive". */
  subject?: string;
  formatCount?: (n: number) => string;
  className?: string;
}

const PARTICLES = [0, 60, 120, 180, 240, 300];
const fmt = (n: number) => n.toLocaleString('en-US');

export function LikeButton({ liked, count, onToggle, subject, formatCount = fmt, className }: LikeButtonProps) {
  const [state, setState] = useState(liked);
  const [tick, setTick] = useState(0); // remount key: replays pop (and burst on like)
  const pending = useRef(false);
  useEffect(() => {
    if (!pending.current) setState(liked);
  }, [liked]);

  const shown = count === undefined ? undefined : count + (state ? 1 : 0) - (liked ? 1 : 0);

  const toggle = async () => {
    const next = !state;
    setState(next);
    setTick(t => t + 1);
    if (next) feedback.like();
    pending.current = true;
    try {
      await onToggle(next);
    } catch {
      setState(!next); // rollback
    } finally {
      pending.current = false;
    }
  };

  const name = `${state ? uiStrings.unlike : uiStrings.like}${subject ? ` ${subject}` : ''}`;
  return (
    <span className={cx('ui-like', className)}>
      <span style={{ position: 'relative', width: 44, height: 44 }}>
        <button type="button" className="ui-like-btn" aria-pressed={state} aria-label={name} onClick={toggle}>
          <svg key={tick} data-pop={tick > 0} width="24" height="24" viewBox="0 0 24 24" strokeWidth="1.6" strokeLinejoin="round" aria-hidden="true">
            <path d="M12 20.5C6 16.5 3 13 3 9.5 3 7 5 5 7.5 5c1.8 0 3.3 1 4.5 2.6C13.2 6 14.7 5 16.5 5 19 5 21 7 21 9.5c0 3.5-3 7-9 11z" />
          </svg>
        </button>
        {state && tick > 0 && (
          <span key={tick} aria-hidden="true" data-burst="true">
            {PARTICLES.map(r => (
              <i key={r} className="ui-like-particle" style={{ ['--r' as string]: `${r}deg` }} />
            ))}
          </span>
        )}
      </span>
      {shown !== undefined && <span className="ui-like-count">{formatCount(shown)}</span>}
    </span>
  );
}
