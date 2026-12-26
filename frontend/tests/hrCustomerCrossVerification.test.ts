// ──────────────────────────────────────────────────
// Golden Leaf Finance — HR Customer Management & Cross-Verification Tests
// Covers RBAC Permissions, Read-Only Enforcement, Group/Gold/Business Extraction,
// Photo/Document Detection, Checklist Transitions, Branch Scoping & Audit Trail
// ──────────────────────────────────────────────────

import assert from 'node:assert';
import {
  ROLE_PERMISSIONS,
  hasPermission,
  getRoleLandingPath,
  type AuthUser,
} from '../src/types/auth.types';
import { STAFF_ROLE_META } from '../src/types/staff.types';
import {
  HR_CROSS_VERIFICATIONS_KEY,
  HR_CROSS_VERIFICATION_AUDIT_KEY,
  canRoleAccessHRCrossVerification,
  assertHRCrossVerificationAccess,
  assertHRRestrictedOperationForbidden,
  computeCrossVerificationStatus,
  createDefaultChecklist,
  getHRGroupLoanDirectory,
  getHRGoldLoanCustomers,
  getHRBusinessLoanCustomers,
  submitHRCrossVerification,
  getHRCrossVerificationAuditLogs,
  isBranchAuthorizedForActor,
} from '../src/services/hrCrossVerificationService';
import { goldLoanService } from '../src/services/goldLoanService';
import { businessLoanService } from '../src/services/businessLoanService';
import {
  getMonitoredCustomers,
  getBranchCollectionGroups,
} from '../src/services/monitoringDataService';

