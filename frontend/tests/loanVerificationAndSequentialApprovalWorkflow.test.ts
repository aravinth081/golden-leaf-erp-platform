// End-to-End Regression Test:
// Loan Verification & Approval Sequential Workflow, One-Time Locks,
// Per-Stage Remarks Isolation, Mandatory Return-for-Correction, and Guarded Disbursement
import assert from 'node:assert/strict';

// Minimal localStorage polyfill for Node/jiti execution
const storeMap = new Map<string, string>();
(globalThis as any).localStorage = {
  getItem: (k: string) => (storeMap.has(k) ? storeMap.get(k)! : null),
  setItem: (k: string, v: string) => {
    storeMap.set(k, String(v));
  },
  removeItem: (k: string) => {
    storeMap.delete(k);
  },
  clear: () => {
    storeMap.clear();
  },
};

import {
  creditManagerService,
  getWorkflowStageDisplayLabel,
  resolveApplicantWorkflowStage,
} from '../src/services/creditManagerService';
import { getNotificationsForRole } from '../src/services/loanWorkflowNotifications';

declare const require: any;
const {
  applyAdminApproval,
  applyBmDisbursement,
  applyBmVerification,
  applyCmSubStageDecision,
  applyCroResubmission,
  applyReturnForCorrection,
  clearWorkflowRecordsForTest,
  seedWorkflowRecordForTest,
} = require('../../backend/src/controllers/loanApprovalWorkflowController') as Record<string, (...args: any[]) => any>;

// Reset test storage
localStorage.clear();

// 1. Create fresh application (CRO enrollment)
const created = creditManagerService.addApplicant({
  customerId: 'GLF-C-TEST-9901',
  customerName: 'Selvi Natarajan',
  phone: '9876543210',
  address: '12 Gandhi Road, Gobichettipalayam',
  branchId: 'BR-6805',
  groupName: 'GRP-001 (Malar SHG)',
  loanAmount: 30000,
  tenorWeeks: 25,
  proposedEmi: 1400,
  aadhaarNumber: '456712349876',
  panNumber: 'ABCDE1234F',
  registeredBy: 'Saravanan (CRO)',
});

assert.equal(resolveApplicantWorkflowStage(created), 'PENDING_CM_VERIFICATION');

// 2. Premature Final Approval and Premature Disbursement MUST fail
assert.throws(
  () => creditManagerService.finalizeCustomerApproval(created.id, 'Approved', 'Premature', 'Abirami'),
  /Cannot complete Final Customer Approval/
);
assert.throws(
  () =>
    creditManagerService.branchManagerDisburseLoan(created.id, {
      utrNumber: 'UTR-PREMATURE',
      disbursementMode: 'NEFT',
      bmName: 'Murugan',
    }),
  /Disbursement is blocked before Admin approval/
);

// 3. Stage 1 Customer Verification + repeat rejection + per-stage remark isolation
const s1 = creditManagerService.updateCustomerVerification(
  created.id,
  'Verified',
  'Stage 1: Residence checked.',
  'Abirami'
);
assert.equal(s1.customerVerificationRemarks, 'Stage 1: Residence checked.');
assert.equal(s1.finalApprovalRemarks ?? '', '');
assert.throws(
  () => creditManagerService.updateCustomerVerification(created.id, 'Verified', 'Duplicate', 'Abirami'),
  /already approved/
);

// 4. Stage 2 KYC, Stage 3 Docs, Stage 4 Recommendation + repeat locks
creditManagerService.updateKycVerification(created.id, 'Verified', 'Stage 2: Aadhaar/PAN OK.', 'Abirami');
assert.throws(
  () => creditManagerService.updateKycVerification(created.id, 'Verified', 'Dup KYC', 'Abirami'),
  /already approved/
);

creditManagerService.verifyAllStageDocuments(created.id, 'Verified', 'Stage 3: Docs clear.', 'Abirami');
assert.equal(
  creditManagerService.getApplicantById(created.id)!.documentVerificationRemarks,
  'Stage 3: Docs clear.'
);
assert.throws(
  () => creditManagerService.verifyAllStageDocuments(created.id, 'Verified', 'Dup Docs', 'Abirami'),
  /already verified/
);
assert.throws(
  () => creditManagerService.updateDocumentStatus(created.id, created.documents[0].id, 'rejected', 'Late reject'),
  /already verified/
);

creditManagerService.updateLoanRecommendation(created.id, 'Approved', 'Stage 4: Recommend ₹30k.', 30000, 25, 'Abirami');
assert.throws(
  () => creditManagerService.updateLoanRecommendation(created.id, 'Approved', 'Dup Rec', 30000, 25, 'Abirami'),
  /already approved/
);

