// ──────────────────────────────────────────────────
// Golden Leaf Finance — Single-Page A4 Gold Bond Print Template
// Self-contained pure CSS HTML generator (no Tailwind dependency, no oversized logo)
// ──────────────────────────────────────────────────

import { OFFICIAL_SEAL_DATA_URL } from './officialSealDataUrl';
import { GOLDEN_LEAF_LOGO_DATA_URL } from './logoDataUrl';
import {
  translateHoldingPattern,
  translateInvestorCategory,
  translatePayoutFreq,
  translateRelationship,
  translateTenureDisplay,
  type AppDocLanguage,
} from './documentLanguage';

export interface PrintBondRow {
  leftLabel: string;
  leftValue: string;
  leftMono?: boolean;
  leftBold?: boolean;
  fullSpanValue?: boolean;
  rightLabel?: string;
  rightValue?: string;
  rightColor?: string;
  rightBold?: boolean;
  rightBg?: string;
  rightLarge?: boolean;
}

export interface PrintBondData {
  windowTitle: string;
  language?: AppDocLanguage;
  brandTitle?: string;
  officeLabel?: string;
  branchName: string;
  documentTitle: string;
  hideSubtitle?: boolean;
  watermarkText?: string;
  metaLeftLabel?: string;
  metaLeftValue?: string;
  metaCenterLabel?: string;
  metaCenterValue?: string;
  metaRightLabel: string;
  metaRightValue: string;
  preambleHtml: string;
  tableHeaders: [string, string, string, string];
  rows: PrintBondRow[];
  sigLeftTitle: string;
  sigLeftSub: string;
  sigCenterTitle: string;
  sigCenterSub: string;
  sigRightTitle: string;
  sigRightSub: string;
  includeSeal?: boolean;
  termsHeading: string;
  termsParagraphsHtml: string[];
}

