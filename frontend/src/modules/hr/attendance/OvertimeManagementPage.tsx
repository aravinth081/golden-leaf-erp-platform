// ──────────────────────────────────────────────────
// Golden Leaf Finance — Overtime Management
// Auto-Detected & Requested Overtime • HR Approval • Payroll Eligibility
// ──────────────────────────────────────────────────

import React, { useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import { CheckCircle2, Plus, Timer, X, XCircle } from 'lucide-react';
import { useAuthStore, useUIStore } from '../../../store';
import type { OvertimeRecord } from '../../../types/hrAttendance.types';
import {
  formatMinutesToDuration,
  getActiveAttendanceEmployees,
  getISTTodayDateStr,
  getOvertimeRecords,
  reviewOvertimeRequest,
  submitOvertimeRequest,
} from '../../../services/hrAttendanceService';
import { HRAttendanceHeaderBar, useHRAttendanceRealtime } from './HRAttendanceShared';

export const OvertimeManagementPage: React.FC = () => {
  const user = useAuthStore((s) => s.user);
  const addToast = useUIStore((s) => s.addToast);
  const actorRole = user?.customClaims?.role;
  const { tick, conn, isSyncing, triggerSync } = useHRAttendanceRealtime();

  const [tab, setTab] = useState<'all' | 'PENDING' | 'APPROVED' | 'REJECTED'>('all');
  const [showNewModal, setShowNewModal] = useState(false);
  const [reviewItem, setReviewItem] = useState<{ item: OvertimeRecord; decision: 'APPROVED' | 'REJECTED' } | null>(null);
  const [approvedMins, setApprovedMins] = useState(0);
  const [hrRemarks, setHrRemarks] = useState('');

  const employees = useMemo(() => getActiveAttendanceEmployees(actorRole), [actorRole, tick]);
  const [newEmpId, setNewEmpId] = useState('');
  const [newDate, setNewDate] = useState(() => getISTTodayDateStr());
  const [newOtMins, setNewOtMins] = useState(60);
  const [newReason, setNewReason] = useState('');

  const records = useMemo(
    () => getOvertimeRecords({ status: tab === 'all' ? 'all' : tab, actorRole }),
    [tab, actorRole, tick]
  );

  const summary = useMemo(() => {
    const all = getOvertimeRecords({ actorRole });
    const pending = all.filter((o) => o.status === 'PENDING').length;
    const approvedMinsTotal = all
      .filter((o) => o.status === 'APPROVED')
      .reduce((acc, o) => acc + o.approvedMinutes, 0);
    const rejected = all.filter((o) => o.status === 'REJECTED').length;
    return { total: all.length, pending, approvedHours: Math.round((approvedMinsTotal / 60) * 10) / 10, rejected };
  }, [actorRole, tick]);

  const handleSubmitNew = (e: React.FormEvent) => {
    e.preventDefault();
    if (!user) return;
    const emp = employees.find((x) => x.employeeId === (newEmpId || employees[0]?.employeeId));
    if (!emp) return;
    try {
      submitOvertimeRequest(
        {
          employeeId: emp.employeeId,
          employeeName: emp.name,
          branchId: emp.branchId,
          branchName: emp.branchName,
          department: emp.department,
          attendanceDate: newDate,
          workedMinutes: 480 + newOtMins,
          shiftMinutes: 480,
          overtimeMinutes: newOtMins,
          reason: newReason,
        },
        user
      );
      addToast({ type: 'success', title: 'Overtime Logged', message: `Pending HR approval for ${emp.name}.` });
      setShowNewModal(false);
      setNewReason('');
    } catch (err: any) {
      addToast({ type: 'error', title: 'Failed', message: err?.message });
    }
  };

  const handleReview = (e: React.FormEvent) => {
    e.preventDefault();
    if (!reviewItem || !user) return;
    try {
      reviewOvertimeRequest(
        {
          overtimeId: reviewItem.item.id,
          decision: reviewItem.decision,
          approvedMinutes: approvedMins,
          hrRemarks,
        },
        user
      );
      addToast({
        type: 'success',
        title: `Overtime ${reviewItem.decision}`,
        message: `${reviewItem.item.employeeName} overtime updated for payroll integration.`,
      });
      setReviewItem(null);
      setHrRemarks('');
    } catch (err: any) {
      addToast({ type: 'error', title: 'Action Blocked', message: err?.message });
    }
  };

  return (
    <div className="space-y-5 font-jakarta pb-10">
      <HRAttendanceHeaderBar
        title="Overtime Management"
        subtitle="Only HR-approved & policy-eligible overtime hours enter monthly payroll calculations."
        conn={conn}
        isSyncing={isSyncing}
        onSync={triggerSync}
        actions={
          <button
            type="button"
            disabled={employees.length === 0}
            onClick={() => setShowNewModal(true)}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#D4AF37] text-[#0B1F3A] text-xs font-extrabold cursor-pointer disabled:opacity-50"
          >
            <Plus size={14} /> Log Overtime
          </button>
        }
      />

      {/* Summary Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 text-xs">
        <div className="bg-white rounded-2xl border border-slate-200 p-4">
          <div className="text-[10.5px] font-bold uppercase text-slate-500">Total Overtime Requests</div>
          <div className="text-2xl font-extrabold font-manrope text-[#0B1F3A] mt-1">{summary.total}</div>
        </div>
        <div className="bg-amber-50 rounded-2xl border border-amber-200 p-4">
          <div className="text-[10.5px] font-bold uppercase text-amber-800">Pending HR Approval</div>
          <div className="text-2xl font-extrabold font-manrope text-amber-900 mt-1">{summary.pending}</div>
        </div>
        <div className="bg-emerald-50 rounded-2xl border border-emerald-200 p-4">
          <div className="text-[10.5px] font-bold uppercase text-emerald-700">Approved Payroll Hours</div>
          <div className="text-2xl font-extrabold font-manrope text-emerald-900 mt-1">{summary.approvedHours}h</div>
        </div>
        <div className="bg-rose-50 rounded-2xl border border-rose-200 p-4">
          <div className="text-[10.5px] font-bold uppercase text-rose-700">Rejected</div>
          <div className="text-2xl font-extrabold font-manrope text-rose-900 mt-1">{summary.rejected}</div>
        </div>
      </div>

      {/* Tabs */}
      <div className="flex flex-wrap gap-2">
        {(['all', 'PENDING', 'APPROVED', 'REJECTED'] as const).map((t) => (
          <button
            key={t}
            type="button"
            onClick={() => setTab(t)}
            className={`px-3.5 py-1.5 rounded-xl text-xs font-bold border cursor-pointer ${
              tab === t
                ? 'bg-[#0B1F3A] text-[#F5D061] border-[#0B1F3A]'
                : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
            }`}
          >
            {t === 'all' ? 'All Overtime' : `${t} Approvals`}
          </button>
        ))}
      </div>

      {/* Table */}
      <div className="bg-white rounded-2xl border border-slate-200 overflow-hidden shadow-xs">
        {records.length === 0 ? (
          <div className="p-12 text-center space-y-1.5">
            <Timer size={30} className="mx-auto text-slate-300" />
            <p className="text-sm font-extrabold text-[#0B1F3A]">No Overtime Entries</p>
            <p className="text-xs text-slate-500">
              Overtime entries appear automatically after check-out exceeds shift schedule or when logged manually.
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs min-w-[900px]">
              <thead className="bg-[#0B1F3A] text-[#F5D061] text-[10.5px] font-bold uppercase">
                <tr>
                  <th className="py-3 px-4">Employee</th>
                  <th className="py-3 px-4">Date</th>
                  <th className="py-3 px-4">Worked / Shift</th>
                  <th className="py-3 px-4">Detected OT</th>
                  <th className="py-3 px-4">Approved OT</th>
                  <th className="py-3 px-4">Policy</th>
                  <th className="py-3 px-4">Status</th>
                  <th className="py-3 px-4 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {records.map((o) => (
                  <tr key={o.id} className="hover:bg-slate-50">
                    <td className="py-3 px-4">
                      <div className="font-bold text-[#0B1F3A]">{o.employeeName}</div>
                      <div className="text-[10.5px] text-slate-500">{o.branchName} • {o.department}</div>
                    </td>
                    <td className="py-3 px-4 font-manrope font-semibold">{o.attendanceDate}</td>
                    <td className="py-3 px-4 font-manrope">
                      {formatMinutesToDuration(o.workedMinutes)} / {formatMinutesToDuration(o.shiftMinutes)}
                    </td>
                    <td className="py-3 px-4 font-manrope font-bold text-violet-700">
                      {formatMinutesToDuration(o.overtimeMinutes)}
                    </td>
                    <td className="py-3 px-4 font-manrope font-bold text-emerald-700">
                      {o.status === 'APPROVED' ? formatMinutesToDuration(o.approvedMinutes) : '—'}
                    </td>
                    <td className="py-3 px-4">
                      <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${o.policyEligible ? 'bg-emerald-50 text-emerald-700' : 'bg-slate-100 text-slate-500'}`}>
                        {o.policyEligible ? 'Payroll Eligible' : 'Ineligible'}
                      </span>
                    </td>
                    <td className="py-3 px-4">
                      <span
                        className={`px-2 py-0.5 rounded-full text-[10.5px] font-bold border ${
                          o.status === 'PENDING'
                            ? 'bg-amber-50 text-amber-800 border-amber-200'
                            : o.status === 'APPROVED'
                            ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                            : 'bg-rose-50 text-rose-700 border-rose-200'
                        }`}
                      >
                        {o.status}
                      </span>
                    </td>
                    <td className="py-3 px-4 text-right whitespace-nowrap">
                      <div className="inline-flex gap-1">
                        <button
                          type="button"
                          onClick={() => {
                            setReviewItem({ item: o, decision: 'APPROVED' });
                            setApprovedMins(o.overtimeMinutes);
                            setHrRemarks(o.hrRemarks || 'Verified against shift & work logs');
                          }}
                          className="px-2.5 py-1 rounded-lg bg-emerald-50 hover:bg-emerald-100 text-emerald-800 font-bold inline-flex items-center gap-1 cursor-pointer"
                        >
                          <CheckCircle2 size={12} /> Approve
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setReviewItem({ item: o, decision: 'REJECTED' });
                            setApprovedMins(0);
                            setHrRemarks(o.hrRemarks || '');
                          }}
                          className="px-2.5 py-1 rounded-lg bg-rose-50 hover:bg-rose-100 text-rose-700 font-bold inline-flex items-center gap-1 cursor-pointer"
                        >
                          <XCircle size={12} /> Reject
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Log New Overtime Modal */}
      {showNewModal && typeof document !== 'undefined' &&
        createPortal(
          <div className="fixed inset-0 z-[85] bg-slate-900/60 flex items-center justify-center p-4">
            <form onSubmit={handleSubmitNew} className="bg-white rounded-2xl border border-slate-200 w-full max-w-md overflow-hidden text-xs">
              <div className="bg-[#0B1F3A] px-5 py-4 text-white flex justify-between items-center">
                <h3 className="text-sm font-extrabold">Log Overtime Request</h3>
                <button type="button" onClick={() => setShowNewModal(false)} className="cursor-pointer"><X size={15} /></button>
              </div>
              <div className="p-5 space-y-3">
                <div>
                  <label className="block font-bold mb-1">Employee</label>
                  <select
                    value={newEmpId || employees[0]?.employeeId || ''}
                    onChange={(e) => setNewEmpId(e.target.value)}
                    className="w-full h-9 px-3 rounded-xl border border-slate-200 font-bold"
                  >
                    {employees.map((e) => (
                      <option key={e.employeeId} value={e.employeeId}>{e.name} ({e.employeeId})</option>
                    ))}
                  </select>
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block font-bold mb-1">Date</label>
                    <input type="date" value={newDate} onChange={(e) => setNewDate(e.target.value)} className="w-full h-9 px-3 rounded-xl border border-slate-200" />
                  </div>
                  <div>
                    <label className="block font-bold mb-1">Overtime Minutes</label>
                    <input type="number" min={15} max={480} value={newOtMins} onChange={(e) => setNewOtMins(Number(e.target.value) || 0)} className="w-full h-9 px-3 rounded-xl border border-slate-200" />
                  </div>
                </div>
                <div>
                  <label className="block font-bold mb-1">Reason *</label>
                  <textarea required rows={3} value={newReason} onChange={(e) => setNewReason(e.target.value)} className="w-full p-3 rounded-xl border border-slate-200" />
                </div>
              </div>
              <div className="px-5 py-3 bg-slate-50 border-t flex justify-end gap-2">
                <button type="button" onClick={() => setShowNewModal(false)} className="px-3 py-1.5 rounded-lg border font-bold cursor-pointer">Cancel</button>
                <button type="submit" className="px-4 py-1.5 rounded-lg bg-[#0B1F3A] text-[#F5D061] font-extrabold cursor-pointer">Submit Request</button>
              </div>
            </form>
          </div>,
          document.body
        )}

      {/* Review Modal */}
      {reviewItem && typeof document !== 'undefined' &&
        createPortal(
          <div className="fixed inset-0 z-[85] bg-slate-900/60 flex items-center justify-center p-4">
            <form onSubmit={handleReview} className="bg-white rounded-2xl border border-slate-200 w-full max-w-md overflow-hidden text-xs">
              <div className="bg-[#0B1F3A] px-5 py-4 text-white flex justify-between items-center">
                <h3 className="text-sm font-extrabold">Overtime {reviewItem.decision}</h3>
                <button type="button" onClick={() => setReviewItem(null)} className="cursor-pointer"><X size={15} /></button>
              </div>
              <div className="p-5 space-y-3">
                {reviewItem.decision === 'APPROVED' && (
                  <div>
                    <label className="block font-bold mb-1">Approved Minutes (Payroll)</label>
                    <input
                      type="number"
                      min={0}
                      max={600}
                      value={approvedMins}
                      onChange={(e) => setApprovedMins(Number(e.target.value) || 0)}
                      className="w-full h-9 px-3 rounded-xl border border-slate-200 font-manrope font-bold"
                    />
                  </div>
                )}
                <div>
                  <label className="block font-bold mb-1">HR Remarks *</label>
                  <textarea required rows={3} value={hrRemarks} onChange={(e) => setHrRemarks(e.target.value)} className="w-full p-3 rounded-xl border border-slate-200" />
                </div>
              </div>
              <div className="px-5 py-3 bg-slate-50 border-t flex justify-end gap-2">
                <button type="button" onClick={() => setReviewItem(null)} className="px-3 py-1.5 rounded-lg border font-bold cursor-pointer">Cancel</button>
                <button type="submit" className="px-4 py-1.5 rounded-lg bg-[#0B1F3A] text-[#F5D061] font-extrabold cursor-pointer">Confirm</button>
              </div>
            </form>
          </div>,
          document.body
        )}
    </div>
  );
};

export default OvertimeManagementPage;
