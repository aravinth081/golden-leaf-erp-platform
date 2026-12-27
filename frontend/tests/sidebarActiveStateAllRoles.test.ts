// Regression Test: Single-Source-of-Truth Sidebar Active State Across All Roles
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
  resolveActiveSidebarTarget,
  getSidebarItemKey,
  type SidebarNavItemSpec,
} from '../src/utils/sidebarActiveState';

const navSpecs: SidebarNavItemSpec[] = [
  // Admin
  { path: '/dashboard', label: 'Dashboard', roles: ['admin'] },
  {
    path: '/fixed-deposits',
    label: 'Fixed Deposit (FD)',
    roles: ['admin'],
    subItems: [
      { path: '/fixed-deposits', label: 'All Operations & Tabs', roles: ['admin'] },
      { path: '/fixed-deposits/rates', label: 'Rate Slabs & Settings', roles: ['admin'] },
    ],
  },
  {
    path: '/loans',
    label: 'Loans & Approvals',
    roles: ['admin'],
    subItems: [
      { path: '/loans/gold', label: 'Gold Loans', roles: ['admin'] },
      { path: '/loans/business', label: 'Business Loans', roles: ['admin'] },
      { path: '/admin/loans?tab=approvals', label: 'Final Approval & TXN Release', roles: ['admin'] },
      { path: '/admin/loans', label: 'Group Loans & Disbursements', roles: ['admin'] },
      { path: '/collection-groups', label: 'Collection Groups', roles: ['admin'] },
    ],
  },
  {
    path: '/admin/loans/rate-settings',
    label: 'Loan Interest & Fee Settings',
    roles: ['admin'],
    subItems: [
      { path: '/admin/loans/rate-slabs', label: 'Group Loan Interest & Fees', roles: ['admin'] },
      { path: '/admin/loans/gold-rate-slabs', label: 'Gold Loan Interest & Fees', roles: ['admin'] },
      { path: '/admin/loans/business-rate-slabs', label: 'Business Loan Interest & Fees', roles: ['admin'] },
    ],
  },
  {
    path: '/collections-menu',
    label: 'Collections & Closing',
    roles: ['admin'],
    subItems: [
      { path: '/collections/daily', label: 'Daily Collections', roles: ['admin'] },
      { path: '/collections/weekly', label: 'Weekly Collection', roles: ['admin'] },
      { path: '/collections/weekly?view=today', label: "Today's Collections", roles: ['admin'] },
    ],
  },
  {
    path: '/admin/monitoring',
    label: 'Monitoring',
    roles: ['admin'],
    subItems: [
      { path: '/admin/loans', label: 'Loan Monitoring', roles: ['admin'] },
      { path: '/admin/attendance', label: 'Attendance Monitoring', roles: ['admin'] },
      { path: '/admin/attendance?tab=resignation', label: 'Resignation & Exit Approvals', roles: ['admin'] },
    ],
  },
  { path: '/attendance', label: 'Leave, OD & Exit Management', roles: ['admin'] },

  // HR & Payroll Manager
  { path: '/dashboard', label: 'HR & Payroll Dashboard', roles: ['hr_payroll_manager'] },
  {
    path: '/employee-management',
    label: 'Employee Management',
    roles: ['hr_payroll_manager'],
    subItems: [
      { path: '/employee-management/directory', label: 'Employee Directory', roles: ['hr_payroll_manager'] },
      { path: '/employee-management/onboarding', label: 'Employee Onboarding', roles: ['hr_payroll_manager'] },
      { path: '/employee-management/master-kyc', label: 'Employee Master & KYC', roles: ['hr_payroll_manager'] },
      { path: '/employee-management/exit', label: 'Exit & Offboarding', roles: ['hr_payroll_manager'] },
    ],
  },
  {
    path: '/hr-payroll',
    label: 'HR & Payroll Finance',
    roles: ['hr_payroll_manager'],
    subItems: [
      { path: '/hr-payroll', label: 'Payroll Engine & NEFT', roles: ['hr_payroll_manager'] },
      { path: '/hr-payroll?tab=ctc', label: 'Salary Structure & Revisions', roles: ['hr_payroll_manager'] },
    ],
  },
  {
    path: '/collections-hr',
    label: 'Collections',
    roles: ['hr_payroll_manager'],
    subItems: [
      { path: '/collections/dashboard', label: 'Collection Performance', roles: ['hr_payroll_manager'] },
      { path: '/collections/daily', label: 'Daily Collections', roles: ['hr_payroll_manager'] },
      { path: '/collections/weekly', label: 'Weekly Collection', roles: ['hr_payroll_manager'] },
      { path: '/collections/weekly?view=today', label: "Today's Collections", roles: ['hr_payroll_manager'] },
      { path: '/collections/advance', label: 'Advance Collection', roles: ['hr_payroll_manager'] },
      { path: '/collections/pending', label: 'Pending Collection', roles: ['hr_payroll_manager'] },
      { path: '/collections/history', label: 'Collection History', roles: ['hr_payroll_manager'] },
    ],
  },

  // Branch Manager
  { path: '/dashboard', label: 'Dashboard', roles: ['branch_manager'] },
  {
    path: '/loans',
    label: 'Loans',
    roles: ['branch_manager'],
    subItems: [
      { path: '/approvals', label: 'Group Loans', roles: ['branch_manager'] },
      { path: '/loans/gold', label: 'Gold Loans', roles: ['branch_manager'] },
      { path: '/loans/business', label: 'Business Loans', roles: ['branch_manager'] },
    ],
  },
  {
    path: '/collections-bm',
    label: 'Collections',
    roles: ['branch_manager'],
    subItems: [
      { path: '/collections/weekly', label: 'Weekly Collection', roles: ['branch_manager'] },
      { path: '/collections/weekly?view=today', label: "Today's Collections", roles: ['branch_manager'] },
      { path: '/collections/daily', label: 'View Daily Collections', roles: ['branch_manager'] },
    ],
  },
  { path: '/approvals', label: 'Approve Loans', roles: ['branch_manager'] },

  // Credit Manager
  { path: '/dashboard', label: 'Dashboard Overview', roles: ['credit_manager'] },
  {
    path: '/loans',
    label: 'Loans',
    roles: ['credit_manager'],
    subItems: [
      { path: '/verification/customer', label: 'Group Loans', roles: ['credit_manager'] },
      { path: '/loans/gold', label: 'Gold Loans', roles: ['credit_manager'] },
      { path: '/loans/business', label: 'Business Loans', roles: ['credit_manager'] },
    ],
  },
  { path: '/customers', label: 'Manage Customers', roles: ['credit_manager'] },
  { path: '/loans/group', label: 'Manage Group Loan', roles: ['credit_manager'] },
  { path: '/loans/gold?view=manage', label: 'Manage Gold Loan', roles: ['credit_manager'] },
  { path: '/fixed-deposits/referral', label: 'FD Lead Referral', roles: ['credit_manager'] },

  // CRO
  { path: '/dashboard', label: 'Field Collection Workspace', roles: ['collection_agent'] },
  {
    path: '/loans',
    label: 'Loans',
    roles: ['collection_agent'],
    subItems: [
      { path: '/loans/group', label: 'Group Loans', roles: ['collection_agent'] },
      { path: '/client/enrollment', label: '↳ Customer Registration', roles: ['collection_agent'] },
    ],
  },
  {
    path: '/client',
    label: 'Client Management',
    roles: ['collection_agent'],
    subItems: [
      { path: '/client/enrollment', label: 'Customer Registration', roles: ['collection_agent'] },
      { path: '/client-search', label: 'Customer Search', roles: ['collection_agent'] },
    ],
  },
  {
    path: '/collections',
    label: 'Collections',
    roles: ['collection_agent'],
    subItems: [
      { path: '/collections/weekly', label: 'Weekly Collection', roles: ['collection_agent'] },
      { path: '/collections/weekly?view=today', label: "Today's Collections", roles: ['collection_agent'] },
    ],
  },
];

