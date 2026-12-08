// ──────────────────────────────────────────────────
// Golden Leaf Finance — Business Loan Repayment Schedule Engine
// Deterministic Flat & Reducing-Balance Amortization Generator
// ──────────────────────────────────────────────────

import type {
  BusinessLoanRecord,
  BusinessRepaymentFrequency,
} from '../types/businessLoan.types';

export type BusinessLoanDocumentSection = 'all' | 'sanction' | 'schedule' | 'terms';
export type BusinessLoanDocLanguage = 'en' | 'ta' | 'bilingual';

export type BusinessInstallmentStatus = 'PAID' | 'OVERDUE' | 'DUE_TODAY' | 'UPCOMING';

export interface BusinessLoanScheduleRow {
  installmentNo: number;
  dueDate: string; // YYYY-MM-DD
  openingPrincipal: number;
  principalComponent: number;
  interestComponent: number;
  emiAmount: number;
  closingPrincipal: number;
  status: BusinessInstallmentStatus;
}

export interface BusinessLoanScheduleSummary {
  rows: BusinessLoanScheduleRow[];
  totalPrincipal: number;
  totalInterest: number;
  totalPayable: number;
  paidCount: number;
  overdueCount: number;
  upcomingCount: number;
  paidAmount: number;
  remainingAmount: number;
  nextDueDate: string | null;
}

function parseIsoDateParts(rawDate?: string): { year: number; month: number; day: number } {
  const trimmed = String(rawDate || '').trim();
  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(trimmed);
  if (match) {
    const year = Number(match[1]);
    const month = Number(match[2]);
    const day = Number(match[3]);
    if (year >= 1970 && month >= 1 && month <= 12 && day >= 1 && day <= 31) {
      return { year, month, day };
    }
  }
  const now = new Date();
  return {
    year: now.getUTCFullYear(),
    month: now.getUTCMonth() + 1,
    day: now.getUTCDate(),
  };
}

/**
 * Adds an integer installment offset to an ISO start date in UTC so local DST/timezone
 * never shifts due dates, and clamps monthly dates cleanly to month-end (e.g. Jan 31 -> Feb 28).
 */
export function addInstallmentOffset(
  startDateStr: string,
  offset: number,
  frequency: BusinessRepaymentFrequency
): string {
  const { year, month, day } = parseIsoDateParts(startDateStr);

  if (frequency === 'Daily') {
    return new Date(Date.UTC(year, month - 1, day + offset)).toISOString().slice(0, 10);
  }
  if (frequency === 'Weekly') {
    return new Date(Date.UTC(year, month - 1, day + offset * 7)).toISOString().slice(0, 10);
  }

  // Monthly: clamp day to the target month's last day
  const totalMonths = year * 12 + (month - 1) + offset;
  const targetYear = Math.floor(totalMonths / 12);
  const targetMonthIndex = ((totalMonths % 12) + 12) % 12;
  const maxDayInMonth = new Date(Date.UTC(targetYear, targetMonthIndex + 1, 0)).getUTCDate();
  const clampedDay = Math.min(day, maxDayInMonth);
  return new Date(Date.UTC(targetYear, targetMonthIndex, clampedDay)).toISOString().slice(0, 10);
}

/**
 * Generates a full installment-by-installment repayment schedule for a Business Loan
 * (supporting Daily / Weekly / Monthly frequencies and FLAT / REDUCING interest types).
 */
