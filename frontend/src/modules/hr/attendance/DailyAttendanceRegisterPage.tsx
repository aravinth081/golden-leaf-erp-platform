// ──────────────────────────────────────────────────
// Golden Leaf Finance — Daily Attendance Register
// 23 Authoritative Columns • Search, Sorting, Pagination, Column Picker
// View Details, Edit Attendance, Approve Correction, Bulk Import & Export
// ──────────────────────────────────────────────────

import React, { useMemo, useState } from 'react';
import {
  ArrowUpDown,
  CheckCircle2,
  Columns,
  Edit3,
  Eye,
  History,
  Search,
  Upload,
  User,
} from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { useAuthStore, useUIStore } from '../../../store';
import { getStoredBranches } from '../../../services/branchService';
import type { UnifiedAttendanceRow } from '../../../types/hrAttendance.types';
import {
  formatMinutesToDuration,
  formatTimeDisplay,
  getActiveAttendanceEmployees,
  getCorrectionRequests,
  getDailyAttendanceRegister,
  getISTTodayDateStr,
  reviewCorrectionRequest,
} from '../../../services/hrAttendanceService';
import {
  AttendanceStatusBadge,
  ExportActionGroup,
  HRAttendanceHeaderBar,
  HRBulkImportModal,
  HREmployeeAttendanceProfileModal,
  HRManualAttendanceModal,
  useHRAttendanceRealtime,
} from './HRAttendanceShared';

type ColumnId =
  | 'employeeId'
  | 'photo'
  | 'name'
  | 'department'
  | 'designation'
  | 'branch'
  | 'reportingManager'
  | 'shift'
  | 'date'
  | 'expectedIn'
  | 'actualIn'
  | 'expectedOut'
  | 'actualOut'
  | 'breakDuration'
  | 'workHours'
  | 'lateDuration'
  | 'earlyExitDuration'
  | 'overtimeDuration'
  | 'status'
  | 'source'
  | 'verificationStatus'
  | 'remarks'
  | 'actions';

const ALL_COLUMNS: Array<{ id: ColumnId; label: string }> = [
  { id: 'employeeId', label: 'Employee ID' },
  { id: 'photo', label: 'Employee Profile Photo' },
  { id: 'name', label: 'Employee Name' },
  { id: 'department', label: 'Department' },
  { id: 'designation', label: 'Designation' },
  { id: 'branch', label: 'Branch' },
  { id: 'reportingManager', label: 'Reporting Manager' },
  { id: 'shift', label: 'Assigned Shift' },
  { id: 'date', label: 'Attendance Date' },
  { id: 'expectedIn', label: 'Expected Check-in' },
  { id: 'actualIn', label: 'Actual Check-in' },
  { id: 'expectedOut', label: 'Expected Check-out' },
  { id: 'actualOut', label: 'Actual Check-out' },
  { id: 'breakDuration', label: 'Break Duration' },
  { id: 'workHours', label: 'Total Working Hours' },
  { id: 'lateDuration', label: 'Late Duration' },
  { id: 'earlyExitDuration', label: 'Early Exit Duration' },
  { id: 'overtimeDuration', label: 'Overtime Duration' },
  { id: 'status', label: 'Attendance Status' },
  { id: 'source', label: 'Attendance Source' },
  { id: 'verificationStatus', label: 'Verification Status' },
  { id: 'remarks', label: 'HR Remarks' },
  { id: 'actions', label: 'Actions' },
];

