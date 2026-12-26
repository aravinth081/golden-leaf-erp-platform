// ──────────────────────────────────────────────────
// Golden Leaf Finance — Leave & On-Duty (OD) Management Service
// Multi-Tier Approval Workflow:
// 1. CRO, Credit Manager & Branch Staff -> Approved by Branch Manager (or HR/Admin)
// 2. Branch Manager, HR Manager, Area Manager -> Granted by System Admin
// 3. Admin does not apply for leave
// ──────────────────────────────────────────────────

import type { AuthUser, UserRole } from '../types';
import { supabase, isSupabaseConfigured } from '../lib/supabase';
import { filterVisibleRecordsForActor } from '../utils/adminVisibility';

export type LeaveCategory = 'LEAVE' | 'OD';

export type LeaveType =
  // Standard Leaves (Total 12 days quota per year)
  | 'Casual Leave (CL)'
  | 'Sick / Medical Leave (SL)'
  | 'Emergency Leave'
  | 'Compensatory Off'
  // On-Duty (OD) Field Operations
  | 'Field Center Meeting & Collection'
  | 'Client Onboarding & KYC Field Audit'
  | 'Recovery Drive / Irregular Accounts'
  | 'Bank Deposit & Cash Transit'
  | 'Regional / Head Office Training'
  | 'Legal / Court Hearing'
  | 'Other Official Duty';

export type LeaveStatus =
  | 'PENDING_BRANCH_MANAGER' // Awaiting Branch Manager confirmation (for CRO & Credit Manager)
  | 'PENDING_ADMIN'          // Awaiting Admin permission (for Branch Manager, HR, Area Manager)
  | 'APPROVED'               // Fully Approved
  | 'REJECTED'               // Rejected
  | 'CANCELLED';             // Cancelled by applicant

export interface LeaveODRequest {
  id: string;
  employeeId: string;
  userUid?: string;
  employeeName: string;
  role: UserRole;
  roleTitle: string;
  branchId: string;
  branchName: string;
  category: LeaveCategory;
  leaveType: LeaveType;
  startDate: string; // YYYY-MM-DD
  endDate: string;   // YYYY-MM-DD
  durationDays: number;
  isHalfDay: boolean;
  halfDaySession?: 'Morning' | 'Afternoon';
  reason: string;
  destinationLocation?: string;
  emergencyContact?: string;
  status: LeaveStatus;
  appliedAt: string;
  appliedAtDisplay: string;
  approverRole: 'branch_manager' | 'admin';
  approvedBy?: string;
  approvalRemarks?: string;
  actionedAt?: string;
  actionedAtDisplay?: string;
}

export interface LeaveBalance {
  totalAnnualLeave: { total: number; used: number; remaining: number };
  casualLeave: { total: number; used: number; remaining: number };
  sickLeave: { total: number; used: number; remaining: number };
  onDutyDaysThisMonth: number;
}

const STORAGE_KEY = 'glf_leave_od_records_v12';
let isLeaveCloudSynced = false;

/**
 * Determines whether a Leave/OD request requires Admin approval (PENDING_ADMIN)
 * vs Branch Manager approval (PENDING_BRANCH_MANAGER).
 * Note: Credit Manager (CM) is branch-level credit staff and reports to Branch Manager,
 * so ONLY Branch Manager, HR Manager, Area Manager, and Admin escalate to Admin.
 */
export function requiresAdminLeaveApproval(
  role?: string | null,
  roleTitle?: string | null,
  _employeeName?: string | null
): boolean {
  const normRole = (role || '').toString().toLowerCase().trim();
  const normTitle = (roleTitle || '').toString().toLowerCase().trim();

  if (
    normRole === 'branch_manager' ||
    normRole === 'hr_payroll_manager' ||
    normRole === 'hr' ||
    normRole === 'area_manager' ||
    normRole === 'admin'
  ) {
    return true;
  }

  // Credit Managers & CROs report to Branch Manager
  if (normRole === 'credit_manager' || normRole === 'collection_agent') {
    return false;
  }

  if (
    normTitle.includes('branch manager') ||
    normTitle.includes('area manager') ||
    normTitle.includes('hr') ||
    normTitle.includes('payroll') ||
    normTitle.includes('system admin')
  ) {
    return true;
  }

  return false;
}

