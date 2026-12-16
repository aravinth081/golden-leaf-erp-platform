// Shared Collection Ledger, Duplicate Entry Lock, Advance Allocation, and Balance Timeline Rules

import type {
  BranchCollectionGroup,
  MonitoredCollection,
  MonitoredCustomer,
  MonitoredLoan,
} from '../services/monitoringDataService';

export type CollectionCycleFrequency = 'Daily' | 'Weekly' | '15 Days' | 'Monthly';

export interface LoanTimelineSummary {
  totalTenor: number;
  paidWeeks: number;
  remainingWeeks: number;
  frequency: CollectionCycleFrequency;
  stepDays: number;
  startDateIso: string;
  startDateDisplay: string;
  nextDueDateIso: string;
  nextDueDateDisplay: string;
  expectedEndDateIso: string;
  expectedEndDateDisplay: string;
}

export interface BalanceHistoryEntry {
  id: string;
  dateIso: string;
  dateDisplay: string;
  time: string;
  title: string;
  category: 'Regular' | 'Partial' | 'Advance' | 'Allocation' | 'Disbursal';
  amount: number;
  advanceComponent: number;
  regularComponent: number;
  runningPaid: number;
  runningBalance: number;
  paymentMode: string;
  receiptNumber: string;
  remarks?: string;
}

const MONTH_INDEX: Record<string, number> = {
  jan: 0,
  feb: 1,
  mar: 2,
  apr: 3,
  may: 4,
  jun: 5,
  jul: 6,
  aug: 7,
  sep: 8,
  oct: 9,
  nov: 10,
  dec: 11,
};

/** Normalizes any common date string (YYYY-MM-DD, DD/MM/YYYY, DD-MM-YYYY, DD Mon YYYY) to YYYY-MM-DD. */
export function normalizeLedgerDateIso(raw?: string | null): string {
  if (!raw) return '';
  const clean = String(raw).trim();
  if (!clean) return '';
  if (clean === 'Today') {
    const d = new Date();
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  }
  const iso = /^(\d{4})-(\d{2})-(\d{2})/.exec(clean);
  if (iso) return `${iso[1]}-${iso[2]}-${iso[3]}`;

  const dmy = /^(\d{2})[/-](\d{2})[/-](\d{4})/.exec(clean);
  if (dmy) return `${dmy[3]}-${dmy[2]}-${dmy[1]}`;

  const dMonY = /^(\d{1,2})\s+([A-Za-z]{3,})\s+(\d{4})/.exec(clean);
  if (dMonY) {
    const mon = MONTH_INDEX[dMonY[2].slice(0, 3).toLowerCase()];
    if (mon !== undefined) {
      return `${dMonY[3]}-${String(mon + 1).padStart(2, '0')}-${dMonY[1].padStart(2, '0')}`;
    }
  }

  const parsed = new Date(clean);
  if (!Number.isNaN(parsed.getTime())) {
    return `${parsed.getFullYear()}-${String(parsed.getMonth() + 1).padStart(2, '0')}-${String(parsed.getDate()).padStart(2, '0')}`;
  }
  return '';
}

export function formatLedgerDateDisplay(raw?: string | null): string {
  const iso = normalizeLedgerDateIso(raw);
  if (!iso) return raw ? String(raw) : '—';
  const [y, m, d] = iso.split('-').map(Number);
  const dt = new Date(y, m - 1, d);
  return dt.toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' });
}

export function addDaysToIso(isoDate: string, days: number): string {
  const iso = normalizeLedgerDateIso(isoDate);
  if (!iso) return '';
  const [y, m, d] = iso.split('-').map(Number);
  const dt = new Date(y, m - 1, d);
  dt.setDate(dt.getDate() + days);
  return `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}-${String(dt.getDate()).padStart(2, '0')}`;
}

export function getCycleStepDays(frequency?: string): number {
  const norm = (frequency || '').trim().toLowerCase();
  if (norm === 'daily') return 1;
  if (norm.includes('15')) return 15;
  if (norm === 'monthly') return 30;
  return 7;
}

export function normalizeCycleFrequency(frequency?: string, planName?: string): CollectionCycleFrequency {
  const src = `${frequency || ''} ${planName || ''}`.toLowerCase();
  if (src.includes('daily')) return 'Daily';
  if (src.includes('15')) return '15 Days';
  if (src.includes('monthly')) return 'Monthly';
  return 'Weekly';
}

/**
 * Separates standalone Advance Collection payments vs Weekly overpayments without
 * conflating total collected cash and future advance surplus.
 */
