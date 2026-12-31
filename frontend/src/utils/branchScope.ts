// ──────────────────────────────────────────────────
// Golden Leaf Finance — Centralized Branch Viewing Scope & Module Pending Counts
// Explicit 'ALL' vs 'SINGLE' viewing mode synchronized across Global Header & Loan Modules
// Never uses 'all' as a physical transaction branchId
// ──────────────────────────────────────────────────

import { getStoredBranches, type DetailedBranch } from '../services/branchService';
import { creditManagerService, matchBranchId } from '../services/creditManagerService';
import { goldLoanService } from '../services/goldLoanService';
import { businessLoanService } from '../services/businessLoanService';
import { canSwitchAllBranches, type AuthUser } from '../types/auth.types';

export type BranchViewMode = 'ALL' | 'SINGLE';
export type BranchPendingSource = 'group' | 'gold' | 'business' | 'all' | 'none';

export const GOLD_PENDING_STATUSES = new Set<string>([
  'APPRAISED_AWAITING_VAULT',
  'BM_APPROVED_PENDING_ADMIN',
  'ADMIN_APPROVED_PENDING_BM_FINAL',
  'READY_FOR_DISPOSAL',
  'VAULT_LOCKED_PENDING_UTR',
  'REDEMPTION_PENDING_ADMIN',
]);

export const BUSINESS_PENDING_STATUSES = new Set<string>([
  'SUBMITTED_BY_CRO',
  'CM_VERIFIED_PENDING_BM',
  'RETURNED_TO_CRO',
  'BM_APPROVED_PENDING_ADMIN',
  'READY_FOR_DISPOSAL',
]);

export function isAllBranchesValue(branchId?: string | null): boolean {
  return String(branchId || '').trim().toLowerCase() === 'all';
}

export function getUserRoleAndBranchClaims(user?: AuthUser | null): {
  role: string;
  branchId: string;
  branchName: string;
  homeBranchId: string;
  homeBranchName: string;
  canSwitchAll: boolean;
} {
  const role = String(user?.customClaims?.role || (user as any)?.role || '').trim();
  const branchId = String(user?.customClaims?.branchId || (user as any)?.branchId || '').trim();
  const branchName = String(user?.customClaims?.branchName || (user as any)?.branchName || '').trim();
  const homeBranchId = String(user?.customClaims?.homeBranchId || branchId || '').trim();
  const homeBranchName = String(user?.customClaims?.homeBranchName || branchName || '').trim();
  const canSwitchAll = canSwitchAllBranches(role, homeBranchId || branchId, homeBranchName || branchName);
  return { role, branchId, branchName, homeBranchId, homeBranchName, canSwitchAll };
}

export function getAuthorizedBranchesForUser(
  user?: AuthUser | null,
  allBranches: DetailedBranch[] = getStoredBranches()
): DetailedBranch[] {
  const { canSwitchAll, homeBranchId, homeBranchName } = getUserRoleAndBranchClaims(user);
  if (canSwitchAll) {
    return allBranches;
  }
  const target = homeBranchId || homeBranchName;
  if (!target) return [];
  const matched = allBranches.filter(
    (b) =>
      matchBranchId(target, b.id) ||
      (b.code ? matchBranchId(target, b.code) : false) ||
      matchBranchId(target, b.name)
  );
  if (matched.length > 0) return matched;
  return [
    {
      ...(allBranches[0] || ({} as DetailedBranch)),
      id: homeBranchId || target,
      code: homeBranchId || target,
      name: homeBranchName || homeBranchId || target,
      status: 'Active',
    },
  ];
}

export function resolveBranchViewMode(
  branchId?: string | null,
  user?: AuthUser | null
): BranchViewMode {
  const { canSwitchAll } = getUserRoleAndBranchClaims(user);
  if (!canSwitchAll) return 'SINGLE';
  if (!branchId || isAllBranchesValue(branchId)) return 'ALL';
  return 'SINGLE';
}

export function findBranchByToken(
  token?: string | null,
  branches: DetailedBranch[] = getStoredBranches()
): DetailedBranch | undefined {
  if (!token || isAllBranchesValue(token)) return undefined;
  const clean = token.trim().toLowerCase();
  return (
    branches.find(
      (b) =>
        b.id.trim().toLowerCase() === clean ||
        (b.code || '').trim().toLowerCase() === clean ||
        b.name.trim().toLowerCase() === clean
    ) ||
    branches.find(
      (b) =>
        matchBranchId(token, b.id) ||
        (b.code ? matchBranchId(token, b.code) : false) ||
        matchBranchId(token, b.name)
    )
  );
}

/**
 * Resolves the effective viewing branch ID ('all' or canonical physical branch.id).
 * For multi-branch roles, never silently falls back from 'all' to homeBranchId.
 * For branch-locked roles (BM / single-branch CRO), strictly enforces assigned home branch.
 */
export function resolveEffectiveBranchId(
  selectedBranchId?: string | null,
  user?: AuthUser | null,
  branches: DetailedBranch[] = getStoredBranches()
): string | null {
  const { canSwitchAll, branchId, homeBranchId, homeBranchName } = getUserRoleAndBranchClaims(user);

  if (!canSwitchAll) {
    const lockedClaim = homeBranchId || branchId || homeBranchName;
    const matched = findBranchByToken(lockedClaim, branches);
    return matched?.id || lockedClaim || branches[0]?.id || null;
  }

  if (isAllBranchesValue(selectedBranchId) || (!selectedBranchId && isAllBranchesValue(branchId))) {
    return 'all';
  }

  if (selectedBranchId && selectedBranchId.trim()) {
    return findBranchByToken(selectedBranchId, branches)?.id || selectedBranchId.trim();
  }

  // Multi-branch users with no explicit single branch selected default to consolidated ALL view
  return 'all';
}

