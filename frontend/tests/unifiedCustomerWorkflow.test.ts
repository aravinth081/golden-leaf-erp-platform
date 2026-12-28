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

let passed = 0;
let failed = 0;

function check(cond: boolean, label: string) {
  if (cond) {
    console.log(`  ✓ ${label}`);
    passed++;
  } else {
    console.error(`  ✗ FAIL: ${label}`);
    failed++;
  }
}

async function main() {
  installBrowserEnv();

  const {
    creditManagerService,
    computeCustomerWorkflowSummary,
    isCreditManagerRejected,
  } = await import('../src/services/creditManagerService');

  const app = creditManagerService.addApplicant({
    id: 'APP-UNI-001',
    customerId: 'GLF-C-UNI001',
    customerName: 'Kavitha Devi',
    branchId: 'BR-01',
    branchName: 'Main Branch',
    centerName: 'Anna Nagar Center',
    groupName: 'GRP-101',
    phone: '9876543210',
    loanAmount: 30000,
    loanProduct: 'Weekly Micro-Loan (JLG)',
    tenorWeeks: 20,
    repaymentFrequency: 'Weekly',
    proposedEmi: 1800,
    appliedDate: '24-12-2026',
    aadhaarNumber: '123456789012',
    monthlyIncome: 18000,
    monthlyExpenses: 7000,
    registeredBy: 'CRO Arul',
  } as any);

  // 1. Initial progress & stage indicators
  const s0 = computeCustomerWorkflowSummary(app);
  check(
    s0.progressPercent === 0 &&
      s0.nextActionableStage === 'customer' &&
      s0.stageStates.customer.tone === 'blue' &&
      s0.stageStates.kyc.tone === 'amber' &&
      s0.stageStates.approval.tone === 'grey' &&
      s0.stageStates.approval.locked === true,
    'Initial 5-stage summary shows 0%, blue active Stage 1, amber pending, grey locked Stage 5'
  );

  // 2. Backend dependency check prevents premature Stage 5 Final Approval
  let blockedPremature = false;
  try {
    creditManagerService.finalizeCustomerApproval(app.id, 'Approved', 'Should fail', 'CM Abirami');
  } catch {
    blockedPremature = true;
  }
  check(blockedPremature, 'Backend finalizeCustomerApproval blocks premature approval when Stages 1-4 incomplete');

  // 3. Sequential verification updates progress (20% -> 40% -> 60% -> 80% -> 100%)
  const a1 = creditManagerService.updateCustomerVerification(app.id, 'Verified', 'Profile OK', 'CM Abirami');
  const s1 = computeCustomerWorkflowSummary(a1);
  check(
    s1.progressPercent === 20 && s1.stageStates.customer.tone === 'green' && s1.nextActionableStage === 'kyc',
    'Stage 1 approval moves progress to 20% and advances actionable stage to KYC'
  );

  const a2 = creditManagerService.updateKycVerification(app.id, 'Verified', 'KYC OK', 'CM Abirami');
  const s2 = computeCustomerWorkflowSummary(a2);
  check(s2.progressPercent === 40 && s2.nextActionableStage === 'docs', 'Stage 2 KYC moves progress to 40%');

  const a3 = creditManagerService.verifyAllStageDocuments(app.id, 'Verified', 'Docs OK', 'CM Abirami');
  const s3 = computeCustomerWorkflowSummary(a3);
  check(s3.progressPercent === 60 && s3.nextActionableStage === 'recommend', 'Stage 3 Docs moves progress to 60%');

  const a4 = creditManagerService.updateLoanRecommendation(app.id, 'Approved', 'Recommended', 30000, 20, 'CM Abirami');
  const s4 = computeCustomerWorkflowSummary(a4);
  check(
    s4.progressPercent === 80 && s4.isAllPrecedingVerified && !s4.stageStates.approval.locked && s4.nextActionableStage === 'approval',
    'Stage 4 Recommendation unlocks Stage 5 Final Approval at 80% progress'
  );

  // 4. Stage 5 Final Approval succeeds cleanly when Stages 1-4 are verified
  const a5 = creditManagerService.finalizeCustomerApproval(app.id, 'Approved', 'Approved for BM', 'CM Abirami', 30000);
  const s5 = computeCustomerWorkflowSummary(a5);
  check(
    s5.progressPercent === 100 && s5.isCompleted && a5.finalApprovedAmount === 30000 && a5.branchManagerApprovalStatus === 'Pending',
    'Stage 5 Final Approval completes at 100% and forwards to Branch Manager'
  );

  // 5. Post-Final-Approval CM return is blocked; pre-Final-Approval Request Correction resets KYC & logs structured audit entry
  let cmReturnBlockedAfterFinal = false;
  try {
    creditManagerService.requestStageCorrection(app.id, 'kyc', 'Should block after Final Approval', 'CM Abirami');
  } catch {
    cmReturnBlockedAfterFinal = true;
  }
  const corrApp = creditManagerService.addApplicant({
    id: 'APP-UNI-CORR',
    customerId: 'GLF-C-UNICORR',
    customerName: 'Correction Applicant',
    branchId: 'BR-01',
    phone: '9999977777',
    loanAmount: 20000,
    loanProduct: 'Weekly Micro-Loan (JLG)',
    tenorWeeks: 20,
    proposedEmi: 1100,
    appliedDate: '24-12-2026',
    aadhaarNumber: '123412349999',
  } as any);
  creditManagerService.updateCustomerVerification(corrApp.id, 'Verified', 'OK', 'CM Abirami');
  creditManagerService.updateKycVerification(corrApp.id, 'Verified', 'OK', 'CM Abirami');
  const corr = creditManagerService.requestStageCorrection(corrApp.id, 'kyc', 'Re-upload clearer PAN image', 'CM Abirami');
  check(
    cmReturnBlockedAfterFinal &&
      corr.correctionRequested === true &&
      corr.kycStatus === 'Pending' &&
      corr.finalApprovalStatus === 'Pending' &&
      corr.returnedToRole === 'field_officer' &&
      corr.history?.[0]?.stage === 'KYC Verification' &&
      corr.history?.[0]?.action === 'Returned for Correction',
    'Post-Final-Approval return is blocked for CM & Request Correction resets KYC and records structured audit history'
  );

  // 6. Rejecting updates status immediately & isolates from active records
  const rejApp = creditManagerService.addApplicant({
    id: 'APP-UNI-REJ',
    customerId: 'GLF-C-UNIREJ',
    customerName: 'Rejected Applicant',
    branchId: 'BR-01',
    phone: '9999988888',
    loanAmount: 15000,
    loanProduct: 'Business Loan (Daily)',
    tenorWeeks: 14,
    proposedEmi: 1200,
    appliedDate: '24-12-2026',
    aadhaarNumber: '123412341234',
  } as any);
  const rejected = creditManagerService.updateCustomerVerification(rejApp.id, 'Rejected', 'Invalid KYC', 'CM Abirami');
  const sRej = computeCustomerWorkflowSummary(rejected);
  check(
    isCreditManagerRejected(rejected) && sRej.stageStates.customer.tone === 'red' && sRej.isRejected,
    'Rejected application gets Red stage indicator and moves to rejected isolation'
  );

  // 7. Structural verification of Unified Customer UI
  const pageSrc = fs.readFileSync(
    path.resolve(__dirname, '../src/modules/approval/CreditVerificationPage.tsx'),
    'utf8'
  );
  const cardSrc = fs.readFileSync(
    path.resolve(__dirname, '../src/modules/approval/components/UnifiedCustomerWorkflowCard.tsx'),
    'utf8'
  );
  check(
    pageSrc.includes('UnifiedCustomerWorkflowCard') &&
      pageSrc.includes('expandedCustomerId') &&
      pageSrc.includes('All Branches') &&
      pageSrc.includes('All Loan Types') &&
      !pageSrc.includes('goToNextStep'),
    'CreditVerificationPage uses single-screen UnifiedCustomerWorkflowCard without 5-tab redirect dependency'
  );
  check(
    cardSrc.includes('Stage {stage.step}') &&
      cardSrc.includes('Activity &amp; Audit Timeline') &&
      cardSrc.includes('Request Correction') &&
      cardSrc.includes('Return for Correction') &&
      cardSrc.includes('Final Approval Locked'),
    'UnifiedCustomerWorkflowCard renders inline 5-stage accordion, correction actions, lock guard, and audit timeline'
  );

  console.log(`\n${passed} passed, ${failed} failed.`);
  assert.equal(failed, 0, 'All unified customer workflow tests must pass');
}

main();
