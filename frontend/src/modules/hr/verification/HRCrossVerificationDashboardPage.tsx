// ──────────────────────────────────────────────────
// Golden Leaf Finance — HR Customer Management & Cross-Verification Dashboard
// Unified Workspace for HR: Group Loans, Gold Loans, Business Loans & Audit History
// Strictly Read-Only Original Customer/Loan Records; Updates Only Cross-Verification
// ──────────────────────────────────────────────────

import React, { useEffect, useMemo, useState } from 'react';
import { motion } from 'framer-motion';
import { Link } from 'react-router-dom';
import {
  Users,
  ShieldCheck,
  Coins,
  Store,
  Search,
  RotateCcw,
  Clock,
  CheckCircle2,
  AlertTriangle,
  History,
  ArrowRight,
  Wallet,
} from 'lucide-react';
import { useAuthStore, useUIStore } from '../../../store';
import { computeLiveAttendanceKPIs } from '../../../services/hrAttendanceService';
import {
  computeBranchWiseCollectionSummary,
  computeMonthlyCollectionPerformance,
  computeTodayCollectionSummary,
  syncAllCollectionSourcesFromCloud,
} from '../../../services/collectionPerformanceService';
import { formatINRFull } from '../../../services/dashboardService';
import { BranchSwitchPill } from '../../../components/layout/BranchSwitchPill';
import { getStoredBranches } from '../../../services/branchService';
import {
  getHRBusinessLoanCustomers,
  getHRCrossVerificationAuditLogs,
  getHRGoldLoanCustomers,
  getHRGroupLoanDirectory,
  HR_CROSS_VERIFICATION_EVENT,
  isBranchAuthorizedForActor,
  syncHRCrossVerificationsFromCloud,
} from '../../../services/hrCrossVerificationService';
import {
  refreshMonitoringDataFromCloud,
  subscribeToLiveCollectionUpdates,
} from '../../../services/monitoringDataService';
import type { CrossVerificationStatus } from '../../../types/hrCrossVerification.types';
import { HRGroupLoansView } from './HRGroupLoansView';
import { HRGoldLoansView } from './HRGoldLoansView';
import { HRBusinessLoansView } from './HRBusinessLoansView';
import { VERIFICATION_STATUS_OPTIONS } from './HRVerificationShared';

type HRDashboardTab = 'group_loans' | 'gold_loans' | 'business_loans' | 'audit_history';

