// ──────────────────────────────────────────────────
// Golden Leaf Finance — Auth Types
// Authentication and role-based access types
// ──────────────────────────────────────────────────

export type UserRole =
  | 'admin'
  | 'hr_payroll_manager'
  | 'area_manager'
  | 'branch_manager'
  | 'credit_manager'
  | 'collection_agent'
  | 'recovery_officer'
  | 'auditor'
  | 'accountant';

export interface CustomClaims {
  role: UserRole;
  branchId?: string;
  branchName?: string;
  homeBranchId?: string;
  homeBranchName?: string;
  companyId: string;
}

export interface AuthUser {
  uid: string;
  employeeId?: string;
  email: string | null;
  displayName: string | null;
  photoURL: string | null;
  phoneNumber: string | null;
  emailVerified: boolean;
  customClaims: CustomClaims;
}

export interface AuthState {
  user: AuthUser | null;
  isAuthenticated: boolean;
  isLoading: boolean;
  error: string | null;
}

export interface LoginCredentials {
  email: string;
  password: string;
}

export interface PhoneLoginCredentials {
  phoneNumber: string;
  otp: string;
}

export interface PasswordResetRequest {
  email: string;
}

export interface PasswordPolicy {
  minLength: number;
  requireUppercase: boolean;
  requireLowercase: boolean;
  requireNumbers: boolean;
  requireSymbols: boolean;
}

export const DEFAULT_PASSWORD_POLICY: PasswordPolicy = {
  minLength: 8,
  requireUppercase: true,
  requireLowercase: true,
  requireNumbers: true,
  requireSymbols: true,
};

// ── Role Hierarchy Rank Table (Admin > HR & Payroll Finance Manager > Branch Manager > Staff) ──
export const ROLE_HIERARCHY_RANK: Record<UserRole, number> = {
  admin: 100,
  hr_payroll_manager: 80,
  area_manager: 70,
  branch_manager: 60,
  credit_manager: 50,
  accountant: 45,
  auditor: 40,
  recovery_officer: 20,
  collection_agent: 10,
};

/**
 * Validates whether an actor can manage, edit, or provision a target user role.
 * Rule: Actors can ONLY manage roles strictly lower in hierarchy rank.
 * Rule: Nobody except Admin can manage Admin; non-admins cannot manage peers or superiors.
 */
export function canManageUser(actorRole: UserRole, targetRole: UserRole): boolean {
  if (actorRole === 'admin') {
    return true;
  }
  if (targetRole === 'admin' || targetRole === actorRole) {
    return false;
  }
  return (ROLE_HIERARCHY_RANK[actorRole] ?? 0) > (ROLE_HIERARCHY_RANK[targetRole] ?? 0);
}

/**
 * Determines if a role operates company-wide across ALL branches without branch scoping.
 */
export function isCompanyWideRole(role: UserRole): boolean {
  return role === 'admin' || role === 'hr_payroll_manager' || role === 'auditor';
}

/**
 * Determines whether the signed-in role has All-Branch Switch Access
 * (Admin, Area Manager, HR & Payroll Manager, Credit Manager,
 * or a Multi-Branch CRO assigned to 'ALL' / 'Corporate HQ').
 * Branch Managers remain strictly scoped to their own assigned branch.
 */
export function canSwitchAllBranches(
  role?: UserRole | string | null,
  branchId?: string | null,
  branchName?: string | null
): boolean {
  if (!role) return false;
  const normalized = role.toString().trim().toLowerCase();
  if (
    normalized === 'admin' ||
    normalized === 'super_admin' ||
    normalized === 'hr_payroll_manager' ||
    normalized === 'area_manager' ||
    normalized === 'credit_manager'
  ) {
    return true;
  }
  if (normalized === 'collection_agent') {
    const bId = (branchId || '').trim().toUpperCase();
    const bName = (branchName || '').trim().toLowerCase();
    return (
      bId === 'ALL' ||
      bName.includes('all branches') ||
      bName.includes('corporate hq')
    );
  }
  return false;
}

