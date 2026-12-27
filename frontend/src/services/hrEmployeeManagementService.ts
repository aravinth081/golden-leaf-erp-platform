// ──────────────────────────────────────────────────
// Golden Leaf Finance — Centralized HR Employee Management Service
// Orchestrates Unified Employee Directory, Onboarding, Private Docs & KYC,
// Performance Reviews, 17-Step Exit & Offboarding, Real-Time KPIs,
// Branch-Wise Metrics, 22-Report Engine & Immutable Audit Trail.
// ──────────────────────────────────────────────────

import { supabase, isSupabaseConfigured } from '../lib/supabase';
import { type AuthUser, type UserRole, normalizeUserRole } from '../types/auth.types';
import {
  type EmployeeDocumentCategory,
  type EmployeeDocumentItem,
  type EmployeeExtendedProfile,
  type EmployeeGoalRecord,
  type EmployeeLifecycleAuditEntry,
  type EmployeeManagementDashboardKPIs,
  type EmployeeOnboardInput,
  type EmployeePerformanceReview,
  type EmployeePromotionRecord,
  type EmployeeRecognitionRecord,
  type EmployeeTrainingRecord,
  type ExitAssetReturnItem,
  type ExitStepState,
  type ExitType,
  type ExitWorkflowRecord,
  type ExitWorkflowStatus,
  type ExtendedEmploymentStatus,
  type UnifiedEmployeeRecord,
} from '../types/hrEmployeeManagement.types';
import type { StaffRole } from '../types/staff.types';
import type { BgvStatus, DocumentVault } from '../types/hrPayroll.types';
import { getStoredBranches, type DetailedBranch } from './branchService';
import { matchBranchId } from './creditManagerService';
import {
  createStaffProfile,
  generateStrongPassword,
  getStoredStaffProfiles,
  normalizeStaffUsername,
  staffRoleToUserRole,
} from './staffService';
import {
  PDF_ROLE_LABELS,
  isLegacyMockEmployee,
  mergeEmployeeDirectory,
  type PDFEmployee,
  type PDFRole,
} from '../utils/employeeDirectoryMerge';
import {
  canActorViewAdminProfiles,
  collectKnownAdminIds,
  filterVisibleRecordsForActor,
  isAdminEmployeeRecord,
} from '../utils/adminVisibility';
import {
  createFnFSettlement,
  createSalaryRevision,
  getActiveSalary,
  getAllEmployeeDocVaults,
  getEmployeeDocVault,
  getFnFSettlements,
  getSalaryRevisions,
  saveEmployeeDocVault,
} from './hrPayrollService';
import {
  assignShiftsBulk,
  buildMonthlyAttendanceMatrix,
  getCorrectionRequests,
  getDailyAttendanceRegister,
  getISTTodayDateStr,
  getLateEarlyViolations,
  getOvertimeRecords,
  getShifts,
  HR_ATTENDANCE_UPDATED_EVENT,
  resolveEffectiveShift,
} from './hrAttendanceService';
import { getLeaveBalance, getStoredLeaveRequests } from './leaveService';
import { resignationService } from './resignationService';
import {
  executeAtomicRelievingDeactivation,
  normalizeExtendedProfilesArray,
} from './employeeOffboardingSecurityService';
import { type AttendanceExportPayload } from '../utils/hrAttendanceExport';

export const HR_EMP_KEYS = {
  EXTENDED_PROFILES: 'glf_hr_employee_profiles_ext_v1',
  DOCUMENTS: 'glf_hr_employee_documents_v1',
  GOALS: 'glf_hr_employee_goals_v1',
  REVIEWS: 'glf_hr_employee_reviews_v1',
  TRAININGS: 'glf_hr_employee_trainings_v1',
  PROMOTIONS: 'glf_hr_employee_promotions_v1',
  RECOGNITIONS: 'glf_hr_employee_recognitions_v1',
  EXIT_WORKFLOWS: 'glf_hr_exit_workflows_v1',
  AUDIT_LOGS: 'glf_hr_employee_lifecycle_audit_v1',
} as const;

export const HR_EMPLOYEE_UPDATED_EVENT = 'glf_hr_employee_management_updated';

const MASTER_EMPLOYEES_KEY = 'glf_pdf_strict_employees_master';
const STAFF_PROFILES_KEY = 'glf_staff_profiles_master_v3';

function getStorage(): Storage | null {
  try {
    if (typeof window !== 'undefined' && window.localStorage) return window.localStorage;
    if (typeof globalThis !== 'undefined' && (globalThis as any).localStorage) {
      return (globalThis as any).localStorage;
    }
  } catch {
    // Restricted storage environment
  }
  return null;
}

function readJson<T>(key: string, fallback: T): T {
  const ls = getStorage();
  if (!ls) return fallback;
  try {
    const raw = ls.getItem(key);
    if (!raw) return fallback;
    const parsed = JSON.parse(raw);
    if (Array.isArray(fallback)) {
      if (Array.isArray(parsed)) {
        return parsed as T;
      }
      if (key === HR_EMP_KEYS.EXTENDED_PROFILES && parsed && typeof parsed === 'object') {
        const migrated = normalizeExtendedProfilesArray(parsed) as unknown as EmployeeExtendedProfile[];
        writeJson(key, migrated);
        return migrated as unknown as T;
      }
      return fallback;
    }
    if (fallback !== null && typeof fallback === 'object') {
      if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
        return fallback;
      }
    }
    return parsed as T;
  } catch {
    return fallback;
  }
}

function writeJson<T>(key: string, value: T): void {
  const ls = getStorage();
  if (!ls) return;
  try {
    ls.setItem(key, JSON.stringify(value));
  } catch {
    // Ignore quota limits in headless mode
  }
}

function notifyEmployeeSubscribers(): void {
  if (typeof window !== 'undefined' && typeof window.dispatchEvent === 'function') {
    try {
      window.dispatchEvent(new CustomEvent(HR_EMPLOYEE_UPDATED_EVENT));
      window.dispatchEvent(new CustomEvent(HR_ATTENDANCE_UPDATED_EVENT));
    } catch {
      // Safe fallback in test environment
    }
  }
}

async function upsertCloudCollectionDoc(collection: string, docId: string, data: unknown): Promise<void> {
  if (!isSupabaseConfigured() || !supabase) return;
  try {
    await supabase.from('documents').upsert(
      {
        id: docId,
        collection,
        data,
        is_deleted: false,
        updated_at: new Date().toISOString(),
      },
      { onConflict: 'id' }
    );
  } catch {
    // Non-blocking background persistence
  }
}

let cloudSyncedOnce = false;
export async function syncHREmployeeManagementFromCloud(force: boolean = false): Promise<void> {
  if (!force && cloudSyncedOnce) return;
  if (!isSupabaseConfigured() || !supabase) return;
  cloudSyncedOnce = true;

  const mappings: Array<{ collection: string; storageKey: string }> = [
    { collection: 'hr_employee_profiles_ext', storageKey: HR_EMP_KEYS.EXTENDED_PROFILES },
    { collection: 'hr_employee_documents', storageKey: HR_EMP_KEYS.DOCUMENTS },
    { collection: 'hr_employee_goals', storageKey: HR_EMP_KEYS.GOALS },
    { collection: 'hr_employee_reviews', storageKey: HR_EMP_KEYS.REVIEWS },
    { collection: 'hr_employee_trainings', storageKey: HR_EMP_KEYS.TRAININGS },
    { collection: 'hr_employee_promotions', storageKey: HR_EMP_KEYS.PROMOTIONS },
    { collection: 'hr_employee_recognitions', storageKey: HR_EMP_KEYS.RECOGNITIONS },
    { collection: 'hr_exit_workflows', storageKey: HR_EMP_KEYS.EXIT_WORKFLOWS },
    { collection: 'hr_employee_lifecycle_audit', storageKey: HR_EMP_KEYS.AUDIT_LOGS },
  ];

  try {
    await Promise.all(
      mappings.map(async ({ collection, storageKey }) => {
        const { data: rows, error } = await supabase!
          .from('documents')
          .select('data')
          .eq('collection', collection)
          .eq('is_deleted', false)
          .limit(500);
        if (!error && Array.isArray(rows) && rows.length > 0) {
          const parsed = rows.map((r: any) => r.data).filter(Boolean);
          const ls = getStorage();
          const existingRaw = ls?.getItem(storageKey);
          const nextRaw = JSON.stringify(parsed);
          if (existingRaw !== nextRaw) {
            writeJson(storageKey, parsed);
          }
        }
      })
    );
    notifyEmployeeSubscribers();
  } catch {
    // Offline fallback stays active
  }
}

