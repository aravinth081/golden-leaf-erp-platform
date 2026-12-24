// Admin-only Collection Edit / Zero Reconciliation & Weekly Schedule Weekday Alignment

import { isSupabaseConfigured, supabase } from '../lib/supabase';
import {
  getBranchCollectionGroups,
  getMonitoredCollections,
  getMonitoredCustomers,
  getMonitoredLoans,
  saveMonitoredCollections,
  saveMonitoredCustomers,
  saveMonitoredLoans,
  type MonitoredCollection,
} from '../services/monitoringDataService';
import { saveDailyBranchEODSnapshot } from '../services/dailyBranchEodService';
import { computeCollectionSplit, normalizeLedgerDateIso } from './collectionLedgerRules';

const WEEKDAY_INDEX: Record<string, number> = {
  sunday: 0,
  monday: 1,
  tuesday: 2,
  wednesday: 3,
  thursday: 4,
  friday: 5,
  saturday: 6,
};

const INDEX_WEEKDAY = [
  'Sunday',
  'Monday',
  'Tuesday',
  'Wednesday',
  'Thursday',
  'Friday',
  'Saturday',
];

export function getWeekdayNameFromIso(isoDate?: string | null): string {
  const iso = normalizeLedgerDateIso(isoDate);
  if (!iso) return '';
  const [y, m, d] = iso.split('-').map(Number);
  const dt = new Date(y, m - 1, d);
  return INDEX_WEEKDAY[dt.getDay()] || '';
}

/**
 * Aligns a base start/offset date strictly to the next occurrence of `collectionDay`
 * (e.g. a Friday group disbursed on Wednesday gets its first Weekly due date on Friday).
 */
export function alignWeeklyDateToWeekday(startIso: string, collectionDay?: string | null, weekIndex: number = 1): string {
  const cleanStart = normalizeLedgerDateIso(startIso) || normalizeLedgerDateIso('Today');
  const [y, m, d] = cleanStart.split('-').map(Number);
  const base = new Date(y, m - 1, d);
  const targetIdx = collectionDay ? WEEKDAY_INDEX[collectionDay.trim().toLowerCase()] : undefined;

  let firstDueDays = 7;
  if (targetIdx !== undefined) {
    const startIdx = base.getDay();
    let delta = (targetIdx - startIdx + 7) % 7;
    if (delta === 0) delta = 7;
    firstDueDays = delta;
  }

  const totalOffset = firstDueDays + Math.max(0, weekIndex - 1) * 7;
  base.setDate(base.getDate() + totalOffset);
  return `${base.getFullYear()}-${String(base.getMonth() + 1).padStart(2, '0')}-${String(base.getDate()).padStart(2, '0')}`;
}

export interface AdminCollectionEditInput {
  collectionId: string;
  loanId?: string;
  customerId?: string;
  newCollectedAmount: number;
  newDate?: string;
  dueAmount?: number;
  remarks?: string;
  actorName?: string;
}

