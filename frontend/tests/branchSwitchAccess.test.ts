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

  // Test 1: Role helper grants all-branch switching to BM and CM, while keeping field officers scoped
  {
    assert.equal(canSwitchAllBranches('branch_manager'), true);
    assert.equal(canSwitchAllBranches('credit_manager'), true);
    assert.equal(canSwitchAllBranches('admin'), true);
    assert.equal(canSwitchAllBranches('area_manager'), true);
    assert.equal(canSwitchAllBranches('hr_payroll_manager'), true);
    assert.equal(canSwitchAllBranches('collection_agent'), false);
    assert.equal(canSwitchAllBranches('recovery_officer'), false);
    passed++;
  }

  // Test 2: Branch Manager can switch from assigned home branch to another branch & homeBranchId stays preserved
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

    const switched = useAuthStore.getState().switchActiveBranch(secondBranch.id, secondBranch.name);
    assert.ok(switched, 'Branch Manager switchActiveBranch must succeed');
    assert.equal(switched.branchId, secondBranch.id);
    assert.equal(useAuthStore.getState().user?.customClaims?.branchId, secondBranch.id);
    assert.equal(useAuthStore.getState().user?.customClaims?.branchName, secondBranch.name);
    assert.equal(useAuthStore.getState().user?.customClaims?.homeBranchId, firstBranch.id);
    assert.equal(useUIStore.getState().selectedBranchId, secondBranch.id);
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

  console.log(`ALL ${passed} ALL-BRANCH SWITCH ACCESS TESTS PASSED`);
}

runTests();
