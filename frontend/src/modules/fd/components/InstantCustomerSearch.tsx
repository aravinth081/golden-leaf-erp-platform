// ──────────────────────────────────────────────────
// Golden Leaf Finance — Instant Customer Search Engine
// Sub-Second Lookup (Mobile No. or Customer Name)
// ──────────────────────────────────────────────────

import React, { useState, useEffect, useRef } from 'react';
import { Search, ShieldCheck, PlusCircle, X, Phone, Building, UserPlus } from 'lucide-react';
import type { FDCustomer } from '../../../types/fd.types';
import { searchFDCustomersLocally } from '../../../services/fdService';
import { formatINR } from '../../../utils/fdCalculations';
import { useAuthStore, useUIStore } from '../../../store';
import { canSwitchAllBranches } from '../../../types';

interface InstantCustomerSearchProps {
  onSelectInvestor?: (investor: FDCustomer) => void;
  onBookNewFD?: (investor: FDCustomer) => void;
  placeholder?: string;
}

export const InstantCustomerSearch: React.FC<InstantCustomerSearchProps> = ({
  onSelectInvestor,
  onBookNewFD,
  placeholder,
}) => {
  const [query, setQuery] = useState('');
  const [results, setResults] = useState<FDCustomer[]>([]);
  const [isOpen, setIsOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);

  const user = useAuthStore((s) => s.user);
  const selectedBranchId = useUIStore((s) => s.selectedBranchId);
  const role = user?.customClaims?.role || 'admin';
  const branchId = canSwitchAllBranches(role)
    ? selectedBranchId || user?.customClaims?.branchId || undefined
    : user?.customClaims?.branchId;
  const isAdmin = role === 'admin' || role === 'area_manager';

  // Debounced search to prevent render thrashing & localStorage JSON parsing on every keystroke
  useEffect(() => {
    const q = query.trim();
    if (q.length < 2) {
      setResults([]);
      setIsOpen(false);
      return;
    }

    const timer = setTimeout(() => {
      const matches = searchFDCustomersLocally(q, branchId);
      setResults(matches);
      setIsOpen(true);
    }, 180);

    return () => clearTimeout(timer);
  }, [query, branchId]);

  // Click outside listener
  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setIsOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  const handleSelect = (inv: FDCustomer) => {
    setIsOpen(false);
    onSelectInvestor?.(inv);
  };

  const handleBook = (e: React.MouseEvent, inv: FDCustomer) => {
    e.stopPropagation();
    setIsOpen(false);
    onBookNewFD?.(inv);
  };

  return (
    <div ref={containerRef} className="relative w-full z-30">
      {/* Search Input Bar */}
      <div className="relative flex items-center bg-white rounded-2xl border border-slate-200/90 shadow-2xs hover:border-slate-300 focus-within:border-[#D4AF37] focus-within:ring-2 focus-within:ring-[#D4AF37]/15 transition-all">
        <div className="pl-4 pr-2.5 text-[#9A7209] flex items-center justify-center">
          <Search size={17} />
        </div>
        <input
          type="text"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder={
            placeholder ||
            'Quick search depositor by 10-digit mobile number or customer name...'
          }
          className="w-full py-3 pr-10 text-[13px] font-medium text-[#0B1F3A] placeholder:text-slate-400 bg-transparent outline-none"
        />
        {query && (
          <button
            onClick={() => {
              setQuery('');
              setResults([]);
              setIsOpen(false);
            }}
            className="absolute right-3 p-1 rounded-full hover:bg-slate-100 text-slate-500 transition-colors cursor-pointer"
          >
            <X size={16} />
          </button>
        )}
      </div>

      {/* Instant Dropdown Preview */}
      {isOpen && (
        <div className="absolute top-full left-0 right-0 mt-2 bg-white rounded-2xl border border-slate-200/90 shadow-2xl overflow-hidden max-h-[460px] overflow-y-auto z-50">
          <div className="px-4 py-2.5 bg-[#FAF8F3] border-b border-slate-200/90 flex items-center justify-between text-xs">
            <span className="font-bold text-[#7A5A0B] uppercase tracking-wider flex items-center gap-1.5">
              <span className="w-2 h-2 rounded-full bg-emerald-500" />
              Live Match Preview ({results.length} found)
            </span>
            <span className="text-[11px] font-semibold text-slate-500">
              {isAdmin ? 'Company-Wide Directory' : 'Branch Records Isolated'}
            </span>
          </div>

          {results.length > 0 ? (
            <div className="divide-y divide-[#F1F5F9]">
              {results.map((inv) => (
                <div
                  key={inv.id}
                  onClick={() => handleSelect(inv)}
                  className="p-4 hover:bg-[#FFFDF7] transition-colors cursor-pointer flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 group"
                >
                  <div className="flex items-start gap-3">
                    <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-[#0B1F3A] to-[#1E3A8A] text-[#D4AF37] font-bold text-sm flex items-center justify-center flex-shrink-0 shadow-sm">
                      {inv.fullName.charAt(0)}
                    </div>
                    <div>
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="font-display font-semibold text-sm text-[#0B1F3A] group-hover:text-[#9A7209] transition-colors">
                          {inv.fullName}
                        </span>
                        <span className="px-2 py-0.5 rounded text-[10.5px] font-manrope font-bold bg-slate-100 text-slate-600 tabular-nums border border-slate-200/80">
                          {inv.customerId || String(inv.investorId || '').replace(/^GLF-INV-/i, 'GLF-CUST-')}
                        </span>
                        {inv.kycStatus === 'Verified' && (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-semibold bg-emerald-50 text-emerald-700 border border-emerald-200/80">
                            <ShieldCheck size={11} /> KYC Verified
                          </span>
                        )}
                      </div>
                      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 mt-1 text-xs text-slate-500">
                        <span className="flex items-center gap-1">
                          <Phone size={12} className="text-slate-400" />
                          <strong className="font-manrope font-semibold text-slate-700 tabular-nums">{inv.primaryMobile}</strong>
                        </span>
                        <span>·</span>
                        <span>
                          PAN: <strong className="font-manrope font-semibold text-slate-700 tabular-nums">{inv.pan}</strong>
                        </span>
                        <span>·</span>
                        <span className="flex items-center gap-1">
                          <Building size={12} className="text-slate-400" />
                          {inv.branchName}
                        </span>
                      </div>
                    </div>
                  </div>

                  {/* Portfolio & Actions */}
                  <div className="flex items-center gap-3 w-full sm:w-auto justify-between sm:justify-end pt-2 sm:pt-0 border-t sm:border-t-0 border-[#F1F5F9]">
                    <div className="text-left sm:text-right">
                      <div className="text-xs font-semibold text-[#0B1F3A]">
                        Active FDs:{' '}
                        <span className="font-manrope font-bold text-emerald-700 tabular-nums">
                          {inv.activeFDsCount}
                        </span>
                      </div>
                      <div className="text-[11px] font-manrope font-bold text-[#8C6808] tabular-nums">
                        {formatINR(inv.totalPrincipal)}
                      </div>
                    </div>

                    <div className="flex items-center gap-2">
                      <button
                        onClick={() => handleSelect(inv)}
                        className="px-2.5 py-1.5 rounded-lg text-xs font-semibold bg-slate-50 hover:bg-slate-100 text-slate-700 border border-slate-200 transition-colors whitespace-nowrap cursor-pointer"
                      >
                        View Portfolio
                      </button>
                      <button
                        onClick={(e) => handleBook(e, inv)}
                        className="px-3 py-1.5 rounded-lg text-xs font-bold bg-gradient-to-b from-[#E5C158] to-[#C9A227] hover:from-[#ECCB69] hover:to-[#D4AF37] text-[#0B1F3A] shadow-sm transition-all flex items-center gap-1 whitespace-nowrap cursor-pointer"
                      >
                        <PlusCircle size={13} />
                        Book New FD
                      </button>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          ) : (
            <div className="py-8 px-4 text-center">
              <p className="text-sm font-semibold text-slate-600">
                No customer matching "<span className="text-[#0B1F3A]">{query}</span>"
              </p>
              <p className="text-xs text-slate-400 mt-1 mb-3">
                No need to register in the investor section! Create customer directly in FD.
              </p>
              <button
                type="button"
                onClick={() => {
                  setIsOpen(false);
                  onBookNewFD?.({
                    id: 'new',
                    fullName: isNaN(Number(query)) ? query : '',
                    primaryMobile: !isNaN(Number(query)) ? query : '',
                  } as any);
                }}
                className="px-4 py-2 rounded-xl bg-gradient-to-b from-[#E5C158] to-[#C9A227] hover:from-[#ECCB69] hover:to-[#D4AF37] text-[#0B1F3A] font-bold text-xs shadow-sm transition-all inline-flex items-center gap-1.5 cursor-pointer"
              >
                <UserPlus size={14} /> Register New FD Customer
              </button>
            </div>
          )}
        </div>
      )}
    </div>
  );
};
