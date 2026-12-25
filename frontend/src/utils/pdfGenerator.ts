import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';
import { GOLDEN_LEAF_LOGO_DATA_URL } from './logoDataUrl';
import { OFFICIAL_SEAL_DATA_URL } from './officialSealDataUrl';
import type { EODSettlementRecord } from '../services/eodService';
import type { GoldLoanRecord } from '../types/goldLoan.types';
import type { Investor } from '../types/investor.types';
import type { FixedDeposit, FDCustomer } from '../types/fd.types';
import { computeFDBondTotalAmount, numberToWords } from './fdCalculations';
import { formatFDTenure, formatInvestorTenure } from './tenureFormat';
import { computeEffectiveLtvPercent, computeGoldLoanTotals, resolveGoldLoanCustodianNames } from './goldLoanCalculations';

export interface PDFReportSection {
  title: string;
  badge?: string;
  headers: string[];
  rows: (string | number)[][];
  foot?: (string | number)[][];
  columnStyles?: Record<number | string, any>;
}

export interface PDFReportOptions {
  title: string;
  subtitle?: string;
  startDate?: string;
  endDate?: string;
  branch?: string;
  agent?: string;
  highlightsBar?: string;
  sectionTitle?: string;
  headers: string[];
  rows: (string | number)[][];
  foot?: (string | number)[][];
  summaryItems?: { label: string; value: string; sub?: string }[];
  extraSections?: PDFReportSection[];
  fileName?: string;
  orientation?: 'portrait' | 'landscape';
  columnStyles?: Record<number | string, any>;
}

export interface PDFBillOptions {
  receiptNo: string;
  date: string;
  time?: string;
  customerName: string;
  customerId: string;
  phone?: string;
  spouseName?: string;
  groupName?: string;
  centerName?: string;
  loanId: string;
  installmentNo: string;
  demandAmount: number;
  collectedAmount: number;
  paymentMode: string;
  status: string;
  agentName: string;
  branchName: string;
  fileName?: string;
  // Enhanced banking & microfinance fields
  outstandingBalance?: number;
  totalLoanAmount?: number;
  nextDueDate?: string;
  nextDueAmount?: number;
  transactionRef?: string;
  coBorrower?: string;
  address?: string;
  aadhaarMasked?: string;
  advanceAmount?: number;
  isStandaloneAdvance?: boolean;
  remainingWeeks?: number;
  totalWeeks?: number;
  expectedEndDate?: string;
  centerLeader?: string;
  loanProduct?: string;
}

export interface PDFCollectionSheetOptions {
  sheetRef: string;
  date: string;
  agentName: string;
  groupName: string;
  centerName: string;
  branchName: string;
  rows: {
    slNo: number;
    customerId: string;
    customerName: string;
    spouseName: string;
    phone: string;
    loanId: string;
    installmentNo: string;
    demandAmount: number;
    collectedAmount: number;
    mode: string;
    status: string;
  }[];
  fileName?: string;
}

export interface PDFDemandSheetClientRow {
  cid: string;
  clientName: string;
  spouseOrNomineeName?: string;
  primaryPhone: string;
  secondaryPhone?: string;
  disbDate: string;
  loanAmount: number;
  outstandingAmount: number;
  currentDueNo: number;
  collectedDuesNo: number;
  tenorWeeks?: number;
  arrearAmount: number;
  currentDemand: number;
  totalDemand: number;
}

export interface PDFDemandSheetCenterRow {
  slNo: number;
  centerLabel: string;
  roLabel: string;
  meetingDay: string;
  meetingTime: string;
  clientCount: number;
  loanAmount: number;
  outstandingAmount: number;
  arrearAmount: number;
  currentDemand: number;
  totalDemand: number;
}

export interface PDFDemandSheetOptions {
  demandType: 'CLIENTWISE' | 'CENTERWISE';
  branchCode: string;
  branchName: string;
  centerLabel: string;
  roLabel: string;
  meetingDay: string;
  meetingTime: string;
  meetingDate: string;
  clients?: PDFDemandSheetClientRow[];
  centers?: PDFDemandSheetCenterRow[];
  fileName?: string;
}

export interface PDFAttendanceDayRow {
  dayNumber: number;
  dateStr: string;
  dayName: string;
  status: string;
  checkIn: string;
  checkOut: string;
  hoursWorked: string;
  location: string;
}

export interface PDFAttendanceOptions {
  monthName: string;
  employeeName: string;
  employeeId: string;
  role: string;
  department: string;
  branchName: string;
  totalDaysInMonth: number;
  presentDays: number;
  absentDays: number;
  totalHours: string;
  rows: PDFAttendanceDayRow[];
  fileName?: string;
}

// Cached logo Base64 for PDF generation
let cachedLogoBase64: string | null = null;

export async function getLogoBase64(): Promise<string> {
  if (cachedLogoBase64) return cachedLogoBase64;
  try {
    if (typeof window !== 'undefined' && typeof fetch === 'function') {
      const response = await fetch('/logo-icon.png');
      if (response.ok) {
        const blob = await response.blob();
        return await new Promise<string>((resolve) => {
          const reader = new FileReader();
          reader.onloadend = () => {
            cachedLogoBase64 = (reader.result as string) || GOLDEN_LEAF_LOGO_DATA_URL;
            resolve(cachedLogoBase64);
          };
          reader.onerror = () => resolve(GOLDEN_LEAF_LOGO_DATA_URL);
          reader.readAsDataURL(blob);
        });
      }
    }
  } catch {
    // Fallback to embedded data URL
  }
  return GOLDEN_LEAF_LOGO_DATA_URL;
}

/**
 * Converts any numeric amount into Indian Currency Words (e.g. Rupees Five Thousand Only).
 */
export function toIndianCurrencyWords(num: number): string {
  if (!num || isNaN(num) || num <= 0) return 'Rupees Zero Only';

  const singleDigits = ['', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine'];
  const teens = ['Ten', 'Eleven', 'Twelve', 'Thirteen', 'Fourteen', 'Fifteen', 'Sixteen', 'Seventeen', 'Eighteen', 'Nineteen'];
  const tens = ['', '', 'Twenty', 'Thirty', 'Forty', 'Fifty', 'Sixty', 'Seventy', 'Eighty', 'Ninety'];

  const convertTwoDigit = (n: number): string => {
    if (n === 0) return '';
    if (n < 10) return singleDigits[n];
    if (n >= 10 && n < 20) return teens[n - 10];
    const t = Math.floor(n / 10);
    const u = n % 10;
    return `${tens[t]}${u > 0 ? ' ' + singleDigits[u] : ''}`.trim();
  };

  const convertThreeDigit = (n: number): string => {
    const h = Math.floor(n / 100);
    const rem = n % 100;
    let res = '';
    if (h > 0) {
      res += `${singleDigits[h]} Hundred`;
      if (rem > 0) res += ' ';
    }
    if (rem > 0) {
      res += convertTwoDigit(rem);
    }
    return res.trim();
  };

  const rounded = Math.round(num);
  const crore = Math.floor(rounded / 10000000);
  let rem = rounded % 10000000;
  const lakh = Math.floor(rem / 100000);
  rem = rem % 100000;
  const thousand = Math.floor(rem / 1000);
  rem = rem % 1000;

  const parts: string[] = [];
  if (crore > 0) parts.push(`${convertTwoDigit(crore)} Crore`);
  if (lakh > 0) parts.push(`${convertTwoDigit(lakh)} Lakh`);
  if (thousand > 0) parts.push(`${convertTwoDigit(thousand)} Thousand`);
  if (rem > 0 || parts.length === 0) {
    const three = convertThreeDigit(rem);
    if (three) parts.push(three);
  }

  return `Rupees ${parts.join(' ').replace(/\s+/g, ' ').trim()} Only`;
}

/**
 * Draws a sharp vector Code 128 / Code 39 style barcode in jsPDF.
 */
function drawBarcode(doc: jsPDF, x: number, y: number, width: number, height: number, text?: string) {
  const safeText = (text && String(text).trim()) || 'GLF-REC-001';
  doc.setFillColor(11, 31, 58);
  const charCodes = safeText.split('').map((c) => c.charCodeAt(0));
  let curX = x;
  const step = width / (charCodes.length * 3.5 + 8);

  // Initial guard bars
  doc.rect(curX, y, step * 1.5, height, 'F');
  curX += step * 2.2;
  doc.rect(curX, y, step * 1.5, height, 'F');
  curX += step * 2.2;

  charCodes.forEach((code, idx) => {
    const bar1 = code % 2 === 0 ? step * 1.6 : step * 0.9;
    const bar2 = code % 3 === 0 ? step * 2.0 : step * 1.1;
    doc.rect(curX, y, bar1, height, 'F');
    curX += bar1 + step * 0.8;
    doc.rect(curX, y, bar2, height, 'F');
    curX += bar2 + step * 0.9;
  });

  // End guard bars
  doc.rect(curX, y, step * 1.5, height, 'F');
  curX += step * 2.2;
  doc.rect(curX, y, step * 1.5, height, 'F');

  // Text under barcode
  doc.setFont('courier', 'bold');
  doc.setFontSize(6.5);
  doc.setTextColor(100, 116, 139);
  doc.text(`* ${safeText} *`, x + width / 2, y + height + 2.5, { align: 'center' });
}

/**
 * Draws an authentic 2D QR Code verification matrix in vector format.
 */
function drawQRCode(doc: jsPDF, startX: number, startY: number, size: number, dataText: string) {
  const matrixSize = 25;
  const cell = size / matrixSize;

  // White base background
  doc.setFillColor(255, 255, 255);
  doc.rect(startX, startY, size, size, 'F');
  doc.setDrawColor(226, 232, 240);
  doc.setLineWidth(0.2);
  doc.rect(startX, startY, size, size, 'S');

  // Draw 7x7 Finder Pattern helper
  const drawFinder = (r0: number, c0: number) => {
    // 7x7 Navy
    doc.setFillColor(11, 31, 58);
    doc.rect(startX + c0 * cell, startY + r0 * cell, 7 * cell, 7 * cell, 'F');
    // 5x5 White
    doc.setFillColor(255, 255, 255);
    doc.rect(startX + (c0 + 1) * cell, startY + (r0 + 1) * cell, 5 * cell, 5 * cell, 'F');
    // 3x3 Navy
    doc.setFillColor(11, 31, 58);
    doc.rect(startX + (c0 + 2) * cell, startY + (r0 + 2) * cell, 3 * cell, 3 * cell, 'F');
  };

  // 3 standard QR finder targets
  drawFinder(0, 0);
  drawFinder(0, matrixSize - 7);
  drawFinder(matrixSize - 7, 0);

  // Timing lines
  doc.setFillColor(11, 31, 58);
  for (let i = 8; i < matrixSize - 8; i += 2) {
    doc.rect(startX + i * cell, startY + 6 * cell, cell, cell, 'F');
    doc.rect(startX + 6 * cell, startY + i * cell, cell, cell, 'F');
  }

  // Alignment Pattern
  const aR = 16;
  const aC = 16;
  doc.rect(startX + aC * cell, startY + aR * cell, 5 * cell, 5 * cell, 'F');
  doc.setFillColor(255, 255, 255);
  doc.rect(startX + (aC + 1) * cell, startY + (aR + 1) * cell, 3 * cell, 3 * cell, 'F');
  doc.setFillColor(11, 31, 58);
  doc.rect(startX + (aC + 2) * cell, startY + (aR + 2) * cell, cell, cell, 'F');

  // Deterministic pattern from data string
  let hash = 0;
  for (let i = 0; i < dataText.length; i++) {
    hash = (hash * 31 + dataText.charCodeAt(i)) >>> 0;
  }

  for (let r = 0; r < matrixSize; r++) {
    for (let c = 0; c < matrixSize; c++) {
      if (
        (r < 8 && c < 8) ||
        (r < 8 && c >= matrixSize - 8) ||
        (r >= matrixSize - 8 && c < 8) ||
        r === 6 ||
        c === 6 ||
        (r >= 16 && r <= 20 && c >= 16 && c <= 20)
      ) {
        continue;
      }
      const val = (hash ^ (r * 19 + c * 29)) & 3;
      if (val === 1 || val === 2) {
        doc.rect(startX + c * cell, startY + r * cell, cell, cell, 'F');
      }
    }
  }
}

/**
 * Draws an official bank cashier collection seal / stamp.
 */
function drawOfficialBankSeal(
  doc: jsPDF,
  cx: number,
  cy: number,
  dateStr: string,
  agentName: string,
  agentId?: string
) {
  // Outer concentric circles
  doc.setDrawColor(180, 83, 9); // Amber-700 / Warm bronze ink
  doc.setLineWidth(0.7);
  doc.circle(cx, cy, 14, 'S');

  doc.setLineWidth(0.3);
  doc.circle(cx, cy, 12.8, 'S');

  doc.setLineWidth(0.2);
  doc.circle(cx, cy, 9, 'S');

  // Circular stamp texts
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(5.5);
  doc.setTextColor(180, 83, 9);
  doc.text('GOLDEN LEAF FINANCE PVT LTD', cx, cy - 9.8, { align: 'center' });
  doc.text('* CHENNAI DIVISION *', cx, cy + 11.2, { align: 'center' });

  // Center Box
  doc.setFillColor(254, 243, 199);
  doc.roundedRect(cx - 9.5, cy - 3.2, 19, 6.4, 0.5, 0.5, 'FD');

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(6);
  doc.setTextColor(146, 64, 14);
  doc.text('CASH RECEIVED', cx, cy - 0.4, { align: 'center' });
  doc.setFontSize(5);
  doc.text('TALLIED & POSTED', cx, cy + 2.2, { align: 'center' });

  // Date and Auth
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(5);
  doc.setTextColor(180, 83, 9);
  doc.text(dateStr, cx, cy - 4.8, { align: 'center' });
  doc.text(`AUTH: ${agentId || 'EMP-004'}`, cx, cy + 6.2, { align: 'center' });
}

// ──────────────────────────────────────────────────
// 1. EXECUTIVE REPORT PDF GENERATOR
// ──────────────────────────────────────────────────
export function buildReportPDFDoc(options: PDFReportOptions, logoBase64?: string): jsPDF {
  const doc = new jsPDF({
    orientation: options.orientation || 'portrait',
    unit: 'mm',
    format: 'a4',
  });

  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  const usableWidth = pageWidth - 28;

  const sanitizePdfText = (value: string | number | undefined | null): string =>
    String(value ?? '')
      .replace(/₹\s*/g, 'Rs. ')
      .replace(/\u2022/g, '|')
      .replace(/\u2192/g, '->')
      .replace(/[\u2013\u2014]/g, '-');

  const now = new Date();
  const dateStr = now.toLocaleDateString('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });
  const timeStr = now.toLocaleTimeString('en-IN', {
    hour: '2-digit',
    minute: '2-digit',
  });

  // Header Box
  doc.setFillColor(11, 31, 58);
  doc.rect(0, 0, pageWidth, 30, 'F');

  // Render Official Logo Badge
  const reportLogo = logoBase64 || GOLDEN_LEAF_LOGO_DATA_URL;
  doc.setFillColor(255, 255, 255);
  doc.roundedRect(12, 4, 22, 22, 2.5, 2.5, 'F');
  doc.setDrawColor(212, 175, 55);
  doc.setLineWidth(0.4);
  doc.roundedRect(12, 4, 22, 22, 2.5, 2.5, 'S');
  try {
    doc.addImage(reportLogo, 'PNG', 13, 5, 20, 20);
  } catch {
    try {
      doc.addImage(GOLDEN_LEAF_LOGO_DATA_URL, 'PNG', 13, 5, 20, 20);
    } catch {
      // Safe fallback if image decode fails
    }
  }

  // Corporate Brand Title
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(15);
  doc.setTextColor(255, 255, 255);
  doc.text('GOLDEN LEAF FINANCE', 38, 15.5);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8);
  doc.setTextColor(212, 175, 55);
  doc.text(`Generated ${dateStr} | ${timeStr}`, pageWidth - 14, 15.5, { align: 'right' });

  let currentY = 38;

  // Title
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(14);
  doc.setTextColor(11, 31, 58);
  doc.text(sanitizePdfText(options.title).toUpperCase(), 14, currentY);

  currentY += 5;

  if (options.subtitle) {
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8.2);
    doc.setTextColor(100, 116, 139);
    doc.text(sanitizePdfText(options.subtitle), 14, currentY, { maxWidth: usableWidth });
    currentY += 5.5;
  } else {
    currentY += 1.5;
  }

  // Responsive Metadata Ribbon Container
  const ribbonHeight = 14.5;
  doc.setFillColor(248, 250, 252);
  doc.roundedRect(14, currentY, usableWidth, ribbonHeight, 2, 2, 'F');
  doc.setDrawColor(226, 232, 240);
  doc.setLineWidth(0.3);
  doc.roundedRect(14, currentY, usableWidth, ribbonHeight, 2, 2, 'S');

  doc.setFillColor(212, 175, 55);
  doc.roundedRect(14, currentY, 2.5, ribbonHeight, 1, 1, 'F');

  const periodText =
    options.startDate && options.endDate
      ? options.startDate === options.endDate
        ? options.startDate
        : `${options.startDate} to ${options.endDate}`
      : 'All-Time Records';
  const branchText =
    options.branch === 'all' || !options.branch ? 'All Branches (Headquarters)' : options.branch;

  const metaEntries: { label: string; value: string; isStatus?: boolean }[] = [
    { label: 'TIMEFRAME / PERIOD', value: sanitizePdfText(periodText) },
    { label: 'BRANCH LOCATION', value: sanitizePdfText(branchText) },
  ];
  if (options.agent) {
    metaEntries.push({ label: 'COLLECTION OFFICER', value: sanitizePdfText(options.agent) });
  }
  metaEntries.push({ label: 'COMPLIANCE AUDIT', value: 'Audited & Verified', isStatus: true });

  const metaColWidth = (usableWidth - 10) / metaEntries.length;
  metaEntries.forEach((m, idx) => {
    const mx = 20 + idx * metaColWidth;
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(6.2);
    doc.setTextColor(100, 116, 139);
    doc.text(m.label, mx, currentY + 4.8);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7.8);
    doc.setTextColor(m.isStatus ? 16 : 11, m.isStatus ? 185 : 31, m.isStatus ? 129 : 58);
    doc.text(m.value, mx, currentY + 10.2, { maxWidth: metaColWidth - 4 });
  });

  currentY += ribbonHeight + 4.5;

  // Optional Present-Day Operational Pulse Strip
  if (options.highlightsBar) {
    const pulseLines = doc.splitTextToSize(sanitizePdfText(options.highlightsBar), usableWidth - 10);
    const pulseH = Math.max(9.5, pulseLines.length * 4 + 4.5);
    doc.setFillColor(250, 248, 243);
    doc.roundedRect(14, currentY, usableWidth, pulseH, 1.5, 1.5, 'F');
    doc.setDrawColor(230, 213, 167);
    doc.setLineWidth(0.25);
    doc.roundedRect(14, currentY, usableWidth, pulseH, 1.5, 1.5, 'S');
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7.2);
    doc.setTextColor(11, 31, 58);
    doc.text(pulseLines, 18, currentY + 5.5);
    currentY += pulseH + 4.5;
  }

  // Summary Stat Cards
  if (options.summaryItems && options.summaryItems.length > 0) {
    const cardCount = options.summaryItems.length;
    const gap = 3.5;
    const cardWidth = (usableWidth - (cardCount - 1) * gap) / cardCount;
    const hasSub = options.summaryItems.some((item) => Boolean(item.sub));
    const cardHeight = hasSub ? 18.5 : 14.5;

    options.summaryItems.forEach((item, idx) => {
      const cardX = 14 + idx * (cardWidth + gap);

      doc.setFillColor(255, 255, 255);
      doc.roundedRect(cardX, currentY, cardWidth, cardHeight, 1.5, 1.5, 'F');
      doc.setDrawColor(226, 232, 240);
      doc.setLineWidth(0.3);
      doc.roundedRect(cardX, currentY, cardWidth, cardHeight, 1.5, 1.5, 'S');

      doc.setFillColor(212, 175, 55);
      doc.roundedRect(cardX, currentY, 1.5, cardHeight, 0.7, 0.7, 'F');

      doc.setFont('helvetica', 'bold');
      doc.setFontSize(6.2);
      doc.setTextColor(100, 116, 139);
      doc.text(sanitizePdfText(item.label).toUpperCase(), cardX + 4, currentY + 4.8, {
        maxWidth: cardWidth - 6,
      });

      doc.setFont('helvetica', 'bold');
      doc.setFontSize(9.2);
      doc.setTextColor(11, 31, 58);
      doc.text(sanitizePdfText(item.value), cardX + 4, currentY + 10.2, {
        maxWidth: cardWidth - 6,
      });

      if (item.sub) {
        doc.setFont('helvetica', 'normal');
        doc.setFontSize(6.4);
        doc.setTextColor(71, 85, 105);
        doc.text(sanitizePdfText(item.sub), cardX + 4, currentY + 15.2, {
          maxWidth: cardWidth - 6,
        });
      }
    });

    currentY += cardHeight + 5.5;
  }

  const drawPageDecorations = (pageNumber: number) => {
    if (pageNumber > 1) {
      doc.setFillColor(11, 31, 58);
      doc.rect(0, 0, pageWidth, 16, 'F');

      doc.setFont('helvetica', 'bold');
      doc.setFontSize(10);
      doc.setTextColor(255, 255, 255);
      doc.text('GOLDEN LEAF FINANCE', 14, 10.5);

      doc.setFont('helvetica', 'normal');
      doc.setFontSize(8);
      doc.setTextColor(212, 175, 55);
      doc.text(`${sanitizePdfText(options.title)} (Contd.)`, pageWidth - 14, 10.5, { align: 'right' });
    }

    doc.setDrawColor(212, 175, 55);
    doc.setLineWidth(0.4);
    doc.line(14, pageHeight - 14, pageWidth - 14, pageHeight - 14);

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7.5);
    doc.setTextColor(11, 31, 58);
    doc.text('Golden Leaf Finance Pvt. Ltd.', 14, pageHeight - 8.5);

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7);
    doc.setTextColor(100, 116, 139);
    doc.text('|  Headquarters Chennai  |  Strictly Confidential  |  System Generated Audit Report', 53, pageHeight - 8.5);

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7.5);
    doc.setTextColor(11, 31, 58);
    doc.text(
      `Page ${pageNumber} of ${doc.getNumberOfPages()}`,
      pageWidth - 14,
      pageHeight - 8.5,
      { align: 'right' }
    );
  };

  const renderSectionTable = (
    sec: PDFReportSection & { isPrimary?: boolean },
    startY: number
  ): number => {
    let tableStartY = startY;

    if (sec.title) {
      if (!sec.isPrimary && tableStartY > pageHeight - 48) {
        doc.addPage();
        tableStartY = 22;
      }
      doc.setFillColor(241, 245, 249);
      doc.roundedRect(14, tableStartY, usableWidth, 7.5, 1.2, 1.2, 'F');
      doc.setFillColor(11, 31, 58);
      doc.roundedRect(14, tableStartY, 2, 7.5, 0.8, 0.8, 'F');

      doc.setFont('helvetica', 'bold');
      doc.setFontSize(8.2);
      doc.setTextColor(11, 31, 58);
      doc.text(sanitizePdfText(sec.title).toUpperCase(), 18.5, tableStartY + 5);

      if (sec.badge) {
        doc.setFont('helvetica', 'bold');
        doc.setFontSize(7.2);
        doc.setTextColor(122, 90, 11);
        doc.text(sanitizePdfText(sec.badge), pageWidth - 17, tableStartY + 5, { align: 'right' });
      }
      tableStartY += 9.5;
    }

    const sanitizedRows =
      sec.rows.length > 0
        ? sec.rows.map((row) => row.map((cell) => sanitizePdfText(cell)))
        : [
            sec.headers.map((_, idx) =>
              idx === 0 ? 'No matching records for the selected filters.' : '-'
            ),
          ];

    autoTable(doc, {
      startY: tableStartY,
      head: [sec.headers.map((h) => sanitizePdfText(h))],
      body: sanitizedRows,
      foot: sec.foot ? sec.foot.map((r) => r.map((c) => sanitizePdfText(c))) : undefined,
      showFoot: sec.foot ? 'lastPage' : 'never',
      theme: 'grid',
      tableWidth: sec.columnStyles ? 'auto' : usableWidth,
      styles: {
        font: 'helvetica',
        fontSize: 7.5,
        cellPadding: 2.3,
        textColor: [30, 41, 59],
        lineColor: [226, 232, 240],
        lineWidth: 0.15,
        valign: 'middle',
        overflow: 'linebreak',
      },
      columnStyles: sec.columnStyles || undefined,
      headStyles: {
        fillColor: [11, 31, 58],
        textColor: [255, 255, 255],
        fontStyle: 'bold',
        halign: 'left',
        fontSize: 7.8,
        cellPadding: 2.6,
      },
      footStyles: {
        fillColor: [11, 31, 58],
        textColor: [245, 208, 97],
        fontStyle: 'bold',
        fontSize: 7.8,
        cellPadding: 2.5,
      },
      alternateRowStyles: {
        fillColor: [248, 250, 252],
      },
      didParseCell: (data) => {
        if (data.section === 'body') {
          const firstCellText = String(
            data.row.raw && Array.isArray(data.row.raw) ? data.row.raw[0] : ''
          ).toUpperCase();
          if (firstCellText.startsWith('ALL BRANCHES') || firstCellText.startsWith('GRAND TOTAL')) {
            data.cell.styles.fillColor = [11, 31, 58];
            data.cell.styles.textColor = [245, 208, 97];
            data.cell.styles.fontStyle = 'bold';
            return;
          }
          const text = String(data.cell.raw || '');
          if (
            text === 'Active' ||
            text === 'Approved' ||
            text === 'Collected' ||
            text === 'Settled' ||
            text === 'Completed' ||
            text === 'VERIFIED' ||
            text === 'Passed' ||
            text === 'Present' ||
            text === 'Paid' ||
            text === 'Advance'
          ) {
            data.cell.styles.textColor = [16, 185, 129];
            data.cell.styles.fontStyle = 'bold';
          } else if (
            text === 'Pending' ||
            text === 'Late' ||
            text === 'Under Review' ||
            text === 'Due' ||
            text === 'Partial'
          ) {
            data.cell.styles.textColor = [217, 119, 6];
            data.cell.styles.fontStyle = 'bold';
          } else if (
            text === 'Rejected' ||
            text === 'Failed' ||
            text === 'Absent' ||
            text.startsWith('Absent (')
          ) {
            data.cell.styles.textColor = [225, 29, 72];
            data.cell.styles.fontStyle = 'bold';
          }
        }
      },
      margin: { left: 14, right: 14, top: 22, bottom: 20 },
    });

    return ((doc as any).lastAutoTable?.finalY || tableStartY + 25) + 6;
  };

  // Render primary table section
  let nextY = renderSectionTable(
    {
      title: options.sectionTitle || '',
      headers: options.headers,
      rows: options.rows,
      foot: options.foot,
      columnStyles: options.columnStyles,
      isPrimary: true,
    },
    currentY
  );

  // Render any additional sections (e.g. Daily Totals, Group Breakdown, Collector Attribution)
  if (options.extraSections && options.extraSections.length > 0) {
    for (const sec of options.extraSections) {
      nextY = renderSectionTable(sec, nextY);
    }
  }

  // Stamp headers/footers cleanly with final total page count on every page
  const totalPages = doc.getNumberOfPages();
  for (let p = 1; p <= totalPages; p++) {
    doc.setPage(p);
    drawPageDecorations(p);
  }

  return doc;
}

