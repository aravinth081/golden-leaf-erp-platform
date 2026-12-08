// Regression tests for Branch Report real staff/manager counts & portfolio breakdown,
// Daily Branch EOD Report (Collections, Pending, Group/Gold/Business loans), interactive Monthly Calendar,
// EOD snapshot persistence, cloud round-trip & strict read-path purity.
declare const process: any;

import { state } from './fakes/supabase';
import {
  saveMonitoredCollections,
  saveMonitoredLoans,
  type MonitoredCollection,
  type MonitoredLoan,
} from '../src/services/monitoringDataService';
import { businessLoanService } from '../src/services/businessLoanService';
import { goldLoanService } from '../src/services/goldLoanService';
import { getBranchReport } from '../src/services/reportsDataService';
import {
  DAILY_BRANCH_EOD_STORAGE_KEY,
  getDailyBranchEODReport,
  getMonthlyBranchEODCalendar,
  saveDailyBranchEODSnapshot,
  fetchDailyBranchEODSnapshotsFromSupabase,
} from '../src/services/dailyBranchEodService';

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

const COLLECTION_KEY = 'glf_monitored_collections_master';
const LOANS_KEY = 'glf_monitored_loans_master';
const STAFF_KEY = 'glf_staff_profiles_master_v3';
const EMPLOYEES_KEY = 'glf_pdf_strict_employees_master';
const BRANCHES_KEY = 'golden_leaf_branches_master';
const DAILY_CLOSING_KEY = 'glf_daily_closings';

const BR_GOBI = 'BR-6805';
const BR_SATHY = 'BR-6806';

function clearBranchEodState() {
  localStorage.removeItem(COLLECTION_KEY);
  localStorage.removeItem(LOANS_KEY);
  localStorage.removeItem(DAILY_BRANCH_EOD_STORAGE_KEY);
  localStorage.removeItem(DAILY_CLOSING_KEY);
}

function seedBranchesAndStaff() {
  const now = new Date().toISOString();
  localStorage.setItem(
    BRANCHES_KEY,
    JSON.stringify([
      {
        id: BR_GOBI,
        companyId: 'GLF-COMP-01',
        code: 'GL-BR-002',
        name: 'GOBI MAIN BRANCH',
        address: 'Erode Main Road',
        city: 'ERODE',
        state: 'Tamil Nadu',
        pincode: '638452',
        phone: '9876543210',
        email: 'gobi@goldenleaf.finance',
        geoLocation: { latitude: 11.454, longitude: 77.442 },
        geofenceRadius: 200,
        manager: 'Unassigned',
        totalEmployees: 0,
        status: 'active',
        isDeleted: false,
        createdAt: now,
        updatedAt: now,
      },
      {
        id: BR_SATHY,
        companyId: 'GLF-COMP-01',
        code: 'GL-BR-003',
        name: 'SATHYAMANGALAM',
        address: 'Bazaar Street',
        city: 'Sathyamangalam',
        state: 'Tamil Nadu',
        pincode: '638401',
        phone: '9876543299',
        email: 'sathy@goldenleaf.finance',
        geoLocation: { latitude: 11.505, longitude: 77.238 },
        geofenceRadius: 200,
        manager: 'Unassigned',
        totalEmployees: 0,
        status: 'active',
        isDeleted: false,
        createdAt: now,
        updatedAt: now,
      },
    ])
  );

  // Staff profiles (v3) + legacy employees master
  localStorage.setItem(
    STAFF_KEY,
    JSON.stringify([
      {
        id: 'STF-MURUGAN-1',
        fullName: 'Murugan',
        employeeId: 'EMP-9430',
        email: 'murugan@goldenleaf.finance',
        mobile: '9876543211',
        role: 'BRANCH_MANAGER',
        branchId: BR_GOBI,
        branchName: 'GOBI MAIN BRANCH',
        username: 'murugan.bm',
        passwordHash: 'hash',
        status: 'active',
        mustChangePassword: false,
        createdBy: 'admin',
        createdAt: now,
        updatedAt: now,
        deletedAt: null,
      },
      {
        id: 'STF-ABIRAMI-1',
        fullName: 'Abirami',
        employeeId: 'EMP-2312',
        email: 'abirami@goldenleaf.finance',
        mobile: '9876543212',
        role: 'CREDIT_MANAGER',
        branchId: BR_GOBI,
        branchName: 'GOBI MAIN BRANCH',
        username: 'abirami.cm',
        passwordHash: 'hash',
        status: 'active',
        mustChangePassword: false,
        createdBy: 'admin',
        createdAt: now,
        updatedAt: now,
        deletedAt: null,
      },
      {
        id: 'STF-KAVIN-1',
        fullName: 'KAVIN',
        employeeId: 'EMP-002',
        email: 'kavin@goldenleaf.finance',
        mobile: '9876543213',
        role: 'CRO',
        branchId: BR_SATHY,
        branchName: 'SATHYAMANGALAM',
        username: 'kavin.cro',
        passwordHash: 'hash',
        status: 'active',
        mustChangePassword: false,
        createdBy: 'admin',
        createdAt: now,
        updatedAt: now,
        deletedAt: null,
      },
    ])
  );

  localStorage.setItem(
    EMPLOYEES_KEY,
    JSON.stringify([
      {
        id: 'EMP-001',
        name: 'KANTHAN',
        role: 'collection_agent',
        branchId: BR_GOBI,
        branchName: 'GOBI MAIN BRANCH',
        status: 'active',
      },
    ])
  );
}

