// ──────────────────────────────────────────────────
// Golden Leaf Finance — Platform-Wide Extended Profile Iterable Fix Verification
// Verifies:
// 1. executeAtomicRelievingDeactivation persists glf_hr_employee_profiles_ext_v1 as an Array (never Record object)
// 2. Poisoned object-shaped glf_hr_employee_profiles_ext_v1 auto-migrates cleanly to Array on read
// 3. getUnifiedEmployeeDirectory & getEmployeeManagementKPIs succeed without "is not iterable" across all 5 roles
// ──────────────────────────────────────────────────

import assert from 'node:assert/strict';

const createMemoryStorage = () => {
  const store = new Map<string, string>();
  return {
    get length() {
      return store.size;
    },
    key: (idx: number) => Array.from(store.keys())[idx] ?? null,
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
  };
};

if (typeof (globalThis as any).window === 'undefined') {
  (globalThis as any).window = {
    innerWidth: 1280,
    localStorage: createMemoryStorage(),
    sessionStorage: createMemoryStorage(),
    dispatchEvent: () => true,
    addEventListener: () => {},
    removeEventListener: () => {},
  };
}
if (typeof (globalThis as any).localStorage === 'undefined') {
  (globalThis as any).localStorage = (globalThis as any).window.localStorage;
}
if (typeof (globalThis as any).sessionStorage === 'undefined') {
  (globalThis as any).sessionStorage = (globalThis as any).window.sessionStorage;
}

import {
  executeAtomicRelievingDeactivation,
  normalizeExtendedProfilesArray,
} from '../src/services/employeeOffboardingSecurityService';
import {
  HR_EMP_KEYS,
  getEmployeeManagementKPIs,
  getUnifiedEmployeeDirectory,
} from '../src/services/hrEmployeeManagementService';
import type { UserRole } from '../src/types';

const ls = (globalThis as any).localStorage;

// 1. Seed a poisoned object-shaped glf_hr_employee_profiles_ext_v1 (exact failure mode from production)
ls.setItem(
  HR_EMP_KEYS.EXTENDED_PROFILES,
  JSON.stringify({
    GLF001: {
      employeeId: 'GLF001',
      employmentStatus: 'relieved',
      relievingDate: '2027-01-15',
      updatedAt: '2026-12-27T06:26:33.909Z',
    },
    GLF007: {
      employeeId: 'GLF007',
      employmentStatus: 'relieved',
      relievingDate: '2027-01-15',
      updatedAt: '2026-12-27T06:26:33.912Z',
    },
  })
);

// 2. Verify getUnifiedEmployeeDirectory and getEmployeeManagementKPIs auto-heal and succeed across all 5 roles
const ROLES: UserRole[] = [
  'admin',
  'hr_payroll_manager',
  'branch_manager',
  'credit_manager',
  'collection_agent',
];

for (const role of ROLES) {
  const dir = getUnifiedEmployeeDirectory(role);
  assert.ok(Array.isArray(dir), `Directory must return array for ${role}`);
  const summary = getEmployeeManagementKPIs(role);
  assert.equal(typeof summary.kpis.totalEmployees, 'number');
}

// Verify localStorage was healed into an Array
const healedRaw = JSON.parse(ls.getItem(HR_EMP_KEYS.EXTENDED_PROFILES));
assert.ok(Array.isArray(healedRaw), 'EXTENDED_PROFILES must be auto-migrated to an Array');
assert.equal(healedRaw.length, 2);

// 3. Verify executeAtomicRelievingDeactivation keeps EXTENDED_PROFILES as an Array (never overwrites with Object)
executeAtomicRelievingDeactivation({
  employeeId: 'GLF099',
  employeeName: 'Test Relieved',
  resignationReference: 'GLF/EXIT/2026/099',
  effectiveRelievingDate: '2026-12-27',
  authorizedBy: 'TEST_AUDIT',
});

const afterDeactivation = JSON.parse(ls.getItem(HR_EMP_KEYS.EXTENDED_PROFILES));
assert.ok(Array.isArray(afterDeactivation), 'executeAtomicRelievingDeactivation must preserve Array shape');
assert.ok(afterDeactivation.some((x: any) => x.employeeId === 'GLF099'));
assert.ok(afterDeactivation.some((x: any) => x.employeeId === 'GLF001'));

// 4. Verify non-object/corrupted primitives migrate safely to []
assert.deepEqual(normalizeExtendedProfilesArray(null), []);
assert.deepEqual(normalizeExtendedProfilesArray('bad'), []);
assert.deepEqual(normalizeExtendedProfilesArray(42), []);

// 5. Verify directory still works after deactivation across all 5 roles
for (const role of ROLES) {
  const dir = getUnifiedEmployeeDirectory(role);
  assert.ok(Array.isArray(dir));
}

console.log('PASS: Extended profile iterable storage fix verified across all 5 roles.');
process.exit(0);
