// ──────────────────────────────────────────────────
// Security Test Suite: Automatic Employee Deactivation After Final Relieving (15 Test Cases)
// Covers SARAVANAN (GLF/EXIT/2026/001), Token/Session Revocation, Forced Logout,
// Scheduled Future LWD Notice Period vs Effective Relieving, Attendance/Operations Blocks,
// Reactivation Lock, Historical Preservation & Offline Sync Rejection.
// ──────────────────────────────────────────────────

import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import Module from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

// Lightweight offline HS256 JWT + express stub so backend middleware runs under jiti cleanly
const jwtShim = {
  sign: (payload: Record<string, any>, secret: string) => {
    const header = Buffer.from(JSON.stringify({ alg: 'HS256', typ: 'JWT' })).toString('base64url');
    const body = Buffer.from(
      JSON.stringify({ ...payload, exp: Math.floor(Date.now() / 1000) + 7200 })
    ).toString('base64url');
    const sig = crypto.createHmac('sha256', secret).update(`${header}.${body}`).digest('base64url');
    return `${header}.${body}.${sig}`;
  },
  verify: (token: string, secret: string) => {
    const [h, b, s] = token.split('.');
    if (!h || !b || !s) throw new Error('Invalid JWT');
    const expected = crypto.createHmac('sha256', secret).update(`${h}.${b}`).digest('base64url');
    if (expected !== s) throw new Error('Invalid signature');
    return JSON.parse(Buffer.from(b, 'base64url').toString('utf8'));
  },
};

const jwtStubId = path.resolve(__dirname, '../node_modules/.stub-jsonwebtoken.js');
const expressStubId = path.resolve(__dirname, '../node_modules/.stub-express.js');
const reqCache = (require as any).cache as Record<string, any>;
if (!reqCache[jwtStubId]) {
  reqCache[jwtStubId] = { id: jwtStubId, filename: jwtStubId, loaded: true, exports: jwtShim };
}
if (!reqCache[expressStubId]) {
  reqCache[expressStubId] = { id: expressStubId, filename: expressStubId, loaded: true, exports: {} };
}
const origResolve = (Module as any)._resolveFilename;
(Module as any)._resolveFilename = function (
  request: string,
  parent: unknown,
  isMain: boolean,
  options: unknown
) {
  try {
    return origResolve.call(this, request, parent, isMain, options);
  } catch (err: any) {
    if (err?.code === 'MODULE_NOT_FOUND' && request === 'jsonwebtoken') return jwtStubId;
    if (err?.code === 'MODULE_NOT_FOUND' && request === 'express') return expressStubId;
    throw err;
  }
};

const lsMap = new Map<string, string>();
const ssMap = new Map<string, string>();
const dispatchedEvents: Array<{ type: string; detail?: any }> = [];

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
  key: (i: number) => Array.from(map.keys())[i] ?? null,
  get length() {
    return map.size;
  },
});

const localMock = makeStorage(lsMap);
const sessionMock = makeStorage(ssMap);
const eventListeners = new Map<string, Set<(ev: any) => void>>();

// Fail-fast offline fetch mock so sandbox tests never stall on network retries
(globalThis as any).fetch = () => Promise.reject(new Error('offline test environment'));

(globalThis as any).localStorage = localMock;
(globalThis as any).sessionStorage = sessionMock;
(globalThis as any).window = {
  localStorage: localMock,
  sessionStorage: sessionMock,
  dispatchEvent: (ev: any) => {
    dispatchedEvents.push({ type: ev?.type, detail: ev?.detail });
    const set = eventListeners.get(ev?.type);
    if (set) {
      for (const fn of set) fn(ev);
    }
    return true;
  },
  addEventListener: (type: string, fn: (ev: any) => void) => {
    if (!eventListeners.has(type)) eventListeners.set(type, new Set());
    eventListeners.get(type)!.add(fn);
  },
  removeEventListener: (type: string, fn: (ev: any) => void) => {
    eventListeners.get(type)?.delete(fn);
  },
  location: { pathname: '/', search: '', hash: '' },
};
(globalThis as any).CustomEvent = class MockCustomEvent {
  type: string;
  detail: any;
  constructor(type: string, init?: { detail?: any }) {
    this.type = type;
    this.detail = init?.detail;
  }
};

