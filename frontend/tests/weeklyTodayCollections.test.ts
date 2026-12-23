declare const process: any;
declare const require: any;

import {
  applyBmCollectionVerification,
  buildGroupLookupMap,
  buildTodayCollectionGroups,
  canAccessWeeklyTodayCollections,
  canBmVerifyCollections,
  canPlaceTodayCollectionEntry,
  formatResolvedGroupLabel,
  resolveGroupPlanForRecord,
} from '../src/utils/weeklyTodayCollections';
import type {
  BranchCollectionGroup,
  MonitoredCollection,
  MonitoredCustomer,
  MonitoredLoan,
} from '../src/services/monitoringDataService';

const fs = require('fs');
const path = require('path');

let passed = 0;
let failed = 0;

function assert(condition: boolean, label: string) {
  if (condition) {
    console.log(`  ✓ ${label}`);
    passed++;
  } else {
    console.error(`  ✗ FAIL: ${label}`);
    failed++;
  }
}

console.log('\n======================================================');
console.log(" WEEKLY COLLECTION — TODAY'S COLLECTIONS & BM VERIFY");
console.log('======================================================\n');

// 1. Role scope tests: Admin, BM, Field Officer enabled; Credit Manager excluded
assert(canAccessWeeklyTodayCollections('admin'), 'Admin can access Weekly Today Collections');
assert(canAccessWeeklyTodayCollections('branch_manager'), 'BM can access Weekly Today Collections');
assert(canAccessWeeklyTodayCollections('collection_agent'), 'Field Officer (CRO) can access Weekly Today Collections');
assert(!canAccessWeeklyTodayCollections('credit_manager'), 'Credit Manager is excluded from Weekly Today Collections');
assert(!canAccessWeeklyTodayCollections('cm'), 'CM alias is excluded from Weekly Today Collections');

assert(canPlaceTodayCollectionEntry('admin'), 'Admin can place Today Collection entries');
assert(canPlaceTodayCollectionEntry('branch_manager'), 'BM can place Today Collection entries');
assert(canPlaceTodayCollectionEntry('field_officer'), 'Field Officer can place Today Collection entries');
assert(!canPlaceTodayCollectionEntry('credit_manager'), 'Credit Manager cannot place Today Collection entries');

assert(canBmVerifyCollections('branch_manager'), 'BM can verify & approve Today Collections');
assert(canBmVerifyCollections('admin'), 'Admin can verify & approve Today Collections');
assert(!canBmVerifyCollections('collection_agent'), 'Field Officer cannot self-approve as BM');
assert(!canBmVerifyCollections('credit_manager'), 'Credit Manager cannot verify collections');

// 2. Group resolution & ₹1,200 Today's Collection grouping test
const groups: BranchCollectionGroup[] = [
  {
    id: 'GRP-001',
    name: 'ANITHA HOUSE',
    branchId: 'BR-01',
    collectionDay: 'Monday',
    installmentAmount: 1200,
    tenorWeeks: 20,
    assignedEmployeeName: 'Aravinth CRO',
  },
  {
    id: 'GRP-002',
    name: 'ROJA SHG',
    branchId: 'BR-01',
    collectionDay: 'Wednesday',
    installmentAmount: 1200,
    tenorWeeks: 20,
    assignedEmployeeName: 'Aravinth CRO',
  },
];

const lookup = buildGroupLookupMap(groups);
const resolvedGrp = resolveGroupPlanForRecord(lookup, 'GRP-001 (ANITHA HOUSE)');
assert(resolvedGrp?.id === 'GRP-001', 'Resolves formatted groupId "GRP-001 (ANITHA HOUSE)" to GRP-001');
assert(
  formatResolvedGroupLabel(resolvedGrp).groupName === 'GRP-001 (ANITHA HOUSE)',
  'Formats resolved group label consistently'
);

