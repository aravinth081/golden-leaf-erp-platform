// ──────────────────────────────────────────────────
// GOLDEN LEAF FINANCE — REPORTS DATA SERVICE
// Single source of truth for the 10 PDF-Strict Reports:
// 1. Customer Report
// 2. Collection Report
// 3. Daily Report (Operational Transactions — Excludes Attendance)
// 4. Monthly Report
// 5. Pending Report
// 6. Outstanding Report
// 7. Loan Report
// 8. Employee Report
// 9. Attendance Report
// 10. Branch Report
// Strictly respects selectedBranchId (Branch Context Isolation).
// ──────────────────────────────────────────────────

import { getStoredBranches, type DetailedBranch } from './branchService';
import { businessLoanService } from './businessLoanService';
import { goldLoanService } from './goldLoanService';
import { getLocalFDs } from './fdService';
import { getStoredEODSettlements } from './eodService';
import { getAllGPSRecords, getTodayStr } from './gpsAttendanceService';
import { getAttendanceRecords } from './attendanceGateService';
import { getStoredStaffProfiles } from './staffService';
import {
  mergeEmployeeDirectory,
  doesEmployeeMatchBranch,
  PDF_ROLE_LABELS,
} from '../utils/employeeDirectoryMerge';
import { parsePunchHourMinute } from '../utils/attendanceRules';
import { computeCollectionSplit } from '../utils/collectionLedgerRules';
import {
  getMonitoredCustomers,
  getMonitoredLoans,
  getMonitoredCollections,
  getMonitoredAttendance,
  getBranchCollectionGroups,
} from './monitoringDataService';

// ── Shared Local Date Helpers (Timezone-Safe YYYY-MM-DD) ──
const SHORT_MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'] as const;
const LONG_MONTHS = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
] as const;
const SHORT_WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'] as const;

function parseLocalYmd(rawDate: string): Date | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(rawDate)) return null;
  const [y, m, d] = rawDate.split('-').map(Number);
  const dt = new Date(y, m - 1, d);
  if (dt.getFullYear() !== y || dt.getMonth() !== m - 1 || dt.getDate() !== d) {
    return null;
  }
  return dt;
}

export function formatAttendanceDateDisplay(rawDate: string): { dateDisplay: string; dayOfWeek: string } {
  const dt = parseLocalYmd(rawDate);
  if (!dt) return { dateDisplay: rawDate, dayOfWeek: '' };
  const dd = String(dt.getDate()).padStart(2, '0');
  const mon = SHORT_MONTHS[dt.getMonth()];
  const yyyy = dt.getFullYear();
  return {
    dateDisplay: `${dd} ${mon} ${yyyy}`,
    dayOfWeek: SHORT_WEEKDAYS[dt.getDay()],
  };
}

