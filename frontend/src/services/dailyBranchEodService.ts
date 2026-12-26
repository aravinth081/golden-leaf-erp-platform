// ──────────────────────────────────────────────────
// GOLDEN LEAF FINANCE — DAILY BRANCH EOD REPORT & CALENDAR ENGINE
// Strictly read-only calculations + single-row EOD snapshot persistence
// Covers Collections, Pending Collections, New Group Loans, Gold Loans & Business Loans
// ──────────────────────────────────────────────────

import { supabase, isSupabaseConfigured } from '../lib/supabase';
import { getStoredBranches, type DetailedBranch } from './branchService';
import { businessLoanService } from './businessLoanService';
import { goldLoanService } from './goldLoanService';
import { getTodayStr } from './gpsAttendanceService';
import { getStoredStaffProfiles } from './staffService';
import {
  getMonitoredLoans,
  getMonitoredCollections,
} from './monitoringDataService';
import { getStoredEODSettlements, type EODSettlementRecord } from './eodService';
import { getAuthenticatedSessionRole } from '../utils/adminVisibility';
import { isDailyClosingEnabledForRole } from '../utils/featureFlags';
import {
  mergeEmployeeDirectory,
  doesEmployeeMatchBranch,
} from '../utils/employeeDirectoryMerge';
import {
  formatAttendanceDateDisplay,
  getDailyCollectionReport,
  getMonthBounds,
  normalizeCollectionDateToYmd,
  isDigitalPaymentMode,
  type UnifiedCollectionReportRow,
} from './reportsDataService';

export const DAILY_BRANCH_EOD_STORAGE_KEY = 'glf_daily_branch_eod_reports_v1';
const DAILY_CLOSING_STORAGE_KEY = 'glf_daily_closings';

export type BranchEODStatus = 'EOD Confirmed' | 'EOD Generated' | 'Active Day' | 'No Activity';

export interface BranchEODLoanEntry {
  id: string;
  vertical: 'Group Loan' | 'Gold Loan' | 'Business Loan';
  customerName: string;
  subtitle: string;
  amount: number;
  branchId: string;
  branchName: string;
  date: string;
  status: string;
}

export interface BranchEODBranchRow {
  branchId: string;
  branchCode: string;
  branchName: string;
  city: string;
  manager: string;
  collectionsAmount: number;
  collectionsCount: number;
  cashCollections: number;
  digitalCollections: number;
  pendingAmount: number;
  pendingCount: number;
  newGroupLoansCount: number;
  newGroupLoansAmount: number;
  goldLoansCount: number;
  goldLoansAmount: number;
  businessLoansCount: number;
  businessLoansAmount: number;
  totalNewLoansCount: number;
  totalNewLoansAmount: number;
  eodStatus: BranchEODStatus;
  eodConfirmedBy?: string;
  eodUpdatedAt?: string;
}

export interface DailyBranchEODReport {
  rawDate: string;
  dateDisplay: string;
  dayOfWeek: string;
  branchRows: BranchEODBranchRow[];
  collections: UnifiedCollectionReportRow[];
  pendingEntries: UnifiedCollectionReportRow[];
  newLoans: BranchEODLoanEntry[];
  totals: {
    collectionsAmount: number;
    collectionsCount: number;
    cashCollections: number;
    digitalCollections: number;
    pendingAmount: number;
    pendingCount: number;
    newGroupLoansCount: number;
    newGroupLoansAmount: number;
    goldLoansCount: number;
    goldLoansAmount: number;
    businessLoansCount: number;
    businessLoansAmount: number;
    totalNewLoansCount: number;
    totalNewLoansAmount: number;
  };
  hasActivity: boolean;
  eodGeneratedAt?: string;
}

export interface DailyBranchEODSnapshot {
  id: string;
  rawDate: string;
  generatedAt: string;
  branchRows: BranchEODBranchRow[];
  totals: DailyBranchEODReport['totals'];
}

export interface CalendarDayCellSummary {
  dayNumber: number;
  rawDate: string;
  dateDisplay: string;
  dayOfWeek: string;
  isToday: boolean;
  collectionsAmount: number;
  collectionsCount: number;
  pendingAmount: number;
  pendingCount: number;
  newGroupLoansCount: number;
  newGroupLoansAmount: number;
  goldLoansCount: number;
  goldLoansAmount: number;
  businessLoansCount: number;
  businessLoansAmount: number;
  totalNewLoansCount: number;
  totalNewLoansAmount: number;
  eodConfirmed: boolean;
  hasSavedSnapshot: boolean;
  eodStatus: BranchEODStatus;
  hasActivity: boolean;
}

