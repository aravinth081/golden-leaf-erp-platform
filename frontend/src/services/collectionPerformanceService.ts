// ──────────────────────────────────────────────────
// Golden Leaf Finance — Real-Time Collection Analytics Service
// Computes Today Collection, Branch-wise Collection, and Monthly Collection Performance
// strictly from live monitored collections, Business Loan repayments, and Gold Loan
// interest/redemption receipts (zero hardcoded/fake numbers).
// ──────────────────────────────────────────────────

import { getStoredBranches, type DetailedBranch } from './branchService';
import { matchBranchId } from './creditManagerService';
import {
  getMonitoredCollections,
  getMonitoredLoans,
  refreshMonitoringDataFromCloud,
  type MonitoredCollection,
  type MonitoredLoan,
} from './monitoringDataService';
import { businessLoanService } from './businessLoanService';
import type { BusinessLoanRecord } from '../types/businessLoan.types';
import { goldLoanService } from './goldLoanService';
import type { GoldLoanRecord } from '../types/goldLoan.types';
import { isAllBranchesValue } from '../utils/branchScope';

export type CollectionLoanSourceType = 'GROUP' | 'BUSINESS' | 'GOLD';

export interface NormalizedCollectionEntry {
  id: string;
  receiptNumber?: string;
  loanId?: string;
  sourceType: CollectionLoanSourceType;
  branchId: string;
  branchName: string;
  branchCode?: string;
  ymd: string; // YYYY-MM-DD
  expectedAmount: number;
  collectedAmount: number;
  pendingAmount: number;
  advanceAmount: number;
  status: string;
  paymentMode: string;
  isAdvanceOnly: boolean;
  isDelayedOrNc: boolean;
}

export interface TodayCollectionMetrics {
  todayYmd: string;
  collectedAmount: number;
  demandTargetAmount: number;
  pendingAmount: number;
  advanceAmount: number;
  cashAmount: number;
  upiBankAmount: number;
  achievementPercent: number;
  entriesCount: number;
  collectedReceiptsCount: number;
  ncCount: number;
  groupCollected: number;
  businessCollected: number;
  goldCollected: number;
}

export interface BranchCollectionPerformanceRow {
  branchId: string;
  branchCode: string;
  branchName: string;
  city: string;
  managerName: string;
  todayCollected: number;
  todayTarget: number;
  todayPending: number;
  todayAchievementPercent: number;
  todayReceiptsCount: number;
  monthCollected: number;
  monthTarget: number;
  monthAchievementPercent: number;
  monthReceiptsCount: number;
  activeLoanCount: number;
  status: 'Excellent' | 'Good' | 'Operational';
}

export interface MonthlyDailyCollectionPoint {
  dayNum: number;
  dateLabel: string;
  ymd: string;
  collected: number;
  target: number;
  pending: number;
  groupAmount: number;
  businessAmount: number;
  goldAmount: number;
  receiptsCount: number;
}

export interface MonthlyCollectionPerformanceMetrics {
  monthKey: string; // YYYY-MM
  monthLabel: string;
  monthCollected: number;
  monthTarget: number;
  monthPending: number;
  monthAdvance: number;
  monthAchievementPercent: number;
  previousMonthCollected: number;
  monthOverMonthPercent: number | null;
  activeCollectionDays: number;
  dailyAverage: number;
  peakDayLabel: string;
  peakDayAmount: number;
  totalReceiptsCount: number;
  groupCollected: number;
  businessCollected: number;
  goldCollected: number;
  dailySeries: MonthlyDailyCollectionPoint[];
}

export interface CollectionAnalyticsDataset {
  branches?: DetailedBranch[];
  monitoredCollections?: MonitoredCollection[];
  monitoredLoans?: MonitoredLoan[];
  businessLoans?: BusinessLoanRecord[];
  goldLoans?: GoldLoanRecord[];
}

