// ──────────────────────────────────────────────────
// Golden Leaf Finance — Detailed Attendance Reports (13 Report Suites)
// Live Database Preview + PDF, Excel, CSV & Print Exports
// ──────────────────────────────────────────────────

import React, { useMemo, useState } from 'react';
import { FileText } from 'lucide-react';
import { useAuthStore } from '../../../store';
import { getStoredBranches } from '../../../services/branchService';
import { getStoredLeaveRequests } from '../../../services/leaveService';
import {
  buildMonthlyAttendanceMatrix,
  formatMinutesToDuration,
  formatTimeDisplay,
  getActiveAttendanceEmployees,
  getCorrectionRequests,
  getDailyAttendanceRegister,
  getHRAttendanceAuditLogs,
  getISTTodayDateStr,
  getLateEarlyViolations,
  getOvertimeRecords,
  getPayrollAttendanceSummariesForPeriod,
} from '../../../services/hrAttendanceService';
import { type AttendanceExportPayload } from '../../../utils/hrAttendanceExport';
import {
  ExportActionGroup,
  HRAttendanceHeaderBar,
  useHRAttendanceRealtime,
} from './HRAttendanceShared';

type ReportKind =
  | 'daily'
  | 'monthly'
  | 'employee'
  | 'department'
  | 'branch'
  | 'late'
  | 'early'
  | 'absent'
  | 'leave'
  | 'overtime'
  | 'missing_checkout'
  | 'payroll_summary'
  | 'correction_audit';

const REPORT_LIST: Array<{ id: ReportKind; label: string }> = [
  { id: 'daily', label: '1. Daily Attendance Report' },
  { id: 'monthly', label: '2. Monthly Attendance Report' },
  { id: 'employee', label: '3. Employee Attendance Report' },
  { id: 'department', label: '4. Department-wise Attendance Report' },
  { id: 'branch', label: '5. Branch-wise Attendance Report' },
  { id: 'late', label: '6. Late Arrival Report' },
  { id: 'early', label: '7. Early Exit Report' },
  { id: 'absent', label: '8. Absent Employees Report' },
  { id: 'leave', label: '9. Leave & OD Report' },
  { id: 'overtime', label: '10. Overtime Report' },
  { id: 'missing_checkout', label: '11. Missing Check-out Report' },
  { id: 'payroll_summary', label: '12. Payroll Attendance Summary' },
  { id: 'correction_audit', label: '13. Attendance Correction Audit Report' },
];