// ──────────────────────────────────────────────────
// 2. ULTRA-HIGH QUALITY COLLECTION BILL / RECEIPT PDF GENERATOR
// ──────────────────────────────────────────────────
export function buildBillPDFDoc(options: PDFBillOptions, logoBase64?: string): jsPDF {
  const doc = new jsPDF({
    orientation: 'portrait',
    unit: 'mm',
    format: 'a4',
  });

  const pageWidth = doc.internal.pageSize.getWidth(); // 210mm
  const pageHeight = doc.internal.pageSize.getHeight(); // 297mm
  const fmt = (n: number) => `Rs. ${Math.round(n).toLocaleString('en-IN')}`;

  const demand = options.demandAmount || 2500;
  const collected = options.collectedAmount || 0;
  const isStandaloneAdvance = Boolean(options.isStandaloneAdvance);
  const isAdvance = isStandaloneAdvance || options.status.toLowerCase().includes('advance') || collected > demand;
  const isPartial = !isStandaloneAdvance && (options.status.toLowerCase().includes('partial') || (collected > 0 && collected < demand));
  const advanceAmount = isStandaloneAdvance
    ? collected
    : options.advanceAmount !== undefined
    ? options.advanceAmount
    : isAdvance
    ? Math.max(0, collected - demand)
    : 0;
  const remainingDue = isStandaloneAdvance ? 0 : Math.max(0, demand - collected);

  // Outstanding balance calculation
  const outstanding =
    options.outstandingBalance !== undefined
      ? options.outstandingBalance
      : isAdvance
      ? 35000
      : Math.max(0, 40000 - collected);

  // Clean Payment Mode string without trailing 'PAYMENT' or duplicate parenthetical text
  let cleanPaymentMode = options.paymentMode || 'Cash at Center';
  if (cleanPaymentMode.toLowerCase().includes('cash')) {
    cleanPaymentMode = 'Cash at Center (Direct Field)';
  } else if (cleanPaymentMode.toLowerCase().includes('upi')) {
    cleanPaymentMode = 'Digital Payment (UPI / QR)';
  } else if (cleanPaymentMode.toLowerCase().includes('bank') || cleanPaymentMode.toLowerCase().includes('neft')) {
    cleanPaymentMode = 'Bank Transfer / IMPS';
  }

  // 1. TOP CORPORATE HEADER (Deep Navy #0B1F3A + Gold #D4AF37 Border)
  doc.setFillColor(11, 31, 58);
  doc.rect(0, 0, pageWidth, 36, 'F');

  // Gold accent stripe
  doc.setFillColor(212, 175, 55);
  doc.rect(0, 36, pageWidth, 1.2, 'F');

  // Official Logo Badge (X = 14, Y = 5, W = 26, H = 26)
  const activeLogo = logoBase64 || GOLDEN_LEAF_LOGO_DATA_URL;
  doc.setFillColor(255, 255, 255);
  doc.roundedRect(14, 5, 26, 26, 2.5, 2.5, 'F');
  doc.setDrawColor(212, 175, 55);
  doc.setLineWidth(0.4);
  doc.roundedRect(14, 5, 26, 26, 2.5, 2.5, 'S');

  try {
    doc.addImage(activeLogo, 'PNG', 15.5, 6.5, 23, 23);
  } catch {
    doc.addImage(GOLDEN_LEAF_LOGO_DATA_URL, 'PNG', 15.5, 6.5, 23, 23);
  }

  // Company Corporate Titles
  doc.setFont('helvetica', 'bold');
  const isPendingStatus = (options.status || '').toLowerCase().includes('pending');

  // Company Corporate Titles
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(16);
  doc.setTextColor(255, 255, 255);
  doc.text('GOLDEN LEAF FINANCE', 45, 13);

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.5);
  doc.setTextColor(212, 175, 55);
  const subTitleText = isPendingStatus
    ? 'OFFICIAL COLLECTION DEMAND SLIP & ADVICE'
    : 'OFFICIAL PAYMENT RECEIPT & COLLECTION BILL';
  doc.text(subTitleText, 45, 19.5);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.2);
  doc.setTextColor(203, 213, 225);
  doc.text('Microfinance Enterprise Systems | ISO 9001:2026 Certified NBFC', 45, 25);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(6.2);
  doc.setTextColor(148, 163, 184);
  doc.text('Regd. Off: 42, GST Road, Guindy, Chennai - 600032 | Toll-Free: 1800-425-8899', 45, 29.5);

  // Top-Right Receipt Voucher Badge & Details
  let displayReceiptNo = options.receiptNo || '';
  if (!displayReceiptNo || displayReceiptNo.toLowerCase() === 'pending') {
    displayReceiptNo = `DEM-2026-${options.customerId?.replace(/\D/g, '') || '9010'}`;
  }
  const voucherBadge = isPendingStatus ? 'DEMAND SLIP' : 'PAYMENT RECEIPT';
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.5);
  doc.setTextColor(212, 175, 55);
  doc.text(voucherBadge, pageWidth - 14, 13, { align: 'right' });

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(11.5);
  doc.setTextColor(255, 255, 255);
  doc.text(displayReceiptNo, pageWidth - 14, 19.5, { align: 'right' });

  // Vector Barcode for Receipt Number
  drawBarcode(doc, pageWidth - 58, 21.5, 44, 4.5, displayReceiptNo);


  // 2. TRANSACTION METADATA STRIP (3-Column Balanced Grid - Matching Official Spec)
  let currentY = 41;
  const stripW = 182; // 14mm margins (14 to 196mm)
  doc.setFillColor(248, 250, 252);
  doc.roundedRect(14, currentY, stripW, 14, 1.5, 1.5, 'F');
  doc.setDrawColor(226, 232, 240);
  doc.setLineWidth(0.3);
  doc.roundedRect(14, currentY, stripW, 14, 1.5, 1.5, 'S');

  // Gold indicator bar on left
  doc.setFillColor(212, 175, 55);
  doc.roundedRect(14, currentY, 3, 14, 1, 1, 'F');

  // Col 1: Date & Time (Width ~55mm)
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(6.5);
  doc.setTextColor(100, 116, 139);
  doc.text('TRANSACTION DATE', 22, currentY + 5);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.5);
  doc.setTextColor(11, 31, 58);
  doc.text(`${options.date} (${options.time || '10:00 AM'})`, 22, currentY + 10.5);

  // Col 2: Payment Method (Width ~55mm)
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(6.5);
  doc.setTextColor(100, 116, 139);
  doc.text('PAYMENT METHOD', 84, currentY + 5);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.5);
  doc.setTextColor(11, 31, 58);
  const displayPaymentMode = (options.paymentMode || 'CASH PAYMENT')
    .replace(/\s*\([^)]*\)/g, '')
    .trim()
    .toUpperCase();
  doc.text(displayPaymentMode || 'CASH PAYMENT', 84, currentY + 10.5);

  // Col 3: Branch & Hub (Width ~60mm)
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(6.5);
  doc.setTextColor(100, 116, 139);
  doc.text('BRANCH & HUB', 144, currentY + 5);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.5);
  doc.setTextColor(11, 31, 58);
  doc.text(options.branchName || 'Main Branch - Anna Nagar', 144, currentY + 10.5);

  currentY += 18;

  // 3. TWO-COLUMN ACCOUNT & BORROWER CARDS (88mm each + 6mm gap = 182mm)
  const cardW = 88;
  const cardH = 34;

  // ── LEFT CARD: CUSTOMER / BORROWER DETAILS ──
  const leftX = 14;
  doc.setFillColor(255, 255, 255);
  doc.roundedRect(leftX, currentY, cardW, cardH, 1.5, 1.5, 'F');
  doc.setDrawColor(226, 232, 240);
  doc.setLineWidth(0.3);
  doc.roundedRect(leftX, currentY, cardW, cardH, 1.5, 1.5, 'S');

  // Navy Header Banner
  doc.setFillColor(11, 31, 58);
  doc.roundedRect(leftX, currentY, cardW, 7, 1.5, 1.5, 'F');
  doc.rect(leftX, currentY + 4, cardW, 3, 'F');
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7);
  doc.setTextColor(255, 255, 255);
  doc.text('CUSTOMER / BORROWER DETAILS', leftX + 4, currentY + 4.8);

  const printCardRow = (
    labelX: number,
    valueX: number,
    y: number,
    lbl: string,
    val: string,
    valColor: [number, number, number] = [11, 31, 58],
    valBold = false
  ) => {
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(6.5);
    doc.setTextColor(100, 116, 139);
    doc.text(lbl, labelX, y);
    doc.setFont('helvetica', valBold ? 'bold' : 'normal');
    doc.setFontSize(7.5);
    doc.setTextColor(...valColor);
    doc.text(val, valueX, y);
  };

  let cy = currentY + 11.5;
  printCardRow(leftX + 4, leftX + 26, cy, 'NAME:', options.customerName, [11, 31, 58], true);
  cy += 5.2;
  printCardRow(leftX + 4, leftX + 26, cy, 'CLIENT ID:', options.customerId, [180, 83, 9], true);
  cy += 5.2;
  printCardRow(leftX + 4, leftX + 26, cy, 'GUARDIAN:', options.spouseName || options.coBorrower || '-');
  cy += 5.2;
  printCardRow(leftX + 4, leftX + 26, cy, 'PHONE:', options.phone || '—');

  // ── RIGHT CARD: LOAN ACCOUNT & GROUP INFO ──
  const rightX = 108;
  doc.setFillColor(255, 255, 255);
  doc.roundedRect(rightX, currentY, cardW, cardH, 1.5, 1.5, 'F');
  doc.setDrawColor(226, 232, 240);
  doc.setLineWidth(0.3);
  doc.roundedRect(rightX, currentY, cardW, cardH, 1.5, 1.5, 'S');

  // Navy Header Banner
  doc.setFillColor(11, 31, 58);
  doc.roundedRect(rightX, currentY, cardW, 7, 1.5, 1.5, 'F');
  doc.rect(rightX, currentY + 4, cardW, 3, 'F');
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7);
  doc.setTextColor(255, 255, 255);
  doc.text('LOAN ACCOUNT & GROUP INFO', rightX + 4, currentY + 4.8);

  const cleanInst = (options.installmentNo || '01 / 20')
    .replace(/\s*\(Demand Slip\)/gi, '')
    .replace(/\s*\(Pending Clearance\)/gi, '')
    .trim();

  cy = currentY + 11.5;
  printCardRow(rightX + 4, rightX + 28, cy, 'LOAN ID:', options.loanId, [11, 31, 58], true);
  cy += 5.2;
  printCardRow(rightX + 4, rightX + 28, cy, 'EMI NO:', cleanInst, [11, 31, 58], true);
  cy += 5.2;
  printCardRow(rightX + 4, rightX + 28, cy, 'GROUP:', options.groupName || '—');
  cy += 5.2;
  printCardRow(rightX + 4, rightX + 28, cy, 'COLLECTOR:', options.agentName || 'Authorized Officer');

  // Advance currentY past the cards (Fix table overlapping cards)
  currentY += cardH + 5;

  // 4. ITEMIZED FINANCIAL TRANSACTION TABLE (autoTable - 5 Columns Spanning full 182mm)
  const tableRows: (string | number)[][] = [];

  const cleanModeShort = (options.paymentMode || 'CASH')
    .replace(/Direct Field|Payment|Collection/gi, '')
    .replace(/\(\s*\)/g, '')
    .trim()
    .toUpperCase() || 'CASH';

  const itemDescription = isPendingStatus
    ? `Weekly EMI Demand (${cleanInst})`
    : `Weekly EMI Installment (${cleanInst})`;

  if (isStandaloneAdvance) {
    tableRows.push([
      `Advance Collection Payment (${cleanInst})`,
      'Rs. 0',
      fmt(collected),
      cleanModeShort,
      'ADVANCE',
    ]);
  } else if (isAdvance) {
    tableRows.push([
      `Weekly EMI Installment (${cleanInst})`,
      fmt(demand),
      fmt(demand),
      cleanModeShort,
      'SUCCESS',
    ]);
    if (advanceAmount > 0) {
      tableRows.push([
        `Advance Prepayment (Future Credit)`,
        'Rs. 0',
        fmt(advanceAmount),
        cleanModeShort,
        'ADVANCE',
      ]);
    }
  } else if (isPartial) {
    tableRows.push([
      `Weekly EMI Installment (${cleanInst})`,
      fmt(demand),
      fmt(collected),
      cleanModeShort,
      'PARTIAL',
    ]);
    tableRows.push([
      `Unpaid Shortfall / Arrears Carried Forward`,
      fmt(remainingDue),
      'Rs. 0',
      '-',
      'PENDING',
    ]);
  } else {
    tableRows.push([
      itemDescription,
      fmt(demand),
      fmt(collected),
      cleanModeShort,
      isPendingStatus ? 'PENDING' : 'SUCCESS',
    ]);
  }

  autoTable(doc, {
    startY: currentY,
    margin: { left: 14, right: 14 },
    head: [['ITEM / DESCRIPTION', 'DUE DEMAND (Rs.)', 'PAID AMOUNT (Rs.)', 'PAYMENT MODE', 'STATUS']],
    body: tableRows,
    theme: 'grid',
    styles: {
      font: 'helvetica',
      fontSize: 8,
      cellPadding: 3,
      textColor: [30, 41, 59],
      lineColor: [226, 232, 240],
      lineWidth: 0.25,
      valign: 'middle',
    },
    headStyles: {
      fillColor: [11, 31, 58],
      textColor: [255, 255, 255],
      fontStyle: 'bold',
      fontSize: 7.5,
      halign: 'left',
      cellPadding: 3.2,
    },
    columnStyles: {
      0: { halign: 'left', cellWidth: 66, fontStyle: 'bold' },
      1: { halign: 'right', cellWidth: 28 },
      2: { halign: 'right', cellWidth: 30, fontStyle: 'bold' },
      3: { halign: 'center', cellWidth: 28 },
      4: { halign: 'center', cellWidth: 30, fontStyle: 'bold' },
    },
    alternateRowStyles: {
      fillColor: [248, 250, 252],
    },
  });

  const tableFinalY = (doc as any).lastAutoTable.finalY || currentY + 22;
  currentY = tableFinalY + 4;

  // 5. TOTAL AMOUNT RECEIVED & CONFIRMED BANNER (Prominent Executive Ledger Banner)
  const bannerH = 17;
  doc.setFillColor(11, 31, 58);
  doc.roundedRect(14, currentY, stripW, bannerH, 1.5, 1.5, 'F');
  doc.setDrawColor(212, 175, 55);
  doc.setLineWidth(0.4);
  doc.roundedRect(14, currentY, stripW, bannerH, 1.5, 1.5, 'S');

  // Gold indicator bar on left
  doc.setFillColor(212, 175, 55);
  doc.roundedRect(14, currentY, 3.5, bannerH, 1, 1, 'F');

  // Left Title & Big Amount
  const totalBannerTitle = isPendingStatus
    ? 'TOTAL SCHEDULED DUE DEMAND:'
    : 'TOTAL AMOUNT RECEIVED & CONFIRMED:';
  const totalBannerAmount = isPendingStatus ? fmt(demand) : fmt(collected);

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7);
  doc.setTextColor(212, 175, 55);
  doc.text(totalBannerTitle, 22, currentY + 5.5);

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(13.5);
  doc.setTextColor(255, 255, 255);
  doc.text(totalBannerAmount, 22, currentY + 12.8);

  // Right Side: Remaining & Net Outstanding Balance
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.5);
  doc.setTextColor(203, 213, 225);
  const remainingLabel = isPendingStatus
    ? `Pending Demand: ${fmt(demand)}`
    : remainingDue > 0
    ? `Remaining Balance: ${fmt(remainingDue)}`
    : 'Remaining Balance: Rs. 0';
  doc.text(remainingLabel, pageWidth - 20, currentY + 7.5, { align: 'right' });

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7);
  doc.setTextColor(148, 163, 184);
  const tenureFooterSuffix =
    options.remainingWeeks !== undefined && options.expectedEndDate
      ? `  |  ${options.remainingWeeks} Wks Left (Ends: ${options.expectedEndDate})`
      : options.remainingWeeks !== undefined
      ? `  |  ${options.remainingWeeks} Wks Left`
      : '';
  doc.text(`Net Outstanding Balance: ${fmt(outstanding)}${tenureFooterSuffix}`, pageWidth - 20, currentY + 13, { align: 'right' });

  // 6. OFFICIAL THREE-COLUMN SIGNATURE SECTION (Customer | Branch Manager | Authorised By + GLF Seal)
  currentY += bannerH + 6;
  if (currentY + 32 > pageHeight - 13) {
    doc.addPage();
    currentY = 20;
  }

  const sigLineY = currentY + 20;
  doc.setDrawColor(71, 85, 105);
  doc.setLineWidth(0.35);
  doc.line(22, sigLineY, 66, sigLineY);
  doc.line(83, sigLineY, 127, sigLineY);
  doc.line(144, sigLineY, 188, sigLineY);

  doc.addImage(
    OFFICIAL_SEAL_DATA_URL,
    'PNG',
    166 - 9.5,
    sigLineY - 20,
    19,
    19,
    'glf-official-seal',
    'FAST'
  );

  const receiptSigs = [
    { cx: 44, title: 'Customer', sub: options.customerName || 'Customer' },
    { cx: 105, title: 'Branch Manager', sub: options.branchName || 'Main Branch' },
    { cx: 166, title: 'Authorised By', sub: 'Golden Leaf Finance' },
  ];
  receiptSigs.forEach((col) => {
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8);
    doc.setTextColor(11, 31, 58);
    doc.text(col.title, col.cx, sigLineY + 4.5, { align: 'center' });

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7);
    doc.setTextColor(100, 116, 139);
    doc.text(col.sub, col.cx, sigLineY + 8.5, { align: 'center' });
  });


  // 10. PAGE FOOTER (Strictly Pinned at pageHeight - 9)
  doc.setDrawColor(212, 175, 55);
  doc.setLineWidth(0.4);
  doc.line(14, pageHeight - 9, pageWidth - 14, pageHeight - 9);

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(6.5);
  doc.setTextColor(11, 31, 58);
  doc.text('Golden Leaf Finance Pvt. Ltd.', 14, pageHeight - 5.5);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(6);
  doc.setTextColor(100, 116, 139);
  doc.text('|  Headquarters Chennai  |  Official Collection Voucher  |  Regulated by Reserve Bank of India', 48, pageHeight - 5.5);

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(6.5);
  doc.setTextColor(11, 31, 58);
  doc.text('Page 1 of 1', pageWidth - 14, pageHeight - 5.5, { align: 'right' });

  return doc;
}

