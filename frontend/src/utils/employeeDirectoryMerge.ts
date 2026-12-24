// ──────────────────────────────────────────────────
// Golden Leaf Finance — Unified Employee Directory Merge Utility
// Combines staff_users profiles and employee master records without
// dropping real EMP-001..EMP-010 staff or duplicating entries.
// ──────────────────────────────────────────────────

import type { StaffProfile } from '../types/staff.types';
import type { DetailedBranch } from '../services/branchService';
import { isAdminOrSuperAdminRole } from '../types/auth.types';
import { normalizeStaffUsername, staffRoleToUserRole } from '../services/staffService';

export type PDFRole =
  | 'admin'
  | 'hr_payroll_manager'
  | 'branch_manager'
  | 'credit_manager'
  | 'collection_agent';

export const PDF_ROLES: { value: PDFRole; label: string }[] = [
  { value: 'admin', label: 'Admin' },
  { value: 'hr_payroll_manager', label: 'HR & Payroll Finance Manager' },
  { value: 'branch_manager', label: 'Branch Manager' },
  { value: 'credit_manager', label: 'Credit Manager' },
  { value: 'collection_agent', label: 'Customer Relationship Officer (CRO)' },
];

export const PDF_ROLE_LABELS: Record<string, string> = {
  admin: 'Admin',
  hr_payroll_manager: 'HR & Payroll Finance Manager',
  branch_manager: 'Branch Manager',
  credit_manager: 'Credit Manager',
  collection_agent: 'Customer Relationship Officer (CRO)',
};

export type PDFEmployeeStatus = 'active' | 'suspended' | 'RELIEVED (INACTIVE)';

export interface PDFEmployee {
  id: string;
  name: string;
  role: PDFRole;
  branchId: string;
  branchName?: string;
  status: PDFEmployeeStatus;
  createdAt: string;
  updatedAt: string;
  enrolledAt?: string;
  username?: string;
  phone?: string;
  email?: string;
  staffProfileId?: string;
  employeeDocId?: string;
  source?: 'staff_users' | 'employees' | 'both';
}

export type AssignableEnrolledEmployee = PDFEmployee & {
  isRecentlyEnrolled: boolean;
};

export const LEGACY_MOCK_EMPLOYEE_NAMES = [
  'Sundaram',
  'Karthik Raja',
  'Priya Dharshini',
  'Suresh Kumar',
  'Priya Sharma',
  'Amit Das',
  'Ramesh V.',
  'Arun P.',
  'K. Marimuthu',
  'Sunita Raman',
  'Ravi Kumar',
] as const;

const VALID_PDF_ROLES = new Set<PDFRole>([
  'admin',
  'hr_payroll_manager',
  'branch_manager',
  'credit_manager',
  'collection_agent',
]);

function normalizeToken(value?: string | null): string {
  return (value || '').trim().toLowerCase();
}

function normalizeNameForMatch(value?: string | null): string {
  return (value || '').trim().toLowerCase().replace(/\s+/g, ' ');
}

function parseTimestamp(value?: string | null): number {
  if (!value) return 0;
  const parsed = Date.parse(value);
  return Number.isNaN(parsed) ? 0 : parsed;
}

function toShortDate(value?: string | null): string {
  if (!value) return new Date().toISOString().split('T')[0];
  return value.includes('T') ? value.split('T')[0] : value;
}

/**
 * Legacy seed cleanup: identifies ONLY known mock demo person names,
 * NEVER discarding real employees whose ID happens to be EMP-001..EMP-010.
 */
export function isLegacyMockEmployee(emp: Partial<PDFEmployee> | null | undefined): boolean {
  if (!emp || !emp.name) return false;
  const normalizedName = normalizeNameForMatch(emp.name);
  if (!normalizedName) return false;
  return LEGACY_MOCK_EMPLOYEE_NAMES.some((mockName) =>
    normalizedName.includes(mockName.toLowerCase())
  );
}

