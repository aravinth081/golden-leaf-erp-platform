// ──────────────────────────────────────────────────
// Golden Leaf Finance — Real-Time Collections Performance & Operations Hub
// Displays live Today Collection, Branch-wise Collection, Monthly Collection
// Performance, and Field Route Operations from live cloud/local ledger sources.
// ──────────────────────────────────────────────────

import React, { useState, useEffect, useMemo, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import { motion } from 'framer-motion';
import {
  Wallet,
  TrendingUp,
  Clock,
  CheckCircle2,
  ArrowRight,
  Calendar,
  MapPin,
  Download,
  FileText,
  DollarSign,
  Building2,
  RefreshCw,
  BarChart3,
  Award,
  Radio,
} from 'lucide-react';
import {
  ResponsiveContainer,
  AreaChart,
  Area,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
} from 'recharts';
import { DataTable } from '../../components/ui';
import type { Column } from '../../components/ui';
import { BranchSwitchPill } from '../../components/layout/BranchSwitchPill';
import { generateReportPDF } from '../../utils/pdfLazy';
import { useAuthStore, useUIStore } from '../../store';
import { canSwitchAllBranches } from '../../types';
import { resolveEffectiveBranchId } from '../../utils/branchScope';
import { getStoredBranches } from '../../services/branchService';
import {
  getMonitoredCollections,
  subscribeToLiveCollectionUpdates,
  type MonitoredCollection,
} from '../../services/monitoringDataService';
import {
  computeBranchWiseCollectionSummary,
  computeMonthlyCollectionPerformance,
  computeTodayCollectionSummary,
  getLocalYmd,
  syncAllCollectionSourcesFromCloud,
} from '../../services/collectionPerformanceService';
import { formatINRFull } from '../../services/dashboardService';

interface TodayScheduleItem {
  id: string;
  center: string;
  group: string;
  agent: string;
  targetAmount: number;
  collectedAmount: number;
  pendingAmount: number;
  completionRate: number;
  status: 'Completed' | 'In Progress' | 'Scheduled';
}

export const CollectionsDashboard: React.FC = () => {
  const navigate = useNavigate();
  const user = useAuthStore((s) => s.user);
  const { addToast, selectedBranchId, setSelectedBranchId } = useUIStore();

  const [refreshTick, setRefreshTick] = useState(0);
  const [isSyncing, setIsSyncing] = useState(false);
  const [lastSyncedAt, setLastSyncedAt] = useState<Date>(() => new Date());
  const [selectedMonth, setSelectedMonth] = useState<string>(() => getLocalYmd().slice(0, 7));

  const userRole = user?.customClaims?.role || '';
  const isMultiBranch = canSwitchAllBranches(
    userRole,
    user?.customClaims?.branchId,
    user?.customClaims?.branchName
  );
  const storedBranches = useMemo(() => {
    void refreshTick;
    return getStoredBranches();
  }, [refreshTick]);

  const effectiveScope = useMemo(
    () =>
      resolveEffectiveBranchId(selectedBranchId, user, storedBranches) ||
      (isMultiBranch ? 'all' : user?.customClaims?.branchId || ''),
    [selectedBranchId, user, storedBranches, isMultiBranch]
  );

  const runLiveSync = useCallback(async (force: boolean = false) => {
    setIsSyncing(true);
    try {
      await syncAllCollectionSourcesFromCloud(force);
      setLastSyncedAt(new Date());
      setRefreshTick((t) => t + 1);
    } finally {
      setIsSyncing(false);
    }
  }, []);

  useEffect(() => {
    void runLiveSync(false);

    const bump = () => {
      setLastSyncedAt(new Date());
      setRefreshTick((t) => t + 1);
    };

    const unsubRealtime = subscribeToLiveCollectionUpdates(bump);
    const events = [
      'glf-collections-updated',
      'glf-loans-updated',
      'glf-business-loan-updated',
      'glf-gold-loans-updated',
      'storage',
    ];
    events.forEach((ev) => window.addEventListener(ev, bump));

    const intervalId = window.setInterval(() => {
      if (document.visibilityState === 'visible') {
        void runLiveSync(false);
      }
    }, 20000);

    return () => {
      unsubRealtime();
      events.forEach((ev) => window.removeEventListener(ev, bump));
      window.clearInterval(intervalId);
    };
  }, [runLiveSync]);

  const todayStats = useMemo(() => {
    void refreshTick;
    return computeTodayCollectionSummary(effectiveScope);
  }, [effectiveScope, refreshTick]);

  const branchRows = useMemo(() => {
    void refreshTick;
    return computeBranchWiseCollectionSummary(effectiveScope);
  }, [effectiveScope, refreshTick]);

  const monthlyStats = useMemo(() => {
    void refreshTick;
    return computeMonthlyCollectionPerformance(effectiveScope, selectedMonth);
  }, [effectiveScope, selectedMonth, refreshTick]);

  const collections: MonitoredCollection[] = useMemo(() => {
    void refreshTick;
    return getMonitoredCollections(effectiveScope || 'all', 'all');
  }, [effectiveScope, refreshTick]);

  const schedules: TodayScheduleItem[] = useMemo(() => {
    const routeMap = new Map<
      string,
      {
        center: string;
        group: string;
        agent: string;
        targetAmount: number;
        collectedAmount: number;
        pendingAmount: number;
      }
    >();

    collections.forEach((c) => {
      const key = c.areaRoute || c.groupName || 'Main Route';
      const existing = routeMap.get(key) || {
        center: c.area || c.areaRoute || 'Branch Center',
        group: c.groupName || 'General Group',
        agent: c.agentName || 'Assigned CRO',
        targetAmount: 0,
        collectedAmount: 0,
        pendingAmount: 0,
      };
      existing.targetAmount += c.expectedAmount || 0;
      existing.collectedAmount += c.collectedAmount || 0;
      existing.pendingAmount += c.pendingAmount || 0;
      routeMap.set(key, existing);
    });

    return Array.from(routeMap.entries()).map(([, val], idx) => {
      const rate =
        val.targetAmount > 0
          ? Math.min(100, Math.round((val.collectedAmount / val.targetAmount) * 100))
          : 0;
      const status: 'Completed' | 'In Progress' | 'Scheduled' =
        val.targetAmount > 0 && rate >= 100
          ? 'Completed'
          : val.collectedAmount > 0
            ? 'In Progress'
            : 'Scheduled';
      return {
        id: `SCH-${String(idx + 1).padStart(2, '0')}`,
        center: val.center,
        group: val.group,
        agent: val.agent,
        targetAmount: val.targetAmount,
        collectedAmount: val.collectedAmount,
        pendingAmount: val.pendingAmount,
        completionRate: rate,
        status,
      };
    });
  }, [collections]);

  const activeRoutesCount = new Set(collections.map((c) => c.areaRoute).filter(Boolean)).size;
  const activeAgentsCount = new Set(collections.map((c) => c.agentName).filter(Boolean)).size;

  const handleExportSummary = () => {
    generateReportPDF({
      title: 'Live Collection & Branch Performance Report',
      subtitle: `Period: ${monthlyStats.monthLabel} • Synced: ${lastSyncedAt.toLocaleTimeString('en-IN')}`,
      headers: [
        'Branch Code',
        'Branch Name',
        'Manager',
        'Today Collected',
        'Today Pending',
        'Today Rate',
        'Monthly Collected',
        'Receipts (MTD)',
      ],
      rows: branchRows.map((b) => [
        b.branchCode,
        b.branchName,
        b.managerName,
        formatINRFull(b.todayCollected),
        formatINRFull(b.todayPending),
        `${b.todayAchievementPercent}%`,
        formatINRFull(b.monthCollected),
        String(b.monthReceiptsCount),
      ]),
    });
    addToast({
      type: 'info',
      title: 'Exported',
      message: 'Generated Collection Performance PDF report from live records.',
    });
  };

  const columns: Column<TodayScheduleItem>[] = [
    {
      key: 'id',
      header: 'Route ID',
      sortable: true,
      render: (item) => (
        <span className="font-mono text-xs font-bold text-[#D4AF37]">{item.id}</span>
      ),
    },
    {
      key: 'center',
      header: 'Center & Group',
      sortable: true,
      render: (item) => (
        <div>
          <p className="font-bold text-sm text-[#0B1F3A] font-body">{item.center}</p>
          <span className="inline-block px-1.5 py-0.5 rounded bg-gray-100 text-[10px] font-bold text-gray-600 mt-0.5">
            {item.group}
          </span>
        </div>
      ),
    },
    {
      key: 'agent',
      header: 'Officer (CRO)',
      render: (item) => <div className="text-xs font-semibold text-gray-800">{item.agent}</div>,
    },
    {
      key: 'targetAmount',
      header: 'Demand Target',
      sortable: true,
      render: (item) => (
        <span className="text-xs font-bold text-gray-900">
          {formatINRFull(item.targetAmount)}
        </span>
      ),
    },
    {
      key: 'collectedAmount',
      header: 'Collected (₹)',
      sortable: true,
      render: (item) => (
        <div>
          <p className="text-xs font-black text-[#059669]">{formatINRFull(item.collectedAmount)}</p>
          <p className="text-[10px] text-gray-400">Pending: {formatINRFull(item.pendingAmount)}</p>
        </div>
      ),
    },
    {
      key: 'completionRate',
      header: 'Progress',
      render: (item) => (
        <div className="w-28 space-y-1">
          <div className="flex justify-between text-[11px] font-bold">
            <span>{item.completionRate}%</span>
          </div>
          <div className="w-full bg-gray-100 rounded-full h-1.5 overflow-hidden">
            <div
              className={`h-full rounded-full ${
                item.completionRate >= 100
                  ? 'bg-emerald-500'
                  : item.completionRate > 50
                    ? 'bg-[#D4AF37]'
                    : 'bg-rose-500'
              }`}
              style={{ width: `${item.completionRate}%` }}
            />
          </div>
        </div>
      ),
    },
    {
      key: 'status',
      header: 'Status',
      render: (item) => {
        if (item.status === 'Completed') {
          return (
            <span className="px-2.5 py-1 rounded-full text-xs font-bold bg-emerald-50 text-emerald-700 border border-emerald-200">
              Completed
            </span>
          );
        }
        if (item.status === 'In Progress') {
          return (
            <span className="px-2.5 py-1 rounded-full text-xs font-bold bg-amber-50 text-amber-700 border border-amber-200">
              In Progress
            </span>
          );
        }
        return (
          <span className="px-2.5 py-1 rounded-full text-xs font-bold bg-blue-50 text-blue-700 border border-blue-200">
            Scheduled
          </span>
        );
      },
    },
  ];

  const branchChartData = useMemo(
    () =>
      branchRows.map((b) => ({
        name: b.branchCode || b.branchName.slice(0, 12),
        fullName: b.branchName,
        Today: b.todayCollected,
        Monthly: b.monthCollected,
      })),
    [branchRows]
  );

  return (
    <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} className="space-y-6 font-body pb-8">
      {/* Header Banner */}
      <div className="flex flex-col xl:flex-row xl:items-center xl:justify-between gap-4 bg-gradient-to-r from-[#0B1F3A] via-[#12294A] to-[#19355E] p-5 sm:p-6 rounded-2xl border border-[#D4AF37]/40 shadow-md">
        <div>
          <div className="flex flex-wrap items-center gap-2 text-[11px] font-bold text-[#F5D061] uppercase tracking-wider mb-1">
            <Wallet size={15} />
            <span>Collections &amp; Performance Intelligence</span>
            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-500/20 text-emerald-200 border border-emerald-400/30 normal-case text-[10px]">
              <Radio size={10} className="animate-pulse text-emerald-400" />
              Live • {lastSyncedAt.toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit', second: '2-digit' })}
            </span>
          </div>
          <h1 className="text-xl sm:text-2xl font-black text-white tracking-tight">
            Today, Branch-Wise &amp; Monthly Collection Performance
          </h1>
          <p className="text-xs text-slate-300 mt-1">
            Real-time consolidated collections across Group, Business, and Gold Loan portfolios.
          </p>
        </div>

        <div className="flex items-center gap-2.5 flex-wrap">
          {isMultiBranch && <BranchSwitchPill />}
          <button
            type="button"
            onClick={() => void runLiveSync(true)}
            disabled={isSyncing}
            className="flex items-center gap-1.5 bg-white/10 hover:bg-white/20 text-white px-3.5 py-2.5 min-h-[42px] rounded-xl font-bold text-xs border border-white/20 transition-all cursor-pointer disabled:opacity-60"
          >
            <RefreshCw size={14} className={isSyncing ? 'animate-spin text-[#F5D061]' : 'text-[#F5D061]'} />
            <span>{isSyncing ? 'Syncing...' : 'Sync Live'}</span>
          </button>
          <button
            type="button"
            onClick={() => navigate('/collections/daily')}
            className="flex items-center gap-1.5 bg-[#D4AF37] hover:bg-[#C49E2A] text-[#0B1F3A] px-4 py-2.5 min-h-[42px] rounded-xl font-extrabold text-xs shadow-md transition-all cursor-pointer"
          >
            <Calendar size={15} />
            <span>Daily Register</span>
          </button>
          <button
            type="button"
            onClick={handleExportSummary}
            className="flex items-center gap-1.5 bg-white text-[#0B1F3A] hover:bg-slate-100 px-4 py-2.5 min-h-[42px] rounded-xl font-bold text-xs shadow-md transition-all cursor-pointer"
          >
            <Download size={15} className="text-[#9A7414]" />
            <span>Export PDF</span>
          </button>
        </div>
      </div>

      {/* Section 1: Today Collection Real-Time KPI Cards */}
      <div className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-sm font-extrabold text-[#0B1F3A] uppercase tracking-wider flex items-center gap-2">
            <IndianRupeeBadge />
            <span>Today&apos;s Real-Time Collection ({todayStats.todayYmd})</span>
          </h2>
          <div className="flex flex-wrap items-center gap-2 text-[11px] font-semibold text-slate-600">
            <span className="px-2.5 py-1 rounded-lg bg-white border border-slate-200">
              Group: <strong className="text-[#0B1F3A]">{formatINRFull(todayStats.groupCollected)}</strong>
            </span>
            <span className="px-2.5 py-1 rounded-lg bg-white border border-slate-200">
              Business: <strong className="text-[#0B1F3A]">{formatINRFull(todayStats.businessCollected)}</strong>
            </span>
            <span className="px-2.5 py-1 rounded-lg bg-white border border-slate-200">
              Gold: <strong className="text-[#0B1F3A]">{formatINRFull(todayStats.goldCollected)}</strong>
            </span>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-4">
          {[
            {
              title: "TODAY'S COLLECTION",
              value: formatINRFull(todayStats.collectedAmount),
              subText: `${todayStats.collectedReceiptsCount} receipts • Cash ${formatINRFull(todayStats.cashAmount)} | Digital ${formatINRFull(todayStats.upiBankAmount)}`,
              icon: <Wallet size={18} />,
              color: 'text-[#059669]',
              bg: 'bg-[#ECFDF5]',
            },
            {
              title: 'TODAY DEMAND TARGET',
              value: formatINRFull(todayStats.demandTargetAmount),
              subText: `${todayStats.achievementPercent}% achieved (${todayStats.entriesCount} scheduled)`,
              icon: <TrendingUp size={18} />,
              color: 'text-[#0B1F3A]',
              bg: 'bg-[#F1F5F9]',
            },
            {
              title: 'PENDING & OVERDUE',
              value: formatINRFull(todayStats.pendingAmount),
              subText: `${todayStats.ncCount} NC / delayed entries`,
              icon: <Clock size={18} />,
              color: 'text-[#DC2626]',
              bg: 'bg-[#FEF2F2]',
            },
            {
              title: 'TODAY ADVANCE POOL',
              value: formatINRFull(todayStats.advanceAmount),
              subText: `${activeRoutesCount} routes • ${activeAgentsCount} CROs`,
              icon: <CheckCircle2 size={18} />,
              color: 'text-[#B45309]',
              bg: 'bg-[#FFFBEB]',
            },
            {
              title: `MTD (${monthlyStats.monthLabel})`,
              value: formatINRFull(monthlyStats.monthCollected),
              subText:
                monthlyStats.monthOverMonthPercent === null
                  ? `${monthlyStats.totalReceiptsCount} receipts this month`
                  : `${monthlyStats.monthOverMonthPercent >= 0 ? '+' : ''}${monthlyStats.monthOverMonthPercent}% vs last month`,
              icon: <Award size={18} />,
              color: 'text-[#2563EB]',
              bg: 'bg-[#EFF6FF]',
            },
          ].map((item, idx) => (
            <div
              key={idx}
              className="bg-white rounded-2xl border border-gray-200/90 p-4 shadow-[0_2px_10px_rgba(11,31,58,0.04)] flex flex-col justify-between hover:shadow-md transition-all min-h-[118px]"
            >
              <div className="flex items-center justify-between gap-2 mb-2">
                <span className="text-[10px] font-bold text-[#6B7280] uppercase tracking-wider truncate" title={item.title}>
                  {item.title}
                </span>
                <div className={`w-8 h-8 rounded-lg flex items-center justify-center shrink-0 ${item.bg} ${item.color}`}>
                  {item.icon}
                </div>
              </div>
              <div>
                <div className={`text-xl sm:text-2xl font-black font-manrope tabular-nums tracking-tight leading-none ${item.color}`}>
                  {item.value}
                </div>
                <div className="text-[11px] font-semibold text-gray-500 mt-1.5 leading-snug">
                  {item.subText}
                </div>
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* Section 2: Branch-Wise Real-Time Collection Comparison */}
      <div className="bg-white rounded-2xl border border-gray-200/90 shadow-sm overflow-hidden">
        <div className="bg-[#0B1F3A] px-5 py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b-2 border-[#D4AF37]/75">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-lg bg-white/10 text-[#F5D061] flex items-center justify-center">
              <Building2 size={17} />
            </div>
            <div>
              <h2 className="text-sm font-bold text-white uppercase tracking-wider">
                Branch-Wise Real-Time Collection ({branchRows.length} {branchRows.length === 1 ? 'Branch' : 'Branches'})
              </h2>
              <p className="text-[11px] text-slate-300">
                Live Today &amp; Month-to-Date collections across authorized branches ({monthlyStats.monthLabel})
              </p>
            </div>
          </div>
          {isMultiBranch && effectiveScope !== 'all' && (
            <button
              type="button"
              onClick={() => setSelectedBranchId('all')}
              className="px-3 py-1.5 rounded-xl bg-white/10 hover:bg-white/20 text-[#F5D061] text-xs font-bold border border-white/15 cursor-pointer"
            >
              Show All Branches
            </button>
          )}
        </div>

        <div className="p-4 sm:p-5 space-y-5">
          {branchChartData.length > 0 && (
            <div className="h-[230px] w-full bg-slate-50/70 rounded-xl border border-slate-100 p-3">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={branchChartData} margin={{ top: 8, right: 12, left: 0, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" vertical={false} />
                  <XAxis dataKey="name" tick={{ fill: '#334155', fontSize: 11, fontWeight: 600 }} />
                  <YAxis
                    tickFormatter={(v) => (v >= 100000 ? `₹${(v / 100000).toFixed(1)}L` : `₹${Math.round(v / 1000)}k`)}
                    tick={{ fill: '#64748B', fontSize: 10.5 }}
                    width={58}
                  />
                  <Tooltip
                    formatter={(value: any, name: any) => [formatINRFull(Number(value) || 0), String(name)]}
                    labelFormatter={(_, payload) => payload?.[0]?.payload?.fullName || ''}
                  />
                  <Bar dataKey="Today" name="Today's Collection" fill="#059669" radius={[6, 6, 0, 0]} maxBarSize={36} />
                  <Bar dataKey="Monthly" name="Monthly Collection (MTD)" fill="#0B1F3A" radius={[6, 6, 0, 0]} maxBarSize={36} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          )}

          {branchRows.length === 0 ? (
            <div className="py-10 text-center text-xs text-slate-500">
              No active branch records matched the selected branch scope.
            </div>
          ) : (
            <div className="overflow-x-auto custom-scrollbar">
              <table className="w-full text-left border-collapse text-xs min-w-[820px]">
                <thead>
                  <tr className="bg-[#FAF8F3] text-[#7A5A0B] border-b border-[#E6D5A7]/70 text-[10.5px] font-bold uppercase tracking-wider">
                    <th className="py-3 px-4">Branch Office</th>
                    <th className="py-3 px-3">Branch Manager</th>
                    <th className="py-3 px-3 text-right">Today Collection</th>
                    <th className="py-3 px-3 text-right">Today Pending</th>
                    <th className="py-3 px-3 text-center">Today Achievement</th>
                    <th className="py-3 px-3 text-right">Monthly (MTD)</th>
                    <th className="py-3 px-3 text-center">MTD Rate</th>
                    <th className="py-3 px-4 text-center">Receipts (Today / MTD)</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {branchRows.map((row) => (
                    <tr
                      key={row.branchId}
                      onClick={() => {
                        if (isMultiBranch) setSelectedBranchId(row.branchId);
                      }}
                      className={`hover:bg-slate-50/90 transition-colors ${isMultiBranch ? 'cursor-pointer' : ''}`}
                    >
                      <td className="py-3 px-4">
                        <div className="font-bold text-[#0B1F3A]">{row.branchName}</div>
                        <div className="text-[10.5px] font-mono text-slate-500">
                          {row.branchCode}{row.city ? ` • ${row.city}` : ''}
                        </div>
                      </td>
                      <td className="py-3 px-3 font-semibold text-slate-700">{row.managerName}</td>
                      <td className="py-3 px-3 text-right font-manrope font-extrabold text-[#059669] tabular-nums">
                        {formatINRFull(row.todayCollected)}
                      </td>
                      <td className="py-3 px-3 text-right font-manrope font-semibold text-rose-600 tabular-nums">
                        {formatINRFull(row.todayPending)}
                      </td>
                      <td className="py-3 px-3 text-center font-manrope font-bold text-[#0B1F3A] tabular-nums">
                        {row.todayAchievementPercent}%
                      </td>
                      <td className="py-3 px-3 text-right font-manrope font-extrabold text-[#0B1F3A] tabular-nums">
                        {formatINRFull(row.monthCollected)}
                      </td>
                      <td className="py-3 px-3 text-center font-manrope font-bold text-blue-700 tabular-nums">
                        {row.monthAchievementPercent}%
                      </td>
                      <td className="py-3 px-4 text-center font-manrope font-semibold text-slate-600 tabular-nums">
                        {row.todayReceiptsCount} / {row.monthReceiptsCount}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>

      {/* Section 3: Monthly Collection Performance Trend */}
      <div className="bg-white rounded-2xl border border-gray-200/90 shadow-sm overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-100 flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-slate-50/60">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-lg bg-[#0B1F3A] text-[#F5D061] flex items-center justify-center">
              <BarChart3 size={17} />
            </div>
            <div>
              <h2 className="text-sm font-bold text-[#0B1F3A] uppercase tracking-wider">
                Monthly Collection Performance — {monthlyStats.monthLabel}
              </h2>
              <p className="text-[11px] text-slate-500">
                Daily realized inflow trend, product contribution &amp; recovery efficiency
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <label className="text-[11px] font-bold text-slate-600 uppercase tracking-wider">
              Month:
            </label>
            <input
              type="month"
              value={selectedMonth}
              onChange={(e) => {
                if (e.target.value) setSelectedMonth(e.target.value);
              }}
              className="h-9 px-3 rounded-xl border border-slate-200 bg-white text-xs font-bold text-[#0B1F3A] outline-none focus:border-[#D4AF37]"
            />
          </div>
        </div>

        <div className="p-4 sm:p-5 space-y-5">
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
            <div className="rounded-xl bg-[#FAF8F3] border border-[#E6D5A7]/70 p-3.5">
              <div className="text-[10px] font-bold uppercase tracking-wider text-[#7A5A0B]">
                Month-to-Date Collected
              </div>
              <div className="text-lg sm:text-xl font-black text-[#0B1F3A] font-manrope tabular-nums mt-1">
                {formatINRFull(monthlyStats.monthCollected)}
              </div>
              <div className="text-[11px] text-slate-600 mt-0.5">
                {monthlyStats.monthAchievementPercent}% of {formatINRFull(monthlyStats.monthTarget)} demand
              </div>
            </div>
            <div className="rounded-xl bg-slate-50 border border-slate-200 p-3.5">
              <div className="text-[10px] font-bold uppercase tracking-wider text-slate-600">
                Daily Average ({monthlyStats.activeCollectionDays} Active Days)
              </div>
              <div className="text-lg sm:text-xl font-black text-[#059669] font-manrope tabular-nums mt-1">
                {formatINRFull(monthlyStats.dailyAverage)}
              </div>
              <div className="text-[11px] text-slate-500 mt-0.5">
                Total receipts: {monthlyStats.totalReceiptsCount}
              </div>
            </div>
            <div className="rounded-xl bg-slate-50 border border-slate-200 p-3.5">
              <div className="text-[10px] font-bold uppercase tracking-wider text-slate-600">
                Peak Collection Day
              </div>
              <div className="text-lg sm:text-xl font-black text-[#0B1F3A] font-manrope tabular-nums mt-1">
                {formatINRFull(monthlyStats.peakDayAmount)}
              </div>
              <div className="text-[11px] text-slate-500 mt-0.5">Date: {monthlyStats.peakDayLabel}</div>
            </div>
            <div className="rounded-xl bg-slate-50 border border-slate-200 p-3.5">
              <div className="text-[10px] font-bold uppercase tracking-wider text-slate-600">
                Portfolio Mix (Month)
              </div>
              <div className="text-xs font-bold text-[#0B1F3A] mt-1 space-y-0.5 font-manrope tabular-nums">
                <div>Group: {formatINRFull(monthlyStats.groupCollected)}</div>
                <div>Business: {formatINRFull(monthlyStats.businessCollected)} • Gold: {formatINRFull(monthlyStats.goldCollected)}</div>
              </div>
            </div>
          </div>

          <div className="h-[260px] w-full">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={monthlyStats.dailySeries} margin={{ top: 10, right: 12, left: 0, bottom: 0 }}>
                <defs>
                  <linearGradient id="monthlyCollectionGrad" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#059669" stopOpacity={0.28} />
                    <stop offset="95%" stopColor="#059669" stopOpacity={0.02} />
                  </linearGradient>
                </defs>
                <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" vertical={false} />
                <XAxis
                  dataKey="dateLabel"
                  tick={{ fill: '#64748B', fontSize: 10.5, fontWeight: 600 }}
                  interval="preserveStartEnd"
                />
                <YAxis
                  tickFormatter={(v) => (v >= 100000 ? `₹${(v / 100000).toFixed(1)}L` : `₹${Math.round(v / 1000)}k`)}
                  tick={{ fill: '#64748B', fontSize: 10.5 }}
                  width={58}
                />
                <Tooltip
                  formatter={(value: any, name: any) => [formatINRFull(Number(value) || 0), String(name)]}
                />
                <Area
                  type="monotone"
                  dataKey="collected"
                  name="Daily Collected"
                  stroke="#059669"
                  strokeWidth={2.5}
                  fill="url(#monthlyCollectionGrad)"
                />
                <Area
                  type="monotone"
                  dataKey="pending"
                  name="Daily Pending"
                  stroke="#D97706"
                  strokeWidth={1.75}
                  fillOpacity={0}
                />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </div>
      </div>

      {/* 4 Operations Navigation Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        {[
          {
            title: 'Weekly Collection',
            desc: 'Center-wise weekly schedule & digital collection passbook',
            btnText: 'Open Weekly Routes',
            icon: <Calendar size={22} className="text-[#D4AF37]" />,
            action: () => navigate('/collections/weekly'),
            highlight: true,
          },
          {
            title: 'Advance Collection',
            desc: 'Prepaid EMI advances & holding ledgers across branches',
            btnText: 'Open Advance Ledger',
            icon: <DollarSign size={22} className="text-[#059669]" />,
            action: () => navigate('/collections/advance'),
          },
          {
            title: 'Pending & Overdue',
            desc: 'Track overdue arrears, late fees & field recoveries',
            btnText: 'View Pending Dues',
            icon: <Clock size={22} className="text-[#DC2626]" />,
            action: () => navigate('/collections/pending'),
          },
          {
            title: 'Collection History',
            desc: 'Complete ledger records, receipts & PDF/CSV statement exports',
            btnText: 'Open Register Log',
            icon: <FileText size={22} className="text-[#0B1F3A]" />,
            action: () => navigate('/collections/history'),
          },
        ].map((card, idx) => (
          <div
            key={idx}
            className={`p-5 rounded-2xl border transition-all ${
              card.highlight
                ? 'bg-gradient-to-br from-[#0B1F3A] to-[#1A365D] text-white border-[#D4AF37]/40 shadow-md'
                : 'bg-white border-gray-200 text-[#0B1F3A] hover:border-[#D4AF37]/50 shadow-sm'
            }`}
          >
            <div className="flex items-center justify-between mb-3">
              <div className={`p-2.5 rounded-xl ${card.highlight ? 'bg-white/10' : 'bg-[#F8F9FA]'}`}>
                {card.icon}
              </div>
              <span
                className={`text-[10px] font-bold uppercase tracking-wider px-2 py-0.5 rounded-full ${
                  card.highlight ? 'bg-[#D4AF37]/20 text-[#D4AF37]' : 'bg-gray-100 text-gray-500'
                }`}
              >
                Operations
              </span>
            </div>

            <h3 className="text-base font-bold mb-1 font-body">{card.title}</h3>
            <p className={`text-xs mb-4 ${card.highlight ? 'text-gray-300' : 'text-[#6B7280]'}`}>
              {card.desc}
            </p>

            <button
              type="button"
              onClick={card.action}
              className={`w-full py-2.5 px-3 min-h-[40px] rounded-xl font-bold text-xs flex items-center justify-center gap-1.5 transition-all cursor-pointer ${
                card.highlight
                  ? 'bg-[#D4AF37] hover:bg-[#C49E2A] text-white shadow-md'
                  : 'bg-[#F8F9FA] hover:bg-gray-100 text-[#0B1F3A] border border-[#E5E7EB]'
              }`}
            >
              <span>{card.btnText}</span>
              <ArrowRight size={14} />
            </button>
          </div>
        ))}
      </div>

      {/* Main Table: Field Collection Routes */}
      <div className="bg-white rounded-2xl border border-gray-200 shadow-sm overflow-hidden">
        <div className="bg-[#0B1F3A] px-4 sm:px-6 py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div className="flex items-center gap-2.5">
            <MapPin size={16} className="text-[#D4AF37]" />
            <h3 className="text-sm font-bold text-white uppercase tracking-wider font-body">
              Field Collection Routes &amp; CRO Progress ({schedules.length})
            </h3>
          </div>
          <span className="text-xs font-bold text-[#D4AF37]">
            Today Achievement: {todayStats.achievementPercent}%
          </span>
        </div>

        <div className="p-3 sm:p-4 lg:p-6">
          <DataTable
            data={schedules}
            columns={columns}
            keyExtractor={(item) => item.id}
            emptyMessage="No collection routes recorded for the selected branch scope."
          />
        </div>
      </div>
    </motion.div>
  );
};

const IndianRupeeBadge: React.FC = () => (
  <span className="w-6 h-6 rounded-lg bg-[#059669]/10 text-[#059669] inline-flex items-center justify-center text-xs font-black">
    ₹
  </span>
);

export default CollectionsDashboard;
