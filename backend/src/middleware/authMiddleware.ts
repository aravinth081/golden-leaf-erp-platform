// ──────────────────────────────────────────────────
// Golden Leaf Finance — Backend Auth Middleware
// JWT Verification & Strict Admin RBAC Guard
// ──────────────────────────────────────────────────

import { Request, Response, NextFunction } from 'express';
import jwt from 'jsonwebtoken';

export interface AuthenticatedUser {
  uid: string;
  email: string;
  role: 'admin' | 'super_admin' | 'hr_payroll_manager' | 'area_manager' | 'branch_manager' | 'credit_manager' | 'collection_agent';
  branchId?: string;
  employeeId?: string;
  username?: string;
  mobile?: string;
  tokenVersion?: number;
  sessionId?: string;
}

export interface RevokedBackendAccountEntry {
  uid?: string;
  employeeId?: string;
  email?: string;
  username?: string;
  mobile?: string;
  minValidTokenVersion: number;
  reason: 'EMPLOYEE_RELIEVED' | 'ACCOUNT_DISABLED';
  relievedAt: string;
  resignationReference?: string;
}

const revokedAccountsByEmpId = new Map<string, RevokedBackendAccountEntry>();
const revokedAccountsByUid = new Map<string, RevokedBackendAccountEntry>();
const revokedAccountsByEmail = new Map<string, RevokedBackendAccountEntry>();
const revokedAccountsByUsername = new Map<string, RevokedBackendAccountEntry>();
const revokedSessionIds = new Set<string>();

export function registerRevokedBackendAccount(entry: RevokedBackendAccountEntry): void {
  if (entry.employeeId) {
    revokedAccountsByEmpId.set(entry.employeeId.trim().toUpperCase(), entry);
  }
  if (entry.uid) {
    revokedAccountsByUid.set(entry.uid.trim().toLowerCase(), entry);
  }
  if (entry.email) {
    revokedAccountsByEmail.set(entry.email.trim().toLowerCase(), entry);
  }
  if (entry.username) {
    revokedAccountsByUsername.set(entry.username.trim().toLowerCase(), entry);
  }
}

export function clearRevokedBackendAccount(employeeId: string): void {
  const empKey = employeeId.trim().toUpperCase();
  const prev = revokedAccountsByEmpId.get(empKey);
  revokedAccountsByEmpId.delete(empKey);
  if (prev?.uid) revokedAccountsByUid.delete(prev.uid.trim().toLowerCase());
  if (prev?.email) revokedAccountsByEmail.delete(prev.email.trim().toLowerCase());
  if (prev?.username) revokedAccountsByUsername.delete(prev.username.trim().toLowerCase());
}

export function registerRevokedBackendSessionId(sessionId: string): void {
  if (sessionId) revokedSessionIds.add(sessionId);
}

export function isBackendTokenRevoked(user?: Partial<AuthenticatedUser> | null): {
  revoked: boolean;
  reason?: 'EMPLOYEE_RELIEVED' | 'ACCOUNT_DISABLED';
  entry?: RevokedBackendAccountEntry;
} {
  if (!user) return { revoked: false };
  if (user.sessionId && revokedSessionIds.has(user.sessionId)) {
    return { revoked: true, reason: 'ACCOUNT_DISABLED' };
  }
  const match =
    (user.employeeId && revokedAccountsByEmpId.get(user.employeeId.trim().toUpperCase())) ||
    (user.uid && revokedAccountsByUid.get(user.uid.trim().toLowerCase())) ||
    (user.email && revokedAccountsByEmail.get(user.email.trim().toLowerCase())) ||
    (user.username && revokedAccountsByUsername.get(user.username.trim().toLowerCase())) ||
    undefined;
  if (!match) return { revoked: false };

  const tokenVer = typeof user.tokenVersion === 'number' ? user.tokenVersion : 1;
  if (tokenVer < match.minValidTokenVersion) {
    return { revoked: true, reason: match.reason, entry: match };
  }
  return { revoked: false };
}

export interface AuthenticatedRequest extends Request {
  user?: AuthenticatedUser;
}

