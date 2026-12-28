// ──────────────────────────────────────────────────
// Golden Leaf Finance — Loan Approval Workflow Backend Controller
// Authoritative 4-Step Sequential Approval, Return & Disbursement State Machine
// Enforces:
//   1. One-time approval per stage/step (rejects duplicate approvals with 409)
//   2. Strictly sequential role transitions:
//      CM Verification & Final Approval -> PENDING_BM_VERIFICATION
//      BM Verify                        -> PENDING_ADMIN_APPROVAL
//      Admin Approve                    -> READY_FOR_DISBURSEMENT
//      BM Disburse                      -> DISBURSED (impossible before Admin approval)
//   3. Mandatory Return for Correction notes + role-wise routing
//   4. Single-emit notifications and full audit timeline
// ──────────────────────────────────────────────────

import type { Response } from 'express';
import type { AuthenticatedRequest } from '../middleware/authMiddleware';

export type BackendLoanWorkflowStageStatus =
  | 'PENDING_CM_VERIFICATION'
  | 'RETURNED_FOR_CORRECTION'
  | 'PENDING_BM_VERIFICATION'
  | 'PENDING_ADMIN_APPROVAL'
  | 'READY_FOR_DISBURSEMENT'
  | 'DISBURSED'
  | 'REJECTED';

export type BackendCmSubStageKey = 'customer' | 'kyc' | 'docs' | 'recommend' | 'approval';

export interface BackendLoanWorkflowRecord {
  id: string;
  loanType: 'GROUP' | 'BUSINESS' | 'OTHER';
  branchId: string;
  customerName: string;
  workflowStageStatus: BackendLoanWorkflowStageStatus;
  cmSubStages: Record<
    BackendCmSubStageKey,
    {
      status: 'Pending' | 'Verified' | 'Approved' | 'Rejected';
      remarks?: string;
      actor?: string;
      at?: string;
    }
  >;
  returnedToRole?: 'field_officer' | 'credit_manager' | 'branch_manager';
  returnedFromRole?: 'credit_manager' | 'branch_manager' | 'admin';
  returnedStages?: BackendCmSubStageKey[];
  correctionRemarks?: string;
  correctionRequestedBy?: string;
  correctionRequestedAt?: string;
  branchManagerVerifiedBy?: string;
  branchManagerVerifiedAt?: string;
  branchManagerRemarks?: string;
  adminApprovedBy?: string;
  adminApprovedAt?: string;
  adminRemarks?: string;
  disbursedByBm?: string;
  disbursedAt?: string;
  disbursementUtr?: string;
  disbursementTransactionId?: string;
  auditTimeline: Array<{
    id: string;
    date: string;
    stage: string;
    action: string;
    actor: string;
    previousStatus: string;
    updatedStatus: string;
    remarks: string;
  }>;
  notifications: Array<{
    id: string;
    dedupeKey: string;
    targetRole: string;
    title: string;
    message: string;
    createdAt: string;
  }>;
}

const workflowRecords = new Map<string, BackendLoanWorkflowRecord>();

export function seedWorkflowRecordForTest(record: BackendLoanWorkflowRecord): void {
  workflowRecords.set(record.id, record);
}

export function clearWorkflowRecordsForTest(): void {
  workflowRecords.clear();
}

export function getWorkflowRecordById(id: string): BackendLoanWorkflowRecord | undefined {
  return workflowRecords.get(id);
}

function appendNotificationOnce(
  rec: BackendLoanWorkflowRecord,
  dedupeKey: string,
  targetRole: string,
  title: string,
  message: string
): void {
  if (rec.notifications.some((n) => n.dedupeKey === dedupeKey)) return;
  rec.notifications.unshift({
    id: `NTF-${Date.now()}-${rec.notifications.length + 1}`,
    dedupeKey,
    targetRole,
    title,
    message,
    createdAt: new Date().toISOString(),
  });
}