export interface MonthlyBranchEODCalendar {
  monthStr: string;
  monthLabel: string;
  startDateLabel: string;
  endDateLabel: string;
  firstWeekday: number;
  daysInMonth: number;
  days: CalendarDayCellSummary[];
  activeDays: number;
  totals: {
    collectionsAmount: number;
    collectionsCount: number;
    pendingAmount: number;
    pendingCount: number;
    newGroupLoansCount: number;
    newGroupLoansAmount: number;
    goldLoansCount: number;
    goldLoansAmount: number;
    businessLoansCount: number;
    businessLoansAmount: number;
    totalNewLoansCount: number;
    totalNewLoansAmount: number;
  };
}

interface StoredDailyClosingLike {
  closingId?: string;
  branchId?: string;
  branchName?: string;
  closingDate?: string;
  status?: string;
  totalCollections?: number;
  totalPending?: number;
  collectionCount?: number;
  pendingCount?: number;
  confirmedBy?: { userName?: string };
  confirmedAt?: string;
}

function getStorageObj(): Storage | null {
  try {
    if (typeof window !== 'undefined' && window.localStorage) return window.localStorage;
    if (typeof localStorage !== 'undefined') return localStorage;
  } catch {}
  return null;
}

function readStoredList<T>(key: string): T[] {
  const storage = getStorageObj();
  if (!storage) return [];
  try {
    const raw = storage.getItem(key);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.filter(Boolean) : [];
  } catch {
    return [];
  }
}

export function getStoredDailyBranchEODSnapshots(): DailyBranchEODSnapshot[] {
  return readStoredList<DailyBranchEODSnapshot>(DAILY_BRANCH_EOD_STORAGE_KEY);
}

function writeStoredSnapshotsIfChanged(list: DailyBranchEODSnapshot[]): boolean {
  const storage = getStorageObj();
  if (!storage) return false;
  try {
    const next = JSON.stringify(list);
    const prev = storage.getItem(DAILY_BRANCH_EOD_STORAGE_KEY);
    if (prev !== next) {
      storage.setItem(DAILY_BRANCH_EOD_STORAGE_KEY, next);
      return true;
    }
  } catch (e) {
    console.warn('[BranchEOD] Failed writing snapshots:', e);
  }
  return false;
}

function doesRecordMatchBranch(
  branch: DetailedBranch,
  itemBranchId?: string,
  itemBranchName?: string,
  totalBranchesCount: number = 1
): boolean {
  const bId = (branch.id || '').trim().toLowerCase();
  const bCode = (branch.code || '').trim().toLowerCase();
  const bName = (branch.name || '').trim().toLowerCase();

  const tId = (itemBranchId || '').trim().toLowerCase();
  const tName = (itemBranchName || '').trim().toLowerCase();

  if (tId && (tId === bId || tId === bCode || tId === bName)) return true;
  if (tName && (tName === bName || tName === bId || tName === bCode)) return true;
  if (
    bId === 'br-01' &&
    (tId === 'b1' || tName.includes('anna nagar'))
  ) {
    return true;
  }
  if (totalBranchesCount === 1 && !tId && !tName) return true;
  return false;
}

function doesFilterMatchBranch(
  branchIdFilter: string | null | undefined,
  itemBranchId?: string,
  itemBranchName?: string,
  branches: DetailedBranch[] = []
): boolean {
  if (!branchIdFilter || branchIdFilter === 'all') return true;
  const f = branchIdFilter.trim().toLowerCase();
  const matchedTarget = branches.find(
    (b) => b.id.toLowerCase() === f || b.code.toLowerCase() === f || b.name.toLowerCase() === f
  );
  if (matchedTarget) {
    return doesRecordMatchBranch(matchedTarget, itemBranchId, itemBranchName, branches.length);
  }
  const tId = (itemBranchId || '').trim().toLowerCase();
  const tName = (itemBranchName || '').trim().toLowerCase();
  return tId === f || tName === f;
}

function resolveBranchListForScope(
  branches: DetailedBranch[],
  branchId?: string | null
): DetailedBranch[] {
  if (!branchId || branchId === 'all') return branches;
  const f = branchId.trim().toLowerCase();
  return branches.filter(
    (b) =>
      b.id.toLowerCase() === f ||
      b.code.toLowerCase() === f ||
      b.name.toLowerCase() === f
  );
}

function resolveBranchManagersMap(branches: DetailedBranch[]): Map<string, string> {
  const empDocs = readStoredList<any>('glf_pdf_strict_employees_master');
  const empFallback = empDocs.length > 0 ? empDocs : readStoredList<any>('glf_employees_cache');
  const unifiedRoster = mergeEmployeeDirectory(
    getStoredStaffProfiles(),
    empFallback,
    branches
  ).filter((e) => e.status !== 'RELIEVED (INACTIVE)' && e.role !== 'admin');

  const managers = new Map<string, string>();
  for (const b of branches) {
    const bm = unifiedRoster.find(
      (e) => e.role === 'branch_manager' && doesEmployeeMatchBranch(e, b)
    );
    managers.set(
      b.id,
      bm?.name || (b.manager && b.manager !== 'Unassigned' ? b.manager : 'Unassigned')
    );
  }
  return managers;
}

