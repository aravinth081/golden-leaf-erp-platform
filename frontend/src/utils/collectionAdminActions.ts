// Admin-only Collection Edit / Zero Reconciliation & Weekly Schedule Weekday Alignment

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

  // Reconcile Loan from all collections for this loan/customer
  const resolvedLoanId = input.loanId || targetCol.loanId;
  const resolvedCustomerId = input.customerId || targetCol.customerId;
  const allLoans = getMonitoredLoans(null);
  const groups = getBranchCollectionGroups(null);
  let recalculatedPaid = 0;
  let recalculatedOutstanding = 0;

  const loanIdx = allLoans.findIndex(
    (l) =>
      l.id === resolvedLoanId ||
      (resolvedCustomerId && l.customerId === resolvedCustomerId && l.status === 'Active')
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
    const weeklyAmt = Math.max(1, Number(loan.weeklyAmount || grp?.installmentAmount || dueAmt || 1));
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

    allLoans[loanIdx] = {
      ...loan,
      paidAmount: totalPaid,
      outstandingAmount: recalculatedOutstanding,
      advanceBalance: totalAdvanceBal,
      weeksCompleted: Math.min(tenor, paidInstallmentCount),
      advanceAllocatedForReentry: cleanAmount === 0 ? false : loan.advanceAllocatedForReentry,
      advanceAllocatedWeek: cleanAmount === 0 ? undefined : loan.advanceAllocatedWeek,
      schedule: updatedSchedule,
    };
    saveMonitoredLoans(allLoans);
  }

  // Reconcile Customer history & outstanding balance
  const allCustomers = getMonitoredCustomers(null);
  const custIdx = allCustomers.findIndex((c) => c.id === resolvedCustomerId);
  if (custIdx >= 0) {
    const cust = allCustomers[custIdx];
    const eventLabel =
      cleanAmount === 0
        ? `Admin Zero Reset — Collection set to ₹0`
        : `Admin Collection Edit — ₹${cleanAmount.toLocaleString('en-IN')}`;
    const remarksLabel = `${input.remarks || 'Reconciled by Admin'} (${targetDate})`;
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
