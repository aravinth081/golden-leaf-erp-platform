// ──────────────────────────────────────────────────
// Golden Leaf Finance — Sanction Letter & Terms Document Viewer
// Production-Ready • Bilingual (English & தமிழ்) • Print-Optimized
// Source of Truth: IDFC FIRST Bank Vyapaar Vriddhi Master Sanction Letter
// ──────────────────────────────────────────────────

import React, { useState, useMemo, useRef } from 'react';
import {
  Printer, Globe, ShieldCheck,
  FileText, Edit3, X,
  AlertTriangle, SlidersHorizontal,
  ChevronDown, ChevronUp,
  Search, ChevronsUpDown, Scale
} from 'lucide-react';
import {
  LOAN_TERMS_28_CLAUSES,
  ELECTRONIC_RECORD_DECLARATIONS,
  DELINQUENT_HANDLING_CHARGES,
  SANCTION_TEMPLATE_METADATA,
} from '../../../data/loanTermsData';
import {
  type DocumentLanguage,
  type DocumentViewSection,
  type SanctionLetterRecord,
} from '../../../types/sanctionLetter.types';
import { OFFICIAL_SEAL_URL } from '../../../utils/officialSealDataUrl';

const formatOrdinal = (day: number): string => {
  const n = Math.trunc(Math.abs(day));
  const mod100 = n % 100;
  if (mod100 >= 11 && mod100 <= 13) return `${n}th`;
  switch (n % 10) {
    case 1:
      return `${n}st`;
    case 2:
      return `${n}nd`;
    case 3:
      return `${n}rd`;
    default:
      return `${n}th`;
  }
};

interface SanctionLetterViewerProps {
  initialData?: Partial<SanctionLetterRecord>;
  onClose?: () => void;
  isModal?: boolean;
}

