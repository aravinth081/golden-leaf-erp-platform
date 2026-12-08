// ──────────────────────────────────────────────────
// Golden Leaf Finance — Investor & FD Strict Isolation Verification Suite
// Ensures Investor Master and Fixed Deposit (FD) records & amounts never mix
// ──────────────────────────────────────────────────

declare const process: any;

import { state } from './fakes/supabase';
import { invalidateQueryCache } from '../src/lib/queryCache';
import {
  createInvestor,
  getInvestors,
  getLocalInvestors,
  getInvestorMetrics,
  searchInvestorsLocally,
} from '../src/services/investorService';
import {
  createFDCustomer,
  bookFixedDeposit,
  approveFixedDeposit,
  getFixedDeposits,
  getFDCustomers,
  searchFDCustomersLocally,
  getFDKPIMetrics,
} from '../src/services/fdService';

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

async function runIsolationSuite() {
  console.log('\n======================================================');
  console.log(' RUNNING INVESTOR <-> FD STRICT ISOLATION SUITE');
  console.log('======================================================\n');

  const ls = (globalThis as any).localStorage;
  ls.clear();
  state.rows = [];
  invalidateQueryCache();

  // 1. Register an Investor ONLY -> must NOT appear in FD
  console.log('1. REGISTER INVESTOR ONLY -> ZERO LEAK INTO FD:');
  const investor1 = await createInvestor({
    category: 'Individual',
    fullName: 'MAHALAKSMI',
    fatherSpouseName: 'KUMARASAMY',
    dob: '1980-01-01',
    gender: 'Female',
    investmentAmount: 950000,
    interestRate: 12.0,
    tenureYears: 1,
    tenureMonths: 12,
    payoutFrequency: 'Monthly',
    investmentDate: '2026-12-08',
    primaryMobile: '7845123698',
    doorNo: '01',
    street: 'PERUMAL KOVIL STREET KUGALUR',
    town: 'Kugalur',
    district: 'Erode',
    state: 'Tamil Nadu',
    pinCode: '638313',
    branchId: 'BR-6805',
    branchName: 'GOBI MAIN BRANCH',
    pan: 'ADCAH5012K',
    aadhaar: '788754435245',
    taxDeclaration: '15G',
    bankHolderName: 'MAHALAKSMI',
    bankName: 'State Bank of India',
    bankBranch: 'Gobichettipalayam',
    accountNumber: '123456781234',
    accountNumberConfirm: '123456781234',
    ifsc: 'SBIN0008855',
    accountType: 'Savings',
    payoutMode: 'RTGS',
  });

  invalidateQueryCache();
  const invs1 = await getInvestors();
  const fds1 = await getFixedDeposits();
  const fdCusts1 = await getFDCustomers();
  const fdSearch1 = searchFDCustomersLocally('MAHALAKSMI');
  const fdKpi1 = getFDKPIMetrics();
  const invKpi1 = getInvestorMetrics();

  assert(investor1.investorId === 'GLF-INV-0001', `Investor created with GLF-INV ID (${investor1.investorId})`);
  assert(invs1.length === 1 && invs1[0].totalPrincipal === 950000, 'Investor visible in getInvestors() with Rs. 9,50,000');
  assert(invKpi1.totalInvestors === 1 && invKpi1.totalPrincipal === 950000, 'getInvestorMetrics() reflects Rs. 9,50,000');
  assert(fds1.length === 0, `getFixedDeposits() has 0 records (got ${fds1.length})`);
  assert(fdCusts1.length === 0, `getFDCustomers() has 0 records (got ${fdCusts1.length})`);
  assert(fdSearch1.length === 0, 'searchFDCustomersLocally() does NOT return Investor records');
  assert(fdKpi1.totalCorpus === 0 && fdKpi1.totalCount === 0, 'getFDKPIMetrics() remains 0');

  // 2. Register an FD Customer + Book FD ONLY -> must NOT appear in Investors
  console.log('\n2. REGISTER FD CUSTOMER & BOOK FD -> ZERO LEAK INTO INVESTORS:');
  const fdCust1 = await createFDCustomer({
    companyId: 'company_main',
    branchId: 'BR-01',
    branchName: 'Main Branch - Anna Nagar',
    category: 'Individual',
    fullName: 'ARUN KUMAR',
    fatherSpouseName: 'VELU',
    dob: '1985-05-15',
    age: 41,
    gender: 'Male',
    primaryMobile: '9876501234',
    address: {
      doorNo: '12',
      street: '2nd Avenue',
      town: 'Anna Nagar',
      district: 'Chennai',
      state: 'Tamil Nadu',
      pinCode: '600040',
    },
    pan: 'ARUNK1234F',
    aadhaar: '112233445566',
    taxDeclaration: 'Standard TDS',
    kycStatus: 'Verified',
    documents: {},
    bankAccount: {
      holderName: 'ARUN KUMAR',
      bankName: 'Indian Bank',
      branchName: 'Anna Nagar',
      accountNumber: '9876543210',
      ifsc: 'IDIB000A001',
      accountType: 'Savings',
      payoutMode: 'NEFT',
    },
  });

  const bookedFD = await bookFixedDeposit({
    companyId: 'company_main',
    branchId: fdCust1.branchId,
    branchName: fdCust1.branchName,
    investorId: fdCust1.customerId,
    investorName: fdCust1.fullName,
    investorMobile: fdCust1.primaryMobile,
    investorPan: fdCust1.pan,
    holdingPattern: 'Single Holder',
    scheme: 'non-cumulative',
    payoutFrequency: 'Monthly',
    payoutDate: '1st',
    principal: 300000,
    tenureYears: 1,
    tenureMonths: 0,
    tenureDays: 0,
    totalDays: 365,
    baseRate: 9.5,
    boosterRate: 0,
    effectiveRate: 9.5,
    isSeniorCitizen: false,
    isStaff: false,
    isRenewal: false,
    valueDate: '2026-12-08',
    maturityDate: '2027-12-08',
    periodicPayoutAmount: 2375,
    totalGrossInterest: 28500,
    tdsStatus: 'Standard TDS',
    estimatedTDS: 2850,
    netMaturityValue: 325650,
    fundingMode: 'NEFT',
    utrNumber: 'NEFT20261208001',
    paymentDate: '2026-12-08',
    nominee: { fullName: 'MEENA', relationship: 'Spouse', dob: '1988-02-02' },
    maturityInstruction: 'Auto-Close & Credit to Bank',
  });
  await approveFixedDeposit(bookedFD.id, 'admin');

  invalidateQueryCache();
  const invs2 = await getInvestors();
  const localInvs2 = getLocalInvestors();
  const invSearchArun = searchInvestorsLocally('ARUN');
  const invKpi2 = getInvestorMetrics();
  const fdCusts2 = await getFDCustomers();
  const fdSearchArun = searchFDCustomersLocally('ARUN');
  const fds2 = await getFixedDeposits();
  const fdKpi2 = getFDKPIMetrics(undefined, fds2);

  assert(fdCust1.customerId === 'GLF-CUST-0001', `FD Customer uses GLF-CUST ID (${fdCust1.customerId})`);
  assert(invs2.length === 1 && localInvs2.length === 1, 'Investor directory count stays 1 (FD customer NOT added)');
  assert(invSearchArun.length === 0, 'searchInvestorsLocally() does NOT return FD customer ARUN KUMAR');
  assert(invKpi2.totalPrincipal === 950000, `Investor total principal stays 950000 (got ${invKpi2.totalPrincipal})`);
  assert(fdCusts2.length === 1 && fdCusts2[0].totalPrincipal === 300000, 'FD Customer visible in getFDCustomers() with Rs. 3,00,000');
  assert(fdSearchArun.length === 1 && fdSearchArun[0].activeFDsCount === 1, 'searchFDCustomersLocally() finds ARUN KUMAR with 1 active FD');
  assert(fdKpi2.totalCorpus === 300000 && fdKpi2.activeBondsCount === 1, `FD KPI corpus is strictly Rs. 3,00,000 (got ${fdKpi2.totalCorpus})`);

  // 3. Same Person Registered Separately in Both Sections (Admin Company-Wide Check)
  console.log('\n3. SAME PAN/NAME/MOBILE IN BOTH SECTIONS -> ZERO AMOUNT MERGING:');
  const samePersonFDCust = await createFDCustomer({
    companyId: 'company_main',
    branchId: 'BR-6805',
    branchName: 'GOBI MAIN BRANCH',
    category: 'Individual',
    fullName: 'MAHALAKSMI',
    fatherSpouseName: 'KUMARASAMY',
    dob: '1980-01-01',
    age: 46,
    gender: 'Female',
    primaryMobile: '7845123698',
    address: {
      doorNo: '01',
      street: 'PERUMAL KOVIL STREET KUGALUR',
      town: 'Kugalur',
      district: 'Erode',
      state: 'Tamil Nadu',
      pinCode: '638313',
    },
    pan: 'ADCAH5012K',
    aadhaar: '788754435245',
    taxDeclaration: '15G',
    kycStatus: 'Verified',
    documents: {},
    bankAccount: {
      holderName: 'MAHALAKSMI',
      bankName: 'State Bank of India',
      branchName: 'Gobichettipalayam',
      accountNumber: '123456781234',
      ifsc: 'SBIN0008855',
      accountType: 'Savings',
      payoutMode: 'RTGS',
    },
  });

  const mahalaksmiFD = await bookFixedDeposit({
    companyId: 'company_main',
    branchId: 'BR-6805',
    branchName: 'GOBI MAIN BRANCH',
    investorId: samePersonFDCust.customerId,
    investorName: samePersonFDCust.fullName,
    investorMobile: samePersonFDCust.primaryMobile,
    investorPan: samePersonFDCust.pan,
    holdingPattern: 'Single Holder',
    scheme: 'cumulative',
    payoutFrequency: 'At Maturity',
    payoutDate: 'Anniversary',
    principal: 400000,
    tenureYears: 1,
    tenureMonths: 0,
    tenureDays: 0,
    totalDays: 365,
    baseRate: 10.0,
    boosterRate: 0,
    effectiveRate: 10.0,
    isSeniorCitizen: false,
    isStaff: false,
    isRenewal: false,
    valueDate: '2026-12-08',
    maturityDate: '2027-12-08',
    periodicPayoutAmount: 0,
    totalGrossInterest: 40000,
    tdsStatus: '15G',
    estimatedTDS: 0,
    netMaturityValue: 440000,
    fundingMode: 'RTGS',
    utrNumber: 'SBINR9999999',
    paymentDate: '2026-12-08',
    nominee: { fullName: 'KUMARASAMY', relationship: 'Spouse', dob: '1976-01-01' },
    maturityInstruction: 'Auto-Close & Credit to Bank',
  });
  await approveFixedDeposit(mahalaksmiFD.id, 'admin');

  invalidateQueryCache();
  const invs3 = await getInvestors();
  const mahaInv = invs3.find((i) => i.pan === 'ADCAH5012K');
  const fds3 = await getFixedDeposits();
  const fdKpi3 = getFDKPIMetrics(undefined, fds3);
  const invKpi3 = getInvestorMetrics();

  assert(
    mahaInv?.totalPrincipal === 950000 && mahaInv?.activeFDsCount === 0,
    `Investor MAHALAKSMI principal remains strictly Rs. 9,50,000 with activeFDsCount=0 (got ${mahaInv?.totalPrincipal}, activeFDs=${mahaInv?.activeFDsCount})`
  );
  assert(
    invKpi3.totalPrincipal === 950000,
    `Admin company-wide Investor total remains Rs. 9,50,000 (got ${invKpi3.totalPrincipal})`
  );
  assert(
    fdKpi3.totalCorpus === 700000 && fdKpi3.activeBondsCount === 2,
    `Admin company-wide FD Corpus is strictly Rs. 7,00,000 (3L + 4L, excluding Investor 9.5L; got ${fdKpi3.totalCorpus})`
  );

  // 4. Legacy cust_* / GLF-CUST-* entries inside investors storage are stripped
  console.log('\n4. LEGACY FD CUSTOMER STRIPPING IN INVESTOR SERVICE:');
  const rawWithLegacy = [
    ...getLocalInvestors(),
    {
      id: 'cust_999',
      investorId: 'GLF-CUST-0099',
      fullName: 'LEGACY MIXED',
      pan: 'XXXXX9999X',
      primaryMobile: '9999999999',
      branchId: 'BR-01',
      totalPrincipal: 0,
      monthlyInterest: 0,
      activeFDsCount: 0,
    },
  ];
  ls.setItem('glf_investors_cache_v1', JSON.stringify(rawWithLegacy));
  const cleanedLocal = getLocalInvestors();
  assert(
    cleanedLocal.length === 1 && cleanedLocal.every((i) => !String(i.investorId).startsWith('GLF-CUST-')),
    `getLocalInvestors() filters out legacy GLF-CUST/cust_ records (count=${cleanedLocal.length})`
  );

  console.log('\n------------------------------------------------------');
  console.log(` RESULTS: ${passed} passed, ${failed} failed`);
  console.log('------------------------------------------------------\n');

  if (failed > 0) {
    process.exit(1);
  }
}

runIsolationSuite().catch((err) => {
  console.error(err);
  process.exit(1);
});
