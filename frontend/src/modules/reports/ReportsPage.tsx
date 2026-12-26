import React, { useState, useEffect, useMemo, useRef } from 'react';
import { createPortal } from 'react-dom';
import { Link, useNavigate } from 'react-router-dom';
import { motion, AnimatePresence } from 'framer-motion';
import {
  Home, ChevronRight,
  Users, Wallet, Calendar, AlertTriangle, CreditCard,
  FileText, UserCheck, Clock, Building2, ArrowRight,
  Filter, ChevronDown, X, Download, Eye, Search, ShieldCheck, CheckCircle2, RotateCcw, RefreshCw, TrendingUp
} from 'lucide-react';
import { useUIStore, useAuthStore } from '../../store';
import { canSwitchAllBranches } from '../../types';
import { getStoredBranches, type DetailedBranch } from '../../services/branchService';
import {
  fetchGPSAttendanceFromSupabase,
  getTodayStr,
  subscribeToLiveAttendanceUpdates,
} from '../../services/gpsAttendanceService';
import { fetchAttendanceCheckInsFromSupabase } from '../../services/attendanceGateService';
import { fetchStaffUsersFromSupabase } from '../../services/staffService';
import {
  fetchMonitoredCollectionsFromSupabase,
  fetchMonitoredLoansFromSupabase,
  fetchMonitoredCustomersFromSupabase,
  subscribeToLiveCollectionUpdates,
} from '../../services/monitoringDataService';
import { getFixedDeposits } from '../../services/fdService';
import { fetchDailyBranchEODSnapshotsFromSupabase, getDailyBranchEODReport, getMonthlyBranchEODCalendar } from '../../services/dailyBranchEodService';
import { businessLoanService } from '../../services/businessLoanService';
import { goldLoanService } from '../../services/goldLoanService';
import {
  generateReportPDF,
  generateReportPDFBlobUrl,
  type PDFReportOptions,
} from '../../utils/pdfLazy';
import { buildCollectionReportPDFOptions } from '../../utils/collectionReportPdf';
import { buildAdvanceReportPDFOptions } from '../../utils/advanceReportPdf';
import { buildBranchReportPDFOptions } from '../../utils/branchReportPdf';
import { matchBranchId } from '../../services/creditManagerService';
import {
  getCustomerReport,
  getCollectionReport,
  getDailyCollectionReport,
  getAdvanceCollectionReport,
  getDailyOverallReport,
  getTodayLivePulse,
  formatAttendanceDateDisplay,
  getDailyAttendanceReport,
  getMonthlyReport,
  getPendingReport,
  getOutstandingReport,
  getLoanReport,
  getEmployeeReport,
  getBranchReport,
  getBranchLoanPortfolioSummary,
} from '../../services/reportsDataService';

interface ReportCardItem {
  id: string;
  name: string;
  description: string;
  icon: React.ElementType;
  path: string;
}

const PDF_REPORT_CARDS: ReportCardItem[] = [
  {
    id: 'customer',
    name: 'Customer Report',
    description: 'Customer records and profile information.',
    icon: Users,
    path: '/reports/customer',
  },
  {
    id: 'collection',
    name: 'Collection Report',
    description: 'Date-wise daily collection totals, group breakdown, amounts and collector history.',
    icon: Wallet,
    path: '/reports/collection',
  },
  {
    id: 'advance',
    name: 'Advance Collection Report',
    description: 'Member advance payments with collector attribution, exact date, time and amount.',
    icon: TrendingUp,
    path: '/reports/advance',
  },
  {
    id: 'daily',
    name: 'Daily Overall Report',
    description: 'All-branch combined & branch-wise daily collections, pending, new vs renewal, business & gold loans.',
    icon: Calendar,
    path: '/reports/daily',
  },
  {
    id: 'monthly',
    name: 'Monthly Report',
    description: 'Monthly operational records.',
    icon: FileText,
    path: '/reports/monthly',
  },
  {
    id: 'pending',
    name: 'Pending Report',
    description: 'Pending collection records.',
    icon: AlertTriangle,
    path: '/reports/pending',
  },
  {
    id: 'outstanding',
    name: 'Outstanding Report',
    description: 'Outstanding loan amounts.',
    icon: CreditCard,
    path: '/reports/outstanding',
  },
  {
    id: 'loan',
    name: 'Loan Report',
    description: 'Loan records and loan status.',
    icon: FileText,
    path: '/reports/loan',
  },
  {
    id: 'employee',
    name: 'Employee Report',
    description: 'Employee records, roles and branch assignments.',
    icon: UserCheck,
    path: '/reports/employee',
  },
  {
    id: 'attendance',
    name: 'Attendance Report',
    description: 'Date-wise chronological staff attendance register from month start to month end.',
    icon: Clock,
    path: '/reports/attendance',
  },
  {
    id: 'branch',
    name: 'Branch Report',
    description: 'Branch overview, daily EOD calendar, collections, pending and multi-vertical loans.',
    icon: Building2,
    path: '/reports/branch',
  },
];