function getPendingValueForRow(r: UnifiedCollectionReportRow): number {
  if (r.pendingAmount > 0) return r.pendingAmount;
  const st = (r.status || '').toLowerCase();
  if (st === 'nc' || st === 'pending' || st === 'partial' || st === 'delayed') {
    const gap = Math.max(0, (Number(r.expectedAmount) || 0) - (Number(r.amount) || 0));
    return gap > 0 ? gap : Number(r.expectedAmount) || 0;
  }
  return 0;
}

function isRowPending(r: UnifiedCollectionReportRow): boolean {
  const st = (r.status || '').toLowerCase();
  if (st === 'collected' || st === 'advance' || st === 'settled') return false;
  return (
    r.pendingAmount > 0 ||
    st === 'nc' ||
    st === 'pending' ||
    st === 'partial' ||
    st === 'delayed'
  );
}

function collectLoansForBranchScope(
  branches: DetailedBranch[],
  branchId?: string | null
): BranchEODLoanEntry[] {
  const entries: BranchEODLoanEntry[] = [];

  // 1. Group Loans
  for (const l of getMonitoredLoans(null)) {
    if (!l || !doesFilterMatchBranch(branchId, l.branchId, l.branchName, branches)) continue;
    const rawStart = (l.startDate || '').trim();
    if (!rawStart) continue;
    const rawDate = normalizeCollectionDateToYmd(rawStart);
    const matchedBranch = branches.find((b) =>
      doesRecordMatchBranch(b, l.branchId, l.branchName, branches.length)
    );
    entries.push({
      id: l.id,
      vertical: 'Group Loan',
      customerName: l.customerName || 'Group Borrower',
      subtitle: l.planName || 'Group Loan',
      amount: Number(l.principalAmount) || 0,
      branchId: matchedBranch?.id || l.branchId || 'BR-01',
      branchName: matchedBranch?.name || l.branchName || l.branchId || 'Main Branch',
      date: rawDate,
      status: l.status || 'Active',
    });
  }

  // 2. Gold Loans
  try {
    for (const g of goldLoanService.getLoans()) {
      if (!g || !doesFilterMatchBranch(branchId, g.branchId, g.branchName, branches)) continue;
      const rawLoanDate = (g.disbursedAt || g.createdAt || '').trim();
      if (!rawLoanDate) continue;
      const rawDate = normalizeCollectionDateToYmd(rawLoanDate);
      const matchedBranch = branches.find((b) =>
        doesRecordMatchBranch(b, g.branchId, g.branchName, branches.length)
      );
      entries.push({
        id: g.id,
        vertical: 'Gold Loan',
        customerName: g.customerName || 'Gold Borrower',
        subtitle: `${g.totalNetWeightGrams.toFixed(1)}g • ${g.tamperProofPacketSerialNo}`,
        amount: Number(g.sanctionedLoanAmount || g.netDisbursedAmount) || 0,
        branchId: matchedBranch?.id || g.branchId || 'BR-01',
        branchName: matchedBranch?.name || g.branchName || g.branchId || 'Main Branch',
        date: rawDate,
        status: (g.status || 'ACTIVE_IN_VAULT').replace(/_/g, ' '),
      });
    }
  } catch {}

  // 3. Business Loans
  try {
    for (const b of businessLoanService.getLoans()) {
      if (!b || !doesFilterMatchBranch(branchId, b.branchId, b.branchName, branches)) continue;
      const rawLoanDate = (b.disbursedAt || b.createdAt || '').trim();
      if (!rawLoanDate) continue;
      const rawDate = normalizeCollectionDateToYmd(rawLoanDate);
      const matchedBranch = branches.find((br) =>
        doesRecordMatchBranch(br, b.branchId, b.branchName, branches.length)
      );
      entries.push({
        id: b.id,
        vertical: 'Business Loan',
        customerName: b.customerName || 'Business Borrower',
        subtitle: `${b.businessName || 'Enterprise'} (${b.collectionFrequency})`,
        amount: Number(b.sanctionedAmount || b.requestedAmount) || 0,
        branchId: matchedBranch?.id || b.branchId || 'BR-01',
        branchName: matchedBranch?.name || b.branchName || b.branchId || 'Main Branch',
        date: rawDate,
        status: (b.status || 'SUBMITTED_BY_CRO').replace(/_/g, ' '),
      });
    }
  } catch {}

  return entries;
}