/**
 * Validates the signed (HS256) JWT Bearer token and attaches the user payload.
 * Refuses every request while JWT_SECRET is not configured.
 */
export function authenticateToken(req: AuthenticatedRequest, res: Response, next: NextFunction): void {
  const secret = process.env.JWT_SECRET;
  if (!secret || secret.length < 32) {
    res.status(503).json({
      success: false,
      error: '503 Service Unavailable: Authentication is not configured on this server.',
    });
    return;
  }

  const [scheme, token] = (req.headers['authorization'] || '').split(' ');

  if (scheme !== 'Bearer' || !token) {
    res.status(401).json({
      success: false,
      error: '401 Unauthorized: Authorization token is required.',
    });
    return;
  }

  try {
    const decoded = jwt.verify(token, secret, { algorithms: ['HS256'], maxAge: '12h' });
    if (typeof decoded === 'string' || !decoded.uid || !decoded.role) {
      throw new Error('Token is missing required claims.');
    }
    const candidateUser: AuthenticatedUser = {
      uid: decoded.uid,
      email: decoded.email,
      role: decoded.role,
      branchId: decoded.branchId,
      employeeId: decoded.employeeId,
      username: decoded.username,
      mobile: decoded.mobile,
      tokenVersion: typeof decoded.tokenVersion === 'number' ? decoded.tokenVersion : 1,
      sessionId: decoded.sessionId,
    };
    const revocation = isBackendTokenRevoked(candidateUser);
    if (revocation.revoked) {
      res.status(403).json({
        success: false,
        errorCode: revocation.reason || 'EMPLOYEE_RELIEVED',
        error:
          '403 Forbidden: Employee account has been relieved and deactivated. All sessions and permissions are revoked.',
      });
      return;
    }
    req.user = candidateUser;
    next();
  } catch {
    res.status(403).json({
      success: false,
      error: '403 Forbidden: Invalid or expired access token.',
    });
  }
}

/**
 * Returns true if the supplied backend role claim resolves to an Admin / Super Admin authority.
 */
export function isBackendAdminRole(role?: string | null): boolean {
  const normalized = String(role || '').trim().toLowerCase().replace(/[\s-]+/g, '_');
  return normalized === 'admin' || normalized === 'super_admin' || normalized === 'administrator';
}

/**
 * Strict RBAC Middleware: Only allows users with ADMIN role.
 * Returns 403 Forbidden for any non-admin role.
 */
export function requireAdminRole(req: AuthenticatedRequest, res: Response, next: NextFunction): void {
  if (!req.user) {
    res.status(401).json({
      success: false,
      error: '401 Unauthorized: Authentication required.',
    });
    return;
  }

  if (req.user.role !== 'admin' && req.user.role !== 'super_admin') {
    res.status(403).json({
      success: false,
      error: '403 Forbidden: Only Admin users are authorized to manage staff profiles.',
    });
    return;
  }

  next();
}

/**
 * RBAC Middleware: Blocks Admin and Super Admin roles from employee FD Lead Referral submission,
 * while preserving Credit Manager, CRO, Branch Manager, and Area Manager access.
 */
export function requireFDLeadReferralEmployeeRole(req: AuthenticatedRequest, res: Response, next: NextFunction): void {
  if (!req.user) {
    res.status(401).json({
      success: false,
      error: '401 Unauthorized: Authentication required.',
    });
    return;
  }

  const normalizedRole = String(req.user.role || '').trim().toLowerCase().replace(/[\s-]+/g, '_');
  if (normalizedRole === 'admin' || normalizedRole === 'super_admin' || normalizedRole === 'administrator') {
    res.status(403).json({
      success: false,
      error: '403 Forbidden: FD Lead Referral employee portal is disabled for Admin and Super Admin roles.',
    });
    return;
  }

  const allowedReferralRoles = new Set(['credit_manager', 'collection_agent', 'branch_manager', 'area_manager']);
  if (!allowedReferralRoles.has(normalizedRole)) {
    res.status(403).json({
      success: false,
      error: '403 Forbidden: Insufficient permissions for FD Lead Referral.',
    });
    return;
  }

  next();
}

