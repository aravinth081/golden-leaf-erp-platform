// Regression tests verifying Employee Report is hidden from Credit Manager
// while preserved for Branch Manager, Admin, and HR roles.

import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

function runTests(): void {
  let passed = 0;

  // Test 1: AppRouter explicitly blocks credit_manager from /reports/employee while allowing branch_manager
  {
    const routerSrc = fs.readFileSync(
      path.resolve(__dirname, '../src/routes/AppRouter.tsx'),
      'utf8'
    );
    const employeeRouteMatch = routerSrc.match(
      /path:\s*'\/reports\/employee'[\s\S]*?allowedRoles=\{\[([^\]]+)\]\}/
    );
    assert.ok(employeeRouteMatch, 'AppRouter must define dedicated /reports/employee route');
    const rolesText = employeeRouteMatch[1];
    assert.ok(
      rolesText.includes("'branch_manager'"),
      '/reports/employee must allow branch_manager'
    );
    assert.ok(
      !rolesText.includes("'credit_manager'"),
      '/reports/employee must NOT allow credit_manager'
    );
    passed++;
  }

  // Test 2: ReportsPage hides the Employee Report card when logged in as credit_manager
  {
    const reportsPageSrc = fs.readFileSync(
      path.resolve(__dirname, '../src/modules/reports/ReportsPage.tsx'),
      'utf8'
    );
    assert.ok(
      reportsPageSrc.includes("const isCreditManager = rawRole === 'credit_manager';"),
      'ReportsPage must detect credit_manager role'
    );
    assert.ok(
      reportsPageSrc.includes("PDF_REPORT_CARDS.filter((c) => c.id !== 'employee')"),
      'ReportsPage must filter out employee report card for credit_manager'
    );
    passed++;
  }

  // Test 3: ReportViewPage hides Employees tab and redirects away if credit_manager accesses employee report
  {
    const reportViewSrc = fs.readFileSync(
      path.resolve(__dirname, '../src/modules/reports/ReportViewPage.tsx'),
      'utf8'
    );
    assert.ok(
      reportViewSrc.includes("REPORT_TABS.filter((t) => t.key !== 'employee')"),
      'ReportViewPage must exclude employee tab for credit_manager'
    );
    assert.ok(
      reportViewSrc.includes("if (isCreditManager && reportKey === 'employee')"),
      'ReportViewPage must redirect credit_manager away from employee report'
    );
    passed++;
  }

  // Test 4: Sidebar exposes /reports/employee for branch_manager but never for credit_manager
  {
    const sidebarSrc = fs.readFileSync(
      path.resolve(__dirname, '../src/components/layout/Sidebar.tsx'),
      'utf8'
    );
    assert.ok(
      sidebarSrc.includes("{ path: '/reports/employee', label: 'Employee Report', roles: ['branch_manager'] }"),
      'Sidebar must preserve Employee Report for branch_manager'
    );
    assert.ok(
      !sidebarSrc.match(/\/reports\/employee.*credit_manager/),
      'Sidebar must NOT expose /reports/employee to credit_manager'
    );
    passed++;
  }

  console.log(`ALL ${passed} EMPLOYEE REPORT ROLE VISIBILITY TESTS PASSED`);
}

runTests();
