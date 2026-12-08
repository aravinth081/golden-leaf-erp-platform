// Regression tests for Daily Overall Report (All-Branch Combined + Branch-by-Branch breakdown,
// New Customer vs Old Customer Renewal classification, Present-Day live updates across all reports,
// customer cloud fetch, branch isolation & strict read-path purity).
declare const process: any;

import { state } from './fakes/supabase';
import { invalidateBranchesCache } from '../src/services/branchService';
import {
  saveMonitoredCollections,
  saveMonitoredLoans,
  saveMonitoredCustomers,
  fetchMonitoredCustomersFromSupabase,
  type MonitoredCollection,
  type MonitoredLoan,
  type MonitoredCustomer,
} from '../src/services/monitoringDataService';
import { getTodayStr, type GPSAttendanceRecord } from '../src/services/gpsAttendanceService';
import { businessLoanService } from '../src/services/businessLoanService';
import { goldLoanService } from '../src/services/goldLoanService';
import {
  getDailyOverallReport,
  getDailyOperationalReport,
  getTodayLivePulse,
  getCustomerReport,
  getMonthlyReport,
  getPendingReport,
  getOutstandingReport,
  getLoanReport,
  getEmployeeReport,
  getBranchReport,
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
const CUSTOMERS_KEY = 'glf_monitored_customers_master';
const REG_CUSTOMERS_KEY = 'glf_registered_customers_master';
const STAFF_KEY = 'glf_staff_profiles_master_v3';
const EMPLOYEES_KEY = 'glf_pdf_strict_employees_master';
const BRANCHES_KEY = 'golden_leaf_branches_master';
const FD_KEY = 'glf_fixed_deposits_cache_v1';
const DAILY_CLOSING_KEY = 'glf_daily_closings';
const EOD_SETTLEMENTS_KEY = 'glf_eod_settlements_v2';

const BR_GOBI = 'BR-6805';
const BR_SATHY = 'BR-6806';

function clearAllState() {
  invalidateBranchesCache();
  localStorage.removeItem(GPS_ATT_KEY);
  localStorage.removeItem(GATE_ATT_KEY);
  localStorage.removeItem(COLLECTION_KEY);
  localStorage.removeItem(LOANS_KEY);
  localStorage.removeItem(CUSTOMERS_KEY);
  localStorage.removeItem(REG_CUSTOMERS_KEY);
  localStorage.removeItem(EMPLOYEES_KEY);
  localStorage.removeItem(FD_KEY);
  localStorage.removeItem(DAILY_CLOSING_KEY);
  localStorage.removeItem(EOD_SETTLEMENTS_KEY);
  localStorage.removeItem('glf_business_loans_v2');
  localStorage.removeItem('glf_gold_loans_v1');
}

function seedBranchesAndStaff(todayYmd: string) {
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
        fullName: 'Kavin',
        employeeId: 'EMP-002',
        email: 'kavin@goldenleaf.finance',
        mobile: '9876543212',
        role: 'BRANCH_MANAGER',
        branchId: BR_SATHY,
        branchName: 'SATHYAMANGALAM',
        username: 'kavin.bm',
        passwordHash: 'hash',
        status: 'active',
        mustChangePassword: false,
        createdBy: 'admin',
        createdAt: now,
        updatedAt: now,
        deletedAt: null,
      },
      {
        id: 'STF-TODAY-NEW',
        fullName: 'Priya Today',
        employeeId: 'EMP-NEW-TODAY',
        email: 'priya@goldenleaf.finance',
        mobile: '9876543999',
        role: 'CRO',
        branchId: BR_GOBI,
        branchName: 'GOBI MAIN BRANCH',
        username: 'priya.cro',
        passwordHash: 'hash',
        status: 'active',
        mustChangePassword: false,
        createdBy: 'admin',
        createdAt: `${todayYmd}T09:05:00.000Z`,
        updatedAt: `${todayYmd}T09:05:00.000Z`,
        deletedAt: null,
      },
    ])
  );

  const gps: GPSAttendanceRecord[] = [
    {
      id: 'GATT-PRIYA-TODAY',
      employeeId: 'STF-TODAY-NEW',
      employeeName: 'Priya Today',
      role: 'collection_agent',
      branchId: BR_GOBI,
      branchName: 'GOBI MAIN BRANCH',
      date: todayYmd,
      punchInTime: `${todayYmd}T09:10:00.000Z`,
      customTime: '09:10 AM',
      punchInGPS: { lat: 11.454, lng: 77.442, address: 'Gobi Branch', accuracy: 10 },
      punchInSelfie: '',
      punchInWithinGeofence: true,
      status: 'present',
      isLatePunch: false,
      updatedAt: now,
    },
  ];
  localStorage.setItem(GPS_ATT_KEY, JSON.stringify(gps));
}

