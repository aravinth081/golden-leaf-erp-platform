// ──────────────────────────────────────────────────
// Golden Leaf Finance — Late Entry & Early Exit Management
// Automatic Shift/Grace Calculation • Approve / Regularize / Reject
// ──────────────────────────────────────────────────

import React, { useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import { AlertTriangle, CheckCircle2, ShieldCheck, X, XCircle } from 'lucide-react';
import { useAuthStore, useUIStore } from '../../../store';
import { getStoredBranches } from '../../../services/branchService';
import type { LateEarlyViolation } from '../../../types/hrAttendance.types';
import {
  formatTimeDisplay,
  getLateEarlyViolations,
  reviewLateEarlyViolation,
} from '../../../services/hrAttendanceService';
import { HRAttendanceHeaderBar, useHRAttendanceRealtime } from './HRAttendanceShared';

export const LateEarlyManagementPage: React.FC = () => {
  const user = useAuthStore((s) => s.user);
  const addToast = useUIStore((s) => s.addToast);
  const actorRole = user?.customClaims?.role;
  const { tick, conn, isSyncing, triggerSync } = useHRAttendanceRealtime();

  const [branchId, setBranchId] = useState('all');
  const [statusFilter, setStatusFilter] = useState('all');
  const [selected, setSelected] = useState<LateEarlyViolation | null>(null);
  const [decision, setDecision] = useState<'APPROVED' | 'REGULARIZED' | 'REJECTED'>('REGULARIZED');
  const [hrRemarks, setHrRemarks] = useState('');

  const branches = useMemo(() => getStoredBranches(), [tick]);
  const items = useMemo(
    () => getLateEarlyViolations({ branchId, status: statusFilter, actorRole }),
    [branchId, statusFilter, actorRole, tick]
  );

  const handleSubmitDecision = (e: React.FormEvent) => {
    e.preventDefault();
    if (!selected || !user) return;
    try {
      reviewLateEarlyViolation({ violation: selected, decision, hrRemarks }, user);
      addToast({
        type: 'success',
        title: `Violation ${decision}`,
        message: `${selected.employeeName} (${selected.attendanceDate}) updated.`,
      });
      setSelected(null);
      setHrRemarks('');
    } catch (err: any) {
      addToast({ type: 'error', title: 'Action Failed', message: err?.message });
    }
  };

  return (
    <div className="space-y-5 font-jakarta pb-10">
      <HRAttendanceHeaderBar
        title="Late Entry & Early Exit Management"
        subtitle="Automatic shift + grace period violation detection with HR regularization & audit logging."
        conn={conn}
        isSyncing={isSyncing}
        onSync={triggerSync}
      />

      <div className="bg-white rounded-2xl border border-slate-200 p-4 flex flex-wrap gap-3 shadow-xs text-xs">
        <select
          value={branchId}
          onChange={(e) => setBranchId(e.target.value)}
          className="h-9 px-3 rounded-xl border border-slate-200 font-bold bg-slate-50"
        >
          <option value="all">All Branches</option>
          {branches.map((b) => (
            <option key={b.id} value={b.id}>{b.name}</option>
          ))}
        </select>

        <select
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}
          className="h-9 px-3 rounded-xl border border-slate-200 font-bold bg-slate-50"
        >
          <option value="all">All Approval Statuses</option>
          <option value="PENDING">Pending Review</option>
          <option value="REGULARIZED">Regularized</option>
          <option value="APPROVED">Approved</option>
          <option value="REJECTED">Rejected</option>
        </select>
      </div>

      <div className="bg-white rounded-2xl border border-slate-200 overflow-hidden shadow-xs">
        {items.length === 0 ? (
          <div className="p-12 text-center space-y-1.5">
            <AlertTriangle size={30} className="mx-auto text-slate-300" />
            <p className="text-sm font-extrabold text-[#0B1F3A]">No Late Entry or Early Exit Violations</p>
            <p className="text-xs text-slate-500">
              Violations appear automatically when employees check in after grace period or check out early.
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs min-w-[980px]">
              <thead className="bg-[#0B1F3A] text-[#F5D061] text-[10.5px] font-bold uppercase">
                <tr>
                  <th className="py-3 px-4">Employee Name</th>
                  <th className="py-3 px-4">Date</th>
                  <th className="py-3 px-4">Shift Timing</th>
                  <th className="py-3 px-4">Actual In</th>
                  <th className="py-3 px-4">Actual Out</th>
                  <th className="py-3 px-4">Late Mins</th>
                  <th className="py-3 px-4">Early Exit Mins</th>
                  <th className="py-3 px-4">Explanation &amp; Remarks</th>
                  <th className="py-3 px-4">Status</th>
                  <th className="py-3 px-4 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {items.map((v) => (
                  <tr key={v.id} className="hover:bg-slate-50">
                    <td className="py-3 px-4">
                      <div className="font-bold text-[#0B1F3A]">{v.employeeName}</div>
                      <div className="text-[10.5px] text-slate-500">{v.branchName} • {v.department}</div>
                    </td>
                    <td className="py-3 px-4 font-manrope font-semibold">{v.attendanceDate}</td>
                    <td className="py-3 px-4 font-manrope">{v.shiftTiming}</td>
                    <td className="py-3 px-4 font-manrope">{formatTimeDisplay(v.actualCheckIn)}</td>
                    <td className="py-3 px-4 font-manrope">{formatTimeDisplay(v.actualCheckOut)}</td>
                    <td className="py-3 px-4 font-manrope font-bold text-orange-700">
                      {v.lateMinutes > 0 ? `${v.lateMinutes}m` : '—'}
                    </td>
                    <td className="py-3 px-4 font-manrope font-bold text-amber-700">
                      {v.earlyExitMinutes > 0 ? `${v.earlyExitMinutes}m` : '—'}
                    </td>
                    <td className="py-3 px-4 text-[11px] text-slate-600 max-w-[220px]">
                      <div>{v.employeeExplanation || '—'}</div>
                      {v.hrRemarks && <div className="text-[#0B1F3A] font-semibold mt-0.5">HR: {v.hrRemarks}</div>}
                    </td>
                    <td className="py-3 px-4">
                      <span
                        className={`px-2 py-0.5 rounded-full text-[10.5px] font-bold border ${
                          v.approvalStatus === 'PENDING'
                            ? 'bg-amber-50 text-amber-800 border-amber-200'
                            : v.approvalStatus === 'REJECTED'
                            ? 'bg-rose-50 text-rose-700 border-rose-200'
                            : 'bg-emerald-50 text-emerald-700 border-emerald-200'
                        }`}
                      >
                        {v.approvalStatus}
                      </span>
                    </td>
                    <td className="py-3 px-4 text-right whitespace-nowrap">
                      <div className="inline-flex gap-1">
                        <button
                          type="button"
                          onClick={() => {
                            setSelected(v);
                            setDecision('REGULARIZED');
                            setHrRemarks(v.hrRemarks || '');
                          }}
                          className="px-2.5 py-1 rounded-lg bg-emerald-50 hover:bg-emerald-100 text-emerald-800 font-bold cursor-pointer inline-flex items-center gap-1"
                        >
                          <ShieldCheck size={12} /> Regularize
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setSelected(v);
                            setDecision('APPROVED');
                            setHrRemarks(v.hrRemarks || '');
                          }}
                          className="px-2 py-1 rounded-lg bg-slate-100 hover:bg-slate-200 text-[#0B1F3A] font-bold cursor-pointer"
                          title="Approve Exception"
                        >
                          <CheckCircle2 size={12} />
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setSelected(v);
                            setDecision('REJECTED');
                            setHrRemarks(v.hrRemarks || '');
                          }}
                          className="px-2 py-1 rounded-lg bg-rose-50 hover:bg-rose-100 text-rose-700 font-bold cursor-pointer"
                          title="Reject Exception"
                        >
                          <XCircle size={12} />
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

      {selected && typeof document !== 'undefined' &&
        createPortal(
          <div className="fixed inset-0 z-[85] bg-slate-900/60 flex items-center justify-center p-4">
            <form
              onSubmit={handleSubmitDecision}
              className="bg-white rounded-2xl border border-slate-200 shadow-2xl w-full max-w-md overflow-hidden text-xs"
            >
              <div className="bg-[#0B1F3A] px-5 py-4 text-white flex items-center justify-between">
                <div>
                  <h3 className="text-sm font-extrabold">Review Violation ({decision})</h3>
                  <p className="text-[11px] text-slate-300">
                    {selected.employeeName} • {selected.attendanceDate}
                  </p>
                </div>
                <button type="button" onClick={() => setSelected(null)} className="cursor-pointer">
                  <X size={15} />
                </button>
              </div>
              <div className="p-5 space-y-3">
                <div>
                  <label className="block font-bold text-slate-700 mb-1">Decision</label>
                  <select
                    value={decision}
                    onChange={(e) => setDecision(e.target.value as any)}
                    className="w-full h-9 px-3 rounded-xl border border-slate-200 font-bold"
                  >
                    <option value="REGULARIZED">Regularize (No Penalty)</option>
                    <option value="APPROVED">Approve Exception</option>
                    <option value="REJECTED">Reject</option>
                  </select>
                </div>
                <div>
                  <label className="block font-bold text-slate-700 mb-1">
                    HR Remarks <span className="text-rose-500">*</span>
                  </label>
                  <textarea
                    required
                    rows={3}
                    value={hrRemarks}
                    onChange={(e) => setHrRemarks(e.target.value)}
                    placeholder="Enter verification note..."
                    className="w-full p-3 rounded-xl border border-slate-200"
                  />
                </div>
              </div>
              <div className="px-5 py-3 bg-slate-50 border-t border-slate-200 flex justify-end gap-2">
                <button type="button" onClick={() => setSelected(null)} className="px-3 py-1.5 rounded-lg border font-bold cursor-pointer">
                  Cancel
                </button>
                <button type="submit" className="px-4 py-1.5 rounded-lg bg-[#0B1F3A] text-[#F5D061] font-extrabold cursor-pointer">
                  Submit
                </button>
              </div>
            </form>
          </div>,
          document.body
        )}
    </div>
  );
};

export default LateEarlyManagementPage;