const MONTH_NAMES_SHORT = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const MONTH_NAMES_FULL = [
  'January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December',
];

export function getLocalYmd(date: Date = new Date()): string {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
}

/**
 * Parses ISO (YYYY-MM-DD...), "Today", "Tomorrow", and Indian en-IN timestamps ("27/12/2026, 6:15:00 pm" or "27-12-2026").
 */
export function parseFlexibleYmd(raw?: string | null, referenceDate: Date = new Date()): string | null {
  const val = String(raw || '').trim();
  if (!val) return null;

  const lower = val.toLowerCase();
  if (lower === 'today') return getLocalYmd(referenceDate);
  if (lower === 'tomorrow') {
    const t = new Date(referenceDate);
    t.setDate(t.getDate() + 1);
    return getLocalYmd(t);
  }

  // ISO prefix: YYYY-MM-DD
  const isoMatch = val.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/);
  if (isoMatch) {
    const year = Number(isoMatch[1]);
    const month = Number(isoMatch[2]);
    const day = Number(isoMatch[3]);
    if (month >= 1 && month <= 12 && day >= 1 && day <= 31) {
      return `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
    }
  }

  // Indian DD/MM/YYYY or DD-MM-YYYY (e.g. from toLocaleString('en-IN') / DD-MM-YYYY)
  const dmyMatch = val.match(/^(\d{1,2})[/-](\d{1,2})[/-](\d{4})/);
  if (dmyMatch) {
    const p1 = Number(dmyMatch[1]);
    const p2 = Number(dmyMatch[2]);
    const year = Number(dmyMatch[3]);
    // Treat p1/p2 as DD/MM unless p2 > 12 (which implies MM/DD)
    const day = p2 > 12 ? p2 : p1;
    const month = p2 > 12 ? p1 : p2;
    if (month >= 1 && month <= 12 && day >= 1 && day <= 31) {
      return `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
    }
  }

  const parsed = new Date(val);
  if (!Number.isNaN(parsed.getTime())) {
    return getLocalYmd(parsed);
  }

  return null;
}

function isDigitalMode(mode?: string | null): boolean {
  const m = String(mode || '').toLowerCase();
  return (
    m.includes('upi') ||
    m.includes('online') ||
    m.includes('bank') ||
    m.includes('neft') ||
    m.includes('imps') ||
    m.includes('rtgs') ||
    m.includes('gpay') ||
    m.includes('phonepe')
  );
}

function normalizeScopeBranch(branchScope?: string | null): string | null {
  const clean = String(branchScope || '').trim();
  if (!clean || isAllBranchesValue(clean)) return null;
  return clean;
}

function matchesBranchRecord(branch: Pick<DetailedBranch, 'id' | 'code' | 'name'>, entry: { branchId?: string; branchCode?: string; branchName?: string }): boolean {
  return Boolean(
    (entry.branchId && (matchBranchId(branch.id, entry.branchId) || (branch.code && matchBranchId(branch.code, entry.branchId)) || matchBranchId(branch.name, entry.branchId))) ||
    (entry.branchCode && ((branch.code && matchBranchId(branch.code, entry.branchCode)) || matchBranchId(branch.id, entry.branchCode))) ||
    (entry.branchName && (matchBranchId(branch.name, entry.branchName) || matchBranchId(branch.id, entry.branchName)))
  );
}

function entryMatchesScope(
  scope: string | null,
  branches: DetailedBranch[],
  entry: { branchId?: string; branchCode?: string; branchName?: string }
): boolean {
  if (!scope) return true;
  if (
    (entry.branchId && matchBranchId(scope, entry.branchId)) ||
    (entry.branchCode && matchBranchId(scope, entry.branchCode)) ||
    (entry.branchName && matchBranchId(scope, entry.branchName))
  ) {
    return true;
  }
  const targetBranch = branches.find(
    (b) =>
      matchBranchId(scope, b.id) ||
      (b.code ? matchBranchId(scope, b.code) : false) ||
      matchBranchId(scope, b.name)
  );
  return targetBranch ? matchesBranchRecord(targetBranch, entry) : false;
}