export function generateBusinessLoanSchedule(
  loan: BusinessLoanRecord,
  todayIso?: string
): BusinessLoanScheduleSummary {
  const frequency: BusinessRepaymentFrequency = loan.collectionFrequency || 'Daily';
  const n = Math.max(1, Math.round(loan.totalInstallmentsCount || loan.tenureUnits || 1));
  const principal = Math.max(0, Math.round(loan.sanctionedAmount || 0));
  const paidCount =
    loan.status === 'CLOSED_NOC_ISSUED'
      ? n
      : Math.min(n, Math.max(0, Math.round(loan.installmentsPaidCount || 0)));
  const today = todayIso || new Date().toISOString().slice(0, 10);
  const startDate = loan.installmentStartDate || new Date().toISOString().slice(0, 10);

  const rows: BusinessLoanScheduleRow[] = [];

  let computedTotalInterest = 0;
  let computedTotalPayable = 0;

  if (loan.interestType === 'REDUCING') {
    const periodsPerYear = frequency === 'Daily' ? 365 : frequency === 'Weekly' ? 52 : 12;
    const periodicRate = Math.max(0, loan.interestRateAnnual || 0) / periodsPerYear / 100;
    const standardEmi =
      loan.exactEmiPerPeriod > 0
        ? Math.round(loan.exactEmiPerPeriod)
        : periodicRate > 0
        ? Math.round(
            (principal * periodicRate * Math.pow(1 + periodicRate, n)) /
              (Math.pow(1 + periodicRate, n) - 1)
          )
        : Math.round(principal / n);

    let remPrincipal = principal;
    for (let i = 0; i < n; i++) {
      const dueDate = addInstallmentOffset(startDate, i, frequency);
      const openingPrincipal = remPrincipal;
      const interestComponent = remPrincipal > 0 ? Math.round(remPrincipal * periodicRate) : 0;
      const principalComponent =
        i === n - 1
          ? remPrincipal
          : Math.max(0, Math.min(remPrincipal, standardEmi - interestComponent));
      const emiAmount = principalComponent + interestComponent;
      const closingPrincipal = Math.max(0, openingPrincipal - principalComponent);
      remPrincipal = closingPrincipal;

      computedTotalInterest += interestComponent;
      computedTotalPayable += emiAmount;

      const status: BusinessInstallmentStatus =
        i + 1 <= paidCount
          ? 'PAID'
          : dueDate < today
          ? 'OVERDUE'
          : dueDate === today
          ? 'DUE_TODAY'
          : 'UPCOMING';

      rows.push({
        installmentNo: i + 1,
        dueDate,
        openingPrincipal,
        principalComponent,
        interestComponent,
        emiAmount,
        closingPrincipal,
        status,
      });
    }
  } else {
    // FLAT interest amortization
    const rawTotalPayable = Math.max(
      principal,
      Math.round(loan.totalRepayableAmount || principal + (loan.totalInterestPayable || 0))
    );
    const totalInterest = Math.max(0, rawTotalPayable - principal);
    const basePrincipal = Math.floor(principal / n);
    const baseInterest = Math.floor(totalInterest / n);

    let remPrincipal = principal;
    let remInterest = totalInterest;

    for (let i = 0; i < n; i++) {
      const dueDate = addInstallmentOffset(startDate, i, frequency);
      const openingPrincipal = remPrincipal;
      const isLast = i === n - 1;
      const principalComponent = isLast ? remPrincipal : Math.min(remPrincipal, basePrincipal);
      const interestComponent = isLast ? remInterest : Math.min(remInterest, baseInterest);
      const emiAmount = principalComponent + interestComponent;
      const closingPrincipal = Math.max(0, openingPrincipal - principalComponent);

      remPrincipal -= principalComponent;
      remInterest -= interestComponent;

      computedTotalInterest += interestComponent;
      computedTotalPayable += emiAmount;

      const status: BusinessInstallmentStatus =
        i + 1 <= paidCount
          ? 'PAID'
          : dueDate < today
          ? 'OVERDUE'
          : dueDate === today
          ? 'DUE_TODAY'
          : 'UPCOMING';

      rows.push({
        installmentNo: i + 1,
        dueDate,
        openingPrincipal,
        principalComponent,
        interestComponent,
        emiAmount,
        closingPrincipal,
        status,
      });
    }
  }

  const scheduledPaidAmount = rows
    .filter((r) => r.status === 'PAID')
    .reduce((sum, r) => sum + r.emiAmount, 0);
  const paidAmount = Math.min(
    computedTotalPayable,
    Math.max(scheduledPaidAmount, Math.round(loan.totalCollectedTillDate || 0))
  );
  const remainingAmount = Math.max(0, computedTotalPayable - paidAmount);
  const overdueCount = rows.filter((r) => r.status === 'OVERDUE').length;
  const upcomingCount = rows.filter(
    (r) => r.status === 'DUE_TODAY' || r.status === 'UPCOMING'
  ).length;
  const nextRow = rows.find((r) => r.status !== 'PAID');

  return {
    rows,
    totalPrincipal: principal,
    totalInterest: computedTotalInterest,
    totalPayable: computedTotalPayable,
    paidCount,
    overdueCount,
    upcomingCount,
    paidAmount,
    remainingAmount,
    nextDueDate: nextRow ? nextRow.dueDate : null,
  };
}
