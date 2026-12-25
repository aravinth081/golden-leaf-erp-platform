// ──────────────────────────────────────────────────
// Golden Leaf Finance — Fixed Deposit (FD) Module Workspace
// 5 Daily Operational Tabs (Section 7 of Functional Spec)
// ──────────────────────────────────────────────────

import React, { useState, useEffect, useMemo, useCallback } from 'react';
import {
  Landmark, Clock, CalendarCheck, AlertTriangle,
  Lock, Printer, Download, Plus, CheckCircle, RefreshCw,
  Search, Eye, BarChart3, X
} from 'lucide-react';
import type { FixedDeposit, FDCustomer } from '../../types/fd.types';
import {
  getFixedDeposits,
  getLocalFDs,
  getFDCustomers,
  getLocalFDCustomers,
  approveFixedDeposit,
  rolloverFDRenewal,
  getFDKPIMetrics,
} from '../../services/fdService';
import { formatINR, isFDMaturingSoon, getDaysToMaturity } from '../../utils/fdCalculations';
import { StatusBadge } from '../../components/ui/Badge';
import { FDKPIRibbon } from './components/FDKPIRibbon';
import { InstantCustomerSearch } from './components/InstantCustomerSearch';
import { FDBookingModal } from './components/FDBookingModal';
import { FDBondCertificateModal } from './components/FDBondCertificateModal';
import { PrematureClosureModal } from './components/PrematureClosureModal';
import { LAFDLienModal } from './components/LAFDLienModal';
import { MaturityLadderHeatmap } from './components/MaturityLadderHeatmap';
import { Investor360Drawer } from '../investor/components/Investor360Drawer';
import { useAuthStore, useUIStore } from '../../store';
import { canSwitchAllBranches } from '../../types';
import { getStoredBranches } from '../../services/branchService';
import { matchBranchId } from '../../services/creditManagerService';

type TabKey = 'active' | 'pending' | 'payouts' | 'maturing' | 'preclose';

const TAB_TITLES: Record<TabKey, string> = {
  active: 'Active Fixed Deposits',
  pending: 'Pending Approval Queue',
  payouts: 'Monthly Interest Payouts',
  maturing: 'Maturing in 30 Days',
  preclose: 'Premature Closure & Lien',
};

