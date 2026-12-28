// ──────────────────────────────────────────────────
// Golden Leaf Finance — Business Loan Management Hub
// Instant Customer Identification Bar • 6 Operational Queue Tabs • 4-Box Layout
// ──────────────────────────────────────────────────

import React, { useState, useMemo, useEffect } from 'react';
import { motion } from 'framer-motion';
import { Link } from 'react-router-dom';
import {
  Home,
  Store,
  Search,
  Plus,
  AlertTriangle,
  CheckCircle2,
  Clock,
  FileText,
  ChevronRight,
  ShieldCheck,
  Receipt,
  IndianRupee,
  Briefcase,
  X,
} from 'lucide-react';
import { businessLoanService } from '../../../services/businessLoanService';
import { type BusinessLoanRecord } from '../../../types/businessLoan.types';
import { BusinessLoanApplicationModal } from './components/BusinessLoanApplicationModal';
import { BusinessLoanDetailModal } from './components/BusinessLoanDetailModal';
import { BusinessLoanSanctionLetterModal } from './components/BusinessLoanSanctionLetterModal';
import { BusinessLoanReceiptModal } from './components/BusinessLoanReceiptModal';
import { BusinessLoanNOCModal } from './components/BusinessLoanNOCModal';
import { useAuthStore, useUIStore } from '../../../store';
import { matchBranchId } from '../../../services/creditManagerService';
import { BranchSwitchPill } from '../../../components/layout/BranchSwitchPill';
import {
  formatBranchLabel,
  resolveEffectiveBranchId,
} from '../../../utils/branchScope';
import { type BusinessLoanDocumentSection } from '../../../utils/businessLoanSchedule';
import { normalizeUserRole } from '../../../types';
import { HRBusinessLoansView } from '../../hr/verification/HRBusinessLoansView';

type BusinessQueueTab =
  | 'active'
  | 'pending_cm'
  | 'pending_bm'
  | 'returned_cro'
  | 'pending_admin'
  | 'today_collection'
  | 'pre_closure';

function getBorrowerInitials(name: string): string {
  const parts = (name || '').trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return 'BL';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}

export const BusinessLoanPage: React.FC = () => {
  const currentUser = useAuthStore((s) => s.user);
  const userRole = normalizeUserRole(currentUser?.customClaims?.role || (currentUser as any)?.role);
  if (userRole === 'hr_payroll_manager') {
    return <HRBusinessLoansView />;
  }
  return <BusinessLoanPageInner />;
};