export function escapeBondHtml(value: string): string {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function buildBondCertificatePrintHtml(data: PrintBondData): string {
  const showSeal = data.includeSeal !== false;
  const lang = data.language || 'en';
  const isTa = lang === 'ta';
  const brandHeading = data.brandTitle || (isTa ? 'கோல்டன் லீஃப் பைனான்ஸ்' : 'GOLDENLEAF FINANCE');

  const rowsHtml = data.rows
    .map((row) => {
      const leftValStyle = [
        row.leftMono ? 'font-family: "Courier New", Courier, monospace; font-size: 10.5px' : '',
        row.leftBold ? 'font-weight: 700' : '',
      ]
        .filter(Boolean)
        .join('; ');

      if (row.fullSpanValue) {
        return `
        <tr>
          <td class="label-cell">${escapeBondHtml(row.leftLabel)}</td>
          <td colspan="3" style="${leftValStyle}">${escapeBondHtml(row.leftValue)}</td>
        </tr>
      `;
      }

      const rightStyles = [
        'font-family: "Courier New", Courier, monospace',
        `text-align: right`,
        row.rightBold ? 'font-weight: 700' : '',
        row.rightColor ? `color: ${row.rightColor}` : '',
        row.rightBg ? `background-color: ${row.rightBg}` : '',
        row.rightLarge ? 'font-size: 12px' : 'font-size: 10.5px',
      ]
        .filter(Boolean)
        .join('; ');

      return `
        <tr>
          <td class="label-cell">${escapeBondHtml(row.leftLabel)}</td>
          <td style="${leftValStyle}">${escapeBondHtml(row.leftValue)}</td>
          <td class="label-cell">${escapeBondHtml(row.rightLabel || '')}</td>
          <td style="${rightStyles}">${escapeBondHtml(row.rightValue || '')}</td>
        </tr>
      `;
    })
    .join('');

  const hasLeftMeta = Boolean(data.metaLeftLabel || data.metaLeftValue);
  const hasCenterMeta = Boolean(data.metaCenterLabel || data.metaCenterValue);
  const singleRightMeta = !hasLeftMeta && !hasCenterMeta;
  const metaHtml = singleRightMeta
    ? `<div class="cert-meta" style="justify-content: center;">
              <div style="text-align: center;">
                <span class="meta-label">${escapeBondHtml(data.metaRightLabel)}</span>
                <span class="meta-val-dark">${escapeBondHtml(data.metaRightValue)}</span>
              </div>
            </div>`
    : `<div class="cert-meta">
              ${
                hasLeftMeta
                  ? `<div class="cert-meta-left">
                <span class="meta-label">${escapeBondHtml(data.metaLeftLabel || '')}</span>
                <span class="meta-val-gold">${escapeBondHtml(data.metaLeftValue || '')}</span>
              </div>`
                  : ''
              }
              ${
                hasCenterMeta
                  ? `<div class="cert-meta-center">
                <span class="meta-label">${escapeBondHtml(data.metaCenterLabel || '')}</span>
                <span class="meta-val-dark">${escapeBondHtml(data.metaCenterValue || '')}</span>
              </div>`
                  : ''
              }
              <div class="cert-meta-right">
                <span class="meta-label">${escapeBondHtml(data.metaRightLabel)}</span>
                <span class="meta-val-dark">${escapeBondHtml(data.metaRightValue)}</span>
              </div>
            </div>`;

  const termsHtml = data.termsParagraphsHtml
    .map((p, idx) => `<p${idx > 0 ? ' style="margin-top: 4px;"' : ''}>${p}</p>`)
    .join('');

  return `
    <!DOCTYPE html>
    <html>
      <head>
        <title>${escapeBondHtml(data.windowTitle)}</title>
        <style>
          @page {
            size: A4 portrait;
            margin: 8mm;
          }
          * {
            box-sizing: border-box;
          }
          html, body {
            margin: 0;
            padding: 0;
            background: #ffffff;
            color: #1a1a1a;
            font-family: ${
              isTa
                ? "'Noto Sans Tamil', 'Nirmala UI', 'Latha', 'Segoe UI', Arial, sans-serif"
                : "'Times New Roman', Times, 'Noto Sans Tamil', serif"
            };
            -webkit-print-color-adjust: exact;
            print-color-adjust: exact;
          }
          .cert-outer {
            width: 100%;
            height: 277mm;
            max-height: 277mm;
            padding: 18px 24px;
            border: 4px double #8C6808;
            outline: 1px solid #C4A247;
            outline-offset: -8px;
            background: #FFFDF9;
            position: relative;
            display: flex;
            flex-direction: column;
            justify-content: space-between;
            overflow: hidden;
            page-break-inside: avoid;
            break-inside: avoid;
            page-break-after: avoid;
            break-after: avoid;
          }
          .watermark {
            position: absolute;
            top: 52%;
            left: 50%;
            transform: translate(-50%, -50%) rotate(-30deg);
            font-size: 48px;
            font-weight: 800;
            color: rgba(140, 104, 8, 0.10);
            text-transform: uppercase;
            letter-spacing: 5px;
            white-space: nowrap;
            pointer-events: none;
            z-index: 0;
          }
          .cert-top, .cert-bottom {
            position: relative;
            z-index: 1;
          }
          .cert-header {
            text-align: center;
            padding-bottom: 10px;
            border-bottom: 2px solid #8C6808;
            margin-bottom: 12px;
          }
          .cert-brand {
            margin: 0 0 4px 0;
            font-size: ${isTa ? '22px' : '26px'};
            font-weight: 800;
            color: #8C6808;
            letter-spacing: ${isTa ? '1px' : '3px'};
            text-transform: uppercase;
          }
          .cert-subtitle {
            margin: 0;
            font-family: ${
              isTa
                ? "'Noto Sans Tamil', 'Nirmala UI', Arial, sans-serif"
                : 'Arial, Helvetica, sans-serif'
            };
            font-size: ${isTa ? '10px' : '10.5px'};
            color: #475569;
            font-weight: 500;
          }
          .cert-meta {
            display: flex;
            justify-content: space-between;
            align-items: center;
            gap: 8px;
            font-family: ${
              isTa
                ? "'Noto Sans Tamil', 'Nirmala UI', Arial, sans-serif"
                : 'Arial, Helvetica, sans-serif'
            };
            font-size: 10.5px;
            margin-bottom: 12px;
            padding-bottom: 8px;
            border-bottom: 1px solid #E2E8F0;
          }
          .cert-meta-left { flex: 1.25; text-align: left; }
          .cert-meta-center { flex: 1; text-align: center; }
          .cert-meta-right { flex: 0.85; text-align: right; }
          .meta-label { font-weight: 700; color: #475569; }
          .meta-val-gold { font-family: 'Courier New', Courier, monospace; font-weight: 700; color: #8C6808; }
          .meta-val-dark { font-family: 'Courier New', Courier, monospace; font-weight: 700; color: #0B1F3A; }
          .cert-preamble {
            background: #FAF6ED;
            border: 1px solid #E2D4B7;
            border-radius: 6px;
            padding: ${isTa ? '9px 12px' : '10px 14px'};
            font-size: ${isTa ? '10.5px' : '11.5px'};
            line-height: ${isTa ? '1.55' : '1.5'};
            text-align: justify;
            margin-bottom: 12px;
          }
          .cert-table {
            width: 100%;
            border-collapse: collapse;
            font-size: ${isTa ? '10px' : '11px'};
            margin: 0;
          }
          .cert-table th {
            background-color: #F8F3E6;
            border: 1px solid #C4A247;
            padding: 6.5px 8px;
            font-weight: 700;
            color: #5C4305;
            text-align: left;
            font-size: ${isTa ? '9px' : '10px'};
          }
          .cert-table th.right-col {
            text-align: right;
          }
          .cert-table td {
            border: 1px solid #C4A247;
            padding: ${isTa ? '5.5px 8px' : '6.5px 9px'};
            vertical-align: middle;
          }
          .cert-table td.label-cell {
            background-color: #FFFDF7;
            font-weight: 600;
            color: #1a1a1a;
          }
          .sig-row {
            display: flex;
            justify-content: space-between;
            align-items: flex-end;
            margin-top: 56px;
            font-family: ${
              isTa
                ? "'Noto Sans Tamil', 'Nirmala UI', Arial, sans-serif"
                : 'Arial, Helvetica, sans-serif'
            };
          }
          .sig-box {
            width: 30%;
            border-top: 1px solid #475569;
            padding-top: 6px;
            text-align: center;
            position: relative;
          }
          .sig-box.right {
            width: 34%;
          }
          .sig-title {
            margin: 0;
            font-size: 11px;
            font-weight: 700;
            color: #0B1F3A;
          }
          .sig-sub {
            margin: 2px 0 0 0;
            font-size: 9.5px;
            color: #64748B;
          }
          .seal-stamp-img {
            position: absolute;
            top: -76px;
            left: 50%;
            transform: translateX(-50%);
            width: 72px;
            height: 72px;
            object-fit: contain;
            pointer-events: none;
            user-select: none;
          }
          .terms-box {
            margin-top: 14px;
            padding: 8px 11px;
            border: 1px dashed #C4A247;
            background-color: #FAF6ED;
            border-radius: 4px;
            font-family: ${
              isTa
                ? "'Noto Sans Tamil', 'Nirmala UI', Arial, sans-serif"
                : 'Arial, Helvetica, sans-serif'
            };
            font-size: ${isTa ? '9px' : '9.5px'};
            line-height: 1.45;
            color: #475569;
            text-align: justify;
          }
          .terms-box p {
            margin: 0;
          }
          .terms-heading {
            font-weight: 700;
            color: #5C4305;
            margin-bottom: 3px !important;
          }
        </style>
      </head>
      <body>
        <div class="cert-outer">
          ${data.watermarkText && data.watermarkText.trim() ? `<div class="watermark">${escapeBondHtml(data.watermarkText)}</div>` : ''}
          <div class="cert-top">
            <div class="cert-header">
              <div style="display:flex;align-items:center;justify-content:center;gap:10px;margin-bottom:2px;">
                <img src="${GOLDEN_LEAF_LOGO_DATA_URL}" alt="Logo" style="width:34px;height:34px;object-fit:contain;" />
                <h1 class="cert-brand"${data.hideSubtitle ? ' style="margin: 0;"' : ''}>${escapeBondHtml(brandHeading)}</h1>
              </div>
              ${data.hideSubtitle ? '' : `<p class="cert-subtitle">${escapeBondHtml(data.officeLabel || (isTa ? 'பதிவு அலுவலகம் / கிளை' : 'Registered Office / Branch'))}: ${escapeBondHtml(data.branchName)} | ${escapeBondHtml(data.documentTitle)}</p>`}
            </div>
            ${metaHtml}
            <div class="cert-preamble">${data.preambleHtml}</div>
            <table class="cert-table">
              <thead>
                <tr>
                  <th style="width: 26%;">${escapeBondHtml(data.tableHeaders[0])}</th>
                  <th style="width: 24%;">${escapeBondHtml(data.tableHeaders[1])}</th>
                  <th style="width: 26%;">${escapeBondHtml(data.tableHeaders[2])}</th>
                  <th class="right-col" style="width: 24%;">${escapeBondHtml(data.tableHeaders[3])}</th>
                </tr>
              </thead>
              <tbody>${rowsHtml}</tbody>
            </table>
          </div>
          <div class="cert-bottom">
            <div class="sig-row">
              <div class="sig-box">
                <p class="sig-title">${escapeBondHtml(data.sigLeftTitle)}</p>
                <p class="sig-sub">${escapeBondHtml(data.sigLeftSub)}</p>
              </div>
              <div class="sig-box">
                <p class="sig-title">${escapeBondHtml(data.sigCenterTitle)}</p>
                <p class="sig-sub">${escapeBondHtml(data.sigCenterSub)}</p>
              </div>
              <div class="sig-box right">
                ${showSeal ? `<img class="seal-stamp-img" src="${OFFICIAL_SEAL_DATA_URL}" alt="Golden Leaf Finance Official Seal" />` : ''}
                <p class="sig-title">${escapeBondHtml(data.sigRightTitle)}</p>
                <p class="sig-sub">${escapeBondHtml(data.sigRightSub)}</p>
              </div>
            </div>
            <div class="terms-box">
              <p class="terms-heading">${escapeBondHtml(data.termsHeading)}</p>
              ${termsHtml}
            </div>
          </div>
        </div>
      </body>
    </html>
  `;
}

export function openBondCertificatePrintWindow(data: PrintBondData): void {
  const printWindow = window.open('', '_blank');
  if (!printWindow) return;

  printWindow.document.write(buildBondCertificatePrintHtml(data));
  printWindow.document.close();
  printWindow.focus();
  setTimeout(() => {
    printWindow.print();
    printWindow.close();
  }, 350);
}

export type BondMonthlyInterestMode = 'interest-pay' | 'no-pay-interest';

export interface BondReturnSummary {
  principal: number;
  monthlyPayout: number;
  tenureMonths: number;
  paidPeriodicPeriods: number;
  paidPeriodicInterestTotal: number;
  finalPeriodInterest: number;
  totalInterestYield: number;
  totalReturn: number;
  netMaturityPayable: number;
  hasPeriodicInterestPaidOut: boolean;
}

/**
 * Computes transparent Return & Maturity figures for periodic-payout vs cumulative bonds.
 * When monthly interest is paid out (e.g., 11 months paid monthly on a 12-month tenure),
 * only the final month's accrued interest is added to Principal for Net Maturity Payable,
 * while Total Return (Principal + Full Interest Yield) is tracked separately.
 */
export function computeBondReturnSummary(params: {
  principal: number;
  totalInterest: number;
  maturityValue?: number;
  monthlyPayout: number;
  tenureMonths?: number;
  payoutFreq?: string;
  monthlyInterestMode?: BondMonthlyInterestMode;
}): BondReturnSummary {
  const principal = Math.round(Number(params.principal || 0));
  const totalInterestYield = Math.round(Number(params.totalInterest || 0));
  const totalReturn = Math.round(Number(params.maturityValue ?? principal + totalInterestYield));
  const monthlyPayout = Math.round(Number(params.monthlyPayout || 0));
  const tenureMonths = Math.max(1, Math.round(Number(params.tenureMonths || 12)));
  const freq = (params.payoutFreq || 'Monthly').trim();
  const mode = params.monthlyInterestMode || 'interest-pay';

  const isCumulative = freq === 'Cumulative' || freq === 'At Maturity' || monthlyPayout <= 0;
  const hasPeriodicInterestPaidOut = mode === 'interest-pay' && !isCumulative;

  if (!hasPeriodicInterestPaidOut) {
    return {
      principal,
      monthlyPayout,
      tenureMonths,
      paidPeriodicPeriods: 0,
      paidPeriodicInterestTotal: 0,
      finalPeriodInterest: totalInterestYield,
      totalInterestYield,
      totalReturn,
      netMaturityPayable: totalReturn,
      hasPeriodicInterestPaidOut: false,
    };
  }

  let totalPeriods = tenureMonths;
  let perPeriodPayout = monthlyPayout;
  if (freq === 'Quarterly') {
    totalPeriods = Math.max(1, Math.floor(tenureMonths / 3));
    perPeriodPayout = Math.round(totalInterestYield / totalPeriods);
  } else if (freq === 'Half-Yearly') {
    totalPeriods = Math.max(1, Math.floor(tenureMonths / 6));
    perPeriodPayout = Math.round(totalInterestYield / totalPeriods);
  } else if (freq === 'Yearly') {
    totalPeriods = Math.max(1, Math.floor(tenureMonths / 12));
    perPeriodPayout = Math.round(totalInterestYield / totalPeriods);
  }

  const paidPeriodicPeriods = Math.max(0, totalPeriods - 1);
  const paidPeriodicInterestTotal = Math.min(totalInterestYield, perPeriodPayout * paidPeriodicPeriods);
  const finalPeriodInterest = Math.max(0, totalInterestYield - paidPeriodicInterestTotal);
  const netMaturityPayable = principal + finalPeriodInterest;

  return {
    principal,
    monthlyPayout,
    tenureMonths,
    paidPeriodicPeriods,
    paidPeriodicInterestTotal,
    finalPeriodInterest,
    totalInterestYield,
    totalReturn,
    netMaturityPayable,
    hasPeriodicInterestPaidOut: true,
  };
}

export interface InvestorBondRowSpec extends PrintBondRow {
  rightColorRgb?: [number, number, number];
  rightBgRgb?: [number, number, number];
  rightFontSize?: number;
}

export interface InvestorBondRowsParams {
  language?: AppDocLanguage;
  payoutFreq: string;
  principal: number;
  category: string;
  interestRate: number;
  issueDateFormatted: string;
  monthlyPayout: number;
  tenureMonths?: number;
  tenureDisplay: string;
  totalInterest: number;
  maturityDateStr: string;
  maturityValue: number;
  showMonthlyPeriodicPayout: boolean;
  monthlyInterestMode?: BondMonthlyInterestMode;
}

export function shouldShowInvestorMonthlyPayout(
  payoutFreq: string | undefined,
  monthlyPayout: number,
  mode: BondMonthlyInterestMode = 'interest-pay'
): boolean {
  if (mode === 'no-pay-interest') return true;
  const freq = (payoutFreq || 'Monthly').trim();
  return freq !== 'Cumulative' && monthlyPayout > 0;
}

export function buildInvestorBondRows(params: InvestorBondRowsParams): InvestorBondRowSpec[] {
  const lang = params.language || 'en';
  const isTa = lang === 'ta';
  const isCumulative = (params.payoutFreq || '').trim() === 'Cumulative' || params.monthlyPayout <= 0;
  const summary = computeBondReturnSummary({
    principal: params.principal,
    totalInterest: params.totalInterest,
    maturityValue: params.maturityValue,
    monthlyPayout: params.monthlyPayout,
    tenureMonths: params.tenureMonths,
    payoutFreq: params.payoutFreq,
    monthlyInterestMode: params.monthlyInterestMode,
  });

  const paidNoteEn = `Rs. ${summary.paidPeriodicInterestTotal.toLocaleString('en-IN')} (${summary.paidPeriodicPeriods} Mos. Paid | Final Mo: Rs. ${summary.finalPeriodInterest.toLocaleString('en-IN')} at End)`;
  const paidNoteTa = `ரூ. ${summary.paidPeriodicInterestTotal.toLocaleString('en-IN')} (${summary.paidPeriodicPeriods} மாதங்கள் செலுத்தப்பட்டது | இறுதி மாதம்: ரூ. ${summary.finalPeriodInterest.toLocaleString('en-IN')})`;

  const rightEntries: Array<{
    rightLabel: string;
    rightValue: string;
    rightColor?: string;
    rightColorRgb?: [number, number, number];
    rightBold?: boolean;
    rightBg?: string;
    rightBgRgb?: [number, number, number];
    rightLarge?: boolean;
    rightFontSize?: number;
  }> = [
    {
      rightLabel: isTa ? 'அசல் முதலீட்டுத் தொகை' : 'Principal Investment Amount',
      rightValue: `Rs. ${params.principal.toLocaleString('en-IN')}`,
      rightBold: true,
    },
    {
      rightLabel: isTa ? 'ஒப்பந்த ஆண்டு வட்டி விகிதம்' : 'Agreed Annual Interest Rate',
      rightValue: isTa
        ? `${params.interestRate.toFixed(2)}% ஆண்டுக்கு`
        : `${params.interestRate.toFixed(2)}% per annum`,
      rightColor: '#059669',
      rightColorRgb: [5, 150, 105],
      rightBold: true,
    },
    ...(params.showMonthlyPeriodicPayout
      ? [
          {
            rightLabel: isTa ? 'மாதாந்திர வட்டித் தொகை' : 'Monthly Periodic Payout',
            rightValue: isCumulative
              ? isTa
                ? 'முதிர்வின் போது (N.A.)'
                : 'N.A. (At Maturity)'
              : summary.hasPeriodicInterestPaidOut
                ? `Rs. ${params.monthlyPayout.toLocaleString('en-IN')}`
                : isTa
                  ? `Rs. ${params.monthlyPayout.toLocaleString('en-IN')} (முதிர்வில்)`
                  : `Rs. ${params.monthlyPayout.toLocaleString('en-IN')} (At Maturity)`,
            rightColor: '#1E40AF',
            rightColorRgb: [30, 64, 175] as [number, number, number],
            rightBold: true,
          },
        ]
      : []),
    {
      rightLabel: isTa ? 'மொத்த வட்டி வருமானம்' : 'Total Interest Yield',
      rightValue: `Rs. ${params.totalInterest.toLocaleString('en-IN')}`,
      rightBold: true,
    },
    ...(summary.hasPeriodicInterestPaidOut
      ? [
          {
            rightLabel: isTa ? 'மொத்த வருவாய் (அசல் + மொத்த வட்டி)' : 'Total Return (Principal + Interest)',
            rightValue: `Rs. ${summary.totalReturn.toLocaleString('en-IN')}`,
            rightColor: '#0B1F3A',
            rightColorRgb: [11, 31, 58] as [number, number, number],
            rightBold: true,
          },
          {
            rightLabel: isTa
              ? `நிகர முதிர்வுத் தொகை (இறுதி மாத வட்டி ரூ. ${summary.finalPeriodInterest.toLocaleString('en-IN')} உடன்)`
              : `Net Maturity (Less Paid Int. + Final Mo. Rs. ${summary.finalPeriodInterest.toLocaleString('en-IN')})`,
            rightValue: `Rs. ${summary.netMaturityPayable.toLocaleString('en-IN')}`,
            rightColor: '#8C6808',
            rightColorRgb: [140, 104, 8] as [number, number, number],
            rightBold: true,
            rightBg: '#FAF6ED',
            rightBgRgb: [250, 246, 237] as [number, number, number],
            rightLarge: true,
            rightFontSize: 9.2,
          },
        ]
      : [
          {
            rightLabel: isTa ? 'நிகர முதிர்வு / மொத்த வருவாய்' : 'Net Maturity / Total Return',
            rightValue: `Rs. ${summary.totalReturn.toLocaleString('en-IN')}`,
            rightColor: '#8C6808',
            rightColorRgb: [140, 104, 8] as [number, number, number],
            rightBold: true,
            rightBg: '#FAF6ED',
            rightBgRgb: [250, 246, 237] as [number, number, number],
            rightLarge: true,
            rightFontSize: 9.2,
          },
        ]),
  ];

  const leftEntries: Array<{
    leftLabel: string;
    leftValue: string;
    leftMono?: boolean;
  }> = [
    {
      leftLabel: isTa ? 'முதலீட்டுத் திட்டம் & வட்டி முறை' : 'Investment Scheme & Payout',
      leftValue: isTa
        ? `மூலதனப் பங்களிப்பாளர் (${translatePayoutFreq(params.payoutFreq, 'ta')})`
        : `Capital Contributor (${params.payoutFreq} Payout)`,
    },
    {
      leftLabel: isTa ? 'முதலீட்டாளர் பிரிவு' : 'Investor Category',
      leftValue: translateInvestorCategory(params.category, lang),
    },
    {
      leftLabel: isTa ? 'தொடக்கத் தேதி (மதிப்பு தேதி)' : 'Value Date (Commencement)',
      leftValue: params.issueDateFormatted,
      leftMono: true,
    },
    {
      leftLabel: isTa ? 'முதலீட்டுக் காலம்' : 'Investment Tenure',
      leftValue: translateTenureDisplay(params.tenureDisplay, lang),
      leftMono: !isTa,
    },
    {
      leftLabel: isTa ? 'முதிர்வுத் தேதி' : 'Exact Maturity Date',
      leftValue: params.maturityDateStr,
      leftMono: true,
    },
    ...(summary.hasPeriodicInterestPaidOut
      ? [
          {
            leftLabel: isTa ? 'செலுத்தப்பட்ட மாதாந்திர வட்டி' : 'Monthly Interest Paid Out',
            leftValue: isTa ? paidNoteTa : paidNoteEn,
          },
        ]
      : []),
  ];

  return leftEntries.map((left, idx) => {
    const right = rightEntries[idx];
    if (!right) {
      return {
        ...left,
        fullSpanValue: true,
      };
    }
    return {
      ...left,
      ...right,
    };
  });
}

export interface FDBondRowsParams {
  language?: AppDocLanguage;
  scheme: 'cumulative' | 'non-cumulative';
  payoutFrequency: string;
  holdingPattern: string;
  principal: number;
  effectiveRate: number;
  valueDateFormatted: string;
  tenureLabel: string;
  tenureMonths?: number;
  maturityDateFormatted: string;
  maturityInstruction: string;
  nomineeName: string;
  nomineeRelationship: string;
  periodicPayoutAmount: number;
  totalInterest: number;
  bondTotalAmount: number;
  monthlyInterestMode?: BondMonthlyInterestMode;
}

export function buildFDBondRows(params: FDBondRowsParams): InvestorBondRowSpec[] {
  const lang = params.language || 'en';
  const isTa = lang === 'ta';
  const summary = computeBondReturnSummary({
    principal: params.principal,
    totalInterest: params.totalInterest,
    maturityValue: params.bondTotalAmount,
    monthlyPayout: params.periodicPayoutAmount,
    tenureMonths: params.tenureMonths,
    payoutFreq: params.scheme === 'cumulative' ? 'Cumulative' : params.payoutFrequency,
    monthlyInterestMode: params.monthlyInterestMode,
  });

  const baseRows: InvestorBondRowSpec[] = [
    {
      leftLabel: isTa ? 'வைப்புத் திட்டம் & வட்டி முறை' : 'Deposit Scheme & Payout',
      leftValue:
        params.scheme === 'cumulative'
          ? isTa
            ? 'மறுமுதலீட்டுத் திட்டம் (Cumulative)'
            : 'Cumulative (Re-Investment)'
          : isTa
            ? `மாதாந்திர / காலமுறை வட்டி (${translatePayoutFreq(params.payoutFrequency, 'ta')})`
            : `Non-Cumulative (${params.payoutFrequency})`,
      rightLabel: isTa ? 'அசல் வைப்புத் தொகை' : 'Principal Deposit Amount',
      rightValue: `Rs. ${params.principal.toLocaleString('en-IN')}`,
      rightBold: true,
    },
    {
      leftLabel: isTa ? 'கணக்கு வைத்திருப்பு முறை' : 'Holding Pattern',
      leftValue: translateHoldingPattern(params.holdingPattern, lang),
      rightLabel: isTa ? 'நடைமுறை வட்டி விகிதம்' : 'Effective Interest Rate',
      rightValue: isTa
        ? `${params.effectiveRate.toFixed(2)}% ஆண்டுக்கு`
        : `${params.effectiveRate.toFixed(2)}% per annum`,
      rightColor: '#059669',
      rightColorRgb: [5, 150, 105],
      rightBold: true,
    },
    {
      leftLabel: isTa ? 'தொடக்கத் தேதி (மதிப்பு தேதி)' : 'Value Date (Start Date)',
      leftValue: params.valueDateFormatted,
      leftMono: true,
      rightLabel: isTa ? 'வைப்புத் தொகைக் காலம்' : 'Deposit Tenure',
      rightValue: translateTenureDisplay(params.tenureLabel, lang),
    },
    {
      leftLabel: isTa ? 'முதிர்வுத் தேதி' : 'Exact Maturity Date',
      leftValue: params.maturityDateFormatted,
      leftMono: true,
      leftBold: true,
      rightLabel: isTa ? 'முதிர்வு வழிமுறை (SI)' : 'Maturity Instruction (SI)',
      rightValue: params.maturityInstruction,
    },
  ];

  if (summary.hasPeriodicInterestPaidOut) {
    baseRows.push(
      {
        leftLabel: isTa ? 'பதிவுசெய்யப்பட்ட வாரிசுதாரர்' : 'Registered Nominee',
        leftValue: `${params.nomineeName} (${translateRelationship(params.nomineeRelationship, lang)})`,
        rightLabel: isTa ? 'மொத்த வருவாய் (அசல் + வட்டி)' : 'Total Return (Principal + Interest)',
        rightValue: `Rs. ${summary.totalReturn.toLocaleString('en-IN')}`,
        rightColor: '#0B1F3A',
        rightColorRgb: [11, 31, 58],
        rightBold: true,
      },
      {
        leftLabel: isTa ? 'செலுத்தப்பட்ட மாதாந்திர வட்டி' : 'Monthly Interest Paid Out',
        leftValue: isTa
          ? `ரூ. ${summary.paidPeriodicInterestTotal.toLocaleString('en-IN')} (${summary.paidPeriodicPeriods} மாதங்கள் | இறுதி மாதம்: ரூ. ${summary.finalPeriodInterest.toLocaleString('en-IN')})`
          : `Rs. ${summary.paidPeriodicInterestTotal.toLocaleString('en-IN')} (${summary.paidPeriodicPeriods} Mos. Paid | Final Mo: Rs. ${summary.finalPeriodInterest.toLocaleString('en-IN')})`,
        rightLabel: isTa
          ? `நிகர முதிர்வு (இறுதி மாத வட்டி ரூ. ${summary.finalPeriodInterest.toLocaleString('en-IN')} உடன்)`
          : `Net Maturity (Less Paid Int. + Final Mo. Rs. ${summary.finalPeriodInterest.toLocaleString('en-IN')})`,
        rightValue: `Rs. ${summary.netMaturityPayable.toLocaleString('en-IN')}`,
        rightColor: '#8C6808',
        rightColorRgb: [140, 104, 8],
        rightBold: true,
        rightBg: '#FAF6ED',
        rightBgRgb: [250, 246, 237],
      }
    );
  } else {
    baseRows.push({
      leftLabel: isTa ? 'பதிவுசெய்யப்பட்ட வாரிசுதாரர்' : 'Registered Nominee',
      leftValue: `${params.nomineeName} (${translateRelationship(params.nomineeRelationship, lang)})`,
      rightLabel: isTa ? 'மொத்த முதிர்வுத் தொகை' : 'Total Amount',
      rightValue: `Rs. ${params.bondTotalAmount.toLocaleString('en-IN')}`,
      rightColor: '#8C6808',
      rightColorRgb: [140, 104, 8],
      rightBold: true,
      rightBg: '#FAF6ED',
      rightBgRgb: [250, 246, 237],
    });
  }

  return baseRows;
}
