// ──────────────────────────────────────────────────
// Golden Leaf Finance — Single-Page A4 Gold Bond Print Template
// Self-contained pure CSS HTML generator (no Tailwind dependency, no oversized logo)
// ──────────────────────────────────────────────────

import { OFFICIAL_SEAL_DATA_URL } from './officialSealDataUrl';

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
            font-family: 'Times New Roman', Times, serif;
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
            font-size: 26px;
            font-weight: 800;
            color: #8C6808;
            letter-spacing: 3px;
            text-transform: uppercase;
          }
          .cert-subtitle {
            margin: 0;
            font-family: Arial, Helvetica, sans-serif;
            font-size: 10.5px;
            color: #475569;
            font-weight: 500;
          }
          .cert-meta {
            display: flex;
            justify-content: space-between;
            align-items: center;
            gap: 8px;
            font-family: Arial, Helvetica, sans-serif;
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
            padding: 10px 14px;
            font-size: 11.5px;
            line-height: 1.5;
            text-align: justify;
            margin-bottom: 14px;
          }
          .cert-table {
            width: 100%;
            border-collapse: collapse;
            font-size: 11px;
            margin: 0;
          }
          .cert-table th {
            background-color: #F8F3E6;
            border: 1px solid #C4A247;
            padding: 7px 9px;
            font-weight: 700;
            color: #5C4305;
            text-align: left;
            font-size: 10px;
          }
          .cert-table th.right-col {
            text-align: right;
          }
          .cert-table td {
            border: 1px solid #C4A247;
            padding: 6.5px 9px;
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
            margin-top: 62px;
            font-family: Arial, Helvetica, sans-serif;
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
            margin-top: 16px;
            padding: 9px 12px;
            border: 1px dashed #C4A247;
            background-color: #FAF6ED;
            border-radius: 4px;
            font-family: Arial, Helvetica, sans-serif;
            font-size: 9.5px;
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
              <h1 class="cert-brand"${data.hideSubtitle ? ' style="margin: 0;"' : ''}>GOLDENLEAF FINANCE</h1>
              ${data.hideSubtitle ? '' : `<p class="cert-subtitle">${escapeBondHtml(data.officeLabel || 'Registered Office / Branch')}: ${escapeBondHtml(data.branchName)} | ${escapeBondHtml(data.documentTitle)}</p>`}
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

export interface InvestorBondRowSpec extends PrintBondRow {
  rightColorRgb?: [number, number, number];
  rightBgRgb?: [number, number, number];
  rightFontSize?: number;
}

export interface InvestorBondRowsParams {
  payoutFreq: string;
  principal: number;
  category: string;
  interestRate: number;
  issueDateFormatted: string;
  monthlyPayout: number;
  tenureDisplay: string;
  totalInterest: number;
  maturityDateStr: string;
  maturityValue: number;
  showMonthlyPeriodicPayout: boolean;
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
  const isCumulative = (params.payoutFreq || '').trim() === 'Cumulative' || params.monthlyPayout <= 0;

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
      rightLabel: 'Principal Investment Amount',
      rightValue: `Rs. ${params.principal.toLocaleString('en-IN')}`,
      rightBold: true,
    },
    {
      rightLabel: 'Agreed Annual Interest Rate',
      rightValue: `${params.interestRate.toFixed(2)}% per annum`,
      rightColor: '#059669',
      rightColorRgb: [5, 150, 105],
      rightBold: true,
    },
    ...(params.showMonthlyPeriodicPayout
      ? [
          {
            rightLabel: 'Monthly Periodic Payout',
            rightValue: isCumulative ? 'N.A. (At Maturity)' : `Rs. ${params.monthlyPayout.toLocaleString('en-IN')}`,
            rightColor: '#1E40AF',
            rightColorRgb: [30, 64, 175] as [number, number, number],
            rightBold: true,
          },
        ]
      : []),
    {
      rightLabel: 'Total Interest Yield',
      rightValue: `Rs. ${params.totalInterest.toLocaleString('en-IN')}`,
      rightBold: true,
    },
    {
      rightLabel: 'Net Maturity / Total Return',
      rightValue: `Rs. ${params.maturityValue.toLocaleString('en-IN')}`,
      rightColor: '#8C6808',
      rightColorRgb: [140, 104, 8],
      rightBold: true,
      rightBg: '#FAF6ED',
      rightBgRgb: [250, 246, 237],
      rightLarge: true,
      rightFontSize: 9.2,
    },
  ];

  const leftEntries: Array<{
    leftLabel: string;
    leftValue: string;
    leftMono?: boolean;
  }> = [
    {
      leftLabel: 'Investment Scheme & Payout',
      leftValue: `Capital Contributor (${params.payoutFreq} Payout)`,
    },
    {
      leftLabel: 'Investor Category',
      leftValue: params.category,
    },
    {
      leftLabel: 'Value Date (Commencement)',
      leftValue: params.issueDateFormatted,
      leftMono: true,
    },
    {
      leftLabel: 'Investment Tenure',
      leftValue: params.tenureDisplay,
      leftMono: true,
    },
    {
      leftLabel: 'Exact Maturity Date',
      leftValue: params.maturityDateStr,
      leftMono: true,
    },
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
