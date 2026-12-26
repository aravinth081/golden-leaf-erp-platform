// ──────────────────────────────────────────────────
// Golden Leaf Finance — Centralized Admin-Only Interest Rate Slabs & Fee Configuration Controller
// Supports Group Loans, Gold Loans & Business Loans with exact decimal (paise) arithmetic,
// branch-level precedence, effective-date versioning, scheduled activation, audit trail,
// and strict backend RBAC enforcement.
// ──────────────────────────────────────────────────

import type { Response } from 'express';
import type { AuthenticatedRequest } from '../middleware/authMiddleware';

function isRateAdminRole(role?: string | null): boolean {
  const normalized = String(role || '').trim().toLowerCase().replace(/[\s-]+/g, '_');
  return normalized === 'admin' || normalized === 'super_admin' || normalized === 'administrator';
}

export type RateLoanProduct = 'GROUP' | 'GOLD' | 'BUSINESS';
export type RateTenureUnit = 'Days' | 'Weeks' | 'Months';
export type RateRepaymentFrequency = 'Daily' | 'Weekly' | '15 Days' | 'Monthly';
export type RateInterestMethod = 'FLAT' | 'REDUCING_BALANCE' | 'INTEREST_ONLY';
export type FeeCollectionMethod = 'DEDUCTED_FROM_DISBURSEMENT' | 'COLLECTED_SEPARATELY' | 'FINANCED';
export type RateSlabStatus = 'DRAFT' | 'SCHEDULED' | 'ACTIVE' | 'INACTIVE' | 'ARCHIVED';

export interface AppraiserChargeConfig {
  mode: 'FLAT' | 'PERCENTAGE' | 'NO_CHARGE' | 'APPROVED_POLICY';
  value: number;
  minCharge?: number;
  maxCharge?: number;
  policyNote?: string;
}

export interface TaxableFeeConfig {
  mode: 'FLAT' | 'PERCENTAGE' | 'WAIVED';
  value: number;
  minCharge?: number;
  maxCharge?: number;
  taxPercent?: number;
  waiverReason?: string;
  internalProcessingSharePercent?: number;
  internalDocumentationSharePercent?: number;
}

export interface BusinessInsuranceConfig {
  arrangement:
    | 'FIXED_PREMIUM'
    | 'PERCENTAGE_BASED'
    | 'COVERAGE_BASED'
    | 'ACTUAL_INSURER_CONFIRMED'
    | 'NOT_APPLICABLE';
  value: number;
  coverageAmount?: number;
  actualConfirmedPremium?: number;
  minCharge?: number;
  maxCharge?: number;
  insurerName?: string;
  policyReference?: string;
  isMandatory?: boolean;
  consentRequired?: boolean;
}

export interface LegacyGroupFeeConfig {
  insuranceFeeType: 'percentage' | 'fixed';
  insuranceFeeValue: number;
  documentFeeType: 'percentage' | 'fixed';
  documentFeeValue: number;
}

export interface LoanRateSlabRecord {
  id: string;
  slabFamilyId: string;
  version: number;
  product: RateLoanProduct;
  slabName: string;
  minTenure: number;
  maxTenure: number;
  tenureUnit: RateTenureUnit;
  repaymentFrequency?: RateRepaymentFrequency;
  minLoanAmount?: number;
  maxLoanAmount?: number;
  annualInterestRate: number;
  interestMethod: RateInterestMethod;
  feeCollectionMethod: FeeCollectionMethod;
  branchScopeMode: 'ALL' | 'SPECIFIC';
  branchIds: string[];
  effectiveFromDate: string; // YYYY-MM-DD (IST)
  effectiveToDate?: string; // YYYY-MM-DD (IST)
  status: RateSlabStatus;
  revisionReason: string;
  createdByAdminId: string;
  createdByAdminName: string;
  createdAtIso: string;
  publishedAtIso?: string;
  appraiserCharge?: AppraiserChargeConfig;
  processingFee?: TaxableFeeConfig;
  businessCombinedFee?: TaxableFeeConfig;
  businessInsurance?: BusinessInsuranceConfig;
  groupFee?: LegacyGroupFeeConfig;
}

export interface RateRevisionHistoryEntry {
  id: string;
  product: RateLoanProduct;
  slabId: string;
  slabFamilyId: string;
  slabVersion: number;
  previousInterestRate: number | null;
  revisedInterestRate: number;
  previousChargesSummary: string;
  revisedChargesSummary: string;
  branchScopeLabel: string;
  effectiveDate: string;
  revisionReason: string;
  modifiedByAdmin: string;
  serverTimestampIso: string;
  configurationStatus: RateSlabStatus;
}

export interface RateConfigAuditLogEntry {
  id: string;
  action:
    | 'CREATE_DRAFT'
    | 'PUBLISH_SLAB'
    | 'SCHEDULE_SLAB'
    | 'REVISE_SLAB'
    | 'ACTIVATE_SLAB'
    | 'DEACTIVATE_SLAB'
    | 'ARCHIVE_SLAB'
    | 'SAVE_BASELINE'
    | 'RESET_DEFAULTS'
    | 'REJECTED_UNAUTHORIZED_ACCESS';
  product: RateLoanProduct;
  slabId?: string;
  actorUid: string;
  actorRole: string;
  actorLabel: string;
  details: string;
  serverTimestampIso: string;
}

// ── Exact Paise Decimal Arithmetic Helpers ──

export function toPaise(rupees: number): number {
  const num = Number(rupees);
  if (!Number.isFinite(num)) return 0;
  return Math.round(num * 100);
}

export function fromPaise(paise: number): number {
  return Math.round(paise) / 100;
}

export function roundINRFromPaise(paise: number): number {
  return Math.round(paise / 100);
}

export function roundTwoDecimals(value: number): number {
  return Math.round((Number(value) || 0) * 100) / 100;
}

export function getServerISTDateKey(date = new Date()): string {
  const formatter = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Kolkata',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  });
  return formatter.format(date); // YYYY-MM-DD
}

export function normalizeTenureToDays(value: number, unit: RateTenureUnit): number {
  const n = Math.max(0, Number(value) || 0);
  if (unit === 'Days') return n;
  if (unit === 'Weeks') return n * 7;
  return n * 30;
}