export const FDListPage: React.FC = () => {
  const user = useAuthStore((s) => s.user);
  const switchActiveBranch = useAuthStore((s) => s.switchActiveBranch);
  const selectedBranchId = useUIStore((s) => s.selectedBranchId);
  const role = user?.customClaims?.role || 'admin';
  const isAdmin = role === 'admin' || role === 'area_manager';
  const hasBranchSwitchAccess = canSwitchAllBranches(role);
  const branches = useMemo(() => getStoredBranches(), []);
  const userBranchId = useMemo(() => {
    if (!hasBranchSwitchAccess) {
      const assignedBranch =
        user?.customClaims?.homeBranchId ||
        user?.customClaims?.branchId ||
        user?.customClaims?.homeBranchName ||
        user?.customClaims?.branchName;
      if (assignedBranch) {
        const matched = branches.find(
          (b) => matchBranchId(assignedBranch, b.id) || matchBranchId(assignedBranch, b.code) || matchBranchId(assignedBranch, b.name)
        );
        return matched?.id || assignedBranch;
      }
      return undefined;
    }
    const rawBranch = selectedBranchId || user?.customClaims?.branchId;
    if (rawBranch === 'all') return undefined;
    if (rawBranch) {
      const matched = branches.find((b) => matchBranchId(rawBranch, b.id) || matchBranchId(rawBranch, b.code));
      return matched?.id || rawBranch;
    }
    return isAdmin ? undefined : user?.customClaims?.branchId;
  }, [hasBranchSwitchAccess, selectedBranchId, user?.customClaims, branches, isAdmin]);

  const [activeTab, setActiveTab] = useState<TabKey>('active');
  const [fds, setFDs] = useState<FixedDeposit[]>(() => {
    try {
      const local = getLocalFDs();
      return userBranchId
        ? local.filter((f) => matchBranchId(userBranchId, f.branchId))
        : local;
    } catch {
      return [];
    }
  });
  const [fdCustomers, setFdCustomers] = useState<FDCustomer[]>(() => {
    try {
      const local = getLocalFDCustomers();
      return userBranchId
        ? local.filter((i) => matchBranchId(userBranchId, i.branchId))
        : local;
    } catch {
      return [];
    }
  });
  const [loading, setLoading] = useState(false);
  const [showHeatmap, setShowHeatmap] = useState(false);
  const [searchFilter, setSearchFilter] = useState('');

  // Modals state
  const [isBookingOpen, setIsBookingOpen] = useState(false);
  const [prefilledInvestor, setPrefilledInvestor] = useState<FDCustomer | null>(null);
  const [selectedBondFD, setSelectedBondFD] = useState<FixedDeposit | null>(null);
  const [precloseFD, setPrecloseFD] = useState<FixedDeposit | null>(null);
  const [lienFD, setLienFD] = useState<FixedDeposit | null>(null);
  const [drawerInvestor, setDrawerInvestor] = useState<FDCustomer | null>(null);

  const loadData = useCallback(async (silent = true) => {
    try {
      if (!silent) setLoading(true);
      // Branch Manager sees only own branch records; Admin sees all (strictly FD records only)
      const [fdList, custList] = await Promise.all([
        getFixedDeposits(userBranchId),
        getFDCustomers(userBranchId),
      ]);
      setFDs(fdList);
      setFdCustomers(custList);
    } finally {
      if (!silent) setLoading(false);
    }
  }, [userBranchId]);

  useEffect(() => {
    loadData(true);
    const handleRefresh = () => loadData(true);
    window.addEventListener('glf_fd_updated', handleRefresh);
    window.addEventListener('glf_fd_customer_updated', handleRefresh);
    return () => {
      window.removeEventListener('glf_fd_updated', handleRefresh);
      window.removeEventListener('glf_fd_customer_updated', handleRefresh);
    };
  }, [loadData]);

  const metrics = useMemo(() => getFDKPIMetrics(userBranchId, fds), [userBranchId, fds]);

  const findCustomerForFD = useCallback(
    (fd: FixedDeposit): FDCustomer | null => {
      return (
        fdCustomers.find(
          (c) =>
            (fd.investorId &&
              (c.customerId.toUpperCase() === fd.investorId.trim().toUpperCase() ||
                c.investorId.toUpperCase() === fd.investorId.trim().toUpperCase() ||
                c.id === fd.investorId)) ||
            (c.pan && fd.investorPan && c.pan.toUpperCase() === fd.investorPan.trim().toUpperCase())
        ) || null
      );
    },
    [fdCustomers]
  );

  const fdsForCustomer = useCallback(
    (cust: FDCustomer): FixedDeposit[] => {
      return fds.filter(
        (f) =>
          (f.investorId &&
            (f.investorId.trim().toUpperCase() === cust.customerId.toUpperCase() ||
              f.investorId.trim().toUpperCase() === cust.investorId.toUpperCase() ||
              f.investorId === cust.id)) ||
          (cust.pan && f.investorPan && f.investorPan.trim().toUpperCase() === cust.pan.trim().toUpperCase())
      );
    },
    [fds]
  );

  // Memoized filter of FDs for active tab
  const currentTabFDs = useMemo((): FixedDeposit[] => {
    let list: FixedDeposit[] = [];
    switch (activeTab) {
      case 'active':
        list = fds.filter((f) => f.status === 'Active');
        break;
      case 'pending':
        list = fds.filter((f) => f.status === 'Pending Approval');
        break;
      case 'payouts':
        // Monthly interest queue (Active + non-cumulative monthly payout)
        list = fds.filter((f) => f.status === 'Active' && f.scheme === 'non-cumulative');
        break;
      case 'maturing':
        list = fds.filter((f) => isFDMaturingSoon(f, 30));
        break;
      case 'preclose':
        list = fds.filter((f) => f.status === 'Lien Marked' || f.status === 'Pre-Close Requested' || f.status === 'Matured & Settled');
        break;
      default:
        list = fds;
    }

    if (searchFilter.trim()) {
      const q = searchFilter.trim().toLowerCase();
      return list.filter(
        (f) =>
          f.fdNumber.toLowerCase().includes(q) ||
          f.investorName.toLowerCase().includes(q) ||
          f.investorMobile.includes(q) ||
          f.investorId.toLowerCase().includes(q)
      );
    }

    return list;
  }, [activeTab, fds, searchFilter]);

  const { tabPrincipalTotal, tabMonthlyPayout } = useMemo(() => {
    const principalTotal = currentTabFDs.reduce((sum, f) => sum + (Number(f.principal) || 0), 0);
    const monthlyPayout = currentTabFDs.reduce((sum, f) => {
      if (f.scheme !== 'non-cumulative' || f.status !== 'Active') return sum;
      return sum + (Number(f.monthlyPayout || f.periodicPayoutAmount) || 0);
    }, 0);
    return { tabPrincipalTotal: principalTotal, tabMonthlyPayout: monthlyPayout };
  }, [currentTabFDs]);

  // Checker Approval Action (Admin Only)
  const handleApproveFD = async (fd: FixedDeposit) => {
    if (!window.confirm(`Confirm verification that deposit funds of ₹${fd.principal.toLocaleString('en-IN')} are realized in Goldenleaf Finance bank account and issue official FD Bond Certificate?`)) {
      return;
    }

    try {
      await approveFixedDeposit(fd.id, user?.displayName || 'Admin Checker');
      await loadData();
      alert(`FD Bond ${fd.fdNumber} approved and Bond Certificate generated successfully.`);
    } catch (e: any) {
      alert(`Approval error: ${e.message}`);
    }
  };

  // 1-Click Renewal Rollover (Admin & BM)
  const handleRollover = async (fd: FixedDeposit) => {
    if (!window.confirm(`Initiate 1-Click FD Renewal Rollover for ${fd.fdNumber} (${fd.investorName})?`)) {
      return;
    }

    try {
      const renewed = await rolloverFDRenewal(fd.id, 'Principal + Interest', user?.displayName || 'Admin');
      await loadData();
      setSelectedBondFD(renewed);
    } catch (e: any) {
      alert(`Renewal error: ${e.message}`);
    }
  };

  const handleBulkNEFTExport = () => {
    if (currentTabFDs.length === 0) return;
    const headers = ['Beneficiary Account No', 'Beneficiary Name', 'Bank Name', 'IFSC Code', 'Amount (INR)', 'Value Date', 'FD Bond No', 'Payment Reference'];
    const rows = currentTabFDs.map((f) => {
      const cust = findCustomerForFD(f);
      const accNo = cust?.bankAccount?.accountNumber || 'GLF-HOLD';
      const holder = cust?.bankAccount?.holderName || f.investorName;
      const bank = cust?.bankAccount?.bankName || 'State Bank of India';
      const ifsc = cust?.bankAccount?.ifsc || 'SBIN0000123';
      const amt = f.monthlyPayout || f.periodicPayoutAmount || Math.round((f.principal * f.effectiveRate) / 1200);
      return [
        `"${accNo}"`,
        `"${holder.replace(/"/g, '""')}"`,
        `"${bank.replace(/"/g, '""')}"`,
        ifsc,
        amt,
        new Date().toISOString().slice(0, 10),
        f.fdNumber,
        `INT-PAYOUT-${f.fdNumber}`,
      ];
    });
    const csvContent = 'data:text/csv;charset=utf-8,' + [headers.join(','), ...rows.map((r) => r.join(','))].join('\n');
    const encodedUri = encodeURI(csvContent);
    const link = document.createElement('a');
    link.setAttribute('href', encodedUri);
    link.setAttribute('download', `bulk_neft_payout_${new Date().toISOString().slice(0, 10)}.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  return (
    <>
    <div className="space-y-6 animate-fade-in pb-12">
      {/* Page Title & Action */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-center gap-3.5">
          <div className="w-11 h-11 rounded-2xl bg-[#0B1F3A] border border-[#D4AF37]/40 flex items-center justify-center text-[#D4AF37] shadow-sm shrink-0">
            <Landmark size={20} />
          </div>
          <div>
            <h1 className="text-2xl font-display font-bold text-[#0B1F3A] tracking-tight">
              Fixed Deposit (FD) Portfolio
            </h1>
            <p className="text-xs text-slate-500 mt-0.5">
              {isAdmin
                ? 'Central Admin Checker Oversight · Multi-Branch Portfolio, Realization Verification & Bond Issuance'
                : `Branch Operations & Maker Bookings · ${user?.customClaims?.branchId || 'Assigned Branch Records Isolated'}`}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          {hasBranchSwitchAccess && branches.length > 0 && (
            <select
              value={userBranchId || ''}
              onChange={(e) => {
                const val = e.target.value;
                if (!val) {
                  useUIStore.getState().setSelectedBranchId('all');
                } else {
                  const chosen = branches.find((b) => b.id === val);
                  switchActiveBranch(val, chosen?.name);
                }
              }}
              aria-label="Filter FD by Branch"
              className="px-3 py-2 rounded-xl bg-white border border-slate-200/90 text-[#0B1F3A] font-semibold text-xs cursor-pointer shadow-2xs"
            >
              {isAdmin && <option value="">All Branches</option>}
              {branches.map((b) => (
                <option key={b.id} value={b.id}>
                  {b.name} ({b.code})
                </option>
              ))}
            </select>
          )}
          {isAdmin && (
            <button
              onClick={() => setShowHeatmap(!showHeatmap)}
              className="px-3.5 py-2 rounded-xl bg-white border border-slate-200/90 text-[#0B1F3A] font-semibold text-xs hover:bg-slate-50 transition-colors flex items-center gap-1.5 shadow-2xs cursor-pointer"
            >
              <BarChart3 size={14} className="text-[#9A7209]" />
              {showHeatmap ? 'Hide Liquidity Heatmap' : '12-Month Liquidity Heatmap'}
            </button>
          )}

          <button
            onClick={() => {
              setPrefilledInvestor(null);
              setIsBookingOpen(true);
            }}
            className="px-4 py-2 rounded-xl bg-gradient-to-b from-[#E5C158] to-[#C9A227] hover:from-[#ECCB69] hover:to-[#D4AF37] text-[#0B1F3A] font-bold text-xs transition-all flex items-center gap-1.5 shadow-sm cursor-pointer"
          >
            <Plus size={15} strokeWidth={2.5} />
            <span>New FD Booking</span>
          </button>
        </div>
      </div>

      {/* Top-Level KPI Ribbon */}
      <FDKPIRibbon
        metrics={metrics}
        onCardClick={(type) => {
          if (type === 'active') setActiveTab('active');
          if (type === 'payouts') setActiveTab('payouts');
          if (type === 'maturing') setActiveTab('maturing');
        }}
      />

      {/* 12-Month Liquidity Heatmap (Admin Toggle) */}
      {isAdmin && showHeatmap && <MaturityLadderHeatmap />}

      {/* Instant Customer Identification Quick-Search Bar (Top of FD Column - Section 4) */}
      <InstantCustomerSearch
        onSelectInvestor={(inv) => {
          setDrawerInvestor(inv);
        }}
        onBookNewFD={(inv) => {
          setPrefilledInvestor(inv);
          setIsBookingOpen(true);
        }}
      />

      {/* 5-Tab Operational Workspace (Section 7) */}
      <div className="bg-white rounded-2xl border border-slate-200/90 shadow-[0_2px_10px_rgba(11,31,58,0.04)] overflow-hidden">
        {/* Tab Headers */}
        <div className="flex items-center gap-1 overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden lg:grid lg:grid-cols-5 p-1.5 border-b border-slate-200/90 bg-slate-50/90 text-xs font-semibold">
          {[
            {
              id: 'active',
              label: 'Active FDs',
              count: fds.filter((f) => f.status === 'Active').length,
              icon: Landmark,
            },
            {
              id: 'pending',
              label: 'Pending Approval',
              count: fds.filter((f) => f.status === 'Pending Approval').length,
              icon: Clock,
              alert: fds.filter((f) => f.status === 'Pending Approval').length > 0,
            },
            {
              id: 'payouts',
              label: 'Monthly Payouts',
              count: fds.filter((f) => f.status === 'Active' && f.scheme === 'non-cumulative').length,
              icon: CalendarCheck,
            },
            {
              id: 'maturing',
              label: 'Maturing Soon (30d)',
              count: fds.filter((f) => isFDMaturingSoon(f, 30)).length,
              icon: AlertTriangle,
              warning: fds.filter((f) => isFDMaturingSoon(f, 30)).length > 0,
            },
            {
              id: 'preclose',
              label: 'Premature & Lien',
              count: fds.filter((f) => f.status === 'Lien Marked' || f.status === 'Pre-Close Requested').length,
              icon: Lock,
            },
          ].map((tab) => {
            const Icon = tab.icon;
            const isActive = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                onClick={() => setActiveTab(tab.id as TabKey)}
                className={`py-2.5 px-3 rounded-xl flex items-center justify-center gap-2 transition-all cursor-pointer whitespace-nowrap shrink-0 ${
                  isActive
                    ? 'bg-white text-[#0B1F3A] font-bold shadow-xs ring-1 ring-slate-200/90'
                    : 'text-slate-500 hover:text-[#0B1F3A] hover:bg-white/60'
                }`}
              >
                <Icon
                  size={15}
                  className={
                    isActive
                      ? 'text-[#9A7209]'
                      : tab.alert
                      ? 'text-amber-600'
                      : tab.warning
                      ? 'text-amber-500'
                      : 'text-slate-400'
                  }
                />
                <span className="truncate">{tab.label}</span>
                <span
                  className={`font-manrope tabular-nums px-2 py-0.5 rounded-full text-[11px] font-bold ${
                    isActive
                      ? 'bg-[#0B1F3A] text-[#F5D77F]'
                      : tab.alert || tab.warning
                      ? 'bg-amber-100 text-amber-800 border border-amber-200/80'
                      : 'bg-slate-200/75 text-slate-600'
                  }`}
                >
                  {tab.count}
                </span>
              </button>
            );
          })}
        </div>

        {/* Tab Sub-Header Actions */}
        <div className="px-5 py-3.5 bg-white border-b border-slate-200/80 flex flex-wrap items-center justify-between gap-3 text-xs">
          <div className="flex items-center gap-2.5 flex-wrap">
            <h2 className="font-display font-bold text-[15px] tracking-tight text-[#0B1F3A]">
              {TAB_TITLES[activeTab]}
            </h2>
            <span className="font-manrope tabular-nums px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-slate-100 text-slate-700 border border-slate-200/80">
              {currentTabFDs.length} {currentTabFDs.length === 1 ? 'record' : 'records'}
            </span>
            {userBranchId && (
              <span className="text-[10px] font-bold text-[#8C6808] bg-[#FAF7EE] px-2 py-0.5 rounded-md border border-[#E6D5A7]">
                Branch Isolated
              </span>
            )}
          </div>

          <div className="flex items-center gap-2.5">
            {activeTab === 'payouts' && isAdmin && (
              <button
                onClick={handleBulkNEFTExport}
                disabled={currentTabFDs.length === 0}
                className="px-3 py-1.5 rounded-xl bg-[#0B1F3A] hover:bg-[#15345E] text-white font-semibold transition-colors flex items-center gap-1.5 shadow-sm cursor-pointer disabled:opacity-50"
              >
                <Download size={13} className="text-[#D4AF37]" /> 1-Click Bulk NEFT Export
              </button>
            )}

            <div className="relative flex items-center">
              <Search size={14} className="absolute left-3 text-slate-400 pointer-events-none" />
              <input
                type="text"
                value={searchFilter}
                onChange={(e) => setSearchFilter(e.target.value)}
                placeholder="Filter current queue..."
                className="w-60 sm:w-64 pl-8 pr-7 py-1.5 rounded-xl border border-slate-200/90 text-xs font-medium text-[#0B1F3A] placeholder:text-slate-400 outline-none focus:border-[#0B1F3A]/40 focus:ring-2 focus:ring-[#0B1F3A]/5 bg-slate-50/70 focus:bg-white transition-all"
              />
              {searchFilter && (
                <button
                  type="button"
                  onClick={() => setSearchFilter('')}
                  className="absolute right-2 p-0.5 rounded-full text-slate-400 hover:text-slate-600 hover:bg-slate-200/70 transition-colors cursor-pointer"
                  title="Clear queue filter"
                >
                  <X size={13} />
                </button>
              )}
            </div>
          </div>
        </div>

        {/* Tab 1-5 Operational Table */}
        <div className="overflow-x-auto w-full custom-scrollbar">
          <table className="w-full text-left text-xs border-collapse min-w-[860px]">
            <thead className="bg-slate-50/90 border-b border-slate-200/90 text-[10.5px] font-bold text-slate-500 uppercase tracking-[0.07em] whitespace-nowrap">
              <tr>
                <th className="px-4 py-3">Bond &amp; Branch</th>
                <th className="px-3 py-3">Depositor</th>
                <th className="px-3 py-3">Scheme &amp; Payout</th>
                <th className="px-3 py-3 text-right">Principal &amp; Rate</th>
                <th className="px-3 py-3">Deposit Period</th>
                <th className="px-3 py-3 text-center">Status</th>
                <th className="px-4 py-3 text-right">Actions</th>
              </tr>
            </thead>

            <tbody className="divide-y divide-slate-100">
              {currentTabFDs.length > 0 ? (
                currentTabFDs.map((fd) => {
                  const inv = findCustomerForFD(fd);
                  const daysLeft = getDaysToMaturity(fd.maturityDate);

                  return (
                    <tr
                      key={fd.id}
                      onClick={() => setSelectedBondFD(fd)}
                      className="bg-white hover:bg-[#FAF8F3]/75 transition-colors cursor-pointer group"
                    >
                      {/* Bond & Branch */}
                      <td className="px-4 py-3.5 whitespace-nowrap">
                        <div className="font-manrope font-bold text-[12.5px] tracking-[0.01em] text-[#8C6808] tabular-nums">
                          {fd.fdNumber}
                        </div>
                        <div
                          className="text-[11px] font-medium text-slate-500 mt-0.5 truncate max-w-[165px]"
                          title={fd.branchName}
                        >
                          {fd.branchName}
                        </div>
                      </td>

                      {/* Depositor */}
                      <td className="px-3 py-3.5 whitespace-nowrap">
                        <div
                          className="font-display font-semibold text-[13px] leading-snug text-[#0B1F3A] group-hover:text-[#9A7209] transition-colors truncate max-w-[180px]"
                          title={inv?.fullName || fd.investorName}
                        >
                          {inv?.fullName || fd.investorName}
                        </div>
                        <div className="mt-1 flex items-center gap-1.5 text-[11px] text-slate-500 font-manrope tabular-nums whitespace-nowrap">
                          <span>{fd.investorMobile}</span>
                          <span className="text-slate-300">·</span>
                          <span className="px-1.5 py-0.5 rounded-md bg-slate-100/90 text-slate-600 font-semibold text-[10px] border border-slate-200/70">
                            {(fd.investorId || '').replace('GLF-INV-', 'GLF-CUST-')}
                          </span>
                        </div>
                      </td>

                      {/* Scheme & Payout */}
                      <td className="px-3 py-3.5 whitespace-nowrap">
                        <div className="text-[12px] font-semibold text-[#0B1F3A]">
                          {fd.scheme === 'cumulative' ? 'Cumulative' : 'Non-Cumulative'}
                        </div>
                        <div className="text-[11px] text-slate-500 mt-0.5">
                          {fd.scheme === 'cumulative' ? 'At Maturity' : `${fd.payoutFrequency} (${fd.payoutDate})`}
                        </div>
                      </td>

                      {/* Principal & Effective Rate */}
                      <td className="px-3 py-3.5 text-right whitespace-nowrap">
                        <div className="font-manrope font-bold text-[13.5px] text-[#0B1F3A] tabular-nums">
                          {formatINR(fd.principal)}
                        </div>
                        <div className="font-manrope font-bold text-[11px] text-emerald-700 tabular-nums mt-0.5">
                          {fd.effectiveRate.toFixed(2)}%{' '}
                          <span className="font-medium text-slate-400">p.a.</span>
                        </div>
                      </td>

                      {/* Deposit Period (Maturity + Start Date) */}
                      <td className="px-3 py-3.5 whitespace-nowrap">
                        <div className="font-manrope font-semibold text-[12px] text-[#0B1F3A] tabular-nums">
                          {fd.maturityDate}
                        </div>
                        <div className="font-manrope text-[11px] text-slate-500 tabular-nums mt-0.5">
                          Start: {fd.valueDate}
                        </div>
                      </td>

                      {/* Status Badge */}
                      <td className="px-3 py-3.5 text-center whitespace-nowrap">
                        {isFDMaturingSoon(fd, 30) ? (
                          daysLeft < 0 ? (
                            <span
                              className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-rose-50 text-rose-700 border border-rose-200/90 whitespace-nowrap"
                              title={`Matured ${Math.abs(daysLeft)} day${Math.abs(daysLeft) === 1 ? '' : 's'} ago`}
                            >
                              <span className="w-1.5 h-1.5 rounded-full bg-rose-500" />
                              Matured Due
                            </span>
                          ) : daysLeft === 0 ? (
                            <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-amber-50 text-amber-800 border border-amber-300/80 whitespace-nowrap">
                              <span className="w-1.5 h-1.5 rounded-full bg-amber-500" />
                              Matures Today
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-amber-50 text-amber-800 border border-amber-300/80 whitespace-nowrap">
                              <span className="w-1.5 h-1.5 rounded-full bg-amber-500" />
                              Maturing ({daysLeft}d)
                            </span>
                          )
                        ) : (
                          <StatusBadge status={fd.status} />
                        )}
                      </td>

                      {/* Action buttons per tab */}
                      <td
                        className="px-4 py-3.5 text-right whitespace-nowrap"
                        onClick={(e) => e.stopPropagation()}
                      >
                        <div className="flex items-center justify-end gap-1.5">
                          {/* Checker approve in pending tab */}
                          {activeTab === 'pending' && isAdmin && (
                            <button
                              onClick={() => handleApproveFD(fd)}
                              className="h-7 px-2.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-[11px] font-semibold transition-colors shadow-xs inline-flex items-center justify-center gap-1 cursor-pointer"
                            >
                              <CheckCircle size={12} /> Approve FD
                            </button>
                          )}

                          {/* Print Bond Certificate */}
                          {fd.bondIssued && (
                            <button
                              onClick={() => setSelectedBondFD(fd)}
                              className="h-7 px-2.5 rounded-lg bg-[#0B1F3A] hover:bg-[#15345E] text-white border border-[#D4AF37]/30 text-[11px] font-semibold transition-colors inline-flex items-center justify-center gap-1 cursor-pointer"
                              title="Print Official FD Bond Certificate"
                            >
                              <Printer size={12} className="text-[#E5C158]" /> Bond
                            </button>
                          )}

                          {/* 1-Click Renewal in Maturing tab */}
                          {activeTab === 'maturing' && (
                            <button
                              onClick={() => handleRollover(fd)}
                              className="h-7 px-2.5 rounded-lg bg-gradient-to-b from-[#E5C158] to-[#C9A227] hover:from-[#ECCB69] hover:to-[#D4AF37] text-[#0B1F3A] text-[11px] font-bold transition-all inline-flex items-center justify-center gap-1 shadow-xs cursor-pointer"
                            >
                              <RefreshCw size={12} /> Rollover
                            </button>
                          )}

                          {/* LAFD Lien Action */}
                          {(activeTab === 'active' || activeTab === 'preclose') && (
                            <button
                              onClick={() => setLienFD(fd)}
                              className={`h-7 w-7 rounded-lg text-xs font-semibold border transition-colors inline-flex items-center justify-center cursor-pointer ${
                                fd.status === 'Lien Marked'
                                  ? 'bg-rose-50 text-rose-700 border-rose-200/90 hover:bg-rose-100'
                                  : 'bg-white text-slate-600 border-slate-200/90 hover:bg-slate-100 hover:text-[#0B1F3A]'
                              }`}
                              title="Manage LAFD Lien"
                            >
                              <Lock size={12} />
                            </button>
                          )}

                          {/* Premature Closure Action */}
                          {(activeTab === 'active' || activeTab === 'preclose' || activeTab === 'maturing') && (
                            <button
                              onClick={() => setPrecloseFD(fd)}
                              className="h-7 px-2.5 rounded-lg bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200/80 text-[11px] font-semibold transition-colors inline-flex items-center justify-center gap-1 cursor-pointer"
                            >
                              {activeTab === 'maturing' ? 'Settle' : 'Pre-Close'}
                            </button>
                          )}

                          {/* View Investor 360 */}
                          {inv && (
                            <button
                              onClick={() => setDrawerInvestor(inv)}
                              className="h-7 w-7 rounded-lg bg-white hover:bg-slate-100 text-slate-600 hover:text-[#0B1F3A] border border-slate-200/90 transition-colors inline-flex items-center justify-center cursor-pointer"
                              title="View Depositor 360°"
                            >
                              <Eye size={13} />
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })
              ) : (
                <tr>
                  <td colSpan={7} className="py-14 text-center text-slate-500">
                    <div className="w-11 h-11 rounded-2xl bg-slate-100 border border-slate-200/80 mx-auto mb-3 flex items-center justify-center">
                      <Landmark size={20} className="text-slate-400" />
                    </div>
                    <p className="font-display font-semibold text-sm text-[#0B1F3A]">
                      No Fixed Deposit records found
                    </p>
                    <p className="text-xs text-slate-400 mt-1">
                      Adjust your queue tab or filter criteria to view deposits.
                    </p>
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>

        {/* Summary Footer */}
        <div className="px-5 py-3.5 bg-[#FAF8F3]/80 border-t border-slate-200/90 flex flex-wrap items-center justify-between text-xs text-slate-600 gap-4">
          <div className="flex items-center gap-2">
            <span>
              Deposits Shown:{' '}
              <strong className="font-manrope font-bold text-[13px] text-[#0B1F3A] tabular-nums">
                {currentTabFDs.length}
              </strong>
            </span>
          </div>
          <div className="flex items-center flex-wrap gap-5">
            <span>
              Queue Principal Total:{' '}
              <strong className="font-manrope font-bold text-[13px] text-[#0B1F3A] tabular-nums">
                {formatINR(tabPrincipalTotal)}
              </strong>
            </span>
            <span className="h-3.5 w-px bg-slate-300/80 hidden sm:block" />
            <span>
              Monthly Payout Obligation:{' '}
              <strong className="font-manrope font-bold text-[13px] text-[#1E40AF] tabular-nums">
                {formatINR(tabMonthlyPayout)}
              </strong>
            </span>
          </div>
        </div>
      </div>
    </div>

      {/* Booking Form Modal */}
      {isBookingOpen && (
        <FDBookingModal
          initialInvestor={prefilledInvestor}
          onClose={() => {
            setIsBookingOpen(false);
            setPrefilledInvestor(null);
          }}
          onSuccess={(newFD) => {
            setIsBookingOpen(false);
            setPrefilledInvestor(null);
            loadData();
            setSelectedBondFD(newFD);
          }}
        />
      )}

      {/* Bond Certificate Modal */}
      {selectedBondFD && (
        <FDBondCertificateModal
          fd={selectedBondFD}
          investor={findCustomerForFD(selectedBondFD)}
          onClose={() => setSelectedBondFD(null)}
        />
      )}

      {/* Premature Closure Simulator Modal */}
      {precloseFD && (
        <PrematureClosureModal
          fd={precloseFD}
          onClose={() => setPrecloseFD(null)}
          onSuccess={() => {
            setPrecloseFD(null);
            loadData();
          }}
        />
      )}

      {/* LAFD Lien Modal */}
      {lienFD && (
        <LAFDLienModal
          fd={lienFD}
          onClose={() => setLienFD(null)}
          onSuccess={() => {
            setLienFD(null);
            loadData();
          }}
        />
      )}

      {/* FD Customer 360° Drawer */}
      {drawerInvestor && (
        <Investor360Drawer
          investor={drawerInvestor}
          fds={fdsForCustomer(drawerInvestor)}
          mode="fd"
          onClose={() => setDrawerInvestor(null)}
          onViewBond={(fd) => setSelectedBondFD(fd)}
          onUpdateInvestor={(updated) => {
            setDrawerInvestor(updated);
            setFdCustomers((prev) => prev.map((c) => (c.id === updated.id ? updated : c)));
          }}
        />
      )}
    </>
  );
};

export default FDListPage;
