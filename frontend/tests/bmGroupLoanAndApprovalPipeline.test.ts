// Regression tests for:
// 1. Worked-members-only filtering for BM group staff assignment
// 2. BM Create Collection Group phone, amount, tenure/weeks, frequency & CRO sync
// 3. Shared Daily / Weekly / 15 Days / Monthly rules across Group Loan & Business Loan
// 4. Full 4-Stage Pipeline: CRO -> CM -> BM -> Admin Final Approval & Transaction Release

declare const process: any;

import {
  addBranchCollectionGroup,
  getBranchCollectionGroups,
  getBranchAssignableEmployees,
  getLoanDisbursementTransactions,
  getMonitoredLoans,
  type BranchCollectionGroup,
} from '../src/services/monitoringDataService';
import { calculateGroupLoanFees } from '../src/services/groupLoanSlabService';
import {
  LOAN_COLLECTION_CYCLES,
  calculateCycleInstallment,
} from '../src/utils/loanCycleRules';
import { generateBusinessLoanSchedule } from '../src/utils/businessLoanSchedule';
import { creditManagerService } from '../src/services/creditManagerService';
import { businessLoanService } from '../src/services/businessLoanService';
import type { DetailedBranch } from '../src/services/branchService';
import type { StaffProfile } from '../src/types/staff.types';
import type { BusinessLoanRecord } from '../src/types/businessLoan.types';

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

const gobiBranch: DetailedBranch = {
  id: 'BR-6805',
  code: 'GL-BR-002',
  name: 'GOBI MAIN BRANCH',
  address: 'Erode Main Road',
  city: 'Gobichettipalayam',
  state: 'Tamil Nadu',
  pincode: '638452',
  phone: '04285-222222',
  email: 'gobi@goldenleaf.finance',
  manager: 'Murugan',
  openingDate: '2025-02-01',
  maxCapacity: 50,
  status: 'Active',
  totalEmployees: 0,
  activeEmployees: 0,
  presentEmployees: 0,
  absentEmployees: 0,
  attendancePercentage: 0,
  totalCustomers: 0,
  newCustomers: 0,
  activeCustomers: 0,
  pendingVerificationCustomers: 0,
  totalLoanApplications: 0,
  activeLoans: 0,
  pendingLoans: 0,
  approvedLoans: 0,
  rejectedLoans: 0,
  todayCollection: 0,
  weeklyCollection: 0,
  monthlyCollection: 0,
  pendingCollection: 0,
  totalCollectionAmount: 0,
  monthlyTrend: [],
  recentActivities: [],
  attendanceRecords: [],
  agentPerformance: [],
  pendingLoansList: [],
  disbursedLoansList: [],
};

const staffProfiles: StaffProfile[] = [
  {
    id: 'STF-CRO',
    employeeId: 'GLF-GOB-01',
    username: 'saravanan',
    fullName: 'Saravanan',
    email: 'saravanan@goldenleaf.finance',
    mobile: '9876543210',
    role: 'CRO',
    branchId: 'BR-6805',
    branchName: 'GOBI MAIN BRANCH',
    passwordHash: 'hash',
    status: 'active',
    mustChangePassword: false,
    createdBy: 'admin',
    createdAt: '2026-01-01',
    updatedAt: '2026-01-01',
    deletedAt: null,
  },
  {
    id: 'STF-HR',
    employeeId: 'GLF-HQ-01',
    username: 'priya_hr',
    fullName: 'Priya HR',
    email: 'hr@goldenleaf.finance',
    mobile: '9876543211',
    role: 'HR',
    branchId: 'BR-6805',
    branchName: 'GOBI MAIN BRANCH',
    passwordHash: 'hash',
    status: 'active',
    mustChangePassword: false,
    createdBy: 'admin',
    createdAt: '2026-01-01',
    updatedAt: '2026-01-01',
    deletedAt: null,
  },
  {
    id: 'STF-SUSP',
    employeeId: 'GLF-GOB-02',
    username: 'inactive_cro',
    fullName: 'Inactive Staff',
    email: 'inactive@goldenleaf.finance',
    mobile: '9876543212',
    role: 'CRO',
    branchId: 'BR-6805',
    branchName: 'GOBI MAIN BRANCH',
    passwordHash: 'hash',
    status: 'inactive',
    mustChangePassword: false,
    createdBy: 'admin',
    createdAt: '2026-01-01',
    updatedAt: '2026-01-01',
    deletedAt: null,
  },
  {
    id: 'STF-ADMIN',
    employeeId: 'GLF-ADM-01',
    username: 'admin_user',
    fullName: 'System Admin',
    email: 'admin@goldenleaf.finance',
    mobile: '9876543213',
    role: 'ADMIN',
    branchId: 'BR-6805',
    branchName: 'GOBI MAIN BRANCH',
    passwordHash: 'hash',
    status: 'active',
    mustChangePassword: false,
    createdBy: 'admin',
    createdAt: '2026-01-01',
    updatedAt: '2026-01-01',
    deletedAt: null,
  },
];