export function getStoredLeaveRequests(): LeaveODRequest[] {
  if (!isLeaveCloudSynced && typeof window !== 'undefined' && isSupabaseConfigured() && supabase) {
    isLeaveCloudSynced = true;
    void (async () => {
      try {
        const { data: rows, error } = await supabase!
          .from('documents')
          .select('data')
          .eq('collection', 'leave_requests')
          .eq('is_deleted', false);
        if (!error && Array.isArray(rows) && rows.length > 0) {
          const cloudRecords = rows.map((r: any) => r.data).filter(Boolean);
          try {
            localStorage.setItem(STORAGE_KEY, JSON.stringify(cloudRecords));
          } catch {}
          window.dispatchEvent(new CustomEvent('glf_leave_updated', { detail: { records: cloudRecords } }));
        }
      } catch (e) {
        console.warn('[Supabase] Failed to fetch leave requests:', e);
      }
    })();
  }

  try {
    if (typeof localStorage === 'undefined') return [];
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return [];

    const parsed = JSON.parse(raw);
    if (Array.isArray(parsed)) {
      let hasChanges = false;
      const sanitized = parsed.map((r: LeaveODRequest) => {
        const needsAdmin = requiresAdminLeaveApproval(r.role, r.roleTitle, r.employeeName);

        if (needsAdmin && r.status === 'PENDING_BRANCH_MANAGER') {
          hasChanges = true;
          return {
            ...r,
            status: 'PENDING_ADMIN' as LeaveStatus,
            approverRole: 'admin' as const,
          };
        }
        if (!needsAdmin && r.status === 'PENDING_ADMIN' && r.role === 'credit_manager') {
          hasChanges = true;
          return {
            ...r,
            status: 'PENDING_BRANCH_MANAGER' as LeaveStatus,
            approverRole: 'branch_manager' as const,
          };
        }
        return r;
      });

      if (hasChanges) {
        try {
          localStorage.setItem(STORAGE_KEY, JSON.stringify(sanitized));
        } catch {}
      }
      return filterVisibleRecordsForActor(sanitized, undefined, undefined, {
        allowWhenUnauthenticated: true,
      });
    }
    return [];
  } catch (e) {
    console.error('Failed to parse leave requests:', e);
    return [];
  }
}

export function saveStoredLeaveRequests(records: LeaveODRequest[]): void {
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(records));
    }
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent('glf_leave_updated', { detail: { records } }));
    }
  } catch (e) {
    console.error('Failed to save leave requests:', e);
  }

  if (typeof window !== 'undefined' && isSupabaseConfigured() && supabase && records.length > 0) {
    const upsertRows = records.map((rec) => ({
      collection: 'leave_requests',
      id: rec.id,
      data: rec,
      is_deleted: false,
      created_at: rec.appliedAt || new Date().toISOString(),
      updated_at: new Date().toISOString(),
    }));
    supabase.from('documents').upsert(upsertRows).then(
      ({ error }) => {
        if (error) console.warn('[Supabase] Leave requests sync error:', error);
      },
      (e: unknown) => console.warn('[Supabase] Leave requests sync failed:', e)
    );
  }
}

export interface CreateLeaveInput {
  employeeId: string;
  userUid?: string;
  employeeName: string;
  role: UserRole;
  roleTitle: string;
  branchId: string;
  branchName: string;
  category: LeaveCategory;
  leaveType: LeaveType;
  startDate: string;
  endDate: string;
  durationDays: number;
  isHalfDay: boolean;
  halfDaySession?: 'Morning' | 'Afternoon';
  reason: string;
  destinationLocation?: string;
  emergencyContact?: string;
}

function datesOverlap(aStart: string, aEnd: string, bStart: string, bEnd: string): boolean {
  return aStart <= bEnd && bStart <= aEnd;
}

