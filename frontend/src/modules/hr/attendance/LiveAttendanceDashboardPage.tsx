// ──────────────────────────────────────────────────
// Golden Leaf Finance — Live Attendance Dashboard (HR Priority View)
// 17 Real-Time KPI Cards • Clickable Filtered Employee Lists • 8 Live Charts
// ──────────────────────────────────────────────────

import React, { useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  ResponsiveContainer,
  AreaChart,
  Area,
  BarChart,
  Bar,
  LineChart,
  Line,
  PieChart,
  Pie,
  Cell,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Legend,
} from 'recharts';
import {
  Activity,
  AlertTriangle,
  Briefcase,
  CalendarCheck,
  CheckCircle2,
  Clock,
  Coffee,
  FileWarning,
  Home,
  LogOut,
  MapPin,
  Percent,
  Timer,
  UserCheck,
  UserMinus,
  Users,
  X,
  XCircle,
} from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { useAuthStore } from '../../../store';
import { getStoredBranches } from '../../../services/branchService';
import { fetchStaffUsersFromSupabase } from '../../../services/staffService';
import type { UnifiedAttendanceRow } from '../../../types/hrAttendance.types';
import {
  computeAttendanceChartsData,
  computeLiveAttendanceKPIs,
  formatMinutesToDuration,
  formatTimeDisplay,
  getActiveAttendanceEmployees,
  getCorrectionRequests,
  getDailyAttendanceRegister,
  getISTTodayDateStr,
} from '../../../services/hrAttendanceService';
import {
  AttendanceStatusBadge,
  HRAttendanceHeaderBar,
  HREmployeeAttendanceProfileModal,
  useHRAttendanceRealtime,
} from './HRAttendanceShared';

type KpiFilterKey =
  | 'all'
  | 'scheduled'
  | 'present'
  | 'absent'
  | 'not_yet'
  | 'working'
  | 'leave'
  | 'late'
  | 'early'
  | 'checked_out'
  | 'on_break'
  | 'wfh'
  | 'field'
  | 'half_day'
  | 'overtime'
  | 'corrections'
  | 'percentage';