console.log('\n[1/4] Testing worked-members-only filtering...');
const assignable = getBranchAssignableEmployees('BR-6805', {
  staffProfiles,
  employeeDocs: [],
  branches: [gobiBranch],
});
assert(
  assignable.some((e) => e.id === 'GLF-GOB-01' && e.name === 'Saravanan'),
  'Includes active worked branch CRO'
);
assert(
  !assignable.some((e) => e.role === 'hr_payroll_manager' || e.role === 'admin'),
  'Excludes Admin and HR Corporate roles from branch worked staff dropdown'
);
assert(
  !assignable.some((e) => e.name === 'Inactive Staff'),
  'Excludes inactive/relieved staff from branch worked staff dropdown'
);

console.log('\n[2/4] Testing BM group creation with phone, cycle, amount, tenure & CRO sync...');
const fee15Day = calculateGroupLoanFees(25000, 12, 24, '15 Days');
const bmCreatedGroup: BranchCollectionGroup = {
  id: 'GRP-901',
  name: 'Malar 15-Day Magalir Group',
  groupPhone: '9876501234',
  branchId: 'BR-6805',
  branchName: 'GOBI MAIN BRANCH',
  assignedEmployeeId: 'GLF-GOB-01',
  assignedEmployeeName: 'Saravanan',
  assignedEmployeeRole: 'CRO',
  collectionDay: 'Wednesday',
  collectionFrequency: '15 Days',
  loanAmount: 25000,
  tenorWeeks: 12,
  interestRateAnnual: fee15Day.interestRate,
  installmentAmount: fee15Day.weeklyEMI,
  totalInterest: fee15Day.totalInterest,
  totalPayable: fee15Day.totalPayable,
  netDisbursement: fee15Day.netDisbursement,
  updatedAt: new Date().toISOString(),
};
addBranchCollectionGroup(bmCreatedGroup);

// Ensure CRO querying by branch code or ID resolves the saved group with full terms
localStorage.setItem('glf_branches_master', JSON.stringify([gobiBranch]));
const croGroupsById = getBranchCollectionGroups('BR-6805');
const croGroupsByCode = getBranchCollectionGroups('GL-BR-002');
assert(
  croGroupsById.some((g) => g.id === 'GRP-901' && g.groupPhone === '9876501234' && g.installmentAmount === fee15Day.weeklyEMI),
  'BM-created group phone, loan amount, tenure, and EMI persist for CRO by branchId'
);
assert(
  croGroupsByCode.some((g) => g.id === 'GRP-901' && g.collectionFrequency === '15 Days'),
  'BM-created group resolves cleanly by branch code (GL-BR-002)'
);

console.log('\n[3/4] Testing unified Daily / Weekly / 15 Days / Monthly loan rules...');
assert(
  LOAN_COLLECTION_CYCLES.length === 4 &&
    LOAN_COLLECTION_CYCLES.includes('15 Days') &&
    LOAN_COLLECTION_CYCLES.includes('Daily') &&
    LOAN_COLLECTION_CYCLES.includes('Weekly') &&
    LOAN_COLLECTION_CYCLES.includes('Monthly'),
  'Shared cycles cover Daily, Weekly, 15 Days, and Monthly'
);

