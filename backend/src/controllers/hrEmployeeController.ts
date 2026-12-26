// ──────────────────────────────────────────────────
// Golden Leaf Finance — Centralized HR Employee Management Controller
// Directory, Onboarding, Private Documents & KYC, Performance Reviews,
// 17-Step Exit & Offboarding (with Deactivation Guard) & Lifecycle Audit Trail
// ──────────────────────────────────────────────────

import { Response } from 'express';
import { AuthenticatedRequest, isBackendAdminRole } from '../middleware/authMiddleware';

export interface BackendEmployeeProfile {
  employeeId: string;
  fullName: string;
  email: string;
  mobile: string;
  role: string;
  branchId: string;
  branchName: string;
  department: string;
  designation: string;
  reportingManager: string;
  joiningDate: string;
  employmentType: 'full_time' | 'consultant' | 'intern';
  probationMonths: number;
  confirmationDate?: string;
  employmentStatus: 'active' | 'inactive' | 'probation' | 'notice_period' | 'pending_activation' | 'relieved';
  kycStatus: 'pending' | 'in_progress' | 'verified' | 'failed';
  createdAt: string;
  updatedAt: string;
}

export interface BackendEmployeeDocument {
  id: string;
  employeeId: string;
  employeeName: string;
  branchId: string;
  category: string;
  title: string;
  fileName: string;
  mimeType: string;
  fileSizeBytes: number;
  privateRef: string;
  expiryDate?: string;
  status: 'pending' | 'verified' | 'rejected' | 'correction_requested';
  remarks?: string;
  uploadedBy: string;
  uploadedAt: string;
  verifiedBy?: string;
  verifiedAt?: string;
}

export interface BackendPerformanceRecord {
  id: string;
  recordKind: 'GOAL' | 'REVIEW' | 'TRAINING' | 'PROMOTION' | 'RECOGNITION';
  employeeId: string;
  employeeName: string;
  branchId: string;
  payload: Record<string, unknown>;
  recordedBy: string;
  createdAt: string;
}

export interface BackendExitWorkflow {
  id: string;
  employeeId: string;
  employeeName: string;
  branchId: string;
  branchName: string;
  department: string;
  designation: string;
  exitType: string;
  reason: string;
  requestedDate: string;
  noticePeriodDays: number;
  approvedLastWorkingDate: string;
  status:
    | 'Exit Requested'
    | 'Under HR Review'
    | 'Notice Period'
    | 'Clearance Pending'
    | 'Settlement Pending'
    | 'Exit Completed'
    | 'Cancelled';
  managerApproved: boolean;
  handoverCompleted: boolean;
  departmentClearanceDone: boolean;
  pendingLeaveReviewed: boolean;
  financeApproved: boolean;
  accountDeactivated: boolean;
  accountDeactivatedAt?: string;
  createdAt: string;
  updatedAt: string;
}

export interface BackendLifecycleAudit {
  id: string;
  timestamp: string;
  actorId: string;
  actorRole: string;
  employeeId: string;
  module: string;
  action: string;
  summary: string;
}

const employeeProfilesStore = new Map<string, BackendEmployeeProfile>();
const employeeDocsStore = new Map<string, BackendEmployeeDocument>();
const employeePerfStore = new Map<string, BackendPerformanceRecord>();
const employeeExitStore = new Map<string, BackendExitWorkflow>();
const lifecycleAuditStore: BackendLifecycleAudit[] = [];

const PROTECTED_ADMIN_IDS = new Set([
  'STF-001-ADMIN',
  'EMP-ADM-001',
  'STF-002-ADMIN-ARAVINTH',
  'EMP-ADM-002',
]);

function isProtectedAdmin(emp: { employeeId?: string; role?: string }): boolean {
  const id = String(emp.employeeId || '').trim().toUpperCase();
  return PROTECTED_ADMIN_IDS.has(id) || isBackendAdminRole(emp.role);
}

