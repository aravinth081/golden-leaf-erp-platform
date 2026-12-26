// ──────────────────────────────────────────────────
// Test Suite: Admin-Only Loan Interest Slabs, Fees, Versioning,
// Backend Security Enforcement, Exact Decimal Math & Gold/Business/Group Integration
// ──────────────────────────────────────────────────

import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const storeMap = new Map<string, string>();
const sessionMap = new Map<string, string>();

const makeStorage = (map: Map<string, string>) => ({
  getItem: (k: string) => (map.has(k) ? map.get(k)! : null),
  setItem: (k: string, v: string) => {
    map.set(k, String(v));
  },
  removeItem: (k: string) => {
    map.delete(k);
  },
  clear: () => {
    map.clear();
  },
  key: (idx: number) => Array.from(map.keys())[idx] ?? null,
  get length() {
    return map.size;
  },
});

const localMock = makeStorage(storeMap);
const sessionMock = makeStorage(sessionMap);

(globalThis as any).localStorage = localMock;
(globalThis as any).sessionStorage = sessionMock;
(globalThis as any).CustomEvent = class MockCustomEvent<T = unknown> {
  type: string;
  detail: T;
  constructor(type: string, init?: { detail?: T }) {
    this.type = type;
    this.detail = init?.detail as T;
  }
};
(globalThis as any).window = {
  localStorage: localMock,
  sessionStorage: sessionMock,
  dispatchEvent: () => true,
  addEventListener: () => {},
  removeEventListener: () => {},
  location: { pathname: '/admin/loans/gold-rate-slabs', search: '', hash: '' },
};

function makeRes() {
  const res: any = {
    statusCode: 200,
    body: null,
    status(code: number) {
      this.statusCode = code;
      return this;
    },
    json(payload: any) {
      this.body = payload;
      return this;
    },
  };
  return res;
}