export function submitLeaveODRequest(input: CreateLeaveInput): LeaveODRequest {
  const current = getStoredLeaveRequests();

  if (input.endDate < input.startDate) {
    throw new Error('End date cannot be earlier than start date.');
  }

  // Prevent duplicate overlapping active Leave/OD applications for the same employee
  const overlapping = current.find((r) => {
    if (r.status === 'REJECTED' || r.status === 'CANCELLED') return false;
    const sameEmp =
      (input.userUid && r.userUid && r.userUid === input.userUid) ||
      r.employeeId.toLowerCase() === input.employeeId.toLowerCase();
    if (!sameEmp) return false;
    // Allow combining different categories? Still prevent duplicate same-category overlap on same dates
    if (r.category !== input.category) return false;
    return datesOverlap(input.startDate, input.endDate, r.startDate, r.endDate);
  });

  if (overlapping) {
    throw new Error(
      `You already have an active ${overlapping.category} request (${overlapping.id}: ${overlapping.startDate} to ${overlapping.endDate}).`
    );
  }

  const now = new Date();
  const appliedAtDisplay =
    now.toLocaleDateString('en-GB', {
      day: '2-digit',
      month: 'short',
      year: 'numeric',
    }) +
    ', ' +
    now.toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit', hour12: true });

  const isRequiresAdminApproval = requiresAdminLeaveApproval(
    input.role,
    input.roleTitle,
    input.employeeName
  );

  const status: LeaveStatus = isRequiresAdminApproval ? 'PENDING_ADMIN' : 'PENDING_BRANCH_MANAGER';
  const approverRole: 'branch_manager' | 'admin' = isRequiresAdminApproval ? 'admin' : 'branch_manager';

  // Generate unique non-colliding sequential ID
  const prefix = `LOD-${now.getFullYear()}-`;
  const maxSeq = current.reduce((max, r) => {
    const m = r.id.match(new RegExp(`^${prefix}(\\d+)$`));
    return m ? Math.max(max, parseInt(m[1], 10)) : max;
  }, current.length);

  const newRecord: LeaveODRequest = {
    id: `${prefix}${String(maxSeq + 1).padStart(3, '0')}`,
    ...input,
    status,
    approverRole,
    appliedAt: now.toISOString(),
    appliedAtDisplay,
  };

  const updated = [newRecord, ...current];
  saveStoredLeaveRequests(updated);
  return newRecord;
}

function isAdminApproverRole(approverRole?: string): boolean {
  const norm = (approverRole || '').toLowerCase().trim();
  return norm === 'admin' || norm === 'system admin' || norm === 'managing director';
}

function isBranchApproverRole(approverRole?: string): boolean {
  const norm = (approverRole || '').toLowerCase().trim();
  return (
    isAdminApproverRole(approverRole) ||
    norm === 'branch_manager' ||
    norm === 'branch manager' ||
    norm === 'hr_payroll_manager' ||
    norm === 'hr manager' ||
    norm === 'hr' ||
    norm === 'area_manager' ||
    norm === 'area manager'
  );
}

function isSelfAction(
  target: LeaveODRequest,
  approverName: string,
  approverEmployeeId?: string
): boolean {
  if (
    approverEmployeeId &&
    target.employeeId &&
    approverEmployeeId.toLowerCase().trim() === target.employeeId.toLowerCase().trim()
  ) {
    return true;
  }
  if (
    approverName &&
    target.employeeName &&
    approverName.toLowerCase().trim() === target.employeeName.toLowerCase().trim()
  ) {
    return true;
  }
  return false;
}

export function approveLeaveODRequest(
  requestId: string,
  approverName: string,
  approverRole: string,
  approvalRemarks?: string,
  approverEmployeeId?: string
): LeaveODRequest | null {
  const current = getStoredLeaveRequests();
  const idx = current.findIndex((r) => r.id === requestId);
  if (idx === -1) return null;

  const target = current[idx];

  if (target.status !== 'PENDING_BRANCH_MANAGER' && target.status !== 'PENDING_ADMIN') {
    throw new Error(`This request is already ${target.status.toLowerCase()} and cannot be approved again.`);
  }

  if (isSelfAction(target, approverName, approverEmployeeId)) {
    throw new Error('Self-approval is strictly prohibited. Another authorized approver must confirm this request.');
  }

  if (target.status === 'PENDING_ADMIN' && !isAdminApproverRole(approverRole)) {
    throw new Error('This request requires Head Office Admin approval.');
  }

  if (target.status === 'PENDING_BRANCH_MANAGER' && !isBranchApproverRole(approverRole)) {
    throw new Error('Only Branch Manager, HR, or Admin can approve staff Leave/OD requests.');
  }

  const now = new Date();
  const actionedAtDisplay =
    now.toLocaleDateString('en-GB', {
      day: '2-digit',
      month: 'short',
      year: 'numeric',
    }) +
    ', ' +
    now.toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit', hour12: true });

  const updatedRecord: LeaveODRequest = {
    ...target,
    status: 'APPROVED',
    approvedBy: `${approverName} (${approverRole})`,
    approvalRemarks: approvalRemarks || 'Approved and granted authorization.',
    actionedAt: now.toISOString(),
    actionedAtDisplay,
  };

  current[idx] = updatedRecord;
  saveStoredLeaveRequests(current);
  return updatedRecord;
}

