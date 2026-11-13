/**
 * Chips (brief 4A.3: background, border and text cross-fade in 180 ms).
 * - `filter` (default): Motion board / Garage filter chips; selected = accent-soft fill, accent border.
 * - `follow`: Feed's Follow / Following pill: 30 px pill inside a 44 px hit area; Follow = accent fill,
 *   Following (pressed) = outline, muted text.
 */
import type { ButtonHTMLAttributes, ReactNode } from 'react';
import { cx, feedback } from './internal';

export interface ChipProps extends Omit<ButtonHTMLAttributes<HTMLButtonElement>, 'onChange'> {
  selected: boolean;
  onChange?: (next: boolean) => void;
  variant?: 'filter' | 'follow';
  children: ReactNode;
}

export function Chip({ selected, onChange, variant = 'filter', className, onClick, children, type = 'button', ...rest }: ChipProps) {
  const handle: ButtonHTMLAttributes<HTMLButtonElement>['onClick'] = e => {
    feedback.selection();
    onChange?.(!selected);
    onClick?.(e);
  };
  if (variant === 'follow') {
    return (
      <button {...rest} type={type} className={cx('ui-chip-hit', className)} aria-pressed={selected} onClick={handle}>
        <span className="ui-pill">{children}</span>
      </button>
    );
  }
  return (
    <button {...rest} type={type} className={cx('ui-chip', className)} aria-pressed={selected} onClick={handle}>
      {children}
    </button>
  );
}
