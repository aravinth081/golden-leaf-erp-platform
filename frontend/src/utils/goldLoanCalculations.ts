// ──────────────────────────────────────────────────
// Golden Leaf Finance — Gold Loan Math & Record Normalization Helpers
// Pure Node-safe utilities for numeric totals, LTV calculation, and self-healing records.
// ──────────────────────────────────────────────────

import type {
  GoldAppraisalItem,
  GoldCaratPurity,
  GoldLoanRecord,
  GoldRateMaster,
} from '../types/goldLoan.types';

export interface ComputedGoldLoanTotals {
  totalQuantity: number;
  totalGrossWeightGrams: number;
  totalStoneDeductionGrams: number;
  totalNetWeightGrams: number;
  totalAppraisedEligibleValue: number;
}

/**
 * Coerce any numeric or numeric-string value to a finite non-negative weight rounded to 3 decimals.
 */
export function roundWeightGrams(value: unknown): number {
  const num = typeof value === 'number' ? value : parseFloat(String(value ?? ''));
  if (!Number.isFinite(num) || num <= 0) return 0;
  return Math.round(num * 1000) / 1000;
}

function getFallbackRateForPurity(purity: GoldCaratPurity, fallback22KRate: number): number {
  const rate22 = Number.isFinite(fallback22KRate) && fallback22KRate > 0 ? fallback22KRate : 5850;
  if (purity === '24K') return Math.round(rate22 * (24 / 22));
  if (purity === '20K') return Math.round(rate22 * (20 / 22));
  if (purity === '18K') return Math.round(rate22 * (18 / 22));
  return Math.round(rate22);
}

/**
 * Normalize an array of pledged ornament rows so every quantity, weight, rate, and valuation is strictly numeric.
 */
export function normalizeGoldAppraisalItems(
  rawItems: unknown,
  fallback22KRate = 5850
): GoldAppraisalItem[] {
  if (!Array.isArray(rawItems)) return [];

  return rawItems.map((item: any, idx: number) => {
    const rawQty = Math.round(Number(item?.quantity));
    const quantity = Number.isFinite(rawQty) && rawQty >= 1 ? rawQty : 1;

    const grossWeightGrams = roundWeightGrams(item?.grossWeightGrams);
    const stoneDeductionGrams = roundWeightGrams(item?.stoneDeductionGrams);
    const computedNet = roundWeightGrams(Math.max(0, grossWeightGrams - stoneDeductionGrams));
    const rawNet = roundWeightGrams(item?.netWeightGrams);
    const netWeightGrams =
      grossWeightGrams > 0
        ? rawNet > 0 && rawNet <= grossWeightGrams
          ? rawNet
          : computedNet
        : rawNet;

    const caratPurity: GoldCaratPurity =
      item?.caratPurity === '24K' ||
      item?.caratPurity === '22K' ||
      item?.caratPurity === '20K' ||
      item?.caratPurity === '18K'
        ? item.caratPurity
        : '22K';

    const rawRate = Number(item?.ratePerGram);
    const ratePerGram =
      Number.isFinite(rawRate) && rawRate > 0
        ? Math.round(rawRate)
        : getFallbackRateForPurity(caratPurity, fallback22KRate);

    const rawMarketVal = Number(item?.eligibleMarketValue);
    const eligibleMarketValue =
      Number.isFinite(rawMarketVal) && rawMarketVal > 0
        ? Math.round(rawMarketVal)
        : Math.round(netWeightGrams * ratePerGram);

    return {
      ...item,
      id: item?.id || `ITEM-${idx + 1}`,
      ornamentType: item?.ornamentType || 'Other Ornaments',
      quantity,
      grossWeightGrams,
      stoneDeductionGrams,
      netWeightGrams,
      caratPurity,
      ratePerGram,
      eligibleMarketValue,
    };
  });
}

/**
 * Always recompute ornament counts, gross/stone/net weights, and appraised value numerically
 * from loan items when items are present (healing string-concatenated totals like "70"+"43" = 7043).
 */