export const AttendanceReportsPage: React.FC = () => {
  const user = useAuthStore((s) => s.user);
  const actorRole = user?.customClaims?.role;
  const { tick, conn, isSyncing, triggerSync } = useHRAttendanceRealtime();

  const today = getISTTodayDateStr();
  const [reportKind, setReportKind] = useState<ReportKind>('daily');
  const [dateFrom, setDateFrom] = useState(today);
  const [dateTo, setDateTo] = useState(today);
  const [period, setPeriod] = useState(today.slice(0, 7));
  const [branchId, setBranchId] = useState('all');
  const [employeeId, setEmployeeId] = useState('all');

  const branches = useMemo(() => getStoredBranches(), [tick]);
  const employees = useMemo(() => getActiveAttendanceEmployees(actorRole), [actorRole, tick]);

  const reportPayload: AttendanceExportPayload = useMemo(() => {
    const reg = getDailyAttendanceRegister({
      dateFrom,
      dateTo,
      branchId,
      actorRole,
    });
    const scopedReg = employeeId === 'all' ? reg : reg.filter((r) => r.employeeId === employeeId);

    switch (reportKind) {
      case 'daily':
      case 'employee':
        return {
          fileName: `${reportKind}_attendance_${dateFrom}_${dateTo}`,
          title: reportKind === 'employee' ? 'Employee Attendance Report' : 'Daily Attendance Report',
          subtitle: `${dateFrom} to ${dateTo} • Rows: ${scopedReg.length}`,
          headers: ['Emp ID', 'Name', 'Department', 'Branch', 'Date', 'In', 'Out', 'Worked', 'Late (m)', 'Status', 'Source'],
          rows: scopedReg.map((r) => [
            r.employeeCode,
            r.employeeName,
            r.department,
            r.branchName,
            r.attendanceDate,
            formatTimeDisplay(r.actualCheckIn),
            formatTimeDisplay(r.actualCheckOut),
            formatMinutesToDuration(r.totalWorkingMinutes),
            r.lateMinutes,
            r.primaryStatus,
            r.attendanceSource,
          ]),
        };

      case 'monthly': {
        const matrix = buildMonthlyAttendanceMatrix(period, { branchId, actorRole });
        return {
          fileName: `monthly_attendance_${period}`,
          title: `Monthly Attendance Report (${period})`,
          subtitle: `Employees: ${matrix.rows.length}`,
          headers: ['Emp ID', 'Name', 'Department', 'Branch', 'Scheduled', 'Present', 'Absent', 'Paid Leave', 'Unpaid Leave', 'Half Day', 'Payable', 'OT Hrs', 'LOP', '%'],
          rows: matrix.rows.map((r) => [
            r.employeeCode,
            r.employeeName,
            r.department,
            r.branchName,
            r.scheduledWorkingDays,
            r.presentDays,
            r.absentDays,
            r.paidLeaveDays,
            r.unpaidLeaveDays,
            r.halfDays,
            r.payableDays,
            r.overtimeHours,
            r.lopDays,
            `${r.attendancePercentage}%`,
          ]),
        };
      }

      case 'department': {
        const byDept = new Map<string, { present: number; absent: number; late: number; leave: number; hours: number }>();
        for (const r of scopedReg) {
          const cur = byDept.get(r.department) || { present: 0, absent: 0, late: 0, leave: 0, hours: 0 };
          if (r.primaryStatus === 'Present' || r.primaryStatus === 'Working') cur.present++;
          else if (r.primaryStatus === 'Absent') cur.absent++;
          else if (r.primaryStatus === 'On Leave') cur.leave++;
          if (r.lateMinutes > 0) cur.late++;
          cur.hours += r.totalWorkingMinutes / 60;
          byDept.set(r.department, cur);
        }
        return {
          fileName: `department_attendance_${dateFrom}_${dateTo}`,
          title: 'Department-wise Attendance Report',
          subtitle: `${dateFrom} to ${dateTo}`,
          headers: ['Department', 'Present', 'Absent', 'On Leave', 'Late Arrivals', 'Total Hours'],
          rows: Array.from(byDept.entries()).map(([d, s]) => [d, s.present, s.absent, s.leave, s.late, Math.round(s.hours * 10) / 10]),
        };
      }

      case 'branch': {
        const byBranch = new Map<string, { present: number; absent: number; late: number; leave: number; hours: number }>();
        for (const r of scopedReg) {
          const cur = byBranch.get(r.branchName) || { present: 0, absent: 0, late: 0, leave: 0, hours: 0 };
          if (r.primaryStatus === 'Present' || r.primaryStatus === 'Working') cur.present++;
          else if (r.primaryStatus === 'Absent') cur.absent++;
          else if (r.primaryStatus === 'On Leave') cur.leave++;
          if (r.lateMinutes > 0) cur.late++;
          cur.hours += r.totalWorkingMinutes / 60;
          byBranch.set(r.branchName, cur);
        }
        return {
          fileName: `branch_attendance_${dateFrom}_${dateTo}`,
          title: 'Branch-wise Attendance Report',
          subtitle: `${dateFrom} to ${dateTo}`,
          headers: ['Branch', 'Present', 'Absent', 'On Leave', 'Late Arrivals', 'Total Hours'],
          rows: Array.from(byBranch.entries()).map(([b, s]) => [b, s.present, s.absent, s.leave, s.late, Math.round(s.hours * 10) / 10]),
        };
      }

      case 'late': {
        const lateList = getLateEarlyViolations({ branchId, actorRole }).filter((v) => v.lateMinutes > 0);
        return {
          fileName: `late_arrival_report_${today}`,
          title: 'Late Arrival Report',
          subtitle: `Violations: ${lateList.length}`,
          headers: ['Emp ID', 'Employee Name', 'Branch', 'Date', 'Shift', 'Check-in', 'Late (m)', 'Status', 'Remarks'],
          rows: lateList.map((v) => [v.employeeId, v.employeeName, v.branchName, v.attendanceDate, v.shiftTiming, formatTimeDisplay(v.actualCheckIn), v.lateMinutes, v.approvalStatus, v.hrRemarks || '—']),
        };
      }

      case 'early': {
        const earlyList = getLateEarlyViolations({ branchId, actorRole }).filter((v) => v.earlyExitMinutes > 0);
        return {
          fileName: `early_exit_report_${today}`,
          title: 'Early Exit Report',
          subtitle: `Violations: ${earlyList.length}`,
          headers: ['Emp ID', 'Employee Name', 'Branch', 'Date', 'Shift', 'Check-out', 'Early Exit (m)', 'Status', 'Remarks'],
          rows: earlyList.map((v) => [v.employeeId, v.employeeName, v.branchName, v.attendanceDate, v.shiftTiming, formatTimeDisplay(v.actualCheckOut), v.earlyExitMinutes, v.approvalStatus, v.hrRemarks || '—']),
        };
      }

      case 'absent': {
        const abs = scopedReg.filter((r) => r.primaryStatus === 'Absent');
        return {
          fileName: `absent_employees_${dateFrom}_${dateTo}`,
          title: 'Absent Employees Report',
          subtitle: `${dateFrom} to ${dateTo} • Count: ${abs.length}`,
          headers: ['Emp ID', 'Employee Name', 'Department', 'Branch', 'Date', 'Shift', 'Remarks'],
          rows: abs.map((r) => [r.employeeCode, r.employeeName, r.department, r.branchName, r.attendanceDate, r.assignedShiftName, r.hrRemarks || 'No punch before cutoff']),
        };
      }

      case 'leave': {
        const leaves = getStoredLeaveRequests().filter((l) => l.startDate <= dateTo && l.endDate >= dateFrom);
        return {
          fileName: `leave_report_${dateFrom}_${dateTo}`,
          title: 'Leave & On-Duty Report',
          subtitle: `Records: ${leaves.length}`,
          headers: ['Emp ID', 'Employee Name', 'Branch', 'Type', 'Start Date', 'End Date', 'Days', 'Status'],
          rows: leaves.map((l) => [l.employeeId, l.employeeName, l.branchName, l.leaveType, l.startDate, l.endDate, l.durationDays, l.status]),
        };
      }

      case 'overtime': {
        const ot = getOvertimeRecords({ branchId, actorRole });
        return {
          fileName: `overtime_report_${today}`,
          title: 'Overtime Report',
          subtitle: `Requests: ${ot.length}`,
          headers: ['Emp ID', 'Employee Name', 'Branch', 'Date', 'Worked', 'OT Mins', 'Approved Mins', 'Status', 'Remarks'],
          rows: ot.map((o) => [o.employeeId, o.employeeName, o.branchName, o.attendanceDate, formatMinutesToDuration(o.workedMinutes), o.overtimeMinutes, o.approvedMinutes, o.status, o.hrRemarks || '—']),
        };
      }

      case 'missing_checkout': {
        const mc = scopedReg.filter((r) => r.primaryStatus === 'Missing Check-out');
        return {
          fileName: `missing_checkout_${dateFrom}_${dateTo}`,
          title: 'Missing Check-out Report',
          subtitle: `Pending Check-outs: ${mc.length}`,
          headers: ['Emp ID', 'Employee Name', 'Branch', 'Date', 'Check-in', 'Shift', 'Source'],
          rows: mc.map((r) => [r.employeeCode, r.employeeName, r.branchName, r.attendanceDate, formatTimeDisplay(r.actualCheckIn), r.assignedShiftName, r.attendanceSource]),
        };
      }

      case 'payroll_summary': {
        const sums = getPayrollAttendanceSummariesForPeriod(period, actorRole);
        return {
          fileName: `payroll_attendance_summary_${period}`,
          title: `Payroll Attendance Summary (${period})`,
          subtitle: `Period Lock: ${sums[0]?.periodLockStatus || 'DRAFT'}`,
          headers: ['Emp ID', 'Employee Name', 'Working Days', 'Present', 'Paid Leave', 'Unpaid Leave', 'Half Days', 'Approved OT Hrs', 'Payable Days', 'LOP Days', 'Lock'],
          rows: sums.map((s) => [s.employeeId, s.employeeName, s.totalWorkingDays, s.presentDays, s.paidLeaveDays, s.unpaidLeaveDays, s.halfDays, s.approvedOvertimeHours, s.payableDays, s.lopDays, s.periodLockStatus]),
        };
      }

      case 'correction_audit': {
        const corrs = getCorrectionRequests(actorRole);
        const audits = getHRAttendanceAuditLogs(actorRole);
        return {
          fileName: `attendance_correction_audit_${today}`,
          title: 'Attendance Correction & Audit Report',
          subtitle: `Corrections: ${corrs.length} • Audit Events: ${audits.length}`,
          headers: ['Timestamp', 'Employee', 'Type / Action', 'Date', 'Status', 'Remarks / Reason'],
          rows: [
            ...corrs.map((c) => [c.requestedAt.slice(0, 10), c.employeeName, c.correctionType, c.attendanceDate, c.status, c.hrRemarks || c.reason]),
            ...audits.slice(0, 50).map((a) => [a.timestamp.slice(0, 10), a.employeeName || a.entityId, a.action, a.attendanceDate || '—', 'AUDITED', a.reason]),
          ],
        };
      }
    }
  }, [reportKind, dateFrom, dateTo, period, branchId, employeeId, actorRole, today, tick]);

  return (
    <div className="space-y-5 font-jakarta pb-10">
      <HRAttendanceHeaderBar
        title="Detailed Attendance Reports"
        subtitle="13 production attendance, compliance, overtime & payroll summary reports with PDF, Excel, CSV & Print exports."
        conn={conn}
        isSyncing={isSyncing}
        onSync={triggerSync}
      />

      <div className="bg-white rounded-2xl border border-slate-200 p-4 space-y-3 shadow-xs text-xs">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
          <div className="lg:col-span-2">
            <label className="block text-[10px] font-bold uppercase text-slate-500 mb-1">Select Report</label>
            <select
              value={reportKind}
              onChange={(e) => setReportKind(e.target.value as ReportKind)}
              className="w-full h-9 px-3 rounded-xl border border-slate-200 font-bold text-[#0B1F3A] bg-slate-50"
            >
              {REPORT_LIST.map((r) => (
                <option key={r.id} value={r.id}>{r.label}</option>
              ))}
            </select>
          </div>

          {reportKind === 'monthly' || reportKind === 'payroll_summary' ? (
            <div>
              <label className="block text-[10px] font-bold uppercase text-slate-500 mb-1">Month</label>
              <input type="month" value={period} onChange={(e) => setPeriod(e.target.value)} className="w-full h-9 px-3 rounded-xl border border-slate-200 font-bold" />
            </div>
          ) : (
            <>
              <div>
                <label className="block text-[10px] font-bold uppercase text-slate-500 mb-1">From Date</label>
                <input type="date" value={dateFrom} onChange={(e) => setDateFrom(e.target.value)} className="w-full h-9 px-3 rounded-xl border border-slate-200 font-bold" />
              </div>
              <div>
                <label className="block text-[10px] font-bold uppercase text-slate-500 mb-1">To Date</label>
                <input type="date" value={dateTo} onChange={(e) => setDateTo(e.target.value)} className="w-full h-9 px-3 rounded-xl border border-slate-200 font-bold" />
              </div>
            </>
          )}

          <div>
            <label className="block text-[10px] font-bold uppercase text-slate-500 mb-1">Branch</label>
            <select value={branchId} onChange={(e) => setBranchId(e.target.value)} className="w-full h-9 px-3 rounded-xl border border-slate-200 font-bold bg-slate-50">
              <option value="all">All Branches</option>
              {branches.map((b) => (
                <option key={b.id} value={b.id}>{b.name}</option>
              ))}
            </select>
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
          <div className="flex items-center gap-2">
            {reportKind === 'employee' && (
              <select value={employeeId} onChange={(e) => setEmployeeId(e.target.value)} className="h-8 px-3 rounded-lg border border-slate-200 font-bold bg-slate-50">
                <option value="all">All Employees</option>
                {employees.map((e) => (
                  <option key={e.employeeId} value={e.employeeId}>{e.name} ({e.employeeId})</option>
                ))}
              </select>
            )}
            <span className="text-[11px] text-slate-500 font-semibold">
              Previewing {reportPayload.rows.length} genuine database record(s)
            </span>
          </div>

          <ExportActionGroup buildPayload={() => reportPayload} />
        </div>
      </div>

      {/* Preview Table */}
      <div className="bg-white rounded-2xl border border-slate-200 overflow-hidden shadow-xs">
        {reportPayload.rows.length === 0 ? (
          <div className="p-12 text-center space-y-1.5">
            <FileText size={30} className="mx-auto text-slate-300" />
            <p className="text-sm font-extrabold text-[#0B1F3A]">No Records Found for Selected Report &amp; Filters</p>
            <p className="text-xs text-slate-500">Exports faithfully mirror filtered database records without placeholder rows.</p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs min-w-[820px]">
              <thead className="bg-[#0B1F3A] text-[#F5D061] text-[10.5px] font-bold uppercase">
                <tr>
                  {reportPayload.headers.map((h) => (
                    <th key={h} className="py-3 px-3 whitespace-nowrap">{h}</th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {reportPayload.rows.slice(0, 200).map((row, idx) => (
                  <tr key={idx} className="hover:bg-slate-50">
                    {row.map((cell, cIdx) => (
                      <td key={cIdx} className="py-2.5 px-3 font-manrope whitespace-nowrap">
                        {cell}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
};

export default AttendanceReportsPage;
