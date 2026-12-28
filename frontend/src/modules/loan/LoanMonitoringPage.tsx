// ──────────────────────────────────────────────────
// GOLDEN LEAF FINANCE — LOAN MONITORING
// PDF-Strict Loan Portfolio Oversight & 4-Stage Approval Workflow Tracker
// Modules: Module 6 (Loan Management) + Module 7 (Approval Workflow)
// Read-only oversight of Plans, Schedules, Outstanding & Approval Stages
// ──────────────────────────────────────────────────

import React, { useState, useEffect, useMemo, useRef } from 'react';
import { createPortal } from 'react-dom';
import { useSearchParams } from 'react-router-dom';
import { motion, AnimatePresence } from 'framer-motion';
import {
  CreditCard,
  Search,
  Eye,
  X,
  IndianRupee,
  Calendar,
  CheckCircle2,
  Clock,
  ShieldCheck,
  Check,
  Landmark,
  RotateCcw,
  RefreshCw,
  AlertTriangle,
  Building2,
  ChevronLeft,
  ChevronRight,
  Download,
  Send,
  Receipt,
  Ban,
} from 'lucide-react';
import { MonitoringNav } from '../monitoring/MonitoringNav';
import { useAuthStore, useUIStore } from '../../store';
import { Avatar } from '../../components/ui';
import {
  getMonitoredLoans,
  getLoanDisbursementTransactions,
  refreshMonitoringDataFromCloud,
  updateMonitoredLoanInstallment,
  type MonitoredLoan,
  type LoanDisbursementTransaction,
} from '../../services/monitoringDataService';
import {
  creditManagerService,
  type CreditApplicant,
  matchBranchId,
} from '../../services/creditManagerService';
import { ReturnForCorrectionModal } from '../approval/components/ReturnForCorrectionModal';
import { businessLoanService } from '../../services/businessLoanService';
import type { BusinessLoanRecord } from '../../types/businessLoan.types';
import { getStoredBranches } from '../../services/branchService';
import { getTodayStr } from '../../services/gpsAttendanceService';
import {
  getCyclePerInstallmentSuffix,
  getCycleUnitLabel,
} from '../../utils/loanCycleRules';

type AdminLoanWorkspaceTab = 'portfolio' | 'approvals' | 'transactions';

type AdminApprovalTarget =
  | { kind: 'group'; applicant: CreditApplicant }
  | { kind: 'business'; loan: BusinessLoanRecord };

