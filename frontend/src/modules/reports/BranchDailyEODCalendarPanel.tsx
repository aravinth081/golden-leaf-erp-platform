import React, { useState } from 'react';
import {
  Calendar,
  ChevronLeft,
  ChevronRight,
  CheckCircle2,
  Wallet,
  AlertTriangle,
  Briefcase,
  Coins,
  Store,
  Download,
  Eye,
  Save,
  Building2,
} from 'lucide-react';
import { Avatar } from '../../components/ui';
import type {
  DailyBranchEODReport,
  MonthlyBranchEODCalendar,
  BranchEODStatus,
} from '../../services/dailyBranchEodService';

interface BranchDailyEODCalendarPanelProps {
  calendar: MonthlyBranchEODCalendar;
  selectedDayReport: DailyBranchEODReport;
  selectedDate: string;
  onSelectDate: (rawDate: string) => void;
  onPrevMonth: () => void;
  onNextMonth: () => void;
  onJumpToday: () => void;
  onSaveEODSnapshot: () => void;
  onPreviewDayPDF: () => void;
  onDownloadDayPDF: () => void;
  activeBranchName: string;
  eodJustSaved: boolean;
}

const WEEKDAY_LABELS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'] as const;

const fmtINR = (amount: number) => `₹${Math.round(amount || 0).toLocaleString('en-IN')}`;

function fmtCompactINR(amount: number): string {
  const n = Math.round(amount || 0);
  if (n >= 100000) return `₹${(n / 100000).toFixed(1)}L`;
  if (n >= 1000) return `₹${(n / 1000).toFixed(n >= 10000 ? 0 : 1)}k`;
  return `₹${n.toLocaleString('en-IN')}`;
}