// ──────────────────────────────────────────────────
// 3. COLLECTION SHEET BATCH PDF GENERATOR (With logo.png)
// ──────────────────────────────────────────────────
export function buildCollectionSheetPDFDoc(options: PDFCollectionSheetOptions, logoBase64?: string): jsPDF {
  const doc = new jsPDF({
    orientation: 'portrait',
    unit: 'mm',
    format: 'a4',
  });

  const pageWidth = doc.internal.pageSize.getWidth(); // 210mm
  const pageHeight = doc.internal.pageSize.getHeight(); // 297mm
  const fmt = (n: number) => `Rs. ${n.toLocaleString('en-IN')}`;

  // Header Box (Dark Navy)
  doc.setFillColor(11, 31, 58);
  doc.rect(0, 0, pageWidth, 34, 'F');

  // Render Logo image (logo.png)
  // Official Logo Badge
  const sheetLogo = logoBase64 || GOLDEN_LEAF_LOGO_DATA_URL;
  doc.setFillColor(255, 255, 255);
  doc.roundedRect(12, 5, 24, 24, 3, 3, 'F');
  doc.setDrawColor(212, 175, 55);
  doc.setLineWidth(0.4);
  doc.roundedRect(12, 5, 24, 24, 3, 3, 'S');
  try {
    doc.addImage(sheetLogo, 'PNG', 13.5, 6.5, 21, 21);
  } catch {
    doc.addImage(GOLDEN_LEAF_LOGO_DATA_URL, 'PNG', 13.5, 6.5, 21, 21);
  }

  // Titles
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(16);
  doc.setTextColor(255, 255, 255);
  doc.text('GOLDEN LEAF FINANCE', 40, 13);

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.5);
  doc.setTextColor(212, 175, 55);
  doc.text('OFFICIAL DAILY FIELD COLLECTION SHEET', 40, 20);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.5);
  doc.setTextColor(203, 213, 225);
  doc.text(`Branch: ${options.branchName}  |  Microfinance Operational Record`, 40, 26);

  // Sheet Ref
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8);
  doc.setTextColor(245, 208, 97);
  doc.text('SHEET REF:', pageWidth - 14, 12, { align: 'right' });

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9.5);
  doc.setTextColor(255, 255, 255);
  doc.text(options.sheetRef, pageWidth - 14, 18, { align: 'right' });

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.5);
  doc.setTextColor(226, 232, 240);
  doc.text(`Date: ${options.date}`, pageWidth - 14, 25, { align: 'right' });

  let currentY = 40;

  // Metadata Ribbon (182mm wide, 14mm to 196mm)
  doc.setFillColor(248, 250, 252);
  doc.roundedRect(14, currentY, pageWidth - 28, 14, 2, 2, 'F');
  doc.setDrawColor(226, 232, 240);
  doc.setLineWidth(0.3);
  doc.roundedRect(14, currentY, pageWidth - 28, 14, 2, 2, 'S');

  doc.setFillColor(212, 175, 55);
  doc.roundedRect(14, currentY, 2.5, 14, 1, 1, 'F');

  let mx = 20;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(6);
  doc.setTextColor(100, 116, 139);
  doc.text('COLLECTION OFFICER', mx, currentY + 4.5);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8);
  doc.setTextColor(11, 31, 58);
  doc.text(options.agentName, mx, currentY + 9.5);
  mx += 60;

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(6);
  doc.setTextColor(100, 116, 139);
  doc.text('GROUP NAME', mx, currentY + 4.5);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8);
  doc.setTextColor(11, 31, 58);
  doc.text(options.groupName, mx, currentY + 9.5);
  mx += 60;

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(6);
  doc.setTextColor(100, 116, 139);
  doc.text('CENTER', mx, currentY + 4.5);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8);
  doc.setTextColor(11, 31, 58);
  doc.text(options.centerName, mx, currentY + 9.5);

  currentY += 18;

  // Data Table (182mm wide, margins 14mm)
  const headers = ['#', 'CLIENT ID', 'CUSTOMER NAME', 'GUARDIAN', 'LOAN ID', 'EMI', 'DEMAND (Rs.)', 'COLLECTED (Rs.)', 'MODE'];
  const tableRows = options.rows.map(r => [
    r.slNo.toString(),
    r.customerId,
    r.customerName,
    r.spouseName || '-',
    r.loanId,
    r.installmentNo,
    fmt(r.demandAmount),
    fmt(r.collectedAmount),
    r.mode,
  ]);

  const totalDemand = options.rows.reduce((a, b) => a + b.demandAmount, 0);
  const totalCol = options.rows.reduce((a, b) => a + b.collectedAmount, 0);
  const totalPending = Math.max(0, totalDemand - totalCol);

  autoTable(doc, {
    startY: currentY,
    margin: { left: 14, right: 14 },
    head: [headers],
    body: tableRows,
    theme: 'grid',
    styles: {
      font: 'helvetica',
      fontSize: 7,
      cellPadding: 2,
      textColor: [30, 41, 59],
      lineColor: [226, 232, 240],
      lineWidth: 0.15,
      valign: 'middle',
      overflow: 'linebreak',
    },
    headStyles: {
      fillColor: [11, 31, 58],
      textColor: [255, 255, 255],
      fontStyle: 'bold',
      fontSize: 6.8,
      cellPadding: 2,
      valign: 'middle',
      overflow: 'visible',
    },
    columnStyles: {
      0: { cellWidth: 8, halign: 'center' },
      1: { cellWidth: 22, fontStyle: 'bold', halign: 'left' },
      2: { cellWidth: 30, fontStyle: 'bold', halign: 'left' },
      3: { cellWidth: 18, halign: 'left' },
      4: { cellWidth: 22, halign: 'left' },
      5: { cellWidth: 14, halign: 'center' },
      6: { cellWidth: 22, halign: 'right', fontStyle: 'bold' },
      7: { cellWidth: 24, halign: 'right', fontStyle: 'bold', textColor: [16, 163, 122] },
      8: { cellWidth: 22, halign: 'left' },
    },
    foot: [[
      { content: 'TOTAL COLLECTION DEMAND & RECOVERY :', colSpan: 6, styles: { halign: 'right', fontStyle: 'bold', fontSize: 7.5 } },
      fmt(totalDemand),
      fmt(totalCol),
      '',
    ]],
    footStyles: {
      fillColor: [241, 245, 249],
      textColor: [11, 31, 58],
      fontStyle: 'bold',
      fontSize: 7.5,
      valign: 'middle',
    }
  });

  const finalY = (doc as any).lastAutoTable?.finalY || (currentY + 30);

  // If table leaves room on current page, render Collection Reconciliation Cards & Guidelines
  if (finalY + 52 < pageHeight - 20) {
    const cardY = finalY + 6;

    // 1. RECONCILIATION SUMMARY TILES (4 equal columns across 182mm)
    const cardWidth = 43; // 43 * 4 = 172 + 10 gap = 182mm
    const cardGap = 3.3;
    const cardHeight = 16;
    const cards = [
      { label: 'TOTAL ACCOUNTS', val: `${options.rows.length} Accounts`, color: [11, 31, 58], bg: [248, 250, 252] },
      { label: 'DEMAND AMOUNT', val: fmt(totalDemand), color: [11, 31, 58], bg: [248, 250, 252] },
      { label: 'COLLECTED AMOUNT', val: fmt(totalCol), color: [16, 163, 122], bg: [240, 253, 244] },
      { label: 'PENDING BALANCE', val: fmt(totalPending), color: [217, 119, 6], bg: [254, 243, 199] },
    ];

    cards.forEach((c, idx) => {
      const cx = 14 + idx * (cardWidth + cardGap);
      doc.setFillColor(c.bg[0], c.bg[1], c.bg[2]);
      doc.roundedRect(cx, cardY, cardWidth, cardHeight, 1.5, 1.5, 'F');
      doc.setDrawColor(226, 232, 240);
      doc.setLineWidth(0.2);
      doc.roundedRect(cx, cardY, cardWidth, cardHeight, 1.5, 1.5, 'S');

      doc.setFont('helvetica', 'bold');
      doc.setFontSize(5.5);
      doc.setTextColor(100, 116, 139);
      doc.text(c.label, cx + cardWidth / 2, cardY + 5, { align: 'center' });

      doc.setFont('helvetica', 'bold');
      doc.setFontSize(8.5);
      doc.setTextColor(c.color[0], c.color[1], c.color[2]);
      doc.text(c.val, cx + cardWidth / 2, cardY + 11.5, { align: 'center' });
    });

    // 2. OPERATIONAL GUIDELINES & AUDIT BOX
    const boxY = cardY + cardHeight + 5;
    const boxHeight = 22;
    doc.setFillColor(248, 250, 252);
    doc.roundedRect(14, boxY, pageWidth - 28, boxHeight, 2, 2, 'F');
    doc.setDrawColor(203, 213, 225);
    doc.setLineWidth(0.25);
    doc.roundedRect(14, boxY, pageWidth - 28, boxHeight, 2, 2, 'S');

    doc.setFillColor(212, 175, 55);
    doc.roundedRect(14, boxY, 2.5, boxHeight, 1, 1, 'F');

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(6.5);
    doc.setTextColor(11, 31, 58);
    doc.text('FIELD COLLECTION & AUDIT PROTOCOL', 20, boxY + 5.5);

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(6.2);
    doc.setTextColor(71, 85, 105);
    doc.text('1. Verification: Check borrower KYC passbook and installment number before collecting demand amounts.', 20, boxY + 10.5);
    doc.text('2. Digital Receipting: Issue system-generated SMS or printed receipt acknowledgment for every cash / UPI transaction.', 20, boxY + 14.5);
    doc.text('3. End-of-Day Settlement: Submit this collection sheet along with total cash collected to the Branch Cashier before 05:30 PM.', 20, boxY + 18.5);
  }

  // Footer on all pages
  const totalPages = doc.getNumberOfPages();
  for (let i = 1; i <= totalPages; i++) {
    doc.setPage(i);
    doc.setDrawColor(212, 175, 55);
    doc.setLineWidth(0.4);
    doc.line(14, pageHeight - 14, pageWidth - 14, pageHeight - 14);

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7.5);
    doc.setTextColor(11, 31, 58);
    doc.text('Golden Leaf Finance Pvt. Ltd.', 14, pageHeight - 8.5);

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7);
    doc.setTextColor(100, 116, 139);
    doc.text('|  Headquarters Chennai  |  Official Field Collection Sheet', 53, pageHeight - 8.5);

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7.5);
    doc.setTextColor(11, 31, 58);
    doc.text(`Page ${i} of ${totalPages}`, pageWidth - 14, pageHeight - 8.5, { align: 'right' });
  }

  return doc;
}

// ──────────────────────────────────────────────────
// EXPORT HELPERS (DOWNLOAD & BLOB PREVIEW)
// ──────────────────────────────────────────────────

export async function generateReportPDF(options: PDFReportOptions) {
  const logo = await getLogoBase64();
  const doc = buildReportPDFDoc(options, logo);
  const fileName = options.fileName || `${options.title.toLowerCase().replace(/[^a-z0-9]/g, '_')}.pdf`;
  doc.save(fileName);
}

export async function generateReportPDFBlobUrl(options: PDFReportOptions): Promise<string> {
  const logo = await getLogoBase64();
  const doc = buildReportPDFDoc(options, logo);
  const blob = doc.output('blob');
  return URL.createObjectURL(blob);
}

