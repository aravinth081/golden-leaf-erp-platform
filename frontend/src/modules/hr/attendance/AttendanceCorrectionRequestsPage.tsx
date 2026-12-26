// ──────────────────────────────────────────────────
// Golden Leaf Finance — Attendance Correction Requests & Audit
// Preserves Original Attendance Snapshot • Approve / Reject / Request Info
// ──────────────────────────────────────────────────

import React, { useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import { CheckCircle2, FileWarning, HelpCircle, Plus, ScrollText, X, XCircle } from 'lucide-react';
import { useAuthStore, useUIStore } from '../../../store';
import type {
  AttendanceCorrectionRequest,
  AttendancePrimaryStatus,
  CorrectionRequestType,
} from '../../../types/hrAttendance.types';
import {
  formatTimeDisplay,
  getActiveAttendanceEmployees,
  getCorrectionRequests,
  getHRAttendanceAuditLogs,
  getISTTodayDateStr,
  reviewCorrectionRequest,
  submitCorrectionRequest,
} from '../../../services/hrAttendanceService';
import { HRAttendanceHeaderBar, useHRAttendanceRealtime } from './HRAttendanceShared';

export const AttendanceCorrectionRequestsPage: React.FC = () => {
  const user = useAuthStore((s) => s.user);
  const addToast = useUIStore((s) => s.addToast);
  const actorRole = user?.customClaims?.role;
  const { tick, conn, isSyncing, triggerSync } = useHRAttendanceRealtime();

  const [tab, setTab] = useState<'requests' | 'audit'>('requests');
  const [statusFilter, setStatusFilter] = useState('all');
  const [showSubmitModal, setShowSubmitModal] = useState(false);
  const [reviewTarget, setReviewTarget] = useState<{
    item: AttendanceCorrectionRequest;
    decision: 'APPROVED' | 'REJECTED' | 'INFO_REQUESTED';
  } | null>(null);
  const [hrRemarks, setHrRemarks] = useState('');

  const employees = useMemo(() => getActiveAttendanceEmployees(actorRole), [actorRole, tick]);
  const [empId, setEmpId] = useState('');
  const [attDate, setAttDate] = useState(() => getISTTodayDateStr());
  const [corrType, setCorrType] = useState<CorrectionRequestType>('MISSING_CHECK_OUT');
  const [reqIn, setReqIn] = useState('09:30');
  const [reqOut, setReqOut] = useState('18:30');
  const [reqStatus, setReqStatus] = useState<AttendancePrimaryStatus>('Present');
  const [reason, setReason] = useState('');

  const requests = useMemo(() => {
    const list = getCorrectionRequests(actorRole);
    if (statusFilter === 'all') return list;
    return list.filter((c) => c.status === statusFilter);
  }, [actorRole, statusFilter, tick]);

  const auditLogs = useMemo(() => getHRAttendanceAuditLogs(actorRole), [actorRole, tick]);

  const handleSubmitCorrection = (e: React.FormEvent) => {
    e.preventDefault();
    if (!user) return;
    const emp = employees.find((x) => x.employeeId === (empId || employees[0]?.employeeId));
    if (!emp) return;
    try {
      submitCorrectionRequest(
        {
          employeeId: emp.employeeId,
          employeeName: emp.name,
          branchId: emp.branchId,
          branchName: emp.branchName,
          department: emp.department,
          attendanceDate: attDate,
          correctionType: corrType,
          requestedCheckIn: reqIn,
          requestedCheckOut: reqOut,
          requestedStatus: reqStatus,
          reason,
        },
        user
      );
      addToast({ type: 'success', title: 'Correction Submitted', message: `Correction logged for ${emp.name}.` });
      setShowSubmitModal(false);
      setReason('');
    } catch (err: any) {
      addToast({ type: 'error', title: 'Submission Failed', message: err?.message });
    }
  };

  const handleReviewDecision = (e: React.FormEvent) => {
    e.preventDefault();
    if (!reviewTarget || !user) return;
    try {
      reviewCorrectionRequest(
        {
          correctionId: reviewTarget.item.id,
          decision: reviewTarget.decision,
          hrRemarks,
        },
        user
      );
      addToast({
        type: 'success',
        title: `Correction ${reviewTarget.decision}`,
        message: `Updated ${reviewTarget.item.employeeName} (${reviewTarget.item.attendanceDate}).`,
      });
      setReviewTarget(null);
      setHrRemarks('');
    } catch (err: any) {
      addToast({ type: 'error', title: 'Action Failed', message: err?.message });
    }
  };

  return (
    <div className="space-y-5 font-jakarta pb-10">
      <HRAttendanceHeaderBar
        title="Attendance Correction Requests"
        subtitle="Review original snapshots vs requested times, approve/reject regularizations & inspect immutable audit logs."
        conn={conn}
        isSyncing={isSyncing}
        onSync={triggerSync}
        actions={
          <button
            type="button"
            disabled={employees.length === 0}
            onClick={() => setShowSubmitModal(true)}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#D4AF37] text-[#0B1F3A] text-xs font-extrabold cursor-pointer disabled:opacity-50"
          >
            <Plus size={14} /> New Correction Request
          </button>
        }
      />

      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex gap-2">
          <button
            type="button"
            onClick={() => setTab('requests')}
            className={`px-3.5 py-2 rounded-xl text-xs font-bold border cursor-pointer inline-flex items-center gap-1.5 ${
              tab === 'requests' ? 'bg-[#0B1F3A] text-[#F5D061] border-[#0B1F3A]' : 'bg-white text-slate-700 border-slate-200'
            }`}
          >
            <FileWarning size={14} /> Correction Requests ({requests.length})
          </button>
          <button
            type="button"
            onClick={() => setTab('audit')}
            className={`px-3.5 py-2 rounded-xl text-xs font-bold border cursor-pointer inline-flex items-center gap-1.5 ${
              tab === 'audit' ? 'bg-[#0B1F3A] text-[#F5D061] border-[#0B1F3A]' : 'bg-white text-slate-700 border-slate-200'
            }`}
          >
            <ScrollText size={14} /> Immutable Audit History ({auditLogs.length})
          </button>
        </div>

        {tab === 'requests' && (
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="h-9 px-3 rounded-xl border border-slate-200 text-xs font-bold bg-white"
          >
            <option value="all">All Statuses</option>
            <option value="PENDING">Pending</option>
            <option value="INFO_REQUESTED">Additional Info Requested</option>
            <option value="APPROVED">Approved</option>
            <option value="REJECTED">Rejected</option>
          </select>
        )}
      </div>

      {tab === 'requests' ? (
        <div className="bg-white rounded-2xl border border-slate-200 overflow-hidden shadow-xs">
          {requests.length === 0 ? (
            <div className="p-12 text-center text-xs text-slate-500">
              No attendance correction requests found.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs min-w-[980px]">
                <thead className="bg-[#0B1F3A] text-[#F5D061] text-[10.5px] font-bold uppercase">
                  <tr>
                    <th className="py-3 px-4">Employee</th>
                    <th className="py-3 px-4">Date &amp; Type</th>
                    <th className="py-3 px-4">Original Record</th>
                    <th className="py-3 px-4">Requested Change</th>
                    <th className="py-3 px-4">Reason</th>
                    <th className="py-3 px-4">Status</th>
                    <th className="py-3 px-4 text-right">HR Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {requests.map((c) => (
                    <tr key={c.id} className="hover:bg-slate-50">
                      <td className="py-3 px-4">
                        <div className="font-bold text-[#0B1F3A]">{c.employeeName}</div>
                        <div className="text-[10.5px] text-slate-500">{c.branchName} • {c.department}</div>
                      </td>
                      <td className="py-3 px-4">
                        <div className="font-manrope font-bold">{c.attendanceDate}</div>
                        <div className="text-[10.5px] text-slate-500">{c.correctionType.replace(/_/g, ' ')}</div>
                      </td>
                      <td className="py-3 px-4 text-[11px] text-slate-600">
                        <div>Status: <strong>{c.originalSnapshot.primaryStatus || 'None'}</strong></div>
                        <div className="font-manrope">
                          {formatTimeDisplay(c.originalSnapshot.actualCheckIn)} &rarr;{' '}
                          {formatTimeDisplay(c.originalSnapshot.actualCheckOut)}
                        </div>
                      </td>
                      <td className="py-3 px-4 text-[11px] text-[#0B1F3A]">
                        <div>Status: <strong>{c.requestedStatus || 'Present'}</strong></div>
                        <div className="font-manrope font-bold">
                          {c.requestedCheckIn || '—'} &rarr; {c.requestedCheckOut || '—'}
                        </div>
                      </td>
                      <td className="py-3 px-4 text-[11px] text-slate-600 max-w-[220px]">
                        <div>{c.reason}</div>
                        {c.hrRemarks && <div className="text-[#0B1F3A] font-semibold mt-0.5">HR: {c.hrRemarks}</div>}
                      </td>
                      <td className="py-3 px-4">
                        <span
                          className={`px-2 py-0.5 rounded-full text-[10px] font-bold border ${
                            c.status === 'PENDING'
                              ? 'bg-amber-50 text-amber-800 border-amber-200'
                              : c.status === 'APPROVED'
                              ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                              : c.status === 'INFO_REQUESTED'
                              ? 'bg-sky-50 text-sky-700 border-sky-200'
                              : 'bg-rose-50 text-rose-700 border-rose-200'
                          }`}
                        >
                          {c.status}
                        </span>
                      </td>
                      <td className="py-3 px-4 text-right whitespace-nowrap">
                        <div className="inline-flex gap-1">
                          <button
                            type="button"
                            onClick={() => {
                              setReviewTarget({ item: c, decision: 'APPROVED' });
                              setHrRemarks('Verified & approved attendance correction');
                            }}
                            className="px-2.5 py-1 rounded-lg bg-emerald-50 hover:bg-emerald-100 text-emerald-800 font-bold inline-flex items-center gap-1 cursor-pointer"
                          >
                            <CheckCircle2 size={12} /> Approve
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setReviewTarget({ item: c, decision: 'INFO_REQUESTED' });
                              setHrRemarks('');
                            }}
                            className="px-2 py-1 rounded-lg bg-sky-50 hover:bg-sky-100 text-sky-800 font-bold cursor-pointer"
                            title="Request Additional Information"
                          >
                            <HelpCircle size={12} />
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setReviewTarget({ item: c, decision: 'REJECTED' });
                              setHrRemarks('');
                            }}
                            className="px-2 py-1 rounded-lg bg-rose-50 hover:bg-rose-100 text-rose-700 font-bold cursor-pointer"
                            title="Reject"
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
      ) : (
        <div className="bg-white rounded-2xl border border-slate-200 overflow-hidden shadow-xs">
          {auditLogs.length === 0 ? (
            <div className="p-10 text-center text-xs text-slate-500">No attendance audit entries recorded yet.</div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs min-w-[820px]">
                <thead className="bg-slate-50 border-b border-slate-200 text-[10.5px] font-bold uppercase text-slate-600">
                  <tr>
                    <th className="py-2.5 px-4">Timestamp</th>
                    <th className="py-2.5 px-4">Actor</th>
                    <th className="py-2.5 px-4">Action</th>
                    <th className="py-2.5 px-4">Entity / Employee</th>
                    <th className="py-2.5 px-4">Reason</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {auditLogs.slice(0, 100).map((log) => (
                    <tr key={log.id} className="hover:bg-slate-50">
                      <td className="py-2.5 px-4 font-manrope whitespace-nowrap">{formatTimeDisplay(log.timestamp)} • {log.timestamp.slice(0, 10)}</td>
                      <td className="py-2.5 px-4 font-semibold">{log.actorName} ({log.actorRole})</td>
                      <td className="py-2.5 px-4 font-bold text-[#0B1F3A]">{log.action}</td>
                      <td className="py-2.5 px-4">{log.employeeName || log.entityId}</td>
                      <td className="py-2.5 px-4 text-slate-600">{log.reason}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* Submit Modal */}
      {showSubmitModal && typeof document !== 'undefined' &&
        createPortal(
          <div className="fixed inset-0 z-[85] bg-slate-900/60 flex items-center justify-center p-4">
            <form onSubmit={handleSubmitCorrection} className="bg-white rounded-2xl border border-slate-200 w-full max-w-md overflow-hidden text-xs">
              <div className="bg-[#0B1F3A] px-5 py-4 text-white flex justify-between items-center">
                <h3 className="text-sm font-extrabold">Submit Correction Request</h3>
                <button type="button" onClick={() => setShowSubmitModal(false)} className="cursor-pointer"><X size={15} /></button>
              </div>
              <div className="p-5 space-y-3">
                <div>
                  <label className="block font-bold mb-1">Employee</label>
                  <select
                    value={empId || employees[0]?.employeeId || ''}
                    onChange={(e) => setEmpId(e.target.value)}
                    className="w-full h-9 px-3 rounded-xl border border-slate-200 font-bold"
                  >
                    {employees.map((e) => (
                      <option key={e.employeeId} value={e.employeeId}>{e.name} ({e.employeeId})</option>
                    ))}
                  </select>
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block font-bold mb-1">Attendance Date</label>
                    <input type="date" value={attDate} onChange={(e) => setAttDate(e.target.value)} className="w-full h-9 px-3 rounded-xl border border-slate-200" />
                  </div>
                  <div>
                    <label className="block font-bold mb-1">Correction Type</label>
                    <select value={corrType} onChange={(e) => setCorrType(e.target.value as CorrectionRequestType)} className="w-full h-9 px-3 rounded-xl border border-slate-200 font-semibold">
                      <option value="MISSING_CHECK_IN">Missing Check-in</option>
                      <option value="MISSING_CHECK_OUT">Missing Check-out</option>
                      <option value="INCORRECT_TIME">Incorrect Time</option>
                      <option value="INCORRECT_STATUS">Incorrect Status</option>
                      <option value="DEVICE_CONNECTIVITY">Device / Connectivity Issue</option>
                    </select>
                  </div>
                </div>
                <div className="grid grid-cols-3 gap-2">
                  <div>
                    <label className="block font-bold mb-1">Req. In</label>
                    <input type="time" value={reqIn} onChange={(e) => setReqIn(e.target.value)} className="w-full h-9 px-2 rounded-xl border border-slate-200" />
                  </div>
                  <div>
                    <label className="block font-bold mb-1">Req. Out</label>
                    <input type="time" value={reqOut} onChange={(e) => setReqOut(e.target.value)} className="w-full h-9 px-2 rounded-xl border border-slate-200" />
                  </div>
                  <div>
                    <label className="block font-bold mb-1">Status</label>
                    <select value={reqStatus} onChange={(e) => setReqStatus(e.target.value as AttendancePrimaryStatus)} className="w-full h-9 px-2 rounded-xl border border-slate-200 font-semibold">
                      <option value="Present">Present</option>
                      <option value="Half Day">Half Day</option>
                      <option value="On Leave">On Leave</option>
                    </select>
                  </div>
                </div>
                <div>
                  <label className="block font-bold mb-1">Reason *</label>
                  <textarea required rows={3} value={reason} onChange={(e) => setReason(e.target.value)} className="w-full p-3 rounded-xl border border-slate-200" />
                </div>
              </div>
              <div className="px-5 py-3 bg-slate-50 border-t flex justify-end gap-2">
                <button type="button" onClick={() => setShowSubmitModal(false)} className="px-3 py-1.5 rounded-lg border font-bold cursor-pointer">Cancel</button>
                <button type="submit" className="px-4 py-1.5 rounded-lg bg-[#0B1F3A] text-[#F5D061] font-extrabold cursor-pointer">Submit</button>
              </div>
            </form>
          </div>,
          document.body
        )}

      {/* Review Modal */}
      {reviewTarget && typeof document !== 'undefined' &&
        createPortal(
          <div className="fixed inset-0 z-[85] bg-slate-900/60 flex items-center justify-center p-4">
            <form onSubmit={handleReviewDecision} className="bg-white rounded-2xl border border-slate-200 w-full max-w-md overflow-hidden text-xs">
              <div className="bg-[#0B1F3A] px-5 py-4 text-white flex justify-between items-center">
                <h3 className="text-sm font-extrabold">{reviewTarget.decision.replace(/_/g, ' ')}</h3>
                <button type="button" onClick={() => setReviewTarget(null)} className="cursor-pointer"><X size={15} /></button>
              </div>
              <div className="p-5 space-y-3">
                <div className="p-3 rounded-xl bg-slate-50 border border-slate-200 text-[11px]">
                  <strong>{reviewTarget.item.employeeName}</strong> • {reviewTarget.item.attendanceDate}<br />
                  Original snapshot preserved automatically upon approval.
                </div>
                <div>
                  <label className="block font-bold mb-1">HR Remarks *</label>
                  <textarea required rows={3} value={hrRemarks} onChange={(e) => setHrRemarks(e.target.value)} className="w-full p-3 rounded-xl border border-slate-200" />
                </div>
              </div>
              <div className="px-5 py-3 bg-slate-50 border-t flex justify-end gap-2">
                <button type="button" onClick={() => setReviewTarget(null)} className="px-3 py-1.5 rounded-lg border font-bold cursor-pointer">Cancel</button>
                <button type="submit" className="px-4 py-1.5 rounded-lg bg-[#0B1F3A] text-[#F5D061] font-extrabold cursor-pointer">Confirm</button>
              </div>
            </form>
          </div>,
          document.body
        )}
    </div>
  );
};

export default AttendanceCorrectionRequestsPage;
