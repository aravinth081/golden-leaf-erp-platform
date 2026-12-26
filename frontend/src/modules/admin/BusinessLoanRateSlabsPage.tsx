// ──────────────────────────────────────────────────
// Golden Leaf Finance — Admin Business Loan Interest Slabs & Fee Matrix
// Exclusive Admin Authority • Combined Processing & Documentation Fee
// Separate Insurance Charge • Daily / Weekly / 15 Days / Monthly Cycles
// ──────────────────────────────────────────────────

import React, { useMemo, useState } from 'react';
import {
  Archive,
  Calculator,
  Edit2,
  Percent,
  Plus,
  RotateCcw,
  Shield,
  ShieldCheck,
} from 'lucide-react';
import { Modal, Button } from '../../components/ui';
import { getStoredBranches } from '../../services/branchService';
import {
  calculateLoanPricingFromSlab,
  changeLoanRateSlabStatus,
  getApprovedBaselineForProduct,
  getCurrentISTDateKey,
  getLoanRateSlabs,
  isAuthorizedRateAdminRole,
  NO_AUTHORIZED_SLAB_ERROR,
  resolveActiveRateSlab,
  restoreApprovedBaselineForProduct,
  saveApprovedBaselineForProduct,
  type LoanRateSlab,
  type RateConfigActorContext,
  type RateRepaymentFrequency,
  type RateTenureUnit,
} from '../../services/loanRateConfigService';
import { useAuthStore, useUIStore } from '../../store';
import { LoanRateSlabFormModal } from './components/LoanRateSlabFormModal';

