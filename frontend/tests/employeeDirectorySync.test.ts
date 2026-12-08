// ──────────────────────────────────────────────────
// Golden Leaf Finance — Employee Directory Unified Sync Test Suite
// Verifies merging staff_users + employees docs, preservation of EMP-001..EMP-010,
// deduplication, branch resolution, ID generation & cloud enrichment.
// ──────────────────────────────────────────────────

declare const process: any;

import { supabase } from './fakes/supabase';
import { invalidateQueryCache } from '../src/lib/queryCache';
import {
  createOrUpdateStaffAccount,
  fetchStaffUsersFromSupabase,
} from '../src/services/staffService';
import type { StaffProfile } from '../src/types/staff.types';
import type { DetailedBranch } from '../src/services/branchService';
import type { AuthUser } from '../src/types/auth.types';
import {
  mergeEmployeeDirectory,
  isLegacyMockEmployee,
  doesEmployeeMatchBranch,
  isCorporateHQEmployee,
  generateNextEmployeeId,
  getAssignableEnrolledEmployees,
  validateEnrolledAssignment,
  type PDFEmployee,
} from '../src/utils/employeeDirectoryMerge';

let passed = 0;
let failed = 0;

function assert(condition: boolean, testName: string) {
  if (condition) {
    console.log(`  ✓ ${testName}`);
    passed++;
  } else {
    console.error(`  ✗ FAIL: ${testName}`);
    failed++;
  }
}

const sampleBranches: DetailedBranch[] = [
  {
    id: 'BR-01',
    code: 'GL-BR-001',
    name: 'Main Branch (Chennai)',
    address: 'Anna Nagar',
    city: 'Chennai',
    state: 'Tamil Nadu',
    pincode: '600040',
    phone: '044-123456',
    email: 'chennai@goldenleaf.finance',
    manager: 'Aravinth',
    openingDate: '2025-01-01',
    maxCapacity: 50,
    status: 'Active',
    totalEmployees: 0,
    activeEmployees: 0,
    presentEmployees: 0,
    absentEmployees: 0,
    attendancePercentage: 0,
    totalCustomers: 0,
    newCustomers: 0,
    activeCustomers: 0,
    pendingVerificationCustomers: 0,
    totalLoanApplications: 0,
    activeLoans: 0,
    pendingLoans: 0,
    approvedLoans: 0,
    rejectedLoans: 0,
    todayCollection: 0,
    weeklyCollection: 0,
    monthlyCollection: 0,
    pendingCollection: 0,
    totalCollectionAmount: 0,
    monthlyTrend: [],
    recentActivities: [],
    attendanceRecords: [],
    agentPerformance: [],
    pendingLoansList: [],
    disbursedLoansList: [],
  },
  {
    id: 'BR-6805',
    code: 'GL-BR-002',
    name: 'GOBI MAIN BRANCH',
    address: 'Erode Road',
    city: 'Gobichettipalayam',
    state: 'Tamil Nadu',
    pincode: '638452',
    phone: '04285-220111',
    email: 'gobi@goldenleaf.finance',
    manager: 'VINAYAGAM',
    openingDate: '2025-02-01',
    maxCapacity: 30,
    status: 'Active',
    totalEmployees: 0,
    activeEmployees: 0,
    presentEmployees: 0,
    absentEmployees: 0,
    attendancePercentage: 0,
    totalCustomers: 0,
    newCustomers: 0,
    activeCustomers: 0,
    pendingVerificationCustomers: 0,
    totalLoanApplications: 0,
    activeLoans: 0,
    pendingLoans: 0,
    approvedLoans: 0,
    rejectedLoans: 0,
    todayCollection: 0,
    weeklyCollection: 0,
    monthlyCollection: 0,
    pendingCollection: 0,
    totalCollectionAmount: 0,
    monthlyTrend: [],
    recentActivities: [],
    attendanceRecords: [],
    agentPerformance: [],
    pendingLoansList: [],
    disbursedLoansList: [],
  },
  {
    id: 'BR-7710',
    code: 'GL-BR-003',
    name: 'SATHYAMANGALAM',
    address: 'Bazaar Street',
    city: 'Sathyamangalam',
    state: 'Tamil Nadu',
    pincode: '638401',
    phone: '04295-220112',
    email: 'sathy@goldenleaf.finance',
    manager: 'Kavin',
    openingDate: '2025-03-01',
    maxCapacity: 25,
    status: 'Active',
    totalEmployees: 0,
    activeEmployees: 0,
    presentEmployees: 0,
    absentEmployees: 0,
    attendancePercentage: 0,
    totalCustomers: 0,
    newCustomers: 0,
    activeCustomers: 0,
    pendingVerificationCustomers: 0,
    totalLoanApplications: 0,
    activeLoans: 0,
    pendingLoans: 0,
    approvedLoans: 0,
    rejectedLoans: 0,
    todayCollection: 0,
    weeklyCollection: 0,
    monthlyCollection: 0,
    pendingCollection: 0,
    totalCollectionAmount: 0,
    monthlyTrend: [],
    recentActivities: [],
    attendanceRecords: [],
    agentPerformance: [],
    pendingLoansList: [],
    disbursedLoansList: [],
  },
];

