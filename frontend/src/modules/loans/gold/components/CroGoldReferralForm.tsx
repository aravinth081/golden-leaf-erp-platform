// ──────────────────────────────────────────────────
// Golden Leaf Finance — CRO Gold Loan Referral Form
// Strict 3-Field Referral Only (Section 6 Specification)
// ──────────────────────────────────────────────────

import React, { useState } from 'react';
import { Send, User, Phone, BadgeCheck, RotateCcw, Coins, CheckCircle2 } from 'lucide-react';
import { goldLoanService } from '../../../../services/goldLoanService';
import { useAuthStore, useUIStore } from '../../../../store';

export const CroGoldReferralForm: React.FC = () => {
  const currentUser = useAuthStore((s) => s.user);
  const { addToast } = useUIStore();

  const [customerName, setCustomerName] = useState('');
  const [customerMobile, setCustomerMobile] = useState('');
  const [employeeId, setEmployeeId] = useState(currentUser?.employeeId || 'GLF-CRO-101');
  const [notes, setNotes] = useState('');
  const [refreshKey, setRefreshKey] = useState(0);

  const existingReferrals = goldLoanService.getCroReferrals();
  const pendingCount = existingReferrals.filter((r) => r.status === 'PENDING').length;
  const sanctionedCount = existingReferrals.length - pendingCount;

  const handleClear = () => {
    setCustomerName('');
    setCustomerMobile('');
    setNotes('');
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();

    if (!customerName.trim() || !customerMobile.trim() || !employeeId.trim()) {
      addToast({
        type: 'error',
        title: 'Mandatory Fields Missing',
        message: 'Please enter Customer Name, 10-Digit Mobile Number, and Employee ID.',
      });
      return;
    }

    const cleanMobile = customerMobile.replace(/[^0-9]/g, '').slice(-10);
    if (cleanMobile.length !== 10) {
      addToast({
        type: 'error',
        title: 'Invalid Mobile Number',
        message: 'Mobile number must be exactly 10 digits.',
      });
      return;
    }

    const newRef = goldLoanService.createCroReferral({
      customerName,
      customerMobile: cleanMobile,
      employeeId,
      branchId: currentUser?.customClaims?.branchId || 'BR-01',
      notes,
    });

    addToast({
      type: 'success',
      title: 'Gold Loan Referral Submitted',
      message: `Referral ${newRef.id} logged. Branch Manager and Credit Manager notified.`,
    });

    handleClear();
    setRefreshKey((k) => k + 1);
  };

  return (
    <div className="w-full space-y-5 font-body pb-10">
      {/* Executive Full-Width Header */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div>
          <h1 className="font-display font-bold text-xl sm:text-2xl text-[#0B1F3A] tracking-tight">
            Gold Loan Customer Lead Referral
          </h1>
          <p className="text-[13px] text-slate-500 mt-0.5">
            CRO lead mobilization desk — appraisal, purity testing, and sanctioning are handled at the branch counter.
          </p>
        </div>

        <div className="bg-white border border-slate-200/90 rounded-xl px-4 py-2.5 flex items-center gap-5 shadow-2xs shrink-0 flex-wrap sm:flex-nowrap">
          <div>
            <span className="block text-[10px] font-semibold uppercase tracking-[0.06em] text-slate-400">
              Total Leads
            </span>
            <strong className="font-manrope tabular-nums text-sm font-bold text-[#0B1F3A]">
              {existingReferrals.length}
            </strong>
          </div>
          <span className="h-6 w-px bg-slate-200/80" />
          <div>
            <span className="block text-[10px] font-semibold uppercase tracking-[0.06em] text-slate-400">
              Pending Walk-In
            </span>
            <strong className="font-manrope tabular-nums text-sm font-bold text-amber-700">
              {pendingCount}
            </strong>
          </div>
          <span className="h-6 w-px bg-slate-200/80" />
          <div>
            <span className="block text-[10px] font-semibold uppercase tracking-[0.06em] text-slate-400">
              Sanctioned
            </span>
            <strong className="font-manrope tabular-nums text-sm font-bold text-emerald-700">
              {sanctionedCount}
            </strong>
          </div>
        </div>
      </div>

      {/* Full-Width 2-Column Split Workspace */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-stretch">
        {/* Left Column: Gold Loan Referral Entry Form Card */}
        <div className="lg:col-span-5 bg-white rounded-2xl border border-slate-200/90 shadow-[0_2px_10px_rgba(11,31,58,0.04)] overflow-hidden flex flex-col">
          <div className="px-5 py-4 border-b border-slate-100 flex items-center justify-between gap-2">
            <div>
              <h2 className="font-display font-bold text-[15px] text-[#0B1F3A]">
                New Gold Loan Lead Entry
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Tagged to your employee code for branch and Admin incentive tracking
              </p>
            </div>
            <span className="bg-[#FAF7EE] text-[#8C6808] border border-[#E6D5A7] text-[10.5px] font-semibold px-2.5 py-0.5 rounded-full shrink-0">
              3 Required Fields
            </span>
          </div>

          <form onSubmit={handleSubmit} className="p-5 space-y-4 flex-1 flex flex-col justify-between">
            <div className="space-y-4">
              {/* Field 1: Customer Name */}
              <div>
                <label className="block text-[11px] font-semibold text-slate-600 uppercase tracking-[0.05em] mb-1.5">
                  1. Customer Name <span className="text-rose-500">*</span>
                </label>
                <div className="relative flex items-center">
                  <User className="absolute left-3 text-slate-400 pointer-events-none" size={15} />
                  <input
                    type="text"
                    required
                    placeholder="Enter Customer Full Name"
                    value={customerName}
                    onChange={(e) => setCustomerName(e.target.value)}
                    className="w-full pl-9 pr-3.5 py-2.5 rounded-xl border border-slate-200/90 bg-slate-50/50 focus:bg-white focus:border-[#0B1F3A]/40 focus:ring-2 focus:ring-[#0B1F3A]/5 text-xs font-semibold text-[#0B1F3A] placeholder:text-slate-400 outline-none transition-all"
                  />
                </div>
              </div>

              {/* Field 2: Customer Mobile No. */}
              <div>
                <label className="block text-[11px] font-semibold text-slate-600 uppercase tracking-[0.05em] mb-1.5">
                  2. Customer Mobile No. <span className="text-rose-500">*</span>
                </label>
                <div className="relative flex items-center">
                  <Phone className="absolute left-3 text-slate-400 pointer-events-none" size={15} />
                  <input
                    type="tel"
                    required
                    maxLength={10}
                    placeholder="Enter 10-Digit Mobile"
                    value={customerMobile}
                    onChange={(e) => setCustomerMobile(e.target.value.replace(/[^0-9]/g, ''))}
                    className="w-full pl-9 pr-3.5 py-2.5 rounded-xl border border-slate-200/90 bg-slate-50/50 focus:bg-white focus:border-[#0B1F3A]/40 focus:ring-2 focus:ring-[#0B1F3A]/5 font-manrope tabular-nums text-xs font-semibold text-[#0B1F3A] placeholder:text-slate-400 outline-none transition-all"
                  />
                </div>
              </div>

              {/* Field 3: Employee ID */}
              <div>
                <label className="block text-[11px] font-semibold text-slate-600 uppercase tracking-[0.05em] mb-1.5">
                  3. Employee ID <span className="text-rose-500">*</span>
                </label>
                <div className="relative flex items-center">
                  <BadgeCheck className="absolute left-3 text-[#9A7209] pointer-events-none" size={15} />
                  <input
                    type="text"
                    required
                    placeholder="e.g. GLF-CRO-105"
                    value={employeeId}
                    onChange={(e) => setEmployeeId(e.target.value)}
                    className="w-full pl-9 pr-3.5 py-2.5 rounded-xl border border-slate-200/90 bg-slate-50/50 focus:bg-white focus:border-[#0B1F3A]/40 focus:ring-2 focus:ring-[#0B1F3A]/5 font-manrope tabular-nums text-xs font-semibold text-[#0B1F3A] placeholder:text-slate-400 outline-none transition-all uppercase"
                  />
                </div>
              </div>

              {/* Optional Jewel Details / Notes */}
              <div>
                <label className="block text-[11px] font-semibold text-slate-600 uppercase tracking-[0.05em] mb-1.5">
                  Referral Notes / Jewel Details (Optional)
                </label>
                <textarea
                  rows={3}
                  placeholder="e.g. Approximately 30g thali chain & bangles for emergency fund..."
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200/90 bg-slate-50/50 focus:bg-white focus:border-[#0B1F3A]/40 focus:ring-2 focus:ring-[#0B1F3A]/5 text-xs font-medium text-[#0B1F3A] placeholder:text-slate-400 outline-none resize-none transition-all"
                />
              </div>
            </div>

            <div className="pt-3 border-t border-slate-100 flex items-center gap-2.5">
              <button
                type="button"
                onClick={handleClear}
                className="h-10 px-4 rounded-xl bg-white hover:bg-slate-50 text-slate-600 border border-slate-200/90 text-xs font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer transition-colors"
              >
                <RotateCcw size={13} />
                <span>Clear Form</span>
              </button>
              <button
                type="submit"
                className="flex-1 h-10 px-4 rounded-xl bg-[#0B1F3A] hover:bg-[#15345E] text-white font-semibold text-xs shadow-xs inline-flex items-center justify-center gap-2 cursor-pointer transition-colors"
              >
                <Send size={14} className="text-[#E5C158]" />
                <span>Submit Gold Loan Referral</span>
              </button>
            </div>
          </form>
        </div>

        {/* Right Column: My Gold Loan Referrals Queue */}
        <div className="lg:col-span-7 bg-white rounded-2xl border border-slate-200/90 shadow-[0_2px_10px_rgba(11,31,58,0.04)] overflow-hidden flex flex-col min-h-[470px]">
          <div className="px-5 py-4 border-b border-slate-100 flex items-center justify-between gap-3 bg-white">
            <div>
              <h3 className="font-display font-bold text-[15px] text-[#0B1F3A]">
                My Gold Loan Referrals Queue
              </h3>
              <p className="text-xs text-slate-500 mt-0.5">
                Branch Manager and Credit Manager are notified automatically
              </p>
            </div>
            <span className="font-manrope tabular-nums px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-slate-100 text-slate-700 border border-slate-200/80 shrink-0">
              {existingReferrals.length} {existingReferrals.length === 1 ? 'Lead' : 'Leads'}
            </span>
          </div>

          <div key={refreshKey} className="flex-1 flex flex-col">
            {existingReferrals.length === 0 ? (
              <div className="flex-1 flex flex-col items-center justify-center p-8 sm:p-10 text-center">
                <div className="w-12 h-12 rounded-2xl bg-slate-100 border border-slate-200/80 text-slate-400 flex items-center justify-center mb-3">
                  <Coins size={22} />
                </div>
                <h4 className="font-display font-bold text-sm text-[#0B1F3A]">
                  No gold loan referrals submitted yet
                </h4>
                <p className="text-xs text-slate-500 max-w-sm mt-1 leading-relaxed">
                  Use the referral form on the left to log prospective Gold Loan walk-ins and monitor appraisal &amp; sanction status here.
                </p>

                <div className="mt-6 grid grid-cols-3 gap-2.5 w-full max-w-md text-left">
                  <div className="px-3 py-2.5 rounded-xl bg-slate-50/80 border border-slate-200/80">
                    <span className="font-manrope text-[10px] font-bold uppercase tracking-wider text-[#8C6808] block">
                      Step 1
                    </span>
                    <span className="text-xs font-semibold text-[#0B1F3A] mt-0.5 block">
                      Submit Lead
                    </span>
                  </div>
                  <div className="px-3 py-2.5 rounded-xl bg-slate-50/80 border border-slate-200/80">
                    <span className="font-manrope text-[10px] font-bold uppercase tracking-wider text-blue-700 block">
                      Step 2
                    </span>
                    <span className="text-xs font-semibold text-[#0B1F3A] mt-0.5 block">
                      Branch Appraisal
                    </span>
                  </div>
                  <div className="px-3 py-2.5 rounded-xl bg-slate-50/80 border border-slate-200/80">
                    <span className="font-manrope text-[10px] font-bold uppercase tracking-wider text-emerald-700 block">
                      Step 3
                    </span>
                    <span className="text-xs font-semibold text-[#0B1F3A] mt-0.5 block">
                      Sanctioned
                    </span>
                  </div>
                </div>
              </div>
            ) : (
              <div className="divide-y divide-slate-100 text-xs">
                {existingReferrals.map((ref) => (
                  <div
                    key={ref.id}
                    className="px-5 py-3.5 hover:bg-[#FAF8F3]/75 transition-colors flex flex-col sm:flex-row sm:items-center justify-between gap-2.5"
                  >
                    <div className="min-w-0">
                      <strong className="font-display font-semibold text-[13.5px] text-[#0B1F3A] block">
                        {ref.customerName}
                      </strong>
                      <div className="text-[11.5px] text-slate-500 flex items-center gap-2 flex-wrap mt-1 font-manrope tabular-nums">
                        <span className="inline-flex items-center gap-1 text-slate-600">
                          <Phone size={12} className="text-slate-400 shrink-0" />
                          <span>{ref.customerMobile}</span>
                        </span>
                        <span className="text-slate-300">·</span>
                        <span>Referred: {ref.referredAt}</span>
                        <span className="text-slate-300">·</span>
                        <span className="px-1.5 py-0.5 rounded bg-slate-100 text-slate-600 font-semibold text-[10.5px] border border-slate-200/80">
                          Ref ID: {ref.id}
                        </span>
                      </div>
                      {ref.notes && (
                        <p className="text-[11.5px] text-slate-600 mt-1 leading-relaxed">{ref.notes}</p>
                      )}
                    </div>

                    <div className="shrink-0">
                      {ref.status === 'PENDING' ? (
                        <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-amber-50 text-amber-800 border border-amber-200/90">
                          <span className="w-1.5 h-1.5 rounded-full bg-amber-500 shrink-0" />
                          <span>Pending Walk-In</span>
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-emerald-50 text-emerald-800 border border-emerald-200/90">
                          <CheckCircle2 size={12} className="text-emerald-600 shrink-0" />
                          <span>Sanctioned ({ref.convertedGoldLoanId})</span>
                        </span>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="px-5 py-3 bg-[#FAF8F3]/80 border-t border-slate-200/80 flex flex-wrap items-center justify-between gap-3 text-xs text-slate-500">
            <span>
              CRO Employee Tag:{' '}
              <strong className="font-manrope font-bold text-[#0B1F3A] tabular-nums uppercase">
                {employeeId || 'Not Set'}
              </strong>
            </span>
            <span className="text-[11px] font-medium text-slate-400">
              Branch Counter Appraisal &amp; Sanction Workflow
            </span>
          </div>
        </div>
      </div>
    </div>
  );
};
