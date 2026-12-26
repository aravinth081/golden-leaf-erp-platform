// ──────────────────────────────────────────────────
// Golden Leaf Finance — HR Employee Attendance Shared UI
// Realtime Connection Indicator, Notification Center,
// Status Badges, Employee Profile Modal, Manual Edit & Bulk Import Modals
// ──────────────────────────────────────────────────

import React, { useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  Activity,
  AlertTriangle,
  Bell,
  Calendar,
  Check,
  CheckCircle2,
  Clock,
  Download,
  FileSpreadsheet,
  FileText,
  Printer,
  RefreshCw,
  Upload,
  User,
  Wifi,
  WifiOff,
  X,
  ChevronLeft,
  ChevronRight,
} from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { useAuthStore, useUIStore } from '../../../store';
import type {
  AttendanceConnectionState,
  AttendancePrimaryStatus,
  AttendanceSecondaryTag,
  AttendanceWorkMode,
  BulkImportValidationRow,
  HRAttendanceNotification,
  UnifiedAttendanceRow,
} from '../../../types/hrAttendance.types';
import {
  commitBulkAttendanceImport,
  formatMinutesToDuration,
  formatTimeDisplay,
  getAttendanceConnectionStatus,
  getEmployeeMonthlyProfile,
  getHRAttendanceNotifications,
  getISTTodayDateStr,
  markAllNotificationsRead,
  markNotificationRead,
  parseAndValidateBulkAttendanceCSV,
  saveHRManualAttendance,
  subscribeHRAttendanceRealtime,
  syncHRAttendanceFromCloud,
} from '../../../services/hrAttendanceService';
import {
  exportAttendanceCSV,
  exportAttendanceExcel,
  exportAttendancePDF,
  printAttendanceTable,
  type AttendanceExportPayload,
} from '../../../utils/hrAttendanceExport';

export function useHRAttendanceRealtime() {
  const [tick, setTick] = useState(0);
  const [isSyncing, setIsSyncing] = useState(false);
  const [conn, setConn] = useState<{
    status: AttendanceConnectionState;
    lastSyncedAt: string | null;
    lastError: string | null;
  }>(() => getAttendanceConnectionStatus());

  useEffect(() => {
    const handleUpdate = () => {
      setConn(getAttendanceConnectionStatus());
      setTick((t) => t + 1);
    };
    const unsubscribe = subscribeHRAttendanceRealtime(handleUpdate);
    return unsubscribe;
  }, []);

  const triggerSync = async () => {
    setIsSyncing(true);
    try {
      await syncHRAttendanceFromCloud(true);
      setConn(getAttendanceConnectionStatus());
      setTick((t) => t + 1);
    } finally {
      setIsSyncing(false);
    }
  };

  return { tick, conn, isSyncing, triggerSync };
}

export const AttendanceStatusBadge: React.FC<{
  status: AttendancePrimaryStatus;
  secondaryTags?: AttendanceSecondaryTag[];
  size?: 'sm' | 'md';
}> = ({ status, secondaryTags = [], size = 'sm' }) => {
  const badgeStyles: Record<AttendancePrimaryStatus, string> = {
    Present: 'bg-emerald-50 text-emerald-700 border-emerald-200',
    Working: 'bg-emerald-50 text-emerald-700 border-emerald-300',
    Absent: 'bg-rose-50 text-rose-700 border-rose-200',
    Late: 'bg-orange-50 text-orange-700 border-orange-200',
    'On Leave': 'bg-purple-50 text-purple-700 border-purple-200',
    'Half Day': 'bg-amber-50 text-amber-800 border-amber-200',
    Holiday: 'bg-blue-50 text-blue-700 border-blue-200',
    'Week Off': 'bg-slate-100 text-slate-600 border-slate-200',
    'Not Yet Checked In': 'bg-slate-100 text-slate-600 border-slate-200',
    'Missing Check-out': 'bg-rose-50 text-rose-700 border-rose-300',
  };

  const secondaryStyles: Record<AttendanceSecondaryTag, string> = {
    Late: 'bg-orange-50 text-orange-700 border-orange-200',
    'Early Exit': 'bg-amber-50 text-amber-800 border-amber-200',
    'On Break': 'bg-sky-50 text-sky-700 border-sky-200',
    WFH: 'bg-indigo-50 text-indigo-700 border-indigo-200',
    Field: 'bg-teal-50 text-teal-700 border-teal-200',
    Overtime: 'bg-violet-50 text-violet-700 border-violet-200',
    Regularized: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  };

  return (
    <div className="inline-flex flex-wrap items-center gap-1">
      <span
        className={`inline-flex items-center gap-1 rounded-full border font-bold whitespace-nowrap ${
          size === 'sm' ? 'px-2 py-0.5 text-[10.5px]' : 'px-2.5 py-1 text-xs'
        } ${badgeStyles[status]}`}
      >
        {status === 'Working' && (
          <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse" />
        )}
        {status}
      </span>
      {secondaryTags.map((tag) => (
        <span
          key={tag}
          className={`inline-flex items-center rounded-full border px-1.5 py-0.5 text-[10px] font-bold whitespace-nowrap ${secondaryStyles[tag]}`}
        >
          {tag}
        </span>
      ))}
    </div>
  );
};