function reconcileLoanAndCustomerFromCollections(params: {
  nextCollections: MonitoredCollection[];
  loanId?: string;
  customerId?: string;
  dueFallback: number;
  clearReentryLock: boolean;
  eventLabel: string;
  remarksLabel: string;
}): { recalculatedPaid: number; recalculatedOutstanding: number } {
  const {
    nextCollections,
    loanId,
    customerId,
    dueFallback,
    clearReentryLock,
    eventLabel,
    remarksLabel,
  } = params;
  const allLoans = getMonitoredLoans(null);
  const groups = getBranchCollectionGroups(null);
  let recalculatedPaid = 0;
  let recalculatedOutstanding = 0;

  const loanIdx = allLoans.findIndex(
    (l) =>
      l.id === loanId ||
      (customerId && l.customerId === customerId && l.status === 'Active')
  );

  if (loanIdx >= 0) {
    const loan = allLoans[loanIdx];
    const matchingCols = nextCollections.filter(
      (c) => c && (c.loanId === loan.id || (loan.customerId && c.customerId === loan.customerId))
    );
    const totalPaid = matchingCols.reduce((sum, c) => sum + Math.max(0, Number(c.collectedAmount || 0)), 0);
    const totalAdvanceBal = matchingCols.reduce(
      (sum, c) => sum + computeCollectionSplit(c).advanceAmount,
      0
    );

    const cust = getMonitoredCustomers(null).find((c) => c.id === loan.customerId);
    const grp = groups.find(
      (g) =>
        (cust?.groupId && g.id.toLowerCase() === cust.groupId.toLowerCase()) ||
        (cust?.groupName && g.name.toLowerCase() === cust.groupName.toLowerCase())
    );
    const weeklyAmt = Math.max(1, Number(loan.weeklyAmount || grp?.installmentAmount || dueFallback || 1));
    const tenor = Math.max(1, Number(loan.tenorWeeks || grp?.tenorWeeks || 18));
    const totalPayable =
      Number(grp?.totalPayable || 0) > 0
        ? Number(grp!.totalPayable)
        : Math.max(Number(loan.principalAmount || 0), weeklyAmt * tenor);

    recalculatedPaid = totalPaid;
    recalculatedOutstanding = Math.max(0, totalPayable - totalPaid);

    const paidInstallmentCount = matchingCols.filter(
      (c) => !computeCollectionSplit(c).isStandaloneAdvance && (c.status === 'collected' || c.status === 'advance') && Number(c.collectedAmount || 0) > 0
    ).length;

    const updatedSchedule = Array.isArray(loan.schedule)
      ? loan.schedule.map((item, idx) => ({
          ...item,
          status:
            idx < paidInstallmentCount
              ? ('Paid' as const)
              : idx === paidInstallmentCount
              ? ('Pending' as const)
              : ('Upcoming' as const),
        }))
      : loan.schedule;

    const latestPaidCol = matchingCols.find((c) => Number(c.collectedAmount || 0) > 0);
    allLoans[loanIdx] = {
      ...loan,
      paidAmount: totalPaid,
      outstandingAmount: recalculatedOutstanding,
      advanceBalance: totalAdvanceBal,
      weeksCompleted: Math.min(tenor, paidInstallmentCount),
      lastCollectionDate: latestPaidCol ? latestPaidCol.date : undefined,
      lastCollectionReceipt: latestPaidCol ? latestPaidCol.receiptNumber : undefined,
      advanceAllocatedForReentry: clearReentryLock ? false : loan.advanceAllocatedForReentry,
      advanceAllocatedWeek: clearReentryLock ? undefined : loan.advanceAllocatedWeek,
      schedule: updatedSchedule,
    };
    saveMonitoredLoans(allLoans);
  }

  const allCustomers = getMonitoredCustomers(null);
  const custIdx = allCustomers.findIndex((c) => c.id === customerId);
  if (custIdx >= 0) {
    const cust = allCustomers[custIdx];
    allCustomers[custIdx] = {
      ...cust,
      outstandingBalance: recalculatedOutstanding || cust.outstandingBalance || 0,
      history: [
        {
          date: new Date().toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' }),
          event: eventLabel,
          remarks: remarksLabel,
        },
        ...(cust.history || []),
      ],
    };
    saveMonitoredCustomers(allCustomers);
  }

  return { recalculatedPaid, recalculatedOutstanding };
}

/**
 * Allows Admin to edit an erroneous / premature collection amount or date,
 * or reset a collection entry cleanly to ₹0 ("Zero Entry"), atomically
 * reconciling MonitoredCollection, MonitoredLoan, MonitoredCustomer, and Daily EOD snapshots.
 */
export function adminUpdateOrZeroCollection(input: AdminCollectionEditInput): {
  updatedCollection: MonitoredCollection | null;
  recalculatedPaid: number;
  recalculatedOutstanding: number;
} {
  const allCollections = getMonitoredCollections(null);
  const targetIdx = allCollections.findIndex((c) => c.id === input.collectionId);
  if (targetIdx < 0) {
    return { updatedCollection: null, recalculatedPaid: 0, recalculatedOutstanding: 0 };
  }

  const targetCol = allCollections[targetIdx];
  const cleanAmount = Math.max(0, Math.round(Number(input.newCollectedAmount) || 0));
  const dueAmt = Math.max(
    0,
    Math.round(Number(input.dueAmount ?? targetCol.dueAmount ?? targetCol.expectedAmount ?? 0))
  );
  const targetDate = input.newDate
    ? normalizeLedgerDateIso(input.newDate) || input.newDate
    : targetCol.date;
  const splitBefore = computeCollectionSplit(targetCol);
  const isStandalone = Boolean(targetCol.isStandaloneAdvance || splitBefore.isStandaloneAdvance);

  let nextStatus: MonitoredCollection['status'] = 'pending';
  let nextPending = dueAmt;
  let nextRegular = 0;
  let nextAdvance = 0;

  if (cleanAmount === 0) {
    nextStatus = 'pending';
    nextPending = dueAmt;
    nextRegular = 0;
    nextAdvance = 0;
  } else if (isStandalone) {
    nextStatus = 'advance';
    nextPending = 0;
    nextRegular = 0;
    nextAdvance = cleanAmount;
  } else if (dueAmt > 0 && cleanAmount < dueAmt) {
    nextStatus = 'partial';
    nextPending = dueAmt - cleanAmount;
    nextRegular = cleanAmount;
    nextAdvance = 0;
  } else if (dueAmt > 0 && cleanAmount > dueAmt) {
    nextStatus = 'advance';
    nextPending = 0;
    nextRegular = dueAmt;
    nextAdvance = cleanAmount - dueAmt;
  } else {
    nextStatus = 'collected';
    nextPending = 0;
    nextRegular = cleanAmount;
    nextAdvance = 0;
  }

  const nextCol: MonitoredCollection = {
    ...targetCol,
    date: targetDate,
    dueAmount: dueAmt,
    expectedAmount: isStandalone ? 0 : dueAmt,
    collectedAmount: cleanAmount,
    pendingAmount: nextPending,
    regularCollectedAmount: nextRegular,
    advanceAmount: nextAdvance,
    status: nextStatus,
    allocationStatus: nextAdvance > 0 ? targetCol.allocationStatus || 'Pending Allocation' : undefined,
    allocatedWeek: nextAdvance > 0 ? targetCol.allocatedWeek : undefined,
    allocatedDate: nextAdvance > 0 ? targetCol.allocatedDate : undefined,
    allocatedBy: nextAdvance > 0 ? targetCol.allocatedBy : undefined,
    ncRemarks:
      input.remarks !== undefined
        ? input.remarks
        : cleanAmount === 0
        ? `Reset to ₹0 by ${input.actorName || 'Admin'}`
        : targetCol.ncRemarks,
  };

  const nextCollections = [...allCollections];
  nextCollections[targetIdx] = nextCol;
  saveMonitoredCollections(nextCollections);

  const eventLabel =
    cleanAmount === 0
      ? `Admin Zero Reset — Collection set to ₹0`
      : `Admin Collection Edit — ₹${cleanAmount.toLocaleString('en-IN')}`;
  const remarksLabel = `${input.remarks || 'Reconciled by Admin'} (${targetDate})`;

  const { recalculatedPaid, recalculatedOutstanding } = reconcileLoanAndCustomerFromCollections({
    nextCollections,
    loanId: input.loanId || targetCol.loanId,
    customerId: input.customerId || targetCol.customerId,
    dueFallback: dueAmt,
    clearReentryLock: cleanAmount === 0,
    eventLabel,
    remarksLabel,
  });

  try {
    if (targetCol.date) saveDailyBranchEODSnapshot(targetCol.date);
    if (targetDate && targetDate !== targetCol.date) saveDailyBranchEODSnapshot(targetDate);
  } catch {}

  return {
    updatedCollection: nextCol,
    recalculatedPaid,
    recalculatedOutstanding,
  };
}