async function seedMultiDateActivity() {
  state.rows = [
    {
      collection: 'business_loans',
      id: 'BL-DEC-08',
      is_deleted: false,
      updated_at: new Date().toISOString(),
      data: {
        id: 'BL-DEC-08',
        branchId: BR_GOBI,
        branchName: 'GOBI MAIN BRANCH',
        originatingCroId: 'EMP-007',
        originatingCroName: 'SARAVANAN',
        status: 'ACTIVE_COLLECTING',
        createdAt: '08/12/2026, 10:00:00 am',
        disbursedAt: '08/12/2026, 10:30:00 am',
        updatedAt: '08/12/2026, 10:30:00 am',
        customerName: 'Manikandan',
        businessName: 'Velan Grocery',
        collectionFrequency: 'Daily',
        sanctionedAmount: 50000,
        requestedAmount: 50000,
        exactEmiPerPeriod: 550,
        pendingOutstandingBalance: 48900,
        totalCollectedTillDate: 1100,
        collections: [
          {
            id: 'BLC-08',
            loanId: 'BL-DEC-08',
            receiptNo: 'GLF-BL-0801',
            collectionType: 'STANDARD',
            amountPaid: 1100,
            installmentsCovered: 2,
            collectionDate: '08/12/2026, 04:15:00 pm',
            collectedByCroId: 'EMP-007',
            collectedByCroName: 'SARAVANAN',
            paymentMode: 'UPI',
          },
        ],
      },
    },
    {
      collection: 'business_loans',
      id: 'BL-NOV-23',
      is_deleted: false,
      updated_at: new Date().toISOString(),
      data: {
        id: 'BL-NOV-23',
        branchId: BR_GOBI,
        branchName: 'GOBI MAIN BRANCH',
        originatingCroId: 'EMP-007',
        originatingCroName: 'SARAVANAN',
        status: 'SUBMITTED_BY_CRO',
        createdAt: '23/11/2026, 08:13:00 am',
        customerName: 'Old Nov Borrower',
        businessName: 'Nov Store',
        collectionFrequency: 'Daily',
        sanctionedAmount: 25000,
        requestedAmount: 25000,
        exactEmiPerPeriod: 275,
        pendingOutstandingBalance: 25000,
        totalCollectedTillDate: 0,
        collections: [],
      },
    },
    {
      collection: 'gold_loans',
      id: 'GL-DEC-08',
      is_deleted: false,
      updated_at: new Date().toISOString(),
      data: {
        id: 'GL-DEC-08',
        branchId: BR_GOBI,
        branchName: 'GOBI MAIN BRANCH',
        status: 'ACTIVE_IN_VAULT',
        createdAt: '08/12/2026, 11:00:00 am',
        disbursedAt: '08/12/2026, 11:20:00 am',
        customerName: 'Lakshmi Devi',
        tamperProofPacketSerialNo: 'GLF-PKT-0801',
        totalNetWeightGrams: 18.5,
        sanctionedLoanAmount: 75000,
        netDisbursedAmount: 74500,
        monthlyInterestAmount: 1500,
        interestPayments: [
          {
            id: 'GINT-08',
            receiptNo: 'GLF-GL-0801',
            paymentDate: '08/12/2026, 02:10:00 pm',
            periodCoveredMonth: 'Dec 2026',
            interestAmountPaid: 1500,
            collectedBy: 'Abirami',
            paymentMode: 'CASH',
          },
        ],
      },
    },
    {
      collection: 'gold_loans',
      id: 'GL-SATHY-05',
      is_deleted: false,
      updated_at: new Date().toISOString(),
      data: {
        id: 'GL-SATHY-05',
        branchId: BR_SATHY,
        branchName: 'SATHYAMANGALAM',
        status: 'ACTIVE_IN_VAULT',
        createdAt: '05/12/2026, 10:00:00 am',
        disbursedAt: '05/12/2026, 10:15:00 am',
        customerName: 'Sathy Gold Cust',
        tamperProofPacketSerialNo: 'GLF-PKT-0501',
        totalNetWeightGrams: 12.0,
        sanctionedLoanAmount: 40000,
        netDisbursedAmount: 39800,
        monthlyInterestAmount: 800,
        interestPayments: [],
      },
    },
  ];

  await businessLoanService.syncFromSupabase();
  await goldLoanService.syncFromSupabase();

  const groupLoans: MonitoredLoan[] = [
    {
      id: 'LN-GL-DEC08',
      customerId: 'CUST-001',
      customerName: 'Selvi Natarajan',
      branchId: BR_GOBI,
      branchName: 'GOBI MAIN BRANCH',
      planName: '20-Week SHG Plan',
      principalAmount: 30000,
      paidAmount: 0,
      outstandingAmount: 30000,
      weeklyAmount: 1500,
      tenorWeeks: 20,
      weeksCompleted: 0,
      startDate: '2026-12-08',
      status: 'Active',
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
      id: 'LN-GL-DEC01',
      customerId: 'CUST-002',
      customerName: 'Mala Sengodan',
      branchId: BR_GOBI,
      branchName: 'GOBI MAIN BRANCH',
      planName: '20-Week SHG Plan',
      principalAmount: 20000,
      paidAmount: 2500,
      outstandingAmount: 17500,
      weeklyAmount: 1000,
      tenorWeeks: 20,
      weeksCompleted: 1,
      startDate: '2026-12-01',
      status: 'Active',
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
  saveMonitoredLoans(groupLoans);

  const cols: MonitoredCollection[] = [
    {
      id: 'COL-DEC01-1',
      customerId: 'CUST-002',
      customerName: 'Mala Sengodan',
      branchId: BR_GOBI,
      branchName: 'GOBI MAIN BRANCH',
      areaRoute: 'Route A',
      groupName: 'Kaveri SHG',
      loanId: 'LN-GL-DEC01',
      expectedAmount: 2500,
      collectedAmount: 2500,
      pendingAmount: 0,
      agentName: 'KANTHAN',
      agentId: 'EMP-001',
      date: '2026-12-01',
      time: '09:45 AM',
      status: 'collected',
      paymentMode: 'Cash',
      receiptNumber: 'RCP-DEC01-1',
    },
    {
      id: 'COL-DEC05-P',
      customerId: 'CUST-S1',
      customerName: 'Rani Sathy',
      branchId: BR_SATHY,
      branchName: 'SATHYAMANGALAM',
      areaRoute: 'Sathy West',
      groupName: 'Sathy SHG',
      loanId: 'LN-S1',
      expectedAmount: 4000,
      collectedAmount: 1000,
      pendingAmount: 3000,
      agentName: 'KAVIN',
      agentId: 'EMP-002',
      date: '2026-12-05',
      time: '11:00 AM',
      status: 'partial',
      paymentMode: 'Cash',
      receiptNumber: 'RCP-DEC05-S1',
    },
    {
      id: 'COL-DEC08-C1',
      customerId: 'CUST-001',
      customerName: 'Selvi Natarajan',
      branchId: BR_GOBI,
      branchName: 'GOBI MAIN BRANCH',
      areaRoute: 'Route B',
      groupName: 'Bhavani SHG',
      loanId: 'LN-GL-DEC08',
      expectedAmount: 3000,
      collectedAmount: 3000,
      pendingAmount: 0,
      agentName: 'KANTHAN',
      agentId: 'EMP-001',
      date: '2026-12-08',
      time: '10:15 AM',
      status: 'collected',
      paymentMode: 'Cash',
      receiptNumber: 'RCP-DEC08-C1',
    },
    {
      id: 'COL-DEC08-P1',
      customerId: 'CUST-003',
      customerName: 'Poongodi',
      branchId: BR_GOBI,
      branchName: 'GOBI MAIN BRANCH',
      areaRoute: 'Route B',
      groupName: 'Bhavani SHG',
      loanId: 'LN-GL-009',
      expectedAmount: 2000,
      collectedAmount: 0,
      pendingAmount: 2000,
      agentName: 'KANTHAN',
      agentId: 'EMP-001',
      date: '2026-12-08',
      time: '12:00 PM',
      status: 'nc',
      paymentMode: 'Pending',
      receiptNumber: 'Pending',
    },
  ];
  saveMonitoredCollections(cols);

  localStorage.setItem(
    DAILY_CLOSING_KEY,
    JSON.stringify([
      {
        closingId: 'EOD-GOBI-20261208',
        branchId: BR_GOBI,
        branchName: 'GOBI MAIN BRANCH',
        closingDate: '2026-12-08',
        status: 'CONFIRMED',
        totalCollections: 5600,
        totalPending: 2000,
        collectionCount: 3,
        pendingCount: 1,
        confirmedBy: { userId: 'STF-MURUGAN-1', userName: 'Murugan', role: 'branch_manager' },
        confirmedAt: new Date().toISOString(),
      },
    ])
  );
}

async function runGroup1BranchReportStaffAndPortfolio() {
  console.log('\n--- Group 1: Branch Report real staff counts, manager & multi-vertical totals ---');
  state.rows = [];
  state.requests = [];
  clearBranchEodState();
  seedBranchesAndStaff();
  await seedMultiDateActivity();

  const branchReport = getBranchReport(null);
  const gobi = branchReport.find((b) => b.code === 'GL-BR-002');
  const sathy = branchReport.find((b) => b.code === 'GL-BR-003');

  assert(
    Boolean(gobi) && gobi!.totalEmployees === 3 && gobi!.manager === 'Murugan',
    `GOBI resolves 3 real staff (not 0!) & Manager Murugan (got staff=${gobi?.totalEmployees}, mgr=${gobi?.manager})`
  );
  assert(
    Boolean(sathy) && sathy!.totalEmployees === 1,
    `SATHYAMANGALAM resolves 1 real staff KAVIN (got ${sathy?.totalEmployees})`
  );
  assert(
    gobi!.totalCollections === 8100 && gobi!.pendingCollections === 2000,
    `GOBI Branch Report sums all collections (8100) & pending (2000) accurately (got c=${gobi?.totalCollections}, p=${gobi?.pendingCollections})`
  );
  assert(
    gobi!.groupLoansCount === 2 &&
      gobi!.groupLoansAmount === 50000 &&
      gobi!.goldLoansCount === 1 &&
      gobi!.goldLoansAmount === 75000 &&
      gobi!.businessLoansCount === 2 &&
      gobi!.businessLoansAmount === 75000,
    'GOBI Branch Report breaks down Group, Gold, and Business loan counts & amounts accurately'
  );
}

async function runGroup2DailyBranchEodReport() {
  console.log('\n--- Group 2: Daily Branch EOD Report for clicked date (2026-12-08) ---');

  const dec08 = getDailyBranchEODReport('2026-12-08', BR_GOBI);
  assert(
    dec08.totals.collectionsAmount === 5600 &&
      dec08.totals.collectionsCount === 3 &&
      dec08.totals.cashCollections === 4500 &&
      dec08.totals.digitalCollections === 1100,
    `2026-12-08 aggregates Group (3000) + Gold (1500) + Business (1100) = 5600 cleanly (got ${dec08.totals.collectionsAmount})`
  );
  assert(
    dec08.totals.pendingAmount === 2000 && dec08.totals.pendingCount === 1,
    `2026-12-08 computes Pending = 2000 across 1 account (got ${dec08.totals.pendingAmount})`
  );
  assert(
    dec08.totals.newGroupLoansCount === 1 &&
      dec08.totals.newGroupLoansAmount === 30000 &&
      dec08.totals.goldLoansCount === 1 &&
      dec08.totals.goldLoansAmount === 75000 &&
      dec08.totals.businessLoansCount === 1 &&
      dec08.totals.businessLoansAmount === 50000 &&
      dec08.totals.totalNewLoansCount === 3 &&
      dec08.totals.totalNewLoansAmount === 155000,
    '2026-12-08 isolates loans originated on Dec 08 (excludes Nov 23 BL) across Group/Gold/Business'
  );
  assert(
    dec08.branchRows.length === 1 && dec08.branchRows[0].eodStatus === 'EOD Confirmed',
    `2026-12-08 marks GOBI status as "EOD Confirmed" when closing exists (got ${dec08.branchRows[0]?.eodStatus})`
  );
}

async function runGroup3MonthlyCalendarAndBranchIsolation() {
  console.log('\n--- Group 3: Monthly Branch EOD Calendar & branch isolation ---');

  const calGobi = getMonthlyBranchEODCalendar('2026-12', BR_GOBI);
  const expectedFirstWeekday = new Date(2026, 11, 1).getDay();

  assert(
    calGobi.daysInMonth === 31 &&
      calGobi.days.length === 31 &&
      calGobi.firstWeekday === expectedFirstWeekday,
    `December 2026 calendar has 31 days & exact firstWeekday=${expectedFirstWeekday}`
  );

  const day1 = calGobi.days.find((d) => d.dayNumber === 1);
  const day5 = calGobi.days.find((d) => d.dayNumber === 5);
  const day8 = calGobi.days.find((d) => d.dayNumber === 8);

  assert(
    Boolean(day1?.hasActivity) &&
      day1!.collectionsAmount === 2500 &&
      day1!.newGroupLoansCount === 1,
    'Dec 01 calendar cell reflects 2500 collection & 1 new Group Loan'
  );
  assert(
    !day5?.hasActivity && day5?.collectionsAmount === 0 && day5?.goldLoansCount === 0,
    'Dec 05 stays clean on GOBI calendar (isolates out SATHYAMANGALAM loan & collection)'
  );
  assert(
    Boolean(day8?.hasActivity) &&
      day8!.eodConfirmed === true &&
      day8!.collectionsAmount === 5600 &&
      day8!.pendingAmount === 2000 &&
      day8!.totalNewLoansCount === 3,
    'Dec 08 calendar cell reflects EOD Confirmed dot, 5600 collected, 2000 pending, 3 new loans'
  );
  assert(
    calGobi.totals.collectionsAmount === 8100 &&
      calGobi.totals.pendingAmount === 2000 &&
      calGobi.totals.totalNewLoansCount === 4 &&
      calGobi.activeDays === 2,
    'Monthly GOBI totals aggregate Dec 01 + Dec 08 cleanly across all 31 calendar days'
  );

  const calSathy = getMonthlyBranchEODCalendar('2026-12', BR_SATHY);
  const sathyDay5 = calSathy.days.find((d) => d.dayNumber === 5);
  assert(
    Boolean(sathyDay5?.hasActivity) &&
      sathyDay5!.collectionsAmount === 1000 &&
      sathyDay5!.pendingAmount === 3000 &&
      sathyDay5!.goldLoansCount === 1,
    'SATHYAMANGALAM Dec 05 cell reflects 1000 collection, 3000 pending, and 1 Gold Loan'
  );
}

async function runGroup4SnapshotCloudRoundTripAndReadPurity() {
  console.log('\n--- Group 4: Auto EOD snapshot cloud round-trip & read-path purity ---');

  state.rows = [];
  state.requests = [];

  const snap = saveDailyBranchEODSnapshot('2026-12-01');
  await new Promise((r) => setTimeout(r, 20));

  assert(
    snap.id === 'EOD-BRANCH-2026-12-01' && snap.totals.collectionsAmount === 2500,
    'saveDailyBranchEODSnapshot builds compact 2026-12-01 snapshot'
  );

  // Clear local EOD snapshot cache to test Admin cloud restore
  localStorage.removeItem(DAILY_BRANCH_EOD_STORAGE_KEY);
  state.requests = [];
  const cloudSnaps = await fetchDailyBranchEODSnapshotsFromSupabase(true);
  const fetchWrites = state.requests.filter((r) => r.op !== 'select');

  assert(
    fetchWrites.length === 0 && cloudSnaps.some((s) => s.rawDate === '2026-12-01'),
    'fetchDailyBranchEODSnapshotsFromSupabase restores snapshot with 0 cloud writes'
  );

  const calAfterSnap = getMonthlyBranchEODCalendar('2026-12', BR_GOBI);
  const day1AfterSnap = calAfterSnap.days.find((d) => d.dayNumber === 1);
  assert(
    Boolean(day1AfterSnap?.hasSavedSnapshot) && day1AfterSnap?.eodStatus === 'EOD Generated',
    'Saved EOD snapshot surfaces as "EOD Generated" on the calendar date cell'
  );

  // Verify ALL read APIs perform 0 cloud writes
  state.requests = [];
  getBranchReport(null);
  getDailyBranchEODReport('2026-12-08', BR_GOBI);
  getMonthlyBranchEODCalendar('2026-12', BR_GOBI);
  const readWrites = state.requests.filter((r) => r.op !== 'select');
  assert(
    readWrites.length === 0,
    `Branch Report, Daily EOD Report & Monthly Calendar reads perform 0 cloud writes (got ${readWrites.length})`
  );
}

async function main() {
  console.log('\n=== Daily Branch EOD Calendar & Branch Report Tests ===');
  await runGroup1BranchReportStaffAndPortfolio();
  await runGroup2DailyBranchEodReport();
  await runGroup3MonthlyCalendarAndBranchIsolation();
  await runGroup4SnapshotCloudRoundTripAndReadPurity();

  console.log(`\n=== ${passed} passed, ${failed} failed ===`);
  process.exit(failed ? 1 : 0);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
