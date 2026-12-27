// ──────────────────────────────────────────────────
// Golden Leaf Finance — Admin Gold Loan Interest Slabs & Fee Matrix
// Exclusive Admin Authority • Manual Rate Slabs • Separate Appraiser & Processing Fees
// Live Registration Preview with Shared Exact Calculation Engine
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
  computeGoldPrecloseCharge,
  formatPrecloseConfigLabel,
  getApprovedBaselineForProduct,
  getCurrentISTDateKey,
  getGoldPreclosePolicy,
  getLoanRateSlabs,
  isAuthorizedRateAdminRole,
  NO_AUTHORIZED_SLAB_ERROR,
  resolveActiveRateSlab,
  restoreApprovedBaselineForProduct,
  saveApprovedBaselineForProduct,
  saveGoldPreclosePolicy,
  type LoanRateSlab,
  type PrecloseChargeConfig,
  type RateConfigActorContext,
  type RateTenureUnit,
} from '../../services/loanRateConfigService';
import { useAuthStore, useUIStore } from '../../store';
import { LoanRateSlabFormModal } from './components/LoanRateSlabFormModal';

export const GoldLoanRateSlabsPage: React.FC = () => {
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
  const [slabs, setSlabs] = useState<LoanRateSlab[]>(() => getLoanRateSlabs('GOLD'));
  const [scopeFilter, setScopeFilter] = useState<string>('ALL');
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingSlab, setEditingSlab] = useState<LoanRateSlab | null>(null);
  const [isResetOpen, setIsResetOpen] = useState(false);
  const [resetReason, setResetReason] = useState('Restore Admin-approved Gold Loan baseline');

  // Admin-Only Pre-Close Charge & Waiver Policy
  const [preclosePolicy, setPreclosePolicy] = useState<PrecloseChargeConfig>(() => getGoldPreclosePolicy());
  const [precloseMode, setPrecloseMode] = useState<PrecloseChargeConfig['mode']>(() => preclosePolicy.mode);
  const [precloseValue, setPrecloseValue] = useState<string>(() =>
    preclosePolicy.mode === 'WAIVED' ? '0' : String(preclosePolicy.value)
  );
  const [precloseReason, setPrecloseReason] = useState<string>(() => preclosePolicy.waiverReason || '');
  const [applyToSlabs, setApplyToSlabs] = useState<boolean>(false);

  // Live Registration Preview inputs
  const [previewPrincipal, setPreviewPrincipal] = useState<string>('100000');
  const [previewTenure, setPreviewTenure] = useState<string>('12');
  const [previewUnit, setPreviewUnit] = useState<RateTenureUnit>('Months');
  const [previewBranchId, setPreviewBranchId] = useState<string>(branches[0]?.id || 'BR-01');

  const refreshSlabs = () => setSlabs(getLoanRateSlabs('GOLD'));

  const visibleSlabs = useMemo(() => {
    if (scopeFilter === 'ALL') return slabs;
    return slabs.filter(
      (s) => s.branchScopeMode === 'ALL' || s.branchIds.includes(scopeFilter)
    );
  }, [slabs, scopeFilter]);

  const previewMatch = useMemo(() => {
    const P = Number(previewPrincipal) || 0;
    const T = Number(previewTenure) || 0;
    const slab = resolveActiveRateSlab({
      product: 'GOLD',
      tenure: T,
      tenureUnit: previewUnit,
      principal: P,
      branchId: previewBranchId,
    });
    if (!slab) return null;
    return calculateLoanPricingFromSlab({
      slab,
      principal: P,
      tenure: T,
      tenureUnit: previewUnit,
    });
  }, [previewPrincipal, previewTenure, previewUnit, previewBranchId, slabs]);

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
        revisionReason: 'Archived obsolete Gold Loan slab by Admin',
        actor,
      });
      refreshSlabs();
      addToast({ type: 'info', title: 'Slab Archived', message: `${slab.slabName} archived safely (historical loans unaffected).` });
    } catch (err: any) {
      addToast({ type: 'error', title: 'Archive Failed', message: err?.message });
    }
  };

  const handleSaveBaseline = () => {
    try {
      const saved = saveApprovedBaselineForProduct('GOLD', actor);
      addToast({
        type: 'success',
        title: 'Baseline Stored',
        message: `Stored ${saved.length} Admin-approved Gold Loan slabs as official restore baseline.`,
      });
    } catch (err: any) {
      addToast({ type: 'error', title: 'Cannot Save Baseline', message: err?.message });
    }
  };

  const handleConfirmReset = () => {
    try {
      restoreApprovedBaselineForProduct({
        product: 'GOLD',
        effectiveFromDate: getCurrentISTDateKey(),
        revisionReason: resetReason,
        actor,
      });
      refreshSlabs();
      setIsResetOpen(false);
      addToast({ type: 'success', title: 'Defaults Restored', message: 'Restored stored approved Gold Loan baseline.' });
    } catch (err: any) {
      addToast({ type: 'error', title: 'Reset Unavailable', message: err?.message });
    }
  };

  const applyPreclosePolicyUpdate = (
    nextConfig: Omit<PrecloseChargeConfig, 'updatedAtIso' | 'updatedByAdminName'>,
    reasonText: string
  ) => {
    try {
      const saved = saveGoldPreclosePolicy({
        config: nextConfig,
        reason: reasonText,
        applyToExistingSlabs: applyToSlabs,
        actor,
      });
      setPreclosePolicy(saved);
      setPrecloseMode(saved.mode);
      setPrecloseValue(saved.mode === 'WAIVED' ? '0' : String(saved.value));
      setPrecloseReason(saved.waiverReason || '');
      if (applyToSlabs) {
        refreshSlabs();
        setApplyToSlabs(false);
      }
      addToast({
        type: 'success',
        title: saved.mode === 'WAIVED' ? 'Pre-Close Charges Waived' : 'Pre-Close Charges Updated',
        message: `Admin pre-close setting updated to ${formatPrecloseConfigLabel(saved)}.`,
      });
    } catch (err: any) {
      addToast({ type: 'error', title: 'Pre-Close Update Failed', message: err?.message });
    }
  };

  const handleSavePreclose = () => {
    const numericVal = precloseMode === 'WAIVED' ? 0 : Number(precloseValue);
    if (!Number.isFinite(numericVal) || numericVal < 0) {
      addToast({
        type: 'error',
        title: 'Invalid Charge',
        message: 'Enter a valid pre-close charge value (>= 0).',
      });
      return;
    }
    if (precloseMode === 'PERCENTAGE' && numericVal > 100) {
      addToast({
        type: 'error',
        title: 'Invalid Percentage',
        message: 'Pre-close percentage cannot exceed 100%.',
      });
      return;
    }
    applyPreclosePolicyUpdate(
      {
        mode: precloseMode,
        value: numericVal,
        waiverReason: precloseMode === 'WAIVED' ? precloseReason.trim() || undefined : undefined,
      },
      precloseReason.trim() || `Admin configured pre-close charges (${precloseMode})`
    );
  };

  const handleQuickWaiveToggle = () => {
    if (preclosePolicy.mode === 'WAIVED') {
      applyPreclosePolicyUpdate(
        { mode: 'PERCENTAGE', value: 1 },
        'Admin restored standard 1% pre-close charge'
      );
      return;
    }
    applyPreclosePolicyUpdate(
      {
        mode: 'WAIVED',
        value: 0,
        waiverReason: precloseReason.trim() || 'Admin full pre-closure waiver',
      },
      precloseReason.trim() || 'Admin waived Gold Loan pre-close charges'
    );
  };

  const slabsWithCustomPrecloseCount = slabs.filter((s) => s.precloseCharge !== undefined).length;
  const baselineSlabs = getApprovedBaselineForProduct('GOLD');

  return (
    <div className="w-full space-y-6 pb-16 animate-fade-in">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-center gap-3.5">
          <div className="w-11 h-11 rounded-2xl bg-[#0B1F3A] border border-[#D4AF37]/40 flex items-center justify-center text-[#D4AF37] shadow-sm shrink-0">
            <Percent size={20} />
          </div>
          <div>
            <h1 className="text-2xl font-display font-bold text-[#0B1F3A] tracking-tight">
              Gold Loan Interest Slabs &amp; Fee Matrix
            </h1>
            <p className="text-xs text-slate-500 mt-0.5">
              Configure manual Gold Loan rates, separate Appraiser Charges, and separate Processing Fees with branch scope &amp; versioning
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

      {/* Navy-Blue Authority Banner */}
      <div className="bg-gradient-to-r from-[#0B1F3A] via-[#12294A] to-[#19355E] border border-[#D4AF37]/30 px-5 py-3.5 rounded-2xl text-white shadow-sm flex items-center justify-between flex-wrap gap-4">
        <div className="flex items-center gap-3.5">
          <div className="w-10 h-10 rounded-xl bg-[#D4AF37]/15 border border-[#D4AF37]/40 flex items-center justify-center text-[#F5D061] shrink-0">
            <ShieldCheck size={20} />
          </div>
          <div>
            <h4 className="text-sm font-bold text-white flex items-center gap-2 flex-wrap">
              <span>Admin-Only Gold Loan Rate &amp; Fee Authority</span>
              <span className="text-[10px] font-semibold px-2 py-0.5 rounded-full bg-emerald-500/20 text-emerald-300 border border-emerald-400/30">
                Market Price Isolated
              </span>
            </h4>
            <p className="text-xs text-slate-300 mt-0.5">
              Only authorized Admin users can configure or modify interest rates and loan charges. Live gold market rate sync never overwrites loan interest rates.
            </p>
          </div>
        </div>
      </div>

      {/* Admin-Only Pre-Close Charge & Waiver Policy Card */}
      <div className="bg-white rounded-2xl border border-[#D4AF37]/40 shadow-sm p-5 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-100 pb-3">
          <div>
            <div className="flex items-center gap-2 flex-wrap">
              <h3 className="font-display font-semibold text-sm text-[#0B1F3A]">
                Gold Loan Pre-Close Charges &amp; Waiver Settings
              </h3>
              <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-[#0B1F3A] text-[#F5D061]">
                Admin Only Edit
              </span>
              <span
                className={`px-2.5 py-0.5 rounded-full text-[10.5px] font-bold border ${
                  preclosePolicy.mode === 'WAIVED'
                    ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                    : 'bg-amber-50 text-amber-800 border-amber-200'
                }`}
              >
                Current: {formatPrecloseConfigLabel(preclosePolicy)}
              </span>
            </div>
            <p className="text-xs text-slate-500 mt-0.5">
              Edit the pre-closure percentage/flat fee or waive pre-close charges completely during Vault Redemption &amp; Handover. Only Admin can modify or waive this setting.
            </p>
          </div>

          <button
            type="button"
            onClick={handleQuickWaiveToggle}
            className={`h-9 px-3.5 rounded-xl text-xs font-bold border transition-colors shrink-0 cursor-pointer ${
              preclosePolicy.mode === 'WAIVED'
                ? 'bg-amber-50 border-amber-300 text-amber-900 hover:bg-amber-100'
                : 'bg-emerald-50 border-emerald-300 text-emerald-800 hover:bg-emerald-100'
            }`}
          >
            {preclosePolicy.mode === 'WAIVED' ? 'Restore 1% Charge' : 'Waive Pre-Close (0%)'}
          </button>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-12 gap-3 items-end text-xs">
          <div className="sm:col-span-3">
            <label className="block font-bold text-slate-700 mb-1">Pre-Close Charge Type</label>
            <select
              value={precloseMode}
              onChange={(e) => {
                const next = e.target.value as PrecloseChargeConfig['mode'];
                setPrecloseMode(next);
                if (next === 'WAIVED') setPrecloseValue('0');
                else if (precloseValue === '0' || precloseValue === '') setPrecloseValue('1');
              }}
              className="w-full h-9 px-3 rounded-xl border border-slate-200 bg-white font-semibold text-[#0B1F3A]"
            >
              <option value="PERCENTAGE">Percentage of Principal (%)</option>
              <option value="FLAT">Flat Amount (₹)</option>
              <option value="WAIVED">Waiver (No Charge — ₹0)</option>
            </select>
          </div>

          <div className="sm:col-span-2">
            <label className="block font-bold text-slate-700 mb-1">
              {precloseMode === 'FLAT' ? 'Charge Amount (₹)' : 'Charge Rate (%)'}
            </label>
            <input
              type="number"
              min={0}
              max={precloseMode === 'PERCENTAGE' ? 100 : undefined}
              step="0.01"
              disabled={precloseMode === 'WAIVED'}
              value={precloseMode === 'WAIVED' ? '0' : precloseValue}
              onChange={(e) => setPrecloseValue(e.target.value)}
              className="w-full h-9 px-3 rounded-xl border border-slate-200 font-bold text-[#0B1F3A] disabled:bg-slate-100 disabled:text-slate-400"
            />
          </div>

          <div className="sm:col-span-5">
            <label className="block font-bold text-slate-700 mb-1">
              {precloseMode === 'WAIVED' ? 'Waiver Reason / Note (Optional)' : 'Audit Note (Optional)'}
            </label>
            <input
              type="text"
              value={precloseReason}
              onChange={(e) => setPrecloseReason(e.target.value)}
              placeholder={
                precloseMode === 'WAIVED'
                  ? 'e.g. Goodwill / Festival full pre-close waiver'
                  : 'e.g. Updated institutional pre-closure charge'
              }
              className="w-full h-9 px-3 rounded-xl border border-slate-200"
            />
          </div>

          <div className="sm:col-span-2 flex justify-end">
            <button
              type="button"
              onClick={handleSavePreclose}
              className="w-full h-9 px-4 rounded-xl bg-[#0B1F3A] hover:bg-[#143058] text-[#F5D061] font-bold text-xs shadow-xs cursor-pointer"
            >
              Save Pre-Close
            </button>
          </div>
        </div>

        {(slabsWithCustomPrecloseCount > 0 || preclosePolicy.updatedByAdminName) && (
          <div className="flex flex-wrap items-center justify-between gap-2 pt-1 text-[11px] text-slate-500">
            {slabsWithCustomPrecloseCount > 0 && (
              <label className="inline-flex items-center gap-2 cursor-pointer text-slate-700 font-medium">
                <input
                  type="checkbox"
                  checked={applyToSlabs}
                  onChange={(e) => setApplyToSlabs(e.target.checked)}
                  className="rounded accent-[#0B1F3A]"
                />
                <span>
                  Also clear custom pre-close overrides on {slabsWithCustomPrecloseCount} slab(s) so all slabs follow this policy
                </span>
              </label>
            )}
            {preclosePolicy.updatedByAdminName && preclosePolicy.updatedAtIso && (
              <span className="ml-auto">
                Last saved by <strong>{preclosePolicy.updatedByAdminName}</strong> on{' '}
                {new Date(preclosePolicy.updatedAtIso).toLocaleString('en-IN')}
              </span>
            )}
          </div>
        )}
      </div>

      {/* Gold Loan Slabs Table */}
      <div className="bg-white rounded-2xl border border-slate-200/90 shadow-sm overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-100 flex items-center justify-between gap-3">
          <div>
            <h3 className="font-display font-semibold text-sm text-[#0B1F3A]">Configured Gold Loan Slabs</h3>
            <p className="text-xs text-slate-500 mt-0.5">
              Auto-matches tenure, loan principal, branch scope &amp; effective date during appraisal and sanction
            </p>
          </div>
          <span className="px-3 py-1 rounded-full bg-[#FAF8F3] border border-[#E6D5A7] text-[#8C6808] font-bold text-[11px]">
            {visibleSlabs.length} Slabs
          </span>
        </div>

        <div className="overflow-x-auto custom-scrollbar">
          <table className="w-full text-left text-xs border-collapse min-w-[920px]">
            <thead className="bg-[#FAF8F3] border-b border-slate-200 text-[10.5px] font-bold text-[#7A5A0B] uppercase tracking-wider">
              <tr>
                <th className="py-3 px-4">Tenure Range</th>
                <th className="py-3 px-3">Interest Rate</th>
                <th className="py-3 px-3">Method</th>
                <th className="py-3 px-3">Appraiser Charges</th>
                <th className="py-3 px-3">Processing Fee</th>
                <th className="py-3 px-3">Preclose Charges</th>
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
                    No Gold Loan rate slabs configured yet. Click <strong>Add Rate Slab</strong> to publish an authorized slab manually.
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
                    <td className="py-3 px-3 font-bold text-[#8C6808]">{slab.annualInterestRate}% p.a.</td>
                    <td className="py-3 px-3 text-slate-600">{slab.interestMethod.replace(/_/g, ' ')}</td>
                    <td className="py-3 px-3 font-semibold">
                      {slab.appraiserCharge?.mode === 'NO_CHARGE'
                        ? 'No Charge'
                        : slab.appraiserCharge?.mode === 'PERCENTAGE'
                          ? `${slab.appraiserCharge.value}%`
                          : `₹${slab.appraiserCharge?.value || 0} Flat`}
                    </td>
                    <td className="py-3 px-3 font-semibold">
                      {slab.processingFee?.mode === 'WAIVED'
                        ? 'Waived'
                        : slab.processingFee?.mode === 'PERCENTAGE'
                          ? `${slab.processingFee.value}%${slab.processingFee.taxPercent ? ` + ${slab.processingFee.taxPercent}% tax` : ''}`
                          : `₹${slab.processingFee?.value || 0}${slab.processingFee?.taxPercent ? ` + ${slab.processingFee.taxPercent}% tax` : ''}`}
                    </td>
                    <td className="py-3 px-3 font-semibold">
                      {slab.precloseCharge ? (
                        <span
                          className={
                            slab.precloseCharge.mode === 'WAIVED'
                              ? 'text-emerald-700'
                              : 'text-amber-800'
                          }
                        >
                          {formatPrecloseConfigLabel(slab.precloseCharge)}
                        </span>
                      ) : (
                        <span className="text-slate-500">
                          Policy ({formatPrecloseConfigLabel(preclosePolicy)})
                        </span>
                      )}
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
        <div className="flex items-center gap-3 border-b border-slate-100 pb-3">
          <div className="w-9 h-9 rounded-xl bg-[#FAF8F3] border border-[#E6D5A7] text-[#9A7209] flex items-center justify-center">
            <Calculator size={16} />
          </div>
          <div>
            <h3 className="font-display font-semibold text-sm text-[#0B1F3A]">
              Live Registration Preview (Estimated Preview · Shared Calculation Engine)
            </h3>
            <p className="text-[11px] text-slate-500">Test real-time slab resolution, fees &amp; disbursement for Gold Loans</p>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-4 gap-3 text-xs">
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
              <option value="Months">Months</option>
              <option value="Days">Days</option>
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
            <div><span className="text-slate-500 block">Applied Rate</span><strong className="text-[#0B1F3A]">{previewMatch.annualInterestRate}% p.a. ({previewMatch.interestMethod})</strong></div>
            <div><span className="text-slate-500 block">Estimated Interest</span><strong>₹{previewMatch.estimatedInterestAmount.toLocaleString('en-IN')}</strong></div>
            <div><span className="text-slate-500 block">Appraiser Charges</span><strong>₹{previewMatch.appraiserCharge.toLocaleString('en-IN')}</strong></div>
            <div><span className="text-slate-500 block">Processing Fee + Tax</span><strong>₹{(previewMatch.processingFee + previewMatch.applicableTaxes).toLocaleString('en-IN')}</strong></div>
            <div><span className="text-slate-500 block">Net Disbursement</span><strong className="text-emerald-700">₹{previewMatch.netDisbursement.toLocaleString('en-IN')}</strong></div>
            <div><span className="text-slate-500 block">Total Charges</span><strong>₹{previewMatch.totalCharges.toLocaleString('en-IN')}</strong></div>
            <div><span className="text-slate-500 block">Estimated Installment</span><strong>₹{previewMatch.installmentAmount.toLocaleString('en-IN')}</strong></div>
            <div><span className="text-slate-500 block">Total Amount Payable</span><strong>₹{previewMatch.totalAmountPayable.toLocaleString('en-IN')}</strong></div>
            <div><span className="text-slate-500 block">Matched Slab</span><strong>{previewMatch.slab.slabName}</strong></div>
            <div><span className="text-slate-500 block">Effective Total Cost</span><strong>{previewMatch.effectiveAnnualizedCostPercent}% p.a.</strong></div>
            <div>
              <span className="text-slate-500 block">If Pre-Closed</span>
              <strong className="text-amber-800">
                {(() => {
                  const res = computeGoldPrecloseCharge(
                    Number(previewPrincipal) || 0,
                    previewMatch.slab.precloseCharge || preclosePolicy
                  );
                  return res.mode === 'WAIVED'
                    ? 'Waived (₹0)'
                    : `₹${res.chargeAmount.toLocaleString('en-IN')} (${res.label})`;
                })()}
              </strong>
            </div>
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
          product="GOLD"
          editingSlab={editingSlab}
          actor={actor}
          onSaved={refreshSlabs}
        />
      )}

      <Modal
        isOpen={isResetOpen}
        onClose={() => setIsResetOpen(false)}
        title="Confirm Restore Approved Gold Loan Defaults"
      >
        <div className="space-y-3 pt-2 text-xs">
          {baselineSlabs.length === 0 ? (
            <p className="text-rose-700 font-semibold">
              No explicitly Admin-approved baseline has been saved yet for Gold Loans. Configure slabs and click &quot;Save Approved Baseline&quot; first.
            </p>
          ) : (
            <>
              <div className="p-3 rounded-xl bg-slate-50 border border-slate-200">
                <span className="font-bold block mb-1">Proposed Stored Baseline ({baselineSlabs.length} Slabs)</span>
                {baselineSlabs.map((b) => (
                  <div key={b.id} className="flex justify-between py-0.5">
                    <span>{b.slabName}</span>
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

export default GoldLoanRateSlabsPage;