export function applyCmSubStageDecision(
  rec: BackendLoanWorkflowRecord,
  stage: BackendCmSubStageKey,
  decision: 'Verified' | 'Approved' | 'Rejected',
  remarks: string,
  actor: string
): { ok: true; record: BackendLoanWorkflowRecord } | { ok: false; status: number; error: string } {
  if (rec.workflowStageStatus !== 'PENDING_CM_VERIFICATION') {
    return {
      ok: false,
      status: 409,
      error: `Application is currently "${rec.workflowStageStatus}" and cannot be modified at Credit Manager stage "${stage}".`,
    };
  }

  const currentStage = rec.cmSubStages[stage];
  if (currentStage.status === 'Verified' || currentStage.status === 'Approved') {
    return {
      ok: false,
      status: 409,
      error: `Stage "${stage}" is already approved and locked.`,
    };
  }

  if (stage === 'approval' && decision === 'Approved') {
    const prereqs: BackendCmSubStageKey[] = ['customer', 'kyc', 'docs', 'recommend'];
    const pendingPrereq = prereqs.find(
      (k) => rec.cmSubStages[k].status !== 'Verified' && rec.cmSubStages[k].status !== 'Approved'
    );
    if (pendingPrereq) {
      return {
        ok: false,
        status: 400,
        error: `Complete stage "${pendingPrereq}" before Final Approval.`,
      };
    }
  }

  const now = new Date().toISOString();
  const prevStatus = currentStage.status;
  rec.cmSubStages[stage] = {
    status: decision,
    remarks: remarks.trim(),
    actor,
    at: now,
  };

  if (decision === 'Rejected') {
    rec.workflowStageStatus = 'REJECTED';
    rec.auditTimeline.unshift({
      id: `AUD-${Date.now()}-${rec.auditTimeline.length + 1}`,
      date: now,
      stage,
      action: 'Rejected',
      actor,
      previousStatus: prevStatus,
      updatedStatus: 'REJECTED',
      remarks: remarks.trim(),
    });
    return { ok: true, record: rec };
  }

  if (stage === 'approval' && decision === 'Approved') {
    rec.workflowStageStatus = 'PENDING_BM_VERIFICATION';
    rec.returnedToRole = undefined;
    rec.returnedFromRole = undefined;
    rec.returnedStages = undefined;
    rec.auditTimeline.unshift({
      id: `AUD-${Date.now()}-${rec.auditTimeline.length + 1}`,
      date: now,
      stage: 'Final Approval',
      action: 'Approved',
      actor,
      previousStatus: 'PENDING_CM_VERIFICATION',
      updatedStatus: 'PENDING_BM_VERIFICATION',
      remarks: remarks.trim(),
    });
    appendNotificationOnce(
      rec,
      `${rec.id}:CM_FINAL:${rec.auditTimeline.length}`,
      'branch_manager',
      'Pending BM Verification',
      `${rec.customerName} (${rec.id}) approved by Credit Manager ${actor}.`
    );
  } else {
    rec.auditTimeline.unshift({
      id: `AUD-${Date.now()}-${rec.auditTimeline.length + 1}`,
      date: now,
      stage,
      action: decision,
      actor,
      previousStatus: prevStatus,
      updatedStatus: decision,
      remarks: remarks.trim(),
    });
  }

  return { ok: true, record: rec };
}

export function applyBmVerification(
  rec: BackendLoanWorkflowRecord,
  decision: 'Approved' | 'Rejected',
  remarks: string,
  actor: string
): { ok: true; record: BackendLoanWorkflowRecord } | { ok: false; status: number; error: string } {
  if (rec.workflowStageStatus !== 'PENDING_BM_VERIFICATION') {
    return {
      ok: false,
      status: 409,
      error: `Branch Manager verification blocked: application status is "${rec.workflowStageStatus}", expected "PENDING_BM_VERIFICATION".`,
    };
  }
  if (rec.branchManagerVerifiedAt) {
    return {
      ok: false,
      status: 409,
      error: 'Branch Manager has already verified this application step.',
    };
  }

  const now = new Date().toISOString();
  rec.branchManagerRemarks = remarks.trim();
  rec.branchManagerVerifiedBy = actor;
  rec.branchManagerVerifiedAt = now;

  if (decision === 'Rejected') {
    rec.workflowStageStatus = 'REJECTED';
  } else {
    rec.workflowStageStatus = 'PENDING_ADMIN_APPROVAL';
    appendNotificationOnce(
      rec,
      `${rec.id}:BM_VERIFY:${rec.auditTimeline.length + 1}`,
      'admin',
      'Pending Admin Approval',
      `${rec.customerName} (${rec.id}) verified by BM ${actor} and forwarded to Admin.`
    );
  }

  rec.auditTimeline.unshift({
    id: `AUD-${Date.now()}-${rec.auditTimeline.length + 1}`,
    date: now,
    stage: 'Branch Manager Verification',
    action: decision,
    actor,
    previousStatus: 'PENDING_BM_VERIFICATION',
    updatedStatus: rec.workflowStageStatus,
    remarks: remarks.trim(),
  });

  return { ok: true, record: rec };
}

