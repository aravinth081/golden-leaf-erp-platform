// ──────────────────────────────────────────────────
// Golden Leaf Finance — Business Loan Schedule & Print Pack Verification Suite
// Verifies Daily/Weekly/Monthly Flat & Reducing Amortization + Print HTML Generation
// ──────────────────────────────────────────────────

declare const process: any;

import type { BusinessLoanRecord } from '../src/types/businessLoan.types';
import {
  addInstallmentOffset,
  generateBusinessLoanSchedule,
} from '../src/utils/businessLoanSchedule';
import { buildBusinessLoanPrintHtml } from '../src/utils/businessLoanPrintTemplate';
import { LOAN_TERMS_28_CLAUSES } from '../src/data/loanTermsData';

let passed = 0;
let failed = 0;

function assert(condition: boolean, testName: string) {
  if (condition) {
    console.log(`  ✓ ${testName}`);
    passed++;
  } else {
    console.error(`  ✗ FAIL: ${testName}`);
    failed++;
  }
}

function makeLoan(overrides: Partial<BusinessLoanRecord> = {}): BusinessLoanRecord {
  return {
    id: 'GLF-BL-2026-0003',
    branchId: 'BR-02',
    branchName: 'GOBI MAIN BRANCH',
    originatingCroId: 'GLF007',
    originatingCroName: 'SARAVANAN',
    status: 'ACTIVE_COLLECTING',
    createdAt: '2026-11-20 10:00:00',
    updatedAt: '2026-11-23 11:00:00',
    customerName: 'MANIKANDAN',
    fatherOrSpouseName: 'SAGADEVAN',
    dob: '2000-01-01',
    age: 26,
    gender: 'Male',
    primaryMobile: '7887756452',
    residentialAddress: '638116',
    pinCode: '638116',
    aadhaarNumber: '789786789679',
    panNumber: 'GGZPK7845F',
    coApplicant: {
      fullName: 'SAGADEVAN',
      relationship: 'Father',
      mobileNo: '8768465456',
      aadhaarNo: '112233445566',
      panNo: 'ABCDP1234K',
    },
    businessName: 'VELAN GROCERY',
    businessCategory: 'Retail / Kirana Shop',
    premisesType: 'Owned Shop',
    businessVintageYears: 5,
    shopAddress: '15 ERODE MAIN ROAD KAVINDAPADI',
    estimatedDailySales: 1000,
    estimatedMonthlyTurnover: 30000,
    netMonthlyBusinessIncome: 15000,
    hasExistingLoanObligations: false,
    requestedAmount: 25000,
    sanctionedAmount: 25000,
    collectionFrequency: 'Daily',
    tenureUnits: 100,
    interestRateAnnual: 24,
    interestType: 'FLAT',
    processingFeeAmount: 1000,
    documentChargesAmount: 800,
    insuranceChargesAmount: 500,
    totalUpfrontDeductions: 2300,
    netDisbursementAmount: 22700,
    exactEmiPerPeriod: 275,
    totalInterestPayable: 1644,
    totalRepayableAmount: 26644,
    installmentStartDate: '2026-11-23',
    installmentEndDate: '2027-03-02',
    customerBankName: 'State Bank of India',
    customerBankAccountNo: '787865464646',
    customerBankIfsc: 'SBIN0001245',
    disbursementMode: 'NEFT',
    adminDisbursementUtr: '786546546545',
    documents: {
      applicantAndGuarantorPhotos: { id: '1', title: 'Photos', description: 'OK', status: 'VERIFIED' },
      personalKycProofs: { id: '2', title: 'KYC', description: 'OK', status: 'VERIFIED' },
      liveShopPhoto: { id: '3', title: 'Shop', description: 'OK', status: 'VERIFIED' },
      businessProof: { id: '4', title: 'Biz', description: 'OK', status: 'VERIFIED' },
      bankingProof: { id: '5', title: 'Bank', description: 'OK', status: 'VERIFIED' },
    },
    totalCollectedTillDate: 0,
    pendingOutstandingBalance: 26644,
    installmentsPaidCount: 0,
    totalInstallmentsCount: 100,
    collections: [],
    ...overrides,
  };
}

