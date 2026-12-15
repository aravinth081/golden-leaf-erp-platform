// Unit tests for Cross-Branch CRO Assignment across Any Branch

import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { getBranchAssignableEmployees, getBranchAgents } from '../src/services/monitoringDataService';
import { getPendingBranchCheckoutsForDate } from '../src/services/bmEodRegisterService';
import { canSwitchAllBranches, type AuthUser } from '../src/types';
import { useAuthStore } from '../src/store/authStore';
import type { StaffProfile } from '../src/types/staff.types';
import { getStoredBranches, type DetailedBranch } from '../src/services/branchService';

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

  const branches: DetailedBranch[] = [
    {
      id: 'BR-01',
      code: 'GL-BR-001',
      name: 'Main Branch - Anna Nagar',
      city: 'Chennai',
      state: 'Tamil Nadu',
      manager: 'Ravi',
      status: 'Active',
    } as unknown as DetailedBranch,
    {
      id: 'BR-02',
      code: 'GL-BR-002',
      name: 'GOBI MAIN BRANCH',
      city: 'Erode',
      state: 'Tamil Nadu',
      manager: 'Murugan',
      status: 'Active',
    } as unknown as DetailedBranch,
  ];

  const staffProfiles: StaffProfile[] = [
    {
      id: 'stf-cro-1',
      fullName: 'Saravanan CRO',
      employeeId: 'EMP-CRO-101',
      email: 'saravanan@goldenleaf.in',
      mobile: '9876543210',
      role: 'CRO',
      branchId: 'BR-01',
      branchName: 'Main Branch - Anna Nagar',
      username: 'saravanan',
      passwordHash: 'hash',
      status: 'active',
      mustChangePassword: false,
      createdBy: 'Admin',
      createdAt: '2026-01-01T00:00:00.000Z',
      updatedAt: '2026-01-01T00:00:00.000Z',
      deletedAt: null,
    },
    {
      id: 'stf-cro-2',
      fullName: 'All Branch Aravinth CRO',
      employeeId: 'EMP-CRO-102',
      email: 'aravinthcro@goldenleaf.in',
      mobile: '9876543211',
      role: 'CRO',
      branchId: 'ALL',
      branchName: 'All Branches (Multi-Branch CRO)',
      username: 'aravinthcro',
      passwordHash: 'hash',
      status: 'active',
      mustChangePassword: false,
      createdBy: 'Admin',
      createdAt: '2026-01-01T00:00:00.000Z',
      updatedAt: '2026-01-01T00:00:00.000Z',
      deletedAt: null,
    },
    {
      id: 'stf-bm-2',
      fullName: 'Gobi BM',
      employeeId: 'EMP-BM-202',
      email: 'gobibm@goldenleaf.in',
      mobile: '9876543212',
      role: 'BRANCH_MANAGER',
      branchId: 'BR-02',
      branchName: 'GOBI MAIN BRANCH',
      username: 'gobibm',
      passwordHash: 'hash',
      status: 'active',
      mustChangePassword: false,
      createdBy: 'Admin',
      createdAt: '2026-01-01T00:00:00.000Z',
      updatedAt: '2026-01-01T00:00:00.000Z',
      deletedAt: null,
    },
  ];

  // Test 1: Assigning in BR-02 strictly scopes to BR-02 unless includeAllBranchCROs: true,
  // and fieldOfficersOnly: true returns only BR-02 Field Officers (CROs)
  {
    const gobiStrict = getBranchAssignableEmployees('BR-02', {
      branches,
      staffProfiles,
      employeeDocs: [],
    });

    const idsStrict = gobiStrict.map((e) => e.id);
    assert.ok(idsStrict.includes('EMP-BM-202'), 'Target branch staff must be included');
    assert.ok(!idsStrict.includes('EMP-CRO-101'), 'BR-01 CRO must NOT leak into BR-02 by default');
    assert.ok(!idsStrict.includes('EMP-CRO-102'), 'ALL-Branch / HQ staff must NOT leak into BR-02 by default');

    const withCrossBranch = getBranchAssignableEmployees('BR-02', {
      branches,
      staffProfiles,
      employeeDocs: [],
      includeAllBranchCROs: true,
    });
    assert.ok(withCrossBranch.some((e) => e.id === 'EMP-CRO-101'), 'Explicit includeAllBranchCROs includes cross-branch CRO');

    const fieldOfficersOnly = getBranchAssignableEmployees('BR-01', {
      branches,
      staffProfiles,
      employeeDocs: [],
      fieldOfficersOnly: true,
    });
    assert.equal(fieldOfficersOnly.length, 1);
    assert.equal(fieldOfficersOnly[0].id, 'EMP-CRO-101');
    passed++;
  }

  // Test 2: EOD attendance checkout check uses includeAllBranchCROs: false so BR-02 EOD does not expect BR-01 CRO
  {
    const strictlyBr02 = getBranchAssignableEmployees('BR-02', {
      branches,
      staffProfiles,
      employeeDocs: [],
      includeAllBranchCROs: false,
    });
    const ids = strictlyBr02.map((e) => e.id);
    assert.ok(!ids.includes('EMP-CRO-101'), 'BR-01 CRO must not trigger BR-02 EOD attendance');
    const summary = getPendingBranchCheckoutsForDate('BR-02', '2026-12-13', {
      branchStaff: strictlyBr02,
      gpsRecords: [],
      gateRecords: [],
    });
    assert.equal(summary.hasPendingCheckouts, false);
    passed++;
  }

  // Test 3: getBranchAgents strictly isolates CROs to the selected branch (BR-01 vs BR-02)
  {
    localStorage.setItem('glf_staff_profiles_master_v3', JSON.stringify(staffProfiles));
    const agentsInBr01 = getBranchAgents('BR-01');
    const agentsInGobi = getBranchAgents('BR-02');
    assert.ok(agentsInBr01.includes('Saravanan CRO'), 'BR-01 CRO appears in getBranchAgents(BR-01)');
    assert.ok(!agentsInGobi.includes('Saravanan CRO'), 'BR-01 CRO does NOT leak into getBranchAgents(BR-02)');
    passed++;
  }

  // Test 4: Multi-branch CRO (branchId: 'ALL') can switch branches; single-branch CRO stays locked
  {
    assert.equal(canSwitchAllBranches('collection_agent', 'BR-01', 'Main Branch'), false);
    assert.equal(
      canSwitchAllBranches('collection_agent', 'ALL', 'All Branches (Multi-Branch CRO)'),
      true
    );

    const multiCro: AuthUser = {
      uid: 'cro-multi',
      employeeId: 'EMP-CRO-102',
      email: 'aravinthcro@goldenleaf.in',
      displayName: 'All Branch Aravinth CRO',
      photoURL: null,
      phoneNumber: null,
      emailVerified: true,
      customClaims: {
        role: 'collection_agent',
        branchId: 'ALL',
        branchName: 'All Branches (Multi-Branch CRO)',
        companyId: 'default',
      },
    };
    useAuthStore.getState().setUser(multiCro);
    const liveSecondBranch = getStoredBranches()[1] || branches[1];
    const res = useAuthStore.getState().switchActiveBranch(liveSecondBranch.id);
    assert.ok(res, 'Multi-branch CRO must be able to switch to another branch');
    assert.equal(res.branchId, liveSecondBranch.id);
    passed++;
  }

  // Test 5: EmployeeListPage & StaffProfileManagementPage support All Branches option for CRO
  {
    const empPage = fs.readFileSync(
      path.resolve(__dirname, '../src/modules/employee/EmployeeListPage.tsx'),
      'utf8'
    );
    assert.ok(
      empPage.includes('All Branches (Multi-Branch CRO Access)'),
      'EmployeeListPage must offer Multi-Branch CRO option'
    );

    const staffPage = fs.readFileSync(
      path.resolve(__dirname, '../src/modules/admin/StaffProfileManagementPage.tsx'),
      'utf8'
    );
    assert.ok(
      staffPage.includes('All Branches (Assignable Anywhere)'),
      'StaffProfileManagementPage must offer All Branches option for CRO'
    );
    passed++;
  }

  console.log(`ALL ${passed} CRO MULTI-BRANCH ASSIGNMENT TESTS PASSED`);
}

runTests();