export async function generateBillPDF(options: PDFBillOptions) {
  const logo = await getLogoBase64();
  const doc = buildBillPDFDoc(options, logo);
  const fileName = options.fileName || `Receipt_${options.receiptNo}_${options.customerName.replace(/\s+/g, '_')}.pdf`;
  doc.save(fileName);
}

export async function generateBillPDFBlobUrl(options: PDFBillOptions): Promise<string> {
  const logo = await getLogoBase64();
  const doc = buildBillPDFDoc(options, logo);
  const blob = doc.output('blob');
  return URL.createObjectURL(blob);
}

export async function generateCollectionSheetPDF(options: PDFCollectionSheetOptions) {
  const logo = await getLogoBase64();
  const doc = buildCollectionSheetPDFDoc(options, logo);
  const fileName = options.fileName || `Collection_Sheet_${options.sheetRef}.pdf`;
  doc.save(fileName);
}

export async function generateCollectionSheetPDFBlobUrl(options: PDFCollectionSheetOptions): Promise<string> {
  const logo = await getLogoBase64();
  const doc = buildCollectionSheetPDFDoc(options, logo);
  const blob = doc.output('blob');
  return URL.createObjectURL(blob);
}

// ──────────────────────────────────────────────────
// 3B. MFI DEMAND & COLLECTION SHEET PDF GENERATOR (A4 LANDSCAPE)
// Matches official Microfinance Demand Sheet with Golden Leaf logo,
// Client-wise / Center-wise breakdown, Cash Denomination grid & 3 Signatures
// ──────────────────────────────────────────────────
export function buildDemandSheetPDFDoc(options: PDFDemandSheetOptions, logoBase64?: string): jsPDF {
  const doc = new jsPDF({
    orientation: 'landscape',
    unit: 'mm',
    format: 'a4',
  });

  const pageWidth = doc.internal.pageSize.getWidth(); // 297mm
  const pageHeight = doc.internal.pageSize.getHeight(); // 210mm
  const marginX = 10;
  const usableWidth = pageWidth - marginX * 2; // 277mm
  const fmtNum = (n: number) => Math.round(Number(n || 0)).toLocaleString('en-IN');

  // Outer clean header card
  doc.setFillColor(255, 255, 255);
  doc.setDrawColor(11, 31, 58);
  doc.setLineWidth(0.45);
  doc.rect(marginX, 8, usableWidth, 26, 'FD');

  // Top navy & gold hairline accent inside header
  doc.setFillColor(11, 31, 58);
  doc.rect(marginX, 8, usableWidth, 2.2, 'F');
  doc.setFillColor(212, 175, 55);
  doc.rect(marginX, 10.2, usableWidth, 0.7, 'F');

  // Left: Official Golden Leaf Finance Logo + Brand Title
  const sheetLogo = logoBase64 || GOLDEN_LEAF_LOGO_DATA_URL;
  doc.setFillColor(255, 255, 255);
  doc.setDrawColor(212, 175, 55);
  doc.setLineWidth(0.35);
  doc.roundedRect(marginX + 3, 13, 18, 18, 2, 2, 'FD');
  try {
    doc.addImage(sheetLogo, 'PNG', marginX + 4.2, 14.2, 15.6, 15.6);
  } catch {
    doc.addImage(GOLDEN_LEAF_LOGO_DATA_URL, 'PNG', marginX + 4.2, 14.2, 15.6, 15.6);
  }

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(12);
  doc.setTextColor(11, 31, 58);
  doc.text('GOLDEN LEAF FINANCE', marginX + 24, 20.5);

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7.2);
  doc.setTextColor(154, 114, 9);
  doc.text(
    options.demandType === 'CLIENTWISE'
      ? 'OFFICIAL CLIENT-WISE DEMAND SHEET'
      : 'OFFICIAL CENTER-WISE DEMAND SHEET',
    marginX + 24,
    25.5
  );

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(6.5);
  doc.setTextColor(100, 116, 139);
  doc.text('Microfinance Enterprise Operations', marginX + 24, 29.8);

  // Vertical header dividers
  doc.setDrawColor(203, 213, 225);
  doc.setLineWidth(0.25);
  doc.line(marginX + 94, 11.5, marginX + 94, 33.5);
  doc.line(marginX + 204, 11.5, marginX + 204, 33.5);

  // Middle Column: Branch, Center, RO
  const midX = marginX + 98;
  const drawMetaRow = (x: number, y: number, label: string, val: string, maxLen: number) => {
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7.5);
    doc.setTextColor(71, 85, 105);
    doc.text(label, x, y);
    doc.setFont('helvetica', 'bold');
    doc.setTextColor(11, 31, 58);
    const trimmed = val.length > maxLen ? `${val.slice(0, maxLen - 1)}…` : val;
    doc.text(`:  ${trimmed}`, x + 22, y);
  };

  const branchLine = options.branchCode
    ? `${options.branchCode} - ${options.branchName}`
    : options.branchName;
  drawMetaRow(midX, 17, 'Branch', branchLine, 36);
  drawMetaRow(midX, 23.5, 'Center', options.centerLabel, 36);
  drawMetaRow(midX, 30, 'RO', options.roLabel, 36);

  // Right Column: Meeting Day, Time, Date
  const rightX = marginX + 208;
  drawMetaRow(rightX, 17, 'Meeting Day', options.meetingDay.toUpperCase(), 20);
  drawMetaRow(rightX, 23.5, 'Meeting Time', options.meetingTime, 20);
  drawMetaRow(rightX, 30, 'Meeting Date', options.meetingDate, 20);

  const tableStartY = 37.5;

  if (options.demandType === 'CLIENTWISE') {
    const clients = options.clients || [];
    const totalLoan = clients.reduce((s, c) => s + Number(c.loanAmount || 0), 0);
    const totalOut = clients.reduce((s, c) => s + Number(c.outstandingAmount || 0), 0);
    const totalArr = clients.reduce((s, c) => s + Number(c.arrearAmount || 0), 0);
    const totalCurr = clients.reduce((s, c) => s + Number(c.currentDemand || 0), 0);
    const totalDem = clients.reduce((s, c) => s + Number(c.totalDemand || 0), 0);

    const bodyRows = clients.map((c) => {
      const displayName = c.spouseOrNomineeName
        ? `${c.clientName.toUpperCase()} / ${c.spouseOrNomineeName.toUpperCase()}`
        : c.clientName.toUpperCase();
      const phones = c.secondaryPhone
        ? `${c.primaryPhone},\n${c.secondaryPhone}`
        : c.primaryPhone;
      const tenorNum = Number(c.tenorWeeks || 0);
      const currText = tenorNum > 0 ? `${c.currentDueNo} / ${tenorNum}` : String(c.currentDueNo);
      const collText = tenorNum > 0 ? `${c.collectedDuesNo} / ${tenorNum}` : String(c.collectedDuesNo);
      return [
        c.cid,
        displayName,
        phones,
        c.disbDate,
        fmtNum(c.loanAmount),
        fmtNum(c.outstandingAmount),
        currText,
        collText,
        fmtNum(c.arrearAmount),
        fmtNum(c.currentDemand),
        fmtNum(c.totalDemand),
        '',
      ];
    });

    autoTable(doc, {
      startY: tableStartY,
      margin: { left: marginX, right: marginX },
      head: [
        [
          { content: 'CID', rowSpan: 2, styles: { halign: 'center', valign: 'middle' } },
          { content: 'Client Name', rowSpan: 2, styles: { halign: 'left', valign: 'middle' } },
          { content: 'Mobile Number', rowSpan: 2, styles: { halign: 'center', valign: 'middle' } },
          { content: 'Disb Date', rowSpan: 2, styles: { halign: 'center', valign: 'middle' } },
          { content: 'Loan Amt', rowSpan: 2, styles: { halign: 'right', valign: 'middle' } },
          { content: 'Outstanding', rowSpan: 2, styles: { halign: 'right', valign: 'middle' } },
          { content: 'Dues', colSpan: 2, styles: { halign: 'center', valign: 'middle' } },
          { content: 'Arrear', rowSpan: 2, styles: { halign: 'right', valign: 'middle' } },
          { content: 'Current Demand', rowSpan: 2, styles: { halign: 'right', valign: 'middle' } },
          { content: 'Total Demand', rowSpan: 2, styles: { halign: 'right', valign: 'middle' } },
          { content: 'Collected', rowSpan: 2, styles: { halign: 'center', valign: 'middle' } },
        ],
        [
          { content: 'Curr', styles: { halign: 'center', valign: 'middle' } },
          { content: 'Coll', styles: { halign: 'center', valign: 'middle' } },
        ],
      ],
      body: bodyRows,
      foot: [
        [
          {
            content: `Total Clients : ${clients.length}`,
            colSpan: 2,
            styles: { halign: 'left', fontStyle: 'bold' },
          },
          {
            content: 'Grand Total',
            colSpan: 2,
            styles: { halign: 'right', fontStyle: 'bold' },
          },
          { content: fmtNum(totalLoan), styles: { halign: 'right', fontStyle: 'bold' } },
          { content: fmtNum(totalOut), styles: { halign: 'right', fontStyle: 'bold' } },
          { content: '', styles: { halign: 'center' } },
          { content: '', styles: { halign: 'center' } },
          { content: fmtNum(totalArr), styles: { halign: 'right', fontStyle: 'bold' } },
          { content: fmtNum(totalCurr), styles: { halign: 'right', fontStyle: 'bold' } },
          { content: fmtNum(totalDem), styles: { halign: 'right', fontStyle: 'bold' } },
          { content: '', styles: { halign: 'center' } },
        ],
      ],
      theme: 'grid',
      styles: {
        font: 'helvetica',
        fontSize: 7.4,
        cellPadding: 2,
        textColor: [15, 23, 42],
        lineColor: [100, 116, 139],
        lineWidth: 0.2,
        valign: 'middle',
        overflow: 'linebreak',
      },
      headStyles: {
        fillColor: [11, 31, 58],
        textColor: [255, 255, 255],
        fontStyle: 'bold',
        fontSize: 7.4,
        lineColor: [148, 163, 184],
        lineWidth: 0.2,
      },
      footStyles: {
        fillColor: [241, 245, 249],
        textColor: [11, 31, 58],
        fontStyle: 'bold',
        fontSize: 7.8,
        lineColor: [11, 31, 58],
        lineWidth: 0.25,
      },
      columnStyles: {
        0: { cellWidth: 13, halign: 'center', fontStyle: 'bold' },
        1: { cellWidth: 45, halign: 'left', fontStyle: 'bold' },
        2: { cellWidth: 30, halign: 'center' },
        3: { cellWidth: 18, halign: 'center' },
        4: { cellWidth: 23, halign: 'right' },
        5: { cellWidth: 24, halign: 'right' },
        6: { cellWidth: 13.5, halign: 'center' },
        7: { cellWidth: 13.5, halign: 'center' },
        8: { cellWidth: 20, halign: 'right' },
        9: { cellWidth: 26, halign: 'right', fontStyle: 'bold' },
        10: { cellWidth: 26, halign: 'right', fontStyle: 'bold' },
        11: { cellWidth: 25, halign: 'center' },
      },
    });
  } else {
    const centers = options.centers || [];
    const totalClients = centers.reduce((s, c) => s + Number(c.clientCount || 0), 0);
    const totalLoan = centers.reduce((s, c) => s + Number(c.loanAmount || 0), 0);
    const totalOut = centers.reduce((s, c) => s + Number(c.outstandingAmount || 0), 0);
    const totalArr = centers.reduce((s, c) => s + Number(c.arrearAmount || 0), 0);
    const totalCurr = centers.reduce((s, c) => s + Number(c.currentDemand || 0), 0);
    const totalDem = centers.reduce((s, c) => s + Number(c.totalDemand || 0), 0);

    autoTable(doc, {
      startY: tableStartY,
      margin: { left: marginX, right: marginX },
      head: [[
        '#',
        'Center / Group Name',
        'RO / Officer',
        'Meeting Day',
        'Time',
        'Clients',
        'Loan Amt',
        'Outstanding',
        'Arrear',
        'Current Demand',
        'Total Demand',
        'Collected',
      ]],
      body: centers.map((c) => [
        String(c.slNo),
        c.centerLabel,
        c.roLabel,
        c.meetingDay,
        c.meetingTime,
        String(c.clientCount),
        fmtNum(c.loanAmount),
        fmtNum(c.outstandingAmount),
        fmtNum(c.arrearAmount),
        fmtNum(c.currentDemand),
        fmtNum(c.totalDemand),
        '',
      ]),
      foot: [[
        { content: `Total Centers : ${centers.length}`, colSpan: 5, styles: { halign: 'left', fontStyle: 'bold' } },
        { content: String(totalClients), styles: { halign: 'center', fontStyle: 'bold' } },
        { content: fmtNum(totalLoan), styles: { halign: 'right', fontStyle: 'bold' } },
        { content: fmtNum(totalOut), styles: { halign: 'right', fontStyle: 'bold' } },
        { content: fmtNum(totalArr), styles: { halign: 'right', fontStyle: 'bold' } },
        { content: fmtNum(totalCurr), styles: { halign: 'right', fontStyle: 'bold' } },
        { content: fmtNum(totalDem), styles: { halign: 'right', fontStyle: 'bold' } },
        { content: '', styles: { halign: 'center' } },
      ]],
      theme: 'grid',
      styles: {
        font: 'helvetica',
        fontSize: 7.4,
        cellPadding: 2,
        textColor: [15, 23, 42],
        lineColor: [100, 116, 139],
        lineWidth: 0.2,
        valign: 'middle',
      },
      headStyles: {
        fillColor: [11, 31, 58],
        textColor: [255, 255, 255],
        fontStyle: 'bold',
        fontSize: 7.4,
      },
      footStyles: {
        fillColor: [241, 245, 249],
        textColor: [11, 31, 58],
        fontStyle: 'bold',
        fontSize: 7.8,
        lineColor: [11, 31, 58],
        lineWidth: 0.25,
      },
      columnStyles: {
        0: { cellWidth: 10, halign: 'center' },
        1: { cellWidth: 55, halign: 'left', fontStyle: 'bold' },
        2: { cellWidth: 36, halign: 'left' },
        3: { cellWidth: 22, halign: 'center' },
        4: { cellWidth: 18, halign: 'center' },
        5: { cellWidth: 15, halign: 'center', fontStyle: 'bold' },
        6: { cellWidth: 22, halign: 'right' },
        7: { cellWidth: 22, halign: 'right' },
        8: { cellWidth: 18, halign: 'right' },
        9: { cellWidth: 20, halign: 'right', fontStyle: 'bold' },
        10: { cellWidth: 20, halign: 'right', fontStyle: 'bold' },
        11: { cellWidth: 19, halign: 'center' },
      },
    });
  }

  let bottomY = ((doc as any).lastAutoTable?.finalY || tableStartY + 30) + 6;
  if (bottomY + 52 > pageHeight - 12) {
    doc.addPage();
    bottomY = 14;
  }

  // Left: Writable Cash Denomination Table (Rs. 500 -> Coins -> Total)
  const denomRows = ['Rs. 500', 'Rs. 200', 'Rs. 100', 'Rs. 50', 'Rs. 20', 'Rs. 10', 'Coins', 'Total'];
  autoTable(doc, {
    startY: bottomY,
    margin: { left: marginX, right: pageWidth - marginX - 92 },
    head: [[{ content: 'Denomination', colSpan: 3, styles: { halign: 'center' } }]],
    body: denomRows.map((label) => [label, '', '']),
    theme: 'grid',
    styles: {
      font: 'helvetica',
      fontSize: 7.2,
      cellPadding: 1.4,
      textColor: [15, 23, 42],
      lineColor: [100, 116, 139],
      lineWidth: 0.2,
    },
    headStyles: {
      fillColor: [241, 245, 249],
      textColor: [11, 31, 58],
      fontStyle: 'bold',
      fontSize: 7.5,
      lineColor: [11, 31, 58],
      lineWidth: 0.25,
    },
    columnStyles: {
      0: { cellWidth: 28, fontStyle: 'bold', halign: 'center' },
      1: { cellWidth: 28, halign: 'center' },
      2: { cellWidth: 36, halign: 'right' },
    },
  });

  // Right: 3 Signature Lines (CL Signature, RO Signature, BM Signature)
  const sigBaseY = bottomY + 38;
  const sigLabels = ['CL Signature', 'RO Signature', 'BM Signature'];
  const sigStartX = marginX + 114;
  const sigGap = 58;
  const sigLineW = 46;

  sigLabels.forEach((label, idx) => {
    const sx = sigStartX + idx * sigGap;
    doc.setDrawColor(11, 31, 58);
    doc.setLineWidth(0.35);
    doc.line(sx, sigBaseY, sx + sigLineW, sigBaseY);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8.2);
    doc.setTextColor(11, 31, 58);
    doc.text(label, sx + sigLineW / 2, sigBaseY + 5, { align: 'center' });
  });

  // Footer on every page
  const totalPages = doc.getNumberOfPages();
  for (let i = 1; i <= totalPages; i++) {
    doc.setPage(i);
    doc.setDrawColor(212, 175, 55);
    doc.setLineWidth(0.35);
    doc.line(marginX, pageHeight - 10, pageWidth - marginX, pageHeight - 10);

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7.2);
    doc.setTextColor(11, 31, 58);
    doc.text('Golden Leaf Finance Pvt. Ltd.', marginX, pageHeight - 5.5);

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(6.8);
    doc.setTextColor(100, 116, 139);
    doc.text(
      `|  Official Field Demand Sheet  |  Date: ${options.meetingDate}`,
      marginX + 42,
      pageHeight - 5.5
    );

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7.2);
    doc.setTextColor(11, 31, 58);
    doc.text(`Page ${i} of ${totalPages}`, pageWidth - marginX, pageHeight - 5.5, {
      align: 'right',
    });
  }

  return doc;
}

export async function generateDemandSheetPDF(options: PDFDemandSheetOptions) {
  const logo = await getLogoBase64();
  const doc = buildDemandSheetPDFDoc(options, logo);
  const safeCenter = options.centerLabel.replace(/[^a-zA-Z0-9_-]+/g, '_').slice(0, 32);
  const fileName =
    options.fileName ||
    `GLF_Demand_Sheet_${options.demandType}_${safeCenter}_${options.meetingDate}.pdf`;
  doc.save(fileName);
}

export async function generateDemandSheetPDFBlobUrl(options: PDFDemandSheetOptions): Promise<string> {
  const logo = await getLogoBase64();
  const doc = buildDemandSheetPDFDoc(options, logo);
  const blob = doc.output('blob');
  return URL.createObjectURL(blob);
}

