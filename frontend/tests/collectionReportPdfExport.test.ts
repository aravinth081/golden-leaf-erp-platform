// Verification test for Collection Report PDF Preview & Download parity:
// Ensures KPIs, Today Operational Pulse, Date-Wise Ledger, Daily Totals,
// Group Breakdown, Collector Attribution, Cash/UPI split, and Grand Totals
// render cleanly into jsPDF without width clipping or missing data.

declare const process: any;

import { buildCollectionReportPDFOptions } from '../src/utils/collectionReportPdf';
import { buildReportPDFDoc } from '../src/utils/pdfGenerator';
import type {
  DailyCollectionReportResult,
  TodayLivePulse,
} from '../src/services/reportsDataService';

let passed = 0;
let failed = 0;

function assert(cond: boolean, name: string) {
  if (cond) {
    console.log(`  ✓ ${name}`);
    passed++;
  } else {
    console.error(`  ✗ FAIL: ${name}`);
    failed++;
  }
}

const samplePulse: TodayLivePulse = {
  todayStr: '2026-12-13',
  todayDisplay: '13 Dec 2026',
  collectionsAmount: 0,
  collectionsCount: 0,
  pendingAmount: 0,
  pendingCount: 0,
  newLoansCount: 0,
  renewalLoansCount: 0,
  totalDisbursedCount: 0,
  totalDisbursedAmount: 0,
  groupLoansCount: 0,
  goldLoansCount: 0,
  businessLoansCount: 0,
  customersAddedToday: 0,
  staffPresentToday: 1,
  staffTotalToday: 4,
};

const sampleReport: DailyCollectionReportResult = {
  rows: [
    {
      id: 'COL-101',
      rawDate: '2026-12-10',
      dateDisplay: '10 Dec 2026',
      dayOfWeek: 'Thu',
      time: '10:45 AM',
      date: '10 Dec 2026',
      receiptNumber: 'GLF-RCP-9001',
      loanId: 'LN-APP-001',
      loanVertical: 'Group Loan',
      groupName: 'Malar Magalir Sangam',
      customerName: 'Anitha Devi',
      collectedBy: 'Saravanan',
      collectorId: 'GLF-GOB-01',
      amount: 275,
      expectedAmount: 275,
      pendingAmount: 0,
      paymentMode: 'Cash',
      branchId: 'BR-6805',
      branchName: 'GOBI MAIN BRANCH',
      status: 'Collected',
    },
  ],
  dailySummaries: [
    {
      rawDate: '2026-12-10',
      dateDisplay: '10 Dec 2026',
      dayOfWeek: 'Thu',
      receiptCount: 1,
      totalCollected: 275,
      cashAmount: 275,
      digitalAmount: 0,
      groupsCovered: ['Malar Magalir Sangam'],
      collectorsActive: ['Saravanan'],
    },
  ],
  groupSummaries: [
    {
      groupName: 'Malar Magalir Sangam',
      loanVertical: 'Group Loan',
      branchName: 'GOBI MAIN BRANCH',
      collectors: ['Saravanan'],
      receiptCount: 1,
      totalCollected: 275,
      activeDays: 1,
    },
  ],
  collectorSummaries: [
    {
      collectorName: 'Saravanan',
      collectorId: 'GLF-GOB-01',
      branchName: 'GOBI MAIN BRANCH',
      groupsHandled: ['Malar Magalir Sangam'],
      receiptCount: 1,
      totalCollected: 275,
      activeDays: 1,
    },
  ],
  availableGroups: ['Malar Magalir Sangam'],
  availableCollectors: ['Saravanan'],
  recordedDates: ['2026-12-10'],
  periodLabel: 'December 2026',
  startDateLabel: '01 Dec 2026',
  endDateLabel: '31 Dec 2026',
  totals: {
    totalReceipts: 1,
    totalCollected: 275,
    todayCollected: 0,
    recordedDays: 1,
    cashCollected: 275,
    digitalCollected: 0,
    activeGroupsCount: 1,
    activeCollectorsCount: 1,
  },
};

const pdfOpts = buildCollectionReportPDFOptions({
  title: 'Collection Report',
  branchText: 'GOBI MAIN BRANCH',
  periodTag: '2026-12',
  viewMode: 'ledger',
  todayPulse: samplePulse,
  report: sampleReport,
});

assert(
  Boolean(pdfOpts.highlightsBar && pdfOpts.highlightsBar.includes('Staff Present: 1/4')),
  'Includes Today Operational Pulse highlights bar in PDF options'
);
assert(
  Boolean(
    pdfOpts.summaryItems &&
      pdfOpts.summaryItems.length === 4 &&
      pdfOpts.summaryItems[1].sub?.includes('Cash: Rs. 275')
  ),
  'Includes all 4 KPI stat cards with Cash / UPI sub-details'
);
assert(
  Array.isArray(pdfOpts.extraSections) && pdfOpts.extraSections.length === 3,
  'Includes Daily Totals, Group Breakdown, and Collector Attribution extra sections'
);

const origWarn = console.warn;
const warnings: string[] = [];
console.warn = (...args: any[]) => warnings.push(args.join(' '));
const doc = buildReportPDFDoc(pdfOpts);
console.warn = origWarn;

const rawPdf = doc.output();

assert(
  !warnings.some((w) => w.includes('could not fit page')),
  'All Collection Report tables fit cleanly on A4 landscape without column overflow warnings'
);
assert(rawPdf.includes('GLF-RCP-9001'), 'PDF contains receipt number GLF-RCP-9001');
assert(rawPdf.includes('Anitha Devi'), 'PDF contains customer name Anitha Devi');
assert(rawPdf.includes('Malar Magalir Sangam'), 'PDF contains group name');
assert(rawPdf.includes('Saravanan'), 'PDF contains collector name');
assert(rawPdf.includes('GLF-GOB-01'), 'PDF contains collector employee ID');
assert(rawPdf.includes('Rs. 275'), 'PDF contains formatted collected amount');
assert(
  rawPdf.includes('2. DATE-WISE DAILY COLLECTION TOTALS') &&
    rawPdf.includes('3. GROUP & LOAN VERTICAL COLLECTION BREAKDOWN') &&
    rawPdf.includes('4. COLLECTOR / CRO ATTRIBUTION SUMMARY'),
  'PDF renders Daily Totals, Group Breakdown & Collector Attribution sections'
);

console.log(`\nSummary: ${passed} passed, ${failed} failed.`);
if (failed > 0) process.exit(1);
