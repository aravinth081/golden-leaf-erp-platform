// ──────────────────────────────────────────────────
// Golden Leaf Finance — HR Cross-Verification Controller
// Strictly read-only access to customer/group/gold/business info.
// Only updates cross-verification checklist & immutable audit logs.
// ──────────────────────────────────────────────────

import { Response } from 'express';
import { AuthenticatedRequest, isBackendAdminRole } from '../middleware/authMiddleware';

export type BackendLoanType = 'GROUP_LOAN' | 'GOLD_LOAN' | 'BUSINESS_LOAN';
export type BackendChecklistDecision = 'PENDING' | 'VERIFIED' | 'MISMATCH' | 'CORRECTION_REQUIRED';
export type BackendVerificationStatus =
  | 'Pending Verification'
  | 'Partially Verified'
  | 'Cross-Verified'
  | 'Correction Required';

export interface BackendCrossVerificationChecklist {
  customerNameVerified: BackendChecklistDecision;
  customerPhoneVerified: BackendChecklistDecision;
  nomineeNameVerified: BackendChecklistDecision;
  nomineePhoneVerified: BackendChecklistDecision;
  residentialAddressVerified: BackendChecklistDecision;
  shopPhotoVerified?: BackendChecklistDecision;
  homePhotoVerified?: BackendChecklistDecision;
  uploadedDocumentsVerified?: BackendChecklistDecision;
  individualDocumentStatuses?: Record<string, BackendChecklistDecision>;
}

export interface BackendCrossVerificationRecord {
  recordKey: string;
  loanType: BackendLoanType;
  recordId: string;
  groupId?: string;
  groupName?: string;
  branchId: string;
  branchName: string;
  customerId?: string;
  customerName: string;
  status: BackendVerificationStatus;
  checklist: BackendCrossVerificationChecklist;
  remarks: string;
  correctionReason?: string;
  verifiedBy: string;
  hrEmployeeId: string;
  verificationDate: string;
  verificationTime: string;
  updatedAt: string;
}

export interface BackendCrossVerificationAuditLog {
  id: string;
  recordKey: string;
  loanType: BackendLoanType;
  recordId: string;
  customerName: string;
  branchId: string;
  verifiedBy: string;
  hrEmployeeId: string;
  verificationDate: string;
  verificationTime: string;
  timestampIso: string;
  previousStatus: BackendVerificationStatus;
  currentStatus: BackendVerificationStatus;
  action: string;
  remarks: string;
}

// Authoritative in-memory server stores (mirrors PostgreSQL hr_cross_verifications & hr_cross_verification_audit_logs)
const crossVerificationStore = new Map<string, BackendCrossVerificationRecord>();
const crossVerificationAuditStore: BackendCrossVerificationAuditLog[] = [];

const VALID_LOAN_TYPES = new Set<BackendLoanType>(['GROUP_LOAN', 'GOLD_LOAN', 'BUSINESS_LOAN']);
const VALID_DECISIONS = new Set<BackendChecklistDecision>([
  'PENDING',
  'VERIFIED',
  'MISMATCH',
  'CORRECTION_REQUIRED',
]);

function isBranchAuthorized(req: AuthenticatedRequest, targetBranchId?: string | null): boolean {
  if (!req.user) return false;
  if (isBackendAdminRole(req.user.role)) return true;
  const userBranch = String(req.user.branchId || '').trim();
  if (!userBranch || userBranch.toLowerCase() === 'all' || userBranch.toLowerCase().includes('corporate')) {
    return true;
  }
  if (!targetBranchId) return true;
  return userBranch.toLowerCase() === String(targetBranchId).trim().toLowerCase();
}

function computeStatus(
  loanType: BackendLoanType,
  checklist: BackendCrossVerificationChecklist,
  action: string
): BackendVerificationStatus {
  if (action === 'REQUEST_CORRECTION') return 'Correction Required';
  const core: BackendChecklistDecision[] = [
    checklist.customerNameVerified,
    checklist.customerPhoneVerified,
    checklist.nomineeNameVerified,
    checklist.nomineePhoneVerified,
    checklist.residentialAddressVerified,
  ];
  const business: BackendChecklistDecision[] =
    loanType === 'BUSINESS_LOAN'
      ? [
          checklist.shopPhotoVerified || 'PENDING',
          checklist.homePhotoVerified || 'PENDING',
          checklist.uploadedDocumentsVerified || 'PENDING',
        ]
      : [];
  const docs =
    loanType === 'BUSINESS_LOAN' && checklist.individualDocumentStatuses
      ? Object.values(checklist.individualDocumentStatuses)
      : [];
  const all = [...core, ...business, ...docs];
  if (all.some((d) => d === 'MISMATCH' || d === 'CORRECTION_REQUIRED') || action === 'MARK_MISMATCH') {
    return 'Correction Required';
  }
  if ([...core, ...business].every((d) => d === 'VERIFIED')) {
    return 'Cross-Verified';
  }
  if (all.some((d) => d === 'VERIFIED')) {
    return 'Partially Verified';
  }
  return 'Pending Verification';
}