export const LiveAttendanceDashboardPage: React.FC = () => {
  const user = useAuthStore((s) => s.user);
  const navigate = useNavigate();
  const actorRole = user?.customClaims?.role;
  const { tick, conn, isSyncing, triggerSync } = useHRAttendanceRealtime();

  const [selectedDate, setSelectedDate] = useState<string>(() => getISTTodayDateStr());
  const [branchId, setBranchId] = useState<string>('all');
  const [department, setDepartment] = useState<string>('all');
  const [drilldownFilter, setDrilldownFilter] = useState<{ key: KpiFilterKey; label: string } | null>(null);
  const [profileEmpId, setProfileEmpId] = useState<string | null>(null);

  useEffect(() => {
    void fetchStaffUsersFromSupabase(actorRole).catch(() => {});
  }, [actorRole]);

  const branches = useMemo(() => getStoredBranches(), [tick]);
  const departments = useMemo(() => {
    const set = new Set<string>();
    for (const e of getActiveAttendanceEmployees(actorRole)) {
      if (e.department) set.add(e.department);
    }
    return Array.from(set).sort();
  }, [actorRole, tick]);

  const kpis = useMemo(
    () =>
      computeLiveAttendanceKPIs({
        date: selectedDate,
        branchId,
        department,
        actorRole,
      }),
    [selectedDate, branchId, department, actorRole, tick]
  );

  const todayRows = useMemo(
    () =>
      getDailyAttendanceRegister({
        date: selectedDate,
        branchId,
        department,
        actorRole,
      }),
    [selectedDate, branchId, department, actorRole, tick]
  );

  const charts = useMemo(
    () =>
      computeAttendanceChartsData({
        referenceDate: selectedDate,
        branchId,
        department,
        actorRole,
      }),
    [selectedDate, branchId, department, actorRole, tick]
  );

  const kpiCards: Array<{
    key: KpiFilterKey;
    label: string;
    value: string | number;
    icon: React.ReactNode;
    accent: string;
  }> = [
    { key: 'all', label: 'Total Active Employees', value: kpis.totalActiveEmployees, icon: <Users size={15} />, accent: 'border-slate-200 bg-white text-[#0B1F3A]' },
    { key: 'scheduled', label: 'Employees Scheduled Today', value: kpis.scheduledToday, icon: <CalendarCheck size={15} />, accent: 'border-slate-200 bg-white text-[#0B1F3A]' },
    { key: 'present', label: 'Present Today', value: kpis.presentToday, icon: <CheckCircle2 size={15} />, accent: 'border-emerald-200 bg-emerald-50/60 text-emerald-800' },
    { key: 'absent', label: 'Absent Today', value: kpis.absentToday, icon: <XCircle size={15} />, accent: 'border-rose-200 bg-rose-50/60 text-rose-800' },
    { key: 'not_yet', label: 'Not Yet Checked In', value: kpis.notYetCheckedIn, icon: <Clock size={15} />, accent: 'border-slate-200 bg-slate-50 text-slate-700' },
    { key: 'working', label: 'Currently Working', value: kpis.currentlyWorking, icon: <Activity size={15} />, accent: 'border-emerald-200 bg-emerald-50/40 text-emerald-800' },
    { key: 'leave', label: 'On Approved Leave', value: kpis.onApprovedLeave, icon: <UserMinus size={15} />, accent: 'border-purple-200 bg-purple-50/60 text-purple-800' },
    { key: 'late', label: 'Late Check-ins', value: kpis.lateCheckIns, icon: <AlertTriangle size={15} />, accent: 'border-orange-200 bg-orange-50/60 text-orange-800' },
    { key: 'early', label: 'Early Check-outs', value: kpis.earlyCheckOuts, icon: <LogOut size={15} />, accent: 'border-amber-200 bg-amber-50/60 text-amber-800' },
    { key: 'checked_out', label: 'Employees Checked Out', value: kpis.checkedOut, icon: <UserCheck size={15} />, accent: 'border-slate-200 bg-white text-[#0B1F3A]' },
    { key: 'on_break', label: 'Employees on Break', value: kpis.onBreak, icon: <Coffee size={15} />, accent: 'border-sky-200 bg-sky-50/60 text-sky-800' },
    { key: 'wfh', label: 'Work From Home', value: kpis.workFromHome, icon: <Home size={15} />, accent: 'border-indigo-200 bg-indigo-50/60 text-indigo-800' },
    { key: 'field', label: 'Field Employees', value: kpis.fieldEmployees, icon: <MapPin size={15} />, accent: 'border-teal-200 bg-teal-50/60 text-teal-800' },
    { key: 'half_day', label: 'Half-Day Employees', value: kpis.halfDayEmployees, icon: <Briefcase size={15} />, accent: 'border-amber-200 bg-amber-50/40 text-amber-800' },
    { key: 'overtime', label: 'Overtime Employees', value: kpis.overtimeEmployees, icon: <Timer size={15} />, accent: 'border-violet-200 bg-violet-50/60 text-violet-800' },
    { key: 'corrections', label: 'Pending Attendance Corrections', value: kpis.pendingCorrections, icon: <FileWarning size={15} />, accent: 'border-amber-300 bg-[#FAF6E8] text-[#7A5A0B]' },
    { key: 'percentage', label: "Today's Attendance %", value: `${kpis.attendancePercentage}%`, icon: <Percent size={15} />, accent: 'border-[#D4AF37]/50 bg-[#0B1F3A] text-[#F5D061]' },
  ];

  const drilldownRows: UnifiedAttendanceRow[] = useMemo(() => {
    if (!drilldownFilter) return [];
    const k = drilldownFilter.key;
    if (k === 'all' || k === 'percentage') return todayRows;
    if (k === 'scheduled') return todayRows.filter((r) => r.primaryStatus !== 'Holiday' && r.primaryStatus !== 'Week Off');
    if (k === 'present') return todayRows.filter((r) => r.primaryStatus === 'Present' || r.primaryStatus === 'Working' || r.primaryStatus === 'Late' || r.primaryStatus === 'Missing Check-out');
    if (k === 'absent') return todayRows.filter((r) => r.primaryStatus === 'Absent');
    if (k === 'not_yet') return todayRows.filter((r) => r.primaryStatus === 'Not Yet Checked In');
    if (k === 'working') return todayRows.filter((r) => r.primaryStatus === 'Working');
    if (k === 'leave') return todayRows.filter((r) => r.primaryStatus === 'On Leave');
    if (k === 'late') return todayRows.filter((r) => r.lateMinutes > 0 || r.secondaryTags.includes('Late'));
    if (k === 'early') return todayRows.filter((r) => r.earlyExitMinutes > 0 || r.secondaryTags.includes('Early Exit'));
    if (k === 'checked_out') return todayRows.filter((r) => Boolean(r.actualCheckOut) && (r.primaryStatus === 'Present' || r.primaryStatus === 'Half Day'));
    if (k === 'on_break') return todayRows.filter((r) => r.onActiveBreak);
    if (k === 'wfh') return todayRows.filter((r) => r.workMode === 'WFH' || r.secondaryTags.includes('WFH'));
    if (k === 'field') return todayRows.filter((r) => r.workMode === 'FIELD' || r.secondaryTags.includes('Field'));
    if (k === 'half_day') return todayRows.filter((r) => r.primaryStatus === 'Half Day');
    if (k === 'overtime') return todayRows.filter((r) => r.overtimeMinutes > 0);
    if (k === 'corrections') {
      const pendingEmpIds = new Set(
        getCorrectionRequests(actorRole)
          .filter((c) => c.status === 'PENDING' || c.status === 'INFO_REQUESTED')
          .map((c) => c.employeeId)
      );
      return todayRows.filter((r) => pendingEmpIds.has(r.employeeId));
    }
    return todayRows;
  }, [drilldownFilter, todayRows, actorRole]);

  const hasChartData = todayRows.length > 0;

  return (
    <div className="space-y-5 font-jakarta pb-10">
      <HRAttendanceHeaderBar
        title="Live Attendance Dashboard"
        subtitle="Real-time company-wide workforce attendance, shift compliance, leave & overtime analytics."
        conn={conn}
        isSyncing={isSyncing}
        onSync={triggerSync}
        actions={
          <button
            type="button"
            onClick={() => navigate('/employee-management/check-in-out')}
            className="px-3.5 py-2 rounded-xl bg-[#D4AF37] hover:bg-[#c5a02c] text-[#0B1F3A] text-xs font-extrabold cursor-pointer transition-colors"
          >
            Mark Check-in / Out
          </button>
        }
      />

      {/* Live Filters */}
      <div className="bg-white rounded-2xl border border-slate-200 p-4 flex flex-wrap items-center gap-3 shadow-xs">
        <div>
          <label className="block text-[10px] font-bold uppercase text-slate-500 mb-1">Attendance Date</label>
          <input
            type="date"
            value={selectedDate}
            onChange={(e) => setSelectedDate(e.target.value)}
            className="h-9 px-3 rounded-xl border border-slate-200 text-xs font-bold text-[#0B1F3A]"
          />
        </div>
        <div>
          <label className="block text-[10px] font-bold uppercase text-slate-500 mb-1">Branch</label>
          <select
            value={branchId}
            onChange={(e) => setBranchId(e.target.value)}
            className="h-9 px-3 rounded-xl border border-slate-200 text-xs font-bold text-[#0B1F3A] bg-slate-50"
          >
            <option value="all">All Branches</option>
            {branches.map((b) => (
              <option key={b.id} value={b.id}>
                {b.name}
              </option>
            ))}
          </select>
        </div>
        <div>
          <label className="block text-[10px] font-bold uppercase text-slate-500 mb-1">Department</label>
          <select
            value={department}
            onChange={(e) => setDepartment(e.target.value)}
            className="h-9 px-3 rounded-xl border border-slate-200 text-xs font-bold text-[#0B1F3A] bg-slate-50"
          >
            <option value="all">All Departments</option>
            {departments.map((d) => (
              <option key={d} value={d}>
                {d}
              </option>
            ))}
          </select>
        </div>
        <div className="ml-auto text-[11px] text-slate-500 font-semibold">
          Click any KPI card to view the filtered employee roster
        </div>
      </div>

      {/* 17 Real-Time KPI Cards */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
        {kpiCards.map((card) => (
          <button
            key={card.key}
            type="button"
            onClick={() => {
              if (card.key === 'corrections') {
                navigate('/employee-management/attendance-corrections');
                return;
              }
              setDrilldownFilter({ key: card.key, label: card.label });
            }}
            className={`text-left rounded-2xl border p-3.5 shadow-xs hover:shadow-md transition-all cursor-pointer group ${card.accent}`}
          >
            <div className="flex items-center justify-between gap-2">
              <span className="text-[10.5px] font-bold uppercase tracking-wider opacity-85 line-clamp-1">
                {card.label}
              </span>
              <span className="opacity-75 group-hover:scale-110 transition-transform">{card.icon}</span>
            </div>
            <div className="text-xl sm:text-2xl font-extrabold font-manrope mt-1.5 tabular-nums">
              {card.value}
            </div>
          </button>
        ))}
      </div>

      {/* Empty Truthful State or 8 Interactive Charts */}
      {!hasChartData ? (
        <div className="bg-white rounded-2xl border border-slate-200 p-12 text-center space-y-2">
          <Users size={36} className="mx-auto text-slate-300" />
          <h3 className="text-sm font-extrabold text-[#0B1F3A]">
            No Active Employees Found in Selected Scope
          </h3>
          <p className="text-xs text-slate-500 max-w-md mx-auto">
            Live attendance charts and metrics derive exclusively from active employees, assigned shifts,
            approved leaves, and recorded attendance punches. Add active employees or adjust filters to view live metrics.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
          {/* 1. Weekly Attendance Trend */}
          <ChartCard title="1. Weekly Attendance Trend (Present vs Absent)">
            <ResponsiveContainer width="100%" height={240}>
              <AreaChart data={charts.weeklyTrend}>
                <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                <XAxis dataKey="date" tick={{ fontSize: 11 }} />
                <YAxis tick={{ fontSize: 11 }} allowDecimals={false} />
                <Tooltip />
                <Legend />
                <Area type="monotone" dataKey="present" name="Present" stroke="#059669" fill="#10B981" fillOpacity={0.25} />
                <Area type="monotone" dataKey="absent" name="Absent" stroke="#E11D48" fill="#F43F5E" fillOpacity={0.2} />
              </AreaChart>
            </ResponsiveContainer>
          </ChartCard>

          {/* 2. Monthly Attendance Trend */}
          <ChartCard title="2. Monthly Attendance Trend">
            <ResponsiveContainer width="100%" height={240}>
              <LineChart data={charts.monthlyTrend}>
                <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                <XAxis dataKey="day" tick={{ fontSize: 10 }} />
                <YAxis tick={{ fontSize: 11 }} allowDecimals={false} />
                <Tooltip />
                <Legend />
                <Line type="monotone" dataKey="present" name="Present" stroke="#0B1F3A" strokeWidth={2} />
                <Line type="monotone" dataKey="absent" name="Absent" stroke="#E11D48" strokeWidth={2} />
              </LineChart>
            </ResponsiveContainer>
          </ChartCard>

          {/* 3. Department-wise Attendance */}
          <ChartCard title="3. Department-wise Attendance">
            <ResponsiveContainer width="100%" height={240}>
              <BarChart data={charts.departmentWise}>
                <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                <XAxis dataKey="department" tick={{ fontSize: 11 }} />
                <YAxis tick={{ fontSize: 11 }} allowDecimals={false} />
                <Tooltip />
                <Legend />
                <Bar dataKey="present" name="Present" fill="#059669" radius={[4, 4, 0, 0]} />
                <Bar dataKey="absent" name="Absent" fill="#E11D48" radius={[4, 4, 0, 0]} />
                <Bar dataKey="leave" name="On Leave" fill="#7C3AED" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </ChartCard>

          {/* 4. Branch-wise Attendance */}
          <ChartCard title="4. Branch-wise Attendance">
            <ResponsiveContainer width="100%" height={240}>
              <BarChart data={charts.branchWise}>
                <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                <XAxis dataKey="branch" tick={{ fontSize: 10 }} />
                <YAxis tick={{ fontSize: 11 }} allowDecimals={false} />
                <Tooltip />
                <Legend />
                <Bar dataKey="present" name="Present" fill="#0B1F3A" radius={[4, 4, 0, 0]} />
                <Bar dataKey="absent" name="Absent" fill="#E11D48" radius={[4, 4, 0, 0]} />
                <Bar dataKey="late" name="Late" fill="#EA580C" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </ChartCard>

          {/* 5. Present vs Absent Analysis */}
          <ChartCard title="5. Present vs Absent Distribution">
            {charts.presentVsAbsent.length === 0 ? (
              <div className="h-[240px] flex items-center justify-center text-xs text-slate-400">
                No status distribution available for this date.
              </div>
            ) : (
              <ResponsiveContainer width="100%" height={240}>
                <PieChart>
                  <Pie
                    data={charts.presentVsAbsent}
                    dataKey="value"
                    nameKey="name"
                    cx="50%"
                    cy="50%"
                    innerRadius={52}
                    outerRadius={88}
                    paddingAngle={2}
                  >
                    {charts.presentVsAbsent.map((entry) => (
                      <Cell key={entry.name} fill={entry.color} />
                    ))}
                  </Pie>
                  <Tooltip />
                  <Legend />
                </PieChart>
              </ResponsiveContainer>
            )}
          </ChartCard>

          {/* 6. Late Arrival Trend */}
          <ChartCard title="6. Late Arrival Trend (Last 7 Days)">
            <ResponsiveContainer width="100%" height={240}>
              <LineChart data={charts.weeklyTrend}>
                <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                <XAxis dataKey="date" tick={{ fontSize: 11 }} />
                <YAxis tick={{ fontSize: 11 }} allowDecimals={false} />
                <Tooltip />
                <Legend />
                <Line type="monotone" dataKey="late" name="Late Check-ins" stroke="#EA580C" strokeWidth={2.5} />
              </LineChart>
            </ResponsiveContainer>
          </ChartCard>

          {/* 7. Total Working Hours */}
          <ChartCard title="7. Total Working Hours (Weekly)">
            <ResponsiveContainer width="100%" height={240}>
              <BarChart data={charts.weeklyTrend}>
                <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                <XAxis dataKey="date" tick={{ fontSize: 11 }} />
                <YAxis tick={{ fontSize: 11 }} />
                <Tooltip />
                <Legend />
                <Bar dataKey="totalHours" name="Total Hours" fill="#0B1F3A" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </ChartCard>

          {/* 8. Overtime Hours Analysis */}
          <ChartCard title="8. Overtime Hours Analysis">
            <ResponsiveContainer width="100%" height={240}>
              <BarChart data={charts.weeklyTrend}>
                <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                <XAxis dataKey="date" tick={{ fontSize: 11 }} />
                <YAxis tick={{ fontSize: 11 }} />
                <Tooltip />
                <Legend />
                <Bar dataKey="overtimeHours" name="Overtime Hours" fill="#D4AF37" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </ChartCard>
        </div>
      )}

      {/* Filtered KPI Drilldown Modal */}
      {drilldownFilter && typeof document !== 'undefined' &&
        createPortal(
          <div className="fixed inset-0 z-[75] bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-4">
            <div className="bg-white rounded-2xl border border-slate-200 shadow-2xl w-full max-w-4xl max-h-[85vh] flex flex-col overflow-hidden">
              <div className="bg-[#0B1F3A] px-5 py-4 text-white flex items-center justify-between">
                <div>
                  <h3 className="text-sm font-extrabold">
                    {drilldownFilter.label} ({drilldownRows.length})
                  </h3>
                  <p className="text-[11px] text-slate-300">Date: {selectedDate}</p>
                </div>
                <button
                  type="button"
                  onClick={() => setDrilldownFilter(null)}
                  className="p-1.5 rounded-lg bg-white/10 hover:bg-white/20 cursor-pointer"
                >
                  <X size={15} />
                </button>
              </div>
              <div className="overflow-y-auto flex-1">
                {drilldownRows.length === 0 ? (
                  <div className="p-10 text-center text-xs text-slate-500">
                    No employees match this metric for {selectedDate}.
                  </div>
                ) : (
                  <table className="w-full text-left text-xs">
                    <thead className="bg-slate-50 border-b border-slate-200 text-[10.5px] font-bold uppercase text-slate-600">
                      <tr>
                        <th className="py-2.5 px-4">Employee</th>
                        <th className="py-2.5 px-4">Branch &amp; Dept</th>
                        <th className="py-2.5 px-4">Check-in / Out</th>
                        <th className="py-2.5 px-4">Worked</th>
                        <th className="py-2.5 px-4">Status</th>
                        <th className="py-2.5 px-4 text-right">Profile</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {drilldownRows.map((r) => (
                        <tr key={r.id} className="hover:bg-slate-50">
                          <td className="py-2.5 px-4">
                            <div className="font-bold text-[#0B1F3A]">{r.employeeName}</div>
                            <div className="text-[10.5px] text-slate-500 font-manrope">{r.employeeCode}</div>
                          </td>
                          <td className="py-2.5 px-4">
                            <div className="font-semibold">{r.branchName}</div>
                            <div className="text-[10.5px] text-slate-500">{r.department}</div>
                          </td>
                          <td className="py-2.5 px-4 font-manrope">
                            {formatTimeDisplay(r.actualCheckIn)} &rarr; {formatTimeDisplay(r.actualCheckOut)}
                          </td>
                          <td className="py-2.5 px-4 font-manrope font-semibold">
                            {formatMinutesToDuration(r.totalWorkingMinutes)}
                          </td>
                          <td className="py-2.5 px-4">
                            <AttendanceStatusBadge status={r.primaryStatus} secondaryTags={r.secondaryTags} />
                          </td>
                          <td className="py-2.5 px-4 text-right">
                            <button
                              type="button"
                              onClick={() => {
                                setDrilldownFilter(null);
                                setProfileEmpId(r.employeeId);
                              }}
                              className="px-2.5 py-1 rounded-lg bg-[#0B1F3A] text-[#F5D061] text-[11px] font-bold cursor-pointer"
                            >
                              View Profile
                            </button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                )}
              </div>
            </div>
          </div>,
          document.body
        )}

      <HREmployeeAttendanceProfileModal
        employeeId={profileEmpId}
        initialPeriod={selectedDate.slice(0, 7)}
        onClose={() => setProfileEmpId(null)}
      />
    </div>
  );
};

const ChartCard: React.FC<{ title: string; children: React.ReactNode }> = ({ title, children }) => (
  <div className="bg-white rounded-2xl border border-slate-200 p-4 sm:p-5 shadow-xs">
    <h3 className="text-xs font-extrabold uppercase tracking-wider text-[#0B1F3A] mb-3">{title}</h3>
    {children}
  </div>
);

export default LiveAttendanceDashboardPage;