function forRole(role: SidebarNavItemSpec['roles'][number]) {
  return navSpecs.filter((i) => i.roles.includes(role));
}

function assertSingleActive(
  role: SidebarNavItemSpec['roles'][number],
  pathname: string,
  search: string,
  expectedParentPath: string,
  expectedParentLabel: string,
  expectedSubPath: string | null
) {
  const visible = forRole(role);
  const res = resolveActiveSidebarTarget(
    visible,
    role,
    role === 'admin',
    pathname,
    search
  );
  const expectedKey = getSidebarItemKey({ path: expectedParentPath, label: expectedParentLabel });
  assert.equal(res.parentKey, expectedKey, `Expected parent ${expectedKey} for ${role} at ${pathname}${search}, got ${res.parentKey}`);
  assert.equal(res.subPath, expectedSubPath, `Expected subPath ${expectedSubPath} for ${role} at ${pathname}${search}, got ${res.subPath}`);

  // Confirm strictly 1 item in visible gets matched
  const activeParents = visible.filter((i) => getSidebarItemKey(i) === res.parentKey);
  assert.equal(activeParents.length, 1);
}

// 1. Admin checks (fixes Final Approval vs Group Loans double highlight, rate-slabs vs base, FD, Today's Collections, Monitoring)
assertSingleActive('admin', '/admin/loans', '?tab=approvals', '/loans', 'Loans & Approvals', '/admin/loans?tab=approvals');
assertSingleActive('admin', '/admin/loans', '', '/loans', 'Loans & Approvals', '/admin/loans');
assertSingleActive('admin', '/admin/loans/rate-slabs', '', '/admin/loans/rate-settings', 'Loan Interest & Fee Settings', '/admin/loans/rate-slabs');
assertSingleActive('admin', '/fixed-deposits/rates', '', '/fixed-deposits', 'Fixed Deposit (FD)', '/fixed-deposits/rates');
assertSingleActive('admin', '/fixed-deposits', '', '/fixed-deposits', 'Fixed Deposit (FD)', '/fixed-deposits');
assertSingleActive('admin', '/collections/weekly', '?view=today', '/collections-menu', 'Collections & Closing', '/collections/weekly?view=today');
assertSingleActive('admin', '/collections/weekly', '', '/collections-menu', 'Collections & Closing', '/collections/weekly');
assertSingleActive('admin', '/admin/attendance', '?tab=resignation', '/admin/monitoring', 'Monitoring', '/admin/attendance?tab=resignation');
assertSingleActive('admin', '/admin/attendance', '', '/admin/monitoring', 'Monitoring', '/admin/attendance');
assertSingleActive('admin', '/attendance', '', '/attendance', 'Leave, OD & Exit Management', null);
assertSingleActive('admin', '/dashboard', '', '/dashboard', 'Dashboard', null);