function makeStaffProfile(overrides: Partial<StaffProfile> & { id: string; username: string; fullName: string }): StaffProfile {
  return {
    id: overrides.id,
    fullName: overrides.fullName,
    employeeId: overrides.employeeId || `EMP-${overrides.id.slice(-4)}`,
    email: overrides.email || `${overrides.username}@goldenleaf.finance`,
    mobile: overrides.mobile || '9840000000',
    role: overrides.role || 'CRO',
    branchId: overrides.branchId !== undefined ? overrides.branchId : 'BR-01',
    branchName: overrides.branchName !== undefined ? overrides.branchName : 'Main Branch (Chennai)',
    username: overrides.username,
    passwordHash: 'hash',
    status: overrides.status || 'active',
    mustChangePassword: false,
    createdBy: 'Admin',
    createdAt: overrides.createdAt || '2026-11-01T10:00:00.000Z',
    updatedAt: overrides.updatedAt || '2026-11-01T10:00:00.000Z',
    deletedAt: overrides.deletedAt ?? null,
  };
}

const adminActor: AuthUser = {
  uid: 'usr-admin-dir',
  email: 'admin@goldenleaf.finance',
  displayName: 'Master Admin',
  photoURL: null,
  phoneNumber: '+91 9840000001',
  emailVerified: true,
  customClaims: {
    role: 'admin',
    companyId: 'default',
  },
};

