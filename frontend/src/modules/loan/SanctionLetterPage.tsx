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
import { creditManagerService, matchBranchId, type CreditApplicant } from '../../services/creditManagerService';
import { getStoredBranches } from '../../services/branchService';
import { getMonitoredLoans } from '../../services/monitoringDataService';
import { type SanctionLetterRecord } from '../../types/sanctionLetter.types';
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

  // Load applicants from creditManagerService and active/disbursed loans
  const allApplicants = useMemo(() => {
    const list: CreditApplicant[] = [...creditManagerService.getApplicants()];

    // Also include genuine loans from monitored loans
    try {
      const monitoredLoans = getMonitoredLoans(null);
      for (const loan of monitoredLoans) {
        if (!list.some((a) => a.id === loan.id || a.sanctionLetterNo === loan.id)) {
          list.push({
            id: loan.id,
            customerId: loan.customerId,
            customerName: loan.customerName,
            branchId: loan.branchId,
            loanAmount: loan.principalAmount,
            recommendedAmount: loan.principalAmount,
            loanProduct: loan.planName,
            status: loan.status === 'Active' || loan.status === 'Disbursed' ? 'Approved' : 'In Review',
            appliedDate: loan.startDate,
            phone: '',
            address: `${loan.branchName || 'Branch Area'}`,
            aadhaarNumber: 'XXXX-XXXX-XXXX',
            proposedEmi: loan.weeklyAmount,
          } as unknown as CreditApplicant);
        }
      }
    } catch (e) {
      // Ignore
    }

    if (!isBranchManager) return list;
    if (!lockedBranchId) return [];
    return list.filter(
      (app) =>
        matchBranchId(lockedBranchId, app.branchId) ||
        (assignedBranch?.code ? matchBranchId(assignedBranch.code, app.branchId) : false) ||
        (assignedBranch?.name ? matchBranchId(assignedBranch.name, app.branchId) : false)
    );
  }, [isBranchManager, lockedBranchId, assignedBranch]);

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

  // Transform credit applicant to SanctionLetterRecord
  const transformApplicantToRecord = (app: CreditApplicant): Partial<SanctionLetterRecord> => {
    const loanAmt = app.recommendedAmount || app.loanAmount || 0;
    const docCharges = Math.round(loanAmt * 0.02);
    const gst = Math.round(docCharges * 0.18);
    const lifeIns = Math.round(loanAmt * 0.008);
    const genIns = loanAmt > 0 ? 300 : 0;
    const totalDeductions = docCharges + gst + lifeIns + genIns;
    const net = Math.max(0, loanAmt - totalDeductions);
    const branch = branches.find((b) => b.id === app.branchId);

    return {
      loanAccountNo: app.sanctionLetterNo || app.id,
      applicationFormNo: app.id,
      applicationDate: app.appliedDate || new Date().toLocaleDateString('en-GB'),
      sanctionDate: app.approvedAt ? app.approvedAt.slice(0, 10) : new Date().toLocaleDateString('en-GB'),
      place: branch ? `${branch.city.toUpperCase()} GLFL` : 'CHENNAI GLFL',
      branchName: branch ? branch.name : (app.branchId || 'Branch Office'),
      branchCode: app.branchId,

      applicantName: app.customerName,
      applicantPhone: app.phone,
      applicantAddress: app.address,
      applicantPan: app.panNumber || 'Not provided',
      applicantAadhaarMasked: app.aadhaarNumber,

      coApplicant1Name: app.fatherOrSpouseName || 'None',
      coApplicant1Relation: 'Co-Borrower',
      coApplicant2Name: app.nomineeName || 'None',
      coApplicant2Relation: app.nomineeRelation || 'Nominee',

      loanProduct: app.loanProduct || 'Standard Loan / Vyapaar Vriddhi',
      loanPurpose: app.loanPurpose || 'RETAIL TRADE & WORKING CAPITAL',
      fixedRoi: 24.5,
      loanAmount: loanAmt,
      tenureMonths: 24,
      numberOfEmis: 24,
      tentativeEmiAmount: app.proposedEmi || (loanAmt > 0 ? Math.round(loanAmt / 20) : 0),

      documentationCharges: docCharges,
      gstOnCharges: gst,
      lifeInsurancePremium: lifeIns,
      generalInsurancePremium: genIns,
      stampDutyCharges: 0,
      totalChargesDeducted: totalDeductions,
      existingLoanForeclosureAmount: 0,
      netDisbursementAmount: net,

      repaymentMode: 'NACH (National Automated Clearing House)',
      repaymentFrequency: 'Monthly',
      emiDueDate: 3,
      moratorium: 'NO (Not Applicable)',

      penalChargesText: '2% per month of the unpaid EMI or Rs. 300 whichever is higher',
      chequeBounceChargesText: '7.5% of the EMI outstanding + GST (minimum Rs. 400 + GST; maximum Rs. 1000 + GST)',
      swapChargesText: 'INR 500/- + GST as applicable',
      foreclosureChargesText: '4% of the principal outstanding amount + GST. For Micro & small tagged applications – Nil charge',
      foreclosureLockInDays: 180,
      partPaymentChargesText: '4% of Principal Loan Outstanding + GST as applicable',

      authorisedOfficerName: app.approvedBy?.split(' (')[0] || 'Authorized Admin',
      authorisedOfficerEmpId: 'GLF-OFFICER',

      isElectronicallySigned: true,
      eSignTimestamp: `${app.appliedDate || new Date().toLocaleDateString('en-GB')} 04:30 PM`,
      eSignOtpReference: `OTP-${app.customerId.replace(/[^0-9]/g, '').slice(0, 6) || 'SECURE'}`,
      eSignSignerName: app.customerName,
    };
  };

  // Selected document data
  const activeRecord: Partial<SanctionLetterRecord> | null = useMemo(() => {
    if (!selectedApplicantId) return null;
    const found = allApplicants.find((a) => a.id === selectedApplicantId);
    if (found) {
      return transformApplicantToRecord(found);
    }
    return null;
  }, [selectedApplicantId, allApplicants, branches]);

  return (
    <div className="p-3 sm:p-5 lg:p-6 max-w-[1440px] mx-auto space-y-5 pb-16 font-sans text-[#0B1F3A]">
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