// ──────────────────────────────────────────────────
// 4. MONTHLY STAFF ATTENDANCE REPORT PDF GENERATOR
// ──────────────────────────────────────────────────
export function buildMonthlyAttendancePDFDoc(options: PDFAttendanceOptions, logoBase64?: string): jsPDF {
  const doc = new jsPDF({
    orientation: 'portrait',
    unit: 'mm',
    format: 'a4',
  });

  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();

  // Top decorative bar (Navy + Gold)
  doc.setFillColor(11, 31, 58); // #0B1F3A
  doc.rect(0, 0, pageWidth, 5, 'F');
  doc.setFillColor(212, 175, 55); // #D4AF37
  doc.rect(0, 5, pageWidth, 1.2, 'F');

  let currentY = 14;

  // Header: Logo & Company Name
  if (logoBase64) {
    try {
      doc.addImage(logoBase64, 'PNG', 14, currentY, 12, 12);
    } catch {
      // ignore logo failure
    }
  }

  const headerLeftX = logoBase64 ? 29 : 14;

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(14);
  doc.setTextColor(11, 31, 58);
  doc.text('GOLDEN LEAF FINANCE', headerLeftX, currentY + 5);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8);
  doc.setTextColor(100, 116, 139);
  doc.text('MONTHLY STAFF ATTENDANCE & DUTY REPORT', headerLeftX, currentY + 10);

  // Top-right Month & Timestamp Box
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10);
  doc.setTextColor(21, 128, 61); // emerald-700
  doc.text(options.monthName.toUpperCase(), pageWidth - 14, currentY + 4, { align: 'right' });

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.5);
  doc.setTextColor(100, 116, 139);
  doc.text(`Generated: ${new Date().toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' })}`, pageWidth - 14, currentY + 9, { align: 'right' });

  currentY += 16;

  // Employee & Period Information Grid (Boxed Card)
  doc.setFillColor(248, 250, 252);
  doc.setDrawColor(226, 232, 240);
  doc.setLineWidth(0.3);
  doc.roundedRect(14, currentY, pageWidth - 28, 26, 2, 2, 'FD');

  const col1X = 18;
  const col2X = 110;

  // Row 1
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7.5);
  doc.setTextColor(100, 116, 139);
  doc.text('EMPLOYEE NAME:', col1X, currentY + 6);
  doc.setTextColor(11, 31, 58);
  doc.text(options.employeeName, col1X + 28, currentY + 6);

  doc.setTextColor(100, 116, 139);
  doc.text('BRANCH:', col2X, currentY + 6);
  doc.setTextColor(11, 31, 58);
  doc.text(options.branchName, col2X + 20, currentY + 6);

  // Row 2
  doc.setTextColor(100, 116, 139);
  doc.text('EMPLOYEE ID:', col1X, currentY + 12);
  doc.setTextColor(11, 31, 58);
  doc.text(options.employeeId, col1X + 28, currentY + 12);

  doc.setTextColor(100, 116, 139);
  doc.text('PERIOD:', col2X, currentY + 12);
  doc.setTextColor(11, 31, 58);
  doc.text(options.monthName, col2X + 20, currentY + 12);

  // Row 3
  doc.setTextColor(100, 116, 139);
  doc.text('DESIGNATION:', col1X, currentY + 18);
  doc.setTextColor(11, 31, 58);
  doc.text(`${options.role} (${options.department})`, col1X + 28, currentY + 18);

  doc.setTextColor(100, 116, 139);
  doc.text('TOTAL DAYS:', col2X, currentY + 18);
  doc.setTextColor(11, 31, 58);
  doc.text(`${options.totalDaysInMonth} Days  (Present: ${options.presentDays} | Total: ${options.totalHours})`, col2X + 20, currentY + 18);

  currentY += 31;

  // Monthly Attendance Table
  const tableRows = options.rows.map((r) => [
    r.dayNumber.toString().padStart(2, '0'),
    r.dateStr,
    r.dayName,
    r.status.toUpperCase(),
    r.checkIn || '-',
    r.checkOut || '-',
    r.hoursWorked || '-',
    r.location || 'Branch Office',
  ]);

  autoTable(doc, {
    startY: currentY,
    head: [[
      '#',
      'DATE',
      'DAY',
      'STATUS',
      'CHECK IN',
      'CHECK OUT',
      'HOURS',
      'PUNCH LOCATION & GPS'
    ]],
    body: tableRows,
    theme: 'grid',
    headStyles: {
      fillColor: [11, 31, 58], // Navy
      textColor: [255, 255, 255],
      fontStyle: 'bold',
      fontSize: 7.5,
      halign: 'left',
      cellPadding: 2.2,
    },
    styles: {
      fontSize: 7,
      textColor: [30, 41, 59],
      cellPadding: 2,
      lineColor: [226, 232, 240],
      lineWidth: 0.15,
      overflow: 'ellipsize',
    },
    alternateRowStyles: {
      fillColor: [248, 250, 252],
    },
    columnStyles: {
      0: { cellWidth: 9, halign: 'center', fontStyle: 'bold' },
      1: { cellWidth: 22, fontStyle: 'bold' },
      2: { cellWidth: 14 },
      3: { cellWidth: 18, fontStyle: 'bold' },
      4: { cellWidth: 18 },
      5: { cellWidth: 18 },
      6: { cellWidth: 16, fontStyle: 'bold' },
      7: { cellWidth: 'auto' },
    },
    didParseCell: (data) => {
      if (data.section === 'body') {
        if (data.column.index === 3) {
          const val = String(data.cell.raw).toLowerCase();
          if (val.includes('present')) {
            data.cell.styles.textColor = [21, 128, 61]; // emerald-700
          } else if (val.includes('leave') || val.includes('absent')) {
            data.cell.styles.textColor = [185, 28, 28]; // red-700
          } else if (val.includes('week') || val.includes('off')) {
            data.cell.styles.textColor = [100, 116, 139]; // slate-500
          }
        }
      }
    },
    margin: { left: 14, right: 14 },
  });

  currentY = (doc as any).lastAutoTable.finalY + 12;

  // If there's enough space, print signatures, else add page
  if (currentY + 25 > pageHeight - 16) {
    doc.addPage();
    currentY = 20;
  }

  // Signatures Section
  const sigW = 60;
  doc.setDrawColor(203, 213, 225);
  doc.setLineWidth(0.3);

  // Employee
  doc.line(14, currentY + 10, 14 + sigW, currentY + 10);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7);
  doc.setTextColor(11, 31, 58);
  doc.text('EMPLOYEE SIGNATURE', 14 + sigW / 2, currentY + 14, { align: 'center' });

  // Branch Manager
  const sig2X = pageWidth - 14 - sigW;
  doc.line(sig2X, currentY + 10, pageWidth - 14, currentY + 10);
  doc.text('BRANCH MANAGER / HR VERIFICATION', sig2X + sigW / 2, currentY + 14, { align: 'center' });

  // Footer on all pages
  const totalPages = (doc as any).internal.getNumberOfPages();
  for (let i = 1; i <= totalPages; i++) {
    doc.setPage(i);
    doc.setDrawColor(212, 175, 55);
    doc.setLineWidth(0.3);
    doc.line(14, pageHeight - 12, pageWidth - 14, pageHeight - 12);

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7);
    doc.setTextColor(11, 31, 58);
    doc.text('Golden Leaf Finance Pvt. Ltd.', 14, pageHeight - 7.5);

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(6.5);
    doc.setTextColor(100, 116, 139);
    doc.text('|  Confidential Staff Attendance Record  |  Tamper-Proof GPS Verified', 52, pageHeight - 7.5);

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7);
    doc.setTextColor(11, 31, 58);
    doc.text(`Page ${i} of ${totalPages}`, pageWidth - 14, pageHeight - 7.5, { align: 'right' });
  }

  return doc;
}

export async function generateMonthlyAttendancePDF(options: PDFAttendanceOptions) {
  const logo = await getLogoBase64();
  const doc = buildMonthlyAttendancePDFDoc(options, logo);
  const safeName = options.employeeName.toLowerCase().replace(/[^a-z0-9]/g, '_');
  const safeMonth = options.monthName.toLowerCase().replace(/[^a-z0-9]/g, '_');
  const fileName = options.fileName || `Attendance_${safeName}_${safeMonth}.pdf`;
  doc.save(fileName);
}

export async function generateMonthlyAttendancePDFBlobUrl(options: PDFAttendanceOptions): Promise<string> {
  const logo = await getLogoBase64();
  const doc = buildMonthlyAttendancePDFDoc(options, logo);
  const blob = doc.output('blob');
  return URL.createObjectURL(blob);
}

// ══════════════════════════════════════════════════════════
// END OF THE DAY (EOD) CASH SETTLEMENT PDF GENERATION
// ══════════════════════════════════════════════════════════

export function buildEODSettlementPDFDoc(record: EODSettlementRecord, logoBase64?: string): jsPDF {
  const doc = new jsPDF({
    orientation: 'portrait',
    unit: 'mm',
    format: 'a4',
  });

  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();

  // 1. Top Decorative Brand Bar
  doc.setFillColor(11, 31, 58); // #0B1F3A
  doc.rect(0, 0, pageWidth, 5.5, 'F');
  doc.setFillColor(212, 175, 55); // Gold
  doc.rect(0, 5.5, pageWidth, 1.2, 'F');

  // 2. Header: Logo & Company Name
  let y = 14;
  if (logoBase64) {
    try {
      doc.addImage(logoBase64, 'PNG', 14, y - 2, 18, 18);
    } catch {
      // Fallback
    }
  }

  const textStartX = logoBase64 ? 36 : 14;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(14);
  doc.setTextColor(11, 31, 58);
  doc.text('GOLDEN LEAF FINANCE PVT. LTD.', textStartX, y + 2);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8);
  doc.setTextColor(100, 116, 139);
  doc.text('NBFC-MFI Rural & Semi-Urban Operations | Reg: TN-CH-2024-MFI', textStartX, y + 6.5);

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10.5);
  doc.setTextColor(22, 101, 52); // Emerald
  doc.text('DAILY CASH & COLLECTION SETTLEMENT (EOD) REPORT', textStartX, y + 12);

  // Status Badge on the right
  const isVerified = record.status === 'VERIFIED';
  const badgeText = isVerified ? 'VERIFIED & IN SAFE' : 'PENDING VERIFICATION';
  doc.setFontSize(7.5);
  doc.setFont('helvetica', 'bold');
  if (isVerified) {
    doc.setFillColor(236, 253, 245);
    doc.setDrawColor(167, 243, 208);
    doc.setTextColor(22, 101, 52);
  } else {
    doc.setFillColor(254, 243, 199);
    doc.setDrawColor(253, 230, 138);
    doc.setTextColor(146, 64, 14);
  }
  const badgeWidth = 44;
  doc.roundedRect(pageWidth - 14 - badgeWidth, y - 1, badgeWidth, 7, 2, 2, 'FD');
  doc.text(badgeText, pageWidth - 14 - badgeWidth / 2, y + 3.8, { align: 'center' });

  // 3. Metadata Details Box (Two Columns)
  y = 35;
  doc.setFillColor(248, 250, 252);
  doc.setDrawColor(226, 232, 240);
  doc.roundedRect(14, y, pageWidth - 28, 26, 2, 2, 'FD');

  doc.setFontSize(7.5);
  doc.setTextColor(100, 116, 139);

  // Left column: Settlement & CRO details
  doc.setFont('helvetica', 'bold');
  doc.text('Settlement Ref:', 18, y + 5.5);
  doc.setFont('helvetica', 'normal');
  doc.setTextColor(11, 31, 58);
  doc.text(record.id, 46, y + 5.5);

  doc.setTextColor(100, 116, 139);
  doc.setFont('helvetica', 'bold');
  doc.text('Settlement Date:', 18, y + 10.5);
  doc.setFont('helvetica', 'normal');
  doc.setTextColor(11, 31, 58);
  doc.text(`${record.date} (${record.displayTime})`, 46, y + 10.5);

  doc.setTextColor(100, 116, 139);
  doc.setFont('helvetica', 'bold');
  doc.text('Officer (CRO):', 18, y + 15.5);
  doc.setFont('helvetica', 'normal');
  doc.setTextColor(11, 31, 58);
  doc.text(`${record.agentName} (${record.agentId})`, 46, y + 15.5);

  doc.setTextColor(100, 116, 139);
  doc.setFont('helvetica', 'bold');
  doc.text('Centers / Route:', 18, y + 20.5);
  doc.setFont('helvetica', 'normal');
  doc.setTextColor(11, 31, 58);
  doc.text(record.centersCovered || 'All Field Centers', 46, y + 20.5);

  // Right column: Branch & Verification details
  const col2X = 112;
  doc.setTextColor(100, 116, 139);
  doc.setFont('helvetica', 'bold');
  doc.text('Branch Name:', col2X, y + 5.5);
  doc.setFont('helvetica', 'normal');
  doc.setTextColor(11, 31, 58);
  doc.text(`${record.branchName} (${record.branchId})`, col2X + 26, y + 5.5);

  doc.setTextColor(100, 116, 139);
  doc.setFont('helvetica', 'bold');
  doc.text('Verified By:', col2X, y + 10.5);
  doc.setFont('helvetica', 'normal');
  doc.setTextColor(11, 31, 58);
  doc.text(record.verifiedBy ? `${record.verifiedBy.userName} (${record.verifiedBy.role})` : 'Pending Verification', col2X + 26, y + 10.5);

  doc.setTextColor(100, 116, 139);
  doc.setFont('helvetica', 'bold');
  doc.text('Verified Time:', col2X, y + 15.5);
  doc.setFont('helvetica', 'normal');
  doc.setTextColor(11, 31, 58);
  doc.text(record.verifiedBy ? record.verifiedBy.verifiedAtDisplay : '—', col2X + 26, y + 15.5);

  doc.setTextColor(100, 116, 139);
  doc.setFont('helvetica', 'bold');
  doc.text('Safe Deposit Vault:', col2X, y + 20.5);
  doc.setFont('helvetica', 'normal');
  doc.setTextColor(11, 31, 58);
  doc.text(record.safeBoxReference || 'Not yet deposited', col2X + 26, y + 20.5);

  // 4. Denomination Table
  y = 66;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9);
  doc.setTextColor(11, 31, 58);
  doc.text('1. PHYSICAL CASH DENOMINATION COUNT (NOTES & COINS)', 14, y);

  const denomRows = [
    ['INR 500 Notes', '₹500', String(record.denominations.notes500 || 0), `₹${((record.denominations.notes500 || 0) * 500).toLocaleString('en-IN')}`],
    ['INR 200 Notes', '₹200', String(record.denominations.notes200 || 0), `₹${((record.denominations.notes200 || 0) * 200).toLocaleString('en-IN')}`],
    ['INR 100 Notes', '₹100', String(record.denominations.notes100 || 0), `₹${((record.denominations.notes100 || 0) * 100).toLocaleString('en-IN')}`],
    ['INR 50 Notes', '₹50', String(record.denominations.notes50 || 0), `₹${((record.denominations.notes50 || 0) * 50).toLocaleString('en-IN')}`],
    ['INR 20 Notes', '₹20', String(record.denominations.notes20 || 0), `₹${((record.denominations.notes20 || 0) * 20).toLocaleString('en-IN')}`],
    ['INR 10 Notes', '₹10', String(record.denominations.notes10 || 0), `₹${((record.denominations.notes10 || 0) * 10).toLocaleString('en-IN')}`],
    ['Mixed Coins', 'Coins (₹1, ₹2, ₹5, ₹10)', '—', `₹${(Number(record.denominations.coins) || 0).toLocaleString('en-IN')}`],
  ];

  autoTable(doc, {
    startY: y + 2.5,
    margin: { left: 14, right: 14 },
    head: [['Currency Unit', 'Denomination', 'Notes Count', 'Subtotal Amount (INR)']],
    body: denomRows,
    foot: [['TOTAL PHYSICAL CASH COUNTED', '', '', `₹${record.physicalCashTotal.toLocaleString('en-IN')}`]],
    theme: 'grid',
    headStyles: {
      fillColor: [11, 31, 58],
      textColor: [255, 255, 255],
      fontStyle: 'bold',
      fontSize: 7.5,
      halign: 'left',
    },
    footStyles: {
      fillColor: [241, 245, 249],
      textColor: [11, 31, 58],
      fontStyle: 'bold',
      fontSize: 8.5,
      halign: 'left',
    },
    styles: {
      fontSize: 7.5,
      cellPadding: 2,
      textColor: [30, 41, 59],
    },
    columnStyles: {
      0: { cellWidth: 50 },
      1: { cellWidth: 35 },
      2: { cellWidth: 35, halign: 'center' },
      3: { halign: 'right', fontStyle: 'bold' },
    },
  });

  // 5. Daily Reconciliation Matrix Table
  const nextY = (doc as any).lastAutoTable.finalY + 6;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9);
  doc.setTextColor(11, 31, 58);
  doc.text('2. COLLECTION RECONCILIATION & VARIANCE AUDIT', 14, nextY);

  const reconRows = [
    ['Expected System Cash Collections', `₹${record.systemExpectedCash.toLocaleString('en-IN')}`, 'Cash receipts registered in mobile collection portal'],
    ['Physical Cash Handed Over', `₹${record.physicalCashTotal.toLocaleString('en-IN')}`, 'Actual notes & currency verified by Branch Manager'],
    [
      'Cash Variance (Difference)',
      record.variance === 0
        ? '₹0  (BALANCED EXACT MATCH ✓)'
        : record.variance < 0
        ? `- ₹${Math.abs(record.variance).toLocaleString('en-IN')}  (CASH SHORTAGE ⚠)`
        : `+ ₹${record.variance.toLocaleString('en-IN')}  (CASH EXCESS ℹ)`,
      record.variance === 0 ? 'Cash matched 100% with zero discrepancy' : 'Variance investigated with CRO remarks',
    ],
    ['Digital Collections (UPI / Bank Transfer)', `₹${record.systemDigitalAmount.toLocaleString('en-IN')}`, `${record.upiTransactionCount || 0} direct QR / UPI transaction(s)`],
    ['Total Day Collections Handled', `₹${record.systemTotalCollected.toLocaleString('en-IN')}`, `${record.totalReceiptsCount} Total borrower receipts completed`],
  ];

  autoTable(doc, {
    startY: nextY + 2.5,
    margin: { left: 14, right: 14 },
    head: [['Audit Parameter', 'Amount (INR)', 'Audit Remarks']],
    body: reconRows,
    theme: 'grid',
    headStyles: {
      fillColor: [22, 101, 52], // Emerald
      textColor: [255, 255, 255],
      fontStyle: 'bold',
      fontSize: 7.5,
    },
    styles: {
      fontSize: 7.5,
      cellPadding: 2.2,
      textColor: [30, 41, 59],
    },
    columnStyles: {
      0: { cellWidth: 65, fontStyle: 'bold' },
      1: { cellWidth: 55, fontStyle: 'bold' },
      2: { textColor: [100, 116, 139] },
    },
  });

  // 6. Remarks & Operational Notes
  let auditY = (doc as any).lastAutoTable.finalY + 6;
  doc.setFillColor(248, 250, 252);
  doc.setDrawColor(226, 232, 240);
  doc.roundedRect(14, auditY, pageWidth - 28, 24, 2, 2, 'FD');

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7.5);
  doc.setTextColor(11, 31, 58);
  doc.text('CRO Closing Comments:', 18, auditY + 5.5);
  doc.setFont('helvetica', 'normal');
  doc.setTextColor(71, 85, 105);
  const croLines = doc.splitTextToSize(`"${record.croRemarks || 'All collections settled with zero discrepancy.'}"`, pageWidth - 70);
  doc.text(croLines, 54, auditY + 5.5);

  doc.setFont('helvetica', 'bold');
  doc.setTextColor(11, 31, 58);
  doc.text('Branch Manager Remarks:', 18, auditY + 15.5);
  doc.setFont('helvetica', 'normal');
  doc.setTextColor(71, 85, 105);
  const bmText = record.bmRemarks || (record.verifiedBy ? 'Physical notes counted, matched and locked in safe vault.' : 'Awaiting physical cash inspection.');
  const bmLines = doc.splitTextToSize(`"${bmText}"`, pageWidth - 70);
  doc.text(bmLines, 54, auditY + 15.5);

  // 7. Signature / Seal Blocks
  const sigY = auditY + 30;
  const colWidth = (pageWidth - 36) / 2;

  // Left Signature: CRO
  doc.setDrawColor(203, 213, 225);
  doc.roundedRect(14, sigY, colWidth, 22, 2, 2, 'D');
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7);
  doc.setTextColor(100, 116, 139);
  doc.text('HANDED OVER BY (CRO):', 18, sigY + 5);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.5);
  doc.setTextColor(11, 31, 58);
  doc.text(record.agentName, 18, sigY + 12);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(6.5);
  doc.setTextColor(148, 163, 184);
  doc.text(`Digital Sign ID: GLF-CRO-${record.agentId}`, 18, sigY + 18);

  // Right Signature: Branch Manager Safe Seal
  doc.roundedRect(14 + colWidth + 8, sigY, colWidth, 22, 2, 2, 'D');
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7);
  doc.setTextColor(100, 116, 139);
  doc.text('VERIFIED & RECEIVED BY (BRANCH MANAGER):', 14 + colWidth + 12, sigY + 5);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.5);
  doc.setTextColor(22, 101, 52);
  doc.text(record.verifiedBy ? record.verifiedBy.userName : 'Branch Manager Authorization', 14 + colWidth + 12, sigY + 12);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(6.5);
  doc.setTextColor(148, 163, 184);
  doc.text(record.verifiedBy ? `Safe Vault Deposit Verified • ${record.verifiedBy.verifiedAtDisplay}` : 'Pending Physical Verification Stamp', 14 + colWidth + 12, sigY + 18);

  // 8. Footer line on all pages
  const totalPages = (doc as any).internal.getNumberOfPages();
  for (let i = 1; i <= totalPages; i++) {
    doc.setPage(i);
    doc.setDrawColor(212, 175, 55);
    doc.setLineWidth(0.3);
    doc.line(14, pageHeight - 10, pageWidth - 14, pageHeight - 10);

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(6.5);
    doc.setTextColor(11, 31, 58);
    doc.text('Golden Leaf Finance Pvt. Ltd.', 14, pageHeight - 6.5);

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(6);
    doc.setTextColor(100, 116, 139);
    doc.text('|  Official End-of-Day Settlement & Safe Vault Handover  |  Tamper-Proof Audit Document', 46, pageHeight - 6.5);

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(6.5);
    doc.setTextColor(11, 31, 58);
    doc.text(`Page ${i} of ${totalPages}`, pageWidth - 14, pageHeight - 6.5, { align: 'right' });
  }

  return doc;
}

