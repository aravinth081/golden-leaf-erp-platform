// ──────────────────────────────────────────────────
// Golden Leaf Finance — HR Daily Branch Closing Removal & Future-Ready Feature Flag Tests
// Validates Sidebar, Route Guards, Component Guards, Backend Middleware,
// Feature Flag Re-enabling, Notification Filtering, Historical Data & Core HR Workflows
// ──────────────────────────────────────────────────

import assert from 'node:assert';
import fs from 'node:fs';
import Module from 'node:module';
import path from 'node:path';
import {
  ROLE_PERMISSIONS,
  canRoleAccessDailyClosing,
  hasPermission,
  type AuthUser,
} from '../src/types/auth.types';
import {
  ROLE_FEATURE_FLAGS,
  assertDailyClosingAccessForRole,
  filterClosingNotificationsForRole,
  isDailyClosingEnabledForRole,
} from '../src/utils/featureFlags';
import {
  HR_ATT_KEYS,
  checkInEmployeeSession,
  checkOutEmployeeSession,
  getHRAttendanceNotifications,
} from '../src/services/hrAttendanceService';
import { initiateDraftPayrollRun } from '../src/services/hrPayrollService';

// Backend dependencies (express / jsonwebtoken) are optional when running frontend unit tests offline.
const stubId = path.resolve(__dirname, '../node_modules/.stub-noop.js');
const reqCache = require.cache as Record<string, any>;
if (!reqCache[stubId]) {
  reqCache[stubId] = { id: stubId, filename: stubId, loaded: true, exports: {} };
}
const origResolve = (Module as any)._resolveFilename;
(Module as any)._resolveFilename = function (request: string, parent: unknown, isMain: boolean, options: unknown) {
  try {
    return origResolve.call(this, request, parent, isMain, options);
  } catch (err: any) {
    if (err?.code === 'MODULE_NOT_FOUND' && (request === 'jsonwebtoken' || request === 'express')) {
      return stubId;
    }
    throw err;
  }
};

// eslint-disable-next-line @typescript-eslint/no-require-imports
const {
  BACKEND_FEATURE_FLAGS,
  isBackendDailyClosingEnabledForRole,
  requireDailyClosingAccess,
} = require('../../backend/src/middleware/authMiddleware');

if (typeof globalThis.localStorage === 'undefined') {
  const store: Record<string, string> = {};
  (globalThis as any).localStorage = {
    getItem: (k: string) => (k in store ? store[k] : null),
    setItem: (k: string, v: string) => {
      store[k] = String(v);
    },
    removeItem: (k: string) => {
      delete store[k];
    },
    clear: () => {
      for (const k of Object.keys(store)) delete store[k];
    },
  };
}
if (typeof (globalThis as any).window === 'undefined') {
  (globalThis as any).window = {
    localStorage: globalThis.localStorage,
    dispatchEvent: () => true,
    addEventListener: () => {},
    removeEventListener: () => {},
  };
}

let passed = 0;
let failed = 0;

function test(name: string, fn: () => void) {
  try {
    fn();
    console.log(`  ✓ ${name}`);
    passed++;
  } catch (err: any) {
    console.error(`  ✗ ${name}`);
    console.error(`    ${err?.message || err}`);
    failed++;
  }
}

const srcRoot = path.resolve(__dirname, '../src');

const hrVinayagam: AuthUser = {
  uid: 'uid-hr-vinayagam',
  employeeId: 'EMP-HR-099',
  email: 'vinayagam@goldenleaf.in',
  displayName: 'VINAYAGAM',
  photoURL: null,
  phoneNumber: null,
  emailVerified: true,
  customClaims: { role: 'hr_payroll_manager', companyId: 'GLF' },
};

console.log('\n======================================================');
console.log(' HR DAILY CLOSING REMOVAL & FUTURE-READY GUARD TESTS');
console.log('======================================================\n');

test('1. Role-based feature flag disables Daily Closing for HR while preserving BM, Admin, Accountant & Auditor', () => {
  assert.strictEqual(ROLE_FEATURE_FLAGS.hrDailyClosingEnabled, false);
  assert.strictEqual(isDailyClosingEnabledForRole('hr_payroll_manager'), false);
  assert.strictEqual(isDailyClosingEnabledForRole('HR'), false);
  assert.strictEqual(canRoleAccessDailyClosing('hr_payroll_manager'), false);
  assert.throws(
    () => assertDailyClosingAccessForRole('hr_payroll_manager', 'Confirm Daily Closing'),
    /403 Forbidden/
  );

  // Authorized roles retain full access
  for (const r of ['admin', 'super_admin', 'branch_manager', 'area_manager', 'accountant', 'auditor']) {
    assert.strictEqual(isDailyClosingEnabledForRole(r), true, `${r} must preserve Daily Closing`);
  }

  // Future-ready re-enable toggle works cleanly without rebuilding
  assert.strictEqual(isDailyClosingEnabledForRole('hr_payroll_manager', { hrDailyClosingEnabled: true }), true);
  assert.doesNotThrow(() =>
    assertDailyClosingAccessForRole('hr_payroll_manager', 'Confirm Daily Closing', { hrDailyClosingEnabled: true })
  );
});

