// ──────────────────────────────────────────────────
// Golden Leaf Finance — Sample Printable FD Bond Certificate
// Admin Auto-Generated Official Legal Document (Section 9)
// ──────────────────────────────────────────────────

import React, { useState, useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import { Printer, Download, X, Shield, Loader2, ShieldCheck, FileText } from 'lucide-react';
import type { FixedDeposit, FDCustomer } from '../../../types/fd.types';
import type { Investor } from '../../../types/investor.types';
import { numberToWords } from '../../../utils/fdCalculations';
import { getCertificateTitleSetting } from '../../../services/fdService';
import { generateFDBondPDF } from '../../../utils/pdfLazy';
import { openBondCertificatePrintWindow, escapeBondHtml } from '../../../utils/bondPrintTemplate';
import { OFFICIAL_SEAL_URL } from '../../../utils/officialSealDataUrl';
const goldenLeafLogo = '/logo-icon.png';

export type FDBondSealMode = 'seal' | 'non-seal';

interface FDBondCertificateModalProps {
  fd: FixedDeposit;
  investor?: Investor | FDCustomer | null;
  onClose: () => void;
}

export const FDBondCertificateModal: React.FC<FDBondCertificateModalProps> = ({
  fd,
  investor,
  onClose,
}) => {
  const [sealMode, setSealMode] = useState<FDBondSealMode | null>(null);
  const [isDownloadingPdf, setIsDownloadingPdf] = useState(false);
  const certTitle = getCertificateTitleSetting();

  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  useEffect(() => {
    setSealMode(null);
  }, [fd.id]);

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

  const fullAddress = (() => {
    if (!investor?.address) return 'Registered Depositor Address on File';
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
    if (!joined && !pin) return 'Registered Depositor Address on File';
    return pin ? `${joined}${joined ? ' - ' : ''}${pin}` : joined;
  })();

  const custId = fd.investorId ? fd.investorId.replace('GLF-INV-', 'GLF-CUST-') : 'GLF-CUST-0001';
  const issueDate = new Date(fd.bondIssuedAt || fd.createdAt).toLocaleDateString('en-IN');
  const tenureLabel = `${fd.tenureYears > 0 ? `${fd.tenureYears} Year(s) ` : ''}${fd.tenureMonths > 0 ? `${fd.tenureMonths} Month(s) ` : ''}(${fd.totalDays} Days)`;
  const tdsLabel = fd.tdsStatus === 'Standard TDS' ? 'Standard 10% TDS' : `${fd.tdsStatus} Uploaded (0% TDS)`;

  const handleDownloadPDF = async () => {
    setIsDownloadingPdf(true);
    try {
      await generateFDBondPDF(fd, investor, certTitle, undefined, { includeSeal });
    } finally {
      setIsDownloadingPdf(false);
    }
  };

  const handlePrint = () => {
    openBondCertificatePrintWindow({
      windowTitle: `${certTitle} - ${fd.fdNumber}`,
      branchName: fd.branchName || 'Main Branch',
      documentTitle: `Official ${certTitle}`,
      watermarkText: 'GOLDEN LEAF FINANCE',
      metaLeftLabel: 'FD Bond / Receipt No:',
      metaLeftValue: fd.fdNumber,
      metaCenterLabel: 'Customer ID:',
      metaCenterValue: custId,
      metaRightLabel: 'Issue Date:',
      metaRightValue: issueDate,
      preambleHtml: `<p style="margin:0;"><strong>THIS IS TO CERTIFY THAT</strong> Goldenleaf Finance has received from <strong style="color:#0B1F3A;text-transform:uppercase;">${escapeBondHtml(fd.investorName)}</strong> (PAN: <strong style="font-family:monospace;">${escapeBondHtml(fd.investorPan)}</strong>, Mobile: <strong style="font-family:monospace;">${escapeBondHtml(fd.investorMobile)}</strong>, Residing at: <span>${escapeBondHtml(fullAddress)}</span>) a sum of <strong style="color:#8C6808;font-family:monospace;">Rs. ${escapeBondHtml(fd.principal.toLocaleString('en-IN'))}/-</strong> (<em>Rupees ${escapeBondHtml(numberToWords(fd.principal))} Only</em>) as a Fixed Deposit under the terms, tenure, and interest rate specified below, payable upon maturity or as per the registered standing instructions:</p>`,
      tableHeaders: [
        'DEPOSIT PARTICULARS',
        'VERIFIED BOND TERMS',
        'FINANCIAL SUMMARY',
        'VERIFIED FIGURES',
      ],
      rows: [
        {
          leftLabel: 'Deposit Scheme & Payout',
          leftValue:
            fd.scheme === 'cumulative'
              ? 'Cumulative (Re-Investment)'
              : `Non-Cumulative (${fd.payoutFrequency})`,
          rightLabel: 'Principal Deposit Amount',
          rightValue: `Rs. ${fd.principal.toLocaleString('en-IN')}`,
          rightBold: true,
        },
        {
          leftLabel: 'Holding Pattern',
          leftValue: fd.holdingPattern,
          rightLabel: 'Effective Interest Rate',
          rightValue: `${fd.effectiveRate.toFixed(2)}% per annum`,
          rightColor: '#059669',
          rightBold: true,
        },
        {
          leftLabel: 'Value Date (Start Date)',
          leftValue: new Date(fd.valueDate).toLocaleDateString('en-IN'),
          leftMono: true,
          rightLabel: 'Periodic Interest Payout',
          rightValue:
            fd.periodicPayoutAmount > 0
              ? `Rs. ${fd.periodicPayoutAmount.toLocaleString('en-IN')}`
              : 'N.A. (At Maturity)',
          rightColor: '#1E40AF',
        },
        {
          leftLabel: 'Deposit Tenure',
          leftValue: tenureLabel,
          leftMono: true,
          rightLabel: 'Total Interest Payable',
          rightValue: `Rs. ${fd.totalGrossInterest.toLocaleString('en-IN')}`,
          rightBold: true,
        },
        {
          leftLabel: 'Exact Maturity Date',
          leftValue: new Date(fd.maturityDate).toLocaleDateString('en-IN'),
          leftMono: true,
          rightLabel: 'TDS Status (15G / 15H)',
          rightValue: tdsLabel,
        },
        {
          leftLabel: 'Registered Nominee',
          leftValue: `${fd.nominee.fullName} (${fd.nominee.relationship})`,
          rightLabel: 'Final Maturity Value',
          rightValue: `Rs. ${fd.netMaturityValue.toLocaleString('en-IN')}`,
          rightColor: '#8C6808',
          rightBold: true,
          rightBg: '#FAF6ED',
          rightLarge: true,
        },
        {
          leftLabel: 'Payment Mode & UTR/Chq',
          leftValue: `${fd.fundingMode} - ${fd.utrNumber}`,
          leftMono: true,
          rightLabel: 'Maturity Instruction (SI)',
          rightValue: fd.maturityInstruction,
        },
      ],
      sigLeftTitle: 'Depositor / Customer',
      sigLeftSub: fd.investorName,
      sigCenterTitle: 'Verified By (Branch Manager)',
      sigCenterSub: fd.branchName || 'Main Branch',
      sigRightTitle: 'Authorized Signatory',
      sigRightSub: sigRightSubText,
      includeSeal,
      termsHeading: 'Certificate Security, Lien & Surrender Terms Printed on Reverse of Bond:',
      termsParagraphsHtml: [
        '<strong>Non-Transferable Instrument:</strong> This Fixed Deposit Bond is non-negotiable and cannot be transferred or pledged without written lien authorization from Goldenleaf Finance.',
        '<strong>Premature Closure &amp; Bank Payouts:</strong> Premature withdrawal requires surrendering the original Bond with a signed request; penalty interest rates and adjustment of periodic interest already paid apply.',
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
        aria-label="Select FD Bond Certificate Format"
      >
        <div
          onClick={(e) => e.stopPropagation()}
          className="bg-white rounded-2xl shadow-[0_28px_70px_-15px_rgba(11,31,58,0.5)] max-w-lg w-full overflow-hidden border border-slate-900/15 animate-fade-in"
        >
          <div className="flex items-center justify-between gap-3 px-5 py-4 bg-gradient-to-r from-[#0B1F3A] via-[#12294A] to-[#19355E] text-white border-b-2 border-[#D4AF37]/75">
            <div className="flex items-center gap-2.5">
              <Shield size={20} className="text-[#D4AF37] shrink-0" />
              <div>
                <h3 className="font-display font-bold text-sm sm:text-base tracking-wide">
                  Select FD Bond Certificate Format
                </h3>
                <p className="text-[11px] text-[#94A3B8]">
                  {fd.investorName} · <span className="font-mono text-[#D4AF37]">{fd.fdNumber}</span>
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close FD Bond Format Selector"
              className="p-2 rounded-xl hover:bg-white/10 text-white/75 hover:text-white transition-colors cursor-pointer"
            >
              <X size={18} />
            </button>
          </div>

          <div className="p-5 sm:p-6 bg-[#F8FAFC] space-y-4">
            <p className="text-xs text-[#475569] leading-relaxed">
              Choose whether to issue this Official FD Bond Certificate with the printed{' '}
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
        aria-label="FD Bond seal format"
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
      aria-label="Official FD Bond Certificate"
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
                <Shield size={18} className="text-[#F5D061]" />
              </div>
              <div className="min-w-0">
                <span className="font-display font-bold text-sm sm:text-base tracking-normal text-white block truncate">
                  Official FD Bond Certificate
                </span>
                <span className="text-[11px] text-slate-300/90 font-medium block truncate mt-0.5">
                  Fixed Deposit Instrument · <span className="font-mono text-[#F5D061]/95">{fd.fdNumber}</span> · {fd.branchName || 'Main Branch'}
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
                aria-label="Close FD Bond Certificate"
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

        {/* Certificate Container */}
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
                Registered Office / Branch: {fd.branchName} | Official {certTitle}
              </p>
            </div>

            {/* Meta Row */}
            <div className="cert-meta grid grid-cols-3 items-center text-xs font-sans mb-3 pb-2 border-b border-[#E2E8F0]">
              <div className="cert-meta-left text-left">
                <strong className="text-[#475569]">FD Bond / Receipt No:</strong>{' '}
                <span className="font-mono font-bold text-[#8C6808]">{fd.fdNumber}</span>
              </div>
              <div className="cert-meta-center text-center">
                <strong className="text-[#475569]">Customer ID:</strong>{' '}
                <span className="font-mono font-bold text-[#0B1F3A]">
                  {fd.investorId ? fd.investorId.replace('GLF-INV-', 'GLF-CUST-') : 'GLF-CUST-0001'}
                </span>
              </div>
              <div className="cert-meta-right text-right">
                <strong className="text-[#475569]">Issue Date:</strong>{' '}
                <span className="font-mono font-semibold text-[#0B1F3A]">
                  {new Date(fd.bondIssuedAt || fd.createdAt).toLocaleDateString('en-IN')}
                </span>
              </div>
            </div>

            {/* Legal Certificate Preamble */}
            <div className="text-xs leading-relaxed text-justify mb-4 p-3 bg-[#FAF6ED] border border-[#E2D4B7] rounded-lg">
              <p>
                <strong>THIS IS TO CERTIFY THAT</strong> Goldenleaf Finance has received from{' '}
                <strong className="text-[#0B1F3A] uppercase">{fd.investorName}</strong> (PAN:{' '}
                <strong className="font-mono">{fd.investorPan}</strong>, Mobile:{' '}
                <strong className="font-mono">{fd.investorMobile}</strong>, Residing at:{' '}
                <span>{fullAddress}</span>) a sum of{' '}
                <strong className="text-[#8C6808] font-mono">Rs. {fd.principal.toLocaleString('en-IN')}/-</strong>{' '}
                (<em>Rupees {numberToWords(fd.principal)} Only</em>) as a Fixed Deposit under the terms, tenure, and interest rate specified below, payable upon maturity or as per the registered standing instructions:
              </p>
            </div>

            {/* 2-Column Table */}
            <div className="overflow-x-auto w-full custom-scrollbar mb-4">
              <table className="cert-table w-full border-collapse border border-[#C4A247] text-xs min-w-[620px]">
                <thead>
                  <tr className="bg-[#F8F3E6] text-[#5C4305]">
                    <th className="border border-[#C4A247] p-2 text-left font-bold w-[26%]">DEPOSIT PARTICULARS</th>
                    <th className="border border-[#C4A247] p-2 text-left font-bold w-[24%]">VERIFIED BOND TERMS</th>
                    <th className="border border-[#C4A247] p-2 text-left font-bold w-[26%]">FINANCIAL SUMMARY</th>
                    <th className="border border-[#C4A247] p-2 text-right font-bold w-[24%]">VERIFIED FIGURES</th>
                  </tr>
                </thead>
                <tbody>
                  <tr>
                    <td className="border border-[#C4A247] p-2 font-semibold bg-[#FFFDF7]">Deposit Scheme & Payout</td>
                    <td className="border border-[#C4A247] p-2 capitalize">
                      {fd.scheme === 'cumulative' ? 'Cumulative (Re-Investment)' : `Non-Cumulative (${fd.payoutFrequency})`}
                    </td>
                    <td className="border border-[#C4A247] p-2 font-semibold bg-[#FFFDF7]">Principal Deposit Amount</td>
                    <td className="border border-[#C4A247] p-2 text-right font-bold font-mono">
                      Rs. {fd.principal.toLocaleString('en-IN')}
                    </td>
                  </tr>
                  <tr>
                    <td className="border border-[#C4A247] p-2 font-semibold bg-[#FFFDF7]">Holding Pattern</td>
                    <td className="border border-[#C4A247] p-2">{fd.holdingPattern}</td>
                    <td className="border border-[#C4A247] p-2 font-semibold bg-[#FFFDF7]">Effective Interest Rate</td>
                    <td className="border border-[#C4A247] p-2 text-right font-bold font-mono text-[#059669]">
                      {fd.effectiveRate.toFixed(2)}% per annum
                    </td>
                  </tr>
                  <tr>
                    <td className="border border-[#C4A247] p-2 font-semibold bg-[#FFFDF7]">Value Date (Start Date)</td>
                    <td className="border border-[#C4A247] p-2 font-mono">{new Date(fd.valueDate).toLocaleDateString('en-IN')}</td>
                    <td className="border border-[#C4A247] p-2 font-semibold bg-[#FFFDF7]">Periodic Interest Payout</td>
                    <td className="border border-[#C4A247] p-2 text-right font-mono">
                      {fd.periodicPayoutAmount > 0 ? `Rs. ${fd.periodicPayoutAmount.toLocaleString('en-IN')}` : 'N.A. (At Maturity)'}
                    </td>
                  </tr>
                  <tr>
                    <td className="border border-[#C4A247] p-2 font-semibold bg-[#FFFDF7]">Deposit Tenure</td>
                    <td className="border border-[#C4A247] p-2 font-mono">
                      {fd.tenureYears > 0 ? `${fd.tenureYears} Year(s) ` : ''}
                      {fd.tenureMonths > 0 ? `${fd.tenureMonths} Month(s) ` : ''}
                      ({fd.totalDays} Days)
                    </td>
                    <td className="border border-[#C4A247] p-2 font-semibold bg-[#FFFDF7]">Total Interest Payable</td>
                    <td className="border border-[#C4A247] p-2 text-right font-bold font-mono">
                      Rs. {fd.totalGrossInterest.toLocaleString('en-IN')}
                    </td>
                  </tr>
                  <tr>
                    <td className="border border-[#C4A247] p-2 font-semibold bg-[#FFFDF7]">Exact Maturity Date</td>
                    <td className="border border-[#C4A247] p-2 font-semibold font-mono">{new Date(fd.maturityDate).toLocaleDateString('en-IN')}</td>
                    <td className="border border-[#C4A247] p-2 font-semibold bg-[#FFFDF7]">TDS Status (15G / 15H)</td>
                    <td className="border border-[#C4A247] p-2 text-right font-mono text-[11px]">
                      {fd.tdsStatus === 'Standard TDS' ? 'Standard 10% TDS' : `${fd.tdsStatus} Uploaded (0% TDS)`}
                    </td>
                  </tr>
                  <tr>
                    <td className="border border-[#C4A247] p-2 font-semibold bg-[#FFFDF7]">Registered Nominee</td>
                    <td className="border border-[#C4A247] p-2">
                      {fd.nominee.fullName} ({fd.nominee.relationship})
                    </td>
                    <td className="border border-[#C4A247] p-2 font-semibold bg-[#FFFDF7]">Final Maturity Value</td>
                    <td className="border border-[#C4A247] p-2 text-right font-bold font-mono text-[#8C6808] text-sm bg-[#FAF6ED]">
                      Rs. {fd.netMaturityValue.toLocaleString('en-IN')}
                    </td>
                  </tr>
                  <tr>
                    <td className="border border-[#C4A247] p-2 font-semibold bg-[#FFFDF7]">Payment Mode & UTR/Chq</td>
                    <td className="border border-[#C4A247] p-2 font-mono text-[11px]">
                      {fd.fundingMode} - {fd.utrNumber}
                    </td>
                    <td className="border border-[#C4A247] p-2 font-semibold bg-[#FFFDF7]">Maturity Instruction (SI)</td>
                    <td className="border border-[#C4A247] p-2 text-right text-[11px]">{fd.maturityInstruction}</td>
                  </tr>
                </tbody>
              </table>
            </div>

            {/* Three Signatures */}
            <div className="sig-row flex items-end justify-between mt-14 pt-6 text-center text-xs font-sans">
              <div className="sig-box w-[28%] border-t border-[#475569] pt-1.5">
                <p className="font-semibold text-[#0B1F3A]">Depositor / Customer</p>
                <p className="text-[10px] text-[#64748B]">{fd.investorName}</p>
              </div>

              <div className="sig-box w-[28%] border-t border-[#475569] pt-1.5">
                <p className="font-semibold text-[#0B1F3A]">Verified By (Branch Manager)</p>
                <p className="text-[10px] text-[#64748B]">{fd.branchName}</p>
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

            {/* Reverse Terms & Security Notice */}
            <div className="terms-box mt-6 p-2.5 border border-dashed border-[#C4A247] bg-[#FAF6ED] rounded text-[10px] leading-relaxed text-[#475569] text-justify font-sans">
              <p className="font-bold text-[#5C4305] mb-0.5">
                Certificate Security, Lien & Surrender Terms Printed on Reverse of Bond:
              </p>
              <p>
                <strong>Non-Transferable Instrument:</strong> This Fixed Deposit Bond is non-negotiable and cannot be transferred or pledged without written lien authorization from Goldenleaf Finance.
              </p>
              <p className="mt-0.5">
                <strong>Premature Closure & Bank Payouts:</strong> Premature withdrawal requires surrendering the original Bond with a signed request; penalty interest rates and adjustment of periodic interest already paid apply.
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
