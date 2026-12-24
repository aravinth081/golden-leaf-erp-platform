// ──────────────────────────────────────────────────
// Golden Leaf Finance — Loan Against Fixed Deposit (LAFD) Lien Modal
// Hard-Locks Deposit up to 75-90% at FD Rate + 2.0% (Section 6 & Tab 5)
// ──────────────────────────────────────────────────

import React, { useState, useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import { X, Lock, ShieldCheck, AlertCircle } from 'lucide-react';
import type { FixedDeposit } from '../../../types/fd.types';
import { formatINR } from '../../../utils/fdCalculations';
import { parseEditableNumber, toNumericValue } from '../../../utils/numericInput';
import { markFDLien, removeFDLien } from '../../../services/fdService';

interface LAFDLienModalProps {
  fd: FixedDeposit;
  onClose: () => void;
  onSuccess: (updatedFD: FixedDeposit) => void;
}

export const LAFDLienModal: React.FC<LAFDLienModalProps> = ({
  fd,
  onClose,
  onSuccess,
}) => {
  const isCurrentlyLiened = fd.status === 'Lien Marked';

  const maxLoanAmount = Math.round(fd.principal * 0.90); // 90% limit
  const defaultLoanAmount = Math.round(fd.principal * 0.75); // 75% default
  const [loanAmount, setLoanAmount] = useState<number | ''>(defaultLoanAmount);
  const [reason, setReason] = useState<string>('Urgent liquidity against Fixed Deposit collateral');
  const [loanRefNo, setLoanRefNo] = useState<string>(`LAFD-${Date.now().toString().slice(-6)}`);
  const [loading, setLoading] = useState<boolean>(false);

  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  useEffect(() => {
    const originalOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        onCloseRef.current();
      }
    };
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.body.style.overflow = originalOverflow;
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, []);

  const loanRate = fd.effectiveRate + 2.0;

  const handleMarkLien = async () => {
    const numericLoanAmount = toNumericValue(loanAmount);
    if (numericLoanAmount <= 0 || numericLoanAmount > maxLoanAmount) {
      alert(`Loan amount must be between ₹1,000 and ₹${maxLoanAmount.toLocaleString('en-IN')}`);
      return;
    }

    try {
      setLoading(true);
      const updated = await markFDLien(fd.id, {
        loanAmount: numericLoanAmount,
        reason,
        loanReferenceNo: loanRefNo,
      });
      onSuccess(updated);
    } catch (err: any) {
      alert(`Failed to mark lien: ${err.message}`);
    } finally {
      setLoading(false);
    }
  };

  const handleRemoveLien = async () => {
    if (!window.confirm('Confirm that the linked loan has been settled in full and remove the lien?')) {
      return;
    }

    try {
      setLoading(true);
      const updated = await removeFDLien(fd.id);
      onSuccess(updated);
    } catch (err: any) {
      alert(`Failed to remove lien: ${err.message}`);
    } finally {
      setLoading(false);
    }
  };

  const modalContent = (
    <div
      className="fixed inset-0 z-[9999] flex items-center justify-center p-3 sm:p-5 bg-slate-950/65 backdrop-blur-sm overflow-y-auto"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label={isCurrentlyLiened ? 'Manage Active Loan Lien' : 'Mark Loan-Against-FD (LAFD) Lien'}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="bg-white rounded-2xl shadow-[0_28px_70px_-15px_rgba(11,31,58,0.5)] max-w-xl w-full max-h-[92dvh] flex flex-col overflow-hidden border border-slate-900/15 my-auto animate-fade-in"
      >
        {/* Executive Header */}
        <div className="bg-gradient-to-r from-[#0B1F3A] via-[#12294A] to-[#19355E] text-white border-b-2 border-[#D4AF37]/75 px-5 sm:px-6 py-4 flex items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-9 h-9 rounded-lg bg-[#D4AF37]/15 border border-[#D4AF37]/40 flex items-center justify-center shrink-0">
              <Lock size={17} className="text-[#F5D061]" />
            </div>
            <div className="min-w-0">
              <h2 className="font-display font-bold text-sm sm:text-base text-white tracking-normal truncate">
                {isCurrentlyLiened ? 'Manage Active Loan Lien' : 'Mark Loan-Against-FD (LAFD) Lien'}
              </h2>
              <p className="text-[11px] text-slate-300 mt-0.5 truncate">
                <span className="font-manrope font-semibold text-[#F5D061] tabular-nums">{fd.fdNumber}</span> · {fd.investorName}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close LAFD Lien Modal"
            className="p-1.5 h-9 w-9 rounded-lg text-slate-300 hover:text-white hover:bg-white/10 transition-colors cursor-pointer flex items-center justify-center shrink-0"
          >
            <X size={18} />
          </button>
        </div>

        {/* Body */}
        <div className="p-5 sm:p-6 overflow-y-auto space-y-4 flex-1 text-xs custom-scrollbar">
          {/* Status info */}
          {isCurrentlyLiened ? (
            <div className="p-4 rounded-xl bg-rose-50/90 border border-rose-200 text-rose-900 space-y-2">
              <div className="flex items-center gap-2 font-bold text-xs uppercase tracking-wider">
                <AlertCircle size={15} className="text-rose-700 shrink-0" />
                <span>Active Lien Hard-Locked</span>
              </div>
              <p className="leading-relaxed text-rose-800">
                This Fixed Deposit is currently pledged under Loan Reference{' '}
                <strong className="font-manrope font-bold text-rose-950 tabular-nums">{fd.lienDetails?.loanReferenceNo}</strong> for an active loan of{' '}
                <strong className="font-manrope font-bold text-rose-950 tabular-nums">{formatINR(fd.lienDetails?.loanAmount)}</strong>.
              </p>
              <p className="text-[11px] text-rose-700">
                Premature withdrawal and maturity payouts remain locked until the loan is closed.
              </p>
            </div>
          ) : (
            <div className="p-4 rounded-xl bg-[#FAF8F3] border border-[#E6D5A7] space-y-2">
              <p className="font-bold uppercase tracking-wider text-[#7A5A0B] text-[11px]">
                LAFD Lending Policy
              </p>
              <ul className="list-disc pl-4 space-y-1 text-xs text-slate-600">
                <li>
                  Eligible Loan Limit: <strong className="text-[#0B1F3A]">75% to 90%</strong> of Principal (
                  <span className="font-manrope font-semibold text-[#0B1F3A] tabular-nums">{formatINR(maxLoanAmount)}</span> max)
                </li>
                <li>
                  Interest Charged: <strong className="font-manrope text-[#0B1F3A] tabular-nums">FD Rate + 2.00% = {loanRate.toFixed(2)}% p.a.</strong>
                </li>
                <li>Customer avoids breaking deposit and continues earning full FD interest</li>
              </ul>
            </div>
          )}

          {!isCurrentlyLiened ? (
            <div className="space-y-4">
              <div>
                <label className="block text-[11px] text-slate-600 font-bold uppercase tracking-wider mb-1.5">
                  Sanctioned Loan Amount (Rs.) *
                </label>
                <div className="relative flex items-center">
                  <span className="absolute left-3.5 text-sm font-bold text-slate-500">₹</span>
                  <input
                    type="number"
                    max={maxLoanAmount}
                    min="5000"
                    step="5000"
                    value={loanAmount}
                    onChange={(e) => setLoanAmount(parseEditableNumber(e.target.value))}
                    className="w-full pl-8 pr-4 py-2.5 rounded-xl border border-slate-200/90 text-base font-manrope font-bold text-[#0B1F3A] tabular-nums outline-none focus:border-[#D4AF37] focus:ring-2 focus:ring-[#D4AF37]/15 transition-all"
                    required
                  />
                </div>
                <span className="text-[11px] text-slate-500 mt-1.5 block font-manrope tabular-nums">
                  Maximum permitted: <strong className="text-[#0B1F3A]">{formatINR(maxLoanAmount)}</strong> (90% of {formatINR(fd.principal)})
                </span>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <div>
                  <label className="block text-[11px] text-slate-600 font-bold uppercase tracking-wider mb-1.5">
                    Loan Reference No *
                  </label>
                  <input
                    type="text"
                    value={loanRefNo}
                    onChange={(e) => setLoanRefNo(e.target.value)}
                    className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200/90 font-manrope text-xs font-bold text-[#0B1F3A] tabular-nums outline-none focus:border-[#D4AF37] focus:ring-2 focus:ring-[#D4AF37]/15 transition-all"
                    required
                  />
                </div>
                <div>
                  <label className="block text-[11px] text-slate-600 font-bold uppercase tracking-wider mb-1.5">
                    Loan Interest Rate
                  </label>
                  <input
                    type="text"
                    disabled
                    value={`${loanRate.toFixed(2)}% p.a. (FD + 2.0%)`}
                    className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200/90 bg-slate-50 font-manrope font-bold text-emerald-700 text-xs tabular-nums"
                  />
                </div>
              </div>

              <div>
                <label className="block text-[11px] text-slate-600 font-bold uppercase tracking-wider mb-1.5">
                  Purpose / Loan Details
                </label>
                <textarea
                  rows={2}
                  value={reason}
                  onChange={(e) => setReason(e.target.value)}
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200/90 text-xs text-[#0B1F3A] outline-none resize-none focus:border-[#D4AF37] focus:ring-2 focus:ring-[#D4AF37]/15 transition-all"
                />
              </div>
            </div>
          ) : (
            <div className="bg-white border border-slate-200/90 rounded-2xl divide-y divide-slate-100 px-4 shadow-2xs">
              <div className="py-3 flex justify-between items-center">
                <span className="text-slate-500 font-medium">Sanctioned Loan Amount</span>
                <span className="font-manrope font-bold text-[13px] text-[#0B1F3A] tabular-nums">
                  {formatINR(fd.lienDetails?.loanAmount)}
                </span>
              </div>
              <div className="py-3 flex justify-between items-center">
                <span className="text-slate-500 font-medium">Loan Interest Rate</span>
                <span className="font-manrope font-bold text-[13px] text-emerald-700 tabular-nums">
                  {fd.lienDetails?.loanInterestRate.toFixed(2)}% p.a.
                </span>
              </div>
              <div className="py-3 flex justify-between items-center">
                <span className="text-slate-500 font-medium">Lien Date</span>
                <span className="font-manrope font-semibold text-[#0B1F3A] tabular-nums">
                  {new Date(fd.lienDetails?.lienMarkedDate || '').toLocaleDateString('en-IN')}
                </span>
              </div>
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="px-5 sm:px-6 py-3.5 bg-slate-50 border-t border-slate-200/90 flex items-center justify-between gap-3 shrink-0">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 rounded-xl bg-white border border-slate-200/90 hover:bg-slate-100 text-slate-700 text-xs font-semibold transition-colors cursor-pointer"
          >
            Close
          </button>

          {isCurrentlyLiened ? (
            <button
              type="button"
              onClick={handleRemoveLien}
              disabled={loading}
              className="px-5 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-semibold text-xs shadow-sm transition-colors disabled:opacity-50 inline-flex items-center gap-1.5 cursor-pointer"
            >
              <ShieldCheck size={14} />
              <span>{loading ? 'Releasing Lien...' : 'Release Lien (Loan Closed)'}</span>
            </button>
          ) : (
            <button
              type="button"
              onClick={handleMarkLien}
              disabled={loading}
              className="px-5 py-2.5 rounded-xl bg-[#0B1F3A] hover:bg-[#15345E] text-white border border-[#D4AF37]/50 font-semibold text-xs shadow-sm transition-colors disabled:opacity-50 inline-flex items-center gap-1.5 cursor-pointer"
            >
              <Lock size={13} className="text-[#D4AF37]" />
              <span>{loading ? 'Locking FD...' : 'Mark Lien / Issue LAFD'}</span>
            </button>
          )}
        </div>
      </div>
    </div>
  );

  return typeof document !== 'undefined' ? createPortal(modalContent, document.body) : modalContent;
};