export function appendEmployeeLifecycleAudit(
  actor: Pick<AuthUser, 'uid' | 'employeeId' | 'displayName' | 'email' | 'customClaims'>,
  employeeId: string,
  module: EmployeeLifecycleAuditEntry['module'],
  action: string,
  summary: string
): EmployeeLifecycleAuditEntry {
  const entry: EmployeeLifecycleAuditEntry = {
    id: `AUD-EMP-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    timestamp: new Date().toISOString(),
    actorId: actor.employeeId || actor.uid,
    actorName: actor.displayName || actor.email || 'HR Authority',
    actorRole: actor.customClaims?.role || 'hr_payroll_manager',
    employeeId,
    module,
    action,
    summary,
  };
  const list = readJson<EmployeeLifecycleAuditEntry[]>(HR_EMP_KEYS.AUDIT_LOGS, []);
  const next = [entry, ...list].slice(0, 1000);
  writeJson(HR_EMP_KEYS.AUDIT_LOGS, next);
  void upsertCloudCollectionDoc('hr_employee_lifecycle_audit', entry.id, entry);
  return entry;
}

export function getEmployeeLifecycleAuditLogs(
  actorRole?: UserRole | string | null,
  employeeId?: string
): EmployeeLifecycleAuditEntry[] {
  const knownAdminIds = collectKnownAdminIds();
  const canViewAdmins = canActorViewAdminProfiles(actorRole);
  return readJson<EmployeeLifecycleAuditEntry[]>(HR_EMP_KEYS.AUDIT_LOGS, []).filter((e) => {
    if (!canViewAdmins && knownAdminIds.has(e.employeeId.trim().toUpperCase())) return false;
    if (employeeId && e.employeeId !== employeeId) return false;
    return true;
  });
}

// ── Sensitive Field Masking Helper ──
export function canRoleViewSensitivePII(role?: UserRole | string | null): boolean {
  const norm = normalizeUserRole(role);
  return norm === 'admin' || norm === 'hr_payroll_manager';
}

export function maskSensitiveValue(value: string | undefined | null, unmasked: boolean, visibleTail = 4): string {
  const str = (value || '').trim();
  if (!str) return '';
  if (unmasked) return str;
  if (str.length <= visibleTail) return '•'.repeat(str.length);
  return `${'•'.repeat(Math.max(4, str.length - visibleTail))}${str.slice(-visibleTail)}`;
}

// ── Role Permission Helper for Directory & Profile Actions ──
export function getEmployeeActionPermissions(role?: UserRole | string | null) {
  const norm = normalizeUserRole(role);
  const isHR = norm === 'hr_payroll_manager';
  const isAdmin = norm === 'admin';
  const isBM = norm === 'branch_manager';
  return {
    canView: isAdmin || isHR || isBM,
    canOnboard: isAdmin, // Strictly Admin-only employee creation & role/branch assignment
    canEdit: isAdmin || isHR,
    canTransferBranch: isAdmin, // Strictly Admin-only branch assignment changes
    canUpdateDesignation: isAdmin, // Strictly Admin-only designation / role updates
    canManageDocuments: isAdmin || isHR,
    canVerifyKYC: isAdmin || isHR,
    canManagePerformance: isAdmin || isHR || isBM,
    canInitiateExit: isAdmin || isHR || isBM,
    canFinalizeExitAndDeactivate: isAdmin || isHR,
    canViewSensitivePII: isAdmin || isHR,
    canApproveOnboardingAndOffer: isAdmin,
    canIssueOrRevokeOfferLetter: isAdmin,
    canActivateEmployeeAccount: isAdmin,
    canViewOfferLetters: isAdmin || isHR,
    isBranchScopedOnly: isBM,
  };
}

// ── Extended Profiles Read/Write ──
function getAllExtendedProfiles(): EmployeeExtendedProfile[] {
  const raw = readJson<EmployeeExtendedProfile[]>(HR_EMP_KEYS.EXTENDED_PROFILES, []);
  return normalizeExtendedProfilesArray(raw) as unknown as EmployeeExtendedProfile[];
}

function saveExtendedProfile(ext: EmployeeExtendedProfile): void {
  const all = getAllExtendedProfiles();
  const idx = all.findIndex((p) => p.employeeId.toLowerCase() === ext.employeeId.toLowerCase());
  const next = idx >= 0 ? all.map((p, i) => (i === idx ? ext : p)) : [ext, ...all];
  writeJson(HR_EMP_KEYS.EXTENDED_PROFILES, next);
  void upsertCloudCollectionDoc('hr_employee_profiles_ext', `EXT-${ext.employeeId}`, ext);
}

function inferDepartmentFromRole(role: PDFRole | string): string {
  const r = String(role || '').toLowerCase();
  if (r.includes('credit')) return 'Credit & Underwriting';
  if (r.includes('branch')) return 'Branch Operations';
  if (r.includes('hr') || r.includes('payroll')) return 'Human Resources & Payroll';
  if (r.includes('admin')) return 'Executive Administration';
  return 'Field Operations & Collections';
}

function inferEmploymentStatus(
  baseStatus: string,
  ext: EmployeeExtendedProfile | undefined,
  activeExit: ExitWorkflowRecord | undefined
): ExtendedEmploymentStatus {
  if (baseStatus === 'RELIEVED (INACTIVE)') return 'relieved';
  if (activeExit && activeExit.status === 'Exit Completed') return 'relieved';
  if (activeExit && (activeExit.status === 'Notice Period' || activeExit.status === 'Clearance Pending' || activeExit.status === 'Settlement Pending')) {
    return 'notice_period';
  }
  if (baseStatus === 'suspended' || baseStatus === 'inactive') return 'inactive';
  if (ext?.employmentStatus) return ext.employmentStatus;
  if (ext?.joiningDate) {
    const joinedMs = Date.parse(ext.joiningDate);
    const probMonths = ext.probationMonths || 6;
    if (!Number.isNaN(joinedMs) && !ext.confirmationDate) {
      const probEndMs = joinedMs + probMonths * 30 * 86400000;
      if (Date.now() < probEndMs) return 'probation';
    }
  }
  return 'active';
}

/**
 * Resolves the single unified workforce directory merging:
 * - staff_users (StaffProfile)
 * - glf_pdf_strict_employees_master (PDFEmployee)
 * - hr_employee_profiles_ext
 * - DocumentVault KYC
 * - SalaryRevision
 * - Shift assignment & Today's real-time attendance
 * Strictly hides Admin profiles from HR & non-Admin actors.
 */
export function getUnifiedEmployeeDirectory(
  actorRole?: UserRole | string | null,
  filters?: {
    branchId?: string | null;
    department?: string;
    designation?: string;
    employmentType?: string;
    employmentStatus?: string;
    attendanceStatus?: string;
    search?: string;
    actorBranchId?: string | null;
  }
): UnifiedEmployeeRecord[] {
  const branches: DetailedBranch[] = getStoredBranches();
  const staffProfiles = getStoredStaffProfiles();
  const localEmployeesRaw = readJson<Partial<PDFEmployee>[]>(MASTER_EMPLOYEES_KEY, []).filter(
    (e) => e && typeof e === 'object' && !isLegacyMockEmployee(e)
  );
  const merged = mergeEmployeeDirectory(staffProfiles, localEmployeesRaw, branches);

  // Strict RBAC Admin profile invisibility check
  const knownAdminIds = collectKnownAdminIds();
  const visibleMerged = filterVisibleRecordsForActor(merged, actorRole, knownAdminIds);

  const extList = getAllExtendedProfiles();
  const extMap = new Map<string, EmployeeExtendedProfile>();
  for (const e of extList) {
    if (e && typeof e === 'object' && typeof e.employeeId === 'string' && e.employeeId.trim()) {
      extMap.set(e.employeeId.toLowerCase(), e);
    }
  }

  const vaultsRecord = getAllEmployeeDocVaults(actorRole);
  const vaultMap = new Map<string, DocumentVault>();
  for (const [empKey, vaultVal] of Object.entries(vaultsRecord)) {
    vaultMap.set((vaultVal?.employeeId || empKey).toLowerCase(), vaultVal);
  }

  const exitRecords = readJson<ExitWorkflowRecord[]>(HR_EMP_KEYS.EXIT_WORKFLOWS, []);
  const resignations = resignationService.getResignations(actorRole);

  const today = getISTTodayDateStr();
  const todayRows = getDailyAttendanceRegister({
    dateFrom: today,
    dateTo: today,
    actorRole,
  });
  const attByEmp = new Map(todayRows.map((r) => [r.employeeId.toLowerCase(), r]));

  const staffByEmpId = new Map(staffProfiles.map((s) => [s.employeeId.toLowerCase(), s]));

  const unified: UnifiedEmployeeRecord[] = visibleMerged
    .filter((emp) => canActorViewAdminProfiles(actorRole) || !isAdminEmployeeRecord(emp))
    .map((emp) => {
      const key = emp.id.toLowerCase();
      const ext = extMap.get(key);
      const staffMatch = staffByEmpId.get(key);
      const vault = vaultMap.get(key) || null;
      const activeSalary = getActiveSalary(emp.id);
      const attRow = attByEmp.get(key);
      const shift = resolveEffectiveShift(emp.id, today, emp.branchId, ext?.department);

      const exitMatch = exitRecords.find(
        (x) => x.employeeId.toLowerCase() === key && x.status !== 'Cancelled'
      );
      const resigMatch = resignations.find(
        (r) => r.employeeId.toLowerCase() === key && r.status !== 'REJECTED' && r.status !== 'WITHDRAWN'
      );

      const roleLabel = PDF_ROLE_LABELS[emp.role] || emp.role.replace(/_/g, ' ');
      const branchMatch = branches.find(
        (b) => matchBranchId(emp.branchId, b.id) || (b.code && matchBranchId(emp.branchId, b.code))
      );
      const department = ext?.department || inferDepartmentFromRole(emp.role);
      const designation = ext?.designation || roleLabel;
      const joiningDate = ext?.joiningDate || emp.createdAt.slice(0, 10);

      let kycStatus: BgvStatus = vault?.bgvStatus || 'pending';
      if (vault && vault.panVerified && vault.aadhaarVerified && vault.bgvStatus === 'verified') {
        kycStatus = 'verified';
      }

      let resolvedStatus = inferEmploymentStatus(emp.status, ext, exitMatch);
      if (resigMatch && resigMatch.status !== 'FINAL_APPROVED_RELIEVED' && resolvedStatus === 'active') {
        resolvedStatus = 'notice_period';
      } else if (resigMatch && resigMatch.status === 'FINAL_APPROVED_RELIEVED') {
        resolvedStatus = 'relieved';
      }

      const defaultExtended: EmployeeExtendedProfile = ext || {
        employeeId: emp.id,
        department,
        designation,
        reportingManager: emp.role === 'collection_agent' || emp.role === 'credit_manager' ? branchMatch?.manager || 'Branch Manager' : 'Admin / Head Office',
        joiningDate,
        employmentType: vault?.employmentType || 'full_time',
        probationMonths: 6,
        employmentStatus: resolvedStatus,
        onboardingProgress: {
          accountCreated: true,
          branchRoleAssigned: Boolean(emp.branchId),
          shiftConfigured: true,
          salaryConfigured: Boolean(activeSalary),
          documentsUploaded: Boolean(vault?.panUrl || vault?.aadhaarUrl || vault?.offerLetterUrl),
          kycVerified: kycStatus === 'verified',
        },
      };

      return {
        id: emp.id,
        staffProfileId: emp.staffProfileId || staffMatch?.id,
        name: emp.name,
        username: emp.username || staffMatch?.username,
        role: emp.role,
        roleLabel,
        designation,
        department,
        branchId: emp.branchId || branchMatch?.id || 'BR-01',
        branchName: emp.branchName || branchMatch?.name || emp.branchId || 'Corporate HQ',
        reportingManager: defaultExtended.reportingManager || 'Branch Manager',
        mobile: emp.phone || staffMatch?.mobile || '',
        email: emp.email || staffMatch?.email || '',
        joiningDate,
        employmentType: vault?.employmentType || defaultExtended.employmentType || 'full_time',
        status: emp.status,
        employmentStatus: resolvedStatus,
        kycStatus,
        todayAttendanceStatus: attRow?.primaryStatus || 'Not Yet Checked In',
        assignedShiftName: shift.name,
        assignedShiftId: shift.id,
        photoUrl: defaultExtended.photoUrl,
        extended: defaultExtended,
        docVault: vault,
        activeSalary,
        createdAt: emp.createdAt,
        updatedAt: emp.updatedAt,
      };
    });

  // Apply role-based branch scoping + optional UI filters
  const normActor = normalizeUserRole(actorRole);
  return unified.filter((row) => {
    if (normActor === 'branch_manager' && filters?.actorBranchId) {
      if (!matchBranchId(row.branchId, filters.actorBranchId) && !matchBranchId(row.branchName, filters.actorBranchId)) {
        return false;
      }
    }
    if (filters?.branchId && filters.branchId !== 'all') {
      const targetBranch = branches.find((b) => matchBranchId(filters.branchId, b.id) || (b.code && matchBranchId(filters.branchId, b.code)));
      const matchesSelected =
        matchBranchId(row.branchId, filters.branchId) ||
        matchBranchId(row.branchName, filters.branchId) ||
        (targetBranch && (matchBranchId(row.branchId, targetBranch.id) || matchBranchId(row.branchName, targetBranch.name)));
      if (!matchesSelected) return false;
    }
    if (filters?.department && filters.department !== 'all' && row.department !== filters.department) {
      return false;
    }
    if (filters?.designation && filters.designation !== 'all' && row.designation !== filters.designation) {
      return false;
    }
    if (filters?.employmentType && filters.employmentType !== 'all' && row.employmentType !== filters.employmentType) {
      return false;
    }
    if (filters?.employmentStatus && filters.employmentStatus !== 'all' && row.employmentStatus !== filters.employmentStatus) {
      return false;
    }
    if (filters?.attendanceStatus && filters.attendanceStatus !== 'all' && row.todayAttendanceStatus !== filters.attendanceStatus) {
      return false;
    }
    if (filters?.search && filters.search.trim()) {
      const q = filters.search.trim().toLowerCase();
      const hay = `${row.id} ${row.name} ${row.username || ''} ${row.mobile} ${row.email} ${row.designation} ${row.department} ${row.branchName}`.toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });
}

export function getEmployeeByIdUnified(
  employeeId: string,
  actorRole?: UserRole | string | null
): UnifiedEmployeeRecord | null {
  const all = getUnifiedEmployeeDirectory(actorRole);
  return all.find((e) => e.id.toLowerCase() === employeeId.trim().toLowerCase()) || null;
}

// ── Section 3: Real-Time Employee Management Dashboard KPIs & Breakdowns ──
export function getEmployeeManagementKPIs(
  actorRole?: UserRole | string | null,
  branchId?: string | null
): {
  kpis: EmployeeManagementDashboardKPIs;
  branchStats: Array<{
    branchId: string;
    branchName: string;
    branchCode: string;
    total: number;
    active: number;
    presentToday: number;
    onLeave: number;
    pendingKyc: number;
  }>;
  departmentStats: Array<{
    department: string;
    total: number;
    active: number;
    presentToday: number;
  }>;
} {
  const normalizedBranch = branchId && branchId !== 'all' ? branchId : null;
  const rows = getUnifiedEmployeeDirectory(actorRole, { branchId: normalizedBranch || 'all' });
  const visibleIds = new Set(rows.map((r) => r.id.toLowerCase()));

  const today = getISTTodayDateStr();
  const currentMonthPrefix = today.slice(0, 7);

  const pendingLeaves = getStoredLeaveRequests().filter(
    (l) =>
      (l.status === 'PENDING_BRANCH_MANAGER' || l.status === 'PENDING_ADMIN') &&
      (!normalizedBranch || matchBranchId(l.branchId, normalizedBranch)) &&
      visibleIds.has((l.employeeId || '').toLowerCase())
  ).length;

  const pendingCorrections = getCorrectionRequests(actorRole).filter(
    (c) =>
      c.status === 'PENDING' &&
      visibleIds.has((c.employeeId || '').toLowerCase())
  ).length;

  const pendingExits =
    readJson<ExitWorkflowRecord[]>(HR_EMP_KEYS.EXIT_WORKFLOWS, []).filter(
      (x) =>
        x.status !== 'Exit Completed' &&
        x.status !== 'Cancelled' &&
        visibleIds.has(x.employeeId.toLowerCase())
    ).length +
    resignationService
      .getResignations(actorRole)
      .filter(
        (r) =>
          r.status !== 'FINAL_APPROVED_RELIEVED' &&
          r.status !== 'REJECTED' &&
          r.status !== 'WITHDRAWN' &&
          visibleIds.has(r.employeeId.toLowerCase())
      ).length;

  const kpis: EmployeeManagementDashboardKPIs = {
    totalEmployees: rows.length,
    activeEmployees: rows.filter((r) => r.employmentStatus === 'active' || r.employmentStatus === 'probation' || r.employmentStatus === 'notice_period').length,
    inactiveEmployees: rows.filter((r) => r.employmentStatus === 'inactive' || r.employmentStatus === 'relieved').length,
    presentToday: rows.filter((r) =>
      r.todayAttendanceStatus === 'Present' ||
      r.todayAttendanceStatus === 'Working' ||
      r.todayAttendanceStatus === 'Late' ||
      r.todayAttendanceStatus === 'Half Day'
    ).length,
    absentToday: rows.filter((r) => r.todayAttendanceStatus === 'Absent').length,
    employeesOnLeave: rows.filter((r) => r.todayAttendanceStatus === 'On Leave').length,
    lateCheckIns: rows.filter((r) => r.todayAttendanceStatus === 'Late').length,
    currentlyWorking: rows.filter((r) => r.todayAttendanceStatus === 'Working').length,
    newJoiners: rows.filter((r) => (r.joiningDate || '').startsWith(currentMonthPrefix)).length,
    employeesOnProbation: rows.filter((r) => r.employmentStatus === 'probation').length,
    servingNoticePeriod: rows.filter((r) => r.employmentStatus === 'notice_period').length,
    pendingKycVerification: rows.filter((r) => r.kycStatus !== 'verified' && r.employmentStatus !== 'relieved').length,
    pendingLeaveApprovals: pendingLeaves,
    pendingAttendanceCorrections: pendingCorrections,
    pendingExitRequests: pendingExits,
  };

  const branches = getStoredBranches().filter((b) => !normalizedBranch || matchBranchId(b.id, normalizedBranch));
  const branchStats = branches.map((b) => {
    const branchRows = rows.filter(
      (r) => matchBranchId(r.branchId, b.id) || (b.code && matchBranchId(r.branchId, b.code)) || matchBranchId(r.branchName, b.name)
    );
    return {
      branchId: b.id,
      branchName: b.name,
      branchCode: b.code,
      total: branchRows.length,
      active: branchRows.filter((r) => r.employmentStatus === 'active' || r.employmentStatus === 'probation').length,
      presentToday: branchRows.filter((r) => r.todayAttendanceStatus === 'Present' || r.todayAttendanceStatus === 'Working' || r.todayAttendanceStatus === 'Late').length,
      onLeave: branchRows.filter((r) => r.todayAttendanceStatus === 'On Leave').length,
      pendingKyc: branchRows.filter((r) => r.kycStatus !== 'verified').length,
    };
  });

  const deptMap = new Map<string, { department: string; total: number; active: number; presentToday: number }>();
  for (const r of rows) {
    const d = deptMap.get(r.department) || { department: r.department, total: 0, active: 0, presentToday: 0 };
    d.total++;
    if (r.employmentStatus === 'active' || r.employmentStatus === 'probation') d.active++;
    if (r.todayAttendanceStatus === 'Present' || r.todayAttendanceStatus === 'Working' || r.todayAttendanceStatus === 'Late') d.presentToday++;
    deptMap.set(r.department, d);
  }

  return {
    kpis,
    branchStats,
    departmentStats: Array.from(deptMap.values()),
  };
}

// ── Section 6: Complete Onboarding Workflow ──
export function generateNextEmployeeIdUnified(): string {
  const existingStaff = getStoredStaffProfiles();
  const existingEmp = readJson<PDFEmployee[]>(MASTER_EMPLOYEES_KEY, []);
  const ids = [
    ...existingStaff.map((s) => s.employeeId),
    ...existingEmp.map((e) => e.id),
  ];
  let maxNum = 0;
  for (const id of ids) {
    const m = /^EMP-(\d+)$/i.exec((id || '').trim());
    if (m) maxNum = Math.max(maxNum, Number(m[1]));
  }
  return `EMP-${String(maxNum + 1).padStart(3, '0')}`;
}

export async function onboardEmployeeUnified(
  input: EmployeeOnboardInput,
  actor: AuthUser
): Promise<{
  employeeId: string;
  generatedPassword?: string;
  credentialProvisioned: boolean;
}> {
  const normActor = normalizeUserRole(actor.customClaims?.role);
  if (normActor !== 'admin') {
    throw new Error('403 Forbidden: Only authorized Admin users can create employees and start onboarding.');
  }

  const fullName = input.fullName.trim();
  if (fullName.length < 2) throw new Error('Full Name is required (minimum 2 characters).');
  if (!input.email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(input.email.trim())) {
    throw new Error('A valid corporate or personal email address is required.');
  }
  const cleanMobile = input.mobile.replace(/\D/g, '').slice(-10);
  if (cleanMobile.length !== 10) throw new Error('A valid 10-digit mobile number is required.');
  if (!input.branchId) throw new Error('Branch assignment is mandatory.');

  const employeeId = (input.employeeId || generateNextEmployeeIdUnified()).trim().toUpperCase();

  // Duplicate prevention across StaffProfile + Employee Master
  const existingDirectory = getUnifiedEmployeeDirectory('admin');
  if (existingDirectory.some((e) => e.id.toLowerCase() === employeeId.toLowerCase())) {
    throw new Error(`Duplicate Employee ID [${employeeId}] already exists.`);
  }
  if (existingDirectory.some((e) => e.email && e.email.toLowerCase() === input.email.trim().toLowerCase())) {
    throw new Error(`An employee with email [${input.email}] already exists.`);
  }
  if (existingDirectory.some((e) => e.mobile && e.mobile.replace(/\D/g, '').slice(-10) === cleanMobile)) {
    throw new Error(`An employee with mobile [${cleanMobile}] already exists.`);
  }

  const branches = getStoredBranches();
  const branchObj = branches.find((b) => matchBranchId(b.id, input.branchId) || (b.code && matchBranchId(b.code, input.branchId)));
  const branchId = branchObj?.id || input.branchId;
  const branchName = branchObj?.name || input.branchId;
  const now = new Date().toISOString();
  const joiningDate = input.joiningDate || getISTTodayDateStr();

  let credentialProvisioned = false;
  let generatedPassword: string | undefined;

  if (normActor === 'admin') {
    const username = normalizeStaffUsername(
      input.username || `${fullName.toLowerCase().replace(/[^a-z0-9]+/g, '.')}.${employeeId.toLowerCase()}`
    );
    const pwd = input.password || generateStrongPassword();
    generatedPassword = pwd;
    await createStaffProfile(
      {
        fullName,
        employeeId,
        email: input.email.trim(),
        mobile: cleanMobile,
        role: input.role as StaffRole,
        branchId,
        username,
        password: pwd,
        status: input.activateNow === false ? 'inactive' : 'active',
        mustChangePassword: true,
      },
      actor
    );
    credentialProvisioned = true;
  }

  // Persist authoritative Employee Master record (syncs immediately to Attendance, Leave & Payroll)
  const pdfRole = staffRoleToUserRole(input.role) as PDFRole;
  const empStatus = input.activateNow === false ? 'suspended' : 'active';
  const existingMaster = readJson<PDFEmployee[]>(MASTER_EMPLOYEES_KEY, []);
  const newMasterRecord: PDFEmployee = {
    id: employeeId,
    name: fullName,
    role: pdfRole,
    branchId,
    branchName,
    status: empStatus,
    createdAt: now,
    updatedAt: now,
    enrolledAt: now,
    username: input.username ? normalizeStaffUsername(input.username) : undefined,
    phone: cleanMobile,
    email: input.email.trim(),
    source: credentialProvisioned ? 'both' : 'employees',
  };
  writeJson(MASTER_EMPLOYEES_KEY, [newMasterRecord, ...existingMaster.filter((e) => e.id !== employeeId)]);
  void upsertCloudCollectionDoc('employees', employeeId, newMasterRecord);

  // Save Extended Employee Profile Metadata
  const kycReady = Boolean(input.panNumber?.trim() && input.aadhaarNumber?.trim());
  const extended: EmployeeExtendedProfile = {
    employeeId,
    dob: input.dob,
    gender: input.gender,
    address: input.address,
    emergencyContactName: input.emergencyContactName,
    emergencyContactPhone: input.emergencyContactPhone,
    bloodGroup: input.bloodGroup,
    department: input.department || 'Operations',
    designation: input.designation || PDF_ROLE_LABELS[pdfRole] || 'Staff',
    reportingManager: input.reportingManager || branchObj?.manager || 'Branch Manager',
    joiningDate,
    employmentType: input.employmentType || 'full_time',
    probationMonths: Number(input.probationMonths ?? 6),
    employmentStatus: input.activateNow === false ? 'pending_activation' : input.probationMonths > 0 ? 'probation' : 'active',
    onboardingProgress: {
      accountCreated: true,
      branchRoleAssigned: true,
      shiftConfigured: Boolean(input.shiftId),
      salaryConfigured: Number(input.baseMonthly || 0) > 0,
      documentsUploaded: false,
      kycVerified: false,
      activatedAt: input.activateNow === false ? undefined : now,
      activatedBy: input.activateNow === false ? undefined : actor.displayName || actor.uid,
    },
    updatedBy: actor.displayName || actor.uid,
    updatedAt: now,
  };
  saveExtendedProfile(extended);

  // Configure Attendance Shift (if specified or default shift)
  const availableShifts = getShifts();
  const chosenShiftId = input.shiftId || availableShifts[0]?.id;
  if (chosenShiftId) {
    try {
      assignShiftsBulk(
        {
          employeeIds: [employeeId],
          shiftId: chosenShiftId,
          branchId,
          department: extended.department,
          effectiveFrom: joiningDate,
        },
        actor
      );
    } catch {
      // Shift optional fallback
    }
  }

  // Configure Document & KYC Vault
  const existingVault = getEmployeeDocVault(employeeId, actor.customClaims?.role);
  const nextVault: DocumentVault = {
    employeeId,
    panNumber: (input.panNumber || existingVault?.panNumber || '').toUpperCase(),
    panVerified: false,
    aadhaarNumber: input.aadhaarNumber || existingVault?.aadhaarNumber || '',
    aadhaarVerified: false,
    bgvStatus: kycReady ? 'in_progress' : 'pending',
    employmentType: input.employmentType || 'full_time',
    costCenter: input.costCenter || 'Operations',
    bankDetails: {
      accountNumber: input.bankAccountNumber || '',
      ifscCode: (input.bankIfscCode || '').toUpperCase(),
      bankName: input.bankName || '',
      accountHolderName: fullName,
      status: 'pending_checker',
    },
  };
  saveEmployeeDocVault(employeeId, nextVault, actor);

  // Configure Initial Salary Structure (if supplied)
  if (Number(input.baseMonthly || 0) > 0) {
    const base = Number(input.baseMonthly);
    const hra = Number(input.hraMonthly ?? Math.round(base * 0.4));
    const special = Number(input.specialAllowance ?? Math.round(base * 0.25));
    const pfEmp = input.pfApplicable !== false ? Math.round(Math.min(base, 15000) * 0.12) : 0;
    const gross = base + hra + special;
    const esiEmp = input.esiApplicable && gross <= 21000 ? Math.round(gross * 0.0075) : 0;
    try {
      createSalaryRevision(
        {
          employeeId,
          designation: extended.designation,
          ctcAnnual: (gross + pfEmp + (input.esiApplicable ? Math.round(gross * 0.0325) : 0)) * 12,
          baseMonthly: base,
          hraMonthly: hra,
          specialAllowance: special,
          costCenter: input.costCenter || 'Operations',
          employmentType: input.employmentType || 'full_time',
          pfEmployerMonthly: pfEmp,
          pfEmployeeMonthly: pfEmp,
          esiEmployerMonthly: input.esiApplicable ? Math.round(gross * 0.0325) : 0,
          esiEmployeeMonthly: esiEmp,
          ptMonthly: gross > 15000 ? 200 : 0,
          revisionReason: 'Initial Onboarding Salary Structure',
        },
        actor
      );
    } catch {
      // Non-blocking salary initialization
    }
  }

  appendEmployeeLifecycleAudit(
    actor,
    employeeId,
    'ONBOARDING',
    'ONBOARD_EMPLOYEE',
    `Onboarded ${fullName} (${employeeId}) to ${branchName} (${extended.department} • ${extended.designation})`
  );
  notifyEmployeeSubscribers();

  return { employeeId, generatedPassword, credentialProvisioned };
}

export function activateOrDeactivateEmployeeAccount(
  employeeId: string,
  targetStatus: 'active' | 'inactive',
  actor: AuthUser
): void {
  if (normalizeUserRole(actor.customClaims?.role) !== 'admin') {
    throw new Error('403 Forbidden: Only authorized Admin users can activate or deactivate employee login accounts.');
  }
  const emp = getEmployeeByIdUnified(employeeId, actor.customClaims?.role);
  if (!emp) throw new Error(`Employee [${employeeId}] not found.`);

  const master = readJson<PDFEmployee[]>(MASTER_EMPLOYEES_KEY, []);
  const nextMaster = master.map((m) =>
    m.id.toLowerCase() === employeeId.toLowerCase()
      ? { ...m, status: (targetStatus === 'active' ? 'active' : 'suspended') as PDFEmployee['status'], updatedAt: new Date().toISOString() }
      : m
  );
  if (nextMaster.length > 0) writeJson(MASTER_EMPLOYEES_KEY, nextMaster);

  const staff = getStoredStaffProfiles();
  if (staff.some((s) => s.employeeId.toLowerCase() === employeeId.toLowerCase())) {
    const updatedStaff = staff.map((s) =>
      s.employeeId.toLowerCase() === employeeId.toLowerCase()
        ? { ...s, status: targetStatus, updatedAt: new Date().toISOString() }
        : s
    );
    writeJson(STAFF_PROFILES_KEY, updatedStaff);
  }

  const nextExt: EmployeeExtendedProfile = {
    ...emp.extended,
    employeeId: emp.id,
    employmentStatus: targetStatus,
    onboardingProgress: {
      accountCreated: emp.extended.onboardingProgress?.accountCreated ?? true,
      branchRoleAssigned: emp.extended.onboardingProgress?.branchRoleAssigned ?? true,
      shiftConfigured: emp.extended.onboardingProgress?.shiftConfigured ?? true,
      salaryConfigured: emp.extended.onboardingProgress?.salaryConfigured ?? true,
      documentsUploaded: emp.extended.onboardingProgress?.documentsUploaded ?? false,
      kycVerified: emp.extended.onboardingProgress?.kycVerified ?? false,
      ...(emp.extended.onboardingProgress || {}),
      activatedAt: targetStatus === 'active' ? new Date().toISOString() : emp.extended.onboardingProgress?.activatedAt,
      activatedBy: targetStatus === 'active' ? actor.displayName || actor.uid : emp.extended.onboardingProgress?.activatedBy,
    },
    updatedBy: actor.displayName || actor.uid,
    updatedAt: new Date().toISOString(),
  };
  saveExtendedProfile(nextExt);
  appendEmployeeLifecycleAudit(
    actor,
    emp.id,
    'DIRECTORY',
    targetStatus === 'active' ? 'ACTIVATE_EMPLOYEE' : 'DEACTIVATE_EMPLOYEE',
    `${emp.name} status updated to ${targetStatus.toUpperCase()}`
  );
  notifyEmployeeSubscribers();
}

export function updateEmployeeExtendedProfile(
  employeeId: string,
  patch: Partial<EmployeeExtendedProfile> & { fullName?: string; email?: string; mobile?: string },
  actor: AuthUser
): UnifiedEmployeeRecord | null {
  const emp = getEmployeeByIdUnified(employeeId, actor.customClaims?.role);
  if (!emp) throw new Error(`Employee [${employeeId}] not found.`);

  const now = new Date().toISOString();
  const nextExt: EmployeeExtendedProfile = {
    ...emp.extended,
    ...patch,
    employeeId: emp.id,
    updatedBy: actor.displayName || actor.uid,
    updatedAt: now,
  };
  saveExtendedProfile(nextExt);

  if (patch.fullName || patch.email || patch.mobile) {
    const master = readJson<PDFEmployee[]>(MASTER_EMPLOYEES_KEY, []);
    writeJson(
      MASTER_EMPLOYEES_KEY,
      master.map((m) =>
        m.id.toLowerCase() === employeeId.toLowerCase()
          ? {
              ...m,
              name: patch.fullName || m.name,
              email: patch.email || m.email,
              phone: patch.mobile || m.phone,
              updatedAt: now,
            }
          : m
      )
    );
    const staff = getStoredStaffProfiles();
    writeJson(
      STAFF_PROFILES_KEY,
      staff.map((s) =>
        s.employeeId.toLowerCase() === employeeId.toLowerCase()
          ? {
              ...s,
              fullName: patch.fullName || s.fullName,
              email: patch.email || s.email,
              mobile: patch.mobile || s.mobile,
              updatedAt: now,
            }
          : s
      )
    );
  }

  appendEmployeeLifecycleAudit(actor, emp.id, 'DIRECTORY', 'UPDATE_PROFILE', `Updated employee details for ${emp.name}`);
  notifyEmployeeSubscribers();
  return getEmployeeByIdUnified(employeeId, actor.customClaims?.role);
}

export function transferEmployeeBranch(
  employeeId: string,
  toBranchId: string,
  reason: string,
  actor: AuthUser
): UnifiedEmployeeRecord | null {
  if (normalizeUserRole(actor.customClaims?.role) !== 'admin') {
    throw new Error('403 Forbidden: Only authorized Admin users can assign or transfer employee branches.');
  }
  const emp = getEmployeeByIdUnified(employeeId, actor.customClaims?.role);
  if (!emp) throw new Error(`Employee [${employeeId}] not found.`);

  const branches = getStoredBranches();
  const targetBranch = branches.find(
    (b) => matchBranchId(b.id, toBranchId) || (b.code && matchBranchId(b.code, toBranchId))
  );
  if (!targetBranch) throw new Error(`Target branch [${toBranchId}] not found.`);

  const now = new Date().toISOString();
  const master = readJson<PDFEmployee[]>(MASTER_EMPLOYEES_KEY, []);
  writeJson(
    MASTER_EMPLOYEES_KEY,
    master.map((m) =>
      m.id.toLowerCase() === employeeId.toLowerCase()
        ? { ...m, branchId: targetBranch.id, branchName: targetBranch.name, updatedAt: now }
        : m
    )
  );
  const staff = getStoredStaffProfiles();
  writeJson(
    STAFF_PROFILES_KEY,
    staff.map((s) =>
      s.employeeId.toLowerCase() === employeeId.toLowerCase()
        ? { ...s, branchId: targetBranch.id, branchName: targetBranch.name, updatedAt: now }
        : s
    )
  );

  const history = emp.extended.transferHistory || [];
  const transferEntry = {
    id: `TRF-${Date.now()}`,
    employeeId: emp.id,
    fromBranchId: emp.branchId,
    fromBranchName: emp.branchName,
    toBranchId: targetBranch.id,
    toBranchName: targetBranch.name,
    effectiveDate: getISTTodayDateStr(),
    reason: reason.trim() || 'Branch operational transfer',
    updatedBy: actor.displayName || actor.uid,
    updatedAt: now,
  };
  saveExtendedProfile({
    ...emp.extended,
    employeeId: emp.id,
    transferHistory: [transferEntry, ...history],
    updatedBy: actor.displayName || actor.uid,
    updatedAt: now,
  });

  appendEmployeeLifecycleAudit(
    actor,
    emp.id,
    'DIRECTORY',
    'BRANCH_TRANSFER',
    `Transferred ${emp.name} from ${emp.branchName} to ${targetBranch.name}`
  );
  notifyEmployeeSubscribers();
  return getEmployeeByIdUnified(employeeId, actor.customClaims?.role);
}

export function updateEmployeeDesignation(
  employeeId: string,
  newDesignation: string,
  newDepartment: string | undefined,
  remarks: string,
  actor: AuthUser
): UnifiedEmployeeRecord | null {
  const emp = getEmployeeByIdUnified(employeeId, actor.customClaims?.role);
  if (!emp) throw new Error(`Employee [${employeeId}] not found.`);

  const previousDesignation = emp.designation;
  const updated = updateEmployeeExtendedProfile(
    employeeId,
    {
      designation: newDesignation.trim(),
      department: newDepartment?.trim() || emp.department,
    },
    actor
  );

  addPromotionRecord(
    {
      employeeId: emp.id,
      employeeName: emp.name,
      previousDesignation,
      newDesignation: newDesignation.trim(),
      effectiveDate: getISTTodayDateStr(),
      remarks: remarks.trim() || 'Designation updated by HR',
    },
    actor
  );
  return updated;
}

// ── Section 10: Centralized Private Employee Documents Repository ──
export function listEmployeeDocuments(
  actorRole?: UserRole | string | null,
  employeeId?: string
): EmployeeDocumentItem[] {
  const canViewAdmins = canActorViewAdminProfiles(actorRole);
  const adminIds = collectKnownAdminIds();
  return readJson<EmployeeDocumentItem[]>(HR_EMP_KEYS.DOCUMENTS, []).filter((d) => {
    if (!canViewAdmins && adminIds.has(d.employeeId.toLowerCase())) return false;
    if (employeeId && employeeId !== 'all' && d.employeeId.toLowerCase() !== employeeId.toLowerCase()) {
      return false;
    }
    return true;
  });
}

export function uploadEmployeeDocument(
  input: {
    employeeId: string;
    category: EmployeeDocumentCategory;
    title: string;
    fileName: string;
    mimeType: string;
    fileSizeBytes: number;
    privateRef: string;
    expiryDate?: string;
    remarks?: string;
  },
  actor: AuthUser
): EmployeeDocumentItem {
  if (/^https?:\/\/[^/]*supabase\.co\/storage\/v1\/object\/public\//i.test(input.privateRef)) {
    throw new Error('400 Bad Request: Employee identity documents must not use public URLs.');
  }
  const emp = getEmployeeByIdUnified(input.employeeId, actor.customClaims?.role);
  const now = new Date().toISOString();
  const doc: EmployeeDocumentItem = {
    id: `EDOC-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    employeeId: emp?.id || input.employeeId,
    employeeName: emp?.name || input.employeeId,
    branchId: emp?.branchId || 'BR-01',
    category: input.category,
    title: input.title.trim() || input.fileName,
    fileName: input.fileName,
    mimeType: input.mimeType || 'application/pdf',
    fileSizeBytes: input.fileSizeBytes || 0,
    privateRef: input.privateRef,
    expiryDate: input.expiryDate,
    status: 'pending',
    remarks: input.remarks,
    uploadedBy: actor.displayName || actor.email || 'HR',
    uploadedAt: now,
    history: [
      {
        id: `DH-${Date.now()}`,
        action: 'UPLOADED',
        actorName: actor.displayName || actor.email || 'HR',
        actorRole: actor.customClaims?.role || 'hr_payroll_manager',
        timestamp: now,
        remarks: input.remarks || `${input.category} uploaded to private repository`,
      },
    ],
  };

  const all = readJson<EmployeeDocumentItem[]>(HR_EMP_KEYS.DOCUMENTS, []);
  writeJson(HR_EMP_KEYS.DOCUMENTS, [doc, ...all]);
  void upsertCloudCollectionDoc('hr_employee_documents', doc.id, doc);

  if (emp) {
    saveExtendedProfile({
      ...emp.extended,
      employeeId: emp.id,
      onboardingProgress: {
        accountCreated: emp.extended.onboardingProgress?.accountCreated ?? true,
        branchRoleAssigned: emp.extended.onboardingProgress?.branchRoleAssigned ?? true,
        shiftConfigured: emp.extended.onboardingProgress?.shiftConfigured ?? true,
        salaryConfigured: emp.extended.onboardingProgress?.salaryConfigured ?? false,
        kycVerified: emp.extended.onboardingProgress?.kycVerified ?? false,
        ...emp.extended.onboardingProgress,
        documentsUploaded: true,
      },
    });
  }

  appendEmployeeLifecycleAudit(actor, doc.employeeId, 'KYC_DOCUMENTS', 'UPLOAD_DOCUMENT', `Uploaded ${doc.category}: ${doc.title}`);
  notifyEmployeeSubscribers();
  return doc;
}

