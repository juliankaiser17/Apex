/**
 * Progress bar. The fill grows with transform: scaleX from the left over 400 ms ease-out (brief 4B, proposed;
 * never animate width). Values are clamped to 0..1.
 */
import { cx } from './internal';

export interface ProgressBarProps {
  /** 0..1 */
  value: number;
  'aria-label': string;
  /** Optional text for screen readers, e.g. "1,240 of 2,000 XP". */
  valueText?: string;
  className?: string;
}

export function ProgressBar({ value, valueText, className, ...aria }: ProgressBarProps) {
  const v = Number.isFinite(value) ? Math.min(1, Math.max(0, value)) : 0;
  return (
    <div
      className={cx('ui-progress', className)}
      role="progressbar"
      aria-label={aria['aria-label']}
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={Math.round(v * 100)}
      aria-valuetext={valueText}
    >
      <span className="ui-progress-fill" style={{ transform: `scaleX(${v})` }} />
    </div>
  );
}
