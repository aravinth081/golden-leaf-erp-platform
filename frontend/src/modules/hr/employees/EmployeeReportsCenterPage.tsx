// ──────────────────────────────────────────────────
// Golden Leaf Finance — Centralized 22 Employee & Attendance Reports Center
// Live Database Preview + PDF, Excel, CSV & Print Exports across Dynamic Branches
// ──────────────────────────────────────────────────

import React, { useMemo, useState } from 'react';
import { Download, FileSpreadsheet, FileText, Printer } from 'lucide-react';
import { useAuthStore, useUIStore } from '../../../store';
import { getISTTodayDateStr } from '../../../services/hrAttendanceService';
import {
  ALL_EMPLOYEE_REPORT_CATALOG,
  buildEmployeeReportPayload,
  getUnifiedEmployeeDirectory,
  type EmployeeReportKind,
} from '../../../services/hrEmployeeManagementService';
import {
  exportAttendanceCSV,
  exportAttendanceExcel,
  exportAttendancePDF,
  printAttendanceTable,
} from '../../../utils/hrAttendanceExport';
import { HREmployeeHeaderBar, useHREmployeeSync } from './HREmployeeShared';

export const EmployeeReportsCenterPage: React.FC = () => {
  const user = useAuthStore((s) => s.user);
  const selectedBranchId = useUIStore((s) => s.selectedBranchId);
  const actorRole = user?.customClaims?.role;
  const actorBranchId = user?.customClaims?.branchId || user?.customClaims?.homeBranchId || null;

  const { tick, isSyncing, triggerSync } = useHREmployeeSync();
  const today = getISTTodayDateStr();

  const [branchId, setBranchId] = useState(
    (actorRole || '').toLowerCase() === 'branch_manager'
      ? actorBranchId || 'all'
      : selectedBranchId || 'all'
  );
  const [selectedReport, setSelectedReport] = useState<EmployeeReportKind>('employee_master');
  const [dateFrom, setDateFrom] = useState(today);
  const [dateTo, setDateTo] = useState(today);
  const [period, setPeriod] = useState(today.slice(0, 7));
  const [employeeId, setEmployeeId] = useState('all');

  const employees = useMemo(() => {
    void tick;
    return getUnifiedEmployeeDirectory(actorRole, { branchId, actorBranchId });
  }, [actorRole, branchId, actorBranchId, tick]);

  const payload = useMemo(() => {
    void tick;
    return buildEmployeeReportPayload(selectedReport, actorRole, {
      branchId,
      dateFrom,
      dateTo,
      period,
      employeeId: employeeId === 'all' ? employees[0]?.id : employeeId,
      actorBranchId,
    });
  }, [selectedReport, actorRole, branchId, dateFrom, dateTo, period, employeeId, employees, actorBranchId, tick]);

  const fileBase = `GLF_${selectedReport}_${branchId}_${today}`;

  return (
    <div className="space-y-5">
      <HREmployeeHeaderBar
        title="Centralized Employee & Attendance Reports (22 Suites)"
        subtitle="Generate official Master, Directory, Branch/Dept, KYC, Attendance, Leave, Performance, Resignation & Turnover reports."
        branchId={branchId}
        onBranchChange={setBranchId}
        isSyncing={isSyncing}
        onSync={triggerSync}
        actions={
          <div className="flex flex-wrap items-center gap-1.5">
            <button type="button" onClick={() => exportAttendancePDF({ ...payload, fileName: `${fileBase}.pdf` })} className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-[#D4AF37] text-[#0B1F3A] text-xs font-extrabold cursor-pointer">
              <FileText size={13} /> PDF
            </button>
            <button type="button" onClick={() => exportAttendanceExcel({ ...payload, fileName: `${fileBase}.xls` })} className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-white/15 text-white text-xs font-bold cursor-pointer">
              <FileSpreadsheet size={13} /> Excel
            </button>
            <button type="button" onClick={() => exportAttendanceCSV({ ...payload, fileName: `${fileBase}.csv` })} className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-white/15 text-white text-xs font-bold cursor-pointer">
              <Download size={13} /> CSV
            </button>
            <button type="button" onClick={() => printAttendanceTable(payload)} className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-white/15 text-white text-xs font-bold cursor-pointer">
              <Printer size={13} /> Print
            </button>
          </div>
        }
      />

      {/* Parameters Bar */}
      <div className="bg-white rounded-2xl border border-slate-200 p-4 shadow-xs grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3 text-xs">
        <div className="lg:col-span-2">
          <label className="block font-bold text-slate-500 mb-1">Report Suite (22 Reports)</label>
          <select
            value={selectedReport}
            onChange={(e) => setSelectedReport(e.target.value as EmployeeReportKind)}
            className="w-full h-9 px-3 rounded-xl border border-slate-200 font-bold text-[#0B1F3A]"
          >
            {ALL_EMPLOYEE_REPORT_CATALOG.map((r) => (
              <option key={r.id} value={r.id}>{r.title}</option>
            ))}
          </select>
        </div>
        <div>
          <label className="block font-bold text-slate-500 mb-1">From Date</label>
          <input type="date" value={dateFrom} onChange={(e) => setDateFrom(e.target.value)} className="w-full h-9 px-3 rounded-xl border border-slate-200 font-semibold" />
        </div>
        <div>
          <label className="block font-bold text-slate-500 mb-1">To Date / Month</label>
          <div className="flex gap-1.5">
            <input type="date" value={dateTo} onChange={(e) => setDateTo(e.target.value)} className="w-1/2 h-9 px-2 rounded-xl border border-slate-200 font-semibold" />
            <input type="month" value={period} onChange={(e) => setPeriod(e.target.value)} className="w-1/2 h-9 px-2 rounded-xl border border-slate-200 font-semibold" />
          </div>
        </div>
        <div>
          <label className="block font-bold text-slate-500 mb-1">Employee (Individual Report)</label>
          <select value={employeeId} onChange={(e) => setEmployeeId(e.target.value)} className="w-full h-9 px-3 rounded-xl border border-slate-200 font-semibold">
            <option value="all">Auto / All</option>
            {employees.map((e) => (
              <option key={e.id} value={e.id}>{e.name}</option>
            ))}
          </select>
        </div>
      </div>

      {/* Quick Report Picker Cards */}
      <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-6 gap-2">
        {ALL_EMPLOYEE_REPORT_CATALOG.map((r) => (
          <button
            key={r.id}
            type="button"
            onClick={() => setSelectedReport(r.id)}
            className={`text-left p-2.5 rounded-xl border text-[11px] transition-all cursor-pointer ${
              selectedReport === r.id
                ? 'bg-[#0B1F3A] text-[#F5D061] border-[#0B1F3A] font-extrabold'
                : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50 font-semibold'
            }`}
          >
            <div className="text-[9.5px] uppercase opacity-75">{r.category}</div>
            <div className="line-clamp-2 mt-0.5">{r.title}</div>
          </button>
        ))}
      </div>

      {/* Live Preview Data Table */}
      <div className="bg-white rounded-2xl border border-slate-200 shadow-xs overflow-hidden">
        <div className="px-4 py-3 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2 text-xs">
          <div>
            <h2 className="font-extrabold text-[#0B1F3A]">{payload.title}</h2>
            <p className="text-[11px] text-slate-500">{payload.subtitle}</p>
          </div>
          <span className="px-2.5 py-0.5 rounded-full bg-slate-100 font-bold text-[#0B1F3A]">
            {payload.rows.length} Rows
          </span>
        </div>

        <div className="overflow-x-auto max-h-[60vh]">
          <table className="w-full text-xs text-left">
            <thead className="bg-slate-50 text-slate-600 sticky top-0">
              <tr>
                {payload.headers.map((h) => (
                  <th key={h} className="p-3 font-bold whitespace-nowrap">{h}</th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {payload.rows.length === 0 ? (
                <tr>
                  <td colSpan={payload.headers.length} className="p-8 text-center text-slate-500">
                    No database records available for this report selection.
                  </td>
                </tr>
              ) : (
                payload.rows.map((row, idx) => (
                  <tr key={idx} className="hover:bg-slate-50">
                    {row.map((cell, ci) => (
                      <td key={ci} className="p-3 whitespace-nowrap">{String(cell ?? '—')}</td>
                    ))}
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};

export default EmployeeReportsCenterPage;