export function reviewEmployeeDocument(
  docId: string,
  decision: 'verified' | 'rejected' | 'correction_requested',
  remarks: string,
  actor: AuthUser
): EmployeeDocumentItem {
  const all = readJson<EmployeeDocumentItem[]>(HR_EMP_KEYS.DOCUMENTS, []);
  const target = all.find((d) => d.id === docId);
  if (!target) throw new Error('Document not found.');

  const now = new Date().toISOString();
  const actionMap = {
    verified: 'VERIFIED',
    rejected: 'REJECTED',
    correction_requested: 'CORRECTION_REQUESTED',
  } as const;

  const updated: EmployeeDocumentItem = {
    ...target,
    status: decision,
    remarks: remarks.trim() || target.remarks,
    verifiedBy: actor.displayName || actor.email || 'HR',
    verifiedAt: now,
    history: [
      {
        id: `DH-${Date.now()}`,
        action: actionMap[decision],
        actorName: actor.displayName || actor.email || 'HR',
        actorRole: actor.customClaims?.role || 'hr_payroll_manager',
        timestamp: now,
        remarks: remarks.trim() || `Marked ${decision}`,
      },
      ...target.history,
    ],
  };

  writeJson(
    HR_EMP_KEYS.DOCUMENTS,
    all.map((d) => (d.id === docId ? updated : d))
  );
  void upsertCloudCollectionDoc('hr_employee_documents', updated.id, updated);

  // Sync Aadhaar / PAN doc review back to Vault if applicable
  if (decision === 'verified' && (target.category === 'PAN Proof' || target.category === 'Aadhaar Proof')) {
    const existingVault = getEmployeeDocVault(target.employeeId, actor.customClaims?.role);
    if (existingVault) {
      saveEmployeeDocVault(
        target.employeeId,
        {
          ...existingVault,
          panVerified: target.category === 'PAN Proof' ? true : existingVault.panVerified,
          aadhaarVerified: target.category === 'Aadhaar Proof' ? true : existingVault.aadhaarVerified,
          bgvStatus:
            (target.category === 'PAN Proof' || existingVault.panVerified) &&
            (target.category === 'Aadhaar Proof' || existingVault.aadhaarVerified)
              ? 'verified'
              : 'in_progress',
        },
        actor
      );
    }
  }

  appendEmployeeLifecycleAudit(actor, updated.employeeId, 'KYC_DOCUMENTS', `DOC_${decision.toUpperCase()}`, `${updated.category} (${updated.title}): ${decision}`);
  notifyEmployeeSubscribers();
  return updated;
}