/**
 * Normalizes any StaffRole, UserRole, or display label into a strict PDFRole.
 */
export function normalizePDFRole(role?: string | null): PDFRole {
  if (!role) return 'collection_agent';
  const direct = role.trim().toLowerCase() as PDFRole;
  if (VALID_PDF_ROLES.has(direct)) return direct;
  const mapped = staffRoleToUserRole(role) as PDFRole;
  return VALID_PDF_ROLES.has(mapped) ? mapped : 'collection_agent';
}

/**
 * Normalizes status across staff_users ('active' | 'inactive') and employee docs.
 */
export function normalizeEmployeeStatus(status?: string | null): PDFEmployeeStatus {
  const clean = (status || '').trim();
  const upper = clean.toUpperCase();
  if (upper === 'RELIEVED (INACTIVE)' || upper === 'RELIEVED') return 'RELIEVED (INACTIVE)';
  if (upper === 'SUSPENDED' || upper === 'INACTIVE' || upper === 'ON_HOLD' || upper === 'ON HOLD') {
    return 'suspended';
  }
  return 'active';
}

export function isCorporateHQBranchName(value?: string | null): boolean {
  const norm = normalizeToken(value);
  return norm.includes('corporate hq') || norm.includes('all branches') || norm === 'all';
}

function isGenericBranchPlaceholder(value?: string | null): boolean {
  const norm = normalizeToken(value);
  return !norm || norm === 'unassigned' || norm === 'main branch' || norm === 'main branch (chennai)';
}

function findMatchingBranch(
  branchIdOrName: string | null | undefined,
  branches: DetailedBranch[]
): DetailedBranch | undefined {
  const target = normalizeToken(branchIdOrName);
  if (!target || isCorporateHQBranchName(target)) return undefined;
  return branches.find(
    (b) =>
      normalizeToken(b.id) === target ||
      normalizeToken(b.name) === target ||
      normalizeToken(b.code) === target
  );
}

/**
 * Resolves a staff/employee branch reference against loaded branches while preserving
 * Corporate HQ (All Branches) assignments for Admin / HR staff.
 */
export function resolveEmployeeBranch(
  branchId: string | null | undefined,
  branchName: string | null | undefined,
  role: PDFRole,
  branches: DetailedBranch[]
): { branchId: string; branchName: string; isCorporateHQ: boolean } {
  // Admin and Super Admin hold organization-wide access and are never bound to an employee branch
  if (isAdminOrSuperAdminRole(role)) {
    return {
      branchId: '',
      branchName: 'All Branches',
      isCorporateHQ: true,
    };
  }

  const matched =
    findMatchingBranch(branchId, branches) || findMatchingBranch(branchName, branches);

  if (matched) {
    return {
      branchId: matched.id,
      branchName: matched.name,
      isCorporateHQ: false,
    };
  }

  if (
    isCorporateHQBranchName(branchId) ||
    isCorporateHQBranchName(branchName) ||
    (!branchId && !branchName && (role === 'admin' || role === 'hr_payroll_manager'))
  ) {
    return {
      branchId: '',
      branchName: 'Corporate HQ (All Branches)',
      isCorporateHQ: true,
    };
  }

  const fallbackId = (branchId || branchName || '').trim();
  const fallbackName = (branchName || branchId || 'Unassigned').trim();
  return {
    branchId: fallbackId,
    branchName: fallbackName,
    isCorporateHQ: false,
  };
}

/**
 * Checks case-insensitively whether an employee belongs to a specific branch
 * by branch ID, branch name, or branch code.
 */
export function doesEmployeeMatchBranch(
  emp: Pick<PDFEmployee, 'branchId' | 'branchName'>,
  branch: DetailedBranch
): boolean {
  const bId = normalizeToken(branch.id);
  const bName = normalizeToken(branch.name);
  const bCode = normalizeToken(branch.code);

  const empIdToken = normalizeToken(emp.branchId);
  const empNameToken = normalizeToken(emp.branchName);

  const matchesToken = (token: string): boolean => {
    if (!token) return false;
    return token === bId || token === bName || (bCode.length > 0 && token === bCode);
  };

  return matchesToken(empIdToken) || matchesToken(empNameToken);
}

