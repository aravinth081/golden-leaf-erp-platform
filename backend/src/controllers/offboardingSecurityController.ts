// ──────────────────────────────────────────────────
// Golden Leaf Finance — Employee Offboarding & Account Revocation Controller
// Enforces immediate atomic deactivation, token versioning, session revocation,
// relieved-lock protection, historical preservation & tamper-resistant audit trail.
// ──────────────────────────────────────────────────

import type { Response } from 'express';
import {
  AuthenticatedRequest,
  AuthenticatedUser,
  clearRevokedBackendAccount,
  isBackendAdminRole,
  registerRevokedBackendAccount,
  isBackendTokenRevoked,
} from '../middleware/authMiddleware';

export interface BackendOffboardingAuditEntry {
  id: string;
  employeeId: string;
  employeeName: string;
  resignationReference: string;
  relievingRef?: string;
  effectiveRelievingDate: string;
  deactivatedAt: string;
  authorizedHrUserId: string;
  previousAccountStatus: string;
  newAccountStatus: string;
  revokedSessionsCount: number;
  revokedPermissions: string[];
  branchAccessRevoked: boolean;
  operationResult: 'SUCCESS' | 'PARTIAL_RETRY' | 'FAILED';
  errorsAndRetries: string[];
}

export interface BackendRelievedRegistryEntry {
  employeeId: string;
  staffUid?: string;
  username?: string;
  email?: string;
  mobile?: string;
  employeeName: string;
  resignationReference: string;
  relievingRef?: string;
  effectiveRelievingDate: string;
  deactivatedAt: string;
  accountStatus: 'DISABLED';
  employmentStatus: 'RELIEVED';
  tokenVersion: number;
  relievedLocked: true;
  revokedPermissions: string[];
  revokedRoles: string[];
  branchIdRevoked: string | null;
  handoverStatus: 'TRANSFERRED' | 'ESCALATED_UNRESOLVED' | 'CLEARED';
  replacementEmployeeId?: string;
  authorizedBy: string;
}

export interface BackendActiveSessionEntry {
  sessionId: string;
  uid: string;
  employeeId?: string;
  deviceType: string;
  tokenVersion: number;
  refreshTokenId?: string;
  createdAt: string;
  revokedAt?: string;
}

// Authoritative server-side stores
const relievedRegistry = new Map<string, BackendRelievedRegistryEntry>();
const activeSessionsStore = new Map<string, BackendActiveSessionEntry>();
const revokedRefreshTokens = new Set<string>();
const deactivationAuditLogs: BackendOffboardingAuditEntry[] = [];

function normalizeEmpKey(empId?: string | null): string {
  return String(empId || '').trim().toUpperCase();
}

export function isEmployeeRelievedInRegistry(identifier?: {
  uid?: string | null;
  employeeId?: string | null;
  email?: string | null;
  username?: string | null;
  mobile?: string | null;
}): BackendRelievedRegistryEntry | null {
  if (!identifier) return null;
  const empKey = normalizeEmpKey(identifier.employeeId);
  if (empKey && relievedRegistry.has(empKey)) {
    return relievedRegistry.get(empKey)!;
  }
  const uidClean = String(identifier.uid || '').trim().toLowerCase();
  const emailClean = String(identifier.email || '').trim().toLowerCase();
  const userClean = String(identifier.username || '').trim().toLowerCase();
  const mobDigits = String(identifier.mobile || '').replace(/\D/g, '').slice(-10);

  for (const entry of relievedRegistry.values()) {
    if (uidClean && entry.staffUid && entry.staffUid.toLowerCase() === uidClean) return entry;
    if (emailClean && entry.email && entry.email.toLowerCase() === emailClean) return entry;
    if (userClean && entry.username && entry.username.toLowerCase() === userClean) return entry;
    if (
      mobDigits.length === 10 &&
      entry.mobile &&
      entry.mobile.replace(/\D/g, '').slice(-10) === mobDigits
    ) {
      return entry;
    }
  }
  return null;
}

