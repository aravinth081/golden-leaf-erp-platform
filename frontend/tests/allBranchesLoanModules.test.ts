// ──────────────────────────────────────────────────
// Test Suite: All Branches Selection Across Gold, Business, Group Loans & Backend Guards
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
(globalThis as any).window = {
  localStorage: localMock,
  sessionStorage: sessionMock,
  dispatchEvent: () => true,
  addEventListener: () => {},
  removeEventListener: () => {},
  location: { pathname: '/', search: '', hash: '' },
};

async function main() {
  const { useAuthStore } = await import('../src/store/authStore');
  const { useUIStore } = await import('../src/store/uiStore');
  const { getStoredBranches } = await import('../src/services/branchService');
  const { creditManagerService } = await import('../src/services/creditManagerService');
  const { goldLoanService } = await import('../src/services/goldLoanService');
  const { businessLoanService } = await import('../src/services/businessLoanService');
  const {
    computeBranchPendingCounts,
    formatBranchLabel,
    getAuthorizedBranchesForUser,
    isAllBranchesValue,
    resolveBranchViewMode,
    resolveEffectiveBranchId,
    resolvePhysicalOperatingBranchId,
  } = await import('../src/utils/branchScope');
  const backendControllerPath = '../../backend/src/controllers/loanBranchController';
  const {
    canAccessAllBranchesBackend,
    resolveBackendBranchScope,
    validatePhysicalOperatingBranchForMutation,
  } = await import(/* @vite-ignore */ backendControllerPath);

  let passed = 0;
  const branches = getStoredBranches();
  assert.ok(branches.length >= 2, 'Expected dynamic branches in branchService');
  const gobiBranch = branches.find((b) => b.id === 'BR-6805') || branches[1];
  const karurBranch =
    branches.find((b) => b.code === 'GL-BR-004') ||
    branches.find((b) => b.id !== gobiBranch.id)!;
  assert.notEqual(gobiBranch.id, karurBranch.id, 'Test fixture must use two distinct physical branches');

  // Test 1: Multi-branch roles default & preserve 'all' without reverting to home branch; BM stays locked
  {
    const hrUser: any = {
      uid: 'hr-all-1',
      employeeId: 'EMP-HR-01',
      email: 'hr@goldenleaf.in',
      displayName: 'HR Officer',
      customClaims: {
        role: 'hr_payroll_manager',
        branchId: gobiBranch.id,
        branchName: gobiBranch.name,
        companyId: 'default',
      },
    };
    useAuthStore.getState().setUser(hrUser);
    assert.equal(useUIStore.getState().selectedBranchId, 'all', 'HR should default to All Branches view');
    assert.equal(resolveEffectiveBranchId(useUIStore.getState().selectedBranchId, hrUser, branches), 'all');
    assert.equal(resolveBranchViewMode('all', hrUser), 'ALL');
    assert.equal(
      resolvePhysicalOperatingBranchId('all', hrUser, branches),
      '',
      'All Branches must never double as a physical operating branchId for transactions'
    );

    // CM switching to 'all' retains 'all' and preserves homeBranchId
    const cmUser: any = {
      uid: 'cm-all-1',
      employeeId: 'EMP-CM-01',
      email: 'cm@goldenleaf.in',
      displayName: 'Credit Mgr',
      customClaims: {
        role: 'credit_manager',
        branchId: gobiBranch.id,
        branchName: gobiBranch.name,
        companyId: 'default',
      },
    };
    useAuthStore.getState().setUser(cmUser);
    const switched = useAuthStore.getState().switchActiveBranch('all');
    assert.ok(switched && switched.branchId === 'all', 'CM switchActiveBranch("all") must succeed');
    assert.equal(useUIStore.getState().selectedBranchId, 'all');
    assert.equal(useAuthStore.getState().user?.customClaims?.homeBranchId, gobiBranch.id);

    // BM must remain strictly locked to assigned physical branch
    const bmUser: any = {
      uid: 'bm-lock-1',
      employeeId: 'EMP-BM-01',
      email: 'bm@goldenleaf.in',
      displayName: 'Gobi BM',
      customClaims: {
        role: 'branch_manager',
        branchId: gobiBranch.id,
        branchName: gobiBranch.name,
        homeBranchId: gobiBranch.id,
        homeBranchName: gobiBranch.name,
        companyId: 'default',
      },
    };
    useAuthStore.getState().setUser(bmUser);
    useUIStore.getState().setSelectedBranchId('all');
    assert.equal(useUIStore.getState().selectedBranchId, gobiBranch.id);
    assert.equal(resolveBranchViewMode('all', bmUser), 'SINGLE');
    assert.equal(getAuthorizedBranchesForUser(bmUser, branches).length, 1);
    assert.equal(resolvePhysicalOperatingBranchId('all', bmUser, branches), gobiBranch.id);
    passed++;
  }

  // Test 2: Module-isolated pending counts (Group pending does NOT pollute Gold or Business counts)
  {
    const goldBeforeGroupAdd = computeBranchPendingCounts('gold', branches).byBranchId.get(gobiBranch.id) || 0;
    const bizBeforeGroupAdd = computeBranchPendingCounts('business', branches).byBranchId.get(gobiBranch.id) || 0;
    const groupBeforeAdd = computeBranchPendingCounts('group', branches).byBranchId.get(gobiBranch.id) || 0;

    creditManagerService.addApplicant({
      customerId: 'CUST-GRP-901',
      customerName: 'Kavitha Group',
      fatherOrSpouseName: 'Selvam',
      phone: '9876543210',
      address: 'Gobi',
      city: 'Gobichettipalayam',
      branchId: gobiBranch.id,
      centerName: 'Center 1',
      groupName: 'Group A',
      occupation: 'Tailor',
      monthlyIncome: 25000,
      monthlyExpenses: 8000,
      existingLoans: 0,
      existingMonthlyEmi: 0,
      creditScore: 760,
      riskTier: 'Low Risk (Prime)',
      loanAmount: 25000,
      loanProduct: 'Weekly Group Loan',
      tenorWeeks: 25,
      proposedEmi: 1250,
      loanPurpose: 'Tailoring',
    });

    const groupAfterAdd = computeBranchPendingCounts('group', branches).byBranchId.get(gobiBranch.id) || 0;
    const goldAfterGroupAdd = computeBranchPendingCounts('gold', branches).byBranchId.get(gobiBranch.id) || 0;
    const bizAfterGroupAdd = computeBranchPendingCounts('business', branches).byBranchId.get(gobiBranch.id) || 0;

    assert.equal(groupAfterAdd, groupBeforeAdd + 1, 'Group count increments by 1 for Gobi group applicant');
    assert.equal(goldAfterGroupAdd, goldBeforeGroupAdd, 'Gold count at Gobi must NOT borrow Group pending count');
    assert.equal(bizAfterGroupAdd, bizBeforeGroupAdd, 'Business count at Gobi must NOT borrow Group pending count');

    const goldKarurBefore = computeBranchPendingCounts('gold', branches).byBranchId.get(karurBranch.id) || 0;
    const bizKarurBefore = computeBranchPendingCounts('business', branches).byBranchId.get(karurBranch.id) || 0;

    goldLoanService.createGoldLoan({
      branchId: karurBranch.id,
      branchName: karurBranch.name,
      customerName: 'Suresh Gold',
      customerMobile: '9876500001',
      nomineeName: 'Lakshmi',
      items: [
        {
          id: 'ITM-1',
          ornamentType: 'Chain',
          quantity: 1,
          grossWeightGrams: 12,
          stoneDeductionGrams: 0.5,
          netWeightGrams: 11.5,
          caratPurity: '22K',
          ratePerGram: 6000,
          eligibleMarketValue: 69000,
        },
      ],
      sanctionedLoanAmount: 45000,
      status: 'APPRAISED_AWAITING_VAULT',
    });

    const goldKarurAfter = computeBranchPendingCounts('gold', branches).byBranchId.get(karurBranch.id) || 0;
    const bizKarurAfter = computeBranchPendingCounts('business', branches).byBranchId.get(karurBranch.id) || 0;

    assert.equal(goldKarurAfter, goldKarurBefore + 1, 'Gold count accurately tracks new Karur pending gold loan');
    assert.equal(bizKarurAfter, bizKarurBefore, 'Business count at Karur must NOT borrow Gold count');
    passed++;
  }

  // Test 3: Consolidated All Branches search & physical branch label formatting + mutation guards against 'all'
  {
    const gobiGold = goldLoanService.createGoldLoan({
      branchId: gobiBranch.id,
      branchName: gobiBranch.name,
      customerName: 'Saranya Gold',
      customerMobile: '9884012345',
      nomineeName: 'Murugan',
      items: [
        {
          id: 'ITM-2',
          ornamentType: 'Bangles',
          quantity: 2,
          grossWeightGrams: 20,
          stoneDeductionGrams: 1,
          netWeightGrams: 19,
          caratPurity: '22K',
          ratePerGram: 6000,
          eligibleMarketValue: 114000,
        },
      ],
      sanctionedLoanAmount: 75000,
      status: 'ACTIVE_IN_VAULT',
    });

    const allScopeResults = goldLoanService.searchLoans('', 'all');
    assert.ok(allScopeResults.some((l) => l.branchId === gobiBranch.id));
    assert.ok(allScopeResults.some((l) => l.branchId === karurBranch.id));

    const branchSearchHit = goldLoanService.searchLoans(karurBranch.code || karurBranch.name, 'all');
    assert.ok(branchSearchHit.some((l) => l.branchId === karurBranch.id));
    assert.ok(!branchSearchHit.some((l) => l.id === gobiGold.id));

    const badge = formatBranchLabel(gobiBranch.id, gobiBranch.name, branches);
    assert.equal(badge.name, gobiBranch.name);
    assert.ok(badge.display.includes(gobiBranch.code), 'Consolidated row badge includes branch code');

    assert.throws(
      () => goldLoanService.createGoldLoan({ branchId: 'all', customerName: 'Bad' }),
      /physical operating branchId/i
    );
    assert.throws(
      () => businessLoanService.createApplication({ branchId: 'all', customerName: 'Bad' }),
      /physical operating branchId/i
    );
    assert.equal(isAllBranchesValue('ALL'), true);
    passed++;
  }

  // Test 4: Backend Multi-Branch Scope & Mutation Enforcement
  {
    assert.equal(canAccessAllBranchesBackend('hr_payroll_manager'), true);
    assert.equal(canAccessAllBranchesBackend('credit_manager'), true);
    assert.equal(canAccessAllBranchesBackend('admin'), true);
    assert.equal(canAccessAllBranchesBackend('branch_manager'), false);

    const hrScopeAll = resolveBackendBranchScope(
      { uid: 'u-hr', email: 'hr@glf.in', role: 'hr_payroll_manager', branchId: 'BR-6805' },
      'all'
    );
    assert.equal(hrScopeAll.allowed, true);
    if (hrScopeAll.allowed) {
      assert.equal(hrScopeAll.viewMode, 'ALL');
      assert.ok(hrScopeAll.branchIds.length >= 4);
    }

    const bmAllBlocked = resolveBackendBranchScope(
      { uid: 'u-bm', email: 'bm@glf.in', role: 'branch_manager', branchId: 'BR-6805' },
      'all'
    );
    assert.equal(bmAllBlocked.allowed, false);
    if (!bmAllBlocked.allowed) {
      assert.equal(bmAllBlocked.status, 403);
    }

    const bmCrossBlocked = resolveBackendBranchScope(
      { uid: 'u-bm', email: 'bm@glf.in', role: 'branch_manager', branchId: 'BR-6805' },
      'BR-04'
    );
    assert.equal(bmCrossBlocked.allowed, false);
    if (!bmCrossBlocked.allowed) {
      assert.equal(bmCrossBlocked.status, 403);
    }

    const allMutationBlocked = validatePhysicalOperatingBranchForMutation(
      { uid: 'u-cm', email: 'cm@glf.in', role: 'credit_manager', branchId: 'BR-6805' },
      'all'
    );
    assert.equal(allMutationBlocked.ok, false);
    if (!allMutationBlocked.ok) {
      assert.equal(allMutationBlocked.status, 400);
    }

    const validMutation = validatePhysicalOperatingBranchForMutation(
      { uid: 'u-cm', email: 'cm@glf.in', role: 'credit_manager', branchId: 'BR-6805' },
      'BR-04'
    );
    assert.equal(validMutation.ok, true);
    passed++;
  }

  // Test 5: Source verification that all key UI components wire BranchSwitchPill + All Branches guards
  {
    const requiredChecks: Array<[string, string[]]> = [
      ['../src/components/layout/BranchSwitchPill.tsx', ['computeBranchPendingCounts', 'showAllOption']],
      ['../src/modules/loans/gold/GoldLoanPage.tsx', ['pendingSource="gold"', 'isAllBranchSelectPromptOpen', 'adminShowAllGoldLoans', 'goldViewScope']],
      ['../src/modules/loans/gold/components/GoldLoanAppraisalModal.tsx', ['initialBranchId', 'Operating Branch Required']],
      ['../src/modules/loans/business/BusinessLoanPage.tsx', ['pendingSource="business"', 'resolveEffectiveBranchId']],
      ['../src/modules/loans/business/components/BusinessLoanApplicationModal.tsx', ['operatingBranchId', 'Operating Branch Required']],
      ['../src/modules/loans/group/GroupLoanWorkspacePage.tsx', ['pendingSource="group"', 'resolveEffectiveBranchId']],
      ['../src/modules/customer/components/GroupEnrollmentHub.tsx', ['newGroupBranchId', 'Physical Operating Branch']],
    ];

    for (const [rel, tokens] of requiredChecks) {
      const content = fs.readFileSync(path.resolve(__dirname, rel), 'utf8');
      for (const token of tokens) {
        assert.ok(content.includes(token), `Expected ${rel} to include "${token}"`);
      }
    }
    passed++;
  }

  console.log(`ALL ${passed} ALL-BRANCHES LOAN MODULE TESTS PASSED`);
  process.exit(0);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
