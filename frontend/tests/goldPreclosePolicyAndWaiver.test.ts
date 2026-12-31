import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

if (typeof (globalThis as any).localStorage === 'undefined') {
  const store = new Map<string, string>();
  (globalThis as any).localStorage = {
    getItem: (k: string) => store.get(k) ?? null,
    setItem: (k: string, v: string) => { store.set(k, String(v)); },
    removeItem: (k: string) => { store.delete(k); },
    clear: () => { store.clear(); },
  };
}

import {
  computeGoldPrecloseCharge,
  getGoldPreclosePolicy,
  getRateConfigAuditLogs,
  resolveGoldLoanPrecloseCharge,
  saveGoldPreclosePolicy,
  saveOrPublishRateSlab,
} from '../src/services/loanRateConfigService';
import { goldLoanService } from '../src/services/goldLoanService';

function run() {
  console.log('Running Gold Loan Pre-Close Policy & Waiver test...');

  const adminActor = { uid: 'ADM-001', role: 'admin', displayName: 'Karthikkannan D' };
  const bmActor = { uid: 'BM-001', role: 'branch_manager', displayName: 'Branch Manager' };

  // 1. Default policy is 1% of Principal
  const initialPolicy = getGoldPreclosePolicy();
  assert.equal(initialPolicy.mode, 'PERCENTAGE');
  assert.equal(initialPolicy.value, 1);

  const defaultCharge = computeGoldPrecloseCharge(200000);
  assert.equal(defaultCharge.chargeAmount, 2000);

  // 2. Non-Admin (Branch Manager / CRO / HR) is strictly blocked from editing or waiving preclose policy
  assert.throws(
    () =>
      saveGoldPreclosePolicy({
        config: { mode: 'WAIVED', value: 0, waiverReason: 'Unauthorized' },
        actor: bmActor,
      }),
    /403 Forbidden/
  );

  // 3. Admin can edit preclose charge percentage (e.g., 2.5%)
  const pctUpdated = saveGoldPreclosePolicy({
    config: { mode: 'PERCENTAGE', value: 2.5 },
    reason: 'Admin adjusted preclose rate to 2.5%',
    actor: adminActor,
  });
  assert.equal(pctUpdated.mode, 'PERCENTAGE');
  assert.equal(pctUpdated.value, 2.5);
  assert.equal(resolveGoldLoanPrecloseCharge({ principal: 200000 }).chargeAmount, 5000);

  // 4. Admin can set Flat preclose fee (e.g., Rs. 750)
  saveGoldPreclosePolicy({
    config: { mode: 'FLAT', value: 750 },
    reason: 'Admin set flat preclose charge',
    actor: adminActor,
  });
  const flatRes = resolveGoldLoanPrecloseCharge({ principal: 200000 });
  assert.equal(flatRes.mode, 'FLAT');
  assert.equal(flatRes.chargeAmount, 750);

  // 5. Admin can waive preclose charges completely (0% / Rs. 0) with waiver reason
  const waived = saveGoldPreclosePolicy({
    config: { mode: 'WAIVED', value: 0, waiverReason: 'Customer Loyalty Waiver' },
    reason: 'Festival waiver approved by Admin',
    actor: adminActor,
  });
  assert.equal(waived.mode, 'WAIVED');
  assert.equal(waived.value, 0);
  const waivedRes = resolveGoldLoanPrecloseCharge({ principal: 200000 });
  assert.equal(waivedRes.mode, 'WAIVED');
  assert.equal(waivedRes.chargeAmount, 0);
  assert.equal(waivedRes.waiverReason, 'Customer Loyalty Waiver');

  // 6. Slab-level override also works when Admin edits slab precloseCharge
  const slab = saveOrPublishRateSlab({
    slabInput: {
      product: 'GOLD',
      slabName: 'Gold 12M Custom Preclose',
      minTenure: 6,
      maxTenure: 12,
      tenureUnit: 'Months',
      repaymentFrequency: 'Monthly',
      annualInterestRate: 12,
      interestMethod: 'REDUCING_BALANCE',
      feeCollectionMethod: 'DEDUCTED_FROM_DISBURSEMENT',
      branchScopeMode: 'ALL',
      branchIds: [],
      effectiveFromDate: '2026-01-01',
      status: 'ACTIVE',
      revisionReason: 'Test slab with 0.5% preclose',
      precloseCharge: { mode: 'PERCENTAGE', value: 0.5 },
    },
    actor: adminActor,
  });
  const slabRes = resolveGoldLoanPrecloseCharge({
    loan: { rateSlabId: slab.id, branchId: 'BR-01', tenureMonths: 12, sanctionedLoanAmount: 100000 },
    principal: 100000,
  });
  assert.equal(slabRes.source, 'SLAB');
  assert.equal(slabRes.chargeAmount, 500);

  // 7. Service-level redemption ignores non-Admin custom override and enforces Admin policy
  const sampleLoan = goldLoanService.createGoldLoan({
    branchId: 'BR-01',
    branchName: 'Main Branch - Anna Nagar',
    customerName: 'Test Gold Customer',
    customerMobile: '9876543210',
    sanctionedLoanAmount: 100000,
    tenureMonths: 12,
    interestRateAnnual: 12,
    rateSlabId: slab.id,
    rateSlabVersion: slab.version,
    rateSlabName: slab.slabName,
  });
  const bmSubmitted = goldLoanService.redeemAndReleasePacket(sampleLoan.id, {
    principalPaid: 100000,
    accruedInterestPaid: 1000,
    closureType: 'PRECLOSE',
    preclosureChargeMode: 'PERCENTAGE',
    preclosureChargePercent: 5, // Attempted non-admin tamper
    preclosureChargeAmount: 5000,
    actorRole: 'branch_manager',
    branchManagerName: 'BM Test',
    borrowerSignatureName: sampleLoan.customerName,
  });
  assert.equal(bmSubmitted.status, 'REDEMPTION_PENDING_ADMIN', 'BM submission waits for Admin approval');
  assert(bmSubmitted.pendingRedemption, 'Pending redemption request should be recorded');
  assert.equal(
    bmSubmitted.pendingRedemption.preclosureChargeAmount,
    resolveGoldLoanPrecloseCharge({ loan: sampleLoan, principal: 100000 }).chargeAmount,
    'Branch Manager cannot override Admin preclose charge'
  );
  const redeemed = goldLoanService.approveAndCloseRedemption(
    sampleLoan.id,
    'Karthikkannan D',
    'admin'
  );
  assert.equal(redeemed.status, 'REDEEMED_PACKET_RELEASED', 'Loan closes once Admin approves');
  assert(redeemed.redemption, 'Redemption record should exist after Admin approval');
  assert.equal(
    redeemed.redemption.preclosureChargeAmount,
    resolveGoldLoanPrecloseCharge({ loan: sampleLoan, principal: 100000 }).chargeAmount,
    'Approved redemption preserves Admin preclose charge policy'
  );

  // 8. Verify audit logs recorded policy update and unauthorized attempt
  const logs = getRateConfigAuditLogs('GOLD');
  assert(logs.some((l) => l.action === 'UPDATE_PRECLOSE_POLICY'), 'Should audit UPDATE_PRECLOSE_POLICY');
  assert(logs.some((l) => l.action === 'REJECTED_UNAUTHORIZED_ACCESS'), 'Should audit REJECTED_UNAUTHORIZED_ACCESS');

  // 9. Admin approves pending BM closure request with inbuilt Less / Reduced pre-close charge
  const reducedLoan = goldLoanService.createGoldLoan({
    branchId: 'BR-01',
    branchName: 'Main Branch - Anna Nagar',
    customerName: 'Admin Less Test Borrower',
    customerMobile: '9876543211',
    sanctionedLoanAmount: 100000,
    tenureMonths: 12,
    interestRateAnnual: 12,
    rateSlabId: slab.id,
    rateSlabVersion: slab.version,
    rateSlabName: slab.slabName,
  });
  const pendingForReduce = goldLoanService.requestRedemptionClosureApproval(reducedLoan.id, {
    principalPaid: 100000,
    accruedInterestPaid: 1000,
    closureType: 'PRECLOSE',
    actorRole: 'branch_manager',
    branchManagerName: 'BM Karur',
    borrowerSignatureName: reducedLoan.customerName,
  });
  assert.equal(pendingForReduce.pendingRedemption?.preclosureChargeAmount, 500);
  const approvedReduced = goldLoanService.approveAndCloseRedemption(
    reducedLoan.id,
    'Karthikkannan D',
    'super_admin',
    {
      preclosureChargeMode: 'FLAT',
      preclosureChargePercent: 0,
      preclosureChargeAmount: 200,
      preclosureWaiverReason: 'Admin Less: ₹200 concession',
    }
  );
  assert.equal(approvedReduced.status, 'REDEEMED_PACKET_RELEASED');
  assert.equal(approvedReduced.redemption?.preclosureChargeMode, 'FLAT');
  assert.equal(approvedReduced.redemption?.preclosureChargeAmount, 200);
  assert.equal(approvedReduced.redemption?.totalSettledAmount, 101200);
  assert.equal(approvedReduced.redemption?.preclosureWaiverReason, 'Admin Less: ₹200 concession');

  // 10. Admin approves pending BM closure request with full Pre-Close Waiver (₹0)
  const waivedLoan = goldLoanService.createGoldLoan({
    branchId: 'BR-01',
    branchName: 'Main Branch - Anna Nagar',
    customerName: 'Admin Waiver Test Borrower',
    customerMobile: '9876543212',
    sanctionedLoanAmount: 100000,
    tenureMonths: 12,
    interestRateAnnual: 12,
    rateSlabId: slab.id,
    rateSlabVersion: slab.version,
    rateSlabName: slab.slabName,
  });
  goldLoanService.requestRedemptionClosureApproval(waivedLoan.id, {
    principalPaid: 100000,
    accruedInterestPaid: 1000,
    closureType: 'PRECLOSE',
    actorRole: 'branch_manager',
    branchManagerName: 'BM Karur',
    borrowerSignatureName: waivedLoan.customerName,
  });
  const approvedWaived = goldLoanService.approveAndCloseRedemption(
    waivedLoan.id,
    'Karthikkannan D',
    'admin',
    {
      preclosureChargeMode: 'WAIVED',
      preclosureChargePercent: 0,
      preclosureChargeAmount: 0,
      preclosureWaiverReason: 'Waived by Admin — loyal customer',
    }
  );
  assert.equal(approvedWaived.status, 'REDEEMED_PACKET_RELEASED');
  assert.equal(approvedWaived.redemption?.preclosureChargeMode, 'WAIVED');
  assert.equal(approvedWaived.redemption?.preclosureChargeAmount, 0);
  assert.equal(approvedWaived.redemption?.totalSettledAmount, 101000);
  assert.equal(approvedWaived.redemption?.preclosureWaiverReason, 'Waived by Admin — loyal customer');

  // 11. Verify GoldLoanRedemptionModal gates inbuilt Pre-Close Less/Waiver controls strictly to Admin
  const modalPath = path.resolve(
    process.cwd(),
    'src/modules/loans/gold/components/GoldLoanRedemptionModal.tsx'
  );
  const modalSrc = fs.readFileSync(modalPath, 'utf8');
  assert(
    modalSrc.includes('isCurrentActorAdmin &&') && modalSrc.includes('<AdminPrecloseAdjustmentControls'),
    'Inbuilt Pre-Close Less/Waiver controls must be strictly gated behind isCurrentActorAdmin'
  );
  assert(
    modalSrc.includes('Pre-Close Less Charges / Waiver'),
    'UI should clearly label Pre-Close Less Charges / Waiver control'
  );

  console.log('PASSED: Gold Loan Pre-Close Policy & Waiver test');
  process.exit(0);
}

run();
