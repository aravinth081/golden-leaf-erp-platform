import assert from 'node:assert/strict';
import { formatTenureFromMonths, formatInvestorTenure, formatFDTenure } from '../src/utils/tenureFormat';
import { buildInvestorBondPDFDoc, buildFDBondPDFDoc } from '../src/utils/pdfGenerator';

let passed = 0;
let failed = 0;

function check(cond: boolean, label: string) {
  if (cond) {
    console.log(`  ✓ ${label}`);
    passed++;
  } else {
    console.error(`  ✗ FAIL: ${label}`);
    failed++;
  }
}

console.log('\n=== Investment Tenure Format Verification ===\n');

// 1. Exact table cases via formatTenureFromMonths
check(formatTenureFromMonths(60) === '5 Years', '60 months -> "5 Years"');
check(formatTenureFromMonths(36) === '3 Years', '36 months -> "3 Years"');
check(formatTenureFromMonths(24) === '2 Years', '24 months -> "2 Years"');
check(formatTenureFromMonths(12) === '1 Year', '12 months -> "1 Year"');
check(formatTenureFromMonths(22) === '1 Year 10 Months', '22 months -> "1 Year 10 Months"');
check(formatTenureFromMonths(18) === '1 Year 6 Months', '18 months -> "1 Year 6 Months"');
check(formatTenureFromMonths(13) === '1 Year 1 Month', '13 months -> "1 Year 1 Month"');
check(formatTenureFromMonths(6) === '6 Months', '6 months -> "6 Months"');
check(formatTenureFromMonths(1) === '1 Month', '1 month -> "1 Month"');

// 2. Investor tenure edge cases (total months stored alongside rounded tenureYears)
check(formatInvestorTenure(60, 5) === '5 Years', 'Investor (60m, 5y) -> "5 Years"');
check(formatInvestorTenure(undefined, 5) === '5 Years', 'Investor (undefined, 5y) -> "5 Years"');
check(formatInvestorTenure(36, 3) === '3 Years', 'Investor (36m, 3y) -> "3 Years"');
check(formatInvestorTenure(24, 2) === '2 Years', 'Investor (24m, 2y) -> "2 Years"');
check(formatInvestorTenure(22, 2) === '1 Year 10 Months', 'Investor (22m, rounded 2y) -> "1 Year 10 Months"');
check(formatInvestorTenure(18, 2) === '1 Year 6 Months', 'Investor (18m, rounded 2y) -> "1 Year 6 Months"');
check(formatInvestorTenure(6, 1) === '6 Months', 'Investor (6m, min 1y) -> "6 Months"');

// 3. FD tenure additive component cases
check(formatFDTenure({ tenureYears: 5, tenureMonths: 0, totalDays: 1825 }) === '5 Years', 'FD 5y 0m -> "5 Years"');
check(formatFDTenure({ tenureYears: 3, tenureMonths: 0, totalDays: 1095 }) === '3 Years', 'FD 3y 0m -> "3 Years"');
check(formatFDTenure({ tenureYears: 2, tenureMonths: 0, totalDays: 730 }) === '2 Years', 'FD 2y 0m -> "2 Years"');
check(formatFDTenure({ tenureYears: 1, tenureMonths: 10, totalDays: 665 }) === '1 Year 10 Months', 'FD 1y 10m -> "1 Year 10 Months"');
check(formatFDTenure({ tenureYears: 1, tenureMonths: 6, totalDays: 545 }) === '1 Year 6 Months', 'FD 1y 6m -> "1 Year 6 Months"');
check(formatFDTenure({ tenureYears: 0, tenureMonths: 6, totalDays: 180 }) === '6 Months', 'FD 0y 6m -> "6 Months"');
check(formatFDTenure({ tenureYears: 0, tenureMonths: 24, totalDays: 720 }) === '2 Years', 'FD 0y 24m -> "2 Years"');
check(formatFDTenure({ tenureYears: 0, tenureMonths: 0, tenureDays: 180, totalDays: 180 }) === '180 Days', 'FD 180 Days -> "180 Days"');

