// ──────────────────────────────────────────────────
// Regression Tests: FD Lead Referral RBAC & Sidebar Restriction
// Verifies Admin & Super Admin removal/blocking while preserving Credit Manager & CRO
// ──────────────────────────────────────────────────
declare const process: any;
declare const require: any;
declare const __dirname: string;

import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

// Mock browser globals before importing zustand authStore / fdService
const memStore = new Map<string, string>();
(globalThis as any).localStorage = {
  getItem: (k: string) => (memStore.has(k) ? memStore.get(k)! : null),
  setItem: (k: string, v: string) => memStore.set(k, String(v)),
  removeItem: (k: string) => memStore.delete(k),
  clear: () => memStore.clear(),
};
(globalThis as any).sessionStorage = {
  getItem: () => null,
  setItem: () => {},
  removeItem: () => {},
  clear: () => {},
};
if (!(globalThis as any).window) {
  (globalThis as any).window = globalThis;
}
if (!(globalThis as any).window.dispatchEvent) {
  (globalThis as any).window.dispatchEvent = () => true;
  (globalThis as any).window.addEventListener = () => {};
  (globalThis as any).window.removeEventListener = () => {};
}
if (!(globalThis as any).CustomEvent) {
  (globalThis as any).CustomEvent = class CustomEvent {
    type: string;
    detail: any;
    constructor(type: string, params?: { detail?: any }) {
      this.type = type;
      this.detail = params?.detail;
    }
  };
}

import {
  isAdminOrSuperAdminRole,
  canAccessFDLeadReferral,
  normalizeUserRole,
} from '../src/types/auth.types';
import { submitFDReferral, getFDReferrals } from '../src/services/fdService';
import { useAuthStore } from '../src/store';

let passed = 0;
let failed = 0;

function check(cond: boolean, label: string) {
  if (cond) {
    console.log(`  ✓ ${label}`);
    passed++;
  } else {
    console.error(`  ✗ FAIL: ${label}`);
    failed++;
  }
}