async function runSuite() {
  console.log('\n======================================================');
  console.log(' RUNNING EMPLOYEE DIRECTORY UNIFIED SYNC TEST SUITE');
  console.log('======================================================\n');

  const ls = (globalThis as any).localStorage;
  ls.clear();
  invalidateQueryCache();

  // Test 1: Merging 21 staff_users profiles + 2 non-overlapping employee docs returns all 23 staff
  const staffRoster: StaffProfile[] = Array.from({ length: 21 }, (_, idx) => {
    const seq = idx + 1;
    const role =
      seq <= 2 ? 'ADMIN' : seq === 3 ? 'HR' : seq <= 6 ? 'BRANCH_MANAGER' : seq <= 9 ? 'CREDIT_MANAGER' : 'CRO';
    const branchId = seq <= 3 ? null : seq % 2 === 0 ? 'BR-6805' : 'BR-7710';
    const branchName = seq <= 3 ? 'Corporate HQ (All Branches)' : seq % 2 === 0 ? 'GOBI MAIN BRANCH' : 'SATHYAMANGALAM';
    return makeStaffProfile({
      id: `STF-USER-${String(seq).padStart(3, '0')}`,
      employeeId: `EMP-${1000 + seq}`,
      fullName: `Staff Member ${seq}`,
      username: `staff.user.${seq}`,
      role,
      branchId,
      branchName,
      status: seq > 19 ? 'inactive' : 'active',
    });
  });

  const twoEmpDocs: Partial<PDFEmployee>[] = [
    {
      id: 'EMP-001',
      name: 'KANTHAN',
      role: 'branch_manager',
      branchId: 'BR-6805',
      status: 'active',
      createdAt: '2026-11-01',
      updatedAt: '2026-11-01',
    },
    {
      id: 'EMP-002',
      name: 'KAVIN',
      role: 'collection_agent',
      branchId: 'BR-7710',
      status: 'active',
      createdAt: '2026-11-01',
      updatedAt: '2026-11-01',
    },
  ];

  const merged23 = mergeEmployeeDirectory(staffRoster, twoEmpDocs, sampleBranches);
  assert(
    merged23.length === 23,
    `1. Merged directory shows all 23 distinct staff (21 staff_users + 2 employees, got ${merged23.length})`
  );
  assert(
    merged23.filter((e) => e.status === 'active').length === 21 &&
      merged23.filter((e) => e.status === 'suspended').length === 2,
    '   Status mapping preserves 21 Active and 2 Suspended (inactive staff accounts)'
  );

  // Test 2: Real EMP-001 (KANTHAN) & EMP-002 (KAVIN) preserved; genuine legacy mock names filtered
  assert(
    merged23.some((e) => e.id === 'EMP-001' && e.name === 'KANTHAN') &&
      merged23.some((e) => e.id === 'EMP-002' && e.name === 'KAVIN'),
    '2. Real EMP-001 (KANTHAN) & EMP-002 (KAVIN) are preserved'
  );

  const mockAndRealDocs: Partial<PDFEmployee>[] = [
    ...twoEmpDocs,
    { id: 'EMP-003', name: 'Sundaram', role: 'branch_manager', branchId: 'BR-01', status: 'active' },
    { id: 'EMP-004', name: 'Karthik Raja', role: 'credit_manager', branchId: 'BR-01', status: 'active' },
    { id: 'EMP-005', name: 'Priya Dharshini', role: 'collection_agent', branchId: 'BR-01', status: 'active' },
  ];
  const filteredMerge = mergeEmployeeDirectory([], mockAndRealDocs, sampleBranches);
  assert(
    filteredMerge.length === 2 &&
      isLegacyMockEmployee({ id: 'EMP-003', name: 'Sundaram' }) &&
      !isLegacyMockEmployee({ id: 'EMP-001', name: 'KANTHAN' }),
    '   Legacy mock person names (Sundaram, Karthik Raja, Priya Dharshini) rejected while real EMP-001..EMP-010 stay'
  );

  // Test 3: Overlap deduplication across staff_users + employees
  const kanthanStaff = makeStaffProfile({
    id: 'STF-KANTHAN',
    employeeId: 'EMP-2201',
    fullName: 'Kanthan',
    username: 'glfbmkanthan',
    mobile: '9876500111',
    email: 'kanthan@goldenleaf.finance',
    role: 'BRANCH_MANAGER',
    branchId: null,
    branchName: 'GOBI MAIN BRANCH',
    updatedAt: '2026-11-10T09:00:00.000Z',
  });
  const dedupMerged = mergeEmployeeDirectory(
    [kanthanStaff],
    [twoEmpDocs[0]],
    sampleBranches
  );
  assert(
    dedupMerged.length === 1 &&
      dedupMerged[0].source === 'both' &&
      dedupMerged[0].id === 'EMP-001' &&
      dedupMerged[0].staffProfileId === 'STF-KANTHAN' &&
      dedupMerged[0].employeeDocId === 'EMP-001' &&
      dedupMerged[0].username === 'glfbmkanthan' &&
      dedupMerged[0].phone === '9876500111',
    '3. Duplicate across staff_users & employees collapses into 1 unified entry keeping EMP-001, @username & phone'
  );

  // Test 4: Two distinct staff with different usernames and even identical employeeId stay separate
  const similarA = makeStaffProfile({
    id: 'STF-A',
    employeeId: 'EMP-5555',
    fullName: 'Suresh Kumar A',
    username: 'suresh.a',
    role: 'CRO',
    branchId: 'BR-01',
    branchName: 'Main Branch (Chennai)',
  });
  const similarB = makeStaffProfile({
    id: 'STF-B',
    employeeId: 'EMP-5555', // collision edge case
    fullName: 'Suresh B',
    username: 'suresh.b',
    role: 'CRO',
    branchId: 'BR-01',
    branchName: 'Main Branch (Chennai)',
  });
  const distinctTwo = mergeEmployeeDirectory([similarA, similarB], [], sampleBranches);
  assert(
    distinctTwo.length === 2 && distinctTwo[0].id !== distinctTwo[1].id,
    '4. Two distinct staff with different usernames (even with colliding employeeId) are both preserved with unique IDs'
  );

  // Test 5: Branch matching & Corporate HQ classification
  const gobiBranch = sampleBranches[1];
  const gobiByLowerName: PDFEmployee = {
    id: 'EMP-X',
    name: 'Test',
    role: 'branch_manager',
    branchId: 'gobi main branch',
    branchName: 'GOBI MAIN BRANCH',
    status: 'active',
    createdAt: '2026-11-01',
    updatedAt: '2026-11-01',
  };
  const gobiByCode: PDFEmployee = {
    id: 'EMP-Y',
    name: 'Test2',
    role: 'credit_manager',
    branchId: 'GL-BR-002',
    status: 'active',
    createdAt: '2026-11-01',
    updatedAt: '2026-11-01',
  };
  const adminHQ: PDFEmployee = {
    id: 'EMP-ADM-001',
    name: 'Karthikkannan D',
    role: 'admin',
    branchId: '',
    branchName: 'Corporate HQ (All Branches)',
    status: 'active',
    createdAt: '2026-01-01',
    updatedAt: '2026-01-01',
  };
  assert(
    doesEmployeeMatchBranch(gobiByLowerName, gobiBranch) &&
      doesEmployeeMatchBranch(gobiByCode, gobiBranch) &&
      !doesEmployeeMatchBranch(adminHQ, gobiBranch) &&
      isCorporateHQEmployee(adminHQ, sampleBranches),
    '5. Branch matching works case-insensitively across id/name/code & separates Corporate HQ staff'
  );

  // Test 6: Next Employee ID ignores 4-digit timestamp EMP codes
  const nextEmpId = generateNextEmployeeId([
    { id: 'EMP-001' },
    { id: 'EMP-002' },
    { id: 'EMP-8842' },
  ]);
  assert(
    nextEmpId === 'EMP-003',
    `6. generateNextEmployeeId returns EMP-003 without collision (got ${nextEmpId})`
  );

  // Test 7: fetchStaffUsersFromSupabase enriches null staff_users.branch_id from documents collection
  const originalFrom = (supabase as any).from;
  const staffTableRows = new Map<string, any>();
  const docTableRows = new Map<string, any>();

  (supabase as any).from = (table: string) => {
    let op: 'select' | 'upsert' | 'insert' | 'update' = 'select';
    let payload: any = null;
    const execute = async () => {
      if (op === 'select') {
        if (table === 'staff_users') {
          return {
            data: Array.from(staffTableRows.values()).filter((r) => r.deleted_at === null),
            error: null,
          };
        }
        if (table === 'documents') {
          return {
            data: Array.from(docTableRows.values())
              .filter((r) => r.is_deleted === false)
              .map((r) => ({ data: r.data })),
            error: null,
          };
        }
        return { data: [], error: null };
      }
      if (op === 'upsert' || op === 'insert') {
        const items = Array.isArray(payload) ? payload : [payload];
        for (const item of items) {
          if (table === 'staff_users') staffTableRows.set(item.id, { ...item });
          if (table === 'documents') docTableRows.set(item.id, { ...item });
        }
        return { data: items, error: null };
      }
      return { data: null, error: null };
    };
    const chain: any = {
      select: () => chain,
      is: () => chain,
      eq: () => chain,
      neq: () => chain,
      or: () => chain,
      in: () => chain,
      order: () => chain,
      upsert: (p: any) => {
        op = 'upsert';
        payload = p;
        return chain;
      },
      insert: (p: any) => {
        op = 'insert';
        payload = p;
        return chain;
      },
      update: (p: any) => {
        op = 'update';
        payload = p;
        return chain;
      },
      then: (resolve: any, reject?: any) => execute().then(resolve, reject),
    };
    return chain;
  };

  try {
    // Seed a legacy staff_users row where branch_id is null while documents holds branchName='GOBI MAIN BRANCH'
    staffTableRows.set('STF-LEGACY-NULL-BR', {
      id: 'STF-LEGACY-NULL-BR',
      full_name: 'Prakash Gobi',
      employee_id: 'EMP-9012',
      email: 'prakash@goldenleaf.finance',
      mobile: '9876543211',
      role: 'CRO',
      branch_id: null,
      username: 'glfcroprakash',
      password_hash: 'hash',
      status: 'active',
      must_change_password: false,
      created_by: 'Admin',
      created_at: '2026-11-15T10:00:00.000Z',
      updated_at: '2026-11-15T10:00:00.000Z',
      deleted_at: null,
    });
    docTableRows.set('STF-LEGACY-NULL-BR', {
      id: 'STF-LEGACY-NULL-BR',
      collection: 'staff_users',
      is_deleted: false,
      data: {
        id: 'STF-LEGACY-NULL-BR',
        fullName: 'Prakash Gobi',
        employeeId: 'EMP-9012',
        email: 'prakash@goldenleaf.finance',
        mobile: '9876543211',
        role: 'CRO',
        branchId: null,
        branchName: 'GOBI MAIN BRANCH',
        username: 'glfcroprakash',
        status: 'active',
        createdAt: '2026-11-15T10:00:00.000Z',
        updatedAt: '2026-11-15T10:00:00.000Z',
        deletedAt: null,
      },
    });

    // Also verify createOrUpdateStaffAccount resolves branchId when given branchName
    const createdWithBranchName = await createOrUpdateStaffAccount(
      {
        name: 'Murugan S',
        username: 'glfcromurugan',
        password: 'Password@123',
        role: 'collection_agent',
        branchName: 'GOBI MAIN BRANCH',
        status: 'active',
      },
      adminActor
    );
    invalidateQueryCache('staff:');
    const fetched = await fetchStaffUsersFromSupabase();
    const enrichedPrakash = fetched.find((p) => p.id === 'STF-LEGACY-NULL-BR');
    const fetchedMurugan = fetched.find((p) => p.id === createdWithBranchName.id);

    assert(
      Boolean(enrichedPrakash) &&
        enrichedPrakash!.branchId === 'BR-6805' &&
        enrichedPrakash!.branchName === 'GOBI MAIN BRANCH',
      '7a. fetchStaffUsersFromSupabase enriches null branch_id from documents(collection=staff_users)'
    );
    assert(
      Boolean(fetchedMurugan) &&
        fetchedMurugan!.branchId === 'BR-6805' &&
        fetchedMurugan!.branchName === 'GOBI MAIN BRANCH',
      '7b. createOrUpdateStaffAccount resolves branchId BR-6805 from branchName GOBI MAIN BRANCH'
    );
  } finally {
    (supabase as any).from = originalFrom;
    ls.clear();
    invalidateQueryCache();
  }

  // Test 8: getAssignableEnrolledEmployees includes BOTH newly enrolled & old enrolled staff, newest first, excluding relieved
  const refNowMs = Date.parse('2026-12-08T15:00:00.000Z');
  const newlyEnrolledStaff = makeStaffProfile({
    id: 'STF-NEW-001',
    employeeId: 'EMP-9901',
    fullName: 'Anitha New Joiner',
    username: 'glfcroanitha',
    role: 'CRO',
    branchId: 'BR-6805',
    branchName: 'GOBI MAIN BRANCH',
    createdAt: '2026-12-07T09:00:00.000Z',
    updatedAt: '2026-12-07T09:00:00.000Z',
  });
  const olderStaff = makeStaffProfile({
    id: 'STF-OLD-002',
    employeeId: 'EMP-1002',
    fullName: 'Bala Senior Officer',
    username: 'glfbmbala',
    role: 'BRANCH_MANAGER',
    branchId: 'BR-01',
    branchName: 'Main Branch (Chennai)',
    createdAt: '2026-08-10T09:00:00.000Z',
    updatedAt: '2026-08-10T09:00:00.000Z',
  });
  const legacyOldEmployees: Partial<PDFEmployee>[] = [
    {
      id: 'EMP-001',
      name: 'KANTHAN',
      role: 'branch_manager',
      branchId: 'BR-6805',
      status: 'active',
      createdAt: '2026-11-01',
      updatedAt: '2026-11-01',
    },
    {
      id: 'EMP-002',
      name: 'KAVIN',
      role: 'collection_agent',
      branchId: 'BR-7710',
      status: 'active',
      createdAt: '2026-11-01',
      updatedAt: '2026-11-01',
    },
    {
      id: 'EMP-099',
      name: 'Relieved Person',
      role: 'collection_agent',
      branchId: 'BR-01',
      status: 'RELIEVED (INACTIVE)',
      createdAt: '2026-06-01',
      updatedAt: '2026-06-01',
    },
  ];
  const combinedDirectory = mergeEmployeeDirectory(
    [olderStaff, newlyEnrolledStaff],
    legacyOldEmployees,
    sampleBranches
  );
  const candidates = getAssignableEnrolledEmployees(combinedDirectory, '', refNowMs);
  assert(
    candidates.length === 4 &&
      candidates[0].id === 'EMP-9901' &&
      candidates[0].isRecentlyEnrolled === true &&
      candidates.some((c) => c.id === 'EMP-001' && c.name === 'KANTHAN' && !c.isRecentlyEnrolled) &&
      candidates.some((c) => c.id === 'EMP-002' && c.name === 'KAVIN' && !c.isRecentlyEnrolled) &&
      candidates.some((c) => c.id === 'EMP-1002' && !c.isRecentlyEnrolled) &&
      !candidates.some((c) => c.status === 'RELIEVED (INACTIVE)'),
    '8. getAssignableEnrolledEmployees returns newly enrolled (flagged New at top) + older staff (KANTHAN/KAVIN), excluding Relieved'
  );

  // Test 9: getAssignableEnrolledEmployees filters cleanly across name, ID, @username & branch
  const byUsername = getAssignableEnrolledEmployees(combinedDirectory, '@glfcroanitha', refNowMs);
  const byUsernameClean = getAssignableEnrolledEmployees(combinedDirectory, 'glfcroanitha', refNowMs);
  const byLegacyId = getAssignableEnrolledEmployees(combinedDirectory, 'EMP-001', refNowMs);
  const byBranch = getAssignableEnrolledEmployees(combinedDirectory, 'SATHYAMANGALAM', refNowMs);
  assert(
    byUsername.length === 1 &&
      byUsername[0].name === 'Anitha New Joiner' &&
      byUsernameClean.length === 1 &&
      byUsernameClean[0].name === 'Anitha New Joiner' &&
      byLegacyId.length === 1 &&
      byLegacyId[0].name === 'KANTHAN' &&
      byBranch.length === 1 &&
      byBranch[0].name === 'KAVIN',
    '9. Enrolled picker filters accurately by name, ID, @username & branch'
  );

  // Test 10: validateEnrolledAssignment strictly blocks empty/dummy/un-enrolled IDs & accepts real enrolled staff
  const emptyCheck = validateEnrolledAssignment('', combinedDirectory);
  const dummyNameCheck = validateEnrolledAssignment('Dummy Person', combinedDirectory);
  const fakeIdCheck = validateEnrolledAssignment('EMP-FAKE-999', combinedDirectory);
  const relievedCheck = validateEnrolledAssignment('EMP-099', combinedDirectory);
  const validNewCheck = validateEnrolledAssignment('EMP-9901', combinedDirectory);
  const validLegacyCheck = validateEnrolledAssignment('EMP-001', combinedDirectory);
  assert(
    !emptyCheck.valid &&
      !dummyNameCheck.valid &&
      !fakeIdCheck.valid &&
      !relievedCheck.valid &&
      validNewCheck.valid &&
      validNewCheck.employee?.name === 'Anitha New Joiner' &&
      validLegacyCheck.valid &&
      validLegacyCheck.employee?.name === 'KANTHAN',
    '10. validateEnrolledAssignment rejects un-enrolled/dummy names/IDs and relieved accounts while accepting enrolled staff'
  );

  console.log('\n======================================================');
  console.log(` SUITE FINISHED: ${passed} passed, ${failed} failed`);
  console.log('======================================================\n');

  if (failed > 0) {
    process.exit(1);
  }
}

void runSuite();