test('2. HR role permissions & VINAYAGAM user never grant Daily Closing or Branch Manager Closing Authority', () => {
  const hrPerms = ROLE_PERMISSIONS.hr_payroll_manager;
  assert.strictEqual(hrPerms.includes('daily_closing:view'), false);
  assert.strictEqual(hrPerms.includes('daily_closing:manage'), false);
  assert.strictEqual(hasPermission('hr_payroll_manager', 'daily_closing:manage'), false);
  assert.strictEqual(hasPermission('branch_manager', 'daily_closing:manage'), true);

  assert.strictEqual(isDailyClosingEnabledForRole(hrVinayagam.customClaims.role), false);
  assert.strictEqual(isBackendDailyClosingEnabledForRole(hrVinayagam.customClaims.role), false);
});

test('3. Sidebar removes Daily Closing from HR, prioritizes Employee Attendance Management, & skips closing prefetch', () => {
  const sidebarSrc = fs.readFileSync(path.join(srcRoot, 'components/layout/Sidebar.tsx'), 'utf8');

  // Extract HR navigation block inside Sidebar.tsx
  const hrStart = sidebarSrc.indexOf('// ── HR & PAYROLL FINANCE MANAGER');
  const bmStart = sidebarSrc.indexOf('// ── BRANCH MANAGER EXCLUSIVE NAVIGATION');
  assert.ok(hrStart > 0 && bmStart > hrStart);
  const hrSidebarBlock = sidebarSrc.slice(hrStart, bmStart);

  assert.strictEqual(hrSidebarBlock.includes('/daily-closing'), false, 'HR sidebar must not contain /daily-closing');
  assert.strictEqual(hrSidebarBlock.includes('/total-group-closing'), false, 'HR sidebar must not contain /total-group-closing');
  assert.strictEqual(hrSidebarBlock.includes('/collections/eod'), false, 'HR sidebar must not contain /collections/eod');
  assert.ok(hrSidebarBlock.includes("label: 'Employee Management'"), 'Centralized Employee Management menu present for HR');
  assert.ok(
    hrSidebarBlock.indexOf("label: 'Employee Management'") < hrSidebarBlock.indexOf("label: 'HR & Payroll Finance'"),
    'Employee Management appears directly above HR & Payroll Finance'
  );

  // Branch Manager sidebar preserves Daily Closing
  const bmBlock = sidebarSrc.slice(bmStart);
  assert.ok(bmBlock.includes("'/daily-closing'"));
  // HR priority prefetch does not preload closing routes
  assert.ok(sidebarSrc.includes("hr_payroll_manager: ["));
  assert.ok(!sidebarSrc.includes("hr_payroll_manager: ['hr-payroll', 'attendance', 'admin/compensation']"));
});

test('4. AppRouter & Page components enforce direct URL denial + /dashboard redirect for HR', () => {
  const routerSrc = fs.readFileSync(path.join(srcRoot, 'routes/AppRouter.tsx'), 'utf8');
  for (const routeToken of ['/daily-closing', '/daily-branch-closing', '/day-closing', '/branch-closing', '/end-of-day-closing', '/total-group-closing', '/collections/eod', '/admin/eod']) {
    assert.ok(routerSrc.includes(`path: '${routeToken}'`), `Route ${routeToken} preserved/guarded`);
  }

  for (const fileRel of [
    'modules/collection/DailyClosingPage.tsx',
    'modules/collection/TotalGroupClosingPage.tsx',
    'modules/collection/EODPage.tsx',
  ]) {
    const src = fs.readFileSync(path.join(srcRoot, fileRel), 'utf8');
    assert.ok(src.includes('isDailyClosingEnabledForRole'), `${fileRel} enforces role feature flag`);
    assert.ok(src.includes('<Navigate to="/dashboard" replace />'), `${fileRel} redirects disabled HR role`);
  }

  // Verify hardcoded "Role: Branch Manager" label was replaced with dynamic role display
  const dailyClosingSrc = fs.readFileSync(path.join(srcRoot, 'modules/collection/DailyClosingPage.tsx'), 'utf8');
  assert.strictEqual(dailyClosingSrc.includes('>Role: Branch Manager<'), false);
});

