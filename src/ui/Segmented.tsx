/**
 * Segmented control with a sliding thumb (brief 4A.3: thumb slides with translateX over 220 ms; labels change
 * color instantly).
 * - `compact` (default): Settings "Speed units" (KMH / MPH): 36 px items, surface background, radius 9.
 * - `fill`: Home "Quests & missions": full width, 44 px items, glass background, radius 10.
 * `kind="radio"` renders a radiogroup (a setting); `kind="tabs"` renders a tablist (switches a panel).
 */
import { useRef, type CSSProperties, type KeyboardEvent } from 'react';
import { cx, feedback } from './internal';

export interface SegmentedOption<V extends string> {
  value: V;
  label: string;
  /** A count shown as an accent badge after the label (Friends "Requests 2"); hidden when 0. */
  badge?: number;
}

export interface SegmentedProps<V extends string> {
  options: ReadonlyArray<SegmentedOption<V>>;
  value: V;
  onChange: (value: V) => void;
  'aria-label': string;
  layout?: 'compact' | 'fill';
  kind?: 'radio' | 'tabs';
  className?: string;
  /** id prefix for tab panels (kind="tabs"): tab i controls `${idPrefix}-panel-${value}`. */
  idPrefix?: string;
}

export function Segmented<V extends string>({
  options,
  value,
  onChange,
  layout = 'compact',
  kind = 'radio',
  className,
  idPrefix,
  ...aria
}: SegmentedProps<V>) {
  const refs = useRef<Array<HTMLButtonElement | null>>([]);
  const index = Math.max(0, options.findIndex(o => o.value === value));
  const select = (i: number, focus = false) => {
    const next = options[(i + options.length) % options.length];
    if (next.value !== value) {
      feedback.selection();
      onChange(next.value);
    }
    if (focus) refs.current[(i + options.length) % options.length]?.focus();
  };
  const onKeyDown = (e: KeyboardEvent) => {
    if (e.key === 'ArrowRight' || e.key === 'ArrowDown') select(index + 1, true);
    else if (e.key === 'ArrowLeft' || e.key === 'ArrowUp') select(index - 1, true);
    else return;
    e.preventDefault();
  };
  const style = { '--seg-n': options.length, '--seg-i': index } as CSSProperties;

  return (
    <div
      role={kind === 'tabs' ? 'tablist' : 'radiogroup'}
      aria-label={aria['aria-label']}
      className={cx('ui-seg', layout === 'fill' && 'ui-seg--fill', className)}
      style={style}
      onKeyDown={onKeyDown}
    >
      <i className="ui-seg-thumb" aria-hidden="true" />
      {options.map((o, i) => {
        const on = i === index;
        return (
          <button
            key={o.value}
            ref={el => {
              refs.current[i] = el;
            }}
            type="button"
            className="ui-seg-item"
            role={kind === 'tabs' ? 'tab' : 'radio'}
            {...(kind === 'tabs'
              ? { 'aria-selected': on, 'aria-controls': idPrefix ? `${idPrefix}-panel-${o.value}` : undefined, id: idPrefix ? `${idPrefix}-tab-${o.value}` : undefined }
              : { 'aria-checked': on })}
            tabIndex={on ? 0 : -1}
            onClick={() => select(i)}
            aria-label={o.badge ? `${o.label}, ${o.badge}` : undefined}
          >
            {o.label}
            {o.badge ? <span className="ui-seg-badge" aria-hidden="true">{o.badge > 99 ? '99+' : o.badge}</span> : null}
          </button>
        );
      })}
    </div>
  );
}