export const HRAttendanceHeaderBar: React.FC<{
  title: string;
  subtitle: string;
  conn: { status: AttendanceConnectionState; lastSyncedAt: string | null; lastError: string | null };
  isSyncing: boolean;
  onSync: () => void;
  actions?: React.ReactNode;
}> = ({ title, subtitle, conn, isSyncing, onSync, actions }) => {
  const navigate = useNavigate();
  const [showBell, setShowBell] = useState(false);
  const [notifications, setNotifications] = useState<HRAttendanceNotification[]>(() =>
    getHRAttendanceNotifications()
  );

  useEffect(() => {
    const refresh = () => setNotifications(getHRAttendanceNotifications());
    refresh();
    const unsub = subscribeHRAttendanceRealtime(refresh);
    return unsub;
  }, []);

  const unreadCount = useMemo(
    () => notifications.filter((n) => !n.isRead).length,
    [notifications]
  );

  const statusConfig: Record<
    AttendanceConnectionState,
    { label: string; badge: string; dot: string; icon: React.ReactNode }
  > = {
    live: {
      label: 'Live',
      badge: 'bg-emerald-500/20 text-emerald-200 border-emerald-400/40',
      dot: 'bg-emerald-400',
      icon: <Wifi size={12} />,
    },
    reconnecting: {
      label: 'Reconnecting',
      badge: 'bg-amber-500/20 text-amber-200 border-amber-400/40',
      dot: 'bg-amber-400 animate-ping',
      icon: <Activity size={12} />,
    },
    offline: {
      label: 'Offline',
      badge: 'bg-rose-500/20 text-rose-200 border-rose-400/40',
      dot: 'bg-rose-400',
      icon: <WifiOff size={12} />,
    },
  };

  const activeCfg = statusConfig[conn.status];

  return (
    <div className="bg-gradient-to-r from-[#0B1F3A] via-[#12294A] to-[#1A355B] rounded-2xl p-5 sm:p-6 border border-[#243E66] shadow-sm text-white">
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="space-y-1.5">
          <div className="flex flex-wrap items-center gap-2.5">
            <h1 className="text-lg sm:text-2xl font-extrabold tracking-tight font-jakarta text-white">
              {title}
            </h1>
            <span
              className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-bold border ${activeCfg.badge}`}
              title={conn.lastError || 'Realtime attendance channel'}
            >
              <span className={`w-2 h-2 rounded-full ${activeCfg.dot}`} />
              {activeCfg.icon}
              <span>{activeCfg.label}</span>
            </span>
          </div>
          <p className="text-xs sm:text-[13px] text-slate-300 font-medium">{subtitle}</p>
          <div className="text-[11px] text-slate-400 flex flex-wrap items-center gap-3">
            <span>
              Last Synchronized:{' '}
              <strong className="text-[#F5D061] font-manrope">
                {conn.lastSyncedAt
                  ? formatTimeDisplay(conn.lastSyncedAt)
                  : 'Syncing with database...'}
              </strong>
            </span>
            <span>Timezone: Asia/Kolkata (IST)</span>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={() => navigate('/employee-management')}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-white/10 hover:bg-white/20 border border-white/15 text-xs font-bold text-[#F5D061] transition-colors cursor-pointer"
          >
            <span>Employee Hub</span>
          </button>
          {/* Notification Bell */}
          <div className="relative">
            <button
              type="button"
              onClick={() => setShowBell((p) => !p)}
              className="relative inline-flex items-center justify-center w-9 h-9 rounded-xl bg-white/10 hover:bg-white/20 border border-white/15 text-white transition-colors cursor-pointer"
              title="HR Attendance Notifications"
            >
              <Bell size={16} className="text-[#F5D061]" />
              {unreadCount > 0 && (
                <span className="absolute -top-1 -right-1 min-w-[18px] h-[18px] px-1 rounded-full bg-rose-500 text-white text-[10px] font-extrabold flex items-center justify-center">
                  {unreadCount > 99 ? '99+' : unreadCount}
                </span>
              )}
            </button>

            {showBell && (
              <div className="absolute right-0 mt-2 w-80 sm:w-96 max-h-[420px] flex flex-col bg-white text-slate-800 rounded-2xl shadow-2xl border border-slate-200 z-50 overflow-hidden">
                <div className="px-4 py-3 bg-[#0B1F3A] text-white flex items-center justify-between">
                  <div className="flex items-center gap-2 text-xs font-bold">
                    <Bell size={14} className="text-[#D4AF37]" />
                    <span>Attendance Alerts ({unreadCount} Unread)</span>
                  </div>
                  <button
                    type="button"
                    onClick={() => markAllNotificationsRead()}
                    className="text-[11px] text-[#F5D061] hover:underline font-semibold cursor-pointer"
                  >
                    Mark all read
                  </button>
                </div>
                <div className="overflow-y-auto divide-y divide-slate-100 max-h-[340px]">
                  {notifications.length === 0 ? (
                    <div className="p-6 text-center text-xs text-slate-500">
                      No real-time attendance notifications yet.
                    </div>
                  ) : (
                    notifications.slice(0, 30).map((n) => (
                      <button
                        key={n.id}
                        type="button"
                        onClick={() => {
                          markNotificationRead(n.id);
                          setShowBell(false);
                          if (n.targetPath) navigate(n.targetPath);
                        }}
                        className={`w-full text-left px-4 py-3 hover:bg-slate-50 transition-colors cursor-pointer ${
                          n.isRead ? 'opacity-70' : 'bg-amber-50/40'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-xs font-bold text-[#0B1F3A] truncate">
                            {n.title}
                          </span>
                          {!n.isRead && (
                            <span className="w-2 h-2 rounded-full bg-[#D4AF37] shrink-0" />
                          )}
                        </div>
                        <p className="text-[11px] text-slate-600 mt-0.5 line-clamp-2">
                          {n.message}
                        </p>
                        <div className="text-[10px] text-slate-400 mt-1">
                          {formatTimeDisplay(n.createdAt)}
                        </div>
                      </button>
                    ))
                  )}
                </div>
              </div>
            )}
          </div>

          <button
            type="button"
            onClick={onSync}
            disabled={isSyncing}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-white/10 hover:bg-white/20 border border-white/15 text-xs font-bold text-white transition-all cursor-pointer disabled:opacity-60"
          >
            <RefreshCw size={13} className={isSyncing ? 'animate-spin' : ''} />
            <span>{isSyncing ? 'Syncing...' : 'Sync Now'}</span>
          </button>

          {actions}
        </div>
      </div>
    </div>
  );
};

