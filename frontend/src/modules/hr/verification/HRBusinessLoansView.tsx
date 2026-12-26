// ──────────────────────────────────────────────────
// Golden Leaf Finance — HR Business Loan Customer Cross-Verification View
// Displays Customer, Nominee, Address, Shop Photo, Home Photo & Uploaded Docs
// Zero Sanction Amount, EMI, Tenure, Collections, Approvals, or Pre-Closure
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
  Store,
  Home,
  FileText,
  ImageOff,
} from 'lucide-react';
import { useAuthStore, useUIStore } from '../../../store';
import { BranchSwitchPill } from '../../../components/layout/BranchSwitchPill';
import {
  getHRBusinessLoanCustomers,
  HR_CROSS_VERIFICATION_EVENT,
  isBranchAuthorizedForActor,
  syncHRCrossVerificationsFromCloud,
} from '../../../services/hrCrossVerificationService';
import { getStoredBranches } from '../../../services/branchService';
import type {
  CrossVerificationActionType,
  CrossVerificationStatus,
  HRBusinessCustomerSummary,
} from '../../../types/hrCrossVerification.types';
import {
  HRBusinessPhotoAndDocumentModal,
  HRCrossVerificationModal,
  HRCustomerDetailModal,
  type HRCustomerTarget,
  VERIFICATION_STATUS_OPTIONS,
  VerificationStatusBadge,
} from './HRVerificationShared';

function toBusinessTarget(item: HRBusinessCustomerSummary): HRCustomerTarget {
  return {
    loanType: 'BUSINESS_LOAN',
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
    shopAddress: item.shopAddress,
    businessName: item.businessName,
    shopPhotoUrl: item.shopPhotoUrl,
    homePhotoUrl: item.homePhotoUrl,
    documents: item.documents,
    verificationRecord: item.verificationRecord,
  };
}

