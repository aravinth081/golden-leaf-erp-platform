import React, { useMemo } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { Calendar, Clock, History, CheckCircle2, X, Wallet } from 'lucide-react';
import {
  getBranchCollectionGroups,
  getMonitoredCollections,
  getMonitoredCustomers,
  getMonitoredLoans,
} from '../../../services/monitoringDataService';
import {
  buildLoanBalanceHistory,
  computeLoanTimelineSummary,
} from '../../../utils/collectionLedgerRules';

export interface BalanceHistoryModalTarget {
  customerId: string;
  customerName: string;
  loanId: string;
  groupName?: string;
  centerName?: string;
}

interface BalanceHistoryModalProps {
  target: BalanceHistoryModalTarget | null;
  onClose: () => void;
}

export const BalanceHistoryModal: React.FC<BalanceHistoryModalProps> = ({ target, onClose }) => {
  const details = useMemo(() => {
    if (!target) return null;
    const customers = getMonitoredCustomers(null);
    const loans = getMonitoredLoans(null);
    const collections = getMonitoredCollections(null);
    const groups = getBranchCollectionGroups(null);

    const customer = customers.find((c) => c.id === target.customerId);
    const loan = loans.find(
      (l) => l.id === target.loanId || (target.customerId && l.customerId === target.customerId)
    );
    const group = groups.find(
      (g) =>
        (customer?.groupId && g.id.toLowerCase() === customer.groupId.toLowerCase()) ||
        (target.groupName && g.name.toLowerCase() === target.groupName.toLowerCase())
    );

    const timeline = computeLoanTimelineSummary(loan, customer, group);
    const history = buildLoanBalanceHistory({ loan, customer, collections });
    const emiAmount = Number(loan?.weeklyAmount || group?.installmentAmount || 0);

    return {
      customer,
      loan,
      group,
      timeline,
      history,
      emiAmount,
    };
  }, [target]);

  return (
    <AnimatePresence>
      {target && details && (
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
            aria-label="Close balance history backdrop"
          />

          <motion.div
            initial={{ scale: 0.96, opacity: 0 }}
            animate={{ scale: 1, opacity: 1 }}
            exit={{ scale: 0.96, opacity: 0 }}
            transition={{ duration: 0.15 }}
            onClick={(e) => e.stopPropagation()}
            className="bg-white rounded-2xl border border-[#E5E7EB] w-[min(96vw,780px)] max-h-[90dvh] overflow-hidden shadow-2xl relative z-10 font-body flex flex-col select-text"
          >
            {/* Header */}
            <div className="bg-[#0B1F3A] px-5 py-4 flex items-center justify-between text-white border-b border-[#D4AF37]/30">
              <div className="flex items-center gap-3">
                <div className="w-9 h-9 rounded-xl bg-[#D4AF37]/20 border border-[#D4AF37]/40 flex items-center justify-center text-[#D4AF37]">
                  <History size={18} />
                </div>
                <div>
                  <h3 className="text-sm font-bold uppercase tracking-wide">
                    Balance History &amp; Installment Timeline — {target.customerName}
                  </h3>
                  <p className="text-[11px] text-gray-300">
                    Client: {target.customerId} • Loan: {target.loanId}
                    {target.groupName ? ` • ${target.groupName}` : ''}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={onClose}
                className="w-8 h-8 flex items-center justify-center rounded-lg text-gray-300 hover:text-white hover:bg-white/10 transition-colors cursor-pointer"
              >
                <X size={18} />
              </button>
            </div>

            <div className="p-4 sm:p-5 overflow-y-auto space-y-4 custom-scrollbar">
              {/* Financial Summary Cards */}
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                <div className="p-3 rounded-xl bg-[#F8F9FA] border border-[#E5E7EB]">
                  <span className="text-[10px] font-bold uppercase tracking-wider text-[#64748B] block">
                    Total Payable
                  </span>
                  <span className="text-base font-black text-[#0B1F3A] mt-1 block">
                    ₹{details.history.totalPayable.toLocaleString('en-IN')}
                  </span>
                  {details.emiAmount > 0 && (
                    <span className="text-[10px] text-[#64748B]">
                      EMI: ₹{details.emiAmount.toLocaleString('en-IN')} / {details.timeline.frequency}
                    </span>
                  )}
                </div>

                <div className="p-3 rounded-xl bg-[#ECFDF5] border border-[#A7F3D0]">
                  <span className="text-[10px] font-bold uppercase tracking-wider text-[#059669] block">
                    Total Paid
                  </span>
                  <span className="text-base font-black text-[#059669] mt-1 block">
                    ₹{details.history.totalCollected.toLocaleString('en-IN')}
                  </span>
                  <span className="text-[10px] text-[#059669]/80">
                    {details.history.entries.length} recorded transactions
                  </span>
                </div>

                <div className="p-3 rounded-xl bg-[#EFF6FF] border border-[#BFDBFE]">
                  <span className="text-[10px] font-bold uppercase tracking-wider text-[#2563EB] block">
                    Advance Recorded
                  </span>
                  <span className="text-base font-black text-[#2563EB] mt-1 block">
                    ₹{details.history.totalAdvance.toLocaleString('en-IN')}
                  </span>
                  <span className="text-[10px] text-[#2563EB]/80">
                    {details.loan?.advanceAllocatedForReentry ? 'Re-entry Allocated' : 'Tracked separately'}
                  </span>
                </div>

                <div className="p-3 rounded-xl bg-[#FEF2F2] border border-[#FECACA]">
                  <span className="text-[10px] font-bold uppercase tracking-wider text-[#DC2626] block">
                    Remaining Balance
                  </span>
                  <span className="text-base font-black text-[#DC2626] mt-1 block">
                    ₹{details.history.currentOutstanding.toLocaleString('en-IN')}
                  </span>
                  <span className="text-[10px] text-[#DC2626]/80">
                    Net Balance Outstanding
                  </span>
                </div>
              </div>

              {/* Tenure, Remaining Weeks & Dates Banner */}
              <div className="p-3.5 rounded-xl bg-[#0B1F3A]/5 border border-[#0B1F3A]/15 grid grid-cols-2 sm:grid-cols-5 gap-3 text-xs">
                <div>
                  <span className="text-[10px] font-bold uppercase text-[#64748B] block">
                    Installments Paid
                  </span>
                  <span className="font-bold text-[#0B1F3A] mt-0.5 inline-flex items-center gap-1">
                    <CheckCircle2 size={12} className="text-[#16A37A]" />
                    {details.timeline.paidWeeks} / {details.timeline.totalTenor}
                  </span>
                </div>

                <div>
                  <span className="text-[10px] font-bold uppercase text-[#64748B] block">
                    Remaining Weeks
                  </span>
                  <span className="font-black text-[#D97706] mt-0.5 inline-flex items-center gap-1">
                    <Clock size={12} />
                    {details.timeline.remainingWeeks} Left
                  </span>
                </div>

                <div>
                  <span className="text-[10px] font-bold uppercase text-[#64748B] block">
                    Start Date
                  </span>
                  <span className="font-semibold text-[#0B1F3A] mt-0.5 inline-flex items-center gap-1">
                    <Calendar size={12} className="text-[#64748B]" />
                    {details.timeline.startDateDisplay}
                  </span>
                </div>

                <div>
                  <span className="text-[10px] font-bold uppercase text-[#64748B] block">
                    Next Due Date
                  </span>
                  <span className="font-semibold text-[#2563EB] mt-0.5 block">
                    {details.timeline.nextDueDateDisplay}
                  </span>
                </div>

                <div>
                  <span className="text-[10px] font-bold uppercase text-[#64748B] block">
                    Loan End Date
                  </span>
                  <span className="font-bold text-[#0B1F3A] mt-0.5 block">
                    {details.timeline.expectedEndDateDisplay}
                  </span>
                </div>
              </div>

              {/* Chronological Payment & Balance History */}
              <div className="rounded-xl border border-[#E5E7EB] overflow-hidden">
                <div className="bg-[#F8F9FA] px-4 py-2.5 border-b border-[#E5E7EB] flex items-center justify-between">
                  <span className="text-xs font-bold text-[#0B1F3A] uppercase tracking-wider flex items-center gap-1.5">
                    <Wallet size={13} className="text-[#D4AF37]" />
                    Transaction &amp; Running Balance Ledger
                  </span>
                  <span className="text-[11px] font-semibold text-[#64748B]">
                    Latest First
                  </span>
                </div>

                {details.history.entries.length === 0 ? (
                  <div className="p-8 text-center text-xs text-[#64748B]">
                    No payment collections recorded yet for this loan account.
                  </div>
                ) : (
                  <div className="overflow-x-auto max-h-[280px] overflow-y-auto custom-scrollbar">
                    <table className="w-full text-left text-xs border-collapse">
                      <thead className="bg-slate-50 border-b border-slate-200 sticky top-0">
                        <tr className="text-[10px] font-bold uppercase tracking-wider text-[#64748B]">
                          <th className="py-2.5 px-3">Date / Time</th>
                          <th className="py-2.5 px-3">Transaction Details</th>
                          <th className="py-2.5 px-3">Receipt No</th>
                          <th className="py-2.5 px-3 text-right">Amount Paid</th>
                          <th className="py-2.5 px-3 text-right">Balance After</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-gray-100">
                        {details.history.entries.map((entry) => (
                          <tr key={entry.id} className="hover:bg-blue-50/30">
                            <td className="py-2.5 px-3 whitespace-nowrap">
                              <div className="font-semibold text-[#0B1F3A]">{entry.dateDisplay}</div>
                              <div className="text-[10px] text-[#64748B]">{entry.time}</div>
                            </td>
                            <td className="py-2.5 px-3">
                              <div className="font-semibold text-[#0B1F3A] flex items-center gap-1.5">
                                <span>{entry.title}</span>
                                <span
                                  className={`px-1.5 py-0.5 rounded text-[9px] font-bold uppercase ${
                                    entry.category === 'Advance'
                                      ? 'bg-blue-50 text-blue-700 border border-blue-200'
                                      : entry.category === 'Partial'
                                      ? 'bg-amber-50 text-amber-700 border border-amber-200'
                                      : 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                                  }`}
                                >
                                  {entry.category}
                                </span>
                              </div>
                              <div className="text-[10px] text-[#64748B]">
                                Mode: {entry.paymentMode}
                                {entry.advanceComponent > 0 && entry.regularComponent > 0
                                  ? ` (Regular: ₹${entry.regularComponent.toLocaleString('en-IN')} + Advance: ₹${entry.advanceComponent.toLocaleString('en-IN')})`
                                  : ''}
                              </div>
                            </td>
                            <td className="py-2.5 px-3 font-mono text-[11px] text-blue-700 whitespace-nowrap">
                              {entry.receiptNumber}
                            </td>
                            <td className="py-2.5 px-3 text-right font-bold text-[#16A37A] whitespace-nowrap tabular-nums">
                              ₹{entry.amount.toLocaleString('en-IN')}
                            </td>
                            <td className="py-2.5 px-3 text-right font-bold text-[#0B1F3A] whitespace-nowrap tabular-nums">
                              ₹{entry.runningBalance.toLocaleString('en-IN')}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            </div>

            <div className="px-5 py-3 bg-[#F8F9FA] border-t border-[#E5E7EB] flex justify-end">
              <button
                type="button"
                onClick={onClose}
                className="px-5 py-2 rounded-xl bg-[#0B1F3A] hover:bg-[#15345e] text-white text-xs font-bold cursor-pointer transition-colors"
              >
                Close
              </button>
            </div>
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
};

export default BalanceHistoryModal;