export function rejectLeaveODRequest(
  requestId: string,
  approverName: string,
  approverRole: string,
  approvalRemarks: string,
  approverEmployeeId?: string
): LeaveODRequest | null {
  const current = getStoredLeaveRequests();
  const idx = current.findIndex((r) => r.id === requestId);
  if (idx === -1) return null;

  const target = current[idx];

  if (target.status !== 'PENDING_BRANCH_MANAGER' && target.status !== 'PENDING_ADMIN') {
    throw new Error(`This request is already ${target.status.toLowerCase()} and cannot be rejected.`);
  }

  if (isSelfAction(target, approverName, approverEmployeeId)) {
    throw new Error('Self-rejection is invalid. Please withdraw your application from My Applications tab.');
  }

  if (target.status === 'PENDING_ADMIN' && !isAdminApproverRole(approverRole)) {
    throw new Error('This request requires Head Office Admin authorization.');
  }

  if (target.status === 'PENDING_BRANCH_MANAGER' && !isBranchApproverRole(approverRole)) {
    throw new Error('Only Branch Manager, HR, or Admin can reject staff Leave/OD requests.');
  }

  const now = new Date();
  const actionedAtDisplay =
    now.toLocaleDateString('en-GB', {
      day: '2-digit',
      month: 'short',
      year: 'numeric',
    }) +
    ', ' +
    now.toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit', hour12: true });

  const updatedRecord: LeaveODRequest = {
    ...target,
    status: 'REJECTED',
    approvedBy: `${approverName} (${approverRole})`,
    approvalRemarks: approvalRemarks || 'Application could not be approved at this time.',
    actionedAt: now.toISOString(),
    actionedAtDisplay,
  };

  current[idx] = updatedRecord;
  saveStoredLeaveRequests(current);
  return updatedRecord;
}

export function cancelLeaveODRequest(requestId: string): boolean {
  const current = getStoredLeaveRequests();
  const idx = current.findIndex((r) => r.id === requestId);
  if (idx === -1) return false;

  if (current[idx].status === 'APPROVED') {
    return false;
  }

  current[idx].status = 'CANCELLED';
  saveStoredLeaveRequests(current);
  return true;
}

export function getLeaveBalance(employeeId: string, employeeName?: string, userUid?: string): LeaveBalance {
  const all = getStoredLeaveRequests();
  const currentMonthPrefix = new Date().toISOString().slice(0, 7);
  const currentYearPrefix = currentMonthPrefix.slice(0, 4);

  const approved = all.filter((r) => {
    if (r.status !== 'APPROVED') return false;
    const matchesId =
      (userUid && r.userUid && r.userUid === userUid) ||
      (employeeId && r.employeeId && r.employeeId.toLowerCase() === employeeId.toLowerCase()) ||
      (employeeName && r.employeeName && r.employeeName.toLowerCase().trim() === employeeName.toLowerCase().trim());
    return matchesId;
  });

  let clUsed = 0;
  let slUsed = 0;
  let otherUsed = 0;
  let odCount = 0;

  approved.forEach((r) => {
    if (r.category === 'OD') {
      if (r.startDate.startsWith(currentMonthPrefix) || r.endDate.startsWith(currentMonthPrefix)) {
        odCount += r.durationDays;
      }
    } else if (r.startDate.startsWith(currentYearPrefix) || r.endDate.startsWith(currentYearPrefix)) {
      if (r.leaveType.includes('Casual')) clUsed += r.durationDays;
      else if (r.leaveType.includes('Sick') || r.leaveType.includes('Medical')) slUsed += r.durationDays;
      else otherUsed += r.durationDays;
    }
  });

  // Policy: Total leave for a year is strictly 12 days (6 Casual Leave + 6 Sick Leave)
  const totalAnnualQuota = 12;
  const clTotal = 6;
  const slTotal = 6;
  const totalUsed = clUsed + slUsed + otherUsed;

  return {
    totalAnnualLeave: {
      total: totalAnnualQuota,
      used: totalUsed,
      remaining: Math.max(0, totalAnnualQuota - totalUsed),
    },
    casualLeave: {
      total: clTotal,
      used: clUsed,
      remaining: Math.max(0, clTotal - clUsed),
    },
    sickLeave: {
      total: slTotal,
      used: slUsed,
      remaining: Math.max(0, slTotal - slUsed),
    },
    onDutyDaysThisMonth: odCount,
  };
}