export const HRBusinessLoansView: React.FC<{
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
  const [mediaViewerState, setMediaViewerState] = useState<{
    target: HRCustomerTarget;
    focus: 'photos' | 'documents';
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
    const events = [HR_CROSS_VERIFICATION_EVENT, 'glf-business-loan-updated', 'storage'];
    events.forEach((ev) => window.addEventListener(ev, bump));
    return () => events.forEach((ev) => window.removeEventListener(ev, bump));
  }, []);

  const authorizedBranches = useMemo(() => {
    return getStoredBranches().filter((b) => isBranchAuthorizedForActor(user, b.id, b.name));
  }, [user, refreshTick]);

  const customers = useMemo<HRBusinessCustomerSummary[]>(() => {
    void refreshTick;
    return getHRBusinessLoanCustomers(user, effectiveBranch === 'all' ? null : effectiveBranch);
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
        (c.businessName || '').toLowerCase().includes(q) ||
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
              HR Customer Cross-Verification &bull; Business Loan Customers
            </div>
            <h1 className="text-lg sm:text-xl font-extrabold text-white tracking-tight mt-0.5">
              Business Loan Customer Verification
            </h1>
            <p className="text-xs text-slate-300 mt-1">
              Verify customer &amp; nominee details, inspect Shop &amp; Home photos and uploaded KYC documents (financials hidden for HR).
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2.5">
            <BranchSwitchPill allowAllForAdmin pendingSource="business" />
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

      {filteredCustomers.length === 0 ? (
        <div className="bg-white rounded-2xl border border-slate-200 p-10 text-center text-xs text-slate-500">
          No Business Loan customer records match the selected filters.
        </div>
      ) : (
        <div className="space-y-4">
          {filteredCustomers.map((item) => {
            const target = toBusinessTarget(item);
            const attachedCount = item.documents.filter((d) => Boolean(d.fileUrl)).length;
            return (
              <div
                key={item.recordKey}
                className="bg-white rounded-2xl border border-slate-200 p-4 sm:p-5 shadow-2xs hover:border-[#D4AF37]/70 transition-all space-y-4"
              >
                <div className="flex flex-col lg:flex-row lg:items-start justify-between gap-4">
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5 flex-1 text-xs">
                    <div>
                      <span className="text-[10px] font-bold uppercase text-slate-400 block">
                        Customer Full Name
                      </span>
                      <div className="font-bold text-[#0B1F3A] text-sm">{item.customerName}</div>
                      <div className="text-[11px] font-manrope font-semibold tabular-nums text-slate-600 mt-0.5 inline-flex items-center gap-1">
                        <Phone size={11} className="text-[#D4AF37]" />
                        {item.customerPhone}
                      </div>
                      <div className="text-[10.5px] text-slate-400 mt-0.5">{item.branchName}</div>
                    </div>

                    <div>
                      <span className="text-[10px] font-bold uppercase text-slate-400 block">
                        Nominee &amp; Phone
                      </span>
                      <div className="font-semibold text-[#0B1F3A]">
                        {item.nomineeName}
                        {item.nomineeRelation ? ` (${item.nomineeRelation})` : ''}
                      </div>
                      <div className="text-[11px] font-manrope tabular-nums text-slate-600 mt-0.5">
                        {item.nomineePhone}
                      </div>
                    </div>

                    <div>
                      <span className="text-[10px] font-bold uppercase text-slate-400 block">
                        Complete Residential Address
                      </span>
                      <div className="text-slate-700 font-medium inline-flex items-start gap-1">
                        <MapPin size={12} className="text-[#D4AF37] shrink-0 mt-0.5" />
                        <span>{item.residentialAddress}</span>
                      </div>
                      {item.businessName && (
                        <div className="text-[10.5px] text-slate-500 mt-0.5">
                          Shop: <strong className="text-[#0B1F3A]">{item.businessName}</strong>
                        </div>
                      )}
                    </div>

                    <div className="flex flex-col items-start gap-1.5">
                      <span className="text-[10px] font-bold uppercase text-slate-400 block">
                        Cross-Verification Status
                      </span>
                      <VerificationStatusBadge status={item.verificationStatus} />
                      <div className="flex flex-wrap gap-1.5 pt-1">
                        <span
                          className={`px-2 py-0.5 rounded-md text-[10px] font-bold border ${
                            item.shopPhotoUrl
                              ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                              : 'bg-amber-50 text-amber-800 border-amber-200'
                          }`}
                        >
                          Shop Photo: {item.shopPhotoUrl ? 'Available' : 'Missing'}
                        </span>
                        <span
                          className={`px-2 py-0.5 rounded-md text-[10px] font-bold border ${
                            item.homePhotoUrl
                              ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                              : 'bg-amber-50 text-amber-800 border-amber-200'
                          }`}
                        >
                          Home Photo: {item.homePhotoUrl ? 'Available' : 'Missing'}
                        </span>
                        <span className="px-2 py-0.5 rounded-md text-[10px] font-bold bg-slate-50 text-slate-700 border border-slate-200">
                          Docs: {attachedCount}/{item.documents.length}
                        </span>
                      </div>
                    </div>
                  </div>
                </div>

                {/* Quick Photo Thumbnails & Actions Row */}
                <div className="pt-3 border-t border-slate-100 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() => setMediaViewerState({ target, focus: 'photos' })}
                      className="h-8 px-3 rounded-xl bg-slate-50 hover:bg-slate-100 border border-slate-200 text-[#0B1F3A] font-bold text-[11px] inline-flex items-center gap-1.5 cursor-pointer"
                    >
                      {item.shopPhotoUrl ? <Store size={12} className="text-[#D4AF37]" /> : <ImageOff size={12} className="text-amber-600" />}
                      <span>View Shop Photo</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setMediaViewerState({ target, focus: 'photos' })}
                      className="h-8 px-3 rounded-xl bg-slate-50 hover:bg-slate-100 border border-slate-200 text-[#0B1F3A] font-bold text-[11px] inline-flex items-center gap-1.5 cursor-pointer"
                    >
                      {item.homePhotoUrl ? <Home size={12} className="text-[#D4AF37]" /> : <ImageOff size={12} className="text-amber-600" />}
                      <span>View Home Photo</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setMediaViewerState({ target, focus: 'documents' })}
                      className="h-8 px-3 rounded-xl bg-slate-50 hover:bg-slate-100 border border-slate-200 text-[#0B1F3A] font-bold text-[11px] inline-flex items-center gap-1.5 cursor-pointer"
                    >
                      <FileText size={12} className="text-[#D4AF37]" />
                      <span>View Documents ({item.documents.length})</span>
                    </button>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() => setDetailTarget(target)}
                      className="h-8 px-3 rounded-xl bg-white hover:bg-slate-100 border border-slate-200 text-[#0B1F3A] font-bold text-[11px] inline-flex items-center gap-1 cursor-pointer"
                    >
                      <Eye size={12} />
                      <span>View Customer Details</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setVerifyState({ target })}
                      className="h-8 px-3 rounded-xl bg-[#0B1F3A] hover:bg-[#163864] text-white font-bold text-[11px] inline-flex items-center gap-1 cursor-pointer"
                    >
                      <ShieldCheck size={12} className="text-[#D4AF37]" />
                      <span>Cross-Verify Customer</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setVerifyState({ target, action: 'ADD_REMARKS' })}
                      className="h-8 px-3 rounded-xl bg-[#FAF8F3] hover:bg-[#F3E9CB] border border-[#E6D5A7] text-[#7A5A0B] font-bold text-[11px] inline-flex items-center gap-1 cursor-pointer"
                    >
                      <MessageSquare size={12} />
                      <span>Add Remarks</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setVerifyState({ target, action: 'REQUEST_CORRECTION' })}
                      className="h-8 px-3 rounded-xl bg-rose-50 hover:bg-rose-100 border border-rose-200 text-rose-700 font-bold text-[11px] inline-flex items-center gap-1 cursor-pointer"
                    >
                      <AlertTriangle size={12} />
                      <span>Request Correction</span>
                    </button>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      <HRCustomerDetailModal
        target={detailTarget}
        onClose={() => setDetailTarget(null)}
        onOpenVerify={(t) => setVerifyState({ target: t })}
        onOpenMedia={(t) => setMediaViewerState({ target: t, focus: 'photos' })}
      />

      <HRCrossVerificationModal
        target={verifyState?.target || null}
        initialAction={verifyState?.action}
        onClose={() => setVerifyState(null)}
        onUpdated={() => setRefreshTick((t) => t + 1)}
      />

      <HRBusinessPhotoAndDocumentModal
        target={mediaViewerState?.target || null}
        initialFocus={mediaViewerState?.focus || 'photos'}
        onClose={() => setMediaViewerState(null)}
        onUpdated={() => setRefreshTick((t) => t + 1)}
      />
    </div>
  );
};