/**
 * Determines whether a backend user role is exempt from mandatory daily attendance,
 * GPS verification, absence/late penalties, and branch-level attendance gating.
 */
export function isAttendanceExemptBackendRole(role?: string | null): boolean {
  const normalized = String(role || '').trim().toLowerCase().replace(/[\s-]+/g, '_');
  return normalized === 'admin' || normalized === 'super_admin' || normalized === 'administrator';
}

/**
 * Backend middleware enforcing Admin & Super Admin attendance exemption.
 * Ensures administrative requests are never blocked or penalized due to missing punch/location data.
 */
export function bypassAttendanceCheckForAdmin(
  req: AuthenticatedRequest,
  _res: Response,
  next: NextFunction
): void {
  if (req.user && isAttendanceExemptBackendRole(req.user.role)) {
    (req as AuthenticatedRequest & { attendanceExempt?: boolean }).attendanceExempt = true;
  }
  next();
}

/**
 * Sliding window rate-limiter middleware for staff profile creation.
 */
const rateLimitMap = new Map<string, number[]>();
const RATE_LIMIT_WINDOW_MS = 60 * 1000;
const MAX_REQUESTS = 10;

export function staffCreationRateLimiter(req: AuthenticatedRequest, res: Response, next: NextFunction): void {
  const ip = req.ip || req.socket.remoteAddress || 'unknown-ip';
  const now = Date.now();
  const timestamps = rateLimitMap.get(ip) || [];

  const validTimestamps = timestamps.filter((t) => t > now - RATE_LIMIT_WINDOW_MS);
  if (validTimestamps.length >= MAX_REQUESTS) {
    res.status(429).json({
      success: false,
      error: '429 Too Many Requests: Staff profile creation rate limit exceeded. Please wait a minute.',
    });
    return;
  }

  validTimestamps.push(now);
  rateLimitMap.set(ip, validTimestamps);
  next();
}

/**
 * Allows HR Customer Cross-Verification & Read-Only views for HR, Admin & Supervisors.
 */
export function requireHRCustomerVerificationRole(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
): void {
  if (!req.user) {
    res.status(401).json({ success: false, error: '401 Unauthorized: Authentication required.' });
    return;
  }
  const normalizedRole = String(req.user.role || '').trim().toLowerCase().replace(/[\s-]+/g, '_');
  const allowed = new Set(['hr_payroll_manager', 'hr', 'admin', 'super_admin', 'administrator']);
  if (!allowed.has(normalizedRole)) {
    res.status(403).json({
      success: false,
      error: `403 Forbidden: Role [${req.user.role}] is not authorized for HR verification endpoints.`,
    });
    return;
  }
  next();
}

/**
 * Blocks HR roles from financial mutations (group/loan creation, approvals, disbursements, collections).
 */
export function forbidHRFinancialOrMutationRole(operationLabel: string) {
  return (req: AuthenticatedRequest, res: Response, next: NextFunction): void => {
    if (!req.user) {
      res.status(401).json({ success: false, error: '401 Unauthorized: Authentication required.' });
      return;
    }
    const normalizedRole = String(req.user.role || '').trim().toLowerCase().replace(/[\s-]+/g, '_');
    if (normalizedRole === 'hr_payroll_manager' || normalizedRole === 'hr') {
      res.status(403).json({
        success: false,
        error: `403 Forbidden: HR role is strictly read-only for [${operationLabel}].`,
      });
      return;
    }
    next();
  };
}

export type AttendanceBackendPermission =
  | 'attendance:view'
  | 'attendance:mark'
  | 'attendance:edit'
  | 'attendance:approve_corrections'
  | 'attendance:manage_shifts'
  | 'attendance:approve_leave'
  | 'attendance:approve_overtime'
  | 'attendance:export'
  | 'attendance:finalize_monthly';

