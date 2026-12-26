// ──────────────────────────────────────────────────
// Golden Leaf Finance — Session Timeout Logout Popup Verification Suite
// Validates: English-only copy, zero Tamil characters, 15-min timeout retention,
// cross-role session invalidation & Login Again state reset across all 5 roles.
// ──────────────────────────────────────────────────

import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const FRONTEND_ROOT = path.resolve(__dirname, '..');

// Provide lightweight browser storage shims for Zustand stores in Node
const memoryStorage = () => {
  const map = new Map<string, string>();
  return {
    getItem: (key: string) => (map.has(key) ? map.get(key)! : null),
    setItem: (key: string, value: string) => {
      map.set(key, String(value));
    },
    removeItem: (key: string) => {
      map.delete(key);
    },
    clear: () => {
      map.clear();
    },
  };
};

if (typeof (globalThis as any).window === 'undefined') {
  (globalThis as any).window = {
    innerWidth: 1280,
    sessionStorage: memoryStorage(),
    localStorage: memoryStorage(),
    dispatchEvent: () => true,
  };
}
if (typeof (globalThis as any).sessionStorage === 'undefined') {
  (globalThis as any).sessionStorage = (globalThis as any).window.sessionStorage;
}
if (typeof (globalThis as any).localStorage === 'undefined') {
  (globalThis as any).localStorage = (globalThis as any).window.localStorage;
}

import { useAuthStore, useUIStore } from '../src/store';
import { SESSION_EXPIRED_POPUP_COPY } from '../src/components/security/sessionExpiredCopy';
import type { AuthUser, UserRole } from '../src/types';

const TAMIL_REGEX = /[\u0B80-\u0BFF]/;

// 1. Exact English-only popup copy verification
assert.equal(SESSION_EXPIRED_POPUP_COPY.title, 'Your Session Has Expired');
assert.equal(
  SESSION_EXPIRED_POPUP_COPY.description,
  'For your security, you have been automatically logged out due to 15 minutes of inactivity. Please log in again to continue using your account.'
);
assert.equal(SESSION_EXPIRED_POPUP_COPY.primaryButton, 'Login Again');
assert.equal(SESSION_EXPIRED_POPUP_COPY.secondaryInfo, 'Your account security is important to us.');

for (const value of Object.values(SESSION_EXPIRED_POPUP_COPY)) {
  assert.equal(TAMIL_REGEX.test(value), false, `Unexpected Tamil text in popup copy: ${value}`);
}

// 2. Source-level checks on SessionExpiredModal, SessionTimeoutManager, App, and AppLayout
const modalSrc = fs.readFileSync(
  path.join(FRONTEND_ROOT, 'src/components/security/SessionExpiredModal.tsx'),
  'utf8'
);
const managerSrc = fs.readFileSync(
  path.join(FRONTEND_ROOT, 'src/components/security/SessionTimeoutManager.tsx'),
  'utf8'
);
const appSrc = fs.readFileSync(path.join(FRONTEND_ROOT, 'src/App.tsx'), 'utf8');
const layoutSrc = fs.readFileSync(path.join(FRONTEND_ROOT, 'src/layouts/AppLayout.tsx'), 'utf8');

assert.equal(TAMIL_REGEX.test(modalSrc), false, 'SessionExpiredModal.tsx must contain zero Tamil characters');
assert.equal(TAMIL_REGEX.test(managerSrc), false, 'SessionTimeoutManager.tsx must contain zero Tamil characters');

// Verify 15-minute inactivity duration & visibility tab guard remain intact
assert.match(managerSrc, /const\s+INACTIVITY_TIMEOUT_MS\s*=\s*15\s*\*\s*60\s*\*\s*1000\s*;/);
assert.match(managerSrc, /document\.addEventListener\('visibilitychange',\s*handleVisibilityChange\)/);
assert.match(managerSrc, /setSessionExpiredModalOpen\(true\)/);
assert.match(managerSrc, /navigate\('\/login',\s*\{\s*replace:\s*true\s*\}\)/);

// Verify global modal mount and protected layout manager mount
assert.match(appSrc, /<SessionExpiredModal\b/);
assert.match(appSrc, /router\.navigate\('\/login',\s*\{\s*replace:\s*true\s*\}\)/);
assert.match(layoutSrc, /<SessionTimeoutManager\s*\/>/);

// Verify SessionExpiredModal exposes accessible alertdialog semantics & centered responsive layout
assert.match(modalSrc, /role="alertdialog"/);
assert.match(modalSrc, /aria-modal="true"/);
assert.match(modalSrc, /fixed inset-0/);
assert.match(modalSrc, /items-center justify-center/);

// 3. Store lifecycle simulation across all 5 main institutional roles
const FIVE_ROLES: UserRole[] = [
  'admin',
  'hr_payroll_manager',
  'branch_manager',
  'credit_manager',
  'collection_agent',
];

for (const role of FIVE_ROLES) {
  const testUser: AuthUser = {
    uid: `uid-${role}`,
    email: `${role}@goldenleaf.finance`,
    displayName: `Test ${role}`,
    photoURL: null,
    phoneNumber: '+91 98400 00001',
    emailVerified: true,
    customClaims: {
      role,
      companyId: 'default',
      branchId: 'BR-001',
      branchName: 'Main Branch - Anna Nagar',
      homeBranchId: 'BR-001',
      homeBranchName: 'Main Branch - Anna Nagar',
    },
  };

  // Sign in user
  useAuthStore.getState().setUser(testUser);
  assert.equal(useAuthStore.getState().isAuthenticated, true);
  assert.equal(useAuthStore.getState().user?.uid, testUser.uid);
  assert.equal(useAuthStore.getState().sessionTimeout, 15);
  assert.equal(useUIStore.getState().isSessionExpiredModalOpen, false);

  // Simulate 15-minute inactivity auto-logout trigger
  useAuthStore.getState().logout();
  useUIStore.getState().setSessionExpiredModalOpen(true);

  assert.equal(useAuthStore.getState().isAuthenticated, false, `${role} must be logged out immediately`);
  assert.equal(useAuthStore.getState().user, null, `${role} user state must be cleared`);
  assert.equal(useUIStore.getState().isSessionExpiredModalOpen, true, `${role} must see session expired modal`);
  assert.equal((globalThis as any).sessionStorage.getItem('glf_user_session'), null);

  // Simulate user clicking "Login Again" -> modal closes and stale session stays cleared
  useUIStore.getState().setSessionExpiredModalOpen(false);
  useAuthStore.getState().logout();
  assert.equal(useUIStore.getState().isSessionExpiredModalOpen, false);
  assert.equal(useAuthStore.getState().isAuthenticated, false);

  // Simulate fresh login dismissing any leftover expired flag
  useUIStore.getState().setSessionExpiredModalOpen(true);
  useAuthStore.getState().setUser(testUser);
  assert.equal(useUIStore.getState().isSessionExpiredModalOpen, false);
  assert.equal(useAuthStore.getState().isAuthenticated, true);

  // Clean up
  useAuthStore.getState().logout();
}

console.log('PASS: Session Timeout Logout Popup verified across all 5 roles (English-only, 15-min guard intact).');
process.exit(0);
