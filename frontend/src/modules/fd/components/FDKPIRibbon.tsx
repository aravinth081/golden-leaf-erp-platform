// ──────────────────────────────────────────────────
// Golden Leaf Finance — Top-Level FD & Investor KPI Ribbon
// 3-Second Visual Clarity (Admin & Branch Manager View)
// ──────────────────────────────────────────────────

import React from 'react';
import { IndianRupee, ShieldCheck, CalendarCheck, AlertTriangle } from 'lucide-react';
import { formatINR } from '../../../utils/fdCalculations';
import { useAuthStore } from '../../../store';

interface FDKPIRibbonProps {
  metrics: {
    totalCorpus: number;
    activeBondsCount: number;
    monthlyPayoutCommitment: number;
    maturingCount: number;
    pendingCount?: number;
    lienCount?: number;
  };
  onCardClick?: (type: 'all' | 'active' | 'payouts' | 'maturing') => void;
}

export const FDKPIRibbon: React.FC<FDKPIRibbonProps> = ({ metrics, onCardClick }) => {
  const user = useAuthStore((s) => s.user);
  const role = user?.customClaims?.role || 'admin';
  const isAdmin = role === 'admin' || role === 'area_manager';

  return (
    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
      {/* TOTAL FD CORPUS */}
      <div
        onClick={() => onCardClick?.('all')}
        className="bg-white rounded-2xl border border-slate-200/90 hover:border-slate-300 shadow-2xs hover:shadow-sm p-4 sm:p-5 flex flex-col justify-between transition-all cursor-pointer"
      >
        <div className="flex items-center justify-between gap-2">
          <span className="text-[11px] font-bold text-slate-500 uppercase tracking-wider whitespace-nowrap">
            Total FD Corpus
          </span>
          <div className="w-9 h-9 rounded-xl bg-amber-50 border border-amber-200/70 flex items-center justify-center text-[#996515] shrink-0">
            <IndianRupee size={16} />
          </div>
        </div>
        <div className="text-2xl font-manrope font-extrabold tracking-tight text-[#0B1F3A] tabular-nums mt-2">
          {formatINR(metrics.totalCorpus)}
        </div>
        <div className="mt-2 flex items-center justify-between gap-2 text-[11px]">
          <span className="text-slate-500 font-medium truncate">Active &amp; Cumulative Pool</span>
          <span className="font-semibold bg-[#FAF7EE] text-[#8C6808] border border-[#E6D5A7] px-2 py-0.5 rounded-md text-[10px] whitespace-nowrap">
            {isAdmin ? 'Company-Wide' : 'Own Branch'}
          </span>
        </div>
      </div>

      {/* ACTIVE FD BONDS */}
      <div
        onClick={() => onCardClick?.('active')}
        className="bg-white rounded-2xl border border-slate-200/90 hover:border-slate-300 shadow-2xs hover:shadow-sm p-4 sm:p-5 flex flex-col justify-between transition-all cursor-pointer"
      >
        <div className="flex items-center justify-between gap-2">
          <span className="text-[11px] font-bold text-slate-500 uppercase tracking-wider whitespace-nowrap">
            Active FD Bonds
          </span>
          <div className="w-9 h-9 rounded-xl bg-emerald-50 border border-emerald-200/70 flex items-center justify-center text-emerald-700 shrink-0">
            <ShieldCheck size={16} />
          </div>
        </div>
        <div className="text-2xl font-manrope font-extrabold tracking-tight text-[#0B1F3A] tabular-nums mt-2">
          {metrics.activeBondsCount}
          <span className="text-xs font-sans font-semibold text-slate-500 ml-1.5">Active Bonds</span>
        </div>
        <div className="mt-2 flex items-center justify-between gap-2 text-[11px]">
          <span className="text-slate-500 font-medium truncate">Issued Deposit Certificates</span>
          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-semibold bg-emerald-50 text-emerald-700 border border-emerald-200/80 whitespace-nowrap">
            <span className="w-1.5 h-1.5 rounded-full bg-emerald-600" />
            Verified
          </span>
        </div>
      </div>

      {/* THIS MONTH PAYOUT */}
      <div
        onClick={() => onCardClick?.('payouts')}
        className="bg-white rounded-2xl border border-slate-200/90 hover:border-slate-300 shadow-2xs hover:shadow-sm p-4 sm:p-5 flex flex-col justify-between transition-all cursor-pointer"
      >
        <div className="flex items-center justify-between gap-2">
          <span className="text-[11px] font-bold text-slate-500 uppercase tracking-wider whitespace-nowrap">
            This Month Payout
          </span>
          <div className="w-9 h-9 rounded-xl bg-slate-100 border border-slate-200 flex items-center justify-center text-[#0B1F3A] shrink-0">
            <CalendarCheck size={16} />
          </div>
        </div>
        <div className="text-2xl font-manrope font-extrabold tracking-tight text-[#0B1F3A] tabular-nums mt-2">
          {formatINR(metrics.monthlyPayoutCommitment)}
        </div>
        <div className="mt-2 flex items-center justify-between gap-2 text-[11px]">
          <span className="text-slate-500 font-medium truncate">1st &amp; 5th Payout Queue</span>
          <span className="text-[10px] font-semibold text-[#1E40AF] bg-blue-50 border border-blue-200/80 px-2 py-0.5 rounded-md whitespace-nowrap">
            NEFT / IMPS
          </span>
        </div>
      </div>

      {/* MATURING IN 30 DAYS */}
      <div
        onClick={() => onCardClick?.('maturing')}
        className="bg-white rounded-2xl border border-slate-200/90 hover:border-slate-300 shadow-2xs hover:shadow-sm p-4 sm:p-5 flex flex-col justify-between transition-all cursor-pointer"
      >
        <div className="flex items-center justify-between gap-2">
          <span className="text-[11px] font-bold text-slate-500 uppercase tracking-wider whitespace-nowrap">
            Maturing in 30 Days
          </span>
          <div className="w-9 h-9 rounded-xl bg-amber-50 border border-amber-200/70 flex items-center justify-center text-amber-700 shrink-0">
            <AlertTriangle size={16} />
          </div>
        </div>
        <div className="text-2xl font-manrope font-extrabold tracking-tight text-[#0B1F3A] tabular-nums mt-2">
          {metrics.maturingCount}
          <span className="text-xs font-sans font-semibold text-slate-500 ml-1.5">Maturing Soon</span>
        </div>
        <div className="mt-2 flex items-center justify-between gap-2 text-[11px]">
          <span className="text-slate-500 font-medium truncate">Upcoming Renewals</span>
          {metrics.maturingCount > 0 ? (
            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-semibold bg-amber-50 text-amber-800 border border-amber-200/90 whitespace-nowrap">
              <span className="w-1.5 h-1.5 rounded-full bg-amber-600" />
              Renewal Alert
            </span>
          ) : (
            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-semibold bg-slate-100 text-slate-600 border border-slate-200/80 whitespace-nowrap">
              <span className="w-1.5 h-1.5 rounded-full bg-slate-400" />
              All Clear
            </span>
          )}
        </div>
      </div>
    </div>
  );
};