export const HRCrossVerificationDashboardPage: React.FC = () => {
  const user = useAuthStore((s) => s.user);
  const selectedBranchId = useUIStore((s) => s.selectedBranchId);

  const [activeTab, setActiveTab] = useState<HRDashboardTab>('group_loans');
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | CrossVerificationStatus>('all');
  const [branchFilter, setBranchFilter] = useState<string>('all');
  const [refreshTick, setRefreshTick] = useState(0);

  const effectiveBranch =
    branchFilter !== 'all' ? branchFilter : selectedBranchId || 'all';

  useEffect(() => {
    void refreshMonitoringDataFromCloud(false);
    void syncHRCrossVerificationsFromCloud();
    void syncAllCollectionSourcesFromCloud(false);
    const bump = () => setRefreshTick((t) => t + 1);
    const unsubCol = subscribeToLiveCollectionUpdates(bump);
    const events = [
      HR_CROSS_VERIFICATION_EVENT,
      'glf-collection-groups-updated',
      'glf-customers-updated',
      'glf-business-loan-updated',
      'glf-gold-loans-updated',
      'glf-collections-updated',
      'storage',
    ];
    events.forEach((ev) => window.addEventListener(ev, bump));
    return () => {
      unsubCol();
      events.forEach((ev) => window.removeEventListener(ev, bump));
    };
  }, []);

  const authorizedBranches = useMemo(() => {
    return getStoredBranches().filter((b) => isBranchAuthorizedForActor(user, b.id, b.name));
  }, [user, refreshTick]);

  const branchArg = effectiveBranch === 'all' ? null : effectiveBranch;

  const groupSummaries = useMemo(
    () => {
      void refreshTick;
      return getHRGroupLoanDirectory(user, branchArg);
    },
    [user, branchArg, refreshTick]
  );
  const goldSummaries = useMemo(
    () => {
      void refreshTick;
      return getHRGoldLoanCustomers(user, branchArg);
    },
    [user, branchArg, refreshTick]
  );
  const businessSummaries = useMemo(
    () => {
      void refreshTick;
      return getHRBusinessLoanCustomers(user, branchArg);
    },
    [user, branchArg, refreshTick]
  );
  const auditLogs = useMemo(
    () => {
      void refreshTick;
      return getHRCrossVerificationAuditLogs(user);
    },
    [user, refreshTick]
  );

  const kpis = useMemo(() => {
    const groupMembers = groupSummaries.flatMap((g) => g.members);
    const allStatuses: CrossVerificationStatus[] = [
      ...groupMembers.map((m) => m.verificationStatus),
      ...goldSummaries.map((g) => g.verificationStatus),
      ...businessSummaries.map((b) => b.verificationStatus),
    ];
    return {
      totalCustomers: allStatuses.length,
      pendingCount: allStatuses.filter(
        (s) => s === 'Pending Verification' || s === 'Partially Verified'
      ).length,
      verifiedCount: allStatuses.filter((s) => s === 'Cross-Verified').length,
      correctionCount: allStatuses.filter((s) => s === 'Correction Required').length,
    };
  }, [groupSummaries, goldSummaries, businessSummaries]);

  return (
    <motion.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      className="space-y-5 font-sans max-w-full pb-10"
    >
      {/* Navy & Gold Institutional Header */}
      <div className="bg-gradient-to-r from-[#0B1F3A] via-[#12294A] to-[#19355E] rounded-2xl px-5 sm:px-6 py-5 border border-[#D4AF37]/40 flex flex-col lg:flex-row lg:items-center justify-between gap-4 shadow-md">
        <div>
          <div className="text-[10.5px] font-bold uppercase tracking-wider text-[#F5D061]">
            HR Compliance &bull; Customer Information &amp; Cross-Verification
          </div>
          <h1 className="text-xl sm:text-2xl font-extrabold text-white tracking-tight mt-0.5">
            HR Customer Cross-Verification Dashboard
          </h1>
          <p className="text-xs text-slate-300 mt-1 max-w-2xl">
            Read-only verification of Group, Gold, and Business loan customers, nominees, addresses, photos, and KYC documents. Financial actions remain locked.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          <BranchSwitchPill />
        </div>
      </div>

      {/* Primary HR Priority: Live Employee Attendance Management Strip */}
      {(() => {
        const attKpis = computeLiveAttendanceKPIs({ actorRole: user?.customClaims?.role });
        return (
          <div className="bg-white rounded-2xl border border-[#D4AF37]/40 p-4 shadow-xs flex flex-col xl:flex-row xl:items-center justify-between gap-4">
            <div className="flex items-start gap-3">
              <div className="w-10 h-10 rounded-xl bg-[#0B1F3A] text-[#F5D061] flex items-center justify-center shrink-0">
                <Clock size={18} />
              </div>
              <div>
                <div className="text-[10.5px] font-bold uppercase tracking-wider text-[#9A7414]">
                  Primary HR Operations &bull; Real-Time Workforce Attendance
                </div>
                <div className="flex flex-wrap items-center gap-3 mt-1 text-xs font-bold text-[#0B1F3A]">
                  <span>Active Staff: <strong className="font-manrope">{attKpis.totalActiveEmployees}</strong></span>
                  <span className="text-emerald-700">Present / Working: <strong className="font-manrope">{attKpis.presentToday}</strong></span>
                  <span className="text-rose-700">Absent: <strong className="font-manrope">{attKpis.absentToday}</strong></span>
                  <span className="text-orange-700">Late: <strong className="font-manrope">{attKpis.lateCheckIns}</strong></span>
                  <span className="text-amber-700">Corrections: <strong className="font-manrope">{attKpis.pendingCorrections}</strong></span>
                  <span>Attendance Rate: <strong className="font-manrope">{attKpis.attendancePercentage}%</strong></span>
                </div>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2 shrink-0">
              <Link
                to="/employee-management"
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#D4AF37] hover:bg-[#c5a02c] text-[#0B1F3A] text-xs font-extrabold transition-colors"
              >
                <span>Employee Management</span>
                <ArrowRight size={13} />
              </Link>
              <Link
                to="/employee-management/attendance-live"
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#0B1F3A] hover:bg-[#142B4E] text-[#F5D061] text-xs font-extrabold transition-colors"
              >
                <span>Live Attendance Dashboard</span>
                <ArrowRight size={13} />
              </Link>
              <Link
                to="/employee-management/attendance-register"
                className="px-3 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-[#0B1F3A] text-xs font-bold transition-colors"
              >
                Daily Register
              </Link>
              <Link
                to="/employee-management/attendance-monthly"
                className="px-3 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-[#0B1F3A] text-xs font-bold transition-colors"
              >
                Monthly Matrix
              </Link>
            </div>
          </div>
        );
      })()}

      {/* Real-Time Collection Operations Snapshot (Today / Branch-Wise / Monthly) */}
      {(() => {
        void refreshTick;
        const todayCol = computeTodayCollectionSummary(effectiveBranch);
        const monthlyCol = computeMonthlyCollectionPerformance(effectiveBranch);
        const branchCols = computeBranchWiseCollectionSummary(effectiveBranch);
        return (
          <div className="bg-white rounded-2xl border border-emerald-200/80 p-4 shadow-xs flex flex-col xl:flex-row xl:items-center justify-between gap-4">
            <div className="flex items-start gap-3">
              <div className="w-10 h-10 rounded-xl bg-emerald-700 text-white flex items-center justify-center shrink-0">
                <Wallet size={18} />
              </div>
              <div>
                <div className="text-[10.5px] font-bold uppercase tracking-wider text-emerald-700">
                  Real-Time Collections &bull; {monthlyCol.monthLabel}
                </div>
                <div className="flex flex-wrap items-center gap-3 mt-1 text-xs font-bold text-[#0B1F3A]">
                  <span>
                    Today&apos;s Collection:{' '}
                    <strong className="font-manrope text-emerald-700">
                      {formatINRFull(todayCol.collectedAmount)}
                    </strong>
                  </span>
                  <span className="text-slate-600">
                    Monthly (MTD):{' '}
                    <strong className="font-manrope text-[#0B1F3A]">
                      {formatINRFull(monthlyCol.monthCollected)}
                    </strong>
                  </span>
                  <span className="text-amber-700">
                    Pending:{' '}
                    <strong className="font-manrope">
                      {formatINRFull(todayCol.pendingAmount)}
                    </strong>
                  </span>
                  <span className="text-blue-700">
                    Branches Tracked:{' '}
                    <strong className="font-manrope">{branchCols.length}</strong>
                  </span>
                  <span>
                    Monthly Achievement:{' '}
                    <strong className="font-manrope">{monthlyCol.monthAchievementPercent}%</strong>
                  </span>
                </div>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2 shrink-0">
              <Link
                to="/collections/dashboard"
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#0B1F3A] hover:bg-[#142B4E] text-[#F5D061] text-xs font-extrabold transition-colors"
              >
                <span>Collection Performance</span>
                <ArrowRight size={13} />
              </Link>
              <Link
                to="/collections/daily"
                className="px-3 py-2 rounded-xl bg-emerald-50 hover:bg-emerald-100 text-emerald-800 border border-emerald-200 text-xs font-bold transition-colors"
              >
                Daily Collections
              </Link>
              <Link
                to="/collections/history"
                className="px-3 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-[#0B1F3A] text-xs font-bold transition-colors"
              >
                Collection History
              </Link>
            </div>
          </div>
        );
      })()}

      {/* Verification KPI Summary Cards (Zero Financial Metrics) */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
        <div className="bg-white rounded-2xl border border-slate-200 p-4 shadow-2xs">
          <div className="text-[10.5px] font-bold uppercase tracking-wider text-slate-500">
            Total Customers in Scope
          </div>
          <div className="text-2xl font-extrabold text-[#0B1F3A] font-manrope tabular-nums mt-1">
            {kpis.totalCustomers}
          </div>
          <div className="text-[11px] text-slate-400 mt-0.5">Group, Gold &amp; Business</div>
        </div>
        <div className="bg-white rounded-2xl border border-amber-200 p-4 shadow-2xs">
          <div className="text-[10.5px] font-bold uppercase tracking-wider text-amber-700 flex items-center gap-1.5">
            <Clock size={12} />
            <span>Pending Verification</span>
          </div>
          <div className="text-2xl font-extrabold text-amber-700 font-manrope tabular-nums mt-1">
            {kpis.pendingCount}
          </div>
          <div className="text-[11px] text-amber-600/80 mt-0.5">Awaiting or Partial</div>
        </div>
        <div className="bg-white rounded-2xl border border-emerald-200 p-4 shadow-2xs">
          <div className="text-[10.5px] font-bold uppercase tracking-wider text-emerald-700 flex items-center gap-1.5">
            <CheckCircle2 size={12} />
            <span>Cross-Verified</span>
          </div>
          <div className="text-2xl font-extrabold text-emerald-700 font-manrope tabular-nums mt-1">
            {kpis.verifiedCount}
          </div>
          <div className="text-[11px] text-emerald-600/80 mt-0.5">All Checks Confirmed</div>
        </div>
        <div className="bg-white rounded-2xl border border-rose-200 p-4 shadow-2xs">
          <div className="text-[10.5px] font-bold uppercase tracking-wider text-rose-700 flex items-center gap-1.5">
            <AlertTriangle size={12} />
            <span>Correction Required</span>
          </div>
          <div className="text-2xl font-extrabold text-rose-700 font-manrope tabular-nums mt-1">
            {kpis.correctionCount}
          </div>
          <div className="text-[11px] text-rose-600/80 mt-0.5">Mismatch / Flagged</div>
        </div>
      </div>

      {/* Unified Search, Branch, Loan Type & Verification Status Bar */}
      <div className="bg-white rounded-2xl border border-slate-200 p-4 space-y-3 shadow-2xs">
        <div className="flex flex-col lg:flex-row lg:items-center gap-3">
          <div className="relative flex-1 min-w-[220px]">
            <Search size={15} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search customer, phone, nominee, nominee phone, group name, or group ID..."
              className="w-full h-10 pl-10 pr-4 rounded-xl bg-slate-50 border border-slate-200 focus:border-[#D4AF37] focus:bg-white text-xs text-[#0B1F3A] outline-none"
            />
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <select
              value={branchFilter}
              onChange={(e) => setBranchFilter(e.target.value)}
              className="h-10 px-3 rounded-xl bg-slate-50 border border-slate-200 text-xs font-semibold text-[#0B1F3A] outline-none"
            >
              <option value="all">All Authorized Branches</option>
              {authorizedBranches.map((b) => (
                <option key={b.id} value={b.id}>
                  {b.name} ({b.code})
                </option>
              ))}
            </select>
            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value as any)}
              className="h-10 px-3 rounded-xl bg-slate-50 border border-slate-200 text-xs font-semibold text-[#0B1F3A] outline-none"
            >
              <option value="all">All Verification Statuses</option>
              {VERIFICATION_STATUS_OPTIONS.map((st) => (
                <option key={st} value={st}>
                  {st}
                </option>
              ))}
            </select>
            {(searchQuery || statusFilter !== 'all' || branchFilter !== 'all') && (
              <button
                type="button"
                onClick={() => {
                  setSearchQuery('');
                  setStatusFilter('all');
                  setBranchFilter('all');
                }}
                className="h-10 px-3 rounded-xl bg-[#FAF8F3] border border-[#E6D5A7] text-[#7A5A0B] text-xs font-bold inline-flex items-center gap-1 cursor-pointer"
              >
                <RotateCcw size={12} />
                <span>Reset</span>
              </button>
            )}
          </div>
        </div>

        {/* Workflow Navigation Tabs (Group Loans / Gold Loans / Business Loans / Audit History) */}
        <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-slate-100">
          {[
            {
              id: 'group_loans' as const,
              label: `Group Loans (${groupSummaries.length})`,
              icon: Users,
            },
            {
              id: 'gold_loans' as const,
              label: `Gold Loans (${goldSummaries.length})`,
              icon: Coins,
            },
            {
              id: 'business_loans' as const,
              label: `Business Loans (${businessSummaries.length})`,
              icon: Store,
            },
            {
              id: 'audit_history' as const,
              label: `Verification History (${auditLogs.length})`,
              icon: History,
            },
          ].map((tab) => {
            const Icon = tab.icon;
            const active = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveTab(tab.id)}
                className={`h-9 px-4 rounded-xl text-xs font-bold inline-flex items-center gap-2 cursor-pointer transition-all border ${
                  active
                    ? 'bg-[#0B1F3A] text-white border-[#0B1F3A] shadow-xs'
                    : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
                }`}
              >
                <Icon size={14} className={active ? 'text-[#D4AF37]' : 'text-slate-500'} />
                <span>{tab.label}</span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Tab Content */}
      {activeTab === 'group_loans' && (
        <HRGroupLoansView
          embedded
          externalSearch={searchQuery}
          externalStatusFilter={statusFilter}
          externalBranchFilter={effectiveBranch}
        />
      )}

      {activeTab === 'gold_loans' && (
        <HRGoldLoansView
          embedded
          externalSearch={searchQuery}
          externalStatusFilter={statusFilter}
          externalBranchFilter={effectiveBranch}
        />
      )}

      {activeTab === 'business_loans' && (
        <HRBusinessLoansView
          embedded
          externalSearch={searchQuery}
          externalStatusFilter={statusFilter}
          externalBranchFilter={effectiveBranch}
        />
      )}

      {activeTab === 'audit_history' && (
        <div className="bg-white rounded-2xl border border-slate-200 overflow-hidden shadow-xs">
          <div className="bg-gradient-to-r from-[#0B1F3A] via-[#12294A] to-[#19355E] px-5 py-3.5 border-b-2 border-[#D4AF37]/75 flex items-center justify-between">
            <h2 className="text-xs sm:text-sm font-bold text-white uppercase tracking-wider flex items-center gap-2">
              <ShieldCheck size={15} className="text-[#D4AF37]" />
              <span>Immutable Cross-Verification Audit History ({auditLogs.length})</span>
            </h2>
          </div>
          {auditLogs.length === 0 ? (
            <div className="p-10 text-center text-xs text-slate-500">
              No cross-verification decisions have been submitted yet.
            </div>
          ) : (
            <div className="overflow-x-auto custom-scrollbar">
              <table className="w-full text-left text-xs min-w-[820px]">
                <thead>
                  <tr className="bg-[#FAF8F3] text-[#7A5A0B] border-b border-[#E6D5A7]/70 text-[10.5px] font-bold uppercase tracking-wider">
                    <th className="py-3 px-4">Date &amp; Time</th>
                    <th className="py-3 px-4">Customer &amp; Loan Type</th>
                    <th className="py-3 px-4">Verified By (HR ID)</th>
                    <th className="py-3 px-4">Status Transition</th>
                    <th className="py-3 px-4">Verification Remarks</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {auditLogs.map((log) => (
                    <tr key={log.id} className="hover:bg-[#FAF8F3]/40">
                      <td className="py-3 px-4 font-manrope tabular-nums text-slate-600 whitespace-nowrap">
                        <div className="font-semibold text-[#0B1F3A]">{log.verificationDate}</div>
                        <div className="text-[10.5px] text-slate-400">{log.verificationTime}</div>
                      </td>
                      <td className="py-3 px-4">
                        <div className="font-bold text-[#0B1F3A]">{log.customerName}</div>
                        <div className="text-[10.5px] text-slate-500">
                          {log.loanType.replace('_', ' ')} &bull; {log.recordId}
                        </div>
                      </td>
                      <td className="py-3 px-4">
                        <div className="font-semibold text-[#0B1F3A]">{log.verifiedBy}</div>
                        <div className="text-[10.5px] font-manrope text-slate-500">
                          {log.hrEmployeeId}
                        </div>
                      </td>
                      <td className="py-3 px-4 text-[11px]">
                        <span className="text-slate-500">{log.previousStatus}</span> &rarr;{' '}
                        <strong className="text-[#0B1F3A]">{log.currentStatus}</strong>
                      </td>
                      <td className="py-3 px-4 text-slate-700">{log.remarks}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}
    </motion.div>
  );
};

export default HRCrossVerificationDashboardPage;
