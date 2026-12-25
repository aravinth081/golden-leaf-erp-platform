// ──────────────────────────────────────────────────
// Golden Leaf Finance — Single-Source-of-Truth Sidebar Active State Resolver
// Resolves at most one active parent menu and optional active sub-item strictly
// from the current router location (pathname + search) across all user roles.
// ──────────────────────────────────────────────────

import type { UserRole } from '../types';

export interface SidebarSubItemSpec {
  path: string;
  label: string;
  roles: UserRole[];
}

export interface SidebarNavItemSpec {
  path: string;
  label: string;
  roles: UserRole[];
  subItems?: SidebarSubItemSpec[];
}

export interface ActiveSidebarTarget {
  parentKey: string | null;
  subPath: string | null;
}

export const UNIFIED_VERIFICATION_PATHS = [
  '/verification/customer',
  '/verification/kyc',
  '/verification/docs',
  '/verification/recommend',
  '/verification/approval',
];

const NON_PREFIX_LEAF_PATHS = new Set([
  '/client',
  '/collections',
  '/reports',
  '/admin/monitoring',
]);

export function getSidebarItemKey(item: Pick<SidebarNavItemSpec, 'path' | 'label'>): string {
  return `${item.path}::${item.label}`;
}

function normalizePathname(pathname: string): string {
  if (!pathname || pathname === '/') return '/';
  return pathname.endsWith('/') ? pathname.slice(0, -1) : pathname;
}

function scoreRouteMatch(
  candidatePath: string,
  currentPathname: string,
  currentSearch: string,
  allowPrefix: boolean
): number {
  const [rawTargetPathname, rawTargetSearch = ''] = candidatePath.split('?');
  const targetPathname = normalizePathname(rawTargetPathname);
  const normCurrentPath = normalizePathname(currentPathname);

  if (
    targetPathname === '/verification/customer' &&
    !rawTargetSearch &&
    UNIFIED_VERIFICATION_PATHS.includes(normCurrentPath)
  ) {
    return 500 + targetPathname.length;
  }

  if (rawTargetSearch) {
    if (normCurrentPath !== targetPathname) return 0;
    const targetParams = new URLSearchParams(rawTargetSearch);
    const currentParams = new URLSearchParams(currentSearch);
    for (const [key, value] of targetParams.entries()) {
      if (currentParams.get(key) !== value) return 0;
    }
    return 1000 + targetPathname.length + rawTargetSearch.length;
  }

  if (normCurrentPath === targetPathname) {
    return 500 + targetPathname.length;
  }

  if (
    allowPrefix &&
    targetPathname !== '/' &&
    targetPathname !== '/dashboard' &&
    normCurrentPath.startsWith(`${targetPathname}/`)
  ) {
    return 100 + targetPathname.length;
  }

  return 0;
}

/**
 * Computes the single canonical active parent key and sub-item path strictly
 * from the current URL so multiple sidebar sections or subsections are never
 * highlighted simultaneously.
 */
export function resolveActiveSidebarTarget(
  visibleItems: SidebarNavItemSpec[],
  userRole: UserRole | undefined,
  isAdminSession: boolean,
  currentPathname: string,
  currentSearch: string
): ActiveSidebarTarget {
  let bestScore = 0;
  let bestTarget: ActiveSidebarTarget = { parentKey: null, subPath: null };

  for (const item of visibleItems) {
    const parentKey = getSidebarItemKey(item);
    const visibleSubs = (item.subItems || []).filter(
      (sub) =>
        Boolean(userRole) &&
        sub.roles.includes(userRole!) &&
        !(isAdminSession && sub.path === '/fixed-deposits/referral')
    );

    if (visibleSubs.length > 0) {
      for (const sub of visibleSubs) {
        const score = scoreRouteMatch(sub.path, currentPathname, currentSearch, true);
        if (score > bestScore) {
          bestScore = score;
          bestTarget = { parentKey, subPath: sub.path };
        }
      }
      continue;
    }

    const allowPrefix = !NON_PREFIX_LEAF_PATHS.has(item.path);
    const leafScore = scoreRouteMatch(item.path, currentPathname, currentSearch, allowPrefix);
    if (leafScore > bestScore) {
      bestScore = leafScore;
      bestTarget = { parentKey, subPath: null };
    }
  }

  return bestTarget;
}