export function computeGoldLoanTotals(
  loan: Pick<
    Partial<GoldLoanRecord>,
    | 'items'
    | 'totalQuantity'
    | 'totalGrossWeightGrams'
    | 'totalStoneDeductionGrams'
    | 'totalNetWeightGrams'
    | 'totalAppraisedEligibleValue'
  > | null | undefined,
  fallback22KRate = 5850
): ComputedGoldLoanTotals {
  if (!loan) {
    return {
      totalQuantity: 0,
      totalGrossWeightGrams: 0,
      totalStoneDeductionGrams: 0,
      totalNetWeightGrams: 0,
      totalAppraisedEligibleValue: 0,
    };
  }

  const items = normalizeGoldAppraisalItems(loan.items, fallback22KRate);
  const safeRate22 = Number.isFinite(fallback22KRate) && fallback22KRate > 0 ? fallback22KRate : 5850;

  if (items.length > 0) {
    let totalQuantity = 0;
    let totalGross = 0;
    let totalStone = 0;
    let totalNet = 0;
    let totalMarket = 0;

    for (const it of items) {
      totalQuantity += Math.max(1, Math.round(Number(it.quantity) || 1));
      totalGross += Number(it.grossWeightGrams) || 0;
      totalStone += Number(it.stoneDeductionGrams) || 0;
      totalNet += Number(it.netWeightGrams) || 0;
      totalMarket += Math.round(Number(it.eligibleMarketValue) || 0);
    }

    const totalNetWeightGrams = roundWeightGrams(totalNet);
    const storedAppraised = Math.round(Number(loan.totalAppraisedEligibleValue) || 0);

    return {
      totalQuantity,
      totalGrossWeightGrams: roundWeightGrams(totalGross),
      totalStoneDeductionGrams: roundWeightGrams(totalStone),
      totalNetWeightGrams,
      totalAppraisedEligibleValue:
        totalMarket > 0
          ? totalMarket
          : storedAppraised > 0
          ? storedAppraised
          : Math.round(totalNetWeightGrams * safeRate22),
    };
  }

  const totalNetWeightGrams = roundWeightGrams(loan.totalNetWeightGrams);
  const storedAppraised = Math.round(Number(loan.totalAppraisedEligibleValue) || 0);

  return {
    totalQuantity: Math.max(0, Math.round(Number(loan.totalQuantity) || 0)),
    totalGrossWeightGrams: roundWeightGrams(loan.totalGrossWeightGrams),
    totalStoneDeductionGrams: roundWeightGrams(loan.totalStoneDeductionGrams),
    totalNetWeightGrams,
    totalAppraisedEligibleValue:
      storedAppraised > 0 ? storedAppraised : Math.round(totalNetWeightGrams * safeRate22),
  };
}

/**
 * Compute actual LTV percentage (Sanctioned Principal / Total Appraised Value).
 */
export function computeEffectiveLtvPercent(
  sanctionedAmount: unknown,
  appraisedValue: unknown,
  fallbackLtv = 75
): number {
  const sanctioned = Number(sanctionedAmount);
  const appraised = Number(appraisedValue);
  if (Number.isFinite(sanctioned) && sanctioned > 0 && Number.isFinite(appraised) && appraised > 0) {
    return Math.min(100, Math.max(1, Math.round((sanctioned / appraised) * 100)));
  }
  const fb = Math.round(Number(fallbackLtv));
  return Number.isFinite(fb) && fb > 0 ? fb : 75;
}

/**
 * Derive default 1-month accrued interest for gold loan redemption settlements.
 */
export function computeDefaultAccruedInterest(
  loan: Partial<GoldLoanRecord> | null | undefined
): number {
  if (!loan) return 0;
  const monthly = Number(loan.monthlyInterestAmount);
  if (Number.isFinite(monthly) && monthly > 0) {
    return Math.round(monthly);
  }
  const sanctioned = Number(loan.sanctionedLoanAmount) || 0;
  const rate = Number(loan.interestRateAnnual) || 12;
  if (sanctioned <= 0) return 0;
  return Math.max(0, Math.round((sanctioned * rate) / 100 / 12));
}