function sanitizeDecision(val: unknown, fallback: BackendChecklistDecision = 'PENDING'): BackendChecklistDecision {
  const s = String(val || '').trim().toUpperCase() as BackendChecklistDecision;
  return VALID_DECISIONS.has(s) ? s : fallback;
}

/**
 * GET /api/hr/verification/records
 */
export async function listCrossVerifications(req: AuthenticatedRequest, res: Response): Promise<void> {
  try {
    const { branchId, loanType, status, search } = req.query;
    let items = Array.from(crossVerificationStore.values()).filter((rec) =>
      isBranchAuthorized(req, rec.branchId)
    );

    if (branchId && typeof branchId === 'string' && branchId !== 'all') {
      if (!isBranchAuthorized(req, branchId)) {
        res.status(403).json({
          success: false,
          error: '403 Forbidden: Requested branch is outside your authorized branch access.',
        });
        return;
      }
      const bNorm = branchId.trim().toLowerCase();
      items = items.filter((r) => r.branchId.trim().toLowerCase() === bNorm);
    }

    if (loanType && typeof loanType === 'string' && VALID_LOAN_TYPES.has(loanType as BackendLoanType)) {
      items = items.filter((r) => r.loanType === loanType);
    }

    if (status && typeof status === 'string' && status !== 'all') {
      items = items.filter((r) => r.status === status);
    }

    if (search && typeof search === 'string' && search.trim()) {
      const q = search.trim().toLowerCase();
      items = items.filter(
        (r) =>
          r.customerName.toLowerCase().includes(q) ||
          r.recordId.toLowerCase().includes(q) ||
          (r.groupId || '').toLowerCase().includes(q) ||
          (r.groupName || '').toLowerCase().includes(q)
      );
    }

    res.json({ success: true, data: { records: items, total: items.length } });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err?.message || 'Internal Server Error' });
  }
}

/**
 * GET /api/hr/verification/records/:loanType/:recordId
 */
export async function getCrossVerificationRecord(req: AuthenticatedRequest, res: Response): Promise<void> {
  const loanType = String(req.params.loanType || '').toUpperCase() as BackendLoanType;
  const recordId = String(req.params.recordId || '').trim();
  const groupId = typeof req.query.groupId === 'string' ? req.query.groupId.trim() : undefined;

  if (!VALID_LOAN_TYPES.has(loanType) || !recordId) {
    res.status(400).json({ success: false, error: '400 Bad Request: Invalid loanType or recordId.' });
    return;
  }

  const key = loanType === 'GROUP_LOAN' && groupId ? `${loanType}:${groupId}:${recordId}` : `${loanType}:${recordId}`;
  const found = crossVerificationStore.get(key);
  if (!found) {
    res.status(404).json({ success: false, error: 'Cross-verification record not found.' });
    return;
  }

  if (!isBranchAuthorized(req, found.branchId)) {
    res.status(403).json({ success: false, error: '403 Forbidden: Unauthorized branch data access.' });
    return;
  }

  res.json({ success: true, data: found });
}

/**
 * PUT /api/hr/verification/records/:loanType/:recordId
 * Updates ONLY cross-verification checklist/remarks/status. Never modifies original loan or customer data.
 */