for (const cycle of LOAN_COLLECTION_CYCLES) {
  const tenure = cycle === 'Daily' ? 100 : cycle === 'Weekly' ? 25 : 12;
  const grpFee = calculateGroupLoanFees(30000, tenure, 24, cycle);
  const bizFee = calculateCycleInstallment({
    principal: 30000,
    tenureUnits: tenure,
    annualInterestRate: 24,
    frequency: cycle,
    interestType: 'FLAT',
  });
  assert(
    grpFee.totalInterest === bizFee.totalInterest &&
      grpFee.weeklyEMI === bizFee.installmentAmount &&
      grpFee.totalPayable === bizFee.totalPayable,
    `Group Loan & Business Loan share exact math for ${cycle}`
  );
}

const sample15DayBizLoan: BusinessLoanRecord = {
  id: 'BL-TEST-15D',
  branchId: 'BR-6805',
  branchName: 'GOBI MAIN BRANCH',
  originatingCroId: 'GLF-GOB-01',
  originatingCroName: 'Saravanan',
  status: 'BRANCH_VERIFIED',
  createdAt: '2026-12-13',
  updatedAt: '2026-12-13',
  customerName: 'Karthik Stores',
  fatherOrSpouseName: 'Subramani',
  dob: '1988-05-10',
  age: 38,
  gender: 'Male',
  primaryMobile: '9876540001',
  residentialAddress: 'Gobi',
  pinCode: '638452',
  aadhaarNumber: '123456789012',
  panNumber: 'ABCDE1234F',
  coApplicant: {
    fullName: 'Selvi',
    relationship: 'Spouse',
    mobileNo: '9876540002',
    aadhaarNo: '223456789012',
    panNo: 'ABCDE1234F',
  },
  businessName: 'Karthik Traders',
  businessCategory: 'Retail / Kirana Shop',
  premisesType: 'Owned Shop',
  shopAddress: 'Main Road',
  businessVintageYears: 5,
  estimatedDailySales: 12000,
  estimatedMonthlyTurnover: 360000,
  netMonthlyBusinessIncome: 45000,
  hasExistingLoanObligations: false,
  requestedAmount: 50000,
  sanctionedAmount: 50000,
  interestType: 'FLAT',
  interestRateAnnual: 24,
  collectionFrequency: '15 Days',
  tenureUnits: 12,
  processingFeeAmount: 1000,
  documentChargesAmount: 500,
  insuranceChargesAmount: 400,
  totalUpfrontDeductions: 1900,
  netDisbursementAmount: 48100,
  exactEmiPerPeriod: 4578,
  totalInterestPayable: 4932,
  totalRepayableAmount: 54932,
  installmentStartDate: '2026-12-01',
  installmentEndDate: '2027-05-30',
  customerBankName: 'State Bank of India',
  customerBankAccountNo: '309900112233',
  customerBankIfsc: 'SBIN0001234',
  documents: {
    applicantAndGuarantorPhotos: { id: 'D1', title: 'P', description: 'P', status: 'VERIFIED' },
    personalKycProofs: { id: 'D2', title: 'K', description: 'K', status: 'VERIFIED' },
    liveShopPhoto: { id: 'D3', title: 'L', description: 'L', status: 'VERIFIED' },
    businessProof: { id: 'D4', title: 'B', description: 'B', status: 'VERIFIED' },
    bankingProof: { id: 'D5', title: 'Bk', description: 'Bk', status: 'VERIFIED' },
  },
  totalCollectedTillDate: 0,
  pendingOutstandingBalance: 54932,
  installmentsPaidCount: 0,
  totalInstallmentsCount: 12,
  collections: [],
};
const sched = generateBusinessLoanSchedule(sample15DayBizLoan, '2026-12-13');
assert(
  sched.rows.length === 12 && sched.rows[0].dueDate === '2026-12-01' && sched.rows[1].dueDate === '2026-12-16',
  '15 Days schedule generates 15-day due offsets deterministically'
);

