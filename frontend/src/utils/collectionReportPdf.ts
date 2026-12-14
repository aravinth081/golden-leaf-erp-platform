import type {
  DailyCollectionReportResult,
  DailyCollectionDaySummary,
  GroupCollectionSummary,
  CollectorCollectionSummary,
  TodayLivePulse,
  UnifiedCollectionReportRow,
} from '../services/reportsDataService';
import type { PDFReportOptions, PDFReportSection } from './pdfLazy';

export interface CollectionPdfBuilderInput {
  title: string;
  branchText: string;
  periodTag: string;
  viewMode?: 'ledger' | 'daily_totals' | 'group_collector';
  collectorFilter?: string;
  groupFilter?: string;
  todayPulse?: TodayLivePulse;
  report: DailyCollectionReportResult;
  ledgerRows?: UnifiedCollectionReportRow[];
  dailySummaries?: DailyCollectionDaySummary[];
  groupSummaries?: GroupCollectionSummary[];
  collectorSummaries?: CollectorCollectionSummary[];
}

const fmtRs = (num: number): string => `Rs. ${Math.round(num || 0).toLocaleString('en-IN')}`;

/**
 * Builds complete, zero-truncation multi-section PDFReportOptions for Collection Report
 * matching every KPI, operational pulse metric, receipt row, daily total, group breakdown,
 * and collector attribution visible in the UI.
 */
