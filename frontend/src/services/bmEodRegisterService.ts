// ──────────────────────────────────────────────────
// GOLDEN LEAF FINANCE — BRANCH MANAGER EOD REGISTER & CASH TALLY ENGINE
// Complete 6-Step End-of-Day Branch Manager Register Service
// Covers BM Identity, Start EOD & Date, Group Loans & Insurance/Doc Fees,
// Collection vs Arrears, Cash Tally, Physical Denominations & Attendance Check-Out Alert
// ──────────────────────────────────────────────────

import { supabase, isSupabaseConfigured } from '../lib/supabase';
import { getStoredBranches, type DetailedBranch } from './branchService';
import { getAuthenticatedSessionRole } from '../utils/adminVisibility';
import { isDailyClosingEnabledForRole } from '../utils/featureFlags';
import {
  calculatePhysicalCashTotal,
  type DenominationBreakdown,
} from './eodService';

export const EMPTY_BM_DENOMINATIONS: DenominationBreakdown = {
  notes500: 0,
  notes200: 0,
  notes100: 0,
  notes50: 0,
  notes20: 0,
  notes10: 0,
  coins: 0,
};
import {
  getAllGPSRecords,
  getTodayStr,
  type GPSAttendanceRecord,
} from './gpsAttendanceService';
import {
  getAttendanceRecords,
  type AttendanceCheckInRecord,
} from './attendanceGateService';
import { getGroupLoanSlabs } from './groupLoanSlabService';
import {
  getBranchAssignableEmployees,
  getBranchCollectionGroups,
  getLoanDisbursementTransactions,
  getMonitoredLoans,
  type LoanDisbursementTransaction,
  type MonitoredLoan,
} from './monitoringDataService';
import {
  formatAttendanceDateDisplay,
  getDailyCollectionReport,
  getPendingReport,
  normalizeCollectionDateToYmd,
} from './reportsDataService';
import {
  fetchDailyBranchEODSnapshotsFromSupabase,
  getDailyBranchEODReport,
  saveDailyBranchEODSnapshot,
  type BranchEODBranchRow,
} from './dailyBranchEodService';
import type { PDFEmployee } from '../utils/employeeDirectoryMerge';

export const BM_EOD_STORAGE_KEY = 'glf_bm_eod_registers_v1';

export type BMEodRegisterStatus = 'DRAFT_STARTED' | 'COMPLETED';
export type BMEodTallyStatus = 'BALANCED' | 'SHORTAGE' | 'EXCESS';

export interface BMEodCashTallyInput {
  previousDayOpeningBalance: number;
  collectedAmount: number;
  insuranceDocFeesTotal: number;
  loanAmountDistributed: number;
  physicalCashTotal: number;
}

export interface BMEodCashTallyResult {
  previousDayOpeningBalance: number;
  collectedAmount: number;
  insuranceDocFeesTotal: number;
  totalIncomingCash: number;
  totalAvailableCash: number;
  loanAmountDistributed: number;
  netExpectedClosingCash: number;
  physicalCashTotal: number;
  variance: number;
  tallyStatus: BMEodTallyStatus;
}

export interface BMEodStaffCheckoutStatus {
  employeeId: string;
  employeeName: string;
  role: string;
  hasCheckedIn: boolean;
  hasCheckedOut: boolean;
  checkInTime?: string;
  checkOutTime?: string;
  attendanceStatus?: string;
}

export interface BMEodAttendanceSummary {
  eodDate: string;
  totalBranchStaff: number;
  checkedInCount: number;
  checkedOutCount: number;
  pendingCheckoutCount: number;
  allStaffStatuses: BMEodStaffCheckoutStatus[];
  pendingCheckoutStaff: BMEodStaffCheckoutStatus[];
  hasPendingCheckouts: boolean;
}

export interface BMEodAutoSnapshot {
  eodDate: string;
  dateDisplay: string;
  dayOfWeek: string;
  branchId: string;
  branchName: string;
  bmManagerName: string;
  disbursedLoansCount: number;
  membersLoanCount: number;
  loanAmountDistributed: number;
  suggestedFeePerMember: number;
  insuranceDocFeesTotal: number;
  expectedCollectionAmount: number;
  collectedAmount: number;
  arrearAmount: number;
  previousDayOpeningBalance: number;
  attendanceSummary: BMEodAttendanceSummary;
}

export interface BMEodInsuranceTierRow {
  id: string;
  label: string;
  loanType: 'group' | 'business';
  memberCount: number;
  perMemberAmount: number;
  manualAmount?: number;
}

export function createDefaultGroupInsuranceTiers(): BMEodInsuranceTierRow[] {
  return [1, 2, 3, 4, 5].map((n) => ({
    id: `GL-${n}`,
    label: `Group Loan ${n}`,
    loanType: 'group',
    memberCount: 0,
    perMemberAmount: 0,
    manualAmount: 0,
  }));
}

export function createDefaultBusinessInsuranceTiers(): BMEodInsuranceTierRow[] {
  return [1, 2, 3].map((n) => ({
    id: `BL-${n}`,
    label: `Business Loan ${n}`,
    loanType: 'business',
    memberCount: 0,
    perMemberAmount: 0,
    manualAmount: 0,
  }));
}

export function computeMultiTierInsuranceTotal(
  groupTiers?: BMEodInsuranceTierRow[] | null,
  businessTiers?: BMEodInsuranceTierRow[] | null
): {
  groupTotal: number;
  businessTotal: number;
  totalInsurance: number;
  totalMembers: number;
} {
  const sumRows = (rows?: BMEodInsuranceTierRow[] | null) =>
    (Array.isArray(rows) ? rows : []).reduce(
      (acc, r) => {
        const members = Math.max(0, Math.round(Number(r?.memberCount) || 0));
        const perMem = Math.max(0, Math.round(Number(r?.perMemberAmount) || 0));
        const manualAmt = Math.max(0, Math.round(Number(r?.manualAmount) || 0));
        return {
          members: acc.members + members,
          amount: acc.amount + members * perMem + manualAmt,
        };
      },
      { members: 0, amount: 0 }
    );
  const g = sumRows(groupTiers);
  const b = sumRows(businessTiers);
  return {
    groupTotal: g.amount,
    businessTotal: b.amount,
    totalInsurance: g.amount + b.amount,
    totalMembers: g.members + b.members,
  };
}

