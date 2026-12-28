/**
 * Primary / outline button (brief 4A.3; Motion board "Button · press, load, success" and "Press feedback").
 * States: default · hover · pressed · focus-visible · disabled · loading · success · error.
 * Loading keeps the label and runs a soft light band across the button (D67: no spinners); the width stays locked.
 */
import { forwardRef, useCallback, useEffect, useLayoutEffect, useRef, useState, type ButtonHTMLAttributes, type ReactNode } from 'react';
import { cx, feedback } from './internal';
import { motion as m } from './tokens';
import { uiStrings } from './strings';

export type ButtonStatus = 'idle' | 'loading' | 'success' | 'error';

export interface ButtonProps extends Omit<ButtonHTMLAttributes<HTMLButtonElement>, 'disabled'> {
  variant?: 'primary' | 'outline';
  size?: 'md' | 'lg';
  block?: boolean;
  status?: ButtonStatus;
  disabled?: boolean;
  /** Text announced (aria-live) when status becomes error. */
  errorMessage?: string;
  successLabel?: ReactNode;
  icon?: ReactNode;
  haptic?: boolean;
}

export const Button = forwardRef<HTMLButtonElement, ButtonProps>(function Button(
  {
    variant = 'primary',
    size = 'md',
    block,
    status = 'idle',
    disabled,
    errorMessage = uiStrings.failed,
    successLabel = uiStrings.done,
    icon,
    haptic = true,
    className,
    style,
    onClick,
    children,
    type = 'button',
    ...rest
  },
  forwarded,
) {
  const inner = useRef<HTMLButtonElement | null>(null);
  const idleWidth = useRef<number | null>(null);
  const busy = status !== 'idle';

  // Record the width after every idle render, i.e. before the label can be swapped for the success text.
  // On the render that turns busy, the previous idle width is still in the ref and gets locked.
  useLayoutEffect(() => {
    if (!busy && inner.current) idleWidth.current = inner.current.getBoundingClientRect().width;
  });
  const lockedWidth = busy ? idleWidth.current : null;

  const setRef = useCallback(
    (el: HTMLButtonElement | null) => {
      inner.current = el;
      if (typeof forwarded === 'function') forwarded(el);
      else if (forwarded) forwarded.current = el;
    },
    [forwarded],
  );

  return (
    <>
      <button
        {...rest}
        ref={setRef}
        type={type}
        className={cx('ui-btn', `ui-btn--${variant}`, size === 'lg' && 'ui-btn--lg', block && 'ui-btn--block', className)}
        style={lockedWidth !== null && !block ? { ...style, width: lockedWidth } : style}
        data-status={status}
        aria-disabled={disabled || undefined}
        aria-busy={status === 'loading' || undefined}
        onClick={e => {
          if (disabled || busy) {
            e.preventDefault();
            return;
          }
          if (haptic) feedback.press();
          onClick?.(e);
        }}
      >
        {status === 'loading' && <span className="ui-sweep ui-infinite" aria-hidden="true" />}
        {status === 'success' ? (
          <span>{successLabel}</span>
        ) : (
          <>
            {icon}
            {children}
          </>
        )}
        {status === 'loading' && <span className="ui-visually-hidden">{uiStrings.loading}</span>}
      </button>
      <span className="ui-visually-hidden" aria-live="assertive">
        {status === 'error' ? errorMessage : ''}
      </span>
    </>
  );
});

/**
 * Runs an async action through the button states: loading → success (held 1.4 s) → idle,
 * or loading → error (held 400 ms, with the shake) → idle. Returns [status, run].
 */
export function useAsyncButton(action: () => Promise<unknown>): [ButtonStatus, () => void] {
  const [status, setStatus] = useState<ButtonStatus>('idle');
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const alive = useRef(true);
  useEffect(() => {
    alive.current = true; // StrictMode mounts, unmounts and mounts again: reset on every mount
    return () => {
      alive.current = false;
      if (timer.current) clearTimeout(timer.current);
    };
  }, []);
  const run = useCallback(() => {
    if (status !== 'idle') return;
    setStatus('loading');
    action().then(
      () => {
        if (!alive.current) return;
        setStatus('success');
        timer.current = setTimeout(() => alive.current && setStatus('idle'), m.successHold);
      },
      () => {
        if (!alive.current) return;
        setStatus('error');
        timer.current = setTimeout(() => alive.current && setStatus('idle'), Math.max(m.errorHold, m.duration.shake));
      },
    );
  }, [action, status]);
  return [status, run];
}
