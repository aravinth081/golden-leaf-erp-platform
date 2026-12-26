// ──────────────────────────────────────────────────
// Golden Leaf Finance — Centralized Employee Management Lifecycle & Migration Tests
// Verifies Sidebar Consolidation, Reports Migration, Onboarding -> Attendance -> Leave ->
// Payroll -> KYC & Private Documents -> Performance -> 17-Step Exit (with LWD Guard) ->
// Account Deactivation & History Preservation + Backend RBAC
// ──────────────────────────────────────────────────

import assert from 'node:assert/strict';
import fs from 'node:fs';
import Module from 'node:module';
import path from 'node:path';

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

// Stub optional backend express/jsonwebtoken deps in frontend test runtime
const stubId = path.resolve(__dirname, '../node_modules/.stub-noop-emp.js');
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

import type { AuthUser } from '../src/types/auth.types';
import {
  ALL_EMPLOYEE_REPORT_CATALOG,
  addEmployeeGoal,
  addPerformanceReview,
  advanceExitWorkflowStep,
  buildEmployeeReportPayload,
  deleteEmployeeDocument,
  getEmployeeByIdUnified,
  getEmployeeLifecycleAuditLogs,
  getEmployeeManagementKPIs,
  getPerformanceWorkspaceData,
  getUnifiedEmployeeDirectory,
  initiateExitWorkflow,
  listEmployeeDocuments,
  onboardEmployeeUnified,
  reviewEmployeeDocument,
  transferEmployeeBranch,
  updateEmployeeDesignation,
  uploadEmployeeDocument,
} from '../src/services/hrEmployeeManagementService';
import {
  checkInEmployeeSession,
  checkOutEmployeeSession,
  getDailyAttendanceRegister,
} from '../src/services/hrAttendanceService';
import { submitLeaveODRequest, approveLeaveODRequest } from '../src/services/leaveService';
import { getEnrolledEmployees, initiateDraftPayrollRun } from '../src/services/hrPayrollService';

// eslint-disable-next-line @typescript-eslint/no-require-imports
const { requireEmployeeManagementPermission } = require('../../backend/src/middleware/authMiddleware');
// eslint-disable-next-line @typescript-eslint/no-require-imports
const {
  advanceExitWorkflow,
  initiateExitWorkflow: backendInitiateExit,
  listEmployeeDirectory: backendListDirectory,
  onboardEmployee: backendOnboard,
  uploadEmployeeDocument: backendUploadDoc,
} = require('../../backend/src/controllers/hrEmployeeController');

const srcRoot = path.resolve(__dirname, '../src');

const hrActor: AuthUser = {
  uid: 'uid-hr-vinayagam',
  employeeId: 'EMP-HR-099',
  email: 'vinayagam@goldenleaf.in',
  displayName: 'VINAYAGAM',
  photoURL: null,
  phoneNumber: null,
  emailVerified: true,
  customClaims: { role: 'hr_payroll_manager', companyId: 'GLF' },
};

const adminActor: AuthUser = {
  uid: 'uid-admin-01',
  employeeId: 'EMP-ADM-001',
  email: 'karthikkannan@goldenleaf.in',
  displayName: 'Karthikkannan D',
  photoURL: null,
  phoneNumber: null,
  emailVerified: true,
  customClaims: { role: 'admin', companyId: 'GLF' },
};

let passed = 0;
let failed = 0;

async function test(name: string, fn: () => void | Promise<void>) {
  try {
    await fn();
    console.log(`  ✓ ${name}`);
    passed++;
  } catch (err: any) {
    console.error(`  ✗ ${name}`);
    console.error(`    ${err?.message || err}`);
    failed++;
  }
}

