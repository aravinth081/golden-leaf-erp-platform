import React, { useMemo } from 'react';
import { TrendingUp, Building2, Calendar, IndianRupee } from 'lucide-react';
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  Tooltip,
  CartesianGrid,
  Legend,
} from 'recharts';
import { BranchSwitchPill } from '../../components/layout/BranchSwitchPill';
import { useUIStore } from '../../store';
import { getStoredBranches } from '../../services/branchService';
import { matchBranchId } from '../../services/creditManagerService';
import {
  getMonitoredCollections,
  getMonitoredLoans,
} from '../../services/monitoringDataService';

function formatINR(val: number): string {
  return `₹${Math.round(val).toLocaleString('en-IN')}`;
}

export const ProfitAnalyticsPage: React.FC = () => {
  const selectedBranchId = useUIStore((s) => s.selectedBranchId);
  const branchFilter = selectedBranchId && selectedBranchId !== 'all' ? selectedBranchId : null;

  const profitData = useMemo(() => {
    const branches = getStoredBranches();
    const loans = getMonitoredLoans(branchFilter);
    const collections = getMonitoredCollections(branchFilter);

    const now = new Date();
    const todayStart = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
    const weekStart = todayStart - 6 * 24 * 60 * 60 * 1000;
    const fifteenDaysStart = todayStart - 14 * 24 * 60 * 60 * 1000;

    // Estimate interest/profit margin per loan (e.g. totalPayable - principal, or ~20% margin if not set)
    const loanMarginById = new Map<string, number>();
    for (const l of loans) {
      const principal = Number(l.principalAmount || 0);
      const totalPayable = Number((l as any).totalPayable || principal * 1.2);
      const ratio = totalPayable > 0 ? Math.max(0, (totalPayable - principal) / totalPayable) : 0.2;
      loanMarginById.set(l.id, ratio);
    }

    let overallProfit = 0;
    let dailyProfit = 0;
    let weeklyProfit = 0;
    let fifteenDaysProfit = 0;

    const branchMap = new Map<
      string,
      {
        branchId: string;
        branchName: string;
        daily: number;
        weekly: number;
        fifteenDays: number;
        overall: number;
      }
    >();

    for (const b of branches) {
      branchMap.set(b.id, {
        branchId: b.id,
        branchName: `${b.name} (${b.code})`,
        daily: 0,
        weekly: 0,
        fifteenDays: 0,
        overall: 0,
      });
    }

    for (const c of collections) {
      const collected = Number(c.collectedAmount || 0);
      if (collected <= 0) continue;
      const marginRatio = loanMarginById.get((c as any).loanId || '') ?? 0.2;
      const profit = collected * marginRatio;

      overallProfit += profit;

      const rawDate = (c as any).collectionDate || (c as any).date || (c as any).createdAt || '';
      const d = rawDate ? new Date(rawDate) : null;
      const ts = d && !Number.isNaN(d.getTime()) ? d.getTime() : 0;

      const isToday = ts >= todayStart;
      const isWeek = ts >= weekStart;
      const isFifteen = ts >= fifteenDaysStart;

      if (isToday) dailyProfit += profit;
      if (isWeek) weeklyProfit += profit;
      if (isFifteen) fifteenDaysProfit += profit;

      const cBranch = c.branchId || c.branchName || '';
      const matchedBranch = branches.find(
        (b) =>
          matchBranchId(cBranch, b.id) ||
          (b.code ? matchBranchId(cBranch, b.code) : false) ||
          matchBranchId(cBranch, b.name)
      );
      if (matchedBranch) {
        const entry = branchMap.get(matchedBranch.id)!;
        entry.overall += profit;
        if (isToday) entry.daily += profit;
        if (isWeek) entry.weekly += profit;
        if (isFifteen) entry.fifteenDays += profit;
      }
    }

    return {
      overallProfit,
      dailyProfit,
      weeklyProfit,
      fifteenDaysProfit,
      branchRows: Array.from(branchMap.values()),
    };
  }, [branchFilter]);

  return (
    <div className="p-4 sm:p-6 space-y-6 max-w-7xl mx-auto">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-xl sm:text-2xl font-bold text-[#0B1F3A] font-display flex items-center gap-2">
            <TrendingUp size={22} className="text-[#D4AF37]" />
            <span>Profit &amp; Margin Analytics</span>
          </h1>
          <p className="text-xs text-slate-500 mt-0.5">
            Overall, Branch-wise, Daily, Weekly (7D), and 15-Day Profit breakdown
          </p>
        </div>
        <BranchSwitchPill allowAllForAdmin />
      </div>

      {/* 4 Summary Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-xs">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
              Overall Branch Profit
            </span>
            <IndianRupee size={16} className="text-[#D4AF37]" />
          </div>
          <p className="text-2xl font-extrabold text-[#0B1F3A] mt-2 tabular-nums">
            {formatINR(profitData.overallProfit)}
          </p>
          <p className="text-[11px] text-slate-500 mt-1">Total net interest margin</p>
        </div>

        <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-xs">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
              Daily Profit (Today)
            </span>
            <Calendar size={16} className="text-emerald-600" />
          </div>
          <p className="text-2xl font-extrabold text-emerald-700 mt-2 tabular-nums">
            {formatINR(profitData.dailyProfit)}
          </p>
          <p className="text-[11px] text-slate-500 mt-1">Earned today</p>
        </div>

        <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-xs">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
              Weekly Profit (7 Days)
            </span>
            <TrendingUp size={16} className="text-blue-600" />
          </div>
          <p className="text-2xl font-extrabold text-blue-700 mt-2 tabular-nums">
            {formatINR(profitData.weeklyProfit)}
          </p>
          <p className="text-[11px] text-slate-500 mt-1">Last 7 days</p>
        </div>

        <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-xs">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
              15 Days Profit
            </span>
            <TrendingUp size={16} className="text-indigo-600" />
          </div>
          <p className="text-2xl font-extrabold text-indigo-700 mt-2 tabular-nums">
            {formatINR(profitData.fifteenDaysProfit)}
          </p>
          <p className="text-[11px] text-slate-500 mt-1">Last 15 days</p>
        </div>
      </div>

      {/* Profit Analytics Chart */}
      <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-xs">
        <div className="flex items-center justify-between mb-4">
          <div>
            <h2 className="text-sm font-bold text-[#0B1F3A] uppercase tracking-wider">
              Branch-Wise Profit Chart
            </h2>
            <p className="text-xs text-slate-500">
              Real-time comparison of Daily, 7-Day, 15-Day, and Overall profit per branch
            </p>
          </div>
        </div>
        <div className="h-72 w-full">
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={profitData.branchRows} margin={{ top: 10, right: 16, left: 0, bottom: 5 }}>
              <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
              <XAxis dataKey="branchName" tick={{ fontSize: 11, fill: '#475569' }} />
              <YAxis tick={{ fontSize: 11, fill: '#475569' }} />
              <Tooltip formatter={(value: any) => formatINR(Number(value || 0))} />
              <Legend wrapperStyle={{ fontSize: 12 }} />
              <Bar dataKey="daily" name="Daily Profit" fill="#10B981" radius={[4, 4, 0, 0]} />
              <Bar dataKey="weekly" name="Weekly (7D)" fill="#3B82F6" radius={[4, 4, 0, 0]} />
              <Bar dataKey="fifteenDays" name="15 Days" fill="#6366F1" radius={[4, 4, 0, 0]} />
              <Bar dataKey="overall" name="Overall Profit" fill="#0B1F3A" radius={[4, 4, 0, 0]} />
            </BarChart>
          </ResponsiveContainer>
        </div>
      </div>

      {/* Branch-wise Profit Table */}
      <div className="bg-white rounded-2xl border border-slate-200 shadow-xs overflow-hidden">
        <div className="px-5 py-3.5 bg-[#0B1F3A] text-white flex items-center gap-2">
          <Building2 size={16} className="text-[#D4AF37]" />
          <h2 className="text-xs font-bold uppercase tracking-wider">
            Branch-Wise Profit Breakdown
          </h2>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs border-collapse min-w-[680px]">
            <thead>
              <tr className="bg-slate-50 border-b border-slate-200 text-slate-600 font-bold uppercase text-[11px]">
                <th className="py-3 px-4">Branch</th>
                <th className="py-3 px-4 text-right">Daily Profit</th>
                <th className="py-3 px-4 text-right">Weekly Profit (7D)</th>
                <th className="py-3 px-4 text-right">15 Days Profit</th>
                <th className="py-3 px-4 text-right">Overall Profit</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {profitData.branchRows.map((b) => (
                <tr key={b.branchId} className="hover:bg-slate-50/70">
                  <td className="py-3 px-4 font-bold text-[#0B1F3A]">{b.branchName}</td>
                  <td className="py-3 px-4 text-right font-semibold text-emerald-700 tabular-nums">
                    {formatINR(b.daily)}
                  </td>
                  <td className="py-3 px-4 text-right font-semibold text-blue-700 tabular-nums">
                    {formatINR(b.weekly)}
                  </td>
                  <td className="py-3 px-4 text-right font-semibold text-indigo-700 tabular-nums">
                    {formatINR(b.fifteenDays)}
                  </td>
                  <td className="py-3 px-4 text-right font-extrabold text-[#0B1F3A] tabular-nums">
                    {formatINR(b.overall)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};

export default ProfitAnalyticsPage;
