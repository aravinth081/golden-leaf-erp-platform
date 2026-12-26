// ──────────────────────────────────────────────────
// Golden Leaf Finance — Admin Profile Visibility & Access Control
// Strictly enforces that Admin / Super Admin profile details remain
// visible ONLY to Admin / Super Admin roles across the entire platform.
// ──────────────────────────────────────────────────

import { isAdminOrSuperAdminRole, type UserRole } from '../types/auth.types';
import type { StaffProfile } from '../types/staff.types';

/**
 * Built-in root Admin profile identifiers (IDs & Employee IDs) used as
 * deterministic fallback guards when domain records (e.g. payroll slips,
 * salary revisions, KYC vaults) store only employeeId without a role field.
 */
export const BUILTIN_ADMIN_IDENTIFIERS = new Set<string>([
  'STF-001-ADMIN',
  'EMP-ADM-001',
  'STF-002-ADMIN-ARAVINTH',
  'EMP-ADM-002',
]);

const STAFF_PROFILES_STORAGE_KEY = 'glf_staff_profiles_master_v3';

function normalizeIdToken(value?: string | null): string {
  return String(value || '').trim().toUpperCase();
}

function getSafeStorage(kind: 'localStorage' | 'sessionStorage'): Storage | null {
  try {
    if (typeof window !== 'undefined' && window[kind]) {
      return window[kind];
    }
    if (typeof globalThis !== 'undefined' && (globalThis as any)[kind]) {
      return (globalThis as any)[kind];
    }
  } catch {
    // Ignore restricted storage access
  }
  return null;
}

/**
 * Reads the currently authenticated user's role directly from sessionStorage
 * without creating circular store imports. Returns null when unauthenticated.
 */
export function getAuthenticatedSessionRole(): string | null {
  const storage = getSafeStorage('sessionStorage');
  if (!storage) return null;

  for (const key of ['glf-session-auth', 'glf_user_session']) {
    try {
      const raw = storage.getItem(key);
      if (!raw) continue;
      const parsed = JSON.parse(raw);
      const userObj = parsed?.state?.user || parsed?.user || parsed;
      const isAuth = parsed?.state?.isAuthenticated ?? Boolean(userObj?.uid || userObj?.customClaims?.role || userObj?.role);
      if (!isAuth) continue;
      const role = userObj?.customClaims?.role || userObj?.role;
      if (role && String(role).trim()) {
        return String(role).trim();
      }
    } catch {
      // Ignore malformed session payload
    }
  }
  return null;
}

/**
 * Returns true ONLY when the active viewer is an Admin / Super Admin.
 * Defaults to fail-closed (false) when no authenticated Admin role is present,
 * unless `allowWhenUnauthenticated` is explicitly enabled (e.g. login flows).
 */
export function canActorViewAdminProfiles(
  explicitActorRole?: UserRole | string | null,
  options?: { allowWhenUnauthenticated?: boolean }
): boolean {
  const explicit = explicitActorRole !== undefined && explicitActorRole !== null
    ? String(explicitActorRole).trim()
    : '';
  if (explicit) {
    return isAdminOrSuperAdminRole(explicit);
  }

  const sessionRole = getAuthenticatedSessionRole();
  if (sessionRole) {
    return isAdminOrSuperAdminRole(sessionRole);
  }

  return Boolean(options?.allowWhenUnauthenticated);
}

/**
 * Collects all known Admin profile IDs and employee IDs from stored staff
 * records and any supplied staff lists, seeded with built-in root Admin IDs.
 */
export function collectKnownAdminIds(
  extraProfiles?: Array<Partial<Pick<StaffProfile, 'id' | 'employeeId' | 'role'>>>
): Set<string> {
  const ids = new Set<string>(BUILTIN_ADMIN_IDENTIFIERS);

  const registerFromList = (list: unknown) => {
    if (!Array.isArray(list)) return;
    for (const item of list) {
      if (!item || typeof item !== 'object') continue;
      const rec = item as Record<string, unknown>;
      const roleVal = rec.role ?? rec.employeeRole ?? rec.userRole;
      if (typeof roleVal === 'string' && isAdminOrSuperAdminRole(roleVal)) {
        const idTok = normalizeIdToken(rec.id as string | undefined);
        const empTok = normalizeIdToken(rec.employeeId as string | undefined);
        const spTok = normalizeIdToken(rec.staffProfileId as string | undefined);
        const docTok = normalizeIdToken(rec.employeeDocId as string | undefined);
        if (idTok) ids.add(idTok);
        if (empTok) ids.add(empTok);
        if (spTok) ids.add(spTok);
        if (docTok) ids.add(docTok);
      }
    }
  };

  const ls = getSafeStorage('localStorage');
  if (ls) {
    try {
      const raw = ls.getItem(STAFF_PROFILES_STORAGE_KEY);
      if (raw) registerFromList(JSON.parse(raw));
    } catch {
      // Ignore storage parse failure
    }
  }

  if (extraProfiles) {
    registerFromList(extraProfiles);
  }

  return ids;
}

/**
 * Determines whether a single record represents or belongs to an Admin / Super Admin user.
 */
export function isAdminEmployeeRecord(
  record: unknown,
  knownAdminIds?: Set<string>
): boolean {
  if (!record || typeof record !== 'object') return false;
  const r = record as Record<string, unknown>;

  for (const field of ['role', 'userRole', 'employeeRole', 'designation'] as const) {
    const val = r[field];
    if (typeof val === 'string' && isAdminOrSuperAdminRole(val)) {
      return true;
    }
  }

  const adminIds = knownAdminIds || collectKnownAdminIds();
  for (const idField of ['id', 'employeeId', 'staffProfileId', 'employeeDocId'] as const) {
    const token = normalizeIdToken(r[idField] as string | undefined);
    if (token && adminIds.has(token)) {
      return true;
    }
  }

  return false;
}

/**
 * Returns true if the supplied employee ID or UID belongs to a protected Admin account.
 */
export function isProtectedAdminEmployeeId(
  employeeId?: string | null,
  knownAdminIds?: Set<string>
): boolean {
  const token = normalizeIdToken(employeeId);
  if (!token) return false;
  const adminIds = knownAdminIds || collectKnownAdminIds();
  return adminIds.has(token);
}

/**
 * Filters an array of employee/staff/HR records so non-Admin viewers never
 * receive any Admin profile details, while Admin viewers keep full visibility.
 */
export function filterVisibleRecordsForActor<T>(
  records: T[],
  actorRole?: UserRole | string | null,
  knownAdminIds?: Set<string>,
  options?: { allowWhenUnauthenticated?: boolean }
): T[] {
  if (!Array.isArray(records)) return [];
  if (canActorViewAdminProfiles(actorRole, options)) {
    return records;
  }
  const adminIds = knownAdminIds || collectKnownAdminIds();
  return records.filter((rec) => !isAdminEmployeeRecord(rec, adminIds));
}