export interface GoldLoanAmortizationRow {
  month: number;
  openingBalance: number;
  emiAmount: number;
  principalComponent: number;
  interestComponent: number;
  closingBalance: number;
}

export interface GoldLoanReducingEmiSummary {
  principal: number;
  annualRatePercent: number;
  tenureMonths: number;
  monthlyEmi: number;
  monthlyEmiRounded: number;
  firstMonthInterest: number;
  firstMonthPrincipal: number;
  totalInterest: number;
  totalRepayable: number;
  effectiveAnnualRate: number;
  effectiveMonthlyRate: number;
  schedule: GoldLoanAmortizationRow[];
}

function round2(n: number): number {
  return Math.round((n + Number.EPSILON) * 100) / 100;
}

/**
 * Standard Monthly Reducing Balance EMI & Amortization Schedule calculator.
 * As principal decreases each monthly installment, interest is recalculated on the
 * remaining reducing principal balance: Interest_k = Balance_{k-1} * (R / 12 / 100).
 */
export function computeGoldLoanReducingEmi(
  principalInput: unknown,
  annualRatePercentInput: unknown = 12,
  tenureMonthsInput: unknown = 12
): GoldLoanReducingEmiSummary {
  const principal = Math.max(0, Number(principalInput) || 0);
  const annualRatePercent = Math.max(0, Number(annualRatePercentInput) || 0);
  const tenureMonths = Math.max(1, Math.round(Number(tenureMonthsInput) || 12));

  if (principal <= 0) {
    return {
      principal: 0,
      annualRatePercent,
      tenureMonths,
      monthlyEmi: 0,
      monthlyEmiRounded: 0,
      firstMonthInterest: 0,
      firstMonthPrincipal: 0,
      totalInterest: 0,
      totalRepayable: 0,
      effectiveAnnualRate: 0,
      effectiveMonthlyRate: 0,
      schedule: [],
    };
  }

  const r = annualRatePercent / 12 / 100;
  let exactEmi = 0;
  if (r === 0) {
    exactEmi = round2(principal / tenureMonths);
  } else {
    const pow = Math.pow(1 + r, tenureMonths);
    exactEmi = round2((principal * r * pow) / (pow - 1));
  }

  const schedule: GoldLoanAmortizationRow[] = [];
  let balance = round2(principal);
  let totalInterestAcc = 0;
  let totalPaidAcc = 0;

  for (let m = 1; m <= tenureMonths; m++) {
    const openingBalance = balance;
    const interestComponent = round2(openingBalance * r);
    const isLast = m === tenureMonths;

    let principalComponent = isLast ? round2(openingBalance) : round2(exactEmi - interestComponent);
    if (principalComponent > openingBalance) principalComponent = round2(openingBalance);
    const emiAmount = isLast ? round2(principalComponent + interestComponent) : exactEmi;
    const closingBalance = isLast ? 0 : round2(Math.max(0, openingBalance - principalComponent));

    totalInterestAcc = round2(totalInterestAcc + interestComponent);
    totalPaidAcc = round2(totalPaidAcc + emiAmount);
    balance = closingBalance;

    schedule.push({
      month: m,
      openingBalance,
      emiAmount,
      principalComponent,
      interestComponent,
      closingBalance,
    });
  }

  const effectiveAnnualRate =
    principal > 0 && tenureMonths > 0
      ? round2((totalInterestAcc / principal / (tenureMonths / 12)) * 100)
      : 0;
  const effectiveMonthlyRate = round2(effectiveAnnualRate / 12);

  return {
    principal,
    annualRatePercent,
    tenureMonths,
    monthlyEmi: exactEmi,
    monthlyEmiRounded: Math.round(exactEmi),
    firstMonthInterest: schedule[0]?.interestComponent ?? 0,
    firstMonthPrincipal: schedule[0]?.principalComponent ?? 0,
    totalInterest: totalInterestAcc,
    totalRepayable: totalPaidAcc,
    effectiveAnnualRate,
    effectiveMonthlyRate,
    schedule,
  };
}

/**
 * Heal and normalize a stored or newly created GoldLoanRecord.
 */
