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
import { generateInvestorBondPDF } from '../../../utils/pdfLazy';
import { openBondCertificatePrintWindow, escapeBondHtml } from '../../../utils/bondPrintTemplate';
import { OFFICIAL_SEAL_URL } from '../../../utils/officialSealDataUrl';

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
  const [isDownloadingPdf, setIsDownloadingPdf] = useState(false);

  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  useEffect(() => {
    setSealMode(null);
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

  const includeSeal = sealMode !== 'non-seal';
  const sigRightSubText = includeSeal
    ? 'For Goldenleaf Finance (Official Seal)'
    : 'For Goldenleaf Finance';

  const principal = Number(investor.investmentAmount || investor.totalPrincipal || 0);
  const interestRate = Number(investor.interestRate || (investor.category === 'Senior Citizen' ? 10.0 : 12.0));
  const tenureMonths = Number(investor.tenureMonths || 12);
  const tenureYears = Number(investor.tenureYears || Math.max(1, Math.round(tenureMonths / 12)));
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

  const tdsDisplay =
    investor.taxDeclaration === 'Standard TDS'
      ? 'Standard 10% TDS'
      : `${investor.taxDeclaration} Uploaded (0% TDS)`;

  const handleDownloadPDF = async () => {
    setIsDownloadingPdf(true);
    try {
      await generateInvestorBondPDF(investor, undefined, { includeSeal });
    } finally {
      setIsDownloadingPdf(false);
    }
  };

  const handlePrint = () => {
    openBondCertificatePrintWindow({
      windowTitle: `Investor Capital Bond - ${investor.investorId} - ${bondNumber}`,
      officeLabel: 'Corporate Entity',
      branchName: 'Golden Leaf Finance (Total Company)',
      documentTitle: 'Official Capital Contributor Bond Certificate',
      watermarkText: 'GOLDEN LEAF FINANCE',
      metaLeftLabel: 'Investor Bond No:',
      metaLeftValue: bondNumber,
      metaCenterLabel: 'Investor ID:',
      metaCenterValue: investor.investorId,
      metaRightLabel: 'Issue Date:',
      metaRightValue: issueDateFormatted,
      preambleHtml: `<p style="margin:0;"><strong>THIS IS TO CERTIFY THAT</strong> Goldenleaf Finance has registered and received from <strong style="color:#0B1F3A;text-transform:uppercase;">${escapeBondHtml(investor.fullName)}</strong> (PAN: <strong style="font-family:monospace;">${escapeBondHtml(investor.pan)}</strong>, Aadhaar: <strong style="font-family:monospace;">${escapeBondHtml(investor.aadhaar || 'Verified on File')}</strong>, Mobile: <strong style="font-family:monospace;">${escapeBondHtml(investor.primaryMobile)}</strong>, Residing at: <span>${escapeBondHtml(fullAddress)}</span>) a Capital Investment sum of <strong style="color:#8C6808;font-family:monospace;">Rs. ${escapeBondHtml(principal.toLocaleString('en-IN'))}/-</strong> (<em>Rupees ${escapeBondHtml(numberToWords(principal))} Only</em>) under the agreed terms, tenure, and fixed annual interest rate specified below, payable periodically to the designated bank account or upon maturity as per the registered standing instructions:</p>`,
      tableHeaders: [
        'CAPITAL INVESTMENT PARTICULARS',
        'VERIFIED BOND TERMS',
        'FINANCIAL RETURN SUMMARY',
        'VERIFIED FIGURES',
      ],
      rows: [
        {
          leftLabel: 'Investment Scheme & Payout',
          leftValue: `Capital Contributor (${payoutFreq} Payout)`,
          rightLabel: 'Principal Investment Amount',
          rightValue: `Rs. ${principal.toLocaleString('en-IN')}`,
          rightBold: true,
        },
        {
          leftLabel: 'Investor Category',
          leftValue: investor.category,
          rightLabel: 'Agreed Annual Interest Rate',
          rightValue: `${interestRate.toFixed(2)}% per annum`,
          rightColor: '#059669',
          rightBold: true,
        },
        {
          leftLabel: 'Value Date (Commencement)',
          leftValue: issueDateFormatted,
          leftMono: true,
          rightLabel: 'Monthly Periodic Payout',
          rightValue: payoutFreq === 'Cumulative' ? 'N.A. (At Maturity)' : `Rs. ${monthlyPayout.toLocaleString('en-IN')}`,
          rightColor: '#1E40AF',
          rightBold: true,
        },
        {
          leftLabel: 'Investment Tenure',
          leftValue: `${tenureYears} Year(s) (${tenureMonths} Months)`,
          leftMono: true,
          rightLabel: 'Total Interest Yield',
          rightValue: `Rs. ${totalInterest.toLocaleString('en-IN')}`,
          rightBold: true,
        },
        {
          leftLabel: 'Exact Maturity Date',
          leftValue: maturityDateStr,
          leftMono: true,
          rightLabel: 'TDS Declaration Status',
          rightValue: tdsDisplay,
        },
        {
          leftLabel: 'Payout Bank & Mode',
          leftValue: `${investor.bankAccount?.bankName || 'Bank on File'} (${investor.bankAccount?.payoutMode || 'NEFT'})`,
          leftMono: true,
          rightLabel: 'Net Maturity / Total Return',
          rightValue: `Rs. ${maturityValue.toLocaleString('en-IN')}`,
          rightColor: '#8C6808',
          rightBold: true,
          rightBg: '#FAF6ED',
          rightLarge: true,
        },
        {
          leftLabel: 'Bank Account & IFSC',
          leftValue: `A/C: ••••${investor.bankAccount?.accountNumber?.slice(-4) || 'XXXX'} | IFSC: ${investor.bankAccount?.ifsc || 'N/A'}`,
          leftMono: true,
          rightLabel: 'KYC & Governance Status',
          rightValue: `✓ ${investor.kycStatus || 'VERIFIED'}`,
          rightColor: '#059669',
          rightBold: true,
        },
      ],
      sigLeftTitle: 'Investor / Capital Contributor',
      sigLeftSub: investor.fullName,
      sigCenterTitle: 'Verified By (Corporate Governance)',
      sigCenterSub: 'Golden Leaf Finance — Head Office',
      sigRightTitle: 'Authorized Signatory',
      sigRightSub: sigRightSubText,
      includeSeal,
      termsHeading: 'Capital Contributor Promissory & Security Conditions Printed on Reverse of Bond:',
      termsParagraphsHtml: [
        '<strong>Capital Contributor Instrument:</strong> This Investor Capital Bond acknowledges the receipt and registration of capital funds deployed into Goldenleaf Finance under company governance protocols. Interest payouts are transferred directly to the designated bank account on the scheduled payout cycle.',
        '<strong>Redemption &amp; Premature Liquidation:</strong> Redemption upon maturity or premature withdrawal requires submission of written instructions along with this original Bond instrument. Premature closure is subject to administrative processing and applicable statutory guidelines.',
      ],
    });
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

      <button
        type="button"
        onClick={handleDownloadPDF}
        disabled={isDownloadingPdf}
        className="h-9 px-3.5 rounded-lg bg-white/[0.07] hover:bg-white/[0.14] disabled:opacity-60 text-slate-100 border border-white/15 font-semibold text-xs transition-colors flex items-center justify-center gap-1.5 cursor-pointer active:scale-[0.98] whitespace-nowrap"
      >
        {isDownloadingPdf ? <Loader2 size={14} className="animate-spin" /> : <Download size={14} />}
        <span>{isDownloadingPdf ? 'Generating PDF...' : 'Download PDF'}</span>
      </button>

      <button
        type="button"
        onClick={handlePrint}
        className="h-9 px-4 rounded-lg bg-gradient-to-b from-[#E5C158] to-[#C9A227] hover:from-[#ECCB69] hover:to-[#D4AF37] text-[#0B1F3A] font-bold text-xs transition-all flex items-center justify-center gap-1.5 shadow-xs cursor-pointer active:scale-[0.98] whitespace-nowrap"
      >
        <Printer size={14} />
        <span>Print Certificate</span>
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
                  GOLDENLEAF FINANCE
                </h1>
              </div>
              <p className="text-[11px] font-sans text-[#475569] font-medium tracking-wide">
                Corporate Entity: Golden Leaf Finance (Total Company) | Official Capital Contributor Bond Certificate
              </p>
            </div>

            {/* Meta Row (3 Columns) */}
            <div className="cert-meta grid grid-cols-3 items-center text-xs font-sans mb-3 pb-2 border-b border-[#E2E8F0]">
              <div className="cert-meta-left text-left">
                <strong className="text-[#475569]">Investor Bond No:</strong>{' '}
                <span className="font-mono font-bold text-[#8C6808]">{bondNumber}</span>
              </div>
              <div className="cert-meta-center text-center">
                <strong className="text-[#475569]">Investor ID:</strong>{' '}
                <span className="font-mono font-bold text-[#0B1F3A]">{investor.investorId}</span>
              </div>
              <div className="cert-meta-right text-right">
                <strong className="text-[#475569]">Issue Date:</strong>{' '}
                <span className="font-mono font-semibold text-[#0B1F3A]">{issueDateFormatted}</span>
              </div>
            </div>

            {/* Legal Certificate Preamble */}
            <div className="text-xs leading-relaxed text-justify mb-4 p-3 bg-[#FAF6ED] border border-[#E2D4B7] rounded-lg">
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
            </div>

            {/* 4-Column Table */}
            <div className="overflow-x-auto w-full custom-scrollbar mb-4">
              <table className="cert-table w-full border-collapse border border-[#C4A247] text-xs min-w-[620px]">
                <thead>
                  <tr className="bg-[#F8F3E6] text-[#5C4305]">
                    <th className="border border-[#C4A247] p-2 text-left font-bold w-[26%]">CAPITAL INVESTMENT PARTICULARS</th>
                    <th className="border border-[#C4A247] p-2 text-left font-bold w-[24%]">VERIFIED BOND TERMS</th>
                    <th className="border border-[#C4A247] p-2 text-left font-bold w-[26%]">FINANCIAL RETURN SUMMARY</th>
                    <th className="border border-[#C4A247] p-2 text-right font-bold w-[24%]">VERIFIED FIGURES</th>
                  </tr>
                </thead>
                <tbody>
                  <tr>
                    <td className="border border-[#C4A247] p-2 font-semibold bg-[#FFFDF7]">Investment Scheme & Payout</td>
                    <td className="border border-[#C4A247] p-2 capitalize">
                      Capital Contributor ({payoutFreq} Payout)
                    </td>
                    <td className="border border-[#C4A247] p-2 font-semibold bg-[#FFFDF7]">Principal Investment Amount</td>
                    <td className="border border-[#C4A247] p-2 text-right font-bold font-mono">
                      Rs. {principal.toLocaleString('en-IN')}
                    </td>
                  </tr>
                  <tr>
                    <td className="border border-[#C4A247] p-2 font-semibold bg-[#FFFDF7]">Investor Category</td>
                    <td className="border border-[#C4A247] p-2">{investor.category}</td>
                    <td className="border border-[#C4A247] p-2 font-semibold bg-[#FFFDF7]">Agreed Annual Interest Rate</td>
                    <td className="border border-[#C4A247] p-2 text-right font-bold font-mono text-[#059669]">
                      {interestRate.toFixed(2)}% per annum
                    </td>
                  </tr>
                  <tr>
                    <td className="border border-[#C4A247] p-2 font-semibold bg-[#FFFDF7]">Value Date (Commencement)</td>
                    <td className="border border-[#C4A247] p-2 font-mono">{issueDateFormatted}</td>
                    <td className="border border-[#C4A247] p-2 font-semibold bg-[#FFFDF7]">Monthly Periodic Payout</td>
                    <td className="border border-[#C4A247] p-2 text-right font-bold font-mono text-[#1E40AF]">
                      {payoutFreq === 'Cumulative' ? 'N.A. (At Maturity)' : `Rs. ${monthlyPayout.toLocaleString('en-IN')}`}
                    </td>
                  </tr>
                  <tr>
                    <td className="border border-[#C4A247] p-2 font-semibold bg-[#FFFDF7]">Investment Tenure</td>
                    <td className="border border-[#C4A247] p-2 font-mono">
                      {tenureYears} Year(s) ({tenureMonths} Months)
                    </td>
                    <td className="border border-[#C4A247] p-2 font-semibold bg-[#FFFDF7]">Total Interest Yield</td>
                    <td className="border border-[#C4A247] p-2 text-right font-bold font-mono">
                      Rs. {totalInterest.toLocaleString('en-IN')}
                    </td>
                  </tr>
                  <tr>
                    <td className="border border-[#C4A247] p-2 font-semibold bg-[#FFFDF7]">Exact Maturity Date</td>
                    <td className="border border-[#C4A247] p-2 font-semibold font-mono">{maturityDateStr}</td>
                    <td className="border border-[#C4A247] p-2 font-semibold bg-[#FFFDF7]">TDS Declaration Status</td>
                    <td className="border border-[#C4A247] p-2 text-right font-mono text-[11px]">
                      {investor.taxDeclaration === 'Standard TDS' ? 'Standard 10% TDS' : `${investor.taxDeclaration} Uploaded (0% TDS)`}
                    </td>
                  </tr>
                  <tr>
                    <td className="border border-[#C4A247] p-2 font-semibold bg-[#FFFDF7]">Payout Bank & Mode</td>
                    <td className="border border-[#C4A247] p-2 font-mono text-[11px]">
                      {investor.bankAccount?.bankName || 'Bank on File'} ({investor.bankAccount?.payoutMode || 'NEFT'})
                    </td>
                    <td className="border border-[#C4A247] p-2 font-semibold bg-[#FFFDF7]">Net Maturity / Total Return</td>
                    <td className="border border-[#C4A247] p-2 text-right font-bold font-mono text-[#8C6808] text-sm bg-[#FAF6ED]">
                      Rs. {maturityValue.toLocaleString('en-IN')}
                    </td>
                  </tr>
                  <tr>
                    <td className="border border-[#C4A247] p-2 font-semibold bg-[#FFFDF7]">Bank Account & IFSC</td>
                    <td className="border border-[#C4A247] p-2 font-mono text-[11px]">
                      A/C: ••••{investor.bankAccount?.accountNumber?.slice(-4) || 'XXXX'} | IFSC: {investor.bankAccount?.ifsc || 'N/A'}
                    </td>
                    <td className="border border-[#C4A247] p-2 font-semibold bg-[#FFFDF7]">KYC & Governance Status</td>
                    <td className="border border-[#C4A247] p-2 text-right font-bold text-[11px] text-[#059669]">
                      ✓ {investor.kycStatus || 'VERIFIED'}
                    </td>
                  </tr>
                </tbody>
              </table>
            </div>

            {/* Signatures */}
            <div className="sig-row flex items-end justify-between mt-14 pt-6 text-center text-xs font-sans">
              <div className="sig-box w-[28%] border-t border-[#475569] pt-1.5">
                <p className="font-semibold text-[#0B1F3A]">Investor / Capital Contributor</p>
                <p className="text-[10px] text-[#64748B]">{investor.fullName}</p>
              </div>

              <div className="sig-box w-[28%] border-t border-[#475569] pt-1.5">
                <p className="font-semibold text-[#0B1F3A]">Verified By (Corporate Governance)</p>
                <p className="text-[10px] text-[#64748B]">Golden Leaf Finance — Head Office</p>
              </div>

              <div className="sig-box w-[34%] border-t border-[#475569] pt-1.5 relative">
                {/* Official Corporate Stamp Seal (omitted in Non-Seal mode leaving space clean) */}
                {includeSeal && (
                  <img
                    src={OFFICIAL_SEAL_URL}
                    alt="Golden Leaf Finance Official Seal"
                    className="absolute -top-[76px] left-1/2 -translate-x-1/2 w-20 h-20 object-contain pointer-events-none select-none drop-shadow-xs"
                  />
                )}
                <p className="font-semibold text-[#0B1F3A]">Authorized Signatory</p>
                <p className="text-[10px] text-[#64748B]">{sigRightSubText}</p>
              </div>
            </div>

            {/* Reverse Terms & Promissory Notes */}
            <div className="terms-box mt-6 p-2.5 border border-dashed border-[#C4A247] bg-[#FAF6ED] rounded text-[10px] leading-relaxed text-[#475569] text-justify font-sans">
              <p className="font-bold text-[#5C4305] mb-0.5">
                Capital Contributor Promissory & Security Conditions Printed on Reverse of Bond:
              </p>
              <p>
                <strong>Capital Contributor Instrument:</strong> This Investor Capital Bond acknowledges the receipt and registration of capital funds deployed into Goldenleaf Finance under company governance protocols. Interest payouts are transferred directly to the designated bank account on the scheduled payout cycle.
              </p>
              <p className="mt-0.5">
                <strong>Redemption & Premature Liquidation:</strong> Redemption upon maturity or premature withdrawal requires submission of written instructions along with this original Bond instrument. Premature closure is subject to administrative processing and applicable statutory guidelines.
              </p>
            </div>
          </div>
        </div>

        {/* Institutional Footer Bar */}
        <div className="px-5 sm:px-6 py-3 bg-white border-t border-slate-200 flex items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-2 text-xs text-slate-500">
            {includeSeal ? (
              <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-emerald-50 text-emerald-800 border border-emerald-200 font-semibold text-[11px]">
                <ShieldCheck size={12} /> Official Seal Included
              </span>
            ) : (
              <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-slate-100 text-slate-700 border border-slate-200 font-semibold text-[11px]">
                <FileText size={12} /> Non-Seal · Blank Stamp Zone
              </span>
            )}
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