export interface NextDaySheetOpeningStatus {
  eodDate: string;
  nextBusinessDate: string;
  nextBusinessDateDisplay: string;
  nextBusinessWeekday: string;
  isOpened: boolean;
  scheduledGroupsCount: number;
  scheduledGroupNames: string[];
  activeLoansCount: number;
  message: string;
}

export function checkNextBusinessDaySheetStatus(
  branchId: string,
  eodDate: string
): NextDaySheetOpeningStatus {
  const normalized = (eodDate || getTodayStr()).trim().slice(0, 10);
  const [y, m, d] = normalized.split('-').map(Number);
  const nextDt = y && m && d ? new Date(y, m - 1, d + 1) : new Date(Date.now() + 86400000);
  if (nextDt.getDay() === 0) {
    nextDt.setDate(nextDt.getDate() + 1);
  }
  const nextBusinessDate = `${nextDt.getFullYear()}-${String(nextDt.getMonth() + 1).padStart(2, '0')}-${String(nextDt.getDate()).padStart(2, '0')}`;
  const fmt = formatAttendanceDateDisplay(nextBusinessDate);
  const fullWeekdays = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
  const nextBusinessWeekday = fullWeekdays[nextDt.getDay()] || fmt.dayOfWeek;
  const nextBusinessDateDisplay = fmt.dateDisplay;

  let scheduledGroupNames: string[] = [];
  let activeLoansCount = 0;
  try {
    const groups = getBranchCollectionGroups(branchId || null);
    scheduledGroupNames = groups
      .filter(
        (g) =>
          g.collectionDay &&
          g.collectionDay.trim().toLowerCase() === nextBusinessWeekday.trim().toLowerCase()
      )
      .map((g) => g.name || g.id);
    activeLoansCount = getMonitoredLoans(branchId || null).filter((l) => l.status === 'Active').length;
  } catch {}

  const scheduledGroupsCount = scheduledGroupNames.length;
  const isOpened = true;
  const message =
    scheduledGroupsCount > 0
      ? `Next business day (${nextBusinessWeekday}, ${nextBusinessDateDisplay}) collection sheet is OPEN with ${scheduledGroupsCount} scheduled group(s) ready.`
      : `Next business day (${nextBusinessWeekday}, ${nextBusinessDateDisplay}) collection window is OPEN (${activeLoansCount} active branch loans; 0 groups scheduled for ${nextBusinessWeekday}).`;

  return {
    eodDate: normalized,
    nextBusinessDate,
    nextBusinessDateDisplay,
    nextBusinessWeekday,
    isOpened,
    scheduledGroupsCount,
    scheduledGroupNames,
    activeLoansCount,
    message,
  };
}

export interface BMEodRegisterRecord {
  id: string;
  eodDate: string;
  dateDisplay: string;
  dayOfWeek: string;
  status: BMEodRegisterStatus;
  startedAt: string;
  closedAt?: string;

  // BM & Branch Identity
  bmName: string;
  bmId: string;
  bmManagerName: string;
  branchId: string;
  branchName: string;

  // Step 2: Group Loans & Insurance/Doc Fees
  disbursedLoansCount: number;
  membersLoanCount: number;
  loanAmountDistributed: number;
  insuranceDocFeePerMember: number;
  insuranceDocFeesTotal: number;
  groupInsuranceTiers?: BMEodInsuranceTierRow[];
  businessInsuranceTiers?: BMEodInsuranceTierRow[];

  // Step 3: Collection & Arrears
  expectedCollectionAmount: number;
  collectedAmount: number;
  arrearAmount: number;

  // Step 4: Cash Balance & Tally
  previousDayOpeningBalance: number;
  totalIncomingCash: number;
  totalAvailableCash: number;
  netExpectedClosingCash: number;
  physicalCashTotal: number;
  variance: number;
  tallyStatus: BMEodTallyStatus;

  // Step 5: Physical Denominations
  denominations: DenominationBreakdown;
  denominationConfirmed: boolean;

  // Step 6: Attendance Check-Out Alert & Follow-Up
  pendingCheckoutNames: string[];
  pendingCheckoutCount: number;
  attendanceFollowUpAcknowledged: boolean;
  notes?: string;
  updatedAt: string;
}

function readSafeAmount(value: number | string | undefined | null): number {
  const n = Number(value);
  return Number.isFinite(n) && n >= 0 ? Math.round(n) : 0;
}

/**
 * Compute arrear/pending shortfall dynamically from expected and collected amounts.
 */
export function computeArrearAmount(expectedAmount: number, collectedAmount: number): number {
  return Math.max(0, readSafeAmount(expectedAmount) - readSafeAmount(collectedAmount));
}

/**
 * Pure EOD cash tally calculation:
 *   Total Incoming Cash = Today's Collection + Insurance & Doc Fees
 *   Total Available Cash = Previous Day Opening Balance + Total Incoming Cash
 *   Net Expected Closing Cash = Total Available Cash - Group/Other Loans Disbursed
 *   Variance = Physical Cash Total - Net Expected Closing Cash
 */
