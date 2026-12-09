// Regression tests for Investor Capital Bond Seal vs Non-Seal certificate rendering
// across print HTML template, PDF generator, and InvestorBondCertificateModal UI source.
declare const process: any;
declare const require: any;
declare const __dirname: string;

import { buildBondCertificatePrintHtml, type PrintBondData } from '../src/utils/bondPrintTemplate';
import { buildInvestorBondPDFDoc } from '../src/utils/pdfGenerator';
import type { Investor } from '../src/types/investor.types';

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

const sampleInvestor: Investor = {
  id: 'inv-kuberan-1',
  investorId: 'GLF-INV-0004',
  companyId: 'GLF',
  branchId: 'BR-6805',
  branchName: 'GOBI MAIN BRANCH',
  category: 'Shareholder',
  fullName: 'KUBERAN',
  fatherSpouseName: 'RAMAN',
  dob: '1980-05-12',
  age: 46,
  gender: 'Male',
  primaryMobile: '7777555222',
  address: {
    doorNo: '12',
    street: 'Car Street',
    town: 'Gobi',
    district: 'Erode',
    state: 'Tamil Nadu',
    pinCode: '638452',
  },
  pan: 'GGZPK4102G',
  aadhaar: '123456789012',
  taxDeclaration: '15H',
  kycStatus: 'Verified',
  documents: {},
  bankAccount: {
    holderName: 'KUBERAN',
    bankName: 'State Bank of India',
    branchName: 'GOBI MAIN BRANCH',
    accountNumber: '1234567123',
    ifsc: 'SBIN0002278',
    accountType: 'Savings',
    payoutMode: 'IMPS',
  },
  activeFDsCount: 0,
  totalPrincipal: 1500000,
  investmentAmount: 1500000,
  interestRate: 10.0,
  tenureYears: 1,
  tenureMonths: 12,
  payoutFrequency: 'Monthly',
  investmentDate: '2026-11-19',
  maturityDate: '2027-11-19',
  totalInterestPayable: 150000,
  maturityAmount: 1650000,
  bondNumber: 'GLF/INV-BOND/2026/0004',
  monthlyInterest: 12500,
  createdAt: '2026-11-19T09:00:00Z',
  updatedAt: '2026-11-19T09:00:00Z',
};

const basePrintData: PrintBondData = {
  windowTitle: 'Investor Capital Bond - GLF-INV-0004',
  branchName: 'GOBI MAIN BRANCH',
  documentTitle: 'Official Capital Contributor Bond Certificate',
  watermarkText: 'INVESTOR CAPITAL BOND',
  metaLeftLabel: 'Investor Bond No:',
  metaLeftValue: 'GLF/INV-BOND/2026/0004',
  metaCenterLabel: 'Investor ID:',
  metaCenterValue: 'GLF-INV-0004',
  metaRightLabel: 'Issue Date:',
  metaRightValue: '19/11/2026',
  preambleHtml: '<p>Test preamble</p>',
  tableHeaders: ['A', 'B', 'C', 'D'],
  rows: [
    {
      leftLabel: 'Category',
      leftValue: 'Shareholder',
      rightLabel: 'Principal',
      rightValue: 'Rs. 15,00,000',
    },
  ],
  sigLeftTitle: 'Investor / Capital Contributor',
  sigLeftSub: 'KUBERAN',
  sigCenterTitle: 'Verified By (Branch Manager)',
  sigCenterSub: 'GOBI MAIN BRANCH',
  sigRightTitle: 'Authorized Signatory',
  sigRightSub: 'For Goldenleaf Finance (Official Seal)',
  termsHeading: 'Terms',
  termsParagraphsHtml: ['<strong>Term:</strong> Valid bond.'],
};

function extractPdfContent(doc: ReturnType<typeof buildInvestorBondPDFDoc>): string {
  const pages = (doc as any).internal?.pages || [];
  const pageText = pages
    .map((p: unknown) => (Array.isArray(p) ? p.join('\n') : String(p || '')))
    .join('\n');
  return `${doc.output()}\n${pageText}`;
}

function main() {
  // ── 1. HTML Print Template ──
  const defaultHtml = buildBondCertificatePrintHtml(basePrintData);
  assert(
    defaultHtml.includes('class="seal-stamp-img"') &&
      defaultHtml.includes('data:image/png;base64,') &&
      defaultHtml.includes('For Goldenleaf Finance (Official Seal)'),
    'default print HTML includes official embossed PNG seal image and Official Seal subtitle'
  );

  const sealedHtml = buildBondCertificatePrintHtml({ ...basePrintData, includeSeal: true });
  assert(
    sealedHtml.includes('class="seal-stamp-img"') && sealedHtml.includes('data:image/png;base64,'),
    'explicit includeSeal: true renders official embossed PNG seal image in print HTML'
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
      !nonSealHtml.includes('(Official Seal)'),
    'includeSeal: false omits official seal image element and Official Seal text from print HTML'
  );
  assert(
    nonSealHtml.includes('Authorized Signatory') && nonSealHtml.includes('For Goldenleaf Finance'),
    'includeSeal: false preserves empty Authorized Signatory block and footer label in print HTML'
  );

  // ── 2. Investor Bond PDF Generator ──
  const defaultPdfText = extractPdfContent(buildInvestorBondPDFDoc(sampleInvestor));
  assert(
    defaultPdfText.includes('/Subtype /Image') && defaultPdfText.includes('Official Seal'),
    'default buildInvestorBondPDFDoc embeds official PNG seal image and Official Seal label'
  );

  const sealedPdfText = extractPdfContent(buildInvestorBondPDFDoc(sampleInvestor, { includeSeal: true }));
  assert(
    sealedPdfText.includes('/Subtype /Image') && sealedPdfText.includes('Official Seal'),
    'includeSeal: true buildInvestorBondPDFDoc embeds official PNG seal image and Official Seal label'
  );

  const nonSealPdfText = extractPdfContent(buildInvestorBondPDFDoc(sampleInvestor, { includeSeal: false }));
  assert(
    !nonSealPdfText.includes('/Subtype /Image') && !nonSealPdfText.includes('Official Seal'),
    'includeSeal: false buildInvestorBondPDFDoc completely omits official seal image and Official Seal text'
  );
  assert(
    nonSealPdfText.includes('Authorized Signatory') && nonSealPdfText.includes('For Goldenleaf Finance'),
    'includeSeal: false buildInvestorBondPDFDoc retains clean Authorized Signatory space'
  );

  // ── 3. Modal UI & Lazy Import Boundary Checks ──
  const modalPath = path.resolve(__dirname, '../src/modules/investor/components/InvestorBondCertificateModal.tsx');
  const modalSrc = fs.readFileSync(modalPath, 'utf8');
  assert(
    modalSrc.includes('Select Bond Certificate Format') &&
      modalSrc.includes("setSealMode('seal')") &&
      modalSrc.includes("setSealMode('non-seal')") &&
      modalSrc.includes('{includeSeal && (') &&
      modalSrc.includes('OFFICIAL_SEAL_URL'),
    'InvestorBondCertificateModal provides Seal/Non-Seal selector and guards OFFICIAL_SEAL_URL behind includeSeal'
  );
  assert(
    modalSrc.includes("from '../../../utils/pdfLazy'") && !modalSrc.includes('pdfGenerator'),
    'InvestorBondCertificateModal keeps lazy PDF import boundary intact'
  );

  console.log(`\n=== ${passed} passed, ${failed} failed ===`);
  process.exit(failed ? 1 : 0);
}

main();