/**
 * Identifies employees assigned to Corporate HQ / company-wide oversight
 * rather than any specific branch.
 */
export function isCorporateHQEmployee(
  emp: Pick<PDFEmployee, 'branchId' | 'branchName' | 'role'>,
  branches: DetailedBranch[]
): boolean {
  if (isAdminOrSuperAdminRole(emp.role)) {
    return true;
  }
  if (branches.some((b) => doesEmployeeMatchBranch(emp, b))) {
    return false;
  }
  if (isCorporateHQBranchName(emp.branchId) || isCorporateHQBranchName(emp.branchName)) {
    return true;
  }
  if (!normalizeToken(emp.branchId) && (emp.role === 'admin' || emp.role === 'hr_payroll_manager')) {
    return true;
  }
  return false;
}

/**
 * Deduplicates legacy/cloud `employees` collection records by normalized ID,
 * keeping the most recently updated non-mock entry with a valid name.
 */
function prepareEmployeeDocs(docs: Partial<PDFEmployee>[]): PDFEmployee[] {
  const byId = new Map<string, PDFEmployee>();

  for (const raw of docs) {
    if (!raw || typeof raw !== 'object') continue;
    const trimmedName = (raw.name || '').trim();
    if (!trimmedName || isLegacyMockEmployee(raw)) continue;

    const normalizedId = (raw.id || raw.employeeDocId || '').trim();
    const role = normalizePDFRole(raw.role);
    const status = normalizeEmployeeStatus(raw.status);
    const candidate: PDFEmployee = {
      id: normalizedId || `EMP-TMP-${byId.size + 1}`,
      name: trimmedName,
      role,
      branchId: (raw.branchId || '').trim(),
      branchName: raw.branchName ? raw.branchName.trim() : undefined,
      status,
      createdAt: toShortDate(raw.createdAt),
      updatedAt: raw.updatedAt || raw.createdAt || new Date().toISOString().split('T')[0],
      enrolledAt: raw.enrolledAt || raw.createdAt || undefined,
      username: raw.username ? normalizeStaffUsername(raw.username) : undefined,
      phone: raw.phone ? String(raw.phone).trim() : undefined,
      email: raw.email ? String(raw.email).trim() : undefined,
      staffProfileId: raw.staffProfileId,
      employeeDocId: (raw.employeeDocId || raw.id || '').trim() || undefined,
      source: 'employees',
    };

    const key = candidate.id.toUpperCase();
    const existing = byId.get(key);
    if (!existing) {
      byId.set(key, candidate);
    } else if (parseTimestamp(candidate.updatedAt) >= parseTimestamp(existing.updatedAt)) {
      byId.set(key, {
        ...existing,
        ...candidate,
        username: candidate.username || existing.username,
        phone: candidate.phone || existing.phone,
        email: candidate.email || existing.email,
        staffProfileId: candidate.staffProfileId || existing.staffProfileId,
      });
    }
  }

  return Array.from(byId.values());
}

/**
 * Merges `staff_users` profiles (from StaffProfileManagement / RolesPermissions)
 * and `employees` collection documents (from EmployeeListPage) into a single,
 * duplicate-free directory covering 100% of company personnel.
 */
