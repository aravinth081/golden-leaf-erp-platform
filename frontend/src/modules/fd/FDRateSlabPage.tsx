// ──────────────────────────────────────────────────
// Golden Leaf Finance — Interest Rate Slab Configuration
// Admin Rate Slab Matrix & Regulatory Certificate Title Toggle (Section 2 & 6)
// ──────────────────────────────────────────────────

import React, { useState, useEffect, useRef, useMemo } from 'react';
import {
  Edit2,
  Check,
  FileText,
  Percent,
  Save,
  X,
  RotateCcw,
  ShieldCheck,
  TrendingUp,
  UserCheck,
  Briefcase,
  RefreshCw,
  IndianRupee,
  Award,
  Layers,
} from 'lucide-react';
import {
  getRateSlabs,
  updateRateSlabs,
  getBoosterRates,
  updateBoosterRates,
  resetBoosterRates,
  syncBoosterRatesFromCloud,
  getCertificateTitleSetting,
  setCertificateTitleSetting,
} from '../../services/fdService';
import type { FDRateSlab, FDBoosterRates, CertificateTitleOption } from '../../types/fd.types';
import { DEFAULT_BOOSTER_RATES, formatINR } from '../../utils/fdCalculations';
import { PageHeader } from '../../components/ui';
import { useAuthStore } from '../../store';

type BoosterKey = 'seniorCitizen' | 'staff' | 'renewal' | 'bulkDeposit';

function formatBulkThreshold(amount: number): string {
  if (amount > 0 && amount % 100000 === 0) {
    const lakhs = amount / 100000;
    return `₹${lakhs} ${lakhs === 1 ? 'Lakh' : 'Lakhs'}`;
  }
  return formatINR(amount);
}

const BOOSTER_CARDS: Array<{
  key: BoosterKey;
  title: string;
  getDescription: (boosters: FDBoosterRates) => string;
  icon: React.FC<{ size?: number; className?: string }>;
  iconClass: string;
  rateClass: string;
}> = [
  {
    key: 'seniorCitizen',
    title: 'Senior Citizen Booster',
    getDescription: () => 'Auto-detected when age is 60+ from DOB',
    icon: UserCheck,
    iconClass: 'bg-emerald-50 text-emerald-700 border-emerald-200/80',
    rateClass: 'text-emerald-700',
  },
  {
    key: 'staff',
    title: 'Staff / Employee Booster',
    getDescription: () => 'Applicable to registered employees',
    icon: Briefcase,
    iconClass: 'bg-slate-100 text-[#0B1F3A] border-slate-200',
    rateClass: 'text-[#0B1F3A]',
  },
  {
    key: 'renewal',
    title: 'Renewal Loyalty Bonus',
    getDescription: () => 'Applied on 1-click renewal rollover',
    icon: RefreshCw,
    iconClass: 'bg-[#FAF8F3] text-[#9A7209] border-[#E6D5A7]',
    rateClass: 'text-[#8C6808]',
  },
  {
    key: 'bulkDeposit',
    title: 'High-Value Bulk Deposit',
    getDescription: (b) => `Deposits of ${formatBulkThreshold(b.bulkDepositThreshold)} and above`,
    icon: IndianRupee,
    iconClass: 'bg-amber-50 text-amber-700 border-amber-200/80',
    rateClass: 'text-amber-800',
  },
];

