// ──────────────────────────────────────────────────
// Golden Leaf Finance — Shared Return for Correction Modal
// Mandatory Reason / Correction Notes popup reused by Credit Manager,
// Branch Manager, and Admin.
// ──────────────────────────────────────────────────

import React, { useState, useEffect } from 'react';
import { createPortal } from 'react-dom';
import { AnimatePresence, motion } from 'framer-motion';
import { RotateCcw, Send, X, AlertCircle } from 'lucide-react';

export interface ReturnForCorrectionModalProps {
  isOpen: boolean;
  title?: string;
  customerName: string;
  applicationId: string;
  targetRoleLabel: string;
  stageLabel?: string;
  initialNotes?: string;
  isSubmitting?: boolean;
  onCancel: () => void;
  onSend: (notes: string) => void;
}

export const ReturnForCorrectionModal: React.FC<ReturnForCorrectionModalProps> = ({
  isOpen,
  title = 'Return for Correction',
  customerName,
  applicationId,
  targetRoleLabel,
  stageLabel,
  initialNotes = '',
  isSubmitting = false,
  onCancel,
  onSend,
}) => {
  const [notes, setNotes] = useState(initialNotes);
  const [error, setError] = useState('');

  useEffect(() => {
    if (isOpen) {
      setNotes(initialNotes || '');
      setError('');
    }
  }, [isOpen, initialNotes]);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = notes.trim();
    if (!trimmed) {
      setError('Reason / Correction Notes is required before sending.');
      return;
    }
    setError('');
    onSend(trimmed);
  };

  if (typeof document === 'undefined') return null;

  return createPortal(
    <AnimatePresence>
      {isOpen && (
        <motion.div
          key="return-correction-backdrop"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          onClick={() => {
            if (!isSubmitting) onCancel();
          }}
          className="fixed inset-0 z-[99999] bg-black/65 backdrop-blur-xs flex items-center justify-center p-4"
        >
          <motion.div
            initial={{ opacity: 0, scale: 0.96, y: 8 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.96, y: 8 }}
            onClick={(e) => e.stopPropagation()}
            className="bg-white rounded-2xl border border-slate-200 shadow-2xl w-full max-w-md overflow-hidden font-body"
          >
            <div className="bg-[#0B1F3A] px-5 py-4 flex items-center justify-between text-white border-b border-white/10">
              <div className="flex items-center gap-2.5 min-w-0">
                <div className="w-8 h-8 rounded-lg bg-amber-500/20 border border-amber-400/40 text-amber-300 flex items-center justify-center shrink-0">
                  <RotateCcw size={15} />
                </div>
                <div className="min-w-0">
                  <h3 className="text-sm font-extrabold uppercase tracking-wide truncate">{title}</h3>
                  <p className="text-[11px] text-slate-300 truncate">
                    {customerName} • <span className="font-mono text-[#F5D061]">{applicationId}</span>
                  </p>
                </div>
              </div>
              <button
                type="button"
                disabled={isSubmitting}
                onClick={onCancel}
                className="p-1.5 rounded-lg text-slate-300 hover:text-white hover:bg-white/10 cursor-pointer"
              >
                <X size={18} />
              </button>
            </div>

            <form onSubmit={handleSubmit} className="p-5 space-y-4 text-xs">
              <div className="p-3 rounded-xl bg-amber-50/90 border border-amber-200 text-amber-900 space-y-1">
                <div className="font-bold">
                  Returning to: <span className="text-[#0B1F3A]">{targetRoleLabel}</span>
                </div>
                {stageLabel && (
                  <div className="text-[11px] text-amber-800">
                    Stage to re-verify: <strong>{stageLabel}</strong>
                  </div>
                )}
              </div>

              <div className="space-y-1.5">
                <label className="block font-bold text-[#0B1F3A]">
                  Reason / Correction Notes <span className="text-rose-600">*</span>
                </label>
                <textarea
                  rows={4}
                  autoFocus
                  value={notes}
                  disabled={isSubmitting}
                  onChange={(e) => {
                    setNotes(e.target.value);
                    if (error) setError('');
                  }}
                  placeholder="Specify what needs correction (shown clearly to the recipient and saved in the audit timeline)..."
                  className="w-full p-3 rounded-xl border border-slate-300 bg-slate-50 focus:bg-white focus:border-[#0B1F3A] outline-none text-xs text-[#0B1F3A]"
                />
                {error && (
                  <p className="text-[11px] font-semibold text-rose-600 flex items-center gap-1">
                    <AlertCircle size={12} /> {error}
                  </p>
                )}
              </div>

              <div className="flex items-center justify-end gap-2.5 pt-2 border-t border-slate-100">
                <button
                  type="button"
                  disabled={isSubmitting}
                  onClick={onCancel}
                  className="px-4 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold cursor-pointer disabled:opacity-50"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isSubmitting || !notes.trim()}
                  className="px-4 py-2 rounded-xl bg-amber-600 hover:bg-amber-700 disabled:bg-slate-300 disabled:text-slate-500 text-white font-bold inline-flex items-center gap-1.5 cursor-pointer disabled:cursor-not-allowed"
                >
                  <Send size={13} />
                  <span>{isSubmitting ? 'Sending...' : 'Send'}</span>
                </button>
              </div>
            </form>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>,
    document.body
  );
};

export default ReturnForCorrectionModal;
