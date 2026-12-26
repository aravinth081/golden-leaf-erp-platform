import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import type { AuthUser, UserRole } from '../src/types/auth.types';

// Mock browser storages BEFORE importing modules that inspect localStorage at load time
const localStore = new Map<string, string>();
const sessionStore = new Map<string, string>();

const makeStorageMock = (store: Map<string, string>) => ({
  getItem: (k: string) => (store.has(k) ? store.get(k)! : null),
  setItem: (k: string, v: string) => {
    store.set(k, String(v));
  },
  removeItem: (k: string) => {
    store.delete(k);
  },
  clear: () => {
    store.clear();
  },
  key: (i: number) => Array.from(store.keys())[i] ?? null,
  get length() {
    return store.size;
  },
});

(globalThis as any).localStorage = makeStorageMock(localStore);
(globalThis as any).sessionStorage = makeStorageMock(sessionStore);

const adminUser: AuthUser = {
  uid: 'STF-001-ADMIN',
  employeeId: 'EMP-ADM-001',
  email: 'karthikkannan@goldenleaf.finance',
  displayName: 'Karthikkannan D',
  photoURL: null,
  phoneNumber: '+91 9840000001',
  emailVerified: true,
  customClaims: { role: 'admin', companyId: 'default' },
};

const hrUser: AuthUser = {
  uid: 'STF-HR-101',
  employeeId: 'EMP-HR-101',
  email: 'hr@goldenleaf.finance',
  displayName: 'Priya HR',
  photoURL: null,
  phoneNumber: '+91 9876500101',
  emailVerified: true,
  customClaims: { role: 'hr_payroll_manager', companyId: 'default' },
};

const bmUser: AuthUser = {
  uid: 'STF-BM-102',
  employeeId: 'EMP-BM-102',
  email: 'bm@goldenleaf.finance',
  displayName: 'Kavin BM',
  photoURL: null,
  phoneNumber: '+91 9876500102',
  emailVerified: true,
  customClaims: { role: 'branch_manager', branchId: 'BR-01', companyId: 'default' },
};

function setSessionRole(role: UserRole | null) {
  sessionStore.clear();
  if (!role) return;
  sessionStore.set(
    'glf-session-auth',
    JSON.stringify({
      state: {
        isAuthenticated: true,
        user: {
          uid: `USER-${role}`,
          email: `${role}@goldenleaf.finance`,
          customClaims: { role, companyId: 'default' },
        },
      },
    })
  );
}

let passed = 0;
let failed = 0;

function check(cond: boolean, label: string) {
  if (cond) {
    console.log(`PASS: ${label}`);
    passed++;
  } else {
    console.error(`FAIL: ${label}`);
    failed++;
  }
}