// Confirm Stage 1 remarks were NEVER overwritten by later stages
const beforeReturn = creditManagerService.getApplicantById(created.id)!;
assert.equal(beforeReturn.customerVerificationRemarks, 'Stage 1: Residence checked.');
assert.equal(beforeReturn.kycRemarks, 'Stage 2: Aadhaar/PAN OK.');
assert.equal(beforeReturn.documentVerificationRemarks, 'Stage 3: Docs clear.');
assert.equal(beforeReturn.recommendationNotes, 'Stage 4: Recommend ₹30k.');

// 5. Return for Correction (CM -> Field Officer) requires mandatory note
assert.throws(
  () =>
    creditManagerService.returnApplicationForCorrection({
      id: created.id,
      fromRole: 'credit_manager',
      toRole: 'field_officer',
      stage: 'kyc',
      notes: '   ',
      actorName: 'Abirami',
    }),
  /mandatory/
);

const returnedToCro = creditManagerService.returnApplicationForCorrection({
  id: created.id,
  fromRole: 'credit_manager',
  toRole: 'field_officer',
  stage: 'kyc',
  targetStages: ['kyc'],
  notes: 'Re-upload clear Aadhaar back image.',
  actorName: 'Abirami',
});
assert.equal(resolveApplicantWorkflowStage(returnedToCro), 'RETURNED_FOR_CORRECTION');
assert.equal(returnedToCro.returnedToRole, 'field_officer');
assert.equal(returnedToCro.customerVerificationStatus, 'Verified'); // Stage 1 stays verified
assert.equal(returnedToCro.kycStatus, 'Pending'); // ONLY returned stage reactivates
assert.equal(returnedToCro.documentStatus, 'Verified'); // Stage 3 stays verified
assert.equal(creditManagerService.getApplicationsReturnedForCro('BR-6805').some((a) => a.id === created.id), true);

const croNotifsBefore = getNotificationsForRole('collection_agent', 'BR-6805');
assert.ok(croNotifsBefore.some((n) => n.applicationId === created.id && n.statusLabel === 'Returned for Correction'));

// Field Officer resubmits back to Credit Manager
const resubmitted = creditManagerService.resubmitReturnedApplication(
  created.id,
  { address: '12A Gandhi Road, Gobichettipalayam' },
  'Uploaded sharp Aadhaar back copy.',
  'Saravanan (CRO)'
);
assert.equal(resolveApplicantWorkflowStage(resubmitted), 'PENDING_CM_VERIFICATION');
assert.equal(creditManagerService.getApplicationsReturnedForCro('BR-6805').length, 0);
assert.equal(resubmitted.customerVerificationStatus, 'Verified');
assert.equal(resubmitted.kycStatus, 'Pending');
assert.ok(
  resubmitted.history?.some((h) => h.remarks.includes('Re-upload clear Aadhaar back image.')),
  'Old correction note must remain in audit timeline'
);

// CM re-verifies ONLY Stage 2 KYC and grants Stage 5 Final Approval -> Pending BM Verification
creditManagerService.updateKycVerification(created.id, 'Verified', 'Re-verified clear Aadhaar.', 'Abirami');
const cmFinal = creditManagerService.finalizeCustomerApproval(
  created.id,
  'Approved',
  'All 5 stages approved cleanly.',
  'Abirami',
  30000
);
assert.equal(resolveApplicantWorkflowStage(cmFinal), 'PENDING_BM_VERIFICATION');
assert.equal(getWorkflowStageDisplayLabel(resolveApplicantWorkflowStage(cmFinal)), 'Pending BM Verification');
// Edit Details and repeat Final Approval must be blocked now
assert.throws(
  () => creditManagerService.updateApplicant(created.id, { phone: '9999999999' }),
  /read-only after Credit Manager Final Approval/
);
assert.throws(
  () => creditManagerService.finalizeCustomerApproval(created.id, 'Approved', 'Dup Final', 'Abirami', 30000),
  /cannot be performed/
);
// Stage 1 remarks must remain untouched after Final Approval!
assert.equal(cmFinal.customerVerificationRemarks, 'Stage 1: Residence checked.');
assert.equal(cmFinal.finalApprovalRemarks, 'All 5 stages approved cleanly.');
// BM queue & notification check
assert.equal(creditManagerService.getApplicationsForBranchManagerApproval('BR-6805').some((a) => a.id === created.id), true);
const bmNotifsAfterCm = getNotificationsForRole('branch_manager', 'BR-6805').filter(
  (n) => n.applicationId === created.id && n.statusLabel === 'Pending BM Verification'
);
assert.equal(bmNotifsAfterCm.length, 1);

