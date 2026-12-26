// ──────────────────────────────────────────────────
// Golden Leaf Finance — Monthly Attendance Management Matrix
// Sticky Employee Columns & Date Headers • Abbreviations (P,A,L,HD,WO,H,WFH,MC)
// Monthly Totals, Period Approval & Lock, Excel/CSV Export
// ──────────────────────────────────────────────────

import React, { useMemo, useState } from 'react';
import {
  CheckCircle2,
  FileSpreadsheet,
  Lock,
  Search,
  Unlock,
  Download,
} from 'lucide-react';
import { useAuthStore, useUIStore } from '../../../store';
import { getStoredBranches } from '../../../services/branchService';
import type { MonthlyDayAbbreviation } from '../../../types/hrAttendance.types';
import {
  buildMonthlyAttendanceMatrix,
  getActiveAttendanceEmployees,
  getISTTodayDateStr,
  getMonthlyLockStatus,
  reviewAndFinalizeMonthlyAttendance,
} from '../../../services/hrAttendanceService';
import { exportAttendanceCSV, exportAttendanceExcel } from '../../../utils/hrAttendanceExport';
import {
  HRAttendanceHeaderBar,
  HREmployeeAttendanceProfileModal,
  useHRAttendanceRealtime,
} from './HRAttendanceShared';

const CODE_STYLES: Record<MonthlyDayAbbreviation, string> = {
  P: 'bg-emerald-50 text-emerald-800 border-emerald-200',
  A: 'bg-rose-50 text-rose-700 border-rose-200',
  L: 'bg-purple-50 text-purple-700 border-purple-200',
  HD: 'bg-amber-50 text-amber-800 border-amber-200',
  WO: 'bg-slate-100 text-slate-600 border-slate-200',
  H: 'bg-blue-50 text-blue-700 border-blue-200',
  WFH: 'bg-indigo-50 text-indigo-700 border-indigo-200',
  MC: 'bg-rose-100 text-rose-800 border-rose-300',
  '-': 'bg-white text-slate-300 border-slate-100',
};

