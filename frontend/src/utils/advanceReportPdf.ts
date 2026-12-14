import type {
  AdvanceCollectionReportResult,
  AdvanceCollectionReportRow,
  AdvanceCollectorSummary,
  AdvanceMemberSummary,
  TodayLivePulse,
} from '../services/reportsDataService';
import type { PDFReportOptions, PDFReportSection } from './pdfLazy';

export interface AdvancePdfBuilderInput {
  title: string;
  branchText: string;
  periodTag: string;
  viewMode?: 'ledger' | 'collector_member';
  collectorFilter?: string;
  groupFilter?: string;
  todayPulse?: TodayLivePulse;
  report: AdvanceCollectionReportResult;
  ledgerRows?: AdvanceCollectionReportRow[];
  collectorSummaries?: AdvanceCollectorSummary[];
  memberSummaries?: AdvanceMemberSummary[];
}

const fmtRs = (num: number): string => `Rs. ${Math.round(num || 0).toLocaleString('en-IN')}`;

/**
 * Shared PDFReportOptions builder for Advance Collection Report (/reports/advance and /reports).
 * Ensures Member Name & ID, Who Collected (Name & ID), Advance Amount, Regular EMI,
 * Exact Date & Time, Payment Mode, Receipt No, and Grand Totals appear in both Preview and Download PDF.
 */
