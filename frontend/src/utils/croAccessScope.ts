// Canonical User-Level & Role-Level Access Scoping for Centers, Groups, Loans & Collections
// Ensures Field Officers / CROs only view and record entries for groups/centers assigned to them,
// while Branch Managers, Credit Managers, and Admins retain their branch/global visibility.

import type {
  BranchCollectionGroup,
  MonitoredCollection,
  MonitoredCustomer,
  MonitoredLoan,
} from '../services/monitoringDataService';
import { getStoredBranches } from '../services/branchService';
import { matchBranchId } from '../services/creditManagerService';

export interface ScopeActorLike {
  uid?: string | null;
  email?: string | null;
  displayName?: string | null;
  role?: string | null;
  employeeId?: string | null;
  branchId?: string | null;
  branchName?: string | null;
  customClaims?: {
    role?: string | null;
    branchId?: string | null;
    branchName?: string | null;
    employeeId?: string | null;
  } | null;
}

function norm(val?: string | null): string {
  return String(val || '').trim().toLowerCase();
}

export function getActorRole(actor?: ScopeActorLike | null): string {
  return norm(actor?.customClaims?.role || actor?.role);
}

/** True for Field Officers / CROs whose center/group/collection access must be restricted to their own assignments. */
export function isCroFieldOfficerRole(actor?: ScopeActorLike | null): boolean {
  const r = getActorRole(actor);
  return (
    r === 'collection_agent' ||
    r === 'cro' ||
    r === 'agent' ||
    r === 'field_officer' ||
    r === 'cre'
  );
}

export function getActorBranchClaim(actor?: ScopeActorLike | null, selectedBranchId?: string | null): string {
  if (!isCroFieldOfficerRole(actor) && selectedBranchId && selectedBranchId !== 'all') {
    return selectedBranchId;
  }
  return (
    (actor?.customClaims?.branchId || actor?.branchId || actor?.customClaims?.branchName || actor?.branchName || selectedBranchId || '')
      .toString()
      .trim()
  );
}

export function getCroIdentityTokens(actor?: ScopeActorLike | null): Set<string> {
  const tokens = new Set<string>();
  const add = (v?: string | null) => {
    const clean = norm(v);
    if (clean) tokens.add(clean);
  };
  add(actor?.employeeId);
  add(actor?.customClaims?.employeeId);
  add(actor?.uid);
  add(actor?.displayName);
  if (actor?.email) {
    add(actor.email);
    const localPart = actor.email.split('@')[0];
    if (localPart) add(localPart);
  }
  return tokens;
}

export function isGroupAssignedToCro(
  group: Pick<BranchCollectionGroup, 'assignedEmployeeId' | 'assignedEmployeeName'>,
  croTokens: Set<string>
): boolean {
  if (croTokens.size === 0) return false;
  const empId = norm(group.assignedEmployeeId);
  const empName = norm(group.assignedEmployeeName);
  return Boolean((empId && croTokens.has(empId)) || (empName && croTokens.has(empName)));
}

export function filterByBranchIfScoped<T extends { branchId?: string; branchName?: string }>(
  items: T[],
  branchFilter?: string | null
): T[] {
  const b = norm(branchFilter);
  if (!b || b === 'all') return items;
  const branches = getStoredBranches();
  const matchedBranch = branches.find(
    (br) =>
      norm(br.id) === b ||
      norm(br.name) === b ||
      (br.code ? norm(br.code) === b : false) ||
      matchBranchId(b, br.id)
  );
  const validTokens = new Set<string>(
    [b, norm(matchedBranch?.id), norm(matchedBranch?.code), norm(matchedBranch?.name)].filter(Boolean)
  );
  return items.filter((item) => {
    if (!item) return false;
    const itemId = norm(item.branchId);
    const itemName = norm(item.branchName);
    if (validTokens.has(itemId) || validTokens.has(itemName)) return true;
    for (const tk of validTokens) {
      if (itemId && matchBranchId(tk, itemId)) return true;
    }
    return false;
  });
}

export interface CroAccessIndex {
  isCro: boolean;
  tokens: Set<string>;
  allowedGroupIds: Set<string>;
  allowedGroupNames: Set<string>;
  registeredGroupIds: Set<string>;
  registeredGroupNames: Set<string>;
}

export function buildCroAccessIndex(
  allGroups: BranchCollectionGroup[],
  actor?: ScopeActorLike | null
): CroAccessIndex {
  const isCro = isCroFieldOfficerRole(actor);
  const tokens = getCroIdentityTokens(actor);
  const allowedGroupIds = new Set<string>();
  const allowedGroupNames = new Set<string>();
  const registeredGroupIds = new Set<string>();
  const registeredGroupNames = new Set<string>();

  for (const g of allGroups) {
    if (!g) continue;
    const gId = norm(g.id);
    const gName = norm(g.name);
    if (gId) registeredGroupIds.add(gId);
    if (gName) registeredGroupNames.add(gName);
    if (!isCro || isGroupAssignedToCro(g, tokens)) {
      if (gId) allowedGroupIds.add(gId);
      if (gName) allowedGroupNames.add(gName);
    }
  }

  return {
    isCro,
    tokens,
    allowedGroupIds,
    allowedGroupNames,
    registeredGroupIds,
    registeredGroupNames,
  };
}