export interface UserLeaveIdentity {
  employeeId?: string;
  userUid?: string;
  employeeName?: string;
}

export function resolveUserLeaveIdentity(user?: AuthUser | null): UserLeaveIdentity {
  if (!user) return {};
  const role = user.customClaims?.role;
  const fallbackId =
    role === 'collection_agent'
      ? 'EMP-004'
      : role === 'branch_manager'
      ? 'EMP-002'
      : role === 'credit_manager'
      ? 'EMP-010'
      : role === 'hr_payroll_manager'
      ? 'EMP-003'
      : user.uid || 'EMP-001';
  const employeeId = user.employeeId || fallbackId;
  const employeeName =
    user.displayName && user.displayName.trim().toLowerCase() !== 'agent'
      ? user.displayName.trim()
      : user.email?.split('@')[0] || undefined;

  return {
    employeeId,
    userUid: user.uid,
    employeeName,
  };
}

export function matchesLeaveOwner(req: LeaveODRequest, identity: UserLeaveIdentity): boolean {
  if (identity.userUid && req.userUid && req.userUid === identity.userUid) return true;
  if (
    identity.employeeId &&
    req.employeeId &&
    req.employeeId.toLowerCase().trim() === identity.employeeId.toLowerCase().trim()
  ) {
    return true;
  }
  if (
    identity.employeeName &&
    req.employeeName &&
    req.employeeName.toLowerCase().trim() === identity.employeeName.toLowerCase().trim()
  ) {
    return true;
  }
  return false;
}

function normalizeIdentityInput(identityOrUser?: UserLeaveIdentity | AuthUser | null): UserLeaveIdentity {
  if (!identityOrUser) return {};
  if ('uid' in identityOrUser || 'customClaims' in identityOrUser) {
    return resolveUserLeaveIdentity(identityOrUser as AuthUser);
  }
  return identityOrUser as UserLeaveIdentity;
}

/**
 * Returns the active Leave request (category === 'LEAVE', not REJECTED/CANCELLED)
 * for the given user/identity on `dateStr` (YYYY-MM-DD), or null if none.
 */
export function getActiveLeaveForDate(
  dateStr: string,
  identityOrUser?: UserLeaveIdentity | AuthUser | null
): LeaveODRequest | null {
  if (!dateStr) return null;
  const identity = normalizeIdentityInput(identityOrUser);
  if (!identity.userUid && !identity.employeeId && !identity.employeeName) return null;

  const all = getStoredLeaveRequests();
  return (
    all.find(
      (r) =>
        r.category === 'LEAVE' &&
        r.status !== 'REJECTED' &&
        r.status !== 'CANCELLED' &&
        matchesLeaveOwner(r, identity) &&
        dateStr >= r.startDate &&
        dateStr <= r.endDate
    ) || null
  );
}

/**
 * Returns active Leave (priority) or active On-Duty (OD) request covering `dateStr`.
 */
export function getActiveLeaveOrOdForDate(
  dateStr: string,
  identityOrUser?: UserLeaveIdentity | AuthUser | null
): LeaveODRequest | null {
  const activeLeave = getActiveLeaveForDate(dateStr, identityOrUser);
  if (activeLeave) return activeLeave;
  if (!dateStr) return null;
  const identity = normalizeIdentityInput(identityOrUser);
  if (!identity.userUid && !identity.employeeId && !identity.employeeName) return null;

  const all = getStoredLeaveRequests();
  return (
    all.find(
      (r) =>
        r.category === 'OD' &&
        r.status !== 'REJECTED' &&
        r.status !== 'CANCELLED' &&
        matchesLeaveOwner(r, identity) &&
        dateStr >= r.startDate &&
        dateStr <= r.endDate
    ) || null
  );
}