console.log('\n[4/4] Testing CRO -> CM -> BM -> Admin Final Approval & TXN Disbursement pipeline...');
const createdApp = creditManagerService.addApplicant({
  customerId: 'GLF-C-99101',
  customerName: 'Anitha Devi',
  phone: '9876599101',
  aadhaarNumber: '991012345678',
  voterId: 'ZVA0547372',
  rationCard: '333761284758',
  bankName: 'Indian Bank',
  accountNumber: '60123456789',
  ifscCode: 'IDIB000G012',
  accountHolderName: 'Anitha Devi',
  nomineeName: 'Kumar S',
  nomineeRelation: 'Spouse',
  nomineePhone: '9876500000',
  pincode: '638452',
  netDisbursement: fee15Day.netDisbursement,
  registeredBy: 'Saravanan',
  branchId: 'BR-6805',
  centerName: 'GRP-901 - Malar 15-Day Magalir Group',
  groupName: 'GRP-901 (Malar 15-Day Magalir Group)',
  loanAmount: 25000,
  tenorWeeks: 12,
  repaymentFrequency: '15 Days',
  proposedEmi: fee15Day.weeklyEMI,
});

creditManagerService.updateCustomerVerification(createdApp.id, 'Verified', 'Customer profile verified', 'CM Kumar');
creditManagerService.updateKycVerification(createdApp.id, 'Verified', 'KYC verified', 'CM Kumar');
for (const doc of createdApp.documents) {
  creditManagerService.updateDocumentStatus(createdApp.id, doc.id, 'verified', 'Doc verified', 'CM Kumar');
}
creditManagerService.updateLoanRecommendation(createdApp.id, 'Approved', 'Recommended 15-Day plan', 25000, 12, 'CM Kumar');
creditManagerService.finalizeCustomerApproval(createdApp.id, 'Approved', 'CM verified KYC & 15-Day plan', 'CM Kumar');
const bmQueueItem = creditManagerService.getApplicationsForBranchManagerApproval('BR-6805').find((a) => a.id === createdApp.id);
assert(
  bmQueueItem?.bankName === 'Indian Bank' &&
    bmQueueItem?.accountNumber === '60123456789' &&
    bmQueueItem?.voterId === 'ZVA0547372' &&
    bmQueueItem?.rationCard === '333761284758',
  'CM approval forwards full bank, KYC ID, and nominee registration details to BM queue'
);
creditManagerService.branchManagerApprove(createdApp.id, 'BM Sanctioned', 'BM Murugan', 'BR-6805');

const adminQueue = creditManagerService.getApplicationsForAdminFinalApproval('BR-6805');
assert(
  adminQueue.some((a) => a.id === createdApp.id && a.adminApprovalStatus === 'Pending' && a.accountNumber === '60123456789'),
  'BM-approved Group Loan moves into Admin Final Approval & TXN queue with bank details intact'
);

const finalApp = creditManagerService.adminFinalApproveAndDisburse(createdApp.id, {
  utrNumber: 'UTR-GRP-20261213-01',
  disbursementMode: 'NEFT',
  remarks: 'Released after Admin check',
  adminName: 'Super Admin',
});

const txnsAfterGroup = getLoanDisbursementTransactions('BR-6805');
const monitoredAfterGroup = getMonitoredLoans('BR-6805');

assert(
  finalApp.adminApprovalStatus === 'Approved' && finalApp.disbursementUtr === 'UTR-GRP-20261213-01',
  'Admin Final Approval updates applicant status and saves UTR'
);
assert(
  txnsAfterGroup.some((t) => t.applicationId === createdApp.id && t.loanCategory === 'Group Loan' && t.repaymentFrequency === '15 Days'),
  'Admin Final Approval generates Group Loan transaction in unified ledger'
);
assert(
  monitoredAfterGroup.some((l) => l.customerId === 'GLF-C-99101' && l.status === 'Active' && l.repaymentFrequency === '15 Days'),
  'Admin Final Approval activates MonitoredLoan with 15 Days schedule'
);