const customers: MonitoredCustomer[] = [
  {
    id: 'GLF-C-101',
    name: 'Anitha R',
    phone: '9876543210',
    branchId: 'BR-01',
    branchName: 'Gobi',
    centerName: 'ANITHA HOUSE',
    groupId: 'GRP-001 (ANITHA HOUSE)',
    groupName: 'GRP-001 (ANITHA HOUSE)',
    address: 'Main Rd',
    city: 'Gobi',
    state: 'TN',
    pincode: '638452',
    aadhaarNumber: '111122223333',
    aadhaarFrontAvailable: true,
    aadhaarBackAvailable: true,
    panNumber: '',
    voterId: '',
    customerPhotoAvailable: true,
    nomineePhotoAvailable: true,
    nomineeName: 'Kumar',
    nomineeRelation: 'Spouse',
    nomineePhone: '9840000001',
    kycStatus: 'Verified',
    status: 'Active',
    registrationDate: '2026-12-01',
    history: [],
  },
  {
    id: 'GLF-C-102',
    name: 'Selvi M',
    phone: '9876543211',
    branchId: 'BR-01',
    branchName: 'Gobi',
    centerName: 'ANITHA HOUSE',
    groupId: 'GRP-001',
    groupName: 'ANITHA HOUSE',
    address: 'Main Rd',
    city: 'Gobi',
    state: 'TN',
    pincode: '638452',
    aadhaarNumber: '222233334444',
    aadhaarFrontAvailable: true,
    aadhaarBackAvailable: true,
    panNumber: '',
    voterId: '',
    customerPhotoAvailable: true,
    nomineePhotoAvailable: true,
    nomineeName: 'Muthu',
    nomineeRelation: 'Spouse',
    nomineePhone: '9840000002',
    kycStatus: 'Verified',
    status: 'Active',
    registrationDate: '2026-12-01',
    history: [],
  },
];

const loans: MonitoredLoan[] = [
  {
    id: 'LN-101',
    customerId: 'GLF-C-101',
    customerName: 'Anitha R',
    branchId: 'BR-01',
    branchName: 'Gobi',
    planName: 'Weekly',
    principalAmount: 20000,
    tenorWeeks: 20,
    weeklyAmount: 1200,
    paidAmount: 1200,
    outstandingAmount: 22800,
    weeksCompleted: 1,
    status: 'Active',
    startDate: '2026-12-01',
    approvalStage: 'Loan Disbursement',
    approvalStageProgress: {
      agentOriginated: true,
      creditManagerVerified: true,
      branchManagerApproved: true,
      disbursed: true,
    },
    schedule: [],
  },
  {
    id: 'LN-102',
    customerId: 'GLF-C-102',
    customerName: 'Selvi M',
    branchId: 'BR-01',
    branchName: 'Gobi',
    planName: 'Weekly',
    principalAmount: 20000,
    tenorWeeks: 20,
    weeklyAmount: 1200,
    paidAmount: 0,
    outstandingAmount: 24000,
    weeksCompleted: 0,
    status: 'Active',
    startDate: '2026-12-01',
    approvalStage: 'Loan Disbursement',
    approvalStageProgress: {
      agentOriginated: true,
      creditManagerVerified: true,
      branchManagerApproved: true,
      disbursed: true,
    },
    schedule: [],
  },
];

const collections: MonitoredCollection[] = [
  {
    id: 'COL-2026-12-23-001',
    customerId: 'GLF-C-101',
    customerName: 'Anitha R',
    branchId: 'BR-01',
    branchName: 'Gobi',
    areaRoute: 'ANITHA HOUSE',
    groupId: 'GRP-001 (ANITHA HOUSE)',
    groupName: 'ANITHA HOUSE',
    loanId: 'LN-101',
    installment: '01 / 20',
    expectedAmount: 1200,
    dueAmount: 1200,
    collectedAmount: 1200,
    pendingAmount: 0,
    agentName: 'Aravinth CRO',
    date: '2026-12-23',
    time: '10:15 AM',
    status: 'collected',
    paymentMode: 'Cash Collection',
    receiptNumber: 'RCP-2026-1234',
  },
];

