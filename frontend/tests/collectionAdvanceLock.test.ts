// Verification tests for Collection Duplicate Entry Lock, Advance Allocation,
// Standalone vs Overpayment Amount Separation, and Balance History + Tenure Dates

declare const process: any;

import {
  buildLoanBalanceHistory,
  computeCollectionSplit,
  computeLoanTimelineSummary,
  isWeeklyCollectionEntryLocked,
} from '../src/utils/collectionLedgerRules';
import { buildBillPDFDoc } from '../src/utils/pdfGenerator';
import type {
  BranchCollectionGroup,
  MonitoredCollection,
  MonitoredCustomer,
  MonitoredLoan,
} from '../src/services/monitoringDataService';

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

function main() {
  console.log('\n=== Collection Duplicate Lock, Advance Split & Balance History Tests ===\n');

  // 1. Duplicate entry prevention rules
  assert(
    isWeeklyCollectionEntryLocked({
      pendingAmount: 0,
      collectedAmount: 700,
      status: 'Collected',
      advanceAllocatedForReentry: false,
    }) === true,
    'Blocks duplicate Weekly Collection entry once ₹700 is fully collected (₹0 pending)'
  );

  assert(
    isWeeklyCollectionEntryLocked({
      pendingAmount: 0,
      collectedAmount: 1200,
      status: 'Advance',
      advanceAllocatedForReentry: false,
    }) === true,
    'Blocks duplicate Weekly Collection entry after Advance overpayment when not yet allocated'
  );

  assert(
    isWeeklyCollectionEntryLocked({
      pendingAmount: 0,
      collectedAmount: 700,
      status: 'Collected',
      advanceAllocatedForReentry: true,
    }) === false,
    'Unlocks Weekly Collection entry ONLY when explicitly allocated via Advance Collection'
  );

  assert(
    isWeeklyCollectionEntryLocked({
      pendingAmount: 400,
      collectedAmount: 300,
      status: 'Partial',
      advanceAllocatedForReentry: false,
    }) === false,
    'Allows collecting remaining ₹400 on a Partial collection'
  );

  // 2. Exact Advance vs Regular Amount Separation
  const weeklyOverpaySplit = computeCollectionSplit({
    collectedAmount: 1200,
    dueAmount: 700,
    expectedAmount: 700,
    status: 'advance',
    installment: '01 / 18',
    paymentMode: 'Cash Collection',
  });
  assert(
    !weeklyOverpaySplit.isStandaloneAdvance &&
      weeklyOverpaySplit.regularCollected === 700 &&
      weeklyOverpaySplit.advanceAmount === 500,
    'Splits ₹1,200 Weekly Collection against ₹700 due into ₹700 regular + ₹500 advance surplus'
  );

  const standaloneAdv1200 = computeCollectionSplit({
    collectedAmount: 1200,
    dueAmount: 700,
    expectedAmount: 0,
    status: 'advance',
    installment: 'Advance Collection',
    paymentMode: 'UPI (Advance Collection)',
  });
  const standaloneAdv1100 = computeCollectionSplit({
    collectedAmount: 1100,
    dueAmount: 700,
    expectedAmount: 0,
    status: 'advance',
    installment: 'Advance Collection',
    paymentMode: 'Cash (Advance Collection)',
  });
  assert(
    standaloneAdv1200.isStandaloneAdvance &&
      standaloneAdv1200.regularCollected === 0 &&
      standaloneAdv1200.advanceAmount === 1200 &&
      standaloneAdv1100.advanceAmount === 1100,
    'Keeps standalone ₹1,200 / ₹1,100 Advance Collections exact without subtracting regular EMI'
  );

  // 3. Remaining Weeks, End Date & Balance History
  const sampleLoan: MonitoredLoan = {
    id: 'LN-2026-700',
    customerId: 'GLF-C-24060',
    customerName: 'POONGODI',
    branchId: 'GL-BR-004',
    branchName: 'KARUR BRANCH',
    planName: 'Weekly Micro-Loan',
    principalAmount: 10000,
    paidAmount: 1900,
    outstandingAmount: 10700,
    weeklyAmount: 700,
    tenorWeeks: 18,
    weeksCompleted: 3,
    startDate: '2026-12-15',
    status: 'Active',
    approvalStage: 'Loan Disbursement',
    approvalStageProgress: {
      agentOriginated: true,
      creditManagerVerified: true,
      branchManagerApproved: true,
      disbursed: true,
    },
    schedule: [],
  };
  const sampleCust: Partial<MonitoredCustomer> = {
    id: 'GLF-C-24060',
    name: 'POONGODI',
    registrationDate: '15 Dec 2026',
  };
  const sampleGroup: Partial<BranchCollectionGroup> = {
    id: 'GRP-008',
    name: 'POONGODI HOUSE',
    collectionFrequency: 'Weekly',
    tenorWeeks: 18,
    installmentAmount: 700,
  };

  const timeline = computeLoanTimelineSummary(sampleLoan, sampleCust, sampleGroup);
  assert(
    timeline.totalTenor === 18 &&
      timeline.paidWeeks === 3 &&
      timeline.remainingWeeks === 15 &&
      timeline.nextDueDateIso === '2027-01-12' &&
      timeline.expectedEndDateIso === '2027-04-20',
    `Computes remaining weeks & end dates (15 left, next ${timeline.nextDueDateIso}, ends ${timeline.expectedEndDateIso})`
  );

  const collections: MonitoredCollection[] = [
    {
      id: 'COL-1',
      customerId: 'GLF-C-24060',
      customerName: 'POONGODI',
      branchId: 'GL-BR-004',
      branchName: 'KARUR BRANCH',
      areaRoute: 'POONGODI HOUSE',
      loanId: 'LN-2026-700',
      installment: '01 / 18',
      expectedAmount: 700,
      dueAmount: 700,
      collectedAmount: 700,
      pendingAmount: 0,
      agentName: 'ASMA',
      date: '2026-12-16',
      time: '09:30 AM',
      status: 'collected',
      paymentMode: 'Cash Collection',
      receiptNumber: 'RCP-1001',
    },
    {
      id: 'COL-2',
      customerId: 'GLF-C-24060',
      customerName: 'POONGODI',
      branchId: 'GL-BR-004',
      branchName: 'KARUR BRANCH',
      areaRoute: 'POONGODI HOUSE',
      loanId: 'LN-2026-700',
      installment: 'Advance Collection',
      expectedAmount: 0,
      dueAmount: 700,
      collectedAmount: 1200,
      pendingAmount: 0,
      isStandaloneAdvance: true,
      advanceAmount: 1200,
      regularCollectedAmount: 0,
      agentName: 'ASMA',
      date: '2026-12-17',
      time: '10:15 AM',
      status: 'advance',
      paymentMode: 'UPI (Advance Collection)',
      receiptNumber: 'RCP-ADV-1002',
    },
  ];

  const history = buildLoanBalanceHistory({ loan: sampleLoan, customer: sampleCust, collections });
  assert(
    history.entries.length === 2 &&
      history.totalPayable === 12600 &&
      history.totalAdvance === 1200 &&
      history.entries[0].runningBalance === 10700 &&
      history.entries[1].runningBalance === 11900,
    'Builds chronological Balance History with exact running balance after ₹700 regular + ₹1,200 advance'
  );

  // 4. Standalone Advance Receipt PDF generation
  const advPdf = buildBillPDFDoc({
    receiptNo: 'RCP-ADV-1002',
    date: '17 Dec 2026',
    time: '10:15 AM',
    customerName: 'POONGODI',
    customerId: 'GLF-C-24060',
    loanId: 'LN-2026-700',
    installmentNo: 'Advance Collection',
    demandAmount: 0,
    collectedAmount: 1200,
    advanceAmount: 1200,
    isStandaloneAdvance: true,
    remainingWeeks: 15,
    totalWeeks: 18,
    expectedEndDate: timeline.expectedEndDateDisplay,
    paymentMode: 'UPI',
    status: 'Advance Received',
    agentName: 'ASMA',
    branchName: 'KARUR BRANCH',
    outstandingBalance: 10700,
  });
  assert(
    advPdf.getNumberOfPages() >= 1 && advPdf.output('datauristring').startsWith('data:application/pdf'),
    'buildBillPDFDoc generates standalone Advance Collection PDF receipt cleanly'
  );

  console.log(`\n=== ${passed} passed, ${failed} failed ===`);
  process.exit(failed ? 1 : 0);
}

main();
