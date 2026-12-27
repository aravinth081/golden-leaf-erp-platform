// ──────────────────────────────────────────────────
// Golden Leaf Finance — Shared Admin Add/Edit Rate Slab Form & Diff Confirmation Modal
// Supports Gold Loans & Business Loans with Preview Calculation, Draft, Schedule, Publish,
// Old-vs-New Confirmation Diff & Zero Invented Default Rates.
// ──────────────────────────────────────────────────

import React, { useMemo, useState } from 'react';
import { Calculator, CheckCircle2, Clock, ShieldCheck } from 'lucide-react';
import { Modal, Button } from '../../../components/ui';
import { getStoredBranches } from '../../../services/branchService';
import {
  calculateLoanPricingFromSlab,
  getCurrentISTDateKey,
  saveOrPublishRateSlab,
  type AppraiserChargeConfig,
  type BusinessInsuranceConfig,
  type FeeCollectionMethod,
  type LoanRateSlab,
  type PrecloseChargeConfig,
  type RateConfigActorContext,
  type RateInterestMethod,
  type RateLoanProduct,
  type RateRepaymentFrequency,
  type RateSlabStatus,
  type RateTenureUnit,
  type TaxableFeeConfig,
} from '../../../services/loanRateConfigService';
import { useUIStore } from '../../../store';

interface LoanRateSlabFormModalProps {
  isOpen: boolean;
  onClose: () => void;
  product: 'GOLD' | 'BUSINESS';
  editingSlab: LoanRateSlab | null;
  actor: RateConfigActorContext;
  onSaved: (saved: LoanRateSlab) => void;
}

