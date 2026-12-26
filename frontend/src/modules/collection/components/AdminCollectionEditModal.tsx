import React, { useEffect, useState } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { Calendar, Edit3, RotateCcw, Trash2, X } from 'lucide-react';
import {
  adminDeleteCollectionEntry,
  adminUpdateOrZeroCollection,
} from '../../../utils/collectionAdminActions';
import { normalizeLedgerDateIso } from '../../../utils/collectionLedgerRules';

export interface AdminCollectionEditTarget {
  collectionId: string;
  customerId: string;
  customerName: string;
  loanId: string;
  dueAmount: number;
  collectedAmount: number;
  collectionDate: string;
  remarks?: string;
}

interface AdminCollectionEditModalProps {
  target: AdminCollectionEditTarget | null;
  actorName: string;
  onClose: () => void;
  onSaved: (summary: { zeroed: boolean; deleted?: boolean; amount: number; date: string }) => void;
}

export const AdminCollectionEditModal: React.FC<AdminCollectionEditModalProps> = ({
  target,
  actorName,
  onClose,
  onSaved,
}) => {
  const [amountInput, setAmountInput] = useState('0');
  const [dateInput, setDateInput] = useState('');
  const [remarksInput, setRemarksInput] = useState('');
  const [error, setError] = useState('');
  const [confirmDelete, setConfirmDelete] = useState(false);

  useEffect(() => {
    if (!target) return;
    setAmountInput(String(target.collectedAmount ?? 0));
    setDateInput(normalizeLedgerDateIso(target.collectionDate) || target.collectionDate || '');
    setRemarksInput(target.remarks || '');
    setError('');
    setConfirmDelete(false);
  }, [target]);

  const handleDeleteEntry = () => {
    if (!target) return;
    if (!confirmDelete) {
      setConfirmDelete(true);
      return;
    }
    adminDeleteCollectionEntry({
      collectionId: target.collectionId,
      loanId: target.loanId,
      customerId: target.customerId,
      remarks: remarksInput.trim() || `Removed duplicate/premature entry by ${actorName}`,
      actorName,
    });
    onSaved({
      zeroed: true,
      deleted: true,
      amount: 0,
      date: dateInput.trim() || target.collectionDate,
    });
    onClose();
  };

  const handleSave = (forceZero = false) => {
    if (!target) return;
    const nextAmt = forceZero ? 0 : Math.round(Number(amountInput));
    if (!Number.isFinite(nextAmt) || nextAmt < 0) {
      setError('Enter a valid non-negative amount (₹0 or above).');
      return;
    }
    const cleanDate = dateInput.trim() || target.collectionDate;
    adminUpdateOrZeroCollection({
      collectionId: target.collectionId,
      loanId: target.loanId,
      customerId: target.customerId,
      newCollectedAmount: nextAmt,
      newDate: cleanDate,
      dueAmount: target.dueAmount,
      remarks: forceZero
        ? `Zeroed by ${actorName}${remarksInput.trim() ? `: ${remarksInput.trim()}` : ''}`
        : remarksInput.trim() || `Edited by ${actorName}`,
      actorName,
    });
    onSaved({ zeroed: nextAmt === 0, amount: nextAmt, date: cleanDate });
    onClose();
  };

  return (
    <AnimatePresence>
      {target && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 select-none"
          role="dialog"
          aria-modal="true"
        >
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.15 }}
            onClick={onClose}
            className="fixed inset-0 bg-black/60 backdrop-blur-xs cursor-pointer"
          />

          <motion.div
            initial={{ scale: 0.96, opacity: 0 }}
            animate={{ scale: 1, opacity: 1 }}
            exit={{ scale: 0.96, opacity: 0 }}
            transition={{ duration: 0.15 }}
            onClick={(e) => e.stopPropagation()}
            className="bg-white rounded-2xl border border-[#E5E7EB] w-[min(94vw,460px)] max-h-[92dvh] flex flex-col overflow-hidden shadow-2xl relative z-10 font-body select-text"
          >
            <div className="bg-[#0B1F3A] px-4 sm:px-5 py-3.5 sm:py-4 flex items-center justify-between gap-2 shrink-0 text-white border-b border-[#D4AF37]/30">
              <div className="flex items-center gap-2.5">
                <Edit3 size={17} className="text-[#D4AF37]" />
                <div>
                  <h3 className="text-sm font-bold uppercase tracking-wide">
                    Admin Edit / Zero Collection
                  </h3>
                  <p className="text-[11px] text-gray-300">
                    {target.customerName} ({target.customerId}) • {target.loanId}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={onClose}
                className="w-8 h-8 flex items-center justify-center rounded-lg text-gray-300 hover:text-white hover:bg-white/10"
              >
                <X size={18} />
              </button>
            </div>

            <div className="p-4 sm:p-5 space-y-4 text-xs overflow-y-auto custom-scrollbar overscroll-contain flex-1">
              <div className="p-3 rounded-xl bg-[#F8F9FA] border border-[#E5E7EB] flex items-center justify-between">
                <div>
                  <span className="text-[10px] font-bold uppercase text-[#64748B] block">
                    Scheduled Due
                  </span>
                  <strong className="text-sm text-[#0B1F3A]">
                    ₹{target.dueAmount.toLocaleString('en-IN')}
                  </strong>
                </div>
                <div className="text-right">
                  <span className="text-[10px] font-bold uppercase text-[#64748B] block">
                    Current Recorded
                  </span>
                  <strong className="text-sm text-[#16A37A]">
                    ₹{target.collectedAmount.toLocaleString('en-IN')}
                  </strong>
                </div>
              </div>

              <div>
                <label className="text-xs font-bold text-[#0B1F3A] uppercase tracking-wide block mb-1.5">
                  Corrected Collection Amount (₹)
                </label>
                <input
                  type="number"
                  min="0"
                  step="1"
                  value={amountInput}
                  onChange={(e) => {
                    setAmountInput(e.target.value);
                    if (error) setError('');
                  }}
                  className="w-full px-3.5 py-2.5 rounded-xl border border-[#E5E7EB] text-sm font-bold text-[#0B1F3A] focus:outline-none focus:border-[#D4AF37]"
                />
              </div>

              <div>
                <label className="text-xs font-bold text-[#0B1F3A] uppercase tracking-wide flex items-center gap-1.5 mb-1.5">
                  <Calendar size={12} className="text-[#D4AF37]" />
                  <span>Collection Date</span>
                </label>
                <input
                  type="date"
                  value={dateInput}
                  onChange={(e) => setDateInput(e.target.value)}
                  className="w-full px-3.5 py-2.5 rounded-xl border border-[#E5E7EB] text-xs font-semibold text-[#0B1F3A] focus:outline-none focus:border-[#D4AF37]"
                />
              </div>

              <div>
                <label className="text-xs font-bold text-[#0B1F3A] uppercase tracking-wide block mb-1.5">
                  Admin Adjustment Note
                </label>
                <input
                  type="text"
                  value={remarksInput}
                  onChange={(e) => setRemarksInput(e.target.value)}
                  placeholder="Reason for correction or zero reset..."
                  className="w-full px-3.5 py-2.5 rounded-xl border border-[#E5E7EB] text-xs text-[#0B1F3A] focus:outline-none focus:border-[#D4AF37]"
                />
              </div>

              {error && <p className="text-xs text-[#DC2626] font-semibold">{error}</p>}

              <div className="flex flex-wrap gap-2.5 pt-2">
                <button
                  type="button"
                  onClick={() => handleSave(true)}
                  className="flex-1 min-w-[125px] py-2.5 px-3 rounded-xl bg-amber-50 hover:bg-amber-100 text-amber-800 border border-amber-200 font-bold text-xs inline-flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  <RotateCcw size={13} />
                  <span>Reset to ₹0</span>
                </button>
                <button
                  type="button"
                  onClick={handleDeleteEntry}
                  className={`flex-1 min-w-[125px] py-2.5 px-3 rounded-xl border font-bold text-xs inline-flex items-center justify-center gap-1.5 cursor-pointer transition-colors ${
                    confirmDelete
                      ? 'bg-rose-600 hover:bg-rose-700 text-white border-rose-700'
                      : 'bg-rose-50 hover:bg-rose-100 text-rose-700 border-rose-200'
                  }`}
                >
                  <Trash2 size={13} />
                  <span>{confirmDelete ? 'Confirm Delete' : 'Remove Entry'}</span>
                </button>
                <button
                  type="button"
                  onClick={() => handleSave(false)}
                  className="w-full py-2.5 px-3 rounded-xl bg-[#0B1F3A] hover:bg-[#15345e] text-white font-bold text-xs cursor-pointer"
                >
                  Save Correction
                </button>
              </div>
            </div>
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
};

export default AdminCollectionEditModal;
