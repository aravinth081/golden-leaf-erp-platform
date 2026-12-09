// ──────────────────────────────────────────────────
// Golden Leaf Finance — Investor Master Directory Page
// Visible in Admin Row Only (Section 1 & 3 of Functional Spec)
// ──────────────────────────────────────────────────

import React, { useState, useEffect, useCallback } from 'react';
import {
  Users, Plus, Search, Filter, Download, Eye,
  ShieldCheck, ShieldAlert, IndianRupee, TrendingUp, AlertCircle, Award, Building2
} from 'lucide-react';
import type { Investor } from '../../types/investor.types';
import { getInvestors, getLocalInvestors, updateInvestor } from '../../services/investorService';
import { getStoredBranches, fetchBranchesFromSupabase, type DetailedBranch } from '../../services/branchService';
import { formatINR } from '../../utils/fdCalculations';
import { Investor360Drawer } from './components/Investor360Drawer';
import { InvestorRegistrationModal } from './components/InvestorRegistrationModal';
import { InvestorBondCertificateModal } from './components/InvestorBondCertificateModal';
import { useAuthStore } from '../../store';

export const InvestorListPage: React.FC = () => {
  const [investors, setInvestors] = useState<Investor[]>(() => {
    try {
      return getLocalInvestors();
    } catch {
      return [];
    }
  });
  const [searchQuery, setSearchQuery] = useState('');
  const [categoryFilter, setCategoryFilter] = useState<string>('all');
  const [branchFilter, setBranchFilter] = useState<string>('all');
  const [branches, setBranches] = useState<DetailedBranch[]>(() => {
    try {
      const stored = getStoredBranches();
      const list = [...stored];
      const fallbackGobi = {
        id: 'BR-6805',
        code: 'GL-BR-002',
        name: 'GOBI MAIN BRANCH',
        city: 'Gobichettipalayam',
        status: 'Active',
      } as DetailedBranch;
      if (!list.some((b) => b.code === 'GL-BR-002' || b.name?.toLowerCase().includes('gobi') || b.id === 'BR-6805')) {
        list.push(fallbackGobi);
      }
      return list;
    } catch {
      return [];
    }
  });
  const [loading, setLoading] = useState(false);

  // Modals & Drawers state
  const [selectedInvestor, setSelectedInvestor] = useState<Investor | null>(null);
  const [isRegisterOpen, setIsRegisterOpen] = useState(false);
  const [viewingInvestorBond, setViewingInvestorBond] = useState<Investor | null>(null);

  const user = useAuthStore((s) => s.user);
  const role = user?.customClaims?.role || 'admin';
  const isAdmin = role === 'admin' || role === 'area_manager';

  const loadData = async (silent = true) => {
    try {
      if (!silent) setLoading(true);
      const invList = await getInvestors();
      setInvestors(invList);
    } finally {
      if (!silent) setLoading(false);
    }
  };

  useEffect(() => {
    loadData(true);
    fetchBranchesFromSupabase().then((b) => {
      if (b && b.length > 0) setBranches(b);
    }).catch(() => {});

    const handleSync = () => loadData(true);
    const handleBranches = (e: any) => {
      if (e.detail && Array.isArray(e.detail)) setBranches(e.detail);
      else setBranches(getStoredBranches());
    };
    const handleStorageEvent = (e: StorageEvent) => {
      if (
        e.key &&
        !e.key.includes('draft') &&
        (e.key === 'glf_investors_master' || e.key === 'glf_investors_cache_v1')
      ) {
        loadData(true);
      }
    };
    window.addEventListener('glf_investor_updated', handleSync);
    window.addEventListener('glf-branches-updated', handleBranches);
    window.addEventListener('storage', handleStorageEvent);
    return () => {
      window.removeEventListener('glf_investor_updated', handleSync);
      window.removeEventListener('glf-branches-updated', handleBranches);
      window.removeEventListener('storage', handleStorageEvent);
    };
  }, []);

  const handleRegisterClose = useCallback(() => {
    setIsRegisterOpen(false);
  }, []);

  const handleRegisterSuccess = useCallback((newInv: Investor) => {
    setIsRegisterOpen(false);
    loadData();
    setSelectedInvestor(newInv);
    setViewingInvestorBond(newInv);
  }, []);

  const handleInlineBranchChange = async (investorId: string, newBranchId: string) => {
    const branch = branches.find((b) => b.id === newBranchId) || branches[0];
    if (!branch) return;
    try {
      const updated = await updateInvestor(investorId, {
        branchId: branch.id,
        branchName: branch.name,
      });
      setInvestors((prev) => prev.map((i) => (i.id === investorId ? updated : i)));
      window.dispatchEvent(new CustomEvent('glf_investor_updated', { detail: updated }));
    } catch (err) {
      console.error('Failed to change investor branch inline:', err);
    }
  };

  // Compute capital metrics strictly from the Investor record itself (never merges FDs)
  const getInvestorStats = (inv: Investor) => {
    const principal = Number(inv.investmentAmount) || Number(inv.totalPrincipal) || 0;
    const rate =
      Number(inv.interestRate) > 0
        ? Number(inv.interestRate)
        : inv.category === 'Senior Citizen'
          ? 10.0
          : 12.0;
    const payoutFreq = inv.payoutFrequency || 'Monthly';
    const monthly =
      payoutFreq === 'Cumulative'
        ? 0
        : Number(inv.monthlyInterest) > 0
          ? Number(inv.monthlyInterest)
          : principal > 0
            ? Math.round((principal * (rate / 100)) / 12)
            : 0;

    const tenure = inv.tenureMonths
      ? `${inv.tenureMonths}M (${payoutFreq})`
      : inv.tenureYears
        ? `${inv.tenureYears}Y (${payoutFreq})`
        : `12M (${payoutFreq})`;

    return { principal, rate, monthly, tenure };
  };

  // Filtered investors
  const filteredInvestors = investors.filter((inv) => {
    const q = searchQuery.trim().toLowerCase();
    const matchesSearch =
      !q ||
      inv.fullName.toLowerCase().includes(q) ||
      inv.primaryMobile.includes(q) ||
      inv.pan.toLowerCase().includes(q) ||
      inv.investorId.toLowerCase().includes(q);

    const matchesCategory = categoryFilter === 'all' || inv.category === categoryFilter;
    const matchesBranch =
      branchFilter === 'all' ||
      inv.branchId === branchFilter ||
      inv.branchName === branchFilter ||
      branches.find((b) => b.id === branchFilter)?.name === inv.branchName;

    return matchesSearch && matchesCategory && matchesBranch;
  });

  const totalCapitalAll = investors.reduce((s, i) => s + getInvestorStats(i).principal, 0);
  const totalMonthlyAll = investors.reduce((s, i) => s + getInvestorStats(i).monthly, 0);
  const avgRateAll = investors.length > 0
    ? investors.reduce((s, i) => s + getInvestorStats(i).rate, 0) / investors.length
    : 12.0;

  const totalCapitalShown = filteredInvestors.reduce((s, i) => s + getInvestorStats(i).principal, 0);
  const totalMonthlyShown = filteredInvestors.reduce((s, i) => s + getInvestorStats(i).monthly, 0);

  const handleExportCSV = () => {
    if (filteredInvestors.length === 0) return;
    const headers = ['Investor ID', 'Full Name', 'Branch', 'Category', 'Mobile', 'PAN', 'Total Invested (INR)', 'Monthly Outflow (INR)', 'Agreed Rate', 'Tenure / Payout', 'TDS Declaration', 'KYC Status'];
    const rows = filteredInvestors.map((i) => {
      const stats = getInvestorStats(i);
      return [
        i.investorId,
        `"${(i.fullName || '').replace(/"/g, '""')}"`,
        `"${(i.branchName || '').replace(/"/g, '""')}"`,
        i.category,
        i.primaryMobile,
        i.pan,
        stats.principal,
        stats.monthly,
        `${stats.rate.toFixed(2)}%`,
        `"${stats.tenure}"`,
        i.taxDeclaration || 'None',
        i.kycStatus || 'Pending'
      ];
    });
    const csvContent = 'data:text/csv;charset=utf-8,' + [headers.join(','), ...rows.map((e) => e.join(','))].join('\n');
    const encodedUri = encodeURI(csvContent);
    const link = document.createElement('a');
    link.setAttribute('href', encodedUri);
    link.setAttribute('download', `investor_master_directory_${new Date().toISOString().slice(0, 10)}.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  // Security guard for Admin only
  if (!isAdmin) {
    return (
      <div className="flex flex-col items-center justify-center py-24 text-center">
        <div className="w-16 h-16 rounded-3xl bg-[#FEF2F2] border border-[#FCA5A5] flex items-center justify-center text-[#DC2626] mb-4">
          <ShieldAlert size={32} />
        </div>
        <h2 className="text-xl font-display font-bold text-[#0B1F3A]">
          Architectural Security: Access Restricted
        </h2>
        <p className="text-xs text-[#64748B] mt-1.5 max-w-md">
          The <strong>INVESTOR</strong> Master column is strictly restricted to the Admin navigation row only to protect company-wide capital contributor net worth and equity privacy.
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-6 animate-fade-in pb-12">
      {/* Page Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-display font-bold text-[#0B1F3A] flex items-center gap-2.5">
            <Users className="text-[#D4AF37]" size={26} />
            Investor Master Directory
          </h1>
          <p className="text-xs text-[#64748B] mt-1">
            Registered Directors, Promoters, Shareholders & High-Net-Worth (HNW) Capital Contributors
          </p>
        </div>

        <div className="flex items-center gap-2.5">
          <button
            onClick={handleExportCSV}
            className="px-3.5 py-2 rounded-xl bg-white border border-[#CBD5E1] text-[#334155] font-semibold text-xs hover:bg-[#F8FAFC] transition-colors flex items-center gap-1.5 shadow-sm cursor-pointer disabled:opacity-50"
            disabled={filteredInvestors.length === 0}
          >
            <Download size={14} /> Export Directory
          </button>
          <button
            type="button"
            onClick={() => setIsRegisterOpen(true)}
            className="px-4 py-2 rounded-xl bg-gradient-to-b from-[#E5C158] to-[#C9A227] hover:from-[#ECCB69] hover:to-[#D4AF37] text-[#0B1F3A] font-extrabold text-xs transition-all flex items-center gap-1.5 shadow-sm cursor-pointer"
          >
            <Plus size={15} strokeWidth={2.5} />
            <span>Register New Investor</span>
          </button>
        </div>
      </div>

      {/* Top-Level Investor Capital Portfolio KPI Ribbon */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        {/* Card 1: Total Capital Pool */}
        <div className="bg-white rounded-2xl border border-slate-200/90 hover:border-slate-300 shadow-2xs p-4 sm:p-5 flex flex-col justify-between transition-colors">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[11px] font-bold text-slate-500 uppercase tracking-wider whitespace-nowrap">
              Total Capital Pool
            </span>
            <div className="w-9 h-9 rounded-xl bg-amber-50 flex items-center justify-center text-[#996515] border border-amber-200/70 shrink-0">
              <IndianRupee size={16} />
            </div>
          </div>
          <div className="text-2xl font-manrope font-extrabold tracking-tight text-[#0B1F3A] tabular-nums mt-2">
            {formatINR(totalCapitalAll)}
          </div>
          <div className="text-[11px] text-slate-500 font-medium mt-1.5">
            Company-Wide Contributed Capital Pool
          </div>
        </div>

        {/* Card 2: Active Investors */}
        <div className="bg-white rounded-2xl border border-slate-200/90 hover:border-slate-300 shadow-2xs p-4 sm:p-5 flex flex-col justify-between transition-colors">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[11px] font-bold text-slate-500 uppercase tracking-wider whitespace-nowrap">
              Active Investors
            </span>
            <div className="w-9 h-9 rounded-xl bg-emerald-50 flex items-center justify-center text-emerald-700 border border-emerald-200/70 shrink-0">
              <Users size={16} />
            </div>
          </div>
          <div className="text-2xl font-manrope font-extrabold tracking-tight text-[#0B1F3A] tabular-nums mt-2">
            {investors.length}
            <span className="text-xs font-sans font-semibold text-slate-500 ml-1">Contributors</span>
          </div>
          <div className="text-[11px] text-slate-500 font-medium mt-1.5">
            Promoters, Directors &amp; HNW Individuals
          </div>
        </div>

        {/* Card 3: Monthly Outflow */}
        <div className="bg-white rounded-2xl border border-slate-200/90 hover:border-slate-300 shadow-2xs p-4 sm:p-5 flex flex-col justify-between transition-colors">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[11px] font-bold text-slate-500 uppercase tracking-wider whitespace-nowrap">
              Monthly Outflow
            </span>
            <div className="w-9 h-9 rounded-xl bg-slate-100 flex items-center justify-center text-[#0B1F3A] border border-slate-200 shrink-0">
              <TrendingUp size={16} />
            </div>
          </div>
          <div className="text-2xl font-manrope font-extrabold tracking-tight text-[#0B1F3A] tabular-nums mt-2">
            {formatINR(totalMonthlyAll)}
          </div>
          <div className="text-[11px] text-slate-500 font-medium mt-1.5">
            Monthly Capital Return Commitment
          </div>
        </div>

        {/* Card 4: Avg. Agreed Return */}
        <div className="bg-white rounded-2xl border border-slate-200/90 hover:border-slate-300 shadow-2xs p-4 sm:p-5 flex flex-col justify-between transition-colors">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[11px] font-bold text-slate-500 uppercase tracking-wider whitespace-nowrap">
              Avg. Agreed Return
            </span>
            <div className="w-9 h-9 rounded-xl bg-amber-50 flex items-center justify-center text-amber-800 border border-amber-200/70 shrink-0">
              <Award size={16} />
            </div>
          </div>
          <div className="text-2xl font-manrope font-extrabold tracking-tight text-[#0B1F3A] tabular-nums mt-2">
            {avgRateAll.toFixed(2)}%
            <span className="text-xs font-sans font-semibold text-slate-500 ml-0.5">p.a.</span>
          </div>
          <div className="text-[11px] text-slate-500 font-medium mt-1.5">
            Portfolio Weighted Annual Return Yield
          </div>
        </div>
      </div>

      {/* Filters & Search Row */}
      <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3 bg-white p-4 rounded-2xl border border-[#E2E8F0] shadow-sm">
        <div className="relative flex-1">
          <Search size={16} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-[#94A3B8]" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search by Investor ID, Name, Mobile, or PAN..."
            className="w-full pl-9 pr-4 py-2 rounded-xl border border-[#CBD5E1] text-xs font-medium text-[#0B1F3A] outline-none focus:border-[#D4AF37]"
          />
        </div>

        <div className="flex items-center gap-2 flex-wrap">
          <Filter size={15} className="text-[#64748B]" />
          <select
            value={branchFilter}
            onChange={(e) => setBranchFilter(e.target.value)}
            className="px-3 py-2 rounded-xl border border-[#CBD5E1] text-xs font-semibold text-[#0B1F3A] bg-white outline-none cursor-pointer"
          >
            <option value="all">All Branches ({branches.length})</option>
            {branches.map((b) => (
              <option key={b.id} value={b.id}>
                {b.name} ({b.code})
              </option>
            ))}
          </select>

          <select
            value={categoryFilter}
            onChange={(e) => setCategoryFilter(e.target.value)}
            className="px-3 py-2 rounded-xl border border-[#CBD5E1] text-xs font-semibold text-[#0B1F3A] bg-white outline-none cursor-pointer"
          >
            <option value="all">All Categories ({investors.length})</option>
            <option value="Individual">Individual</option>
            <option value="Company Director">Company Director</option>
            <option value="Promoter">Promoter</option>
            <option value="Shareholder">Shareholder</option>
            <option value="Partnership Firm">Partnership Firm</option>
            <option value="Senior Citizen">Senior Citizen</option>
          </select>
        </div>
      </div>

      {/* Admin Master Investor Directory Table (Section 3) */}
      <div className="bg-white rounded-3xl border border-[#E2E8F0] shadow-sm overflow-hidden">
        <div className="overflow-x-auto w-full custom-scrollbar">
          <table className="w-full text-left text-xs border-collapse min-w-[1060px]">
            <thead className="bg-[#FAF8F3] border-b border-slate-200/90 text-[11px] font-semibold text-[#7A5A0B] uppercase tracking-[0.06em] whitespace-nowrap">
              <tr>
                <th className="px-3.5 py-3">Investor ID</th>
                <th className="px-3.5 py-3">Investor &amp; Branch</th>
                <th className="px-3.5 py-3">Category</th>
                <th className="px-3.5 py-3">Mobile</th>
                <th className="px-3.5 py-3">PAN</th>
                <th className="px-3.5 py-3 text-center">Tenure / Payout</th>
                <th className="px-3.5 py-3 text-right">Total Invested</th>
                <th className="px-3.5 py-3 text-right">Monthly Outflow</th>
                <th className="px-3.5 py-3 text-right">Agreed Rate</th>
                <th className="px-3.5 py-3">TDS</th>
                <th className="px-3.5 py-3 text-center">KYC Status</th>
                <th className="px-3.5 py-3 text-center">Actions</th>
              </tr>
            </thead>

            <tbody className="divide-y divide-[#F1F5F9]">
              {filteredInvestors.length > 0 ? (
                filteredInvestors.map((inv) => {
                  const stats = getInvestorStats(inv);
                  return (
                    <tr
                      key={inv.id}
                      onClick={() => setSelectedInvestor(inv)}
                      className="hover:bg-[#FFFDF7] transition-colors cursor-pointer group"
                    >
                      {/* Investor ID */}
                      <td className="px-3.5 py-3.5 font-manrope font-bold text-[12.5px] tracking-[0.02em] text-[#8C6808] tabular-nums whitespace-nowrap">
                        {inv.investorId}
                      </td>

                      {/* Name & Branch */}
                      <td className="px-3.5 py-3.5">
                        <div className="font-display font-semibold text-[13px] leading-snug text-[#0B1F3A] group-hover:text-[#9A7209] transition-colors whitespace-nowrap">
                          {inv.fullName}
                        </div>
                        <div className="mt-1 flex items-center gap-1.5" onClick={(e) => e.stopPropagation()}>
                          <select
                            value={
                              branches.find(
                                (b) =>
                                  b.id === inv.branchId ||
                                  (b.code && b.code.toUpperCase() === inv.branchId?.toUpperCase()) ||
                                  (b.name && b.name.toLowerCase() === (inv.branchName || '').toLowerCase()) ||
                                  (b.id === 'BR-6805' && inv.branchId === 'BR-0462')
                              )?.id || branches[0]?.id || 'BR-01'
                            }
                            onChange={(e) => handleInlineBranchChange(inv.id, e.target.value)}
                            className="mt-1 text-[11px] font-medium text-slate-600 bg-slate-50 hover:bg-amber-50/70 border border-slate-200/90 hover:border-[#D4AF37]/60 rounded-md px-2 py-0.5 outline-none cursor-pointer transition-colors max-w-[215px]"
                            title="Click to change investor assigned branch"
                          >
                            {branches.map((b) => (
                              <option key={b.id} value={b.id}>
                                {b.name} ({b.code})
                              </option>
                            ))}
                          </select>
                        </div>
                      </td>

                      {/* Category */}
                      <td className="px-3.5 py-3.5">
                        <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-[#FAF7EE] text-[#85620A] border border-[#E6D5A7] whitespace-nowrap">
                          {inv.category}
                        </span>
                      </td>

                      {/* Mobile */}
                      <td className="px-3.5 py-3.5 font-manrope font-medium text-[12.5px] text-slate-700 tabular-nums whitespace-nowrap">
                        {inv.primaryMobile}
                      </td>

                      {/* PAN */}
                      <td className="px-3.5 py-3.5 font-manrope font-semibold text-[12px] tracking-[0.04em] text-[#0B1F3A] tabular-nums whitespace-nowrap">
                        {inv.pan}
                      </td>

                      {/* Tenure / Payout */}
                      <td className="px-3.5 py-3.5 text-center whitespace-nowrap">
                        <span className="inline-flex items-center justify-center px-2.5 py-0.5 rounded-full text-[11.5px] font-sans font-medium bg-slate-50 text-slate-700 border border-slate-200/90 whitespace-nowrap tabular-nums">
                          {stats.tenure}
                        </span>
                      </td>

                      {/* Total Principal */}
                      <td className="px-3.5 py-3.5 text-right font-manrope font-bold text-[13px] text-[#0B1F3A] tabular-nums whitespace-nowrap">
                        {formatINR(stats.principal)}
                      </td>

                      {/* Monthly Outflow */}
                      <td className="px-3.5 py-3.5 text-right font-manrope font-semibold text-[13px] text-[#1E40AF] tabular-nums whitespace-nowrap">
                        {formatINR(stats.monthly)}
                      </td>

                      {/* Agreed Rate */}
                      <td className="px-3.5 py-3.5 text-right whitespace-nowrap">
                        <span className="font-manrope font-bold text-[13px] text-emerald-700 tabular-nums">
                          {stats.rate.toFixed(2)}%
                        </span>{' '}
                        <span className="text-[11px] font-medium text-slate-500">p.a.</span>
                      </td>

                      {/* TDS / 15G */}
                      <td className="px-3.5 py-3.5 whitespace-nowrap">
                        <span
                          className={`inline-flex items-center px-2.5 py-0.5 rounded-md text-[11px] font-semibold whitespace-nowrap ${
                            inv.taxDeclaration === '15G' || inv.taxDeclaration === '15H'
                              ? 'bg-emerald-50 text-emerald-700 border border-emerald-200/80'
                              : 'bg-slate-100 text-slate-600 border border-slate-200/90'
                          }`}
                        >
                          {inv.taxDeclaration}
                        </span>
                      </td>

                      {/* KYC */}
                      <td className="px-3.5 py-3.5 text-center whitespace-nowrap">
                        {inv.kycStatus === 'Verified' ? (
                          <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-semibold tracking-wide whitespace-nowrap bg-emerald-50 text-emerald-800 border border-emerald-200/90">
                            <ShieldCheck size={12} strokeWidth={2.2} className="text-emerald-600 shrink-0" />
                            <span>Verified</span>
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-semibold tracking-wide whitespace-nowrap bg-amber-50 text-amber-800 border border-amber-200/90">
                            <AlertCircle size={12} strokeWidth={2.2} className="text-amber-600 shrink-0" />
                            <span>Pending</span>
                          </span>
                        )}
                      </td>

                      {/* Actions */}
                      <td
                        className="px-3.5 py-3.5 text-center whitespace-nowrap"
                        onClick={(e) => e.stopPropagation()}
                      >
                        <div className="flex items-center justify-center gap-1.5">
                          <button
                            onClick={() => setSelectedInvestor(inv)}
                            className="px-2.5 py-1.5 rounded-lg bg-[#FAF7F0] hover:bg-[#F3EAD3] text-[#8C6808] border border-[#D4AF37]/40 text-[11.5px] font-semibold transition-colors inline-flex items-center gap-1 shadow-sm whitespace-nowrap cursor-pointer"
                          >
                            <Eye size={12} /> View 360°
                          </button>
                          <button
                            onClick={() => setViewingInvestorBond(inv)}
                            className="px-2.5 py-1.5 rounded-lg bg-[#0B1F3A] hover:bg-[#1E3A8A] text-white border border-[#D4AF37]/40 text-[11.5px] font-semibold transition-colors inline-flex items-center gap-1 shadow-sm whitespace-nowrap cursor-pointer"
                            title="Print & Download Official Investor Bond Certificate"
                          >
                            <Award size={12} className="text-[#D4AF37]" /> Bond
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })
              ) : (
                <tr>
                  <td colSpan={12} className="py-12 text-center text-[#64748B]">
                    <Users size={32} className="mx-auto mb-2 text-[#CBD5E1]" />
                    <p className="font-semibold text-sm">No investors found matching the search criteria.</p>
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>

        {/* Summary Footer */}
        <div className="p-4 bg-[#FAF7F0] border-t border-[#E2E8F0] flex flex-wrap items-center justify-between text-xs text-[#64748B] gap-4">
          <div className="flex items-center gap-2">
            <span>
              Total Investors Shown:{' '}
              <strong className="font-manrope font-bold text-[13px] text-[#0B1F3A] tabular-nums">
                {filteredInvestors.length}
              </strong>
            </span>
          </div>
          <div className="flex items-center gap-6">
            <span>
              Total Capital Deployed:{' '}
              <strong className="font-manrope font-bold text-[13px] text-[#0B1F3A] tabular-nums">
                {formatINR(totalCapitalShown)}
              </strong>
            </span>
            <span>
              Total Monthly Commitment:{' '}
              <strong className="font-manrope font-bold text-[13px] text-[#1E40AF] tabular-nums">
                {formatINR(totalMonthlyShown)}
              </strong>
            </span>
          </div>
        </div>
      </div>

      {/* 360° Drawer */}
      {selectedInvestor && (
        <Investor360Drawer
          investor={selectedInvestor}
          fds={[]}
          mode="investor"
          onClose={() => setSelectedInvestor(null)}
          onViewInvestorBond={(inv) => setViewingInvestorBond(inv)}
          onUpdateInvestor={(updated) => {
            setSelectedInvestor(updated);
            setInvestors((prev) => prev.map((i) => (i.id === updated.id ? updated : i)));
          }}
        />
      )}

      {/* Register Modal */}
      {isRegisterOpen && (
        <InvestorRegistrationModal
          onClose={handleRegisterClose}
          onSuccess={handleRegisterSuccess}
        />
      )}

      {/* Official Investor Bond Certificate Modal */}
      {viewingInvestorBond && (
        <InvestorBondCertificateModal
          investor={viewingInvestorBond}
          onClose={() => setViewingInvestorBond(null)}
        />
      )}
    </div>
  );
};

export default InvestorListPage;