export function applyAdminApproval(
  rec: BackendLoanWorkflowRecord,
  decision: 'Approved' | 'Rejected',
  remarks: string,
  actor: string
): { ok: true; record: BackendLoanWorkflowRecord } | { ok: false; status: number; error: string } {
  if (rec.workflowStageStatus !== 'PENDING_ADMIN_APPROVAL') {
    return {
      ok: false,
      status: 409,
      error: `Admin approval blocked: application status is "${rec.workflowStageStatus}", expected "PENDING_ADMIN_APPROVAL".`,
    };
  }

  const now = new Date().toISOString();
  rec.adminRemarks = remarks.trim();
  rec.adminApprovedBy = actor;
  rec.adminApprovedAt = now;

  if (decision === 'Rejected') {
    rec.workflowStageStatus = 'REJECTED';
  } else {
    rec.workflowStageStatus = 'READY_FOR_DISBURSEMENT';
    appendNotificationOnce(
      rec,
      `${rec.id}:ADMIN_APPROVE:${rec.auditTimeline.length + 1}`,
      'branch_manager',
      'Approved, Ready for Disbursement',
      `${rec.customerName} (${rec.id}) approved by Admin ${actor}. Ready for BM disbursement.`
    );
  }

  rec.auditTimeline.unshift({
    id: `AUD-${Date.now()}-${rec.auditTimeline.length + 1}`,
    date: now,
    stage: 'Admin Approval',
    action: decision,
    actor,
    previousStatus: 'PENDING_ADMIN_APPROVAL',
    updatedStatus: rec.workflowStageStatus,
    remarks: remarks.trim(),
  });

  return { ok: true, record: rec };
}

export function applyBmDisbursement(
  rec: BackendLoanWorkflowRecord,
  params: { utrNumber: string; transactionId: string; remarks?: string; actor: string }
): { ok: true; record: BackendLoanWorkflowRecord } | { ok: false; status: number; error: string } {
  if (rec.workflowStageStatus === 'DISBURSED' || rec.disbursementTransactionId || rec.disbursedAt) {
    return {
      ok: false,
      status: 409,
      error: 'Loan has already been disbursed and cannot be disbursed twice.',
    };
  }
  if (rec.workflowStageStatus !== 'READY_FOR_DISBURSEMENT' || !rec.adminApprovedAt) {
    return {
      ok: false,
      status: 409,
      error: `Disbursement impossible before Admin approval (current status: "${rec.workflowStageStatus}").`,
    };
  }
  if (!params.utrNumber.trim()) {
    return { ok: false, status: 400, error: 'UTR / Transaction Reference is required for disbursement.' };
  }

  const now = new Date().toISOString();
  rec.workflowStageStatus = 'DISBURSED';
  rec.disbursedByBm = params.actor;
  rec.disbursedAt = now;
  rec.disbursementUtr = params.utrNumber.trim();
  rec.disbursementTransactionId = params.transactionId;
  rec.auditTimeline.unshift({
    id: `AUD-${Date.now()}-${rec.auditTimeline.length + 1}`,
    date: now,
    stage: 'Branch Manager Disbursement',
    action: 'Disbursed',
    actor: params.actor,
    previousStatus: 'READY_FOR_DISBURSEMENT',
    updatedStatus: 'DISBURSED',
    remarks: params.remarks?.trim() || `Disbursed by ${params.actor} (UTR ${params.utrNumber.trim()}).`,
  });

  return { ok: true, record: rec };
}

