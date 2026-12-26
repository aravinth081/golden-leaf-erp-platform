// ──────────────────────────────────────────────────
// Golden Leaf Finance — HR Gold Loan Customer Cross-Verification View
// Strictly Customer & Nominee Details + Cross-Verification
// Zero Gold Rates, Vault Locations, Weights, Sanctions, or Redemptions
// ──────────────────────────────────────────────────

import React, { useEffect, useMemo, useState } from 'react';
import {
  Search,
  Eye,
  ShieldCheck,
  MapPin,
  Phone,
  RotateCcw,
  MessageSquare,
  AlertTriangle,
  UserCheck,
} from 'lucide-react';
import { useAuthStore, useUIStore } from '../../../store';
import { BranchSwitchPill } from '../../../components/layout/BranchSwitchPill';
import {
  getHRGoldLoanCustomers,
  HR_CROSS_VERIFICATION_EVENT,
  isBranchAuthorizedForActor,
  syncHRCrossVerificationsFromCloud,
} from '../../../services/hrCrossVerificationService';
import { getStoredBranches } from '../../../services/branchService';
import type {
  CrossVerificationActionType,
  CrossVerificationStatus,
  HRGoldCustomerSummary,
} from '../../../types/hrCrossVerification.types';
import {
  HRCrossVerificationModal,
  HRCustomerDetailModal,
  type HRCustomerTarget,
  VERIFICATION_STATUS_OPTIONS,
  VerificationStatusBadge,
} from './HRVerificationShared';

function toGoldTarget(item: HRGoldCustomerSummary): HRCustomerTarget {
  return {
    loanType: 'GOLD_LOAN',
    recordId: item.loanId,
    branchId: item.branchId,
    branchName: item.branchName,
    customerId: item.loanId,
    customerName: item.customerName,
    customerPhone: item.customerPhone,
    nomineeName: item.nomineeName,
    nomineePhone: item.nomineePhone,
    nomineeRelation: item.nomineeRelation,
    residentialAddress: item.residentialAddress,
    verificationRecord: item.verificationRecord,
  };
}

