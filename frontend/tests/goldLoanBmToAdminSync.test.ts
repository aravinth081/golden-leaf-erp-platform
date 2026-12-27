import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const store = new Map<string, string>();
if (typeof (globalThis as any).localStorage === 'undefined') {
  (globalThis as any).localStorage = {
    getItem: (k: string) => store.get(k) ?? null,
    setItem: (k: string, v: string) => { store.set(k, String(v)); },
    removeItem: (k: string) => { store.delete(k); },
    clear: () => { store.clear(); },
  };
}

import { goldLoanService } from '../src/services/goldLoanService';

async function run() {
  console.log('Running Gold Loan BM -> Admin Approval & Real-Time Sync test...');

  // 1. Create Gold Appraisal in Gobi Main Branch (BR-6805)
  const created = goldLoanService.createGoldLoan({
    branchId: 'BR-6805',
    branchName: 'GOBI MAIN BRANCH',
    customerName: 'SARO',
    customerMobile: '7887897879',
    sanctionedLoanAmount: 150000,
    tenureMonths: 12,
    interestRateAnnual: 15,
    status: 'APPRAISED_AWAITING_VAULT',
    dualCustodySignoff: {
      isCreditManagerAppraised: true,
      creditManagerName: 'CM Gobi',
      isBranchManagerVaultLocked: false,
    },
  });
  assert.equal(created.status, 'APPRAISED_AWAITING_VAULT');

  // 2. Gobi BM approves and forwards to Admin
  const bmApproved = goldLoanService.approveByBranchManager(created.id, 'VINAYAGAM', 'BR-6805');
  assert.equal(bmApproved.status, 'BM_APPROVED_PENDING_ADMIN');

  // 3. Simulate another tab / cloud snapshot still having older stage while localStorage has newer BM_APPROVED_PENDING_ADMIN
  const loansInStorage = JSON.parse(globalThis.localStorage.getItem('glf_gold_loans_v1') || '[]');
  assert(
    loansInStorage.some((l: any) => l.id === created.id && l.status === 'BM_APPROVED_PENDING_ADMIN'),
    'Persisted localStorage state must reflect BM_APPROVED_PENDING_ADMIN immediately'
  );

  // Simulate cloud snapshot pushing an advanced status on a different browser session
  const staleSnap = loansInStorage.map((l: any) =>
    l.id === created.id ? { ...l, status: 'APPRAISED_AWAITING_VAULT' } : l
  );
  globalThis.localStorage.setItem('glf_gold_loans_v1', JSON.stringify(staleSnap));
  // Calling syncFromSupabase / getLoans preserves higher-stage BM_APPROVED_PENDING_ADMIN
  await goldLoanService.syncFromSupabase();
  const afterMerge = goldLoanService.getLoanById(created.id);
  assert.equal(
    afterMerge?.status,
    'BM_APPROVED_PENDING_ADMIN',
    'Higher workflow status BM_APPROVED_PENDING_ADMIN must never regress on stale snapshot'
  );

  // 4. Verify Admin approval -> BM final approval flow
  const adminApproved = goldLoanService.approveByAdminFinal(created.id, 'Karthikkannan D');
  assert.equal(adminApproved.status, 'ADMIN_APPROVED_PENDING_BM_FINAL');

  const bmFinal = goldLoanService.approveByBranchManagerFinal(created.id, 'VINAYAGAM', 'BR-6805');
  assert.equal(bmFinal.status, 'READY_FOR_DISPOSAL');

  // 5. Verify GoldLoanPage wires realtime cloud sync and company-wide Admin approval queue visibility
  const pagePath = path.resolve(__dirname, '../src/modules/loans/gold/GoldLoanPage.tsx');
  const pageSource = fs.readFileSync(pagePath, 'utf8');
  assert(
    pageSource.includes('goldLoanService.syncFromSupabase()') &&
      pageSource.includes('goldLoanService.subscribeRealtime'),
    'GoldLoanPage must sync from Supabase on load/focus and subscribe to realtime updates'
  );
  assert(
    pageSource.includes("userRole === 'admin'\n        ? goldLoanService.getLoans().filter((l) => l.status === 'BM_APPROVED_PENDING_ADMIN')"),
    'Admin Waiting for Approval tab must surface BM_APPROVED_PENDING_ADMIN requests across all branches'
  );

  // 6. Verify goldLoanService rate updates use saveRateState instead of overwriting loans
  const servicePath = path.resolve(__dirname, '../src/services/goldLoanService.ts');
  const serviceSource = fs.readFileSync(servicePath, 'utf8');
  assert(
    serviceSource.includes('await this.saveRateState();'),
    'Gold rate sync should only upsert rate state so stale loan arrays cannot overwrite BM approvals'
  );

  console.log('PASSED: Gold Loan BM -> Admin Approval & Real-Time Sync test');
  process.exit(0);
}

void run();