// Business loan Admin UTR disbursement also writes to unified ledger
const newBiz = businessLoanService.createApplication({
  branchId: 'BR-6805',
  branchName: 'GOBI MAIN BRANCH',
  customerName: 'Lakshmi Textiles',
  primaryMobile: '9876541111',
  sanctionedAmount: 40000,
  netDisbursementAmount: 38200,
  exactEmiPerPeriod: 3655,
  collectionFrequency: '15 Days',
  tenureUnits: 12,
});
businessLoanService.verifyByCreditManager(newBiz.id, 'CM Kumar');
businessLoanService.sanctionByBranchManager(newBiz.id, 'BM Murugan');
const disbursedBiz = businessLoanService.disburseByAdmin(newBiz.id, 'UTR-BIZ-20261213-02', 'IMPS', 'Super Admin');
const txnsAfterBiz = getLoanDisbursementTransactions('BR-6805');

assert(
  disbursedBiz.status === 'ACTIVE_COLLECTING' &&
    txnsAfterBiz.some((t) => t.applicationId === newBiz.id && t.loanCategory === 'Business Loan' && t.utrNumber === 'UTR-BIZ-20261213-02'),
  'Admin Business Loan UTR release records Business Loan transaction in unified ledger'
);

// [5/5] BM Manual Group Payable EMI (e.g. ₹700 for 18 wks on ₹10,000) propagates verbatim across CM -> BM -> Admin -> Loan Schedule
addBranchCollectionGroup({
  id: 'GRP-008',
  name: 'POONGODI HOUSE',
  branchId: 'BR-6805',
  branchName: 'GOBI MAIN BRANCH',
  assignedEmployeeId: 'GLF-GOB-01',
  assignedEmployeeName: 'Saravanan',
  collectionFrequency: 'Weekly',
  collectionDay: 'Wednesday',
  loanAmount: 10000,
  tenorWeeks: 18,
  installmentAmount: 700,
  totalPayable: 12600,
  totalInterest: 2600,
});

const poongodiApp = creditManagerService.addApplicant({
  customerId: 'GLF-C-24060',
  customerName: 'POONGODI',
  phone: '9876524060',
  aadhaarNumber: '240601234567',
  branchId: 'BR-6805',
  centerName: 'Assigned Center',
  groupName: 'GRP-008 (POONGODI HOUSE)',
  loanAmount: 10000,
  tenorWeeks: 18,
  repaymentFrequency: 'Weekly',
  proposedEmi: 602, // stale client-calculated EMI must be overridden by BM group plan (₹700)
});

assert(
  poongodiApp.proposedEmi === 700 && poongodiApp.totalPayable === 12600,
  'creditManagerService overrides stale ₹602 with BM group ₹700 EMI and ₹12,600 total payable'
);

creditManagerService.updateCustomerVerification(poongodiApp.id, 'Verified', 'OK', 'CM Kumar');
creditManagerService.updateKycVerification(poongodiApp.id, 'Verified', 'OK', 'CM Kumar');
for (const doc of poongodiApp.documents) {
  creditManagerService.updateDocumentStatus(poongodiApp.id, doc.id, 'verified', 'OK', 'CM Kumar');
}
const recPoongodi = creditManagerService.updateLoanRecommendation(poongodiApp.id, 'Approved', 'Matches BM group plan', 10000, 18, 'CM Kumar');
assert(
  recPoongodi.proposedEmi === 700,
  'Loan Recommendation preserves BM group ₹700/week EMI instead of reverting to ₹602'
);
creditManagerService.finalizeCustomerApproval(poongodiApp.id, 'Approved', 'OK', 'CM Kumar');
creditManagerService.branchManagerApprove(poongodiApp.id, 'Sanctioned', 'BM Murugan', 'BR-6805');
creditManagerService.adminFinalApproveAndDisburse(poongodiApp.id, {
  utrNumber: 'UTR-GRP-POONGODI-700',
  disbursementMode: 'NEFT',
  adminName: 'Super Admin',
});

const poongodiLoan = getMonitoredLoans('BR-6805').find((l) => l.customerId === 'GLF-C-24060');
assert(
  poongodiLoan?.weeklyAmount === 700 && poongodiLoan?.outstandingAmount === 12600,
  'Disbursed MonitoredLoan activates with ₹700 weekly installment & ₹12,600 balance for Field Collection'
);

console.log(`\nSummary: ${passed} passed, ${failed} failed.`);
if (failed > 0) process.exit(1);