export function applyReturnForCorrection(
  rec: BackendLoanWorkflowRecord,
  params: {
    fromRole: 'credit_manager' | 'branch_manager' | 'admin';
    toRole: 'field_officer' | 'credit_manager' | 'branch_manager';
    targetStages?: BackendCmSubStageKey[];
    notes: string;
    actor: string;
  }
): { ok: true; record: BackendLoanWorkflowRecord } | { ok: false; status: number; error: string } {
  const cleanNotes = params.notes.trim();
  if (!cleanNotes) {
    return { ok: false, status: 400, error: 'Reason / Correction Notes is mandatory when returning an application.' };
  }

  if (params.fromRole === 'credit_manager' && rec.workflowStageStatus !== 'PENDING_CM_VERIFICATION') {
    return { ok: false, status: 409, error: 'Credit Manager can only return applications currently pending CM verification.' };
  }
  if (params.fromRole === 'branch_manager' && rec.workflowStageStatus !== 'PENDING_BM_VERIFICATION') {
    return { ok: false, status: 409, error: 'Branch Manager can only return applications currently pending BM verification.' };
  }
  if (params.fromRole === 'admin' && rec.workflowStageStatus !== 'PENDING_ADMIN_APPROVAL') {
    return { ok: false, status: 409, error: 'Admin can only return applications currently pending Admin approval.' };
  }

  const prevStatus = rec.workflowStageStatus;
  const now = new Date().toISOString();
  rec.returnedFromRole = params.fromRole;
  rec.returnedToRole = params.toRole;
  rec.correctionRemarks = cleanNotes;
  rec.correctionRequestedBy = params.actor;
  rec.correctionRequestedAt = now;

  if (params.toRole === 'field_officer') {
    const stages: BackendCmSubStageKey[] =
      params.targetStages && params.targetStages.length > 0 ? params.targetStages : ['customer'];
    rec.returnedStages = stages;
    stages.forEach((st) => {
      rec.cmSubStages[st] = { ...rec.cmSubStages[st], status: 'Pending' };
    });
    rec.cmSubStages.approval = { ...rec.cmSubStages.approval, status: 'Pending' };
    rec.workflowStageStatus = 'RETURNED_FOR_CORRECTION';
  } else if (params.toRole === 'credit_manager') {
    const stages: BackendCmSubStageKey[] =
      params.targetStages && params.targetStages.length > 0 ? params.targetStages : ['approval'];
    rec.returnedStages = stages;
    stages.forEach((st) => {
      rec.cmSubStages[st] = { ...rec.cmSubStages[st], status: 'Pending' };
    });
    rec.cmSubStages.approval = { ...rec.cmSubStages.approval, status: 'Pending' };
    rec.branchManagerVerifiedAt = undefined;
    rec.branchManagerVerifiedBy = undefined;
    rec.workflowStageStatus = 'PENDING_CM_VERIFICATION';
  } else if (params.toRole === 'branch_manager') {
    rec.branchManagerVerifiedAt = undefined;
    rec.branchManagerVerifiedBy = undefined;
    rec.adminApprovedAt = undefined;
    rec.adminApprovedBy = undefined;
    rec.workflowStageStatus = 'PENDING_BM_VERIFICATION';
  }

  rec.auditTimeline.unshift({
    id: `AUD-${Date.now()}-${rec.auditTimeline.length + 1}`,
    date: now,
    stage: `Returned by ${params.fromRole.replace('_', ' ')}`,
    action: 'Returned for Correction',
    actor: params.actor,
    previousStatus: prevStatus,
    updatedStatus: 'RETURNED_FOR_CORRECTION',
    remarks: cleanNotes,
  });

  appendNotificationOnce(
    rec,
    `${rec.id}:RETURN:${params.toRole}:${rec.auditTimeline.length}`,
    params.toRole,
    'Returned for Correction',
    `${rec.customerName} (${rec.id}) returned by ${params.actor}: ${cleanNotes}`
  );

  return { ok: true, record: rec };
}

export function applyCroResubmission(
  rec: BackendLoanWorkflowRecord,
  notes: string,
  actor: string
): { ok: true; record: BackendLoanWorkflowRecord } | { ok: false; status: number; error: string } {
  if (rec.workflowStageStatus !== 'RETURNED_FOR_CORRECTION' || rec.returnedToRole !== 'field_officer') {
    return {
      ok: false,
      status: 409,
      error: 'Only applications returned to Field Officer can be resubmitted.',
    };
  }
  const now = new Date().toISOString();
  rec.workflowStageStatus = 'PENDING_CM_VERIFICATION';
  rec.returnedToRole = undefined;
  rec.auditTimeline.unshift({
    id: `AUD-${Date.now()}-${rec.auditTimeline.length + 1}`,
    date: now,
    stage: 'Field Officer Resubmission',
    action: 'Resubmitted',
    actor,
    previousStatus: 'RETURNED_FOR_CORRECTION',
    updatedStatus: 'PENDING_CM_VERIFICATION',
    remarks: notes.trim() || 'Correction completed and resubmitted to Credit Manager.',
  });
  appendNotificationOnce(
    rec,
    `${rec.id}:RESUBMIT:${rec.auditTimeline.length}`,
    'credit_manager',
    'Corrected Application Resubmitted',
    `${rec.customerName} (${rec.id}) resubmitted by ${actor}.`
  );
  return { ok: true, record: rec };
}