export const SanctionLetterViewer: React.FC<SanctionLetterViewerProps> = ({
  initialData,
  onClose,
  isModal = false,
}) => {
  const [language, setLanguage] = useState<DocumentLanguage>('en');
  const [activeSection, setActiveSection] = useState<DocumentViewSection>('all');
  const [isCustomizeOpen, setIsCustomizeOpen] = useState(false);
  const [collapsedClauses, setCollapsedClauses] = useState<Record<number, boolean>>({});
  const [clauseSearch, setClauseSearch] = useState('');

  // Default initial data populated from the user's reference loan
  const [docData, setDocData] = useState<SanctionLetterRecord>(() => {
    const defaultSample = SANCTION_TEMPLATE_METADATA.sampleApplicantEn;
    return {
      loanAccountNo: initialData?.loanAccountNo || defaultSample.loanAccountNo,
      applicationFormNo: initialData?.applicationFormNo || defaultSample.loanAccountNo,
      applicationDate: initialData?.applicationDate || defaultSample.applicationDate,
      sanctionDate: initialData?.sanctionDate || defaultSample.applicationDate,
      place: initialData?.place || defaultSample.place,
      branchName: initialData?.branchName || 'Gobichettipalayam Branch',
      branchCode: initialData?.branchCode || 'BR-04',

      applicantName: initialData?.applicantName || defaultSample.applicantName,
      applicantPhone: initialData?.applicantPhone || '+91 98421 78901',
      applicantAddress: initialData?.applicantAddress || '42, Cutcherry Street, Gobichettipalayam, Erode - 638452',
      applicantPan: initialData?.applicantPan || 'ABCDE1234F',
      applicantAadhaarMasked: initialData?.applicantAadhaarMasked || 'XXXX-XXXX-9012',

      coApplicant1Name: initialData?.coApplicant1Name || defaultSample.coApplicant1Name,
      coApplicant1Relation: initialData?.coApplicant1Relation || 'Spouse',
      coApplicant2Name: initialData?.coApplicant2Name || 'None',
      coApplicant2Relation: initialData?.coApplicant2Relation || '—',

      loanProduct: initialData?.loanProduct || 'Vyapaar Vriddhi Loan / Business Loan',
      loanPurpose: initialData?.loanPurpose || defaultSample.loanPurpose,
      fixedRoi: initialData?.fixedRoi ?? defaultSample.fixedRoi,
      loanAmount: initialData?.loanAmount ?? defaultSample.loanAmount,
      tenureMonths: initialData?.tenureMonths ?? defaultSample.tenureMonths,
      numberOfEmis: initialData?.numberOfEmis ?? defaultSample.noOfEmis,
      tentativeEmiAmount: initialData?.tentativeEmiAmount ?? defaultSample.tentativeEmi,

      documentationCharges: initialData?.documentationCharges ?? defaultSample.docCharges,
      gstOnCharges: initialData?.gstOnCharges ?? defaultSample.gstCharges,
      lifeInsurancePremium: initialData?.lifeInsurancePremium ?? defaultSample.lifeInsurance,
      generalInsurancePremium: initialData?.generalInsurancePremium ?? defaultSample.generalInsurance,
      stampDutyCharges: initialData?.stampDutyCharges ?? defaultSample.stampDuty,
      totalChargesDeducted: initialData?.totalChargesDeducted ?? defaultSample.totalDeductions,
      existingLoanForeclosureAmount: initialData?.existingLoanForeclosureAmount ?? defaultSample.foreclosureAmount,
      netDisbursementAmount: initialData?.netDisbursementAmount ?? defaultSample.netDisbursement,

      repaymentMode: initialData?.repaymentMode || defaultSample.repaymentMode,
      repaymentFrequency: initialData?.repaymentFrequency || defaultSample.repaymentFrequency,
      emiDueDate: initialData?.emiDueDate ?? defaultSample.emiDueDate,
      moratorium: initialData?.moratorium || 'NO (Not Applicable)',

      penalChargesText: initialData?.penalChargesText || defaultSample.penalCharges,
      chequeBounceChargesText: initialData?.chequeBounceChargesText || defaultSample.bounceCharges,
      swapChargesText: initialData?.swapChargesText || defaultSample.swapCharges,
      foreclosureChargesText: initialData?.foreclosureChargesText || defaultSample.foreclosureCharges,
      foreclosureLockInDays: initialData?.foreclosureLockInDays ?? defaultSample.lockInDays,
      partPaymentChargesText: initialData?.partPaymentChargesText || defaultSample.partPaymentCharges,

      authorisedOfficerName: initialData?.authorisedOfficerName || defaultSample.authorisedOfficer,
      authorisedOfficerEmpId: initialData?.authorisedOfficerEmpId || defaultSample.authorisedOfficerEmpId,

      isElectronicallySigned: true,
      eSignTimestamp: '30/07/2025 04:45 PM IST',
      eSignOtpReference: 'OTP-VERIFIED-984210',
      eSignSignerName: initialData?.applicantName || defaultSample.applicantName,
    };
  });

  const printableRef = useRef<HTMLDivElement>(null);

  // Print Action
  const handlePrint = () => {
    window.print();
  };

  // Recalculate net disbursal on customize
  const handleUpdateFinancials = (amount: number, doc: number, gst: number, life: number, gen: number, fore: number) => {
    const totalDeductions = doc + gst + life + gen;
    const net = amount - totalDeductions - fore;
    setDocData((prev) => ({
      ...prev,
      loanAmount: amount,
      documentationCharges: doc,
      gstOnCharges: gst,
      lifeInsurancePremium: life,
      generalInsurancePremium: gen,
      existingLoanForeclosureAmount: fore,
      totalChargesDeducted: totalDeductions,
      netDisbursementAmount: net,
    }));
  };

  const filteredClauses = useMemo(() => {
    const q = clauseSearch.trim().toLowerCase();
    if (!q) return LOAN_TERMS_28_CLAUSES;
    return LOAN_TERMS_28_CLAUSES.filter(
      (c) =>
        c.number.toString() === q ||
        c.titleEn.toLowerCase().includes(q) ||
        c.titleTa.toLowerCase().includes(q) ||
        c.textEn.toLowerCase().includes(q) ||
        c.textTa.toLowerCase().includes(q)
    );
  }, [clauseSearch]);

  const allClausesCollapsed =
    filteredClauses.length > 0 && filteredClauses.every((c) => Boolean(collapsedClauses[c.number]));

  const toggleAllClauses = () => {
    if (allClausesCollapsed) {
      setCollapsedClauses({});
    } else {
      const next: Record<number, boolean> = {};
      filteredClauses.forEach((c) => {
        next[c.number] = true;
      });
      setCollapsedClauses(next);
    }
  };

  return (
    <div className="w-full max-w-[1200px] mx-auto space-y-4">
      {/* ─── Top Control Toolbar (Hidden in Print) ─── */}
      <div className="print:hidden bg-white rounded-2xl border border-slate-200/90 shadow-xs p-3.5 sm:p-4 flex flex-col gap-3">
        {/* Row 1: Language Switcher & Print/Customize Actions */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          {/* Language Switcher */}
          <div className="inline-flex items-center gap-1 p-1 bg-slate-100/90 rounded-xl border border-slate-200 flex-wrap">
            <button
              type="button"
              onClick={() => setLanguage('en')}
              className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer ${
                language === 'en'
                  ? 'bg-[#0B1F3A] text-white shadow-xs'
                  : 'text-slate-600 hover:text-[#0B1F3A]'
              }`}
            >
              <span
                className={`px-1 py-0.2 rounded text-[9.5px] font-manrope font-extrabold leading-tight ${
                  language === 'en' ? 'bg-[#D4AF37] text-[#0B1F3A]' : 'bg-slate-200 text-slate-700'
                }`}
              >
                EN
              </span>
              <span>English</span>
            </button>
            <button
              type="button"
              onClick={() => setLanguage('ta')}
              className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer ${
                language === 'ta'
                  ? 'bg-[#0B1F3A] text-white shadow-xs'
                  : 'text-slate-600 hover:text-[#0B1F3A]'
              }`}
            >
              <span
                className={`px-1 py-0.2 rounded text-[9.5px] font-bold leading-tight ${
                  language === 'ta' ? 'bg-[#D4AF37] text-[#0B1F3A]' : 'bg-slate-200 text-slate-700'
                }`}
              >
                த
              </span>
              <span>தமிழ் (Tamil)</span>
            </button>
            <button
              type="button"
              onClick={() => setLanguage('bilingual')}
              className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer ${
                language === 'bilingual'
                  ? 'bg-[#0B1F3A] text-white shadow-xs'
                  : 'text-slate-600 hover:text-[#0B1F3A]'
              }`}
            >
              <Globe size={13} className={language === 'bilingual' ? 'text-[#D4AF37]' : 'text-slate-500'} />
              <span>Bilingual (இருமொழி)</span>
            </button>
          </div>

          {/* Actions */}
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setIsCustomizeOpen(!isCustomizeOpen)}
              className={`h-9 px-3.5 rounded-xl text-xs font-bold transition-all cursor-pointer inline-flex items-center gap-1.5 whitespace-nowrap border ${
                isCustomizeOpen
                  ? 'bg-[#FAF8F3] text-[#0B1F3A] border-[#D4AF37]'
                  : 'bg-slate-50 hover:bg-slate-100 text-[#0B1F3A] border-slate-200'
              }`}
              title="Edit Sanction Letter Parameters"
            >
              <Edit3 size={14} className={isCustomizeOpen ? 'text-[#D4AF37]' : 'text-slate-500'} />
              <span>Customize</span>
            </button>

            <button
              type="button"
              onClick={handlePrint}
              className="h-9 px-4 rounded-xl bg-[#0B1F3A] hover:bg-[#163864] text-white text-xs font-bold shadow-xs inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer transition-colors"
            >
              <Printer size={14} className="text-[#D4AF37]" />
              <span>Print Official Doc</span>
            </button>

            {isModal && onClose && (
              <button
                type="button"
                onClick={onClose}
                className="h-9 w-9 rounded-xl hover:bg-slate-100 text-slate-400 hover:text-[#0B1F3A] transition-colors cursor-pointer inline-flex items-center justify-center"
                title="Close"
              >
                <X size={18} />
              </button>
            )}
          </div>
        </div>

        {/* Row 2: Section Navigator & Reference Summary */}
        <div className="pt-2.5 border-t border-slate-100 flex items-center justify-between gap-2 flex-wrap">
          <div className="flex items-center gap-1.5 flex-wrap text-xs">
            {[
              { id: 'all', label: language === 'ta' ? 'முழு ஆவணம்' : 'All Sections' },
              { id: 'schedule', label: language === 'ta' ? 'கட்டண அட்டவணை' : 'Schedule of Charges' },
              { id: 'clauses', label: language === 'ta' ? '28 விதிகள்' : '28 Terms & Clauses' },
              { id: 'signatures', label: language === 'ta' ? 'கையொப்பங்கள்' : 'Execution & Signatures' },
            ].map((sec) => (
              <button
                key={sec.id}
                type="button"
                onClick={() => setActiveSection(sec.id as DocumentViewSection)}
                className={`px-3 py-1.5 rounded-lg font-semibold transition-all cursor-pointer whitespace-nowrap border ${
                  activeSection === sec.id
                    ? 'bg-[#0B1F3A] text-white border-[#0B1F3A] shadow-2xs'
                    : 'bg-slate-50 hover:bg-slate-100 text-slate-600 border-slate-200'
                }`}
              >
                {sec.label}
              </button>
            ))}
          </div>

          <div className="text-[11px] font-manrope tabular-nums font-semibold text-slate-500 hidden sm:flex items-center gap-2">
            <span>
              A/C: <strong className="text-[#0B1F3A]">{docData.loanAccountNo}</strong>
            </span>
            <span className="text-slate-300">•</span>
            <span>{docData.sanctionDate}</span>
          </div>
        </div>
      </div>

      {/* ─── Parameter Customizer Drawer (Hidden in Print) ─── */}
      {isCustomizeOpen && (
        <div className="print:hidden bg-[#FAF8F3] border border-[#E6D5A7] rounded-2xl p-4 sm:p-5 text-xs space-y-3 shadow-xs">
          <div className="flex items-center justify-between border-b border-[#E6D5A7]/60 pb-2.5">
            <span className="font-bold text-[#0B1F3A] flex items-center gap-1.5">
              <SlidersHorizontal size={14} className="text-[#D4AF37]" />
              <span>Live Sanction Letter Parameters Editor</span>
            </span>
            <button
              type="button"
              onClick={() => setIsCustomizeOpen(false)}
              className="p-1 rounded-lg text-slate-500 hover:text-[#0B1F3A] hover:bg-white transition-colors cursor-pointer"
              title="Close editor"
            >
              <X size={14} />
            </button>
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            <div>
              <label className="block text-[10px] font-bold text-slate-500 uppercase tracking-wider mb-1">Applicant Name</label>
              <input
                type="text"
                value={docData.applicantName}
                onChange={(e) => setDocData({ ...docData, applicantName: e.target.value })}
                className="w-full h-9 px-2.5 bg-white border border-slate-300 focus:border-[#D4AF37] rounded-lg text-xs font-medium text-[#0B1F3A] outline-none"
              />
            </div>
            <div>
              <label className="block text-[10px] font-bold text-slate-500 uppercase tracking-wider mb-1">Co-Applicant 1</label>
              <input
                type="text"
                value={docData.coApplicant1Name}
                onChange={(e) => setDocData({ ...docData, coApplicant1Name: e.target.value })}
                className="w-full h-9 px-2.5 bg-white border border-slate-300 focus:border-[#D4AF37] rounded-lg text-xs font-medium text-[#0B1F3A] outline-none"
              />
            </div>
            <div>
              <label className="block text-[10px] font-bold text-slate-500 uppercase tracking-wider mb-1">Loan Account No</label>
              <input
                type="text"
                value={docData.loanAccountNo}
                onChange={(e) => setDocData({ ...docData, loanAccountNo: e.target.value })}
                className="w-full h-9 px-2.5 bg-white border border-slate-300 focus:border-[#D4AF37] rounded-lg text-xs font-semibold font-manrope tabular-nums text-[#0B1F3A] outline-none"
              />
            </div>
            <div>
              <label className="block text-[10px] font-bold text-slate-500 uppercase tracking-wider mb-1">Branch &amp; Place</label>
              <input
                type="text"
                value={docData.place}
                onChange={(e) => setDocData({ ...docData, place: e.target.value })}
                className="w-full h-9 px-2.5 bg-white border border-slate-300 focus:border-[#D4AF37] rounded-lg text-xs font-medium text-[#0B1F3A] outline-none"
              />
            </div>
            <div>
              <label className="block text-[10px] font-bold text-slate-500 uppercase tracking-wider mb-1">Loan Amount (A)</label>
              <input
                type="number"
                value={docData.loanAmount}
                onChange={(e) => {
                  const val = parseFloat(e.target.value) || 0;
                  handleUpdateFinancials(
                    val,
                    docData.documentationCharges,
                    docData.gstOnCharges,
                    docData.lifeInsurancePremium,
                    docData.generalInsurancePremium,
                    docData.existingLoanForeclosureAmount
                  );
                }}
                className="w-full h-9 px-2.5 bg-white border border-slate-300 focus:border-[#D4AF37] rounded-lg text-xs font-bold font-manrope tabular-nums text-emerald-800 outline-none"
              />
            </div>
            <div>
              <label className="block text-[10px] font-bold text-slate-500 uppercase tracking-wider mb-1">Fixed ROI (%)</label>
              <input
                type="number"
                step="0.1"
                value={docData.fixedRoi}
                onChange={(e) => setDocData({ ...docData, fixedRoi: parseFloat(e.target.value) || 0 })}
                className="w-full h-9 px-2.5 bg-white border border-slate-300 focus:border-[#D4AF37] rounded-lg text-xs font-semibold font-manrope tabular-nums text-[#0B1F3A] outline-none"
              />
            </div>
            <div>
              <label className="block text-[10px] font-bold text-slate-500 uppercase tracking-wider mb-1">Tenure (Months)</label>
              <input
                type="number"
                value={docData.tenureMonths}
                onChange={(e) => setDocData({ ...docData, tenureMonths: parseInt(e.target.value) || 0, numberOfEmis: parseInt(e.target.value) || 0 })}
                className="w-full h-9 px-2.5 bg-white border border-slate-300 focus:border-[#D4AF37] rounded-lg text-xs font-semibold font-manrope tabular-nums text-[#0B1F3A] outline-none"
              />
            </div>
            <div>
              <label className="block text-[10px] font-bold text-slate-500 uppercase tracking-wider mb-1">Tentative EMI (₹)</label>
              <input
                type="number"
                value={docData.tentativeEmiAmount}
                onChange={(e) => setDocData({ ...docData, tentativeEmiAmount: parseFloat(e.target.value) || 0 })}
                className="w-full h-9 px-2.5 bg-white border border-slate-300 focus:border-[#D4AF37] rounded-lg text-xs font-bold font-manrope tabular-nums text-[#0B1F3A] outline-none"
              />
            </div>
            <div>
              <label className="block text-[10px] font-bold text-slate-500 uppercase tracking-wider mb-1">Doc &amp; Enrolment Fee</label>
              <input
                type="number"
                value={docData.documentationCharges}
                onChange={(e) => {
                  const val = parseFloat(e.target.value) || 0;
                  const gst = Math.round(val * 0.18);
                  handleUpdateFinancials(
                    docData.loanAmount,
                    val,
                    gst,
                    docData.lifeInsurancePremium,
                    docData.generalInsurancePremium,
                    docData.existingLoanForeclosureAmount
                  );
                }}
                className="w-full h-9 px-2.5 bg-white border border-slate-300 focus:border-[#D4AF37] rounded-lg text-xs font-semibold font-manrope tabular-nums text-[#0B1F3A] outline-none"
              />
            </div>
            <div>
              <label className="block text-[10px] font-bold text-slate-500 uppercase tracking-wider mb-1">Life Insurance Premium</label>
              <input
                type="number"
                value={docData.lifeInsurancePremium}
                onChange={(e) => {
                  const val = parseFloat(e.target.value) || 0;
                  handleUpdateFinancials(
                    docData.loanAmount,
                    docData.documentationCharges,
                    docData.gstOnCharges,
                    val,
                    docData.generalInsurancePremium,
                    docData.existingLoanForeclosureAmount
                  );
                }}
                className="w-full h-9 px-2.5 bg-white border border-slate-300 focus:border-[#D4AF37] rounded-lg text-xs font-semibold font-manrope tabular-nums text-[#0B1F3A] outline-none"
              />
            </div>
            <div>
              <label className="block text-[10px] font-bold text-slate-500 uppercase tracking-wider mb-1">General Insurance</label>
              <input
                type="number"
                value={docData.generalInsurancePremium}
                onChange={(e) => {
                  const val = parseFloat(e.target.value) || 0;
                  handleUpdateFinancials(
                    docData.loanAmount,
                    docData.documentationCharges,
                    docData.gstOnCharges,
                    docData.lifeInsurancePremium,
                    val,
                    docData.existingLoanForeclosureAmount
                  );
                }}
                className="w-full h-9 px-2.5 bg-white border border-slate-300 focus:border-[#D4AF37] rounded-lg text-xs font-semibold font-manrope tabular-nums text-[#0B1F3A] outline-none"
              />
            </div>
            <div>
              <label className="block text-[10px] font-bold text-slate-500 uppercase tracking-wider mb-1">Net Disbursal (Auto)</label>
              <div className="h-9 px-2.5 flex items-center bg-emerald-50 border border-emerald-300 rounded-lg text-xs font-extrabold text-emerald-900 font-manrope tabular-nums">
                ₹{docData.netDisbursementAmount.toLocaleString('en-IN')}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ─── PRINTABLE DOCUMENT CONTAINER ─── */}
      <div
        ref={printableRef}
        id="sanction-letter-print-area"
        className="bg-white rounded-2xl border border-slate-200/90 shadow-[0_6px_28px_rgba(11,31,58,0.06)] p-6 sm:p-10 lg:p-12 text-[#0B1F3A] [font-family:'Inter','Plus_Jakarta_Sans','Noto_Sans_Tamil',system-ui,sans-serif] relative overflow-hidden print:border-none print:shadow-none print:p-0 print:m-0"
      >
        {/* Subtle Print/Document Watermark */}
        <div className="absolute inset-0 flex items-center justify-center pointer-events-none opacity-[0.022] select-none">
          <span className="text-7xl sm:text-8xl font-extrabold rotate-[-28deg] tracking-widest text-[#0B1F3A] font-display">
            GOLDEN LEAF FINANCE
          </span>
        </div>

        {/* ─── DOCUMENT HEADER / FORMAL NBFC LETTERHEAD ─── */}
        <header className="border-b-2 border-[#0B1F3A] pb-6 mb-6 relative z-10">
          <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-5">
            <div className="flex items-start gap-3.5">
              <div className="w-12 h-12 sm:w-14 sm:h-14 rounded-xl bg-[#FAF8F3] border border-[#E6D5A7] p-1.5 flex items-center justify-center shrink-0 shadow-2xs">
                <img
                  src="/logo-icon.png"
                  alt="Golden Leaf Finance"
                  className="w-full h-full object-contain"
                />
              </div>
              <div className="space-y-1">
                <h1 className="font-display text-xl sm:text-[23px] font-extrabold tracking-tight text-[#0B1F3A] uppercase leading-tight">
                  {language === 'ta' ? SANCTION_TEMPLATE_METADATA.companyNameTa : SANCTION_TEMPLATE_METADATA.companyNameEn}
                </h1>
                <p className="text-xs font-semibold text-slate-600 font-manrope tabular-nums">
                  {language === 'ta' ? SANCTION_TEMPLATE_METADATA.companyRegTa : SANCTION_TEMPLATE_METADATA.companyRegEn}
                </p>
                <p className="text-[11.5px] text-slate-500 max-w-xl leading-relaxed">
                  {language === 'ta' ? SANCTION_TEMPLATE_METADATA.registeredOfficeTa : SANCTION_TEMPLATE_METADATA.registeredOfficeEn}
                </p>
                <p className="text-[11.5px] text-slate-500 font-manrope tabular-nums">
                  Customer Care / வாடிக்கையாளர் சேவை:{' '}
                  <strong className="text-[#0B1F3A]">{SANCTION_TEMPLATE_METADATA.customerCareNo}</strong>{' '}
                  <span className="text-slate-300">|</span> Email:{' '}
                  <strong className="text-[#0B1F3A]">{SANCTION_TEMPLATE_METADATA.contactEmail}</strong>
                </p>
              </div>
            </div>

            <div className="sm:text-right shrink-0 bg-[#FAF8F3] border border-[#E6D5A7] rounded-xl px-4 py-3 min-w-[215px]">
              <span className="inline-block px-2.5 py-0.5 rounded text-[10px] font-bold uppercase tracking-wider bg-[#0B1F3A] text-[#F5D061] mb-1.5">
                Loan Sanction Reference
              </span>
              <div className="font-manrope tabular-nums text-[13px] font-extrabold text-[#0B1F3A]">
                A/C: {docData.loanAccountNo}
              </div>
              <div className="text-xs text-slate-600 font-manrope tabular-nums mt-0.5">
                Date / தேதி: <strong className="text-[#0B1F3A]">{docData.sanctionDate}</strong>
              </div>
              <div className="text-xs text-slate-600 mt-0.5">
                Place / இடம்: <strong className="text-[#0B1F3A]">{docData.place}</strong>
              </div>
            </div>
          </div>

          {/* Document Title Banner */}
          <div className="mt-5 pt-4 border-t border-[#E6D5A7]/70 text-center">
            <h2 className="font-display text-base sm:text-[17px] font-extrabold uppercase tracking-[0.04em] text-[#0B1F3A] leading-snug">
              {language === 'ta' ? (
                <>அட்டவணை / அனுமதி கடிதம் / மிக முக்கியமான ஆவணம் (MID)</>
              ) : language === 'bilingual' ? (
                <>
                  SCHEDULE OF CHARGES / SANCTION LETTER / MOST IMPORTANT DOCUMENT (MID)
                  <span className="block text-[13px] font-bold text-[#7A5A0B] mt-1 tracking-normal">
                    அட்டவணை / கடன் அனுமதி கடிதம் / மிக முக்கியமான ஆவணம்
                  </span>
                </>
              ) : (
                <>SCHEDULE OF CHARGES CUM SANCTION LETTER / MOST IMPORTANT DOCUMENT (MID)</>
              )}
            </h2>
            <p className="text-xs text-slate-600 mt-1 font-medium font-manrope tabular-nums">
              {language === 'ta'
                ? `${docData.loanProduct} — பொருந்தக்கூடிய விதிகள் மற்றும் நிபந்தனைகள் (விண்ணப்ப எண்: ${docData.loanAccountNo})`
                : `Terms & Conditions Applicable to ${docData.loanProduct} (Application No: ${docData.loanAccountNo})`}
            </p>
          </div>
        </header>

        {/* ─── PREAMBLE NOTE (Insurance & Regulatory Note) ─── */}
        <div className="relative z-10 p-4 bg-[#FAF8F3] border border-[#E6D5A7]/80 rounded-xl text-[12.5px] leading-[1.68] text-slate-700 mb-8">
          <p>
            <strong className="text-[#0B1F3A]">
              {language === 'ta' ? 'காப்பீட்டு வழிகாட்டுதல்:' : 'Regulatory Notice & Voluntary Insurance:'}
            </strong>{' '}
            {language === 'ta' ? (
              <>
                காப்பீடு கட்டாயமில்லை என்பதையும், தானாக முன்வந்து அதைத் தேர்வுசெய்யும் வாடிக்கையாளருக்கு மட்டுமே வழங்கப்படும் என்பதையும் கடன் வாங்குபவர் அறிவார். கடன் ரத்து செய்யப்பட்டால், காப்பீட்டு பாலிசியும் காப்பீட்டு நிறுவனத்தால் தானாகவே ரத்து செய்யப்படும். நிறுவனத்தின் வலைத்தளத்தில் (investments-and-insurance) காப்பீட்டு விவரங்களை சரிபார்க்கலாம்.
              </>
            ) : (
              <>
                Borrower is aware that insurance is non-mandatory and offered only to customers who voluntarily choose to opt for the same. In case the loan is cancelled, the insurance policy will also get cancelled automatically by the Insurance Company. Golden Leaf Finance may receive permissible facilitation fees as per prevailing RBI/IRDAI guidelines.
              </>
            )}
          </p>
        </div>

        {/* ─── SECTION 1: SCHEDULE OF CHARGES (MID TABLE) ─── */}
        {(activeSection === 'all' || activeSection === 'schedule') && (
          <section className="relative z-10 space-y-5 mb-9">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 pb-2.5">
              <h3 className="font-display text-sm sm:text-[15px] font-extrabold uppercase tracking-[0.05em] text-[#0B1F3A] flex items-center gap-2">
                <FileText size={16} className="text-[#D4AF37]" />
                <span>
                  {language === 'ta'
                    ? 'பிரிவு 1: கடன் விவரங்கள் மற்றும் கட்டண அட்டவணை'
                    : 'Section 1: Loan Particulars & Schedule of Charges'}
                </span>
              </h3>
              <span className="text-[11px] font-bold text-[#7A5A0B] bg-[#FAF8F3] border border-[#E6D5A7] px-2.5 py-0.5 rounded-full">
                RBI Fair Practices Code Compliant
              </span>
            </div>

            {/* Balanced 10 x 10 Schedule of Charges Table */}
            <div className="border border-slate-300/90 rounded-2xl overflow-hidden shadow-2xs">
              <div className="grid grid-cols-1 md:grid-cols-2 divide-y md:divide-y-0 md:divide-x divide-slate-200">
                {/* Column 1: Loan Details (10 Rows) */}
                <div className="divide-y divide-slate-200/80 flex flex-col">
                  <div className="bg-gradient-to-r from-[#0B1F3A] via-[#12294A] to-[#19355E] border-b-2 border-[#D4AF37]/75 text-white px-4 py-2.5 font-bold text-[11px] uppercase tracking-wider flex justify-between items-center">
                    <span>{language === 'ta' ? 'கடன் விவரங்கள் (Loan Details)' : 'Loan Details'}</span>
                    <span className="text-[10.5px] text-[#F5D061] font-semibold">Particulars</span>
                  </div>

                  <div className="px-4 py-2.5 text-[12.5px] flex justify-between items-center gap-3 bg-[#FAF8F3]/45">
                    <span className="text-slate-600 font-medium">
                      {language === 'ta' ? 'விண்ணப்பதாரர் பெயர்' : 'Name of Applicant'}
                    </span>
                    <strong className="text-[#0B1F3A] font-bold text-right">{docData.applicantName}</strong>
                  </div>

                  <div className="px-4 py-2.5 text-[12.5px] flex justify-between items-center gap-3">
                    <span className="text-slate-600 font-medium">
                      {language === 'ta' ? 'இணை விண்ணப்பதாரர் 1' : 'Name of Co-applicant 1'}
                    </span>
                    <strong className="text-[#0B1F3A] font-semibold text-right">{docData.coApplicant1Name || '—'}</strong>
                  </div>

                  <div className="px-4 py-2.5 text-[12.5px] flex justify-between items-center gap-3 bg-[#FAF8F3]/45">
                    <span className="text-slate-600 font-medium">
                      {language === 'ta' ? 'இணை விண்ணப்பதாரர் 2' : 'Name of Co-applicant 2'}
                    </span>
                    <strong className="text-[#0B1F3A] font-semibold text-right">{docData.coApplicant2Name || 'None'}</strong>
                  </div>

                  <div className="px-4 py-2.5 text-[12.5px] flex justify-between items-center gap-3">
                    <span className="text-slate-600 font-medium">
                      {language === 'ta' ? 'கடன் கணக்கு எண்' : 'Loan Account Number'}
                    </span>
                    <strong className="font-manrope tabular-nums text-[#0B1F3A] font-bold text-right">
                      {docData.loanAccountNo}
                    </strong>
                  </div>

                  <div className="px-4 py-2.5 text-[12.5px] flex justify-between items-center gap-3 bg-[#FAF8F3]/45">
                    <span className="text-slate-600 font-medium">
                      {language === 'ta' ? 'கடன் திட்டம்' : 'Loan Product / Scheme'}
                    </span>
                    <strong className="text-[#0B1F3A] font-semibold text-right">{docData.loanProduct}</strong>
                  </div>

                  <div className="px-4 py-2.5 text-[12.5px] flex justify-between items-center gap-3">
                    <span className="text-slate-600 font-medium">
                      {language === 'ta' ? 'செயல்படும் கிளை' : 'Operating Branch'}
                    </span>
                    <strong className="text-[#0B1F3A] font-semibold text-right">{docData.branchName}</strong>
                  </div>

                  <div className="px-4 py-2.5 text-[12.5px] flex justify-between items-center gap-3 bg-[#FAF8F3]/45">
                    <span className="text-slate-600 font-medium">
                      {language === 'ta' ? 'கடனின் காலம் (மாதங்களில்)' : 'Tenure (in months)'}
                    </span>
                    <strong className="text-[#0B1F3A] font-semibold font-manrope tabular-nums text-right">
                      {docData.tenureMonths} Months
                    </strong>
                  </div>

                  <div className="px-4 py-2.5 text-[12.5px] flex justify-between items-center gap-3">
                    <span className="text-slate-600 font-medium">
                      {language === 'ta' ? 'இஎம்ஐ தவணைகளின் எண்ணிக்கை' : 'No. of EMIs'}
                    </span>
                    <strong className="text-[#0B1F3A] font-semibold font-manrope tabular-nums text-right">
                      {docData.numberOfEmis}
                    </strong>
                  </div>

                  <div className="px-4 py-2.5 text-[12.5px] flex justify-between items-center gap-3 bg-[#FAF8F3]/45">
                    <span className="text-slate-600 font-medium">
                      {language === 'ta' ? 'மாதாந்திர தவணைத் தொகை (தோராயமாக)' : 'Tentative Monthly EMI'}
                    </span>
                    <strong className="text-[#0B1F3A] font-extrabold text-[13.5px] font-manrope tabular-nums text-right">
                      ₹{docData.tentativeEmiAmount.toLocaleString('en-IN')}.00
                    </strong>
                  </div>

                  <div className="px-4 py-3 text-[12.5px] flex justify-between items-center gap-3 mt-auto">
                    <span className="text-slate-600 font-medium shrink-0">
                      {language === 'ta' ? 'கடன் நோக்கம் / பயன்பாடு' : 'Loan Purpose / End Use'}
                    </span>
                    <strong className="text-[#0B1F3A] uppercase font-semibold text-right">
                      {docData.loanPurpose}
                    </strong>
                  </div>
                </div>

                {/* Column 2: Rate and Charges (10 Rows) */}
                <div className="divide-y divide-slate-200/80 flex flex-col">
                  <div className="bg-gradient-to-r from-[#0B1F3A] via-[#12294A] to-[#19355E] border-b-2 border-[#D4AF37]/75 text-white px-4 py-2.5 font-bold text-[11px] uppercase tracking-wider flex justify-between items-center">
                    <span>{language === 'ta' ? 'விகிதம் & கட்டணங்கள் (Rate & Charges)' : 'Rate and Charges'}</span>
                    <span className="text-[10.5px] text-[#F5D061] font-semibold">Amount (INR)</span>
                  </div>

                  <div className="px-4 py-2.5 text-[12.5px] flex justify-between items-center gap-3 bg-[#FAF8F3]/45">
                    <span className="text-slate-600 font-medium">
                      {language === 'ta' ? 'நிலையான வட்டி விகிதம் (Fixed ROI)' : 'Fixed ROI (%)'}
                    </span>
                    <strong className="text-emerald-700 font-bold font-manrope tabular-nums">
                      {docData.fixedRoi}% p.a.
                    </strong>
                  </div>

                  <div className="px-4 py-2.5 text-[12.5px] flex justify-between items-center gap-3">
                    <span className="text-[#0B1F3A] font-bold">
                      {language === 'ta' ? 'கடன் அனுமதித் தொகை (A)' : 'Loan Amount Sanctioned (A)'}
                    </span>
                    <strong className="text-emerald-800 font-extrabold text-[13.5px] font-manrope tabular-nums">
                      ₹{docData.loanAmount.toLocaleString('en-IN')}.00
                    </strong>
                  </div>

                  <div className="px-4 py-2.5 text-[12.5px] flex justify-between items-center gap-3 bg-[#FAF8F3]/45">
                    <span className="text-slate-600 font-medium">
                      {language === 'ta' ? 'ஆவண & சேர்க்கைக் கட்டணங்கள்' : 'Documentation & Enrolment Charges'}
                    </span>
                    <span className="font-manrope tabular-nums font-medium text-[#0B1F3A]">
                      ₹{docData.documentationCharges.toLocaleString('en-IN')}.00
                    </span>
                  </div>

                  <div className="px-4 py-2.5 text-[12.5px] flex justify-between items-center gap-3">
                    <span className="text-slate-600 font-medium">
                      {language === 'ta' ? 'மேற்குறிப்பிட்டவற்றிற்கான GST (18%)' : 'GST on Documentation (18%)'}
                    </span>
                    <span className="font-manrope tabular-nums font-medium text-[#0B1F3A]">
                      ₹{docData.gstOnCharges.toLocaleString('en-IN')}.00
                    </span>
                  </div>

                  <div className="px-4 py-2.5 text-[12.5px] flex justify-between items-center gap-3 bg-[#FAF8F3]/45">
                    <span className="text-slate-600 font-medium">
                      {language === 'ta' ? 'ஆயுள் காப்பீட்டு பிரீமியம்' : 'Life Insurance Premium'}
                    </span>
                    <span className="font-manrope tabular-nums font-medium text-[#0B1F3A]">
                      ₹{docData.lifeInsurancePremium.toLocaleString('en-IN')}.00
                    </span>
                  </div>

                  <div className="px-4 py-2.5 text-[12.5px] flex justify-between items-center gap-3">
                    <span className="text-slate-600 font-medium">
                      {language === 'ta' ? 'பொதுக் காப்பீட்டு பிரீமியம்' : 'General Insurance Premium'}
                    </span>
                    <span className="font-manrope tabular-nums font-medium text-[#0B1F3A]">
                      ₹{docData.generalInsurancePremium.toLocaleString('en-IN')}.00
                    </span>
                  </div>

                  <div className="px-4 py-2.5 text-[12.5px] flex justify-between items-center gap-3 bg-[#FAF8F3]/45">
                    <span className="text-slate-600 font-medium">
                      {language === 'ta' ? 'முத்திரைத்தாள் கட்டணம்' : 'Stamp Duty Charges'}
                    </span>
                    <span className="font-manrope tabular-nums font-medium text-[#0B1F3A]">
                      ₹{docData.stampDutyCharges.toLocaleString('en-IN')}.00
                    </span>
                  </div>

                  <div className="px-4 py-2.5 text-[12.5px] flex justify-between items-center gap-3 bg-rose-50/55">
                    <span className="text-rose-900 font-bold">
                      {language === 'ta' ? 'மொத்தப் பிடித்தங்கள் (B)' : 'Total Charges Deducted (B)'}
                    </span>
                    <strong className="text-rose-700 font-manrope tabular-nums font-bold">
                      ₹{docData.totalChargesDeducted.toLocaleString('en-IN')}.00
                    </strong>
                  </div>

                  <div className="px-4 py-2.5 text-[12.5px] flex justify-between items-center gap-3">
                    <span className="text-slate-600 font-medium">
                      {language === 'ta' ? 'முந்தைய கடன் முடித்தல் தொகை (C)' : 'Foreclosure of Existing Loan (C)'}
                    </span>
                    <span className="font-manrope tabular-nums font-medium text-[#0B1F3A]">
                      ₹{docData.existingLoanForeclosureAmount.toLocaleString('en-IN')}.00
                    </span>
                  </div>

                  <div className="px-4 py-3 text-[12.5px] flex justify-between items-center gap-3 bg-emerald-50/85 border-t-2 border-emerald-600 mt-auto">
                    <span className="text-emerald-950 font-extrabold text-xs uppercase tracking-wider">
                      {language === 'ta' ? 'நிகர விநியோகத் தொகை (A - B - C)' : 'Net Disbursement Amount (A - B - C)'}
                    </span>
                    <strong className="text-emerald-900 font-extrabold text-[15px] font-manrope tabular-nums">
                      ₹{docData.netDisbursementAmount.toLocaleString('en-IN')}.00
                    </strong>
                  </div>
                </div>
              </div>
            </div>

            {/* Incidental Charges and Repayment Matrix */}
            <div className="border border-slate-300/90 rounded-2xl overflow-hidden">
              <div className="bg-[#FAF8F3] px-4 py-2.5 font-bold text-[11px] uppercase tracking-[0.06em] text-[#7A5A0B] border-b border-[#E6D5A7]/60">
                {language === 'ta' ? 'இதர கட்டணங்கள் மற்றும் விதிமுறைகள்' : 'Other Incidental Charges & Loan Terms'}
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 divide-y sm:divide-y-0 sm:divide-x divide-slate-200 text-[12.5px]">
                <div className="p-4 space-y-1">
                  <span className="text-[10.5px] uppercase font-bold tracking-[0.05em] text-[#7A5A0B] block">
                    {language === 'ta' ? 'திருப்பிச் செலுத்தும் முறை' : 'Repayment Mode & Frequency'}
                  </span>
                  <div className="font-semibold text-[#0B1F3A] leading-snug">
                    {docData.repaymentMode} ({docData.repaymentFrequency})
                  </div>
                  <div className="text-xs text-slate-600 font-manrope tabular-nums">
                    {language === 'ta' ? (
                      <>
                        தவணைத் தேதி: ஒவ்வொரு மாதமும் <strong>{docData.emiDueDate}</strong>-ஆம் தேதி
                      </>
                    ) : (
                      <>
                        EMI Due Date: Every Month <strong>{formatOrdinal(docData.emiDueDate)}</strong>
                      </>
                    )}
                  </div>
                </div>

                <div className="p-4 space-y-1">
                  <span className="text-[10.5px] uppercase font-bold tracking-[0.05em] text-[#7A5A0B] block">
                    {language === 'ta' ? 'தாமதக் கட்டணங்கள் (Penal Charges)' : 'Penal Charges for Delay'}
                  </span>
                  <div className="font-medium text-slate-800 leading-relaxed font-manrope tabular-nums">
                    {docData.penalChargesText}
                  </div>
                </div>

                <div className="p-4 space-y-1">
                  <span className="text-[10.5px] uppercase font-bold tracking-[0.05em] text-[#7A5A0B] block">
                    {language === 'ta' ? 'காசோலை/மண்டேட் திரும்புதல் கட்டணம்' : 'Cheque / Mandate Bounce'}
                  </span>
                  <div className="font-medium text-slate-800 leading-relaxed font-manrope tabular-nums">
                    {docData.chequeBounceChargesText}
                  </div>
                </div>
              </div>

              <div className="border-t border-slate-200 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 divide-y sm:divide-y-0 sm:divide-x divide-slate-200 text-[12.5px] bg-[#FAF8F3]/35">
                <div className="p-4 space-y-1">
                  <span className="text-[10.5px] uppercase font-bold tracking-[0.05em] text-[#7A5A0B] block">
                    {language === 'ta' ? 'காசோலை / ECS மாற்றுதல்' : 'Cheque / ECS Swap Charges'}
                  </span>
                  <div className="font-medium text-slate-800 leading-relaxed font-manrope tabular-nums">
                    {docData.swapChargesText}
                  </div>
                </div>

                <div className="p-4 space-y-1">
                  <span className="text-[10.5px] uppercase font-bold tracking-[0.05em] text-[#7A5A0B] block">
                    {language === 'ta' ? 'முன்கூட்டியே முடித்தல் & லாக்-இன்' : 'Foreclosure & Lock-in Period'}
                  </span>
                  <div className="font-medium text-slate-800 leading-relaxed font-manrope tabular-nums">
                    Lock-in: <strong className="text-[#0B1F3A]">{docData.foreclosureLockInDays} Days</strong>.{' '}
                    {docData.foreclosureChargesText}
                  </div>
                </div>

                <div className="p-4 space-y-1">
                  <span className="text-[10.5px] uppercase font-bold tracking-[0.05em] text-[#7A5A0B] block">
                    {language === 'ta' ? 'பகுதித் தொகை செலுத்துதல்' : 'Part-Payment Charges'}
                  </span>
                  <div className="font-medium text-slate-800 leading-relaxed font-manrope tabular-nums">
                    {docData.partPaymentChargesText}
                  </div>
                </div>
              </div>
            </div>

            {/* Overdue Handling Charges Slabs */}
            <div className="p-4 sm:p-5 bg-[#FAF8F3]/60 border border-[#E6D5A7]/70 rounded-2xl text-[12.5px] space-y-2.5">
              <span className="font-bold text-[#7A5A0B] uppercase tracking-[0.06em] block text-[11px]">
                {language === 'ta'
                  ? 'கடன் தவணை தவறிய கணக்குகளைக் கையாளுவதற்கான கட்டணங்கள் (Overdue Handling Charges):'
                  : 'Overdue Handling Charges (Delinquent Accounts)'}
              </span>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-slate-700 leading-relaxed">
                {(language === 'ta' ? DELINQUENT_HANDLING_CHARGES.ta : DELINQUENT_HANDLING_CHARGES.en).map((item) => (
                  <div key={item.rule} className="flex items-start gap-2">
                    <span className="w-5 h-5 rounded-md bg-[#0B1F3A] text-[#F5D061] font-bold text-[10px] font-manrope tabular-nums shrink-0 flex items-center justify-center mt-0.5">
                      0{item.rule}
                    </span>
                    <div className="font-manrope tabular-nums">
                      <strong className="text-[#0B1F3A]">{item.fee}:</strong> {item.description}
                    </div>
                  </div>
                ))}
              </div>
            </div>

            {/* Cheque Instruction Note */}
            <div className="p-4 bg-[#FAF8F3] border border-[#E6D5A7]/80 rounded-xl text-[12.5px] leading-relaxed text-[#0B1F3A] flex items-start gap-2.5">
              <AlertTriangle size={16} className="shrink-0 text-[#B8860B] mt-0.5" />
              <p>
                <strong>{language === 'ta' ? 'குறிப்பு:' : 'Statutory Note:'}</strong>{' '}
                {language === 'ta' ? (
                  <>
                    வெற்று காசோலைகளை (Blank Cheques) வழங்க வேண்டாம். காசோலைகள் கணக்கு செலுத்துபவருக்கு மட்டுமே (Account Payee Only) என்றவாறு இருக்க வேண்டும். காசோலைகள் <strong>"Golden Leaf Finance Limited"</strong> என்ற பெயரில் கடன் கணக்கு எண்: <strong className="font-manrope tabular-nums">{docData.loanAccountNo}</strong>-க்காக மட்டுமே வழங்கப்பட வேண்டும்.
                  </>
                ) : (
                  <>
                    Please do not issue blank cheque(s). The cheque(s) must be account payee only, in favour of <strong>"Golden Leaf Finance Limited"</strong> for Loan Account No: <strong className="font-manrope tabular-nums">{docData.loanAccountNo}</strong>.
                  </>
                )}
              </p>
            </div>

            {/* Sanction Authority Authentication Strip */}
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 p-4 rounded-xl bg-[#FAF8F3]/80 border border-[#E6D5A7]">
              <div className="space-y-1">
                <span className="text-[10.5px] font-extrabold uppercase tracking-wider text-[#7A5A0B] block">
                  {language === 'ta'
                    ? 'கடன் அனுமதி மற்றும் அதிகாரப்பூர்வ சான்றொப்பம்'
                    : 'Sanctioned & Authorized by Golden Leaf Finance Limited'}
                </span>
                <p className="text-xs font-bold text-[#0B1F3A]">
                  {docData.authorisedOfficerName}{' '}
                  <span className="font-manrope tabular-nums font-semibold text-slate-500">
                    (Emp ID: {docData.authorisedOfficerEmpId})
                  </span>
                </p>
                <p className="text-[11px] font-manrope tabular-nums text-slate-600">
                  Loan A/C: <strong className="text-[#0B1F3A]">{docData.loanAccountNo}</strong> · Sanction Date:{' '}
                  <strong className="text-[#0B1F3A]">{docData.sanctionDate}</strong>
                </p>
              </div>
              <div className="flex flex-col items-center shrink-0">
                <img
                  src={OFFICIAL_SEAL_URL}
                  alt="Golden Leaf Finance Official Seal"
                  className="w-16 h-16 sm:w-[72px] sm:h-[72px] object-contain pointer-events-none select-none"
                />
                <span className="text-[9.5px] font-bold uppercase tracking-wider text-[#7A5A0B] mt-0.5">
                  Official Seal
                </span>
              </div>
            </div>
          </section>
        )}

        {/* ─── SECTION 2: TERMS AND CONDITIONS (ALL 28 CLAUSES) ─── */}
        {(activeSection === 'all' || activeSection === 'clauses') && (
          <section className="relative z-10 space-y-4 mb-9 pt-6 border-t-2 border-slate-200">
            <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3 border-b border-slate-200 pb-3">
              <div>
                <h3 className="font-display text-sm sm:text-[15px] font-extrabold uppercase tracking-[0.05em] text-[#0B1F3A] flex items-center gap-2">
                  <Scale size={16} className="text-[#D4AF37]" />
                  <span>
                    {language === 'ta'
                      ? 'பிரிவு 2: வியாபார் விருத்தி கடன் - பொருந்தக்கூடிய விதிகள் மற்றும் நிபந்தனைகள் (28 விதிகள்)'
                      : 'Section 2: Terms & Conditions Applicable to Vyapaar Vriddhi Loan (28 Clauses)'}
                  </span>
                </h3>
                <p className="text-xs text-slate-500 mt-1">
                  {language === 'ta'
                    ? 'முழு சட்டப்பூர்வ ஆவணம் — இந்திய ஒப்பந்தச் சட்டம், 1872 மற்றும் ரிசர்வ் வங்கி விதிகளின்படி'
                    : 'Governed under the Indian Contract Act, 1872, RBI Master Directions and Indian Statutes'}
                </p>
              </div>

              <div className="flex items-center gap-2 flex-wrap">
                <span className="text-[11px] font-bold px-2.5 py-1 rounded-full bg-[#FAF8F3] text-[#7A5A0B] border border-[#E6D5A7] font-manrope tabular-nums">
                  {LOAN_TERMS_28_CLAUSES.length} Enforceable Clauses
                </span>

                <div className="print:hidden relative w-52">
                  <Search
                    size={13}
                    className="absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none"
                  />
                  <input
                    type="text"
                    value={clauseSearch}
                    onChange={(e) => setClauseSearch(e.target.value)}
                    placeholder="Filter clauses..."
                    className="w-full h-8 pl-8 pr-7 rounded-lg bg-slate-50 border border-slate-200 focus:border-[#D4AF37] focus:bg-white text-xs text-[#0B1F3A] outline-none placeholder:text-slate-400"
                  />
                  {clauseSearch && (
                    <button
                      type="button"
                      onClick={() => setClauseSearch('')}
                      className="absolute right-1.5 top-1/2 -translate-y-1/2 p-0.5 rounded text-slate-400 hover:text-[#0B1F3A] cursor-pointer"
                      aria-label="Clear clause filter"
                    >
                      <X size={12} />
                    </button>
                  )}
                </div>

                <button
                  type="button"
                  onClick={toggleAllClauses}
                  className="print:hidden h-8 px-3 rounded-lg bg-slate-50 hover:bg-slate-100 border border-slate-200 text-[#0B1F3A] text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer transition-colors"
                >
                  <ChevronsUpDown size={13} className="text-[#D4AF37]" />
                  <span>{allClausesCollapsed ? 'Expand All' : 'Collapse All'}</span>
                </button>
              </div>
            </div>

            {/* Clauses List */}
            {filteredClauses.length === 0 ? (
              <div className="p-8 bg-[#FAF8F3]/60 border border-[#E6D5A7]/70 rounded-2xl text-center space-y-2">
                <p className="text-xs font-semibold text-[#0B1F3A]">
                  No legal clauses match &quot;{clauseSearch}&quot;.
                </p>
                <button
                  type="button"
                  onClick={() => setClauseSearch('')}
                  className="px-3 py-1 rounded-lg bg-white border border-slate-200 text-xs font-bold text-[#0B1F3A] hover:bg-slate-50 cursor-pointer"
                >
                  Reset Filter
                </button>
              </div>
            ) : (
              <div className="space-y-3">
                {filteredClauses.map((clause) => {
                  const isCollapsed = Boolean(collapsedClauses[clause.number]);
                  return (
                    <div
                      key={clause.number}
                      className="border border-slate-200/90 rounded-xl p-4 sm:px-5 sm:py-4 bg-white hover:border-[#D4AF37]/60 transition-colors print:border-b print:border-slate-300 print:rounded-none print:px-0 print:py-2.5"
                    >
                      <div
                        onClick={() =>
                          setCollapsedClauses((prev) => ({
                            ...prev,
                            [clause.number]: !prev[clause.number],
                          }))
                        }
                        className="flex items-start justify-between gap-3 cursor-pointer select-none"
                      >
                        <div className="flex items-start gap-3">
                          <span className="w-7 h-7 rounded-lg bg-[#0B1F3A] text-[#F5D061] flex items-center justify-center text-[11px] font-bold font-manrope tabular-nums shrink-0 mt-0.5">
                            {String(clause.number).padStart(2, '0')}
                          </span>
                          <div>
                            <h4 className="font-display font-bold text-[#0B1F3A] text-[13.5px] sm:text-sm tracking-tight leading-snug">
                              {language === 'ta' ? clause.titleTa : clause.titleEn}
                            </h4>
                            {language === 'bilingual' && (
                              <p className="text-xs font-semibold text-[#7A5A0B] mt-0.5">
                                {clause.titleTa}
                              </p>
                            )}
                          </div>
                        </div>
                        <button
                          type="button"
                          className="print:hidden p-1 rounded-md text-slate-400 hover:text-[#0B1F3A] shrink-0"
                          aria-label={isCollapsed ? 'Expand clause' : 'Collapse clause'}
                        >
                          {isCollapsed ? <ChevronDown size={16} /> : <ChevronUp size={16} />}
                        </button>
                      </div>

                      {/* Clause Body: Always shown in print; toggleable on screen */}
                      <div
                        className={`${
                          isCollapsed ? 'hidden print:block' : 'block'
                        } mt-3 pt-3 border-t border-slate-100 text-[13px] leading-[1.72] text-slate-700`}
                      >
                        {language === 'en' && <p className="text-justify">{clause.textEn}</p>}
                        {language === 'ta' && <p className="text-justify leading-[1.82]">{clause.textTa}</p>}
                        {language === 'bilingual' && (
                          <div className="grid grid-cols-1 md:grid-cols-2 gap-4 pt-1">
                            <div className="md:border-r md:border-slate-200 md:pr-4">
                              <span className="text-[10px] uppercase font-bold tracking-wider text-[#7A5A0B] block mb-1">
                                English
                              </span>
                              <p className="text-slate-700 text-justify">{clause.textEn}</p>
                            </div>
                            <div>
                              <span className="text-[10px] uppercase font-bold tracking-wider text-[#7A5A0B] block mb-1">
                                தமிழ்
                              </span>
                              <p className="text-slate-700 text-justify leading-[1.82]">{clause.textTa}</p>
                            </div>
                          </div>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}

            {/* Terms & Conditions Official Seal Attestation Block */}
            <div className="flex flex-col sm:flex-row items-center justify-between gap-4 p-4 sm:px-5 rounded-2xl bg-[#FAF8F3]/75 border border-[#E6D5A7]">
              <div className="space-y-1 text-center sm:text-left">
                <h4 className="font-display text-xs sm:text-[13px] font-extrabold uppercase tracking-wider text-[#0B1F3A]">
                  {language === 'ta'
                    ? 'அதிகாரப்பூர்வ விதிகள் மற்றும் நிபந்தனைகள் சான்றொப்பம்'
                    : language === 'bilingual'
                    ? 'Official Terms & Conditions Attestation / அதிகாரப்பூர்வ விதிகள் சான்றொப்பம்'
                    : 'Official Terms & Conditions Attestation'}
                </h4>
                <p className="text-[11.5px] text-slate-600 max-w-2xl leading-relaxed">
                  {language === 'ta'
                    ? `மேற்கண்ட ${LOAN_TERMS_28_CLAUSES.length} சட்டப்பூர்வ கடன் விதிகளும் கோல்டன் லீஃப் பைனான்ஸ் லிமிடெட் நிறுவனத்தின் பொது அதிகாரப்பூர்வ முத்திரையுடன் கடன் கணக்கு எண் ${docData.loanAccountNo}-க்காக வெளியிடப்படுகின்றன.`
                    : `All ${LOAN_TERMS_28_CLAUSES.length} standard covenants and master conditions above are issued under the Common Official Seal of Golden Leaf Finance Limited for Loan Account ${docData.loanAccountNo}.`}
                </p>
              </div>
              <div className="flex flex-col items-center shrink-0">
                <img
                  src={OFFICIAL_SEAL_URL}
                  alt="Golden Leaf Finance Official Seal"
                  className="w-20 h-20 object-contain pointer-events-none select-none"
                />
                <span className="text-[9.5px] font-bold uppercase tracking-wider text-[#7A5A0B] mt-0.5">
                  Common Official Seal
                </span>
              </div>
            </div>
          </section>
        )}

        {/* ─── SECTION 3: IT ACT 2000 ELECTRONIC DECLARATIONS ─── */}
        {(activeSection === 'all' || activeSection === 'signatures') && (
          <section className="relative z-10 space-y-4 mb-9 pt-6 border-t-2 border-slate-200">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 pb-2.5">
              <h3 className="font-display text-sm sm:text-[15px] font-extrabold uppercase tracking-[0.05em] text-[#0B1F3A] flex items-center gap-2">
                <ShieldCheck size={16} className="text-[#D4AF37]" />
                <span>
                  {language === 'ta'
                    ? 'பிரிவு 3: தகவல் தொழில்நுட்பச் சட்டம் 2000 - மின்னணு ஒப்புதல் உறுதிமொழி'
                    : 'Section 3: Information Technology Act, 2000 Electronic Declarations'}
                </span>
              </h3>
              <span className="text-[10.5px] font-manrope font-bold text-emerald-800 bg-emerald-50 px-2.5 py-0.5 rounded-full border border-emerald-200">
                IT Act 2000 • Section 65B Compliant
              </span>
            </div>

            <div className="p-5 bg-[#FAF8F3]/60 border border-[#E6D5A7]/70 rounded-2xl space-y-3.5 text-[13px] leading-[1.7] text-slate-700">
              {(language === 'ta' ? ELECTRONIC_RECORD_DECLARATIONS.ta : ELECTRONIC_RECORD_DECLARATIONS.en).map((dec) => (
                <div key={dec.clauseNo} className="flex items-start gap-3">
                  <span className="w-6 h-6 rounded-lg bg-[#0B1F3A] text-[#F5D061] flex items-center justify-center text-[10.5px] font-bold font-manrope tabular-nums shrink-0 mt-0.5">
                    0{dec.clauseNo}
                  </span>
                  <p className="text-justify">{dec.text}</p>
                </div>
              ))}
            </div>
          </section>
        )}

        {/* ─── SECTION 4: EXECUTION & SIGNATURES BLOCK ─── */}
        {(activeSection === 'all' || activeSection === 'signatures') && (
          <section className="relative z-10 space-y-6 pt-6 border-t-2 border-[#0B1F3A]">
            <div className="text-center space-y-1.5">
              <p className="font-display text-[13px] font-extrabold text-[#0B1F3A] uppercase tracking-[0.04em]">
                {language === 'ta'
                  ? 'கையொப்பமிடுவதற்கு முன் கவனமாகப் படிக்கவும் (Please Read Carefully Before Signing)'
                  : 'Please Read Carefully Before Signing'}
              </p>
              <p className="text-xs text-slate-600 leading-relaxed max-w-3xl mx-auto">
                {language === 'ta'
                  ? 'கோல்டன் லீஃப் பைனான்ஸ் நிறுவனத்திடமிருந்து மிக முக்கியமான ஆவணம் மற்றும் கடன் அனுமதி கடிதத்தின் நகலைப் பெற்றுக்கொண்டதை உறுதிப்படுத்துகிறோம்.'
                  : 'I/We hereby confirm having received a copy of the Most Important Document cum Sanction Letter & Loan Agreement and confirm having read and understood the same.'}
              </p>
            </div>

            {/* Signature Grid */}
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 pt-2">
              {/* Applicant Signature */}
              <div className="border border-slate-300/90 rounded-xl p-4 flex flex-col justify-between min-h-[176px] bg-[#FAF8F3]/40 text-center">
                <span className="text-[10.5px] font-bold text-slate-500 uppercase tracking-wider">
                  {language === 'ta' ? 'விண்ணப்பதாரர் கையொப்பம்' : 'Signature of Applicant'}
                </span>
                <div className="border-b border-dashed border-slate-300 my-auto py-2">
                  {docData.isElectronicallySigned ? (
                    <div className="text-[11px] font-bold text-emerald-800 space-y-0.5">
                      <span>✓ Digitally E-Signed</span>
                      <span className="block text-[9.5px] font-manrope tabular-nums text-slate-500">
                        {docData.eSignTimestamp}
                      </span>
                    </div>
                  ) : (
                    <span className="text-[11px] text-slate-400 italic">Sign Above</span>
                  )}
                </div>
                <div className="text-xs font-bold text-[#0B1F3A] truncate">{docData.applicantName}</div>
              </div>

              {/* Co-Applicant 1 Signature */}
              <div className="border border-slate-300/90 rounded-xl p-4 flex flex-col justify-between min-h-[176px] bg-[#FAF8F3]/40 text-center">
                <span className="text-[10.5px] font-bold text-slate-500 uppercase tracking-wider">
                  {language === 'ta' ? 'இணை விண்ணப்பதாரர் 1' : 'Signature of Co-Applicant 1'}
                </span>
                <div className="border-b border-dashed border-slate-300 my-auto py-2">
                  <span className="text-[11px] text-slate-400 italic">Sign Above</span>
                </div>
                <div className="text-xs font-semibold text-slate-700 truncate">{docData.coApplicant1Name || '—'}</div>
              </div>

              {/* Co-Applicant 2 Signature */}
              <div className="border border-slate-300/90 rounded-xl p-4 flex flex-col justify-between min-h-[176px] bg-[#FAF8F3]/40 text-center">
                <span className="text-[10.5px] font-bold text-slate-500 uppercase tracking-wider">
                  {language === 'ta' ? 'இணை விண்ணப்பதாரர் 2' : 'Signature of Co-Applicant 2'}
                </span>
                <div className="border-b border-dashed border-slate-300 my-auto py-2">
                  <span className="text-[11px] text-slate-400 italic">Sign Above</span>
                </div>
                <div className="text-xs font-semibold text-slate-700 truncate">{docData.coApplicant2Name || '—'}</div>
              </div>

              {/* Authorised Bank Officer & Seal */}
              <div className="border-2 border-[#0B1F3A] rounded-xl p-4 flex flex-col justify-between min-h-[176px] bg-[#FAF8F3]/75 text-center relative overflow-hidden">
                <span className="text-[10.5px] font-bold text-[#0B1F3A] uppercase tracking-wider">
                  {language === 'ta' ? 'அங்கீகரிக்கப்பட்ட வங்கி அதிகாரி' : 'Authorised Officer'}
                </span>
                <div className="my-auto py-1 flex flex-col items-center">
                  <img
                    src={OFFICIAL_SEAL_URL}
                    alt="Golden Leaf Finance Official Seal"
                    className="w-20 h-20 object-contain mx-auto pointer-events-none select-none"
                  />
                  <div className="text-[10px] font-manrope tabular-nums text-slate-500 mt-1">
                    Emp ID: {docData.authorisedOfficerEmpId}
                  </div>
                </div>
                <div className="text-xs font-extrabold text-[#0B1F3A] truncate">
                  {docData.authorisedOfficerName}
                </div>
              </div>
            </div>

            {/* Document Footer Metadata */}
            <div className="pt-4 border-t border-slate-200 flex flex-col sm:flex-row items-center justify-between text-[11px] text-slate-500 gap-2 font-manrope tabular-nums">
              <div>
                Golden Leaf Finance LMS • Sanction Letter Version 4.2 • System Generated Official Document
              </div>
              <div>
                Date Generated: {new Date().toLocaleDateString('en-IN')} • Place: {docData.place}
              </div>
            </div>
          </section>
        )}
      </div>
    </div>
  );
};