export function computeCollectionSplit(col: Pick<
  MonitoredCollection,
  'collectedAmount' | 'dueAmount' | 'expectedAmount' | 'status' | 'installment' | 'paymentMode' | 'advanceAmount' | 'regularCollectedAmount'
>): {
  isStandaloneAdvance: boolean;
  isAdvanceRecord: boolean;
  regularCollected: number;
  advanceAmount: number;
} {
  const collected = Math.max(0, Number(col.collectedAmount || 0));
  const due = Math.max(0, Number(col.dueAmount ?? col.expectedAmount ?? 0));
  const explicitAdv = col.advanceAmount !== undefined ? Math.max(0, Number(col.advanceAmount)) : undefined;
  const isStandalone =
    /^\s*advance collection/i.test(col.installment || '') ||
    /\(advance collection\)/i.test(col.paymentMode || '') ||
    Boolean(col.regularCollectedAmount === 0 && explicitAdv && explicitAdv > 0);

  if (isStandalone) {
    const adv = explicitAdv !== undefined ? explicitAdv : collected;
    return {
      isStandaloneAdvance: true,
      isAdvanceRecord: adv > 0,
      regularCollected: 0,
      advanceAmount: adv,
    };
  }

  if (explicitAdv !== undefined) {
    const reg =
      col.regularCollectedAmount !== undefined
        ? Math.max(0, Number(col.regularCollectedAmount))
        : Math.max(0, collected - explicitAdv);
    return {
      isStandaloneAdvance: false,
      isAdvanceRecord: explicitAdv > 0 || col.status === 'advance',
      regularCollected: reg,
      advanceAmount: explicitAdv,
    };
  }

  if (due > 0 && collected > due) {
    return {
      isStandaloneAdvance: false,
      isAdvanceRecord: true,
      regularCollected: due,
      advanceAmount: collected - due,
    };
  }

  if (col.status === 'advance') {
    const adv = due > 0 && collected > due ? collected - due : collected;
    return {
      isStandaloneAdvance: false,
      isAdvanceRecord: adv > 0,
      regularCollected: Math.max(0, collected - adv),
      advanceAmount: adv,
    };
  }

  return {
    isStandaloneAdvance: false,
    isAdvanceRecord: false,
    regularCollected: collected,
    advanceAmount: 0,
  };
}

/**
 * Determines whether a borrower's current Weekly Collection slot is locked against duplicate entry.
 * Once pendingAmount <= 0 (Collected or Advance), further entries are blocked unless explicitly
 * unlocked via Advance Collection allocation.
 */
export function isWeeklyCollectionEntryLocked(params: {
  pendingAmount: number;
  collectedAmount: number;
  status: 'Collected' | 'Pending' | 'Partial' | 'Advance';
  advanceAllocatedForReentry?: boolean;
}): boolean {
  if (params.advanceAllocatedForReentry) return false;
  if (params.pendingAmount > 0) return false;
  return params.collectedAmount > 0 && (params.status === 'Collected' || params.status === 'Advance');
}

/** Computes remaining installments, next due date, and expected loan completion date. */
export function computeLoanTimelineSummary(
  loan?: Partial<MonitoredLoan> | null,
  customer?: Partial<MonitoredCustomer> | null,
  group?: Partial<BranchCollectionGroup> | null
): LoanTimelineSummary {
  const frequency = normalizeCycleFrequency(group?.collectionFrequency, loan?.planName);
  const stepDays = getCycleStepDays(frequency);
  const totalTenor = Math.max(
    1,
    Number(loan?.tenorWeeks || group?.tenorWeeks || loan?.schedule?.length || 18)
  );

  const schedulePaid = Array.isArray(loan?.schedule)
    ? loan!.schedule.filter((s) => s.status === 'Paid').length
    : 0;
  const paidWeeks = Math.min(totalTenor, Math.max(Number(loan?.weeksCompleted || 0), schedulePaid));
  const remainingWeeks = Math.max(0, totalTenor - paidWeeks);

  const rawStart = loan?.startDate || customer?.registrationDate || normalizeLedgerDateIso('Today');
  const startDateIso = normalizeLedgerDateIso(rawStart) || normalizeLedgerDateIso('Today');

  const scheduleNext = Array.isArray(loan?.schedule)
    ? loan!.schedule.find((s) => s.status !== 'Paid')
    : undefined;
  const nextDueDateIso =
    remainingWeeks === 0
      ? ''
      : normalizeLedgerDateIso(scheduleNext?.dueDate) ||
        addDaysToIso(startDateIso, (paidWeeks + 1) * stepDays);

  const scheduleLast =
    Array.isArray(loan?.schedule) && loan!.schedule.length > 0
      ? loan!.schedule[loan!.schedule.length - 1]
      : undefined;
  const expectedEndDateIso =
    normalizeLedgerDateIso(scheduleLast?.dueDate) || addDaysToIso(startDateIso, totalTenor * stepDays);

  return {
    totalTenor,
    paidWeeks,
    remainingWeeks,
    frequency,
    stepDays,
    startDateIso,
    startDateDisplay: formatLedgerDateDisplay(startDateIso),
    nextDueDateIso,
    nextDueDateDisplay: remainingWeeks === 0 ? 'Completed' : formatLedgerDateDisplay(nextDueDateIso),
    expectedEndDateIso,
    expectedEndDateDisplay: formatLedgerDateDisplay(expectedEndDateIso),
  };
}