/**
 * Allows Admin to permanently remove/delete a duplicate or premature collection entry,
 * soft-deleting it from Supabase, recalculating the loan & customer balances, and updating EOD.
 */
export function adminDeleteCollectionEntry(input: {
  collectionId: string;
  loanId?: string;
  customerId?: string;
  remarks?: string;
  actorName?: string;
}): {
  deleted: boolean;
  recalculatedPaid: number;
  recalculatedOutstanding: number;
} {
  const allCollections = getMonitoredCollections(null);
  const targetCol = allCollections.find((c) => c.id === input.collectionId);
  if (!targetCol) {
    return { deleted: false, recalculatedPaid: 0, recalculatedOutstanding: 0 };
  }

  const nextCollections = allCollections.filter((c) => c.id !== input.collectionId);
  saveMonitoredCollections(nextCollections);

  // Track deleted collection ID locally until cloud sync confirms deletion so fast reloads never resurrect it
  try {
    const DEL_KEY = 'glf_deleted_collection_ids';
    const existingDel: string[] = JSON.parse(localStorage.getItem(DEL_KEY) || '[]');
    if (!existingDel.includes(input.collectionId)) {
      localStorage.setItem(DEL_KEY, JSON.stringify([...existingDel.slice(-199), input.collectionId]));
    }
  } catch {}

  if (isSupabaseConfigured() && supabase) {
    try {
      void supabase
        .from('documents')
        .update({ is_deleted: true, updated_at: new Date().toISOString() })
        .eq('collection', 'collections')
        .eq('id', input.collectionId)
        .then(
          ({ error }) => {
            if (error) console.warn('[Supabase] Collection delete error:', error);
          },
          (e: unknown) => console.warn('[Supabase] Collection delete failed:', e)
        );
    } catch {}
  }

  const dueFallback = Number(targetCol.dueAmount || targetCol.expectedAmount || 0);
  const { recalculatedPaid, recalculatedOutstanding } = reconcileLoanAndCustomerFromCollections({
    nextCollections,
    loanId: input.loanId || targetCol.loanId,
    customerId: input.customerId || targetCol.customerId,
    dueFallback,
    clearReentryLock: true,
    eventLabel: `Admin Removed Entry — ${targetCol.installment || targetCol.id}`,
    remarksLabel: `${input.remarks || `Removed by ${input.actorName || 'Admin'}`} (${targetCol.date})`,
  });

  try {
    if (targetCol.date) saveDailyBranchEODSnapshot(targetCol.date);
    const todayIso = new Date().toISOString().slice(0, 10);
    if (todayIso && todayIso !== targetCol.date) saveDailyBranchEODSnapshot(todayIso);
  } catch {}

  return {
    deleted: true,
    recalculatedPaid,
    recalculatedOutstanding,
  };
}
