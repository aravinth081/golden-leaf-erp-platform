// Regression tests for Fixed Deposit (FD) Bond Seal vs Non-Seal certificate rendering
// across PDF generator, print HTML template, and FDBondCertificateModal UI source.
declare const process: any;
declare const require: any;
declare const __dirname: string;

import { buildBondCertificatePrintHtml, type PrintBondData } from '../src/utils/bondPrintTemplate';
import { buildFDBondPDFDoc } from '../src/utils/pdfGenerator';
import { computeFDBondTotalAmount } from '../src/utils/fdCalculations';
import type { FixedDeposit, FDCustomer } from '../src/types/fd.types';

const fs = require('fs');
const path = require('path');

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

const sampleFD: FixedDeposit = {
  id: 'fd-venkateswara-1',
  fdNumber: 'GLF/FD/2026/0002',
  companyId: 'GLF',
  branchId: 'BR-6805',
  branchName: 'GOBI MAIN BRANCH',
  investorId: 'GLF-CUST-0001',
  investorName: 'VENKATESWARA',
  investorMobile: '8585854272',
  investorPan: 'GGZPH8054H',
  holdingPattern: 'Single Holder',
  scheme: 'non-cumulative',
  payoutFrequency: 'Yearly',
  payoutDate: 'Anniversary',
  principal: 100000,
  tenureYears: 1,
  tenureMonths: 0,
  tenureDays: 0,
  totalDays: 365,
  baseRate: 8.5,
  boosterRate: 1.0,
  effectiveRate: 9.5,
  isSeniorCitizen: true,
  isStaff: false,
  isRenewal: false,
  valueDate: '2026-11-17',
  maturityDate: '2027-11-17',
  periodicPayoutAmount: 9500,
  totalGrossInterest: 9500,
  tdsStatus: '15G',
  estimatedTDS: 0,
  netMaturityValue: 100000,
  fundingMode: 'NEFT',
  utrNumber: 'SBIN755455454',
  paymentDate: '2026-11-17',
  nominee: {
    fullName: 'LAKSHMI PADMAVATI',
    relationship: 'Spouse',
    dob: '1965-04-10',
  },
  maturityInstruction: 'Auto-Renew Principal Only',
  status: 'Active',
  bondIssued: true,
  bondIssuedAt: '2026-11-17T10:00:00Z',
  createdAt: '2026-11-17T10:00:00Z',
  updatedAt: '2026-11-17T10:00:00Z',
};

const sampleFDCustomer: FDCustomer = {
  id: 'cust-venkateswara-1',
  customerId: 'GLF-CUST-0001',
  investorId: 'GLF-CUST-0001',
  companyId: 'GLF',
  branchId: 'BR-6805',
  branchName: 'GOBI MAIN BRANCH',
  category: 'Senior Citizen',
  fullName: 'VENKATESWARA',
  fatherSpouseName: 'SUBRAMANIAN',
  dob: '1960-03-15',
  age: 66,
  gender: 'Male',
  primaryMobile: '8585854272',
  address: {
    doorNo: '45',
    street: 'Bazaar Street',
    town: 'Gobichettipalayam',
    district: 'Erode',
    state: 'Tamil Nadu',
    pinCode: '638452',
  },
  pan: 'GGZPH8054H',
  aadhaar: '123456789012',
  taxDeclaration: '15G',
  kycStatus: 'Verified',
  documents: {},
  bankAccount: {
    holderName: 'VENKATESWARA',
    bankName: 'State Bank of India',
    branchName: 'GOBI MAIN BRANCH',
    accountNumber: '1122334455',
    ifsc: 'SBIN0002278',
    accountType: 'Savings',
    payoutMode: 'NEFT',
  },
  activeFDsCount: 1,
  totalPrincipal: 100000,
  monthlyInterest: 792,
  recordSource: 'fd',
  createdAt: '2026-11-17T10:00:00Z',
  updatedAt: '2026-11-17T10:00:00Z',
};

