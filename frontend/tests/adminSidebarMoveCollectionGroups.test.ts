// Regression Test: Admin Sidebar removes Customers & Centers and moves Collection Groups under Loans & Approvals
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const sidebarSrc = fs.readFileSync(
  path.resolve(__dirname, '../src/components/layout/Sidebar.tsx'),
  'utf8'
);

const adminBlockMatch = sidebarSrc.match(
  /ADMIN EXCLUSIVE NAVIGATION[\s\S]*?(?=\/\/ ── HR & PAYROLL FINANCE MANAGER)/
);
assert.ok(adminBlockMatch, 'Could not locate ADMIN EXCLUSIVE NAVIGATION block in Sidebar.tsx');
const adminBlock = adminBlockMatch[0];

// 1. Customers & Centers parent + removed subsections must not appear in Admin navigation
assert.ok(
  !adminBlock.includes("label: 'Customers & Centers'") &&
    !adminBlock.includes("path: '/customers-menu'"),
  'Admin sidebar must remove Customers & Centers section'
);
assert.ok(
  !adminBlock.includes("label: 'Manage Customers'") &&
    !adminBlock.includes("label: 'Customer Search'") &&
    !adminBlock.includes("label: 'Locate Center'"),
  'Admin sidebar must remove Manage Customers, Customer Search, and Locate Center'
);

// 2. Loans & Approvals retains all existing subsections and includes Collection Groups
const loansBlockMatch = adminBlock.match(
  /path:\s*'\/loans'[\s\S]*?subItems:\s*\[[\s\S]*?\],\s*\},/
);
assert.ok(loansBlockMatch, 'Could not locate Admin Loans & Approvals block');
const loansBlock = loansBlockMatch[0];

for (const expectedLabel of [
  'Gold Loans',
  'Business Loans',
  'Final Approval & TXN Release',
  'Group Loans & Disbursements',
  'Collection Groups',
]) {
  assert.ok(
    loansBlock.includes(`label: '${expectedLabel}'`),
    `Admin Loans & Approvals must include '${expectedLabel}'`
  );
}
assert.ok(
  !loansBlock.includes("path: '/admin/loans/rate-slabs'"),
  'Admin Loans & Approvals must not duplicate Group Loan Interest Slabs (kept under Loan Interest & Fee Settings)'
);
assert.ok(
  adminBlock.includes("path: '/admin/loans/rate-slabs', label: 'Group Loan Interest & Fees', roles: ['admin']"),
  'Admin Loan Interest & Fee Settings must contain the single Group Loan Interest & Fees entry'
);
assert.ok(
  loansBlock.includes("path: '/collection-groups', label: 'Collection Groups', roles: ['admin']"),
  'Admin Loans & Approvals must contain Collection Groups route'
);

// 3. Other roles remain untouched
assert.ok(
  sidebarSrc.includes("{ path: '/customers', label: 'Manage Customers', icon: <Users size={20} />, roles: ['branch_manager'] }"),
  'Branch Manager Manage Customers sidebar entry must remain intact'
);
assert.ok(
  sidebarSrc.includes("{ path: '/client-search', label: 'Customer Search', roles: ['collection_agent'] }"),
  'CRO Customer Search sidebar entry must remain intact'
);
assert.ok(
  sidebarSrc.includes("roles: ['credit_manager']"),
  'Credit Manager sidebar entries must remain intact'
);

console.log('ALL ADMIN SIDEBAR COLLECTION GROUPS TESTS PASSED');