export function deleteEmployeeDocument(docId: string, actor: AuthUser): void {
  const all = readJson<EmployeeDocumentItem[]>(HR_EMP_KEYS.DOCUMENTS, []);
  const target = all.find((d) => d.id === docId);
  if (!target) return;
  const remaining = all.filter((d) => d.id !== docId);
  writeJson(HR_EMP_KEYS.DOCUMENTS, remaining);
  appendEmployeeLifecycleAudit(actor, target.employeeId, 'KYC_DOCUMENTS', 'DELETE_DOCUMENT', `Removed document ${target.title}`);
  notifyEmployeeSubscribers();
}

// ── Section 11: Recorded Employee Performance (Zero Fictional Auto-Scores) ──
export function getPerformanceWorkspaceData(
  actorRole?: UserRole | string | null,
  employeeId?: string
) {
  const visibleIds = new Set(getUnifiedEmployeeDirectory(actorRole).map((e) => e.id.toLowerCase()));
  const filterItem = <T extends { employeeId: string }>(arr: T[]) =>
    arr.filter(
      (i) =>
        visibleIds.has(i.employeeId.toLowerCase()) &&
        (!employeeId || employeeId === 'all' || i.employeeId.toLowerCase() === employeeId.toLowerCase())
    );

  return {
    goals: filterItem(readJson<EmployeeGoalRecord[]>(HR_EMP_KEYS.GOALS, [])),
    reviews: filterItem(readJson<EmployeePerformanceReview[]>(HR_EMP_KEYS.REVIEWS, [])),
    trainings: filterItem(readJson<EmployeeTrainingRecord[]>(HR_EMP_KEYS.TRAININGS, [])),
    promotions: filterItem(readJson<EmployeePromotionRecord[]>(HR_EMP_KEYS.PROMOTIONS, [])),
    recognitions: filterItem(readJson<EmployeeRecognitionRecord[]>(HR_EMP_KEYS.RECOGNITIONS, [])),
    salaryRevisions: filterItem(getSalaryRevisions()),
  };
}

