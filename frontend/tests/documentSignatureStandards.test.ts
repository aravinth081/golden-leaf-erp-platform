// ──────────────────────────────────────────────────
// Golden Leaf Finance — Platform-Wide Signature Standards Verification Suite
// ──────────────────────────────────────────────────

import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
  buildBillPDFDoc,
  buildFDBondPDFDoc,
  buildForm16APDFDoc,
  buildGoldLoanPawnTicketPDFDoc,
  buildInvestorBondPDFDoc,
} from '../src/utils/pdfGenerator';
import { buildBusinessLoanPrintHtml } from '../src/utils/businessLoanPrintTemplate';
import { resolveGoldRedemptionReleaserLabel } from '../src/utils/goldLoanCalculations';
import {
  buildBondCertificatePrintHtml,
  buildInvestorBondRows,
  computeBondReturnSummary,
} from '../src/utils/bondPrintTemplate';
import { numberToWordsTa } from '../src/utils/documentLanguage';
import type { FixedDeposit } from '../src/types/fd.types';
import type { Investor } from '../src/types/investor.types';
import type { GoldLoanRecord } from '../src/types/goldLoan.types';
import type { BusinessLoanRecord } from '../src/types/businessLoan.types';

function extractPdfContent(doc: any): { text: string; pages: number; totalLen: number } {
  const internal = doc.internal;
  const pageCount = internal.getNumberOfPages();
  let combined = '';
  for (let i = 1; i <= pageCount; i++) {
    const pageStream = internal.pages[i];
    if (Array.isArray(pageStream)) {
      combined += pageStream.join('\n') + '\n';
    }
  }
  const plainText = combined
    .replace(/\\([()\\])/g, '$1')
    .replace(/\r/g, '\n');
  const rawPdf: string = typeof doc.output === 'function' ? String(doc.output() || '') : combined;
  return { text: plainText, pages: pageCount, totalLen: rawPdf.length };
}

