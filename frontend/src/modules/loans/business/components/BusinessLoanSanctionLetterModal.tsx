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
  Download,
  Loader2,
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
import {
  buildBusinessLoanPrintHtml,
  printBusinessLoanDocument,
} from '../../../../utils/businessLoanPrintTemplate';
import { downloadHtmlStringAsA4Pdf } from '../../../../utils/documentHtmlPdf';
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
  const [isDownloadingPdf, setIsDownloadingPdf] = useState(false);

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
  const isTa = language === 'ta';
  const explainedLang =
    language === 'ta' ? 'Tamil (தமிழ்)' : language === 'bilingual' ? 'English & Tamil' : 'English';

  const handlePrint = () => {
    printBusinessLoanDocument(loan, { section: activeSection, language });
  };

  const handleDownloadPDF = async () => {
    setIsDownloadingPdf(true);
    try {
      const safeId = (loan.id || 'BIZ_LOAN').replace(/[^A-Za-z0-9_-]/g, '_');
      const suffix = language === 'ta' ? '_TA' : language === 'bilingual' ? '_BILINGUAL' : '';
      await downloadHtmlStringAsA4Pdf(
        buildBusinessLoanPrintHtml(loan, { section: activeSection, language }),
        `Business_Loan_Pack_${safeId}_${activeSection}${suffix}.pdf`
      );
    } finally {
      setIsDownloadingPdf(false);
    }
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

              <div className="flex items-center gap-2 self-start sm:self-auto flex-wrap">
                <button
                  type="button"
                  onClick={handleDownloadPDF}
                  disabled={isDownloadingPdf}
                  className="px-3.5 py-2 rounded-xl bg-[#FAF8F3] hover:bg-[#F3EBD3] text-[#0B1F3A] border border-[#D4AF37]/60 text-xs font-bold flex items-center gap-1.5 cursor-pointer shadow-2xs transition-all min-h-[38px] disabled:opacity-60"
                >
                  {isDownloadingPdf ? (
                    <Loader2 size={14} className="animate-spin text-[#8C6808]" />
                  ) : (
                    <Download size={14} className="text-[#8C6808]" />
                  )}
                  <span>
                    {isDownloadingPdf
                      ? isTa
                        ? 'PDF உருவாகிறது...'
                        : 'Generating...'
                      : isTa
                        ? 'PDF பதிவிறக்கம்'
                        : 'Download PDF'}
                  </span>
                </button>
                <button
                  type="button"
                  onClick={handlePrint}
                  className="px-4 py-2 rounded-xl bg-[#0B1F3A] hover:bg-[#132c4e] text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer shadow-sm transition-all min-h-[38px]"
                >
                  <Printer size={14} />
                  <span>{isTa ? 'ஆவணம் அச்சிடு' : PRINT_BUTTON_LABELS[activeSection]}</span>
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
                  { id: 'all' as const, label: isTa ? 'முழுத் தொகுப்பு' : 'Complete Pack' },
                  { id: 'sanction' as const, label: isTa ? '1. அனுமதி & KFS' : '1. Sanction & KFS' },
                  {
                    id: 'schedule' as const,
                    label: isTa
                      ? `2. தவணை அட்டவணை (${schedule.rows.length})`
                      : `2. Repayment Schedule (${schedule.rows.length})`,
                  },
                  {
                    id: 'terms' as const,
                    label: isTa
                      ? `3. விதிகள் & நிபந்தனைகள் (${dynamicClauses.length})`
                      : `3. Terms & Conditions (${dynamicClauses.length})`,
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

              <div className="inline-flex items-center rounded-xl bg-white border border-gray-300 p-0.5 text-[11px] font-bold shadow-2xs">
                {[
                  { id: 'en' as const, label: 'English' },
                  { id: 'ta' as const, label: 'தமிழ்' },
                  { id: 'bilingual' as const, label: 'EN + தமிழ்' },
                ].map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => setLanguage(opt.id)}
                    className={`px-2.5 py-1 rounded-lg transition-all cursor-pointer ${
                      language === opt.id
                        ? 'bg-[#0B1F3A] text-[#F5D061]'
                        : 'text-gray-600 hover:text-[#0B1F3A]'
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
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
                        {isTa ? 'கோல்டன் லீஃப் பைனான்ஸ் லிமிடெட்' : 'GOLDEN LEAF FINANCE LIMITED'}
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
                        {isTa ? 'கடன் அனுமதி குறிப்பு' : 'LOAN SANCTION REFERENCE'}
                      </div>
                      <div className="text-xs font-mono font-bold mt-1">
                        {isTa ? 'கணக்கு' : 'A/C'}: {mappedSanction.loanAccountNo}
                      </div>
                      <div className="text-[11px] font-mono text-slate-200 mt-0.5">
                        {isTa ? 'தேதி' : 'Date'}: <strong className="text-white">{mappedSanction.sanctionDate}</strong>
                      </div>
                    </div>
                  </div>

                  <div className="mt-3 pt-2 pb-2.5 border-b-2 border-[#0B1F3A] text-center">
                    <h2 className="text-sm font-extrabold uppercase tracking-wide text-[#0B1F3A]">
                      {isTa
                        ? 'கட்டண அட்டவணை மற்றும் கடன் அனுமதி கடிதம் / மிக முக்கியமான ஆவணம் (MID)'
                        : 'SCHEDULE OF CHARGES CUM SANCTION LETTER / MOST IMPORTANT DOCUMENT (MID)'}
                    </h2>
                    <p className="text-xs text-slate-600 font-semibold mt-0.5">
                      {isTa
                        ? `${mappedSanction.applicantName} அவர்களுக்குப் பொருந்தும் விதிகள் (விண்ணப்ப எண்: ${mappedSanction.applicationFormNo})`
                        : `Terms applicable to ${mappedSanction.applicantName} (Application No: ${mappedSanction.applicationFormNo})`}
                    </p>
                  </div>
                </header>

                <div className="px-3.5 py-2.5 rounded-xl bg-[#FAF8F3] border border-[#E6D5A7] text-[11.5px] leading-relaxed text-slate-700">
                  <strong className="text-[#0B1F3A]">
                    {isTa ? 'ஒழுங்குமுறை அறிவிப்பு மற்றும் விருப்ப காப்பீடு:' : 'Regulatory Notice and Voluntary Insurance:'}
                  </strong>{' '}
                  {isTa
                    ? 'காப்பீடு கட்டாயமில்லை; வாடிக்கையாளர்கள் தானாக முன்வந்து தேர்வு செய்தால் மட்டுமே வழங்கப்படும். கடன் ரத்து செய்யப்பட்டால், இணைக்கப்பட்ட காப்பீடும் காப்பீட்டு நிறுவனத்தின் விதிப்படி ரத்து செய்யப்படும். RBI/IRDAI விதிகளின்படி அனுமதிக்கப்பட்ட சேவைக் கட்டணத்தை கோல்டன் லீஃப் பைனான்ஸ் பெறலாம்.'
                    : 'Insurance is not mandatory and is offered only to borrowers who voluntarily opt for it. If the loan is cancelled, the linked policy will be cancelled as per the insurer’s terms. Golden Leaf Finance may receive facilitation fees as permitted under applicable RBI/IRDAI guidelines.'}
                </div>

                <div className="text-xs font-extrabold uppercase tracking-wider text-[#0B1F3A] border-b border-slate-300 pb-1.5">
                  {isTa
                    ? 'பிரிவு 1: கடன் விவரங்கள் மற்றும் கட்டண அட்டவணை'
                    : 'SECTION 1: LOAN PARTICULARS AND SCHEDULE OF CHARGES'}
                </div>

                <div className="border border-slate-300 rounded-xl overflow-hidden bg-white shadow-2xs">
                  <table className="w-full text-xs border-collapse">
                    <thead>
                      <tr className="bg-[#0B1F3A] text-white uppercase text-[10px] tracking-wider">
                        <th className="py-2.5 px-4 text-left w-[60%]">
                          {isTa ? 'கடன் விவரங்கள் & கட்டணப் பட்டியல்' : 'Loan Details & Charge Particulars'}
                        </th>
                        <th className="py-2.5 px-4 text-right text-[#F5D061] w-[40%]">
                          {isTa ? 'விவரங்கள் / தொகை (₹)' : 'Particulars / Amount (INR)'}
                        </th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-200">
                      <tr className="bg-[#FAF8F3] border-b border-slate-200">
                        <td
                          colSpan={2}
                          className="py-2 px-4 text-[10px] font-bold uppercase tracking-wider text-[#0B1F3A] border-l-4 border-l-[#D4AF37]"
                        >
                          {isTa ? 'கடன் விவரங்கள்' : 'Loan Details'}
                        </td>
                      </tr>
                      {[
                        {
                          label: isTa ? 'விண்ணப்பதாரர் பெயர்' : 'Name of Applicant',
                          val: mappedSanction.applicantName,
                          valClass: 'font-bold text-[#0B1F3A]',
                        },
                        {
                          label: isTa ? 'இணை விண்ணப்பதாரர் 1' : 'Co-applicant 1',
                          val: mappedSanction.coApplicant1Name || (isTa ? 'இல்லை' : 'None'),
                        },
                        {
                          label: isTa ? 'இணை விண்ணப்பதாரர் 2' : 'Co-applicant 2',
                          val: mappedSanction.coApplicant2Name || (isTa ? 'இல்லை' : 'None'),
                        },
                        {
                          label: isTa ? 'கடன் கணக்கு எண்' : 'Loan Account Number',
                          val: mappedSanction.loanAccountNo,
                          valClass: 'font-bold text-[#0B1F3A]',
                        },
                        {
                          label: isTa ? 'கடன் திட்டம்' : 'Loan Product / Scheme',
                          val: mappedSanction.loanProduct,
                        },
                        {
                          label: isTa ? 'கடன் காலம்' : 'Tenure',
                          val: mappedSanction.tenureDisplay || `${mappedSanction.tenureMonths} months`,
                        },
                        {
                          label: isTa ? 'திரும்பச் செலுத்தும் முறை' : 'Repayment Frequency',
                          val: mappedSanction.repaymentFrequency,
                        },
                        {
                          label: isTa ? 'தவணைகளின் எண்ணிக்கை' : 'No. of Instalments',
                          val: String(mappedSanction.numberOfEmis),
                        },
                        {
                          label: isTa ? 'தவணைத் தொகை (EMI)' : 'Instalment Amount (EMI)',
                          val: formatINR(mappedSanction.tentativeEmiAmount),
                          valClass: 'font-bold text-[#0B1F3A]',
                        },
                        {
                          label: isTa ? 'கடனின் நோக்கம்' : 'Loan Purpose',
                          val: mappedSanction.loanPurpose,
                        },
                      ].map((row, idx) => (
                        <tr key={row.label} className={idx % 2 === 0 ? 'bg-white' : 'bg-[#FAF8F3]/45'}>
                          <td className="py-2 px-4 text-slate-600 font-medium align-middle">{row.label}</td>
                          <td
                            className={`py-2 px-4 text-right align-middle ${
                              row.valClass || 'font-semibold text-slate-800'
                            }`}
                          >
                            {row.val}
                          </td>
                        </tr>
                      ))}
                      <tr className="bg-[#FAF8F3] border-y border-slate-200">
                        <td
                          colSpan={2}
                          className="py-2 px-4 text-[10px] font-bold uppercase tracking-wider text-[#0B1F3A] border-l-4 border-l-[#0B1F3A]"
                        >
                          {isTa ? 'வட்டி விகிதம் மற்றும் கட்டணங்கள்' : 'Rate and Charges'}
                        </td>
                      </tr>
                      {[
                        {
                          label: isTa
                            ? `வட்டி விகிதம் (${mappedSanction.roiBasis || 'Fixed'}, குறைந்தபட்ச இருப்பு)`
                            : `Rate of Interest (${mappedSanction.roiBasis || 'Fixed'}, reducing balance)`,
                          val: isTa ? `${mappedSanction.fixedRoi}% ஆண்டுக்கு` : `${mappedSanction.fixedRoi}% p.a.`,
                          valClass: 'font-bold text-emerald-700',
                        },
                        {
                          label: isTa ? 'ஆண்டு சதவீத விகிதம் (APR)' : 'Annual Percentage Rate (APR)',
                          val: isTa
                            ? `${mappedSanction.aprPercent ?? mappedSanction.fixedRoi}% ஆண்டுக்கு`
                            : `${mappedSanction.aprPercent ?? mappedSanction.fixedRoi}% p.a.`,
                          valClass: 'font-bold text-[#0B1F3A]',
                        },
                        {
                          label: isTa ? 'அனுமதிக்கப்பட்ட கடன் தொகை (A)' : 'Loan Amount Sanctioned (A)',
                          val: formatINR(mappedSanction.loanAmount),
                          labelClass: 'font-bold text-[#0B1F3A]',
                          valClass: 'font-extrabold text-emerald-800',
                        },
                        {
                          label: isTa ? 'செயலாக்க & ஆவணக் கட்டணம்' : 'Processing & Documentation Fee',
                          val: formatINR(mappedSanction.documentationCharges),
                        },
                        {
                          label: isTa ? 'கட்டணங்கள் மீதான வரி (GST)' : 'Applicable Taxes on Fees',
                          val: formatINR(mappedSanction.gstOnCharges),
                        },
                        {
                          label: isTa ? 'காப்பீட்டுக் கட்டணம் (பொருந்தினால்)' : 'Insurance Charge (Separate / Applicable)',
                          val: formatINR(mappedSanction.lifeInsurancePremium),
                        },
                        {
                          label: isTa ? 'பொதுக் காப்பீட்டுத் தொகை (விருப்பம்)' : 'General Insurance Premium (optional)',
                          val: formatINR(mappedSanction.generalInsurancePremium),
                        },
                        {
                          label: isTa ? 'முத்திரைத்தாள் கட்டணம்' : 'Stamp Duty',
                          val: formatINR(mappedSanction.stampDutyCharges),
                        },
                        {
                          label: isTa ? 'மொத்த பிடித்தம் செய்யப்பட்ட கட்டணங்கள் (B)' : 'Total Charges Deducted (B)',
                          val: formatINR(mappedSanction.totalChargesDeducted),
                          rowBg: 'bg-rose-50/70',
                          labelClass: 'font-bold text-rose-900',
                          valClass: 'font-bold text-rose-700',
                        },
                        {
                          label: isTa ? 'பழைய கடன் முன்-முடிப்புத் தொகை (C)' : 'Foreclosure of Existing Loan (C)',
                          val: formatINR(mappedSanction.existingLoanForeclosureAmount),
                        },
                      ].map((row, idx) => (
                        <tr
                          key={row.label}
                          className={row.rowBg || (idx % 2 === 0 ? 'bg-white' : 'bg-[#FAF8F3]/45')}
                        >
                          <td className={`py-2 px-4 align-middle ${row.labelClass || 'text-slate-600 font-medium'}`}>
                            {row.label}
                          </td>
                          <td
                            className={`py-2 px-4 text-right font-mono align-middle whitespace-nowrap ${
                              row.valClass || 'text-[#0B1F3A]'
                            }`}
                          >
                            {row.val}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                    <tfoot>
                      <tr className="bg-emerald-50/95 border-t-2 border-emerald-600">
                        <td className="py-2.5 px-4 font-extrabold text-emerald-950 uppercase text-[11px] align-middle">
                          {isTa ? 'வழங்கப்படும் நிகர கடன் தொகை (A − B − C)' : 'Net Disbursement Payable (A − B − C)'}
                        </td>
                        <td className="py-2.5 px-4 text-right font-extrabold text-emerald-900 font-mono align-middle whitespace-nowrap">
                          {formatINR(mappedSanction.netDisbursementAmount)}
                        </td>
                      </tr>
                    </tfoot>
                  </table>
                </div>

                {mappedSanction.loanSpecificDetails && mappedSanction.loanSpecificDetails.length > 0 && (
                  <div className="border border-[#E6D5A7] rounded-xl overflow-hidden bg-[#FAF8F3]/50">
                    <div className="px-3.5 py-2 bg-[#FAF8F3] border-b border-[#E6D5A7] text-[10px] font-bold uppercase tracking-wider text-[#7A5A0B]">
                      {isTa ? 'வணிகம் மற்றும் வங்கி தணிக்கை விவரங்கள்' : 'Business Enterprise & Bank Audit Particulars'}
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
                        <th className="py-2 px-3 text-left font-extrabold w-2/5">
                          {isTa ? 'பிற கட்டணங்கள் மற்றும் கடன் விதிகள்' : 'OTHER CHARGES AND LOAN TERMS — Term'}
                        </th>
                        <th className="py-2 px-3 text-left font-extrabold">{isTa ? 'விவரங்கள்' : 'Details'}</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-200">
                      {[
                        [isTa ? 'திரும்பச் செலுத்தும் முறை' : 'Repayment Mode', mappedSanction.repaymentMode],
                        [isTa ? 'தவணைத் தேதி' : 'Due Date', mappedSanction.dueDateText || (isTa ? 'அட்டவணைப்படி' : 'As per repayment schedule')],
                        [isTa ? 'தாமதத்திற்கான அபராதக் கட்டணம்' : 'Penal Charges for Delay', `${mappedSanction.penalChargesText}${isTa ? ' (நிலுவைத் தொகைக்கு மட்டும்)' : ', on the overdue amount only'}`],
                        [isTa ? 'காசோலை மறுப்பு கட்டணம்' : 'Cheque / Mandate Bounce', mappedSanction.chequeBounceChargesText],
                        [isTa ? 'காசோலை / ECS மாற்றக் கட்டணம்' : 'Cheque / ECS Swap', mappedSanction.swapChargesText],
                        [isTa ? 'லாக்-இன் காலம்' : 'Lock-in Period', `${mappedSanction.foreclosureLockInDays} ${isTa ? 'நாட்கள்' : 'Days'}`],
                        [isTa ? 'முன்கூட்டியே கடன் முடிப்பு & பகுதி செலுத்துதல்' : 'Foreclosure and Part-payment', mappedSanction.foreclosureChargesText],
                        [isTa ? 'நிலுவை அறிவிப்பு (நேரடி)' : 'Overdue notice delivered, no publication', mappedSanction.bounceNoticeFeeText || '₹750 + GST'],
                        [isTa ? 'நிலுவை அறிவிப்பு (பத்திரிகை)' : 'Overdue notice undelivered, publication needed', mappedSanction.undeliveredNoticeFeeText || '₹1,700 + GST'],
                        [isTa ? 'ஏல அறிவிப்பு (அடமான கடன்கள்)' : 'Auction notice (secured loans only)', mappedSanction.auctionNoticeFeeText || (isTa ? 'பொருந்தாது' : 'Not applicable')],
                        [isTa ? 'கடன் திரும்பப் பெறும் அறிவிப்பு' : 'Loan recall notice', mappedSanction.recallNoticeFeeText || '₹200 + GST'],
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
                  <strong className="text-[#0B1F3A]">{isTa ? 'சட்டப்பூர்வ குறிப்பு:' : 'Statutory Note:'}</strong>{' '}
                  {isTa ? (
                    <>
                      வெற்று காசோலைகளை வழங்க வேண்டாம். அனைத்து காசோலைகளும் <strong>கோல்டன் லீஃப் பைனான்ஸ் லிமிடெட்</strong> பெயரில் "Account Payee Only" எனக் குறிப்பிட்டு கடன் கணக்கு எண் <strong className="font-mono">{mappedSanction.loanAccountNo}</strong> எழுதி வழங்கப்பட வேண்டும்.
                    </>
                  ) : (
                    <>
                      Do not issue blank cheques. All cheques must be Account Payee only, in favour of <strong>Golden Leaf Finance Limited</strong>, quoting Loan Account No. <strong className="font-mono">{mappedSanction.loanAccountNo}</strong>.
                    </>
                  )}
                </div>

                <div className="border border-slate-300 rounded-xl p-3.5 flex flex-col sm:flex-row items-center justify-between gap-4 bg-[#FAF8F3]/45">
                  <div className="space-y-1 text-center sm:text-left">
                    <div className="text-[11px] font-extrabold uppercase tracking-wider text-[#0B1F3A]">
                      {isTa
                        ? 'கோல்டன் லீஃப் பைனான்ஸ் லிமிடெட் மூலம் அனுமதிக்கப்பட்டு அங்கீகரிக்கப்பட்டது'
                        : 'SANCTIONED AND AUTHORISED BY GOLDEN LEAF FINANCE LIMITED'}
                    </div>
                    <div className="text-xs text-slate-700">
                      {isTa ? 'அங்கீகரிக்கப்பட்ட அதிகாரி:' : 'Authorised Signatory:'}{' '}
                      <strong className="text-[#0B1F3A]">{mappedSanction.authorisedOfficerName}</strong>{' '}
                      | {isTa ? 'பணியாளர் எண்:' : 'Emp ID:'}{' '}
                      <strong className="font-mono">{mappedSanction.authorisedOfficerEmpId}</strong> |{' '}
                      {isTa ? 'கையொப்பம்:' : 'Signature:'} ______________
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
                  <p className="font-bold text-[#0B1F3A]">
                    {isTa ? `அன்புள்ள ${mappedSanction.applicantName},` : `Dear ${mappedSanction.applicantName},`}
                  </p>
                  <p>
                    {isTa ? (
                      <>
                        உங்கள் கடன் விண்ணப்பம் <strong>{mappedSanction.applicationFormNo}</strong> அடிப்படையில், கீழ்க்கண்ட நிபந்தனைகளுக்கு உட்பட்டு கோல்டன் லீஃப் பைனான்ஸ் லிமிடெட் உங்கள் கடனை அனுமதிக்கிறது.
                      </>
                    ) : (
                      <>
                        With reference to your loan application <strong>{mappedSanction.applicationFormNo}</strong>, Golden Leaf Finance Limited is pleased to sanction your loan on the following terms.
                      </>
                    )}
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
                    <span>
                      {isTa
                        ? 'பிரிவு 3: மின்னணு உறுதிமொழிகள் (IT ACT, 2000)'
                        : 'SECTION 3: ELECTRONIC DECLARATIONS (IT ACT, 2000)'}
                    </span>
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
                  {isTa ? 'ஒப்புதல் (ACKNOWLEDGEMENT)' : 'ACKNOWLEDGEMENT'}
                </h4>
                <p className="text-[11.5px] text-gray-700 mt-0.5">
                  {isTa
                    ? `கையொப்பமிடுவதற்கு முன் கவனமாகப் படிக்கவும். இந்த அனுமதி கடிதம் மற்றும் KFS நகலைப் பெற்று, ${explainedLang} மொழியில் விளக்கப்பட்டு புரிந்துகொண்டதை உறுதிப்படுத்துகிறேன்/றோம்.`
                    : `Please read carefully before signing. I/We confirm receiving a copy of this Sanction Letter and the KFS, explained to me/us in ${explainedLang}.`}
                </p>
              </div>
              <div className="border border-gray-300 rounded-xl overflow-hidden grid grid-cols-1 sm:grid-cols-3 divide-y sm:divide-y-0 sm:divide-x divide-gray-300 text-xs">
                <div className="p-3.5 flex flex-col justify-between min-h-[138px] bg-white text-center">
                  <div className="space-y-0.5 text-gray-700 text-left">
                    <div>{isTa ? 'பெயர்' : 'Name'}: <strong className="text-[#0B1F3A]">{mappedSanction.applicantName}</strong></div>
                    <div>{isTa ? 'தேதி' : 'Date'}: <strong>{mappedSanction.sanctionDate}</strong></div>
                  </div>
                  <div className="mt-10 border-t border-gray-500 pt-1.5">
                    <strong className="text-[11px] uppercase text-[#0B1F3A] block">
                      {isTa ? 'வாடிக்கையாளர்' : 'Customer'}
                    </strong>
                  </div>
                </div>
                <div className="p-3.5 flex flex-col justify-between min-h-[138px] bg-white text-center">
                  <div className="space-y-0.5 text-gray-700 text-left">
                    <div>{isTa ? 'பெயர்' : 'Name'}: <strong className="text-[#0B1F3A]">{mappedSanction.coApplicant1Name || (isTa ? 'இல்லை' : 'None')}</strong></div>
                    <div>{isTa ? 'தேதி' : 'Date'}: <strong>{mappedSanction.sanctionDate}</strong></div>
                  </div>
                  <div className="mt-10 border-t border-gray-500 pt-1.5">
                    <strong className="text-[11px] uppercase text-[#0B1F3A] block">
                      {isTa ? 'இணை விண்ணப்பதாரர்' : 'Co-applicant'}
                    </strong>
                  </div>
                </div>
                <div className="p-3.5 flex flex-col justify-between items-center text-center min-h-[138px] bg-[#FFFDF7]">
                  <strong className="text-[10px] uppercase text-[#0B1F3A]">
                    {isTa ? 'கோல்டன் லீஃப் பைனான்ஸ் லிமிடெட் சார்பாக' : 'For Golden Leaf Finance Limited'}
                  </strong>
                  <img
                    src={OFFICIAL_SEAL_URL}
                    alt="Golden Leaf Finance Official Seal"
                    className="w-16 h-16 object-contain my-1 pointer-events-none select-none"
                  />
                  <div className="w-full border-t border-gray-500 pt-1.5">
                    <strong className="text-[11px] uppercase text-[#0B1F3A] block">
                      {isTa ? 'அங்கீகரித்தவர்' : 'Authorised By'}
                    </strong>
                    <span className="text-[10px] text-gray-500">
                      {isTa ? 'கோல்டன் லீஃப் பைனான்ஸ்' : 'Golden Leaf Finance'}
                    </span>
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