export function addEmployeeGoal(
  input: Omit<EmployeeGoalRecord, 'id' | 'recordedBy' | 'updatedAt'>,
  actor: AuthUser
): EmployeeGoalRecord {
  const item: EmployeeGoalRecord = {
    ...input,
    id: `GOAL-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
    recordedBy: actor.displayName || actor.uid,
    updatedAt: new Date().toISOString(),
  };
  const all = readJson<EmployeeGoalRecord[]>(HR_EMP_KEYS.GOALS, []);
  writeJson(HR_EMP_KEYS.GOALS, [item, ...all]);
  void upsertCloudCollectionDoc('hr_employee_goals', item.id, item);
  appendEmployeeLifecycleAudit(actor, item.employeeId, 'PERFORMANCE', 'CREATE_GOAL', `Assigned goal: ${item.title}`);
  notifyEmployeeSubscribers();
  return item;
}

export function updateEmployeeGoalStatus(
  goalId: string,
  status: EmployeeGoalRecord['status'],
  achievedValue: string,
  actor: AuthUser
): void {
  const all = readJson<EmployeeGoalRecord[]>(HR_EMP_KEYS.GOALS, []);
  writeJson(
    HR_EMP_KEYS.GOALS,
    all.map((g) => (g.id === goalId ? { ...g, status, achievedValue, updatedAt: new Date().toISOString() } : g))
  );
  const found = all.find((g) => g.id === goalId);
  if (found) {
    void upsertCloudCollectionDoc('hr_employee_goals', goalId, { ...found, status, achievedValue });
    appendEmployeeLifecycleAudit(actor, found.employeeId, 'PERFORMANCE', 'UPDATE_GOAL', `Goal ${found.title} marked ${status}`);
  }
  notifyEmployeeSubscribers();
}

export function addPerformanceReview(
  input: Omit<EmployeePerformanceReview, 'id' | 'reviewerName' | 'reviewerRole' | 'reviewedAt'>,
  actor: AuthUser
): EmployeePerformanceReview {
  if (input.rating < 1 || input.rating > 5) throw new Error('Rating must be between 1 and 5.');
  const item: EmployeePerformanceReview = {
    ...input,
    id: `REV-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
    reviewerName: actor.displayName || actor.email || 'Reviewer',
    reviewerRole: actor.customClaims?.role || 'hr_payroll_manager',
    reviewedAt: new Date().toISOString(),
  };
  const all = readJson<EmployeePerformanceReview[]>(HR_EMP_KEYS.REVIEWS, []);
  writeJson(HR_EMP_KEYS.REVIEWS, [item, ...all]);
  void upsertCloudCollectionDoc('hr_employee_reviews', item.id, item);
  appendEmployeeLifecycleAudit(actor, item.employeeId, 'PERFORMANCE', 'PERFORMANCE_REVIEW', `Recorded review (${item.reviewPeriod}) rating ${item.rating}/5`);
  notifyEmployeeSubscribers();
  return item;
}

export function addTrainingRecord(
  input: Omit<EmployeeTrainingRecord, 'id' | 'recordedBy'>,
  actor: AuthUser
): EmployeeTrainingRecord {
  const item: EmployeeTrainingRecord = {
    ...input,
    id: `TRN-${Date.now()}`,
    recordedBy: actor.displayName || actor.uid,
  };
  const all = readJson<EmployeeTrainingRecord[]>(HR_EMP_KEYS.TRAININGS, []);
  writeJson(HR_EMP_KEYS.TRAININGS, [item, ...all]);
  void upsertCloudCollectionDoc('hr_employee_trainings', item.id, item);
  appendEmployeeLifecycleAudit(actor, item.employeeId, 'PERFORMANCE', 'TRAINING_RECORDED', `Training logged: ${item.programName}`);
  notifyEmployeeSubscribers();
  return item;
}

export function addPromotionRecord(
  input: Omit<EmployeePromotionRecord, 'id' | 'approvedBy' | 'createdAt'>,
  actor: AuthUser
): EmployeePromotionRecord {
  const item: EmployeePromotionRecord = {
    ...input,
    id: `PRM-${Date.now()}`,
    approvedBy: actor.displayName || actor.uid,
    createdAt: new Date().toISOString(),
  };
  const all = readJson<EmployeePromotionRecord[]>(HR_EMP_KEYS.PROMOTIONS, []);
  writeJson(HR_EMP_KEYS.PROMOTIONS, [item, ...all]);
  void upsertCloudCollectionDoc('hr_employee_promotions', item.id, item);
  appendEmployeeLifecycleAudit(actor, item.employeeId, 'PERFORMANCE', 'PROMOTION', `Promoted from ${item.previousDesignation} to ${item.newDesignation}`);
  notifyEmployeeSubscribers();
  return item;
}