function readDataset(dataset?: CollectionAnalyticsDataset): Required<CollectionAnalyticsDataset> {
  const hasStorage = typeof localStorage !== 'undefined';
  return {
    branches: dataset?.branches ?? (hasStorage ? getStoredBranches().filter(Boolean) : []),
    monitoredCollections:
      dataset?.monitoredCollections ?? (hasStorage ? getMonitoredCollections(null, 'all').filter(Boolean) : []),
    monitoredLoans: dataset?.monitoredLoans ?? (hasStorage ? getMonitoredLoans(null).filter(Boolean) : []),
    businessLoans: dataset?.businessLoans ?? businessLoanService.getLoans().filter(Boolean),
    goldLoans: dataset?.goldLoans ?? goldLoanService.getLoans().filter(Boolean),
  };
}

/**
 * Unifies Group/Field monitored collections, Business Loan repayments, and Gold Loan
 * interest/redemption receipts into a single deduplicated ledger stream.
 */
export function buildUnifiedCollectionEntries(
  branchScope?: string | null,
  dataset?: CollectionAnalyticsDataset,
  referenceDate: Date = new Date()
): NormalizedCollectionEntry[] {
  const { branches, monitoredCollections, monitoredLoans, businessLoans, goldLoans } = readDataset(dataset);
  const scope = normalizeScopeBranch(branchScope);

  const closedLoanIds = new Set(
    monitoredLoans
      .filter((l) => l && l.status === 'Closed' && entryMatchesScope(scope, branches, l))
      .map((l) => l.id)
  );

  const entries: NormalizedCollectionEntry[] = [];
  const seenReceipts = new Set<string>();

  for (const col of monitoredCollections) {
    if (!col) continue;
    if (col.loanId && closedLoanIds.has(col.loanId)) continue;
    if (!entryMatchesScope(scope, branches, col)) continue;

    const ymd = parseFlexibleYmd(col.date, referenceDate);
    if (!ymd) continue;

    const status = String(col.status || '').toLowerCase();
    const collected = Math.max(0, Number(col.collectedAmount) || 0);
    const due = Math.max(0, Number(col.dueAmount ?? col.expectedAmount ?? 0));
    const pending = Math.max(0, Number(col.pendingAmount ?? Math.max(0, due - collected)));
    const adv = Math.max(0, Number(col.advanceAmount) || (status === 'advance' ? collected : 0));
    const receipt = String(col.receiptNumber || '').trim();
    if (receipt) seenReceipts.add(receipt.toLowerCase());

    entries.push({
      id: col.id,
      receiptNumber: receipt || undefined,
      loanId: col.loanId,
      sourceType: 'GROUP',
      branchId: col.branchId || '',
      branchName: col.branchName || '',
      branchCode: col.branchCode,
      ymd,
      expectedAmount: due,
      collectedAmount: status === 'advance' ? 0 : collected,
      pendingAmount: pending,
      advanceAmount: adv,
      status,
      paymentMode: col.paymentMode || 'Cash',
      isAdvanceOnly: status === 'advance',
      isDelayedOrNc: status === 'nc' || status === 'delayed',
    });
  }

  for (const bl of businessLoans) {
    if (!bl || !Array.isArray(bl.collections)) continue;
    if (!entryMatchesScope(scope, branches, bl)) continue;

    for (const item of bl.collections) {
      if (!item) continue;
      const receipt = String(item.receiptNo || '').trim();
      if (receipt && seenReceipts.has(receipt.toLowerCase())) continue;
      const ymd = parseFlexibleYmd(item.collectionDate, referenceDate);
      if (!ymd) continue;
      const amount = Math.max(0, Number(item.amountPaid) || 0);
      if (amount <= 0) continue;
      if (receipt) seenReceipts.add(receipt.toLowerCase());

      entries.push({
        id: item.id || `${bl.id}-${ymd}-${amount}`,
        receiptNumber: receipt || undefined,
        loanId: bl.id,
        sourceType: 'BUSINESS',
        branchId: bl.branchId || '',
        branchName: bl.branchName || '',
        ymd,
        expectedAmount: amount,
        collectedAmount: amount,
        pendingAmount: 0,
        advanceAmount: 0,
        status: 'collected',
        paymentMode: item.paymentMode || 'Cash',
        isAdvanceOnly: false,
        isDelayedOrNc: false,
      });
    }
  }

  for (const gl of goldLoans) {
    if (!gl) continue;
    if (!entryMatchesScope(scope, branches, gl)) continue;

    if (Array.isArray(gl.interestPayments)) {
      for (const ip of gl.interestPayments) {
        if (!ip) continue;
        const receipt = String(ip.receiptNo || '').trim();
        if (receipt && seenReceipts.has(receipt.toLowerCase())) continue;
        const ymd = parseFlexibleYmd(ip.paymentDate, referenceDate);
        if (!ymd) continue;
        const amount = Math.max(0, Number(ip.interestAmountPaid) || 0);
        if (amount <= 0) continue;
        if (receipt) seenReceipts.add(receipt.toLowerCase());

        entries.push({
          id: ip.id || `${gl.id}-int-${ymd}`,
          receiptNumber: receipt || undefined,
          loanId: gl.id,
          sourceType: 'GOLD',
          branchId: gl.branchId || '',
          branchName: gl.branchName || '',
          ymd,
          expectedAmount: amount,
          collectedAmount: amount,
          pendingAmount: 0,
          advanceAmount: 0,
          status: 'collected',
          paymentMode: ip.paymentMode || 'Cash',
          isAdvanceOnly: false,
          isDelayedOrNc: false,
        });
      }
    }

    if (gl.redemption && Number(gl.redemption.totalSettledAmount) > 0) {
      const rr = gl.redemption;
      const receipt = String(rr.receiptNo || rr.nocCertificateNo || '').trim();
      if (!receipt || !seenReceipts.has(receipt.toLowerCase())) {
        const ymd = parseFlexibleYmd(rr.redemptionDate, referenceDate);
        if (ymd) {
          const amount = Math.max(0, Number(rr.totalSettledAmount) || 0);
          if (receipt) seenReceipts.add(receipt.toLowerCase());
          entries.push({
            id: `${gl.id}-redemption-${ymd}`,
            receiptNumber: receipt || undefined,
            loanId: gl.id,
            sourceType: 'GOLD',
            branchId: gl.branchId || '',
            branchName: gl.branchName || '',
            ymd,
            expectedAmount: amount,
            collectedAmount: amount,
            pendingAmount: 0,
            advanceAmount: 0,
            status: 'collected',
            paymentMode: 'Cash / Bank',
            isAdvanceOnly: false,
            isDelayedOrNc: false,
          });
        }
      }
    }
  }

  return entries;
}