function buildBranchRowsForDate(params: {
  rawDate: string;
  todayStr: string;
  scopedBranches: DetailedBranch[];
  allBranchesCount: number;
  managerMap: Map<string, string>;
  dayCollections: UnifiedCollectionReportRow[];
  dayPending: UnifiedCollectionReportRow[];
  dayLoans: BranchEODLoanEntry[];
  closingsOnDate: StoredDailyClosingLike[];
  settlementsOnDate: EODSettlementRecord[];
  snapshotOnDate?: DailyBranchEODSnapshot;
}): BranchEODBranchRow[] {
  const {
    rawDate,
    todayStr,
    scopedBranches,
    allBranchesCount,
    managerMap,
    dayCollections,
    dayPending,
    dayLoans,
    closingsOnDate,
    settlementsOnDate,
    snapshotOnDate,
  } = params;

  return scopedBranches.map((b) => {
    const branchCols = dayCollections.filter((c) =>
      doesRecordMatchBranch(b, c.branchId, c.branchName, allBranchesCount)
    );
    const branchPendingRows = dayPending.filter((p) =>
      doesRecordMatchBranch(b, p.branchId, p.branchName, allBranchesCount)
    );
    const branchLoans = dayLoans.filter((l) =>
      doesRecordMatchBranch(b, l.branchId, l.branchName, allBranchesCount)
    );

    const closing = closingsOnDate.find((dc) =>
      doesRecordMatchBranch(b, dc.branchId, dc.branchName, allBranchesCount)
    );
    const verifiedSettlement = settlementsOnDate.find(
      (es) =>
        es.status === 'VERIFIED' &&
        doesRecordMatchBranch(b, es.branchId, es.branchName, allBranchesCount)
    );
    const snapBranch = snapshotOnDate?.branchRows.find((sb) =>
      doesRecordMatchBranch(b, sb.branchId, sb.branchName, allBranchesCount)
    );

    let cashCollections = 0;
    let digitalCollections = 0;
    for (const c of branchCols) {
      if (isDigitalPaymentMode(c.paymentMode)) digitalCollections += c.amount;
      else cashCollections += c.amount;
    }

    let collectionsAmount = cashCollections + digitalCollections;
    let collectionsCount = branchCols.length;
    if (collectionsCount === 0 && closing && (closing.totalCollections || 0) > 0) {
      collectionsAmount = Number(closing.totalCollections) || 0;
      collectionsCount = Number(closing.collectionCount) || 1;
      cashCollections = collectionsAmount;
    }

    let pendingAmount = branchPendingRows.reduce(
      (sum, r) => sum + getPendingValueForRow(r),
      0
    );
    let pendingCount = branchPendingRows.length;
    if (pendingCount === 0 && closing && (closing.totalPending || 0) > 0) {
      pendingAmount = Number(closing.totalPending) || 0;
      pendingCount = Number(closing.pendingCount) || 1;
    }

    const groupLoans = branchLoans.filter((l) => l.vertical === 'Group Loan');
    const goldLoans = branchLoans.filter((l) => l.vertical === 'Gold Loan');
    const businessLoans = branchLoans.filter((l) => l.vertical === 'Business Loan');

    const newGroupLoansAmount = groupLoans.reduce((s, l) => s + l.amount, 0);
    const goldLoansAmount = goldLoans.reduce((s, l) => s + l.amount, 0);
    const businessLoansAmount = businessLoans.reduce((s, l) => s + l.amount, 0);
    const totalNewLoansCount = branchLoans.length;
    const totalNewLoansAmount =
      newGroupLoansAmount + goldLoansAmount + businessLoansAmount;

    const hasBranchActivity =
      collectionsCount > 0 ||
      collectionsAmount > 0 ||
      pendingCount > 0 ||
      pendingAmount > 0 ||
      totalNewLoansCount > 0;

    let eodStatus: BranchEODStatus = 'No Activity';
    let eodConfirmedBy: string | undefined;
    let eodUpdatedAt: string | undefined;

    if (closing?.status === 'CONFIRMED' || verifiedSettlement) {
      eodStatus = 'EOD Confirmed';
      eodConfirmedBy =
        closing?.confirmedBy?.userName || verifiedSettlement?.verifiedBy?.userName;
      eodUpdatedAt =
        closing?.confirmedAt || verifiedSettlement?.verifiedBy?.verifiedAt;
    } else if (
      snapshotOnDate &&
      (hasBranchActivity || Boolean(snapBranch && snapBranch.collectionsCount + snapBranch.pendingCount + snapBranch.totalNewLoansCount > 0))
    ) {
      eodStatus = 'EOD Generated';
      eodUpdatedAt = snapshotOnDate.generatedAt;
    } else if (hasBranchActivity) {
      eodStatus = rawDate < todayStr ? 'EOD Generated' : 'Active Day';
    }

    return {
      branchId: b.id,
      branchCode: b.code,
      branchName: b.name,
      city: b.city,
      manager: managerMap.get(b.id) || 'Unassigned',
      collectionsAmount,
      collectionsCount,
      cashCollections,
      digitalCollections,
      pendingAmount,
      pendingCount,
      newGroupLoansCount: groupLoans.length,
      newGroupLoansAmount,
      goldLoansCount: goldLoans.length,
      goldLoansAmount,
      businessLoansCount: businessLoans.length,
      businessLoansAmount,
      totalNewLoansCount,
      totalNewLoansAmount,
      eodStatus,
      eodConfirmedBy,
      eodUpdatedAt,
    };
  });
}

