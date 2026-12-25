export const LOAN_COLLECTION_CYCLES = ['Daily', 'Weekly', '15 Days', 'Monthly'] as const;

export type LoanCollectionCycle = (typeof LOAN_COLLECTION_CYCLES)[number];

export interface CycleInstallmentInput {
  principal: number;
  tenureUnits: number;
  annualInterestRate: number;
  frequency: LoanCollectionCycle;
  interestType?: 'FLAT' | 'REDUCING';
}

export interface CycleInstallmentResult {
  principal: number;
  tenureUnits: number;
  annualInterestRate: number;
  frequency: LoanCollectionCycle;
  yearFraction: number;
  totalInterest: number;
  totalPayable: number;
  installmentAmount: number;
  principalPerInstallment: number;
  interestPerInstallment: number;
}

export function normalizeLoanCycle(value?: string | null): LoanCollectionCycle {
  const normalized = String(value || '').trim().toLowerCase();
  if (normalized === 'daily' || normalized === 'day') return 'Daily';
  if (normalized === '15 days' || normalized === '15_days' || normalized === '15-day' || normalized === 'fortnightly') {
    return '15 Days';
  }
  if (normalized === 'monthly' || normalized === 'month') return 'Monthly';
  return 'Weekly';
}

export function getCycleUnitLabel(cycle: LoanCollectionCycle): string {
  switch (cycle) {
    case 'Daily':
      return 'Days';
    case '15 Days':
      return '15-Day Cycles';
    case 'Monthly':
      return 'Months';
    case 'Weekly':
    default:
      return 'Weeks';
  }
}

export function getCycleSingularUnit(cycle: LoanCollectionCycle): string {
  switch (cycle) {
    case 'Daily':
      return 'Day';
    case '15 Days':
      return '15 Days';
    case 'Monthly':
      return 'Month';
    case 'Weekly':
    default:
      return 'Week';
  }
}

export function getCyclePerInstallmentSuffix(cycle: LoanCollectionCycle): string {
  return `/ ${getCycleSingularUnit(cycle)}`;
}

export function getCycleDefaultTenure(cycle: LoanCollectionCycle): number {
  switch (cycle) {
    case 'Daily':
      return 100;
    case '15 Days':
      return 12;
    case 'Monthly':
      return 12;
    case 'Weekly':
    default:
      return 25;
  }
}

export function getCyclePeriodsPerYear(cycle: LoanCollectionCycle): number {
  switch (cycle) {
    case 'Daily':
      return 365;
    case '15 Days':
      return 365 / 15;
    case 'Monthly':
      return 12;
    case 'Weekly':
    default:
      return 52;
  }
}

export function getCycleYearFraction(cycle: LoanCollectionCycle, tenureUnits: number): number {
  const n = Math.max(0, Number(tenureUnits) || 0);
  if (n <= 0) return 0;
  switch (cycle) {
    case 'Daily':
      return n / 365;
    case '15 Days':
      return (n * 15) / 365;
    case 'Monthly':
      return n / 12;
    case 'Weekly':
    default:
      return n / 52;
  }
}

export function getCycleDurationDaysApprox(cycle: LoanCollectionCycle, tenureUnits: number): number {
  const n = Math.max(0, Number(tenureUnits) || 0);
  switch (cycle) {
    case 'Daily':
      return n;
    case '15 Days':
      return n * 15;
    case 'Monthly':
      return n * 30;
    case 'Weekly':
    default:
      return n * 7;
  }
}

/**
 * Computes an installment due date (YYYY-MM-DD) for 0-based or 1-based period offset.
 */
export function addCycleDateOffset(
  baseDateIso: string,
  cycle: LoanCollectionCycle,
  offset: number
): string {
  const safeBase = /^\d{4}-\d{2}-\d{2}/.test(baseDateIso)
    ? baseDateIso.slice(0, 10)
    : new Date().toISOString().slice(0, 10);
  const [year, month, day] = safeBase.split('-').map(Number);

  if (cycle === 'Daily') {
    return new Date(Date.UTC(year, month - 1, day + offset)).toISOString().slice(0, 10);
  }
  if (cycle === 'Weekly') {
    return new Date(Date.UTC(year, month - 1, day + offset * 7)).toISOString().slice(0, 10);
  }
  if (cycle === '15 Days') {
    return new Date(Date.UTC(year, month - 1, day + offset * 15)).toISOString().slice(0, 10);
  }

  // Monthly: clamp to end of month so Jan 31 + 1 month lands on Feb 28/29.
  const targetMonthIndex = month - 1 + offset;
  const targetYear = year + Math.floor(targetMonthIndex / 12);
  const normalizedMonth = ((targetMonthIndex % 12) + 12) % 12;
  const maxDayInTargetMonth = new Date(Date.UTC(targetYear, normalizedMonth + 1, 0)).getUTCDate();
  const clampedDay = Math.min(day, maxDayInTargetMonth);
  return new Date(Date.UTC(targetYear, normalizedMonth, clampedDay)).toISOString().slice(0, 10);
}

/**
 * Replaces legacy auto-calculated ₹602 installment with ₹700 unless an operator
 * explicitly set a custom manual EMI override.
 */
export function normalizeDefaultGroupEmi(
  emi: unknown,
  options?: { manualOverride?: boolean }
): number {
  const rounded = Math.max(0, Math.round(Number(emi) || 0));
  if (options?.manualOverride) return rounded;
  return rounded === 602 ? 700 : rounded;
}

/**
 * Shared EMI & interest calculator used uniformly by Group Loan and Business Loan.
 */
export function calculateCycleInstallment(input: CycleInstallmentInput): CycleInstallmentResult {
  const principal = Math.max(0, Number(input.principal) || 0);
  const tenureUnits = Math.max(0, Number(input.tenureUnits) || 0);
  const annualInterestRate = Math.max(0, Number(input.annualInterestRate) || 0);
  const frequency = normalizeLoanCycle(input.frequency);
  const interestType = input.interestType || 'FLAT';
  const yearFraction = getCycleYearFraction(frequency, tenureUnits);

  let totalInterest = 0;
  let installmentAmount = 0;

  if (principal > 0 && tenureUnits > 0) {
    if (interestType === 'REDUCING' && annualInterestRate > 0) {
      const periodsPerYear = getCyclePeriodsPerYear(frequency);
      const periodicRate = annualInterestRate / 100 / periodsPerYear;
      const factor = Math.pow(1 + periodicRate, tenureUnits);
      const exactEmi = factor > 1 ? (principal * periodicRate * factor) / (factor - 1) : principal / tenureUnits;
      installmentAmount = Math.round(exactEmi);
      totalInterest = Math.max(0, Math.round(exactEmi * tenureUnits - principal));
    } else {
      totalInterest = annualInterestRate > 0 ? Math.round(principal * (annualInterestRate / 100) * yearFraction) : 0;
      installmentAmount = Math.round((principal + totalInterest) / tenureUnits);
    }
    if (installmentAmount === 602) {
      installmentAmount = 700;
      totalInterest = Math.max(0, installmentAmount * tenureUnits - principal);
    }
  }

  const totalPayable = principal + totalInterest;
  const principalPerInstallment = tenureUnits > 0 ? Math.round(principal / tenureUnits) : 0;
  const interestPerInstallment = tenureUnits > 0 ? Math.round(totalInterest / tenureUnits) : 0;

  return {
    principal,
    tenureUnits,
    annualInterestRate,
    frequency,
    yearFraction,
    totalInterest,
    totalPayable,
    installmentAmount,
    principalPerInstallment,
    interestPerInstallment,
  };
}