const basePrintData: PrintBondData = {
  windowTitle: 'Fixed Deposit (FD) Bond - GLF/FD/2026/0002',
  branchName: 'GOBI MAIN BRANCH',
  documentTitle: 'Official Fixed Deposit (FD) Bond',
  watermarkText: 'GOLDENLEAF FINANCE',
  metaLeftLabel: 'FD Bond / Receipt No:',
  metaLeftValue: 'GLF/FD/2026/0002',
  metaCenterLabel: 'Customer ID:',
  metaCenterValue: 'GLF-CUST-0001',
  metaRightLabel: 'Issue Date:',
  metaRightValue: '17/11/2026',
  preambleHtml: '<p>FD test preamble</p>',
  tableHeaders: ['A', 'B', 'C', 'D'],
  rows: [
    {
      leftLabel: 'Deposit Scheme & Payout',
      leftValue: 'Non-Cumulative (Yearly)',
      rightLabel: 'Principal Deposit Amount',
      rightValue: 'Rs. 1,00,000',
    },
  ],
  sigLeftTitle: 'Depositor / Customer',
  sigLeftSub: 'VENKATESWARA',
  sigCenterTitle: 'Verified By (Branch Manager)',
  sigCenterSub: 'GOBI MAIN BRANCH',
  sigRightTitle: 'Authorized Signatory',
  sigRightSub: 'For Goldenleaf Finance (Official Seal)',
  termsHeading: 'Terms',
  termsParagraphsHtml: ['<strong>Term:</strong> Valid FD bond.'],
};

function extractPdfContent(doc: ReturnType<typeof buildFDBondPDFDoc>): string {
  const pages = (doc as any).internal?.pages || [];
  const pageText = pages
    .map((p: unknown) => (Array.isArray(p) ? p.join('\n') : String(p || '')))
    .join('\n');
  return `${doc.output()}\n${pageText}`.replace(/\\\(/g, '(').replace(/\\\)/g, ')');
}

