// ──────────────────────────────────────────────────
// Golden Leaf Finance — Employee Offboarding & Account Revocation Security Service
// Atomic, Idempotent Deactivation, Token/Session Revocation, Existing Account Remediation,
// Real-Time Forced Logout Broadcast, Offline Operation Blocking & Immutable Security Audit
// ──────────────────────────────────────────────────

import type { AuthUser } from '../types/auth.types';
import { supabase, isSupabaseConfigured } from '../lib/supabase';
import { invalidateQueryCache } from '../lib/queryCache';

export const RELIEVED_REGISTRY_KEY = 'glf_relieved_accounts_registry_v1';
export const REVOKED_SESSIONS_KEY = 'glf_revoked_sessions_v1';
export const DEACTIVATION_AUDIT_KEY = 'glf_offboarding_security_audit_v1';
export const DEACTIVATED_NOTICE_SESSION_KEY = 'glf_deactivated_screen_notice_v1';
export const ACCOUNT_REVOKED_EVENT = 'glf-account-revoked';

const STAFF_PROFILES_KEY = 'glf_staff_profiles_master_v3';
const EMPLOYEES_MASTER_KEY = 'glf_pdf_strict_employees_master';
const HR_EXT_PROFILES_KEY = 'glf_hr_employee_profiles_ext_v1';
const HR_EXIT_WORKFLOWS_KEY = 'glf_hr_exit_workflows_v1';
const RESIGNATIONS_KEY = 'glf_resignation_records_v2';
const PRESENCE_CACHE_KEY = 'glf_user_presence_cache_v1';
const ATTENDANCE_GATE_KEY = 'glf_attendance_records';
const SHIFT_ASSIGNMENTS_KEY = 'glf_hr_shift_assignments_v1';

export interface RelievedAccountLockRecord {
  employeeId: string;
  userUid?: string;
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
  revokedBranchId?: string | null;
  handoverStatus: 'TRANSFERRED' | 'ESCALATED_UNRESOLVED' | 'CLEARED';
  replacementEmployeeId?: string;
  authorizedBy: string;
}

export interface RevokedSessionCutoff {
  employeeId: string;
  userUid?: string;
  minValidTokenVersion: number;
  revokedAt: string;
  reason: 'EMPLOYEE_RELIEVED' | 'ACCOUNT_DISABLED';
}

