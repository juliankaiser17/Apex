/**
 * Scan button for the bottom bar (brief 4A.3; Motion board "Scan button · idle breathing").
 * Idle: box-shadow breathes 0 0 14px ↔ 0 0 30px over 2.4 s; two 1 px accent rings expand scale .9 → 1.9 and fade
 * .6 → 0 over 2.4 s, the second 1.2 s later. Pressed: scale .97. Paused while `paused` (the Scanner is open),
 * off-screen or backgrounded; reduced motion shows the static glow only. These are 3 infinite animations, the
 * per-screen maximum (4A.2) — so nothing else on the bar may loop.
 */
import type { ButtonHTMLAttributes } from 'react';
import { cx, feedback } from './internal';
import { uiStrings } from './strings';
import { usePauseOffscreen } from './usePauseOffscreen';

export interface ScanButtonProps extends Omit<ButtonHTMLAttributes<HTMLButtonElement>, 'children'> {
  /** True while the Scanner is open: all three animations pause. */
  paused?: boolean;
}

export function ScanButton({ paused = false, className, onClick, 'aria-label': label = uiStrings.scan, type = 'button', ...rest }: ScanButtonProps) {
  const ref = usePauseOffscreen<HTMLDivElement>(paused);
  return (
    <div ref={ref} className={cx('ui-scan', className)}>
      <i className="ui-scan-ring ui-infinite" aria-hidden="true" />
      <i className="ui-scan-ring ui-scan-ring--2 ui-infinite" aria-hidden="true" />
      <button
        {...rest}
        type={type}
        aria-label={label}
        className="ui-scan-btn ui-infinite"
        onClick={e => {
          feedback.press();
          onClick?.(e);
        }}
      >
        <span className="ui-scan-dot" aria-hidden="true" />
      </button>
    </div>
  );
}
