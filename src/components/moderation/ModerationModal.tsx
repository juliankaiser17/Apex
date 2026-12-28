import React, { useState } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { X, ShieldAlert, UserX, Flag, CheckCircle, AlertTriangle } from 'lucide-react';
import {
  REPORT_REASONS,
  applyBlockLocally,
  blockUserSaved,
  moderationCopy,
  submitReport,
  type ReasonCode,
  type ReportTargetType,
} from '../../features/moderation/moderationData';
import './moderation.css';

interface ModerationModalProps {
  isOpen: boolean;
  targetType: ReportTargetType;
  targetId: string;
  targetUserId: string;
  targetUsername?: string;
  onClose: () => void;
  onActionComplete?: () => void;
  /** D69: the street look; the map leaves it out and stays plain. */
  look?: 'street';
}

type ModerationMode = 'menu' | 'report' | 'block_confirm' | 'success';

/**
 * Report / block sheet. Legal sprint A2: reports and blocks go to the server (features/moderation/moderationData.ts)
 * and "done" is shown only after the server confirmed; a failure keeps the form open with an honest message.
 */
export const ModerationModal: React.FC<ModerationModalProps> = ({
  isOpen,
  targetType,
  targetId,
  targetUserId,
  targetUsername = 'User',
  onClose,
  onActionComplete,
  look
}) => {
  const [mode, setMode] = useState<ModerationMode>('menu');
  const [reportReason, setReportReason] = useState<ReasonCode>('harassment');
  const [reportDetails, setReportDetails] = useState('');
  const [statusMessage, setStatusMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const [errorText, setErrorText] = useState('');

  if (!isOpen) return null;

  const finish = (message: string, after?: () => void) => {
    setStatusMessage(message);
    setMode('success');
    setTimeout(() => {
      // applied after the message: hiding the post first could unmount this sheet (the post hosts it)
      after?.();
      onActionComplete?.();
      handleClose();
    }, 1800);
  };

  const handleReportSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (busy) return;
    setBusy(true);
    setErrorText('');
    const r = await submitReport(targetType, targetId, reportReason, reportDetails);
    setBusy(false);
    if (!r.ok) {
      setErrorText(moderationCopy.failure[r.reason]);
      return;
    }
    finish(r.already ? moderationCopy.alreadyReported : moderationCopy.reported);
  };

  const handleConfirmBlock = async () => {
    if (busy || !targetUserId) return;
    setBusy(true);
    setErrorText('');
    const r = await blockUserSaved(targetUserId, targetUsername, { local: false });
    setBusy(false);
    if (!r.ok) {
      setErrorText(moderationCopy.failure[r.reason]);
      return;
    }
    finish(moderationCopy.blocked(targetUsername), () => applyBlockLocally(targetUserId, targetUsername));
  };

  const handleClose = () => {
    setMode('menu');
    setReportDetails('');
    setErrorText('');
    onClose();
  };

  return (
    <AnimatePresence>
      <div className={`${look ? `mod ${look} ` : ''}fixed inset-0 z-[150] flex items-center justify-center p-4 bg-[var(--apex-bg)] select-none`}>
        <motion.div
          initial={{ opacity: 0, scale: 0.95, y: 12 }}
          animate={{ opacity: 1, scale: 1, y: 0 }}
          exit={{ opacity: 0, scale: 0.95, y: 12 }}
          transition={{ duration: 0.2 }}
          className="mod-win relative w-full max-w-sm bg-[var(--apex-surface)] border border-[var(--apex-line)] rounded-3xl p-5 overflow-hidden text-[var(--apex-text)]"
        >
          {/* Header */}
          <div className="mod-top flex items-center justify-between pb-3 border-b border-[var(--apex-line)]">
            <div className="flex items-center gap-2">
              <ShieldAlert className="mod-shield w-4 h-4 text-red-400" />
              <h3 className="text-sm font-bold text-[var(--apex-text)] tracking-wide">
                {mode === 'report' ? 'Report Content' : mode === 'block_confirm' ? 'Block User' : 'Safety & Moderation'}
              </h3>
            </div>
            <button
              onClick={handleClose}
              className="mod-x w-7 h-7 rounded-full bg-[var(--apex-surface)] hover:bg-[var(--apex-surface)] border border-[var(--apex-line)] flex items-center justify-center text-[var(--apex-muted)] hover:text-[var(--apex-text)] transition-colors"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>

          {/* Body Content */}
          <div className="mod-body py-4">
            {mode === 'menu' && (
              <div className="space-y-2">
                <p className="mod-note text-xs text-[var(--apex-muted)] pb-1">
                  Choose an action for @{targetUsername}:
                </p>

                <button
                  onClick={() => setMode('report')}
                  className="mod-pick w-full p-3.5 rounded-2xl bg-[var(--apex-surface)] hover:bg-[var(--apex-surface)] border border-[var(--apex-line)] flex items-center gap-3 text-left transition-colors"
                >
                  <div className="p-2 rounded-xl bg-[#fff1c2] text-[#8a5a00]">
                    <Flag className="w-4 h-4" />
                  </div>
                  <div>
                    <span className="text-sm font-bold text-[var(--apex-text)] block">Report {targetType}</span>
                    <span className="text-[11px] text-[var(--apex-muted)]">Plates or faces, harassment, unsafe or fake content</span>
                  </div>
                </button>

                <button
                  onClick={() => setMode('block_confirm')}
                  className="mod-pick w-full p-3.5 rounded-2xl bg-red-500/10 hover:bg-red-500/20 border border-red-500/20 flex items-center gap-3 text-left transition-colors"
                >
                  <div className="p-2 rounded-xl bg-red-500/20 text-red-400">
                    <UserX className="w-4 h-4" />
                  </div>
                  <div>
                    <span className="text-sm font-bold text-red-400 block">Block @{targetUsername}</span>
                    <span className="text-[11px] text-red-200/60">No posts, comments, cards or messages between you</span>
                  </div>
                </button>
              </div>
            )}

            {mode === 'report' && (
              <form onSubmit={handleReportSubmit} className="space-y-3">
                <div className="space-y-1">
                  <label className="mod-label text-[11px] font-semibold text-[var(--apex-muted)] uppercase tracking-wider">
                    Reason for Report
                  </label>
                  <select
                    value={reportReason}
                    onChange={(e) => setReportReason(e.target.value as ReasonCode)}
                    data-testid="mod-reason"
                    className="mod-input w-full p-2.5 rounded-xl bg-[var(--apex-surface)] border border-[var(--apex-line)] text-xs text-[var(--apex-text)] focus:outline-none focus:border-red-500"
                  >
                    {REPORT_REASONS.map(r => (
                      <option key={r.code} value={r.code} className="bg-[var(--apex-surface)]">{r.label}</option>
                    ))}
                  </select>
                </div>

                <div className="space-y-1">
                  <label className="mod-label text-[11px] font-semibold text-[var(--apex-muted)] uppercase tracking-wider">
                    Additional Context (Optional)
                  </label>
                  <textarea
                    rows={2}
                    value={reportDetails}
                    onChange={(e) => setReportDetails(e.target.value)}
                    maxLength={1000}
                    data-testid="mod-details"
                    placeholder="Provide additional details..."
                    className="mod-input w-full p-2.5 rounded-xl bg-[var(--apex-surface)] border border-[var(--apex-line)] text-xs text-[var(--apex-text)] placeholder-[var(--apex-muted)] resize-none focus:outline-none focus:border-red-500"
                  />
                </div>

                {errorText && (
                  <p role="alert" data-testid="mod-error" className="mod-error text-[11px] text-red-300 leading-relaxed">{errorText}</p>
                )}
                <div className="mod-btns flex gap-2 pt-2">
                  <button
                    type="button"
                    onClick={() => { setErrorText(''); setMode('menu'); }}
                    className="flex-1 py-2 rounded-xl bg-[var(--apex-surface)] text-[var(--apex-muted)] hover:text-[var(--apex-text)] text-xs font-semibold"
                  >
                    Back
                  </button>
                  <button
                    type="submit"
                    disabled={busy}
                    data-testid="mod-submit"
                    className="flex-1 py-2 rounded-xl bg-[var(--apex-primary)] text-[var(--apex-on-primary)] text-xs font-bold hover:bg-[var(--apex-primary)] disabled:opacity-60"
                  >
                    {busy ? 'Sending…' : errorText ? 'Try again' : 'Submit Report'}
                  </button>
                </div>
              </form>
            )}

            {mode === 'block_confirm' && (
              <div className="space-y-3 text-center">
                <AlertTriangle className="mod-big w-10 h-10 text-[#8a5a00] mx-auto" />
                <h4 className="text-sm font-bold text-[var(--apex-text)]">Block @{targetUsername}?</h4>
                <p className="mod-text text-xs text-[var(--apex-muted)] leading-relaxed max-w-xs mx-auto">
                  {moderationCopy.blockConfirm(targetUsername)}
                </p>
                {errorText && (
                  <p role="alert" data-testid="mod-error" className="mod-error text-[11px] text-red-300 leading-relaxed">{errorText}</p>
                )}

                <div className="mod-btns flex gap-2 pt-3">
                  <button
                    onClick={() => { setErrorText(''); setMode('menu'); }}
                    className="flex-1 py-2.5 rounded-xl bg-[var(--apex-surface)] text-[var(--apex-muted)] hover:text-[var(--apex-text)] text-xs font-semibold"
                  >
                    Cancel
                  </button>
                  <button
                    onClick={handleConfirmBlock}
                    disabled={busy}
                    data-testid="mod-block-confirm"
                    className="flex-1 py-2.5 rounded-xl bg-red-600 hover:bg-red-700 text-[var(--apex-text)] text-xs font-bold disabled:opacity-60"
                  >
                    {busy ? 'Blocking…' : errorText ? 'Try again' : 'Confirm Block'}
                  </button>
                </div>
              </div>
            )}

            {mode === 'success' && (
              <div className="py-6 text-center space-y-2">
                <CheckCircle className="mod-big w-10 h-10 text-[#2e7d4f] mx-auto animate-bounce" />
                <p data-testid="mod-success" className="mod-text text-xs text-[var(--apex-muted)] font-medium px-2 leading-relaxed">
                  {statusMessage}
                </p>
              </div>
            )}
          </div>
        </motion.div>
      </div>
    </AnimatePresence>
  );
};
