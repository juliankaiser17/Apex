/**
 * Update 1 onboarding questions (plan 2026-12-10): "What excites you most about Apex?" (several) and
 * "How often do you go carspotting?" (one). Answers are saved by the caller through complete_onboarding().
 */
import { motion } from 'framer-motion';
import { Button } from '../../ui';
import { useStepMotion } from './ProScreens';
import './onboarding-pro.css';

type Option = { readonly id: string; readonly label: string };

type Props = {
  id: string;
  step: number;
  of: number;
  title: string;
  hint: string;
  options: readonly Option[];
  multi: boolean;
  selected: readonly string[];
  onChange: (next: string[]) => void;
  onContinue: () => void;
};

export function QuestionScreen({ id, step, of, title, hint, options, multi, selected, onChange, onContinue }: Props) {
  const m = useStepMotion();
  const toggle = (oid: string) => {
    if (multi) onChange(selected.includes(oid) ? selected.filter(x => x !== oid) : [...selected, oid]);
    else onChange([oid]);
  };
  return (
    <motion.section key={id} className="ob" data-testid={id} aria-labelledby={`${id}-h`} {...m}>
      <div className="ob-body" style={{ paddingTop: 'calc(24px + env(safe-area-inset-top, 0px))' }}>
        <div className="ob-progress" aria-hidden="true">
          {Array.from({ length: of }, (_, i) => <i key={i} className={i < step ? 'on' : ''} />)}
        </div>
        <h1 id={`${id}-h`} className="ob-title" style={{ marginTop: 18 }}>{title}</h1>
        <p className="ob-sub">{hint}</p>
        <div className="ob-qs" role={multi ? 'group' : 'radiogroup'} aria-labelledby={`${id}-h`}>
          {options.map(o => {
            const on = selected.includes(o.id);
            return (
              <button
                key={o.id}
                type="button"
                className={`ob-q${multi ? '' : ' ob-q-radio'}`}
                data-testid={`${id}-${o.id}`}
                {...(multi ? { 'aria-pressed': on } : { role: 'radio', 'aria-checked': on })}
                onClick={() => toggle(o.id)}
              >
                {o.label}
                <span className="ob-tick" aria-hidden="true">
                  {on && (
                    <svg width="14" height="14" viewBox="0 0 24 24" fill="none"><path d="M5 12.5l4.5 4.5L19 7.5" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" /></svg>
                  )}
                </span>
              </button>
            );
          })}
        </div>
        <div className="ob-actions">
          <Button size="lg" block className="ob-cta" data-testid={`${id}-continue`} onClick={onContinue}>
            {selected.length ? 'Continue' : 'Skip'}
          </Button>
        </div>
      </div>
    </motion.section>
  );
}