async function seedMultiBranchTodayScenario(todayYmd: string) {
  const customers: MonitoredCustomer[] = [
    {
      id: 'CUST-OLD-1',
      name: 'Selvi Old',
      phone: '9800000001',
      branchId: BR_GOBI,
      branchName: 'GOBI MAIN BRANCH',
      centerName: 'Center 01',
      groupName: 'Malar Group',
      address: 'Gobi Main Road',
      city: 'Erode',
      state: 'Tamil Nadu',
      pincode: '638452',
      aadhaarNumber: '111122223333',
      aadhaarFrontAvailable: true,
      aadhaarBackAvailable: true,
      panNumber: 'AAAAA1111A',
      voterId: 'VOT001',
      customerPhotoAvailable: true,
      nomineePhotoAvailable: true,
      nomineeName: 'Raju',
      nomineeRelation: 'Spouse',
      nomineePhone: '9800000099',
      kycStatus: 'Verified',
      status: 'Active',
      registrationDate: '2026-11-10',
      history: [],
    },
    {
      id: 'CUST-NEW-1',
      name: 'Anitha New',
      phone: '9800000002',
      branchId: BR_GOBI,
      branchName: 'GOBI MAIN BRANCH',
      centerName: 'Center 02',
      groupName: 'Rose Group',
      address: 'Gobi Cross St',
      city: 'Erode',
      state: 'Tamil Nadu',
      pincode: '638452',
      aadhaarNumber: '444455556666',
      aadhaarFrontAvailable: true,
      aadhaarBackAvailable: true,
      panNumber: 'BBBBB2222B',
      voterId: 'VOT002',
      customerPhotoAvailable: true,
      nomineePhotoAvailable: true,
      nomineeName: 'Kumar',
      nomineeRelation: 'Spouse',
      nomineePhone: '9800000098',
      kycStatus: 'Verified',
      status: 'Active',
      registrationDate: todayYmd,
      history: [],
    },
  ];
  saveMonitoredCustomers(customers);

  localStorage.setItem(
    REG_CUSTOMERS_KEY,
    JSON.stringify([
      {
        id: 'CUST-REG-TODAY',
        fullName: 'Deepa Registered Today',
        groupName: 'Lotus SHG',
        primaryMobile: '9800000003',
        branchId: BR_SATHY,
        branchName: 'SATHYAMANGALAM',
        status: 'Active',
        registrationDate: todayYmd,
      },
    ])
  );

  // Loans:
  // 1) Old historical Group Loan for CUST-OLD-1 (2026-11-15) -> Closed
  // 2) Today Group Loan for CUST-NEW-1 -> New Customer (25,000, GOBI)
  // 3) Today Group Loan for CUST-OLD-1 (Cycle 2) -> Renewal (Old Customer) (30,000, GOBI)
  // 4) Today Business Loan matching CUST-OLD-1 mobile '9800000001' -> Renewal (Old Customer) (50,000, GOBI)
  // 5) Today Business Loan for new Sathy borrower -> New Customer (40,000, SATHY)
  // 6) Today Gold Loan for Sathy with Renewal plan -> Renewal (Old Customer) (60,000, SATHY)
  // 7) Today Gold Loan for Gobi brand-new borrower -> New Customer (45,000, GOBI)
  const loans: MonitoredLoan[] = [
    {
      id: 'GRP-OLD-NOV',
      customerId: 'CUST-OLD-1',
      customerName: 'Selvi Old',
      branchId: BR_GOBI,
      branchName: 'GOBI MAIN BRANCH',
      planName: 'Mahila Cycle 1',
      principalAmount: 20000,
      paidAmount: 20000,
      outstandingAmount: 0,
      weeklyAmount: 500,
      tenorWeeks: 40,
      weeksCompleted: 40,
      startDate: '2026-11-15',
      status: 'Closed',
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
      id: 'GRP-GOBI-NEW',
      customerId: 'CUST-NEW-1',
      customerName: 'Anitha New',
      branchId: BR_GOBI,
      branchName: 'GOBI MAIN BRANCH',
      planName: 'Mahila Pragati',
      principalAmount: 25000,
      paidAmount: 0,
      outstandingAmount: 25000,
      weeklyAmount: 625,
      tenorWeeks: 40,
      weeksCompleted: 0,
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
      id: 'GRP-GOBI-REN',
      customerId: 'CUST-OLD-1',
      customerName: 'Selvi Old',
      branchId: BR_GOBI,
      branchName: 'GOBI MAIN BRANCH',
      planName: 'Mahila Growth',
      principalAmount: 30000,
      paidAmount: 0,
      outstandingAmount: 30000,
      weeklyAmount: 750,
      tenorWeeks: 40,
      weeksCompleted: 0,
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
  ];
  saveMonitoredLoans(loans);

  state.rows = [
    {
      collection: 'business_loans',
      id: 'BL-GOBI-REN',
      is_deleted: false,
      updated_at: new Date().toISOString(),
      data: {
        id: 'BL-GOBI-REN',
        branchId: BR_GOBI,
        branchName: 'GOBI MAIN BRANCH',
        originatingCroName: 'SARAVANAN',
        status: 'ACTIVE_COLLECTING',
        createdAt: `${todayYmd}T10:00:00.000Z`,
        disbursedAt: `${todayYmd}T10:15:00.000Z`,
        customerName: 'Selvi Old (Enterprise)',
        primaryMobile: '9800000001',
        businessName: 'Selvi Textiles',
        collectionFrequency: 'Daily',
        sanctionedAmount: 50000,
        requestedAmount: 50000,
        exactEmiPerPeriod: 600,
        pendingOutstandingBalance: 48000,
        totalCollectedTillDate: 2000,
        collections: [
          {
            id: 'BLC-GOBI-1',
            loanId: 'BL-GOBI-REN',
            receiptNo: 'GLF-BL-101',
            collectionType: 'STANDARD',
            amountPaid: 2000,
            installmentsCovered: 4,
            collectionDate: `${todayYmd}T13:00:00.000Z`,
            collectedByCroId: 'EMP-007',
            collectedByCroName: 'SARAVANAN',
            paymentMode: 'UPI',
          },
        ],
      },
    },
    {
      collection: 'business_loans',
      id: 'BL-SATHY-NEW',
      is_deleted: false,
      updated_at: new Date().toISOString(),
      data: {
        id: 'BL-SATHY-NEW',
        branchId: BR_SATHY,
        branchName: 'SATHYAMANGALAM',
        originatingCroName: 'Kavin',
        status: 'ACTIVE_COLLECTING',
        createdAt: `${todayYmd}T11:00:00.000Z`,
        disbursedAt: `${todayYmd}T11:15:00.000Z`,
        customerName: 'Muthu Fresh Store',
        primaryMobile: '9899990001',
        businessName: 'Muthu Mart',
        collectionFrequency: 'Daily',
        sanctionedAmount: 40000,
        requestedAmount: 40000,
        exactEmiPerPeriod: 500,
        pendingOutstandingBalance: 39000,
        totalCollectedTillDate: 1000,
        collections: [
          {
            id: 'BLC-SATHY-1',
            loanId: 'BL-SATHY-NEW',
            receiptNo: 'GLF-BL-201',
            collectionType: 'STANDARD',
            amountPaid: 1000,
            installmentsCovered: 2,
            collectionDate: `${todayYmd}T14:00:00.000Z`,
            collectedByCroId: 'EMP-002',
            collectedByCroName: 'Kavin',
            paymentMode: 'CASH',
          },
        ],
      },
    },
    {
      collection: 'gold_loans',
      id: 'GL-GOBI-NEW',
      is_deleted: false,
      updated_at: new Date().toISOString(),
      data: {
        id: 'GL-GOBI-NEW',
        branchId: BR_GOBI,
        branchName: 'GOBI MAIN BRANCH',
        status: 'ACTIVE_IN_VAULT',
        repaymentScheme: 'Monthly Interest',
        createdAt: `${todayYmd}T10:30:00.000Z`,
        disbursedAt: `${todayYmd}T10:45:00.000Z`,
        customerName: 'Revathi Gold',
        customerMobile: '9877770001',
        tamperProofPacketSerialNo: 'GLF-PKT-101',
        totalNetWeightGrams: 12.0,
        sanctionedLoanAmount: 45000,
        netDisbursedAmount: 44700,
        monthlyInterestAmount: 900,
        totalInterestCollected: 900,
        interestPayments: [
          {
            id: 'GLI-GOBI-1',
            receiptNo: 'GLF-GL-101',
            paymentDate: `${todayYmd}T15:00:00.000Z`,
            periodCoveredMonth: todayYmd.slice(0, 7),
            interestAmountPaid: 900,
            collectedBy: 'Murugan',
            paymentMode: 'CASH',
          },
        ],
      },
    },
    {
      collection: 'gold_loans',
      id: 'GL-SATHY-REN',
      is_deleted: false,
      updated_at: new Date().toISOString(),
      data: {
        id: 'GL-SATHY-REN',
        branchId: BR_SATHY,
        branchName: 'SATHYAMANGALAM',
        status: 'ACTIVE_IN_VAULT',
        repaymentScheme: 'Renewal Top-Up Scheme',
        createdAt: `${todayYmd}T11:30:00.000Z`,
        disbursedAt: `${todayYmd}T11:45:00.000Z`,
        customerName: 'Karthik Gold',
        customerMobile: '9877770002',
        tamperProofPacketSerialNo: 'GLF-PKT-202',
        totalNetWeightGrams: 16.0,
        sanctionedLoanAmount: 60000,
        netDisbursedAmount: 59500,
        monthlyInterestAmount: 1200,
        totalInterestCollected: 0,
        interestPayments: [],
      },
    },
  ];
  await businessLoanService.syncFromSupabase();
  await goldLoanService.syncFromSupabase();

  const cols: MonitoredCollection[] = [
    {
      id: 'COL-GOBI-TODAY',
      receiptNumber: 'GLF-GRP-101',
      customerId: 'CUST-OLD-1',
      customerName: 'Selvi Old',
      loanId: 'GRP-GOBI-REN',
      areaRoute: 'Gobi Route 01',
      groupName: 'Malar Group',
      expectedAmount: 1500,
      collectedAmount: 1500,
      pendingAmount: 0,
      agentId: 'STF-TODAY-NEW',
      agentName: 'Priya Today',
      branchId: BR_GOBI,
      branchName: 'GOBI MAIN BRANCH',
      date: todayYmd,
      time: '09:45 AM',
      paymentMode: 'Cash',
      status: 'collected',
    },
    {
      id: 'COL-GOBI-PENDING',
      receiptNumber: 'PENDING',
      customerId: 'CUST-NEW-1',
      customerName: 'Anitha New',
      loanId: 'GRP-GOBI-NEW',
      areaRoute: 'Gobi Route 02',
      groupName: 'Rose Group',
      expectedAmount: 1100,
      collectedAmount: 0,
      pendingAmount: 1100,
      agentId: 'STF-TODAY-NEW',
      agentName: 'Priya Today',
      branchId: BR_GOBI,
      branchName: 'GOBI MAIN BRANCH',
      date: todayYmd,
      time: '10:30 AM',
      paymentMode: 'Cash',
      status: 'nc',
    },
    {
      id: 'COL-SATHY-PENDING',
      receiptNumber: 'PENDING',
      customerId: 'CUST-REG-TODAY',
      customerName: 'Deepa Registered Today',
      loanId: 'GRP-SATHY-9',
      areaRoute: 'Sathy Route 01',
      groupName: 'Lotus SHG',
      expectedAmount: 2500,
      collectedAmount: 0,
      pendingAmount: 2500,
      agentId: 'EMP-002',
      agentName: 'Kavin',
      branchId: BR_SATHY,
      branchName: 'SATHYAMANGALAM',
      date: todayYmd,
      time: '11:15 AM',
      paymentMode: 'Cash',
      status: 'pending',
    },
  ];
  saveMonitoredCollections(cols);
}

async function runGroup1AllBranchCombinedAndBranchByBranch() {
  console.log('\n--- Group 1: All-Branch Combined + Branch-by-Branch Daily Overall Report ---');
  state.rows = [];
  state.requests = [];
  clearAllState();
  const todayYmd = getTodayStr();
  seedBranchesAndStaff(todayYmd);
  await seedMultiBranchTodayScenario(todayYmd);

  const overall = getDailyOverallReport({ mode: 'today', branchId: null });
  const gobi = overall.branchRows.find((b) => b.branchId === BR_GOBI);
  const sathy = overall.branchRows.find((b) => b.branchId === BR_SATHY);

  assert(
    overall.branchRows.length >= 2 &&
      overall.grandTotal.activeBranchesCount === 2 &&
      Boolean(gobi) &&
      Boolean(sathy),
    `includes both active branches individually in All Branches view (total=${overall.branchRows.length}, active=${overall.grandTotal.activeBranchesCount})`
  );

  // GOBI expected today:
  // Collections: 1500 (Group) + 2000 (Business) + 900 (Gold Interest) = 4400 (3 receipts)
  // Pending: 1100 (1 pending)
  // New Customer Loans: GRP-GOBI-NEW (25,000) + GL-GOBI-NEW (45,000) = 2 loans / 70,000
  // Renewal (Old Cust): GRP-GOBI-REN (30,000) + BL-GOBI-REN (50,000 via phone match!) = 2 loans / 80,000
  // Group Loans: 2 (55,000), Business Loans: 1 (50,000), Gold Loans: 1 (45,000), Total Disbursed: 4 (150,000)
  assert(
    gobi!.manager === 'Murugan' &&
      gobi!.totalCollectionAmount === 4400 &&
      gobi!.totalCollectionCount === 3 &&
      gobi!.pendingCollectionAmount === 1100 &&
      gobi!.newCustomerLoansCount === 2 &&
      gobi!.newCustomerLoansAmount === 70000 &&
      gobi!.renewalLoansCount === 2 &&
      gobi!.renewalLoansAmount === 80000 &&
      gobi!.groupLoansCount === 2 &&
      gobi!.businessLoansCount === 1 &&
      gobi!.goldLoansCount === 1 &&
      gobi!.totalDisbursedAmount === 150000,
    `GOBI row breaks down collection=4400, pending=1100, new=2(70k), renewal=2(80k), GL/BL/Gold exact`
  );

  // SATHY expected today:
  // Collections: 1000 (Business)
  // Pending: 2500 (1 pending)
  // New Customer Loans: BL-SATHY-NEW (40,000) -> 1 (40,000)
  // Renewal (Old Cust): GL-SATHY-REN (60,000 via 'Renewal Top-Up Scheme') -> 1 (60,000)
  // Total Disbursed: 2 (100,000)
  assert(
    sathy!.manager === 'Kavin' &&
      sathy!.totalCollectionAmount === 1000 &&
      sathy!.pendingCollectionAmount === 2500 &&
      sathy!.newCustomerLoansCount === 1 &&
      sathy!.newCustomerLoansAmount === 40000 &&
      sathy!.renewalLoansCount === 1 &&
      sathy!.renewalLoansAmount === 60000 &&
      sathy!.businessLoansCount === 1 &&
      sathy!.goldLoansCount === 1 &&
      sathy!.totalDisbursedAmount === 100000,
    `SATHY row breaks down collection=1000, pending=2500, new=1(40k), renewal=1(60k), BL=1, Gold=1`
  );

  // ALL BRANCHES COMBINED:
  const gt = overall.grandTotal;
  assert(
    gt.totalCollectionAmount === 5400 &&
      gt.pendingCollectionAmount === 3600 &&
      gt.newCustomerLoansCount === 3 &&
      gt.newCustomerLoansAmount === 110000 &&
      gt.renewalLoansCount === 3 &&
      gt.renewalLoansAmount === 140000 &&
      gt.businessLoansCount === 2 &&
      gt.businessLoansAmount === 90000 &&
      gt.goldLoansCount === 2 &&
      gt.goldLoansAmount === 105000 &&
      gt.groupLoansCount === 2 &&
      gt.groupLoansAmount === 55000 &&
      gt.totalDisbursedCount === 6 &&
      gt.totalDisbursedAmount === 250000,
    `ALL BRANCHES COMBINED equals exact sum across Gobi & Sathy (col=5400, pend=3600, disb=250k)`
  );

  assert(
    !overall.operationalReport.rows.some((r) => /attendance|punch/i.test(r.activityType)),
    'Daily Overall Report contains 0 attendance/punch rows'
  );
}

async function runGroup2NewVsRenewalOperationalClassification() {
  console.log('\n--- Group 2: New Customer vs Renewal Operational Tagging ---');
  const todayYmd = getTodayStr();
  const op = getDailyOperationalReport({ mode: 'today', branchId: null });

  const blGobi = op.rows.find((r) => r.category === 'loan' && r.reference === 'BL-GOBI-REN');
  const grpGobiNew = op.rows.find((r) => r.category === 'loan' && r.reference === 'GRP-GOBI-NEW');
  const glSathyRen = op.rows.find((r) => r.category === 'loan' && r.reference === 'GL-SATHY-REN');
  const glGobiNew = op.rows.find((r) => r.category === 'loan' && r.reference === 'GL-GOBI-NEW');

  assert(
    blGobi?.loanCustomerType === 'Renewal (Old Customer)' &&
      blGobi.subDetail.includes('Renewal (Old Customer)'),
    `cross-vertical mobile match marks Selvi Business Loan on ${todayYmd} as Renewal (Old Customer)`
  );
  assert(
    grpGobiNew?.loanCustomerType === 'New Customer' &&
      glGobiNew?.loanCustomerType === 'New Customer',
    'first-time Group and Gold borrowers classify strictly as New Customer'
  );
  assert(
    glSathyRen?.loanCustomerType === 'Renewal (Old Customer)',
    'explicit Renewal scheme name classifies as Renewal (Old Customer)'
  );
}

async function runGroup3PresentDayUpdatesAcrossAllReports() {
  console.log('\n--- Group 3: Present-Day live updates across all 10 reports ---');
  const todayYmd = getTodayStr();
  const pulse = getTodayLivePulse(null);

  assert(
    pulse.todayStr === todayYmd &&
      pulse.collectionsAmount === 5400 &&
      pulse.newLoansCount === 3 &&
      pulse.renewalLoansCount === 3 &&
      pulse.businessLoansCount === 2 &&
      pulse.goldLoansCount === 2 &&
      pulse.customersAddedToday === 5 &&
      pulse.staffPresentToday === 1,
    `getTodayLivePulse reflects live today metrics (col=${pulse.collectionsAmount}, custToday=${pulse.customersAddedToday}, staffPresent=${pulse.staffPresentToday})`
  );

  const custsAll = getCustomerReport(null);
  assert(
    custsAll.some((c) => c.id === 'CUST-REG-TODAY' && c.isToday === true) &&
      custsAll.some((c) => c.id === 'BL-SATHY-NEW') &&
      custsAll.some((c) => c.id === 'GL-GOBI-NEW'),
    'getCustomerReport merges registered today customer, Business Loan & Gold Loan borrowers live'
  );

  const empsAll = getEmployeeReport(null);
  assert(
    empsAll.some((e) => e.name === 'Priya Today') &&
      empsAll.some((e) => e.name === 'Murugan'),
    'getEmployeeReport includes newly created staff_users v3 members without legacy cache'
  );

  const outAll = getOutstandingReport(null);
  assert(
    outAll.some((o) => o.loanId === 'GRP-GOBI-NEW') &&
      outAll.some((o) => o.loanId === 'BL-GOBI-REN') &&
      outAll.some((o) => o.loanId === 'GL-GOBI-NEW'),
    'getOutstandingReport includes Group, Business & Gold Loan outstanding balances'
  );

  const monthlyGobi = getMonthlyReport(BR_GOBI);
  assert(
    monthlyGobi.length === 1 &&
      monthlyGobi[0].loansDisbursedCount === 5 && // GRP-OLD-NOV + GRP-GOBI-NEW + GRP-GOBI-REN + BL-GOBI-REN + GL-GOBI-NEW
      monthlyGobi[0].totalDisbursedAmount === 170000 &&
      monthlyGobi[0].totalCollectedAmount === 4400,
    `getMonthlyReport aggregates all 3 loan verticals + today collections for Gobi (disb=${monthlyGobi[0].totalDisbursedAmount})`
  );

  const pendingGobi = getPendingReport(BR_GOBI);
  assert(
    pendingGobi.length === 1 &&
      pendingGobi[0].pendingAmount === 1100 &&
      pendingGobi[0].date === todayYmd,
    'getPendingReport captures today pending/NC collection accurately'
  );
}

async function runGroup4BranchScopingCloudCustomerFetchAndPurity() {
  console.log('\n--- Group 4: Branch scoping, cloud customer fetch & zero write purity ---');

  const gobiOnly = getDailyOverallReport({ mode: 'today', branchId: BR_GOBI });
  assert(
    gobiOnly.branchRows.length === 1 &&
      gobiOnly.branchRows[0].branchId === BR_GOBI &&
      gobiOnly.grandTotal.totalCollectionAmount === 4400,
    'branch-scoped Daily Overall Report isolates BR-6805 cleanly'
  );

  // Cloud customer fetch test
  state.rows = [
    {
      collection: 'customers',
      id: 'CUST-CLOUD-99',
      is_deleted: false,
      updated_at: new Date().toISOString(),
      data: {
        id: 'CUST-CLOUD-99',
        name: 'Cloud Customer Today',
        phone: '9911223344',
        branchId: BR_SATHY,
        branchName: 'SATHYAMANGALAM',
        centerName: 'Center C',
        groupName: 'Cloud SHG',
        address: 'Sathy Main Rd',
        city: 'Sathyamangalam',
        state: 'Tamil Nadu',
        pincode: '638401',
        aadhaarNumber: '999988887777',
        aadhaarFrontAvailable: false,
        aadhaarBackAvailable: false,
        panNumber: '',
        voterId: '',
        customerPhotoAvailable: false,
        nomineePhotoAvailable: false,
        nomineeName: '',
        nomineeRelation: '',
        nomineePhone: '',
        kycStatus: 'Verified',
        status: 'Active',
        registrationDate: getTodayStr(),
        history: [],
      },
    },
  ];
  state.requests = [];
  const fetchedCusts = await fetchMonitoredCustomersFromSupabase(true);
  assert(
    fetchedCusts.some((c) => c.id === 'CUST-CLOUD-99') &&
      getCustomerReport(BR_SATHY).some((c) => c.id === 'CUST-CLOUD-99' && c.isToday === true),
    'fetchMonitoredCustomersFromSupabase merges live cloud customer into getCustomerReport'
  );

  // Zero cloud writes during all report reads
  state.requests = [];
  getDailyOverallReport({ mode: 'today', branchId: null });
  getTodayLivePulse(null);
  getCustomerReport(null);
  getMonthlyReport(null);
  getPendingReport(null);
  getOutstandingReport(null);
  getLoanReport(null);
  getEmployeeReport(null);
  getBranchReport(null);

  const nonSelectOps = state.requests.filter((r) => r.op !== 'select');
  assert(
    nonSelectOps.length === 0,
    `all report read builders perform 0 Supabase writes (got ${nonSelectOps.length})`
  );
}

async function main() {
  console.log('\n=== Daily Overall Report & Universal Present-Day Live Updates Tests ===');
  await runGroup1AllBranchCombinedAndBranchByBranch();
  await runGroup2NewVsRenewalOperationalClassification();
  await runGroup3PresentDayUpdatesAcrossAllReports();
  await runGroup4BranchScopingCloudCustomerFetchAndPurity();

  console.log(`\n=== ${passed} passed, ${failed} failed ===`);
  process.exit(failed ? 1 : 0);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