export function addRecognitionRecord(
  input: Omit<EmployeeRecognitionRecord, 'id' | 'awardedBy'>,
  actor: AuthUser
): EmployeeRecognitionRecord {
  const item: EmployeeRecognitionRecord = {
    ...input,
    id: `REC-${Date.now()}`,
    awardedBy: actor.displayName || actor.uid,
  };
  const all = readJson<EmployeeRecognitionRecord[]>(HR_EMP_KEYS.RECOGNITIONS, []);
  writeJson(HR_EMP_KEYS.RECOGNITIONS, [item, ...all]);
  void upsertCloudCollectionDoc('hr_employee_recognitions', item.id, item);
  appendEmployeeLifecycleAudit(actor, item.employeeId, 'PERFORMANCE', 'RECOGNITION', `Awarded recognition: ${item.title}`);
  notifyEmployeeSubscribers();
  return item;
}

export function deletePerformanceEntry(
  kind: 'GOAL' | 'REVIEW' | 'TRAINING' | 'PROMOTION' | 'RECOGNITION',
  id: string,
  actor: AuthUser
): void {
  const keyMap = {
    GOAL: HR_EMP_KEYS.GOALS,
    REVIEW: HR_EMP_KEYS.REVIEWS,
    TRAINING: HR_EMP_KEYS.TRAININGS,
    PROMOTION: HR_EMP_KEYS.PROMOTIONS,
    RECOGNITION: HR_EMP_KEYS.RECOGNITIONS,
  } as const;
  const key = keyMap[kind];
  const existing = readJson<Array<{ id: string; employeeId?: string }>>(key, []);
  const target = existing.find((item) => item.id === id);
  writeJson(
    key,
    existing.filter((item) => item.id !== id)
  );
  if (target?.employeeId) {
    appendEmployeeLifecycleAudit(actor, target.employeeId, 'PERFORMANCE', `DELETE_${kind}`, `Deleted ${kind} record ${id}`);
  }
  notifyEmployeeSubscribers();
}

// ── Section 12: Complete 17-Step Exit & Offboarding Workflow ──
const EXIT_STEP_BLUEPRINT: Array<{ stepNumber: number; key: string; label: string }> = [
  { stepNumber: 1, key: 'initiate_request', label: '1. Initiate Exit Request' },
  { stepNumber: 2, key: 'record_reason', label: '2. Record Exit Reason' },
  { stepNumber: 3, key: 'hr_review', label: '3. HR Review' },
  { stepNumber: 4, key: 'manager_approval', label: '4. Reporting Manager Approval' },
  { stepNumber: 5, key: 'notice_period', label: '5. Notice Period Calculation' },
  { stepNumber: 6, key: 'confirm_lwd', label: '6. Confirm Last Working Date' },
  { stepNumber: 7, key: 'work_handover', label: '7. Work Handover' },
  { stepNumber: 8, key: 'asset_return', label: '8. Company Asset Return' },
  { stepNumber: 9, key: 'dept_clearance', label: '9. Department Clearance' },
  { stepNumber: 10, key: 'leave_att_review', label: '10. Pending Leave & Attendance Review' },
  { stepNumber: 11, key: 'fnf_calc', label: '11. Full & Final Settlement Calculation' },
  { stepNumber: 12, key: 'finance_approval', label: '12. Authorized Finance Approval' },
  { stepNumber: 13, key: 'exit_interview', label: '13. Exit Interview' },
  { stepNumber: 14, key: 'relieving_letter', label: '14. Relieving Letter' },
  { stepNumber: 15, key: 'experience_cert', label: '15. Experience Certificate' },
  { stepNumber: 16, key: 'account_deactivation', label: '16. Employee Account Deactivation' },
  { stepNumber: 17, key: 'exit_completed', label: '17. Exit Process Completion' },
];

function computeExitStatus(rec: ExitWorkflowRecord): ExitWorkflowStatus {
  if (rec.status === 'Cancelled') return 'Cancelled';
  if (rec.accountDeactivated && rec.steps.every((s) => s.completed)) return 'Exit Completed';
  if (rec.fnfSettlementId && rec.financeApproved) return 'Settlement Pending';
  if (rec.departmentClearances.hr && rec.departmentClearances.operations && rec.departmentClearances.itSecurity && rec.departmentClearances.financeAccounts && rec.assets.every((a) => a.returned)) {
    return 'Settlement Pending';
  }
  if (rec.managerApproved) {
    return rec.handoverCompleted ? 'Clearance Pending' : 'Notice Period';
  }
  const hrStep = rec.steps.find((s) => s.key === 'hr_review');
  if (hrStep?.completed) return 'Under HR Review';
  return 'Exit Requested';
}

export function listExitWorkflows(
  actorRole?: UserRole | string | null,
  filters?: { branchId?: string | null; status?: string }
): ExitWorkflowRecord[] {
  const canViewAdmins = canActorViewAdminProfiles(actorRole);
  const adminIds = collectKnownAdminIds();
  const branches = getStoredBranches();

  return readJson<ExitWorkflowRecord[]>(HR_EMP_KEYS.EXIT_WORKFLOWS, []).filter((x) => {
    if (!canViewAdmins && adminIds.has(x.employeeId.toLowerCase())) return false;
    if (filters?.branchId && filters.branchId !== 'all') {
      const targetBranch = branches.find((b) => matchBranchId(filters.branchId, b.id));
      const matched =
        matchBranchId(x.branchId, filters.branchId) ||
        matchBranchId(x.branchName, filters.branchId) ||
        (targetBranch && matchBranchId(x.branchId, targetBranch.id));
      if (!matched) return false;
    }
    if (filters?.status && filters.status !== 'all' && x.status !== filters.status) return false;
    return true;
  });
}