/**
 * Resolves a physical operating branch ID suitable for writing transactions (appraisal, loan origination, vault).
 * Returns '' when viewing in consolidated 'all' mode so UI prompts the user to select an operating branch.
 */
export function resolvePhysicalOperatingBranchId(
  selectedBranchId?: string | null,
  user?: AuthUser | null,
  branches: DetailedBranch[] = getStoredBranches()
): string {
  const effective = resolveEffectiveBranchId(selectedBranchId, user, branches);
  if (!effective || isAllBranchesValue(effective)) {
    const { canSwitchAll, homeBranchId, branchId } = getUserRoleAndBranchClaims(user);
    if (!canSwitchAll) {
      const fallback = homeBranchId || branchId;
      return findBranchByToken(fallback, branches)?.id || fallback || '';
    }
    return '';
  }
  return findBranchByToken(effective, branches)?.id || effective;
}

export function getBranchScopeCacheKey(
  prefix: string,
  viewMode: BranchViewMode,
  branchId?: string | null
): string {
  const scopePart = viewMode === 'ALL' ? 'ALL' : String(branchId || 'UNKNOWN').trim().toUpperCase();
  return `${prefix}:${viewMode}:${scopePart}`;
}

export function getBranchDisplayText(
  branchId?: string | null,
  branches: DetailedBranch[] = getStoredBranches(),
  user?: AuthUser | null
): string {
  const effective = resolveEffectiveBranchId(branchId, user, branches);
  if (isAllBranchesValue(effective)) {
    return 'All Branches';
  }
  const matched = findBranchByToken(effective, branches);
  if (matched) {
    return matched.code ? `${matched.name} (${matched.code})` : matched.name;
  }
  return effective || 'Assigned Branch';
}

export function formatBranchLabel(
  branchId?: string | null,
  fallbackName?: string | null,
  branches: DetailedBranch[] = getStoredBranches()
): { name: string; code: string; display: string } {
  if (isAllBranchesValue(branchId)) {
    return { name: 'All Branches', code: 'ALL', display: 'All Branches' };
  }
  const matched = findBranchByToken(branchId, branches) || findBranchByToken(fallbackName, branches);
  if (matched) {
    const code = matched.code || '';
    return {
      name: matched.name,
      code,
      display: code ? `${matched.name} (${code})` : matched.name,
    };
  }
  const name = fallbackName || branchId || 'Assigned Branch';
  return { name, code: '', display: name };
}

/**
 * Computes strictly module-scoped pending application counts keyed by canonical DetailedBranch.id.
 * Prevents Group Loan CRO applicant counts from bleeding into Gold Loan or Business Loan selectors.
 */
export function computeBranchPendingCounts(
  source: BranchPendingSource,
  branches: DetailedBranch[] = getStoredBranches()
): { byBranchId: Map<string, number>; total: number } {
  const byBranchId = new Map<string, number>();
  const bump = (rawBranchId?: string | null, rawBranchName?: string | null) => {
    const target =
      findBranchByToken(rawBranchId, branches) || findBranchByToken(rawBranchName, branches);
    if (target) {
      byBranchId.set(target.id, (byBranchId.get(target.id) || 0) + 1);
    }
  };

  if (source === 'none') {
    return { byBranchId, total: 0 };
  }

  if (source === 'group' || source === 'all') {
    const applicants = creditManagerService.getApplicants();
    applicants.forEach((app) => {
      if (!app) return;
      // Exclude Business Loan records mirrored into creditManagerService so counts stay module-accurate
      if (String(app.id || '').startsWith('GLF-BL-') || app.loanProduct === 'Business Loan') return;
      const isRejected =
        String(app.finalApprovalStatus || '').toLowerCase() === 'rejected' ||
        String(app.branchManagerApprovalStatus || '').toLowerCase() === 'rejected' ||
        String(app.customerVerificationStatus || '').toLowerCase() === 'rejected' ||
        String(app.kycStatus || '').toLowerCase() === 'rejected';
      if (isRejected) return;
      const isPending =
        app.finalApprovalStatus === 'Pending' ||
        app.branchManagerApprovalStatus === 'Pending' ||
        app.kycStatus === 'Pending' ||
        app.customerVerificationStatus === 'Pending';
      if (!isPending) return;
      bump(app.branchId, (app as any).branchName);
    });
  }

  if (source === 'gold' || source === 'all') {
    const goldLoans = goldLoanService.getLoans();
    goldLoans.forEach((gl) => {
      if (GOLD_PENDING_STATUSES.has(gl.status)) {
        bump(gl.branchId, gl.branchName);
      }
    });
    const goldRefs = goldLoanService.getCroReferrals();
    goldRefs.forEach((r) => {
      if (r.status === 'PENDING') {
        bump(r.branchId, undefined);
      }
    });
  }

  if (source === 'business' || source === 'all') {
    const bizLoans = businessLoanService.getLoans();
    bizLoans.forEach((bl) => {
      if (BUSINESS_PENDING_STATUSES.has(bl.status)) {
        bump(bl.branchId, bl.branchName);
      }
    });
  }

  let total = 0;
  for (const v of byBranchId.values()) total += v;
  return { byBranchId, total };
}