const BACKEND_ATTENDANCE_ROLE_PERMS: Record<string, Set<AttendanceBackendPermission>> = {
  admin: new Set<AttendanceBackendPermission>([
    'attendance:view',
    'attendance:mark',
    'attendance:edit',
    'attendance:approve_corrections',
    'attendance:manage_shifts',
    'attendance:approve_leave',
    'attendance:approve_overtime',
    'attendance:export',
    'attendance:finalize_monthly',
  ]),
  hr_payroll_manager: new Set<AttendanceBackendPermission>([
    'attendance:view',
    'attendance:mark',
    'attendance:edit',
    'attendance:approve_corrections',
    'attendance:manage_shifts',
    'attendance:approve_leave',
    'attendance:approve_overtime',
    'attendance:export',
    'attendance:finalize_monthly',
  ]),
  hr: new Set<AttendanceBackendPermission>([
    'attendance:view',
    'attendance:mark',
    'attendance:edit',
    'attendance:approve_corrections',
    'attendance:manage_shifts',
    'attendance:approve_leave',
    'attendance:approve_overtime',
    'attendance:export',
    'attendance:finalize_monthly',
  ]),
  branch_manager: new Set<AttendanceBackendPermission>([
    'attendance:view',
    'attendance:mark',
    'attendance:approve_leave',
    'attendance:export',
  ]),
  area_manager: new Set<AttendanceBackendPermission>([
    'attendance:view',
    'attendance:export',
  ]),
};

/**
 * Enforces backend granular permissions for HR Employee Attendance Management.
 * Supports self-service check-in/out/correction/overtime view when `allowSelfEmployee` is true.
 */
export function requireAttendancePermission(
  permission: AttendanceBackendPermission,
  options?: { allowSelfEmployee?: boolean }
) {
  return (req: AuthenticatedRequest, res: Response, next: NextFunction): void => {
    if (!req.user) {
      res.status(401).json({ success: false, error: '401 Unauthorized: Authentication required.' });
      return;
    }

    const normalizedRole = String(req.user.role || '').trim().toLowerCase().replace(/[\s-]+/g, '_');
    if (isBackendAdminRole(normalizedRole)) {
      next();
      return;
    }

    const rolePerms = BACKEND_ATTENDANCE_ROLE_PERMS[normalizedRole];
    if (rolePerms && rolePerms.has(permission)) {
      next();
      return;
    }

    if (options?.allowSelfEmployee) {
      const targetEmpId =
        String(
          (req.params as Record<string, string>)?.employeeId ||
            (req.body as Record<string, string>)?.employeeId ||
            (req.query as Record<string, string>)?.employeeId ||
            ''
        )
          .trim()
          .toLowerCase();
      if (!targetEmpId || targetEmpId === req.user.uid.trim().toLowerCase()) {
        next();
        return;
      }
    }

    res.status(403).json({
      success: false,
      error: `403 Forbidden: Role [${req.user.role}] lacks required attendance permission [${permission}].`,
    });
  };
}

export type EmployeeManagementBackendPermission =
  | 'employee:view'
  | 'employee:create'
  | 'employee:edit'
  | 'employee:transfer'
  | 'employee:documents'
  | 'employee:kyc_verify'
  | 'employee:performance'
  | 'employee:exit'
  | 'employee:reports';

const BACKEND_EMPLOYEE_ROLE_PERMS: Record<string, Set<EmployeeManagementBackendPermission>> = {
  admin: new Set<EmployeeManagementBackendPermission>([
    'employee:view',
    'employee:create',
    'employee:edit',
    'employee:transfer',
    'employee:documents',
    'employee:kyc_verify',
    'employee:performance',
    'employee:exit',
    'employee:reports',
  ]),
  hr_payroll_manager: new Set<EmployeeManagementBackendPermission>([
    'employee:view',
    'employee:edit',
    'employee:documents',
    'employee:kyc_verify',
    'employee:performance',
    'employee:exit',
    'employee:reports',
  ]),
  hr: new Set<EmployeeManagementBackendPermission>([
    'employee:view',
    'employee:edit',
    'employee:documents',
    'employee:kyc_verify',
    'employee:performance',
    'employee:exit',
    'employee:reports',
  ]),
  branch_manager: new Set<EmployeeManagementBackendPermission>([
    'employee:view',
    'employee:performance',
    'employee:exit',
    'employee:reports',
  ]),
};

