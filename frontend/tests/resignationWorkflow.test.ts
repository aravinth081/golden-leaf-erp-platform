// Regression tests for role-based multi-stage Resignation & Exit Clearance workflows

import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
  resignationService,
  resolveWorkflowType,
  getWorkflowStepsForRecord,
  isResignationRelievedStatus,
} from '../src/services/resignationService';

function runTests(): void {
  let passed = 0;

  // Test 1: Role to workflow mapping
  {
    assert.equal(resolveWorkflowType('branch_manager'), 'BM_FOUR_STAGE');
    assert.equal(resolveWorkflowType('credit_manager'), 'CM_FOUR_STAGE');
    assert.equal(resolveWorkflowType('hr_payroll_manager'), 'HR_ONE_STEP');
    assert.equal(resolveWorkflowType('collection_agent'), 'CRO_FOUR_STAGE');
    passed++;
  }

  // Test 2: Branch Manager (4-Stage): BM Submit (Stage 1) -> HR Accept (Stage 2) -> Admin Accept (Stage 3) -> HR Final (Stage 4)
  {
    const bmRec = resignationService.submitResignation({
      employeeId: 'EMP-BM-101',
      userUid: 'uid-bm-101',
      employeeName: 'Murugan S',
      designation: 'Branch Manager',
      role: 'branch_manager',
      branchId: 'BR-02',
      branchName: 'GOBI MAIN BRANCH',
      dateOfJoining: '2023-01-10',
      category: 'STANDARD_NOTICE',
      reason: 'Personal relocation',
      handoverNotes: 'Branch vault keys & cash handover prepared',
    });

    assert.equal(bmRec.workflowType, 'BM_FOUR_STAGE');
    assert.equal(bmRec.stage1.isApproved, true);
    assert.equal(bmRec.status, 'STAGE_1_APPROVED_STAGE_2_PENDING');

    // Admin cannot skip Stage 2 HR
    assert.throws(
      () => resignationService.approveStage3Admin(bmRec.id, 'Admin', 'Skip test', 'admin', 'ADMIN-1', 'uid-admin'),
      /Stage 2/
    );

    // Non-HR cannot accept Stage 2
    assert.throws(
      () => resignationService.approveStage2HR(bmRec.id, 'BM', 'Wrong role', false, 'branch_manager', 'EMP-BM-9', 'uid-other'),
      /Only HR/
    );

    // HR accepts Stage 2 -> moves to Stage 3 Admin
    const afterS2 = resignationService.approveStage2HR(
      bmRec.id,
      'Divya HR',
      'HR verified notice terms',
      false,
      'hr_payroll_manager',
      'EMP-HR-1',
      'uid-hr-1'
    );
    assert.equal(afterS2.status, 'STAGE_2_APPROVED_STAGE_3_PENDING');
    assert.equal(afterS2.stage2.isApproved, true);

    // HR cannot skip Stage 3 Admin into Stage 4
    assert.throws(
      () => resignationService.approveStage4HRFinal(bmRec.id, 'Divya HR', 'Skip admin', 'hr_payroll_manager', 'EMP-HR-1', 'uid-hr-1'),
      /Stage 3 Admin/
    );

    // Admin accepts Stage 3 -> moves to Stage 4 HR Final (not yet relieved)
    const afterS3 = resignationService.approveStage3Admin(
      bmRec.id,
      'Aravinth Admin',
      'Approved by Admin',
      'admin',
      'ADMIN-1',
      'uid-admin'
    );
    assert.equal(afterS3.status, 'STAGE_3_APPROVED_STAGE_4_PENDING');
    assert.equal(afterS3.stage3.isApproved, true);
    assert.equal(isResignationRelievedStatus(afterS3.status), false);

    // HR finalizes Stage 4 -> Relieved & Letter unlocked
    const afterS4 = resignationService.approveStage4HRFinal(
      bmRec.id,
      'Divya HR',
      'All final checks complete',
      'hr_payroll_manager',
      'EMP-HR-1',
      'uid-hr-1'
    );
    assert.equal(afterS4.status, 'FINAL_APPROVED_RELIEVED');
    assert.equal(afterS4.stage4?.isApproved, true);
    assert.ok(afterS4.stage4?.officialRelievingLetterRefNo?.startsWith('GLF/HR/REL/'));
    assert.equal(getWorkflowStepsForRecord(afterS4).length, 4);
    assert.ok(getWorkflowStepsForRecord(afterS4).every((s) => s.isCompleted));
    passed++;
  }

  // Test 3: Credit Manager (4-Stage): CM Submit (Stage 1) -> HR (Stage 2) -> Admin (Stage 3) -> HR Final (Stage 4)
  {
    const cmRec = resignationService.submitResignation({
      employeeId: 'EMP-CM-201',
      userUid: 'uid-cm-201',
      employeeName: 'Karthik CM',
      designation: 'Credit Manager',
      role: 'credit_manager',
      branchId: 'BR-01',
      branchName: 'Main Branch - Anna Nagar',
      dateOfJoining: '2024-03-01',
      category: 'STANDARD_NOTICE',
      reason: 'Career growth opportunity',
    });

    assert.equal(cmRec.workflowType, 'CM_FOUR_STAGE');
    assert.equal(cmRec.status, 'STAGE_1_APPROVED_STAGE_2_PENDING');
    assert.equal(getWorkflowStepsForRecord(cmRec)[0].title, 'Stage 1: CM Role');

    const s2 = resignationService.approveStage2HR(cmRec.id, 'Divya HR', 'Accepted', false, 'hr_payroll_manager', 'EMP-HR-1', 'uid-hr-1');
    assert.equal(s2.status, 'STAGE_2_APPROVED_STAGE_3_PENDING');

    const s3 = resignationService.approveStage3Admin(cmRec.id, 'Aravinth Admin', 'Accepted', 'admin', 'ADMIN-1', 'uid-admin');
    assert.equal(s3.status, 'STAGE_3_APPROVED_STAGE_4_PENDING');

    const s4 = resignationService.approveStage4HRFinal(cmRec.id, 'Divya HR', 'Released', 'hr_payroll_manager', 'EMP-HR-1', 'uid-hr-1');
    assert.equal(s4.status, 'FINAL_APPROVED_RELIEVED');
    passed++;
  }

  // Test 4: HR Official (1-Step Only): HR Submit -> Admin Approval Only (No HR Stage 2 or Stage 4)
  {
    const hrRec = resignationService.submitResignation({
      employeeId: 'EMP-HR-301',
      userUid: 'uid-hr-301',
      employeeName: 'Divya Natarajan',
      designation: 'HR Official',
      role: 'hr_payroll_manager',
      branchId: 'HO-01',
      branchName: 'Corporate Head Office',
      dateOfJoining: '2023-05-01',
      category: 'STANDARD_NOTICE',
      reason: 'Family commitment',
    });

    assert.equal(hrRec.workflowType, 'HR_ONE_STEP');
    assert.equal(hrRec.status, 'PENDING_ADMIN_SINGLE_STEP');
    assert.equal(getWorkflowStepsForRecord(hrRec).length, 1);

    // HR cannot approve Stage 2 or self-approve
    assert.throws(
      () => resignationService.approveStage2HR(hrRec.id, 'Divya', 'Self', false, 'hr_payroll_manager', 'EMP-HR-301', 'uid-hr-301'),
      /1-step Admin-only/
    );

    // Admin directly approves HR resignation in 1 step
    const finalHr = resignationService.approveStage3Admin(
      hrRec.id,
      'Aravinth Admin',
      'Approved HR separation',
      'admin',
      'ADMIN-1',
      'uid-admin'
    );
    assert.equal(finalHr.status, 'FINAL_APPROVED_RELIEVED');
    assert.equal(finalHr.stage3.isApproved, true);
    assert.equal(finalHr.stage4?.isApproved, true);
    assert.ok(finalHr.stage3.officialRelievingLetterRefNo?.startsWith('GLF/HR/REL/'));
    passed++;
  }

  // Test 5: CRO (4-Stage): CRO Submit -> BM Accept (Stage 1) -> HR (Stage 2) -> Admin (Stage 3) -> HR Final (Stage 4)
  {
    const croRec = resignationService.submitResignation({
      employeeId: 'EMP-CRO-401',
      userUid: 'uid-cro-401',
      employeeName: 'Saravanan CRO',
      designation: 'Customer Relationship Officer (CRO)',
      role: 'collection_agent',
      branchId: 'BR-02',
      branchName: 'GOBI MAIN BRANCH',
      dateOfJoining: '2024-06-15',
      category: 'STANDARD_NOTICE',
      reason: 'Higher studies',
    });

    assert.equal(croRec.workflowType, 'CRO_FOUR_STAGE');
    assert.equal(croRec.status, 'SUBMITTED_STAGE_1_PENDING');

    // HR cannot skip BM Stage 1
    assert.throws(
      () => resignationService.approveStage2HR(croRec.id, 'Divya HR', 'Skip BM', false, 'hr_payroll_manager', 'EMP-HR-1', 'uid-hr-1'),
      /Stage 1/
    );

    // Self-approval blocked at Stage 1
    assert.throws(
      () => resignationService.reassignPortfolioAndApproveStage1(
        croRec.id,
        'BRANCH-POOL',
        'Pool',
        'Saravanan',
        'Self',
        'Route 1',
        'branch_manager',
        'EMP-CRO-401',
        'uid-cro-401'
      ),
      /Self-approval/
    );

    // BM accepts Stage 1 -> moves to Stage 2 HR
    const s1 = resignationService.reassignPortfolioAndApproveStage1(
      croRec.id,
      'EMP-CRO-402',
      'Ramesh CRO',
      'Murugan BM',
      'Handover verified',
      'East Zone Route',
      'branch_manager',
      'EMP-BM-1',
      'uid-bm-1'
    );
    assert.equal(s1.status, 'STAGE_1_APPROVED_STAGE_2_PENDING');

    const s2 = resignationService.approveStage2HR(croRec.id, 'Divya HR', 'Accepted', false, 'hr_payroll_manager', 'EMP-HR-1', 'uid-hr-1');
    assert.equal(s2.status, 'STAGE_2_APPROVED_STAGE_3_PENDING');

    const s3 = resignationService.approveStage3Admin(croRec.id, 'Aravinth Admin', 'Accepted', 'admin', 'ADMIN-1', 'uid-admin');
    assert.equal(s3.status, 'STAGE_3_APPROVED_STAGE_4_PENDING');

    const s4 = resignationService.approveStage4HRFinal(croRec.id, 'Divya HR', 'Final approval', 'hr_payroll_manager', 'EMP-HR-1', 'uid-hr-1');
    assert.equal(s4.status, 'FINAL_APPROVED_RELIEVED');
    passed++;
  }

  // Test 6: Verify UI wiring in AttendanceMonitoringPage and Sidebar
  {
    const monSrc = fs.readFileSync(
      path.resolve(__dirname, '../src/modules/attendance/AttendanceMonitoringPage.tsx'),
      'utf8'
    );
    assert.ok(monSrc.includes("adminAttendanceTab === 'resignation_exit'"));
    assert.ok(monSrc.includes('<ResignationExitPanel />'));

    const sidebarSrc = fs.readFileSync(
      path.resolve(__dirname, '../src/components/layout/Sidebar.tsx'),
      'utf8'
    );
    assert.ok(sidebarSrc.includes('Resignation & Exit Approvals'));
    assert.ok(sidebarSrc.includes("label: 'Attendance, Leave & Exit', roles: ['hr_payroll_manager']"));

    const relievingSrc = fs.readFileSync(
      path.resolve(__dirname, '../src/modules/attendance/components/RelievingLetterModal.tsx'),
      'utf8'
    );
    assert.ok(!relievingSrc.includes('record.branchName'), 'Relieving letter must not mention branchName');
    assert.ok(!relievingSrc.includes('Exit & Clearance Summary'), 'Relieving letter must omit Exit & Clearance Summary columns');
    assert.ok(!relievingSrc.includes('Verified By — HR Department'), 'Relieving letter must omit HR Department signature block');
    assert.ok(relievingSrc.includes('OFFICIAL_SEAL_URL'), 'Relieving letter must display Golden Leaf official seal image');
    passed++;
  }

  console.log(`ALL ${passed} RESIGNATION WORKFLOW TESTS PASSED`);
}

runTests();
