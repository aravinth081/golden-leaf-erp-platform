// ──────────────────────────────────────────────────
// Golden Leaf Finance — Centralized Admin-Only Loan Interest Rate & Fee Config Service
// Unified configuration, decimal (paise) calculation engine, versioning, scheduled activation,
// branch precedence, baseline management, and audit history for Group, Gold & Business Loans.
// Only authorized Admin users can configure, revise, activate, deactivate, or reset slabs.
// ──────────────────────────────────────────────────

import { isSupabaseConfigured, supabase } from '../lib/supabase';
import { getStoredBranches } from './branchService';
import { matchBranchId } from './creditManagerService';

export type RateLoanProduct = 'GROUP' | 'GOLD' | 'BUSINESS';
export type RateTenureUnit = 'Days' | 'Weeks' | 'Months';
export type RateRepaymentFrequency = 'Daily' | 'Weekly' | '15 Days' | 'Monthly';
export type RateInterestMethod = 'FLAT' | 'REDUCING_BALANCE' | 'INTEREST_ONLY';
export type FeeCollectionMethod = 'DEDUCTED_FROM_DISBURSEMENT' | 'COLLECTED_SEPARATELY' | 'FINANCED';
export type RateSlabStatus = 'DRAFT' | 'SCHEDULED' | 'ACTIVE' | 'INACTIVE' | 'ARCHIVED';

export const LOAN_RATE_CONFIG_UPDATED_EVENT = 'glf-loan-rate-config-updated';

export const NO_AUTHORIZED_SLAB_ERROR =
  'No authorized interest rate configuration is available for the selected loan parameters. Please contact the Administrator.';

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