export function mergeEmployeeDirectory(
  staffProfiles: StaffProfile[],
  employeeDocs: Partial<PDFEmployee>[],
  branches: DetailedBranch[]
): PDFEmployee[] {
  // 1. Deduplicate active/inactive (non-deleted) staff profiles by ID and normalized username
  const staffById = new Map<string, StaffProfile>();
  for (const profile of staffProfiles) {
    if (!profile || typeof profile !== 'object' || profile.deletedAt !== null) continue;
    const key = profile.id;
    const existing = staffById.get(key);
    if (!existing || parseTimestamp(profile.updatedAt) >= parseTimestamp(existing.updatedAt)) {
      staffById.set(key, profile);
    }
  }

  const staffByUsername = new Map<string, StaffProfile>();
  for (const profile of staffById.values()) {
    const cleanUser = normalizeStaffUsername(profile.username);
    if (!cleanUser) {
      staffByUsername.set(profile.id, profile);
      continue;
    }
    const existing = staffByUsername.get(cleanUser);
    if (!existing || parseTimestamp(profile.updatedAt) >= parseTimestamp(existing.updatedAt)) {
      staffByUsername.set(cleanUser, profile);
    }
  }

  // 2. Map staff profiles into PDFEmployee entries, ensuring unique IDs
  const claimedIds = new Set<string>();
  const merged: PDFEmployee[] = [];

  for (const profile of staffByUsername.values()) {
    const role = normalizePDFRole(profile.role);
    const branchInfo = resolveEmployeeBranch(profile.branchId, profile.branchName, role, branches);
    const preferredId = (profile.employeeId || '').trim();
    let id = preferredId || profile.id;
    if (claimedIds.has(id.toUpperCase())) {
      id = profile.id;
    }
    claimedIds.add(id.toUpperCase());

    merged.push({
      id,
      name: (profile.fullName || profile.username || id).trim(),
      role,
      branchId: branchInfo.branchId,
      branchName: branchInfo.branchName,
      status: profile.status === 'inactive' ? 'suspended' : 'active',
      createdAt: toShortDate(profile.createdAt),
      updatedAt: profile.updatedAt || profile.createdAt || new Date().toISOString(),
      enrolledAt: profile.createdAt || profile.updatedAt || undefined,
      username: normalizeStaffUsername(profile.username) || undefined,
      phone: profile.mobile ? String(profile.mobile).trim() : undefined,
      email: profile.email ? String(profile.email).trim() : undefined,
      staffProfileId: profile.id,
      source: 'staff_users',
    });
  }

  // 3. Merge clean employee documents into staff list (at most one match per staff entry)
  const cleanDocs = prepareEmployeeDocs(employeeDocs);
  const matchedStaffIndices = new Set<number>();

  for (const doc of cleanDocs) {
    const docBranch = resolveEmployeeBranch(doc.branchId, doc.branchName, doc.role, branches);
    const docIdNorm = normalizeToken(doc.employeeDocId || doc.id);
    const docUserNorm = doc.username ? normalizeStaffUsername(doc.username) : '';
    const docNameNorm = normalizeNameForMatch(doc.name);

    const matchIndex = merged.findIndex((entry, idx) => {
      if (matchedStaffIndices.has(idx)) return false;

      if (doc.staffProfileId && entry.staffProfileId === doc.staffProfileId) {
        return true;
      }
      if (
        docIdNorm &&
        (normalizeToken(entry.id) === docIdNorm ||
          normalizeToken(entry.staffProfileId) === docIdNorm)
      ) {
        return true;
      }
      if (docUserNorm && entry.username && normalizeStaffUsername(entry.username) === docUserNorm) {
        return true;
      }
      if (
        docNameNorm &&
        normalizeNameForMatch(entry.name) === docNameNorm &&
        (!docUserNorm || !entry.username || docUserNorm === normalizeStaffUsername(entry.username))
      ) {
        const entryBranch = resolveEmployeeBranch(
          entry.branchId,
          entry.branchName,
          entry.role,
          branches
        );
        const sameBranch =
          (docBranch.branchId &&
            entryBranch.branchId &&
            normalizeToken(docBranch.branchId) === normalizeToken(entryBranch.branchId)) ||
          (docBranch.isCorporateHQ && entryBranch.isCorporateHQ);
        const sameRole = entry.role === doc.role;
        return sameBranch || sameRole;
      }
      return false;
    });

    if (matchIndex >= 0) {
      matchedStaffIndices.add(matchIndex);
      const staffEntry = merged[matchIndex];
      const staffBranch = resolveEmployeeBranch(
        staffEntry.branchId,
        staffEntry.branchName,
        staffEntry.role,
        branches
      );

      const docTime = parseTimestamp(doc.updatedAt);
      const staffTime = parseTimestamp(staffEntry.updatedAt);
      const preferDocCore = docTime > staffTime;

      const chosenRole = preferDocCore ? doc.role : staffEntry.role;
      const docHasConcreteBranch = !isGenericBranchPlaceholder(docBranch.branchName);
      const staffHasConcreteBranch = !isGenericBranchPlaceholder(staffBranch.branchName);
      const chosenBranch =
        preferDocCore && docHasConcreteBranch
          ? docBranch
          : staffHasConcreteBranch
          ? staffBranch
          : docHasConcreteBranch
          ? docBranch
          : staffBranch;

      const resolvedStatus: PDFEmployeeStatus =
        doc.status === 'RELIEVED (INACTIVE)'
          ? 'RELIEVED (INACTIVE)'
          : preferDocCore
          ? doc.status
          : staffEntry.status;

      // Prefer a short manual code (e.g. EMP-001) when paired with an auto-timestamp ID
      const docIsShortSequential = /^EMP-\d{1,3}$/i.test(doc.id);
      const staffIsGenerated = /^(EMP-\d{4}|STF-)/i.test(staffEntry.id);
      let finalId = staffEntry.id;
      if (
        docIsShortSequential &&
        staffIsGenerated &&
        (!claimedIds.has(doc.id.toUpperCase()) ||
          normalizeToken(staffEntry.id) === normalizeToken(doc.id))
      ) {
        claimedIds.add(doc.id.toUpperCase());
        finalId = doc.id;
      }

      merged[matchIndex] = {
        ...staffEntry,
        id: finalId,
        name: preferDocCore ? doc.name : staffEntry.name,
        role: chosenRole,
        branchId: chosenBranch.branchId,
        branchName: chosenBranch.branchName,
        status: resolvedStatus,
        createdAt: staffEntry.createdAt || doc.createdAt,
        updatedAt: preferDocCore ? doc.updatedAt : staffEntry.updatedAt,
        enrolledAt: staffEntry.enrolledAt || doc.enrolledAt || doc.createdAt,
        username: staffEntry.username || doc.username,
        phone: staffEntry.phone || doc.phone,
        email: staffEntry.email || doc.email,
        employeeDocId: doc.employeeDocId || doc.id,
        source: 'both',
      };
    } else {
      let assignedId = doc.id;
      if (!assignedId || claimedIds.has(assignedId.toUpperCase())) {
        assignedId = doc.employeeDocId ? `${doc.employeeDocId}-DOC` : `EMP-${merged.length + 1}`;
      }
      claimedIds.add(assignedId.toUpperCase());

      merged.push({
        ...doc,
        id: assignedId,
        branchId: docBranch.branchId,
        branchName: docBranch.branchName,
        enrolledAt: doc.enrolledAt || doc.createdAt,
        source: 'employees',
      });
    }
  }

  // 4. Deterministic sorting: Active -> Suspended -> Relieved, then alphabetical by name
  const statusRank = (s: PDFEmployeeStatus): number => {
    if (s === 'active') return 0;
    if (s === 'suspended') return 1;
    return 2;
  };

  merged.sort((a, b) => {
    const rankDiff = statusRank(a.status) - statusRank(b.status);
    if (rankDiff !== 0) return rankDiff;
    return a.name.localeCompare(b.name, 'en', { sensitivity: 'base' });
  });

  return merged;
}