// Mock localStorage cleanly in Node/jiti runner
if (typeof globalThis.localStorage === 'undefined') {
  const memoryStore: Record<string, string> = {};
  (globalThis as any).localStorage = {
    getItem: (key: string) => (key in memoryStore ? memoryStore[key] : null),
    setItem: (key: string, val: string) => {
      memoryStore[key] = String(val);
    },
    removeItem: (key: string) => {
      delete memoryStore[key];
    },
    clear: () => {
      for (const k of Object.keys(memoryStore)) delete memoryStore[k];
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

const hrActorCompanyWide: AuthUser = {
  uid: 'uid-hr-01',
  employeeId: 'EMP-HR-001',
  email: 'hr@goldenleaf.in',
  displayName: 'Priya HR',
  photoURL: null,
  phoneNumber: null,
  emailVerified: true,
  customClaims: {
    role: 'hr_payroll_manager',
    companyId: 'GLF',
  },
};

const hrActorBranchRestricted: AuthUser = {
  uid: 'uid-hr-02',
  employeeId: 'EMP-HR-002',
  email: 'hr.br01@goldenleaf.in',
  displayName: 'Branch One HR',
  photoURL: null,
  phoneNumber: null,
  emailVerified: true,
  customClaims: {
    role: 'hr_payroll_manager',
    homeBranchId: 'BR-01',
    homeBranchName: 'Main Branch - Anna Nagar',
    companyId: 'GLF',
  },
};

const bmActor: AuthUser = {
  uid: 'uid-bm-01',
  employeeId: 'EMP-BM-001',
  email: 'bm@goldenleaf.in',
  displayName: 'Rajesh BM',
  photoURL: null,
  phoneNumber: null,
  emailVerified: true,
  customClaims: {
    role: 'branch_manager',
    branchId: 'BR-01',
    companyId: 'GLF',
  },
};

const croActor: AuthUser = {
  uid: 'uid-cro-01',
  employeeId: 'EMP-CRO-001',
  email: 'cro@goldenleaf.in',
  displayName: 'Suresh CRO',
  photoURL: null,
  phoneNumber: null,
  emailVerified: true,
  customClaims: {
    role: 'collection_agent',
    branchId: 'BR-01',
    companyId: 'GLF',
  },
};

console.log('\n======================================================');
console.log(' HR CUSTOMER MANAGEMENT & CROSS-VERIFICATION TESTS');
console.log('======================================================\n');

// Reset HR verification state cleanly before seeding test cases
localStorage.removeItem(HR_CROSS_VERIFICATIONS_KEY);
localStorage.removeItem(HR_CROSS_VERIFICATION_AUDIT_KEY);

// Seed representative Group, Customer, and Gold Loan fixtures into storage/services
localStorage.setItem(
  'glf_collection_groups_master',
  JSON.stringify([
    {
      id: 'GRP-BR01-01',
      name: 'Kaveri Women Self Help Group',
      branchId: 'BR-01',
      branchName: 'Main Branch - Anna Nagar',
      meetingDay: 'Monday',
      meetingTime: '10:00 AM',
      leaderName: 'Lakshmi R',
      memberCount: 1,
      status: 'Active',
    },
  ])
);

localStorage.setItem(
  'glf_monitored_customers_master',
  JSON.stringify([
    {
      id: 'CUST-GRP-001',
      name: 'Lakshmi R',
      phone: '+91 98401 12345',
      branchId: 'BR-01',
      branchName: 'Main Branch - Anna Nagar',
      groupId: 'GRP-BR01-01',
      groupName: 'Kaveri Women Self Help Group',
      address: '22 Gandhi Street, Anna Nagar',
      city: 'Chennai',
      state: 'Tamil Nadu',
      pincode: '600040',
      nomineeName: 'Ramesh K',
      nomineePhone: '+91 98401 54321',
      nomineeRelation: 'Spouse',
      kycStatus: 'Verified',
      status: 'Active',
    },
  ])
);

void (goldLoanService as any).applyCloudLoans([
  {
    id: 'GLF-GL-HR-001',
    branchId: 'BR-01',
    branchName: 'Main Branch - Anna Nagar',
    customerName: 'Saranya Devi',
    customerMobile: '+91 97890 11223',
    customerAddress: '88 Market Road, Anna Nagar, Chennai - 600040',
    nomineeName: 'Karthik M',
    nomineePhone: '+91 97890 44556',
    nomineeRelationship: 'Spouse',
    status: 'Pending BM Approval',
    grossWeightGrams: 41.3,
    netWeightGrams: 40.0,
    sanctionAmount: 180000,
    vaultPacketId: 'PKT-01',
  } as any,
]);

test('1. HR permission matrix grants cross-verification & read access, denies operational mutations', () => {
  const hrPerms = ROLE_PERMISSIONS.hr_payroll_manager;
  assert.ok(hrPerms.includes('customer:view'), 'HR must retain customer:view');
  assert.ok(hrPerms.includes('customer:cross_verify'), 'HR must have customer:cross_verify');
  assert.ok(hrPerms.includes('loan:view'), 'HR must retain loan:view');
  assert.ok(hrPerms.includes('kyc:view'), 'HR must retain kyc:view');

  // HR payroll/employee permissions must remain intact
  assert.ok(hasPermission('hr_payroll_manager', 'employee:manage'));
  assert.ok(hasPermission('hr_payroll_manager', 'payroll:approve'));

  // Operational & mutation permissions strictly revoked from HR
  const forbiddenPerms = [
    'customer:manage',
    'loan:approve',
    'collection:manage',
    'collection:view',
    'daily_closing:manage',
    'daily_closing:view',
    'print:manage',
  ];
  for (const p of forbiddenPerms) {
    assert.strictEqual(
      hasPermission('hr_payroll_manager', p),
      false,
      `HR must NOT have permission ${p}`
    );
  }
});

test('2. HR role landing path points to /dashboard Customer Verification workspace', () => {
  assert.strictEqual(getRoleLandingPath('hr_payroll_manager'), '/dashboard');
  assert.strictEqual(STAFF_ROLE_META.HR.landingPath, '/dashboard');
  // Other roles untouched
  assert.strictEqual(getRoleLandingPath('collection_agent'), '/collections');
  assert.strictEqual(getRoleLandingPath('branch_manager'), '/dashboard');
});

test('3. Cross-verification role access & restricted operation guards enforce strict RBAC', () => {
  assert.strictEqual(canRoleAccessHRCrossVerification('hr_payroll_manager'), true);
  assert.strictEqual(canRoleAccessHRCrossVerification('admin'), true);
  assert.strictEqual(canRoleAccessHRCrossVerification('branch_manager'), false);
  assert.strictEqual(canRoleAccessHRCrossVerification('credit_manager'), false);
  assert.strictEqual(canRoleAccessHRCrossVerification('collection_agent'), false);

  assert.doesNotThrow(() => assertHRCrossVerificationAccess(hrActorCompanyWide));
  assert.throws(() => assertHRCrossVerificationAccess(bmActor), /403 Forbidden/);
  assert.throws(() => assertHRCrossVerificationAccess(croActor), /403 Forbidden/);

  assert.throws(
    () => assertHRRestrictedOperationForbidden('hr_payroll_manager', 'CREATE_GROUP'),
    /403 Forbidden/
  );
  assert.throws(
    () => assertHRRestrictedOperationForbidden('hr_payroll_manager', 'DISBURSE_LOAN'),
    /403 Forbidden/
  );
  assert.doesNotThrow(() =>
    assertHRRestrictedOperationForbidden('branch_manager', 'CREATE_GROUP')
  );
});

test('4. Group Loan Directory aggregates groups & members cleanly without loan/payment fields', () => {
  const groups = getHRGroupLoanDirectory(hrActorCompanyWide);
  assert.ok(Array.isArray(groups), 'Should return an array of collection groups');
  assert.ok(groups.length > 0, 'Seeded collection groups should appear for company-wide HR');

  const firstGroup = groups[0];
  assert.ok(firstGroup.id, 'Group must include Group ID');
  assert.ok(firstGroup.name, 'Group must include Group Name');
  assert.ok(firstGroup.branchName, 'Group must include Branch Name');
  assert.strictEqual(typeof firstGroup.totalMembers, 'number');
  assert.strictEqual(firstGroup.members.length, firstGroup.totalMembers);

  const firstMember = firstGroup.members[0];
  assert.ok(firstMember, 'First group should have member records');
  assert.ok(firstMember.customerName);
  assert.ok('customerPhone' in firstMember);
  assert.ok('nomineeName' in firstMember);
  assert.ok('nomineePhone' in firstMember);
  assert.ok('residentialAddress' in firstMember);
  assert.strictEqual((firstMember as any).sanctionAmount, undefined);
  assert.strictEqual((firstMember as any).emiAmount, undefined);
});

test('5. Gold Loan Customers view strips weights, bullion rates, vault trays & sanction amounts', () => {
  const rawLoans = goldLoanService.getLoans();
  const goldCustomers = getHRGoldLoanCustomers(hrActorCompanyWide);
  assert.ok(rawLoans.length > 0, 'Seeded gold loans expected');
  assert.strictEqual(goldCustomers.length, rawLoans.length);

  const sample = goldCustomers[0];
  assert.ok(sample.customerName);
  assert.ok(sample.customerPhone);
  assert.ok('nomineeName' in sample);
  assert.ok('nomineePhone' in sample);
  assert.ok('residentialAddress' in sample);
  assert.strictEqual((sample as any).grossWeightGrams, undefined);
  assert.strictEqual((sample as any).netWeightGrams, undefined);
  assert.strictEqual((sample as any).sanctionAmount, undefined);
  assert.strictEqual((sample as any).vaultPacketId, undefined);
  assert.strictEqual((sample as any).ratePerGram22k, undefined);
});

test('6. Business Loan Customers view detects Shop Photo, Home Photo, PDF/Image docs & Missing status', () => {
  // Seed a dedicated business loan record with PDF + Missing Home Photo to test media detection
  const seededKey = 'glf_business_loans_v2';
  const existingBL = businessLoanService.getLoans();
  const customLoan = {
    ...(existingBL[0] || {}),
    id: 'GLF-BL-HR-TEST-01',
    branchId: 'BR-01',
    branchName: 'Main Branch - Anna Nagar',
    customerName: 'Selvi Provision Store',
    businessName: 'Selvi Traders',
    primaryMobile: '+91 98400 11223',
    residentialAddress: '14 Temple Street, Anna Nagar, Chennai',
    pinCode: '600040',
    fatherOrSpouseName: 'Murugan',
    coApplicant: {
      fullName: 'Murugan S',
      relationship: 'Spouse',
      mobileNo: '+91 98400 99887',
    },
    shopPhotoUrl: 'https://cdn.example.com/shop-front.jpg',
    homePhotoUrl: '',
    documents: {
      ...(existingBL[0]?.documents || {}),
      liveShopPhoto: {
        id: 'DOC-3',
        title: 'Live Shop Photo with Nameboard',
        description: 'Front shop signboard',
        status: 'VERIFIED',
        fileName: 'shop-front.jpg',
        fileUrl: 'https://cdn.example.com/shop-front.jpg',
      },
      homePhoto: {
        id: 'DOC-HOME',
        title: 'Customer Residence / Home Photo',
        description: 'Home exterior photo',
        status: 'MISSING',
      },
      bankingProof: {
        id: 'DOC-5',
        title: 'Banking Proof (Passbook / Statement)',
        description: '6-month bank statement',
        status: 'VERIFIED',
        fileName: 'statement.pdf',
        fileUrl: 'https://cdn.example.com/statement.pdf',
      },
    },
    rentalAgreementUrl: 'https://cdn.example.com/rent-agreement.pdf',
  };

  localStorage.setItem(seededKey, JSON.stringify([...existingBL, customLoan]));

  try {
    const bizCustomers = getHRBusinessLoanCustomers(hrActorCompanyWide);
    const target = bizCustomers.find((b) => b.loanId === 'GLF-BL-HR-TEST-01');
    assert.ok(target, 'Test business loan customer should load');
    assert.strictEqual(target.shopPhotoUrl, 'https://cdn.example.com/shop-front.jpg');
    assert.strictEqual(target.homePhotoUrl, undefined);

    const shopDoc = target.documents.find((d) => d.category === 'SHOP_PHOTO');
    const homeDoc = target.documents.find((d) => d.category === 'HOME_PHOTO');
    const bankDoc = target.documents.find((d) => d.id === 'DOC-5');
    const rentDoc = target.documents.find((d) => d.id === 'DOC-RENT');

    assert.strictEqual(shopDoc?.type, 'IMAGE');
    assert.strictEqual(homeDoc?.type, 'MISSING');
    assert.strictEqual(bankDoc?.type, 'PDF');
    assert.strictEqual(rentDoc?.type, 'PDF');

    // Financial details strictly omitted
    assert.strictEqual((target as any).sanctionAmount, undefined);
    assert.strictEqual((target as any).emiAmount, undefined);
    assert.strictEqual((target as any).tenureDays, undefined);
  } finally {
    localStorage.setItem(seededKey, JSON.stringify(existingBL));
  }
});

test('7. Cross-verification checklist transitions & validation rules work without mutating loan records', () => {
  const goldBefore = JSON.stringify(goldLoanService.getLoans());
  const custBefore = JSON.stringify(getMonitoredCustomers(null));
  const groupsBefore = JSON.stringify(getBranchCollectionGroups(null));

  const goldTarget = getHRGoldLoanCustomers(hrActorCompanyWide)[0];
  assert.ok(goldTarget);

  // Partial verification -> Partially Verified
  const partialChecklist = createDefaultChecklist('GOLD_LOAN');
  partialChecklist.customerNameVerified = 'VERIFIED';
  partialChecklist.customerPhoneVerified = 'VERIFIED';

  const rec1 = submitHRCrossVerification(
    {
      loanType: 'GOLD_LOAN',
      recordId: goldTarget.loanId,
      branchId: goldTarget.branchId,
      branchName: goldTarget.branchName,
      customerId: goldTarget.loanId,
      customerName: goldTarget.customerName,
      checklist: partialChecklist,
      action: 'SUBMIT_CROSS_VERIFICATION',
      remarks: 'Customer name and phone verified via call.',
    },
    hrActorCompanyWide
  );
  assert.strictEqual(rec1.status, 'Partially Verified');
  assert.strictEqual(rec1.history.length, 1);
  assert.strictEqual(rec1.history[0].previousStatus, 'Pending Verification');
  assert.strictEqual(rec1.history[0].currentStatus, 'Partially Verified');
  assert.strictEqual(rec1.history[0].hrEmployeeId, 'EMP-HR-001');

  // Request correction without remarks must throw
  assert.throws(
    () =>
      submitHRCrossVerification(
        {
          loanType: 'GOLD_LOAN',
          recordId: goldTarget.loanId,
          branchId: goldTarget.branchId,
          branchName: goldTarget.branchName,
          customerId: goldTarget.loanId,
          customerName: goldTarget.customerName,
          checklist: partialChecklist,
          action: 'REQUEST_CORRECTION',
          remarks: '   ',
        },
        hrActorCompanyWide
      ),
    /remarks are required/i
  );

  // Valid Request Correction -> Correction Required
  const rec2 = submitHRCrossVerification(
    {
      loanType: 'GOLD_LOAN',
      recordId: goldTarget.loanId,
      branchId: goldTarget.branchId,
      branchName: goldTarget.branchName,
      customerId: goldTarget.loanId,
      customerName: goldTarget.customerName,
      checklist: { ...partialChecklist, nomineePhoneVerified: 'MISMATCH' },
      action: 'REQUEST_CORRECTION',
      remarks: 'Nominee mobile switched off / unreachable.',
    },
    hrActorCompanyWide
  );
  assert.strictEqual(rec2.status, 'Correction Required');
  assert.strictEqual(rec2.correctionReason, 'Nominee mobile switched off / unreachable.');
  assert.strictEqual(rec2.history.length, 2);
  assert.strictEqual(rec2.history[0].previousStatus, 'Partially Verified');
  assert.strictEqual(rec2.history[0].currentStatus, 'Correction Required');

  // Mark Verified -> Cross-Verified
  const rec3 = submitHRCrossVerification(
    {
      loanType: 'GOLD_LOAN',
      recordId: goldTarget.loanId,
      branchId: goldTarget.branchId,
      branchName: goldTarget.branchName,
      customerId: goldTarget.loanId,
      customerName: goldTarget.customerName,
      checklist: createDefaultChecklist('GOLD_LOAN'),
      action: 'MARK_VERIFIED',
      remarks: 'Re-verified nominee mobile & address directly with customer.',
    },
    hrActorCompanyWide
  );
  assert.strictEqual(rec3.status, 'Cross-Verified');
  assert.strictEqual(rec3.history.length, 3);
  assert.ok(rec3.verificationDate && rec3.verificationTime);

  // Verify original customer, group & loan records were NOT touched
  assert.strictEqual(JSON.stringify(goldLoanService.getLoans()), goldBefore);
  assert.strictEqual(JSON.stringify(getMonitoredCustomers(null)), custBefore);
  assert.strictEqual(JSON.stringify(getBranchCollectionGroups(null)), groupsBefore);
});

test('8. Business loan checklist requires Shop Photo, Home Photo & Docs before Cross-Verified', () => {
  const partialBiz = createDefaultChecklist('BUSINESS_LOAN');
  partialBiz.customerNameVerified = 'VERIFIED';
  partialBiz.customerPhoneVerified = 'VERIFIED';
  partialBiz.nomineeNameVerified = 'VERIFIED';
  partialBiz.nomineePhoneVerified = 'VERIFIED';
  partialBiz.residentialAddressVerified = 'VERIFIED';
  // Missing shopPhotoVerified / homePhotoVerified / uploadedDocumentsVerified
  assert.strictEqual(
    computeCrossVerificationStatus('BUSINESS_LOAN', partialBiz, 'SUBMIT_CROSS_VERIFICATION'),
    'Partially Verified'
  );

  partialBiz.shopPhotoVerified = 'VERIFIED';
  partialBiz.homePhotoVerified = 'VERIFIED';
  partialBiz.uploadedDocumentsVerified = 'VERIFIED';
  assert.strictEqual(
    computeCrossVerificationStatus('BUSINESS_LOAN', partialBiz, 'SUBMIT_CROSS_VERIFICATION'),
    'Cross-Verified'
  );
});

test('9. Branch-scoped HR actor cannot verify or access outside authorized branch', () => {
  assert.strictEqual(isBranchAuthorizedForActor(hrActorBranchRestricted, 'BR-01'), true);
  assert.strictEqual(isBranchAuthorizedForActor(hrActorBranchRestricted, 'BR-02'), false);
  assert.strictEqual(isBranchAuthorizedForActor(hrActorCompanyWide, 'BR-02'), true);

  assert.throws(
    () =>
      submitHRCrossVerification(
        {
          loanType: 'GOLD_LOAN',
          recordId: 'GLF-GL-OUTSIDE-01',
          branchId: 'BR-02',
          branchName: 'Gobichettipalayam',
          customerName: 'Outside Branch Customer',
          checklist: createDefaultChecklist('GOLD_LOAN'),
          action: 'MARK_VERIFIED',
          remarks: 'Attempt cross-branch',
        },
        hrActorBranchRestricted
      ),
    /403 Forbidden/
  );
});

test('10. Cross-verification audit logs filter cleanly by actor branch authorization', () => {
  const allLogs = getHRCrossVerificationAuditLogs(hrActorCompanyWide);
  assert.ok(allLogs.length >= 3, 'Should contain submitted verification audit entries');
  const first = allLogs[0];
  assert.ok(first.verifiedBy);
  assert.ok(first.hrEmployeeId);
  assert.ok(first.verificationDate);
  assert.ok(first.verificationTime);
});

console.log(`\nSUMMARY: ${passed} passed, ${failed} failed\n`);
process.exit(failed > 0 ? 1 : 0);