function sumBranchRows(rows: BranchEODBranchRow[]): DailyBranchEODReport['totals'] {
  return rows.reduce(
    (acc, r) => ({
      collectionsAmount: acc.collectionsAmount + r.collectionsAmount,
      collectionsCount: acc.collectionsCount + r.collectionsCount,
      cashCollections: acc.cashCollections + r.cashCollections,
      digitalCollections: acc.digitalCollections + r.digitalCollections,
      pendingAmount: acc.pendingAmount + r.pendingAmount,
      pendingCount: acc.pendingCount + r.pendingCount,
      newGroupLoansCount: acc.newGroupLoansCount + r.newGroupLoansCount,
      newGroupLoansAmount: acc.newGroupLoansAmount + r.newGroupLoansAmount,
      goldLoansCount: acc.goldLoansCount + r.goldLoansCount,
      goldLoansAmount: acc.goldLoansAmount + r.goldLoansAmount,
      businessLoansCount: acc.businessLoansCount + r.businessLoansCount,
      businessLoansAmount: acc.businessLoansAmount + r.businessLoansAmount,
      totalNewLoansCount: acc.totalNewLoansCount + r.totalNewLoansCount,
      totalNewLoansAmount: acc.totalNewLoansAmount + r.totalNewLoansAmount,
    }),
    {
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
    }
  );
}

/**
 * Computes the complete End-of-Day Branch Report for a single date (`YYYY-MM-DD`).
 * Strictly read-only (performs zero cloud/storage writes and dispatches no events).
 */
export function getDailyBranchEODReport(
  dateStr: string,
  branchId?: string | null
): DailyBranchEODReport {
  const todayStr = getTodayStr();
  const rawDate =
    dateStr && dateStr.trim()
      ? normalizeCollectionDateToYmd(dateStr)
      : todayStr;
  const { dateDisplay, dayOfWeek } = formatAttendanceDateDisplay(rawDate);

  const branches = getStoredBranches();
  const scopedBranches = resolveBranchListForScope(branches, branchId);
  const managerMap = resolveBranchManagersMap(branches);

  const dayCollectionReport = getDailyCollectionReport({
    mode: 'date',
    date: rawDate,
    branchId,
    sortOrder: 'asc',
  });

  // Collections exclude zero-amount pending/NC rows from positive receipts list if any,
  // while also checking all pending entries on this date (from daily collection + monitored pending pool)
  const dayCollections = dayCollectionReport.rows.filter(
    (r) =>
      r.amount > 0 ||
      (r.status !== 'NC' && r.status !== 'Pending')
  );
  const dayPendingMap = new Map<string, UnifiedCollectionReportRow>();
  for (const r of dayCollectionReport.rows) {
    if (isRowPending(r)) {
      dayPendingMap.set(r.id, r);
    }
  }
  for (const c of getMonitoredCollections(branchId, 'pending_nc')) {
    if (!c) continue;
    const cDate = normalizeCollectionDateToYmd(c.date);
    if (cDate !== rawDate) continue;
    if (!dayPendingMap.has(c.id)) {
      dayPendingMap.set(c.id, {
        id: c.id,
        rawDate,
        dateDisplay,
        dayOfWeek,
        time: c.time || '—',
        date: dateDisplay,
        receiptNumber: c.receiptNumber || '-',
        loanId: c.loanId || '-',
        loanVertical: 'Group Loan',
        groupName: c.groupName || c.areaRoute || 'General Group',
        customerName: c.customerName || 'Customer',
        collectedBy: c.agentName || 'Branch Staff',
        collectorId: c.agentId,
        amount: Number(c.collectedAmount) || 0,
        expectedAmount: Number(c.expectedAmount) || 0,
        pendingAmount:
          Number(c.pendingAmount) > 0
            ? Number(c.pendingAmount)
            : Number(c.expectedAmount || c.dueAmount) || 0,
        paymentMode: c.paymentMode || 'Cash',
        branchId: c.branchId || 'BR-01',
        branchName: c.branchName || c.branchId || 'Main Branch',
        status: c.status === 'nc' ? 'NC' : 'Pending',
      });
    }
  }
  const pendingEntries = Array.from(dayPendingMap.values());

  const dayLoans = collectLoansForBranchScope(branches, branchId).filter(
    (l) => l.date === rawDate
  );

  const closingsOnDate = readStoredList<StoredDailyClosingLike>(
    DAILY_CLOSING_STORAGE_KEY
  ).filter((dc) => dc.closingDate === rawDate);
  const settlementsOnDate = getStoredEODSettlements().filter(
    (es) => es.date === rawDate
  );
  const snapshotOnDate = getStoredDailyBranchEODSnapshots().find(
    (s) => s.rawDate === rawDate
  );

  const branchRows = buildBranchRowsForDate({
    rawDate,
    todayStr,
    scopedBranches,
    allBranchesCount: branches.length,
    managerMap,
    dayCollections,
    dayPending: pendingEntries,
    dayLoans,
    closingsOnDate,
    settlementsOnDate,
    snapshotOnDate,
  });

  const totals = sumBranchRows(branchRows);
  const hasActivity =
    totals.collectionsCount > 0 ||
    totals.collectionsAmount > 0 ||
    totals.pendingCount > 0 ||
    totals.pendingAmount > 0 ||
    totals.totalNewLoansCount > 0;

  return {
    rawDate,
    dateDisplay,
    dayOfWeek,
    branchRows,
    collections: dayCollections,
    pendingEntries,
    newLoans: dayLoans,
    totals,
    hasActivity,
    eodGeneratedAt: snapshotOnDate?.generatedAt,
  };
}

