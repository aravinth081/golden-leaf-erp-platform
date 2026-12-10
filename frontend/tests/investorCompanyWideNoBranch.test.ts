// ──────────────────────────────────────────────────
// Regression Suite: Investor Module = Company-Wide Only (No Operating Branch)
// Fixed Deposit (FD) Module = Operating Branch Retained
// ──────────────────────────────────────────────────

declare const process: any;
declare const require: any;
declare const __dirname: string;

import { state } from './fakes/supabase';
import { invalidateQueryCache } from '../src/lib/queryCache';
import { createInvestor } from '../src/services/investorService';
import { buildInvestorBondPDFDoc, buildFDBondPDFDoc } from '../src/utils/pdfGenerator';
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

function extractPdfContent(doc: any): string {
  const pages = doc.internal?.pages || [];
  const pageText = pages
    .map((p: unknown) => (Array.isArray(p) ? p.join('\n') : String(p || '')))
    .join('\n');
  return `${doc.output()}\n${pageText}`.replace(/\\\(/g, '(').replace(/\\\)/g, ')');
}

async function main() {
  console.log('\n======================================================');
  console.log(' RUNNING INVESTOR COMPANY-WIDE (NO BRANCH) SUITE');
  console.log('======================================================\n');

  const ls = (globalThis as any).localStorage;
  ls.clear();
  state.rows = [];
  invalidateQueryCache();

  // 1. Service Layer: createInvestor without branch defaults to CORPORATE / Total Company
  const created = await createInvestor({
    category: 'Promoter',
    fullName: 'RAJESHWARAN K',
    fatherSpouseName: 'KANDASAMY',
    dob: '1978-06-15',
    gender: 'Male',
    investmentAmount: 2500000,
    interestRate: 12.0,
    tenureYears: 2,
    tenureMonths: 24,
    payoutFrequency: 'Monthly',
    investmentDate: '2026-12-10',
    primaryMobile: '9894011223',
    doorNo: '18',
    street: 'Race Course Road',
    town: 'Coimbatore',
    district: 'Coimbatore',
    state: 'Tamil Nadu',
    pinCode: '641018',
    pan: 'ABCPR1234K',
    aadhaar: '456789012345',
    taxDeclaration: '15G',
    bankHolderName: 'RAJESHWARAN K',
    bankName: 'HDFC Bank',
    bankBranch: 'Race Course',
    accountNumber: '501002345678',
    accountNumberConfirm: '501002345678',
    ifsc: 'HDFC0001234',
    accountType: 'Savings',
    payoutMode: 'RTGS',
  });

  assert(
    created.branchId === 'CORPORATE' && created.branchName === 'Golden Leaf Finance (Company-Wide)',
    `createInvestor() defaults to company-wide CORPORATE scope (${created.branchId} / ${created.branchName})`
  );

  // 2. Source Audit: InvestorRegistrationModal & InvestorListPage have zero operating branch selectors/filters
  const regModalSrc = fs.readFileSync(
    path.resolve(__dirname, '../src/modules/investor/components/InvestorRegistrationModal.tsx'),
    'utf8'
  );
  assert(
    !regModalSrc.includes('branchService') &&
      !regModalSrc.includes('Assigned Branch / Head Office Mapping Tag') &&
      !regModalSrc.includes('Branches Available') &&
      !regModalSrc.includes('02 Contact & Branch'),
    'InvestorRegistrationModal removes branchService, branch cards, branch dropdown, and Contact & Branch step label'
  );
  assert(
    regModalSrc.includes('bankBranch') && regModalSrc.includes('02 Contact & Address'),
    'InvestorRegistrationModal preserves personal bankBranch and uses 02 Contact & Address step label'
  );

  const listPageSrc = fs.readFileSync(
    path.resolve(__dirname, '../src/modules/investor/InvestorListPage.tsx'),
    'utf8'
  );
  assert(
    !listPageSrc.includes('branchService') &&
      !listPageSrc.includes('All Branches') &&
      !listPageSrc.includes('Investor &amp; Branch') &&
      !listPageSrc.includes('handleInlineBranchChange'),
    'InvestorListPage removes branch filter dropdown, Investor & Branch column header, and inline branch switcher'
  );

  // 3. Shared 360 Drawer: Investor mode hides Assigned Branch, FD mode preserves Assigned Branch
  const drawerSrc = fs.readFileSync(
    path.resolve(__dirname, '../src/modules/investor/components/Investor360Drawer.tsx'),
    'utf8'
  );
  assert(
    drawerSrc.includes('Corporate Investment Scope') &&
      drawerSrc.includes('Golden Leaf Finance (Total Company)') &&
      drawerSrc.includes('Assigned Branch') &&
      drawerSrc.includes('Change Branch'),
    'Investor360Drawer renders Corporate Investment Scope for Investors while keeping Assigned Branch for FD mode'
  );

  // 4. Investor Bond PDF vs FD Bond PDF: Investor Bond shows Corporate Entity, FD Bond shows Branch
  const legacyBranchInvestor = {
    ...created,
    branchId: 'BR-6805',
    branchName: 'GOBI MAIN BRANCH',
  };
  const invPdfText = extractPdfContent(buildInvestorBondPDFDoc(legacyBranchInvestor));
  assert(
    invPdfText.includes('Corporate Entity: Golden Leaf Finance (Total Company)') &&
      invPdfText.includes('Verified By (Corporate Governance)') &&
      !invPdfText.includes('GOBI MAIN BRANCH') &&
      !invPdfText.includes('Branch Manager'),
    'Investor Bond PDF always displays Corporate Entity (Total Company) and never leaks legacy operating branch or Branch Manager'
  );

  const sampleFD: FixedDeposit = {
    id: 'fd-branch-check-1',
    fdNumber: 'GLF/FD/2026/0099',
    companyId: 'GLF',
    branchId: 'BR-6805',
    branchName: 'GOBI MAIN BRANCH',
    investorId: 'GLF-CUST-0099',
    investorName: 'VENKATESWARA',
    investorMobile: '8585854272',
    investorPan: 'GGZPH8054H',
    holdingPattern: 'Single Holder',
    scheme: 'non-cumulative',
    payoutFrequency: 'Monthly',
    payoutDate: '1st',
    principal: 100000,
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
    valueDate: '2026-12-10',
    maturityDate: '2027-12-10',
    periodicPayoutAmount: 792,
    totalGrossInterest: 9500,
    tdsStatus: '15G',
    estimatedTDS: 0,
    netMaturityValue: 100000,
    fundingMode: 'NEFT',
    utrNumber: 'UTR123456',
    paymentDate: '2026-12-10',
    nominee: { fullName: 'LAKSHMI', relationship: 'Spouse', dob: '1982-01-01' },
    maturityInstruction: 'Auto-Close & Credit to Bank',
    status: 'Active',
    bondIssued: true,
    bondIssuedAt: '2026-12-10T10:00:00Z',
    createdAt: '2026-12-10T10:00:00Z',
    updatedAt: '2026-12-10T10:00:00Z',
  };
  const fdPdfText = extractPdfContent(buildFDBondPDFDoc(sampleFD, null as unknown as FDCustomer));
  assert(
    fdPdfText.includes('Registered Office / Branch: GOBI MAIN BRANCH') &&
      fdPdfText.includes('Verified By (Branch Manager)'),
    'FD Bond PDF continues to display Registered Office / Branch and Verified By (Branch Manager)'
  );

  const fdListSrc = fs.readFileSync(
    path.resolve(__dirname, '../src/modules/fd/FDListPage.tsx'),
    'utf8'
  );
  assert(
    fdListSrc.includes('userBranchId') && fdListSrc.includes('mode="fd"'),
    'FDListPage retains branch scoping (userBranchId) and passes mode="fd" to Investor360Drawer'
  );

  console.log(`\n=== ${passed} passed, ${failed} failed ===\n`);
  process.exit(failed ? 1 : 0);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