// Permission matrix per role (Centralized RBAC across institutional roles)
export const ROLE_PERMISSIONS: Record<UserRole, string[]> = {
  admin: [
    'company:manage',
    'branch:manage', 'branch:view',
    'employee:manage', 'employee:view', 'employee:create', 'employee:edit', 'employee:delete',
    'employee:doc_vault', 'employee:bgv', 'employee:type_tag', 'employee:cost_center',
    'employee:onboarding', 'employee:transfer', 'employee:documents', 'employee:performance',
    'employee:exit', 'employee:reports', 'employee:view_own',
    'employee.bank_edit', 'employee.bank_approve',
    'customer:manage', 'customer:view',
    'loan:manage', 'loan:view', 'loan:approve',
    'collection:manage', 'collection:view',
    'kyc:manage', 'kyc:verify',
    'report:all', 'report:export',
    'settings:manage',
    'audit:view',
    'dashboard:admin', 'dashboard:hr',
    'attendance:view', 'attendance:manage',
    'notification:manage',
    'daily_closing:manage',
    'print:manage',
    'payroll:ctc_manage', 'payroll:initiate', 'payroll.initiate', 'payroll:approve', 'payroll.approve',
    'payroll:prorata', 'payroll:payslip', 'payroll:bank_export', 'payroll:view', 'payroll:manage',
    'compliance:statutory_manage', 'compliance:calendar', 'compliance:tax_certs',
    'leave:configure', 'leave:approve_all', 'leave:first_approve', 'attendance:lop_linkage', 'leave:encashment', 'settlement:fnf_manage',
    'expense:finance_approve', 'expense:manager_approve', 'expense:gl_categorize', 'expense:tax_flags', 'expense:view',
    'hiring:sandbox', 'esop:view', 'ledger:payroll_view',
  ],
  hr_payroll_manager: [
    // 1. Centralized Employee Directory & Verification (NO creation/role/branch/offer issuance authority)
    'employee:manage', 'employee:view', 'employee:edit',
    'employee:doc_vault', 'employee:bgv', 'employee:type_tag', 'employee:cost_center',
    'employee:documents', 'employee:performance',
    'employee:exit', 'employee:reports', 'employee:view_own',
    'offer_letter:view', 'offer_letter:track',
    'employee.bank_edit', 'employee.bank_approve',
    // 2. Payroll & Compensation (Maker-Checker granular permissions)
    'payroll:ctc_manage', 'payroll:initiate', 'payroll.initiate', 'payroll:approve', 'payroll.approve',
    'payroll:prorata', 'payroll:payslip', 'payroll:bank_export', 'payroll:view',
    // 3. Statutory Compliance
    'compliance:statutory_manage', 'compliance:calendar', 'compliance:tax_certs',
    // 4. Attendance, Leave & Payouts (Company-wide HR Priority)
    'leave:configure', 'leave:approve_all', 'attendance:lop_linkage', 'leave:encashment', 'settlement:fnf_manage',
    'attendance:view', 'attendance:manage', 'attendance:mark', 'attendance:edit',
    'attendance:approve_corrections', 'attendance:manage_shifts', 'attendance:approve_leave',
    'attendance:approve_overtime', 'attendance:export', 'attendance:finalize_monthly',
    // 5. Expenses & Reimbursements (Final Finance step)
    'expense:finance_approve', 'expense:gl_categorize', 'expense:tax_flags', 'expense:view',
    // 6. Hiring Sandbox & ESOP Tracking
    'hiring:sandbox', 'esop:view',
    // 7. GL Ledger Read Access
    'ledger:payroll_view',
    // Customer Management & Cross-Verification (strictly read-only on customer/loan master data)
    'branch:view',
    'customer:view',
    'customer:cross_verify',
    'loan:view',
    'kyc:view',
    'report:customer', 'report:branch', 'report:all', 'report:export',
    'dashboard:hr',
    // DENIED: employee:create, employee:onboarding, employee:transfer, employee:assign_role,
    //         offer_letter:approve, offer_letter:generate, offer_letter:issue, offer_letter:revise,
    //         offer_letter:revoke, employee:activate, customer:manage, group:create, loan:create,
    //         loan:approve, loan:sanction, loan:disburse, collection:manage, collection:view,
    //         daily_closing:manage, daily_closing:view, print:manage, settings:manage,
    //         admin:manage, roles:configure, gl:manual_edit
  ],
  area_manager: [
    'branch:view', 'branch:manage',
    'employee:view',
    'customer:manage', 'customer:view',
    'loan:view', 'loan:approve',
    'collection:manage', 'collection:view',
    'kyc:view',
    'report:all', 'report:export',
    'dashboard:admin',
    'attendance:view',
    'audit:view',
    'daily_closing:manage',
    'print:manage',
  ],
  branch_manager: [
    'branch:view',
    'employee:view', 'employee:view_own', 'employee:exit_stage1',
    'customer:manage', 'customer:view',
    'loan:view', 'loan:approve',
    'collection:manage', 'collection:view',
    'kyc:view',
    'report:branch', 'report:export',
    'settings:branch',
    'dashboard:branch',
    'attendance:view', 'attendance:manage',
    'daily_closing:manage',
    'print:manage',
    // Branch Manager adjustments: first-level Manager step on leave and expenses
    'leave:first_approve',
    'expense:manager_approve',
    'expense:view',
    // STRICTLY DENIED: payroll:view, payroll:manage, salary:view, bank:view, hiring:sandbox
  ],
  credit_manager: [
    'customer:view',
    'kyc:verify', 'kyc:manage',
    'loan:recommend', 'loan:view', 'loan:approve',
    'collection:view',
    'report:branch',
    'dashboard:branch',
    'approvals:view',
  ],
  collection_agent: [
    'customer:register', 'customer:view',
    'collection:create', 'collection:view',
    'attendance:self',
    'dashboard:agent',
    'report:self',
  ],
  recovery_officer: [
    'customer:view',
    'collection:create', 'collection:view',
    'attendance:self',
    'dashboard:agent',
    'report:self',
    'recovery:manage',
  ],
  auditor: [
    'branch:view',
    'employee:view',
    'customer:view',
    'loan:view',
    'collection:view',
    'kyc:view',
    'report:all', 'report:export',
    'audit:view',
    'monitoring:view',
    'dashboard:admin',
    'attendance:view',
    'daily_closing:view',
  ],
  accountant: [
    'branch:view',
    'customer:view',
    'loan:view',
    'collection:view',
    'daily_closing:manage',
    'print:manage',
    'report:all', 'report:export',
    'dashboard:branch',
  ],
};