// Even on Wednesday (2026-12-23), Monday's group GRP-001 MUST show because it has a ₹1,200 today collection!
const todayGroups = buildTodayCollectionGroups({
  targetDateIso: '2026-12-23',
  groups,
  customers,
  loans,
  collections,
  includeAllActiveGroups: false,
});

assert(todayGroups.length === 1, 'Displays group for today recorded ₹1,200 collection even if weekday differs');
assert(todayGroups[0].groupId === 'GRP-001', 'Resolved groupId is GRP-001');
assert(todayGroups[0].totalRecordedToday === 1200, 'Group totalRecordedToday equals ₹1,200');
assert(todayGroups[0].recordedCount === 1, 'Recorded count is 1');
assert(todayGroups[0].pendingVerifyCount === 1, '1 recorded entry awaits BM verification');
assert(
  todayGroups[0].members.some((m) => m.customerId === 'GLF-C-101' && m.todayStatus === 'Recorded' && !m.bmVerified) &&
    todayGroups[0].members.some((m) => m.customerId === 'GLF-C-102' && m.todayStatus === 'Not Recorded'),
  'Group contains both Recorded Today (Anitha R) and Not Recorded (Selvi M) members for entry placement'
);

// 3. BM Verification & Approval Flow
const { updated, verifiedCount } = applyBmCollectionVerification(
  collections,
  todayGroups[0].members[0].todayCollectionIds,
  'Ravi BM',
  'Cash received in branch'
);
assert(verifiedCount === 1, 'BM verification updates 1 collection entry');
assert(updated[0].bmVerified === true && updated[0].bmVerifiedBy === 'Ravi BM', 'Collection record stores BM verifier');

const afterVerifyGroups = buildTodayCollectionGroups({
  targetDateIso: '2026-12-23',
  groups,
  customers,
  loans,
  collections: updated,
});
assert(
  afterVerifyGroups[0].verifiedCount === 1 && afterVerifyGroups[0].pendingVerifyCount === 0,
  'Today group reflects BM Verified ✓ after BM approval so Field Officers & Admin see confirmation'
);

// 4. Static wiring verification
const sidebarSrc = fs.readFileSync(path.resolve('src/components/layout/Sidebar.tsx'), 'utf8');
const routerSrc = fs.readFileSync(path.resolve('src/routes/AppRouter.tsx'), 'utf8');
const weeklySrc = fs.readFileSync(path.resolve('src/modules/collection/WeeklyCollectionPage.tsx'), 'utf8');

assert(
  sidebarSrc.includes("'/collections/weekly?view=today'") &&
    sidebarSrc.includes("roles: ['branch_manager']") &&
    sidebarSrc.includes("label: \"Today's Collections\""),
  'Sidebar exposes Weekly Collection & Today Collections for Admin, BM, and Field Officer'
);

const weeklyRouteBlock = routerSrc.slice(
  routerSrc.indexOf("path: '/collections/weekly'"),
  routerSrc.indexOf("path: '/collections/advance'")
);
assert(
  !weeklyRouteBlock.includes('credit_manager') &&
    weeklyRouteBlock.includes('branch_manager') &&
    weeklyRouteBlock.includes('collection_agent') &&
    weeklyRouteBlock.includes('admin'),
  'AppRouter /collections/weekly enables Admin, BM, and Field Officer while excluding Credit Manager'
);

assert(
  weeklySrc.includes('Today&apos;s Collections') &&
    weeklySrc.includes('handleOpenTodayEntry') &&
    weeklySrc.includes('handleBmVerifyEntries'),
  'WeeklyCollectionPage integrates separate Today Collections view/column, entry modal, and BM verification'
);

console.log(`\nSummary: ${passed} passed, ${failed} failed\n`);
if (failed > 0) {
  process.exit(1);
}