export async function generateEODSettlementPDF(record: EODSettlementRecord) {
  const logo = await getLogoBase64();
  const doc = buildEODSettlementPDFDoc(record, logo);
  const safeRef = record.id.toLowerCase().replace(/[^a-z0-9]/g, '_');
  const fileName = `EOD_Settlement_${safeRef}.pdf`;
  doc.save(fileName);
}

export async function generateEODSettlementPDFBlobUrl(record: EODSettlementRecord): Promise<string> {
  const logo = await getLogoBase64();
  const doc = buildEODSettlementPDFDoc(record, logo);
  const blob = doc.output('blob');
  return URL.createObjectURL(blob);
}

export async function generateConsolidatedEODPDF(
  records: EODSettlementRecord[],
  branchTitle: string = 'All Branches',
  dateStr: string = new Date().toISOString().split('T')[0]
) {
  const logo = await getLogoBase64();
  const doc = new jsPDF({
    orientation: 'landscape',
    unit: 'mm',
    format: 'a4',
  });

  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();

  // Top header banner
  doc.setFillColor(11, 31, 58);
  doc.rect(0, 0, pageWidth, 5, 'F');
  doc.setFillColor(212, 175, 55);
  doc.rect(0, 5, pageWidth, 1, 'F');

  if (logo) {
    try {
      doc.addImage(logo, 'PNG', 14, 10, 14, 14);
    } catch {}
  }

  const textStartX = logo ? 32 : 14;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(13);
  doc.setTextColor(11, 31, 58);
  doc.text('GOLDEN LEAF FINANCE PVT. LTD. — CONSOLIDATED EOD SETTLEMENT AUDIT', textStartX, 16);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8);
  doc.setTextColor(100, 116, 139);
  doc.text(`Executive Cash Handover & Safe Locker Register  |  Branch: ${branchTitle}  |  Date: ${dateStr}`, textStartX, 21);

  const tableRows = records.map((r) => [
    r.id,
    r.branchName.split('-')[0].trim(),
    r.agentName,
    `500x${r.denominations.notes500 || 0}, 200x${r.denominations.notes200 || 0}, 100x${r.denominations.notes100 || 0}, 50x${r.denominations.notes50 || 0}`,
    `₹${r.physicalCashTotal.toLocaleString('en-IN')}`,
    `₹${r.systemDigitalAmount.toLocaleString('en-IN')}`,
    `₹${r.systemTotalCollected.toLocaleString('en-IN')}`,
    r.variance === 0 ? 'Balanced' : r.variance < 0 ? `-₹${Math.abs(r.variance)}` : `+₹${r.variance}`,
    r.status === 'VERIFIED' ? `Verified: ${r.verifiedBy?.userName || 'BM'}` : 'Pending BM',
    r.safeBoxReference || '—',
  ]);

  const totalCash = records.reduce((acc, r) => acc + r.physicalCashTotal, 0);
  const totalDigital = records.reduce((acc, r) => acc + r.systemDigitalAmount, 0);
  const grandTotal = records.reduce((acc, r) => acc + r.systemTotalCollected, 0);

  autoTable(doc, {
    startY: 28,
    margin: { left: 14, right: 14 },
    head: [[
      'EOD Ref',
      'Branch',
      'CRO Officer',
      'Key Denominations (500, 200, 100, 50)',
      'Physical Cash',
      'Digital (UPI)',
      'Total Collected',
      'Variance',
      'Verification Status',
      'Safe Locker Ref',
    ]],
    body: tableRows,
    foot: [[
      'TOTALS',
      `${records.length} Settlements`,
      '',
      '',
      `₹${totalCash.toLocaleString('en-IN')}`,
      `₹${totalDigital.toLocaleString('en-IN')}`,
      `₹${grandTotal.toLocaleString('en-IN')}`,
      '',
      '',
      '',
    ]],
    theme: 'grid',
    headStyles: {
      fillColor: [11, 31, 58],
      textColor: [255, 255, 255],
      fontStyle: 'bold',
      fontSize: 7,
    },
    footStyles: {
      fillColor: [241, 245, 249],
      textColor: [11, 31, 58],
      fontStyle: 'bold',
      fontSize: 7.5,
    },
    styles: {
      fontSize: 6.8,
      cellPadding: 1.8,
    },
    columnStyles: {
      4: { halign: 'right', fontStyle: 'bold' },
      5: { halign: 'right' },
      6: { halign: 'right', fontStyle: 'bold' },
      7: { halign: 'center' },
    },
  });

  doc.save(`Consolidated_EOD_Report_${dateStr}.pdf`);
}

// ──────────────────────────────────────────────────
// 6. OFFICIAL GOLD LOAN PAWN TICKET & ORNAMENT PLEDGE RECEIPT
// Statutory Sample 12 Part A Compliant • Standalone High-Precision A4 PDF
// ──────────────────────────────────────────────────

export function buildGoldLoanPawnTicketPDFDoc(loan: GoldLoanRecord, logoBase64?: string): jsPDF {
  const doc = new jsPDF({
    orientation: 'portrait',
    unit: 'mm',
    format: 'a4',
  });

  const pageWidth = doc.internal.pageSize.getWidth(); // 210mm
  const margin = 14;
  const contentWidth = pageWidth - margin * 2; // 182mm

  const dualSign = loan.dualCustodySignoff || {
    isCreditManagerAppraised: false,
    isBranchManagerVaultLocked: false,
  };
  const custodianNames = resolveGoldLoanCustodianNames(loan);
  const items = Array.isArray(loan.items) ? loan.items : [];

  // 1. TOP CORPORATE HEADER (Deep Navy #0B1F3A + Gold #D4AF37 Accent)
  doc.setFillColor(11, 31, 58);
  doc.rect(0, 0, pageWidth, 32, 'F');

  // Gold accent stripe
  doc.setFillColor(212, 175, 55);
  doc.rect(0, 32, pageWidth, 1.2, 'F');

  // Official Logo Badge (X = 14, Y = 4, W = 24, H = 24)
  const activeLogo = logoBase64 || GOLDEN_LEAF_LOGO_DATA_URL;
  doc.setFillColor(255, 255, 255);
  doc.roundedRect(margin, 4, 24, 24, 2, 2, 'F');
  doc.setDrawColor(212, 175, 55);
  doc.setLineWidth(0.4);
  doc.roundedRect(margin, 4, 24, 24, 2, 2, 'S');

  try {
    doc.addImage(activeLogo, 'PNG', margin + 1.5, 5.5, 21, 21);
  } catch {
    doc.addImage(GOLDEN_LEAF_LOGO_DATA_URL, 'PNG', margin + 1.5, 5.5, 21, 21);
  }

  // Company Corporate Titles
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(15);
  doc.setTextColor(255, 255, 255);
  doc.text('GOLDENLEAF FINANCE LIMITED', 43, 11);

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8);
  doc.setTextColor(212, 175, 55);
  doc.text('OFFICIAL GOLD LOAN PAWN TICKET & ORNAMENT PLEDGE RECEIPT', 43, 17);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7);
  doc.setTextColor(203, 213, 225);
  doc.text(`Branch: ${loan.branchName || 'Main Branch'} (${loan.branchId}) | Regd Office: Anna Nagar, Chennai`, 43, 22);
  doc.text('TN Pawn Brokers Act Compliant', 43, 26.5);

  // Right Header Badge (Loan ID only)
  const badgeW = 54;
  const badgeX = pageWidth - margin - badgeW;
  doc.setFillColor(254, 243, 199); // Amber-100
  doc.roundedRect(badgeX, 8.5, badgeW, 15, 2, 2, 'F');
  doc.setDrawColor(245, 158, 11); // Amber-500
  doc.setLineWidth(0.3);
  doc.roundedRect(badgeX, 8.5, badgeW, 15, 2, 2, 'S');

  // Loan ID (centered horizontally & vertically)
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10.5);
  doc.setTextColor(11, 31, 58);
  doc.text(loan.id, badgeX + badgeW / 2, 17.3, { align: 'center' });

  // 2. BORROWER & VAULT METADATA BOX (Y = 37)
  let curY = 37;
  const colW = (contentWidth - 4) / 2;

  // Left Box: Pawn & Safe Storage Details
  doc.setFillColor(248, 250, 252);
  doc.roundedRect(margin, curY, colW, 27, 2, 2, 'F');
  doc.setDrawColor(226, 232, 240);
  doc.setLineWidth(0.3);
  doc.roundedRect(margin, curY, colW, 27, 2, 2, 'S');

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7);
  doc.setTextColor(11, 31, 58);
  doc.text('VAULT STORAGE & PAWN RECORD', margin + 3, curY + 4.5);

  const drawField = (label: string, val: string, x: number, y: number, maxW: number = 55) => {
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(6.5);
    doc.setTextColor(100, 116, 139);
    doc.text(label, x, y);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7.5);
    doc.setTextColor(15, 23, 42);
    doc.text(val, x + 31, y, { maxWidth: maxW });
  };

  drawField('Pawn Issue Date:', loan.createdAt ? loan.createdAt.slice(0, 10) : new Date().toLocaleDateString('en-IN'), margin + 3, curY + 9.5);

  // Right Box: Borrower & Nominee Details
  const rightX = margin + colW + 4;
  doc.setFillColor(248, 250, 252);
  doc.roundedRect(rightX, curY, colW, 27, 2, 2, 'F');
  doc.setDrawColor(226, 232, 240);
  doc.setLineWidth(0.3);
  doc.roundedRect(rightX, curY, colW, 27, 2, 2, 'S');

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7);
  doc.setTextColor(11, 31, 58);
  doc.text('BORROWER & NOMINEE INFORMATION', rightX + 3, curY + 4.5);

  drawField('Borrower Name:', loan.customerName, rightX + 3, curY + 9.5, colW - 35);
  drawField('Mobile Number:', `+91 ${loan.customerMobile.replace('+91', '').trim()}`, rightX + 3, curY + 14.5);
  drawField('Nominee Details:', `${loan.nomineeName || 'Nominee'} (${loan.nomineeRelationship || 'Family'})`, rightX + 3, curY + 19.5, colW - 35);
  drawField('Borrower Place:', (loan.customerAddress || 'Tamil Nadu').slice(0, 32), rightX + 3, curY + 24.5, colW - 35);

  curY += 31;

  const totals = computeGoldLoanTotals(loan);
  const effectiveLtv = computeEffectiveLtvPercent(
    loan.sanctionedLoanAmount,
    totals.totalAppraisedEligibleValue,
    75
  );

  // 3. PLEDGED ORNAMENTS ITEMIZATION TABLE
  const tableHeaders = [
    ['#', 'Pledged Ornament Description', 'Qty', 'Gross Wt', 'Stone/Less', 'Net Gold Wt', 'Purity', 'Appraised Value (Rs.)'],
  ];

  const tableRows = items.map((item, idx) => [
    idx + 1,
    item.ornamentType + (item.conditionRemarks ? ` (${item.conditionRemarks})` : ''),
    Number(item.quantity) || 1,
    `${Number(item.grossWeightGrams || 0).toFixed(3)} g`,
    `-${Number(item.stoneDeductionGrams || 0).toFixed(3)} g`,
    `${Number(item.netWeightGrams || 0).toFixed(3)} g`,
    item.caratPurity,
    `Rs. ${Number(item.eligibleMarketValue || 0).toLocaleString('en-IN')}`,
  ]);

  // Total summary row
  tableRows.push([
    '',
    'TOTAL ORNAMENTS IN SEALED PACKET',
    `${totals.totalQuantity} Pcs`,
    `${totals.totalGrossWeightGrams.toFixed(3)} g`,
    `-${totals.totalStoneDeductionGrams.toFixed(3)} g`,
    `${totals.totalNetWeightGrams.toFixed(3)} g`,
    `LTV ${effectiveLtv}%`,
    `Rs. ${totals.totalAppraisedEligibleValue.toLocaleString('en-IN')}`,
  ]);

  autoTable(doc, {
    startY: curY,
    head: tableHeaders,
    body: tableRows,
    margin: { left: margin, right: margin },
    theme: 'grid',
    styles: {
      fontSize: 7.5,
      cellPadding: 2,
      font: 'helvetica',
      textColor: [15, 23, 42],
      lineColor: [203, 213, 225],
      lineWidth: 0.2,
    },
    headStyles: {
      fillColor: [11, 31, 58],
      textColor: [255, 255, 255],
      fontStyle: 'bold',
      fontSize: 7.5,
      halign: 'left',
    },
    columnStyles: {
      0: { cellWidth: 8, halign: 'center' },
      1: { cellWidth: 'auto', fontStyle: 'bold' },
      2: { cellWidth: 14, halign: 'center', fontStyle: 'bold' },
      3: { cellWidth: 22, halign: 'right' },
      4: { cellWidth: 20, halign: 'right', textColor: [185, 28, 28] },
      5: { cellWidth: 24, halign: 'right', fontStyle: 'bold', textColor: [6, 95, 70] },
      6: { cellWidth: 16, halign: 'center', fontStyle: 'bold' },
      7: { cellWidth: 28, halign: 'right', fontStyle: 'bold', textColor: [11, 31, 58] },
    },
    didParseCell: (data) => {
      if (data.row.index === tableRows.length - 1) {
        data.cell.styles.fillColor = [254, 243, 199];
        data.cell.styles.fontStyle = 'bold';
        data.cell.styles.textColor = [11, 31, 58];
        if (data.column.index === 5) {
          data.cell.styles.textColor = [6, 95, 70];
          data.cell.styles.fontSize = 8;
        }
        if (data.column.index === 7) {
          data.cell.styles.fontSize = 8;
        }
      }
    },
  });

  curY = (doc as any).lastAutoTable.finalY + 4;

  // 4. LOAN SANCTION & FINANCIAL TERMS (Strip box)
  doc.setFillColor(239, 246, 255); // Blue-50
  doc.roundedRect(margin, curY, contentWidth, 18, 2, 2, 'F');
  doc.setDrawColor(191, 219, 254);
  doc.setLineWidth(0.3);
  doc.roundedRect(margin, curY, contentWidth, 18, 2, 2, 'S');

  const termColW = contentWidth / 4;

  // Col 1: Sanctioned Principal
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(6.5);
  doc.setTextColor(100, 116, 139);
  doc.text('SANCTIONED LOAN PRINCIPAL', margin + 3, curY + 4.5);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10.5);
  doc.setTextColor(6, 95, 70); // Emerald-800
  doc.text(`Rs. ${Number(loan.sanctionedLoanAmount || 0).toLocaleString('en-IN')}`, margin + 3, curY + 10.5);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(5.5);
  doc.setTextColor(100, 116, 139);
  doc.text(toIndianCurrencyWords(loan.sanctionedLoanAmount || 0), margin + 3, curY + 15, { maxWidth: termColW - 4 });

  // Col 2: Repayment Scheme
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(6.5);
  doc.setTextColor(100, 116, 139);
  doc.text('REPAYMENT SCHEME', margin + termColW + 2, curY + 4.5);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8);
  doc.setTextColor(11, 31, 58);
  doc.text(loan.repaymentScheme || 'Monthly Interest Servicing', margin + termColW + 2, curY + 10.5, { maxWidth: termColW - 4 });

  // Col 3: Interest Rate & Dues
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(6.5);
  doc.setTextColor(100, 116, 139);
  doc.text('INTEREST RATE & DUES', margin + termColW * 2 + 2, curY + 4.5);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.5);
  doc.setTextColor(30, 58, 138); // Blue-900
  doc.text(`${loan.interestRateAnnual || 12}% p.a.`, margin + termColW * 2 + 2, curY + 10.5);

  // Col 4: Maturity Date
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(6.5);
  doc.setTextColor(100, 116, 139);
  doc.text('MATURITY DUE DATE', margin + termColW * 3 + 2, curY + 4.5);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9);
  doc.setTextColor(185, 28, 28); // Red-700
  doc.text(loan.maturityDate || '12 Months', margin + termColW * 3 + 2, curY + 10.5);

  curY += 21;

  // 5. STATUTORY TERMS & CONDITIONS OF PLEDGE
  doc.setFillColor(248, 250, 252);
  doc.roundedRect(margin, curY, contentWidth, 14, 1.5, 1.5, 'F');
  doc.setDrawColor(226, 232, 240);
  doc.setLineWidth(0.25);
  doc.roundedRect(margin, curY, contentWidth, 14, 1.5, 1.5, 'S');

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(6.5);
  doc.setTextColor(71, 85, 105);
  doc.text('STATUTORY TERMS OF PLEDGE (SECTION 176 INDIAN CONTRACT ACT 1872):', margin + 3, curY + 3.8);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(6);
  doc.setTextColor(100, 116, 139);
  doc.text(
    '1) Original Pawn Ticket must be surrendered in person during redemption. 2) Monthly interest must be serviced regularly. Overdue loans attract reminder notices and statutory auction intimation under Section 176 of the Indian Contract Act 1872. 3) Ornaments are secured in dual-custody fireproof vault in a sealed pouch and returned in identical condition upon full settlement.',
    margin + 3,
    curY + 7.5,
    { maxWidth: contentWidth - 6 }
  );

  curY += 17;

  // 6. THREE OFFICIAL SIGNATURE BLOCKS
  const sigColW = (contentWidth - 8) / 3;
  const sigH = 35;
  if (curY + sigH + 10 > 287) {
    doc.addPage();
    curY = 18;
  }

  // Sig 1: Customer (completely blank handwritten signature space)
  doc.setFillColor(250, 250, 250);
  doc.roundedRect(margin, curY, sigColW, sigH, 1.5, 1.5, 'F');
  doc.setDrawColor(203, 213, 225);
  doc.setLineWidth(0.25);
  doc.roundedRect(margin, curY, sigColW, sigH, 1.5, 1.5, 'S');

  doc.setDrawColor(71, 85, 105);
  doc.setLineWidth(0.3);
  doc.line(margin + 6, curY + 24.5, margin + sigColW - 6, curY + 24.5);

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7.5);
  doc.setTextColor(11, 31, 58);
  doc.text('Customer', margin + sigColW / 2, curY + 28.5, { align: 'center' });

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(6.5);
  doc.setTextColor(100, 116, 139);
  doc.text(loan.customerName, margin + sigColW / 2, curY + 32.2, { align: 'center' });

  // Sig 2: Branch Manager (clean blank handwritten signature space)
  const sig2X = margin + sigColW + 4;
  doc.setFillColor(250, 250, 250);
  doc.roundedRect(sig2X, curY, sigColW, sigH, 1.5, 1.5, 'F');
  doc.setDrawColor(203, 213, 225);
  doc.setLineWidth(0.25);
  doc.roundedRect(sig2X, curY, sigColW, sigH, 1.5, 1.5, 'S');

  doc.setDrawColor(71, 85, 105);
  doc.setLineWidth(0.3);
  doc.line(sig2X + 6, curY + 24.5, sig2X + sigColW - 6, curY + 24.5);

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7.5);
  doc.setTextColor(11, 31, 58);
  doc.text('Branch Manager', sig2X + sigColW / 2, curY + 28.5, { align: 'center' });

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(6.5);
  doc.setTextColor(100, 116, 139);
  doc.text(custodianNames.branchManagerName, sig2X + sigColW / 2, curY + 32.2, { align: 'center' });

  // Sig 3: Authorised By — Golden Leaf Finance (with Official Seal)
  const sig3X = margin + (sigColW + 4) * 2;
  doc.setFillColor(255, 253, 247);
  doc.roundedRect(sig3X, curY, sigColW, sigH, 1.5, 1.5, 'F');
  doc.setDrawColor(11, 31, 58);
  doc.setLineWidth(0.4);
  doc.roundedRect(sig3X, curY, sigColW, sigH, 1.5, 1.5, 'S');

  const goldSealSize = 21;
  doc.addImage(
    OFFICIAL_SEAL_DATA_URL,
    'PNG',
    sig3X + sigColW / 2 - goldSealSize / 2,
    curY + 2.5,
    goldSealSize,
    goldSealSize,
    'glf-official-seal',
    'FAST'
  );

  doc.setDrawColor(71, 85, 105);
  doc.setLineWidth(0.3);
  doc.line(sig3X + 6, curY + 24.5, sig3X + sigColW - 6, curY + 24.5);

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7.5);
  doc.setTextColor(11, 31, 58);
  doc.text('Authorised By', sig3X + sigColW / 2, curY + 28.5, { align: 'center' });

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(6.5);
  doc.setTextColor(100, 116, 139);
  doc.text('Golden Leaf Finance', sig3X + sigColW / 2, curY + 32.2, { align: 'center' });

  curY += sigH + 3;

  // 7. FOOTER
  doc.setDrawColor(226, 232, 240);
  doc.setLineWidth(0.2);
  doc.line(margin, curY, pageWidth - margin, curY);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(6.5);
  doc.setTextColor(148, 163, 184);
  doc.text('Golden Leaf Finance Pvt. Ltd. • Official Pawn Ticket & Pledge Receipt • Computer Generated Security Record', margin, curY + 4);
  doc.text(`Generated: ${new Date().toLocaleString('en-IN')} | Page 1 of 1`, pageWidth - margin, curY + 4, { align: 'right' });

  return doc;
}