/** Builds chronological Balance History entries with running balance for a loan/customer. */
export function buildLoanBalanceHistory(params: {
  loan?: Partial<MonitoredLoan> | null;
  customer?: Partial<MonitoredCustomer> | null;
  collections: MonitoredCollection[];
}): {
  totalPayable: number;
  totalCollected: number;
  totalAdvance: number;
  currentOutstanding: number;
  entries: BalanceHistoryEntry[];
} {
  const { loan, customer, collections } = params;
  const tenor = Math.max(1, Number(loan?.tenorWeeks || 18));
  const weeklyAmt = Number(loan?.weeklyAmount || 0);
  const inferredPayable =
    Number((loan as any)?.totalPayable || 0) ||
    (weeklyAmt > 0 ? weeklyAmt * tenor : Number(loan?.principalAmount || customer?.activeLoanAmount || 0));

  const loanCols = collections
    .filter(
      (c) =>
        c &&
        ((loan?.id && c.loanId === loan.id) ||
          (customer?.id && c.customerId === customer.id)) &&
        Number(c.collectedAmount || 0) > 0
    )
    .sort((a, b) => {
      const da = normalizeLedgerDateIso(a.date) || '9999-99-99';
      const db = normalizeLedgerDateIso(b.date) || '9999-99-99';
      if (da !== db) return da.localeCompare(db);
      return String(a.id).localeCompare(String(b.id));
    });

  let runningPaid = 0;
  let totalAdvance = 0;
  const entries: BalanceHistoryEntry[] = [];

  for (const col of loanCols) {
    const amt = Math.max(0, Number(col.collectedAmount || 0));
    const split = computeCollectionSplit(col);
    runningPaid += amt;
    totalAdvance += split.advanceAmount;
    const runningBalance = Math.max(0, inferredPayable - runningPaid);

    const category: BalanceHistoryEntry['category'] = split.isStandaloneAdvance || split.advanceAmount > 0
      ? 'Advance'
      : col.status === 'partial'
      ? 'Partial'
      : 'Regular';

    const title = split.isStandaloneAdvance
      ? 'Advance Collection Payment'
      : split.advanceAmount > 0
      ? `Weekly Collection + ₹${split.advanceAmount.toLocaleString('en-IN')} Advance`
      : `Installment Collection (${col.installment || 'EMI'})`;

    entries.push({
      id: col.id,
      dateIso: normalizeLedgerDateIso(col.date),
      dateDisplay: formatLedgerDateDisplay(col.date),
      time: col.time || '—',
      title,
      category,
      amount: amt,
      advanceComponent: split.advanceAmount,
      regularComponent: split.regularCollected,
      runningPaid,
      runningBalance,
      paymentMode: (col.paymentMode || 'Cash').replace(/\s*\([^)]*\)/g, '').trim(),
      receiptNumber: col.receiptNumber && col.receiptNumber !== 'Pending' ? col.receiptNumber : '—',
      remarks: col.ncRemarks,
    });
  }

  // Keep currentOutstanding consistent with stored loan outstanding if present and lower/higher
  const computedOutstanding =
    loan?.outstandingAmount !== undefined
      ? Math.max(0, Number(loan.outstandingAmount))
      : Math.max(0, inferredPayable - runningPaid);

  // Return newest-first for ledger readability while running totals were computed chronologically
  return {
    totalPayable: inferredPayable,
    totalCollected: Math.max(runningPaid, Number(loan?.paidAmount || 0)),
    totalAdvance,
    currentOutstanding: computedOutstanding,
    entries: entries.reverse(),
  };
}