// 6. BM Returns to Credit Manager -> CM re-approves Final Approval -> Back in BM Queue
const returnedToCm = creditManagerService.returnApplicationForCorrection({
  id: created.id,
  fromRole: 'branch_manager',
  toRole: 'credit_manager',
  targetStages: ['approval'],
  notes: 'Confirm EMI schedule before forwarding to Admin.',
  actorName: 'Murugan (BM)',
});
assert.equal(resolveApplicantWorkflowStage(returnedToCm), 'PENDING_CM_VERIFICATION');
assert.equal(creditManagerService.getApplicationsForBranchManagerApproval('BR-6805').some((a) => a.id === created.id), false);

creditManagerService.finalizeCustomerApproval(created.id, 'Approved', 'EMI schedule confirmed.', 'Abirami', 30000);
assert.equal(creditManagerService.getApplicationsForBranchManagerApproval('BR-6805').some((a) => a.id === created.id), true);

// 7. Branch Manager Verifies -> Pending Admin Approval
const bmVerified = creditManagerService.branchManagerApprove(
  created.id,
  'Verified branch records.',
  'Murugan (BM)',
  'BR-6805'
);
assert.equal(resolveApplicantWorkflowStage(bmVerified), 'PENDING_ADMIN_APPROVAL');
assert.equal(getWorkflowStageDisplayLabel(resolveApplicantWorkflowStage(bmVerified)), 'Pending Admin Approval');
assert.throws(
  () => creditManagerService.branchManagerApprove(created.id, 'Dup BM', 'Murugan (BM)', 'BR-6805'),
  /blocked/
);
// Disbursement MUST STILL BE IMPOSSIBLE before Admin approval!
assert.throws(
  () =>
    creditManagerService.branchManagerDisburseLoan(created.id, {
      utrNumber: 'UTR-BEFORE-ADMIN',
      disbursementMode: 'NEFT',
      bmName: 'Murugan (BM)',
    }),
  /Disbursement is blocked before Admin approval/
);

// 8. Admin Returns to BM -> BM Re-Verifies -> Back in Admin Queue
const returnedToBm = creditManagerService.returnApplicationForCorrection({
  id: created.id,
  fromRole: 'admin',
  toRole: 'branch_manager',
  notes: 'Verify group leader attendance sign-off.',
  actorName: 'Admin',
});
assert.equal(resolveApplicantWorkflowStage(returnedToBm), 'PENDING_BM_VERIFICATION');
assert.equal(creditManagerService.getApplicationsForAdminFinalApproval('BR-6805').some((a) => a.id === created.id), false);
assert.equal(creditManagerService.getApplicationsForBranchManagerApproval('BR-6805').some((a) => a.id === created.id), true);

creditManagerService.branchManagerApprove(created.id, 'Group leader sign-off attached.', 'Murugan (BM)', 'BR-6805');
assert.equal(creditManagerService.getApplicationsForAdminFinalApproval('BR-6805').some((a) => a.id === created.id), true);

// 9. Admin Approves -> Approved, Ready for Disbursement (NO disbursement yet)
const adminApproved = creditManagerService.adminApproveForDisbursement(created.id, {
  remarks: 'Approved by Head Office Admin.',
  adminName: 'Super Admin',
});
assert.equal(resolveApplicantWorkflowStage(adminApproved), 'READY_FOR_DISBURSEMENT');
assert.equal(
  getWorkflowStageDisplayLabel(resolveApplicantWorkflowStage(adminApproved)),
  'Approved, Ready for Disbursement'
);
assert.equal(adminApproved.disbursedAt, undefined);
assert.throws(
  () => creditManagerService.adminApproveForDisbursement(created.id, { adminName: 'Super Admin' }),
  /blocked/
);
assert.equal(creditManagerService.getApplicationsReadyForBmDisbursement('BR-6805').some((a) => a.id === created.id), true);

// 10. Branch Manager Performs Final Disbursement (ONCE ONLY)
const disbursed = creditManagerService.branchManagerDisburseLoan(created.id, {
  utrNumber: 'UTR-2026-9901',
  disbursementMode: 'NEFT',
  remarks: 'Disbursed to customer account.',
  bmName: 'Murugan (BM)',
});
assert.equal(resolveApplicantWorkflowStage(disbursed), 'DISBURSED');
assert.equal(getWorkflowStageDisplayLabel(resolveApplicantWorkflowStage(disbursed)), 'Disbursed');
assert.equal(creditManagerService.getApplicationsReadyForBmDisbursement('BR-6805').some((a) => a.id === created.id), false);
// Double disbursement MUST fail
assert.throws(
  () =>
    creditManagerService.branchManagerDisburseLoan(created.id, {
      utrNumber: 'UTR-2026-DUP',
      disbursementMode: 'NEFT',
      bmName: 'Murugan (BM)',
    }),
  /already been disbursed/
);