// 2. Branch Manager checks
assertSingleActive('branch_manager', '/collections/weekly', '?view=today', '/collections-bm', 'Collections', '/collections/weekly?view=today');
assertSingleActive('branch_manager', '/collections/weekly', '', '/collections-bm', 'Collections', '/collections/weekly');
assertSingleActive('branch_manager', '/loans/gold', '', '/loans', 'Loans', '/loans/gold');

// 3. Credit Manager checks (all 5 unified verification steps map cleanly to Group Loans)
for (const p of ['/verification/customer', '/verification/kyc', '/verification/docs', '/verification/recommend', '/verification/approval']) {
  assertSingleActive('credit_manager', p, '', '/loans', 'Loans', '/verification/customer');
}
assertSingleActive('credit_manager', '/customers', '', '/customers', 'Manage Customers', null);
assertSingleActive('credit_manager', '/loans/group', '', '/loans/group', 'Manage Group Loan', null);
assertSingleActive('credit_manager', '/loans/gold', '?view=manage', '/loans/gold?view=manage', 'Manage Gold Loan', null);
assertSingleActive('credit_manager', '/loans/gold', '', '/loans', 'Loans', '/loans/gold');
assertSingleActive('credit_manager', '/fixed-deposits/referral', '', '/fixed-deposits/referral', 'FD Lead Referral', null);

// 4. CRO checks
assertSingleActive('collection_agent', '/collections/weekly', '?view=today', '/collections', 'Collections', '/collections/weekly?view=today');
assertSingleActive('collection_agent', '/client-search', '', '/client', 'Client Management', '/client-search');
assertSingleActive('collection_agent', '/client/enrollment', '', '/loans', 'Loans', '/client/enrollment');

// 5. HR & Payroll Manager checks
assertSingleActive('hr_payroll_manager', '/hr-payroll', '', '/hr-payroll', 'HR & Payroll Finance', '/hr-payroll');
assertSingleActive('hr_payroll_manager', '/hr-payroll', '?tab=ctc', '/hr-payroll', 'HR & Payroll Finance', '/hr-payroll?tab=ctc');
assertSingleActive('hr_payroll_manager', '/collections/dashboard', '', '/collections-hr', 'Collections', '/collections/dashboard');
assertSingleActive('hr_payroll_manager', '/collections/daily', '', '/collections-hr', 'Collections', '/collections/daily');
assertSingleActive('hr_payroll_manager', '/collections/weekly', '?view=today', '/collections-hr', 'Collections', '/collections/weekly?view=today');
assertSingleActive('hr_payroll_manager', '/collections/weekly', '', '/collections-hr', 'Collections', '/collections/weekly');
assertSingleActive('hr_payroll_manager', '/employee-management/directory', '', '/employee-management', 'Employee Management', '/employee-management/directory');
assertSingleActive('hr_payroll_manager', '/employee-management/exit', '', '/employee-management', 'Employee Management', '/employee-management/exit');

// 6. Verify Sidebar.tsx no longer uses `isExpanded || isActive` for active styling
const sidebarSrc = fs.readFileSync(
  path.resolve(__dirname, '../src/components/layout/Sidebar.tsx'),
  'utf8'
);
assert.ok(!sidebarSrc.includes('isExpanded || isActive'), 'Sidebar must not highlight merely expanded folders');
assert.ok(sidebarSrc.includes('resolveActiveSidebarTarget'), 'Sidebar must use resolveActiveSidebarTarget as single source of truth');

console.log('ALL SIDEBAR ACTIVE STATE TESTS ACROSS ALL ROLES PASSED');
