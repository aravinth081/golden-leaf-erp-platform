// ──────────────────────────────────────────────────
// Golden Leaf Finance — Gold Loan & Safe Vault Workspace
// Full Appraisal, Dual-Custody Vault Register, Overdue Notices & Redemption
// ──────────────────────────────────────────────────

import React, { useState, useMemo, useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import { Link } from 'react-router-dom';
import {
  Coins, Search, Plus, Lock, Gem, IndianRupee,
  TrendingUp, Award, CheckCircle2, Clock,
  AlertTriangle, Eye, Printer, RefreshCw, Send,
  ArrowUpRight, Scale, X, Home, ChevronRight
} from 'lucide-react';
import { goldLoanService, GOLD_RATE_UPDATED_EVENT } from '../../../services/goldLoanService';
import {
  computeGoldLoanReducingEmi,
  computeGoldLoanTotals,
} from '../../../utils/goldLoanCalculations';
import {
  type GoldLoanRecord,
  type GoldLoanStatus,
  type CroGoldReferral,
} from '../../../types/goldLoan.types';
import { useAuthStore, useUIStore } from '../../../store';
import { getStoredBranches } from '../../../services/branchService';
import { BranchSwitchPill } from '../../../components/layout/BranchSwitchPill';
import {
  formatBranchLabel,
  isAllBranchesValue,
  resolveEffectiveBranchId,
} from '../../../utils/branchScope';
import { matchBranchId } from '../../../services/creditManagerService';
import { normalizeUserRole } from '../../../types';

// Modals & Components
import { CroGoldReferralForm } from './components/CroGoldReferralForm';
import { AdminGoldRateMasterModal } from './components/AdminGoldRateMasterModal';
import { GoldLoanAppraisalModal } from './components/GoldLoanAppraisalModal';
import { GoldLoanPawnTicketModal } from './components/GoldLoanPawnTicketModal';
import { GoldLoanRedemptionModal } from './components/GoldLoanRedemptionModal';
import { GoldLoanCustomerDetailsModal } from './components/GoldLoanCustomerDetailsModal';
import { HRGoldLoansView } from '../../hr/verification/HRGoldLoansView';

export const GoldLoanPage: React.FC = () => {
  const currentUser = useAuthStore((s) => s.user);
  const userRole = normalizeUserRole(currentUser?.customClaims?.role || 'admin');

  if (userRole === 'hr_payroll_manager') {
    return <HRGoldLoansView />;
  }
  if (userRole === 'collection_agent') {
    return <CroGoldReferralForm />;
  }

  return <GoldLoanPageInner />;
};

const GoldLoanPageInner: React.FC = () => {
  const currentUser = useAuthStore((s) => s.user);
  const userRole = normalizeUserRole(currentUser?.customClaims?.role || 'admin');
  const { addToast, selectedBranchId } = useUIStore();
  const assignedBmBranchId =
    currentUser?.customClaims?.homeBranchId ||
    currentUser?.customClaims?.branchId ||
    currentUser?.customClaims?.branchName ||
    null;
  const activeBranchId = useMemo(() => {
    if (userRole === 'branch_manager') {
      return assignedBmBranchId;
    }
    return resolveEffectiveBranchId(selectedBranchId, currentUser);
  }, [userRole, assignedBmBranchId, selectedBranchId, currentUser]);

  // Admin: default Gold Loans view to company-wide ('all') so BM gold loan customers
  // across every branch (e.g. Gobi, Karur) are immediately visible on Admin login/navigation.
  // Switching branch via BranchSwitchPill while on this page narrows to that branch until toggled back.
  const [adminShowAllGoldLoans, setAdminShowAllGoldLoans] = useState<boolean>(
    () => userRole === 'admin'
  );
  const prevSelectedBranchRef = useRef<string | null | undefined>(selectedBranchId);
  useEffect(() => {
    if (userRole !== 'admin') {
      setAdminShowAllGoldLoans(false);
      return;
    }
    if (prevSelectedBranchRef.current !== selectedBranchId) {
      prevSelectedBranchRef.current = selectedBranchId;
      setAdminShowAllGoldLoans(
        !selectedBranchId || isAllBranchesValue(selectedBranchId)
      );
    }
  }, [selectedBranchId, userRole]);

  const goldViewScope = useMemo(() => {
    if (userRole === 'branch_manager') {
      return activeBranchId;
    }
    if (userRole === 'admin' && adminShowAllGoldLoans) {
      return 'all';
    }
    return activeBranchId;
  }, [userRole, adminShowAllGoldLoans, activeBranchId]);

  const showWaitingForApprovalTab = userRole === 'admin';
  const showCroReferralsTab = userRole === 'branch_manager' || userRole === 'credit_manager';

  // State
  const [activeTab, setActiveTab] = useState<'referrals' | 'active' | 'waiting_approval' | 'overdue' | 'redemption'>('active');

  useEffect(() => {
    if (activeTab === 'referrals' && !showCroReferralsTab) {
      setActiveTab('active');
    } else if (activeTab === 'waiting_approval' && !showWaitingForApprovalTab) {
      setActiveTab('active');
    }
  }, [activeTab, showCroReferralsTab, showWaitingForApprovalTab]);
  const [searchQuery, setSearchQuery] = useState('');
  const [refreshKey, setRefreshKey] = useState(0);
  const [isSyncingLiveRate, setIsSyncingLiveRate] = useState(false);

  // Modals state
  const [isRateModalOpen, setIsRateModalOpen] = useState(false);
  const [isAppraisalModalOpen, setIsAppraisalModalOpen] = useState(false);
  const [isAllBranchSelectPromptOpen, setIsAllBranchSelectPromptOpen] = useState(false);
  const [pendingAppraisalBranchId, setPendingAppraisalBranchId] = useState('');
  const [pendingAppraisalReferral, setPendingAppraisalReferral] = useState<CroGoldReferral | null>(null);
  const [appraisalModalSessionKey, setAppraisalModalSessionKey] = useState(0);
  const [submissionSuccessOpen, setSubmissionSuccessOpen] = useState(false);
  const [selectedReferralForAppraisal, setSelectedReferralForAppraisal] = useState<CroGoldReferral | null>(null);
  const [selectedLoanForPawnTicket, setSelectedLoanForPawnTicket] = useState<GoldLoanRecord | null>(null);
  const [selectedLoanForRedemption, setSelectedLoanForRedemption] = useState<GoldLoanRecord | null>(null);
  const [selectedLoanForCustomerDetails, setSelectedLoanForCustomerDetails] = useState<GoldLoanRecord | null>(null);

  // UTR Quick modal for Admin
  const [utrModalLoan, setUtrModalLoan] = useState<GoldLoanRecord | null>(null);
  const [utrNumber, setUtrNumber] = useState('');

  // Auto-sync daily online gold rate on load, IST midnight rollover, and tab focus
  useEffect(() => {
    let active = true;

    const runAutoSync = async () => {
      if (active) setIsSyncingLiveRate(true);
      try {
        const res = await goldLoanService.ensureDailyGoldRateSynced();
        if (active && res.updated) {
          setRefreshKey((k) => k + 1);
        }
      } finally {
        if (active) setIsSyncingLiveRate(false);
      }
    };

    void runAutoSync();
    void goldLoanService.syncFromSupabase().then(() => {
      if (active) setRefreshKey((k) => k + 1);
    });

    const handleRateEvent = () => {
      if (active) setRefreshKey((k) => k + 1);
    };

    const handleVisibility = () => {
      if (document.visibilityState === 'visible') {
        void runAutoSync();
        void goldLoanService.syncFromSupabase().then(() => {
          if (active) setRefreshKey((k) => k + 1);
        });
      }
    };

    const unsubscribeRealtime = goldLoanService.subscribeRealtime(() => {
      if (active) setRefreshKey((k) => k + 1);
    });

    window.addEventListener(GOLD_RATE_UPDATED_EVENT, handleRateEvent);
    window.addEventListener('glf-collections-updated', handleRateEvent);
    document.addEventListener('visibilitychange', handleVisibility);

    // Background polling every 15s for real-time BM <-> Admin approval delivery
    const loanPollIntervalId = window.setInterval(() => {
      void goldLoanService.syncFromSupabase();
    }, 15 * 1000);

    // Check every 60s for IST date rollover or 15-minute intraday refresh
    const intervalId = window.setInterval(() => {
      void goldLoanService.ensureDailyGoldRateSynced().then((res) => {
        if (active && res.updated) {
          setRefreshKey((k) => k + 1);
        }
      });
    }, 60 * 1000);

    return () => {
      active = false;
      unsubscribeRealtime();
      window.removeEventListener(GOLD_RATE_UPDATED_EVENT, handleRateEvent);
      window.removeEventListener('glf-collections-updated', handleRateEvent);
      document.removeEventListener('visibilitychange', handleVisibility);
      window.clearInterval(loanPollIntervalId);
      window.clearInterval(intervalId);
    };
  }, []);

  useEffect(() => {
    if (!utrModalLoan) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setUtrModalLoan(null);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [utrModalLoan]);

  // Live Data scoped to active branch
  const rateMaster = goldLoanService.getRateMaster();
  const rate24K = goldLoanService.getRateForPurity('24K');
  const rate18K = goldLoanService.getRateForPurity('18K');
  const allLoans = useMemo(() => {
    const loans = goldLoanService.getLoans();
    if (userRole === 'branch_manager') {
      if (!goldViewScope || goldViewScope === 'all') return [];
      return loans.filter(
        (l) => matchBranchId(goldViewScope, l.branchId) || matchBranchId(goldViewScope, l.branchName)
      );
    }
    if (!goldViewScope || goldViewScope === 'all') return loans;
    return loans.filter(
      (l) => matchBranchId(goldViewScope, l.branchId) || matchBranchId(goldViewScope, l.branchName)
    );
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [goldViewScope, refreshKey, userRole]);
  const allReferrals = useMemo(() => {
    const refs = goldLoanService.getCroReferrals();
    if (userRole === 'branch_manager') {
      if (!goldViewScope || goldViewScope === 'all') return [];
      return refs.filter((r) => matchBranchId(goldViewScope, r.branchId));
    }
    if (!goldViewScope || goldViewScope === 'all') return refs;
    return refs.filter((r) => matchBranchId(goldViewScope, r.branchId));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [goldViewScope, refreshKey, userRole]);
  const vaultStats = useMemo(() => {
    const active = allLoans.filter(
      (l) =>
        l.status === 'ACTIVE_IN_VAULT' ||
        l.status === 'REDEMPTION_PENDING_ADMIN' ||
        l.status.startsWith('OVERDUE')
    );
    let totalGrossWeight = 0;
    let totalNetWeight = 0;
    let totalDisbursedCorpus = 0;
    active.forEach((l) => {
      const totals = computeGoldLoanTotals(l, rateMaster.daily22KRatePerGram);
      totalGrossWeight += totals.totalGrossWeightGrams;
      totalNetWeight += totals.totalNetWeightGrams;
      totalDisbursedCorpus += Number(l.sanctionedLoanAmount) || 0;
    });
    return {
      totalPacketsInSafe: active.length,
      totalGrossWeight: Math.round(totalGrossWeight * 1000) / 1000,
      totalNetWeight: Math.round(totalNetWeight * 1000) / 1000,
      totalDisbursedCorpus,
    };
  }, [allLoans, rateMaster.daily22KRatePerGram]);

  const handleRefresh = () => setRefreshKey((k) => k + 1);

  const handleSyncLiveRateNow = async () => {
    if (isSyncingLiveRate) return;
    setIsSyncingLiveRate(true);
    try {
      const canForceSync =
        userRole === 'admin' ||
        (rateMaster.mode !== 'MANUAL' && rateMaster.autoUpdateDaily !== false);
      const res = await goldLoanService.ensureDailyGoldRateSynced({ force: canForceSync });
      if (res.updated) {
        addToast({
          type: 'success',
          title: 'Live Gold Rate Synced',
          message: `Today's 22K rate updated to ₹${res.rateMaster.daily22KRatePerGram.toLocaleString('en-IN')}/g (${res.rateMaster.sourceLabel || 'Live Online'}).`,
        });
        handleRefresh();
      } else if (res.skippedReason === 'manual_today') {
        addToast({
          type: 'info',
          title: 'Admin Manual Rate Active Today',
          message: `Today's rate is manually set to ₹${res.rateMaster.daily22KRatePerGram.toLocaleString('en-IN')}/g until next day.`,
        });
      } else if (res.error) {
        addToast({
          type: 'warning',
          title: 'Live Sync Unavailable',
          message: res.error,
        });
      }
    } finally {
      setIsSyncingLiveRate(false);
    }
  };

  // Filtered Loans based on branch & search query (Admin always searches across ALL branches)
  const filteredLoans = useMemo(() => {
    const hasSearchQuery = searchQuery.trim().length > 0;
    const scopeBranch =
      userRole === 'branch_manager'
        ? !goldViewScope || goldViewScope === 'all'
          ? '__locked_none__'
          : goldViewScope
        : userRole === 'admin' && hasSearchQuery
          ? 'all'
          : goldViewScope;
    if (scopeBranch === '__locked_none__') return [];
    return goldLoanService.searchLoans(searchQuery, scopeBranch);
  }, [searchQuery, refreshKey, goldViewScope, userRole]);

  // Admin: always surface ALL Pending Admin Approval requests company-wide (across branches)
  // including both BM appraisal approvals and BM gold-loan closure/redemption requests.
  const waitingForApprovalLoans = useMemo(() => {
    void refreshKey;
    const isAdminPending = (l: GoldLoanRecord) =>
      l.status === 'BM_APPROVED_PENDING_ADMIN' || l.status === 'REDEMPTION_PENDING_ADMIN';
    const basePool =
      userRole === 'admin'
        ? goldLoanService.getLoans().filter(isAdminPending)
        : filteredLoans.filter(isAdminPending);
    const q = searchQuery.toLowerCase().trim();
    const matched = !q
      ? basePool
      : basePool.filter(
          (l) =>
            l.customerName.toLowerCase().includes(q) ||
            l.customerMobile.includes(q) ||
            l.id.toLowerCase().includes(q) ||
            l.tamperProofPacketSerialNo.toLowerCase().includes(q) ||
            (l.branchName || '').toLowerCase().includes(q) ||
            (l.branchId || '').toLowerCase().includes(q) ||
            matchBranchId(q, l.branchId) ||
            matchBranchId(q, l.branchName)
        );
    if (userRole === 'admin' && activeBranchId && activeBranchId !== 'all') {
      return [...matched].sort((a, b) => {
        const aCur = matchBranchId(activeBranchId, a.branchId) ? 0 : 1;
        const bCur = matchBranchId(activeBranchId, b.branchId) ? 0 : 1;
        return aCur - bCur;
      });
    }
    return matched;
  }, [filteredLoans, userRole, searchQuery, activeBranchId, refreshKey]);

  const waitingForApprovalBadgeCount = useMemo(() => {
    void refreshKey;
    const isAdminPending = (l: GoldLoanRecord) =>
      l.status === 'BM_APPROVED_PENDING_ADMIN' || l.status === 'REDEMPTION_PENDING_ADMIN';
    if (userRole === 'admin') {
      return goldLoanService.getLoans().filter(isAdminPending).length;
    }
    return allLoans.filter(isAdminPending).length;
  }, [allLoans, userRole, refreshKey]);

  const activeVaultLoans = useMemo(() => {
    if (userRole === 'admin') {
      return filteredLoans.filter(
        (l) => l.status !== 'BM_APPROVED_PENDING_ADMIN' && l.status !== 'REDEMPTION_PENDING_ADMIN'
      );
    }
    return filteredLoans;
  }, [filteredLoans, userRole]);

  // Tab 1: Referrals filtered
  const filteredReferrals = useMemo(() => {
    const q = searchQuery.toLowerCase().trim();
    if (!q) return allReferrals;
    return allReferrals.filter(
      (r) =>
        r.customerName.toLowerCase().includes(q) ||
        r.customerMobile.includes(q) ||
        r.employeeId.toLowerCase().includes(q)
    );
  }, [allReferrals, searchQuery, refreshKey]);

  // Tab 3: Overdue Loans
  const overdueLoans = useMemo(() => {
    return filteredLoans.filter(
      (l) => l.status === 'OVERDUE_NOTICE_1' || l.status === 'OVERDUE_NOTICE_2' || l.status === 'AUCTION_INTIMATION'
    );
  }, [filteredLoans]);

  // Tab 4: Redemption & Released
  const redemptionLoans = useMemo(() => {
    return filteredLoans.filter(
      (l) =>
        l.status === 'REDEEMED_PACKET_RELEASED' ||
        l.status === 'REDEMPTION_PENDING_ADMIN' ||
        l.status === 'ACTIVE_IN_VAULT'
    );
  }, [filteredLoans]);

  // Handlers
  const handleDualSign = (loanId: string) => {
    try {
      const role = userRole === 'credit_manager' ? 'credit_manager' : 'branch_manager';
      const signerName = currentUser?.displayName || (role === 'credit_manager' ? 'Credit Manager' : 'Branch Manager');
      goldLoanService.dualCustodyVaultSign(loanId, role, signerName);
      addToast({
        type: 'success',
        title: role === 'branch_manager' ? 'Branch Manager Approved' : 'Appraiser Sign-Off Recorded',
        message:
          role === 'branch_manager'
            ? 'Forwarded to Admin for Final Approval.'
            : 'Credit Manager / Appraiser verification recorded.',
      });
      handleRefresh();
    } catch (e: any) {
      addToast({ type: 'error', title: 'Sign-off Failed', message: e.message });
    }
  };

  const handleBranchManagerApprove = (loanId: string) => {
    try {
      const bmName = currentUser?.displayName || 'Branch Manager';
      goldLoanService.approveByBranchManager(loanId, bmName, activeBranchId);
      addToast({
        type: 'success',
        title: 'Verified by Branch Manager',
        message: 'Gold loan forwarded to Admin for verification and approval.',
      });
      handleRefresh();
    } catch (e: any) {
      addToast({ type: 'error', title: 'Verification Failed', message: e.message });
    }
  };

  const handleAdminFinalApprove = (loanId: string) => {
    try {
      const adminName = currentUser?.displayName || 'Administrator';
      goldLoanService.approveByAdminFinal(loanId, adminName);
      addToast({
        type: 'success',
        title: 'Admin Final Approval Complete',
        message: 'Approved by Admin and returned to the Branch Manager for disposal.',
      });
      handleRefresh();
    } catch (e: any) {
      addToast({ type: 'error', title: 'Final Approval Failed', message: e.message });
    }
  };

  const handleAdminApproveRedemptionClose = (loanId: string) => {
    try {
      const adminName = currentUser?.displayName || 'Admin';
      const updated = goldLoanService.approveAndCloseRedemption(loanId, adminName, userRole);
      addToast({
        type: 'success',
        title: 'Gold Loan Closed by Admin',
        message: `${updated.id} approved and closed cleanly. Release Slip & NOC ready.`,
      });
      handleRefresh();
    } catch (e: any) {
      addToast({ type: 'error', title: 'Closure Approval Failed', message: e.message });
    }
  };

  const handleBranchManagerFinalApprove = (loanId: string) => {
    try {
      const bmName = currentUser?.displayName || 'Branch Manager';
      goldLoanService.approveByBranchManagerFinal(loanId, bmName, activeBranchId);
      addToast({
        type: 'success',
        title: 'Approved for Disposal',
        message: 'Gold loan is now Ready to Disposal for disbursement.',
      });
      handleRefresh();
    } catch (e: any) {
      addToast({ type: 'error', title: 'Disposal Approval Failed', message: e.message });
    }
  };

  const handleDisburseSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!utrModalLoan || !utrNumber.trim()) {
      addToast({ type: 'error', title: 'UTR Required', message: 'Enter valid Bank Realization UTR / Cheque clearance reference.' });
      return;
    }
    try {
      goldLoanService.disburseGoldLoan(
        utrModalLoan.id,
        utrNumber.trim(),
        currentUser?.displayName || 'Branch Manager',
        activeBranchId
      );
      addToast({
        type: 'success',
        title: 'Gold Loan Disbursed',
        message: `Sanctioned amount ₹${Number(utrModalLoan.sanctionedLoanAmount || 0).toLocaleString('en-IN')} released to borrower account.`,
      });
      setUtrModalLoan(null);
      setUtrNumber('');
      handleRefresh();
    } catch (e: any) {
      addToast({ type: 'error', title: 'Disbursement Failed', message: e.message });
    }
  };

  const handleSendNotice = (loanId: string, stage: 'NOTICE_1' | 'NOTICE_2' | 'AUCTION_INTIMATION') => {
    try {
      const loan = goldLoanService.getLoanById(loanId);
      const interestDue = (loan?.monthlyInterestAmount || 1200) * 2;
      goldLoanService.generateOverdueNotice(loanId, stage, interestDue);
      addToast({
        type: 'success',
        title: `${stage.replace('_', ' ')} Dispatched`,
        message: `Official overdue legal notice intimation sent to customer ${loan?.customerName} via Registered SMS.`,
      });
      handleRefresh();
    } catch (e: any) {
      addToast({ type: 'error', title: 'Notice Failed', message: e.message });
    }
  };

  const getStatusBadge = (status: GoldLoanStatus) => {
    switch (status) {
      case 'APPRAISED_AWAITING_VAULT':
        return (
          <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-semibold bg-blue-50 text-blue-700 border border-blue-200 whitespace-nowrap">
            <span className="w-1.5 h-1.5 rounded-full bg-blue-500" />
            Pending BM Approval
          </span>
        );
      case 'BM_APPROVED_PENDING_ADMIN':
        return (
          <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-semibold bg-indigo-50 text-indigo-700 border border-indigo-200 whitespace-nowrap">
            <span className="w-1.5 h-1.5 rounded-full bg-indigo-500" />
            Pending Admin Final Approval
          </span>
        );
      case 'ADMIN_APPROVED_PENDING_BM_FINAL':
        return (
          <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-semibold bg-purple-50 text-purple-700 border border-purple-200 whitespace-nowrap">
            <span className="w-1.5 h-1.5 rounded-full bg-purple-500" />
            Pending BM Disposal
          </span>
        );
      case 'READY_FOR_DISPOSAL':
      case 'VAULT_LOCKED_PENDING_UTR':
        return (
          <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-semibold bg-amber-50 text-amber-800 border border-amber-200 whitespace-nowrap">
            <span className="w-1.5 h-1.5 rounded-full bg-amber-500" />
            Ready to Disposal
          </span>
        );
      case 'ACTIVE_IN_VAULT':
        return (
          <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-semibold bg-emerald-50 text-emerald-700 border border-emerald-200 whitespace-nowrap">
            <span className="w-1.5 h-1.5 rounded-full bg-emerald-500" />
            Sealed in Vault
          </span>
        );
      case 'OVERDUE_NOTICE_1':
        return (
          <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-semibold bg-orange-50 text-orange-700 border border-orange-200 whitespace-nowrap">
            <span className="w-1.5 h-1.5 rounded-full bg-orange-500" />
            Overdue (Notice 1)
          </span>
        );
      case 'OVERDUE_NOTICE_2':
        return (
          <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-semibold bg-rose-50 text-rose-700 border border-rose-200 whitespace-nowrap">
            <span className="w-1.5 h-1.5 rounded-full bg-rose-500" />
            Overdue (Notice 2)
          </span>
        );
      case 'AUCTION_INTIMATION':
        return (
          <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-semibold bg-red-50 text-red-700 border border-red-200 whitespace-nowrap">
            <span className="w-1.5 h-1.5 rounded-full bg-red-500" />
            Auction Due
          </span>
        );
      case 'REDEMPTION_PENDING_ADMIN':
        return (
          <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-semibold bg-indigo-50 text-indigo-800 border border-indigo-200 whitespace-nowrap">
            <span className="w-1.5 h-1.5 rounded-full bg-indigo-600 animate-pulse" />
            Closure Pending Admin
          </span>
        );
      case 'REDEEMED_PACKET_RELEASED':
        return (
          <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-semibold bg-slate-100 text-slate-700 border border-slate-200 whitespace-nowrap">
            <span className="w-1.5 h-1.5 rounded-full bg-slate-400" />
            Redeemed
          </span>
        );
      default:
        return (
          <span className="px-2.5 py-1 rounded-full text-[11px] font-semibold bg-slate-100 text-slate-700 border border-slate-200 whitespace-nowrap">
            {status}
          </span>
        );
    }
  };

  return (
    <div className="space-y-5 font-body pb-12">
      {/* ── EXECUTIVE BREADCRUMB & HEADER ── */}
      <div className="space-y-3">
        <nav className="flex items-center gap-1.5 flex-wrap" aria-label="Breadcrumb">
          <Link
            to="/dashboard"
            className="text-slate-400 hover:text-[#9A7209] transition-colors p-1 rounded-md hover:bg-slate-100"
            title="Dashboard"
          >
            <Home size={13} />
          </Link>
          <ChevronRight size={12} className="text-slate-300" />
          <Link
            to="/loans/business"
            className="text-xs font-semibold text-slate-500 hover:text-[#0B1F3A] transition-colors px-1.5 py-0.5 rounded hover:bg-slate-100"
          >
            Loans
          </Link>
          <ChevronRight size={12} className="text-slate-300" />
          <span className="text-xs font-bold text-[#0B1F3A] px-2 py-0.5 bg-slate-100/80 rounded-md">
            Gold Loan &amp; Safe Vault
          </span>
        </nav>

        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-center gap-3.5 min-w-0">
            <span className="w-11 h-11 rounded-2xl bg-[#0B1F3A] border border-[#D4AF37]/40 text-[#D4AF37] shadow-sm flex items-center justify-center shrink-0">
              <Coins size={20} />
            </span>
            <div className="min-w-0">
              <h1 className="text-2xl font-display font-bold text-[#0B1F3A] tracking-tight leading-tight">
                Gold Loan &amp; Safe Vault Register
              </h1>
              <p className="text-xs text-slate-500 mt-0.5">
                Daily Bullion Rates, Multi-Item Appraisal, Dual-Custody Safe Storage &amp; Redemption Management
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2.5 shrink-0 flex-wrap sm:flex-nowrap">
            {userRole === 'admin' && (
              <button
                type="button"
                onClick={() => setAdminShowAllGoldLoans((prev) => !prev)}
                className={`h-9 px-3 rounded-xl border text-xs font-bold transition-colors cursor-pointer whitespace-nowrap ${
                  adminShowAllGoldLoans
                    ? 'bg-[#0B1F3A] text-[#F5D061] border-[#0B1F3A]'
                    : 'bg-white text-[#0B1F3A] border-slate-200 hover:border-[#D4AF37]'
                }`}
                title="Toggle between All Branches company-wide view and selected branch"
              >
                {adminShowAllGoldLoans ? 'Showing: All Branches' : 'Show All Branches'}
              </button>
            )}
            <BranchSwitchPill allowAllForAdmin pendingSource="gold" />
            {userRole === 'admin' ? (
              <button
                type="button"
                onClick={() => setIsRateModalOpen(true)}
                className="h-10 px-4 rounded-xl bg-[#0B1F3A] hover:bg-[#163359] text-white text-xs font-semibold flex items-center gap-1.5 transition-colors shadow-2xs cursor-pointer whitespace-nowrap"
              >
                <RefreshCw size={14} className="text-[#F5D061]" />
                <span>Update Daily Rate</span>
              </button>
            ) : (
              <button
                type="button"
                onClick={() => setIsRateModalOpen(true)}
                className="h-10 px-4 rounded-xl bg-white hover:bg-slate-50 text-[#0B1F3A] border border-slate-200/90 text-xs font-semibold flex items-center gap-1.5 transition-colors shadow-2xs cursor-pointer whitespace-nowrap"
              >
                <Eye size={14} className="text-[#9A7209]" />
                <span>View Rate Slabs</span>
              </button>
            )}

            <button
              type="button"
              onClick={() => {
                if (isAllBranchesValue(goldViewScope)) {
                  setPendingAppraisalReferral(null);
                  setPendingAppraisalBranchId('');
                  setIsAllBranchSelectPromptOpen(true);
                  return;
                }
                setSelectedReferralForAppraisal(null);
                setAppraisalModalSessionKey((k) => k + 1);
                setIsAppraisalModalOpen(true);
              }}
              className="h-10 px-4 rounded-xl bg-gradient-to-b from-[#E5C158] to-[#C9A227] hover:from-[#ECCB69] hover:to-[#D4AF37] text-[#0B1F3A] text-xs font-bold flex items-center gap-1.5 shadow-sm transition-all cursor-pointer whitespace-nowrap"
            >
              <Plus size={15} strokeWidth={2.5} />
              <span>New Gold Appraisal</span>
            </button>
          </div>
        </div>
      </div>

      {/* ── Deep Navy Institutional Bullion Rate Banner ── */}
      <div className="bg-gradient-to-r from-[#0B1F3A] via-[#12294A] to-[#19355E] rounded-2xl border border-[#0B1F3A] px-5 py-3.5 text-white shadow-sm flex flex-col lg:flex-row lg:items-center justify-between gap-3.5">
        <div className="flex items-center gap-3.5 min-w-0">
          <span className="w-10 h-10 rounded-xl bg-[#D4AF37]/15 border border-[#D4AF37]/35 text-[#F5D061] flex items-center justify-center shrink-0">
            <Coins size={18} />
          </span>

          <div className="flex flex-col gap-1.5 min-w-0">
            <div className="flex items-center gap-2.5 flex-wrap">
              <span className="text-[11px] font-bold uppercase tracking-wider text-slate-200 whitespace-nowrap">
                Today&apos;s 22K Gold Rate
              </span>
              <span className="text-xl leading-none font-extrabold font-manrope text-[#F5D061] tabular-nums whitespace-nowrap">
                ₹{rateMaster.daily22KRatePerGram.toLocaleString('en-IN')}/g
              </span>
              {rateMaster.mode === 'MANUAL' ? (
                <span className="px-2.5 py-0.5 rounded-full text-[10px] font-bold uppercase bg-amber-500/20 text-amber-200 border border-amber-400/35 whitespace-nowrap">
                  Manual
                </span>
              ) : (
                <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[10px] font-bold uppercase bg-emerald-500/20 text-emerald-200 border border-emerald-400/35 whitespace-nowrap">
                  <span className="w-1.5 h-1.5 rounded-full bg-emerald-400" />
                  Live Auto
                </span>
              )}
              {rateMaster.rateDate && (
                <span className="px-2 py-0.5 rounded-md bg-white/10 border border-white/15 text-[10.5px] font-manrope font-semibold text-slate-200 tabular-nums whitespace-nowrap">
                  {rateMaster.rateDate}
                </span>
              )}
              <span className="px-2.5 py-0.5 rounded-full bg-[#D4AF37]/15 border border-[#D4AF37]/40 text-[10.5px] font-bold font-manrope text-[#F5D061] tabular-nums whitespace-nowrap">
                Max {rateMaster.maxPermittedLtvPercent}% LTV
              </span>
            </div>

            <div className="flex items-center gap-2 flex-wrap text-[11px] text-slate-300">
              <span className="px-2 py-0.5 rounded-full text-[10px] font-bold uppercase bg-sky-500/20 text-sky-200 border border-sky-400/35 whitespace-nowrap">
                {isAllBranchesValue(goldViewScope)
                  ? `Company-Wide Reference · ${rateMaster.marketLocation || 'Gobichettipalayam, TN'}`
                  : `${formatBranchLabel(goldViewScope).display} · ${rateMaster.marketLocation || 'Gobichettipalayam, TN'}`}
              </span>
              <span className="text-slate-400">•</span>
              <span className="font-medium text-slate-300">
                {rateMaster.sourceLabel || 'Daily Rate'}
                {rateMaster.updatedAt ? ` (${rateMaster.updatedAt})` : ''}
              </span>
            </div>
          </div>
        </div>

        <div className="flex items-center gap-2 flex-wrap sm:flex-nowrap shrink-0 lg:justify-end">
          <span className="h-8 px-3 rounded-xl bg-white/10 border border-white/15 text-[11px] font-manrope font-semibold text-white tabular-nums inline-flex items-center whitespace-nowrap">
            24K ₹{rate24K.toLocaleString('en-IN')}
          </span>
          <span className="h-8 px-3 rounded-xl bg-white/10 border border-white/15 text-[11px] font-manrope font-semibold text-white tabular-nums inline-flex items-center whitespace-nowrap">
            18K ₹{rate18K.toLocaleString('en-IN')}
          </span>
          <button
            type="button"
            onClick={handleSyncLiveRateNow}
            disabled={isSyncingLiveRate}
            title="Sync Live Online Gold Rate Now"
            aria-label="Sync Live Online Gold Rate Now"
            className="h-8 px-3.5 rounded-xl bg-white/10 hover:bg-white/20 border border-white/20 text-white text-[11px] font-semibold inline-flex items-center gap-1.5 transition-colors cursor-pointer disabled:opacity-50 shrink-0 whitespace-nowrap"
          >
            <RefreshCw
              size={12}
              className={isSyncingLiveRate ? 'animate-spin text-emerald-300' : 'text-[#F5D061]'}
            />
            <span>{isSyncingLiveRate ? 'Syncing...' : 'Sync Rate'}</span>
          </button>
        </div>
      </div>

      {/* ── Standardized 4-Card Vault KPI Strip ── */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white rounded-2xl border border-slate-200/90 px-5 py-4 shadow-[0_1px_4px_rgba(11,31,58,0.04)] hover:border-slate-300/90 transition-colors flex flex-col justify-between gap-3">
          <div className="h-8 flex items-center justify-between gap-2">
            <span className="text-[10.5px] font-bold uppercase tracking-[0.07em] text-slate-500 whitespace-nowrap">
              Active Vault Packets
            </span>
            <span className="w-9 h-9 rounded-xl bg-slate-100 border border-slate-200 text-[#0B1F3A] flex items-center justify-center shrink-0">
              <Lock size={16} />
            </span>
          </div>
          <div className="flex items-baseline gap-1.5">
            <span className="text-[26px] leading-none font-extrabold text-[#0B1F3A] font-manrope tracking-tight tabular-nums">
              {vaultStats.totalPacketsInSafe}
            </span>
            <span className="text-xs font-sans font-semibold text-slate-500">
              {vaultStats.totalPacketsInSafe === 1 ? 'Packet' : 'Packets'}
            </span>
          </div>
          <div className="pt-2.5 border-t border-slate-100 flex items-center gap-1.5 text-[11.5px] text-slate-500 font-medium">
            <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 shrink-0" />
            <span>Double-Custody Locked</span>
          </div>
        </div>

        <div className="bg-white rounded-2xl border border-slate-200/90 px-5 py-4 shadow-[0_1px_4px_rgba(11,31,58,0.04)] hover:border-slate-300/90 transition-colors flex flex-col justify-between gap-3">
          <div className="h-8 flex items-center justify-between gap-2">
            <span className="text-[10.5px] font-bold uppercase tracking-[0.07em] text-slate-500 whitespace-nowrap">
              Total Gross Weight
            </span>
            <span className="w-9 h-9 rounded-xl bg-amber-50 text-amber-700 border border-amber-200/70 flex items-center justify-center shrink-0">
              <Scale size={16} />
            </span>
          </div>
          <div className="flex items-baseline gap-1.5">
            <span className="text-[26px] leading-none font-extrabold text-[#0B1F3A] font-manrope tracking-tight tabular-nums">
              {(Number(vaultStats.totalGrossWeight) || 0).toFixed(2)}
            </span>
            <span className="text-xs font-sans font-semibold text-slate-500">grams</span>
          </div>
          <div className="pt-2.5 border-t border-slate-100 flex items-center gap-1.5 text-[11.5px] text-slate-500 font-medium">
            <span className="w-1.5 h-1.5 rounded-full bg-[#D4AF37] shrink-0" />
            <span>Physical ornaments pledged</span>
          </div>
        </div>

        <div className="bg-white rounded-2xl border border-slate-200/90 px-5 py-4 shadow-[0_1px_4px_rgba(11,31,58,0.04)] hover:border-slate-300/90 transition-colors flex flex-col justify-between gap-3">
          <div className="h-8 flex items-center justify-between gap-2">
            <span className="text-[10.5px] font-bold uppercase tracking-[0.07em] text-slate-500 whitespace-nowrap">
              Total Net Gold Weight
            </span>
            <span className="w-9 h-9 rounded-xl bg-[#FAF8F3] text-[#996515] border border-[#E6D5A7] flex items-center justify-center shrink-0">
              <Gem size={16} />
            </span>
          </div>
          <div className="flex items-baseline gap-1.5">
            <span className="text-[26px] leading-none font-extrabold text-[#0B1F3A] font-manrope tracking-tight tabular-nums">
              {(Number(vaultStats.totalNetWeight) || 0).toFixed(2)}
            </span>
            <span className="text-xs font-sans font-semibold text-slate-500">grams</span>
          </div>
          <div className="pt-2.5 border-t border-slate-100 flex items-center gap-1.5 text-[11.5px] text-slate-500 font-medium">
            <span className="w-1.5 h-1.5 rounded-full bg-amber-500 shrink-0" />
            <span>Pure gold backing corpus</span>
          </div>
        </div>

        <div className="bg-white rounded-2xl border border-slate-200/90 px-5 py-4 shadow-[0_1px_4px_rgba(11,31,58,0.04)] hover:border-slate-300/90 transition-colors flex flex-col justify-between gap-3">
          <div className="h-8 flex items-center justify-between gap-2">
            <span className="text-[10.5px] font-bold uppercase tracking-[0.07em] text-slate-500 whitespace-nowrap">
              Disbursed Gold Corpus
            </span>
            <span className="w-9 h-9 rounded-xl bg-emerald-50 text-emerald-700 border border-emerald-200/70 flex items-center justify-center shrink-0">
              <TrendingUp size={16} />
            </span>
          </div>
          <div className="flex items-baseline gap-1.5">
            <span className="text-[26px] leading-none font-extrabold text-[#0B1F3A] font-manrope tracking-tight tabular-nums">
              ₹{vaultStats.totalDisbursedCorpus.toLocaleString('en-IN')}
            </span>
          </div>
          <div className="pt-2.5 border-t border-slate-100 flex items-center gap-1.5 text-[11.5px] text-slate-500 font-medium">
            <span className="w-1.5 h-1.5 rounded-full bg-[#0B1F3A] shrink-0" />
            <span>Active loan portfolio</span>
          </div>
        </div>
      </div>

      {/* ── Unified Segmented Tab & Search Control Bar ── */}
      <div className="bg-white p-1.5 rounded-2xl border border-slate-200/90 shadow-[0_1px_4px_rgba(11,31,58,0.04)] flex flex-col xl:flex-row xl:items-center justify-between gap-2">
        <div className="flex items-center gap-1 overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
          <button
            type="button"
            onClick={() => setActiveTab('active')}
            className={`h-9 px-3 rounded-xl inline-flex items-center justify-center gap-1.5 text-xs font-semibold transition-all cursor-pointer whitespace-nowrap shrink-0 ${
              activeTab === 'active'
                ? 'bg-[#0B1F3A] text-white shadow-xs'
                : 'text-slate-600 hover:text-[#0B1F3A] hover:bg-slate-50'
            }`}
          >
            <Lock size={14} className={activeTab === 'active' ? 'text-[#D4AF37]' : 'text-slate-400'} />
            <span>Active Vault Register</span>
            <span
              className={`min-w-[18px] h-[18px] px-1.5 inline-flex items-center justify-center rounded-full text-[10px] font-manrope font-bold tabular-nums leading-none ${
                activeTab === 'active'
                  ? 'bg-white/15 text-[#F5D061]'
                  : 'bg-emerald-50 text-emerald-700 border border-emerald-200'
              }`}
            >
              {allLoans.filter((l) => l.status === 'ACTIVE_IN_VAULT' || l.status.startsWith('APPRAISED') || l.status.startsWith('VAULT_LOCKED')).length}
            </span>
          </button>

          {showWaitingForApprovalTab && (
            <button
              type="button"
              onClick={() => setActiveTab('waiting_approval')}
              className={`h-9 px-3 rounded-xl inline-flex items-center justify-center gap-1.5 text-xs font-semibold transition-all cursor-pointer whitespace-nowrap shrink-0 ${
                activeTab === 'waiting_approval'
                  ? 'bg-[#0B1F3A] text-white shadow-xs'
                  : 'text-slate-600 hover:text-[#0B1F3A] hover:bg-slate-50'
              }`}
            >
              <Clock size={14} className={activeTab === 'waiting_approval' ? 'text-[#D4AF37]' : 'text-indigo-500'} />
              <span>Waiting for Approval</span>
              <span
                className={`min-w-[18px] h-[18px] px-1.5 inline-flex items-center justify-center rounded-full text-[10px] font-manrope font-bold tabular-nums leading-none ${
                  activeTab === 'waiting_approval'
                    ? 'bg-white/15 text-[#F5D061]'
                    : 'bg-indigo-50 text-indigo-700 border border-indigo-200'
                }`}
              >
                {waitingForApprovalBadgeCount}
              </span>
            </button>
          )}

          <button
            type="button"
            onClick={() => setActiveTab('overdue')}
            className={`h-9 px-3 rounded-xl inline-flex items-center justify-center gap-1.5 text-xs font-semibold transition-all cursor-pointer whitespace-nowrap shrink-0 ${
              activeTab === 'overdue'
                ? 'bg-[#0B1F3A] text-white shadow-xs'
                : 'text-slate-600 hover:text-[#0B1F3A] hover:bg-slate-50'
            }`}
          >
            <AlertTriangle size={14} className={activeTab === 'overdue' ? 'text-[#D4AF37]' : 'text-slate-400'} />
            <span>Overdue &amp; Renewals</span>
            {overdueLoans.length > 0 && (
              <span
                className={`min-w-[18px] h-[18px] px-1.5 inline-flex items-center justify-center rounded-full text-[10px] font-manrope font-bold tabular-nums leading-none ${
                  activeTab === 'overdue'
                    ? 'bg-white/15 text-[#F5D061]'
                    : 'bg-rose-50 text-rose-700 border border-rose-200'
                }`}
              >
                {overdueLoans.length}
              </span>
            )}
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('redemption')}
            className={`h-9 px-3 rounded-xl inline-flex items-center justify-center gap-1.5 text-xs font-semibold transition-all cursor-pointer whitespace-nowrap shrink-0 ${
              activeTab === 'redemption'
                ? 'bg-[#0B1F3A] text-white shadow-xs'
                : 'text-slate-600 hover:text-[#0B1F3A] hover:bg-slate-50'
            }`}
          >
            <CheckCircle2 size={14} className={activeTab === 'redemption' ? 'text-[#D4AF37]' : 'text-slate-400'} />
            <span>Redemptions</span>
            <span
              className={`min-w-[18px] h-[18px] px-1.5 inline-flex items-center justify-center rounded-full text-[10px] font-manrope font-bold tabular-nums leading-none ${
                activeTab === 'redemption'
                  ? 'bg-white/15 text-[#F5D061]'
                  : 'bg-slate-100 text-slate-700'
              }`}
            >
              {allLoans.filter((l) => l.status === 'REDEEMED_PACKET_RELEASED').length}
            </span>
          </button>

          {showCroReferralsTab && (
            <button
              type="button"
              onClick={() => setActiveTab('referrals')}
              className={`h-9 px-3 rounded-xl inline-flex items-center justify-center gap-1.5 text-xs font-semibold transition-all cursor-pointer whitespace-nowrap shrink-0 ${
                activeTab === 'referrals'
                  ? 'bg-[#0B1F3A] text-white shadow-xs'
                  : 'text-slate-600 hover:text-[#0B1F3A] hover:bg-slate-50'
              }`}
            >
              <Send size={14} className={activeTab === 'referrals' ? 'text-[#D4AF37]' : 'text-slate-400'} />
              <span>CRO Referrals</span>
              <span
                className={`min-w-[18px] h-[18px] px-1.5 inline-flex items-center justify-center rounded-full text-[10px] font-manrope font-bold tabular-nums leading-none ${
                  activeTab === 'referrals'
                    ? 'bg-white/15 text-[#F5D061]'
                    : 'bg-blue-50 text-blue-700 border border-blue-200'
                }`}
              >
                {allReferrals.filter((r) => r.status === 'PENDING').length}
              </span>
            </button>
          )}
        </div>

        <div className="relative w-full xl:w-80 2xl:w-96 shrink-0">
          <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-[#9A7209] pointer-events-none" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search by Mobile No., Name, ID, or Packet..."
            className="h-9 w-full pl-9 pr-8 rounded-xl bg-slate-50/70 focus:bg-white border border-slate-200/90 focus:border-[#D4AF37] focus:ring-2 focus:ring-[#D4AF37]/15 text-xs font-medium text-[#0B1F3A] placeholder:text-slate-400 focus:outline-none transition-all"
          />
          {searchQuery && (
            <button
              type="button"
              onClick={() => setSearchQuery('')}
              aria-label="Clear search filter"
              className="absolute right-2 top-1/2 -translate-y-1/2 p-1 rounded-md text-slate-400 hover:text-[#0B1F3A] hover:bg-slate-200/60 cursor-pointer transition-colors"
            >
              <X size={13} />
            </button>
          )}
        </div>
      </div>

      {/* ── Unified Safe Vault & Loan Workspace Table Card ── */}
      <div className="bg-white rounded-2xl border border-slate-200/90 shadow-xs overflow-hidden">

        {/* ── CRO REFERRALS (Branch Manager & Credit Manager Only) ── */}
        {activeTab === 'referrals' && showCroReferralsTab && (
          <div>
            <div className="bg-gradient-to-r from-[#0B1F3A] via-[#12294A] to-[#19355E] border-b border-white/10 px-5 sm:px-6 py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <h3 className="font-display text-sm font-bold text-white tracking-wide uppercase">
                  CRO Lead Referrals Queue
                </h3>
                <p className="text-xs text-slate-300 mt-0.5">
                  Customer leads referred by CROs from the field. Convert into gold appraisal with 1-click.
                </p>
              </div>
              <button
                type="button"
                onClick={() => {
                  setSelectedReferralForAppraisal(null);
                  setAppraisalModalSessionKey((k) => k + 1);
                  setIsAppraisalModalOpen(true);
                }}
                className="h-9 px-3.5 rounded-xl bg-gradient-to-b from-[#E5C158] to-[#C9A227] hover:from-[#ECCB69] hover:to-[#D4AF37] text-[#0B1F3A] text-xs font-bold flex items-center gap-1.5 transition-all cursor-pointer whitespace-nowrap self-start sm:self-auto shadow-xs"
              >
                <Plus size={14} strokeWidth={2.5} />
                <span>Direct Walk-In Appraisal</span>
              </button>
            </div>

            <div className="overflow-x-auto w-full custom-scrollbar">
              <table className="w-full text-left text-xs border-collapse min-w-[860px]">
                <thead className="bg-[#FAF8F3] border-b border-[#E6D5A7]/60 text-[10.5px] font-semibold text-[#7A5A0B] uppercase tracking-[0.06em] whitespace-nowrap">
                  <tr>
                    <th className="py-3.5 px-5">Referral ID</th>
                    <th className="py-3.5 px-3">Customer Details</th>
                    <th className="py-3.5 px-3">Referring CRO</th>
                    <th className="py-3.5 px-3">Referred On</th>
                    <th className="py-3.5 px-3">Notes</th>
                    <th className="py-3.5 px-3">Status</th>
                    <th className="py-3.5 px-5 text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {filteredReferrals.length === 0 ? (
                    <tr>
                      <td colSpan={7} className="text-center py-10 text-slate-400">
                        No referrals found matching the search criteria.
                      </td>
                    </tr>
                  ) : (
                    filteredReferrals.map((r, idx) => (
                      <tr
                        key={r.id}
                        className={`transition-colors ${
                          idx % 2 === 1 ? 'bg-slate-50/35 hover:bg-[#FAF8F3]/60' : 'bg-white hover:bg-[#FAF8F3]/60'
                        }`}
                      >
                        <td className="py-3.5 px-5 font-manrope font-bold text-[#0B1F3A] tabular-nums whitespace-nowrap">
                          {r.id}
                        </td>
                        <td className="py-3.5 px-3">
                          <div className="font-display font-semibold text-[#0B1F3A]">{r.customerName}</div>
                          <div className="text-[11px] text-slate-500 font-manrope tabular-nums">{r.customerMobile}</div>
                        </td>
                        <td className="py-3.5 px-3">
                          <span className="px-2 py-0.5 rounded-md bg-slate-100 text-slate-700 font-manrope font-semibold text-[11px] tabular-nums whitespace-nowrap">
                            {r.employeeId}
                          </span>
                        </td>
                        <td className="py-3.5 px-3 text-slate-500 font-manrope text-[11px] tabular-nums whitespace-nowrap">
                          {r.referredAt}
                        </td>
                        <td className="py-3.5 px-3 text-slate-600 max-w-xs truncate text-[11px]">{r.notes || '—'}</td>
                        <td className="py-3.5 px-3 whitespace-nowrap">
                          {r.status === 'PENDING' ? (
                            <span className="px-2.5 py-1 rounded-full text-[10.5px] font-semibold bg-amber-50 text-amber-800 border border-amber-200">
                              Pending Contact
                            </span>
                          ) : (
                            <span className="px-2.5 py-1 rounded-full text-[10.5px] font-semibold bg-emerald-50 text-emerald-700 border border-emerald-200 font-manrope tabular-nums">
                              Converted: {r.convertedGoldLoanId}
                            </span>
                          )}
                        </td>
                        <td className="py-3.5 px-5 text-right whitespace-nowrap">
                          {r.status === 'PENDING' ? (
                            <button
                              type="button"
                              onClick={() => {
                                setSelectedReferralForAppraisal(r);
                                setAppraisalModalSessionKey((k) => k + 1);
                                setIsAppraisalModalOpen(true);
                              }}
                              className="px-3 py-1.5 rounded-lg bg-gradient-to-b from-[#E5C158] to-[#C9A227] hover:from-[#ECCB69] hover:to-[#D4AF37] text-[#0B1F3A] text-[11px] font-bold transition-all shadow-2xs cursor-pointer"
                            >
                              Appraise Loan
                            </button>
                          ) : (
                            <button
                              type="button"
                              onClick={() => {
                                if (r.convertedGoldLoanId) {
                                  setSearchQuery(r.convertedGoldLoanId);
                                  setActiveTab('active');
                                }
                              }}
                              className="text-xs text-[#0B1F3A] hover:underline font-semibold cursor-pointer"
                            >
                              View Gold Loan
                            </button>
                          )}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {/* ── ACTIVE VAULT REGISTER & WAITING FOR APPROVAL (ADMIN) ── */}
        {(activeTab === 'active' || (activeTab === 'waiting_approval' && showWaitingForApprovalTab)) && (() => {
          const isWaitingTab = activeTab === 'waiting_approval' && showWaitingForApprovalTab;
          const displayLoans = isWaitingTab ? waitingForApprovalLoans : activeVaultLoans;
          return (
            <div>
              <div className="bg-gradient-to-r from-[#0B1F3A] via-[#12294A] to-[#19355E] border-b border-white/10 px-5 sm:px-6 py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div>
                  <h3 className="font-display text-sm font-bold text-white tracking-wide uppercase">
                    {isWaitingTab
                      ? 'Waiting for Admin Approval'
                      : 'Digital Safe Vault Register & Pledged Inventory'}
                  </h3>
                  <p className="text-xs text-slate-300 mt-0.5">
                    {isWaitingTab
                      ? 'Gold loan appraisals approved by Branch Managers and awaiting your Admin verification & approval'
                      : 'Dual-Custody Lock System: Credit Manager Appraiser + Branch Manager Key Custodian Sign-off'}
                  </p>
                </div>
                {isWaitingTab ? (
                  <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-indigo-500/20 border border-indigo-300/40 text-[11px] font-manrope font-semibold text-indigo-100 whitespace-nowrap tabular-nums self-start sm:self-auto">
                    <span className="w-1.5 h-1.5 rounded-full bg-amber-300" />
                    <span>
                      {displayLoans.length} {displayLoans.length === 1 ? 'Loan' : 'Loans'} Awaiting Admin Approval
                    </span>
                  </div>
                ) : (
                  <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-white/10 border border-emerald-400/35 text-[11px] font-manrope font-semibold text-emerald-200 whitespace-nowrap tabular-nums self-start sm:self-auto">
                    <span className="w-1.5 h-1.5 rounded-full bg-emerald-400" />
                    <span>
                      Vault Active · {(Number(vaultStats.totalGrossWeight) || 0).toFixed(2)} g Gross /{' '}
                      {(Number(vaultStats.totalNetWeight) || 0).toFixed(2)} g Net
                    </span>
                  </div>
                )}
              </div>

              <div className="overflow-x-auto w-full custom-scrollbar">
                <table className="w-full text-left text-xs border-collapse min-w-[880px]">
                  <thead className="bg-[#FAF8F3] border-b border-[#E6D5A7]/60 text-[10.5px] font-semibold text-[#7A5A0B] uppercase tracking-[0.06em] whitespace-nowrap">
                    <tr>
                      <th className="py-3.5 px-5">Loan, Packet &amp; Branch</th>
                      <th className="py-3.5 px-3">Customer</th>
                      <th className="py-3.5 px-3">Gold &amp; Ornaments</th>
                      <th className="py-3.5 px-3">Branch Vault &amp; Custody</th>
                      <th className="py-3.5 px-3 text-right">Sanction &amp; Rate</th>
                      <th className="py-3.5 px-3 text-center">Status</th>
                      <th className="py-3.5 px-5 text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {displayLoans.length === 0 ? (
                      <tr>
                        <td colSpan={7} className="text-center py-10 text-slate-400">
                          {isWaitingTab
                            ? 'No gold loans waiting for Admin approval right now.'
                            : 'No gold loans found matching your query.'}
                        </td>
                      </tr>
                    ) : (
                      displayLoans.map((loan, idx) => {
                      const cmSigned = loan.dualCustodySignoff.isCreditManagerAppraised;
                      const bmSigned = loan.dualCustodySignoff.isBranchManagerVaultLocked;
                      const bothSigned = cmSigned && bmSigned;
                      const totals = computeGoldLoanTotals(loan, rateMaster.daily22KRatePerGram);
                      const branchBadge = formatBranchLabel(loan.branchId, loan.branchName);

                      return (
                        <tr
                          key={loan.id}
                          className={`transition-colors ${
                            idx % 2 === 1 ? 'bg-slate-50/35 hover:bg-[#FAF8F3]/60' : 'bg-white hover:bg-[#FAF8F3]/60'
                          }`}
                        >
                          {/* Loan, Packet & Branch */}
                          <td className="py-3.5 px-5 whitespace-nowrap">
                            <div className="flex items-center gap-1.5">
                              <span className="font-manrope font-bold text-[12.5px] text-[#0B1F3A] tabular-nums">
                                {loan.id}
                              </span>
                              <span className="text-[10.5px] text-slate-400 font-manrope tabular-nums">
                                {loan.createdAt.slice(0, 10)}
                              </span>
                            </div>
                            <div className="mt-1 flex items-center gap-1.5 flex-wrap">
                              <span className="font-manrope font-semibold text-[#8C6808] bg-[#FAF8F3] px-2 py-0.5 rounded-md border border-[#E6D5A7] inline-block text-[10.5px] tabular-nums">
                                {loan.tamperProofPacketSerialNo}
                              </span>
                              <span className="inline-flex items-center px-2 py-0.5 rounded-md bg-slate-100 border border-slate-200 text-[10px] font-bold text-[#0B1F3A]">
                                {branchBadge.display}
                              </span>
                            </div>
                          </td>

                          {/* Customer */}
                          <td
                            className="py-3.5 px-3 cursor-pointer group whitespace-nowrap"
                            onClick={() => setSelectedLoanForCustomerDetails(loan)}
                            title="Click to view Customer & Vault Dossier"
                          >
                            <div className="font-display font-semibold text-[13px] text-[#0B1F3A] group-hover:text-[#9A7209] flex items-center gap-1 transition-colors whitespace-nowrap">
                              <span>{loan.customerName}</span>
                              <ArrowUpRight size={12} className="opacity-50 group-hover:opacity-100 text-[#9A7209] transition-opacity shrink-0" />
                            </div>
                            <div className="text-[11px] text-slate-500 font-manrope tabular-nums mt-0.5 whitespace-nowrap">
                              +91 {loan.customerMobile.replace('+91', '').trim()}
                            </div>
                          </td>

                          {/* Gold & Ornaments */}
                          <td className="py-3.5 px-3 whitespace-nowrap">
                            <div className="font-manrope font-bold text-[12.5px] text-[#0B1F3A] tabular-nums whitespace-nowrap">
                              {totals.totalNetWeightGrams.toFixed(2)} g Net{' '}
                              <span className="text-[10.5px] text-slate-500 font-medium">
                                ({totals.totalGrossWeightGrams.toFixed(2)} g Gross)
                              </span>
                            </div>
                            <div className="text-[11px] text-slate-500 mt-0.5 whitespace-nowrap">
                              {totals.totalQuantity} {totals.totalQuantity === 1 ? 'item' : 'items'} (
                              {loan.items.map((i) => i.ornamentType).slice(0, 2).join(', ')}
                              {(loan.items || []).length > 2 ? '...' : ''})
                            </div>
                          </td>

                          {/* Branch Vault & Custody */}
                          <td className="py-3.5 px-3 whitespace-nowrap">
                            <div className="font-manrope font-semibold text-[11.5px] text-[#0B1F3A] tabular-nums">
                              {loan.safeVaultLocation?.safeNumber || 'SAFE-01'} ·{' '}
                              {loan.safeVaultLocation?.rackCabinet || 'RACK-A'} ·{' '}
                              {loan.safeVaultLocation?.traySlot || 'TRAY-01'}
                            </div>
                            <div className="text-[10px] font-semibold text-slate-500 mt-0.5">
                              Vault at {branchBadge.name}
                            </div>
                            <div className="mt-1 flex items-center gap-2 text-[10.5px] font-semibold">
                              <span className={cmSigned ? 'text-emerald-700' : 'text-slate-400'}>
                                {cmSigned ? '✓ CM' : '○ CM'}
                              </span>
                              <span className={bmSigned ? 'text-emerald-700' : 'text-slate-400'}>
                                {bmSigned ? '✓ BM' : '○ BM'}
                              </span>
                            </div>
                          </td>

                          {/* Sanction & Rate */}
                          <td
                            className="py-3.5 px-3 text-right whitespace-nowrap cursor-pointer group"
                            onClick={() => setSelectedLoanForCustomerDetails(loan)}
                            title="View / Edit Sanction Details"
                          >
                            <div className="font-manrope font-bold text-[13px] text-[#0B1F3A] group-hover:text-[#9A7209] transition-colors tabular-nums">
                              ₹{Number(loan.sanctionedLoanAmount || 0).toLocaleString('en-IN')}
                            </div>
                            <div className="text-[11px] text-emerald-700 font-manrope font-semibold tabular-nums mt-0.5">
                              {loan.repaymentScheme === 'Monthly EMI'
                                ? `EMI ₹${(
                                    loan.monthlyEmiAmount ||
                                    computeGoldLoanReducingEmi(
                                      loan.sanctionedLoanAmount,
                                      loan.interestRateAnnual || 12,
                                      loan.tenureMonths || 12
                                    ).monthlyEmi
                                  ).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}/mo (Reducing · ${loan.interestRateAnnual || 12}% p.a.)`
                                : `₹${Number(loan.monthlyInterestAmount || 0).toLocaleString('en-IN')}/mo (${loan.interestRateAnnual || 12}% p.a.)`}
                            </div>
                          </td>

                          {/* Status */}
                          <td className="py-3.5 px-3 text-center whitespace-nowrap">
                            {getStatusBadge(loan.status)}
                          </td>

                          {/* Actions */}
                          <td className="py-3.5 px-5 text-right whitespace-nowrap">
                            <div className="flex items-center justify-end gap-1.5 flex-nowrap">
                              <button
                                type="button"
                                onClick={() => setSelectedLoanForPawnTicket(loan)}
                                title="Official Pawn Ticket & Pledge Receipt"
                                className="px-2.5 py-1.5 rounded-lg bg-slate-50 hover:bg-slate-100 text-[#0B1F3A] border border-slate-200/90 text-[11px] font-semibold flex items-center gap-1 transition-colors cursor-pointer whitespace-nowrap"
                              >
                                <Printer size={12} />
                                <span>View Receipt</span>
                              </button>

                              {loan.status === 'APPRAISED_AWAITING_VAULT' && !cmSigned && userRole === 'credit_manager' && (
                                <button
                                  type="button"
                                  onClick={() => handleDualSign(loan.id)}
                                  className="px-2.5 py-1.5 rounded-lg bg-[#0B1F3A] hover:bg-[#163359] text-white text-[11px] font-semibold flex items-center gap-1 transition-colors cursor-pointer whitespace-nowrap"
                                >
                                  <Lock size={12} className="text-[#F5D061]" />
                                  <span>Sign Appraisal</span>
                                </button>
                              )}

                              {loan.status === 'APPRAISED_AWAITING_VAULT' && cmSigned && !bmSigned && userRole === 'branch_manager' && (
                                <button
                                  type="button"
                                  onClick={() => handleBranchManagerApprove(loan.id)}
                                  className="px-2.5 py-1.5 rounded-lg bg-[#0B1F3A] hover:bg-[#163359] text-white text-[11px] font-semibold flex items-center gap-1 transition-colors cursor-pointer whitespace-nowrap"
                                >
                                  <CheckCircle2 size={12} className="text-[#F5D061]" />
                                  <span>Approve (BM)</span>
                                </button>
                              )}

                              {loan.status === 'BM_APPROVED_PENDING_ADMIN' && userRole === 'admin' && (
                                <button
                                  type="button"
                                  onClick={() => handleAdminFinalApprove(loan.id)}
                                  className="px-2.5 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-[11px] font-semibold flex items-center gap-1 transition-colors cursor-pointer whitespace-nowrap"
                                >
                                  <CheckCircle2 size={12} />
                                  <span>Final Approval</span>
                                </button>
                              )}

                              {loan.status === 'ADMIN_APPROVED_PENDING_BM_FINAL' &&
                                userRole === 'branch_manager' &&
                                matchBranchId(activeBranchId, loan.branchId) && (
                                <button
                                  type="button"
                                  onClick={() => handleBranchManagerFinalApprove(loan.id)}
                                  className="px-2.5 py-1.5 rounded-lg bg-[#0B1F3A] hover:bg-[#163359] text-white text-[11px] font-semibold flex items-center gap-1 transition-colors cursor-pointer whitespace-nowrap"
                                >
                                  <CheckCircle2 size={12} className="text-[#F5D061]" />
                                  <span>Approved for Disposal</span>
                                </button>
                              )}

                              {(loan.status === 'READY_FOR_DISPOSAL' || loan.status === 'VAULT_LOCKED_PENDING_UTR') &&
                                userRole === 'branch_manager' &&
                                matchBranchId(activeBranchId, loan.branchId) && (
                                <button
                                  type="button"
                                  onClick={() => {
                                    setUtrModalLoan(loan);
                                    setUtrNumber(`UTR${Date.now().toString().slice(-8)}`);
                                  }}
                                  className="px-2.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-[11px] font-semibold flex items-center gap-1 transition-colors cursor-pointer whitespace-nowrap"
                                >
                                  <IndianRupee size={12} />
                                  <span>Disposal</span>
                                </button>
                              )}

                              {loan.status === 'ACTIVE_IN_VAULT' && (
                                <button
                                  type="button"
                                  onClick={() => setSelectedLoanForRedemption(loan)}
                                  className="px-2.5 py-1.5 rounded-lg bg-gradient-to-b from-[#E5C158] to-[#C9A227] hover:from-[#ECCB69] hover:to-[#D4AF37] text-[#0B1F3A] text-[11px] font-bold flex items-center gap-1 transition-all cursor-pointer whitespace-nowrap shadow-2xs"
                                >
                                  <Award size={12} />
                                  <span>{userRole === 'admin' ? 'Release' : 'Request Close'}</span>
                                </button>
                              )}

                              {loan.status === 'REDEMPTION_PENDING_ADMIN' && (
                                userRole === 'admin' ? (
                                  <>
                                    <button
                                      type="button"
                                      onClick={() => setSelectedLoanForRedemption(loan)}
                                      className="px-2.5 py-1.5 rounded-lg bg-indigo-50 hover:bg-indigo-100 text-indigo-800 border border-indigo-200 text-[11px] font-semibold flex items-center gap-1 transition-colors cursor-pointer whitespace-nowrap"
                                    >
                                      <Eye size={12} />
                                      <span>Review Close</span>
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => handleAdminApproveRedemptionClose(loan.id)}
                                      className="px-2.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-[11px] font-semibold flex items-center gap-1 transition-colors cursor-pointer whitespace-nowrap"
                                    >
                                      <CheckCircle2 size={12} />
                                      <span>Approve &amp; Close</span>
                                    </button>
                                  </>
                                ) : (
                                  <button
                                    type="button"
                                    onClick={() => setSelectedLoanForRedemption(loan)}
                                    className="px-2.5 py-1.5 rounded-lg bg-indigo-50 text-indigo-800 border border-indigo-200 text-[11px] font-semibold flex items-center gap-1 cursor-pointer whitespace-nowrap"
                                    title="Waiting for Admin approval to close this gold loan"
                                  >
                                    <Clock size={12} />
                                    <span>Awaiting Admin</span>
                                  </button>
                                )
                              )}
                            </div>
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
          </div>
          );
        })()}

        {/* ── TAB 3: OVERDUE INTEREST & RENEWALS ── */}
        {activeTab === 'overdue' && (
          <div>
            <div className="bg-gradient-to-r from-[#0B1F3A] via-[#12294A] to-[#19355E] border-b border-white/10 px-5 sm:px-6 py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <h3 className="font-display text-sm font-bold text-white tracking-wide uppercase">
                  Overdue Interest Escalation &amp; Statutory Notices
                </h3>
                <p className="text-xs text-slate-300 mt-0.5">
                  3-Tier Statutory Warning Cycle: Notice 1 (7-Day) → Notice 2 (15-Day) → Auction Intimation (30-Day)
                </p>
              </div>
              <span className="px-3 py-1 rounded-full bg-rose-500/20 text-rose-200 border border-rose-400/35 text-xs font-manrope font-bold tabular-nums whitespace-nowrap self-start sm:self-auto">
                {overdueLoans.length} {overdueLoans.length === 1 ? 'Loan' : 'Loans'} Under Escalation
              </span>
            </div>

            <div className="overflow-x-auto w-full custom-scrollbar">
              <table className="w-full text-left text-xs border-collapse min-w-[860px]">
                <thead className="bg-[#FAF8F3] border-b border-[#E6D5A7]/60 text-[10.5px] font-semibold text-[#7A5A0B] uppercase tracking-[0.06em] whitespace-nowrap">
                  <tr>
                    <th className="py-3.5 px-5">Loan ID</th>
                    <th className="py-3.5 px-3">Customer</th>
                    <th className="py-3.5 px-3 text-right">Sanction Amount</th>
                    <th className="py-3.5 px-3">Maturity Date</th>
                    <th className="py-3.5 px-3">Notices Issued</th>
                    <th className="py-3.5 px-3">Current Status</th>
                    <th className="py-3.5 px-5 text-right">Escalation Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {overdueLoans.length === 0 ? (
                    <tr>
                      <td colSpan={7} className="text-center py-10 text-slate-400">
                        No gold loans currently flagged as overdue.
                      </td>
                    </tr>
                  ) : (
                    overdueLoans.map((loan, idx) => (
                      <tr
                        key={loan.id}
                        className={`transition-colors ${
                          idx % 2 === 1 ? 'bg-slate-50/35 hover:bg-[#FAF8F3]/60' : 'bg-white hover:bg-[#FAF8F3]/60'
                        }`}
                      >
                        <td className="py-3.5 px-5 font-manrope font-bold text-[#0B1F3A] tabular-nums whitespace-nowrap">
                          {loan.id}
                        </td>
                        <td className="py-3.5 px-3">
                          <div className="font-display font-semibold text-[#0B1F3A]">{loan.customerName}</div>
                          <div className="text-[11px] text-slate-500 font-manrope tabular-nums">{loan.customerMobile}</div>
                        </td>
                        <td className="py-3.5 px-3 text-right font-manrope font-bold text-[#0B1F3A] tabular-nums whitespace-nowrap">
                          ₹{Number(loan.sanctionedLoanAmount || 0).toLocaleString('en-IN')}
                        </td>
                        <td className="py-3.5 px-3 text-slate-600 font-manrope font-medium tabular-nums whitespace-nowrap">
                          {loan.maturityDate || '-'}
                        </td>
                        <td className="py-3.5 px-3 whitespace-nowrap">
                          <span className="text-[11px] font-manrope font-semibold text-slate-700 tabular-nums">
                            {(loan.overdueNotices || []).length} Notice(s) Sent
                          </span>
                        </td>
                        <td className="py-3.5 px-3 whitespace-nowrap">{getStatusBadge(loan.status)}</td>
                        <td className="py-3.5 px-5 text-right whitespace-nowrap">
                          <div className="flex items-center justify-end gap-1.5 flex-nowrap">
                            <button
                              type="button"
                              onClick={() => handleSendNotice(loan.id, 'NOTICE_1')}
                              className="px-2.5 py-1.5 rounded-lg bg-amber-50 hover:bg-amber-100 text-amber-900 border border-amber-200/80 text-[11px] font-semibold cursor-pointer transition-colors"
                            >
                              Send Notice 1
                            </button>
                            <button
                              type="button"
                              onClick={() => handleSendNotice(loan.id, 'NOTICE_2')}
                              className="px-2.5 py-1.5 rounded-lg bg-rose-50 hover:bg-rose-100 text-rose-800 border border-rose-200/80 text-[11px] font-semibold cursor-pointer transition-colors"
                            >
                              Send Notice 2
                            </button>
                            <button
                              type="button"
                              onClick={() => handleSendNotice(loan.id, 'AUCTION_INTIMATION')}
                              className="px-2.5 py-1.5 rounded-lg bg-rose-700 hover:bg-rose-800 text-white text-[11px] font-semibold cursor-pointer transition-colors"
                            >
                              Auction Intimation
                            </button>
                          </div>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {/* ── TAB 4: REDEMPTION & GOLD PACKET RELEASE ── */}
        {activeTab === 'redemption' && (
          <div>
            <div className="bg-gradient-to-r from-[#0B1F3A] via-[#12294A] to-[#19355E] border-b border-white/10 px-5 sm:px-6 py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <h3 className="font-display text-sm font-bold text-white tracking-wide uppercase">
                  Redemption &amp; Safe Vault Release Acknowledgment
                </h3>
                <p className="text-xs text-slate-300 mt-0.5">
                  Physical Ornament Handover · Original Pawn Ticket Surrender · Part B Compliant
                </p>
              </div>
              <span className="px-3 py-1 rounded-full bg-white/10 text-slate-200 border border-white/15 text-xs font-manrope font-semibold tabular-nums whitespace-nowrap self-start sm:self-auto">
                Closed Vault Records: {allLoans.filter((l) => l.status === 'REDEEMED_PACKET_RELEASED').length}
              </span>
            </div>

            <div className="overflow-x-auto w-full custom-scrollbar">
              <table className="w-full text-left text-xs border-collapse min-w-[860px]">
                <thead className="bg-[#FAF8F3] border-b border-[#E6D5A7]/60 text-[10.5px] font-semibold text-[#7A5A0B] uppercase tracking-[0.06em] whitespace-nowrap">
                  <tr>
                    <th className="py-3.5 px-5">Loan ID</th>
                    <th className="py-3.5 px-3">Packet Serial</th>
                    <th className="py-3.5 px-3">Borrower Name</th>
                    <th className="py-3.5 px-3 text-right">Net Gold Weight</th>
                    <th className="py-3.5 px-3">Redemption Status</th>
                    <th className="py-3.5 px-3">Release Receipt / NOC</th>
                    <th className="py-3.5 px-5 text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {redemptionLoans.length === 0 ? (
                    <tr>
                      <td colSpan={7} className="text-center py-10 text-slate-400">
                        No loans available in redemption ledger.
                      </td>
                    </tr>
                  ) : (
                    redemptionLoans.map((loan, idx) => {
                      const totals = computeGoldLoanTotals(loan, rateMaster.daily22KRatePerGram);
                      return (
                        <tr
                          key={loan.id}
                          className={`transition-colors ${
                            idx % 2 === 1 ? 'bg-slate-50/35 hover:bg-[#FAF8F3]/60' : 'bg-white hover:bg-[#FAF8F3]/60'
                          }`}
                        >
                          <td className="py-3.5 px-5 font-manrope font-bold text-[#0B1F3A] tabular-nums whitespace-nowrap">
                            {loan.id}
                          </td>
                          <td className="py-3.5 px-3 font-manrope font-bold text-[#8C6808] tabular-nums whitespace-nowrap">
                            {loan.tamperProofPacketSerialNo}
                          </td>
                          <td className="py-3.5 px-3">
                            <div className="font-display font-semibold text-[#0B1F3A]">{loan.customerName}</div>
                            <div className="text-[11px] text-slate-500 font-manrope tabular-nums">{loan.customerMobile}</div>
                          </td>
                          <td className="py-3.5 px-3 text-right font-manrope font-bold text-[#0B1F3A] tabular-nums whitespace-nowrap">
                            {totals.totalNetWeightGrams.toFixed(2)} g
                          </td>
                          <td className="py-3.5 px-3 whitespace-nowrap">{getStatusBadge(loan.status)}</td>
                          <td className="py-3.5 px-3 whitespace-nowrap">
                            {loan.redemption ? (
                              <div className="text-[11px]">
                                <div className="font-manrope font-bold text-emerald-700 tabular-nums">
                                  {loan.redemption.receiptNo}
                                </div>
                                <div className="text-[10px] text-slate-500 font-manrope tabular-nums">
                                  {loan.redemption.redemptionDate.slice(0, 10)}
                                </div>
                              </div>
                            ) : (
                              <span className="text-slate-400 text-[11px]">Active in Vault</span>
                            )}
                          </td>
                          <td className="py-3.5 px-5 text-right whitespace-nowrap">
                            {loan.status === 'REDEEMED_PACKET_RELEASED' ? (
                              <button
                                type="button"
                                onClick={() => setSelectedLoanForRedemption(loan)}
                                className="px-3 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-[#0B1F3A] border border-slate-200/90 text-[11px] font-semibold flex items-center gap-1 transition-colors ml-auto cursor-pointer"
                              >
                                <Printer size={13} />
                                <span>Print Release Slip</span>
                              </button>
                            ) : loan.status === 'REDEMPTION_PENDING_ADMIN' ? (
                              userRole === 'admin' ? (
                                <div className="inline-flex items-center justify-end gap-1.5">
                                  <button
                                    type="button"
                                    onClick={() => setSelectedLoanForRedemption(loan)}
                                    className="px-2.5 py-1.5 rounded-lg bg-indigo-50 hover:bg-indigo-100 text-indigo-800 border border-indigo-200 text-[11px] font-semibold flex items-center gap-1 cursor-pointer"
                                  >
                                    <Eye size={12} />
                                    <span>Review</span>
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => handleAdminApproveRedemptionClose(loan.id)}
                                    className="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-[11px] font-bold flex items-center gap-1 transition-colors cursor-pointer"
                                  >
                                    <CheckCircle2 size={13} />
                                    <span>Approve &amp; Close</span>
                                  </button>
                                </div>
                              ) : (
                                <button
                                  type="button"
                                  onClick={() => setSelectedLoanForRedemption(loan)}
                                  className="px-3 py-1.5 rounded-lg bg-indigo-50 text-indigo-800 border border-indigo-200 text-[11px] font-semibold flex items-center gap-1 ml-auto cursor-pointer"
                                >
                                  <Clock size={13} />
                                  <span>Awaiting Admin Approval</span>
                                </button>
                              )
                            ) : (
                              <button
                                type="button"
                                onClick={() => setSelectedLoanForRedemption(loan)}
                                className="px-3 py-1.5 rounded-lg bg-gradient-to-b from-[#E5C158] to-[#C9A227] hover:from-[#ECCB69] hover:to-[#D4AF37] text-[#0B1F3A] text-[11px] font-bold flex items-center gap-1 transition-all ml-auto cursor-pointer shadow-2xs"
                              >
                                <Award size={13} />
                                <span>{userRole === 'admin' ? 'Execute Release' : 'Request Close'}</span>
                              </button>
                            )}
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </div>

      {/* ── Modals Integration ── */}
      {/* 1. Daily Bullion Rate Modal */}
      <AdminGoldRateMasterModal
        isOpen={isRateModalOpen}
        onClose={() => setIsRateModalOpen(false)}
        onRateUpdated={handleRefresh}
      />

      {/* 2. Full Gold Appraisal & Vault Pledge Modal */}
      {isAllBranchSelectPromptOpen && (() => {
        const physicalBranches = getStoredBranches();
        const branchPrompt = (
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="select-appraisal-branch-title"
            onClick={() => setIsAllBranchSelectPromptOpen(false)}
            className="fixed inset-0 z-[9999] bg-slate-950/65 backdrop-blur-xs flex items-center justify-center p-4"
          >
            <div
              onClick={(e) => e.stopPropagation()}
              className="bg-white rounded-2xl w-full max-w-md shadow-[0_32px_80px_-16px_rgba(11,31,58,0.45)] border border-[#D4AF37]/40 overflow-hidden"
            >
              <div className="px-5 py-4 bg-gradient-to-r from-[#0B1F3A] via-[#132C52] to-[#1B3A6B] text-white flex items-center justify-between gap-3">
                <div>
                  <h3 id="select-appraisal-branch-title" className="text-sm font-extrabold tracking-tight">
                    Select Physical Operating Branch
                  </h3>
                  <p className="text-[11px] text-slate-300 mt-0.5">
                    All Branches is a consolidated view. Choose the branch vault storing pledged gold.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setIsAllBranchSelectPromptOpen(false)}
                  aria-label="Close branch selection dialog"
                  className="p-1.5 rounded-xl bg-white/10 hover:bg-white/20 text-slate-200 hover:text-white cursor-pointer"
                >
                  <X size={16} />
                </button>
              </div>
              <div className="p-5 space-y-4">
                <div>
                  <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-600 mb-1.5">
                    Operating Branch &amp; Vault Location *
                  </label>
                  <select
                    value={pendingAppraisalBranchId}
                    onChange={(e) => setPendingAppraisalBranchId(e.target.value)}
                    className="w-full h-10 px-3 rounded-xl border border-slate-300 text-xs font-bold text-[#0B1F3A] focus:border-[#0B1F3A] focus:outline-none"
                  >
                    <option value="">-- Choose Physical Branch --</option>
                    {physicalBranches.map((b) => (
                      <option key={b.id} value={b.id}>
                        {b.name} {b.code ? `(${b.code})` : ''}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-100">
                  <button
                    type="button"
                    onClick={() => setIsAllBranchSelectPromptOpen(false)}
                    className="px-4 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-bold cursor-pointer"
                  >
                    Cancel
                  </button>
                  <button
                    type="button"
                    disabled={!pendingAppraisalBranchId}
                    onClick={() => {
                      if (!pendingAppraisalBranchId) return;
                      setIsAllBranchSelectPromptOpen(false);
                      setSelectedReferralForAppraisal(pendingAppraisalReferral);
                      setAppraisalModalSessionKey((k) => k + 1);
                      setIsAppraisalModalOpen(true);
                    }}
                    className="px-4 py-2 rounded-xl bg-[#0B1F3A] hover:bg-[#163359] disabled:opacity-45 text-white text-xs font-extrabold cursor-pointer"
                  >
                    Continue to Appraisal
                  </button>
                </div>
              </div>
            </div>
          </div>
        );
        return typeof document !== 'undefined' ? createPortal(branchPrompt, document.body) : branchPrompt;
      })()}

      {isAppraisalModalOpen && (
        <GoldLoanAppraisalModal
          key={appraisalModalSessionKey}
          isOpen={isAppraisalModalOpen}
          onClose={() => {
            setIsAppraisalModalOpen(false);
            setSelectedReferralForAppraisal(null);
            setPendingAppraisalBranchId('');
          }}
          initialReferral={selectedReferralForAppraisal}
          initialBranchId={pendingAppraisalBranchId || undefined}
          onSuccess={() => {
            setIsAppraisalModalOpen(false);
            setSelectedReferralForAppraisal(null);
            setPendingAppraisalBranchId('');
            handleRefresh();
            setSubmissionSuccessOpen(true);
          }}
        />
      )}

      {/* 2.5 Application Submitted Success Popup */}
      {submissionSuccessOpen && (() => {
        const successPopup = (
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="gold-appraisal-submitted-title"
            onClick={() => setSubmissionSuccessOpen(false)}
            className="fixed inset-0 z-[9999] bg-slate-950/65 backdrop-blur-xs flex items-center justify-center p-4"
          >
            <div
              onClick={(e) => e.stopPropagation()}
              className="bg-white rounded-2xl w-full max-w-md shadow-[0_32px_80px_-16px_rgba(11,31,58,0.45)] border border-emerald-200 overflow-hidden animate-fade-in"
            >
              <div className="px-5 py-4 bg-gradient-to-r from-[#0B1F3A] via-[#132C52] to-[#1B3A6B] text-white flex items-center justify-between gap-3">
                <div className="flex items-center gap-2.5">
                  <CheckCircle2 size={20} className="text-emerald-400 shrink-0" />
                  <h3 id="gold-appraisal-submitted-title" className="text-sm font-extrabold tracking-tight">
                    Application Submitted
                  </h3>
                </div>
                <button
                  type="button"
                  onClick={() => setSubmissionSuccessOpen(false)}
                  aria-label="Close submission confirmation"
                  className="p-1.5 rounded-xl bg-white/10 hover:bg-white/20 text-slate-200 hover:text-white cursor-pointer transition-colors"
                >
                  <X size={16} />
                </button>
              </div>
              <div className="p-5 space-y-4">
                <p className="text-sm text-slate-700 font-medium leading-relaxed">
                  Appraisal successfully submitted for Branch Manager approval.
                </p>
                <div className="flex justify-end pt-2 border-t border-slate-100">
                  <button
                    type="button"
                    onClick={() => setSubmissionSuccessOpen(false)}
                    className="px-5 py-2 rounded-xl bg-[#0B1F3A] hover:bg-[#163359] text-white text-xs font-bold cursor-pointer transition-colors"
                  >
                    OK
                  </button>
                </div>
              </div>
            </div>
          </div>
        );
        return typeof document !== 'undefined' ? createPortal(successPopup, document.body) : successPopup;
      })()}

      {/* 3. Official Pawn Ticket & Pledge Receipt Modal (Sample 12 Part A) */}
      <GoldLoanPawnTicketModal
        isOpen={!!selectedLoanForPawnTicket}
        onClose={() => setSelectedLoanForPawnTicket(null)}
        loan={
          selectedLoanForPawnTicket
            ? goldLoanService.getLoanById(selectedLoanForPawnTicket.id) || selectedLoanForPawnTicket
            : null
        }
        onProceedToDisburse={
          userRole === 'branch_manager'
            ? (l) => {
                setUtrModalLoan(l);
                setUtrNumber(`UTR${Date.now().toString().slice(-8)}`);
              }
            : undefined
        }
      />

      {/* 4. Gold Redemption & Release Acknowledgment Modal (Sample 12 Part B) */}
      <GoldLoanRedemptionModal
        isOpen={!!selectedLoanForRedemption}
        onClose={() => setSelectedLoanForRedemption(null)}
        loan={
          selectedLoanForRedemption
            ? goldLoanService.getLoanById(selectedLoanForRedemption.id) || selectedLoanForRedemption
            : null
        }
        onRedemptionSuccess={(updated) => {
          setSelectedLoanForRedemption(updated);
          handleRefresh();
        }}
      />

      {/* 4.5 Gold Loan Customer & Vault Dossier Modal */}
      <GoldLoanCustomerDetailsModal
        isOpen={!!selectedLoanForCustomerDetails}
        onClose={() => setSelectedLoanForCustomerDetails(null)}
        loan={selectedLoanForCustomerDetails ? goldLoanService.getLoanById(selectedLoanForCustomerDetails.id) || selectedLoanForCustomerDetails : null}
        onOpenPawnTicket={(l) => setSelectedLoanForPawnTicket(l)}
        onOpenRedemption={(l) => setSelectedLoanForRedemption(l)}
        onLoanUpdated={() => handleRefresh()}
      />

      {/* 5. Admin UTR Disbursement Modal */}
      {utrModalLoan && (() => {
        const utrModal = (
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="utr-modal-title"
            onClick={() => setUtrModalLoan(null)}
            className="fixed inset-0 z-[9999] bg-slate-950/65 backdrop-blur-xs flex items-center justify-center p-4"
          >
            <div
              onClick={(e) => e.stopPropagation()}
              className="bg-white rounded-2xl w-full max-w-md shadow-[0_32px_80px_-16px_rgba(11,31,58,0.45)] border border-[#D4AF37]/30 overflow-hidden"
            >
              <div className="px-5 py-4 bg-gradient-to-r from-[#0B1F3A] via-[#132C52] to-[#1B3A6B] text-white flex items-center justify-between gap-3">
                <div>
                  <h3 id="utr-modal-title" className="text-sm font-extrabold tracking-tight">
                    Confirm Gold Loan Disposal
                  </h3>
                  <p className="text-[11px] text-slate-300 font-mono mt-0.5">
                    {utrModalLoan.id} • {utrModalLoan.customerName}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setUtrModalLoan(null)}
                  aria-label="Close disbursement modal"
                  className="p-1.5 rounded-xl bg-white/10 hover:bg-white/20 text-slate-200 hover:text-white cursor-pointer transition-colors"
                >
                  <X size={16} />
                </button>
              </div>

              <div className="p-5">
                <p className="text-xs text-slate-600 mb-4">
                  Enter Bank Realization UTR / NEFT / IMPS reference to release{' '}
                  <strong className="text-[#0B1F3A] font-mono">
                    ₹{Number(utrModalLoan.sanctionedLoanAmount || 0).toLocaleString('en-IN')}
                  </strong>{' '}
                  to <strong className="text-[#0B1F3A]">{utrModalLoan.customerName}</strong>.
                </p>

                <form onSubmit={handleDisburseSubmit} className="space-y-4">
                  <div>
                    <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-600 mb-1.5">
                      Bank Realization UTR / Reference No. <span className="text-red-500">*</span>
                    </label>
                    <input
                      type="text"
                      required
                      value={utrNumber}
                      onChange={(e) => setUtrNumber(e.target.value)}
                      placeholder="e.g. UTR8829103984"
                      className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-xs font-mono text-[#0B1F3A] focus:border-[#0B1F3A] focus:ring-2 focus:ring-[#D4AF37]/25 focus:outline-none"
                    />
                  </div>

                  <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-100">
                    <button
                      type="button"
                      onClick={() => setUtrModalLoan(null)}
                      className="px-4 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-bold cursor-pointer transition-colors"
                    >
                      Cancel
                    </button>
                    <button
                      type="submit"
                      className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-extrabold cursor-pointer transition-colors shadow-xs"
                    >
                      Confirm Disposal
                    </button>
                  </div>
                </form>
              </div>
            </div>
          </div>
        );
        return typeof document !== 'undefined' ? createPortal(utrModal, document.body) : utrModal;
      })()}
    </div>
  );
};

export default GoldLoanPage;