export function buildAdvanceReportPDFOptions(
  input: AdvancePdfBuilderInput
): PDFReportOptions {
  const {
    title,
    branchText,
    periodTag,
    viewMode = 'ledger',
    collectorFilter,
    groupFilter,
    todayPulse,
    report,
  } = input;

  const ledgerRows = input.ledgerRows ?? report.rows;
  const collectorSummaries = input.collectorSummaries ?? report.collectorSummaries;
  const memberSummaries = input.memberSummaries ?? report.memberSummaries;

  const totalReceipts = ledgerRows.length;
  const totalAdvanceAmount = ledgerRows.reduce((s, r) => s + (r.advanceAmount || 0), 0);
  const cashAdvance = ledgerRows
    .filter((r) => !/upi|bank|neft|imps|rtgs|digital|online/i.test(r.paymentMode || ''))
    .reduce((s, r) => s + (r.advanceAmount || 0), 0);
  const digitalAdvance = Math.max(0, totalAdvanceAmount - cashAdvance);
  const uniqueMembers = new Set(ledgerRows.map((r) => r.customerId || r.customerName)).size;
  const recordedDays = new Set(ledgerRows.map((r) => r.rawDate).filter(Boolean)).size;
  const collectorsCount = new Set(ledgerRows.map((r) => r.collectedBy).filter(Boolean)).size;
  const groupsCount = new Set(ledgerRows.map((r) => r.groupName).filter(Boolean)).size;

  const summaryItems: NonNullable<PDFReportOptions['summaryItems']> = [
    {
      label: "Today's Advance",
      value: fmtRs(report.totals.todayAdvanceAmount),
      sub: 'Released today',
    },
    {
      label: 'Period Total Advance',
      value: fmtRs(totalAdvanceAmount),
      sub: `Cash: ${fmtRs(cashAdvance)} | UPI/Bank: ${fmtRs(digitalAdvance)}`,
    },
    {
      label: 'Members & Receipts',
      value: `${totalReceipts} Receipt${totalReceipts === 1 ? '' : 's'}`,
      sub: `${uniqueMembers} Member${uniqueMembers === 1 ? '' : 's'} | ${recordedDays} Day${recordedDays === 1 ? '' : 's'}`,
    },
    {
      label: 'Collectors & Groups',
      value: `${collectorsCount} Collector${collectorsCount === 1 ? '' : 's'}`,
      sub: `${groupsCount} Group${groupsCount === 1 ? '' : 's'} (${report.periodLabel})`,
    },
  ];

  const highlightsBar = todayPulse
    ? `Present Day (${todayPulse.todayDisplay})  |  Today's Advance Inflow: ${fmtRs(report.totals.todayAdvanceAmount)}  |  Total Advance Held: ${fmtRs(totalAdvanceAmount)}  |  Unique Advance Members: ${uniqueMembers}  |  Staff Present Today: ${todayPulse.staffPresentToday}/${todayPulse.staffTotalToday}`
    : undefined;

  const ledgerSection: PDFReportSection = {
    title: '1. Advance Collection Ledger (Member, Who Collected, Amount, Date & Time)',
    badge: `${ledgerRows.length} Receipt${ledgerRows.length === 1 ? '' : 's'} | Total ${fmtRs(totalAdvanceAmount)}`,
    headers: [
      'Date & Time',
      'Member & Phone',
      'Group / Loan ID',
      'Collected By',
      'Advance Amt',
      'Regular EMI',
      'Mode & Receipt',
      'Branch & Remarks',
    ],
    rows: ledgerRows.map((r) => [
      `${r.dateDisplay} (${r.dayOfWeek})\n${r.time || '-'}`,
      `${r.customerName}\n${r.customerId} | ${r.customerPhone}`,
      `${r.groupName}\n${r.loanId} [${r.loanVertical}]`,
      r.collectorId ? `${r.collectedBy}\n(${r.collectorId})` : r.collectedBy,
      fmtRs(r.advanceAmount),
      r.regularEmi > 0 ? fmtRs(r.regularEmi) : '-',
      `${r.paymentMode}\n${r.receiptNumber}`,
      `${r.branchName}\n${r.remarks || 'Advance Paid'}`,
    ]),
    foot:
      ledgerRows.length > 0
        ? [
            [
              `GRAND TOTAL (${ledgerRows.length} Advances)`,
              `${uniqueMembers} Members`,
              '',
              `${collectorsCount} Collectors`,
              fmtRs(totalAdvanceAmount),
              '',
              `Cash: ${fmtRs(cashAdvance)}`,
              `UPI/Bank: ${fmtRs(digitalAdvance)}`,
            ],
          ]
        : undefined,
    columnStyles: {
      0: { cellWidth: 29 },
      1: { cellWidth: 40 },
      2: { cellWidth: 38 },
      3: { cellWidth: 32 },
      4: { cellWidth: 24, halign: 'right' },
      5: { cellWidth: 22, halign: 'right' },
      6: { cellWidth: 34 },
      7: { cellWidth: 42 },
    },
  };

  const collectorSection: PDFReportSection = {
    title: '2. Collector-Wise Advance Holding (Who Collected How Much)',
    badge: `${collectorSummaries.length} Collector${collectorSummaries.length === 1 ? '' : 's'}`,
    headers: [
      'Collector Name & ID',
      'Branch',
      'Members',
      'Receipts',
      'Cash Advance',
      'UPI / Bank',
      'Total Advance',
      'Latest Date & Time',
    ],
    rows: collectorSummaries.map((c) => [
      c.collectorId ? `${c.collectorName} (${c.collectorId})` : c.collectorName,
      c.branchName,
      c.uniqueMembersCount.toString(),
      c.receiptCount.toString(),
      fmtRs(c.cashAmount),
      fmtRs(c.digitalAmount),
      fmtRs(c.totalAdvanceAmount),
      `${c.latestDateDisplay} ${c.latestTime !== '—' ? c.latestTime : ''}`.trim(),
    ]),
    foot:
      collectorSummaries.length > 0
        ? [
            [
              `TOTAL (${collectorSummaries.length} Collectors)`,
              '',
              uniqueMembers.toString(),
              totalReceipts.toString(),
              fmtRs(cashAdvance),
              fmtRs(digitalAdvance),
              fmtRs(totalAdvanceAmount),
              '',
            ],
          ]
        : undefined,
    columnStyles: {
      0: { cellWidth: 48 },
      1: { cellWidth: 38 },
      2: { cellWidth: 20, halign: 'center' },
      3: { cellWidth: 20, halign: 'center' },
      4: { cellWidth: 30, halign: 'right' },
      5: { cellWidth: 30, halign: 'right' },
      6: { cellWidth: 34, halign: 'right' },
      7: { cellWidth: 41 },
    },
  };

  const memberSection: PDFReportSection = {
    title: '3. Member-Wise Total Advance Summary',
    badge: `${memberSummaries.length} Member${memberSummaries.length === 1 ? '' : 's'}`,
    headers: [
      'Member Name & ID',
      'Phone',
      'Group / Loan ID',
      'Collector(s)',
      'Receipts',
      'Total Advance Paid',
      'Last Paid Date & Time',
    ],
    rows: memberSummaries.map((m) => [
      `${m.customerName}\n(${m.customerId})`,
      m.customerPhone,
      `${m.groupName}\n${m.loanId}`,
      m.collectors.join(', ') || '-',
      m.receiptCount.toString(),
      fmtRs(m.totalAdvanceAmount),
      `${m.latestDateDisplay} ${m.latestTime !== '—' ? m.latestTime : ''}`.trim(),
    ]),
    foot:
      memberSummaries.length > 0
        ? [
            [
              `TOTAL (${memberSummaries.length} Members)`,
              '',
              '',
              '',
              totalReceipts.toString(),
              fmtRs(totalAdvanceAmount),
              '',
            ],
          ]
        : undefined,
    columnStyles: {
      0: { cellWidth: 44 },
      1: { cellWidth: 28 },
      2: { cellWidth: 48 },
      3: { cellWidth: 46 },
      4: { cellWidth: 20, halign: 'center' },
      5: { cellWidth: 36, halign: 'right' },
      6: { cellWidth: 39 },
    },
  };

  let primarySection: PDFReportSection;
  let extraSections: PDFReportSection[] = [];

  if (viewMode === 'collector_member') {
    primarySection = collectorSection;
    if (memberSummaries.length > 0) extraSections.push(memberSection);
    if (ledgerRows.length > 0) extraSections.push(ledgerSection);
  } else {
    primarySection = ledgerSection;
    if (collectorSummaries.length > 0) extraSections.push(collectorSection);
    if (memberSummaries.length > 0) extraSections.push(memberSection);
  }

  const filterNoteParts = [
    groupFilter && groupFilter !== 'all' ? `Group: ${groupFilter}` : null,
    collectorFilter && collectorFilter !== 'all' ? `Collector: ${collectorFilter}` : null,
  ].filter(Boolean);

  return {
    title,
    subtitle: `Verified Advance Collection tracking (Member, Collector, Amount, Date & Time) (${report.periodLabel})${filterNoteParts.length > 0 ? ` | ${filterNoteParts.join(' | ')}` : ''}`,
    startDate: report.startDateLabel,
    endDate: report.endDateLabel,
    branch: branchText,
    agent:
      collectorFilter && collectorFilter !== 'all'
        ? collectorFilter
        : collectorSummaries.length === 1
        ? collectorSummaries[0].collectorName
        : undefined,
    highlightsBar,
    sectionTitle: primarySection.title,
    headers: primarySection.headers,
    rows: primarySection.rows,
    foot: primarySection.foot,
    columnStyles: primarySection.columnStyles,
    summaryItems,
    extraSections,
    orientation: 'landscape',
    fileName: `GLF_Advance_Collection_Report_${periodTag}.pdf`,
  };
}