export function hasPermission(role: UserRole, permission: string): boolean {
  if (role === 'admin') return true;
  return ROLE_PERMISSIONS[role]?.includes(permission) ?? false;
}

export function isRolePermitted(userRole: UserRole | undefined, allowedRoles?: UserRole[]): boolean {
  if (userRole === 'admin') return true;
  if (!allowedRoles || allowedRoles.length === 0) return true;
  if (!userRole) return false;
  return allowedRoles.includes(userRole);
}

export const ROLE_LABELS: Record<UserRole, string> = {
  admin: 'Super Admin',
  hr_payroll_manager: 'HR & Payroll Finance Manager',
  area_manager: 'Area Manager',
  branch_manager: 'Branch Manager',
  credit_manager: 'Credit Manager',
  collection_agent: 'Customer Relationship Officer (CRO)',
  recovery_officer: 'Recovery Officer',
  auditor: 'Internal Auditor',
  accountant: 'Finance & Accounts Officer',
};

/**
 * Normalizes any role string (DB values, legacy codes, aliases) to a canonical UserRole.
 */
export function normalizeUserRole(role?: string | null): UserRole {
  if (!role) return 'branch_manager';
  const r = role.toString().trim().toUpperCase().replace(/[\s-]+/g, '_');
  if (r.includes('ADMIN') || r === 'SUPER_ADMIN' || r === 'ADMINISTRATOR' || r === 'SYSTEM_MASTER_AUTHORITY') return 'admin';
  if (r.includes('HR') || r.includes('PAYROLL')) return 'hr_payroll_manager';
  if (r.includes('CREDIT') || r.includes('UNDERWRIT') || r === 'CM') return 'credit_manager';
  if (r.includes('CRO') || r.includes('COLLECT') || r.includes('RECOVERY') || r === 'AGENT' || r === 'FIELD_AGENT') return 'collection_agent';
  if (r.includes('BRANCH') || r === 'BM' || r === 'BRANCH_HEAD') return 'branch_manager';
  if (r === 'AREA_MANAGER') return 'area_manager';
  if (r === 'AUDITOR') return 'auditor';
  if (r === 'ACCOUNTANT') return 'accountant';
  return (role.toLowerCase() as UserRole) || 'branch_manager';
}

