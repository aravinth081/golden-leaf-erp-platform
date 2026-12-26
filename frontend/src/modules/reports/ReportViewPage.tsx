// ──────────────────────────────────────────────────
// GOLDEN LEAF FINANCE — PDF-STRICT REPORT VIEWER
// Displays the 10 PDF-defined reports using actual application data:
// 1. Customer Report
// 2. Collection Report
// 3. Daily Report
// 4. Monthly Report
// 5. Pending Report
// 6. Outstanding Report
// 7. Loan Report
// 8. Employee Report
// 9. Attendance Report
// 10. Branch Report
// Strictly adheres to selectedBranchId for Branch Context Isolation.
// ──────────────────────────────────────────────────

import React, { useState, useEffect, useMemo } from 'react';
import { useParams, Link, useNavigate } from 'react-router-dom';
import { motion, AnimatePresence } from 'framer-motion';
import {
  Home,
  ChevronRight,
  FileText,
  Users,
  Wallet,
  Calendar,
  AlertTriangle,
  CreditCard,
  UserCheck,
  Clock,
  Building2,
  ChevronDown,
  Filter,
  X,
  ArrowLeft,
  Download,
  Eye,
  Search,
  CheckCircle2,
  RotateCcw,
  Briefcase,
  IndianRupee,
  ShieldCheck,
  Phone,
  RefreshCw,
  ArrowUpDown,
  MapPin,
  TrendingUp,
} from 'lucide-react';
import { Avatar } from '../../components/ui';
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
import {
  getDailyBranchEODReport,
  getMonthlyBranchEODCalendar,
  saveDailyBranchEODSnapshot,
  fetchDailyBranchEODSnapshotsFromSupabase,
  type DailyBranchEODReport,
  type MonthlyBranchEODCalendar,
} from '../../services/dailyBranchEodService';
import { BranchDailyEODCalendarPanel } from './BranchDailyEODCalendarPanel';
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
  getDailyOperationalReport,
  getDailyOverallReport,
  getTodayLivePulse,
  getDailyAttendanceReport,
  formatAttendanceDateDisplay,
  getMonthlyReport,
  getPendingReport,
  getOutstandingReport,
  getLoanReport,
  getEmployeeReport,
  getBranchReport,
  getBranchLoanPortfolioSummary,
  type CustomerReportRow,
  type CollectionReportPeriodMode,
  type DailyCollectionReportResult,
  type AdvanceCollectionReportResult,
  type DailyOperationalCategory,
  type DailyOperationalPeriodMode,
  type DailyOperationalReportResult,
  type DailyOverallReportResult,
  type DailyAttendancePeriodMode,
  type DailyAttendanceReportResult,
  type MonthlyReportRow,
  type PendingReportRow,
  type OutstandingReportRow,
  type LoanReportRow,
  type EmployeeReportRow,
  type BranchReportRow,
} from '../../services/reportsDataService';

export type SupportedReportType =
  | 'customer'
  | 'collection'
  | 'advance'
  | 'daily'
  | 'monthly'
  | 'pending'
  | 'outstanding'
  | 'loan'
  | 'employee'
  | 'attendance'
  | 'branch';

interface ReportMeta {
  title: string;
  description: string;
  icon: React.ElementType;
}

const REPORT_METAS: Record<SupportedReportType, ReportMeta> = {
  customer: {
    title: 'Customer Report',
    description: 'Customer records, active borrower profiles and contact details.',
    icon: Users,
  },
  collection: {
    title: 'Collection Report',
    description: 'Date-wise daily collections, group breakdown, collected amounts and collector tracking.',
    icon: Wallet,
  },
  advance: {
    title: 'Advance Collection Report',
    description: 'Member advance collections showing who collected how much, exact date, time, mode and receipt.',
    icon: TrendingUp,
  },
  daily: {
    title: 'Daily Overall Report',
    description: 'All-branch combined & branch-wise daily collections, pending, new vs renewal, business & gold loans.',
    icon: Calendar,
  },
  monthly: {
    title: 'Monthly Report',
    description: 'Monthly operational records, disbursements and branch metrics.',
    icon: FileText,
  },
  pending: {
    title: 'Pending Report',
    description: 'Pending collections, delinquent accounts and field agent logs.',
    icon: AlertTriangle,
  },
  outstanding: {
    title: 'Outstanding Report',
    description: 'Outstanding loan amounts, repayments and portfolio balances.',
    icon: CreditCard,
  },
  loan: {
    title: 'Loan Report',
    description: 'Loan portfolio records, sanction values and loan statuses.',
    icon: FileText,
  },
  employee: {
    title: 'Employee Report',
    description: 'Employee records, field agent roles and branch assignments.',
    icon: UserCheck,
  },
  attendance: {
    title: 'Attendance Report',
    description: 'Date-wise chronological staff attendance register from month start to month end.',
    icon: Clock,
  },
  branch: {
    title: 'Branch Report',
    description: 'Branch overview, interactive daily EOD calendar, collections, pending and multi-vertical loans.',
    icon: Building2,
  },
};

const REPORT_TABS: { key: SupportedReportType; label: string; fullLabel: string; icon: React.ElementType }[] = [
  { key: 'customer', label: 'Customer', fullLabel: 'Customer Report', icon: Users },
  { key: 'collection', label: 'Collection', fullLabel: 'Collection Report', icon: Wallet },
  { key: 'advance', label: 'Advance', fullLabel: 'Advance Collection Report', icon: TrendingUp },
  { key: 'daily', label: 'Daily Overall', fullLabel: 'Daily Overall Report', icon: Calendar },
  { key: 'monthly', label: 'Monthly', fullLabel: 'Monthly Report', icon: FileText },
  { key: 'pending', label: 'Pending', fullLabel: 'Pending Report', icon: AlertTriangle },
  { key: 'outstanding', label: 'Outstanding', fullLabel: 'Outstanding Report', icon: CreditCard },
  { key: 'loan', label: 'Loans', fullLabel: 'Loan Report', icon: FileText },
  { key: 'employee', label: 'Employees', fullLabel: 'Employee Report', icon: UserCheck },
  { key: 'attendance', label: 'Attendance', fullLabel: 'Attendance Report', icon: Clock },
  { key: 'branch', label: 'Branch', fullLabel: 'Branch Report', icon: Building2 },
];

const DAILY_CATEGORY_BADGES: Record<DailyOperationalCategory, string> = {
  collection: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  loan: 'bg-blue-50 text-blue-700 border-blue-200',
  fd: 'bg-amber-50 text-amber-800 border-amber-200',
  pending: 'bg-rose-50 text-rose-700 border-rose-200',
  closing: 'bg-slate-100 text-[#0B1F3A] border-slate-300',
};

interface ReportViewPageProps {
  type?: SupportedReportType;
}