export function computeBmEodCashTally(input: BMEodCashTallyInput): BMEodCashTallyResult {
  const previousDayOpeningBalance = readSafeAmount(input.previousDayOpeningBalance);
  const collectedAmount = readSafeAmount(input.collectedAmount);
  const insuranceDocFeesTotal = readSafeAmount(input.insuranceDocFeesTotal);
  const loanAmountDistributed = readSafeAmount(input.loanAmountDistributed);
  const physicalCashTotal = readSafeAmount(input.physicalCashTotal);

  const totalIncomingCash = collectedAmount + insuranceDocFeesTotal;
  const totalAvailableCash = previousDayOpeningBalance + totalIncomingCash;
  const netExpectedClosingCash = totalAvailableCash - loanAmountDistributed;
  const variance = physicalCashTotal - netExpectedClosingCash;

  const tallyStatus: BMEodTallyStatus =
    variance === 0 ? 'BALANCED' : variance > 0 ? 'EXCESS' : 'SHORTAGE';

  return {
    previousDayOpeningBalance,
    collectedAmount,
    insuranceDocFeesTotal,
    totalIncomingCash,
    totalAvailableCash,
    loanAmountDistributed,
    netExpectedClosingCash,
    physicalCashTotal,
    variance,
    tallyStatus,
  };
}

/**
 * Build a convenient note denomination breakdown matching a positive rupee amount.
 */
export function buildBalancedDenominations(targetAmount: number): DenominationBreakdown {
  let remaining = Math.max(0, Math.round(Number(targetAmount) || 0));
  const take = (faceValue: number) => {
    const count = Math.floor(remaining / faceValue);
    remaining -= count * faceValue;
    return count;
  };
  return {
    ...EMPTY_BM_DENOMINATIONS,
    notes500: take(500),
    notes200: take(200),
    notes100: take(100),
    notes50: take(50),
    notes20: take(20),
    notes10: take(10),
    coins: remaining,
  };
}

function getStorageObj(): Storage | undefined {
  if (typeof window !== 'undefined' && window.localStorage) {
    return window.localStorage;
  }
  if (typeof globalThis !== 'undefined' && (globalThis as any).localStorage) {
    return (globalThis as any).localStorage;
  }
  return undefined;
}

/**
 * Retrieve all stored BM EOD registers sorted newest date first.
 */
export function getStoredBmEodRegisters(branchId?: string | null): BMEodRegisterRecord[] {
  const storage = getStorageObj();
  let list: BMEodRegisterRecord[] = [];
  if (storage) {
    try {
      const raw = storage.getItem(BM_EOD_STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) {
          list = parsed.filter((r) => r && typeof r === 'object' && r.eodDate);
        }
      }
    } catch (e) {
      console.warn('Error reading BM EOD registers:', e);
    }
  }

  if (branchId && branchId !== 'all') {
    const norm = branchId.trim().toLowerCase();
    const matchedBranch = getStoredBranches().find(
      (b) =>
        b.id.trim().toLowerCase() === norm ||
        b.code.trim().toLowerCase() === norm ||
        b.name.trim().toLowerCase() === norm
    );
    const validTokens = new Set(
      [norm, matchedBranch?.id, matchedBranch?.code, matchedBranch?.name]
        .filter((v): v is string => Boolean(v && v.trim()))
        .map((v) => v.trim().toLowerCase())
    );
    list = list.filter(
      (r) =>
        validTokens.has((r.branchId || '').trim().toLowerCase()) ||
        validTokens.has((r.branchName || '').trim().toLowerCase())
    );
  }

  return list.sort((a, b) => {
    const d = b.eodDate.localeCompare(a.eodDate);
    if (d !== 0) return d;
    return (b.updatedAt || b.startedAt || '').localeCompare(a.updatedAt || a.startedAt || '');
  });
}

export function addDaysToYmd(ymd: string, deltaDays: number): string {
  const clean = normalizeCollectionDateToYmd(ymd) || getTodayStr();
  const [y, m, d] = clean.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d + deltaDays));
  const yy = dt.getUTCFullYear();
  const mm = String(dt.getUTCMonth() + 1).padStart(2, '0');
  const dd = String(dt.getUTCDate()).padStart(2, '0');
  return `${yy}-${mm}-${dd}`;
}

/**
 * Resolves the earliest pending BM EOD date up to `todayYmd` in continuous
 * day-by-day sequence without skipping missed login days:
 * - If COMPLETED EOD records exist (<= today), next pending = lastClosedDate + 1 day (capped at today if already closed today).
 * - If no COMPLETED EOD exists yet, uses the earliest incomplete draft <= today, else today.
 */
export function getNextPendingBmEodDate(
  branchId: string,
  todayYmd: string = getTodayStr(),
  overrides?: { registers?: BMEodRegisterRecord[] }
): string {
  const safeToday = normalizeCollectionDateToYmd(todayYmd) || getTodayStr();
  let registers: BMEodRegisterRecord[];
  if (overrides?.registers) {
    const norm = (branchId || '').trim().toLowerCase();
    registers =
      norm && norm !== 'all'
        ? overrides.registers.filter(
            (r) =>
              (r.branchId || '').trim().toLowerCase() === norm ||
              (r.branchName || '').trim().toLowerCase() === norm
          )
        : overrides.registers;
  } else {
    registers = getStoredBmEodRegisters(branchId);
  }

  const completedDates = registers
    .filter((r) => r.status === 'COMPLETED' && Boolean(r.eodDate))
    .map((r) => normalizeCollectionDateToYmd(r.eodDate) || r.eodDate.slice(0, 10))
    .filter((d) => Boolean(d) && d <= safeToday)
    .sort();

  if (completedDates.length > 0) {
    const latestCompleted = completedDates[completedDates.length - 1];
    const nextDay = addDaysToYmd(latestCompleted, 1);
    return nextDay <= safeToday ? nextDay : safeToday;
  }

  const pendingDraftDates = registers
    .filter((r) => r.status !== 'COMPLETED' && Boolean(r.eodDate))
    .map((r) => normalizeCollectionDateToYmd(r.eodDate) || r.eodDate.slice(0, 10))
    .filter((d) => Boolean(d) && d <= safeToday)
    .sort();

  if (pendingDraftDates.length > 0) {
    return pendingDraftDates[0];
  }

  return safeToday;
}