/**
 * Returns true if the given role represents an Admin or Super Admin authority
 * using normalized role claims rather than usernames.
 */
export function isAdminOrSuperAdminRole(role?: UserRole | string | null): boolean {
  if (!role || !role.toString().trim()) return false;
  return normalizeUserRole(role) === 'admin';
}

/**
 * FD Lead Referral portal access is strictly for authorized branch & field roles
 * (Credit Manager, CRO, Branch Manager, Area Manager) and explicitly denied for Admin / Super Admin.
 */
export function canAccessFDLeadReferral(role?: UserRole | string | null): boolean {
  if (!role || !role.toString().trim()) return false;
  const normalized = normalizeUserRole(role);
  if (normalized === 'admin') return false;
  return (
    normalized === 'credit_manager' ||
    normalized === 'collection_agent' ||
    normalized === 'branch_manager' ||
    normalized === 'area_manager'
  );
}

/**
 * Returns true only when an explicit role resolves to Credit Manager (`credit_manager`).
 * Admin, Branch Manager, Area Manager, and empty/unassigned role values return false.
 */
export function isCreditManagerOnlyRole(role?: UserRole | string | null): boolean {
  if (!role || !role.toString().trim()) return false;
  return normalizeUserRole(role) === 'credit_manager';
}

/**
 * Returns true if the authenticated role is authorized for Daily Closing / Daily Branch Closing.
 * Explicitly returns false for HR & Payroll Finance Manager roles (unless future feature override is enabled).
 */
export function canRoleAccessDailyClosing(
  role?: UserRole | string | null,
  overrides?: { hrDailyClosingEnabled?: boolean }
): boolean {
  if (!role || !role.toString().trim()) return false;
  const normalized = normalizeUserRole(role);
  if (normalized === 'hr_payroll_manager') {
    return Boolean(overrides?.hrDailyClosingEnabled);
  }
  return (
    normalized === 'admin' ||
    normalized === 'area_manager' ||
    normalized === 'branch_manager' ||
    normalized === 'accountant' ||
    normalized === 'auditor'
  );
}

/**
 * Maps any role to its official authorized dashboard/landing route.
 */
export function getRoleLandingPath(role?: string | null): string {
  const normRole = normalizeUserRole(role);
  switch (normRole) {
    case 'admin':
    case 'area_manager':
    case 'hr_payroll_manager':
      return '/dashboard';
    case 'branch_manager':
    case 'accountant':
      return '/dashboard';
    case 'credit_manager':
    case 'auditor':
      return '/dashboard';
    case 'collection_agent':
    case 'recovery_officer':
      return '/collections';
    default:
      return '/dashboard';
  }
}

