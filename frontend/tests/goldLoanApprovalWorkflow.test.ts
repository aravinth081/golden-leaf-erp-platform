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

  // Stage 2: Same Branch Manager first-level verification -> Pending Admin Approval
  // Different branch's BM must be blocked
  assert.throws(
    () => svc.approveByBranchManager(appraised.id, 'BM Other', 'BR-02'),
    /Branch mismatch/
  );
  // Distribution before Admin + BM Final Approval must be blocked
  assert.throws(
    () => svc.disburseGoldLoan(appraised.id, 'UTR111', 'BM Kumar', 'BR-01'),
    /Final Approval/
  );

  const bmApproved = svc.approveByBranchManager(appraised.id, 'BM Kumar', 'BR-01');
  assert.equal(bmApproved.status, 'BM_APPROVED_PENDING_ADMIN', 'BM verification moves loan to Pending Admin Approval');
  assert.equal(bmApproved.dualCustodySignoff.isBranchManagerVaultLocked, true);
  assert.equal(bmApproved.dualCustodySignoff.branchManagerName, 'BM Kumar');
  assert.equal(bmApproved.dualCustodySignoff.branchManagerBranchId, 'BR-01');

  // Stage 3: Admin Verification & Approval -> Returns to SAME Branch Manager for Final Approval
  const adminApproved = svc.approveByAdminFinal(bmApproved.id, 'Admin Aravinth');
  assert.equal(
    adminApproved.status,
    'ADMIN_APPROVED_PENDING_BM_FINAL',
    'Admin verification returns loan to same Branch Manager for Final Approval'
  );
  assert.equal(adminApproved.adminApprovedByName, 'Admin Aravinth');
  assert.equal(adminApproved.branchId, 'BR-01');

  // Different branch's BM cannot Final Approve, and Distribution is still blocked before BM Final Approval
  assert.throws(
    () => svc.approveByBranchManagerFinal(adminApproved.id, 'BM Other', 'BR-02'),
    /Branch mismatch/
  );
  assert.throws(
    () => svc.disburseGoldLoan(adminApproved.id, 'UTR111', 'BM Kumar', 'BR-01'),
    /Final Approval/
  );

  // Stage 4: Same Branch Manager Final Approval -> Ready to Disposal for Gold Loan Distribution
  const bmFinalApproved = svc.approveByBranchManagerFinal(adminApproved.id, 'BM Kumar', 'BR-01');
  assert.equal(bmFinalApproved.status, 'READY_FOR_DISPOSAL', 'Same BM Final Approval moves loan to Ready to Disposal');
  assert.equal(bmFinalApproved.bmFinalApprovedByName, 'BM Kumar');

  // Stage 5: Gold Loan Distribution -> Active in Vault
  const disposed = svc.disburseGoldLoan(bmFinalApproved.id, 'UTR99887766', 'BM Kumar', 'BR-01');
  assert.equal(disposed.status, 'ACTIVE_IN_VAULT', 'Distribution moves loan to ACTIVE_IN_VAULT');
  assert.equal(disposed.adminUtrReference, 'UTR99887766');

  // UI Role, Fresh Form, & Submission Popup Guards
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
  assert.equal(
    appraisalModalSrc.includes('createEmptyOrnamentRow') &&
      appraisalModalSrc.includes('resetAppraisalForm') &&
      !appraisalModalSrc.includes('Solid hallmark 22K, hook intact') &&
      !appraisalModalSrc.includes('useState<number | string>(180000)'),
    true,
    'New Gold Appraisal form opens completely fresh & empty without sample/stale entries'
  );

  const pageSrc = readSrc('modules/loans/gold/GoldLoanPage.tsx');
  assert.equal(pageSrc.includes('Pending BM Approval'), true);
  assert.equal(pageSrc.includes('Pending Admin Approval'), true);
  assert.equal(pageSrc.includes('Pending BM Final Approval'), true);
  assert.equal(pageSrc.includes('Ready to Disposal'), true);
  assert.equal(pageSrc.includes("userRole === 'branch_manager'"), true);
  assert.equal(pageSrc.includes("userRole === 'admin'"), true);
  assert.equal(pageSrc.includes('Verify &amp; Approve'), true);
  assert.equal(pageSrc.includes('Final Approval'), true);
  assert.equal(pageSrc.includes('Approve (BM)'), true);
  const appraisalBlock = pageSrc.match(/<GoldLoanAppraisalModal[\s\S]*?\/>/)?.[0] || '';
  assert.equal(
    pageSrc.includes('Application Submitted') &&
      pageSrc.includes('Appraisal successfully submitted for Branch Manager approval.') &&
      appraisalBlock.includes('setSubmissionSuccessOpen(true)') &&
      !appraisalBlock.includes('setSelectedLoanForPawnTicket'),
    true,
    'Submission displays Application Submitted confirmation popup and never opens Sanction/Pawn Ticket on submit'
  );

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