/**
 * Builds an entire Monthly Branch EOD Calendar (`1..daysInMonth`) in a single fast pass.
 * Strictly read-only (zero writes, zero events).
 */
export function getMonthlyBranchEODCalendar(
  monthStr: string,
  branchId?: string | null
): MonthlyBranchEODCalendar {
  const todayStr = getTodayStr();
  const cleanMonth = /^\d{4}-\d{2}$/.test(monthStr || '')
    ? monthStr
    : todayStr.slice(0, 7);
  const [year, month] = cleanMonth.split('-').map(Number);
  const bounds = getMonthBounds(cleanMonth);
  const firstWeekday = new Date(year, month - 1, 1).getDay();
  const daysInMonth = new Date(year, month, 0).getDate();

  const branches = getStoredBranches();
  const scopedBranches = resolveBranchListForScope(branches, branchId);
  const managerMap = resolveBranchManagersMap(branches);
  const prefix = `${cleanMonth}-`;

  const monthCollectionReport = getDailyCollectionReport({
    mode: 'month',
    month: cleanMonth,
    branchId,
    sortOrder: 'asc',
  });

  const colsByDate = new Map<string, UnifiedCollectionReportRow[]>();
  const pendingByDate = new Map<string, UnifiedCollectionReportRow[]>();
  for (const r of monthCollectionReport.rows) {
    if (r.amount > 0 || (r.status !== 'NC' && r.status !== 'Pending')) {
      const list = colsByDate.get(r.rawDate) || [];
      list.push(r);
      colsByDate.set(r.rawDate, list);
    }
    if (isRowPending(r)) {
      const pList = pendingByDate.get(r.rawDate) || [];
      pList.push(r);
      pendingByDate.set(r.rawDate, pList);
    }
  }

  const loansByDate = new Map<string, BranchEODLoanEntry[]>();
  for (const loan of collectLoansForBranchScope(branches, branchId)) {
    if (!loan.date.startsWith(prefix)) continue;
    const list = loansByDate.get(loan.date) || [];
    list.push(loan);
    loansByDate.set(loan.date, list);
  }

  const closingsByDate = new Map<string, StoredDailyClosingLike[]>();
  for (const dc of readStoredList<StoredDailyClosingLike>(DAILY_CLOSING_STORAGE_KEY)) {
    if (!dc.closingDate?.startsWith(prefix)) continue;
    const list = closingsByDate.get(dc.closingDate) || [];
    list.push(dc);
    closingsByDate.set(dc.closingDate, list);
  }

  const settlementsByDate = new Map<string, EODSettlementRecord[]>();
  for (const es of getStoredEODSettlements()) {
    if (!es.date?.startsWith(prefix)) continue;
    const list = settlementsByDate.get(es.date) || [];
    list.push(es);
    settlementsByDate.set(es.date, list);
  }

  const snapshotByDate = new Map<string, DailyBranchEODSnapshot>();
  for (const snap of getStoredDailyBranchEODSnapshots()) {
    if (snap.rawDate?.startsWith(prefix)) {
      snapshotByDate.set(snap.rawDate, snap);
    }
  }

  const days: CalendarDayCellSummary[] = [];
  let activeDays = 0;

  const monthlyTotals = {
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
  };

  for (let dayNum = 1; dayNum <= daysInMonth; dayNum++) {
    const rawDate = `${cleanMonth}-${String(dayNum).padStart(2, '0')}`;
    const { dateDisplay, dayOfWeek } = formatAttendanceDateDisplay(rawDate);
    const snapshot = snapshotByDate.get(rawDate);

    const branchRows = buildBranchRowsForDate({
      rawDate,
      todayStr,
      scopedBranches,
      allBranchesCount: branches.length,
      managerMap,
      dayCollections: colsByDate.get(rawDate) || [],
      dayPending: pendingByDate.get(rawDate) || [],
      dayLoans: loansByDate.get(rawDate) || [],
      closingsOnDate: closingsByDate.get(rawDate) || [],
      settlementsOnDate: settlementsByDate.get(rawDate) || [],
      snapshotOnDate: snapshot,
    });

    const t = sumBranchRows(branchRows);
    const eodConfirmed = branchRows.some((r) => r.eodStatus === 'EOD Confirmed');
    const hasSavedSnapshot = Boolean(snapshot);
    const hasActivity =
      t.collectionsCount > 0 ||
      t.collectionsAmount > 0 ||
      t.pendingCount > 0 ||
      t.pendingAmount > 0 ||
      t.totalNewLoansCount > 0;

    if (hasActivity) activeDays++;

    let cellStatus: BranchEODStatus = 'No Activity';
    if (eodConfirmed) cellStatus = 'EOD Confirmed';
    else if (branchRows.some((r) => r.eodStatus === 'EOD Generated')) {
      cellStatus = 'EOD Generated';
    } else if (hasActivity) {
      cellStatus = 'Active Day';
    }

    monthlyTotals.collectionsAmount += t.collectionsAmount;
    monthlyTotals.collectionsCount += t.collectionsCount;
    monthlyTotals.pendingAmount += t.pendingAmount;
    monthlyTotals.pendingCount += t.pendingCount;
    monthlyTotals.newGroupLoansCount += t.newGroupLoansCount;
    monthlyTotals.newGroupLoansAmount += t.newGroupLoansAmount;
    monthlyTotals.goldLoansCount += t.goldLoansCount;
    monthlyTotals.goldLoansAmount += t.goldLoansAmount;
    monthlyTotals.businessLoansCount += t.businessLoansCount;
    monthlyTotals.businessLoansAmount += t.businessLoansAmount;
    monthlyTotals.totalNewLoansCount += t.totalNewLoansCount;
    monthlyTotals.totalNewLoansAmount += t.totalNewLoansAmount;

    days.push({
      dayNumber: dayNum,
      rawDate,
      dateDisplay,
      dayOfWeek,
      isToday: rawDate === todayStr,
      collectionsAmount: t.collectionsAmount,
      collectionsCount: t.collectionsCount,
      pendingAmount: t.pendingAmount,
      pendingCount: t.pendingCount,
      newGroupLoansCount: t.newGroupLoansCount,
      newGroupLoansAmount: t.newGroupLoansAmount,
      goldLoansCount: t.goldLoansCount,
      goldLoansAmount: t.goldLoansAmount,
      businessLoansCount: t.businessLoansCount,
      businessLoansAmount: t.businessLoansAmount,
      totalNewLoansCount: t.totalNewLoansCount,
      totalNewLoansAmount: t.totalNewLoansAmount,
      eodConfirmed,
      hasSavedSnapshot,
      eodStatus: cellStatus,
      hasActivity,
    });
  }

  return {
    monthStr: cleanMonth,
    monthLabel: bounds.monthLabel,
    startDateLabel: bounds.startDateLabel,
    endDateLabel: bounds.endDateLabel,
    firstWeekday,
    daysInMonth,
    days,
    activeDays,
    totals: monthlyTotals,
  };
}