async function main() {
  const {
    createStaffProfile,
    authenticateStaffCredentials,
    getActiveStaffProfiles,
    updateStaffProfile,
    updateStaffStatus,
    resetStaffPassword,
  } = await import('../src/services/staffService');
  const {
    auditAndRemediateExistingRelievedEmployees,
    assertActiveEmployeeForOperation,
    checkUserAccessEligibility,
    executeAtomicRelievingDeactivation,
    getDeactivationAuditLogs,
    purgeClientAuthSessionForRevokedUser,
    subscribeToAccountRevocationEvents,
  } = await import('../src/services/employeeOffboardingSecurityService');
  const { resignationService, isResignationRelievedStatus } = await import(
    '../src/services/resignationService'
  );
  const {
    assignShiftsBulk,
    checkInEmployeeSession,
    checkOutEmployeeSession,
    getActiveAttendanceEmployees,
  } = await import('../src/services/hrAttendanceService');
  const { isAttendanceMarkedToday } = await import('../src/services/attendanceGateService');
  const { getBranchAssignableEmployees } = await import('../src/services/monitoringDataService');
  const { hasPermission } = await import('../src/types/auth.types');

  const backendAuthPath = '../../backend/src/middleware/authMiddleware';
  const backendOffboardingPath = '../../backend/src/controllers/offboardingSecurityController';

  const { authenticateToken, registerRevokedBackendAccount } = await import(
    /* @vite-ignore */ backendAuthPath
  );
  const {
    executeBackendRelievingOffboarding,
    isBackendRefreshTokenRevoked,
    registerBackendActiveSession,
  } = await import(/* @vite-ignore */ backendOffboardingPath);

  const adminActor: any = {
    uid: 'STF-001-ADMIN',
    employeeId: 'EMP-ADM-001',
    email: 'admin@goldenleaf.in',
    displayName: 'System Admin',
    customClaims: { role: 'admin', companyId: 'default' },
  };

  // Provision active CRO SARAVANAN + Notice-Period CRO + Active replacement CRO
  const saravananProfile = (
    await createStaffProfile(
      {
        fullName: 'SARAVANAN',
        employeeId: 'GLF-EMP-SARAVANAN',
        email: 'saravanan@goldenleaf.in',
        mobile: '9876543201',
        role: 'CRO',
        branchId: 'BR-6805',
        username: 'saravanan',
        password: 'CroUser@2026!',
        status: 'active',
      },
      adminActor
    )
  ).profile;

  const noticeEmpProfile = (
    await createStaffProfile(
      {
        fullName: 'PRIYA NOTICE',
        employeeId: 'GLF-EMP-NOTICE-02',
        email: 'priya.notice@goldenleaf.in',
        mobile: '9876543202',
        role: 'CRO',
        branchId: 'BR-6805',
        username: 'priya.notice',
        password: 'NoticeUser@2026!',
        status: 'active',
      },
      adminActor
    )
  ).profile;

  const activeEmpProfile = (
    await createStaffProfile(
      {
        fullName: 'LOKESH ACTIVE',
        employeeId: 'GLF-EMP-ACTIVE-03',
        email: 'lokesh@goldenleaf.in',
        mobile: '9876543203',
        role: 'CRO',
        branchId: 'BR-6805',
        username: 'lokesh',
        password: 'ActiveUser@2026!',
        status: 'active',
      },
      adminActor
    )
  ).profile;

  const saravananUser: any = {
    uid: saravananProfile.id,
    employeeId: saravananProfile.employeeId,
    email: saravananProfile.email,
    displayName: saravananProfile.fullName,
    customClaims: {
      role: 'collection_agent',
      branchId: 'BR-6805',
      branchName: 'GOBI MAIN BRANCH',
      tokenVersion: 1,
    },
  };

  let passed = 0;

  // Test Case 1: Active employee can access only authorized CRO modules
  {
    const loginRes = await authenticateStaffCredentials('saravanan', 'CroUser@2026!');
    assert.equal(loginRes.profile.employeeId, 'GLF-EMP-SARAVANAN');
    assert.equal(checkUserAccessEligibility(loginRes.authUser).allowed, true);
    assert.equal(hasPermission('collection_agent', 'collection:view'), true);
    assert.equal(hasPermission('collection_agent', 'payroll:initiate'), false);
    assert.equal(hasPermission('collection_agent', 'settings:manage'), false);
    passed++;
  }

  // Test Case 2: Employee serving notice period (future effective relieving date) retains authorized permissions
  {
    const noticeResig = resignationService.submitResignation({
      employeeId: noticeEmpProfile.employeeId,
      userUid: noticeEmpProfile.id,
      employeeName: noticeEmpProfile.fullName,
      designation: 'Customer Relationship Officer (CRO)',
      role: 'collection_agent',
      branchId: 'BR-6805',
      branchName: 'GOBI MAIN BRANCH',
      dateOfJoining: '2024-01-01',
      category: 'STANDARD_NOTICE',
      reason: 'Personal reasons',
      handoverNotes: 'Handover to Lokesh',
    });
    resignationService.reassignPortfolioAndApproveStage1(
      noticeResig.id,
      activeEmpProfile.employeeId,
      activeEmpProfile.fullName,
      'Murugan BM',
      'Cleared',
      undefined,
      'branch_manager',
      'EMP-BM-01',
      'uid-bm-01'
    );
    resignationService.approveStage2HR(
      noticeResig.id,
      'HR Officer',
      'Notice verified',
      false,
      'hr_payroll_manager',
      'EMP-HR-01',
      'uid-hr-01'
    );
    resignationService.approveStage3Admin(
      noticeResig.id,
      'Admin',
      'Approved stage 3',
      'admin',
      'EMP-ADM-001',
      'uid-adm-01'
    );
    const scheduled = resignationService.approveStage4HRFinal(
      noticeResig.id,
      'HR Final',
      'Scheduled for future LWD',
      'hr_payroll_manager',
      'EMP-HR-01',
      'uid-hr-01',
      { effectiveRelievingDate: '2099-01-15', scheduleForFutureLwd: true }
    );
    assert.equal(scheduled.status, 'SCHEDULED_RELIEVING');
    assert.equal(isResignationRelievedStatus(scheduled.status), false);

    const noticeLogin = await authenticateStaffCredentials('priya.notice', 'NoticeUser@2026!');
    assert.equal(checkUserAccessEligibility(noticeLogin.authUser).allowed, true);
    passed++;
  }

  // Test Case 3 & 4: HR finalizes effective relieving -> immediate deactivation & real-time forced logout across tabs/devices
  {
    let forcedLogoutTriggered = 0;
    let currentSessionUser: any = saravananUser;
    const unsubscribe = subscribeToAccountRevocationEvents(
      (lock) => {
        forcedLogoutTriggered += 1;
        purgeClientAuthSessionForRevokedUser(lock);
        currentSessionUser = null;
      },
      () => currentSessionUser
    );

    checkInEmployeeSession(
      {
        employeeId: saravananProfile.employeeId,
        employeeName: saravananProfile.fullName,
        branchId: 'BR-6805',
        role: 'CRO',
      },
      saravananUser
    );

    const sarResig = resignationService.submitResignation({
      employeeId: saravananProfile.employeeId,
      userUid: saravananProfile.id,
      employeeName: saravananProfile.fullName,
      designation: 'Customer Relationship Officer (CRO)',
      role: 'collection_agent',
      branchId: 'BR-6805',
      branchName: 'GOBI MAIN BRANCH',
      dateOfJoining: '2024-01-01',
      category: 'STANDARD_NOTICE',
      reason: 'Relocation',
      handoverNotes: 'Handover to lokesh',
    });
    resignationService.reassignPortfolioAndApproveStage1(
      sarResig.id,
      activeEmpProfile.employeeId,
      activeEmpProfile.fullName,
      'Murugan BM',
      'Accepted handover',
      undefined,
      'branch_manager',
      'EMP-BM-01',
      'uid-bm-01'
    );
    resignationService.approveStage2HR(
      sarResig.id,
      'HR Manager',
      'Cleared',
      false,
      'hr_payroll_manager',
      'EMP-HR-01',
      'uid-hr-01'
    );
    resignationService.approveStage3Admin(
      sarResig.id,
      'Murugan Admin',
      'Returned to HR Final',
      'admin',
      'EMP-ADM-001',
      'uid-adm-01'
    );

    const finalized = resignationService.approveStage4HRFinal(
      sarResig.id,
      'HR Final',
      'Final release granted',
      'hr_payroll_manager',
      'EMP-HR-01',
      'uid-hr-01'
    );
    assert.equal(finalized.status, 'FINAL_APPROVED_RELIEVED');
    assert.ok(forcedLogoutTriggered >= 1, 'Real-time forced logout event must fire immediately');
    assert.equal(currentSessionUser, null, 'Connected device session cleared immediately');
    assert.equal(checkUserAccessEligibility(saravananUser).allowed, false);
    unsubscribe();
    passed += 2;
  }

  // Test Case 5: Relieved employee login blocked across Username, Employee ID, Email, Mobile (and wrong password gives 401 without leak)
  {
    for (const idToken of [
      'saravanan',
      saravananProfile.employeeId,
      saravananProfile.email,
      saravananProfile.mobile,
    ]) {
      await assert.rejects(
        () => authenticateStaffCredentials(idToken, 'CroUser@2026!'),
        /ACCOUNT_DEACTIVATED_RELIEVED/i,
        `Login with identifier "${idToken}" must be blocked cleanly`
      );
    }
    await assert.rejects(
      () => authenticateStaffCredentials('saravanan', 'WrongPassword99!'),
      /401 Unauthorized: Invalid username or password/i,
      'Public invalid password failure must NOT expose confidential employment status'
    );
    passed++;
  }

  // Test Case 6 & 7: Backend JWT & Refresh token revocation rejects previously issued valid-signature tokens & direct APIs
  {
    registerBackendActiveSession({
      sessionId: 'sess-mobile-sar-1',
      uid: saravananProfile.id,
      employeeId: saravananProfile.employeeId,
      deviceType: 'ANDROID_APK',
      tokenVersion: 1,
      refreshTokenId: 'rt-sar-001',
      createdAt: new Date().toISOString(),
    });
    executeBackendRelievingOffboarding({
      employeeId: saravananProfile.employeeId,
      staffUid: saravananProfile.id,
      username: saravananProfile.username,
      email: saravananProfile.email,
      mobile: saravananProfile.mobile,
      employeeName: saravananProfile.fullName,
      resignationReference: 'GLF/EXIT/2026/001',
      effectiveRelievingDate: '2026-12-26',
      authorizedBy: 'EMP-HR-01',
    });

    assert.equal(isBackendRefreshTokenRevoked('rt-sar-001'), true);

    process.env.JWT_SECRET = 'golden-leaf-enterprise-test-secret-key-at-least-32-chars';
    const staleJwt = jwtShim.sign(
      {
        uid: saravananProfile.id,
        email: saravananProfile.email,
        role: 'collection_agent',
        branchId: 'BR-6805',
        employeeId: saravananProfile.employeeId,
        tokenVersion: 1,
        sessionId: 'sess-mobile-sar-1',
      },
      process.env.JWT_SECRET
    );

    let capturedStatus = 0;
    let capturedBody: any = null;
    let nextCalled = false;
    const mockReq: any = { headers: { authorization: `Bearer ${staleJwt}` } };
    const mockRes: any = {
      status: (s: number) => {
        capturedStatus = s;
        return mockRes;
      },
      json: (b: any) => {
        capturedBody = b;
        return mockRes;
      },
    };
    authenticateToken(mockReq, mockRes, () => {
      nextCalled = true;
    });
    assert.equal(nextCalled, false, 'Backend authenticateToken must NOT allow stale JWT through');
    assert.equal(capturedStatus, 403);
    assert.equal(capturedBody?.errorCode, 'EMPLOYEE_RELIEVED');
    registerRevokedBackendAccount({
      employeeId: saravananProfile.employeeId,
      minValidTokenVersion: 99,
      reason: 'EMPLOYEE_RELIEVED',
      relievedAt: new Date().toISOString(),
    });
    passed += 2;
  }

  // Test Case 8 & 9: Attendance/Operations blocked AND removed from active workforce & CRO lists
  {
    assert.equal(isAttendanceMarkedToday(saravananUser), false);
    assert.throws(
      () =>
        checkInEmployeeSession(
          { employeeId: saravananProfile.employeeId, role: 'CRO' },
          saravananUser
        ),
      /ACCOUNT_DISABLED|EMPLOYEE_RELIEVED/i
    );
    assert.throws(
      () =>
        checkOutEmployeeSession(
          { employeeId: saravananProfile.employeeId },
          saravananUser
        ),
      /ACCOUNT_DISABLED|EMPLOYEE_RELIEVED/i
    );
    assert.throws(
      () =>
        assignShiftsBulk(
          {
            employeeIds: [saravananProfile.employeeId],
            shiftId: 'SHIFT-GEN',
            effectiveFrom: '2026-12-27',
          },
          adminActor
        ),
      /403 Forbidden|relieved employee|does not exist/i
    );
    assert.throws(
      () => assertActiveEmployeeForOperation(saravananUser, 'Loan Disbursement'),
      /ACCOUNT_DISABLED/i
    );

    const activeStaff = getActiveStaffProfiles('admin');
    assert.equal(
      activeStaff.some((p) => p.employeeId === saravananProfile.employeeId),
      false,
      'Relieved employee excluded from active staff list'
    );
    const branchCros = getBranchAssignableEmployees('BR-6805', { fieldOfficersOnly: true });
    assert.equal(
      branchCros.some((e) => e.id === saravananProfile.employeeId),
      false,
      'Relieved employee excluded from active field officer dropdown'
    );
    const attMaster = getActiveAttendanceEmployees('hr_payroll_manager');
    assert.equal(
      attMaster.some((e: { employeeId: string }) => e.employeeId === saravananProfile.employeeId),
      false,
      'Relieved employee excluded from active attendance list'
    );
    passed += 2;
  }

  // Test Case 10: Historical records preserved & Reactivation via edit/toggle/password reset blocked
  {
    const allResignations = resignationService.getResignations('hr_payroll_manager');
    const sarHistory = allResignations.find((r) => r.employeeId === saravananProfile.employeeId);
    assert.ok(sarHistory && isResignationRelievedStatus(sarHistory.status), 'Resignation history preserved');

    const auditLogs = getDeactivationAuditLogs();
    assert.ok(
      auditLogs.some((a) => a.employeeId === saravananProfile.employeeId),
      'Security deactivation audit log recorded'
    );

    await assert.rejects(
      () => updateStaffProfile(saravananProfile.id, { fullName: 'Hack Reactivate' }, adminActor),
      /403 Forbidden/i
    );
    await assert.rejects(
      () => updateStaffStatus(saravananProfile.id, 'active', adminActor),
      /403 Forbidden/i
    );
    await assert.rejects(
      () => resetStaffPassword(saravananProfile.id, 'NewPass@2026!', adminActor),
      /403 Forbidden/i
    );
    passed++;
  }

  // Test Case 11 & 12: Existing relieved employees (e.g. legacy SARAVANAN GLF/EXIT/2026/001) remediated without harming active/notice staff
  {
    const legacyStaff = (
      await createStaffProfile(
        {
          fullName: 'SARAVANAN LEGACY',
          employeeId: 'GLF-EMP-LEGACY-01',
          email: 'legacy.sar@goldenleaf.in',
          mobile: '9876543299',
          role: 'CRO',
          branchId: 'BR-6805',
          username: 'legacy.sar',
          password: 'LegacyUser@2026!',
          status: 'active',
        },
        adminActor
      )
    ).profile;

    const existingResig = JSON.parse(localMock.getItem('glf_resignation_records_v2') || '[]');
    existingResig.push({
      id: 'GLF/EXIT/2026/999',
      employeeId: 'GLF-EMP-LEGACY-01',
      userUid: legacyStaff.id,
      employeeName: 'SARAVANAN LEGACY',
      role: 'collection_agent',
      branchId: 'BR-6805',
      branchName: 'GOBI MAIN BRANCH',
      finalLastWorkingDay: '2027-01-15',
      status: 'FINAL_APPROVED_RELIEVED',
      stage4: {
        isApproved: true,
        loginDeactivated: true,
        officialRelievingLetterRefNo: 'GLF/HR/REL/2026/999',
      },
    });
    localMock.setItem('glf_resignation_records_v2', JSON.stringify(existingResig));

    const remediation = auditAndRemediateExistingRelievedEmployees('AUDIT-RUN-1');
    assert.ok(remediation.remediatedIds.includes('GLF-EMP-LEGACY-01'));
    await assert.rejects(
      () => authenticateStaffCredentials('legacy.sar', 'LegacyUser@2026!'),
      /ACCOUNT_DEACTIVATED_RELIEVED/i
    );

    const activeCheck = await authenticateStaffCredentials('lokesh', 'ActiveUser@2026!');
    assert.equal(checkUserAccessEligibility(activeCheck.authUser).allowed, true);
    const noticeCheck = await authenticateStaffCredentials('priya.notice', 'NoticeUser@2026!');
    assert.equal(checkUserAccessEligibility(noticeCheck.authUser).allowed, true);
    passed += 2;
  }

  // Test Case 13 & 14: Offline replay rejected & Repeated deactivation calls stay idempotent
  {
    assert.throws(
      () => assertActiveEmployeeForOperation(saravananUser, 'Offline Collection Replay'),
      /ACCOUNT_DISABLED/i
    );
    const replay = executeAtomicRelievingDeactivation({
      employeeId: saravananProfile.employeeId,
      employeeName: saravananProfile.fullName,
      resignationReference: getDeactivationAuditLogs().find(
        (a) => a.employeeId === saravananProfile.employeeId
      )!.resignationReference,
      effectiveRelievingDate: '2026-12-26',
      authorizedBy: 'EMP-HR-01',
    });
    assert.equal(replay.alreadyProcessed, true);
    assert.equal(checkUserAccessEligibility(saravananUser).allowed, false);
    passed += 2;
  }

  // Test Case 15: AccountDeactivatedPage renders clean notice without internal navigation
  {
    const pageContent = fs.readFileSync(
      path.resolve(__dirname, '../src/modules/auth/AccountDeactivatedPage.tsx'),
      'utf8'
    );
    const routerContent = fs.readFileSync(
      path.resolve(__dirname, '../src/routes/AppRouter.tsx'),
      'utf8'
    );
    assert.ok(pageContent.includes('Account Deactivated'));
    assert.ok(pageContent.includes('Employment Status — Relieved'));
    assert.ok(
      pageContent.includes(
        'Your employment with Golden Leaf Finance has ended. Your employee account and application'
      )
    );
    assert.ok(!pageContent.includes('Sidebar') && !pageContent.includes('TopBar'));
    assert.ok(routerContent.includes('/account-deactivated'));
    passed++;
  }

  console.log(`ALL ${passed} EMPLOYEE EXIT DEACTIVATION SECURITY TEST CASES PASSED`);
  process.exit(0);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
