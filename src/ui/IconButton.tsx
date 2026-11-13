/** Icon-only button: 44 px target, same press as buttons, no hover lift (brief 4A.3). Requires an accessible name. */
import { forwardRef, type ButtonHTMLAttributes, type ReactNode } from 'react';
import { cx, feedback } from './internal';

export interface IconButtonProps extends Omit<ButtonHTMLAttributes<HTMLButtonElement>, 'aria-label' | 'disabled'> {
  'aria-label': string;
  variant?: 'ghost' | 'outline';
  disabled?: boolean;
  haptic?: boolean;
  children: ReactNode;
}

export const IconButton = forwardRef<HTMLButtonElement, IconButtonProps>(function IconButton(
  { variant = 'ghost', disabled, haptic = true, className, onClick, children, type = 'button', ...rest },
  ref,
) {
  return (
    <button
      {...rest}
      ref={ref}
      type={type}
      className={cx('ui-icon-btn', variant === 'outline' && 'ui-icon-btn--outline', className)}
      aria-disabled={disabled || undefined}
      onClick={e => {
        if (disabled) return;
        if (haptic) feedback.press();
        onClick?.(e);
      }}
    >
      {children}
    </button>
  );
});