test('5. Backend middleware & Express routes return 403 Forbidden for HR Daily Closing while preserving BM & Admin', () => {
  assert.strictEqual(BACKEND_FEATURE_FLAGS.hrDailyClosingEnabled, false);
  assert.strictEqual(isBackendDailyClosingEnabledForRole('hr_payroll_manager'), false);
  assert.strictEqual(isBackendDailyClosingEnabledForRole('hr_payroll_manager', { hrDailyClosingEnabled: true }), true);

  const mw = requireDailyClosingAccess('Daily Branch Closing');

  let hrStatus = 0;
  let hrJson: any = null;
  let hrNextCalled = false;
  mw(
    { user: { uid: 'uid-hr-vinayagam', email: 'vinayagam@goldenleaf.in', role: 'hr_payroll_manager' } } as any,
    {
      status: (s: number) => {
        hrStatus = s;
        return {
          json: (j: any) => {
            hrJson = j;
          },
        };
      },
    } as any,
    () => {
      hrNextCalled = true;
    }
  );
  assert.strictEqual(hrStatus, 403);
  assert.strictEqual(hrNextCalled, false);
  assert.ok(String(hrJson?.error || '').includes('403 Forbidden'));

  let bmNextCalled = false;
  mw(
    { user: { uid: 'bm-01', email: 'bm@goldenleaf.in', role: 'branch_manager', branchId: 'BR-01' } } as any,
    {} as any,
    () => {
      bmNextCalled = true;
    }
  );
  assert.strictEqual(bmNextCalled, true);

  const hrRoutesSrc = fs.readFileSync(path.resolve(__dirname, '../../backend/src/routes/hrRoutes.ts'), 'utf8');
  assert.ok(hrRoutesSrc.includes("router.all('/daily-closing'"));
  assert.ok(hrRoutesSrc.includes("router.all('/eod'"));
});

test('6. Daily Closing notifications & alerts are suppressed for HR without deleting stored records', () => {
  const sampleNotifs = [
    { id: '1', eventType: 'LATE_CHECK_IN', title: 'Late Check-in: Kavitha', message: '20m late', targetPath: '/hr-attendance/late-early', createdAt: '2026-12-26T09:15:00Z' },
    { id: '2', eventType: 'DAILY_CLOSING', title: 'Pending Daily Closing', message: 'Branch day not closed', targetPath: '/daily-closing', createdAt: '2026-12-26T09:30:00Z' },
    { id: '3', eventType: 'BRANCH_CLOSING_REMINDER', title: 'End-of-Day Closing Alert', message: 'Overdue closing alert', targetPath: '/collections/eod', createdAt: '2026-12-26T09:45:00Z' },
  ];

  const hrVisible = filterClosingNotificationsForRole(sampleNotifs, 'hr_payroll_manager');
  assert.strictEqual(hrVisible.length, 1);
  assert.strictEqual(hrVisible[0].id, '1');

  const bmVisible = filterClosingNotificationsForRole(sampleNotifs, 'branch_manager');
  assert.strictEqual(bmVisible.length, 3);

  // Store notifications in HR notification store & verify getHRAttendanceNotifications filters them
  localStorage.setItem(HR_ATT_KEYS.NOTIFICATIONS, JSON.stringify(sampleNotifs));
  const hrLoaded = getHRAttendanceNotifications('hr_payroll_manager');
  assert.strictEqual(hrLoaded.length, 1);
  assert.strictEqual(hrLoaded[0].eventType, 'LATE_CHECK_IN');
});

test('7. Historical Daily Closing records remain preserved & HR Attendance/Payroll run without requiring Daily Closing', () => {
  const historicalClosings = [
    { closingId: 'DC-HIST-01', branchId: 'BR-01', closingDate: '2026-12-20', status: 'CONFIRMED', totalCollections: 45000 },
  ];
  localStorage.setItem('glf_daily_closings', JSON.stringify(historicalClosings));

  // HR Check-in -> Check-out & Payroll draft initiation execute cleanly without Daily Closing dependency
  checkInEmployeeSession(
    {
      employeeId: 'EMP-TEST-HR-WORK',
      employeeName: 'Anitha K',
      branchId: 'BR-01',
      branchName: 'Main Branch',
      department: 'Operations',
      attendanceDate: '2026-12-26',
      timestampIso: '2026-12-26T09:30:00+05:30',
    },
    hrVinayagam
  );
  const out = checkOutEmployeeSession(
    {
      employeeId: 'EMP-TEST-HR-WORK',
      attendanceDate: '2026-12-26',
      timestampIso: '2026-12-26T18:30:00+05:30',
    },
    hrVinayagam
  );
  assert.strictEqual(out.totalWorkMinutes, 540);

  const { run } = initiateDraftPayrollRun(
    '2026-12',
    [
      {
        id: 'EMP-TEST-HR-WORK',
        name: 'Anitha K',
        branchId: 'BR-01',
        role: 'credit_manager',
        designation: 'Credit Manager',
        baseMonthly: 30000,
        lopDays: 0,
      },
    ],
    hrVinayagam
  );
  assert.strictEqual(run.status, 'draft');

  // Historical closing data completely untouched
  const storedClosings = JSON.parse(localStorage.getItem('glf_daily_closings') || '[]');
  assert.strictEqual(storedClosings.length, 1);
  assert.strictEqual(storedClosings[0].closingId, 'DC-HIST-01');
});

console.log(`\nSUMMARY: ${passed} passed, ${failed} failed\n`);
process.exit(failed > 0 ? 1 : 0);