export const ReportViewPage: React.FC<ReportViewPageProps> = ({ type: propType }) => {
  const navigate = useNavigate();
  const { reportType: paramType } = useParams<{ reportType: string }>();

  const reportKey = (propType || paramType || 'customer') as SupportedReportType;
  const meta = REPORT_METAS[reportKey] || REPORT_METAS.customer;
  const Icon = meta.icon;

  const currentUser = useAuthStore((s) => s.user);
  const rawRole = (currentUser?.customClaims?.role || (currentUser as any)?.role || '').toString().toLowerCase();
  const isCreditManager = rawRole === 'credit_manager';
  const isBranchManagerRole = rawRole === 'branch_manager';
  const isBranchScopedUser = !canSwitchAllBranches(rawRole);
  const userBranchId = currentUser?.customClaims?.branchId || (currentUser as any)?.branchId;

  const visibleReportTabs = useMemo(
    () => (isCreditManager ? REPORT_TABS.filter((t) => t.key !== 'employee') : REPORT_TABS),
    [isCreditManager]
  );

  useEffect(() => {
    if (isCreditManager && reportKey === 'employee') {
      navigate('/reports/all', { replace: true });
    }
  }, [isCreditManager, reportKey, navigate]);

  const selectedBranchId = useUIStore((s) => s.selectedBranchId);
  const setSelectedBranchId = useUIStore((s) => s.setSelectedBranchId);

  const effectiveBranchId = isBranchScopedUser
    ? userBranchId || selectedBranchId || 'BR-01'
    : selectedBranchId ?? userBranchId ?? null;

  const [branches, setBranches] = useState<DetailedBranch[]>([]);
  const [dailyOpMode, setDailyOpMode] = useState<DailyOperationalPeriodMode>('today');
  const [dailyOpMonth, setDailyOpMonth] = useState<string>(() => getTodayStr().slice(0, 7));
  const [dailyOpDate, setDailyOpDate] = useState<string>(() => getTodayStr());
  const [dailyOpCategory, setDailyOpCategory] = useState<'all' | DailyOperationalCategory>('all');
  const [dailyOpSortOrder, setDailyOpSortOrder] = useState<'asc' | 'desc'>('asc');
  const [dailyOpViewMode, setDailyOpViewMode] = useState<'branch_overall' | 'ledger' | 'daily_summary'>('branch_overall');
  const [attMode, setAttMode] = useState<DailyAttendancePeriodMode>('month');
  const [attMonth, setAttMonth] = useState<string>(() => getTodayStr().slice(0, 7));
  const [attDate, setAttDate] = useState<string>(() => getTodayStr());
  const [attSortOrder, setAttSortOrder] = useState<'asc' | 'desc'>('asc');
  const [attStatusFilter, setAttStatusFilter] = useState<
    'all' | 'present' | 'late_absent' | 'unpunched_absent' | 'absent_all'
  >('all');
  const [attViewMode, setAttViewMode] = useState<'register' | 'summary'>('register');
  const [colMode, setColMode] = useState<CollectionReportPeriodMode>('month');
  const [colMonth, setColMonth] = useState<string>(() => getTodayStr().slice(0, 7));
  const [colDate, setColDate] = useState<string>(() => getTodayStr());
  const [colSortOrder, setColSortOrder] = useState<'asc' | 'desc'>('asc');
  const [colGroupFilter, setColGroupFilter] = useState<string>('all');
  const [colCollectorFilter, setColCollectorFilter] = useState<string>('all');
  const [colViewMode, setColViewMode] = useState<'ledger' | 'daily_totals' | 'group_collector'>('ledger');
  const [advMode, setAdvMode] = useState<CollectionReportPeriodMode>('all');
  const [advMonth, setAdvMonth] = useState<string>(() => getTodayStr().slice(0, 7));
  const [advDate, setAdvDate] = useState<string>(() => getTodayStr());
  const [advSortOrder, setAdvSortOrder] = useState<'asc' | 'desc'>('desc');
  const [advGroupFilter, setAdvGroupFilter] = useState<string>('all');
  const [advCollectorFilter, setAdvCollectorFilter] = useState<string>('all');
  const [advViewMode, setAdvViewMode] = useState<'ledger' | 'collector_member'>('ledger');
  const [branchViewMode, setBranchViewMode] = useState<'calendar' | 'register' | 'overview'>('calendar');
  const [branchMonth, setBranchMonth] = useState<string>(() => getTodayStr().slice(0, 7));
  const [selectedBranchDate, setSelectedBranchDate] = useState<string>(() => getTodayStr());
  const [eodJustSaved, setEodJustSaved] = useState(false);
  const [refreshTick, setRefreshTick] = useState(0);
  const [isSyncing, setIsSyncing] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [expandedCustomerGroups, setExpandedCustomerGroups] = useState<Record<string, boolean>>({});
  const [isPreviewOpen, setIsPreviewOpen] = useState(false);
  const [previewBlobUrl, setPreviewBlobUrl] = useState<string | null>(null);

  // Load branches
  useEffect(() => {
    setBranches(getStoredBranches());
  }, []);

  // Cloud + Realtime attendance & staff sync for Attendance Report
  useEffect(() => {
    if (reportKey !== 'attendance') return;
    let cancelled = false;
    const bump = () => {
      if (!cancelled) setRefreshTick((t) => t + 1);
    };

    void Promise.all([
      fetchGPSAttendanceFromSupabase(true),
      fetchAttendanceCheckInsFromSupabase(true),
      fetchStaffUsersFromSupabase(),
    ])
      .then(() => bump())
      .catch(() => {});

    const unsubRealtime = subscribeToLiveAttendanceUpdates(bump);
    window.addEventListener('glf-attendance-updated', bump);
    window.addEventListener('glf-attendance-synced', bump);
    window.addEventListener('glf-staff-updated', bump);

    return () => {
      cancelled = true;
      unsubRealtime();
      window.removeEventListener('glf-attendance-updated', bump);
      window.removeEventListener('glf-attendance-synced', bump);
      window.removeEventListener('glf-staff-updated', bump);
    };
  }, [reportKey]);

  const handleSyncAttendance = async () => {
    setIsSyncing(true);
    try {
      await Promise.all([
        fetchGPSAttendanceFromSupabase(true),
        fetchAttendanceCheckInsFromSupabase(true),
        fetchStaffUsersFromSupabase(),
      ]);
      setRefreshTick((t) => t + 1);
    } finally {
      setIsSyncing(false);
    }
  };

  // Cloud + Realtime operational transaction sync for Daily Overall Report
  useEffect(() => {
    if (reportKey !== 'daily') return;
    let cancelled = false;
    const bump = () => {
      if (!cancelled) setRefreshTick((t) => t + 1);
    };

    void Promise.all([
      fetchMonitoredCollectionsFromSupabase(true),
      fetchMonitoredLoansFromSupabase(true),
      fetchMonitoredCustomersFromSupabase(true),
      businessLoanService.syncFromSupabase(),
      goldLoanService.syncFromSupabase(),
      getFixedDeposits(),
      fetchStaffUsersFromSupabase(),
    ])
      .then(() => bump())
      .catch(() => {});

    const unsubRealtime = subscribeToLiveCollectionUpdates(bump);
    window.addEventListener('glf-collections-updated', bump);
    window.addEventListener('glf-loans-updated', bump);
    window.addEventListener('glf-customers-updated', bump);
    window.addEventListener('glf-staff-updated', bump);
    window.addEventListener('glf_fd_updated', bump);
    window.addEventListener('glf_eod_updated', bump);
    window.addEventListener('glf-daily-closing-synced', bump);

    return () => {
      cancelled = true;
      unsubRealtime();
      window.removeEventListener('glf-collections-updated', bump);
      window.removeEventListener('glf-loans-updated', bump);
      window.removeEventListener('glf-customers-updated', bump);
      window.removeEventListener('glf-staff-updated', bump);
      window.removeEventListener('glf_fd_updated', bump);
      window.removeEventListener('glf_eod_updated', bump);
      window.removeEventListener('glf-daily-closing-synced', bump);
    };
  }, [reportKey]);

  const handleSyncDailyOps = async () => {
    setIsSyncing(true);
    try {
      await Promise.all([
        fetchMonitoredCollectionsFromSupabase(true),
        fetchMonitoredLoansFromSupabase(true),
        fetchMonitoredCustomersFromSupabase(true),
        businessLoanService.syncFromSupabase(),
        goldLoanService.syncFromSupabase(),
        getFixedDeposits(),
        fetchStaffUsersFromSupabase(),
      ]);
      setBranches(getStoredBranches());
      setRefreshTick((t) => t + 1);
    } finally {
      setIsSyncing(false);
    }
  };

  // Universal Cloud + Realtime sync for Customer, Monthly, Pending, Outstanding, Loan & Employee reports
  useEffect(() => {
    if (
      reportKey !== 'customer' &&
      reportKey !== 'monthly' &&
      reportKey !== 'pending' &&
      reportKey !== 'outstanding' &&
      reportKey !== 'loan' &&
      reportKey !== 'employee'
    ) {
      return;
    }
    let cancelled = false;
    const bump = () => {
      if (!cancelled) setRefreshTick((t) => t + 1);
    };

    void Promise.all([
      fetchMonitoredCustomersFromSupabase(true),
      fetchMonitoredCollectionsFromSupabase(true),
      fetchMonitoredLoansFromSupabase(true),
      businessLoanService.syncFromSupabase(),
      goldLoanService.syncFromSupabase(),
      getFixedDeposits(),
      fetchStaffUsersFromSupabase(),
    ])
      .then(() => bump())
      .catch(() => {});

    const unsubRealtime = subscribeToLiveCollectionUpdates(bump);
    window.addEventListener('glf-customers-updated', bump);
    window.addEventListener('glf-collections-updated', bump);
    window.addEventListener('glf-loans-updated', bump);
    window.addEventListener('glf-staff-updated', bump);
    window.addEventListener('glf_fd_updated', bump);
    window.addEventListener('glf_eod_updated', bump);
    window.addEventListener('glf-daily-closing-synced', bump);

    return () => {
      cancelled = true;
      unsubRealtime();
      window.removeEventListener('glf-customers-updated', bump);
      window.removeEventListener('glf-collections-updated', bump);
      window.removeEventListener('glf-loans-updated', bump);
      window.removeEventListener('glf-staff-updated', bump);
      window.removeEventListener('glf_fd_updated', bump);
      window.removeEventListener('glf_eod_updated', bump);
      window.removeEventListener('glf-daily-closing-synced', bump);
    };
  }, [reportKey]);

  const handleSyncGeneralReport = async () => {
    setIsSyncing(true);
    try {
      await Promise.all([
        fetchMonitoredCustomersFromSupabase(true),
        fetchMonitoredCollectionsFromSupabase(true),
        fetchMonitoredLoansFromSupabase(true),
        businessLoanService.syncFromSupabase(),
        goldLoanService.syncFromSupabase(),
        getFixedDeposits(),
        fetchStaffUsersFromSupabase(),
      ]);
      setBranches(getStoredBranches());
      setRefreshTick((t) => t + 1);
    } finally {
      setIsSyncing(false);
    }
  };

  // Cloud + Realtime collection sync for Collection Report & Advance Collection Report
  useEffect(() => {
    if (reportKey !== 'collection' && reportKey !== 'advance') return;
    let cancelled = false;
    const bump = () => {
      if (!cancelled) setRefreshTick((t) => t + 1);
    };

    void Promise.all([
      fetchMonitoredCollectionsFromSupabase(true),
      businessLoanService.syncFromSupabase(),
      goldLoanService.syncFromSupabase(),
    ])
      .then(() => bump())
      .catch(() => {});

    const unsubRealtime = subscribeToLiveCollectionUpdates(bump);
    window.addEventListener('glf-collections-updated', bump);
    window.addEventListener('glf-business-loan-updated', bump);
    window.addEventListener('storage', bump);

    return () => {
      cancelled = true;
      unsubRealtime();
      window.removeEventListener('glf-collections-updated', bump);
      window.removeEventListener('glf-business-loan-updated', bump);
      window.removeEventListener('storage', bump);
    };
  }, [reportKey]);

  const handleSyncCollections = async () => {
    setIsSyncing(true);
    try {
      await Promise.all([
        fetchMonitoredCollectionsFromSupabase(true),
        businessLoanService.syncFromSupabase(),
        goldLoanService.syncFromSupabase(),
      ]);
      setRefreshTick((t) => t + 1);
    } finally {
      setIsSyncing(false);
    }
  };

  // Cloud + Realtime sync for Branch Report & Daily Branch EOD Calendar
  useEffect(() => {
    if (reportKey !== 'branch') return;
    let cancelled = false;
    const bump = () => {
      if (!cancelled) setRefreshTick((t) => t + 1);
    };

    void Promise.all([
      fetchMonitoredCollectionsFromSupabase(true),
      fetchMonitoredLoansFromSupabase(true),
      businessLoanService.syncFromSupabase(),
      goldLoanService.syncFromSupabase(),
      fetchStaffUsersFromSupabase(),
      fetchDailyBranchEODSnapshotsFromSupabase(true),
    ])
      .then(() => bump())
      .catch(() => {});

    const unsubRealtime = subscribeToLiveCollectionUpdates(bump);
    window.addEventListener('glf-collections-updated', bump);
    window.addEventListener('glf-loans-updated', bump);
    window.addEventListener('glf-branch-eod-updated', bump);
    window.addEventListener('glf-staff-updated', bump);

    return () => {
      cancelled = true;
      unsubRealtime();
      window.removeEventListener('glf-collections-updated', bump);
      window.removeEventListener('glf-loans-updated', bump);
      window.removeEventListener('glf-branch-eod-updated', bump);
      window.removeEventListener('glf-staff-updated', bump);
    };
  }, [reportKey]);

  const handleSyncBranches = async () => {
    setIsSyncing(true);
    try {
      await Promise.all([
        fetchMonitoredCollectionsFromSupabase(true),
        fetchMonitoredLoansFromSupabase(true),
        businessLoanService.syncFromSupabase(),
        goldLoanService.syncFromSupabase(),
        fetchStaffUsersFromSupabase(),
        fetchDailyBranchEODSnapshotsFromSupabase(true),
      ]);
      setRefreshTick((t) => t + 1);
    } finally {
      setIsSyncing(false);
    }
  };

  const shiftBranchMonth = (delta: number) => {
    const [y, m] = branchMonth.split('-').map(Number);
    const dt = new Date(y, m - 1 + delta, 1);
    const nextMonth = `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}`;
    setBranchMonth(nextMonth);
    const todayYmd = getTodayStr();
    setSelectedBranchDate(
      todayYmd.startsWith(`${nextMonth}-`) ? todayYmd : `${nextMonth}-01`
    );
  };

  const handleBranchMonthInput = (nextMonth: string) => {
    if (!nextMonth) return;
    setBranchMonth(nextMonth);
    const todayYmd = getTodayStr();
    setSelectedBranchDate(
      todayYmd.startsWith(`${nextMonth}-`) ? todayYmd : `${nextMonth}-01`
    );
  };

  const handleJumpTodayBranch = () => {
    const todayYmd = getTodayStr();
    setBranchMonth(todayYmd.slice(0, 7));
    setSelectedBranchDate(todayYmd);
  };

  const handleSelectBranchDate = (rawDate: string) => {
    setSelectedBranchDate(rawDate);
    if (rawDate.slice(0, 7) !== branchMonth) {
      setBranchMonth(rawDate.slice(0, 7));
    }
  };

  const handleSaveSelectedBranchEOD = () => {
    saveDailyBranchEODSnapshot(selectedBranchDate);
    setEodJustSaved(true);
    setRefreshTick((t) => t + 1);
    setTimeout(() => setEodJustSaved(false), 2500);
  };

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

  const todayPulse = useMemo(
    () => getTodayLivePulse(effectiveBranchId),
    [effectiveBranchId, refreshTick]
  );

  // Fetch report data dynamically based on active reportKey and effectiveBranchId
  const customerRows: CustomerReportRow[] = useMemo(
    () => (reportKey === 'customer' ? getCustomerReport(effectiveBranchId) : []),
    [reportKey, effectiveBranchId, refreshTick]
  );
  const collectionReport: DailyCollectionReportResult = useMemo(() => {
    if (reportKey !== 'collection') {
      return {
        rows: [],
        dailySummaries: [],
        groupSummaries: [],
        collectorSummaries: [],
        availableGroups: [],
        availableCollectors: [],
        recordedDates: [],
        periodLabel: '',
        startDateLabel: '',
        endDateLabel: '',
        totals: {
          totalReceipts: 0,
          totalCollected: 0,
          todayCollected: 0,
          recordedDays: 0,
          cashCollected: 0,
          digitalCollected: 0,
          activeGroupsCount: 0,
          activeCollectorsCount: 0,
        },
      };
    }
    return getDailyCollectionReport({
      mode: colMode,
      month: colMonth,
      date: colDate,
      branchId: effectiveBranchId,
      groupFilter: colGroupFilter,
      collectorFilter: colCollectorFilter,
      sortOrder: colSortOrder,
    });
  }, [
    reportKey,
    colMode,
    colMonth,
    colDate,
    effectiveBranchId,
    colGroupFilter,
    colCollectorFilter,
    colSortOrder,
    refreshTick,
  ]);
  const advanceReport: AdvanceCollectionReportResult = useMemo(() => {
    if (reportKey !== 'advance') {
      return {
        rows: [],
        collectorSummaries: [],
        memberSummaries: [],
        availableGroups: [],
        availableCollectors: [],
        recordedDates: [],
        periodLabel: '',
        startDateLabel: '',
        endDateLabel: '',
        totals: {
          totalReceipts: 0,
          totalAdvanceAmount: 0,
          todayAdvanceAmount: 0,
          uniqueMembersCount: 0,
          recordedDays: 0,
          cashAdvance: 0,
          digitalAdvance: 0,
          activeCollectorsCount: 0,
          activeGroupsCount: 0,
        },
      };
    }
    return getAdvanceCollectionReport({
      mode: advMode,
      month: advMonth,
      date: advDate,
      branchId: effectiveBranchId,
      groupFilter: advGroupFilter,
      collectorFilter: advCollectorFilter,
      sortOrder: advSortOrder,
    });
  }, [
    reportKey,
    advMode,
    advMonth,
    advDate,
    effectiveBranchId,
    advGroupFilter,
    advCollectorFilter,
    advSortOrder,
    refreshTick,
  ]);
  const dailyOverallReport: DailyOverallReportResult = useMemo(() => {
    if (reportKey !== 'daily') {
      const emptyOp: DailyOperationalReportResult = {
        rows: [],
        dailySummaries: [],
        recordedDates: [],
        periodLabel: '',
        startDateLabel: '',
        endDateLabel: '',
        totals: {
          totalEvents: 0,
          recordedDays: 0,
          collectionsAmount: 0,
          collectionsCount: 0,
          disbursedAmount: 0,
          disbursedCount: 0,
          pendingAmount: 0,
          pendingCount: 0,
          fdAmount: 0,
          fdCount: 0,
          closingsCount: 0,
        },
      };
      return {
        branchRows: [],
        grandTotal: {
          branchCount: 0,
          activeBranchesCount: 0,
          totalBranchesCount: 0,
          totalCollectionAmount: 0,
          totalCollectionCount: 0,
          cashCollectionAmount: 0,
          digitalCollectionAmount: 0,
          groupCollectionAmount: 0,
          businessCollectionAmount: 0,
          goldCollectionAmount: 0,
          pendingCollectionAmount: 0,
          pendingCollectionCount: 0,
          newCustomerLoansCount: 0,
          newCustomerLoansAmount: 0,
          renewalLoansCount: 0,
          renewalLoansAmount: 0,
          groupLoansCount: 0,
          groupLoansAmount: 0,
          businessLoansCount: 0,
          businessLoansAmount: 0,
          goldLoansCount: 0,
          goldLoansAmount: 0,
          totalDisbursedCount: 0,
          totalDisbursedAmount: 0,
          fdCount: 0,
          fdAmount: 0,
          closingsCount: 0,
        },
        operationalReport: emptyOp,
        periodLabel: '',
        startDateLabel: '',
        endDateLabel: '',
        asOfDateDisplay: '',
      };
    }
    return getDailyOverallReport({
      mode: dailyOpMode,
      month: dailyOpMonth,
      date: dailyOpDate,
      branchId: effectiveBranchId,
      sortOrder: dailyOpSortOrder,
    });
  }, [
    reportKey,
    dailyOpMode,
    dailyOpMonth,
    dailyOpDate,
    effectiveBranchId,
    dailyOpSortOrder,
    refreshTick,
  ]);

  const dailyOpReport: DailyOperationalReportResult = useMemo(() => {
    if (reportKey !== 'daily') return dailyOverallReport.operationalReport;
    if (dailyOpCategory === 'all') return dailyOverallReport.operationalReport;
    return getDailyOperationalReport({
      mode: dailyOpMode,
      month: dailyOpMonth,
      date: dailyOpDate,
      branchId: effectiveBranchId,
      categoryFilter: dailyOpCategory,
      sortOrder: dailyOpSortOrder,
    });
  }, [
    reportKey,
    dailyOverallReport,
    dailyOpMode,
    dailyOpMonth,
    dailyOpDate,
    effectiveBranchId,
    dailyOpCategory,
    dailyOpSortOrder,
    refreshTick,
  ]);
  const monthlyRows: MonthlyReportRow[] = useMemo(
    () => (reportKey === 'monthly' ? getMonthlyReport(effectiveBranchId) : []),
    [reportKey, effectiveBranchId, refreshTick]
  );
  const pendingRows: PendingReportRow[] = useMemo(
    () => (reportKey === 'pending' ? getPendingReport(effectiveBranchId) : []),
    [reportKey, effectiveBranchId, refreshTick]
  );
  const outstandingRows: OutstandingReportRow[] = useMemo(
    () => (reportKey === 'outstanding' ? getOutstandingReport(effectiveBranchId) : []),
    [reportKey, effectiveBranchId, refreshTick]
  );
  const loanRows: LoanReportRow[] = useMemo(
    () => (reportKey === 'loan' ? getLoanReport(effectiveBranchId) : []),
    [reportKey, effectiveBranchId, refreshTick]
  );
  const employeeRows: EmployeeReportRow[] = useMemo(
    () => (reportKey === 'employee' ? getEmployeeReport(effectiveBranchId) : []),
    [reportKey, effectiveBranchId, refreshTick]
  );
  const attReport: DailyAttendanceReportResult = useMemo(() => {
    if (reportKey !== 'attendance') {
      return {
        rows: [],
        recordedDates: [],
        employeeSummary: [],
        periodLabel: '',
        startDateLabel: '',
        endDateLabel: '',
        totals: {
          totalRows: 0,
          recordedDays: 0,
          presentCount: 0,
          lateAbsentCount: 0,
          unpunchedAbsentCount: 0,
          totalAbsentCount: 0,
        },
      };
    }
    return getDailyAttendanceReport({
      mode: attMode,
      month: attMonth,
      date: attDate,
      branchId: effectiveBranchId,
      sortOrder: attSortOrder,
    });
  }, [reportKey, attMode, attMonth, attDate, effectiveBranchId, attSortOrder, refreshTick]);
  const branchRows: BranchReportRow[] = useMemo(
    () => (reportKey === 'branch' ? getBranchReport(effectiveBranchId) : []),
    [reportKey, effectiveBranchId, refreshTick]
  );
  const branchLoanPortfolio = useMemo(
    () => (reportKey === 'branch' ? getBranchLoanPortfolioSummary(effectiveBranchId) : null),
    [reportKey, effectiveBranchId, refreshTick]
  );
  const branchCollectionsList = useMemo(
    () => (reportKey === 'branch' ? getCollectionReport(effectiveBranchId) : []),
    [reportKey, effectiveBranchId, refreshTick]
  );
  const branchArrearsList = useMemo(
    () => (reportKey === 'branch' ? getPendingReport(effectiveBranchId) : []),
    [reportKey, effectiveBranchId, refreshTick]
  );
  const branchCalendar: MonthlyBranchEODCalendar = useMemo(() => {
    if (reportKey !== 'branch') {
      return {
        monthStr: branchMonth,
        monthLabel: '',
        startDateLabel: '',
        endDateLabel: '',
        firstWeekday: 0,
        daysInMonth: 30,
        days: [],
        activeDays: 0,
        totals: {
          collectionsAmount: 0,
          collectionsCount: 0,
          pendingAmount: 0,
          pendingCount: 0,
          newGroupLoansCount: 0,
          newGroupLoansAmount: 0,
          goldLoansCount: 0,
          goldLoansAmount: 0,
          businessLoansCount: 0,
          businessLoansAmount: 0,
          totalNewLoansCount: 0,
          totalNewLoansAmount: 0,
        },
      };
    }
    return getMonthlyBranchEODCalendar(branchMonth, effectiveBranchId);
  }, [reportKey, branchMonth, effectiveBranchId, refreshTick]);

  const selectedDayBranchReport: DailyBranchEODReport = useMemo(() => {
    if (reportKey !== 'branch') {
      return {
        rawDate: selectedBranchDate,
        dateDisplay: '',
        dayOfWeek: '',
        branchRows: [],
        collections: [],
        pendingEntries: [],
        newLoans: [],
        totals: {
          collectionsAmount: 0,
          collectionsCount: 0,
          cashCollections: 0,
          digitalCollections: 0,
          pendingAmount: 0,
          pendingCount: 0,
          newGroupLoansCount: 0,
          newGroupLoansAmount: 0,
          goldLoansCount: 0,
          goldLoansAmount: 0,
          businessLoansCount: 0,
          businessLoansAmount: 0,
          totalNewLoansCount: 0,
          totalNewLoansAmount: 0,
        },
        hasActivity: false,
      };
    }
    return getDailyBranchEODReport(selectedBranchDate, effectiveBranchId);
  }, [reportKey, selectedBranchDate, effectiveBranchId, refreshTick]);

  // Search filtered records
  const q = searchQuery.toLowerCase().trim();

  const filteredCustomerRows = useMemo(() => {
    if (!q) return customerRows;
    return customerRows.filter(
      (c) =>
        c.name.toLowerCase().includes(q) ||
        c.id.toLowerCase().includes(q) ||
        c.groupName.toLowerCase().includes(q) ||
        c.phone.toLowerCase().includes(q) ||
        c.branchName.toLowerCase().includes(q) ||
        c.status.toLowerCase().includes(q)
    );
  }, [customerRows, q]);

  const filteredCollectionRows = useMemo(() => {
    if (!q) return collectionReport.rows;
    return collectionReport.rows.filter(
      (c) =>
        c.id.toLowerCase().includes(q) ||
        c.customerName.toLowerCase().includes(q) ||
        c.loanId.toLowerCase().includes(q) ||
        c.groupName.toLowerCase().includes(q) ||
        c.collectedBy.toLowerCase().includes(q) ||
        c.loanVertical.toLowerCase().includes(q) ||
        c.paymentMode.toLowerCase().includes(q) ||
        c.dateDisplay.toLowerCase().includes(q) ||
        c.rawDate.toLowerCase().includes(q) ||
        c.branchName.toLowerCase().includes(q) ||
        c.status.toLowerCase().includes(q) ||
        c.receiptNumber.toLowerCase().includes(q)
    );
  }, [collectionReport.rows, q]);

  const groupedCollectionSections = useMemo(() => {
    const map = new Map<
      string,
      {
        rawDate: string;
        dateDisplay: string;
        dayOfWeek: string;
        totalCollected: number;
        groups: Set<string>;
        collectors: Set<string>;
        rows: typeof filteredCollectionRows;
      }
    >();
    for (const r of filteredCollectionRows) {
      let group = map.get(r.rawDate);
      if (!group) {
        group = {
          rawDate: r.rawDate,
          dateDisplay: r.dateDisplay,
          dayOfWeek: r.dayOfWeek,
          totalCollected: 0,
          groups: new Set<string>(),
          collectors: new Set<string>(),
          rows: [],
        };
        map.set(r.rawDate, group);
      }
      group.totalCollected += r.amount;
      group.groups.add(r.groupName);
      group.collectors.add(r.collectedBy);
      group.rows.push(r);
    }
    return Array.from(map.values());
  }, [filteredCollectionRows]);

  const filteredDailyCollectionSummaries = useMemo(() => {
    if (!q) return collectionReport.dailySummaries;
    const matchingDates = new Set(filteredCollectionRows.map((r) => r.rawDate));
    return collectionReport.dailySummaries.filter(
      (d) =>
        matchingDates.has(d.rawDate) ||
        d.dateDisplay.toLowerCase().includes(q) ||
        d.groupsCovered.some((g) => g.toLowerCase().includes(q)) ||
        d.collectorsActive.some((c) => c.toLowerCase().includes(q))
    );
  }, [collectionReport.dailySummaries, filteredCollectionRows, q]);

  const filteredGroupSummaries = useMemo(() => {
    if (!q) return collectionReport.groupSummaries;
    return collectionReport.groupSummaries.filter(
      (g) =>
        g.groupName.toLowerCase().includes(q) ||
        g.loanVertical.toLowerCase().includes(q) ||
        g.branchName.toLowerCase().includes(q) ||
        g.collectors.some((c) => c.toLowerCase().includes(q))
    );
  }, [collectionReport.groupSummaries, q]);

  const filteredCollectorSummaries = useMemo(() => {
    if (!q) return collectionReport.collectorSummaries;
    return collectionReport.collectorSummaries.filter(
      (c) =>
        c.collectorName.toLowerCase().includes(q) ||
        c.branchName.toLowerCase().includes(q) ||
        c.groupsHandled.some((g) => g.toLowerCase().includes(q))
    );
  }, [collectionReport.collectorSummaries, q]);

  const filteredAdvanceRows = useMemo(() => {
    if (!q) return advanceReport.rows;
    return advanceReport.rows.filter(
      (r) =>
        r.customerName.toLowerCase().includes(q) ||
        r.customerId.toLowerCase().includes(q) ||
        r.customerPhone.toLowerCase().includes(q) ||
        r.loanId.toLowerCase().includes(q) ||
        r.groupName.toLowerCase().includes(q) ||
        r.collectedBy.toLowerCase().includes(q) ||
        (r.collectorId && r.collectorId.toLowerCase().includes(q)) ||
        r.receiptNumber.toLowerCase().includes(q) ||
        r.paymentMode.toLowerCase().includes(q) ||
        r.dateDisplay.toLowerCase().includes(q) ||
        r.branchName.toLowerCase().includes(q)
    );
  }, [advanceReport.rows, q]);

  const filteredAdvanceCollectorSummaries = useMemo(() => {
    if (!q) return advanceReport.collectorSummaries;
    return advanceReport.collectorSummaries.filter(
      (c) =>
        c.collectorName.toLowerCase().includes(q) ||
        (c.collectorId && c.collectorId.toLowerCase().includes(q)) ||
        c.branchName.toLowerCase().includes(q)
    );
  }, [advanceReport.collectorSummaries, q]);

  const filteredAdvanceMemberSummaries = useMemo(() => {
    if (!q) return advanceReport.memberSummaries;
    return advanceReport.memberSummaries.filter(
      (m) =>
        m.customerName.toLowerCase().includes(q) ||
        m.customerId.toLowerCase().includes(q) ||
        m.customerPhone.toLowerCase().includes(q) ||
        m.groupName.toLowerCase().includes(q) ||
        m.loanId.toLowerCase().includes(q) ||
        m.collectors.some((col) => col.toLowerCase().includes(q))
    );
  }, [advanceReport.memberSummaries, q]);

  const filteredDailyOverallBranches = useMemo(() => {
    if (!q) return dailyOverallReport.branchRows;
    return dailyOverallReport.branchRows.filter(
      (b) =>
        b.branchCode.toLowerCase().includes(q) ||
        b.branchName.toLowerCase().includes(q) ||
        b.city.toLowerCase().includes(q) ||
        b.manager.toLowerCase().includes(q)
    );
  }, [dailyOverallReport.branchRows, q]);

  const dailyOverallFilteredTotal = useMemo(() => {
    const gt = {
      branchCount: filteredDailyOverallBranches.length,
      activeBranchesCount: filteredDailyOverallBranches.filter((b) => b.hasActivity).length,
      totalCollectionAmount: 0,
      totalCollectionCount: 0,
      cashCollectionAmount: 0,
      digitalCollectionAmount: 0,
      pendingCollectionAmount: 0,
      pendingCollectionCount: 0,
      newCustomerLoansCount: 0,
      newCustomerLoansAmount: 0,
      renewalLoansCount: 0,
      renewalLoansAmount: 0,
      groupLoansCount: 0,
      groupLoansAmount: 0,
      businessLoansCount: 0,
      businessLoansAmount: 0,
      goldLoansCount: 0,
      goldLoansAmount: 0,
      totalDisbursedCount: 0,
      totalDisbursedAmount: 0,
      fdCount: 0,
      fdAmount: 0,
      closingsCount: 0,
    };
    for (const b of filteredDailyOverallBranches) {
      gt.totalCollectionAmount += b.totalCollectionAmount;
      gt.totalCollectionCount += b.totalCollectionCount;
      gt.cashCollectionAmount += b.cashCollectionAmount;
      gt.digitalCollectionAmount += b.digitalCollectionAmount;
      gt.pendingCollectionAmount += b.pendingCollectionAmount;
      gt.pendingCollectionCount += b.pendingCollectionCount;
      gt.newCustomerLoansCount += b.newCustomerLoansCount;
      gt.newCustomerLoansAmount += b.newCustomerLoansAmount;
      gt.renewalLoansCount += b.renewalLoansCount;
      gt.renewalLoansAmount += b.renewalLoansAmount;
      gt.groupLoansCount += b.groupLoansCount;
      gt.groupLoansAmount += b.groupLoansAmount;
      gt.businessLoansCount += b.businessLoansCount;
      gt.businessLoansAmount += b.businessLoansAmount;
      gt.goldLoansCount += b.goldLoansCount;
      gt.goldLoansAmount += b.goldLoansAmount;
      gt.totalDisbursedCount += b.totalDisbursedCount;
      gt.totalDisbursedAmount += b.totalDisbursedAmount;
      gt.fdCount += b.fdCount;
      gt.fdAmount += b.fdAmount;
      gt.closingsCount += b.closingsCount;
    }
    return gt;
  }, [filteredDailyOverallBranches]);

  const filteredDailyOpRows = useMemo(() => {
    if (!q) return dailyOpReport.rows;
    return dailyOpReport.rows.filter(
      (r) =>
        r.activityType.toLowerCase().includes(q) ||
        r.reference.toLowerCase().includes(q) ||
        r.party.toLowerCase().includes(q) ||
        r.subDetail.toLowerCase().includes(q) ||
        r.handledBy.toLowerCase().includes(q) ||
        r.branchName.toLowerCase().includes(q) ||
        r.status.toLowerCase().includes(q) ||
        r.dateDisplay.toLowerCase().includes(q) ||
        r.rawDate.toLowerCase().includes(q)
    );
  }, [dailyOpReport.rows, q]);

  const groupedDailyOpSections = useMemo(() => {
    const map = new Map<
      string,
      {
        rawDate: string;
        dateDisplay: string;
        dayOfWeek: string;
        collectionsAmount: number;
        disbursedAmount: number;
        pendingAmount: number;
        rows: typeof filteredDailyOpRows;
      }
    >();
    for (const r of filteredDailyOpRows) {
      let group = map.get(r.rawDate);
      if (!group) {
        group = {
          rawDate: r.rawDate,
          dateDisplay: r.dateDisplay,
          dayOfWeek: r.dayOfWeek,
          collectionsAmount: 0,
          disbursedAmount: 0,
          pendingAmount: 0,
          rows: [],
        };
        map.set(r.rawDate, group);
      }
      group.rows.push(r);
      if (r.category === 'collection') group.collectionsAmount += r.amount;
      else if (r.category === 'loan') group.disbursedAmount += r.amount;
      else if (r.category === 'pending') group.pendingAmount += r.amount;
    }
    return Array.from(map.values());
  }, [filteredDailyOpRows]);

  const filteredDailyOpSummaries = useMemo(() => {
    if (!q) return dailyOpReport.dailySummaries;
    const matchingDates = new Set(filteredDailyOpRows.map((r) => r.rawDate));
    return dailyOpReport.dailySummaries.filter(
      (d) =>
        matchingDates.has(d.rawDate) ||
        d.dateDisplay.toLowerCase().includes(q) ||
        d.rawDate.toLowerCase().includes(q)
    );
  }, [dailyOpReport.dailySummaries, filteredDailyOpRows, q]);

  const filteredMonthlyRows = useMemo(() => {
    if (!q) return monthlyRows;
    return monthlyRows.filter((m) => m.branchName.toLowerCase().includes(q));
  }, [monthlyRows, q]);

  const filteredPendingRows = useMemo(() => {
    if (!q) return pendingRows;
    return pendingRows.filter(
      (p) =>
        p.id.toLowerCase().includes(q) ||
        p.customerName.toLowerCase().includes(q) ||
        p.loanId.toLowerCase().includes(q) ||
        p.agentName.toLowerCase().includes(q) ||
        p.ncReasonCode.toLowerCase().includes(q) ||
        p.branchName.toLowerCase().includes(q)
    );
  }, [pendingRows, q]);

  const filteredOutstandingRows = useMemo(() => {
    if (!q) return outstandingRows;
    return outstandingRows.filter(
      (o) =>
        o.loanId.toLowerCase().includes(q) ||
        o.customerName.toLowerCase().includes(q) ||
        o.planName.toLowerCase().includes(q) ||
        o.branchName.toLowerCase().includes(q) ||
        o.status.toLowerCase().includes(q)
    );
  }, [outstandingRows, q]);

  const filteredLoanRows = useMemo(() => {
    if (!q) return loanRows;
    return loanRows.filter(
      (l) =>
        l.id.toLowerCase().includes(q) ||
        l.customerName.toLowerCase().includes(q) ||
        l.planName.toLowerCase().includes(q) ||
        l.branchName.toLowerCase().includes(q) ||
        l.status.toLowerCase().includes(q)
    );
  }, [loanRows, q]);

  const filteredEmployeeRows = useMemo(() => {
    if (!q) return employeeRows;
    return employeeRows.filter(
      (e) =>
        e.id.toLowerCase().includes(q) ||
        e.name.toLowerCase().includes(q) ||
        e.role.toLowerCase().includes(q) ||
        e.branchName.toLowerCase().includes(q) ||
        e.status.toLowerCase().includes(q)
    );
  }, [employeeRows, q]);

  const filteredAttRows = useMemo(() => {
    return attReport.rows.filter((d) => {
      if (attStatusFilter === 'present' && d.status !== 'Present') return false;
      if (attStatusFilter === 'late_absent' && d.status !== 'Absent (Late Punch)') return false;
      if (attStatusFilter === 'unpunched_absent' && d.status !== 'Absent') return false;
      if (attStatusFilter === 'absent_all' && d.baseStatus !== 'Absent') return false;
      if (!q) return true;
      return (
        d.employeeName.toLowerCase().includes(q) ||
        d.employeeId.toLowerCase().includes(q) ||
        d.role.toLowerCase().includes(q) ||
        d.branchName.toLowerCase().includes(q) ||
        d.dateDisplay.toLowerCase().includes(q) ||
        d.rawDate.toLowerCase().includes(q) ||
        d.status.toLowerCase().includes(q) ||
        d.gpsLocation.toLowerCase().includes(q)
      );
    });
  }, [attReport.rows, attStatusFilter, q]);

  const groupedAttSections = useMemo(() => {
    const map = new Map<
      string,
      {
        rawDate: string;
        dateDisplay: string;
        dayOfWeek: string;
        presentCount: number;
        lateCount: number;
        unpunchedCount: number;
        rows: typeof filteredAttRows;
      }
    >();
    for (const r of filteredAttRows) {
      let group = map.get(r.rawDate);
      if (!group) {
        group = {
          rawDate: r.rawDate,
          dateDisplay: r.dateDisplay,
          dayOfWeek: r.dayOfWeek,
          presentCount: 0,
          lateCount: 0,
          unpunchedCount: 0,
          rows: [],
        };
        map.set(r.rawDate, group);
      }
      group.rows.push(r);
      if (r.status === 'Present') group.presentCount++;
      else if (r.status === 'Absent (Late Punch)') group.lateCount++;
      else group.unpunchedCount++;
    }
    return Array.from(map.values());
  }, [filteredAttRows]);

  const filteredAttSummary = useMemo(() => {
    if (!q) return attReport.employeeSummary;
    return attReport.employeeSummary.filter(
      (s) =>
        s.employeeName.toLowerCase().includes(q) ||
        s.employeeId.toLowerCase().includes(q) ||
        s.role.toLowerCase().includes(q) ||
        s.branchName.toLowerCase().includes(q)
    );
  }, [attReport.employeeSummary, q]);

  const filteredBranchRows = useMemo(() => {
    if (!q) return branchRows;
    return branchRows.filter(
      (b) =>
        b.code.toLowerCase().includes(q) ||
        b.name.toLowerCase().includes(q) ||
        b.city.toLowerCase().includes(q) ||
        b.manager.toLowerCase().includes(q) ||
        b.totalFDValue.toString().includes(q) ||
        b.totalCustomers.toString().includes(q) ||
        b.status.toLowerCase().includes(q)
    );
  }, [branchRows, q]);

  // Executive KPI summary stats
  const reportStats = useMemo<
    Array<{
      label: string;
      val: string;
      sub: string;
      icon: React.ElementType;
      color: string;
      badge?: string;
      title?: string;
    }>
  >(() => {
    switch (reportKey) {
      case 'customer':
        return [
          {
            label: 'Total Customers',
            val: customerRows.length.toString(),
            sub: 'Registered borrowers',
            icon: Users,
            color: 'blue',
          },
          {
            label: 'Active Borrowers',
            val: customerRows.filter((c) => c.status.toLowerCase() === 'active').length.toString(),
            sub: 'In good standing',
            icon: CheckCircle2,
            color: 'emerald',
          },
          {
            label: 'Branch Scope',
            val: activeBranch ? activeBranch.name : 'All Branches',
            sub: isBranchFiltered ? `Branch: ${activeBranch?.code}` : 'Consolidated view',
            icon: Building2,
            color: 'amber',
          },
          {
            label: 'PDF Status',
            val: customerRows.length > 0 ? 'Audit-Ready' : 'Awaiting Data',
            sub: customerRows.length > 0 ? 'Cryptographically verified' : 'No registered customers',
            icon: ShieldCheck,
            color: 'gold',
          },
        ];
      case 'collection': {
        const {
          todayCollected,
          totalCollected,
          cashCollected,
          digitalCollected,
          totalReceipts,
          recordedDays,
          activeGroupsCount,
          activeCollectorsCount,
        } = collectionReport.totals;
        return [
          {
            label: "Today's Collection",
            val: fmt(todayCollected),
            sub: 'Live daily inflow',
            icon: IndianRupee,
            color: 'emerald',
          },
          {
            label: 'Period Total Collected',
            val: fmt(totalCollected),
            sub: `Cash ${fmt(cashCollected)} • UPI/Bank ${fmt(digitalCollected)}`,
            icon: Wallet,
            color: 'blue',
          },
          {
            label: 'Receipts & Days',
            val: `${totalReceipts} Receipts`,
            sub: `${recordedDays} Collection Days (${collectionReport.periodLabel})`,
            icon: Calendar,
            color: 'amber',
          },
          {
            label: 'Groups & Collectors',
            val: `${activeGroupsCount} Groups`,
            sub: `${activeCollectorsCount} Active Collectors`,
            icon: Users,
            color: 'gold',
          },
        ];
      }
      case 'advance': {
        const {
          todayAdvanceAmount,
          totalAdvanceAmount,
          cashAdvance,
          digitalAdvance,
          totalReceipts,
          uniqueMembersCount,
          activeCollectorsCount,
          activeGroupsCount,
        } = advanceReport.totals;
        return [
          {
            label: "Today's Advance",
            val: fmt(todayAdvanceAmount),
            sub: 'Live advance released today',
            icon: TrendingUp,
            color: 'emerald',
          },
          {
            label: 'Total Advance Amount',
            val: fmt(totalAdvanceAmount),
            sub: `Cash ${fmt(cashAdvance)} • UPI/Bank ${fmt(digitalAdvance)}`,
            icon: Wallet,
            color: 'blue',
          },
          {
            label: 'Advance Members & Receipts',
            val: `${uniqueMembersCount} Members`,
            sub: `${totalReceipts} Verified Receipts (${advanceReport.periodLabel})`,
            icon: Users,
            color: 'amber',
          },
          {
            label: 'Collectors Handling',
            val: `${activeCollectorsCount} Collectors`,
            sub: `${activeGroupsCount} Groups Covered`,
            icon: UserCheck,
            color: 'gold',
          },
        ];
      }
      case 'daily': {
        const gt = dailyOverallReport.grandTotal;
        return [
          {
            label: 'Overall Collection',
            val: fmt(gt.totalCollectionAmount),
            badge: `${gt.totalCollectionCount} ${gt.totalCollectionCount === 1 ? 'Receipt' : 'Receipts'}`,
            sub: `Cash ${fmt(gt.cashCollectionAmount)} • UPI ${fmt(gt.digitalCollectionAmount)}`,
            icon: Wallet,
            color: 'emerald',
          },
          {
            label: 'New vs Renewal Loans',
            val: `${gt.newCustomerLoansCount} New · ${gt.renewalLoansCount} Ren`,
            title: `New Customer: ${gt.newCustomerLoansCount} • Renewal: ${gt.renewalLoansCount}`,
            badge: `${gt.newCustomerLoansCount + gt.renewalLoansCount} Total`,
            sub: `New ${fmt(gt.newCustomerLoansAmount)} • Renewal ${fmt(gt.renewalLoansAmount)}`,
            icon: UserCheck,
            color: 'blue',
          },
          {
            label: 'Business & Gold Loans',
            val: `${gt.businessLoansCount} BL · ${gt.goldLoansCount} GL`,
            title: `Business Loans: ${gt.businessLoansCount} • Gold Loans: ${gt.goldLoansCount} • Group: ${gt.groupLoansCount}`,
            badge: `${gt.groupLoansCount} Grp`,
            sub: `BL ${fmt(gt.businessLoansAmount)} • GL ${fmt(gt.goldLoansAmount)} • Grp ${gt.groupLoansCount}`,
            icon: Briefcase,
            color: 'gold',
          },
          {
            label: 'Pending Collection',
            val: fmt(gt.pendingCollectionAmount),
            badge: `${gt.pendingCollectionCount} Due`,
            sub: `${gt.activeBranchesCount}/${gt.totalBranchesCount} active branches`,
            icon: AlertTriangle,
            color: 'rose',
          },
        ];
      }
      case 'monthly': {
        const disbTotal = monthlyRows.reduce((a, b) => a + b.totalDisbursedAmount, 0);
        const colTotal = monthlyRows.reduce((a, b) => a + b.totalCollectedAmount, 0);
        const outTotal = monthlyRows.reduce((a, b) => a + b.outstandingBalance, 0);
        return [
          {
            label: 'Total Disbursed',
            val: fmt(disbTotal),
            sub: 'New loan capital',
            icon: IndianRupee,
            color: 'blue',
          },
          {
            label: 'Total Collected',
            val: fmt(colTotal),
            sub: 'Principal & interest',
            icon: IndianRupee,
            color: 'emerald',
          },
          {
            label: 'Outstanding Balance',
            val: fmt(outTotal),
            sub: 'Portfolio balance',
            icon: IndianRupee,
            color: 'rose',
          },
          {
            label: 'Reporting Branches',
            val: monthlyRows.length.toString(),
            sub: 'Active branch networks',
            icon: Building2,
            color: 'amber',
          },
        ];
      }
      case 'pending': {
        const pendingTotal = pendingRows.reduce((a, b) => a + b.pendingAmount, 0);
        return [
          {
            label: 'Pending Overdue',
            val: fmt(pendingTotal),
            sub: 'Recovery required',
            icon: IndianRupee,
            color: 'rose',
          },
          {
            label: 'Pending Accounts',
            val: pendingRows.length.toString(),
            sub: 'Delinquent borrowers',
            icon: AlertTriangle,
            color: 'amber',
          },
          {
            label: 'Field Agents Assigned',
            val: Array.from(new Set(pendingRows.map((p) => p.agentName))).length.toString(),
            sub: 'Recovery personnel',
            icon: Briefcase,
            color: 'blue',
          },
          {
            label: 'Branch Scope',
            val: activeBranch ? activeBranch.name : 'All Branches',
            sub: isBranchFiltered ? `Branch: ${activeBranch?.code}` : 'Consolidated view',
            icon: Building2,
            color: 'amber',
          },
        ];
      }
      case 'outstanding': {
        const totalOut = outstandingRows.reduce((a, b) => a + b.outstandingAmount, 0);
        const totalRep = outstandingRows.reduce((a, b) => a + b.repaidAmount, 0);
        return [
          {
            label: 'Total Outstanding',
            val: fmt(totalOut),
            sub: 'Active portfolio balance',
            icon: IndianRupee,
            color: 'rose',
          },
          {
            label: 'Total Recovered',
            val: fmt(totalRep),
            sub: 'Principal repaid to date',
            icon: IndianRupee,
            color: 'emerald',
          },
          {
            label: 'Loans with Balance',
            val: outstandingRows.length.toString(),
            sub: 'Open loan accounts',
            icon: CreditCard,
            color: 'blue',
          },
          {
            label: 'Branch Scope',
            val: activeBranch ? activeBranch.name : 'All Branches',
            sub: isBranchFiltered ? `Branch: ${activeBranch?.code}` : 'Consolidated view',
            icon: Building2,
            color: 'amber',
          },
        ];
      }
      case 'loan': {
        const totalPrincipal = loanRows.reduce((a, b) => a + b.principalAmount, 0);
        return [
          {
            label: 'Total Portfolio',
            val: fmt(totalPrincipal),
            sub: 'Sanctioned capital',
            icon: IndianRupee,
            color: 'blue',
          },
          {
            label: 'Total Loans',
            val: loanRows.length.toString(),
            sub: 'Disbursed accounts',
            icon: FileText,
            color: 'emerald',
          },
          {
            label: 'Active Loans',
            val: loanRows.filter((l) => l.status.toLowerCase() === 'active').length.toString(),
            sub: 'Servicing loans',
            icon: CheckCircle2,
            color: 'amber',
          },
          {
            label: 'Branch Scope',
            val: activeBranch ? activeBranch.name : 'All Branches',
            sub: isBranchFiltered ? `Branch: ${activeBranch?.code}` : 'Consolidated view',
            icon: Building2,
            color: 'amber',
          },
        ];
      }
      case 'employee':
        return [
          {
            label: 'Total Staff',
            val: employeeRows.length.toString(),
            sub: 'Registered workforce',
            icon: UserCheck,
            color: 'blue',
          },
          {
            label: 'Field Agents',
            val: employeeRows
              .filter(
                (e) =>
                  e.role.toLowerCase().includes('collection') || e.role.toLowerCase().includes('agent')
              )
              .length.toString(),
            sub: 'Field recovery staff',
            icon: Briefcase,
            color: 'emerald',
          },
          {
            label: 'Active Personnel',
            val: employeeRows.filter((e) => e.status.toLowerCase() === 'active').length.toString(),
            sub: 'Current staff',
            icon: CheckCircle2,
            color: 'amber',
          },
          {
            label: 'Branch Scope',
            val: activeBranch ? activeBranch.name : 'All Branches',
            sub: isBranchFiltered ? `Branch: ${activeBranch?.code}` : 'Consolidated view',
            icon: Building2,
            color: 'amber',
          },
        ];
      case 'attendance': {
        const {
          recordedDays,
          totalRows,
          presentCount,
          lateAbsentCount,
          unpunchedAbsentCount,
          totalAbsentCount,
        } = attReport.totals;
        const presentRate =
          totalRows > 0 ? Math.round((presentCount / totalRows) * 100) : 0;
        return [
          {
            label: 'Recorded Days',
            val: `${recordedDays} Days`,
            sub: `${attReport.periodLabel} • ${totalRows} entries`,
            icon: Calendar,
            color: 'blue',
          },
          {
            label: 'Present (On Time)',
            val: presentCount.toString(),
            sub: `Punched <= 9:30 AM (${presentRate}%)`,
            icon: CheckCircle2,
            color: 'emerald',
          },
          {
            label: 'Late Punch (Absent)',
            val: lateAbsentCount.toString(),
            sub: 'After 9:30 AM cutoff',
            icon: Clock,
            color: 'amber',
          },
          {
            label: 'Absent (No Punch)',
            val: unpunchedAbsentCount.toString(),
            sub: `Total Absent: ${totalAbsentCount}`,
            icon: AlertTriangle,
            color: 'rose',
          },
        ];
      }
      case 'branch': {
        if (branchViewMode === 'calendar' || branchViewMode === 'register') {
          const bt = branchCalendar.totals;
          return [
            {
              label: 'Month Collections',
              val: fmt(bt.collectionsAmount),
              sub: `${bt.collectionsCount} receipts (${branchCalendar.monthLabel})`,
              icon: Wallet,
              color: 'emerald',
            },
            {
              label: 'Month Pending',
              val: fmt(bt.pendingAmount),
              sub: `${bt.pendingCount} pending accounts`,
              icon: AlertTriangle,
              color: 'rose',
            },
            {
              label: 'New Loans (All Verticals)',
              val: `${bt.totalNewLoansCount} Loans`,
              sub: `${fmt(bt.totalNewLoansAmount)} (G:${bt.newGroupLoansCount} • GL:${bt.goldLoansCount} • BL:${bt.businessLoansCount})`,
              icon: Briefcase,
              color: 'blue',
            },
            {
              label: 'Active EOD Days',
              val: `${branchCalendar.activeDays} / ${branchCalendar.daysInMonth}`,
              sub: `Selected: ${selectedDayBranchReport.dateDisplay}`,
              icon: Calendar,
              color: 'gold',
            },
          ];
        }

        const totalCount = branchRows.length;
        const totalStaff = branchRows.reduce((a, b) => a + b.totalEmployees, 0);
        const totalCustomers = branchRows.reduce((a, b) => a + (b.totalCustomers || 0), 0);
        const totalFDPortfolio = branchRows.reduce((a, b) => a + (b.totalFDValue || 0), 0);
        const totalBranchCollections = branchRows.reduce((a, b) => a + (b.totalCollections || 0), 0);
        const totalBranchArrears = branchRows.reduce((a, b) => a + (b.pendingCollections || 0), 0);
        const currentBranch = activeBranch || (branchRows[0] ? {
          name: branchRows[0].name,
          code: branchRows[0].code,
          city: branchRows[0].city,
          status: branchRows[0].status,
        } : null);

        if (isBranchManagerRole) {
          return [
            {
              label: totalCount <= 1 ? 'Branch Office' : 'Branch Offices',
              val: currentBranch ? currentBranch.name : `${totalCount} Branches`,
              sub: currentBranch ? `Branch Code: ${currentBranch.code} • ${currentBranch.city}` : 'Operational center',
              icon: Building2,
              color: 'blue',
            },
            {
              label: 'Collection Amount',
              val: fmt(totalBranchCollections),
              sub: `${branchCollectionsList.length} collection receipts`,
              icon: Wallet,
              color: 'emerald',
            },
            {
              label: 'Arrear / Pending Amount',
              val: fmt(totalBranchArrears),
              sub: `${branchArrearsList.length} pending accounts`,
              icon: AlertTriangle,
              color: 'rose',
            },
            {
              label: 'Branch Staff & Customers',
              val: `${totalStaff} Staff • ${totalCustomers} Cust`,
              sub: totalStaff > 0 ? 'Stationed workforce & borrowers' : 'Active branch summary',
              icon: Users,
              color: 'gold',
            },
          ];
        }

        if (isBranchScopedUser || isBranchFiltered) {
          return [
            {
              label: 'Branch Office',
              val: currentBranch ? currentBranch.name : 'Main Branch',
              sub: currentBranch ? `Branch Code: ${currentBranch.code} • ${currentBranch.city}` : 'Operational center',
              icon: Building2,
              color: 'blue',
            },
            {
              label: 'Total Staff',
              val: totalStaff.toString(),
              sub: totalStaff > 0 ? 'Stationed workforce' : 'No staff assigned',
              icon: Users,
              color: 'emerald',
            },
            {
              label: 'Total Customers',
              val: totalCustomers.toString(),
              sub: 'Registered branch customers',
              icon: UserCheck,
              color: 'amber',
            },
            {
              label: 'Total FD Portfolio',
              val: fmt(totalFDPortfolio),
              sub: 'Active branch deposits',
              icon: ShieldCheck,
              color: 'gold',
            },
          ];
        }

        return [
          {
            label: 'Branch Offices',
            val: totalCount.toString(),
            sub: 'Operational centers',
            icon: Building2,
            color: 'blue',
          },
          {
            label: 'Total Staff',
            val: totalStaff.toString(),
            sub: totalStaff > 0 ? 'Consolidated workforce' : 'No staff assigned',
            icon: Users,
            color: 'emerald',
          },
          {
            label: 'Total Customers',
            val: totalCustomers.toString(),
            sub: 'Across registered branches',
            icon: UserCheck,
            color: 'amber',
          },
          {
            label: 'Total FD Portfolio',
            val: fmt(totalFDPortfolio),
            sub: `${totalCount} verified branch locations`,
            icon: ShieldCheck,
            color: 'gold',
          },
        ];
      }
      default:
        return [];
    }
  }, [
    reportKey,
    customerRows,
    collectionReport,
    advanceReport,
    dailyOverallReport,
    dailyOpReport,
    monthlyRows,
    pendingRows,
    outstandingRows,
    loanRows,
    employeeRows,
    attReport,
    branchRows,
    branchCollectionsList.length,
    branchArrearsList.length,
    branchViewMode,
    branchCalendar,
    selectedDayBranchReport,
    activeBranch,
    isBranchFiltered,
    isBranchManagerRole,
    isBranchScopedUser,
    effectiveBranchId,
  ]);

  const buildBranchDayPDFOptions = (dayReport: DailyBranchEODReport): PDFReportOptions => {
    const branchText = activeBranch ? activeBranch.name : 'All Branches';
    return buildBranchReportPDFOptions({
      title: `Daily Branch EOD Report - ${dayReport.dateDisplay}`,
      subtitle: isBranchManagerRole
        ? `${branchText} (${dayReport.dateDisplay}, ${dayReport.dayOfWeek}) • Collection Amount & Arrear Amount`
        : `${branchText} (${dayReport.dateDisplay}, ${dayReport.dayOfWeek}) • Collection Amount, Arrear Amount & Multi-Vertical Loans`,
      branchText,
      viewMode: 'calendar',
      selectedDate: dayReport.rawDate,
      branchRows,
      loanPortfolio: isBranchManagerRole ? null : branchLoanPortfolio,
      calendar: branchCalendar,
      dayReport,
      branchCollections: branchCollectionsList,
      branchArrears: branchArrearsList,
      excludeBranchPortfolio: isBranchManagerRole,
      fileName: `GLF_Daily_Branch_EOD_${dayReport.rawDate}.pdf`,
    });
  };

  const handlePreviewDayBranchPDF = async () => {
    const url = await generateReportPDFBlobUrl(buildBranchDayPDFOptions(selectedDayBranchReport));
    setPreviewBlobUrl(url);
    setIsPreviewOpen(true);
  };

  const handleDownloadDayBranchPDF = async () => {
    await generateReportPDF(buildBranchDayPDFOptions(selectedDayBranchReport));
  };

  // Helper to construct PDF options dynamically for current active report
  const buildPDFOptions = (): PDFReportOptions => {
    const branchText = activeBranch ? activeBranch.name : 'All Branches';
    let headers: string[] = [];
    let rows: (string | number)[][] = [];
    let summaryItems: { label: string; value: string }[] = [];

    switch (reportKey) {
      case 'customer':
        headers = ['Customer Name', 'Customer ID', 'Group Name', 'Phone', 'Branch', 'Status'];
        rows = customerRows.map((c) => [c.name, c.id, c.groupName, c.phone, c.branchName, c.status]);
        summaryItems = [{ label: 'Total Customers', value: customerRows.length.toString() }];
        break;

      case 'collection': {
        const periodTag =
          colMode === 'month'
            ? colMonth
            : colMode === 'date'
            ? colDate
            : colMode === 'all'
            ? 'all'
            : getTodayStr();
        return buildCollectionReportPDFOptions({
          title: meta.title,
          branchText,
          periodTag,
          viewMode: colViewMode,
          collectorFilter: colCollectorFilter,
          groupFilter: colGroupFilter,
          todayPulse,
          report: collectionReport,
          ledgerRows: filteredCollectionRows,
          dailySummaries: filteredDailyCollectionSummaries,
          groupSummaries: filteredGroupSummaries,
          collectorSummaries: filteredCollectorSummaries,
        });
      }

      case 'advance': {
        const periodTag =
          advMode === 'month'
            ? advMonth
            : advMode === 'date'
            ? advDate
            : advMode === 'today'
            ? getTodayStr()
            : 'all';
        return buildAdvanceReportPDFOptions({
          title: meta.title,
          branchText,
          periodTag,
          viewMode: advViewMode,
          collectorFilter: advCollectorFilter,
          groupFilter: advGroupFilter,
          todayPulse,
          report: advanceReport,
          ledgerRows: filteredAdvanceRows,
          collectorSummaries: filteredAdvanceCollectorSummaries,
          memberSummaries: filteredAdvanceMemberSummaries,
        });
      }

      case 'daily': {
        const periodTag =
          dailyOpMode === 'month'
            ? dailyOpMonth
            : dailyOpMode === 'date'
            ? dailyOpDate
            : dailyOpMode === 'all'
            ? 'all'
            : getTodayStr();

        if (dailyOpViewMode === 'branch_overall') {
          const gt = dailyOverallFilteredTotal;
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
            ...filteredDailyOverallBranches.map((b) => [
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
            subtitle: `All-Branch Combined & Branch-Wise Operational Statement (${dailyOverallReport.periodLabel}) — Collections, Pending, New vs Renewal, Business & Gold Loans`,
            startDate: dailyOverallReport.startDateLabel || dailyOverallReport.asOfDateDisplay,
            endDate: dailyOverallReport.endDateLabel || dailyOverallReport.asOfDateDisplay,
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
            fileName: `GLF_Daily_Overall_Report_${periodTag}.pdf`,
          };
        }

        if (dailyOpViewMode === 'daily_summary') {
          headers = [
            'Date',
            'Collections',
            'Loans Disbursed',
            'Pending / NC',
            'Fixed Deposits',
            'Closings',
            'Total Activities',
          ];
          rows = filteredDailyOpSummaries.map((d) => [
            `${d.dateDisplay} (${d.dayOfWeek})`,
            `${fmt(d.collectionsAmount)} (${d.collectionsCount})`,
            `${fmt(d.disbursedAmount)} (${d.disbursedCount})`,
            `${fmt(d.pendingAmount)} (${d.pendingCount})`,
            `${fmt(d.fdAmount)} (${d.fdCount})`,
            d.closingsCount.toString(),
            d.totalEvents.toString(),
          ]);
          summaryItems = [
            { label: 'Recorded Days', value: filteredDailyOpSummaries.length.toString() },
            { label: 'Collections', value: fmt(dailyOpReport.totals.collectionsAmount) },
            { label: 'Loans Disbursed', value: fmt(dailyOpReport.totals.disbursedAmount) },
            { label: 'Pending / NC', value: fmt(dailyOpReport.totals.pendingAmount) },
          ];
          return {
            title: meta.title,
            subtitle: `Date-wise operational summary (${dailyOpReport.periodLabel}) • Excludes Attendance`,
            startDate: dailyOpReport.startDateLabel,
            endDate: dailyOpReport.endDateLabel,
            branch: branchText,
            headers,
            rows,
            summaryItems,
            orientation: 'landscape',
            columnStyles: {
              0: { cellWidth: 38 },
              1: { cellWidth: 42 },
              2: { cellWidth: 42 },
              3: { cellWidth: 40 },
              4: { cellWidth: 42 },
              5: { cellWidth: 30 },
              6: { cellWidth: 34 },
            },
            fileName: `GLF_Daily_Summary_Report_${periodTag}.pdf`,
          };
        }

        const colSum = filteredDailyOpRows
          .filter((r) => r.category === 'collection')
          .reduce((s, r) => s + r.amount, 0);
        const disbSum = filteredDailyOpRows
          .filter((r) => r.category === 'loan')
          .reduce((s, r) => s + r.amount, 0);
        const pendSum = filteredDailyOpRows
          .filter((r) => r.category === 'pending')
          .reduce((s, r) => s + r.amount, 0);

        headers = [
          'Date & Time',
          'Activity Type',
          'Reference / ID',
          'Party / Customer',
          'Amount',
          'Handled By',
          'Branch',
          'Status',
        ];
        rows = filteredDailyOpRows.map((d) => [
          `${d.dateDisplay} (${d.dayOfWeek}) • ${d.time}`,
          d.activityType,
          d.reference,
          `${d.party} (${d.subDetail})`,
          d.amount > 0 ? fmt(d.amount) : '-',
          d.handledBy,
          d.branchName,
          d.status,
        ]);
        summaryItems = [
          { label: 'Operational Events', value: filteredDailyOpRows.length.toString() },
          { label: 'Collections', value: fmt(colSum) },
          { label: 'Loans Disbursed', value: fmt(disbSum) },
          { label: 'Pending / NC', value: fmt(pendSum) },
        ];
        return {
          title: meta.title,
          subtitle: `${meta.title} (${dailyOpReport.periodLabel}) • Operational Activity Ledger (Excludes Attendance)`,
          startDate: dailyOpReport.startDateLabel,
          endDate: dailyOpReport.endDateLabel,
          branch: branchText,
          headers,
          rows,
          summaryItems,
          orientation: 'landscape',
          columnStyles: {
            0: { cellWidth: 34 },
            1: { cellWidth: 34 },
            2: { cellWidth: 30 },
            3: { cellWidth: 56 },
            4: { cellWidth: 26 },
            5: { cellWidth: 30 },
            6: { cellWidth: 32 },
            7: { cellWidth: 24 },
          },
          fileName: `GLF_Daily_Report_${periodTag}.pdf`,
        };
      }

      case 'monthly': {
        headers = [
          'Branch Name',
          'Active Borrowers',
          'Loans Disbursed',
          'Disbursed Amount',
          'Collected Amount',
          'Outstanding Balance',
        ];
        rows = monthlyRows.map((m) => [
          m.branchName,
          m.activeBorrowers.toString(),
          m.loansDisbursedCount.toString(),
          fmt(m.totalDisbursedAmount),
          fmt(m.totalCollectedAmount),
          fmt(m.outstandingBalance),
        ]);
        const colTotal = monthlyRows.reduce((a, b) => a + b.totalCollectedAmount, 0);
        const disbTotal = monthlyRows.reduce((a, b) => a + b.totalDisbursedAmount, 0);
        const outTotal = monthlyRows.reduce((a, b) => a + b.outstandingBalance, 0);
        summaryItems = [
          { label: 'Total Disbursed', value: fmt(disbTotal) },
          { label: 'Total Collected', value: fmt(colTotal) },
          { label: 'Total Outstanding', value: fmt(outTotal) },
        ];
        break;
      }

      case 'pending': {
        headers = [
          'Collection ID',
          'Customer Name',
          'Loan ID',
          'Due Amount',
          'Pending Amount',
          'NC Code / Reason',
          'Agent',
          'Branch',
        ];
        rows = pendingRows.map((p) => [
          p.id,
          p.customerName,
          p.loanId,
          fmt(p.dueAmount),
          fmt(p.pendingAmount),
          p.ncReasonCode,
          p.agentName,
          p.branchName,
        ]);
        const totalPending = pendingRows.reduce((a, b) => a + b.pendingAmount, 0);
        summaryItems = [
          { label: 'Pending Accounts', value: pendingRows.length.toString() },
          { label: 'Total Overdue Amount', value: fmt(totalPending) },
        ];
        break;
      }

      case 'outstanding': {
        headers = [
          'Loan ID',
          'Customer Name',
          'Plan Name',
          'Sanctioned Amount',
          'Repaid Amount',
          'Outstanding Balance',
          'Status',
          'Branch',
        ];
        rows = outstandingRows.map((o) => [
          o.loanId,
          o.customerName,
          o.planName,
          fmt(o.sanctionedAmount),
          fmt(o.repaidAmount),
          fmt(o.outstandingAmount),
          o.status,
          o.branchName,
        ]);
        const totalBal = outstandingRows.reduce((a, b) => a + b.outstandingAmount, 0);
        summaryItems = [
          { label: 'Loans with Balance', value: outstandingRows.length.toString() },
          { label: 'Total Outstanding Balance', value: fmt(totalBal) },
        ];
        break;
      }

      case 'loan': {
        headers = [
          'Loan ID',
          'Customer Name',
          'Plan Name',
          'Principal Amount',
          'Outstanding Amount',
          'Status',
          'Branch',
        ];
        rows = loanRows.map((l) => [
          l.id,
          l.customerName,
          l.planName,
          fmt(l.principalAmount),
          fmt(l.outstandingAmount),
          l.status,
          l.branchName,
        ]);
        const totalPortfolio = loanRows.reduce((a, b) => a + b.principalAmount, 0);
        summaryItems = [
          { label: 'Total Loans', value: loanRows.length.toString() },
          { label: 'Total Portfolio Principal', value: fmt(totalPortfolio) },
        ];
        break;
      }

      case 'employee':
        headers = ['Employee ID', 'Employee Name', 'Role', 'Branch Assignment', 'Status'];
        rows = employeeRows.map((e) => [e.id, e.name, e.role, e.branchName, e.status]);
        summaryItems = [{ label: 'Total Employees', value: employeeRows.length.toString() }];
        break;

      case 'attendance': {
        const periodTag =
          attMode === 'month'
            ? attMonth
            : attMode === 'date'
            ? attDate
            : getTodayStr();
        const fileName = `GLF_Attendance_Report_${periodTag}.pdf`;

        if (attViewMode === 'summary') {
          headers = [
            'Employee ID',
            'Employee Name',
            'Role',
            'Branch',
            'Present Days',
            'Late (Absent)',
            'Total Absent',
            'Attendance %',
            'Dates Present',
          ];
          rows = filteredAttSummary.map((s) => [
            s.employeeId,
            s.employeeName,
            s.role,
            s.branchName,
            `${s.presentDays}/${s.totalRecordedDays}`,
            s.lateAbsentDays.toString(),
            s.absentDays.toString(),
            `${s.attendanceRate}%`,
            s.presentDates
              .map((raw) => formatAttendanceDateDisplay(raw).dateDisplay.slice(0, 6))
              .join(', ') || 'None',
          ]);
          summaryItems = [
            { label: 'Recorded Days', value: attReport.totals.recordedDays.toString() },
            { label: 'Staff Roster', value: filteredAttSummary.length.toString() },
            { label: 'Present Punches', value: attReport.totals.presentCount.toString() },
            { label: 'Total Absent', value: attReport.totals.totalAbsentCount.toString() },
          ];
          return {
            title: meta.title,
            subtitle: `${meta.title} (${attReport.periodLabel}) • Month-End Staff Summary`,
            startDate: attReport.startDateLabel,
            endDate: attReport.endDateLabel,
            branch: branchText,
            headers,
            rows,
            summaryItems,
            orientation: 'landscape',
            columnStyles: {
              0: { cellWidth: 28 },
              1: { cellWidth: 32 },
              2: { cellWidth: 28 },
              3: { cellWidth: 34 },
              4: { cellWidth: 20 },
              5: { cellWidth: 20 },
              6: { cellWidth: 20 },
              7: { cellWidth: 20 },
              8: { cellWidth: 66 },
            },
            fileName,
          };
        }

        const uniqueDays = new Set(filteredAttRows.map((d) => d.rawDate)).size;
        const presentFiltered = filteredAttRows.filter((d) => d.status === 'Present').length;
        const lateFiltered = filteredAttRows.filter(
          (d) => d.status === 'Absent (Late Punch)'
        ).length;
        const absentFiltered = filteredAttRows.filter((d) => d.baseStatus === 'Absent').length;

        headers = [
          'Date',
          'Employee ID',
          'Employee Name',
          'Role',
          'Branch',
          'Punch In',
          'Punch Out',
          'Status',
        ];
        rows = filteredAttRows.map((d) => [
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
          { label: 'Recorded Days', value: uniqueDays.toString() },
          { label: 'Present (On Time)', value: presentFiltered.toString() },
          { label: 'Late Punch (Absent)', value: lateFiltered.toString() },
          { label: 'Total Absent', value: absentFiltered.toString() },
        ];
        return {
          title: meta.title,
          subtitle: `${meta.title} (${attReport.periodLabel}) • Date-Wise Register`,
          startDate: attReport.startDateLabel,
          endDate: attReport.endDateLabel,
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
          fileName,
        };
      }

      case 'branch': {
        return buildBranchReportPDFOptions({
          title:
            branchViewMode === 'calendar'
              ? `Daily Branch EOD Report - ${selectedDayBranchReport.dateDisplay}`
              : branchViewMode === 'register'
              ? `Monthly Branch EOD Register - ${branchCalendar.monthLabel}`
              : meta.title,
          subtitle: isBranchManagerRole
            ? `${branchText} • Collection Amount & Arrear Amount Statement`
            : `${branchText} • Collection Amount, Arrear Amount & Multi-Vertical Portfolio Statement`,
          branchText,
          viewMode: branchViewMode,
          selectedDate: selectedBranchDate,
          branchRows: filteredBranchRows.length > 0 ? filteredBranchRows : branchRows,
          loanPortfolio: isBranchManagerRole ? null : branchLoanPortfolio,
          calendar: branchCalendar,
          dayReport: selectedDayBranchReport,
          branchCollections: branchCollectionsList,
          branchArrears: branchArrearsList,
          excludeBranchPortfolio: isBranchManagerRole,
          fileName:
            branchViewMode === 'calendar'
              ? `GLF_Daily_Branch_EOD_${selectedDayBranchReport.rawDate}.pdf`
              : branchViewMode === 'register'
              ? `GLF_Monthly_Branch_EOD_${branchCalendar.monthStr}.pdf`
              : `GLF_Branch_Report_${getTodayStr()}.pdf`,
        });
      }
    }

    const todayDisplay = formatAttendanceDateDisplay(getTodayStr()).dateDisplay;
    return {
      title: meta.title,
      subtitle: meta.description,
      startDate: `As of Today (${todayDisplay})`,
      endDate: `As of Today (${todayDisplay})`,
      branch: branchText,
      headers,
      rows,
      summaryItems,
      fileName: `GLF_${meta.title.replace(/\s+/g, '_')}_${getTodayStr()}.pdf`,
    };
  };

  const handleDownloadPDF = async () => {
    const opts = buildPDFOptions();
    await generateReportPDF(opts);
  };

  const handlePreviewPDF = async () => {
    const opts = buildPDFOptions();
    const url = await generateReportPDFBlobUrl(opts);
    if (previewBlobUrl) {
      URL.revokeObjectURL(previewBlobUrl);
    }
    setPreviewBlobUrl(url);
    setIsPreviewOpen(true);
  };

  const handleClosePreview = () => {
    setIsPreviewOpen(false);
    if (previewBlobUrl) {
      URL.revokeObjectURL(previewBlobUrl);
      setPreviewBlobUrl(null);
    }
  };

  const displayedRecordCount = (() => {
    switch (reportKey) {
      case 'customer':
        return filteredCustomerRows.length;
      case 'collection':
        return colViewMode === 'daily_totals'
          ? filteredDailyCollectionSummaries.length
          : colViewMode === 'group_collector'
            ? filteredGroupSummaries.length
            : filteredCollectionRows.length;
      case 'advance':
        return advViewMode === 'collector_member'
          ? filteredAdvanceCollectorSummaries.length
          : filteredAdvanceRows.length;
      case 'daily':
        return dailyOpViewMode === 'branch_overall'
          ? filteredDailyOverallBranches.length
          : dailyOpViewMode === 'daily_summary'
            ? filteredDailyOpSummaries.length
            : filteredDailyOpRows.length;
      case 'monthly':
        return filteredMonthlyRows.length;
      case 'pending':
        return filteredPendingRows.length;
      case 'outstanding':
        return filteredOutstandingRows.length;
      case 'loan':
        return filteredLoanRows.length;
      case 'employee':
        return filteredEmployeeRows.length;
      case 'attendance':
        return attViewMode === 'summary' ? filteredAttSummary.length : filteredAttRows.length;
      case 'branch':
        return branchViewMode === 'overview'
          ? filteredBranchRows.length
          : branchViewMode === 'register'
            ? branchCalendar.days.filter(
                (d) => d.hasActivity || d.isToday || d.rawDate === selectedBranchDate
              ).length
            : selectedDayBranchReport.branchRows.length;
      default:
        return 0;
    }
  })();

  const handleActiveSync = () => {
    if (reportKey === 'collection' || reportKey === 'advance') return handleSyncCollections();
    if (reportKey === 'daily') return handleSyncDailyOps();
    if (reportKey === 'attendance') return handleSyncAttendance();
    if (reportKey === 'branch') return handleSyncBranches();
    return handleSyncGeneralReport();
  };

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
          <Link to="/reports/all" className="hover:text-[#0B1F3A] transition-colors">
            Reports
          </Link>
          <ChevronRight size={12} className="text-slate-400" />
          <span className="font-semibold text-[#0B1F3A]">{meta.title}</span>
        </nav>

        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="flex items-start gap-3.5 min-w-0">
            <div className="w-11 h-11 rounded-2xl bg-[#0B1F3A] border border-[#D4AF37]/40 flex items-center justify-center text-[#D4AF37] shrink-0 shadow-xs mt-0.5">
              <Icon size={20} />
            </div>
            <div className="min-w-0">
              <h1 className="font-display font-bold text-xl sm:text-2xl text-[#0B1F3A] tracking-tight leading-tight">
                {meta.title}
              </h1>
              <p className="text-slate-500 text-xs sm:text-[13px] mt-0.5 leading-relaxed max-w-3xl">
                {meta.description}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0 self-start lg:self-auto">
            <button
              type="button"
              onClick={handlePreviewPDF}
              className="h-10 px-4 rounded-xl bg-white hover:bg-[#FAF8F3] text-[#0B1F3A] font-semibold text-xs border border-slate-200/90 hover:border-[#D4AF37]/60 shadow-2xs inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap transition-all"
            >
              <Eye size={14} className="text-[#9A7209]" />
              <span>Preview PDF</span>
            </button>
            <button
              type="button"
              onClick={handleDownloadPDF}
              className="h-10 px-4 rounded-xl bg-gradient-to-b from-[#E5C158] to-[#C9A227] hover:from-[#ECCB69] hover:to-[#D4AF37] text-[#0B1F3A] font-semibold text-xs shadow-sm inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap transition-all"
            >
              <Download size={14} />
              <span>Download PDF</span>
            </button>
            <Link
              to="/reports/all"
              className="h-10 px-4 rounded-xl bg-white hover:bg-slate-50 text-[#0B1F3A] font-semibold text-xs border border-slate-200/90 shadow-2xs inline-flex items-center gap-1.5 whitespace-nowrap transition-all"
            >
              <ArrowLeft size={14} />
              <span>All Reports</span>
            </Link>
          </div>
        </div>
      </div>

      {/* ── 1. REPORT CATEGORIES & STRUCTURED CONTROL BAR ── */}
      <div className="bg-white rounded-2xl border border-slate-200/90 p-4 shadow-[0_1px_4px_rgba(11,31,58,0.04)] space-y-3.5">
        {/* Row 0: Zero-Scrollbar Report Switcher */}
        <div className="flex items-center gap-1.5 overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
          {visibleReportTabs.map((tab) => {
            const TabIcon = tab.icon;
            const isActive = reportKey === tab.key;
            return (
              <button
                key={tab.key}
                type="button"
                title={tab.fullLabel}
                onClick={() => {
                  setSearchQuery('');
                  navigate(`/reports/${tab.key}`);
                }}
                className={`h-9 px-3 rounded-xl text-xs font-semibold whitespace-nowrap inline-flex items-center gap-1.5 shrink-0 transition-all cursor-pointer ${
                  isActive
                    ? 'bg-[#0B1F3A] text-white shadow-xs'
                    : 'bg-slate-50/80 hover:bg-slate-100 text-slate-600 hover:text-[#0B1F3A] border border-slate-200/80'
                }`}
              >
                <TabIcon size={13} className={isActive ? 'text-[#D4AF37]' : 'text-slate-400'} />
                <span>{tab.label}</span>
              </button>
            );
          })}
        </div>

        {/* Row 1: Branch Context + Search + Unified Sync Live */}
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3 pt-3 border-t border-slate-100">
          <div className="flex items-center gap-2.5 flex-wrap">
            <div className="flex items-center gap-1.5">
              <Filter size={14} className="text-[#9A7209]" />
              <span className="text-[10.5px] font-bold text-[#0B1F3A] uppercase tracking-[0.07em] whitespace-nowrap">
                Branch Context:
              </span>
            </div>

            {isBranchScopedUser ? (
              <div className="inline-flex items-center gap-2 h-9 px-3.5 rounded-xl bg-slate-50 border border-[#E6D5A7] text-xs font-bold text-[#0B1F3A]">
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
              <>
                <div className="relative min-w-[230px] sm:min-w-[260px]">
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
                    className="w-full h-9 appearance-none pl-3.5 pr-9 rounded-xl bg-slate-50/70 hover:bg-slate-100 border border-slate-200/90 focus:border-[#D4AF37] text-xs font-semibold text-[#0B1F3A] transition-all cursor-pointer focus:outline-none"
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
                  <div className="inline-flex items-center gap-1.5 h-9 px-3 rounded-xl bg-[#FAF8F3] border border-[#E6D5A7] text-[#7A5A0B] text-xs font-semibold">
                    <span className="w-1.5 h-1.5 rounded-full bg-[#D4AF37]" />
                    <span>{activeBranch.name}</span>
                    <button
                      type="button"
                      onClick={() => setSelectedBranchId(null)}
                      className="p-0.5 rounded hover:bg-[#E6D5A7]/50 text-[#7A5A0B] transition-colors cursor-pointer"
                      title="Clear branch filter"
                    >
                      <X size={12} />
                    </button>
                  </div>
                )}
              </>
            )}
          </div>

          <div className="flex items-center gap-2.5 flex-wrap sm:flex-nowrap">
            <div className="relative flex-1 min-w-[220px] sm:w-64">
              <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-[#9A7209] pointer-events-none" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder={`Search in ${meta.title}...`}
                className="w-full h-9 pl-9 pr-8 rounded-xl bg-slate-50/70 border border-slate-200/90 hover:border-slate-300 focus:border-[#D4AF37] focus:bg-white focus:ring-2 focus:ring-[#D4AF37]/15 text-xs text-[#0B1F3A] focus:outline-none transition-all placeholder:text-slate-400 font-medium"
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

            <button
              type="button"
              onClick={handleActiveSync}
              disabled={isSyncing}
              className="h-9 px-3.5 rounded-xl bg-[#0B1F3A] hover:bg-[#15345E] text-white text-xs font-semibold inline-flex items-center gap-1.5 transition-colors cursor-pointer disabled:opacity-60 whitespace-nowrap shrink-0"
              title="Sync latest live records from Supabase"
            >
              <RefreshCw size={13} className={isSyncing ? 'animate-spin text-[#D4AF37]' : 'text-[#D4AF37]'} />
              <span>{isSyncing ? 'Syncing...' : 'Sync Live'}</span>
            </button>
          </div>
        </div>

        {/* Row 2: Report-Specific Period & View Controls */}
        {(reportKey === 'collection' ||
          reportKey === 'advance' ||
          reportKey === 'daily' ||
          reportKey === 'attendance' ||
          reportKey === 'branch') && (
          <div className="pt-3 border-t border-slate-100 flex flex-wrap items-center justify-between gap-2.5">
            {reportKey === 'advance' && (
              <>
                <div className="flex items-center gap-2 flex-wrap">
                  <div className="inline-flex items-center rounded-xl bg-slate-100 p-0.5 border border-slate-200/80">
                    {(
                      [
                        { id: 'all', label: 'All-Time' },
                        { id: 'month', label: 'Month Register' },
                        { id: 'today', label: 'Today' },
                        { id: 'yesterday', label: 'Yesterday' },
                        { id: 'date', label: 'Specific Date' },
                      ] as const
                    ).map((opt) => (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => setAdvMode(opt.id)}
                        className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold transition-all cursor-pointer ${
                          advMode === opt.id
                            ? 'bg-[#0B1F3A] text-white shadow-2xs'
                            : 'text-slate-600 hover:text-[#0B1F3A]'
                        }`}
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>

                  {advMode === 'month' && (
                    <input
                      type="month"
                      value={advMonth}
                      onChange={(e) => {
                        if (e.target.value) setAdvMonth(e.target.value);
                      }}
                      className="h-8 px-3 rounded-xl bg-slate-50 border border-slate-200/90 focus:border-[#D4AF37] text-xs font-manrope font-semibold text-[#0B1F3A] focus:outline-none tabular-nums"
                      aria-label="Select advance collection month"
                    />
                  )}

                  {advMode === 'date' && (
                    <input
                      type="date"
                      value={advDate}
                      onChange={(e) => {
                        if (e.target.value) setAdvDate(e.target.value);
                      }}
                      className="h-8 px-3 rounded-xl bg-slate-50 border border-slate-200/90 focus:border-[#D4AF37] text-xs font-manrope font-semibold text-[#0B1F3A] focus:outline-none tabular-nums"
                      aria-label="Select advance collection date"
                    />
                  )}

                  <select
                    value={advGroupFilter}
                    onChange={(e) => setAdvGroupFilter(e.target.value)}
                    className="h-8 px-3 rounded-xl bg-slate-50 border border-slate-200/90 focus:border-[#D4AF37] text-xs font-semibold text-[#0B1F3A] focus:outline-none cursor-pointer max-w-[190px]"
                    aria-label="Filter advance group"
                  >
                    <option value="all">All Groups</option>
                    {advanceReport.availableGroups.map((g) => (
                      <option key={g} value={g}>
                        {g}
                      </option>
                    ))}
                  </select>

                  <select
                    value={advCollectorFilter}
                    onChange={(e) => setAdvCollectorFilter(e.target.value)}
                    className="h-8 px-3 rounded-xl bg-slate-50 border border-slate-200/90 focus:border-[#D4AF37] text-xs font-semibold text-[#0B1F3A] focus:outline-none cursor-pointer max-w-[190px]"
                    aria-label="Filter advance collector"
                  >
                    <option value="all">All Collectors</option>
                    {advanceReport.availableCollectors.map((c) => (
                      <option key={c} value={c}>
                        {c}
                      </option>
                    ))}
                  </select>

                  <button
                    type="button"
                    onClick={() => setAdvSortOrder((prev) => (prev === 'asc' ? 'desc' : 'asc'))}
                    className="h-8 inline-flex items-center gap-1.5 px-3 rounded-xl bg-slate-50 hover:bg-slate-100 border border-slate-200/90 text-xs font-semibold text-[#0B1F3A] transition-all cursor-pointer"
                    title="Toggle chronological date sort order"
                  >
                    <ArrowUpDown size={12.5} className="text-[#9A7209]" />
                    <span>{advSortOrder === 'asc' ? 'Date: 1st → End' : 'Date: Latest First'}</span>
                  </button>
                </div>

                <div className="inline-flex items-center rounded-xl bg-slate-100 p-0.5 border border-slate-200/80">
                  <button
                    type="button"
                    onClick={() => setAdvViewMode('ledger')}
                    className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold transition-all cursor-pointer ${
                      advViewMode === 'ledger'
                        ? 'bg-[#0B1F3A] text-[#F5D061] shadow-2xs'
                        : 'text-slate-600 hover:text-[#0B1F3A]'
                    }`}
                  >
                    Advance Ledger (Date &amp; Time)
                  </button>
                  <button
                    type="button"
                    onClick={() => setAdvViewMode('collector_member')}
                    className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold transition-all cursor-pointer ${
                      advViewMode === 'collector_member'
                        ? 'bg-[#0B1F3A] text-[#F5D061] shadow-2xs'
                        : 'text-slate-600 hover:text-[#0B1F3A]'
                    }`}
                  >
                    Collector &amp; Member Totals
                  </button>
                </div>
              </>
            )}

            {reportKey === 'collection' && (
              <>
                <div className="flex items-center gap-2 flex-wrap">
                  <div className="inline-flex items-center rounded-xl bg-slate-100 p-0.5 border border-slate-200/80">
                    {(
                      [
                        { id: 'month', label: 'Month Register' },
                        { id: 'today', label: 'Today' },
                        { id: 'yesterday', label: 'Yesterday' },
                        { id: 'date', label: 'Specific Date' },
                        { id: 'all', label: 'All-Time' },
                      ] as const
                    ).map((opt) => (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => setColMode(opt.id)}
                        className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold transition-all cursor-pointer ${
                          colMode === opt.id
                            ? 'bg-[#0B1F3A] text-white shadow-2xs'
                            : 'text-slate-600 hover:text-[#0B1F3A]'
                        }`}
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>

                  {colMode === 'month' && (
                    <input
                      type="month"
                      value={colMonth}
                      onChange={(e) => {
                        if (e.target.value) setColMonth(e.target.value);
                      }}
                      className="h-8 px-3 rounded-xl bg-slate-50 border border-slate-200/90 focus:border-[#D4AF37] text-xs font-manrope font-semibold text-[#0B1F3A] focus:outline-none tabular-nums"
                      aria-label="Select collection month"
                    />
                  )}

                  {colMode === 'date' && (
                    <input
                      type="date"
                      value={colDate}
                      onChange={(e) => {
                        if (e.target.value) setColDate(e.target.value);
                      }}
                      className="h-8 px-3 rounded-xl bg-slate-50 border border-slate-200/90 focus:border-[#D4AF37] text-xs font-manrope font-semibold text-[#0B1F3A] focus:outline-none tabular-nums"
                      aria-label="Select collection date"
                    />
                  )}

                  <select
                    value={colGroupFilter}
                    onChange={(e) => setColGroupFilter(e.target.value)}
                    className="h-8 px-3 rounded-xl bg-slate-50 border border-slate-200/90 focus:border-[#D4AF37] text-xs font-semibold text-[#0B1F3A] focus:outline-none cursor-pointer max-w-[190px]"
                    aria-label="Filter collection group"
                  >
                    <option value="all">All Groups</option>
                    {collectionReport.availableGroups.map((g) => (
                      <option key={g} value={g}>
                        {g}
                      </option>
                    ))}
                  </select>

                  <select
                    value={colCollectorFilter}
                    onChange={(e) => setColCollectorFilter(e.target.value)}
                    className="h-8 px-3 rounded-xl bg-slate-50 border border-slate-200/90 focus:border-[#D4AF37] text-xs font-semibold text-[#0B1F3A] focus:outline-none cursor-pointer max-w-[190px]"
                    aria-label="Filter collector"
                  >
                    <option value="all">All Collectors</option>
                    {collectionReport.availableCollectors.map((c) => (
                      <option key={c} value={c}>
                        {c}
                      </option>
                    ))}
                  </select>

                  <button
                    type="button"
                    onClick={() => setColSortOrder((prev) => (prev === 'asc' ? 'desc' : 'asc'))}
                    className="h-8 inline-flex items-center gap-1.5 px-3 rounded-xl bg-slate-50 hover:bg-slate-100 border border-slate-200/90 text-xs font-semibold text-[#0B1F3A] transition-all cursor-pointer"
                    title="Toggle chronological date sort order"
                  >
                    <ArrowUpDown size={12.5} className="text-[#9A7209]" />
                    <span>{colSortOrder === 'asc' ? 'Date: 1st → End' : 'Date: Latest First'}</span>
                  </button>
                </div>

                <div className="inline-flex items-center rounded-xl bg-slate-100 p-0.5 border border-slate-200/80">
                  <button
                    type="button"
                    onClick={() => setColViewMode('ledger')}
                    className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold transition-all cursor-pointer ${
                      colViewMode === 'ledger'
                        ? 'bg-[#0B1F3A] text-[#F5D061] shadow-2xs'
                        : 'text-slate-600 hover:text-[#0B1F3A]'
                    }`}
                  >
                    Date-Wise Ledger
                  </button>
                  <button
                    type="button"
                    onClick={() => setColViewMode('daily_totals')}
                    className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold transition-all cursor-pointer ${
                      colViewMode === 'daily_totals'
                        ? 'bg-[#0B1F3A] text-[#F5D061] shadow-2xs'
                        : 'text-slate-600 hover:text-[#0B1F3A]'
                    }`}
                  >
                    Daily Totals
                  </button>
                  <button
                    type="button"
                    onClick={() => setColViewMode('group_collector')}
                    className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold transition-all cursor-pointer ${
                      colViewMode === 'group_collector'
                        ? 'bg-[#0B1F3A] text-[#F5D061] shadow-2xs'
                        : 'text-slate-600 hover:text-[#0B1F3A]'
                    }`}
                  >
                    Group &amp; Collector
                  </button>
                </div>
              </>
            )}

            {reportKey === 'daily' && (
              <>
                <div className="flex items-center gap-2 flex-wrap">
                  <div className="inline-flex items-center rounded-xl bg-slate-100 p-0.5 border border-slate-200/80">
                    {(
                      [
                        { id: 'today', label: 'Today' },
                        { id: 'yesterday', label: 'Yesterday' },
                        { id: 'date', label: 'Specific Date' },
                        { id: 'month', label: 'Month Register' },
                        { id: 'all', label: 'All-Time' },
                      ] as const
                    ).map((opt) => (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => setDailyOpMode(opt.id)}
                        className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold transition-all cursor-pointer ${
                          dailyOpMode === opt.id
                            ? 'bg-[#0B1F3A] text-white shadow-2xs'
                            : 'text-slate-600 hover:text-[#0B1F3A]'
                        }`}
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>

                  {dailyOpMode === 'month' && (
                    <input
                      type="month"
                      value={dailyOpMonth}
                      onChange={(e) => {
                        if (e.target.value) setDailyOpMonth(e.target.value);
                      }}
                      className="h-8 px-3 rounded-xl bg-slate-50 border border-slate-200/90 focus:border-[#D4AF37] text-xs font-manrope font-semibold text-[#0B1F3A] focus:outline-none tabular-nums"
                      aria-label="Select daily overall month"
                    />
                  )}

                  {dailyOpMode === 'date' && (
                    <input
                      type="date"
                      value={dailyOpDate}
                      onChange={(e) => {
                        if (e.target.value) setDailyOpDate(e.target.value);
                      }}
                      className="h-8 px-3 rounded-xl bg-slate-50 border border-slate-200/90 focus:border-[#D4AF37] text-xs font-manrope font-semibold text-[#0B1F3A] focus:outline-none tabular-nums"
                      aria-label="Select daily overall date"
                    />
                  )}

                  {dailyOpViewMode !== 'branch_overall' && (
                    <>
                      <select
                        value={dailyOpCategory}
                        onChange={(e) => setDailyOpCategory(e.target.value as 'all' | DailyOperationalCategory)}
                        className="h-8 px-3 rounded-xl bg-slate-50 border border-slate-200/90 focus:border-[#D4AF37] text-xs font-semibold text-[#0B1F3A] focus:outline-none cursor-pointer"
                        aria-label="Filter activity category"
                      >
                        <option value="all">All Activities</option>
                        <option value="collection">Collections</option>
                        <option value="loan">Loan Disbursements</option>
                        <option value="pending">Pending / NC</option>
                        <option value="fd">Fixed Deposits</option>
                        <option value="closing">Daily Closings</option>
                      </select>

                      <button
                        type="button"
                        onClick={() => setDailyOpSortOrder((prev) => (prev === 'asc' ? 'desc' : 'asc'))}
                        className="h-8 inline-flex items-center gap-1.5 px-3 rounded-xl bg-slate-50 hover:bg-slate-100 border border-slate-200/90 text-xs font-semibold text-[#0B1F3A] transition-all cursor-pointer"
                        title="Toggle chronological date sort order"
                      >
                        <ArrowUpDown size={12.5} className="text-[#9A7209]" />
                        <span>{dailyOpSortOrder === 'asc' ? 'Date: 1st → End' : 'Date: Latest First'}</span>
                      </button>
                    </>
                  )}
                </div>

                <div className="inline-flex items-center rounded-xl bg-slate-100 p-0.5 border border-slate-200/80">
                  <button
                    type="button"
                    onClick={() => setDailyOpViewMode('branch_overall')}
                    className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold transition-all cursor-pointer ${
                      dailyOpViewMode === 'branch_overall'
                        ? 'bg-[#0B1F3A] text-[#F5D061] shadow-2xs'
                        : 'text-slate-600 hover:text-[#0B1F3A]'
                    }`}
                  >
                    Branch-Wise Overall
                  </button>
                  <button
                    type="button"
                    onClick={() => setDailyOpViewMode('ledger')}
                    className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold transition-all cursor-pointer ${
                      dailyOpViewMode === 'ledger'
                        ? 'bg-[#0B1F3A] text-[#F5D061] shadow-2xs'
                        : 'text-slate-600 hover:text-[#0B1F3A]'
                    }`}
                  >
                    Activity Ledger
                  </button>
                  <button
                    type="button"
                    onClick={() => setDailyOpViewMode('daily_summary')}
                    className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold transition-all cursor-pointer ${
                      dailyOpViewMode === 'daily_summary'
                        ? 'bg-[#0B1F3A] text-[#F5D061] shadow-2xs'
                        : 'text-slate-600 hover:text-[#0B1F3A]'
                    }`}
                  >
                    Daily Summary
                  </button>
                </div>
              </>
            )}

            {reportKey === 'attendance' && (
              <>
                <div className="flex items-center gap-2 flex-wrap">
                  <div className="inline-flex items-center rounded-xl bg-slate-100 p-0.5 border border-slate-200/80">
                    {(
                      [
                        { id: 'month', label: 'Month Register' },
                        { id: 'today', label: 'Today' },
                        { id: 'yesterday', label: 'Yesterday' },
                        { id: 'date', label: 'Specific Date' },
                      ] as const
                    ).map((opt) => (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => setAttMode(opt.id)}
                        className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold transition-all cursor-pointer ${
                          attMode === opt.id
                            ? 'bg-[#0B1F3A] text-white shadow-2xs'
                            : 'text-slate-600 hover:text-[#0B1F3A]'
                        }`}
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>

                  {attMode === 'month' && (
                    <input
                      type="month"
                      value={attMonth}
                      onChange={(e) => {
                        if (e.target.value) setAttMonth(e.target.value);
                      }}
                      className="h-8 px-3 rounded-xl bg-slate-50 border border-slate-200/90 focus:border-[#D4AF37] text-xs font-manrope font-semibold text-[#0B1F3A] focus:outline-none tabular-nums"
                      aria-label="Select attendance month"
                    />
                  )}

                  {attMode === 'date' && (
                    <input
                      type="date"
                      value={attDate}
                      onChange={(e) => {
                        if (e.target.value) setAttDate(e.target.value);
                      }}
                      className="h-8 px-3 rounded-xl bg-slate-50 border border-slate-200/90 focus:border-[#D4AF37] text-xs font-manrope font-semibold text-[#0B1F3A] focus:outline-none tabular-nums"
                      aria-label="Select attendance date"
                    />
                  )}

                  <select
                    value={attStatusFilter}
                    onChange={(e) => setAttStatusFilter(e.target.value as any)}
                    className="h-8 px-3 rounded-xl bg-slate-50 border border-slate-200/90 focus:border-[#D4AF37] text-xs font-semibold text-[#0B1F3A] focus:outline-none cursor-pointer"
                    aria-label="Filter attendance status"
                  >
                    <option value="all">All Status</option>
                    <option value="present">Present Only</option>
                    <option value="late_absent">Late Punch (Absent)</option>
                    <option value="unpunched_absent">Absent (No Punch)</option>
                    <option value="absent_all">All Absent</option>
                  </select>

                  <button
                    type="button"
                    onClick={() => setAttSortOrder((prev) => (prev === 'asc' ? 'desc' : 'asc'))}
                    className="h-8 inline-flex items-center gap-1.5 px-3 rounded-xl bg-slate-50 hover:bg-slate-100 border border-slate-200/90 text-xs font-semibold text-[#0B1F3A] transition-all cursor-pointer"
                    title="Toggle chronological sort order"
                  >
                    <ArrowUpDown size={12.5} className="text-[#9A7209]" />
                    <span>{attSortOrder === 'asc' ? 'Date: 1st → End' : 'Date: Latest First'}</span>
                  </button>
                </div>

                <div className="inline-flex items-center rounded-xl bg-slate-100 p-0.5 border border-slate-200/80">
                  <button
                    type="button"
                    onClick={() => setAttViewMode('register')}
                    className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold transition-all cursor-pointer ${
                      attViewMode === 'register'
                        ? 'bg-[#0B1F3A] text-[#F5D061] shadow-2xs'
                        : 'text-slate-600 hover:text-[#0B1F3A]'
                    }`}
                  >
                    Date-Wise Register
                  </button>
                  <button
                    type="button"
                    onClick={() => setAttViewMode('summary')}
                    className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold transition-all cursor-pointer ${
                      attViewMode === 'summary'
                        ? 'bg-[#0B1F3A] text-[#F5D061] shadow-2xs'
                        : 'text-slate-600 hover:text-[#0B1F3A]'
                    }`}
                  >
                    Month-End Staff Summary
                  </button>
                </div>
              </>
            )}

            {reportKey === 'branch' && (
              <>
                <div className="flex items-center gap-2 flex-wrap">
                  {branchViewMode !== 'overview' && (
                    <>
                      <input
                        type="month"
                        value={branchMonth}
                        onChange={(e) => handleBranchMonthInput(e.target.value)}
                        className="h-8 px-3 rounded-xl bg-slate-50 border border-slate-200/90 focus:border-[#D4AF37] text-xs font-manrope font-semibold text-[#0B1F3A] focus:outline-none tabular-nums"
                        aria-label="Select branch report month"
                      />
                      <button
                        type="button"
                        onClick={handleJumpTodayBranch}
                        className="h-8 px-3 rounded-xl bg-slate-50 hover:bg-[#0B1F3A] hover:text-[#F5D061] text-[#0B1F3A] border border-slate-200/90 text-xs font-semibold transition-all cursor-pointer"
                      >
                        Today
                      </button>
                    </>
                  )}
                </div>

                <div className="inline-flex items-center rounded-xl bg-slate-100 p-0.5 border border-slate-200/80">
                  {(
                    [
                      { id: 'calendar', label: 'Daily EOD Calendar' },
                      { id: 'register', label: 'Month EOD Register' },
                      { id: 'overview', label: 'Branch Overview' },
                    ] as const
                  ).map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => setBranchViewMode(opt.id)}
                      className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold transition-all cursor-pointer ${
                        branchViewMode === opt.id
                          ? 'bg-[#0B1F3A] text-[#F5D061] shadow-2xs'
                          : 'text-slate-600 hover:text-[#0B1F3A]'
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              </>
            )}
          </div>
        )}

        {/* Row 3: Present Day Live Strip across all report tabs */}
        <div className="pt-3 border-t border-slate-100 flex flex-wrap items-center justify-between gap-2 text-[11px] font-manrope tabular-nums">
          <div className="flex items-center gap-2 flex-wrap">
            <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200 font-bold">
              <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 shrink-0" />
              <span>Present Day • {todayPulse.todayDisplay}</span>
            </span>
            <span className="px-2.5 py-0.5 rounded-md bg-emerald-50/70 text-emerald-800 border border-emerald-200/80 font-semibold">
              Collected Today: {fmt(todayPulse.collectionsAmount)}
            </span>
            <span className="px-2.5 py-0.5 rounded-md bg-blue-50/70 text-blue-800 border border-blue-200/80 font-semibold">
              New Loans: {todayPulse.newLoansCount} • Renewal: {todayPulse.renewalLoansCount}
            </span>
            <span className="px-2.5 py-0.5 rounded-md bg-[#FAF8F3] text-[#7A5A0B] border border-[#E6D5A7] font-semibold">
              BL: {todayPulse.businessLoansCount} • GL: {todayPulse.goldLoansCount} • Grp: {todayPulse.groupLoansCount}
            </span>
            <span className="px-2.5 py-0.5 rounded-md bg-rose-50/70 text-rose-700 border border-rose-200/80 font-semibold">
              Pending Today: {fmt(todayPulse.pendingAmount)}
            </span>
          </div>
          <span className="text-slate-500 font-semibold">
            Customers Added Today: <strong className="text-[#0B1F3A]">{todayPulse.customersAddedToday}</strong> • Staff Present:{' '}
            <strong className="text-[#0B1F3A]">
              {todayPulse.staffPresentToday}/{todayPulse.staffTotalToday}
            </strong>
          </span>
        </div>
      </div>

      {/* ── 2. EXECUTIVE KPI STATS CARDS (3-ROW UNIFORM ARCHITECTURE) ── */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        {reportStats.map((stat, idx) => {
          const StatIcon = stat.icon;
          const valSizeClass =
            stat.val.length <= 10
              ? 'text-[26px] leading-none'
              : stat.val.length <= 18
                ? 'text-[21px] leading-tight'
                : 'text-[17px] leading-snug';
          const dotColorClass =
            stat.color === 'emerald'
              ? 'bg-emerald-500'
              : stat.color === 'rose'
                ? 'bg-rose-500'
                : stat.color === 'amber'
                  ? 'bg-amber-500'
                  : stat.color === 'gold'
                    ? 'bg-[#C9A227]'
                    : 'bg-blue-500';
          return (
            <div
              key={idx}
              className="bg-white rounded-2xl border border-slate-200/90 hover:border-slate-300 shadow-[0_1px_4px_rgba(11,31,58,0.04)] px-5 py-4 flex flex-col justify-between gap-3 transition-colors"
            >
              <div className="h-8 flex items-center justify-between gap-2">
                <span className="text-[10.5px] font-bold text-slate-500 uppercase tracking-[0.07em] truncate">
                  {stat.label}
                </span>
                <div
                  className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 border ${
                    stat.color === 'emerald'
                      ? 'bg-emerald-50 text-emerald-700 border-emerald-200/80'
                      : stat.color === 'rose'
                        ? 'bg-rose-50 text-rose-700 border-rose-200/80'
                        : stat.color === 'amber'
                          ? 'bg-amber-50 text-amber-700 border-amber-200/80'
                          : stat.color === 'gold'
                            ? 'bg-[#FAF8F3] text-[#9A7209] border-[#E6D5A7]'
                            : 'bg-blue-50 text-blue-700 border-blue-200/80'
                  }`}
                >
                  <StatIcon size={16} />
                </div>
              </div>
              <div className="flex items-baseline justify-between gap-2 min-w-0">
                <span
                  className={`${valSizeClass} font-extrabold text-[#0B1F3A] font-manrope tracking-tight tabular-nums`}
                  title={stat.title || stat.val}
                >
                  {stat.val}
                </span>
                {stat.badge && (
                  <span className="text-[10.5px] font-semibold px-2 py-0.5 rounded-full bg-slate-100 text-slate-700 border border-slate-200/80 whitespace-nowrap shrink-0 font-manrope tabular-nums">
                    {stat.badge}
                  </span>
                )}
              </div>
              <div className="pt-2.5 border-t border-slate-100 flex items-center gap-1.5 text-[11px] text-slate-500 font-medium font-manrope tabular-nums">
                <span className={`w-1.5 h-1.5 rounded-full shrink-0 ${dotColorClass}`} />
                <span className="truncate">{stat.sub}</span>
              </div>
            </div>
          );
        })}
      </div>

      {/* ── 3. MAIN REPORT TABLE CONTAINER ── */}
      <div className="bg-white rounded-2xl border border-slate-200/90 shadow-[0_2px_10px_rgba(11,31,58,0.04)] overflow-hidden">
        {/* Table Title Bar */}
        <div className="bg-[#0B1F3A] px-5 sm:px-6 py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <Icon size={16} className="text-[#D4AF37]" />
            <h2 className="font-display text-xs sm:text-sm font-bold text-white tracking-wider uppercase">
              {meta.title} Ledger
            </h2>
          </div>
          <div className="flex items-center gap-3">
            <span className="text-xs text-slate-300 font-medium font-manrope tabular-nums">
              Showing <strong className="text-[#F5D061]">{displayedRecordCount}</strong>{' '}
              {displayedRecordCount === 1 ? 'record' : 'records'}
            </span>
            <div className="hidden sm:inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-white/10 text-emerald-300 text-[11px] font-semibold border border-emerald-500/30">
              <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 shrink-0" />
              <span>Verified Ledger</span>
            </div>
          </div>
        </div>

        {/* ── 1. CUSTOMER REPORT TABLE ── */}
        {reportKey === 'customer' && (
          <div className="overflow-x-auto w-full custom-scrollbar">
            {filteredCustomerRows.length === 0 ? (
              <EmptyState message="No customer records match your filter criteria." onClear={() => setSearchQuery('')} />
            ) : (
              <table className="w-full text-left text-xs border-collapse min-w-[1080px] font-sans">
                <thead>
                  <tr className="border-b border-[#E2E8F0] bg-slate-50/80 text-slate-600 font-bold text-[11px] uppercase tracking-wider select-none">
                    <th className="py-3.5 px-5 text-left whitespace-nowrap min-w-[240px]">Customer</th>
                    <th className="py-3.5 px-4 text-left whitespace-nowrap min-w-[180px]">Group Name</th>
                    <th className="py-3.5 px-4 text-left whitespace-nowrap min-w-[150px]">Phone Number</th>
                    <th className="py-3.5 px-4 text-left whitespace-nowrap min-w-[180px]">Branch</th>
                    <th className="py-3.5 px-4 text-center whitespace-nowrap min-w-[120px]">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#F1F5F9]">
                  {(() => {
                    const groupsMap = new Map<string, typeof filteredCustomerRows>();
                    for (const c of filteredCustomerRows) {
                      const gKey = (c.groupName || 'Unassigned Group').trim();
                      if (!groupsMap.has(gKey)) groupsMap.set(gKey, []);
                      groupsMap.get(gKey)!.push(c);
                    }
                    return Array.from(groupsMap.entries()).map(([groupName, members]) => {
                      const isExpanded = !!expandedCustomerGroups[groupName];
                      return (
                        <React.Fragment key={groupName}>
                          <tr
                            onClick={() =>
                              setExpandedCustomerGroups((prev) => ({
                                ...prev,
                                [groupName]: !prev[groupName],
                              }))
                            }
                            className="bg-slate-50/90 hover:bg-amber-50/60 cursor-pointer transition-colors border-b border-slate-200/80"
                          >
                            <td colSpan={3} className="py-3 px-5">
                              <div className="flex items-center gap-2.5">
                                <span className="w-6 h-6 rounded-lg bg-[#0B1F3A] text-[#D4AF37] flex items-center justify-center text-xs font-bold shrink-0">
                                  {isExpanded ? '▾' : '▸'}
                                </span>
                                <Briefcase size={14} className="text-[#D4AF37] shrink-0" />
                                <span className="font-bold text-[#0B1F3A] text-xs sm:text-sm">
                                  {groupName}
                                </span>
                                <span className="px-2 py-0.5 rounded-full bg-blue-50 text-blue-700 border border-blue-200 text-[10px] font-bold">
                                  {members.length} {members.length === 1 ? 'Member' : 'Members'}
                                </span>
                              </div>
                            </td>
                            <td className="py-3 px-4 text-left whitespace-nowrap">
                              <span className="font-semibold text-slate-700 text-xs">
                                {members[0]?.branchName || '—'}
                              </span>
                            </td>
                            <td className="py-3 px-4 text-center whitespace-nowrap">
                              <span className="text-[11px] font-semibold text-slate-500">
                                {isExpanded ? 'Hide Members' : 'Click to View Members'}
                              </span>
                            </td>
                          </tr>
                          {isExpanded &&
                            members.map((c, idx) => (
                              <tr
                                key={c.id}
                                className={`hover:bg-blue-50/40 transition-colors group align-middle ${
                                  idx % 2 === 1 ? 'bg-slate-50/30' : 'bg-white'
                                }`}
                              >
                                <td className="py-3.5 pl-12 pr-5 text-left whitespace-nowrap min-w-[240px]">
                                  <div className="flex items-center gap-3">
                                    <Avatar name={c.name} size="sm" className="shrink-0 ring-1 ring-slate-200/80 shadow-2xs" />
                                    <div>
                                      <div className="font-bold text-[#0B1F3A] text-xs">{c.name}</div>
                                      <div className="text-[11px] text-slate-400 font-mono mt-0.5">{c.id}</div>
                                    </div>
                                  </div>
                                </td>
                                <td className="py-3.5 px-4 text-left whitespace-nowrap min-w-[180px]">
                                  <div className="flex items-center gap-1.5 font-semibold text-[#0B1F3A]">
                                    <Briefcase size={12} className="text-slate-400" />
                                    <span>{c.groupName}</span>
                                  </div>
                                </td>
                                <td className="py-3.5 px-4 text-left whitespace-nowrap min-w-[150px]">
                                  <div className="flex items-center gap-1 text-slate-600 font-mono text-xs">
                                    <Phone size={11} className="text-slate-400" />
                                    <span>{c.phone}</span>
                                  </div>
                                </td>
                                <td className="py-3.5 px-4 text-left whitespace-nowrap min-w-[180px]">
                                  <span className="font-semibold text-slate-700">{c.branchName}</span>
                                </td>
                                <td className="py-3.5 px-4 text-center whitespace-nowrap min-w-[120px]">
                                  <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-bold bg-emerald-50 text-emerald-700 border border-emerald-200 capitalize">
                                    <span className="w-1.5 h-1.5 rounded-full bg-emerald-600" />
                                    <span>{c.status}</span>
                                  </span>
                                </td>
                              </tr>
                            ))}
                        </React.Fragment>
                      );
                    });
                  })()}
                </tbody>
              </table>
            )}
          </div>
        )}

        {/* ── 2. COLLECTION REPORT TABLE ── */}
        {reportKey === 'collection' && (
          <div className="overflow-x-auto w-full custom-scrollbar">
            {colViewMode === 'daily_totals' ? (
              filteredDailyCollectionSummaries.length === 0 ? (
                <EmptyState
                  message="No daily collection totals match your filter criteria."
                  onClear={() => {
                    setSearchQuery('');
                    setColGroupFilter('all');
                    setColCollectorFilter('all');
                  }}
                />
              ) : (
                <table className="w-full text-left text-xs border-collapse min-w-[1150px] font-sans">
                  <thead>
                    <tr className="border-b border-[#E2E8F0] bg-slate-50/80 text-slate-600 font-bold text-[11px] uppercase tracking-wider select-none">
                      <th className="py-3.5 px-5 text-left whitespace-nowrap min-w-[155px]">Date &amp; Day</th>
                      <th className="py-3.5 px-4 text-left whitespace-nowrap min-w-[260px]">Groups Collected</th>
                      <th className="py-3.5 px-4 text-left whitespace-nowrap min-w-[220px]">Collected By</th>
                      <th className="py-3.5 px-4 text-center whitespace-nowrap min-w-[100px]">Receipts</th>
                      <th className="py-3.5 px-4 text-right whitespace-nowrap min-w-[130px]">Cash</th>
                      <th className="py-3.5 px-4 text-right whitespace-nowrap min-w-[130px]">UPI / Bank</th>
                      <th className="py-3.5 px-5 text-right whitespace-nowrap min-w-[150px]">Daily Total</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#F1F5F9]">
                    {filteredDailyCollectionSummaries.map((d, idx) => (
                      <tr
                        key={d.rawDate}
                        className={`hover:bg-blue-50/40 transition-colors align-middle ${
                          idx % 2 === 1 ? 'bg-slate-50/30' : 'bg-white'
                        }`}
                      >
                        <td className="py-3.5 px-5 text-left whitespace-nowrap">
                          <div className="font-bold text-[#0B1F3A] font-mono text-xs">{d.dateDisplay}</div>
                          <div className="text-[11px] text-slate-400 font-semibold">{d.dayOfWeek}</div>
                        </td>
                        <td className="py-3.5 px-4 text-left">
                          <div className="flex flex-wrap gap-1 max-w-[320px]">
                            {d.groupsCovered.map((g) => (
                              <span
                                key={g}
                                className="px-2 py-0.5 rounded-md bg-slate-100 text-[#0B1F3A] border border-slate-200 text-[10.5px] font-semibold"
                              >
                                {g}
                              </span>
                            ))}
                          </div>
                        </td>
                        <td className="py-3.5 px-4 text-left">
                          <div className="flex flex-wrap gap-1 max-w-[260px]">
                            {d.collectorsActive.map((c) => (
                              <span
                                key={c}
                                className="px-2 py-0.5 rounded-md bg-amber-50 text-amber-900 border border-amber-200 text-[10.5px] font-bold"
                              >
                                {c}
                              </span>
                            ))}
                          </div>
                        </td>
                        <td className="py-3.5 px-4 text-center whitespace-nowrap">
                          <span className="px-2.5 py-1 rounded-full bg-blue-50 text-blue-700 border border-blue-200 font-bold text-xs tabular-nums">
                            {d.receiptCount}
                          </span>
                        </td>
                        <td className="py-3.5 px-4 text-right whitespace-nowrap">
                          <span className="font-manrope font-semibold text-xs text-slate-700 tabular-nums">
                            {fmt(d.cashAmount)}
                          </span>
                        </td>
                        <td className="py-3.5 px-4 text-right whitespace-nowrap">
                          <span className="font-manrope font-semibold text-xs text-slate-700 tabular-nums">
                            {fmt(d.digitalAmount)}
                          </span>
                        </td>
                        <td className="py-3.5 px-5 text-right whitespace-nowrap">
                          <span className="font-manrope font-extrabold text-sm text-emerald-700 tabular-nums">
                            {fmt(d.totalCollected)}
                          </span>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                  <tfoot>
                    <tr className="bg-[#0B1F3A]/[0.04] border-t-2 border-slate-300 font-bold">
                      <td colSpan={3} className="py-3.5 px-5 text-left text-xs text-[#0B1F3A] uppercase tracking-wider">
                        Grand Total ({filteredDailyCollectionSummaries.length} Days)
                      </td>
                      <td className="py-3.5 px-4 text-center text-xs text-[#0B1F3A] tabular-nums">
                        {filteredDailyCollectionSummaries.reduce((s, d) => s + d.receiptCount, 0)}
                      </td>
                      <td className="py-3.5 px-4 text-right text-xs text-[#0B1F3A] tabular-nums">
                        {fmt(filteredDailyCollectionSummaries.reduce((s, d) => s + d.cashAmount, 0))}
                      </td>
                      <td className="py-3.5 px-4 text-right text-xs text-[#0B1F3A] tabular-nums">
                        {fmt(filteredDailyCollectionSummaries.reduce((s, d) => s + d.digitalAmount, 0))}
                      </td>
                      <td className="py-3.5 px-5 text-right text-sm font-extrabold text-emerald-700 tabular-nums">
                        {fmt(filteredDailyCollectionSummaries.reduce((s, d) => s + d.totalCollected, 0))}
                      </td>
                    </tr>
                  </tfoot>
                </table>
              )
            ) : colViewMode === 'group_collector' ? (
              filteredGroupSummaries.length === 0 && filteredCollectorSummaries.length === 0 ? (
                <EmptyState
                  message="No group or collector totals match your filter criteria."
                  onClear={() => {
                    setSearchQuery('');
                    setColGroupFilter('all');
                    setColCollectorFilter('all');
                  }}
                />
              ) : (
                <div className="p-4 sm:p-5 space-y-6">
                  {/* Table A: Group-Wise Collection Totals */}
                  <div className="border border-slate-200 rounded-xl overflow-hidden">
                    <div className="bg-slate-50 px-4 py-3 border-b border-slate-200 flex items-center justify-between">
                      <h3 className="text-xs font-extrabold text-[#0B1F3A] uppercase tracking-wider flex items-center gap-2">
                        <Briefcase size={14} className="text-[#D4AF37]" />
                        <span>Group &amp; Vertical Collection Totals</span>
                      </h3>
                      <span className="text-[11px] font-semibold text-slate-500">
                        {filteredGroupSummaries.length} Groups
                      </span>
                    </div>
                    <div className="overflow-x-auto">
                      <table className="w-full text-left text-xs border-collapse min-w-[920px]">
                        <thead>
                          <tr className="border-b border-[#E2E8F0] bg-slate-50/70 text-slate-600 font-bold text-[11px] uppercase tracking-wider">
                            <th className="py-3 px-4">Group / Vertical</th>
                            <th className="py-3 px-4">Branch</th>
                            <th className="py-3 px-4">Collected By</th>
                            <th className="py-3 px-4 text-center">Days</th>
                            <th className="py-3 px-4 text-center">Receipts</th>
                            <th className="py-3 px-4 text-right">Total Collected</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-[#F1F5F9]">
                          {filteredGroupSummaries.map((g, idx) => (
                            <tr
                              key={`${g.groupName}-${g.loanVertical}-${g.branchName}`}
                              className={idx % 2 === 1 ? 'bg-slate-50/30' : 'bg-white'}
                            >
                              <td className="py-3 px-4">
                                <div className="font-bold text-[#0B1F3A]">{g.groupName}</div>
                                <span className="inline-block mt-0.5 px-2 py-0.5 rounded bg-slate-100 text-[10px] font-semibold text-slate-600 border border-slate-200">
                                  {g.loanVertical}
                                </span>
                              </td>
                              <td className="py-3 px-4 font-semibold text-slate-700">{g.branchName}</td>
                              <td className="py-3 px-4">
                                <div className="flex flex-wrap gap-1">
                                  {g.collectors.map((c) => (
                                    <span
                                      key={c}
                                      className="px-2 py-0.5 rounded-md bg-amber-50 text-amber-900 border border-amber-200 text-[10.5px] font-semibold"
                                    >
                                      {c}
                                    </span>
                                  ))}
                                </div>
                              </td>
                              <td className="py-3 px-4 text-center font-mono font-bold text-[#0B1F3A]">
                                {g.activeDays}
                              </td>
                              <td className="py-3 px-4 text-center font-mono font-bold text-blue-700">
                                {g.receiptCount}
                              </td>
                              <td className="py-3 px-4 text-right font-manrope font-extrabold text-sm text-emerald-700 tabular-nums">
                                {fmt(g.totalCollected)}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </div>

                  {/* Table B: Collector-Wise Collection Totals */}
                  <div className="border border-slate-200 rounded-xl overflow-hidden">
                    <div className="bg-slate-50 px-4 py-3 border-b border-slate-200 flex items-center justify-between">
                      <h3 className="text-xs font-extrabold text-[#0B1F3A] uppercase tracking-wider flex items-center gap-2">
                        <UserCheck size={14} className="text-[#D4AF37]" />
                        <span>Collector-Wise Collection Attribution</span>
                      </h3>
                      <span className="text-[11px] font-semibold text-slate-500">
                        {filteredCollectorSummaries.length} Collectors
                      </span>
                    </div>
                    <div className="overflow-x-auto">
                      <table className="w-full text-left text-xs border-collapse min-w-[920px]">
                        <thead>
                          <tr className="border-b border-[#E2E8F0] bg-slate-50/70 text-slate-600 font-bold text-[11px] uppercase tracking-wider">
                            <th className="py-3 px-4">Collector Name</th>
                            <th className="py-3 px-4">Branch</th>
                            <th className="py-3 px-4">Groups Handled</th>
                            <th className="py-3 px-4 text-center">Days</th>
                            <th className="py-3 px-4 text-center">Receipts</th>
                            <th className="py-3 px-4 text-right">Total Collected</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-[#F1F5F9]">
                          {filteredCollectorSummaries.map((c, idx) => (
                            <tr
                              key={`${c.collectorName}-${c.branchName}`}
                              className={idx % 2 === 1 ? 'bg-slate-50/30' : 'bg-white'}
                            >
                              <td className="py-3 px-4">
                                <div className="flex items-center gap-2.5">
                                  <Avatar name={c.collectorName} size="sm" className="shrink-0" />
                                  <div>
                                    <div className="font-bold text-[#0B1F3A]">{c.collectorName}</div>
                                    {c.collectorId && (
                                      <div className="text-[10.5px] font-mono text-slate-400">
                                        {c.collectorId}
                                      </div>
                                    )}
                                  </div>
                                </div>
                              </td>
                              <td className="py-3 px-4 font-semibold text-slate-700">{c.branchName}</td>
                              <td className="py-3 px-4">
                                <div className="flex flex-wrap gap-1 max-w-[340px]">
                                  {c.groupsHandled.map((g) => (
                                    <span
                                      key={g}
                                      className="px-2 py-0.5 rounded-md bg-slate-100 text-[#0B1F3A] border border-slate-200 text-[10.5px] font-semibold"
                                    >
                                      {g}
                                    </span>
                                  ))}
                                </div>
                              </td>
                              <td className="py-3 px-4 text-center font-mono font-bold text-[#0B1F3A]">
                                {c.activeDays}
                              </td>
                              <td className="py-3 px-4 text-center font-mono font-bold text-blue-700">
                                {c.receiptCount}
                              </td>
                              <td className="py-3 px-4 text-right font-manrope font-extrabold text-sm text-emerald-700 tabular-nums">
                                {fmt(c.totalCollected)}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </div>
                </div>
              )
            ) : groupedCollectionSections.length === 0 ? (
              <EmptyState
                message="No collection records match your filter criteria."
                onClear={() => {
                  setSearchQuery('');
                  setColGroupFilter('all');
                  setColCollectorFilter('all');
                }}
              />
            ) : (
              <table className="w-full text-left text-xs border-collapse min-w-[1220px] font-sans">
                <thead>
                  <tr className="border-b border-[#E2E8F0] bg-slate-50/80 text-slate-600 font-bold text-[11px] uppercase tracking-wider select-none">
                    <th className="py-3.5 px-5 text-left whitespace-nowrap min-w-[140px]">Date &amp; Time</th>
                    <th className="py-3.5 px-4 text-left whitespace-nowrap min-w-[190px]">Group / Vertical</th>
                    <th className="py-3.5 px-4 text-left whitespace-nowrap min-w-[210px]">Customer &amp; Loan</th>
                    <th className="py-3.5 px-4 text-left whitespace-nowrap min-w-[140px]">Receipt No</th>
                    <th className="py-3.5 px-4 text-right whitespace-nowrap min-w-[145px]">Amount &amp; Mode</th>
                    <th className="py-3.5 px-4 text-left whitespace-nowrap min-w-[180px]">Collected By</th>
                    <th className="py-3.5 px-4 text-left whitespace-nowrap min-w-[155px]">Branch</th>
                    <th className="py-3.5 px-4 text-center whitespace-nowrap min-w-[115px]">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#F1F5F9]">
                  {groupedCollectionSections.map((section) => (
                    <React.Fragment key={section.rawDate}>
                      <tr className="bg-[#0B1F3A]/[0.04] border-y border-slate-200">
                        <td colSpan={8} className="py-2.5 px-5">
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <div className="flex items-center gap-2.5">
                              <Calendar size={14} className="text-[#D4AF37]" />
                              <span className="font-extrabold text-[#0B1F3A] text-xs">
                                {section.dateDisplay}
                              </span>
                              <span className="px-2 py-0.5 rounded-md bg-[#0B1F3A] text-[#F5D061] font-mono text-[10.5px] font-bold">
                                {section.dayOfWeek}
                              </span>
                            </div>
                            <div className="flex items-center gap-2 flex-wrap">
                              <span className="px-2.5 py-0.5 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200 text-[11px] font-extrabold tabular-nums">
                                Daily Total: {fmt(section.totalCollected)}
                              </span>
                              <span className="px-2.5 py-0.5 rounded-full bg-blue-50 text-blue-700 border border-blue-200 text-[11px] font-bold">
                                {section.rows.length} Receipts
                              </span>
                              <span className="px-2.5 py-0.5 rounded-full bg-slate-100 text-slate-700 border border-slate-200 text-[11px] font-semibold">
                                {section.groups.size} Groups • {section.collectors.size} Collectors
                              </span>
                            </div>
                          </div>
                        </td>
                      </tr>
                      {section.rows.map((col, idx) => (
                        <tr
                          key={col.id}
                          className={`hover:bg-blue-50/40 transition-colors group align-middle ${
                            idx % 2 === 1 ? 'bg-slate-50/30' : 'bg-white'
                          }`}
                        >
                          <td className="py-3.5 px-5 text-left whitespace-nowrap">
                            <div className="font-bold text-[#0B1F3A] font-mono text-xs">
                              {col.dateDisplay}
                            </div>
                            <div className="text-[11px] text-slate-400 font-mono mt-0.5">
                              {col.time}
                            </div>
                          </td>
                          <td className="py-3.5 px-4 text-left">
                            <div className="font-bold text-[#0B1F3A] text-xs">{col.groupName}</div>
                            <span className="inline-block mt-0.5 px-2 py-0.5 rounded bg-slate-100 text-[10px] font-semibold text-slate-600 border border-slate-200">
                              {col.loanVertical}
                            </span>
                          </td>
                          <td className="py-3.5 px-4 text-left whitespace-nowrap">
                            <div className="flex items-center gap-3">
                              <Avatar
                                name={col.customerName}
                                size="sm"
                                className="shrink-0 ring-1 ring-slate-200/80 shadow-2xs"
                              />
                              <div>
                                <div className="font-bold text-[#0B1F3A] text-xs">
                                  {col.customerName}
                                </div>
                                <div className="text-[11px] text-slate-400 font-mono mt-0.5">
                                  {col.loanId}
                                </div>
                              </div>
                            </div>
                          </td>
                          <td className="py-3.5 px-4 text-left whitespace-nowrap">
                            <span className="px-2 py-0.5 rounded bg-slate-100 font-mono text-xs text-slate-600 border border-slate-200">
                              {col.receiptNumber}
                            </span>
                          </td>
                          <td className="py-3.5 px-4 text-right whitespace-nowrap">
                            <div className="font-manrope font-extrabold text-sm text-[#0B1F3A] tabular-nums">
                              {fmt(col.amount)}
                            </div>
                            <div className="text-[10.5px] text-slate-500 font-medium mt-0.5">
                              {col.paymentMode}
                            </div>
                          </td>
                          <td className="py-3.5 px-4 text-left whitespace-nowrap">
                            <div className="flex items-center gap-2">
                              <Avatar name={col.collectedBy} size="xs" className="shrink-0" />
                              <div>
                                <div className="font-bold text-[#0B1F3A] text-xs">
                                  {col.collectedBy}
                                </div>
                                {col.collectorId && (
                                  <div className="text-[10.5px] font-mono text-slate-400">
                                    {col.collectorId}
                                  </div>
                                )}
                              </div>
                            </div>
                          </td>
                          <td className="py-3.5 px-4 text-left whitespace-nowrap">
                            <span className="font-semibold text-slate-700">{col.branchName}</span>
                          </td>
                          <td className="py-3.5 px-4 text-center whitespace-nowrap">
                            <span
                              className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-bold capitalize ${
                                col.status === 'Collected' || col.status === 'Advance' || col.status === 'Settled'
                                  ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                                  : col.status === 'Partial' || col.status === 'Pending'
                                  ? 'bg-amber-50 text-amber-800 border border-amber-200'
                                  : 'bg-rose-50 text-rose-700 border border-rose-200'
                              }`}
                            >
                              <span
                                className={`w-1.5 h-1.5 rounded-full ${
                                  col.status === 'Collected' || col.status === 'Advance' || col.status === 'Settled'
                                    ? 'bg-emerald-600'
                                    : col.status === 'Partial' || col.status === 'Pending'
                                    ? 'bg-amber-600'
                                    : 'bg-rose-600'
                                }`}
                              />
                              <span>{col.status}</span>
                            </span>
                          </td>
                        </tr>
                      ))}
                    </React.Fragment>
                  ))}
                </tbody>
              </table>
            )}
          </div>
        )}

        {/* ── 2B. ADVANCE COLLECTION REPORT TABLE ── */}
        {reportKey === 'advance' && (
          <div className="overflow-x-auto w-full custom-scrollbar">
            {advViewMode === 'collector_member' ? (
              filteredAdvanceCollectorSummaries.length === 0 && filteredAdvanceMemberSummaries.length === 0 ? (
                <EmptyState
                  message="No advance collection summaries match your filter criteria."
                  onClear={() => {
                    setSearchQuery('');
                    setAdvGroupFilter('all');
                    setAdvCollectorFilter('all');
                  }}
                />
              ) : (
                <div className="p-4 sm:p-5 space-y-6">
                  {/* Table A: Collector-Wise Advance Attribution (Who collected how much) */}
                  <div className="border border-slate-200 rounded-xl overflow-hidden">
                    <div className="bg-slate-50 px-4 py-3 border-b border-slate-200 flex items-center justify-between">
                      <h3 className="text-xs font-extrabold text-[#0B1F3A] uppercase tracking-wider flex items-center gap-2">
                        <UserCheck size={14} className="text-[#D4AF37]" />
                        <span>Collector-Wise Advance Holding (Who Collected How Much)</span>
                      </h3>
                      <span className="text-[11px] font-semibold text-slate-500">
                        {filteredAdvanceCollectorSummaries.length} Collectors
                      </span>
                    </div>
                    <div className="overflow-x-auto">
                      <table className="w-full text-left text-xs border-collapse min-w-[960px]">
                        <thead>
                          <tr className="border-b border-[#E2E8F0] bg-slate-50/70 text-slate-600 font-bold text-[11px] uppercase tracking-wider">
                            <th className="py-3 px-4">Collector Name &amp; ID</th>
                            <th className="py-3 px-4">Branch</th>
                            <th className="py-3 px-4 text-center">Members</th>
                            <th className="py-3 px-4 text-center">Receipts</th>
                            <th className="py-3 px-4 text-right">Cash Advance</th>
                            <th className="py-3 px-4 text-right">UPI / Bank</th>
                            <th className="py-3 px-4 text-right">Total Advance</th>
                            <th className="py-3 px-4">Latest Date &amp; Time</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-[#F1F5F9]">
                          {filteredAdvanceCollectorSummaries.map((c, idx) => (
                            <tr
                              key={`${c.collectorName}-${c.branchName}`}
                              className={idx % 2 === 1 ? 'bg-slate-50/30' : 'bg-white'}
                            >
                              <td className="py-3 px-4">
                                <div className="flex items-center gap-2.5">
                                  <Avatar name={c.collectorName} size="sm" className="shrink-0" />
                                  <div>
                                    <div className="font-bold text-[#0B1F3A]">{c.collectorName}</div>
                                    {c.collectorId && (
                                      <div className="text-[10.5px] font-mono text-slate-400">
                                        {c.collectorId}
                                      </div>
                                    )}
                                  </div>
                                </div>
                              </td>
                              <td className="py-3 px-4 font-semibold text-slate-700">{c.branchName}</td>
                              <td className="py-3 px-4 text-center font-mono font-bold text-[#0B1F3A]">
                                {c.uniqueMembersCount}
                              </td>
                              <td className="py-3 px-4 text-center font-mono font-bold text-blue-700">
                                {c.receiptCount}
                              </td>
                              <td className="py-3 px-4 text-right font-manrope font-semibold text-slate-700 tabular-nums">
                                {fmt(c.cashAmount)}
                              </td>
                              <td className="py-3 px-4 text-right font-manrope font-semibold text-slate-700 tabular-nums">
                                {fmt(c.digitalAmount)}
                              </td>
                              <td className="py-3 px-4 text-right font-manrope font-extrabold text-sm text-emerald-700 tabular-nums">
                                {fmt(c.totalAdvanceAmount)}
                              </td>
                              <td className="py-3 px-4 font-mono text-xs text-slate-600 whitespace-nowrap">
                                {c.latestDateDisplay}
                                {c.latestTime && c.latestTime !== '—' ? ` • ${c.latestTime}` : ''}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </div>

                  {/* Table B: Member-Wise Total Advance Paid */}
                  <div className="border border-slate-200 rounded-xl overflow-hidden">
                    <div className="bg-slate-50 px-4 py-3 border-b border-slate-200 flex items-center justify-between">
                      <h3 className="text-xs font-extrabold text-[#0B1F3A] uppercase tracking-wider flex items-center gap-2">
                        <Users size={14} className="text-[#D4AF37]" />
                        <span>Member-Wise Total Advance Summary</span>
                      </h3>
                      <span className="text-[11px] font-semibold text-slate-500">
                        {filteredAdvanceMemberSummaries.length} Members
                      </span>
                    </div>
                    <div className="overflow-x-auto">
                      <table className="w-full text-left text-xs border-collapse min-w-[960px]">
                        <thead>
                          <tr className="border-b border-[#E2E8F0] bg-slate-50/70 text-slate-600 font-bold text-[11px] uppercase tracking-wider">
                            <th className="py-3 px-4">Member Name &amp; ID</th>
                            <th className="py-3 px-4">Phone</th>
                            <th className="py-3 px-4">Group &amp; Loan ID</th>
                            <th className="py-3 px-4">Collected By</th>
                            <th className="py-3 px-4 text-center">Receipts</th>
                            <th className="py-3 px-4 text-right">Total Advance</th>
                            <th className="py-3 px-4">Last Paid Date &amp; Time</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-[#F1F5F9]">
                          {filteredAdvanceMemberSummaries.map((m, idx) => (
                            <tr
                              key={`${m.customerId}-${m.loanId}`}
                              className={idx % 2 === 1 ? 'bg-slate-50/30' : 'bg-white'}
                            >
                              <td className="py-3 px-4">
                                <div className="flex items-center gap-2.5">
                                  <Avatar name={m.customerName} size="sm" className="shrink-0" />
                                  <div>
                                    <div className="font-bold text-[#0B1F3A]">{m.customerName}</div>
                                    <div className="text-[10.5px] font-mono text-slate-400">
                                      {m.customerId}
                                    </div>
                                  </div>
                                </div>
                              </td>
                              <td className="py-3 px-4 font-mono text-slate-700">{m.customerPhone}</td>
                              <td className="py-3 px-4">
                                <div className="font-bold text-[#0B1F3A]">{m.groupName}</div>
                                <div className="text-[10.5px] font-mono text-slate-400">{m.loanId}</div>
                              </td>
                              <td className="py-3 px-4">
                                <div className="flex flex-wrap gap-1">
                                  {m.collectors.map((colName) => (
                                    <span
                                      key={colName}
                                      className="px-2 py-0.5 rounded-md bg-amber-50 text-amber-900 border border-amber-200 text-[10.5px] font-semibold"
                                    >
                                      {colName}
                                    </span>
                                  ))}
                                </div>
                              </td>
                              <td className="py-3 px-4 text-center font-mono font-bold text-blue-700">
                                {m.receiptCount}
                              </td>
                              <td className="py-3 px-4 text-right font-manrope font-extrabold text-sm text-emerald-700 tabular-nums">
                                {fmt(m.totalAdvanceAmount)}
                              </td>
                              <td className="py-3 px-4 font-mono text-xs text-slate-600 whitespace-nowrap">
                                {m.latestDateDisplay}
                                {m.latestTime && m.latestTime !== '—' ? ` • ${m.latestTime}` : ''}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </div>
                </div>
              )
            ) : filteredAdvanceRows.length === 0 ? (
              <EmptyState
                message="No advance collection records found yet. Any advance amount recorded by CRO or on Business Loans appears here automatically."
                onClear={() => {
                  setSearchQuery('');
                  setAdvGroupFilter('all');
                  setAdvCollectorFilter('all');
                }}
              />
            ) : (
              <table className="w-full text-left text-xs border-collapse min-w-[1260px] font-sans">
                <thead>
                  <tr className="border-b border-[#E2E8F0] bg-slate-50/80 text-slate-600 font-bold text-[11px] uppercase tracking-wider select-none">
                    <th className="py-3.5 px-5 text-left whitespace-nowrap min-w-[155px]">Date &amp; Exact Time</th>
                    <th className="py-3.5 px-4 text-left whitespace-nowrap min-w-[225px]">Member Name &amp; Phone</th>
                    <th className="py-3.5 px-4 text-left whitespace-nowrap min-w-[195px]">Group &amp; Loan ID</th>
                    <th className="py-3.5 px-4 text-left whitespace-nowrap min-w-[190px]">Collected By (Staff)</th>
                    <th className="py-3.5 px-4 text-right whitespace-nowrap min-w-[155px]">Advance &amp; EMI</th>
                    <th className="py-3.5 px-4 text-left whitespace-nowrap min-w-[160px]">Receipt &amp; Mode</th>
                    <th className="py-3.5 px-4 text-left whitespace-nowrap min-w-[180px]">Branch &amp; Remarks</th>
                    <th className="py-3.5 px-4 text-center whitespace-nowrap min-w-[110px]">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#F1F5F9]">
                  {filteredAdvanceRows.map((row, idx) => (
                    <tr
                      key={row.id}
                      className={`hover:bg-blue-50/40 transition-colors align-middle ${
                        idx % 2 === 1 ? 'bg-slate-50/30' : 'bg-white'
                      }`}
                    >
                      <td className="py-3.5 px-5 text-left whitespace-nowrap">
                        <div className="font-bold text-[#0B1F3A] font-mono text-xs">
                          {row.dateDisplay} ({row.dayOfWeek})
                        </div>
                        <div className="text-[11px] text-emerald-700 font-mono font-bold mt-0.5 flex items-center gap-1">
                          <Clock size={11} />
                          <span>{row.time || '—'}</span>
                        </div>
                      </td>
                      <td className="py-3.5 px-4 text-left whitespace-nowrap">
                        <div className="flex items-center gap-2.5">
                          <Avatar name={row.customerName} size="sm" className="shrink-0 ring-1 ring-slate-200/80" />
                          <div>
                            <div className="font-bold text-[#0B1F3A] text-xs">{row.customerName}</div>
                            <div className="text-[11px] text-slate-500 font-mono mt-0.5">
                              {row.customerId} • {row.customerPhone}
                            </div>
                          </div>
                        </div>
                      </td>
                      <td className="py-3.5 px-4 text-left">
                        <div className="font-bold text-[#0B1F3A] text-xs">{row.groupName}</div>
                        <div className="flex items-center gap-1.5 mt-0.5">
                          <span className="font-mono text-[10.5px] text-slate-500">{row.loanId}</span>
                          <span className="px-1.5 py-0.5 rounded bg-slate-100 text-[9.5px] font-bold text-slate-600 border border-slate-200">
                            {row.loanVertical}
                          </span>
                        </div>
                      </td>
                      <td className="py-3.5 px-4 text-left whitespace-nowrap">
                        <div className="flex items-center gap-2">
                          <Avatar name={row.collectedBy} size="xs" className="shrink-0" />
                          <div>
                            <div className="font-bold text-[#0B1F3A] text-xs">{row.collectedBy}</div>
                            {row.collectorId && (
                              <div className="text-[10.5px] font-mono text-slate-400">
                                {row.collectorId}
                              </div>
                            )}
                          </div>
                        </div>
                      </td>
                      <td className="py-3.5 px-4 text-right whitespace-nowrap">
                        <div className="font-manrope font-extrabold text-sm text-emerald-700 tabular-nums">
                          {fmt(row.advanceAmount)}
                        </div>
                        <div className="text-[10.5px] text-slate-500 font-medium mt-0.5 tabular-nums">
                          {row.regularEmi > 0 ? `EMI: ${fmt(row.regularEmi)}` : `${row.installmentsCovered} Inst.`}
                        </div>
                      </td>
                      <td className="py-3.5 px-4 text-left whitespace-nowrap">
                        <span className="px-2 py-0.5 rounded bg-slate-100 font-mono text-xs text-[#0B1F3A] font-bold border border-slate-200 block w-fit">
                          {row.receiptNumber}
                        </span>
                        <div className="text-[10.5px] text-slate-500 font-semibold mt-1">
                          {row.paymentMode}
                        </div>
                      </td>
                      <td className="py-3.5 px-4 text-left">
                        <div className="font-semibold text-slate-700 text-xs">{row.branchName}</div>
                        <div className="text-[10.5px] text-slate-500 truncate max-w-[200px]" title={row.remarks}>
                          {row.remarks}
                        </div>
                      </td>
                      <td className="py-3.5 px-4 text-center whitespace-nowrap">
                        <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-bold bg-emerald-50 text-emerald-700 border border-emerald-200">
                          <span className="w-1.5 h-1.5 rounded-full bg-emerald-600" />
                          <span>Advance</span>
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
                <tfoot>
                  <tr className="bg-[#0B1F3A]/[0.04] border-t-2 border-slate-300 font-bold">
                    <td colSpan={4} className="py-3.5 px-5 text-left text-xs text-[#0B1F3A] uppercase tracking-wider">
                      Grand Total ({filteredAdvanceRows.length} Advance Receipts • {filteredAdvanceMemberSummaries.length} Members)
                    </td>
                    <td className="py-3.5 px-4 text-right text-sm font-extrabold text-emerald-700 tabular-nums">
                      {fmt(filteredAdvanceRows.reduce((s, r) => s + r.advanceAmount, 0))}
                    </td>
                    <td colSpan={3} className="py-3.5 px-4 text-xs text-slate-600">
                      Cash: {fmt(filteredAdvanceRows.filter((r) => !/upi|bank|neft|imps|rtgs|digital|online/i.test(r.paymentMode || '')).reduce((s, r) => s + r.advanceAmount, 0))} •
                      UPI/Bank: {fmt(filteredAdvanceRows.filter((r) => /upi|bank|neft|imps|rtgs|digital|online/i.test(r.paymentMode || '')).reduce((s, r) => s + r.advanceAmount, 0))}
                    </td>
                  </tr>
                </tfoot>
              </table>
            )}
          </div>
        )}

        {/* ── 3. DAILY OVERALL REPORT (ALL-BRANCH COMBINED + BRANCH-BY-BRANCH, EXCLUDES ATTENDANCE) ── */}
        {reportKey === 'daily' && (
          <div className="w-full">
            {dailyOpViewMode === 'branch_overall' ? (
              filteredDailyOverallBranches.length === 0 ? (
                <EmptyState
                  message="No branch records match your filter criteria for this period. Staff attendance is tracked separately in Attendance Report."
                  onClear={() => setSearchQuery('')}
                />
              ) : (
                <div>
                  {/* Zero-Clip 6-Column Full-Bleed Table */}
                  <div className="overflow-x-auto w-full [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
                    <table className="w-full text-left text-xs border-collapse font-body">
                      <thead>
                        <tr className="border-b border-[#E6D5A7]/70 bg-[#FAF8F3] text-[#7A5A0B] font-bold text-[10.5px] uppercase tracking-[0.07em] select-none">
                          <th className="py-3 px-4 pl-6 text-left whitespace-nowrap">Branch &amp; Manager</th>
                          <th className="py-3 px-4 text-right whitespace-nowrap">Overall Collection</th>
                          <th className="py-3 px-4 text-right whitespace-nowrap">Pending Collection</th>
                          <th className="py-3 px-4 text-right whitespace-nowrap">New / Renewal</th>
                          <th className="py-3 px-4 text-right whitespace-nowrap">Vertical Split</th>
                          <th className="py-3 px-4 pr-6 text-right whitespace-nowrap">Total Disbursed</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {filteredDailyOverallBranches.map((b, idx) => (
                          <tr
                            key={b.branchId}
                            className={`hover:bg-[#FAF8F3]/60 transition-colors align-middle ${
                              idx % 2 === 1 ? 'bg-slate-50/40' : 'bg-white'
                            }`}
                          >
                            <td className="py-3.5 px-4 pl-6 text-left whitespace-nowrap">
                              <div className="flex items-center gap-2">
                                <span className="font-manrope font-bold text-[10.5px] px-2 py-0.5 rounded bg-[#FAF8F3] text-[#7A5A0B] border border-[#E6D5A7] tabular-nums">
                                  {b.branchCode}
                                </span>
                                <span className="font-jakarta font-bold text-[#0B1F3A] text-xs">
                                  {b.branchName}
                                </span>
                              </div>
                              <div className="text-[11px] text-slate-500 mt-0.5 pl-0.5">
                                Manager: <strong className="text-slate-700">{b.manager}</strong>
                                {b.city && b.city !== '-' ? ` • ${b.city}` : ''}
                              </div>
                            </td>

                            <td className="py-3.5 px-4 text-right whitespace-nowrap font-manrope tabular-nums">
                              <div className="font-extrabold text-emerald-700 text-xs">
                                {fmt(b.totalCollectionAmount)}
                              </div>
                              <div className="text-[10.5px] text-slate-400">
                                {b.totalCollectionCount} receipts
                              </div>
                            </td>

                            <td className="py-3.5 px-4 text-right whitespace-nowrap font-manrope tabular-nums">
                              <div className="font-bold text-rose-700 text-xs">
                                {fmt(b.pendingCollectionAmount)}
                              </div>
                              <div className="text-[10.5px] text-slate-400">
                                {b.pendingCollectionCount} pending
                              </div>
                            </td>

                            <td className="py-3.5 px-4 text-right whitespace-nowrap font-manrope tabular-nums">
                              <div className="font-bold text-emerald-800 text-xs">
                                New: {b.newCustomerLoansCount} ({fmt(b.newCustomerLoansAmount)})
                              </div>
                              <div className="font-bold text-amber-800 text-[11px] mt-0.5">
                                Ren: {b.renewalLoansCount} ({fmt(b.renewalLoansAmount)})
                              </div>
                            </td>

                            <td className="py-3.5 px-4 text-right whitespace-nowrap font-manrope tabular-nums">
                              <div className="text-[11px] font-semibold text-slate-700">
                                Grp {b.groupLoansCount} ({fmt(b.groupLoansAmount)}) • BL{' '}
                                {b.businessLoansCount} ({fmt(b.businessLoansAmount)})
                              </div>
                              <div className="text-[11px] font-semibold text-[#9A7209] mt-0.5">
                                GL {b.goldLoansCount} ({fmt(b.goldLoansAmount)})
                              </div>
                            </td>

                            <td className="py-3.5 px-4 pr-6 text-right whitespace-nowrap font-manrope tabular-nums">
                              <div className="font-extrabold text-[#0B1F3A] text-xs">
                                {fmt(b.totalDisbursedAmount)}
                              </div>
                              <div className="text-[10.5px] text-slate-500">
                                {b.totalDisbursedCount} loans
                              </div>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                      <tfoot>
                        <tr className="bg-[#0B1F3A] text-white font-bold text-xs">
                          <td className="py-3.5 px-4 pl-6 text-left whitespace-nowrap">
                            <div className="text-[#F5D061] font-extrabold uppercase tracking-wider">
                              ALL BRANCHES COMBINED
                            </div>
                            <div className="text-[10.5px] text-slate-300 font-normal font-manrope tabular-nums">
                              {dailyOverallFilteredTotal.branchCount}{' '}
                              {dailyOverallFilteredTotal.branchCount === 1 ? 'Branch' : 'Branches'} (
                              {dailyOverallFilteredTotal.activeBranchesCount} Active)
                            </div>
                          </td>
                          <td className="py-3.5 px-4 text-right whitespace-nowrap font-manrope tabular-nums">
                            <div className="text-[#F5D061] font-extrabold">
                              {fmt(dailyOverallFilteredTotal.totalCollectionAmount)}
                            </div>
                            <div className="text-[10.5px] text-slate-300 font-normal">
                              {dailyOverallFilteredTotal.totalCollectionCount} receipts
                            </div>
                          </td>
                          <td className="py-3.5 px-4 text-right whitespace-nowrap font-manrope tabular-nums">
                            <div className="text-rose-300 font-extrabold">
                              {fmt(dailyOverallFilteredTotal.pendingCollectionAmount)}
                            </div>
                            <div className="text-[10.5px] text-slate-300 font-normal">
                              {dailyOverallFilteredTotal.pendingCollectionCount} pending
                            </div>
                          </td>
                          <td className="py-3.5 px-4 text-right whitespace-nowrap font-manrope tabular-nums">
                            <div className="text-emerald-300">
                              New: {dailyOverallFilteredTotal.newCustomerLoansCount} (
                              {fmt(dailyOverallFilteredTotal.newCustomerLoansAmount)})
                            </div>
                            <div className="text-amber-300 text-[11px] mt-0.5">
                              Ren: {dailyOverallFilteredTotal.renewalLoansCount} (
                              {fmt(dailyOverallFilteredTotal.renewalLoansAmount)})
                            </div>
                          </td>
                          <td className="py-3.5 px-4 text-right whitespace-nowrap font-manrope tabular-nums">
                            <div className="text-[11px] font-semibold text-slate-200">
                              Grp {dailyOverallFilteredTotal.groupLoansCount} (
                              {fmt(dailyOverallFilteredTotal.groupLoansAmount)}) • BL{' '}
                              {dailyOverallFilteredTotal.businessLoansCount} (
                              {fmt(dailyOverallFilteredTotal.businessLoansAmount)})
                            </div>
                            <div className="text-[11px] font-semibold text-[#F5D061] mt-0.5">
                              GL {dailyOverallFilteredTotal.goldLoansCount} (
                              {fmt(dailyOverallFilteredTotal.goldLoansAmount)})
                            </div>
                          </td>
                          <td className="py-3.5 px-4 pr-6 text-right whitespace-nowrap font-manrope tabular-nums">
                            <div className="text-[#F5D061] font-extrabold">
                              {fmt(dailyOverallFilteredTotal.totalDisbursedAmount)}
                            </div>
                            <div className="text-[10.5px] text-slate-300 font-normal">
                              {dailyOverallFilteredTotal.totalDisbursedCount} loans
                            </div>
                          </td>
                        </tr>
                      </tfoot>
                    </table>
                  </div>

                  {/* Branch-Wise Adaptive Separate Breakdown */}
                  <div className="p-5 sm:p-6 border-t border-slate-100 space-y-4">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <h3 className="text-xs font-extrabold text-[#0B1F3A] uppercase tracking-[0.07em] flex items-center gap-2">
                        <Building2 size={15} className="text-[#9A7209]" />
                        <span>Branch-Wise Separate Breakdown ({dailyOverallReport.periodLabel})</span>
                      </h3>
                      <span className="text-[11px] font-manrope font-semibold text-slate-500 tabular-nums">
                        {filteredDailyOverallBranches.length}{' '}
                        {filteredDailyOverallBranches.length === 1 ? 'Branch' : 'Branches'} Shown
                      </span>
                    </div>

                    <div
                      className={`grid gap-4 ${
                        filteredDailyOverallBranches.length === 1
                          ? 'grid-cols-1'
                          : filteredDailyOverallBranches.length === 2
                            ? 'grid-cols-1 lg:grid-cols-2'
                            : 'grid-cols-1 md:grid-cols-2 xl:grid-cols-3'
                      }`}
                    >
                      {filteredDailyOverallBranches.map((b) => {
                        const isSingle = filteredDailyOverallBranches.length === 1;
                        return (
                          <div
                            key={`card-${b.branchId}`}
                            className="bg-white rounded-2xl border border-slate-200/90 shadow-[0_2px_10px_rgba(11,31,58,0.04)] hover:border-slate-300 transition-all overflow-hidden"
                          >
                            {/* Tier 1: Branch Header & Vertical Split Badges */}
                            <div className="px-5 py-3.5 flex flex-wrap items-center justify-between gap-3">
                              <div>
                                <div className="flex items-center gap-2 flex-wrap">
                                  <span className="font-manrope text-[10.5px] font-bold px-2 py-0.5 rounded bg-[#0B1F3A] text-[#F5D061] tabular-nums">
                                    {b.branchCode}
                                  </span>
                                  <span className="font-jakarta font-bold text-sm text-[#0B1F3A]">
                                    {b.branchName}
                                  </span>
                                </div>
                                <div className="text-[11px] text-slate-500 mt-1">
                                  BM: <strong className="text-slate-700">{b.manager}</strong>
                                  {b.city && b.city !== '-' ? ` • ${b.city}` : ''}
                                </div>
                              </div>

                              <div className="flex flex-wrap items-center gap-1.5 font-manrope tabular-nums">
                                <span className="px-2 py-0.5 rounded-md bg-blue-50 text-blue-800 border border-blue-200/80 text-[10.5px] font-semibold">
                                  Group: {b.groupLoansCount} ({fmt(b.groupLoansAmount)})
                                </span>
                                <span className="px-2 py-0.5 rounded-md bg-emerald-50 text-emerald-800 border border-emerald-200/80 text-[10.5px] font-semibold">
                                  Business: {b.businessLoansCount} ({fmt(b.businessLoansAmount)})
                                </span>
                                <span className="px-2 py-0.5 rounded-md bg-[#FAF8F3] text-[#7A5A0B] border border-[#E6D5A7] text-[10.5px] font-semibold">
                                  Gold: {b.goldLoansCount} ({fmt(b.goldLoansAmount)})
                                </span>
                                <span
                                  className={`px-2.5 py-0.5 rounded-full text-[10.5px] font-semibold border ${
                                    b.hasActivity
                                      ? 'bg-emerald-50 text-emerald-700 border-emerald-200/80'
                                      : 'bg-slate-100 text-slate-500 border-slate-200/80'
                                  }`}
                                >
                                  {b.hasActivity ? 'Active Today' : 'No Activity'}
                                </span>
                              </div>
                            </div>

                            {/* Tier 2: Full-Bleed Warm-Ivory Divided Financial Strip */}
                            <div
                              className={`border-t border-slate-200/80 bg-[#FAF8F3]/55 grid grid-cols-2 ${
                                isSingle ? 'lg:grid-cols-4' : 'sm:grid-cols-2'
                              } divide-y sm:divide-y-0 sm:divide-x divide-slate-200/80`}
                            >
                              <div className="px-5 py-3.5 space-y-1">
                                <div className="text-[10px] font-bold text-slate-500 uppercase tracking-[0.07em]">
                                  Overall Collection
                                </div>
                                <div className="font-manrope font-extrabold text-emerald-700 text-[15px] tabular-nums">
                                  {fmt(b.totalCollectionAmount)}
                                </div>
                                <div className="text-[11px] text-slate-500 font-manrope tabular-nums">
                                  {b.totalCollectionCount} receipts
                                </div>
                              </div>

                              <div className="px-5 py-3.5 space-y-1">
                                <div className="text-[10px] font-bold text-slate-500 uppercase tracking-[0.07em]">
                                  Pending Collection
                                </div>
                                <div className="font-manrope font-extrabold text-rose-700 text-[15px] tabular-nums">
                                  {fmt(b.pendingCollectionAmount)}
                                </div>
                                <div className="text-[11px] text-slate-500 font-manrope tabular-nums">
                                  {b.pendingCollectionCount} pending accounts
                                </div>
                              </div>

                              <div className="px-5 py-3.5 space-y-1">
                                <div className="text-[10px] font-bold text-slate-500 uppercase tracking-[0.07em]">
                                  New Customer Loans
                                </div>
                                <div className="font-manrope font-extrabold text-emerald-800 text-[14px] tabular-nums">
                                  {b.newCustomerLoansCount} • {fmt(b.newCustomerLoansAmount)}
                                </div>
                              </div>

                              <div className="px-5 py-3.5 space-y-1">
                                <div className="text-[10px] font-bold text-slate-500 uppercase tracking-[0.07em]">
                                  Renewal (Old Cust.)
                                </div>
                                <div className="font-manrope font-extrabold text-amber-800 text-[14px] tabular-nums">
                                  {b.renewalLoansCount} • {fmt(b.renewalLoansAmount)}
                                </div>
                              </div>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                </div>
              )
            ) : dailyOpViewMode === 'daily_summary' ? (
              filteredDailyOpSummaries.length === 0 ? (
                <EmptyState
                  message="No operational records match your filter criteria for this period. Staff attendance is tracked separately in Attendance Report."
                  onClear={() => {
                    setSearchQuery('');
                    setDailyOpCategory('all');
                  }}
                />
              ) : (
                <table className="w-full text-left text-xs border-collapse min-w-[1060px] font-sans">
                  <thead>
                    <tr className="border-b border-[#E2E8F0] bg-slate-50/80 text-slate-600 font-bold text-[11px] uppercase tracking-wider select-none">
                      <th className="py-3.5 px-5 text-left whitespace-nowrap">Date &amp; Day</th>
                      <th className="py-3.5 px-4 text-right whitespace-nowrap">Collections</th>
                      <th className="py-3.5 px-4 text-right whitespace-nowrap">Loans Disbursed</th>
                      <th className="py-3.5 px-4 text-right whitespace-nowrap">Pending / NC</th>
                      <th className="py-3.5 px-4 text-right whitespace-nowrap">Fixed Deposits</th>
                      <th className="py-3.5 px-4 text-center whitespace-nowrap">Closings</th>
                      <th className="py-3.5 px-5 text-center whitespace-nowrap">Total Activities</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#F1F5F9]">
                    {filteredDailyOpSummaries.map((d, idx) => (
                      <tr
                        key={d.rawDate}
                        className={`hover:bg-blue-50/40 transition-colors align-middle ${
                          idx % 2 === 1 ? 'bg-slate-50/30' : 'bg-white'
                        }`}
                      >
                        <td className="py-3.5 px-5 text-left whitespace-nowrap">
                          <div className="font-bold text-[#0B1F3A] font-mono text-xs">{d.dateDisplay}</div>
                          <div className="text-[11px] text-slate-400 font-semibold">{d.dayOfWeek}</div>
                        </td>
                        <td className="py-3.5 px-4 text-right whitespace-nowrap tabular-nums">
                          <div className="font-bold text-emerald-700">{fmt(d.collectionsAmount)}</div>
                          <div className="text-[10.5px] text-slate-400">{d.collectionsCount} receipts</div>
                        </td>
                        <td className="py-3.5 px-4 text-right whitespace-nowrap tabular-nums">
                          <div className="font-bold text-blue-700">{fmt(d.disbursedAmount)}</div>
                          <div className="text-[10.5px] text-slate-400">{d.disbursedCount} loans</div>
                        </td>
                        <td className="py-3.5 px-4 text-right whitespace-nowrap tabular-nums">
                          <div className="font-bold text-rose-700">{fmt(d.pendingAmount)}</div>
                          <div className="text-[10.5px] text-slate-400">{d.pendingCount} due</div>
                        </td>
                        <td className="py-3.5 px-4 text-right whitespace-nowrap tabular-nums">
                          <div className="font-bold text-amber-800">{fmt(d.fdAmount)}</div>
                          <div className="text-[10.5px] text-slate-400">{d.fdCount} FDs</div>
                        </td>
                        <td className="py-3.5 px-4 text-center whitespace-nowrap">
                          <span className="px-2.5 py-1 rounded-full bg-slate-100 text-[#0B1F3A] border border-slate-200 font-bold text-xs tabular-nums">
                            {d.closingsCount}
                          </span>
                        </td>
                        <td className="py-3.5 px-5 text-center whitespace-nowrap">
                          <span className="px-2.5 py-1 rounded-full bg-[#0B1F3A] text-[#F5D061] font-bold text-xs tabular-nums">
                            {d.totalEvents}
                          </span>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                  <tfoot>
                    <tr className="bg-[#0B1F3A]/[0.04] border-t-2 border-slate-300 font-bold text-xs">
                      <td className="py-3.5 px-5 text-left text-[#0B1F3A] uppercase tracking-wider">
                        Grand Total ({filteredDailyOpSummaries.length} Days)
                      </td>
                      <td className="py-3.5 px-4 text-right text-emerald-700 tabular-nums">
                        {fmt(filteredDailyOpSummaries.reduce((s, d) => s + d.collectionsAmount, 0))}
                      </td>
                      <td className="py-3.5 px-4 text-right text-blue-700 tabular-nums">
                        {fmt(filteredDailyOpSummaries.reduce((s, d) => s + d.disbursedAmount, 0))}
                      </td>
                      <td className="py-3.5 px-4 text-right text-rose-700 tabular-nums">
                        {fmt(filteredDailyOpSummaries.reduce((s, d) => s + d.pendingAmount, 0))}
                      </td>
                      <td className="py-3.5 px-4 text-right text-amber-800 tabular-nums">
                        {fmt(filteredDailyOpSummaries.reduce((s, d) => s + d.fdAmount, 0))}
                      </td>
                      <td className="py-3.5 px-4 text-center text-[#0B1F3A] tabular-nums">
                        {filteredDailyOpSummaries.reduce((s, d) => s + d.closingsCount, 0)}
                      </td>
                      <td className="py-3.5 px-5 text-center text-[#0B1F3A] tabular-nums">
                        {filteredDailyOpSummaries.reduce((s, d) => s + d.totalEvents, 0)}
                      </td>
                    </tr>
                  </tfoot>
                </table>
              )
            ) : groupedDailyOpSections.length === 0 ? (
              <EmptyState
                message="No operational records match your filter criteria for this period. Staff attendance is tracked separately in Attendance Report."
                onClear={() => {
                  setSearchQuery('');
                  setDailyOpCategory('all');
                }}
              />
            ) : (
              <table className="w-full text-left text-xs border-collapse min-w-[1220px] font-sans">
                <thead>
                  <tr className="border-b border-[#E2E8F0] bg-slate-50/80 text-slate-600 font-bold text-[11px] uppercase tracking-wider select-none">
                    <th className="py-3.5 px-5 text-left whitespace-nowrap min-w-[135px]">Date &amp; Time</th>
                    <th className="py-3.5 px-4 text-left whitespace-nowrap min-w-[175px]">Activity Type</th>
                    <th className="py-3.5 px-4 text-left whitespace-nowrap min-w-[140px]">Reference / ID</th>
                    <th className="py-3.5 px-4 text-left whitespace-nowrap min-w-[230px]">Party &amp; Details</th>
                    <th className="py-3.5 px-4 text-right whitespace-nowrap min-w-[130px]">Amount</th>
                    <th className="py-3.5 px-4 text-left whitespace-nowrap min-w-[165px]">Handled By</th>
                    <th className="py-3.5 px-4 text-left whitespace-nowrap min-w-[155px]">Branch</th>
                    <th className="py-3.5 px-4 text-center whitespace-nowrap min-w-[115px]">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#F1F5F9]">
                  {groupedDailyOpSections.map((section) => (
                    <React.Fragment key={section.rawDate}>
                      <tr className="bg-[#0B1F3A]/[0.04] border-y border-slate-200">
                        <td colSpan={8} className="py-2.5 px-5">
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <div className="flex items-center gap-2.5">
                              <Calendar size={14} className="text-[#D4AF37]" />
                              <span className="font-extrabold text-[#0B1F3A] text-xs">
                                {section.dateDisplay}
                              </span>
                              <span className="px-2 py-0.5 rounded-md bg-[#0B1F3A] text-[#F5D061] font-mono text-[10.5px] font-bold">
                                {section.dayOfWeek}
                              </span>
                            </div>
                            <div className="flex items-center gap-2 flex-wrap">
                              <span className="px-2.5 py-0.5 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200 text-[11px] font-bold tabular-nums">
                                Collected: {fmt(section.collectionsAmount)}
                              </span>
                              <span className="px-2.5 py-0.5 rounded-full bg-blue-50 text-blue-700 border border-blue-200 text-[11px] font-bold tabular-nums">
                                Disbursed: {fmt(section.disbursedAmount)}
                              </span>
                              {section.pendingAmount > 0 && (
                                <span className="px-2.5 py-0.5 rounded-full bg-rose-50 text-rose-700 border border-rose-200 text-[11px] font-bold tabular-nums">
                                  Pending: {fmt(section.pendingAmount)}
                                </span>
                              )}
                              <span className="px-2.5 py-0.5 rounded-full bg-slate-100 text-slate-700 border border-slate-200 text-[11px] font-semibold">
                                {section.rows.length} Activities
                              </span>
                            </div>
                          </div>
                        </td>
                      </tr>
                      {section.rows.map((d, idx) => {
                        const badgeClass = DAILY_CATEGORY_BADGES[d.category];
                        return (
                          <tr
                            key={d.id}
                            className={`hover:bg-blue-50/40 transition-colors group align-middle ${
                              idx % 2 === 1 ? 'bg-slate-50/30' : 'bg-white'
                            }`}
                          >
                            <td className="py-3.5 px-5 text-left whitespace-nowrap">
                              <div className="font-bold text-[#0B1F3A] font-mono text-xs">
                                {d.dateDisplay}
                              </div>
                              <div className="text-[11px] text-slate-400 font-mono mt-0.5">
                                {d.time}
                              </div>
                            </td>
                            <td className="py-3.5 px-4 text-left whitespace-nowrap">
                              <div className="flex flex-col items-start gap-1">
                                <span className={`inline-flex items-center px-2.5 py-1 rounded-lg text-[11px] font-bold border ${badgeClass}`}>
                                  {d.activityType}
                                </span>
                                {d.loanCustomerType && (
                                  <span
                                    className={`inline-flex items-center px-2 py-0.5 rounded-md text-[10px] font-bold border ${
                                      d.loanCustomerType === 'Renewal (Old Customer)'
                                        ? 'bg-amber-50 text-amber-800 border-amber-200'
                                        : 'bg-emerald-50 text-emerald-700 border-emerald-200'
                                    }`}
                                  >
                                    {d.loanCustomerType}
                                  </span>
                                )}
                              </div>
                            </td>
                            <td className="py-3.5 px-4 text-left whitespace-nowrap">
                              <span className="px-2 py-0.5 rounded bg-slate-100 font-mono text-xs text-slate-700 border border-slate-200">
                                {d.reference}
                              </span>
                            </td>
                            <td className="py-3.5 px-4 text-left">
                              <div className="font-bold text-[#0B1F3A] text-xs">{d.party}</div>
                              <div className="text-[11px] text-slate-500 mt-0.5">{d.subDetail}</div>
                            </td>
                            <td className="py-3.5 px-4 text-right whitespace-nowrap">
                              <span className="font-manrope font-extrabold text-sm text-[#0B1F3A] tabular-nums">
                                {d.amount > 0 ? fmt(d.amount) : '-'}
                              </span>
                            </td>
                            <td className="py-3.5 px-4 text-left whitespace-nowrap">
                              <span className="font-semibold text-slate-700 text-xs">{d.handledBy}</span>
                            </td>
                            <td className="py-3.5 px-4 text-left whitespace-nowrap">
                              <span className="font-semibold text-slate-700">{d.branchName}</span>
                            </td>
                            <td className="py-3.5 px-4 text-center whitespace-nowrap">
                              <span className="inline-flex items-center px-2.5 py-1 rounded-full text-[11px] font-bold bg-slate-100 text-[#0B1F3A] border border-slate-200">
                                {d.status}
                              </span>
                            </td>
                          </tr>
                        );
                      })}
                    </React.Fragment>
                  ))}
                </tbody>
              </table>
            )}
          </div>
        )}

        {/* ── 4. MONTHLY REPORT TABLE ── */}
        {reportKey === 'monthly' && (
          <div className="overflow-x-auto w-full custom-scrollbar">
            {filteredMonthlyRows.length === 0 ? (
              <EmptyState message="No monthly records match your filter criteria." onClear={() => setSearchQuery('')} />
            ) : (
              <table className="w-full text-left text-xs border-collapse min-w-[1100px] font-sans">
                <thead>
                  <tr className="border-b border-[#E2E8F0] bg-slate-50/80 text-slate-600 font-bold text-[11px] uppercase tracking-wider select-none">
                    <th className="py-3.5 px-5 text-left whitespace-nowrap min-w-[220px]">Branch Office</th>
                    <th className="py-3.5 px-4 text-center whitespace-nowrap min-w-[140px]">Borrowers</th>
                    <th className="py-3.5 px-4 text-center whitespace-nowrap min-w-[150px]">Disbursed Loans</th>
                    <th className="py-3.5 px-4 text-right whitespace-nowrap min-w-[180px]">Total Disbursed</th>
                    <th className="py-3.5 px-4 text-right whitespace-nowrap min-w-[180px]">Total Collected</th>
                    <th className="py-3.5 px-4 text-right whitespace-nowrap min-w-[180px]">Outstanding</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#F1F5F9]">
                  {filteredMonthlyRows.map((m, idx) => (
                    <tr
                      key={m.branchId}
                      className={`hover:bg-blue-50/40 transition-colors group align-middle ${
                        idx % 2 === 1 ? 'bg-slate-50/30' : 'bg-white'
                      }`}
                    >
                      <td className="py-3.5 px-5 text-left whitespace-nowrap min-w-[220px]">
                        <div className="flex items-center gap-2 font-bold text-[#0B1F3A] text-xs">
                          <Building2 size={14} className="text-[#D4AF37]" />
                          <span>{m.branchName}</span>
                        </div>
                      </td>
                      <td className="py-3.5 px-4 text-center whitespace-nowrap min-w-[140px]">
                        <span className="font-manrope font-bold text-xs text-[#0B1F3A]">{m.activeBorrowers}</span>
                      </td>
                      <td className="py-3.5 px-4 text-center whitespace-nowrap min-w-[150px]">
                        <span className="font-manrope font-bold text-xs text-[#0B1F3A]">{m.loansDisbursedCount}</span>
                      </td>
                      <td className="py-3.5 px-4 text-right whitespace-nowrap min-w-[180px]">
                        <span className="font-manrope font-bold text-xs text-[#0B1F3A] tabular-nums">
                          {fmt(m.totalDisbursedAmount)}
                        </span>
                      </td>
                      <td className="py-3.5 px-4 text-right whitespace-nowrap min-w-[180px]">
                        <span className="font-manrope font-bold text-xs text-emerald-700 tabular-nums">
                          {fmt(m.totalCollectedAmount)}
                        </span>
                      </td>
                      <td className="py-3.5 px-4 text-right whitespace-nowrap min-w-[180px]">
                        <span className="font-manrope font-bold text-xs text-rose-700 tabular-nums">
                          {fmt(m.outstandingBalance)}
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
        )}

        {/* ── 5. PENDING REPORT TABLE ── */}
        {reportKey === 'pending' && (
          <div className="overflow-x-auto w-full custom-scrollbar">
            {filteredPendingRows.length === 0 ? (
              <EmptyState message="No pending collection records match your filter criteria." onClear={() => setSearchQuery('')} />
            ) : (
              <table className="w-full text-left text-xs border-collapse min-w-[1150px] font-sans">
                <thead>
                  <tr className="border-b border-[#E2E8F0] bg-slate-50/80 text-slate-600 font-bold text-[11px] uppercase tracking-wider select-none">
                    <th className="py-3.5 px-5 text-left whitespace-nowrap min-w-[240px]">Customer</th>
                    <th className="py-3.5 px-4 text-left whitespace-nowrap min-w-[140px]">Loan ID</th>
                    <th className="py-3.5 px-4 text-right whitespace-nowrap min-w-[150px]">Pending Due</th>
                    <th className="py-3.5 px-4 text-left whitespace-nowrap min-w-[200px]">Customer Relationship Officer (CRO)</th>
                    <th className="py-3.5 px-4 text-left whitespace-nowrap min-w-[180px]">Reason / Status</th>
                    <th className="py-3.5 px-4 text-left whitespace-nowrap min-w-[180px]">Branch</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#F1F5F9]">
                  {filteredPendingRows.map((p, idx) => (
                    <tr
                      key={p.id}
                      className={`hover:bg-blue-50/40 transition-colors group align-middle ${
                        idx % 2 === 1 ? 'bg-slate-50/30' : 'bg-white'
                      }`}
                    >
                      <td className="py-3.5 px-5 text-left whitespace-nowrap min-w-[240px]">
                        <div className="flex items-center gap-3">
                          <Avatar name={p.customerName} size="sm" className="shrink-0 ring-1 ring-slate-200/80 shadow-2xs" />
                          <div>
                            <div className="font-bold text-[#0B1F3A] text-xs">{p.customerName}</div>
                            <div className="text-[11px] text-slate-400 font-mono mt-0.5">{p.id}</div>
                          </div>
                        </div>
                      </td>
                      <td className="py-3.5 px-4 text-left whitespace-nowrap min-w-[140px]">
                        <span className="font-mono text-xs font-bold text-[#0B1F3A]">{p.loanId}</span>
                      </td>
                      <td className="py-3.5 px-4 text-right whitespace-nowrap min-w-[150px]">
                        <span className="font-manrope font-bold text-sm text-rose-700 tabular-nums">
                          {fmt(p.pendingAmount)}
                        </span>
                      </td>
                      <td className="py-3.5 px-4 text-left whitespace-nowrap min-w-[200px]">
                        <div className="flex items-center gap-2">
                          <Avatar name={p.agentName} size="xs" className="shrink-0" />
                          <span className="font-semibold text-[#0B1F3A] text-xs">{p.agentName}</span>
                        </div>
                      </td>
                      <td className="py-3.5 px-4 text-left whitespace-nowrap min-w-[180px]">
                        <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[10.5px] font-bold bg-amber-50 text-amber-800 border border-amber-200">
                          <AlertTriangle size={10} className="text-amber-600" />
                          <span>{p.ncReasonCode}</span>
                        </span>
                      </td>
                      <td className="py-3.5 px-4 text-left whitespace-nowrap min-w-[180px]">
                        <span className="font-semibold text-slate-700">{p.branchName}</span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
        )}

        {/* ── 6. OUTSTANDING REPORT TABLE ── */}
        {reportKey === 'outstanding' && (
          <div className="overflow-x-auto w-full custom-scrollbar">
            {filteredOutstandingRows.length === 0 ? (
              <EmptyState message="No outstanding loan records match your filter criteria." onClear={() => setSearchQuery('')} />
            ) : (
              <table className="w-full text-left text-xs border-collapse min-w-[1150px] font-sans">
                <thead>
                  <tr className="border-b border-[#E2E8F0] bg-slate-50/80 text-slate-600 font-bold text-[11px] uppercase tracking-wider select-none">
                    <th className="py-3.5 px-5 text-left whitespace-nowrap min-w-[140px]">Loan ID</th>
                    <th className="py-3.5 px-5 text-left whitespace-nowrap min-w-[240px]">Customer</th>
                    <th className="py-3.5 px-4 text-left whitespace-nowrap min-w-[160px]">Plan</th>
                    <th className="py-3.5 px-4 text-right whitespace-nowrap min-w-[150px]">Sanctioned</th>
                    <th className="py-3.5 px-4 text-right whitespace-nowrap min-w-[150px]">Repaid</th>
                    <th className="py-3.5 px-4 text-right whitespace-nowrap min-w-[160px]">Outstanding</th>
                    <th className="py-3.5 px-4 text-left whitespace-nowrap min-w-[180px]">Branch</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#F1F5F9]">
                  {filteredOutstandingRows.map((o, idx) => (
                    <tr
                      key={o.loanId}
                      className={`hover:bg-blue-50/40 transition-colors group align-middle ${
                        idx % 2 === 1 ? 'bg-slate-50/30' : 'bg-white'
                      }`}
                    >
                      <td className="py-3.5 px-5 text-left whitespace-nowrap min-w-[140px]">
                        <span className="font-mono font-bold text-xs text-[#0B1F3A]">{o.loanId}</span>
                      </td>
                      <td className="py-3.5 px-5 text-left whitespace-nowrap min-w-[240px]">
                        <div className="flex items-center gap-3">
                          <Avatar name={o.customerName} size="sm" className="shrink-0 ring-1 ring-slate-200/80 shadow-2xs" />
                          <div className="font-bold text-[#0B1F3A] text-xs">{o.customerName}</div>
                        </div>
                      </td>
                      <td className="py-3.5 px-4 text-left whitespace-nowrap min-w-[160px]">
                        <span className="px-2 py-0.5 rounded bg-slate-100 font-semibold text-xs text-slate-700 border border-slate-200">
                          {o.planName}
                        </span>
                      </td>
                      <td className="py-3.5 px-4 text-right whitespace-nowrap min-w-[150px]">
                        <span className="font-manrope font-semibold text-xs text-[#0B1F3A] tabular-nums">
                          {fmt(o.sanctionedAmount)}
                        </span>
                      </td>
                      <td className="py-3.5 px-4 text-right whitespace-nowrap min-w-[150px]">
                        <span className="font-manrope font-semibold text-xs text-emerald-700 tabular-nums">
                          {fmt(o.repaidAmount)}
                        </span>
                      </td>
                      <td className="py-3.5 px-4 text-right whitespace-nowrap min-w-[160px]">
                        <span className="font-manrope font-bold text-sm text-rose-700 tabular-nums">
                          {fmt(o.outstandingAmount)}
                        </span>
                      </td>
                      <td className="py-3.5 px-4 text-left whitespace-nowrap min-w-[180px]">
                        <span className="font-semibold text-slate-700">{o.branchName}</span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
        )}

        {/* ── 7. LOAN REPORT TABLE ── */}
        {reportKey === 'loan' && (
          <div className="overflow-x-auto w-full custom-scrollbar">
            {filteredLoanRows.length === 0 ? (
              <EmptyState message="No loan records match your filter criteria." onClear={() => setSearchQuery('')} />
            ) : (
              <table className="w-full text-left text-xs border-collapse min-w-[1100px] font-sans">
                <thead>
                  <tr className="border-b border-[#E2E8F0] bg-slate-50/80 text-slate-600 font-bold text-[11px] uppercase tracking-wider select-none">
                    <th className="py-3.5 px-5 text-left whitespace-nowrap min-w-[140px]">Loan ID</th>
                    <th className="py-3.5 px-5 text-left whitespace-nowrap min-w-[240px]">Customer</th>
                    <th className="py-3.5 px-4 text-left whitespace-nowrap min-w-[160px]">Plan</th>
                    <th className="py-3.5 px-4 text-center whitespace-nowrap min-w-[120px]">Status</th>
                    <th className="py-3.5 px-4 text-right whitespace-nowrap min-w-[160px]">Outstanding</th>
                    <th className="py-3.5 px-4 text-left whitespace-nowrap min-w-[180px]">Branch</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#F1F5F9]">
                  {filteredLoanRows.map((l, idx) => (
                    <tr
                      key={l.id}
                      className={`hover:bg-blue-50/40 transition-colors group align-middle ${
                        idx % 2 === 1 ? 'bg-slate-50/30' : 'bg-white'
                      }`}
                    >
                      <td className="py-3.5 px-5 text-left whitespace-nowrap min-w-[140px]">
                        <span className="font-mono font-bold text-xs text-[#0B1F3A]">{l.id}</span>
                      </td>
                      <td className="py-3.5 px-5 text-left whitespace-nowrap min-w-[240px]">
                        <div className="flex items-center gap-3">
                          <Avatar name={l.customerName} size="sm" className="shrink-0 ring-1 ring-slate-200/80 shadow-2xs" />
                          <div className="font-bold text-[#0B1F3A] text-xs">{l.customerName}</div>
                        </div>
                      </td>
                      <td className="py-3.5 px-4 text-left whitespace-nowrap min-w-[160px]">
                        <span className="px-2 py-0.5 rounded bg-slate-100 font-semibold text-xs text-slate-700 border border-slate-200">
                          {l.planName}
                        </span>
                      </td>
                      <td className="py-3.5 px-4 text-center whitespace-nowrap min-w-[120px]">
                        <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-bold bg-emerald-50 text-emerald-700 border border-emerald-200 capitalize">
                          <span className="w-1.5 h-1.5 rounded-full bg-emerald-600" />
                          <span>{l.status}</span>
                        </span>
                      </td>
                      <td className="py-3.5 px-4 text-right whitespace-nowrap min-w-[160px]">
                        <span className="font-manrope font-bold text-sm text-[#0B1F3A] tabular-nums">
                          {fmt(l.outstandingAmount)}
                        </span>
                      </td>
                      <td className="py-3.5 px-4 text-left whitespace-nowrap min-w-[180px]">
                        <span className="font-semibold text-slate-700">{l.branchName}</span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
        )}

        {/* ── 8. EMPLOYEE REPORT TABLE ── */}
        {reportKey === 'employee' && (
          <div className="overflow-x-auto w-full custom-scrollbar">
            {filteredEmployeeRows.length === 0 ? (
              <EmptyState message="No employee records match your filter criteria." onClear={() => setSearchQuery('')} />
            ) : (
              <table className="w-full text-left text-xs border-collapse min-w-[1080px] font-sans">
                <thead>
                  <tr className="border-b border-[#E2E8F0] bg-slate-50/80 text-slate-600 font-bold text-[11px] uppercase tracking-wider select-none">
                    <th className="py-3.5 px-5 text-left whitespace-nowrap min-w-[240px]">Employee</th>
                    <th className="py-3.5 px-4 text-left whitespace-nowrap min-w-[200px]">Role</th>
                    <th className="py-3.5 px-4 text-left whitespace-nowrap min-w-[200px]">Branch Assignment</th>
                    <th className="py-3.5 px-4 text-center whitespace-nowrap min-w-[120px]">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#F1F5F9]">
                  {filteredEmployeeRows.map((e, idx) => {
                    const isAgent =
                      e.role.toLowerCase().includes('collection') || e.role.toLowerCase().includes('agent');
                    return (
                      <tr
                        key={e.id}
                        className={`hover:bg-blue-50/40 transition-colors group align-middle ${
                          idx % 2 === 1 ? 'bg-slate-50/30' : 'bg-white'
                        }`}
                      >
                        <td className="py-3.5 px-5 text-left whitespace-nowrap min-w-[240px]">
                          <div className="flex items-center gap-3">
                            <Avatar name={e.name} size="sm" className="shrink-0 ring-1 ring-slate-200/80 shadow-2xs" />
                            <div>
                              <div className="font-bold text-[#0B1F3A] text-xs">{e.name}</div>
                              <div className="text-[11px] text-slate-400 font-mono mt-0.5">{e.id}</div>
                            </div>
                          </div>
                        </td>
                        <td className="py-3.5 px-4 text-left whitespace-nowrap min-w-[200px]">
                          <span
                            className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-xl text-xs font-semibold ${
                              isAgent
                                ? 'bg-emerald-50 text-emerald-800 border border-emerald-200'
                                : 'bg-slate-100 text-[#0B1F3A] border border-slate-200'
                            }`}
                          >
                            <Briefcase size={12} className={isAgent ? 'text-emerald-600' : 'text-slate-400'} />
                            <span>{e.role}</span>
                          </span>
                        </td>
                        <td className="py-3.5 px-4 text-left whitespace-nowrap min-w-[200px]">
                          <div className="flex items-center gap-1.5 font-semibold text-slate-700">
                            <Building2 size={13} className="text-slate-400" />
                            <span>{e.branchName}</span>
                          </div>
                        </td>
                        <td className="py-3.5 px-4 text-center whitespace-nowrap min-w-[120px]">
                          <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-bold bg-emerald-50 text-emerald-700 border border-emerald-200 capitalize">
                            <span className="w-1.5 h-1.5 rounded-full bg-emerald-600" />
                            <span>{e.status}</span>
                          </span>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            )}
          </div>
        )}

        {/* ── 9. ATTENDANCE REPORT TABLE (CHRONOLOGICAL REGISTER & MONTH-END SUMMARY) ── */}
        {reportKey === 'attendance' && (
          <div className="overflow-x-auto w-full custom-scrollbar">
            {attViewMode === 'summary' ? (
              filteredAttSummary.length === 0 ? (
                <EmptyState
                  message="No staff attendance summary records match your filter criteria."
                  onClear={() => {
                    setSearchQuery('');
                    setAttStatusFilter('all');
                  }}
                />
              ) : (
                <table className="w-full text-left text-xs border-collapse min-w-[1160px] font-sans">
                  <thead>
                    <tr className="border-b border-[#E2E8F0] bg-slate-50/80 text-slate-600 font-bold text-[11px] uppercase tracking-wider select-none">
                      <th className="py-3.5 px-5 text-left whitespace-nowrap min-w-[230px]">Employee</th>
                      <th className="py-3.5 px-4 text-left whitespace-nowrap min-w-[150px]">Role</th>
                      <th className="py-3.5 px-4 text-left whitespace-nowrap min-w-[180px]">Branch</th>
                      <th className="py-3.5 px-4 text-center whitespace-nowrap min-w-[110px]">Present Days</th>
                      <th className="py-3.5 px-4 text-center whitespace-nowrap min-w-[115px]">Late (Absent)</th>
                      <th className="py-3.5 px-4 text-center whitespace-nowrap min-w-[110px]">Total Absent</th>
                      <th className="py-3.5 px-4 text-center whitespace-nowrap min-w-[130px]">Attendance %</th>
                      <th className="py-3.5 px-5 text-left whitespace-nowrap min-w-[280px]">
                        Dates Attended ({attReport.periodLabel})
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#F1F5F9]">
                    {filteredAttSummary.map((s, idx) => (
                      <tr
                        key={s.employeeId}
                        className={`hover:bg-blue-50/40 transition-colors align-middle ${
                          idx % 2 === 1 ? 'bg-slate-50/30' : 'bg-white'
                        }`}
                      >
                        <td className="py-3.5 px-5 text-left whitespace-nowrap">
                          <div className="flex items-center gap-3">
                            <Avatar
                              name={s.employeeName}
                              size="sm"
                              className="shrink-0 ring-1 ring-slate-200/80 shadow-2xs"
                            />
                            <div>
                              <div className="font-bold text-[#0B1F3A] text-xs">{s.employeeName}</div>
                              <div className="text-[11px] text-slate-400 font-mono mt-0.5">
                                {s.employeeId}
                              </div>
                            </div>
                          </div>
                        </td>
                        <td className="py-3.5 px-4 text-left whitespace-nowrap">
                          <span className="px-2.5 py-1 rounded-lg bg-slate-100 text-slate-700 font-semibold text-[11px] border border-slate-200">
                            {s.role}
                          </span>
                        </td>
                        <td className="py-3.5 px-4 text-left whitespace-nowrap">
                          <span className="font-semibold text-slate-700">{s.branchName}</span>
                        </td>
                        <td className="py-3.5 px-4 text-center whitespace-nowrap">
                          <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200 font-bold text-xs tabular-nums">
                            {s.presentDays} / {s.totalRecordedDays}
                          </span>
                        </td>
                        <td className="py-3.5 px-4 text-center whitespace-nowrap">
                          <span className="inline-flex items-center px-2.5 py-1 rounded-full bg-amber-50 text-amber-800 border border-amber-200 font-bold text-xs tabular-nums">
                            {s.lateAbsentDays}
                          </span>
                        </td>
                        <td className="py-3.5 px-4 text-center whitespace-nowrap">
                          <span className="inline-flex items-center px-2.5 py-1 rounded-full bg-rose-50 text-rose-700 border border-rose-200 font-bold text-xs tabular-nums">
                            {s.absentDays}
                          </span>
                        </td>
                        <td className="py-3.5 px-4 text-center whitespace-nowrap">
                          <div className="flex items-center gap-2 justify-center">
                            <div className="w-16 h-2 rounded-full bg-slate-200 overflow-hidden">
                              <div
                                className={`h-full rounded-full ${
                                  s.attendanceRate >= 75
                                    ? 'bg-emerald-500'
                                    : s.attendanceRate >= 40
                                    ? 'bg-amber-500'
                                    : 'bg-rose-500'
                                }`}
                                style={{ width: `${s.attendanceRate}%` }}
                              />
                            </div>
                            <span className="font-mono font-bold text-xs text-[#0B1F3A] tabular-nums">
                              {s.attendanceRate}%
                            </span>
                          </div>
                        </td>
                        <td className="py-3.5 px-5 text-left">
                          {s.presentDates.length === 0 ? (
                            <span className="text-[11px] text-slate-400 italic">None recorded</span>
                          ) : (
                            <div className="flex flex-wrap gap-1 max-w-[360px]">
                              {s.presentDates.map((raw) => (
                                <span
                                  key={raw}
                                  className="px-2 py-0.5 rounded-md bg-emerald-50 text-emerald-700 border border-emerald-200 font-mono text-[10.5px] font-bold"
                                >
                                  {formatAttendanceDateDisplay(raw).dateDisplay.slice(0, 6)}
                                </span>
                              ))}
                            </div>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )
            ) : groupedAttSections.length === 0 ? (
              <EmptyState
                message="No attendance records match your filter criteria."
                onClear={() => {
                  setSearchQuery('');
                  setAttStatusFilter('all');
                }}
              />
            ) : (
              <table className="w-full text-left text-xs border-collapse min-w-[1180px] font-sans">
                <thead>
                  <tr className="border-b border-[#E2E8F0] bg-slate-50/80 text-slate-600 font-bold text-[11px] uppercase tracking-wider select-none">
                    <th className="py-3.5 px-5 text-left whitespace-nowrap min-w-[145px]">Date &amp; Day</th>
                    <th className="py-3.5 px-5 text-left whitespace-nowrap min-w-[230px]">Employee</th>
                    <th className="py-3.5 px-4 text-left whitespace-nowrap min-w-[140px]">Role</th>
                    <th className="py-3.5 px-4 text-left whitespace-nowrap min-w-[175px]">Branch</th>
                    <th className="py-3.5 px-4 text-center whitespace-nowrap min-w-[110px]">Punch In</th>
                    <th className="py-3.5 px-4 text-center whitespace-nowrap min-w-[110px]">Punch Out</th>
                    <th className="py-3.5 px-4 text-left whitespace-nowrap min-w-[220px]">GPS Location</th>
                    <th className="py-3.5 px-4 text-center whitespace-nowrap min-w-[145px]">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#F1F5F9]">
                  {groupedAttSections.map((section) => (
                    <React.Fragment key={section.rawDate}>
                      <tr className="bg-[#0B1F3A]/[0.04] border-y border-slate-200">
                        <td colSpan={8} className="py-2.5 px-5">
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <div className="flex items-center gap-2.5">
                              <Calendar size={14} className="text-[#D4AF37]" />
                              <span className="font-extrabold text-[#0B1F3A] text-xs">
                                {section.dateDisplay}
                              </span>
                              <span className="px-2 py-0.5 rounded-md bg-[#0B1F3A] text-[#F5D061] font-mono text-[10.5px] font-bold">
                                {section.dayOfWeek}
                              </span>
                            </div>
                            <div className="flex items-center gap-2 flex-wrap">
                              <span className="px-2.5 py-0.5 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200 text-[11px] font-bold">
                                {section.presentCount} Present
                              </span>
                              {section.lateCount > 0 && (
                                <span className="px-2.5 py-0.5 rounded-full bg-amber-50 text-amber-800 border border-amber-200 text-[11px] font-bold">
                                  {section.lateCount} Late (Absent)
                                </span>
                              )}
                              <span className="px-2.5 py-0.5 rounded-full bg-rose-50 text-rose-700 border border-rose-200 text-[11px] font-bold">
                                {section.unpunchedCount} Absent
                              </span>
                              <span className="px-2.5 py-0.5 rounded-full bg-slate-100 text-slate-700 border border-slate-200 text-[11px] font-semibold">
                                {section.rows.length} Staff
                              </span>
                            </div>
                          </div>
                        </td>
                      </tr>
                      {section.rows.map((d, idx) => (
                        <tr
                          key={d.id}
                          className={`hover:bg-blue-50/40 transition-colors group align-middle ${
                            idx % 2 === 1 ? 'bg-slate-50/30' : 'bg-white'
                          }`}
                        >
                          <td className="py-3.5 px-5 text-left whitespace-nowrap">
                            <div className="font-bold text-[#0B1F3A] font-mono text-xs">
                              {d.dateDisplay}
                            </div>
                            <div className="text-[11px] text-slate-400 font-semibold">
                              {d.dayOfWeek}
                            </div>
                          </td>
                          <td className="py-3.5 px-5 text-left whitespace-nowrap">
                            <div className="flex items-center gap-3">
                              <Avatar
                                name={d.employeeName}
                                size="sm"
                                className="shrink-0 ring-1 ring-slate-200/80 shadow-2xs"
                              />
                              <div>
                                <div className="font-bold text-[#0B1F3A] text-xs">
                                  {d.employeeName}
                                </div>
                                <div className="text-[11px] text-slate-400 font-mono mt-0.5">
                                  {d.employeeId}
                                </div>
                              </div>
                            </div>
                          </td>
                          <td className="py-3.5 px-4 text-left whitespace-nowrap">
                            <span className="px-2.5 py-1 rounded-lg bg-slate-100 text-slate-700 font-semibold text-[11px] border border-slate-200">
                              {d.role}
                            </span>
                          </td>
                          <td className="py-3.5 px-4 text-left whitespace-nowrap">
                            <span className="font-semibold text-slate-700">{d.branchName}</span>
                          </td>
                          <td className="py-3.5 px-4 text-center whitespace-nowrap">
                            <span className="font-bold text-[#0B1F3A] font-mono text-xs">
                              {d.loginTime}
                            </span>
                          </td>
                          <td className="py-3.5 px-4 text-center whitespace-nowrap">
                            <span className="font-semibold text-slate-600 font-mono text-xs">
                              {d.logoutTime}
                            </span>
                          </td>
                          <td className="py-3.5 px-4 text-left max-w-[260px]">
                            <div
                              className="flex items-center gap-1.5 text-[11px] text-slate-600 truncate"
                              title={d.gpsLocation}
                            >
                              <MapPin size={12} className="text-[#D4AF37] shrink-0" />
                              <span className="truncate">{d.gpsLocation}</span>
                            </div>
                          </td>
                          <td className="py-3.5 px-4 text-center whitespace-nowrap">
                            {d.status === 'Present' ? (
                              <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-bold bg-emerald-50 text-emerald-700 border border-emerald-200">
                                <span className="w-1.5 h-1.5 rounded-full bg-emerald-600" />
                                <span>Present</span>
                              </span>
                            ) : d.status === 'Absent (Late Punch)' ? (
                              <div className="inline-flex flex-col items-center gap-1">
                                <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-bold bg-rose-50 text-rose-700 border border-rose-200">
                                  <span className="w-1.5 h-1.5 rounded-full bg-rose-600" />
                                  <span>Absent</span>
                                </span>
                                <span className="px-2 py-0.5 rounded-md bg-amber-50 text-amber-800 border border-amber-200 text-[10px] font-bold">
                                  Late (&gt;9:30 AM)
                                </span>
                              </div>
                            ) : (
                              <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-bold bg-rose-50 text-rose-700 border border-rose-200">
                                <span className="w-1.5 h-1.5 rounded-full bg-rose-600" />
                                <span>Absent</span>
                              </span>
                            )}
                          </td>
                        </tr>
                      ))}
                    </React.Fragment>
                  ))}
                </tbody>
              </table>
            )}
          </div>
        )}

        {/* ── 10. BRANCH REPORT & DAILY EOD CALENDAR ── */}
        {reportKey === 'branch' && (
          branchViewMode === 'calendar' ? (
            <BranchDailyEODCalendarPanel
              calendar={branchCalendar}
              selectedDayReport={selectedDayBranchReport}
              selectedDate={selectedBranchDate}
              onSelectDate={handleSelectBranchDate}
              onPrevMonth={() => shiftBranchMonth(-1)}
              onNextMonth={() => shiftBranchMonth(1)}
              onJumpToday={handleJumpTodayBranch}
              onSaveEODSnapshot={handleSaveSelectedBranchEOD}
              onPreviewDayPDF={handlePreviewDayBranchPDF}
              onDownloadDayPDF={handleDownloadDayBranchPDF}
              activeBranchName={activeBranch ? activeBranch.name : 'All Branches'}
              eodJustSaved={eodJustSaved}
            />
          ) : branchViewMode === 'register' ? (
            <div className="overflow-x-auto w-full custom-scrollbar">
              {(() => {
                const activeDaysList = branchCalendar.days.filter(
                  (d) => d.hasActivity || d.isToday || d.rawDate === selectedBranchDate
                );
                const registerRows =
                  activeDaysList.length > 0 ? activeDaysList : branchCalendar.days;
                return (
                  <table className="w-full text-left text-xs border-collapse min-w-[1120px] font-sans">
                    <thead>
                      <tr className="border-b border-[#E2E8F0] bg-slate-50/80 text-slate-600 font-bold text-[11px] uppercase tracking-wider select-none">
                        <th className="py-3.5 px-5 text-left whitespace-nowrap">Date &amp; Day</th>
                        <th className="py-3.5 px-4 text-right whitespace-nowrap">Collection Amount</th>
                        <th className="py-3.5 px-4 text-right whitespace-nowrap">Arrear Amount</th>
                        <th className="py-3.5 px-4 text-right whitespace-nowrap">New Group Loans</th>
                        <th className="py-3.5 px-4 text-right whitespace-nowrap">Gold Loans</th>
                        <th className="py-3.5 px-4 text-right whitespace-nowrap">Business Loans</th>
                        <th className="py-3.5 px-4 text-right whitespace-nowrap">Total New Loans</th>
                        <th className="py-3.5 px-4 text-center whitespace-nowrap">EOD Status</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#F1F5F9]">
                      {registerRows.map((d, idx) => (
                        <tr
                          key={d.rawDate}
                          onClick={() => {
                            handleSelectBranchDate(d.rawDate);
                            setBranchViewMode('calendar');
                          }}
                          className={`hover:bg-blue-50/50 transition-colors cursor-pointer align-middle ${
                            idx % 2 === 1 ? 'bg-slate-50/30' : 'bg-white'
                          }`}
                          title="Click to inspect full Daily Branch EOD Report on Calendar"
                        >
                          <td className="py-3.5 px-5 text-left whitespace-nowrap">
                            <div className="font-bold text-[#0B1F3A] font-mono text-xs flex items-center gap-2">
                              <span>{d.dateDisplay}</span>
                              {d.isToday && (
                                <span className="px-1.5 py-0.5 rounded bg-blue-100 text-blue-800 text-[9.5px] font-bold">
                                  Today
                                </span>
                              )}
                            </div>
                            <div className="text-[11px] text-slate-400 font-semibold">{d.dayOfWeek}</div>
                          </td>
                          <td className="py-3.5 px-4 text-right whitespace-nowrap tabular-nums">
                            <div className="font-bold text-emerald-700">{fmt(d.collectionsAmount)}</div>
                            <div className="text-[10.5px] text-slate-400">{d.collectionsCount} receipts</div>
                          </td>
                          <td className="py-3.5 px-4 text-right whitespace-nowrap tabular-nums">
                            <div className="font-bold text-rose-700">{fmt(d.pendingAmount)}</div>
                            <div className="text-[10.5px] text-slate-400">{d.pendingCount} due</div>
                          </td>
                          <td className="py-3.5 px-4 text-right whitespace-nowrap tabular-nums">
                            <div className="font-bold text-[#0B1F3A]">{fmt(d.newGroupLoansAmount)}</div>
                            <div className="text-[10.5px] text-slate-400">{d.newGroupLoansCount} loans</div>
                          </td>
                          <td className="py-3.5 px-4 text-right whitespace-nowrap tabular-nums">
                            <div className="font-bold text-amber-900">{fmt(d.goldLoansAmount)}</div>
                            <div className="text-[10.5px] text-slate-400">{d.goldLoansCount} loans</div>
                          </td>
                          <td className="py-3.5 px-4 text-right whitespace-nowrap tabular-nums">
                            <div className="font-bold text-emerald-900">{fmt(d.businessLoansAmount)}</div>
                            <div className="text-[10.5px] text-slate-400">{d.businessLoansCount} loans</div>
                          </td>
                          <td className="py-3.5 px-4 text-right whitespace-nowrap tabular-nums">
                            <div className="font-extrabold text-[#0B1F3A]">{fmt(d.totalNewLoansAmount)}</div>
                            <div className="text-[10.5px] text-slate-500">{d.totalNewLoansCount} total</div>
                          </td>
                          <td className="py-3.5 px-4 text-center whitespace-nowrap">
                            <span
                              className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-bold ${
                                d.eodStatus === 'EOD Confirmed'
                                  ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                                  : d.eodStatus === 'EOD Generated'
                                  ? 'bg-blue-50 text-blue-700 border border-blue-200'
                                  : d.eodStatus === 'Active Day'
                                  ? 'bg-amber-50 text-amber-800 border border-amber-200'
                                  : 'bg-slate-100 text-slate-500 border border-slate-200'
                              }`}
                            >
                              {d.eodStatus}
                            </span>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                    <tfoot>
                      <tr className="bg-[#0B1F3A]/[0.04] border-t-2 border-slate-300 font-bold text-xs">
                        <td className="py-3.5 px-5 text-[#0B1F3A] uppercase tracking-wider">
                          Month Total ({branchCalendar.monthLabel})
                        </td>
                        <td className="py-3.5 px-4 text-right text-emerald-700 tabular-nums">
                          {fmt(branchCalendar.totals.collectionsAmount)}
                        </td>
                        <td className="py-3.5 px-4 text-right text-rose-700 tabular-nums">
                          {fmt(branchCalendar.totals.pendingAmount)}
                        </td>
                        <td className="py-3.5 px-4 text-right text-[#0B1F3A] tabular-nums">
                          {fmt(branchCalendar.totals.newGroupLoansAmount)}
                        </td>
                        <td className="py-3.5 px-4 text-right text-amber-900 tabular-nums">
                          {fmt(branchCalendar.totals.goldLoansAmount)}
                        </td>
                        <td className="py-3.5 px-4 text-right text-emerald-900 tabular-nums">
                          {fmt(branchCalendar.totals.businessLoansAmount)}
                        </td>
                        <td className="py-3.5 px-4 text-right text-[#0B1F3A] font-extrabold tabular-nums">
                          {fmt(branchCalendar.totals.totalNewLoansAmount)}
                        </td>
                        <td className="py-3.5 px-4 text-center text-slate-600">
                          {branchCalendar.activeDays} Active Days
                        </td>
                      </tr>
                    </tfoot>
                  </table>
                );
              })()}
            </div>
          ) : (
            <div className="space-y-6">
              {!isBranchManagerRole && branchLoanPortfolio && branchLoanPortfolio.totalPortfolio.totalLoanCount > 0 ? (
                <div className="bg-slate-50/70 border border-slate-200/80 rounded-2xl p-5 shadow-xs font-sans">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 mb-4">
                    <div>
                      <h4 className="text-sm font-extrabold text-[#0B1F3A] flex items-center gap-2">
                        <Briefcase size={16} className="text-[#D4AF37]" />
                        Branch Loan Portfolio Breakdown by Vertical
                      </h4>
                      <p className="text-[11px] text-slate-500">
                        Consolidated Disbursed, Outstanding &amp; Pending metrics split across Group Loans, Gold Loans, and Business Loans.
                      </p>
                    </div>
                    <span className="px-3 py-1 rounded-full bg-emerald-50 text-emerald-800 text-xs font-bold border border-emerald-200 self-start sm:self-auto">
                      Total Portfolio: {branchLoanPortfolio.totalPortfolio.totalLoanCount} Loans • {fmt(branchLoanPortfolio.totalPortfolio.totalDisbursed)}
                    </span>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
                    <div className="bg-white rounded-xl p-3.5 border border-slate-200 shadow-2xs">
                      <div className="flex items-center justify-between text-slate-500 text-xs font-bold mb-1">
                        <span>1. Group Loans</span>
                        <span className="px-2 py-0.5 rounded bg-blue-50 text-blue-700 text-[10px] font-extrabold">{branchLoanPortfolio.groupLoans.count} Loans</span>
                      </div>
                      <div className="text-sm font-extrabold text-[#0B1F3A]">{fmt(branchLoanPortfolio.groupLoans.totalDisbursed)}</div>
                      <div className="text-[11px] text-slate-500 mt-1 flex justify-between">
                        <span>Outstanding:</span>
                        <strong className="text-slate-800">{fmt(branchLoanPortfolio.groupLoans.totalOutstanding)}</strong>
                      </div>
                      <div className="text-[10px] text-amber-700 font-semibold mt-0.5">
                        {branchLoanPortfolio.groupLoans.totalPending} pending approvals
                      </div>
                    </div>

                    <div className="bg-white rounded-xl p-3.5 border border-amber-200 shadow-2xs">
                      <div className="flex items-center justify-between text-amber-900 text-xs font-bold mb-1">
                        <span>2. Gold Loans (Vault)</span>
                        <span className="px-2 py-0.5 rounded bg-amber-50 text-amber-800 text-[10px] font-extrabold">{branchLoanPortfolio.goldLoans.count} Loans</span>
                      </div>
                      <div className="text-sm font-extrabold text-amber-950">{fmt(branchLoanPortfolio.goldLoans.totalDisbursed)}</div>
                      <div className="text-[11px] text-slate-500 mt-1 flex justify-between">
                        <span>Outstanding:</span>
                        <strong className="text-amber-900">{fmt(branchLoanPortfolio.goldLoans.totalOutstanding)}</strong>
                      </div>
                      <div className="text-[10px] text-amber-700 font-semibold mt-0.5">
                        {branchLoanPortfolio.goldLoans.totalPending} pending vaulting
                      </div>
                    </div>

                    <div className="bg-white rounded-xl p-3.5 border border-emerald-200 shadow-2xs">
                      <div className="flex items-center justify-between text-emerald-900 text-xs font-bold mb-1">
                        <span>3. Business Loans</span>
                        <span className="px-2 py-0.5 rounded bg-emerald-50 text-emerald-800 text-[10px] font-extrabold">{branchLoanPortfolio.businessLoans.count} Loans</span>
                      </div>
                      <div className="text-sm font-extrabold text-emerald-950">{fmt(branchLoanPortfolio.businessLoans.totalDisbursed)}</div>
                      <div className="text-[11px] text-slate-500 mt-1 flex justify-between">
                        <span>Outstanding:</span>
                        <strong className="text-emerald-900">{fmt(branchLoanPortfolio.businessLoans.totalOutstanding)}</strong>
                      </div>
                      <div className="text-[10px] text-blue-700 font-semibold mt-0.5">
                        {branchLoanPortfolio.businessLoans.totalPending} pending approvals
                      </div>
                    </div>

                    <div className="bg-gradient-to-br from-[#0B1F3A] to-[#1A365D] text-white rounded-xl p-3.5 shadow-xs">
                      <div className="flex items-center justify-between text-slate-300 text-xs font-bold mb-1">
                        <span>Total Branch Corpus</span>
                        <span className="px-2 py-0.5 rounded bg-[#D4AF37] text-white text-[10px] font-extrabold">{branchLoanPortfolio.totalPortfolio.totalLoanCount} Total</span>
                      </div>
                      <div className="text-sm font-extrabold text-[#D4AF37]">{fmt(branchLoanPortfolio.totalPortfolio.totalDisbursed)}</div>
                      <div className="text-[11px] text-slate-300 mt-1 flex justify-between">
                        <span>Total Out:</span>
                        <strong className="text-white">{fmt(branchLoanPortfolio.totalPortfolio.totalOutstanding)}</strong>
                      </div>
                      <div className="text-[10px] text-emerald-300 font-semibold mt-0.5">
                        {branchLoanPortfolio.totalPortfolio.totalPending} total pending
                      </div>
                    </div>
                  </div>
                </div>
              ) : null}

              <div className="overflow-x-auto w-full custom-scrollbar">
                {filteredBranchRows.length === 0 ? (
                  <EmptyState message="No branch records match your filter criteria." onClear={() => setSearchQuery('')} />
                ) : (
                  <table className={`w-full text-left text-xs border-collapse font-sans ${isBranchManagerRole ? 'min-w-[880px]' : 'min-w-[1280px]'}`}>
                    <thead>
                      <tr className="border-b border-[#E2E8F0] bg-slate-50/80 text-slate-600 font-bold text-[11px] uppercase tracking-wider select-none">
                        <th className="py-3.5 px-4 text-left whitespace-nowrap">Branch Code</th>
                        <th className="py-3.5 px-4 text-left whitespace-nowrap">Branch Name</th>
                        <th className="py-3.5 px-4 text-left whitespace-nowrap">Manager</th>
                        <th className="py-3.5 px-3 text-center whitespace-nowrap">Total Staff</th>
                        <th className="py-3.5 px-3 text-center whitespace-nowrap">Customers</th>
                        <th className="py-3.5 px-4 text-right whitespace-nowrap">Collection Amount</th>
                        <th className="py-3.5 px-4 text-right whitespace-nowrap">Arrear Amount</th>
                        {!isBranchManagerRole && (
                          <>
                            <th className="py-3.5 px-4 text-left whitespace-nowrap">Loans (G / GL / BL)</th>
                            <th className="py-3.5 px-4 text-right whitespace-nowrap">FD Value</th>
                          </>
                        )}
                        <th className="py-3.5 px-3 text-center whitespace-nowrap">Status</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#F1F5F9]">
                      {filteredBranchRows.map((b, idx) => (
                        <tr
                          key={b.code}
                          className={`hover:bg-blue-50/40 transition-colors group align-middle ${
                            idx % 2 === 1 ? 'bg-slate-50/30' : 'bg-white'
                          }`}
                        >
                          <td className="py-3.5 px-4 text-left whitespace-nowrap">
                            <span className="font-mono font-bold text-[#D4AF37] text-xs bg-amber-50 px-2 py-0.5 rounded border border-amber-200">
                              {b.code}
                            </span>
                          </td>
                          <td className="py-3.5 px-4 text-left whitespace-nowrap">
                            <div className="flex items-center gap-2 font-bold text-[#0B1F3A] text-xs">
                              <Building2 size={14} className="text-[#D4AF37]" />
                              <span>{b.name}</span>
                            </div>
                            <div className="text-[10.5px] text-slate-400 pl-5">{b.city}</div>
                          </td>
                          <td className="py-3.5 px-4 text-left whitespace-nowrap">
                            <div className="flex items-center gap-2">
                              <Avatar name={b.manager} size="sm" className="shrink-0 ring-1 ring-slate-200/80 shadow-2xs" />
                              <span className="font-bold text-[#0B1F3A] text-xs">{b.manager}</span>
                            </div>
                          </td>
                          <td className="py-3.5 px-3 text-center whitespace-nowrap">
                            <span className="font-manrope font-bold text-xs text-[#0B1F3A] bg-slate-100 px-2.5 py-1 rounded-full border border-slate-200">
                              {b.totalEmployees}
                            </span>
                          </td>
                          <td className="py-3.5 px-3 text-center whitespace-nowrap">
                            <span className="font-manrope font-bold text-xs text-[#0B1F3A] bg-blue-50 px-2.5 py-1 rounded-full border border-blue-100">
                              {b.totalCustomers || ''}
                            </span>
                          </td>
                          <td className="py-3.5 px-4 text-right whitespace-nowrap tabular-nums">
                            <span className="font-manrope font-bold text-xs text-emerald-700">
                              {fmt(b.totalCollections)}
                            </span>
                          </td>
                          <td className="py-3.5 px-4 text-right whitespace-nowrap tabular-nums">
                            <span className="font-manrope font-bold text-xs text-rose-700">
                              {fmt(b.pendingCollections)}
                            </span>
                          </td>
                          {!isBranchManagerRole && (
                            <>
                              <td className="py-3.5 px-4 text-left whitespace-nowrap">
                                <div className="flex items-center gap-1.5 flex-wrap text-[10.5px] font-bold">
                                  <span className="px-2 py-0.5 rounded bg-blue-50 text-blue-800 border border-blue-200">
                                    G: {b.groupLoansCount} ({fmt(b.groupLoansAmount)})
                                  </span>
                                  <span className="px-2 py-0.5 rounded bg-amber-50 text-amber-800 border border-amber-200">
                                    GL: {b.goldLoansCount} ({fmt(b.goldLoansAmount)})
                                  </span>
                                  <span className="px-2 py-0.5 rounded bg-emerald-50 text-emerald-800 border border-emerald-200">
                                    BL: {b.businessLoansCount} ({fmt(b.businessLoansAmount)})
                                  </span>
                                </div>
                              </td>
                              <td className="py-3.5 px-4 text-right whitespace-nowrap">
                                <span className="font-mono font-bold text-xs text-[#0B1F3A]">
                                  {fmt(b.totalFDValue || 0)}
                                </span>
                              </td>
                            </>
                          )}
                          <td className="py-3.5 px-3 text-center whitespace-nowrap">
                            <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-bold bg-emerald-50 text-emerald-700 border border-emerald-200 capitalize">
                              <span className="w-1.5 h-1.5 rounded-full bg-emerald-600" />
                              <span>{b.status}</span>
                            </span>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                )}
              </div>
            </div>
          )
        )}
      </div>

      {/* ── PDF PREVIEW MODAL ── */}
      <AnimatePresence>
        {isPreviewOpen && previewBlobUrl && (
          <div
            className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-6 select-none"
            role="dialog"
            aria-modal="true"
          >
            {/* Clickable Backdrop Overlay — Clicking anywhere outside closes preview */}
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.15 }}
              onClick={handleClosePreview}
              className="fixed inset-0 bg-black/70 backdrop-blur-xs cursor-pointer"
              aria-label="Close preview backdrop"
            />

            <motion.div
              initial={{ opacity: 0, scale: 0.95 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.95 }}
              transition={{ duration: 0.15 }}
              onClick={(e) => e.stopPropagation()}
              className="bg-white rounded-2xl shadow-2xl w-full max-w-5xl h-[88dvh] max-h-[92dvh] flex flex-col overflow-hidden border border-slate-200 relative z-10 select-text"
            >
              {/* Modal Header */}
              <div className="bg-[#0B1F3A] px-3.5 sm:px-5 py-3 sm:py-4 flex flex-wrap items-center justify-between gap-2.5 border-b border-white/10 shrink-0">
                <div className="flex items-center gap-3 min-w-0">
                  <div className="w-9 h-9 rounded-xl bg-[#D4AF37]/20 border border-[#D4AF37]/40 flex items-center justify-center text-[#D4AF37] shrink-0">
                    <FileText size={20} />
                  </div>
                  <div className="min-w-0">
                    <h3 className="text-sm font-display font-bold text-white uppercase tracking-wider truncate">
                      {meta.title} — Official PDF Preview
                    </h3>
                    <p className="text-[11px] text-slate-300">
                      Golden Leaf Finance Executive Report Format
                    </p>
                  </div>
                </div>
                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  <a
                    href={previewBlobUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="h-9 inline-flex items-center gap-1.5 px-3 rounded-xl bg-white/10 hover:bg-white/20 text-white font-semibold text-xs transition-all cursor-pointer"
                  >
                    <Eye size={13} />
                    <span>Open Tab</span>
                  </a>
                  <button
                    type="button"
                    onClick={handleDownloadPDF}
                    className="h-9 inline-flex items-center gap-1.5 px-3.5 rounded-xl bg-gradient-to-b from-[#E5C158] to-[#C9A227] hover:from-[#ECCB69] hover:to-[#D4AF37] text-[#0B1F3A] font-semibold text-xs shadow-sm transition-all cursor-pointer"
                  >
                    <Download size={14} />
                    <span>Download PDF</span>
                  </button>
                  <button
                    type="button"
                    onClick={handleClosePreview}
                    className="p-2 rounded-xl bg-white/10 text-white hover:bg-white/20 transition-colors cursor-pointer"
                    title="Close preview"
                  >
                    <X size={18} />
                  </button>
                </div>
              </div>

              {/* Executive Download Context & Arrear / Collection Bar */}
              <div className="bg-[#FAF8F3] border-b border-[#E6D5A7]/80 px-5 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-white border border-slate-200 font-bold text-[#0B1F3A]">
                    <Building2 size={12} className="text-[#D4AF37]" />
                    {activeBranch ? activeBranch.name : 'All Branches'}
                  </span>
                  {reportKey === 'branch' && (
                    <>
                      <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-emerald-50 border border-emerald-200 font-bold text-emerald-800 tabular-nums">
                        Collection Amount: {fmt(branchRows.reduce((s, b) => s + (b.totalCollections || 0), 0))}
                      </span>
                      <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-rose-50 border border-rose-200 font-bold text-rose-800 tabular-nums">
                        Arrear Amount: {fmt(branchRows.reduce((s, b) => s + (b.pendingCollections || 0), 0))}
                      </span>
                    </>
                  )}
                </div>
                <span className="text-[11px] font-semibold text-slate-500">
                  All tables, KPI cards &amp; audit totals included in PDF
                </span>
              </div>

              {/* Modal Body: PDF Viewer iFrame */}
              <div className="flex-1 bg-slate-100 p-2 overflow-hidden">
                <iframe
                  src={previewBlobUrl}
                  className="w-full h-full rounded-xl border border-slate-300 shadow-inner"
                  title={`${meta.title} Preview`}
                />
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>
    </motion.div>
  );
};

const EmptyState: React.FC<{ message: string; onClear?: () => void }> = ({ message, onClear }) => (
  <div className="p-12 text-center flex flex-col items-center justify-center">
    <div className="w-12 h-12 rounded-2xl bg-[#FAF8F3] border border-[#E6D5A7] flex items-center justify-center text-[#9A7209] mb-3">
      <FileText size={22} />
    </div>
    <h3 className="text-sm font-display font-semibold text-[#0B1F3A]">No matching records</h3>
    <p className="text-xs text-slate-500 max-w-sm mt-1">{message}</p>
    {onClear && (
      <button
        type="button"
        onClick={onClear}
        className="mt-3 inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-[#0B1F3A] text-xs font-semibold transition-colors cursor-pointer"
      >
        <RotateCcw size={12} />
        <span>Clear Search</span>
      </button>
    )}
  </div>
);

export default ReportViewPage;