function runTests(): void {
  let passed = 0;

  // 1. Receipt PDF (buildBillPDFDoc) — 3-column signature block: Customer | Branch Manager | Authorised By + Golden Leaf Finance + Official Seal
  const receiptDoc = buildBillPDFDoc({
    receiptNo: 'GLF-RCPT-2026-0091',
    date: '2026-12-25',
    time: '11:15 AM',
    customerName: 'Lakshmi M',
    customerId: 'CUST-1042',
    phone: '9876543210',
    loanId: 'GLF-GRP-2026-088',
    installmentNo: '12 / 50',
    demandAmount: 1500,
    collectedAmount: 1500,
    paymentMode: 'Cash',
    status: 'Paid',
    agentName: 'Suresh CRO',
    branchName: 'Gobi Main Branch',
  });
  const receiptExtracted = extractPdfContent(receiptDoc);
  assert.ok(receiptExtracted.text.includes('Customer'), 'Receipt PDF includes Customer signature heading');
  assert.ok(receiptExtracted.text.includes('Branch Manager'), 'Receipt PDF includes Branch Manager signature heading');
  assert.ok(receiptExtracted.text.includes('Authorised By'), 'Receipt PDF includes Authorised By heading');
  assert.ok(receiptExtracted.text.includes('Golden Leaf Finance'), 'Receipt PDF includes Golden Leaf Finance sub-label');
  assert.ok(!receiptExtracted.text.includes('Sign Above'), 'Receipt PDF has clean blank signature space without Sign Above clutter');
  passed++;

  // 2. Gold Loan Pawn Ticket PDF (buildGoldLoanPawnTicketPDFDoc)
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
  const pawnDoc = buildGoldLoanPawnTicketPDFDoc(goldLoan);
  const pawnExtracted = extractPdfContent(pawnDoc);
  assert.ok(pawnExtracted.text.includes('Customer'), 'Gold Pawn Ticket PDF has Customer signature label');
  assert.ok(pawnExtracted.text.includes('Branch Manager'), 'Gold Pawn Ticket PDF has Branch Manager signature label');
  assert.ok(pawnExtracted.text.includes('Authorised By'), 'Gold Pawn Ticket PDF has Authorised By label');
  assert.ok(pawnExtracted.text.includes('Golden Leaf Finance'), 'Gold Pawn Ticket PDF has Golden Leaf Finance sub-label');
  assert.ok(!pawnExtracted.text.includes('PURITY & WT VERIFIED'), 'Gold Pawn Ticket PDF removes extra PURITY & WT VERIFIED stamp clutter');
  passed++;

  // 3. FD Bond PDF (Seal & Non-Seal) + Investor Bond PDF
  const sampleFd: FixedDeposit = {
    id: 'fd_sig_test',
    fdNumber: 'GLF/FD/2026/0099',
    companyId: 'GLF',
    branchId: 'BR-02',
    branchName: 'GOBI MAIN BRANCH',
    investorId: 'CUS-99',
    investorName: 'VENKATESWARA',
    investorMobile: '8585854272',
    investorPan: 'GGZPH8054H',
    holdingPattern: 'Single Holder',
    scheme: 'cumulative',
    payoutFrequency: 'At Maturity',
    payoutDate: 'Anniversary',
    principal: 100000,
    tenureYears: 1,
    tenureMonths: 0,
    tenureDays: 0,
    totalDays: 365,
    baseRate: 8.5,
    boosterRate: 0.5,
    effectiveRate: 9.0,
    isSeniorCitizen: false,
    isStaff: false,
    isRenewal: false,
    valueDate: '2026-11-17',
    maturityDate: '2027-11-17',
    periodicPayoutAmount: 0,
    totalGrossInterest: 9308,
    tdsStatus: '15G',
    estimatedTDS: 0,
    netMaturityValue: 109308,
    fundingMode: 'NEFT',
    utrNumber: 'UTR123456',
    paymentDate: '2026-11-17',
    nominee: {
      fullName: 'PADMAVATI LAKSHMI',
      relationship: 'Spouse',
      dob: '1988-05-12',
    },
    maturityInstruction: 'Auto-Close & Credit to Bank',
    status: 'Active',
    bondIssued: true,
    bondIssuedAt: '2026-11-17T10:00:00Z',
    createdAt: '2026-11-17T10:00:00Z',
    updatedAt: '2026-11-17T10:00:00Z',
  };

  const fdSealDoc = buildFDBondPDFDoc(sampleFd, null, undefined, { includeSeal: true });
  const fdSealExtracted = extractPdfContent(fdSealDoc);
  assert.equal(fdSealExtracted.pages, 1, 'FD Bond Seal PDF renders on single page');
  assert.ok(fdSealExtracted.text.includes('Customer'), 'FD Bond Seal PDF has Customer');
  assert.ok(fdSealExtracted.text.includes('Branch Manager'), 'FD Bond Seal PDF has Branch Manager');
  assert.ok(fdSealExtracted.text.includes('Authorised By'), 'FD Bond Seal PDF has Authorised By');
  assert.ok(fdSealExtracted.text.includes('Golden Leaf Finance (Official Seal)'), 'FD Bond Seal PDF has Official Seal subtitle');

  const fdNonSealDoc = buildFDBondPDFDoc(sampleFd, null, undefined, { includeSeal: false });
  const fdNonSealExtracted = extractPdfContent(fdNonSealDoc);
  assert.equal(fdNonSealExtracted.pages, 1, 'FD Bond Non-Seal PDF renders on single page');
  assert.ok(fdNonSealExtracted.text.includes('Authorised By'), 'FD Bond Non-Seal PDF has Authorised By');
  assert.ok(!fdNonSealExtracted.text.includes('Official Seal'), 'FD Bond Non-Seal PDF omits Official Seal text');
  assert.ok(fdSealExtracted.totalLen > fdNonSealExtracted.totalLen + 1000, 'FD Bond Non-Seal omits binary seal image');

  const sampleInv: Investor = {
    id: 'inv_sig_1',
    investorId: 'GLF-INV-0099',
    companyId: 'GLF',
    branchId: 'BR-02',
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
      street: 'Perumal Kovil Street',
      town: 'Gobi',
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
      accountNumber: '12345678901',
      ifsc: 'SBIN0000123',
      accountType: 'Savings',
      payoutMode: 'NEFT',
    },
    activeFDsCount: 0,
    totalPrincipal: 500000,
    investmentAmount: 500000,
    interestRate: 12.0,
    tenureYears: 1,
    tenureMonths: 12,
    payoutFrequency: 'Monthly',
    investmentDate: '2026-12-01',
    maturityDate: '2027-12-01',
    totalInterestPayable: 60000,
    maturityAmount: 560000,
    bondNumber: 'GLF/INV-BOND/2026/0099',
    monthlyInterest: 5000,
    createdAt: '2026-12-01T10:00:00Z',
    updatedAt: '2026-12-01T10:00:00Z',
  };
  const invSealDoc = buildInvestorBondPDFDoc(sampleInv, { includeSeal: true });
  const invSealExtracted = extractPdfContent(invSealDoc);
  assert.equal(invSealExtracted.pages, 1, 'Investor Bond PDF renders on single page');
  assert.ok(invSealExtracted.text.includes('Customer'), 'Investor Bond PDF has Customer');
  assert.ok(invSealExtracted.text.includes('Authorised By'), 'Investor Bond PDF has Authorised By');
  passed++;

  // 4. Form 16A PDF (buildForm16APDFDoc)
  const form16ADoc = buildForm16APDFDoc({
    deducteeName: 'MAHALAKSMI',
    pan: 'ADCAH5012K',
    addressLine: '01 Perumal Kovil St, Gobi',
    taxDeclaration: '15G',
    isInvestorMode: true,
    instrumentSummary: 'GLF-INV-0099',
    totalPrincipal: 500000,
    totalInterestCredited: 45000,
    tdsDeducted: 0,
    bankName: 'State Bank of India',
    bankBranch: 'Gobichettipalayam',
    accountNumber: '12345678901',
    ifsc: 'SBIN0000123',
    branchName: 'GOBI MAIN BRANCH',
  });
  const form16AExtracted = extractPdfContent(form16ADoc);
  assert.ok(form16AExtracted.text.includes('Authorised By'), 'Form 16A PDF uses Authorised By heading');
  assert.ok(form16AExtracted.text.includes('Golden Leaf Finance (Official Seal)'), 'Form 16A PDF uses Golden Leaf Finance Official Seal subtitle');
  passed++;

  // 5. Business Loan Print HTML Template (buildBusinessLoanPrintHtml)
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
  const bizHtml = buildBusinessLoanPrintHtml(bizLoan, { section: 'all', language: 'en' });
  assert.ok(bizHtml.includes('Customer'), 'Business Loan print HTML includes Customer signature label');
  assert.ok(bizHtml.includes('Authorised By'), 'Business Loan print HTML includes Authorised By');
  assert.ok(bizHtml.includes('Golden Leaf Finance'), 'Business Loan print HTML includes Golden Leaf Finance');
  assert.ok(!bizHtml.includes('Signature / Thumb: ____'), 'Business Loan print HTML leaves blank space instead of inline Signature / Thumb underscore clutter');
  passed++;

  // 6. Source checks across modal & print templates (no Admin label on documents, clean blank signature spaces, Official Seal wired)
  const checks: { file: string; mustInclude: string[]; mustExclude: string[] }[] = [
    {
      file: '../src/modules/loans/gold/components/GoldLoanPawnTicketModal.tsx',
      mustInclude: ['Customer', 'Branch Manager', 'Authorised By', 'Golden Leaf Finance', 'OFFICIAL_SEAL_URL'],
      mustExclude: ['Sign Above', 'PURITY VERIFIED', 'Signature Validated'],
    },
    {
      file: '../src/modules/loans/gold/components/GoldLoanRedemptionModal.tsx',
      mustInclude: ['Customer', 'Branch Manager', 'Admin', 'Authorised By', 'Golden Leaf Finance', 'OFFICIAL_SEAL_URL', 'resolveGoldRedemptionReleaserLabel'],
      mustExclude: ['Sign Above'],
    },
    {
      file: '../src/modules/loans/business/components/BusinessLoanNOCModal.tsx',
      mustInclude: ['Customer', 'Branch Manager', 'Authorised By', 'Golden Leaf Finance', 'OFFICIAL_SEAL_URL'],
      mustExclude: ['Authorized Admin'],
    },
    {
      file: '../src/modules/loans/business/components/BusinessLoanReceiptModal.tsx',
      mustInclude: ['Customer', 'Branch Manager', 'Authorised By', 'Golden Leaf Finance', 'OFFICIAL_SEAL_URL'],
      mustExclude: ['Authorized Admin'],
    },
    {
      file: '../src/modules/loan/components/SanctionLetterViewer.tsx',
      mustInclude: ['Customer', 'Authorised By', 'Golden Leaf Finance', 'OFFICIAL_SEAL_URL'],
      mustExclude: ['Signature / Thumb: ____', 'Authorized Admin'],
    },
    {
      file: '../src/modules/loans/business/components/BusinessLoanSanctionLetterModal.tsx',
      mustInclude: ['Customer', 'Authorised By', 'Golden Leaf Finance', 'OFFICIAL_SEAL_URL'],
      mustExclude: ['Signature / Thumb: ____', 'Authorized Admin'],
    },
    {
      file: '../src/modules/attendance/components/RelievingLetterModal.tsx',
      mustInclude: ['Authorised By — Golden Leaf Finance', 'OFFICIAL_SEAL_URL'],
      mustExclude: ['Approved & Issued By — Admin'],
    },
    {
      file: '../src/data/loanTermsData.ts',
      mustInclude: ['Authorised By — Golden Leaf Finance'],
      mustExclude: ['Authorized Admin'],
    },
  ];

  for (const check of checks) {
    const src = fs.readFileSync(path.resolve(__dirname, check.file), 'utf-8');
    for (const token of check.mustInclude) {
      assert.ok(src.includes(token), `${path.basename(check.file)} includes "${token}"`);
    }
    for (const banned of check.mustExclude) {
      assert.ok(!src.includes(banned), `${path.basename(check.file)} excludes "${banned}"`);
    }
    passed++;
  }

  // 7. Gold Loan Redemption Release Role Resolution (Admin -> "Admin", BM -> "Branch Manager", no person name shown)
  assert.equal(
    resolveGoldRedemptionReleaserLabel({ releasedByRole: 'admin', releasedByBranchManager: 'Karthikkannan D' }),
    'Admin',
    'Admin gold release resolves strictly to Admin label'
  );
  assert.equal(
    resolveGoldRedemptionReleaserLabel({ releasedByRole: 'branch_manager', releasedByBranchManager: 'Loki BM' }),
    'Branch Manager',
    'Branch Manager gold release resolves strictly to Branch Manager label'
  );
  assert.equal(
    resolveGoldRedemptionReleaserLabel({ releasedByBranchManager: 'Karthikkannan D' }),
    'Admin',
    'Legacy gold release by Admin account name Karthikkannan D resolves cleanly to Admin'
  );
  assert.equal(
    resolveGoldRedemptionReleaserLabel({ releasedByBranchManager: 'Suriya' }),
    'Branch Manager',
    'Legacy gold release by branch manager defaults cleanly to Branch Manager'
  );
  passed++;

  // 8. Bond Return & Maturity Figures (Monthly Interest Paid vs No Pay Interest) + Tamil Support
  const summaryPaid = computeBondReturnSummary({
    principal: 1000000,
    totalInterest: 112500,
    maturityValue: 1112500,
    monthlyPayout: 9375,
    tenureMonths: 12,
    payoutFreq: 'Monthly',
    monthlyInterestMode: 'interest-pay',
  });
  assert.equal(summaryPaid.paidPeriodicPeriods, 11);
  assert.equal(summaryPaid.paidPeriodicInterestTotal, 103125);
  assert.equal(summaryPaid.finalPeriodInterest, 9375);
  assert.equal(summaryPaid.totalReturn, 1112500);
  assert.equal(summaryPaid.netMaturityPayable, 1009375);

  const summaryNoPay = computeBondReturnSummary({
    principal: 1000000,
    totalInterest: 112500,
    maturityValue: 1112500,
    monthlyPayout: 9375,
    tenureMonths: 12,
    payoutFreq: 'Monthly',
    monthlyInterestMode: 'no-pay-interest',
  });
  assert.equal(summaryNoPay.totalReturn, 1112500);
  assert.equal(summaryNoPay.netMaturityPayable, 1112500);

  const rowsPaidEn = buildInvestorBondRows({
    language: 'en',
    payoutFreq: 'Monthly',
    principal: 1000000,
    category: 'Company Director',
    interestRate: 11.25,
    issueDateFormatted: '18/11/2026',
    monthlyPayout: 9375,
    tenureMonths: 12,
    tenureDisplay: '1 Year',
    totalInterest: 112500,
    maturityDateStr: '18/11/2027',
    maturityValue: 1112500,
    showMonthlyPeriodicPayout: true,
    monthlyInterestMode: 'interest-pay',
  });
  assert.ok(rowsPaidEn.some((r) => r.rightLabel === 'Total Return (Principal + Interest)' && r.rightValue === 'Rs. 11,12,500'));
  assert.ok(rowsPaidEn.some((r) => String(r.rightLabel).includes('Net Maturity') && r.rightValue === 'Rs. 10,09,375'));

  assert.equal(numberToWordsTa(1000000), 'பத்து இலட்சம்');
  const taBondHtml = buildBondCertificatePrintHtml({
    windowTitle: 'Test TA Bond',
    language: 'ta',
    branchName: 'Golden Leaf Finance',
    documentTitle: 'அதிகாரப்பூர்வ பத்திரம்',
    metaRightLabel: 'வழங்கிய தேதி:',
    metaRightValue: '18/11/2026',
    preambleHtml: '<p>சான்று</p>',
    tableHeaders: ['விவரம்', 'நிபந்தனை', 'சுருக்கம்', 'தொகை'],
    rows: buildInvestorBondRows({
      language: 'ta',
      payoutFreq: 'Monthly',
      principal: 1000000,
      category: 'Company Director',
      interestRate: 11.25,
      issueDateFormatted: '18/11/2026',
      monthlyPayout: 9375,
      tenureMonths: 12,
      tenureDisplay: '1 Year',
      totalInterest: 112500,
      maturityDateStr: '18/11/2027',
      maturityValue: 1112500,
      showMonthlyPeriodicPayout: true,
      monthlyInterestMode: 'interest-pay',
    }),
    sigLeftTitle: 'வாடிக்கையாளர்',
    sigLeftSub: 'KRISHNAN',
    sigCenterTitle: 'கிளை மேலாளர்',
    sigCenterSub: 'Head Office',
    sigRightTitle: 'அங்கீகரித்தவர்',
    sigRightSub: 'கோல்டன் லீஃப் பைனான்ஸ்',
    termsHeading: 'நிபந்தனைகள்',
    termsParagraphsHtml: ['விதி 1'],
  });
  assert.ok(taBondHtml.includes('கோல்டன் லீஃப் பைனான்ஸ்') && taBondHtml.includes('Rs. 10,09,375'));

  const taBizHtml = buildBusinessLoanPrintHtml(bizLoan, { section: 'all', language: 'ta' });
  assert.ok(taBizHtml.includes('கோல்டன் லீஃப் பைனான்ஸ் லிமிடெட்') && taBizHtml.includes('வாடிக்கையாளர்'));

  const bilingualDocs = [
    '../src/modules/investor/components/InvestorBondCertificateModal.tsx',
    '../src/modules/fd/components/FDBondCertificateModal.tsx',
    '../src/modules/loan/components/SanctionLetterViewer.tsx',
    '../src/modules/loans/business/components/BusinessLoanSanctionLetterModal.tsx',
    '../src/modules/hr/employees/AdminOfferLettersPage.tsx',
    '../src/modules/onboarding/EmployeeOfferPortalPage.tsx',
    '../src/modules/loans/gold/components/GoldLoanPawnTicketModal.tsx',
    '../src/modules/loans/gold/components/GoldLoanRedemptionModal.tsx',
    '../src/modules/loans/business/components/BusinessLoanNOCModal.tsx',
    '../src/modules/loans/business/components/BusinessLoanReceiptModal.tsx',
    '../src/modules/attendance/components/RelievingLetterModal.tsx',
  ];
  for (const docFile of bilingualDocs) {
    const src = fs.readFileSync(path.resolve(__dirname, docFile), 'utf-8');
    assert.ok(
      src.includes('DocumentLanguageToggle') || (src.includes('தமிழ்') && src.includes('English')),
      `${path.basename(docFile)} includes Tamil/English toggle`
    );
  }
  passed++;

  console.log(`\nALL DOCUMENT SIGNATURE STANDARD CHECKS PASSED (${passed} test groups)!`);
}

runTests();
process.exit(0);
