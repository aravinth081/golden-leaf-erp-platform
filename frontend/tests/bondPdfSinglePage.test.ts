// ──────────────────────────────────────────────────
// Golden Leaf Finance — Single-Page Investor & FD Bond PDF Verification Suite
// ──────────────────────────────────────────────────

declare const process: any;

import { buildInvestorBondPDFDoc, buildFDBondPDFDoc } from '../src/utils/pdfGenerator';
import type { Investor } from '../src/types/investor.types';
import type { FixedDeposit } from '../src/types/fd.types';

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

function runBondPdfSinglePageSuite() {
  console.log('\n======================================================');
  console.log(' RUNNING SINGLE-PAGE BOND PDF VERIFICATION SUITE');
  console.log('======================================================\n');

  // 1. Investor Capital Bond — Screenshot Case (MAHALAKSMI)
  const screenshotInvestor: Investor = {
    id: 'inv_1',
    investorId: 'GLF-INV-0005',
    companyId: 'GLF',
    branchId: 'BR-6805',
    branchName: 'GOBI MAIN BRANCH',
    category: 'Individual',
    fullName: 'MAHALAKSMI',
    fatherSpouseName: 'KUMARASAMY',
    dob: '1980-01-01',
    age: 46,
    gender: 'Female',
    primaryMobile: '7845123698',
    email: 'mahalaksmi001@gmail.com',
    address: {
      doorNo: '01',
      street: 'PERUMAL KOVIL STREET KUGALUR',
      town: 'GOBI',
      district: 'ERODE',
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
    activeFDsCount: 0,
    totalPrincipal: 950000,
    investmentAmount: 950000,
    interestRate: 12.0,
    tenureYears: 1,
    tenureMonths: 12,
    payoutFrequency: 'Monthly',
    investmentDate: '2026-12-08',
    maturityDate: '2027-12-08',
    totalInterestPayable: 114000,
    maturityAmount: 1064000,
    bondNumber: 'GLF/INV-BOND/2026/0005',
    monthlyInterest: 9500,
    createdAt: '2026-12-08T05:00:00Z',
    updatedAt: '2026-12-08T05:00:00Z',
  };

  console.log('1. INVESTOR CAPITAL BOND (STANDARD SCREENSHOT DATA):');
  const invDoc = buildInvestorBondPDFDoc(screenshotInvestor);
  const invPdfText = invDoc.output('datauristring');
  const invRawPdf = invDoc.output();
  assert(invDoc.getNumberOfPages() === 1, `Investor bond PDF has strictly 1 page (got ${invDoc.getNumberOfPages()})`);
  assert(invRawPdf.startsWith('%PDF-'), 'Investor bond output is valid %PDF- binary');
  assert(invRawPdf.length > 2500, `Investor bond PDF has non-trivial size (${invRawPdf.length} bytes)`);
  assert(invPdfText.includes('data:application/pdf'), 'Investor bond data URI generated cleanly');
  assert(invRawPdf.includes('GOLDENLEAF FINANCE'), 'Investor bond includes GOLDENLEAF FINANCE header');
  assert(invRawPdf.includes('/Subtype /Image'), 'Investor bond embeds official embossed PNG seal image');

  // 2. Investor Capital Bond — Long 250-char Address Stress Test
  console.log('\n2. INVESTOR CAPITAL BOND (250-CHAR ADDRESS STRESS TEST):');
  const longAddressInvestor: Investor = {
    ...screenshotInvestor,
    investorId: 'GLF-INV-0099',
    fullName: 'THIRUMATHI VENKATALAKSHMI SUBRAMANIAN CHETTIAR',
    bondNumber: 'GLF/INV-BOND/2026/0099',
    address: {
      doorNo: 'DOOR NO 148-B / BLOCK IV',
      street:
        'SRI PERUMAL KOVIL WEST CAR STREET OPPOSITE OLD PANCHAYAT UNION ELEMENTARY SCHOOL KUGALUR VILLAGE HAMLET NEAR WATER TANK ROAD',
      town: 'GOBICHETTIPALAYAM TALUK',
      district: 'ERODE DISTRICT',
      state: 'TAMIL NADU INDIA',
      pinCode: '638313',
    },
  };

  const stressDoc = buildInvestorBondPDFDoc(longAddressInvestor);
  const stressRawPdf = stressDoc.output();
  assert(
    stressDoc.getNumberOfPages() === 1,
    `Long-address investor bond PDF still fits strictly on 1 page (got ${stressDoc.getNumberOfPages()})`
  );
  assert(stressRawPdf.startsWith('%PDF-') && stressRawPdf.length > 2500, 'Long-address investor bond PDF is valid');

  // 3. FD Bond Certificate — Single-Page Check
  console.log('\n3. FD BOND CERTIFICATE (SINGLE PAGE VERIFICATION):');
  const sampleFD: FixedDeposit = {
    id: 'fd_1',
    fdNumber: 'GLF/FD/2026/0012',
    companyId: 'GLF',
    branchId: 'BR-6805',
    branchName: 'GOBI MAIN BRANCH',
    investorId: 'GLF-INV-0005',
    investorName: 'MAHALAKSMI',
    investorMobile: '7845123698',
    investorPan: 'ADCAH5012K',
    holdingPattern: 'Single Holder',
    scheme: 'non-cumulative',
    payoutFrequency: 'Monthly',
    payoutDate: '1st',
    principal: 500000,
    tenureYears: 2,
    tenureMonths: 0,
    tenureDays: 0,
    totalDays: 730,
    baseRate: 11.5,
    boosterRate: 0.5,
    effectiveRate: 12.0,
    isSeniorCitizen: false,
    isStaff: false,
    isRenewal: false,
    valueDate: '2026-12-08',
    maturityDate: '2028-12-08',
    periodicPayoutAmount: 5000,
    totalGrossInterest: 120000,
    tdsStatus: '15G',
    estimatedTDS: 0,
    netMaturityValue: 620000,
    fundingMode: 'RTGS',
    utrNumber: 'SBINR520261208001',
    paymentDate: '2026-12-08',
    nominee: {
      fullName: 'KUMARASAMY',
      relationship: 'Spouse',
      dob: '1976-04-10',
    },
    maturityInstruction: 'Auto-Close & Credit to Bank',
    status: 'Active',
    bondIssued: true,
    bondIssuedAt: '2026-12-08',
    createdAt: '2026-12-08T05:00:00Z',
    updatedAt: '2026-12-08T05:00:00Z',
  };

  const fdDoc = buildFDBondPDFDoc(sampleFD, screenshotInvestor, 'Fixed Deposit (FD) Bond');
  const fdRawPdf = fdDoc.output();
  assert(fdDoc.getNumberOfPages() === 1, `FD bond PDF has strictly 1 page (got ${fdDoc.getNumberOfPages()})`);
  assert(fdRawPdf.startsWith('%PDF-') && fdRawPdf.length > 2500, `FD bond PDF is valid (${fdRawPdf.length} bytes)`);
  assert(fdRawPdf.includes('GOLDENLEAF FINANCE'), 'FD bond includes GOLDENLEAF FINANCE header');

  console.log('\n------------------------------------------------------');
  console.log(` RESULTS: ${passed} passed, ${failed} failed`);
  console.log('------------------------------------------------------\n');

  if (failed > 0) {
    process.exit(1);
  }
}

runBondPdfSinglePageSuite();