export function computeTodayCollectionSummary(
  branchScope?: string | null,
  dataset?: CollectionAnalyticsDataset,
  referenceDate: Date = new Date()
): TodayCollectionMetrics {
  const entries = buildUnifiedCollectionEntries(branchScope, dataset, referenceDate);
  const todayYmd = getLocalYmd(referenceDate);

  let collectedAmount = 0;
  let pendingAmount = 0;
  let advanceAmount = 0;
  let cashAmount = 0;
  let upiBankAmount = 0;
  let entriesCount = 0;
  let collectedReceiptsCount = 0;
  let ncCount = 0;
  let groupCollected = 0;
  let businessCollected = 0;
  let goldCollected = 0;

  for (const entry of entries) {
    if (entry.advanceAmount > 0 && entry.ymd === todayYmd) {
      advanceAmount += entry.advanceAmount;
    }

    if (entry.ymd === todayYmd) {
      entriesCount += 1;
      if (entry.collectedAmount > 0) {
        collectedAmount += entry.collectedAmount;
        collectedReceiptsCount += 1;
        if (isDigitalMode(entry.paymentMode)) {
          upiBankAmount += entry.collectedAmount;
        } else {
          cashAmount += entry.collectedAmount;
        }
        if (entry.sourceType === 'BUSINESS') businessCollected += entry.collectedAmount;
        else if (entry.sourceType === 'GOLD') goldCollected += entry.collectedAmount;
        else groupCollected += entry.collectedAmount;
      }
    }

    if (entry.isDelayedOrNc && entry.ymd <= todayYmd) {
      ncCount += 1;
    }

    if (!entry.isAdvanceOnly && entry.status !== 'collected' && entry.pendingAmount > 0 && entry.ymd <= todayYmd) {
      pendingAmount += entry.pendingAmount;
    }
  }

  const demandTargetAmount = collectedAmount + pendingAmount;
  const achievementPercent = demandTargetAmount > 0
    ? Math.round((collectedAmount / demandTargetAmount) * 1000) / 10
    : (collectedAmount > 0 ? 100 : 0);

  return {
    todayYmd,
    collectedAmount,
    demandTargetAmount,
    pendingAmount,
    advanceAmount,
    cashAmount,
    upiBankAmount,
    achievementPercent,
    entriesCount,
    collectedReceiptsCount,
    ncCount,
    groupCollected,
    businessCollected,
    goldCollected,
  };
}

