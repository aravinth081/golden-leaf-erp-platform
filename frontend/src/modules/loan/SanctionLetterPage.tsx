// ──────────────────────────────────────────────────
// Golden Leaf Finance — Sanction Letter & Agreement Center
// Production-Ready • SaaS-Level Enterprise Document Management
// ──────────────────────────────────────────────────

import React, { useState, useMemo, useEffect } from 'react';
import { useSearchParams } from 'react-router-dom';
import {
  FileText, Search, Building, User, ChevronRight, Home, ChevronDown, X
} from 'lucide-react';
import { SanctionLetterViewer } from './components/SanctionLetterViewer';
import { creditManagerService, matchBranchId } from '../../services/creditManagerService';
import { getStoredBranches } from '../../services/branchService';
import { getMonitoredLoans } from '../../services/monitoringDataService';
import { businessLoanService } from '../../services/businessLoanService';
import { goldLoanService } from '../../services/goldLoanService';
import { type SanctionLetterRecord } from '../../types/sanctionLetter.types';
import {
  mapBusinessLoanToSanctionRecord,
  mapCreditApplicantToSanctionRecord,
  mapGoldLoanToSanctionRecord,
  mapMonitoredLoanToSanctionRecord,
} from '../../utils/sanctionLetterMapper';
import { useAuthStore } from '../../store';
import { normalizeUserRole } from '../../types';