function writeStoredBmEodRegisters(records: BMEodRegisterRecord[]): void {
  const storage = getStorageObj();
  if (!storage) return;
  try {
    storage.setItem(BM_EOD_STORAGE_KEY, JSON.stringify(records));
  } catch (e) {
    console.warn('Error persisting BM EOD registers:', e);
  }
}

/**
 * Find the most recent COMPLETED BM EOD closing balance strictly before `eodDate`
 * to carry forward as today's Previous Day Opening Balance.
 */
export function getPreviousDayClosingBalance(
  branchId: string,
  eodDate: string,
  overrides?: { registers?: BMEodRegisterRecord[] }
): number {
  const registers = overrides?.registers ?? getStoredBmEodRegisters(branchId);
  const prevCompleted = registers
    .filter(
      (r) =>
        r.status === 'COMPLETED' &&
        r.eodDate < eodDate &&
        (!branchId ||
          branchId === 'all' ||
          (r.branchId || '').trim().toLowerCase() === branchId.trim().toLowerCase())
    )
    .sort((a, b) => b.eodDate.localeCompare(a.eodDate))[0];

  if (!prevCompleted) return 0;
  return Number.isFinite(prevCompleted.physicalCashTotal) && prevCompleted.physicalCashTotal > 0
    ? prevCompleted.physicalCashTotal
    : Math.max(0, Number(prevCompleted.netExpectedClosingCash) || 0);
}

function formatIsoToClock(isoOrStr?: string): string | undefined {
  if (!isoOrStr) return undefined;
  if (/^\d{1,2}:\d{2}(\s?[AP]M)?$/i.test(isoOrStr.trim())) {
    return isoOrStr.trim();
  }
  const dt = new Date(isoOrStr);
  if (Number.isNaN(dt.getTime())) return isoOrStr;
  return dt.toLocaleTimeString('en-IN', {
    hour: '2-digit',
    minute: '2-digit',
    hour12: true,
  });
}

function matchesAttendanceRecordForStaff(
  staffIds: (string | undefined)[],
  staffName: string,
  recEmployeeId?: string,
  recName?: string
): boolean {
  const idB = (recEmployeeId || '').trim().toLowerCase();
  if (
    idB &&
    staffIds.some((id) => id && id.trim().toLowerCase() === idB)
  ) {
    return true;
  }
  const nA = (staffName || '').trim().toLowerCase();
  const nB = (recName || '').trim().toLowerCase();
  return Boolean(nA && nB && nA === nB);
}

/**
 * Inspect active branch staff against today's GPS and Gate attendance records
 * to flag anyone who checked in today but has NOT checked out yet.
 */
export function getPendingBranchCheckoutsForDate(
  branchId: string,
  eodDate: string = getTodayStr(),
  overrides?: {
    branchStaff?: PDFEmployee[];
    gpsRecords?: GPSAttendanceRecord[];
    gateRecords?: AttendanceCheckInRecord[];
    branches?: DetailedBranch[];
  }
): BMEodAttendanceSummary {
  const targetDate = normalizeCollectionDateToYmd(eodDate) || getTodayStr();
  const gpsRecords = (overrides?.gpsRecords ?? getAllGPSRecords()).filter(
    (r) => (normalizeCollectionDateToYmd(r.date) || r.date) === targetDate
  );
  const gateRecords = (overrides?.gateRecords ?? getAttendanceRecords()).filter(
    (r) => (normalizeCollectionDateToYmd(r.date) || r.date) === targetDate
  );
  const branchStaff =
    overrides?.branchStaff ??
    getBranchAssignableEmployees(branchId, {
      branches: overrides?.branches,
      includeAllBranchCROs: false,
    });

  const normBranch = (branchId || '').trim().toLowerCase();
  const seenKeys = new Set<string>();
  const allStaffStatuses: BMEodStaffCheckoutStatus[] = [];

  for (const emp of branchStaff) {
    const empRole = String((emp as any).role || '').trim().toLowerCase();
    if (empRole === 'credit_manager' || empRole === 'credit manager') continue;
    const primaryId = emp.employeeDocId || emp.id || emp.staffProfileId || emp.name;
    const empKey = (primaryId || '').trim().toLowerCase();
    if (!empKey || seenKeys.has(empKey)) continue;
    seenKeys.add(empKey);

    const candidateIds = [emp.id, emp.employeeDocId, emp.staffProfileId];
    const gps = gpsRecords.find((r) =>
      matchesAttendanceRecordForStaff(candidateIds, emp.name, r.employeeId, r.employeeName)
    );
    const gate = gateRecords.find((r) =>
      matchesAttendanceRecordForStaff(candidateIds, emp.name, r.user_id, r.userName)
    );

    const hasCheckedIn = Boolean(gps || gate);
    const hasCheckedOut = Boolean(gps?.punchOutTime);

    allStaffStatuses.push({
      employeeId: primaryId,
      employeeName: emp.name,
      role: emp.role || 'Staff',
      hasCheckedIn,
      hasCheckedOut,
      checkInTime: gps
        ? gps.customTime || formatIsoToClock(gps.punchInTime)
        : gate?.check_in_time,
      checkOutTime: gps?.punchOutTime ? formatIsoToClock(gps.punchOutTime) : undefined,
      attendanceStatus: gps?.status || gate?.status || 'not_punched',
    });
  }

  // Also include any branch-matched GPS punch-in even if not in assigned staff list
  for (const gps of gpsRecords) {
    const matchesBranch =
      !normBranch ||
      normBranch === 'all' ||
      (gps.branchId || '').trim().toLowerCase() === normBranch ||
      (gps.branchName || '').trim().toLowerCase() === normBranch;
    if (!matchesBranch) continue;

    const alreadyTracked = allStaffStatuses.some((s) =>
      matchesAttendanceRecordForStaff(
        [s.employeeId],
        s.employeeName,
        gps.employeeId,
        gps.employeeName
      )
    );
    if (!alreadyTracked) {
      allStaffStatuses.push({
        employeeId: gps.employeeId,
        employeeName: gps.employeeName,
        role: gps.role || 'Staff',
        hasCheckedIn: true,
        hasCheckedOut: Boolean(gps.punchOutTime),
        checkInTime: gps.customTime || formatIsoToClock(gps.punchInTime),
        checkOutTime: gps.punchOutTime ? formatIsoToClock(gps.punchOutTime) : undefined,
        attendanceStatus: gps.status,
      });
    }
  }

  const checkedIn = allStaffStatuses.filter((s) => s.hasCheckedIn);
  const checkedOut = checkedIn.filter((s) => s.hasCheckedOut);
  const pendingCheckoutStaff = checkedIn.filter((s) => !s.hasCheckedOut);

  return {
    eodDate: targetDate,
    totalBranchStaff: allStaffStatuses.length,
    checkedInCount: checkedIn.length,
    checkedOutCount: checkedOut.length,
    pendingCheckoutCount: pendingCheckoutStaff.length,
    allStaffStatuses,
    pendingCheckoutStaff,
    hasPendingCheckouts: pendingCheckoutStaff.length > 0,
  };
}

