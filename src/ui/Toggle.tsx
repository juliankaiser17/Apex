/**
 * Switch (brief 4A.3; Settings rows and Motion board): 46×26 track inside a 56×44 target. The knob moves
 * 3 px → 22 px over 240 ms with the spring ease (as translateX, never `left`); the track cross-fades in 200 ms;
 * a selection haptic tick fires on change.
 */
import type { ButtonHTMLAttributes } from 'react';
import { cx, feedback } from './internal';

export interface ToggleProps extends Omit<ButtonHTMLAttributes<HTMLButtonElement>, 'onChange' | 'disabled' | 'role'> {
  checked: boolean;
  onChange: (next: boolean) => void;
  disabled?: boolean;
  /** Required unless the switch is labelled by visible text through aria-labelledby. */
  'aria-label'?: string;
}

export function Toggle({ checked, onChange, disabled, className, type = 'button', ...rest }: ToggleProps) {
  return (
    <button
      {...rest}
      type={type}
      role="switch"
      aria-checked={checked}
      aria-disabled={disabled || undefined}
      className={cx('ui-switch', className)}
      onClick={() => {
        if (disabled) return;
        feedback.selection();
        onChange(!checked);
      }}
    >
      <span className="ui-switch-track" aria-hidden="true">
        <i className="ui-switch-knob" />
      </span>
    </button>
  );
}