export const LoanRateSlabFormModal: React.FC<LoanRateSlabFormModalProps> = ({
  isOpen,
  onClose,
  product,
  editingSlab,
  actor,
  onSaved,
}) => {
  const { addToast } = useUIStore();
  const branches = useMemo(() => getStoredBranches(), []);
  const todayIst = getCurrentISTDateKey();

  const [slabName, setSlabName] = useState(editingSlab?.slabName || '');
  const [minTenure, setMinTenure] = useState(editingSlab ? String(editingSlab.minTenure) : '');
  const [maxTenure, setMaxTenure] = useState(editingSlab ? String(editingSlab.maxTenure) : '');
  const [tenureUnit, setTenureUnit] = useState<RateTenureUnit>(
    editingSlab?.tenureUnit || (product === 'GOLD' ? 'Months' : 'Days')
  );
  const [repaymentFrequency, setRepaymentFrequency] = useState<RateRepaymentFrequency>(
    editingSlab?.repaymentFrequency || (product === 'GOLD' ? 'Monthly' : 'Daily')
  );
  const [minLoanAmount, setMinLoanAmount] = useState(
    editingSlab?.minLoanAmount !== undefined ? String(editingSlab.minLoanAmount) : ''
  );
  const [maxLoanAmount, setMaxLoanAmount] = useState(
    editingSlab?.maxLoanAmount !== undefined ? String(editingSlab.maxLoanAmount) : ''
  );
  const [annualInterestRate, setAnnualInterestRate] = useState(
    editingSlab ? String(editingSlab.annualInterestRate) : ''
  );
  const [interestMethod, setInterestMethod] = useState<RateInterestMethod>(
    editingSlab?.interestMethod || (product === 'GOLD' ? 'REDUCING_BALANCE' : 'FLAT')
  );
  const [feeCollectionMethod, setFeeCollectionMethod] = useState<FeeCollectionMethod>(
    editingSlab?.feeCollectionMethod || 'DEDUCTED_FROM_DISBURSEMENT'
  );
  const [branchScopeMode, setBranchScopeMode] = useState<'ALL' | 'SPECIFIC'>(
    editingSlab?.branchScopeMode || 'ALL'
  );
  const [branchIds, setBranchIds] = useState<string[]>(editingSlab?.branchIds || []);
  const [effectiveFromDate, setEffectiveFromDate] = useState(editingSlab?.effectiveFromDate || todayIst);
  const [effectiveToDate, setEffectiveToDate] = useState(editingSlab?.effectiveToDate || '');
  const [revisionReason, setRevisionReason] = useState(
    editingSlab ? '' : 'Admin slab configuration'
  );

  // Gold Appraiser Charges (separate)
  const [appraiserMode, setAppraiserMode] = useState<AppraiserChargeConfig['mode']>(
    editingSlab?.appraiserCharge?.mode || 'FLAT'
  );
  const [appraiserVal, setAppraiserVal] = useState(
    editingSlab?.appraiserCharge ? String(editingSlab.appraiserCharge.value) : ''
  );
  const [appraiserMin, setAppraiserMin] = useState(
    editingSlab?.appraiserCharge?.minCharge !== undefined ? String(editingSlab.appraiserCharge.minCharge) : ''
  );
  const [appraiserMax, setAppraiserMax] = useState(
    editingSlab?.appraiserCharge?.maxCharge !== undefined ? String(editingSlab.appraiserCharge.maxCharge) : ''
  );
  const [appraiserPolicyNote, setAppraiserPolicyNote] = useState(
    editingSlab?.appraiserCharge?.policyNote || ''
  );

  // Gold Processing Fee (separate) / Business Combined Fee
  const existingFeeCfg = product === 'GOLD' ? editingSlab?.processingFee : editingSlab?.businessCombinedFee;
  const [feeMode, setFeeMode] = useState<TaxableFeeConfig['mode']>(existingFeeCfg?.mode || 'PERCENTAGE');
  const [feeVal, setFeeVal] = useState(existingFeeCfg ? String(existingFeeCfg.value) : '');
  const [feeMin, setFeeMin] = useState(existingFeeCfg?.minCharge !== undefined ? String(existingFeeCfg.minCharge) : '');
  const [feeMax, setFeeMax] = useState(existingFeeCfg?.maxCharge !== undefined ? String(existingFeeCfg.maxCharge) : '');
  const [taxPercent, setTaxPercent] = useState(existingFeeCfg?.taxPercent !== undefined ? String(existingFeeCfg.taxPercent) : '0');
  const [waiverReason, setWaiverReason] = useState(existingFeeCfg?.waiverReason || '');
  const [precloseMode, setPrecloseMode] = useState<'INHERIT' | PrecloseChargeConfig['mode']>(
    editingSlab?.precloseCharge?.mode || 'INHERIT'
  );
  const [precloseVal, setPrecloseVal] = useState(
    editingSlab?.precloseCharge ? String(editingSlab.precloseCharge.value) : '1'
  );
  const [precloseMin, setPrecloseMin] = useState(
    editingSlab?.precloseCharge?.minCharge !== undefined
      ? String(editingSlab.precloseCharge.minCharge)
      : ''
  );
  const [precloseMax, setPrecloseMax] = useState(
    editingSlab?.precloseCharge?.maxCharge !== undefined
      ? String(editingSlab.precloseCharge.maxCharge)
      : ''
  );
  const [precloseWaiverReason, setPrecloseWaiverReason] = useState(
    editingSlab?.precloseCharge?.waiverReason || ''
  );
  const [procSplitPct, setProcSplitPct] = useState(
    existingFeeCfg?.internalProcessingSharePercent !== undefined
      ? String(existingFeeCfg.internalProcessingSharePercent)
      : '60'
  );

  // Business Insurance Charge (separate)
  const [insArrangement, setInsArrangement] = useState<BusinessInsuranceConfig['arrangement']>(
    editingSlab?.businessInsurance?.arrangement || 'NOT_APPLICABLE'
  );
  const [insVal, setInsVal] = useState(
    editingSlab?.businessInsurance ? String(editingSlab.businessInsurance.value) : ''
  );
  const [insCoverage, setInsCoverage] = useState(
    editingSlab?.businessInsurance?.coverageAmount !== undefined
      ? String(editingSlab.businessInsurance.coverageAmount)
      : ''
  );
  const [insConfirmed, setInsConfirmed] = useState(
    editingSlab?.businessInsurance?.actualConfirmedPremium !== undefined
      ? String(editingSlab.businessInsurance.actualConfirmedPremium)
      : ''
  );
  const [insurerName, setInsurerName] = useState(editingSlab?.businessInsurance?.insurerName || '');
  const [insPolicyRef, setInsPolicyRef] = useState(editingSlab?.businessInsurance?.policyReference || '');
  const [insMandatory, setInsMandatory] = useState(Boolean(editingSlab?.businessInsurance?.isMandatory));
  const [insConsentReq, setInsConsentReq] = useState(Boolean(editingSlab?.businessInsurance?.consentRequired));

  const [showPreview, setShowPreview] = useState(false);
  const [pendingActionStatus, setPendingActionStatus] = useState<RateSlabStatus | null>(null);
  const [previewPrincipal, setPreviewPrincipal] = useState('50000');

  const buildCandidateSlab = (status: RateSlabStatus): LoanRateSlab | null => {
    const minT = Number(minTenure);
    const maxT = Number(maxTenure);
    const rate = Number(annualInterestRate);
    if (!slabName.trim()) {
      addToast({ type: 'error', title: 'Missing Slab Name', message: 'Enter an official slab name.' });
      return null;
    }
    if (!Number.isFinite(minT) || !Number.isFinite(maxT) || minT <= 0 || maxT <= 0 || minT > maxT) {
      addToast({ type: 'error', title: 'Invalid Tenure Range', message: 'Min tenure must be > 0 and <= Max tenure.' });
      return null;
    }
    if (!Number.isFinite(rate) || rate <= 0) {
      addToast({ type: 'error', title: 'Invalid Annual Interest Rate', message: 'Enter a valid Annual Interest Rate (% p.a. > 0) explicitly approved by Admin.' });
      return null;
    }
    if (branchScopeMode === 'SPECIFIC' && branchIds.length === 0) {
      addToast({ type: 'error', title: 'Select Branches', message: 'Choose at least one physical branch for branch-specific scope.' });
      return null;
    }
    if (!revisionReason.trim()) {
      addToast({ type: 'error', title: 'Revision Reason Required', message: 'Provide an audit reason for this rate configuration.' });
      return null;
    }

    const baseFeeCfg: TaxableFeeConfig = {
      mode: feeMode,
      value: feeMode === 'WAIVED' ? 0 : Number(feeVal) || 0,
      minCharge: feeMin !== '' ? Number(feeMin) : undefined,
      maxCharge: feeMax !== '' ? Number(feeMax) : undefined,
      taxPercent: Number(taxPercent) || 0,
      waiverReason: feeMode === 'WAIVED' ? waiverReason.trim() : undefined,
      ...(product === 'BUSINESS'
        ? {
            internalProcessingSharePercent: Number(procSplitPct) || 60,
            internalDocumentationSharePercent: Math.max(0, 100 - (Number(procSplitPct) || 60)),
          }
        : {}),
    };

    const draft: LoanRateSlab = {
      id: editingSlab?.id || `${product.toLowerCase()}-${Date.now()}`,
      slabFamilyId: editingSlab?.slabFamilyId || `${product}-FAM-${Date.now()}`,
      version: editingSlab ? editingSlab.version + 1 : 1,
      product: product as RateLoanProduct,
      slabName: slabName.trim(),
      minTenure: minT,
      maxTenure: maxT,
      tenureUnit,
      repaymentFrequency: product === 'BUSINESS' ? repaymentFrequency : 'Monthly',
      minLoanAmount: minLoanAmount !== '' ? Number(minLoanAmount) : undefined,
      maxLoanAmount: maxLoanAmount !== '' ? Number(maxLoanAmount) : undefined,
      annualInterestRate: rate,
      interestMethod,
      feeCollectionMethod,
      branchScopeMode,
      branchIds: branchScopeMode === 'ALL' ? [] : branchIds,
      effectiveFromDate: effectiveFromDate || todayIst,
      effectiveToDate: effectiveToDate || undefined,
      status,
      revisionReason: revisionReason.trim(),
      createdByAdminId: actor.uid || 'ADMIN',
      createdByAdminName: actor.displayName || actor.email || 'Admin',
      createdAtIso: new Date().toISOString(),
      ...(product === 'GOLD'
        ? {
            appraiserCharge: {
              mode: appraiserMode,
              value: appraiserMode === 'NO_CHARGE' ? 0 : Number(appraiserVal) || 0,
              minCharge: appraiserMin !== '' ? Number(appraiserMin) : undefined,
              maxCharge: appraiserMax !== '' ? Number(appraiserMax) : undefined,
              policyNote: appraiserPolicyNote.trim() || undefined,
            },
            processingFee: baseFeeCfg,
            precloseCharge:
              precloseMode === 'INHERIT'
                ? undefined
                : {
                    mode: precloseMode,
                    value: precloseMode === 'WAIVED' ? 0 : Math.max(0, Number(precloseVal) || 0),
                    minCharge: precloseMin !== '' ? Math.max(0, Number(precloseMin)) : undefined,
                    maxCharge: precloseMax !== '' ? Math.max(0, Number(precloseMax)) : undefined,
                    waiverReason:
                      precloseMode === 'WAIVED'
                        ? precloseWaiverReason.trim() || undefined
                        : undefined,
                  },
          }
        : {
            businessCombinedFee: baseFeeCfg,
            businessInsurance: {
              arrangement: insArrangement,
              value: insArrangement === 'NOT_APPLICABLE' ? 0 : Number(insVal) || 0,
              coverageAmount: insCoverage !== '' ? Number(insCoverage) : undefined,
              actualConfirmedPremium: insConfirmed !== '' ? Number(insConfirmed) : undefined,
              insurerName: insurerName.trim() || undefined,
              policyReference: insPolicyRef.trim() || undefined,
              isMandatory: insMandatory,
              consentRequired: insConsentReq,
            },
          }),
    };

    return draft;
  };

  const previewResult = useMemo(() => {
    const rate = Number(annualInterestRate) || 0;
    const minT = Number(minTenure) || 1;
    if (!showPreview || rate <= 0) return null;
    const mockSlab: LoanRateSlab = {
      id: 'preview',
      slabFamilyId: 'preview',
      version: 1,
      product,
      slabName: slabName || 'Preview',
      minTenure: minT,
      maxTenure: Number(maxTenure) || minT,
      tenureUnit,
      repaymentFrequency: product === 'BUSINESS' ? repaymentFrequency : 'Monthly',
      annualInterestRate: rate,
      interestMethod,
      feeCollectionMethod,
      branchScopeMode: 'ALL',
      branchIds: [],
      effectiveFromDate: effectiveFromDate || todayIst,
      status: 'DRAFT',
      revisionReason: 'Preview',
      createdByAdminId: 'ADMIN',
      createdByAdminName: 'Admin',
      createdAtIso: new Date().toISOString(),
      ...(product === 'GOLD'
        ? {
            appraiserCharge: {
              mode: appraiserMode,
              value: appraiserMode === 'NO_CHARGE' ? 0 : Number(appraiserVal) || 0,
              minCharge: appraiserMin !== '' ? Number(appraiserMin) : undefined,
              maxCharge: appraiserMax !== '' ? Number(appraiserMax) : undefined,
            },
            processingFee: {
              mode: feeMode,
              value: feeMode === 'WAIVED' ? 0 : Number(feeVal) || 0,
              minCharge: feeMin !== '' ? Number(feeMin) : undefined,
              maxCharge: feeMax !== '' ? Number(feeMax) : undefined,
              taxPercent: Number(taxPercent) || 0,
            },
          }
        : {
            businessCombinedFee: {
              mode: feeMode,
              value: feeMode === 'WAIVED' ? 0 : Number(feeVal) || 0,
              minCharge: feeMin !== '' ? Number(feeMin) : undefined,
              maxCharge: feeMax !== '' ? Number(feeMax) : undefined,
              taxPercent: Number(taxPercent) || 0,
            },
            businessInsurance: {
              arrangement: insArrangement,
              value: insArrangement === 'NOT_APPLICABLE' ? 0 : Number(insVal) || 0,
              coverageAmount: insCoverage !== '' ? Number(insCoverage) : undefined,
              actualConfirmedPremium: insConfirmed !== '' ? Number(insConfirmed) : undefined,
            },
          }),
    };
    return calculateLoanPricingFromSlab({
      slab: mockSlab,
      principal: Number(previewPrincipal) || 50000,
      tenure: minT,
      tenureUnit,
      repaymentFrequency: product === 'BUSINESS' ? repaymentFrequency : 'Monthly',
    });
  }, [
    showPreview,
    annualInterestRate,
    minTenure,
    maxTenure,
    product,
    slabName,
    tenureUnit,
    repaymentFrequency,
    interestMethod,
    feeCollectionMethod,
    effectiveFromDate,
    todayIst,
    appraiserMode,
    appraiserVal,
    appraiserMin,
    appraiserMax,
    feeMode,
    feeVal,
    feeMin,
    feeMax,
    taxPercent,
    insArrangement,
    insVal,
    insCoverage,
    insConfirmed,
    previewPrincipal,
  ]);

  const executeSave = (targetStatus: RateSlabStatus) => {
    const candidate = buildCandidateSlab(targetStatus);
    if (!candidate) return;
    if ((targetStatus === 'ACTIVE' || targetStatus === 'SCHEDULED') && !pendingActionStatus) {
      setPendingActionStatus(targetStatus);
      return;
    }
    try {
      const saved = saveOrPublishRateSlab({
        slabInput: candidate,
        isRevisionOfSlabId: editingSlab?.id,
        actor,
      });
      onSaved(saved);
      setPendingActionStatus(null);
      onClose();
      addToast({
        type: 'success',
        title: `Rate Slab ${saved.status}`,
        message: `${saved.slabName} (v${saved.version}) saved cleanly.`,
      });
    } catch (err: any) {
      setPendingActionStatus(null);
      addToast({
        type: 'error',
        title: 'Configuration Rejected',
        message: err?.message || 'Unable to save rate slab.',
      });
    }
  };

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title={`${editingSlab ? 'Revise' : 'Configure'} ${product === 'GOLD' ? 'Gold Loan' : 'Business Loan'} Rate Slab & Fees`}
    >
      <div className="space-y-4 pt-1 max-h-[75vh] overflow-y-auto pr-1 text-xs">
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div className="sm:col-span-2">
            <label className="font-bold text-slate-700 block mb-1">Slab Name *</label>
            <input
              type="text"
              value={slabName}
              onChange={(e) => setSlabName(e.target.value)}
              placeholder={product === 'GOLD' ? 'e.g. Gold 6-12 Months Standard Scheme' : 'e.g. Daily Business 100 Days Scheme'}
              className="w-full px-3 py-2 rounded-xl border border-slate-200 font-medium"
            />
          </div>

          <div>
            <label className="font-bold text-slate-700 block mb-1">Min Tenure *</label>
            <input
              type="number"
              min={1}
              value={minTenure}
              onChange={(e) => setMinTenure(e.target.value)}
              placeholder="e.g. 1"
              className="w-full px-3 py-2 rounded-xl border border-slate-200 font-bold"
            />
          </div>

          <div>
            <label className="font-bold text-slate-700 block mb-1">Max Tenure *</label>
            <input
              type="number"
              min={1}
              value={maxTenure}
              onChange={(e) => setMaxTenure(e.target.value)}
              placeholder="e.g. 12"
              className="w-full px-3 py-2 rounded-xl border border-slate-200 font-bold"
            />
          </div>

          <div>
            <label className="font-bold text-slate-700 block mb-1">Tenure Unit *</label>
            <select
              value={tenureUnit}
              onChange={(e) => setTenureUnit(e.target.value as RateTenureUnit)}
              className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-white font-semibold"
            >
              <option value="Days">Days</option>
              {product === 'BUSINESS' && <option value="Weeks">Weeks</option>}
              <option value="Months">Months</option>
            </select>
          </div>

          {product === 'BUSINESS' && (
            <div>
              <label className="font-bold text-slate-700 block mb-1">Repayment Frequency *</label>
              <select
                value={repaymentFrequency}
                onChange={(e) => setRepaymentFrequency(e.target.value as RateRepaymentFrequency)}
                className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-white font-semibold"
              >
                <option value="Daily">Daily Repayment</option>
                <option value="Weekly">Weekly Repayment</option>
                <option value="15 Days">15 Days</option>
                <option value="Monthly">Monthly Repayment</option>
              </select>
            </div>
          )}

          <div>
            <label className="font-bold text-slate-700 block mb-1">Min Loan Amount (₹ Optional)</label>
            <input
              type="number"
              min={0}
              value={minLoanAmount}
              onChange={(e) => setMinLoanAmount(e.target.value)}
              placeholder="No minimum"
              className="w-full px-3 py-2 rounded-xl border border-slate-200"
            />
          </div>

          <div>
            <label className="font-bold text-slate-700 block mb-1">Max Loan Amount (₹ Optional)</label>
            <input
              type="number"
              min={0}
              value={maxLoanAmount}
              onChange={(e) => setMaxLoanAmount(e.target.value)}
              placeholder="No ceiling"
              className="w-full px-3 py-2 rounded-xl border border-slate-200"
            />
          </div>

          <div>
            <label className="font-bold text-slate-700 block mb-1">Annual Interest Rate (% p.a.) *</label>
            <input
              type="number"
              step="0.01"
              min="0.01"
              value={annualInterestRate}
              onChange={(e) => setAnnualInterestRate(e.target.value)}
              placeholder="Enter Admin rate (% p.a.)"
              className="w-full px-3 py-2 rounded-xl border border-slate-200 font-bold text-[#0B1F3A]"
            />
          </div>

          <div>
            <label className="font-bold text-slate-700 block mb-1">Interest Calculation Method *</label>
            <select
              value={interestMethod}
              onChange={(e) => setInterestMethod(e.target.value as RateInterestMethod)}
              className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-white font-semibold"
            >
              <option value="REDUCING_BALANCE">Reducing Balance Interest</option>
              <option value="FLAT">Flat Interest</option>
              {product === 'GOLD' && <option value="INTEREST_ONLY">Monthly Interest Servicing</option>}
            </select>
          </div>

          <div>
            <label className="font-bold text-slate-700 block mb-1">Fee Collection Method</label>
            <select
              value={feeCollectionMethod}
              onChange={(e) => setFeeCollectionMethod(e.target.value as FeeCollectionMethod)}
              className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-white font-semibold"
            >
              <option value="DEDUCTED_FROM_DISBURSEMENT">Deducted from Loan Disbursement</option>
              <option value="COLLECTED_SEPARATELY">Collected Separately</option>
              <option value="FINANCED">Financed into Loan Principal</option>
            </select>
          </div>

          <div>
            <label className="font-bold text-slate-700 block mb-1">Branch Applicability *</label>
            <select
              value={branchScopeMode}
              onChange={(e) => setBranchScopeMode(e.target.value as 'ALL' | 'SPECIFIC')}
              className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-white font-semibold"
            >
              <option value="ALL">Company-Wide Default (All Branches)</option>
              <option value="SPECIFIC">Specific Branch Override</option>
            </select>
          </div>

          {branchScopeMode === 'SPECIFIC' && (
            <div className="sm:col-span-2 p-3 rounded-xl bg-slate-50 border border-slate-200 space-y-1.5">
              <span className="font-bold text-[#0B1F3A] block text-[11px]">Select Authorized Branches</span>
              <div className="flex flex-wrap gap-2">
                {branches.map((b) => {
                  const checked = branchIds.includes(b.id);
                  return (
                    <label key={b.id} className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-white border border-slate-200 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={() =>
                          setBranchIds((prev) =>
                            checked ? prev.filter((id) => id !== b.id) : [...prev, b.id]
                          )
                        }
                      />
                      <span>{b.name} ({b.code})</span>
                    </label>
                  );
                })}
              </div>
            </div>
          )}

          <div>
            <label className="font-bold text-slate-700 block mb-1">Effective From Date *</label>
            <input
              type="date"
              value={effectiveFromDate}
              onChange={(e) => setEffectiveFromDate(e.target.value)}
              className="w-full px-3 py-2 rounded-xl border border-slate-200"
            />
          </div>

          <div>
            <label className="font-bold text-slate-700 block mb-1">Effective To Date (Optional)</label>
            <input
              type="date"
              value={effectiveToDate}
              onChange={(e) => setEffectiveToDate(e.target.value)}
              className="w-full px-3 py-2 rounded-xl border border-slate-200"
            />
          </div>
        </div>

        {/* GOLD SPECIFIC FEE SECTIONS */}
        {product === 'GOLD' && (
          <div className="space-y-3">
            <div className="p-3 rounded-xl bg-[#FAF8F3] border border-[#E6D5A7] space-y-2">
              <span className="font-bold text-[#0B1F3A] block">Appraiser Charges (Separate Field)</span>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                <select
                  value={appraiserMode}
                  onChange={(e) => setAppraiserMode(e.target.value as AppraiserChargeConfig['mode'])}
                  className="px-2 py-1.5 rounded-lg border border-slate-200 bg-white font-medium"
                >
                  <option value="FLAT">Flat Amount (₹)</option>
                  <option value="PERCENTAGE">% of Principal</option>
                  <option value="NO_CHARGE">Approved No-Charge</option>
                  <option value="APPROVED_POLICY">Approved Policy</option>
                </select>
                <input
                  type="number"
                  min={0}
                  step="0.01"
                  disabled={appraiserMode === 'NO_CHARGE'}
                  value={appraiserVal}
                  onChange={(e) => setAppraiserVal(e.target.value)}
                  placeholder={appraiserMode === 'PERCENTAGE' ? '% Value' : 'Amount (₹)'}
                  className="px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white"
                />
                <input
                  type="number"
                  min={0}
                  value={appraiserMin}
                  onChange={(e) => setAppraiserMin(e.target.value)}
                  placeholder="Min (₹)"
                  className="px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white"
                />
                <input
                  type="number"
                  min={0}
                  value={appraiserMax}
                  onChange={(e) => setAppraiserMax(e.target.value)}
                  placeholder="Max (₹)"
                  className="px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white"
                />
              </div>
              {appraiserMode === 'APPROVED_POLICY' && (
                <input
                  type="text"
                  value={appraiserPolicyNote}
                  onChange={(e) => setAppraiserPolicyNote(e.target.value)}
                  placeholder="Explicit approved appraiser policy reference"
                  className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white"
                />
              )}
            </div>

            <div className="p-3 rounded-xl bg-slate-50 border border-slate-200 space-y-2">
              <span className="font-bold text-[#0B1F3A] block">Processing Fee (Separate Field)</span>
              <div className="grid grid-cols-2 sm:grid-cols-5 gap-2">
                <select
                  value={feeMode}
                  onChange={(e) => setFeeMode(e.target.value as TaxableFeeConfig['mode'])}
                  className="px-2 py-1.5 rounded-lg border border-slate-200 bg-white font-medium"
                >
                  <option value="FLAT">Flat Amount (₹)</option>
                  <option value="PERCENTAGE">% of Principal</option>
                  <option value="WAIVED">Approved Waiver</option>
                </select>
                <input
                  type="number"
                  min={0}
                  step="0.01"
                  disabled={feeMode === 'WAIVED'}
                  value={feeVal}
                  onChange={(e) => setFeeVal(e.target.value)}
                  placeholder={feeMode === 'PERCENTAGE' ? '% Value' : 'Amount (₹)'}
                  className="px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white"
                />
                <input
                  type="number"
                  min={0}
                  value={feeMin}
                  onChange={(e) => setFeeMin(e.target.value)}
                  placeholder="Min Fee (₹)"
                  className="px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white"
                />
                <input
                  type="number"
                  min={0}
                  value={feeMax}
                  onChange={(e) => setFeeMax(e.target.value)}
                  placeholder="Max Fee (₹)"
                  className="px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white"
                />
                <input
                  type="number"
                  min={0}
                  step="0.1"
                  value={taxPercent}
                  onChange={(e) => setTaxPercent(e.target.value)}
                  placeholder="Tax % (e.g. 18)"
                  className="px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white"
                />
              </div>
              {feeMode === 'WAIVED' && (
                <input
                  type="text"
                  value={waiverReason}
                  onChange={(e) => setWaiverReason(e.target.value)}
                  placeholder="Approved processing fee waiver reason"
                  className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white"
                />
              )}
            </div>

            <div className="p-3 rounded-xl bg-amber-50/70 border border-amber-200/90 space-y-2">
              <span className="font-bold text-[#0B1F3A] block">
                Pre-Close Charges &amp; Waiver (Admin-Only Override)
              </span>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                <select
                  value={precloseMode}
                  onChange={(e) =>
                    setPrecloseMode(e.target.value as 'INHERIT' | PrecloseChargeConfig['mode'])
                  }
                  className="px-2 py-1.5 rounded-lg border border-slate-200 bg-white font-medium"
                >
                  <option value="INHERIT">Follow Pre-Close Policy</option>
                  <option value="PERCENTAGE">% of Principal</option>
                  <option value="FLAT">Flat Amount (₹)</option>
                  <option value="WAIVED">Waived (No Pre-Close Charge)</option>
                </select>
                <input
                  type="number"
                  min={0}
                  step="0.01"
                  disabled={precloseMode === 'INHERIT' || precloseMode === 'WAIVED'}
                  value={precloseMode === 'WAIVED' ? '0' : precloseVal}
                  onChange={(e) => setPrecloseVal(e.target.value)}
                  placeholder={precloseMode === 'FLAT' ? 'Amount (₹)' : '% (e.g. 1)'}
                  className="px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white disabled:bg-slate-100 disabled:text-slate-400"
                />
                <input
                  type="number"
                  min={0}
                  disabled={precloseMode === 'INHERIT' || precloseMode === 'WAIVED'}
                  value={precloseMin}
                  onChange={(e) => setPrecloseMin(e.target.value)}
                  placeholder="Min Charge (₹)"
                  className="px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white disabled:bg-slate-100 disabled:text-slate-400"
                />
                <input
                  type="number"
                  min={0}
                  disabled={precloseMode === 'INHERIT' || precloseMode === 'WAIVED'}
                  value={precloseMax}
                  onChange={(e) => setPrecloseMax(e.target.value)}
                  placeholder="Max Charge (₹)"
                  className="px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white disabled:bg-slate-100 disabled:text-slate-400"
                />
              </div>
              {precloseMode === 'WAIVED' && (
                <input
                  type="text"
                  value={precloseWaiverReason}
                  onChange={(e) => setPrecloseWaiverReason(e.target.value)}
                  placeholder="Admin waiver reason (optional, shown on redemption receipt)"
                  className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white"
                />
              )}
            </div>
          </div>
        )}

        {/* BUSINESS LOAN SPECIFIC SECTIONS */}
        {product === 'BUSINESS' && (
          <div className="space-y-3">
            <div className="p-3 rounded-xl bg-slate-50 border border-slate-200 space-y-2">
              <span className="font-bold text-[#0B1F3A] block">
                Processing &amp; Documentation Fee (Single Combined Customer Charge)
              </span>
              <div className="grid grid-cols-2 sm:grid-cols-5 gap-2">
                <select
                  value={feeMode}
                  onChange={(e) => setFeeMode(e.target.value as TaxableFeeConfig['mode'])}
                  className="px-2 py-1.5 rounded-lg border border-slate-200 bg-white font-medium"
                >
                  <option value="FLAT">Flat Amount (₹)</option>
                  <option value="PERCENTAGE">% of Principal</option>
                  <option value="WAIVED">Approved Waiver</option>
                </select>
                <input
                  type="number"
                  min={0}
                  step="0.01"
                  disabled={feeMode === 'WAIVED'}
                  value={feeVal}
                  onChange={(e) => setFeeVal(e.target.value)}
                  placeholder={feeMode === 'PERCENTAGE' ? '% Value' : 'Amount (₹)'}
                  className="px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white"
                />
                <input
                  type="number"
                  min={0}
                  value={feeMin}
                  onChange={(e) => setFeeMin(e.target.value)}
                  placeholder="Min (₹)"
                  className="px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white"
                />
                <input
                  type="number"
                  min={0}
                  value={feeMax}
                  onChange={(e) => setFeeMax(e.target.value)}
                  placeholder="Max (₹)"
                  className="px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white"
                />
                <input
                  type="number"
                  min={0}
                  step="0.1"
                  value={taxPercent}
                  onChange={(e) => setTaxPercent(e.target.value)}
                  placeholder="Tax %"
                  className="px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white"
                />
              </div>
              <div className="flex items-center gap-2 text-[11px] text-slate-600">
                <span>Internal Ledger Split (% Processing / Doc):</span>
                <input
                  type="number"
                  min={0}
                  max={100}
                  value={procSplitPct}
                  onChange={(e) => setProcSplitPct(e.target.value)}
                  className="w-16 px-2 py-1 rounded border border-slate-200 bg-white font-bold"
                />
                <span>% / {Math.max(0, 100 - (Number(procSplitPct) || 0))}%</span>
              </div>
            </div>

            <div className="p-3 rounded-xl bg-[#FAF8F3] border border-[#E6D5A7] space-y-2">
              <span className="font-bold text-[#0B1F3A] block">
                Insurance Charge (Completely Separate from Processing &amp; Documentation Fee)
              </span>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                <select
                  value={insArrangement}
                  onChange={(e) => setInsArrangement(e.target.value as BusinessInsuranceConfig['arrangement'])}
                  className="px-2 py-1.5 rounded-lg border border-slate-200 bg-white font-medium"
                >
                  <option value="NOT_APPLICABLE">Not Applicable</option>
                  <option value="FIXED_PREMIUM">Fixed Premium (₹)</option>
                  <option value="PERCENTAGE_BASED">Percentage-Based (%)</option>
                  <option value="COVERAGE_BASED">Coverage-Based (%)</option>
                  <option value="ACTUAL_INSURER_CONFIRMED">Actual Insurer-Confirmed Premium</option>
                </select>
                <input
                  type="number"
                  min={0}
                  step="0.01"
                  disabled={insArrangement === 'NOT_APPLICABLE'}
                  value={insVal}
                  onChange={(e) => setInsVal(e.target.value)}
                  placeholder="Premium / %"
                  className="px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white"
                />
                {insArrangement === 'COVERAGE_BASED' ? (
                  <input
                    type="number"
                    min={0}
                    value={insCoverage}
                    onChange={(e) => setInsCoverage(e.target.value)}
                    placeholder="Coverage Amount (₹)"
                    className="px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white"
                  />
                ) : insArrangement === 'ACTUAL_INSURER_CONFIRMED' ? (
                  <input
                    type="number"
                    min={0}
                    value={insConfirmed}
                    onChange={(e) => setInsConfirmed(e.target.value)}
                    placeholder="Insurer Confirmed Premium (₹)"
                    className="px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white"
                  />
                ) : (
                  <input
                    type="text"
                    value={insurerName}
                    onChange={(e) => setInsurerName(e.target.value)}
                    placeholder="Insurer Name (Optional)"
                    className="px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white"
                  />
                )}
              </div>
              {insArrangement !== 'NOT_APPLICABLE' && (
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 items-center">
                  <input
                    type="text"
                    value={insPolicyRef}
                    onChange={(e) => setInsPolicyRef(e.target.value)}
                    placeholder="Policy Ref / Plan Code"
                    className="px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white"
                  />
                  <label className="inline-flex items-center gap-1.5 text-[11px] font-medium">
                    <input type="checkbox" checked={insMandatory} onChange={(e) => setInsMandatory(e.target.checked)} />
                    <span>Approved Product Mandatory</span>
                  </label>
                  <label className="inline-flex items-center gap-1.5 text-[11px] font-medium">
                    <input type="checkbox" checked={insConsentReq} onChange={(e) => setInsConsentReq(e.target.checked)} />
                    <span>Customer Disclosure / Consent Required</span>
                  </label>
                </div>
              )}
            </div>
          </div>
        )}

        <div>
          <label className="font-bold text-slate-700 block mb-1">Revision Reason *</label>
          <input
            type="text"
            value={revisionReason}
            onChange={(e) => setRevisionReason(e.target.value)}
            placeholder="Mandatory audit reason for configuration or revision"
            className="w-full px-3 py-2 rounded-xl border border-slate-200 font-medium"
          />
        </div>

        {/* Inline Live Calculation Preview */}
        {showPreview && previewResult && (
          <div className="p-3 rounded-xl bg-slate-900 text-white space-y-1.5">
            <div className="flex items-center justify-between border-b border-white/15 pb-1.5">
              <span className="font-bold text-[#F5D061] flex items-center gap-1.5">
                <Calculator size={13} /> Estimated Form Preview
              </span>
              <div className="flex items-center gap-1.5">
                <span>Sample Principal ₹</span>
                <input
                  type="number"
                  value={previewPrincipal}
                  onChange={(e) => setPreviewPrincipal(e.target.value)}
                  className="w-24 px-2 py-0.5 rounded bg-white/10 border border-white/20 text-white font-mono text-right"
                />
              </div>
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-[11px]">
              <div>Rate: <strong>{previewResult.annualInterestRate}% p.a.</strong></div>
              <div>Total Charges: <strong>₹{previewResult.totalCharges.toLocaleString('en-IN')}</strong></div>
              <div>Net Disbursed: <strong>₹{previewResult.netDisbursement.toLocaleString('en-IN')}</strong></div>
              <div>Installment: <strong>₹{previewResult.installmentAmount.toLocaleString('en-IN')}</strong></div>
            </div>
          </div>
        )}

        {/* Confirmation Summary (Old vs New) before Publishing */}
        {pendingActionStatus && (
          <div className="p-3.5 rounded-xl bg-amber-50 border border-amber-300 space-y-2">
            <div className="flex items-center gap-1.5 font-bold text-[#0B1F3A]">
              <ShieldCheck size={14} className="text-[#9A7209]" />
              <span>Confirm {pendingActionStatus === 'SCHEDULED' ? 'Scheduled Activation' : 'Rate Publication'} (Old vs New)</span>
            </div>
            <div className="grid grid-cols-2 gap-2 text-[11px]">
              <div className="p-2 rounded-lg bg-white border border-amber-200">
                <strong className="block text-slate-500">Previous Configuration</strong>
                <span>{editingSlab ? `${editingSlab.annualInterestRate}% p.a. (${editingSlab.slabName})` : 'New Rate Slab'}</span>
              </div>
              <div className="p-2 rounded-lg bg-white border border-emerald-200">
                <strong className="block text-emerald-700">New Configuration</strong>
                <span>{annualInterestRate}% p.a. ({slabName}) • Effective {effectiveFromDate}</span>
              </div>
            </div>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setPendingActionStatus(null)}
                className="px-3 py-1 rounded-lg bg-white border border-slate-200 text-slate-600 font-semibold"
              >
                Edit Again
              </button>
              <Button onClick={() => executeSave(pendingActionStatus)}>
                Confirm &amp; {pendingActionStatus === 'SCHEDULED' ? 'Schedule' : 'Publish'}
              </Button>
            </div>
          </div>
        )}

        <div className="flex flex-wrap items-center justify-between gap-2 pt-3 border-t border-slate-200">
          <button
            type="button"
            onClick={() => setShowPreview((p) => !p)}
            className="px-3 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-[#0B1F3A] font-bold inline-flex items-center gap-1.5 cursor-pointer"
          >
            <Calculator size={13} />
            <span>Preview Calculation</span>
          </button>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              className="px-3 py-2 rounded-xl text-slate-600 hover:bg-slate-100 font-bold cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={() => executeSave('DRAFT')}
              className="px-3 py-2 rounded-xl bg-white border border-slate-300 hover:bg-slate-50 text-[#0B1F3A] font-bold cursor-pointer"
            >
              Save Draft
            </button>
            <button
              type="button"
              onClick={() => executeSave('SCHEDULED')}
              className="px-3 py-2 rounded-xl bg-blue-50 border border-blue-200 hover:bg-blue-100 text-blue-900 font-bold inline-flex items-center gap-1 cursor-pointer"
            >
              <Clock size={12} />
              <span>Schedule Activation</span>
            </button>
            <Button onClick={() => executeSave('ACTIVE')}>
              <CheckCircle2 size={13} className="mr-1 inline" />
              Publish Rate Slab
            </Button>
          </div>
        </div>
      </div>
    </Modal>
  );
};
