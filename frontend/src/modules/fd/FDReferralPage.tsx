// ──────────────────────────────────────────────────
// Golden Leaf Finance — Staff FD Referral Portal
// Credit Manager & Customer Relationship Officer (CRO) Supporting Sub-Feature (Section 8.2)
// ──────────────────────────────────────────────────

import React, { useState, useEffect } from 'react';
import { Navigate } from 'react-router-dom';
import { Send, CheckCircle2, Phone, User, Hash, ClipboardList } from 'lucide-react';
import { submitFDReferral, getFDReferrals } from '../../services/fdService';
import type { FDReferral } from '../../types/fd.types';
import { canAccessFDLeadReferral, isAdminOrSuperAdminRole } from '../../types';
import { useAuthStore } from '../../store';

export const FDReferralPage: React.FC = () => {
  const user = useAuthStore((s) => s.user);
  const userRole = user?.customClaims?.role;
  const isBlockedAdmin = isAdminOrSuperAdminRole(userRole);
  const canAccessPortal = !isBlockedAdmin && (!userRole || canAccessFDLeadReferral(userRole));

  const [customerName, setCustomerName] = useState('');
  const [customerPhone, setCustomerPhone] = useState('');
  const [employeeCode, setEmployeeCode] = useState('');
  const [notes, setNotes] = useState('');
  const [submittedSuccess, setSubmittedSuccess] = useState(false);
  const [loading, setLoading] = useState(false);
  const [myReferrals, setMyReferrals] = useState<FDReferral[]>([]);

  const loadReferrals = async () => {
    if (!canAccessPortal) return;
    const list = await getFDReferrals(undefined, userRole);
    setMyReferrals(list);
  };

  useEffect(() => {
    if (!canAccessPortal) return;
    loadReferrals();
  }, [canAccessPortal]);

  if (isBlockedAdmin) {
    return <Navigate to="/fixed-deposits" replace />;
  }

  if (userRole && !canAccessFDLeadReferral(userRole)) {
    return <Navigate to="/unauthorized" replace />;
  }

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canAccessPortal) {
      return;
    }
    if (!customerName.trim() || customerPhone.trim().length !== 10 || !employeeCode.trim()) {
      alert('Please provide valid customer name, 10-digit mobile number, and referring Employee Code / ID.');
      return;
    }

    try {
      setLoading(true);
      await submitFDReferral(
        customerName,
        customerPhone,
        employeeCode.trim(),
        user?.uid || 'user_cro',
        user?.displayName || 'CRO Staff',
        user?.customClaims?.branchId || 'branch_chennai',
        notes,
        userRole
      );

      setSubmittedSuccess(true);
      setCustomerName('');
      setCustomerPhone('');
      setEmployeeCode('');
      setNotes('');
      await loadReferrals();
      setTimeout(() => setSubmittedSuccess(false), 4000);
    } catch (err: any) {
      alert(`Referral failed: ${err.message}`);
    } finally {
      setLoading(false);
    }
  };

  const bookedCount = myReferrals.filter((r) => r.status === 'Booked').length;
  const followedUpCount = myReferrals.filter((r) => r.status === 'Followed Up').length;
  const pendingCount = myReferrals.length - bookedCount - followedUpCount;

  return (
    <div className="w-full space-y-5 animate-fade-in pb-10">
      {/* Executive Full-Width Header */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div>
          <h1 className="font-display font-bold text-xl sm:text-2xl text-[#0B1F3A] tracking-tight">
            Customer Fixed Deposit Lead Referral
          </h1>
          <p className="text-[13px] text-slate-500 mt-0.5">
            Credit Manager & Customer Relationship Officer (CRO) Lead Mobilization Desk
          </p>
        </div>

        <div className="bg-white border border-slate-200/90 rounded-xl px-4 py-2.5 flex items-center gap-5 shadow-2xs shrink-0 flex-wrap sm:flex-nowrap">
          <div>
            <span className="block text-[10px] font-semibold uppercase tracking-[0.06em] text-slate-400">
              Total Leads
            </span>
            <strong className="font-manrope tabular-nums text-sm font-bold text-[#0B1F3A]">
              {myReferrals.length}
            </strong>
          </div>
          <span className="h-6 w-px bg-slate-200/80" />
          <div>
            <span className="block text-[10px] font-semibold uppercase tracking-[0.06em] text-slate-400">
              Pending
            </span>
            <strong className="font-manrope tabular-nums text-sm font-bold text-amber-700">
              {pendingCount}
            </strong>
          </div>
          <span className="h-6 w-px bg-slate-200/80" />
          <div>
            <span className="block text-[10px] font-semibold uppercase tracking-[0.06em] text-slate-400">
              Followed Up
            </span>
            <strong className="font-manrope tabular-nums text-sm font-bold text-blue-700">
              {followedUpCount}
            </strong>
          </div>
          <span className="h-6 w-px bg-slate-200/80" />
          <div>
            <span className="block text-[10px] font-semibold uppercase tracking-[0.06em] text-slate-400">
              Booked
            </span>
            <strong className="font-manrope tabular-nums text-sm font-bold text-emerald-700">
              {bookedCount}
            </strong>
          </div>
        </div>
      </div>

      {submittedSuccess && (
        <div className="px-4 py-3.5 rounded-xl bg-emerald-50 border border-emerald-200/90 text-emerald-900 text-xs flex items-center gap-3 animate-fade-in">
          <div className="w-8 h-8 rounded-lg bg-emerald-100 text-emerald-700 flex items-center justify-center shrink-0">
            <CheckCircle2 size={17} />
          </div>
          <div>
            <p className="font-semibold text-[13px]">Customer Lead Successfully Dispatched</p>
            <p className="text-[11.5px] text-emerald-800/90 mt-0.5">
              The Branch Manager and Central Admin have been notified to follow up and process the Fixed Deposit under your employee referral code.
            </p>
          </div>
        </div>
      )}

      {/* Full-Width 2-Column Split Workspace */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-stretch">
        {/* Left Column: Lead Entry Form Card */}
        <div className="lg:col-span-5 bg-white rounded-2xl border border-slate-200/90 shadow-[0_2px_10px_rgba(11,31,58,0.04)] overflow-hidden flex flex-col">
          <div className="px-5 py-4 border-b border-slate-100 flex items-center justify-between gap-2">
            <div>
              <h2 className="font-display font-bold text-[15px] text-[#0B1F3A]">
                New Lead Referral Entry
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Submit customer contact details for branch deposit mobilization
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
                <label className="block text-[11px] font-semibold text-slate-600 mb-1.5 uppercase tracking-[0.05em]">
                  1. Customer Name <span className="text-rose-500">*</span>
                </label>
                <div className="relative flex items-center">
                  <span className="absolute left-3 text-slate-400 pointer-events-none">
                    <User size={15} />
                  </span>
                  <input
                    type="text"
                    value={customerName}
                    onChange={(e) => setCustomerName(e.target.value)}
                    placeholder="Enter customer full name"
                    className="w-full pl-9 pr-3.5 py-2.5 rounded-xl border border-slate-200/90 bg-slate-50/50 focus:bg-white focus:border-[#0B1F3A]/40 focus:ring-2 focus:ring-[#0B1F3A]/5 text-xs font-semibold text-[#0B1F3A] placeholder:text-slate-400 outline-none transition-all"
                    required
                  />
                </div>
              </div>

              {/* Field 2: Customer Phone Number */}
              <div>
                <label className="block text-[11px] font-semibold text-slate-600 mb-1.5 uppercase tracking-[0.05em]">
                  2. Customer Phone Number (10 Digits) <span className="text-rose-500">*</span>
                </label>
                <div className="relative flex items-center">
                  <span className="absolute left-3 text-slate-400 pointer-events-none">
                    <Phone size={15} />
                  </span>
                  <input
                    type="tel"
                    maxLength={10}
                    value={customerPhone}
                    onChange={(e) => setCustomerPhone(e.target.value.replace(/\D/g, ''))}
                    placeholder="10-digit customer mobile number"
                    className="w-full pl-9 pr-3.5 py-2.5 rounded-xl border border-slate-200/90 bg-slate-50/50 focus:bg-white focus:border-[#0B1F3A]/40 focus:ring-2 focus:ring-[#0B1F3A]/5 font-manrope tabular-nums text-xs font-semibold text-[#0B1F3A] placeholder:text-slate-400 outline-none transition-all"
                    required
                  />
                </div>
              </div>

              {/* Field 3: Employee Code / ID */}
              <div>
                <label className="block text-[11px] font-semibold text-slate-600 mb-1.5 uppercase tracking-[0.05em]">
                  3. Referring Employee Code / ID <span className="text-rose-500">*</span>
                </label>
                <div className="relative flex items-center">
                  <span className="absolute left-3 text-slate-400 pointer-events-none">
                    <Hash size={15} />
                  </span>
                  <input
                    type="text"
                    value={employeeCode}
                    onChange={(e) => setEmployeeCode(e.target.value.toUpperCase())}
                    placeholder="Enter employee ID"
                    className="w-full pl-9 pr-3.5 py-2.5 rounded-xl border border-slate-200/90 bg-slate-50/50 focus:bg-white focus:border-[#0B1F3A]/40 focus:ring-2 focus:ring-[#0B1F3A]/5 font-manrope tabular-nums text-xs font-semibold text-[#0B1F3A] placeholder:text-slate-400 outline-none transition-all"
                    required
                  />
                </div>
              </div>

              {/* Optional Notes */}
              <div>
                <label className="block text-[11px] font-semibold text-slate-600 mb-1.5 uppercase tracking-[0.05em]">
                  Comments / Remarks (Optional)
                </label>
                <textarea
                  rows={3}
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder="e.g. Interested in ₹3 Lakhs FD for 2 years; requested branch manager call tomorrow"
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200/90 bg-slate-50/50 focus:bg-white focus:border-[#0B1F3A]/40 focus:ring-2 focus:ring-[#0B1F3A]/5 text-xs font-medium text-[#0B1F3A] placeholder:text-slate-400 outline-none resize-none transition-all"
                />
              </div>
            </div>

            <button
              type="submit"
              disabled={loading}
              className="w-full h-11 rounded-xl bg-[#0B1F3A] hover:bg-[#15345E] text-white font-semibold text-xs tracking-wide transition-colors shadow-xs inline-flex items-center justify-center gap-2 disabled:opacity-50 cursor-pointer"
            >
              <Send size={14} className="text-[#E5C158]" />
              <span>{loading ? 'Transmitting Lead...' : 'Submit Customer Lead Referral'}</span>
            </button>
          </form>
        </div>

        {/* Right Column: Submitted Referrals & Mobilization Status */}
        <div className="lg:col-span-7 bg-white rounded-2xl border border-slate-200/90 shadow-[0_2px_10px_rgba(11,31,58,0.04)] overflow-hidden flex flex-col min-h-[470px]">
          <div className="px-5 py-4 border-b border-slate-100 flex items-center justify-between gap-3 bg-white">
            <div>
              <h2 className="font-display font-bold text-[15px] text-[#0B1F3A]">
                My Submitted Referrals & Mobilization Status
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Track referred Fixed Deposit prospects and branch conversion progress
              </p>
            </div>
            <span className="font-manrope tabular-nums px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-slate-100 text-slate-700 border border-slate-200/80 shrink-0">
              {myReferrals.length} {myReferrals.length === 1 ? 'Lead' : 'Leads'}
            </span>
          </div>

          <div className="flex-1 flex flex-col">
            {myReferrals.length === 0 ? (
              <div className="flex-1 flex flex-col items-center justify-center p-8 sm:p-10 text-center">
                <div className="w-12 h-12 rounded-2xl bg-slate-100 border border-slate-200/80 text-slate-400 flex items-center justify-center mb-3">
                  <ClipboardList size={22} />
                </div>
                <h3 className="font-display font-bold text-sm text-[#0B1F3A]">
                  No referrals submitted yet
                </h3>
                <p className="text-xs text-slate-500 max-w-sm mt-1 leading-relaxed">
                  Use the lead entry form to dispatch prospective Fixed Deposit inquiries to your Branch Manager and track follow-ups here.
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
                      Branch Follow-Up
                    </span>
                  </div>
                  <div className="px-3 py-2.5 rounded-xl bg-slate-50/80 border border-slate-200/80">
                    <span className="font-manrope text-[10px] font-bold uppercase tracking-wider text-emerald-700 block">
                      Step 3
                    </span>
                    <span className="text-xs font-semibold text-[#0B1F3A] mt-0.5 block">
                      FD Booked
                    </span>
                  </div>
                </div>
              </div>
            ) : (
              <div className="divide-y divide-slate-100 text-xs">
                {myReferrals.map((ref) => (
                  <div
                    key={ref.id}
                    className="px-5 py-3.5 hover:bg-[#FAF8F3]/75 transition-colors flex flex-col sm:flex-row sm:items-center justify-between gap-2.5"
                  >
                    <div className="min-w-0">
                      <p className="font-display font-semibold text-[13.5px] text-[#0B1F3A]">
                        {ref.customerName}
                      </p>
                      <p className="text-[11.5px] text-slate-500 mt-0.5 font-manrope tabular-nums">
                        Phone: {ref.customerPhone} <span className="text-slate-300">·</span> Tag: {ref.employeeCode}
                      </p>
                      {ref.notes && (
                        <p className="text-[11.5px] text-slate-600 mt-1 leading-relaxed">{ref.notes}</p>
                      )}
                    </div>

                    <div className="text-left sm:text-right shrink-0">
                      <span
                        className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-semibold border ${
                          ref.status === 'Booked'
                            ? 'bg-emerald-50 text-emerald-800 border-emerald-200/90'
                            : ref.status === 'Followed Up'
                            ? 'bg-blue-50 text-blue-800 border-blue-200/90'
                            : 'bg-amber-50 text-amber-800 border-amber-200/90'
                        }`}
                      >
                        <span
                          className={`w-1.5 h-1.5 rounded-full shrink-0 ${
                            ref.status === 'Booked'
                              ? 'bg-emerald-600'
                              : ref.status === 'Followed Up'
                              ? 'bg-blue-600'
                              : 'bg-amber-500'
                          }`}
                        />
                        {ref.status}
                      </span>
                      <p className="font-manrope tabular-nums text-[11px] text-slate-400 mt-1">
                        {new Date(ref.createdAt).toLocaleDateString('en-IN')}
                      </p>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="px-5 py-3 bg-[#FAF8F3]/80 border-t border-slate-200/80 flex flex-wrap items-center justify-between gap-3 text-xs text-slate-500">
            <span>
              Staff Referral Tag:{' '}
              <strong className="font-manrope font-bold text-[#0B1F3A] tabular-nums">
                {employeeCode || 'Not Set'}
              </strong>
            </span>
            <span className="text-[11px] font-medium text-slate-400">
              Branch Deposit Mobilization Workflow
            </span>
          </div>
        </div>
      </div>
    </div>
  );
};

export default FDReferralPage;