export const DailyAttendanceRegisterPage: React.FC = () => {
  const user = useAuthStore((s) => s.user);
  const addToast = useUIStore((s) => s.addToast);
  const navigate = useNavigate();
  const actorRole = user?.customClaims?.role;
  const { tick, conn, isSyncing, triggerSync } = useHRAttendanceRealtime();

  const today = getISTTodayDateStr();
  const [dateFrom, setDateFrom] = useState(today);
  const [dateTo, setDateTo] = useState(today);
  const [branchId, setBranchId] = useState('all');
  const [department, setDepartment] = useState('all');
  const [statusFilter, setStatusFilter] = useState('all');
  const [search, setSearch] = useState('');
  const [sortBy, setSortBy] = useState<'name' | 'date' | 'status' | 'worked'>('name');
  const [sortDir, setSortDir] = useState<'asc' | 'desc'>('asc');
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(25);
  const [showColumnMenu, setShowColumnMenu] = useState(false);
  const [visibleCols, setVisibleCols] = useState<Set<ColumnId>>(
    () => new Set(ALL_COLUMNS.map((c) => c.id))
  );

  const [profileEmpId, setProfileEmpId] = useState<string | null>(null);
  const [editingRow, setEditingRow] = useState<UnifiedAttendanceRow | null>(null);
  const [showBulkModal, setShowBulkModal] = useState(false);

  const branches = useMemo(() => getStoredBranches(), [tick]);
  const departments = useMemo(() => {
    const s = new Set<string>();
    getActiveAttendanceEmployees(actorRole).forEach((e) => s.add(e.department));
    return Array.from(s).sort();
  }, [actorRole, tick]);

  const pendingCorrByKey = useMemo(() => {
    const map = new Map<string, string>();
    for (const c of getCorrectionRequests(actorRole)) {
      if (c.status === 'PENDING' || c.status === 'INFO_REQUESTED') {
        map.set(`${c.employeeId}_${c.attendanceDate}`, c.id);
      }
    }
    return map;
  }, [actorRole, tick]);

  const rows = useMemo(() => {
    const raw = getDailyAttendanceRegister({
      dateFrom,
      dateTo,
      branchId,
      department,
      status: statusFilter,
      search,
      actorRole,
    });
    const factor = sortDir === 'asc' ? 1 : -1;
    return [...raw].sort((a, b) => {
      if (sortBy === 'date') return a.attendanceDate.localeCompare(b.attendanceDate) * factor;
      if (sortBy === 'status') return a.primaryStatus.localeCompare(b.primaryStatus) * factor;
      if (sortBy === 'worked') return (a.totalWorkingMinutes - b.totalWorkingMinutes) * factor;
      return a.employeeName.localeCompare(b.employeeName) * factor;
    });
  }, [dateFrom, dateTo, branchId, department, statusFilter, search, actorRole, sortBy, sortDir, tick]);

  const totalPages = Math.max(1, Math.ceil(rows.length / pageSize));
  const pagedRows = useMemo(
    () => rows.slice((page - 1) * pageSize, page * pageSize),
    [rows, page, pageSize]
  );

  const toggleSort = (col: typeof sortBy) => {
    if (sortBy === col) setSortDir((d) => (d === 'asc' ? 'desc' : 'asc'));
    else {
      setSortBy(col);
      setSortDir('asc');
    }
  };

  const toggleCol = (id: ColumnId) => {
    setVisibleCols((prev) => {
      const next = new Set(prev);
      if (next.has(id)) {
        if (next.size > 3) next.delete(id);
      } else {
        next.add(id);
      }
      return next;
    });
  };

  const handleQuickApproveCorrection = (row: UnifiedAttendanceRow) => {
    const corrId = pendingCorrByKey.get(`${row.employeeId}_${row.attendanceDate}`);
    if (!corrId || !user) return;
    try {
      reviewCorrectionRequest(
        {
          correctionId: corrId,
          decision: 'APPROVED',
          hrRemarks: 'Approved directly from Daily Attendance Register',
        },
        user
      );
      addToast({
        type: 'success',
        title: 'Correction Approved',
        message: `${row.employeeName} (${row.attendanceDate}) regularized.`,
      });
    } catch (err: any) {
      addToast({ type: 'error', title: 'Approval Failed', message: err?.message });
    }
  };

  const buildExport = () => ({
    fileName: `Daily_Attendance_Register_${dateFrom}_to_${dateTo}`,
    title: 'Daily Attendance Register',
    subtitle: `Range: ${dateFrom} to ${dateTo} • Records: ${rows.length}`,
    headers: [
      'Employee ID',
      'Employee Name',
      'Department',
      'Designation',
      'Branch',
      'Reporting Manager',
      'Assigned Shift',
      'Date',
      'Expected In',
      'Actual In',
      'Expected Out',
      'Actual Out',
      'Break (m)',
      'Worked',
      'Late (m)',
      'Early Exit (m)',
      'Overtime (m)',
      'Status',
      'Source',
      'Verification',
      'HR Remarks',
    ],
    rows: rows.map((r) => [
      r.employeeCode,
      r.employeeName,
      r.department,
      r.designation,
      r.branchName,
      r.reportingManager,
      r.assignedShiftName,
      r.attendanceDate,
      r.expectedCheckIn,
      formatTimeDisplay(r.actualCheckIn),
      r.expectedCheckOut,
      formatTimeDisplay(r.actualCheckOut),
      r.breakDurationMinutes,
      formatMinutesToDuration(r.totalWorkingMinutes),
      r.lateMinutes,
      r.earlyExitMinutes,
      r.overtimeMinutes,
      [r.primaryStatus, ...r.secondaryTags].join(', '),
      r.attendanceSource,
      r.verificationStatus,
      r.hrRemarks,
    ]),
  });

  const show = (id: ColumnId) => visibleCols.has(id);

  return (
    <div className="space-y-5 font-jakarta pb-10">
      <HRAttendanceHeaderBar
        title="Daily Attendance Register"
        subtitle="Full shift, punch, break, late/early, overtime, verification & correction register."
        conn={conn}
        isSyncing={isSyncing}
        onSync={triggerSync}
        actions={
          <button
            type="button"
            onClick={() => setShowBulkModal(true)}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#D4AF37] hover:bg-[#c49e2b] text-[#0B1F3A] text-xs font-extrabold cursor-pointer"
          >
            <Upload size={13} />
            <span>Bulk Import CSV</span>
          </button>
        }
      />

      {/* Filter Toolbar */}
      <div className="bg-white rounded-2xl border border-slate-200 p-4 space-y-3 shadow-xs">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-3">
          <div className="lg:col-span-2 relative">
            <Search size={14} className="absolute left-3 top-3 text-slate-400" />
            <input
              type="text"
              value={search}
              onChange={(e) => {
                setSearch(e.target.value);
                setPage(1);
              }}
              placeholder="Search employee name, ID, branch, department..."
              className="w-full h-9 pl-9 pr-3 rounded-xl border border-slate-200 text-xs font-medium"
            />
          </div>

          <input
            type="date"
            value={dateFrom}
            onChange={(e) => {
              setDateFrom(e.target.value);
              if (e.target.value > dateTo) setDateTo(e.target.value);
              setPage(1);
            }}
            className="h-9 px-3 rounded-xl border border-slate-200 text-xs font-bold text-[#0B1F3A]"
          />

          <input
            type="date"
            value={dateTo}
            onChange={(e) => {
              setDateTo(e.target.value);
              setPage(1);
            }}
            className="h-9 px-3 rounded-xl border border-slate-200 text-xs font-bold text-[#0B1F3A]"
          />

          <select
            value={branchId}
            onChange={(e) => {
              setBranchId(e.target.value);
              setPage(1);
            }}
            className="h-9 px-3 rounded-xl border border-slate-200 text-xs font-bold bg-slate-50"
          >
            <option value="all">All Branches</option>
            {branches.map((b) => (
              <option key={b.id} value={b.id}>
                {b.name}
              </option>
            ))}
          </select>

          <select
            value={department}
            onChange={(e) => {
              setDepartment(e.target.value);
              setPage(1);
            }}
            className="h-9 px-3 rounded-xl border border-slate-200 text-xs font-bold bg-slate-50"
          >
            <option value="all">All Departments</option>
            {departments.map((d) => (
              <option key={d} value={d}>
                {d}
              </option>
            ))}
          </select>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
          <div className="flex flex-wrap items-center gap-2">
            <select
              value={statusFilter}
              onChange={(e) => {
                setStatusFilter(e.target.value);
                setPage(1);
              }}
              className="h-8 px-3 rounded-lg border border-slate-200 text-xs font-bold bg-slate-50"
            >
              <option value="all">All Attendance Statuses</option>
              <option value="Present">Present</option>
              <option value="Working">Working</option>
              <option value="Absent">Absent</option>
              <option value="Late">Late</option>
              <option value="On Leave">On Leave</option>
              <option value="Half Day">Half Day</option>
              <option value="Holiday">Holiday</option>
              <option value="Week Off">Week Off</option>
              <option value="Not Yet Checked In">Not Yet Checked In</option>
              <option value="Missing Check-out">Missing Check-out</option>
            </select>

            <div className="relative">
              <button
                type="button"
                onClick={() => setShowColumnMenu((p) => !p)}
                className="h-8 px-3 rounded-lg border border-slate-200 bg-slate-50 hover:bg-slate-100 text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
              >
                <Columns size={13} />
                <span>Columns ({visibleCols.size}/{ALL_COLUMNS.length})</span>
              </button>
              {showColumnMenu && (
                <div className="absolute left-0 mt-1.5 w-64 max-h-72 overflow-y-auto bg-white border border-slate-200 rounded-xl shadow-xl p-2.5 z-40 space-y-1">
                  {ALL_COLUMNS.map((c) => (
                    <label
                      key={c.id}
                      className="flex items-center gap-2 px-2 py-1 rounded hover:bg-slate-50 text-xs cursor-pointer"
                    >
                      <input
                        type="checkbox"
                        checked={visibleCols.has(c.id)}
                        onChange={() => toggleCol(c.id)}
                      />
                      <span>{c.label}</span>
                    </label>
                  ))}
                </div>
              )}
            </div>
          </div>

          <ExportActionGroup buildPayload={buildExport} />
        </div>
      </div>

      {/* Register Data Table */}
      <div className="bg-white rounded-2xl border border-slate-200 shadow-xs overflow-hidden">
        {rows.length === 0 ? (
          <div className="p-12 text-center space-y-1.5">
            <p className="text-sm font-extrabold text-[#0B1F3A]">
              No Attendance Records Match These Filters
            </p>
            <p className="text-xs text-slate-500">
              Adjust date range, branch, department, or status filters to inspect records.
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto custom-scrollbar">
            <table className="w-full text-left text-xs min-w-[1450px]">
              <thead className="bg-[#0B1F3A] text-[#F5D061] text-[10.5px] font-bold uppercase tracking-wider">
                <tr>
                  {show('employeeId') && <th className="py-3 px-3">Emp ID</th>}
                  {show('photo') && <th className="py-3 px-3">Photo</th>}
                  {show('name') && (
                    <th className="py-3 px-3 cursor-pointer" onClick={() => toggleSort('name')}>
                      <span className="inline-flex items-center gap-1">
                        Employee Name <ArrowUpDown size={11} />
                      </span>
                    </th>
                  )}
                  {show('department') && <th className="py-3 px-3">Department</th>}
                  {show('designation') && <th className="py-3 px-3">Designation</th>}
                  {show('branch') && <th className="py-3 px-3">Branch</th>}
                  {show('reportingManager') && <th className="py-3 px-3">Reporting Manager</th>}
                  {show('shift') && <th className="py-3 px-3">Assigned Shift</th>}
                  {show('date') && (
                    <th className="py-3 px-3 cursor-pointer" onClick={() => toggleSort('date')}>
                      <span className="inline-flex items-center gap-1">
                        Date <ArrowUpDown size={11} />
                      </span>
                    </th>
                  )}
                  {show('expectedIn') && <th className="py-3 px-3">Exp. In</th>}
                  {show('actualIn') && <th className="py-3 px-3">Actual In</th>}
                  {show('expectedOut') && <th className="py-3 px-3">Exp. Out</th>}
                  {show('actualOut') && <th className="py-3 px-3">Actual Out</th>}
                  {show('breakDuration') && <th className="py-3 px-3">Break</th>}
                  {show('workHours') && (
                    <th className="py-3 px-3 cursor-pointer" onClick={() => toggleSort('worked')}>
                      <span className="inline-flex items-center gap-1">
                        Worked <ArrowUpDown size={11} />
                      </span>
                    </th>
                  )}
                  {show('lateDuration') && <th className="py-3 px-3">Late</th>}
                  {show('earlyExitDuration') && <th className="py-3 px-3">Early Exit</th>}
                  {show('overtimeDuration') && <th className="py-3 px-3">Overtime</th>}
                  {show('status') && (
                    <th className="py-3 px-3 cursor-pointer" onClick={() => toggleSort('status')}>
                      <span className="inline-flex items-center gap-1">
                        Status <ArrowUpDown size={11} />
                      </span>
                    </th>
                  )}
                  {show('source') && <th className="py-3 px-3">Source</th>}
                  {show('verificationStatus') && <th className="py-3 px-3">Verification</th>}
                  {show('remarks') && <th className="py-3 px-3">HR Remarks</th>}
                  {show('actions') && <th className="py-3 px-3 text-right">Actions</th>}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {pagedRows.map((r) => {
                  const hasPendingCorr = pendingCorrByKey.has(`${r.employeeId}_${r.attendanceDate}`);
                  return (
                    <tr key={r.id} className="hover:bg-slate-50/80">
                      {show('employeeId') && (
                        <td className="py-2.5 px-3 font-manrope font-bold text-[#0B1F3A] whitespace-nowrap">
                          {r.employeeCode}
                        </td>
                      )}
                      {show('photo') && (
                        <td className="py-2.5 px-3">
                          <div className="w-8 h-8 rounded-lg bg-[#0B1F3A] text-[#D4AF37] flex items-center justify-center overflow-hidden">
                            {r.employeePhotoUrl ? (
                              <img src={r.employeePhotoUrl} alt={r.employeeName} className="w-full h-full object-cover" />
                            ) : (
                              <User size={14} />
                            )}
                          </div>
                        </td>
                      )}
                      {show('name') && (
                        <td className="py-2.5 px-3 font-bold text-[#0B1F3A] whitespace-nowrap">
                          <button
                            type="button"
                            onClick={() => setProfileEmpId(r.employeeId)}
                            className="hover:underline text-left cursor-pointer"
                          >
                            {r.employeeName}
                          </button>
                        </td>
                      )}
                      {show('department') && <td className="py-2.5 px-3">{r.department}</td>}
                      {show('designation') && <td className="py-2.5 px-3">{r.designation}</td>}
                      {show('branch') && <td className="py-2.5 px-3 whitespace-nowrap">{r.branchName}</td>}
                      {show('reportingManager') && <td className="py-2.5 px-3 whitespace-nowrap">{r.reportingManager}</td>}
                      {show('shift') && <td className="py-2.5 px-3 whitespace-nowrap">{r.assignedShiftName}</td>}
                      {show('date') && <td className="py-2.5 px-3 font-manrope whitespace-nowrap">{r.attendanceDate}</td>}
                      {show('expectedIn') && <td className="py-2.5 px-3 font-manrope">{r.expectedCheckIn}</td>}
                      {show('actualIn') && <td className="py-2.5 px-3 font-manrope whitespace-nowrap">{formatTimeDisplay(r.actualCheckIn)}</td>}
                      {show('expectedOut') && <td className="py-2.5 px-3 font-manrope">{r.expectedCheckOut}</td>}
                      {show('actualOut') && <td className="py-2.5 px-3 font-manrope whitespace-nowrap">{formatTimeDisplay(r.actualCheckOut)}</td>}
                      {show('breakDuration') && <td className="py-2.5 px-3 font-manrope">{r.breakDurationMinutes}m</td>}
                      {show('workHours') && (
                        <td className="py-2.5 px-3 font-manrope font-bold text-[#0B1F3A]">
                          {formatMinutesToDuration(r.totalWorkingMinutes)}
                        </td>
                      )}
                      {show('lateDuration') && (
                        <td className="py-2.5 px-3 font-manrope text-orange-700 font-semibold">
                          {r.lateMinutes > 0 ? `${r.lateMinutes}m` : '—'}
                        </td>
                      )}
                      {show('earlyExitDuration') && (
                        <td className="py-2.5 px-3 font-manrope text-amber-700 font-semibold">
                          {r.earlyExitMinutes > 0 ? `${r.earlyExitMinutes}m` : '—'}
                        </td>
                      )}
                      {show('overtimeDuration') && (
                        <td className="py-2.5 px-3 font-manrope text-violet-700 font-semibold">
                          {r.overtimeMinutes > 0 ? `${r.overtimeMinutes}m` : '—'}
                        </td>
                      )}
                      {show('status') && (
                        <td className="py-2.5 px-3">
                          <AttendanceStatusBadge status={r.primaryStatus} secondaryTags={r.secondaryTags} />
                        </td>
                      )}
                      {show('source') && (
                        <td className="py-2.5 px-3 text-[11px] font-semibold text-slate-600">{r.attendanceSource}</td>
                      )}
                      {show('verificationStatus') && (
                        <td className="py-2.5 px-3 text-[11px] font-bold text-slate-700">{r.verificationStatus}</td>
                      )}
                      {show('remarks') && (
                        <td className="py-2.5 px-3 text-[11px] text-slate-600 max-w-[200px] truncate">
                          {r.hrRemarks || r.holidayName || r.leaveLabel || '—'}
                        </td>
                      )}
                      {show('actions') && (
                        <td className="py-2.5 px-3 text-right whitespace-nowrap">
                          <div className="inline-flex items-center gap-1">
                            <button
                              type="button"
                              onClick={() => setProfileEmpId(r.employeeId)}
                              className="p-1.5 rounded-lg bg-slate-100 hover:bg-[#0B1F3A] hover:text-white cursor-pointer"
                              title="View Details / Attendance History"
                            >
                              <Eye size={13} />
                            </button>
                            <button
                              type="button"
                              onClick={() => setEditingRow(r)}
                              className="p-1.5 rounded-lg bg-amber-50 hover:bg-amber-100 text-amber-800 cursor-pointer"
                              title="Edit Attendance"
                            >
                              <Edit3 size={13} />
                            </button>
                            {hasPendingCorr && (
                              <button
                                type="button"
                                onClick={() => handleQuickApproveCorrection(r)}
                                className="p-1.5 rounded-lg bg-emerald-50 hover:bg-emerald-100 text-emerald-700 cursor-pointer"
                                title="Approve Correction"
                              >
                                <CheckCircle2 size={13} />
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={() => navigate('/employee-management/attendance-corrections')}
                              className="p-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 cursor-pointer"
                              title="View Correction & Audit History"
                            >
                              <History size={13} />
                            </button>
                          </div>
                        </td>
                      )}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}

        {/* Pagination */}
        <div className="px-4 py-3 bg-slate-50 border-t border-slate-200 flex flex-wrap items-center justify-between gap-2 text-xs">
          <div className="text-slate-600 font-semibold">
            Showing {rows.length === 0 ? 0 : (page - 1) * pageSize + 1}–{Math.min(page * pageSize, rows.length)} of{' '}
            {rows.length} rows
          </div>
          <div className="flex items-center gap-2">
            <select
              value={pageSize}
              onChange={(e) => {
                setPageSize(Number(e.target.value));
                setPage(1);
              }}
              className="h-8 px-2 rounded-lg border border-slate-200 bg-white font-bold"
            >
              <option value={15}>15 / page</option>
              <option value={25}>25 / page</option>
              <option value={50}>50 / page</option>
              <option value={100}>100 / page</option>
            </select>
            <button
              type="button"
              disabled={page <= 1}
              onClick={() => setPage((p) => p - 1)}
              className="px-3 py-1.5 rounded-lg border border-slate-200 bg-white font-bold disabled:opacity-50 cursor-pointer"
            >
              Prev
            </button>
            <span className="font-bold text-[#0B1F3A]">
              {page} / {totalPages}
            </span>
            <button
              type="button"
              disabled={page >= totalPages}
              onClick={() => setPage((p) => p + 1)}
              className="px-3 py-1.5 rounded-lg border border-slate-200 bg-white font-bold disabled:opacity-50 cursor-pointer"
            >
              Next
            </button>
          </div>
        </div>
      </div>

      <HREmployeeAttendanceProfileModal
        employeeId={profileEmpId}
        initialPeriod={dateFrom.slice(0, 7)}
        onClose={() => setProfileEmpId(null)}
      />

      <HRManualAttendanceModal
        row={editingRow}
        onClose={() => setEditingRow(null)}
        onSaved={() => {}}
      />

      <HRBulkImportModal
        open={showBulkModal}
        onClose={() => setShowBulkModal(false)}
        onImported={() => {}}
      />
    </div>
  );
};

export default DailyAttendanceRegisterPage;