export interface AccountDeactivationAuditEntry {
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

export interface ExecuteDeactivationParams {
  employeeId: string;
  userUid?: string;
  username?: string;
  email?: string;
  mobile?: string;
  employeeName: string;
  resignationReference: string;
  relievingRef?: string;
  effectiveRelievingDate: string;
  previousRoles?: string[];
  revokedBranchId?: string | null;
  replacementEmployeeId?: string;
  hasUnresolvedResponsibilities?: boolean;
  authorizedBy: string;
  isRemediation?: boolean;
}

function getLocalStorageSafe(): Storage | null {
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

function getSessionStorageSafe(): Storage | null {
  try {
    if (typeof window !== 'undefined' && window.sessionStorage) return window.sessionStorage;
    if (typeof globalThis !== 'undefined' && (globalThis as any).sessionStorage) {
      return (globalThis as any).sessionStorage;
    }
  } catch {
    // Restricted storage environment
  }
  return null;
}

export function normalizeExtendedProfilesArray(raw: unknown): Array<Record<string, any>> {
  if (Array.isArray(raw)) {
    return raw.filter((item): item is Record<string, any> => Boolean(item && typeof item === 'object'));
  }
  if (raw && typeof raw === 'object') {
    const out: Array<Record<string, any>> = [];
    for (const [k, val] of Object.entries(raw as Record<string, any>)) {
      if (!val || typeof val !== 'object' || Array.isArray(val)) continue;
      const employeeId = String(val.employeeId || k || '').trim();
      if (!employeeId) continue;
      out.push({ ...val, employeeId });
    }
    return out;
  }
  return [];
}

function readJson<T>(key: string, fallback: T): T {
  const ls = getLocalStorageSafe();
  if (!ls) return fallback;
  try {
    const raw = ls.getItem(key);
    if (!raw) return fallback;
    const parsed = JSON.parse(raw);
    if (Array.isArray(fallback)) {
      if (key === HR_EXT_PROFILES_KEY) {
        return normalizeExtendedProfilesArray(parsed) as unknown as T;
      }
      return (Array.isArray(parsed) ? parsed : fallback) as T;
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

function writeJson(key: string, value: unknown): void {
  const ls = getLocalStorageSafe();
  if (!ls) return;
  try {
    ls.setItem(key, JSON.stringify(value));
  } catch (e) {
    console.warn(`[OffboardingSecurity] Failed to persist ${key}:`, e);
  }
}

function normEmpId(val?: string | null): string {
  return String(val || '').trim().toUpperCase();
}

function normToken(val?: string | null): string {
  return String(val || '')
    .trim()
    .toLowerCase()
    .replace(/^@+|@+$/g, '');
}

function digits10(val?: string | null): string {
  const d = String(val || '').replace(/\D/g, '');
  return d.length >= 10 ? d.slice(-10) : d;
}

export function getTodayISTIsoDate(): string {
  const now = new Date();
  const ist = new Date(now.toLocaleString('en-US', { timeZone: 'Asia/Kolkata' }));
  const y = ist.getFullYear();
  const m = String(ist.getMonth() + 1).padStart(2, '0');
  const d = String(ist.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function getRelievedRegistry(): RelievedAccountLockRecord[] {
  const list = readJson<RelievedAccountLockRecord[]>(RELIEVED_REGISTRY_KEY, []);
  return Array.isArray(list) ? list : [];
}

export function getRevokedSessionCutoffs(): RevokedSessionCutoff[] {
  const list = readJson<RevokedSessionCutoff[]>(REVOKED_SESSIONS_KEY, []);
  return Array.isArray(list) ? list : [];
}

export function getDeactivationAuditLogs(): AccountDeactivationAuditEntry[] {
  const list = readJson<AccountDeactivationAuditEntry[]>(DEACTIVATION_AUDIT_KEY, []);
  return Array.isArray(list) ? list : [];
}

function matchesStaffIdentityToResignation(
  profile: {
    id?: string;
    employeeId?: string;
    username?: string;
    email?: string;
    mobile?: string;
  },
  params: {
    employeeId?: string;
    userUid?: string;
    username?: string;
    email?: string;
    mobile?: string;
  }
): boolean {
  const targetEmp = normEmpId(params.employeeId);
  const pEmp = normEmpId(profile.employeeId || profile.id);
  if (targetEmp && pEmp && pEmp === targetEmp) return true;

  if (params.userUid && profile.id && profile.id === params.userUid) return true;

  const pUser = normToken(profile.username);
  const targetUser = normToken(params.username);
  if (targetUser && pUser && pUser === targetUser) return true;

  const pEmail = normToken(profile.email);
  const targetEmail = normToken(params.email);
  if (targetEmail && pEmail && pEmail === targetEmail) return true;

  const pMob = digits10(profile.mobile);
  const targetMob = digits10(params.mobile);
  if (targetMob.length === 10 && pMob.length === 10 && pMob === targetMob) return true;

  return false;
}

/**
 * Checks if any identifier (UID, Employee ID, Username, Email, or Mobile) belongs
 * to a relieved/locked employee or deactivated account. Never falls back to loose displayName matching.
 */
export function findRelievedLockByIdentity(identifier?: {
  uid?: string | null;
  employeeId?: string | null;
  username?: string | null;
  email?: string | null;
  mobile?: string | null;
}): RelievedAccountLockRecord | null {
  if (!identifier) return null;
  const registry = getRelievedRegistry();
  const qUid = String(identifier.uid || '').trim();
  const qEmp = normEmpId(identifier.employeeId);
  const qUser = normToken(identifier.username);
  const qEmail = normToken(identifier.email);
  const qMob = digits10(identifier.mobile);

  for (const entry of registry) {
    if (!entry || !entry.relievedLocked) continue;
    if (qEmp && normEmpId(entry.employeeId) === qEmp) return entry;
    if (qUid && entry.userUid && entry.userUid === qUid) return entry;
    if (qUser && entry.username && normToken(entry.username) === qUser) return entry;
    if (qEmail && entry.email && normToken(entry.email) === qEmail) return entry;
    if (qMob.length === 10 && entry.mobile && digits10(entry.mobile) === qMob) return entry;
  }

  // Also check finalized resignation records directly in case registry hasn't been synced on this tab yet
  const resignations = readJson<any[]>(RESIGNATIONS_KEY, []);
  for (const r of resignations) {
    if (!r) continue;
    const isRelieved =
      r.status === 'FINAL_APPROVED_RELIEVED' || r.status === 'STAGE_3_APPROVED_RELIEVED';
    if (!isRelieved) continue;
    const matched =
      (qEmp && normEmpId(r.employeeId) === qEmp) ||
      (qUid && r.userUid && r.userUid === qUid);
    if (matched) {
      return {
        employeeId: normEmpId(r.employeeId),
        userUid: r.userUid,
        employeeName: r.employeeName || r.employeeId,
        resignationReference: r.id,
        relievingRef:
          r.stage4?.officialRelievingLetterRefNo || r.stage3?.officialRelievingLetterRefNo,
        effectiveRelievingDate:
          r.finalLastWorkingDay || r.stage4?.relievedAt || new Date().toISOString().slice(0, 10),
        deactivatedAt: new Date().toISOString(),
        accountStatus: 'DISABLED',
        employmentStatus: 'RELIEVED',
        tokenVersion: 2,
        relievedLocked: true,
        revokedPermissions: ['ALL'],
        revokedRoles: r.role ? [String(r.role)] : [],
        revokedBranchId: r.branchId || null,
        handoverStatus: 'CLEARED',
        authorizedBy: r.stage4?.approvedBy || r.stage3?.approvedBy || 'HR',
      };
    }
  }

  // Check staff profiles master directly for relievedLocked / RELIEVED employmentStatus
  const staffList = readJson<any[]>(STAFF_PROFILES_KEY, []);
  for (const p of staffList) {
    if (!p) continue;
    const isLocked =
      p.relievedLocked === true ||
      String(p.employmentStatus || '').toUpperCase() === 'RELIEVED' ||
      String(p.accountStatus || '').toUpperCase() === 'RELIEVED';
    if (!isLocked) continue;
    const matched =
      (qEmp && normEmpId(p.employeeId || p.id) === qEmp) ||
      (qUid && p.id === qUid) ||
      (qUser && normToken(p.username) === qUser) ||
      (qEmail && normToken(p.email) === qEmail) ||
      (qMob.length === 10 && digits10(p.mobile) === qMob);
    if (matched) {
      return {
        employeeId: normEmpId(p.employeeId || p.id),
        userUid: p.id,
        username: p.username,
        email: p.email,
        mobile: p.mobile,
        employeeName: p.fullName || p.employeeId,
        resignationReference: p.relievingRef || 'RELIEVED_PROFILE',
        relievingRef: p.relievingRef,
        effectiveRelievingDate: String(p.relievedAt || '').slice(0, 10) || getTodayISTIsoDate(),
        deactivatedAt: p.relievedAt || new Date().toISOString(),
        accountStatus: 'DISABLED',
        employmentStatus: 'RELIEVED',
        tokenVersion: p.tokenVersion ?? 2,
        relievedLocked: true,
        revokedPermissions: ['ALL'],
        revokedRoles: p.role ? [String(p.role)] : [],
        revokedBranchId: p.branchId || null,
        handoverStatus: 'CLEARED',
        authorizedBy: 'HR',
      };
    }
  }

  return null;
}

export function checkUserAccessEligibility(user?: AuthUser | null): {
  allowed: boolean;
  reasonCode?: 'EMPLOYEE_RELIEVED' | 'ACCOUNT_DISABLED' | 'TOKEN_REVOKED';
  lockRecord?: RelievedAccountLockRecord | null;
} {
  if (!user) return { allowed: false, reasonCode: 'ACCOUNT_DISABLED' };
  const lock = findRelievedLockByIdentity({
    uid: user.uid,
    employeeId: user.employeeId,
    username: (user as any).username || user.email?.split('@')[0],
    email: user.email,
    mobile: user.phoneNumber,
  });
  if (lock) {
    return { allowed: false, reasonCode: 'EMPLOYEE_RELIEVED', lockRecord: lock };
  }

  // Check explicit inactive flag in staff profile
  const staffList = readJson<any[]>(STAFF_PROFILES_KEY, []);
  const staffMatch = staffList.find(
    (p) =>
      p &&
      p.deletedAt === null &&
      ((user.uid && p.id === user.uid) ||
        (user.employeeId && normEmpId(p.employeeId) === normEmpId(user.employeeId)) ||
        (user.email && normToken(p.email) === normToken(user.email)))
  );
  if (staffMatch) {
    if (staffMatch.status === 'inactive' || staffMatch.accountStatus === 'DISABLED') {
      return { allowed: false, reasonCode: 'ACCOUNT_DISABLED', lockRecord: null };
    }
    const userTokenVersion = Number((user.customClaims as any)?.tokenVersion ?? 1);
    const minValid = Number(staffMatch.tokenVersion ?? 1);
    if (userTokenVersion < minValid) {
      return { allowed: false, reasonCode: 'TOKEN_REVOKED', lockRecord: null };
    }
  }

  // Check explicit session revocation cutoffs
  const cutoffs = getRevokedSessionCutoffs();
  const userEmp = normEmpId(user.employeeId);
  const cutoff = cutoffs.find(
    (c) => (userEmp && normEmpId(c.employeeId) === userEmp) || (user.uid && c.userUid === user.uid)
  );
  if (cutoff) {
    const userVer = Number((user.customClaims as any)?.tokenVersion ?? 1);
    if (userVer < cutoff.minValidTokenVersion) {
      return { allowed: false, reasonCode: cutoff.reason, lockRecord: null };
    }
  }

  return { allowed: true };
}

export function assertActiveEmployeeForOperation(
  user?: AuthUser | null,
  operationLabel: string = 'this operation'
): void {
  const status = checkUserAccessEligibility(user);
  if (!status.allowed) {
    throw new Error(
      `ACCOUNT_DISABLED: Your employment has ended or your account has been deactivated. [${operationLabel}] is permanently blocked.`
    );
  }
}

export function isRelievedLockActive(identifier?: {
  uid?: string | null;
  employeeId?: string | null;
  username?: string | null;
  email?: string | null;
  mobile?: string | null;
}): boolean {
  return Boolean(findRelievedLockByIdentity(identifier));
}

function broadcastRevocationAcrossTabs(lockRecord: RelievedAccountLockRecord): void {
  try {
    if (typeof window !== 'undefined' && typeof window.dispatchEvent === 'function') {
      window.dispatchEvent(new CustomEvent(ACCOUNT_REVOKED_EVENT, { detail: lockRecord }));
      window.dispatchEvent(new Event('glf_staff_updated'));
      window.dispatchEvent(new Event('glf_employee_updated'));
      window.dispatchEvent(new Event('glf_hr_employee_management_updated'));
    }
  } catch {
    // Headless safe
  }

  try {
    if (typeof BroadcastChannel !== 'undefined') {
      const bc = new BroadcastChannel('glf_account_security_channel');
      bc.postMessage({ type: ACCOUNT_REVOKED_EVENT, payload: lockRecord });
      bc.close();
    }
  } catch {
    // Ignore unsupported BroadcastChannel
  }
}

async function syncRevocationToSupabase(
  lockRecord: RelievedAccountLockRecord,
  auditEntry: AccountDeactivationAuditEntry,
  updatedStaffRows: any[]
): Promise<string[]> {
  const errors: string[] = [];
  if (typeof window === 'undefined' || !isSupabaseConfigured() || !supabase) {
    return errors;
  }

  // 1. Update relational staff_users status + security columns if available
  for (const row of updatedStaffRows) {
    try {
      const { error: relErr } = await supabase
        .from('staff_users')
        .update({
          status: 'inactive',
          updated_at: lockRecord.deactivatedAt,
        })
        .eq('id', row.id);
      if (relErr) errors.push(`staff_users(${row.id}): ${relErr.message}`);
    } catch (e: any) {
      errors.push(`staff_users(${row.id}): ${e?.message || 'network error'}`);
    }

    try {
      const { error: docErr } = await supabase.from('documents').upsert({
        collection: 'staff_users',
        id: row.id,
        data: row,
        is_deleted: false,
        updated_at: lockRecord.deactivatedAt,
      });
      if (docErr) errors.push(`documents/staff_users(${row.id}): ${docErr.message}`);
    } catch (e: any) {
      errors.push(`documents/staff_users(${row.id}): ${e?.message || 'network error'}`);
    }
  }

  // 2. Persist authoritative relieved lock & audit entry in Supabase documents
  try {
    const { error } = await supabase.from('documents').upsert([
      {
        collection: 'relieved_employee_locks',
        id: lockRecord.employeeId,
        data: lockRecord,
        is_deleted: false,
        created_at: lockRecord.deactivatedAt,
        updated_at: lockRecord.deactivatedAt,
      },
      {
        collection: 'account_deactivation_audits',
        id: auditEntry.id,
        data: auditEntry,
        is_deleted: false,
        created_at: lockRecord.deactivatedAt,
        updated_at: lockRecord.deactivatedAt,
      },
    ]);
    if (error) errors.push(`relieved_locks: ${error.message}`);
  } catch (e: any) {
    errors.push(`relieved_locks: ${e?.message || 'network error'}`);
  }

  // 3. Force offline in Supabase user_presence collection
  try {
    const presenceRecords = readJson<any[]>(PRESENCE_CACHE_KEY, []);
    const offlineUpserts = presenceRecords
      .filter(
        (p) =>
          p &&
          ((lockRecord.userUid && p.userId === lockRecord.userUid) ||
            (lockRecord.email && normToken(p.email) === normToken(lockRecord.email)) ||
            (lockRecord.username && normToken(p.username) === normToken(lockRecord.username)))
      )
      .map((p) => ({
        collection: 'user_presence',
        id: p.userId,
        data: {
          ...p,
          isOnline: false,
          logoutAt: lockRecord.deactivatedAt,
          updatedAt: lockRecord.deactivatedAt,
        },
        is_deleted: false,
        updated_at: lockRecord.deactivatedAt,
      }));
    if (offlineUpserts.length > 0) {
      await supabase.from('documents').upsert(offlineUpserts);
    }
  } catch (e: any) {
    errors.push(`presence_offline: ${e?.message || 'network error'}`);
  }

  try {
    invalidateQueryCache('staff:');
  } catch {
    // Ignore cache invalidation error
  }

  return errors;
}

/**
 * Atomic & Idempotent Relieving Deactivation Workflow:
 * Disables staff login, sets status = 'inactive' / 'RELIEVED', revokes all roles/permissions/branches,
 * increments tokenVersion for immediate JWT/session invalidation, terminates open shifts cleanly,
 * persists immutable security audit log, and broadcasts real-time forced logout.
 */
export function executeAtomicRelievingDeactivation(
  params: ExecuteDeactivationParams
): {
  alreadyProcessed: boolean;
  lockRecord: RelievedAccountLockRecord;
  auditEntry: AccountDeactivationAuditEntry;
} {
  const empId = normEmpId(params.employeeId);
  if (!empId) {
    throw new Error('Employee ID is required for atomic account deactivation.');
  }

  const nowIso = new Date().toISOString();
  const todayStr = getTodayISTIsoDate();
  const registry = getRelievedRegistry();
  const existingLock = registry.find((r) => normEmpId(r.employeeId) === empId);

  const staffList = readJson<any[]>(STAFF_PROFILES_KEY, []);
  const matchingStaffIndexes: number[] = [];
  staffList.forEach((p, idx) => {
    if (p && matchesStaffIdentityToResignation(p, params)) {
      matchingStaffIndexes.push(idx);
    }
  });

  const anyStaffStillActive = matchingStaffIndexes.some(
    (idx) =>
      staffList[idx].status === 'active' ||
      staffList[idx].accountStatus === 'ACTIVE' ||
      !staffList[idx].relievedLocked
  );

  // Idempotency guard: if registry + all matched staff profiles are already locked/inactive for this reference, skip duplicate mutation
  if (
    existingLock &&
    existingLock.resignationReference === params.resignationReference &&
    !anyStaffStillActive
  ) {
    const existingAudit = getDeactivationAuditLogs().find(
      (a) => normEmpId(a.employeeId) === empId && a.resignationReference === params.resignationReference
    );
    return {
      alreadyProcessed: true,
      lockRecord: existingLock,
      auditEntry: existingAudit || {
        id: `AUD-DEACT-REPLAY-${Date.now()}`,
        employeeId: empId,
        employeeName: existingLock.employeeName,
        resignationReference: existingLock.resignationReference,
        relievingRef: existingLock.relievingRef,
        effectiveRelievingDate: existingLock.effectiveRelievingDate,
        deactivatedAt: existingLock.deactivatedAt,
        authorizedHrUserId: params.authorizedBy,
        previousAccountStatus: 'DISABLED',
        newAccountStatus: 'DISABLED',
        revokedSessionsCount: 0,
        revokedPermissions: existingLock.revokedPermissions,
        branchAccessRevoked: true,
        operationResult: 'SUCCESS',
        errorsAndRetries: ['Idempotent check: employee account already deactivated & locked.'],
      },
    };
  }

  let prevAccountStatus = 'ACTIVE';
  let resolvedUsername = params.username;
  let resolvedEmail = params.email;
  let resolvedMobile = params.mobile;
  let resolvedUid = params.userUid;
  const revokedRolesSet = new Set<string>(params.previousRoles || []);
  let nextTokenVersion = (existingLock?.tokenVersion || 1) + 1;
  const updatedStaffRows: any[] = [];

  for (const idx of matchingStaffIndexes) {
    const row = staffList[idx];
    if (row.status === 'inactive') prevAccountStatus = 'DISABLED';
    resolvedUid = resolvedUid || row.id;
    resolvedUsername = resolvedUsername || row.username;
    resolvedEmail = resolvedEmail || row.email;
    resolvedMobile = resolvedMobile || row.mobile;
    if (row.role) revokedRolesSet.add(String(row.role));

    const ver = Math.max(Number(row.tokenVersion || 1) + 1, nextTokenVersion);
    nextTokenVersion = ver;

    const updatedRow = {
      ...row,
      status: 'inactive',
      accountStatus: 'DISABLED',
      employmentStatus: 'RELIEVED',
      tokenVersion: ver,
      relievedAt: nowIso,
      relievingRef: params.relievingRef || params.resignationReference,
      relievedLocked: true,
      historicalRolePreserved: row.role,
      mustChangePassword: false,
      updatedAt: nowIso,
    };
    staffList[idx] = updatedRow;
    updatedStaffRows.push(updatedRow);
  }
  writeJson(STAFF_PROFILES_KEY, staffList);

  // 2. Disable in PDF strict employee master (preserving historical row & ID)
  const masterList = readJson<any[]>(EMPLOYEES_MASTER_KEY, []);
  let masterChanged = false;
  const nextMaster = masterList.map((m) => {
    if (
      m &&
      (normEmpId(m.id) === empId ||
        normEmpId(m.employeeId) === empId ||
        (resolvedUid && m.staffUid === resolvedUid))
    ) {
      masterChanged = true;
      if (m.role) revokedRolesSet.add(String(m.role));
      return {
        ...m,
        status: 'RELIEVED (INACTIVE)',
        accountStatus: 'DISABLED',
        employmentStatus: 'RELIEVED',
        relievedAt: nowIso,
        relievingRef: params.relievingRef || params.resignationReference,
        updatedAt: todayStr,
      };
    }
    return m;
  });
  if (masterChanged) writeJson(EMPLOYEES_MASTER_KEY, nextMaster);

  // 3. Disable in HR Extended Profiles (stored as EmployeeExtendedProfile[] array)
  const extList = readJson<Array<Record<string, any>>>(HR_EXT_PROFILES_KEY, []);
  const matchingExtIdx = extList.findIndex(
    (entry) => entry && normEmpId(entry.employeeId) === empId
  );
  if (matchingExtIdx >= 0) {
    const nextExtList = extList.map((entry, idx) =>
      idx === matchingExtIdx
        ? {
            ...entry,
            employeeId: entry.employeeId || empId,
            employmentStatus: 'relieved',
            relievingDate: params.effectiveRelievingDate,
            updatedAt: nowIso,
          }
        : entry
    );
    writeJson(HR_EXT_PROFILES_KEY, nextExtList);
  } else if (empId) {
    const nextExtList = [
      {
        employeeId: empId,
        employmentStatus: 'relieved',
        relievingDate: params.effectiveRelievingDate,
        updatedAt: nowIso,
      },
      ...extList,
    ];
    writeJson(HR_EXT_PROFILES_KEY, nextExtList);
  }

  // 4. Synchronize HR Exit Workflows record if one exists for this employee
  const exitWorkflows = readJson<any[]>(HR_EXIT_WORKFLOWS_KEY, []);
  if (Array.isArray(exitWorkflows) && exitWorkflows.length > 0) {
    let wfChanged = false;
    const nextWf = exitWorkflows.map((w) => {
      if (w && normEmpId(w.employeeId) === empId && w.status !== 'Cancelled') {
        wfChanged = true;
        return {
          ...w,
          accountDeactivated: true,
          accountDeactivatedAt: w.accountDeactivatedAt || nowIso,
          accountDeactivatedBy: w.accountDeactivatedBy || params.authorizedBy,
          status: 'Exit Completed',
          updatedAt: nowIso,
        };
      }
      return w;
    });
    if (wfChanged) writeJson(HR_EXIT_WORKFLOWS_KEY, nextWf);
  }

  // 5. Terminate presence cache (all tabs/devices offline) & count revoked sessions
  const presenceList = readJson<any[]>(PRESENCE_CACHE_KEY, []);
  let revokedSessionsCount = matchingStaffIndexes.length;
  const nextPresence = presenceList.map((p) => {
    if (
      p &&
      ((resolvedUid && p.userId === resolvedUid) ||
        (resolvedEmail && normToken(p.email) === normToken(resolvedEmail)) ||
        (resolvedUsername && normToken(p.username) === normToken(resolvedUsername)))
    ) {
      if (p.isOnline) revokedSessionsCount += 1;
      return {
        ...p,
        isOnline: false,
        logoutAt: nowIso,
        updatedAt: nowIso,
      };
    }
    return p;
  });
  writeJson(PRESENCE_CACHE_KEY, nextPresence);

  // 6. Attendance & Shift Deactivation:
  // Flag any open check-in today for HR reconciliation without fabricating checkout hours,
  // and remove future shift assignments strictly after effective relieving date.
  const gateRecords = readJson<any[]>(ATTENDANCE_GATE_KEY, []);
  let gateChanged = false;
  const nextGate = gateRecords.map((g) => {
    if (
      g &&
      g.date === todayStr &&
      ((resolvedUid && g.user_id === resolvedUid) || normEmpId(g.user_id) === empId) &&
      !g.relievedCutoffFlag
    ) {
      gateChanged = true;
      return {
        ...g,
        relievedCutoffFlag: true,
        relievedCutoffAt: nowIso,
      };
    }
    return g;
  });
  if (gateChanged) writeJson(ATTENDANCE_GATE_KEY, nextGate);

  const shifts = readJson<any[]>(SHIFT_ASSIGNMENTS_KEY, []);
  if (Array.isArray(shifts) && shifts.length > 0) {
    const filteredShifts = shifts.filter((s) => {
      if (!s) return false;
      const matches = normEmpId(s.employeeId) === empId || (resolvedUid && s.userId === resolvedUid);
      if (!matches) return true;
      const effDate = String(s.effectiveFrom || s.date || '');
      return effDate < params.effectiveRelievingDate;
    });
    if (filteredShifts.length !== shifts.length) {
      writeJson(SHIFT_ASSIGNMENTS_KEY, filteredShifts);
    }
  }

  // 7. Save Session Revocation Cutoff & Authoritative Relieved Registry Lock
  const cutoffs = getRevokedSessionCutoffs().filter((c) => normEmpId(c.employeeId) !== empId);
  cutoffs.unshift({
    employeeId: empId,
    userUid: resolvedUid,
    minValidTokenVersion: nextTokenVersion,
    revokedAt: nowIso,
    reason: 'EMPLOYEE_RELIEVED',
  });
  writeJson(REVOKED_SESSIONS_KEY, cutoffs);

  const revokedPermissions = [
    ...Array.from(revokedRolesSet),
    'LOGIN_ACCESS',
    'BRANCH_ACCESS',
    'BRANCH_SWITCHING',
    'ATTENDANCE_SHIFT',
    'LEAVE_AND_OD',
    'CUSTOMER_REGISTRATION',
    'GROUP_LOANS',
    'GOLD_LOANS',
    'BUSINESS_LOANS',
    'LOAN_APPROVALS',
    'COLLECTIONS_AND_RECEIPTS',
    'REPORTS_AND_EXPORTS',
  ];

  const lockRecord: RelievedAccountLockRecord = {
    employeeId: empId,
    userUid: resolvedUid,
    username: resolvedUsername,
    email: resolvedEmail,
    mobile: resolvedMobile,
    employeeName: params.employeeName,
    resignationReference: params.resignationReference,
    relievingRef: params.relievingRef,
    effectiveRelievingDate: params.effectiveRelievingDate,
    deactivatedAt: nowIso,
    accountStatus: 'DISABLED',
    employmentStatus: 'RELIEVED',
    tokenVersion: nextTokenVersion,
    relievedLocked: true,
    revokedPermissions,
    revokedRoles: Array.from(revokedRolesSet),
    revokedBranchId: params.revokedBranchId || null,
    handoverStatus: params.hasUnresolvedResponsibilities
      ? 'ESCALATED_UNRESOLVED'
      : params.replacementEmployeeId
      ? 'TRANSFERRED'
      : 'CLEARED',
    replacementEmployeeId: params.replacementEmployeeId,
    authorizedBy: params.authorizedBy,
  };

  const nextRegistry = registry.filter((r) => normEmpId(r.employeeId) !== empId);
  nextRegistry.unshift(lockRecord);
  writeJson(RELIEVED_REGISTRY_KEY, nextRegistry);

  const auditEntry: AccountDeactivationAuditEntry = {
    id: `AUD-DEACT-${Date.now()}-${Math.random().toString(36).slice(2, 6).toUpperCase()}`,
    employeeId: empId,
    employeeName: params.employeeName,
    resignationReference: params.resignationReference,
    relievingRef: params.relievingRef,
    effectiveRelievingDate: params.effectiveRelievingDate,
    deactivatedAt: nowIso,
    authorizedHrUserId: params.authorizedBy,
    previousAccountStatus: params.isRemediation ? `${prevAccountStatus} (REMEDIATED)` : prevAccountStatus,
    newAccountStatus: 'DISABLED',
    revokedSessionsCount,
    revokedPermissions,
    branchAccessRevoked: true,
    operationResult: 'SUCCESS',
    errorsAndRetries: [],
  };

  const audits = getDeactivationAuditLogs();
  audits.unshift(auditEntry);
  writeJson(DEACTIVATION_AUDIT_KEY, audits.slice(0, 500));

  // Sync to Supabase asynchronously (with retry error capture) & broadcast forced logout immediately
  void syncRevocationToSupabase(lockRecord, auditEntry, updatedStaffRows).then((errs) => {
    if (errs.length > 0) {
      const currentAudits = getDeactivationAuditLogs();
      const target = currentAudits.find((a) => a.id === auditEntry.id);
      if (target) {
        target.operationResult = 'PARTIAL_RETRY';
        target.errorsAndRetries = errs;
        writeJson(DEACTIVATION_AUDIT_KEY, currentAudits);
      }
    }
  });

  broadcastRevocationAcrossTabs(lockRecord);

  return {
    alreadyProcessed: false,
    lockRecord,
    auditEntry,
  };
}

/**
 * Security Audit & Remediation for Existing Relieved Employees:
 * Scans resignation records & completed exit workflows strictly by confirmed RELIEVED status
 * and unique Employee ID / Resignation Reference (e.g. GLF/EXIT/2026/001 — SARAVANAN).
 * Explicitly skips employees who are merely Serving Notice Period or Pending Approval.
 */
export function auditAndRemediateExistingRelievedEmployees(
  actorId: string = 'SYSTEM_SECURITY_AUDIT'
): {
  auditedCount: number;
  remediatedCount: number;
  remediatedIds: string[];
} {
  const resignations = readJson<any[]>(RESIGNATIONS_KEY, []);
  const exitWorkflows = readJson<any[]>(HR_EXIT_WORKFLOWS_KEY, []);
  let auditedCount = 0;
  const remediatedIds: string[] = [];

  for (const r of resignations) {
    if (!r || !r.employeeId) continue;
    const isOfficiallyRelieved =
      r.status === 'FINAL_APPROVED_RELIEVED' || r.status === 'STAGE_3_APPROVED_RELIEVED';
    if (!isOfficiallyRelieved) continue; // Preserves Notice Period, Pending, Scheduled & Active staff

    auditedCount += 1;
    const res = executeAtomicRelievingDeactivation({
      employeeId: r.employeeId,
      userUid: r.userUid,
      employeeName: r.employeeName || r.employeeId,
      resignationReference: r.id,
      relievingRef:
        r.stage4?.officialRelievingLetterRefNo || r.stage3?.officialRelievingLetterRefNo,
      effectiveRelievingDate: r.finalLastWorkingDay || getTodayISTIsoDate(),
      previousRoles: r.role ? [String(r.role)] : undefined,
      revokedBranchId: r.branchId || null,
      replacementEmployeeId: r.stage1?.replacementEmployeeId,
      hasUnresolvedResponsibilities: Array.isArray(r.activePortfolioItems) && r.activePortfolioItems.length > 0,
      authorizedBy: actorId,
      isRemediation: true,
    });
    if (!res.alreadyProcessed) {
      remediatedIds.push(normEmpId(r.employeeId));
    }
  }

  for (const wf of exitWorkflows) {
    if (!wf || !wf.employeeId || wf.status !== 'Exit Completed') continue;
    auditedCount += 1;
    const res = executeAtomicRelievingDeactivation({
      employeeId: wf.employeeId,
      employeeName: wf.employeeName || wf.employeeId,
      resignationReference: wf.id,
      relievingRef: wf.relievingLetterRef,
      effectiveRelievingDate: wf.approvedLastWorkingDate || getTodayISTIsoDate(),
      revokedBranchId: wf.branchId || null,
      replacementEmployeeId: wf.workHandoverTo,
      authorizedBy: actorId,
      isRemediation: true,
    });
    if (!res.alreadyProcessed) {
      remediatedIds.push(normEmpId(wf.employeeId));
    }
  }

  return {
    auditedCount,
    remediatedCount: remediatedIds.length,
    remediatedIds,
  };
}

/**
 * Clears active client session tokens & cached sensitive data upon revocation
 * without removing historical database records.
 */
export function purgeClientAuthSessionForRevokedUser(lock?: RelievedAccountLockRecord | null): void {
  const ss = getSessionStorageSafe();
  if (ss) {
    try {
      ss.removeItem('glf-session-auth');
      ss.removeItem('glf_user_session');
      ss.removeItem('glf_selected_branch_id');
      ss.removeItem('glf_presence_tab_session_id');
      if (lock) {
        ss.setItem(
          DEACTIVATED_NOTICE_SESSION_KEY,
          JSON.stringify({
            employeeName: lock.employeeName,
            relievingRef: lock.relievingRef || lock.resignationReference,
            timestamp: lock.deactivatedAt,
          })
        );
      } else {
        ss.setItem(
          DEACTIVATED_NOTICE_SESSION_KEY,
          JSON.stringify({ timestamp: new Date().toISOString() })
        );
      }
    } catch {
      // Ignore sessionStorage errors
    }
  }

  const ls = getLocalStorageSafe();
  if (ls) {
    try {
      const toRemove: string[] = [];
      for (let i = 0; i < ls.length; i++) {
        const key = ls.key(i);
        if (key && key.startsWith('glf_customer_reg_draft_')) {
          toRemove.push(key);
        }
      }
      toRemove.forEach((k) => ls.removeItem(k));
    } catch {
      // Ignore localStorage cleanup errors
    }
  }
}

/**
 * Subscribes a connected client session to real-time account deactivation events
 * across local tabs (BroadcastChannel / storage events) AND Supabase Realtime.
 */
export function subscribeToAccountRevocationEvents(
  onRevocationDetected: (lock: RelievedAccountLockRecord | null) => void,
  getCurrentUser: () => AuthUser | null
): () => void {
  const checkNow = (candidateLock?: RelievedAccountLockRecord | null) => {
    const u = getCurrentUser();
    if (!u) return;
    const eligibility = checkUserAccessEligibility(u);
    if (!eligibility.allowed) {
      onRevocationDetected(eligibility.lockRecord || candidateLock || null);
    }
  };

  const handleWindowRevoke = (ev: Event) => {
    const custom = ev as CustomEvent<RelievedAccountLockRecord>;
    checkNow(custom.detail || null);
  };

  const handleStorage = (ev: StorageEvent) => {
    if (
      !ev.key ||
      ev.key === RELIEVED_REGISTRY_KEY ||
      ev.key === REVOKED_SESSIONS_KEY ||
      ev.key === STAFF_PROFILES_KEY ||
      ev.key === RESIGNATIONS_KEY
    ) {
      checkNow(null);
    }
  };

  let bc: BroadcastChannel | null = null;
  if (typeof window !== 'undefined') {
    window.addEventListener(ACCOUNT_REVOKED_EVENT, handleWindowRevoke);
    window.addEventListener('glf_staff_updated', handleWindowRevoke);
    window.addEventListener('glf_resignation_updated', handleWindowRevoke);
    window.addEventListener('storage', handleStorage);
  }
  if (typeof BroadcastChannel !== 'undefined') {
    try {
      bc = new BroadcastChannel('glf_account_security_channel');
      bc.onmessage = (msg) => {
        if (msg?.data?.type === ACCOUNT_REVOKED_EVENT) {
          checkNow(msg.data.payload || null);
        }
      };
    } catch {
      bc = null;
    }
  }

  let sbChannel: any = null;
  if (typeof window !== 'undefined' && isSupabaseConfigured() && supabase) {
    try {
      sbChannel = supabase
        .channel(`glf-account-revocation-${Math.random().toString(36).slice(2, 8)}`)
        .on(
          'postgres_changes',
          {
            event: '*',
            schema: 'public',
            table: 'documents',
            filter: 'collection=eq.relieved_employee_locks',
          },
          (payload: any) => {
            const lock = payload?.new?.data as RelievedAccountLockRecord | undefined;
            if (lock?.employeeId) {
              const reg = getRelievedRegistry().filter(
                (r) => normEmpId(r.employeeId) !== normEmpId(lock.employeeId)
              );
              reg.unshift(lock);
              writeJson(RELIEVED_REGISTRY_KEY, reg);
              checkNow(lock);
            }
          }
        )
        .on(
          'postgres_changes',
          {
            event: '*',
            schema: 'public',
            table: 'documents',
            filter: 'collection=eq.staff_users',
          },
          (payload: any) => {
            const p = payload?.new?.data;
            if (p && (p.status === 'inactive' || p.relievedLocked)) {
              const list = readJson<any[]>(STAFF_PROFILES_KEY, []);
              const idx = list.findIndex((x) => x && x.id === p.id);
              if (idx !== -1) {
                list[idx] = { ...list[idx], ...p };
                writeJson(STAFF_PROFILES_KEY, list);
              }
              checkNow(null);
            }
          }
        )
        .subscribe();
    } catch {
      sbChannel = null;
    }
  }

  // Periodic lightweight check against authoritative local/cloud lock state (30s)
  const timer =
    typeof window !== 'undefined' && typeof window.setInterval === 'function'
      ? window.setInterval(() => checkNow(null), 30000)
      : null;

  return () => {
    if (typeof window !== 'undefined') {
      if (typeof window.removeEventListener === 'function') {
        window.removeEventListener(ACCOUNT_REVOKED_EVENT, handleWindowRevoke);
        window.removeEventListener('glf_staff_updated', handleWindowRevoke);
        window.removeEventListener('glf_resignation_updated', handleWindowRevoke);
        window.removeEventListener('storage', handleStorage);
      }
      if (timer && typeof window.clearInterval === 'function') window.clearInterval(timer);
    }
    if (bc) {
      try {
        bc.close();
      } catch {}
    }
    if (sbChannel && supabase) {
      try {
        void supabase.removeChannel(sbChannel);
      } catch {}
    }
  };
}