// 11. Backend Controller State Machine Parity Check
clearWorkflowRecordsForTest();
seedWorkflowRecordForTest({
  id: 'APP-BE-001',
  loanType: 'GROUP',
  branchId: 'BR-6805',
  customerName: 'Selvi Natarajan',
  workflowStageStatus: 'PENDING_CM_VERIFICATION',
  cmSubStages: {
    customer: { status: 'Pending' },
    kyc: { status: 'Pending' },
    docs: { status: 'Pending' },
    recommend: { status: 'Pending' },
    approval: { status: 'Pending' },
  },
  auditTimeline: [],
  notifications: [],
});

const step1 = applyCmSubStageDecision(
  {
    id: 'APP-BE-001',
    loanType: 'GROUP',
    branchId: 'BR-6805',
    customerName: 'Selvi Natarajan',
    workflowStageStatus: 'PENDING_CM_VERIFICATION',
    cmSubStages: {
      customer: { status: 'Pending' },
      kyc: { status: 'Pending' },
      docs: { status: 'Pending' },
      recommend: { status: 'Pending' },
      approval: { status: 'Pending' },
    },
    auditTimeline: [],
    notifications: [],
  },
  'customer',
  'Verified',
  'OK',
  'Abirami'
);
assert.equal(step1.ok, true);
const rec = applyCmSubStageDecision(step1.record, 'kyc', 'Verified', 'OK', 'Abirami');
assert.equal(rec.ok, true);
if (rec.ok) {
  const dupKyc = applyCmSubStageDecision(rec.record, 'kyc', 'Verified', 'Dup', 'Abirami');
  assert.equal(dupKyc.ok, false);

  const ret = applyReturnForCorrection(rec.record, {
    fromRole: 'credit_manager',
    toRole: 'field_officer',
    targetStages: ['kyc'],
    notes: 'Re-upload',
    actor: 'Abirami',
  });
  assert.equal(ret.ok, true);
  if (ret.ok) {
    assert.equal(ret.record.workflowStageStatus, 'RETURNED_FOR_CORRECTION');
    const res = applyCroResubmission(ret.record, 'Fixed', 'Saravanan');
    assert.equal(res.ok, true);
    if (res.ok) {
      assert.equal(res.record.cmSubStages.customer.status, 'Verified');
      assert.equal(res.record.cmSubStages.kyc.status, 'Pending');
      applyCmSubStageDecision(res.record, 'kyc', 'Verified', 'OK', 'Abirami');
      applyCmSubStageDecision(res.record, 'docs', 'Verified', 'OK', 'Abirami');
      applyCmSubStageDecision(res.record, 'recommend', 'Approved', 'OK', 'Abirami');
      const cmDone = applyCmSubStageDecision(res.record, 'approval', 'Approved', 'OK', 'Abirami');
      assert.equal(cmDone.ok, true);
      if (cmDone.ok) {
        assert.equal(cmDone.record.workflowStageStatus, 'PENDING_BM_VERIFICATION');
        const prematureDisb = applyBmDisbursement(cmDone.record, {
          utrNumber: 'U1',
          transactionId: 'T1',
          actor: 'Murugan',
        });
        assert.equal(prematureDisb.ok, false);
        const bmDone = applyBmVerification(cmDone.record, 'Approved', 'BM OK', 'Murugan');
        assert.equal(bmDone.ok, true);
        if (bmDone.ok) {
          assert.equal(bmDone.record.workflowStageStatus, 'PENDING_ADMIN_APPROVAL');
          const admDone = applyAdminApproval(bmDone.record, 'Approved', 'Admin OK', 'Admin');
          assert.equal(admDone.ok, true);
          if (admDone.ok) {
            assert.equal(admDone.record.workflowStageStatus, 'READY_FOR_DISBURSEMENT');
            const disbDone = applyBmDisbursement(admDone.record, {
              utrNumber: 'UTR-BE-1',
              transactionId: 'TXN-BE-1',
              actor: 'Murugan',
            });
            assert.equal(disbDone.ok, true);
            if (disbDone.ok) {
              assert.equal(disbDone.record.workflowStageStatus, 'DISBURSED');
              const dupDisb = applyBmDisbursement(disbDone.record, {
                utrNumber: 'UTR-BE-2',
                transactionId: 'TXN-BE-2',
                actor: 'Murugan',
              });
              assert.equal(dupDisb.ok, false);
            }
          }
        }
      }
    }
  }
}

console.log('ALL SEQUENTIAL LOAN VERIFICATION & APPROVAL WORKFLOW TESTS PASSED');
process.exit(0);