export const LoanMonitoringPage: React.FC = () => {
  const [searchParams, setSearchParams] = useSearchParams();
  const selectedBranchId = useUIStore((s) => s.selectedBranchId);
  const addToast = useUIStore((s) => s.addToast);
  const currentUser = useAuthStore((s) => s.user);
  const adminActorName = currentUser?.displayName || 'Admin';

  const tabParam = searchParams.get('tab');
  const [workspaceTab, setWorkspaceTab] = useState<AdminLoanWorkspaceTab>(() =>
    tabParam === 'approvals' || tabParam === 'transactions' ? tabParam : 'portfolio'
  );

  useEffect(() => {
    if (tabParam === 'approvals' || tabParam === 'transactions' || tabParam === 'portfolio') {
      setWorkspaceTab(tabParam);
    }
  }, [tabParam]);

  const handleWorkspaceTabChange = (nextTab: AdminLoanWorkspaceTab) => {
    setWorkspaceTab(nextTab);
    if (nextTab === 'portfolio') {
      setSearchParams({}, { replace: true });
    } else {
      setSearchParams({ tab: nextTab }, { replace: true });
    }
  };
  const [loans, setLoans] = useState<MonitoredLoan[]>([]);
  const [groupApprovals, setGroupApprovals] = useState<CreditApplicant[]>([]);
  const [businessApprovals, setBusinessApprovals] = useState<BusinessLoanRecord[]>([]);
  const [transactions, setTransactions] = useState<LoanDisbursementTransaction[]>([]);
  const [statusFilter, setStatusFilter] = useState<'all' | 'Active' | 'Closed' | 'Pending Approval'>('all');
  const [disbursedDateFilter, setDisbursedDateFilter] = useState<string>(() => getTodayStr());
  const [searchQuery, setSearchQuery] = useState('');

  const selectedBranchLabel = useMemo(() => {
    if (!selectedBranchId || selectedBranchId === 'all') return 'All Branches';
    const matched = getStoredBranches().find(
      (b) =>
        matchBranchId(selectedBranchId, b.id) ||
        matchBranchId(selectedBranchId, b.code) ||
        matchBranchId(selectedBranchId, b.name)
    );
    return matched ? `${matched.name} (${matched.code || matched.id})` : selectedBranchId;
  }, [selectedBranchId]);
  const [selectedLoan, setSelectedLoan] = useState<MonitoredLoan | null>(null);
  const [selectedLoanEmiInput, setSelectedLoanEmiInput] = useState<string>('');
  const [approvalTarget, setApprovalTarget] = useState<AdminApprovalTarget | null>(null);
  const [utrInput, setUtrInput] = useState('');
  const [disbursementMode, setDisbursementMode] = useState<'NEFT' | 'IMPS' | 'RTGS' | 'Bank Transfer' | 'Cash Counter'>('NEFT');
  const [adminRemarks, setAdminRemarks] = useState('');
  const [adminManualEmiInput, setAdminManualEmiInput] = useState<string>('');
  const [isAdminEmiManual, setIsAdminEmiManual] = useState<boolean>(false);

  useEffect(() => {
    if (selectedLoan) {
      setSelectedLoanEmiInput(selectedLoan.weeklyAmount ? String(selectedLoan.weeklyAmount) : '');
    } else {
      setSelectedLoanEmiInput('');
    }
  }, [selectedLoan]);
  const [focusedRowIndex, setFocusedRowIndex] = useState<number>(0);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [isAdminActionBusy, setIsAdminActionBusy] = useState(false);
  const [returnToBmTarget, setReturnToBmTarget] = useState<AdminApprovalTarget | null>(null);
  const rowRefs = useRef<(HTMLTableRowElement | null)[]>([]);
  const searchInputRef = useRef<HTMLInputElement>(null);

  const reloadAdminWorkspace = () => {
    setLoans(getMonitoredLoans(selectedBranchId));
    setGroupApprovals(creditManagerService.getApplicationsForAdminFinalApproval(selectedBranchId || undefined));
    const bizList = businessLoanService.getLoans().filter((l) => {
      if (l.status !== 'BRANCH_VERIFIED') return false;
      if (!selectedBranchId || selectedBranchId === 'all') return true;
      return matchBranchId(selectedBranchId, l.branchId) || matchBranchId(selectedBranchId, l.branchName);
    });
    setBusinessApprovals(bizList);
    setTransactions(getLoanDisbursementTransactions(selectedBranchId));
  };

  // Load branch-filtered loans, Admin approvals queue, & disbursement ledger with live cloud sync
  useEffect(() => {
    reloadAdminWorkspace();
    void refreshMonitoringDataFromCloud(false).then(() => reloadAdminWorkspace());
    const handleSync = () => reloadAdminWorkspace();
    window.addEventListener('glf-loans-updated', handleSync);
    window.addEventListener('glf_credit_manager_updated', handleSync);
    window.addEventListener('glf-business-loan-updated', handleSync);
    window.addEventListener('glf-loan-transactions-updated', handleSync);
    window.addEventListener('glf-branch-switched', handleSync);
    window.addEventListener('storage', handleSync);
    return () => {
      window.removeEventListener('glf-loans-updated', handleSync);
      window.removeEventListener('glf_credit_manager_updated', handleSync);
      window.removeEventListener('glf-business-loan-updated', handleSync);
      window.removeEventListener('glf-loan-transactions-updated', handleSync);
      window.removeEventListener('glf-branch-switched', handleSync);
      window.removeEventListener('storage', handleSync);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedBranchId]);

  const handleRefreshLoans = async () => {
    setIsRefreshing(true);
    try {
      await Promise.allSettled([
        refreshMonitoringDataFromCloud(true),
        creditManagerService.syncFromSupabase(),
        businessLoanService.syncFromSupabase(),
      ]);
      reloadAdminWorkspace();
      addToast({
        type: 'info',
        title: 'Loan & TXN Workspace Synced',
        message: 'Portfolio, pending Admin approvals, and transaction ledger refreshed from live cloud.',
      });
    } finally {
      setIsRefreshing(false);
    }
  };

  const pendingAdminTotal = groupApprovals.length + businessApprovals.length;

  const openApproveModal = (target: AdminApprovalTarget) => {
    setApprovalTarget(target);
    setAdminRemarks('Approved by Admin. Ready for Branch Manager disbursement.');
    const initialEmi =
      target.kind === 'group'
        ? target.applicant.proposedEmi || 0
        : target.loan.exactEmiPerPeriod || 0;
    setAdminManualEmiInput(initialEmi > 0 ? String(initialEmi) : '');
    setIsAdminEmiManual(target.kind === 'group' ? Boolean(target.applicant.manualEmiOverride) : false);
  };

  const handleConfirmAdminDisbursement = (e: React.FormEvent) => {
    e.preventDefault();
    if (!approvalTarget || isAdminActionBusy) return;
    const parsedAdminEmi =
      isAdminEmiManual && adminManualEmiInput.trim() !== ''
        ? Math.round(Number(adminManualEmiInput) || 0)
        : undefined;
    if (isAdminEmiManual && (!parsedAdminEmi || parsedAdminEmi <= 0)) {
      addToast({ type: 'warning', title: 'Invalid EMI Amount', message: 'Enter a valid Installment EMI greater than 0.' });
      return;
    }

    setIsAdminActionBusy(true);
    try {
      if (approvalTarget.kind === 'group') {
        const updated = creditManagerService.adminApproveForDisbursement(approvalTarget.applicant.id, {
          remarks: adminRemarks.trim(),
          adminName: adminActorName,
          manualProposedEmi: parsedAdminEmi,
        });
        addToast({
          type: 'success',
          title: 'Approved, Ready for Disbursement ✓',
          message: `${updated.customerName} (${updated.id}) approved by Admin and sent to Branch Manager for disbursement.`,
        });
      } else {
        if (parsedAdminEmi) {
          const tenor = Math.max(1, Number(approvalTarget.loan.totalInstallmentsCount || approvalTarget.loan.tenureUnits || 1));
          const totalRepayable = parsedAdminEmi * tenor;
          businessLoanService.updateApplication(approvalTarget.loan.id, {
            exactEmiPerPeriod: parsedAdminEmi,
            totalRepayableAmount: totalRepayable,
            totalInterestPayable: Math.max(0, totalRepayable - (approvalTarget.loan.sanctionedAmount || 0)),
          });
        }
        const updated = businessLoanService.adminApproveForDisbursement(
          approvalTarget.loan.id,
          adminActorName,
          adminRemarks.trim()
        );
        addToast({
          type: 'success',
          title: 'Approved, Ready for Disbursement ✓',
          message: `${updated.customerName} (${updated.id}) approved by Admin and returned to Branch Manager for disbursement.`,
        });
      }

      setApprovalTarget(null);
      reloadAdminWorkspace();
    } catch (err: any) {
      addToast({
        type: 'warning',
        title: 'Approval Blocked',
        message: err?.message || 'Unable to approve application.',
      });
    } finally {
      setIsAdminActionBusy(false);
    }
  };

  const handleConfirmAdminReturnToBm = (notes: string) => {
    if (!returnToBmTarget || isAdminActionBusy) return;
    setIsAdminActionBusy(true);
    try {
      if (returnToBmTarget.kind === 'group') {
        creditManagerService.returnApplicationForCorrection({
          id: returnToBmTarget.applicant.id,
          fromRole: 'admin',
          toRole: 'branch_manager',
          notes,
          actorName: adminActorName,
        });
        addToast({
          type: 'info',
          title: 'Returned to Branch Manager',
          message: `${returnToBmTarget.applicant.customerName} returned to Branch Manager with mandatory notes.`,
        });
      } else {
        const biz = returnToBmTarget.loan;
        const updated = businessLoanService.updateApplication(biz.id, {
          status: 'SUBMITTED_BY_CRO',
          bmRemarks: `Returned by Admin (${adminActorName}): ${notes}`,
          returnReason: notes,
        });
        businessLoanService.syncToCreditManager(updated);
        addToast({
          type: 'info',
          title: 'Returned to Branch Manager',
          message: `${biz.customerName} (${biz.id}) returned to Branch Manager with notes.`,
        });
      }
      setReturnToBmTarget(null);
      setApprovalTarget(null);
      reloadAdminWorkspace();
    } catch (err: any) {
      addToast({
        type: 'warning',
        title: 'Return Failed',
        message: err?.message || 'Could not return application to Branch Manager.',
      });
    } finally {
      setIsAdminActionBusy(false);
    }
  };

  const handleRejectPendingGroupLoan = (app: CreditApplicant) => {
    if (isAdminActionBusy) return;
    setIsAdminActionBusy(true);
    try {
      const reason = adminRemarks.trim() || 'Held / rejected at Admin final audit stage.';
      creditManagerService.adminRejectApplication(app.id, reason, adminActorName);
      addToast({
        type: 'error',
        title: 'Application Held by Admin',
        message: `${app.customerName} (${app.id}) rejected at Admin final approval.`,
      });
      setApprovalTarget(null);
      reloadAdminWorkspace();
    } catch (err: any) {
      addToast({
        type: 'warning',
        title: 'Action Blocked',
        message: err?.message || 'Unable to reject application.',
      });
    } finally {
      setIsAdminActionBusy(false);
    }
  };

  const handleExportTransactionsCsv = () => {
    const headers = ['TXN ID', 'Date', 'Category', 'App ID', 'Customer', 'Phone', 'Branch', 'Cycle', 'Principal', 'Net Disbursed', 'Installment', 'Tenor', 'Mode', 'UTR', 'Admin Approved By'];
    const rows = filteredTransactions.map((t) => [
      t.id,
      t.disbursedAt.slice(0, 10),
      t.loanCategory,
      t.applicationNumber,
      t.customerName,
      t.customerPhone || '',
      t.branchName,
      t.repaymentFrequency,
      String(t.principalAmount),
      String(t.netDisbursedAmount),
      String(t.installmentAmount),
      String(t.tenorUnits),
      t.disbursementMode,
      t.utrNumber,
      t.approvedByAdmin,
    ]);
    const csv = [headers, ...rows]
      .map((row) => row.map((v) => `"${String(v).replace(/"/g, '""')}"`).join(','))
      .join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `glf_disbursement_transactions_${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  // Keep focusedRowIndex within bounds
  useEffect(() => {
    setFocusedRowIndex((prev) => {
      if (loans.length === 0) return 0;
      return Math.min(prev, Math.max(0, loans.length - 1));
    });
  }, [loans.length]);

  const fmt = (num: number) => `₹${num.toLocaleString('en-IN')}`;

  // Portfolio KPI metrics (date-aware when Disbursed Date filter is active)
  const dateScopedLoans = useMemo(() => {
    if (!disbursedDateFilter) return loans;
    return loans.filter((l) => (l.startDate || '').trim().slice(0, 10) === disbursedDateFilter);
  }, [loans, disbursedDateFilter]);

  const filteredTransactions = useMemo(() => {
    if (!disbursedDateFilter) return transactions;
    return transactions.filter((t) => (t.disbursedAt || '').trim().slice(0, 10) === disbursedDateFilter);
  }, [transactions, disbursedDateFilter]);

  const stats = useMemo(() => {
    const totalPrincipal = dateScopedLoans.reduce((acc, l) => acc + (l.principalAmount || 0), 0);
    const totalOutstanding = dateScopedLoans.reduce((acc, l) => acc + (l.outstandingAmount || 0), 0);
    const totalRepaid = dateScopedLoans.reduce((acc, l) => acc + (l.paidAmount || 0), 0);
    const activeCount = dateScopedLoans.filter((l) => l.status === 'Active').length;
    const closedCount = dateScopedLoans.filter((l) => l.status === 'Closed').length;
    const pendingCount = dateScopedLoans.filter((l) => l.status === 'Pending Approval').length;
    const weeklyDemand = dateScopedLoans
      .filter((l) => l.status === 'Active')
      .reduce((acc, l) => acc + (l.weeklyAmount || 0), 0);
    const recoveryRate = totalPrincipal > 0 ? Math.round((totalRepaid / totalPrincipal) * 100) : 0;

    return {
      totalPrincipal,
      totalOutstanding,
      totalRepaid,
      activeCount,
      closedCount,
      pendingCount,
      weeklyDemand,
      recoveryRate,
    };
  }, [dateScopedLoans]);

  // Filter loans
  const filteredLoans = useMemo(() => {
    const q = searchQuery.toLowerCase().trim();
    return dateScopedLoans.filter((l) => {
      const matchesStatus = statusFilter === 'all' || l.status === statusFilter;
      const matchesSearch =
        !q ||
        l.id.toLowerCase().includes(q) ||
        l.customerName.toLowerCase().includes(q) ||
        l.customerId.toLowerCase().includes(q) ||
        l.planName.toLowerCase().includes(q) ||
        (l.branchName && l.branchName.toLowerCase().includes(q));
      return matchesStatus && matchesSearch;
    });
  }, [dateScopedLoans, statusFilter, searchQuery]);

  const isAnyFilterActive =
    statusFilter !== 'all' || searchQuery.trim().length > 0 || disbursedDateFilter !== getTodayStr();

  const handleResetFilters = () => {
    setStatusFilter('all');
    setSearchQuery('');
    setDisbursedDateFilter(getTodayStr());
  };

  // Keyboard Navigation: Up/Down row highlight, Enter to inspect, Esc to close, Left/Right in modal
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const isInput =
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.isContentEditable);

      if (e.key === 'Escape') {
        if (selectedLoan) {
          setSelectedLoan(null);
          return;
        }
        if (isInput) {
          target?.blur();
          return;
        }
      }

      // If user presses '/' when not in input, focus search box
      if (e.key === '/' && !isInput && !selectedLoan) {
        e.preventDefault();
        searchInputRef.current?.focus();
        return;
      }

      if (isInput) return;

      // Inside Modal: Left / Right / Up / Down / PageUp / PageDown cycles records
      if (selectedLoan) {
        const curIdx = filteredLoans.findIndex((l) => l.id === selectedLoan.id);
        if (e.key === 'ArrowRight' || e.key === 'ArrowDown' || e.key === 'PageDown') {
          e.preventDefault();
          if (filteredLoans.length > 0) {
            const nextIdx = curIdx >= 0 && curIdx < filteredLoans.length - 1 ? curIdx + 1 : 0;
            setSelectedLoan(filteredLoans[nextIdx]);
            setFocusedRowIndex(nextIdx);
            rowRefs.current[nextIdx]?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
          }
        } else if (e.key === 'ArrowLeft' || e.key === 'ArrowUp' || e.key === 'PageUp') {
          e.preventDefault();
          if (filteredLoans.length > 0) {
            const prevIdx = curIdx > 0 ? curIdx - 1 : filteredLoans.length - 1;
            setSelectedLoan(filteredLoans[prevIdx]);
            setFocusedRowIndex(prevIdx);
            rowRefs.current[prevIdx]?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
          }
        }
        return;
      }

      // Table Row navigation when modal is NOT open
      if (filteredLoans.length === 0) return;

      if (e.key === 'ArrowDown') {
        e.preventDefault();
        setFocusedRowIndex((prev) => {
          const next = Math.min(filteredLoans.length - 1, prev + 1);
          rowRefs.current[next]?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
          return next;
        });
      } else if (e.key === 'ArrowUp') {
        e.preventDefault();
        setFocusedRowIndex((prev) => {
          const next = Math.max(0, prev - 1);
          rowRefs.current[next]?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
          return next;
        });
      } else if (e.key === 'Enter') {
        e.preventDefault();
        const item = filteredLoans[focusedRowIndex];
        if (item) setSelectedLoan(item);
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [selectedLoan, filteredLoans, focusedRowIndex]);

  return (
    <motion.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      className="p-3 sm:p-5 lg:p-6 flex flex-col gap-5 pb-12 font-sans max-w-full text-[#0B1F3A]"
    >
      {/* Shared Navigation Header */}
      <MonitoringNav currentTab="loans" />

      {/* ── ADMIN WORKSPACE MODE SWITCHER (Portfolio / Stage-4 Approvals / TXN Ledger) ── */}
      <div className="bg-white rounded-2xl border border-slate-200/90 p-2 shadow-[0_2px_8px_rgba(11,31,58,0.04)] flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            onClick={() => handleWorkspaceTabChange('portfolio')}
            className={`px-3.5 py-2 rounded-xl text-xs font-bold inline-flex items-center gap-2 transition-all cursor-pointer ${
              workspaceTab === 'portfolio'
                ? 'bg-[#0B1F3A] text-white shadow-xs'
                : 'text-slate-600 hover:text-[#0B1F3A] hover:bg-slate-100'
            }`}
          >
            <Landmark size={14} className={workspaceTab === 'portfolio' ? 'text-[#D4AF37]' : ''} />
            <span>Loan Portfolio Oversight</span>
            <span className={`px-2 py-0.5 rounded-full text-[10.5px] font-manrope tabular-nums ${
              workspaceTab === 'portfolio' ? 'bg-white/15 text-[#F5D061]' : 'bg-slate-100 text-slate-700'
            }`}>
              {loans.length}
            </span>
          </button>

          <button
            type="button"
            onClick={() => handleWorkspaceTabChange('approvals')}
            className={`px-3.5 py-2 rounded-xl text-xs font-bold inline-flex items-center gap-2 transition-all cursor-pointer ${
              workspaceTab === 'approvals'
                ? 'bg-[#0B1F3A] text-white shadow-xs'
                : 'text-slate-600 hover:text-[#0B1F3A] hover:bg-slate-100'
            }`}
          >
            <ShieldCheck size={14} className={workspaceTab === 'approvals' ? 'text-[#D4AF37]' : ''} />
            <span>Pending Admin Final Approval &amp; TXN</span>
            <span className={`px-2 py-0.5 rounded-full text-[10.5px] font-manrope tabular-nums ${
              workspaceTab === 'approvals'
                ? 'bg-white/15 text-[#F5D061]'
                : pendingAdminTotal > 0
                ? 'bg-amber-100 text-amber-800 border border-amber-300'
                : 'bg-slate-100 text-slate-700'
            }`}>
              {pendingAdminTotal}
            </span>
          </button>

          <button
            type="button"
            onClick={() => handleWorkspaceTabChange('transactions')}
            className={`px-3.5 py-2 rounded-xl text-xs font-bold inline-flex items-center gap-2 transition-all cursor-pointer ${
              workspaceTab === 'transactions'
                ? 'bg-[#0B1F3A] text-white shadow-xs'
                : 'text-slate-600 hover:text-[#0B1F3A] hover:bg-slate-100'
            }`}
          >
            <Receipt size={14} className={workspaceTab === 'transactions' ? 'text-[#D4AF37]' : ''} />
            <span>Disbursement Transactions Ledger</span>
            <span className={`px-2 py-0.5 rounded-full text-[10.5px] font-manrope tabular-nums ${
              workspaceTab === 'transactions' ? 'bg-white/15 text-[#F5D061]' : 'bg-emerald-50 text-emerald-700 border border-emerald-200'
            }`}>
              {filteredTransactions.length}
            </span>
          </button>
        </div>

        <span className="text-[11px] font-semibold text-slate-500 px-2 hidden md:inline">
          Hierarchy: CRO &rarr; CM &rarr; BM &rarr; <strong className="text-[#0B1F3A]">Admin Final Approval &amp; TXN Release</strong>
        </span>
      </div>

      {workspaceTab === 'portfolio' && (
        <>
      {pendingAdminTotal > 0 && (
        <div className="rounded-2xl bg-amber-50 border border-amber-200 px-4 sm:px-5 py-3 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 text-xs">
            <span className="w-7 h-7 rounded-lg bg-amber-500 text-white flex items-center justify-center shrink-0 font-bold">
              {pendingAdminTotal}
            </span>
            <div>
              <p className="font-bold text-[#0B1F3A]">
                {pendingAdminTotal} Loan Application{pendingAdminTotal === 1 ? '' : 's'} Ready for Admin Final Approval &amp; Amount Release
              </p>
              <p className="text-[11px] text-amber-900">
                Verified by Credit Manager &amp; sanctioned by Branch Manager. Release UTR / Transaction to disburse funds.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => handleWorkspaceTabChange('approvals')}
            className="px-3.5 py-2 rounded-xl bg-[#0B1F3A] hover:bg-[#132C50] text-white font-bold text-xs inline-flex items-center gap-1.5 cursor-pointer shadow-xs"
          >
            <ShieldCheck size={13} className="text-[#D4AF37]" />
            <span>Open Final Approval Queue</span>
          </button>
        </div>
      )}
      {/* ── 1. EXECUTIVE KPI SUMMARY (DISBURSEMENT OUTGOING SUMMARY) ── */}
      <div className="bg-gradient-to-r from-[#0B1F3A] via-[#122C4F] to-[#0B1F3A] rounded-2xl p-4 sm:p-5 text-white border border-[#D4AF37]/30 flex flex-wrap items-center justify-between gap-4 shadow-sm">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-[10.5px] font-bold uppercase tracking-wider text-[#F5D061]">
              Admin Loan Disbursement Summary
            </span>
            <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-white/10 border border-[#D4AF37]/40 text-[10.5px] font-bold text-white">
              <Building2 size={11} className="text-[#F5D061]" />
              <span>{selectedBranchLabel}</span>
            </span>
          </div>
          <p className="text-xs text-slate-200 mt-1">
            Disbursed count and total outgoing funds for <strong className="text-white">{selectedBranchLabel}</strong>{' '}
            {disbursedDateFilter ? `on ${disbursedDateFilter}` : '(All Dates)'}.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-4 sm:gap-6">
          <div className="flex items-center gap-1.5 bg-white/10 border border-white/20 rounded-xl px-2.5 py-1.5">
            <Calendar size={13} className="text-[#F5D061]" />
            <input
              type="date"
              value={disbursedDateFilter}
              onChange={(e) => setDisbursedDateFilter(e.target.value)}
              aria-label="Filter disbursed loans by date"
              className="bg-transparent text-xs font-bold text-white focus:outline-none cursor-pointer [color-scheme:dark]"
            />
            {disbursedDateFilter ? (
              <button
                type="button"
                onClick={() => setDisbursedDateFilter('')}
                className="px-2 py-0.5 rounded-md bg-white/15 hover:bg-white/25 text-[10px] font-bold text-[#F5D061] cursor-pointer"
              >
                All Dates
              </button>
            ) : (
              <button
                type="button"
                onClick={() => setDisbursedDateFilter(getTodayStr())}
                className="px-2 py-0.5 rounded-md bg-[#D4AF37] text-[#0B1F3A] text-[10px] font-extrabold cursor-pointer"
              >
                Today Only
              </button>
            )}
          </div>
          <div>
            <span className="text-[10px] uppercase tracking-wider text-slate-300 block">Loans Disbursed</span>
            <strong className="text-xl font-black text-white font-manrope tabular-nums">
              {Math.max(dateScopedLoans.length, filteredTransactions.length)} Loans
            </strong>
          </div>
          <div className="h-8 w-px bg-white/15 hidden sm:block" />
          <div>
            <span className="text-[10px] uppercase tracking-wider text-slate-300 block">Total Outgoing Amount</span>
            <strong className="text-xl font-black text-[#F5D061] font-manrope tabular-nums">
              {fmt(
                filteredTransactions.length > 0
                  ? filteredTransactions.reduce((sum, t) => sum + (Number(t.principalAmount) || 0), 0)
                  : stats.totalPrincipal
              )}
            </strong>
          </div>
        </div>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        {/* Card 1: Total Portfolio Outlay */}
        <div className="bg-white rounded-2xl border border-slate-200/90 hover:border-slate-300 shadow-[0_2px_8px_rgba(11,31,58,0.04)] p-4 sm:p-5 flex flex-col justify-between transition-colors min-h-[136px]">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[11px] font-bold text-slate-500 uppercase tracking-wider leading-tight">
              Total Portfolio Outlay
            </span>
            <div className="w-9 h-9 rounded-xl bg-[#FAF8F3] text-[#8A6A16] border border-[#E6D5A7] flex items-center justify-center shrink-0">
              <Landmark size={16} />
            </div>
          </div>
          <div className="my-2.5 flex items-baseline justify-between gap-2">
            <span className="text-2xl font-manrope font-extrabold tracking-tight text-[#0B1F3A] tabular-nums">
              {fmt(stats.totalPrincipal)}
            </span>
            <span className="text-[10.5px] font-semibold text-blue-700 bg-blue-50 px-2 py-0.5 rounded-full border border-blue-200/80 whitespace-nowrap font-manrope tabular-nums">
              {dateScopedLoans.length} Loans
            </span>
          </div>
          <div className="pt-2.5 border-t border-slate-100 flex items-center gap-1.5 text-[11.5px] text-slate-500 font-medium truncate">
            <span className="w-1.5 h-1.5 rounded-full bg-[#D4AF37] shrink-0" />
            <span className="truncate">Total sanctioned loan capital</span>
          </div>
        </div>

        {/* Card 2: Active Outstanding */}
        <div className="bg-white rounded-2xl border border-slate-200/90 hover:border-slate-300 shadow-[0_2px_8px_rgba(11,31,58,0.04)] p-4 sm:p-5 flex flex-col justify-between transition-colors min-h-[136px]">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[11px] font-bold text-slate-500 uppercase tracking-wider leading-tight">
              Active Outstanding
            </span>
            <div className="w-9 h-9 rounded-xl bg-amber-50 text-amber-700 border border-amber-200/70 flex items-center justify-center shrink-0">
              <AlertTriangle size={16} />
            </div>
          </div>
          <div className="my-2.5 flex items-baseline justify-between gap-2">
            <span className="text-2xl font-manrope font-extrabold tracking-tight text-[#0B1F3A] tabular-nums">
              {fmt(stats.totalOutstanding)}
            </span>
            <span className="text-[10.5px] font-semibold text-amber-800 bg-amber-50 px-2 py-0.5 rounded-full border border-amber-200/80 whitespace-nowrap font-manrope tabular-nums">
              {stats.activeCount} Active
            </span>
          </div>
          <div className="pt-2.5 border-t border-slate-100 flex items-center gap-1.5 text-[11.5px] text-slate-500 font-medium truncate">
            <span className="w-1.5 h-1.5 rounded-full bg-amber-500 shrink-0" />
            <span className="truncate">Remaining uncollected balance</span>
          </div>
        </div>

        {/* Card 3: Recovered Capital */}
        <div className="bg-white rounded-2xl border border-slate-200/90 hover:border-slate-300 shadow-[0_2px_8px_rgba(11,31,58,0.04)] p-4 sm:p-5 flex flex-col justify-between transition-colors min-h-[136px]">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[11px] font-bold text-slate-500 uppercase tracking-wider leading-tight">
              Recovered Capital
            </span>
            <div className="w-9 h-9 rounded-xl bg-emerald-50 text-emerald-700 border border-emerald-200/70 flex items-center justify-center shrink-0">
              <CheckCircle2 size={16} />
            </div>
          </div>
          <div className="my-2.5 flex items-baseline justify-between gap-2">
            <span className="text-2xl font-manrope font-extrabold tracking-tight text-[#0B1F3A] tabular-nums">
              {fmt(stats.totalRepaid)}
            </span>
            <span className="text-[10.5px] font-semibold text-emerald-700 bg-emerald-50 px-2 py-0.5 rounded-full border border-emerald-200/80 whitespace-nowrap font-manrope tabular-nums">
              {stats.recoveryRate}% Ratio
            </span>
          </div>
          <div className="pt-2.5 border-t border-slate-100 flex items-center gap-1.5 text-[11.5px] text-slate-500 font-medium truncate">
            <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 shrink-0" />
            <span className="truncate">Principal &amp; interest repaid to date</span>
          </div>
        </div>

        {/* Card 4: Weekly Demand Run */}
        <div className="bg-white rounded-2xl border border-slate-200/90 hover:border-slate-300 shadow-[0_2px_8px_rgba(11,31,58,0.04)] p-4 sm:p-5 flex flex-col justify-between transition-colors min-h-[136px]">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[11px] font-bold text-slate-500 uppercase tracking-wider leading-tight">
              Weekly Demand Run
            </span>
            <div className="w-9 h-9 rounded-xl bg-slate-100 text-[#0B1F3A] border border-slate-200 flex items-center justify-center shrink-0">
              <Calendar size={16} />
            </div>
          </div>
          <div className="my-2.5 flex items-baseline justify-between gap-2">
            <span className="text-2xl font-manrope font-extrabold tracking-tight text-[#0B1F3A] tabular-nums">
              {fmt(stats.weeklyDemand)}
            </span>
            <span className="text-[10.5px] font-semibold text-[#0B1F3A] bg-[#FAF8F3] px-2 py-0.5 rounded-full border border-[#E6D5A7] whitespace-nowrap">
              Scheduled Cycle
            </span>
          </div>
          <div className="pt-2.5 border-t border-slate-100 flex items-center gap-1.5 text-[11.5px] text-slate-500 font-medium truncate">
            <span className="w-1.5 h-1.5 rounded-full bg-[#0B1F3A] shrink-0" />
            <span className="truncate">{stats.activeCount} active borrowers in weekly run</span>
          </div>
        </div>
      </div>

      {/* ── 2. SINGLE-ROW BALANCED FILTER & SEARCH TOOLBAR ── */}
      <div className="bg-white rounded-2xl border border-slate-200/90 p-3.5 shadow-[0_2px_8px_rgba(11,31,58,0.04)] flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        {/* Status Filter Pills */}
        <div className="inline-flex flex-wrap items-center gap-1 p-1 rounded-xl bg-slate-100/90 border border-slate-200/80">
          {[
            { key: 'all', label: 'All Loans', count: dateScopedLoans.length },
            { key: 'Active', label: 'Active Loans', count: stats.activeCount },
            { key: 'Closed', label: 'Closed Loans', count: stats.closedCount },
            { key: 'Pending Approval', label: 'Under Review', count: stats.pendingCount },
          ].map((tab) => {
            const isActive = statusFilter === tab.key;
            return (
              <button
                key={tab.key}
                type="button"
                onClick={() => setStatusFilter(tab.key as any)}
                className={`px-3 py-1.5 rounded-lg text-xs font-bold whitespace-nowrap transition-all cursor-pointer flex items-center gap-1.5 shrink-0 ${
                  isActive
                    ? 'bg-[#0B1F3A] text-white shadow-2xs'
                    : 'text-slate-600 hover:text-[#0B1F3A] hover:bg-white/80'
                }`}
              >
                <span>{tab.label}</span>
                <span
                  className={`px-1.5 py-0.5 rounded-full text-[10.5px] font-manrope font-bold tabular-nums ${
                    isActive ? 'bg-white/15 text-[#F5D061]' : 'bg-white border border-slate-200/80 text-slate-700'
                  }`}
                >
                  {tab.count}
                </span>
              </button>
            );
          })}
        </div>

        {/* Search, Refresh & Reset Controls */}
        <div className="flex items-center gap-2 flex-1 lg:max-w-lg lg:justify-end">
          <div className="relative flex-1 min-w-[200px]">
            <Search size={14} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none" />
            <input
              ref={searchInputRef}
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search loan ID, borrower, customer ID, or plan..."
              className="w-full h-9 pl-9 pr-9 rounded-xl bg-white border border-slate-200/90 hover:border-slate-300 focus:border-[#D4AF37] focus:ring-2 focus:ring-[#D4AF37]/20 text-xs text-[#0B1F3A] focus:outline-none transition-all placeholder:text-slate-400 font-semibold"
            />
            {searchQuery ? (
              <button
                type="button"
                onClick={() => setSearchQuery('')}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 p-0.5 rounded-full text-slate-400 hover:text-slate-600 hover:bg-slate-200/70 transition-colors cursor-pointer"
                title="Clear search"
              >
                <X size={13} />
              </button>
            ) : (
              <kbd className="hidden sm:inline-flex items-center justify-center px-1.5 py-0.5 rounded bg-slate-50 border border-slate-200 text-[10px] font-manrope font-bold text-slate-400 absolute right-2.5 top-1/2 -translate-y-1/2 pointer-events-none">
                /
              </kbd>
            )}
          </div>

          <button
            type="button"
            onClick={handleRefreshLoans}
            className="h-9 px-3 rounded-xl bg-white hover:bg-slate-50 border border-slate-200 hover:border-slate-300 text-[#0B1F3A] text-xs font-bold inline-flex items-center gap-1.5 transition-all cursor-pointer shrink-0 shadow-2xs"
            title="Refresh monitored loans"
          >
            <RefreshCw size={13} className={`text-[#8A6A16] ${isRefreshing ? 'animate-spin' : ''}`} />
            <span className="hidden sm:inline">Refresh</span>
          </button>

          {isAnyFilterActive && (
            <button
              type="button"
              onClick={handleResetFilters}
              className="h-9 inline-flex items-center gap-1 px-2.5 rounded-xl bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200 text-xs font-bold transition-all cursor-pointer whitespace-nowrap shrink-0"
              title="Reset all filters"
            >
              <RotateCcw size={12} />
              <span>Reset</span>
            </button>
          )}
        </div>
      </div>

      {/* ── 3. MAIN LOAN MONITORING TABLE ── */}
      <div className="bg-white rounded-2xl border border-slate-200/90 shadow-[0_2px_8px_rgba(11,31,58,0.04)] overflow-hidden">
        {/* Table Title Bar */}
        <div className="bg-gradient-to-r from-[#0B1F3A] via-[#102A4C] to-[#0B1F3A] border-b border-[#D4AF37]/30 px-5 sm:px-6 py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <h2 className="text-xs sm:text-sm font-bold text-white tracking-wider uppercase font-sans">
              LOAN MONITORING &amp; DISBURSEMENT PORTFOLIO
            </h2>
          </div>
          <div className="flex items-center gap-3">
            <span className="px-2.5 py-0.5 rounded-full bg-white/10 border border-white/15 text-[11px] text-slate-200 font-manrope font-semibold tabular-nums">
              {filteredLoans.length} of {dateScopedLoans.length} loans
            </span>
            <div className="hidden sm:inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-emerald-500/15 text-emerald-300 text-[11px] font-semibold border border-emerald-400/30">
              <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse" />
              <span>Live Sync Active</span>
            </div>
          </div>
        </div>

        {/* Table Content */}
        <div className="overflow-x-auto w-full custom-scrollbar">
          {filteredLoans.length === 0 ? (
            loans.length === 0 ? (
              <div className="py-14 px-6 text-center flex flex-col items-center justify-center">
                <div className="w-14 h-14 rounded-2xl bg-[#FAF8F3] border border-[#E6D5A7] flex items-center justify-center text-[#8A6A16] shadow-2xs mb-4">
                  <Landmark size={24} />
                </div>
                <h3 className="text-base font-extrabold text-[#0B1F3A] font-display">
                  No Loan Accounts Recorded
                </h3>
                <p className="text-xs text-slate-500 max-w-md mt-1.5 leading-relaxed">
                  {selectedBranchId
                    ? 'No loans found for the selected branch context.'
                    : 'Sanctioned and under-review loan accounts will appear here automatically once loans are originated or synced.'}
                </p>
                <div className="mt-4 flex flex-wrap items-center justify-center gap-2">
                  {['Portfolio Outlay', '4-Stage Approval', 'Weekly Schedules'].map((scope) => (
                    <span
                      key={scope}
                      className="bg-[#FAF8F3] border border-[#E6D5A7]/70 text-[#0B1F3A] text-[11px] font-semibold px-3 py-1 rounded-full"
                    >
                      {scope}
                    </span>
                  ))}
                </div>
                <button
                  type="button"
                  onClick={handleRefreshLoans}
                  className="mt-5 inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-white hover:bg-slate-50 border border-slate-200 hover:border-slate-300 text-[#0B1F3A] text-xs font-bold shadow-2xs transition-all cursor-pointer"
                >
                  <RefreshCw size={13} className={`text-[#8A6A16] ${isRefreshing ? 'animate-spin' : ''}`} />
                  <span>Refresh Portfolio</span>
                </button>
              </div>
            ) : (
              <div className="py-14 px-6 text-center flex flex-col items-center justify-center">
                <div className="w-14 h-14 rounded-2xl bg-slate-100 border border-slate-200 flex items-center justify-center text-[#0B1F3A] mb-4">
                  <Search size={22} />
                </div>
                <h3 className="text-base font-extrabold text-[#0B1F3A] font-display">
                  No Matching Loan Accounts
                </h3>
                <p className="text-xs text-slate-500 max-w-md mt-1.5 leading-relaxed">
                  No loan records match your current search query or status filter. Clear filters to view the full monitored portfolio.
                </p>
                <button
                  type="button"
                  onClick={handleResetFilters}
                  className="mt-5 inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#0B1F3A] hover:bg-[#163864] text-white border border-[#D4AF37]/40 text-xs font-bold shadow-xs transition-all cursor-pointer"
                >
                  <RotateCcw size={13} className="text-[#D4AF37]" />
                  <span>Clear All Filters</span>
                </button>
              </div>
            )
          ) : (
            <table className="w-full text-left text-xs border-collapse min-w-[1360px] font-sans">
              <thead>
                <tr className="bg-[#FAF8F3] border-b border-[#E6D5A7]/70 text-[#0B1F3A]/75 font-bold text-[10.5px] uppercase tracking-wider select-none">
                  <th className="py-3.5 px-5 text-left whitespace-nowrap min-w-[130px]">LOAN ACCOUNT</th>
                  <th className="py-3.5 px-5 text-left whitespace-nowrap min-w-[140px]">DISBURSED DATE</th>
                  <th className="py-3.5 px-5 text-left whitespace-nowrap min-w-[180px]">BRANCH</th>
                  <th className="py-3.5 px-5 text-left whitespace-nowrap min-w-[220px]">BORROWER / CUSTOMER</th>
                  <th className="py-3.5 px-5 text-left whitespace-nowrap min-w-[210px]">FINANCING PLAN</th>
                  <th className="py-3.5 px-4 text-center whitespace-nowrap min-w-[140px]">APPROVAL &amp; STATUS</th>
                  <th className="py-3.5 px-5 text-right whitespace-nowrap min-w-[170px]">OUTSTANDING &amp; REPAID</th>
                  <th className="py-3.5 px-5 text-center whitespace-nowrap min-w-[150px]">WEEKLY SCHEDULE</th>
                  <th className="py-3.5 px-4 text-center whitespace-nowrap min-w-[100px]">ACTION</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#F1F5F9]">
                {filteredLoans.map((loan, idx) => {
                  const paidPct =
                    loan.principalAmount > 0
                      ? Math.min(100, Math.round((loan.paidAmount / loan.principalAmount) * 100))
                      : 0;

                  const isFocused = focusedRowIndex === idx;

                  return (
                    <tr
                      key={loan.id}
                      ref={(el) => { rowRefs.current[idx] = el; }}
                      onClick={() => setFocusedRowIndex(idx)}
                      className={`transition-all group align-middle cursor-pointer ${
                        isFocused
                          ? 'bg-[#FAF8F3] ring-1 ring-inset ring-[#D4AF37]/80'
                          : idx % 2 === 1
                          ? 'bg-slate-50/35 hover:bg-[#FAF8F3]/75'
                          : 'bg-white hover:bg-[#FAF8F3]/75'
                      }`}
                    >
                      {/* 1. LOAN ACCOUNT */}
                      <td className="py-3.5 px-5 text-left whitespace-nowrap min-w-[130px]">
                        <div className="flex items-center gap-2">
                          {isFocused && (
                            <div className="w-1.5 h-6 bg-[#D4AF37] rounded-full shrink-0 -ml-2" title="Focused row (Enter to view)" />
                          )}
                          <div>
                            <div className="font-bold text-[#0B1F3A] font-mono text-xs tracking-wider">{loan.id}</div>
                            <div className="text-[10px] font-bold text-blue-700 bg-blue-50/80 px-1.5 py-0.5 rounded border border-blue-200/60 inline-flex items-center gap-1 mt-1">
                              <CreditCard size={10} className="text-blue-600" />
                              <span>Loan ID</span>
                            </div>
                          </div>
                        </div>
                      </td>

                      {/* 2. DISBURSED DATE */}
                      <td className="py-3.5 px-5 text-left whitespace-nowrap min-w-[140px]">
                        <div className="font-bold text-[#0B1F3A] font-manrope text-xs flex items-center gap-1.5">
                          <Calendar size={12} className="text-[#D4AF37] shrink-0" />
                          <span>{loan.startDate}</span>
                        </div>
                        <div className="text-[10.5px] text-slate-400 font-sans mt-0.5">
                          Disbursement Date
                        </div>
                      </td>

                      {/* 3. BRANCH */}
                      <td className="py-3.5 px-5 text-left whitespace-nowrap min-w-[180px]">
                        <div className="font-bold text-[#0B1F3A] text-xs flex items-center gap-1.5 truncate max-w-[180px]">
                          <Building2 size={12} className="text-[#D4AF37] shrink-0" />
                          <span>{loan.branchName.split('-')[0]?.trim() || loan.branchName}</span>
                        </div>
                        <div className="text-[10.5px] text-slate-500 font-sans mt-0.5">
                          {loan.branchName.includes('-') ? loan.branchName.split('-')[1]?.trim() : loan.branchId}
                        </div>
                      </td>

                      {/* 2. BORROWER / CUSTOMER */}
                      <td className="py-3.5 px-5 text-left whitespace-nowrap min-w-[240px]">
                        <div className="flex items-center gap-3">
                          <Avatar
                            name={loan.customerName}
                            size="sm"
                            className="shrink-0 ring-1 ring-slate-200/80 shadow-2xs"
                          />
                          <div>
                            <div className="font-bold text-[#0B1F3A] text-xs">{loan.customerName}</div>
                            <div className="text-[11px] text-slate-500 font-mono mt-0.5">
                              ID: {loan.customerId}
                            </div>
                          </div>
                        </div>
                      </td>

                      {/* 3. FINANCING PLAN */}
                      <td className="py-3.5 px-5 text-left whitespace-nowrap min-w-[220px]">
                        <span className="font-bold text-[#0B1F3A] text-xs block">{loan.planName}</span>
                        <div className="text-[11px] text-slate-500 font-manrope font-semibold mt-0.5">
                          Principal: <span className="text-[#0B1F3A] font-bold">{fmt(loan.principalAmount)}</span>
                        </div>
                      </td>

                      {/* 4. APPROVAL & STATUS */}
                      <td className="py-3.5 px-4 text-center whitespace-nowrap min-w-[150px]">
                        <span
                          className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-bold ${
                            loan.status === 'Active'
                              ? 'bg-emerald-50 text-emerald-700 border border-emerald-300'
                              : loan.status === 'Closed'
                              ? 'bg-blue-50 text-blue-700 border border-blue-300'
                              : 'bg-amber-50 text-amber-800 border border-amber-300'
                          }`}
                        >
                          <span
                            className={`w-1.5 h-1.5 rounded-full ${
                              loan.status === 'Active'
                                ? 'bg-emerald-500'
                                : loan.status === 'Closed'
                                ? 'bg-blue-500'
                                : 'bg-amber-500'
                            }`}
                          />
                          <span>{loan.status}</span>
                        </span>
                        <div className="text-[10.5px] text-slate-400 font-medium mt-1">
                          {loan.approvalStage || 'Disbursed'}
                        </div>
                      </td>

                      {/* 5. OUTSTANDING & REPAID */}
                      <td className="py-3.5 px-5 text-right whitespace-nowrap min-w-[180px]">
                        <div className="font-manrope font-extrabold text-sm text-[#0B1F3A] tabular-nums">
                          {fmt(loan.outstandingAmount)}
                        </div>
                        <div className="text-[11px] text-emerald-700 font-manrope font-semibold mt-0.5">
                          Repaid: {fmt(loan.paidAmount)}
                        </div>
                        {/* Repayment Progress Bar */}
                        <div className="w-28 ml-auto mt-1 bg-slate-100 rounded-full h-1.5 overflow-hidden">
                          <div
                            className="bg-emerald-500 h-full rounded-full transition-all duration-300"
                            style={{ width: `${paidPct}%` }}
                          />
                        </div>
                      </td>

                      {/* 6. WEEKLY SCHEDULE */}
                      <td className="py-3.5 px-5 text-center whitespace-nowrap min-w-[170px]">
                        <div className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-md bg-slate-100 text-[#0B1F3A] font-manrope font-bold text-xs">
                          <span>{loan.weeksCompleted}</span>
                          <span className="text-slate-400">/</span>
                          <span>{loan.tenorWeeks} Wks</span>
                        </div>
                        <div className="text-[11px] text-slate-500 font-manrope font-semibold mt-1">
                          {fmt(loan.weeklyAmount)} / wk
                        </div>
                      </td>

                      {/* 7. ACTION */}
                      <td className="py-3.5 px-4 text-center whitespace-nowrap min-w-[110px]">
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            setSelectedLoan(loan);
                          }}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-white hover:bg-[#0B1F3A] text-[#0B1F3A] hover:text-[#F5D061] border border-slate-200 hover:border-[#0B1F3A] text-xs font-bold transition-all cursor-pointer shadow-2xs active:scale-95"
                          title={`Inspect loan details for ${loan.id}`}
                        >
                          <Eye size={13} className="text-[#D4AF37]" />
                          <span>Inspect</span>
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          )}
        </div>
      </div>
        </>
      )}

      {/* ── WORKSPACE TAB 2: PENDING ADMIN FINAL APPROVAL & TRANSACTION RELEASE ── */}
      {workspaceTab === 'approvals' && (
        <div className="bg-white rounded-2xl border border-slate-200/90 shadow-[0_2px_8px_rgba(11,31,58,0.04)] overflow-hidden">
          <div className="bg-gradient-to-r from-[#0B1F3A] via-[#102A4C] to-[#0B1F3A] border-b border-[#D4AF37]/30 px-5 sm:px-6 py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <h2 className="text-xs sm:text-sm font-bold text-white tracking-wider uppercase font-sans">
                STAGE 4 QUEUE • ADMIN FINAL APPROVAL &amp; TRANSACTION DISBURSEMENT
              </h2>
              <p className="text-[11px] text-slate-300 mt-0.5">
                Applications verified by Credit Manager (CM) and sanctioned by Branch Manager (BM) awaiting Admin Final Approval &amp; UTR release.
              </p>
            </div>
            <div className="flex items-center gap-2">
              <span className="px-2.5 py-1 rounded-full bg-white/10 border border-white/15 text-[11px] text-[#F5D061] font-manrope font-bold tabular-nums">
                {groupApprovals.length} Group • {businessApprovals.length} Business Pending
              </span>
              <button
                type="button"
                onClick={handleRefreshLoans}
                className="h-8 px-3 rounded-lg bg-white/10 hover:bg-white/20 text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
              >
                <RefreshCw size={12} className={isRefreshing ? 'animate-spin' : ''} />
                <span>Refresh</span>
              </button>
            </div>
          </div>

          {pendingAdminTotal === 0 ? (
            <div className="py-14 px-6 text-center">
              <div className="w-12 h-12 rounded-2xl bg-emerald-50 border border-emerald-200 text-emerald-700 flex items-center justify-center mx-auto mb-3">
                <CheckCircle2 size={22} />
              </div>
              <h3 className="text-sm font-extrabold text-[#0B1F3A] font-display">
                No Loans Pending Admin Final Approval
              </h3>
              <p className="text-xs text-slate-500 max-w-md mx-auto mt-1">
                Once Credit Manager verifies KYC/Docs and Branch Manager approves a Group or Business Loan, it appears here for final sanction &amp; UTR disbursement.
              </p>
            </div>
          ) : (
            <div className="overflow-x-auto w-full custom-scrollbar">
              <table className="w-full text-left border-collapse min-w-[900px]">
                <thead>
                  <tr className="bg-slate-50 border-b border-slate-200 text-[10.5px] font-bold uppercase tracking-wider text-slate-500">
                    <th className="py-3 px-4">Type &amp; App ID</th>
                    <th className="py-3 px-4">Borrower &amp; Group / Shop</th>
                    <th className="py-3 px-4">Branch &amp; Cycle</th>
                    <th className="py-3 px-4 text-right">Amount &amp; EMI</th>
                    <th className="py-3 px-4">CM &amp; BM Audit</th>
                    <th className="py-3 px-4 text-right">Admin Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-xs">
                  {groupApprovals.map((app) => {
                    const freq = app.repaymentFrequency || 'Weekly';
                    const amt = app.recommendedAmount || app.loanAmount;
                    const tenor = app.recommendedTenor || app.tenorWeeks;
                    return (
                      <tr key={app.id} className="hover:bg-[#FAF8F3]/70 transition-colors">
                        <td className="py-3.5 px-4">
                          <span className="inline-block px-2 py-0.5 rounded-full bg-blue-50 text-blue-800 border border-blue-200 text-[10px] font-bold mb-1">
                            Group Loan
                          </span>
                          <div className="font-mono font-bold text-[#0B1F3A]">{app.id}</div>
                          <div className="text-[10.5px] text-slate-400 font-mono">{app.customerId}</div>
                        </td>
                        <td className="py-3.5 px-4">
                          <div className="font-bold text-[#0B1F3A]">{app.customerName}</div>
                          <div className="text-[11px] text-slate-500">
                            {app.groupName} • {app.phone}
                          </div>
                        </td>
                        <td className="py-3.5 px-4">
                          <div className="font-semibold text-slate-700">{app.branchId}</div>
                          <div className="text-[11px] text-slate-500">
                            {freq} • {tenor} {getCycleUnitLabel(freq)}
                          </div>
                        </td>
                        <td className="py-3.5 px-4 text-right font-manrope tabular-nums">
                          <div className="font-extrabold text-[#0B1F3A]">₹{amt.toLocaleString('en-IN')}</div>
                          <div className="text-[11px] text-emerald-700 font-bold">
                            ₹{(app.proposedEmi || 0).toLocaleString('en-IN')} {getCyclePerInstallmentSuffix(freq)}
                          </div>
                        </td>
                        <td className="py-3.5 px-4">
                          <div className="text-[11px] text-slate-700">
                            CM: <strong className="text-emerald-700">{app.approvedBy || 'Verified'}</strong>
                          </div>
                          <div className="text-[11px] text-slate-700">
                            BM: <strong className="text-[#0B1F3A]">{app.branchManagerApprovedBy || 'Approved'}</strong>
                          </div>
                        </td>
                        <td className="py-3.5 px-4 text-right">
                          <div className="inline-flex items-center gap-1.5 justify-end flex-wrap">
                            <button
                              type="button"
                              disabled={isAdminActionBusy}
                              onClick={() => openApproveModal({ kind: 'group', applicant: app })}
                              className="px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white font-bold text-[11px] inline-flex items-center gap-1.5 shadow-xs cursor-pointer"
                            >
                              <CheckCircle2 size={12} />
                              <span>Approve</span>
                            </button>
                            <button
                              type="button"
                              disabled={isAdminActionBusy}
                              onClick={() => setReturnToBmTarget({ kind: 'group', applicant: app })}
                              className="px-3 py-2 rounded-xl bg-amber-50 hover:bg-amber-100 disabled:opacity-50 text-amber-800 border border-amber-200 font-bold text-[11px] inline-flex items-center gap-1.5 cursor-pointer"
                            >
                              <RefreshCw size={12} />
                              <span>Return to BM</span>
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}

                  {businessApprovals.map((biz) => {
                    const freq = biz.collectionFrequency;
                    return (
                      <tr key={biz.id} className="hover:bg-[#FAF8F3]/70 transition-colors">
                        <td className="py-3.5 px-4">
                          <span className="inline-block px-2 py-0.5 rounded-full bg-amber-50 text-amber-800 border border-amber-200 text-[10px] font-bold mb-1">
                            Business Loan
                          </span>
                          <div className="font-mono font-bold text-[#0B1F3A]">{biz.id}</div>
                          <div className="text-[10.5px] text-slate-400">{biz.businessCategory}</div>
                        </td>
                        <td className="py-3.5 px-4">
                          <div className="font-bold text-[#0B1F3A]">{biz.customerName}</div>
                          <div className="text-[11px] text-slate-500">
                            {biz.businessName} • {biz.primaryMobile}
                          </div>
                        </td>
                        <td className="py-3.5 px-4">
                          <div className="font-semibold text-slate-700">{biz.branchName}</div>
                          <div className="text-[11px] text-slate-500">
                            {freq} • {biz.tenureUnits} {getCycleUnitLabel(freq)}
                          </div>
                        </td>
                        <td className="py-3.5 px-4 text-right font-manrope tabular-nums">
                          <div className="font-extrabold text-[#0B1F3A]">₹{biz.sanctionedAmount.toLocaleString('en-IN')}</div>
                          <div className="text-[11px] text-emerald-700 font-bold">
                            Net ₹{biz.netDisbursementAmount.toLocaleString('en-IN')} • ₹{biz.exactEmiPerPeriod.toLocaleString('en-IN')} {getCyclePerInstallmentSuffix(freq)}
                          </div>
                        </td>
                        <td className="py-3.5 px-4">
                          <div className="text-[11px] text-slate-700">
                            CM: <strong className="text-emerald-700">{biz.cmReviewedBy || 'Verified'}</strong>
                          </div>
                          <div className="text-[11px] text-slate-700">
                            BM: <strong className="text-[#0B1F3A]">{biz.bmSanctionedBy || 'Sanctioned'}</strong>
                          </div>
                        </td>
                        <td className="py-3.5 px-4 text-right">
                          <div className="inline-flex items-center gap-1.5 justify-end flex-wrap">
                            <button
                              type="button"
                              disabled={isAdminActionBusy}
                              onClick={() => openApproveModal({ kind: 'business', loan: biz })}
                              className="px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white font-bold text-[11px] inline-flex items-center gap-1.5 shadow-xs cursor-pointer"
                            >
                              <CheckCircle2 size={12} />
                              <span>Approve</span>
                            </button>
                            <button
                              type="button"
                              disabled={isAdminActionBusy}
                              onClick={() => setReturnToBmTarget({ kind: 'business', loan: biz })}
                              className="px-3 py-2 rounded-xl bg-amber-50 hover:bg-amber-100 disabled:opacity-50 text-amber-800 border border-amber-200 font-bold text-[11px] inline-flex items-center gap-1.5 cursor-pointer"
                            >
                              <RefreshCw size={12} />
                              <span>Return to BM</span>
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
      )}

      {/* ── WORKSPACE TAB 3: UNIFIED DISBURSEMENT TRANSACTIONS LEDGER ── */}
      {workspaceTab === 'transactions' && (
        <div className="bg-white rounded-2xl border border-slate-200/90 shadow-[0_2px_8px_rgba(11,31,58,0.04)] overflow-hidden">
          <div className="bg-gradient-to-r from-[#0B1F3A] via-[#102A4C] to-[#0B1F3A] border-b border-[#D4AF37]/30 px-5 sm:px-6 py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <h2 className="text-xs sm:text-sm font-bold text-white tracking-wider uppercase font-sans">
                DISBURSEMENT TRANSACTIONS LEDGER ({selectedBranchLabel} • {disbursedDateFilter || 'All Dates'})
              </h2>
              <p className="text-[11px] text-slate-300 mt-0.5">
                Every bank transfer &amp; UTR released after Admin Final Approval (CRO &rarr; CM &rarr; BM &rarr; Admin verified).
              </p>
            </div>
            <div className="flex items-center gap-2">
              <span className="px-2.5 py-1 rounded-full bg-white/10 border border-white/15 text-[11px] text-[#F5D061] font-manrope font-bold tabular-nums">
                {filteredTransactions.length} Transactions
              </span>
              {filteredTransactions.length > 0 && (
                <button
                  type="button"
                  onClick={handleExportTransactionsCsv}
                  className="h-8 px-3 rounded-lg bg-[#D4AF37] hover:bg-[#c49f2f] text-[#0B1F3A] text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <Download size={12} />
                  <span>Export CSV</span>
                </button>
              )}
            </div>
          </div>

          {filteredTransactions.length === 0 ? (
            <div className="py-14 px-6 text-center">
              <div className="w-12 h-12 rounded-2xl bg-slate-100 border border-slate-200 text-slate-500 flex items-center justify-center mx-auto mb-3">
                <Receipt size={22} />
              </div>
              <h3 className="text-sm font-extrabold text-[#0B1F3A] font-display">
                No Disbursement Transactions Found
              </h3>
              <p className="text-xs text-slate-500 max-w-md mx-auto mt-1">
                {transactions.length === 0
                  ? 'Approve pending Group or Business loans in the Admin Final Approval tab to generate verified TXN & UTR settlement entries.'
                  : `No disbursements recorded for ${selectedBranchLabel} on ${disbursedDateFilter}. Clear the date filter or choose another date.`}
              </p>
            </div>
          ) : (
            <div className="overflow-x-auto w-full custom-scrollbar">
              <table className="w-full text-left border-collapse min-w-[920px]">
                <thead>
                  <tr className="bg-slate-50 border-b border-slate-200 text-[10.5px] font-bold uppercase tracking-wider text-slate-500">
                    <th className="py-3 px-4">TXN ID &amp; Date</th>
                    <th className="py-3 px-4">Category &amp; App</th>
                    <th className="py-3 px-4">Borrower &amp; Branch</th>
                    <th className="py-3 px-4">Cycle &amp; EMI</th>
                    <th className="py-3 px-4 text-right">Net Disbursed</th>
                    <th className="py-3 px-4">Mode &amp; UTR</th>
                    <th className="py-3 px-4">Approval Audit</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-xs">
                  {filteredTransactions.map((txn) => (
                    <tr key={txn.id} className="hover:bg-[#FAF8F3]/70 transition-colors">
                      <td className="py-3.5 px-4 font-mono">
                        <div className="font-bold text-[#0B1F3A]">{txn.id}</div>
                        <div className="text-[10.5px] text-slate-500">{txn.disbursedAt.slice(0, 10)}</div>
                      </td>
                      <td className="py-3.5 px-4">
                        <span className={`inline-block px-2 py-0.5 rounded-full text-[10px] font-bold border mb-0.5 ${
                          txn.loanCategory === 'Group Loan'
                            ? 'bg-blue-50 text-blue-800 border-blue-200'
                            : 'bg-amber-50 text-amber-800 border-amber-200'
                        }`}>
                          {txn.loanCategory}
                        </span>
                        <div className="font-mono text-[11px] text-slate-600">{txn.applicationNumber}</div>
                      </td>
                      <td className="py-3.5 px-4">
                        <div className="font-bold text-[#0B1F3A]">{txn.customerName}</div>
                        <div className="text-[11px] text-slate-500">
                          {txn.branchName} {txn.groupName ? `• ${txn.groupName}` : ''}
                        </div>
                      </td>
                      <td className="py-3.5 px-4 font-manrope tabular-nums">
                        <div className="font-semibold text-slate-700">
                          {txn.repaymentFrequency} • {txn.tenorUnits} {getCycleUnitLabel(txn.repaymentFrequency)}
                        </div>
                        <div className="text-[11px] text-emerald-700 font-bold">
                          ₹{txn.installmentAmount.toLocaleString('en-IN')} {getCyclePerInstallmentSuffix(txn.repaymentFrequency)}
                        </div>
                      </td>
                      <td className="py-3.5 px-4 text-right font-manrope tabular-nums">
                        <div className="font-extrabold text-emerald-700">
                          ₹{txn.netDisbursedAmount.toLocaleString('en-IN')}
                        </div>
                        <div className="text-[10.5px] text-slate-400">
                          Sanction: ₹{txn.principalAmount.toLocaleString('en-IN')}
                        </div>
                      </td>
                      <td className="py-3.5 px-4 font-mono">
                        <span className="inline-block px-2 py-0.5 rounded bg-slate-100 text-[#0B1F3A] text-[10.5px] font-bold mb-0.5">
                          {txn.disbursementMode}
                        </span>
                        <div className="text-[11px] text-slate-700 font-semibold">{txn.utrNumber}</div>
                      </td>
                      <td className="py-3.5 px-4 text-[10.5px] text-slate-600">
                        <div>Admin: <strong className="text-[#0B1F3A]">{txn.approvedByAdmin}</strong></div>
                        {txn.branchManagerApprovedBy && <div>BM: {txn.branchManagerApprovedBy}</div>}
                        {txn.creditManagerVerifiedBy && <div>CM: {txn.creditManagerVerifiedBy}</div>}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* ── 4. PORTALED LOAN DETAIL, APPROVAL & ADMIN TXN RELEASE MODALS ── */}
      {typeof document !== 'undefined'
        ? createPortal(
            <AnimatePresence>
              {approvalTarget && (
                <div
                  role="dialog"
                  aria-modal="true"
                  aria-label="Admin Final Approval and Transaction Disbursement"
                  onClick={() => setApprovalTarget(null)}
                  className="fixed inset-0 z-[110] flex items-center justify-center p-3 sm:p-4 bg-slate-950/65 backdrop-blur-sm cursor-pointer font-sans"
                >
                  <motion.div
                    onClick={(e) => e.stopPropagation()}
                    initial={{ scale: 0.96, opacity: 0 }}
                    animate={{ scale: 1, opacity: 1 }}
                    exit={{ scale: 0.96, opacity: 0 }}
                    className="bg-white rounded-3xl border border-[#E2E8F0] w-[min(96vw,560px)] overflow-hidden shadow-2xl relative font-sans cursor-default"
                  >
                    <div className="bg-[#0B1F3A] px-6 py-4 flex items-center justify-between text-white border-b border-[#D4AF37]/30">
                      <div>
                        <h3 className="text-sm font-bold uppercase tracking-wider text-white">
                          Admin Final Approval &amp; TXN Release
                        </h3>
                        <p className="text-[11px] text-slate-300 mt-0.5">
                          {approvalTarget.kind === 'group'
                            ? `Group Loan • ${approvalTarget.applicant.id} • ${approvalTarget.applicant.customerName}`
                            : `Business Loan • ${approvalTarget.loan.id} • ${approvalTarget.loan.customerName}`}
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => setApprovalTarget(null)}
                        className="p-1.5 rounded-lg text-slate-300 hover:text-white hover:bg-white/10 cursor-pointer"
                      >
                        <X size={16} />
                      </button>
                    </div>

                    <form onSubmit={handleConfirmAdminDisbursement} className="p-6 space-y-4 text-xs">
                      <div className="rounded-2xl bg-[#FAF8F3] border border-[#E6D5A7] p-4 grid grid-cols-2 gap-3">
                        <div>
                          <span className="text-[10px] font-bold uppercase text-slate-400 block">Sanctioned Amount</span>
                          <span className="text-base font-black text-[#0B1F3A] font-manrope tabular-nums">
                            ₹
                            {(approvalTarget.kind === 'group'
                              ? approvalTarget.applicant.recommendedAmount || approvalTarget.applicant.loanAmount
                              : approvalTarget.loan.sanctionedAmount
                            ).toLocaleString('en-IN')}
                          </span>
                        </div>
                        <div>
                          <span className="text-[10px] font-bold uppercase text-slate-400 block">Repayment Cycle</span>
                          <span className="text-xs font-bold text-emerald-700 mt-0.5 block">
                            {approvalTarget.kind === 'group'
                              ? `${approvalTarget.applicant.repaymentFrequency || 'Weekly'} • ${approvalTarget.applicant.tenorWeeks} ${getCycleUnitLabel(approvalTarget.applicant.repaymentFrequency || 'Weekly')}`
                              : `${approvalTarget.loan.collectionFrequency} • ${approvalTarget.loan.tenureUnits} ${getCycleUnitLabel(approvalTarget.loan.collectionFrequency)}`}
                          </span>
                        </div>
                        {approvalTarget.kind === 'group' && (
                          <>
                            <div>
                              <span className="text-[10px] font-bold uppercase text-slate-400 block">Net Release Amount</span>
                              <span className="text-sm font-extrabold text-emerald-700 font-manrope tabular-nums">
                                ₹{(approvalTarget.applicant.netDisbursement || approvalTarget.applicant.recommendedAmount || approvalTarget.applicant.loanAmount).toLocaleString('en-IN')}
                              </span>
                            </div>
                            <div>
                              <span className="text-[10px] font-bold uppercase text-slate-400 block">CM &amp; BM Verification</span>
                              <span className="text-[11px] font-bold text-[#0B1F3A] block truncate">
                                {approvalTarget.applicant.approvedBy || 'CM Verified'} &rarr; {approvalTarget.applicant.branchManagerApprovedBy || 'BM Sanctioned'}
                              </span>
                            </div>
                          </>
                        )}
                      </div>

                      {approvalTarget.kind === 'group' && (approvalTarget.applicant.bankName || approvalTarget.applicant.accountNumber) && (
                        <div className="rounded-2xl bg-slate-50 border border-slate-200 p-3.5 grid grid-cols-2 gap-2.5 text-xs">
                          <div>
                            <span className="text-[10px] font-bold uppercase text-slate-400 block">Bank Name</span>
                            <strong className="text-[#0B1F3A]">{approvalTarget.applicant.bankName || '—'}</strong>
                          </div>
                          <div>
                            <span className="text-[10px] font-bold uppercase text-slate-400 block">Account Holder</span>
                            <strong className="text-[#0B1F3A]">{approvalTarget.applicant.accountHolderName || approvalTarget.applicant.customerName}</strong>
                          </div>
                          <div>
                            <span className="text-[10px] font-bold uppercase text-slate-400 block">Account Number</span>
                            <strong className="font-mono text-[#0B1F3A]">{approvalTarget.applicant.accountNumber || '—'}</strong>
                          </div>
                          <div>
                            <span className="text-[10px] font-bold uppercase text-slate-400 block">IFSC Code</span>
                            <strong className="font-mono text-[#0B1F3A]">{approvalTarget.applicant.ifscCode || '—'}</strong>
                          </div>
                        </div>
                      )}

                      <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-900 font-semibold text-xs">
                        On Admin approval, status moves to <strong>Approved, Ready for Disbursement</strong> and returns to the Branch Manager to execute disbursement.
                      </div>

                      <div className="grid grid-cols-1 gap-3">
                        <div>
                          <label className="block text-[10.5px] font-bold text-slate-700 uppercase mb-1">
                            Installment EMI (₹ {approvalTarget.kind === 'group' ? getCyclePerInstallmentSuffix(approvalTarget.applicant.repaymentFrequency || 'Weekly') : getCyclePerInstallmentSuffix(approvalTarget.loan.collectionFrequency)})
                          </label>
                          <div className="flex items-center gap-2">
                            <input
                              type="number"
                              min={1}
                              value={adminManualEmiInput}
                              onChange={(e) => {
                                setAdminManualEmiInput(e.target.value);
                                setIsAdminEmiManual(true);
                              }}
                              className="w-full h-10 px-3 rounded-xl border border-emerald-300 bg-emerald-50/40 font-mono font-bold text-emerald-900 focus:bg-white focus:outline-none focus:border-[#D4AF37]"
                            />
                            {isAdminEmiManual && (
                              <button
                                type="button"
                                onClick={() => {
                                  setIsAdminEmiManual(false);
                                  const orig =
                                    approvalTarget.kind === 'group'
                                      ? approvalTarget.applicant.proposedEmi || 0
                                      : approvalTarget.loan.exactEmiPerPeriod || 0;
                                  setAdminManualEmiInput(orig > 0 ? String(orig) : '');
                                }}
                                className="px-2.5 h-10 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-600 text-[11px] font-bold cursor-pointer"
                              >
                                Reset
                              </button>
                            )}
                          </div>
                        </div>
                      </div>

                      <div>
                        <label className="block text-[10.5px] font-bold text-slate-700 uppercase mb-1">
                          Admin Approval Remarks
                        </label>
                        <textarea
                          rows={2}
                          value={adminRemarks}
                          onChange={(e) => setAdminRemarks(e.target.value)}
                          className="w-full p-2.5 rounded-xl border border-slate-200 font-medium text-[#0B1F3A]"
                        />
                      </div>

                      <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-100">
                        <div className="flex items-center gap-2">
                          {approvalTarget.kind === 'group' && (
                            <button
                              type="button"
                              disabled={isAdminActionBusy}
                              onClick={() => handleRejectPendingGroupLoan(approvalTarget.applicant)}
                              className="px-3.5 py-2.5 rounded-xl bg-rose-50 hover:bg-rose-100 disabled:opacity-50 text-rose-700 border border-rose-200 font-bold text-xs inline-flex items-center gap-1.5 cursor-pointer"
                            >
                              <Ban size={13} />
                              <span>Reject</span>
                            </button>
                          )}
                          <button
                            type="button"
                            disabled={isAdminActionBusy}
                            onClick={() => setReturnToBmTarget(approvalTarget)}
                            className="px-3.5 py-2.5 rounded-xl bg-amber-50 hover:bg-amber-100 disabled:opacity-50 text-amber-800 border border-amber-200 font-bold text-xs cursor-pointer"
                          >
                            Return to BM
                          </button>
                        </div>

                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() => setApprovalTarget(null)}
                            className="px-4 py-2.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold text-xs cursor-pointer"
                          >
                            Cancel
                          </button>
                          <button
                            type="submit"
                            disabled={isAdminActionBusy}
                            className="px-4 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white font-bold text-xs inline-flex items-center gap-1.5 shadow-sm cursor-pointer"
                          >
                            <CheckCircle2 size={13} />
                            <span>Approve (Ready for Disbursement)</span>
                          </button>
                        </div>
                      </div>
                    </form>
                  </motion.div>
                </div>
              )}

              {selectedLoan && (
                <div
                  role="dialog"
                  aria-modal="true"
                  aria-label="Loan Details Modal"
                  onClick={() => setSelectedLoan(null)}
                  className="fixed inset-0 z-[100] flex items-center justify-center p-3 sm:p-4 bg-slate-950/65 backdrop-blur-sm cursor-pointer font-sans"
                >
                  <motion.div
                    onClick={(e) => e.stopPropagation()}
                    initial={{ scale: 0.96, opacity: 0 }}
                    animate={{ scale: 1, opacity: 1 }}
                    exit={{ scale: 0.96, opacity: 0 }}
                    className="bg-white rounded-3xl border border-[#E2E8F0] w-[min(96vw,720px)] max-h-[92dvh] flex flex-col overflow-hidden shadow-2xl relative font-sans cursor-default"
                  >
                    {/* Modal Header */}
                    <div className="bg-gradient-to-r from-[#0B1F3A] via-[#102A4C] to-[#0B1F3A] px-5 sm:px-6 py-4 flex items-center justify-between text-white shrink-0 border-b border-[#D4AF37]/30">
                      <div className="flex items-center gap-3">
                        <div>
                          <div className="flex items-center gap-2 flex-wrap">
                            <span className="text-sm sm:text-base font-black uppercase tracking-wider font-mono text-white">
                              LOAN ACCOUNT: {selectedLoan.id}
                            </span>
                            <span
                              className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10.5px] font-bold capitalize ${
                                selectedLoan.status === 'Active'
                                  ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-400/40'
                                  : selectedLoan.status === 'Closed'
                                  ? 'bg-blue-500/20 text-blue-300 border border-blue-400/40'
                                  : 'bg-amber-500/20 text-amber-300 border border-amber-400/40'
                              }`}
                            >
                              <span className="w-1.5 h-1.5 rounded-full bg-current" />
                              <span>{selectedLoan.status}</span>
                            </span>
                          </div>
                          <div className="text-xs text-slate-300 font-medium flex items-center gap-2 mt-1">
                            <span className="text-white font-semibold">{selectedLoan.customerName}</span>
                            <span>•</span>
                            <span className="text-[#D4AF37] font-mono">{selectedLoan.customerId}</span>
                            <span>•</span>
                            <span className="text-slate-300">{selectedLoan.branchName}</span>
                          </div>
                        </div>
                      </div>

                      <div className="flex items-center gap-2">
                        {/* Prev / Next record navigation buttons */}
                        <div className="flex items-center bg-white/10 rounded-xl p-0.5 border border-white/10">
                          <button
                            type="button"
                            onClick={() => {
                              const curIdx = filteredLoans.findIndex((l) => l.id === selectedLoan.id);
                              const prevIdx = curIdx > 0 ? curIdx - 1 : filteredLoans.length - 1;
                              setSelectedLoan(filteredLoans[prevIdx]);
                              setFocusedRowIndex(prevIdx);
                              rowRefs.current[prevIdx]?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
                            }}
                            className="p-1.5 rounded-lg text-slate-300 hover:text-white hover:bg-white/10 transition-colors cursor-pointer"
                            title="Previous Loan (← or ↑)"
                          >
                            <ChevronLeft size={16} />
                          </button>
                          <span className="text-[11px] font-mono text-slate-300 px-1.5 select-none">
                            {filteredLoans.findIndex((l) => l.id === selectedLoan.id) + 1}/{filteredLoans.length}
                          </span>
                          <button
                            type="button"
                            onClick={() => {
                              const curIdx = filteredLoans.findIndex((l) => l.id === selectedLoan.id);
                              const nextIdx = curIdx >= 0 && curIdx < filteredLoans.length - 1 ? curIdx + 1 : 0;
                              setSelectedLoan(filteredLoans[nextIdx]);
                              setFocusedRowIndex(nextIdx);
                              rowRefs.current[nextIdx]?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
                            }}
                            className="p-1.5 rounded-lg text-slate-300 hover:text-white hover:bg-white/10 transition-colors cursor-pointer"
                            title="Next Loan (→ or ↓)"
                          >
                            <ChevronRight size={16} />
                          </button>
                        </div>

                        <button
                          type="button"
                          onClick={() => setSelectedLoan(null)}
                          className="p-1.5 rounded-xl text-slate-300 hover:text-white hover:bg-white/10 transition-colors cursor-pointer"
                          title="Close (Esc)"
                        >
                          <X size={18} />
                        </button>
                      </div>
                    </div>

                    {/* Modal Body */}
                    <div className="p-5 sm:p-6 space-y-4 overflow-y-auto custom-scrollbar scroll-smooth overscroll-contain flex-1 text-xs font-sans">
                      {/* 1. Amounts Breakdown (3 Premium Executive Metric Cards) */}
                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
                        {/* Card 1: Principal Disbursed */}
                        <div className="bg-white rounded-2xl border border-slate-200/90 p-4 shadow-[0_2px_8px_rgba(11,31,58,0.04)] min-h-[116px] flex flex-col justify-between hover:border-slate-300 transition-all">
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-[10px] font-bold text-slate-500 uppercase tracking-wider">
                              Principal Disbursed
                            </span>
                            <div className="w-6 h-6 rounded-lg bg-slate-100 border border-slate-200/80 flex items-center justify-center text-slate-600 shrink-0">
                              <CreditCard size={12} strokeWidth={2.2} />
                            </div>
                          </div>
                          <div className="my-1">
                            <span className="text-2xl font-black text-[#0B1F3A] font-manrope tabular-nums tracking-tight block">
                              {fmt(selectedLoan.principalAmount)}
                            </span>
                          </div>
                          <div className="pt-2 border-t border-slate-100 flex items-center justify-between gap-1 text-[10.5px]">
                            <span className="font-medium text-slate-400">Sanctioned Capital</span>
                            <span className="px-2 py-0.5 rounded-full font-bold bg-slate-100 text-slate-600 border border-slate-200/70 text-[10px]">
                              Disbursed
                            </span>
                          </div>
                        </div>

                        {/* Card 2: Total Repaid */}
                        <div className="bg-white rounded-2xl border border-emerald-200/90 p-4 shadow-[0_2px_8px_rgba(16,185,129,0.04)] min-h-[116px] flex flex-col justify-between hover:border-emerald-300 transition-all">
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-[10px] font-bold text-emerald-800 uppercase tracking-wider">
                              Total Repaid
                            </span>
                            <div className="w-6 h-6 rounded-lg bg-emerald-50 border border-emerald-200/80 flex items-center justify-center text-emerald-600 shrink-0">
                              <IndianRupee size={12} strokeWidth={2.4} />
                            </div>
                          </div>
                          <div className="my-1">
                            <span className="text-2xl font-black text-emerald-600 font-manrope tabular-nums tracking-tight block">
                              {fmt(selectedLoan.paidAmount)}
                            </span>
                          </div>
                          <div className="pt-2 border-t border-emerald-100/70 flex items-center justify-between gap-1 text-[10.5px]">
                            <span className="font-medium text-slate-400">Recovery Ratio</span>
                            <span className="px-2 py-0.5 rounded-full font-bold bg-emerald-50 text-emerald-700 border border-emerald-200/80 text-[10px]">
                              {selectedLoan.principalAmount > 0
                                ? `${Math.round((selectedLoan.paidAmount / selectedLoan.principalAmount) * 100)}% Repaid`
                                : ''}
                            </span>
                          </div>
                        </div>

                        {/* Card 3: Outstanding Balance */}
                        <div
                          className={`bg-white rounded-2xl border p-4 min-h-[116px] flex flex-col justify-between transition-all ${
                            selectedLoan.outstandingAmount > 0
                              ? 'border-rose-200/90 shadow-[0_2px_8px_rgba(244,63,94,0.04)] hover:border-rose-300'
                              : 'border-slate-200/90 shadow-[0_2px_8px_rgba(11,31,58,0.04)] hover:border-slate-300'
                          }`}
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span
                              className={`text-[10px] font-bold uppercase tracking-wider ${
                                selectedLoan.outstandingAmount > 0 ? 'text-rose-800' : 'text-slate-500'
                              }`}
                            >
                              Outstanding Balance
                            </span>
                            <div
                              className={`w-6 h-6 rounded-lg border flex items-center justify-center shrink-0 ${
                                selectedLoan.outstandingAmount > 0
                                  ? 'bg-rose-50 border-rose-200/80 text-rose-600'
                                  : 'bg-emerald-50 border-emerald-200/80 text-emerald-600'
                              }`}
                            >
                              {selectedLoan.outstandingAmount > 0 ? (
                                <AlertTriangle size={12} strokeWidth={2.2} />
                              ) : (
                                <CheckCircle2 size={12} strokeWidth={2.2} />
                              )}
                            </div>
                          </div>
                          <div className="my-1">
                            <span
                              className={`text-2xl font-black font-manrope tabular-nums tracking-tight block ${
                                selectedLoan.outstandingAmount > 0 ? 'text-rose-600' : 'text-[#0B1F3A]'
                              }`}
                            >
                              {fmt(selectedLoan.outstandingAmount)}
                            </span>
                          </div>
                          <div
                            className={`pt-2 border-t flex items-center justify-between gap-1 text-[10.5px] ${
                              selectedLoan.outstandingAmount > 0 ? 'border-rose-100/70' : 'border-slate-100'
                            }`}
                          >
                            <span className="font-medium text-slate-400">Residual Debt</span>
                            <span
                              className={`px-2 py-0.5 rounded-full font-bold text-[10px] border ${
                                selectedLoan.outstandingAmount > 0
                                  ? 'bg-rose-50 text-rose-700 border-rose-200/80'
                                  : 'bg-emerald-50 text-emerald-700 border-emerald-200/80'
                              }`}
                            >
                              {selectedLoan.outstandingAmount > 0 ? 'Active Debt' : 'Fully Settled'}
                            </span>
                          </div>
                        </div>
                      </div>

                      {/* 2. Borrower & Financing Plan Card */}
                      <div className="bg-white rounded-2xl border border-slate-200 p-4 shadow-2xs">
                        <div className="flex items-center justify-between flex-wrap gap-2 pb-3 border-b border-slate-100">
                          <div className="flex items-center gap-3">
                            <Avatar
                              name={selectedLoan.customerName}
                              size="md"
                              className="shrink-0 ring-2 ring-slate-100 shadow-2xs"
                            />
                            <div>
                              <div className="font-extrabold text-[#0B1F3A] text-sm flex items-center gap-2">
                                <span>{selectedLoan.customerName}</span>
                                <span className="px-2 py-0.5 rounded-md bg-slate-100 text-slate-600 font-mono text-[10.5px] font-semibold">
                                  {selectedLoan.customerId}
                                </span>
                              </div>
                              <div className="text-[11px] text-slate-500 mt-0.5 font-medium">
                                Borrower Jurisdiction • {selectedLoan.branchName}
                              </div>
                            </div>
                          </div>
                          <div className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-[#0B1F3A] text-[#F5D061] text-xs font-mono font-bold shadow-2xs">
                            <span>Plan:</span>
                            <span>{selectedLoan.planName}</span>
                          </div>
                        </div>

                        {/* Operational Details Grid */}
                        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-3">
                          <div className="p-3 rounded-xl bg-[#FAF8F3]/70 border border-[#E6D5A7]/60">
                            <div className="text-[10px] font-bold text-slate-500 uppercase tracking-wider mb-1">
                              Weekly Installment
                            </div>
                            <div className="flex items-center gap-1.5">
                              <input
                                type="number"
                                min={1}
                                value={selectedLoanEmiInput}
                                onChange={(e) => setSelectedLoanEmiInput(e.target.value)}
                                aria-label="Edit Weekly Installment"
                                className="w-24 h-7 px-2 rounded-lg border border-slate-300 bg-white font-bold text-[#0B1F3A] text-sm font-manrope tabular-nums focus:outline-none focus:border-[#D4AF37]"
                              />
                              {Number(selectedLoanEmiInput) > 0 &&
                                Number(selectedLoanEmiInput) !== Number(selectedLoan.weeklyAmount) && (
                                  <button
                                    type="button"
                                    onClick={() => {
                                      const nextEmi = Math.round(Number(selectedLoanEmiInput) || 0);
                                      const updated = updateMonitoredLoanInstallment(selectedLoan.id, nextEmi, {
                                        manualOverride: true,
                                      });
                                      if (updated) {
                                        setSelectedLoan(updated);
                                        reloadAdminWorkspace();
                                        addToast({
                                          type: 'success',
                                          title: 'Installment Updated',
                                          message: `Loan ${updated.id} weekly installment updated to ₹${nextEmi.toLocaleString('en-IN')}.`,
                                        });
                                      }
                                    }}
                                    className="px-2 py-1 rounded-md bg-emerald-600 hover:bg-emerald-700 text-white text-[10px] font-bold cursor-pointer"
                                  >
                                    Save
                                  </button>
                                )}
                            </div>
                            <div className="text-[11px] text-slate-500 font-medium mt-0.5">
                              Scheduled installment (editable)
                            </div>
                          </div>

                          <div className="p-3 rounded-xl bg-[#FAF8F3]/70 border border-[#E6D5A7]/60">
                            <div className="text-[10px] font-bold text-slate-500 uppercase tracking-wider mb-1">
                              Tenure &amp; Progress
                            </div>
                            <div className="font-bold text-[#0B1F3A] text-sm font-manrope tabular-nums">
                              {selectedLoan.weeksCompleted} of {selectedLoan.tenorWeeks} Weeks
                            </div>
                            <div className="text-[11px] text-emerald-700 font-semibold mt-0.5">
                              {selectedLoan.tenorWeeks > 0
                                ? Math.round((selectedLoan.weeksCompleted / selectedLoan.tenorWeeks) * 100)
                                : 0}% Duration elapsed
                            </div>
                          </div>

                          <div className="p-3 rounded-xl bg-[#FAF8F3]/70 border border-[#E6D5A7]/60">
                            <div className="text-[10px] font-bold text-slate-500 uppercase tracking-wider mb-1">
                              Loan Start Date
                            </div>
                            <div className="font-bold text-[#0B1F3A] text-xs font-mono tabular-nums">
                              {selectedLoan.startDate}
                            </div>
                            <div className="text-[11px] text-slate-500 font-medium mt-0.5">
                              Disbursement timestamp
                            </div>
                          </div>
                        </div>
                      </div>

                      {/* 3. 4-Stage Approval Workflow Tracker (Module 7) */}
                      <div className="bg-slate-50/80 p-4 rounded-2xl border border-slate-200">
                        <h4 className="text-[11px] font-bold text-[#0B1F3A] uppercase tracking-wider mb-3 flex items-center gap-1.5">
                          <ShieldCheck size={14} className="text-[#D4AF37]" />
                          <span>Module 7 — 4-Stage Approval Workflow Pipeline</span>
                        </h4>

                        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                          {[
                            {
                              stage: '1. Origination',
                              label: 'Customer Relationship Officer (CRO)',
                              done: selectedLoan.approvalStageProgress.agentOriginated,
                            },
                            {
                              stage: '2. Appraisal',
                              label: 'Credit Manager',
                              done: selectedLoan.approvalStageProgress.creditManagerVerified,
                            },
                            {
                              stage: '3. Sanction',
                              label: 'Branch Manager',
                              done: selectedLoan.approvalStageProgress.branchManagerApproved,
                            },
                            {
                              stage: '4. Disbursement',
                              label: 'Accounts Disbursed',
                              done: selectedLoan.approvalStageProgress.disbursed,
                            },
                          ].map((step, idx) => (
                            <div
                              key={idx}
                              className={`p-3 rounded-xl border flex flex-col justify-between transition-all ${
                                step.done
                                  ? 'bg-emerald-50/90 border-emerald-200 text-emerald-950'
                                  : 'bg-white border-slate-200 text-slate-400'
                              }`}
                            >
                              <div className="flex items-center justify-between mb-1.5">
                                <span className="text-[10px] font-bold uppercase tracking-wider">
                                  {step.stage}
                                </span>
                                {step.done ? (
                                  <span className="w-5 h-5 rounded-full bg-emerald-600 text-white flex items-center justify-center">
                                    <Check size={12} strokeWidth={3} />
                                  </span>
                                ) : (
                                  <Clock size={14} className="text-slate-300" />
                                )}
                              </div>
                              <span className="text-xs font-bold">{step.label}</span>
                              <span
                                className={`text-[9.5px] font-semibold mt-1 ${
                                  step.done ? 'text-emerald-700' : 'text-slate-400'
                                }`}
                              >
                                {step.done ? 'Verified & Completed' : 'Pending Verification'}
                              </span>
                            </div>
                          ))}
                        </div>
                      </div>

                      {/* 4. Weekly Schedule & Installment Breakdown */}
                      <div className="bg-slate-50/80 p-4 rounded-2xl border border-slate-200">
                        <div className="flex items-center justify-between mb-2.5">
                          <h4 className="text-[11px] font-bold text-[#0B1F3A] uppercase tracking-wider flex items-center gap-1.5">
                            <Calendar size={13} className="text-[#D4AF37]" />
                            <span>Weekly Installment Schedule Matrix</span>
                          </h4>
                          <span className="text-[10.5px] font-semibold text-slate-500 font-mono">
                            {selectedLoan.schedule.length} Installments Logged
                          </span>
                        </div>

                        {selectedLoan.schedule.length > 0 ? (
                          <div className="border border-[#E6D5A7]/80 rounded-xl overflow-x-auto custom-scrollbar bg-white max-h-48">
                            <table className="w-full text-left text-xs min-w-[360px]">
                              <thead>
                                <tr className="bg-[#FAF8F3] text-[#0B1F3A]/80 font-bold border-b border-[#E6D5A7]/70 text-[10.5px] uppercase sticky top-0">
                                  <th className="py-2.5 px-3.5">Week</th>
                                  <th className="py-2.5 px-3.5">Due Date</th>
                                  <th className="py-2.5 px-3.5 text-right">Expected EMI</th>
                                  <th className="py-2.5 px-3.5 text-center">Status</th>
                                </tr>
                              </thead>
                              <tbody className="divide-y divide-slate-100">
                                {selectedLoan.schedule.map((item) => (
                                  <tr key={item.week} className="hover:bg-[#FAF8F3]/75 transition-colors">
                                    <td className="py-2.5 px-3.5 font-bold text-[#0B1F3A] font-mono">
                                      Week {String(item.week).padStart(2, '0')}
                                    </td>
                                    <td className="py-2.5 px-3.5 text-slate-600 font-mono">{item.dueDate}</td>
                                    <td className="py-2.5 px-3.5 text-right font-manrope font-bold text-[#0B1F3A] tabular-nums">
                                      {fmt(item.expectedAmount)}
                                    </td>
                                    <td className="py-2.5 px-3.5 text-center">
                                      <span
                                        className={`inline-block px-2.5 py-0.5 rounded-full text-[10px] font-bold ${
                                          item.status === 'Paid'
                                            ? 'bg-emerald-100 text-emerald-800 border border-emerald-200'
                                            : item.status === 'Pending'
                                            ? 'bg-amber-100 text-amber-800 border border-amber-200'
                                            : 'bg-slate-100 text-slate-600'
                                        }`}
                                      >
                                        {item.status}
                                      </span>
                                    </td>
                                  </tr>
                                ))}
                              </tbody>
                            </table>
                          </div>
                        ) : (
                          <div className="p-4 bg-white rounded-xl border border-slate-200 text-center text-slate-400 text-xs italic">
                            Weekly schedule active upon sanction and final disbursement.
                          </div>
                        )}
                      </div>
                    </div>

                    {/* Sticky Warm Ivory Modal Footer */}
                    <div className="px-5 sm:px-6 py-3.5 bg-[#FAF8F3]/90 border-t border-slate-200 flex items-center justify-between shrink-0">
                      <div className="text-[11px] text-slate-500 font-semibold">
                        GLF Real-Time Loan Portfolio • 4-Stage Verified Audit
                      </div>
                      <button
                        type="button"
                        onClick={() => setSelectedLoan(null)}
                        className="py-2 px-5 rounded-xl bg-[#0B1F3A] hover:bg-[#163864] text-white font-bold cursor-pointer text-xs transition-all shadow-xs border border-[#D4AF37]/40 active:scale-95"
                      >
                        Close
                      </button>
                    </div>
                  </motion.div>
                </div>
              )}
            </AnimatePresence>,
            document.body
          )
        : null}

      <ReturnForCorrectionModal
        isOpen={Boolean(returnToBmTarget)}
        title="Return to Branch Manager"
        customerName={
          returnToBmTarget?.kind === 'group'
            ? returnToBmTarget.applicant.customerName
            : returnToBmTarget?.loan.customerName || ''
        }
        applicationId={
          returnToBmTarget?.kind === 'group'
            ? returnToBmTarget.applicant.id
            : returnToBmTarget?.loan.id || ''
        }
        targetRoleLabel="Branch Manager"
        stageLabel="Branch Verification Re-Check"
        isSubmitting={isAdminActionBusy}
        onCancel={() => setReturnToBmTarget(null)}
        onSend={handleConfirmAdminReturnToBm}
      />
    </motion.div>
  );
};

export default LoanMonitoringPage;