/**
 * Generates and persists the End-of-Day Daily Branch Report snapshot locally and to Supabase.
 */
export function saveDailyBranchEODSnapshot(dateStr?: string): DailyBranchEODSnapshot {
  const rawDate =
    dateStr && /^\d{4}-\d{2}-\d{2}$/.test(dateStr.trim())
      ? dateStr.trim()
      : getTodayStr();

  const report = getDailyBranchEODReport(rawDate, null);
  const generatedAt = new Date().toISOString();
  const snapshot: DailyBranchEODSnapshot = {
    id: `EOD-BRANCH-${rawDate}`,
    rawDate,
    generatedAt,
    branchRows: report.branchRows,
    totals: report.totals,
  };

  const existing = getStoredDailyBranchEODSnapshots().filter(
    (s) => s.rawDate !== rawDate && s.id !== snapshot.id
  );
  const updated = [snapshot, ...existing].sort((a, b) =>
    b.rawDate.localeCompare(a.rawDate)
  );
  writeStoredSnapshotsIfChanged(updated);

  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent('glf-branch-eod-updated', { detail: snapshot }));
  }

  if (isSupabaseConfigured() && supabase) {
    void Promise.resolve(
      supabase.from('documents').upsert({
        collection: 'daily_branch_eod_reports',
        id: snapshot.id,
        data: snapshot,
        is_deleted: false,
        created_at: generatedAt,
        updated_at: generatedAt,
      })
    ).then(
      ({ error }: any) => {
        if (error) console.warn('[Supabase] Branch EOD upsert error:', error);
      },
      (err: unknown) => console.warn('[Supabase] Branch EOD upsert failed:', err)
    );
  }

  return snapshot;
}

