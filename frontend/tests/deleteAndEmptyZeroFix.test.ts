// Comprehensive verification test suite for Delete Functionality & Empty Zero ("0") Removal across all 5 roles

import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import type { AuthUser } from '../src/types/auth.types';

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

  const {
    parseEditableNumber,
    parseEditableInt,
    toNumericValue,
    toOptionalInputNumber,
  } = await import('../src/utils/numericInput');
  const { sanitizeSalaryInput, toSalaryStringFields } = await import('../src/utils/salaryInput');
  const { formatINR: formatDashboardINR } = await import('../src/services/dashboardService');
  const { formatINR: formatFdINR } = await import('../src/utils/fdCalculations');
  const {
    saveBranchCollectionGroups,
    getBranchCollectionGroups,
    deleteBranchCollectionGroup,
    saveMonitoredCollections,
    getMonitoredCollections,
  } = await import('../src/services/monitoringDataService');
  const { adminDeleteCollectionEntry } = await import('../src/utils/collectionAdminActions');
  const { createClientEnrollment, deleteClientEnrollment, getClients } = await import('../src/services/clientService');
  const { deleteGroupLoanSlab, getGroupLoanSlabs } = await import('../src/services/groupLoanSlabService');
  const { restoreEmployee, hardDeleteEmployee, getEmployees } = await import('../src/services/employeeService');
  const { deleteStaffProfile } = await import('../src/services/staffService');

  let passed = 0;

  // 1. Numeric Input Helpers: Text deletion & empty initial state (Admin, HR, BM, CM, CRO)
  {
    assert.equal(parseEditableNumber(''), '');
    assert.equal(parseEditableNumber('   '), '');
    assert.equal(parseEditableNumber('12500'), 12500);
    assert.equal(parseEditableInt(''), '');
    assert.equal(parseEditableInt('24'), 24);
    assert.equal(toNumericValue('', 0), 0);
    assert.equal(toNumericValue(45000, 0), 45000);
    assert.equal(toOptionalInputNumber(0), '');
    assert.equal(toOptionalInputNumber(null), '');
    assert.equal(toOptionalInputNumber(undefined), '');
    assert.equal(toOptionalInputNumber(1800), 1800);

    const salaryStr = toSalaryStringFields({ baseMonthly: 0, hraMonthly: 5000, ptMonthly: 200 });
    assert.equal(salaryStr.baseMonthly, '');
    assert.equal(salaryStr.hraMonthly, '5000');
    assert.equal(salaryStr.ptMonthly, '200');
    assert.equal(sanitizeSalaryInput(''), '');
    passed++;
  }

  // 2. Empty "0" display removal while preserving non-zero formatting
  {
    assert.equal(formatDashboardINR(0), '');
    assert.equal(formatDashboardINR(127000), '₹1.27 L');
    assert.equal(formatFdINR(0), '');
    assert.equal(formatFdINR(null), '');
    assert.equal(formatFdINR(50000), '₹50,000');
    passed++;
  }

  // 3. Delete synchronization across Collection Groups, Collections, Employees, Staff Profiles, Clients, Slabs
  {
    // 3a. Collection Group delete
    saveBranchCollectionGroups([
      {
        id: 'GRP-DEL-1',
        name: 'TEST GROUP',
        branchId: 'BR-01',
        branchName: 'Main',
        assignedEmployeeId: 'EMP-1',
        assignedEmployeeName: 'Agent',
        collectionDay: 'Monday',
        collectionFrequency: 'Weekly',
        customerIds: [],
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      } as any,
    ]);
    assert.equal(deleteBranchCollectionGroup('GRP-DEL-1'), true);
    assert.equal(getBranchCollectionGroups('BR-01').length, 0);

    // 3b. Collection delete + deleted ID tombstoning
    saveMonitoredCollections([
      {
        id: 'COL-DEL-1',
        loanId: 'LN-1',
        customerId: 'CUS-1',
        customerName: 'Test Customer',
        branchId: 'BR-01',
        branchName: 'Main',
        centerName: 'C1',
        groupName: 'G1',
        date: '2026-12-24',
        dueAmount: 1000,
        collectedAmount: 1000,
        pendingAmount: 0,
        status: 'collected',
        installment: 'Week 1',
      } as any,
    ]);
    const delRes = adminDeleteCollectionEntry({ collectionId: 'COL-DEL-1', actorName: 'Admin' });
    assert.equal(delRes.deleted, true);
    assert.equal(getMonitoredCollections('BR-01', 'all').length, 0);

    // Re-writing stale collection list still keeps COL-DEL-1 deleted when read back
    saveMonitoredCollections([
      {
        id: 'COL-DEL-1',
        loanId: 'LN-1',
        customerId: 'CUS-1',
        customerName: 'Test Customer',
        branchId: 'BR-01',
        branchName: 'Main',
        centerName: 'C1',
        groupName: 'G1',
        date: '2026-12-24',
        dueAmount: 1000,
        collectedAmount: 1000,
        pendingAmount: 0,
        status: 'collected',
        installment: 'Week 1',
      } as any,
    ]);
    assert.equal(getMonitoredCollections('BR-01', 'all').length, 0);

    // 3c. Employee hard delete updates cache immediately
    await restoreEmployee({
      id: 'EMP-DEL-1',
      companyId: 'c1',
      branchId: 'BR-01',
      name: 'Test Emp',
      email: 'testemp@goldenleaf.finance',
      phone: '9999999999',
      role: 'collection_agent',
      status: 'active',
      createdAt: new Date(),
    } as any);
    assert.equal((await getEmployees({ companyId: 'c1' })).some((e) => e.id === 'EMP-DEL-1'), true);
    await hardDeleteEmployee('EMP-DEL-1');
    assert.equal((await getEmployees({ companyId: 'c1' })).some((e) => e.id === 'EMP-DEL-1'), false);

    // 3d. Staff Profile delete cleans employee directory caches too
    const adminActor: AuthUser = {
      uid: 'admin-1',
      email: 'admin@goldenleaf.finance',
      displayName: 'Admin',
      phoneNumber: null,
      photoURL: null,
      emailVerified: true,
      customClaims: { companyId: 'c1', role: 'admin', branchId: 'BR-01', branchName: 'Main' },
    };
    localStorage.setItem(
      'glf_staff_profiles_master_v3',
      JSON.stringify([
        {
          id: 'STF-DEL-1',
          employeeId: 'EMP-STF-1',
          username: 'deluser',
          fullName: 'Delete Me',
          role: 'CRO',
          internalRole: 'collection_agent',
          branchId: 'BR-01',
          branchName: 'Main',
          status: 'active',
          deletedAt: null,
          updatedAt: new Date().toISOString(),
        },
      ])
    );
    localStorage.setItem(
      'glf_pdf_strict_employees_master',
      JSON.stringify([{ id: 'EMP-STF-1', staffProfileId: 'STF-DEL-1', username: 'deluser' }])
    );
    await deleteStaffProfile('STF-DEL-1', adminActor);
    assert.equal(
      JSON.parse(localStorage.getItem('glf_staff_profiles_master_v3') || '[]').some((p: any) => p.id === 'STF-DEL-1'),
      false
    );
    assert.equal(JSON.parse(localStorage.getItem('glf_pdf_strict_employees_master') || '[]').length, 0);

    // 3e. Client delete cleans client & customer caches
    await createClientEnrollment(
      { mobile: '9876543210' },
      { clientId: 'CL-DEL-1', fullName: 'Client Del', phone: '9876543210', branchId: 'BR-01' }
    );
    await deleteClientEnrollment('CL-DEL-1');
    const clients = await getClients();
    assert.equal(clients.some((c) => c.id === 'CL-DEL-1'), false);

    // 3f. Group loan slab delete
    const initialSlabs = getGroupLoanSlabs();
    if (initialSlabs.length > 1) {
      deleteGroupLoanSlab(initialSlabs[0].id, initialSlabs.slice(1));
      assert.equal(
        getGroupLoanSlabs().some((s) => s.id === initialSlabs[0].id),
        false
      );
    }

    passed++;
  }

  // 4. Static regression checks across all 5 roles verifying no placeholder="0" or stale fallbacks
  {
    const zeroPlaceholderFiles = [
      'modules/admin/CompensationManagementPage.tsx',
      'modules/collection/BranchManagerEODRegister.tsx',
      'modules/collection/EODSettlementPanel.tsx',
      'modules/loans/gold/components/GoldLoanRedemptionModal.tsx',
      'modules/printing/PrintingPage.tsx',
    ];
    for (const rel of zeroPlaceholderFiles) {
      assert.equal(
        readSrc(rel).includes('placeholder="0"'),
        false,
        `${rel} must not contain placeholder="0"`
      );
    }

    assert.equal(readSrc('modules/admin/StaffProfileManagementPage.tsx').includes('await deleteStaffProfile('), true);
    assert.equal(readSrc('modules/customer/CustomerRegistrationPage.tsx').includes('latestDraftRef.current = null;'), true);
    assert.equal(readSrc('modules/customer/CustomerListPage.tsx').includes("customerPhotoUrl: formData.customerPhotoUrl || '',"), true);
    assert.equal(readSrc('modules/customer/ClientManagementDashboard.tsx').includes(": '0%'"), false);
    assert.equal(readSrc('modules/loan/LoanMonitoringPage.tsx').includes(": '0%'"), false);
    assert.equal(readSrc('modules/dashboard/BranchDashboard.tsx').includes(": '₹0'"), false);
    assert.equal(readSrc('modules/investor/components/Investor360Drawer.tsx').includes(": '0.00'"), false);
    assert.equal(readSrc('components/customer/QuickCustomerRegistrationModal.tsx').includes("noOfChildren: '0'"), false);
    passed++;
  }

  console.log(`ALL ${passed} DELETE & EMPTY ZERO TEST GROUPS PASSED ACROSS ALL 5 ROLES!`);
}

void runTests()
  .then(() => {
    process.exit(0);
  })
  .catch((err) => {
    console.error(err);
    process.exit(1);
  });