/**
 * Generates the next collision-free EMP-XXX identifier given the current directory.
 */
export function generateNextEmployeeId(existingEmployees: Pick<PDFEmployee, 'id' | 'employeeDocId'>[]): string {
  let maxSeq = 0;
  for (const emp of existingEmployees) {
    for (const candidate of [emp.id, emp.employeeDocId]) {
      const match = /^EMP-(\d+)$/i.exec((candidate || '').trim());
      if (match) {
        const parsed = parseInt(match[1], 10);
        // Ignore 4-digit timestamp-derived EMP-XXXX codes from RolesPermissionsPage when sequencing manual IDs
        if (!Number.isNaN(parsed) && parsed < 1000 && parsed > maxSeq) {
          maxSeq = parsed;
        }
      }
    }
  }
  return `EMP-${String(maxSeq + 1).padStart(3, '0')}`;
}

const RECENT_ENROLLMENT_WINDOW_MS = 7 * 24 * 60 * 60 * 1000;

/**
 * Returns all eligible (non-relieved) enrolled employees for role/branch assignment,
 * ordered newest-enrolled first (with newly enrolled flagged) followed alphabetically,
 * and filtered cleanly by optional search query.
 */
export function getAssignableEnrolledEmployees(
  employees: PDFEmployee[],
  searchQuery?: string,
  nowMs: number = Date.now()
): AssignableEnrolledEmployee[] {
  const query = (searchQuery || '').trim().toLowerCase();
  const cleanHandleQuery = query.replace(/^@+/, '');

  const eligible: AssignableEnrolledEmployee[] = employees
    .filter((emp) => emp.status !== 'RELIEVED (INACTIVE)' && !isAdminOrSuperAdminRole(emp.role))
    .filter((emp) => {
      if (!query) return true;
      const roleLabel = (PDF_ROLE_LABELS[emp.role] || emp.role).toLowerCase();
      return (
        emp.name.toLowerCase().includes(query) ||
        emp.id.toLowerCase().includes(query) ||
        (cleanHandleQuery.length > 0 &&
          (emp.username || '').toLowerCase().includes(cleanHandleQuery)) ||
        (emp.phone || '').toLowerCase().includes(query) ||
        (emp.email || '').toLowerCase().includes(query) ||
        (emp.branchName || '').toLowerCase().includes(query) ||
        roleLabel.includes(query)
      );
    })
    .map((emp) => {
      const enrolledTs = parseTimestamp(emp.enrolledAt || emp.createdAt);
      const isRecentlyEnrolled =
        enrolledTs > 0 &&
        enrolledTs <= nowMs + 86_400_000 &&
        nowMs - enrolledTs <= RECENT_ENROLLMENT_WINDOW_MS;
      return {
        ...emp,
        isRecentlyEnrolled,
      };
    });

  eligible.sort((a, b) => {
    const tsA = parseTimestamp(a.enrolledAt || a.createdAt);
    const tsB = parseTimestamp(b.enrolledAt || b.createdAt);
    if (tsB !== tsA) return tsB - tsA;
    return a.name.localeCompare(b.name, 'en', { sensitivity: 'base' });
  });

  return eligible;
}

/**
 * Ensures assignment actions only ever target an existing enrolled employee record
 * rather than un-enrolled / dummy text input.
 */
export function validateEnrolledAssignment(
  selectedEmployeeId: string,
  enrolledEmployees: PDFEmployee[]
): { valid: boolean; employee?: PDFEmployee; error?: string } {
  const cleanId = normalizeToken(selectedEmployeeId);
  if (!cleanId) {
    return {
      valid: false,
      error:
        'Only enrolled employees can be assigned. Please select an enrolled employee from the list.',
    };
  }

  const matched = enrolledEmployees.find(
    (emp) =>
      emp.status !== 'RELIEVED (INACTIVE)' &&
      (normalizeToken(emp.id) === cleanId || normalizeToken(emp.staffProfileId) === cleanId)
  );

  if (!matched) {
    return {
      valid: false,
      error:
        'Only enrolled employees can be assigned. Please select an enrolled employee from the list.',
    };
  }

  if (isAdminOrSuperAdminRole(matched.role)) {
    return {
      valid: false,
      error:
        'Admin and Super Admin accounts have organization-wide All Branches authority and cannot be reassigned via Employee Assignment.',
    };
  }

  return { valid: true, employee: matched };
}