export interface PrecloseChargeConfig {
  mode: 'PERCENTAGE' | 'FLAT' | 'WAIVED';
  value: number; // % when PERCENTAGE, INR when FLAT, 0 when WAIVED
  minCharge?: number;
  maxCharge?: number;
  waiverReason?: string;
  updatedAtIso?: string;
  updatedByAdminName?: string;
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

export interface LoanRateSlab {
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
  effectiveToDate?: string;
  status: RateSlabStatus;
  revisionReason: string;
  createdByAdminId: string;
  createdByAdminName: string;
  createdAtIso: string;
  publishedAtIso?: string;
  appraiserCharge?: AppraiserChargeConfig;
  processingFee?: TaxableFeeConfig;
  precloseCharge?: PrecloseChargeConfig;
  businessCombinedFee?: TaxableFeeConfig;
  businessInsurance?: BusinessInsuranceConfig;
}

export interface RateRevisionHistoryEntry {
  id: string;
  product: RateLoanProduct;
  slabId: string;
  slabFamilyId: string;
  slabVersion: number;
  slabName: string;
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
    | 'UPDATE_PRECLOSE_POLICY'
    | 'REJECTED_UNAUTHORIZED_ACCESS';
  product: RateLoanProduct;
  slabId?: string;
  actorUid: string;
  actorRole: string;
  actorLabel: string;
  details: string;
  serverTimestampIso: string;
}

export interface RateConfigActorContext {
  uid?: string | null;
  role?: string | null;
  email?: string | null;
  displayName?: string | null;
}

export interface CalculatedLoanPricing {
  product: RateLoanProduct;
  slab: LoanRateSlab;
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

const SLABS_STORAGE_KEY = 'glf_loan_rate_slabs_unified_v1';
const HISTORY_STORAGE_KEY = 'glf_loan_rate_revision_history_v1';
const AUDIT_STORAGE_KEY = 'glf_loan_rate_audit_logs_v1';
const BASELINE_STORAGE_KEY = 'glf_loan_rate_approved_baselines_v1';
const REFERENCED_SLABS_STORAGE_KEY = 'glf_loan_rate_referenced_ids_v1';
const GOLD_PRECLOSE_POLICY_STORAGE_KEY = 'glf_gold_preclose_policy_v1';

// ── Role Authority Helper ──

export function isAuthorizedRateAdminRole(role?: string | null): boolean {
  const clean = String(role || '').trim().toLowerCase().replace(/[\s-]+/g, '_');
  return clean === 'admin' || clean === 'super_admin' || clean === 'administrator';
}

export function assertAdminRateAuthority(actor?: RateConfigActorContext | null, action = 'modify loan rate configuration'): void {
  if (!actor || !isAuthorizedRateAdminRole(actor.role)) {
    appendRateConfigAuditLog({
      action: 'REJECTED_UNAUTHORIZED_ACCESS',
      product: 'GOLD',
      actorUid: actor?.uid || 'unknown',
      actorRole: actor?.role || 'unauthorized',
      actorLabel: actor?.displayName || actor?.email || actor?.uid || 'Unauthorized User',
      details: `Blocked unauthorized attempt by role [${actor?.role || 'unknown'}] to ${action}.`,
    });
    throw new Error('403 Forbidden: Only authorized Admin users can configure or modify interest rates and loan charges.');
  }
}

// ── Storage Helpers ──

function getStorageSafe(): Storage | undefined {
  if (typeof window !== 'undefined' && window.localStorage) return window.localStorage;
  if (typeof globalThis !== 'undefined' && (globalThis as any).localStorage) return (globalThis as any).localStorage;
  return undefined;
}

function readJsonArray<T>(key: string): T[] {
  try {
    const store = getStorageSafe();
    const raw = store?.getItem(key);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function writeJsonValue(key: string, value: unknown): void {
  try {
    const store = getStorageSafe();
    store?.setItem(key, JSON.stringify(value));
  } catch {
    // Ignore storage write errors in non-browser tests
  }
}

function syncCollectionToCloud(collection: string, id: string, data: unknown): void {
  if (isSupabaseConfigured() && supabase) {
    supabase
      .from('documents')
      .upsert({
        collection,
        id,
        data,
        is_deleted: false,
        updated_at: new Date().toISOString(),
      })
      .then(
        ({ error }) => {
          if (error) console.warn(`[Supabase] ${collection} sync warning:`, error);
        },
        () => {}
      );
  }
}

export function emitLoanRateConfigUpdated(product?: RateLoanProduct): void {
  if (typeof window === 'undefined' || typeof window.dispatchEvent !== 'function') return;
  try {
    if (typeof CustomEvent === 'function') {
      window.dispatchEvent(new CustomEvent(LOAN_RATE_CONFIG_UPDATED_EVENT, { detail: { product } }));
    }
  } catch {
    // Ignore event dispatch errors in headless test runners
  }
}

// ── Exact Decimal (Paise) Math Helpers ──

export function toPaise(rupees: number): number {
  const num = Number(rupees);
  if (!Number.isFinite(num)) return 0;
  return Math.round(num * 100);
}

export function fromPaise(paise: number): number {
  return Math.round(paise) / 100;
}

function roundINRFromPaise(paise: number): number {
  return Math.round(paise / 100);
}

function roundTwo(value: number): number {
  return Math.round((Number(value) || 0) * 100) / 100;
}

export function getCurrentISTDateKey(now = new Date()): string {
  try {
    return new Intl.DateTimeFormat('en-CA', {
      timeZone: 'Asia/Kolkata',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).format(now);
  } catch {
    return now.toISOString().slice(0, 10);
  }
}

export function normalizeTenureToDays(value: number, unit: RateTenureUnit): number {
  const n = Math.max(0, Number(value) || 0);
  if (unit === 'Days') return n;
  if (unit === 'Weeks') return n * 7;
  return n * 30;
}

function clampChargePaise(rawPaise: number, minCharge?: number, maxCharge?: number): number {
  let res = Math.max(0, rawPaise);
  if (minCharge !== undefined && Number.isFinite(minCharge) && minCharge > 0) {
    res = Math.max(res, toPaise(minCharge));
  }
  if (maxCharge !== undefined && Number.isFinite(maxCharge) && maxCharge > 0) {
    res = Math.min(res, toPaise(maxCharge));
  }
  return res;
}

export function computeGoldAppraiserCharge(principal: number, cfg?: AppraiserChargeConfig): number {
  if (!cfg || cfg.mode === 'NO_CHARGE' || principal <= 0) return 0;
  const principalPaise = toPaise(principal);
  if (cfg.mode === 'PERCENTAGE') {
    const raw = Math.round((principalPaise * (Number(cfg.value) || 0)) / 100);
    return roundINRFromPaise(clampChargePaise(raw, cfg.minCharge, cfg.maxCharge));
  }
  return roundINRFromPaise(clampChargePaise(toPaise(Number(cfg.value) || 0), cfg.minCharge, cfg.maxCharge));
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
  const clamped = clampChargePaise(rawPaise, cfg.minCharge, cfg.maxCharge);
  const taxPct = Math.max(0, Number(cfg.taxPercent) || 0);
  const taxPaise = taxPct > 0 ? Math.round((clamped * taxPct) / 100) : 0;
  const baseFee = roundINRFromPaise(clamped);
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
    const baseCov = Math.max(0, Number(cfg.coverageAmount || principal));
    rawPaise = Math.round((toPaise(baseCov) * (Number(cfg.value) || 0)) / 100);
  } else if (cfg.arrangement === 'ACTUAL_INSURER_CONFIRMED') {
    rawPaise = toPaise(Number(cfg.actualConfirmedPremium ?? cfg.value) || 0);
  }

  return roundINRFromPaise(clampChargePaise(rawPaise, cfg.minCharge, cfg.maxCharge));
}

function getPeriodsPerYear(freq: RateRepaymentFrequency): number {
  if (freq === 'Daily') return 365;
  if (freq === '15 Days') return 365 / 15;
  if (freq === 'Monthly') return 12;
  return 52;
}

function getYearFraction(tenure: number, unit: RateTenureUnit, freq: RateRepaymentFrequency): number {
  const n = Math.max(0, Number(tenure) || 0);
  if (n <= 0) return 0;
  if (unit === 'Days') return n / 365;
  if (unit === 'Weeks') return n / 52;
  if (unit === 'Months') return n / 12;
  if (freq === 'Daily') return n / 365;
  if (freq === '15 Days') return (n * 15) / 365;
  if (freq === 'Monthly') return n / 12;
  return n / 52;
}

export function calculateLoanPricingFromSlab(params: {
  slab: LoanRateSlab;
  principal: number;
  tenure: number;
  tenureUnit?: RateTenureUnit;
  repaymentFrequency?: RateRepaymentFrequency;
  insuranceConsentGiven?: boolean;
}): CalculatedLoanPricing {
  const { slab } = params;
  const sanctionedPrincipal = Math.max(0, Math.round(Number(params.principal) || 0));
  const tenure = Math.max(1, Math.round(Number(params.tenure) || slab.minTenure || 1));
  const tenureUnit = params.tenureUnit || slab.tenureUnit;
  const frequency: RateRepaymentFrequency =
    params.repaymentFrequency ||
    slab.repaymentFrequency ||
    (tenureUnit === 'Days' ? 'Daily' : tenureUnit === 'Weeks' ? 'Weekly' : 'Monthly');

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
    const comb = computeTaxableFeeCharge(sanctionedPrincipal, slab.businessCombinedFee);
    processingAndDocFee = comb.baseFee;
    processingSplitInternal = comb.processingSplit;
    documentationSplitInternal = comb.documentationSplit;
    applicableTaxes = comb.taxAmount;
    insuranceCharge = computeBusinessInsuranceCharge(
      sanctionedPrincipal,
      slab.businessInsurance,
      params.insuranceConsentGiven !== false
    );
  }

  const totalCharges = appraiserCharge + processingFee + processingAndDocFee + insuranceCharge + applicableTaxes;

  let financedPrincipal = sanctionedPrincipal;
  let netDisbursement = sanctionedPrincipal;
  if (slab.feeCollectionMethod === 'DEDUCTED_FROM_DISBURSEMENT') {
    netDisbursement = Math.max(0, sanctionedPrincipal - totalCharges);
  } else if (slab.feeCollectionMethod === 'FINANCED') {
    financedPrincipal = sanctionedPrincipal + totalCharges;
    netDisbursement = sanctionedPrincipal;
  }

  const rate = Math.max(0, Number(slab.annualInterestRate) || 0);
  const periodsPerYear = getPeriodsPerYear(frequency);
  const yearFraction = getYearFraction(tenure, tenureUnit, frequency);
  const totalPeriods =
    tenureUnit === 'Months' && frequency === 'Monthly'
      ? tenure
      : tenureUnit === 'Weeks' && frequency === 'Weekly'
        ? tenure
        : tenureUnit === 'Days' && frequency === 'Daily'
          ? tenure
          : Math.max(1, Math.round(yearFraction * periodsPerYear));

  const schedule: CalculatedLoanPricing['schedule'] = [];
  let interestPaiseTotal = 0;
  let installmentPaise = 0;
  const principalPaise = toPaise(financedPrincipal);

  if (principalPaise > 0 && totalPeriods > 0) {
    if (slab.interestMethod === 'REDUCING_BALANCE' && rate > 0) {
      const periodicRate = rate / 100 / periodsPerYear;
      const factor = Math.pow(1 + periodicRate, totalPeriods);
      const emiPaise =
        factor > 1
          ? Math.round((principalPaise * periodicRate * factor) / (factor - 1))
          : Math.round(principalPaise / totalPeriods);
      installmentPaise = emiPaise;
      let balPaise = principalPaise;
      for (let p = 1; p <= totalPeriods; p++) {
        const iPaise = Math.round(balPaise * periodicRate);
        const pPaise = p === totalPeriods ? balPaise : Math.max(0, Math.min(balPaise, emiPaise - iPaise));
        const rowInst = p === totalPeriods ? pPaise + iPaise : emiPaise;
        balPaise = Math.max(0, balPaise - pPaise);
        interestPaiseTotal += iPaise;
        schedule.push({
          period: p,
          installmentAmount: fromPaise(rowInst),
          principalComponent: fromPaise(pPaise),
          interestComponent: fromPaise(iPaise),
          closingBalance: fromPaise(balPaise),
        });
      }
    } else if (slab.interestMethod === 'INTEREST_ONLY') {
      interestPaiseTotal = rate > 0 ? Math.round(principalPaise * (rate / 100) * yearFraction) : 0;
      const perPeriodIPaise = Math.round(interestPaiseTotal / totalPeriods);
      installmentPaise = perPeriodIPaise;
      for (let p = 1; p <= totalPeriods; p++) {
        const isLast = p === totalPeriods;
        schedule.push({
          period: p,
          installmentAmount: fromPaise(isLast ? perPeriodIPaise + principalPaise : perPeriodIPaise),
          principalComponent: isLast ? financedPrincipal : 0,
          interestComponent: fromPaise(perPeriodIPaise),
          closingBalance: isLast ? 0 : financedPrincipal,
        });
      }
    } else {
      interestPaiseTotal = rate > 0 ? Math.round(principalPaise * (rate / 100) * yearFraction) : 0;
      const totalFlatPaise = principalPaise + interestPaiseTotal;
      installmentPaise = Math.round(totalFlatPaise / totalPeriods);
      const pPer = Math.round(principalPaise / totalPeriods);
      const iPer = Math.round(interestPaiseTotal / totalPeriods);
      let balPaise = principalPaise;
      for (let p = 1; p <= totalPeriods; p++) {
        const pPart = p === totalPeriods ? balPaise : Math.min(balPaise, pPer);
        balPaise = Math.max(0, balPaise - pPart);
        schedule.push({
          period: p,
          installmentAmount: fromPaise(pPart + iPer),
          principalComponent: fromPaise(pPart),
          interestComponent: fromPaise(iPer),
          closingBalance: fromPaise(balPaise),
        });
      }
    }
  }

  const estimatedInterestAmount = roundTwo(fromPaise(interestPaiseTotal));
  const totalAmountPayable = roundTwo(
    financedPrincipal +
      estimatedInterestAmount +
      (slab.feeCollectionMethod === 'COLLECTED_SEPARATELY' ? totalCharges : 0)
  );
  const installmentAmount = roundTwo(fromPaise(installmentPaise));
  const effectiveAnnualizedCostPercent =
    netDisbursement > 0 && yearFraction > 0
      ? roundTwo(((estimatedInterestAmount + totalCharges) / netDisbursement / yearFraction) * 100)
      : rate;

  return {
    product: slab.product,
    slab,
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

// ── Slab CRUD, Scheduled Promotion, Overlap Guard, Versioning & Audit Logs ──

export function promoteScheduledSlabsIfDue(asOfDate = getCurrentISTDateKey()): LoanRateSlab[] {
  const slabs = readJsonArray<LoanRateSlab>(SLABS_STORAGE_KEY);
  let changed = false;
  const updated = slabs.map((s) => {
    if (s.status === 'SCHEDULED' && s.effectiveFromDate <= asOfDate) {
      changed = true;
      return { ...s, status: 'ACTIVE' as RateSlabStatus, publishedAtIso: s.publishedAtIso || new Date().toISOString() };
    }
    if (s.status === 'ACTIVE' && s.effectiveToDate && s.effectiveToDate < asOfDate) {
      changed = true;
      return { ...s, status: 'INACTIVE' as RateSlabStatus };
    }
    return s;
  });
  if (changed) {
    writeJsonValue(SLABS_STORAGE_KEY, updated);
  }
  return updated;
}

export function getLoanRateSlabs(product?: RateLoanProduct): LoanRateSlab[] {
  const all = promoteScheduledSlabsIfDue();
  return product ? all.filter((s) => s.product === product) : all;
}

export function markLoanRateSlabReferenced(slabId: string): void {
  if (!slabId) return;
  const existing = new Set(readJsonArray<string>(REFERENCED_SLABS_STORAGE_KEY));
  if (!existing.has(slabId)) {
    existing.add(slabId);
    writeJsonValue(REFERENCED_SLABS_STORAGE_KEY, Array.from(existing));
  }
}

export function isLoanRateSlabReferenced(slabId: string): boolean {
  return readJsonArray<string>(REFERENCED_SLABS_STORAGE_KEY).includes(slabId);
}

export function getRateRevisionHistory(product?: RateLoanProduct): RateRevisionHistoryEntry[] {
  const all = readJsonArray<RateRevisionHistoryEntry>(HISTORY_STORAGE_KEY);
  return product ? all.filter((h) => h.product === product) : all;
}

export function getRateConfigAuditLogs(product?: RateLoanProduct): RateConfigAuditLogEntry[] {
  const all = readJsonArray<RateConfigAuditLogEntry>(AUDIT_STORAGE_KEY);
  return product ? all.filter((l) => l.product === product) : all;
}

export function appendRateConfigAuditLog(
  entry: Omit<RateConfigAuditLogEntry, 'id' | 'serverTimestampIso'>
): RateConfigAuditLogEntry {
  const full: RateConfigAuditLogEntry = {
    ...entry,
    id: `AUD-RATE-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    serverTimestampIso: new Date().toISOString(),
  };
  const all = [full, ...readJsonArray<RateConfigAuditLogEntry>(AUDIT_STORAGE_KEY)].slice(0, 1000);
  writeJsonValue(AUDIT_STORAGE_KEY, all);
  syncCollectionToCloud('loanRateAuditLogs', full.id, full);
  return full;
}

export function appendRateRevisionHistoryEntry(
  entry: Omit<RateRevisionHistoryEntry, 'id' | 'serverTimestampIso'>
): RateRevisionHistoryEntry {
  const full: RateRevisionHistoryEntry = {
    ...entry,
    id: `REV-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    serverTimestampIso: new Date().toISOString(),
  };
  const all = [full, ...readJsonArray<RateRevisionHistoryEntry>(HISTORY_STORAGE_KEY)].slice(0, 1000);
  writeJsonValue(HISTORY_STORAGE_KEY, all);
  syncCollectionToCloud('loanRateHistory', full.id, full);
  return full;
}

export function summarizeSlabCharges(slab: LoanRateSlab): string {
  if (slab.product === 'GOLD') {
    const app = slab.appraiserCharge
      ? slab.appraiserCharge.mode === 'NO_CHARGE'
        ? 'No Charge'
        : slab.appraiserCharge.mode === 'PERCENTAGE'
          ? `${slab.appraiserCharge.value}%`
          : `₹${slab.appraiserCharge.value}`
      : 'No Charge';
    const proc = slab.processingFee
      ? slab.processingFee.mode === 'WAIVED'
        ? 'Waived'
        : slab.processingFee.mode === 'PERCENTAGE'
          ? `${slab.processingFee.value}%${slab.processingFee.taxPercent ? ` + ${slab.processingFee.taxPercent}% tax` : ''}`
          : `₹${slab.processingFee.value}${slab.processingFee.taxPercent ? ` + ${slab.processingFee.taxPercent}% tax` : ''}`
      : 'Waived';
    const pre = slab.precloseCharge
      ? slab.precloseCharge.mode === 'WAIVED'
        ? 'Waived (0%)'
        : slab.precloseCharge.mode === 'FLAT'
          ? `₹${slab.precloseCharge.value} Flat`
          : `${slab.precloseCharge.value}%`
      : 'Policy Default';
    return `Appraiser: ${app} | Processing: ${proc} | Preclose: ${pre}`;
  }
  if (slab.product === 'BUSINESS') {
    const comb = slab.businessCombinedFee
      ? slab.businessCombinedFee.mode === 'WAIVED'
        ? 'Waived'
        : slab.businessCombinedFee.mode === 'PERCENTAGE'
          ? `${slab.businessCombinedFee.value}%`
          : `₹${slab.businessCombinedFee.value}`
      : 'Waived';
    const ins = slab.businessInsurance
      ? slab.businessInsurance.arrangement === 'NOT_APPLICABLE'
        ? 'Not Applicable'
        : `${slab.businessInsurance.arrangement.replace(/_/g, ' ')} (${slab.businessInsurance.value})`
      : 'Not Applicable';
    return `Processing & Doc: ${comb} | Insurance: ${ins}`;
  }
  return 'Group Standard';
}

function rangesOverlap(aMin: number, aMax: number, bMin: number, bMax: number): boolean {
  return Math.max(aMin, bMin) <= Math.min(aMax, bMax);
}

export function detectAmbiguousActiveOverlap(
  candidate: LoanRateSlab,
  existingList: LoanRateSlab[] = getLoanRateSlabs()
): LoanRateSlab | undefined {
  if (candidate.status !== 'ACTIVE' && candidate.status !== 'SCHEDULED') return undefined;
  const cMinDays = normalizeTenureToDays(candidate.minTenure, candidate.tenureUnit);
  const cMaxDays = normalizeTenureToDays(candidate.maxTenure, candidate.tenureUnit);
  const cMinAmt = candidate.minLoanAmount ?? 0;
  const cMaxAmt = candidate.maxLoanAmount ?? Number.MAX_SAFE_INTEGER;
  const cFrom = candidate.effectiveFromDate;
  const cTo = candidate.effectiveToDate || '9999-12-31';

  return existingList.find((s) => {
    if (s.id === candidate.id || s.slabFamilyId === candidate.slabFamilyId) return false;
    if (s.product !== candidate.product) return false;
    if (s.status !== 'ACTIVE' && s.status !== 'SCHEDULED') return false;
    if (s.product === 'BUSINESS' && s.repaymentFrequency !== candidate.repaymentFrequency) return false;
    if (s.branchScopeMode !== candidate.branchScopeMode) return false;
    if (s.branchScopeMode === 'SPECIFIC') {
      const cBranches = new Set(candidate.branchIds.map((b) => b.trim().toLowerCase()));
      if (!s.branchIds.some((b) => cBranches.has(b.trim().toLowerCase()))) return false;
    }
    const sFrom = s.effectiveFromDate;
    const sTo = s.effectiveToDate || '9999-12-31';
    if (!(cFrom <= sTo && sFrom <= cTo)) return false;

    const sMinDays = normalizeTenureToDays(s.minTenure, s.tenureUnit);
    const sMaxDays = normalizeTenureToDays(s.maxTenure, s.tenureUnit);
    if (!rangesOverlap(cMinDays, cMaxDays, sMinDays, sMaxDays)) return false;

    const sMinAmt = s.minLoanAmount ?? 0;
    const sMaxAmt = s.maxLoanAmount ?? Number.MAX_SAFE_INTEGER;
    return rangesOverlap(cMinAmt, cMaxAmt, sMinAmt, sMaxAmt);
  });
}

export function resolveActiveRateSlab(params: {
  product: RateLoanProduct;
  tenure: number;
  tenureUnit: RateTenureUnit;
  principal?: number;
  repaymentFrequency?: RateRepaymentFrequency;
  branchId?: string;
  asOfDate?: string;
}): LoanRateSlab | null {
  const effectiveDate = params.asOfDate || getCurrentISTDateKey();
  const slabs = promoteScheduledSlabsIfDue(effectiveDate);
  const queryDays = normalizeTenureToDays(params.tenure, params.tenureUnit);
  const queryAmt = Math.max(0, Number(params.principal) || 0);
  const branches = getStoredBranches();
  const branchObj = params.branchId
    ? branches.find((b) => matchBranchId(params.branchId!, b.id) || matchBranchId(params.branchId!, b.code || '') || matchBranchId(params.branchId!, b.name))
    : undefined;
  const branchTokens = new Set(
    [params.branchId, branchObj?.id, branchObj?.code, branchObj?.name]
      .filter((v): v is string => Boolean(v && v.trim()))
      .map((v) => v.trim().toLowerCase())
  );

  const candidates = slabs.filter((s) => {
    if (s.product !== params.product || s.status !== 'ACTIVE') return false;
    if (s.effectiveFromDate > effectiveDate) return false;
    if (s.effectiveToDate && s.effectiveToDate < effectiveDate) return false;

    const minDays = normalizeTenureToDays(s.minTenure, s.tenureUnit);
    const maxDays = normalizeTenureToDays(s.maxTenure, s.tenureUnit);
    if (queryDays < minDays || queryDays > maxDays) return false;

    if (queryAmt > 0) {
      if (s.minLoanAmount !== undefined && s.minLoanAmount > 0 && queryAmt < s.minLoanAmount) return false;
      if (s.maxLoanAmount !== undefined && s.maxLoanAmount > 0 && queryAmt > s.maxLoanAmount) return false;
    }

    if (s.product === 'BUSINESS' && params.repaymentFrequency && s.repaymentFrequency !== params.repaymentFrequency) {
      return false;
    }

    if (s.branchScopeMode === 'SPECIFIC') {
      if (branchTokens.size === 0) return false;
      return s.branchIds.some((b) => branchTokens.has(b.trim().toLowerCase()));
    }
    return true;
  });

  if (candidates.length === 0) return null;

  candidates.sort((a, b) => {
    const scoreA = a.branchScopeMode === 'SPECIFIC' ? 2 : 1;
    const scoreB = b.branchScopeMode === 'SPECIFIC' ? 2 : 1;
    if (scoreB !== scoreA) return scoreB - scoreA;
    if (b.version !== a.version) return b.version - a.version;
    return b.effectiveFromDate.localeCompare(a.effectiveFromDate);
  });

  return candidates[0];
}

export function saveOrPublishRateSlab(params: {
  slabInput: Omit<LoanRateSlab, 'version' | 'createdByAdminId' | 'createdByAdminName' | 'createdAtIso' | 'slabFamilyId' | 'id'> & {
    id?: string;
    slabFamilyId?: string;
  };
  isRevisionOfSlabId?: string;
  actor?: RateConfigActorContext | null;
}): LoanRateSlab {
  assertAdminRateAuthority(params.actor, `${params.isRevisionOfSlabId ? 'revise' : 'configure'} ${params.slabInput.product} rate slab`);

  const all = promoteScheduledSlabsIfDue();
  const prevSlab = params.isRevisionOfSlabId ? all.find((s) => s.id === params.isRevisionOfSlabId) : undefined;
  const serverToday = getCurrentISTDateKey();
  const effectiveFrom = params.slabInput.effectiveFromDate || serverToday;
  const requestedStatus = params.slabInput.status;
  const finalStatus: RateSlabStatus =
    requestedStatus === 'ACTIVE' && effectiveFrom > serverToday ? 'SCHEDULED' : requestedStatus;

  const nowIso = new Date().toISOString();
  const slabFamilyId = prevSlab?.slabFamilyId || params.slabInput.slabFamilyId || `${params.slabInput.product}-FAM-${Date.now()}`;
  const nextVersion = prevSlab ? prevSlab.version + 1 : 1;
  const slabId = prevSlab ? `${slabFamilyId}-v${nextVersion}` : params.slabInput.id || `${slabFamilyId}-v1`;
  const adminLabel = params.actor?.displayName || params.actor?.email || params.actor?.uid || 'Administrator';

  const newSlab: LoanRateSlab = {
    ...params.slabInput,
    id: slabId,
    slabFamilyId,
    version: nextVersion,
    effectiveFromDate: effectiveFrom,
    status: finalStatus,
    createdByAdminId: params.actor?.uid || 'ADMIN',
    createdByAdminName: adminLabel,
    createdAtIso: nowIso,
    publishedAtIso: finalStatus === 'ACTIVE' ? nowIso : undefined,
  };

  const overlap = detectAmbiguousActiveOverlap(newSlab, all);
  if (overlap) {
    throw new Error(
      `Ambiguous overlap detected with existing active slab "${overlap.slabName}" (${overlap.id}). Adjust tenure/amount/branch scope or deactivate the overlapping slab first.`
    );
  }

  let nextAll = [...all];
  if (prevSlab && (finalStatus === 'ACTIVE' || finalStatus === 'SCHEDULED')) {
    nextAll = nextAll.map((s) => (s.id === prevSlab.id ? { ...s, status: 'INACTIVE' as RateSlabStatus } : s));
  } else if (!prevSlab) {
    nextAll = nextAll.filter((s) => s.id !== slabId);
  }
  nextAll.unshift(newSlab);
  writeJsonValue(SLABS_STORAGE_KEY, nextAll);
  syncCollectionToCloud('loanRateSlabs', newSlab.id, newSlab);

  const action: RateConfigAuditLogEntry['action'] = prevSlab
    ? 'REVISE_SLAB'
    : finalStatus === 'DRAFT'
      ? 'CREATE_DRAFT'
      : finalStatus === 'SCHEDULED'
        ? 'SCHEDULE_SLAB'
        : 'PUBLISH_SLAB';

  appendRateConfigAuditLog({
    action,
    product: newSlab.product,
    slabId: newSlab.id,
    actorUid: params.actor?.uid || 'ADMIN',
    actorRole: params.actor?.role || 'admin',
    actorLabel: adminLabel,
    details: `${action} ${newSlab.product} slab [${newSlab.slabName}] v${newSlab.version} @ ${newSlab.annualInterestRate}% p.a.`,
  });

  appendRateRevisionHistoryEntry({
    product: newSlab.product,
    slabId: newSlab.id,
    slabFamilyId: newSlab.slabFamilyId,
    slabVersion: newSlab.version,
    slabName: newSlab.slabName,
    previousInterestRate: prevSlab ? prevSlab.annualInterestRate : null,
    revisedInterestRate: newSlab.annualInterestRate,
    previousChargesSummary: prevSlab ? summarizeSlabCharges(prevSlab) : 'None',
    revisedChargesSummary: summarizeSlabCharges(newSlab),
    branchScopeLabel:
      newSlab.branchScopeMode === 'ALL'
        ? 'All Branches'
        : newSlab.branchIds.join(', ') || 'Specific Branch',
    effectiveDate: newSlab.effectiveFromDate,
    revisionReason: newSlab.revisionReason,
    modifiedByAdmin: adminLabel,
    configurationStatus: newSlab.status,
  });

  emitLoanRateConfigUpdated(newSlab.product);
  return newSlab;
}

export function changeLoanRateSlabStatus(params: {
  slabId: string;
  status: RateSlabStatus;
  revisionReason?: string;
  actor?: RateConfigActorContext | null;
}): LoanRateSlab {
  assertAdminRateAuthority(params.actor, 'change rate slab status');
  const all = promoteScheduledSlabsIfDue();
  const target = all.find((s) => s.id === params.slabId);
  if (!target) {
    throw new Error('Rate slab record not found.');
  }

  const nextSlab: LoanRateSlab = {
    ...target,
    status: params.status,
    revisionReason: params.revisionReason || target.revisionReason,
  };

  if (params.status === 'ACTIVE' || params.status === 'SCHEDULED') {
    const overlap = detectAmbiguousActiveOverlap(nextSlab, all);
    if (overlap) {
      throw new Error(
        `Cannot activate "${target.slabName}": overlaps ambiguously with active slab "${overlap.slabName}".`
      );
    }
  }

  const nextAll = all.map((s) => (s.id === params.slabId ? nextSlab : s));
  writeJsonValue(SLABS_STORAGE_KEY, nextAll);
  syncCollectionToCloud('loanRateSlabs', nextSlab.id, nextSlab);

  const adminLabel = params.actor?.displayName || params.actor?.email || params.actor?.uid || 'Administrator';
  const action: RateConfigAuditLogEntry['action'] =
    params.status === 'ACTIVE' ? 'ACTIVATE_SLAB' : params.status === 'ARCHIVED' ? 'ARCHIVE_SLAB' : 'DEACTIVATE_SLAB';

  appendRateConfigAuditLog({
    action,
    product: target.product,
    slabId: target.id,
    actorUid: params.actor?.uid || 'ADMIN',
    actorRole: params.actor?.role || 'admin',
    actorLabel: adminLabel,
    details: `${action} [${target.slabName}] v${target.version} (referenced=${isLoanRateSlabReferenced(target.id)})`,
  });

  appendRateRevisionHistoryEntry({
    product: target.product,
    slabId: target.id,
    slabFamilyId: target.slabFamilyId,
    slabVersion: target.version,
    slabName: target.slabName,
    previousInterestRate: target.annualInterestRate,
    revisedInterestRate: target.annualInterestRate,
    previousChargesSummary: summarizeSlabCharges(target),
    revisedChargesSummary: summarizeSlabCharges(target),
    branchScopeLabel: target.branchScopeMode === 'ALL' ? 'All Branches' : target.branchIds.join(', '),
    effectiveDate: target.effectiveFromDate,
    revisionReason: params.revisionReason || `Status changed to ${params.status}`,
    modifiedByAdmin: adminLabel,
    configurationStatus: params.status,
  });

  emitLoanRateConfigUpdated(target.product);
  return nextSlab;
}

export function getApprovedBaselineForProduct(product: RateLoanProduct): LoanRateSlab[] {
  try {
    const store = getStorageSafe();
    const raw = store?.getItem(BASELINE_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as Partial<Record<RateLoanProduct, LoanRateSlab[]>>;
    return Array.isArray(parsed?.[product]) ? parsed[product]! : [];
  } catch {
    return [];
  }
}

export function saveApprovedBaselineForProduct(
  product: RateLoanProduct,
  actor?: RateConfigActorContext | null
): LoanRateSlab[] {
  assertAdminRateAuthority(actor, `save approved baseline for ${product}`);
  const activeSlabs = getLoanRateSlabs(product).filter((s) => s.status === 'ACTIVE' || s.status === 'INACTIVE');
  if (activeSlabs.length === 0) {
    throw new Error(`Configure at least one ${product} Loan slab before saving an approved baseline.`);
  }
  const store = getStorageSafe();
  let map: Partial<Record<RateLoanProduct, LoanRateSlab[]>> = {};
  try {
    map = JSON.parse(store?.getItem(BASELINE_STORAGE_KEY) || '{}') || {};
  } catch {
    map = {};
  }
  map[product] = activeSlabs;
  writeJsonValue(BASELINE_STORAGE_KEY, map);

  const adminLabel = actor?.displayName || actor?.email || actor?.uid || 'Administrator';
  appendRateConfigAuditLog({
    action: 'SAVE_BASELINE',
    product,
    actorUid: actor?.uid || 'ADMIN',
    actorRole: actor?.role || 'admin',
    actorLabel: adminLabel,
    details: `Saved Admin-approved institutional baseline (${activeSlabs.length} slabs) for ${product}.`,
  });
  return activeSlabs;
}

export function restoreApprovedBaselineForProduct(params: {
  product: RateLoanProduct;
  effectiveFromDate: string;
  revisionReason: string;
  actor?: RateConfigActorContext | null;
}): LoanRateSlab[] {
  assertAdminRateAuthority(params.actor, `restore approved baseline for ${params.product}`);
  const baseline = getApprovedBaselineForProduct(params.product);
  if (baseline.length === 0) {
    throw new Error(
      `No explicitly Admin-approved baseline configuration is stored for ${params.product} Loans. Save an approved baseline first.`
    );
  }

  const all = promoteScheduledSlabsIfDue();
  const othersAndArchived = all.map((s) =>
    s.product === params.product && (s.status === 'ACTIVE' || s.status === 'SCHEDULED')
      ? { ...s, status: 'INACTIVE' as RateSlabStatus }
      : s
  );

  const nowIso = new Date().toISOString();
  const adminLabel = params.actor?.displayName || params.actor?.email || params.actor?.uid || 'Administrator';
  const restored: LoanRateSlab[] = baseline.map((b, idx) => ({
    ...b,
    id: `${b.slabFamilyId}-v${b.version + 1}-rst${idx}`,
    version: b.version + 1,
    effectiveFromDate: params.effectiveFromDate || getCurrentISTDateKey(),
    status: 'ACTIVE',
    revisionReason: params.revisionReason || 'Admin restored approved baseline',
    createdByAdminId: params.actor?.uid || 'ADMIN',
    createdByAdminName: adminLabel,
    createdAtIso: nowIso,
    publishedAtIso: nowIso,
  }));

  writeJsonValue(SLABS_STORAGE_KEY, [...restored, ...othersAndArchived]);
  appendRateConfigAuditLog({
    action: 'RESET_DEFAULTS',
    product: params.product,
    actorUid: params.actor?.uid || 'ADMIN',
    actorRole: params.actor?.role || 'admin',
    actorLabel: adminLabel,
    details: `Restored ${restored.length} approved baseline slabs for ${params.product} effective ${params.effectiveFromDate}.`,
  });
  if (restored[0]) {
    appendRateRevisionHistoryEntry({
      product: params.product,
      slabId: restored[0].id,
      slabFamilyId: restored[0].slabFamilyId,
      slabVersion: restored[0].version,
      slabName: `${params.product} Approved Baseline Restore`,
      previousInterestRate: null,
      revisedInterestRate: restored[0].annualInterestRate,
      previousChargesSummary: 'Previous active config',
      revisedChargesSummary: summarizeSlabCharges(restored[0]),
      branchScopeLabel: 'Baseline Scope',
      effectiveDate: restored[0].effectiveFromDate,
      revisionReason: params.revisionReason || 'Restored approved baseline',
      modifiedByAdmin: adminLabel,
      configurationStatus: 'ACTIVE',
    });
  }
  emitLoanRateConfigUpdated(params.product);
  return restored;
}

// ── Admin-Only Gold Loan Pre-Close Charges & Waiver Policy ──

export const DEFAULT_GOLD_PRECLOSE_POLICY: PrecloseChargeConfig = {
  mode: 'PERCENTAGE',
  value: 1,
};

/** Formats a PrecloseChargeConfig into a concise human-readable label. */
export function formatPrecloseConfigLabel(cfg?: PrecloseChargeConfig): string {
  if (!cfg) return 'Policy Default';
  if (cfg.mode === 'WAIVED') return 'Waived (0% / ₹0)';
  if (cfg.mode === 'FLAT') return `Flat ₹${Math.round(Number(cfg.value) || 0).toLocaleString('en-IN')}`;
  return `${Number(cfg.value) || 0}% of Principal`;
}

/** Reads the Admin-configured Gold Loan Pre-Close Policy (defaults to 1% of Principal). */
export function getGoldPreclosePolicy(): PrecloseChargeConfig {
  try {
    const store = getStorageSafe();
    const raw = store?.getItem(GOLD_PRECLOSE_POLICY_STORAGE_KEY);
    if (!raw) return { ...DEFAULT_GOLD_PRECLOSE_POLICY };
    const parsed = JSON.parse(raw) as PrecloseChargeConfig;
    if (!parsed || !['PERCENTAGE', 'FLAT', 'WAIVED'].includes(parsed.mode)) {
      return { ...DEFAULT_GOLD_PRECLOSE_POLICY };
    }
    return {
      mode: parsed.mode,
      value: parsed.mode === 'WAIVED' ? 0 : Math.max(0, Number(parsed.value) || 0),
      minCharge: parsed.minCharge !== undefined ? Number(parsed.minCharge) : undefined,
      maxCharge: parsed.maxCharge !== undefined ? Number(parsed.maxCharge) : undefined,
      waiverReason: parsed.waiverReason,
      updatedAtIso: parsed.updatedAtIso,
      updatedByAdminName: parsed.updatedByAdminName,
    };
  } catch {
    return { ...DEFAULT_GOLD_PRECLOSE_POLICY };
  }
}

/** Saves or waives Gold Loan Pre-Close Charges (strictly enforced for Admin authority only). */
export function saveGoldPreclosePolicy(params: {
  config: Omit<PrecloseChargeConfig, 'updatedAtIso' | 'updatedByAdminName'>;
  reason?: string;
  applyToExistingSlabs?: boolean;
  actor?: RateConfigActorContext | null;
}): PrecloseChargeConfig {
  assertAdminRateAuthority(params.actor, 'configure Gold Loan pre-close charges or waiver');

  const mode = params.config.mode;
  const rawValue = mode === 'WAIVED' ? 0 : Number(params.config.value);
  if (!Number.isFinite(rawValue) || rawValue < 0) {
    throw new Error('Pre-close charge value must be 0 or greater.');
  }
  if (mode === 'PERCENTAGE' && rawValue > 100) {
    throw new Error('Pre-close percentage cannot exceed 100%.');
  }

  const adminLabel = params.actor?.displayName || params.actor?.email || params.actor?.uid || 'Administrator';
  const nowIso = new Date().toISOString();
  const prevPolicy = getGoldPreclosePolicy();

  const saved: PrecloseChargeConfig = {
    mode,
    value: mode === 'WAIVED' ? 0 : Number(rawValue.toFixed(2)),
    minCharge: params.config.minCharge !== undefined && Number.isFinite(Number(params.config.minCharge))
      ? Math.max(0, Number(params.config.minCharge))
      : undefined,
    maxCharge: params.config.maxCharge !== undefined && Number.isFinite(Number(params.config.maxCharge))
      ? Math.max(0, Number(params.config.maxCharge))
      : undefined,
    waiverReason: mode === 'WAIVED' ? (params.config.waiverReason || '').trim() || undefined : undefined,
    updatedAtIso: nowIso,
    updatedByAdminName: adminLabel,
  };

  writeJsonValue(GOLD_PRECLOSE_POLICY_STORAGE_KEY, saved);
  syncCollectionToCloud('loanRatePolicies', 'GOLD_PRECLOSE', saved);

  if (params.applyToExistingSlabs) {
    const all = getLoanRateSlabs();
    const updatedSlabs = all.map((s) =>
      s.product === 'GOLD' && s.precloseCharge !== undefined
        ? { ...s, precloseCharge: undefined }
        : s
    );
    writeJsonValue(SLABS_STORAGE_KEY, updatedSlabs);
  }

  const auditReason = (params.reason || saved.waiverReason || 'Admin updated Gold Loan pre-close policy').trim();
  appendRateConfigAuditLog({
    action: 'UPDATE_PRECLOSE_POLICY',
    product: 'GOLD',
    actorUid: params.actor?.uid || 'ADMIN',
    actorRole: params.actor?.role || 'admin',
    actorLabel: adminLabel,
    details: `Pre-close policy changed from [${formatPrecloseConfigLabel(prevPolicy)}] to [${formatPrecloseConfigLabel(saved)}]. Reason: ${auditReason}`,
  });

  emitLoanRateConfigUpdated('GOLD');
  return saved;
}

/** Computes rupee pre-close charge amount and effective percentage from a PrecloseChargeConfig. */
export function computeGoldPrecloseCharge(
  principal: number,
  cfg?: PrecloseChargeConfig
): {
  mode: PrecloseChargeConfig['mode'];
  chargePercent: number;
  chargeAmount: number;
  label: string;
  waiverReason?: string;
} {
  const effectiveCfg = cfg || getGoldPreclosePolicy();
  const safePrincipal = Math.max(0, Number(principal) || 0);

  if (effectiveCfg.mode === 'WAIVED' || safePrincipal <= 0) {
    return {
      mode: 'WAIVED',
      chargePercent: 0,
      chargeAmount: 0,
      label: 'Preclose Waived (₹0)',
      waiverReason: effectiveCfg.waiverReason,
    };
  }

  if (effectiveCfg.mode === 'FLAT') {
    const flatPaise = clampChargePaise(
      toPaise(Math.max(0, Number(effectiveCfg.value) || 0)),
      effectiveCfg.minCharge,
      effectiveCfg.maxCharge
    );
    const chargeAmount = roundINRFromPaise(flatPaise);
    const effectivePct = safePrincipal > 0 ? roundTwo((chargeAmount / safePrincipal) * 100) : 0;
    return {
      mode: 'FLAT',
      chargePercent: effectivePct,
      chargeAmount,
      label: `Flat ₹${chargeAmount.toLocaleString('en-IN')}`,
    };
  }

  const pct = Math.max(0, Number(effectiveCfg.value) || 0);
  const rawPaise = Math.round((toPaise(safePrincipal) * pct) / 100);
  const clamped = clampChargePaise(rawPaise, effectiveCfg.minCharge, effectiveCfg.maxCharge);
  const chargeAmount = roundINRFromPaise(clamped);

  if (chargeAmount <= 0 && pct === 0) {
    return {
      mode: 'WAIVED',
      chargePercent: 0,
      chargeAmount: 0,
      label: 'Preclose Waived (0%)',
      waiverReason: effectiveCfg.waiverReason,
    };
  }

  return {
    mode: 'PERCENTAGE',
    chargePercent: pct,
    chargeAmount,
    label: `${pct}% Preclosure Charges`,
  };
}

/** Resolves applicable Gold Loan pre-close charge for a specific loan (slab override or Admin policy). */
export function resolveGoldLoanPrecloseCharge(params: {
  loan?: {
    rateSlabId?: string | null;
    branchId?: string | null;
    tenureMonths?: number;
    sanctionedLoanAmount?: number;
  } | null;
  principal: number;
}): {
  mode: PrecloseChargeConfig['mode'];
  chargePercent: number;
  chargeAmount: number;
  label: string;
  waiverReason?: string;
  source: 'SLAB' | 'POLICY';
  slabName?: string;
} {
  const { loan, principal } = params;
  const goldSlabs = getLoanRateSlabs('GOLD');
  let matchedSlab: LoanRateSlab | null = null;

  if (loan?.rateSlabId) {
    matchedSlab = goldSlabs.find((s) => s.id === loan.rateSlabId) || null;
  }
  if (!matchedSlab && loan) {
    matchedSlab = resolveActiveRateSlab({
      product: 'GOLD',
      tenure: loan.tenureMonths || 12,
      tenureUnit: 'Months',
      principal: loan.sanctionedLoanAmount || principal || 0,
      branchId: loan.branchId || undefined,
    });
  }

  if (matchedSlab?.precloseCharge) {
    return {
      ...computeGoldPrecloseCharge(principal, matchedSlab.precloseCharge),
      source: 'SLAB',
      slabName: matchedSlab.slabName,
    };
  }

  return {
    ...computeGoldPrecloseCharge(principal, getGoldPreclosePolicy()),
    source: 'POLICY',
  };
}