export async function submitCrossVerificationRecord(req: AuthenticatedRequest, res: Response): Promise<void> {
  try {
    const loanType = String(req.params.loanType || '').toUpperCase() as BackendLoanType;
    const recordId = String(req.params.recordId || '').trim();
    const {
      groupId,
      groupName,
      branchId,
      branchName,
      customerId,
      customerName,
      checklist,
      action = 'SUBMIT_CROSS_VERIFICATION',
      remarks = '',
    } = req.body || {};

    if (!VALID_LOAN_TYPES.has(loanType) || !recordId || !customerName) {
      res.status(400).json({
        success: false,
        error: '400 Bad Request: loanType, recordId, and customerName are required.',
      });
      return;
    }

    if (!isBranchAuthorized(req, branchId)) {
      res.status(403).json({
        success: false,
        error: '403 Forbidden: Unauthorized branch access for cross-verification submission.',
      });
      return;
    }

    const cleanRemarks = String(remarks || '').trim();
    if ((action === 'REQUEST_CORRECTION' || action === 'MARK_MISMATCH') && !cleanRemarks) {
      res.status(400).json({
        success: false,
        error: '400 Bad Request: Verification remarks are required for mismatch or correction requests.',
      });
      return;
    }

    const recordKey =
      loanType === 'GROUP_LOAN' && groupId ? `${loanType}:${groupId}:${recordId}` : `${loanType}:${recordId}`;
    const existing = crossVerificationStore.get(recordKey);
    const previousStatus: BackendVerificationStatus = existing?.status || 'Pending Verification';

    const nextChecklist: BackendCrossVerificationChecklist = {
      customerNameVerified:
        action === 'MARK_VERIFIED'
          ? 'VERIFIED'
          : sanitizeDecision(checklist?.customerNameVerified, existing?.checklist.customerNameVerified),
      customerPhoneVerified:
        action === 'MARK_VERIFIED'
          ? 'VERIFIED'
          : sanitizeDecision(checklist?.customerPhoneVerified, existing?.checklist.customerPhoneVerified),
      nomineeNameVerified:
        action === 'MARK_VERIFIED'
          ? 'VERIFIED'
          : sanitizeDecision(checklist?.nomineeNameVerified, existing?.checklist.nomineeNameVerified),
      nomineePhoneVerified:
        action === 'MARK_VERIFIED'
          ? 'VERIFIED'
          : sanitizeDecision(checklist?.nomineePhoneVerified, existing?.checklist.nomineePhoneVerified),
      residentialAddressVerified:
        action === 'MARK_VERIFIED'
          ? 'VERIFIED'
          : sanitizeDecision(checklist?.residentialAddressVerified, existing?.checklist.residentialAddressVerified),
      ...(loanType === 'BUSINESS_LOAN'
        ? {
            shopPhotoVerified:
              action === 'MARK_VERIFIED'
                ? 'VERIFIED'
                : sanitizeDecision(checklist?.shopPhotoVerified, existing?.checklist.shopPhotoVerified),
            homePhotoVerified:
              action === 'MARK_VERIFIED'
                ? 'VERIFIED'
                : sanitizeDecision(checklist?.homePhotoVerified, existing?.checklist.homePhotoVerified),
            uploadedDocumentsVerified:
              action === 'MARK_VERIFIED'
                ? 'VERIFIED'
                : sanitizeDecision(
                    checklist?.uploadedDocumentsVerified,
                    existing?.checklist.uploadedDocumentsVerified
                  ),
            individualDocumentStatuses: {
              ...(existing?.checklist.individualDocumentStatuses || {}),
              ...(checklist?.individualDocumentStatuses || {}),
            },
          }
        : {}),
    };

    const nextStatus = computeStatus(loanType, nextChecklist, action);
    const now = new Date();
    const verificationDate = now.toISOString().split('T')[0];
    const verificationTime = now.toISOString().split('T')[1].slice(0, 8);
    const timestampIso = now.toISOString();
    const verifiedBy = req.user?.email || req.user?.uid || 'HR Officer';
    const hrEmployeeId = req.user?.uid || 'EMP-HR';

    const updated: BackendCrossVerificationRecord = {
      recordKey,
      loanType,
      recordId,
      groupId,
      groupName,
      branchId: String(branchId || 'BR-01'),
      branchName: String(branchName || branchId || 'Main Branch'),
      customerId,
      customerName: String(customerName).trim(),
      status: nextStatus,
      checklist: nextChecklist,
      remarks: cleanRemarks || existing?.remarks || '',
      correctionReason: nextStatus === 'Correction Required' ? cleanRemarks : undefined,
      verifiedBy,
      hrEmployeeId,
      verificationDate,
      verificationTime,
      updatedAt: timestampIso,
    };

    crossVerificationStore.set(recordKey, updated);

    const auditEntry: BackendCrossVerificationAuditLog = {
      id: `HRCV-AUD-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      recordKey,
      loanType,
      recordId,
      customerName: updated.customerName,
      branchId: updated.branchId,
      verifiedBy,
      hrEmployeeId,
      verificationDate,
      verificationTime,
      timestampIso,
      previousStatus,
      currentStatus: nextStatus,
      action: String(action),
      remarks: cleanRemarks || `Status updated to ${nextStatus}`,
    };
    crossVerificationAuditStore.unshift(auditEntry);

    res.json({
      success: true,
      message: 'HR cross-verification record saved. Original loan and customer records remain unchanged.',
      data: { record: updated, auditEntry },
    });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err?.message || 'Internal Server Error' });
  }
}

/**
 * GET /api/hr/verification/audit-logs
 */
export async function listCrossVerificationAuditLogs(req: AuthenticatedRequest, res: Response): Promise<void> {
  const logs = crossVerificationAuditStore.filter((entry) =>
    isBranchAuthorized(req, entry.branchId)
  );
  res.json({ success: true, data: { logs, total: logs.length } });
}
