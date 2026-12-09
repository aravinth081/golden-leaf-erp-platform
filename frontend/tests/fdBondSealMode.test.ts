// Regression tests for Fixed Deposit (FD) Bond Seal vs Non-Seal certificate rendering
// across PDF generator, print HTML template, and FDBondCertificateModal UI source.
declare const process: any;
declare const require: any;
declare const __dirname: string;

import { buildBondCertificatePrintHtml, type PrintBondData } from '../src/utils/bondPrintTemplate';
import { buildFDBondPDFDoc } from '../src/utils/pdfGenerator';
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
  return `${doc.output()}\n${pageText}`;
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
    nonSealPdfText.includes('Authorized Signatory') && nonSealPdfText.includes('For Goldenleaf Finance'),
    'includeSeal: false buildFDBondPDFDoc retains clean Authorized Signatory space'
  );

  // ── 2. HTML Print Template with FD Bond Data ──
  const sealedHtml = buildBondCertificatePrintHtml({ ...basePrintData, includeSeal: true });
  assert(
    sealedHtml.includes('class="seal-stamp-img"') &&
      sealedHtml.includes('data:image/png;base64,') &&
      sealedHtml.includes('For Goldenleaf Finance (Official Seal)'),
    'FD bond print HTML with includeSeal: true renders official embossed PNG seal image and Official Seal subtitle'
  );

  const nonSealHtml = buildBondCertificatePrintHtml({
    ...basePrintData,
    sigRightSub: 'For Goldenleaf Finance',
    includeSeal: false,
  });
  assert(
    !nonSealHtml.includes('class="seal-stamp-img"') &&
      !nonSealHtml.includes('<img') &&
      !nonSealHtml.includes('data:image/png;base64,') &&
      !nonSealHtml.includes('(Official Seal)') &&
      nonSealHtml.includes('Authorized Signatory') &&
      nonSealHtml.includes('For Goldenleaf Finance'),
    'FD bond print HTML with includeSeal: false omits official seal image & (Official Seal) while retaining Authorized Signatory'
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

  console.log(`\n=== ${passed} passed, ${failed} failed ===`);
  process.exit(failed ? 1 : 0);
}

main();
