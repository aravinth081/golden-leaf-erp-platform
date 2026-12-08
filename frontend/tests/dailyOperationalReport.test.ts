// Regression tests for Daily Report operational separation:
// - Strictly excludes all attendance records (GPS & Gate)
// - Aggregates Group/Business/Gold collections, Pending/NC, Loan Disbursements, Fixed Deposits, Daily Closings & EOD Settlements
// - Verifies period modes (month, today, yesterday, date, all), category filters, chronological sort,
//   undated loan/FD safety, branch isolation, and zero cloud writes on read.
declare const process: any;

import { state } from './fakes/supabase';
import {
  saveMonitoredCollections,
  saveMonitoredLoans,
  type MonitoredCollection,
  type MonitoredLoan,
} from '../src/services/monitoringDataService';
import {
  getTodayStr,
  type GPSAttendanceRecord,
} from '../src/services/gpsAttendanceService';
import { businessLoanService } from '../src/services/businessLoanService';
import { goldLoanService } from '../src/services/goldLoanService';
import {
  getDailyOperationalReport,
  getDailyReport,
  getDailyAttendanceReport,
  getYesterdayStr,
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

const GPS_ATT_KEY = 'glf_gps_attendance_records';
const GATE_ATT_KEY = 'glf_attendance_records';
const COLLECTION_KEY = 'glf_monitored_collections_master';
const LOANS_KEY = 'glf_monitored_loans_master';
const FD_KEY = 'glf_fixed_deposits_cache_v1';
const DAILY_CLOSING_KEY = 'glf_daily_closings';
const EOD_SETTLEMENTS_KEY = 'glf_eod_settlements_v2';
const STAFF_KEY = 'glf_staff_profiles_master_v3';
const BRANCHES_KEY = 'golden_leaf_branches_master';

const BR_GOBI = 'BR-6805';
const BR_SATHY = 'BR-6806';

function clearOperationalState() {
  localStorage.removeItem(GPS_ATT_KEY);
  localStorage.removeItem(GATE_ATT_KEY);
  localStorage.removeItem(COLLECTION_KEY);
  localStorage.removeItem(LOANS_KEY);
  localStorage.removeItem(FD_KEY);
  localStorage.removeItem(DAILY_CLOSING_KEY);
  localStorage.removeItem(EOD_SETTLEMENTS_KEY);
  localStorage.removeItem('glf_business_loans_v1');
  localStorage.removeItem('glf_gold_loans_v1');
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
        status: 'active',
        isDeleted: false,
        createdAt: now,
        updatedAt: now,
      },
    ])
  );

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
        id: 'STF-KAVIN-1',
        fullName: 'KAVIN',
        employeeId: 'EMP-002',
        email: 'kavin@goldenleaf.finance',
        mobile: '9876543212',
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
}

function seedAttendanceRecords(targetDate: string) {
  const gps: GPSAttendanceRecord[] = [
    {
      id: 'GATT-MURUGAN',
      employeeId: 'STF-MURUGAN-1',
      employeeName: 'Murugan',
      role: 'branch_manager',
      branchId: BR_GOBI,
      branchName: 'GOBI MAIN BRANCH',
      date: targetDate,
      punchInTime: `${targetDate}T15:23:00.000Z`,
      customTime: '03:23 PM',
      punchInGPS: { lat: 11.454, lng: 77.442, address: 'Gobi Branch', accuracy: 10 },
      punchInSelfie: '',
      punchInWithinGeofence: true,
      status: 'absent',
      isLatePunch: true,
      updatedAt: new Date().toISOString(),
    },
    {
      id: 'GATT-KAVIN',
      employeeId: 'STF-KAVIN-1',
      employeeName: 'KAVIN',
      role: 'collection_agent',
      branchId: BR_SATHY,
      branchName: 'SATHYAMANGALAM',
      date: targetDate,
      punchInTime: `${targetDate}T09:10:00.000Z`,
      customTime: '09:10 AM',
      punchInGPS: { lat: 11.505, lng: 77.238, address: 'Sathy Branch', accuracy: 10 },
      punchInSelfie: '',
      punchInWithinGeofence: true,
      status: 'present',
      isLatePunch: false,
      updatedAt: new Date().toISOString(),
    },
  ];
  localStorage.setItem(GPS_ATT_KEY, JSON.stringify(gps));

  localStorage.setItem(
    GATE_ATT_KEY,
    JSON.stringify([
      {
        user_id: 'STF-GATE-99',
        userName: 'Gate Staff',
        role: 'CRO',
        branchId: BR_GOBI,
        branchName: 'GOBI MAIN BRANCH',
        date: targetDate,
        check_in_time: '09:15 AM',
        status: 'Present',
        timestamp: Date.now(),
      },
    ])
  );
}