export function computeBranchWiseCollectionSummary(
  branchScope?: string | null,
  dataset?: CollectionAnalyticsDataset,
  referenceDate: Date = new Date()
): BranchCollectionPerformanceRow[] {
  const fullData = readDataset(dataset);
  const scope = normalizeScopeBranch(branchScope);
  const todayYmd = getLocalYmd(referenceDate);
  const currentMonthKey = todayYmd.slice(0, 7);

  const activeBranches = fullData.branches.filter((b) => {
    if (!b || b.status !== 'Active') return false;
    if (!scope) return true;
    return (
      matchBranchId(scope, b.id) ||
      (b.code ? matchBranchId(scope, b.code) : false) ||
      matchBranchId(scope, b.name)
    );
  });

  const allEntries = buildUnifiedCollectionEntries('all', fullData, referenceDate);

  let staffProfiles: any[] = [];
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      const stored =
        localStorage.getItem('glf_staff_profiles_master_v3') ||
        localStorage.getItem('glf_staff_profiles_master');
      if (stored) {
        const parsed = JSON.parse(stored);
        if (Array.isArray(parsed)) {
          staffProfiles = parsed.filter((p: any) => p && !p.deletedAt);
        }
      }
    }
  } catch {
    // ignore storage read error
  }

  return activeBranches
    .map((branch) => {
      const branchEntries = allEntries.filter((e) => matchesBranchRecord(branch, e));
      let todayCollected = 0;
      let todayPending = 0;
      let todayReceiptsCount = 0;
      let monthCollected = 0;
      let monthPending = 0;
      let monthReceiptsCount = 0;

      for (const e of branchEntries) {
        if (e.ymd === todayYmd) {
          if (e.collectedAmount > 0) {
            todayCollected += e.collectedAmount;
            todayReceiptsCount += 1;
          }
        }
        if (!e.isAdvanceOnly && e.status !== 'collected' && e.pendingAmount > 0 && e.ymd <= todayYmd) {
          todayPending += e.pendingAmount;
        }
        if (e.ymd.startsWith(currentMonthKey)) {
          if (e.collectedAmount > 0) {
            monthCollected += e.collectedAmount;
            monthReceiptsCount += 1;
          }
          if (!e.isAdvanceOnly && e.status !== 'collected' && e.pendingAmount > 0) {
            monthPending += e.pendingAmount;
          }
        }
      }

      const todayTarget = todayCollected + todayPending;
      const todayAchievementPercent = todayTarget > 0
        ? Math.round((todayCollected / todayTarget) * 1000) / 10
        : (todayCollected > 0 ? 100 : 0);

      const monthTarget = monthCollected + monthPending;
      const monthAchievementPercent = monthTarget > 0
        ? Math.round((monthCollected / monthTarget) * 1000) / 10
        : (monthCollected > 0 ? 100 : 0);

      const activeGroupLoans = fullData.monitoredLoans.filter(
        (l) => l && (l.status === 'Active' || l.status === 'Disbursed') && matchesBranchRecord(branch, l)
      ).length;
      const activeBizLoans = fullData.businessLoans.filter(
        (l) => l && l.status === 'ACTIVE_COLLECTING' && matchesBranchRecord(branch, l)
      ).length;
      const activeGoldLoans = fullData.goldLoans.filter(
        (l) => l && !['REDEEMED', 'REJECTED'].includes(l.status) && matchesBranchRecord(branch, l)
      ).length;

      const bm = staffProfiles.find(
        (p) =>
          p &&
          (String(p.role || '').toLowerCase() === 'branch_manager') &&
          (p.branchId === branch.id || p.branchId === branch.code || p.branchName === branch.name)
      );

      const managerName = bm?.fullName || (branch.manager && branch.manager !== 'Unassigned' ? branch.manager : 'Unassigned');

      const status: BranchCollectionPerformanceRow['status'] =
        todayAchievementPercent >= 90 ? 'Excellent' : todayAchievementPercent >= 65 ? 'Good' : 'Operational';

      return {
        branchId: branch.id,
        branchCode: branch.code || branch.id,
        branchName: branch.name,
        city: branch.city || '',
        managerName,
        todayCollected,
        todayTarget,
        todayPending,
        todayAchievementPercent,
        todayReceiptsCount,
        monthCollected,
        monthTarget,
        monthAchievementPercent,
        monthReceiptsCount,
        activeLoanCount: activeGroupLoans + activeBizLoans + activeGoldLoans,
        status,
      };
    })
    .sort((a, b) => b.todayCollected - a.todayCollected || b.monthCollected - a.monthCollected);
}

