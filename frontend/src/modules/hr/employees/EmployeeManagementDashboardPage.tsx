// ──────────────────────────────────────────────────
// Golden Leaf Finance — Centralized Employee Management Dashboard
// 15 Clickable Workforce KPIs, Branch & Dept Breakdowns, Real-Time Charts & Audit Feed
// ──────────────────────────────────────────────────

import React, { useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  Tooltip,
  CartesianGrid,
} from 'recharts';
import {
  AlertTriangle,
  Building2,
  CalendarOff,
  CheckCircle2,
  Clock,
  FileWarning,
  ShieldAlert,
  UserCheck,
  UserMinus,
  UserPlus,
  Users,
  XCircle,
} from 'lucide-react';
import { useAuthStore, useUIStore } from '../../../store';
import { isAdminOrSuperAdminRole } from '../../../types/auth.types';
import {
  getEmployeeLifecycleAuditLogs,
  getEmployeeManagementKPIs,
} from '../../../services/hrEmployeeManagementService';
import { HREmployeeHeaderBar, useHREmployeeSync } from './HREmployeeShared';

export const EmployeeManagementDashboardPage: React.FC = () => {
  const navigate = useNavigate();
  const user = useAuthStore((s) => s.user);
  const selectedBranchId = useUIStore((s) => s.selectedBranchId);
  const actorRole = user?.customClaims?.role;

  const [branchId, setBranchId] = useState<string>(selectedBranchId || 'all');
  const { tick, isSyncing, triggerSync } = useHREmployeeSync();

  const { kpis, branchStats, departmentStats } = useMemo(() => {
    void tick;
    return getEmployeeManagementKPIs(actorRole, branchId);
  }, [actorRole, branchId, tick]);

  const recentAudits = useMemo(() => {
    void tick;
    return getEmployeeLifecycleAuditLogs(actorRole).slice(0, 8);
  }, [actorRole, tick]);

  const kpiCards = [
    {
      label: 'Total Employees',
      value: kpis.totalEmployees,
      icon: <Users size={16} />,
      accent: 'bg-[#0B1F3A] text-white border-[#0B1F3A]',
      to: '/employee-management/directory',
    },
    {
      label: 'Active Employees',
      value: kpis.activeEmployees,
      icon: <UserCheck size={16} />,
      accent: 'bg-emerald-50 text-emerald-900 border-emerald-200',
      to: '/employee-management/directory?status=active',
    },
    {
      label: 'Inactive Employees',
      value: kpis.inactiveEmployees,
      icon: <UserMinus size={16} />,
      accent: 'bg-slate-100 text-slate-800 border-slate-300',
      to: '/employee-management/directory?status=inactive',
    },
    {
      label: 'Present Today',
      value: kpis.presentToday,
      icon: <CheckCircle2 size={16} />,
      accent: 'bg-emerald-50 text-emerald-800 border-emerald-200',
      to: '/employee-management/attendance-live',
    },
    {
      label: 'Absent Today',
      value: kpis.absentToday,
      icon: <XCircle size={16} />,
      accent: 'bg-rose-50 text-rose-800 border-rose-200',
      to: '/employee-management/attendance-register',
    },
    {
      label: 'Employees on Leave',
      value: kpis.employeesOnLeave,
      icon: <CalendarOff size={16} />,
      accent: 'bg-purple-50 text-purple-900 border-purple-200',
      to: '/employee-management/leave',
    },
    {
      label: 'Late Check-ins',
      value: kpis.lateCheckIns,
      icon: <Clock size={16} />,
      accent: 'bg-amber-50 text-amber-900 border-amber-200',
      to: '/employee-management/late-early',
    },
    {
      label: 'Currently Working',
      value: kpis.currentlyWorking,
      icon: <Users size={16} />,
      accent: 'bg-sky-50 text-sky-900 border-sky-200',
      to: '/employee-management/attendance-live',
    },
    {
      label: 'New Joiners',
      value: kpis.newJoiners,
      icon: <UserPlus size={16} />,
      accent: 'bg-[#FAF8F3] text-[#7A5A0B] border-[#E6D5A7]',
      to: '/employee-management/onboarding',
    },
    {
      label: 'On Probation',
      value: kpis.employeesOnProbation,
      icon: <Users size={16} />,
      accent: 'bg-indigo-50 text-indigo-900 border-indigo-200',
      to: '/employee-management/directory?status=probation',
    },
    {
      label: 'Serving Notice Period',
      value: kpis.servingNoticePeriod,
      icon: <AlertTriangle size={16} />,
      accent: 'bg-orange-50 text-orange-900 border-orange-200',
      to: '/employee-management/directory?status=notice_period',
    },
    {
      label: 'Pending KYC Verification',
      value: kpis.pendingKycVerification,
      icon: <ShieldAlert size={16} />,
      accent: 'bg-amber-50 text-amber-900 border-amber-200',
      to: '/employee-management/master-kyc',
    },
    {
      label: 'Pending Leave Approvals',
      value: kpis.pendingLeaveApprovals,
      icon: <CalendarOff size={16} />,
      accent: 'bg-violet-50 text-violet-900 border-violet-200',
      to: '/employee-management/leave',
    },
    {
      label: 'Pending Corrections',
      value: kpis.pendingAttendanceCorrections,
      icon: <FileWarning size={16} />,
      accent: 'bg-rose-50 text-rose-900 border-rose-200',
      to: '/employee-management/attendance-corrections',
    },
    {
      label: 'Pending Exit Requests',
      value: kpis.pendingExitRequests,
      icon: <UserMinus size={16} />,
      accent: 'bg-rose-50 text-rose-900 border-rose-200',
      to: '/employee-management/exit',
    },
  ];

  return (
    <div className="space-y-5">
      <HREmployeeHeaderBar
        title="Employee Management Dashboard"
        subtitle="Centralized real-time workforce overview, attendance pulse, KYC status, leave approvals & exit lifecycle."
        branchId={branchId}
        onBranchChange={setBranchId}
        isSyncing={isSyncing}
        onSync={triggerSync}
        actions={
          isAdminOrSuperAdminRole(actorRole) ? (
            <button
              type="button"
              onClick={() => navigate('/employee-management/onboarding')}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#D4AF37] hover:bg-[#c5a02c] text-[#0B1F3A] text-xs font-extrabold cursor-pointer transition-colors"
            >
              <UserPlus size={14} />
              <span>Onboard Employee</span>
            </button>
          ) : (
            <button
              type="button"
              onClick={() => navigate('/employee-management/offer-letters')}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-white/10 hover:bg-white/20 text-white text-xs font-bold cursor-pointer transition-colors"
            >
              <CheckCircle2 size={14} />
              <span>Track Offer Letters</span>
            </button>
          )
        }
      />

      {/* 15 Clickable Real-Time KPI Cards */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3">
        {kpiCards.map((card) => (
          <button
            key={card.label}
            type="button"
            onClick={() => navigate(card.to)}
            className={`text-left rounded-2xl border p-4 shadow-xs hover:shadow-md transition-all cursor-pointer group ${card.accent}`}
          >
            <div className="flex items-center justify-between gap-2">
              <span className="text-[11px] font-bold uppercase tracking-wider opacity-85 line-clamp-1">
                {card.label}
              </span>
              <span className="opacity-80 group-hover:scale-110 transition-transform">{card.icon}</span>
            </div>
            <div className="mt-2 text-2xl font-extrabold">{card.value}</div>
            <p className="text-[10px] opacity-70 mt-1 font-semibold">Click to open filtered records →</p>
          </button>
        ))}
      </div>

      {/* Branch-Wise & Department-Wise Breakdown */}
      <div className="grid grid-cols-1 xl:grid-cols-2 gap-5">
        <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-xs space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-extrabold text-[#0B1F3A] flex items-center gap-2">
              <Building2 size={16} className="text-[#D4AF37]" />
              <span>Branch-Wise Workforce Distribution</span>
            </h2>
            <span className="text-xs font-semibold text-slate-500">{branchStats.length} Branches</span>
          </div>

          <div className="h-56 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={branchStats}>
                <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                <XAxis dataKey="branchCode" tick={{ fontSize: 11, fill: '#334155' }} />
                <YAxis tick={{ fontSize: 11, fill: '#334155' }} allowDecimals={false} />
                <Tooltip />
                <Bar dataKey="total" name="Total Staff" fill="#0B1F3A" radius={[6, 6, 0, 0]} />
                <Bar dataKey="presentToday" name="Present Today" fill="#D4AF37" radius={[6, 6, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>

          <div className="overflow-x-auto border border-slate-200 rounded-xl">
            <table className="w-full text-xs text-left">
              <thead className="bg-slate-50 text-slate-600 sticky top-0">
                <tr>
                  <th className="p-2.5">Branch</th>
                  <th className="p-2.5">Total</th>
                  <th className="p-2.5">Active</th>
                  <th className="p-2.5">Present</th>
                  <th className="p-2.5">Pending KYC</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {branchStats.map((b) => (
                  <tr
                    key={b.branchId}
                    onClick={() => navigate(`/employee-management/directory?branch=${encodeURIComponent(b.branchId)}`)}
                    className="hover:bg-slate-50 cursor-pointer"
                  >
                    <td className="p-2.5 font-bold text-[#0B1F3A]">{b.branchName}</td>
                    <td className="p-2.5 font-bold">{b.total}</td>
                    <td className="p-2.5 text-emerald-700 font-semibold">{b.active}</td>
                    <td className="p-2.5 text-sky-700 font-semibold">{b.presentToday}</td>
                    <td className="p-2.5 text-amber-700 font-semibold">{b.pendingKyc}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>

        {/* Department Breakdown & Recent Audit Events */}
        <div className="space-y-5">
          <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-xs">
            <h2 className="text-sm font-extrabold text-[#0B1F3A] mb-3">Department-Wise Headcount</h2>
            {departmentStats.length === 0 ? (
              <p className="text-xs text-slate-500">No active employee departments recorded yet.</p>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {departmentStats.map((d) => (
                  <div
                    key={d.department}
                    className="rounded-xl border border-slate-200 bg-slate-50/70 p-3 flex items-center justify-between"
                  >
                    <div>
                      <p className="text-xs font-extrabold text-[#0B1F3A]">{d.department}</p>
                      <p className="text-[11px] text-slate-500 mt-0.5">
                        Active: {d.active} • Present: {d.presentToday}
                      </p>
                    </div>
                    <span className="px-2.5 py-1 rounded-lg bg-[#0B1F3A] text-[#F5D061] text-xs font-extrabold">
                      {d.total}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-xs">
            <h2 className="text-sm font-extrabold text-[#0B1F3A] mb-3">Recent Employee Lifecycle Audit Activity</h2>
            {recentAudits.length === 0 ? (
              <p className="text-xs text-slate-500">No lifecycle audit entries recorded yet.</p>
            ) : (
              <div className="space-y-2 max-h-60 overflow-y-auto">
                {recentAudits.map((a) => (
                  <div key={a.id} className="rounded-xl border border-slate-100 bg-slate-50/60 px-3 py-2 text-xs">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-bold text-[#0B1F3A]">{a.action}</span>
                      <span className="text-[10px] text-slate-500">{a.timestamp.slice(0, 16).replace('T', ' ')}</span>
                    </div>
                    <p className="text-slate-600 mt-0.5">{a.summary}</p>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};

export default EmployeeManagementDashboardPage;