async function main() {
  const {
    calculateLoanPricingFromSlab,
    changeLoanRateSlabStatus,
    getLoanRateSlabs,
    getRateConfigAuditLogs,
    getRateRevisionHistory,
    NO_AUTHORIZED_SLAB_ERROR,
    resolveActiveRateSlab,
    restoreApprovedBaselineForProduct,
    saveApprovedBaselineForProduct,
    saveOrPublishRateSlab,
  } = await import('../src/services/loanRateConfigService');
  const { saveGroupLoanSlabs, DEFAULT_GROUP_LOAN_SLABS } = await import('../src/services/groupLoanSlabService');
  const { goldLoanService } = await import('../src/services/goldLoanService');
  const rateConfigBackendPath = '../../backend/src/controllers/loanRateConfigController';
  const branchBackendPath = '../../backend/src/controllers/loanBranchController';
  const {
    createRateSlabHandler,
    getRateSlabsSnapshotBackend,
    listRateAuditLogsHandler,
    listRateHistoryHandler,
    promoteScheduledSlabsIfDueBackend,
    resetRateDefaultsHandler,
    resolveActiveRateSlabBackend,
    resolveAndCalculateRateHandler,
    resetRateConfigStoreForTest,
    saveApprovedBaselineHandler,
    toggleRateSlabStatusHandler,
    updateRateSlabHandler,
  } = await import(/* @vite-ignore */ rateConfigBackendPath);
  const {
    createBusinessLoanGuardHandler,
    createGoldAppraisalGuardHandler,
  } = await import(/* @vite-ignore */ branchBackendPath);

  let passed = 0;

  const adminActor = { uid: 'ADM-1', role: 'admin', email: 'admin@glf.in', displayName: 'Aravindh Admin' };
  const hrActor = { uid: 'HR-1', role: 'hr_payroll_manager', email: 'hr@glf.in' };
  const bmActor = { uid: 'BM-1', role: 'branch_manager', branchId: 'BR-6805', email: 'bm@glf.in' };
  const cmActor = { uid: 'CM-1', role: 'credit_manager', branchId: 'BR-6805', email: 'cm@glf.in' };
  const croActor = { uid: 'CRO-1', role: 'collection_agent', branchId: 'BR-6805', email: 'cro@glf.in' };

  // ── TEST 1: Initial State Has Zero Invented Gold/Business Rates & Missing Slab Blocks Origination ──
  {
    storeMap.clear();
    resetRateConfigStoreForTest();

    assert.equal(getLoanRateSlabs('GOLD').length, 0, 'Gold Loan must not invent or auto-publish sample interest rates');
    assert.equal(getLoanRateSlabs('BUSINESS').length, 0, 'Business Loan must not invent or auto-publish sample interest rates');
    assert.equal(
      resolveActiveRateSlab({ product: 'GOLD', tenure: 12, tenureUnit: 'Months', principal: 50000, branchId: 'BR-01' }),
      null
    );

    // Backend rejects origination without matching active slab (422)
    const missingGoldRes = makeRes();
    createGoldAppraisalGuardHandler(
      { user: cmActor as any, body: { branchId: 'BR-6805', customerName: 'Test', sanctionedAmount: 50000, tenureMonths: 12 } } as any,
      missingGoldRes
    );
    assert.equal(missingGoldRes.statusCode, 422);
    assert.equal(missingGoldRes.body.error, NO_AUTHORIZED_SLAB_ERROR);

    const missingBizRes = makeRes();
    createBusinessLoanGuardHandler(
      { user: croActor as any, body: { branchId: 'BR-6805', customerName: 'Test', sanctionedAmount: 50000, collectionFrequency: 'Daily', tenureUnits: 100 } } as any,
      missingBizRes
    );
    assert.equal(missingBizRes.statusCode, 422);
    assert.equal(missingBizRes.body.error, NO_AUTHORIZED_SLAB_ERROR);
    passed += 1;
  }

  // ── TEST 2: Mandatory Backend & Frontend RBAC — Non-Admin Blocked Across All Rate & Fee Actions ──
  {
    const loanRoutesSrc = fs.readFileSync(
      path.resolve(__dirname, '../../backend/src/routes/loanRoutes.ts'),
      'utf8'
    );
    assert.ok(loanRoutesSrc.includes("router.post('/rate-config/slabs', requireAdminRole"));
    assert.ok(loanRoutesSrc.includes("router.put('/rate-config/slabs/:slabId', requireAdminRole"));
    assert.ok(loanRoutesSrc.includes("router.patch('/rate-config/slabs/:slabId/status', requireAdminRole"));
    assert.ok(loanRoutesSrc.includes("router.post('/rate-config/reset-defaults', requireAdminRole"));

    for (const unauthorized of [hrActor, bmActor, cmActor, croActor]) {
      // Create slab blocked
      const createRes = makeRes();
      createRateSlabHandler(
        {
          user: unauthorized as any,
          body: { product: 'GOLD', slabName: 'Hack', minTenure: 1, maxTenure: 12, annualInterestRate: 9 },
        } as any,
        createRes
      );
      assert.equal(createRes.statusCode, 403);

      // Update slab blocked
      const updateRes = makeRes();
      updateRateSlabHandler(
        { user: unauthorized as any, params: { slabId: 'any' }, body: { annualInterestRate: 5 } } as any,
        updateRes
      );
      assert.equal(updateRes.statusCode, 403);

      // Status toggle blocked
      const statusRes = makeRes();
      toggleRateSlabStatusHandler(
        { user: unauthorized as any, params: { slabId: 'any' }, body: { status: 'ACTIVE' } } as any,
        statusRes
      );
      assert.equal(statusRes.statusCode, 403);

      // Reset defaults blocked
      const resetRes = makeRes();
      resetRateDefaultsHandler(
        { user: unauthorized as any, body: { product: 'GROUP', confirmed: true } } as any,
        resetRes
      );
      assert.equal(resetRes.statusCode, 403);

      // Audit / History blocked
      const histRes = makeRes();
      listRateHistoryHandler({ user: unauthorized as any, query: {} } as any, histRes);
      assert.equal(histRes.statusCode, 403);

      const audRes = makeRes();
      listRateAuditLogsHandler({ user: unauthorized as any, query: {} } as any, audRes);
      assert.equal(audRes.statusCode, 403);

      // Client rate override rejected
      const overrideRes = makeRes();
      resolveAndCalculateRateHandler(
        { user: unauthorized as any, body: { product: 'GOLD', principal: 50000, tenure: 6, overrideInterestRate: 1 } } as any,
        overrideRes
      );
      assert.equal(overrideRes.statusCode, 403);

      // Frontend service guard blocks non-admin
      assert.throws(
        () => saveGroupLoanSlabs(DEFAULT_GROUP_LOAN_SLABS, unauthorized, 'Unauthorized attempt'),
        /403 Forbidden/
      );
    }
    passed += 1;
  }

  // ── TEST 3: Admin Gold Loan Slab Creation, Separate Appraiser/Processing Fees & Gold Market Rate Isolation ──
  {
    const goldSlab = saveOrPublishRateSlab({
      actor: adminActor,
      slabInput: {
        product: 'GOLD',
        slabName: 'Gold 1-12 Months Standard',
        minTenure: 1,
        maxTenure: 12,
        tenureUnit: 'Months',
        annualInterestRate: 14.5,
        interestMethod: 'REDUCING_BALANCE',
        feeCollectionMethod: 'DEDUCTED_FROM_DISBURSEMENT',
        branchScopeMode: 'ALL',
        branchIds: [],
        effectiveFromDate: '2026-01-01',
        status: 'ACTIVE',
        revisionReason: 'Admin approved Gold Loan schedule',
        appraiserCharge: { mode: 'FLAT', value: 500, minCharge: 250, maxCharge: 1000 },
        processingFee: { mode: 'PERCENTAGE', value: 1.0, minCharge: 300, maxCharge: 2500, taxPercent: 18 },
      },
    });

    const matchedGold = resolveActiveRateSlab({
      product: 'GOLD',
      tenure: 12,
      tenureUnit: 'Months',
      principal: 100000,
      branchId: 'BR-6805',
    });
    assert.ok(matchedGold && matchedGold.id === goldSlab.id);

    const calc = calculateLoanPricingFromSlab({
      slab: matchedGold,
      principal: 100000,
      tenure: 12,
      tenureUnit: 'Months',
    });
    assert.equal(calc.appraiserCharge, 500, 'Appraiser Charge kept separate from Processing Fee');
    assert.equal(calc.processingFee, 1000, '1% of ₹1,00,000 = ₹1,000');
    assert.equal(calc.applicableTaxes, 180, '18% GST on ₹1,000 processing fee = ₹180');
    assert.equal(calc.totalCharges, 1680);
    assert.equal(calc.netDisbursement, 98320, '₹1,00,000 - ₹1,680 = ₹98,320');
    assert.equal(calc.schedule.length, 12);

    // Syncing live 22K Gold Market Rate must NEVER alter configured Gold Loan interest rate slab
    goldLoanService.updateRateMaster(7450, 75, 'Admin', { autoUpdateDaily: false });
    const matchedAfterMarketSync = resolveActiveRateSlab({
      product: 'GOLD',
      tenure: 12,
      tenureUnit: 'Months',
      principal: 100000,
      branchId: 'BR-6805',
    });
    assert.equal(matchedAfterMarketSync?.annualInterestRate, 14.5, 'Market gold price sync must never overwrite loan interest rate');
    passed += 1;
  }

  // ── TEST 4: Business Loan Combined Processing & Documentation Fee + Separate Insurance + Daily Cycle != Daily Rate ──
  {
    const bizSlab = saveOrPublishRateSlab({
      actor: adminActor,
      slabInput: {
        product: 'BUSINESS',
        slabName: 'Business Daily 100 Days Scheme',
        minTenure: 50,
        maxTenure: 120,
        tenureUnit: 'Days',
        repaymentFrequency: 'Daily',
        minLoanAmount: 10000,
        maxLoanAmount: 500000,
        annualInterestRate: 24.0,
        interestMethod: 'FLAT',
        feeCollectionMethod: 'DEDUCTED_FROM_DISBURSEMENT',
        branchScopeMode: 'ALL',
        branchIds: [],
        effectiveFromDate: '2026-01-01',
        status: 'ACTIVE',
        revisionReason: 'Admin approved Business Daily schedule',
        businessCombinedFee: {
          mode: 'PERCENTAGE',
          value: 2.0,
          taxPercent: 0,
          internalProcessingSharePercent: 60,
          internalDocumentationSharePercent: 40,
        },
        businessInsurance: {
          arrangement: 'FIXED_PREMIUM',
          value: 800,
          insurerName: 'GLF Partner Insurance',
          policyReference: 'POL-BL-01',
          isMandatory: false,
          consentRequired: true,
        },
      },
    });

    const calcWithConsent = calculateLoanPricingFromSlab({
      slab: bizSlab,
      principal: 50000,
      tenure: 100,
      tenureUnit: 'Days',
      repaymentFrequency: 'Daily',
      insuranceConsentGiven: true,
    });
    // Annualized 24% p.a. over 100/365 year fraction = 3287.67 INR interest (NEVER 24% per day!)
    assert.ok(calcWithConsent.estimatedInterestAmount > 3280 && calcWithConsent.estimatedInterestAmount < 3300);
    assert.equal(calcWithConsent.processingAndDocFee, 1000, '2% combined Processing & Documentation Fee on ₹50,000 = ₹1,000');
    assert.equal(calcWithConsent.processingSplitInternal, 600);
    assert.equal(calcWithConsent.documentationSplitInternal, 400);
    assert.equal(calcWithConsent.insuranceCharge, 800, 'Separate Insurance Charge = ₹800');
    assert.equal(calcWithConsent.totalCharges, 1800, 'No double-counting across internal ledger split');
    assert.equal(calcWithConsent.netDisbursement, 48200);

    // Without optional consent, optional insurance charge is ₹0
    const calcNoConsent = calculateLoanPricingFromSlab({
      slab: bizSlab,
      principal: 50000,
      tenure: 100,
      tenureUnit: 'Days',
      repaymentFrequency: 'Daily',
      insuranceConsentGiven: false,
    });
    assert.equal(calcNoConsent.insuranceCharge, 0);
    assert.equal(calcNoConsent.totalCharges, 1000);
    passed += 1;
  }

  // ── TEST 5: Overlap Rejection, Branch Precedence, Versioning + Historical Preservation, Scheduled Activation, Backend Enforcement ──
  {
    // Overlap rejection in frontend service
    assert.throws(
      () =>
        saveOrPublishRateSlab({
          actor: adminActor,
          slabInput: {
            product: 'GOLD',
            slabName: 'Ambiguous Gold Overlap',
            minTenure: 6,
            maxTenure: 18,
            tenureUnit: 'Months',
            annualInterestRate: 13,
            interestMethod: 'FLAT',
            feeCollectionMethod: 'DEDUCTED_FROM_DISBURSEMENT',
            branchScopeMode: 'ALL',
            branchIds: [],
            effectiveFromDate: '2026-01-01',
            status: 'ACTIVE',
            revisionReason: 'Should reject overlap',
          },
        }),
      /Ambiguous overlap/i
    );

    // Branch-specific override takes precedence for BR-6805 without affecting BR-04
    const gobiOverride = saveOrPublishRateSlab({
      actor: adminActor,
      slabInput: {
        product: 'GOLD',
        slabName: 'Gobi Branch Festive Gold Rate',
        minTenure: 1,
        maxTenure: 12,
        tenureUnit: 'Months',
        annualInterestRate: 11.5,
        interestMethod: 'REDUCING_BALANCE',
        feeCollectionMethod: 'COLLECTED_SEPARATELY',
        branchScopeMode: 'SPECIFIC',
        branchIds: ['BR-6805'],
        effectiveFromDate: '2026-01-01',
        status: 'ACTIVE',
        revisionReason: 'Gobi branch promotional scheme',
        appraiserCharge: { mode: 'NO_CHARGE', value: 0 },
        processingFee: { mode: 'FLAT', value: 250, taxPercent: 0 },
      },
    });
    assert.equal(
      resolveActiveRateSlab({ product: 'GOLD', tenure: 6, tenureUnit: 'Months', principal: 50000, branchId: 'BR-6805' })?.id,
      gobiOverride.id
    );
    assert.equal(
      resolveActiveRateSlab({ product: 'GOLD', tenure: 6, tenureUnit: 'Months', principal: 50000, branchId: 'BR-04' })?.annualInterestRate,
      14.5
    );

    // Create historical Gold loan at 11.5%, then Admin revises rate to 15.0%; existing loan keeps 11.5%
    const historicalLoan = goldLoanService.createGoldLoan({
      branchId: 'BR-6805',
      branchName: 'GOBI MAIN BRANCH',
      customerName: 'Kaviyarasan',
      customerMobile: '9876543210',
      nomineeName: 'Selvi',
      items: [{ id: 'I-1', ornamentType: 'Chain', quantity: 1, grossWeightGrams: 10, stoneDeductionGrams: 0, netWeightGrams: 10, caratPurity: '22K', ratePerGram: 7000, eligibleMarketValue: 70000 }],
      sanctionedLoanAmount: 50000,
      interestRateAnnual: 11.5,
      appraiserFeeAmount: 0,
      processingFeeAmount: 250,
      rateSlabId: gobiOverride.id,
      rateSlabVersion: gobiOverride.version,
    });

    const revisedOverride = saveOrPublishRateSlab({
      actor: adminActor,
      isRevisionOfSlabId: gobiOverride.id,
      slabInput: {
        ...gobiOverride,
        annualInterestRate: 15.0,
        revisionReason: 'Cost of funds adjustment',
        status: 'ACTIVE',
      },
    });
    assert.equal(revisedOverride.version, 2);
    const preservedLoan = goldLoanService.getLoans().find((l) => l.id === historicalLoan.id);
    assert.equal(preservedLoan?.interestRateAnnual, 11.5, 'Existing loan rate must remain untouched after Admin revises slab');

    // Scheduled future activation stays SCHEDULED until server/IST date reaches effective date
    const futureSlab = saveOrPublishRateSlab({
      actor: adminActor,
      slabInput: {
        product: 'BUSINESS',
        slabName: 'Weekly Future Scheme',
        minTenure: 12,
        maxTenure: 52,
        tenureUnit: 'Weeks',
        repaymentFrequency: 'Weekly',
        annualInterestRate: 21,
        interestMethod: 'FLAT',
        feeCollectionMethod: 'DEDUCTED_FROM_DISBURSEMENT',
        branchScopeMode: 'ALL',
        branchIds: [],
        effectiveFromDate: '2099-01-01',
        status: 'ACTIVE',
        revisionReason: 'Scheduled future revision',
      },
    });
    assert.equal(futureSlab.status, 'SCHEDULED');

    // Archive instead of delete preserves history
    changeLoanRateSlabStatus({
      slabId: gobiOverride.id,
      status: 'ARCHIVED',
      revisionReason: 'Superseding v1 archived safely',
      actor: adminActor,
    });
    assert.ok(getRateRevisionHistory().length >= 3);
    assert.ok(getRateConfigAuditLogs().some((l) => l.action === 'REJECTED_UNAUTHORIZED_ACCESS'));

    // Approved Baseline save & restore
    assert.throws(
      () => restoreApprovedBaselineForProduct({ product: 'BUSINESS', effectiveFromDate: '2026-12-26', revisionReason: 'Test', actor: adminActor }),
      /No explicitly Admin-approved baseline/i
    );
    saveApprovedBaselineForProduct('GOLD', adminActor);
    const restored = restoreApprovedBaselineForProduct({
      product: 'GOLD',
      effectiveFromDate: '2026-12-26',
      revisionReason: 'Confirmed baseline restore',
      actor: adminActor,
    });
    assert.ok(restored.length >= 1);

    // Backend API complete flow: Admin creates slab -> resolves & calculates on backend -> rejects tampered rate -> rejects non-admin reset
    const backendCreateRes = makeRes();
    createRateSlabHandler(
      {
        user: adminActor as any,
        body: {
          product: 'GOLD',
          slabName: 'Backend Verified Gold Slab',
          minTenure: 1,
          maxTenure: 12,
          tenureUnit: 'Months',
          annualInterestRate: 13.25,
          interestMethod: 'REDUCING_BALANCE',
          feeCollectionMethod: 'DEDUCTED_FROM_DISBURSEMENT',
          branchScopeMode: 'ALL',
          effectiveFromDate: '2026-01-01',
          status: 'ACTIVE',
          appraiserCharge: { mode: 'FLAT', value: 400 },
          processingFee: { mode: 'PERCENTAGE', value: 1.5, taxPercent: 18 },
        },
      } as any,
      backendCreateRes
    );
    assert.equal(backendCreateRes.statusCode, 201);

    const resolveOk = makeRes();
    resolveAndCalculateRateHandler(
      { user: cmActor as any, body: { product: 'GOLD', principal: 100000, tenure: 12, tenureUnit: 'Months', branchId: 'BR-6805' } } as any,
      resolveOk
    );
    assert.equal(resolveOk.statusCode, 200);
    assert.equal(resolveOk.body.calculation.appraiserCharge, 400);
    assert.equal(resolveOk.body.calculation.processingFee, 1500);
    assert.equal(resolveOk.body.calculation.applicableTaxes, 270);

    // Tampered interest rate sent directly to createGoldAppraisalGuardHandler is rejected (403)
    const tamperedGoldCreate = makeRes();
    createGoldAppraisalGuardHandler(
      {
        user: cmActor as any,
        body: { branchId: 'BR-6805', customerName: 'Tamper', sanctionedAmount: 50000, tenureMonths: 12, interestRateAnnual: 5.0 },
      } as any,
      tamperedGoldCreate
    );
    assert.equal(tamperedGoldCreate.statusCode, 403);

    // Legitimate Gold loan submission with matching server rate succeeds & marks baseline saved
    const okGoldCreate = makeRes();
    createGoldAppraisalGuardHandler(
      {
        user: cmActor as any,
        body: { branchId: 'BR-6805', customerName: 'Legit Borrower', sanctionedAmount: 50000, tenureMonths: 12, interestRateAnnual: 13.25 },
      } as any,
      okGoldCreate
    );
    assert.equal(okGoldCreate.statusCode, 201);
    assert.equal(okGoldCreate.body.pricing.annualInterestRate, 13.25);

    const saveBaseRes = makeRes();
    saveApprovedBaselineHandler({ user: adminActor as any, body: { product: 'GOLD' } } as any, saveBaseRes);
    assert.equal(saveBaseRes.statusCode, 200);

    const resetBaseRes = makeRes();
    resetRateDefaultsHandler(
      { user: adminActor as any, body: { product: 'GOLD', confirmed: true, revisionReason: 'Backend baseline test' } } as any,
      resetBaseRes
    );
    assert.equal(resetBaseRes.statusCode, 200);

    // Backend scheduled slab future promotion check
    const schedBackend = makeRes();
    createRateSlabHandler(
      {
        user: adminActor as any,
        body: {
          product: 'BUSINESS',
          slabName: 'Future Backend Weekly',
          minTenure: 12,
          maxTenure: 52,
          tenureUnit: 'Weeks',
          repaymentFrequency: 'Weekly',
          annualInterestRate: 19.5,
          effectiveFromDate: '2099-05-01',
          status: 'ACTIVE',
        },
      } as any,
      schedBackend
    );
    assert.equal(schedBackend.body.slab.status, 'SCHEDULED');
    assert.equal(
      resolveActiveRateSlabBackend({ product: 'BUSINESS', tenure: 20, tenureUnit: 'Weeks', repaymentFrequency: 'Weekly' }),
      null
    );
    promoteScheduledSlabsIfDueBackend('2099-05-01');
    assert.equal(
      getRateSlabsSnapshotBackend('BUSINESS').find((s: any) => s.id === schedBackend.body.slab.id)?.status,
      'ACTIVE'
    );
    passed += 1;
  }

  // ── TEST 6: UI Sidebar, AppRouter Admin Locks & Component Integration Checks ──
  {
    const sidebarSrc = fs.readFileSync(path.resolve(__dirname, '../src/components/layout/Sidebar.tsx'), 'utf8');
    for (const label of [
      'Loan Interest & Fee Settings',
      'Group Loan Interest & Fees',
      'Gold Loan Interest & Fees',
      'Business Loan Interest & Fees',
      'Rate Revision History',
      'Loan Configuration Audit Logs',
    ]) {
      assert.ok(sidebarSrc.includes(label), `Sidebar must include "${label}"`);
    }

    const routerSrc = fs.readFileSync(path.resolve(__dirname, '../src/routes/AppRouter.tsx'), 'utf8');
    assert.ok(routerSrc.includes("path: '/admin/loans/gold-rate-slabs'"));
    assert.ok(routerSrc.includes("path: '/admin/loans/business-rate-slabs'"));
    assert.ok(routerSrc.includes("path: '/admin/loans/rate-history'"));
    assert.ok(routerSrc.includes("path: '/admin/loans/rate-audit-logs'"));
    assert.ok(!routerSrc.includes("allowedRoles={['admin', 'branch_manager', 'credit_manager', 'area_manager']}"), 'Rate slabs route must be strictly Admin-only');

    const groupPageSrc = fs.readFileSync(path.resolve(__dirname, '../src/modules/admin/GroupLoanRateSlabsPage.tsx'), 'utf8');
    assert.ok(
      groupPageSrc.includes(
        'Only authorized Admin users can configure or modify interest rates and loan charges. Applicable rates and fees are automatically applied during loan registration.'
      ),
      'Group Loan page must display exact Admin-only authority notice'
    );

    const goldModalSrc = fs.readFileSync(
      path.resolve(__dirname, '../src/modules/loans/gold/components/GoldLoanAppraisalModal.tsx'),
      'utf8'
    );
    assert.ok(goldModalSrc.includes('NO_AUTHORIZED_SLAB_ERROR') && goldModalSrc.includes('Processing Fee'));

    const bizModalSrc = fs.readFileSync(
      path.resolve(__dirname, '../src/modules/loans/business/components/BusinessLoanApplicationModal.tsx'),
      'utf8'
    );
    assert.ok(bizModalSrc.includes('Processing &amp; Documentation Fee') && bizModalSrc.includes('Insurance Charge'));
    passed += 1;
  }

  console.log(`✅ All ${passed} Admin Loan Rate Config & Security Test Suites PASSED!`);
  process.exit(0);
}

main().catch((err) => {
  console.error('❌ Loan Rate Config test suite failed:', err);
  process.exit(1);
});