/**
 * Pull live Group Loans disbursed today, Insurance & Doc Fees, Collection vs Arrears,
 * Previous Day Opening Cash, and Attendance Check-Out status for a branch & date.
 */
export function computeBmEodLiveSnapshot(
  branchId: string,
  eodDate: string = getTodayStr(),
  overrides?: {
    disbursementTxns?: LoanDisbursementTransaction[];
    monitoredLoans?: MonitoredLoan[];
    branches?: DetailedBranch[];
    registers?: BMEodRegisterRecord[];
  }
): BMEodAutoSnapshot {
  const targetDate = normalizeCollectionDateToYmd(eodDate) || getTodayStr();
  const { dateDisplay, dayOfWeek } = formatAttendanceDateDisplay(targetDate);

  const branches = overrides?.branches ?? getStoredBranches();
  const matchedBranch = branches.find(
    (b) =>
      b.id.toLowerCase() === branchId.toLowerCase() ||
      b.code.toLowerCase() === branchId.toLowerCase() ||
      b.name.toLowerCase() === branchId.toLowerCase()
  );
  const resolvedBranchId = matchedBranch?.id || branchId;
  const resolvedBranchName = matchedBranch?.name || branchId;
  const bmManagerName = matchedBranch?.manager || 'Not Assigned';

  // 1. Disbursed Group Loans for eodDate
  const txns = (overrides?.disbursementTxns ?? getLoanDisbursementTransactions(resolvedBranchId)).filter(
    (t) =>
      t &&
      t.loanCategory === 'Group Loan' &&
      (normalizeCollectionDateToYmd(t.disbursedAt) || '') === targetDate
  );

  const monitoredLoans = (overrides?.monitoredLoans ?? getMonitoredLoans(resolvedBranchId)).filter(
    (l) => {
      if (!l) return false;
      const isGroup = (l.planName || '').toLowerCase().includes('group');
      if (!isGroup) return false;
      const isDisbursed = l.status === 'Disbursed' || l.status === 'Active';
      const lDate = normalizeCollectionDateToYmd(l.startDate);
      return isDisbursed && lDate === targetDate;
    }
  );

  // Deduplicate monitored loans already represented by a disbursement transaction
  const txnIds = new Set(txns.map((t) => t.id));
  const extraLoans = monitoredLoans.filter(
    (l) => !l.disbursementTransactionId || !txnIds.has(l.disbursementTransactionId)
  );

  const disbursedLoansCount = txns.length + extraLoans.length;
  const memberKeys = new Set<string>();
  for (const t of txns) {
    memberKeys.add((t.customerId || t.customerName || t.id).toLowerCase());
  }
  for (const l of extraLoans) {
    memberKeys.add((l.customerId || l.customerName || l.id).toLowerCase());
  }
  const membersLoanCount = memberKeys.size;

  const loanAmountDistributed =
    txns.reduce((sum, t) => sum + readSafeAmount(t.principalAmount), 0) +
    extraLoans.reduce((sum, l) => sum + readSafeAmount(l.principalAmount), 0);

  // Default Group Loan slab doc fee for reference
  const activeSlabs = getGroupLoanSlabs().filter((s) => s.isActive);
  const primarySlab = activeSlabs[0];
  const suggestedFeePerMember = primarySlab
    ? primarySlab.documentFeeType === 'fixed'
      ? readSafeAmount(primarySlab.documentFeeValue)
      : 250
    : 250;
  const insuranceDocFeesTotal = membersLoanCount * suggestedFeePerMember;

  // 2. Collection & Arrear / Pending Amounts for eodDate
  const collectionReport = getDailyCollectionReport({
    mode: 'date',
    date: targetDate,
    branchId: resolvedBranchId,
  });
  const collectedAmount = readSafeAmount(collectionReport.totals.totalCollected);

  const pendingRows = getPendingReport(resolvedBranchId).filter(
    (p) => !p.date || p.date === targetDate
  );
  const arrearAmount = pendingRows.reduce((sum, p) => sum + readSafeAmount(p.pendingAmount), 0);
  const expectedCollectionAmount = collectedAmount + arrearAmount;

  // 3. Previous Day Balance & Attendance Checkouts
  const previousDayOpeningBalance = getPreviousDayClosingBalance(resolvedBranchId, targetDate, {
    registers: overrides?.registers,
  });
  const attendanceSummary = getPendingBranchCheckoutsForDate(resolvedBranchId, targetDate, {
    branches,
  });

  return {
    eodDate: targetDate,
    dateDisplay,
    dayOfWeek,
    branchId: resolvedBranchId,
    branchName: resolvedBranchName,
    bmManagerName,
    disbursedLoansCount,
    membersLoanCount,
    loanAmountDistributed,
    suggestedFeePerMember,
    insuranceDocFeesTotal,
    expectedCollectionAmount,
    collectedAmount,
    arrearAmount,
    previousDayOpeningBalance,
    attendanceSummary,
  };
}