function runSuite() {
  console.log('\n======================================================');
  console.log(' RUNNING BUSINESS LOAN SCHEDULE & PRINT SUITE');
  console.log('======================================================\n');

  // 1. Daily 100-day FLAT loan
  const dailyLoan = makeLoan();
  const dailySched = generateBusinessLoanSchedule(dailyLoan, '2026-11-22');
  const sumDailyPrincipal = dailySched.rows.reduce((s, r) => s + r.principalComponent, 0);
  const sumDailyInterest = dailySched.rows.reduce((s, r) => s + r.interestComponent, 0);
  const sumDailyEmi = dailySched.rows.reduce((s, r) => s + r.emiAmount, 0);

  assert(dailySched.rows.length === 100, `Daily loan generates 100 rows (got ${dailySched.rows.length})`);
  assert(
    dailySched.rows[0].dueDate === '2026-11-23' &&
      dailySched.rows[1].dueDate === '2026-11-24' &&
      dailySched.rows[99].dueDate === addInstallmentOffset('2026-11-23', 99, 'Daily'),
    'Daily schedule increments due dates cleanly day-by-day'
  );
  assert(
    sumDailyPrincipal === 25000 &&
      sumDailyInterest === 1644 &&
      sumDailyEmi === 26644 &&
      dailySched.rows[99].closingPrincipal === 0,
    `Daily FLAT schedule balances exact totals (P=${sumDailyPrincipal}, I=${sumDailyInterest}, Total=${sumDailyEmi})`
  );

  // 2. Weekly 25-week FLAT loan
  const weeklyLoan = makeLoan({
    collectionFrequency: 'Weekly',
    tenureUnits: 25,
    totalInstallmentsCount: 25,
    sanctionedAmount: 50000,
    totalInterestPayable: 5769,
    totalRepayableAmount: 55769,
    installmentStartDate: '2026-01-05',
  });
  const weeklySched = generateBusinessLoanSchedule(weeklyLoan, '2026-01-01');
  assert(weeklySched.rows.length === 25, 'Weekly loan generates exact 25 rows');
  assert(
    weeklySched.rows[0].dueDate === '2026-01-05' &&
      weeklySched.rows[1].dueDate === '2026-01-12' &&
      weeklySched.rows[2].dueDate === '2026-01-19',
    'Weekly schedule increments by exact 7-day intervals'
  );
  assert(
    weeklySched.totalPrincipal === 50000 &&
      weeklySched.totalInterest === 5769 &&
      weeklySched.totalPayable === 55769 &&
      weeklySched.rows[24].closingPrincipal === 0,
    'Weekly schedule totals & final closing principal match'
  );

  // 3. Monthly 12-month REDUCING loan starting 2026-01-31 (month-end clamping)
  const monthlyReducing = makeLoan({
    collectionFrequency: 'Monthly',
    tenureUnits: 12,
    totalInstallmentsCount: 12,
    sanctionedAmount: 100000,
    interestRateAnnual: 24,
    interestType: 'REDUCING',
    exactEmiPerPeriod: 9456,
    installmentStartDate: '2026-01-31',
  });
  const monthlySched = generateBusinessLoanSchedule(monthlyReducing, '2026-01-15');
  const sumMonthlyPrincipal = monthlySched.rows.reduce((s, r) => s + r.principalComponent, 0);
  assert(monthlySched.rows.length === 12, 'Monthly reducing loan generates exact 12 rows');
  assert(
    monthlySched.rows[0].dueDate === '2026-01-31' &&
      monthlySched.rows[1].dueDate === '2026-02-28' &&
      monthlySched.rows[2].dueDate === '2026-03-31' &&
      monthlySched.rows[3].dueDate === '2026-04-30',
    `Monthly schedule clamps month-end dates accurately (${monthlySched.rows[1].dueDate}, ${monthlySched.rows[2].dueDate}, ${monthlySched.rows[3].dueDate})`
  );
  assert(
    monthlySched.rows[0].interestComponent > monthlySched.rows[11].interestComponent &&
      sumMonthlyPrincipal === 100000 &&
      monthlySched.rows[11].closingPrincipal === 0,
    'Reducing schedule has declining interest & settles closingPrincipal to 0'
  );

  // 4. Status transitions: PAID, OVERDUE, DUE_TODAY, UPCOMING & CLOSED_NOC_ISSUED
  const mixedStatusLoan = makeLoan({
    collectionFrequency: 'Daily',
    tenureUnits: 5,
    totalInstallmentsCount: 5,
    sanctionedAmount: 10000,
    totalInterestPayable: 500,
    totalRepayableAmount: 10500,
    installmentStartDate: '2026-12-01', // 01, 02, 03, 04, 05
    installmentsPaidCount: 2, // 01 & 02 PAID
    totalCollectedTillDate: 4200,
  });
  const mixedSched = generateBusinessLoanSchedule(mixedStatusLoan, '2026-12-04');
  assert(
    mixedSched.rows[0].status === 'PAID' &&
      mixedSched.rows[1].status === 'PAID' &&
      mixedSched.rows[2].status === 'OVERDUE' &&
      mixedSched.rows[3].status === 'DUE_TODAY' &&
      mixedSched.rows[4].status === 'UPCOMING',
    'Status calculation accurately tags PAID / OVERDUE / DUE_TODAY / UPCOMING'
  );
  assert(
    mixedSched.paidCount === 2 &&
      mixedSched.overdueCount === 1 &&
      mixedSched.upcomingCount === 2 &&
      mixedSched.nextDueDate === '2026-12-03',
    `Summary counts and nextDueDate accurate (nextDueDate=${mixedSched.nextDueDate})`
  );

  const closedLoan = makeLoan({
    tenureUnits: 5,
    totalInstallmentsCount: 5,
    status: 'CLOSED_NOC_ISSUED',
    installmentsPaidCount: 3,
  });
  const closedSched = generateBusinessLoanSchedule(closedLoan, '2026-12-10');
  assert(
    closedSched.paidCount === 5 &&
      closedSched.rows.every((r) => r.status === 'PAID') &&
      closedSched.nextDueDate === null &&
      closedSched.remainingAmount === 0,
    'CLOSED_NOC_ISSUED marks all installments PAID with 0 remaining'
  );

  // 5. buildBusinessLoanPrintHtml: full pack, sections, EN/TA/Bilingual & XSS escape
  const xssLoan = makeLoan({
    tenureUnits: 4,
    totalInstallmentsCount: 4,
    customerName: '<script>alert(1)</script> MANIKANDAN',
    businessName: 'VELAN & SONS "GROCERY"',
  });
  const allHtml = buildBusinessLoanPrintHtml(xssLoan, { section: 'all', language: 'bilingual', todayIso: '2026-12-08' });
  assert(
    allHtml.includes('Official Business Loan Sanction Letter &amp; Key Fact Statement (KFS)') &&
      allHtml.includes('Amortized Installment Repayment Schedule') &&
      allHtml.includes(LOAN_TERMS_28_CLAUSES[0].titleEn) &&
      allHtml.includes(LOAN_TERMS_28_CLAUSES[27].titleEn) &&
      allHtml.includes(LOAN_TERMS_28_CLAUSES[27].titleTa),
    'Bilingual complete print pack renders Sanction, Schedule, and all 28 EN + Tamil clauses'
  );
  assert(
    !allHtml.includes('<script>alert(1)</script>') &&
      allHtml.includes('&lt;script&gt;alert(1)&lt;/script&gt; MANIKANDAN') &&
      allHtml.includes('VELAN &amp; SONS &quot;GROCERY&quot;'),
    'Print template safely HTML-escapes dynamic strings'
  );

  const sanctionOnlyHtml = buildBusinessLoanPrintHtml(xssLoan, { section: 'sanction', language: 'en' });
  const scheduleOnlyHtml = buildBusinessLoanPrintHtml(xssLoan, { section: 'schedule', language: 'en' });
  const termsOnlyTaHtml = buildBusinessLoanPrintHtml(xssLoan, { section: 'terms', language: 'ta' });

  assert(
    sanctionOnlyHtml.includes('SANCTION CUM KFS') &&
      !sanctionOnlyHtml.includes('REPAYMENT SCHEDULE') &&
      !sanctionOnlyHtml.includes('MASTER T&amp;C (28 CLAUSES)'),
    'Section filter "sanction" includes only Sanction Letter & KFS'
  );
  assert(
    scheduleOnlyHtml.includes('REPAYMENT SCHEDULE') &&
      !scheduleOnlyHtml.includes('SANCTION CUM KFS') &&
      !scheduleOnlyHtml.includes('MASTER T&amp;C (28 CLAUSES)'),
    'Section filter "schedule" includes only Repayment Schedule'
  );
  assert(
    termsOnlyTaHtml.includes('MASTER T&amp;C (28 CLAUSES)') &&
      termsOnlyTaHtml.includes(LOAN_TERMS_28_CLAUSES[0].titleTa) &&
      !termsOnlyTaHtml.includes('SANCTION CUM KFS') &&
      !termsOnlyTaHtml.includes('Amortized Installment Repayment Schedule'),
    'Section filter "terms" (ta) includes only Tamil 28 Terms & Declarations'
  );
  assert(
    allHtml.includes('class="sig-seal-img"') &&
      sanctionOnlyHtml.includes('class="sig-seal-img"') &&
      scheduleOnlyHtml.includes('class="sig-seal-img"') &&
      termsOnlyTaHtml.includes('class="sig-seal-img"') &&
      sanctionOnlyHtml.includes('data:image/png;base64,'),
    'Business Loan Sanction Letter, Schedule, and Master T&C print templates embed official embossed PNG seal'
  );

  console.log('\n------------------------------------------------------');
  console.log(` RESULTS: ${passed} passed, ${failed} failed`);
  console.log('------------------------------------------------------\n');

  if (failed > 0) {
    process.exit(1);
  }
}

runSuite();
