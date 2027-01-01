// ──────────────────────────────────────────────────
// Golden Leaf Finance — Gold Loan Pawn Ticket & Pledge Receipt Modal
// Production-Ready • Sample 12 Part A Compliant • Official Vault Pledge Receipt
// ──────────────────────────────────────────────────

import React, { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { motion, AnimatePresence } from 'framer-motion';
import { X, Printer, FileDown, ExternalLink, FileText, CheckCircle2 } from 'lucide-react';
import { type GoldLoanRecord } from '../../../../types/goldLoan.types';
import {
  generateGoldLoanPawnTicketPDF,
  generateGoldLoanPawnTicketPDFBlobUrl,
} from '../../../../utils/pdfLazy';
import {
  computeEffectiveLtvPercent,
  computeGoldLoanTotals,
  resolveGoldLoanCustodianNames,
} from '../../../../utils/goldLoanCalculations';
import { OFFICIAL_SEAL_URL, OFFICIAL_SEAL_DATA_URL } from '../../../../utils/officialSealDataUrl';
import type { AppDocLanguage } from '../../../../utils/documentLanguage';
import { DocumentLanguageToggle } from '../../../../components/common/DocumentLanguageToggle';
import { downloadHtmlStringAsA4Pdf, openHtmlPrintWindow } from '../../../../utils/documentHtmlPdf';

interface GoldLoanPawnTicketModalProps {
  isOpen: boolean;
  onClose: () => void;
  loan: GoldLoanRecord | null;
  onProceedToDisburse?: (loan: GoldLoanRecord) => void;
}

export const GoldLoanPawnTicketModal: React.FC<GoldLoanPawnTicketModalProps> = ({
  isOpen,
  onClose,
  loan,
  onProceedToDisburse,
}) => {
  const [isGeneratingPdf, setIsGeneratingPdf] = useState(false);
  const [language, setLanguage] = useState<AppDocLanguage>('en');
  const isTa = language === 'ta';

  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  // Body scroll lock + Escape dismissal while modal is open
  useEffect(() => {
    if (!isOpen || !loan) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        onCloseRef.current();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [isOpen, loan]);

  if (!isOpen || !loan) return null;

  const safeLocation = loan.safeVaultLocation || {
    safeNumber: 'SAFE-01',
    rackCabinet: 'RACK-B',
    traySlot: 'TRAY-04',
  };
  const dualSign = loan.dualCustodySignoff || {
    isCreditManagerAppraised: false,
    isBranchManagerVaultLocked: false,
  };
  const custodianNames = resolveGoldLoanCustodianNames(loan);
  const items = Array.isArray(loan.items) ? loan.items : [];
  const totals = computeGoldLoanTotals(loan);
  const effectiveLtv = computeEffectiveLtvPercent(
    loan.sanctionedLoanAmount,
    totals.totalAppraisedEligibleValue,
    75
  );
  const canDisburse =
    Boolean(onProceedToDisburse) &&
    (loan.status === 'READY_FOR_DISPOSAL' || loan.status === 'VAULT_LOCKED_PENDING_UTR');

  // ── 1. CLEAN ISOLATED BILINGUAL HTML BUILDER (Print & Tamil A4 PDF) ──
  const buildPawnTicketHtml = (lang: AppDocLanguage = language): string => {
    const ta = lang === 'ta';
    const itemsHtml = items
      .map(
        (item, idx) => `
      <tr>
        <td style="padding: 7px 10px; border-bottom: 1px solid #E2E8F0; text-align: center; font-weight: bold; font-family: monospace;">${idx + 1}</td>
        <td style="padding: 7px 10px; border-bottom: 1px solid #E2E8F0; font-weight: bold; color: #0F172A;">
          ${item.ornamentType}
          ${item.conditionRemarks ? `<span style="display: block; font-size: 8.5px; color: #64748B; font-weight: normal;">${item.conditionRemarks}</span>` : ''}
        </td>
        <td style="padding: 7px 10px; border-bottom: 1px solid #E2E8F0; text-align: center; font-weight: bold;">${Number(item.quantity) || 1}</td>
        <td style="padding: 7px 10px; border-bottom: 1px solid #E2E8F0; text-align: right; font-family: monospace;">${Number(item.grossWeightGrams || 0).toFixed(3)}g</td>
        <td style="padding: 7px 10px; border-bottom: 1px solid #E2E8F0; text-align: right; font-family: monospace; color: #B91C1C;">-${Number(item.stoneDeductionGrams || 0).toFixed(3)}g</td>
        <td style="padding: 7px 10px; border-bottom: 1px solid #E2E8F0; text-align: right; font-family: monospace; font-weight: bold; color: #065F46;">${Number(item.netWeightGrams || 0).toFixed(3)}g</td>
        <td style="padding: 7px 10px; border-bottom: 1px solid #E2E8F0; text-align: center; font-weight: bold;">${item.caratPurity}</td>
        <td style="padding: 7px 10px; border-bottom: 1px solid #E2E8F0; text-align: right; font-family: monospace; font-weight: bold; color: #0B1F3A;">₹${Number(item.eligibleMarketValue || 0).toLocaleString('en-IN')}.00</td>
      </tr>
    `
      )
      .join('');

    return `
      <!DOCTYPE html>
      <html lang="${ta ? 'ta' : 'en'}">
        <head>
          <title> </title>
          <style>
            @page { size: A4 portrait; margin: 0; }
            * { box-sizing: border-box; margin: 0; padding: 0; }
            body { font-family: ${ta ? "'Noto Sans Tamil', 'Nirmala UI', 'Latha', sans-serif" : "-apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif"}; color: #0B1F3A; background: #fff; padding: 12mm; font-size: ${ta ? '10.5px' : '11px'}; line-height: 1.4; }
            .header-bar { border-bottom: 2.5px solid #0B1F3A; padding-bottom: 12px; margin-bottom: 14px; display: flex; justify-content: space-between; align-items: center; gap: 12px; }
            .brand-name { font-size: 19px; font-weight: 900; color: #0B1F3A; letter-spacing: 0.4px; }
            .brand-sub { font-size: 10px; font-weight: 700; color: #996515; margin-top: 3px; }
            .brand-reg { font-size: 9px; color: #64748B; margin-top: 2px; }
            .badge-box { background: #FEF3C7; border: 1.5px solid #F59E0B; border-radius: 8px; padding: 10px 16px; display: flex; align-items: center; justify-content: center; flex-shrink: 0; }
            .badge-id { font-size: 13px; font-weight: 900; color: #0B1F3A; font-family: monospace; letter-spacing: 0.3px; }
            .meta-grid { display: grid; grid-template-columns: repeat(4, 1fr); gap: 10px; background: #F8FAFC; border: 1px solid #E2E8F0; border-radius: 10px; padding: 10px 14px; margin-bottom: 14px; }
            .meta-item { display: flex; flex-direction: column; }
            .meta-label { font-size: 8.5px; font-weight: 800; color: #64748B; text-transform: uppercase; margin-bottom: 2px; }
            .meta-val { font-size: 10.5px; font-weight: 700; color: #0B1F3A; }
            .meta-val-mono { font-family: monospace; font-size: 11px; font-weight: 800; color: #0B1F3A; }
            table { width: 100%; border-collapse: collapse; margin-bottom: 14px; font-size: 10px; border: 1px solid #CBD5E1; border-radius: 8px; overflow: hidden; }
            th { background: #0B1F3A; color: #fff; padding: 8px 10px; font-weight: 800; font-size: 9px; text-transform: uppercase; letter-spacing: 0.4px; }
            tr:nth-child(even) td { background: #F8FAFC; }
            .total-row td { background: #FEF3C7 !important; font-weight: 900; border-top: 2px solid #D97706; border-bottom: none; font-size: 11px; }
            .finance-box { display: grid; grid-template-columns: repeat(3, 1fr); gap: 10px; background: #F0FDF4; border: 1.5px solid #BBF7D0; border-radius: 10px; padding: 10px 14px; margin-bottom: 12px; }
            .finance-val { font-size: 13px; font-weight: 900; color: #065F46; font-family: monospace; margin-top: 2px; }
            .terms-box { background: #F8FAFC; border: 1px solid #E2E8F0; border-left: 3.5px solid #D4AF37; border-radius: 8px; padding: 8px 12px; font-size: 8.5px; color: #475569; line-height: 1.45; margin-bottom: 14px; }
            .sig-grid { display: grid; grid-template-columns: repeat(3, 1fr); gap: 16px; border-top: 2px solid #0B1F3A; padding-top: 14px; text-align: center; }
            .sig-card { border: 1px solid #CBD5E1; border-radius: 8px; padding: 8px 10px; height: 136px; display: flex; flex-direction: column; justify-content: space-between; align-items: center; background: #FAFAFA; }
            .sig-card.bm { border: 2px solid #0B1F3A; background: #FFFDF7; }
            .sig-seal-img { width: 82px; height: 82px; object-fit: contain; display: block; margin: auto; }
            .sig-label { font-size: 8.5px; font-weight: 800; text-transform: uppercase; color: #64748B; width: 100%; }
            .sig-card.bm .sig-label { color: #0B1F3A; }
            .sig-name { font-size: 10px; font-weight: 800; color: #0B1F3A; width: 100%; }
            .footer-note { text-align: center; font-size: 8px; color: #94A3B8; margin-top: 12px; border-top: 1px dashed #CBD5E1; padding-top: 6px; }
          </style>
        </head>
        <body>
          <div class="header-bar">
            <div>
              <div class="brand-name">${ta ? 'கோல்டன் லீஃப் பைனான்ஸ் லிமிடெட்' : 'GOLDENLEAF FINANCE LIMITED'}</div>
              <div class="brand-sub">${
                ta
                  ? `கிளை அலுவலகம்: ${loan.branchName || 'தலைமை கிளை'} (${loan.branchId}) | அதிகாரப்பூர்வ தங்க நகை அடமான ரசீது`
                  : `Branch Office: ${loan.branchName || 'Main Branch'} (${loan.branchId}) | Official Gold Loan Pawn Ticket & Ornament Pledge Receipt`
              }</div>
              <div class="brand-reg">${ta ? 'பதிவு அலுவலகம்: அண்ணா நகர், சென்னை | TN Pawn Brokers Act படிவம் GL-PLG-12A' : 'Regd. Office: Anna Nagar, Chennai | TN Pawn Brokers Act Compliant'}</div>
            </div>
            <div class="badge-box">
              <div class="badge-id">${loan.id}</div>
            </div>
          </div>

          <div class="meta-grid">
            <div class="meta-item"><span class="meta-label">${ta ? 'கடன் பெற்றவர் பெயர்' : 'Borrower Full Name'}</span><span class="meta-val">${loan.customerName}</span></div>
            <div class="meta-item"><span class="meta-label">${ta ? 'கைபேசி எண்' : 'Mobile Number'}</span><span class="meta-val">+91 ${loan.customerMobile.replace('+91', '').trim()}</span></div>
            <div class="meta-item"><span class="meta-label">${ta ? 'வாரிசுதாரர் விவரம்' : 'Nominee Details'}</span><span class="meta-val">${loan.nomineeName || 'Nominee'} (${loan.nomineeRelationship || 'Family'})</span></div>
            <div class="meta-item"><span class="meta-label">${ta ? 'வழங்கிய தேதி' : 'Pawn Issue Date'}</span><span class="meta-val-mono">${loan.createdAt ? loan.createdAt.slice(0, 10) : new Date().toLocaleDateString('en-IN')}</span></div>
          </div>

          <table>
            <thead>
              <tr>
                <th style="width: 25px; text-align: center;">#</th>
                <th style="text-align: left;">${ta ? 'அடமான நகை விவரம்' : 'Pledged Ornament Description'}</th>
                <th style="width: 45px; text-align: center;">${ta ? 'எண்ணிக்கை' : 'Qty'}</th>
                <th style="width: 85px; text-align: right;">${ta ? 'மொத்த எடை' : 'Gross Wt (g)'}</th>
                <th style="width: 85px; text-align: right;">${ta ? 'கல் கழிவு' : 'Stone/Less (g)'}</th>
                <th style="width: 90px; text-align: right;">${ta ? 'நிகர தங்கம்' : 'Net Gold Wt (g)'}</th>
                <th style="width: 55px; text-align: center;">${ta ? 'தரம்' : 'Purity'}</th>
                <th style="width: 115px; text-align: right;">${ta ? 'மதிப்பீட்டுத் தொகை (₹)' : 'Appraised Value (₹)'}</th>
              </tr>
            </thead>
            <tbody>
              ${itemsHtml}
              <tr class="total-row">
                <td colspan="2" style="padding: 8px 10px; text-transform: uppercase;">${ta ? 'மொத்த அடமான நகைகள்:' : 'TOTAL ORNAMENTS IN SEALED PACKET:'}</td>
                <td style="padding: 8px 10px; text-align: center; font-family: monospace;">${totals.totalQuantity} ${ta ? 'எண்' : 'Pcs'}</td>
                <td style="padding: 8px 10px; text-align: right; font-family: monospace;">${totals.totalGrossWeightGrams.toFixed(3)}g</td>
                <td style="padding: 8px 10px; text-align: right; font-family: monospace; color: #B91C1C;">-${totals.totalStoneDeductionGrams.toFixed(3)}g</td>
                <td style="padding: 8px 10px; text-align: right; font-family: monospace; font-size: 12px; color: #065F46;">${totals.totalNetWeightGrams.toFixed(3)}g</td>
                <td style="padding: 8px 10px; text-align: center;">LTV ${effectiveLtv}%</td>
                <td style="padding: 8px 10px; text-align: right; font-family: monospace; font-size: 12px;">₹${totals.totalAppraisedEligibleValue.toLocaleString('en-IN')}.00</td>
              </tr>
            </tbody>
          </table>

          <div class="finance-box">
            <div><span class="meta-label">${ta ? 'அனுமதிக்கப்பட்ட கடன் அசல்' : 'Sanctioned Loan Principal'}</span><div class="finance-val">₹${Number(loan.sanctionedLoanAmount || 0).toLocaleString('en-IN')}.00</div></div>
            <div><span class="meta-label">${ta ? 'திரும்பச் செலுத்தும் முறை' : 'Repayment Scheme'}</span><div class="meta-val" style="margin-top: 2px;">${loan.repaymentScheme || 'Monthly Interest Servicing'}</div></div>
            <div><span class="meta-label">${ta ? 'வட்டி விகிதம்' : 'Interest Rate & Dues'}</span><div class="meta-val" style="color: #1E40AF; margin-top: 2px;">${loan.interestRateAnnual || 12}% ${ta ? 'ஆண்டுக்கு' : 'p.a.'}</div></div>
            <div><span class="meta-label">${ta ? 'மதிப்பீட்டாளர் கட்டணம்' : 'Appraiser Charges'}</span><div class="meta-val" style="margin-top: 2px;">₹${Number(loan.appraiserFeeAmount || 0).toLocaleString('en-IN')}</div></div>
            <div><span class="meta-label">${ta ? 'செயலாக்கக் கட்டணம்' : 'Processing Fee'}</span><div class="meta-val" style="margin-top: 2px;">₹${Number(loan.processingFeeAmount || 0).toLocaleString('en-IN')}</div></div>
            <div><span class="meta-label">${ta ? 'நிகர பட்டுவாடா / முதிர்வு' : 'Net Disbursed / Maturity'}</span><div class="meta-val" style="color: #065F46; margin-top: 2px;">₹${Number(loan.netDisbursedAmount || 0).toLocaleString('en-IN')} • ${loan.maturityDate || '-'}</div></div>
          </div>

          <div class="terms-box">
            <strong>${ta ? 'அடமான நிபந்தனைகள்:' : 'Terms of Pledge:'}</strong> ${
              ta
                ? '1) நகைகளை மீட்கும் போது இந்த அசல் அடமான ரசீதை நேரில் சமர்ப்பிக்க வேண்டும். 2) மாதாந்திர வட்டியைத் தவறாமல் செலுத்த வேண்டும். நிலுவை இருந்தால் இந்திய ஒப்பந்தச் சட்டம் 1872 பிரிவு 176-ன் கீழ் சட்டப்பூர்வ ஏல அறிவிப்பு அனுப்பப்படும். 3) நகைகள் இரட்டைக் காவல் பாதுகாப்புப் பெட்டகத்தில் சீல் செய்யப்பட்ட பையில் பாதுகாக்கப்பட்டு முழுத் தொகை செலுத்தியதும் அதே நிலையில் திருப்பித் தரப்படும்.'
                : '1) The original Pawn Ticket must be surrendered in person during redemption. 2) Monthly interest must be serviced regularly. Overdue accounts will attract reminder notices and statutory auction intimation under Section 176 of the Indian Contract Act 1872. 3) Ornaments are secured in a double-custody fireproof vault in a sealed tamper-proof pouch and returned in identical condition upon full closure.'
            }
          </div>

          <div class="sig-grid">
            <div class="sig-card">
              <div style="margin-top: auto; border-top: 1px solid #475569; padding-top: 6px;">
                <span class="sig-label" style="display: block; color: #0B1F3A;">${ta ? 'வாடிக்கையாளர்' : 'Customer'}</span>
                <span class="sig-name" style="font-size: 10px; color: #64748B;">${loan.customerName}</span>
              </div>
            </div>
            <div class="sig-card">
              <div style="margin-top: auto; border-top: 1px solid #475569; padding-top: 6px;">
                <span class="sig-label" style="display: block; color: #0B1F3A;">${ta ? 'கிளை மேலாளர்' : 'Branch Manager'}</span>
                <span class="sig-name" style="font-size: 10px; color: #64748B;">${custodianNames.branchManagerName}</span>
              </div>
            </div>
            <div class="sig-card bm">
              <img class="sig-seal-img" src="${OFFICIAL_SEAL_DATA_URL}" alt="Golden Leaf Finance Official Seal" />
              <div style="margin-top: auto; border-top: 1px solid #475569; padding-top: 6px;">
                <span class="sig-label" style="display: block; color: #0B1F3A;">${ta ? 'அங்கீகரித்தவர்' : 'Authorised By'}</span>
                <span class="sig-name" style="font-size: 10px; color: #64748B;">${ta ? 'கோல்டன் லீஃப் பைனான்ஸ்' : 'Golden Leaf Finance'}</span>
              </div>
            </div>
          </div>

          <div class="footer-note">
            ${ta ? 'கோல்டன் லீஃப் பைனான்ஸ் பிரைவேட் லிமிடெட் • அதிகாரப்பூர்வ தங்க நகை அடமான ரசீது' : 'Golden Leaf Finance Pvt. Ltd. • Official Pawn Ticket & Pledge Receipt • Computer Generated Security Record'} • ${new Date().toLocaleString('en-IN')}
          </div>
        </body>
      </html>
    `;
  };

  const handlePrint = () => {
    openHtmlPrintWindow(buildPawnTicketHtml(language));
  };

  // ── 2. HIGH-RESOLUTION PDF DOWNLOAD ──
  const handleDownloadPdf = async () => {
    try {
      setIsGeneratingPdf(true);
      if (isTa) {
        const safeId = (loan.id || 'GOLD').replace(/[^A-Za-z0-9_-]/g, '_');
        await downloadHtmlStringAsA4Pdf(
          buildPawnTicketHtml('ta'),
          `Gold_Pawn_Ticket_${safeId}_TA.pdf`,
          { singlePage: true }
        );
      } else {
        await generateGoldLoanPawnTicketPDF(loan);
      }
    } catch (err) {
      console.error('Failed to generate Pawn Ticket PDF:', err);
    } finally {
      setIsGeneratingPdf(false);
    }
  };

  // ── 3. OPEN VECTOR PDF IN NEW BROWSER TAB ──
  const handleOpenPdf = async () => {
    try {
      setIsGeneratingPdf(true);
      const url = await generateGoldLoanPawnTicketPDFBlobUrl(loan);
      window.open(url, '_blank');
    } catch (err) {
      console.error('Failed to open Pawn Ticket PDF:', err);
    } finally {
      setIsGeneratingPdf(false);
    }
  };

  const renderActionButtons = () => (
    <>
      <DocumentLanguageToggle language={language} onChange={setLanguage} variant="dark" />
      {canDisburse && onProceedToDisburse && (
        <button
          type="button"
          onClick={() => {
            onClose();
            onProceedToDisburse(loan);
          }}
          className="px-3 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer shadow-xs transition-colors whitespace-nowrap"
        >
          <CheckCircle2 size={13} />
          <span>Proceed to Disposal</span>
        </button>
      )}

      <button
        type="button"
        disabled={isGeneratingPdf}
        onClick={handleDownloadPdf}
        title="Download Official High-Resolution PDF"
        className="px-3 py-1.5 rounded-xl bg-[#D4AF37] hover:bg-[#E0BC46] text-[#0B1F3A] text-xs font-extrabold flex items-center gap-1.5 cursor-pointer shadow-xs transition-colors whitespace-nowrap disabled:opacity-60"
      >
        <FileDown size={13} />
        <span>{isGeneratingPdf ? (isTa ? 'உருவாகிறது...' : 'Generating...') : isTa ? 'PDF பதிவிறக்கம்' : 'Download PDF'}</span>
      </button>

      <button
        type="button"
        disabled={isGeneratingPdf}
        onClick={handleOpenPdf}
        title="Open Clean Official PDF in New Tab"
        className="px-3 py-1.5 rounded-xl bg-white/10 hover:bg-white/20 text-white border border-white/20 text-xs font-bold flex items-center gap-1.5 cursor-pointer transition-colors whitespace-nowrap disabled:opacity-60"
      >
        <ExternalLink size={13} />
        <span>{isTa ? 'PDF திற' : 'Open PDF'}</span>
      </button>

      <button
        type="button"
        onClick={handlePrint}
        title="Print Clean Official Pawn Ticket"
        className="px-3 py-1.5 rounded-xl bg-white hover:bg-slate-100 text-[#0B1F3A] text-xs font-extrabold flex items-center gap-1.5 cursor-pointer shadow-xs transition-colors whitespace-nowrap"
      >
        <Printer size={13} className="text-[#996515]" />
        <span>{isTa ? 'ரசீது அச்சிடு' : 'Print Ticket'}</span>
      </button>
    </>
  );

  const modalContent = (
    <AnimatePresence>
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="pawn-ticket-modal-title"
        data-gold-modal="true"
        onClick={onClose}
        className="fixed inset-0 z-[9999] overflow-y-auto bg-slate-950/65 backdrop-blur-xs flex items-center justify-center p-2.5 sm:p-5 print:p-0 print:bg-white print:static print:z-auto font-body text-xs"
      >
        {/* Global Print Isolation Style to ensure native print also ignores background page */}
        <style>{`
          @media print {
            @page {
              size: A4 portrait;
              margin: 0;
            }
            body {
              visibility: hidden !important;
              background: #fff !important;
            }
            #gold-loan-pawn-ticket-print-area,
            #gold-loan-pawn-ticket-print-area * {
              visibility: visible !important;
            }
            #gold-loan-pawn-ticket-print-area {
              position: fixed !important;
              left: 0 !important;
              top: 0 !important;
              width: 100% !important;
              height: auto !important;
              margin: 0 !important;
              padding: 12mm !important;
              background: white !important;
              z-index: 999999 !important;
            }
          }
        `}</style>

        <motion.div
          initial={{ opacity: 0, scale: 0.97, y: 12 }}
          animate={{ opacity: 1, scale: 1, y: 0 }}
          exit={{ opacity: 0, scale: 0.97, y: 12 }}
          transition={{ duration: 0.18 }}
          onClick={(e) => e.stopPropagation()}
          className="relative bg-white rounded-2xl sm:rounded-3xl w-full max-w-4xl shadow-[0_32px_80px_-16px_rgba(11,31,58,0.45),0_0_0_1px_rgba(212,175,55,0.28)] border border-[#D4AF37]/30 overflow-hidden max-h-[92dvh] flex flex-col print:max-h-none print:shadow-none print:rounded-none print:border-0"
        >
          {/* Top Metallic Gold Accent Bar */}
          <div className="print:hidden h-1 w-full bg-gradient-to-r from-[#8C6808] via-[#F5D061] to-[#8C6808] shrink-0" />

          {/* Top Executive Control Bar (Hidden in Print) */}
          <div className="print:hidden px-4 sm:px-6 py-3.5 bg-gradient-to-r from-[#0B1F3A] via-[#132C52] to-[#1B3A6B] text-white border-b border-white/10 shrink-0">
            <div className="flex items-center justify-between gap-3">
              {/* Left Title & Account Identity */}
              <div className="flex items-center gap-3 min-w-0">
                <div className="w-9 h-9 rounded-xl bg-gradient-to-br from-[#F5D061] via-[#D4AF37] to-[#8C6808] p-[1.5px] shrink-0 shadow-xs">
                  <div className="w-full h-full rounded-[10px] bg-[#0B1F3A] flex items-center justify-center">
                    <FileText size={17} className="text-[#F5D061]" />
                  </div>
                </div>
                <div className="min-w-0">
                  <h3
                    id="pawn-ticket-modal-title"
                    className="text-sm sm:text-base font-extrabold text-white tracking-tight truncate"
                  >
                    Gold Loan Pawn Ticket &amp; Pledge Receipt
                  </h3>
                  <p className="text-[11px] text-slate-300 font-mono truncate">
                    Loan A/C: <strong className="text-white">{loan.id}</strong> • Sealed Packet:{' '}
                    <strong className="text-[#F5D061]">{loan.tamperProofPacketSerialNo}</strong>
                  </p>
                </div>
              </div>

              {/* Right Single-Row Desktop Controls + Pinned Close */}
              <div className="flex items-center gap-2 shrink-0">
                <div className="hidden md:flex items-center gap-2 shrink-0 flex-nowrap">
                  {renderActionButtons()}
                </div>

                <span className="hidden md:block w-px h-5 bg-white/15 mx-0.5" aria-hidden="true" />

                <button
                  type="button"
                  onClick={onClose}
                  aria-label="Close modal"
                  className="p-2 rounded-xl bg-white/10 hover:bg-white/20 text-slate-200 hover:text-white transition-colors cursor-pointer shrink-0 flex items-center justify-center"
                >
                  <X size={18} />
                </button>
              </div>
            </div>

            {/* Mobile Action Row (Below md only so X stays pinned top-right) */}
            <div className="flex md:hidden items-center gap-2 flex-wrap pt-3 mt-3 border-t border-white/10">
              {renderActionButtons()}
            </div>
          </div>

          {/* Elevated Document Preview Viewport */}
          <div className="bg-slate-100/80 p-3.5 sm:p-6 overflow-y-auto grow print:bg-white print:p-0 print:overflow-visible">
            <div
              id="gold-loan-pawn-ticket-print-area"
              className="bg-white rounded-2xl border border-slate-200/90 shadow-xs p-5 sm:p-8 text-slate-900 space-y-5 print:p-0 print:border-0 print:shadow-none print:rounded-none"
            >
              {/* Header Masthead */}
              <header className="border-b-2 border-[#0B1F3A] pb-4">
                <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4">
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="w-3 h-3 rounded-full bg-gradient-to-br from-[#F5D061] to-[#996515] shrink-0 ring-2 ring-[#D4AF37]/30" />
                      <h1 className="text-lg sm:text-xl font-black text-[#0B1F3A] uppercase tracking-tight font-display">
                        {isTa ? 'கோல்டன் லீஃப் பைனான்ஸ் லிமிடெட்' : 'GOLDENLEAF FINANCE LIMITED'}
                      </h1>
                    </div>
                    <p className="text-[11px] font-bold text-slate-700 mt-1">
                      {isTa
                        ? `கிளை அலுவலகம்: ${loan.branchName || 'தலைமை கிளை'} (${loan.branchId}) | அதிகாரப்பூர்வ தங்க நகை அடமான ரசீது`
                        : `Branch Office: ${loan.branchName || 'Main Branch'} (${loan.branchId}) | Official Gold Loan Pawn Ticket & Ornament Pledge Receipt`}
                    </p>
                    <p className="text-[10px] text-slate-500 mt-0.5">
                      {isTa ? 'பதிவு அலுவலகம்: அண்ணா நகர், சென்னை • பாதுகாப்புப் பெட்டக எண்:' : 'Reg. Office: Anna Nagar, Chennai • Custodian Vault Safe No:'}{' '}
                      <strong className="text-[#0B1F3A]">{safeLocation.safeNumber}</strong> • Form GL-PLG-12A
                    </p>
                  </div>

                  <div className="text-left sm:text-right shrink-0 bg-[#FFFDF2] border border-[#D4AF37]/60 rounded-xl px-3.5 py-2.5 shadow-2xs">
                    <span className="inline-block text-[9px] font-mono font-extrabold uppercase tracking-wider px-2 py-0.5 rounded bg-[#0B1F3A] text-[#F5D061]">
                      {isTa ? 'பகுதி A: அடமான ரசீது' : 'PART A: PLEDGE RECEIPT'}
                    </span>
                    <div className="font-mono text-xs font-black text-[#0B1F3A] mt-1.5 whitespace-nowrap">
                      {loan.id}
                    </div>
                    <div className="text-[10px] text-amber-900 font-mono font-bold whitespace-nowrap">
                      {isTa ? 'பை எண்:' : 'Pouch:'} {loan.tamperProofPacketSerialNo}
                    </div>
                  </div>
                </div>
              </header>

              {/* Borrower & Vault Meta */}
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3.5 bg-slate-50/90 p-3.5 sm:p-4 rounded-xl border border-slate-200 text-[11px]">
                <div>
                  <span className="text-slate-500 block text-[9px] uppercase font-bold tracking-wider mb-0.5">
                    {isTa ? 'கடன் பெற்றவர் பெயர்' : 'Borrower Full Name'}
                  </span>
                  <strong className="text-[#0B1F3A] text-xs font-extrabold">{loan.customerName}</strong>
                </div>
                <div>
                  <span className="text-slate-500 block text-[9px] uppercase font-bold tracking-wider mb-0.5">
                    {isTa ? 'கைபேசி எண்' : 'Mobile Number'}
                  </span>
                  <strong className="text-slate-900 font-mono font-bold">
                    +91 {loan.customerMobile.replace('+91', '').trim()}
                  </strong>
                </div>
                <div>
                  <span className="text-slate-500 block text-[9px] uppercase font-bold tracking-wider mb-0.5">
                    {isTa ? 'வாரிசுதாரர் விவரம்' : 'Nominee Details'}
                  </span>
                  <strong className="text-slate-900 font-semibold">
                    {loan.nomineeName || 'Nominee'} ({loan.nomineeRelationship || 'Family'})
                  </strong>
                </div>
                <div>
                  <span className="text-slate-500 block text-[9px] uppercase font-bold tracking-wider mb-0.5">
                    {isTa ? 'பெட்டக இடம்' : 'Vault Slot Location'}
                  </span>
                  <strong className="text-[#0B1F3A] font-mono font-bold whitespace-nowrap">
                    {safeLocation.safeNumber} / {safeLocation.rackCabinet} / {safeLocation.traySlot}
                  </strong>
                </div>
              </div>

              {/* Pledged Ornaments Itemization Table */}
              <div className="border border-slate-300/90 rounded-xl overflow-hidden shadow-2xs overflow-x-auto">
                <table className="w-full text-left text-xs min-w-[640px]">
                  <thead className="bg-[#0B1F3A] text-white uppercase text-[10px] tracking-wider">
                    <tr>
                      <th className="py-2.5 px-3 text-center w-9">#</th>
                      <th className="py-2.5 px-3">{isTa ? 'அடமான நகை விவரம்' : 'Pledged Ornament Description'}</th>
                      <th className="py-2.5 px-3 text-center">{isTa ? 'எண்' : 'Qty'}</th>
                      <th className="py-2.5 px-3 text-right">{isTa ? 'மொத்த எடை' : 'Gross Wt (g)'}</th>
                      <th className="py-2.5 px-3 text-right">{isTa ? 'கல் கழிவு' : 'Stone/Less (g)'}</th>
                      <th className="py-2.5 px-3 text-right">{isTa ? 'நிகர தங்கம்' : 'Net Wt (g)'}</th>
                      <th className="py-2.5 px-3 text-center">{isTa ? 'தரம்' : 'Purity'}</th>
                      <th className="py-2.5 px-3 text-right">{isTa ? 'மதிப்பு (₹)' : 'Appraised Value (₹)'}</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200">
                    {items.map((item, idx) => (
                      <tr key={item.id || idx} className="even:bg-slate-50/50 hover:bg-slate-50">
                        <td className="py-2.5 px-3 font-bold font-mono text-slate-400 text-center">
                          {idx + 1}
                        </td>
                        <td className="py-2.5 px-3 font-bold text-[#0B1F3A]">
                          {item.ornamentType}
                          {item.conditionRemarks && (
                            <span className="block text-[10px] text-slate-500 font-normal mt-0.5">
                              {item.conditionRemarks}
                            </span>
                          )}
                        </td>
                        <td className="py-2.5 px-3 text-center font-bold tabular-nums">
                          {Number(item.quantity) || 1}
                        </td>
                        <td className="py-2.5 px-3 text-right font-mono tabular-nums text-slate-700">
                          {Number(item.grossWeightGrams || 0).toFixed(3)}g
                        </td>
                        <td className="py-2.5 px-3 text-right font-mono tabular-nums text-red-700">
                          -{Number(item.stoneDeductionGrams || 0).toFixed(3)}g
                        </td>
                        <td className="py-2.5 px-3 text-right font-mono tabular-nums font-bold text-emerald-800">
                          {Number(item.netWeightGrams || 0).toFixed(3)}g
                        </td>
                        <td className="py-2.5 px-3 text-center font-bold text-slate-700">
                          {item.caratPurity}
                        </td>
                        <td className="py-2.5 px-3 text-right font-mono tabular-nums font-bold text-[#0B1F3A]">
                          ₹{Number(item.eligibleMarketValue || 0).toLocaleString('en-IN')}.00
                        </td>
                      </tr>
                    ))}

                    {/* Healed Summary Total Row */}
                    <tr className="bg-[#FEF9E7] font-black text-xs border-t-2 border-[#D4AF37]">
                      <td colSpan={2} className="py-3 px-3 text-[#0B1F3A] uppercase tracking-wider font-extrabold">
                        {isTa ? 'மொத்த அடமான நகைகள்:' : 'TOTAL ORNAMENTS IN SEALED PACKET:'}
                      </td>
                      <td className="py-3 px-3 text-center font-mono font-bold tabular-nums whitespace-nowrap">
                        {totals.totalQuantity} {isTa ? 'எண்' : 'Pcs'}
                      </td>
                      <td className="py-3 px-3 text-right font-mono tabular-nums whitespace-nowrap">
                        {totals.totalGrossWeightGrams.toFixed(3)}g
                      </td>
                      <td className="py-3 px-3 text-right font-mono tabular-nums text-red-700 whitespace-nowrap">
                        -{totals.totalStoneDeductionGrams.toFixed(3)}g
                      </td>
                      <td className="py-3 px-3 text-right font-mono tabular-nums text-emerald-900 text-sm font-black whitespace-nowrap">
                        {totals.totalNetWeightGrams.toFixed(3)}g
                      </td>
                      <td className="py-3 px-3 text-center">
                        <span className="inline-block px-2 py-0.5 rounded bg-[#0B1F3A] text-[#F5D061] font-mono font-bold text-[10px] whitespace-nowrap">
                          LTV {effectiveLtv}%
                        </span>
                      </td>
                      <td className="py-3 px-3 text-right font-mono tabular-nums font-black text-[#0B1F3A] text-sm whitespace-nowrap">
                        ₹{totals.totalAppraisedEligibleValue.toLocaleString('en-IN')}.00
                      </td>
                    </tr>
                  </tbody>
                </table>
              </div>

              {/* Financial Terms Strip */}
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3.5 p-3.5 sm:p-4 bg-emerald-50/45 border border-emerald-200/90 rounded-xl text-xs">
                <div>
                  <span className="text-[9.5px] uppercase font-bold tracking-wider text-slate-500 block mb-0.5">
                    {isTa ? 'அனுமதிக்கப்பட்ட கடன் தொகை' : 'Sanctioned Loan Amount'}
                  </span>
                  <strong className="text-emerald-900 text-sm font-black font-mono tabular-nums">
                    ₹{Number(loan.sanctionedLoanAmount || 0).toLocaleString('en-IN')}.00
                  </strong>
                </div>
                <div>
                  <span className="text-[9.5px] uppercase font-bold tracking-wider text-slate-500 block mb-0.5">
                    {isTa ? 'திரும்பச் செலுத்தும் முறை' : 'Repayment Scheme'}
                  </span>
                  <strong className="text-[#0B1F3A] font-bold">
                    {loan.repaymentScheme || 'Monthly Interest Servicing'}
                  </strong>
                </div>
                <div>
                  <span className="text-[9.5px] uppercase font-bold tracking-wider text-slate-500 block mb-0.5">
                    {isTa ? 'வட்டி விகிதம் & மாத வட்டி' : 'Interest Rate & Monthly Dues'}
                  </span>
                  <strong className="text-blue-900 font-bold tabular-nums">
                    {Number(loan.interestRateAnnual || 12)}% {isTa ? 'ஆண்டுக்கு' : 'p.a.'} (₹
                    {Number(loan.monthlyInterestAmount || 0).toLocaleString('en-IN')}/{isTa ? 'மா' : 'mo'})
                  </strong>
                </div>
                <div>
                  <span className="text-[9.5px] uppercase font-bold tracking-wider text-slate-500 block mb-0.5">
                    {isTa ? 'மதிப்பீட்டாளர் & செயலாக்க கட்டணம்' : 'Appraiser & Processing Charges'}
                  </span>
                  <strong className="text-[#0B1F3A] font-bold text-[11px] block tabular-nums">
                    {isTa ? 'மதிப்பீட்டாளர்:' : 'Appraiser:'} ₹{Number(loan.appraiserFeeAmount || 0).toLocaleString('en-IN')} • {isTa ? 'செயலாக்கம்:' : 'Processing:'} ₹{Number(loan.processingFeeAmount || 0).toLocaleString('en-IN')}
                  </strong>
                  <span className="text-[10px] text-emerald-700 font-semibold block">
                    {isTa ? 'நிகர பட்டுவாடா:' : 'Net Disbursed:'} ₹{Number(loan.netDisbursedAmount || 0).toLocaleString('en-IN')} • {isTa ? 'முதிர்வு:' : 'Maturity:'} {loan.maturityDate || '-'}
                  </span>
                </div>
              </div>

              {/* Statutory Terms */}
              <div className="p-3.5 bg-slate-50 border border-slate-200 rounded-xl text-[10.5px] text-slate-600 leading-relaxed">
                <p>
                  <strong className="text-[#0B1F3A]">{isTa ? 'அடமான விதிகள்:' : 'Terms of Pledge:'}</strong>{' '}
                  {isTa
                    ? '1) நகைகளை மீட்கும் போது அசல் அடமான ரசீதை நேரில் சமர்ப்பிக்க வேண்டும். 2) மாதாந்திர வட்டியைத் தவறாமல் செலுத்த வேண்டும்; நிலுவை இருந்தால் இந்திய ஒப்பந்தச் சட்டம் 1872 பிரிவு 176-ன் கீழ் ஏல அறிவிப்பு வழங்கப்படும். 3) நகைகள் இரட்டைக் காவல் பெட்டகத்தில் பாதுகாக்கப்பட்டு முழுத் தொகை செலுத்தியதும் அதே நிலையில் திருப்பித் தரப்படும்.'
                    : '1) The original Pawn Ticket must be surrendered in person during redemption. 2) Monthly interest must be serviced regularly. Overdue accounts will attract reminder notices and statutory auction intimation under Section 176 of the Indian Contract Act 1872. 3) Ornaments are secured in a double-custody fireproof vault in a sealed pouch and returned in identical condition upon full closure.'}
                </p>
              </div>

              {/* Signature Blocks */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 sm:gap-5 pt-4 border-t-2 border-[#0B1F3A] text-center">
                <div className="border border-slate-300 rounded-xl p-3 min-h-[160px] flex flex-col justify-end bg-slate-50/40">
                  <div className="border-t border-slate-500 pt-1.5">
                    <span className="text-[11px] font-bold text-[#0B1F3A] block">{isTa ? 'வாடிக்கையாளர்' : 'Customer'}</span>
                    <strong className="text-[10px] text-slate-500 truncate block font-medium">
                      {loan.customerName}
                    </strong>
                  </div>
                </div>

                <div className="border border-slate-300 rounded-xl p-3 min-h-[160px] flex flex-col justify-end bg-slate-50/40">
                  <div className="border-t border-slate-500 pt-1.5">
                    <span className="text-[11px] font-bold text-[#0B1F3A] block">{isTa ? 'கிளை மேலாளர்' : 'Branch Manager'}</span>
                    <strong className="text-[10px] text-slate-500 truncate block font-medium">
                      {custodianNames.branchManagerName}
                    </strong>
                  </div>
                </div>

                <div className="border-2 border-[#0B1F3A] rounded-xl p-3 min-h-[160px] flex flex-col justify-between bg-[#FFFDF7]">
                  <img
                    src={OFFICIAL_SEAL_URL}
                    alt="Golden Leaf Finance Official Seal"
                    className="w-24 h-24 object-contain mx-auto my-auto pointer-events-none select-none"
                  />
                  <div className="border-t border-slate-500 pt-1.5">
                    <span className="text-[11px] font-bold text-[#0B1F3A] block">{isTa ? 'அங்கீகரித்தவர்' : 'Authorised By'}</span>
                    <strong className="text-[10px] text-slate-500 truncate block font-medium">
                      {isTa ? 'கோல்டன் லீஃப் பைனான்ஸ்' : 'Golden Leaf Finance'}
                    </strong>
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
