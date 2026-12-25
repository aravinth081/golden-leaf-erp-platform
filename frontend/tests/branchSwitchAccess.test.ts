// Unit tests for Branch Manager & Credit Manager All-Branch Switch Access

import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { canSwitchAllBranches, type AuthUser } from '../src/types';
import { useAuthStore } from '../src/store/authStore';
import { useUIStore } from '../src/store/uiStore';
import { getStoredBranches } from '../src/services/branchService';
import { matchBranchId } from '../src/services/creditManagerService';

function installMockStorage(): void {
  const mkStore = () => {
    const m = new Map<string, string>();
    return {
      getItem: (k: string) => (m.has(k) ? m.get(k)! : null),
      setItem: (k: string, v: string) => {
        m.set(k, String(v));
      },
      removeItem: (k: string) => {
        m.delete(k);
      },
      clear: () => m.clear(),
    };
  };
  (globalThis as any).localStorage = mkStore();
  (globalThis as any).sessionStorage = mkStore();
}

function runTests(): void {
  installMockStorage();
  let passed = 0;

  // Test 1: Role helper grants all-branch switching to Admin, Area Mgr, HR & CM, while keeping BM and field officers branch-scoped
  {
    assert.equal(canSwitchAllBranches('branch_manager'), false);
    assert.equal(canSwitchAllBranches('credit_manager'), true);
    assert.equal(canSwitchAllBranches('admin'), true);
    assert.equal(canSwitchAllBranches('area_manager'), true);
    assert.equal(canSwitchAllBranches('hr_payroll_manager'), true);
    assert.equal(canSwitchAllBranches('collection_agent'), false);
    assert.equal(canSwitchAllBranches('recovery_officer'), false);
    passed++;
  }

  // Test 2: Branch Manager remains strictly locked to assigned branch (cannot switch branches)
  {
    const branches = getStoredBranches();
    assert.ok(branches.length >= 2, 'Expected at least 2 branches in system');
    const firstBranch = branches[0];
    const secondBranch = branches[1];

    const bmUser: AuthUser = {
      uid: 'bm-uid-1',
      employeeId: 'EMP-BM-01',
      email: 'bm@goldenleaf.in',
      displayName: 'Loki',
      photoURL: null,
      phoneNumber: null,
      emailVerified: true,
      customClaims: {
        role: 'branch_manager',
        branchId: firstBranch.id,
        branchName: firstBranch.name,
        companyId: 'default',
      },
    };

    useAuthStore.getState().setUser(bmUser);
    assert.equal(useAuthStore.getState().getBranchId(), firstBranch.id);

    const blocked = useAuthStore.getState().switchActiveBranch(secondBranch.id, secondBranch.name);
    assert.equal(blocked, null, 'Branch Manager switchActiveBranch must be blocked');
    assert.equal(useAuthStore.getState().user?.customClaims?.branchId, firstBranch.id);
    assert.equal(useAuthStore.getState().user?.customClaims?.branchName, firstBranch.name);
    assert.equal(useUIStore.getState().selectedBranchId, firstBranch.id);
    passed++;
  }

  // Test 3: Credit Manager follows the exact same multi-branch switching capability
  {
    const branches = getStoredBranches();
    const firstBranch = branches[0];
    const thirdBranch = branches[2] || branches[1];

    const cmUser: AuthUser = {
      uid: 'cm-uid-1',
      employeeId: 'EMP-CM-01',
      email: 'cm@goldenleaf.in',
      displayName: 'Arun CM',
      photoURL: null,
      phoneNumber: null,
      emailVerified: true,
      customClaims: {
        role: 'credit_manager',
        branchId: firstBranch.id,
        branchName: firstBranch.name,
        companyId: 'default',
      },
    };

    useAuthStore.getState().setUser(cmUser);
    const switched = useAuthStore.getState().switchActiveBranch(thirdBranch.id);
    assert.ok(switched, 'Credit Manager switchActiveBranch must succeed');
    assert.equal(switched.branchId, thirdBranch.id);
    assert.equal(useAuthStore.getState().user?.customClaims?.homeBranchId, firstBranch.id);
    assert.equal(useAuthStore.getState().getBranchId(), thirdBranch.id);
    assert.equal(useUIStore.getState().selectedBranchId, thirdBranch.id);
    passed++;
  }

  // Test 4: Single-branch CRO cannot bypass branch scoping via switchActiveBranch
  {
    const branches = getStoredBranches();
    const croUser: AuthUser = {
      uid: 'cro-uid-1',
      employeeId: 'EMP-CRO-01',
      email: 'cro@goldenleaf.in',
      displayName: 'Field CRO',
      photoURL: null,
      phoneNumber: null,
      emailVerified: true,
      customClaims: {
        role: 'collection_agent',
        branchId: branches[0].id,
        branchName: branches[0].name,
        companyId: 'default',
      },
    };

    useAuthStore.getState().setUser(croUser);
    const blocked = useAuthStore.getState().switchActiveBranch(branches[1].id);
    assert.equal(blocked, null, 'CRO must remain locked to single branch');
    assert.equal(useAuthStore.getState().user?.customClaims?.branchId, branches[0].id);
    passed++;
  }

  // Test 5: Branch filtering matches canonical IDs & codes cleanly
  {
    assert.equal(matchBranchId('BR-01', 'GL-BR-001'), true);
    assert.equal(matchBranchId('BR-02', 'GL-BR-002'), true);
    assert.equal(matchBranchId('BR-01', 'BR-02'), false);
    passed++;
  }

  // Test 6: Verify TopBar, Dashboards, Credit Verification, Loans & Reports all wire canSwitchAllBranches / BranchSwitchPill
  {
    const filesToCheck = [
      '../src/components/layout/TopBar.tsx',
      '../src/modules/dashboard/BranchDashboard.tsx',
      '../src/modules/approval/ApprovalQueuePage.tsx',
      '../src/modules/collection/DailyClosingPage.tsx',
      '../src/modules/collection/DemandCollectionPage.tsx',
      '../src/modules/reports/ReportsPage.tsx',
      '../src/modules/reports/ReportViewPage.tsx',
    ];
    for (const rel of filesToCheck) {
      const content = fs.readFileSync(path.resolve(__dirname, rel), 'utf8');
      assert.ok(
        content.includes('canSwitchAllBranches'),
        `${rel} must check canSwitchAllBranches instead of isAdmin-only`
      );
    }

    const creditAndLoanFiles = [
      '../src/modules/dashboard/CreditDashboard.tsx',
      '../src/modules/approval/CreditVerificationPage.tsx',
      '../src/modules/loans/business/BusinessLoanPage.tsx',
      '../src/modules/loans/gold/GoldLoanPage.tsx',
    ];
    for (const rel of creditAndLoanFiles) {
      const content = fs.readFileSync(path.resolve(__dirname, rel), 'utf8');
      assert.ok(
        content.includes('BranchSwitchPill') && content.includes('matchBranchId'),
        `${rel} must embed BranchSwitchPill and filter data via matchBranchId`
      );
    }
    passed++;
  }

  // Test 7: Branch Manager cannot tamper selectedBranchId via UI store state or bypass assigned branch on logout/login
  {
    const branches = getStoredBranches();
    const firstBranch = branches[0];
    const secondBranch = branches[1];

    const bmUser: AuthUser = {
      uid: 'bm-uid-tamper',
      employeeId: 'EMP-BM-02',
      email: 'karur.bm@goldenleaf.in',
      displayName: 'Karur BM',
      photoURL: null,
      phoneNumber: null,
      emailVerified: true,
      customClaims: {
        role: 'branch_manager',
        branchId: firstBranch.id,
        branchName: firstBranch.name,
        homeBranchId: firstBranch.id,
        homeBranchName: firstBranch.name,
        companyId: 'default',
      },
    };

    useAuthStore.getState().setUser(bmUser);
    useUIStore.getState().setSelectedBranchId(secondBranch.id);
    assert.equal(
      useUIStore.getState().selectedBranchId,
      firstBranch.id,
      'Branch Manager UI store selectedBranchId must reject switching to another branch'
    );
    useUIStore.getState().setSelectedBranchId('all');
    assert.equal(
      useUIStore.getState().selectedBranchId,
      firstBranch.id,
      'Branch Manager UI store selectedBranchId must reject "all"'
    );
    assert.equal(useAuthStore.getState().getBranchId(), firstBranch.id);

    useAuthStore.getState().logout();
    assert.equal(useUIStore.getState().selectedBranchId, null);
    passed++;
  }

  // Test 8: Verify BM-accessible modules remove other-branch selectors/leaks and display assigned branch + username safely
  {
    const eodContent = fs.readFileSync(
      path.resolve(__dirname, '../src/modules/collection/BranchManagerEODRegister.tsx'),
      'utf8'
    );
    assert.ok(
      eodContent.includes('hasBranchSwitchAccess ?') && eodContent.includes('assignedBranchId'),
      'BranchManagerEODRegister must gate Archive branch dropdown behind hasBranchSwitchAccess and lock assignedBranchId'
    );

    const sanctionContent = fs.readFileSync(
      path.resolve(__dirname, '../src/modules/loan/SanctionLetterPage.tsx'),
      'utf8'
    );
    assert.ok(
      sanctionContent.includes('isBranchManager') && sanctionContent.includes('lockedBranchId'),
      'SanctionLetterPage must scope applicants & hide all-branch selector for Branch Manager'
    );

    const resetPwdContent = fs.readFileSync(
      path.resolve(__dirname, '../src/modules/employee/ResetPasswordPage.tsx'),
      'utf8'
    );
    assert.ok(
      resetPwdContent.includes('isBranchManager') && resetPwdContent.includes('matchedBmBranch'),
      'ResetPasswordPage must scope employee directory strictly to BM assigned branch'
    );

    const branchDashContent = fs.readFileSync(
      path.resolve(__dirname, '../src/modules/dashboard/BranchDashboard.tsx'),
      'utf8'
    );
    assert.ok(
      branchDashContent.includes('if (isBranchScoped) return;') &&
        branchDashContent.includes('Assigned Branch:') &&
        branchDashContent.includes('Assigned Username:'),
      'BranchDashboard must block branch change and display Assigned Branch + Assigned Username when branch-scoped'
    );

    const fdListContent = fs.readFileSync(
      path.resolve(__dirname, '../src/modules/fd/FDListPage.tsx'),
      'utf8'
    );
    assert.ok(
      fdListContent.includes('if (!hasBranchSwitchAccess)'),
      'FDListPage must resolve userBranchId from assigned homeBranchId when !hasBranchSwitchAccess'
    );
    passed++;
  }

  console.log(`ALL ${passed} ALL-BRANCH SWITCH ACCESS TESTS PASSED`);
  process.exit(0);
}

runTests();
