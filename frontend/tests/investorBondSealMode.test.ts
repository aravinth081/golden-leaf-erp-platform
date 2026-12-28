// Regression tests for Investor Capital Bond Seal vs Non-Seal certificate rendering
// across print HTML template, PDF generator, and InvestorBondCertificateModal UI source.
declare const process: any;
declare const require: any;
declare const __dirname: string;

import {
  buildBondCertificatePrintHtml,
  buildInvestorBondRows,
  shouldShowInvestorMonthlyPayout,
  type PrintBondData,
} from '../src/utils/bondPrintTemplate';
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
    nonSealPdfText.includes('Authorised By') && nonSealPdfText.includes('Golden Leaf Finance'),
    'includeSeal: false buildInvestorBondPDFDoc retains clean Authorised By space'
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
  assert(
    modalSrc.includes('Interest Pay') &&
      modalSrc.includes('No Pay Interest') &&
      modalSrc.includes("setMonthlyInterestMode('interest-pay')") &&
      modalSrc.includes("setMonthlyInterestMode('no-pay-interest')"),
    'InvestorBondCertificateModal exposes both Interest Pay and No Pay Interest options'
  );

  // ── 4. Monthly Periodic Payout Conditional Visibility (Interest Pay vs No Pay Interest) ──
  const cumulativeInvestor: Investor = {
    ...sampleInvestor,
    id: 'inv-ram-cum',
    investorId: 'GLF-INV-0009',
    fullName: 'RAM',
    payoutFrequency: 'Cumulative',
    monthlyInterest: 0,
    investmentAmount: 500000,
    totalPrincipal: 500000,
    interestRate: 12,
    totalInterestPayable: 60000,
    maturityAmount: 560000,
  };

  assert(
    shouldShowInvestorMonthlyPayout('Monthly', 12500, 'interest-pay') === true &&
      shouldShowInvestorMonthlyPayout('Cumulative', 0, 'interest-pay') === false &&
      shouldShowInvestorMonthlyPayout('Cumulative', 0, 'no-pay-interest') === true,
    'shouldShowInvestorMonthlyPayout hides Monthly Periodic Payout when Cumulative in Interest Pay mode and shows it in No Pay Interest mode'
  );

  const cumHiddenRows = buildInvestorBondRows({
    payoutFreq: 'Cumulative',
    principal: 500000,
    category: 'Individual',
    interestRate: 12,
    issueDateFormatted: '10/12/2026',
    monthlyPayout: 0,
    tenureDisplay: '1 Year',
    totalInterest: 60000,
    maturityDateStr: '10/12/2027',
    maturityValue: 560000,
    showMonthlyPeriodicPayout: false,
  });
  const cumHiddenHtml = buildBondCertificatePrintHtml({
    ...basePrintData,
    metaLeftLabel: undefined,
    metaLeftValue: undefined,
    metaCenterLabel: undefined,
    metaCenterValue: undefined,
    rows: cumHiddenRows,
  });
  assert(
    !cumHiddenHtml.includes('Monthly Periodic Payout') &&
      !cumHiddenHtml.includes('N.A. (At Maturity)') &&
      !cumHiddenHtml.includes('Investor Bond No:') &&
      !cumHiddenHtml.includes('Investor ID:') &&
      !cumHiddenHtml.includes('Payout Bank &amp; Mode') &&
      !cumHiddenHtml.includes('Bank Account &amp; IFSC') &&
      !cumHiddenHtml.includes('TDS Declaration Status') &&
      !cumHiddenHtml.includes('KYC &amp; Governance Status') &&
      cumHiddenHtml.includes('colspan="3"'),
    'Print HTML hides Monthly Periodic Payout and all 6 removed Investor Bond fields'
  );

  const cumShownRows = buildInvestorBondRows({
    payoutFreq: 'Cumulative',
    principal: 500000,
    category: 'Individual',
    interestRate: 12,
    issueDateFormatted: '10/12/2026',
    monthlyPayout: 0,
    tenureDisplay: '1 Year',
    totalInterest: 60000,
    maturityDateStr: '10/12/2027',
    maturityValue: 560000,
    showMonthlyPeriodicPayout: true,
  });
  const cumShownHtml = buildBondCertificatePrintHtml({
    ...basePrintData,
    metaLeftLabel: undefined,
    metaLeftValue: undefined,
    metaCenterLabel: undefined,
    metaCenterValue: undefined,
    rows: cumShownRows,
  });
  assert(
    cumShownHtml.includes('Monthly Periodic Payout') && cumShownHtml.includes('N.A. (At Maturity)'),
    'Print HTML renders Monthly Periodic Payout & N.A. (At Maturity) when No Pay Interest mode enables it'
  );

  const cumDefaultPdf = extractPdfContent(buildInvestorBondPDFDoc(cumulativeInvestor));
  assert(
    !cumDefaultPdf.includes('Monthly Periodic') &&
      !cumDefaultPdf.includes('N.A.') &&
      !cumDefaultPdf.includes('Investor Bond No') &&
      !cumDefaultPdf.includes('Investor ID') &&
      !cumDefaultPdf.includes('Payout Bank') &&
      !cumDefaultPdf.includes('Bank Account') &&
      !cumDefaultPdf.includes('TDS Declaration') &&
      !cumDefaultPdf.includes('KYC & Governance'),
    'Default Cumulative Investor PDF omits Monthly Periodic Payout and all 6 removed Investor Bond fields'
  );

  const cumOverridePdf = extractPdfContent(
    buildInvestorBondPDFDoc(cumulativeInvestor, { showMonthlyPeriodicPayout: true })
  );
  assert(
    cumOverridePdf.includes('Monthly Periodic') && cumOverridePdf.includes('N.A.') && cumOverridePdf.includes('At Maturity'),
    'Cumulative Investor PDF includes Monthly Periodic Payout when showMonthlyPeriodicPayout: true'
  );

  console.log(`\n=== ${passed} passed, ${failed} failed ===`);
  process.exit(failed ? 1 : 0);
}

main();
