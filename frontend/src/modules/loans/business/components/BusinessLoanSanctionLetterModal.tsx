// ──────────────────────────────────────────────────
// Golden Leaf Finance — Business Loan Document Pack Viewer
// Sanction Letter & KFS + Amortized Repayment Schedule + 28 Bilingual Terms & Conditions
// ──────────────────────────────────────────────────

import React, { useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import { motion, AnimatePresence } from 'framer-motion';
import {
  X,
  Printer,
  FileText,
  CalendarDays,
  Scale,
  ShieldCheck,
  ChevronDown,
  ChevronUp,
} from 'lucide-react';
import { type BusinessLoanRecord } from '../../../../types/businessLoan.types';
import {
  ELECTRONIC_RECORD_DECLARATIONS,
  SANCTION_TEMPLATE_METADATA,
} from '../../../../data/loanTermsData';
import {
  generateBusinessLoanSchedule,
  type BusinessInstallmentStatus,
  type BusinessLoanDocLanguage,
  type BusinessLoanDocumentSection,
} from '../../../../utils/businessLoanSchedule';
import { printBusinessLoanDocument } from '../../../../utils/businessLoanPrintTemplate';
import { OFFICIAL_SEAL_URL } from '../../../../utils/officialSealDataUrl';
import { GOLDEN_LEAF_LOGO_DATA_URL } from '../../../../utils/logoDataUrl';
import { getStoredBranches } from '../../../../services/branchService';
import {
  buildDynamicSanctionTermsClauses,
  mapBusinessLoanToSanctionRecord,
} from '../../../../utils/sanctionLetterMapper';
import { type SanctionLetterRecord } from '../../../../types/sanctionLetter.types';

interface BusinessLoanSanctionLetterModalProps {
  isOpen: boolean;
  onClose: () => void;
  loan: BusinessLoanRecord | null;
  initialSection?: BusinessLoanDocumentSection;
}

const PRINT_BUTTON_LABELS: Record<BusinessLoanDocumentSection, string> = {
  all: 'Print Complete Pack',
  sanction: 'Print Sanction Letter',
  schedule: 'Print Schedule',
  terms: 'Print Terms & Conditions',
};

function renderStatusPill(status: BusinessInstallmentStatus) {
  switch (status) {
    case 'PAID':
      return (
        <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-100 text-emerald-800">
          Paid
        </span>
      );
    case 'OVERDUE':
      return (
        <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-red-100 text-red-800">
          Overdue
        </span>
      );
    case 'DUE_TODAY':
      return (
        <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-amber-100 text-amber-800">
          Due Today
        </span>
      );
    default:
      return (
        <span className="px-2 py-0.5 rounded-full text-[10px] font-semibold bg-slate-100 text-slate-600">
          Upcoming
        </span>
      );
  }
}

export const BusinessLoanSanctionLetterModal: React.FC<BusinessLoanSanctionLetterModalProps> = ({
  isOpen,
  onClose,
  loan,
  initialSection = 'all',
}) => {
  const [activeSection, setActiveSection] = useState<BusinessLoanDocumentSection>(initialSection);
  const [language, setLanguage] = useState<BusinessLoanDocLanguage>('en');
  const [showAllScheduleRows, setShowAllScheduleRows] = useState(false);

  useEffect(() => {
    if (isOpen) {
      setActiveSection(initialSection);
      setShowAllScheduleRows(false);
    }
  }, [isOpen, initialSection, loan?.id]);

  const schedule = useMemo(() => {
    if (!loan) return null;
    return generateBusinessLoanSchedule(loan);
  }, [loan]);

  const branches = useMemo(() => getStoredBranches(), []);
  const mappedSanction = useMemo(() => {
    if (!loan) return null;
    return mapBusinessLoanToSanctionRecord(loan, branches) as SanctionLetterRecord;
  }, [loan, branches]);
  const dynamicClauses = useMemo(() => {
    if (!mappedSanction) return [];
    return buildDynamicSanctionTermsClauses(mappedSanction);
  }, [mappedSanction]);

  if (!isOpen || !loan || !schedule || !mappedSanction) return null;

  const visibleScheduleRows =
    showAllScheduleRows || schedule.rows.length <= 15
      ? schedule.rows
      : schedule.rows.slice(0, 15);
  const progressPct =
    schedule.rows.length > 0
      ? Math.round((schedule.paidCount / schedule.rows.length) * 100)
      : 0;

  const showSanction = activeSection === 'all' || activeSection === 'sanction';
  const showSchedule = activeSection === 'all' || activeSection === 'schedule';
  const showTerms = activeSection === 'all' || activeSection === 'terms';

  const declarations =
    language === 'ta' ? ELECTRONIC_RECORD_DECLARATIONS.ta : ELECTRONIC_RECORD_DECLARATIONS.en;
  const formatINR = (v: number) => `₹${Math.round(v || 0).toLocaleString('en-IN')}.00`;
  const explainedLang =
    language === 'ta' ? 'Tamil (தமிழ்)' : language === 'bilingual' ? 'English & Tamil' : 'English';

  const handlePrint = () => {
    printBusinessLoanDocument(loan, { section: activeSection, language });
  };

  const modalContent = (
    <AnimatePresence>
      <div className="fixed inset-0 z-[9999] overflow-y-auto bg-black/60 backdrop-blur-xs flex items-center justify-center p-2 sm:p-4">
        <motion.div
          initial={{ opacity: 0, scale: 0.98, y: 10 }}
          animate={{ opacity: 1, scale: 1, y: 0 }}
          exit={{ opacity: 0, scale: 0.98, y: 10 }}
          className="relative bg-white rounded-3xl w-full max-w-5xl shadow-2xl overflow-hidden max-h-[92dvh] flex flex-col"
        >
          {/* Sticky Modal Toolbar */}
          <div className="px-4 sm:px-6 py-3.5 bg-[#F8FAFC] border-b border-gray-200 space-y-3 shrink-0">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <span className="p-2 rounded-xl bg-[#0B1F3A] text-white shrink-0">
                  <FileText size={18} />
                </span>
                <div>
                  <h3 className="text-sm font-extrabold text-[#0B1F3A]">
                    Business Loan Document Pack — Sanction, Schedule &amp; Terms
                  </h3>
                  <p className="text-[11px] text-gray-500">
                    Loan A/C: <strong className="font-mono text-[#0B1F3A]">{loan.id}</strong> •{' '}
                    {loan.customerName} • {loan.businessName}
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-2 self-start sm:self-auto">
                <button
                  type="button"
                  onClick={handlePrint}
                  className="px-4 py-2 rounded-xl bg-[#0B1F3A] hover:bg-[#132c4e] text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer shadow-sm transition-all min-h-[38px]"
                >
                  <Printer size={14} />
                  <span>{PRINT_BUTTON_LABELS[activeSection]}</span>
                </button>
                <button
                  type="button"
                  onClick={onClose}
                  aria-label="Close Document Pack"
                  className="p-2 rounded-xl hover:bg-gray-200 text-gray-500 hover:text-gray-800 transition-all cursor-pointer min-h-[38px] min-w-[38px] flex items-center justify-center"
                >
                  <X size={18} />
                </button>
              </div>
            </div>

            {/* Section Navigation Pills + Language Toggle */}
            <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
              <div className="flex flex-wrap items-center gap-1.5">
                {[
                  { id: 'all' as const, label: 'Complete Pack' },
                  { id: 'sanction' as const, label: '1. Sanction & KFS' },
                  {
                    id: 'schedule' as const,
                    label: `2. Repayment Schedule (${schedule.rows.length})`,
                  },
                  {
                    id: 'terms' as const,
                    label: `3. Terms & Conditions (${dynamicClauses.length})`,
                  },
                ].map((tab) => {
                  const isActive = activeSection === tab.id;
                  return (
                    <button
                      key={tab.id}
                      type="button"
                      onClick={() => setActiveSection(tab.id)}
                      className={`px-3 py-1.5 rounded-xl text-[11px] font-bold transition-all cursor-pointer ${
                        isActive
                          ? 'bg-[#0B1F3A] text-white shadow-xs'
                          : 'bg-white text-gray-600 border border-gray-200 hover:bg-gray-100'
                      }`}
                    >
                      {tab.label}
                    </button>
                  );
                })}
              </div>

              {showTerms && (
                <div className="inline-flex items-center rounded-xl bg-white border border-gray-200 p-0.5 text-[11px] font-bold">
                  {[
                    { id: 'en' as const, label: 'EN' },
                    { id: 'ta' as const, label: 'தமிழ்' },
                    { id: 'bilingual' as const, label: 'EN + தமிழ்' },
                  ].map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => setLanguage(opt.id)}
                      className={`px-2.5 py-1 rounded-lg transition-all cursor-pointer ${
                        language === opt.id
                          ? 'bg-[#D4AF37] text-[#0B1F3A]'
                          : 'text-gray-600 hover:text-[#0B1F3A]'
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              )}
            </div>
          </div>

          {/* Document Body */}
          <div className="p-5 sm:p-8 overflow-y-auto text-gray-900 font-body text-xs space-y-8">
            {/* ─── SECTION 1: MASTER SANCTION LETTER & SCHEDULE OF CHARGES (MID) ─── */}
            {showSanction && (
              <section className="space-y-4">
                <header>
                  <div className="border-2 border-[#0B1F3A] rounded-xl overflow-hidden grid grid-cols-1 sm:grid-cols-[84px_1fr_220px] divide-y sm:divide-y-0 sm:divide-x divide-slate-300 items-center bg-[#FAF8F3]/60">
                    <div className="p-2.5 flex items-center justify-center bg-white">
                      <img
                        src={GOLDEN_LEAF_LOGO_DATA_URL}
                        alt="Golden Leaf Finance Logo"
                        className="w-14 h-14 object-contain"
                      />
                    </div>
                    <div className="p-3 sm:px-4 text-center sm:text-left">
                      <h1 className="text-lg font-extrabold tracking-tight text-[#0B1F3A] uppercase leading-tight">
                        GOLDEN LEAF FINANCE LIMITED
                      </h1>
                      <p className="text-xs font-semibold text-slate-700 mt-0.5">
                        Email: <strong className="text-[#0B1F3A]">{SANCTION_TEMPLATE_METADATA.contactEmail}</strong>
                      </p>
                      <p className="text-[11px] text-slate-500 mt-0.5">
                        {mappedSanction.branchName} • {SANCTION_TEMPLATE_METADATA.companyRegEn}
                      </p>
                    </div>
                    <div className="p-3 bg-[#0B1F3A] text-white h-full flex flex-col justify-center">
                      <div className="text-[10px] font-bold uppercase tracking-wider text-[#F5D061]">
                        LOAN SANCTION REFERENCE
                      </div>
                      <div className="text-xs font-mono font-bold mt-1">
                        A/C: {mappedSanction.loanAccountNo}
                      </div>
                      <div className="text-[11px] font-mono text-slate-200 mt-0.5">
                        Date: <strong className="text-white">{mappedSanction.sanctionDate}</strong>
                      </div>
                    </div>
                  </div>

                  <div className="mt-3 pt-2 pb-2.5 border-b-2 border-[#0B1F3A] text-center">
                    <h2 className="text-sm font-extrabold uppercase tracking-wide text-[#0B1F3A]">
                      SCHEDULE OF CHARGES CUM SANCTION LETTER / MOST IMPORTANT DOCUMENT (MID)
                    </h2>
                    <p className="text-xs text-slate-600 font-semibold mt-0.5">
                      Terms applicable to {mappedSanction.applicantName} (Application No: {mappedSanction.applicationFormNo})
                    </p>
                  </div>
                </header>

                <div className="px-3.5 py-2.5 rounded-xl bg-[#FAF8F3] border border-[#E6D5A7] text-[11.5px] leading-relaxed text-slate-700">
                  <strong className="text-[#0B1F3A]">Regulatory Notice and Voluntary Insurance:</strong>{' '}
                  Insurance is not mandatory and is offered only to borrowers who voluntarily opt for it. If the loan is cancelled, the linked policy will be cancelled as per the insurer’s terms. Golden Leaf Finance may receive facilitation fees as permitted under applicable RBI/IRDAI guidelines.
                </div>

                <div className="text-xs font-extrabold uppercase tracking-wider text-[#0B1F3A] border-b border-slate-300 pb-1.5">
                  SECTION 1: LOAN PARTICULARS AND SCHEDULE OF CHARGES
                </div>

                <div className="grid grid-cols-2 lg:grid-cols-4 gap-2.5">
                  <div className="rounded-xl border border-slate-200 bg-[#FAF8F3]/75 px-3 py-2">
                    <div className="text-[10px] font-bold uppercase tracking-wider text-slate-500">
                      Loan Sanctioned (A)
                    </div>
                    <div className="text-sm font-extrabold text-[#0B1F3A] font-manrope tabular-nums mt-0.5">
                      {formatINR(mappedSanction.loanAmount)}
                    </div>
                  </div>
                  <div className="rounded-xl border border-slate-200 bg-[#FAF8F3]/75 px-3 py-2">
                    <div className="text-[10px] font-bold uppercase tracking-wider text-slate-500">
                      Interest Rate / APR
                    </div>
                    <div className="text-sm font-extrabold text-emerald-700 font-manrope tabular-nums mt-0.5">
                      {mappedSanction.fixedRoi}%{' '}
                      <span className="text-[11px] font-semibold text-slate-500">
                        ({mappedSanction.aprPercent ?? mappedSanction.fixedRoi}% APR)
                      </span>
                    </div>
                  </div>
                  <div className="rounded-xl border border-rose-200/80 bg-rose-50/45 px-3 py-2">
                    <div className="text-[10px] font-bold uppercase tracking-wider text-rose-700">
                      Total Deductions (B + C)
                    </div>
                    <div className="text-sm font-extrabold text-rose-700 font-manrope tabular-nums mt-0.5">
                      − {formatINR(mappedSanction.totalChargesDeducted + mappedSanction.existingLoanForeclosureAmount)}
                    </div>
                  </div>
                  <div className="rounded-xl border-2 border-emerald-500/70 bg-emerald-50/85 px-3 py-2">
                    <div className="text-[10px] font-extrabold uppercase tracking-wider text-emerald-900">
                      Net Disbursement (A − B − C)
                    </div>
                    <div className="text-sm font-extrabold text-emerald-900 font-manrope tabular-nums mt-0.5">
                      {formatINR(mappedSanction.netDisbursementAmount)}
                    </div>
                  </div>
                </div>

                <div className="border border-slate-300 rounded-xl overflow-hidden bg-white">
                  <div className="px-3.5 py-2 bg-[#FAF8F3] border-b border-slate-300 border-l-4 border-l-[#D4AF37] flex flex-wrap items-center justify-between gap-2">
                    <span className="text-[10.5px] font-extrabold uppercase tracking-wider text-[#0B1F3A]">
                      Part A — Borrower &amp; Sanctioned Facility Profile
                    </span>
                    <span className="text-[10.5px] font-bold text-[#7A5A0B] font-mono">
                      A/C: {mappedSanction.loanAccountNo}
                    </span>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 divide-y divide-slate-200 text-xs">
                    {[
                      ['Name of Applicant', mappedSanction.applicantName, true],
                      ['Loan Account Number', mappedSanction.loanAccountNo, true],
                      ['Co-applicant 1', mappedSanction.coApplicant1Name || 'None', false],
                      ['Co-applicant 2', mappedSanction.coApplicant2Name || 'None', false],
                      ['Loan Product / Scheme', mappedSanction.loanProduct, false],
                      ['Loan Purpose', mappedSanction.loanPurpose, false],
                      ['Tenure', mappedSanction.tenureDisplay || `${mappedSanction.tenureMonths} months`, false],
                      ['Repayment Frequency', mappedSanction.repaymentFrequency, false],
                      ['No. of Instalments', String(mappedSanction.numberOfEmis), false],
                      ['Instalment Amount (EMI)', formatINR(mappedSanction.tentativeEmiAmount), true],
                    ].map(([k, v, bold], i) => (
                      <div
                        key={String(k)}
                        className={`px-3.5 py-2 flex items-center justify-between gap-3 ${
                          i % 2 === 1 ? 'sm:border-l border-slate-200' : ''
                        } ${Math.floor(i / 2) % 2 === 1 ? 'bg-slate-50/60' : 'bg-white'}`}
                      >
                        <span className="text-slate-500 font-medium">{k}</span>
                        <span className={`text-right ${bold ? 'font-bold text-[#0B1F3A]' : 'font-semibold text-slate-800'}`}>
                          {v}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>

                <div className="border border-slate-300 rounded-xl overflow-x-auto custom-scrollbar overscroll-x-contain bg-white">
                  <div className="px-3.5 py-2 bg-[#FAF8F3] border-b border-slate-300 border-l-4 border-l-[#0B1F3A] flex items-center justify-between gap-2">
                    <span className="text-[10.5px] font-extrabold uppercase tracking-wider text-[#0B1F3A]">
                      Part B — Rate of Interest, Charges &amp; Net Disbursement Computation
                    </span>
                    <span className="text-[10px] font-bold uppercase tracking-wider text-slate-500">
                      Currency: INR (₹)
                    </span>
                  </div>
                  <table className="w-full text-xs border-collapse">
                    <thead>
                      <tr className="bg-slate-100/90 border-b border-slate-300 text-slate-600 uppercase text-[10px] tracking-wider">
                        <th className="py-2 px-3.5 text-left font-bold">Particulars</th>
                        <th className="py-2 px-3.5 text-left font-bold">Basis / Applicability</th>
                        <th className="py-2 px-3.5 text-right font-bold">Rate / Amount (INR)</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-200">
                      <tr className="bg-white">
                        <td className="py-1.5 px-3.5 font-semibold text-slate-700">Rate of Interest</td>
                        <td className="py-1.5 px-3.5 text-slate-500">{mappedSanction.roiBasis || 'Fixed'}, reducing balance</td>
                        <td className="py-1.5 px-3.5 text-right font-bold text-emerald-700">{mappedSanction.fixedRoi}% p.a.</td>
                      </tr>
                      <tr className="bg-slate-50/55">
                        <td className="py-1.5 px-3.5 font-semibold text-slate-700">Annual Percentage Rate (APR)</td>
                        <td className="py-1.5 px-3.5 text-slate-500">Effective annualised cost of credit</td>
                        <td className="py-1.5 px-3.5 text-right font-bold text-[#0B1F3A]">
                          {mappedSanction.aprPercent ?? mappedSanction.fixedRoi}% p.a.
                        </td>
                      </tr>
                      <tr className="bg-[#FAF8F3]/75">
                        <td className="py-1.5 px-3.5 font-bold text-[#0B1F3A]">Loan Amount Sanctioned (A)</td>
                        <td className="py-1.5 px-3.5 text-slate-600 font-medium">Gross Approved Facility</td>
                        <td className="py-1.5 px-3.5 text-right font-extrabold text-emerald-800">{formatINR(mappedSanction.loanAmount)}</td>
                      </tr>
                      <tr className="bg-white">
                        <td className="py-1.5 px-3.5 text-slate-700">Documentation and Enrolment Charges</td>
                        <td className="py-1.5 px-3.5 text-slate-500">One-time processing &amp; onboarding fee</td>
                        <td className="py-1.5 px-3.5 text-right font-mono">{formatINR(mappedSanction.documentationCharges)}</td>
                      </tr>
                      <tr className="bg-slate-50/55">
                        <td className="py-1.5 px-3.5 text-slate-700">GST on Documentation</td>
                        <td className="py-1.5 px-3.5 text-slate-500">{mappedSanction.gstRatePercent ?? 0}% Statutory Tax</td>
                        <td className="py-1.5 px-3.5 text-right font-mono">{formatINR(mappedSanction.gstOnCharges)}</td>
                      </tr>
                      <tr className="bg-white">
                        <td className="py-1.5 px-3.5 text-slate-700">Life Insurance Premium</td>
                        <td className="py-1.5 px-3.5 text-slate-500">Optional borrower credit shield</td>
                        <td className="py-1.5 px-3.5 text-right font-mono">{formatINR(mappedSanction.lifeInsurancePremium)}</td>
                      </tr>
                      <tr className="bg-slate-50/55">
                        <td className="py-1.5 px-3.5 text-slate-700">General Insurance Premium</td>
                        <td className="py-1.5 px-3.5 text-slate-500">Optional business / collateral cover</td>
                        <td className="py-1.5 px-3.5 text-right font-mono">{formatINR(mappedSanction.generalInsurancePremium)}</td>
                      </tr>
                      <tr className="bg-white">
                        <td className="py-1.5 px-3.5 text-slate-700">Stamp Duty</td>
                        <td className="py-1.5 px-3.5 text-slate-500">Statutory agreement franking</td>
                        <td className="py-1.5 px-3.5 text-right font-mono">{formatINR(mappedSanction.stampDutyCharges)}</td>
                      </tr>
                      <tr className="bg-rose-50/60">
                        <td className="py-1.5 px-3.5 font-bold text-rose-900">Total Charges Deducted (B)</td>
                        <td className="py-1.5 px-3.5 text-rose-700/80 font-medium">Sum of upfront charges &amp; taxes</td>
                        <td className="py-1.5 px-3.5 text-right font-bold text-rose-700 font-mono">{formatINR(mappedSanction.totalChargesDeducted)}</td>
                      </tr>
                      <tr className="bg-white">
                        <td className="py-1.5 px-3.5 text-slate-700">Foreclosure of Existing Loan (C)</td>
                        <td className="py-1.5 px-3.5 text-slate-500">Prior loan settlement adjustment</td>
                        <td className="py-1.5 px-3.5 text-right font-mono">{formatINR(mappedSanction.existingLoanForeclosureAmount)}</td>
                      </tr>
                    </tbody>
                    <tfoot>
                      <tr className="bg-emerald-50/90 border-t-2 border-emerald-600">
                        <td colSpan={2} className="py-2 px-3.5 font-extrabold text-emerald-950 uppercase text-[11px]">
                          Net Disbursement Payable (A − B − C)
                        </td>
                        <td className="py-2 px-3.5 text-right font-extrabold text-emerald-900 font-mono">
                          {formatINR(mappedSanction.netDisbursementAmount)}
                        </td>
                      </tr>
                    </tfoot>
                  </table>
                </div>

                {mappedSanction.loanSpecificDetails && mappedSanction.loanSpecificDetails.length > 0 && (
                  <div className="border border-[#E6D5A7] rounded-xl overflow-hidden bg-[#FAF8F3]/50">
                    <div className="px-3.5 py-2 bg-[#FAF8F3] border-b border-[#E6D5A7] text-[10px] font-bold uppercase tracking-wider text-[#7A5A0B]">
                      Business Enterprise &amp; Bank Audit Particulars
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 divide-y sm:divide-y-0 sm:divide-x divide-[#E6D5A7]/60 text-xs">
                      {mappedSanction.loanSpecificDetails.map((item) => (
                        <div key={item.label} className="px-3.5 py-2 flex justify-between gap-3">
                          <span className="text-slate-600 font-medium">{item.label}</span>
                          <strong className="text-[#0B1F3A] text-right font-mono">{item.value}</strong>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                <div className="border border-slate-300 rounded-xl overflow-hidden">
                  <table className="w-full text-xs border-collapse">
                    <thead>
                      <tr className="bg-[#FAF8F3] border-b border-slate-300 text-[#0B1F3A] uppercase text-[10px] tracking-wider">
                        <th className="py-2 px-3 text-left font-extrabold w-2/5">OTHER CHARGES AND LOAN TERMS — Term</th>
                        <th className="py-2 px-3 text-left font-extrabold">Details</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-200">
                      {[
                        ['Repayment Mode', mappedSanction.repaymentMode],
                        ['Due Date', mappedSanction.dueDateText || 'As per repayment schedule'],
                        ['Penal Charges for Delay', `${mappedSanction.penalChargesText}, on the overdue amount only`],
                        ['Cheque / Mandate Bounce', mappedSanction.chequeBounceChargesText],
                        ['Cheque / ECS Swap', mappedSanction.swapChargesText],
                        ['Lock-in Period', `${mappedSanction.foreclosureLockInDays} Days`],
                        ['Foreclosure and Part-payment', mappedSanction.foreclosureChargesText],
                        ['Overdue notice delivered, no publication', mappedSanction.bounceNoticeFeeText || '₹750 + GST'],
                        ['Overdue notice undelivered, publication needed', mappedSanction.undeliveredNoticeFeeText || '₹1,700 + GST'],
                        ['Auction notice (secured loans only)', mappedSanction.auctionNoticeFeeText || 'Not applicable'],
                        ['Loan recall notice', mappedSanction.recallNoticeFeeText || '₹200 + GST'],
                      ].map(([t, d], i) => (
                        <tr key={String(t)} className={i % 2 === 0 ? 'bg-white' : 'bg-[#FAF8F3]/40'}>
                          <td className="py-1.5 px-3 text-slate-600 font-semibold">{t}</td>
                          <td className="py-1.5 px-3 text-[#0B1F3A] font-medium">{d}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>

                <div className="px-3.5 py-2.5 rounded-xl bg-amber-50/70 border border-[#E6D5A7] text-[11.5px] text-slate-700">
                  <strong className="text-[#0B1F3A]">Statutory Note:</strong> Do not issue blank cheques. All cheques must be Account Payee only, in favour of <strong>Golden Leaf Finance Limited</strong>, quoting Loan Account No. <strong className="font-mono">{mappedSanction.loanAccountNo}</strong>.
                </div>

                <div className="border border-slate-300 rounded-xl p-3.5 flex flex-col sm:flex-row items-center justify-between gap-4 bg-[#FAF8F3]/45">
                  <div className="space-y-1 text-center sm:text-left">
                    <div className="text-[11px] font-extrabold uppercase tracking-wider text-[#0B1F3A]">
                      SANCTIONED AND AUTHORISED BY GOLDEN LEAF FINANCE LIMITED
                    </div>
                    <div className="text-xs text-slate-700">
                      Authorised Signatory: <strong className="text-[#0B1F3A]">{mappedSanction.authorisedOfficerName}</strong>{' '}
                      | Emp ID: <strong className="font-mono">{mappedSanction.authorisedOfficerEmpId}</strong> | Signature: ______________
                    </div>
                  </div>
                  <img
                    src={OFFICIAL_SEAL_URL}
                    alt="Golden Leaf Finance Official Seal"
                    className="w-16 h-16 object-contain pointer-events-none select-none shrink-0"
                  />
                </div>
              </section>
            )}

            {/* ─── SECTION 2: REPAYMENT SCHEDULE ─── */}
            {showSchedule && (
              <section className={showSanction ? 'pt-6 border-t-2 border-dashed border-gray-200' : ''}>
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-3 border-b border-gray-200 mb-4">
                  <div>
                    <h3 className="text-sm font-extrabold uppercase tracking-wider text-[#0B1F3A] flex items-center gap-2">
                      <CalendarDays size={16} className="text-[#D4AF37]" />
                      Section 2: Complete Installment Repayment Schedule
                    </h3>
                    <p className="text-[11px] text-gray-500 mt-0.5">
                      {loan.collectionFrequency} repayment breakdown for all {schedule.rows.length}{' '}
                      installments ({loan.interestType} @ {loan.interestRateAnnual}% p.a.)
                    </p>
                  </div>
                  <div className="flex items-center gap-2 text-[11px] font-bold">
                    <span className="px-2.5 py-1 rounded-lg bg-emerald-50 text-emerald-800 border border-emerald-200">
                      Paid: {schedule.paidCount} / {schedule.rows.length} ({progressPct}%)
                    </span>
                    <span className="px-2.5 py-1 rounded-lg bg-blue-50 text-[#0B1F3A] border border-blue-200">
                      Next Due: {schedule.nextDueDate || 'Settled'}
                    </span>
                  </div>
                </div>

                {/* Progress & Totals Strip */}
                <div className="grid grid-cols-2 sm:grid-cols-5 gap-2.5 mb-3">
                  <div className="p-2.5 rounded-xl bg-gray-50 border border-gray-200">
                    <span className="text-[10px] font-bold text-gray-500 uppercase block">
                      Principal
                    </span>
                    <strong className="font-mono text-[#0B1F3A]">
                      ₹{schedule.totalPrincipal.toLocaleString('en-IN')}
                    </strong>
                  </div>
                  <div className="p-2.5 rounded-xl bg-gray-50 border border-gray-200">
                    <span className="text-[10px] font-bold text-gray-500 uppercase block">
                      Total Interest
                    </span>
                    <strong className="font-mono text-amber-700">
                      ₹{schedule.totalInterest.toLocaleString('en-IN')}
                    </strong>
                  </div>
                  <div className="p-2.5 rounded-xl bg-gray-50 border border-gray-200">
                    <span className="text-[10px] font-bold text-gray-500 uppercase block">
                      Total Repayable
                    </span>
                    <strong className="font-mono text-[#0B1F3A]">
                      ₹{schedule.totalPayable.toLocaleString('en-IN')}
                    </strong>
                  </div>
                  <div className="p-2.5 rounded-xl bg-emerald-50 border border-emerald-200">
                    <span className="text-[10px] font-bold text-emerald-700 uppercase block">
                      Total Paid
                    </span>
                    <strong className="font-mono text-emerald-900">
                      ₹{schedule.paidAmount.toLocaleString('en-IN')}
                    </strong>
                  </div>
                  <div className="p-2.5 rounded-xl bg-red-50 border border-red-200">
                    <span className="text-[10px] font-bold text-red-700 uppercase block">
                      Balance Due
                    </span>
                    <strong className="font-mono text-red-800">
                      ₹{schedule.remainingAmount.toLocaleString('en-IN')}
                    </strong>
                  </div>
                </div>

                <div className="w-full h-2 rounded-full bg-gray-100 overflow-hidden mb-4">
                  <div
                    className="h-full bg-emerald-600 transition-all"
                    style={{ width: `${progressPct}%` }}
                  />
                </div>

                {/* Amortization Table */}
                <div className="border border-gray-200 rounded-2xl overflow-hidden">
                  <div className="overflow-x-auto max-h-[360px] overflow-y-auto custom-scrollbar">
                    <table className="w-full text-left text-[11px] border-collapse min-w-[660px]">
                      <thead className="bg-[#0B1F3A] text-white sticky top-0 z-10 text-[10px] uppercase tracking-wider">
                        <tr>
                          <th className="py-2.5 px-3 text-center">#</th>
                          <th className="py-2.5 px-3 text-center">Due Date</th>
                          <th className="py-2.5 px-3 text-right">Opening Bal</th>
                          <th className="py-2.5 px-3 text-right">Principal</th>
                          <th className="py-2.5 px-3 text-right">Interest</th>
                          <th className="py-2.5 px-3 text-right">EMI Amount</th>
                          <th className="py-2.5 px-3 text-right">Closing Bal</th>
                          <th className="py-2.5 px-3 text-center">Status</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-gray-100">
                        {visibleScheduleRows.map((row) => (
                          <tr key={row.installmentNo} className="hover:bg-gray-50/80">
                            <td className="py-2 px-3 text-center font-mono font-bold text-gray-500">
                              {row.installmentNo}
                            </td>
                            <td className="py-2 px-3 text-center font-mono text-gray-800">
                              {row.dueDate}
                            </td>
                            <td className="py-2 px-3 text-right font-mono text-gray-600">
                              ₹{row.openingPrincipal.toLocaleString('en-IN')}
                            </td>
                            <td className="py-2 px-3 text-right font-mono text-gray-800">
                              ₹{row.principalComponent.toLocaleString('en-IN')}
                            </td>
                            <td className="py-2 px-3 text-right font-mono text-gray-800">
                              ₹{row.interestComponent.toLocaleString('en-IN')}
                            </td>
                            <td className="py-2 px-3 text-right font-mono font-bold text-[#0B1F3A]">
                              ₹{row.emiAmount.toLocaleString('en-IN')}
                            </td>
                            <td className="py-2 px-3 text-right font-mono text-gray-600">
                              ₹{row.closingPrincipal.toLocaleString('en-IN')}
                            </td>
                            <td className="py-2 px-3 text-center">{renderStatusPill(row.status)}</td>
                          </tr>
                        ))}
                      </tbody>
                      <tfoot className="bg-[#FFFBEB] border-t-2 border-[#0B1F3A] font-bold text-[#0B1F3A]">
                        <tr>
                          <td colSpan={3} className="py-2.5 px-3">
                            TOTAL ({schedule.rows.length} INSTALLMENTS)
                          </td>
                          <td className="py-2.5 px-3 text-right font-mono">
                            ₹{schedule.totalPrincipal.toLocaleString('en-IN')}
                          </td>
                          <td className="py-2.5 px-3 text-right font-mono">
                            ₹{schedule.totalInterest.toLocaleString('en-IN')}
                          </td>
                          <td className="py-2.5 px-3 text-right font-mono">
                            ₹{schedule.totalPayable.toLocaleString('en-IN')}
                          </td>
                          <td className="py-2.5 px-3 text-right font-mono"></td>
                          <td className="py-2.5 px-3 text-center">
                            {schedule.paidCount} Paid
                          </td>
                        </tr>
                      </tfoot>
                    </table>
                  </div>
                </div>

                {schedule.rows.length > 15 && (
                  <div className="mt-2.5 flex items-center justify-between text-[11px] text-gray-500">
                    <span>
                      Showing {visibleScheduleRows.length} of {schedule.rows.length} installments
                      (printing always includes all {schedule.rows.length} installments).
                    </span>
                    <button
                      type="button"
                      onClick={() => setShowAllScheduleRows((prev) => !prev)}
                      className="inline-flex items-center gap-1 px-3 py-1 rounded-lg bg-[#FAF7F0] hover:bg-[#F3EAD3] text-[#0B1F3A] font-bold border border-[#D4AF37]/40 cursor-pointer"
                    >
                      {showAllScheduleRows ? (
                        <>
                          <ChevronUp size={13} /> Show First 15 Rows
                        </>
                      ) : (
                        <>
                          <ChevronDown size={13} /> Show All {schedule.rows.length} Installments
                        </>
                      )}
                    </button>
                  </div>
                )}
              </section>
            )}

            {/* ─── SECTION 3: SANCTION TERMS, ELECTRONIC DECLARATIONS & ACKNOWLEDGEMENT ─── */}
            {showTerms && (
              <section
                className={`space-y-4 ${
                  showSanction || showSchedule ? 'pt-6 border-t-2 border-[#0B1F3A]' : ''
                }`}
              >
                <div className="pb-2 border-b border-gray-200">
                  <h3 className="text-sm font-extrabold uppercase tracking-wider text-[#0B1F3A] flex items-center gap-2">
                    <Scale size={16} className="text-[#D4AF37]" />
                    {language === 'ta'
                      ? 'பிரிவு 2: கடன் அனுமதி விதிகள் மற்றும் நிபந்தனைகள்'
                      : 'SECTION 2: SANCTION TERMS AND CONDITIONS'}
                  </h3>
                  <p className="text-[11px] text-gray-600 mt-0.5">
                    {language === 'ta'
                      ? 'இந்திய ஒப்பந்தச் சட்டம், 1872 மற்றும் பொருந்தக்கூடிய ரிசர்வ் வங்கி வழிகாட்டுதல்களுக்கு உட்பட்டது.'
                      : 'Governed by the Indian Contract Act, 1872 and applicable RBI directions.'}
                  </p>
                </div>

                <div className="text-xs text-gray-800 space-y-1">
                  <p className="font-bold text-[#0B1F3A]">Dear {mappedSanction.applicantName},</p>
                  <p>
                    With reference to your loan application <strong>{mappedSanction.applicationFormNo}</strong>, Golden Leaf Finance Limited is pleased to sanction your loan on the following terms.
                  </p>
                </div>

                <ol className="space-y-2 border-t border-b border-gray-200 py-3 text-[11.5px] leading-relaxed text-gray-800">
                  {dynamicClauses.map((clause) => (
                    <li key={clause.number} className="pb-1.5 border-b border-gray-100 last:border-b-0">
                      {language === 'bilingual' ? (
                        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                          <p>
                            <strong className="text-[#0B1F3A]">{clause.number}. {clause.titleEn}.</strong> {clause.textEn}
                          </p>
                          <p className="md:border-l md:border-gray-200 md:pl-3">
                            <strong className="text-[#0B1F3A]">{clause.number}. {clause.titleTa}.</strong> {clause.textTa}
                          </p>
                        </div>
                      ) : language === 'ta' ? (
                        <p>
                          <strong className="text-[#0B1F3A]">{clause.number}. {clause.titleTa}.</strong> {clause.textTa}
                        </p>
                      ) : (
                        <p>
                          <strong className="text-[#0B1F3A]">{clause.number}. {clause.titleEn}.</strong> {clause.textEn}
                        </p>
                      )}
                    </li>
                  ))}
                </ol>

                <div className="p-4 bg-gray-50 border border-gray-200 rounded-2xl space-y-2">
                  <div className="text-xs font-extrabold uppercase text-[#0B1F3A] flex items-center gap-1.5">
                    <ShieldCheck size={14} className="text-[#D4AF37]" />
                    <span>SECTION 3: ELECTRONIC DECLARATIONS (IT ACT, 2000)</span>
                  </div>
                  {declarations.map((dec) => (
                    <div key={dec.clauseNo} className="flex items-start gap-2 text-[11.5px] leading-relaxed text-gray-700">
                      <span className="font-bold text-[#0B1F3A] font-mono shrink-0">({dec.clauseNo})</span>
                      <p>{dec.text}</p>
                    </div>
                  ))}
                </div>
              </section>
            )}

            {/* ACKNOWLEDGEMENT */}
            <div className="pt-4 border-t-2 border-[#0B1F3A] space-y-3">
              <div>
                <h4 className="text-xs font-extrabold uppercase tracking-wider text-[#0B1F3A]">
                  ACKNOWLEDGEMENT
                </h4>
                <p className="text-[11.5px] text-gray-700 mt-0.5">
                  Please read carefully before signing. I/We confirm receiving a copy of this Sanction Letter and the KFS, explained to me/us in {explainedLang}.
                </p>
              </div>
              <div className="border border-gray-300 rounded-xl overflow-hidden grid grid-cols-1 sm:grid-cols-3 divide-y sm:divide-y-0 sm:divide-x divide-gray-300 text-xs">
                <div className="p-3.5 flex flex-col justify-between min-h-[138px] bg-white text-center">
                  <div className="space-y-0.5 text-gray-700 text-left">
                    <div>Name: <strong className="text-[#0B1F3A]">{mappedSanction.applicantName}</strong></div>
                    <div>Date: <strong>{mappedSanction.sanctionDate}</strong></div>
                  </div>
                  <div className="mt-10 border-t border-gray-500 pt-1.5">
                    <strong className="text-[11px] uppercase text-[#0B1F3A] block">Customer</strong>
                  </div>
                </div>
                <div className="p-3.5 flex flex-col justify-between min-h-[138px] bg-white text-center">
                  <div className="space-y-0.5 text-gray-700 text-left">
                    <div>Name: <strong className="text-[#0B1F3A]">{mappedSanction.coApplicant1Name || 'None'}</strong></div>
                    <div>Date: <strong>{mappedSanction.sanctionDate}</strong></div>
                  </div>
                  <div className="mt-10 border-t border-gray-500 pt-1.5">
                    <strong className="text-[11px] uppercase text-[#0B1F3A] block">Co-applicant</strong>
                  </div>
                </div>
                <div className="p-3.5 flex flex-col justify-between items-center text-center min-h-[138px] bg-[#FFFDF7]">
                  <strong className="text-[10px] uppercase text-[#0B1F3A]">For Golden Leaf Finance Limited</strong>
                  <img
                    src={OFFICIAL_SEAL_URL}
                    alt="Golden Leaf Finance Official Seal"
                    className="w-16 h-16 object-contain my-1 pointer-events-none select-none"
                  />
                  <div className="w-full border-t border-gray-500 pt-1.5">
                    <strong className="text-[11px] uppercase text-[#0B1F3A] block">Authorised By</strong>
                    <span className="text-[10px] text-gray-500">Golden Leaf Finance</span>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </motion.div>
      </div>
    </AnimatePresence>
  );

  return typeof document !== 'undefined' ? createPortal(modalContent, document.body) : modalContent;
};