export const ReportsPage: React.FC = () => {
  const navigate = useNavigate();
  const currentUser = useAuthStore((s) => s.user);
  const rawRole = (currentUser?.customClaims?.role || (currentUser as any)?.role || '').toString().toLowerCase();
  const isCreditManager = rawRole === 'credit_manager';
  const isBranchManagerRole = rawRole === 'branch_manager';
  const isBranchScopedUser = !canSwitchAllBranches(rawRole);
  const userBranchId = currentUser?.customClaims?.branchId || (currentUser as any)?.branchId;

  const visibleReportCards = React.useMemo(
    () => (isCreditManager ? PDF_REPORT_CARDS.filter((c) => c.id !== 'employee') : PDF_REPORT_CARDS),
    [isCreditManager]
  );

  const selectedBranchId = useUIStore((s) => s.selectedBranchId);
  const setSelectedBranchId = useUIStore((s) => s.setSelectedBranchId);

  const effectiveBranchId = isBranchScopedUser
    ? userBranchId || selectedBranchId || 'BR-01'
    : selectedBranchId ?? userBranchId ?? null;

  const [branches, setBranches] = useState<DetailedBranch[]>([]);
  const [refreshTick, setRefreshTick] = useState(0);
  const [isRefreshingLive, setIsRefreshingLive] = useState(false);
  const [isPreviewOpen, setIsPreviewOpen] = useState(false);
  const [previewBlobUrl, setPreviewBlobUrl] = useState<string | null>(null);
  const [previewTitle, setPreviewTitle] = useState('');
  const [previewFileName, setPreviewFileName] = useState('');
  const [searchQuery, setSearchQuery] = useState('');
  const previewUrlRef = useRef<string | null>(null);

  useEffect(() => {
    previewUrlRef.current = previewBlobUrl;
  }, [previewBlobUrl]);

  useEffect(() => {
    return () => {
      if (previewUrlRef.current) {
        URL.revokeObjectURL(previewUrlRef.current);
      }
    };
  }, []);

  useEffect(() => {
    let cancelled = false;
    setBranches(getStoredBranches());

    const triggerBump = () => {
      if (!cancelled) setRefreshTick((t) => t + 1);
    };

    void Promise.all([
      fetchGPSAttendanceFromSupabase(false),
      fetchAttendanceCheckInsFromSupabase(false),
      fetchStaffUsersFromSupabase(),
      fetchMonitoredCollectionsFromSupabase(false),
      fetchMonitoredLoansFromSupabase(false),
      fetchMonitoredCustomersFromSupabase(false),
      businessLoanService.syncFromSupabase(),
      goldLoanService.syncFromSupabase(),
      getFixedDeposits(),
      fetchDailyBranchEODSnapshotsFromSupabase(false),
    ])
      .then(() => triggerBump())
      .catch(() => {});

    const unsubCol = subscribeToLiveCollectionUpdates(triggerBump);
    const unsubAtt = subscribeToLiveAttendanceUpdates(triggerBump);
    window.addEventListener('glf-attendance-updated', triggerBump);
    window.addEventListener('glf-attendance-synced', triggerBump);
    window.addEventListener('glf-staff-updated', triggerBump);
    window.addEventListener('glf-collections-updated', triggerBump);
    window.addEventListener('glf-loans-updated', triggerBump);
    window.addEventListener('glf-customers-updated', triggerBump);
    window.addEventListener('glf_fd_updated', triggerBump);
    window.addEventListener('glf_eod_updated', triggerBump);
    window.addEventListener('glf-daily-closing-synced', triggerBump);
    window.addEventListener('glf-branch-eod-updated', triggerBump);

    return () => {
      cancelled = true;
      unsubCol();
      unsubAtt();
      window.removeEventListener('glf-attendance-updated', triggerBump);
      window.removeEventListener('glf-attendance-synced', triggerBump);
      window.removeEventListener('glf-staff-updated', triggerBump);
      window.removeEventListener('glf-collections-updated', triggerBump);
      window.removeEventListener('glf-loans-updated', triggerBump);
      window.removeEventListener('glf-customers-updated', triggerBump);
      window.removeEventListener('glf_fd_updated', triggerBump);
      window.removeEventListener('glf_eod_updated', triggerBump);
      window.removeEventListener('glf-daily-closing-synced', triggerBump);
      window.removeEventListener('glf-branch-eod-updated', triggerBump);
    };
  }, []);

  const handleRefreshToday = async () => {
    setIsRefreshingLive(true);
    try {
      await Promise.all([
        fetchGPSAttendanceFromSupabase(true),
        fetchAttendanceCheckInsFromSupabase(true),
        fetchStaffUsersFromSupabase(),
        fetchMonitoredCollectionsFromSupabase(true),
        fetchMonitoredLoansFromSupabase(true),
        fetchMonitoredCustomersFromSupabase(true),
        businessLoanService.syncFromSupabase(),
        goldLoanService.syncFromSupabase(),
        getFixedDeposits(),
        fetchDailyBranchEODSnapshotsFromSupabase(true),
      ]);
      setBranches(getStoredBranches());
      setRefreshTick((t) => t + 1);
    } finally {
      setIsRefreshingLive(false);
    }
  };

  const activeBranch =
    (effectiveBranchId && effectiveBranchId !== 'all'
      ? branches.find(
          (b) =>
            b.id === effectiveBranchId ||
            matchBranchId(effectiveBranchId, b.id) ||
            matchBranchId(effectiveBranchId, b.code) ||
            matchBranchId(effectiveBranchId, b.name)
        )
      : undefined) || (isBranchScopedUser ? branches[0] : undefined);
  const isBranchFiltered = Boolean(effectiveBranchId && activeBranch);
  const fmt = (num: number) => `₹${num.toLocaleString('en-IN')}`;

  const todayPulse = React.useMemo(
    () => getTodayLivePulse(effectiveBranchId),
    [effectiveBranchId, refreshTick]
  );

  // Dynamic record counts per report category for effectiveBranchId scope
  const reportCounts = React.useMemo(() => {
    const custCount = getCustomerReport(effectiveBranchId).length;
    const colCount = getCollectionReport(effectiveBranchId).length;
    const advCount = getAdvanceCollectionReport({
      mode: 'all',
      branchId: effectiveBranchId,
    }).rows.length;
    const dailyOverall = getDailyOverallReport({
      mode: 'today',
      branchId: effectiveBranchId,
    });
    const dailyCount = Math.max(
      dailyOverall.operationalReport.rows.length,
      dailyOverall.branchRows.length
    );
    const monthlyCount = getMonthlyReport(effectiveBranchId).length;
    const pendingCount = getPendingReport(effectiveBranchId).length;
    const outCount = getOutstandingReport(effectiveBranchId).length;
    const loanCount = getLoanReport(effectiveBranchId).length;
    const empCount = isCreditManager ? 0 : getEmployeeReport(effectiveBranchId).length;
    const attCount = getDailyAttendanceReport({
      mode: 'month',
      branchId: effectiveBranchId,
    }).rows.length;
    const branchCount = getBranchReport(effectiveBranchId).length;

    const totalRecords =
      custCount + colCount + advCount + dailyCount + pendingCount + outCount + loanCount + empCount + attCount;

    return {
      customer: custCount,
      collection: colCount,
      advance: advCount,
      daily: dailyCount,
      monthly: monthlyCount,
      pending: pendingCount,
      outstanding: outCount,
      loan: loanCount,
      employee: empCount,
      attendance: attCount,
      branch: branchCount,
      totalRecords,
      activeModulesCount: [
        custCount,
        colCount,
        advCount,
        dailyCount,
        monthlyCount,
        pendingCount,
        outCount,
        loanCount,
        ...(isCreditManager ? [] : [empCount]),
        attCount,
        branchCount,
      ].filter((c) => c > 0).length,
    };
  }, [effectiveBranchId, refreshTick, isCreditManager]);

  const buildPDFOptionsForReport = (reportId: string, reportName: string, description: string): PDFReportOptions => {
    const branchText = activeBranch ? activeBranch.name : 'All Branches';
    let headers: string[] = [];
    let rows: (string | number)[][] = [];
    let summaryItems: { label: string; value: string }[] = [];

    switch (reportId) {
      case 'customer': {
        const list = getCustomerReport(effectiveBranchId);
        headers = ['Customer Name', 'Customer ID', 'Group Name', 'Phone', 'Branch', 'Status'];
        rows = list.map((c) => [c.name, c.id, c.groupName, c.phone, c.branchName, c.status]);
        summaryItems = [{ label: 'Total Customers', value: list.length.toString() }];
        break;
      }
      case 'collection': {
        let report = getDailyCollectionReport({
          mode: 'month',
          branchId: effectiveBranchId,
          sortOrder: 'asc',
        });
        if (report.rows.length === 0) {
          const allReport = getDailyCollectionReport({
            mode: 'all',
            branchId: effectiveBranchId,
            sortOrder: 'asc',
          });
          if (allReport.rows.length > 0) report = allReport;
        }
        return buildCollectionReportPDFOptions({
          title: reportName,
          branchText,
          periodTag: getTodayStr().slice(0, 7),
          viewMode: 'ledger',
          todayPulse,
          report,
        });
      }
      case 'advance': {
        const report = getAdvanceCollectionReport({
          mode: 'all',
          branchId: effectiveBranchId,
          sortOrder: 'desc',
        });
        return buildAdvanceReportPDFOptions({
          title: reportName,
          branchText,
          periodTag: getTodayStr().slice(0, 7),
          viewMode: 'ledger',
          todayPulse,
          report,
        });
      }
      case 'daily': {
        const overall = getDailyOverallReport({
          mode: 'today',
          branchId: effectiveBranchId,
          sortOrder: 'asc',
        });
        const gt = overall.grandTotal;
        headers = [
          'Branch Code',
          'Branch Name',
          'Overall Collection',
          'Pending Collection',
          'New Loans (New Cust)',
          'Renewal Loans (Old Cust)',
          'Group Loans',
          'Business Loans',
          'Gold Loans',
          'Total Disbursed',
        ];
        rows = [
          ...overall.branchRows.map((b) => [
            b.branchCode,
            `${b.branchName} (${b.manager})`,
            `${fmt(b.totalCollectionAmount)} (${b.totalCollectionCount})`,
            `${fmt(b.pendingCollectionAmount)} (${b.pendingCollectionCount})`,
            `${b.newCustomerLoansCount} (${fmt(b.newCustomerLoansAmount)})`,
            `${b.renewalLoansCount} (${fmt(b.renewalLoansAmount)})`,
            `${b.groupLoansCount} (${fmt(b.groupLoansAmount)})`,
            `${b.businessLoansCount} (${fmt(b.businessLoansAmount)})`,
            `${b.goldLoansCount} (${fmt(b.goldLoansAmount)})`,
            `${b.totalDisbursedCount} (${fmt(b.totalDisbursedAmount)})`,
          ]),
          [
            'ALL BRANCHES COMBINED',
            `${gt.branchCount} Branches (${gt.activeBranchesCount} Active)`,
            `${fmt(gt.totalCollectionAmount)} (${gt.totalCollectionCount})`,
            `${fmt(gt.pendingCollectionAmount)} (${gt.pendingCollectionCount})`,
            `${gt.newCustomerLoansCount} (${fmt(gt.newCustomerLoansAmount)})`,
            `${gt.renewalLoansCount} (${fmt(gt.renewalLoansAmount)})`,
            `${gt.groupLoansCount} (${fmt(gt.groupLoansAmount)})`,
            `${gt.businessLoansCount} (${fmt(gt.businessLoansAmount)})`,
            `${gt.goldLoansCount} (${fmt(gt.goldLoansAmount)})`,
            `${gt.totalDisbursedCount} (${fmt(gt.totalDisbursedAmount)})`,
          ],
        ];
        summaryItems = [
          { label: 'Overall Collection', value: fmt(gt.totalCollectionAmount) },
          { label: 'Pending Collection', value: fmt(gt.pendingCollectionAmount) },
          {
            label: 'New vs Renewal Loans',
            value: `New ${gt.newCustomerLoansCount} • Renewal ${gt.renewalLoansCount}`,
          },
          {
            label: 'Total Disbursed',
            value: `${gt.totalDisbursedCount} (${fmt(gt.totalDisbursedAmount)})`,
          },
        ];
        return {
          title: 'DAILY OVERALL REPORT',
          subtitle: `All-Branch Combined & Branch-Wise Operational Statement (${overall.periodLabel}) — Collections, Pending, New vs Renewal, Business & Gold Loans`,
          startDate: overall.asOfDateDisplay,
          endDate: overall.asOfDateDisplay,
          branch: branchText,
          headers,
          rows,
          summaryItems,
          orientation: 'landscape',
          columnStyles: {
            0: { cellWidth: 18 },
            1: { cellWidth: 32 },
            2: { cellWidth: 28 },
            3: { cellWidth: 26 },
            4: { cellWidth: 28 },
            5: { cellWidth: 28 },
            6: { cellWidth: 26 },
            7: { cellWidth: 26 },
            8: { cellWidth: 26 },
            9: { cellWidth: 30 },
          },
          fileName: `GLF_Daily_Overall_Report_${getTodayStr()}.pdf`,
        };
      }
      case 'monthly': {
        const list = getMonthlyReport(effectiveBranchId);
        headers = ['Branch Name', 'Active Borrowers', 'Loans Disbursed', 'Disbursed Amount', 'Collected Amount', 'Outstanding Balance'];
        rows = list.map((m) => [m.branchName, m.activeBorrowers.toString(), m.loansDisbursedCount.toString(), fmt(m.totalDisbursedAmount), fmt(m.totalCollectedAmount), fmt(m.outstandingBalance)]);
        const colTotal = list.reduce((a, b) => a + b.totalCollectedAmount, 0);
        const disbTotal = list.reduce((a, b) => a + b.totalDisbursedAmount, 0);
        const outTotal = list.reduce((a, b) => a + b.outstandingBalance, 0);
        summaryItems = [
          { label: 'Total Disbursed', value: fmt(disbTotal) },
          { label: 'Total Collected', value: fmt(colTotal) },
          { label: 'Total Outstanding', value: fmt(outTotal) }
        ];
        break;
      }
      case 'pending': {
        const list = getPendingReport(effectiveBranchId);
        headers = ['Collection ID', 'Customer Name', 'Loan ID', 'Due Amount', 'Pending Amount', 'NC Code / Reason', 'Agent', 'Branch'];
        rows = list.map((p) => [p.id, p.customerName, p.loanId, fmt(p.dueAmount), fmt(p.pendingAmount), p.ncReasonCode, p.agentName, p.branchName]);
        const totalPending = list.reduce((a, b) => a + b.pendingAmount, 0);
        summaryItems = [
          { label: 'Pending Accounts', value: list.length.toString() },
          { label: 'Total Overdue Amount', value: fmt(totalPending) }
        ];
        break;
      }
      case 'outstanding': {
        const list = getOutstandingReport(effectiveBranchId);
        headers = ['Loan ID', 'Customer Name', 'Plan Name', 'Sanctioned Amount', 'Repaid Amount', 'Outstanding Balance', 'Status', 'Branch'];
        rows = list.map((o) => [o.loanId, o.customerName, o.planName, fmt(o.sanctionedAmount), fmt(o.repaidAmount), fmt(o.outstandingAmount), o.status, o.branchName]);
        const totalBal = list.reduce((a, b) => a + b.outstandingAmount, 0);
        summaryItems = [
          { label: 'Loans with Balance', value: list.length.toString() },
          { label: 'Total Outstanding Balance', value: fmt(totalBal) }
        ];
        break;
      }
      case 'loan': {
        const list = getLoanReport(effectiveBranchId);
        headers = ['Loan ID', 'Customer Name', 'Plan Name', 'Principal Amount', 'Outstanding Amount', 'Status', 'Branch'];
        rows = list.map((l) => [l.id, l.customerName, l.planName, fmt(l.principalAmount), fmt(l.outstandingAmount), l.status, l.branchName]);
        const totalPort = list.reduce((a, b) => a + b.principalAmount, 0);
        summaryItems = [
          { label: 'Total Loans', value: list.length.toString() },
          { label: 'Total Portfolio Principal', value: fmt(totalPort) }
        ];
        break;
      }
      case 'employee': {
        const list = getEmployeeReport(effectiveBranchId);
        headers = ['Employee ID', 'Employee Name', 'Role', 'Branch Assignment', 'Status'];
        rows = list.map((e) => [e.id, e.name, e.role, e.branchName, e.status]);
        summaryItems = [{ label: 'Total Employees', value: list.length.toString() }];
        break;
      }
      case 'attendance': {
        const report = getDailyAttendanceReport({
          mode: 'month',
          branchId: effectiveBranchId,
          sortOrder: 'asc',
        });
        headers = ['Date', 'Employee ID', 'Employee Name', 'Role', 'Branch', 'Punch In', 'Punch Out', 'Status'];
        rows = report.rows.map((d) => [
          `${d.dateDisplay} (${d.dayOfWeek})`,
          d.employeeId,
          d.employeeName,
          d.role,
          d.branchName,
          d.loginTime,
          d.logoutTime,
          d.status,
        ]);
        summaryItems = [
          { label: 'Recorded Days', value: report.totals.recordedDays.toString() },
          { label: 'Present (On Time)', value: report.totals.presentCount.toString() },
          { label: 'Late Punch (Absent)', value: report.totals.lateAbsentCount.toString() },
          { label: 'Total Absent', value: report.totals.totalAbsentCount.toString() },
        ];
        return {
          title: reportName,
          subtitle: `Date-wise chronological staff attendance register (${report.periodLabel})`,
          startDate: report.startDateLabel,
          endDate: report.endDateLabel,
          branch: branchText,
          headers,
          rows,
          summaryItems,
          orientation: 'landscape',
          columnStyles: {
            0: { cellWidth: 34 },
            1: { cellWidth: 34 },
            2: { cellWidth: 34 },
            3: { cellWidth: 32 },
            4: { cellWidth: 40 },
            5: { cellWidth: 24 },
            6: { cellWidth: 24 },
            7: { cellWidth: 38 },
          },
          fileName: `GLF_Attendance_Report_${getTodayStr().slice(0, 7)}.pdf`,
        };
      }
      case 'branch': {
        const todayStr = getTodayStr();
        const monthStr = todayStr.slice(0, 7);
        const list = getBranchReport(effectiveBranchId);
        const portfolio = getBranchLoanPortfolioSummary(effectiveBranchId);
        const calendar = getMonthlyBranchEODCalendar(monthStr, effectiveBranchId);
        const dayReport = getDailyBranchEODReport(todayStr, effectiveBranchId);
        const branchCollections = getCollectionReport(effectiveBranchId);
        const branchArrears = getPendingReport(effectiveBranchId);
        return buildBranchReportPDFOptions({
          title: reportName,
          subtitle: isBranchManagerRole
            ? `${branchText} • Collection Amount & Arrear Amount Statement`
            : description,
          branchText,
          viewMode: 'overview',
          selectedDate: todayStr,
          branchRows: list,
          loanPortfolio: isBranchManagerRole ? null : portfolio,
          calendar,
          dayReport,
          branchCollections,
          branchArrears,
          excludeBranchPortfolio: isBranchManagerRole,
          fileName: `GLF_Branch_Report_${todayStr}.pdf`,
        });
      }
    }

    const todayDisplay = formatAttendanceDateDisplay(getTodayStr()).dateDisplay;
    return {
      title: reportName,
      subtitle: description,
      startDate: `As of Today (${todayDisplay})`,
      endDate: `As of Today (${todayDisplay})`,
      branch: branchText,
      headers,
      rows,
      summaryItems,
      fileName: `GLF_${reportName.replace(/\s+/g, '_')}_${getTodayStr()}.pdf`,
    };
  };

  const handleDownloadCardPDF = async (e: React.MouseEvent, card: ReportCardItem) => {
    e.stopPropagation();
    const opts = buildPDFOptionsForReport(card.id, card.name, card.description);
    await generateReportPDF(opts);
  };

  const handlePreviewCardPDF = async (e: React.MouseEvent, card: ReportCardItem) => {
    e.stopPropagation();
    const opts = buildPDFOptionsForReport(card.id, card.name, card.description);
    const url = await generateReportPDFBlobUrl(opts);
    if (previewBlobUrl) {
      URL.revokeObjectURL(previewBlobUrl);
    }
    setPreviewBlobUrl(url);
    setPreviewTitle(card.name);
    setPreviewFileName(opts.fileName || `GLF_${card.name.replace(/\s+/g, '_')}.pdf`);
    setIsPreviewOpen(true);
  };

  const handleClosePreview = () => {
    setIsPreviewOpen(false);
    if (previewBlobUrl) {
      URL.revokeObjectURL(previewBlobUrl);
      setPreviewBlobUrl(null);
    }
    setPreviewFileName('');
  };

  const filteredCards = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return visibleReportCards;
    return visibleReportCards.filter(
      (c) =>
        c.name.toLowerCase().includes(q) ||
        c.description.toLowerCase().includes(q)
    );
  }, [searchQuery, visibleReportCards]);

  // Close modal on Escape
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && isPreviewOpen) {
        handleClosePreview();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isPreviewOpen, previewBlobUrl]);

  return (
    <motion.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      className="space-y-6 pb-16 font-body max-w-full text-[#0B1F3A]"
    >
      {/* ── Breadcrumb & Open-Canvas Executive Header ── */}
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
          <Link to="/dashboard" className="hover:text-[#0B1F3A] transition-colors">
            Admin
          </Link>
          <ChevronRight size={12} className="text-slate-400" />
          <span>Reports</span>
          <ChevronRight size={12} className="text-slate-400" />
          <span className="font-semibold text-[#0B1F3A]">All Reports</span>
        </nav>

        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="flex items-start gap-3.5 min-w-0">
            <div className="w-11 h-11 rounded-2xl bg-[#0B1F3A] border border-[#D4AF37]/40 flex items-center justify-center text-[#D4AF37] shrink-0 shadow-xs mt-0.5">
              <FileText size={20} />
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-2.5 flex-wrap">
                <h1 className="font-display font-bold text-xl sm:text-2xl text-[#0B1F3A] tracking-tight leading-tight">
                  All Reports
                </h1>
                <span className="inline-flex items-center px-2.5 py-0.5 rounded-full bg-[#FAF8F3] border border-[#E6D5A7] text-[#7A5A0B] text-[10.5px] font-semibold whitespace-nowrap">
                  {visibleReportCards.length} Statements • PDF Ready
                </span>
              </div>
              <p className="text-slate-500 text-xs sm:text-[13px] mt-0.5 leading-relaxed">
                View, preview, and download official system reports in PDF format.
              </p>
            </div>
          </div>
        </div>
      </div>

      {/* ── 1. EXECUTIVE KPI SUMMARY CARDS ── */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        {/* Card 1: System Statements */}
        <div className="bg-white rounded-2xl border border-slate-200/90 hover:border-slate-300 shadow-[0_1px_4px_rgba(11,31,58,0.04)] px-5 py-4 flex flex-col justify-between gap-3 transition-colors">
          <div className="h-8 flex items-center justify-between gap-2">
            <span className="text-[10.5px] font-bold text-slate-500 uppercase tracking-[0.07em] truncate">
              System Statements
            </span>
            <div className="w-9 h-9 rounded-xl bg-slate-100 text-[#0B1F3A] flex items-center justify-center shrink-0 border border-slate-200">
              <FileText size={16} />
            </div>
          </div>
          <div className="min-h-[30px] flex items-baseline justify-between gap-2">
            <span className="text-[26px] leading-none font-extrabold text-[#0B1F3A] font-manrope tracking-tight tabular-nums">
              {visibleReportCards.length}
              <span className="text-xs font-sans font-semibold text-slate-500 ml-1.5">Reports</span>
            </span>
            <span className="text-[10.5px] font-semibold text-slate-600 bg-slate-100 border border-slate-200/80 px-2 py-0.5 rounded-full whitespace-nowrap">
              PDF Suite
            </span>
          </div>
          <div className="pt-2.5 border-t border-slate-100 flex items-center gap-1.5 text-[11px] text-slate-500 font-medium">
            <span className="w-1.5 h-1.5 rounded-full bg-[#0B1F3A] shrink-0" />
            <span className="truncate">Official PDF &amp; ledger statements</span>
          </div>
        </div>

        {/* Card 2: Active Scope */}
        <div className="bg-white rounded-2xl border border-slate-200/90 hover:border-slate-300 shadow-[0_1px_4px_rgba(11,31,58,0.04)] px-5 py-4 flex flex-col justify-between gap-3 transition-colors">
          <div className="h-8 flex items-center justify-between gap-2">
            <span className="text-[10.5px] font-bold text-slate-500 uppercase tracking-[0.07em] truncate">
              Active Scope
            </span>
            <div className="w-9 h-9 rounded-xl bg-[#FAF8F3] text-[#8A6A16] flex items-center justify-center shrink-0 border border-[#E6D5A7]">
              <Building2 size={16} />
            </div>
          </div>
          <div className="min-h-[30px] flex items-baseline justify-between gap-2 min-w-0">
            <span
              className="text-[17px] leading-tight font-extrabold text-[#0B1F3A] font-jakarta tracking-tight truncate"
              title={activeBranch ? activeBranch.name : 'All Branches'}
            >
              {activeBranch ? activeBranch.name : 'All Branches'}
            </span>
            <span className="text-[10.5px] font-semibold text-[#7A5A0B] bg-[#FAF8F3] border border-[#E6D5A7] px-2 py-0.5 rounded-full whitespace-nowrap shrink-0">
              {isBranchFiltered ? 'Scoped' : 'Org-Wide'}
            </span>
          </div>
          <div className="pt-2.5 border-t border-slate-100 flex items-center gap-1.5 text-[11px] text-slate-500 font-medium">
            <span className="w-1.5 h-1.5 rounded-full bg-[#D4AF37] shrink-0" />
            <span className="truncate font-manrope tabular-nums">
              {isBranchFiltered ? `Branch Code: ${activeBranch?.code}` : 'Consolidated multi-branch view'}
            </span>
          </div>
        </div>

        {/* Card 3: Audit Records */}
        <div className="bg-white rounded-2xl border border-slate-200/90 hover:border-slate-300 shadow-[0_1px_4px_rgba(11,31,58,0.04)] px-5 py-4 flex flex-col justify-between gap-3 transition-colors">
          <div className="h-8 flex items-center justify-between gap-2">
            <span className="text-[10.5px] font-bold text-slate-500 uppercase tracking-[0.07em] truncate">
              Audit Records
            </span>
            <div className="w-9 h-9 rounded-xl bg-emerald-50 text-emerald-700 flex items-center justify-center shrink-0 border border-emerald-200/80">
              <ShieldCheck size={16} />
            </div>
          </div>
          <div className="min-h-[30px] flex items-baseline justify-between gap-2">
            <span className="text-[26px] leading-none font-extrabold text-[#0B1F3A] font-manrope tracking-tight tabular-nums">
              {reportCounts.totalRecords.toLocaleString('en-IN')}
              <span className="text-xs font-sans font-semibold text-slate-500 ml-1.5">Records</span>
            </span>
            <span className="text-[10.5px] font-semibold text-emerald-700 bg-emerald-50 border border-emerald-200/80 px-2 py-0.5 rounded-full whitespace-nowrap">
              Synced
            </span>
          </div>
          <div className="pt-2.5 border-t border-slate-100 flex items-center gap-1.5 text-[11px] text-slate-500 font-medium">
            <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 shrink-0" />
            <span className="truncate font-manrope tabular-nums">
              {reportCounts.totalRecords > 0
                ? `${reportCounts.activeModulesCount} active reporting modules`
                : 'No ledger transactions recorded yet'}
            </span>
          </div>
        </div>

        {/* Card 4: Ledger Engine */}
        <div className="bg-white rounded-2xl border border-slate-200/90 hover:border-slate-300 shadow-[0_1px_4px_rgba(11,31,58,0.04)] px-5 py-4 flex flex-col justify-between gap-3 transition-colors">
          <div className="h-8 flex items-center justify-between gap-2">
            <span className="text-[10.5px] font-bold text-slate-500 uppercase tracking-[0.07em] truncate">
              Ledger Engine
            </span>
            <div className="w-9 h-9 rounded-xl bg-amber-50 text-amber-700 flex items-center justify-center shrink-0 border border-amber-200/80">
              <CheckCircle2 size={16} />
            </div>
          </div>
          <div className="min-h-[30px] flex items-baseline justify-between gap-2 min-w-0">
            <span className="text-[20px] leading-none font-extrabold text-[#0B1F3A] font-jakarta tracking-tight truncate">
              {reportCounts.totalRecords > 0 ? 'Active Sync' : 'Initialized'}
            </span>
            <span className="px-2 py-0.5 rounded-full bg-[#FAF8F3] text-[#7A5A0B] border border-[#E6D5A7] text-[10.5px] font-bold shrink-0 whitespace-nowrap">
              PDF Ready
            </span>
          </div>
          <div className="pt-2.5 border-t border-slate-100 flex items-center gap-1.5 text-[11px] text-slate-500 font-medium">
            <span className="w-1.5 h-1.5 rounded-full bg-amber-500 shrink-0" />
            <span className="truncate font-manrope tabular-nums">
              {reportCounts.totalRecords > 0
                ? `${reportCounts.totalRecords.toLocaleString('en-IN')} records ready for export`
                : 'Direct PDF statements & printouts'}
            </span>
          </div>
        </div>
      </div>

      {/* ── PRESENT DAY LIVE PULSE CARD (EXECUTIVE TWO-TIER) ── */}
      <div className="bg-white rounded-2xl border border-slate-200/90 shadow-[0_2px_10px_rgba(11,31,58,0.04)] overflow-hidden">
        <div className="bg-[#0B1F3A] px-5 sm:px-6 py-3 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 flex-wrap">
            <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-emerald-500/15 text-emerald-300 border border-emerald-400/30 text-[11px] font-bold font-manrope tabular-nums">
              <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 shrink-0" />
              <span>Present Day Live • {todayPulse.todayDisplay}</span>
            </span>
            <span className="text-white/25 hidden sm:inline">|</span>
            <span className="text-xs font-jakarta font-bold text-white">
              {activeBranch ? activeBranch.name : 'All Branches Combined'}
            </span>
          </div>

          <button
            type="button"
            onClick={handleRefreshToday}
            disabled={isRefreshingLive}
            className="h-8 px-3.5 rounded-xl bg-white/10 hover:bg-white/15 border border-white/15 text-white text-xs font-semibold inline-flex items-center gap-1.5 transition-colors cursor-pointer disabled:opacity-60"
            title="Sync all live today data across branches"
          >
            <RefreshCw size={12.5} className={isRefreshingLive ? 'animate-spin text-[#D4AF37]' : 'text-[#D4AF37]'} />
            <span>{isRefreshingLive ? 'Refreshing...' : 'Refresh Live'}</span>
          </button>
        </div>

        <div className="bg-[#FAF8F3]/55 grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 divide-y sm:divide-y-0 lg:divide-x divide-slate-200/80">
          <div className="px-5 py-3.5 flex flex-col justify-between gap-1">
            <span className="text-[10px] font-bold uppercase tracking-[0.07em] text-slate-500 block">
              Today&apos;s Collection
            </span>
            <span className="text-xs sm:text-[13px] font-extrabold text-emerald-700 font-manrope tabular-nums block">
              {fmt(todayPulse.collectionsAmount)}{' '}
              <span className="font-semibold text-slate-400">({todayPulse.collectionsCount})</span>
            </span>
          </div>

          <div className="px-5 py-3.5 flex flex-col justify-between gap-1">
            <span className="text-[10px] font-bold uppercase tracking-[0.07em] text-slate-500 block">
              Loans Disbursed
            </span>
            <span className="text-xs sm:text-[13px] font-extrabold text-[#0B1F3A] font-manrope tabular-nums block">
              New {todayPulse.newLoansCount} • Renewal {todayPulse.renewalLoansCount}
            </span>
          </div>

          <div className="px-5 py-3.5 flex flex-col justify-between gap-1">
            <span className="text-[10px] font-bold uppercase tracking-[0.07em] text-slate-500 block">
              Vertical Split
            </span>
            <span className="text-xs sm:text-[13px] font-extrabold text-[#0B1F3A] font-manrope tabular-nums block">
              BL {todayPulse.businessLoansCount} • GL {todayPulse.goldLoansCount} • Grp {todayPulse.groupLoansCount}
            </span>
          </div>

          <div className="px-5 py-3.5 flex flex-col justify-between gap-1">
            <span className="text-[10px] font-bold uppercase tracking-[0.07em] text-slate-500 block">
              Pending Today
            </span>
            <span
              className={`text-xs sm:text-[13px] font-extrabold font-manrope tabular-nums block ${
                todayPulse.pendingAmount > 0 ? 'text-rose-700' : 'text-[#0B1F3A]'
              }`}
            >
              {fmt(todayPulse.pendingAmount)}{' '}
              <span className="font-semibold text-slate-400">({todayPulse.pendingCount})</span>
            </span>
          </div>

          <div className="px-5 py-3.5 flex flex-col justify-between gap-1 col-span-2 sm:col-span-1">
            <span className="text-[10px] font-bold uppercase tracking-[0.07em] text-slate-500 block">
              Daily Activity
            </span>
            <span className="text-xs sm:text-[13px] font-extrabold text-[#0B1F3A] font-manrope tabular-nums block">
              {todayPulse.customersAddedToday} Customers • {todayPulse.staffPresentToday}/{todayPulse.staffTotalToday} Staff
            </span>
          </div>
        </div>
      </div>

      {/* ── 2. BRANCH CONTEXT & SEARCH TOOLBAR ── */}
      <div className="bg-white rounded-2xl border border-slate-200/90 p-4 shadow-[0_1px_4px_rgba(11,31,58,0.04)] flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        {/* Left: Branch Filter */}
        <div className="flex flex-col sm:flex-row sm:items-center gap-2.5">
          <div className="flex items-center gap-1.5">
            <Filter size={14} className="text-[#9A7209]" />
            <span className="text-[10.5px] font-bold text-[#0B1F3A] uppercase tracking-[0.07em] whitespace-nowrap">
              Branch Context:
            </span>
          </div>

          {isBranchScopedUser ? (
            <div className="inline-flex items-center gap-2 h-10 px-3.5 rounded-xl bg-slate-50 border border-[#E6D5A7] text-xs font-bold text-[#0B1F3A]">
              <Building2 size={13.5} className="text-[#9A7209] shrink-0" />
              <span className="whitespace-nowrap">{activeBranch?.name || 'Main Branch - Anna Nagar'}</span>
              <span className="text-[10.5px] font-manrope tabular-nums px-1.5 py-0.5 rounded bg-[#FAF8F3] text-[#7A5A0B] border border-[#E6D5A7]">
                {activeBranch?.code || 'GL-BR-001'}
              </span>
              <span className="text-[10.5px] text-slate-400 font-medium whitespace-nowrap">
                (Branch Scoped)
              </span>
            </div>
          ) : (
            <div className="flex items-center gap-2 flex-wrap">
              <div className="relative min-w-[240px] sm:min-w-[270px]">
                <select
                  value={selectedBranchId || ''}
                  onChange={(e) => {
                    const val = e.target.value;
                    if (!val) {
                      setSelectedBranchId(null);
                    } else {
                      const chosen = branches.find((b) => b.id === val);
                      useAuthStore.getState().switchActiveBranch(val, chosen?.name);
                    }
                  }}
                  className="w-full h-10 appearance-none pl-3.5 pr-9 rounded-xl bg-slate-50/70 hover:border-slate-300 border border-slate-200/90 focus:border-[#D4AF37] focus:bg-white focus:ring-2 focus:ring-[#D4AF37]/15 text-xs font-semibold text-[#0B1F3A] transition-all cursor-pointer focus:outline-none"
                >
                  <option value="">All Branches (Complete Organization View)</option>
                  {branches.map((b) => (
                    <option key={b.id} value={b.id}>
                      {b.name} ({b.code})
                    </option>
                  ))}
                </select>
                <ChevronDown size={14} className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none" />
              </div>

              {isBranchFiltered && activeBranch && (
                <div className="inline-flex items-center gap-2 h-10 px-3.5 rounded-xl bg-[#FAF8F3] border border-[#E6D5A7] text-[#7A5A0B] text-xs font-semibold">
                  <span className="w-1.5 h-1.5 rounded-full bg-[#D4AF37]" />
                  <span>
                    Filtered to: <strong className="text-[#0B1F3A]">{activeBranch.name}</strong>
                  </span>
                  <button
                    type="button"
                    onClick={() => setSelectedBranchId(null)}
                    className="p-0.5 rounded hover:bg-[#E6D5A7]/50 text-[#7A5A0B] transition-colors cursor-pointer"
                    title="View All Branches"
                    aria-label="Clear branch filter"
                  >
                    <X size={13} />
                  </button>
                </div>
              )}
            </div>
          )}
        </div>

        {/* Right: Search Box & Count */}
        <div className="flex items-center gap-2.5 flex-1 lg:max-w-lg justify-end">
          <div className="relative flex-1 min-w-[250px]">
            <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-[#9A7209] pointer-events-none" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search reports by title or keyword..."
              className="w-full h-10 pl-9 pr-8 rounded-xl bg-slate-50/70 border border-slate-200/90 hover:border-slate-300 focus:border-[#D4AF37] focus:bg-white focus:ring-2 focus:ring-[#D4AF37]/15 text-xs text-[#0B1F3A] focus:outline-none transition-all placeholder:text-slate-400 font-medium"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => setSearchQuery('')}
                className="absolute right-2 top-1/2 -translate-y-1/2 p-1 rounded-md text-slate-400 hover:text-[#0B1F3A] hover:bg-slate-200/70 transition-colors cursor-pointer"
                title="Clear search"
                aria-label="Clear search"
              >
                <X size={13} />
              </button>
            )}
          </div>

          <div className="h-10 px-3.5 rounded-xl bg-slate-50 border border-slate-200/80 text-xs text-slate-600 font-medium inline-flex items-center gap-1 whitespace-nowrap font-manrope tabular-nums shrink-0">
            <span>Showing</span>
            <strong className="text-[#0B1F3A] font-bold">{filteredCards.length}</strong>
            <span>of {visibleReportCards.length}</span>
          </div>
        </div>
      </div>

      {/* ── 3. 10 REPORTS GRID ── */}
      <div className="flex items-center justify-between gap-2 px-0.5">
        <span className="text-[11px] font-bold uppercase tracking-[0.07em] text-[#0B1F3A]">
          Official Report Catalog
        </span>
        <span className="text-[11px] text-slate-500 hidden sm:inline">
          Click any card to open full ledger view
        </span>
      </div>

      {filteredCards.length === 0 ? (
        <div className="bg-white rounded-2xl border border-slate-200/90 p-12 text-center flex flex-col items-center justify-center shadow-[0_1px_4px_rgba(11,31,58,0.04)]">
          <div className="w-12 h-12 rounded-2xl bg-[#FAF8F3] border border-[#E6D5A7]/70 flex items-center justify-center mb-3">
            <FileText size={22} className="text-[#0B1F3A]" />
          </div>
          <h3 className="font-display font-semibold text-sm text-[#0B1F3A]">No matching reports found</h3>
          <p className="text-xs text-slate-500 max-w-sm mt-1">
            No report category matches &quot;{searchQuery}&quot;. Clear your search query to see all available reports.
          </p>
          <button
            type="button"
            onClick={() => setSearchQuery('')}
            className="mt-3 inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-[#0B1F3A] text-xs font-semibold transition-colors cursor-pointer"
          >
            <RotateCcw size={12} />
            <span>Clear Search</span>
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
          {filteredCards.map((card) => {
            const Icon = card.icon;
            const count = reportCounts[card.id as keyof typeof reportCounts] ?? 0;
            return (
              <div
                key={card.id}
                onClick={() => navigate(card.path)}
                className="bg-white rounded-2xl border border-slate-200/90 shadow-[0_2px_10px_rgba(11,31,58,0.04)] hover:border-[#D4AF37]/70 hover:shadow-[0_6px_20px_rgba(11,31,58,0.08)] transition-all cursor-pointer flex flex-col justify-between overflow-hidden group"
              >
                <div className="p-5 flex-1">
                  <div className="flex items-center justify-between gap-2 mb-3.5">
                    <div className="w-10 h-10 rounded-xl bg-[#FAF8F3] border border-[#E6D5A7]/70 group-hover:bg-[#0B1F3A] group-hover:border-[#0B1F3A] flex items-center justify-center transition-colors">
                      <Icon size={18} className="text-[#0B1F3A] group-hover:text-[#D4AF37] transition-colors" />
                    </div>
                    <span
                      className={`text-[10.5px] font-bold uppercase tracking-wider font-manrope tabular-nums px-2.5 py-0.5 rounded-full border ${
                        count > 0
                          ? 'bg-[#FAF8F3] text-[#7A5A0B] border-[#E6D5A7]'
                          : 'bg-slate-100 text-slate-500 border-slate-200'
                      }`}
                    >
                      {count > 0 ? `${count} ${count === 1 ? 'Record' : 'Records'} • PDF Ready` : '0 Records'}
                    </span>
                  </div>
                  <h3 className="text-[15px] font-bold text-[#0B1F3A] mb-1.5 font-jakarta tracking-tight">
                    {card.name}
                  </h3>
                  <p className="text-xs text-slate-500 leading-relaxed line-clamp-2">
                    {card.description}
                  </p>
                </div>

                <div className="px-5 py-3 bg-[#FAF8F3]/50 border-t border-slate-200/70 flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={(e) => handlePreviewCardPDF(e, card)}
                      className="h-8 px-3 rounded-lg bg-white hover:bg-slate-50 text-[#0B1F3A] font-semibold text-xs border border-slate-200/90 inline-flex items-center gap-1.5 transition-colors cursor-pointer"
                      title="Preview PDF"
                    >
                      <Eye size={13} className="text-slate-500" />
                      <span>Preview</span>
                    </button>
                    <button
                      type="button"
                      onClick={(e) => handleDownloadCardPDF(e, card)}
                      className="h-8 px-3 rounded-lg bg-[#0B1F3A] hover:bg-[#15345E] text-white font-semibold text-xs inline-flex items-center gap-1.5 transition-colors cursor-pointer"
                      title="Download PDF"
                    >
                      <Download size={13} className="text-[#D4AF37]" />
                      <span>PDF</span>
                    </button>
                  </div>
                  <span className="inline-flex items-center gap-1 text-[11px] font-bold text-slate-400 group-hover:text-[#0B1F3A] transition-colors">
                    <span>Open</span>
                    <ArrowRight size={13} className="group-hover:translate-x-0.5 transition-transform" />
                  </span>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* ── GLOBAL PDF PREVIEW MODAL (PORTALED) ── */}
      {typeof document !== 'undefined' &&
        createPortal(
          <AnimatePresence>
            {isPreviewOpen && previewBlobUrl && (
              <div
                className="fixed inset-0 z-[100] flex items-center justify-center p-3 sm:p-6 select-none"
                role="dialog"
                aria-modal="true"
                aria-label={`${previewTitle} PDF Preview`}
              >
                {/* Clickable Backdrop Overlay */}
                <motion.div
                  initial={{ opacity: 0 }}
                  animate={{ opacity: 1 }}
                  exit={{ opacity: 0 }}
                  transition={{ duration: 0.15 }}
                  onClick={handleClosePreview}
                  className="fixed inset-0 bg-slate-950/65 backdrop-blur-sm cursor-pointer"
                  aria-label="Close preview backdrop"
                />

                <motion.div
                  initial={{ opacity: 0, scale: 0.96 }}
                  animate={{ opacity: 1, scale: 1 }}
                  exit={{ opacity: 0, scale: 0.96 }}
                  transition={{ duration: 0.15 }}
                  onClick={(e) => e.stopPropagation()}
                  className="bg-white rounded-2xl shadow-2xl w-full max-w-5xl h-[88dvh] max-h-[92dvh] flex flex-col overflow-hidden border border-slate-200/90 relative z-10 select-text"
                >
                  {/* Modal Header */}
                  <div className="bg-gradient-to-r from-[#0B1F3A] via-[#12294A] to-[#19355E] px-3.5 sm:px-5 py-3 sm:py-4 flex flex-wrap items-center justify-between gap-2.5 border-b border-white/10 shrink-0">
                    <div className="flex items-center gap-3 min-w-0">
                      <div className="w-9 h-9 rounded-xl bg-white/10 border border-[#D4AF37]/40 flex items-center justify-center text-[#F5D061] shrink-0">
                        <FileText size={18} />
                      </div>
                      <div className="min-w-0">
                        <h3 className="text-sm font-display font-bold text-white uppercase tracking-wider truncate">
                          {previewTitle} — Official PDF Preview
                        </h3>
                        <p className="text-[11px] text-slate-300">
                          Golden Leaf Finance Executive Report Format
                        </p>
                      </div>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      <a
                        href={previewBlobUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="h-9 px-3 rounded-xl bg-white/10 hover:bg-white/20 text-white text-xs font-semibold inline-flex items-center gap-1.5 transition-all"
                      >
                        <Eye size={13} />
                        <span>Open Tab</span>
                      </a>
                      <a
                        href={previewBlobUrl}
                        download={previewFileName || 'GLF_Report.pdf'}
                        className="h-9 px-3.5 rounded-xl bg-gradient-to-b from-[#E5C158] to-[#C9A227] hover:from-[#ECCB69] hover:to-[#D4AF37] text-[#0B1F3A] text-xs font-semibold inline-flex items-center gap-1.5 shadow-sm transition-all"
                      >
                        <Download size={13} />
                        <span>Download PDF</span>
                      </a>
                      <button
                        type="button"
                        onClick={handleClosePreview}
                        className="p-2 rounded-xl bg-white/10 text-white hover:bg-white/20 transition-colors cursor-pointer"
                        title="Close preview (Esc)"
                      >
                        <X size={18} />
                      </button>
                    </div>
                  </div>

                  {/* Branch & Financial Statement Context Bar */}
                  <div className="bg-[#FAF8F3] border-b border-[#E6D5A7]/80 px-5 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs shrink-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-white border border-slate-200 font-bold text-[#0B1F3A]">
                        <Building2 size={12} className="text-[#D4AF37]" />
                        {activeBranch ? activeBranch.name : 'All Branches'}
                      </span>
                      <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-emerald-50 border border-emerald-200 font-bold text-emerald-800 tabular-nums">
                        Collection: {fmt(todayPulse.collectionsAmount || getBranchReport(effectiveBranchId).reduce((s, b) => s + b.totalCollections, 0))}
                      </span>
                      <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-rose-50 border border-rose-200 font-bold text-rose-800 tabular-nums">
                        Arrear Amount: {fmt(getBranchReport(effectiveBranchId).reduce((s, b) => s + b.pendingCollections, 0))}
                      </span>
                    </div>
                    <span className="text-[11px] font-semibold text-slate-500">
                      Complete PDF ready for export
                    </span>
                  </div>

                  {/* Modal Body: PDF Viewer iFrame */}
                  <div className="flex-1 bg-slate-100 p-2 overflow-hidden">
                    <iframe
                      src={previewBlobUrl}
                      className="w-full h-full rounded-xl border border-slate-300 shadow-inner"
                      title={`${previewTitle} Preview`}
                    />
                  </div>
                </motion.div>
              </div>
            )}
          </AnimatePresence>,
          document.body
        )}
    </motion.div>
  );
};

export default ReportsPage;