export const MonthlyAttendancePage: React.FC = () => {
  const user = useAuthStore((s) => s.user);
  const addToast = useUIStore((s) => s.addToast);
  const actorRole = user?.customClaims?.role;
  const { tick, conn, isSyncing, triggerSync } = useHRAttendanceRealtime();

  const [period, setPeriod] = useState(() => getISTTodayDateStr().slice(0, 7));
  const [branchId, setBranchId] = useState('all');
  const [department, setDepartment] = useState('all');
  const [search, setSearch] = useState('');
  const [profileEmpId, setProfileEmpId] = useState<string | null>(null);
  const [reopenReason, setReopenReason] = useState('');
  const [showReopenBox, setShowReopenBox] = useState(false);

  const branches = useMemo(() => getStoredBranches(), [tick]);
  const departments = useMemo(() => {
    const s = new Set<string>();
    getActiveAttendanceEmployees(actorRole).forEach((e) => s.add(e.department));
    return Array.from(s).sort();
  }, [actorRole, tick]);

  const matrix = useMemo(
    () => buildMonthlyAttendanceMatrix(period, { branchId, department, search, actorRole }),
    [period, branchId, department, search, actorRole, tick]
  );

  const periodLock = useMemo(() => getMonthlyLockStatus(period), [period, tick]);

  const handleFinalize = (action: 'REVIEW' | 'APPROVE' | 'LOCK' | 'REOPEN') => {
    if (!user) return;
    try {
      const updated = reviewAndFinalizeMonthlyAttendance(
        { period, action, reason: action === 'REOPEN' ? reopenReason : undefined },
        user
      );
      addToast({
        type: 'success',
        title: `Period ${updated.status}`,
        message: `Monthly attendance for ${period} marked as ${updated.status}.`,
      });
      setShowReopenBox(false);
      setReopenReason('');
    } catch (err: any) {
      addToast({ type: 'error', title: 'Action Failed', message: err?.message });
    }
  };

  const buildMatrixExport = () => ({
    fileName: `Monthly_Attendance_Matrix_${period}`,
    title: `Monthly Attendance Matrix (${period})`,
    subtitle: `Period Status: ${periodLock.status} • Employees: ${matrix.rows.length}`,
    headers: [
      'Employee ID',
      'Employee Name',
      'Department',
      'Branch',
      ...matrix.dates.map((d) => d.slice(8)),
      'Scheduled Days',
      'Present Days',
      'Absent Days',
      'Paid Leave',
      'Unpaid Leave',
      'Half Days',
      'Payable Days',
      'Overtime Hrs',
      'LOP Days',
    ],
    rows: matrix.rows.map((r) => [
      r.employeeCode,
      r.employeeName,
      r.department,
      r.branchName,
      ...matrix.dates.map((d) => r.dayCodes[d] || '-'),
      r.scheduledWorkingDays,
      r.presentDays,
      r.absentDays,
      r.paidLeaveDays,
      r.unpaidLeaveDays,
      r.halfDays,
      r.payableDays,
      r.overtimeHours,
      r.lopDays,
    ]),
  });

  return (
    <div className="space-y-5 font-jakarta pb-10">
      <HRAttendanceHeaderBar
        title="Monthly Attendance Management"
        subtitle="Full month attendance matrix, payable days, LOP & overtime reconciliation for payroll finalization."
        conn={conn}
        isSyncing={isSyncing}
        onSync={triggerSync}
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <span className="px-3 py-1.5 rounded-xl bg-white/10 border border-[#D4AF37]/40 text-[#F5D061] text-xs font-extrabold">
              Period Status: {periodLock.status}
            </span>
          </div>
        }
      />

      {/* Controls & Finalization */}
      <div className="bg-white rounded-2xl border border-slate-200 p-4 space-y-3 shadow-xs">
        <div className="flex flex-wrap items-center gap-3">
          <div>
            <label className="block text-[10px] font-bold uppercase text-slate-500 mb-1">Month</label>
            <input
              type="month"
              value={period}
              onChange={(e) => setPeriod(e.target.value)}
              className="h-9 px-3 rounded-xl border border-slate-200 text-xs font-bold text-[#0B1F3A]"
            />
          </div>
          <div>
            <label className="block text-[10px] font-bold uppercase text-slate-500 mb-1">Branch</label>
            <select
              value={branchId}
              onChange={(e) => setBranchId(e.target.value)}
              className="h-9 px-3 rounded-xl border border-slate-200 text-xs font-bold bg-slate-50"
            >
              <option value="all">All Branches</option>
              {branches.map((b) => (
                <option key={b.id} value={b.id}>{b.name}</option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-[10px] font-bold uppercase text-slate-500 mb-1">Department</label>
            <select
              value={department}
              onChange={(e) => setDepartment(e.target.value)}
              className="h-9 px-3 rounded-xl border border-slate-200 text-xs font-bold bg-slate-50"
            >
              <option value="all">All Departments</option>
              {departments.map((d) => (
                <option key={d} value={d}>{d}</option>
              ))}
            </select>
          </div>
          <div className="flex-1 min-w-[200px]">
            <label className="block text-[10px] font-bold uppercase text-slate-500 mb-1">Search</label>
            <div className="relative">
              <Search size={14} className="absolute left-3 top-2.5 text-slate-400" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Employee name or ID..."
                className="w-full h-9 pl-8 pr-3 rounded-xl border border-slate-200 text-xs"
              />
            </div>
          </div>

          <div className="flex items-end gap-2 ml-auto">
            <button
              type="button"
              onClick={() => exportAttendanceCSV(buildMatrixExport())}
              className="h-9 px-3 rounded-xl bg-slate-100 hover:bg-slate-200 text-[#0B1F3A] text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
            >
              <Download size={13} /> CSV
            </button>
            <button
              type="button"
              onClick={() => exportAttendanceExcel(buildMatrixExport())}
              className="h-9 px-3 rounded-xl bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 text-emerald-800 text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
            >
              <FileSpreadsheet size={13} /> Excel
            </button>
          </div>
        </div>

        {/* Monthly Approval & Lock Bar */}
        <div className="pt-3 border-t border-slate-100 flex flex-wrap items-center justify-between gap-3 text-xs">
          <div className="flex flex-wrap gap-2 text-[10.5px] font-bold">
            {[
              ['P', 'Present'],
              ['A', 'Absent'],
              ['L', 'Leave'],
              ['HD', 'Half Day'],
              ['WO', 'Week Off'],
              ['H', 'Holiday'],
              ['WFH', 'WFH'],
              ['MC', 'Missing Check-out'],
            ].map(([code, label]) => (
              <span key={code} className={`px-2 py-0.5 rounded border ${CODE_STYLES[code as MonthlyDayAbbreviation]}`}>
                {code} = {label}
              </span>
            ))}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {periodLock.status !== 'LOCKED' ? (
              <>
                <button
                  type="button"
                  onClick={() => handleFinalize('REVIEW')}
                  className="px-3 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-[#0B1F3A] font-bold cursor-pointer"
                >
                  Mark Reviewed
                </button>
                <button
                  type="button"
                  onClick={() => handleFinalize('APPROVE')}
                  className="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white font-bold inline-flex items-center gap-1 cursor-pointer"
                >
                  <CheckCircle2 size={13} /> Approve for Payroll
                </button>
                <button
                  type="button"
                  onClick={() => handleFinalize('LOCK')}
                  className="px-3 py-1.5 rounded-lg bg-[#0B1F3A] hover:bg-[#142B4E] text-[#F5D061] font-extrabold inline-flex items-center gap-1 cursor-pointer"
                >
                  <Lock size={13} /> Lock Attendance
                </button>
              </>
            ) : (
              <button
                type="button"
                onClick={() => setShowReopenBox((p) => !p)}
                className="px-3 py-1.5 rounded-lg bg-amber-50 hover:bg-amber-100 border border-amber-300 text-amber-900 font-bold inline-flex items-center gap-1 cursor-pointer"
              >
                <Unlock size={13} /> Authorized Reopen
              </button>
            )}
          </div>
        </div>

        {showReopenBox && (
          <div className="p-3 rounded-xl bg-amber-50 border border-amber-200 flex flex-wrap items-center gap-2 text-xs">
            <input
              type="text"
              value={reopenReason}
              onChange={(e) => setReopenReason(e.target.value)}
              placeholder="Enter authorization reason to reopen locked attendance period..."
              className="flex-1 min-w-[240px] h-9 px-3 rounded-lg border border-amber-300 bg-white"
            />
            <button
              type="button"
              onClick={() => handleFinalize('REOPEN')}
              className="h-9 px-4 rounded-lg bg-amber-700 text-white font-bold cursor-pointer"
            >
              Confirm Reopen
            </button>
          </div>
        )}
      </div>

      {/* Sticky Monthly Matrix */}
      <div className="bg-white rounded-2xl border border-slate-200 shadow-xs overflow-hidden">
        {matrix.rows.length === 0 ? (
          <div className="p-12 text-center text-xs text-slate-500">
            No active employee records found for {period}.
          </div>
        ) : (
          <div className="overflow-x-auto max-h-[68vh] custom-scrollbar">
            <table className="w-full text-left text-[11px] border-collapse">
              <thead className="sticky top-0 z-20 bg-[#0B1F3A] text-[#F5D061] font-bold">
                <tr>
                  <th className="sticky left-0 z-30 bg-[#0B1F3A] py-3 px-3 min-w-[180px] border-r border-[#243E66]">
                    Employee
                  </th>
                  {matrix.dates.map((d) => (
                    <th key={d} className="py-2.5 px-1.5 text-center min-w-[34px] border-r border-[#1F365B] font-manrope">
                      {d.slice(8)}
                    </th>
                  ))}
                  <th className="py-2.5 px-2 text-center bg-[#12294A] whitespace-nowrap">Sched</th>
                  <th className="py-2.5 px-2 text-center bg-[#12294A]">P</th>
                  <th className="py-2.5 px-2 text-center bg-[#12294A]">A</th>
                  <th className="py-2.5 px-2 text-center bg-[#12294A] whitespace-nowrap">Paid L</th>
                  <th className="py-2.5 px-2 text-center bg-[#12294A] whitespace-nowrap">Unpaid L</th>
                  <th className="py-2.5 px-2 text-center bg-[#12294A]">HD</th>
                  <th className="py-2.5 px-2 text-center bg-[#12294A] whitespace-nowrap">Payable</th>
                  <th className="py-2.5 px-2 text-center bg-[#12294A] whitespace-nowrap">OT (h)</th>
                  <th className="py-2.5 px-2 text-center bg-[#12294A]">LOP</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {matrix.rows.map((r) => (
                  <tr key={r.employeeId} className="hover:bg-slate-50/70">
                    <td className="sticky left-0 z-10 bg-white py-2 px-3 border-r border-slate-200">
                      <button
                        type="button"
                        onClick={() => setProfileEmpId(r.employeeId)}
                        className="text-left hover:underline cursor-pointer"
                      >
                        <div className="font-bold text-[#0B1F3A] truncate max-w-[165px]">
                          {r.employeeName}
                        </div>
                        <div className="text-[10px] text-slate-500 font-manrope">
                          {r.employeeCode} • {r.branchName}
                        </div>
                      </button>
                    </td>
                    {matrix.dates.map((d) => {
                      const code = r.dayCodes[d] || '-';
                      return (
                        <td key={d} className="p-1 text-center border-r border-slate-100">
                          <span
                            className={`inline-block w-7 py-0.5 rounded border text-[10px] font-extrabold ${CODE_STYLES[code]}`}
                          >
                            {code}
                          </span>
                        </td>
                      );
                    })}
                    <td className="py-2 px-2 text-center font-manrope font-bold">{r.scheduledWorkingDays}</td>
                    <td className="py-2 px-2 text-center font-manrope font-bold text-emerald-700">{r.presentDays}</td>
                    <td className="py-2 px-2 text-center font-manrope font-bold text-rose-700">{r.absentDays}</td>
                    <td className="py-2 px-2 text-center font-manrope font-bold text-purple-700">{r.paidLeaveDays}</td>
                    <td className="py-2 px-2 text-center font-manrope font-bold text-rose-600">{r.unpaidLeaveDays}</td>
                    <td className="py-2 px-2 text-center font-manrope font-bold text-amber-700">{r.halfDays}</td>
                    <td className="py-2 px-2 text-center font-manrope font-extrabold text-[#0B1F3A] bg-[#FAF8F3]">{r.payableDays}</td>
                    <td className="py-2 px-2 text-center font-manrope font-bold text-violet-700">{r.overtimeHours}</td>
                    <td className="py-2 px-2 text-center font-manrope font-extrabold text-rose-700">{r.lopDays}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      <HREmployeeAttendanceProfileModal
        employeeId={profileEmpId}
        initialPeriod={period}
        onClose={() => setProfileEmpId(null)}
      />
    </div>
  );
};

export default MonthlyAttendancePage;