function main() {
  // ── 1. FD Bond PDF Generator ──
  const defaultPdfText = extractPdfContent(buildFDBondPDFDoc(sampleFD, sampleFDCustomer));
  assert(
    defaultPdfText.includes('/Subtype /Image') && defaultPdfText.includes('Official Seal'),
    'default buildFDBondPDFDoc embeds official PNG seal image and Official Seal label'
  );

  const sealedPdfText = extractPdfContent(
    buildFDBondPDFDoc(sampleFD, sampleFDCustomer, 'Fixed Deposit (FD) Bond', { includeSeal: true })
  );
  assert(
    sealedPdfText.includes('/Subtype /Image') && sealedPdfText.includes('Official Seal'),
    'includeSeal: true buildFDBondPDFDoc embeds official PNG seal image and Official Seal label'
  );

  const nonSealPdfText = extractPdfContent(
    buildFDBondPDFDoc(sampleFD, sampleFDCustomer, 'Fixed Deposit (FD) Bond', { includeSeal: false })
  );
  assert(
    !nonSealPdfText.includes('/Subtype /Image') && !nonSealPdfText.includes('Official Seal'),
    'includeSeal: false buildFDBondPDFDoc completely omits official seal image and Official Seal text'
  );
  assert(
    nonSealPdfText.includes('Authorised By') &&
      nonSealPdfText.includes('Golden Leaf Finance') &&
      nonSealPdfText.includes('Customer') &&
      nonSealPdfText.includes('Branch Manager'),
    'includeSeal: false buildFDBondPDFDoc retains clean Customer, Branch Manager & Authorised By space'
  );

  // ── 2. HTML Print Template with FD Bond Data ──
  const sealedHtml = buildBondCertificatePrintHtml({
    ...basePrintData,
    sigLeftTitle: 'Customer',
    sigCenterTitle: 'Branch Manager',
    sigRightTitle: 'Authorised By',
    sigRightSub: 'Golden Leaf Finance (Official Seal)',
    includeSeal: true,
  });
  assert(
    sealedHtml.includes('class="seal-stamp-img"') &&
      sealedHtml.includes('data:image/png;base64,') &&
      sealedHtml.includes('Golden Leaf Finance (Official Seal)'),
    'FD bond print HTML with includeSeal: true renders official embossed PNG seal image and Official Seal subtitle'
  );

  const nonSealHtml = buildBondCertificatePrintHtml({
    ...basePrintData,
    sigLeftTitle: 'Customer',
    sigCenterTitle: 'Branch Manager',
    sigRightTitle: 'Authorised By',
    sigRightSub: 'Golden Leaf Finance',
    includeSeal: false,
  });
  assert(
    !nonSealHtml.includes('class="seal-stamp-img"') &&
      !nonSealHtml.includes('<img') &&
      !nonSealHtml.includes('data:image/png;base64,') &&
      !nonSealHtml.includes('(Official Seal)') &&
      nonSealHtml.includes('Authorised By') &&
      nonSealHtml.includes('Customer') &&
      nonSealHtml.includes('Branch Manager') &&
      nonSealHtml.includes('Golden Leaf Finance'),
    'FD bond print HTML with includeSeal: false omits official seal image & (Official Seal) while retaining Authorised By'
  );

  // ── 3. Modal UI & Lazy Import Boundary Checks ──
  const modalPath = path.resolve(__dirname, '../src/modules/fd/components/FDBondCertificateModal.tsx');
  const modalSrc = fs.readFileSync(modalPath, 'utf8');
  assert(
    modalSrc.includes('Select FD Bond Certificate Format') &&
      modalSrc.includes("setSealMode('seal')") &&
      modalSrc.includes("setSealMode('non-seal')") &&
      modalSrc.includes('{includeSeal && (') &&
      modalSrc.includes('OFFICIAL_SEAL_URL') &&
      modalSrc.includes('generateFDBondPDF(fd, investor, certTitle, undefined, { includeSeal })') &&
      modalSrc.includes('includeSeal,') &&
      modalSrc.includes('createPortal('),
    'FDBondCertificateModal provides Seal/Non-Seal selector, OFFICIAL_SEAL_URL, live toggle, createPortal, and propagates includeSeal'
  );
  assert(
    modalSrc.includes("from '../../../utils/pdfLazy'") && !modalSrc.includes('pdfGenerator'),
    'FDBondCertificateModal keeps lazy PDF import boundary intact'
  );

  // ── 4. Removed Fields & Redesigned 5-Row Layout Verification ──
  const forbiddenLabels = [
    'FD Bond / Receipt No',
    'Customer ID',
    'Periodic Interest Payout',
    'Total Interest Payable',
    'TDS Status (15G / 15H)',
    'TDS Status',
    'Final Maturity Value',
    'Payment Mode & UTR/Chq',
  ];
  const forbiddenValues = [
    'GLF/FD/2026/0002',
    'GLF-CUST-0001',
    'Rs. 9,500',
    '15G Uploaded',
    'NEFT - SBIN755455454',
    'SBIN755455454',
  ];
  const retainedLabels = [
    'Issue Date:',
    'Deposit Scheme & Payout',
    'Holding Pattern',
    'Value Date (Start Date)',
    'Deposit Tenure',
    'Exact Maturity Date',
    'Registered Nominee',
    'Principal Deposit Amount',
    'Effective Interest Rate',
    'Maturity Instruction (SI)',
    'Total Amount',
  ];

  const expectedTotalAmount = computeFDBondTotalAmount(sampleFD);
  assert(
    expectedTotalAmount === 109500,
    'computeFDBondTotalAmount adds Principal Deposit Amount + Effective Interest Rate cleanly (1,00,000 + 9.5% = 1,09,500)'
  );
  assert(
    computeFDBondTotalAmount({ principal: 100000, effectiveRate: 9.0, tenureYears: 1, tenureMonths: 0, tenureDays: 0, totalDays: 365 }) === 109000,
    'computeFDBondTotalAmount matches 1,00,000 @ 9.00% for 1 Year = 1,09,000'
  );

  const fdPdfDoc = buildFDBondPDFDoc(sampleFD, sampleFDCustomer, 'Fixed Deposit (FD) Bond', { includeSeal: true });
  const fdPdfText = extractPdfContent(fdPdfDoc);
  const fdNonSealPdfText = extractPdfContent(
    buildFDBondPDFDoc(sampleFD, sampleFDCustomer, 'Fixed Deposit (FD) Bond', { includeSeal: false })
  );
  assert(fdPdfDoc.getNumberOfPages() === 1, 'FD Bond PDF fits cleanly onto a single A4 page');
  assert(
    fdPdfText.includes('Rs. 1,09,500') && fdNonSealPdfText.includes('Rs. 1,09,500'),
    'Both Seal and Non-Seal FD Bond PDFs include Total Amount = Rs. 1,09,500'
  );

  for (const label of forbiddenLabels) {
    assert(!fdPdfText.includes(label), `FD Bond PDF completely omits removed label "${label}"`);
    assert(!modalSrc.includes(label), `FDBondCertificateModal completely omits removed label "${label}"`);
  }
  for (const val of forbiddenValues) {
    assert(!fdPdfText.includes(val), `FD Bond PDF completely omits removed value "${val}"`);
  }
  for (const label of retainedLabels) {
    assert(fdPdfText.includes(label), `FD Bond PDF retains "${label}"`);
    assert(modalSrc.includes(label), `FDBondCertificateModal retains "${label}"`);
  }

  // Print HTML template with FD single Issue Date meta & colSpan=3 row
  const fdPrintHtml = buildBondCertificatePrintHtml({
    windowTitle: 'Fixed Deposit (FD) Bond',
    branchName: 'GOBI MAIN BRANCH',
    documentTitle: 'Official Fixed Deposit (FD) Bond',
    hideSubtitle: true,
    watermarkText: '',
    metaRightLabel: 'Issue Date:',
    metaRightValue: '17/11/2026',
    preambleHtml: '<p>FD test preamble</p>',
    tableHeaders: ['DEPOSIT PARTICULARS', 'VERIFIED BOND TERMS', 'FINANCIAL SUMMARY', 'VERIFIED FIGURES'],
    rows: [
      {
        leftLabel: 'Deposit Scheme & Payout',
        leftValue: 'Non-Cumulative (Yearly)',
        rightLabel: 'Principal Deposit Amount',
        rightValue: 'Rs. 1,00,000',
        rightBold: true,
      },
      {
        leftLabel: 'Holding Pattern',
        leftValue: 'Single Holder',
        rightLabel: 'Effective Interest Rate',
        rightValue: '9.50% per annum',
        rightBold: true,
      },
      {
        leftLabel: 'Value Date (Start Date)',
        leftValue: '17/11/2026',
        leftMono: true,
        rightLabel: 'Deposit Tenure',
        rightValue: '1 Year',
      },
      {
        leftLabel: 'Exact Maturity Date',
        leftValue: '17/11/2027',
        leftMono: true,
        leftBold: true,
        rightLabel: 'Maturity Instruction (SI)',
        rightValue: 'Auto-Renew Principal Only',
      },
      {
        leftLabel: 'Registered Nominee',
        leftValue: 'LAKSHMI PADMAVATI (Spouse)',
        rightLabel: 'Total Amount',
        rightValue: 'Rs. 1,09,500',
        rightColor: '#8C6808',
        rightBold: true,
        rightBg: '#FAF6ED',
      },
    ],
    sigLeftTitle: 'Depositor / Customer',
    sigLeftSub: 'VENKATESWARA',
    sigCenterTitle: 'Verified By (Branch Manager)',
    sigCenterSub: 'GOBI MAIN BRANCH',
    sigRightTitle: 'Authorized Signatory',
    sigRightSub: 'For Goldenleaf Finance (Official Seal)',
    includeSeal: true,
    termsHeading: 'Terms',
    termsParagraphsHtml: ['<strong>Term:</strong> Valid FD bond.'],
  });

  assert(
    fdPrintHtml.includes('justify-content: center;') &&
      fdPrintHtml.includes('Issue Date:') &&
      !fdPrintHtml.includes('class="cert-meta-left"') &&
      !fdPrintHtml.includes('class="cert-meta-center"'),
    'FD print HTML centers Issue Date neatly below header with zero left/center meta placeholders'
  );
  assert(
    fdPrintHtml.includes('Total Amount') &&
      fdPrintHtml.includes('Rs. 1,09,500') &&
      !fdPrintHtml.includes('<td class="label-cell"></td>') &&
      !forbiddenLabels.some((lbl) => fdPrintHtml.includes(lbl)),
    'FD print HTML renders Total Amount below Maturity Instruction (SI) with zero empty cells and zero removed labels'
  );
  assert(
    modalSrc.includes('computeFDBondTotalAmount') && modalSrc.includes('Total Amount') && !modalSrc.includes('colSpan={3}'),
    'FDBondCertificateModal renders Registered Nominee + Total Amount row cleanly across Preview and Print'
  );
  assert(
    !fdPdfText.includes('Registered Office / Branch') &&
      !fdPdfText.includes('Official Fixed Deposit (FD) Bond') &&
      !fdPdfText.includes('GOLDEN LEAF FINANCE'),
    'FD Bond PDF omits Registered Office / Branch subtitle and diagonal GOLDEN LEAF FINANCE watermark'
  );
  assert(
    !fdPrintHtml.includes('class="watermark"') &&
      !fdPrintHtml.includes('GOLDEN LEAF FINANCE') &&
      !fdPrintHtml.includes('Registered Office / Branch') &&
      !fdPrintHtml.includes('Official Fixed Deposit (FD) Bond'),
    'FD Bond Print HTML omits watermark and Registered Office / Branch subtitle'
  );
  assert(
    !modalSrc.includes('Registered Office / Branch:') &&
      !modalSrc.includes('GOLDEN LEAF FINANCE') &&
      !modalSrc.includes('className="watermark'),
    'FDBondCertificateModal live preview omits watermark and Registered Office / Branch subtitle'
  );

  console.log(`\n=== ${passed} passed, ${failed} failed ===`);
  process.exit(failed ? 1 : 0);
}

main();