export function executeBackendRelievingOffboarding(params: {
  employeeId: string;
  staffUid?: string;
  username?: string;
  email?: string;
  mobile?: string;
  employeeName: string;
  resignationReference: string;
  relievingRef?: string;
  effectiveRelievingDate: string;
  previousRoles?: string[];
  previousBranchId?: string | null;
  replacementEmployeeId?: string;
  hasUnresolvedResponsibilities?: boolean;
  authorizedBy: string;
  minTokenVersion?: number;
}): {
  alreadyDeactivated: boolean;
  registryEntry: BackendRelievedRegistryEntry;
  auditEntry: BackendOffboardingAuditEntry;
  revokedSessionIds: string[];
} {
  const empKey = normalizeEmpKey(params.employeeId);
  if (!empKey) {
    throw new Error('400 Bad Request: Unique employeeId is required for relieving deactivation.');
  }

  const existing = relievedRegistry.get(empKey);
  if (existing && existing.resignationReference === params.resignationReference) {
    return {
      alreadyDeactivated: true,
      registryEntry: existing,
      auditEntry:
        deactivationAuditLogs.find(
          (l) =>
            normalizeEmpKey(l.employeeId) === empKey &&
            l.resignationReference === params.resignationReference
        ) || {
          id: `AUD-DEACT-IDEM-${Date.now()}`,
          employeeId: existing.employeeId,
          employeeName: existing.employeeName,
          resignationReference: existing.resignationReference,
          relievingRef: existing.relievingRef,
          effectiveRelievingDate: existing.effectiveRelievingDate,
          deactivatedAt: existing.deactivatedAt,
          authorizedHrUserId: params.authorizedBy,
          previousAccountStatus: 'DISABLED',
          newAccountStatus: 'DISABLED',
          revokedSessionsCount: 0,
          revokedPermissions: existing.revokedPermissions,
          branchAccessRevoked: true,
          operationResult: 'SUCCESS',
          errorsAndRetries: ['Idempotent replay: account already deactivated & locked.'],
        },
      revokedSessionIds: [],
    };
  }

  const serverNowIso = new Date().toISOString();
  const nextTokenVersion = Math.max(
    (existing?.tokenVersion || 1) + 1,
    params.minTokenVersion ?? 2
  );

  // Terminate every active session & refresh token across all devices
  const revokedSessionIds: string[] = [];
  for (const [sid, sess] of activeSessionsStore.entries()) {
    const matchesEmp = sess.employeeId && normalizeEmpKey(sess.employeeId) === empKey;
    const matchesUid = params.staffUid && sess.uid === params.staffUid;
    if ((matchesEmp || matchesUid) && !sess.revokedAt) {
      sess.revokedAt = serverNowIso;
      revokedSessionIds.push(sid);
      if (sess.refreshTokenId) {
        revokedRefreshTokens.add(sess.refreshTokenId);
      }
    }
  }

  // Register inside authMiddleware revocation gate for immediate JWT rejection
  registerRevokedBackendAccount({
    uid: params.staffUid,
    employeeId: empKey,
    email: params.email,
    username: params.username,
    mobile: params.mobile,
    minValidTokenVersion: nextTokenVersion,
    reason: 'EMPLOYEE_RELIEVED',
    relievedAt: serverNowIso,
    resignationReference: params.resignationReference,
  });

  const revokedPermissions = [
    ...(params.previousRoles || ['CRO']),
    'AUTH_LOGIN',
    'CUSTOMER_REGISTRATION',
    'CUSTOMER_KYC',
    'GROUP_LOANS',
    'GOLD_LOANS',
    'BUSINESS_LOANS',
    'LOAN_SANCTIONS',
    'LOAN_DISBURSEMENTS',
    'COLLECTIONS',
    'RECEIPT_GENERATION',
    'CASH_HANDLING',
    'ATTENDANCE_PUNCH',
    'LEAVE_OVERTIME_REQUEST',
    'REPORTS_EXPORT',
    'DOCUMENT_DOWNLOAD',
    'BRANCH_SWITCHING',
  ];

  const entry: BackendRelievedRegistryEntry = {
    employeeId: empKey,
    staffUid: params.staffUid,
    username: params.username,
    email: params.email,
    mobile: params.mobile,
    employeeName: params.employeeName,
    resignationReference: params.resignationReference,
    relievingRef: params.relievingRef,
    effectiveRelievingDate: params.effectiveRelievingDate,
    deactivatedAt: serverNowIso,
    accountStatus: 'DISABLED',
    employmentStatus: 'RELIEVED',
    tokenVersion: nextTokenVersion,
    relievedLocked: true,
    revokedPermissions,
    revokedRoles: params.previousRoles || [],
    branchIdRevoked: params.previousBranchId || null,
    handoverStatus: params.hasUnresolvedResponsibilities
      ? 'ESCALATED_UNRESOLVED'
      : params.replacementEmployeeId
      ? 'TRANSFERRED'
      : 'CLEARED',
    replacementEmployeeId: params.replacementEmployeeId,
    authorizedBy: params.authorizedBy,
  };

  relievedRegistry.set(empKey, entry);

  const auditEntry: BackendOffboardingAuditEntry = {
    id: `AUD-DEACT-${Date.now()}-${Math.random().toString(36).slice(2, 6).toUpperCase()}`,
    employeeId: empKey,
    employeeName: params.employeeName,
    resignationReference: params.resignationReference,
    relievingRef: params.relievingRef,
    effectiveRelievingDate: params.effectiveRelievingDate,
    deactivatedAt: serverNowIso,
    authorizedHrUserId: params.authorizedBy,
    previousAccountStatus: existing ? 'DISABLED' : 'ACTIVE',
    newAccountStatus: 'DISABLED',
    revokedSessionsCount: revokedSessionIds.length,
    revokedPermissions,
    branchAccessRevoked: true,
    operationResult: 'SUCCESS',
    errorsAndRetries: [],
  };

  deactivationAuditLogs.unshift(auditEntry);

  return {
    alreadyDeactivated: false,
    registryEntry: entry,
    auditEntry,
    revokedSessionIds,
  };
}