export function normalizeGoldLoanRecord(
  raw: any,
  rateMaster?: Partial<GoldRateMaster>
): GoldLoanRecord {
  const rate22 = Number(rateMaster?.daily22KRatePerGram) || 5850;
  const maxLtvPercent = Number(rateMaster?.maxPermittedLtvPercent) || 75;

  const dualCustodySignoff = {
    isCreditManagerAppraised: Boolean(raw?.dualCustodySignoff?.isCreditManagerAppraised),
    creditManagerName: raw?.dualCustodySignoff?.creditManagerName,
    creditManagerSignedAt: raw?.dualCustodySignoff?.creditManagerSignedAt,
    isBranchManagerVaultLocked: Boolean(raw?.dualCustodySignoff?.isBranchManagerVaultLocked),
    branchManagerName: raw?.dualCustodySignoff?.branchManagerName,
    branchManagerSignedAt: raw?.dualCustodySignoff?.branchManagerSignedAt,
  };

  const bothSigned =
    dualCustodySignoff.isCreditManagerAppraised && dualCustodySignoff.isBranchManagerVaultLocked;

  const status =
    raw?.status ||
    (bothSigned ? 'BM_APPROVED_PENDING_ADMIN' : 'APPRAISED_AWAITING_VAULT');

  const items = normalizeGoldAppraisalItems(raw?.items, rate22);
  const totals = computeGoldLoanTotals(
    {
      items,
      totalQuantity: raw?.totalQuantity,
      totalGrossWeightGrams: raw?.totalGrossWeightGrams,
      totalStoneDeductionGrams: raw?.totalStoneDeductionGrams,
      totalNetWeightGrams: raw?.totalNetWeightGrams,
      totalAppraisedEligibleValue: raw?.totalAppraisedEligibleValue,
    },
    rate22
  );

  let maxEligible = Math.round(Number(raw?.maxEligibleLoanAmount) || 0);
  if (maxEligible <= 0 && totals.totalAppraisedEligibleValue > 0) {
    maxEligible = Math.round((totals.totalAppraisedEligibleValue * maxLtvPercent) / 100);
  }

  let sanctioned = Math.round(Number(raw?.sanctionedLoanAmount) || 0);
  if (sanctioned <= 0 && Number(raw?.loanAmount) > 0) {
    sanctioned = Math.round(Number(raw.loanAmount));
  }
  if (sanctioned <= 0 && maxEligible > 0) {
    sanctioned = maxEligible;
  }

  const rawRate = Number(raw?.interestRateAnnual);
  const interestRateAnnual = Number.isFinite(rawRate) && rawRate > 0 ? rawRate : 12.0;
  const repaymentScheme = raw?.repaymentScheme || 'Monthly Interest Servicing';
  const tenureMonths = Math.max(1, Math.round(Number(raw?.tenureMonths) || 12));

  let monthlyInterest = Math.round(Number(raw?.monthlyInterestAmount) || 0);
  if (monthlyInterest <= 0 && sanctioned > 0) {
    monthlyInterest = Math.round((sanctioned * (interestRateAnnual / 100)) / 12);
  }

  const isReducingEmi = repaymentScheme === 'Monthly EMI';
  const emiSummary = isReducingEmi && sanctioned > 0
    ? computeGoldLoanReducingEmi(sanctioned, interestRateAnnual, tenureMonths)
    : null;

  const monthlyEmiAmount = emiSummary
    ? emiSummary.monthlyEmi
    : Number(raw?.monthlyEmiAmount) > 0
    ? Number(raw.monthlyEmiAmount)
    : undefined;
  const totalInterestPayable = emiSummary
    ? emiSummary.totalInterest
    : Number(raw?.totalInterestPayable) > 0
    ? Number(raw.totalInterestPayable)
    : undefined;
  const totalRepayableAmount = emiSummary
    ? emiSummary.totalRepayable
    : Number(raw?.totalRepayableAmount) > 0
    ? Number(raw.totalRepayableAmount)
    : undefined;
  const interestCalculationMethod =
    raw?.interestCalculationMethod || (isReducingEmi ? 'REDUCING_BALANCE' : 'INTEREST_ONLY');

  const appraiserFeeAmount = Math.max(0, Math.round(Number(raw?.appraiserFeeAmount ?? 0) || 0));
  const processingFeeAmount = Math.max(0, Math.round(Number(raw?.processingFeeAmount ?? 0) || 0));
  const applicableTaxAmount = Math.max(0, Math.round(Number(raw?.applicableTaxAmount ?? 0) || 0));
  const feeCollectionMethod = raw?.feeCollectionMethod || 'DEDUCTED_FROM_DISBURSEMENT';
  let netDisbursed = Math.round(Number(raw?.netDisbursedAmount) || 0);
  if (netDisbursed <= 0 && sanctioned > 0) {
    const deducted =
      feeCollectionMethod === 'DEDUCTED_FROM_DISBURSEMENT'
        ? appraiserFeeAmount + processingFeeAmount + applicableTaxAmount
        : 0;
    netDisbursed = Math.max(0, sanctioned - deducted);
  }

  const safeVaultLocation = {
    safeNumber: raw?.safeVaultLocation?.safeNumber || 'SAFE-01',
    rackCabinet: raw?.safeVaultLocation?.rackCabinet || 'RACK-A',
    traySlot: raw?.safeVaultLocation?.traySlot || 'TRAY-01',
  };

  return {
    ...raw,
    status,
    items,
    repaymentScheme,
    tenureMonths,
    interestRateAnnual,
    monthlyInterestAmount: monthlyInterest,
    monthlyEmiAmount,
    totalInterestPayable,
    totalRepayableAmount,
    interestCalculationMethod,
    totalQuantity: totals.totalQuantity,
    totalGrossWeightGrams: totals.totalGrossWeightGrams,
    totalStoneDeductionGrams: totals.totalStoneDeductionGrams,
    totalNetWeightGrams: totals.totalNetWeightGrams,
    totalAppraisedEligibleValue: totals.totalAppraisedEligibleValue,
    maxEligibleLoanAmount: maxEligible,
    sanctionedLoanAmount: sanctioned,
    appraiserFeeAmount,
    processingFeeAmount,
    applicableTaxAmount,
    feeCollectionMethod,
    rateSlabId: raw?.rateSlabId,
    rateSlabVersion: raw?.rateSlabVersion,
    rateSlabName: raw?.rateSlabName,
    netDisbursedAmount: netDisbursed,
    safeVaultLocation,
    dualCustodySignoff,
    interestPayments: Array.isArray(raw?.interestPayments) ? raw.interestPayments : [],
    totalInterestCollected: Number(raw?.totalInterestCollected) || 0,
    overdueNotices: Array.isArray(raw?.overdueNotices) ? raw.overdueNotices : [],
  };
}