/**
 * Enforces backend RBAC for centralized HR Employee Management.
 * Branch Managers remain strictly scoped to req.user.branchId.
 */
export function requireEmployeeManagementPermission(
  permission: EmployeeManagementBackendPermission,
  options?: { allowSelfEmployee?: boolean }
) {
  return (req: AuthenticatedRequest, res: Response, next: NextFunction): void => {
    if (!req.user) {
      res.status(401).json({ success: false, error: '401 Unauthorized: Authentication required.' });
      return;
    }

    const normalizedRole = String(req.user.role || '').trim().toLowerCase().replace(/[\s-]+/g, '_');
    if (isBackendAdminRole(normalizedRole)) {
      next();
      return;
    }

    const rolePerms = BACKEND_EMPLOYEE_ROLE_PERMS[normalizedRole];
    if (rolePerms && rolePerms.has(permission)) {
      if (normalizedRole === 'branch_manager') {
        const requestedBranch = String(
          (req.query as Record<string, string>)?.branchId ||
            (req.body as Record<string, string>)?.branchId ||
            ''
        ).trim();
        if (
          requestedBranch &&
          requestedBranch.toLowerCase() !== 'all' &&
          req.user.branchId &&
          requestedBranch.toLowerCase() !== req.user.branchId.trim().toLowerCase()
        ) {
          res.status(403).json({
            success: false,
            error: `403 Forbidden: Branch Manager can only access assigned branch [${req.user.branchId}].`,
          });
          return;
        }
      }
      next();
      return;
    }

    if (options?.allowSelfEmployee) {
      const targetEmpId = String(
        (req.params as Record<string, string>)?.employeeId ||
          (req.body as Record<string, string>)?.employeeId ||
          (req.query as Record<string, string>)?.employeeId ||
          ''
      )
        .trim()
        .toLowerCase();
      if (targetEmpId && targetEmpId === req.user.uid.trim().toLowerCase()) {
        next();
        return;
      }
    }

    res.status(403).json({
      success: false,
      error: `403 Forbidden: Role [${req.user.role}] lacks required permission [${permission}].`,
    });
  };
}

export const BACKEND_FEATURE_FLAGS = {
  hrDailyClosingEnabled: false,
} as const;

const DAILY_CLOSING_ALLOWED_BACKEND_ROLES = new Set([
  'admin',
  'super_admin',
  'administrator',
  'area_manager',
  'branch_manager',
  'accountant',
  'auditor',
]);

/**
 * Evaluates strictly by role claim whether Daily Branch Closing / EOD is permitted.
 * Never infers closing authority from employee usernames/display names (e.g. VINAYAGAM).
 */
export function isBackendDailyClosingEnabledForRole(
  role?: string | null,
  overrides?: { hrDailyClosingEnabled?: boolean }
): boolean {
  const normalized = String(role || '').trim().toLowerCase().replace(/[\s-]+/g, '_');
  if (!normalized) return false;
  if (normalized === 'hr_payroll_manager' || normalized === 'hr') {
    return Boolean(overrides?.hrDailyClosingEnabled ?? BACKEND_FEATURE_FLAGS.hrDailyClosingEnabled);
  }
  return DAILY_CLOSING_ALLOWED_BACKEND_ROLES.has(normalized);
}

/**
 * Middleware enforcing role-based Daily Branch Closing access.
 * Returns 403 Forbidden for HR roles while preserving BM, Admin, Accountant & Auditor access.
 */
export function requireDailyClosingAccess(
  operationLabel: string = 'Daily Branch Closing',
  overrides?: { hrDailyClosingEnabled?: boolean }
) {
  return (req: AuthenticatedRequest, res: Response, next: NextFunction): void => {
    if (!req.user) {
      res.status(401).json({ success: false, error: '401 Unauthorized: Authentication required.' });
      return;
    }
    if (!isBackendDailyClosingEnabledForRole(req.user.role, overrides)) {
      res.status(403).json({
        success: false,
        error: `403 Forbidden: [${operationLabel}] is disabled for role [${req.user.role}].`,
      });
      return;
    }
    next();
  };
}

