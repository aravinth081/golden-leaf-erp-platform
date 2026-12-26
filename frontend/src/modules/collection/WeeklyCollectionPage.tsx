// ──────────────────────────────────────────────────
// Golden Leaf Finance — Customer Relationship Officer (CRO): Weekly Collection
// Strictly aligned with Finance Collection & Loan Management System PDF
// Dynamic weekly installment demand, real-time ledger, and receipt generation
// ──────────────────────────────────────────────────

import React, { useState, useEffect, useMemo, useRef } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { motion, AnimatePresence } from 'framer-motion';
import {
  Calendar,
  CheckCircle2,
  Clock,
  Phone,
  Search,
  Download,
  Eye,
  RotateCcw,
  Wallet,
  Building2,
  Users,
  ChevronDown,
  ChevronRight,
  Filter,
  X,
  CreditCard,
  Banknote,
  Landmark,
  FileCheck2,
  AlertCircle,
  AlertTriangle,
  HelpCircle,
  TrendingUp,
  Loader2,
  RefreshCw,
  SearchX,
  FileText,
  History,
  Lock,
  Edit3,
  ShieldCheck,
  Check,
  ArrowRight,
  PlusCircle,
} from 'lucide-react';
import { PageHeader } from '../../components/ui';
import { Avatar } from '../../components/ui/Avatar';
import { useAuthStore, useUIStore } from '../../store';
import {
  getMonitoredCustomers,
  saveMonitoredCustomers,
  getMonitoredLoans,
  saveMonitoredLoans,
  getMonitoredCollections,
  saveMonitoredCollections,
  getBranchCollectionGroups,
  refreshMonitoringDataFromCloud,
  updateMonitoredLoanInstallment,
  type BranchCollectionGroup,
  type MonitoredCustomer,
  type MonitoredLoan,
  type MonitoredCollection,
} from '../../services/monitoringDataService';
import { getTodayStr } from '../../services/gpsAttendanceService';
import { saveDailyBranchEODSnapshot } from '../../services/dailyBranchEodService';
import {
  generateBillPDF,
  generateBillPDFBlobUrl,
  type PDFBillOptions,
  generateReportPDF,
  generateReportPDFBlobUrl,
  type PDFReportOptions,
} from '../../utils/pdfLazy';
import {
  computeCollectionSplit,
  computeLoanTimelineSummary,
  isWeeklyCollectionEntryLocked,
  normalizeLedgerDateIso,
} from '../../utils/collectionLedgerRules';
import {
  applyBmCollectionVerification,
  buildGroupLookupMap,
  buildTodayCollectionGroups,
  canAccessWeeklyTodayCollections,
  canBmVerifyCollections,
  canPlaceTodayCollectionEntry,
  formatResolvedGroupLabel,
  resolveGroupPlanForRecord,
  type TodayGroupSummary,
  type TodayMemberEntry,
} from '../../utils/weeklyTodayCollections';
import {
  filterByBranchIfScoped,
  filterCollectionsForActor,
  filterCustomersForActor,
  filterGroupsForActor,
  filterLoansForActor,
  getActorBranchClaim,
  getActorRole,
} from '../../utils/croAccessScope';
import { canSwitchAllBranches } from '../../types';
import BalanceHistoryModal, {
  type BalanceHistoryModalTarget,
} from './components/BalanceHistoryModal';
import AdminCollectionEditModal, {
  type AdminCollectionEditTarget,
} from './components/AdminCollectionEditModal';

export interface WeeklyBorrowerRecord {
  id: string;
  collectionRecordId?: string;
  hasRecordedCollection?: boolean;
  customerId: string;
  customerName: string;
  customerPhone: string;
  branchId: string;
  branchName: string;
  centerName: string;
  groupId?: string;
  groupName: string;
  collectionDay?: string;
  loanId: string;
  installmentNo: string;
  weekNumber: number;
  tenorWeeks: number;
  remainingWeeks: number;
  nextDueDate: string;
  nextDueDateIso?: string;
  isScheduledFutureDay?: boolean;
  expectedEndDate: string;
  dueAmount: number;
  collectedAmount: number;
  pendingAmount: number;
  advanceAmount: number;
  paymentMode?: 'Cash' | 'UPI' | 'Bank Transfer';
  status: 'Collected' | 'Pending' | 'Partial' | 'Advance';
  isEntryLocked: boolean;
  advanceAllocated?: boolean;
  collectionDate?: string;
  collectionTime?: string;
  receiptNumber?: string;
  remarks?: string;
  agentName: string;
  totalOutstanding?: number;
}

function buildWeeklyBorrowersList(
  agentName: string,
  currentUser: any,
  activeBranchId?: string | null,
  targetDateIso?: string
): WeeklyBorrowerRecord[] {
  try {
    const role = getActorRole(currentUser);
    const branchScope =
      !canSwitchAllBranches(role) || (activeBranchId && activeBranchId !== 'all')
        ? activeBranchId || getActorBranchClaim(currentUser, activeBranchId)
        : null;
    const todayIso = getTodayStr();
    const refDateIso = (targetDateIso || todayIso).trim().slice(0, 10) || todayIso;
    const [ry, rm, rd] = refDateIso.split('-').map(Number);
    const refDateObj = ry && rm && rd ? new Date(ry, rm - 1, rd) : new Date();
    const refWeekdayName = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'][
      refDateObj.getDay()
    ];

    const allGroups = filterByBranchIfScoped(getBranchCollectionGroups(null), branchScope);
    const groups = filterGroupsForActor(allGroups, currentUser);
    const customers = filterCustomersForActor(
      filterByBranchIfScoped(getMonitoredCustomers(null), branchScope),
      allGroups,
      currentUser
    );
    const loans = filterLoansForActor(
      filterByBranchIfScoped(getMonitoredLoans(null), branchScope),
      customers,
      allGroups,
      currentUser
    );
    const collections = filterCollectionsForActor(
      filterByBranchIfScoped(getMonitoredCollections(null), branchScope),
      allGroups,
      currentUser,
      customers
    );

    const groupLookup = buildGroupLookupMap(groups);
    const resolveGroupPlan = (groupId?: string, groupName?: string, centerName?: string) =>
      resolveGroupPlanForRecord(groupLookup, groupId, groupName, centerName);

    const customerMap = new Map<string, MonitoredCustomer>();
    for (const c of customers) {
      if (c.id) customerMap.set(c.id, c);
    }

    const regularCollectionsByLoan = new Map<string, MonitoredCollection[]>();
    const unallocatedAdvanceByLoan = new Map<string, MonitoredCollection[]>();
    for (const col of collections) {
      if (!col) continue;
      const split = computeCollectionSplit(col);
      const key = col.loanId || col.customerId;
      if (!key) continue;
      if (split.isStandaloneAdvance) {
        if (col.allocationStatus !== 'Allocated') {
          const advArr = unallocatedAdvanceByLoan.get(key) || [];
          advArr.push(col);
          unallocatedAdvanceByLoan.set(key, advArr);
        }
        continue;
      }
      const list = regularCollectionsByLoan.get(key) || [];
      list.push(col);
      regularCollectionsByLoan.set(key, list);
    }

    const items: WeeklyBorrowerRecord[] = [];
    const processedLoanIds = new Set<string>();

    for (const loan of loans) {
      if (loan.status !== 'Active') continue;
      processedLoanIds.add(loan.id);

      const customer = customerMap.get(loan.customerId);
      const loanCols = [
        ...(regularCollectionsByLoan.get(loan.id) || []),
        ...(customer ? regularCollectionsByLoan.get(customer.id) || [] : []),
      ];
      const loanAdvCols = [
        ...(unallocatedAdvanceByLoan.get(loan.id) || []),
        ...(customer ? unallocatedAdvanceByLoan.get(customer.id) || [] : []),
      ];
      const matchedGroup = resolveGroupPlan(
        customer?.groupId || loanCols[0]?.groupId || loanAdvCols[0]?.groupId,
        customer?.groupName || loanCols[0]?.groupName || loanAdvCols[0]?.groupName,
        customer?.centerName || loanCols[0]?.area
      );
      const resolvedGroup = formatResolvedGroupLabel(
        matchedGroup,
        customer?.groupName || loanCols[0]?.groupName || loanAdvCols[0]?.groupName,
        customer?.groupId || loanCols[0]?.groupId || loanAdvCols[0]?.groupId
      );

      const timeline = computeLoanTimelineSummary(loan, customer, matchedGroup);
      const tenor = timeline.totalTenor;
      const isAllocatedReentry = Boolean(loan.advanceAllocatedForReentry);
      const loanSchedule = Array.isArray(loan.schedule) ? loan.schedule : [];
      const paidWeeksCount = Math.max(
        0,
        Number(loan.weeksCompleted || 0),
        loanSchedule.filter((s) => s.status === 'Paid').length
      );
      const nextScheduleItem = loanSchedule.find((s) => s.status !== 'Paid');
      const nextScheduleDueIso = (nextScheduleItem?.dueDate || '').trim().slice(0, 10);
      const isNextScheduleStillFuture =
        Boolean(nextScheduleDueIso) && nextScheduleDueIso > refDateIso && paidWeeksCount > 0;
      const latestRegularSameDay =
        loanSchedule.length === 0 &&
        paidWeeksCount > 0 &&
        loanCols[0] &&
        (loanCols[0].date === refDateIso || (refDateIso === todayIso && loanCols[0].date === 'Today'));

      const week = isAllocatedReentry
        ? Math.min(tenor, Math.max(1, loan.advanceAllocatedWeek || paidWeeksCount + 1))
        : isNextScheduleStillFuture || latestRegularSameDay
        ? Math.min(tenor, Math.max(1, paidWeeksCount))
        : Math.min(tenor, paidWeeksCount + 1);
      const installmentStr = `${String(week).padStart(2, '0')} / ${tenor}`;
      const dueAmt = loan.weeklyAmount || matchedGroup?.installmentAmount || loanCols[0]?.dueAmount || 2500;

      // Match regular collection strictly for this installment week (or selected date)
      const weekToken = String(week).padStart(2, '0');
      const findMatchingWeekCol = () =>
        loanCols.find((c) => {
          const inst = (c.installment || '').trim();
          return (
            inst.startsWith(`${weekToken} `) ||
            inst.startsWith(`${weekToken}/`) ||
            inst === `Week ${weekToken} / ${tenor}` ||
            Number((/^(\d+)/.exec(inst) || [])[1] || 0) === week
          );
        });
      const existingCol = isAllocatedReentry
        ? findMatchingWeekCol()
        : findMatchingWeekCol() || (isNextScheduleStillFuture ? loanCols[0] : undefined);

      let colAmt = 0;
      let pMode: 'Cash' | 'UPI' | 'Bank Transfer' | undefined = undefined;
      let rcptNo: string | undefined = undefined;
      let colDate: string | undefined = undefined;
      let colTime: string | undefined = undefined;
      let rems: string | undefined = undefined;
      let unallocatedAdvanceCovered = false;

      if (existingCol) {
        colAmt = existingCol.collectedAmount || 0;
        pMode = existingCol.paymentMode?.toLowerCase().includes('upi')
          ? 'UPI'
          : existingCol.paymentMode?.toLowerCase().includes('bank')
          ? 'Bank Transfer'
          : 'Cash';
        rcptNo = existingCol.receiptNumber && existingCol.receiptNumber !== 'Pending' ? existingCol.receiptNumber : undefined;
        colDate = existingCol.date;
        colTime = existingCol.time;
        rems = existingCol.ncRemarks;
      } else if (!isAllocatedReentry && (Number(loan.advanceBalance || 0) > 0 || loanAdvCols.length > 0)) {
        const advPool = Math.max(
          Number(loan.advanceBalance || 0),
          loanAdvCols.reduce((sum, c) => sum + Number(c.collectedAmount || 0), 0)
        );
        if (advPool > 0) {
          unallocatedAdvanceCovered = true;
          colAmt = Math.min(dueAmt, advPool);
          const latestAdv = loanAdvCols[0];
          pMode = latestAdv?.paymentMode?.toLowerCase().includes('upi')
            ? 'UPI'
            : latestAdv?.paymentMode?.toLowerCase().includes('bank')
            ? 'Bank Transfer'
            : 'Cash';
          rcptNo = latestAdv?.receiptNumber;
          colDate = latestAdv?.date || loan.lastCollectionDate;
          colTime = latestAdv?.time;
          rems = latestAdv?.ncRemarks || 'Covered via Advance Collection';
        }
      }

      const pendAmt = Math.max(0, dueAmt - colAmt);
      const advAmt = unallocatedAdvanceCovered ? colAmt : Math.max(0, colAmt - dueAmt);

      let calcStatus: WeeklyBorrowerRecord['status'] = 'Pending';
      if (colAmt === 0) {
        calcStatus = 'Pending';
      } else if (unallocatedAdvanceCovered || colAmt > dueAmt) {
        calcStatus = 'Advance';
      } else if (colAmt < dueAmt) {
        calcStatus = 'Partial';
      } else {
        calcStatus = 'Collected';
      }

      const locked = isWeeklyCollectionEntryLocked({
        pendingAmount: pendAmt,
        collectedAmount: colAmt,
        status: calcStatus,
        advanceAllocatedForReentry: isAllocatedReentry && !existingCol,
      });

      const activeSchedItem = loanSchedule.find((s) => Number(s.week) === week) || nextScheduleItem;
      const explicitSchedDueIso = (activeSchedItem?.dueDate || '').trim().slice(0, 10);
      const groupWeekday = (matchedGroup?.collectionDay || '').trim();
      const loanStartIso = (loan.startDate || '').trim().slice(0, 10);
      // Day-1 Disbursal Guard: Loans disbursed on/after selected date start from next scheduled week (never Day 1).
      const isDisbursedOnOrAfterRefDate = Boolean(loanStartIso && loanStartIso >= refDateIso);
      const matchesRefWeekday =
        Boolean(groupWeekday) && groupWeekday.toLowerCase() === refWeekdayName.toLowerCase();
      const activeDueIso = explicitSchedDueIso || (matchesRefWeekday ? '' : timeline.nextDueDateIso) || '';
      const isDifferentFutureWeekday =
        Boolean(groupWeekday) &&
        !matchesRefWeekday &&
        (!activeDueIso || activeDueIso > refDateIso);
      const isScheduledFutureDay = Boolean(
        !isAllocatedReentry &&
          colAmt === 0 &&
          pendAmt > 0 &&
          (isDisbursedOnOrAfterRefDate || (activeDueIso && activeDueIso > refDateIso) || isDifferentFutureWeekday)
      );

      items.push({
        id: existingCol?.id || `COL-W-${loan.id.replace(/\D/g, '')}-${week}`,
        collectionRecordId: existingCol?.id,
        hasRecordedCollection: Boolean(existingCol && existingCol.id),
        customerId: loan.customerId,
        customerName: loan.customerName || customer?.name || 'Registered Customer',
        customerPhone: customer?.phone || loanCols[0]?.customerPhone || loanAdvCols[0]?.customerPhone || '',
        branchId: loan.branchId || 'BR-01',
        branchName: loan.branchName || customer?.branchName || 'Main Branch',
        centerName: customer?.centerName || matchedGroup?.name || 'Center 01',
        groupId: resolvedGroup.groupId,
        groupName: resolvedGroup.groupName,
        collectionDay: matchedGroup?.collectionDay,
        loanId: loan.id,
        installmentNo: installmentStr,
        weekNumber: week,
        tenorWeeks: tenor,
        remainingWeeks: timeline.remainingWeeks,
        nextDueDate: timeline.nextDueDateDisplay,
        nextDueDateIso: activeDueIso || undefined,
        isScheduledFutureDay,
        expectedEndDate: timeline.expectedEndDateDisplay,
        dueAmount: dueAmt,
        collectedAmount: colAmt,
        pendingAmount: pendAmt,
        advanceAmount: advAmt,
        paymentMode: colAmt > 0 ? pMode : undefined,
        status: calcStatus,
        isEntryLocked: locked,
        advanceAllocated: isAllocatedReentry && !existingCol,
        collectionDate: colDate,
        collectionTime: colTime,
        receiptNumber: rcptNo,
        remarks: rems,
        agentName: existingCol?.agentName || loanAdvCols[0]?.agentName || agentName,
        totalOutstanding: loan.outstandingAmount || 0,
      });
    }

    for (const col of collections) {
      if (processedLoanIds.has(col.loanId)) continue;
      if (computeCollectionSplit(col).isStandaloneAdvance) continue;
      processedLoanIds.add(col.loanId);

      const customer = customerMap.get(col.customerId);
      const matchedGroup = resolveGroupPlan(
        col.groupId || customer?.groupId,
        col.groupName || customer?.groupName,
        col.area || customer?.centerName
      );
      const resolvedGroup = formatResolvedGroupLabel(
        matchedGroup,
        col.groupName || customer?.groupName,
        col.groupId || customer?.groupId
      );
      const timeline = computeLoanTimelineSummary(null, customer, matchedGroup);
      const dueAmt = col.dueAmount || col.expectedAmount || matchedGroup?.installmentAmount || 2500;
      const colAmt = col.collectedAmount || 0;
      const pendAmt = Math.max(0, dueAmt - colAmt);
      const advAmt = Math.max(0, colAmt - dueAmt);

      let calcStatus: WeeklyBorrowerRecord['status'] = 'Pending';
      if (colAmt === 0) {
        calcStatus = 'Pending';
      } else if (colAmt < dueAmt) {
        calcStatus = 'Partial';
      } else if (colAmt === dueAmt) {
        calcStatus = 'Collected';
      } else {
        calcStatus = 'Advance';
      }

      const pMode: 'Cash' | 'UPI' | 'Bank Transfer' = col.paymentMode?.toLowerCase().includes('upi')
        ? 'UPI'
        : col.paymentMode?.toLowerCase().includes('bank')
        ? 'Bank Transfer'
        : 'Cash';

      const locked = isWeeklyCollectionEntryLocked({
        pendingAmount: pendAmt,
        collectedAmount: colAmt,
        status: calcStatus,
        advanceAllocatedForReentry: false,
      });

      items.push({
        id: col.id,
        collectionRecordId: col.id,
        hasRecordedCollection: true,
        customerId: col.customerId,
        customerName: col.customerName,
        customerPhone: col.customerPhone || customer?.phone || '',
        branchId: col.branchId || 'BR-01',
        branchName: col.branchName || 'Main Branch',
        centerName: col.area || customer?.centerName || matchedGroup?.name || 'Center 01',
        groupId: resolvedGroup.groupId,
        groupName: resolvedGroup.groupName,
        collectionDay: matchedGroup?.collectionDay,
        loanId: col.loanId,
        installmentNo: col.installment || `01 / ${matchedGroup?.tenorWeeks || 20}`,
        weekNumber: 1,
        tenorWeeks: matchedGroup?.tenorWeeks || 20,
        remainingWeeks: timeline.remainingWeeks,
        nextDueDate: timeline.nextDueDateDisplay,
        expectedEndDate: timeline.expectedEndDateDisplay,
        dueAmount: dueAmt,
        collectedAmount: colAmt,
        pendingAmount: pendAmt,
        advanceAmount: advAmt,
        paymentMode: colAmt > 0 ? pMode : undefined,
        status: calcStatus,
        isEntryLocked: locked,
        advanceAllocated: false,
        collectionDate: col.date,
        collectionTime: col.time,
        receiptNumber: col.receiptNumber && col.receiptNumber !== 'Pending' ? col.receiptNumber : undefined,
        remarks: col.ncRemarks,
        agentName: col.agentName || agentName,
        totalOutstanding: customer?.outstandingBalance || 0,
      });
    }

    return items;
  } catch {
    return [];
  }
}

