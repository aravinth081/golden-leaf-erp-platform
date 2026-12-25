// Regression tests for unified Master Sanction Letter Format & dynamic loan-type adaptation

import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
  mapBusinessLoanToSanctionRecord,
  mapCreditApplicantToSanctionRecord,
  mapGoldLoanToSanctionRecord,
  mapMonitoredLoanToSanctionRecord,
  buildDynamicSanctionTermsClauses,
  type MonitoredLoanInput,
} from '../src/utils/sanctionLetterMapper';
import { buildBusinessLoanPrintHtml } from '../src/utils/businessLoanPrintTemplate';
import type { SanctionLetterRecord } from '../src/types/sanctionLetter.types';
import type { BusinessLoanRecord } from '../src/types/businessLoan.types';
import type { GoldLoanRecord } from '../src/types/goldLoan.types';
import type { CreditApplicant } from '../src/services/creditManagerService';
import type { DetailedBranch } from '../src/services/branchService';

const sampleBranches: DetailedBranch[] = [
  {
    id: 'BR-02',
    code: 'GL-BR-002',
    name: 'Gobichettipalayam Branch',
    address: '12 Main St',
    city: 'Gobichettipalayam',
    state: 'Tamil Nadu',
    pincode: '638452',
    phone: '9842100001',
    email: 'gobi@goldenleaffinance.com',
    manager: 'Kumar BM',
    openingDate: '2025-01-01',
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
  },
];