async function run() {
  console.log('\n=== FD Lead Referral Role Access & Sidebar Verification ===\n');

  // 1. Canonical role helpers (no hardcoded usernames)
  check(isAdminOrSuperAdminRole('admin') === true, 'admin resolves to isAdminOrSuperAdminRole = true');
  check(isAdminOrSuperAdminRole('super_admin') === true, 'super_admin resolves to isAdminOrSuperAdminRole = true');
  check(isAdminOrSuperAdminRole('Super Admin') === true, 'Super Admin label resolves to isAdminOrSuperAdminRole = true');
  check(isAdminOrSuperAdminRole('SUPER_ADMIN') === true, 'SUPER_ADMIN resolves to isAdminOrSuperAdminRole = true');
  check(isAdminOrSuperAdminRole('credit_manager') === false, 'credit_manager is NOT admin');
  check(isAdminOrSuperAdminRole('collection_agent') === false, 'collection_agent (CRO) is NOT admin');
  check(isAdminOrSuperAdminRole(null) === false, 'null role is NOT admin');

  check(canAccessFDLeadReferral('admin') === false, 'admin CANNOT access FD Lead Referral');
  check(canAccessFDLeadReferral('super_admin') === false, 'super_admin CANNOT access FD Lead Referral');
  check(canAccessFDLeadReferral('credit_manager') === true, 'credit_manager CAN access FD Lead Referral');
  check(canAccessFDLeadReferral('collection_agent') === true, 'collection_agent (CRO) CAN access FD Lead Referral');
  check(canAccessFDLeadReferral('branch_manager') === true, 'branch_manager preserves existing access');
  check(canAccessFDLeadReferral('area_manager') === true, 'area_manager preserves existing access');
  check(canAccessFDLeadReferral('accountant') === false, 'non-referral role (accountant) cannot access FD Lead Referral');

  // 2. Sidebar navigation audit
  const sidebarSrc = fs.readFileSync(
    path.resolve(__dirname, '../src/components/layout/Sidebar.tsx'),
    'utf8'
  );
  const adminNavSectionMatch = sidebarSrc.match(
    /ADMIN EXCLUSIVE NAVIGATION[\s\S]*?HR & PAYROLL FINANCE MANAGER/
  );
  const adminNavSection = adminNavSectionMatch ? adminNavSectionMatch[0] : '';

  check(
    adminNavSection.includes("label: 'Fixed Deposit (FD)'") &&
      adminNavSection.includes("{ path: '/fixed-deposits', label: 'All Operations & Tabs', roles: ['admin'] }") &&
      adminNavSection.includes("{ path: '/fixed-deposits/rates', label: 'Rate Slabs & Settings', roles: ['admin'] }"),
    'Sidebar retains Fixed Deposit (FD) Operations & Rate Slabs for Admin / Super Admin'
  );
  check(
    !adminNavSection.includes('/fixed-deposits/referral') && !adminNavSection.includes('FD Lead Referral'),
    'Sidebar completely removes FD Lead Referral from Admin / Super Admin navigation'
  );
  check(
    sidebarSrc.includes("{ path: '/fixed-deposits/referral', label: 'FD Lead Referral', icon: <Send size={20} />, roles: ['credit_manager'] }"),
    'Sidebar preserves FD Lead Referral for Credit Manager'
  );
  check(
    sidebarSrc.includes("{ path: '/fixed-deposits/referral', label: 'FD Lead Referral', icon: <Send size={20} />, roles: ['collection_agent'] }"),
    'Sidebar preserves FD Lead Referral for Customer Relationship Officer (CRO)'
  );
  check(
    sidebarSrc.includes('isAdminSession && sub.path === \'/fixed-deposits/referral\''),
    'Sidebar enforces runtime guard filtering FD Lead Referral for Admin & Super Admin across desktop and mobile drawers'
  );

  // 3. Route & Page RBAC audit
  const protectedRouteSrc = fs.readFileSync(
    path.resolve(__dirname, '../src/components/guards/ProtectedRoute.tsx'),
    'utf8'
  );
  const routerSrc = fs.readFileSync(
    path.resolve(__dirname, '../src/routes/AppRouter.tsx'),
    'utf8'
  );
  const referralPageSrc = fs.readFileSync(
    path.resolve(__dirname, '../src/modules/fd/FDReferralPage.tsx'),
    'utf8'
  );

  check(
    protectedRouteSrc.includes('deniedRoles') &&
      protectedRouteSrc.includes('deniedRedirectTo') &&
      protectedRouteSrc.indexOf('deniedRoles.includes(normalizedRole)') <
        protectedRouteSrc.indexOf("normalizedRole !== 'admin'"),
    'ProtectedRoute checks explicit deniedRoles BEFORE Admin bypass'
  );
  check(
    routerSrc.includes("path: '/fixed-deposits/referral'") &&
      routerSrc.includes("deniedRoles={['admin']}") &&
      routerSrc.includes('deniedRedirectTo="/fixed-deposits"') &&
      !routerSrc.match(/path:\s*'\/fixed-deposits\/referral'[\s\S]{0,250}allowedRoles=\{\[[^\]]*'admin'/),
    'AppRouter excludes admin from /fixed-deposits/referral allowedRoles and redirects Admin/Super Admin to /fixed-deposits'
  );
  check(
    routerSrc.includes("path: '/fixed-deposits'") &&
      routerSrc.includes("path: '/fixed-deposits/rates'"),
    'AppRouter preserves /fixed-deposits and /fixed-deposits/rates routes'
  );
  check(
    referralPageSrc.includes('isAdminOrSuperAdminRole(userRole)') &&
      referralPageSrc.includes('<Navigate to="/fixed-deposits" replace />') &&
      referralPageSrc.includes('if (!canAccessPortal) return;'),
    'FDReferralPage guards component mount/effect/submit and redirects Admin/Super Admin to /fixed-deposits'
  );

  // 4. Service-level RBAC enforcement (preserving CRO/CM workflows & existing records)
  // Seed & test as CRO
  useAuthStore.setState({
    user: {
      uid: 'cro-1',
      email: 'cro@goldenleaf.finance',
      displayName: 'Test CRO',
      photoURL: null,
      phoneNumber: '9876543210',
      emailVerified: true,
      customClaims: { role: 'collection_agent', branchId: 'branch_chennai', companyId: 'company_main' },
    },
    isAuthenticated: true,
  });
  const croReferral = await submitFDReferral(
    'Selvam Kumar',
    '9876501234',
    'EMP-CRO-07',
    'cro-1',
    'Test CRO',
    'branch_chennai',
    'Interested in 2Y FD'
  );
  check(croReferral.customerName === 'Selvam Kumar', 'CRO can submit FD Lead Referral normally');

  const croList = await getFDReferrals();
  check(croList.some((r) => r.id === croReferral.id), 'CRO can view submitted FD referrals');

  // Test Credit Manager
  useAuthStore.setState({
    user: {
      uid: 'cm-1',
      email: 'cm@goldenleaf.finance',
      displayName: 'Test Credit Manager',
      photoURL: null,
      phoneNumber: '9876543211',
      emailVerified: true,
      customClaims: { role: 'credit_manager', branchId: 'branch_chennai', companyId: 'company_main' },
    },
    isAuthenticated: true,
  });
  const cmReferral = await submitFDReferral(
    'Lakshmi Devi',
    '9876505678',
    'EMP-CM-02',
    'cm-1',
    'Test Credit Manager',
    'branch_chennai'
  );
  check(cmReferral.employeeCode === 'EMP-CM-02', 'Credit Manager can submit FD Lead Referral normally');

  const cmList = await getFDReferrals();
  check(cmList.length >= 2, 'Credit Manager can retrieve FD referrals');

  // Test Admin role blocked on submission & portal fetch, while oversight read & records remain preserved
  useAuthStore.setState({
    user: {
      uid: 'adm-1',
      email: 'admin@goldenleaf.finance',
      displayName: 'Admin User',
      photoURL: null,
      phoneNumber: '9840000001',
      emailVerified: true,
      customClaims: { role: 'admin', companyId: 'company_main' },
    },
    isAuthenticated: true,
  });
  let adminSubmitBlocked = false;
  try {
    await submitFDReferral('Blocked', '9999999999', 'EMP-ADM-1', 'adm-1', 'Admin User');
  } catch (err: any) {
    adminSubmitBlocked = String(err?.message || '').includes('403 Forbidden');
  }
  check(adminSubmitBlocked, 'Admin role is blocked (403 Forbidden) from submitting FD Lead Referrals');

  let adminPortalReadBlocked = false;
  try {
    await getFDReferrals();
  } catch (err: any) {
    adminPortalReadBlocked = String(err?.message || '').includes('403 Forbidden');
  }
  check(adminPortalReadBlocked, 'Admin role is blocked from employee referral portal getFDReferrals()');

  // Super Admin raw claim test
  let superAdminSubmitBlocked = false;
  try {
    await submitFDReferral('Blocked Super', '9999999998', 'EMP-SA-1', 'sa-1', 'Super Admin', 'branch_chennai', '', 'super_admin');
  } catch (err: any) {
    superAdminSubmitBlocked = String(err?.message || '').includes('403 Forbidden');
  }
  check(superAdminSubmitBlocked, 'Super Admin role (super_admin) is blocked from submitting FD Lead Referrals');

  // Separate oversight read still preserves existing DB records
  const oversightList = await getFDReferrals(undefined, 'admin', { oversight: true });
  check(
    oversightList.some((r) => r.id === croReferral.id) && oversightList.some((r) => r.id === cmReferral.id),
    'Existing FD referral records remain intact in storage and accessible when explicit oversight=true is passed'
  );

  // 5. Backend Express middleware verification (structural & policy audit without cross-package import)
  const backendAuthMiddlewareSrc = fs.readFileSync(
    path.resolve(__dirname, '../../backend/src/middleware/authMiddleware.ts'),
    'utf8'
  );
  check(
    backendAuthMiddlewareSrc.includes('export function requireFDLeadReferralEmployeeRole') &&
      backendAuthMiddlewareSrc.includes("normalizedRole === 'admin' || normalizedRole === 'super_admin' || normalizedRole === 'administrator'") &&
      backendAuthMiddlewareSrc.includes('res.status(403)') &&
      backendAuthMiddlewareSrc.includes("'credit_manager', 'collection_agent', 'branch_manager', 'area_manager'"),
    'Backend middleware enforces 403 Forbidden for admin & super_admin while preserving credit_manager, collection_agent (CRO), branch_manager, area_manager'
  );

  // Verify normalizeUserRole maps legacy super_admin cleanly without breaking
  check(normalizeUserRole('SUPER_ADMIN') === 'admin', 'normalizeUserRole handles SUPER_ADMIN -> admin');

  console.log(`\n=== ${passed} passed, ${failed} failed ===`);
  assert.equal(failed, 0);
  process.exit(0);
}

run().catch((err) => {
  console.error(err);
  process.exit(1);
});