async function runGroup1StrictAttendanceExclusion() {
  console.log('\n--- Group 1: Strict exclusion of GPS & Gate attendance from Daily Report ---');
  state.rows = [];
  state.requests = [];
  clearOperationalState();
  seedBranchesAndStaff();
  seedAttendanceRecords('2026-12-08');

  const opDec = getDailyOperationalReport({ mode: 'date', date: '2026-12-08', branchId: null });
  const compatDec = getDailyReport('2026-12-08', null);
  const attDec = getDailyAttendanceReport({ mode: 'date', date: '2026-12-08', branchId: null });

  assert(
    opDec.rows.length === 0 && compatDec.length === 0,
    `Daily Operational Report & getDailyReport return 0 attendance rows when only GPS/Gate punches exist (got ${opDec.rows.length}, ${compatDec.length})`
  );
  assert(
    attDec.rows.length >= 2 &&
      attDec.rows.some((r) => r.employeeName === 'Murugan' && r.status === 'Absent (Late Punch)') &&
      attDec.rows.some((r) => r.employeeName === 'KAVIN' && r.status === 'Present'),
    'Attendance Report continues to show Murugan (Absent Late Punch) and KAVIN (Present) separately'
  );
}

async function seedAllOperationalSources(todayYmd: string, yesterdayYmd: string) {
  state.rows = [
    {
      collection: 'business_loans',
      id: 'BL-GOBI-01',
      is_deleted: false,
      updated_at: new Date().toISOString(),
      data: {
        id: 'BL-GOBI-01',
        branchId: BR_GOBI,
        branchName: 'GOBI MAIN BRANCH',
        originatingCroId: 'EMP-007',
        originatingCroName: 'SARAVANAN',
        status: 'ACTIVE_COLLECTING',
        createdAt: '05/12/2026, 10:00:00 am',
        disbursedAt: '05/12/2026, 10:30:00 am',
        updatedAt: '05/12/2026, 10:30:00 am',
        customerName: 'Manikandan',
        businessName: 'Velan Grocery',
        collectionFrequency: 'Daily',
        sanctionedAmount: 40000,
        requestedAmount: 40000,
        exactEmiPerPeriod: 500,
        pendingOutstandingBalance: 38000,
        totalCollectedTillDate: 2000,
        collections: [
          {
            id: 'BLC-08',
            loanId: 'BL-GOBI-01',
            receiptNo: 'GLF-BL-0801',
            collectionType: 'STANDARD',
            amountPaid: 2000,
            installmentsCovered: 4,
            collectionDate: `${todayYmd}T14:30:00.000Z`,
            collectedByCroId: 'EMP-007',
            collectedByCroName: 'SARAVANAN',
            paymentMode: 'UPI',
          },
        ],
      },
    },
    {
      collection: 'gold_loans',
      id: 'GL-GOBI-01',
      is_deleted: false,
      updated_at: new Date().toISOString(),
      data: {
        id: 'GL-GOBI-01',
        branchId: BR_GOBI,
        branchName: 'GOBI MAIN BRANCH',
        status: 'ACTIVE_IN_VAULT',
        createdAt: `${yesterdayYmd}T11:00:00.000Z`,
        disbursedAt: `${yesterdayYmd}T11:15:00.000Z`,
        customerName: 'Lakshmi Devi',
        tamperProofPacketSerialNo: 'GLF-PKT-0801',
        totalNetWeightGrams: 18.5,
        sanctionedLoanAmount: 75000,
        netDisbursedAmount: 74500,
        monthlyInterestAmount: 1500,
        interestPayments: [
          {
            id: 'GLINT-01',
            receiptNo: 'GLF-GOLD-901',
            paymentDate: `${todayYmd}T11:45:00.000Z`,
            periodCoveredMonth: todayYmd.slice(0, 7),
            interestAmountPaid: 1500,
            collectedBy: 'Abirami',
            paymentMode: 'CASH',
          },
        ],
        redemption: {
          redemptionDate: '2026-12-10T16:00:00.000Z',
          totalPrincipalPaid: 75000,
          exactDayAccruedInterestPaid: 500,
          totalSettledAmount: 75500,
          receiptNo: 'GLF-REDM-902',
          releasedByBranchManager: 'Murugan',
        },
      },
    },
    {
      collection: 'gold_loans',
      id: 'GL-UNDATED-01',
      is_deleted: false,
      updated_at: new Date().toISOString(),
      data: {
        id: 'GL-UNDATED-01',
        branchId: BR_GOBI,
        branchName: 'GOBI MAIN BRANCH',
        status: 'APPRAISED_AWAITING_VAULT',
        createdAt: '',
        disbursedAt: '',
        customerName: 'Undated Gold Borrower',
        tamperProofPacketSerialNo: 'GLF-PKT-NODATE',
        totalNetWeightGrams: 10.0,
        sanctionedLoanAmount: 30000,
        interestPayments: [],
      },
    },
    {
      collection: 'business_loans',
      id: 'BL-UNDATED-01',
      is_deleted: false,
      updated_at: new Date().toISOString(),
      data: {
        id: 'BL-UNDATED-01',
        branchId: BR_GOBI,
        branchName: 'GOBI MAIN BRANCH',
        originatingCroName: 'SARAVANAN',
        status: 'SUBMITTED_BY_CRO',
        createdAt: '',
        disbursedAt: '',
        customerName: 'Undated Business Borrower',
        businessName: 'No Date Shop',
        collectionFrequency: 'Daily',
        sanctionedAmount: 15000,
        requestedAmount: 15000,
        exactEmiPerPeriod: 150,
        pendingOutstandingBalance: 15000,
        totalCollectedTillDate: 0,
        collections: [],
      },
    },
  ];

  await businessLoanService.syncFromSupabase();
  await goldLoanService.syncFromSupabase();

  const monitoredLoans: MonitoredLoan[] = [
    {
      id: 'GRP-LOAN-01',
      customerId: 'CUST-1',
      customerName: 'Selvi',
      planName: 'Mahila Pragati',
      principalAmount: 30000,
      paidAmount: 0,
      outstandingAmount: 30000,
      weeklyAmount: 600,
      tenorWeeks: 50,
      weeksCompleted: 0,
      branchId: BR_GOBI,
      branchName: 'GOBI MAIN BRANCH',
      startDate: '2026-12-03',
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
      id: 'GRP-LOAN-SATHY',
      customerId: 'CUST-2',
      customerName: 'Sathy Borrower',
      planName: 'SHG Loan',
      principalAmount: 20000,
      paidAmount: 0,
      outstandingAmount: 20000,
      weeklyAmount: 500,
      tenorWeeks: 40,
      weeksCompleted: 0,
      branchId: BR_SATHY,
      branchName: 'SATHYAMANGALAM',
      startDate: todayYmd,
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
      id: 'GRP-LOAN-UNDATED',
      customerId: 'CUST-3',
      customerName: 'Undated Group Borrower',
      planName: 'SHG Loan',
      principalAmount: 22000,
      paidAmount: 0,
      outstandingAmount: 22000,
      weeklyAmount: 550,
      tenorWeeks: 40,
      weeksCompleted: 0,
      branchId: BR_GOBI,
      branchName: 'GOBI MAIN BRANCH',
      startDate: '',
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
  saveMonitoredLoans(monitoredLoans);

  const monitoredCols: MonitoredCollection[] = [
    {
      id: 'COL-GOBI-PAID',
      receiptNumber: 'GLF-RCPT-101',
      customerId: 'CUST-1',
      customerName: 'Selvi',
      loanId: 'GRP-LOAN-01',
      areaRoute: 'Gobi Route 01',
      groupName: 'Malar Group',
      expectedAmount: 1200,
      collectedAmount: 1200,
      pendingAmount: 0,
      agentId: 'EMP-001',
      agentName: 'KANTHAN',
      branchId: BR_GOBI,
      branchName: 'GOBI MAIN BRANCH',
      date: todayYmd,
      time: '10:15 AM',
      paymentMode: 'Cash',
      status: 'collected',
    },
    {
      id: 'COL-GOBI-NC',
      receiptNumber: 'PENDING',
      customerId: 'CUST-4',
      customerName: 'Kavitha',
      loanId: 'GRP-LOAN-09',
      areaRoute: 'Gobi Route 02',
      groupName: 'Rose Group',
      expectedAmount: 850,
      collectedAmount: 0,
      pendingAmount: 850,
      agentId: 'EMP-001',
      agentName: 'KANTHAN',
      branchId: BR_GOBI,
      branchName: 'GOBI MAIN BRANCH',
      date: '2026-12-06',
      time: '11:30 AM',
      paymentMode: 'Cash',
      status: 'nc',
    },
    {
      id: 'COL-SATHY-PAID',
      receiptNumber: 'GLF-SATHY-201',
      customerId: 'CUST-2',
      customerName: 'Sathy Borrower',
      loanId: 'GRP-LOAN-SATHY',
      areaRoute: 'Sathy Route 01',
      groupName: 'Sathy Group',
      expectedAmount: 900,
      collectedAmount: 900,
      pendingAmount: 0,
      agentId: 'EMP-002',
      agentName: 'KAVIN',
      branchId: BR_SATHY,
      branchName: 'SATHYAMANGALAM',
      date: todayYmd,
      time: '09:45 AM',
      paymentMode: 'Cash',
      status: 'collected',
    },
  ];
  saveMonitoredCollections(monitoredCols);

  localStorage.setItem(
    FD_KEY,
    JSON.stringify([
      {
        id: 'FD-GOBI-01',
        fdNumber: 'GLF/FD/2026/0011',
        branchId: BR_GOBI,
        branchName: 'GOBI MAIN BRANCH',
        investorName: 'Ramasamy',
        scheme: 'cumulative',
        principal: 100000,
        valueDate: '2026-12-04',
        fundingMode: 'NEFT',
        bookedBy: 'Murugan',
        status: 'Active',
      },
      {
        id: 'FD-UNDATED',
        fdNumber: 'GLF/FD/2026/NODATE',
        branchId: BR_GOBI,
        branchName: 'GOBI MAIN BRANCH',
        investorName: 'Undated Investor',
        scheme: 'non-cumulative',
        principal: 50000,
        valueDate: '',
        paymentDate: '',
        status: 'Active',
      },
    ])
  );

  localStorage.setItem(
    DAILY_CLOSING_KEY,
    JSON.stringify([
      {
        closingId: 'DCLOSE-08',
        branchId: BR_GOBI,
        branchName: 'GOBI MAIN BRANCH',
        closingDate: todayYmd,
        status: 'CONFIRMED',
        totalCollections: 4700,
        totalPending: 0,
        collectionCount: 3,
        pendingCount: 0,
        confirmedBy: { userId: 'EMP-9430', userName: 'Murugan', role: 'branch_manager' },
        confirmedAt: `${todayYmd}T17:30:00.000Z`,
      },
    ])
  );

  localStorage.setItem(
    EOD_SETTLEMENTS_KEY,
    JSON.stringify([
      {
        id: 'EOD-GOBI-02',
        date: '2026-12-02',
        timestamp: '2026-12-02T17:45:00.000Z',
        displayTime: '02 Dec 2026, 05:45 PM',
        agentId: 'EMP-001',
        agentName: 'KANTHAN',
        branchId: BR_GOBI,
        branchName: 'GOBI MAIN BRANCH',
        centersCovered: 'Malar Center 01',
        physicalCashTotal: 1200,
        systemDigitalAmount: 2000,
        systemTotalCollected: 3200,
        upiTotalAmount: 2000,
        status: 'VERIFIED',
        verifiedBy: { userId: 'EMP-9430', userName: 'Murugan', role: 'branch_manager' },
      },
    ])
  );
}

async function runGroup2MultiSourceAggregation() {
  console.log('\n--- Group 2: Multi-source operational aggregation & totals ---');
  state.rows = [];
  state.requests = [];
  clearOperationalState();
  seedBranchesAndStaff();
  const todayYmd = getTodayStr();
  const yesterdayYmd = getYesterdayStr();
  seedAttendanceRecords(todayYmd);
  await seedAllOperationalSources(todayYmd, yesterdayYmd);

  const gobiAll = getDailyOperationalReport({
    mode: 'all',
    branchId: BR_GOBI,
    sortOrder: 'asc',
  });

  const types = new Set(gobiAll.rows.map((r) => r.activityType));
  assert(
    !gobiAll.rows.some((r) => /attendance|punch/i.test(r.activityType)) &&
      !gobiAll.rows.some((r) => r.party === 'Murugan' && r.reference === 'STF-MURUGAN-1') &&
      !gobiAll.rows.some((r) => r.party === 'Gate Staff'),
    'operational ledger strictly excludes every attendance/punch record despite live GPS & Gate caches'
  );
  assert(
    types.has('Group Loan Collection') &&
      types.has('Business Loan Collection') &&
      types.has('Gold Loan Collection') &&
      types.has('Pending Collection') &&
      types.has('Group Loan Disbursed') &&
      types.has('Business Loan Disbursed') &&
      types.has('Gold Loan Disbursed') &&
      types.has('Fixed Deposit Booked') &&
      types.has('Daily Closing') &&
      types.has('EOD Cash Settlement'),
    `includes all 10 operational activity types across Collections, Pending, Loans, FDs, Closings & EOD (got ${Array.from(types).join(', ')})`
  );

  // Check exact Gobi totals:
  // Collections: 1200 (Group) + 2000 (Business) + 1500 (Gold Interest) + 75500 (Gold Redemption) = 80200
  // Disbursed: 30000 (Group) + 40000 (Business) + 75000 (Gold) = 145000
  // Pending: 850
  // FD: 100000
  // Closings: 2 (Daily Closing + EOD Settlement)
  assert(
    gobiAll.totals.collectionsAmount === 80200 &&
      gobiAll.totals.collectionsCount === 4 &&
      gobiAll.totals.disbursedAmount === 145000 &&
      gobiAll.totals.disbursedCount === 3 &&
      gobiAll.totals.pendingAmount === 850 &&
      gobiAll.totals.pendingCount === 1 &&
      gobiAll.totals.fdAmount === 100000 &&
      gobiAll.totals.fdCount === 1 &&
      gobiAll.totals.closingsCount === 2,
    `exact operational totals for Gobi (col=${gobiAll.totals.collectionsAmount}, disb=${gobiAll.totals.disbursedAmount}, pend=${gobiAll.totals.pendingAmount}, fd=${gobiAll.totals.fdAmount}, closings=${gobiAll.totals.closingsCount})`
  );

  const summaryToday = gobiAll.dailySummaries.find((d) => d.rawDate === todayYmd);
  assert(
    Boolean(summaryToday) &&
      summaryToday!.collectionsAmount === 4700 &&
      summaryToday!.collectionsCount === 3 &&
      summaryToday!.closingsCount === 1,
    `today (${todayYmd}) dailySummary accurately reflects 3 collection receipts totaling 4700 and 1 closing`
  );
}

async function runGroup3ModesCategoriesAndSorting() {
  console.log('\n--- Group 3: Period modes, category filters & chronological sort ---');
  const todayYmd = getTodayStr();
  const yesterdayYmd = getYesterdayStr();

  const todayRes = getDailyOperationalReport({ mode: 'today', branchId: BR_GOBI });
  assert(
    todayRes.rows.length > 0 && todayRes.rows.every((r) => r.rawDate === todayYmd),
    `today mode filters strictly to ${todayYmd}`
  );

  const yestRes = getDailyOperationalReport({ mode: 'yesterday', branchId: BR_GOBI });
  assert(
    yestRes.rows.length === 1 &&
      yestRes.rows.every((r) => r.rawDate === yesterdayYmd) &&
      yestRes.rows[0].activityType === 'Gold Loan Disbursed',
    `yesterday mode returns Gold Loan Disbursed on ${yesterdayYmd}`
  );

  const dec06Res = getDailyOperationalReport({
    mode: 'date',
    date: '2026-12-06',
    branchId: BR_GOBI,
  });
  assert(
    dec06Res.rows.length === 1 &&
      dec06Res.rows[0].category === 'pending' &&
      dec06Res.rows[0].amount === 850,
    'date mode (2026-12-06) isolates the Pending Collection row'
  );

  const fdOnly = getDailyOperationalReport({
    mode: 'all',
    branchId: BR_GOBI,
    categoryFilter: 'fd',
  });
  assert(
    fdOnly.rows.length === 1 &&
      fdOnly.rows[0].category === 'fd' &&
      fdOnly.rows[0].reference === 'GLF/FD/2026/0011',
    'categoryFilter="fd" isolates only Fixed Deposit rows'
  );

  const ascDates = getDailyOperationalReport({
    mode: 'all',
    branchId: BR_GOBI,
    sortOrder: 'asc',
  }).rows.map((r) => r.rawDate);
  const descDates = getDailyOperationalReport({
    mode: 'all',
    branchId: BR_GOBI,
    sortOrder: 'desc',
  }).rows.map((r) => r.rawDate);

  const isAscSorted = ascDates.every((d, i) => i === 0 || ascDates[i - 1] <= d);
  const isDescSorted = descDates.every((d, i) => i === 0 || descDates[i - 1] >= d);
  assert(isAscSorted && isDescSorted, 'chronological asc and desc ordering are strictly monotonic');
}

async function runGroup4UndatedSafety() {
  console.log('\n--- Group 4: Undated loan & FD records do not leak onto today ---');
  const gobiAll = getDailyOperationalReport({ mode: 'all', branchId: BR_GOBI });
  assert(
    !gobiAll.rows.some((r) => r.party.includes('Undated')),
    'loans & FDs with empty date strings never default to today and never leak into Daily Report'
  );
}

async function runGroup5BranchIsolationAndReadPurity() {
  console.log('\n--- Group 5: Branch isolation & zero cloud writes on read ---');
  const gobiAll = getDailyOperationalReport({ mode: 'all', branchId: BR_GOBI });
  const sathyAll = getDailyOperationalReport({ mode: 'all', branchId: BR_SATHY });

  assert(
    !gobiAll.rows.some((r) => r.branchId === BR_SATHY) &&
      sathyAll.rows.length === 2 &&
      sathyAll.rows.every((r) => r.branchId === BR_SATHY),
    `BR-6805 & BR-6806 are strictly isolated (Sathy rows=${sathyAll.rows.length})`
  );

  state.requests = [];
  getDailyOperationalReport({ mode: 'month', month: '2026-12', branchId: BR_GOBI });
  getDailyOperationalReport({ mode: 'all', branchId: null });
  getDailyReport('today', BR_GOBI);
  const writeOps = state.requests.filter((r) => r.op !== 'select');
  assert(
    writeOps.length === 0,
    `Daily Operational Report performs 0 cloud writes (got ${writeOps.length})`
  );
}

async function main() {
  console.log('\n=== Daily Operational Report & Attendance Separation Tests ===');
  await runGroup1StrictAttendanceExclusion();
  await runGroup2MultiSourceAggregation();
  await runGroup3ModesCategoriesAndSorting();
  await runGroup4UndatedSafety();
  await runGroup5BranchIsolationAndReadPurity();

  console.log(`\n=== ${passed} passed, ${failed} failed ===`);
  process.exit(failed ? 1 : 0);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