export function initiateExitWorkflow(
  input: {
    employeeId: string;
    exitType: ExitType;
    reason: string;
    noticePeriodDays?: number;
    requestedLastWorkingDate?: string;
    assets?: string[];
  },
  actor: AuthUser
): ExitWorkflowRecord {
  const emp = getEmployeeByIdUnified(input.employeeId, actor.customClaims?.role);
  if (!emp) throw new Error(`Employee [${input.employeeId}] not found.`);
  if (!input.reason.trim()) throw new Error('Exit reason is mandatory.');

  const existing = listExitWorkflows('admin').find(
    (x) =>
      x.employeeId.toLowerCase() === emp.id.toLowerCase() &&
      x.status !== 'Exit Completed' &&
      x.status !== 'Cancelled'
  );
  if (existing) throw new Error(`An active exit process (${existing.id}) already exists for ${emp.name}.`);

  const today = getISTTodayDateStr();
  const noticeDays = Number(input.noticePeriodDays ?? (input.exitType === 'Termination' ? 0 : 30));
  const lwd =
    input.requestedLastWorkingDate ||
    new Date(Date.parse(`${today}T00:00:00Z`) + noticeDays * 86400000).toISOString().slice(0, 10);
  const now = new Date().toISOString();
  const actorLabel = actor.displayName || actor.email || 'HR';

  const steps: ExitStepState[] = EXIT_STEP_BLUEPRINT.map((s) => ({
    ...s,
    completed: s.stepNumber <= 2,
    completedBy: s.stepNumber <= 2 ? actorLabel : undefined,
    completedAt: s.stepNumber <= 2 ? now : undefined,
  }));

  const assetItems: ExitAssetReturnItem[] = (input.assets && input.assets.length > 0
    ? input.assets
    : ['Company ID Card', 'Branch Keys / Tablet / Mobile', 'Cash & Receipt Registers']
  ).map((assetName) => ({ assetName, returned: false }));

  // CRITICAL: Do NOT deactivate employee immediately on resignation / exit initiation!
  const record: ExitWorkflowRecord = {
    id: `EXIT-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
    employeeId: emp.id,
    employeeName: emp.name,
    branchId: emp.branchId,
    branchName: emp.branchName,
    department: emp.department,
    designation: emp.designation,
    role: emp.role,
    exitType: input.exitType,
    reason: input.reason.trim(),
    requestedDate: today,
    noticePeriodDays: noticeDays,
    approvedLastWorkingDate: lwd,
    status: 'Exit Requested',
    managerApproved: false,
    handoverCompleted: false,
    assets: assetItems,
    departmentClearances: {
      operations: false,
      itSecurity: false,
      financeAccounts: false,
      hr: false,
    },
    pendingLeaveReviewed: false,
    financeApproved: false,
    accountDeactivated: false,
    steps,
    createdBy: actorLabel,
    createdAt: now,
    updatedAt: now,
  };

  const all = readJson<ExitWorkflowRecord[]>(HR_EMP_KEYS.EXIT_WORKFLOWS, []);
  writeJson(HR_EMP_KEYS.EXIT_WORKFLOWS, [record, ...all]);
  void upsertCloudCollectionDoc('hr_exit_workflows', record.id, record);

  appendEmployeeLifecycleAudit(
    actor,
    emp.id,
    'EXIT',
    'INITIATE_EXIT',
    `Initiated ${input.exitType} for ${emp.name} (${emp.id}); LWD set to ${lwd}. Account remains active until cleared.`
  );
  notifyEmployeeSubscribers();
  return record;
}

export function advanceExitWorkflowStep(
  exitId: string,
  action:
    | { type: 'HR_REVIEW'; remarks?: string }
    | { type: 'MANAGER_APPROVAL'; approvedLastWorkingDate?: string; noticePeriodDays?: number; remarks?: string }
    | { type: 'WORK_HANDOVER'; workHandoverTo: string; remarks?: string }
    | { type: 'TOGGLE_ASSET'; assetIndex: number; returned: boolean }
    | { type: 'DEPT_CLEARANCE'; department: 'operations' | 'itSecurity' | 'financeAccounts' | 'hr'; cleared: boolean }
    | { type: 'REVIEW_LEAVE_ATTENDANCE'; leaveAdjustmentSummary: string }
    | { type: 'CALCULATE_FNF'; leaveEncashmentDays?: number; noticeRecoveryAmount?: number; assetDeductionAmount?: number }
    | { type: 'FINANCE_APPROVAL'; remarks?: string }
    | { type: 'EXIT_INTERVIEW'; notes: string }
    | { type: 'ISSUE_LETTERS' }
    | { type: 'DEACTIVATE_ACCOUNT'; todayDate?: string }
    | { type: 'CANCEL_EXIT'; reason: string },
  actor: AuthUser
): ExitWorkflowRecord {
  const all = readJson<ExitWorkflowRecord[]>(HR_EMP_KEYS.EXIT_WORKFLOWS, []);
  const rec = all.find((x) => x.id === exitId);
  if (!rec) throw new Error('Exit record not found.');

  const now = new Date().toISOString();
  const actorLabel = actor.displayName || actor.email || 'HR';
  let next: ExitWorkflowRecord = {
    ...rec,
    steps: rec.steps.map((s) => ({ ...s })),
    assets: rec.assets.map((a) => ({ ...a })),
    departmentClearances: { ...rec.departmentClearances },
    updatedAt: now,
  };

  const markStep = (key: string, remarks?: string) => {
    const target = next.steps.find((s) => s.key === key);
    if (target) {
      target.completed = true;
      target.completedBy = actorLabel;
      target.completedAt = now;
      if (remarks) target.remarks = remarks;
    }
  };

  switch (action.type) {
    case 'HR_REVIEW': {
      markStep('hr_review', action.remarks);
      next.status = computeExitStatus(next);
      break;
    }
    case 'MANAGER_APPROVAL': {
      next.managerApproved = true;
      next.managerApprovedBy = actorLabel;
      next.managerApprovedAt = now;
      if (action.noticePeriodDays !== undefined) next.noticePeriodDays = action.noticePeriodDays;
      if (action.approvedLastWorkingDate) next.approvedLastWorkingDate = action.approvedLastWorkingDate;
      markStep('manager_approval', action.remarks);
      markStep('notice_period', `${next.noticePeriodDays} days`);
      markStep('confirm_lwd', next.approvedLastWorkingDate);
      next.status = 'Notice Period';
      // Update extended employmentStatus to notice_period (account stays ACTIVE!)
      const emp = getEmployeeByIdUnified(next.employeeId, 'admin');
      if (emp) {
        saveExtendedProfile({ ...emp.extended, employeeId: emp.id, employmentStatus: 'notice_period' });
      }
      break;
    }
    case 'WORK_HANDOVER': {
      next.workHandoverTo = action.workHandoverTo;
      next.handoverCompleted = true;
      markStep('work_handover', `Handover to ${action.workHandoverTo}`);
      next.status = computeExitStatus(next);
      break;
    }
    case 'TOGGLE_ASSET': {
      if (next.assets[action.assetIndex]) {
        next.assets[action.assetIndex].returned = action.returned;
        next.assets[action.assetIndex].verifiedBy = actorLabel;
        next.assets[action.assetIndex].verifiedAt = now;
      }
      if (next.assets.every((a) => a.returned)) {
        markStep('asset_return', 'All company assets returned');
      }
      next.status = computeExitStatus(next);
      break;
    }
    case 'DEPT_CLEARANCE': {
      next.departmentClearances[action.department] = action.cleared;
      const dc = next.departmentClearances;
      if (dc.operations && dc.itSecurity && dc.financeAccounts && dc.hr) {
        markStep('dept_clearance', 'Operations, IT, Finance & HR cleared');
      }
      next.status = computeExitStatus(next);
      break;
    }
    case 'REVIEW_LEAVE_ATTENDANCE': {
      next.pendingLeaveReviewed = true;
      next.leaveAdjustmentSummary = action.leaveAdjustmentSummary;
      markStep('leave_att_review', action.leaveAdjustmentSummary);
      next.status = computeExitStatus(next);
      break;
    }
    case 'CALCULATE_FNF': {
      const emp = getEmployeeByIdUnified(next.employeeId, 'admin');
      const existingFnF = getFnFSettlements('admin').find((f) => f.employeeId === next.employeeId);
      let fnfId = existingFnF?.id;
      if (!fnfId) {
        const baseMonthly = emp?.activeSalary?.baseMonthly || 25000;
        const dailyRate = Math.round(baseMonthly / 30);
        const fnf = createFnFSettlement(
          {
            employeeId: next.employeeId,
            employeeName: next.employeeName,
            lastWorkingDay: next.approvedLastWorkingDate,
            resignationDate: next.requestedDate,
            gratuityAmount: 0,
            leaveEncashmentAmount: (action.leaveEncashmentDays ?? 3) * dailyRate,
            noticePeriodRecovery: (action.noticeRecoveryAmount ?? 0) + (action.assetDeductionAmount ?? 0),
            unpaidSalary: Math.round((baseMonthly * 22) / 30),
          },
          actor
        );
        fnfId = fnf.id;
      }
      next.fnfSettlementId = fnfId;
      markStep('fnf_calc', `FnF Settlement ${fnfId}`);
      next.status = 'Settlement Pending';
      break;
    }
    case 'FINANCE_APPROVAL': {
      next.financeApproved = true;
      next.financeApprovedBy = actorLabel;
      markStep('finance_approval', action.remarks || 'Approved by Authorized Finance');
      next.status = 'Settlement Pending';
      break;
    }
    case 'EXIT_INTERVIEW': {
      next.exitInterviewNotes = action.notes;
      markStep('exit_interview', action.notes);
      break;
    }
    case 'ISSUE_LETTERS': {
      const suffix = `${new Date().getFullYear()}-${next.employeeId}`;
      next.relievingLetterRef = `GLF/REL/${suffix}`;
      next.experienceCertRef = `GLF/EXP/${suffix}`;
      markStep('relieving_letter', next.relievingLetterRef);
      markStep('experience_cert', next.experienceCertRef);
      break;
    }
    case 'DEACTIVATE_ACCOUNT': {
      const today = action.todayDate || getISTTodayDateStr();
      const dc = next.departmentClearances;
      if (
        !next.managerApproved ||
        !next.handoverCompleted ||
        !dc.operations ||
        !dc.itSecurity ||
        !dc.financeAccounts ||
        !dc.hr ||
        !next.financeApproved
      ) {
        throw new Error(
          'Cannot deactivate employee account before Reporting Manager approval, handover, full department clearance, and Finance approval.'
        );
      }
      if (today < next.approvedLastWorkingDate) {
        throw new Error(
          `Deactivation is blocked until the approved Last Working Date (${next.approvedLastWorkingDate}).`
        );
      }
      next.accountDeactivated = true;
      next.accountDeactivatedAt = now;
      next.accountDeactivatedBy = actorLabel;
      markStep('account_deactivation', `Deactivated after LWD ${next.approvedLastWorkingDate}`);
      markStep('exit_completed', 'Full exit workflow completed; history preserved');
      next.status = 'Exit Completed';

      // Mark relieved without deleting history, attendance, payroll, or audit logs
      const master = readJson<PDFEmployee[]>(MASTER_EMPLOYEES_KEY, []);
      writeJson(
        MASTER_EMPLOYEES_KEY,
        master.map((m) =>
          m.id.toLowerCase() === next.employeeId.toLowerCase()
            ? { ...m, status: 'RELIEVED (INACTIVE)' as const, updatedAt: now }
            : m
        )
      );
      const staff = getStoredStaffProfiles();
      writeJson(
        STAFF_PROFILES_KEY,
        staff.map((s) =>
          s.employeeId.toLowerCase() === next.employeeId.toLowerCase()
            ? { ...s, status: 'inactive' as const, updatedAt: now }
            : s
        )
      );
      const emp = getEmployeeByIdUnified(next.employeeId, 'admin');
      if (emp) {
        saveExtendedProfile({ ...emp.extended, employeeId: emp.id, employmentStatus: 'relieved' });
      }
      executeAtomicRelievingDeactivation({
        employeeId: next.employeeId,
        employeeName: next.employeeName,
        resignationReference: next.id,
        relievingRef: next.relievingLetterRef,
        effectiveRelievingDate: next.approvedLastWorkingDate || today,
        previousRoles: emp?.role ? [String(emp.role)] : undefined,
        revokedBranchId: emp?.branchId || null,
        replacementEmployeeId: next.workHandoverTo,
        authorizedBy: actor.uid || actorLabel,
      });
      break;
    }
    case 'CANCEL_EXIT': {
      next.status = 'Cancelled';
      const emp = getEmployeeByIdUnified(next.employeeId, 'admin');
      if (emp) {
        saveExtendedProfile({ ...emp.extended, employeeId: emp.id, employmentStatus: 'active' });
      }
      appendEmployeeLifecycleAudit(actor, next.employeeId, 'EXIT', 'CANCEL_EXIT', action.reason);
      break;
    }
  }

  writeJson(
    HR_EMP_KEYS.EXIT_WORKFLOWS,
    all.map((x) => (x.id === exitId ? next : x))
  );
  void upsertCloudCollectionDoc('hr_exit_workflows', next.id, next);
  appendEmployeeLifecycleAudit(actor, next.employeeId, 'EXIT', action.type, `Exit ${next.id}: ${action.type} -> ${next.status}`);
  notifyEmployeeSubscribers();
  return next;
}

// ── Section 13: Centralized 22 Employee & Attendance Reports Generator ──
export type EmployeeReportKind =
  | 'employee_master'
  | 'employee_directory'
  | 'branch_wise'
  | 'department_wise'
  | 'active_employees'
  | 'inactive_employees'
  | 'new_joinings'
  | 'employee_kyc'
  | 'daily_attendance'
  | 'monthly_attendance'
  | 'individual_attendance'
  | 'late_entry'
  | 'early_exit'
  | 'absentee'
  | 'overtime'
  | 'leave_balance'
  | 'leave_history'
  | 'performance'
  | 'resignation'
  | 'notice_period'
  | 'completed_exit'
  | 'turnover';

export const ALL_EMPLOYEE_REPORT_CATALOG: Array<{
  id: EmployeeReportKind;
  category: 'Workforce' | 'Attendance' | 'Leave' | 'Performance' | 'Exit & Turnover';
  title: string;
  description: string;
}> = [
  { id: 'employee_master', category: 'Workforce', title: '1. Employee Master Report', description: 'Complete master records, joining dates, roles & compensation tier.' },
  { id: 'employee_directory', category: 'Workforce', title: '2. Employee Directory Report', description: 'Contact details, branch, department, designation & reporting lines.' },
  { id: 'branch_wise', category: 'Workforce', title: '3. Branch-wise Employee Report', description: 'Headcount, active & present metrics grouped by branch.' },
  { id: 'department_wise', category: 'Workforce', title: '4. Department-wise Employee Report', description: 'Department headcount and operational distribution.' },
  { id: 'active_employees', category: 'Workforce', title: '5. Active Employee Report', description: 'All currently active and probationary employees.' },
  { id: 'inactive_employees', category: 'Workforce', title: '6. Inactive Employee Report', description: 'Suspended, pending activation, and relieved employees.' },
  { id: 'new_joinings', category: 'Workforce', title: '7. New Joining Report', description: 'Recent joiners ordered by joining date.' },
  { id: 'employee_kyc', category: 'Workforce', title: '8. Employee KYC Report', description: 'Aadhaar, PAN, Bank & BGV verification status (masked by role).' },
  { id: 'daily_attendance', category: 'Attendance', title: '9. Daily Attendance Report', description: 'Actual check-in/out, breaks & working hours for selected dates.' },
  { id: 'monthly_attendance', category: 'Attendance', title: '10. Monthly Attendance Report', description: 'Monthly P/A/L/HD/WO/H summary with payable days.' },
  { id: 'individual_attendance', category: 'Attendance', title: '11. Individual Attendance Report', description: 'Single-employee chronological attendance & work hours log.' },
  { id: 'late_entry', category: 'Attendance', title: '12. Late Entry Report', description: 'Late arrival minutes against assigned shift grace periods.' },
  { id: 'early_exit', category: 'Attendance', title: '13. Early Exit Report', description: 'Early departures logged against scheduled shift end time.' },
  { id: 'absentee', category: 'Attendance', title: '14. Absentee Report', description: 'Unexcused absences after shift cutoff thresholds.' },
  { id: 'overtime', category: 'Attendance', title: '15. Overtime Report', description: 'Overtime minutes & HR approval status for payroll sync.' },
  { id: 'leave_balance', category: 'Leave', title: '16. Leave Balance Report', description: 'Available, used & remaining CL/SL quotas across staff.' },
  { id: 'leave_history', category: 'Leave', title: '17. Leave History Report', description: 'Leave & OD applications, approvals & remarks history.' },
  { id: 'performance', category: 'Performance', title: '18. Employee Performance Report', description: 'Recorded monthly ratings, feedback & review summaries.' },
  { id: 'resignation', category: 'Exit & Turnover', title: '19. Resignation Report', description: 'All submitted resignations and multi-stage exit requests.' },
  { id: 'notice_period', category: 'Exit & Turnover', title: '20. Notice Period Report', description: 'Employees currently serving notice with approved LWD.' },
  { id: 'completed_exit', category: 'Exit & Turnover', title: '21. Completed Exit Report', description: 'Completed offboardings with relieving references & FnF status.' },
  { id: 'turnover', category: 'Exit & Turnover', title: '22. Employee Turnover Report', description: 'Branch-wise joinings, exits & attrition percentages.' },
];

export function buildEmployeeReportPayload(
  reportId: EmployeeReportKind,
  actorRole: UserRole | string | null | undefined,
  options: {
    branchId?: string | null;
    dateFrom?: string;
    dateTo?: string;
    period?: string;
    employeeId?: string;
    actorBranchId?: string | null;
  }
): AttendanceExportPayload {
  const branchFilter = options.branchId || 'all';
  const today = getISTTodayDateStr();
  const dateFrom = options.dateFrom || today;
  const dateTo = options.dateTo || today;
  const period = options.period || today.slice(0, 7);
  const employees = getUnifiedEmployeeDirectory(actorRole, {
    branchId: branchFilter,
    actorBranchId: options.actorBranchId,
  });
  const canSeePII = canRoleViewSensitivePII(actorRole);
  const branches = getStoredBranches();
  const branchLabel =
    branchFilter === 'all'
      ? 'All Branches'
      : branches.find((b) => matchBranchId(b.id, branchFilter))?.name || branchFilter;
  const meta = ALL_EMPLOYEE_REPORT_CATALOG.find((r) => r.id === reportId);
  const title = meta?.title || 'Employee Report';

  const fileName = `GLF_${reportId}_${branchFilter}_${today}`;

  switch (reportId) {
    case 'employee_master':
    case 'employee_directory':
    case 'active_employees':
    case 'inactive_employees':
    case 'new_joinings': {
      const subset =
        reportId === 'active_employees'
          ? employees.filter((e) => e.employmentStatus === 'active' || e.employmentStatus === 'probation')
          : reportId === 'inactive_employees'
          ? employees.filter((e) => e.employmentStatus === 'inactive' || e.employmentStatus === 'relieved' || e.employmentStatus === 'pending_activation')
          : reportId === 'new_joinings'
          ? [...employees].sort((a, b) => b.joiningDate.localeCompare(a.joiningDate))
          : employees;
      return {
        fileName,
        title,
        subtitle: `Branch Scope: ${branchLabel} • Records: ${subset.length}`,
        headers: ['Employee ID', 'Name', 'Designation', 'Department', 'Branch', 'Reporting Manager', 'Mobile', 'Email', 'Joining Date', 'Status'],
        rows: subset.map((e) => [
          e.id,
          e.name,
          e.designation,
          e.department,
          e.branchName,
          e.reportingManager,
          e.mobile || '—',
          e.email || '—',
          e.joiningDate,
          e.employmentStatus.toUpperCase(),
        ]),
      };
    }
    case 'branch_wise': {
      const kpiData = getEmployeeManagementKPIs(actorRole, branchFilter);
      return {
        fileName,
        title,
        subtitle: `Branch Scope: ${branchLabel}`,
        headers: ['Branch Code', 'Branch Name', 'Total Employees', 'Active', 'Present Today', 'On Leave', 'Pending KYC'],
        rows: kpiData.branchStats.map((b) => [
          b.branchCode,
          b.branchName,
          b.total,
          b.active,
          b.presentToday,
          b.onLeave,
          b.pendingKyc,
        ]),
      };
    }
    case 'department_wise': {
      const kpiData = getEmployeeManagementKPIs(actorRole, branchFilter);
      return {
        fileName,
        title,
        subtitle: `Branch Scope: ${branchLabel}`,
        headers: ['Department', 'Total Employees', 'Active', 'Present Today'],
        rows: kpiData.departmentStats.map((d) => [d.department, d.total, d.active, d.presentToday]),
      };
    }
    case 'employee_kyc': {
      return {
        fileName,
        title,
        subtitle: `Branch Scope: ${branchLabel}`,
        headers: ['Employee ID', 'Name', 'Branch', 'PAN No', 'PAN Verified', 'Aadhaar No', 'Aadhaar Verified', 'BGV Status'],
        rows: employees.map((e) => [
          e.id,
          e.name,
          e.branchName,
          maskSensitiveValue(e.docVault?.panNumber, canSeePII, 4) || 'Not Submitted',
          e.docVault?.panVerified ? 'Verified' : 'Pending',
          maskSensitiveValue(e.docVault?.aadhaarNumber, canSeePII, 4) || 'Not Submitted',
          e.docVault?.aadhaarVerified ? 'Verified' : 'Pending',
          e.kycStatus.toUpperCase(),
        ]),
      };
    }
    case 'daily_attendance':
    case 'absentee':
    case 'individual_attendance': {
      const allRows = getDailyAttendanceRegister({
        dateFrom,
        dateTo,
        branchId: branchFilter,
        actorRole,
      });
      const rows = allRows.filter((r) => {
        if (reportId === 'absentee' && r.primaryStatus !== 'Absent') return false;
        if (reportId === 'individual_attendance' && options.employeeId && r.employeeId.toLowerCase() !== options.employeeId.toLowerCase()) {
          return false;
        }
        return true;
      });
      return {
        fileName,
        title,
        subtitle: `Branch: ${branchLabel} • Range: ${dateFrom} to ${dateTo}`,
        headers: ['Employee ID', 'Employee Name', 'Branch', 'Date', 'Shift', 'Check-in', 'Check-out', 'Work Mins', 'Status'],
        rows: rows.map((r) => [
          r.employeeId,
          r.employeeName,
          r.branchName,
          r.attendanceDate,
          r.assignedShiftName,
          r.actualCheckIn || '—',
          r.actualCheckOut || '—',
          r.totalWorkingMinutes,
          r.primaryStatus,
        ]),
      };
    }
    case 'monthly_attendance': {
      const matrix = buildMonthlyAttendanceMatrix(period, { branchId: branchFilter, actorRole });
      return {
        fileName,
        title,
        subtitle: `Branch: ${branchLabel} • Period: ${period}`,
        headers: ['Employee ID', 'Name', 'Department', 'Scheduled', 'Present', 'Absent', 'Paid Leave', 'Half Days', 'Payable Days', 'OT Hrs'],
        rows: matrix.rows.map((r) => [
          r.employeeId,
          r.employeeName,
          r.department,
          r.scheduledWorkingDays,
          r.presentDays,
          r.absentDays,
          r.paidLeaveDays,
          r.halfDays,
          r.payableDays,
          r.overtimeHours.toFixed(1),
        ]),
      };
    }
    case 'late_entry':
    case 'early_exit': {
      const vList = getLateEarlyViolations({ branchId: branchFilter, actorRole }).filter((v) => {
        if (v.attendanceDate < dateFrom || v.attendanceDate > dateTo) return false;
        return reportId === 'late_entry' ? v.lateMinutes > 0 : v.earlyExitMinutes > 0;
      });
      return {
        fileName,
        title,
        subtitle: `Branch: ${branchLabel} • Range: ${dateFrom} to ${dateTo}`,
        headers: ['Employee ID', 'Name', 'Date', 'Shift', 'Late Mins', 'Early Exit Mins', 'Status', 'HR Remarks'],
        rows: vList.map((v) => [
          v.employeeId,
          v.employeeName,
          v.attendanceDate,
          v.shiftTiming,
          v.lateMinutes,
          v.earlyExitMinutes,
          v.approvalStatus,
          v.hrRemarks || '—',
        ]),
      };
    }
    case 'overtime': {
      const ot = getOvertimeRecords({ branchId: branchFilter, actorRole });
      return {
        fileName,
        title,
        subtitle: `Branch: ${branchLabel}`,
        headers: ['Employee ID', 'Name', 'Date', 'OT Minutes', 'Hourly Pay Eligible', 'Status'],
        rows: ot.map((o) => [o.employeeId, o.employeeName, o.attendanceDate, o.overtimeMinutes, o.policyEligible ? 'Yes' : 'No', o.status]),
      };
    }
    case 'leave_balance': {
      const leaves = getStoredLeaveRequests();
      return {
        fileName,
        title,
        subtitle: `Branch: ${branchLabel}`,
        headers: ['Employee ID', 'Name', 'Branch', 'Total Quota', 'Used Days', 'Pending Days', 'Available Days'],
        rows: employees.map((e) => {
          const bal = getLeaveBalance(e.id);
          const pendingDays = leaves
            .filter(
              (l) =>
                (l.status === 'PENDING_BRANCH_MANAGER' || l.status === 'PENDING_ADMIN') &&
                l.employeeId.toLowerCase() === e.id.toLowerCase()
            )
            .reduce((sum, l) => sum + (l.durationDays || 1), 0);
          return [e.id, e.name, e.branchName, bal.totalAnnualLeave.total, bal.totalAnnualLeave.used, pendingDays, bal.totalAnnualLeave.remaining];
        }),
      };
    }
    case 'leave_history': {
      const visibleIds = new Set(employees.map((e) => e.id.toLowerCase()));
      const leaves = getStoredLeaveRequests().filter((l) => visibleIds.has((l.employeeId || '').toLowerCase()));
      return {
        fileName,
        title,
        subtitle: `Branch: ${branchLabel}`,
        headers: ['Request ID', 'Employee ID', 'Employee Name', 'Category', 'Leave Type', 'Dates', 'Days', 'Status'],
        rows: leaves.map((l) => [
          l.id,
          l.employeeId,
          l.employeeName,
          l.category,
          l.leaveType,
          `${l.startDate} to ${l.endDate}`,
          l.durationDays,
          l.status,
        ]),
      };
    }
    case 'performance': {
      const perf = getPerformanceWorkspaceData(actorRole);
      const visibleIds = new Set(employees.map((e) => e.id.toLowerCase()));
      const filtered = perf.reviews.filter((r) => visibleIds.has(r.employeeId.toLowerCase()));
      return {
        fileName,
        title,
        subtitle: `Branch: ${branchLabel}`,
        headers: ['Employee ID', 'Employee Name', 'Period', 'Rating (/5)', 'KPI Summary', 'Manager Feedback', 'Reviewer'],
        rows: filtered.map((r) => [
          r.employeeId,
          r.employeeName,
          r.reviewPeriod,
          r.rating,
          r.kpiScoreSummary,
          r.managerFeedback,
          r.reviewerName,
        ]),
      };
    }
    case 'resignation':
    case 'notice_period':
    case 'completed_exit': {
      const exits = listExitWorkflows(actorRole, { branchId: branchFilter });
      const filtered =
        reportId === 'notice_period'
          ? exits.filter((x) => x.status === 'Notice Period' || x.status === 'Clearance Pending')
          : reportId === 'completed_exit'
          ? exits.filter((x) => x.status === 'Exit Completed')
          : exits;
      return {
        fileName,
        title,
        subtitle: `Branch: ${branchLabel}`,
        headers: ['Exit ID', 'Employee ID', 'Name', 'Branch', 'Exit Type', 'Notice Days', 'Approved LWD', 'FnF ID', 'Status'],
        rows: filtered.map((x) => [
          x.id,
          x.employeeId,
          x.employeeName,
          x.branchName,
          x.exitType,
          x.noticePeriodDays,
          x.approvedLastWorkingDate,
          x.fnfSettlementId || 'Pending',
          x.status,
        ]),
      };
    }
    case 'turnover': {
      const allExits = listExitWorkflows(actorRole, { branchId: branchFilter });
      const relevantBranches = branches.filter((b) => branchFilter === 'all' || matchBranchId(b.id, branchFilter));
      return {
        fileName,
        title,
        subtitle: `Branch: ${branchLabel} • Period: ${period}`,
        headers: ['Branch', 'Current Headcount', 'New Joiners (Period)', 'Exited (Period)', 'Active Exit Cases', 'Turnover %'],
        rows: relevantBranches.map((b) => {
          const bEmps = employees.filter((e) => matchBranchId(e.branchId, b.id));
          const joiners = bEmps.filter((e) => (e.joiningDate || '').startsWith(period)).length;
          const bExits = allExits.filter((x) => matchBranchId(x.branchId, b.id));
          const completed = bExits.filter((x) => x.status === 'Exit Completed').length;
          const activeExits = bExits.filter((x) => x.status !== 'Exit Completed' && x.status !== 'Cancelled').length;
          const rate = bEmps.length > 0 ? ((completed / bEmps.length) * 100).toFixed(1) : '0.0';
          return [b.name, bEmps.length, joiners, completed, activeExits, `${rate}%`];
        }),
      };
    }
  }
}