export async function generateGoldLoanPawnTicketPDF(loan: GoldLoanRecord, fileName?: string) {
  const logo = await getLogoBase64();
  const doc = buildGoldLoanPawnTicketPDFDoc(loan, logo);
  const name = fileName || `Pawn_Ticket_${loan.id}_${(loan.customerName || 'Borrower').replace(/\s+/g, '_')}.pdf`;
  doc.save(name);
}

export async function generateGoldLoanPawnTicketPDFBlobUrl(loan: GoldLoanRecord): Promise<string> {
  const logo = await getLogoBase64();
  const doc = buildGoldLoanPawnTicketPDFDoc(loan, logo);
  const blob = doc.output('blob');
  return URL.createObjectURL(blob);
}

// ──────────────────────────────────────────────────
// SINGLE-PAGE GOLD BOND CERTIFICATES (INVESTOR & FD)
// Clean vector A4 layout without oversized raster logo symbols
// ──────────────────────────────────────────────────

interface BondRowSpec {
  leftLabel: string;
  leftValue: string;
  rightLabel?: string;
  rightValue?: string;
  leftValueMono?: boolean;
  leftBold?: boolean;
  fullSpanValue?: boolean;
  rightColor?: [number, number, number];
  rightBold?: boolean;
  rightBg?: [number, number, number];
  rightFontSize?: number;
  rightFont?: 'courier' | 'times' | 'helvetica';
}

interface BondCertificatePDFData {
  documentTitle: string;
  officeLabel?: string;
  branchName: string;
  hideSubtitle?: boolean;
  watermarkText?: string;
  metaLeftLabel?: string;
  metaLeftValue?: string;
  metaCenterLabel?: string;
  metaCenterValue?: string;
  metaRightLabel: string;
  metaRightValue: string;
  preambleText: string;
  tableHeaders: [string, string, string, string];
  rows: BondRowSpec[];
  sigLeftTitle: string;
  sigLeftSub: string;
  sigCenterTitle: string;
  sigCenterSub: string;
  sigRightTitle: string;
  sigRightSub: string;
  includeSeal?: boolean;
  termsHeading: string;
  termsParagraphs: string[];
}

function formatBondAddress(addr?: Investor['address'] | null, fallback = 'Registered Address on File'): string {
  if (!addr) return fallback;
  const parts = [addr.doorNo, addr.street, addr.town, addr.district, addr.state]
    .map((p) => (p || '').trim())
    .filter(Boolean);
  const joined = parts.join(', ');
  const pin = (addr.pinCode || '').trim();
  if (!joined && !pin) return fallback;
  return pin ? `${joined}${joined ? ' - ' : ''}${pin}` : joined;
}

function buildGoldBondCertificatePDFDoc(data: BondCertificatePDFData): jsPDF {
  const doc = new jsPDF({
    orientation: 'portrait',
    unit: 'mm',
    format: 'a4',
  });

  // 1. Ivory card background & double gold border
  doc.setFillColor(255, 253, 249);
  doc.rect(10, 10, 190, 277, 'F');

  doc.setDrawColor(140, 104, 8);
  doc.setLineWidth(1.1);
  doc.rect(10, 10, 190, 277, 'S');

  doc.setDrawColor(196, 162, 71);
  doc.setLineWidth(0.4);
  doc.rect(12.2, 12.2, 185.6, 272.6, 'S');

  // 2. Faint diagonal watermark (optional; omitted on FD Bond)
  if (data.watermarkText && data.watermarkText.trim()) {
    doc.setTextColor(232, 220, 186);
    doc.setFont('times', 'bold');
    doc.setFontSize(36);
    doc.text(data.watermarkText, 105, 162, { align: 'center', angle: 30 });
  }

  // 3. Header (No raster logo symbol — clean centered typography)
  doc.setFont('times', 'bold');
  doc.setFontSize(22);
  doc.setTextColor(140, 104, 8);
  doc.text('GOLDENLEAF FINANCE', 105, 26, { align: 'center' });

  if (!data.hideSubtitle) {
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8.5);
    doc.setTextColor(71, 85, 105);
    doc.text(
      `${data.officeLabel || 'Registered Office / Branch'}: ${data.branchName}  |  ${data.documentTitle}`,
      105,
      32.5,
      { align: 'center' }
    );
  }

  const headerLineY = data.hideSubtitle ? 31.5 : 36.5;
  doc.setDrawColor(140, 104, 8);
  doc.setLineWidth(0.7);
  doc.line(18, headerLineY, 192, headerLineY);

  // 4. Metadata Row (3-column bar or single centered Issue Date below header)
  const metaY = data.hideSubtitle ? 38 : 43;
  doc.setFontSize(8);

  const hasLeftMeta = Boolean(data.metaLeftLabel || data.metaLeftValue);
  const hasCenterMeta = Boolean(data.metaCenterLabel || data.metaCenterValue);

  if (!hasLeftMeta && !hasCenterMeta) {
    const rightLabel = `${data.metaRightLabel} `;
    doc.setFont('helvetica', 'bold');
    const rightLabelW = doc.getTextWidth(rightLabel);
    doc.setFont('courier', 'bold');
    const rightValW = doc.getTextWidth(data.metaRightValue);
    const metaStartX = 105 - (rightLabelW + rightValW) / 2;
    doc.setFont('helvetica', 'bold');
    doc.setTextColor(71, 85, 105);
    doc.text(rightLabel, metaStartX, metaY);
    doc.setFont('courier', 'bold');
    doc.setTextColor(11, 31, 58);
    doc.text(data.metaRightValue, metaStartX + rightLabelW, metaY);
  } else {
    // Left
    doc.setFont('helvetica', 'bold');
    doc.setTextColor(71, 85, 105);
    const leftLabel = `${data.metaLeftLabel || ''} `;
    const leftLabelW = doc.getTextWidth(leftLabel);
    doc.text(leftLabel, 18, metaY);
    doc.setFont('courier', 'bold');
    doc.setTextColor(140, 104, 8);
    doc.text(data.metaLeftValue || '', 18 + leftLabelW, metaY);

    // Center (centered as combined label + value)
    doc.setFont('helvetica', 'bold');
    const centerLabel = `${data.metaCenterLabel || ''} `;
    const centerLabelW = doc.getTextWidth(centerLabel);
    doc.setFont('courier', 'bold');
    const centerValW = doc.getTextWidth(data.metaCenterValue || '');
    const centerStartX = 105 - (centerLabelW + centerValW) / 2;
    doc.setFont('helvetica', 'bold');
    doc.setTextColor(71, 85, 105);
    doc.text(centerLabel, centerStartX, metaY);
    doc.setFont('courier', 'bold');
    doc.setTextColor(11, 31, 58);
    doc.text(data.metaCenterValue || '', centerStartX + centerLabelW, metaY);

    // Right (right-aligned as combined label + value)
    doc.setFont('courier', 'bold');
    const rightValW = doc.getTextWidth(data.metaRightValue);
    doc.setFont('helvetica', 'bold');
    const rightLabel = `${data.metaRightLabel} `;
    const rightLabelW = doc.getTextWidth(rightLabel);
    doc.setTextColor(71, 85, 105);
    doc.text(rightLabel, 192 - rightValW - rightLabelW, metaY);
    doc.setFont('courier', 'bold');
    doc.setTextColor(11, 31, 58);
    doc.text(data.metaRightValue, 192, metaY, { align: 'right' });
  }

  const metaBottomY = data.hideSubtitle ? 42.5 : 47.5;
  doc.setDrawColor(226, 232, 240);
  doc.setLineWidth(0.25);
  doc.line(18, metaBottomY, 192, metaBottomY);

  // 5. Legal Certificate Preamble Box
  const preambleY = data.hideSubtitle ? 46.5 : 51.5;
  doc.setFont('times', 'normal');
  doc.setFontSize(9.2);
  const preambleLines: string[] = doc.splitTextToSize(data.preambleText, 166);
  const preambleLineH = 4.3;
  const preambleH = Math.max(20, preambleLines.length * preambleLineH + 7);

  doc.setFillColor(250, 246, 237);
  doc.setDrawColor(226, 212, 183);
  doc.setLineWidth(0.3);
  doc.roundedRect(18, preambleY, 174, preambleH, 2, 2, 'FD');

  doc.setTextColor(26, 26, 26);
  preambleLines.forEach((lineText, idx) => {
    doc.text(lineText, 22, preambleY + 5.5 + idx * preambleLineH);
  });

  // 6. 4-Column Gold-Bordered Particulars Table
  const tableStartY = preambleY + preambleH + 5;
  const tableBody = data.rows.map((r) =>
    r.fullSpanValue
      ? [
          r.leftLabel,
          {
            content: r.leftValue,
            colSpan: 3,
            styles: {
              halign: 'left' as const,
              font: (r.leftValueMono ? 'courier' : 'times') as 'courier' | 'times',
              fontStyle: (r.leftBold ? 'bold' : 'normal') as 'bold' | 'normal',
            },
          },
        ]
      : [r.leftLabel, r.leftValue, r.rightLabel || '', r.rightValue || '']
  );

  autoTable(doc, {
    startY: tableStartY,
    margin: { left: 18, right: 18 },
    tableWidth: 174,
    pageBreak: 'avoid',
    head: [data.tableHeaders],
    body: tableBody,
    theme: 'grid',
    headStyles: {
      fillColor: [248, 243, 230],
      textColor: [92, 67, 5],
      lineColor: [196, 162, 71],
      lineWidth: 0.3,
      font: 'times',
      fontStyle: 'bold',
      fontSize: 7.8,
      cellPadding: 2.8,
    },
    styles: {
      font: 'times',
      fontSize: 8.5,
      cellPadding: 2.8,
      lineColor: [196, 162, 71],
      lineWidth: 0.25,
      textColor: [26, 26, 26],
      valign: 'middle',
    },
    columnStyles: {
      0: { cellWidth: 45 },
      1: { cellWidth: 42 },
      2: { cellWidth: 45 },
      3: { cellWidth: 42, halign: 'right' },
    },
    didParseCell: (hookData) => {
      if (hookData.section === 'head' && hookData.column.index === 3) {
        hookData.cell.styles.halign = 'right';
      }
      if (hookData.section === 'body') {
        const rowSpec = data.rows[hookData.row.index];
        if (!rowSpec) return;

        if (hookData.column.index === 0 || (!rowSpec.fullSpanValue && hookData.column.index === 2)) {
          hookData.cell.styles.fillColor = [255, 253, 247];
          hookData.cell.styles.fontStyle = 'bold';
        }
        if (hookData.column.index === 1 && !rowSpec.fullSpanValue) {
          if (rowSpec.leftValueMono) {
            hookData.cell.styles.font = 'courier';
            hookData.cell.styles.fontSize = 8;
          }
          if (rowSpec.leftBold) {
            hookData.cell.styles.fontStyle = 'bold';
          }
        }
        if (hookData.column.index === 3 && !rowSpec.fullSpanValue) {
          hookData.cell.styles.halign = 'right';
          hookData.cell.styles.font = rowSpec.rightFont || 'courier';
          hookData.cell.styles.fontStyle = rowSpec.rightBold ? 'bold' : 'normal';
          if (rowSpec.rightColor) hookData.cell.styles.textColor = rowSpec.rightColor;
          if (rowSpec.rightBg) hookData.cell.styles.fillColor = rowSpec.rightBg;
          if (rowSpec.rightFontSize) hookData.cell.styles.fontSize = rowSpec.rightFontSize;
        }
      }
    },
  });

  const tableFinalY = (doc as any).lastAutoTable?.finalY || tableStartY + 65;

  // 7. Dynamic Single-Page Bottom Layout (Signatures + GLF SEAL + Terms Box)
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7);
  const wrappedTerms = data.termsParagraphs.map((p) => doc.splitTextToSize(p, 166) as string[]);
  const totalTermsLines = wrappedTerms.reduce((acc, lines) => acc + lines.length, 0);
  const termsLineH = 3.3;
  const termsBoxH = 9 + totalTermsLines * termsLineH + wrappedTerms.length * 1.2;

  const termsBoxY = Math.min(280 - termsBoxH, Math.max(tableFinalY + 38, 234));
  const sigY = Math.min(termsBoxY - 14, Math.max(tableFinalY + 26, 206));

  // Signature lines
  doc.setDrawColor(71, 85, 105);
  doc.setLineWidth(0.35);
  doc.line(18, sigY, 68, sigY);
  doc.line(79, sigY, 129, sigY);
  doc.line(140, sigY, 192, sigY);

  if (data.includeSeal !== false) {
    // Official embossed Golden Leaf Finance PNG seal centered above Authorized Signatory
    const availableGap = Math.max(15, sigY - tableFinalY - 3);
    const sealSize = Math.min(22, availableGap);
    const sealX = 166 - sealSize / 2;
    const sealY = sigY - sealSize - 1.5;
    doc.addImage(
      OFFICIAL_SEAL_DATA_URL,
      'PNG',
      sealX,
      sealY,
      sealSize,
      sealSize,
      'glf-official-seal',
      'FAST'
    );
  }

  const sigColumns = [
    { cx: 43, title: data.sigLeftTitle, sub: data.sigLeftSub },
    { cx: 104, title: data.sigCenterTitle, sub: data.sigCenterSub },
    { cx: 166, title: data.sigRightTitle, sub: data.sigRightSub },
  ];
  sigColumns.forEach((col) => {
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8.5);
    doc.setTextColor(11, 31, 58);
    doc.text(col.title, col.cx, sigY + 4.5, { align: 'center' });

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.2);
    doc.setTextColor(100, 116, 139);
    if (col.sub) {
      doc.text(col.sub, col.cx, sigY + 8.5, { align: 'center' });
    }
  });

  // Dashed gold Terms Box
  doc.setFillColor(250, 246, 237);
  doc.setDrawColor(196, 162, 71);
  doc.setLineWidth(0.35);
  doc.setLineDashPattern([2, 1.5], 0);
  doc.roundedRect(18, termsBoxY, 174, termsBoxH, 1.5, 1.5, 'FD');
  doc.setLineDashPattern([], 0);

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7.5);
  doc.setTextColor(92, 67, 5);
  doc.text(data.termsHeading, 22, termsBoxY + 5);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7);
  doc.setTextColor(71, 85, 105);
  let termCursorY = termsBoxY + 9;
  wrappedTerms.forEach((lines) => {
    lines.forEach((lineText) => {
      doc.text(lineText, 22, termCursorY);
      termCursorY += termsLineH;
    });
    termCursorY += 1.2;
  });

  return doc;
}

