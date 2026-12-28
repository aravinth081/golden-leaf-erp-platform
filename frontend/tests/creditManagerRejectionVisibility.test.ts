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
    isCreditManagerRejected,
    getCreditManagerRejectionDetails,
  } = await import('../src/services/creditManagerService');

  const seed = creditManagerService.getApplicants()[0];
  check(Boolean(seed), 'Seed applicant available for rejection lifecycle verification');

  // Create isolated test applicants to test all 5 CM stage rejections without deleting records
  const createTempApp = (id: string, name: string) =>
    creditManagerService.addApplicant({
      id,
      customerId: `GLF-BL-2026-${id}`,
      customerName: name,
      branchId: 'BR-02',
      branchName: 'GOBI MAIN BRANCH',
      centerName: 'Center 1',
      groupName: 'GRP-001',
      phone: '7887897986',
      loanAmount: 25000,
      loanProduct: 'Business Loan (Daily)',
      tenorWeeks: 14,
      appliedDate: '11-12-2026',
      aadhaarNumber: `12345678901${id.slice(-1)}`,
    } as any);

  const a1 = createTempApp('APP-TEST-REJ-1', 'Customer Stage Rejected');
  const r1 = creditManagerService.updateCustomerVerification(a1.id, 'Rejected', 'Invalid residence proof', 'Abirami');
  check(r1.status === 'Rejected' && isCreditManagerRejected(r1), 'Stage 1 rejection immediately updates status to Rejected');
  const d1 = getCreditManagerRejectionDetails(r1);
  check(
    d1.reason === 'Invalid residence proof' && d1.rejectedStage === 'Customer Verification' && Boolean(d1.rejectedDate),
    'Stage 1 rejection exposes reason, date, and stage for Rejection List'
  );

  const a2 = createTempApp('APP-TEST-REJ-2', 'KYC Stage Rejected');
  const r2 = creditManagerService.updateKycVerification(a2.id, 'Rejected', 'Aadhaar blurred', 'Abirami');
  check(r2.status === 'Rejected' && isCreditManagerRejected(r2), 'Stage 2 KYC rejection immediately updates status to Rejected');

  const a3 = createTempApp('APP-TEST-REJ-3', 'Doc Stage Rejected');
  const firstDocId = r1.documents[0]?.id || `${a3.id}-customer-photo`;
  const r3 = creditManagerService.updateDocumentStatus(a3.id, firstDocId, 'rejected', 'Photo mismatch', 'Abirami');
  check(r3.status === 'Rejected' && isCreditManagerRejected(r3), 'Stage 3 Document rejection immediately updates status to Rejected');

  const a4 = createTempApp('APP-TEST-REJ-4', 'Appraisal Stage Rejected');
  const r4 = creditManagerService.updateLoanRecommendation(a4.id, 'Rejected', 'Income insufficient', 25000, 14, 'Abirami');
  check(r4.status === 'Rejected' && isCreditManagerRejected(r4), 'Stage 4 Appraisal rejection immediately updates status to Rejected');

  const a5 = createTempApp('APP-TEST-REJ-5', 'Approval Stage Rejected');
  const r5 = creditManagerService.finalizeCustomerApproval(a5.id, 'Rejected', 'High credit risk', 'Abirami');
  check(r5.status === 'Rejected' && isCreditManagerRejected(r5), 'Stage 5 Customer Approval rejection immediately updates status to Rejected');

  // Legacy record check (like screenshot where customerVerificationStatus === 'Rejected' but other stages remained Pending)
  const legacyApp: any = {
    ...seed,
    id: 'APP-2024-006',
    status: undefined,
    customerVerificationStatus: 'Rejected',
    customerVerificationRemarks: 'Address mismatch in field check',
    kycStatus: 'Pending',
    documentStatus: 'Pending',
    recommendationStatus: 'Pending',
    finalApprovalStatus: 'Pending',
  };
  check(isCreditManagerRejected(legacyApp), 'Legacy rejected record with Pending downstream stages is still caught as rejected');
  check(
    getCreditManagerRejectionDetails(legacyApp).reason === 'Address mismatch in field check',
    'Legacy rejected record resolves stage remarks cleanly'
  );

  // Preserve DB records & history
  const allDbRecords = creditManagerService.getApplicants();
  const activeOnly = allDbRecords.filter((a) => !isCreditManagerRejected(a));
  const rejectedOnly = allDbRecords.filter((a) => isCreditManagerRejected(a));
  check(
    allDbRecords.some((a) => a.id === a1.id) && Boolean(r1.history && r1.history.length > 0),
    'Rejected application remains preserved in database with full history'
  );
  check(
    ![a1.id, a2.id, a3.id, a4.id, a5.id].some((id) => activeOnly.some((a) => a.id === id)) &&
      [a1.id, a2.id, a3.id, a4.id, a5.id].every((id) => rejectedOnly.some((a) => a.id === id)),
    'Rejected apps disappear completely from active list and appear exclusively in Rejection List'
  );

  // Structural verification of UI components
  const cvPageSrc = fs.readFileSync(
    path.resolve(__dirname, '../src/modules/approval/CreditVerificationPage.tsx'),
    'utf8'
  );
  check(
    cvPageSrc.includes('const activeApplicants = branchScopedApplicants.filter((app) => !isCreditManagerRejected(app));') &&
      cvPageSrc.includes('const rejectedApplicants = branchScopedApplicants.filter((app) => isCreditManagerRejected(app));') &&
      cvPageSrc.includes("activeTab === 'rejected'") &&
      cvPageSrc.includes('Rejection List'),
    'CreditVerificationPage isolates activeApplicants from rejectedApplicants and renders dedicated Rejection List'
  );

  const cdPageSrc = fs.readFileSync(
    path.resolve(__dirname, '../src/modules/dashboard/CreditDashboard.tsx'),
    'utf8'
  );
  check(
    cdPageSrc.includes('applicants.filter((app) => !isCreditManagerRejected(app))') &&
      cdPageSrc.includes('applicants.filter((app) => isCreditManagerRejected(app))') &&
      cdPageSrc.includes("id: 'rejected' as const, label: 'Rejection List'") &&
      cdPageSrc.includes("filterStage === 'rejected'"),
    'CreditDashboard excludes rejected applicants from all active counts/queues/search and provides Rejection List'
  );

  console.log(`\n${passed} passed, ${failed} failed.`);
  assert.equal(failed, 0, 'All Credit Manager rejection visibility checks must pass');
}

main();