const BusinessLoanPageInner: React.FC = () => {
  const currentUser = useAuthStore((s) => s.user);
  const rawRole = (currentUser?.customClaims?.role || '').toLowerCase();
  const isCRO = rawRole === 'collection_agent' || rawRole === 'recovery_officer';
  const isCM = rawRole === 'credit_manager' || rawRole === 'admin';
  const isBM = rawRole === 'branch_manager' || rawRole === 'admin';
  const { addToast: _addToast, selectedBranchId } = useUIStore();
  const activeBranchId = useMemo(
    () => resolveEffectiveBranchId(selectedBranchId, currentUser),
    [selectedBranchId, currentUser]
  );

  // Search & Active Tab
  const [searchTerm, setSearchTerm] = useState('');
  const [activeTab, setActiveTab] = useState<BusinessQueueTab>(() => {
    const existing = businessLoanService.getLoans();
    if (isCM && existing.some((l) => l.status === 'SUBMITTED_BY_CRO' && !l.cmReviewedBy)) {
      return 'pending_cm';
    }
    if (isBM && existing.some((l) => l.status === 'SUBMITTED_BY_CRO' && Boolean(l.cmReviewedBy))) {
      return 'pending_bm';
    }
    return 'active';
  });
  const [refreshKey, setRefreshKey] = useState(0);

  // Auto-reload on storage and custom sync events across tabs/windows
  useEffect(() => {
    const handleUpdate = () => {
      setRefreshKey((k) => k + 1);
    };
    window.addEventListener('storage', handleUpdate);
    window.addEventListener('glf-business-loan-updated', handleUpdate);
    window.addEventListener('glf_credit_manager_updated', handleUpdate);
    return () => {
      window.removeEventListener('storage', handleUpdate);
      window.removeEventListener('glf-business-loan-updated', handleUpdate);
      window.removeEventListener('glf_credit_manager_updated', handleUpdate);
    };
  }, []);

  // Modals state
  const [isNewApplicationOpen, setIsNewApplicationOpen] = useState(false);
  const [selectedLoan, setSelectedLoan] = useState<BusinessLoanRecord | null>(null);
  const [sanctionModalState, setSanctionModalState] = useState<{
    loan: BusinessLoanRecord;
    section: BusinessLoanDocumentSection;
  } | null>(null);
  const [receiptModalData, setReceiptModalData] = useState<{
    loan: BusinessLoanRecord;
    receipt: any;
  } | null>(null);
  const [nocModalLoan, setNocModalLoan] = useState<BusinessLoanRecord | null>(null);

  // Load all loans scoped to active switched branch
  const allLoans = useMemo(() => {
    const loans = businessLoanService.getLoans();
    if (!activeBranchId || activeBranchId === 'all') return loans;
    return loans.filter((l) => matchBranchId(activeBranchId, l.branchId));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [refreshKey, activeBranchId]);

  // Live KPI metrics scoped to active branch
  const kpiStats = useMemo(() => {
    const active = allLoans.filter((l) => l.status === 'ACTIVE_COLLECTING');
    const todayDate = new Date().toLocaleDateString('en-IN');
    let totalCollectedTillTime = 0;
    let pendingCollection = 0;
    let todayCollected = 0;
    active.forEach((l) => {
      totalCollectedTillTime += l.totalCollectedTillDate;
      pendingCollection += l.pendingOutstandingBalance;
      (l.collections || []).forEach((c) => {
        if (c.collectionDate.includes(todayDate)) {
          todayCollected += c.amountPaid;
        }
      });
    });
    return {
      todayCollected,
      totalCollectedTillTime,
      pendingCollection,
      activeLoansCount: active.length,
    };
  }, [allLoans]);

  // Tab Counts
  const tabCounts = useMemo(() => {
    return {
      active: allLoans.filter((l) => l.status === 'ACTIVE_COLLECTING').length,
      pending_cm: allLoans.filter((l) => l.status === 'SUBMITTED_BY_CRO' && !l.cmReviewedBy).length,
      pending_bm: allLoans.filter((l) => l.status === 'SUBMITTED_BY_CRO' && Boolean(l.cmReviewedBy)).length,
      returned_cro: allLoans.filter((l) => l.status === 'RETURNED_TO_CRO').length,
      pending_admin: allLoans.filter((l) => l.status === 'BRANCH_VERIFIED').length,
      today_collection: allLoans.filter((l) => l.status === 'ACTIVE_COLLECTING' && l.collections && l.collections.length > 0).length,
      pre_closure: allLoans.filter((l) => l.status === 'PRE_CLOSURE_REQUESTED' || l.status === 'CLOSED_NOC_ISSUED').length,
    };
  }, [allLoans]);

  // Filtered List according to Search and Active Tab
  const filteredList = useMemo(() => {
    let list = allLoans;

    // Filter by tab
    if (activeTab === 'active') {
      list = list.filter((l) => l.status === 'ACTIVE_COLLECTING');
    } else if (activeTab === 'pending_cm') {
      list = list.filter((l) => l.status === 'SUBMITTED_BY_CRO' && !l.cmReviewedBy);
    } else if (activeTab === 'pending_bm') {
      list = list.filter((l) => l.status === 'SUBMITTED_BY_CRO' && Boolean(l.cmReviewedBy));
    } else if (activeTab === 'returned_cro') {
      list = list.filter((l) => l.status === 'RETURNED_TO_CRO');
    } else if (activeTab === 'pending_admin') {
      list = list.filter((l) => l.status === 'BRANCH_VERIFIED');
    } else if (activeTab === 'today_collection') {
      list = list.filter((l) => l.status === 'ACTIVE_COLLECTING' && l.collections && l.collections.length > 0);
    } else if (activeTab === 'pre_closure') {
      list = list.filter((l) => l.status === 'PRE_CLOSURE_REQUESTED' || l.status === 'CLOSED_NOC_ISSUED');
    }

    // Filter by search term across borrower, business, mobile, loan ID, branch & originating CRO
    const q = searchTerm.toLowerCase().trim();
    if (q) {
      list = list.filter((l) => {
        const branchMeta = formatBranchLabel(l.branchId, l.branchName);
        return (
          l.customerName.toLowerCase().includes(q) ||
          l.primaryMobile.includes(q) ||
          l.id.toLowerCase().includes(q) ||
          l.businessName.toLowerCase().includes(q) ||
          branchMeta.name.toLowerCase().includes(q) ||
          branchMeta.code.toLowerCase().includes(q) ||
          (l.originatingCroName || '').toLowerCase().includes(q)
        );
      });
    }

    return list;
  }, [allLoans, activeTab, searchTerm]);

  return (
    <div className="space-y-6 pb-16 font-body text-[#0B1F3A]">
      {/* ─── Breadcrumb & Open-Canvas Executive Header ─── */}
      <div className="space-y-3">
        <nav aria-label="Breadcrumb" className="flex items-center gap-1.5 text-xs text-slate-500">
          <Link
            to="/dashboard"
            className="inline-flex items-center hover:text-[#0B1F3A] transition-colors"
            aria-label="Dashboard Home"
          >
            <Home size={12.5} />
          </Link>
          <ChevronRight size={12} className="text-slate-400" />
          <span>Loans</span>
          <ChevronRight size={12} className="text-slate-400" />
          <span className="font-semibold text-[#0B1F3A]">Business Loans</span>
        </nav>

        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="flex items-start gap-3.5 min-w-0">
            <div className="w-11 h-11 rounded-2xl bg-[#0B1F3A] border border-[#D4AF37]/40 flex items-center justify-center text-[#D4AF37] shrink-0 shadow-xs mt-0.5">
              <Store size={20} />
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-2.5 flex-wrap">
                <h1 className="font-display font-bold text-xl sm:text-2xl text-[#0B1F3A] tracking-tight leading-tight">
                  Business Loan Portfolio &amp; Operations
                </h1>
                <span className="inline-flex items-center px-2.5 py-0.5 rounded-full bg-[#FAF8F3] border border-[#E6D5A7] text-[#7A5A0B] text-[10.5px] font-semibold whitespace-nowrap">
                  Retail Trade &amp; Working Capital
                </span>
              </div>
              <p className="text-slate-500 text-xs sm:text-[13px] mt-0.5 leading-relaxed max-w-2xl">
                Field origination, nameboard verification, scheduled repayments &amp; NOC pre-closures
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2.5 shrink-0 self-start lg:self-auto">
            <BranchSwitchPill allowAllForAdmin pendingSource="business" />
            <button
              type="button"
              onClick={() => setIsNewApplicationOpen(true)}
              className="h-10 px-4 rounded-xl bg-gradient-to-b from-[#E5C158] to-[#C9A227] hover:from-[#ECCB69] hover:to-[#D4AF37] text-[#0B1F3A] font-semibold text-xs shadow-sm inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap transition-all"
            >
              <Plus size={15} strokeWidth={2.5} />
              <span>New Business Loan</span>
            </button>
          </div>
        </div>
      </div>

      {/* ─── Uniform Executive 4-Card KPI Ribbon ─── */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white rounded-2xl border border-slate-200/90 hover:border-slate-300 shadow-[0_1px_4px_rgba(11,31,58,0.04)] px-5 py-4 flex flex-col justify-between gap-3 transition-colors">
          <div className="h-8 flex items-center justify-between gap-2">
            <span className="text-[10.5px] font-bold uppercase tracking-[0.07em] text-slate-500 truncate">
              Active Portfolio
            </span>
            <span className="w-9 h-9 rounded-xl bg-slate-100 text-[#0B1F3A] border border-slate-200 flex items-center justify-center shrink-0">
              <Briefcase size={16} />
            </span>
          </div>
          <div className="flex items-baseline justify-between gap-2">
            <span className="text-[26px] leading-none font-manrope font-extrabold tracking-tight text-[#0B1F3A] tabular-nums">
              {kpiStats.activeLoansCount}
              <span className="text-xs font-sans font-semibold text-slate-500 ml-1.5">
                {kpiStats.activeLoansCount === 1 ? 'Loan' : 'Loans'}
              </span>
            </span>
            <span className="text-[10.5px] font-semibold text-emerald-700 bg-emerald-50 border border-emerald-200/80 px-2 py-0.5 rounded-full whitespace-nowrap">
              Active Pool
            </span>
          </div>
          <div className="pt-2.5 border-t border-slate-100 flex items-center gap-1.5 text-[11px] font-medium text-slate-500">
            <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 shrink-0" />
            <span className="truncate">Daily, weekly &amp; monthly collections</span>
          </div>
        </div>

        <div className="bg-white rounded-2xl border border-slate-200/90 hover:border-slate-300 shadow-[0_1px_4px_rgba(11,31,58,0.04)] px-5 py-4 flex flex-col justify-between gap-3 transition-colors">
          <div className="h-8 flex items-center justify-between gap-2">
            <span className="text-[10.5px] font-bold uppercase tracking-[0.07em] text-slate-500 truncate">
              Today&apos;s Collection
            </span>
            <span className="w-9 h-9 rounded-xl bg-emerald-50 text-emerald-700 border border-emerald-200/70 flex items-center justify-center shrink-0">
              <IndianRupee size={16} />
            </span>
          </div>
          <div className="flex items-baseline justify-between gap-2">
            <span className="text-[26px] leading-none font-manrope font-extrabold tracking-tight text-[#0B1F3A] tabular-nums">
              ₹{kpiStats.todayCollected.toLocaleString('en-IN')}
            </span>
            <span className="text-[10.5px] font-semibold text-emerald-700 bg-emerald-50 border border-emerald-200/80 px-2 py-0.5 rounded-full whitespace-nowrap">
              Live Day Total
            </span>
          </div>
          <div className="pt-2.5 border-t border-slate-100 flex items-center gap-1.5 text-[11px] font-medium text-slate-500">
            <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 shrink-0" />
            <span className="truncate">Reconciled daily field inflow</span>
          </div>
        </div>

        <div className="bg-white rounded-2xl border border-slate-200/90 hover:border-slate-300 shadow-[0_1px_4px_rgba(11,31,58,0.04)] px-5 py-4 flex flex-col justify-between gap-3 transition-colors">
          <div className="h-8 flex items-center justify-between gap-2">
            <span className="text-[10.5px] font-bold uppercase tracking-[0.07em] text-slate-500 truncate">
              Total Collected
            </span>
            <span className="w-9 h-9 rounded-xl bg-amber-50 text-[#996515] border border-amber-200/70 flex items-center justify-center shrink-0">
              <CheckCircle2 size={16} />
            </span>
          </div>
          <div className="flex items-baseline justify-between gap-2">
            <span className="text-[26px] leading-none font-manrope font-extrabold tracking-tight text-[#0B1F3A] tabular-nums">
              ₹{kpiStats.totalCollectedTillTime.toLocaleString('en-IN')}
            </span>
            <span className="text-[10.5px] font-semibold text-blue-700 bg-blue-50 border border-blue-200/80 px-2 py-0.5 rounded-full whitespace-nowrap">
              Realized
            </span>
          </div>
          <div className="pt-2.5 border-t border-slate-100 flex items-center gap-1.5 text-[11px] font-medium text-slate-500">
            <span className="w-1.5 h-1.5 rounded-full bg-[#C9A227] shrink-0" />
            <span className="truncate">Cumulative realized repayments</span>
          </div>
        </div>

        <div className="bg-white rounded-2xl border border-slate-200/90 hover:border-slate-300 shadow-[0_1px_4px_rgba(11,31,58,0.04)] px-5 py-4 flex flex-col justify-between gap-3 transition-colors">
          <div className="h-8 flex items-center justify-between gap-2">
            <span className="text-[10.5px] font-bold uppercase tracking-[0.07em] text-slate-500 truncate">
              Pending Balance
            </span>
            <span className="w-9 h-9 rounded-xl bg-amber-50 text-amber-700 border border-amber-200/70 flex items-center justify-center shrink-0">
              <AlertTriangle size={16} />
            </span>
          </div>
          <div className="flex items-baseline justify-between gap-2">
            <span className="text-[26px] leading-none font-manrope font-extrabold tracking-tight text-[#0B1F3A] tabular-nums">
              ₹{kpiStats.pendingCollection.toLocaleString('en-IN')}
            </span>
            <span className="text-[10.5px] font-semibold text-amber-800 bg-amber-50 border border-amber-200/80 px-2 py-0.5 rounded-full whitespace-nowrap">
              Outstanding
            </span>
          </div>
          <div className="pt-2.5 border-t border-slate-100 flex items-center gap-1.5 text-[11px] font-medium text-slate-500">
            <span className="w-1.5 h-1.5 rounded-full bg-amber-500 shrink-0" />
            <span className="truncate">Remaining principal &amp; interest due</span>
          </div>
        </div>
      </div>

      {/* ─── Instant Search Bar & Operational Queue Tabs ─── */}
      <div className="bg-white rounded-2xl border border-slate-200/90 shadow-[0_1px_4px_rgba(11,31,58,0.04)] p-4 space-y-3">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="relative flex-1 max-w-xl">
            <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 text-[#9A7209]" size={15} />
            <input
              type="text"
              placeholder="Search mobile, borrower, business, or loan ID..."
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              className="w-full h-10 pl-10 pr-9 bg-slate-50/70 border border-slate-200/90 rounded-xl text-xs font-medium text-[#0B1F3A] placeholder:text-slate-400 focus:bg-white focus:border-[#D4AF37] focus:ring-2 focus:ring-[#D4AF37]/15 outline-none transition-all"
            />
            {searchTerm && (
              <button
                type="button"
                onClick={() => setSearchTerm('')}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 rounded-full text-slate-400 hover:text-slate-600 hover:bg-slate-200/70 transition-colors cursor-pointer"
                title="Clear search"
              >
                <X size={13} />
              </button>
            )}
          </div>

          <div className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-slate-50 border border-slate-200/80 text-xs text-slate-600 font-medium whitespace-nowrap self-start sm:self-auto">
            <span>Showing</span>
            <strong className="font-manrope font-bold text-[#0B1F3A] tabular-nums">
              {filteredList.length}
            </strong>
            <span>{filteredList.length === 1 ? 'loan' : 'loans'}</span>
          </div>
        </div>

        {/* ─── Operational Queue Tabs ─── */}
        <div className="pt-3 border-t border-slate-100 flex items-center gap-1.5 overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden text-xs">
          {[
            { id: 'active', label: 'Active Loans', count: tabCounts.active },
            { id: 'pending_cm', label: 'Pending CM Verification', count: tabCounts.pending_cm },
            { id: 'pending_bm', label: 'Pending BM Sanction', count: tabCounts.pending_bm },
            { id: 'returned_cro', label: 'Returned to CRO', count: tabCounts.returned_cro },
            { id: 'pending_admin', label: 'Pending Admin Approval & TXN', count: tabCounts.pending_admin },
            { id: 'today_collection', label: "Today's Collection", count: tabCounts.today_collection },
            { id: 'pre_closure', label: 'Pre-Closure Queue', count: tabCounts.pre_closure },
          ].map((tab) => {
            const isActive = activeTab === tab.id;
            const isActionQueue =
              tab.id === 'pending_cm' ||
              tab.id === 'pending_bm' ||
              tab.id === 'returned_cro' ||
              tab.id === 'pending_admin' ||
              tab.id === 'pre_closure';
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveTab(tab.id as BusinessQueueTab)}
                className={`h-9 px-3 rounded-xl font-semibold text-xs transition-all cursor-pointer whitespace-nowrap inline-flex items-center gap-2 shrink-0 ${
                  isActive
                    ? 'bg-[#0B1F3A] text-white shadow-xs'
                    : 'bg-slate-50/80 text-slate-600 border border-slate-200/80 hover:bg-slate-100 hover:text-[#0B1F3A]'
                }`}
              >
                <span>{tab.label}</span>
                <span
                  className={`inline-flex items-center justify-center min-w-[20px] h-5 px-1.5 rounded-full text-[10.5px] font-manrope font-bold tabular-nums ${
                    isActive
                      ? 'bg-white/15 text-[#F5D061]'
                      : isActionQueue && tab.count > 0
                        ? 'bg-amber-50 text-amber-800 border border-amber-200/80'
                        : 'bg-white text-slate-700 border border-slate-200/80'
                  }`}
                >
                  {tab.count}
                </span>
              </button>
            );
          })}
        </div>
      </div>

      {/* ─── LOANS LISTING CARDS ─── */}
      <div className="space-y-4">
        {filteredList.length === 0 ? (
          <div className="p-12 text-center bg-white rounded-2xl border border-slate-200/90 shadow-[0_1px_4px_rgba(11,31,58,0.04)] space-y-3">
            <div className="w-12 h-12 rounded-2xl bg-[#FAF8F3] border border-[#E6D5A7] text-[#9A7209] flex items-center justify-center mx-auto">
              <Store size={22} />
            </div>
            <div>
              <h3 className="font-display font-semibold text-[#0B1F3A] text-sm">
                No Business Loans in this queue
              </h3>
              <p className="text-slate-500 text-xs max-w-md mx-auto mt-1">
                There are no loan applications matching your search or active filter tab.
              </p>
            </div>
            {searchTerm && (
              <button
                type="button"
                onClick={() => setSearchTerm('')}
                className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-semibold transition-colors cursor-pointer"
              >
                <X size={13} />
                <span>Clear Search</span>
              </button>
            )}
          </div>
        ) : (
          filteredList.map((loan) => (
            <motion.div
              key={loan.id}
              initial={{ opacity: 0, y: 6 }}
              animate={{ opacity: 1, y: 0 }}
              className="bg-white rounded-2xl border border-slate-200/90 shadow-[0_2px_10px_rgba(11,31,58,0.04)] hover:border-slate-300 transition-all overflow-hidden"
            >
              {/* Tier 1: Borrower Identity & Operations */}
              <div className="px-5 sm:px-6 py-4 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
                <div className="flex items-start gap-3.5 min-w-0">
                  <div className="w-11 h-11 rounded-xl bg-[#0B1F3A] border border-[#D4AF37]/30 text-[#D4AF37] flex items-center justify-center font-jakarta font-bold text-sm tracking-wide shrink-0 shadow-2xs mt-0.5">
                    {getBorrowerInitials(loan.customerName)}
                  </div>

                  <div className="min-w-0 space-y-1">
                    <div className="flex items-center gap-2.5 flex-wrap">
                      <h3 className="font-jakarta font-bold text-[#0B1F3A] text-base tracking-tight capitalize leading-snug">
                        {loan.customerName}
                      </h3>
                      <span className="font-manrope text-[11.5px] font-bold px-2 py-0.5 rounded-md bg-slate-100 text-[#0B1F3A] border border-slate-200/80 tabular-nums">
                        {loan.id}
                      </span>
                      {/* Status Badge */}
                      {loan.status === 'ACTIVE_COLLECTING' && (
                        <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-emerald-50 text-emerald-700 border border-emerald-200">
                          <span className="w-1.5 h-1.5 rounded-full bg-emerald-500" />
                          Active · Collecting
                        </span>
                      )}
                      {loan.status === 'SUBMITTED_BY_CRO' && (
                        <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-blue-50 text-blue-700 border border-blue-200">
                          <span className="w-1.5 h-1.5 rounded-full bg-blue-500" />
                          Submitted by CRO
                        </span>
                      )}
                      {loan.status === 'RETURNED_TO_CRO' && (
                        <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-amber-50 text-amber-800 border border-amber-200">
                          <span className="w-1.5 h-1.5 rounded-full bg-amber-500" />
                          Returned to CRO
                        </span>
                      )}
                      {loan.status === 'BRANCH_VERIFIED' && (
                        <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-purple-50 text-purple-700 border border-purple-200">
                          <span className="w-1.5 h-1.5 rounded-full bg-purple-500" />
                          Pending Admin Approval
                        </span>
                      )}
                      {loan.status === 'ADMIN_APPROVED_READY_FOR_DISBURSEMENT' && (
                        <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-emerald-50 text-emerald-700 border border-emerald-200">
                          <span className="w-1.5 h-1.5 rounded-full bg-emerald-500" />
                          Approved, Ready for Disbursement
                        </span>
                      )}
                      {loan.status === 'PRE_CLOSURE_REQUESTED' && (
                        <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-rose-50 text-rose-700 border border-rose-200">
                          <span className="w-1.5 h-1.5 rounded-full bg-rose-500" />
                          Pre-Closure Requested
                        </span>
                      )}
                      {loan.status === 'CLOSED_NOC_ISSUED' && (
                        <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-slate-100 text-slate-700 border border-slate-200">
                          <span className="w-1.5 h-1.5 rounded-full bg-slate-400" />
                          Closed &amp; NOC Issued
                        </span>
                      )}
                    </div>

                    <p className="flex items-center gap-1.5 flex-wrap text-xs text-slate-500 leading-relaxed">
                      <span className="font-semibold text-[#0B1F3A] capitalize">{loan.businessName}</span>
                      <span>({loan.businessCategory})</span>
                      <span className="text-slate-300">•</span>
                      <span className="inline-flex items-center px-2 py-0.5 rounded-md bg-slate-100 border border-slate-200 font-semibold text-[#0B1F3A] text-[11px]">
                        {formatBranchLabel(loan.branchId, loan.branchName).display}
                      </span>
                      <span className="text-slate-300">•</span>
                      <span>
                        Originated by <strong className="font-semibold text-slate-700">{loan.originatingCroName}</strong>
                      </span>
                    </p>
                  </div>
                </div>

                <div className="flex items-center gap-2 shrink-0 flex-wrap sm:flex-nowrap">
                  <button
                    type="button"
                    onClick={() => setSanctionModalState({ loan, section: 'all' })}
                    title="Open Sanction Letter, Repayment Schedule & Terms & Conditions"
                    className="h-9 px-3.5 rounded-xl bg-white hover:bg-[#FAF8F3] border border-slate-200/90 hover:border-[#D4AF37]/60 text-[#0B1F3A] font-semibold text-xs inline-flex items-center gap-1.5 cursor-pointer transition-colors whitespace-nowrap"
                  >
                    <FileText size={13.5} className="text-[#9A7209]" />
                    <span>Sanction &amp; Docs</span>
                  </button>

                  {/* Actions based on Role */}
                  {isCRO ? (
                    loan.status === 'SUBMITTED_BY_CRO' ? (
                      <button
                        type="button"
                        onClick={() => setSelectedLoan(loan)}
                        className="h-9 px-3.5 rounded-xl bg-blue-50 hover:bg-blue-100 border border-blue-200 text-blue-700 font-semibold text-xs inline-flex items-center gap-1.5 cursor-pointer transition-colors whitespace-nowrap"
                        title="Click to view submitted details"
                      >
                        <Clock size={13.5} className="text-blue-600" />
                        <span>Submitted (View Only)</span>
                      </button>
                    ) : loan.status === 'RETURNED_TO_CRO' ? (
                      <button
                        type="button"
                        onClick={() => setSelectedLoan(loan)}
                        className="h-9 px-3.5 rounded-xl bg-amber-600 hover:bg-amber-700 text-white font-semibold text-xs inline-flex items-center gap-1.5 cursor-pointer shadow-xs transition-colors whitespace-nowrap"
                        title="Credit Manager flagged a discrepancy - click to fix and resubmit"
                      >
                        <AlertTriangle size={14} />
                        <span>Fix Mistakes &amp; Resubmit</span>
                      </button>
                    ) : loan.status === 'ACTIVE_COLLECTING' ? (
                      <button
                        type="button"
                        onClick={() => setSelectedLoan(loan)}
                        className="h-9 px-3.5 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white font-semibold text-xs inline-flex items-center gap-1.5 cursor-pointer shadow-xs transition-colors whitespace-nowrap"
                      >
                        <Receipt size={14} />
                        <span>Collect Installment</span>
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={() => setSelectedLoan(loan)}
                        className="h-9 px-3.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-[#0B1F3A] font-semibold text-xs inline-flex items-center gap-1 cursor-pointer transition-colors whitespace-nowrap"
                      >
                        <span>View Details</span>
                        <ChevronRight size={13.5} />
                      </button>
                    )
                  ) : (
                    <button
                      type="button"
                      onClick={() => setSelectedLoan(loan)}
                      className="h-9 px-3.5 rounded-xl bg-[#0B1F3A] hover:bg-[#15345E] text-white font-semibold text-xs inline-flex items-center gap-1.5 cursor-pointer shadow-xs transition-colors whitespace-nowrap"
                    >
                      <span>Manage / Review</span>
                      <ChevronRight size={14} className="text-[#D4AF37]" />
                    </button>
                  )}
                </div>
              </div>

              {/* Tier 2: Warm-Ivory 5-Column Financial Strip */}
              <div className="border-t border-slate-200/80 bg-[#FAF8F3]/55 grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 divide-y sm:divide-y-0 lg:divide-x divide-slate-200/80">
                <div className="px-5 py-3.5 flex flex-col justify-between gap-1">
                  <span className="text-[10px] uppercase font-bold tracking-[0.07em] text-slate-500">
                    Sanctioned Amount
                  </span>
                  <strong className="font-manrope text-[#0B1F3A] text-[15px] font-extrabold tabular-nums">
                    ₹{loan.sanctionedAmount.toLocaleString('en-IN')}
                  </strong>
                </div>

                <div className="px-5 py-3.5 flex flex-col justify-between gap-1">
                  <span className="text-[10px] uppercase font-bold tracking-[0.07em] text-slate-500">
                    Installment
                  </span>
                  <strong className="font-manrope text-[#0B1F3A] text-[14px] font-bold tabular-nums">
                    ₹{loan.exactEmiPerPeriod.toLocaleString('en-IN')}
                    <span className="text-slate-500 font-semibold text-xs ml-1">
                      / {loan.collectionFrequency === 'Daily' ? 'Day' : loan.collectionFrequency === 'Weekly' ? 'Wk' : 'Mo'}
                    </span>
                  </strong>
                </div>

                <div className="px-5 py-3.5 flex flex-col justify-between gap-1">
                  <span className="text-[10px] uppercase font-bold tracking-[0.07em] text-slate-500">
                    Tenure
                  </span>
                  <strong className="font-manrope text-slate-700 text-[14px] font-bold tabular-nums">
                    {loan.tenureUnits}{' '}
                    {loan.collectionFrequency === 'Daily' ? 'Days' : loan.collectionFrequency === 'Weekly' ? 'Weeks' : 'Months'}
                  </strong>
                </div>

                <div className="px-5 py-3.5 flex flex-col justify-between gap-1">
                  <span className="text-[10px] uppercase font-bold tracking-[0.07em] text-slate-500">
                    Collected / Balance
                  </span>
                  <strong className="font-manrope text-[#0B1F3A] text-[14px] font-bold tabular-nums">
                    <span className="text-emerald-700">₹{loan.totalCollectedTillDate.toLocaleString('en-IN')}</span>
                    <span className="text-slate-400 mx-1">/</span>
                    <span className="text-rose-700">₹{loan.pendingOutstandingBalance.toLocaleString('en-IN')}</span>
                  </strong>
                </div>

                <div className="px-5 py-3.5 flex flex-col justify-between gap-1 col-span-2 sm:col-span-1">
                  <span className="text-[10px] uppercase font-bold tracking-[0.07em] text-slate-500">
                    Documentation
                  </span>
                  <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200/80 text-[11px] font-semibold w-fit">
                    <ShieldCheck size={12} />
                    <span>5/5 Attached</span>
                  </span>
                </div>
              </div>
            </motion.div>
          ))
        )}
      </div>

      {/* ─── MODALS ─── */}
      <BusinessLoanApplicationModal
        isOpen={isNewApplicationOpen}
        onClose={() => setIsNewApplicationOpen(false)}
        onSuccess={() => setRefreshKey((k) => k + 1)}
      />

      <BusinessLoanDetailModal
        isOpen={!!selectedLoan}
        onClose={() => setSelectedLoan(null)}
        loan={selectedLoan}
        onLoanUpdated={(updated) => {
          setSelectedLoan(updated);
          setRefreshKey((k) => k + 1);
        }}
        onOpenSanctionLetter={(l, section = 'all') => setSanctionModalState({ loan: l, section })}
        onOpenReceipt={(l, r) => setReceiptModalData({ loan: l, receipt: r })}
        onOpenNOC={(l) => setNocModalLoan(l)}
      />

      <BusinessLoanSanctionLetterModal
        isOpen={!!sanctionModalState}
        onClose={() => setSanctionModalState(null)}
        loan={sanctionModalState?.loan || null}
        initialSection={sanctionModalState?.section || 'all'}
      />

      <BusinessLoanReceiptModal
        isOpen={!!receiptModalData}
        onClose={() => setReceiptModalData(null)}
        loan={receiptModalData?.loan || null}
        receipt={receiptModalData?.receipt || null}
      />

      <BusinessLoanNOCModal
        isOpen={!!nocModalLoan}
        onClose={() => setNocModalLoan(null)}
        loan={nocModalLoan}
      />
    </div>
  );
};

export default BusinessLoanPage;