export function buildCollectionReportPDFOptions(
  input: CollectionPdfBuilderInput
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
  const dailySummaries = input.dailySummaries ?? report.dailySummaries;
  const groupSummaries = input.groupSummaries ?? report.groupSummaries;
  const collectorSummaries = input.collectorSummaries ?? report.collectorSummaries;

  // Recompute cash/digital/total over filtered rows if user applied search or sub-filters
  const totalReceipts = ledgerRows.length;
  const totalCollected = ledgerRows.reduce((s, r) => s + (r.amount || 0), 0);
  const cashCollected = ledgerRows
    .filter((r) => !/upi|bank|neft|imps|rtgs|digital|online/i.test(r.paymentMode || ''))
    .reduce((s, r) => s + (r.amount || 0), 0);
  const digitalCollected = Math.max(0, totalCollected - cashCollected);
  const recordedDaysCount = new Set(ledgerRows.map((r) => r.rawDate).filter(Boolean)).size;
  const groupsCount = new Set(ledgerRows.map((r) => r.groupName).filter(Boolean)).size;
  const collectorsCount = new Set(ledgerRows.map((r) => r.collectedBy).filter(Boolean)).size;

  const summaryItems: NonNullable<PDFReportOptions['summaryItems']> = [
    {
      label: "Today's Collection",
      value: fmtRs(report.totals.todayCollected),
      sub: 'Live daily inflow',
    },
    {
      label: 'Period Total Collected',
      value: fmtRs(totalCollected),
      sub: `Cash: ${fmtRs(cashCollected)} | UPI/Bank: ${fmtRs(digitalCollected)}`,
    },
    {
      label: 'Receipts & Days',
      value: `${totalReceipts} Receipt${totalReceipts === 1 ? '' : 's'}`,
      sub: `${recordedDaysCount} Collection Day${recordedDaysCount === 1 ? '' : 's'} (${report.periodLabel})`,
    },
    {
      label: 'Groups & Collectors',
      value: `${groupsCount} Group${groupsCount === 1 ? '' : 's'}`,
      sub: `${collectorsCount} Active Collector${collectorsCount === 1 ? '' : 's'}`,
    },
  ];

  const highlightsBar = todayPulse
    ? `Present Day (${todayPulse.todayDisplay})  |  Collected Today: ${fmtRs(todayPulse.collectionsAmount)}  |  New Loans: ${todayPulse.newLoansCount} & Renewal: ${todayPulse.renewalLoansCount} (BL: ${todayPulse.businessLoansCount} | GL: ${todayPulse.goldLoansCount} | Grp: ${todayPulse.groupLoansCount})  |  Pending Today: ${fmtRs(todayPulse.pendingAmount)}  |  Customers Added: ${todayPulse.customersAddedToday}  |  Staff Present: ${todayPulse.staffPresentToday}/${todayPulse.staffTotalToday}`
    : undefined;

  // Build individual landscape sections with widths summing strictly <= 265mm (269mm usable on A4 landscape)
  const ledgerSection: PDFReportSection = {
    title: '1. Date-Wise Chronological Collection Ledger',
    badge: `${ledgerRows.length} Receipt${ledgerRows.length === 1 ? '' : 's'} | Total ${fmtRs(totalCollected)}`,
    headers: [
      'Date & Time',
      'Group / Vertical',
      'Customer & Loan',
      'Receipt No',
      'Amount',
      'Mode',
      'Collected By',
      'Branch',
      'Status',
    ],
    rows: ledgerRows.map((c) => [
      `${c.dateDisplay} (${c.dayOfWeek})\n${c.time || '-'}`,
      `${c.groupName}\n[${c.loanVertical}]`,
      `${c.customerName}\n${c.loanId}`,
      c.receiptNumber || '-',
      fmtRs(c.amount),
      c.paymentMode || 'Cash',
      c.collectorId ? `${c.collectedBy}\n(${c.collectorId})` : c.collectedBy,
      c.branchName,
      c.status,
    ]),
    foot:
      ledgerRows.length > 0
        ? [
            [
              `GRAND TOTAL (${ledgerRows.length} Receipts)`,
              `Cash: ${fmtRs(cashCollected)}`,
              `UPI/Bank: ${fmtRs(digitalCollected)}`,
              '',
              fmtRs(totalCollected),
              '',
              `${collectorsCount} Collector${collectorsCount === 1 ? '' : 's'}`,
              '',
              '',
            ],
          ]
        : undefined,
    columnStyles: {
      0: { cellWidth: 29 },
      1: { cellWidth: 40 },
      2: { cellWidth: 42 },
      3: { cellWidth: 26 },
      4: { cellWidth: 24, halign: 'right' },
      5: { cellWidth: 22 },
      6: { cellWidth: 34 },
      7: { cellWidth: 30 },
      8: { cellWidth: 18, halign: 'center' },
    },
  };

  const dailyReceiptsSum = dailySummaries.reduce((s, d) => s + d.receiptCount, 0);
  const dailyCashSum = dailySummaries.reduce((s, d) => s + d.cashAmount, 0);
  const dailyDigitalSum = dailySummaries.reduce((s, d) => s + d.digitalAmount, 0);
  const dailyTotalSum = dailySummaries.reduce((s, d) => s + d.totalCollected, 0);

  const dailySection: PDFReportSection = {
    title: '2. Date-Wise Daily Collection Totals',
    badge: `${dailySummaries.length} Active Day${dailySummaries.length === 1 ? '' : 's'}`,
    headers: [
      'Date & Day',
      'Groups Covered',
      'Collectors',
      'Receipts',
      'Cash',
      'UPI / Bank',
      'Daily Total',
    ],
    rows: dailySummaries.map((d) => [
      `${d.dateDisplay} (${d.dayOfWeek})`,
      d.groupsCovered.join(', ') || '-',
      d.collectorsActive.join(', ') || '-',
      d.receiptCount.toString(),
      fmtRs(d.cashAmount),
      fmtRs(d.digitalAmount),
      fmtRs(d.totalCollected),
    ]),
    foot:
      dailySummaries.length > 0
        ? [
            [
              `TOTAL (${dailySummaries.length} Days)`,
              '',
              '',
              dailyReceiptsSum.toString(),
              fmtRs(dailyCashSum),
              fmtRs(dailyDigitalSum),
              fmtRs(dailyTotalSum),
            ],
          ]
        : undefined,
    columnStyles: {
      0: { cellWidth: 34 },
      1: { cellWidth: 66 },
      2: { cellWidth: 50 },
      3: { cellWidth: 20, halign: 'center' },
      4: { cellWidth: 30, halign: 'right' },
      5: { cellWidth: 30, halign: 'right' },
      6: { cellWidth: 35, halign: 'right' },
    },
  };

  const groupReceiptsSum = groupSummaries.reduce((s, g) => s + g.receiptCount, 0);
  const groupTotalSum = groupSummaries.reduce((s, g) => s + g.totalCollected, 0);

  const groupSection: PDFReportSection = {
    title: '3. Group & Loan Vertical Collection Breakdown',
    badge: `${groupSummaries.length} Group${groupSummaries.length === 1 ? '' : 's'}`,
    headers: [
      'Group / Vertical',
      'Branch',
      'Collected By',
      'Collection Days',
      'Receipts',
      'Total Collected',
    ],
    rows: groupSummaries.map((g) => [
      `${g.groupName} (${g.loanVertical})`,
      g.branchName,
      g.collectors.join(', ') || '-',
      g.activeDays.toString(),
      g.receiptCount.toString(),
      fmtRs(g.totalCollected),
    ]),
    foot:
      groupSummaries.length > 0
        ? [
            [
              `TOTAL (${groupSummaries.length} Groups)`,
              '',
              '',
              '',
              groupReceiptsSum.toString(),
              fmtRs(groupTotalSum),
            ],
          ]
        : undefined,
    columnStyles: {
      0: { cellWidth: 64 },
      1: { cellWidth: 42 },
      2: { cellWidth: 66 },
      3: { cellWidth: 26, halign: 'center' },
      4: { cellWidth: 24, halign: 'center' },
      5: { cellWidth: 43, halign: 'right' },
    },
  };

  const collectorReceiptsSum = collectorSummaries.reduce((s, c) => s + c.receiptCount, 0);
  const collectorTotalSum = collectorSummaries.reduce((s, c) => s + c.totalCollected, 0);

  const collectorSection: PDFReportSection = {
    title: '4. Collector / CRO Attribution Summary',
    badge: `${collectorSummaries.length} Collector${collectorSummaries.length === 1 ? '' : 's'}`,
    headers: [
      'Collector Name & ID',
      'Branch',
      'Groups Handled',
      'Active Days',
      'Receipts',
      'Total Collected',
    ],
    rows: collectorSummaries.map((c) => [
      c.collectorId ? `${c.collectorName} (${c.collectorId})` : c.collectorName,
      c.branchName,
      c.groupsHandled.join(', ') || '-',
      c.activeDays.toString(),
      c.receiptCount.toString(),
      fmtRs(c.totalCollected),
    ]),
    foot:
      collectorSummaries.length > 0
        ? [
            [
              `TOTAL (${collectorSummaries.length} Collectors)`,
              '',
              '',
              '',
              collectorReceiptsSum.toString(),
              fmtRs(collectorTotalSum),
            ],
          ]
        : undefined,
    columnStyles: {
      0: { cellWidth: 52 },
      1: { cellWidth: 40 },
      2: { cellWidth: 82 },
      3: { cellWidth: 24, halign: 'center' },
      4: { cellWidth: 24, halign: 'center' },
      5: { cellWidth: 43, halign: 'right' },
    },
  };

  // Prioritize active sub-view first while including every non-empty complementary breakdown
  let primarySection: PDFReportSection;
  let extraSections: PDFReportSection[] = [];

  if (viewMode === 'daily_totals') {
    primarySection = dailySection;
    if (ledgerRows.length > 0) extraSections.push(ledgerSection);
    if (groupSummaries.length > 0) extraSections.push(groupSection);
    if (collectorSummaries.length > 0) extraSections.push(collectorSection);
  } else if (viewMode === 'group_collector') {
    primarySection = groupSection;
    if (collectorSummaries.length > 0) extraSections.push(collectorSection);
    if (dailySummaries.length > 0) extraSections.push(dailySection);
    if (ledgerRows.length > 0) extraSections.push(ledgerSection);
  } else {
    primarySection = ledgerSection;
    if (dailySummaries.length > 0) extraSections.push(dailySection);
    if (groupSummaries.length > 0) extraSections.push(groupSection);
    if (collectorSummaries.length > 0) extraSections.push(collectorSection);
  }

  const filterNoteParts = [
    groupFilter && groupFilter !== 'all' ? `Group: ${groupFilter}` : null,
    collectorFilter && collectorFilter !== 'all' ? `Collector: ${collectorFilter}` : null,
  ].filter(Boolean);

  return {
    title,
    subtitle: `Complete collection register, daily totals & collector breakdown (${report.periodLabel})${filterNoteParts.length > 0 ? ` | ${filterNoteParts.join(' | ')}` : ''}`,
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
    fileName: `GLF_Collection_Report_${periodTag}.pdf`,
  };
}
