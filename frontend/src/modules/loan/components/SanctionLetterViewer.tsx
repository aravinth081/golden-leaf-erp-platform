// ──────────────────────────────────────────────────
// Golden Leaf Finance — Unified Master Sanction Letter & Terms Viewer
// Adapts dynamically across Gold Loans, Business Loans, Group Loans & Credit Applications
// Bilingual (English & தமிழ்) • RBI MID / KFS / IT Act 2000 Compliant
// ──────────────────────────────────────────────────

import React, { useState, useMemo, useRef, useEffect } from 'react';
import {
  Printer,
  Download,
  Loader2,
  ShieldCheck,
  FileText,
  Edit3,
  X,
  SlidersHorizontal,
  Search,
  Scale,
} from 'lucide-react';
import { DocumentLanguageToggle } from '../../../components/common/DocumentLanguageToggle';
import { downloadElementAsA4Pdf } from '../../../utils/documentHtmlPdf';
import {
  ELECTRONIC_RECORD_DECLARATIONS,
  SANCTION_TEMPLATE_METADATA,
} from '../../../data/loanTermsData';
import {
  type DocumentLanguage,
  type DocumentViewSection,
  type SanctionLetterRecord,
} from '../../../types/sanctionLetter.types';
import { OFFICIAL_SEAL_URL } from '../../../utils/officialSealDataUrl';
import { GOLDEN_LEAF_LOGO_DATA_URL } from '../../../utils/logoDataUrl';
import { buildDynamicSanctionTermsClauses } from '../../../utils/sanctionLetterMapper';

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

