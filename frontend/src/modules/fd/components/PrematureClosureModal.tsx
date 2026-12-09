// ──────────────────────────────────────────────────
// Golden Leaf Finance — Premature Closure & Partial Withdrawal Simulator
// RBI-Compliant Automated Settlement Formula (Section 6 & Tab 5)
// ──────────────────────────────────────────────────

import React, { useState, useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import { X, AlertTriangle, Calculator, CheckCircle } from 'lucide-react';
import type { FixedDeposit } from '../../../types/fd.types';
import {
  computePrematureClosure,
  getDaysBetweenDates,
  formatINR,
  getBaseRateForDays,
} from '../../../utils/fdCalculations';
import { executePrematureClosure } from '../../../services/fdService';

interface PrematureClosureModalProps {
  fd: FixedDeposit;
  onClose: () => void;
  onSuccess: (updatedFD: FixedDeposit) => void;
}

export const PrematureClosureModal: React.FC<PrematureClosureModalProps> = ({
  fd,
  onClose,
  onSuccess,
}) => {
  const [penaltyPercent, setPenaltyPercent] = useState<number>(1.0); // Standard 1.0% penalty
  const [closureDate, setClosureDate] = useState<string>(new Date().toISOString().split('T')[0]);
  const [surrenderedBond, setSurrenderedBond] = useState<boolean>(true);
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

  // Compute actual days run
  const actualRunDays = Math.max(1, getDaysBetweenDates(fd.valueDate, closureDate));
  const baseRateForActualDays = getBaseRateForDays(actualRunDays);

  // Estimate monthly interest already paid out till today
  const monthsElapsed = Math.floor(actualRunDays / 30);
  const totalMonthlyInterestPaid =
    fd.scheme === 'non-cumulative'
      ? Math.round(monthsElapsed * fd.periodicPayoutAmount)
      : 0;

  const result = computePrematureClosure({
    principal: fd.principal,
    actualRunDays,
    baseRateForActualDays,
    penaltyDeductionPercent: penaltyPercent,
    totalMonthlyInterestPaid,
    taxDeclaration: fd.tdsStatus,
  });

  const handleExecute = async () => {
    if (!surrenderedBond) {
      alert('Physical FD Bond Certificate surrender must be confirmed prior to payout.');
      return;
    }

    try {
      setLoading(true);
      const updated = await executePrematureClosure(
        fd.id,
        {
          isPreclosed: true,
          requestedDate: closureDate,
          effectiveRunDays: actualRunDays,
          originalRate: fd.effectiveRate,
          penaltyRatePercent: penaltyPercent,
          recalculatedRate: result.penaltyRate,
          recalculatedInterest: result.recalculatedInterest,
          totalMonthlyInterestPaid,
          tdsDeducted: result.applicableTDS,
          netRefundablePayout: result.netRefundablePayout,
        },
        'admin'
      );
      onSuccess(updated);
    } catch (err: any) {
      alert(`Closure failed: ${err.message}`);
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
      aria-label="Premature Closure & Settlement Simulator"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="bg-white rounded-2xl shadow-[0_28px_70px_-15px_rgba(11,31,58,0.5)] max-w-2xl w-full max-h-[92dvh] flex flex-col overflow-hidden border border-slate-900/15 my-auto animate-fade-in"
      >
        {/* Executive Header */}
        <div className="bg-gradient-to-r from-[#0B1F3A] via-[#12294A] to-[#19355E] text-white border-b-2 border-[#D4AF37]/75 px-5 sm:px-6 py-4 flex items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-9 h-9 rounded-lg bg-rose-500/20 border border-rose-400/40 flex items-center justify-center shrink-0">
              <AlertTriangle size={18} className="text-amber-300" />
            </div>
            <div className="min-w-0">
              <h2 className="font-display font-bold text-sm sm:text-base text-white tracking-normal truncate">
                Premature Closure &amp; Settlement Simulator
              </h2>
              <p className="text-[11px] text-slate-300 mt-0.5 truncate">
                <span className="font-manrope font-semibold text-[#F5D061] tabular-nums">{fd.fdNumber}</span> · {fd.investorName} · {fd.branchName}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close Premature Closure Simulator"
            className="p-1.5 h-9 w-9 rounded-lg text-slate-300 hover:text-white hover:bg-white/10 transition-colors cursor-pointer flex items-center justify-center shrink-0"
          >
            <X size={18} />
          </button>
        </div>

        {/* Simulator Body */}
        <div className="p-5 sm:p-6 overflow-y-auto space-y-5 flex-1 text-xs custom-scrollbar">
          {/* Policy Formula Strip */}
          <div className="px-4 py-3 rounded-xl bg-slate-50 border border-slate-200/90 flex items-start gap-2.5">
            <Calculator size={15} className="text-[#9A7209] shrink-0 mt-0.5" />
            <div className="min-w-0">
              <p className="text-[11px] font-bold text-[#0B1F3A] uppercase tracking-wider">
                Automated Settlement Formula
              </p>
              <p className="text-[11.5px] text-slate-600 mt-0.5 leading-relaxed">
                Net Refundable = Principal + Recalculated Interest (at penalty rate) &minus; Prior Interest Paid &minus; TDS
              </p>
            </div>
          </div>

          {/* Input Controls */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-[11px] text-slate-600 font-bold uppercase tracking-wider mb-1.5">
                Requested Closure Date
              </label>
              <input
                type="date"
                value={closureDate}
                onChange={(e) => setClosureDate(e.target.value)}
                className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200/90 font-manrope font-semibold text-[13px] text-[#0B1F3A] tabular-nums outline-none focus:border-[#D4AF37] focus:ring-2 focus:ring-[#D4AF37]/15 transition-all"
              />
              <span className="text-[11px] text-slate-500 mt-1.5 block font-manrope tabular-nums">
                Actual Run Days: <strong className="text-[#0B1F3A]">{actualRunDays} days</strong> ({monthsElapsed} mo elapsed)
              </span>
            </div>

            <div>
              <label className="block text-[11px] text-slate-600 font-bold uppercase tracking-wider mb-1.5">
                Premature Penalty Reduction
              </label>
              <select
                value={penaltyPercent}
                onChange={(e) => setPenaltyPercent(Number(e.target.value))}
                className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200/90 font-manrope font-semibold text-[13px] text-[#0B1F3A] tabular-nums bg-white outline-none focus:border-[#D4AF37] focus:ring-2 focus:ring-[#D4AF37]/15 transition-all cursor-pointer"
              >
                <option value={1.0}>1.00% Lower than Slab Rate</option>
                <option value={1.5}>1.50% Lower than Slab Rate</option>
                <option value={2.0}>2.00% Lower than Slab Rate</option>
              </select>
              <span className="text-[11px] text-slate-500 mt-1.5 block font-manrope tabular-nums">
                Contracted {fd.effectiveRate.toFixed(2)}% &rarr; Penalty <strong className="text-[#0B1F3A]">{result.penaltyRate.toFixed(2)}% p.a.</strong>
              </span>
            </div>
          </div>

          {/* Step-by-Step Breakdown Ledger */}
          <div className="bg-white border border-slate-200/90 rounded-2xl overflow-hidden shadow-2xs">
            <div className="px-4 py-2.5 bg-[#FAF8F3] border-b border-slate-200/90">
              <h4 className="font-bold text-[#7A5A0B] uppercase tracking-wider text-[11px]">
                Settlement Calculation Breakdown
              </h4>
            </div>

            <div className="divide-y divide-slate-100 px-4">
              <div className="py-3 flex items-center justify-between text-xs">
                <span className="text-slate-600 font-medium">Original Deposited Principal</span>
                <span className="font-manrope font-bold text-[13px] text-[#0B1F3A] tabular-nums">
                  {formatINR(fd.principal)}
                </span>
              </div>

              <div className="py-3 flex items-center justify-between text-xs">
                <span className="text-slate-600 font-medium">
                  + Recalculated Interest ({actualRunDays} days @ {result.penaltyRate.toFixed(2)}%)
                </span>
                <span className="font-manrope font-bold text-[13px] text-emerald-700 tabular-nums">
                  + {formatINR(result.recalculatedInterest)}
                </span>
              </div>

              {fd.scheme === 'non-cumulative' && (
                <div className="py-3 flex items-center justify-between text-xs">
                  <span className="text-slate-600 font-medium">
                    &minus; Prior Interest Already Paid Out ({monthsElapsed} payouts)
                  </span>
                  <span className="font-manrope font-bold text-[13px] text-rose-700 tabular-nums">
                    &minus; {formatINR(totalMonthlyInterestPaid)}
                  </span>
                </div>
              )}

              <div className="py-3 flex items-center justify-between text-xs">
                <span className="text-slate-600 font-medium">&minus; Applicable TDS Deductions</span>
                <span className="font-manrope font-bold text-[13px] text-rose-700 tabular-nums">
                  &minus; {formatINR(result.applicableTDS)}
                </span>
              </div>
            </div>

            <div className="bg-[#FAF8F3] border-t border-[#D4AF37]/40 px-4 py-3.5 flex items-center justify-between gap-3">
              <div>
                <span className="text-xs font-bold uppercase tracking-wider text-[#0B1F3A]">
                  Net Refundable Payout
                </span>
                <p className="text-[11px] text-slate-500 mt-0.5">
                  Credit to registered depositor bank account
                </p>
              </div>
              <span className="text-2xl font-manrope font-extrabold text-[#0B1F3A] tracking-tight tabular-nums">
                {formatINR(result.netRefundablePayout)}
              </span>
            </div>
          </div>

          {/* Compliance Checkbox */}
          <label className="bg-[#FAF8F3] border border-[#E6D5A7] hover:border-[#D4AF37] rounded-xl p-3.5 flex items-start gap-2.5 cursor-pointer text-xs transition-colors">
            <input
              type="checkbox"
              checked={surrenderedBond}
              onChange={(e) => setSurrenderedBond(e.target.checked)}
              className="w-4 h-4 mt-0.5 accent-[#0B1F3A] rounded cursor-pointer"
            />
            <span className="font-semibold text-[#0B1F3A] leading-relaxed">
              Original physical Fixed Deposit Bond Certificate surrendered &amp; signed closure request verified.
            </span>
          </label>
        </div>

        {/* Footer */}
        <div className="px-5 sm:px-6 py-3.5 bg-slate-50 border-t border-slate-200/90 flex items-center justify-between gap-3 shrink-0">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 rounded-xl bg-white border border-slate-200/90 hover:bg-slate-100 text-slate-700 text-xs font-semibold transition-colors cursor-pointer"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={handleExecute}
            disabled={loading || !surrenderedBond}
            className="px-5 py-2.5 rounded-xl bg-rose-700 hover:bg-rose-800 text-white font-semibold text-xs shadow-sm transition-colors disabled:opacity-50 inline-flex items-center gap-1.5 cursor-pointer"
          >
            <CheckCircle size={14} />
            <span>{loading ? 'Processing Pre-Closure...' : 'Authorize Pre-Closure & Release Refund'}</span>
          </button>
        </div>
      </div>
    </div>
  );

  return typeof document !== 'undefined' ? createPortal(modalContent, document.body) : modalContent;
};
