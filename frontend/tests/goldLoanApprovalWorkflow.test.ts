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

  // Redemption Closure Gate: Branch Manager CANNOT close directly — must go to Admin for approval
  const bmRequestedClose = svc.redeemAndReleasePacket(disposed.id, {
    principalPaid: 45000,
    accruedInterestPaid: 450,
    closureType: 'PRECLOSE',
    actorRole: 'branch_manager',
    branchManagerName: 'BM Kumar',
    borrowerSignatureName: 'Lakshmi Devi',
  });
  assert.equal(bmRequestedClose.status, 'REDEMPTION_PENDING_ADMIN', 'BM closure must wait for Admin approval');
  assert.equal(bmRequestedClose.pendingRedemption?.closureType, 'PRECLOSE');
  assert.equal(bmRequestedClose.pendingRedemption?.preclosureChargePercent, 1);
  assert.equal(bmRequestedClose.pendingRedemption?.preclosureChargeAmount, 450, '1% of 45,000 = 450 preclosure charge');
  assert.equal(bmRequestedClose.pendingRedemption?.totalSettledAmount, 45900, '45000 + 450 + 450 = 45900');
  assert.equal(bmRequestedClose.redemption, undefined, 'Loan must not close before Admin accepts');

  // Non-Admin cannot approve & close the gold loan
  assert.throws(
    () => svc.approveAndCloseRedemption(disposed.id, 'BM Kumar', 'branch_manager'),
    /Only Admin can approve/
  );

  // Admin accepts closure request -> Gold Loan closes & generates Part B release record
  const precloseLoan = svc.approveAndCloseRedemption(disposed.id, 'Karthikkannan D', 'admin');
  assert.equal(precloseLoan.status, 'REDEEMED_PACKET_RELEASED');
  assert.equal(precloseLoan.redemption?.closureType, 'PRECLOSE');
  assert.equal(precloseLoan.redemption?.preclosureChargeAmount, 450);
  assert.equal(precloseLoan.redemption?.totalSettledAmount, 45900);
  assert.equal(precloseLoan.redemption?.releasedByRole, 'admin');

  const maturityLoan = svc.redeemAndReleasePacket(disposed.id, {
    principalPaid: 45000,
    accruedInterestPaid: 450,
    closureType: 'MATURITY_CLOSE',
    actorRole: 'admin',
    branchManagerName: 'Karthikkannan D',
    borrowerSignatureName: 'Lakshmi Devi',
  });
  assert.equal(maturityLoan.status, 'REDEEMED_PACKET_RELEASED');
  assert.equal(maturityLoan.redemption?.closureType, 'MATURITY_CLOSE');
  assert.equal(maturityLoan.redemption?.preclosureChargeAmount, 0, 'Maturity close adds 0 charges');
  assert.equal(maturityLoan.redemption?.totalSettledAmount, 45450);

  const redemptionModalSrc = readSrc('modules/loans/gold/components/GoldLoanRedemptionModal.tsx');
  assert.equal(
    redemptionModalSrc.includes('Submit to Admin for Close Approval') &&
      redemptionModalSrc.includes('Approve &amp; Close Gold Loan') &&
      redemptionModalSrc.includes('REDEMPTION_PENDING_ADMIN'),
    true,
    'Redemption modal gates BM behind Admin closure approval'
  );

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
  assert.equal(pageSrc.includes('Pending Admin Final Approval'), true);
  assert.equal(pageSrc.includes('Pending BM Disposal'), true);
  assert.equal(pageSrc.includes('Ready to Disposal'), true);
  assert.equal(pageSrc.includes("userRole === 'branch_manager'"), true);
  assert.equal(pageSrc.includes("userRole === 'admin'"), true);
  assert.equal(pageSrc.includes('Final Approval'), true);
  assert.equal(pageSrc.includes('Approved for Disposal'), true);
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
  const { resolveGoldLoanCustodianNames, computeGoldLoanReducingEmi } = await import('../src/utils/goldLoanCalculations');

  // Monthly Reducing Balance EMI Math & Amortization Verification
  const emi24 = computeGoldLoanReducingEmi(100000, 12, 24);
  assert.equal(emi24.monthlyEmi, 4707.35, 'Monthly Reducing EMI for 1L @ 12% for 24M must be 4707.35');
  assert.equal(emi24.schedule.length, 24);
  assert.equal(emi24.schedule[0].principalComponent, 3707.35);
  assert.equal(emi24.schedule[0].interestComponent, 1000.0);
  assert.equal(emi24.schedule[0].closingBalance, 96292.65);
  assert.equal(emi24.schedule[1].principalComponent, 3744.42);
  assert.equal(emi24.schedule[1].interestComponent, 962.93);
  assert.equal(emi24.schedule[1].closingBalance, 92548.23);
  assert.equal(emi24.schedule[23].closingBalance, 0, 'Final month closing balance must settle cleanly to 0');
  assert.equal(emi24.effectiveAnnualRate, 6.49);

  const emi10k = computeGoldLoanReducingEmi(10000, 12, 12);
  assert.equal(emi10k.monthlyEmi, 888.49, 'Monthly Reducing EMI for 10k @ 12% for 12M must be 888.49');
  assert.ok(emi10k.schedule[11].interestComponent < emi10k.schedule[0].interestComponent, 'Interest must reduce as principal drops');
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
