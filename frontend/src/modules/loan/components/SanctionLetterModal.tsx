// ──────────────────────────────────────────────────
// Golden Leaf Finance — Sanction Letter Modal Dialog
// ──────────────────────────────────────────────────

import React, { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { motion, AnimatePresence } from 'framer-motion';
import { X, FileText, Pencil, Check } from 'lucide-react';
import { SanctionLetterViewer } from './SanctionLetterViewer';
import { type SanctionLetterRecord } from '../../../types/sanctionLetter.types';

interface SanctionLetterModalProps {
  isOpen: boolean;
  onClose: () => void;
  loanData?: Partial<SanctionLetterRecord>;
}

export const SanctionLetterModal: React.FC<SanctionLetterModalProps> = ({
  isOpen,
  onClose,
  loanData,
}) => {
  const [isManualEditing, setIsManualEditing] = useState(false);
  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, onClose]);

  if (!isOpen || typeof document === 'undefined') return null;

  return createPortal(
    <AnimatePresence>
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Official Sanction Letter Modal"
        onClick={onClose}
        className="fixed inset-0 z-[100] overflow-y-auto bg-slate-950/65 backdrop-blur-sm flex items-center justify-center p-2 sm:p-4 print:p-0 print:bg-white print:static print:z-auto"
      >
        <motion.div
          onClick={(e) => e.stopPropagation()}
          initial={{ opacity: 0, scale: 0.98, y: 10 }}
          animate={{ opacity: 1, scale: 1, y: 0 }}
          exit={{ opacity: 0, scale: 0.98, y: 10 }}
          className="relative bg-slate-50 rounded-3xl w-full max-w-6xl shadow-2xl border border-slate-200/90 overflow-hidden max-h-[96dvh] flex flex-col print:max-h-none print:shadow-none print:rounded-none print:border-none print:bg-white"
        >
          {/* Modal Header */}
          <div className="print:hidden px-5 sm:px-6 py-4 bg-gradient-to-r from-[#0B1F3A] via-[#12294A] to-[#19355E] border-b-2 border-[#D4AF37]/75 flex items-center justify-between gap-3 shrink-0">
            <div className="flex items-center gap-3 min-w-0">
              <div className="w-9 h-9 rounded-xl bg-white/10 border border-[#D4AF37]/40 text-[#F5D061] flex items-center justify-center shrink-0">
                <FileText size={18} />
              </div>
              <div className="min-w-0">
                <h2 className="text-sm sm:text-base font-bold text-white uppercase tracking-wider font-display truncate">
                  Official Sanction Letter &amp; Terms Agreement
                </h2>
                <p className="text-[11px] text-slate-300 font-sans truncate">
                  Schedule of Charges (MID) • Essential Legal Covenants • Information Technology Act, 2000
                </p>
              </div>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => setIsManualEditing((prev) => !prev)}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-bold transition-colors cursor-pointer ${
                  isManualEditing
                    ? 'bg-emerald-500 text-white hover:bg-emerald-600'
                    : 'bg-white/10 text-[#F5D061] border border-[#D4AF37]/40 hover:bg-white/20'
                }`}
              >
                {isManualEditing ? <Check size={14} /> : <Pencil size={14} />}
                <span>{isManualEditing ? 'Done Editing' : 'Edit Letter'}</span>
              </button>
              <button
                type="button"
                onClick={onClose}
                className="p-2 rounded-xl bg-white/10 hover:bg-white/20 text-white transition-colors cursor-pointer shrink-0"
                title="Close (Esc)"
              >
                <X size={18} />
              </button>
            </div>
          </div>

          {/* Modal Body */}
          <div
            className={`p-4 sm:p-6 overflow-y-auto grow print:p-0 print:overflow-visible ${
              isManualEditing ? 'ring-2 ring-inset ring-[#D4AF37]/60 bg-amber-50/10' : ''
            }`}
            contentEditable={isManualEditing}
            suppressContentEditableWarning
          >
            <SanctionLetterViewer
              initialData={loanData}
              isModal={true}
              onClose={onClose}
            />
          </div>
        </motion.div>
      </div>
    </AnimatePresence>,
    document.body
  );
};