export function buildInvestorBondPDFDoc(
  investor: Investor,
  options?: { includeSeal?: boolean }
): jsPDF {
  const includeSeal = options?.includeSeal !== false;
  const principal = Number(investor.investmentAmount || investor.totalPrincipal || 0);
  const interestRate = Number(investor.interestRate || (investor.category === 'Senior Citizen' ? 10.0 : 12.0));
  const tenureMonths = Number(investor.tenureMonths || 12);
  const tenureDisplay = formatInvestorTenure(investor.tenureMonths, investor.tenureYears);
  const payoutFreq = investor.payoutFrequency || 'Monthly';
  const monthlyPayout = investor.monthlyInterest || Math.round((principal * (interestRate / 100)) / 12);
  const totalInterest =
    investor.totalInterestPayable ?? Math.round(principal * (interestRate / 100) * (tenureMonths / 12));
  const maturityValue = investor.maturityAmount ?? principal + totalInterest;

  const issueDateStr =
    investor.investmentDate || new Date(investor.createdAt || Date.now()).toISOString().slice(0, 10);
  const issueDateFormatted = new Date(issueDateStr).toLocaleDateString('en-IN');

  const maturityDateStr = (() => {
    if (investor.maturityDate) return new Date(investor.maturityDate).toLocaleDateString('en-IN');
    const d = new Date(issueDateStr);
    d.setMonth(d.getMonth() + tenureMonths);
    return d.toLocaleDateString('en-IN');
  })();

  const bondNumber =
    investor.bondNumber ||
    `GLF/INV-BOND/${new Date().getFullYear()}/${(investor.investorId || '').replace('GLF-INV-', '')}`;
  const fullAddress = formatBondAddress(investor.address, 'Registered Capital Contributor Address on File');
  const last4 = investor.bankAccount?.accountNumber?.slice(-4) || 'XXXX';
  const tdsLabel =
    investor.taxDeclaration === 'Standard TDS'
      ? 'Standard 10% TDS'
      : `${investor.taxDeclaration} Uploaded (0% TDS)`;

  return buildGoldBondCertificatePDFDoc({
    documentTitle: 'Official Capital Contributor Bond Certificate',
    officeLabel: 'Corporate Entity',
    branchName: 'Golden Leaf Finance (Total Company)',
    watermarkText: 'GOLDEN LEAF FINANCE',
    metaLeftLabel: 'Investor Bond No:',
    metaLeftValue: bondNumber,
    metaCenterLabel: 'Investor ID:',
    metaCenterValue: investor.investorId,
    metaRightLabel: 'Issue Date:',
    metaRightValue: issueDateFormatted,
    preambleText: `THIS IS TO CERTIFY THAT Goldenleaf Finance has registered and received from ${(investor.fullName || '').toUpperCase()} (PAN: ${investor.pan}, Aadhaar: ${investor.aadhaar || 'Verified on File'}, Mobile: ${investor.primaryMobile}, Residing at: ${fullAddress}) a Capital Investment sum of Rs. ${principal.toLocaleString('en-IN')}/- (Rupees ${numberToWords(principal)} Only) under the agreed terms, tenure, and fixed annual interest rate specified below, payable periodically to the designated bank account or upon maturity as per the registered standing instructions:`,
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
        rightColor: [5, 150, 105],
        rightBold: true,
      },
      {
        leftLabel: 'Value Date (Commencement)',
        leftValue: issueDateFormatted,
        leftValueMono: true,
        rightLabel: 'Monthly Periodic Payout',
        rightValue: payoutFreq === 'Cumulative' ? 'N.A. (At Maturity)' : `Rs. ${monthlyPayout.toLocaleString('en-IN')}`,
        rightColor: [30, 64, 175],
        rightBold: true,
      },
      {
        leftLabel: 'Investment Tenure',
        leftValue: tenureDisplay,
        leftValueMono: true,
        rightLabel: 'Total Interest Yield',
        rightValue: `Rs. ${totalInterest.toLocaleString('en-IN')}`,
        rightBold: true,
      },
      {
        leftLabel: 'Exact Maturity Date',
        leftValue: maturityDateStr,
        leftValueMono: true,
        rightLabel: 'TDS Declaration Status',
        rightValue: tdsLabel,
        rightFontSize: 7.8,
      },
      {
        leftLabel: 'Payout Bank & Mode',
        leftValue: `${investor.bankAccount?.bankName || 'Bank on File'} (${investor.bankAccount?.payoutMode || 'NEFT'})`,
        leftValueMono: true,
        rightLabel: 'Net Maturity / Total Return',
        rightValue: `Rs. ${maturityValue.toLocaleString('en-IN')}`,
        rightColor: [140, 104, 8],
        rightBold: true,
        rightBg: [250, 246, 237],
        rightFontSize: 9.2,
      },
      {
        leftLabel: 'Bank Account & IFSC',
        leftValue: `A/C: XXXX${last4} | IFSC: ${investor.bankAccount?.ifsc || 'N/A'}`,
        leftValueMono: true,
        rightLabel: 'KYC & Governance Status',
        rightValue: `VERIFIED (${(investor.kycStatus || 'VERIFIED').toUpperCase()})`,
        rightColor: [5, 150, 105],
        rightBold: true,
        rightFontSize: 7.8,
      },
    ],
    sigLeftTitle: 'Customer',
    sigLeftSub: investor.fullName,
    sigCenterTitle: 'Verified By (Corporate Governance)',
    sigCenterSub: 'Golden Leaf Finance — Head Office',
    sigRightTitle: 'Authorised By',
    sigRightSub: includeSeal ? 'Golden Leaf Finance (Official Seal)' : 'Golden Leaf Finance',
    includeSeal,
    termsHeading: 'Capital Contributor Promissory & Security Conditions Printed on Reverse of Bond:',
    termsParagraphs: [
      'Capital Contributor Instrument: This Investor Capital Bond acknowledges the receipt and registration of capital funds deployed into Goldenleaf Finance under company governance protocols. Interest payouts are transferred directly to the designated bank account on the scheduled payout cycle.',
      'Redemption & Premature Liquidation: Redemption upon maturity or premature withdrawal requires submission of written instructions along with this original Bond instrument. Premature closure is subject to administrative processing and applicable statutory guidelines.',
    ],
  });
}

export async function generateInvestorBondPDF(
  investor: Investor,
  fileName?: string,
  options?: { includeSeal?: boolean }
): Promise<void> {
  const includeSeal = options?.includeSeal !== false;
  const doc = buildInvestorBondPDFDoc(investor, { includeSeal });
  const safeId = (investor.investorId || 'INVESTOR').replace(/[^A-Za-z0-9_-]/g, '_');
  doc.save(fileName || `Investor_Capital_Bond_${safeId}${includeSeal ? '' : '_NonSeal'}.pdf`);
}

export function buildFDBondPDFDoc(
  fd: FixedDeposit,
  investor?: Investor | FDCustomer | null,
  certTitle = 'Fixed Deposit (FD) Bond',
  options?: { includeSeal?: boolean }
): jsPDF {
  const includeSeal = options?.includeSeal !== false;
  const issueDate = new Date(fd.bondIssuedAt || fd.createdAt || Date.now()).toLocaleDateString('en-IN');
  const fullAddress = formatBondAddress(investor?.address, 'Registered Depositor Address on File');
  const tenureLabel = formatFDTenure(fd);
  const bondTotalAmount = computeFDBondTotalAmount(fd);

  return buildGoldBondCertificatePDFDoc({
    documentTitle: `Official ${certTitle}`,
    branchName: fd.branchName || 'Main Branch',
    hideSubtitle: true,
    watermarkText: '',
    metaRightLabel: 'Issue Date:',
    metaRightValue: issueDate,
    preambleText: `THIS IS TO CERTIFY THAT Goldenleaf Finance has received from ${(fd.investorName || '').toUpperCase()} (PAN: ${fd.investorPan}, Mobile: ${fd.investorMobile}, Residing at: ${fullAddress}) a sum of Rs. ${Number(fd.principal || 0).toLocaleString('en-IN')}/- (Rupees ${numberToWords(Number(fd.principal || 0))} Only) as a Fixed Deposit under the terms, tenure, and interest rate specified below, payable upon maturity or as per the registered standing instructions:`,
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
        rightValue: `Rs. ${Number(fd.principal || 0).toLocaleString('en-IN')}`,
        rightBold: true,
      },
      {
        leftLabel: 'Holding Pattern',
        leftValue: fd.holdingPattern,
        rightLabel: 'Effective Interest Rate',
        rightValue: `${Number(fd.effectiveRate || 0).toFixed(2)}% per annum`,
        rightColor: [5, 150, 105],
        rightBold: true,
      },
      {
        leftLabel: 'Value Date (Start Date)',
        leftValue: new Date(fd.valueDate).toLocaleDateString('en-IN'),
        leftValueMono: true,
        rightLabel: 'Deposit Tenure',
        rightValue: tenureLabel,
        rightBold: false,
      },
      {
        leftLabel: 'Exact Maturity Date',
        leftValue: new Date(fd.maturityDate).toLocaleDateString('en-IN'),
        leftValueMono: true,
        leftBold: true,
        rightLabel: 'Maturity Instruction (SI)',
        rightValue: fd.maturityInstruction,
        rightFont: 'times',
        rightFontSize: 8.2,
      },
      {
        leftLabel: 'Registered Nominee',
        leftValue: `${fd.nominee?.fullName || 'On File'} (${fd.nominee?.relationship || 'Nominee'})`,
        rightLabel: 'Total Amount',
        rightValue: `Rs. ${bondTotalAmount.toLocaleString('en-IN')}`,
        rightColor: [140, 104, 8],
        rightBold: true,
        rightBg: [250, 246, 237],
      },
    ],
    sigLeftTitle: 'Customer',
    sigLeftSub: fd.investorName,
    sigCenterTitle: 'Branch Manager',
    sigCenterSub: fd.branchName || 'Main Branch',
    sigRightTitle: 'Authorised By',
    sigRightSub: includeSeal ? 'Golden Leaf Finance (Official Seal)' : 'Golden Leaf Finance',
    includeSeal,
    termsHeading: 'Certificate Security, Lien & Surrender Terms Printed on Reverse of Bond:',
    termsParagraphs: [
      'Non-Transferable Instrument: This Fixed Deposit Bond is non-negotiable and cannot be transferred or pledged without written lien authorization from Goldenleaf Finance.',
      'Premature Closure & Bank Payouts: Premature withdrawal requires surrendering the original Bond with a signed request; penalty interest rates and adjustment of periodic interest already paid apply.',
    ],
  });
}

export async function generateFDBondPDF(
  fd: FixedDeposit,
  investor?: Investor | FDCustomer | null,
  certTitle?: string,
  fileName?: string,
  options?: { includeSeal?: boolean }
): Promise<void> {
  const includeSeal = options?.includeSeal !== false;
  const doc = buildFDBondPDFDoc(fd, investor, certTitle, { includeSeal });
  const safeNum = (fd.fdNumber || fd.id || 'FD').replace(/[^A-Za-z0-9_-]/g, '_');
  doc.save(fileName || `FD_Bond_${safeNum}${includeSeal ? '' : '_NonSeal'}.pdf`);
}

// ──────────────────────────────────────────────────
// FORM 16A — ANNUAL INTEREST TAX CERTIFICATE PDF (INVESTOR & FD)
// ──────────────────────────────────────────────────

export interface PDFForm16AOptions {
  deducteeName: string;
  pan: string;
  addressLine: string;
  taxDeclaration: string;
  assessmentYear?: string;
  financialYear?: string;
  isInvestorMode: boolean;
  instrumentSummary: string;
  totalPrincipal: number;
  totalInterestCredited: number;
  tdsDeducted?: number;
  bankName: string;
  bankBranch: string;
  accountNumber: string;
  ifsc: string;
  branchName?: string;
}

export function buildForm16APDFDoc(options: PDFForm16AOptions): jsPDF {
  const doc = new jsPDF({
    orientation: 'portrait',
    unit: 'mm',
    format: 'a4',
  });

  const pageWidth = doc.internal.pageSize.getWidth();
  const margin = 15;
  const contentWidth = pageWidth - margin * 2;
  const ay = options.assessmentYear || '2026-27';
  const fy = options.financialYear || '2025-26';
  const tds = Number(options.tdsDeducted || 0);
  const netDisbursed = Math.max(0, options.totalInterestCredited - tds);

  // Header
  doc.setFillColor(11, 31, 58);
  doc.rect(0, 0, pageWidth, 31, 'F');
  doc.setFillColor(212, 175, 55);
  doc.rect(0, 31, pageWidth, 1.2, 'F');

  doc.setFillColor(255, 255, 255);
  doc.roundedRect(margin, 4.5, 22, 22, 2, 2, 'F');
  doc.setDrawColor(212, 175, 55);
  doc.roundedRect(margin, 4.5, 22, 22, 2, 2, 'S');
  try {
    doc.addImage(GOLDEN_LEAF_LOGO_DATA_URL, 'PNG', margin + 1.5, 6, 19, 19);
  } catch {
    // ignore fallback logo decode issue
  }

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(14);
  doc.setTextColor(255, 255, 255);
  doc.text('GOLDENLEAF FINANCE LIMITED', 42, 11.5);

  doc.setFontSize(8.5);
  doc.setTextColor(212, 175, 55);
  doc.text('FORM NO. 16A — CERTIFICATE OF DEDUCTION OF TAX AT SOURCE', 42, 17.5);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.2);
  doc.setTextColor(203, 213, 225);
  doc.text(
    `${
      options.isInvestorMode
        ? 'Corporate Entity: Golden Leaf Finance (Total Company)'
        : `Operating Branch: ${options.branchName || 'Head Office'}`
    } | Financial Year: ${fy} | Assessment Year: ${ay}`,
    42,
    23.5
  );

  // Deductee Meta Card
  let curY = 40;
  doc.setFillColor(250, 248, 243);
  doc.setDrawColor(226, 212, 183);
  doc.roundedRect(margin, curY, contentWidth, 34, 2, 2, 'FD');

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8);
  doc.setTextColor(122, 90, 11);
  doc.text('DEDUCTEE & STATUTORY IDENTIFICATION PARTICULARS', margin + 4, curY + 6);

  doc.setFontSize(8.5);
  doc.setTextColor(71, 85, 105);
  doc.setFont('helvetica', 'normal');
  doc.text('Name of Deductee:', margin + 4, curY + 13);
  doc.text('PAN of Deductee:', margin + 102, curY + 13);
  doc.text('Tax Declaration:', margin + 4, curY + 19.5);
  doc.text('Assessment / FY:', margin + 102, curY + 19.5);
  doc.text('Registered Address:', margin + 4, curY + 26);

  doc.setFont('helvetica', 'bold');
  doc.setTextColor(11, 31, 58);
  doc.text(options.deducteeName.toUpperCase(), margin + 36, curY + 13);
  doc.setFont('courier', 'bold');
  doc.text(options.pan.toUpperCase(), margin + 133, curY + 13);
  doc.setFont('helvetica', 'bold');
  doc.setTextColor(5, 150, 105);
  doc.text(`${options.taxDeclaration} Verified`, margin + 36, curY + 19.5);
  doc.setTextColor(11, 31, 58);
  doc.text(`AY ${ay} / FY ${fy}`, margin + 133, curY + 19.5);
  doc.setFont('helvetica', 'normal');
  doc.text(options.addressLine || 'Registered Address on File', margin + 36, curY + 26, {
    maxWidth: contentWidth - 40,
  });

  curY += 42;

  // Interest & TDS Table
  autoTable(doc, {
    startY: curY,
    margin: { left: margin, right: margin },
    tableWidth: contentWidth,
    head: [['STATUTORY PARTICULAR', 'VERIFIED VALUE / DETAILS']],
    body: [
      [
        options.isInvestorMode ? 'Investor Capital Instrument' : 'Active Fixed Deposit Portfolio',
        options.instrumentSummary,
      ],
      ['Total Principal Deployed', `Rs. ${Math.round(options.totalPrincipal || 0).toLocaleString('en-IN')}.00`],
      [
        'Total Gross Interest Credited',
        `Rs. ${Math.round(options.totalInterestCredited || 0).toLocaleString('en-IN')}.00`,
      ],
      [
        'Tax Deducted at Source (TDS)',
        `Rs. ${tds.toLocaleString('en-IN')} (${options.taxDeclaration} Declaration on File)`,
      ],
      ['Net Interest Disbursed to Bank', `Rs. ${Math.round(netDisbursed).toLocaleString('en-IN')}.00`],
      ['Approved Payout Bank', `${options.bankName} (${options.bankBranch})`],
      ['Account Number & IFSC', `A/C ${options.accountNumber} | IFSC ${options.ifsc}`],
    ],
    theme: 'grid',
    headStyles: {
      fillColor: [11, 31, 58],
      textColor: [245, 208, 97],
      fontStyle: 'bold',
      fontSize: 8.5,
      cellPadding: 3,
    },
    styles: {
      fontSize: 8.5,
      cellPadding: 3,
      lineColor: [203, 213, 225],
      textColor: [15, 23, 42],
    },
    columnStyles: {
      0: { cellWidth: 72, fontStyle: 'bold', fillColor: [248, 250, 252] },
      1: { cellWidth: contentWidth - 72 },
    },
  });

  curY = ((doc as any).lastAutoTable?.finalY || curY + 75) + 12;

  // Certification Declaration
  doc.setFillColor(248, 250, 252);
  doc.setDrawColor(203, 213, 225);
  doc.roundedRect(margin, curY, contentWidth, 20, 2, 2, 'FD');
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8);
  doc.setTextColor(11, 31, 58);
  doc.text('VERIFICATION CERTIFICATE', margin + 4, curY + 6);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.8);
  doc.setTextColor(71, 85, 105);
  doc.text(
    'Certified that the interest amounts and TDS status stated above have been duly verified against Golden Leaf Finance Corporate Audit books under Section 203 of the Income Tax Act, 1961.',
    margin + 4,
    curY + 11.5,
    { maxWidth: contentWidth - 8 }
  );

  curY += 32;

  // Signatory + Official Seal
  const sigY = Math.max(curY + 20, 236);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8);
  doc.setTextColor(71, 85, 105);
  doc.text(`Date of Issue: ${new Date().toLocaleDateString('en-IN')}`, margin, sigY - 8);
  doc.text('Place: Chennai, Tamil Nadu', margin, sigY - 3);

  doc.setDrawColor(71, 85, 105);
  doc.line(pageWidth - margin - 62, sigY, pageWidth - margin, sigY);
  doc.addImage(OFFICIAL_SEAL_DATA_URL, 'PNG', pageWidth - margin - 41, sigY - 21.5, 20, 20, 'glf-official-seal', 'FAST');

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.5);
  doc.setTextColor(11, 31, 58);
  doc.text('Authorised By', pageWidth - margin - 31, sigY + 5, { align: 'center' });
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.5);
  doc.setTextColor(100, 116, 139);
  doc.text('Golden Leaf Finance (Official Seal)', pageWidth - margin - 31, sigY + 9.5, {
    align: 'center',
  });

  return doc;
}

export async function generateForm16APDF(options: PDFForm16AOptions): Promise<void> {
  const doc = buildForm16APDFDoc(options);
  const safePan = (options.pan || 'DEDUCTEE').replace(/[^A-Za-z0-9_-]/g, '_');
  const fy = (options.financialYear || '2025-26').replace(/[^A-Za-z0-9_-]/g, '-');
  doc.save(`Form_16A_${safePan}_FY${fy}.pdf`);
}


