// ──────────────────────────────────────────────────
// Golden Leaf Finance — Group Loan Rate Slab & Fee Configuration
// Admin, BM & CM Matrix for Interest, Insurance & Document Fees
// ──────────────────────────────────────────────────

import React, { useState, useCallback } from 'react';
import {
  Plus,
  Edit2,
  ShieldCheck,
  Percent,
  RotateCcw,
  Trash2,
  Shield,
  Calculator,
} from 'lucide-react';
import {
  getGroupLoanSlabs,
  saveGroupLoanSlabs,
  deleteGroupLoanSlab,
  DEFAULT_GROUP_LOAN_SLABS,
  calculateGroupLoanFees,
  type GroupLoanSlab,
} from '../../services/groupLoanSlabService';
import { useAuthStore, useUIStore } from '../../store';
import { Button, Modal } from '../../components/ui';

type EditableSlab = Omit<
  GroupLoanSlab,
  'minWeeks' | 'maxWeeks' | 'interestRate' | 'insuranceFeeValue' | 'documentFeeValue'
> & {
  minWeeks: string;
  maxWeeks: string;
  interestRate: string;
  insuranceFeeValue: string;
  documentFeeValue: string;
};

const sanitizeNumericInput = (raw: string): string => {
  if (raw === '') return '';
  return raw.replace(/^0+(?=\d)/, '');
};