export function getYesterdayStr(): string {
  const d = new Date();
  d.setDate(d.getDate() - 1);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

function getTomorrowStr(): string {
  const d = new Date();
  d.setDate(d.getDate() + 1);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

export function getMonthBounds(monthStr: string): {
  monthLabel: string;
  startDateLabel: string;
  endDateLabel: string;
  startRaw: string;
  endRaw: string;
} {
  const fallbackMonth = getTodayStr().slice(0, 7);
  const cleanMonth = /^\d{4}-\d{2}$/.test(monthStr) ? monthStr : fallbackMonth;
  const [year, month] = cleanMonth.split('-').map(Number);
  const lastDay = new Date(year, month, 0).getDate();
  const mm = String(month).padStart(2, '0');
  const startRaw = `${year}-${mm}-01`;
  const endRaw = `${year}-${mm}-${String(lastDay).padStart(2, '0')}`;
  return {
    monthLabel: `${LONG_MONTHS[month - 1]} ${year}`,
    startDateLabel: formatAttendanceDateDisplay(startRaw).dateDisplay,
    endDateLabel: formatAttendanceDateDisplay(endRaw).dateDisplay,
    startRaw,
    endRaw,
  };
}

function readReportStorageList<T = any>(key: string): T[] {
  try {
    const storageObj =
      typeof window !== 'undefined' ? window.localStorage : (globalThis as any).localStorage;
    const raw = storageObj ? storageObj.getItem(key) : null;
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function getUnifiedActiveRoster(branches: DetailedBranch[]) {
  const empDocs = readReportStorageList<any>('glf_pdf_strict_employees_master');
  const empFallback = empDocs.length > 0 ? empDocs : readReportStorageList<any>('glf_employees_cache');
  return mergeEmployeeDirectory(getStoredStaffProfiles(), empFallback, branches).filter(
    (emp) => emp.status !== 'RELIEVED (INACTIVE)' && emp.role !== 'admin'
  );
}

function normalizeTenDigitMobile(raw?: string): string {
  const digits = (raw || '').replace(/[^0-9]/g, '');
  return digits.length >= 10 ? digits.slice(-10) : '';
}

// ── 1. Customer Report Row ──
export interface CustomerReportRow {
  id: string;
  name: string;
  groupName: string;
  phone: string;
  branchName: string;
  status: string;
  registrationDate?: string;
  isToday?: boolean;
}

export function getCustomerReport(branchId?: string | null): CustomerReportRow[] {
  const todayStr = getTodayStr();
  const branches = getStoredBranches();
  const byKey = new Map<string, CustomerReportRow>();
  const idByPhone = new Map<string, string>();

  const registerCustomer = (cand: {
    id: string;
    name: string;
    groupName: string;
    phone: string;
    branchId?: string;
    branchName?: string;
    status: string;
    rawDate?: string;
  }) => {
    if (!matchesCollectionBranch(branchId, cand.branchId, cand.branchName, branches)) return;
    const cleanId = (cand.id || '').trim();
    const cleanPhone = (cand.phone || '').trim();
    const mob = normalizeTenDigitMobile(cleanPhone);
    const branchInfo = resolveCollectionBranch(cand.branchId, cand.branchName, branches);
    const cleanReg = (cand.rawDate || '').trim();
    const regYmd = cleanReg ? normalizeCollectionDateToYmd(cleanReg) : undefined;
    const rowKey = cleanId
      ? `id:${cleanId.toLowerCase()}`
      : mob
      ? `mob:${mob}`
      : `name:${branchInfo.branchId.toLowerCase()}:${(cand.name || '').trim().toLowerCase()}`;

    if (mob && idByPhone.has(mob)) {
      const existingKey = idByPhone.get(mob)!;
      if (byKey.has(existingKey)) return;
    }
    if (byKey.has(rowKey)) return;

    if (mob) idByPhone.set(mob, rowKey);
    byKey.set(rowKey, {
      id: cleanId || (mob ? `CUST-${mob.slice(-4)}` : 'CUST'),
      name: (cand.name || '').trim() || 'Borrower',
      groupName: (cand.groupName || '').trim() || 'General',
      phone: cleanPhone || '-',
      branchName: branchInfo.branchName,
      status: cand.status || 'Active',
      registrationDate: regYmd,
      isToday: Boolean(regYmd && regYmd === todayStr),
    });
  };

  for (const c of getMonitoredCustomers(null)) {
    if (!c) continue;
    registerCustomer({
      id: c.id,
      name: c.name,
      groupName: c.groupName || c.centerName || 'Group Loan',
      phone: c.phone,
      branchId: c.branchId,
      branchName: c.branchName,
      status: c.status || 'Active',
      rawDate: c.registrationDate,
    });
  }

  for (const rc of readReportStorageList<any>('glf_registered_customers_master')) {
    if (!rc) continue;
    registerCustomer({
      id: rc.id || rc.customerId || '',
      name: rc.name || rc.fullName || '',
      groupName: rc.groupName || rc.centerName || 'Registered Customer',
      phone: rc.phone || rc.primaryMobile || rc.mobile || '',
      branchId: rc.branchId,
      branchName: rc.branchName,
      status: rc.status || 'Active',
      rawDate: rc.registrationDate || rc.createdAt,
    });
  }

  try {
    for (const b of businessLoanService.getLoans()) {
      if (!b) continue;
      registerCustomer({
        id: b.id,
        name: b.customerName,
        groupName: b.businessName ? `Business: ${b.businessName}` : 'Business Loan',
        phone: b.primaryMobile || '',
        branchId: b.branchId,
        branchName: b.branchName,
        status: 'Active',
        rawDate: b.createdAt || b.disbursedAt,
      });
    }
  } catch {}

  try {
    for (const g of goldLoanService.getLoans()) {
      if (!g) continue;
      registerCustomer({
        id: g.id,
        name: g.customerName,
        groupName: `Gold Loan (${g.tamperProofPacketSerialNo || g.id})`,
        phone: g.customerMobile || '',
        branchId: g.branchId,
        branchName: g.branchName,
        status: g.status === 'REDEEMED_PACKET_RELEASED' ? 'Inactive' : 'Active',
        rawDate: g.createdAt || g.disbursedAt,
      });
    }
  } catch {}

  return Array.from(byKey.values());
}

// ── 2. Unified Daily Collection Report Engine (Group, Business & Gold Loans) ──
export type CollectionReportPeriodMode = 'month' | 'today' | 'yesterday' | 'date' | 'all';

export interface CollectionReportOptions {
  mode?: CollectionReportPeriodMode;
  month?: string; // YYYY-MM
  date?: string; // YYYY-MM-DD
  branchId?: string | null;
  groupFilter?: string;
  collectorFilter?: string;
  sortOrder?: 'asc' | 'desc';
}

export interface UnifiedCollectionReportRow {
  id: string;
  rawDate: string;
  dateDisplay: string;
  dayOfWeek: string;
  time: string;
  date: string;
  receiptNumber: string;
  loanId: string;
  loanVertical: 'Group Loan' | 'Business Loan' | 'Gold Loan';
  groupName: string;
  customerName: string;
  collectedBy: string;
  collectorId?: string;
  amount: number;
  expectedAmount: number;
  pendingAmount: number;
  paymentMode: string;
  branchId: string;
  branchName: string;
  status: string;
}

export type CollectionReportRow = UnifiedCollectionReportRow;

export interface DailyCollectionDaySummary {
  rawDate: string;
  dateDisplay: string;
  dayOfWeek: string;
  totalCollected: number;
  receiptCount: number;
  cashAmount: number;
  digitalAmount: number;
  groupsCovered: string[];
  collectorsActive: string[];
}

export interface GroupCollectionSummary {
  groupName: string;
  loanVertical: 'Group Loan' | 'Business Loan' | 'Gold Loan';
  branchName: string;
  receiptCount: number;
  totalCollected: number;
  collectors: string[];
  activeDays: number;
}

export interface CollectorCollectionSummary {
  collectorName: string;
  collectorId?: string;
  branchName: string;
  receiptCount: number;
  totalCollected: number;
  groupsHandled: string[];
  activeDays: number;
}

export interface DailyCollectionReportResult {
  rows: UnifiedCollectionReportRow[];
  dailySummaries: DailyCollectionDaySummary[];
  groupSummaries: GroupCollectionSummary[];
  collectorSummaries: CollectorCollectionSummary[];
  availableGroups: string[];
  availableCollectors: string[];
  recordedDates: string[];
  periodLabel: string;
  startDateLabel: string;
  endDateLabel: string;
  totals: {
    totalReceipts: number;
    totalCollected: number;
    todayCollected: number;
    recordedDays: number;
    cashCollected: number;
    digitalCollected: number;
    activeGroupsCount: number;
    activeCollectorsCount: number;
  };
}

export function normalizeCollectionDateToYmd(rawDate?: string): string {
  const clean = (rawDate || '').trim();
  if (!clean) return getTodayStr();
  const lower = clean.toLowerCase();
  if (lower === 'today') return getTodayStr();
  if (lower === 'yesterday') return getYesterdayStr();
  if (lower === 'tomorrow') return getTomorrowStr();

  const ymdPrefix = clean.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (ymdPrefix) {
    const candidate = `${ymdPrefix[1]}-${ymdPrefix[2]}-${ymdPrefix[3]}`;
    if (parseLocalYmd(candidate)) return candidate;
  }

  // Indian D/M/YYYY or DD/MM/YYYY (optionally with ", hh:mm:ss am/pm")
  const dmyMatch = clean.match(/^(\d{1,2})[\/-](\d{1,2})[\/-](\d{4})/);
  if (dmyMatch) {
    const dd = dmyMatch[1].padStart(2, '0');
    const mm = dmyMatch[2].padStart(2, '0');
    const yyyy = dmyMatch[3];
    const candidate = `${yyyy}-${mm}-${dd}`;
    if (parseLocalYmd(candidate)) return candidate;
  }

  // Named month e.g. "08 Dec 2026"
  const namedMatch = clean.match(/^(\d{1,2})\s+([A-Za-z]{3,})\s+(\d{4})/);
  if (namedMatch) {
    const dd = namedMatch[1].padStart(2, '0');
    const monToken = namedMatch[2].slice(0, 3).toLowerCase();
    const monIdx = SHORT_MONTHS.findIndex((m) => m.toLowerCase() === monToken);
    if (monIdx >= 0) {
      const mm = String(monIdx + 1).padStart(2, '0');
      const candidate = `${namedMatch[3]}-${mm}-${dd}`;
      if (parseLocalYmd(candidate)) return candidate;
    }
  }

  const parsed = new Date(clean);
  if (!Number.isNaN(parsed.getTime())) {
    return `${parsed.getFullYear()}-${String(parsed.getMonth() + 1).padStart(2, '0')}-${String(parsed.getDate()).padStart(2, '0')}`;
  }
  return getTodayStr();
}

export function extractCollectionTimeLabel(rawDate?: string, explicitTime?: string): string {
  const t = (explicitTime || '').trim();
  if (t && t !== '—' && t !== '-') return t;
  const src = (rawDate || '').trim();
  const timeMatch = src.match(/(\d{1,2}:\d{2})(?::\d{2})?\s*(am|pm)?/i);
  if (timeMatch) {
    const hm = timeMatch[1];
    const mer = timeMatch[2] ? ` ${timeMatch[2].toUpperCase()}` : '';
    return `${hm}${mer}`;
  }
  return '—';
}

export function isDigitalPaymentMode(mode?: string): boolean {
  return /upi|neft|imps|rtgs|bank|online|gpay|phonepe|paytm|card/i.test(mode || '');
}

function formatCollectionStatusLabel(raw?: string): string {
  const s = (raw || '').trim().toLowerCase();
  if (s === 'collected') return 'Collected';
  if (s === 'partial') return 'Partial';
  if (s === 'advance') return 'Advance';
  if (s === 'nc') return 'NC';
  if (s === 'pending') return 'Pending';
  if (s === 'delayed') return 'Delayed';
  if (s === 'settled') return 'Settled';
  return raw ? raw.charAt(0).toUpperCase() + raw.slice(1) : 'Collected';
}

function resolveCollectionBranch(
  recBranchId: string | undefined,
  recBranchName: string | undefined,
  branches: ReturnType<typeof getStoredBranches>
): { branchId: string; branchName: string } {
  const rId = (recBranchId || '').trim().toLowerCase();
  const rName = (recBranchName || '').trim().toLowerCase();
  const match = branches.find(
    (b) =>
      (rId && (b.id.toLowerCase() === rId || b.code.toLowerCase() === rId)) ||
      (rName && b.name.toLowerCase() === rName)
  );
  if (match) return { branchId: match.id, branchName: match.name };
  return {
    branchId: recBranchId || 'BR-01',
    branchName: recBranchName || recBranchId || 'Main Branch',
  };
}

function matchesCollectionBranch(
  branchIdFilter: string | null | undefined,
  recBranchId: string | undefined,
  recBranchName: string | undefined,
  branches: ReturnType<typeof getStoredBranches>
): boolean {
  if (!branchIdFilter || branchIdFilter === 'all') return true;
  const f = branchIdFilter.trim().toLowerCase();
  const resolved = resolveCollectionBranch(recBranchId, recBranchName, branches);
  const rId = (resolved.branchId || '').trim().toLowerCase();
  const rName = (resolved.branchName || '').trim().toLowerCase();
  if (rId === f || rName === f) return true;

  const targetBranch = branches.find(
    (b) => b.id.toLowerCase() === f || b.code.toLowerCase() === f || b.name.toLowerCase() === f
  );
  if (targetBranch) {
    if (
      rId === targetBranch.id.toLowerCase() ||
      rId === targetBranch.code.toLowerCase() ||
      rName === targetBranch.name.toLowerCase()
    ) {
      return true;
    }
  }
  if (f === 'br-01' && (rId === 'b1' || rName.includes('anna nagar'))) return true;
  return false;
}

function collectionTimeSortScore(timeLabel: string): number {
  const parsed = parsePunchHourMinute(undefined, timeLabel);
  if (!parsed) return Number.MAX_SAFE_INTEGER;
  return parsed.hour * 60 + parsed.minute;
}

/**
 * Strictly read-only unified Collection Report aggregator covering Group Loans,
 * Business Loans, and Gold Loans with daily totals, group names, and collector attribution.
 */
export function getDailyCollectionReport(
  options: CollectionReportOptions = {}
): DailyCollectionReportResult {
  const todayStr = getTodayStr();
  const mode: CollectionReportPeriodMode = options.mode ?? 'month';
  const sortOrder: 'asc' | 'desc' = options.sortOrder ?? 'asc';
  const monthStr =
    options.month && /^\d{4}-\d{2}$/.test(options.month) ? options.month : todayStr.slice(0, 7);

  const branches = getStoredBranches();
  const groups = getBranchCollectionGroups(null);
  const customers = getMonitoredCustomers(null);

  const groupNameById = new Map<string, string>();
  groups.forEach((g) => {
    if (g?.id && g?.name) groupNameById.set(g.id.trim().toLowerCase(), g.name);
  });

  const customerById = new Map<string, string>();
  customers.forEach((c) => {
    if (c?.id && c?.groupName) customerById.set(c.id.trim().toLowerCase(), c.groupName);
  });

  const allRows: UnifiedCollectionReportRow[] = [];
  const seenReceipts = new Set<string>();

  const registerRow = (row: UnifiedCollectionReportRow, dedupKey: string) => {
    const cleanReceipt = (row.receiptNumber || '').trim().toLowerCase();
    const receiptKey =
      cleanReceipt && cleanReceipt !== 'pending' && cleanReceipt !== '-'
        ? `rcpt:${cleanReceipt}`
        : dedupKey;
    if (seenReceipts.has(receiptKey)) return;
    seenReceipts.add(receiptKey);
    allRows.push(row);
  };

  // 1. Group Loan Collections (glf_monitored_collections_master)
  const monitoredCols = getMonitoredCollections(null, 'all');
  for (const col of monitoredCols) {
    if (!col || !matchesCollectionBranch(options.branchId, col.branchId, col.branchName, branches)) {
      continue;
    }
    const rawDate = normalizeCollectionDateToYmd(col.date);
    const { dateDisplay, dayOfWeek } = formatAttendanceDateDisplay(rawDate);
    const branchInfo = resolveCollectionBranch(col.branchId, col.branchName, branches);
    const resolvedGroup =
      (col.groupName || '').trim() ||
      (col.groupId ? groupNameById.get(col.groupId.trim().toLowerCase()) : undefined) ||
      (col.customerId ? customerById.get(col.customerId.trim().toLowerCase()) : undefined) ||
      (col.areaRoute || '').trim() ||
      'General Group';

    registerRow(
      {
        id: col.id,
        rawDate,
        dateDisplay,
        dayOfWeek,
        time: extractCollectionTimeLabel(col.date, col.time),
        date: dateDisplay,
        receiptNumber: col.receiptNumber || '-',
        loanId: col.loanId || '-',
        loanVertical: 'Group Loan',
        groupName: resolvedGroup,
        customerName: col.customerName || 'Customer',
        collectedBy: (col.agentName || '').trim() || 'Branch Staff',
        collectorId: col.agentId,
        amount: Number(col.collectedAmount) || 0,
        expectedAmount: Number(col.expectedAmount) || 0,
        pendingAmount: Number(col.pendingAmount) || 0,
        paymentMode: col.paymentMode || 'Cash',
        branchId: branchInfo.branchId,
        branchName: branchInfo.branchName,
        status: formatCollectionStatusLabel(col.status),
      },
      `gl:${col.id}`
    );
  }

  // 2. Business Loan Repayments
  let bizLoans: ReturnType<typeof businessLoanService.getLoans> = [];
  try {
    bizLoans = businessLoanService.getLoans();
  } catch {}
  for (const loan of bizLoans) {
    if (!loan || !matchesCollectionBranch(options.branchId, loan.branchId, loan.branchName, branches)) {
      continue;
    }
    const branchInfo = resolveCollectionBranch(loan.branchId, loan.branchName, branches);
    const groupLabel = loan.businessName
      ? `Business: ${loan.businessName}`
      : 'Business Loan';
    for (const rec of loan.collections || []) {
      const rawDate = normalizeCollectionDateToYmd(rec.collectionDate);
      const { dateDisplay, dayOfWeek } = formatAttendanceDateDisplay(rawDate);
      registerRow(
        {
          id: rec.id || `BL-${loan.id}-${rec.receiptNo}`,
          rawDate,
          dateDisplay,
          dayOfWeek,
          time: extractCollectionTimeLabel(rec.collectionDate),
          date: dateDisplay,
          receiptNumber: rec.receiptNo || '-',
          loanId: rec.loanId || loan.id,
          loanVertical: 'Business Loan',
          groupName: groupLabel,
          customerName: loan.customerName || 'Business Borrower',
          collectedBy:
            (rec.collectedByCroName || loan.originatingCroName || '').trim() || 'Branch CRO',
          collectorId: rec.collectedByCroId || loan.originatingCroId,
          amount: Number(rec.amountPaid) || 0,
          expectedAmount: Number(loan.exactEmiPerPeriod) || 0,
          pendingAmount: 0,
          paymentMode: rec.paymentMode || 'CASH',
          branchId: branchInfo.branchId,
          branchName: branchInfo.branchName,
          status: rec.collectionType === 'ADVANCE' ? 'Advance' : 'Collected',
        },
        `bl:${loan.id}:${rec.id || rec.receiptNo}`
      );
    }
  }

  // 3. Gold Loan Interest Payments & Redemptions
  let goldLoans: ReturnType<typeof goldLoanService.getLoans> = [];
  try {
    goldLoans = goldLoanService.getLoans();
  } catch {}
  for (const loan of goldLoans) {
    if (!loan || !matchesCollectionBranch(options.branchId, loan.branchId, loan.branchName, branches)) {
      continue;
    }
    const branchInfo = resolveCollectionBranch(loan.branchId, loan.branchName, branches);
    const groupLabel = `Gold Loan (${loan.tamperProofPacketSerialNo || loan.id})`;

    for (const pay of loan.interestPayments || []) {
      const rawDate = normalizeCollectionDateToYmd(pay.paymentDate);
      const { dateDisplay, dayOfWeek } = formatAttendanceDateDisplay(rawDate);
      registerRow(
        {
          id: pay.id || `GL-INT-${loan.id}-${pay.receiptNo}`,
          rawDate,
          dateDisplay,
          dayOfWeek,
          time: extractCollectionTimeLabel(pay.paymentDate),
          date: dateDisplay,
          receiptNumber: pay.receiptNo || '-',
          loanId: loan.id,
          loanVertical: 'Gold Loan',
          groupName: groupLabel,
          customerName: loan.customerName || 'Gold Borrower',
          collectedBy: (pay.collectedBy || '').trim() || 'Branch Vault Officer',
          amount: Number(pay.interestAmountPaid) || 0,
          expectedAmount: Number(loan.monthlyInterestAmount) || 0,
          pendingAmount: 0,
          paymentMode: pay.paymentMode || 'CASH',
          branchId: branchInfo.branchId,
          branchName: branchInfo.branchName,
          status: 'Collected',
        },
        `gl-int:${loan.id}:${pay.id || pay.receiptNo}`
      );
    }

    if (loan.redemption) {
      const redm = loan.redemption;
      const redmAmount =
        Number(redm.totalSettledAmount) ||
        (Number(redm.totalPrincipalPaid) || 0) + (Number(redm.exactDayAccruedInterestPaid) || 0);
      if (redmAmount > 0) {
        const rawDate = normalizeCollectionDateToYmd(redm.redemptionDate);
        const { dateDisplay, dayOfWeek } = formatAttendanceDateDisplay(rawDate);
        registerRow(
          {
            id: `GL-REDM-${loan.id}-${redm.receiptNo}`,
            rawDate,
            dateDisplay,
            dayOfWeek,
            time: extractCollectionTimeLabel(redm.redemptionDate),
            date: dateDisplay,
            receiptNumber: redm.receiptNo || '-',
            loanId: loan.id,
            loanVertical: 'Gold Loan',
            groupName: groupLabel,
            customerName: loan.customerName || 'Gold Borrower',
            collectedBy: (redm.releasedByBranchManager || '').trim() || 'Branch Manager',
            amount: redmAmount,
            expectedAmount: redmAmount,
            pendingAmount: 0,
            paymentMode: 'Redemption Settlement',
            branchId: branchInfo.branchId,
            branchName: branchInfo.branchName,
            status: 'Settled',
          },
          `gl-redm:${loan.id}:${redm.receiptNo}`
        );
      }
    }
  }

  // Always compute live Today's Collection across all branch records
  const todayCollected = allRows.reduce(
    (sum, r) => (r.rawDate === todayStr ? sum + r.amount : sum),
    0
  );

  // Period metadata & date scoping
  let periodLabel = '';
  let startDateLabel = '';
  let endDateLabel = '';

  const yesterdayStr = getYesterdayStr();
  const targetSpecificDate =
    options.date && parseLocalYmd(options.date) ? options.date : todayStr;

  const periodScopedRows = allRows.filter((r) => {
    if (mode === 'today') return r.rawDate === todayStr;
    if (mode === 'yesterday') return r.rawDate === yesterdayStr;
    if (mode === 'date') return r.rawDate === targetSpecificDate;
    if (mode === 'month') return r.rawDate.startsWith(`${monthStr}-`);
    return true;
  });

  if (mode === 'today') {
    const disp = formatAttendanceDateDisplay(todayStr).dateDisplay;
    periodLabel = `Today (${disp})`;
    startDateLabel = disp;
    endDateLabel = disp;
  } else if (mode === 'yesterday') {
    const disp = formatAttendanceDateDisplay(yesterdayStr).dateDisplay;
    periodLabel = `Yesterday (${disp})`;
    startDateLabel = disp;
    endDateLabel = disp;
  } else if (mode === 'date') {
    const disp = formatAttendanceDateDisplay(targetSpecificDate).dateDisplay;
    periodLabel = disp;
    startDateLabel = disp;
    endDateLabel = disp;
  } else if (mode === 'month') {
    const bounds = getMonthBounds(monthStr);
    periodLabel = bounds.monthLabel;
    startDateLabel = bounds.startDateLabel;
    endDateLabel = bounds.endDateLabel;
  } else {
    periodLabel = 'All-Time Ledger';
    const sortedAllDates = Array.from(new Set(periodScopedRows.map((r) => r.rawDate))).sort((a, b) =>
      a.localeCompare(b)
    );
    if (sortedAllDates.length > 0) {
      startDateLabel = formatAttendanceDateDisplay(sortedAllDates[0]).dateDisplay;
      endDateLabel = formatAttendanceDateDisplay(
        sortedAllDates[sortedAllDates.length - 1]
      ).dateDisplay;
    } else {
      startDateLabel = '';
      endDateLabel = '';
    }
  }

  const availableGroups = Array.from(
    new Set(periodScopedRows.map((r) => r.groupName).filter(Boolean))
  ).sort((a, b) => a.localeCompare(b));

  const availableCollectors = Array.from(
    new Set(periodScopedRows.map((r) => r.collectedBy).filter(Boolean))
  ).sort((a, b) => a.localeCompare(b));

  const gFilter = (options.groupFilter || '').trim();
  const cFilter = (options.collectorFilter || '').trim();

  const filteredRows = periodScopedRows.filter((r) => {
    if (gFilter && gFilter !== 'all' && r.groupName !== gFilter) return false;
    if (cFilter && cFilter !== 'all' && r.collectedBy !== cFilter) return false;
    return true;
  });

  const rows = [...filteredRows].sort((a, b) => {
    const dateDiff =
      sortOrder === 'asc'
        ? a.rawDate.localeCompare(b.rawDate)
        : b.rawDate.localeCompare(a.rawDate);
    if (dateDiff !== 0) return dateDiff;
    const tDiff = collectionTimeSortScore(a.time) - collectionTimeSortScore(b.time);
    if (tDiff !== 0) return tDiff;
    return a.customerName.localeCompare(b.customerName);
  });

  const recordedDates = Array.from(new Set(rows.map((r) => r.rawDate))).sort((a, b) =>
    a.localeCompare(b)
  );

  // Build daily summaries ordered matching sortOrder
  const dayMap = new Map<
    string,
    {
      rawDate: string;
      dateDisplay: string;
      dayOfWeek: string;
      totalCollected: number;
      receiptCount: number;
      cashAmount: number;
      digitalAmount: number;
      groupsSet: Set<string>;
      collectorsSet: Set<string>;
    }
  >();

  // Build group & collector summaries
  const groupMap = new Map<
    string,
    {
      groupName: string;
      loanVertical: 'Group Loan' | 'Business Loan' | 'Gold Loan';
      branchName: string;
      receiptCount: number;
      totalCollected: number;
      collectorsSet: Set<string>;
      daysSet: Set<string>;
    }
  >();

  const collectorMap = new Map<
    string,
    {
      collectorName: string;
      collectorId?: string;
      branchName: string;
      receiptCount: number;
      totalCollected: number;
      groupsSet: Set<string>;
      daysSet: Set<string>;
    }
  >();

  let totalCollected = 0;
  let cashCollected = 0;
  let digitalCollected = 0;

  for (const r of rows) {
    totalCollected += r.amount;
    const isDigital = isDigitalPaymentMode(r.paymentMode);
    if (isDigital) digitalCollected += r.amount;
    else cashCollected += r.amount;

    let dEntry = dayMap.get(r.rawDate);
    if (!dEntry) {
      dEntry = {
        rawDate: r.rawDate,
        dateDisplay: r.dateDisplay,
        dayOfWeek: r.dayOfWeek,
        totalCollected: 0,
        receiptCount: 0,
        cashAmount: 0,
        digitalAmount: 0,
        groupsSet: new Set<string>(),
        collectorsSet: new Set<string>(),
      };
      dayMap.set(r.rawDate, dEntry);
    }
    dEntry.totalCollected += r.amount;
    dEntry.receiptCount++;
    if (isDigital) dEntry.digitalAmount += r.amount;
    else dEntry.cashAmount += r.amount;
    dEntry.groupsSet.add(r.groupName);
    dEntry.collectorsSet.add(r.collectedBy);

    const gKey = `${r.groupName.toLowerCase()}__${r.loanVertical}__${r.branchName.toLowerCase()}`;
    let gEntry = groupMap.get(gKey);
    if (!gEntry) {
      gEntry = {
        groupName: r.groupName,
        loanVertical: r.loanVertical,
        branchName: r.branchName,
        receiptCount: 0,
        totalCollected: 0,
        collectorsSet: new Set<string>(),
        daysSet: new Set<string>(),
      };
      groupMap.set(gKey, gEntry);
    }
    gEntry.receiptCount++;
    gEntry.totalCollected += r.amount;
    gEntry.collectorsSet.add(r.collectedBy);
    gEntry.daysSet.add(r.rawDate);

    const cKey = `${r.collectedBy.toLowerCase()}__${r.branchName.toLowerCase()}`;
    let cEntry = collectorMap.get(cKey);
    if (!cEntry) {
      cEntry = {
        collectorName: r.collectedBy,
        collectorId: r.collectorId,
        branchName: r.branchName,
        receiptCount: 0,
        totalCollected: 0,
        groupsSet: new Set<string>(),
        daysSet: new Set<string>(),
      };
      collectorMap.set(cKey, cEntry);
    }
    if (!cEntry.collectorId && r.collectorId) cEntry.collectorId = r.collectorId;
    cEntry.receiptCount++;
    cEntry.totalCollected += r.amount;
    cEntry.groupsSet.add(r.groupName);
    cEntry.daysSet.add(r.rawDate);
  }

  const dailySummaries: DailyCollectionDaySummary[] = Array.from(dayMap.values())
    .sort((a, b) =>
      sortOrder === 'asc'
        ? a.rawDate.localeCompare(b.rawDate)
        : b.rawDate.localeCompare(a.rawDate)
    )
    .map((d) => ({
      rawDate: d.rawDate,
      dateDisplay: d.dateDisplay,
      dayOfWeek: d.dayOfWeek,
      totalCollected: d.totalCollected,
      receiptCount: d.receiptCount,
      cashAmount: d.cashAmount,
      digitalAmount: d.digitalAmount,
      groupsCovered: Array.from(d.groupsSet).sort((a, b) => a.localeCompare(b)),
      collectorsActive: Array.from(d.collectorsSet).sort((a, b) => a.localeCompare(b)),
    }));

  const groupSummaries: GroupCollectionSummary[] = Array.from(groupMap.values())
    .sort((a, b) => {
      if (b.totalCollected !== a.totalCollected) return b.totalCollected - a.totalCollected;
      return a.groupName.localeCompare(b.groupName);
    })
    .map((g) => ({
      groupName: g.groupName,
      loanVertical: g.loanVertical,
      branchName: g.branchName,
      receiptCount: g.receiptCount,
      totalCollected: g.totalCollected,
      collectors: Array.from(g.collectorsSet).sort((a, b) => a.localeCompare(b)),
      activeDays: g.daysSet.size,
    }));

  const collectorSummaries: CollectorCollectionSummary[] = Array.from(collectorMap.values())
    .sort((a, b) => {
      if (b.totalCollected !== a.totalCollected) return b.totalCollected - a.totalCollected;
      return a.collectorName.localeCompare(b.collectorName);
    })
    .map((c) => ({
      collectorName: c.collectorName,
      collectorId: c.collectorId,
      branchName: c.branchName,
      receiptCount: c.receiptCount,
      totalCollected: c.totalCollected,
      groupsHandled: Array.from(c.groupsSet).sort((a, b) => a.localeCompare(b)),
      activeDays: c.daysSet.size,
    }));

  return {
    rows,
    dailySummaries,
    groupSummaries,
    collectorSummaries,
    availableGroups,
    availableCollectors,
    recordedDates,
    periodLabel,
    startDateLabel,
    endDateLabel,
    totals: {
      totalReceipts: rows.length,
      totalCollected,
      todayCollected,
      recordedDays: dailySummaries.length,
      cashCollected,
      digitalCollected,
      activeGroupsCount: new Set(rows.map((r) => r.groupName)).size,
      activeCollectorsCount: new Set(rows.map((r) => r.collectedBy)).size,
    },
  };
}

export function getCollectionReport(branchId?: string | null): CollectionReportRow[] {
  return getDailyCollectionReport({
    mode: 'all',
    branchId,
    sortOrder: 'asc',
  }).rows;
}

// ── 3. Daily Operational Report Types & Compatibility Alias ──

export type DailyOperationalCategory = 'collection' | 'loan' | 'pending' | 'fd' | 'closing';
export type DailyOperationalPeriodMode = 'month' | 'today' | 'yesterday' | 'date' | 'all';

export interface DailyOperationalReportOptions {
  mode?: DailyOperationalPeriodMode;
  month?: string; // YYYY-MM
  date?: string; // YYYY-MM-DD
  branchId?: string | null;
  categoryFilter?: 'all' | DailyOperationalCategory;
  sortOrder?: 'asc' | 'desc';
}

export interface DailyOperationalReportRow {
  id: string;
  rawDate: string;
  dateDisplay: string;
  dayOfWeek: string;
  time: string;
  category: DailyOperationalCategory;
  activityType: string;
  reference: string;
  party: string;
  subDetail: string;
  amount: number;
  handledBy: string;
  branchId: string;
  branchName: string;
  status: string;
  loanCustomerType?: 'New Customer' | 'Renewal (Old Customer)';
}

export interface DailyOperationalDaySummary {
  rawDate: string;
  dateDisplay: string;
  dayOfWeek: string;
  collectionsAmount: number;
  collectionsCount: number;
  disbursedAmount: number;
  disbursedCount: number;
  pendingAmount: number;
  pendingCount: number;
  fdAmount: number;
  fdCount: number;
  closingsCount: number;
  totalEvents: number;
}

export interface DailyOperationalReportResult {
  rows: DailyOperationalReportRow[];
  dailySummaries: DailyOperationalDaySummary[];
  recordedDates: string[];
  periodLabel: string;
  startDateLabel: string;
  endDateLabel: string;
  totals: {
    totalEvents: number;
    recordedDays: number;
    collectionsAmount: number;
    collectionsCount: number;
    disbursedAmount: number;
    disbursedCount: number;
    pendingAmount: number;
    pendingCount: number;
    fdAmount: number;
    fdCount: number;
    closingsCount: number;
  };
}

export type DailyReportRow = DailyOperationalReportRow;

// ── 3B. Chronological Attendance Report Engine (Date-Wise Register & Month-End Summary) ──

export type DailyAttendancePeriodMode = 'month' | 'today' | 'yesterday' | 'date';

export interface DailyAttendanceReportOptions {
  mode?: DailyAttendancePeriodMode;
  month?: string; // YYYY-MM
  date?: string; // YYYY-MM-DD
  branchId?: string | null;
  sortOrder?: 'asc' | 'desc';
}

export interface DailyAttendanceReportRow {
  id: string;
  rawDate: string;
  dateDisplay: string;
  dayOfWeek: string;
  employeeId: string;
  employeeName: string;
  role: string;
  branchId: string;
  branchName: string;
  loginTime: string;
  logoutTime: string;
  status: 'Present' | 'Absent (Late Punch)' | 'Absent';
  baseStatus: 'Present' | 'Absent';
  isLatePunch: boolean;
  gpsLocation: string;
  punchTimeISO?: string;
}

export interface DailyAttendanceEmployeeSummary {
  employeeId: string;
  employeeName: string;
  role: string;
  branchName: string;
  presentDays: number;
  lateAbsentDays: number;
  unpunchedAbsentDays: number;
  absentDays: number;
  totalRecordedDays: number;
  attendanceRate: number;
  presentDates: string[];
}

export interface DailyAttendanceReportResult {
  rows: DailyAttendanceReportRow[];
  recordedDates: string[];
  employeeSummary: DailyAttendanceEmployeeSummary[];
  periodLabel: string;
  startDateLabel: string;
  endDateLabel: string;
  totals: {
    totalRows: number;
    recordedDays: number;
    presentCount: number;
    lateAbsentCount: number;
    unpunchedAbsentCount: number;
    totalAbsentCount: number;
  };
}

interface BorrowerLoanTimelineEntry {
  loanId: string;
  rawDate: string;
}

interface BorrowerRenewalIndex {
  loansByKey: Map<string, BorrowerLoanTimelineEntry[]>;
  customersById: Map<string, ReturnType<typeof getMonitoredCustomers>[number]>;
  customersByMobile: Map<string, ReturnType<typeof getMonitoredCustomers>[number]>;
}

const RENEWAL_HINT_REGEX = /renew|re-?loan|top-?up|cycle\s*[2-9]/i;

function extractBorrowerIdentityKeys(params: {
  customerId?: string;
  phone?: string;
  aadhaar?: string;
  customerName?: string;
  branchId?: string;
}): string[] {
  const keys: string[] = [];
  const cleanCid = (params.customerId || '').trim().toLowerCase();
  if (cleanCid) keys.push(`id:${cleanCid}`);

  const mob = normalizeTenDigitMobile(params.phone);
  if (mob) keys.push(`mob:${mob}`);

  const aadhaarDigits = (params.aadhaar || '').replace(/[^0-9]/g, '');
  if (aadhaarDigits.length === 12) keys.push(`aadhaar:${aadhaarDigits}`);

  if (keys.length === 0) {
    const cleanName = (params.customerName || '').trim().toLowerCase();
    const cleanBranch = (params.branchId || '').trim().toLowerCase();
    if (cleanName) keys.push(`name:${cleanBranch}:${cleanName}`);
  }
  return keys;
}

function buildBorrowerRenewalIndex(branches: DetailedBranch[]): BorrowerRenewalIndex {
  const loansByKey = new Map<string, BorrowerLoanTimelineEntry[]>();
  const customersById = new Map<string, ReturnType<typeof getMonitoredCustomers>[number]>();
  const customersByMobile = new Map<string, ReturnType<typeof getMonitoredCustomers>[number]>();

  for (const c of getMonitoredCustomers(null)) {
    if (!c) continue;
    if (c.id) customersById.set(c.id.trim().toLowerCase(), c);
    const mob = normalizeTenDigitMobile(c.phone);
    if (mob && !customersByMobile.has(mob)) customersByMobile.set(mob, c);
  }

  const registerLoan = (keys: string[], loanId: string, rawDate: string) => {
    for (const k of keys) {
      let arr = loansByKey.get(k);
      if (!arr) {
        arr = [];
        loansByKey.set(k, arr);
      }
      arr.push({ loanId, rawDate });
    }
  };

  for (const l of getMonitoredLoans(null)) {
    if (!l) continue;
    const rawLoanDate = (l.startDate || '').trim();
    if (!rawLoanDate) continue;
    const rawDate = normalizeCollectionDateToYmd(rawLoanDate);
    const branchInfo = resolveCollectionBranch(l.branchId, l.branchName, branches);
    const cust = l.customerId
      ? customersById.get(l.customerId.trim().toLowerCase())
      : undefined;
    const keys = extractBorrowerIdentityKeys({
      customerId: l.customerId,
      phone: cust?.phone,
      aadhaar: cust?.aadhaarNumber,
      customerName: l.customerName,
      branchId: branchInfo.branchId,
    });
    registerLoan(keys, l.id, rawDate);
  }

  try {
    for (const g of goldLoanService.getLoans()) {
      if (!g) continue;
      const rawLoanDate = (g.disbursedAt || g.createdAt || '').trim();
      if (!rawLoanDate) continue;
      const rawDate = normalizeCollectionDateToYmd(rawLoanDate);
      const branchInfo = resolveCollectionBranch(g.branchId, g.branchName, branches);
      const keys = extractBorrowerIdentityKeys({
        phone: g.customerMobile,
        aadhaar: g.aadhaarNumber,
        customerName: g.customerName,
        branchId: branchInfo.branchId,
      });
      registerLoan(keys, g.id, rawDate);
    }
  } catch {}

  try {
    for (const b of businessLoanService.getLoans()) {
      if (!b) continue;
      const rawLoanDate = (b.disbursedAt || b.createdAt || '').trim();
      if (!rawLoanDate) continue;
      const rawDate = normalizeCollectionDateToYmd(rawLoanDate);
      const branchInfo = resolveCollectionBranch(b.branchId, b.branchName, branches);
      const keys = extractBorrowerIdentityKeys({
        phone: b.primaryMobile,
        aadhaar: b.aadhaarNumber,
        customerName: b.customerName,
        branchId: branchInfo.branchId,
      });
      registerLoan(keys, b.id, rawDate);
    }
  } catch {}

  loansByKey.forEach((arr) => {
    arr.sort((a, b) => {
      const dateCmp = a.rawDate.localeCompare(b.rawDate);
      return dateCmp !== 0 ? dateCmp : a.loanId.localeCompare(b.loanId);
    });
  });

  return { loansByKey, customersById, customersByMobile };
}

function classifyLoanIsRenewal(
  index: BorrowerRenewalIndex,
  params: {
    loanId: string;
    rawDate: string;
    planName?: string;
    status?: string;
    customerId?: string;
    phone?: string;
    aadhaar?: string;
    customerName?: string;
    branchId?: string;
  }
): boolean {
  if (
    RENEWAL_HINT_REGEX.test(params.planName || '') ||
    RENEWAL_HINT_REGEX.test(params.status || '') ||
    RENEWAL_HINT_REGEX.test(params.loanId || '')
  ) {
    return true;
  }

  const keys = extractBorrowerIdentityKeys(params);
  for (const k of keys) {
    const timeline = index.loansByKey.get(k);
    if (!timeline) continue;
    const hasPrior = timeline.some(
      (other) =>
        other.loanId !== params.loanId &&
        (other.rawDate < params.rawDate ||
          (other.rawDate === params.rawDate && other.loanId < params.loanId))
    );
    if (hasPrior) return true;
  }

  const cust =
    (params.customerId && index.customersById.get(params.customerId.trim().toLowerCase())) ||
    (normalizeTenDigitMobile(params.phone) &&
      index.customersByMobile.get(normalizeTenDigitMobile(params.phone))) ||
    undefined;

  if (cust) {
    if (cust.activeLoanId && cust.activeLoanId.trim() !== '' && cust.activeLoanId !== params.loanId) {
      return true;
    }
    if (
      Array.isArray(cust.history) &&
      cust.history.some((h) => {
        const rawHistDate = (h?.date || '').trim();
        if (!rawHistDate) return false;
        const histYmd = normalizeCollectionDateToYmd(rawHistDate);
        return histYmd < params.rawDate && /loan|disburs/i.test(`${h.event || ''} ${h.remarks || ''}`);
      })
    ) {
      return true;
    }
  }

  return false;
}

function categorySortRank(cat: DailyOperationalCategory): number {
  if (cat === 'collection') return 0;
  if (cat === 'loan') return 1;
  if (cat === 'fd') return 2;
  if (cat === 'pending') return 3;
  return 4;
}

/**
 * Strictly read-only Daily Operational Report aggregator.
 * Covers Collections, Pending/NC Collections, Loan Disbursements (Group/Gold/Business,
 * tagged New Customer vs Renewal Old Customer), Fixed Deposits, Daily Closings, and EOD Cash Settlements.
 * Strictly excludes all Attendance logs (Attendance belongs exclusively to Attendance Report).
 */
export function getDailyOperationalReport(
  options: DailyOperationalReportOptions = {}
): DailyOperationalReportResult {
  const todayStr = getTodayStr();
  const yesterdayStr = getYesterdayStr();
  const mode: DailyOperationalPeriodMode = options.mode ?? 'month';
  const sortOrder: 'asc' | 'desc' = options.sortOrder ?? 'asc';
  const monthStr =
    options.month && /^\d{4}-\d{2}$/.test(options.month) ? options.month : todayStr.slice(0, 7);
  const branches = getStoredBranches();
  const renewalIndex = buildBorrowerRenewalIndex(branches);
  const allRows: DailyOperationalReportRow[] = [];

  // 1. Collections & Pending/NC Collections (Group, Business & Gold Loans)
  const colRows = getDailyCollectionReport({
    mode: 'all',
    branchId: options.branchId,
    sortOrder: 'asc',
  }).rows;

  for (const r of colRows) {
    const st = (r.status || '').toLowerCase();
    if (r.amount > 0) {
      allRows.push({
        id: `DR-COL-${r.id}`,
        rawDate: r.rawDate,
        dateDisplay: r.dateDisplay,
        dayOfWeek: r.dayOfWeek,
        time: r.time || '—',
        category: 'collection',
        activityType: `${r.loanVertical} Collection`,
        reference: r.receiptNumber && r.receiptNumber !== '-' ? r.receiptNumber : r.loanId,
        party: r.customerName,
        subDetail: `${r.groupName} • ${r.paymentMode}`,
        amount: r.amount,
        handledBy: r.collectedBy,
        branchId: r.branchId,
        branchName: r.branchName,
        status: r.status,
      });
    }

    if (
      st !== 'collected' &&
      st !== 'advance' &&
      st !== 'settled' &&
      (r.pendingAmount > 0 || st === 'nc' || st === 'pending' || st === 'partial' || st === 'delayed')
    ) {
      const pendingAmt =
        r.pendingAmount > 0
          ? r.pendingAmount
          : Math.max(0, (Number(r.expectedAmount) || 0) - (Number(r.amount) || 0)) ||
            (Number(r.expectedAmount) || 0);
      allRows.push({
        id: `DR-PND-${r.id}`,
        rawDate: r.rawDate,
        dateDisplay: r.dateDisplay,
        dayOfWeek: r.dayOfWeek,
        time: r.time || '—',
        category: 'pending',
        activityType: 'Pending Collection',
        reference: r.loanId && r.loanId !== '-' ? r.loanId : r.id,
        party: r.customerName,
        subDetail: `${r.groupName} • Overdue / Pending`,
        amount: pendingAmt,
        handledBy: r.collectedBy,
        branchId: r.branchId,
        branchName: r.branchName,
        status: r.status || 'Pending',
      });
    }
  }

  // 2A. Group Loan Disbursements
  for (const l of getMonitoredLoans(null)) {
    if (!l || !matchesCollectionBranch(options.branchId, l.branchId, l.branchName, branches)) {
      continue;
    }
    const rawLoanDate = (l.startDate || '').trim();
    if (!rawLoanDate) continue;
    const rawDate = normalizeCollectionDateToYmd(rawLoanDate);
    const { dateDisplay, dayOfWeek } = formatAttendanceDateDisplay(rawDate);
    const branchInfo = resolveCollectionBranch(l.branchId, l.branchName, branches);
    const cust = l.customerId
      ? renewalIndex.customersById.get(l.customerId.trim().toLowerCase())
      : undefined;
    const isRenewal = classifyLoanIsRenewal(renewalIndex, {
      loanId: l.id,
      rawDate,
      planName: l.planName,
      status: l.status,
      customerId: l.customerId,
      phone: cust?.phone,
      aadhaar: cust?.aadhaarNumber,
      customerName: l.customerName,
      branchId: branchInfo.branchId,
    });
    const loanCustomerType = isRenewal ? 'Renewal (Old Customer)' : 'New Customer';
    allRows.push({
      id: `DR-GL-${l.id}`,
      rawDate,
      dateDisplay,
      dayOfWeek,
      time: extractCollectionTimeLabel(rawLoanDate),
      category: 'loan',
      activityType: 'Group Loan Disbursed',
      reference: l.id,
      party: l.customerName || 'Group Borrower',
      subDetail: `${loanCustomerType} • ${l.planName || 'Group Loan'}`,
      amount: Number(l.principalAmount) || 0,
      handledBy: 'Branch Loan Desk',
      branchId: branchInfo.branchId,
      branchName: branchInfo.branchName,
      status: l.status || 'Active',
      loanCustomerType,
    });
  }

  // 2B. Gold Loan Disbursements
  try {
    for (const g of goldLoanService.getLoans()) {
      if (!g || !matchesCollectionBranch(options.branchId, g.branchId, g.branchName, branches)) {
        continue;
      }
      const rawLoanDate = (g.disbursedAt || g.createdAt || '').trim();
      if (!rawLoanDate) continue;
      const rawDate = normalizeCollectionDateToYmd(rawLoanDate);
      const { dateDisplay, dayOfWeek } = formatAttendanceDateDisplay(rawDate);
      const branchInfo = resolveCollectionBranch(g.branchId, g.branchName, branches);
      const isRenewal = classifyLoanIsRenewal(renewalIndex, {
        loanId: g.id,
        rawDate,
        planName: g.repaymentScheme,
        status: g.status,
        phone: g.customerMobile,
        aadhaar: g.aadhaarNumber,
        customerName: g.customerName,
        branchId: branchInfo.branchId,
      });
      const loanCustomerType = isRenewal ? 'Renewal (Old Customer)' : 'New Customer';
      allRows.push({
        id: `DR-GOLD-${g.id}`,
        rawDate,
        dateDisplay,
        dayOfWeek,
        time: extractCollectionTimeLabel(rawLoanDate),
        category: 'loan',
        activityType: 'Gold Loan Disbursed',
        reference: g.id,
        party: g.customerName || 'Gold Borrower',
        subDetail: `${loanCustomerType} • ${(Number(g.totalNetWeightGrams) || 0).toFixed(1)}g • ${g.tamperProofPacketSerialNo || 'Vault Packet'}`,
        amount: Number(g.sanctionedLoanAmount || g.netDisbursedAmount) || 0,
        handledBy:
          g.disbursedByAdminName ||
          g.dualCustodySignoff?.branchManagerName ||
          g.dualCustodySignoff?.creditManagerName ||
          'Branch Vault Officer',
        branchId: branchInfo.branchId,
        branchName: branchInfo.branchName,
        status: (g.status || 'ACTIVE_IN_VAULT').replace(/_/g, ' '),
        loanCustomerType,
      });
    }
  } catch {}

  // 2C. Business Loan Disbursements
  try {
    for (const b of businessLoanService.getLoans()) {
      if (!b || !matchesCollectionBranch(options.branchId, b.branchId, b.branchName, branches)) {
        continue;
      }
      const rawLoanDate = (b.disbursedAt || b.createdAt || '').trim();
      if (!rawLoanDate) continue;
      const rawDate = normalizeCollectionDateToYmd(rawLoanDate);
      const { dateDisplay, dayOfWeek } = formatAttendanceDateDisplay(rawDate);
      const branchInfo = resolveCollectionBranch(b.branchId, b.branchName, branches);
      const isRenewal = classifyLoanIsRenewal(renewalIndex, {
        loanId: b.id,
        rawDate,
        planName: b.businessName,
        status: b.status,
        phone: b.primaryMobile,
        aadhaar: b.aadhaarNumber,
        customerName: b.customerName,
        branchId: branchInfo.branchId,
      });
      const loanCustomerType = isRenewal ? 'Renewal (Old Customer)' : 'New Customer';
      allRows.push({
        id: `DR-BL-${b.id}`,
        rawDate,
        dateDisplay,
        dayOfWeek,
        time: extractCollectionTimeLabel(rawLoanDate),
        category: 'loan',
        activityType: 'Business Loan Disbursed',
        reference: b.id,
        party: b.customerName || 'Business Borrower',
        subDetail: `${loanCustomerType} • ${b.businessName || 'Enterprise'} (${b.collectionFrequency || 'EMI'})`,
        amount: Number(b.sanctionedAmount || b.requestedAmount) || 0,
        handledBy: (b.originatingCroName || '').trim() || 'Branch CRO',
        branchId: branchInfo.branchId,
        branchName: branchInfo.branchName,
        status: (b.status || 'SUBMITTED_BY_CRO').replace(/_/g, ' '),
        loanCustomerType,
      });
    }
  } catch {}

  // 3. Fixed Deposits Booked
  try {
    for (const fd of getLocalFDs()) {
      if (!fd || fd.isDeleted || (fd.status as string) === 'Rejected') continue;
      if (
        !matchesCollectionBranch(
          options.branchId,
          fd.branchId || fd.branchCode,
          fd.branchName,
          branches
        )
      ) {
        continue;
      }
      const rawFdDate = (
        fd.valueDate ||
        fd.paymentDate ||
        (typeof fd.createdAt === 'string' ? fd.createdAt : '') ||
        ''
      ).trim();
      if (!rawFdDate) continue;
      const rawDate = normalizeCollectionDateToYmd(rawFdDate);
      const { dateDisplay, dayOfWeek } = formatAttendanceDateDisplay(rawDate);
      const branchInfo = resolveCollectionBranch(
        fd.branchId || fd.branchCode,
        fd.branchName,
        branches
      );
      allRows.push({
        id: `DR-FD-${fd.id || fd.fdNumber}`,
        rawDate,
        dateDisplay,
        dayOfWeek,
        time: extractCollectionTimeLabel(rawFdDate),
        category: 'fd',
        activityType: 'Fixed Deposit Booked',
        reference: fd.fdNumber || fd.id,
        party: fd.investorName || 'Investor',
        subDetail: `${fd.scheme === 'cumulative' ? 'Cumulative' : 'Non-Cumulative'} FD • ${fd.fundingMode || 'Bank'}`,
        amount: Number(fd.principal) || 0,
        handledBy: fd.bookedBy || fd.approvedBy || 'FD Desk',
        branchId: branchInfo.branchId,
        branchName: branchInfo.branchName,
        status: fd.status || 'Active',
      });
    }
  } catch {}

  // 4A. Daily Closings
  for (const c of readReportStorageList<any>('glf_daily_closings')) {
    const rawClosingDate = (c?.closingDate || '').trim();
    if (!c || !rawClosingDate) continue;
    if (!matchesCollectionBranch(options.branchId, c.branchId, c.branchName, branches)) {
      continue;
    }
    const rawDate = normalizeCollectionDateToYmd(rawClosingDate);
    const { dateDisplay, dayOfWeek } = formatAttendanceDateDisplay(rawDate);
    const branchInfo = resolveCollectionBranch(c.branchId, c.branchName, branches);
    allRows.push({
      id: `DR-CLOSE-${c.closingId || `${branchInfo.branchId}-${rawDate}`}`,
      rawDate,
      dateDisplay,
      dayOfWeek,
      time: extractCollectionTimeLabel(c.confirmedAt || rawClosingDate),
      category: 'closing',
      activityType: 'Daily Closing',
      reference: c.closingId || 'DAILY-CLOSE',
      party: `${branchInfo.branchName} Daily Closing`,
      subDetail: `${Number(c.collectionCount) || 0} collections • ${Number(c.pendingCount) || 0} pending`,
      amount: Number(c.totalCollections) || 0,
      handledBy: (c.confirmedBy?.userName || '').trim() || 'Branch Manager',
      branchId: branchInfo.branchId,
      branchName: branchInfo.branchName,
      status: c.status || 'CONFIRMED',
    });
  }

  // 4B. EOD Cash & Collection Settlements
  try {
    for (const s of getStoredEODSettlements()) {
      const rawEodDate = (s?.date || '').trim();
      if (!s || !rawEodDate) continue;
      if (!matchesCollectionBranch(options.branchId, s.branchId, s.branchName, branches)) {
        continue;
      }
      const rawDate = normalizeCollectionDateToYmd(rawEodDate);
      const { dateDisplay, dayOfWeek } = formatAttendanceDateDisplay(rawDate);
      const branchInfo = resolveCollectionBranch(s.branchId, s.branchName, branches);
      allRows.push({
        id: `DR-EOD-${s.id}`,
        rawDate,
        dateDisplay,
        dayOfWeek,
        time: extractCollectionTimeLabel(s.displayTime || s.timestamp || rawEodDate),
        category: 'closing',
        activityType: 'EOD Cash Settlement',
        reference: s.id,
        party: s.centersCovered || branchInfo.branchName,
        subDetail: `Physical Cash ₹${(Number(s.physicalCashTotal) || 0).toLocaleString('en-IN')} • UPI ₹${(Number(s.upiTotalAmount || s.systemDigitalAmount) || 0).toLocaleString('en-IN')}`,
        amount: Number(s.systemTotalCollected || s.physicalCashTotal) || 0,
        handledBy: (s.verifiedBy?.userName || s.agentName || '').trim() || 'Branch CRO',
        branchId: branchInfo.branchId,
        branchName: branchInfo.branchName,
        status:
          s.status === 'VERIFIED' ? 'Verified' : s.status === 'REJECTED' ? 'Rejected' : 'Pending BM',
      });
    }
  } catch {}

  // Period scoping & labels
  const targetSpecificDate =
    options.date && parseLocalYmd(options.date) ? options.date : todayStr;

  const periodScopedRows = allRows.filter((r) => {
    if (mode === 'today') return r.rawDate === todayStr;
    if (mode === 'yesterday') return r.rawDate === yesterdayStr;
    if (mode === 'date') return r.rawDate === targetSpecificDate;
    if (mode === 'month') return r.rawDate.startsWith(`${monthStr}-`);
    return true;
  });

  let periodLabel = '';
  let startDateLabel = '';
  let endDateLabel = '';

  if (mode === 'today') {
    const disp = formatAttendanceDateDisplay(todayStr).dateDisplay;
    periodLabel = `Today (${disp})`;
    startDateLabel = disp;
    endDateLabel = disp;
  } else if (mode === 'yesterday') {
    const disp = formatAttendanceDateDisplay(yesterdayStr).dateDisplay;
    periodLabel = `Yesterday (${disp})`;
    startDateLabel = disp;
    endDateLabel = disp;
  } else if (mode === 'date') {
    const disp = formatAttendanceDateDisplay(targetSpecificDate).dateDisplay;
    periodLabel = disp;
    startDateLabel = disp;
    endDateLabel = disp;
  } else if (mode === 'month') {
    const bounds = getMonthBounds(monthStr);
    periodLabel = bounds.monthLabel;
    startDateLabel = bounds.startDateLabel;
    endDateLabel = bounds.endDateLabel;
  } else {
    periodLabel = 'All-Time Operational Ledger';
    const sortedAllDates = Array.from(new Set(periodScopedRows.map((r) => r.rawDate))).sort((a, b) =>
      a.localeCompare(b)
    );
    if (sortedAllDates.length > 0) {
      startDateLabel = formatAttendanceDateDisplay(sortedAllDates[0]).dateDisplay;
      endDateLabel = formatAttendanceDateDisplay(
        sortedAllDates[sortedAllDates.length - 1]
      ).dateDisplay;
    }
  }

  const catFilter = options.categoryFilter ?? 'all';
  const filteredRows =
    catFilter === 'all'
      ? periodScopedRows
      : periodScopedRows.filter((r) => r.category === catFilter);

  const rows = [...filteredRows].sort((a, b) => {
    const dateDiff =
      sortOrder === 'asc'
        ? a.rawDate.localeCompare(b.rawDate)
        : b.rawDate.localeCompare(a.rawDate);
    if (dateDiff !== 0) return dateDiff;
    const tDiff = collectionTimeSortScore(a.time) - collectionTimeSortScore(b.time);
    if (tDiff !== 0) return tDiff;
    const catDiff = categorySortRank(a.category) - categorySortRank(b.category);
    if (catDiff !== 0) return catDiff;
    return a.party.localeCompare(b.party);
  });

  const recordedDates = Array.from(new Set(rows.map((r) => r.rawDate))).sort((a, b) =>
    a.localeCompare(b)
  );

  const dayMap = new Map<string, DailyOperationalDaySummary>();
  let collectionsAmount = 0;
  let collectionsCount = 0;
  let disbursedAmount = 0;
  let disbursedCount = 0;
  let pendingAmount = 0;
  let pendingCount = 0;
  let fdAmount = 0;
  let fdCount = 0;
  let closingsCount = 0;

  for (const r of rows) {
    let summary = dayMap.get(r.rawDate);
    if (!summary) {
      summary = {
        rawDate: r.rawDate,
        dateDisplay: r.dateDisplay,
        dayOfWeek: r.dayOfWeek,
        collectionsAmount: 0,
        collectionsCount: 0,
        disbursedAmount: 0,
        disbursedCount: 0,
        pendingAmount: 0,
        pendingCount: 0,
        fdAmount: 0,
        fdCount: 0,
        closingsCount: 0,
        totalEvents: 0,
      };
      dayMap.set(r.rawDate, summary);
    }

    summary.totalEvents++;
    if (r.category === 'collection') {
      summary.collectionsAmount += r.amount;
      summary.collectionsCount++;
      collectionsAmount += r.amount;
      collectionsCount++;
    } else if (r.category === 'loan') {
      summary.disbursedAmount += r.amount;
      summary.disbursedCount++;
      disbursedAmount += r.amount;
      disbursedCount++;
    } else if (r.category === 'pending') {
      summary.pendingAmount += r.amount;
      summary.pendingCount++;
      pendingAmount += r.amount;
      pendingCount++;
    } else if (r.category === 'fd') {
      summary.fdAmount += r.amount;
      summary.fdCount++;
      fdAmount += r.amount;
      fdCount++;
    } else if (r.category === 'closing') {
      summary.closingsCount++;
      closingsCount++;
    }
  }

  const dailySummaries = Array.from(dayMap.values()).sort((a, b) =>
    sortOrder === 'asc'
      ? a.rawDate.localeCompare(b.rawDate)
      : b.rawDate.localeCompare(a.rawDate)
  );

  return {
    rows,
    dailySummaries,
    recordedDates,
    periodLabel,
    startDateLabel,
    endDateLabel,
    totals: {
      totalEvents: rows.length,
      recordedDays: dailySummaries.length,
      collectionsAmount,
      collectionsCount,
      disbursedAmount,
      disbursedCount,
      pendingAmount,
      pendingCount,
      fdAmount,
      fdCount,
      closingsCount,
    },
  };
}

export function getDailyReport(
  dateStr: string = 'Month',
  branchId?: string | null
): DailyOperationalReportRow[] {
  const clean = (dateStr || 'Month').trim();
  const lower = clean.toLowerCase();
  if (lower === 'today') {
    return getDailyOperationalReport({ mode: 'today', branchId }).rows;
  }
  if (lower === 'yesterday') {
    return getDailyOperationalReport({ mode: 'yesterday', branchId }).rows;
  }
  if (lower === 'all') {
    return getDailyOperationalReport({ mode: 'all', branchId }).rows;
  }
  if (/^\d{4}-\d{2}-\d{2}$/.test(clean)) {
    return getDailyOperationalReport({ mode: 'date', date: clean, branchId }).rows;
  }
  if (/^\d{4}-\d{2}$/.test(clean)) {
    return getDailyOperationalReport({ mode: 'month', month: clean, branchId }).rows;
  }
  return getDailyOperationalReport({ mode: 'month', branchId }).rows;
}

// ── 3A. Daily Overall Report (All-Branch Combined + Branch-by-Branch Unified Statement) ──

export interface DailyOverallReportOptions {
  mode?: DailyOperationalPeriodMode;
  month?: string; // YYYY-MM
  date?: string; // YYYY-MM-DD
  branchId?: string | null;
  sortOrder?: 'asc' | 'desc';
}

export interface DailyOverallBranchRow {
  branchId: string;
  branchCode: string;
  branchName: string;
  city: string;
  manager: string;
  totalCollectionAmount: number;
  totalCollectionCount: number;
  cashCollectionAmount: number;
  digitalCollectionAmount: number;
  groupCollectionAmount: number;
  businessCollectionAmount: number;
  goldCollectionAmount: number;
  pendingCollectionAmount: number;
  pendingCollectionCount: number;
  newCustomerLoansCount: number;
  newCustomerLoansAmount: number;
  renewalLoansCount: number;
  renewalLoansAmount: number;
  groupLoansCount: number;
  groupLoansAmount: number;
  businessLoansCount: number;
  businessLoansAmount: number;
  goldLoansCount: number;
  goldLoansAmount: number;
  totalDisbursedCount: number;
  totalDisbursedAmount: number;
  fdCount: number;
  fdAmount: number;
  closingsCount: number;
  hasActivity: boolean;
}

export interface DailyOverallReportResult {
  branchRows: DailyOverallBranchRow[];
  grandTotal: {
    branchCount: number;
    activeBranchesCount: number;
    totalBranchesCount: number;
    totalCollectionAmount: number;
    totalCollectionCount: number;
    cashCollectionAmount: number;
    digitalCollectionAmount: number;
    groupCollectionAmount: number;
    businessCollectionAmount: number;
    goldCollectionAmount: number;
    pendingCollectionAmount: number;
    pendingCollectionCount: number;
    newCustomerLoansCount: number;
    newCustomerLoansAmount: number;
    renewalLoansCount: number;
    renewalLoansAmount: number;
    groupLoansCount: number;
    groupLoansAmount: number;
    businessLoansCount: number;
    businessLoansAmount: number;
    goldLoansCount: number;
    goldLoansAmount: number;
    totalDisbursedCount: number;
    totalDisbursedAmount: number;
    fdCount: number;
    fdAmount: number;
    closingsCount: number;
  };
  operationalReport: DailyOperationalReportResult;
  periodLabel: string;
  startDateLabel: string;
  endDateLabel: string;
  asOfDateDisplay: string;
}

function createEmptyOverallBranchRow(
  b: Pick<DetailedBranch, 'id' | 'code' | 'name' | 'city'>,
  manager: string
): DailyOverallBranchRow {
  return {
    branchId: b.id,
    branchCode: b.code,
    branchName: b.name,
    city: b.city,
    manager,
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
    hasActivity: false,
  };
}

/**
 * Strictly read-only Daily Overall Report builder combining All Branches in one statement
 * alongside branch-by-branch breakdown for collections, pending, new vs renewal customer loans,
 * Group/Business/Gold loans, FDs, and closings. Strictly excludes Attendance logs.
 */
export function getDailyOverallReport(
  options: DailyOverallReportOptions = {}
): DailyOverallReportResult {
  const mode: DailyOperationalPeriodMode = options.mode ?? 'today';
  const branchScope = options.branchId ?? null;
  const sortOrder: 'asc' | 'desc' = options.sortOrder ?? 'asc';
  const branches = getStoredBranches();
  const unifiedRoster = getUnifiedActiveRoster(branches);

  const scopedBranches =
    branchScope && branchScope !== 'all'
      ? branches.filter((b) => {
          const f = branchScope.trim().toLowerCase();
          return (
            b.id.toLowerCase() === f ||
            b.code.toLowerCase() === f ||
            b.name.toLowerCase() === f
          );
        })
      : branches;

  const operationalReport = getDailyOperationalReport({
    mode,
    month: options.month,
    date: options.date,
    branchId: branchScope,
    categoryFilter: 'all',
    sortOrder,
  });

  const rowMap = new Map<string, DailyOverallBranchRow>();
  for (const b of scopedBranches) {
    const bm = unifiedRoster.find(
      (emp) => emp.role === 'branch_manager' && doesEmployeeMatchBranch(emp, b)
    );
    const managerName =
      bm?.name || (b.manager && b.manager !== 'Unassigned' ? b.manager : 'Unassigned');
    rowMap.set(b.id, createEmptyOverallBranchRow(b, managerName));
  }

  for (const r of operationalReport.rows) {
    let targetRow = rowMap.get(r.branchId);
    if (!targetRow) {
      const matchedBranch = scopedBranches.find((b) =>
        matchesCollectionBranch(b.id, r.branchId, r.branchName, branches)
      );
      if (matchedBranch) {
        targetRow = rowMap.get(matchedBranch.id);
      } else if (!branchScope || branchScope === 'all') {
        targetRow = createEmptyOverallBranchRow(
          {
            id: r.branchId || 'BR-OTHER',
            code: r.branchId || 'BR-OTHER',
            name: r.branchName || r.branchId || 'Branch Office',
            city: '-',
          },
          'Unassigned'
        );
        rowMap.set(targetRow.branchId, targetRow);
      }
    }
    if (!targetRow) continue;

    if (r.category === 'collection') {
      targetRow.totalCollectionAmount += r.amount;
      targetRow.totalCollectionCount++;
      if (isDigitalPaymentMode(r.subDetail)) {
        targetRow.digitalCollectionAmount += r.amount;
      } else {
        targetRow.cashCollectionAmount += r.amount;
      }
      if (r.activityType === 'Group Loan Collection') {
        targetRow.groupCollectionAmount += r.amount;
      } else if (r.activityType === 'Business Loan Collection') {
        targetRow.businessCollectionAmount += r.amount;
      } else if (r.activityType === 'Gold Loan Collection') {
        targetRow.goldCollectionAmount += r.amount;
      }
    } else if (r.category === 'pending') {
      targetRow.pendingCollectionAmount += r.amount;
      targetRow.pendingCollectionCount++;
    } else if (r.category === 'loan') {
      targetRow.totalDisbursedCount++;
      targetRow.totalDisbursedAmount += r.amount;
      if (r.loanCustomerType === 'Renewal (Old Customer)') {
        targetRow.renewalLoansCount++;
        targetRow.renewalLoansAmount += r.amount;
      } else {
        targetRow.newCustomerLoansCount++;
        targetRow.newCustomerLoansAmount += r.amount;
      }
      if (r.activityType === 'Group Loan Disbursed') {
        targetRow.groupLoansCount++;
        targetRow.groupLoansAmount += r.amount;
      } else if (r.activityType === 'Business Loan Disbursed') {
        targetRow.businessLoansCount++;
        targetRow.businessLoansAmount += r.amount;
      } else if (r.activityType === 'Gold Loan Disbursed') {
        targetRow.goldLoansCount++;
        targetRow.goldLoansAmount += r.amount;
      }
    } else if (r.category === 'fd') {
      targetRow.fdCount++;
      targetRow.fdAmount += r.amount;
    } else if (r.category === 'closing') {
      targetRow.closingsCount++;
    }
  }

  const branchRows = Array.from(rowMap.values()).map((row) => ({
    ...row,
    hasActivity:
      row.totalCollectionCount > 0 ||
      row.pendingCollectionCount > 0 ||
      row.totalDisbursedCount > 0 ||
      row.fdCount > 0 ||
      row.closingsCount > 0,
  }));

  const grandTotal = {
    branchCount: branchRows.length,
    activeBranchesCount: branchRows.filter((b) => b.hasActivity).length,
    totalBranchesCount: branchRows.length,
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
  };

  for (const b of branchRows) {
    grandTotal.totalCollectionAmount += b.totalCollectionAmount;
    grandTotal.totalCollectionCount += b.totalCollectionCount;
    grandTotal.cashCollectionAmount += b.cashCollectionAmount;
    grandTotal.digitalCollectionAmount += b.digitalCollectionAmount;
    grandTotal.groupCollectionAmount += b.groupCollectionAmount;
    grandTotal.businessCollectionAmount += b.businessCollectionAmount;
    grandTotal.goldCollectionAmount += b.goldCollectionAmount;
    grandTotal.pendingCollectionAmount += b.pendingCollectionAmount;
    grandTotal.pendingCollectionCount += b.pendingCollectionCount;
    grandTotal.newCustomerLoansCount += b.newCustomerLoansCount;
    grandTotal.newCustomerLoansAmount += b.newCustomerLoansAmount;
    grandTotal.renewalLoansCount += b.renewalLoansCount;
    grandTotal.renewalLoansAmount += b.renewalLoansAmount;
    grandTotal.groupLoansCount += b.groupLoansCount;
    grandTotal.groupLoansAmount += b.groupLoansAmount;
    grandTotal.businessLoansCount += b.businessLoansCount;
    grandTotal.businessLoansAmount += b.businessLoansAmount;
    grandTotal.goldLoansCount += b.goldLoansCount;
    grandTotal.goldLoansAmount += b.goldLoansAmount;
    grandTotal.totalDisbursedCount += b.totalDisbursedCount;
    grandTotal.totalDisbursedAmount += b.totalDisbursedAmount;
    grandTotal.fdCount += b.fdCount;
    grandTotal.fdAmount += b.fdAmount;
    grandTotal.closingsCount += b.closingsCount;
  }

  return {
    branchRows,
    grandTotal,
    operationalReport,
    periodLabel: operationalReport.periodLabel,
    startDateLabel: operationalReport.startDateLabel,
    endDateLabel: operationalReport.endDateLabel,
    asOfDateDisplay: formatAttendanceDateDisplay(getTodayStr()).dateDisplay,
  };
}

export interface TodayLivePulse {
  todayStr: string;
  todayDisplay: string;
  collectionsAmount: number;
  collectionsCount: number;
  pendingAmount: number;
  pendingCount: number;
  newLoansCount: number;
  renewalLoansCount: number;
  totalDisbursedCount: number;
  totalDisbursedAmount: number;
  businessLoansCount: number;
  goldLoansCount: number;
  groupLoansCount: number;
  customersAddedToday: number;
  staffPresentToday: number;
  staffTotalToday: number;
}

/**
 * Strictly read-only Present-Day (Today) live pulse shared across All Reports & Report Viewer.
 */
export function getTodayLivePulse(branchId?: string | null): TodayLivePulse {
  const todayStr = getTodayStr();
  const todayDisplay = formatAttendanceDateDisplay(todayStr).dateDisplay;
  const overallToday = getDailyOverallReport({ mode: 'today', branchId });
  const gt = overallToday.grandTotal;
  const customersAddedToday = getCustomerReport(branchId).filter((c) => c.isToday).length;
  const todayAttRows = getDailyAttendanceReport({ mode: 'today', branchId }).rows;

  return {
    todayStr,
    todayDisplay,
    collectionsAmount: gt.totalCollectionAmount,
    collectionsCount: gt.totalCollectionCount,
    pendingAmount: gt.pendingCollectionAmount,
    pendingCount: gt.pendingCollectionCount,
    newLoansCount: gt.newCustomerLoansCount,
    renewalLoansCount: gt.renewalLoansCount,
    totalDisbursedCount: gt.totalDisbursedCount,
    totalDisbursedAmount: gt.totalDisbursedAmount,
    businessLoansCount: gt.businessLoansCount,
    goldLoansCount: gt.goldLoansCount,
    groupLoansCount: gt.groupLoansCount,
    customersAddedToday,
    staffPresentToday: todayAttRows.filter((a) => a.status === 'Present').length,
    staffTotalToday: todayAttRows.length,
  };
}

export function getRecordedAttendanceDatesForMonth(monthStr: string): string[] {
  const fallbackMonth = getTodayStr().slice(0, 7);
  const cleanMonth = /^\d{4}-\d{2}$/.test(monthStr) ? monthStr : fallbackMonth;
  const prefix = `${cleanMonth}-`;
  const dateSet = new Set<string>();

  const gpsRecords = getAllGPSRecords();
  for (const r of gpsRecords) {
    if (r?.date && r.date.startsWith(prefix) && parseLocalYmd(r.date)) {
      dateSet.add(r.date);
    }
  }

  const gateRecords = getAttendanceRecords();
  for (const r of gateRecords) {
    if (r?.date && r.date.startsWith(prefix) && parseLocalYmd(r.date)) {
      dateSet.add(r.date);
    }
  }

  const todayStr = getTodayStr();
  if (cleanMonth === todayStr.slice(0, 7)) {
    dateSet.add(todayStr);
  }

  return Array.from(dateSet).sort((a, b) => a.localeCompare(b));
}

function statusSortRank(status: DailyAttendanceReportRow['status']): number {
  if (status === 'Present') return 0;
  if (status === 'Absent (Late Punch)') return 1;
  return 2;
}

function getPunchMinutes(row: DailyAttendanceReportRow): number {
  const parsed = parsePunchHourMinute(row.punchTimeISO, row.loginTime);
  if (!parsed) return Number.MAX_SAFE_INTEGER;
  return parsed.hour * 60 + parsed.minute;
}

function compareRowsWithinDay(a: DailyAttendanceReportRow, b: DailyAttendanceReportRow): number {
  const rankDiff = statusSortRank(a.status) - statusSortRank(b.status);
  if (rankDiff !== 0) return rankDiff;
  if (statusSortRank(a.status) < 2) {
    const timeDiff = getPunchMinutes(a) - getPunchMinutes(b);
    if (timeDiff !== 0) return timeDiff;
  }
  return a.employeeName.localeCompare(b.employeeName);
}

/**
 * Strictly read-only chronological Daily Attendance Report builder.
 * Supports full month registers (1st -> month-end) as well as Today, Yesterday, or any specific YYYY-MM-DD date.
 */
export function getDailyAttendanceReport(
  options: DailyAttendanceReportOptions = {}
): DailyAttendanceReportResult {
  const todayStr = getTodayStr();
  const mode: DailyAttendancePeriodMode = options.mode ?? 'month';
  const sortOrder: 'asc' | 'desc' = options.sortOrder ?? 'asc';
  const monthStr =
    options.month && /^\d{4}-\d{2}$/.test(options.month) ? options.month : todayStr.slice(0, 7);

  let ascDates: string[] = [];
  let periodLabel = '';
  let startDateLabel = '';
  let endDateLabel = '';

  if (mode === 'today') {
    ascDates = [todayStr];
    const disp = formatAttendanceDateDisplay(todayStr).dateDisplay;
    periodLabel = `Today (${disp})`;
    startDateLabel = disp;
    endDateLabel = disp;
  } else if (mode === 'yesterday') {
    const yStr = getYesterdayStr();
    ascDates = [yStr];
    const disp = formatAttendanceDateDisplay(yStr).dateDisplay;
    periodLabel = `Yesterday (${disp})`;
    startDateLabel = disp;
    endDateLabel = disp;
  } else if (mode === 'date') {
    const target =
      options.date && parseLocalYmd(options.date) ? options.date : todayStr;
    ascDates = [target];
    const disp = formatAttendanceDateDisplay(target).dateDisplay;
    periodLabel = disp;
    startDateLabel = disp;
    endDateLabel = disp;
  } else {
    ascDates = getRecordedAttendanceDatesForMonth(monthStr);
    const bounds = getMonthBounds(monthStr);
    periodLabel = bounds.monthLabel;
    startDateLabel = bounds.startDateLabel;
    endDateLabel = bounds.endDateLabel;
  }

  const dateRowsMap = new Map<string, DailyAttendanceReportRow[]>();
  const summaryMap = new Map<string, DailyAttendanceEmployeeSummary>();

  let presentCount = 0;
  let lateAbsentCount = 0;
  let unpunchedAbsentCount = 0;

  for (const rawDate of ascDates) {
    const { dateDisplay, dayOfWeek } = formatAttendanceDateDisplay(rawDate);
    const dayMonitoring = getMonitoredAttendance(options.branchId, rawDate);

    const dayRows: DailyAttendanceReportRow[] = dayMonitoring.map((a) => {
      const isLatePunch = Boolean(a.isLatePunch);
      const baseStatus: 'Present' | 'Absent' = a.status === 'Present' ? 'Present' : 'Absent';
      const status: DailyAttendanceReportRow['status'] =
        a.status === 'Present' ? 'Present' : isLatePunch ? 'Absent (Late Punch)' : 'Absent';

      if (status === 'Present') presentCount++;
      else if (status === 'Absent (Late Punch)') lateAbsentCount++;
      else unpunchedAbsentCount++;

      const row: DailyAttendanceReportRow = {
        id: `DAR-${rawDate}-${a.employeeId}`,
        rawDate,
        dateDisplay,
        dayOfWeek,
        employeeId: a.employeeId,
        employeeName: a.employeeName,
        role: a.role,
        branchId: a.branchId,
        branchName: a.branchName,
        loginTime: a.loginTime,
        logoutTime: a.logoutTime,
        status,
        baseStatus,
        isLatePunch,
        gpsLocation: a.gpsLocation,
        punchTimeISO: a.punchTimeISO,
      };

      const empKey = (a.employeeId || a.employeeName).trim().toLowerCase();
      let summary = summaryMap.get(empKey);
      if (!summary) {
        summary = {
          employeeId: a.employeeId,
          employeeName: a.employeeName,
          role: a.role,
          branchName: a.branchName,
          presentDays: 0,
          lateAbsentDays: 0,
          unpunchedAbsentDays: 0,
          absentDays: 0,
          totalRecordedDays: 0,
          attendanceRate: 0,
          presentDates: [],
        };
        summaryMap.set(empKey, summary);
      }

      summary.totalRecordedDays++;
      if (status === 'Present') {
        summary.presentDays++;
        summary.presentDates.push(rawDate);
      } else if (status === 'Absent (Late Punch)') {
        summary.lateAbsentDays++;
        summary.absentDays++;
      } else {
        summary.unpunchedAbsentDays++;
        summary.absentDays++;
      }

      return row;
    });

    dayRows.sort(compareRowsWithinDay);
    dateRowsMap.set(rawDate, dayRows);
  }

  const orderedDates = sortOrder === 'desc' ? [...ascDates].reverse() : ascDates;
  const rows: DailyAttendanceReportRow[] = [];
  for (const d of orderedDates) {
    const list = dateRowsMap.get(d);
    if (list) rows.push(...list);
  }

  const employeeSummary = Array.from(summaryMap.values())
    .map((s) => ({
      ...s,
      attendanceRate:
        s.totalRecordedDays > 0
          ? Math.round((s.presentDays / s.totalRecordedDays) * 100)
          : 0,
    }))
    .sort((a, b) => {
      if (b.presentDays !== a.presentDays) return b.presentDays - a.presentDays;
      return a.employeeName.localeCompare(b.employeeName);
    });

  return {
    rows,
    recordedDates: ascDates,
    employeeSummary,
    periodLabel,
    startDateLabel,
    endDateLabel,
    totals: {
      totalRows: rows.length,
      recordedDays: ascDates.length,
      presentCount,
      lateAbsentCount,
      unpunchedAbsentCount,
      totalAbsentCount: lateAbsentCount + unpunchedAbsentCount,
    },
  };
}

// ── 4. Monthly Report Row ──
export interface MonthlyReportRow {
  branchId: string;
  branchName: string;
  activeBorrowers: number;
  loansDisbursedCount: number;
  totalDisbursedAmount: number;
  totalCollectedAmount: number;
  outstandingBalance: number;
}

export function getMonthlyReport(branchId?: string | null): MonthlyReportRow[] {
  const branches = getStoredBranches();
  const targetBranches =
    branchId && branchId !== 'all'
      ? branches.filter((b) => {
          const f = branchId.trim().toLowerCase();
          return (
            b.id.toLowerCase() === f ||
            b.code.toLowerCase() === f ||
            b.name.toLowerCase() === f
          );
        })
      : branches;

  return targetBranches.map((b) => {
    const custs = getCustomerReport(b.id);
    const portfolio = getBranchLoanPortfolioSummary(b.id);
    const totalCollected = getDailyCollectionReport({
      mode: 'all',
      branchId: b.id,
      sortOrder: 'asc',
    }).totals.totalCollected;

    return {
      branchId: b.id,
      branchName: b.name,
      activeBorrowers: custs.filter((c) => c.status.toLowerCase() === 'active').length,
      loansDisbursedCount: portfolio.totalPortfolio.totalLoanCount,
      totalDisbursedAmount: portfolio.totalPortfolio.totalDisbursed,
      totalCollectedAmount: totalCollected,
      outstandingBalance: portfolio.totalPortfolio.totalOutstanding,
    };
  });
}

// ── 5. Pending Report Row (NC Collections) ──
export interface PendingReportRow {
  id: string;
  customerName: string;
  loanId: string;
  dueAmount: number;
  pendingAmount: number;
  agentName: string;
  ncReasonCode: string;
  branchName: string;
  date?: string;
}

export function getPendingReport(branchId?: string | null): PendingReportRow[] {
  const branches = getStoredBranches();
  const allCollections = getMonitoredCollections(null, 'all');
  const nowDt = new Date();
  const todayYmd = `${nowDt.getFullYear()}-${String(nowDt.getMonth() + 1).padStart(2, '0')}-${String(nowDt.getDate()).padStart(2, '0')}`;
  return allCollections
    .filter((col) => {
      if (!col || !matchesCollectionBranch(branchId, col.branchId, col.branchName, branches)) {
        return false;
      }
      const colDateYmd = col.date ? normalizeCollectionDateToYmd(col.date) : '';
      if (colDateYmd && colDateYmd > todayYmd) {
        return false;
      }
      const st = (col.status || '').toLowerCase();
      if (st === 'collected' || st === 'advance' || st === 'settled') return false;
      return (
        Number(col.pendingAmount) > 0 ||
        st === 'nc' ||
        st === 'pending' ||
        st === 'partial' ||
        st === 'delayed'
      );
    })
    .map((col) => {
      const branchInfo = resolveCollectionBranch(col.branchId, col.branchName, branches);
      const pendingAmt =
        Number(col.pendingAmount) > 0
          ? Number(col.pendingAmount)
          : Math.max(0, (Number(col.expectedAmount) || 0) - (Number(col.collectedAmount) || 0)) ||
            (Number(col.expectedAmount) || 0);
      return {
        id: col.id,
        customerName: col.customerName,
        loanId: col.loanId,
        dueAmount: col.expectedAmount,
        pendingAmount: pendingAmt,
        agentName: col.agentName,
        ncReasonCode: col.ncReasonCode || 'Pending Collection',
        branchName: branchInfo.branchName,
        date: col.date ? normalizeCollectionDateToYmd(col.date) : undefined,
      };
    });
}

// ── 6. Outstanding Report Row ──
export interface OutstandingReportRow {
  loanId: string;
  customerName: string;
  planName: string;
  sanctionedAmount: number;
  repaidAmount: number;
  outstandingAmount: number;
  branchName: string;
  status: string;
}

export function getOutstandingReport(branchId?: string | null): OutstandingReportRow[] {
  const branches = getStoredBranches();

  const groupRows: OutstandingReportRow[] = getMonitoredLoans(null)
    .filter(
      (l) =>
        Boolean(l) &&
        l.outstandingAmount > 0 &&
        matchesCollectionBranch(branchId, l.branchId, l.branchName, branches)
    )
    .map((l) => ({
      loanId: l.id,
      customerName: l.customerName,
      planName: `Group: ${l.planName}`,
      sanctionedAmount: l.principalAmount,
      repaidAmount: l.paidAmount,
      outstandingAmount: l.outstandingAmount,
      branchName: resolveCollectionBranch(l.branchId, l.branchName, branches).branchName,
      status: l.status,
    }));

  let bizRows: OutstandingReportRow[] = [];
  try {
    bizRows = businessLoanService
      .getLoans()
      .filter(
        (b) =>
          Boolean(b) &&
          Number(b.pendingOutstandingBalance) > 0 &&
          b.status !== 'CLOSED_NOC_ISSUED' &&
          matchesCollectionBranch(branchId, b.branchId, b.branchName, branches)
      )
      .map((b) => ({
        loanId: b.id,
        customerName: b.customerName,
        planName: `Business: ${b.businessName}`,
        sanctionedAmount: b.sanctionedAmount,
        repaidAmount: Number(b.totalCollectedTillDate) || 0,
        outstandingAmount: Number(b.pendingOutstandingBalance) || 0,
        branchName: resolveCollectionBranch(b.branchId, b.branchName, branches).branchName,
        status: b.status.replace(/_/g, ' '),
      }));
  } catch {}

  let goldRows: OutstandingReportRow[] = [];
  try {
    goldRows = goldLoanService
      .getLoans()
      .filter(
        (g) =>
          Boolean(g) &&
          g.status !== 'REDEEMED_PACKET_RELEASED' &&
          Number(g.sanctionedLoanAmount) > 0 &&
          matchesCollectionBranch(branchId, g.branchId, g.branchName, branches)
      )
      .map((g) => ({
        loanId: g.id,
        customerName: g.customerName,
        planName: `Gold: ${g.totalNetWeightGrams.toFixed(1)}g (${g.tamperProofPacketSerialNo})`,
        sanctionedAmount: g.sanctionedLoanAmount,
        repaidAmount: Number(g.totalInterestCollected) || 0,
        outstandingAmount: g.sanctionedLoanAmount,
        branchName: resolveCollectionBranch(g.branchId, g.branchName, branches).branchName,
        status: g.status.replace(/_/g, ' '),
      }));
  } catch {}

  return [...groupRows, ...bizRows, ...goldRows];
}

// ── 7. Loan Report Row ──
export interface LoanReportRow {
  id: string;
  customerName: string;
  planName: string;
  principalAmount: number;
  outstandingAmount: number;
  status: string;
  branchName: string;
}

export function getLoanReport(branchId?: string | null): LoanReportRow[] {
  const branches = getStoredBranches();

  const groupLoans: LoanReportRow[] = getMonitoredLoans(null)
    .filter((l) => Boolean(l) && matchesCollectionBranch(branchId, l.branchId, l.branchName, branches))
    .map((l) => ({
      id: l.id,
      customerName: l.customerName,
      planName: `Group: ${l.planName}`,
      principalAmount: l.principalAmount,
      outstandingAmount: l.outstandingAmount,
      status: l.status,
      branchName: resolveCollectionBranch(l.branchId, l.branchName, branches).branchName,
    }));

  const allBizLoans = businessLoanService.getLoans();
  const bizFiltered = branchId
    ? allBizLoans.filter((b) => matchesCollectionBranch(branchId, b.branchId, b.branchName, branches))
    : allBizLoans;

  const bizLoans: LoanReportRow[] = bizFiltered.map((b) => ({
    id: b.id,
    customerName: b.customerName,
    planName: `Business: ${b.businessName}`,
    principalAmount: b.sanctionedAmount,
    outstandingAmount: b.pendingOutstandingBalance,
    status: b.status.replace(/_/g, ' '),
    branchName: resolveCollectionBranch(b.branchId, b.branchName, branches).branchName,
  }));

  const allGoldLoans = goldLoanService.getLoans();
  const goldFiltered = branchId
    ? allGoldLoans.filter((g) => matchesCollectionBranch(branchId, g.branchId, g.branchName, branches))
    : allGoldLoans;

  const goldLoans: LoanReportRow[] = goldFiltered.map((g) => ({
    id: g.id,
    customerName: g.customerName,
    planName: `Gold: ${g.totalNetWeightGrams.toFixed(1)}g Net (${g.tamperProofPacketSerialNo})`,
    principalAmount: g.sanctionedLoanAmount,
    outstandingAmount: g.status === 'REDEEMED_PACKET_RELEASED' ? 0 : g.sanctionedLoanAmount,
    status: g.status.replace(/_/g, ' '),
    branchName: resolveCollectionBranch(g.branchId, g.branchName, branches).branchName,
  }));

  return [...groupLoans, ...bizLoans, ...goldLoans];
}

// ── 7B. Branch Loan Portfolio Breakdown (Group, Gold, Business Loans) ──
export interface BranchLoanPortfolioSummary {
  groupLoans: { count: number; totalDisbursed: number; totalOutstanding: number; totalPending: number };
  goldLoans: { count: number; totalDisbursed: number; totalOutstanding: number; totalPending: number };
  businessLoans: { count: number; totalDisbursed: number; totalOutstanding: number; totalPending: number };
  totalPortfolio: { totalLoanCount: number; totalDisbursed: number; totalOutstanding: number; totalPending: number };
}

export function getBranchLoanPortfolioSummary(branchId?: string | null): BranchLoanPortfolioSummary {
  const branches = getStoredBranches();

  // 1. Group Loans
  const allGroup = getMonitoredLoans(null);
  const groupList = branchId
    ? allGroup.filter((l) => matchesCollectionBranch(branchId, l.branchId, l.branchName, branches))
    : allGroup;
  const groupCount = groupList.length;
  const groupDisbursed = groupList.reduce((acc, l) => acc + (l.principalAmount || 0), 0);
  const groupOutstanding = groupList.reduce((acc, l) => acc + (l.outstandingAmount || 0), 0);
  const groupPending = groupList.filter((l) => l.status === 'Pending Approval').length;

  // 2. Business Loans
  const bizAll = businessLoanService.getLoans();
  const bizList = branchId
    ? bizAll.filter((b) => matchesCollectionBranch(branchId, b.branchId, b.branchName, branches))
    : bizAll;
  const bizCount = bizList.length;
  const bizDisbursed = bizList.reduce((acc, b) => acc + (b.sanctionedAmount || 0), 0);
  const bizOutstanding = bizList.reduce((acc, b) => acc + (b.pendingOutstandingBalance || 0), 0);
  const bizPending = bizList.filter((b) => b.status === 'SUBMITTED_BY_CRO' || b.status === 'BRANCH_VERIFIED').length;

  // 3. Gold Loans
  const goldAll = goldLoanService.getLoans();
  const goldList = branchId
    ? goldAll.filter((g) => matchesCollectionBranch(branchId, g.branchId, g.branchName, branches))
    : goldAll;
  const goldCount = goldList.length;
  const goldDisbursed = goldList.reduce((acc, g) => acc + (g.sanctionedLoanAmount || 0), 0);
  const goldOutstanding = goldList.reduce((acc, g) => acc + (g.status === 'REDEEMED_PACKET_RELEASED' ? 0 : g.sanctionedLoanAmount), 0);
  const goldPending = goldList.filter(
    (g) =>
      g.status === 'APPRAISED_AWAITING_VAULT' ||
      g.status === 'BM_APPROVED_PENDING_ADMIN' ||
      g.status === 'ADMIN_APPROVED_PENDING_BM_FINAL' ||
      g.status === 'READY_FOR_DISPOSAL' ||
      g.status === 'VAULT_LOCKED_PENDING_UTR'
  ).length;

  return {
    groupLoans: { count: groupCount, totalDisbursed: groupDisbursed, totalOutstanding: groupOutstanding, totalPending: groupPending },
    goldLoans: { count: goldCount, totalDisbursed: goldDisbursed, totalOutstanding: goldOutstanding, totalPending: goldPending },
    businessLoans: { count: bizCount, totalDisbursed: bizDisbursed, totalOutstanding: bizOutstanding, totalPending: bizPending },
    totalPortfolio: {
      totalLoanCount: groupCount + goldCount + bizCount,
      totalDisbursed: groupDisbursed + goldDisbursed + bizDisbursed,
      totalOutstanding: groupOutstanding + goldOutstanding + bizOutstanding,
      totalPending: groupPending + goldPending + bizPending,
    },
  };
}

// ── 8. Employee Report Row ──
export interface EmployeeReportRow {
  id: string;
  name: string;
  role: string;
  branchName: string;
  status: string;
}

export function getEmployeeReport(branchId?: string | null): EmployeeReportRow[] {
  const branches = getStoredBranches();
  const roster = getUnifiedActiveRoster(branches);
  const targetBranch =
    branchId && branchId !== 'all'
      ? branches.find((b) => {
          const f = branchId.trim().toLowerCase();
          return (
            b.id.toLowerCase() === f ||
            b.code.toLowerCase() === f ||
            b.name.toLowerCase() === f
          );
        })
      : undefined;

  const filtered =
    branchId && branchId !== 'all'
      ? roster.filter((emp) =>
          targetBranch
            ? doesEmployeeMatchBranch(emp, targetBranch)
            : matchesCollectionBranch(branchId, emp.branchId, emp.branchName, branches)
        )
      : roster;

  return filtered.map((e) => {
    const matchedBranch = branches.find((b) => doesEmployeeMatchBranch(e, b));
    return {
      id: e.id,
      name: e.name,
      role: PDF_ROLE_LABELS[e.role] || e.role,
      branchName: matchedBranch?.name || e.branchName || e.branchId || 'Main Branch',
      status: e.status,
    };
  });
}

// ── 9. Attendance Report Row ──
export interface AttendanceReportRow {
  id: string;
  employeeName: string;
  branchName: string;
  date: string;
  rawDate?: string;
  loginTime: string;
  logoutTime: string;
  status: string;
  isLatePunch?: boolean;
  gpsLocation: string;
  selfieVerified: boolean;
}

export function getAttendanceReport(branchId?: string | null): AttendanceReportRow[] {
  const attendance = getMonitoredAttendance(branchId);
  return attendance.map((a) => ({
    id: a.id,
    employeeName: a.employeeName,
    branchName: a.branchName,
    date: a.date,
    rawDate: a.rawDate,
    loginTime: a.loginTime,
    logoutTime: a.logoutTime,
    status: a.isLatePunch ? 'Absent (Late Punch)' : a.status,
    isLatePunch: Boolean(a.isLatePunch),
    gpsLocation: a.gpsLocation,
    selfieVerified: a.selfieVerified,
  }));
}

// ── 10. Branch Report Row ──
export interface BranchReportRow {
  branchId: string;
  code: string;
  name: string;
  city: string;
  manager: string;
  totalEmployees: number;
  totalCustomers: number;
  totalFDValue: number;
  totalCollections: number;
  pendingCollections: number;
  groupLoansCount: number;
  groupLoansAmount: number;
  goldLoansCount: number;
  goldLoansAmount: number;
  businessLoansCount: number;
  businessLoansAmount: number;
  totalDisbursedAmount: number;
  status: string;
}

export function getBranchReport(branchId?: string | null): BranchReportRow[] {
  const branches = getStoredBranches();
  let list = branches;
  if (branchId && branchId !== 'all') {
    list = branches.filter(
      (b) =>
        b.id.toLowerCase() === branchId.toLowerCase() ||
        b.code.toLowerCase() === branchId.toLowerCase() ||
        b.name.toLowerCase() === branchId.toLowerCase()
    );
  }

  // Merge authoritative staff directory (staff_users v3 + employees master), fixing 0 counts
  const unifiedRoster = getUnifiedActiveRoster(branches);

  // Read all Fixed Deposits
  let allFDs: any[] = [];
  try {
    allFDs = getLocalFDs();
  } catch (e) {
    console.warn('Error reading FDs for branch report', e);
  }

  // Read all Monitored Customers and Collections once
  const monitoredCusts = getMonitoredCustomers(null);
  const allMonitoredCollections = getMonitoredCollections(null, 'all');

  // Read registered customers from localStorage
  const regCusts = readReportStorageList<any>('glf_registered_customers_master');

  return list.map((b) => {
    const branchStaff = unifiedRoster.filter((emp) => doesEmployeeMatchBranch(emp, b));
    const branchManager = branchStaff.find((emp) => emp.role === 'branch_manager');
    const totalStaff = branchStaff.length > 0 ? branchStaff.length : (b.totalEmployees || 0);
    const managerName = branchManager
      ? branchManager.name
      : (b.manager && b.manager !== 'Unassigned' ? b.manager : 'Unassigned');

    const isMatch = (itemBranchId?: string, itemBranchName?: string, itemBranchCode?: string) => {
      if (branches.length === 1) return true;
      return (
        matchesCollectionBranch(b.id, itemBranchId, itemBranchName, branches) ||
        (Boolean(itemBranchCode) &&
          matchesCollectionBranch(b.id, itemBranchCode, itemBranchName, branches))
      );
    };

    // Calculate Branch FD value (exclude matured/rejected)
    const branchFDs = allFDs.filter((fd: any) => {
      if (fd.status === 'Matured & Settled' || fd.status === 'Rejected') return false;
      return isMatch(fd.branchId, fd.branchName, fd.branchCode);
    });
    const totalFDValue = branchFDs.reduce((sum: number, fd: any) => sum + (Number(fd.principal) || 0), 0);

    // Calculate Unique Customer Count
    const customerKeys = new Set<string>();
    monitoredCusts.forEach((c) => {
      if (isMatch(c.branchId, c.branchName)) {
        customerKeys.add(c.id || c.phone || c.name);
      }
    });
    regCusts.forEach((c) => {
      if (isMatch(c.branchId, c.branchName)) {
        customerKeys.add(c.id || c.phone || c.name);
      }
    });
    branchFDs.forEach((fd: any) => {
      const k = fd.investorId || fd.investorMobile || fd.investorName || fd.customerId;
      if (k) {
        customerKeys.add(k);
      }
    });
    const totalCustomers = Math.max(customerKeys.size, b.totalCustomers || 0);

    // Collections & Pending Collections
    const totalCollections = getDailyCollectionReport({
      mode: 'all',
      branchId: b.id,
      sortOrder: 'asc',
    }).totals.totalCollected;

    const pendingCollections = allMonitoredCollections.reduce((sum, c) => {
      if (!c || !matchesCollectionBranch(b.id, c.branchId, c.branchName, branches)) {
        return sum;
      }
      const pendingAmt = Number(c.pendingAmount) || 0;
      const isPendingRec =
        c.status === 'nc' || c.status === 'pending' || c.status === 'partial' || c.status === 'delayed';
      if (pendingAmt > 0) return sum + pendingAmt;
      if (isPendingRec) return sum + (Number(c.expectedAmount || c.dueAmount) || 0);
      return sum;
    }, 0);

    // Loan vertical breakdown (Group Loans, Gold Loans, Business Loans)
    const portfolio = getBranchLoanPortfolioSummary(b.id);

    return {
      branchId: b.id,
      code: b.code,
      name: b.name,
      city: b.city,
      manager: managerName,
      totalEmployees: totalStaff,
      totalCustomers,
      totalFDValue,
      totalCollections,
      pendingCollections,
      groupLoansCount: portfolio.groupLoans.count,
      groupLoansAmount: portfolio.groupLoans.totalDisbursed,
      goldLoansCount: portfolio.goldLoans.count,
      goldLoansAmount: portfolio.goldLoans.totalDisbursed,
      businessLoansCount: portfolio.businessLoans.count,
      businessLoansAmount: portfolio.businessLoans.totalDisbursed,
      totalDisbursedAmount: portfolio.totalPortfolio.totalDisbursed,
      status: b.status,
    };
  });
}

// ══════════════════════════════════════════════════════════
// 11. ADVANCE COLLECTION REPORT (DEDICATED BM & ADMIN TRACKER)
// Captures every Advance Collection from Group Loans (AdvanceCollectionPage)
// and Business Loans (collectionType === 'ADVANCE') with Member, Collector,
// Amount, Date, Exact Time, Receipt & Mode breakdown.
// ══════════════════════════════════════════════════════════

export interface AdvanceCollectionReportRow {
  id: string;
  rawDate: string;
  dateDisplay: string;
  dayOfWeek: string;
  time: string;
  receiptNumber: string;
  loanId: string;
  loanVertical: 'Group Loan' | 'Business Loan';
  groupName: string;
  centerName: string;
  customerId: string;
  customerName: string;
  customerPhone: string;
  collectedBy: string;
  collectorId?: string;
  regularEmi: number;
  advanceAmount: number;
  excessAboveEmi: number;
  installmentsCovered: number;
  paymentMode: string;
  branchId: string;
  branchName: string;
  remarks: string;
  status: 'Advance';
}

export interface AdvanceCollectorSummary {
  collectorName: string;
  collectorId?: string;
  branchName: string;
  receiptCount: number;
  uniqueMembersCount: number;
  totalAdvanceAmount: number;
  cashAmount: number;
  digitalAmount: number;
  latestDateDisplay: string;
  latestTime: string;
}

export interface AdvanceMemberSummary {
  customerId: string;
  customerName: string;
  customerPhone: string;
  groupName: string;
  loanId: string;
  branchName: string;
  collectors: string[];
  receiptCount: number;
  totalAdvanceAmount: number;
  latestDateDisplay: string;
  latestTime: string;
}

export interface AdvanceCollectionReportResult {
  rows: AdvanceCollectionReportRow[];
  collectorSummaries: AdvanceCollectorSummary[];
  memberSummaries: AdvanceMemberSummary[];
  availableGroups: string[];
  availableCollectors: string[];
  recordedDates: string[];
  periodLabel: string;
  startDateLabel: string;
  endDateLabel: string;
  totals: {
    totalReceipts: number;
    totalAdvanceAmount: number;
    todayAdvanceAmount: number;
    uniqueMembersCount: number;
    recordedDays: number;
    cashAdvance: number;
    digitalAdvance: number;
    activeCollectorsCount: number;
    activeGroupsCount: number;
  };
}

export function getAdvanceCollectionReport(
  options: CollectionReportOptions = {}
): AdvanceCollectionReportResult {
  const todayStr = getTodayStr();
  const mode: CollectionReportPeriodMode = options.mode ?? 'all';
  const sortOrder: 'asc' | 'desc' = options.sortOrder ?? 'desc';
  const monthStr =
    options.month && /^\d{4}-\d{2}$/.test(options.month) ? options.month : todayStr.slice(0, 7);

  const branches = getStoredBranches();
  const groups = getBranchCollectionGroups(null);
  const customers = getMonitoredCustomers(null);
  const loans = getMonitoredLoans(null);

  const groupNameById = new Map<string, string>();
  groups.forEach((g) => {
    if (g?.id && g?.name) groupNameById.set(g.id.trim().toLowerCase(), g.name);
  });

  const customerMap = new Map<string, (typeof customers)[number]>();
  customers.forEach((c) => {
    if (c?.id) customerMap.set(c.id.trim().toLowerCase(), c);
  });

  const loanMap = new Map<string, (typeof loans)[number]>();
  loans.forEach((l) => {
    if (l?.id) loanMap.set(l.id.trim().toLowerCase(), l);
  });

  const allRows: AdvanceCollectionReportRow[] = [];
  const seenReceipts = new Set<string>();

  const registerRow = (row: AdvanceCollectionReportRow, dedupKey: string) => {
    const cleanReceipt = (row.receiptNumber || '').trim().toLowerCase();
    const receiptKey =
      cleanReceipt && cleanReceipt !== 'pending' && cleanReceipt !== '-'
        ? `adv-rcpt:${cleanReceipt}`
        : dedupKey;
    if (seenReceipts.has(receiptKey)) return;
    seenReceipts.add(receiptKey);
    allRows.push(row);
  };

  // 1. Group Loan Advance Collections (glf_monitored_collections_master)
  const monitoredCols = getMonitoredCollections(null, 'all');
  for (const col of monitoredCols) {
    if (!col || !matchesCollectionBranch(options.branchId, col.branchId, col.branchName, branches)) {
      continue;
    }
    const split = computeCollectionSplit(col);
    const dueNum = Number(col.dueAmount ?? col.expectedAmount) || 0;
    const collectedNum = Number(col.collectedAmount) || 0;

    if (!split.isAdvanceRecord && split.advanceAmount <= 0) continue;

    const cust = col.customerId ? customerMap.get(col.customerId.trim().toLowerCase()) : undefined;
    const loan = col.loanId ? loanMap.get(col.loanId.trim().toLowerCase()) : undefined;
    const advAmt = split.advanceAmount > 0 ? split.advanceAmount : collectedNum;
    if (advAmt <= 0) continue;

    const rawDate = normalizeCollectionDateToYmd(col.date);
    const { dateDisplay, dayOfWeek } = formatAttendanceDateDisplay(rawDate);
    const branchInfo = resolveCollectionBranch(col.branchId, col.branchName, branches);
    const resolvedGroup =
      (col.groupName || '').trim() ||
      (col.groupId ? groupNameById.get(col.groupId.trim().toLowerCase()) : undefined) ||
      (cust?.groupName || '').trim() ||
      (col.areaRoute || '').trim() ||
      'General Group';
    const regularEmi = dueNum || loan?.weeklyAmount || 0;

    registerRow(
      {
        id: col.id,
        rawDate,
        dateDisplay,
        dayOfWeek,
        time: extractCollectionTimeLabel(col.date, col.time),
        receiptNumber:
          col.receiptNumber && col.receiptNumber !== 'Pending'
            ? col.receiptNumber
            : `RCP-ADV-${col.id.slice(-4)}`,
        loanId: col.loanId || loan?.id || '-',
        loanVertical: 'Group Loan',
        groupName: resolvedGroup,
        centerName: (col.area || col.areaRoute || cust?.centerName || resolvedGroup).trim(),
        customerId: col.customerId || cust?.id || '-',
        customerName: (col.customerName || cust?.name || 'Registered Member').trim(),
        customerPhone: (col.customerPhone || cust?.phone || '').trim() || '-',
        collectedBy: (col.agentName || '').trim() || 'Branch Staff',
        collectorId: col.agentId,
        regularEmi,
        advanceAmount: advAmt,
        excessAboveEmi: regularEmi > 0 ? Math.max(0, advAmt - regularEmi) : advAmt,
        installmentsCovered:
          regularEmi > 0 ? Math.max(1, Math.round((advAmt / regularEmi) * 10) / 10) : 1,
        paymentMode: (col.paymentMode || 'Cash').replace(/\s*\(Advance Collection\)\s*/i, '').trim(),
        branchId: branchInfo.branchId,
        branchName: branchInfo.branchName,
        remarks: (col.ncRemarks || 'Advance collection payment received').trim(),
        status: 'Advance',
      },
      `gl-adv:${col.id}`
    );
  }

  // 2. Business Loan Advance Collections
  let bizLoans: ReturnType<typeof businessLoanService.getLoans> = [];
  try {
    bizLoans = businessLoanService.getLoans();
  } catch {}
  for (const loan of bizLoans) {
    if (!loan || !matchesCollectionBranch(options.branchId, loan.branchId, loan.branchName, branches)) {
      continue;
    }
    const branchInfo = resolveCollectionBranch(loan.branchId, loan.branchName, branches);
    const groupLabel = loan.businessName ? `Business: ${loan.businessName}` : 'Business Loan';
    for (const rec of loan.collections || []) {
      if (rec.collectionType !== 'ADVANCE') continue;
      const advAmt = Number(rec.amountPaid) || 0;
      if (advAmt <= 0) continue;

      const rawDate = normalizeCollectionDateToYmd(rec.collectionDate);
      const { dateDisplay, dayOfWeek } = formatAttendanceDateDisplay(rawDate);
      const regularEmi = Number(loan.exactEmiPerPeriod) || 0;

      registerRow(
        {
          id: rec.id || `BL-ADV-${loan.id}-${rec.receiptNo}`,
          rawDate,
          dateDisplay,
          dayOfWeek,
          time: extractCollectionTimeLabel(rec.collectionDate),
          receiptNumber: rec.receiptNo || '-',
          loanId: rec.loanId || loan.id,
          loanVertical: 'Business Loan',
          groupName: groupLabel,
          centerName: loan.shopAddress || branchInfo.branchName,
          customerId: loan.id,
          customerName: loan.customerName || 'Business Borrower',
          customerPhone: loan.primaryMobile || '-',
          collectedBy:
            (rec.collectedByCroName || loan.originatingCroName || '').trim() || 'Branch CRO',
          collectorId: rec.collectedByCroId || loan.originatingCroId,
          regularEmi,
          advanceAmount: advAmt,
          excessAboveEmi: regularEmi > 0 ? Math.max(0, advAmt - regularEmi) : advAmt,
          installmentsCovered: Number(rec.installmentsCovered) || 1,
          paymentMode: rec.paymentMode || 'CASH',
          branchId: branchInfo.branchId,
          branchName: branchInfo.branchName,
          remarks: (rec.notes || 'Business Loan Advance Collection').trim(),
          status: 'Advance',
        },
        `bl-adv:${loan.id}:${rec.id || rec.receiptNo}`
      );
    }
  }

  const todayAdvanceAmount = allRows.reduce(
    (sum, r) => (r.rawDate === todayStr ? sum + r.advanceAmount : sum),
    0
  );

  const yesterdayStr = getYesterdayStr();
  const targetSpecificDate =
    options.date && parseLocalYmd(options.date) ? options.date : todayStr;

  const periodScopedRows = allRows.filter((r) => {
    if (mode === 'today') return r.rawDate === todayStr;
    if (mode === 'yesterday') return r.rawDate === yesterdayStr;
    if (mode === 'date') return r.rawDate === targetSpecificDate;
    if (mode === 'month') return r.rawDate.startsWith(`${monthStr}-`);
    return true;
  });

  let periodLabel = '';
  let startDateLabel = '';
  let endDateLabel = '';

  if (mode === 'today') {
    const disp = formatAttendanceDateDisplay(todayStr).dateDisplay;
    periodLabel = `Today (${disp})`;
    startDateLabel = disp;
    endDateLabel = disp;
  } else if (mode === 'yesterday') {
    const disp = formatAttendanceDateDisplay(yesterdayStr).dateDisplay;
    periodLabel = `Yesterday (${disp})`;
    startDateLabel = disp;
    endDateLabel = disp;
  } else if (mode === 'date') {
    const disp = formatAttendanceDateDisplay(targetSpecificDate).dateDisplay;
    periodLabel = disp;
    startDateLabel = disp;
    endDateLabel = disp;
  } else if (mode === 'month') {
    const bounds = getMonthBounds(monthStr);
    periodLabel = bounds.monthLabel;
    startDateLabel = bounds.startDateLabel;
    endDateLabel = bounds.endDateLabel;
  } else {
    periodLabel = 'All-Time Advance Register';
    const sortedDates = Array.from(new Set(periodScopedRows.map((r) => r.rawDate))).sort((a, b) =>
      a.localeCompare(b)
    );
    if (sortedDates.length > 0) {
      startDateLabel = formatAttendanceDateDisplay(sortedDates[0]).dateDisplay;
      endDateLabel = formatAttendanceDateDisplay(sortedDates[sortedDates.length - 1]).dateDisplay;
    } else {
      startDateLabel = formatAttendanceDateDisplay(todayStr).dateDisplay;
      endDateLabel = startDateLabel;
    }
  }

  const availableGroups = Array.from(
    new Set(periodScopedRows.map((r) => r.groupName).filter(Boolean))
  ).sort((a, b) => a.localeCompare(b));

  const availableCollectors = Array.from(
    new Set(periodScopedRows.map((r) => r.collectedBy).filter(Boolean))
  ).sort((a, b) => a.localeCompare(b));

  const gFilter = (options.groupFilter || '').trim();
  const cFilter = (options.collectorFilter || '').trim();

  const filteredRows = periodScopedRows.filter((r) => {
    if (gFilter && gFilter !== 'all' && r.groupName !== gFilter) return false;
    if (cFilter && cFilter !== 'all' && r.collectedBy !== cFilter) return false;
    return true;
  });

  const rows = [...filteredRows].sort((a, b) => {
    const dateDiff =
      sortOrder === 'asc'
        ? a.rawDate.localeCompare(b.rawDate)
        : b.rawDate.localeCompare(a.rawDate);
    if (dateDiff !== 0) return dateDiff;
    const tDiff = collectionTimeSortScore(b.time) - collectionTimeSortScore(a.time);
    if (tDiff !== 0) return sortOrder === 'desc' ? tDiff : -tDiff;
    return a.customerName.localeCompare(b.customerName);
  });

  const collectorMap = new Map<
    string,
    {
      collectorName: string;
      collectorId?: string;
      branchName: string;
      receiptCount: number;
      membersSet: Set<string>;
      totalAdvanceAmount: number;
      cashAmount: number;
      digitalAmount: number;
      latestRawDate: string;
      latestDateDisplay: string;
      latestTime: string;
    }
  >();

  const memberMap = new Map<
    string,
    {
      customerId: string;
      customerName: string;
      customerPhone: string;
      groupName: string;
      loanId: string;
      branchName: string;
      collectorsSet: Set<string>;
      receiptCount: number;
      totalAdvanceAmount: number;
      latestRawDate: string;
      latestDateDisplay: string;
      latestTime: string;
    }
  >();

  let totalAdvanceAmount = 0;
  let cashAdvance = 0;
  let digitalAdvance = 0;

  for (const r of rows) {
    totalAdvanceAmount += r.advanceAmount;
    const isDigital = isDigitalPaymentMode(r.paymentMode);
    if (isDigital) digitalAdvance += r.advanceAmount;
    else cashAdvance += r.advanceAmount;

    const cKey = `${r.collectedBy.trim().toLowerCase()}::${r.branchName.trim().toLowerCase()}`;
    let cEntry = collectorMap.get(cKey);
    if (!cEntry) {
      cEntry = {
        collectorName: r.collectedBy,
        collectorId: r.collectorId,
        branchName: r.branchName,
        receiptCount: 0,
        membersSet: new Set<string>(),
        totalAdvanceAmount: 0,
        cashAmount: 0,
        digitalAmount: 0,
        latestRawDate: r.rawDate,
        latestDateDisplay: r.dateDisplay,
        latestTime: r.time,
      };
      collectorMap.set(cKey, cEntry);
    }
    cEntry.receiptCount++;
    cEntry.membersSet.add(r.customerId || r.customerName);
    cEntry.totalAdvanceAmount += r.advanceAmount;
    if (isDigital) cEntry.digitalAmount += r.advanceAmount;
    else cEntry.cashAmount += r.advanceAmount;
    if (r.rawDate >= cEntry.latestRawDate) {
      cEntry.latestRawDate = r.rawDate;
      cEntry.latestDateDisplay = r.dateDisplay;
      if (r.time && r.time !== '—') cEntry.latestTime = r.time;
    }

    const mKey = `${(r.customerId || r.customerName).trim().toLowerCase()}::${r.loanId.trim().toLowerCase()}`;
    let mEntry = memberMap.get(mKey);
    if (!mEntry) {
      mEntry = {
        customerId: r.customerId,
        customerName: r.customerName,
        customerPhone: r.customerPhone,
        groupName: r.groupName,
        loanId: r.loanId,
        branchName: r.branchName,
        collectorsSet: new Set<string>(),
        receiptCount: 0,
        totalAdvanceAmount: 0,
        latestRawDate: r.rawDate,
        latestDateDisplay: r.dateDisplay,
        latestTime: r.time,
      };
      memberMap.set(mKey, mEntry);
    }
    mEntry.receiptCount++;
    mEntry.totalAdvanceAmount += r.advanceAmount;
    mEntry.collectorsSet.add(r.collectedBy);
    if (r.rawDate >= mEntry.latestRawDate) {
      mEntry.latestRawDate = r.rawDate;
      mEntry.latestDateDisplay = r.dateDisplay;
      if (r.time && r.time !== '—') mEntry.latestTime = r.time;
    }
  }

  const collectorSummaries: AdvanceCollectorSummary[] = Array.from(collectorMap.values())
    .sort((a, b) => b.totalAdvanceAmount - a.totalAdvanceAmount)
    .map((c) => ({
      collectorName: c.collectorName,
      collectorId: c.collectorId,
      branchName: c.branchName,
      receiptCount: c.receiptCount,
      uniqueMembersCount: c.membersSet.size,
      totalAdvanceAmount: c.totalAdvanceAmount,
      cashAmount: c.cashAmount,
      digitalAmount: c.digitalAmount,
      latestDateDisplay: c.latestDateDisplay,
      latestTime: c.latestTime,
    }));

  const memberSummaries: AdvanceMemberSummary[] = Array.from(memberMap.values())
    .sort((a, b) => b.totalAdvanceAmount - a.totalAdvanceAmount)
    .map((m) => ({
      customerId: m.customerId,
      customerName: m.customerName,
      customerPhone: m.customerPhone,
      groupName: m.groupName,
      loanId: m.loanId,
      branchName: m.branchName,
      collectors: Array.from(m.collectorsSet),
      receiptCount: m.receiptCount,
      totalAdvanceAmount: m.totalAdvanceAmount,
      latestDateDisplay: m.latestDateDisplay,
      latestTime: m.latestTime,
    }));

  const recordedDates = Array.from(new Set(rows.map((r) => r.rawDate))).sort((a, b) =>
    a.localeCompare(b)
  );

  return {
    rows,
    collectorSummaries,
    memberSummaries,
    availableGroups,
    availableCollectors,
    recordedDates,
    periodLabel,
    startDateLabel,
    endDateLabel,
    totals: {
      totalReceipts: rows.length,
      totalAdvanceAmount,
      todayAdvanceAmount,
      uniqueMembersCount: memberMap.size,
      recordedDays: recordedDates.length,
      cashAdvance,
      digitalAdvance,
      activeCollectorsCount: collectorMap.size,
      activeGroupsCount: new Set(rows.map((r) => r.groupName)).size,
    },
  };
}
