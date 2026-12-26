// ──────────────────────────────────────────────────
// Comprehensive Security & Workflow Test Suite:
// Admin-Only Employee Onboarding & Automated Official Offer Letter Generation
// Covers Frontend Services, Backend Express Controllers/Middleware, A4 PDF Generator,
// Payroll Annexure A Sync, Digital KYC Vault, Public QR Verification & Audit Trail.
// ──────────────────────────────────────────────────

import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import Module from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

// Stub express & jsonwebtoken so backend controllers/middleware load under jiti cleanly
const jwtShim = {
  sign: (payload: Record<string, any>, secret: string) => {
    const header = Buffer.from(JSON.stringify({ alg: 'HS256', typ: 'JWT' })).toString('base64url');
    const body = Buffer.from(JSON.stringify({ ...payload, exp: Math.floor(Date.now() / 1000) + 7200 })).toString('base64url');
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
if (!reqCache[jwtStubId]) reqCache[jwtStubId] = { id: jwtStubId, filename: jwtStubId, loaded: true, exports: jwtShim };
if (!reqCache[expressStubId]) reqCache[expressStubId] = { id: expressStubId, filename: expressStubId, loaded: true, exports: {} };

const origResolve = (Module as any)._resolveFilename;
(Module as any)._resolveFilename = function (request: string, parent: unknown, isMain: boolean, options: unknown) {
  try {
    return origResolve.call(this, request, parent, isMain, options);
  } catch (err: any) {
    if (err?.code === 'MODULE_NOT_FOUND' && request === 'jsonwebtoken') return jwtStubId;
    if (err?.code === 'MODULE_NOT_FOUND' && request === 'express') return expressStubId;
    throw err;
  }
};

// In-memory browser storage polyfill for deterministic isolated execution
const lsMap = new Map<string, string>();
const makeStorage = (map: Map<string, string>) => ({
  getItem: (k: string) => (map.has(k) ? map.get(k)! : null),
  setItem: (k: string, v: string) => { map.set(k, String(v)); },
  removeItem: (k: string) => { map.delete(k); },
  clear: () => { map.clear(); },
});

(globalThis as any).window = {
  localStorage: makeStorage(lsMap),
  sessionStorage: makeStorage(new Map<string, string>()),
  location: { origin: 'https://erp.goldenleaf.finance' },
  addEventListener: () => {},
  removeEventListener: () => {},
  dispatchEvent: () => true,
};
(globalThis as any).localStorage = (globalThis as any).window.localStorage;
(globalThis as any).CustomEvent = class CustomEvent {
  type: string;
  detail: unknown;
  constructor(type: string, init?: { detail?: unknown }) {
    this.type = type;
    this.detail = init?.detail;
  }
};

function makeRes() {
  const res: any = {
    statusCode: 200,
    headers: {} as Record<string, string>,
    body: undefined as any,
    status(code: number) {
      this.statusCode = code;
      return this;
    },
    setHeader(k: string, v: string) {
      this.headers[k] = v;
    },
    json(data: any) {
      this.body = data;
      return this;
    },
    send(data: any) {
      this.body = data;
      return this;
    },
  };
  return res;
}

async function run() {
  console.log('Running Admin-Only Employee Onboarding & Offer Letter Automation Test Suite...\n');

  const { ROLE_PERMISSIONS } = await import('../src/types/auth.types');
  const { createOrUpdateStaffAccount } = await import('../src/services/staffService');
  const { getActiveSalary, getEmployeeDocVault } = await import('../src/services/hrPayrollService');
  const {
    onboardEmployeeUnified,
    getEmployeeActionPermissions,
    listEmployeeDocuments,
  } = await import('../src/services/hrEmployeeManagementService');
  const { executeAtomicRelievingDeactivation } = await import('../src/services/employeeOffboardingSecurityService');
  const {
    createAdminOnboardingEmployee,
    verifyOnboardingKycAndBgv,
    approveOnboardingAndTriggerOffer,
    reviseOfficialOfferLetter,
    revokeOfficialOfferLetter,
    resendOfficialOfferEmail,
    respondToOfferAsCandidate,
    activateOnboardedEmployeeAccount,
    verifyOfferByTokenFrontend,
    getOnboardingAuditLogs,
    getOfferEmailLogs,
  } = await import('../src/services/onboardingOfferService');

  const backendAuthPath = '../../backend/src/middleware/authMiddleware';
  const backendOnboardingPath = '../../backend/src/controllers/onboardingOfferController';
  const backendHrEmpPath = '../../backend/src/controllers/hrEmployeeController';
  const backendAuth = await import(/* @vite-ignore */ backendAuthPath);
  const backendOnboarding = await import(/* @vite-ignore */ backendOnboardingPath);
  const backendHrEmp = await import(/* @vite-ignore */ backendHrEmpPath);

  const adminActor: any = {
    uid: 'ADM-001',
    employeeId: 'EMP-ADM-001',
    displayName: 'Karthikkannan D',
    email: 'admin@goldenleaf.finance',
    customClaims: { role: 'admin', branchId: 'ALL' },
  };
  const hrActor: any = {
    uid: 'HR-001',
    employeeId: 'GLF-HR-01',
    displayName: 'Meera HR',
    email: 'hr@goldenleaf.finance',
    customClaims: { role: 'hr_payroll_manager', branchId: 'ALL' },
  };
  const bmActor: any = {
    uid: 'BM-001',
    employeeId: 'GLF-BM-01',
    displayName: 'Murugan BM',
    email: 'bm@goldenleaf.finance',
    customClaims: { role: 'branch_manager', branchId: 'GL-BR-002' },
  };

  // Seed a branch in localStorage
  localStorage.setItem(
    'glf_branches_master',
    JSON.stringify([
      { id: 'GL-BR-002', code: 'GL-BR-002', name: 'GOBI MAIN BRANCH', manager: 'Murugan' },
      { id: 'GL-BR-001', code: 'GL-BR-001', name: 'Main Branch - Anna Nagar', manager: 'Arjun' },
    ])
  );

  // Test 1: RBAC matrix & permission helpers block HR creation/offer approval
  assert.equal(ROLE_PERMISSIONS.hr_payroll_manager.includes('employee:create'), false, 'HR must NOT have employee:create');
  assert.equal(ROLE_PERMISSIONS.hr_payroll_manager.includes('employee:onboarding'), false, 'HR must NOT have employee:onboarding');
  assert.equal(ROLE_PERMISSIONS.hr_payroll_manager.includes('employee:transfer'), false, 'HR must NOT have employee:transfer');
  assert.equal(ROLE_PERMISSIONS.hr_payroll_manager.includes('offer_letter:view'), true, 'HR can track offer letters');

  const hrPerms = getEmployeeActionPermissions('hr_payroll_manager');
  assert.equal(hrPerms.canOnboard, false);
  assert.equal(hrPerms.canApproveOnboardingAndOffer, false);
  assert.equal(hrPerms.canIssueOrRevokeOfferLetter, false);
  assert.equal(hrPerms.canActivateEmployeeAccount, false);
  assert.equal(hrPerms.canViewOfferLetters, true);
  assert.equal(hrPerms.canVerifyKYC, true);

  // Test 2: HR & BM blocked at service layer for employee creation, role assignment & offer approval
  await assert.rejects(
    () =>
      createAdminOnboardingEmployee(
        {
          fullName: 'Unauthorized HR Hire',
          mobile: '9876543210',
          email: 'unauth@goldenleaf.finance',
          residentialAddress: 'Chennai',
          branchId: 'GL-BR-002',
          department: 'Operations',
          designation: 'CRO',
          role: 'CRO',
          employmentType: 'full_time',
          joiningDate: '2026-12-26',
          probationMonths: 6,
          noticePeriodDays: 30,
          baseMonthly: 18000,
        },
        hrActor
      ),
    /403 Forbidden/
  );

  await assert.rejects(
    () =>
      onboardEmployeeUnified(
        {
          fullName: 'Legacy Path Test',
          email: 'legacy@goldenleaf.finance',
          mobile: '9988776655',
          role: 'CRO',
          branchId: 'GL-BR-002',
          department: 'Operations',
          designation: 'CRO',
          reportingManager: 'Murugan',
          joiningDate: '2026-12-26',
          employmentType: 'full_time',
          probationMonths: 6,
          costCenter: 'Operations',
          baseMonthly: 18000,
        },
        hrActor
      ),
    /403 Forbidden/
  );

  await assert.rejects(
    () =>
      createOrUpdateStaffAccount(
        {
          username: 'sneaky.user',
          fullName: 'Sneaky Hire',
          role: 'CREDIT_MANAGER',
          branchId: 'GL-BR-002',
        } as any,
        bmActor
      ),
    /403 Forbidden/
  );

  // Test 3: Backend controller & route guards return 403 for HR direct API calls
  {
    const reqHR: any = {
      user: { uid: 'HR-001', role: 'hr_payroll_manager', branchId: 'ALL' },
      body: {
        fullName: 'Direct API HR Hire',
        email: 'directhr@goldenleaf.finance',
        mobile: '9876500001',
        branchId: 'GL-BR-002',
      },
      params: {},
    };
    const res1 = makeRes();
    backendOnboarding.createOnboardingEmployee(reqHR, res1);
    assert.equal(res1.statusCode, 403, 'Backend onboarding create must return 403 for HR');

    const res2 = makeRes();
    backendHrEmp.onboardEmployee(reqHR, res2);
    assert.equal(res2.statusCode, 403, 'Legacy HR onboard endpoint must return 403 for HR');

    const res3 = makeRes();
    let nextCalled = false;
    backendAuth.requireAdminRole(reqHR, res3, () => { nextCalled = true; });
    assert.equal(nextCalled, false);
    assert.equal(res3.statusCode, 403);
  }

  // Test 4: Admin creates employee WITHOUT immediate approval -> HR completes KYC -> NO Offer Letter yet!
  const created1 = await createAdminOnboardingEmployee(
    {
      fullName: 'Anitha Krishnan',
      mobile: '9840112233',
      email: 'anitha.k@goldenleaf.finance',
      residentialAddress: '14 Gandhi Road, Gobichettipalayam, TN',
      branchId: 'GL-BR-002',
      department: 'Field Operations',
      designation: 'Customer Relationship Officer',
      role: 'CRO',
      employmentType: 'full_time',
      joiningDate: '2026-12-26',
      probationMonths: 6,
      noticePeriodDays: 30,
      costCenter: 'Operations',
      baseMonthly: 20000,
      hraMonthly: 8000,
      specialAllowanceMonthly: 5000,
      conveyanceAllowanceMonthly: 1600,
      panNumber: 'ABCPK1234F',
      aadhaarNumber: '998877665544',
      approveImmediately: false,
    },
    adminActor
  );
  assert.equal(created1.record.accountStatus, 'INACTIVE_ONBOARDING');
  assert.equal(created1.offerGenerated, false);

  // HR verifies KYC in Digital KYC Vault -> MUST NOT auto-issue Offer because Admin has NOT approved!
  const kycOnlyRes = await verifyOnboardingKycAndBgv(
    created1.record.id,
    { panVerified: true, aadhaarVerified: true, bgvStatus: 'verified' },
    hrActor
  );
  assert.equal(kycOnlyRes.record.kycVerified, true);
  assert.equal(kycOnlyRes.offerGenerated, false, 'HR KYC alone must NEVER generate Offer Letter without Admin approval!');

  // HR attempts to approve onboarding -> 403 Forbidden
  await assert.rejects(() => approveOnboardingAndTriggerOffer(created1.record.id, hrActor), /403 Forbidden/);

  // Test 5: Admin approves onboarding -> Offer Letter auto-generates with GLF/HR/OL/YYYY/0001 + PDF + Annexure A + Email + Docs + Vault Sync
  const approved1 = await approveOnboardingAndTriggerOffer(created1.record.id, adminActor);
  assert.equal(approved1.offerGenerated, true);
  assert.ok(approved1.offer, 'Offer Letter must be auto-generated');
  const offer1 = approved1.offer!;
  assert.match(offer1.offerReference, /^GLF\/HR\/OL\/\d{4}\/0001$/);
  assert.ok(offer1.pdfFileName.startsWith(`GLF_Offer_Letter_${created1.record.employeeId}_`));
  assert.ok(offer1.pdfDataUrl?.startsWith('data:application/pdf'), 'Generated PDF data URL must exist');

  // Verify Annexure A matches Payroll Engine Active Salary Revision
  const payrollActive = getActiveSalary(created1.record.employeeId, 'admin');
  assert.ok(payrollActive, 'Payroll active salary revision must exist');
  assert.equal(payrollActive!.ctcAnnual, offer1.salaryAnnexure.annualCtc, 'Payroll CTC must match Offer Annexure A CTC');
  assert.equal(payrollActive!.baseMonthly, offer1.salaryAnnexure.baseMonthly, 'Basic monthly must match Annexure A');

  // Verify Digital KYC Vault & Employee Documents auto-linked without duplication
  const vault1 = getEmployeeDocVault(created1.record.employeeId, 'hr_payroll_manager');
  assert.ok(vault1?.offerLetterUrl?.includes(offer1.offerReference), 'Digital KYC Vault Offer Letter Reference must sync automatically');
  const docs1 = listEmployeeDocuments('hr_payroll_manager', created1.record.employeeId);
  assert.ok(docs1.some((d) => d.category === 'Offer Letter' && d.title.includes(offer1.offerReference)), 'Offer PDF must appear in Employee Documents');

  // Verify Automated Email Dispatch Log
  const emailLogs = getOfferEmailLogs('admin');
  assert.ok(emailLogs.some((m) => m.offerReference === offer1.offerReference && m.subject === 'Official Offer of Employment — Golden Leaf Finance' && m.status === 'SENT'));

  // Idempotency check: re-approving does not duplicate sequential offer number
  const duplicateTrigger = await approveOnboardingAndTriggerOffer(created1.record.id, adminActor);
  assert.equal(duplicateTrigger.offerGenerated, false);
  assert.equal(duplicateTrigger.offer?.offerReference, offer1.offerReference);

  // Test 6: Admin approves BEFORE KYC -> HR later verifies KYC -> triggers Offer under recorded Admin authorization!
  const created2 = await createAdminOnboardingEmployee(
    {
      fullName: 'Vikram Sundar',
      mobile: '9840556677',
      email: 'vikram.s@goldenleaf.finance',
      residentialAddress: '45 Anna Salai, Chennai',
      branchId: 'GL-BR-001',
      department: 'Credit & Underwriting',
      designation: 'Credit Manager',
      role: 'CREDIT_MANAGER',
      employmentType: 'full_time',
      joiningDate: '2026-12-26',
      probationMonths: 6,
      noticePeriodDays: 30,
      baseMonthly: 30000,
      approveImmediately: true, // Admin approves while KYC is pending
    },
    adminActor
  );
  assert.equal(created2.offerGenerated, false, 'Must wait until KYC is verified');
  assert.ok(created2.waitingReasons?.some((w) => w.includes('KYC')));

  const afterKyc2 = await verifyOnboardingKycAndBgv(
    created2.record.id,
    { panNumber: 'BCDEF5678G', panVerified: true, aadhaarNumber: '112233445566', aadhaarVerified: true, bgvStatus: 'verified' },
    hrActor
  );
  assert.equal(afterKyc2.offerGenerated, true, 'Once Admin approved earlier, KYC completion triggers Offer under recorded Admin authorization');
  assert.match(afterKyc2.offer!.offerReference, /^GLF\/HR\/OL\/\d{4}\/0002$/);
  assert.equal(afterKyc2.offer!.adminAuthorizedBy, adminActor.displayName);

  // Test 7: Public QR Verification returns Valid without exposing salary/PAN/Aadhaar/bank/address
  const qrValid = verifyOfferByTokenFrontend(offer1.verificationToken);
  assert.equal(qrValid.verificationStatus, 'Valid');
  assert.equal(qrValid.offerReference, offer1.offerReference);
  assert.equal(qrValid.employeeName, 'Anitha Krishnan');
  const qrSerialized = JSON.stringify(qrValid);
  assert.equal(qrSerialized.includes('ABCPK1234F'), false, 'QR verification must never leak PAN');
  assert.equal(qrSerialized.includes('998877665544'), false, 'QR verification must never leak Aadhaar');
  assert.equal(qrSerialized.includes(String(offer1.salaryAnnexure.annualCtc)), false, 'QR verification must never leak CTC/salary');
  assert.equal(qrSerialized.includes('Gobichettipalayam'), false, 'QR verification must never leak residential address');

  // Test 8: Revision marks prior Offer Superseded & Revocation blocks activation
  const revisedOffer2 = await reviseOfficialOfferLetter(
    afterKyc2.offer!.id,
    { baseMonthly: 35000, reason: 'Revised compensation approved by Admin' },
    adminActor
  );
  assert.match(revisedOffer2.offerReference, /^GLF\/HR\/OL\/\d{4}\/0003$/);
  assert.equal(revisedOffer2.versionNo, 2);
  const qrSuperseded = verifyOfferByTokenFrontend(afterKyc2.offer!.verificationToken);
  assert.equal(qrSuperseded.verificationStatus, 'Superseded');
  assert.equal(qrSuperseded.supersededByReference, revisedOffer2.offerReference);

  // HR cannot revoke or resend
  assert.throws(() => revokeOfficialOfferLetter(revisedOffer2.id, 'Unauthorized', hrActor), /403 Forbidden/);
  assert.throws(() => resendOfficialOfferEmail(offer1.id, hrActor), /403 Forbidden/);

  revokeOfficialOfferLetter(revisedOffer2.id, 'Position paused', adminActor);
  const qrRevoked = verifyOfferByTokenFrontend(revisedOffer2.verificationToken);
  assert.equal(qrRevoked.verificationStatus, 'Revoked');
  await assert.rejects(
    () => activateOnboardedEmployeeAccount(created2.record.id, adminActor, { joiningFormalitiesCompleted: true }),
    /Activation blocked/
  );

  // Not found token check
  assert.equal(verifyOfferByTokenFrontend('non-existent-token-xyz').verificationStatus, 'Not Found');

  // Test 9: Candidate acceptance -> HR cannot activate -> Admin activates ONLY when offer accepted + KYC + joining complete + DOJ arrived
  await assert.rejects(
    () => activateOnboardedEmployeeAccount(created1.record.id, adminActor, { joiningFormalitiesCompleted: true }),
    /ACCEPTED Official Offer Letter/
  );
  const accepted1 = respondToOfferAsCandidate({
    tokenOrOfferId: offer1.verificationToken,
    action: 'ACCEPT',
    remarks: 'I accept the offer terms.',
  });
  assert.equal(accepted1.status, 'ACCEPTED');

  await assert.rejects(() => activateOnboardedEmployeeAccount(created1.record.id, hrActor), /403 Forbidden/);

  // Future joining date blocks premature activation
  await assert.rejects(
    () =>
      activateOnboardedEmployeeAccount(created1.record.id, adminActor, {
        joiningFormalitiesCompleted: true,
        currentDateOverride: '2026-12-01',
      }),
    /Joining date/
  );

  const activationRes = await activateOnboardedEmployeeAccount(created1.record.id, adminActor, {
    joiningFormalitiesCompleted: true,
    currentDateOverride: '2026-12-26',
  });
  assert.equal(activationRes.record.accountStatus, 'ACTIVE');
  assert.ok(activationRes.passwordSetupToken.startsWith('SETUP-'));

  // Test 10: Backend A4 PDF service generates valid selectable PDF buffer + SHA-256 + filename
  {
    const reqAdminCreate: any = {
      user: { uid: 'ADM-001', role: 'admin', branchId: 'ALL' },
      body: {
        employeeId: 'GLF-EMP-0999',
        fullName: 'Backend PDF Verification',
        email: 'backend.pdf@goldenleaf.finance',
        mobile: '9840998877',
        branchId: 'GL-BR-002',
        branchName: 'GOBI MAIN BRANCH',
        department: 'Operations',
        designation: 'Branch Officer',
        role: 'CRO',
        baseMonthly: 22000,
      },
      params: {},
    };
    const rCreate = makeRes();
    backendOnboarding.createOnboardingEmployee(reqAdminCreate, rCreate);
    assert.equal(rCreate.statusCode, 201);
    const onbId = rCreate.body.data.id;

    // HR verifies KYC on backend
    const rKyc = makeRes();
    backendOnboarding.updateOnboardingKycAndBgv(
      { user: { uid: 'HR-001', role: 'hr_payroll_manager', branchId: 'ALL' }, params: { id: onbId }, body: { panVerified: true, aadhaarVerified: true, bgvStatus: 'verified' } } as any,
      rKyc
    );
    assert.equal(rKyc.statusCode, 200);
    assert.equal(rKyc.body.offerGenerated, false);

    // Admin approves on backend -> generates PDF stream
    const rApprove = makeRes();
    backendOnboarding.approveOnboardingAndGenerateOffer(
      { user: { uid: 'ADM-001', role: 'admin', branchId: 'ALL' }, params: { id: onbId }, body: {} } as any,
      rApprove
    );
    assert.equal(rApprove.statusCode, 200);
    assert.equal(rApprove.body.offerGenerated, true);

    const rPdf = makeRes();
    backendOnboarding.downloadOfferLetterPdf(
      { user: { uid: 'ADM-001', role: 'admin', branchId: 'ALL' }, params: { offerId: rApprove.body.offer.id } } as any,
      rPdf
    );
    assert.equal(rPdf.headers['Content-Type'], 'application/pdf');
    assert.ok(Buffer.isBuffer(rPdf.body) && rPdf.body.toString('utf8', 0, 8).startsWith('%PDF-1.4'));
    assert.ok(rPdf.body.toString('utf8').includes('ANNEXURE A'));

    // Public QR verification via backend endpoint omits salary/PII
    const rQr = makeRes();
    backendOnboarding.verifyOfferLetterByToken(
      { params: { token: rApprove.body.offer.verificationToken }, query: {} } as any,
      rQr
    );
    assert.equal(rQr.body.verificationStatus, 'Valid');
    assert.equal(rQr.body.salaryAnnexure, undefined);
  }

  // Test 11: Relieved Employee Lock cannot be reused or silently reactivated in onboarding
  executeAtomicRelievingDeactivation({
    employeeId: 'GLF-REL-099',
    employeeName: 'Relieved Staff Member',
    resignationReference: 'GLF/EXIT/2026/099',
    relievingRef: 'GLF/HR/REL/2026/099',
    effectiveRelievingDate: '2026-12-20',
    authorizedBy: adminActor.uid,
  });
  await assert.rejects(
    () =>
      createAdminOnboardingEmployee(
        {
          employeeId: 'GLF-REL-099',
          fullName: 'Relieved Staff Member',
          mobile: '9840777888',
          email: 'relieved@goldenleaf.finance',
          residentialAddress: 'Erode',
          branchId: 'GL-BR-002',
          department: 'Operations',
          designation: 'CRO',
          role: 'CRO',
          employmentType: 'full_time',
          joiningDate: '2026-12-26',
          probationMonths: 6,
          noticePeriodDays: 30,
          baseMonthly: 18000,
        },
        adminActor
      ),
    /permanently locked/
  );

  // Test 12: SQL migration exists & Audit Logs recorded both blocked & approved events
  const migrationPath = path.resolve(
    __dirname,
    '../../backend/database/migrations/20261228_admin_employee_onboarding_offer_letters.sql'
  );
  assert.equal(fs.existsSync(migrationPath), true, 'Database migration file must exist');
  const audits = getOnboardingAuditLogs('admin');
  assert.ok(audits.some((a) => a.outcome === 'BLOCKED'), 'Security audit log must capture blocked HR attempt');
  assert.ok(audits.some((a) => a.action === 'ACTIVATE_EMPLOYEE_ACCOUNT' && a.outcome === 'SUCCESS'), 'Audit log must record activation');

  console.log('ALL 12 SECURITY, WORKFLOW, PDF, PAYROLL, QR & RBAC TESTS PASSED SUCCESSFULLY!');
}

run().catch((err) => {
  console.error('TEST SUITE FAILED:', err);
  process.exit(1);
});
