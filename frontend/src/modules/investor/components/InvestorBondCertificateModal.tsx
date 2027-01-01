// ──────────────────────────────────────────────────
// Golden Leaf Finance — Official Investor Bond Certificate
// Admin Auto-Generated Capital Contributor Legal Instrument
// Printable & Downloadable PDF Bond Certificate
// ──────────────────────────────────────────────────

import React, { useState, useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import { Printer, Download, X, Award, Loader2, ShieldCheck, FileText } from 'lucide-react';
import type { Investor } from '../../../types/investor.types';
import { numberToWords } from '../../../utils/fdCalculations';
import { formatInvestorTenure } from '../../../utils/tenureFormat';
import { generateInvestorBondPDF } from '../../../utils/pdfLazy';
import {
  openBondCertificatePrintWindow,
  buildBondCertificatePrintHtml,
  escapeBondHtml,
  buildInvestorBondRows,
  computeBondReturnSummary,
  shouldShowInvestorMonthlyPayout,
  type BondMonthlyInterestMode,
  type PrintBondData,
} from '../../../utils/bondPrintTemplate';
import { OFFICIAL_SEAL_URL } from '../../../utils/officialSealDataUrl';
import { numberToWordsTa, type AppDocLanguage } from '../../../utils/documentLanguage';
import { downloadHtmlStringAsA4Pdf } from '../../../utils/documentHtmlPdf';
import { DocumentLanguageToggle } from '../../../components/common/DocumentLanguageToggle';

const goldenLeafLogo = '/logo-icon.png';

export type BondSealMode = 'seal' | 'non-seal';

interface InvestorBondCertificateModalProps {
  investor: Investor;
  onClose: () => void;
}

export const InvestorBondCertificateModal: React.FC<InvestorBondCertificateModalProps> = ({
  investor,
  onClose,
}) => {
  const [sealMode, setSealMode] = useState<BondSealMode | null>(null);
  const [monthlyInterestMode, setMonthlyInterestMode] = useState<BondMonthlyInterestMode>('interest-pay');
  const [language, setLanguage] = useState<AppDocLanguage>('en');
  const [isDownloadingPdf, setIsDownloadingPdf] = useState(false);

  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  useEffect(() => {
    setSealMode(null);
    setMonthlyInterestMode('interest-pay');
  }, [investor.id]);

  useEffect(() => {
    const originalOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        onCloseRef.current();
      }
    };
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.body.style.overflow = originalOverflow;
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, []);

  const isTa = language === 'ta';
  const includeSeal = sealMode !== 'non-seal';
  const sigRightSubText = includeSeal
    ? isTa
      ? 'கோல்டன் லீஃப் பைனான்ஸ் (அதிகாரப்பூர்வ முத்திரை)'
      : 'Golden Leaf Finance (Official Seal)'
    : isTa
      ? 'கோல்டன் லீஃப் பைனான்ஸ்'
      : 'Golden Leaf Finance';

  const principal = Number(investor.investmentAmount || investor.totalPrincipal || 0);
  const interestRate = Number(investor.interestRate || (investor.category === 'Senior Citizen' ? 10.0 : 12.0));
  const tenureMonths = Number(investor.tenureMonths || (investor.tenureYears ? investor.tenureYears * 12 : 12));
  const tenureDisplay = formatInvestorTenure(investor.tenureMonths, investor.tenureYears);
  const payoutFreq = investor.payoutFrequency || 'Monthly';
  const monthlyPayout = investor.monthlyInterest || Math.round((principal * (interestRate / 100)) / 12);
  const totalInterest = investor.totalInterestPayable ?? Math.round(principal * (interestRate / 100) * (tenureMonths / 12));
  const maturityValue = investor.maturityAmount ?? (principal + totalInterest);

  const issueDateStr = investor.investmentDate || new Date(investor.createdAt || Date.now()).toISOString().slice(0, 10);
  const issueDateFormatted = new Date(issueDateStr).toLocaleDateString('en-IN');

  const maturityDateStr = (() => {
    if (investor.maturityDate) return new Date(investor.maturityDate).toLocaleDateString('en-IN');
    const d = new Date(issueDateStr);
    d.setMonth(d.getMonth() + tenureMonths);
    return d.toLocaleDateString('en-IN');
  })();

  const bondNumber = investor.bondNumber || `GLF/INV-BOND/${new Date().getFullYear()}/${investor.investorId.replace('GLF-INV-', '')}`;

  const fullAddress = (() => {
    if (!investor.address) return 'Registered Capital Contributor Address on File';
    const parts = [
      investor.address.doorNo,
      investor.address.street,
      investor.address.town,
      investor.address.district,
      investor.address.state,
    ]
      .map((p) => (p || '').trim())
      .filter(Boolean);
    const joined = parts.join(', ');
    const pin = (investor.address.pinCode || '').trim();
    if (!joined && !pin) return 'Registered Capital Contributor Address on File';
    return pin ? `${joined}${joined ? ' - ' : ''}${pin}` : joined;
  })();

  const showMonthlyPeriodicPayout = shouldShowInvestorMonthlyPayout(
    payoutFreq,
    monthlyPayout,
    monthlyInterestMode
  );
  const returnSummary = computeBondReturnSummary({
    principal,
    totalInterest,
    maturityValue,
    monthlyPayout,
    tenureMonths,
    payoutFreq,
    monthlyInterestMode,
  });

  const bondRows = buildInvestorBondRows({
    language,
    payoutFreq,
    principal,
    category: investor.category,
    interestRate,
    issueDateFormatted,
    monthlyPayout,
    tenureMonths,
    tenureDisplay,
    totalInterest,
    maturityDateStr,
    maturityValue,
    showMonthlyPeriodicPayout,
    monthlyInterestMode,
  });

  const buildPrintData = (): PrintBondData => ({
    windowTitle: `Investor Capital Bond - ${investor.investorId} - ${bondNumber}`,
    language,
    brandTitle: isTa ? 'கோல்டன் லீஃப் பைனான்ஸ்' : 'GOLDENLEAF FINANCE',
    officeLabel: isTa ? 'தலைமை நிறுவனம்' : 'Corporate Entity',
    branchName: isTa ? 'கோல்டன் லீஃப் பைனான்ஸ் (தலைமை அலுவலகம்)' : 'Golden Leaf Finance (Total Company)',
    documentTitle: isTa
      ? 'அதிகாரப்பூர்வ முதலீட்டாளர் மூலதனப் பத்திரம்'
      : 'Official Capital Contributor Bond Certificate',
    watermarkText: 'GOLDEN LEAF FINANCE',
    metaRightLabel: isTa ? 'வழங்கிய தேதி:' : 'Issue Date:',
    metaRightValue: issueDateFormatted,
    preambleHtml: isTa
      ? `<p style="margin:0;"><strong>இதன் மூலம் சான்றளிப்பதாவது:</strong> கோல்டன் லீஃப் பைனான்ஸ் நிறுவனம் <strong style="color:#0B1F3A;text-transform:uppercase;">${escapeBondHtml(investor.fullName)}</strong> (PAN: <strong style="font-family:monospace;">${escapeBondHtml(investor.pan)}</strong>, ஆதார்: <strong style="font-family:monospace;">${escapeBondHtml(investor.aadhaar || 'பதிவில் உள்ளது')}</strong>, கைபேசி: <strong style="font-family:monospace;">${escapeBondHtml(investor.primaryMobile)}</strong>, முகவரி: <span>${escapeBondHtml(fullAddress)}</span>) அவர்களிடமிருந்து மூலதன முதலீடாக <strong style="color:#8C6808;font-family:monospace;">ரூ. ${escapeBondHtml(principal.toLocaleString('en-IN'))}/-</strong> (<em>ரூபாய் ${escapeBondHtml(numberToWordsTa(principal))} மட்டும்</em>) கீழ்க்கண்ட விதிமுறைகள், காலம் மற்றும் நிலையான ஆண்டு வட்டி விகிதத்தின் கீழ் பெற்றுள்ளதை உறுதிசெய்கிறது. வட்டித் தொகை பதிவு செய்யப்பட்ட வங்கிக் கணக்கிற்கு மாதந்தோறும் அல்லது முதிர்வின் போது வழங்கப்படும்:</p>`
      : `<p style="margin:0;"><strong>THIS IS TO CERTIFY THAT</strong> Goldenleaf Finance has registered and received from <strong style="color:#0B1F3A;text-transform:uppercase;">${escapeBondHtml(investor.fullName)}</strong> (PAN: <strong style="font-family:monospace;">${escapeBondHtml(investor.pan)}</strong>, Aadhaar: <strong style="font-family:monospace;">${escapeBondHtml(investor.aadhaar || 'Verified on File')}</strong>, Mobile: <strong style="font-family:monospace;">${escapeBondHtml(investor.primaryMobile)}</strong>, Residing at: <span>${escapeBondHtml(fullAddress)}</span>) a Capital Investment sum of <strong style="color:#8C6808;font-family:monospace;">Rs. ${escapeBondHtml(principal.toLocaleString('en-IN'))}/-</strong> (<em>Rupees ${escapeBondHtml(numberToWords(principal))} Only</em>) under the agreed terms, tenure, and fixed annual interest rate specified below, payable periodically to the designated bank account or upon maturity as per the registered standing instructions:</p>`,
    tableHeaders: isTa
      ? [
          'முதலீட்டு விவரங்கள்',
          'பத்திர நிபந்தனைகள்',
          'நிதி & வருவாய் சுருக்கம்',
          'உறுதிசெய்யப்பட்ட தொகைகள்',
        ]
      : [
          'CAPITAL INVESTMENT PARTICULARS',
          'VERIFIED BOND TERMS',
          'FINANCIAL RETURN SUMMARY',
          'VERIFIED FIGURES',
        ],
    rows: bondRows,
    sigLeftTitle: isTa ? 'வாடிக்கையாளர்' : 'Customer',
    sigLeftSub: investor.fullName,
    sigCenterTitle: isTa ? 'சரிபார்த்தவர் (தலைமை நிர்வாகம்)' : 'Verified By (Corporate Governance)',
    sigCenterSub: isTa ? 'கோல்டன் லீஃப் பைனான்ஸ் — தலைமை அலுவலகம்' : 'Golden Leaf Finance — Head Office',
    sigRightTitle: isTa ? 'அங்கீகரித்தவர்' : 'Authorised By',
    sigRightSub: sigRightSubText,
    includeSeal,
    termsHeading: isTa
      ? 'முதலீட்டாளர் பத்திரம் மற்றும் பாதுகாப்பு நிபந்தனைகள்:'
      : 'Capital Contributor Promissory & Security Conditions Printed on Reverse of Bond:',
    termsParagraphsHtml: isTa
      ? [
          '<strong>முதலீட்டுப் பத்திரம்:</strong> இந்த முதலீட்டாளர் மூலதனப் பத்திரம் கோல்டன் லீஃப் பைனான்ஸ் நிறுவனத்தின் நிர்வாக விதிகளின் கீழ் பெறப்பட்ட மூலதனத் தொகையை உறுதிப்படுத்துகிறது. வட்டித் தொகை நிர்ணயிக்கப்பட்ட சுழற்சியில் வங்கிக் கணக்கிற்கு நேரடியாக அனுப்பப்படும்.',
          '<strong>முதிர்வு &amp; முன்கூட்டியே முடித்தல்:</strong> முதிர்வின் போதோ அல்லது முன்கூட்டியே தொகையைப் பெறவோ இந்த அசல் பத்திரத்துடன் எழுத்துப்பூர்வ கோரிக்கை சமர்ப்பிக்கப்பட வேண்டும். முன்கூட்டியே முடித்தல் நிறுவன விதிமுறைகளுக்கு உட்பட்டது.',
        ]
      : [
          '<strong>Capital Contributor Instrument:</strong> This Investor Capital Bond acknowledges the receipt and registration of capital funds deployed into Goldenleaf Finance under company governance protocols. Interest payouts are transferred directly to the designated bank account on the scheduled payout cycle.',
          '<strong>Redemption &amp; Premature Liquidation:</strong> Redemption upon maturity or premature withdrawal requires submission of written instructions along with this original Bond instrument. Premature closure is subject to administrative processing and applicable statutory guidelines.',
        ],
  });

  const handleDownloadPDF = async () => {
    setIsDownloadingPdf(true);
    try {
      if (isTa) {
        const safeId = (investor.investorId || 'INVESTOR').replace(/[^A-Za-z0-9_-]/g, '_');
        await downloadHtmlStringAsA4Pdf(
          buildBondCertificatePrintHtml(buildPrintData()),
          `Investor_Capital_Bond_${safeId}_TA${includeSeal ? '' : '_NonSeal'}.pdf`,
          { singlePage: true }
        );
      } else {
        await generateInvestorBondPDF(investor, undefined, {
          includeSeal,
          showMonthlyPeriodicPayout,
          monthlyInterestMode,
        });
      }
    } finally {
      setIsDownloadingPdf(false);
    }
  };

  const handlePrint = () => {
    openBondCertificatePrintWindow(buildPrintData());
  };

  if (sealMode === null) {
    const promptModal = (
      <div
        className="fixed inset-0 z-[9999] flex items-center justify-center p-3 sm:p-5 bg-slate-950/65 backdrop-blur-sm"
        onClick={onClose}
        role="dialog"
        aria-modal="true"
        aria-label="Select Bond Certificate Format"
      >
        <div
          onClick={(e) => e.stopPropagation()}
          className="bg-white rounded-2xl shadow-[0_28px_70px_-15px_rgba(11,31,58,0.5)] max-w-lg w-full overflow-hidden border border-slate-900/15 animate-fade-in"
        >
          <div className="flex items-center justify-between gap-3 px-5 py-4 bg-gradient-to-r from-[#0B1F3A] via-[#12294A] to-[#19355E] text-white border-b-2 border-[#D4AF37]/75">
            <div className="flex items-center gap-2.5">
              <Award size={20} className="text-[#D4AF37] shrink-0" />
              <div>
                <h3 className="font-display font-bold text-sm sm:text-base tracking-wide">
                  Select Bond Certificate Format
                </h3>
                <p className="text-[11px] text-[#94A3B8]">
                  {investor.fullName} · <span className="font-mono text-[#D4AF37]">{bondNumber}</span>
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close Bond Format Selector"
              className="p-2 rounded-xl hover:bg-white/10 text-white/75 hover:text-white transition-colors cursor-pointer"
            >
              <X size={18} />
            </button>
          </div>

          <div className="p-5 sm:p-6 bg-[#F8FAFC] space-y-4">
            <div className="rounded-2xl bg-white border border-slate-200 p-3.5 space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] font-bold uppercase tracking-wider text-[#0B1F3A]">
                  Monthly Interest &amp; Language Option
                </span>
                <DocumentLanguageToggle language={language} onChange={setLanguage} variant="light" />
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <button
                  type="button"
                  onClick={() => setMonthlyInterestMode('interest-pay')}
                  className={`text-left p-3 rounded-xl border-2 transition-all cursor-pointer ${
                    monthlyInterestMode === 'interest-pay'
                      ? 'bg-[#FFFDF7] border-[#D4AF37] shadow-2xs'
                      : 'bg-slate-50/70 border-slate-200 hover:border-slate-300'
                  }`}
                >
                  <div className="flex items-center justify-between">
                    <span className="font-display font-bold text-xs text-[#0B1F3A]">
                      Interest Pay
                    </span>
                    <span
                      className={`w-2.5 h-2.5 rounded-full ${
                        monthlyInterestMode === 'interest-pay' ? 'bg-[#D4AF37]' : 'bg-slate-300'
                      }`}
                    />
                  </div>
                  <p className="text-[10.5px] text-slate-600 mt-1 leading-snug">
                    Deducts monthly paid interest and lists Total Return &amp; Net Maturity (Principal + Final Month) separately.
                  </p>
                </button>

                <button
                  type="button"
                  onClick={() => setMonthlyInterestMode('no-pay-interest')}
                  className={`text-left p-3 rounded-xl border-2 transition-all cursor-pointer ${
                    monthlyInterestMode === 'no-pay-interest'
                      ? 'bg-[#FFFDF7] border-[#0B1F3A] shadow-2xs'
                      : 'bg-slate-50/70 border-slate-200 hover:border-slate-300'
                  }`}
                >
                  <div className="flex items-center justify-between">
                    <span className="font-display font-bold text-xs text-[#0B1F3A]">
                      No Pay Interest
                    </span>
                    <span
                      className={`w-2.5 h-2.5 rounded-full ${
                        monthlyInterestMode === 'no-pay-interest' ? 'bg-[#0B1F3A]' : 'bg-slate-300'
                      }`}
                    />
                  </div>
                  <p className="text-[10.5px] text-slate-600 mt-1 leading-snug">
                    Full Principal + Total Interest shown together at maturity without deducting monthly interest payouts.
                  </p>
                </button>
              </div>
            </div>

            <p className="text-xs text-[#475569] leading-relaxed">
              Choose whether to issue this Official Investor Capital Bond with the printed{' '}
              <strong className="text-[#0B1F3A]">Official Golden Leaf Finance Seal</strong> or leave the Authorized Signatory seal space blank for physical stamping.
            </p>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
              <button
                type="button"
                onClick={() => setSealMode('seal')}
                className="text-left p-4 rounded-2xl bg-white hover:bg-[#FFFDF7] border-2 border-[#D4AF37]/60 hover:border-[#D4AF37] shadow-sm transition-all cursor-pointer group flex flex-col justify-between gap-2"
              >
                <div>
                  <div className="flex items-center justify-between mb-2">
                    <span className="p-1 rounded-xl bg-[#FAF7F0] border border-[#D4AF37]/40 inline-flex items-center justify-center">
                      <img src={OFFICIAL_SEAL_URL} alt="Official Seal Preview" className="w-9 h-9 object-contain" />
                    </span>
                    <span className="text-[10px] font-bold uppercase px-2 py-0.5 rounded-full bg-[#ECFDF5] text-[#059669] border border-[#A7F3D0]">
                      Official Stamp
                    </span>
                  </div>
                  <h4 className="font-display font-bold text-sm text-[#0B1F3A] group-hover:text-[#8C6808]">
                    Seal
                  </h4>
                  <p className="text-[11px] text-[#64748B] mt-1 leading-relaxed">
                    Standard certificate with embossed <strong className="text-[#8C6808]">Official Golden Leaf Finance Seal</strong> above Authorized Signatory.
                  </p>
                </div>
                <span className="text-[11px] font-bold text-[#8C6808] mt-1">
                  Open with Seal →
                </span>
              </button>

              <button
                type="button"
                onClick={() => setSealMode('non-seal')}
                className="text-left p-4 rounded-2xl bg-white hover:bg-slate-50 border-2 border-[#E2E8F0] hover:border-[#0B1F3A] shadow-sm transition-all cursor-pointer group flex flex-col justify-between gap-2"
              >
                <div>
                  <div className="flex items-center justify-between mb-2">
                    <span className="p-2 rounded-xl bg-slate-100 text-[#0B1F3A] border border-slate-200">
                      <FileText size={18} />
                    </span>
                    <span className="text-[10px] font-bold uppercase px-2 py-0.5 rounded-full bg-slate-100 text-[#475569] border border-slate-200">
                      Blank Seal Zone
                    </span>
                  </div>
                  <h4 className="font-display font-bold text-sm text-[#0B1F3A]">
                    Non-Seal
                  </h4>
                  <p className="text-[11px] text-[#64748B] mt-1 leading-relaxed">
                    Leaves the seal space above Authorized Signatory completely empty for wet-ink stamp.
                  </p>
                </div>
                <span className="text-[11px] font-bold text-[#0B1F3A] mt-1">
                  Open Non-Seal →
                </span>
              </button>
            </div>
          </div>

          <div className="px-5 py-3 bg-white border-t border-[#E2E8F0] flex justify-end">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-bold transition-colors cursor-pointer"
            >
              Cancel
            </button>
          </div>
        </div>
      </div>
    );

    return typeof document !== 'undefined' ? createPortal(promptModal, document.body) : promptModal;
  }

  const renderToolbarControls = () => (
    <>
      <DocumentLanguageToggle language={language} onChange={setLanguage} variant="dark" />

      {/* Segmented Seal / Non-Seal Toggle */}
      <div
        role="group"
        aria-label="Bond seal format"
        className="inline-flex items-center rounded-lg bg-slate-950/45 border border-white/15 p-0.5 h-9 shrink-0 gap-0.5"
      >
        <button
          type="button"
          onClick={() => setSealMode('seal')}
          className={`h-full px-2.5 rounded-md text-[11px] font-semibold transition-all cursor-pointer flex items-center gap-1.5 whitespace-nowrap ${
            includeSeal
              ? 'bg-[#D4AF37]/20 text-[#F5D061] border border-[#D4AF37]/50 shadow-2xs'
              : 'text-slate-300 hover:text-white border border-transparent'
          }`}
        >
          <ShieldCheck size={12} />
          <span>Seal</span>
        </button>
        <button
          type="button"
          onClick={() => setSealMode('non-seal')}
          className={`h-full px-2.5 rounded-md text-[11px] font-semibold transition-all cursor-pointer flex items-center gap-1.5 whitespace-nowrap ${
            !includeSeal
              ? 'bg-white/15 text-white border border-white/25 shadow-2xs'
              : 'text-slate-300 hover:text-white border border-transparent'
          }`}
        >
          <FileText size={12} />
          <span>Non-Seal</span>
        </button>
      </div>

      {/* Segmented Interest Pay / No Pay Interest Toggle */}
      <div
        role="group"
        aria-label="Monthly interest payout display"
        className="inline-flex items-center rounded-lg bg-slate-950/45 border border-white/15 p-0.5 h-9 shrink-0 gap-0.5"
      >
        <button
          type="button"
          onClick={() => setMonthlyInterestMode('interest-pay')}
          title="Show Monthly Periodic Payout only when monthly interest is paid"
          className={`h-full px-2.5 rounded-md text-[11px] font-semibold transition-all cursor-pointer flex items-center gap-1 whitespace-nowrap ${
            monthlyInterestMode === 'interest-pay'
              ? 'bg-[#D4AF37]/20 text-[#F5D061] border border-[#D4AF37]/50 shadow-2xs'
              : 'text-slate-300 hover:text-white border border-transparent'
          }`}
        >
          <span>Interest Pay</span>
        </button>
        <button
          type="button"
          onClick={() => setMonthlyInterestMode('no-pay-interest')}
          title="Show Monthly Periodic Payout even if no monthly interest is paid"
          className={`h-full px-2.5 rounded-md text-[11px] font-semibold transition-all cursor-pointer flex items-center gap-1 whitespace-nowrap ${
            monthlyInterestMode === 'no-pay-interest'
              ? 'bg-white/15 text-white border border-white/25 shadow-2xs'
              : 'text-slate-300 hover:text-white border border-transparent'
          }`}
        >
          <span>No Pay Interest</span>
        </button>
      </div>

      <button
        type="button"
        onClick={handleDownloadPDF}
        disabled={isDownloadingPdf}
        className="h-9 px-3.5 rounded-lg bg-white/[0.07] hover:bg-white/[0.14] disabled:opacity-60 text-slate-100 border border-white/15 font-semibold text-xs transition-colors flex items-center justify-center gap-1.5 cursor-pointer active:scale-[0.98] whitespace-nowrap"
      >
        {isDownloadingPdf ? <Loader2 size={14} className="animate-spin" /> : <Download size={14} />}
        <span>{isDownloadingPdf ? (isTa ? 'PDF உருவாகிறது...' : 'Generating PDF...') : isTa ? 'PDF பதிவிறக்கம்' : 'Download PDF'}</span>
      </button>

      <button
        type="button"
        onClick={handlePrint}
        className="h-9 px-4 rounded-lg bg-gradient-to-b from-[#E5C158] to-[#C9A227] hover:from-[#ECCB69] hover:to-[#D4AF37] text-[#0B1F3A] font-bold text-xs transition-all flex items-center justify-center gap-1.5 shadow-xs cursor-pointer active:scale-[0.98] whitespace-nowrap"
      >
        <Printer size={14} />
        <span>{isTa ? 'பத்திரம் அச்சிடு' : 'Print Certificate'}</span>
      </button>
    </>
  );

  const certificateModal = (
    <div
      className="fixed inset-0 z-[9999] flex items-center justify-center p-3 sm:p-5 bg-slate-950/65 backdrop-blur-sm overflow-y-auto"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label="Official Investor Capital Bond Certificate"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="bg-white rounded-2xl shadow-[0_28px_70px_-15px_rgba(11,31,58,0.5)] max-w-5xl w-full max-h-[94dvh] flex flex-col overflow-hidden border border-slate-900/15 my-auto animate-fade-in"
      >
        {/* Top Executive Control Bar */}
        <div className="px-5 sm:px-6 py-4 bg-gradient-to-r from-[#0B1F3A] via-[#12294A] to-[#19355E] text-white border-b-2 border-[#D4AF37]/75 shrink-0">
          <div className="flex items-center justify-between gap-4">
            <div className="flex items-center gap-3.5 min-w-0">
              <div className="w-9 h-9 rounded-lg bg-[#D4AF37]/15 border border-[#D4AF37]/40 flex items-center justify-center shrink-0">
                <Award size={18} className="text-[#F5D061]" />
              </div>
              <div className="min-w-0">
                <span className="font-display font-bold text-sm sm:text-base tracking-normal text-white block truncate">
                  Investor Capital Bond Certificate
                </span>
                <span className="text-[11px] text-slate-300/90 font-medium block truncate mt-0.5">
                  Promissory Instrument · <span className="font-mono text-[#F5D061]/95">{bondNumber}</span> · Admin Master Register
                </span>
              </div>
            </div>

            <div className="flex items-center gap-2 shrink-0">
              <div className="hidden lg:flex items-center gap-2.5 shrink-0 flex-nowrap">
                {renderToolbarControls()}
              </div>

              <span className="hidden lg:block w-px h-5 bg-white/15 mx-0.5" aria-hidden="true" />

              <button
                type="button"
                onClick={onClose}
                aria-label="Close Bond Certificate"
                className="p-1.5 h-9 w-9 rounded-lg text-slate-300 hover:text-white hover:bg-white/10 transition-colors cursor-pointer flex items-center justify-center shrink-0"
              >
                <X size={18} />
              </button>
            </div>
          </div>

          <div className="flex lg:hidden items-center justify-between gap-2 flex-wrap pt-3 mt-3 border-t border-white/10">
            {renderToolbarControls()}
          </div>
        </div>

        {/* Certificate Scroll Area */}
        <div className="p-4 sm:p-8 overflow-y-auto flex-1 bg-[#F8FAFC] custom-scrollbar">
          <div className="cert-outer bg-[#FFFDF9] border-[3px] border-double border-[#8C6808] p-6 sm:p-8 rounded-xl shadow-lg relative overflow-hidden max-w-3xl mx-auto text-[#1A1A1A] font-serif">
            {/* Watermark */}
            <div className="watermark absolute inset-0 flex items-center justify-center pointer-events-none select-none overflow-hidden z-0">
              <span className="rotate-[-28deg] text-4xl sm:text-[54px] font-extrabold text-[#8C6808]/[0.10] uppercase tracking-[0.14em] whitespace-nowrap font-serif">
                GOLDEN LEAF FINANCE
              </span>
            </div>

            {/* Header */}
            <div className="text-center pb-3 border-b-2 border-[#8C6808] mb-4">
              <div className="flex items-center justify-center gap-3 mb-1">
                <img src={goldenLeafLogo} alt="Logo" className="w-10 h-10 object-contain" />
                <h1 className="text-2xl sm:text-3xl font-extrabold text-[#8C6808] tracking-widest uppercase font-serif">
                  {isTa ? 'கோல்டன் லீஃப் பைனான்ஸ்' : 'GOLDENLEAF FINANCE'}
                </h1>
              </div>
              <p className="text-[11px] font-sans text-[#475569] font-medium tracking-wide">
                {isTa
                  ? 'தலைமை நிறுவனம்: கோல்டன் லீஃப் பைனான்ஸ் | அதிகாரப்பூர்வ முதலீட்டாளர் மூலதனப் பத்திரம்'
                  : 'Corporate Entity: Golden Leaf Finance (Total Company) | Official Capital Contributor Bond Certificate'}
              </p>
            </div>

            {/* Meta Row */}
            <div className="cert-meta flex items-center justify-center text-xs font-sans mb-3 pb-2 border-b border-[#E2E8F0]">
              <div className="cert-meta-right text-center">
                <strong className="text-[#475569]">{isTa ? 'வழங்கிய தேதி:' : 'Issue Date:'}</strong>{' '}
                <span className="font-mono font-semibold text-[#0B1F3A]">{issueDateFormatted}</span>
              </div>
            </div>

            {/* Legal Certificate Preamble */}
            <div className="text-xs leading-relaxed text-justify mb-4 p-3 bg-[#FAF6ED] border border-[#E2D4B7] rounded-lg">
              {isTa ? (
                <p>
                  <strong>இதன் மூலம் சான்றளிப்பதாவது:</strong> கோல்டன் லீஃப் பைனான்ஸ் நிறுவனம்{' '}
                  <strong className="text-[#0B1F3A] uppercase">{investor.fullName}</strong> (PAN:{' '}
                  <strong className="font-mono">{investor.pan}</strong>, ஆதார்:{' '}
                  <strong className="font-mono">{investor.aadhaar || 'பதிவில் உள்ளது'}</strong>, கைபேசி:{' '}
                  <strong className="font-mono">{investor.primaryMobile}</strong>, முகவரி:{' '}
                  <span>{fullAddress}</span>) அவர்களிடமிருந்து மூலதன முதலீடாக{' '}
                  <strong className="text-[#8C6808] font-mono">ரூ. {principal.toLocaleString('en-IN')}/-</strong>{' '}
                  (<em>ரூபாய் {numberToWordsTa(principal)} மட்டும்</em>) கீழ்க்கண்ட விதிமுறைகள், காலம் மற்றும் நிலையான ஆண்டு வட்டி விகிதத்தின் கீழ் பெற்றுள்ளதை உறுதிசெய்கிறது. வட்டித் தொகை பதிவு செய்யப்பட்ட வங்கிக் கணக்கிற்கு மாதந்தோறும் அல்லது முதிர்வின் போது வழங்கப்படும்:
                </p>
              ) : (
                <p>
                  <strong>THIS IS TO CERTIFY THAT</strong> Goldenleaf Finance has registered and received from{' '}
                  <strong className="text-[#0B1F3A] uppercase">{investor.fullName}</strong> (PAN:{' '}
                  <strong className="font-mono">{investor.pan}</strong>, Aadhaar:{' '}
                  <strong className="font-mono">{investor.aadhaar || 'Verified on File'}</strong>, Mobile:{' '}
                  <strong className="font-mono">{investor.primaryMobile}</strong>, Residing at:{' '}
                  <span>{fullAddress}</span>) a Capital Investment sum of{' '}
                  <strong className="text-[#8C6808] font-mono">Rs. {principal.toLocaleString('en-IN')}/-</strong>{' '}
                  (<em>Rupees {numberToWords(principal)} Only</em>) under the agreed terms, tenure, and fixed annual interest rate specified below, payable periodically to the designated bank account or upon maturity as per the registered standing instructions:
                </p>
              )}
            </div>

            {/* 4-Column Table */}
            <div className="overflow-x-auto w-full custom-scrollbar mb-4">
              <table className="cert-table w-full border-collapse border border-[#C4A247] text-xs min-w-[620px]">
                <thead>
                  <tr className="bg-[#F8F3E6] text-[#5C4305]">
                    <th className="border border-[#C4A247] p-2 text-left font-bold w-[26%]">
                      {isTa ? 'முதலீட்டு விவரங்கள்' : 'CAPITAL INVESTMENT PARTICULARS'}
                    </th>
                    <th className="border border-[#C4A247] p-2 text-left font-bold w-[24%]">
                      {isTa ? 'பத்திர நிபந்தனைகள்' : 'VERIFIED BOND TERMS'}
                    </th>
                    <th className="border border-[#C4A247] p-2 text-left font-bold w-[26%]">
                      {isTa ? 'நிதி & வருவாய் சுருக்கம்' : 'FINANCIAL RETURN SUMMARY'}
                    </th>
                    <th className="border border-[#C4A247] p-2 text-right font-bold w-[24%]">
                      {isTa ? 'உறுதிசெய்யப்பட்ட தொகைகள்' : 'VERIFIED FIGURES'}
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {bondRows.map((row) => {
                    if (row.fullSpanValue) {
                      return (
                        <tr key={row.leftLabel}>
                          <td className="border border-[#C4A247] p-2 font-semibold bg-[#FFFDF7]">
                            {row.leftLabel}
                          </td>
                          <td
                            colSpan={3}
                            className={`border border-[#C4A247] p-2 ${row.leftMono ? 'font-mono text-[11px]' : ''} ${row.leftBold ? 'font-bold' : ''}`}
                          >
                            {row.leftValue}
                          </td>
                        </tr>
                      );
                    }
                    return (
                      <tr key={row.leftLabel}>
                        <td className="border border-[#C4A247] p-2 font-semibold bg-[#FFFDF7]">
                          {row.leftLabel}
                        </td>
                        <td
                          className={`border border-[#C4A247] p-2 ${row.leftMono ? 'font-mono text-[11px]' : ''} ${row.leftBold ? 'font-bold' : ''}`}
                        >
                          {row.leftValue}
                        </td>
                        <td className="border border-[#C4A247] p-2 font-semibold bg-[#FFFDF7]">
                          {row.rightLabel}
                        </td>
                        <td
                          className={`border border-[#C4A247] p-2 text-right font-mono ${row.rightBold ? 'font-bold' : ''} ${row.rightLarge ? 'text-sm' : ''}`}
                          style={{
                            ...(row.rightColor ? { color: row.rightColor } : {}),
                            ...(row.rightBg ? { backgroundColor: row.rightBg } : {}),
                          }}
                        >
                          {row.rightValue}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            {/* Signatures */}
            <div className="sig-row flex items-end justify-between mt-16 pt-7 text-center text-xs font-sans">
              <div className="sig-box w-[28%] border-t border-[#475569] pt-1.5">
                <p className="font-semibold text-[#0B1F3A]">{isTa ? 'வாடிக்கையாளர்' : 'Customer'}</p>
                <p className="text-[10px] text-[#64748B]">{investor.fullName}</p>
              </div>

              <div className="sig-box w-[28%] border-t border-[#475569] pt-1.5">
                <p className="font-semibold text-[#0B1F3A]">
                  {isTa ? 'சரிபார்த்தவர் (தலைமை நிர்வாகம்)' : 'Verified By (Corporate Governance)'}
                </p>
                <p className="text-[10px] text-[#64748B]">
                  {isTa ? 'கோல்டன் லீஃப் பைனான்ஸ் — தலைமை அலுவலகம்' : 'Golden Leaf Finance — Head Office'}
                </p>
              </div>

              <div className="sig-box w-[34%] border-t border-[#475569] pt-1.5 relative">
                {/* Official Corporate Stamp Seal (omitted in Non-Seal mode leaving space clean) */}
                {includeSeal && (
                  <img
                    src={OFFICIAL_SEAL_URL}
                    alt="Golden Leaf Finance Official Seal"
                    className="absolute -top-[78px] left-1/2 -translate-x-1/2 w-[74px] h-[74px] object-contain pointer-events-none select-none drop-shadow-xs"
                  />
                )}
                <p className="font-semibold text-[#0B1F3A]">{isTa ? 'அங்கீகரித்தவர்' : 'Authorised By'}</p>
                <p className="text-[10px] text-[#64748B]">{sigRightSubText}</p>
              </div>
            </div>

            {/* Reverse Terms & Promissory Notes */}
            <div className="terms-box mt-6 p-2.5 border border-dashed border-[#C4A247] bg-[#FAF6ED] rounded text-[10px] leading-relaxed text-[#475569] text-justify font-sans">
              <p className="font-bold text-[#5C4305] mb-0.5">
                {isTa
                  ? 'முதலீட்டாளர் பத்திரம் மற்றும் பாதுகாப்பு நிபந்தனைகள்:'
                  : 'Capital Contributor Promissory & Security Conditions Printed on Reverse of Bond:'}
              </p>
              {isTa ? (
                <>
                  <p>
                    <strong>முதலீட்டுப் பத்திரம்:</strong> இந்த முதலீட்டாளர் மூலதனப் பத்திரம் கோல்டன் லீஃப் பைனான்ஸ் நிறுவனத்தின் நிர்வாக விதிகளின் கீழ் பெறப்பட்ட மூலதனத் தொகையை உறுதிப்படுத்துகிறது. வட்டித் தொகை நிர்ணயிக்கப்பட்ட சுழற்சியில் வங்கிக் கணக்கிற்கு நேரடியாக அனுப்பப்படும்.
                  </p>
                  <p className="mt-0.5">
                    <strong>முதிர்வு &amp; முன்கூட்டியே முடித்தல்:</strong> முதிர்வின் போதோ அல்லது முன்கூட்டியே தொகையைப் பெறவோ இந்த அசல் பத்திரத்துடன் எழுத்துப்பூர்வ கோரிக்கை சமர்ப்பிக்கப்பட வேண்டும். முன்கூட்டியே முடித்தல் நிறுவன விதிமுறைகளுக்கு உட்பட்டது.
                  </p>
                </>
              ) : (
                <>
                  <p>
                    <strong>Capital Contributor Instrument:</strong> This Investor Capital Bond acknowledges the receipt and registration of capital funds deployed into Goldenleaf Finance under company governance protocols. Interest payouts are transferred directly to the designated bank account on the scheduled payout cycle.
                  </p>
                  <p className="mt-0.5">
                    <strong>Redemption & Premature Liquidation:</strong> Redemption upon maturity or premature withdrawal requires submission of written instructions along with this original Bond instrument. Premature closure is subject to administrative processing and applicable statutory guidelines.
                  </p>
                </>
              )}
            </div>
          </div>
        </div>

        {/* Institutional Footer Bar */}
        <div className="px-5 sm:px-6 py-3 bg-white border-t border-slate-200 flex items-center justify-between gap-3 shrink-0 flex-wrap">
          <div className="flex items-center gap-2 text-xs text-slate-500 flex-wrap">
            {includeSeal ? (
              <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-emerald-50 text-emerald-800 border border-emerald-200 font-semibold text-[11px]">
                <ShieldCheck size={12} /> {isTa ? 'அதிகாரப்பூர்வ முத்திரை சேர்க்கப்பட்டது' : 'Official Seal Included'}
              </span>
            ) : (
              <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-slate-100 text-slate-700 border border-slate-200 font-semibold text-[11px]">
                <FileText size={12} /> {isTa ? 'முத்திரை இல்லாத வடிவம்' : 'Non-Seal · Blank Stamp Zone'}
              </span>
            )}
            <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-[#FAF6ED] text-[#8C6808] border border-[#E2D4B7] font-semibold text-[11px]">
              {returnSummary.hasPeriodicInterestPaidOut
                ? isTa
                  ? `Interest Pay · ${returnSummary.paidPeriodicPeriods} மா. வட்டி கழித்து நிகர முதிர்வு: ரூ. ${returnSummary.netMaturityPayable.toLocaleString('en-IN')}`
                  : `Interest Pay · Total Return Rs. ${returnSummary.totalReturn.toLocaleString('en-IN')} | Net Maturity Rs. ${returnSummary.netMaturityPayable.toLocaleString('en-IN')}`
                : isTa
                  ? `No Pay Interest · மொத்த முதிர்வு: ரூ. ${returnSummary.totalReturn.toLocaleString('en-IN')}`
                  : `No Pay Interest · Net Maturity / Total Return Rs. ${returnSummary.totalReturn.toLocaleString('en-IN')}`}
            </span>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-[#0B1F3A] text-xs font-bold transition-colors cursor-pointer"
          >
            Close
          </button>
        </div>
      </div>
    </div>
  );

  return typeof document !== 'undefined' ? createPortal(certificateModal, document.body) : certificateModal;
};
