// Verification tests for Day-1 disbursal exclusion, strict YYYY-MM-DD filtering,
// Group-first collection UI, BM 5+3 multi-tier insurance + next-day sheet check,
// Admin collection edit -> EOD recalculation, and Admin read-only EOD + Disbursement filters.

declare const process: any;
declare const require: any;
declare const __dirname: string;

const fs = require('fs');
const path = require('path');

import {
  addDaysToYmd,
  checkNextBusinessDaySheetStatus,
  computeBmEodLiveSnapshot,
  computeMultiTierInsuranceTotal,
  createDefaultBusinessInsuranceTiers,
  createDefaultGroupInsuranceTiers,
  EMPTY_BM_DENOMINATIONS,
  getNextPendingBmEodDate,
  saveBmEodRegister,
} from '../src/services/bmEodRegisterService';
import {
  getMonitoredCollections,
  saveBranchCollectionGroups,
  saveMonitoredCollections,
  saveMonitoredCustomers,
  saveMonitoredLoans,
  upsertDisbursedMonitoredLoan,
} from '../src/services/monitoringDataService';
import { getPendingReport } from '../src/services/reportsDataService';
import { adminUpdateOrZeroCollection } from '../src/utils/collectionAdminActions';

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
  if (typeof (globalThis as any).localStorage === 'undefined') {
    const store = new Map<string, string>();
    const storage = {
      getItem: (k: string) => (store.has(k) ? store.get(k)! : null),
      setItem: (k: string, v: string) => {
        store.set(k, String(v));
      },
      removeItem: (k: string) => {
        store.delete(k);
      },
      clear: () => store.clear(),
    };
    (globalThis as any).localStorage = storage;
    (globalThis as any).window = {
      localStorage: storage,
      dispatchEvent: () => true,
      addEventListener: () => {},
      removeEventListener: () => {},
    };
    (globalThis as any).CustomEvent = class PolyfillCustomEvent extends Event {
      detail: any;
      constructor(type: string, init?: { detail?: any }) {
        super(type);
        this.detail = init?.detail;
      }
    };
  }
  console.log('\n=== EOD Multi-Tier Insurance, Day-1 Guard, Date Filtering & Group-First Tests ===\n');

  const nowDt = new Date();
  const todayIso = `${nowDt.getFullYear()}-${String(nowDt.getMonth() + 1).padStart(2, '0')}-${String(nowDt.getDate()).padStart(2, '0')}`;

  // 1. Day-1 disbursal starts next week cleanly (1..18)
  const sameDayLoan = upsertDisbursedMonitoredLoan({
    loanId: 'LN-SAME-DAY-1',
    customerId: 'CUST-SD-1',
    customerName: 'TEST SAME DAY',
    branchId: 'BR-TEST',
    branchName: 'KARUR BRANCH',
    planName: 'Weekly Micro-Loan (Weekly)',
    principalAmount: 10000,
    totalPayable: 12600,
    installmentAmount: 700,
    tenorUnits: 18,
    repaymentFrequency: 'Weekly',
    collectionDay: 'Wednesday',
    startDate: todayIso,
    disbursementTransactionId: 'TXN-SD-1',
    disbursementUtr: 'UTRSD1',
    disbursementMode: 'NEFT',
  });
  assert(
    sameDayLoan.schedule.length === 18 &&
      sameDayLoan.schedule[0].week === 1 &&
      sameDayLoan.schedule[0].dueDate > todayIso &&
      sameDayLoan.schedule[17].week === 18,
    `Same-day disbursed loan excludes Day 1 (${todayIso}) & schedules weeks 1..18 cleanly (week 1 due ${sameDayLoan.schedule[0].dueDate})`
  );

  // 2. Strict YYYY-MM-DD filtering in getMonitoredCollections('today') and getPendingReport
  saveMonitoredCollections([
    {
      id: 'COL-TODAY-OK',
      customerId: 'CUST-SD-1',
      customerName: 'INDHU TEST',
      branchId: 'BR-TEST',
      branchName: 'KARUR BRANCH',
      areaRoute: 'Center 01',
      groupId: 'GRP-TODAY',
      groupName: 'GEETHA HOUSE',
      loanId: 'LN-SAME-DAY-1',
      installment: '01 / 18',
      expectedAmount: 700,
      dueAmount: 700,
      collectedAmount: 1400,
      pendingAmount: 0,
      agentName: 'INDHU',
      date: todayIso,
      time: '09:30 AM',
      status: 'collected',
      paymentMode: 'Cash',
      receiptNumber: 'RCP-TODAY-1',
    },
    {
      id: 'COL-FUTURE-BLEED',
      customerId: 'CUST-FUT-1',
      customerName: 'GOWRI FUTURE',
      branchId: 'BR-TEST',
      branchName: 'KARUR BRANCH',
      areaRoute: 'Center 01',
      groupId: 'GRP-FUT',
      groupName: 'GOWRI HOUSE',
      loanId: 'LN-FUT-1',
      installment: '01 / 18',
      expectedAmount: 700,
      dueAmount: 700,
      collectedAmount: 0,
      pendingAmount: 700,
      agentName: 'ASMA',
      date: '2099-12-18',
      time: '09:30 AM',
      status: 'pending',
      paymentMode: 'Cash',
      receiptNumber: 'Pending',
    },
  ]);

  const todayCols = getMonitoredCollections('BR-TEST', 'today');
  const pendingRows = getPendingReport('BR-TEST');
  assert(
    todayCols.length === 1 && todayCols[0].id === 'COL-TODAY-OK',
    'getMonitoredCollections("today") strictly matches today YYYY-MM-DD without future dates'
  );
  assert(
    pendingRows.every((p) => p.id !== 'COL-FUTURE-BLEED'),
    'getPendingReport excludes future-dated entries from overdue pending queue'
  );

  // 3. Admin edits mistaken ₹1,400 -> ₹700 and BM EOD snapshot recalculates automatically
  saveMonitoredCustomers([
    {
      id: 'CUST-SD-1',
      name: 'INDHU TEST',
      phone: '9999999999',
      branchId: 'BR-TEST',
      branchName: 'KARUR BRANCH',
      centerName: 'Center 01',
      groupId: 'GRP-TODAY',
      groupName: 'GEETHA HOUSE',
      address: 'Karur',
      city: 'Karur',
      state: 'Tamil Nadu',
      pincode: '639001',
      aadhaarNumber: 'XXXX-XXXX-1111',
      aadhaarFrontAvailable: true,
      aadhaarBackAvailable: true,
      panNumber: 'ABCDE1234F',
      voterId: 'VOT1',
      customerPhotoAvailable: true,
      nomineePhotoAvailable: true,
      nomineeName: 'KUMAR',
      nomineeRelation: 'Spouse',
      nomineePhone: '9888888888',
      kycStatus: 'Verified',
      status: 'Active',
      registrationDate: todayIso,
      activeLoanId: 'LN-SAME-DAY-1',
      activeLoanAmount: 10000,
      outstandingBalance: 11200,
      history: [],
    },
  ]);
  saveMonitoredLoans([{ ...sameDayLoan, paidAmount: 1400, outstandingAmount: 11200 }]);

  const snapBefore = computeBmEodLiveSnapshot('BR-TEST', todayIso);
  adminUpdateOrZeroCollection({
    collectionId: 'COL-TODAY-OK',
    loanId: 'LN-SAME-DAY-1',
    customerId: 'CUST-SD-1',
    newCollectedAmount: 700,
    dueAmount: 700,
    actorName: 'Admin',
  });
  const snapAfter = computeBmEodLiveSnapshot('BR-TEST', todayIso);
  assert(
    snapBefore.collectedAmount === 1400 && snapAfter.collectedAmount === 700,
    `Admin edit from ₹1,400 to ₹700 recalculates EOD snapshot cash (₹${snapBefore.collectedAmount} -> ₹${snapAfter.collectedAmount})`
  );

  // 4. Multi-Tier BM EOD Insurance (5 Group Loan slots + 3 Business Loan slots, default 0)
  const groupTiers = createDefaultGroupInsuranceTiers();
  const bizTiers = createDefaultBusinessInsuranceTiers();
  const zeroSum = computeMultiTierInsuranceTotal(groupTiers, bizTiers);
  assert(
    groupTiers.length === 5 &&
      bizTiers.length === 3 &&
      zeroSum.totalInsurance === 0 &&
      zeroSum.totalMembers === 0,
    'Multi-tier insurance creates 5 Group Loan + 3 Business Loan slots all defaulting to 0'
  );

  groupTiers[0].memberCount = 5;
  groupTiers[0].perMemberAmount = 250; // 1,250
  groupTiers[0].manualAmount = 200; // +200 => 1,450
  groupTiers[1].memberCount = 3;
  groupTiers[1].perMemberAmount = 350; // 1,050
  bizTiers[0].memberCount = 2;
  bizTiers[0].perMemberAmount = 500; // 1,000
  bizTiers[1].manualAmount = 450; // direct manual box entry without member multiplier => +450
  const calc = computeMultiTierInsuranceTotal(groupTiers, bizTiers);
  assert(
    calc.groupTotal === 2500 &&
      calc.businessTotal === 1450 &&
      calc.totalInsurance === 3950 &&
      calc.totalMembers === 10,
    `Multi-tier insurance sums Group (₹${calc.groupTotal}) + Business (₹${calc.businessTotal}) including 3rd manual box = ₹${calc.totalInsurance}`
  );

  // 5. Save BM EOD Register & check next-day collection sheet opening indicator
  saveBranchCollectionGroups([
    {
      id: 'GRP-NEXT',
      name: 'NEXT DAY TEST GROUP',
      branchId: 'BR-TEST',
      branchName: 'KARUR BRANCH',
      collectionDay: 'Thursday',
      installmentAmount: 700,
      tenorWeeks: 18,
    },
  ]);

  const savedEod = saveBmEodRegister({
    id: 'BM-EOD-TEST-1',
    eodDate: '2026-12-16',
    dateDisplay: '16 Dec 2026',
    dayOfWeek: 'Wednesday',
    status: 'COMPLETED',
    startedAt: '2026-12-16T09:00:00Z',
    bmName: 'Suriya',
    bmId: 'BM-01',
    bmManagerName: 'Suriya',
    branchId: 'BR-TEST',
    branchName: 'KARUR BRANCH',
    disbursedLoansCount: 1,
    membersLoanCount: calc.totalMembers,
    loanAmountDistributed: 0,
    insuranceDocFeePerMember: 250,
    insuranceDocFeesTotal: calc.totalInsurance,
    groupInsuranceTiers: groupTiers,
    businessInsuranceTiers: bizTiers,
    expectedCollectionAmount: 700,
    collectedAmount: 700,
    previousDayOpeningBalance: 0,
    denominations: { ...EMPTY_BM_DENOMINATIONS },
    denominationConfirmed: true,
    pendingCheckoutNames: [],
    pendingCheckoutCount: 0,
    attendanceFollowUpAcknowledged: true,
  });

  const nextSheet = checkNextBusinessDaySheetStatus('BR-TEST', '2026-12-16');
  assert(
    savedEod.insuranceDocFeesTotal === 3950 &&
      nextSheet.isOpened === true &&
      nextSheet.nextBusinessDate === '2026-12-17' &&
      nextSheet.nextBusinessWeekday === 'Thursday' &&
      nextSheet.scheduledGroupsCount === 1,
    `BM EOD totals ₹${savedEod.insuranceDocFeesTotal} insurance & Next-Day Check confirms Thursday 2026-12-17 OPEN (${nextSheet.scheduledGroupsCount} group)`
  );

  // 6. Static UI / Role Guard Checks
  const srcRoot = path.resolve(__dirname, '../src');
  const agentDashSrc = fs.readFileSync(path.join(srcRoot, 'modules/dashboard/AgentDashboard.tsx'), 'utf8');
  const weeklySrc = fs.readFileSync(path.join(srcRoot, 'modules/collection/WeeklyCollectionPage.tsx'), 'utf8');
  const pendingSrc = fs.readFileSync(path.join(srcRoot, 'modules/collection/PendingCollectionPage.tsx'), 'utf8');
  const advanceSrc = fs.readFileSync(path.join(srcRoot, 'modules/collection/AdvanceCollectionPage.tsx'), 'utf8');
  const bmEodSrc = fs.readFileSync(path.join(srcRoot, 'modules/collection/BranchManagerEODRegister.tsx'), 'utf8');
  const dailyClosingSrc = fs.readFileSync(path.join(srcRoot, 'modules/collection/DailyClosingPage.tsx'), 'utf8');
  const loanMonSrc = fs.readFileSync(path.join(srcRoot, 'modules/loan/LoanMonitoringPage.tsx'), 'utf8');

  assert(
    agentDashSrc.includes('rawLoanStart >= todayIso') &&
      weeklySrc.includes('isDisbursedOnOrAfterRefDate') &&
      weeklySrc.includes('groupedBorrowers') &&
      weeklySrc.includes('expandedGroupKey'),
    'AgentDashboard & WeeklyCollectionPage enforce Day-1 guard, Date picker & Group-first accordion'
  );
  assert(
    pendingSrc.includes('groupedPendingRecords') &&
      pendingSrc.includes('border-[#DC2626]') &&
      advanceSrc.includes('groupedAdvanceRecords'),
    'PendingCollectionPage (Red highlight) & AdvanceCollectionPage use Group-first expandable UI'
  );
  assert(
    bmEodSrc.includes('Multi-Tier Insurance / Doc Fee Slots') &&
      bmEodSrc.includes('manualAmount') &&
      bmEodSrc.includes('getNextPendingBmEodDate') &&
      bmEodSrc.includes('ensureSequentialEodDate') &&
      bmEodSrc.includes('Next-Day Collection Sheet Status') &&
      bmEodSrc.includes('Admin Verification View (Read-Only') &&
      dailyClosingSrc.includes('isAdminVerificationOnly'),
    'BM EOD includes 5+3 Insurance tiers with manual 3rd box, sequential EOD date guard, Next-Day Sheet check & Read-Only Admin verification'
  );

  // 7. Sequential Pending EOD Date Resolution (Dec 24 closed -> missed Dec 25 -> Dec 26 login must open Dec 25 first)
  const seqDec24Closed = [
    {
      ...savedEod,
      id: 'SEQ-DEC24',
      branchId: 'BR-SEQ',
      eodDate: '2026-12-24',
      status: 'COMPLETED' as const,
    },
    {
      ...savedEod,
      id: 'SEQ-DRAFT26',
      branchId: 'BR-SEQ',
      eodDate: '2026-12-26',
      status: 'DRAFT_STARTED' as const,
    },
  ];
  const onDec26BeforeClosing25 = getNextPendingBmEodDate('BR-SEQ', '2026-12-26', {
    registers: seqDec24Closed,
  });
  const onDec28MultiMissed = getNextPendingBmEodDate('BR-SEQ', '2026-12-28', {
    registers: seqDec24Closed,
  });
  const seqDec25Closed = [
    ...seqDec24Closed,
    {
      ...savedEod,
      id: 'SEQ-DEC25',
      branchId: 'BR-SEQ',
      eodDate: '2026-12-25',
      status: 'COMPLETED' as const,
    },
  ];
  const onDec26AfterClosing25 = getNextPendingBmEodDate('BR-SEQ', '2026-12-26', {
    registers: seqDec25Closed,
  });
  const seqDec26Closed = [
    ...seqDec25Closed,
    {
      ...savedEod,
      id: 'SEQ-DEC26',
      branchId: 'BR-SEQ',
      eodDate: '2026-12-26',
      status: 'COMPLETED' as const,
    },
  ];
  const onDec26AfterClosing26 = getNextPendingBmEodDate('BR-SEQ', '2026-12-26', {
    registers: seqDec26Closed,
  });
  assert(
    addDaysToYmd('2026-12-24', 1) === '2026-12-25' &&
      onDec26BeforeClosing25 === '2026-12-25' &&
      onDec28MultiMissed === '2026-12-25' &&
      onDec26AfterClosing25 === '2026-12-26' &&
      onDec26AfterClosing26 === '2026-12-26',
    'Sequential EOD never skips Dec 25 on Dec 26/28 login, unlocks Dec 26 only after Dec 25 closes, and keeps Dec 26 locked once closed'
  );
  assert(
    loanMonSrc.includes('selectedBranchLabel') &&
      loanMonSrc.includes('disbursedDateFilter') &&
      loanMonSrc.includes('dateScopedLoans'),
    'LoanMonitoringPage surfaces active Branch Name and filters disbursements strictly by selected date'
  );

  console.log(`\n=== ${passed} passed, ${failed} failed ===`);
  process.exit(failed ? 1 : 0);
}

main();