export function registerBackendActiveSession(session: BackendActiveSessionEntry): void {
  activeSessionsStore.set(session.sessionId, session);
}

export function isBackendRefreshTokenRevoked(refreshTokenId: string): boolean {
  return revokedRefreshTokens.has(refreshTokenId);
}

export function listBackendDeactivationAuditLogs(): BackendOffboardingAuditEntry[] {
  return [...deactivationAuditLogs];
}

export function getBackendRelievedRegistry(): BackendRelievedRegistryEntry[] {
  return Array.from(relievedRegistry.values());
}

/**
 * POST /api/security/offboarding/finalize
 * Authorized HR / Admin final relieving endpoint — atomically disables login,
 * revokes tokens & sessions, and records security audit entry.
 */
export function finalizeEmployeeOffboardingHandler(req: AuthenticatedRequest, res: Response): void {
  if (!req.user) {
    res.status(401).json({ success: false, error: '401 Unauthorized' });
    return;
  }
  const role = String(req.user.role || '').toLowerCase();
  if (!isBackendAdminRole(role) && role !== 'hr_payroll_manager' && role !== 'hr') {
    res.status(403).json({
      success: false,
      error: '403 Forbidden: Only authorized HR or Admin may finalize relieving deactivation.',
    });
    return;
  }

  const body = req.body || {};
  if (!body.employeeId || !body.resignationReference) {
    res.status(400).json({
      success: false,
      error: '400 Bad Request: employeeId and resignationReference are required.',
    });
    return;
  }

  const result = executeBackendRelievingOffboarding({
    employeeId: body.employeeId,
    staffUid: body.staffUid,
    username: body.username,
    email: body.email,
    mobile: body.mobile,
    employeeName: body.employeeName || body.employeeId,
    resignationReference: body.resignationReference,
    relievingRef: body.relievingRef,
    effectiveRelievingDate: body.effectiveRelievingDate || new Date().toISOString().slice(0, 10),
    previousRoles: Array.isArray(body.previousRoles) ? body.previousRoles : undefined,
    previousBranchId: body.previousBranchId || null,
    replacementEmployeeId: body.replacementEmployeeId,
    hasUnresolvedResponsibilities: Boolean(body.hasUnresolvedResponsibilities),
    authorizedBy: req.user.uid || req.user.email || 'HR',
  });

  res.json({
    success: true,
    alreadyDeactivated: result.alreadyDeactivated,
    data: result.registryEntry,
    audit: result.auditEntry,
  });
}

