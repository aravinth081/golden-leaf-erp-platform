// ──────────────────────────────────────────────────
// Golden Leaf Finance — Staff Profile Controller
// Admin Endpoints for Staff Provisioning & Management
// ──────────────────────────────────────────────────

import type { Response } from 'express';
import { AuthenticatedRequest, isBackendAdminRole } from '../middleware/authMiddleware';
import { isEmployeeRelievedInRegistry } from './offboardingSecurityController';
import { toStaffUserDTO, StaffUserRecord, StaffRoleEnum, StaffStatusEnum } from '../models/staffModel';
import crypto from 'crypto';

const BUILTIN_ADMIN_IDS = new Set([
  'STF-001-ADMIN',
  'EMP-ADM-001',
  'STF-002-ADMIN-ARAVINTH',
  'EMP-ADM-002',
]);

export function isStaffRecordAdmin(staff: Partial<StaffUserRecord> | null | undefined): boolean {
  if (!staff) return false;
  if (isBackendAdminRole(staff.role)) return true;
  const idToken = String(staff.id || '').trim().toUpperCase();
  const empIdToken = String(staff.employee_id || '').trim().toUpperCase();
  return BUILTIN_ADMIN_IDS.has(idToken) || BUILTIN_ADMIN_IDS.has(empIdToken);
}

// In-Memory simulated DB store (synchronizes with SQL DB in production)
const staffDatabase: StaffUserRecord[] = [];
const auditDatabase: Array<{
  id: string;
  timestamp: string;
  actorId: string;
  action: string;
  targetId: string;
  payload: any;
}> = [];

// Helper: Secure password hashing
function hashPassword(password: string): string {
  const salt = 'GLF_SECURE_SALT_V1_';
  return crypto.createHash('sha256').update(salt + password).digest('hex');
}