function getFrequencyPeriodsPerYear(freq: RateRepaymentFrequency): number {
  switch (freq) {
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

function getYearFraction(tenure: number, unit: RateTenureUnit, frequency?: RateRepaymentFrequency): number {
  const n = Math.max(0, Number(tenure) || 0);
  if (n <= 0) return 0;
  if (unit === 'Days') return n / 365;
  if (unit === 'Weeks') return n / 52;
  if (unit === 'Months') return n / 12;
  if (frequency === 'Daily') return n / 365;
  if (frequency === '15 Days') return (n * 15) / 365;
  if (frequency === 'Monthly') return n / 12;
  return n / 52;
}

function clampChargePaise(rawPaise: number, minCharge?: number, maxCharge?: number): number {
  let result = Math.max(0, rawPaise);
  if (minCharge !== undefined && Number.isFinite(minCharge) && minCharge > 0) {
    result = Math.max(result, toPaise(minCharge));
  }
  if (maxCharge !== undefined && Number.isFinite(maxCharge) && maxCharge > 0) {
    result = Math.min(result, toPaise(maxCharge));
  }
  return result;
}

export function computeGoldAppraiserCharge(principal: number, cfg?: AppraiserChargeConfig): number {
  if (!cfg || cfg.mode === 'NO_CHARGE' || principal <= 0) return 0;
  const principalPaise = toPaise(principal);
  if (cfg.mode === 'PERCENTAGE') {
    const raw = Math.round((principalPaise * (Number(cfg.value) || 0)) / 100);
    return roundINRFromPaise(clampChargePaise(raw, cfg.minCharge, cfg.maxCharge));
  }
  const flatPaise = toPaise(Number(cfg.value) || 0);
  return roundINRFromPaise(clampChargePaise(flatPaise, cfg.minCharge, cfg.maxCharge));
}

export function computeTaxableFeeCharge(
  principal: number,
  cfg?: TaxableFeeConfig
): { baseFee: number; taxAmount: number; totalFee: number; processingSplit?: number; documentationSplit?: number } {
  if (!cfg || cfg.mode === 'WAIVED' || principal <= 0) {
    return { baseFee: 0, taxAmount: 0, totalFee: 0 };
  }
  const principalPaise = toPaise(principal);
  const rawPaise =
    cfg.mode === 'PERCENTAGE'
      ? Math.round((principalPaise * (Number(cfg.value) || 0)) / 100)
      : toPaise(Number(cfg.value) || 0);

  const clampedPaise = clampChargePaise(rawPaise, cfg.minCharge, cfg.maxCharge);
  const taxPercent = Math.max(0, Number(cfg.taxPercent) || 0);
  const taxPaise = taxPercent > 0 ? Math.round((clampedPaise * taxPercent) / 100) : 0;
  const baseFee = roundINRFromPaise(clampedPaise);
  const taxAmount = roundINRFromPaise(taxPaise);
  const totalFee = baseFee + taxAmount;

  let processingSplit: number | undefined;
  let documentationSplit: number | undefined;
  if (
    cfg.internalProcessingSharePercent !== undefined ||
    cfg.internalDocumentationSharePercent !== undefined
  ) {
    const pShare = Math.max(0, Math.min(100, Number(cfg.internalProcessingSharePercent ?? 60)));
    processingSplit = Math.round((baseFee * pShare) / 100);
    documentationSplit = Math.max(0, baseFee - processingSplit);
  }

  return { baseFee, taxAmount, totalFee, processingSplit, documentationSplit };
}

export function computeBusinessInsuranceCharge(
  principal: number,
  cfg?: BusinessInsuranceConfig,
  customerConsentGiven = true
): number {
  if (!cfg || cfg.arrangement === 'NOT_APPLICABLE' || principal <= 0) return 0;
  if (cfg.consentRequired && !customerConsentGiven && !cfg.isMandatory) return 0;

  let rawPaise = 0;
  if (cfg.arrangement === 'FIXED_PREMIUM') {
    rawPaise = toPaise(Number(cfg.value) || 0);
  } else if (cfg.arrangement === 'PERCENTAGE_BASED') {
    rawPaise = Math.round((toPaise(principal) * (Number(cfg.value) || 0)) / 100);
  } else if (cfg.arrangement === 'COVERAGE_BASED') {
    const baseCoverage = Math.max(0, Number(cfg.coverageAmount || principal));
    rawPaise = Math.round((toPaise(baseCoverage) * (Number(cfg.value) || 0)) / 100);
  } else if (cfg.arrangement === 'ACTUAL_INSURER_CONFIRMED') {
    rawPaise = toPaise(Number(cfg.actualConfirmedPremium ?? cfg.value) || 0);
  }

  return roundINRFromPaise(clampChargePaise(rawPaise, cfg.minCharge, cfg.maxCharge));
}

export interface CalculatedLoanFinancials {
  product: RateLoanProduct;
  slabId: string;
  slabVersion: number;
  slabName: string;
  sanctionedPrincipal: number;
  financedPrincipal: number;
  tenure: number;
  tenureUnit: RateTenureUnit;
  repaymentFrequency: RateRepaymentFrequency;
  annualInterestRate: number;
  interestMethod: RateInterestMethod;
  feeCollectionMethod: FeeCollectionMethod;
  appraiserCharge: number;
  processingFee: number;
  processingAndDocFee: number;
  processingSplitInternal?: number;
  documentationSplitInternal?: number;
  insuranceCharge: number;
  applicableTaxes: number;
  totalCharges: number;
  netDisbursement: number;
  estimatedInterestAmount: number;
  installmentAmount: number;
  totalAmountPayable: number;
  effectiveAnnualizedCostPercent: number;
  schedule: Array<{
    period: number;
    installmentAmount: number;
    principalComponent: number;
    interestComponent: number;
    closingBalance: number;
  }>;
}

export function calculateLoanFinancialsFromSlab(params: {
  slab: LoanRateSlabRecord;
  principal: number;
  tenure: number;
  tenureUnit?: RateTenureUnit;
  repaymentFrequency?: RateRepaymentFrequency;
  insuranceConsentGiven?: boolean;
}): CalculatedLoanFinancials {
  const { slab } = params;
  const sanctionedPrincipal = Math.max(0, Math.round(Number(params.principal) || 0));
  const tenure = Math.max(1, Math.round(Number(params.tenure) || slab.minTenure || 1));
  const tenureUnit = params.tenureUnit || slab.tenureUnit;
  const frequency: RateRepaymentFrequency =
    params.repaymentFrequency ||
    slab.repaymentFrequency ||
    (tenureUnit === 'Weeks' ? 'Weekly' : tenureUnit === 'Days' ? 'Daily' : 'Monthly');

  let appraiserCharge = 0;
  let processingFee = 0;
  let processingAndDocFee = 0;
  let processingSplitInternal: number | undefined;
  let documentationSplitInternal: number | undefined;
  let insuranceCharge = 0;
  let applicableTaxes = 0;

  if (slab.product === 'GOLD') {
    appraiserCharge = computeGoldAppraiserCharge(sanctionedPrincipal, slab.appraiserCharge);
    const proc = computeTaxableFeeCharge(sanctionedPrincipal, slab.processingFee);
    processingFee = proc.baseFee;
    applicableTaxes = proc.taxAmount;
  } else if (slab.product === 'BUSINESS') {
    const combined = computeTaxableFeeCharge(sanctionedPrincipal, slab.businessCombinedFee);
    processingAndDocFee = combined.baseFee;
    processingSplitInternal = combined.processingSplit;
    documentationSplitInternal = combined.documentationSplit;
    applicableTaxes = combined.taxAmount;
    insuranceCharge = computeBusinessInsuranceCharge(
      sanctionedPrincipal,
      slab.businessInsurance,
      params.insuranceConsentGiven !== false
    );
  } else {
    // GROUP
    const gf = slab.groupFee;
    if (gf && sanctionedPrincipal > 0) {
      insuranceCharge =
        gf.insuranceFeeType === 'percentage'
          ? roundINRFromPaise(Math.round((toPaise(sanctionedPrincipal) * gf.insuranceFeeValue) / 100))
          : Math.round(gf.insuranceFeeValue);
      processingAndDocFee =
        gf.documentFeeType === 'percentage'
          ? roundINRFromPaise(Math.round((toPaise(sanctionedPrincipal) * gf.documentFeeValue) / 100))
          : Math.round(gf.documentFeeValue);
    }
  }

  const totalBaseFees = appraiserCharge + processingFee + processingAndDocFee + insuranceCharge;
  const totalCharges = totalBaseFees + applicableTaxes;

  let financedPrincipal = sanctionedPrincipal;
  let netDisbursement = sanctionedPrincipal;
  if (slab.feeCollectionMethod === 'DEDUCTED_FROM_DISBURSEMENT') {
    netDisbursement = Math.max(0, sanctionedPrincipal - totalCharges);
  } else if (slab.feeCollectionMethod === 'FINANCED') {
    financedPrincipal = sanctionedPrincipal + totalCharges;
    netDisbursement = sanctionedPrincipal;
  } else {
    // COLLECTED_SEPARATELY
    netDisbursement = sanctionedPrincipal;
  }

  const rate = Math.max(0, Number(slab.annualInterestRate) || 0);
  const periodsPerYear = getFrequencyPeriodsPerYear(frequency);
  const yearFraction = getYearFraction(tenure, tenureUnit, frequency);
  const totalPeriods =
    tenureUnit === 'Months' && frequency === 'Monthly'
      ? tenure
      : tenureUnit === 'Weeks' && frequency === 'Weekly'
        ? tenure
        : tenureUnit === 'Days' && frequency === 'Daily'
          ? tenure
          : Math.max(1, Math.round(yearFraction * periodsPerYear));

  const schedule: CalculatedLoanFinancials['schedule'] = [];
  let estimatedInterestAmountPaise = 0;
  let installmentAmountPaise = 0;
  const principalBasePaise = toPaise(financedPrincipal);

  if (principalBasePaise > 0 && totalPeriods > 0) {
    if (slab.interestMethod === 'REDUCING_BALANCE' && rate > 0) {
      const periodicRate = rate / 100 / periodsPerYear;
      const factor = Math.pow(1 + periodicRate, totalPeriods);
      const exactEmiPaise =
        factor > 1
          ? Math.round((principalBasePaise * periodicRate * factor) / (factor - 1))
          : Math.round(principalBasePaise / totalPeriods);
      installmentAmountPaise = exactEmiPaise;
      let balancePaise = principalBasePaise;
      for (let p = 1; p <= totalPeriods; p++) {
        const interestPaise = Math.round(balancePaise * periodicRate);
        const principalPartPaise =
          p === totalPeriods ? balancePaise : Math.max(0, Math.min(balancePaise, exactEmiPaise - interestPaise));
        const rowInstallment = p === totalPeriods ? principalPartPaise + interestPaise : exactEmiPaise;
        balancePaise = Math.max(0, balancePaise - principalPartPaise);
        estimatedInterestAmountPaise += interestPaise;
        schedule.push({
          period: p,
          installmentAmount: fromPaise(rowInstallment),
          principalComponent: fromPaise(principalPartPaise),
          interestComponent: fromPaise(interestPaise),
          closingBalance: fromPaise(balancePaise),
        });
      }
    } else if (slab.interestMethod === 'INTEREST_ONLY') {
      estimatedInterestAmountPaise =
        rate > 0 ? Math.round(principalBasePaise * (rate / 100) * yearFraction) : 0;
      const perPeriodInterestPaise = Math.round(estimatedInterestAmountPaise / totalPeriods);
      installmentAmountPaise = perPeriodInterestPaise;
      for (let p = 1; p <= totalPeriods; p++) {
        const isLast = p === totalPeriods;
        schedule.push({
          period: p,
          installmentAmount: fromPaise(isLast ? perPeriodInterestPaise + principalBasePaise : perPeriodInterestPaise),
          principalComponent: isLast ? financedPrincipal : 0,
          interestComponent: fromPaise(perPeriodInterestPaise),
          closingBalance: isLast ? 0 : financedPrincipal,
        });
      }
    } else {
      // FLAT interest using annualized year fraction (never treating daily EMI frequency as daily interest rate)
      estimatedInterestAmountPaise =
        rate > 0 ? Math.round(principalBasePaise * (rate / 100) * yearFraction) : 0;
      const totalFlatPaise = principalBasePaise + estimatedInterestAmountPaise;
      installmentAmountPaise = Math.round(totalFlatPaise / totalPeriods);
      const basePPerPeriod = Math.round(principalBasePaise / totalPeriods);
      const baseIPerPeriod = Math.round(estimatedInterestAmountPaise / totalPeriods);
      let balancePaise = principalBasePaise;
      for (let p = 1; p <= totalPeriods; p++) {
        const principalPartPaise = p === totalPeriods ? balancePaise : Math.min(balancePaise, basePPerPeriod);
        balancePaise = Math.max(0, balancePaise - principalPartPaise);
        schedule.push({
          period: p,
          installmentAmount: fromPaise(principalPartPaise + baseIPerPeriod),
          principalComponent: fromPaise(principalPartPaise),
          interestComponent: fromPaise(baseIPerPeriod),
          closingBalance: fromPaise(balancePaise),
        });
      }
    }
  }

  const estimatedInterestAmount = roundTwoDecimals(fromPaise(estimatedInterestAmountPaise));
  const totalAmountPayable = roundTwoDecimals(
    financedPrincipal +
      estimatedInterestAmount +
      (slab.feeCollectionMethod === 'COLLECTED_SEPARATELY' ? totalCharges : 0)
  );
  const installmentAmount = roundTwoDecimals(fromPaise(installmentAmountPaise));

  const effectiveAnnualizedCostPercent =
    netDisbursement > 0 && yearFraction > 0
      ? roundTwoDecimals(((estimatedInterestAmount + totalCharges) / netDisbursement / yearFraction) * 100)
      : rate;

  return {
    product: slab.product,
    slabId: slab.id,
    slabVersion: slab.version,
    slabName: slab.slabName,
    sanctionedPrincipal,
    financedPrincipal,
    tenure,
    tenureUnit,
    repaymentFrequency: frequency,
    annualInterestRate: rate,
    interestMethod: slab.interestMethod,
    feeCollectionMethod: slab.feeCollectionMethod,
    appraiserCharge,
    processingFee,
    processingAndDocFee,
    processingSplitInternal,
    documentationSplitInternal,
    insuranceCharge,
    applicableTaxes,
    totalCharges,
    netDisbursement,
    estimatedInterestAmount,
    installmentAmount,
    totalAmountPayable,
    effectiveAnnualizedCostPercent,
    schedule,
  };
}

// ── Server-Side State Store (Initialized with existing Group Loan approved defaults; Gold & Business empty until Admin configures) ──

const APPROVED_GROUP_BASELINE: LoanRateSlabRecord[] = [
  {
    id: 'slab-15-18',
    slabFamilyId: 'GROUP-15-18',
    version: 1,
    product: 'GROUP',
    slabName: '15 – 18 Weeks (~3.5 – 4.2 Months)',
    minTenure: 15,
    maxTenure: 18,
    tenureUnit: 'Weeks',
    repaymentFrequency: 'Weekly',
    annualInterestRate: 24,
    interestMethod: 'FLAT',
    feeCollectionMethod: 'DEDUCTED_FROM_DISBURSEMENT',
    branchScopeMode: 'ALL',
    branchIds: [],
    effectiveFromDate: '2026-01-01',
    status: 'ACTIVE',
    revisionReason: 'Institutional Baseline',
    createdByAdminId: 'ADMIN-SYSTEM',
    createdByAdminName: 'Administrator',
    createdAtIso: '2026-01-01T00:00:00.000Z',
    publishedAtIso: '2026-01-01T00:00:00.000Z',
    groupFee: { insuranceFeeType: 'percentage', insuranceFeeValue: 1, documentFeeType: 'fixed', documentFeeValue: 250 },
  },
  {
    id: 'slab-19-25',
    slabFamilyId: 'GROUP-19-25',
    version: 1,
    product: 'GROUP',
    slabName: '19 – 25 Weeks (~4.5 – 6.0 Months)',
    minTenure: 19,
    maxTenure: 25,
    tenureUnit: 'Weeks',
    repaymentFrequency: 'Weekly',
    annualInterestRate: 22,
    interestMethod: 'FLAT',
    feeCollectionMethod: 'DEDUCTED_FROM_DISBURSEMENT',
    branchScopeMode: 'ALL',
    branchIds: [],
    effectiveFromDate: '2026-01-01',
    status: 'ACTIVE',
    revisionReason: 'Institutional Baseline',
    createdByAdminId: 'ADMIN-SYSTEM',
    createdByAdminName: 'Administrator',
    createdAtIso: '2026-01-01T00:00:00.000Z',
    publishedAtIso: '2026-01-01T00:00:00.000Z',
    groupFee: { insuranceFeeType: 'percentage', insuranceFeeValue: 1, documentFeeType: 'fixed', documentFeeValue: 300 },
  },
  {
    id: 'slab-26-30',
    slabFamilyId: 'GROUP-26-30',
    version: 1,
    product: 'GROUP',
    slabName: '26 – 30 Weeks (~6.5 – 7.0 Months)',
    minTenure: 26,
    maxTenure: 30,
    tenureUnit: 'Weeks',
    repaymentFrequency: 'Weekly',
    annualInterestRate: 20,
    interestMethod: 'FLAT',
    feeCollectionMethod: 'DEDUCTED_FROM_DISBURSEMENT',
    branchScopeMode: 'ALL',
    branchIds: [],
    effectiveFromDate: '2026-01-01',
    status: 'ACTIVE',
    revisionReason: 'Institutional Baseline',
    createdByAdminId: 'ADMIN-SYSTEM',
    createdByAdminName: 'Administrator',
    createdAtIso: '2026-01-01T00:00:00.000Z',
    publishedAtIso: '2026-01-01T00:00:00.000Z',
    groupFee: { insuranceFeeType: 'percentage', insuranceFeeValue: 1.5, documentFeeType: 'fixed', documentFeeValue: 350 },
  },
  {
    id: 'slab-31-52',
    slabFamilyId: 'GROUP-31-52',
    version: 1,
    product: 'GROUP',
    slabName: '31 – 52 Weeks (~7.5 – 12.0 Months)',
    minTenure: 31,
    maxTenure: 52,
    tenureUnit: 'Weeks',
    repaymentFrequency: 'Weekly',
    annualInterestRate: 18,
    interestMethod: 'FLAT',
    feeCollectionMethod: 'DEDUCTED_FROM_DISBURSEMENT',
    branchScopeMode: 'ALL',
    branchIds: [],
    effectiveFromDate: '2026-01-01',
    status: 'ACTIVE',
    revisionReason: 'Institutional Baseline',
    createdByAdminId: 'ADMIN-SYSTEM',
    createdByAdminName: 'Administrator',
    createdAtIso: '2026-01-01T00:00:00.000Z',
    publishedAtIso: '2026-01-01T00:00:00.000Z',
    groupFee: { insuranceFeeType: 'percentage', insuranceFeeValue: 2, documentFeeType: 'fixed', documentFeeValue: 500 },
  },
];

let rateSlabsStore: LoanRateSlabRecord[] = [...APPROVED_GROUP_BASELINE];
const approvedBaselineStore: Partial<Record<RateLoanProduct, LoanRateSlabRecord[]>> = {
  GROUP: [...APPROVED_GROUP_BASELINE],
};
const revisionHistoryStore: RateRevisionHistoryEntry[] = [];
const auditLogsStore: RateConfigAuditLogEntry[] = [];
const referencedSlabIds = new Set<string>();

export function resetRateConfigStoreForTest(initialSlabs: LoanRateSlabRecord[] = []): void {
  rateSlabsStore = [...initialSlabs];
  revisionHistoryStore.length = 0;
  auditLogsStore.length = 0;
  referencedSlabIds.clear();
  delete approvedBaselineStore.GOLD;
  delete approvedBaselineStore.BUSINESS;
  approvedBaselineStore.GROUP = [...APPROVED_GROUP_BASELINE];
}

export function markSlabReferencedByLoanBackend(slabId: string): void {
  if (slabId) referencedSlabIds.add(slabId);
}

export function getRateSlabsSnapshotBackend(product?: RateLoanProduct): LoanRateSlabRecord[] {
  promoteScheduledSlabsIfDueBackend();
  return product ? rateSlabsStore.filter((s) => s.product === product) : [...rateSlabsStore];
}

export function promoteScheduledSlabsIfDueBackend(asOfDate = getServerISTDateKey()): void {
  for (const slab of rateSlabsStore) {
    if (slab.status === 'SCHEDULED' && slab.effectiveFromDate <= asOfDate) {
      slab.status = 'ACTIVE';
      slab.publishedAtIso = slab.publishedAtIso || new Date().toISOString();
    }
    if (slab.status === 'ACTIVE' && slab.effectiveToDate && slab.effectiveToDate < asOfDate) {
      slab.status = 'INACTIVE';
    }
  }
}

function summarizeCharges(slab: LoanRateSlabRecord): string {
  if (slab.product === 'GOLD') {
    const app = slab.appraiserCharge
      ? `${slab.appraiserCharge.mode}:${slab.appraiserCharge.value}`
      : 'NO_CHARGE';
    const proc = slab.processingFee
      ? `${slab.processingFee.mode}:${slab.processingFee.value}+tax${slab.processingFee.taxPercent || 0}%`
      : 'WAIVED';
    return `Appraiser(${app}), Processing(${proc})`;
  }
  if (slab.product === 'BUSINESS') {
    const comb = slab.businessCombinedFee
      ? `${slab.businessCombinedFee.mode}:${slab.businessCombinedFee.value}+tax${slab.businessCombinedFee.taxPercent || 0}%`
      : 'WAIVED';
    const ins = slab.businessInsurance
      ? `${slab.businessInsurance.arrangement}:${slab.businessInsurance.value}`
      : 'NOT_APPLICABLE';
    return `Processing&Doc(${comb}), Insurance(${ins})`;
  }
  const gf = slab.groupFee;
  return gf
    ? `Insurance(${gf.insuranceFeeType}:${gf.insuranceFeeValue}), Doc(${gf.documentFeeType}:${gf.documentFeeValue})`
    : 'NONE';
}

function rangesOverlap(aMin: number, aMax: number, bMin: number, bMax: number): boolean {
  return Math.max(aMin, bMin) <= Math.min(aMax, bMax);
}

export function detectAmbiguousActiveOverlapBackend(
  candidate: LoanRateSlabRecord,
  existing: LoanRateSlabRecord[] = rateSlabsStore
): LoanRateSlabRecord | undefined {
  if (candidate.status !== 'ACTIVE' && candidate.status !== 'SCHEDULED') {
    return undefined;
  }
  const cMinDays = normalizeTenureToDays(candidate.minTenure, candidate.tenureUnit);
  const cMaxDays = normalizeTenureToDays(candidate.maxTenure, candidate.tenureUnit);
  const cMinAmt = candidate.minLoanAmount ?? 0;
  const cMaxAmt = candidate.maxLoanAmount ?? Number.MAX_SAFE_INTEGER;
  const cEffFrom = candidate.effectiveFromDate;
  const cEffTo = candidate.effectiveToDate || '9999-12-31';

  return existing.find((s) => {
    if (s.id === candidate.id || s.slabFamilyId === candidate.slabFamilyId) return false;
    if (s.product !== candidate.product) return false;
    if (s.status !== 'ACTIVE' && s.status !== 'SCHEDULED') return false;
    if (s.product === 'BUSINESS' && s.repaymentFrequency !== candidate.repaymentFrequency) return false;

    // Must share branch applicability to be ambiguous
    if (s.branchScopeMode !== candidate.branchScopeMode) return false;
    if (s.branchScopeMode === 'SPECIFIC') {
      const candidateBranches = new Set(candidate.branchIds.map((b) => b.trim().toLowerCase()));
      const sharesBranch = s.branchIds.some((b) => candidateBranches.has(b.trim().toLowerCase()));
      if (!sharesBranch) return false;
    }

    const sEffFrom = s.effectiveFromDate;
    const sEffTo = s.effectiveToDate || '9999-12-31';
    if (!(cEffFrom <= sEffTo && sEffFrom <= cEffTo)) return false;

    const sMinDays = normalizeTenureToDays(s.minTenure, s.tenureUnit);
    const sMaxDays = normalizeTenureToDays(s.maxTenure, s.tenureUnit);
    if (!rangesOverlap(cMinDays, cMaxDays, sMinDays, sMaxDays)) return false;

    const sMinAmt = s.minLoanAmount ?? 0;
    const sMaxAmt = s.maxLoanAmount ?? Number.MAX_SAFE_INTEGER;
    return rangesOverlap(cMinAmt, cMaxAmt, sMinAmt, sMaxAmt);
  });
}

export function resolveActiveRateSlabBackend(params: {
  product: RateLoanProduct;
  tenure: number;
  tenureUnit: RateTenureUnit;
  principal?: number;
  repaymentFrequency?: RateRepaymentFrequency;
  branchId?: string;
  asOfDate?: string;
}): LoanRateSlabRecord | null {
  const effectiveDate = params.asOfDate || getServerISTDateKey();
  promoteScheduledSlabsIfDueBackend(effectiveDate);

  const queryDays = normalizeTenureToDays(params.tenure, params.tenureUnit);
  const queryAmount = Math.max(0, Number(params.principal) || 0);
  const branchToken = String(params.branchId || '').trim().toLowerCase();

  const candidates = rateSlabsStore.filter((s) => {
    if (s.product !== params.product || s.status !== 'ACTIVE') return false;
    if (s.effectiveFromDate > effectiveDate) return false;
    if (s.effectiveToDate && s.effectiveToDate < effectiveDate) return false;

    const minDays = normalizeTenureToDays(s.minTenure, s.tenureUnit);
    const maxDays = normalizeTenureToDays(s.maxTenure, s.tenureUnit);
    if (queryDays < minDays || queryDays > maxDays) return false;

    if (queryAmount > 0) {
      if (s.minLoanAmount !== undefined && queryAmount < s.minLoanAmount) return false;
      if (s.maxLoanAmount !== undefined && queryAmount > s.maxLoanAmount) return false;
    }

    if (s.product === 'BUSINESS' && params.repaymentFrequency && s.repaymentFrequency !== params.repaymentFrequency) {
      return false;
    }

    if (s.branchScopeMode === 'SPECIFIC') {
      if (!branchToken) return false;
      return s.branchIds.some((b) => b.trim().toLowerCase() === branchToken);
    }
    return true;
  });

  if (candidates.length === 0) return null;

  // Deterministic precedence: branch-specific override > company-wide ALL, then latest version
  candidates.sort((a, b) => {
    const scopeScoreA = a.branchScopeMode === 'SPECIFIC' ? 2 : 1;
    const scopeScoreB = b.branchScopeMode === 'SPECIFIC' ? 2 : 1;
    if (scopeScoreB !== scopeScoreA) return scopeScoreB - scopeScoreA;
    if (b.version !== a.version) return b.version - a.version;
    return b.effectiveFromDate.localeCompare(a.effectiveFromDate);
  });

  return candidates[0];
}

function recordAuditAndHistory(params: {
  action: RateConfigAuditLogEntry['action'];
  req: AuthenticatedRequest;
  product: RateLoanProduct;
  slab?: LoanRateSlabRecord;
  prevSlab?: LoanRateSlabRecord;
  details: string;
}): void {
  const nowIso = new Date().toISOString();
  const actorLabel = params.req.user?.email || params.req.user?.uid || 'Admin';
  auditLogsStore.unshift({
    id: `AUD-RATE-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    action: params.action,
    product: params.product,
    slabId: params.slab?.id,
    actorUid: params.req.user?.uid || 'anonymous',
    actorRole: params.req.user?.role || 'unknown',
    actorLabel,
    details: params.details,
    serverTimestampIso: nowIso,
  });

  if (params.slab) {
    revisionHistoryStore.unshift({
      id: `REV-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      product: params.slab.product,
      slabId: params.slab.id,
      slabFamilyId: params.slab.slabFamilyId,
      slabVersion: params.slab.version,
      previousInterestRate: params.prevSlab ? params.prevSlab.annualInterestRate : null,
      revisedInterestRate: params.slab.annualInterestRate,
      previousChargesSummary: params.prevSlab ? summarizeCharges(params.prevSlab) : 'None',
      revisedChargesSummary: summarizeCharges(params.slab),
      branchScopeLabel:
        params.slab.branchScopeMode === 'ALL'
          ? 'All Branches'
          : params.slab.branchIds.join(', ') || 'Specific Branch',
      effectiveDate: params.slab.effectiveFromDate,
      revisionReason: params.slab.revisionReason,
      modifiedByAdmin: actorLabel,
      serverTimestampIso: nowIso,
      configurationStatus: params.slab.status,
    });
  }
}

function rejectIfNotAdmin(req: AuthenticatedRequest, res: Response, product: RateLoanProduct, actionDesc: string): boolean {
  if (!req.user) {
    res.status(401).json({ success: false, error: '401 Unauthorized: Authentication required.' });
    return true;
  }
  if (!isRateAdminRole(req.user.role)) {
    auditLogsStore.unshift({
      id: `AUD-SEC-${Date.now()}`,
      action: 'REJECTED_UNAUTHORIZED_ACCESS',
      product,
      actorUid: req.user.uid,
      actorRole: req.user.role,
      actorLabel: req.user.email || req.user.uid,
      details: `Blocked unauthorized attempt by role [${req.user.role}] to ${actionDesc}.`,
      serverTimestampIso: new Date().toISOString(),
    });
    res.status(403).json({
      success: false,
      error: '403 Forbidden: Only authorized Admin users can configure or modify interest rates and loan charges.',
    });
    return true;
  }
  return false;
}

// ── Express Route Handlers ──

export function listRateSlabsHandler(req: AuthenticatedRequest, res: Response): void {
  if (!req.user) {
    res.status(401).json({ success: false, error: '401 Unauthorized: Authentication required.' });
    return;
  }
  const productParam = String(req.query.product || '').trim().toUpperCase() as RateLoanProduct | '';
  const slabs = getRateSlabsSnapshotBackend(productParam || undefined);
  res.json({
    success: true,
    serverDateIst: getServerISTDateKey(),
    slabs,
  });
}

export function resolveAndCalculateRateHandler(req: AuthenticatedRequest, res: Response): void {
  if (!req.user) {
    res.status(401).json({ success: false, error: '401 Unauthorized: Authentication required.' });
    return;
  }

  const product = String(req.body?.product || '').trim().toUpperCase() as RateLoanProduct;
  const principal = Number(req.body?.principal) || 0;
  const tenure = Number(req.body?.tenure) || 0;
  const tenureUnit = (req.body?.tenureUnit || 'Months') as RateTenureUnit;
  const repaymentFrequency = req.body?.repaymentFrequency as RateRepaymentFrequency | undefined;
  const branchId = typeof req.body?.branchId === 'string' ? req.body.branchId : undefined;
  const insuranceConsentGiven = req.body?.insuranceConsentGiven !== false;

  // Reject client-supplied rate/fee tampering overrides on loan origination requests
  if (
    req.body?.overrideInterestRate !== undefined ||
    req.body?.manualInterestRate !== undefined ||
    req.body?.overrideProcessingFee !== undefined ||
    req.body?.overrideAppraiserFee !== undefined
  ) {
    res.status(403).json({
      success: false,
      error: '403 Forbidden: Client-supplied interest rate or fee overrides are strictly prohibited. Rates are resolved authoritatively on the server.',
    });
    return;
  }

  const matched = resolveActiveRateSlabBackend({
    product,
    tenure,
    tenureUnit,
    principal,
    repaymentFrequency,
    branchId,
  });

  if (!matched) {
    res.status(422).json({
      success: false,
      error:
        'No authorized interest rate configuration is available for the selected loan parameters. Please contact the Administrator.',
    });
    return;
  }

  const financials = calculateLoanFinancialsFromSlab({
    slab: matched,
    principal,
    tenure,
    tenureUnit,
    repaymentFrequency,
    insuranceConsentGiven,
  });

  res.json({
    success: true,
    slab: matched,
    calculation: financials,
  });
}

export function createRateSlabHandler(req: AuthenticatedRequest, res: Response): void {
  const product = String(req.body?.product || 'GOLD').trim().toUpperCase() as RateLoanProduct;
  if (rejectIfNotAdmin(req, res, product, `create ${product} rate slab`)) return;

  const minTenure = Number(req.body?.minTenure) || 0;
  const maxTenure = Number(req.body?.maxTenure) || 0;
  const annualInterestRate = Number(req.body?.annualInterestRate);
  if (minTenure <= 0 || maxTenure <= 0 || minTenure > maxTenure) {
    res.status(400).json({ success: false, error: '400 Bad Request: Valid Min and Max tenure bounds are required.' });
    return;
  }
  if (!Number.isFinite(annualInterestRate) || annualInterestRate <= 0) {
    res.status(400).json({ success: false, error: '400 Bad Request: Valid Annual Interest Rate (> 0%) is required.' });
    return;
  }

  const requestedStatus = (String(req.body?.status || 'DRAFT').trim().toUpperCase() as RateSlabStatus) || 'DRAFT';
  const effectiveFromDate = String(req.body?.effectiveFromDate || getServerISTDateKey()).trim();
  const serverTodayIst = getServerISTDateKey();
  const resolvedStatus: RateSlabStatus =
    requestedStatus === 'ACTIVE' && effectiveFromDate > serverTodayIst
      ? 'SCHEDULED'
      : requestedStatus;

  const nowIso = new Date().toISOString();
  const slabId = String(req.body?.id || `${product.toLowerCase()}-slab-${Date.now()}`);
  const slabFamilyId = String(req.body?.slabFamilyId || `${product}-FAM-${Date.now()}`);

  const newSlab: LoanRateSlabRecord = {
    id: slabId,
    slabFamilyId,
    version: 1,
    product,
    slabName: String(req.body?.slabName || `${product} Rate Slab`).trim(),
    minTenure,
    maxTenure,
    tenureUnit: (req.body?.tenureUnit || (product === 'GROUP' ? 'Weeks' : 'Months')) as RateTenureUnit,
    repaymentFrequency: req.body?.repaymentFrequency,
    minLoanAmount: req.body?.minLoanAmount !== undefined ? Number(req.body.minLoanAmount) : undefined,
    maxLoanAmount: req.body?.maxLoanAmount !== undefined ? Number(req.body.maxLoanAmount) : undefined,
    annualInterestRate,
    interestMethod: (req.body?.interestMethod || 'REDUCING_BALANCE') as RateInterestMethod,
    feeCollectionMethod: (req.body?.feeCollectionMethod || 'DEDUCTED_FROM_DISBURSEMENT') as FeeCollectionMethod,
    branchScopeMode: req.body?.branchScopeMode === 'SPECIFIC' ? 'SPECIFIC' : 'ALL',
    branchIds: Array.isArray(req.body?.branchIds) ? req.body.branchIds : [],
    effectiveFromDate,
    effectiveToDate: req.body?.effectiveToDate ? String(req.body.effectiveToDate).trim() : undefined,
    status: resolvedStatus,
    revisionReason: String(req.body?.revisionReason || 'Initial Admin configuration').trim(),
    createdByAdminId: req.user!.uid,
    createdByAdminName: req.user!.email || req.user!.uid,
    createdAtIso: nowIso,
    publishedAtIso: resolvedStatus === 'ACTIVE' ? nowIso : undefined,
    appraiserCharge: req.body?.appraiserCharge,
    processingFee: req.body?.processingFee,
    businessCombinedFee: req.body?.businessCombinedFee,
    businessInsurance: req.body?.businessInsurance,
    groupFee: req.body?.groupFee,
  };

  const overlap = detectAmbiguousActiveOverlapBackend(newSlab);
  if (overlap) {
    res.status(409).json({
      success: false,
      error: `409 Conflict: Ambiguous overlap with existing active slab [${overlap.slabName}] (${overlap.id}). Adjust tenure/amount/branch scope or deactivate the overlapping slab first.`,
    });
    return;
  }

  rateSlabsStore.unshift(newSlab);
  recordAuditAndHistory({
    action: resolvedStatus === 'DRAFT' ? 'CREATE_DRAFT' : resolvedStatus === 'SCHEDULED' ? 'SCHEDULE_SLAB' : 'PUBLISH_SLAB',
    req,
    product,
    slab: newSlab,
    details: `${resolvedStatus} ${product} slab [${newSlab.slabName}] @ ${newSlab.annualInterestRate}% p.a.`,
  });

  res.status(201).json({ success: true, slab: newSlab });
}

export function updateRateSlabHandler(req: AuthenticatedRequest, res: Response): void {
  const existingIdx = rateSlabsStore.findIndex((s) => s.id === req.params.slabId);
  const existing = existingIdx >= 0 ? rateSlabsStore[existingIdx] : undefined;
  const product = existing?.product || (String(req.body?.product || 'GOLD').toUpperCase() as RateLoanProduct);
  if (rejectIfNotAdmin(req, res, product, `revise rate slab ${req.params.slabId}`)) return;

  if (!existing) {
    res.status(404).json({ success: false, error: '404 Not Found: Rate slab does not exist.' });
    return;
  }

  const nextEffectiveFrom = String(req.body?.effectiveFromDate || getServerISTDateKey()).trim();
  const requestedStatus = (String(req.body?.status || existing.status).toUpperCase() as RateSlabStatus) || existing.status;
  const resolvedStatus: RateSlabStatus =
    requestedStatus === 'ACTIVE' && nextEffectiveFrom > getServerISTDateKey() ? 'SCHEDULED' : requestedStatus;

  const nowIso = new Date().toISOString();
  const revisedSlab: LoanRateSlabRecord = {
    ...existing,
    ...req.body,
    id: `${existing.slabFamilyId}-v${existing.version + 1}`,
    slabFamilyId: existing.slabFamilyId,
    version: existing.version + 1,
    product: existing.product,
    effectiveFromDate: nextEffectiveFrom,
    status: resolvedStatus,
    revisionReason: String(req.body?.revisionReason || 'Admin rate revision').trim(),
    createdByAdminId: req.user!.uid,
    createdByAdminName: req.user!.email || req.user!.uid,
    createdAtIso: nowIso,
    publishedAtIso: resolvedStatus === 'ACTIVE' ? nowIso : undefined,
  };

  const overlap = detectAmbiguousActiveOverlapBackend(revisedSlab);
  if (overlap) {
    res.status(409).json({
      success: false,
      error: `409 Conflict: Revised slab overlaps ambiguously with [${overlap.slabName}] (${overlap.id}).`,
    });
    return;
  }

  // Preserve historical version as INACTIVE when new ACTIVE/SCHEDULED version supersedes it
  if (resolvedStatus === 'ACTIVE') {
    rateSlabsStore[existingIdx] = { ...existing, status: 'INACTIVE' };
  }
  rateSlabsStore.unshift(revisedSlab);

  recordAuditAndHistory({
    action: 'REVISE_SLAB',
    req,
    product: existing.product,
    slab: revisedSlab,
    prevSlab: existing,
    details: `Revised ${existing.slabName} v${existing.version}->v${revisedSlab.version} (${existing.annualInterestRate}% -> ${revisedSlab.annualInterestRate}%).`,
  });

  res.json({ success: true, previousSlab: rateSlabsStore.find((s) => s.id === existing.id), slab: revisedSlab });
}

export function toggleRateSlabStatusHandler(req: AuthenticatedRequest, res: Response): void {
  const idx = rateSlabsStore.findIndex((s) => s.id === req.params.slabId);
  const existing = idx >= 0 ? rateSlabsStore[idx] : undefined;
  const product = existing?.product || 'GOLD';
  if (rejectIfNotAdmin(req, res, product, `change status of slab ${req.params.slabId}`)) return;

  if (!existing) {
    res.status(404).json({ success: false, error: '404 Not Found: Rate slab does not exist.' });
    return;
  }

  const nextStatus = String(req.body?.status || '').trim().toUpperCase() as RateSlabStatus;
  if (!['ACTIVE', 'INACTIVE', 'ARCHIVED', 'SCHEDULED'].includes(nextStatus)) {
    res.status(400).json({ success: false, error: '400 Bad Request: Invalid target slab status.' });
    return;
  }

  const updated: LoanRateSlabRecord = { ...existing, status: nextStatus };
  if (nextStatus === 'ACTIVE' || nextStatus === 'SCHEDULED') {
    const overlap = detectAmbiguousActiveOverlapBackend(updated);
    if (overlap) {
      res.status(409).json({
        success: false,
        error: `409 Conflict: Cannot activate slab; overlaps with [${overlap.slabName}] (${overlap.id}).`,
      });
      return;
    }
  }

  rateSlabsStore[idx] = updated;
  recordAuditAndHistory({
    action: nextStatus === 'ACTIVE' ? 'ACTIVATE_SLAB' : nextStatus === 'ARCHIVED' ? 'ARCHIVE_SLAB' : 'DEACTIVATE_SLAB',
    req,
    product: existing.product,
    slab: updated,
    prevSlab: existing,
    details: `${nextStatus} slab [${existing.slabName}] (referenced=${referencedSlabIds.has(existing.id)}).`,
  });

  res.json({ success: true, slab: updated });
}

export function saveApprovedBaselineHandler(req: AuthenticatedRequest, res: Response): void {
  const product = String(req.body?.product || '').trim().toUpperCase() as RateLoanProduct;
  if (rejectIfNotAdmin(req, res, product, `save approved baseline for ${product}`)) return;

  const currentActive = rateSlabsStore.filter((s) => s.product === product && (s.status === 'ACTIVE' || s.status === 'INACTIVE'));
  if (currentActive.length === 0) {
    res.status(400).json({ success: false, error: '400 Bad Request: Configure at least one slab before storing an approved baseline.' });
    return;
  }
  approvedBaselineStore[product] = currentActive.map((s) => ({ ...s }));
  recordAuditAndHistory({
    action: 'SAVE_BASELINE',
    req,
    product,
    details: `Admin saved approved institutional baseline (${currentActive.length} slabs) for ${product}.`,
  });
  res.json({ success: true, baselineCount: currentActive.length });
}

export function resetRateDefaultsHandler(req: AuthenticatedRequest, res: Response): void {
  const product = String(req.body?.product || 'GROUP').trim().toUpperCase() as RateLoanProduct;
  if (rejectIfNotAdmin(req, res, product, `reset defaults for ${product}`)) return;

  const baseline = approvedBaselineStore[product];
  if (!baseline || baseline.length === 0) {
    res.status(400).json({
      success: false,
      error: `400 Bad Request: No explicitly Admin-approved baseline configuration has been stored for ${product} Loans.`,
    });
    return;
  }

  if (!req.body?.confirmed) {
    res.status(400).json({
      success: false,
      error: '400 Bad Request: Explicit Admin confirmation showing current vs proposed baseline diff is required.',
    });
    return;
  }

  // Mark prior active slabs for product as INACTIVE rather than deleting referenced historical records
  rateSlabsStore = rateSlabsStore.map((s) =>
    s.product === product && (s.status === 'ACTIVE' || s.status === 'SCHEDULED') ? { ...s, status: 'INACTIVE' } : s
  );

  const nowIso = new Date().toISOString();
  const effectiveDate = String(req.body?.effectiveFromDate || getServerISTDateKey()).trim();
  const nextSlabs = baseline.map((b, idx) => ({
    ...b,
    id: `${b.slabFamilyId}-reset-${Date.now()}-${idx}`,
    version: b.version + 1,
    effectiveFromDate: effectiveDate,
    status: 'ACTIVE' as RateSlabStatus,
    revisionReason: String(req.body?.revisionReason || 'Admin restored approved baseline').trim(),
    createdByAdminId: req.user!.uid,
    createdByAdminName: req.user!.email || req.user!.uid,
    createdAtIso: nowIso,
    publishedAtIso: nowIso,
  }));

  rateSlabsStore.unshift(...nextSlabs);
  recordAuditAndHistory({
    action: 'RESET_DEFAULTS',
    req,
    product,
    slab: nextSlabs[0],
    details: `Restored ${nextSlabs.length} approved baseline slabs for ${product} effective ${effectiveDate}.`,
  });

  res.json({ success: true, slabs: nextSlabs });
}

export function listRateHistoryHandler(req: AuthenticatedRequest, res: Response): void {
  if (rejectIfNotAdmin(req, res, 'GROUP', 'view rate revision history')) return;
  const product = String(req.query.product || '').trim().toUpperCase();
  const entries = product ? revisionHistoryStore.filter((e) => e.product === product) : revisionHistoryStore;
  res.json({ success: true, history: entries });
}

export function listRateAuditLogsHandler(req: AuthenticatedRequest, res: Response): void {
  if (rejectIfNotAdmin(req, res, 'GROUP', 'view loan configuration audit logs')) return;
  const product = String(req.query.product || '').trim().toUpperCase();
  const logs = product ? auditLogsStore.filter((l) => l.product === product) : auditLogsStore;
  res.json({ success: true, logs });
}