export const HRGoldLoansView: React.FC<{
  embedded?: boolean;
  externalSearch?: string;
  externalStatusFilter?: 'all' | CrossVerificationStatus;
  externalBranchFilter?: string;
}> = ({
  embedded = false,
  externalSearch,
  externalStatusFilter,
  externalBranchFilter,
}) => {
  const user = useAuthStore((s) => s.user);
  const selectedBranchId = useUIStore((s) => s.selectedBranchId);

  const [refreshTick, setRefreshTick] = useState(0);
  const [localSearch, setLocalSearch] = useState('');
  const [localStatusFilter, setLocalStatusFilter] = useState<'all' | CrossVerificationStatus>('all');
  const [localBranchFilter, setLocalBranchFilter] = useState<string>('all');

  const [detailTarget, setDetailTarget] = useState<HRCustomerTarget | null>(null);
  const [verifyState, setVerifyState] = useState<{
    target: HRCustomerTarget;
    action?: CrossVerificationActionType;
  } | null>(null);

  const effectiveSearch = externalSearch !== undefined ? externalSearch : localSearch;
  const effectiveStatus = externalStatusFilter !== undefined ? externalStatusFilter : localStatusFilter;
  const effectiveBranch =
    externalBranchFilter !== undefined
      ? externalBranchFilter
      : localBranchFilter !== 'all'
      ? localBranchFilter
      : selectedBranchId || 'all';

  useEffect(() => {
    void syncHRCrossVerificationsFromCloud();
    const bump = () => setRefreshTick((t) => t + 1);
    const events = [HR_CROSS_VERIFICATION_EVENT, 'glf-collections-updated', 'storage'];
    events.forEach((ev) => window.addEventListener(ev, bump));
    return () => events.forEach((ev) => window.removeEventListener(ev, bump));
  }, []);

  const authorizedBranches = useMemo(() => {
    return getStoredBranches().filter((b) => isBranchAuthorizedForActor(user, b.id, b.name));
  }, [user, refreshTick]);

  const customers = useMemo<HRGoldCustomerSummary[]>(() => {
    void refreshTick;
    return getHRGoldLoanCustomers(user, effectiveBranch === 'all' ? null : effectiveBranch);
  }, [user, effectiveBranch, refreshTick]);

  const filteredCustomers = useMemo(() => {
    const q = effectiveSearch.trim().toLowerCase();
    return customers.filter((c) => {
      if (effectiveStatus !== 'all' && c.verificationStatus !== effectiveStatus) return false;
      if (!q) return true;
      return (
        c.customerName.toLowerCase().includes(q) ||
        c.customerPhone.toLowerCase().includes(q) ||
        c.nomineeName.toLowerCase().includes(q) ||
        c.nomineePhone.toLowerCase().includes(q) ||
        c.branchName.toLowerCase().includes(q)
      );
    });
  }, [customers, effectiveSearch, effectiveStatus]);

  return (
    <div className="space-y-5 font-sans">
      {!embedded && (
        <div className="bg-[#0B1F3A] rounded-2xl px-5 sm:px-6 py-4 border border-[#243E66] flex flex-col lg:flex-row lg:items-center justify-between gap-4 shadow-sm">
          <div>
            <div className="text-[10px] font-bold uppercase tracking-wider text-[#F5D061]">
              HR Customer Cross-Verification &bull; Gold Loan Customers
            </div>
            <h1 className="text-lg sm:text-xl font-extrabold text-white tracking-tight mt-0.5">
              Gold Loan Customer Verification
            </h1>
            <p className="text-xs text-slate-300 mt-1">
              Verify customer &amp; nominee details and residential addresses (ornament vault &amp; financial terms hidden for HR).
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2.5">
            <BranchSwitchPill allowAllForAdmin pendingSource="gold" />
            <span className="px-3 py-1.5 rounded-xl bg-white/10 border border-white/15 text-xs font-bold text-white font-manrope tabular-nums">
              {filteredCustomers.length} {filteredCustomers.length === 1 ? 'Customer' : 'Customers'}
            </span>
          </div>
        </div>
      )}

      {!embedded && (
        <div className="bg-white rounded-2xl border border-slate-200 p-4 flex flex-col lg:flex-row lg:items-center gap-3 shadow-2xs">
          <div className="relative flex-1 min-w-[220px]">
            <Search size={15} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              value={localSearch}
              onChange={(e) => setLocalSearch(e.target.value)}
              placeholder="Search by customer name, phone, nominee name, or nominee phone..."
              className="w-full h-10 pl-10 pr-4 rounded-xl bg-slate-50 border border-slate-200 focus:border-[#D4AF37] focus:bg-white text-xs text-[#0B1F3A] outline-none"
            />
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <select
              value={localBranchFilter}
              onChange={(e) => setLocalBranchFilter(e.target.value)}
              className="h-10 px-3 rounded-xl bg-slate-50 border border-slate-200 text-xs font-semibold text-[#0B1F3A] outline-none"
            >
              <option value="all">All Authorized Branches</option>
              {authorizedBranches.map((b) => (
                <option key={b.id} value={b.id}>
                  {b.name} ({b.code})
                </option>
              ))}
            </select>
            <select
              value={localStatusFilter}
              onChange={(e) => setLocalStatusFilter(e.target.value as any)}
              className="h-10 px-3 rounded-xl bg-slate-50 border border-slate-200 text-xs font-semibold text-[#0B1F3A] outline-none"
            >
              <option value="all">All Verification Statuses</option>
              {VERIFICATION_STATUS_OPTIONS.map((st) => (
                <option key={st} value={st}>
                  {st}
                </option>
              ))}
            </select>
            {(localSearch || localStatusFilter !== 'all' || localBranchFilter !== 'all') && (
              <button
                type="button"
                onClick={() => {
                  setLocalSearch('');
                  setLocalStatusFilter('all');
                  setLocalBranchFilter('all');
                }}
                className="h-10 px-3 rounded-xl bg-[#FAF8F3] border border-[#E6D5A7] text-[#7A5A0B] text-xs font-bold inline-flex items-center gap-1 cursor-pointer"
              >
                <RotateCcw size={12} />
                <span>Reset</span>
              </button>
            )}
          </div>
        </div>
      )}

      <div className="bg-white rounded-2xl border border-slate-200 overflow-hidden shadow-xs">
        <div className="bg-gradient-to-r from-[#0B1F3A] via-[#12294A] to-[#19355E] px-5 py-3.5 border-b-2 border-[#D4AF37]/75 flex items-center justify-between gap-2">
          <h2 className="text-xs sm:text-sm font-bold text-white uppercase tracking-wider flex items-center gap-2">
            <UserCheck size={15} className="text-[#D4AF37]" />
            <span>Gold Loan Customers ({filteredCustomers.length})</span>
          </h2>
          <span className="text-[11px] text-slate-300">Customer &amp; Nominee Verification Only</span>
        </div>

        {filteredCustomers.length === 0 ? (
          <div className="p-10 text-center text-xs text-slate-500">
            No Gold Loan customer records match the selected filters.
          </div>
        ) : (
          <div className="overflow-x-auto custom-scrollbar">
            <table className="w-full text-left text-xs min-w-[920px]">
              <thead>
                <tr className="bg-[#FAF8F3] text-[#7A5A0B] border-b border-[#E6D5A7]/70 text-[10.5px] font-bold uppercase tracking-wider">
                  <th className="py-3 px-4">Customer Full Name</th>
                  <th className="py-3 px-4">Customer Phone</th>
                  <th className="py-3 px-4">Nominee Full Name</th>
                  <th className="py-3 px-4">Nominee Phone</th>
                  <th className="py-3 px-4">Complete Residential Address</th>
                  <th className="py-3 px-4">Verification Status</th>
                  <th className="py-3 px-4 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filteredCustomers.map((item) => {
                  const target = toGoldTarget(item);
                  return (
                    <tr key={item.recordKey} className="hover:bg-[#FAF8F3]/50 transition-colors">
                      <td className="py-3.5 px-4">
                        <div className="font-bold text-[#0B1F3A]">{item.customerName}</div>
                        <div className="text-[10.5px] text-slate-400">{item.branchName}</div>
                      </td>
                      <td className="py-3.5 px-4 font-manrope font-semibold tabular-nums text-[#0B1F3A] whitespace-nowrap">
                        <span className="inline-flex items-center gap-1">
                          <Phone size={11} className="text-[#D4AF37]" />
                          {item.customerPhone}
                        </span>
                      </td>
                      <td className="py-3.5 px-4 font-semibold text-slate-700">
                        {item.nomineeName}
                        {item.nomineeRelation ? (
                          <span className="text-slate-400 font-normal"> ({item.nomineeRelation})</span>
                        ) : null}
                      </td>
                      <td className="py-3.5 px-4 font-manrope font-semibold tabular-nums text-slate-700 whitespace-nowrap">
                        {item.nomineePhone}
                      </td>
                      <td className="py-3.5 px-4 text-slate-600 max-w-[260px]">
                        <span className="inline-flex items-start gap-1">
                          <MapPin size={12} className="text-[#D4AF37] shrink-0 mt-0.5" />
                          <span>{item.residentialAddress}</span>
                        </span>
                      </td>
                      <td className="py-3.5 px-4">
                        <VerificationStatusBadge status={item.verificationStatus} />
                      </td>
                      <td className="py-3.5 px-4 text-right">
                        <div className="inline-flex flex-wrap items-center justify-end gap-1.5">
                          <button
                            type="button"
                            onClick={() => setDetailTarget(target)}
                            className="h-8 px-2.5 rounded-lg bg-white hover:bg-slate-100 border border-slate-200 text-[#0B1F3A] font-bold text-[11px] inline-flex items-center gap-1 cursor-pointer"
                          >
                            <Eye size={12} />
                            <span>View Details</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => setVerifyState({ target })}
                            className="h-8 px-2.5 rounded-lg bg-[#0B1F3A] hover:bg-[#163864] text-white font-bold text-[11px] inline-flex items-center gap-1 cursor-pointer"
                          >
                            <ShieldCheck size={12} className="text-[#D4AF37]" />
                            <span>Cross-Verify</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => setVerifyState({ target, action: 'ADD_REMARKS' })}
                            className="h-8 px-2.5 rounded-lg bg-[#FAF8F3] hover:bg-[#F3E9CB] border border-[#E6D5A7] text-[#7A5A0B] font-bold text-[11px] inline-flex items-center gap-1 cursor-pointer"
                            title="Add Verification Remarks"
                          >
                            <MessageSquare size={12} />
                          </button>
                          <button
                            type="button"
                            onClick={() => setVerifyState({ target, action: 'REQUEST_CORRECTION' })}
                            className="h-8 px-2.5 rounded-lg bg-rose-50 hover:bg-rose-100 border border-rose-200 text-rose-700 font-bold text-[11px] inline-flex items-center gap-1 cursor-pointer"
                            title="Request Correction"
                          >
                            <AlertTriangle size={12} />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      <HRCustomerDetailModal
        target={detailTarget}
        onClose={() => setDetailTarget(null)}
        onOpenVerify={(t) => setVerifyState({ target: t })}
      />

      <HRCrossVerificationModal
        target={verifyState?.target || null}
        initialAction={verifyState?.action}
        onClose={() => setVerifyState(null)}
        onUpdated={() => setRefreshTick((t) => t + 1)}
      />
    </div>
  );
};
