/**
 * Radio rows (Settings "Spot location" privacy picker): 64 px rows with a label, an optional description and a
 * 20 px ring whose border and 10 px dot cross-fade in 180 ms (brief 4B Settings). role="radiogroup" + arrow keys.
 */
import { useRef, type KeyboardEvent } from 'react';
import { cx, feedback } from './internal';

export interface RadioOption<V extends string> {
  value: V;
  label: string;
  description?: string;
}

export interface RadioGroupProps<V extends string> {
  options: ReadonlyArray<RadioOption<V>>;
  value: V;
  onChange: (value: V) => void;
  'aria-label': string;
  className?: string;
}

export function RadioGroup<V extends string>({ options, value, onChange, className, ...aria }: RadioGroupProps<V>) {
  const refs = useRef<Array<HTMLButtonElement | null>>([]);
  const index = options.findIndex(o => o.value === value);
  const select = (i: number, focus = false) => {
    const n = (i + options.length) % options.length;
    if (options[n].value !== value) {
      feedback.selection();
      onChange(options[n].value);
    }
    if (focus) refs.current[n]?.focus();
  };
  const onKeyDown = (e: KeyboardEvent) => {
    if (e.key === 'ArrowDown' || e.key === 'ArrowRight') select(index + 1, true);
    else if (e.key === 'ArrowUp' || e.key === 'ArrowLeft') select(index - 1, true);
    else return;
    e.preventDefault();
  };
  return (
    <div role="radiogroup" aria-label={aria['aria-label']} className={cx('ui-radiogroup', className)} onKeyDown={onKeyDown}>
      {options.map((o, i) => {
        const on = o.value === value;
        return (
          <button
            key={o.value}
            ref={el => {
              refs.current[i] = el;
            }}
            type="button"
            role="radio"
            aria-checked={on}
            tabIndex={on || (index === -1 && i === 0) ? 0 : -1}
            className="ui-radio"
            onClick={() => select(i)}
          >
            <div>
              <div className="ui-radio-label">{o.label}</div>
              {o.description && <div className="ui-radio-desc">{o.description}</div>}
            </div>
            <span className="ui-radio-ring" aria-hidden="true">
              <i className="ui-radio-dot" />
            </span>
          </button>
        );
      })}
    </div>
  );
}
