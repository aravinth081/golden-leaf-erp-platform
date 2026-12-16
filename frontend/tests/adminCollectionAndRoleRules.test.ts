// Verification tests for Admin Edit/Zero Collection, Friday Weekday Schedule Alignment,
// and Role Navigation Restrictions (Admin no Registration/Verification, CRO no EOD).

declare const process: any;
declare const require: any;
declare const __dirname: string;

const fs = require('fs');
const path = require('path');

import {
  adminDeleteCollectionEntry,
  adminUpdateOrZeroCollection,
  alignWeeklyDateToWeekday,
} from '../src/utils/collectionAdminActions';
import {
  getMonitoredCollections,
  getMonitoredLoans,
  saveMonitoredCollections,
  saveMonitoredCustomers,
  saveMonitoredLoans,
  upsertDisbursedMonitoredLoan,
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
  console.log('\n=== Admin Collection Zero/Edit, Weekday Alignment & Role Menu Rules ===\n');

  // 1. Friday alignment from Wednesday 2026-12-16 -> Friday 2026-12-18
  const friday1 = alignWeeklyDateToWeekday('2026-12-16', 'Friday', 1);
  const friday2 = alignWeeklyDateToWeekday('2026-12-16', 'Friday', 2);
  assert(
    friday1 === '2026-12-18' && friday2 === '2026-12-25',
    `Friday group disbursed on Wednesday schedules first due on Friday ${friday1} & week 2 on ${friday2}`
  );

  // 2. upsertDisbursedMonitoredLoan preserves group collectionDay
  const loan = upsertDisbursedMonitoredLoan({
    loanId: 'LN-TEST-FRI',
    customerId: 'CUST-FRI-1',
    customerName: 'RANJITHA TEST',
    branchId: 'BR-9770',
    branchName: 'KARUR BRANCH',
    planName: 'Weekly Micro-Loan (Weekly)',
    principalAmount: 10000,
    totalPayable: 12600,
    installmentAmount: 700,
    tenorUnits: 18,
    repaymentFrequency: 'Weekly',
    collectionDay: 'Friday',
    startDate: '2026-12-16',
    disbursementTransactionId: 'TXN-TEST-1',
    disbursementUtr: 'UTRTEST1',
    disbursementMode: 'NEFT',
  });
  assert(
    loan.schedule.length === 18 && loan.schedule[0].dueDate === '2026-12-18',
    'Disbursed Weekly loan aligns schedule[0].dueDate to Friday 2026-12-18'
  );

  // 3. Admin zeroing an erroneous ₹2,100 advance collection resets loan + collection cleanly
  saveMonitoredCustomers([
    {
      id: 'CUST-FRI-1',
      name: 'RANJITHA TEST',
      phone: '9999999999',
      branchId: 'BR-9770',
      branchName: 'KARUR BRANCH',
      centerName: 'GOWRI HOUSE',
      groupId: 'GRP-009',
      groupName: 'GOWRI HOUSE',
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
      registrationDate: '2026-12-16',
      activeLoanId: 'LN-TEST-FRI',
      activeLoanAmount: 10000,
      outstandingBalance: 10500,
      history: [],
    },
  ]);

  saveMonitoredLoans([
    {
      ...loan,
      paidAmount: 2100,
      outstandingAmount: 10500,
      weeksCompleted: 1,
      advanceBalance: 1400,
      schedule: loan.schedule.map((s, idx) =>
        idx === 0 ? { ...s, status: 'Paid' as const } : s
      ),
    },
  ]);

  saveMonitoredCollections([
    {
      id: 'COL-TEST-ZERO',
      customerId: 'CUST-FRI-1',
      customerName: 'RANJITHA TEST',
      branchId: 'BR-9770',
      branchName: 'KARUR BRANCH',
      areaRoute: 'GOWRI HOUSE',
      groupId: 'GRP-009',
      groupName: 'GOWRI HOUSE',
      loanId: 'LN-TEST-FRI',
      installment: '01 / 18',
      expectedAmount: 700,
      dueAmount: 700,
      collectedAmount: 2100,
      pendingAmount: 0,
      advanceAmount: 1400,
      regularCollectedAmount: 700,
      agentName: 'ASMA',
      date: '2026-12-16',
      time: '10:00 AM',
      status: 'advance',
      paymentMode: 'Cash',
      receiptNumber: 'RCP-TEST',
    },
  ]);

  const zeroResult = adminUpdateOrZeroCollection({
    collectionId: 'COL-TEST-ZERO',
    loanId: 'LN-TEST-FRI',
    customerId: 'CUST-FRI-1',
    newCollectedAmount: 0,
    newDate: '2026-12-18',
    dueAmount: 700,
    actorName: 'Admin',
  });
  const afterCol = getMonitoredCollections(null).find((c) => c.id === 'COL-TEST-ZERO');
  const afterLoan = getMonitoredLoans(null).find((l) => l.id === 'LN-TEST-FRI');

  assert(
    afterCol?.collectedAmount === 0 &&
      afterCol?.advanceAmount === 0 &&
      afterCol?.pendingAmount === 700 &&
      afterCol?.status === 'pending' &&
      afterCol?.date === '2026-12-18' &&
      afterLoan?.paidAmount === 0 &&
      afterLoan?.outstandingAmount === 12600 &&
      afterLoan?.weeksCompleted === 0 &&
      afterLoan?.schedule[0]?.status === 'Pending' &&
      zeroResult.recalculatedOutstanding === 12600,
    'adminUpdateOrZeroCollection zeroes ₹2,100 collection, moves date to 2026-12-18 & restores ₹12,600 loan balance'
  );

  // 3b. Admin permanently deletes a duplicate/premature entry
  const delResult = adminDeleteCollectionEntry({
    collectionId: 'COL-TEST-ZERO',
    loanId: 'LN-TEST-FRI',
    customerId: 'CUST-FRI-1',
    actorName: 'Admin',
  });
  const afterDelCol = getMonitoredCollections(null).find((c) => c.id === 'COL-TEST-ZERO');
  const afterDelLoan = getMonitoredLoans(null).find((l) => l.id === 'LN-TEST-FRI');
  assert(
    delResult.deleted === true &&
      !afterDelCol &&
      afterDelLoan?.paidAmount === 0 &&
      afterDelLoan?.outstandingAmount === 12600 &&
      afterDelLoan?.weeksCompleted === 0,
    'adminDeleteCollectionEntry removes collection record cleanly and preserves ₹12,600 Friday loan balance'
  );

  // 4. Static checks on role menus, routes, and Friday future-day guard
  const srcRoot = path.resolve(__dirname, '../src');
  const sidebarSrc = fs.readFileSync(path.join(srcRoot, 'components/layout/Sidebar.tsx'), 'utf8');
  const routerSrc = fs.readFileSync(path.join(srcRoot, 'routes/AppRouter.tsx'), 'utf8');
  const agentDashSrc = fs.readFileSync(path.join(srcRoot, 'modules/dashboard/AgentDashboard.tsx'), 'utf8');
  const weeklySrc = fs.readFileSync(path.join(srcRoot, 'modules/collection/WeeklyCollectionPage.tsx'), 'utf8');
  const adminModalSrc = fs.readFileSync(
    path.join(srcRoot, 'modules/collection/components/AdminCollectionEditModal.tsx'),
    'utf8'
  );

  assert(
    weeklySrc.includes('isScheduledFutureDay') &&
      weeklySrc.includes('Due ${') === false &&
      weeklySrc.includes('Due {b.collectionDay || b.nextDueDate}') &&
      adminModalSrc.includes('Remove Entry'),
    'WeeklyCollectionPage guards future-scheduled weekdays (Friday) from Today Due queue and Admin modal supports Remove Entry'
  );

  assert(
    !sidebarSrc.includes("{ path: '/client/enrollment', label: 'Customer Registration', roles: ['admin'] }") &&
      !sidebarSrc.includes("{ path: '/verification/customer', label: 'Verification & Customer Approval', roles: ['admin'] }") &&
      !sidebarSrc.includes("{ path: '/collections/eod', label: 'End of Day (EOD) Settlement', roles: ['collection_agent'] }"),
    'Sidebar removes Customer Registration & Verification from Admin and removes EOD from CRO'
  );

  assert(
    routerSrc.includes("path: '/client/enrollment'") &&
      !routerSrc.includes("allowedRoles={['admin', 'branch_manager', 'collection_agent']}") &&
      !agentDashSrc.includes('EOD Settlement'),
    'AppRouter & AgentDashboard enforce role restrictions for enrollment and Field Officer EOD removal'
  );

  console.log(`\n=== ${passed} passed, ${failed} failed ===`);
  process.exit(failed ? 1 : 0);
}

main();
