// ──────────────────────────────────────────────────
// Golden Leaf Finance — Business Loan Document Pack Viewer
// Sanction Letter & KFS + Amortized Repayment Schedule + 28 Bilingual Terms & Conditions
// ──────────────────────────────────────────────────

import React, { useEffect, useMemo, useState } from 'react';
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
  LOAN_TERMS_28_CLAUSES,
  ELECTRONIC_RECORD_DECLARATIONS,
  DELINQUENT_HANDLING_CHARGES,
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

  if (!isOpen || !loan || !schedule) return null;

  const freqUnit =
    loan.collectionFrequency === 'Daily'
      ? 'Day'
      : loan.collectionFrequency === 'Weekly'
      ? 'Week'
      : 'Month';
  const freqPlural =
    loan.collectionFrequency === 'Daily'
      ? 'Days'
      : loan.collectionFrequency === 'Weekly'
      ? 'Weeks'
      : 'Months';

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

  const delinquentCharges =
    language === 'ta' ? DELINQUENT_HANDLING_CHARGES.ta : DELINQUENT_HANDLING_CHARGES.en;
  const declarations =
    language === 'ta' ? ELECTRONIC_RECORD_DECLARATIONS.ta : ELECTRONIC_RECORD_DECLARATIONS.en;

  const handlePrint = () => {
    printBusinessLoanDocument(loan, { section: activeSection, language });
  };

  return (
    <AnimatePresence>
      <div className="fixed inset-0 z-50 overflow-y-auto bg-black/60 backdrop-blur-xs flex items-center justify-center p-2 sm:p-4">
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
                    label: `3. Terms & Conditions (${LOAN_TERMS_28_CLAUSES.length})`,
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
            {/* ─── SECTION 1: SANCTION LETTER & KEY FACT STATEMENT (KFS) ─── */}
            {showSanction && (
              <section>
                <header className="border-b-2 border-[#0B1F3A] pb-4 mb-5">
                  <div className="flex items-start justify-between gap-4">
                    <div>
                      <div className="flex items-center gap-2">
                        <span className="w-3 h-3 rounded-full bg-[#D4AF37] inline-block" />
                        <h1 className="text-xl font-black text-[#0B1F3A] uppercase tracking-tight">
                          GOLDENLEAF FINANCE LIMITED
                        </h1>
                      </div>
                      <p className="text-[10px] font-bold text-gray-600 mt-0.5">
                        {SANCTION_TEMPLATE_METADATA.companyRegEn}
                      </p>
                      <p className="text-[10px] text-gray-500">
                        Branch Office: <strong>{loan.branchName}</strong> | Customer Care:{' '}
                        {SANCTION_TEMPLATE_METADATA.customerCareNo}
                      </p>
                    </div>
                    <div className="text-right shrink-0 bg-gray-50 border border-gray-200 rounded-xl p-2.5">
                      <span className="text-[9px] font-mono font-bold uppercase px-2 py-0.5 rounded bg-[#0B1F3A] text-white">
                        SANCTION CUM KFS
                      </span>
                      <div className="font-mono text-xs font-bold text-[#0B1F3A] mt-1">
                        {loan.id}
                      </div>
                      <div className="text-[10px] text-gray-500">
                        Sanction Date:{' '}
                        {loan.bmSanctionedAt
                          ? loan.bmSanctionedAt.slice(0, 10)
                          : new Date().toLocaleDateString('en-IN')}
                      </div>
                    </div>
                  </div>

                  <div className="mt-3 pt-2 border-t border-gray-100 text-center">
                    <h2 className="text-xs font-extrabold uppercase tracking-wide text-[#0B1F3A]">
                      Official Business Loan Sanction Letter &amp; Key Fact Statement (KFS)
                    </h2>
                  </div>
                </header>

                {/* Borrower & Co-Borrower Particulars */}
                <div className="mb-4 bg-gray-50/70 border border-gray-200 rounded-xl p-3.5 leading-relaxed">
                  <p>
                    <strong>To:</strong>{' '}
                    <strong className="text-[#0B1F3A]">{loan.customerName}</strong> (Proprietor /
                    Owner of <strong>{loan.businessName}</strong>, Shop Address: {loan.shopAddress}
                    , Mobile: {loan.primaryMobile}) &amp;{' '}
                    <strong>Co-Applicant / Guarantor:</strong>{' '}
                    {loan.coApplicant?.fullName || '—'} (Relation:{' '}
                    {loan.coApplicant?.relationship || '—'}, Mobile:{' '}
                    {loan.coApplicant?.mobileNo || '—'}).
                  </p>
                  <p className="mt-1 text-gray-600">
                    We are pleased to inform you that Goldenleaf Finance Limited has sanctioned your
                    Business Loan facility under the key financial facts, fee breakdown, and
                    repayment schedule detailed below:
                  </p>
                </div>

                {/* Sanction & Deduction Matrix Table */}
                <div className="border border-gray-300 rounded-xl overflow-hidden mb-5 shadow-xs">
                  <div className="grid grid-cols-2 divide-x divide-gray-300 bg-[#0B1F3A] text-white px-3 py-2 font-bold text-[10px] uppercase tracking-wider">
                    <span>BUSINESS LOAN PARTICULARS</span>
                    <span>REPAYMENT &amp; DEDUCTION SUMMARY</span>
                  </div>
                  <div className="grid grid-cols-1 md:grid-cols-2 md:divide-x divide-gray-300 divide-y divide-gray-200 text-xs">
                    <div className="p-2.5 flex justify-between bg-gray-50/40">
                      <span className="text-gray-600 font-medium">Sanctioned Loan Principal</span>
                      <strong className="text-emerald-800 text-sm font-bold">
                        ₹{loan.sanctionedAmount.toLocaleString('en-IN')}.00
                      </strong>
                    </div>
                    <div className="p-2.5 flex justify-between bg-gray-50/40">
                      <span className="text-gray-600 font-medium">Processing Fee</span>
                      <strong className="text-gray-800 font-mono">
                        ₹{loan.processingFeeAmount.toLocaleString('en-IN')}.00
                      </strong>
                    </div>

                    <div className="p-2.5 flex justify-between">
                      <span className="text-gray-600 font-medium">Document &amp; Admin Charges</span>
                      <strong className="text-gray-800 font-mono">
                        ₹{loan.documentChargesAmount.toLocaleString('en-IN')}.00
                      </strong>
                    </div>
                    <div className="p-2.5 flex justify-between">
                      <span className="text-gray-600 font-medium">Mandatory Insurance Charges</span>
                      <strong className="text-gray-800 font-mono">
                        ₹{loan.insuranceChargesAmount.toLocaleString('en-IN')}.00
                      </strong>
                    </div>

                    <div className="p-2.5 flex justify-between bg-gray-50/40">
                      <span className="text-gray-600 font-medium">Total Upfront Deductions</span>
                      <strong className="text-red-700 font-mono">
                        ₹{loan.totalUpfrontDeductions.toLocaleString('en-IN')}.00
                      </strong>
                    </div>
                    <div className="p-2.5 flex justify-between bg-emerald-50/60">
                      <span className="text-emerald-950 font-bold uppercase text-[10px]">
                        Net Disbursed Amount
                      </span>
                      <strong className="text-emerald-900 font-black text-sm font-mono">
                        ₹{loan.netDisbursementAmount.toLocaleString('en-IN')}.00
                      </strong>
                    </div>

                    <div className="p-2.5 flex justify-between">
                      <span className="text-gray-600 font-medium">Repayment Collection Mode</span>
                      <strong className="text-[#0B1F3A] uppercase font-bold">
                        {loan.collectionFrequency} COLLECTION
                      </strong>
                    </div>
                    <div className="p-2.5 flex justify-between">
                      <span className="text-gray-600 font-medium">Disbursement Bank &amp; UTR</span>
                      <strong className="text-gray-800 font-mono text-[11px]">
                        {loan.disbursementMode || 'NEFT'} •{' '}
                        {loan.adminDisbursementUtr || 'PENDING DISBURSEMENT'}
                      </strong>
                    </div>

                    <div className="p-2.5 flex justify-between bg-gray-50/40">
                      <span className="text-gray-600 font-medium">
                        Loan Tenure &amp; Total Installments
                      </span>
                      <strong className="text-gray-800">
                        {loan.tenureUnits} {freqPlural} ({schedule.rows.length} Installments)
                      </strong>
                    </div>
                    <div className="p-2.5 flex justify-between bg-gray-50/40">
                      <span className="text-gray-600 font-medium">Installment (EMI) Amount</span>
                      <strong className="text-[#0B1F3A] font-extrabold text-sm font-mono">
                        ₹{loan.exactEmiPerPeriod.toLocaleString('en-IN')}.00 / {freqUnit}
                      </strong>
                    </div>

                    <div className="p-2.5 flex justify-between">
                      <span className="text-gray-600 font-medium">Interest Rate (% p.a.)</span>
                      <strong className="text-gray-800">
                        {loan.interestRateAnnual}% p.a. ({loan.interestType})
                      </strong>
                    </div>
                    <div className="p-2.5 flex justify-between">
                      <span className="text-gray-600 font-medium">Total Interest Payable</span>
                      <strong className="text-gray-900 font-mono font-bold">
                        ₹{schedule.totalInterest.toLocaleString('en-IN')}.00
                      </strong>
                    </div>

                    <div className="p-2.5 flex justify-between bg-gray-50/40">
                      <span className="text-gray-600 font-medium">First / Last Installment Date</span>
                      <strong className="text-gray-800 font-mono text-[11px]">
                        {loan.installmentStartDate} → {loan.installmentEndDate}
                      </strong>
                    </div>
                    <div className="p-2.5 flex justify-between bg-amber-50/50">
                      <span className="text-[#0B1F3A] font-bold">Total Repayable Amount</span>
                      <strong className="text-[#0B1F3A] font-black font-mono">
                        ₹{schedule.totalPayable.toLocaleString('en-IN')}.00
                      </strong>
                    </div>

                    <div className="p-2.5 flex justify-between">
                      <span className="text-gray-600 font-medium">Originated CRO Employee ID</span>
                      <strong className="text-gray-800">
                        {loan.originatingCroName} ({loan.originatingCroId})
                      </strong>
                    </div>
                    <div className="p-2.5 flex justify-between">
                      <span className="text-gray-600 font-medium">Verified By Credit Manager</span>
                      <strong className="text-blue-900">
                        {loan.cmReviewedBy || 'Credit Manager'}
                      </strong>
                    </div>
                  </div>
                </div>

                {/* Mandatory Terms Summary Box */}
                <div className="p-3 bg-amber-50 border border-amber-200 rounded-xl text-[10px] space-y-1.5 mb-6 text-gray-800">
                  <span className="font-extrabold text-[#0B1F3A] uppercase tracking-wide block">
                    Mandatory Regulatory Terms Printed on Business Loan Sanction Letter:
                  </span>
                  <p>
                    <strong>1. Official Printed Receipts Only:</strong> Borrowers must collect an
                    official printed Collection Receipt or Advance Collection Receipt from the
                    Customer Relationship Officer (CRO) for every installment payment made. Cash
                    payments without a receipt will not be credited.
                  </p>
                  <p>
                    <strong>2. 3-Step Pre-Closure Rule:</strong> Early loan closure requires
                    initiation by the CRO, zero-dues verification by the Branch Manager, and final
                    approval by the Admin to generate the official Pre-Closing Letter &amp; No
                    Objection Certificate (NOC).
                  </p>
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
                          <td className="py-2.5 px-3 text-right font-mono">₹0</td>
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

            {/* ─── SECTION 3: MASTER TERMS & CONDITIONS (28 CLAUSES) ─── */}
            {showTerms && (
              <section
                className={
                  showSanction || showSchedule ? 'pt-6 border-t-2 border-dashed border-gray-200' : ''
                }
              >
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-3 border-b border-gray-200 mb-4">
                  <div>
                    <h3 className="text-sm font-extrabold uppercase tracking-wider text-[#0B1F3A] flex items-center gap-2">
                      <Scale size={16} className="text-[#D4AF37]" />
                      {language === 'ta'
                        ? 'பிரிவு 3: வணிக கடன் விதிகள் மற்றும் நிபந்தனைகள் (28 சட்டப்பூர்வ பிரிவுகள்)'
                        : 'Section 3: Master Terms & Conditions & Declarations (28 Clauses)'}
                    </h3>
                    <p className="text-[11px] text-gray-500 mt-0.5">
                      {language === 'ta'
                        ? 'இந்திய ஒப்பந்தச் சட்டம், 1872 மற்றும் ரிசர்வ் வங்கி வழிகாட்டுதல்களின்படி'
                        : 'Governed under the Indian Contract Act, 1872 and RBI Fair Practices Code for NBFCs'}
                    </p>
                  </div>
                  <span className="text-[10px] font-bold px-2.5 py-1 rounded-full bg-blue-50 text-[#0B1F3A] border border-blue-200 self-start sm:self-auto">
                    28 Enforceable Clauses
                  </span>
                </div>

                {/* Delinquent Handling Charges Schedule */}
                <div className="mb-4 border border-gray-200 rounded-2xl overflow-hidden">
                  <div className="px-3.5 py-2 bg-gray-50 border-b border-gray-200 font-bold text-[11px] text-[#0B1F3A]">
                    {language === 'ta'
                      ? 'தவணை தவறுதல் மற்றும் சட்ட அறிவிப்பு கட்டணங்கள்'
                      : 'Delinquent Notice & Collection Handling Charges'}
                  </div>
                  <div className="divide-y divide-gray-100">
                    {delinquentCharges.map((item) => (
                      <div
                        key={item.rule}
                        className="px-3.5 py-2 flex flex-col sm:flex-row sm:items-center justify-between gap-1 text-[11px]"
                      >
                        <span className="text-gray-700">
                          <strong className="text-[#0B1F3A]">Rule {item.rule}:</strong>{' '}
                          {item.description}
                        </span>
                        <span className="font-mono font-bold text-[#0B1F3A] shrink-0">
                          {item.fee}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>

                {/* 28 Clauses List */}
                <div className="space-y-2.5 mb-5">
                  {LOAN_TERMS_28_CLAUSES.map((clause) => (
                    <div
                      key={clause.number}
                      className="border border-gray-200 rounded-xl p-3 bg-white space-y-1.5"
                    >
                      <div className="flex items-start gap-2">
                        <span className="w-5 h-5 rounded-full bg-[#0B1F3A] text-white flex items-center justify-center text-[10px] font-bold shrink-0 mt-0.5">
                          {clause.number}
                        </span>
                        <div>
                          <h4 className="font-bold text-[#0B1F3A] text-xs">
                            {language === 'ta' ? clause.titleTa : clause.titleEn}
                          </h4>
                          {language === 'bilingual' && (
                            <p className="text-[10px] font-semibold text-gray-500">
                              {clause.titleTa}
                            </p>
                          )}
                        </div>
                      </div>
                      <div className="pl-7 text-[11px] leading-relaxed text-gray-700">
                        {language === 'en' && <p>{clause.textEn}</p>}
                        {language === 'ta' && <p>{clause.textTa}</p>}
                        {language === 'bilingual' && (
                          <div className="grid grid-cols-1 md:grid-cols-2 gap-3 pt-1">
                            <div className="md:border-r md:border-gray-200 md:pr-3">
                              <span className="text-[9px] uppercase font-bold text-gray-400 block mb-0.5">
                                English
                              </span>
                              <p>{clause.textEn}</p>
                            </div>
                            <div>
                              <span className="text-[9px] uppercase font-bold text-gray-400 block mb-0.5">
                                தமிழ்
                              </span>
                              <p>{clause.textTa}</p>
                            </div>
                          </div>
                        )}
                      </div>
                    </div>
                  ))}
                </div>

                {/* IT Act 2000 Electronic Record Declarations */}
                <div className="p-4 bg-gray-50 border border-gray-200 rounded-2xl space-y-2.5">
                  <div className="flex items-center justify-between gap-2 pb-1 border-b border-gray-200">
                    <span className="font-bold text-[#0B1F3A] text-xs flex items-center gap-1.5">
                      <ShieldCheck size={14} className="text-[#D4AF37]" />
                      {language === 'ta'
                        ? 'தகவல் தொழில்நுட்பச் சட்டம் 2000 - மின்னணு உறுதிமொழிகள்'
                        : 'Information Technology Act, 2000 Electronic Declarations'}
                    </span>
                    <span className="text-[10px] font-mono text-emerald-800 font-bold bg-emerald-50 px-2 py-0.5 rounded border border-emerald-200">
                      IT Act 2000 Compliant
                    </span>
                  </div>
                  {declarations.map((dec) => (
                    <div
                      key={dec.clauseNo}
                      className="flex items-start gap-2 text-[11px] leading-relaxed text-gray-700"
                    >
                      <span className="w-4 h-4 rounded-full bg-gray-300 text-gray-800 flex items-center justify-center text-[9px] font-bold shrink-0 mt-0.5">
                        {dec.clauseNo}
                      </span>
                      <p>{dec.text}</p>
                    </div>
                  ))}
                </div>
              </section>
            )}

            {/* Signature Blocks */}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 sm:gap-6 pt-5 border-t-2 border-[#0B1F3A] text-center">
              <div className="border border-gray-300 rounded-xl p-3 min-h-[148px] flex flex-col justify-between bg-gray-50/40">
                <span className="text-[9px] font-bold uppercase text-gray-500">
                  Borrower Acceptance Signature
                </span>
                <div className="border-b border-dashed border-gray-400 my-auto py-1 text-[10px] text-gray-400 italic">
                  Sign Above
                </div>
                <strong className="text-[#0B1F3A] truncate">{loan.customerName}</strong>
              </div>

              <div className="border border-gray-300 rounded-xl p-3 min-h-[148px] flex flex-col justify-between bg-gray-50/40">
                <span className="text-[9px] font-bold uppercase text-gray-500">
                  Co-Applicant / Guarantor Signature
                </span>
                <div className="border-b border-dashed border-gray-400 my-auto py-1 text-[10px] text-gray-400 italic">
                  Sign Above
                </div>
                <strong className="text-gray-700 truncate">
                  {loan.coApplicant?.fullName || '—'}
                </strong>
              </div>

              <div className="border-2 border-[#0B1F3A] rounded-xl p-3 min-h-[148px] flex flex-col justify-between items-center bg-[#FFFDF7]">
                <span className="text-[9px] font-bold uppercase text-[#0B1F3A]">
                  Authorized Signatory
                </span>
                <img
                  src={OFFICIAL_SEAL_URL}
                  alt="Golden Leaf Finance Official Seal"
                  className="w-20 h-20 object-contain my-1 pointer-events-none select-none"
                />
                <strong className="text-[#0B1F3A] truncate max-w-full">
                  For Goldenleaf Finance Limited
                </strong>
              </div>
            </div>
          </div>
        </motion.div>
      </div>
    </AnimatePresence>
  );
};