export const SanctionLetterPage: React.FC = () => {
  const [searchParams] = useSearchParams();
  const requestedLoanId = searchParams.get('loanId') || searchParams.get('id');
  const currentUser = useAuthStore((s) => s.user);
  const rawRole = currentUser?.customClaims?.role || (currentUser as any)?.role;
  const isBranchManager = normalizeUserRole(rawRole) === 'branch_manager';

  const branches = useMemo(() => getStoredBranches(), []);
  const assignedBranch = useMemo(() => {
    if (!isBranchManager) return undefined;
    const claim =
      currentUser?.customClaims?.homeBranchId ||
      currentUser?.customClaims?.branchId ||
      currentUser?.customClaims?.homeBranchName ||
      currentUser?.customClaims?.branchName;
    if (!claim) return undefined;
    return branches.find(
      (b) => matchBranchId(claim, b.id) || (b.code ? matchBranchId(claim, b.code) : false) || matchBranchId(claim, b.name)
    );
  }, [isBranchManager, currentUser?.customClaims, branches]);

  const lockedBranchId = isBranchManager
    ? assignedBranch?.id || currentUser?.customClaims?.homeBranchId || currentUser?.customClaims?.branchId || ''
    : '';

  // Search and Filter States
  const [searchTerm, setSearchTerm] = useState('');
  const [selectedBranchId, setSelectedBranchId] = useState(() => (isBranchManager && lockedBranchId ? lockedBranchId : 'all'));

  type SanctionLoanEntry = {
    id: string;
    customerId: string;
    customerName: string;
    branchId: string;
    loanAmount: number;
    recommendedAmount: number;
    loanProduct: string;
    phone: string;
    loanCategory: 'group' | 'business' | 'gold' | 'standard';
    sanctionRecord: Partial<SanctionLetterRecord>;
  };

  // Load applicants across Credit Queue, Monitored/Group Loans, Business Loans & Gold Loans
  const allApplicants = useMemo(() => {
    const entries: SanctionLoanEntry[] = [];
    const seenIds = new Set<string>();

    const pushEntry = (entry: SanctionLoanEntry) => {
      if (!entry.id || seenIds.has(entry.id)) return;
      seenIds.add(entry.id);
      entries.push(entry);
    };

    for (const app of creditManagerService.getApplicants()) {
      const rec = mapCreditApplicantToSanctionRecord(app, branches);
      pushEntry({
        id: app.id,
        customerId: app.customerId,
        customerName: app.customerName,
        branchId: app.branchId,
        loanAmount: app.loanAmount,
        recommendedAmount: app.recommendedAmount || app.loanAmount,
        loanProduct: rec.loanProduct || app.loanProduct,
        phone: app.phone || '',
        loanCategory: rec.loanCategory || 'standard',
        sanctionRecord: rec,
      });
    }

    try {
      for (const bLoan of businessLoanService.getLoans()) {
        const rec = mapBusinessLoanToSanctionRecord(bLoan, branches);
        pushEntry({
          id: bLoan.id,
          customerId: bLoan.id,
          customerName: bLoan.customerName,
          branchId: bLoan.branchId,
          loanAmount: bLoan.sanctionedAmount,
          recommendedAmount: bLoan.sanctionedAmount,
          loanProduct: rec.loanProduct || 'Business Loan',
          phone: bLoan.primaryMobile || '',
          loanCategory: 'business',
          sanctionRecord: rec,
        });
      }
    } catch {
      // Ignore business loan load failure
    }

    try {
      for (const gLoan of goldLoanService.getLoans()) {
        const rec = mapGoldLoanToSanctionRecord(gLoan, branches);
        pushEntry({
          id: gLoan.id,
          customerId: gLoan.id,
          customerName: gLoan.customerName,
          branchId: gLoan.branchId,
          loanAmount: gLoan.sanctionedLoanAmount,
          recommendedAmount: gLoan.sanctionedLoanAmount,
          loanProduct: rec.loanProduct || 'Gold Loan',
          phone: gLoan.customerMobile || '',
          loanCategory: 'gold',
          sanctionRecord: rec,
        });
      }
    } catch {
      // Ignore gold loan load failure
    }

    try {
      const monitoredLoans = getMonitoredLoans(null);
      for (const loan of monitoredLoans) {
        const rec = mapMonitoredLoanToSanctionRecord(loan, branches);
        pushEntry({
          id: loan.id,
          customerId: loan.customerId,
          customerName: loan.customerName,
          branchId: loan.branchId,
          loanAmount: loan.principalAmount,
          recommendedAmount: loan.principalAmount,
          loanProduct: rec.loanProduct || loan.planName,
          phone: '',
          loanCategory: rec.loanCategory || 'group',
          sanctionRecord: rec,
        });
      }
    } catch {
      // Ignore monitored loan load failure
    }

    if (!isBranchManager) return entries;
    if (!lockedBranchId) return [];
    return entries.filter(
      (app) =>
        matchBranchId(lockedBranchId, app.branchId) ||
        (assignedBranch?.code ? matchBranchId(assignedBranch.code, app.branchId) : false) ||
        (assignedBranch?.name ? matchBranchId(assignedBranch.name, app.branchId) : false)
    );
  }, [branches, isBranchManager, lockedBranchId, assignedBranch]);

  const [selectedApplicantId, setSelectedApplicantId] = useState<string>(() => {
    if (requestedLoanId && (!isBranchManager || allApplicants.some((a) => a.id === requestedLoanId))) {
      return requestedLoanId;
    }
    return allApplicants[0]?.id || '';
  });

  // Filtered applicants
  const filteredApplicants = useMemo(() => {
    const effectiveBranchFilter = isBranchManager ? lockedBranchId : selectedBranchId;
    return allApplicants.filter((app) => {
      const matchesBranch =
        effectiveBranchFilter === 'all' ||
        matchBranchId(effectiveBranchFilter, app.branchId) ||
        app.branchId === effectiveBranchFilter;
      const term = searchTerm.toLowerCase().trim();
      const matchesSearch =
        !term ||
        app.customerName.toLowerCase().includes(term) ||
        app.id.toLowerCase().includes(term) ||
        app.customerId.toLowerCase().includes(term) ||
        app.phone.includes(term);
      return matchesBranch && matchesSearch;
    });
  }, [allApplicants, isBranchManager, lockedBranchId, selectedBranchId, searchTerm]);

  // Keep selected applicant valid when filter changes
  useEffect(() => {
    if (filteredApplicants.length > 0) {
      if (!filteredApplicants.some((a) => a.id === selectedApplicantId)) {
        setSelectedApplicantId(filteredApplicants[0].id);
      }
    } else {
      setSelectedApplicantId('');
    }
  }, [filteredApplicants, selectedApplicantId]);

  // Selected document data
  const activeRecord: Partial<SanctionLetterRecord> | null = useMemo(() => {
    if (!selectedApplicantId) return null;
    const found = allApplicants.find((a) => a.id === selectedApplicantId);
    return found ? found.sanctionRecord : null;
  }, [selectedApplicantId, allApplicants]);

  return (
    <div className="p-3 sm:p-5 lg:p-6 print:p-0 print:m-0 max-w-[1440px] print:max-w-none mx-auto space-y-5 print:space-y-0 pb-16 print:pb-0 font-sans text-[#0B1F3A]">
      {/* ─── Executive Institutional Header (Hidden in Print) ─── */}
      <div className="print:hidden flex flex-col gap-3">
        <div className="flex items-center gap-1.5 text-xs font-medium text-slate-500">
          <Building size={13} className="text-slate-400" />
          <ChevronRight size={12} className="text-slate-400" />
          <span>Admin</span>
          <ChevronRight size={12} className="text-slate-400" />
          <span className="font-semibold text-[#0B1F3A]">Sanction Letter &amp; T&amp;C</span>
        </div>

        <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
          <div>
            <div className="flex items-center gap-2.5 flex-wrap">
              <h1 className="text-2xl sm:text-[26px] font-extrabold tracking-tight text-[#0B1F3A] font-display">
                Loan Sanction Letter &amp; Terms Agreement
              </h1>
              <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-[#FAF8F3] text-[#7A5A0B] border border-[#E6D5A7] text-[11px] font-bold whitespace-nowrap">
                <span className="w-1.5 h-1.5 rounded-full bg-[#D4AF37]" />
                <span>RBI Fair Practices Code • MID</span>
              </span>
            </div>
            <p className="text-xs sm:text-sm text-slate-500 mt-1 max-w-2xl leading-relaxed">
              Official bilingual sanction letters, schedule of charges, and essential legal covenants compliant with the Information Technology Act, 2000 and Indian Contract Act, 1872.
            </p>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <span className="h-9 px-3.5 rounded-xl bg-white border border-slate-200/90 shadow-2xs text-xs font-bold text-[#0B1F3A] font-manrope tabular-nums inline-flex items-center gap-2 whitespace-nowrap">
              <span className="w-1.5 h-1.5 rounded-full bg-[#D4AF37]" />
              <span>{allApplicants.length} Registered Accounts</span>
            </span>
          </div>
        </div>
      </div>

      {/* ─── Search & Loan Application Selector (Hidden in Print) ─── */}
      <div className="print:hidden bg-white rounded-2xl border border-slate-200/90 shadow-xs p-4 space-y-3">
        <div className="flex flex-col sm:flex-row items-center justify-between gap-3">
          <div className="relative w-full sm:w-80">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none" size={15} />
            <input
              type="text"
              placeholder="Search borrower, loan A/C, or phone..."
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              className="w-full h-9 pl-9 pr-8 bg-slate-50 border border-slate-200 hover:border-slate-300 focus:border-[#D4AF37] focus:bg-white rounded-xl text-xs font-medium text-[#0B1F3A] placeholder:text-slate-400 outline-none transition-all"
            />
            {searchTerm && (
              <button
                type="button"
                onClick={() => setSearchTerm('')}
                className="absolute right-2 top-1/2 -translate-y-1/2 p-1 rounded-md text-slate-400 hover:text-[#0B1F3A] hover:bg-slate-200/70 transition-colors cursor-pointer"
                title="Clear search"
                aria-label="Clear search"
              >
                <X size={13} />
              </button>
            )}
          </div>

          {isBranchManager ? (
            <div className="h-9 px-3.5 rounded-xl bg-slate-50 border border-slate-200 text-xs font-semibold text-[#0B1F3A] inline-flex items-center gap-2 shrink-0">
              <Building size={14} className="text-[#D4AF37] shrink-0" />
              <span>
                {assignedBranch ? `${assignedBranch.name} (${assignedBranch.code})` : lockedBranchId || 'Assigned Branch'}
              </span>
            </div>
          ) : (
            <div className="relative w-full sm:w-auto min-w-[230px]">
              <Building size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-[#D4AF37] pointer-events-none" />
              <select
                value={selectedBranchId}
                onChange={(e) => setSelectedBranchId(e.target.value)}
                className="w-full h-9 appearance-none pl-8 pr-8 bg-slate-50 border border-slate-200 hover:border-slate-300 focus:border-[#D4AF37] focus:bg-white rounded-xl text-xs font-semibold text-[#0B1F3A] outline-none cursor-pointer transition-all"
              >
                <option value="all">All Operating Branches</option>
                {branches.map((b) => (
                  <option key={b.id} value={b.id}>
                    {b.name} ({b.code})
                  </option>
                ))}
              </select>
              <ChevronDown size={14} className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none" />
            </div>
          )}
        </div>

        {/* Quick Horizontal Scroller of Available System Applicants */}
        <div className="pt-2.5 border-t border-slate-100 flex items-center gap-2 overflow-x-auto pb-1 text-xs">
          <span className="text-[10.5px] uppercase font-bold tracking-wider text-slate-400 shrink-0">
            Select Account:
          </span>

          {filteredApplicants.length === 0 ? (
            <span className="text-xs text-slate-400 italic">No loan accounts found for this branch filter.</span>
          ) : (
            filteredApplicants.map((app) => {
              const isSelected = selectedApplicantId === app.id;
              return (
                <button
                  key={app.id}
                  type="button"
                  onClick={() => setSelectedApplicantId(app.id)}
                  className={`px-3 py-1.5 rounded-lg shrink-0 font-semibold text-xs transition-all cursor-pointer flex items-center gap-1.5 whitespace-nowrap ${
                    isSelected
                      ? 'bg-[#0B1F3A] text-white border border-[#0B1F3A] shadow-xs'
                      : 'bg-slate-50 hover:bg-slate-100 text-[#0B1F3A] border border-slate-200'
                  }`}
                >
                  <User size={11} className={isSelected ? 'text-[#D4AF37]' : 'text-slate-400'} />
                  <span>{app.customerName}</span>
                  <span
                    className={`font-manrope tabular-nums text-[11px] font-bold ${
                      isSelected ? 'text-[#F5D061]' : 'text-slate-500'
                    }`}
                  >
                    ₹{(app.recommendedAmount || app.loanAmount).toLocaleString('en-IN')}
                  </span>
                </button>
              );
            })
          )}
        </div>
      </div>

      {/* ─── Embedded Sanction Letter Viewer Component or Clean Empty State ─── */}
      {activeRecord ? (
        <SanctionLetterViewer
          key={selectedApplicantId}
          initialData={activeRecord}
        />
      ) : (
        <div className="bg-white rounded-2xl border border-slate-200/90 p-12 text-center shadow-xs flex flex-col items-center justify-center">
          <div className="w-12 h-12 rounded-2xl bg-[#FAF8F3] border border-[#E6D5A7]/70 flex items-center justify-center mb-3">
            <FileText size={22} className="text-[#0B1F3A]" />
          </div>
          <h2 className="text-base font-bold text-[#0B1F3A]">No Sanction Letters Generated</h2>
          <p className="text-xs text-slate-500 max-w-md mx-auto mt-1 leading-relaxed">
            There are currently no credit applications or approved loan accounts in the database. Once a customer loan is sanctioned, their official bilingual agreement and Schedule of Charges will appear here.
          </p>
        </div>
      )}
    </div>
  );
};

export default SanctionLetterPage;