export function computeMonthlyCollectionPerformance(
  branchScope?: string | null,
  monthKeyOverride?: string | null, // YYYY-MM
  dataset?: CollectionAnalyticsDataset,
  referenceDate: Date = new Date()
): MonthlyCollectionPerformanceMetrics {
  const entries = buildUnifiedCollectionEntries(branchScope, dataset, referenceDate);
  const todayYmd = getLocalYmd(referenceDate);
  const defaultMonthKey = todayYmd.slice(0, 7);
  const monthKey = /^\d{4}-\d{2}$/.test(String(monthKeyOverride || ''))
    ? String(monthKeyOverride)
    : defaultMonthKey;

  const [yearStr, monthStr] = monthKey.split('-');
  const year = Number(yearStr);
  const monthIdx = Math.max(0, Math.min(11, Number(monthStr) - 1));
  const monthLabel = `${MONTH_NAMES_FULL[monthIdx]} ${year}`;

  const prevDate = new Date(year, monthIdx - 1, 1);
  const prevMonthKey = `${prevDate.getFullYear()}-${String(prevDate.getMonth() + 1).padStart(2, '0')}`;

  const daysInMonth = new Date(year, monthIdx + 1, 0).getDate();
  const isCurrentMonth = monthKey === defaultMonthKey;
  const maxDayToShow = isCurrentMonth ? referenceDate.getDate() : daysInMonth;

  const dayMap = new Map<string, MonthlyDailyCollectionPoint>();
  for (let d = 1; d <= maxDayToShow; d++) {
    const ymd = `${monthKey}-${String(d).padStart(2, '0')}`;
    dayMap.set(ymd, {
      dayNum: d,
      dateLabel: `${String(d).padStart(2, '0')} ${MONTH_NAMES_SHORT[monthIdx]}`,
      ymd,
      collected: 0,
      target: 0,
      pending: 0,
      groupAmount: 0,
      businessAmount: 0,
      goldAmount: 0,
      receiptsCount: 0,
    });
  }

  let monthCollected = 0;
  let monthPending = 0;
  let monthAdvance = 0;
  let previousMonthCollected = 0;
  let totalReceiptsCount = 0;
  let groupCollected = 0;
  let businessCollected = 0;
  let goldCollected = 0;

  for (const e of entries) {
    if (e.ymd.startsWith(prevMonthKey)) {
      previousMonthCollected += e.collectedAmount;
      continue;
    }
    if (!e.ymd.startsWith(monthKey)) continue;

    if (e.advanceAmount > 0) monthAdvance += e.advanceAmount;
    if (e.collectedAmount > 0) {
      monthCollected += e.collectedAmount;
      totalReceiptsCount += 1;
      if (e.sourceType === 'BUSINESS') businessCollected += e.collectedAmount;
      else if (e.sourceType === 'GOLD') goldCollected += e.collectedAmount;
      else groupCollected += e.collectedAmount;
    }
    if (!e.isAdvanceOnly && e.status !== 'collected' && e.pendingAmount > 0) {
      monthPending += e.pendingAmount;
    }

    const bucket = dayMap.get(e.ymd);
    if (bucket) {
      if (e.collectedAmount > 0) {
        bucket.collected += e.collectedAmount;
        bucket.receiptsCount += 1;
        if (e.sourceType === 'BUSINESS') bucket.businessAmount += e.collectedAmount;
        else if (e.sourceType === 'GOLD') bucket.goldAmount += e.collectedAmount;
        else bucket.groupAmount += e.collectedAmount;
      }
      if (!e.isAdvanceOnly && e.status !== 'collected' && e.pendingAmount > 0) {
        bucket.pending += e.pendingAmount;
      }
      bucket.target = bucket.collected + bucket.pending;
    }
  }

  const dailySeries = Array.from(dayMap.values());
  const activeDays = dailySeries.filter((d) => d.collected > 0);
  const activeCollectionDays = activeDays.length;
  const dailyAverage = activeCollectionDays > 0 ? Math.round(monthCollected / activeCollectionDays) : 0;

  let peakDayLabel = '—';
  let peakDayAmount = 0;
  for (const d of dailySeries) {
    if (d.collected > peakDayAmount) {
      peakDayAmount = d.collected;
      peakDayLabel = d.dateLabel;
    }
  }

  const monthTarget = monthCollected + monthPending;
  const monthAchievementPercent = monthTarget > 0
    ? Math.round((monthCollected / monthTarget) * 1000) / 10
    : (monthCollected > 0 ? 100 : 0);

  const monthOverMonthPercent = previousMonthCollected > 0
    ? Math.round(((monthCollected - previousMonthCollected) / previousMonthCollected) * 1000) / 10
    : null;

  return {
    monthKey,
    monthLabel,
    monthCollected,
    monthTarget,
    monthPending,
    monthAdvance,
    monthAchievementPercent,
    previousMonthCollected,
    monthOverMonthPercent,
    activeCollectionDays,
    dailyAverage,
    peakDayLabel,
    peakDayAmount,
    totalReceiptsCount,
    groupCollected,
    businessCollected,
    goldCollected,
    dailySeries,
  };
}

export async function syncAllCollectionSourcesFromCloud(force: boolean = false): Promise<void> {
  await Promise.allSettled([
    refreshMonitoringDataFromCloud(force),
    businessLoanService.syncFromSupabase(),
    goldLoanService.syncFromSupabase(),
  ]);
}