/**
 * Save (create or update) a BM EOD Register entry and recalculate cash tally server-side/cleanly.
 * When status === 'COMPLETED', also triggers daily branch EOD snapshot archival.
 */
export function saveBmEodRegister(
  draft: Omit<
    BMEodRegisterRecord,
    | 'totalIncomingCash'
    | 'totalAvailableCash'
    | 'netExpectedClosingCash'
    | 'physicalCashTotal'
    | 'variance'
    | 'tallyStatus'
    | 'arrearAmount'
    | 'updatedAt'
  > & { arrearAmount?: number }
): BMEodRegisterRecord {
  const physicalCashTotal = calculatePhysicalCashTotal(draft.denominations);
  const tally = computeBmEodCashTally({
    previousDayOpeningBalance: draft.previousDayOpeningBalance,
    collectedAmount: draft.collectedAmount,
    insuranceDocFeesTotal: draft.insuranceDocFeesTotal,
    loanAmountDistributed: draft.loanAmountDistributed,
    physicalCashTotal,
  });
  const arrearAmount =
    draft.arrearAmount !== undefined
      ? readSafeAmount(draft.arrearAmount)
      : computeArrearAmount(draft.expectedCollectionAmount, draft.collectedAmount);

  const nowIso = new Date().toISOString();
  const saved: BMEodRegisterRecord = {
    ...draft,
    arrearAmount,
    previousDayOpeningBalance: tally.previousDayOpeningBalance,
    totalIncomingCash: tally.totalIncomingCash,
    totalAvailableCash: tally.totalAvailableCash,
    netExpectedClosingCash: tally.netExpectedClosingCash,
    physicalCashTotal: tally.physicalCashTotal,
    variance: tally.variance,
    tallyStatus: tally.tallyStatus,
    closedAt: draft.status === 'COMPLETED' ? draft.closedAt || nowIso : draft.closedAt,
    updatedAt: nowIso,
  };

  const existing = getStoredBmEodRegisters();
  const idx = existing.findIndex(
    (r) =>
      r.id === saved.id ||
      (r.eodDate === saved.eodDate &&
        r.branchId.toLowerCase() === saved.branchId.toLowerCase())
  );
  if (idx >= 0) {
    existing[idx] = saved;
  } else {
    existing.unshift(saved);
  }
  writeStoredBmEodRegisters(existing);

  if (isSupabaseConfigured() && supabase) {
    supabase
      .from('documents')
      .upsert(
        {
          id: saved.id,
          collection: 'bm_eod_registers',
          data: saved,
          is_deleted: false,
          updated_at: nowIso,
        },
        { onConflict: 'id' }
      )
      .then(({ error }) => {
        if (error) console.warn('[Supabase] BM EOD Register upsert warning:', error);
      });
  }

  if (saved.status === 'COMPLETED') {
    try {
      saveDailyBranchEODSnapshot(saved.eodDate);
    } catch (e) {
      console.warn('Snapshot update after BM EOD close warning:', e);
    }
  }

  if (typeof window !== 'undefined') {
    try {
      window.dispatchEvent(new CustomEvent('glf-bm-eod-updated', { detail: saved }));
    } catch {}
  }

  return saved;
}

const DAILY_CLOSING_KEY = 'glf_daily_closings';

export interface AdminBranchFinalEodRow {
  branchId: string;
  branchCode: string;
  branchName: string;
  city: string;
  bmName: string;
  bmId: string;
  bmManagerName: string;
  dailyCollectionAmount: number;
  collectionsCount: number;
  cashCollections: number;
  digitalCollections: number;
  expectedCollectionAmount: number;
  arrearAmount: number;
  loanAmountDistributed: number;
  disbursedLoansCount: number;
  membersLoanCount: number;
  insuranceDocFeesTotal: number;
  previousDayOpeningBalance: number;
  netExpectedClosingCash: number;
  physicalCashTotal: number;
  variance: number;
  tallyStatus: BMEodTallyStatus;
  bmEodStatus: 'EOD_CLOSED' | 'DAILY_CLOSED' | 'DRAFT_EOD' | 'PENDING';
  closedAt?: string;
  pendingCheckoutCount: number;
  bmEodRecord?: BMEodRegisterRecord;
}

export interface AdminConsolidatedEodBoard {
  eodDate: string;
  dateDisplay: string;
  dayOfWeek: string;
  rows: AdminBranchFinalEodRow[];
  pushedRegisters: BMEodRegisterRecord[];
  totals: {
    dailyCollectionAmount: number;
    collectionsCount: number;
    cashCollections: number;
    digitalCollections: number;
    expectedCollectionAmount: number;
    arrearAmount: number;
    loanAmountDistributed: number;
    disbursedLoansCount: number;
    membersLoanCount: number;
    insuranceDocFeesTotal: number;
    physicalCashTotal: number;
    netExpectedClosingCash: number;
    closedCount: number;
    totalBranches: number;
  };
}

/**
 * Pull remote BM EOD Registers (and Daily Closings) pushed by Branch Managers from Supabase
 * so Admin always sees every completed branch closure & daily collection summary.
 */