let lastBranchEodFetchAt = 0;
let inFlightBranchEodFetch: Promise<DailyBranchEODSnapshot[]> | null = null;

/**
 * Read-only cloud sync for both `daily_branch_eod_reports` and `daily_closings`.
 */
export async function fetchDailyBranchEODSnapshotsFromSupabase(
  force: boolean = false
): Promise<DailyBranchEODSnapshot[]> {
  const localSnaps = getStoredDailyBranchEODSnapshots();
  const sessionRole = getAuthenticatedSessionRole();
  if (sessionRole && !isDailyClosingEnabledForRole(sessionRole)) {
    return localSnaps;
  }
  if (!isSupabaseConfigured() || !supabase) {
    return localSnaps;
  }

  if (!force && inFlightBranchEodFetch) {
    return inFlightBranchEodFetch;
  }
  if (!force && Date.now() - lastBranchEodFetchAt < 2000) {
    return localSnaps;
  }

  const fetchPromise = (async (): Promise<DailyBranchEODSnapshot[]> => {
    try {
      const [{ data: eodRows, error: eodErr }, { data: closingRows, error: closingErr }] =
        await Promise.all([
          supabase!
            .from('documents')
            .select('data')
            .eq('collection', 'daily_branch_eod_reports')
            .eq('is_deleted', false)
            .order('updated_at', { ascending: false })
            .limit(400),
          supabase!
            .from('documents')
            .select('data')
            .eq('collection', 'daily_closings')
            .eq('is_deleted', false)
            .order('updated_at', { ascending: false })
            .limit(400),
        ]);

      lastBranchEodFetchAt = Date.now();
      let anyChanged = false;

      if (!closingErr && Array.isArray(closingRows)) {
        const storage = getStorageObj();
        const existingClosings = readStoredList<StoredDailyClosingLike>(
          DAILY_CLOSING_STORAGE_KEY
        );
        const closingMap = new Map<string, StoredDailyClosingLike>();
        for (const c of existingClosings) {
          if (c?.closingId) closingMap.set(c.closingId, c);
        }
        for (const r of closingRows) {
          const item = r?.data as StoredDailyClosingLike | undefined;
          if (item?.closingId) closingMap.set(item.closingId, item);
        }
        const mergedClosings = Array.from(closingMap.values());
        if (storage) {
          const next = JSON.stringify(mergedClosings);
          if (storage.getItem(DAILY_CLOSING_STORAGE_KEY) !== next) {
            storage.setItem(DAILY_CLOSING_STORAGE_KEY, next);
            anyChanged = true;
          }
        }
      }

      if (eodErr || !Array.isArray(eodRows)) {
        if (anyChanged && typeof window !== 'undefined') {
          window.dispatchEvent(new CustomEvent('glf-branch-eod-updated'));
        }
        return getStoredDailyBranchEODSnapshots();
      }

      const byDate = new Map<string, DailyBranchEODSnapshot>();
      for (const s of getStoredDailyBranchEODSnapshots()) {
        if (s?.rawDate) byDate.set(s.rawDate, s);
      }
      for (const row of eodRows) {
        const snap = row?.data as DailyBranchEODSnapshot | undefined;
        if (!snap?.rawDate) continue;
        const existing = byDate.get(snap.rawDate);
        if (
          !existing ||
          (snap.generatedAt || '').localeCompare(existing.generatedAt || '') >= 0
        ) {
          byDate.set(snap.rawDate, snap);
        }
      }

      const merged = Array.from(byDate.values()).sort((a, b) =>
        b.rawDate.localeCompare(a.rawDate)
      );
      if (writeStoredSnapshotsIfChanged(merged)) {
        anyChanged = true;
      }

      if (anyChanged && typeof window !== 'undefined') {
        window.dispatchEvent(new CustomEvent('glf-branch-eod-updated'));
      }
      return merged;
    } catch (e) {
      console.warn('[Supabase] Branch EOD cloud fetch warning:', e);
      return getStoredDailyBranchEODSnapshots();
    }
  })();

  fetchPromise.finally(() => {
    if (inFlightBranchEodFetch === fetchPromise) {
      inFlightBranchEodFetch = null;
    }
  });

  if (!force) {
    inFlightBranchEodFetch = fetchPromise;
  }

  return fetchPromise;
}
