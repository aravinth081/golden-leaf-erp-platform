// Regression tests for Leave & On-Duty (OD) multi-tier routing, quotas, self-approval locks, and balance computation

import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
  submitLeaveODRequest,
  approveLeaveODRequest,
  rejectLeaveODRequest,
  cancelLeaveODRequest,
  getLeaveBalance,
  getStoredLeaveRequests,
  requiresAdminLeaveApproval,
  getActiveLeaveForDate,
  resolveUserLeaveIdentity,
} from '../src/services/leaveService';
import { markAttendanceToday, getTodayDateString } from '../src/services/attendanceGateService';
import type { AuthUser, UserRole } from '../src/types';

function runTests(): void {
  let passed = 0;

  // Test 1: Role routing distinguishes Credit Manager (BM approval) vs BM/HR (Admin approval)
  {
    assert.equal(requiresAdminLeaveApproval('collection_agent', 'Customer Relationship Officer (CRO)'), false);
    assert.equal(requiresAdminLeaveApproval('credit_manager', 'Credit Manager'), false);
    assert.equal(requiresAdminLeaveApproval('branch_manager', 'Branch Manager'), true);
    assert.equal(requiresAdminLeaveApproval('hr_payroll_manager', 'HR & Payroll Manager'), true);
    assert.equal(requiresAdminLeaveApproval('area_manager', 'Area Manager'), true);
    passed++;
  }

  // Test 2: Credit Manager & CRO requests go to PENDING_BRANCH_MANAGER; BM approves -> APPROVED & updates balances
  {
    const today = new Date().toISOString().slice(0, 10);
    const cmReq = submitLeaveODRequest({
      employeeId: 'EMP-CM-01',
      userUid: 'uid-cm-01',
      employeeName: 'Karthik CM',
      role: 'credit_manager',
      roleTitle: 'Credit Manager',
      branchId: 'BR-02',
      branchName: 'GOBI MAIN BRANCH',
      category: 'LEAVE',
      leaveType: 'Casual Leave (CL)',
      startDate: today,
      endDate: today,
      durationDays: 1,
      isHalfDay: false,
      reason: 'Attending family function out of station',
    });

    assert.equal(cmReq.status, 'PENDING_BRANCH_MANAGER');
    assert.equal(cmReq.approverRole, 'branch_manager');

    // Duplicate overlapping date submission must fail cleanly
    assert.throws(
      () =>
        submitLeaveODRequest({
          employeeId: 'EMP-CM-01',
          userUid: 'uid-cm-01',
          employeeName: 'Karthik CM',
          role: 'credit_manager',
          roleTitle: 'Credit Manager',
          branchId: 'BR-02',
          branchName: 'GOBI MAIN BRANCH',
          category: 'LEAVE',
          leaveType: 'Casual Leave (CL)',
          startDate: today,
          endDate: today,
          durationDays: 1,
          isHalfDay: false,
          reason: 'Duplicate overlap test',
        }),
      /already have an active LEAVE request/
    );

    // Self-approval blocked
    assert.throws(
      () => approveLeaveODRequest(cmReq.id, 'Karthik CM', 'Branch Manager', 'Self', 'EMP-CM-01'),
      /Self-approval/
    );

    // CRO cannot approve Branch Manager queue
    assert.throws(
      () => approveLeaveODRequest(cmReq.id, 'Saravanan', 'collection_agent', 'Invalid role', 'EMP-CRO-9'),
      /Only Branch Manager/
    );

    // Branch Manager approves cleanly
    const approved = approveLeaveODRequest(cmReq.id, 'Murugan S', 'Branch Manager', 'Covered by alternate CM', 'EMP-BM-01');
    assert.equal(approved?.status, 'APPROVED');

    // Duplicate approval blocked
    assert.throws(
      () => approveLeaveODRequest(cmReq.id, 'Murugan S', 'Branch Manager', 'Again', 'EMP-BM-01'),
      /already approved/
    );

    const bal = getLeaveBalance('EMP-CM-01', 'Karthik CM', 'uid-cm-01');
    assert.equal(bal.casualLeave.used, 1);
    assert.equal(bal.casualLeave.remaining, 5);
    assert.equal(bal.totalAnnualLeave.remaining, 11);
    passed++;
  }

  // Test 3: Branch Manager & HR requests go to PENDING_ADMIN; only Admin can approve/reject
  {
    const nextMonthDate = `${new Date().getFullYear()}-${String(new Date().getMonth() + 1).padStart(2, '0')}-15`;
    const bmOd = submitLeaveODRequest({
      employeeId: 'EMP-BM-02',
      userUid: 'uid-bm-02',
      employeeName: 'Murugan S',
      role: 'branch_manager',
      roleTitle: 'Branch Manager',
      branchId: 'BR-02',
      branchName: 'GOBI MAIN BRANCH',
      category: 'OD',
      leaveType: 'Regional / Head Office Training',
      startDate: nextMonthDate,
      endDate: nextMonthDate,
      durationDays: 0.5,
      isHalfDay: true,
      halfDaySession: 'Morning',
      destinationLocation: 'Chennai Regional HQ',
      reason: 'Monthly branch review & audit briefing at Head Office',
    });

    assert.equal(bmOd.status, 'PENDING_ADMIN');
    assert.equal(bmOd.approverRole, 'admin');

    // Non-admin cannot approve PENDING_ADMIN
    assert.throws(
      () => approveLeaveODRequest(bmOd.id, 'Divya HR', 'HR Manager', 'Trying non-admin', 'EMP-HR-01'),
      /Head Office Admin/
    );

    const approvedOd = approveLeaveODRequest(bmOd.id, 'Aravinth Admin', 'Admin', 'Travel approved', 'ADMIN-01');
    assert.equal(approvedOd?.status, 'APPROVED');

    const bal = getLeaveBalance('EMP-BM-02', 'Murugan S', 'uid-bm-02');
    assert.equal(bal.onDutyDaysThisMonth, 0.5);
    passed++;
  }

  // Test 4: CRO withdrawal and Rejection workflow + AttendancePage & LeaveODPanel integration check
  {
    const croLeave = submitLeaveODRequest({
      employeeId: 'EMP-CRO-11',
      userUid: 'uid-cro-11',
      employeeName: 'Anitha CRO',
      role: 'collection_agent',
      roleTitle: 'Customer Relationship Officer (CRO)',
      branchId: 'BR-01',
      branchName: 'Main Branch - Anna Nagar',
      category: 'LEAVE',
      leaveType: 'Sick / Medical Leave (SL)',
      startDate: '2026-12-20',
      endDate: '2026-12-21',
      durationDays: 2,
      isHalfDay: false,
      reason: 'High fever & medical rest prescribed',
    });

    assert.equal(cancelLeaveODRequest(croLeave.id), true);
    const stored = getStoredLeaveRequests().find((r) => r.id === croLeave.id);
    assert.equal(stored?.status, 'CANCELLED');

    const croLeave2 = submitLeaveODRequest({
      employeeId: 'EMP-CRO-12',
      userUid: 'uid-cro-12',
      employeeName: 'Vignesh CRO',
      role: 'collection_agent',
      roleTitle: 'Customer Relationship Officer (CRO)',
      branchId: 'BR-01',
      branchName: 'Main Branch - Anna Nagar',
      category: 'OD',
      leaveType: 'Recovery Drive / Irregular Accounts',
      startDate: '2026-12-22',
      endDate: '2026-12-22',
      durationDays: 1,
      isHalfDay: false,
      destinationLocation: 'Center 04 Shenoy Nagar',
      reason: 'Special overdue collection drive',
    });
    const rej = rejectLeaveODRequest(croLeave2.id, 'Murugan S', 'Branch Manager', 'Rescheduled to Friday', 'EMP-BM-01');
    assert.equal(rej?.status, 'REJECTED');

    const panelSrc = fs.readFileSync(path.resolve(__dirname, '../src/modules/attendance/LeaveODPanel.tsx'), 'utf8');
    assert.ok(panelSrc.includes('requiresAdminLeaveApproval'));
    assert.ok(panelSrc.includes('getStoredBranches'));
    assert.ok(!panelSrc.includes("const branchName = 'Main Branch - Anna Nagar';"));

    const attSrc = fs.readFileSync(path.resolve(__dirname, '../src/modules/attendance/AttendancePage.tsx'), 'utf8');
    assert.ok(attSrc.includes('getActiveLeaveForDate'));
    assert.ok(attSrc.includes('leave-attendance-blocked'));
    passed++;
  }

  // Test 5: Applying for Leave on any date marks that date as LEAVE and blocks Attendance marking across all roles (BM, CM, HR, CRO)
  {
    const todayStr = getTodayDateString();
    const rolesToTest: Array<{ role: UserRole; roleTitle: string; uid: string; empId: string; name: string }> = [
      { role: 'branch_manager', roleTitle: 'Branch Manager', uid: 'uid-bm-leave', empId: 'EMP-BM-99', name: 'Loki BM' },
      { role: 'credit_manager', roleTitle: 'Credit Manager', uid: 'uid-cm-leave', empId: 'EMP-CM-99', name: 'Raja CM' },
      { role: 'hr_payroll_manager', roleTitle: 'HR & Payroll Manager', uid: 'uid-hr-leave', empId: 'EMP-HR-99', name: 'Divya HR' },
      { role: 'collection_agent', roleTitle: 'Customer Relationship Officer (CRO)', uid: 'uid-cro-leave', empId: 'EMP-CRO-99', name: 'Kumar CRO' },
    ];

    for (const actor of rolesToTest) {
      const leaveReq = submitLeaveODRequest({
        employeeId: actor.empId,
        userUid: actor.uid,
        employeeName: actor.name,
        role: actor.role,
        roleTitle: actor.roleTitle,
        branchId: 'BR-02',
        branchName: 'GOBI MAIN BRANCH',
        category: 'LEAVE',
        leaveType: 'Casual Leave (CL)',
        startDate: todayStr,
        endDate: todayStr,
        durationDays: 1,
        isHalfDay: false,
        reason: `Leave applied for ${actor.role} testing`,
      });

      const authUser: AuthUser = {
        uid: actor.uid,
        employeeId: actor.empId,
        email: `${actor.uid}@goldenleaf.in`,
        displayName: actor.name,
        photoURL: null,
        phoneNumber: null,
        emailVerified: true,
        customClaims: {
          role: actor.role,
          branchId: 'BR-02',
          branchName: 'GOBI MAIN BRANCH',
          companyId: 'GLF',
        },
      };

      const active = getActiveLeaveForDate(todayStr, resolveUserLeaveIdentity(authUser));
      assert.ok(active, `Expected active Leave for ${actor.role}`);
      assert.equal(active?.id, leaveReq.id);

      assert.throws(
        () => markAttendanceToday(authUser, '09:00 AM'),
        /Attendance Blocked/,
        `Attendance punch must be blocked when ${actor.role} is on Leave`
      );
    }
    passed++;
  }

  console.log(`ALL ${passed} LEAVE & OD WORKFLOW TESTS PASSED`);
}

runTests();