export const WeeklyCollectionPage: React.FC = () => {
  const currentUser = useAuthStore((s) => s.user);
  const { addToast, selectedBranchId } = useUIStore();
  const [searchParams, setSearchParams] = useSearchParams();
  const activeBranchId = getActorBranchClaim(currentUser, selectedBranchId);
  const actorRole = getActorRole(currentUser);
  const isAdminRole = actorRole === 'admin' || actorRole === 'super_admin' || actorRole === 'area_manager';
  const isBranchManagerRole = actorRole === 'branch_manager' || actorRole === 'bm';
  const isCreditManagerRole = actorRole === 'credit_manager' || actorRole === 'cm';
  const canUseTodayCollections = canAccessWeeklyTodayCollections(actorRole);
  const canPlaceToday = canPlaceTodayCollectionEntry(actorRole);
  const canVerifyToday = canBmVerifyCollections(actorRole);
  const activeViewMode: 'weekly' | 'today' =
    searchParams.get('view') === 'today' && canUseTodayCollections ? 'today' : 'weekly';

  const [selectedDate, setSelectedDate] = useState<string>(() => getTodayStr());
  const selectedWeekdayName = useMemo(() => {
    const [y, m, d] = (selectedDate || getTodayStr()).split('-').map(Number);
    const dt = y && m && d ? new Date(y, m - 1, d) : new Date();
    return ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'][dt.getDay()];
  }, [selectedDate]);
  const [expandedGroupKey, setExpandedGroupKey] = useState<string | null>(null);
  const [expandedTodayGroupKey, setExpandedTodayGroupKey] = useState<string | null>(null);
  const [todayFilter, setTodayFilter] = useState<'all' | 'recorded' | 'pending' | 'unverified' | 'verified'>('all');
  const [includeAllTodayGroups, setIncludeAllTodayGroups] = useState(false);
  const [dataRev, setDataRev] = useState(0);

  // Core Data States
  const [borrowers, setBorrowers] = useState<WeeklyBorrowerRecord[]>(() =>
    buildWeeklyBorrowersList(currentUser?.displayName || 'Collection Officer', currentUser, activeBranchId, getTodayStr())
  );
  const [isLoading, setIsLoading] = useState(false);
  const [dataError, setDataError] = useState(false);

  // Search & Filter States
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<'actionable' | 'all' | 'Pending' | 'Partial' | 'Collected' | 'Advance'>(() =>
    isAdminRole ? 'all' : 'actionable'
  );
  const [dayFilter, setDayFilter] = useState<'all' | 'today'>('today');
  const [groupFilter, setGroupFilter] = useState('all');

  // Collection Action Modal States
  const [selectedBorrower, setSelectedBorrower] = useState<WeeklyBorrowerRecord | null>(null);
  const [historyTarget, setHistoryTarget] = useState<BalanceHistoryModalTarget | null>(null);
  const [adminEditTarget, setAdminEditTarget] = useState<AdminCollectionEditTarget | null>(null);
  const [collectAmount, setCollectAmount] = useState('');
  const [paymentMode, setPaymentMode] = useState<'Cash' | 'UPI' | 'Bank Transfer'>('Cash');
  const [remarks, setRemarks] = useState('');
  const [collectError, setCollectError] = useState('');
  const [isSaving, setIsSaving] = useState(false);
  const [editingDueInput, setEditingDueInput] = useState('');
  const [isEditingDue, setIsEditingDue] = useState(false);

  useEffect(() => {
    if (selectedBorrower) {
      setEditingDueInput(String(selectedBorrower.dueAmount || ''));
      setIsEditingDue(false);
    }
  }, [selectedBorrower]);

  // PDF Preview Modal States
  const [isPreviewOpen, setIsPreviewOpen] = useState(false);
  const [previewBlobUrl, setPreviewBlobUrl] = useState<string | null>(null);
  const [previewTitle, setPreviewTitle] = useState('');
  const [previewFileName, setPreviewFileName] = useState('');
  const [isExporting, setIsExporting] = useState(false);

  // ── Keyboard accessibility (close modals on Escape) ──
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (selectedBorrower) setSelectedBorrower(null);
        if (isPreviewOpen) handleClosePreview();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [selectedBorrower, isPreviewOpen]);

  // ── 1. LOAD WEEKLY COLLECTION DATA FROM CENTRAL REPOSITORIES ──
  const loadWeeklyCollections = (silent = true) => {
    try {
      if (!silent) setIsLoading(true);
      setDataError(false);
      setBorrowers(
        buildWeeklyBorrowersList(
          currentUser?.displayName || 'Collection Officer',
          currentUser,
          activeBranchId,
          selectedDate
        )
      );
      setDataRev((r) => r + 1);
    } catch (err) {
      console.error('Failed to load weekly collections:', err);
      setDataError(true);
    } finally {
      if (!silent) setIsLoading(false);
    }
  };

  useEffect(() => {
    loadWeeklyCollections(true);
    void refreshMonitoringDataFromCloud(false);

    const handleCollectionsUpdated = () => {
      loadWeeklyCollections(true);
    };
    window.addEventListener('glf-collections-updated', handleCollectionsUpdated);
    window.addEventListener('glf-loans-updated', handleCollectionsUpdated);
    window.addEventListener('glf-customers-updated', handleCollectionsUpdated);
    window.addEventListener('glf-collection-groups-updated', handleCollectionsUpdated);
    return () => {
      window.removeEventListener('glf-collections-updated', handleCollectionsUpdated);
      window.removeEventListener('glf-loans-updated', handleCollectionsUpdated);
      window.removeEventListener('glf-customers-updated', handleCollectionsUpdated);
      window.removeEventListener('glf-collection-groups-updated', handleCollectionsUpdated);
    };
  }, [currentUser?.uid, selectedBranchId, selectedDate]);

  // ── 2. DYNAMIC KPI COMPUTATIONS (Real Production Data, excluding future-day uncollected schedules from Today's pending) ──
  const activeTodayBorrowers = useMemo(
    () => borrowers.filter((b) => !b.isScheduledFutureDay || b.collectedAmount > 0),
    [borrowers]
  );
  const totalDemand = useMemo(
    () => activeTodayBorrowers.reduce((s, b) => s + b.dueAmount, 0),
    [activeTodayBorrowers]
  );
  const totalCollected = useMemo(
    () => activeTodayBorrowers.reduce((s, b) => s + b.collectedAmount, 0),
    [activeTodayBorrowers]
  );
  const totalPending = useMemo(
    () => activeTodayBorrowers.reduce((s, b) => s + b.pendingAmount, 0),
    [activeTodayBorrowers]
  );
  const completedCount = useMemo(
    () => activeTodayBorrowers.filter((b) => b.status === 'Collected' || b.status === 'Advance').length,
    [activeTodayBorrowers]
  );
  const pendingCount = useMemo(
    () => activeTodayBorrowers.filter((b) => b.status === 'Pending' || b.status === 'Partial').length,
    [activeTodayBorrowers]
  );
  const advanceCount = useMemo(
    () => activeTodayBorrowers.filter((b) => b.status === 'Advance').length,
    [activeTodayBorrowers]
  );

  // ── 2B. SEPARATE TODAY'S COLLECTIONS (Group -> Members, Entry & BM Verification) ──
  const todayIso = getTodayStr();
  const todayCollectionsDateIso = activeViewMode === 'today' ? selectedDate || todayIso : todayIso;

  const rawTodayGroups = useMemo<TodayGroupSummary[]>(() => {
    const branchScope =
      !canSwitchAllBranches(actorRole) || (activeBranchId && activeBranchId !== 'all')
        ? activeBranchId
        : null;
    const allGroups = filterByBranchIfScoped(getBranchCollectionGroups(null), branchScope);
    const scopedGroups = filterGroupsForActor(allGroups, currentUser);
    const scopedCustomers = filterCustomersForActor(
      filterByBranchIfScoped(getMonitoredCustomers(null), branchScope),
      allGroups,
      currentUser
    );
    const scopedLoans = filterLoansForActor(
      filterByBranchIfScoped(getMonitoredLoans(null), branchScope),
      scopedCustomers,
      allGroups,
      currentUser
    );
    const scopedCollections = filterCollectionsForActor(
      filterByBranchIfScoped(getMonitoredCollections(null), branchScope),
      allGroups,
      currentUser,
      scopedCustomers
    );

    return buildTodayCollectionGroups({
      targetDateIso: todayCollectionsDateIso,
      groups: scopedGroups,
      customers: scopedCustomers,
      loans: scopedLoans,
      collections: scopedCollections,
      includeAllActiveGroups: includeAllTodayGroups,
    });
  }, [actorRole, activeBranchId, currentUser, todayCollectionsDateIso, includeAllTodayGroups, dataRev]);

  const todaySummaryMetrics = useMemo(() => {
    let recordedAmt = 0;
    let pendingAmt = 0;
    let recordedCount = 0;
    let notRecordedCount = 0;
    let verifiedCount = 0;
    let awaitingVerifyCount = 0;
    for (const grp of rawTodayGroups) {
      recordedAmt += grp.totalRecordedToday;
      pendingAmt += grp.totalPendingToday;
      recordedCount += grp.recordedCount;
      notRecordedCount += Math.max(0, grp.members.length - grp.recordedCount);
      verifiedCount += grp.verifiedCount;
      awaitingVerifyCount += grp.pendingVerifyCount;
    }
    return {
      recordedAmt,
      pendingAmt,
      recordedCount,
      notRecordedCount,
      verifiedCount,
      awaitingVerifyCount,
    };
  }, [rawTodayGroups]);

  const todayGroupSummaryByKey = useMemo(() => {
    const map = new Map<string, TodayGroupSummary>();
    for (const g of rawTodayGroups) {
      map.set(g.key.toLowerCase(), g);
      if (g.groupId) map.set(g.groupId.trim().toLowerCase(), g);
      if (g.groupName) map.set(g.groupName.trim().toLowerCase(), g);
    }
    return map;
  }, [rawTodayGroups]);

  const filteredTodayGroups = useMemo<TodayGroupSummary[]>(() => {
    const q = searchQuery.trim().toLowerCase();
    const digits = searchQuery.replace(/\D/g, '');
    return rawTodayGroups
      .filter((grp) => groupFilter === 'all' || grp.groupName === groupFilter || grp.groupId === groupFilter)
      .map((grp) => {
        const filteredMembers = grp.members.filter((m) => {
          if (todayFilter === 'recorded' && !m.isRecordedToday) return false;
          if (todayFilter === 'pending' && m.isRecordedToday && m.pendingTodayAmount === 0) return false;
          if (todayFilter === 'unverified' && (!m.isRecordedToday || m.bmVerified)) return false;
          if (todayFilter === 'verified' && !m.bmVerified) return false;
          if (!q) return true;
          const nameMatch = m.customerName.toLowerCase().includes(q);
          const idMatch = m.customerId.toLowerCase().includes(q) || m.loanId.toLowerCase().includes(q);
          const groupMatch = grp.groupName.toLowerCase().includes(q) || grp.centerName.toLowerCase().includes(q);
          const phoneMatch =
            digits.length >= 3
              ? m.customerPhone.replace(/\D/g, '').includes(digits)
              : m.customerPhone.toLowerCase().includes(q);
          return nameMatch || idMatch || groupMatch || phoneMatch;
        });
        if (filteredMembers.length === 0) return null;
        return {
          ...grp,
          members: filteredMembers,
        };
      })
      .filter((g): g is TodayGroupSummary => g !== null);
  }, [rawTodayGroups, searchQuery, groupFilter, todayFilter]);

  useEffect(() => {
    if (activeViewMode === 'today' && filteredTodayGroups.length === 1 && !expandedTodayGroupKey) {
      setExpandedTodayGroupKey(filteredTodayGroups[0].key);
    }
  }, [activeViewMode, filteredTodayGroups, expandedTodayGroupKey]);

  const switchViewMode = (mode: 'weekly' | 'today', targetGroupKey?: string | null) => {
    const next = new URLSearchParams(searchParams);
    if (mode === 'today') {
      next.set('view', 'today');
    } else {
      next.delete('view');
    }
    setSearchParams(next, { replace: true });
    if (mode === 'today' && targetGroupKey) {
      setGroupFilter('all');
      setTodayFilter('all');
      setIncludeAllTodayGroups(true);
      setExpandedTodayGroupKey(targetGroupKey);
    }
  };

  // Distinct groups & centers for filter dropdown
  const uniqueGroups = useMemo(() => {
    const set = new Set<string>();
    borrowers.forEach((b) => {
      if (b.groupName) set.add(b.groupName);
    });
    rawTodayGroups.forEach((g) => {
      if (g.groupName) set.add(g.groupName);
    });
    return Array.from(set).sort();
  }, [borrowers, rawTodayGroups]);

  // ── 3. FILTER & SEARCH LOGIC (Section 13, 14: Functional & Normalized) ──
  const filteredBorrowers = useMemo(() => {
    const rawQuery = searchQuery.trim().toLowerCase();
    const queryDigits = searchQuery.replace(/\D/g, '');

    return borrowers.filter((b) => {
      // Status Filter ('actionable' hides already-completed/OK & future-weekday scheduled accounts)
      if (statusFilter === 'actionable') {
        if (b.isEntryLocked || b.isScheduledFutureDay || b.status === 'Collected' || b.status === 'Advance') return false;
      } else if (statusFilter !== 'all' && b.status !== statusFilter) {
        return false;
      }

      // Scheduled Weekday Filter (keep selected date's weekday separate from other weekdays)
      if (dayFilter === 'today') {
        if (b.collectionDay && b.collectionDay.toLowerCase() !== selectedWeekdayName.toLowerCase()) {
          return false;
        }
        if (b.isScheduledFutureDay && !b.collectionDay) {
          return false;
        }
      }

      // Group Filter
      if (groupFilter !== 'all' && b.groupName !== groupFilter) {
        return false;
      }

      // Search Query Normalization
      if (!rawQuery) return true;

      const nameMatch = b.customerName.toLowerCase().includes(rawQuery);
      const idMatch = b.customerId.toLowerCase().includes(rawQuery) || b.loanId.toLowerCase().includes(rawQuery);
      const groupMatch = b.groupName.toLowerCase().includes(rawQuery) || b.centerName.toLowerCase().includes(rawQuery);
      const phoneMatch = queryDigits.length >= 3
        ? b.customerPhone.replace(/\D/g, '').includes(queryDigits)
        : b.customerPhone.toLowerCase().includes(rawQuery);

      return nameMatch || idMatch || groupMatch || phoneMatch;
    });
  }, [borrowers, searchQuery, statusFilter, dayFilter, groupFilter, selectedWeekdayName]);

  const groupedBorrowers = useMemo(() => {
    const map = new Map<
      string,
      {
        key: string;
        groupId?: string;
        groupName: string;
        centerName: string;
        collectionDay?: string;
        members: WeeklyBorrowerRecord[];
        totalDue: number;
        totalCollected: number;
        totalPending: number;
        pendingCount: number;
      }
    >();
    for (const b of filteredBorrowers) {
      const key = (b.groupId || b.groupName || 'General Group').trim();
      const existing = map.get(key) || {
        key,
        groupId: b.groupId,
        groupName: b.groupName || 'General Group',
        centerName: b.centerName || 'Center 01',
        collectionDay: b.collectionDay,
        members: [],
        totalDue: 0,
        totalCollected: 0,
        totalPending: 0,
        pendingCount: 0,
      };
      existing.members.push(b);
      existing.totalDue += b.dueAmount;
      existing.totalCollected += b.collectedAmount;
      existing.totalPending += b.pendingAmount;
      if (b.pendingAmount > 0) existing.pendingCount += 1;
      if (!existing.collectionDay && b.collectionDay) existing.collectionDay = b.collectionDay;
      map.set(key, existing);
    }
    return Array.from(map.values()).sort((a, b) => a.groupName.localeCompare(b.groupName));
  }, [filteredBorrowers]);

  const handleResetFilters = () => {
    setSearchQuery('');
    setSelectedDate(getTodayStr());
    setStatusFilter(isAdminRole ? 'all' : 'actionable');
    setDayFilter('today');
    setGroupFilter('all');
    setTodayFilter('all');
    setExpandedGroupKey(null);
  };

  // ── 4. COLLECTION MODAL & BM VERIFICATION HANDLERS ──
  const handleOpenTodayEntry = (member: TodayMemberEntry) => {
    if (!canPlaceToday) {
      addToast({
        type: 'warning',
        title: 'Access Restricted',
        message: 'Only Admin, Branch Manager, and Field Officer can place Today Collection entries.',
      });
      return;
    }
    const existingWeeklyMatch = borrowers.find(
      (b) => b.loanId === member.loanId && b.customerId === member.customerId
    );
    const borrowerRecord: WeeklyBorrowerRecord = existingWeeklyMatch
      ? {
          ...existingWeeklyMatch,
          dueAmount: member.dueAmount,
          collectedAmount: member.recordedTodayAmount,
          pendingAmount: member.pendingTodayAmount,
          isScheduledFutureDay: false,
          isEntryLocked: member.isRecordedToday && member.pendingTodayAmount === 0,
        }
      : {
          id: member.primaryCollectionId || `COL-W-${member.loanId.replace(/\D/g, '')}-${member.weekNumber}`,
          collectionRecordId: member.primaryCollectionId,
          hasRecordedCollection: member.isRecordedToday,
          customerId: member.customerId,
          customerName: member.customerName,
          customerPhone: member.customerPhone,
          branchId: member.branchId,
          branchName: member.branchName,
          centerName: member.centerName,
          groupId: member.groupId,
          groupName: member.groupName,
          collectionDay: member.collectionDay,
          loanId: member.loanId,
          installmentNo: member.installmentNo,
          weekNumber: member.weekNumber,
          tenorWeeks: member.tenorWeeks,
          remainingWeeks: Math.max(0, member.tenorWeeks - member.weekNumber),
          nextDueDate: todayCollectionsDateIso,
          isScheduledFutureDay: false,
          expectedEndDate: '—',
          dueAmount: member.dueAmount,
          collectedAmount: member.recordedTodayAmount,
          pendingAmount: member.pendingTodayAmount,
          advanceAmount: 0,
          paymentMode: member.paymentMode,
          status:
            member.todayStatus === 'Recorded'
              ? 'Collected'
              : member.todayStatus === 'Partial'
              ? 'Partial'
              : 'Pending',
          isEntryLocked: member.isRecordedToday && member.pendingTodayAmount === 0,
          collectionDate: todayCollectionsDateIso,
          collectionTime: member.collectionTime,
          receiptNumber: member.receiptNumber,
          agentName: member.collectedBy || currentUser?.displayName || 'Collection Officer',
        };

    if (borrowerRecord.isEntryLocked) {
      addToast({
        type: 'info',
        title: 'Entry Already Recorded Today',
        message: `${member.customerName} already has ₹${member.recordedTodayAmount.toLocaleString('en-IN')} recorded today.`,
      });
      return;
    }

    setSelectedBorrower(borrowerRecord);
    const suggestedAmt = borrowerRecord.pendingAmount > 0 ? borrowerRecord.pendingAmount : borrowerRecord.dueAmount;
    setCollectAmount(String(suggestedAmt));
    setPaymentMode('Cash');
    setRemarks('');
    setCollectError('');
  };

  const handleBmVerifyEntries = (collectionIds: string[], targetLabel: string) => {
    if (!canVerifyToday) {
      addToast({
        type: 'warning',
        title: 'BM / Admin Approval Only',
        message: 'Only Branch Manager or Admin can verify and approve received collections.',
      });
      return;
    }
    const allCols = getMonitoredCollections(null);
    const verifierName = currentUser?.displayName || (isBranchManagerRole ? 'Branch Manager' : 'Admin');
    const { updated, verifiedCount } = applyBmCollectionVerification(allCols, collectionIds, verifierName);
    if (verifiedCount === 0) {
      addToast({
        type: 'info',
        title: 'Already Verified',
        message: `${targetLabel} is already verified & approved.`,
      });
      return;
    }
    saveMonitoredCollections(updated);
    try {
      saveDailyBranchEODSnapshot(todayCollectionsDateIso);
    } catch {}
    setDataRev((r) => r + 1);
    addToast({
      type: 'success',
      title: 'Collection Verified & Approved',
      message: `${verifiedCount} today entry${verifiedCount === 1 ? '' : 's'} for ${targetLabel} verified by ${verifierName}.`,
    });
  };

  const handleOpenCollect = (b: WeeklyBorrowerRecord) => {
    if (!canPlaceToday) {
      addToast({
        type: 'warning',
        title: 'Access Restricted',
        message: 'Only Admin, Branch Manager, and Field Officer can record weekly collections.',
      });
      return;
    }
    if (isAdminRole && b.hasRecordedCollection && b.collectionRecordId && b.isEntryLocked) {
      setAdminEditTarget({
        collectionId: b.collectionRecordId,
        customerId: b.customerId,
        customerName: b.customerName,
        loanId: b.loanId,
        dueAmount: b.dueAmount,
        collectedAmount: b.collectedAmount,
        collectionDate: b.collectionDate || getTodayStr(),
        remarks: b.remarks,
      });
      return;
    }
    if (b.isScheduledFutureDay) {
      addToast({
        type: 'info',
        title: `Scheduled for ${b.collectionDay || 'Upcoming Due Date'} (${b.nextDueDate})`,
        message: `${b.customerName} is scheduled for ${b.collectionDay || b.nextDueDate}. Open Today's Collections to place an out-of-schedule entry today, or use Advance Collection.`,
      });
      return;
    }
    if (b.isEntryLocked) {
      addToast({
        type: 'warning',
        title: 'Entry Locked — Duplicate Prevented',
        message: `${b.customerName} (${b.installmentNo}) is already collected with ₹0 pending. Go to Advance Collection and click Allocate to unlock the next entry.`,
      });
      return;
    }
    setSelectedBorrower(b);
    const suggestedAmt = b.pendingAmount > 0 ? b.pendingAmount : b.dueAmount;
    setCollectAmount(String(suggestedAmt));
    setPaymentMode('Cash');
    setRemarks('');
    setCollectError('');
  };

  const handleSaveCollection = async () => {
    if (!selectedBorrower) return;

    if (selectedBorrower.isScheduledFutureDay) {
      setCollectError(
        `This installment is scheduled for ${selectedBorrower.collectionDay || selectedBorrower.nextDueDate}. Collect on ${selectedBorrower.nextDueDate} or use Advance Collection.`
      );
      return;
    }
    if (selectedBorrower.isEntryLocked) {
      setCollectError(
        'Duplicate entry blocked: this installment already has ₹0 pending. Allocate from Advance Collection to enter the next installment.'
      );
      return;
    }

    const enteredAmt = parseFloat(collectAmount);
    if (isNaN(enteredAmt) || enteredAmt <= 0) {
      setCollectError('Please enter a valid collection amount greater than ₹0.');
      return;
    }
    setCollectError('');
    setIsSaving(true);

    try {
      const prevCol = selectedBorrower.collectedAmount || 0;
      const newTotalCol = prevCol + enteredAmt;
      const dueAmt = selectedBorrower.dueAmount;
      const newPending = Math.max(0, dueAmt - newTotalCol);
      const newAdvance = Math.max(0, newTotalCol - dueAmt);

      let newStatus: WeeklyBorrowerRecord['status'] = 'Collected';
      if (newTotalCol < dueAmt) newStatus = 'Partial';
      else if (newTotalCol === dueAmt) newStatus = 'Collected';
      else newStatus = 'Advance';

      const nowTime = new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', hour12: true });
      const nowDate = activeViewMode === 'today' ? todayCollectionsDateIso : getTodayStr();
      const generatedReceipt = `RCP-2026-${Date.now().toString().slice(-4)}`;

      // 1. Update same-week partial collection or create fresh entry for newly allocated installment
      const allCollections = getMonitoredCollections(null);
      const updatedColList = [...allCollections];
      const existingIndex = selectedBorrower.advanceAllocated
        ? -1
        : updatedColList.findIndex(
            (c) =>
              !computeCollectionSplit(c).isStandaloneAdvance &&
              (c.id === selectedBorrower.id ||
                (c.customerId === selectedBorrower.customerId && c.loanId === selectedBorrower.loanId)) &&
              (c.date === nowDate || c.date === 'Today' || c.installment === selectedBorrower.installmentNo)
          );
      const recordId =
        existingIndex >= 0
          ? updatedColList[existingIndex].id
          : `COL-${nowDate}-${Date.now().toString().slice(-5)}`;

      const updatedColRecord: MonitoredCollection = {
        id: recordId,
        customerId: selectedBorrower.customerId,
        customerName: selectedBorrower.customerName,
        customerPhone: selectedBorrower.customerPhone,
        branchId: selectedBorrower.branchId,
        branchName: selectedBorrower.branchName,
        areaRoute: selectedBorrower.centerName,
        area: selectedBorrower.centerName,
        groupId: selectedBorrower.groupId || 'GRP-001',
        groupName: selectedBorrower.groupName || 'General Group',
        loanId: selectedBorrower.loanId,
        installment: selectedBorrower.installmentNo,
        expectedAmount: dueAmt,
        dueAmount: dueAmt,
        collectedAmount: newTotalCol,
        pendingAmount: newPending,
        regularCollectedAmount: Math.min(newTotalCol, dueAmt),
        advanceAmount: newAdvance,
        isStandaloneAdvance: false,
        allocationStatus: newAdvance > 0 ? 'Pending Allocation' : undefined,
        agentName: currentUser?.displayName || selectedBorrower.agentName || 'Authorized CRO',
        agentId: currentUser?.employeeId || currentUser?.uid || 'EMP-004',
        date: nowDate,
        time: nowTime,
        status: (newStatus.toLowerCase() === 'collected' ? 'collected' : newStatus.toLowerCase()) as any,
        paymentMode: `${paymentMode} Collection`,
        receiptNumber: generatedReceipt,
        ncRemarks: remarks || undefined,
      };

      if (existingIndex >= 0) {
        updatedColList[existingIndex] = updatedColRecord;
      } else {
        updatedColList.unshift(updatedColRecord);
      }
      saveMonitoredCollections(updatedColList);
      try {
        saveDailyBranchEODSnapshot(nowDate);
      } catch {}

      // 2. Update Loan record & immediately clear any Advance Allocation lock once satisfied
      const allLoans = getMonitoredLoans(null);
      const loanIndex = allLoans.findIndex((l) => l.id === selectedBorrower.loanId);
      if (loanIndex >= 0) {
        const l = allLoans[loanIndex];
        const completedThisCycle = newPending === 0 && prevCol < dueAmt;
        const nextWeeksCompleted = completedThisCycle
          ? Math.min(l.tenorWeeks || selectedBorrower.tenorWeeks, Math.max(l.weeksCompleted || 0, selectedBorrower.weekNumber))
          : l.weeksCompleted || 0;

        const nextSchedule = Array.isArray(l.schedule)
          ? l.schedule.map((item) =>
              item.week === selectedBorrower.weekNumber && newPending === 0
                ? { ...item, status: 'Paid' as const }
                : item
            )
          : l.schedule;

        allLoans[loanIndex] = {
          ...l,
          paidAmount: (l.paidAmount || 0) + enteredAmt,
          outstandingAmount: Math.max(0, (l.outstandingAmount || 0) - enteredAmt),
          weeksCompleted: nextWeeksCompleted,
          advanceBalance: Math.max(0, (l.advanceBalance || 0) + Math.max(0, newAdvance - (selectedBorrower.advanceAmount || 0))),
          advanceAllocatedForReentry: newPending === 0 ? false : l.advanceAllocatedForReentry,
          advanceAllocatedWeek: newPending === 0 ? undefined : l.advanceAllocatedWeek,
          lastCollectionDate: nowDate,
          lastCollectionReceipt: generatedReceipt,
          schedule: nextSchedule,
        };
        try {
          saveMonitoredLoans(allLoans);
        } catch {}
      }

      // 3. Update Customer History
      const allCustomers = getMonitoredCustomers(null);
      const custIndex = allCustomers.findIndex((c) => c.id === selectedBorrower.customerId);
      if (custIndex >= 0) {
        const cust = allCustomers[custIndex];
        const advSuffix = newAdvance > 0 ? ` (incl. ₹${newAdvance.toLocaleString('en-IN')} advance)` : '';
        const historyEntry = {
          date: new Date().toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' }),
          event: `Weekly Collection (${selectedBorrower.installmentNo}) — ₹${enteredAmt.toLocaleString('en-IN')}${advSuffix}`,
          remarks: `Collected via ${paymentMode}${remarks ? ' (' + remarks + ')' : ''} [${generatedReceipt}]`,
        };
        allCustomers[custIndex] = {
          ...cust,
          history: [historyEntry, ...(cust.history || [])],
          outstandingBalance: Math.max(0, (cust.outstandingBalance || 0) - enteredAmt),
        };
        try {
          saveMonitoredCustomers(allCustomers);
        } catch {}
      }

      // 4. Reload cleanly so remaining weeks, dates, and lock status are exact
      setBorrowers(
        buildWeeklyBorrowersList(
          currentUser?.displayName || 'Collection Officer',
          currentUser,
          activeBranchId,
          selectedDate
        )
      );
      setDataRev((r) => r + 1);

      const updatedRecord: WeeklyBorrowerRecord = {
        ...selectedBorrower,
        id: recordId,
        collectedAmount: newTotalCol,
        pendingAmount: newPending,
        advanceAmount: newAdvance,
        status: newStatus,
        isEntryLocked: newPending === 0,
        advanceAllocated: false,
        paymentMode,
        receiptNumber: generatedReceipt,
        collectionDate: nowDate,
        collectionTime: nowTime,
        remarks,
      };

      addToast({
        type: 'success',
        title: 'Collection Recorded',
        message: `₹${enteredAmt.toLocaleString('en-IN')} received via ${paymentMode} from ${selectedBorrower.customerName}`,
      });

      setSelectedBorrower(null);

      // Auto trigger official PDF bill preview
      handlePreviewBill(updatedRecord);
    } catch (err) {
      console.error('Failed to save collection:', err);
      addToast({
        type: 'error',
        title: 'Collection Failed',
        message: 'Unable to record collection payment. Please try again.',
      });
    } finally {
      setIsSaving(false);
    }
  };

  // ── 5. RECEIPT BILL PREVIEW & DOWNLOAD (Section 19: Real PDF Generator) ──
  const getBorrowerBillOptions = (b: WeeklyBorrowerRecord): PDFBillOptions => {
    const cust = getMonitoredCustomers(null).find((c) => c.id === b.customerId);
    const loan = getMonitoredLoans(null).find((l) => l.id === b.loanId);

    return {
      receiptNo: b.receiptNumber || `RCP-2026-${b.id.replace(/\D/g, '').slice(-4) || '8801'}`,
      date: new Date().toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' }),
      time: b.collectionTime || '11:00 AM',
      customerName: b.customerName,
      customerId: b.customerId,
      phone: b.customerPhone || cust?.phone || '—',
      spouseName: cust?.nomineeName || '—',
      groupName: b.groupName || cust?.groupName || '—',
      centerName: b.centerName || cust?.centerName || '—',
      loanId: b.loanId,
      installmentNo: b.installmentNo,
      demandAmount: b.dueAmount,
      collectedAmount: b.collectedAmount > 0 ? b.collectedAmount : b.dueAmount,
      advanceAmount: b.advanceAmount,
      remainingWeeks: b.remainingWeeks,
      totalWeeks: b.tenorWeeks,
      expectedEndDate: b.expectedEndDate,
      nextDueDate: b.nextDueDate,
      paymentMode: b.paymentMode || 'Cash at Center',
      status: b.status === 'Pending' ? 'Pending' : 'Success',
      agentName: b.agentName || currentUser?.displayName || 'Customer Relationship Officer (CRO)',
      branchName: b.branchName || 'Main Branch - Anna Nagar',
      fileName: `Receipt_${b.customerId}_${b.customerName.replace(/\s+/g, '_')}.pdf`,
      outstandingBalance: loan?.outstandingAmount ?? cust?.outstandingBalance ?? 35000,
      totalLoanAmount: loan?.principalAmount ?? cust?.activeLoanAmount ?? 50000,
      loanProduct: loan?.planName || 'Micro Business Loan (JLG)',
    };
  };

  const handlePreviewBill = async (b: WeeklyBorrowerRecord) => {
    try {
      const opts = getBorrowerBillOptions(b);
      const url = await generateBillPDFBlobUrl(opts);
      setPreviewBlobUrl(url);
      setPreviewTitle(`Payment Receipt Bill — ${b.customerName}`);
      setPreviewFileName(opts.fileName || `Receipt_${b.customerId}.pdf`);
      setIsPreviewOpen(true);
    } catch (err) {
      console.error('Failed to preview bill:', err);
      addToast({
        type: 'error',
        title: 'Preview Failed',
        message: 'Could not generate bill preview.',
      });
    }
  };

  const handleDownloadBill = async (b: WeeklyBorrowerRecord) => {
    try {
      const opts = getBorrowerBillOptions(b);
      await generateBillPDF(opts);
      addToast({
        type: 'success',
        title: 'PDF Bill Downloaded',
        message: `Official receipt for ${b.customerName} downloaded successfully.`,
      });
    } catch (err) {
      console.error('Failed to download bill:', err);
      addToast({
        type: 'error',
        title: 'Download Failed',
        message: 'Could not download receipt PDF.',
      });
    }
  };

  // ── 6. WEEKLY COLLECTION REPORT PDF GENERATOR & EXPORT HANDLERS ──
  const buildWeeklyReportOptions = (): PDFReportOptions => {
    const listToExport = filteredBorrowers;
    const isFiltered = statusFilter !== 'all' || groupFilter !== 'all' || searchQuery.trim() !== '';

    let filterDesc = '';
    if (statusFilter !== 'all') filterDesc += `Status: ${statusFilter}  `;
    if (groupFilter !== 'all') filterDesc += `Group: ${groupFilter}  `;
    if (searchQuery.trim()) filterDesc += `Query: "${searchQuery.trim()}"`;

    const subTitle = isFiltered
      ? `Filtered Collection Ledger (${listToExport.length} accounts | ${filterDesc.trim()})`
      : `Complete Scheduled Weekly Demand & Collection Ledger (${listToExport.length} accounts)`;

    const totalExpDemand = listToExport.reduce((s, b) => s + b.dueAmount, 0);
    const totalExpCollected = listToExport.reduce((s, b) => s + b.collectedAmount, 0);
    const totalExpPending = listToExport.reduce((s, b) => s + b.pendingAmount, 0);
    const completedExp = listToExport.filter((b) => b.status === 'Collected' || b.status === 'Advance').length;
    const recoveryRate = totalExpDemand > 0 ? Math.round((totalExpCollected / totalExpDemand) * 100) : 0;

    const headers = [
      '#',
      'CLIENT ID',
      'BORROWER NAME',
      'CONTACT',
      'GROUP / CENTER',
      'EMI NO',
      'DEMAND (Rs.)',
      'COLLECTED (Rs.)',
      'PENDING (Rs.)',
      'STATUS',
      'MODE',
    ];

    const rows = listToExport.map((b, idx) => [
      (idx + 1).toString(),
      b.customerId,
      b.customerName,
      b.customerPhone || '-',
      `${b.groupName} - ${b.centerName}`,
      b.installmentNo,
      `Rs. ${b.dueAmount.toLocaleString('en-IN')}`,
      `Rs. ${b.collectedAmount.toLocaleString('en-IN')}`,
      `Rs. ${b.pendingAmount.toLocaleString('en-IN')}`,
      b.status,
      b.collectedAmount > 0 ? (b.paymentMode || 'Cash') : '-',
    ]);

    const activeBranchName =
      listToExport[0]?.branchName || 'Main Branch - Anna Nagar';

    const safeFilterSuffix = statusFilter !== 'all' ? `_${statusFilter}` : '';
    const dateStamp = new Date().toISOString().slice(0, 10);

    return {
      title: 'Weekly Collection Schedule & Recovery Report',
      subtitle: subTitle,
      startDate: new Date().toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' }),
      endDate: new Date().toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' }),
      branch: activeBranchName,
      agent: currentUser?.displayName || 'Customer Relationship Officer (CRO)',
      headers,
      rows,
      orientation: 'landscape',
      columnStyles: {
        0: { cellWidth: 10, halign: 'center' },
        1: { cellWidth: 24, fontStyle: 'bold' },
        2: { cellWidth: 38, fontStyle: 'bold' },
        3: { cellWidth: 26 },
        4: { cellWidth: 44 },
        5: { cellWidth: 20, halign: 'center' },
        6: { cellWidth: 24, halign: 'right', fontStyle: 'bold' },
        7: { cellWidth: 24, halign: 'right', fontStyle: 'bold', textColor: [16, 185, 129] },
        8: { cellWidth: 24, halign: 'right', fontStyle: 'bold', textColor: [217, 119, 6] },
        9: { cellWidth: 20, halign: 'center', fontStyle: 'bold' },
        10: { cellWidth: 15, halign: 'center' },
      },
      summaryItems: [
        { label: 'Total Borrowers', value: `${listToExport.length} Accounts` },
        { label: 'Scheduled Demand', value: `Rs. ${totalExpDemand.toLocaleString('en-IN')}` },
        { label: 'Total Collected', value: `Rs. ${totalExpCollected.toLocaleString('en-IN')}` },
        { label: 'Pending Recovery', value: `Rs. ${totalExpPending.toLocaleString('en-IN')}` },
        { label: 'Recovery Rate', value: `${recoveryRate}% (${completedExp} Paid)` },
      ],
      fileName: `Weekly_Collection_Report${safeFilterSuffix}_${dateStamp}.pdf`,
    };
  };

  const handleExportReportPDF = async () => {
    if (filteredBorrowers.length === 0) {
      addToast({
        type: 'warning',
        title: 'No Data to Export',
        message: 'No weekly collection records match the current filter criteria.',
      });
      return;
    }

    try {
      setIsExporting(true);
      const opts = buildWeeklyReportOptions();
      await generateReportPDF(opts);
      addToast({
        type: 'success',
        title: 'Report Downloaded',
        message: `Weekly Collection Report (${filteredBorrowers.length} accounts) downloaded successfully as PDF.`,
      });
    } catch (err) {
      console.error('Failed to export weekly collection PDF:', err);
      addToast({
        type: 'error',
        title: 'Export Failed',
        message: 'Could not generate weekly collection PDF report. Please try again.',
      });
    } finally {
      setIsExporting(false);
    }
  };

  const handlePreviewReportPDF = async () => {
    if (filteredBorrowers.length === 0) {
      addToast({
        type: 'warning',
        title: 'No Data to Preview',
        message: 'No weekly collection records match the current filter criteria.',
      });
      return;
    }

    try {
      const opts = buildWeeklyReportOptions();
      const url = await generateReportPDFBlobUrl(opts);
      setPreviewBlobUrl(url);
      setPreviewTitle('Weekly Collection Schedule & Recovery Report');
      setPreviewFileName(opts.fileName || 'Weekly_Collection_Report.pdf');
      setIsPreviewOpen(true);
    } catch (err) {
      console.error('Failed to preview weekly collection PDF:', err);
      addToast({
        type: 'error',
        title: 'Preview Failed',
        message: 'Could not generate report preview.',
      });
    }
  };

  const handleClosePreview = () => {
    setIsPreviewOpen(false);
    if (previewBlobUrl) {
      URL.revokeObjectURL(previewBlobUrl);
      setPreviewBlobUrl(null);
    }
    setPreviewFileName('');
  };

  if (isCreditManagerRole) {
    return (
      <div className="p-6 max-w-3xl mx-auto">
        <div className="bg-white rounded-2xl border border-amber-200 p-8 text-center space-y-3 shadow-sm">
          <div className="w-12 h-12 rounded-2xl bg-amber-50 border border-amber-200 text-amber-700 mx-auto flex items-center justify-center">
            <Lock size={22} />
          </div>
          <h2 className="text-base font-bold text-[#0B1F3A]">Weekly &amp; Today&apos;s Collections Restricted</h2>
          <p className="text-xs text-slate-600">
            Weekly Collection and Today&apos;s Collections entry/verification are enabled for Admin, Branch Manager, and Field Officer roles only.
          </p>
        </div>
      </div>
    );
  }

  return (
    <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} className="space-y-6 font-body pb-16">
      {/* ── TOP PAGE HEADER WITH EXPORT ACTIONS ── */}
      <PageHeader
        title={activeViewMode === 'today' ? "Today's Collections (Weekly Register)" : 'Weekly Collection'}
        subtitle={
          activeViewMode === 'today'
            ? "Group-wise Today's Collections entry & verification ledger for Admin, Branch Manager, and Field Officer."
            : 'Scheduled weekly borrower installment demand, real-time ledger, and instant receipt generation.'
        }
        breadcrumbs={[
          { label: 'Collections', href: '/collections/weekly' },
          ...(activeViewMode === 'today'
            ? [
                { label: 'Weekly Collection', href: '/collections/weekly' },
                { label: "Today's Collections" },
              ]
            : [{ label: 'Weekly Collection' }]),
        ]}
        actions={
          <div className="flex items-center gap-2.5 flex-wrap">
            <Link
              to="/collections/eod"
              className="inline-flex items-center gap-2 px-3.5 py-2 min-h-[40px] rounded-[10px] bg-[#0B1F3A] hover:bg-[#1E3A8A] text-white font-bold text-xs shadow-sm hover:shadow-md transition-all cursor-pointer"
              title="Go to End of Day (EOD) Currency Counter & Settlement"
            >
              <Banknote size={15} className="text-[#D4AF37]" />
              <span>EOD Settlement</span>
            </Link>
            <button
              type="button"
              onClick={handlePreviewReportPDF}
              disabled={filteredBorrowers.length === 0}
              className="inline-flex items-center gap-2 px-3.5 py-2 min-h-[40px] rounded-[10px] bg-white border border-[#CBD5E1] text-[#0B1F3A] hover:bg-slate-50 font-bold text-xs shadow-2xs hover:border-[#94A3B8] transition-all cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
              title="Preview Weekly Collection Report PDF"
            >
              <Eye size={15} className="text-[#64748B]" />
              <span>Preview Report</span>
            </button>
            <button
              type="button"
              disabled={isExporting || filteredBorrowers.length === 0}
              onClick={handleExportReportPDF}
              className="inline-flex items-center gap-2 px-5 py-2 min-h-[40px] rounded-[10px] bg-[#D4AF37] hover:bg-[#C9A227] text-[#0B1F3A] font-extrabold text-xs shadow-sm hover:shadow-md transition-all cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
              title="Download Weekly Collection Report as PDF"
            >
              {isExporting ? (
                <Loader2 size={15} className="animate-spin text-[#0B1F3A]" />
              ) : (
                <Download size={15} className="text-[#0B1F3A]" />
              )}
              <span>Export PDF Report</span>
            </button>
          </div>
        }
      />

      {/* ── VIEW SWITCHER: WEEKLY SCHEDULE VS SEPARATE TODAY'S COLLECTIONS ── */}
      {canUseTodayCollections && (
        <div className="bg-white rounded-2xl border border-[#E5E7EB] p-2 shadow-[0_2px_10px_rgba(11,31,58,0.04)] flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div className="flex items-center gap-2 flex-wrap">
            <button
              type="button"
              onClick={() => switchViewMode('weekly')}
              className={`inline-flex items-center gap-2 px-4 py-2.5 rounded-xl text-xs font-bold transition-all cursor-pointer ${
                activeViewMode === 'weekly'
                  ? 'bg-[#0B1F3A] text-white shadow-sm'
                  : 'bg-slate-50 text-slate-600 hover:bg-slate-100 hover:text-[#0B1F3A]'
              }`}
            >
              <Calendar size={14} className={activeViewMode === 'weekly' ? 'text-[#D4AF37]' : 'text-slate-400'} />
              <span>Weekly Collection Schedule</span>
            </button>

            <button
              type="button"
              onClick={() => switchViewMode('today')}
              className={`inline-flex items-center gap-2 px-4 py-2.5 rounded-xl text-xs font-bold transition-all cursor-pointer ${
                activeViewMode === 'today'
                  ? 'bg-[#0B1F3A] text-white shadow-sm'
                  : 'bg-[#FAF8F3] text-[#0B1F3A] border border-[#E6D5A7] hover:bg-amber-50'
              }`}
            >
              <Wallet size={14} className="text-[#D4AF37]" />
              <span>Today&apos;s Collections</span>
              <span
                className={`px-2 py-0.5 rounded-full text-[10.5px] font-extrabold tabular-nums ${
                  activeViewMode === 'today'
                    ? 'bg-[#D4AF37] text-[#0B1F3A]'
                    : 'bg-emerald-100 text-emerald-800 border border-emerald-200'
                }`}
              >
                ₹{todaySummaryMetrics.recordedAmt.toLocaleString('en-IN')} • {todaySummaryMetrics.recordedCount}
              </span>
            </button>
          </div>

          <div className="flex items-center gap-2 px-2 text-[11px] font-semibold text-slate-500">
            <span className="w-2 h-2 rounded-full bg-emerald-500 shrink-0" />
            <span>
              {isBranchManagerRole
                ? 'BM Mode: Open any group to verify & approve today’s collections or place entries'
                : isAdminRole
                ? 'Admin Mode: Full entry, edit & BM approval visibility'
                : 'Field Officer Mode: Check today’s recorded entries, BM approval & place new entries'}
            </span>
          </div>
        </div>
      )}

      {activeViewMode === 'today' ? (
        <>
          {/* ── TODAY'S COLLECTIONS SUMMARY CARDS ── */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div className="bg-white rounded-2xl border border-[#E5E7EB] p-5 shadow-[0_2px_10px_rgba(11,31,58,0.04)] flex flex-col justify-between">
              <div className="flex items-center justify-between mb-2">
                <span className="text-[11px] font-bold text-[#64748B] uppercase tracking-wider">
                  TODAY&apos;S RECORDED COLLECTIONS
                </span>
                <div className="p-2 rounded-[8px] bg-[#ECFDF5] text-[#16A37A]">
                  <CheckCircle2 size={18} />
                </div>
              </div>
              <div className="text-2xl font-extrabold text-[#16A37A] tabular-nums">
                ₹{todaySummaryMetrics.recordedAmt.toLocaleString('en-IN')}
              </div>
              <div className="text-xs text-[#16A37A] mt-1 font-medium">
                {todaySummaryMetrics.recordedCount} {todaySummaryMetrics.recordedCount === 1 ? 'Entry' : 'Entries'} Recorded ({todayCollectionsDateIso})
              </div>
            </div>

            <div className="bg-white rounded-2xl border border-[#E5E7EB] p-5 shadow-[0_2px_10px_rgba(11,31,58,0.04)] flex flex-col justify-between">
              <div className="flex items-center justify-between mb-2">
                <span className="text-[11px] font-bold text-[#64748B] uppercase tracking-wider">
                  REMAINING TO RECORD TODAY
                </span>
                <div className="p-2 rounded-[8px] bg-[#FEF2F2] text-[#DC2626]">
                  <Clock size={18} />
                </div>
              </div>
              <div className="text-2xl font-extrabold text-[#DC2626] tabular-nums">
                ₹{todaySummaryMetrics.pendingAmt.toLocaleString('en-IN')}
              </div>
              <div className="text-xs text-[#DC2626] mt-1 font-medium">
                {todaySummaryMetrics.notRecordedCount} {todaySummaryMetrics.notRecordedCount === 1 ? 'Member' : 'Members'} Pending Entry
              </div>
            </div>

            <div className="bg-white rounded-2xl border border-[#E5E7EB] p-5 shadow-[0_2px_10px_rgba(11,31,58,0.04)] flex flex-col justify-between">
              <div className="flex items-center justify-between mb-2">
                <span className="text-[11px] font-bold text-[#64748B] uppercase tracking-wider">
                  BM VERIFICATION STATUS
                </span>
                <div className="p-2 rounded-[8px] bg-[#FFFBEB] text-[#9A7209]">
                  <ShieldCheck size={18} />
                </div>
              </div>
              <div className="text-2xl font-extrabold text-[#0B1F3A] tabular-nums">
                {todaySummaryMetrics.verifiedCount} / {todaySummaryMetrics.recordedCount}
              </div>
              <div className="text-xs text-[#64748B] mt-1 font-medium">
                {todaySummaryMetrics.awaitingVerifyCount > 0
                  ? `${todaySummaryMetrics.awaitingVerifyCount} awaiting BM approval`
                  : todaySummaryMetrics.recordedCount > 0
                  ? 'All recorded entries verified by BM'
                  : 'No recorded entries yet'}
              </div>
            </div>
          </div>

          {/* ── TODAY'S COLLECTIONS GROUP-WISE CONTAINER ── */}
          <div className="bg-white rounded-2xl border border-[#E5E7EB] shadow-[0_2px_10px_rgba(11,31,58,0.04)] overflow-hidden">
            <div className="bg-[#0B1F3A] px-4 sm:px-6 lg:px-8 py-4 border-b border-[#E5E7EB]/10 flex flex-col md:flex-row md:items-center justify-between gap-4 text-white">
              <div>
                <h2 className="text-sm font-semibold text-white tracking-wide uppercase flex items-center gap-2">
                  <span>Today&apos;s Collections — Group &amp; Entry Register</span>
                  <span className="px-2 py-0.5 rounded-full bg-[#D4AF37] text-[#0B1F3A] text-[10px] font-black">
                    {todayCollectionsDateIso}
                  </span>
                </h2>
                <p className="text-xs text-[#94A3B8] mt-0.5">
                  Click any group to open members, verify whether today&apos;s entries are recorded, place entries, or approve as Branch Manager.
                </p>
              </div>

              <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5 w-full md:w-auto">
                <div className="relative w-full md:w-72">
                  <Search size={15} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-[#94A3B8]" />
                  <input
                    type="text"
                    placeholder="Search group, borrower, ID or phone..."
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    className="w-full pl-9 pr-9 py-2 min-h-[40px] rounded-[10px] bg-[#142B4E] border border-[#243E66] text-xs font-body text-white placeholder-gray-400 focus:outline-none focus:border-blue-400 focus:ring-1 focus:ring-blue-400/30 shadow-sm transition-colors"
                  />
                  {searchQuery && (
                    <button
                      type="button"
                      onClick={() => setSearchQuery('')}
                      className="absolute right-3 top-1/2 -translate-y-1/2 text-[#94A3B8] hover:text-white p-1 rounded-full cursor-pointer"
                    >
                      <X size={14} />
                    </button>
                  )}
                </div>
              </div>
            </div>

            {/* Toolbar: Status pills, Date, Scope toggle, Group dropdown */}
            <div className="px-4 sm:px-6 lg:px-8 py-3 bg-[#F8F9FA] border-b border-[#E5E7EB] flex flex-wrap items-center justify-between gap-3 text-xs">
              <div className="flex flex-wrap items-center gap-2">
                {([
                  { key: 'all', label: 'All Today' },
                  { key: 'recorded', label: 'Recorded Only' },
                  { key: 'pending', label: 'Not Recorded' },
                  { key: 'unverified', label: 'Awaiting BM Approval' },
                  { key: 'verified', label: 'BM Verified' },
                ] as const).map((tab) => (
                  <button
                    key={tab.key}
                    type="button"
                    onClick={() => setTodayFilter(tab.key)}
                    className={`px-3 py-1.5 rounded-lg font-semibold transition-all cursor-pointer ${
                      todayFilter === tab.key
                        ? 'bg-[#0B1F3A] text-white shadow-xs'
                        : 'bg-white text-[#64748B] border border-[#E2E8F0] hover:bg-gray-100'
                    }`}
                  >
                    {tab.label}
                  </button>
                ))}

                <div className="flex items-center gap-1.5 ml-1">
                  <span className="text-[#64748B] font-semibold">Date:</span>
                  <input
                    type="date"
                    value={selectedDate}
                    onChange={(e) => {
                      setSelectedDate(e.target.value || getTodayStr());
                      setExpandedTodayGroupKey(null);
                    }}
                    aria-label="Filter today collections by date"
                    className="px-2.5 py-1.5 bg-white border border-[#E2E8F0] rounded-lg text-xs font-semibold text-[#0B1F3A] focus:outline-none focus:border-blue-600 cursor-pointer"
                  />
                </div>

                <button
                  type="button"
                  onClick={() => setIncludeAllTodayGroups((v) => !v)}
                  className={`px-3 py-1.5 rounded-lg font-semibold transition-all cursor-pointer border ${
                    includeAllTodayGroups
                      ? 'bg-[#D4AF37] text-[#0B1F3A] border-[#D4AF37] shadow-xs'
                      : 'bg-white text-[#64748B] border-[#E2E8F0] hover:bg-gray-100'
                  }`}
                  title="Show all active groups so you can place today's entry in any group"
                >
                  {includeAllTodayGroups ? 'Showing All Active Groups' : "Today's Due & Recorded Groups"}
                </button>
              </div>

              {uniqueGroups.length > 0 && (
                <div className="flex items-center gap-1.5">
                  <span className="text-[#64748B] font-semibold">Group:</span>
                  <select
                    value={groupFilter}
                    onChange={(e) => setGroupFilter(e.target.value)}
                    className="px-2.5 py-1.5 bg-white border border-[#E2E8F0] rounded-lg text-xs font-medium text-[#0B1F3A] focus:outline-none focus:border-blue-600 cursor-pointer"
                  >
                    <option value="all">All Groups</option>
                    {uniqueGroups.map((grp) => (
                      <option key={grp} value={grp}>
                        {grp}
                      </option>
                    ))}
                  </select>
                </div>
              )}
            </div>

            {filteredTodayGroups.length === 0 ? (
              <div className="p-12 text-center space-y-3">
                <div className="w-14 h-14 rounded-2xl bg-[#FAF8F3] border border-[#E6D5A7] mx-auto flex items-center justify-center text-[#9A7209]">
                  <Users size={26} />
                </div>
                <h3 className="text-base font-bold text-[#0B1F3A]">
                  No groups found in Today&apos;s Collections for {todayCollectionsDateIso}
                </h3>
                <p className="text-xs text-[#64748B] max-w-md mx-auto">
                  Toggle &quot;Show All Active Groups&quot; to open any branch group and place a collection entry for today.
                </p>
                <div className="flex items-center justify-center gap-2 pt-1">
                  {!includeAllTodayGroups && (
                    <button
                      type="button"
                      onClick={() => setIncludeAllTodayGroups(true)}
                      className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#D4AF37] text-[#0B1F3A] text-xs font-bold cursor-pointer hover:bg-[#C9A227]"
                    >
                      <PlusCircle size={14} />
                      <span>Show All Active Groups to Place Entry</span>
                    </button>
                  )}
                  {(todayFilter !== 'all' || searchQuery || groupFilter !== 'all') && (
                    <button
                      type="button"
                      onClick={handleResetFilters}
                      className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#0B1F3A] text-white text-xs font-semibold cursor-pointer"
                    >
                      <RotateCcw size={13} />
                      <span>Reset Filters</span>
                    </button>
                  )}
                </div>
              </div>
            ) : (
              <div className="divide-y divide-[#E5E7EB]">
                <div className="px-4 sm:px-6 py-2.5 bg-[#FAF8F3] border-b border-[#E5E7EB] flex items-center justify-between text-[11px] font-semibold text-[#64748B]">
                  <span>
                    Showing <strong className="text-[#0B1F3A]">{filteredTodayGroups.length}</strong> Group{filteredTodayGroups.length === 1 ? '' : 's'} for <strong className="text-[#0B1F3A]">{todayCollectionsDateIso}</strong> — click a group to open entries &amp; verification
                  </span>
                </div>

                {filteredTodayGroups.map((grp) => {
                  const isExpanded = expandedTodayGroupKey === grp.key;
                  const unverifiedIds = grp.members
                    .filter((m) => m.isRecordedToday && !m.bmVerified)
                    .flatMap((m) => m.todayCollectionIds);

                  return (
                    <div key={grp.key} className="bg-white">
                      <div
                        role="button"
                        tabIndex={0}
                        onClick={() => setExpandedTodayGroupKey((prev) => (prev === grp.key ? null : grp.key))}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter' || e.key === ' ') {
                            e.preventDefault();
                            setExpandedTodayGroupKey((prev) => (prev === grp.key ? null : grp.key));
                          }
                        }}
                        className={`w-full px-4 sm:px-6 py-4 flex flex-col lg:flex-row lg:items-center justify-between gap-3 text-left transition-colors cursor-pointer ${
                          isExpanded ? 'bg-blue-50/40' : 'hover:bg-slate-50/80'
                        }`}
                      >
                        <div className="flex items-center gap-3 min-w-0">
                          <div
                            className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 border ${
                              grp.totalRecordedToday > 0
                                ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                                : 'bg-amber-50 text-[#9A7209] border-amber-200'
                            }`}
                          >
                            <Users size={17} />
                          </div>
                          <div className="min-w-0">
                            <div className="flex items-center gap-2 flex-wrap">
                              <span className="font-bold text-sm text-[#0B1F3A] truncate">{grp.groupName}</span>
                              {grp.collectionDay && (
                                <span className="px-2 py-0.5 rounded-full bg-slate-100 text-slate-700 border border-slate-200 text-[10px] font-bold uppercase">
                                  {grp.collectionDay}
                                </span>
                              )}
                              <span className="px-2 py-0.5 rounded-full bg-[#FAF8F3] text-[#0B1F3A] border border-[#E6D5A7] text-[10px] font-bold">
                                {grp.recordedCount}/{grp.members.length} Recorded
                              </span>
                              {grp.recordedCount > 0 && (
                                <span
                                  className={`px-2 py-0.5 rounded-full text-[10px] font-bold border ${
                                    grp.pendingVerifyCount === 0
                                      ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                                      : 'bg-amber-50 text-amber-800 border-amber-200'
                                  }`}
                                >
                                  {grp.pendingVerifyCount === 0
                                    ? 'BM Verified ✓'
                                    : `${grp.pendingVerifyCount} Pending BM Approval`}
                                </span>
                              )}
                            </div>
                            <div className="text-[11px] text-[#64748B] flex items-center gap-2 mt-0.5 flex-wrap">
                              <span className="inline-flex items-center gap-1">
                                <Building2 size={11} className="text-[#94A3B8]" />
                                {grp.centerName}
                              </span>
                              {grp.assignedEmployeeName && (
                                <span>• Officer: <strong className="text-[#0B1F3A]">{grp.assignedEmployeeName}</strong></span>
                              )}
                            </div>
                          </div>
                        </div>

                        <div className="flex items-center justify-between lg:justify-end gap-4 sm:gap-5 shrink-0 flex-wrap">
                          <div className="text-left lg:text-right">
                            <div className="text-[10px] uppercase font-bold text-[#64748B]">Today Due</div>
                            <div className="text-xs font-extrabold text-[#0B1F3A] tabular-nums">
                              ₹{grp.totalDue.toLocaleString('en-IN')}
                            </div>
                          </div>
                          <div className="text-left lg:text-right">
                            <div className="text-[10px] uppercase font-bold text-[#64748B]">Recorded Today</div>
                            <div className="text-xs font-extrabold text-[#16A37A] tabular-nums">
                              ₹{grp.totalRecordedToday.toLocaleString('en-IN')}
                            </div>
                          </div>
                          <div className="text-left lg:text-right">
                            <div className="text-[10px] uppercase font-bold text-[#64748B]">Remaining</div>
                            <div className={`text-xs font-extrabold tabular-nums ${grp.totalPendingToday > 0 ? 'text-[#DC2626]' : 'text-[#059669]'}`}>
                              {grp.totalPendingToday > 0 ? `₹${grp.totalPendingToday.toLocaleString('en-IN')}` : 'Settled'}
                            </div>
                          </div>

                          {canVerifyToday && unverifiedIds.length > 0 && (
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                handleBmVerifyEntries(unverifiedIds, grp.groupName);
                              }}
                              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-[11px] font-bold shadow-xs cursor-pointer"
                            >
                              <ShieldCheck size={13} />
                              <span>Verify Group ({unverifiedIds.length})</span>
                            </button>
                          )}

                          <div className="w-8 h-8 rounded-lg bg-[#F8F9FA] border border-[#E2E8F0] flex items-center justify-center text-[#0B1F3A]">
                            {isExpanded ? <ChevronDown size={16} /> : <ChevronRight size={16} />}
                          </div>
                        </div>
                      </div>

                      {isExpanded && (
                        <div className="border-t border-[#E5E7EB] bg-[#F8FAFC]/60">
                          <div className="hidden md:block overflow-x-auto custom-scrollbar">
                            <table className="w-full text-left text-xs font-body border-collapse min-w-[1150px]">
                              <thead className="bg-[#F8F9FA] border-b border-[#E5E7EB]">
                                <tr className="text-[#64748B] font-bold uppercase tracking-wider text-[11px]">
                                  <th className="py-3 px-4 text-left">Borrower</th>
                                  <th className="py-3 px-4 text-left">Loan / Installment</th>
                                  <th className="py-3 px-4 text-right">Due Amount</th>
                                  <th className="py-3 px-4 text-right">Recorded Today</th>
                                  <th className="py-3 px-4 text-center">Entry Status</th>
                                  <th className="py-3 px-4 text-center">BM Verification</th>
                                  <th className="py-3 px-4 text-center">Action</th>
                                </tr>
                              </thead>
                              <tbody className="divide-y divide-gray-100 bg-white">
                                {grp.members.map((m) => (
                                  <tr key={m.borrowerKey} className="hover:bg-blue-50/30 transition-colors">
                                    <td className="py-3.5 px-4 whitespace-nowrap">
                                      <div className="flex items-center gap-2.5">
                                        <Avatar name={m.customerName} size="sm" />
                                        <div>
                                          <div className="font-bold text-[#0B1F3A] text-sm">{m.customerName}</div>
                                          <div className="text-[11px] text-[#64748B] font-mono">
                                            {m.customerId}{m.customerPhone ? ` • ${m.customerPhone}` : ''}
                                          </div>
                                        </div>
                                      </div>
                                    </td>
                                    <td className="py-3.5 px-4 whitespace-nowrap">
                                      <div className="font-semibold text-[#0B1F3A]">Week {m.installmentNo}</div>
                                      <div className="text-[11px] font-mono text-blue-600 font-semibold">{m.loanId}</div>
                                    </td>
                                    <td className="py-3.5 px-4 text-right font-bold text-[#0B1F3A] tabular-nums">
                                      ₹{m.dueAmount.toLocaleString('en-IN')}
                                    </td>
                                    <td className="py-3.5 px-4 text-right whitespace-nowrap">
                                      <div className={`font-extrabold text-sm tabular-nums ${m.isRecordedToday ? 'text-[#16A37A]' : 'text-slate-400'}`}>
                                        ₹{m.recordedTodayAmount.toLocaleString('en-IN')}
                                      </div>
                                      {m.isRecordedToday && (
                                        <div className="text-[10px] text-slate-500">
                                          {m.paymentMode || 'Cash'}{m.collectionTime ? ` • ${m.collectionTime}` : ''}{m.receiptNumber ? ` • #${m.receiptNumber}` : ''}
                                        </div>
                                      )}
                                    </td>
                                    <td className="py-3.5 px-4 text-center whitespace-nowrap">
                                      <span
                                        className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-bold border ${
                                          m.todayStatus === 'Recorded'
                                            ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                                            : m.todayStatus === 'Partial'
                                            ? 'bg-amber-50 text-amber-800 border-amber-200'
                                            : 'bg-rose-50 text-rose-700 border-rose-200'
                                        }`}
                                      >
                                        {m.todayStatus === 'Recorded' ? 'Recorded Today ✓' : m.todayStatus === 'Partial' ? 'Partial Today' : 'Not Recorded'}
                                      </span>
                                      {m.collectedBy && m.isRecordedToday && (
                                        <div className="text-[10px] text-slate-500 mt-0.5">By {m.collectedBy}</div>
                                      )}
                                    </td>
                                    <td className="py-3.5 px-4 text-center whitespace-nowrap">
                                      {!m.isRecordedToday ? (
                                        <span className="text-[11px] text-slate-400 font-medium">—</span>
                                      ) : m.bmVerified ? (
                                        <div>
                                          <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-bold bg-emerald-50 text-emerald-700 border border-emerald-200">
                                            <ShieldCheck size={12} />
                                            <span>BM Verified ✓</span>
                                          </span>
                                          {m.bmVerifiedBy && (
                                            <div className="text-[10px] text-slate-500 mt-0.5">Approved by {m.bmVerifiedBy}</div>
                                          )}
                                        </div>
                                      ) : (
                                        <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-bold bg-amber-50 text-amber-800 border border-amber-200">
                                          <Clock size={12} />
                                          <span>Awaiting BM Approval</span>
                                        </span>
                                      )}
                                    </td>
                                    <td className="py-3.5 px-4 text-center whitespace-nowrap">
                                      <div className="inline-flex items-center justify-center gap-1.5">
                                        {canPlaceToday && (!m.isRecordedToday || m.pendingTodayAmount > 0) && (
                                          <button
                                            type="button"
                                            onClick={() => handleOpenTodayEntry(m)}
                                            className="inline-flex items-center gap-1 px-3 py-1.5 min-h-[34px] rounded-lg bg-[#D4AF37] hover:bg-[#C9A227] text-[#0B1F3A] font-extrabold text-xs shadow-xs cursor-pointer"
                                          >
                                            <PlusCircle size={13} />
                                            <span>{m.pendingTodayAmount > 0 && m.isRecordedToday ? 'Add Pending' : 'Place Entry'}</span>
                                          </button>
                                        )}

                                        {canVerifyToday && m.isRecordedToday && !m.bmVerified && m.todayCollectionIds.length > 0 && (
                                          <button
                                            type="button"
                                            onClick={() => handleBmVerifyEntries(m.todayCollectionIds, m.customerName)}
                                            className="inline-flex items-center gap-1 px-3 py-1.5 min-h-[34px] rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs shadow-xs cursor-pointer"
                                          >
                                            <Check size={13} />
                                            <span>Verify &amp; Approve</span>
                                          </button>
                                        )}

                                        {isAdminRole && m.primaryCollectionId && m.isRecordedToday && (
                                          <button
                                            type="button"
                                            onClick={() =>
                                              setAdminEditTarget({
                                                collectionId: m.primaryCollectionId!,
                                                customerId: m.customerId,
                                                customerName: m.customerName,
                                                loanId: m.loanId,
                                                dueAmount: m.dueAmount,
                                                collectedAmount: m.recordedTodayAmount,
                                                collectionDate: todayCollectionsDateIso,
                                              })
                                            }
                                            className="inline-flex items-center gap-1 px-2.5 py-1.5 min-h-[34px] rounded-lg bg-[#0B1F3A] hover:bg-[#15345e] text-white font-bold text-xs cursor-pointer"
                                          >
                                            <Edit3 size={12} className="text-[#D4AF37]" />
                                            <span>Edit / Zero</span>
                                          </button>
                                        )}

                                        <button
                                          type="button"
                                          onClick={() =>
                                            setHistoryTarget({
                                              customerId: m.customerId,
                                              customerName: m.customerName,
                                              loanId: m.loanId,
                                              groupName: m.groupName,
                                              centerName: m.centerName,
                                            })
                                          }
                                          className="p-2 min-h-[34px] rounded-lg bg-[#F8F9FA] hover:bg-[#0B1F3A] text-[#0B1F3A] hover:text-white border border-[#E5E7EB] transition-colors cursor-pointer"
                                          title="View Balance History"
                                        >
                                          <History size={14} />
                                        </button>
                                      </div>
                                    </td>
                                  </tr>
                                ))}
                              </tbody>
                            </table>
                          </div>

                          {/* Mobile cards for Today's Collections */}
                          <div className="md:hidden divide-y divide-[#E5E7EB] bg-white">
                            {grp.members.map((m) => (
                              <div key={m.borrowerKey} className="p-4 space-y-3">
                                <div className="flex items-start justify-between gap-2">
                                  <div>
                                    <h4 className="text-sm font-bold text-[#0B1F3A]">{m.customerName}</h4>
                                    <p className="text-[11px] font-mono text-slate-500">
                                      {m.customerId} • {m.loanId} • Week {m.installmentNo}
                                    </p>
                                  </div>
                                  <span
                                    className={`px-2 py-0.5 rounded-full text-[10px] font-bold border ${
                                      m.todayStatus === 'Recorded'
                                        ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                                        : m.todayStatus === 'Partial'
                                        ? 'bg-amber-50 text-amber-800 border-amber-200'
                                        : 'bg-rose-50 text-rose-700 border-rose-200'
                                    }`}
                                  >
                                    {m.todayStatus === 'Recorded' ? 'Recorded ✓' : m.todayStatus}
                                  </span>
                                </div>

                                <div className="grid grid-cols-2 gap-2 text-xs bg-[#F8F9FA] p-2.5 rounded-xl border border-[#E2E8F0]">
                                  <div>
                                    <span className="text-[10px] text-slate-500 uppercase font-semibold block">Due / Recorded</span>
                                    <span className="font-bold text-[#0B1F3A]">₹{m.dueAmount.toLocaleString('en-IN')}</span>
                                    <span className="text-[#16A37A] font-bold ml-1.5">/ ₹{m.recordedTodayAmount.toLocaleString('en-IN')}</span>
                                  </div>
                                  <div>
                                    <span className="text-[10px] text-slate-500 uppercase font-semibold block">BM Approval</span>
                                    <span className={`font-bold ${m.bmVerified ? 'text-emerald-700' : 'text-amber-700'}`}>
                                      {!m.isRecordedToday ? '—' : m.bmVerified ? 'BM Verified ✓' : 'Awaiting BM'}
                                    </span>
                                  </div>
                                </div>

                                <div className="flex items-center gap-2 flex-wrap">
                                  {canPlaceToday && (!m.isRecordedToday || m.pendingTodayAmount > 0) && (
                                    <button
                                      type="button"
                                      onClick={() => handleOpenTodayEntry(m)}
                                      className="flex-1 inline-flex items-center justify-center gap-1 py-2 px-3 rounded-lg bg-[#D4AF37] text-[#0B1F3A] font-extrabold text-xs"
                                    >
                                      <PlusCircle size={13} />
                                      <span>{m.isRecordedToday ? 'Add Pending' : 'Place Entry'}</span>
                                    </button>
                                  )}
                                  {canVerifyToday && m.isRecordedToday && !m.bmVerified && m.todayCollectionIds.length > 0 && (
                                    <button
                                      type="button"
                                      onClick={() => handleBmVerifyEntries(m.todayCollectionIds, m.customerName)}
                                      className="flex-1 inline-flex items-center justify-center gap-1 py-2 px-3 rounded-lg bg-emerald-600 text-white font-bold text-xs"
                                    >
                                      <Check size={13} />
                                      <span>Verify &amp; Approve</span>
                                    </button>
                                  )}
                                </div>
                              </div>
                            ))}
                          </div>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </>
      ) : (
        <>
          {/* ── KPI METRIC CARDS (Real Production Data) ── */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        {/* Card 1: Weekly Scheduled Demand */}
        <div className="bg-[#FFFFFF] rounded-2xl border border-[#E5E7EB] p-5 shadow-[0_2px_10px_rgba(11,31,58,0.04)] flex flex-col justify-between">
          <div className="flex items-center justify-between mb-2">
            <span className="text-[11px] font-bold text-[#64748B] uppercase tracking-wider">
              WEEKLY SCHEDULED DEMAND
            </span>
            <div className="p-2 rounded-[8px] bg-[#FFFBEB] text-[#D4AF37]">
              <Calendar size={18} />
            </div>
          </div>
          <div className="text-2xl font-extrabold text-[#0B1F3A]">
            ₹{totalDemand.toLocaleString('en-IN')}
          </div>
          <div className="text-xs text-[#64748B] mt-1 font-medium">
            {borrowers.length} Assigned {borrowers.length === 1 ? 'Borrower' : 'Borrowers'}
          </div>
        </div>

        {/* Card 2: Total Collected */}
        <div className="bg-[#FFFFFF] rounded-2xl border border-[#E5E7EB] p-5 shadow-[0_2px_10px_rgba(11,31,58,0.04)] flex flex-col justify-between">
          <div className="flex items-center justify-between mb-2">
            <span className="text-[11px] font-bold text-[#64748B] uppercase tracking-wider">
              TOTAL COLLECTED
            </span>
            <div className="p-2 rounded-[8px] bg-[#ECFDF5] text-[#16A37A]">
              <CheckCircle2 size={18} />
            </div>
          </div>
          <div className="text-2xl font-extrabold text-[#16A37A]">
            ₹{totalCollected.toLocaleString('en-IN')}
          </div>
          <div className="text-xs text-[#16A37A] mt-1 font-medium">
            {completedCount} Completed {advanceCount > 0 ? `(${advanceCount} Advance)` : 'on schedule'}
          </div>
        </div>

        {/* Card 3: Pending Recovery (NC) */}
        <div className="bg-[#FFFFFF] rounded-2xl border border-[#E5E7EB] p-5 shadow-[0_2px_10px_rgba(11,31,58,0.04)] flex flex-col justify-between">
          <div className="flex items-center justify-between mb-2">
            <span className="text-[11px] font-bold text-[#64748B] uppercase tracking-wider">
              PENDING RECOVERY (NC)
            </span>
            <div className="p-2 rounded-[8px] bg-[#FEF2F2] text-[#DC2626]">
              <Clock size={18} />
            </div>
          </div>
          <div className="text-2xl font-extrabold text-[#DC2626]">
            ₹{totalPending.toLocaleString('en-IN')}
          </div>
          <div className="text-xs text-[#DC2626] mt-1 font-medium">
            {pendingCount} Pending {pendingCount === 1 ? 'Account' : 'Accounts'}
          </div>
        </div>
      </div>

      {/* ── MAIN TABLE CONTAINER CARD ── */}
      <div className="bg-[#FFFFFF] rounded-2xl border border-[#E5E7EB] shadow-[0_2px_10px_rgba(11,31,58,0.04)] overflow-hidden">
        {/* Dark Navy Section Header (Section 15: Weekly Schedule Context) */}
        <div className="bg-[#0B1F3A] px-4 sm:px-6 lg:px-8 py-4 border-b border-[#E5E7EB]/10 flex flex-col md:flex-row md:items-center justify-between gap-4 text-white">
          <div className="flex items-center gap-3">
            <div>
              <h2 className="text-sm font-semibold text-[#FFFFFF] tracking-wide uppercase">
                Weekly Collection Schedule
              </h2>
              <p className="text-xs text-[#94A3B8] mt-0.5">
                Scheduled weekly installment demand, borrower ledger, and instant receipt generation.
              </p>
            </div>
          </div>

          {/* Quick Search & Direct Export PDF */}
          <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5 w-full md:w-auto">
            <div className="relative w-full md:w-72">
              <Search size={15} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-[#94A3B8]" />
              <input
                type="text"
                placeholder="Search customer, ID, phone or group..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className="w-full pl-9 pr-9 py-2 min-h-[40px] rounded-[10px] bg-[#142B4E] border border-[#243E66] text-xs font-body text-white placeholder-gray-400 focus:outline-none focus:border-blue-400 focus:ring-1 focus:ring-blue-400/30 shadow-sm transition-colors"
              />
              {searchQuery && (
                <button
                  type="button"
                  onClick={() => setSearchQuery('')}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-[#94A3B8] hover:text-white p-1 rounded-full cursor-pointer"
                >
                  <X size={14} />
                </button>
              )}
            </div>

            <button
              type="button"
              disabled={isExporting || filteredBorrowers.length === 0}
              onClick={handleExportReportPDF}
              className="inline-flex items-center justify-center gap-1.5 px-4 py-2 min-h-[40px] rounded-[10px] bg-[#D4AF37] hover:bg-[#C9A227] text-[#0B1F3A] font-bold text-xs shadow-sm hover:shadow-md transition-all cursor-pointer whitespace-nowrap disabled:opacity-50 disabled:cursor-not-allowed"
              title="Download Weekly Collection Report as PDF"
            >
              {isExporting ? (
                <Loader2 size={14} className="animate-spin text-[#0B1F3A]" />
              ) : (
                <Download size={14} className="text-[#0B1F3A]" />
              )}
              <span>Export PDF</span>
            </button>
          </div>
        </div>

        {/* Filters & Export Toolbar */}
        <div className="px-4 sm:px-6 lg:px-8 py-3 bg-[#F8F9FA] border-b border-[#E5E7EB] flex flex-wrap items-center justify-between gap-3 text-xs">
          <div className="flex flex-wrap items-center gap-2 sm:gap-3">
            <div className="flex items-center gap-1.5 text-[#64748B] font-semibold">
              <Filter size={13} />
              <span>Status:</span>
            </div>
            {(['actionable', 'all', 'Pending', 'Partial', 'Collected', 'Advance'] as const).map((status) => (
              <button
                key={status}
                type="button"
                onClick={() => setStatusFilter(status)}
                className={`px-3 py-1.5 rounded-lg font-semibold transition-all cursor-pointer ${
                  statusFilter === status
                    ? 'bg-[#0B1F3A] text-white shadow-xs'
                    : 'bg-white text-[#64748B] border border-[#E2E8F0] hover:bg-gray-100'
                }`}
              >
                {status === 'actionable' ? 'Due / Pending Only' : status === 'all' ? 'All' : status}
              </button>
            ))}

            <div className="flex items-center gap-1.5">
              <span className="text-[#64748B] font-semibold">Date:</span>
              <input
                type="date"
                value={selectedDate}
                onChange={(e) => {
                  setSelectedDate(e.target.value || getTodayStr());
                  setExpandedGroupKey(null);
                }}
                aria-label="Filter collection schedule by date"
                className="px-2.5 py-1.5 bg-white border border-[#E2E8F0] rounded-lg text-xs font-semibold text-[#0B1F3A] focus:outline-none focus:border-blue-600 focus:ring-1 focus:ring-blue-600/30 cursor-pointer"
              />
            </div>

            <button
              type="button"
              onClick={() => {
                setDayFilter((prev) => (prev === 'today' ? 'all' : 'today'));
                setExpandedGroupKey(null);
              }}
              className={`px-3 py-1.5 rounded-lg font-semibold transition-all cursor-pointer border ${
                dayFilter === 'today'
                  ? 'bg-[#D4AF37] text-[#0B1F3A] border-[#D4AF37] shadow-xs'
                  : 'bg-white text-[#64748B] border-[#E2E8F0] hover:bg-gray-100'
              }`}
              title={`Filter groups scheduled on ${selectedWeekdayName}`}
            >
              {dayFilter === 'today' ? `${selectedWeekdayName} Schedule` : `All Weekdays`}
            </button>

            {/* Group selector */}
            {uniqueGroups.length > 0 && (
              <div className="flex items-center gap-1.5 ml-0 sm:ml-2">
                <span className="text-[#64748B] font-semibold">Group:</span>
                <select
                  value={groupFilter}
                  onChange={(e) => {
                    setGroupFilter(e.target.value);
                    setExpandedGroupKey(null);
                  }}
                  className="px-2.5 py-1.5 bg-white border border-[#E2E8F0] rounded-lg text-xs font-medium text-[#0B1F3A] focus:outline-none focus:border-blue-600 focus:ring-1 focus:ring-blue-600/30 cursor-pointer"
                >
                  <option value="all">All Groups</option>
                  {uniqueGroups.map((grp) => (
                    <option key={grp} value={grp}>
                      {grp}
                    </option>
                  ))}
                </select>
              </div>
            )}
          </div>

          {/* Right Action Group: Reset Filters & Export Options */}
          <div className="flex items-center gap-2 sm:gap-3 ml-auto">
            {/* Reset Filters */}
            {(searchQuery || statusFilter !== (isAdminRole ? 'all' : 'actionable') || groupFilter !== 'all' || selectedDate !== getTodayStr() || dayFilter !== 'today') && (
              <button
                type="button"
                onClick={handleResetFilters}
                className="inline-flex items-center gap-1 text-xs text-[#DC2626] font-semibold hover:underline cursor-pointer mr-1"
              >
                <RotateCcw size={13} />
                <span>Reset Filters</span>
              </button>
            )}

            {/* Preview Report Button */}
            <button
              type="button"
              onClick={handlePreviewReportPDF}
              disabled={filteredBorrowers.length === 0}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white border border-[#CBD5E1] text-[#0B1F3A] hover:bg-slate-50 font-semibold text-xs shadow-2xs hover:border-[#94A3B8] transition-colors cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
              title="Preview Weekly Collection Report PDF"
            >
              <Eye size={13} className="text-[#64748B]" />
              <span>Preview Report</span>
            </button>

            {/* Export / Download Report PDF Button */}
            <button
              type="button"
              disabled={isExporting || filteredBorrowers.length === 0}
              onClick={handleExportReportPDF}
              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-[#D4AF37] hover:bg-[#C9A227] text-[#0B1F3A] font-bold text-xs shadow-xs hover:shadow-md transition-all cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
              title="Download Weekly Collection Report as PDF"
            >
              {isExporting ? (
                <Loader2 size={13} className="animate-spin text-[#0B1F3A]" />
              ) : (
                <Download size={13} className="text-[#0B1F3A]" />
              )}
              <span>Export PDF</span>
            </button>
          </div>
        </div>

        {/* ── DATA STATE HANDLERS ── */}
        {isLoading ? (
          <div className="p-12 text-center flex flex-col items-center justify-center space-y-3">
            <Loader2 size={32} className="animate-spin text-[#D4AF37]" />
            <p className="text-sm font-medium text-[#64748B]">Loading weekly collection schedule...</p>
          </div>
        ) : dataError ? (
          <div className="p-12 text-center flex flex-col items-center justify-center space-y-3">
            <div className="w-14 h-14 rounded-2xl bg-[#FEF2F2] border border-[#FECACA] flex items-center justify-center text-[#DC2626]">
              <AlertCircle size={28} />
            </div>
            <h3 className="text-base font-bold text-[#0B1F3A]">Unable to load collection records.</h3>
            <p className="text-xs text-[#64748B] max-w-md">
              There was a problem retrieving weekly collection schedules from the system.
            </p>
            <button
              type="button"
              onClick={() => loadWeeklyCollections(false)}
              className="inline-flex items-center gap-2 px-6 py-2.5 rounded-[10px] bg-[#D4AF37] text-white text-xs font-semibold hover:bg-[#C9A227] transition-colors cursor-pointer"
            >
              <RefreshCw size={14} />
              <span>Try Again</span>
            </button>
          </div>
        ) : filteredBorrowers.length === 0 ? (
          <div className="p-12 text-center flex flex-col items-center justify-center space-y-3">
            <div className="w-14 h-14 rounded-2xl bg-[#F8F9FA] border border-[#E2E8F0] flex items-center justify-center text-[#94A3B8]">
              <SearchX size={28} />
            </div>
            <h3 className="text-base font-bold text-[#0B1F3A]">
              {borrowers.length === 0 ? 'No weekly collections scheduled' : 'No matching customers found'}
            </h3>
            <p className="text-xs text-[#64748B] max-w-md">
              {borrowers.length === 0
                ? 'There are no collection records available for the selected schedule.'
                : 'Try a different customer name, ID, mobile number or group.'}
            </p>
            {(searchQuery || statusFilter !== 'all' || groupFilter !== 'all') && (
              <button
                type="button"
                onClick={handleResetFilters}
                className="inline-flex items-center gap-2 px-5 py-2 rounded-[10px] bg-[#0B1F3A] text-white text-xs font-semibold hover:bg-[#15345e] transition-colors cursor-pointer"
              >
                <RotateCcw size={14} />
                <span>Reset Filters</span>
              </button>
            )}
          </div>
        ) : (
          <div className="divide-y divide-[#E5E7EB]">
            <div className="px-4 sm:px-6 py-2.5 bg-[#FAF8F3] border-b border-[#E5E7EB] flex items-center justify-between text-[11px] font-semibold text-[#64748B]">
              <span>
                Showing <strong className="text-[#0B1F3A]">{groupedBorrowers.length}</strong> Center / Group{groupedBorrowers.length === 1 ? '' : 's'} ({filteredBorrowers.length} member{filteredBorrowers.length === 1 ? '' : 's'}) for <strong className="text-[#0B1F3A]">{selectedWeekdayName}, {selectedDate}</strong> — click any group to expand members
              </span>
            </div>

            {groupedBorrowers.map((grp) => {
              const isExpanded = expandedGroupKey === grp.key;
              const hasPending = grp.totalPending > 0;
              const todayGrp =
                todayGroupSummaryByKey.get((grp.groupId || '').trim().toLowerCase()) ||
                todayGroupSummaryByKey.get(grp.groupName.trim().toLowerCase()) ||
                todayGroupSummaryByKey.get(grp.key.trim().toLowerCase());
              const targetTodayKey = todayGrp?.key || (grp.groupId || grp.groupName || grp.key).trim().toLowerCase();
              return (
                <div key={grp.key} className="bg-white">
                  <div
                    role="button"
                    tabIndex={0}
                    onClick={() => setExpandedGroupKey((prev) => (prev === grp.key ? null : grp.key))}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault();
                        setExpandedGroupKey((prev) => (prev === grp.key ? null : grp.key));
                      }
                    }}
                    className={`w-full px-4 sm:px-6 py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-left transition-colors cursor-pointer ${
                      isExpanded ? 'bg-blue-50/40' : 'hover:bg-slate-50/80'
                    }`}
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <div
                        className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 border ${
                          hasPending
                            ? 'bg-amber-50 text-[#9A7209] border-amber-200'
                            : 'bg-emerald-50 text-emerald-700 border-emerald-200'
                        }`}
                      >
                        <Users size={17} />
                      </div>
                      <div className="min-w-0">
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="font-bold text-sm text-[#0B1F3A] truncate">{grp.groupName}</span>
                          {grp.collectionDay && (
                            <span className="px-2 py-0.5 rounded-full bg-slate-100 text-slate-700 border border-slate-200 text-[10px] font-bold uppercase">
                              {grp.collectionDay}
                            </span>
                          )}
                          <span className="px-2 py-0.5 rounded-full bg-[#FAF8F3] text-[#0B1F3A] border border-[#E6D5A7] text-[10px] font-bold">
                            {grp.members.length} {grp.members.length === 1 ? 'Member' : 'Members'}
                          </span>
                        </div>
                        <div className="text-[11px] text-[#64748B] flex items-center gap-1.5 mt-0.5">
                          <Building2 size={11} className="text-[#94A3B8] shrink-0" />
                          <span className="truncate">{grp.centerName}</span>
                        </div>
                      </div>
                    </div>

                    <div className="flex items-center justify-between sm:justify-end gap-3 sm:gap-5 shrink-0 flex-wrap">
                      {canUseTodayCollections && (
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            switchViewMode('today', targetTodayKey);
                          }}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#FAF8F3] hover:bg-amber-50 text-[#0B1F3A] border border-[#E6D5A7] text-[11px] font-bold shadow-2xs cursor-pointer transition-colors"
                          title="Open Today's Collections for this group to view or place entries"
                        >
                          <Wallet size={12} className="text-[#9A7209]" />
                          <span>
                            {todayGrp && todayGrp.totalRecordedToday > 0
                              ? `Today: ₹${todayGrp.totalRecordedToday.toLocaleString('en-IN')} (${todayGrp.recordedCount})`
                              : "Today's Collections"}
                          </span>
                          <ArrowRight size={11} className="text-[#9A7209]" />
                        </button>
                      )}
                      <div className="text-left sm:text-right">
                        <div className="text-[10px] uppercase font-bold text-[#64748B]">Group Due</div>
                        <div className="text-xs font-extrabold text-[#0B1F3A] tabular-nums">
                          ₹{grp.totalDue.toLocaleString('en-IN')}
                        </div>
                      </div>
                      <div className="text-left sm:text-right">
                        <div className="text-[10px] uppercase font-bold text-[#64748B]">Collected</div>
                        <div className="text-xs font-extrabold text-[#16A37A] tabular-nums">
                          ₹{grp.totalCollected.toLocaleString('en-IN')}
                        </div>
                      </div>
                      <div className="text-left sm:text-right">
                        <div className="text-[10px] uppercase font-bold text-[#64748B]">Pending</div>
                        <div className={`text-xs font-extrabold tabular-nums ${hasPending ? 'text-[#DC2626]' : 'text-[#059669]'}`}>
                          {hasPending ? `₹${grp.totalPending.toLocaleString('en-IN')} (${grp.pendingCount})` : 'Settled'}
                        </div>
                      </div>
                      <div className="w-8 h-8 rounded-lg bg-[#F8F9FA] border border-[#E2E8F0] flex items-center justify-center text-[#0B1F3A]">
                        {isExpanded ? <ChevronDown size={16} /> : <ChevronRight size={16} />}
                      </div>
                    </div>
                  </div>

                  {isExpanded && (
                    <div className="border-t border-[#E5E7EB] bg-[#F8FAFC]/60">
                      {/* Desktop table for THIS expanded group's members */}
                      <div className="hidden md:block overflow-x-auto custom-scrollbar">
                        <table className="w-full text-left text-xs font-body border-collapse min-w-[1200px]">
                          <thead className="bg-[#F8F9FA] border-b border-[#E5E7EB]">
                            <tr className="text-[#64748B] font-bold uppercase tracking-wider text-[11px]">
                              <th className="py-3 px-4 text-left whitespace-nowrap">Borrower</th>
                              <th className="py-3 px-4 text-left whitespace-nowrap">Contact</th>
                              <th className="py-3 px-4 text-left whitespace-nowrap">Installment</th>
                              <th className="py-3 px-4 text-right whitespace-nowrap">Due Demand</th>
                              <th className="py-3 px-4 text-right whitespace-nowrap">Collected</th>
                              <th className="py-3 px-4 text-right whitespace-nowrap">Pending</th>
                              <th className="py-3 px-4 text-center whitespace-nowrap">Status</th>
                              <th className="py-3 px-4 text-center whitespace-nowrap">Today&apos;s Collections</th>
                              <th className="py-3 px-4 text-center whitespace-nowrap">Mode</th>
                              <th className="py-3 px-4 text-center whitespace-nowrap">Receipt Bill</th>
                              <th className="py-3 px-4 text-center whitespace-nowrap">Action</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-gray-100 bg-white">
                            {grp.members.map((b) => (
                              <tr key={b.id} className="hover:bg-blue-50/30 transition-colors group">
                                <td className="py-3.5 px-4 whitespace-nowrap">
                                  <div className="flex items-center gap-2.5">
                                    <Avatar name={b.customerName} size="sm" />
                                    <div className="min-w-0">
                                      <div className="font-bold text-[#0B1F3A] text-sm">{b.customerName}</div>
                                      <div className="text-[11px] text-[#64748B] font-mono font-semibold">{b.customerId}</div>
                                    </div>
                                  </div>
                                </td>
                                <td className="py-3.5 px-4 whitespace-nowrap">
                                  <a
                                    href={`tel:${b.customerPhone.replace(/[^0-9+]/g, '')}`}
                                    onClick={(e) => e.stopPropagation()}
                                    className="inline-flex items-center gap-1.5 font-mono text-xs text-[#0B1F3A] hover:text-blue-600 hover:underline"
                                  >
                                    <Phone size={12} className="text-[#94A3B8] shrink-0" />
                                    <span>{b.customerPhone}</span>
                                  </a>
                                </td>
                                <td className="py-3.5 px-4 whitespace-nowrap">
                                  <div className="font-semibold text-[#0B1F3A] flex items-center gap-1.5">
                                    <span>Week {b.installmentNo}</span>
                                    {b.advanceAllocated && (
                                      <span className="px-1.5 py-0.5 rounded bg-blue-50 text-blue-700 border border-blue-200 text-[9px] font-bold uppercase">
                                        Allocated
                                      </span>
                                    )}
                                  </div>
                                  <div className="text-[11px] font-mono text-blue-600 font-semibold">{b.loanId}</div>
                                  <div className="text-[10px] font-semibold text-[#64748B]">
                                    {b.remainingWeeks} Wks Left • Ends {b.expectedEndDate}
                                  </div>
                                </td>
                                <td className="py-3.5 px-4 text-right font-bold text-[#0B1F3A] text-sm whitespace-nowrap tabular-nums">
                                  ₹{b.dueAmount.toLocaleString('en-IN')}
                                </td>
                                <td className="py-3.5 px-4 text-right font-bold text-[#16A37A] text-sm whitespace-nowrap tabular-nums">
                                  ₹{b.collectedAmount.toLocaleString('en-IN')}
                                </td>
                                <td className="py-3.5 px-4 text-right font-bold text-sm whitespace-nowrap tabular-nums">
                                  <span className={b.pendingAmount > 0 ? 'text-[#DC2626]' : 'text-[#64748B]'}>
                                    ₹{b.pendingAmount.toLocaleString('en-IN')}
                                  </span>
                                </td>
                                <td className="py-3.5 px-4 text-center whitespace-nowrap">
                                  <span
                                    className={`inline-flex items-center justify-center px-2.5 py-1 rounded-full text-[11px] font-bold border ${
                                      b.status === 'Collected'
                                        ? 'bg-[#ECFDF5] text-[#059669] border-[#10B981]/30'
                                        : b.status === 'Advance'
                                        ? 'bg-[#EFF6FF] text-[#2563EB] border-[#93C5FD]/40'
                                        : b.status === 'Partial'
                                        ? 'bg-[#FFFBEB] text-[#D97706] border-[#F59E0B]/30'
                                        : 'bg-[#FEF2F2] text-[#DC2626] border-[#EF4444]/30'
                                    }`}
                                  >
                                    {b.status}
                                  </span>
                                </td>
                                <td className="py-3.5 px-4 text-center whitespace-nowrap">
                                  {canUseTodayCollections ? (
                                    <button
                                      type="button"
                                      onClick={() => switchViewMode('today', targetTodayKey)}
                                      className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-bold border cursor-pointer transition-colors ${
                                        b.hasRecordedCollection && normalizeLedgerDateIso(b.collectionDate) === todayIso
                                          ? 'bg-emerald-50 text-emerald-700 border-emerald-200 hover:bg-emerald-100'
                                          : 'bg-[#FAF8F3] text-[#0B1F3A] border-[#E6D5A7] hover:bg-amber-50'
                                      }`}
                                      title="Open in Today's Collections"
                                    >
                                      <span>
                                        {b.hasRecordedCollection && normalizeLedgerDateIso(b.collectionDate) === todayIso
                                          ? `₹${b.collectedAmount.toLocaleString('en-IN')} Today`
                                          : 'Open Today'}
                                      </span>
                                      <ArrowRight size={11} />
                                    </button>
                                  ) : (
                                    <span className="text-gray-400 text-[11px]">—</span>
                                  )}
                                </td>
                                <td className="py-3.5 px-4 text-center whitespace-nowrap">
                                  {b.collectedAmount > 0 && b.paymentMode ? (
                                    <span className="inline-flex items-center justify-center gap-1 text-[11px] font-semibold text-[#0B1F3A] bg-[#F8F9FA] px-2.5 py-0.5 rounded border border-[#E2E8F0]">
                                      {b.paymentMode === 'UPI' ? (
                                        <CreditCard size={11} className="text-blue-600" />
                                      ) : (
                                        <Banknote size={11} className="text-[#16A37A]" />
                                      )}
                                      <span>{b.paymentMode}</span>
                                    </span>
                                  ) : (
                                    <span className="text-gray-400 font-mono text-[11px]">—</span>
                                  )}
                                </td>
                                <td className="py-3.5 px-4 text-center whitespace-nowrap">
                                  {b.collectedAmount > 0 ? (
                                    <div className="inline-flex items-center justify-center gap-1.5">
                                      <button
                                        type="button"
                                        onClick={() => handlePreviewBill(b)}
                                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-blue-50 hover:bg-blue-100 text-blue-700 font-semibold text-[11px] transition-colors cursor-pointer border border-blue-200"
                                      >
                                        <Eye size={12} className="text-blue-700" />
                                        <span>Preview</span>
                                      </button>
                                      <button
                                        type="button"
                                        onClick={() => handleDownloadBill(b)}
                                        className="p-1 rounded-lg bg-blue-50 hover:bg-blue-600 text-blue-600 hover:text-white border border-blue-200 transition-colors cursor-pointer"
                                        title="Download Bill PDF"
                                      >
                                        <Download size={13} />
                                      </button>
                                    </div>
                                  ) : (
                                    <button
                                      type="button"
                                      onClick={() => handlePreviewBill(b)}
                                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-blue-50/70 hover:bg-blue-100 text-blue-700 font-medium text-[11px] transition-colors cursor-pointer border border-blue-200/80"
                                    >
                                      <Eye size={12} className="text-blue-700" />
                                      <span>Demand Slip</span>
                                    </button>
                                  )}
                                </td>
                                <td className="py-3.5 px-4 text-center whitespace-nowrap">
                                  <div className="inline-flex items-center justify-center gap-1.5">
                                    {isAdminRole && b.hasRecordedCollection && b.collectionRecordId ? (
                                      <button
                                        type="button"
                                        onClick={() =>
                                          setAdminEditTarget({
                                            collectionId: b.collectionRecordId!,
                                            customerId: b.customerId,
                                            customerName: b.customerName,
                                            loanId: b.loanId,
                                            dueAmount: b.dueAmount,
                                            collectedAmount: b.collectedAmount,
                                            collectionDate: b.collectionDate || getTodayStr(),
                                            remarks: b.remarks,
                                          })
                                        }
                                        className="inline-flex items-center justify-center gap-1.5 px-3 py-1.5 min-h-[36px] rounded-[8px] bg-[#0B1F3A] hover:bg-[#15345e] text-white font-bold text-xs shadow-xs transition-all cursor-pointer"
                                        title="Edit collection amount/date or reset to ₹0"
                                      >
                                        <Edit3 size={12} className="text-[#D4AF37]" />
                                        <span>Edit / Zero</span>
                                      </button>
                                    ) : b.isEntryLocked ? (
                                      <span
                                        title="Entry locked to prevent duplicate collection."
                                        className="inline-flex items-center justify-center gap-1.5 px-3 py-1.5 min-h-[36px] rounded-[8px] bg-emerald-50 text-emerald-700 border border-emerald-200 font-bold text-xs cursor-not-allowed select-none"
                                      >
                                        <Lock size={12} />
                                        <span>{b.status === 'Advance' ? 'Advance Locked' : 'Entry Locked'}</span>
                                      </span>
                                    ) : b.isScheduledFutureDay ? (
                                      <span
                                        title={`Scheduled for ${b.collectionDay || 'Upcoming Due Date'} (${b.nextDueDate})`}
                                        className="inline-flex items-center justify-center gap-1.5 px-3 py-1.5 min-h-[36px] rounded-[8px] bg-slate-100 text-slate-700 border border-slate-200 font-bold text-xs cursor-not-allowed select-none"
                                      >
                                        <Calendar size={12} className="text-[#9A7209]" />
                                        <span>Due {b.collectionDay || b.nextDueDate}</span>
                                      </span>
                                    ) : (
                                      <button
                                        type="button"
                                        onClick={() => handleOpenCollect(b)}
                                        className="inline-flex items-center justify-center gap-1 px-3.5 py-1.5 min-h-[36px] rounded-[8px] bg-[#D4AF37] hover:bg-[#C9A227] text-white font-bold text-xs shadow-xs hover:shadow-sm transition-all cursor-pointer"
                                      >
                                        <span>{b.advanceAllocated ? 'Collect Allocated' : b.pendingAmount > 0 && b.collectedAmount > 0 ? 'Collect Pending' : 'Collect EMI'}</span>
                                      </button>
                                    )}
                                    <button
                                      type="button"
                                      onClick={() =>
                                        setHistoryTarget({
                                          customerId: b.customerId,
                                          customerName: b.customerName,
                                          loanId: b.loanId,
                                          groupName: b.groupName,
                                          centerName: b.centerName,
                                        })
                                      }
                                      className="p-2 min-h-[36px] rounded-[8px] bg-[#F8F9FA] hover:bg-[#0B1F3A] text-[#0B1F3A] hover:text-white border border-[#E5E7EB] transition-colors cursor-pointer"
                                      title="View Balance History, Remaining Weeks & Dates"
                                    >
                                      <History size={14} />
                                    </button>
                                  </div>
                                </td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>

                      {/* Mobile member cards for THIS expanded group */}
                      <div className="md:hidden divide-y divide-[#E5E7EB] bg-white">
                        {grp.members.map((b) => (
                          <div key={b.id} className="p-4 space-y-3">
                            <div className="flex items-start justify-between gap-2">
                              <div className="flex items-center gap-2.5">
                                <Avatar name={b.customerName} size="sm" />
                                <div>
                                  <h4 className="text-sm font-bold text-[#0B1F3A]">{b.customerName}</h4>
                                  <div className="flex items-center gap-1.5 text-[11px] text-[#64748B] mt-0.5">
                                    <span className="font-mono font-semibold">{b.customerId}</span>
                                    <span>•</span>
                                    <a
                                      href={`tel:${b.customerPhone.replace(/[^0-9+]/g, '')}`}
                                      onClick={(e) => e.stopPropagation()}
                                      className="inline-flex items-center gap-1 font-mono text-[#64748B] hover:text-[#0B1F3A] hover:underline"
                                    >
                                      <Phone size={10} className="text-[#94A3B8]" />
                                      <span>{b.customerPhone}</span>
                                    </a>
                                  </div>
                                </div>
                              </div>
                              <span
                                className={`inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-bold border ${
                                  b.status === 'Collected'
                                    ? 'bg-[#ECFDF5] text-[#059669] border-[#10B981]/30'
                                    : b.status === 'Advance'
                                    ? 'bg-[#EFF6FF] text-[#2563EB] border-[#93C5FD]/40'
                                    : b.status === 'Partial'
                                    ? 'bg-[#FFFBEB] text-[#D97706] border-[#F59E0B]/30'
                                    : 'bg-[#FEF2F2] text-[#DC2626] border-[#EF4444]/30'
                                }`}
                              >
                                {b.status}
                              </span>
                            </div>

                            <div className="grid grid-cols-2 gap-2 text-xs bg-[#F8F9FA] p-2.5 rounded-xl border border-[#E2E8F0]">
                              <div>
                                <span className="text-[#64748B] block text-[10px] uppercase font-semibold">Installment</span>
                                <span className="font-medium text-[#0B1F3A] block">Week {b.installmentNo}</span>
                                <span className="text-[10px] text-[#64748B] block">{b.remainingWeeks} Wks Left</span>
                              </div>
                              <div>
                                <span className="text-[#64748B] block text-[10px] uppercase font-semibold">Due / Collected</span>
                                <span className="font-bold text-[#0B1F3A]">₹{b.dueAmount.toLocaleString('en-IN')}</span>
                                <span className="text-[#16A37A] font-bold ml-1.5">/ ₹{b.collectedAmount.toLocaleString('en-IN')}</span>
                              </div>
                            </div>

                            <div className="flex items-center gap-2 pt-1">
                              {b.collectedAmount > 0 && (
                                <button
                                  type="button"
                                  onClick={() => handlePreviewBill(b)}
                                  className="inline-flex items-center justify-center gap-1 px-3 py-2 rounded-lg bg-blue-50 border border-blue-200 text-blue-700 font-semibold text-xs"
                                >
                                  <Eye size={13} />
                                  <span>Bill</span>
                                </button>
                              )}
                              <button
                                type="button"
                                onClick={() =>
                                  setHistoryTarget({
                                    customerId: b.customerId,
                                    customerName: b.customerName,
                                    loanId: b.loanId,
                                    groupName: b.groupName,
                                    centerName: b.centerName,
                                  })
                                }
                                className="inline-flex items-center justify-center gap-1 px-3 py-2 rounded-lg bg-[#F8F9FA] border border-[#E5E7EB] text-[#0B1F3A] font-semibold text-xs"
                              >
                                <History size={13} />
                                <span>History</span>
                              </button>
                              {isAdminRole && b.hasRecordedCollection && b.collectionRecordId ? (
                                <button
                                  type="button"
                                  onClick={() =>
                                    setAdminEditTarget({
                                      collectionId: b.collectionRecordId!,
                                      customerId: b.customerId,
                                      customerName: b.customerName,
                                      loanId: b.loanId,
                                      dueAmount: b.dueAmount,
                                      collectedAmount: b.collectedAmount,
                                      collectionDate: b.collectionDate || getTodayStr(),
                                      remarks: b.remarks,
                                    })
                                  }
                                  className="flex-1 inline-flex items-center justify-center gap-1 py-2 rounded-lg bg-[#0B1F3A] text-white font-bold text-xs"
                                >
                                  <Edit3 size={12} className="text-[#D4AF37]" />
                                  <span>Edit / Zero</span>
                                </button>
                              ) : b.isEntryLocked ? (
                                <span className="flex-1 inline-flex items-center justify-center gap-1 py-2 rounded-lg bg-emerald-50 border border-emerald-200 text-emerald-700 font-bold text-xs cursor-not-allowed">
                                  <Lock size={12} />
                                  <span>Entry Locked</span>
                                </span>
                              ) : b.isScheduledFutureDay ? (
                                <span className="flex-1 inline-flex items-center justify-center gap-1 py-2 rounded-lg bg-slate-100 border border-slate-200 text-slate-700 font-bold text-xs cursor-not-allowed">
                                  <Calendar size={12} className="text-[#9A7209]" />
                                  <span>Due {b.collectionDay || b.nextDueDate}</span>
                                </span>
                              ) : (
                                <button
                                  type="button"
                                  onClick={() => handleOpenCollect(b)}
                                  className="flex-1 inline-flex items-center justify-center gap-1 py-2 rounded-lg bg-[#D4AF37] hover:bg-[#C9A227] text-white font-bold text-xs shadow-xs"
                                >
                                  <span>{b.advanceAllocated ? 'Collect Allocated' : 'Collect EMI'}</span>
                                </button>
                              )}
                            </div>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>
        </>
      )}

      {/* ── COLLECT EMI MODAL (Section 16, 17, 18: Real Validation & Flow) ── */}
      <AnimatePresence>
        {selectedBorrower && (
          <div
            className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 select-none"
            role="dialog"
            aria-modal="true"
          >
            {/* Clickable Backdrop Overlay — Clicking anywhere outside closes the popup */}
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.15 }}
              onClick={() => setSelectedBorrower(null)}
              className="fixed inset-0 bg-black/60 backdrop-blur-xs cursor-pointer"
              aria-label="Close popup backdrop"
            />

            <motion.div
              initial={{ scale: 0.95, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              exit={{ scale: 0.95, opacity: 0 }}
              transition={{ duration: 0.15 }}
              onClick={(e) => e.stopPropagation()}
              className="bg-white rounded-2xl border border-[#E5E7EB] w-[min(94vw,480px)] max-h-[92dvh] overflow-hidden shadow-2xl relative z-10 font-body flex flex-col select-text"
            >
              {/* Modal Header */}
              <div className="bg-[#0B1F3A] px-5 py-4 flex items-center justify-between text-white border-b border-[#D4AF37]/30 rounded-t-2xl">
                <div className="flex items-center gap-2.5">
                  <div>
                    <h3 className="text-sm font-semibold uppercase tracking-wide">
                      Collect EMI — {selectedBorrower.customerName}
                    </h3>
                    <p className="text-[11px] text-gray-300">
                      ID: {selectedBorrower.customerId} • Loan: {selectedBorrower.loanId}
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setSelectedBorrower(null)}
                  className="w-8 h-8 flex items-center justify-center rounded-lg text-gray-300 hover:text-white hover:bg-white/10 transition-colors"
                >
                  <X size={18} />
                </button>
              </div>

              {/* Modal Body */}
              <div className="p-4 sm:p-6 space-y-4 text-xs font-body overflow-y-auto flex-1 custom-scrollbar">
                {/* Ledger Snapshot Card */}
                <div className="p-3.5 bg-[#F8F9FA] rounded-[12px] space-y-2 border border-[#E5E7EB]">
                  <div className="flex justify-between items-center text-xs gap-2">
                    <span className="text-gray-500 font-medium">Weekly Scheduled Demand:</span>
                    {(isAdminRole || isBranchManagerRole) && isEditingDue ? (
                      <div className="flex items-center gap-1.5">
                        <input
                          type="number"
                          min={1}
                          value={editingDueInput}
                          onChange={(e) => setEditingDueInput(e.target.value)}
                          aria-label="Edit Weekly Scheduled Demand"
                          className="w-24 h-7 px-2 rounded-lg border border-emerald-300 bg-white text-right font-bold text-[#0B1F3A] text-xs focus:outline-none focus:border-[#D4AF37]"
                        />
                        <button
                          type="button"
                          onClick={() => {
                            const nextDue = Math.round(Number(editingDueInput) || 0);
                            if (nextDue <= 0) return;
                            const updated = updateMonitoredLoanInstallment(selectedBorrower.loanId, nextDue, {
                              manualOverride: true,
                            });
                            if (updated) {
                              const nextPending = Math.max(0, nextDue - (selectedBorrower.collectedAmount || 0));
                              setSelectedBorrower({
                                ...selectedBorrower,
                                dueAmount: nextDue,
                                pendingAmount: nextPending,
                              });
                              setCollectAmount(String(nextPending > 0 ? nextPending : nextDue));
                              setDataRev((r) => r + 1);
                              addToast({
                                type: 'success',
                                title: 'Scheduled Demand Updated',
                                message: `${selectedBorrower.customerName} scheduled installment updated to ₹${nextDue.toLocaleString('en-IN')}.`,
                              });
                            }
                            setIsEditingDue(false);
                          }}
                          className="px-2 py-1 rounded-md bg-emerald-600 hover:bg-emerald-700 text-white text-[10px] font-bold cursor-pointer"
                        >
                          Save
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setIsEditingDue(false);
                            setEditingDueInput(String(selectedBorrower.dueAmount || ''));
                          }}
                          className="px-1.5 py-1 rounded-md bg-slate-200 text-slate-700 text-[10px] font-bold cursor-pointer"
                        >
                          Cancel
                        </button>
                      </div>
                    ) : (
                      <div className="flex items-center gap-1.5">
                        <strong className="text-[#0B1F3A] font-bold text-sm">
                          ₹{selectedBorrower.dueAmount.toLocaleString('en-IN')}
                        </strong>
                        {(isAdminRole || isBranchManagerRole) && (
                          <button
                            type="button"
                            onClick={() => {
                              setEditingDueInput(String(selectedBorrower.dueAmount || ''));
                              setIsEditingDue(true);
                            }}
                            className="p-1 rounded hover:bg-slate-200 text-slate-500 hover:text-[#0B1F3A] cursor-pointer"
                            title="Edit scheduled installment amount manually"
                          >
                            <Edit3 size={12} />
                          </button>
                        )}
                      </div>
                    )}
                  </div>
                  <div className="flex justify-between items-center text-xs">
                    <span className="text-gray-500 font-medium">Already Collected This Week:</span>
                    <span className="font-bold text-[#16A37A]">
                      ₹{selectedBorrower.collectedAmount.toLocaleString('en-IN')}
                    </span>
                  </div>
                  <div className="flex justify-between items-center text-xs pt-1 border-t border-gray-200">
                    <span className="text-gray-600 font-bold">Remaining Pending:</span>
                    <strong className="font-bold text-sm text-[#DC2626]">
                      ₹{selectedBorrower.pendingAmount.toLocaleString('en-IN')}
                    </strong>
                  </div>
                  <div className="flex justify-between items-center text-[11px] pt-1 border-t border-gray-200 text-[#64748B]">
                    <span>Installment {selectedBorrower.installmentNo} ({selectedBorrower.remainingWeeks} Wks Left)</span>
                    <span className="font-semibold text-[#0B1F3A]">Ends: {selectedBorrower.expectedEndDate}</span>
                  </div>
                </div>

                {/* Collection Amount Input */}
                <div className="flex flex-col gap-1.5">
                  <div className="flex items-center justify-between">
                    <label className="text-xs font-bold text-[#0B1F3A] tracking-wide uppercase">
                      Collection Amount (₹) *
                    </label>
                    {/* Quick fill buttons */}
                    <div className="flex items-center gap-1.5">
                      {selectedBorrower.pendingAmount > 0 && (
                        <button
                          type="button"
                          onClick={() => setCollectAmount(String(selectedBorrower.pendingAmount))}
                          className="px-2 py-0.5 text-[10px] font-bold rounded bg-[#0B1F3A]/5 text-[#0B1F3A] hover:bg-[#0B1F3A]/10 border border-[#0B1F3A]/10 cursor-pointer"
                        >
                          Due ₹{selectedBorrower.pendingAmount}
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => setCollectAmount(String(selectedBorrower.dueAmount))}
                        className="px-2 py-0.5 text-[10px] font-bold rounded bg-[#0B1F3A]/5 text-[#0B1F3A] hover:bg-[#0B1F3A]/10 border border-[#0B1F3A]/10 cursor-pointer"
                      >
                        Weekly ₹{selectedBorrower.dueAmount}
                      </button>
                    </div>
                  </div>

                  <input
                    type="number"
                    min="1"
                    step="1"
                    value={collectAmount}
                    onChange={(e) => {
                      setCollectAmount(e.target.value);
                      if (collectError) setCollectError('');
                    }}
                    placeholder="Enter collected amount in ₹..."
                    className={`w-full px-4 py-3 rounded-[10px] bg-[#FFFFFF] border text-[#0B1F3A] font-body text-base font-bold transition-all duration-200 focus:outline-none shadow-sm ${
                      collectError
                        ? 'border-[#DC2626] ring-1 ring-[#DC2626]'
                        : 'border-[#E5E7EB] focus:border-[#D4AF37] focus:ring-1 focus:ring-[#D4AF37]'
                    }`}
                  />

                  {/* Validation Error message */}
                  {collectError && (
                    <p className="text-xs text-[#DC2626] font-medium flex items-center gap-1 mt-1">
                      <AlertCircle size={13} />
                      <span>{collectError}</span>
                    </p>
                  )}

                  {/* Real-time feedback calculation */}
                  {parseFloat(collectAmount) > 0 && (
                    <div className="text-[11px] text-[#64748B] bg-slate-50 p-2 rounded-lg border border-slate-100 mt-1">
                      {parseFloat(collectAmount) < selectedBorrower.pendingAmount ? (
                        <span className="text-[#D97706] font-medium">
                          • Partial payment: ₹{(selectedBorrower.pendingAmount - parseFloat(collectAmount)).toLocaleString('en-IN')} will remain pending.
                        </span>
                      ) : parseFloat(collectAmount) === selectedBorrower.pendingAmount ? (
                        <span className="text-[#16A37A] font-medium">
                          • Full pending installment covered (₹0 pending).
                        </span>
                      ) : (
                        <span className="text-[#2563EB] font-medium">
                          • Full installment covered + ₹{(parseFloat(collectAmount) - selectedBorrower.pendingAmount).toLocaleString('en-IN')} allocated as future advance.
                        </span>
                      )}
                    </div>
                  )}
                </div>

                {/* Payment Mode Selection */}
                <div className="flex flex-col gap-1.5">
                  <label className="text-xs font-bold text-[#0B1F3A] tracking-wide uppercase">
                    Payment Mode *
                  </label>
                  <div className="grid grid-cols-3 gap-2">
                    {(['Cash', 'UPI', 'Bank Transfer'] as const).map((mode) => (
                      <button
                        key={mode}
                        type="button"
                        onClick={() => setPaymentMode(mode)}
                        className={`py-2.5 px-2 min-h-[44px] rounded-[10px] font-semibold text-xs border transition-all duration-200 cursor-pointer flex items-center justify-center gap-1.5 ${
                          paymentMode === mode
                            ? 'bg-[#0B1F3A] text-white border-[#0B1F3A] shadow-xs'
                            : 'bg-[#F8F9FA] text-[#64748B] border-[#E5E7EB] hover:bg-gray-100'
                        }`}
                      >
                        {mode === 'Cash' ? (
                          <Banknote size={14} />
                        ) : mode === 'UPI' ? (
                          <CreditCard size={14} />
                        ) : (
                          <Landmark size={14} />
                        )}
                        <span>{mode}</span>
                      </button>
                    ))}
                  </div>
                </div>

                {/* Remarks / Reference Input */}
                <div className="flex flex-col gap-1.5">
                  <label className="text-xs font-bold text-[#0B1F3A] tracking-wide uppercase">
                    Transaction Remarks / Ref No. (Optional)
                  </label>
                  <input
                    type="text"
                    value={remarks}
                    onChange={(e) => setRemarks(e.target.value)}
                    placeholder="e.g. UPI Ref #123456 or center receipt notes..."
                    className="w-full px-3.5 py-2.5 rounded-[10px] bg-[#FFFFFF] border border-[#E5E7EB] text-[#0B1F3A] placeholder:text-[#94A3B8] font-body text-xs transition-all duration-200 focus:outline-none focus:border-[#D4AF37] focus:ring-1 focus:ring-[#D4AF37] shadow-sm"
                  />
                </div>

                {/* Modal Action Buttons */}
                <div className="flex gap-3 pt-3">
                  <button
                    type="button"
                    disabled={isSaving}
                    onClick={() => setSelectedBorrower(null)}
                    className="flex-1 py-3 min-h-[44px] rounded-[10px] bg-[#F8F9FA] hover:bg-[#E5E7EB] text-gray-700 font-semibold text-xs border border-[#E5E7EB] transition-colors cursor-pointer disabled:opacity-50"
                  >
                    Cancel
                  </button>
                  <button
                    type="button"
                    disabled={isSaving}
                    onClick={handleSaveCollection}
                    className="flex-1 py-3 min-h-[44px] rounded-[10px] bg-[#D4AF37] hover:bg-[#C9A227] text-white font-bold text-xs shadow-md transition-all cursor-pointer inline-flex items-center justify-center gap-2 disabled:opacity-50"
                  >
                    {isSaving ? <Loader2 size={16} className="animate-spin" /> : <FileCheck2 size={16} />}
                    <span>{isSaving ? 'Recording...' : 'Confirm & Print Bill'}</span>
                  </button>
                </div>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* ── OFFICIAL A4 BILL PREVIEW MODAL ── */}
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
              className="bg-white rounded-2xl shadow-2xl w-full max-w-4xl h-[88dvh] max-h-[92dvh] flex flex-col overflow-hidden border border-slate-200 relative z-10 select-text"
            >
              {/* Modal Header */}
              <div className="bg-[#0B1F3A] px-3.5 sm:px-5 py-3 sm:py-4 flex flex-wrap items-center justify-between gap-2 border-b border-[#D4AF37]/30 rounded-t-2xl shrink-0">
                <div className="flex items-center gap-3 min-w-0">
                  <div className="w-10 h-10 rounded-xl bg-white p-1 border border-[#D4AF37] flex items-center justify-center overflow-hidden">
                    <img
                      src="/pwa-512x512.png"
                      alt="Golden Leaf Logo"
                      className="w-full h-full object-contain"
                      onError={(e) => {
                        (e.target as any).src = '/logo.png';
                      }}
                    />
                  </div>
                  <div>
                    <h3 className="text-sm font-bold text-white uppercase tracking-wider">
                      {previewTitle}
                    </h3>
                    <p className="text-[11px] text-slate-300">
                      Golden Leaf Finance Official Payment Receipt (A4 Standard)
                    </p>
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  <a
                    href={previewBlobUrl}
                    download={previewFileName || 'Golden_Leaf_Document.pdf'}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-[#D4AF37] hover:bg-[#C9A227] text-[#0B1F3A] font-bold text-xs transition-colors cursor-pointer"
                    title="Download this PDF"
                  >
                    <Download size={14} />
                    <span>Download PDF</span>
                  </a>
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
      </AnimatePresence>
      <BalanceHistoryModal
        target={historyTarget}
        onClose={() => setHistoryTarget(null)}
      />
      <AdminCollectionEditModal
        target={adminEditTarget}
        actorName={currentUser?.displayName || 'Admin'}
        onClose={() => setAdminEditTarget(null)}
        onSaved={(summary) => {
          loadWeeklyCollections(true);
          addToast({
            type: 'success',
            title: summary.deleted
              ? 'Collection Entry Removed'
              : summary.zeroed
              ? 'Collection Reset to ₹0'
              : 'Collection Updated',
            message: summary.deleted
              ? 'Collection entry deleted and loan/EOD balances recalculated.'
              : summary.zeroed
              ? 'Collection entry zeroed and loan/EOD totals recalculated.'
              : `Updated collection to ₹${summary.amount.toLocaleString('en-IN')} (${summary.date}).`,
          });
        }}
      />
    </motion.div>
  );
};

export default WeeklyCollectionPage;