function buildInitialDocData(initialData?: Partial<SanctionLetterRecord>): SanctionLetterRecord {
  const defaultSample = SANCTION_TEMPLATE_METADATA.sampleApplicantEn;
  const loanAmount = initialData?.loanAmount ?? defaultSample.loanAmount;
  const docCharges = initialData?.documentationCharges ?? defaultSample.docCharges;
  const gst = initialData?.gstOnCharges ?? defaultSample.gstCharges;
  const lifeIns = initialData?.lifeInsurancePremium ?? defaultSample.lifeInsurance;
  const genIns = initialData?.generalInsurancePremium ?? defaultSample.generalInsurance;
  const stamp = initialData?.stampDutyCharges ?? defaultSample.stampDuty;
  const fore = initialData?.existingLoanForeclosureAmount ?? defaultSample.foreclosureAmount;
  const totalDed =
    initialData?.totalChargesDeducted ?? docCharges + gst + lifeIns + genIns + stamp;
  const netDisb = initialData?.netDisbursementAmount ?? Math.max(0, loanAmount - totalDed - fore);
  const fixedRoi = initialData?.fixedRoi ?? defaultSample.fixedRoi;

  return {
    loanCategory: initialData?.loanCategory || 'standard',
    loanAccountNo: initialData?.loanAccountNo || defaultSample.loanAccountNo,
    applicationFormNo:
      initialData?.applicationFormNo || initialData?.loanAccountNo || defaultSample.loanAccountNo,
    applicationDate: initialData?.applicationDate || defaultSample.applicationDate,
    sanctionDate: initialData?.sanctionDate || defaultSample.applicationDate,
    place: initialData?.place || defaultSample.place,
    branchName: initialData?.branchName || 'Main Branch',
    branchCode: initialData?.branchCode || 'BR-01',

    applicantName: initialData?.applicantName || defaultSample.applicantName,
    applicantPhone: initialData?.applicantPhone || '—',
    applicantAddress: initialData?.applicantAddress || '—',
    applicantPan: initialData?.applicantPan || '—',
    applicantAadhaarMasked: initialData?.applicantAadhaarMasked || 'XXXX-XXXX-XXXX',

    coApplicant1Name: initialData?.coApplicant1Name || defaultSample.coApplicant1Name,
    coApplicant1Relation: initialData?.coApplicant1Relation || 'Co-Borrower',
    coApplicant2Name: initialData?.coApplicant2Name || 'None',
    coApplicant2Relation: initialData?.coApplicant2Relation || '—',

    loanProduct: initialData?.loanProduct || 'Vyapaar Vriddhi Loan / Business Loan',
    loanPurpose: initialData?.loanPurpose || defaultSample.loanPurpose,
    fixedRoi,
    roiBasis: initialData?.roiBasis || 'Fixed',
    aprPercent: initialData?.aprPercent ?? fixedRoi,
    gstRatePercent: initialData?.gstRatePercent ?? (docCharges > 0 && gst === 0 ? 0 : 18),
    loanAmount,
    tenureMonths: initialData?.tenureMonths ?? defaultSample.tenureMonths,
    tenureDisplay:
      initialData?.tenureDisplay ||
      `${initialData?.tenureMonths ?? defaultSample.tenureMonths} months`,
    numberOfEmis: initialData?.numberOfEmis ?? defaultSample.noOfEmis,
    tentativeEmiAmount: initialData?.tentativeEmiAmount ?? defaultSample.tentativeEmi,
    totalPayableAmount: initialData?.totalPayableAmount,

    documentationCharges: docCharges,
    gstOnCharges: gst,
    lifeInsurancePremium: lifeIns,
    generalInsurancePremium: genIns,
    stampDutyCharges: stamp,
    totalChargesDeducted: totalDed,
    existingLoanForeclosureAmount: fore,
    netDisbursementAmount: netDisb,

    repaymentMode: initialData?.repaymentMode || defaultSample.repaymentMode,
    repaymentFrequency: initialData?.repaymentFrequency || defaultSample.repaymentFrequency,
    emiDueDate: initialData?.emiDueDate ?? defaultSample.emiDueDate,
    dueDateText:
      initialData?.dueDateText ||
      `Every Month ${formatOrdinal(initialData?.emiDueDate ?? defaultSample.emiDueDate)}`,
    moratorium: initialData?.moratorium || 'NO (Not Applicable)',

    penalChargesText: initialData?.penalChargesText || defaultSample.penalCharges,
    chequeBounceChargesText: initialData?.chequeBounceChargesText || defaultSample.bounceCharges,
    swapChargesText: initialData?.swapChargesText || defaultSample.swapCharges,
    foreclosureChargesText: initialData?.foreclosureChargesText || defaultSample.foreclosureCharges,
    foreclosureLockInDays: initialData?.foreclosureLockInDays ?? defaultSample.lockInDays,
    partPaymentChargesText: initialData?.partPaymentChargesText || defaultSample.partPaymentCharges,
    bounceNoticeFeeText: initialData?.bounceNoticeFeeText || '₹750 + GST',
    undeliveredNoticeFeeText: initialData?.undeliveredNoticeFeeText || '₹1,700 + GST',
    auctionNoticeFeeText: initialData?.auctionNoticeFeeText || '₹300 + GST',
    recallNoticeFeeText: initialData?.recallNoticeFeeText || '₹200 + GST',

    coolingOffDays: initialData?.coolingOffDays ?? 15,
    coolingOffFeeText: initialData?.coolingOffFeeText,
    securityDescription: initialData?.securityDescription,
    groupOrCoBorrowerLiability: initialData?.groupOrCoBorrowerLiability,
    grievanceOfficerContact: initialData?.grievanceOfficerContact,
    jurisdictionCity: initialData?.jurisdictionCity,
    loanSpecificDetails: initialData?.loanSpecificDetails,

    authorisedOfficerName: initialData?.authorisedOfficerName || defaultSample.authorisedOfficer,
    authorisedOfficerEmpId:
      initialData?.authorisedOfficerEmpId || defaultSample.authorisedOfficerEmpId,

    isElectronicallySigned: initialData?.isElectronicallySigned ?? true,
    eSignTimestamp: initialData?.eSignTimestamp,
    eSignOtpReference: initialData?.eSignOtpReference,
    eSignSignerName: initialData?.applicantName || defaultSample.applicantName,
  };
}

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
  const [clauseSearch, setClauseSearch] = useState('');
  const [isDownloadingPdf, setIsDownloadingPdf] = useState(false);
  const [docData, setDocData] = useState<SanctionLetterRecord>(() =>
    buildInitialDocData(initialData)
  );

  useEffect(() => {
    setDocData(buildInitialDocData(initialData));
  }, [initialData]);

  const printableRef = useRef<HTMLDivElement>(null);

  const handlePrint = () => {
    const prevTitle = document.title;
    const safeAcc = (docData.loanAccountNo || 'Sanction_Letter').replace(/[^A-Za-z0-9_-]/g, '_');
    document.title = `Golden_Leaf_Sanction_Letter_${safeAcc}`;
    const restoreTitle = () => {
      document.title = prevTitle;
      window.removeEventListener('afterprint', restoreTitle);
    };
    window.addEventListener('afterprint', restoreTitle);
    window.print();
    window.setTimeout(restoreTitle, 1000);
  };

  const handleDownloadPDF = async () => {
    if (!printableRef.current) return;
    setIsDownloadingPdf(true);
    try {
      const safeAcc = (docData.loanAccountNo || 'Sanction_Letter').replace(/[^A-Za-z0-9_-]/g, '_');
      await downloadElementAsA4Pdf(
        printableRef.current,
        `Golden_Leaf_Sanction_Letter_${safeAcc}${language === 'ta' ? '_TA' : ''}.pdf`
      );
    } finally {
      setIsDownloadingPdf(false);
    }
  };

  const handleUpdateFinancials = (
    amount: number,
    doc: number,
    gst: number,
    life: number,
    gen: number,
    fore: number
  ) => {
    const totalDeductions = doc + gst + life + gen + (docData.stampDutyCharges || 0);
    const net = Math.max(0, amount - totalDeductions - fore);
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

  const dynamicClauses = useMemo(() => buildDynamicSanctionTermsClauses(docData), [docData]);

  const filteredClauses = useMemo(() => {
    const q = clauseSearch.trim().toLowerCase();
    if (!q) return dynamicClauses;
    return dynamicClauses.filter(
      (c) =>
        c.number.toString() === q ||
        c.titleEn.toLowerCase().includes(q) ||
        c.titleTa.toLowerCase().includes(q) ||
        c.textEn.toLowerCase().includes(q) ||
        c.textTa.toLowerCase().includes(q)
    );
  }, [clauseSearch, dynamicClauses]);

  const explainedLanguageLabel =
    language === 'ta'
      ? 'Tamil (தமிழ்)'
      : language === 'bilingual'
      ? 'English & Tamil (ஆங்கிலம் & தமிழ்)'
      : 'English';

  const formatINR = (val: number) => `₹${Math.round(val || 0).toLocaleString('en-IN')}.00`;

  return (
    <div className="w-full max-w-[1200px] print:max-w-none mx-auto space-y-4 print:space-y-0">
      {/* ─── Top Control Toolbar (Hidden in Print) ─── */}
      <div className="print:hidden bg-white rounded-2xl border border-slate-200/90 shadow-xs p-3.5 sm:p-4 flex flex-col gap-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="text-[11px] font-manrope tabular-nums font-semibold text-slate-500 flex items-center gap-2">
            <span>
              A/C: <strong className="text-[#0B1F3A]">{docData.loanAccountNo}</strong>
            </span>
            <span className="text-slate-300">•</span>
            <span>{docData.sanctionDate}</span>
          </div>

          {/* Actions */}
          <div className="flex items-center gap-2 flex-wrap">
            <DocumentLanguageToggle
              language={language === 'ta' ? 'ta' : 'en'}
              onChange={(lang) => setLanguage(lang)}
              variant="light"
            />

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
              <Edit3
                size={14}
                className={isCustomizeOpen ? 'text-[#D4AF37]' : 'text-slate-500'}
              />
              <span>{language === 'ta' ? 'திருத்து' : 'Customize'}</span>
            </button>

            <button
              type="button"
              onClick={handleDownloadPDF}
              disabled={isDownloadingPdf}
              className="h-9 px-3.5 rounded-xl bg-[#FAF8F3] hover:bg-[#F3EBD3] text-[#0B1F3A] border border-[#D4AF37]/60 text-xs font-bold shadow-2xs inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer transition-colors disabled:opacity-60"
            >
              {isDownloadingPdf ? (
                <Loader2 size={14} className="animate-spin text-[#8C6808]" />
              ) : (
                <Download size={14} className="text-[#8C6808]" />
              )}
              <span>
                {isDownloadingPdf
                  ? language === 'ta'
                    ? 'PDF உருவாகிறது...'
                    : 'Generating PDF...'
                  : language === 'ta'
                    ? 'PDF பதிவிறக்கம்'
                    : 'Download PDF'}
              </span>
            </button>

            <button
              type="button"
              onClick={handlePrint}
              className="h-9 px-4 rounded-xl bg-[#0B1F3A] hover:bg-[#163864] text-white text-xs font-bold shadow-xs inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer transition-colors"
            >
              <Printer size={14} className="text-[#D4AF37]" />
              <span>{language === 'ta' ? 'ஆவணம் அச்சிடு' : 'Print Official Doc'}</span>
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

        {/* Row 2: Section Navigator */}
        <div className="pt-2.5 border-t border-slate-100 flex items-center justify-between gap-2 flex-wrap">
          <div className="flex items-center gap-1.5 flex-wrap text-xs">
            {[
              { id: 'all', label: language === 'ta' ? 'முழு ஆவணம்' : 'All Sections' },
              {
                id: 'schedule',
                label: language === 'ta' ? 'கட்டண அட்டவணை' : 'Section 1: Particulars & Charges',
              },
              {
                id: 'clauses',
                label: language === 'ta' ? 'முக்கிய விதிகள்' : 'Section 2: Sanction Terms',
              },
              {
                id: 'signatures',
                label: language === 'ta' ? 'ஒப்புதல் & கையொப்பங்கள்' : 'Section 3 & Acknowledgement',
              },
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
              <label className="block text-[10px] font-bold text-slate-500 uppercase tracking-wider mb-1">
                Applicant Name
              </label>
              <input
                type="text"
                value={docData.applicantName}
                onChange={(e) => setDocData({ ...docData, applicantName: e.target.value })}
                className="w-full h-9 px-2.5 bg-white border border-slate-300 focus:border-[#D4AF37] rounded-lg text-xs font-medium text-[#0B1F3A] outline-none"
              />
            </div>
            <div>
              <label className="block text-[10px] font-bold text-slate-500 uppercase tracking-wider mb-1">
                Co-Applicant 1
              </label>
              <input
                type="text"
                value={docData.coApplicant1Name}
                onChange={(e) => setDocData({ ...docData, coApplicant1Name: e.target.value })}
                className="w-full h-9 px-2.5 bg-white border border-slate-300 focus:border-[#D4AF37] rounded-lg text-xs font-medium text-[#0B1F3A] outline-none"
              />
            </div>
            <div>
              <label className="block text-[10px] font-bold text-slate-500 uppercase tracking-wider mb-1">
                Loan Account No
              </label>
              <input
                type="text"
                value={docData.loanAccountNo}
                onChange={(e) => setDocData({ ...docData, loanAccountNo: e.target.value })}
                className="w-full h-9 px-2.5 bg-white border border-slate-300 focus:border-[#D4AF37] rounded-lg text-xs font-semibold font-manrope tabular-nums text-[#0B1F3A] outline-none"
              />
            </div>
            <div>
              <label className="block text-[10px] font-bold text-slate-500 uppercase tracking-wider mb-1">
                Sanction Date
              </label>
              <input
                type="text"
                value={docData.sanctionDate}
                onChange={(e) => setDocData({ ...docData, sanctionDate: e.target.value })}
                className="w-full h-9 px-2.5 bg-white border border-slate-300 focus:border-[#D4AF37] rounded-lg text-xs font-medium text-[#0B1F3A] outline-none"
              />
            </div>
            <div>
              <label className="block text-[10px] font-bold text-slate-500 uppercase tracking-wider mb-1">
                Loan Amount (A)
              </label>
              <input
                type="number"
                value={docData.loanAmount || ''}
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
              <label className="block text-[10px] font-bold text-slate-500 uppercase tracking-wider mb-1">
                ROI (% p.a.)
              </label>
              <input
                type="number"
                step="0.1"
                value={docData.fixedRoi || ''}
                onChange={(e) =>
                  setDocData({ ...docData, fixedRoi: parseFloat(e.target.value) || 0 })
                }
                className="w-full h-9 px-2.5 bg-white border border-slate-300 focus:border-[#D4AF37] rounded-lg text-xs font-semibold font-manrope tabular-nums text-[#0B1F3A] outline-none"
              />
            </div>
            <div>
              <label className="block text-[10px] font-bold text-slate-500 uppercase tracking-wider mb-1">
                Tenure Display
              </label>
              <input
                type="text"
                value={docData.tenureDisplay || `${docData.tenureMonths} months`}
                onChange={(e) => setDocData({ ...docData, tenureDisplay: e.target.value })}
                className="w-full h-9 px-2.5 bg-white border border-slate-300 focus:border-[#D4AF37] rounded-lg text-xs font-semibold text-[#0B1F3A] outline-none"
              />
            </div>
            <div>
              <label className="block text-[10px] font-bold text-slate-500 uppercase tracking-wider mb-1">
                Instalment EMI (₹)
              </label>
              <input
                type="number"
                value={docData.tentativeEmiAmount || ''}
                onChange={(e) =>
                  setDocData({
                    ...docData,
                    tentativeEmiAmount: parseFloat(e.target.value) || 0,
                  })
                }
                className="w-full h-9 px-2.5 bg-white border border-slate-300 focus:border-[#D4AF37] rounded-lg text-xs font-bold font-manrope tabular-nums text-[#0B1F3A] outline-none"
              />
            </div>
            <div>
              <label className="block text-[10px] font-bold text-slate-500 uppercase tracking-wider mb-1">
                Doc &amp; Enrolment Fee
              </label>
              <input
                type="number"
                value={docData.documentationCharges || ''}
                onChange={(e) => {
                  const val = parseFloat(e.target.value) || 0;
                  const gst =
                    docData.gstRatePercent === 0 ? 0 : Math.round(val * 0.18);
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
              <label className="block text-[10px] font-bold text-slate-500 uppercase tracking-wider mb-1">
                Life Insurance
              </label>
              <input
                type="number"
                value={docData.lifeInsurancePremium || ''}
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
              <label className="block text-[10px] font-bold text-slate-500 uppercase tracking-wider mb-1">
                General Insurance
              </label>
              <input
                type="number"
                value={docData.generalInsurancePremium || ''}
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
              <label className="block text-[10px] font-bold text-slate-500 uppercase tracking-wider mb-1">
                Net Disbursement (A − B − C)
              </label>
              <div className="h-9 px-2.5 flex items-center bg-emerald-50 border border-emerald-300 rounded-lg text-xs font-extrabold text-emerald-900 font-manrope tabular-nums">
                {formatINR(docData.netDisbursementAmount)}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ─── MASTER SANCTION LETTER PRINTABLE DOCUMENT ─── */}
      <div
        ref={printableRef}
        id="sanction-letter-print-area"
        className="bg-white rounded-2xl border border-slate-300/90 shadow-[0_6px_28px_rgba(11,31,58,0.06)] p-5 sm:p-8 lg:p-10 text-[#0B1F3A] [font-family:'Inter','Plus_Jakarta_Sans','Noto_Sans_Tamil',system-ui,sans-serif] relative overflow-hidden print:overflow-visible print:border-none print:shadow-none print:rounded-none print:p-0 print:m-0"
      >
        {/* Subtle Watermark */}
        <div className="absolute inset-0 flex items-center justify-center pointer-events-none opacity-[0.02] select-none print:hidden">
          <span className="text-7xl sm:text-8xl font-extrabold rotate-[-28deg] tracking-widest text-[#0B1F3A] font-display">
            GOLDEN LEAF FINANCE
          </span>
        </div>

        {/* ── 3-COLUMN MASTER LETTERHEAD TABLE ── */}
        <header className="relative z-10 mb-5 print:break-inside-avoid">
          <div className="border-2 border-[#0B1F3A] rounded-xl overflow-hidden">
            <div className="grid grid-cols-1 sm:grid-cols-[96px_1fr_240px] print:grid-cols-[84px_1fr_205px] divide-y sm:divide-y-0 sm:divide-x print:divide-y-0 print:divide-x divide-slate-300 items-center bg-[#FAF8F3]/60">
              {/* Col 1: Logo */}
              <div className="p-3 flex items-center justify-center bg-white">
                <img
                  src={GOLDEN_LEAF_LOGO_DATA_URL}
                  alt="Golden Leaf Finance Logo"
                  className="w-16 h-16 object-contain"
                />
              </div>

              {/* Col 2: Company Name & Email */}
              <div className="p-3 sm:px-5 text-center sm:text-left">
                <h1 className="font-display text-lg sm:text-xl font-extrabold tracking-tight text-[#0B1F3A] uppercase leading-tight">
                  {language === 'ta'
                    ? 'கோல்டன் லீஃப் பைனான்ஸ் லிமிடெட்'
                    : 'GOLDEN LEAF FINANCE LIMITED'}
                </h1>
                <p className="text-xs font-semibold text-slate-700 mt-1">
                  Email:{' '}
                  <strong className="text-[#0B1F3A]">
                    {SANCTION_TEMPLATE_METADATA.contactEmail}
                  </strong>
                </p>
                <p className="text-[11px] text-slate-500 mt-0.5">
                  {docData.branchName} {docData.branchCode ? `(${docData.branchCode})` : ''} •{' '}
                  {SANCTION_TEMPLATE_METADATA.companyRegEn}
                </p>
              </div>

              {/* Col 3: Sanction Reference */}
              <div className="p-3 sm:px-4 bg-[#0B1F3A] text-white h-full flex flex-col justify-center">
                <div className="text-[10px] font-bold uppercase tracking-wider text-[#F5D061]">
                  {language === 'ta' ? 'கடன் அனுமதி குறிப்பு' : 'LOAN SANCTION REFERENCE'}
                </div>
                <div className="text-xs font-manrope tabular-nums font-bold mt-1">
                  {language === 'ta' ? 'கணக்கு எண்' : 'A/C'}:{' '}
                  <span className="text-white">{docData.loanAccountNo}</span>
                </div>
                <div className="text-xs font-manrope tabular-nums text-slate-200 mt-0.5">
                  {language === 'ta' ? 'தேதி' : 'Date'}:{' '}
                  <strong className="text-white">{docData.sanctionDate}</strong>
                </div>
              </div>
            </div>
          </div>

          {/* Title & Applicability */}
          <div className="mt-4 pt-3 border-b-2 border-[#0B1F3A] pb-3.5 text-center">
            <h2 className="font-display text-sm sm:text-[16px] font-extrabold uppercase tracking-[0.04em] text-[#0B1F3A]">
              {language === 'ta'
                ? 'கட்டண அட்டவணை மற்றும் கடன் அனுமதி கடிதம் / மிக முக்கியமான ஆவணம் (MID)'
                : 'SCHEDULE OF CHARGES CUM SANCTION LETTER / MOST IMPORTANT DOCUMENT (MID)'}
            </h2>
            <p className="text-xs text-slate-700 font-semibold mt-1 font-manrope tabular-nums">
              {language === 'ta'
                ? `${docData.applicantName} (${docData.loanProduct}) — விண்ணப்ப எண்: ${docData.applicationFormNo}`
                : `Terms applicable to ${docData.applicantName} — ${docData.loanProduct} (Application No: ${docData.applicationFormNo})`}
            </p>
          </div>
        </header>

        {/* ── REGULATORY NOTICE ── */}
        <div className="relative z-10 mb-5 px-4 py-3 rounded-xl bg-[#FAF8F3] border border-[#E6D5A7] text-[12px] leading-relaxed text-slate-700">
          <strong className="text-[#0B1F3A]">
            {language === 'ta'
              ? 'ஒழுங்குமுறை அறிவிப்பு மற்றும் விருப்ப காப்பீடு:'
              : 'Regulatory Notice and Voluntary Insurance:'}
          </strong>{' '}
          {language === 'ta'
            ? 'காப்பீடு கட்டாயமில்லை; வாடிக்கையாளர்கள் தானாக முன்வந்து தேர்வு செய்தால் மட்டுமே வழங்கப்படும். கடன் ரத்து செய்யப்பட்டால், இணைக்கப்பட்ட காப்பீடும் காப்பீட்டு நிறுவனத்தின் விதிப்படி ரத்து செய்யப்படும். RBI/IRDAI விதிகளின்படி அனுமதிக்கப்பட்ட சேவைக் கட்டணத்தை கோல்டன் லீஃப் பைனான்ஸ் பெறலாம்.'
            : 'Insurance is not mandatory and is offered only to borrowers who voluntarily opt for it. If the loan is cancelled, the linked policy will be cancelled as per the insurer’s terms. Golden Leaf Finance may receive facilitation fees as permitted under applicable RBI/IRDAI guidelines.'}
        </div>

        {/* ── SECTION 1: LOAN PARTICULARS AND SCHEDULE OF CHARGES ── */}
        {(activeSection === 'all' || activeSection === 'schedule') && (
          <section className="relative z-10 space-y-5 mb-8">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-300 pb-2">
              <h3 className="font-display text-sm font-extrabold uppercase tracking-[0.05em] text-[#0B1F3A] flex items-center gap-2">
                <FileText size={15} className="text-[#D4AF37]" />
                <span>
                  {language === 'ta'
                    ? 'பிரிவு 1: கடன் விவரங்கள் மற்றும் கட்டண அட்டவணை'
                    : 'SECTION 1: LOAN PARTICULARS AND SCHEDULE OF CHARGES'}
                </span>
              </h3>
              <span className="text-[10.5px] font-bold text-[#7A5A0B] bg-[#FAF8F3] border border-[#E6D5A7] px-2.5 py-0.5 rounded-full">
                {docData.loanProduct}
              </span>
            </div>

            {/* ── UNIFIED SINGLE-BOX MASTER SCHEDULE (LOAN DETAILS + RATE & CHARGES) ── */}
            <div className="border border-slate-300 rounded-xl overflow-hidden bg-white shadow-2xs print:break-inside-avoid">
              <table className="w-full text-xs border-collapse">
                <thead>
                  <tr className="bg-[#0B1F3A] text-white uppercase text-[10.5px] tracking-wider">
                    <th className="py-2.5 px-4 text-left font-bold w-[60%]">
                      {language === 'ta'
                        ? 'கடன் விவரங்கள் & கட்டணப் பட்டியல்'
                        : 'Loan Details & Charge Particulars'}
                    </th>
                    <th className="py-2.5 px-4 text-right font-bold text-[#F5D061] w-[40%]">
                      {language === 'ta' ? 'விவரங்கள் / தொகை (₹)' : 'Particulars / Amount (INR)'}
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200">
                  <tr className="bg-[#FAF8F3] border-b border-slate-200">
                    <td
                      colSpan={2}
                      className="py-2 px-4 text-[10.5px] font-bold uppercase tracking-wider text-[#0B1F3A] border-l-4 border-l-[#D4AF37]"
                    >
                      {language === 'ta' ? 'கடன் விவரங்கள்' : 'Loan Details'}
                    </td>
                  </tr>
                  {[
                    {
                      label: language === 'ta' ? 'விண்ணப்பதாரர் பெயர்' : 'Name of Applicant',
                      val: docData.applicantName,
                      valClass: 'font-bold text-[#0B1F3A]',
                    },
                    {
                      label: language === 'ta' ? 'இணை விண்ணப்பதாரர் 1' : 'Co-applicant 1',
                      val: docData.coApplicant1Name || '—',
                    },
                    {
                      label: language === 'ta' ? 'இணை விண்ணப்பதாரர் 2' : 'Co-applicant 2',
                      val: docData.coApplicant2Name || (language === 'ta' ? 'இல்லை' : 'None'),
                    },
                    {
                      label: language === 'ta' ? 'கடன் கணக்கு எண்' : 'Loan Account Number',
                      val: docData.loanAccountNo,
                      valClass: 'font-bold text-[#0B1F3A]',
                    },
                    {
                      label: language === 'ta' ? 'கடன் திட்டம்' : 'Loan Product / Scheme',
                      val: docData.loanProduct,
                    },
                    {
                      label: language === 'ta' ? 'கடன் காலம்' : 'Tenure',
                      val: docData.tenureDisplay || `${docData.tenureMonths} months`,
                    },
                    {
                      label: language === 'ta' ? 'திரும்பச் செலுத்தும் முறை' : 'Repayment Frequency',
                      val: docData.repaymentFrequency,
                    },
                    {
                      label: language === 'ta' ? 'தவணைகளின் எண்ணிக்கை' : 'No. of Instalments',
                      val: String(docData.numberOfEmis),
                    },
                    {
                      label: language === 'ta' ? 'தவணைத் தொகை (EMI)' : 'Instalment Amount (EMI)',
                      val: formatINR(docData.tentativeEmiAmount),
                      valClass: 'font-bold text-[#0B1F3A]',
                    },
                    {
                      label: language === 'ta' ? 'கடனின் நோக்கம்' : 'Loan Purpose',
                      val: docData.loanPurpose,
                    },
                  ].map((row, idx) => (
                    <tr key={row.label} className={idx % 2 === 0 ? 'bg-white' : 'bg-[#FAF8F3]/45'}>
                      <td className="py-2.5 px-4 text-slate-600 font-medium align-middle">{row.label}</td>
                      <td
                        className={`py-2.5 px-4 text-right font-manrope tabular-nums align-middle ${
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
                      className="py-2 px-4 text-[10.5px] font-bold uppercase tracking-wider text-[#0B1F3A] border-l-4 border-l-[#0B1F3A]"
                    >
                      {language === 'ta' ? 'வட்டி விகிதம் மற்றும் கட்டணங்கள்' : 'Rate and Charges'}
                    </td>
                  </tr>
                  {[
                    {
                      label:
                        language === 'ta'
                          ? `வட்டி விகிதம் (${docData.roiBasis || 'Fixed'}, குறைந்தபட்ச இருப்பு முறை)`
                          : `Rate of Interest (${docData.roiBasis || 'Fixed'}, reducing balance)`,
                      val: language === 'ta' ? `${docData.fixedRoi}% ஆண்டுக்கு` : `${docData.fixedRoi}% p.a.`,
                      valClass: 'font-bold text-emerald-700',
                    },
                    {
                      label:
                        language === 'ta' ? 'ஆண்டு சதவீத விகிதம் (APR)' : 'Annual Percentage Rate (APR)',
                      val:
                        language === 'ta'
                          ? `${docData.aprPercent ?? docData.fixedRoi}% ஆண்டுக்கு`
                          : `${docData.aprPercent ?? docData.fixedRoi}% p.a.`,
                      valClass: 'font-bold text-[#0B1F3A]',
                    },
                    {
                      label:
                        language === 'ta' ? 'அனுமதிக்கப்பட்ட கடன் தொகை (A)' : 'Loan Amount Sanctioned (A)',
                      val: formatINR(docData.loanAmount),
                      labelClass: 'font-bold text-[#0B1F3A]',
                      valClass: 'font-extrabold text-emerald-800',
                    },
                    {
                      label:
                        language === 'ta'
                          ? 'ஆவண மற்றும் பதிவு கட்டணங்கள்'
                          : 'Documentation and Enrolment Charges',
                      val: formatINR(docData.documentationCharges),
                    },
                    {
                      label:
                        language === 'ta'
                          ? `ஆவண கட்டணத்தின் மீதான GST (${docData.gstRatePercent ?? 18}%)`
                          : `GST on Documentation (${docData.gstRatePercent ?? 18}%)`,
                      val: formatINR(docData.gstOnCharges),
                    },
                    {
                      label:
                        language === 'ta'
                          ? 'ஆயுள் காப்பீட்டுத் தொகை (விருப்பம்)'
                          : 'Life Insurance Premium (optional)',
                      val: formatINR(docData.lifeInsurancePremium),
                    },
                    {
                      label:
                        language === 'ta'
                          ? 'பொதுக் காப்பீட்டுத் தொகை (விருப்பம்)'
                          : 'General Insurance Premium (optional)',
                      val: formatINR(docData.generalInsurancePremium),
                    },
                    {
                      label: language === 'ta' ? 'முத்திரைத்தாள் கட்டணம் (Stamp Duty)' : 'Stamp Duty',
                      val: formatINR(docData.stampDutyCharges),
                    },
                    {
                      label:
                        language === 'ta' ? 'மொத்த பிடித்தம் செய்யப்பட்ட கட்டணங்கள் (B)' : 'Total Charges Deducted (B)',
                      val: formatINR(docData.totalChargesDeducted),
                      rowBg: 'bg-rose-50/70',
                      labelClass: 'font-bold text-rose-900',
                      valClass: 'font-bold text-rose-700',
                    },
                    {
                      label:
                        language === 'ta'
                          ? 'பழைய கடன் முன்-முடிப்புத் தொகை (C)'
                          : 'Foreclosure of Existing Loan (C)',
                      val: formatINR(docData.existingLoanForeclosureAmount),
                    },
                  ].map((row, idx) => (
                    <tr
                      key={row.label}
                      className={row.rowBg || (idx % 2 === 0 ? 'bg-white' : 'bg-[#FAF8F3]/45')}
                    >
                      <td className={`py-2.5 px-4 align-middle ${row.labelClass || 'text-slate-600 font-medium'}`}>
                        {row.label}
                      </td>
                      <td
                        className={`py-2.5 px-4 text-right font-manrope tabular-nums align-middle whitespace-nowrap ${
                          row.valClass || 'font-medium text-[#0B1F3A]'
                        }`}
                      >
                        {row.val}
                      </td>
                    </tr>
                  ))}
                </tbody>
                <tfoot>
                  <tr className="bg-emerald-50/95 border-t-2 border-emerald-600">
                    <td className="py-2.5 px-4 text-emerald-950 font-extrabold uppercase text-[11px] tracking-wide align-middle">
                      {language === 'ta'
                        ? 'வழங்கப்படும் நிகர கடன் தொகை (A − B − C)'
                        : 'Net Disbursement Payable (A − B − C)'}
                    </td>
                    <td className="py-2.5 px-4 text-right font-manrope tabular-nums font-extrabold text-sm text-emerald-900 align-middle whitespace-nowrap">
                      {formatINR(docData.netDisbursementAmount)}
                    </td>
                  </tr>
                </tfoot>
              </table>
            </div>

            {/* Dynamic Loan-Type Specific Details (Gold Ornament/Vault, Business Shop/UTR, Group/Center) */}
            {docData.loanSpecificDetails && docData.loanSpecificDetails.length > 0 && (
              <div className="border border-[#E6D5A7] rounded-xl overflow-hidden bg-[#FAF8F3]/50">
                <div className="px-3.5 py-2 bg-[#FAF8F3] border-b border-[#E6D5A7] text-[10.5px] font-bold uppercase tracking-wider text-[#7A5A0B]">
                  {language === 'ta'
                    ? 'கடன் சார்ந்த பிணை மற்றும் பட்டுவாடா விவரங்கள்'
                    : 'Loan-Specific Collateral & Disbursement Particulars'}
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 divide-y sm:divide-y-0 sm:divide-x divide-[#E6D5A7]/60 text-xs">
                  {docData.loanSpecificDetails.map((item) => (
                    <div key={item.label} className="px-3.5 py-2 flex justify-between gap-3">
                      <span className="text-slate-600 font-medium">{item.label}</span>
                      <strong className="text-[#0B1F3A] text-right font-manrope tabular-nums">
                        {item.value}
                      </strong>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* OTHER CHARGES AND LOAN TERMS */}
            <div className="border border-slate-300 rounded-xl overflow-hidden">
              <table className="w-full text-xs border-collapse">
                <thead>
                  <tr className="bg-[#FAF8F3] border-b border-slate-300 text-[#0B1F3A] uppercase text-[10.5px] tracking-wider">
                    <th className="py-2.5 px-3.5 text-left font-extrabold w-2/5">
                      {language === 'ta'
                        ? 'பிற கட்டணங்கள் மற்றும் கடன் விதிகள் — தலைப்பு'
                        : 'OTHER CHARGES AND LOAN TERMS — Term'}
                    </th>
                    <th className="py-2.5 px-3.5 text-left font-extrabold">
                      {language === 'ta' ? 'விவரங்கள்' : 'Details'}
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200">
                  {[
                    [language === 'ta' ? 'திரும்பச் செலுத்தும் முறை' : 'Repayment Mode', docData.repaymentMode],
                    [
                      language === 'ta' ? 'தவணை செலுத்த வேண்டிய தேதி' : 'Due Date',
                      docData.dueDateText ||
                        `Every Month ${formatOrdinal(docData.emiDueDate)}`,
                    ],
                    [
                      language === 'ta' ? 'தாமதத்திற்கான அபராதக் கட்டணம்' : 'Penal Charges for Delay',
                      language === 'ta'
                        ? `${docData.penalChargesText} (நிலுவைத் தொகைக்கு மட்டும்)`
                        : `${docData.penalChargesText}, on the overdue amount only`,
                    ],
                    [language === 'ta' ? 'காசோலை / ஆட்டோ-டெபிட் மறுப்பு' : 'Cheque / Mandate Bounce', docData.chequeBounceChargesText],
                    [language === 'ta' ? 'காசோலை / ECS மாற்றக் கட்டணம்' : 'Cheque / ECS Swap', docData.swapChargesText],
                    [
                      language === 'ta' ? 'லாக்-இன் காலம் (Lock-in)' : 'Lock-in Period',
                      docData.foreclosureLockInDays > 0
                        ? `${docData.foreclosureLockInDays} ${language === 'ta' ? 'நாட்கள்' : 'Days'}`
                        : language === 'ta'
                          ? 'இல்லை (No Lock-in)'
                          : 'Nil (No Lock-in)',
                    ],
                    [
                      language === 'ta' ? 'முன்கூட்டியே கடன் முடிப்பு & பகுதி செலுத்துதல்' : 'Foreclosure and Part-payment',
                      `${docData.foreclosureChargesText}${
                        docData.partPaymentChargesText
                          ? ` • ${language === 'ta' ? 'பகுதி செலுத்துதல்' : 'Part-payment'}: ${docData.partPaymentChargesText}`
                          : ''
                      }`,
                    ],
                    [
                      language === 'ta' ? 'நிலுவை அறிவிப்பு (நேரடி)' : 'Overdue notice delivered, no publication',
                      docData.bounceNoticeFeeText || '₹750 + GST',
                    ],
                    [
                      language === 'ta' ? 'நிலுவை அறிவிப்பு (பத்திரிகை வெளியீடு)' : 'Overdue notice undelivered, publication needed',
                      docData.undeliveredNoticeFeeText || '₹1,700 + GST',
                    ],
                    [
                      language === 'ta' ? 'ஏல அறிவிப்பு (அடமான கடன்கள் மட்டும்)' : 'Auction notice (secured loans only)',
                      docData.auctionNoticeFeeText || '₹300 + GST',
                    ],
                    [language === 'ta' ? 'கடன் திரும்பப் பெறும் அறிவிப்பு' : 'Loan recall notice', docData.recallNoticeFeeText || '₹200 + GST'],
                  ].map(([term, details], idx) => (
                    <tr
                      key={String(term)}
                      className={idx % 2 === 0 ? 'bg-white' : 'bg-[#FAF8F3]/40'}
                    >
                      <td className="py-2 px-3.5 text-slate-600 font-semibold">{term}</td>
                      <td className="py-2 px-3.5 text-[#0B1F3A] font-medium font-manrope tabular-nums">
                        {details}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {/* Statutory Note */}
            <div className="px-4 py-2.5 rounded-xl bg-amber-50/70 border border-[#E6D5A7] text-xs text-slate-700 leading-relaxed">
              {language === 'ta' ? (
                <>
                  <strong className="text-[#0B1F3A]">சட்டப்பூர்வ குறிப்பு:</strong> வெற்று காசோலைகளை வழங்க வேண்டாம். அனைத்து காசோலைகளும் <strong>கோல்டன் லீஃப் பைனான்ஸ் லிமிடெட்</strong> பெயரில் "Account Payee Only" எனக் குறிப்பிட்டு கடன் கணக்கு எண்{' '}
                  <strong className="font-manrope tabular-nums text-[#0B1F3A]">
                    {docData.loanAccountNo}
                  </strong>{' '}
                  எழுதி வழங்கப்பட வேண்டும்.
                </>
              ) : (
                <>
                  <strong className="text-[#0B1F3A]">Statutory Note:</strong> Do not issue blank
                  cheques. All cheques must be Account Payee only, in favour of{' '}
                  <strong>Golden Leaf Finance Limited</strong>, quoting Loan Account No.{' '}
                  <strong className="font-manrope tabular-nums text-[#0B1F3A]">
                    {docData.loanAccountNo}
                  </strong>
                  .
                </>
              )}
            </div>

            {/* SANCTIONED AND AUTHORISED STRIP */}
            <div className="border border-slate-300 rounded-xl p-4 flex flex-col sm:flex-row print:flex-row items-center justify-between gap-4 bg-[#FAF8F3]/45 print:break-inside-avoid">
              <div className="space-y-1 text-center sm:text-left">
                <div className="text-[11px] font-extrabold uppercase tracking-wider text-[#0B1F3A]">
                  {language === 'ta'
                    ? 'கோல்டன் லீஃப் பைனான்ஸ் லிமிடெட் மூலம் அனுமதிக்கப்பட்டு அங்கீகரிக்கப்பட்டது'
                    : 'SANCTIONED AND AUTHORISED BY GOLDEN LEAF FINANCE LIMITED'}
                </div>
                <div className="text-xs text-slate-700 font-medium">
                  {language === 'ta' ? 'அங்கீகரிக்கப்பட்ட அதிகாரி:' : 'Authorised Signatory:'}{' '}
                  <strong className="text-[#0B1F3A]">{docData.authorisedOfficerName}</strong>{' '}
                  <span className="mx-1 text-slate-300">|</span>
                  {language === 'ta' ? 'பணியாளர் எண்:' : 'Emp ID:'}{' '}
                  <strong className="font-manrope tabular-nums text-[#0B1F3A]">
                    {docData.authorisedOfficerEmpId}
                  </strong>{' '}
                  <span className="mx-1 text-slate-300">|</span>
                  {language === 'ta' ? 'கையொப்பம்:' : 'Signature:'}{' '}
                  <span className="inline-block w-28 border-b border-slate-400 align-middle" />
                </div>
              </div>
              <div className="shrink-0 flex flex-col items-center">
                <img
                  src={OFFICIAL_SEAL_URL}
                  alt="Golden Leaf Finance Official Seal"
                  className="w-16 h-16 sm:w-[72px] sm:h-[72px] object-contain pointer-events-none select-none"
                />
              </div>
            </div>
          </section>
        )}

        {/* ── SECTION 2: SANCTION TERMS AND CONDITIONS ── */}
        {(activeSection === 'all' || activeSection === 'clauses') && (
          <section className="relative z-10 space-y-4 mb-8 pt-5 border-t-2 border-[#0B1F3A]">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-200 pb-2.5">
              <div>
                <h3 className="font-display text-sm font-extrabold uppercase tracking-[0.05em] text-[#0B1F3A] flex items-center gap-2">
                  <Scale size={15} className="text-[#D4AF37]" />
                  <span>
                    {language === 'ta'
                      ? 'பிரிவு 2: கடன் அனுமதி விதிகள் மற்றும் நிபந்தனைகள்'
                      : 'SECTION 2: SANCTION TERMS AND CONDITIONS'}
                  </span>
                </h3>
                <p className="text-xs text-slate-600 mt-0.5">
                  {language === 'ta'
                    ? 'இந்திய ஒப்பந்தச் சட்டம், 1872 மற்றும் பொருந்தக்கூடிய ரிசர்வ் வங்கி வழிகாட்டுதல்களுக்கு உட்பட்டது.'
                    : 'Governed by the Indian Contract Act, 1872 and applicable RBI directions.'}
                </p>
              </div>

              <div className="print:hidden relative w-48">
                <Search
                  size={13}
                  className="absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none"
                />
                <input
                  type="text"
                  value={clauseSearch}
                  onChange={(e) => setClauseSearch(e.target.value)}
                  placeholder="Filter clauses..."
                  className="w-full h-8 pl-8 pr-6 rounded-lg bg-slate-50 border border-slate-200 focus:border-[#D4AF37] text-xs text-[#0B1F3A] outline-none"
                />
                {clauseSearch && (
                  <button
                    type="button"
                    onClick={() => setClauseSearch('')}
                    className="absolute right-1.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-[#0B1F3A] cursor-pointer"
                  >
                    <X size={12} />
                  </button>
                )}
              </div>
            </div>

            <div className="text-[12.5px] leading-relaxed text-slate-800 space-y-1">
              <p className="font-bold text-[#0B1F3A]">
                {language === 'ta'
                  ? `அன்புள்ள ${docData.applicantName},`
                  : `Dear ${docData.applicantName},`}
              </p>
              <p>
                {language === 'ta'
                  ? `உங்கள் கடன் விண்ணப்பம் ${docData.applicationFormNo} அடிப்படையில், கீழ்க்கண்ட நிபந்தனைகளுக்கு உட்பட்டு கோல்டன் லீஃப் பைனான்ஸ் லிமிடெட் உங்கள் கடனை அனுமதிக்கிறது.`
                  : `With reference to your loan application ${docData.applicationFormNo}, Golden Leaf Finance Limited is pleased to sanction your loan on the following terms.`}
              </p>
            </div>

            <ol className="space-y-2.5 text-[12.5px] leading-relaxed text-slate-700">
              {filteredClauses.map((clause) => (
                <li key={clause.number} className="pb-2 border-b border-slate-100 last:border-b-0 print:break-inside-avoid">
                  {language === 'bilingual' ? (
                    <div className="grid grid-cols-1 md:grid-cols-2 print:grid-cols-2 gap-3">
                      <div>
                        <strong className="text-[#0B1F3A]">
                          {clause.number}. {clause.titleEn}.
                        </strong>{' '}
                        <span>{clause.textEn}</span>
                      </div>
                      <div className="md:border-l md:border-slate-200 md:pl-3">
                        <strong className="text-[#0B1F3A]">
                          {clause.number}. {clause.titleTa}.
                        </strong>{' '}
                        <span>{clause.textTa}</span>
                      </div>
                    </div>
                  ) : language === 'ta' ? (
                    <div>
                      <strong className="text-[#0B1F3A]">
                        {clause.number}. {clause.titleTa}.
                      </strong>{' '}
                      <span>{clause.textTa}</span>
                    </div>
                  ) : (
                    <div>
                      <strong className="text-[#0B1F3A]">
                        {clause.number}. {clause.titleEn}.
                      </strong>{' '}
                      <span>{clause.textEn}</span>
                    </div>
                  )}
                </li>
              ))}
            </ol>
          </section>
        )}

        {/* ── SECTION 3: ELECTRONIC DECLARATIONS (IT ACT, 2000) ── */}
        {(activeSection === 'all' || activeSection === 'signatures') && (
          <section className="relative z-10 space-y-3 mb-8 pt-5 border-t-2 border-slate-200">
            <h3 className="font-display text-sm font-extrabold uppercase tracking-[0.05em] text-[#0B1F3A] flex items-center gap-2">
              <ShieldCheck size={15} className="text-[#D4AF37]" />
              <span>
                {language === 'ta'
                  ? 'பிரிவு 3: மின்னணு உறுதிமொழிகள் (IT ACT, 2000)'
                  : 'SECTION 3: ELECTRONIC DECLARATIONS (IT ACT, 2000)'}
              </span>
            </h3>
            <ol className="text-[12.5px] leading-relaxed text-slate-700 space-y-1.5">
              {(language === 'ta'
                ? ELECTRONIC_RECORD_DECLARATIONS.ta
                : ELECTRONIC_RECORD_DECLARATIONS.en
              ).map((dec) => (
                <li key={dec.clauseNo} className="flex items-start gap-2">
                  <span className="font-bold text-[#0B1F3A] font-manrope tabular-nums shrink-0">
                    ({dec.clauseNo})
                  </span>
                  <span>{dec.text}</span>
                </li>
              ))}
            </ol>
          </section>
        )}

        {/* ── ACKNOWLEDGEMENT & 3-COLUMN FOOTER TABLE ── */}
        {(activeSection === 'all' || activeSection === 'signatures') && (
          <section className="relative z-10 space-y-4 pt-5 border-t-2 border-[#0B1F3A] print:break-inside-avoid">
            <div className="space-y-1">
              <h3 className="font-display text-sm font-extrabold uppercase tracking-[0.05em] text-[#0B1F3A]">
                {language === 'ta' ? 'ஒப்புதல் (ACKNOWLEDGEMENT)' : 'ACKNOWLEDGEMENT'}
              </h3>
              <p className="text-xs text-slate-700 leading-relaxed">
                {language === 'ta'
                  ? `கையொப்பமிடுவதற்கு முன் கவனமாகப் படிக்கவும். இந்த அனுமதி கடிதம் மற்றும் KFS நகலைப் பெற்று, ${explainedLanguageLabel} மொழியில் விளக்கப்பட்டு புரிந்துகொண்டதை உறுதிப்படுத்துகிறேன்/றோம்.`
                  : `Please read carefully before signing. I/We confirm receiving a copy of this Sanction Letter and the KFS, explained to me/us in ${explainedLanguageLabel}.`}
              </p>
            </div>

            <div className="border border-slate-300 rounded-xl overflow-hidden grid grid-cols-1 sm:grid-cols-3 print:grid-cols-3 divide-y sm:divide-y-0 sm:divide-x print:divide-y-0 print:divide-x divide-slate-300 text-xs">
              <div className="p-4 flex flex-col justify-between min-h-[148px] bg-white text-center">
                <div className="space-y-0.5 text-slate-700 text-left">
                  <div>
                    {language === 'ta' ? 'பெயர்' : 'Name'}:{' '}
                    <strong className="text-[#0B1F3A]">{docData.applicantName}</strong>
                  </div>
                  <div>
                    {language === 'ta' ? 'தேதி' : 'Date'}:{' '}
                    <strong className="font-manrope tabular-nums text-[#0B1F3A]">
                      {docData.sanctionDate}
                    </strong>
                  </div>
                </div>
                <div className="mt-10 border-t border-slate-500 pt-1.5">
                  <div className="font-bold text-[#0B1F3A] uppercase text-[11px]">
                    {language === 'ta' ? 'வாடிக்கையாளர்' : 'Customer'}
                  </div>
                </div>
              </div>

              <div className="p-4 flex flex-col justify-between min-h-[148px] bg-white text-center">
                <div className="space-y-0.5 text-slate-700 text-left">
                  <div>
                    {language === 'ta' ? 'பெயர்' : 'Name'}:{' '}
                    <strong className="text-[#0B1F3A]">
                      {docData.coApplicant1Name || (language === 'ta' ? 'இல்லை' : 'None')}
                    </strong>
                  </div>
                  <div>
                    {language === 'ta' ? 'தேதி' : 'Date'}:{' '}
                    <strong className="font-manrope tabular-nums text-[#0B1F3A]">
                      {docData.sanctionDate}
                    </strong>
                  </div>
                </div>
                <div className="mt-10 border-t border-slate-500 pt-1.5">
                  <div className="font-bold text-[#0B1F3A] uppercase text-[11px]">
                    {language === 'ta' ? 'இணை விண்ணப்பதாரர்' : 'Co-applicant'}
                  </div>
                </div>
              </div>

              <div className="p-4 flex flex-col justify-between items-center text-center min-h-[148px] bg-[#FAF8F3]/60">
                <div className="font-bold text-[#0B1F3A] uppercase text-[10px]">
                  {language === 'ta'
                    ? 'கோல்டன் லீஃப் பைனான்ஸ் லிமிடெட் சார்பாக'
                    : 'For Golden Leaf Finance Limited'}
                </div>
                <img
                  src={OFFICIAL_SEAL_URL}
                  alt="Golden Leaf Finance Official Seal"
                  className="w-16 h-16 object-contain my-1 pointer-events-none select-none"
                />
                <div className="w-full border-t border-slate-500 pt-1.5 text-xs text-slate-700">
                  <div className="font-bold text-[#0B1F3A] uppercase text-[11px]">
                    {language === 'ta' ? 'அங்கீகரித்தவர்' : 'Authorised By'}
                  </div>
                  <div className="text-[10px] text-slate-500">
                    {language === 'ta' ? 'கோல்டன் லீஃப் பைனான்ஸ்' : 'Golden Leaf Finance'}
                  </div>
                </div>
              </div>
            </div>
          </section>
        )}
      </div>
    </div>
  );
};