export const FDRateSlabPage: React.FC = () => {
  const [slabs, setSlabs] = useState<FDRateSlab[]>(getRateSlabs());
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editRate, setEditRate] = useState<string>('');
  const [boosters, setBoosters] = useState<FDBoosterRates>(() => getBoosterRates());
  const [editingBooster, setEditingBooster] = useState<BoosterKey | null>(null);
  const editingBoosterRef = useRef<BoosterKey | null>(null);
  editingBoosterRef.current = editingBooster;
  const [editBoosterValue, setEditBoosterValue] = useState<string>('');
  const [editBulkThreshold, setEditBulkThreshold] = useState<string>('');
  const [boosterError, setBoosterError] = useState<string | null>(null);
  const [certTitle, setCertTitle] = useState<CertificateTitleOption>(getCertificateTitleSetting());
  const [savedSuccess, setSavedSuccess] = useState(false);
  const [savedMessage, setSavedMessage] = useState('');

  const user = useAuthStore((s) => s.user);
  const role = user?.customClaims?.role || 'admin';
  const isAdmin = role === 'admin' || role === 'area_manager';

  useEffect(() => {
    let active = true;
    syncBoosterRatesFromCloud().then((remote) => {
      if (active && editingBoosterRef.current === null) {
        setBoosters(remote);
      }
    });
    return () => {
      active = false;
    };
  }, []);

  const maxBaseRate = useMemo(
    () => (slabs.length > 0 ? Math.max(...slabs.map((s) => Number(s.baseRate) || 0)) : 0),
    [slabs]
  );

  const maxStackableBooster = useMemo(
    () =>
      Number(
        (
          boosters.seniorCitizen +
          boosters.staff +
          boosters.renewal +
          boosters.bulkDeposit
        ).toFixed(2)
      ),
    [boosters]
  );

  const peakEffectiveRate = Number((maxBaseRate + maxStackableBooster).toFixed(2));

  if (!isAdmin) {
    return (
      <div className="py-20 text-center text-sm font-semibold text-[#64748B]">
        Rate Slab and Certificate Settings are restricted to Administrator role.
      </div>
    );
  }

  const showSuccessBanner = (message: string) => {
    setSavedMessage(message);
    setSavedSuccess(true);
    setTimeout(() => setSavedSuccess(false), 2500);
  };

  const handleStartEdit = (slab: FDRateSlab) => {
    setEditingId(slab.id);
    setEditRate(String(slab.baseRate));
  };

  const handleSaveEdit = (id: string) => {
    const parsedRate = parseFloat(editRate);
    const updated = slabs.map((s) => (s.id === id ? { ...s, baseRate: Number.isFinite(parsedRate) ? parsedRate : s.baseRate } : s));
    setSlabs(updated);
    updateRateSlabs(updated);
    setEditingId(null);
    showSuccessBanner('Settings successfully saved and synchronized across all branches.');
  };

  const handleCancelEdit = () => {
    setEditingId(null);
  };

  const isCustomized =
    boosters.seniorCitizen !== DEFAULT_BOOSTER_RATES.seniorCitizen ||
    boosters.staff !== DEFAULT_BOOSTER_RATES.staff ||
    boosters.renewal !== DEFAULT_BOOSTER_RATES.renewal ||
    boosters.bulkDeposit !== DEFAULT_BOOSTER_RATES.bulkDeposit ||
    boosters.bulkDepositThreshold !== DEFAULT_BOOSTER_RATES.bulkDepositThreshold;

  const handleStartBoosterEdit = (key: BoosterKey) => {
    setEditingBooster(key);
    setEditBoosterValue(boosters[key].toFixed(2));
    if (key === 'bulkDeposit') {
      setEditBulkThreshold(String(boosters.bulkDepositThreshold));
    }
    setBoosterError(null);
  };

  const handleCancelBoosterEdit = () => {
    setEditingBooster(null);
    setBoosterError(null);
  };

  const handleSaveBoosterEdit = (key: BoosterKey, label: string) => {
    const rate = Number(editBoosterValue);
    if (editBoosterValue.trim() === '' || !Number.isFinite(rate) || rate < 0 || rate > 10) {
      setBoosterError('Enter a valid interest booster between 0.00% and 10.00% p.a.');
      return;
    }

    if (key === 'bulkDeposit') {
      const threshold = Number(editBulkThreshold);
      if (editBulkThreshold.trim() === '' || !Number.isFinite(threshold) || threshold < 10000) {
        setBoosterError('Minimum bulk deposit threshold must be at least ₹10,000.');
        return;
      }
      const saved = updateBoosterRates({ bulkDeposit: rate, bulkDepositThreshold: threshold });
      setBoosters(saved);
      setEditingBooster(null);
      setBoosterError(null);
      showSuccessBanner(
        `${label} updated to +${saved.bulkDeposit.toFixed(2)}% p.a. (${formatBulkThreshold(
          saved.bulkDepositThreshold
        )}+) and synchronized across all branches.`
      );
      return;
    }

    const saved = updateBoosterRates({ [key]: rate });
    setBoosters(saved);
    setEditingBooster(null);
    setBoosterError(null);
    showSuccessBanner(
      `${label} updated to +${saved[key].toFixed(2)}% p.a. and synchronized across all branches.`
    );
  };

  const handleResetBoosters = () => {
    const restored = resetBoosterRates();
    setBoosters(restored);
    setEditingBooster(null);
    setBoosterError(null);
    showSuccessBanner('Category booster rules reset to system defaults.');
  };

  const handleTitleChange = (newTitle: CertificateTitleOption) => {
    setCertTitle(newTitle);
    setCertificateTitleSetting(newTitle);
    showSuccessBanner('Settings successfully saved and synchronized across all branches.');
  };

  return (
    <div className="w-full min-w-0 max-w-full flex flex-col gap-6 pb-12 font-sans text-[#0B1F3A] animate-fade-in">
      {/* Executive Page Header */}
      <PageHeader
        title="FD Rate Slab & Certificate Settings"
        badge="Admin Rate Lock"
        badgePosition="inline"
        subtitle="Central rate slab matrix preventing unauthorized manual rate overrides by branch staff"
        breadcrumbs={[
          { label: 'Admin', href: '/dashboard' },
          { label: 'Fixed Deposits', href: '/fd' },
          { label: 'Rate Slab & Certificate Settings' },
        ]}
        className="mb-0"
        actions={
          <div className="flex items-center gap-2 flex-wrap">
            {isCustomized && (
              <button
                type="button"
                onClick={handleResetBoosters}
                className="h-9 px-3.5 rounded-xl bg-white hover:bg-slate-50 border border-slate-200 hover:border-slate-300 text-[#0B1F3A] text-xs font-bold inline-flex items-center gap-1.5 transition-colors cursor-pointer shadow-2xs whitespace-nowrap"
              >
                <RotateCcw size={13} className="text-[#8A6A16]" />
                <span>Reset Boosters</span>
              </button>
            )}
            <span className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-emerald-50 border border-emerald-200/80 text-emerald-800 text-xs font-bold whitespace-nowrap shadow-2xs">
              <ShieldCheck size={14} className="text-emerald-600 shrink-0" />
              <span>Admin Rate Lock Active</span>
            </span>
          </div>
        }
      />

      {savedSuccess && (
        <div className="px-4 py-3 bg-emerald-50 border border-emerald-200 rounded-2xl text-xs font-semibold text-emerald-800 flex items-center gap-2 animate-fade-in shadow-2xs">
          <Check size={16} className="text-emerald-600 shrink-0" />
          <span>{savedMessage || 'Settings successfully saved and synchronized across all branches.'}</span>
        </div>
      )}

      {/* ── EXECUTIVE 4-CARD KPI SUMMARY STRIP ── */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        {/* Card 1: Active Tenure Slabs */}
        <div className="bg-white rounded-2xl border border-slate-200/90 hover:border-slate-300 p-4 sm:p-5 shadow-[0_2px_8px_rgba(11,31,58,0.04)] transition-all flex flex-col justify-between min-h-[132px]">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[11px] font-bold text-slate-500 uppercase tracking-wider leading-tight">
              Active Tenure Slabs
            </span>
            <div className="w-9 h-9 rounded-xl bg-slate-100 text-[#0B1F3A] border border-slate-200 flex items-center justify-center shrink-0">
              <Layers size={16} />
            </div>
          </div>
          <div className="my-2.5 flex items-baseline gap-1.5">
            <span className="text-2xl font-extrabold text-[#0B1F3A] font-manrope tabular-nums">
              {slabs.length}
            </span>
            <span className="text-xs font-semibold text-slate-500">Slabs</span>
          </div>
          <div className="pt-2.5 border-t border-slate-100 flex items-center gap-1.5 text-[11.5px] text-slate-500 font-medium truncate">
            <span className="w-1.5 h-1.5 rounded-full bg-[#0B1F3A] shrink-0" />
            <span className="truncate">Central base slab matrix locked</span>
          </div>
        </div>

        {/* Card 2: Peak Base Yield */}
        <div className="bg-white rounded-2xl border border-slate-200/90 hover:border-slate-300 p-4 sm:p-5 shadow-[0_2px_8px_rgba(11,31,58,0.04)] transition-all flex flex-col justify-between min-h-[132px]">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[11px] font-bold text-slate-500 uppercase tracking-wider leading-tight">
              Peak Base Yield
            </span>
            <div className="w-9 h-9 rounded-xl bg-emerald-50 text-emerald-700 border border-emerald-200/80 flex items-center justify-center shrink-0">
              <TrendingUp size={16} />
            </div>
          </div>
          <div className="my-2.5 flex items-baseline gap-1.5">
            <span className="text-2xl font-extrabold text-[#0B1F3A] font-manrope tabular-nums">
              {maxBaseRate.toFixed(2)}%
            </span>
            <span className="text-xs font-semibold text-slate-500">p.a.</span>
          </div>
          <div className="pt-2.5 border-t border-slate-100 flex items-center gap-1.5 text-[11.5px] text-slate-500 font-medium truncate">
            <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 shrink-0" />
            <span className="truncate">Highest authorized slab base rate</span>
          </div>
        </div>

        {/* Card 3: Stackable Boosters */}
        <div className="bg-white rounded-2xl border border-slate-200/90 hover:border-slate-300 p-4 sm:p-5 shadow-[0_2px_8px_rgba(11,31,58,0.04)] transition-all flex flex-col justify-between min-h-[132px]">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[11px] font-bold text-slate-500 uppercase tracking-wider leading-tight">
              Stackable Boosters
            </span>
            <div className="w-9 h-9 rounded-xl bg-[#FAF8F3] text-[#8A6A16] border border-[#E6D5A7] flex items-center justify-center shrink-0">
              <Percent size={16} />
            </div>
          </div>
          <div className="my-2.5 flex items-baseline gap-1.5">
            <span className="text-2xl font-extrabold text-[#0B1F3A] font-manrope tabular-nums">
              +{maxStackableBooster.toFixed(2)}%
            </span>
            <span className="text-xs font-semibold text-slate-500">p.a.</span>
          </div>
          <div className="pt-2.5 border-t border-slate-100 flex items-center gap-1.5 text-[11.5px] text-slate-500 font-medium truncate">
            <span className="w-1.5 h-1.5 rounded-full bg-[#D4AF37] shrink-0" />
            <span className="truncate font-manrope tabular-nums">
              Up to {peakEffectiveRate.toFixed(2)}% p.a. max stacked
            </span>
          </div>
        </div>

        {/* Card 4: Certificate Format */}
        <div className="bg-white rounded-2xl border border-slate-200/90 hover:border-slate-300 p-4 sm:p-5 shadow-[0_2px_8px_rgba(11,31,58,0.04)] transition-all flex flex-col justify-between min-h-[132px]">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[11px] font-bold text-slate-500 uppercase tracking-wider leading-tight">
              Certificate Format
            </span>
            <div className="w-9 h-9 rounded-xl bg-amber-50 text-amber-700 border border-amber-200/80 flex items-center justify-center shrink-0">
              <Award size={16} />
            </div>
          </div>
          <div className="my-2.5 min-w-0">
            <span
              className="text-base sm:text-lg font-extrabold text-[#0B1F3A] font-display block truncate"
              title={certTitle}
            >
              {certTitle}
            </span>
          </div>
          <div className="pt-2.5 border-t border-slate-100 flex items-center gap-1.5 text-[11.5px] text-slate-500 font-medium truncate">
            <span className="w-1.5 h-1.5 rounded-full bg-amber-500 shrink-0" />
            <span className="truncate">Active statutory bond heading</span>
          </div>
        </div>
      </div>

      {/* ── MASTER INTEREST RATE SLAB MATRIX ── */}
      <div className="bg-white rounded-2xl border border-slate-200/90 shadow-[0_2px_8px_rgba(11,31,58,0.04)] overflow-hidden">
        <div className="bg-gradient-to-r from-[#0B1F3A] via-[#102A4C] to-[#0B1F3A] px-5 sm:px-6 py-4 border-b border-[#D4AF37]/30 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <div className="min-w-0">
              <h2 className="text-xs sm:text-sm font-bold text-white tracking-wider uppercase font-sans">
                Master Interest Rate Slab by Tenure
              </h2>
              <p className="text-[11px] text-slate-300 font-medium mt-0.5 truncate">
                System auto-fetches these rates during booking so staff cannot alter authorized base rates.
              </p>
            </div>
          </div>

          <span className="inline-flex items-center px-3 py-1 rounded-full bg-white/10 border border-[#D4AF37]/35 text-[11px] font-manrope font-bold text-[#F5D061] tabular-nums whitespace-nowrap">
            {slabs.length} Slabs · Peak {maxBaseRate.toFixed(2)}% p.a.
          </span>
        </div>

        <div className="overflow-x-auto w-full custom-scrollbar">
          <table className="w-full text-left text-xs border-collapse min-w-[780px]">
            <thead>
              <tr className="bg-[#FAF8F3] border-b border-[#E6D5A7]/70 text-[10.5px] font-bold text-[#0B1F3A]/75 uppercase tracking-wider whitespace-nowrap select-none">
                <th className="px-6 py-3.5 text-left">Tenure Bracket</th>
                <th className="px-4 py-3.5 text-left">Scheme Tier</th>
                <th className="px-4 py-3.5 text-left">Tenure Range (Days)</th>
                <th className="px-4 py-3.5 text-right">Base Interest Rate</th>
                <th className="px-4 py-3.5 text-right">Senior Citizen Rate</th>
                <th className="px-6 py-3.5 text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {slabs.map((slab, idx) => {
                const isFlagship = slab.label.toLowerCase().includes('flagship');
                const seniorEffectiveRate =
                  (Number(slab.baseRate) || 0) + (Number(boosters.seniorCitizen) || 0);
                return (
                  <tr
                    key={slab.id}
                    className={`hover:bg-[#FAF8F3]/75 transition-colors align-middle ${
                      idx % 2 === 1 ? 'bg-slate-50/35' : 'bg-white'
                    }`}
                  >
                    <td className="px-6 py-4 font-display font-semibold text-[13px] text-[#0B1F3A] whitespace-nowrap">
                      {slab.label}
                    </td>

                    <td className="px-4 py-4 whitespace-nowrap">
                      {isFlagship ? (
                        <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-[10.5px] font-bold bg-[#FAF8F3] text-[#8C6808] border border-[#E6D5A7]">
                          Flagship Scheme
                        </span>
                      ) : (
                        <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-[10.5px] font-semibold bg-slate-100 text-slate-600 border border-slate-200/80">
                          Standard Slab
                        </span>
                      )}
                    </td>

                    <td className="px-4 py-4 font-manrope font-semibold text-[12.5px] text-slate-600 tabular-nums whitespace-nowrap">
                      {slab.minDays} –{' '}
                      {slab.maxDays === 99999 ? (
                        <span className="inline-flex items-center px-2 py-0.5 rounded-md bg-slate-100 text-slate-700 text-[11px] font-semibold border border-slate-200/70">
                          No Limit
                        </span>
                      ) : (
                        `${slab.maxDays} Days`
                      )}
                    </td>

                    <td className="px-4 py-4 text-right whitespace-nowrap">
                      {editingId === slab.id ? (
                        <input
                          type="number"
                          step="0.05"
                          min="1"
                          max="20"
                          autoFocus
                          value={editRate}
                          onChange={(e) => setEditRate(e.target.value)}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter') handleSaveEdit(slab.id);
                            if (e.key === 'Escape') handleCancelEdit();
                          }}
                          className="w-24 px-2.5 py-1 border border-[#D4AF37] rounded-lg text-right font-manrope font-bold text-[13px] text-[#0B1F3A] tabular-nums outline-none focus:ring-2 focus:ring-[#D4AF37]/25 bg-white"
                        />
                      ) : (
                        <span>
                          <span className="font-manrope font-extrabold text-[13.5px] text-emerald-700 tabular-nums">
                            {slab.baseRate.toFixed(2)}%
                          </span>{' '}
                          <span className="text-[11px] font-medium text-slate-500">p.a.</span>
                        </span>
                      )}
                    </td>

                    <td className="px-4 py-4 text-right whitespace-nowrap">
                      <span>
                        <span className="font-manrope font-bold text-[13px] text-[#8A6A16] tabular-nums">
                          {seniorEffectiveRate.toFixed(2)}%
                        </span>{' '}
                        <span className="text-[11px] font-medium text-slate-500">p.a.</span>
                      </span>
                    </td>

                    <td className="px-6 py-4 text-right whitespace-nowrap">
                      {editingId === slab.id ? (
                        <div className="inline-flex items-center justify-end gap-1.5">
                          <button
                            type="button"
                            onClick={() => handleSaveEdit(slab.id)}
                            className="px-2.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-[11.5px] font-semibold transition-colors inline-flex items-center gap-1 cursor-pointer active:scale-[0.98]"
                          >
                            <Save size={12} /> Save
                          </button>
                          <button
                            type="button"
                            onClick={handleCancelEdit}
                            className="px-2.5 py-1.5 rounded-lg bg-white hover:bg-slate-50 text-slate-600 border border-slate-200/90 text-[11.5px] font-semibold transition-colors inline-flex items-center gap-1 cursor-pointer"
                          >
                            <X size={12} /> Cancel
                          </button>
                        </div>
                      ) : (
                        <button
                          type="button"
                          onClick={() => handleStartEdit(slab)}
                          className="px-3 py-1.5 rounded-lg bg-white hover:bg-[#FAF8F3] text-[#0B1F3A] hover:text-[#8C6808] border border-slate-200/90 hover:border-[#D4AF37]/70 text-[11.5px] font-semibold inline-flex items-center gap-1 transition-colors cursor-pointer active:scale-[0.98] shadow-2xs"
                        >
                          <Edit2 size={12} /> Edit
                        </button>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>

      {/* ── CATEGORY BOOSTER RULES ── */}
      <div className="bg-white rounded-2xl border border-slate-200/90 shadow-[0_2px_8px_rgba(11,31,58,0.04)] overflow-hidden">
        <div className="bg-[#FAF8F3] border-b border-[#E6D5A7]/70 px-5 sm:px-6 py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-[#0B1F3A] text-[#D4AF37] flex items-center justify-center shrink-0">
              <Percent size={16} />
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-2 flex-wrap">
                <h3 className="font-display font-bold text-sm text-[#0B1F3A]">
                  Category Booster Rules
                </h3>
                <span className="px-2.5 py-0.5 rounded-full text-[10px] font-bold bg-white text-slate-600 border border-[#E6D5A7]">
                  Admin Configurable
                </span>
              </div>
              <p className="text-xs text-slate-500 mt-0.5">
                Automatically stacked on top of the base slab rate during FD booking and renewal.
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 flex-wrap self-start sm:self-auto">
            <span className="inline-flex items-center px-3 py-1 rounded-full bg-white border border-[#E6D5A7] text-[11px] font-manrope font-bold text-[#8A6A16] tabular-nums whitespace-nowrap">
              Total Stacked: +{maxStackableBooster.toFixed(2)}% p.a.
            </span>
            {isCustomized && (
              <button
                type="button"
                onClick={handleResetBoosters}
                className="px-3 py-1.5 rounded-xl bg-white hover:bg-slate-50 text-[#0B1F3A] border border-slate-200/90 text-xs font-bold inline-flex items-center gap-1.5 transition-colors cursor-pointer shadow-2xs whitespace-nowrap"
              >
                <RotateCcw size={13} className="text-[#8A6A16]" /> Reset Defaults
              </button>
            )}
          </div>
        </div>

        <div className="p-5 sm:p-6 space-y-4">
          {boosterError && (
            <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs font-semibold">
              {boosterError}
            </div>
          )}

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
            {BOOSTER_CARDS.map((card) => {
              const Icon = card.icon;
              const isEditing = editingBooster === card.key;
              const currentRate = boosters[card.key];
              return (
                <div
                  key={card.key}
                  className="bg-white rounded-2xl border border-slate-200/90 p-4 sm:p-5 shadow-2xs hover:border-slate-300 transition-all"
                >
                  {!isEditing ? (
                    <div className="flex items-center justify-between gap-3">
                      <div className="flex items-start gap-3 min-w-0">
                        <div className={`w-10 h-10 rounded-xl border flex items-center justify-center shrink-0 ${card.iconClass}`}>
                          <Icon size={17} />
                        </div>
                        <div className="min-w-0">
                          <p className="font-display font-semibold text-[13.5px] text-[#0B1F3A] truncate">
                            {card.title}
                          </p>
                          <p className="text-[11.5px] text-slate-500 mt-0.5">
                            {card.getDescription(boosters)}
                          </p>
                        </div>
                      </div>
                      <div className="flex items-center gap-2.5 shrink-0">
                        {currentRate > 0 ? (
                          <span className="whitespace-nowrap">
                            <span className={`font-manrope font-extrabold text-sm tabular-nums ${card.rateClass}`}>
                              +{currentRate.toFixed(2)}%
                            </span>{' '}
                            <span className="text-[11px] font-medium text-slate-500">p.a.</span>
                          </span>
                        ) : (
                          <span className="font-manrope font-semibold text-xs text-slate-400 tabular-nums whitespace-nowrap">
                            0.00% (Off)
                          </span>
                        )}
                        <button
                          type="button"
                          onClick={() => handleStartBoosterEdit(card.key)}
                          aria-label={`Edit ${card.title}`}
                          className="px-2.5 py-1.5 rounded-lg bg-slate-50 hover:bg-[#FAF8F3] text-[#0B1F3A] hover:text-[#8C6808] border border-slate-200/90 hover:border-[#D4AF37]/60 text-[11px] font-semibold inline-flex items-center gap-1 transition-colors cursor-pointer active:scale-[0.98]"
                        >
                          <Edit2 size={11} /> Edit
                        </button>
                      </div>
                    </div>
                  ) : (
                    <div className="space-y-3">
                      <div className="flex items-start justify-between gap-2">
                        <div className="flex items-start gap-2.5 min-w-0">
                          <div className={`w-8 h-8 rounded-lg border flex items-center justify-center shrink-0 ${card.iconClass}`}>
                            <Icon size={15} />
                          </div>
                          <div className="min-w-0">
                            <p className="font-display font-semibold text-[13px] text-[#0B1F3A]">{card.title}</p>
                            <p className="text-[11px] text-slate-500 mt-0.5">
                              {card.getDescription(boosters)}
                            </p>
                          </div>
                        </div>
                        <div className="flex items-center gap-1.5 shrink-0">
                          <button
                            type="button"
                            onClick={() => handleSaveBoosterEdit(card.key, card.title)}
                            className="px-2.5 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-[11px] font-semibold inline-flex items-center gap-1 transition-colors cursor-pointer active:scale-[0.98]"
                          >
                            <Save size={11} /> Save
                          </button>
                          <button
                            type="button"
                            onClick={handleCancelBoosterEdit}
                            className="px-2 py-1 rounded-lg bg-white hover:bg-slate-50 text-slate-600 border border-slate-200/90 text-[11px] font-semibold inline-flex items-center gap-1 transition-colors cursor-pointer"
                          >
                            <X size={11} /> Cancel
                          </button>
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center gap-3 pt-1">
                        <label className="flex items-center gap-2">
                          <span className="text-[11px] font-semibold text-slate-600">Rate</span>
                          <div className="bg-white border border-[#D4AF37] rounded-xl px-2.5 py-1 flex items-center gap-1 shadow-2xs focus-within:ring-2 focus-within:ring-[#D4AF37]/20">
                            <span className="font-manrope font-bold text-slate-500">+</span>
                            <input
                              type="number"
                              step="0.05"
                              min="0"
                              max="10"
                              autoFocus
                              value={editBoosterValue}
                              onChange={(e) => setEditBoosterValue(e.target.value)}
                              onKeyDown={(e) => {
                                if (e.key === 'Enter') handleSaveBoosterEdit(card.key, card.title);
                                if (e.key === 'Escape') handleCancelBoosterEdit();
                              }}
                              className="w-16 text-right font-manrope font-bold text-xs text-[#0B1F3A] tabular-nums outline-none bg-transparent"
                            />
                            <span className="font-manrope text-[11px] text-slate-500">% p.a.</span>
                          </div>
                        </label>

                        {card.key === 'bulkDeposit' && (
                          <label className="flex items-center gap-2">
                            <span className="text-[11px] font-semibold text-slate-600">Min. Deposit</span>
                            <div className="bg-white border border-[#D4AF37] rounded-xl px-2.5 py-1 flex items-center gap-1 shadow-2xs focus-within:ring-2 focus-within:ring-[#D4AF37]/20">
                              <span className="font-manrope font-bold text-slate-500">₹</span>
                              <input
                                type="number"
                                step="50000"
                                min="10000"
                                value={editBulkThreshold}
                                onChange={(e) => setEditBulkThreshold(e.target.value)}
                                onKeyDown={(e) => {
                                  if (e.key === 'Enter') handleSaveBoosterEdit(card.key, card.title);
                                  if (e.key === 'Escape') handleCancelBoosterEdit();
                                }}
                                className="w-24 text-right font-manrope font-bold text-xs text-[#0B1F3A] tabular-nums outline-none bg-transparent"
                              />
                            </div>
                          </label>
                        )}
                      </div>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      </div>

      {/* ── REGULATORY CERTIFICATE TITLE TOGGLE ── */}
      <div className="bg-white rounded-2xl border border-slate-200/90 shadow-[0_2px_8px_rgba(11,31,58,0.04)] overflow-hidden">
        <div className="bg-[#FAF8F3] border-b border-[#E6D5A7]/70 px-5 sm:px-6 py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-[#0B1F3A] text-[#D4AF37] flex items-center justify-center shrink-0">
              <FileText size={16} />
            </div>
            <div className="min-w-0">
              <h3 className="font-display font-bold text-sm text-[#0B1F3A]">
                Regulatory Certificate Title
              </h3>
              <p className="text-xs text-slate-500 mt-0.5">
                Toggles the statutory heading printed on official deposit certificates without altering interest calculations.
              </p>
            </div>
          </div>

          <span className="self-start sm:self-auto inline-flex items-center px-3 py-1 rounded-full bg-white border border-[#E6D5A7] text-[11px] font-bold text-[#8A6A16] whitespace-nowrap">
            Active: {certTitle}
          </span>
        </div>

        <div className="p-5 sm:p-6">
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4 text-xs">
            {[
              'Fixed Deposit (FD) Bond',
              'Member Deposit Receipt',
              'Subordinated Debt / Investor Promissory Note',
            ].map((title) => {
              const isSelected = certTitle === title;
              return (
                <div
                  key={title}
                  onClick={() => handleTitleChange(title as CertificateTitleOption)}
                  className={`p-4 sm:p-5 rounded-2xl border transition-all cursor-pointer flex flex-col justify-between gap-3 ${
                    isSelected
                      ? 'border-[#D4AF37] bg-[#FAF8F3] ring-1 ring-[#D4AF37]/30 shadow-xs'
                      : 'border-slate-200/90 bg-white hover:border-slate-300 hover:bg-slate-50/50'
                  }`}
                >
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <span className="font-display font-semibold text-[13.5px] text-[#0B1F3A] block leading-snug">
                        {title}
                      </span>
                      <span className="text-[11.5px] text-slate-500 mt-1 block">
                        {title === 'Fixed Deposit (FD) Bond'
                          ? 'Standard Finance Company Deposit Bond'
                          : title === 'Member Deposit Receipt'
                          ? 'Nidhi / Society Statutory Receipt'
                          : 'Unsecured Promissory Note'}
                      </span>
                    </div>
                    <div
                      className={`w-4 h-4 mt-0.5 rounded-full border-2 flex items-center justify-center shrink-0 ${
                        isSelected ? 'border-[#D4AF37]' : 'border-slate-300'
                      }`}
                    >
                      {isSelected && <div className="w-2 h-2 rounded-full bg-[#D4AF37]" />}
                    </div>
                  </div>

                  {isSelected && (
                    <span className="self-start inline-flex items-center gap-1 px-2.5 py-0.5 rounded-md bg-white border border-[#E6D5A7] text-[10.5px] font-bold text-[#8C6808]">
                      <Check size={10} /> Selected
                    </span>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
};

export default FDRateSlabPage;