export const GroupLoanRateSlabsPage: React.FC = () => {
  const { addToast } = useUIStore();
  const user = useAuthStore((s) => s.user);
  const rawRole = (user?.customClaims?.role || (user as any)?.role || 'admin').toString().toLowerCase();
  const role = rawRole === 'bm' ? 'branch_manager' : rawRole === 'cm' ? 'credit_manager' : rawRole;
  const isAuthorized = role === 'admin' || role === 'branch_manager' || role === 'credit_manager' || role === 'area_manager';

  const [slabs, setSlabs] = useState<GroupLoanSlab[]>(() => getGroupLoanSlabs());
  const [editingSlab, setEditingSlab] = useState<EditableSlab | null>(null);
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [isNew, setIsNew] = useState(false);
  const handleCloseModal = useCallback(() => setIsModalOpen(false), []);

  // Live Calculator Simulator State
  const [testPrincipal, setTestPrincipal] = useState<string>('10000');
  const [testWeeks, setTestWeeks] = useState<string>('18');

  const testCalc = calculateGroupLoanFees(
    Number(testPrincipal) || 0,
    Number(testWeeks) || 0
  );

  if (!isAuthorized) {
    return (
      <div className="py-20 text-center max-w-lg mx-auto">
        <div className="w-16 h-16 rounded-full bg-red-50 text-red-500 flex items-center justify-center mx-auto mb-4">
          <Shield size={32} />
        </div>
        <h3 className="text-lg font-bold text-[#0B1F3A]">Access Restricted</h3>
        <p className="text-sm text-gray-500 mt-2">
          Group Loan Interest Slabs, Insurance & Document Fee policies can only be configured by
          Credit Manager (CM), Branch Manager (BM), or System Administrator.
        </p>
      </div>
    );
  }

  const handleOpenAdd = () => {
    setIsNew(true);
    setEditingSlab({
      id: `slab-${Date.now()}`,
      minWeeks: '1',
      maxWeeks: '12',
      label: 'New Custom Tenor Slab',
      interestRate: '24',
      insuranceFeeType: 'percentage',
      insuranceFeeValue: '1',
      documentFeeType: 'fixed',
      documentFeeValue: '300',
      isActive: true,
    });
    setIsModalOpen(true);
  };

  const handleOpenEdit = (slab: GroupLoanSlab) => {
    setIsNew(false);
    setEditingSlab({
      ...slab,
      minWeeks: String(slab.minWeeks),
      maxWeeks: String(slab.maxWeeks),
      interestRate: String(slab.interestRate),
      insuranceFeeValue: String(slab.insuranceFeeValue),
      documentFeeValue: String(slab.documentFeeValue),
    });
    setIsModalOpen(true);
  };

  const handleSaveModal = () => {
    if (!editingSlab) return;
    const minWeeks = Number(editingSlab.minWeeks) || 0;
    const maxWeeks = Number(editingSlab.maxWeeks) || 0;
    const interestRate = Number(editingSlab.interestRate) || 0;
    const insuranceFeeValue = editingSlab.insuranceFeeValue === '' ? 0 : Number(editingSlab.insuranceFeeValue);
    const documentFeeValue = editingSlab.documentFeeValue === '' ? 0 : Number(editingSlab.documentFeeValue);

    if (minWeeks <= 0 || maxWeeks <= 0 || minWeeks > maxWeeks) {
      addToast({ type: 'error', title: 'Invalid Weeks', message: 'Min weeks must be greater than 0 and less than or equal to Max weeks.' });
      return;
    }
    if (interestRate <= 0) {
      addToast({ type: 'error', title: 'Invalid Rate', message: 'Interest rate must be greater than 0%.' });
      return;
    }
    if (isNaN(insuranceFeeValue) || insuranceFeeValue < 0 || isNaN(documentFeeValue) || documentFeeValue < 0) {
      addToast({ type: 'error', title: 'Invalid Fee', message: 'Insurance and document fees must be 0 or greater.' });
      return;
    }

    const savedSlab: GroupLoanSlab = {
      ...editingSlab,
      minWeeks,
      maxWeeks,
      interestRate,
      insuranceFeeValue,
      documentFeeValue,
    };

    let updated: GroupLoanSlab[];
    if (isNew) {
      updated = [...slabs, savedSlab].sort((a, b) => a.minWeeks - b.minWeeks);
    } else {
      updated = slabs.map((s) => (s.id === savedSlab.id ? savedSlab : s)).sort((a, b) => a.minWeeks - b.minWeeks);
    }

    setSlabs(updated);
    saveGroupLoanSlabs(updated);
    setIsModalOpen(false);
    setEditingSlab(null);
    addToast({
      type: 'success',
      title: isNew ? 'Slab Added' : 'Slab Updated',
      message: `${savedSlab.label} has been saved and will automatically apply in field registrations.`,
    });
  };

  const handleDelete = (id: string) => {
    if (slabs.length <= 1) {
      addToast({ type: 'warning', title: 'Action Denied', message: 'At least one active interest slab must remain in the system.' });
      return;
    }
    if (window.confirm('Are you sure you want to delete this slab?')) {
      const updated = slabs.filter((s) => s.id !== id);
      setSlabs(updated);
      deleteGroupLoanSlab(id, updated);
      addToast({ type: 'info', title: 'Slab Removed', message: 'The interest slab has been removed.' });
    }
  };

  const handleResetDefaults = () => {
    if (window.confirm('Reset all Group Loan slabs to standard institutional defaults?')) {
      setSlabs(DEFAULT_GROUP_LOAN_SLABS);
      saveGroupLoanSlabs(DEFAULT_GROUP_LOAN_SLABS);
      addToast({ type: 'success', title: 'Reset Complete', message: 'All rate slabs and fees restored to institutional defaults.' });
    }
  };

  const toggleStatus = (id: string) => {
    const updated = slabs.map((s) => (s.id === id ? { ...s, isActive: !s.isActive } : s));
    setSlabs(updated);
    saveGroupLoanSlabs(updated);
    addToast({ type: 'info', title: 'Status Changed', message: 'Slab activation status updated.' });
  };

  return (
    <div className="w-full space-y-6 pb-16 animate-fade-in">
      {/* Executive Page Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-center gap-3.5">
          <div className="w-11 h-11 rounded-2xl bg-[#0B1F3A] border border-[#D4AF37]/40 flex items-center justify-center text-[#D4AF37] shadow-sm shrink-0">
            <Percent size={20} />
          </div>
          <div>
            <h1 className="text-2xl font-display font-bold text-[#0B1F3A] tracking-tight">
              Group Loan Interest Slabs &amp; Regulatory Fee Matrix
            </h1>
            <p className="text-xs text-slate-500 mt-0.5">
              Manage week-wise interest rates, mandatory borrower insurance, and document processing charges
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2.5 shrink-0">
          <button
            type="button"
            onClick={handleResetDefaults}
            className="h-9 px-3.5 rounded-xl bg-white border border-slate-200/90 hover:bg-slate-50 text-slate-700 text-xs font-semibold transition-colors inline-flex items-center gap-1.5 shadow-2xs cursor-pointer whitespace-nowrap"
            title="Reset to default slabs"
          >
            <RotateCcw size={14} className="text-slate-500" />
            <span>Reset Defaults</span>
          </button>
          <button
            type="button"
            onClick={handleOpenAdd}
            className="h-9 px-4 rounded-xl bg-gradient-to-b from-[#E5C158] to-[#C9A227] hover:from-[#ECCB69] hover:to-[#D4AF37] text-[#0B1F3A] text-xs font-bold transition-all inline-flex items-center gap-1.5 shadow-sm cursor-pointer whitespace-nowrap"
          >
            <Plus size={15} strokeWidth={2.5} />
            <span>Add Rate Slab</span>
          </button>
        </div>
      </div>

      {/* Role Authority Banner */}
      <div className="bg-gradient-to-r from-[#0B1F3A] via-[#12294A] to-[#19355E] border border-[#D4AF37]/30 px-5 py-3.5 rounded-2xl text-white shadow-sm flex items-center justify-between flex-wrap gap-4">
        <div className="flex items-center gap-3.5">
          <div className="w-10 h-10 rounded-xl bg-[#D4AF37]/15 border border-[#D4AF37]/40 flex items-center justify-center text-[#F5D061] shrink-0">
            <ShieldCheck size={20} />
          </div>
          <div>
            <h4 className="text-sm font-bold text-white flex items-center gap-2 flex-wrap">
              <span>Authorized Authority Mode ({role.toUpperCase()})</span>
              <span className="text-[10px] font-semibold px-2 py-0.5 rounded-full bg-emerald-500/20 text-emerald-300 border border-emerald-400/30">
                CRE-Protected
              </span>
            </h4>
            <p className="text-xs text-slate-300 mt-0.5">
              Only Admin, BM &amp; CM can modify these rates. In field registration (CRE), rates &amp; fees auto-apply based on the selected weeks.
            </p>
          </div>
        </div>
      </div>

      <div className="space-y-6">
        {/* Main Slabs Table */}
        <div className="bg-white rounded-2xl border border-slate-200/90 shadow-sm overflow-hidden">
          <div className="px-6 py-4 border-b border-slate-100 flex flex-wrap items-center justify-between gap-3 bg-white">
            <div>
              <h3 className="font-display font-semibold text-sm text-[#0B1F3A]">
                Configured Tenor Slabs
              </h3>
              <p className="text-xs text-slate-500 mt-0.5">
                Auto-matches loan tenor weeks during customer registration
              </p>
            </div>
            <span className="inline-flex items-center px-3 py-1 rounded-full bg-[#FAF8F3] border border-[#E6D5A7] text-[#8C6808] font-manrope font-bold text-[11px] tabular-nums whitespace-nowrap">
              {slabs.length} Slabs Configured
            </span>
          </div>

          <div className="overflow-x-auto custom-scrollbar">
            <table className="w-full text-left text-xs border-collapse min-w-[640px]">
              <thead className="bg-[#FAF8F3] border-b border-slate-200/90 text-[11px] font-semibold text-[#7A5A0B] uppercase tracking-[0.06em] whitespace-nowrap">
                <tr>
                  <th className="py-3 px-6">Tenor Range</th>
                  <th className="py-3 px-4 text-center">Rate</th>
                  <th className="py-3 px-4">Insurance Fee</th>
                  <th className="py-3 px-4 text-right">Document Fee</th>
                  <th className="py-3 px-4 text-center">Status</th>
                  <th className="py-3 px-6 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {slabs.map((slab) => (
                  <tr key={slab.id} className="hover:bg-[#FFFDF7] transition-colors">
                    <td className="py-3.5 px-6 whitespace-nowrap">
                      <span className="font-display font-semibold text-[13px] text-[#0B1F3A] block">
                        {slab.label}
                      </span>
                      <span className="text-[11px] font-manrope font-medium text-slate-500 tabular-nums mt-0.5 block">
                        {slab.minWeeks} to {slab.maxWeeks} Weeks
                      </span>
                    </td>
                    <td className="py-3.5 px-4 text-center whitespace-nowrap">
                      <span className="inline-flex items-center px-2.5 py-1 rounded-lg bg-[#FAF8F3] border border-[#E6D5A7] font-manrope font-bold text-[12.5px] text-[#8C6808] tabular-nums whitespace-nowrap">
                        {slab.interestRate}% p.a.
                      </span>
                    </td>
                    <td className="py-3.5 px-4 whitespace-nowrap">
                      <span className="font-manrope font-semibold text-[12.5px] text-slate-700 tabular-nums">
                        {slab.insuranceFeeType === 'percentage'
                          ? `${slab.insuranceFeeValue}% of Principal`
                          : `₹${Number(slab.insuranceFeeValue).toLocaleString('en-IN')} Flat`}
                      </span>
                    </td>
                    <td className="py-3.5 px-4 text-right whitespace-nowrap">
                      <span className="font-manrope font-semibold text-[12.5px] text-[#0B1F3A] tabular-nums">
                        {slab.documentFeeType === 'percentage'
                          ? `${slab.documentFeeValue}% of Principal`
                          : `₹${Number(slab.documentFeeValue).toLocaleString('en-IN')} Flat`}
                      </span>
                    </td>
                    <td className="py-3.5 px-4 text-center whitespace-nowrap">
                      <button
                        type="button"
                        onClick={() => toggleStatus(slab.id)}
                        className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-semibold border cursor-pointer transition-colors whitespace-nowrap ${
                          slab.isActive
                            ? 'bg-emerald-50 text-emerald-700 border-emerald-200/80 hover:bg-emerald-100'
                            : 'bg-slate-100 text-slate-600 border-slate-200 hover:bg-slate-200'
                        }`}
                      >
                        <span
                          className={`w-1.5 h-1.5 rounded-full ${
                            slab.isActive ? 'bg-emerald-500' : 'bg-slate-400'
                          }`}
                        />
                        <span>{slab.isActive ? 'Active' : 'Disabled'}</span>
                      </button>
                    </td>
                    <td className="py-3.5 px-6 text-right whitespace-nowrap">
                      <div className="flex items-center justify-end gap-1.5">
                        <button
                          type="button"
                          onClick={() => handleOpenEdit(slab)}
                          className="p-1.5 rounded-lg bg-slate-50 border border-slate-200/80 hover:border-[#D4AF37]/60 text-slate-600 hover:text-[#0B1F3A] transition-colors cursor-pointer"
                          title="Edit Slab"
                        >
                          <Edit2 size={14} />
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDelete(slab.id)}
                          className="p-1.5 rounded-lg bg-slate-50 border border-slate-200/80 hover:border-rose-200 text-slate-500 hover:text-rose-600 hover:bg-rose-50 transition-colors cursor-pointer"
                          title="Delete Slab"
                        >
                          <Trash2 size={14} />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>

        {/* Live Simulator Preview Card */}
        <div className="bg-white rounded-2xl border border-slate-200/90 shadow-sm overflow-hidden">
          <div className="px-6 py-4 border-b border-slate-100 flex items-center gap-3">
            <div className="w-9 h-9 rounded-xl bg-[#FAF8F3] border border-[#E6D5A7] text-[#9A7209] flex items-center justify-center shrink-0">
              <Calculator size={16} />
            </div>
            <div>
              <h3 className="font-display font-semibold text-sm text-[#0B1F3A]">
                Live Registration Preview
              </h3>
              <p className="text-[11px] text-slate-500">Test how the slabs apply in real-time</p>
            </div>
          </div>

          <div className="p-6 grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
            <div className="lg:col-span-5 flex flex-col justify-between gap-4">
              <div className="space-y-3.5">
                <div>
                  <label className="text-[11px] font-bold text-slate-600 uppercase tracking-wider block mb-1.5">
                    Test Principal Amount (₹)
                  </label>
                  <div className="relative flex items-center">
                    <span className="absolute left-3 text-sm font-bold text-slate-500 pointer-events-none">₹</span>
                    <input
                      type="number"
                      min="0"
                      step="1000"
                      value={testPrincipal}
                      onChange={(e) => setTestPrincipal(sanitizeNumericInput(e.target.value))}
                      className="w-full pl-7 pr-3.5 py-2.5 rounded-xl bg-white border border-slate-200/90 font-manrope font-bold text-sm text-[#0B1F3A] tabular-nums focus:outline-none focus:border-[#D4AF37] focus:ring-2 focus:ring-[#D4AF37]/15 transition-all"
                    />
                  </div>
                </div>

                <div>
                  <label className="text-[11px] font-bold text-slate-600 uppercase tracking-wider block mb-1.5">
                    Test Tenor (Weeks)
                  </label>
                  <div className="relative flex items-center">
                    <input
                      type="number"
                      min="1"
                      max="104"
                      value={testWeeks}
                      onChange={(e) => setTestWeeks(sanitizeNumericInput(e.target.value))}
                      className="w-full pl-3.5 pr-16 py-2.5 rounded-xl bg-white border border-slate-200/90 font-manrope font-bold text-sm text-[#0B1F3A] tabular-nums focus:outline-none focus:border-[#D4AF37] focus:ring-2 focus:ring-[#D4AF37]/15 transition-all"
                    />
                    <span className="absolute right-3.5 text-xs font-semibold text-slate-500 pointer-events-none">
                      Weeks
                    </span>
                  </div>
                </div>

                {/* Quick week testers */}
                <div className="grid grid-cols-7 gap-1.5">
                  {[15, 18, 20, 25, 28, 30, 50].map((w) => (
                    <button
                      key={w}
                      type="button"
                      onClick={() => setTestWeeks(String(w))}
                      className={`py-1.5 rounded-lg text-[11px] font-manrope font-bold tabular-nums transition-colors cursor-pointer ${
                        Number(testWeeks) === w
                          ? 'bg-[#0B1F3A] text-[#F5D061] shadow-2xs'
                          : 'bg-slate-100 text-slate-600 hover:bg-slate-200/80'
                      }`}
                    >
                      {w}w
                    </button>
                  ))}
                </div>
              </div>

              {/* Calculated EMI Display */}
              <div className="rounded-2xl bg-gradient-to-br from-[#0B1F3A] to-[#16365C] border border-[#D4AF37]/35 p-4 text-white shadow-sm">
                <span className="text-[10.5px] font-bold uppercase tracking-[0.08em] text-slate-300 block">
                  Calculated Weekly EMI
                </span>
                <p className="mt-1 flex items-baseline gap-1.5">
                  <span className="text-2xl font-manrope font-extrabold text-[#F5D061] tracking-tight tabular-nums">
                    ₹{testCalc.weeklyEMI.toLocaleString('en-IN')}
                  </span>
                  <span className="text-xs text-slate-300 font-medium">/ week</span>
                </p>
                <div className="mt-2.5 pt-2.5 border-t border-white/10 flex items-center justify-between text-[11px] text-slate-300 font-manrope tabular-nums">
                  <span>Principal: ₹{testCalc.weeklyPrincipal.toLocaleString('en-IN')}</span>
                  <span>Interest: ₹{testCalc.weeklyInterest.toLocaleString('en-IN')}</span>
                </div>
              </div>
            </div>

            <div className="lg:col-span-7 flex flex-col">
              {/* Simulation Result */}
              <div className="flex-1 rounded-2xl bg-slate-50/75 border border-slate-200/90 overflow-hidden flex flex-col text-xs">
                <div className="px-5 py-3 bg-[#FAF8F3] border-b border-slate-200/80 flex items-center justify-between gap-3 flex-wrap">
                  <span className="text-[10px] font-bold uppercase tracking-wider text-[#7A5A0B] block">
                    Matched Slab
                  </span>
                  <span className="font-display font-semibold text-[12.5px] text-[#0B1F3A] block">
                    {testCalc.slab?.label || 'No Matching Slab'}
                  </span>
                </div>

                <div className="flex-1 px-5 py-1 divide-y divide-slate-200/60 flex flex-col justify-between">
                  <div className="py-2.5 flex justify-between items-center">
                    <span className="text-slate-500 font-medium">Auto Interest Rate</span>
                    <span className="font-manrope font-bold text-[#0B1F3A] tabular-nums">
                      {testCalc.interestRate}% p.a.
                    </span>
                  </div>
                  <div className="py-2.5 flex justify-between items-center">
                    <span className="text-slate-500 font-medium">Insurance Fee</span>
                    <span className="font-manrope font-semibold text-slate-700 tabular-nums">
                      ₹{testCalc.insuranceFee.toLocaleString('en-IN')}
                    </span>
                  </div>
                  <div className="py-2.5 flex justify-between items-center">
                    <span className="text-slate-500 font-medium">Document Processing Fee</span>
                    <span className="font-manrope font-semibold text-slate-700 tabular-nums">
                      ₹{testCalc.documentFee.toLocaleString('en-IN')}
                    </span>
                  </div>
                  <div className="py-2.5 flex justify-between items-center">
                    <span className="text-slate-500 font-medium">Total Upfront Deductions</span>
                    <span className="font-manrope font-bold text-rose-700 tabular-nums">
                      &minus; ₹{testCalc.totalDeductions.toLocaleString('en-IN')}
                    </span>
                  </div>
                  <div className="py-2.5 flex justify-between items-center">
                    <span className="text-slate-700 font-bold">Net Disbursed to Borrower</span>
                    <span className="font-manrope font-extrabold text-emerald-700 tabular-nums">
                      ₹{testCalc.netDisbursement.toLocaleString('en-IN')}
                    </span>
                  </div>
                  <div className="py-2.5 flex justify-between items-center">
                    <span className="text-slate-500 font-medium">Estimated Total Interest</span>
                    <span className="font-manrope font-bold text-[#8C6808] tabular-nums">
                      ₹{testCalc.totalInterest.toLocaleString('en-IN')}
                    </span>
                  </div>
                  <div className="py-2.5 flex justify-between items-center">
                    <span className="text-[#0B1F3A] font-bold">Total Repayment</span>
                    <span className="font-manrope font-extrabold text-[#0B1F3A] tabular-nums">
                      ₹{testCalc.totalPayable.toLocaleString('en-IN')}
                    </span>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Edit / Add Modal */}
      <Modal
        isOpen={isModalOpen}
        onClose={handleCloseModal}
        title={isNew ? 'Create New Group Loan Slab' : 'Edit Rate Slab & Fees'}
      >
        {editingSlab && (
          <div className="space-y-4 pt-2">
            <div>
              <label className="text-xs font-bold text-gray-700 block mb-1">
                Slab Title / Label *
              </label>
              <input
                type="text"
                value={editingSlab.label}
                onChange={(e) => setEditingSlab({ ...editingSlab, label: e.target.value })}
                placeholder="e.g. 15 – 18 Weeks Standard Scheme"
                className="w-full px-3 py-2 rounded-xl border border-gray-200 text-sm font-medium focus:outline-none focus:border-[#D4AF37]"
              />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="text-xs font-bold text-gray-700 block mb-1">Min Weeks *</label>
                <input
                  type="number"
                  min="1"
                  max="104"
                  value={editingSlab.minWeeks}
                  onChange={(e) => setEditingSlab({ ...editingSlab, minWeeks: sanitizeNumericInput(e.target.value) })}
                  className="w-full px-3 py-2 rounded-xl border border-gray-200 text-sm font-bold text-[#0B1F3A] focus:outline-none focus:border-[#D4AF37]"
                />
              </div>
              <div>
                <label className="text-xs font-bold text-gray-700 block mb-1">Max Weeks *</label>
                <input
                  type="number"
                  min="1"
                  max="104"
                  value={editingSlab.maxWeeks}
                  onChange={(e) => setEditingSlab({ ...editingSlab, maxWeeks: sanitizeNumericInput(e.target.value) })}
                  className="w-full px-3 py-2 rounded-xl border border-gray-200 text-sm font-bold text-[#0B1F3A] focus:outline-none focus:border-[#D4AF37]"
                />
              </div>
            </div>

            {/* Interest Rate */}
            <div>
              <label className="text-xs font-bold text-gray-700 block mb-1">
                Annual Interest Rate (% p.a.) *
              </label>
              <div className="relative">
                <input
                  type="number"
                  step="0.5"
                  min="1"
                  max="40"
                  value={editingSlab.interestRate}
                  onChange={(e) => setEditingSlab({ ...editingSlab, interestRate: sanitizeNumericInput(e.target.value) })}
                  className="w-full px-3 py-2 rounded-xl border border-gray-200 text-sm font-bold text-[#0B1F3A] focus:outline-none focus:border-[#D4AF37]"
                />
                <span className="absolute right-3 top-1/2 -translate-y-1/2 text-xs font-bold text-gray-400">% p.a.</span>
              </div>
            </div>

            {/* Insurance Fee Configuration */}
            <div className="p-3 rounded-xl bg-gray-50 border border-gray-200 space-y-2">
              <label className="text-xs font-bold text-[#0B1F3A] block">
                Mandatory Insurance Fee
              </label>
              <div className="grid grid-cols-2 gap-2">
                <select
                  value={editingSlab.insuranceFeeType}
                  onChange={(e) => setEditingSlab({ ...editingSlab, insuranceFeeType: e.target.value as any })}
                  className="px-2.5 py-1.5 rounded-lg border border-gray-200 text-xs font-medium bg-white"
                >
                  <option value="percentage">% of Principal Loan</option>
                  <option value="fixed">Fixed Amount (₹)</option>
                </select>
                <div className="relative">
                  <input
                    type="number"
                    min="0"
                    step={editingSlab.insuranceFeeType === 'percentage' ? '0.1' : '10'}
                    value={editingSlab.insuranceFeeValue}
                    onChange={(e) => setEditingSlab({ ...editingSlab, insuranceFeeValue: sanitizeNumericInput(e.target.value) })}
                    className="w-full px-2.5 pr-7 py-1.5 rounded-lg border border-gray-200 text-xs font-bold text-[#0B1F3A] bg-white focus:outline-none focus:border-[#D4AF37]"
                  />
                  <span className="absolute right-2 top-1/2 -translate-y-1/2 text-[10px] text-gray-400">
                    {editingSlab.insuranceFeeType === 'percentage' ? '%' : '₹'}
                  </span>
                </div>
              </div>
            </div>

            {/* Document Fee Configuration */}
            <div className="p-3 rounded-xl bg-gray-50 border border-gray-200 space-y-2">
              <label className="text-xs font-bold text-[#0B1F3A] block">
                Document & Processing Fee
              </label>
              <div className="grid grid-cols-2 gap-2">
                <select
                  value={editingSlab.documentFeeType}
                  onChange={(e) => setEditingSlab({ ...editingSlab, documentFeeType: e.target.value as any })}
                  className="px-2.5 py-1.5 rounded-lg border border-gray-200 text-xs font-medium bg-white"
                >
                  <option value="fixed">Fixed Amount (₹)</option>
                  <option value="percentage">% of Principal Loan</option>
                </select>
                <div className="relative">
                  <input
                    type="number"
                    min="0"
                    step={editingSlab.documentFeeType === 'percentage' ? '0.1' : '10'}
                    value={editingSlab.documentFeeValue}
                    onChange={(e) => setEditingSlab({ ...editingSlab, documentFeeValue: sanitizeNumericInput(e.target.value) })}
                    className="w-full px-2.5 pr-7 py-1.5 rounded-lg border border-gray-200 text-xs font-bold text-[#0B1F3A] bg-white focus:outline-none focus:border-[#D4AF37]"
                  />
                  <span className="absolute right-2 top-1/2 -translate-y-1/2 text-[10px] text-gray-400">
                    {editingSlab.documentFeeType === 'percentage' ? '%' : '₹'}
                  </span>
                </div>
              </div>
            </div>

            <div className="flex items-center justify-end gap-3 pt-4 border-t border-gray-100">
              <button
                type="button"
                onClick={handleCloseModal}
                className="px-4 py-2 rounded-xl text-xs font-bold text-gray-600 hover:bg-gray-100"
              >
                Cancel
              </button>
              <Button onClick={handleSaveModal}>
                Save Slab Changes
              </Button>
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
};

export default GroupLoanRateSlabsPage;