function runTests(): void {
  let passed = 0;

  // 1. Business Loan maps dynamically into Master Sanction Record
  const bizLoan: BusinessLoanRecord = {
    id: 'GLF-BL-2026-0101',
    branchId: 'BR-02',
    branchName: 'Gobichettipalayam Branch',
    originatingCroId: 'CRO-01',
    originatingCroName: 'Priya',
    status: 'ACTIVE_COLLECTING',
    createdAt: '2026-12-20T10:00:00.000Z',
    updatedAt: '2026-12-20T12:00:00.000Z',
    customerName: 'Selvam Silks Proprietor',
    fatherOrSpouseName: 'Arjun',
    dob: '1988-05-10',
    age: 38,
    gender: 'Male',
    primaryMobile: '9876543210',
    residentialAddress: '45 Bazaar St, Gobi',
    pinCode: '638452',
    aadhaarNumber: 'XXXX-XXXX-4521',
    panNumber: 'ABCDE1234F',
    coApplicant: {
      fullName: 'Meena Selvam',
      relationship: 'Spouse',
      mobileNo: '9876500001',
      aadhaarNo: 'XXXX-XXXX-1122',
      panNo: 'XYZAB1234K',
    },
    businessName: 'Selvam Silks & Sarees',
    businessCategory: 'Textiles & Garments',
    premisesType: 'Rented Shop',
    businessVintageYears: 6,
    shopAddress: '45 Bazaar St, Gobi',
    estimatedDailySales: 12000,
    estimatedMonthlyTurnover: 360000,
    netMonthlyBusinessIncome: 55000,
    hasExistingLoanObligations: false,
    requestedAmount: 100000,
    sanctionedAmount: 100000,
    collectionFrequency: 'Weekly',
    tenureUnits: 25,
    interestRateAnnual: 24,
    interestType: 'FLAT',
    processingFeeAmount: 2000,
    documentChargesAmount: 1000,
    insuranceChargesAmount: 800,
    totalUpfrontDeductions: 3800,
    netDisbursementAmount: 96200,
    exactEmiPerPeriod: 4460,
    totalInterestPayable: 11500,
    totalRepayableAmount: 111500,
    installmentStartDate: '2026-12-27',
    installmentEndDate: '2027-06-13',
    customerBankName: 'Indian Bank',
    customerBankAccountNo: '665544332211',
    customerBankIfsc: 'IDIB000G012',
    documents: {} as any,
    bmSanctionedBy: 'Loki BM',
    bmSanctionedAt: '2026-12-20T12:00:00.000Z',
    totalCollectedTillDate: 0,
    pendingOutstandingBalance: 111500,
    installmentsPaidCount: 0,
    totalInstallmentsCount: 25,
    collections: [],
  };

  const mappedBiz = mapBusinessLoanToSanctionRecord(bizLoan, sampleBranches) as SanctionLetterRecord;
  assert.equal(mappedBiz.loanCategory, 'business');
  assert.equal(mappedBiz.loanAmount, 100000);
  assert.equal(mappedBiz.totalChargesDeducted, 3800);
  assert.equal(mappedBiz.netDisbursementAmount, 96200);
  assert.equal(mappedBiz.tenureDisplay, '25 Weeks');
  assert.equal(mappedBiz.coApplicant1Name, 'Meena Selvam');
  const bizClauses = buildDynamicSanctionTermsClauses(mappedBiz);
  assert.equal(bizClauses.length, 10);
  assert.ok(bizClauses[6].textEn.includes('Selvam Silks & Sarees'));
  assert.ok(bizClauses[9].textEn.includes('thegoldenleaffinance@gmail.com'));
  assert.ok(bizClauses[9].textEn.includes('Gobichettipalayam'));
  passed++;

  // 2. Gold Loan maps dynamically with Gold ornament security & zero lock-in
  const goldLoan: GoldLoanRecord = {
    id: 'GLF-GL-2026-0042',
    branchId: 'BR-02',
    branchName: 'Gobichettipalayam Branch',
    status: 'ACTIVE_IN_VAULT',
    createdAt: '2026-12-24',
    updatedAt: '2026-12-24',
    customerName: 'Kavitha R',
    customerMobile: '9123456780',
    customerAddress: '12 Park Rd, Gobi',
    aadhaarNumber: 'XXXX-XXXX-9988',
    panNumber: 'PQRSX5678M',
    nomineeName: 'Ramesh',
    nomineeRelationship: 'Spouse',
    legalOwnershipDeclared: true,
    items: [
      {
        id: 'I-1',
        ornamentType: 'Chain',
        quantity: 1,
        grossWeightGrams: 16.5,
        stoneDeductionGrams: 0.5,
        netWeightGrams: 16.0,
        caratPurity: '22K',
        ratePerGram: 8000,
        eligibleMarketValue: 128000,
      },
    ],
    totalQuantity: 1,
    totalGrossWeightGrams: 16.5,
    totalStoneDeductionGrams: 0.5,
    totalNetWeightGrams: 16.0,
    totalAppraisedEligibleValue: 128000,
    maxEligibleLoanAmount: 96000,
    sanctionedLoanAmount: 90000,
    repaymentScheme: 'Monthly Interest Servicing',
    tenureMonths: 12,
    interestRateAnnual: 12,
    monthlyInterestAmount: 900,
    appraiserFeeAmount: 700,
    netDisbursedAmount: 89300,
    maturityDate: '2027-12-24',
    tamperProofPacketSerialNo: 'GLF-PKT-2026-4411',
    safeVaultLocation: { safeNumber: 'SAFE-01', rackCabinet: 'RACK-A', traySlot: 'TRAY-02' },
    dualCustodySignoff: { isCreditManagerAppraised: true, isBranchManagerVaultLocked: true },
    interestPayments: [],
    totalInterestCollected: 0,
    overdueNotices: [],
  };

  const mappedGold = mapGoldLoanToSanctionRecord(goldLoan, sampleBranches) as SanctionLetterRecord;
  assert.equal(mappedGold.loanCategory, 'gold');
  assert.equal(mappedGold.documentationCharges, 700);
  assert.equal(mappedGold.netDisbursementAmount, 89300);
  assert.equal(mappedGold.foreclosureLockInDays, 0);
  const goldClauses = buildDynamicSanctionTermsClauses(mappedGold);
  assert.ok(goldClauses[6].textEn.includes('GLF-PKT-2026-4411'));
  assert.ok(goldClauses[6].textEn.includes('16g'));
  passed++;

  // 3. Monitored Group Loan & Credit Applicant map with microfinance/JLG specifics
  const grpLoan: MonitoredLoanInput = {
    id: 'GLF-GRP-11',
    customerId: 'CUST-1',
    customerName: 'Lakshmi SHG',
    branchId: 'BR-02',
    branchName: 'Gobichettipalayam Branch',
    agentId: 'CRO-02',
    agentName: 'Siva',
    centerName: 'Gobi Center 1',
    groupName: 'Malar Group',
    planName: 'JLG Group Loan 50W',
    principalAmount: 50000,
    paidAmount: 5000,
    outstandingAmount: 57500,
    weeklyAmount: 1250,
    tenorWeeks: 50,
    weeksCompleted: 4,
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
  };
  const mappedGrp = mapMonitoredLoanToSanctionRecord(grpLoan, sampleBranches) as SanctionLetterRecord;
  assert.equal(mappedGrp.loanCategory, 'group');
  assert.equal(mappedGrp.tenureDisplay, '50 weeks');
  const grpClauses = buildDynamicSanctionTermsClauses(mappedGrp);
  assert.ok(grpClauses[6].textEn.includes('Malar Group'));

  const creditApp = {
    id: 'APP-701',
    customerId: 'CUST-701',
    customerName: 'Suresh',
    branchId: 'BR-02',
    loanAmount: 60000,
    recommendedAmount: 60000,
    loanProduct: 'Group Loan',
    loanPurpose: 'Livestock',
    status: 'Approved',
    appliedDate: '2026-12-22',
    phone: '9988776655',
    address: 'Gobi',
    aadhaarNumber: 'XXXX-XXXX-2233',
    proposedEmi: 1500,
  } as CreditApplicant;
  const mappedCredit = mapCreditApplicantToSanctionRecord(creditApp, sampleBranches) as SanctionLetterRecord;
  assert.equal(mappedCredit.loanCategory, 'group');
  assert.equal(mappedCredit.foreclosureLockInDays, 0);
  passed++;

  // 4. Print HTML and UI Viewer contain Master Sanction Letter sections & Email
  const printHtml = buildBusinessLoanPrintHtml(bizLoan, { section: 'all', language: 'en' });
  for (const requiredText of [
    'GOLDEN LEAF FINANCE LIMITED',
    'thegoldenleaffinance@gmail.com',
    'LOAN SANCTION REFERENCE',
    'SCHEDULE OF CHARGES CUM SANCTION LETTER / MOST IMPORTANT DOCUMENT (MID)',
    'SECTION 1: LOAN PARTICULARS AND SCHEDULE OF CHARGES',
    'OTHER CHARGES AND LOAN TERMS',
    'SANCTIONED AND AUTHORISED BY GOLDEN LEAF FINANCE LIMITED',
    'SECTION 2: SANCTION TERMS AND CONDITIONS',
    'SECTION 3: ELECTRONIC DECLARATIONS (IT ACT, 2000)',
    'ACKNOWLEDGEMENT',
  ]) {
    assert.ok(printHtml.includes(requiredText), `Print template missing: ${requiredText}`);
  }

  const viewerSrc = fs.readFileSync(
    path.resolve(__dirname, '../src/modules/loan/components/SanctionLetterViewer.tsx'),
    'utf8'
  );
  for (const requiredToken of [
    'GOLDEN_LEAF_LOGO_DATA_URL',
    'SCHEDULE OF CHARGES CUM SANCTION LETTER / MOST IMPORTANT DOCUMENT (MID)',
    'SECTION 1: LOAN PARTICULARS AND SCHEDULE OF CHARGES',
    'OTHER CHARGES AND LOAN TERMS',
    'SECTION 2: SANCTION TERMS AND CONDITIONS',
    'SECTION 3: ELECTRONIC DECLARATIONS (IT ACT, 2000)',
    'ACKNOWLEDGEMENT',
    'For Golden Leaf Finance Limited',
  ]) {
    assert.ok(viewerSrc.includes(requiredToken), `SanctionLetterViewer missing: ${requiredToken}`);
  }
  passed++;

  console.log(`ALL ${passed} MASTER SANCTION LETTER TESTS PASSED`);
  process.exit(0);
}

runTests();