function EodStatusPill({ status }: { status: BranchEODStatus }) {
  if (status === 'EOD Confirmed') {
    return (
      <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-emerald-50 text-emerald-700 border border-emerald-200">
        <span className="w-1.5 h-1.5 rounded-full bg-emerald-600" />
        <span>EOD Confirmed</span>
      </span>
    );
  }
  if (status === 'EOD Generated') {
    return (
      <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-blue-50 text-blue-700 border border-blue-200">
        <span className="w-1.5 h-1.5 rounded-full bg-blue-600" />
        <span>EOD Generated</span>
      </span>
    );
  }
  if (status === 'Active Day') {
    return (
      <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-amber-50 text-amber-800 border border-amber-200">
        <span className="w-1.5 h-1.5 rounded-full bg-amber-500 animate-pulse" />
        <span>Active Day</span>
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-slate-100 text-slate-500 border border-slate-200">
      <span className="w-1.5 h-1.5 rounded-full bg-slate-400" />
      <span>No Activity</span>
    </span>
  );
}

export const BranchDailyEODCalendarPanel: React.FC<BranchDailyEODCalendarPanelProps> = ({
  calendar,
  selectedDayReport,
  selectedDate,
  onSelectDate,
  onPrevMonth,
  onNextMonth,
  onJumpToday,
  onSaveEODSnapshot,
  onPreviewDayPDF,
  onDownloadDayPDF,
  activeBranchName,
  eodJustSaved,
}) => {
  const [drillTab, setDrillTab] = useState<'collections' | 'pending' | 'loans'>('collections');
  const t = selectedDayReport.totals;

  return (
    <div className="p-4 sm:p-5 space-y-6 font-sans">
      {/* ── 1. INTERACTIVE MONTHLY EOD CALENDAR ── */}
      <div className="border border-slate-200 rounded-2xl overflow-hidden bg-white shadow-2xs">
        <div className="bg-slate-50/90 px-4 sm:px-5 py-3.5 border-b border-slate-200 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div className="flex items-center gap-2 flex-wrap">
            <button
              type="button"
              onClick={onPrevMonth}
              className="p-1.5 rounded-lg bg-white hover:bg-slate-100 border border-slate-200 text-[#0B1F3A] cursor-pointer transition-colors"
              aria-label="Previous month"
            >
              <ChevronLeft size={16} />
            </button>
            <div className="flex items-center gap-2 px-2">
              <Calendar size={16} className="text-[#D4AF37]" />
              <span className="text-sm sm:text-base font-extrabold text-[#0B1F3A]">
                {calendar.monthLabel}
              </span>
            </div>
            <button
              type="button"
              onClick={onNextMonth}
              className="p-1.5 rounded-lg bg-white hover:bg-slate-100 border border-slate-200 text-[#0B1F3A] cursor-pointer transition-colors"
              aria-label="Next month"
            >
              <ChevronRight size={16} />
            </button>
            <button
              type="button"
              onClick={onJumpToday}
              className="ml-1 px-2.5 py-1 rounded-lg bg-[#0B1F3A] text-[#F5D061] text-[11px] font-bold hover:brightness-110 cursor-pointer transition-all"
            >
              Today
            </button>
          </div>

          <div className="flex items-center gap-2 flex-wrap">
            <span className="px-2.5 py-1 rounded-lg bg-white border border-slate-200 text-[11px] font-bold text-[#0B1F3A]">
              Active Days: <strong className="text-blue-700">{calendar.activeDays}</strong>
            </span>
            <span className="px-2.5 py-1 rounded-lg bg-emerald-50 border border-emerald-200 text-[11px] font-bold text-emerald-800 tabular-nums">
              Collected: {fmtINR(calendar.totals.collectionsAmount)}
            </span>
            <span className="px-2.5 py-1 rounded-lg bg-rose-50 border border-rose-200 text-[11px] font-bold text-rose-800 tabular-nums">
              Pending: {fmtINR(calendar.totals.pendingAmount)}
            </span>
            <span className="px-2.5 py-1 rounded-lg bg-blue-50 border border-blue-200 text-[11px] font-bold text-blue-800 tabular-nums">
              New Loans: {calendar.totals.totalNewLoansCount} ({fmtCompactINR(calendar.totals.totalNewLoansAmount)})
            </span>
          </div>
        </div>

        <div className="p-3 sm:p-4">
          <div className="grid grid-cols-7 gap-1.5 sm:gap-2 mb-2">
            {WEEKDAY_LABELS.map((wd) => (
              <div
                key={wd}
                className="text-center text-[10.5px] font-extrabold uppercase tracking-wider text-slate-500 py-1"
              >
                {wd}
              </div>
            ))}
          </div>

          <div className="grid grid-cols-7 gap-1.5 sm:gap-2">
            {Array.from({ length: calendar.firstWeekday }).map((_, idx) => (
              <div
                key={`pad-${idx}`}
                className="min-h-[76px] sm:min-h-[90px] rounded-xl bg-slate-50/50 border border-slate-100"
              />
            ))}

            {calendar.days.map((cell) => {
              const isSelected = cell.rawDate === selectedDate;
              return (
                <button
                  key={cell.rawDate}
                  type="button"
                  onClick={() => onSelectDate(cell.rawDate)}
                  className={`min-h-[76px] sm:min-h-[90px] p-1.5 sm:p-2 rounded-xl border text-left flex flex-col justify-between transition-all cursor-pointer ${
                    isSelected
                      ? 'border-2 border-[#D4AF37] bg-[#0B1F3A]/[0.05] ring-2 ring-[#0B1F3A]/20 shadow-xs'
                      : cell.hasActivity
                      ? 'border-slate-200 bg-white hover:border-[#D4AF37]/70 hover:bg-blue-50/30'
                      : 'border-slate-100 bg-slate-50/40 hover:border-slate-300'
                  }`}
                >
                  <div className="flex items-center justify-between gap-1 w-full">
                    <span
                      className={`text-xs font-extrabold tabular-nums ${
                        isSelected
                          ? 'text-[#0B1F3A]'
                          : cell.isToday
                          ? 'text-blue-700'
                          : 'text-slate-700'
                      }`}
                    >
                      {cell.dayNumber}
                    </span>
                    <div className="flex items-center gap-1">
                      {cell.isToday && (
                        <span className="hidden sm:inline px-1.5 py-0.2 rounded bg-blue-100 text-blue-800 text-[9px] font-bold">
                          Today
                        </span>
                      )}
                      {(cell.eodConfirmed || cell.hasSavedSnapshot) && (
                        <span
                          className={`w-2 h-2 rounded-full shrink-0 ${
                            cell.eodConfirmed ? 'bg-emerald-500' : 'bg-blue-500'
                          }`}
                          title={cell.eodStatus}
                        />
                      )}
                    </div>
                  </div>

                  {cell.hasActivity ? (
                    <div className="space-y-0.5 w-full mt-1">
                      {(cell.collectionsAmount > 0 || cell.collectionsCount > 0) && (
                        <div className="px-1.5 py-0.5 rounded bg-emerald-50 text-emerald-700 text-[9.5px] font-bold truncate tabular-nums">
                          +{fmtCompactINR(cell.collectionsAmount)}
                        </div>
                      )}
                      {(cell.pendingAmount > 0 || cell.pendingCount > 0) && (
                        <div className="px-1.5 py-0.5 rounded bg-rose-50 text-rose-700 text-[9.5px] font-bold truncate tabular-nums">
                          P: {fmtCompactINR(cell.pendingAmount)}
                        </div>
                      )}
                      {cell.totalNewLoansCount > 0 && (
                        <div className="px-1.5 py-0.5 rounded bg-blue-50 text-blue-700 text-[9.5px] font-bold truncate tabular-nums">
                          {cell.totalNewLoansCount} Loan{cell.totalNewLoansCount > 1 ? 's' : ''}
                        </div>
                      )}
                    </div>
                  ) : (
                    <span className="text-[9.5px] text-slate-300 font-medium self-end">—</span>
                  )}
                </button>
              );
            })}
          </div>

          <div className="mt-3 pt-2.5 border-t border-slate-100 flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-500">
            <div className="flex items-center gap-4 flex-wrap">
              <span className="inline-flex items-center gap-1.5">
                <span className="w-2 h-2 rounded-full bg-emerald-500" />
                <span>EOD Confirmed</span>
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="w-2 h-2 rounded-full bg-blue-500" />
                <span>EOD Snapshot Saved</span>
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="px-1.5 py-0.5 rounded bg-emerald-50 text-emerald-700 text-[9.5px] font-bold">+Amt</span>
                <span>Collections</span>
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="px-1.5 py-0.5 rounded bg-rose-50 text-rose-700 text-[9.5px] font-bold">P:Amt</span>
                <span>Pending</span>
              </span>
            </div>
            <span className="font-semibold text-[#0B1F3A]">
              Click any date to inspect its full Daily Branch EOD Report
            </span>
          </div>
        </div>
      </div>

      {/* ── 2. SELECTED DATE END-OF-DAY BRANCH REPORT ── */}
      <div className="border border-slate-200 rounded-2xl overflow-hidden bg-white shadow-xs">
        <div className="bg-[#0B1F3A] px-4 sm:px-5 py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-white/10">
          <div>
            <h3 className="text-xs sm:text-sm font-extrabold text-white tracking-wide flex items-center gap-2">
              <Building2 size={15} className="text-[#D4AF37]" />
              <span>
                DAILY BRANCH EOD REPORT — {selectedDayReport.dateDisplay} ({selectedDayReport.dayOfWeek})
              </span>
            </h3>
            <p className="text-[11px] text-slate-300 mt-0.5">
              Scope: <strong className="text-[#F5D061]">{activeBranchName}</strong>
              {selectedDayReport.eodGeneratedAt && (
                <span>
                  {' '}• Snapshot saved{' '}
                  {new Date(selectedDayReport.eodGeneratedAt).toLocaleTimeString('en-IN', {
                    hour: '2-digit',
                    minute: '2-digit',
                  })}
                </span>
              )}
            </p>
          </div>

          <div className="flex items-center gap-2 flex-wrap">
            <button
              type="button"
              onClick={onSaveEODSnapshot}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-bold transition-all cursor-pointer ${
                eodJustSaved
                  ? 'bg-emerald-500 text-white'
                  : 'bg-white/15 hover:bg-white/25 text-white border border-white/20'
              }`}
            >
              {eodJustSaved ? <CheckCircle2 size={13} /> : <Save size={13} className="text-[#F5D061]" />}
              <span>{eodJustSaved ? 'EOD Snapshot Saved' : 'Save EOD Snapshot'}</span>
            </button>
            <button
              type="button"
              onClick={onPreviewDayPDF}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-white/10 hover:bg-white/20 text-white text-xs font-semibold border border-white/20 transition-all cursor-pointer"
            >
              <Eye size={13} className="text-[#F5D061]" />
              <span>Preview Day PDF</span>
            </button>
            <button
              type="button"
              onClick={onDownloadDayPDF}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-gradient-to-r from-[#F5D061] to-[#D4AF37] text-[#0B1F3A] text-xs font-extrabold shadow-sm hover:brightness-105 transition-all cursor-pointer"
            >
              <Download size={13} />
              <span>Download Day PDF</span>
            </button>
          </div>
        </div>

        {/* 5 Daily EOD Metric Cards */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3 p-4 bg-slate-50/60 border-b border-slate-200">
          <div className="bg-white rounded-xl p-3.5 border border-emerald-200/80 shadow-2xs">
            <div className="flex items-center justify-between text-[11px] font-bold text-slate-500 uppercase">
              <span>Collection Amount</span>
              <Wallet size={14} className="text-emerald-600" />
            </div>
            <div className="text-lg font-extrabold text-emerald-700 font-manrope mt-1 tabular-nums">
              {fmtINR(t.collectionsAmount)}
            </div>
            <div className="text-[10.5px] text-slate-500 mt-1 truncate">
              {t.collectionsCount} receipts • Cash {fmtCompactINR(t.cashCollections)} • UPI {fmtCompactINR(t.digitalCollections)}
            </div>
          </div>

          <div className="bg-white rounded-xl p-3.5 border border-rose-200/80 shadow-2xs">
            <div className="flex items-center justify-between text-[11px] font-bold text-slate-500 uppercase">
              <span>Arrear / Pending Amount</span>
              <AlertTriangle size={14} className="text-rose-600" />
            </div>
            <div className="text-lg font-extrabold text-rose-700 font-manrope mt-1 tabular-nums">
              {fmtINR(t.pendingAmount)}
            </div>
            <div className="text-[10.5px] text-slate-500 mt-1">
              {t.pendingCount} pending accounts
            </div>
          </div>

          <div className="bg-white rounded-xl p-3.5 border border-blue-200/80 shadow-2xs">
            <div className="flex items-center justify-between text-[11px] font-bold text-slate-500 uppercase">
              <span>New Group Loans</span>
              <Briefcase size={14} className="text-blue-600" />
            </div>
            <div className="text-lg font-extrabold text-[#0B1F3A] font-manrope mt-1 tabular-nums">
              {t.newGroupLoansCount} <span className="text-xs font-bold text-slate-500">({fmtINR(t.newGroupLoansAmount)})</span>
            </div>
            <div className="text-[10.5px] text-slate-500 mt-1">Group originations</div>
          </div>

          <div className="bg-white rounded-xl p-3.5 border border-amber-200/80 shadow-2xs">
            <div className="flex items-center justify-between text-[11px] font-bold text-slate-500 uppercase">
              <span>Gold Loans</span>
              <Coins size={14} className="text-[#D4AF37]" />
            </div>
            <div className="text-lg font-extrabold text-amber-900 font-manrope mt-1 tabular-nums">
              {t.goldLoansCount} <span className="text-xs font-bold text-slate-500">({fmtINR(t.goldLoansAmount)})</span>
            </div>
            <div className="text-[10.5px] text-slate-500 mt-1">Gold vault loans</div>
          </div>

          <div className="bg-white rounded-xl p-3.5 border border-emerald-200/80 shadow-2xs">
            <div className="flex items-center justify-between text-[11px] font-bold text-slate-500 uppercase">
              <span>Business Loans</span>
              <Store size={14} className="text-emerald-700" />
            </div>
            <div className="text-lg font-extrabold text-emerald-900 font-manrope mt-1 tabular-nums">
              {t.businessLoansCount} <span className="text-xs font-bold text-slate-500">({fmtINR(t.businessLoansAmount)})</span>
            </div>
            <div className="text-[10.5px] text-slate-500 mt-1">Business loan disbursements</div>
          </div>
        </div>

        {/* Branch-Wise Breakdown for Selected Date */}
        <div className="overflow-x-auto border-b border-slate-200">
          <table className="w-full text-left text-xs border-collapse min-w-[1060px]">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50/80 text-slate-600 font-bold text-[11px] uppercase tracking-wider">
                <th className="py-3 px-4">Branch</th>
                <th className="py-3 px-4">Manager</th>
                <th className="py-3 px-4 text-right">Collection Amount</th>
                <th className="py-3 px-4 text-right">Arrear Amount</th>
                <th className="py-3 px-4 text-right">Group Loans</th>
                <th className="py-3 px-4 text-right">Gold Loans</th>
                <th className="py-3 px-4 text-right">Business Loans</th>
                <th className="py-3 px-4 text-right">Total New Loans</th>
                <th className="py-3 px-4 text-center">EOD Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {selectedDayReport.branchRows.map((b, idx) => (
                <tr key={b.branchId} className={idx % 2 === 1 ? 'bg-slate-50/40' : 'bg-white'}>
                  <td className="py-3 px-4">
                    <div className="font-bold text-[#0B1F3A]">{b.branchName}</div>
                    <div className="text-[10.5px] font-mono text-slate-400">{b.branchCode}</div>
                  </td>
                  <td className="py-3 px-4">
                    <div className="flex items-center gap-2">
                      <Avatar name={b.manager} size="xs" />
                      <span className="font-semibold text-slate-700">{b.manager}</span>
                    </div>
                  </td>
                  <td className="py-3 px-4 text-right tabular-nums">
                    <div className="font-bold text-emerald-700">{fmtINR(b.collectionsAmount)}</div>
                    <div className="text-[10.5px] text-slate-400">{b.collectionsCount} receipts</div>
                  </td>
                  <td className="py-3 px-4 text-right tabular-nums">
                    <div className="font-bold text-rose-700">{fmtINR(b.pendingAmount)}</div>
                    <div className="text-[10.5px] text-slate-400">{b.pendingCount} due</div>
                  </td>
                  <td className="py-3 px-4 text-right tabular-nums">
                    <div className="font-bold text-[#0B1F3A]">{fmtINR(b.newGroupLoansAmount)}</div>
                    <div className="text-[10.5px] text-slate-400">{b.newGroupLoansCount} loans</div>
                  </td>
                  <td className="py-3 px-4 text-right tabular-nums">
                    <div className="font-bold text-amber-900">{fmtINR(b.goldLoansAmount)}</div>
                    <div className="text-[10.5px] text-slate-400">{b.goldLoansCount} loans</div>
                  </td>
                  <td className="py-3 px-4 text-right tabular-nums">
                    <div className="font-bold text-emerald-900">{fmtINR(b.businessLoansAmount)}</div>
                    <div className="text-[10.5px] text-slate-400">{b.businessLoansCount} loans</div>
                  </td>
                  <td className="py-3 px-4 text-right tabular-nums">
                    <div className="font-extrabold text-[#0B1F3A]">{fmtINR(b.totalNewLoansAmount)}</div>
                    <div className="text-[10.5px] text-slate-500">{b.totalNewLoansCount} total</div>
                  </td>
                  <td className="py-3 px-4 text-center">
                    <EodStatusPill status={b.eodStatus} />
                  </td>
                </tr>
              ))}
            </tbody>
            <tfoot>
              <tr className="bg-[#0B1F3A]/[0.04] border-t-2 border-slate-300 font-bold text-xs">
                <td colSpan={2} className="py-3 px-4 text-[#0B1F3A] uppercase tracking-wider">
                  Day Total ({selectedDayReport.dateDisplay})
                </td>
                <td className="py-3 px-4 text-right text-emerald-700 tabular-nums">
                  {fmtINR(t.collectionsAmount)}
                </td>
                <td className="py-3 px-4 text-right text-rose-700 tabular-nums">
                  {fmtINR(t.pendingAmount)}
                </td>
                <td className="py-3 px-4 text-right text-[#0B1F3A] tabular-nums">
                  {fmtINR(t.newGroupLoansAmount)}
                </td>
                <td className="py-3 px-4 text-right text-amber-900 tabular-nums">
                  {fmtINR(t.goldLoansAmount)}
                </td>
                <td className="py-3 px-4 text-right text-emerald-900 tabular-nums">
                  {fmtINR(t.businessLoansAmount)}
                </td>
                <td className="py-3 px-4 text-right text-[#0B1F3A] tabular-nums font-extrabold">
                  {fmtINR(t.totalNewLoansAmount)}
                </td>
                <td className="py-3 px-4 text-center text-slate-600">
                  {t.collectionsCount + t.pendingCount + t.totalNewLoansCount} events
                </td>
              </tr>
            </tfoot>
          </table>
        </div>

        {/* Drill-Down Activity Tabs for Selected Date */}
        <div className="p-4">
          <div className="flex items-center gap-2 flex-wrap mb-3">
            {(
              [
                { id: 'collections', label: `Collections (${selectedDayReport.collections.length})` },
                { id: 'pending', label: `Pending (${selectedDayReport.pendingEntries.length})` },
                { id: 'loans', label: `New Loans (${selectedDayReport.newLoans.length})` },
              ] as const
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setDrillTab(tab.id)}
                className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-all cursor-pointer ${
                  drillTab === tab.id
                    ? 'bg-[#0B1F3A] text-[#F5D061] shadow-2xs'
                    : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          {drillTab === 'collections' && (
            selectedDayReport.collections.length === 0 ? (
              <p className="text-xs text-slate-500 py-4 text-center">
                No collection receipts recorded on {selectedDayReport.dateDisplay}.
              </p>
            ) : (
              <div className="overflow-x-auto border border-slate-200 rounded-xl">
                <table className="w-full text-left text-xs border-collapse min-w-[780px]">
                  <thead>
                    <tr className="bg-slate-50 border-b border-slate-200 text-slate-600 font-bold text-[11px] uppercase">
                      <th className="py-2.5 px-3">Time</th>
                      <th className="py-2.5 px-3">Group / Vertical</th>
                      <th className="py-2.5 px-3">Customer &amp; Loan</th>
                      <th className="py-2.5 px-3">Receipt</th>
                      <th className="py-2.5 px-3">Collected By</th>
                      <th className="py-2.5 px-3">Branch</th>
                      <th className="py-2.5 px-3 text-right">Amount</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {selectedDayReport.collections.map((c) => (
                      <tr key={c.id} className="hover:bg-blue-50/30">
                        <td className="py-2.5 px-3 font-mono text-slate-600">{c.time}</td>
                        <td className="py-2.5 px-3">
                          <span className="font-bold text-[#0B1F3A]">{c.groupName}</span>
                          <span className="ml-1.5 text-[10px] text-slate-500">({c.loanVertical})</span>
                        </td>
                        <td className="py-2.5 px-3">
                          <span className="font-semibold text-[#0B1F3A]">{c.customerName}</span>
                          <span className="ml-1.5 font-mono text-[10.5px] text-slate-400">{c.loanId}</span>
                        </td>
                        <td className="py-2.5 px-3 font-mono text-slate-600">{c.receiptNumber}</td>
                        <td className="py-2.5 px-3 font-semibold text-slate-700">{c.collectedBy}</td>
                        <td className="py-2.5 px-3 text-slate-600">{c.branchName}</td>
                        <td className="py-2.5 px-3 text-right font-bold text-emerald-700 tabular-nums">
                          {fmtINR(c.amount)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )
          )}

          {drillTab === 'pending' && (
            selectedDayReport.pendingEntries.length === 0 ? (
              <p className="text-xs text-slate-500 py-4 text-center">
                No pending collection entries logged on {selectedDayReport.dateDisplay}.
              </p>
            ) : (
              <div className="overflow-x-auto border border-slate-200 rounded-xl">
                <table className="w-full text-left text-xs border-collapse min-w-[740px]">
                  <thead>
                    <tr className="bg-slate-50 border-b border-slate-200 text-slate-600 font-bold text-[11px] uppercase">
                      <th className="py-2.5 px-3">Group</th>
                      <th className="py-2.5 px-3">Customer &amp; Loan</th>
                      <th className="py-2.5 px-3">Assigned CRO</th>
                      <th className="py-2.5 px-3">Branch</th>
                      <th className="py-2.5 px-3 text-center">Status</th>
                      <th className="py-2.5 px-3 text-right">Pending Due</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {selectedDayReport.pendingEntries.map((p) => (
                      <tr key={p.id} className="hover:bg-rose-50/30">
                        <td className="py-2.5 px-3 font-bold text-[#0B1F3A]">{p.groupName}</td>
                        <td className="py-2.5 px-3">
                          <span className="font-semibold text-[#0B1F3A]">{p.customerName}</span>
                          <span className="ml-1.5 font-mono text-[10.5px] text-slate-400">{p.loanId}</span>
                        </td>
                        <td className="py-2.5 px-3 text-slate-700">{p.collectedBy}</td>
                        <td className="py-2.5 px-3 text-slate-600">{p.branchName}</td>
                        <td className="py-2.5 px-3 text-center">
                          <span className="px-2 py-0.5 rounded-full bg-rose-50 text-rose-700 border border-rose-200 text-[10.5px] font-bold">
                            {p.status}
                          </span>
                        </td>
                        <td className="py-2.5 px-3 text-right font-bold text-rose-700 tabular-nums">
                          {fmtINR(p.pendingAmount > 0 ? p.pendingAmount : Math.max(0, p.expectedAmount - p.amount))}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )
          )}

          {drillTab === 'loans' && (
            selectedDayReport.newLoans.length === 0 ? (
              <p className="text-xs text-slate-500 py-4 text-center">
                No new Group, Gold, or Business loans originated on {selectedDayReport.dateDisplay}.
              </p>
            ) : (
              <div className="overflow-x-auto border border-slate-200 rounded-xl">
                <table className="w-full text-left text-xs border-collapse min-w-[780px]">
                  <thead>
                    <tr className="bg-slate-50 border-b border-slate-200 text-slate-600 font-bold text-[11px] uppercase">
                      <th className="py-2.5 px-3">Loan Vertical</th>
                      <th className="py-2.5 px-3">Loan ID</th>
                      <th className="py-2.5 px-3">Customer</th>
                      <th className="py-2.5 px-3">Product / Details</th>
                      <th className="py-2.5 px-3">Branch</th>
                      <th className="py-2.5 px-3">Status</th>
                      <th className="py-2.5 px-3 text-right">Amount</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {selectedDayReport.newLoans.map((l) => (
                      <tr key={`${l.vertical}-${l.id}`} className="hover:bg-blue-50/30">
                        <td className="py-2.5 px-3">
                          <span
                            className={`px-2 py-0.5 rounded-md text-[10.5px] font-bold border ${
                              l.vertical === 'Gold Loan'
                                ? 'bg-amber-50 text-amber-800 border-amber-200'
                                : l.vertical === 'Business Loan'
                                ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                                : 'bg-blue-50 text-blue-800 border-blue-200'
                            }`}
                          >
                            {l.vertical}
                          </span>
                        </td>
                        <td className="py-2.5 px-3 font-mono font-bold text-[#0B1F3A]">{l.id}</td>
                        <td className="py-2.5 px-3 font-semibold text-[#0B1F3A]">{l.customerName}</td>
                        <td className="py-2.5 px-3 text-slate-600">{l.subtitle}</td>
                        <td className="py-2.5 px-3 text-slate-600">{l.branchName}</td>
                        <td className="py-2.5 px-3 text-slate-700 font-semibold">{l.status}</td>
                        <td className="py-2.5 px-3 text-right font-bold text-[#0B1F3A] tabular-nums">
                          {fmtINR(l.amount)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )
          )}
        </div>
      </div>
    </div>
  );
};
