/**
 * Underline tabs (Home quest filters "All / Normal / Hard / Extreme"; brief 4A.3: text color cross-fades in 180 ms,
 * the underline slides in 220 ms). The underline is a 1 px element moved with translateX and sized with scaleX
 * (transform only, 4A.2). It does not animate on first paint.
 */
import { useLayoutEffect, useRef, useState, type KeyboardEvent } from 'react';
import { cx, feedback } from './internal';

export interface TabOption<V extends string> {
  value: V;
  label: string;
}

export interface TabsProps<V extends string> {
  options: ReadonlyArray<TabOption<V>>;
  value: V;
  onChange: (value: V) => void;
  'aria-label': string;
  className?: string;
  idPrefix?: string;
}

export function Tabs<V extends string>({ options, value, onChange, className, idPrefix, ...aria }: TabsProps<V>) {
  const listRef = useRef<HTMLDivElement | null>(null);
  const refs = useRef<Array<HTMLButtonElement | null>>([]);
  const [line, setLine] = useState<{ x: number; w: number } | null>(null);
  const [ready, setReady] = useState(false);
  const index = Math.max(0, options.findIndex(o => o.value === value));

  useLayoutEffect(() => {
    const measure = () => {
      const tab = refs.current[index];
      const list = listRef.current;
      if (!tab || !list) return;
      setLine({ x: tab.offsetLeft, w: tab.offsetWidth });
    };
    measure();
    const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(measure) : null;
    if (listRef.current) ro?.observe(listRef.current);
    return () => ro?.disconnect();
  }, [index, options]);

  // enable the slide only after the first measured position is painted
  useLayoutEffect(() => {
    if (line && !ready) {
      const id = requestAnimationFrame(() => setReady(true));
      return () => cancelAnimationFrame(id);
    }
  }, [line, ready]);

  const select = (i: number, focus = false) => {
    const n = (i + options.length) % options.length;
    if (options[n].value !== value) {
      feedback.selection();
      onChange(options[n].value);
    }
    if (focus) refs.current[n]?.focus();
  };
  const onKeyDown = (e: KeyboardEvent) => {
    if (e.key === 'ArrowRight') select(index + 1, true);
    else if (e.key === 'ArrowLeft') select(index - 1, true);
    else return;
    e.preventDefault();
  };

  return (
    <div ref={listRef} role="tablist" aria-label={aria['aria-label']} className={cx('ui-tabs', className)} onKeyDown={onKeyDown}>
      {options.map((o, i) => (
        <button
          key={o.value}
          ref={el => {
            refs.current[i] = el;
          }}
          type="button"
          role="tab"
          className="ui-tab"
          aria-selected={i === index}
          aria-controls={idPrefix ? `${idPrefix}-panel-${o.value}` : undefined}
          id={idPrefix ? `${idPrefix}-tab-${o.value}` : undefined}
          tabIndex={i === index ? 0 : -1}
          onClick={() => select(i)}
        >
          {o.label}
        </button>
      ))}
      <i
        className="ui-tabs-line"
        aria-hidden="true"
        data-ready={ready}
        style={line ? { transform: `translateX(${line.x}px) scaleX(${line.w})` } : { opacity: 0 }}
      />
    </div>
  );
}
