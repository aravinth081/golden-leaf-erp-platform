// ──────────────────────────────────────────────────
// Golden Leaf Finance — Sample Printable FD Bond Certificate
// Admin Auto-Generated Official Legal Document (Section 9)
// ──────────────────────────────────────────────────

import React, { useState } from 'react';
import { Printer, Download, X, Shield, Loader2 } from 'lucide-react';
import type { FixedDeposit, FDCustomer } from '../../../types/fd.types';
import type { Investor } from '../../../types/investor.types';
import { numberToWords } from '../../../utils/fdCalculations';
import { getCertificateTitleSetting } from '../../../services/fdService';
import { generateFDBondPDF } from '../../../utils/pdfLazy';
import { openBondCertificatePrintWindow, escapeBondHtml } from '../../../utils/bondPrintTemplate';
const goldenLeafLogo = '/logo-icon.png';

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
  const [isDownloadingPdf, setIsDownloadingPdf] = useState(false);
  const certTitle = getCertificateTitleSetting();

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
      await generateFDBondPDF(fd, investor, certTitle);
    } finally {
      setIsDownloadingPdf(false);
    }
  };

  const handlePrint = () => {
    openBondCertificatePrintWindow({
      windowTitle: `${certTitle} - ${fd.fdNumber}`,
      branchName: fd.branchName || 'Main Branch',
      documentTitle: `Official ${certTitle}`,
      watermarkText: 'GOLDENLEAF FINANCE',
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
      sigRightSub: 'For Goldenleaf Finance (Official Seal)',
      termsHeading: 'Certificate Security, Lien & Surrender Terms Printed on Reverse of Bond:',
      termsParagraphsHtml: [
        '<strong>Non-Transferable Instrument:</strong> This Fixed Deposit Bond is non-negotiable and cannot be transferred or pledged without written lien authorization from Goldenleaf Finance.',
        '<strong>Premature Closure &amp; Bank Payouts:</strong> Premature withdrawal requires surrendering the original Bond with a signed request; penalty interest rates and adjustment of periodic interest already paid apply.',
      ],
    });
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-5 bg-black/60 backdrop-blur-sm overflow-y-auto">
      <div className="bg-white rounded-3xl shadow-2xl max-w-4xl w-full max-h-[92dvh] flex flex-col overflow-hidden border border-[#D4AF37]/40 my-auto">
        {/* Top Control Bar */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 px-4 sm:px-6 py-4 bg-[#0B1F3A] text-white shrink-0">
          <div className="flex items-center gap-2.5">
            <Shield size={18} className="text-[#D4AF37] shrink-0" />
            <span className="font-display font-bold text-sm sm:text-base tracking-wide">
              Official FD Bond Certificate Preview
            </span>
          </div>

          <div className="flex items-center gap-2 flex-wrap">
            <button
              onClick={handlePrint}
              className="flex-1 sm:flex-none px-3.5 py-2 min-h-[38px] rounded-xl bg-[#D4AF37] hover:bg-[#C9A227] text-white font-semibold text-xs transition-colors flex items-center justify-center gap-1.5 shadow-sm cursor-pointer active:scale-[0.98]"
            >
              <Printer size={14} /> Print Certificate
            </button>
            <button
              onClick={handleDownloadPDF}
              disabled={isDownloadingPdf}
              className="flex-1 sm:flex-none px-3.5 py-2 min-h-[38px] rounded-xl bg-white/10 hover:bg-white/20 disabled:opacity-60 text-white font-semibold text-xs transition-colors flex items-center justify-center gap-1.5 cursor-pointer active:scale-[0.98]"
            >
              {isDownloadingPdf ? <Loader2 size={14} className="animate-spin" /> : <Download size={14} />}
              {isDownloadingPdf ? 'Generating PDF...' : 'Download PDF'}
            </button>
            <button
              onClick={onClose}
              className="p-2 min-h-[38px] min-w-[38px] rounded-xl hover:bg-white/10 text-white/70 hover:text-white transition-colors cursor-pointer flex items-center justify-center shrink-0 ml-auto sm:ml-2"
            >
              <X size={18} />
            </button>
          </div>
        </div>

        {/* Certificate Container */}
        <div className="p-4 sm:p-8 overflow-y-auto flex-1 bg-[#F8FAFC] custom-scrollbar">
          <div className="cert-outer bg-[#FFFDF9] border-[3px] border-double border-[#8C6808] p-6 sm:p-8 rounded-xl shadow-lg relative max-w-3xl mx-auto text-[#1A1A1A] font-serif">
            {/* Watermark */}
            <div className="watermark absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 -rotate-30 text-5xl sm:text-7xl font-extrabold text-[#D4AF37]/[0.07] uppercase tracking-[8px] pointer-events-none select-none whitespace-nowrap">
              GOLDENLEAF FINANCE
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
            <div className="sig-row flex items-end justify-between mt-10 pt-4 text-center text-xs font-sans">
              <div className="sig-box w-[28%] border-t border-[#475569] pt-1.5">
                <p className="font-semibold text-[#0B1F3A]">Depositor / Customer</p>
                <p className="text-[10px] text-[#64748B]">{fd.investorName}</p>
              </div>

              <div className="sig-box w-[28%] border-t border-[#475569] pt-1.5">
                <p className="font-semibold text-[#0B1F3A]">Verified By (Branch Manager)</p>
                <p className="text-[10px] text-[#64748B]">{fd.branchName}</p>
              </div>

              <div className="sig-box w-[34%] border-t border-[#475569] pt-1.5 relative">
                {/* Simulated Stamp Seal */}
                <div className="absolute -top-10 right-4 w-16 h-16 rounded-full border-2 border-dashed border-[#8C6808]/40 flex items-center justify-center text-[8px] font-bold text-[#8C6808]/60 uppercase rotate-12 pointer-events-none">
                  GLF SEAL
                </div>
                <p className="font-semibold text-[#0B1F3A]">Authorized Signatory</p>
                <p className="text-[10px] text-[#64748B]">For Goldenleaf Finance (Official Seal)</p>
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
      </div>
    </div>
  );
};
