// Tests for 4-Stage Gold Loan Approval Workflow:
// 1. CM/Appraiser Appraisal -> 2. BM Approval -> 3. Admin Final Approval -> 4. BM Ready to Disposal -> Disposal

import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

function installBrowserEnv(): void {
  const store = new Map<string, string>();
  const storage = {
    getItem: (k: string) => (store.has(k) ? store.get(k)! : null),
    setItem: (k: string, v: string) => {
      store.set(k, String(v));
    },
    removeItem: (k: string) => {
      store.delete(k);
    },
    clear: () => store.clear(),
  };
  (globalThis as any).localStorage = storage;
  (globalThis as any).window = {
    localStorage: storage,
    dispatchEvent: () => true,
    addEventListener: () => {},
    removeEventListener: () => {},
  };
  (globalThis as any).CustomEvent = class PolyfillCustomEvent extends Event {
    detail: any;
    constructor(type: string, init?: { detail?: any }) {
      super(type);
      this.detail = init?.detail;
    }
  };
}

const SRC_ROOT = path.resolve(__dirname, '../src');
function readSrc(rel: string): string {
  return fs.readFileSync(path.join(SRC_ROOT, rel), 'utf8');
}

async function runTests(): Promise<void> {
  installBrowserEnv();

  const { GoldLoanService } = await import('../src/services/goldLoanService');
  const svc = new GoldLoanService();

  // Stage 1: Credit Manager / Appraiser submits appraisal
  const appraised = svc.createGoldLoan({
    branchId: 'BR-01',
    branchName: 'Main Branch',
    customerName: 'Lakshmi Devi',
    customerMobile: '9876543210',
    nomineeName: 'Ramesh',
    items: [
      {
        id: 'ITEM-1',
        ornamentType: 'Chain',
        quantity: 1,
        grossWeightGrams: 10,
        stoneDeductionGrams: 0,
        netWeightGrams: 10,
        caratPurity: '22K',
        ratePerGram: 6000,
        eligibleMarketValue: 60000,
      },
    ],
    sanctionedLoanAmount: 45000,
    dualCustodySignoff: {
      isCreditManagerAppraised: true,
      creditManagerName: 'CM Appraiser',
      isBranchManagerVaultLocked: false,
    },
  });

  assert.equal(appraised.status, 'APPRAISED_AWAITING_VAULT', 'New appraisal starts at Pending BM Approval');
  assert.equal(appraised.dualCustodySignoff.isCreditManagerAppraised, true);
  assert.equal(appraised.dualCustodySignoff.isBranchManagerVaultLocked, false);

  // Stage 2: Branch Manager approves -> Pending Admin Final Approval
  const bmApproved = svc.approveByBranchManager(appraised.id, 'BM Kumar');
  assert.equal(bmApproved.status, 'BM_APPROVED_PENDING_ADMIN', 'BM approval moves loan to Pending Admin Final Approval');
  assert.equal(bmApproved.dualCustodySignoff.isBranchManagerVaultLocked, true);
  assert.equal(bmApproved.dualCustodySignoff.branchManagerName, 'BM Kumar');

  // Stage 3: Admin gives Final Approval -> Ready to Disposal for Branch Manager
  const adminApproved = svc.approveByAdminFinal(bmApproved.id, 'Admin Aravinth');
  assert.equal(adminApproved.status, 'READY_FOR_DISPOSAL', 'Admin final approval moves loan to Ready to Disposal');
  assert.equal(adminApproved.adminApprovedByName, 'Admin Aravinth');

  // Stage 4: Branch Manager executes Disposal -> Active in Vault
  const disposed = svc.disburseGoldLoan(adminApproved.id, 'UTR99887766', 'BM Kumar');
  assert.equal(disposed.status, 'ACTIVE_IN_VAULT', 'Disposal moves loan to ACTIVE_IN_VAULT');
  assert.equal(disposed.adminUtrReference, 'UTR99887766');

  // UI Role & Label Guards
  const appraisalModalSrc = readSrc('modules/loans/gold/components/GoldLoanAppraisalModal.tsx');
  assert.equal(
    appraisalModalSrc.includes('Sanction & Lock Gold in Safe Vault'),
    false,
    'Credit Manager Appraisal modal must not show direct Sanction button'
  );
  assert.equal(
    appraisalModalSrc.includes('Submit Appraisal for BM Approval'),
    true,
    'Appraisal modal submits for BM approval'
  );
  assert.equal(
    appraisalModalSrc.includes('const [isBmSigned, setIsBmSigned] = useState(false);'),
    true,
    'Appraisal modal defaults BM sign-off to false'
  );

  const pageSrc = readSrc('modules/loans/gold/GoldLoanPage.tsx');
  assert.equal(pageSrc.includes('Pending BM Approval'), true);
  assert.equal(pageSrc.includes('Pending Admin Approval'), true);
  assert.equal(pageSrc.includes('Ready to Disposal'), true);
  assert.equal(pageSrc.includes("userRole === 'branch_manager'"), true);
  assert.equal(pageSrc.includes("userRole === 'admin'"), true);
  assert.equal(pageSrc.includes('Final Approve'), true);
  assert.equal(pageSrc.includes('Approve (BM)'), true);

  const pawnTicketSrc = readSrc('modules/loans/gold/components/GoldLoanPawnTicketModal.tsx');
  assert.equal(
    pawnTicketSrc.includes("loan.status === 'READY_FOR_DISPOSAL'"),
    true,
    'Pawn Ticket disposal button gated behind READY_FOR_DISPOSAL'
  );
  assert.equal(
    pawnTicketSrc.includes('resolveGoldLoanCustodianNames') && pawnTicketSrc.includes('w-24 h-24'),
    true,
    'Pawn Ticket resolves distinct custodian names and renders crisp w-24 h-24 seal'
  );

  // Custodian name resolution prevents same Credit Manager name appearing on both sides
  const { resolveGoldLoanCustodianNames } = await import('../src/utils/goldLoanCalculations');
  localStorage.setItem(
    'glf_staff_profiles_master_v3',
    JSON.stringify([
      {
        id: 'STF-BM-1',
        fullName: 'Karthik BM',
        role: 'BRANCH_MANAGER',
        internalRole: 'branch_manager',
        branchId: 'BR-04',
        branchName: 'Karur Branch',
        status: 'active',
        deletedAt: null,
      },
    ])
  );
  const legacySameNameLoan = {
    ...adminApproved,
    branchId: 'BR-04',
    branchName: 'Karur Branch',
    dualCustodySignoff: {
      isCreditManagerAppraised: true,
      creditManagerName: 'Abirami',
      isBranchManagerVaultLocked: true,
      branchManagerName: 'Abirami',
    },
  };
  const resolvedNames = resolveGoldLoanCustodianNames(legacySameNameLoan);
  assert.equal(resolvedNames.creditManagerName, 'Abirami');
  assert.equal(resolvedNames.branchManagerName, 'Karthik BM');

  const pdfGenSrc = readSrc('utils/pdfGenerator.ts');
  assert.equal(
    pdfGenSrc.includes('resolveGoldLoanCustodianNames(loan)') &&
      pdfGenSrc.includes('const goldSealSize = 21;') &&
      pdfGenSrc.includes('custodianNames.branchManagerName'),
    true,
    'Pawn Ticket PDF uses distinct custodian names and crisp 21mm seal'
  );

  console.log('ALL GOLD LOAN 4-STAGE APPROVAL & DISPOSAL WORKFLOW TESTS PASSED!');
}

void runTests()
  .then(() => process.exit(0))
  .catch((err) => {
    console.error(err);
    process.exit(1);
  });