function appendAudit(
  req: AuthenticatedRequest,
  employeeId: string,
  module: string,
  action: string,
  summary: string
): void {
  lifecycleAuditStore.unshift({
    id: `AUD-EMP-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    timestamp: new Date().toISOString(),
    actorId: req.user?.uid || 'system',
    actorRole: req.user?.role || 'system',
    employeeId,
    module,
    action,
    summary,
  });
}

function applyBranchAndVisibilityFilter<T extends { branchId?: string; employeeId?: string; role?: string }>(
  items: T[],
  req: AuthenticatedRequest
): T[] {
  const callerIsAdmin = isBackendAdminRole(req.user?.role);
  const callerRole = String(req.user?.role || '').toLowerCase();
  const callerBranch = (req.user?.branchId || '').trim().toLowerCase();
  const requestedBranch = String(req.query?.branchId || '').trim().toLowerCase();

  return items.filter((item) => {
    if (!callerIsAdmin && isProtectedAdmin(item)) return false;
    if (callerRole === 'branch_manager' && callerBranch) {
      if (String(item.branchId || '').trim().toLowerCase() !== callerBranch) return false;
    } else if (requestedBranch && requestedBranch !== 'all') {
      if (String(item.branchId || '').trim().toLowerCase() !== requestedBranch) return false;
    }
    return true;
  });
}

export function listEmployeeDirectory(req: AuthenticatedRequest, res: Response): void {
  const rows = applyBranchAndVisibilityFilter(Array.from(employeeProfilesStore.values()), req);
  res.json({ success: true, data: rows, total: rows.length });
}

export function onboardEmployee(req: AuthenticatedRequest, res: Response): void {
  if (!req.user || !isBackendAdminRole(req.user.role)) {
    res.status(403).json({
      success: false,
      error: '403 Forbidden: Only authorized Admin users can create and onboard new employees.',
    });
    return;
  }
  const body = req.body as Partial<BackendEmployeeProfile>;
  const fullName = String(body.fullName || '').trim();
  const email = String(body.email || '').trim().toLowerCase();
  const mobile = String(body.mobile || '').trim();
  const branchId = String(body.branchId || '').trim();
  if (!fullName || !email || !mobile || !branchId) {
    res.status(400).json({
      success: false,
      error: '400 Bad Request: fullName, email, mobile, and branchId are required for onboarding.',
    });
    return;
  }

  const normalizedRole = String(body.role || 'CRO').trim().toUpperCase();
  if (normalizedRole === 'ADMIN' || normalizedRole === 'SUPER_ADMIN') {
    res.status(403).json({
      success: false,
      error: '403 Forbidden: Admin accounts cannot be created via HR onboarding.',
    });
    return;
  }

  // Prevent duplicate employee creation by employeeId, email, or mobile
  const requestedId = String(body.employeeId || '').trim();
  for (const existing of employeeProfilesStore.values()) {
    if (requestedId && existing.employeeId.toLowerCase() === requestedId.toLowerCase()) {
      res.status(409).json({ success: false, error: `Duplicate employeeId [${requestedId}] already exists.` });
      return;
    }
    if (existing.email.toLowerCase() === email || existing.mobile === mobile) {
      res.status(409).json({ success: false, error: 'Duplicate employee email or mobile number detected.' });
      return;
    }
  }

  const nextNum = employeeProfilesStore.size + 1;
  const employeeId = requestedId || `EMP-${String(nextNum).padStart(3, '0')}`;
  const now = new Date().toISOString();
  const profile: BackendEmployeeProfile = {
    employeeId,
    fullName,
    email,
    mobile,
    role: normalizedRole,
    branchId,
    branchName: String(body.branchName || branchId),
    department: String(body.department || 'Operations'),
    designation: String(body.designation || 'Officer'),
    reportingManager: String(body.reportingManager || ''),
    joiningDate: String(body.joiningDate || now.slice(0, 10)),
    employmentType: body.employmentType || 'full_time',
    probationMonths: Number(body.probationMonths ?? 6),
    confirmationDate: body.confirmationDate,
    employmentStatus: body.employmentStatus || 'active',
    kycStatus: body.kycStatus || 'pending',
    createdAt: now,
    updatedAt: now,
  };

  employeeProfilesStore.set(employeeId, profile);
  appendAudit(req, employeeId, 'ONBOARDING', 'CREATE_EMPLOYEE', `Onboarded ${fullName} (${employeeId}) to ${branchId}`);
  res.status(201).json({ success: true, data: profile });
}

export function updateEmployeeProfile(req: AuthenticatedRequest, res: Response): void {
  const { employeeId } = req.params;
  const existing = employeeProfilesStore.get(employeeId);
  if (!existing) {
    res.status(404).json({ success: false, error: `Employee [${employeeId}] not found.` });
    return;
  }
  if (!isBackendAdminRole(req.user?.role) && isProtectedAdmin(existing)) {
    res.status(403).json({ success: false, error: '403 Forbidden: Access denied.' });
    return;
  }
  const updated: BackendEmployeeProfile = {
    ...existing,
    ...req.body,
    employeeId: existing.employeeId,
    updatedAt: new Date().toISOString(),
  };
  employeeProfilesStore.set(employeeId, updated);
  appendAudit(req, employeeId, 'DIRECTORY', 'UPDATE_PROFILE', `Updated profile metadata for ${existing.fullName}`);
  res.json({ success: true, data: updated });
}

export function transferEmployeeBranch(req: AuthenticatedRequest, res: Response): void {
  if (!req.user || !isBackendAdminRole(req.user.role)) {
    res.status(403).json({
      success: false,
      error: '403 Forbidden: Only authorized Admin users can change employee branch assignments.',
    });
    return;
  }
  const { employeeId } = req.params;
  const { toBranchId, toBranchName, reason } = req.body as { toBranchId?: string; toBranchName?: string; reason?: string };
  const existing = employeeProfilesStore.get(employeeId);
  if (!existing) {
    res.status(404).json({ success: false, error: `Employee [${employeeId}] not found.` });
    return;
  }
  if (!toBranchId) {
    res.status(400).json({ success: false, error: '400 Bad Request: toBranchId is required.' });
    return;
  }
  const prevBranch = existing.branchId;
  const updated: BackendEmployeeProfile = {
    ...existing,
    branchId: toBranchId,
    branchName: toBranchName || toBranchId,
    updatedAt: new Date().toISOString(),
  };
  employeeProfilesStore.set(employeeId, updated);
  appendAudit(req, employeeId, 'DIRECTORY', 'TRANSFER_BRANCH', `Transferred ${employeeId} from ${prevBranch} to ${toBranchId}. Reason: ${reason || 'Operational transfer'}`);
  res.json({ success: true, data: updated });
}

export function listEmployeeDocuments(req: AuthenticatedRequest, res: Response): void {
  const { employeeId } = req.params;
  if (!isBackendAdminRole(req.user?.role) && PROTECTED_ADMIN_IDS.has(employeeId.toUpperCase())) {
    res.status(403).json({ success: false, error: '403 Forbidden: Admin documents are restricted.' });
    return;
  }
  const docs = Array.from(employeeDocsStore.values()).filter((d) =>
    employeeId ? d.employeeId === employeeId : true
  );
  res.json({ success: true, data: docs });
}

export function uploadEmployeeDocument(req: AuthenticatedRequest, res: Response): void {
  const { employeeId } = req.params;
  const { category, title, fileName, mimeType, fileSizeBytes, privateRef, expiryDate, branchId, employeeName } =
    req.body as Partial<BackendEmployeeDocument>;
  if (!category || !fileName || !privateRef) {
    res.status(400).json({ success: false, error: '400 Bad Request: category, fileName and privateRef are required.' });
    return;
  }
  if (/^https?:\/\/[^/]*supabase\.co\/storage\/v1\/object\/public\//i.test(privateRef)) {
    res.status(400).json({
      success: false,
      error: '400 Bad Request: Public URLs are prohibited for employee identity documents.',
    });
    return;
  }
  const id = `DOC-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
  const doc: BackendEmployeeDocument = {
    id,
    employeeId,
    employeeName: employeeName || employeeId,
    branchId: branchId || req.user?.branchId || 'BR-01',
    category,
    title: title || fileName,
    fileName,
    mimeType: mimeType || 'application/pdf',
    fileSizeBytes: Number(fileSizeBytes || 0),
    privateRef,
    expiryDate,
    status: 'pending',
    uploadedBy: req.user?.email || req.user?.uid || 'HR',
    uploadedAt: new Date().toISOString(),
  };
  employeeDocsStore.set(id, doc);
  appendAudit(req, employeeId, 'KYC_DOCUMENTS', 'UPLOAD_DOCUMENT', `Uploaded [${category}] document ${fileName}`);
  res.status(201).json({ success: true, data: doc });
}

export function verifyEmployeeDocument(req: AuthenticatedRequest, res: Response): void {
  const { docId } = req.params;
  const doc = employeeDocsStore.get(docId);
  if (!doc) {
    res.status(404).json({ success: false, error: `Document [${docId}] not found.` });
    return;
  }
  const { status, remarks } = req.body as {
    status?: BackendEmployeeDocument['status'];
    remarks?: string;
  };
  if (!status || !['verified', 'rejected', 'correction_requested'].includes(status)) {
    res.status(400).json({ success: false, error: '400 Bad Request: Invalid verification status.' });
    return;
  }
  const updated: BackendEmployeeDocument = {
    ...doc,
    status,
    remarks,
    verifiedBy: req.user?.email || req.user?.uid || 'HR',
    verifiedAt: new Date().toISOString(),
  };
  employeeDocsStore.set(docId, updated);
  appendAudit(req, doc.employeeId, 'KYC_DOCUMENTS', `DOC_${status.toUpperCase()}`, `${doc.category} marked ${status}`);
  res.json({ success: true, data: updated });
}

export function listPerformanceRecords(req: AuthenticatedRequest, res: Response): void {
  const { employeeId } = req.params;
  const items = applyBranchAndVisibilityFilter(Array.from(employeePerfStore.values()), req).filter((p) =>
    employeeId ? p.employeeId === employeeId : true
  );
  res.json({ success: true, data: items });
}

export function createPerformanceRecord(req: AuthenticatedRequest, res: Response): void {
  const { recordKind, employeeId, employeeName, branchId, payload } = req.body as Partial<BackendPerformanceRecord>;
  if (!recordKind || !employeeId || !payload) {
    res.status(400).json({ success: false, error: '400 Bad Request: recordKind, employeeId, and payload required.' });
    return;
  }
  const id = `PERF-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
  const item: BackendPerformanceRecord = {
    id,
    recordKind,
    employeeId,
    employeeName: employeeName || employeeId,
    branchId: branchId || 'BR-01',
    payload,
    recordedBy: req.user?.email || req.user?.uid || 'HR',
    createdAt: new Date().toISOString(),
  };
  employeePerfStore.set(id, item);
  appendAudit(req, employeeId, 'PERFORMANCE', `CREATE_${recordKind}`, `Recorded ${recordKind} for ${employeeId}`);
  res.status(201).json({ success: true, data: item });
}

export function listExitWorkflows(req: AuthenticatedRequest, res: Response): void {
  const items = applyBranchAndVisibilityFilter(Array.from(employeeExitStore.values()), req);
  res.json({ success: true, data: items });
}

export function initiateExitWorkflow(req: AuthenticatedRequest, res: Response): void {
  const body = req.body as Partial<BackendExitWorkflow>;
  if (!body.employeeId || !body.reason || !body.exitType) {
    res.status(400).json({ success: false, error: '400 Bad Request: employeeId, exitType, and reason are required.' });
    return;
  }
  const now = new Date().toISOString();
  const id = `EXIT-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
  const noticeDays = Number(body.noticePeriodDays ?? 30);
  const reqDate = body.requestedDate || now.slice(0, 10);
  const defaultLwd = new Date(Date.parse(reqDate) + noticeDays * 86400000).toISOString().slice(0, 10);

  // IMPORTANT: Resignation submission must NOT immediately deactivate the employee account
  const exitRecord: BackendExitWorkflow = {
    id,
    employeeId: body.employeeId,
    employeeName: body.employeeName || body.employeeId,
    branchId: body.branchId || 'BR-01',
    branchName: body.branchName || body.branchId || 'Branch',
    department: body.department || 'Operations',
    designation: body.designation || 'Staff',
    exitType: body.exitType,
    reason: body.reason,
    requestedDate: reqDate,
    noticePeriodDays: noticeDays,
    approvedLastWorkingDate: body.approvedLastWorkingDate || defaultLwd,
    status: 'Exit Requested',
    managerApproved: false,
    handoverCompleted: false,
    departmentClearanceDone: false,
    pendingLeaveReviewed: false,
    financeApproved: false,
    accountDeactivated: false,
    createdAt: now,
    updatedAt: now,
  };
  employeeExitStore.set(id, exitRecord);
  appendAudit(req, body.employeeId, 'EXIT', 'INITIATE_EXIT', `Initiated ${body.exitType} for ${exitRecord.employeeName}`);
  res.status(201).json({ success: true, data: exitRecord });
}

export function advanceExitWorkflow(req: AuthenticatedRequest, res: Response): void {
  const { id } = req.params;
  const existing = employeeExitStore.get(id);
  if (!existing) {
    res.status(404).json({ success: false, error: `Exit workflow [${id}] not found.` });
    return;
  }

  const patch = req.body as Partial<BackendExitWorkflow> & { todayDate?: string };
  const merged: BackendExitWorkflow = {
    ...existing,
    ...patch,
    updatedAt: new Date().toISOString(),
  };

  // Enforce strict deactivation guard: cannot deactivate until manager approved,
  // handover + clearances + finance approved AND approved LWD reached.
  if (patch.accountDeactivated === true && !existing.accountDeactivated) {
    const evalToday = patch.todayDate || new Date().toISOString().slice(0, 10);
    if (
      !merged.managerApproved ||
      !merged.handoverCompleted ||
      !merged.departmentClearanceDone ||
      !merged.financeApproved
    ) {
      res.status(409).json({
        success: false,
        error:
          '409 Conflict: Account cannot be deactivated before manager approval, handover, department clearance, and finance approval.',
      });
      return;
    }
    if (evalToday < merged.approvedLastWorkingDate) {
      res.status(409).json({
        success: false,
        error: `409 Conflict: Account deactivation blocked until approved Last Working Date (${merged.approvedLastWorkingDate}).`,
      });
      return;
    }
    merged.accountDeactivatedAt = new Date().toISOString();
    merged.status = 'Exit Completed';
    const profile = employeeProfilesStore.get(merged.employeeId);
    if (profile) {
      employeeProfilesStore.set(merged.employeeId, {
        ...profile,
        employmentStatus: 'relieved',
        updatedAt: merged.updatedAt,
      });
    }
  }

  employeeExitStore.set(id, merged);
  appendAudit(req, merged.employeeId, 'EXIT', 'UPDATE_EXIT_WORKFLOW', `Exit status updated to ${merged.status}`);
  res.json({ success: true, data: merged });
}

export function listEmployeeLifecycleAudit(req: AuthenticatedRequest, res: Response): void {
  const callerIsAdmin = isBackendAdminRole(req.user?.role);
  const rows = lifecycleAuditStore.filter((a) => callerIsAdmin || !PROTECTED_ADMIN_IDS.has(a.employeeId.toUpperCase()));
  res.json({ success: true, data: rows });
}
