/**
 * "Wrong car?" sheet (DECISIONS D48): pick Make → Model (→ optional generation) from the canonical registry, or type a
 * name ("Other", 40 characters). Rewards never change: the sheet says so. The AI's answer is always shown, with a
 * button to go back to it once a correction exists.
 */
import React, { useEffect, useMemo, useState } from 'react';
import type { CarCard } from '../../types/apex';
import { useApexStore } from '../../store/useApexStore';
import { searchMakes, searchModels, type PickerMake, type PickerModel, type PickerGeneration } from './pickerIndex';
import { isProfane } from './profanity';
import { isMonetizationEnabled } from '../../ui/flags';
import { sendCorrection, type CorrectionPick } from './correctionsApi';
import { useIdentityStore, fromServer } from './identityStore';

// No age data yet (OPEN_QUESTIONS OQ-22): the photo option stays hidden for everyone until there is.
export const canOfferPhotoShare = (): boolean => false;

interface Props {
  card: CarCard;          // the card as stored (the AI's identity)
  open: boolean;
  onClose: () => void;
}

type Step = 'make' | 'model' | 'generation' | 'other';

export const CorrectionSheet: React.FC<Props> = ({ card, open, onClose }) => {
  const identity = useIdentityStore(s => s.identities[card.id]);
  const setIdentity = useIdentityStore(s => s.setIdentity);
  const enqueue = useIdentityStore(s => s.enqueue);
  const [step, setStep] = useState<Step>('make');
  const [query, setQuery] = useState('');
  const [make, setMake] = useState<PickerMake | null>(null);
  const [model, setModel] = useState<PickerModel | null>(null);
  const [otherText, setOtherText] = useState('');
  const [sharePhoto, setSharePhoto] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [done, setDone] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setStep('make'); setQuery(''); setMake(null); setModel(null); setOtherText(''); setSharePhoto(false); setMessage(null); setDone(null);
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') { e.stopPropagation(); onClose(); } };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [open, onClose]);

  const makes = useMemo(() => (step === 'make' ? searchMakes(query) : []), [step, query]);
  const models = useMemo(() => (step === 'model' && make ? searchModels(make, query) : []), [step, make, query]);
  const otherProblem = otherText.trim().length === 0 ? null : otherText.trim().length > 40 ? 'Up to 40 characters.' : isProfane(otherText) ? 'That name is not allowed. Try another.' : null;

  if (!open) return null;
  const aiName = [card.make, card.model].filter(Boolean).join(' ') || 'Unknown';

  /** On the server already (a garage card)? Then send now; otherwise (the reveal) queue it for after "Add to Garage". */
  const onServer = () => useApexStore.getState().garage.some(c => c.id === card.id);

  async function submit(pick: CorrectionPick) {
    setMessage(null);
    if (!onServer()) {
      enqueue(card, pick);
      setDone('Saved. It will be sent once the card is in your garage.');
      setTimeout(onClose, 900);
      return;
    }
    setBusy(true);
    const r = await sendCorrection(card.id, 'correct', pick);
    setBusy(false);
    if (r.ok) {
      setIdentity(card.id, r.identity ? fromServer(r.identity) : null);
      setDone(`Updated. ${r.correctionsLeftForCard} correction${r.correctionsLeftForCard === 1 ? '' : 's'} left for this card.`);
      setTimeout(onClose, 900);
    } else if (r.retry && r.code === 'offline') {
      enqueue(card, pick);
      setDone(r.message);
      setTimeout(onClose, 1200);
    } else {
      setMessage(r.message);
    }
  }

  async function revert() {
    setBusy(true);
    const r = await sendCorrection(card.id, 'revert');
    setBusy(false);
    if (r.ok) { setIdentity(card.id, null); setDone('Back to the AI’s answer.'); setTimeout(onClose, 900); }
    else setMessage(r.message);
  }

  const pickGeneration = (g: PickerGeneration | null) => {
    if (!make || !model) return;
    void submit({ make: make.make, model: model.model, generation: g?.generation ?? null, registryId: g?.id ?? model.generations[0]?.id ?? null, sharePhoto: canOfferPhotoShare() && sharePhoto });
  };

  const row = 'w-full text-left px-4 py-3 border-b border-[var(--apex-line)] text-[var(--apex-muted)] hover:bg-[var(--apex-surface)] active:bg-[var(--apex-surface)]';
  return (
    <div className="fixed inset-0 z-[120] flex items-end justify-center bg-[var(--apex-bg)]" onClick={onClose} data-testid="correction-sheet">
      <div role="dialog" aria-modal="true" aria-label="Wrong car?" className="w-full max-w-md max-h-[85vh] flex flex-col rounded-t-2xl bg-[var(--apex-surface)] border border-[var(--apex-line)]" onClick={e => e.stopPropagation()}>
        <div className="px-4 pt-4 pb-2">
          <div className="flex items-center justify-between">
            <h2 className="text-lg font-semibold text-[var(--apex-text)]">Wrong car?</h2>
            <button type="button" aria-label="Close" className="min-w-[44px] min-h-[44px] text-[var(--apex-muted)]" onClick={onClose}>✕</button>
          </div>
          <p className="text-xs text-[var(--apex-muted)]" data-testid="correction-ai-answer">The AI said: <span className="text-[var(--apex-muted)]">{aiName}</span></p>
          <p className="text-[11px] text-[var(--apex-muted)] mt-1">
            {isMonetizationEnabled()
              ? 'Your pick changes the name shown on this card. Rarity, XP and coins stay as the AI scored them.'
              : 'Your pick changes the name shown on this card. Rarity and XP stay as the AI scored them.'}
          </p>
          {identity && (
            <button type="button" disabled={busy} onClick={revert} className="mt-2 text-xs underline text-[#ffd23f] min-h-[44px]" data-testid="correction-revert">
              Use the AI’s answer
            </button>
          )}
        </div>

        {done ? (
          <p className="px-4 py-6 text-sm text-[var(--apex-muted)]" role="status" data-testid="correction-done">{done}</p>
        ) : (
          <>
            {step !== 'other' && step !== 'generation' && (
              <div className="px-4 pb-2">
                <input
                  type="search" value={query} onChange={e => setQuery(e.target.value)} autoFocus
                  placeholder={step === 'make' ? 'Search make or model' : `Search ${make?.make} models`}
                  aria-label={step === 'make' ? 'Search make or model' : 'Search model'}
                  className="w-full rounded-lg bg-[var(--apex-surface)] border border-[var(--apex-line)] px-3 py-2 text-sm text-[var(--apex-text)] placeholder:text-[var(--apex-muted)]"
                  data-testid="correction-search"
                />
              </div>
            )}
            <div className="overflow-y-auto flex-1" data-testid="correction-list">
              {step === 'make' && makes.map(m => (
                <button key={m.make} type="button" className={row} onClick={() => { setMake(m); setQuery(''); setStep('model'); }}>{m.make}</button>
              ))}
              {step === 'model' && models.map(m => (
                <button key={m.model} type="button" className={row} onClick={() => {
                  setModel(m);
                  if (m.generations.length > 1) setStep('generation');
                  else void submit({ make: make!.make, model: m.model, generation: m.generations[0]?.generation ?? null, registryId: m.generations[0]?.id ?? null, sharePhoto: canOfferPhotoShare() && sharePhoto });
                }}>{make!.make} {m.model}</button>
              ))}
              {step === 'generation' && model && (
                <>
                  <p className="px-4 py-2 text-xs text-[var(--apex-muted)]">Which one? (optional)</p>
                  {model.generations.map(g => (
                    <button key={g.id} type="button" className={row} onClick={() => pickGeneration(g)}>
                      {make!.make} {model.model}{g.generation ? ` · ${g.generation}` : ''}{g.years ? <span className="text-[var(--apex-muted)]"> ({g.years})</span> : null}
                    </button>
                  ))}
                  <button type="button" className={row} onClick={() => pickGeneration(null)}>Not sure</button>
                </>
              )}
              {step === 'other' && (
                <div className="px-4 py-3">
                  <label className="text-xs text-[var(--apex-muted)]" htmlFor="correction-other">Car name</label>
                  <input
                    id="correction-other" value={otherText} maxLength={40} autoFocus onChange={e => setOtherText(e.target.value)}
                    className="mt-1 w-full rounded-lg bg-[var(--apex-surface)] border border-[var(--apex-line)] px-3 py-2 text-sm text-[var(--apex-text)]" data-testid="correction-other-input"
                  />
                  <div className="flex justify-between text-[11px] mt-1">
                    <span className="text-red-300" role="alert">{otherProblem}</span>
                    <span className="text-[var(--apex-muted)]">{otherText.length}/40</span>
                  </div>
                  <p className="text-[11px] text-[var(--apex-muted)] mt-2">This card will show “Specs unavailable”. Names can be reported by other users.</p>
                  <button
                    type="button" disabled={busy || !otherText.trim() || !!otherProblem}
                    onClick={() => void submit({ make: otherText.trim(), model: '', other: true, sharePhoto: canOfferPhotoShare() && sharePhoto })}
                    className="mt-3 w-full min-h-[44px] rounded-full bg-[#ffd23f] text-black font-semibold disabled:opacity-40" data-testid="correction-other-save"
                  >Save name</button>
                </div>
              )}
              {step === 'make' && !makes.length && <p className="px-4 py-3 text-sm text-[var(--apex-muted)]">Not in the list? Use “Other”.</p>}
            </div>

            <div className="px-4 py-3 border-t border-[var(--apex-line)] space-y-2">
              {canOfferPhotoShare() && (
                <label className="flex items-start gap-2 text-xs text-[var(--apex-muted)]">
                  <input type="checkbox" checked={sharePhoto} onChange={e => setSharePhoto(e.target.checked)} className="mt-0.5" />
                  <span>Share this photo to help improve Apex. Only the Apex team sees it, to teach the scanner; it is deleted after 12 months. Off unless you tick it.</span>
                </label>
              )}
              {message && <p className="text-sm text-red-300" role="alert" data-testid="correction-error">{message}</p>}
              <div className="flex gap-2">
                {step !== 'make' && (
                  <button type="button" className="flex-1 min-h-[44px] rounded-full border border-[var(--apex-line)] text-[var(--apex-muted)]" onClick={() => { setStep(step === 'generation' ? 'model' : 'make'); setQuery(''); }}>Back</button>
                )}
                {step !== 'other' && (
                  <button type="button" className="flex-1 min-h-[44px] rounded-full border border-[var(--apex-line)] text-[var(--apex-muted)]" onClick={() => setStep('other')} data-testid="correction-other">Other</button>
                )}
              </div>
            </div>
          </>
        )}
      </div>
    </div>
  );
};