// 4. Investor Bond PDF output check (5 Years, never "5 Year(s) (60 Months)" or "5 Years (60 Months)")
const invPdf = buildInvestorBondPDFDoc({
  id: 'inv-1',
  investorId: 'GLF-INV-0001',
  companyId: 'GLF',
  branchId: 'CORPORATE',
  branchName: 'Golden Leaf Finance',
  category: 'Individual',
  fullName: 'Test Investor',
  fatherSpouseName: 'Parent',
  dob: '1985-05-01',
  age: 41,
  gender: 'Male',
  primaryMobile: '9876543210',
  address: { doorNo: '1', street: 'Main', town: 'Chennai', district: 'Chennai', state: 'TN', pinCode: '600001' },
  pan: 'ABCDE1234F',
  aadhaar: '123412341234',
  taxDeclaration: 'Standard TDS',
  kycStatus: 'Verified',
  documents: {},
  bankAccount: { holderName: 'Test Investor', bankName: 'SBI', branchName: 'Main', accountNumber: '1234567890', ifsc: 'SBIN0001234', accountType: 'Savings', payoutMode: 'NEFT' },
  activeFDsCount: 0,
  totalPrincipal: 500000,
  investmentAmount: 500000,
  interestRate: 12,
  tenureYears: 5,
  tenureMonths: 60,
  payoutFrequency: 'Monthly',
  investmentDate: '2026-12-11',
  maturityDate: '2031-12-11',
  totalInterestPayable: 300000,
  maturityAmount: 800000,
  monthlyInterest: 5000,
  bondNumber: 'GLF/INV-BOND/2026/0001',
  createdAt: '2026-12-11T00:00:00.000Z',
} as any);
const invPdfStr = `${invPdf.output()}\n${((invPdf as any).internal?.pages || []).flat().join('\n')}`;
check(invPdfStr.includes('5 Years'), 'Investor Bond PDF renders "5 Years"');
check(
  !invPdfStr.includes('Year(s)') && !invPdfStr.includes('(60 Months)'),
  'Investor Bond PDF never renders "Year(s)" or "(60 Months)"'
);

// 5. FD Bond PDF output check (5 Years, never "5 Year(s)")
const fdPdf = buildFDBondPDFDoc({
  id: 'fd-1',
  fdNumber: 'GLF-FD-2026-0001',
  investorId: 'GLF-INV-0001',
  investorName: 'Test Depositor',
  investorMobile: '9876543210',
  investorPan: 'ABCDE1234F',
  branchId: 'BR-01',
  branchName: 'Main Branch',
  scheme: 'non-cumulative',
  payoutFrequency: 'Monthly',
  principal: 500000,
  effectiveRate: 12,
  baseRate: 12,
  boosterRate: 0,
  tenureYears: 5,
  tenureMonths: 0,
  tenureDays: 0,
  totalDays: 1825,
  valueDate: '2026-12-11',
  maturityDate: '2031-12-11',
  periodicPayoutAmount: 5000,
  totalGrossInterest: 300000,
  maturityAmount: 800000,
  holdingPattern: 'Single',
  tdsStatus: 'Standard TDS',
  nominee: { name: 'Nominee', relationship: 'Spouse', age: 35 },
  status: 'Active',
  createdAt: '2026-12-11T00:00:00.000Z',
} as any);
const fdPdfStr = `${fdPdf.output()}\n${((fdPdf as any).internal?.pages || []).flat().join('\n')}`;
check(fdPdfStr.includes('5 Years'), 'FD Bond PDF renders "5 Years"');
check(!fdPdfStr.includes('Year(s)') && !fdPdfStr.includes('Month(s)'), 'FD Bond PDF never renders "Year(s)" or "Month(s)"');

console.log(`\n${passed} passed, ${failed} failed.`);
assert.equal(failed, 0, 'All tenure format checks must pass');