export async function syncBmEodRegistersFromSupabase(): Promise<BMEodRegisterRecord[]> {
  const localRecords = getStoredBmEodRegisters();
  const sessionRole = getAuthenticatedSessionRole();
  if (sessionRole && !isDailyClosingEnabledForRole(sessionRole)) {
    return localRecords;
  }
  if (!isSupabaseConfigured() || !supabase) {
    return localRecords;
  }

  try {
    void fetchDailyBranchEODSnapshotsFromSupabase().catch(() => {});
    const [{ data: bmRows, error: bmErr }, { data: dcRows, error: dcErr }] = await Promise.all([
      supabase
        .from('documents')
        .select('id, data, updated_at')
        .eq('collection', 'bm_eod_registers')
        .eq('is_deleted', false),
      supabase
        .from('documents')
        .select('id, data, updated_at')
        .eq('collection', 'daily_closings')
        .eq('is_deleted', false),
    ]);

    if (!dcErr && Array.isArray(dcRows) && dcRows.length > 0) {
      const storage = getStorageObj();
      if (storage) {
        const cloudClosings = dcRows.map((r: any) => r.data).filter(Boolean);
        let localClosings: any[] = [];
        try {
          const rawDc = storage.getItem(DAILY_CLOSING_KEY);
          if (rawDc) localClosings = JSON.parse(rawDc);
        } catch {}
        const dcMap = new Map<string, any>();
        for (const item of [...localClosings, ...cloudClosings]) {
          if (!item?.branchId || !item?.closingDate) continue;
          const k = `${String(item.branchId).toLowerCase()}__${item.closingDate}`;
          dcMap.set(k, item);
        }
        try {
          storage.setItem(DAILY_CLOSING_KEY, JSON.stringify(Array.from(dcMap.values())));
        } catch {}
      }
    }

    if (!bmErr && Array.isArray(bmRows) && bmRows.length > 0) {
      const mergedMap = new Map<string, BMEodRegisterRecord>();
      const upsertIntoMap = (rec: BMEodRegisterRecord) => {
        if (!rec || !rec.eodDate) return;
        const key = `${(rec.branchId || '').trim().toLowerCase()}__${rec.eodDate}`;
        const prev = mergedMap.get(key);
        if (!prev) {
          mergedMap.set(key, rec);
          return;
        }
        const prevCompleted = prev.status === 'COMPLETED';
        const nextCompleted = rec.status === 'COMPLETED';
        if (nextCompleted && !prevCompleted) {
          mergedMap.set(key, rec);
          return;
        }
        if (prevCompleted && !nextCompleted) return;
        if ((rec.updatedAt || rec.startedAt || '') >= (prev.updatedAt || prev.startedAt || '')) {
          mergedMap.set(key, rec);
        }
      };

      for (const localRec of localRecords) upsertIntoMap(localRec);
      for (const row of bmRows) {
        const rec = (row as any)?.data as BMEodRegisterRecord;
        upsertIntoMap(rec);
      }

      const merged = Array.from(mergedMap.values()).sort((a, b) => {
        const d = b.eodDate.localeCompare(a.eodDate);
        if (d !== 0) return d;
        return (b.updatedAt || b.startedAt || '').localeCompare(a.updatedAt || a.startedAt || '');
      });
      writeStoredBmEodRegisters(merged);

      if (typeof window !== 'undefined') {
        try {
          window.dispatchEvent(new CustomEvent('glf-bm-eod-updated'));
        } catch {}
      }
      return merged;
    }
  } catch (e) {
    console.warn('[Supabase] BM EOD Register cloud fetch warning:', e);
  }

  return localRecords;
}

/**
 * Build Admin's Final Consolidated EOD & Daily Collection Board across all branches
 * (or a single branch) combining BM EOD Registers, Daily Closing records, and Live Daily Collections.
 */