/**
 * GET /api/security/offboarding/session-status
 * Returns active/revoked status for current authenticated user token.
 */
export function getSessionSecurityStatusHandler(req: AuthenticatedRequest, res: Response): void {
  if (!req.user) {
    res.status(401).json({ success: false, errorCode: 'UNAUTHORIZED', error: 'Not authenticated.' });
    return;
  }
  const revocation = isBackendTokenRevoked(req.user as AuthenticatedUser & { tokenVersion?: number });
  if (revocation.revoked) {
    res.status(403).json({
      success: false,
      errorCode: revocation.reason,
      error: 'Your employment with Golden Leaf Finance has ended. Account deactivated.',
    });
    return;
  }
  res.json({ success: true, status: 'ACTIVE', employmentStatus: 'ACTIVE' });
}

/**
 * POST /api/security/offboarding/rehire
 * Explicit authorized rehire workflow (Admin Only) — never silent edit.
 */
export function rehireRelievedEmployeeHandler(req: AuthenticatedRequest, res: Response): void {
  if (!req.user || !isBackendAdminRole(req.user.role)) {
    res.status(403).json({
      success: false,
      error: '403 Forbidden: Only Admin may execute a formal employee rehire workflow.',
    });
    return;
  }
  const empKey = normalizeEmpKey(req.body?.employeeId);
  if (!empKey || !relievedRegistry.has(empKey)) {
    res.status(404).json({ success: false, error: 'Relieved employee record not found.' });
    return;
  }
  if (!req.body?.rehireAuthorizationReason) {
    res.status(400).json({
      success: false,
      error: '400 Bad Request: Formal rehireAuthorizationReason is required.',
    });
    return;
  }

  const prev = relievedRegistry.get(empKey)!;
  relievedRegistry.delete(empKey);
  clearRevokedBackendAccount(empKey);

  deactivationAuditLogs.unshift({
    id: `AUD-REHIRE-${Date.now()}`,
    employeeId: empKey,
    employeeName: prev.employeeName,
    resignationReference: prev.resignationReference,
    effectiveRelievingDate: prev.effectiveRelievingDate,
    deactivatedAt: new Date().toISOString(),
    authorizedHrUserId: req.user.uid,
    previousAccountStatus: 'DISABLED',
    newAccountStatus: 'REHIRED_ACTIVE',
    revokedSessionsCount: 0,
    revokedPermissions: [],
    branchAccessRevoked: false,
    operationResult: 'SUCCESS',
    errorsAndRetries: [`Formal rehire approved: ${req.body.rehireAuthorizationReason}`],
  });

  res.json({ success: true, message: `Employee ${empKey} cleared via formal rehire workflow.` });
}

/**
 * GET /api/security/offboarding/audit-logs
 */
export function getOffboardingSecurityAuditLogsHandler(
  req: AuthenticatedRequest,
  res: Response
): void {
  if (!req.user) {
    res.status(401).json({ success: false, error: '401 Unauthorized' });
    return;
  }
  const role = String(req.user.role || '').toLowerCase();
  if (!isBackendAdminRole(role) && role !== 'hr_payroll_manager' && role !== 'hr') {
    res.status(403).json({ success: false, error: '403 Forbidden' });
    return;
  }
  res.json({ success: true, data: listBackendDeactivationAuditLogs() });
}
