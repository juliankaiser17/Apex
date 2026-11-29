import React, { useState } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { X, CheckCircle, ShieldAlert, Edit3 } from 'lucide-react';
import type { CarCard } from '../../types/apex';
import { useApexStore } from '../../store/useApexStore';

interface CorrectionModalProps {
  isOpen: boolean;
  card: CarCard;
  onClose: () => void;
}

export const CorrectionModal: React.FC<CorrectionModalProps> = ({
  isOpen,
  card,
  onClose
}) => {
  const { updateCardUserMetadata } = useApexStore();
  const [correctedMake, setCorrectedMake] = useState(card.make || '');
  const [correctedModel, setCorrectedModel] = useState(card.model || '');
  const [correctedTrim, setCorrectedTrim] = useState(card.trim || '');
  const [correctionNotes, setCorrectionNotes] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [submittedSuccess, setSubmittedSuccess] = useState(false);

  if (!isOpen) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!correctedMake.trim() || !correctedModel.trim()) return;

    setIsSubmitting(true);

    try {
      // 1. Submit user metadata & correction audit report without forging canonical specifications
      if (updateCardUserMetadata) {
        updateCardUserMetadata(card.id, {
          notes: correctionNotes.trim() || undefined,
          suggestedCorrection: {
            make: correctedMake.trim(),
            model: correctedModel.trim(),
            trim: correctedTrim.trim() || undefined,
            reason: correctionNotes.trim() || 'User suggested correction'
          }
        });
      }

      // 2. Save correction audit record to localStorage
      try {
        const auditRecord = {
          cardId: card.id,
          timestamp: new Date().toISOString(),
          original: { make: card.make, model: card.model, trim: card.trim },
          corrected: { make: correctedMake.trim(), model: correctedModel.trim(), trim: correctedTrim.trim() },
          notes: correctionNotes.trim()
        };
        const existing = JSON.parse(localStorage.getItem('apex_user_corrections') || '[]');
        existing.push(auditRecord);
        localStorage.setItem('apex_user_corrections', JSON.stringify(existing));
      } catch (err) {
        console.warn('Failed to save correction audit entry:', err);
      }

      setSubmittedSuccess(true);
      setTimeout(() => {
        setIsSubmitting(false);
        setSubmittedSuccess(false);
        onClose();
      }, 1200);
    } catch (err) {
      console.error('Failed to submit card correction:', err);
      setIsSubmitting(false);
    }
  };

  return (
    <AnimatePresence>
      <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-[var(--apex-bg)] select-none">
        <motion.div
          initial={{ opacity: 0, scale: 0.95, y: 10 }}
          animate={{ opacity: 1, scale: 1, y: 0 }}
          exit={{ opacity: 0, scale: 0.95, y: 10 }}
          transition={{ duration: 0.2 }}
          className="relative w-full max-w-md bg-[var(--apex-surface)] border border-[var(--apex-line)] rounded-3xl p-5 overflow-hidden text-[var(--apex-text)]"
        >
          {/* Header */}
          <div className="flex items-center justify-between pb-3 border-b border-[var(--apex-line)]">
            <div className="flex items-center gap-2.5">
              <div className="p-2 rounded-xl bg-[#fff1c2] border border-[#e0b84d] text-[#8a5a00]">
                <Edit3 className="w-4 h-4" />
              </div>
              <div>
                <h3 className="text-base font-bold text-[var(--apex-text)] tracking-tight">Suggest Correction</h3>
                <p className="text-[11px] text-[var(--apex-muted)]">Update vehicle identity in your garage</p>
              </div>
            </div>

            <button
              onClick={onClose}
              disabled={isSubmitting}
              className="w-8 h-8 rounded-full bg-[var(--apex-surface)] hover:bg-[var(--apex-surface)] border border-[var(--apex-line)] flex items-center justify-center text-[var(--apex-muted)] hover:text-[var(--apex-text)] transition-colors"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          {submittedSuccess ? (
            <div className="py-10 text-center space-y-3">
              <CheckCircle className="w-12 h-12 text-[#2e7d4f] mx-auto animate-bounce" />
              <h4 className="text-base font-bold text-[var(--apex-text)]">Correction Submitted</h4>
              <p className="text-xs text-[var(--apex-muted)] max-w-xs mx-auto">
                Your suggestion and notes have been securely saved to this card.
              </p>
            </div>
          ) : (
            <form onSubmit={handleSubmit} className="py-4 space-y-3.5">
              <div className="p-3 rounded-2xl bg-[var(--apex-surface)] border border-[var(--apex-line)] text-xs text-[var(--apex-muted)] space-y-1">
                <div className="flex items-center gap-1.5 text-[#8a5a00] font-semibold">
                  <ShieldAlert className="w-3.5 h-3.5" />
                  <span>Current AI Identification:</span>
                </div>
                <p className="text-[var(--apex-text)] font-medium pl-5">
                  {card.make} {card.model} {card.trim ? `(${card.trim})` : ''}
                </p>
              </div>

              <div className="space-y-1">
                <label className="text-[11px] font-semibold uppercase tracking-wider text-[var(--apex-muted)]">
                  Manufacturer (Make) *
                </label>
                <input
                  type="text"
                  required
                  value={correctedMake}
                  onChange={(e) => setCorrectedMake(e.target.value)}
                  className="w-full px-3.5 py-2.5 rounded-xl bg-[var(--apex-surface)] border border-[var(--apex-line)] text-[var(--apex-text)] text-sm focus:outline-none focus:border-[#e0b84d] transition-colors"
                  placeholder="e.g. BMW, Porsche, Ferrari"
                />
              </div>

              <div className="space-y-1">
                <label className="text-[11px] font-semibold uppercase tracking-wider text-[var(--apex-muted)]">
                  Model Family *
                </label>
                <input
                  type="text"
                  required
                  value={correctedModel}
                  onChange={(e) => setCorrectedModel(e.target.value)}
                  className="w-full px-3.5 py-2.5 rounded-xl bg-[var(--apex-surface)] border border-[var(--apex-line)] text-[var(--apex-text)] text-sm focus:outline-none focus:border-[#e0b84d] transition-colors"
                  placeholder="e.g. M3, 911 GT3, 488 GTB"
                />
              </div>

              <div className="space-y-1">
                <label className="text-[11px] font-semibold uppercase tracking-wider text-[var(--apex-muted)]">
                  Variant / Trim (Optional)
                </label>
                <input
                  type="text"
                  value={correctedTrim}
                  onChange={(e) => setCorrectedTrim(e.target.value)}
                  className="w-full px-3.5 py-2.5 rounded-xl bg-[var(--apex-surface)] border border-[var(--apex-line)] text-[var(--apex-text)] text-sm focus:outline-none focus:border-[#e0b84d] transition-colors"
                  placeholder="e.g. Competition xDrive, Touring, Weissach"
                />
              </div>

              <div className="space-y-1">
                <label className="text-[11px] font-semibold uppercase tracking-wider text-[var(--apex-muted)]">
                  Correction Reason / Evidence
                </label>
                <textarea
                  rows={2}
                  value={correctionNotes}
                  onChange={(e) => setCorrectionNotes(e.target.value)}
                  className="w-full px-3.5 py-2 rounded-xl bg-[var(--apex-surface)] border border-[var(--apex-line)] text-[var(--apex-text)] text-xs focus:outline-none focus:border-[#e0b84d] transition-colors resize-none placeholder-[var(--apex-muted)]"
                  placeholder="e.g. Distinctive front fascia and exhaust layout show this is an M3 Competition, not base 3-Series."
                />
              </div>

              <div className="pt-2 flex gap-2">
                <button
                  type="button"
                  onClick={onClose}
                  disabled={isSubmitting}
                  className="flex-1 py-2.5 rounded-xl bg-[var(--apex-surface)] hover:bg-[var(--apex-surface)] text-[var(--apex-muted)] hover:text-[var(--apex-text)] text-xs font-semibold transition-colors"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isSubmitting || !correctedMake.trim() || !correctedModel.trim()}
                  className="flex-1 py-2.5 rounded-xl bg-[var(--apex-surface)] text-black text-xs font-bold disabled:opacity-50 transition-all"
                >
                  {isSubmitting ? 'Updating...' : 'Save Correction'}
                </button>
              </div>
            </form>
          )}
        </motion.div>
      </div>
    </AnimatePresence>
  );
};