export function filterGroupsForActor(
  groups: BranchCollectionGroup[],
  actor?: ScopeActorLike | null
): BranchCollectionGroup[] {
  if (!isCroFieldOfficerRole(actor)) return groups;
  const tokens = getCroIdentityTokens(actor);
  return groups.filter((g) => Boolean(g) && isGroupAssignedToCro(g, tokens));
}

function extractGroupCodeNorm(raw?: string | null): string {
  const clean = norm(raw);
  if (!clean) return '';
  const parenMatch = /^([a-z0-9_-]+)\s*\(/i.exec(clean);
  if (parenMatch) return parenMatch[1].trim();
  const dashMatch = /^([a-z0-9_-]+)\s*[-—]\s*/i.exec(clean);
  if (dashMatch) return dashMatch[1].trim();
  return clean;
}

export function filterCustomersForActor(
  customers: MonitoredCustomer[],
  allGroups: BranchCollectionGroup[],
  actor?: ScopeActorLike | null
): MonitoredCustomer[] {
  const idx = buildCroAccessIndex(allGroups, actor);
  if (!idx.isCro) return customers;

  return customers.filter((cust) => {
    if (!cust) return false;
    const gId = norm(cust.groupId);
    const gCode = extractGroupCodeNorm(cust.groupId) || extractGroupCodeNorm(cust.groupName);
    const gName = norm(cust.groupName);
    if ((gId && idx.allowedGroupIds.has(gId)) || (gCode && idx.allowedGroupIds.has(gCode))) return true;
    if (gName && idx.allowedGroupNames.has(gName)) return true;

    // If customer belongs to a registered group assigned to ANOTHER CRO, block access
    if (
      (gId && idx.registeredGroupIds.has(gId)) ||
      (gCode && idx.registeredGroupIds.has(gCode)) ||
      (gName && idx.registeredGroupNames.has(gName))
    ) {
      return false;
    }

    // Fallback for ungrouped customers: match explicit owner fields
    const anyCust = cust as any;
    const ownerTokens = [
      norm(anyCust.assignedEmployeeId),
      norm(anyCust.assignedEmployeeName),
      norm(anyCust.createdById),
      norm(anyCust.createdBy),
      norm(anyCust.agentId),
      norm(anyCust.agentName),
    ].filter(Boolean);
    return ownerTokens.some((t) => idx.tokens.has(t));
  });
}

export function filterCollectionsForActor(
  collections: MonitoredCollection[],
  allGroups: BranchCollectionGroup[],
  actor?: ScopeActorLike | null,
  scopedCustomers?: MonitoredCustomer[]
): MonitoredCollection[] {
  const idx = buildCroAccessIndex(allGroups, actor);
  if (!idx.isCro) return collections;

  const allowedCustIds = new Set(
    (scopedCustomers || []).map((c) => norm(c.id)).filter(Boolean)
  );

  return collections.filter((col) => {
    if (!col) return false;
    const gId = norm(col.groupId);
    const gName = norm(col.groupName);

    if (gId && idx.allowedGroupIds.has(gId)) return true;
    if (gName && idx.allowedGroupNames.has(gName)) return true;

    // If collection belongs to a group owned by ANOTHER CRO, strictly deny
    if (
      (gId && idx.registeredGroupIds.has(gId)) ||
      (gName && idx.registeredGroupNames.has(gName))
    ) {
      return false;
    }

    const custId = norm(col.customerId);
    if (custId && allowedCustIds.has(custId)) return true;

    const aId = norm(col.agentId);
    const aName = norm(col.agentName);
    return Boolean((aId && idx.tokens.has(aId)) || (aName && idx.tokens.has(aName)));
  });
}

export function filterLoansForActor(
  loans: MonitoredLoan[],
  scopedCustomers: MonitoredCustomer[],
  allGroups: BranchCollectionGroup[],
  actor?: ScopeActorLike | null
): MonitoredLoan[] {
  const idx = buildCroAccessIndex(allGroups, actor);
  if (!idx.isCro) return loans;

  const allowedCustomerIds = new Set(
    scopedCustomers.map((c) => norm(c.id)).filter(Boolean)
  );

  return loans.filter((loan) => {
    if (!loan) return false;
    const cId = norm(loan.customerId);
    if (cId && allowedCustomerIds.has(cId)) return true;

    const anyLoan = loan as any;
    const gId = norm(anyLoan.groupId);
    const gName = norm(anyLoan.groupName);
    if (gId && idx.allowedGroupIds.has(gId)) return true;
    if (gName && idx.allowedGroupNames.has(gName)) return true;

    if (
      (gId && idx.registeredGroupIds.has(gId)) ||
      (gName && idx.registeredGroupNames.has(gName))
    ) {
      return false;
    }

    const ownerTokens = [
      norm(anyLoan.assignedEmployeeId),
      norm(anyLoan.agentId),
      norm(anyLoan.agentName),
    ].filter(Boolean);
    return ownerTokens.some((t) => idx.tokens.has(t));
  });
}