(async () => {
  console.log('\n==============================================================');
  console.log(' CENTRALIZED EMPLOYEE MANAGEMENT LIFECYCLE TEST SUITE');
  console.log('==============================================================\n');

  await test('1. Sidebar places Employee Management with 15 submenus below HR Dashboard & removes Attendance Report from general Reports', () => {
    const sidebarSrc = fs.readFileSync(path.join(srcRoot, 'components/layout/Sidebar.tsx'), 'utf8');
    const hrStart = sidebarSrc.indexOf('// ── HR & PAYROLL FINANCE MANAGER');
    const bmStart = sidebarSrc.indexOf('// ── BRANCH MANAGER EXCLUSIVE NAVIGATION');
    const hrBlock = sidebarSrc.slice(hrStart, bmStart);

    const expectedSubmenus = [
      'Employee Directory',
      'Employee Onboarding',
      'Employee Master & KYC',
      'Live Attendance Dashboard',
      'Daily Attendance Register',
      'Monthly Attendance',
      'Attendance Correction',
      'Shift & Roster Management',
      'Leave Management',
      'Overtime Management',
      'Employee Documents',
      'Employee Performance',
      'Exit & Offboarding',
      'Employee Reports',
      'Attendance Reports',
    ];
    for (const label of expectedSubmenus) {
      assert.ok(hrBlock.includes(label), `HR Employee Management missing submenu: ${label}`);
    }

    assert.ok(hrBlock.indexOf("label: 'HR & Payroll Dashboard'") < hrBlock.indexOf("label: 'Employee Management'"));
    assert.ok(hrBlock.indexOf("label: 'Employee Management'") < hrBlock.indexOf("label: 'HR & Payroll Finance'"));
    assert.strictEqual(sidebarSrc.includes("path: '/reports/attendance'"), false, 'Standalone Attendance Report removed from general Reports sidebar across all roles');
    assert.strictEqual(hrBlock.includes('/daily-closing'), false, 'Daily Closing remains disabled for HR');

    const reportsPageSrc = fs.readFileSync(path.join(srcRoot, 'modules/reports/ReportsPage.tsx'), 'utf8');
    assert.strictEqual(reportsPageSrc.includes("id: 'attendance'"), false, 'Attendance Report removed from general ReportsPage card grid');

    const routerSrc = fs.readFileSync(path.join(srcRoot, 'routes/AppRouter.tsx'), 'utf8');
    assert.ok(routerSrc.includes("path: '/employee-management'"));
    assert.ok(routerSrc.includes("path: '/reports/attendance'"));
  });

  await test('2. Complete Onboarding -> Activation -> Duplicate Block -> Attendance, Leave & Payroll Visibility', async () => {
    localStorage.clear();
    const res = await onboardEmployeeUnified(
      {
        fullName: 'Deepika R',
        employeeId: 'EMP-501',
        email: 'deepika.r@goldenleaf.in',
        mobile: '9876543219',
        role: 'CRO',
        branchId: 'BR-6805',
        department: 'Field Operations & Collections',
        designation: 'Senior CRO',
        reportingManager: 'Murugan BM',
        joiningDate: '2026-12-01',
        employmentType: 'full_time',
        probationMonths: 6,
        costCenter: 'Collections',
        baseMonthly: 24000,
        panNumber: 'ABCDE9999K',
        aadhaarNumber: '987612345678',
        activateNow: true,
      },
      hrActor
    );
    assert.strictEqual(res.employeeId, 'EMP-501');

    // Duplicate ID/email/mobile prevented
    await assert.rejects(
      () =>
        onboardEmployeeUnified(
          {
            fullName: 'Deepika Duplicate',
            employeeId: 'EMP-501',
            email: 'other@goldenleaf.in',
            mobile: '9111111111',
            role: 'CRO',
            branchId: 'BR-6805',
            department: 'Operations',
            designation: 'CRO',
            reportingManager: 'BM',
            joiningDate: '2026-12-01',
            employmentType: 'full_time',
            probationMonths: 6,
            costCenter: 'Operations',
            baseMonthly: 20000,
          },
          hrActor
        ),
      /Duplicate Employee ID/
    );

    // Appears in Unified Directory, Payroll Enrolled Employees, and Live KPIs
    const dir = getUnifiedEmployeeDirectory('hr_payroll_manager');
    assert.ok(dir.some((e) => e.id === 'EMP-501' && e.name === 'Deepika R'));

    const payrollStaff = getEnrolledEmployees('hr_payroll_manager');
    assert.ok(payrollStaff.some((e) => e.id === 'EMP-501'));

    // Attendance Check-in / Check-out
    checkInEmployeeSession(
      {
        employeeId: 'EMP-501',
        employeeName: 'Deepika R',
        branchId: 'BR-6805',
        branchName: 'GOBI MAIN BRANCH',
        department: 'Field Operations & Collections',
        attendanceDate: '2026-12-26',
        timestampIso: '2026-12-26T09:20:00+05:30',
      },
      hrActor
    );
    checkOutEmployeeSession(
      { employeeId: 'EMP-501', attendanceDate: '2026-12-26', timestampIso: '2026-12-26T18:30:00+05:30' },
      hrActor
    );
    const reg = getDailyAttendanceRegister({ dateFrom: '2026-12-26', dateTo: '2026-12-26', actorRole: 'hr_payroll_manager' });
    assert.ok(reg.some((r) => r.employeeId === 'EMP-501' && r.totalWorkingMinutes > 0));

    // Leave request + BM approval
    const lv = submitLeaveODRequest({
      employeeId: 'EMP-501',
      employeeName: 'Deepika R',
      role: 'collection_agent',
      roleTitle: 'Customer Relationship Officer (CRO)',
      branchId: 'BR-6805',
      branchName: 'GOBI MAIN BRANCH',
      category: 'LEAVE',
      leaveType: 'Casual Leave (CL)',
      startDate: '2026-12-28',
      endDate: '2026-12-28',
      durationDays: 1,
      isHalfDay: false,
      reason: 'Personal work',
    });
    approveLeaveODRequest(lv.id, 'Murugan BM', 'branch_manager', 'Approved', 'EMP-BM-02');

    // Payroll draft runs using active onboarded employee
    const { run } = initiateDraftPayrollRun(
      '2026-12',
      [{ id: 'EMP-501', name: 'Deepika R', branchId: 'BR-02', role: 'collection_agent', designation: 'Senior CRO', baseMonthly: 24000 }],
      hrActor
    );
    assert.strictEqual(run.totalEmployees, 1);

    // Dashboard KPIs reflect active staff
    const { kpis } = getEmployeeManagementKPIs('hr_payroll_manager', 'all');
    assert.ok(kpis.totalEmployees >= 1);
    assert.ok(kpis.activeEmployees >= 1);
  });

  await test('3. Directory Branch Isolation, Branch Transfer, Designation Promotion, Docs & Performance (No Fake Scores)', () => {
    transferEmployeeBranch('EMP-501', 'BR-01', 'Expanding Chennai Main operations', hrActor);
    let emp = getEmployeeByIdUnified('EMP-501', 'hr_payroll_manager');
    assert.ok(emp && emp.branchId === 'BR-01');
    assert.strictEqual(emp.extended.transferHistory?.length, 1);

    updateEmployeeDesignation('EMP-501', 'Team Lead - CRO', 'Field Operations & Collections', 'Merit promotion', hrActor);
    emp = getEmployeeByIdUnified('EMP-501', 'hr_payroll_manager');
    assert.strictEqual(emp?.designation, 'Team Lead - CRO');

    // Private Document upload rejects public URLs
    assert.throws(
      () =>
        uploadEmployeeDocument(
          {
            employeeId: 'EMP-501',
            category: 'PAN Proof',
            title: 'PAN Scan',
            fileName: 'pan.pdf',
            mimeType: 'application/pdf',
            fileSizeBytes: 1200,
            privateRef: 'https://abc.supabase.co/storage/v1/object/public/docs/pan.pdf',
          },
          hrActor
        ),
      /public URLs/i
    );

    const doc = uploadEmployeeDocument(
      {
        employeeId: 'EMP-501',
        category: 'PAN Proof',
        title: 'PAN Card Verified Copy',
        fileName: 'pan.pdf',
        mimeType: 'application/pdf',
        fileSizeBytes: 2400,
        privateRef: 'data:application/pdf;base64,JVBERi0=',
      },
      hrActor
    );
    const verified = reviewEmployeeDocument(doc.id, 'verified', 'Matched with NSDL', hrActor);
    assert.strictEqual(verified.status, 'verified');
    deleteEmployeeDocument(doc.id, hrActor);
    assert.strictEqual(listEmployeeDocuments('hr_payroll_manager', 'EMP-501').length, 0);

    // Performance contains only actually recorded entries
    const perfEmpty = getPerformanceWorkspaceData('hr_payroll_manager', 'EMP-501');
    assert.strictEqual(perfEmpty.reviews.length, 0);
    addEmployeeGoal(
      {
        employeeId: 'EMP-501',
        employeeName: 'Deepika R',
        branchId: 'BR-01',
        title: 'Collection Efficiency',
        kpiMetric: 'On-time %',
        targetValue: '98%',
        achievedValue: '99%',
        dueDate: '2026-12-31',
        status: 'completed',
      },
      hrActor
    );
    addPerformanceReview(
      {
        employeeId: 'EMP-501',
        employeeName: 'Deepika R',
        branchId: 'BR-01',
        reviewPeriod: '2026-12',
        kpiScoreSummary: '99% recovery achieved',
        managerFeedback: 'Consistent leadership',
        rating: 5,
      },
      hrActor
    );
    const perfAfter = getPerformanceWorkspaceData('hr_payroll_manager', 'EMP-501');
    assert.strictEqual(perfAfter.goals.length, 1);
    assert.strictEqual(perfAfter.reviews.length, 1);
    assert.strictEqual(perfAfter.promotions.length, 1);
  });

  await test('4. 17-Step Exit Workflow Blocks Premature Deactivation, Completes FnF & Preserves History', () => {
    const exit = initiateExitWorkflow(
      {
        employeeId: 'EMP-501',
        exitType: 'Resignation',
        reason: 'Relocating to hometown',
        noticePeriodDays: 30,
        requestedLastWorkingDate: '2027-01-25',
      },
      hrActor
    );
    // Resignation initiation MUST NOT deactivate immediately
    let emp = getEmployeeByIdUnified('EMP-501', 'hr_payroll_manager');
    assert.notStrictEqual(emp?.employmentStatus, 'relieved');
    assert.strictEqual(exit.accountDeactivated, false);

    // Attempt premature deactivation fails
    assert.throws(
      () => advanceExitWorkflowStep(exit.id, { type: 'DEACTIVATE_ACCOUNT', todayDate: '2026-12-26' }, hrActor),
      /Cannot deactivate/
    );

    advanceExitWorkflowStep(exit.id, { type: 'HR_REVIEW' }, hrActor);
    advanceExitWorkflowStep(exit.id, { type: 'MANAGER_APPROVAL' }, hrActor);
    advanceExitWorkflowStep(exit.id, { type: 'WORK_HANDOVER', workHandoverTo: 'Kavin CRO' }, hrActor);
    advanceExitWorkflowStep(exit.id, { type: 'TOGGLE_ASSET', assetIndex: 0, returned: true }, hrActor);
    advanceExitWorkflowStep(exit.id, { type: 'TOGGLE_ASSET', assetIndex: 1, returned: true }, hrActor);
    advanceExitWorkflowStep(exit.id, { type: 'TOGGLE_ASSET', assetIndex: 2, returned: true }, hrActor);
    advanceExitWorkflowStep(exit.id, { type: 'DEPT_CLEARANCE', department: 'operations', cleared: true }, hrActor);
    advanceExitWorkflowStep(exit.id, { type: 'DEPT_CLEARANCE', department: 'itSecurity', cleared: true }, hrActor);
    advanceExitWorkflowStep(exit.id, { type: 'DEPT_CLEARANCE', department: 'financeAccounts', cleared: true }, hrActor);
    advanceExitWorkflowStep(exit.id, { type: 'DEPT_CLEARANCE', department: 'hr', cleared: true }, hrActor);
    advanceExitWorkflowStep(exit.id, { type: 'REVIEW_LEAVE_ATTENDANCE', leaveAdjustmentSummary: '1 CL used' }, hrActor);
    advanceExitWorkflowStep(exit.id, { type: 'CALCULATE_FNF' }, hrActor);
    advanceExitWorkflowStep(exit.id, { type: 'FINANCE_APPROVAL' }, hrActor);
    advanceExitWorkflowStep(exit.id, { type: 'EXIT_INTERVIEW', notes: 'Positive exit interview' }, hrActor);
    advanceExitWorkflowStep(exit.id, { type: 'ISSUE_LETTERS' }, hrActor);

    // Still blocked BEFORE LWD!
    assert.throws(
      () => advanceExitWorkflowStep(exit.id, { type: 'DEACTIVATE_ACCOUNT', todayDate: '2027-01-10' }, hrActor),
      /Last Working Date/
    );

    // Allowed ON/AFTER LWD
    const finalExit = advanceExitWorkflowStep(
      exit.id,
      { type: 'DEACTIVATE_ACCOUNT', todayDate: '2027-01-25' },
      adminActor
    );
    assert.strictEqual(finalExit.status, 'Exit Completed');
    assert.strictEqual(finalExit.accountDeactivated, true);
    assert.strictEqual(finalExit.steps.every((s) => s.completed), true);

    // History preserved after exit!
    emp = getEmployeeByIdUnified('EMP-501', 'hr_payroll_manager');
    assert.strictEqual(emp?.employmentStatus, 'relieved');
    assert.ok(getEmployeeLifecycleAuditLogs('hr_payroll_manager', 'EMP-501').length >= 4);
  });

  await test('5. All 22 Employee & Attendance Reports Execute Cleanly Across Dynamic Branch Scope', () => {
    assert.strictEqual(ALL_EMPLOYEE_REPORT_CATALOG.length, 22);
    for (const rep of ALL_EMPLOYEE_REPORT_CATALOG) {
      const payload = buildEmployeeReportPayload(rep.id, 'hr_payroll_manager', {
        branchId: 'all',
        dateFrom: '2026-12-26',
        dateTo: '2026-12-26',
        period: '2026-12',
        employeeId: 'EMP-501',
      });
      assert.ok(payload.title.length > 0);
      assert.ok(payload.headers.length >= 3);
    }
  });

  await test('6. Backend RBAC & Controllers Enforce Branch Scoping, Admin Invisibility, Private Docs & Exit Guards', () => {
    // Unauthorized role blocked from onboarding
    let croStatus = 0;
    requireEmployeeManagementPermission('employee:create')(
      { user: { uid: 'cro-1', email: 'cro@glf.in', role: 'collection_agent' } },
      { status: (s: number) => ({ json: () => { croStatus = s; } }) },
      () => {}
    );
    assert.strictEqual(croStatus, 403);

    // BM requesting another branch blocked with 403
    let bmCrossStatus = 0;
    requireEmployeeManagementPermission('employee:view')(
      { user: { uid: 'bm-2', email: 'bm@glf.in', role: 'branch_manager', branchId: 'BR-02' }, query: { branchId: 'BR-04' } },
      { status: (s: number) => ({ json: () => { bmCrossStatus = s; } }) },
      () => {}
    );
    assert.strictEqual(bmCrossStatus, 403);

    // Controller Onboard + Admin invisibility + Public Doc Block + LWD Deactivation Guard
    let createCode = 0;
    backendOnboard(
      {
        user: { uid: hrActor.uid, email: hrActor.email, role: 'hr_payroll_manager' },
        body: { fullName: 'Backend Staff', employeeId: 'EMP-BE-1', email: 'be@glf.in', mobile: '9998887776', branchId: 'BR-02' },
      },
      { status: (s: number) => { createCode = s; return { json: () => {} }; } }
    );
    assert.strictEqual(createCode, 201);

    let listJson: any = null;
    backendListDirectory(
      { user: { uid: hrActor.uid, email: hrActor.email, role: 'hr_payroll_manager' }, query: {} },
      { json: (j: any) => { listJson = j; } }
    );
    assert.strictEqual(listJson.data.some((d: any) => d.employeeId === 'EMP-ADM-001'), false);

    let pubDocStatus = 0;
    backendUploadDoc(
      {
        user: { uid: hrActor.uid, email: hrActor.email, role: 'hr_payroll_manager' },
        params: { employeeId: 'EMP-BE-1' },
        body: { category: 'PAN Proof', fileName: 'pan.pdf', privateRef: 'https://x.supabase.co/storage/v1/object/public/a/pan.pdf' },
      },
      { status: (s: number) => { pubDocStatus = s; return { json: () => {} }; } }
    );
    assert.strictEqual(pubDocStatus, 400);

    let exitObj: any = null;
    backendInitiateExit(
      {
        user: { uid: hrActor.uid, email: hrActor.email, role: 'hr_payroll_manager' },
        body: { employeeId: 'EMP-BE-1', exitType: 'Resignation', reason: 'Personal', requestedDate: '2026-12-26', approvedLastWorkingDate: '2027-01-25' },
      },
      { status: () => ({ json: (j: any) => { exitObj = j.data; } }) }
    );
    let earlyDeactCode = 0;
    advanceExitWorkflow(
      {
        user: { uid: hrActor.uid, email: hrActor.email, role: 'hr_payroll_manager' },
        params: { id: exitObj.id },
        body: { managerApproved: true, handoverCompleted: true, departmentClearanceDone: true, financeApproved: true, accountDeactivated: true, todayDate: '2026-12-26' },
      },
      { status: (s: number) => { earlyDeactCode = s; return { json: () => {} }; } }
    );
    assert.strictEqual(earlyDeactCode, 409);
  });

  console.log(`\nSUMMARY: ${passed} passed, ${failed} failed\n`);
  process.exit(failed > 0 ? 1 : 0);
})();