export const ExportActionGroup: React.FC<{
  buildPayload: () => AttendanceExportPayload;
}> = ({ buildPayload }) => {
  return (
    <div className="inline-flex flex-wrap items-center gap-1.5">
      <button
        type="button"
        onClick={() => exportAttendanceCSV(buildPayload())}
        className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-[#0B1F3A] text-xs font-bold transition-colors cursor-pointer"
      >
        <Download size={13} />
        <span>CSV</span>
      </button>
      <button
        type="button"
        onClick={() => exportAttendanceExcel(buildPayload())}
        className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-emerald-50 hover:bg-emerald-100 text-emerald-800 border border-emerald-200 text-xs font-bold transition-colors cursor-pointer"
      >
        <FileSpreadsheet size={13} />
        <span>Excel</span>
      </button>
      <button
        type="button"
        onClick={() => exportAttendancePDF(buildPayload())}
        className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-[#0B1F3A] hover:bg-[#142B4E] text-[#F5D061] text-xs font-bold transition-colors cursor-pointer"
      >
        <FileText size={13} />
        <span>PDF</span>
      </button>
      <button
        type="button"
        onClick={() => printAttendanceTable(buildPayload())}
        className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-bold transition-colors cursor-pointer"
      >
        <Printer size={13} />
        <span>Print</span>
      </button>
    </div>
  );
};

// ── Individual Employee Attendance Profile Modal (Section 6) ──

export const HREmployeeAttendanceProfileModal: React.FC<{
  employeeId: string | null;
  initialPeriod?: string;
  onClose: () => void;
}> = ({ employeeId, initialPeriod, onClose }) => {
  const user = useAuthStore((s) => s.user);
  const actorRole = user?.customClaims?.role;
  const [period, setPeriod] = useState(
    () => initialPeriod || getISTTodayDateStr().slice(0, 7)
  );

  useEffect(() => {
    if (initialPeriod) setPeriod(initialPeriod);
  }, [initialPeriod]);

  const profile = useMemo(() => {
    if (!employeeId) return null;
    return getEmployeeMonthlyProfile(employeeId, period, actorRole);
  }, [employeeId, period, actorRole]);

  if (!employeeId || !profile || !profile.employee || typeof document === 'undefined') return null;

  const { employee, dailyRows, summary, corrections, overtime } = profile;
  const todayStr = getISTTodayDateStr();
  const todayRow = dailyRows.find((r) => r.attendanceDate === todayStr) || dailyRows[dailyRows.length - 1];

  const shiftMonth = (delta: number) => {
    const [y, m] = period.split('-').map(Number);
    const d = new Date(y, m - 1 + delta, 1);
    setPeriod(`${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`);
  };

  const buildProfileExport = (): AttendanceExportPayload => ({
    fileName: `Attendance_${employee.employeeId}_${period}`,
    title: `Employee Attendance Report — ${employee.name} (${employee.employeeId})`,
    subtitle: `${employee.branchName} • ${employee.department} • Period ${period}`,
    headers: [
      'Date',
      'Shift',
      'Expected In',
      'Actual In',
      'Expected Out',
      'Actual Out',
      'Break (m)',
      'Worked',
      'Late (m)',
      'Early Exit (m)',
      'OT (m)',
      'Status',
      'Source',
    ],
    rows: dailyRows.map((r) => [
      r.attendanceDate,
      r.assignedShiftName,
      r.expectedCheckIn,
      formatTimeDisplay(r.actualCheckIn),
      r.expectedCheckOut,
      formatTimeDisplay(r.actualCheckOut),
      r.breakDurationMinutes,
      formatMinutesToDuration(r.totalWorkingMinutes),
      r.lateMinutes,
      r.earlyExitMinutes,
      r.overtimeMinutes,
      r.primaryStatus,
      r.attendanceSource,
    ]),
  });

  return createPortal(
    <div className="fixed inset-0 z-[80] bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-3 sm:p-5">
      <div className="bg-white rounded-2xl border border-slate-200 shadow-2xl w-full max-w-5xl max-h-[92vh] flex flex-col overflow-hidden">
        {/* Header */}
        <div className="bg-[#0B1F3A] px-6 py-4 flex items-center justify-between gap-4 text-white shrink-0">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-11 h-11 rounded-xl bg-[#D4AF37]/20 border border-[#D4AF37]/50 flex items-center justify-center text-[#F5D061] font-extrabold shrink-0">
              {employee.photoUrl ? (
                <img
                  src={employee.photoUrl}
                  alt={employee.name}
                  className="w-full h-full object-cover rounded-xl"
                />
              ) : (
                <User size={20} />
              )}
            </div>
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="text-base sm:text-lg font-extrabold truncate">{employee.name}</h2>
                <span className="px-2 py-0.5 rounded-full bg-white/10 text-[#F5D061] text-[11px] font-manrope font-bold">
                  {employee.employeeId}
                </span>
              </div>
              <p className="text-xs text-slate-300 truncate">
                {employee.branchName} • {employee.department} • {employee.designation} • Shift:{' '}
                {todayRow?.assignedShiftName || 'Standard Shift'}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="w-8 h-8 rounded-lg bg-white/10 hover:bg-white/20 flex items-center justify-center cursor-pointer"
          >
            <X size={16} />
          </button>
        </div>

        {/* Body */}
        <div className="p-5 sm:p-6 overflow-y-auto space-y-5 flex-1">
          {/* Month & Export Controls */}
          <div className="flex flex-wrap items-center justify-between gap-3 bg-slate-50 p-3.5 rounded-xl border border-slate-200">
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => shiftMonth(-1)}
                className="p-1.5 rounded-lg bg-white border border-slate-200 hover:bg-slate-100 cursor-pointer"
              >
                <ChevronLeft size={15} />
              </button>
              <span className="text-xs font-extrabold text-[#0B1F3A] px-2 font-manrope">
                Month: {period}
              </span>
              <button
                type="button"
                onClick={() => shiftMonth(1)}
                className="p-1.5 rounded-lg bg-white border border-slate-200 hover:bg-slate-100 cursor-pointer"
              >
                <ChevronRight size={15} />
              </button>
            </div>

            <div className="flex items-center gap-2">
              {todayRow && (
                <div className="flex items-center gap-2 text-xs mr-2">
                  <span className="text-slate-500 font-semibold">Latest Status:</span>
                  <AttendanceStatusBadge
                    status={todayRow.primaryStatus}
                    secondaryTags={todayRow.secondaryTags}
                  />
                </div>
              )}
              <ExportActionGroup buildPayload={buildProfileExport} />
            </div>
          </div>

          {/* Monthly KPI Grid */}
          {summary && (
            <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-8 gap-2.5">
              {[
                { label: 'Present Days', val: summary.presentDays, cls: 'text-emerald-700 bg-emerald-50 border-emerald-200' },
                { label: 'Absent Days', val: summary.absentDays, cls: 'text-rose-700 bg-rose-50 border-rose-200' },
                { label: 'Leave Days', val: summary.paidLeaveDays + summary.unpaidLeaveDays, cls: 'text-purple-700 bg-purple-50 border-purple-200' },
                { label: 'Late Count', val: summary.lateCount, cls: 'text-orange-700 bg-orange-50 border-orange-200' },
                { label: 'Early Exit', val: summary.earlyExitCount, cls: 'text-amber-700 bg-amber-50 border-amber-200' },
                { label: 'Half Days', val: summary.halfDays, cls: 'text-amber-800 bg-amber-50 border-amber-200' },
                { label: 'Work Hours', val: `${summary.totalWorkingHours}h`, cls: 'text-[#0B1F3A] bg-slate-50 border-slate-200' },
                { label: 'Attendance %', val: `${summary.attendancePercentage}%`, cls: 'text-[#0B1F3A] bg-[#FAF6E8] border-[#E6D5A7]' },
              ].map((stat) => (
                <div key={stat.label} className={`rounded-xl border p-2.5 ${stat.cls}`}>
                  <div className="text-[10px] font-bold uppercase tracking-wider opacity-80">
                    {stat.label}
                  </div>
                  <div className="text-base font-extrabold font-manrope mt-0.5">{stat.val}</div>
                </div>
              ))}
            </div>
          )}

          {/* Attendance Calendar Grid */}
          <div>
            <h3 className="text-xs font-extrabold uppercase tracking-wider text-[#0B1F3A] mb-2 flex items-center gap-1.5">
              <Calendar size={14} className="text-[#D4AF37]" />
              <span>Monthly Attendance Calendar ({period})</span>
            </h3>
            <div className="grid grid-cols-7 sm:grid-cols-10 gap-1.5">
              {dailyRows.map((row) => (
                <div
                  key={row.attendanceDate}
                  className="p-2 rounded-lg border border-slate-200 bg-white text-center space-y-1"
                >
                  <div className="text-[10px] font-bold text-slate-500">
                    {row.attendanceDate.slice(8)}
                  </div>
                  <div className="text-[10px] font-extrabold truncate text-[#0B1F3A]">
                    {row.primaryStatus === 'Not Yet Checked In'
                      ? 'Pending'
                      : row.primaryStatus === 'Missing Check-out'
                      ? 'MC'
                      : row.primaryStatus}
                  </div>
                  <div className="text-[9.5px] text-slate-400 font-manrope">
                    {row.actualCheckIn ? formatTimeDisplay(row.actualCheckIn) : '—'}
                  </div>
                </div>
              ))}
            </div>
          </div>

          {/* Daily Timeline Table */}
          <div>
            <h3 className="text-xs font-extrabold uppercase tracking-wider text-[#0B1F3A] mb-2 flex items-center gap-1.5">
              <Clock size={14} className="text-[#D4AF37]" />
              <span>Daily Attendance & Check-in/Check-out Timeline</span>
            </h3>
            <div className="border border-slate-200 rounded-xl overflow-x-auto">
              <table className="w-full text-left text-xs min-w-[720px]">
                <thead className="bg-slate-50 text-slate-600 font-bold uppercase text-[10.5px] border-b border-slate-200">
                  <tr>
                    <th className="py-2.5 px-3">Date</th>
                    <th className="py-2.5 px-3">Status</th>
                    <th className="py-2.5 px-3">Check-in</th>
                    <th className="py-2.5 px-3">Check-out</th>
                    <th className="py-2.5 px-3">Worked</th>
                    <th className="py-2.5 px-3">Late / Early</th>
                    <th className="py-2.5 px-3">Source & Remarks</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {dailyRows
                    .slice()
                    .reverse()
                    .map((r) => (
                      <tr key={r.attendanceDate} className="hover:bg-slate-50">
                        <td className="py-2 px-3 font-manrope font-bold text-[#0B1F3A]">
                          {r.attendanceDate}
                        </td>
                        <td className="py-2 px-3">
                          <AttendanceStatusBadge
                            status={r.primaryStatus}
                            secondaryTags={r.secondaryTags}
                          />
                        </td>
                        <td className="py-2 px-3 font-manrope">{formatTimeDisplay(r.actualCheckIn)}</td>
                        <td className="py-2 px-3 font-manrope">{formatTimeDisplay(r.actualCheckOut)}</td>
                        <td className="py-2 px-3 font-manrope font-semibold">
                          {formatMinutesToDuration(r.totalWorkingMinutes)}
                        </td>
                        <td className="py-2 px-3 text-[11px] text-slate-600">
                          {r.lateMinutes > 0 ? `${r.lateMinutes}m late ` : ''}
                          {r.earlyExitMinutes > 0 ? `${r.earlyExitMinutes}m early` : ''}
                          {r.lateMinutes === 0 && r.earlyExitMinutes === 0 ? '—' : ''}
                        </td>
                        <td className="py-2 px-3 text-[11px] text-slate-600">
                          <span className="font-semibold text-[#0B1F3A]">{r.attendanceSource}</span>
                          {r.hrRemarks ? ` • ${r.hrRemarks}` : ''}
                        </td>
                      </tr>
                    ))}
                </tbody>
              </table>
            </div>
          </div>

          {/* Corrections & Overtime History */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div className="border border-slate-200 rounded-xl p-4 bg-slate-50/50">
              <h4 className="text-xs font-extrabold text-[#0B1F3A] uppercase mb-2">
                Correction History ({corrections.length})
              </h4>
              {corrections.length === 0 ? (
                <p className="text-xs text-slate-500">No attendance correction requests.</p>
              ) : (
                <div className="space-y-2 max-h-40 overflow-y-auto">
                  {corrections.map((c) => (
                    <div key={c.id} className="bg-white p-2.5 rounded-lg border border-slate-200 text-xs">
                      <div className="flex items-center justify-between font-bold text-[#0B1F3A]">
                        <span>
                          {c.attendanceDate} • {c.correctionType.replace(/_/g, ' ')}
                        </span>
                        <span className="text-[10.5px] px-2 py-0.5 rounded-full bg-slate-100">
                          {c.status}
                        </span>
                      </div>
                      <p className="text-[11px] text-slate-600 mt-1">{c.reason}</p>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div className="border border-slate-200 rounded-xl p-4 bg-slate-50/50">
              <h4 className="text-xs font-extrabold text-[#0B1F3A] uppercase mb-2">
                Overtime History ({overtime.length})
              </h4>
              {overtime.length === 0 ? (
                <p className="text-xs text-slate-500">No overtime entries recorded.</p>
              ) : (
                <div className="space-y-2 max-h-40 overflow-y-auto">
                  {overtime.map((o) => (
                    <div key={o.id} className="bg-white p-2.5 rounded-lg border border-slate-200 text-xs">
                      <div className="flex items-center justify-between font-bold text-[#0B1F3A]">
                        <span>
                          {o.attendanceDate} • {formatMinutesToDuration(o.overtimeMinutes)}
                        </span>
                        <span className="text-[10.5px] px-2 py-0.5 rounded-full bg-slate-100">
                          {o.status}
                        </span>
                      </div>
                      <p className="text-[11px] text-slate-600 mt-1">
                        Approved: {formatMinutesToDuration(o.approvedMinutes)} • {o.reason}
                      </p>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>,
    document.body
  );
};

// ── HR Manual Attendance Edit Modal ──

export const HRManualAttendanceModal: React.FC<{
  row: UnifiedAttendanceRow | null;
  onClose: () => void;
  onSaved: () => void;
}> = ({ row, onClose, onSaved }) => {
  const user = useAuthStore((s) => s.user);
  const addToast = useUIStore((s) => s.addToast);

  const [status, setStatus] = useState<AttendancePrimaryStatus>(row?.primaryStatus || 'Present');
  const [workMode, setWorkMode] = useState<AttendanceWorkMode>(row?.workMode || 'OFFICE');
  const [checkInTime, setCheckInTime] = useState('09:30');
  const [checkOutTime, setCheckOutTime] = useState('18:30');
  const [breakMins, setBreakMins] = useState(45);
  const [remarks, setRemarks] = useState('');

  useEffect(() => {
    if (!row) return;
    setStatus(row.primaryStatus === 'Not Yet Checked In' ? 'Present' : row.primaryStatus);
    setWorkMode(row.workMode);
    setBreakMins(row.breakDurationMinutes || 0);
    setRemarks(row.hrRemarks || '');
    const toHHMM = (iso: string | null, fallback: string) => {
      if (!iso) return fallback;
      const d = new Date(iso);
      if (Number.isNaN(d.getTime())) return fallback;
      return d.toLocaleTimeString('en-GB', {
        timeZone: 'Asia/Kolkata',
        hour: '2-digit',
        minute: '2-digit',
        hour12: false,
      });
    };
    setCheckInTime(toHHMM(row.actualCheckIn, row.expectedCheckIn || '09:30'));
    setCheckOutTime(toHHMM(row.actualCheckOut, row.expectedCheckOut || '18:30'));
  }, [row]);

  if (!row || !user || typeof document === 'undefined') return null;

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const toIso = (hhmm: string) =>
        hhmm ? `${row.attendanceDate}T${hhmm}:00+05:30` : null;

      saveHRManualAttendance(
        {
          employeeId: row.employeeId,
          employeeName: row.employeeName,
          branchId: row.branchId,
          branchName: row.branchName,
          department: row.department,
          designation: row.designation,
          attendanceDate: row.attendanceDate,
          actualCheckIn:
            status === 'Absent' || status === 'On Leave' || status === 'Holiday' || status === 'Week Off'
              ? null
              : toIso(checkInTime),
          actualCheckOut:
            status === 'Absent' || status === 'On Leave' || status === 'Holiday' || status === 'Week Off'
              ? null
              : toIso(checkOutTime),
          breakMinutes: Number(breakMins) || 0,
          status,
          workMode,
          source: 'HR_MANUAL',
          remarks,
        },
        user
      );

      addToast({
        type: 'success',
        title: 'Attendance Updated',
        message: `${row.employeeName} (${row.attendanceDate}) updated & audit logged.`,
      });
      onSaved();
      onClose();
    } catch (err: any) {
      addToast({ type: 'error', title: 'Update Blocked', message: err?.message || 'Unable to save.' });
    }
  };

  return createPortal(
    <div className="fixed inset-0 z-[85] bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-4">
      <form
        onSubmit={handleSubmit}
        className="bg-white rounded-2xl border border-slate-200 shadow-2xl w-full max-w-lg overflow-hidden"
      >
        <div className="bg-[#0B1F3A] px-5 py-4 flex items-center justify-between text-white">
          <div>
            <h3 className="text-sm font-extrabold">Edit Employee Attendance</h3>
            <p className="text-[11px] text-slate-300">
              {row.employeeName} ({row.employeeId}) • {row.attendanceDate}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg bg-white/10 hover:bg-white/20 cursor-pointer"
          >
            <X size={15} />
          </button>
        </div>

        <div className="p-5 space-y-4 text-xs">
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block font-bold text-slate-700 mb-1">Attendance Status</label>
              <select
                value={status}
                onChange={(e) => setStatus(e.target.value as AttendancePrimaryStatus)}
                className="w-full h-10 px-3 rounded-xl border border-slate-200 bg-slate-50 font-semibold"
              >
                <option value="Present">Present</option>
                <option value="Absent">Absent</option>
                <option value="Half Day">Half Day</option>
                <option value="On Leave">On Leave (Authorized)</option>
                <option value="Late">Late</option>
                <option value="Holiday">Holiday</option>
                <option value="Week Off">Week Off</option>
              </select>
            </div>
            <div>
              <label className="block font-bold text-slate-700 mb-1">Work Mode</label>
              <select
                value={workMode}
                onChange={(e) => setWorkMode(e.target.value as AttendanceWorkMode)}
                className="w-full h-10 px-3 rounded-xl border border-slate-200 bg-slate-50 font-semibold"
              >
                <option value="OFFICE">Office / Branch</option>
                <option value="FIELD">Field Staff</option>
                <option value="WFH">Work From Home</option>
              </select>
            </div>
          </div>

          <div className="grid grid-cols-3 gap-3">
            <div>
              <label className="block font-bold text-slate-700 mb-1">Check-in (IST)</label>
              <input
                type="time"
                value={checkInTime}
                onChange={(e) => setCheckInTime(e.target.value)}
                className="w-full h-10 px-3 rounded-xl border border-slate-200 font-manrope"
              />
            </div>
            <div>
              <label className="block font-bold text-slate-700 mb-1">Check-out (IST)</label>
              <input
                type="time"
                value={checkOutTime}
                onChange={(e) => setCheckOutTime(e.target.value)}
                className="w-full h-10 px-3 rounded-xl border border-slate-200 font-manrope"
              />
            </div>
            <div>
              <label className="block font-bold text-slate-700 mb-1">Break (mins)</label>
              <input
                type="number"
                min={0}
                max={300}
                value={breakMins}
                onChange={(e) => setBreakMins(Number(e.target.value) || 0)}
                className="w-full h-10 px-3 rounded-xl border border-slate-200 font-manrope"
              />
            </div>
          </div>

          <div>
            <label className="block font-bold text-slate-700 mb-1">
              HR Reason / Remarks <span className="text-rose-500">*</span>
            </label>
            <textarea
              required
              rows={3}
              value={remarks}
              onChange={(e) => setRemarks(e.target.value)}
              placeholder="Reason recorded permanently in HR Attendance Audit Log..."
              className="w-full p-3 rounded-xl border border-slate-200 bg-slate-50 focus:bg-white outline-none focus:border-[#0B1F3A]"
            />
          </div>
        </div>

        <div className="px-5 py-3.5 bg-slate-50 border-t border-slate-200 flex justify-end gap-2">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 rounded-xl border border-slate-200 bg-white text-xs font-bold text-slate-700 cursor-pointer"
          >
            Cancel
          </button>
          <button
            type="submit"
            className="px-4 py-2 rounded-xl bg-[#0B1F3A] hover:bg-[#142B4E] text-[#F5D061] text-xs font-extrabold cursor-pointer"
          >
            Save & Audit Log
          </button>
        </div>
      </form>
    </div>,
    document.body
  );
};

// ── Bulk Attendance CSV / Excel Import Modal (Section 13) ──

export const HRBulkImportModal: React.FC<{
  open: boolean;
  onClose: () => void;
  onImported: () => void;
}> = ({ open, onClose, onImported }) => {
  const user = useAuthStore((s) => s.user);
  const addToast = useUIStore((s) => s.addToast);
  const [rawText, setRawText] = useState(
    'employeeId,attendanceDate,checkIn,checkOut,status,workMode,remarks\n'
  );
  const [previewRows, setPreviewRows] = useState<BulkImportValidationRow[]>([]);
  const [overwriteDuplicates, setOverwriteDuplicates] = useState(false);

  if (!open || !user || typeof document === 'undefined') return null;

  const handleFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const text = await file.text();
    setRawText(text);
    setPreviewRows(parseAndValidateBulkAttendanceCSV(text, user.customClaims?.role));
    e.target.value = '';
  };

  const handleValidate = () => {
    setPreviewRows(parseAndValidateBulkAttendanceCSV(rawText, user.customClaims?.role));
  };

  const handleCommit = () => {
    const summary = commitBulkAttendanceImport(previewRows, { overwriteDuplicates }, user);
    addToast({
      type: summary.imported > 0 ? 'success' : 'warning',
      title: 'Bulk Attendance Import Completed',
      message: `Imported: ${summary.imported}, Skipped Duplicates: ${summary.skippedDuplicates}, Invalid Rows: ${summary.failed}.`,
    });
    onImported();
    onClose();
  };

  const validCount = previewRows.filter((r) => r.valid).length;
  const dupCount = previewRows.filter((r) => r.isDuplicate).length;
  const errCount = previewRows.filter((r) => !r.valid).length;

  return createPortal(
    <div className="fixed inset-0 z-[85] bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-4">
      <div className="bg-white rounded-2xl border border-slate-200 shadow-2xl w-full max-w-3xl max-h-[90vh] flex flex-col overflow-hidden">
        <div className="bg-[#0B1F3A] px-5 py-4 flex items-center justify-between text-white">
          <div className="flex items-center gap-2">
            <Upload size={16} className="text-[#D4AF37]" />
            <div>
              <h3 className="text-sm font-extrabold">Bulk Attendance Import (CSV / Excel Exported CSV)</h3>
              <p className="text-[11px] text-slate-300">
                Validates employee master IDs, dates, duplicate records & logs audit trail.
              </p>
            </div>
          </div>
          <button type="button" onClick={onClose} className="p-1.5 rounded-lg bg-white/10 cursor-pointer">
            <X size={15} />
          </button>
        </div>

        <div className="p-5 space-y-4 overflow-y-auto text-xs flex-1">
          <div className="flex flex-wrap items-center justify-between gap-3 bg-slate-50 p-3 rounded-xl border border-slate-200">
            <label className="inline-flex items-center gap-2 px-3 py-2 rounded-lg bg-[#0B1F3A] text-[#F5D061] font-bold cursor-pointer">
              <Upload size={13} />
              <span>Upload CSV File</span>
              <input type="file" accept=".csv,.txt" onChange={handleFile} className="hidden" />
            </label>
            <label className="inline-flex items-center gap-2 font-semibold text-slate-700 cursor-pointer">
              <input
                type="checkbox"
                checked={overwriteDuplicates}
                onChange={(e) => setOverwriteDuplicates(e.target.checked)}
              />
              <span>Overwrite existing records on duplicate dates</span>
            </label>
          </div>

          <div>
            <label className="block font-bold text-slate-700 mb-1">
              CSV Data (Columns: employeeId, attendanceDate, checkIn, checkOut, status, workMode, remarks)
            </label>
            <textarea
              rows={5}
              value={rawText}
              onChange={(e) => setRawText(e.target.value)}
              className="w-full p-3 rounded-xl border border-slate-200 font-mono text-[11px] bg-slate-50"
            />
            <button
              type="button"
              onClick={handleValidate}
              className="mt-2 px-3 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 font-bold text-[#0B1F3A] cursor-pointer"
            >
              Validate Rows
            </button>
          </div>

          {previewRows.length > 0 && (
            <div className="space-y-2">
              <div className="flex flex-wrap gap-2 text-[11px] font-bold">
                <span className="px-2.5 py-1 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200">
                  Valid: {validCount}
                </span>
                <span className="px-2.5 py-1 rounded-full bg-amber-50 text-amber-700 border border-amber-200">
                  Duplicates: {dupCount}
                </span>
                <span className="px-2.5 py-1 rounded-full bg-rose-50 text-rose-700 border border-rose-200">
                  Errors: {errCount}
                </span>
              </div>

              <div className="border border-slate-200 rounded-xl overflow-x-auto max-h-56">
                <table className="w-full text-left text-[11px]">
                  <thead className="bg-slate-50 border-b border-slate-200 font-bold">
                    <tr>
                      <th className="py-2 px-3">Row</th>
                      <th className="py-2 px-3">Employee ID</th>
                      <th className="py-2 px-3">Date</th>
                      <th className="py-2 px-3">Status</th>
                      <th className="py-2 px-3">Validation / Errors</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {previewRows.map((r) => (
                      <tr key={r.rowNumber} className={!r.valid ? 'bg-rose-50/50' : ''}>
                        <td className="py-1.5 px-3 font-manrope">{r.rowNumber}</td>
                        <td className="py-1.5 px-3 font-bold">{r.employeeId}</td>
                        <td className="py-1.5 px-3 font-manrope">{r.attendanceDate}</td>
                        <td className="py-1.5 px-3">{r.status}</td>
                        <td className="py-1.5 px-3">
                          {!r.valid ? (
                            <span className="text-rose-700 font-semibold flex items-center gap-1">
                              <AlertTriangle size={12} /> {r.errors.join('; ')}
                            </span>
                          ) : r.isDuplicate ? (
                            <span className="text-amber-700 font-semibold">
                              Duplicate ({overwriteDuplicates ? 'Will overwrite' : 'Will skip'})
                            </span>
                          ) : (
                            <span className="text-emerald-700 font-semibold flex items-center gap-1">
                              <CheckCircle2 size={12} /> Ready
                            </span>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>

        <div className="px-5 py-3.5 bg-slate-50 border-t border-slate-200 flex justify-end gap-2">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 rounded-xl border border-slate-200 bg-white text-xs font-bold cursor-pointer"
          >
            Close
          </button>
          <button
            type="button"
            disabled={validCount === 0}
            onClick={handleCommit}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#0B1F3A] text-[#F5D061] text-xs font-extrabold cursor-pointer disabled:opacity-50"
          >
            <Check size={14} />
            <span>Import Validated Records ({validCount})</span>
          </button>
        </div>
      </div>
    </div>,
    document.body
  );
};