export const BusinessLoanRateSlabsPage: React.FC = () => {
  const user = useAuthStore((s) => s.user);
  const { addToast } = useUIStore();
  const role = String(user?.customClaims?.role || (user as any)?.role || '').toLowerCase();
  const isAuthorized = isAuthorizedRateAdminRole(role);
  const actor: RateConfigActorContext = {
    uid: user?.uid || 'ADMIN',
    role,
    email: user?.email,
    displayName: user?.displayName,
  };

  const branches = useMemo(() => getStoredBranches(), []);
  const [slabs, setSlabs] = useState<LoanRateSlab[]>(() => getLoanRateSlabs('BUSINESS'));
  const [scopeFilter, setScopeFilter] = useState<string>('ALL');
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingSlab, setEditingSlab] = useState<LoanRateSlab | null>(null);
  const [isResetOpen, setIsResetOpen] = useState(false);
  const [resetReason, setResetReason] = useState('Restore Admin-approved Business Loan baseline');

  // Live Registration Preview inputs
  const [previewPrincipal, setPreviewPrincipal] = useState<string>('50000');
  const [previewTenure, setPreviewTenure] = useState<string>('100');
  const [previewUnit, setPreviewUnit] = useState<RateTenureUnit>('Days');
  const [previewFrequency, setPreviewFrequency] = useState<RateRepaymentFrequency>('Daily');
  const [previewBranchId, setPreviewBranchId] = useState<string>(branches[0]?.id || 'BR-01');
  const [previewInsuranceConsent, setPreviewInsuranceConsent] = useState<boolean>(true);

  const refreshSlabs = () => setSlabs(getLoanRateSlabs('BUSINESS'));

  const visibleSlabs = useMemo(() => {
    if (scopeFilter === 'ALL') return slabs;
    return slabs.filter((s) => s.branchScopeMode === 'ALL' || s.branchIds.includes(scopeFilter));
  }, [slabs, scopeFilter]);

  const previewMatch = useMemo(() => {
    const P = Number(previewPrincipal) || 0;
    const T = Number(previewTenure) || 0;
    const slab = resolveActiveRateSlab({
      product: 'BUSINESS',
      tenure: T,
      tenureUnit: previewUnit,
      principal: P,
      repaymentFrequency: previewFrequency,
      branchId: previewBranchId,
    });
    if (!slab) return null;
    return calculateLoanPricingFromSlab({
      slab,
      principal: P,
      tenure: T,
      tenureUnit: previewUnit,
      repaymentFrequency: previewFrequency,
      insuranceConsentGiven: previewInsuranceConsent,
    });
  }, [previewPrincipal, previewTenure, previewUnit, previewFrequency, previewBranchId, previewInsuranceConsent, slabs]);

  if (!isAuthorized) {
    return (
      <div className="py-20 text-center max-w-lg mx-auto">
        <div className="w-16 h-16 rounded-full bg-red-50 text-red-500 flex items-center justify-center mx-auto mb-4">
          <Shield size={32} />
        </div>
        <h3 className="text-lg font-bold text-[#0B1F3A]">Access Restricted — Admin Authority Only</h3>
        <p className="text-sm text-gray-500 mt-2">
          Only authorized Admin users can configure or modify interest rates and loan charges. Applicable rates and fees are automatically applied during loan registration.
        </p>
      </div>
    );
  }

  const handleToggleStatus = (slab: LoanRateSlab) => {
    try {
      const nextStatus = slab.status === 'ACTIVE' ? 'INACTIVE' : 'ACTIVE';
      changeLoanRateSlabStatus({
        slabId: slab.id,
        status: nextStatus,
        revisionReason: `Admin toggled status to ${nextStatus}`,
        actor,
      });
      refreshSlabs();
      addToast({ type: 'info', title: 'Slab Updated', message: `${slab.slabName} is now ${nextStatus}.` });
    } catch (err: any) {
      addToast({ type: 'error', title: 'Status Update Failed', message: err?.message });
    }
  };

  const handleArchive = (slab: LoanRateSlab) => {
    try {
      changeLoanRateSlabStatus({
        slabId: slab.id,
        status: 'ARCHIVED',
        revisionReason: 'Archived obsolete Business Loan slab by Admin',
        actor,
      });
      refreshSlabs();
      addToast({ type: 'info', title: 'Slab Archived', message: `${slab.slabName} archived safely.` });
    } catch (err: any) {
      addToast({ type: 'error', title: 'Archive Failed', message: err?.message });
    }
  };

  const handleSaveBaseline = () => {
    try {
      const saved = saveApprovedBaselineForProduct('BUSINESS', actor);
      addToast({
        type: 'success',
        title: 'Baseline Stored',
        message: `Stored ${saved.length} Admin-approved Business Loan slabs as official restore baseline.`,
      });
    } catch (err: any) {
      addToast({ type: 'error', title: 'Cannot Save Baseline', message: err?.message });
    }
  };

  const handleConfirmReset = () => {
    try {
      restoreApprovedBaselineForProduct({
        product: 'BUSINESS',
        effectiveFromDate: getCurrentISTDateKey(),
        revisionReason: resetReason,
        actor,
      });
      refreshSlabs();
      setIsResetOpen(false);
      addToast({ type: 'success', title: 'Defaults Restored', message: 'Restored stored approved Business Loan baseline.' });
    } catch (err: any) {
      addToast({ type: 'error', title: 'Reset Unavailable', message: err?.message });
    }
  };

  const baselineSlabs = getApprovedBaselineForProduct('BUSINESS');

  return (
    <div className="w-full space-y-6 pb-16 animate-fade-in">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-center gap-3.5">
          <div className="w-11 h-11 rounded-2xl bg-[#0B1F3A] border border-[#D4AF37]/40 flex items-center justify-center text-[#D4AF37] shadow-sm shrink-0">
            <Percent size={20} />
          </div>
          <div>
            <h1 className="text-2xl font-display font-bold text-[#0B1F3A] tracking-tight">
              Business Loan Interest Slabs &amp; Fee Matrix
            </h1>
            <p className="text-xs text-slate-500 mt-0.5">
              Configure manual Business Loan slabs, Combined Processing &amp; Documentation Fee, and separate Insurance Charge
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <select
            value={scopeFilter}
            onChange={(e) => setScopeFilter(e.target.value)}
            className="h-9 px-3 rounded-xl bg-white border border-slate-200 text-xs font-semibold text-[#0B1F3A]"
          >
            <option value="ALL">All Branches</option>
            {branches.map((b) => (
              <option key={b.id} value={b.id}>{b.name} ({b.code})</option>
            ))}
          </select>
          <button
            type="button"
            onClick={handleSaveBaseline}
            className="h-9 px-3 rounded-xl bg-white border border-slate-200 hover:bg-slate-50 text-[#0B1F3A] text-xs font-semibold cursor-pointer"
          >
            Save Approved Baseline
          </button>
          <button
            type="button"
            onClick={() => setIsResetOpen(true)}
            className="h-9 px-3 rounded-xl bg-white border border-slate-200 hover:bg-slate-50 text-slate-700 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
          >
            <RotateCcw size={13} />
            <span>Reset Defaults</span>
          </button>
          <button
            type="button"
            onClick={() => {
              setEditingSlab(null);
              setIsModalOpen(true);
            }}
            className="h-9 px-4 rounded-xl bg-gradient-to-b from-[#E5C158] to-[#C9A227] hover:from-[#ECCB69] hover:to-[#D4AF37] text-[#0B1F3A] text-xs font-bold inline-flex items-center gap-1.5 shadow-sm cursor-pointer"
          >
            <Plus size={15} strokeWidth={2.5} />
            <span>Add Rate Slab</span>
          </button>
        </div>
      </div>

      {/* Authority Banner */}
      <div className="bg-gradient-to-r from-[#0B1F3A] via-[#12294A] to-[#19355E] border border-[#D4AF37]/30 px-5 py-3.5 rounded-2xl text-white shadow-sm flex items-center justify-between flex-wrap gap-4">
        <div className="flex items-center gap-3.5">
          <div className="w-10 h-10 rounded-xl bg-[#D4AF37]/15 border border-[#D4AF37]/40 flex items-center justify-center text-[#F5D061] shrink-0">
            <ShieldCheck size={20} />
          </div>
          <div>
            <h4 className="text-sm font-bold text-white flex items-center gap-2 flex-wrap">
              <span>Admin-Only Business Loan Rate &amp; Charge Authority</span>
              <span className="text-[10px] font-semibold px-2 py-0.5 rounded-full bg-emerald-500/20 text-emerald-300 border border-emerald-400/30">
                Frequency != Rate Mode
              </span>
            </h4>
            <p className="text-xs text-slate-300 mt-0.5">
              Only authorized Admin users can configure rates and fees. Daily installment frequency applies annualized APR correctly and never treats installment cycle as daily interest.
            </p>
          </div>
        </div>
      </div>

      {/* Business Loan Table */}
      <div className="bg-white rounded-2xl border border-slate-200/90 shadow-sm overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-100 flex items-center justify-between gap-3">
          <div>
            <h3 className="font-display font-semibold text-sm text-[#0B1F3A]">Configured Business Loan Slabs</h3>
            <p className="text-xs text-slate-500 mt-0.5">
              Auto-matches Repayment Frequency, Tenure, Amount Range &amp; Branch during origination
            </p>
          </div>
          <span className="px-3 py-1 rounded-full bg-[#FAF8F3] border border-[#E6D5A7] text-[#8C6808] font-bold text-[11px]">
            {visibleSlabs.length} Slabs
          </span>
        </div>

        <div className="overflow-x-auto custom-scrollbar">
          <table className="w-full text-left text-xs border-collapse min-w-[980px]">
            <thead className="bg-[#FAF8F3] border-b border-slate-200 text-[10.5px] font-bold text-[#7A5A0B] uppercase tracking-wider">
              <tr>
                <th className="py-3 px-4">Tenure Range</th>
                <th className="py-3 px-3">Repayment Frequency</th>
                <th className="py-3 px-3">Annual Interest Rate</th>
                <th className="py-3 px-3">Method</th>
                <th className="py-3 px-3">Processing &amp; Documentation Fee</th>
                <th className="py-3 px-3">Insurance Charge</th>
                <th className="py-3 px-3">Branch Scope</th>
                <th className="py-3 px-3">Effective Date</th>
                <th className="py-3 px-3 text-center">Status</th>
                <th className="py-3 px-4 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {visibleSlabs.length === 0 ? (
                <tr>
                  <td colSpan={10} className="py-10 px-6 text-center text-slate-500 text-xs">
                    No Business Loan rate slabs configured yet. Click <strong>Add Rate Slab</strong> to configure manually.
                  </td>
                </tr>
              ) : (
                visibleSlabs.map((slab) => (
                  <tr key={slab.id} className="hover:bg-[#FFFDF7]">
                    <td className="py-3 px-4">
                      <span className="font-semibold text-[#0B1F3A] block">{slab.slabName}</span>
                      <span className="text-[11px] text-slate-500">
                        {slab.minTenure} – {slab.maxTenure} {slab.tenureUnit} (v{slab.version})
                      </span>
                    </td>
                    <td className="py-3 px-3 font-semibold text-[#0B1F3A]">{slab.repaymentFrequency || 'Daily'}</td>
                    <td className="py-3 px-3 font-bold text-[#8C6808]">{slab.annualInterestRate}% p.a.</td>
                    <td className="py-3 px-3 text-slate-600">{slab.interestMethod.replace(/_/g, ' ')}</td>
                    <td className="py-3 px-3 font-semibold">
                      {slab.businessCombinedFee?.mode === 'WAIVED'
                        ? 'Waived'
                        : slab.businessCombinedFee?.mode === 'PERCENTAGE'
                          ? `${slab.businessCombinedFee.value}%${slab.businessCombinedFee.taxPercent ? ` + ${slab.businessCombinedFee.taxPercent}% tax` : ''}`
                          : `₹${slab.businessCombinedFee?.value || 0}${slab.businessCombinedFee?.taxPercent ? ` + ${slab.businessCombinedFee.taxPercent}% tax` : ''}`}
                    </td>
                    <td className="py-3 px-3 font-semibold">
                      {slab.businessInsurance?.arrangement === 'NOT_APPLICABLE'
                        ? 'Not Applicable'
                        : `${slab.businessInsurance?.arrangement.replace(/_/g, ' ')} (${slab.businessInsurance?.value || 0})`}
                    </td>
                    <td className="py-3 px-3">
                      {slab.branchScopeMode === 'ALL' ? 'All Branches' : `${slab.branchIds.length} Branch(es)`}
                    </td>
                    <td className="py-3 px-3 font-mono text-[11px]">{slab.effectiveFromDate}</td>
                    <td className="py-3 px-3 text-center">
                      <button
                        type="button"
                        onClick={() => handleToggleStatus(slab)}
                        className={`px-2.5 py-0.5 rounded-full text-[10.5px] font-bold border cursor-pointer ${
                          slab.status === 'ACTIVE'
                            ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                            : 'bg-slate-100 text-slate-600 border-slate-200'
                        }`}
                      >
                        {slab.status}
                      </button>
                    </td>
                    <td className="py-3 px-4 text-right whitespace-nowrap">
                      <div className="inline-flex gap-1.5">
                        <button
                          type="button"
                          onClick={() => {
                            setEditingSlab(slab);
                            setIsModalOpen(true);
                          }}
                          className="p-1.5 rounded-lg bg-slate-50 border border-slate-200 hover:border-[#D4AF37] text-slate-600 cursor-pointer"
                          title="Revise Slab"
                        >
                          <Edit2 size={13} />
                        </button>
                        <button
                          type="button"
                          onClick={() => handleArchive(slab)}
                          className="p-1.5 rounded-lg bg-slate-50 border border-slate-200 hover:border-rose-300 text-slate-500 hover:text-rose-700 cursor-pointer"
                          title="Archive Slab"
                        >
                          <Archive size={13} />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Live Registration Preview */}
      <div className="bg-white rounded-2xl border border-slate-200/90 shadow-sm p-6 space-y-4">
        <div className="flex items-center justify-between flex-wrap gap-3 border-b border-slate-100 pb-3">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-xl bg-[#FAF8F3] border border-[#E6D5A7] text-[#9A7209] flex items-center justify-center">
              <Calculator size={16} />
            </div>
            <div>
              <h3 className="font-display font-semibold text-sm text-[#0B1F3A]">
                Live Registration Preview (Estimated Preview · Shared Calculation Engine)
              </h3>
              <p className="text-[11px] text-slate-500">Test Daily / Weekly / 15 Days / Monthly installments &amp; charges</p>
            </div>
          </div>
          <label className="inline-flex items-center gap-2 text-xs font-semibold text-slate-700">
            <input
              type="checkbox"
              checked={previewInsuranceConsent}
              onChange={(e) => setPreviewInsuranceConsent(e.target.checked)}
            />
            <span>Customer Insurance Consent Disclosure Accepted</span>
          </label>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-5 gap-3 text-xs">
          <div>
            <label className="font-bold text-slate-600 block mb-1">Loan Principal (₹)</label>
            <input
              type="number"
              value={previewPrincipal}
              onChange={(e) => setPreviewPrincipal(e.target.value)}
              className="w-full px-3 py-2 rounded-xl border border-slate-200 font-bold"
            />
          </div>
          <div>
            <label className="font-bold text-slate-600 block mb-1">Repayment Frequency</label>
            <select
              value={previewFrequency}
              onChange={(e) => {
                const f = e.target.value as RateRepaymentFrequency;
                setPreviewFrequency(f);
                setPreviewUnit(f === 'Daily' ? 'Days' : f === 'Weekly' ? 'Weeks' : 'Months');
              }}
              className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-white font-semibold"
            >
              <option value="Daily">Daily</option>
              <option value="Weekly">Weekly</option>
              <option value="15 Days">15 Days</option>
              <option value="Monthly">Monthly</option>
            </select>
          </div>
          <div>
            <label className="font-bold text-slate-600 block mb-1">Loan Tenure</label>
            <input
              type="number"
              value={previewTenure}
              onChange={(e) => setPreviewTenure(e.target.value)}
              className="w-full px-3 py-2 rounded-xl border border-slate-200 font-bold"
            />
          </div>
          <div>
            <label className="font-bold text-slate-600 block mb-1">Tenure Unit</label>
            <select
              value={previewUnit}
              onChange={(e) => setPreviewUnit(e.target.value as RateTenureUnit)}
              className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-white font-semibold"
            >
              <option value="Days">Days</option>
              <option value="Weeks">Weeks</option>
              <option value="Months">Months</option>
            </select>
          </div>
          <div>
            <label className="font-bold text-slate-600 block mb-1">Target Branch</label>
            <select
              value={previewBranchId}
              onChange={(e) => setPreviewBranchId(e.target.value)}
              className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-white font-semibold"
            >
              {branches.map((b) => (
                <option key={b.id} value={b.id}>{b.name} ({b.code})</option>
              ))}
            </select>
          </div>
        </div>

        {previewMatch ? (
          <div className="grid grid-cols-2 sm:grid-cols-5 gap-3 p-4 rounded-xl bg-slate-50 border border-slate-200 text-xs">
            <div><span className="text-slate-500 block">Applied Annual Rate</span><strong className="text-[#0B1F3A]">{previewMatch.annualInterestRate}% p.a. ({previewMatch.interestMethod})</strong></div>
            <div><span className="text-slate-500 block">Estimated Interest</span><strong>₹{previewMatch.estimatedInterestAmount.toLocaleString('en-IN')}</strong></div>
            <div><span className="text-slate-500 block">Processing &amp; Documentation Fee</span><strong>₹{previewMatch.processingAndDocFee.toLocaleString('en-IN')}</strong></div>
            <div><span className="text-slate-500 block">Insurance Charge</span><strong>₹{previewMatch.insuranceCharge.toLocaleString('en-IN')}</strong></div>
            <div><span className="text-slate-500 block">Applicable Taxes</span><strong>₹{previewMatch.applicableTaxes.toLocaleString('en-IN')}</strong></div>
            <div><span className="text-slate-500 block">Total Charges</span><strong>₹{previewMatch.totalCharges.toLocaleString('en-IN')}</strong></div>
            <div><span className="text-slate-500 block">Net Disbursement</span><strong className="text-emerald-700">₹{previewMatch.netDisbursement.toLocaleString('en-IN')}</strong></div>
            <div><span className="text-slate-500 block">Installment ({previewMatch.repaymentFrequency})</span><strong>₹{previewMatch.installmentAmount.toLocaleString('en-IN')}</strong></div>
            <div><span className="text-slate-500 block">Total Amount Payable</span><strong>₹{previewMatch.totalAmountPayable.toLocaleString('en-IN')}</strong></div>
            <div><span className="text-slate-500 block">Effective Annual Cost</span><strong>{previewMatch.effectiveAnnualizedCostPercent}% p.a.</strong></div>
          </div>
        ) : (
          <div className="p-4 rounded-xl bg-amber-50 border border-amber-200 text-amber-900 text-xs font-semibold">
            {NO_AUTHORIZED_SLAB_ERROR}
          </div>
        )}
      </div>

      {isModalOpen && (
        <LoanRateSlabFormModal
          isOpen={isModalOpen}
          onClose={() => setIsModalOpen(false)}
          product="BUSINESS"
          editingSlab={editingSlab}
          actor={actor}
          onSaved={refreshSlabs}
        />
      )}

      <Modal
        isOpen={isResetOpen}
        onClose={() => setIsResetOpen(false)}
        title="Confirm Restore Approved Business Loan Defaults"
      >
        <div className="space-y-3 pt-2 text-xs">
          {baselineSlabs.length === 0 ? (
            <p className="text-rose-700 font-semibold">
              No explicitly Admin-approved baseline has been saved yet for Business Loans. Configure slabs and click &quot;Save Approved Baseline&quot; first.
            </p>
          ) : (
            <>
              <div className="p-3 rounded-xl bg-slate-50 border border-slate-200">
                <span className="font-bold block mb-1">Proposed Stored Baseline ({baselineSlabs.length} Slabs)</span>
                {baselineSlabs.map((b) => (
                  <div key={b.id} className="flex justify-between py-0.5">
                    <span>{b.slabName} ({b.repaymentFrequency})</span>
                    <strong>{b.annualInterestRate}% p.a.</strong>
                  </div>
                ))}
              </div>
              <input
                type="text"
                value={resetReason}
                onChange={(e) => setResetReason(e.target.value)}
                className="w-full px-3 py-2 rounded-xl border border-slate-200"
              />
            </>
          )}
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setIsResetOpen(false)} className="px-4 py-2 rounded-xl text-slate-600 font-bold">
              Cancel
            </button>
            {baselineSlabs.length > 0 && <Button onClick={handleConfirmReset}>Confirm Restore</Button>}
          </div>
        </div>
      </Modal>
    </div>
  );
};

export default BusinessLoanRateSlabsPage;
