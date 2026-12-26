// ──────────────────────────────────────────────────
// Golden Leaf Finance — Role-Based Feature Flags
// Allows safe disabling & future re-enabling of modules per role
// without destroying source code, routes, services, or historical data.
// ──────────────────────────────────────────────────

import { normalizeUserRole, type UserRole } from '../types/auth.types';

export interface RoleFeatureFlagOverrides {
  hrDailyClosingEnabled?: boolean;
}

export const ROLE_FEATURE_FLAGS = {
  /**
   * Daily Branch Closing / EOD Closing feature for HR & HR Payroll Finance Manager.
   * Disabled by default per institutional separation of HR vs Branch Treasury operations.
   * Flip to `true` (or pass `{ hrDailyClosingEnabled: true }` in tests/config) to safely restore.
   */
  hrDailyClosingEnabled: false,
} as const;

const DAILY_CLOSING_AUTHORIZED_ROLES = new Set<UserRole>([
  'admin',
  'area_manager',
  'branch_manager',
  'accountant',
  'auditor',
]);

/**
 * Evaluates strictly from the authenticated role claim (never from employee/display names
 * such as VINAYAGAM) whether Daily Closing / Daily Branch Closing is enabled.
 */
export function isDailyClosingEnabledForRole(
  role?: UserRole | string | null,
  overrides?: RoleFeatureFlagOverrides
): boolean {
  if (!role || !String(role).trim()) return false;
  const normalized = normalizeUserRole(role);

  if (normalized === 'hr_payroll_manager') {
    return Boolean(overrides?.hrDailyClosingEnabled ?? ROLE_FEATURE_FLAGS.hrDailyClosingEnabled);
  }

  return DAILY_CLOSING_AUTHORIZED_ROLES.has(normalized);
}

/**
 * Throws 403 Forbidden if the role does not have Daily Closing feature access.
 */
export function assertDailyClosingAccessForRole(
  role?: UserRole | string | null,
  actionName: string = 'Daily Branch Closing',
  overrides?: RoleFeatureFlagOverrides
): void {
  if (!isDailyClosingEnabledForRole(role, overrides)) {
    throw new Error(
      `403 Forbidden: Role [${role || 'unknown'}] does not have permission for [${actionName}].`
    );
  }
}

const CLOSING_NOTIFICATION_PATTERN =
  /daily[\s_-]*closing|branch[\s_-]*closing|eod[\s_-]*closing|end[\s_-]*of[\s_-]*day[\s_-]*closing|business[\s_-]*day[\s_-]*not[\s_-]*closed|closing[\s_-]*approval|closing[\s_-]*reminder/i;

/**
 * Filters out Daily Closing / EOD Closing reminders & alerts for roles where Daily Closing is disabled,
 * preserving historical notification records cleanly for authorized roles.
 */
export function filterClosingNotificationsForRole<
  T extends { eventType?: string; title?: string; message?: string; targetPath?: string }
>(notifications: T[], role?: UserRole | string | null, overrides?: RoleFeatureFlagOverrides): T[] {
  if (isDailyClosingEnabledForRole(role, overrides)) {
    return notifications;
  }
  return notifications.filter((item) => {
    const hay = `${item.eventType || ''} ${item.title || ''} ${item.message || ''} ${item.targetPath || ''}`;
    return !CLOSING_NOTIFICATION_PATTERN.test(hay);
  });
}