/**
 * Resolves distinct display names for Credit Manager (Appraiser) and Branch Manager (Custodian)
 * so the same Credit Manager name never appears on both sides of the Pawn Ticket or Vault dossier.
 */
export function resolveGoldLoanCustodianNames(
  loan?: Partial<GoldLoanRecord> | null
): { creditManagerName: string; branchManagerName: string } {
  const dualSign = loan?.dualCustodySignoff;
  const cmName = String(dualSign?.creditManagerName || '').trim();
  const savedBmName = String(dualSign?.branchManagerName || '').trim();

  let resolvedBranchBm = '';
  try {
    if (typeof localStorage !== 'undefined') {
      const targetBranchTokens = new Set(
        [loan?.branchId, loan?.branchName]
          .map((v) => String(v || '').trim().toLowerCase())
          .filter(Boolean)
      );

      const rawStaff = localStorage.getItem('glf_staff_profiles_master_v3');
      if (rawStaff) {
        const staffList = JSON.parse(rawStaff);
        if (Array.isArray(staffList)) {
          const bmStaff = staffList.find((p: any) => {
            if (!p || p.deletedAt || (p.status && p.status !== 'active')) return false;
            const isBm =
              p.internalRole === 'branch_manager' ||
              String(p.role || '').toUpperCase() === 'BRANCH_MANAGER';
            if (!isBm) return false;
            if (targetBranchTokens.size === 0) return true;
            const bId = String(p.branchId || '').trim().toLowerCase();
            const bName = String(p.branchName || '').trim().toLowerCase();
            return targetBranchTokens.has(bId) || targetBranchTokens.has(bName);
          });
          if (bmStaff?.fullName && String(bmStaff.fullName).trim().toLowerCase() !== 'unassigned') {
            resolvedBranchBm = String(bmStaff.fullName).trim();
          }
        }
      }

      if (!resolvedBranchBm) {
        const rawBranches = localStorage.getItem('glf_branches_master');
        if (rawBranches) {
          const branches = JSON.parse(rawBranches);
          if (Array.isArray(branches)) {
            const matchedBranch = branches.find((b: any) => {
              if (!b) return false;
              const bTokens = [b.id, b.code, b.name]
                .map((v) => String(v || '').trim().toLowerCase())
                .filter(Boolean);
              return bTokens.some((t) => targetBranchTokens.has(t));
            });
            const mgr = String(matchedBranch?.manager || '').trim();
            if (mgr && mgr.toLowerCase() !== 'unassigned') {
              resolvedBranchBm = mgr;
            }
          }
        }
      }
    }
  } catch {
    // fallback safely when storage is unavailable
  }

  let finalBmName = 'Branch Manager';
  if (
    dualSign?.isBranchManagerVaultLocked &&
    savedBmName &&
    (savedBmName.toLowerCase() !== cmName.toLowerCase() ||
      (resolvedBranchBm && savedBmName.toLowerCase() === resolvedBranchBm.toLowerCase()))
  ) {
    finalBmName = savedBmName;
  } else if (resolvedBranchBm) {
    finalBmName = resolvedBranchBm;
  } else if (savedBmName && savedBmName.toLowerCase() !== cmName.toLowerCase()) {
    finalBmName = savedBmName;
  }

  return {
    creditManagerName: cmName || 'Credit Manager',
    branchManagerName: finalBmName,
  };
}