function validateComplexity(password: string): boolean {
  if (!password || password.length < 8) return false;
  if (!/[A-Z]/.test(password)) return false;
  if (!/[a-z]/.test(password)) return false;
  if (!/[0-9]/.test(password)) return false;
  if (!/[!@#$%^&*()_+\-=[\]{};':"\\|,.<>/?]/.test(password)) return false;
  return true;
}

/**
 * POST /api/admin/staff
 * Create Staff Profile (Admin Only)
 */
export async function createStaff(req: AuthenticatedRequest, res: Response): Promise<void> {
  try {
    const {
      fullName,
      employeeId,
      email,
      mobile,
      role,
      branchId,
      username,
      password,
      status,
      mustChangePassword,
    } = req.body;

    // 1. Role validation (Admin cannot be created here)
    const allowedRoles: StaffRoleEnum[] = ['HR', 'BRANCH_MANAGER', 'CREDIT_MANAGER', 'CRO'];
    if (!allowedRoles.includes(role)) {
      res.status(400).json({
        success: false,
        error: '400 Bad Request: Invalid staff role. Admin role cannot be created from this endpoint.',
      });
      return;
    }

    // 2. Required fields
    if (!fullName || !employeeId || !email || !mobile || !username || !password) {
      res.status(400).json({
        success: false,
        error: '400 Bad Request: All required fields must be supplied.',
      });
      return;
    }

    // 3. Branch required for BM, CM, CRO
    if (role !== 'HR' && !branchId) {
      res.status(400).json({
        success: false,
        error: `400 Bad Request: Branch is required for role ${role}.`,
      });
      return;
    }

    // 4. Password Complexity
    if (!validateComplexity(password)) {
      res.status(400).json({
        success: false,
        error: '400 Bad Request: Password must be min 8 chars with uppercase, lowercase, number and special char.',
      });
      return;
    }

    // 5. Uniqueness
    const cleanUser = username.trim().toLowerCase();
    const cleanEmpId = employeeId.trim().toUpperCase();
    const cleanEmail = email.trim().toLowerCase();

    const existingUser = staffDatabase.find(
      (s) => s.deleted_at === null && s.username.toLowerCase() === cleanUser
    );
    if (existingUser) {
      res.status(409).json({ success: false, error: `Username @${username} is already taken.` });
      return;
    }

    const existingEmp = staffDatabase.find(
      (s) => s.employee_id.toUpperCase() === cleanEmpId
    );
    if (existingEmp || isEmployeeRelievedInRegistry({ employeeId: cleanEmpId })) {
      res.status(409).json({
        success: false,
        error: `Employee ID "${employeeId}" already exists or belongs to a relieved employee record and cannot be reused.`,
      });
      return;
    }

    const existingEmail = staffDatabase.find(
      (s) => s.deleted_at === null && s.email.toLowerCase() === cleanEmail
    );
    if (existingEmail) {
      res.status(409).json({ success: false, error: `Email "${email}" is already registered.` });
      return;
    }

    const newRecord: StaffUserRecord = {
      id: `STF-${Date.now()}-${Math.random().toString(36).substring(2, 6)}`,
      full_name: fullName.trim(),
      employee_id: cleanEmpId,
      email: cleanEmail,
      mobile: mobile.replace(/\D/g, ''),
      role,
      branch_id: branchId || null,
      username: cleanUser,
      password_hash: hashPassword(password),
      status: (status as StaffStatusEnum) || 'active',
      must_change_password: mustChangePassword ?? true,
      created_by: req.user?.uid || 'admin',
      created_at: new Date(),
      updated_at: new Date(),
      deleted_at: null,
    };

    staffDatabase.unshift(newRecord);

    // Audit log
    auditDatabase.unshift({
      id: `AUD-${Date.now()}`,
      timestamp: new Date().toISOString(),
      actorId: req.user?.uid || 'admin',
      action: 'CREATE_STAFF',
      targetId: newRecord.id,
      payload: { username: newRecord.username, role: newRecord.role },
    });

    res.status(201).json({
      success: true,
      message: 'Staff profile created successfully.',
      data: {
        profile: toStaffUserDTO(newRecord),
        // One-time plain password for Admin to share
        plainPassword: password,
      },
    });
  } catch (error: any) {
    res.status(500).json({ success: false, error: error.message || 'Internal Server Error' });
  }
}

/**
 * GET /api/admin/staff
 * List staff profiles with search, filter, and pagination
 */
export async function getStaffList(req: AuthenticatedRequest, res: Response): Promise<void> {
  try {
    const { search, role, status, page = '1', pageSize = '10' } = req.query;
    const actorIsAdmin = isBackendAdminRole(req.user?.role);

    let filtered = staffDatabase.filter((s) => s.deleted_at === null);

    // Non-Admin roles (including HR, BM, CM, CRO, etc.) must NEVER receive Admin profile details
    if (!actorIsAdmin) {
      filtered = filtered.filter((s) => !isStaffRecordAdmin(s));
    }

    if (search && typeof search === 'string') {
      const q = search.trim().toLowerCase();
      filtered = filtered.filter(
        (s) =>
          s.full_name.toLowerCase().includes(q) ||
          s.username.toLowerCase().includes(q) ||
          s.employee_id.toLowerCase().includes(q) ||
          s.email.toLowerCase().includes(q)
      );
    }

    if (role && typeof role === 'string' && role !== 'all') {
      if (!actorIsAdmin && isBackendAdminRole(role)) {
        filtered = [];
      } else {
        filtered = filtered.filter((s) => s.role === role);
      }
    }

    if (status && typeof status === 'string' && status !== 'all') {
      filtered = filtered.filter((s) => s.status === status);
    }

    const total = filtered.length;
    const p = Math.max(1, parseInt(page as string, 10) || 1);
    const limit = Math.max(1, parseInt(pageSize as string, 10) || 10);
    const totalPages = Math.ceil(total / limit) || 1;

    const startIndex = (p - 1) * limit;
    const paginated = filtered.slice(startIndex, startIndex + limit).map(toStaffUserDTO);

    res.json({
      success: true,
      data: {
        profiles: paginated,
        total,
        page: p,
        pageSize: limit,
        totalPages,
      },
    });
  } catch (error: any) {
    res.status(500).json({ success: false, error: error.message || 'Internal Server Error' });
  }
}

/**
 * GET /api/admin/staff/:id
 * Get single profile
 */
export async function getStaffById(req: AuthenticatedRequest, res: Response): Promise<void> {
  const rawId = String(req.params.id || '').trim();
  const normalizedId = rawId.toUpperCase();
  const actorIsAdmin = isBackendAdminRole(req.user?.role);

  const staff = staffDatabase.find(
    (s) =>
      s.deleted_at === null &&
      (s.id === rawId || s.employee_id.toUpperCase() === normalizedId)
  );

  // Block direct access to Admin records via URL / UID / manually entered employee ID
  if (!staff || (!actorIsAdmin && isStaffRecordAdmin(staff))) {
    res.status(404).json({ success: false, error: 'Staff profile not found.' });
    return;
  }
  res.json({ success: true, data: toStaffUserDTO(staff) });
}

/**
 * PUT /api/admin/staff/:id
 * Update staff details
 */
export async function updateStaff(req: AuthenticatedRequest, res: Response): Promise<void> {
  const { id } = req.params;
  const { fullName, email, mobile, role, branchId } = req.body;

  const staff = staffDatabase.find((s) => s.id === id && s.deleted_at === null);
  if (!staff) {
    res.status(404).json({ success: false, error: 'Staff profile not found.' });
    return;
  }

  if (
    staff.relieved_locked ||
    staff.employment_status === 'RELIEVED' ||
    isEmployeeRelievedInRegistry({ uid: staff.id, employeeId: staff.employee_id })
  ) {
    res.status(403).json({
      success: false,
      errorCode: 'RELIEVED_ACCOUNT_LOCKED',
      error:
        '403 Forbidden: Relieved employee records cannot be modified or reactivated via staff profile edit. Use an authorized rehire workflow.',
    });
    return;
  }

  const isTargetAdmin = isStaffRecordAdmin(staff);
  const normalizedExistingRole = String(staff.role || '').trim().toUpperCase().replace(/[\s-]+/g, '_');

  if (isTargetAdmin && !isBackendAdminRole(req.user?.role)) {
    res.status(403).json({
      success: false,
      error: '403 Forbidden: Access to Admin profile records is restricted to Admin role only.',
    });
    return;
  }

  if (isTargetAdmin) {
    if (role && String(role).trim().toUpperCase().replace(/[\s-]+/g, '_') !== normalizedExistingRole) {
      res.status(403).json({
        success: false,
        error: '403 Forbidden: Admin and Super Admin accounts cannot be reassigned or demoted.',
      });
      return;
    }
    if (branchId !== undefined && branchId !== null && String(branchId).trim() !== '') {
      res.status(403).json({
        success: false,
        error: '403 Forbidden: Admin and Super Admin accounts operate across All Branches without branch assignment.',
      });
      return;
    }
  }

  if (email) staff.email = email.trim().toLowerCase();
  if (fullName) staff.full_name = fullName.trim();
  if (mobile) staff.mobile = mobile.replace(/\D/g, '');
  if (!isTargetAdmin && role) staff.role = role;
  if (!isTargetAdmin && branchId !== undefined) staff.branch_id = branchId;
  if (isTargetAdmin) staff.branch_id = null;
  staff.updated_at = new Date();

  res.json({ success: true, message: 'Profile updated successfully.', data: toStaffUserDTO(staff) });
}

function isStaffRelievedLocked(staff: StaffUserRecord): boolean {
  return Boolean(
    staff.relieved_locked ||
      staff.employment_status === 'RELIEVED' ||
      isEmployeeRelievedInRegistry({
        uid: staff.id,
        employeeId: staff.employee_id,
        email: staff.email,
        username: staff.username,
        mobile: staff.mobile,
      })
  );
}

/**
 * PATCH /api/admin/staff/:id/status
 * Activate / Deactivate account
 */
export async function updateStaffStatus(req: AuthenticatedRequest, res: Response): Promise<void> {
  const { id } = req.params;
  const { status } = req.body;

  if (status !== 'active' && status !== 'inactive') {
    res.status(400).json({ success: false, error: 'Status must be active or inactive.' });
    return;
  }

  const staff = staffDatabase.find((s) => s.id === id && s.deleted_at === null);
  if (!staff || (!isBackendAdminRole(req.user?.role) && isStaffRecordAdmin(staff))) {
    res.status(404).json({ success: false, error: 'Staff profile not found.' });
    return;
  }

  if (status === 'active' && isStaffRelievedLocked(staff)) {
    res.status(403).json({
      success: false,
      errorCode: 'RELIEVED_ACCOUNT_LOCKED',
      error:
        '403 Forbidden: Cannot reactivate a relieved employee account via status toggle. Formal authorized rehire is required.',
    });
    return;
  }

  staff.status = status;
  staff.account_status = status === 'inactive' ? 'DISABLED' : 'ACTIVE';
  staff.updated_at = new Date();

  res.json({
    success: true,
    message: `Account has been ${status === 'active' ? 'activated' : 'deactivated'}.`,
    data: toStaffUserDTO(staff),
  });
}

/**
 * PATCH /api/admin/staff/:id/reset-password
 * Reset password (Admin Only)
 */
export async function resetPassword(req: AuthenticatedRequest, res: Response): Promise<void> {
  const { id } = req.params;
  const { newPassword } = req.body;

  if (!validateComplexity(newPassword)) {
    res.status(400).json({
      success: false,
      error: 'Password must be min 8 chars with uppercase, lowercase, number and special char.',
    });
    return;
  }

  const staff = staffDatabase.find((s) => s.id === id && s.deleted_at === null);
  if (!staff || (!isBackendAdminRole(req.user?.role) && isStaffRecordAdmin(staff))) {
    res.status(404).json({ success: false, error: 'Staff profile not found.' });
    return;
  }

  if (isStaffRelievedLocked(staff)) {
    res.status(403).json({
      success: false,
      errorCode: 'RELIEVED_ACCOUNT_LOCKED',
      error: '403 Forbidden: Password resets are blocked for relieved employees.',
    });
    return;
  }

  staff.password_hash = hashPassword(newPassword);
  staff.must_change_password = true;
  staff.updated_at = new Date();

  res.json({
    success: true,
    message: 'Password reset successfully.',
    data: {
      profile: toStaffUserDTO(staff),
      plainPassword: newPassword,
    },
  });
}

/**
 * DELETE /api/admin/staff/:id
 * Soft delete profile (Preserves historical relieved records)
 */
export async function deleteStaff(req: AuthenticatedRequest, res: Response): Promise<void> {
  const { id } = req.params;
  const staff = staffDatabase.find((s) => s.id === id && s.deleted_at === null);
  if (!staff || (!isBackendAdminRole(req.user?.role) && isStaffRecordAdmin(staff))) {
    res.status(404).json({ success: false, error: 'Staff profile not found.' });
    return;
  }

  if (isStaffRelievedLocked(staff)) {
    res.status(403).json({
      success: false,
      errorCode: 'HISTORICAL_RECORD_PRESERVED',
      error: '403 Forbidden: Historical relieved employee master records cannot be deleted.',
    });
    return;
  }

  staff.deleted_at = new Date();
  staff.updated_at = new Date();

  res.json({ success: true, message: 'Staff profile soft deleted.' });
}

