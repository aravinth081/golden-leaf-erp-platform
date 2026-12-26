// ──────────────────────────────────────────────────
// Golden Leaf Finance — HR Leave Management Workspace
// Integrates Existing Leave & OD Workflows • Leave Balances
// Department-wise Leave Calendar • Automatic Payroll & Register Sync
// ──────────────────────────────────────────────────

import React, { useMemo, useState } from 'react';
import { Calendar, CheckCircle2, Users } from 'lucide-react';
import { useAuthStore } from '../../../store';
import {
  getLeaveBalance,
  getStoredLeaveRequests,
} from '../../../services/leaveService';
import {
  getActiveAttendanceEmployees,
  getISTTodayDateStr,
  getMonthDates,
} from '../../../services/hrAttendanceService';
import { LeaveODPanel } from '../../attendance/LeaveODPanel';
import { HRAttendanceHeaderBar, useHRAttendanceRealtime } from './HRAttendanceShared';

export const HRLeaveManagementPage: React.FC = () => {
  const user = useAuthStore((s) => s.user);
  const actorRole = user?.customClaims?.role;
  const { tick, conn, isSyncing, triggerSync } = useHRAttendanceRealtime();

  const [tab, setTab] = useState<'requests' | 'balances' | 'calendar'>('requests');
  const [period, setPeriod] = useState(() => getISTTodayDateStr().slice(0, 7));

  const employees = useMemo(() => getActiveAttendanceEmployees(actorRole), [actorRole, tick]);
  const allLeaveRequests = useMemo(() => getStoredLeaveRequests(), [tick]);

  const approvedLeavesInMonth = useMemo(() => {
    const start = `${period}-01`;
    const end = `${period}-31`;
    return allLeaveRequests.filter(
      (l) => l.status === 'APPROVED' && l.endDate >= start && l.startDate <= end
    );
  }, [allLeaveRequests, period]);

  const deptLeaveSummary = useMemo(() => {
    const map = new Map<string, { dept: string; approvedCount: number; days: number; pendingCount: number }>();
    for (const emp of employees) {
      if (!map.has(emp.department)) {
        map.set(emp.department, { dept: emp.department, approvedCount: 0, days: 0, pendingCount: 0 });
      }
    }
    for (const l of allLeaveRequests) {
      const emp = employees.find(
        (e) =>
          e.employeeId.toLowerCase() === String(l.employeeId || '').toLowerCase() ||
          e.name.toLowerCase() === String(l.employeeName || '').toLowerCase()
      );
      const dept = emp?.department || 'Operations';
      const cur = map.get(dept) || { dept, approvedCount: 0, days: 0, pendingCount: 0 };
      if (l.status === 'APPROVED' && l.startDate.startsWith(period)) {
        cur.approvedCount++;
        cur.days += l.durationDays || 1;
      } else if (l.status === 'PENDING_BRANCH_MANAGER' || l.status === 'PENDING_ADMIN') {
        cur.pendingCount++;
      }
      map.set(dept, cur);
    }
    return Array.from(map.values());
  }, [employees, allLeaveRequests, period]);

  const dates = useMemo(() => getMonthDates(period), [period]);

  return (
    <div className="space-y-5 font-jakarta pb-10">
      <HRAttendanceHeaderBar
        title="Leave & On-Duty Management"
        subtitle="Approved leaves automatically synchronize with Daily Registers, Monthly Matrix & Payroll Payable Days."
        conn={conn}
        isSyncing={isSyncing}
        onSync={triggerSync}
      />

      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => setTab('requests')}
            className={`px-3.5 py-2 rounded-xl text-xs font-bold border inline-flex items-center gap-1.5 cursor-pointer ${
              tab === 'requests' ? 'bg-[#0B1F3A] text-[#F5D061] border-[#0B1F3A]' : 'bg-white text-slate-700 border-slate-200'
            }`}
          >
            <CheckCircle2 size={14} /> Applications &amp; Approval Workflow
          </button>
          <button
            type="button"
            onClick={() => setTab('balances')}
            className={`px-3.5 py-2 rounded-xl text-xs font-bold border inline-flex items-center gap-1.5 cursor-pointer ${
              tab === 'balances' ? 'bg-[#0B1F3A] text-[#F5D061] border-[#0B1F3A]' : 'bg-white text-slate-700 border-slate-200'
            }`}
          >
            <Users size={14} /> Employee Leave Balances ({employees.length})
          </button>
          <button
            type="button"
            onClick={() => setTab('calendar')}
            className={`px-3.5 py-2 rounded-xl text-xs font-bold border inline-flex items-center gap-1.5 cursor-pointer ${
              tab === 'calendar' ? 'bg-[#0B1F3A] text-[#F5D061] border-[#0B1F3A]' : 'bg-white text-slate-700 border-slate-200'
            }`}
          >
            <Calendar size={14} /> Department Leave Calendar
          </button>
        </div>

        <input
          type="month"
          value={period}
          onChange={(e) => setPeriod(e.target.value)}
          className="h-9 px-3 rounded-xl border border-slate-200 text-xs font-bold bg-white"
        />
      </div>

      {tab === 'requests' && <LeaveODPanel />}

      {tab === 'balances' && (
        <div className="bg-white rounded-2xl border border-slate-200 overflow-hidden shadow-xs">
          {employees.length === 0 ? (
            <div className="p-10 text-center text-xs text-slate-500">No active employees enrolled.</div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs min-w-[780px]">
                <thead className="bg-[#0B1F3A] text-[#F5D061] text-[10.5px] font-bold uppercase">
                  <tr>
                    <th className="py-3 px-4">Employee</th>
                    <th className="py-3 px-4">Branch &amp; Dept</th>
                    <th className="py-3 px-4">Casual Leave (Used / Total)</th>
                    <th className="py-3 px-4">Sick Leave (Used / Total)</th>
                    <th className="py-3 px-4">Annual Balance</th>
                    <th className="py-3 px-4">OD Days (Month)</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {employees.map((emp) => {
                    const bal = getLeaveBalance(emp.employeeId, emp.name);
                    return (
                      <tr key={emp.employeeId} className="hover:bg-slate-50">
                        <td className="py-2.5 px-4">
                          <div className="font-bold text-[#0B1F3A]">{emp.name}</div>
                          <div className="text-[10.5px] text-slate-500 font-manrope">{emp.employeeId}</div>
                        </td>
                        <td className="py-2.5 px-4">{emp.branchName} • {emp.department}</td>
                        <td className="py-2.5 px-4 font-manrope">
                          {bal.casualLeave.used} / {bal.casualLeave.total} ({bal.casualLeave.remaining} left)
                        </td>
                        <td className="py-2.5 px-4 font-manrope">
                          {bal.sickLeave.used} / {bal.sickLeave.total} ({bal.sickLeave.remaining} left)
                        </td>
                        <td className="py-2.5 px-4 font-manrope font-bold text-emerald-700">
                          {bal.totalAnnualLeave.remaining} / {bal.totalAnnualLeave.total} days
                        </td>
                        <td className="py-2.5 px-4 font-manrope font-bold text-[#0B1F3A]">
                          {bal.onDutyDaysThisMonth}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {tab === 'calendar' && (
        <div className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            {deptLeaveSummary.map((d) => (
              <div key={d.dept} className="bg-white rounded-2xl border border-slate-200 p-4 text-xs shadow-xs">
                <div className="font-extrabold text-[#0B1F3A]">{d.dept}</div>
                <div className="mt-1.5 text-slate-600">
                  Approved Requests: <strong>{d.approvedCount}</strong> ({d.days} days) • Pending: <strong>{d.pendingCount}</strong>
                </div>
              </div>
            ))}
          </div>

          <div className="bg-white rounded-2xl border border-slate-200 p-4 overflow-x-auto shadow-xs">
            <h3 className="text-xs font-extrabold uppercase text-[#0B1F3A] mb-3">
              Approved Leave &amp; OD Schedule ({period})
            </h3>
            {approvedLeavesInMonth.length === 0 ? (
              <p className="text-xs text-slate-500">No approved leave or OD requests for {period}.</p>
            ) : (
              <table className="w-full text-left text-xs min-w-[700px]">
                <thead className="bg-slate-50 border-b text-[10.5px] font-bold uppercase text-slate-600">
                  <tr>
                    <th className="py-2 px-3">Employee</th>
                    <th className="py-2 px-3">Leave / OD Type</th>
                    <th className="py-2 px-3">Dates</th>
                    <th className="py-2 px-3">Days</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {approvedLeavesInMonth.map((l) => (
                    <tr key={l.id}>
                      <td className="py-2 px-3 font-bold text-[#0B1F3A]">{l.employeeName} ({l.branchName})</td>
                      <td className="py-2 px-3">{l.leaveType}</td>
                      <td className="py-2 px-3 font-manrope">{l.startDate} &rarr; {l.endDate}</td>
                      <td className="py-2 px-3 font-manrope font-bold">{l.durationDays}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
            <div className="text-[11px] text-slate-400 mt-3">Calendar Period Span: {dates[0]} to {dates[dates.length - 1]}</div>
          </div>
        </div>
      )}
    </div>
  );
};

export default HRLeaveManagementPage;