/**
 * Resolves the role-only release authority label ("Admin" or "Branch Manager")
 * for Part B Gold Ornament Redemption & Safe Vault Release slips without exposing
 * personal staff names or mislabeling Admin releases as Branch Manager.
 */
export function resolveGoldRedemptionReleaserLabel(
  redemption?: { releasedByRole?: string; releasedByBranchManager?: string } | null
): 'Admin' | 'Branch Manager' {
  const roleNorm = String(redemption?.releasedByRole || '').trim().toLowerCase();
  if (
    roleNorm === 'admin' ||
    roleNorm === 'super_admin' ||
    roleNorm === 'administrator' ||
    roleNorm === 'area_manager'
  ) {
    return 'Admin';
  }
  if (roleNorm === 'branch_manager' || roleNorm === 'bm') {
    return 'Branch Manager';
  }

  const signerNorm = String(redemption?.releasedByBranchManager || '').trim().toLowerCase();
  if (!signerNorm) return 'Branch Manager';
  if (
    signerNorm === 'admin' ||
    signerNorm === 'administrator' ||
    signerNorm === 'karthikkannan d' ||
    signerNorm === 'karthikkannan' ||
    signerNorm === 'aravinth' ||
    signerNorm.includes('admin')
  ) {
    return 'Admin';
  }

  try {
    if (typeof localStorage !== 'undefined') {
      const rawStaff = localStorage.getItem('glf_staff_profiles_master_v3');
      if (rawStaff) {
        const staffList = JSON.parse(rawStaff);
        if (Array.isArray(staffList)) {
          const matched = staffList.find((p: any) => {
            if (!p) return false;
            return [p.fullName, p.username, p.employeeId]
              .map((v) => String(v || '').trim().toLowerCase())
              .some((v) => v && v === signerNorm);
          });
          const staffRole = String(matched?.internalRole || matched?.role || '').trim().toLowerCase();
          if (
            staffRole === 'admin' ||
            staffRole === 'super_admin' ||
            staffRole === 'administrator' ||
            staffRole === 'area_manager'
          ) {
            return 'Admin';
          }
        }
      }
    }
  } catch {
    // ignore storage errors
  }

  return 'Branch Manager';
}