async function run() {
  localStore.set('glf_hr_mock_purged_v20261107_emp_v2', 'true');

  const { supabase } = await import('../src/lib/supabase');
  const inMemoryDocs = new Map<string, any>();
  const originalFrom = supabase ? (supabase as any).from : null;

  if (supabase) {
    (supabase as any).from = (table: string) => {
      const filters: Array<{ col: string; val: any }> = [];
      let op: 'select' | 'upsert' | 'insert' | 'update' = 'select';
      let payload: any = null;

      const execute = async () => {
        if (table !== 'documents') {
          return { data: [], error: null };
        }
        if (op === 'upsert') {
          const rows = Array.isArray(payload) ? payload : [payload];
          for (const row of rows) {
            if (row?.collection && row?.id) {
              inMemoryDocs.set(`${row.collection}:${row.id}`, row);
            }
          }
          return { data: payload, error: null };
        }
        const rows = Array.from(inMemoryDocs.values()).filter((r) =>
          filters.every((f) => r[f.col] === f.val)
        );
        return { data: rows, error: null };
      };

      const chain: any = {
        select() { return chain; },
        eq(col: string, val: any) {
          filters.push({ col, val });
          return chain;
        },
        is() { return chain; },
        in() { return chain; },
        order() { return chain; },
        upsert(p: any) {
          op = 'upsert';
          payload = p;
          return chain;
        },
        insert(p: any) {
          op = 'insert';
          payload = p;
          return chain;
        },
        update(p: any) {
          op = 'update';
          payload = p;
          return chain;
        },
        async single() {
          const res = await execute();
          const first = Array.isArray(res.data) ? res.data[0] : null;
          return { data: first || null, error: first ? null : { message: 'not found' } };
        },
        async maybeSingle() {
          const res = await execute();
          const first = Array.isArray(res.data) ? res.data[0] : null;
          return { data: first || null, error: null };
        },
        then(resolve: any, reject: any) {
          return execute().then(resolve, reject);
        },
      };
      return chain;
    };
  }

  try {
    const {
      MASTER_ADMIN_PROFILE,
      ARAVINTH_ADMIN_PROFILE,
      createOrUpdateStaffAccount,
      getStoredStaffProfiles,
      getActiveStaffProfiles,
      getStaffProfiles,
      getStaffProfileById,
    } = await import('../src/services/staffService');
    const {
      getEnrolledEmployees,
      getAllEmployeeDocVaults,
      getEmployeeDocVault,
      saveEmployeeDocVault,
      getSalaryRevisions,
      getActiveSalary,
      createSalaryRevision,
      requestBankDetailChange,
      createFnFSettlement,
      getExpenses,
      submitExpenseClaim,
      getPayrollSlips,
      initiateDraftPayrollRun,
    } = await import('../src/services/hrPayrollService');
    const {
      fixEmployeeSalary,
      getEmployeeSalaries,
      getEmployeeSalary,
    } = await import('../src/services/roleSalaryService');
    const { getEmployees, getEmployee, createEmployee } = await import('../src/services/employeeService');
    const {
      canActorViewAdminProfiles,
      filterVisibleRecordsForActor,
      isProtectedAdminEmployeeId,
    } = await import('../src/utils/adminVisibility');

    // Seed regular staff & employees + Admin records
    await createOrUpdateStaffAccount(
      {
        id: 'STF-HR-101',
        name: 'Priya HR',
        username: 'priya.hr',
        role: 'hr_payroll_manager',
        status: 'active',
      },
      adminUser
    );
    await createOrUpdateStaffAccount(
      {
        id: 'STF-BM-102',
        name: 'Kavin BM',
        username: 'kavin.bm',
        role: 'branch_manager',
        branchId: 'BR-01',
        branchName: 'Main Branch - Anna Nagar',
        status: 'active',
      },
      adminUser
    );
    await createOrUpdateStaffAccount(
      {
        id: 'STF-CM-103',
        name: 'Divya CM',
        username: 'divya.cm',
        role: 'credit_manager',
        branchId: 'BR-01',
        branchName: 'Main Branch - Anna Nagar',
        status: 'active',
      },
      adminUser
    );

    localStore.set(
      'glf_pdf_strict_employees_master',
      JSON.stringify([
        {
          id: 'EMP-ADM-001',
          name: 'Karthikkannan D',
          role: 'admin',
          branchId: '',
          branchName: 'All Branches',
          status: 'active',
          staffProfileId: 'STF-001-ADMIN',
        },
        {
          id: 'EMP-ADM-002',
          name: 'Aravinth',
          role: 'admin',
          branchId: '',
          branchName: 'All Branches',
          status: 'active',
          staffProfileId: 'STF-002-ADMIN-ARAVINTH',
        },
        {
          id: 'EMP-HR-101',
          name: 'Priya HR',
          role: 'hr_payroll_manager',
          branchId: 'Corporate HQ (All Branches)',
          status: 'active',
          staffProfileId: 'STF-HR-101',
        },
        {
          id: 'EMP-BM-102',
          name: 'Kavin BM',
          role: 'branch_manager',
          branchId: 'BR-01',
          status: 'active',
          staffProfileId: 'STF-BM-102',
        },
      ])
    );

    saveEmployeeDocVault(
      'EMP-ADM-001',
      {
        employeeId: 'EMP-ADM-001',
        panNumber: 'ABCDE1234F',
        panVerified: true,
        aadhaarNumber: '123456789012',
        aadhaarVerified: true,
        bgvStatus: 'verified',
        employmentType: 'full_time',
        costCenter: 'Operations',
        bankDetails: {
          accountNumber: '1234567890',
          ifscCode: 'HDFC0001234',
          bankName: 'HDFC Bank',
          accountHolderName: 'Karthikkannan D',
          status: 'approved',
        },
      },
      adminUser
    );
    saveEmployeeDocVault(
      'EMP-BM-102',
      {
        employeeId: 'EMP-BM-102',
        panNumber: 'FGHIJ5678K',
        panVerified: true,
        aadhaarNumber: '999988887777',
        aadhaarVerified: true,
        bgvStatus: 'verified',
        employmentType: 'full_time',
        costCenter: 'Operations',
        bankDetails: {
          accountNumber: '9876543210',
          ifscCode: 'HDFC0001234',
          bankName: 'HDFC Bank',
          accountHolderName: 'Kavin BM',
          status: 'approved',
        },
      },
      adminUser
    );

    createSalaryRevision(
      {
        employeeId: 'EMP-ADM-001',
        designation: 'Admin',
        ctcAnnual: 1200000,
        baseMonthly: 60000,
        hraMonthly: 24000,
        specialAllowance: 16000,
        revisionReason: 'Founder CTC',
      },
      adminUser
    );
    createSalaryRevision(
      {
        employeeId: 'EMP-BM-102',
        designation: 'Branch Manager',
        ctcAnnual: 600000,
        baseMonthly: 30000,
        hraMonthly: 12000,
        specialAllowance: 8000,
        revisionReason: 'Annual CTC',
      },
      adminUser
    );

    fixEmployeeSalary(
      'EMP-ADM-001',
      { employeeName: 'Karthikkannan D', role: 'admin', baseMonthly: 60000 },
      adminUser
    );
    fixEmployeeSalary(
      'EMP-BM-102',
      { employeeName: 'Kavin BM', role: 'branch_manager', baseMonthly: 30000 },
      adminUser
    );

    initiateDraftPayrollRun(
      '2026-12',
      [
        { id: 'EMP-ADM-001', name: 'Karthikkannan D', branchId: '', role: 'admin', designation: 'Admin' },
        { id: 'EMP-BM-102', name: 'Kavin BM', branchId: 'BR-01', role: 'branch_manager', designation: 'Branch Manager' },
      ],
      hrUser
    );

    submitExpenseClaim(
      {
        employeeId: 'EMP-ADM-001',
        employeeName: 'Karthikkannan D',
        branchId: 'BR-01',
        category: 'travel',
        amount: 1500,
        description: 'Audit Travel',
        date: '2026-12-26',
        hasGstItc: false,
      },
      adminUser
    );
    submitExpenseClaim(
      {
        employeeId: 'EMP-BM-102',
        employeeName: 'Kavin BM',
        branchId: 'BR-01',
        category: 'travel',
        amount: 500,
        description: 'Field Visit',
        date: '2026-12-26',
        hasGstItc: false,
      },
      bmUser
    );

    await createEmployee('EMP-ADM-001', {
      name: 'Karthikkannan D',
      email: 'karthikkannan@goldenleaf.finance',
      phone: '9840000001',
      role: 'admin',
      branchId: 'ALL',
      address: 'Chennai',
      password: 'TestPassword@123',
    }, 'default');
    await createEmployee('EMP-BM-102', {
      name: 'Kavin BM',
      email: 'bm@goldenleaf.finance',
      phone: '9876500102',
      role: 'branch_manager',
      branchId: 'BR-01',
      address: 'Chennai',
      password: 'TestPassword@123',
    }, 'default');

    // 1. Visibility Matrix Across All Roles
    const allNonAdminRoles: UserRole[] = [
      'hr_payroll_manager',
      'branch_manager',
      'credit_manager',
      'collection_agent',
      'area_manager',
      'auditor',
      'accountant',
      'recovery_officer',
    ];

    check(canActorViewAdminProfiles('admin') === true, 'Admin role can view Admin profiles');
    for (const role of allNonAdminRoles) {
      setSessionRole(role);
      check(canActorViewAdminProfiles(role) === false, `Role [${role}] cannot view Admin profiles`);
      check(
        !getStoredStaffProfiles(role).some((p) => p.role === 'ADMIN' || p.id === MASTER_ADMIN_PROFILE.id),
        `getStoredStaffProfiles hides Admin profiles for [${role}]`
      );
      check(
        !getActiveStaffProfiles(role).some((p) => p.role === 'ADMIN' || p.id === ARAVINTH_ADMIN_PROFILE.id),
        `getActiveStaffProfiles hides Admin profiles for [${role}]`
      );
      check(
        !getEnrolledEmployees(role).some((e) => e.id === 'EMP-ADM-001' || e.id === 'EMP-ADM-002'),
        `getEnrolledEmployees hides Admin from HR/KYC dropdowns & lists for [${role}]`
      );
      check(
        !(await getEmployees({ actorRole: role })).some((e) => e.id === 'EMP-ADM-001'),
        `getEmployees excludes Admin record for [${role}]`
      );
      check(
        (await getEmployee('EMP-ADM-001', role)) === null &&
          (await getEmployee('EMP-BM-102', role)) !== null,
        `Direct getEmployee('EMP-ADM-001') blocked while regular employee loads for [${role}]`
      );
    }

    // 2. Strict HR Role Deep Checks (KYC Vault, Salary, Payroll Slips, Bank, F&F, Expenses)
    setSessionRole('hr_payroll_manager');
    const hrVaults = getAllEmployeeDocVaults('hr_payroll_manager');
    check(
      !('EMP-ADM-001' in hrVaults) && 'EMP-BM-102' in hrVaults,
      'HR getAllEmployeeDocVaults hides Admin vault while keeping Branch Manager vault'
    );
    check(
      getEmployeeDocVault('EMP-ADM-001', 'hr_payroll_manager') === null &&
        getEmployeeDocVault('EMP-BM-102', 'hr_payroll_manager') !== null,
      'HR manual Admin ID lookup returns null on getEmployeeDocVault'
    );

    let hrVaultWriteBlocked = false;
    try {
      saveEmployeeDocVault(
        'EMP-ADM-001',
        {
          panNumber: 'ABCDE1234F',
          panVerified: true,
          aadhaarNumber: '123456789012',
          aadhaarVerified: true,
          bgvStatus: 'verified',
          employmentType: 'full_time',
          costCenter: 'Operations',
          bankDetails: {
            accountNumber: '1',
            ifscCode: 'HDFC0001234',
            bankName: 'HDFC Bank',
            accountHolderName: 'Test',
            status: 'approved',
          },
        },
        hrUser
      );
    } catch (err: any) {
      hrVaultWriteBlocked = String(err?.message || '').includes('403 Forbidden');
    }
    check(hrVaultWriteBlocked, 'HR saveEmployeeDocVault throws 403 Forbidden when targeting Admin ID');

    let hrSalaryWriteBlocked = false;
    try {
      createSalaryRevision(
        {
          employeeId: 'EMP-ADM-001',
          designation: 'Admin',
          ctcAnnual: 100000,
          baseMonthly: 10000,
          hraMonthly: 4000,
          specialAllowance: 1000,
          revisionReason: 'Blocked',
        },
        hrUser
      );
    } catch (err: any) {
      hrSalaryWriteBlocked = String(err?.message || '').includes('403 Forbidden');
    }
    check(hrSalaryWriteBlocked, 'HR createSalaryRevision throws 403 Forbidden when targeting Admin ID');

    let hrBankWriteBlocked = false;
    try {
      requestBankDetailChange(
        {
          employeeId: 'EMP-ADM-001',
          employeeName: 'Karthikkannan D',
          currentBank: { accountNumber: '1', ifscCode: 'HDFC0001234', bankName: 'HDFC Bank', accountHolderName: 'K' },
          proposedBank: { accountNumber: '2', ifscCode: 'HDFC0001234', bankName: 'HDFC Bank', accountHolderName: 'K' },
        },
        hrUser
      );
    } catch (err: any) {
      hrBankWriteBlocked = String(err?.message || '').includes('403 Forbidden');
    }
    check(hrBankWriteBlocked, 'HR requestBankDetailChange throws 403 Forbidden when targeting Admin ID');

    let hrFnFBlocked = false;
    try {
      createFnFSettlement(
        {
          employeeId: 'EMP-ADM-001',
          employeeName: 'Karthikkannan D',
          resignationDate: '2026-12-01',
          lastWorkingDay: '2026-12-31',
          gratuityAmount: 0,
          leaveEncashmentAmount: 0,
          noticePeriodRecovery: 0,
          unpaidSalary: 0,
        },
        hrUser
      );
    } catch (err: any) {
      hrFnFBlocked = String(err?.message || '').includes('403 Forbidden');
    }
    check(hrFnFBlocked, 'HR createFnFSettlement throws 403 Forbidden when targeting Admin ID');

    let hrExpenseBlocked = false;
    try {
      submitExpenseClaim(
        {
          employeeId: 'EMP-ADM-001',
          employeeName: 'Karthikkannan D',
          branchId: 'BR-01',
          category: 'travel',
          amount: 200,
          description: 'Blocked',
          date: '2026-12-26',
          hasGstItc: false,
        },
        hrUser
      );
    } catch (err: any) {
      hrExpenseBlocked = String(err?.message || '').includes('403 Forbidden');
    }
    check(hrExpenseBlocked, 'HR submitExpenseClaim throws 403 Forbidden when targeting Admin ID');

    check(
      !getSalaryRevisions(undefined, 'hr_payroll_manager').some((s) => s.employeeId === 'EMP-ADM-001') &&
        getSalaryRevisions('EMP-ADM-001', 'hr_payroll_manager').length === 0 &&
        getActiveSalary('EMP-ADM-001', 'hr_payroll_manager') === null &&
        getActiveSalary('EMP-BM-102', 'hr_payroll_manager') !== null,
      'HR salary revisions & active salary hide Admin while preserving non-Admin employees'
    );
    check(
      !getPayrollSlips(undefined, 'hr_payroll_manager').some((s) => s.employeeId === 'EMP-ADM-001') &&
        getPayrollSlips(undefined, 'hr_payroll_manager').some((s) => s.employeeId === 'EMP-BM-102'),
      'HR payroll slips exclude Admin payslip while preserving Branch Manager payslip'
    );
    check(
      !getExpenses(undefined, 'hr_payroll_manager').some((e) => e.employeeId === 'EMP-ADM-001') &&
        getExpenses(undefined, 'hr_payroll_manager').some((e) => e.employeeId === 'EMP-BM-102'),
      'HR expense register excludes Admin claims while preserving Branch Manager claims'
    );
    check(
      !('EMP-ADM-001' in getEmployeeSalaries('hr_payroll_manager')) &&
        'EMP-BM-102' in getEmployeeSalaries('hr_payroll_manager'),
      'Compensation employee overrides exclude Admin for HR'
    );
    check(
      getEmployeeSalary('EMP-ADM-001', 'admin', 'hr_payroll_manager').updatedBy === 'Role Standard',
      'Direct getEmployeeSalary hides Admin custom package from HR'
    );
    check(
      isProtectedAdminEmployeeId('EMP-ADM-001') && isProtectedAdminEmployeeId('STF-002-ADMIN-ARAVINTH'),
      'Protected Admin ID helper identifies Admin records'
    );

    // 3. Admin Role Preserves Full Existing Access & Database Records
    setSessionRole('admin');
    const adminList = getStoredStaffProfiles('admin');
    check(
      adminList.some((p) => p.id === MASTER_ADMIN_PROFILE.id) &&
        adminList.some((p) => p.id === ARAVINTH_ADMIN_PROFILE.id),
      'Admin role still sees both Admin profiles (records never deleted from storage)'
    );
    check(
      getStaffProfiles({ search: 'Karthik' }, adminUser).profiles.length === 1 &&
        getStaffProfileById(MASTER_ADMIN_PROFILE.id, adminUser)?.employeeId === 'EMP-ADM-001',
      'Admin search and direct profile lookup still work normally'
    );
    check(
      getEnrolledEmployees('admin').some((e) => e.id === 'EMP-ADM-001') &&
        'EMP-ADM-001' in getAllEmployeeDocVaults('admin') &&
        getEmployeeDocVault('EMP-ADM-001', 'admin') !== null &&
        getSalaryRevisions('EMP-ADM-001', 'admin').length > 0 &&
        (await getEmployee('EMP-ADM-001', 'admin')) !== null,
      'Admin preserves access to own Vault, Salary, Employee & Directory entries'
    );
    check(
      filterVisibleRecordsForActor([{ id: 'EMP-ADM-001', role: 'admin' }], 'admin').length === 1,
      'filterVisibleRecordsForActor keeps Admin record for Admin actor'
    );

    // 4. Source Verification Across Key Frontend Modules & Backend API
    const hrPageSrc = fs.readFileSync(
      path.resolve(__dirname, '../src/modules/hr/HRPayrollDashboardPage.tsx'),
      'utf8'
    );
    const empPageSrc = fs.readFileSync(
      path.resolve(__dirname, '../src/modules/employee/EmployeeListPage.tsx'),
      'utf8'
    );
    const backendCtrlSrc = fs.readFileSync(
      path.resolve(__dirname, '../../backend/src/controllers/staffController.ts'),
      'utf8'
    );

    check(
      hrPageSrc.includes('getEnrolledEmployees(actorRole)') &&
        hrPageSrc.includes('getAllEmployeeDocVaults(actorRole)') &&
        hrPageSrc.includes('isProtectedAdminEmployeeId(vaultForm.employeeId)'),
      'HRPayrollDashboardPage passes actorRole and guards manual Admin ID entry in KYC Vault modal'
    );
    check(
      empPageSrc.includes('filterVisibleRecordsForActor') &&
        empPageSrc.includes('visibleDirectoryRoles'),
      'EmployeeListPage filters Admin rows & hides Admin filter pill for non-Admin roles'
    );
    check(
      backendCtrlSrc.includes('isStaffRecordAdmin') &&
        backendCtrlSrc.includes('s.employee_id.toUpperCase() === normalizedId'),
      'Backend staffController excludes Admin rows from list and blocks direct lookup by ID or employee_id'
    );

    console.log(`\n=== ${passed} passed, ${failed} failed ===`);
    assert.equal(failed, 0);
  } finally {
    if (supabase && originalFrom) {
      (supabase as any).from = originalFrom;
    }
  }
  process.exit(0);
}

run().catch((err) => {
  console.error(err);
  process.exit(1);
});