// Express Route Handlers
function resolveActorName(req: AuthenticatedRequest, fallback: string): string {
  return String(req.user?.username || req.user?.email || req.user?.uid || fallback);
}

export function cmStageActionHandler(req: AuthenticatedRequest, res: Response): void {
  const rec = workflowRecords.get(String(req.params.applicationId || ''));
  if (!rec) {
    res.status(404).json({ success: false, error: 'Loan application not found.' });
    return;
  }
  const stage = req.body?.stage as BackendCmSubStageKey;
  const decision = req.body?.decision as 'Verified' | 'Approved' | 'Rejected';
  const remarks = String(req.body?.remarks || '');
  const actor = resolveActorName(req, 'Credit Manager');
  const result = applyCmSubStageDecision(rec, stage, decision, remarks, actor);
  if (!result.ok) {
    res.status(result.status).json({ success: false, error: result.error });
    return;
  }
  res.json({ success: true, data: result.record });
}

export function bmVerifyActionHandler(req: AuthenticatedRequest, res: Response): void {
  const rec = workflowRecords.get(String(req.params.applicationId || ''));
  if (!rec) {
    res.status(404).json({ success: false, error: 'Loan application not found.' });
    return;
  }
  const decision = req.body?.decision as 'Approved' | 'Rejected';
  const remarks = String(req.body?.remarks || '');
  const actor = resolveActorName(req, 'Branch Manager');
  const result = applyBmVerification(rec, decision, remarks, actor);
  if (!result.ok) {
    res.status(result.status).json({ success: false, error: result.error });
    return;
  }
  res.json({ success: true, data: result.record });
}

export function adminApproveActionHandler(req: AuthenticatedRequest, res: Response): void {
  const rec = workflowRecords.get(String(req.params.applicationId || ''));
  if (!rec) {
    res.status(404).json({ success: false, error: 'Loan application not found.' });
    return;
  }
  const decision = req.body?.decision as 'Approved' | 'Rejected';
  const remarks = String(req.body?.remarks || '');
  const actor = resolveActorName(req, 'Admin');
  const result = applyAdminApproval(rec, decision, remarks, actor);
  if (!result.ok) {
    res.status(result.status).json({ success: false, error: result.error });
    return;
  }
  res.json({ success: true, data: result.record });
}

export function bmDisburseActionHandler(req: AuthenticatedRequest, res: Response): void {
  const rec = workflowRecords.get(String(req.params.applicationId || ''));
  if (!rec) {
    res.status(404).json({ success: false, error: 'Loan application not found.' });
    return;
  }
  const actor = resolveActorName(req, 'Branch Manager');
  const result = applyBmDisbursement(rec, {
    utrNumber: String(req.body?.utrNumber || ''),
    transactionId: String(req.body?.transactionId || `TXN-${Date.now()}`),
    remarks: req.body?.remarks ? String(req.body.remarks) : undefined,
    actor,
  });
  if (!result.ok) {
    res.status(result.status).json({ success: false, error: result.error });
    return;
  }
  res.json({ success: true, data: result.record });
}

export function returnForCorrectionHandler(req: AuthenticatedRequest, res: Response): void {
  const rec = workflowRecords.get(String(req.params.applicationId || ''));
  if (!rec) {
    res.status(404).json({ success: false, error: 'Loan application not found.' });
    return;
  }
  const actor = resolveActorName(req, 'Reviewer');
  const result = applyReturnForCorrection(rec, {
    fromRole: req.body?.fromRole,
    toRole: req.body?.toRole,
    targetStages: Array.isArray(req.body?.targetStages) ? req.body.targetStages : undefined,
    notes: String(req.body?.notes || ''),
    actor,
  });
  if (!result.ok) {
    res.status(result.status).json({ success: false, error: result.error });
    return;
  }
  res.json({ success: true, data: result.record });
}