export function getAdminConsolidatedEodBoard(
  eodDate: string = getTodayStr(),
  branchFilter: string = 'all'
): AdminConsolidatedEodBoard {
  const targetDate = normalizeCollectionDateToYmd(eodDate) || getTodayStr();
  const { dateDisplay, dayOfWeek } = formatAttendanceDateDisplay(targetDate);
  const allBranches = getStoredBranches();
  const isAll = !branchFilter || branchFilter === 'all';
  const normFilter = (branchFilter || '').trim().toLowerCase();

  const scopedBranches = isAll
    ? allBranches
    : allBranches.filter(
        (b) =>
          b.id.toLowerCase() === normFilter ||
          b.code.toLowerCase() === normFilter ||
          b.name.toLowerCase() === normFilter
      );

  const allBmRegisters = getStoredBmEodRegisters(isAll ? 'all' : branchFilter);
  const report = getDailyBranchEODReport(targetDate, isAll ? undefined : branchFilter);

  const storage = getStorageObj();
  let storedClosings: any[] = [];
  if (storage) {
    try {
      const raw = storage.getItem(DAILY_CLOSING_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) storedClosings = parsed;
      }
    } catch {}
  }

  const branchSource: Array<Pick<DetailedBranch, 'id' | 'code' | 'name' | 'city' | 'manager'>> =
    scopedBranches.length > 0
      ? scopedBranches
      : report.branchRows.map((r: BranchEODBranchRow) => ({
          id: r.branchId,
          code: r.branchCode,
          name: r.branchName,
          city: r.city,
          manager: r.manager,
        }));

  const rows: AdminBranchFinalEodRow[] = branchSource.map((b) => {
    const bIdLower = (b.id || '').trim().toLowerCase();
    const bNameLower = (b.name || '').trim().toLowerCase();
    const bCodeLower = (b.code || '').trim().toLowerCase();

    const matchesBranch = (candId?: string, candName?: string) => {
      const cId = (candId || '').trim().toLowerCase();
      const cName = (candName || '').trim().toLowerCase();
      return (
        (cId && (cId === bIdLower || cId === bCodeLower)) ||
        (cName && (cName === bNameLower || cName.includes(bNameLower) || bNameLower.includes(cName)))
      );
    };

    const bmReg = allBmRegisters.find(
      (r) => r.eodDate === targetDate && matchesBranch(r.branchId, r.branchName)
    );
    const branchReportRow = report.branchRows.find((r: BranchEODBranchRow) =>
      matchesBranch(r.branchId, r.branchName)
    );
    const closingRec = storedClosings.find(
      (dc) =>
        normalizeCollectionDateToYmd(dc.closingDate) === targetDate &&
        matchesBranch(dc.branchId, dc.branchName)
    );

    const liveDailyCollections = Math.max(
      readSafeAmount(branchReportRow?.collectionsAmount),
      readSafeAmount(closingRec?.totalCollections)
    );
    const dailyCollectionAmount = bmReg
      ? Math.max(readSafeAmount(bmReg.collectedAmount), liveDailyCollections)
      : liveDailyCollections;

    const liveArrears = Math.max(
      readSafeAmount(branchReportRow?.pendingAmount),
      readSafeAmount(closingRec?.totalPending)
    );
    const arrearAmount = bmReg ? readSafeAmount(bmReg.arrearAmount) : liveArrears;
    const expectedCollectionAmount = bmReg
      ? readSafeAmount(bmReg.expectedCollectionAmount)
      : dailyCollectionAmount + arrearAmount;

    const loanAmountDistributed = bmReg
      ? readSafeAmount(bmReg.loanAmountDistributed)
      : readSafeAmount(branchReportRow?.totalNewLoansAmount);
    const disbursedLoansCount = bmReg
      ? readSafeAmount(bmReg.disbursedLoansCount)
      : readSafeAmount(branchReportRow?.totalNewLoansCount);
    const membersLoanCount = bmReg ? readSafeAmount(bmReg.membersLoanCount) : disbursedLoansCount;
    const insuranceDocFeesTotal = bmReg ? readSafeAmount(bmReg.insuranceDocFeesTotal) : 0;

    const prevOpening = bmReg
      ? readSafeAmount(bmReg.previousDayOpeningBalance)
      : getPreviousDayClosingBalance(b.id, targetDate, { registers: allBmRegisters });
    const fallbackNetExpected =
      prevOpening + dailyCollectionAmount + insuranceDocFeesTotal - loanAmountDistributed;
    const netExpectedClosingCash = bmReg ? bmReg.netExpectedClosingCash : fallbackNetExpected;
    const physicalCashTotal = bmReg ? readSafeAmount(bmReg.physicalCashTotal) : 0;
    const variance = bmReg ? bmReg.variance : 0;
    const tallyStatus: BMEodTallyStatus = bmReg ? bmReg.tallyStatus : 'BALANCED';

    let bmEodStatus: AdminBranchFinalEodRow['bmEodStatus'] = 'PENDING';
    if (bmReg?.status === 'COMPLETED') {
      bmEodStatus = 'EOD_CLOSED';
    } else if (closingRec?.status === 'CONFIRMED' || branchReportRow?.eodStatus === 'EOD Confirmed') {
      bmEodStatus = 'DAILY_CLOSED';
    } else if (bmReg?.status === 'DRAFT_STARTED') {
      bmEodStatus = 'DRAFT_EOD';
    }

    return {
      branchId: b.id,
      branchCode: b.code || b.id,
      branchName: b.name,
      city: b.city || '',
      bmName: bmReg?.bmName || closingRec?.confirmedBy?.userName || b.manager || 'Branch Manager',
      bmId: bmReg?.bmId || closingRec?.confirmedBy?.userId || '—',
      bmManagerName: bmReg?.bmManagerName || b.manager || 'Branch Manager',
      dailyCollectionAmount,
      collectionsCount: readSafeAmount(branchReportRow?.collectionsCount || closingRec?.collectionCount),
      cashCollections: readSafeAmount(branchReportRow?.cashCollections),
      digitalCollections: readSafeAmount(branchReportRow?.digitalCollections),
      expectedCollectionAmount,
      arrearAmount,
      loanAmountDistributed,
      disbursedLoansCount,
      membersLoanCount,
      insuranceDocFeesTotal,
      previousDayOpeningBalance: prevOpening,
      netExpectedClosingCash,
      physicalCashTotal,
      variance,
      tallyStatus,
      bmEodStatus,
      closedAt: bmReg?.closedAt || closingRec?.confirmedAt,
      pendingCheckoutCount: bmReg?.pendingCheckoutCount || 0,
      bmEodRecord: bmReg,
    };
  });

  const totals = rows.reduce(
    (acc, r) => {
      acc.dailyCollectionAmount += r.dailyCollectionAmount;
      acc.collectionsCount += r.collectionsCount;
      acc.cashCollections += r.cashCollections;
      acc.digitalCollections += r.digitalCollections;
      acc.expectedCollectionAmount += r.expectedCollectionAmount;
      acc.arrearAmount += r.arrearAmount;
      acc.loanAmountDistributed += r.loanAmountDistributed;
      acc.disbursedLoansCount += r.disbursedLoansCount;
      acc.membersLoanCount += r.membersLoanCount;
      acc.insuranceDocFeesTotal += r.insuranceDocFeesTotal;
      acc.physicalCashTotal += r.physicalCashTotal;
      acc.netExpectedClosingCash += r.netExpectedClosingCash;
      if (r.bmEodStatus === 'EOD_CLOSED' || r.bmEodStatus === 'DAILY_CLOSED') {
        acc.closedCount += 1;
      }
      return acc;
    },
    {
      dailyCollectionAmount: 0,
      collectionsCount: 0,
      cashCollections: 0,
      digitalCollections: 0,
      expectedCollectionAmount: 0,
      arrearAmount: 0,
      loanAmountDistributed: 0,
      disbursedLoansCount: 0,
      membersLoanCount: 0,
      insuranceDocFeesTotal: 0,
      physicalCashTotal: 0,
      netExpectedClosingCash: 0,
      closedCount: 0,
      totalBranches: rows.length,
    }
  );

  return {
    eodDate: targetDate,
    dateDisplay,
    dayOfWeek,
    rows,
    pushedRegisters: allBmRegisters,
    totals,
  };
}
