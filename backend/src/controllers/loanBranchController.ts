// ──────────────────────────────────────────────────
// Golden Leaf Finance — Multi-Branch Loan Query, Aggregation & Safety Controller
// Enforces explicit ALL vs SINGLE viewing scopes, module-isolated pending counts,
// pagination/search filtering, and strict physical-branch validation on mutations.
// ──────────────────────────────────────────────────

import type { Response } from 'express';
import type { AuthenticatedRequest, AuthenticatedUser } from '../middleware/authMiddleware';
import {
  calculateLoanFinancialsFromSlab,
  markSlabReferencedByLoanBackend,
  resolveActiveRateSlabBackend,
  type RateRepaymentFrequency,
  type RateTenureUnit,
} from './loanRateConfigController';

export type BackendLoanModule = 'gold' | 'business' | 'group';

export interface BackendBranchMeta {
  id: string;
  code: string;
  name: string;
  status: 'Active' | 'Inactive';
}

export interface BackendGoldLoanSummaryItem {
  id: string;
  packetId: string;
  branchId: string;
  branchName: string;
  branchCode: string;
  customerName: string;
  customerMobile: string;
  grossWeightGrams: number;
  netWeightGrams: number;
  sanctionedAmount: number;
  interestRateAnnual: number;
  safeLocation: { safeNumber: string; rackCabinet: string; traySlot: string };
  status: string;
  approvalStatus: string;
  createdAtIso: string;
}

export interface BackendBusinessLoanSummaryItem {
  id: string;
  branchId: string;
  branchName: string;
  branchCode: string;
  customerName: string;
  businessName: string;
  primaryMobile: string;
  originatingCroName: string;
  sanctionedAmount: number;
  collectedAmount: number;
  todayCollectedAmount: number;
  pendingBalanceAmount: number;
  status: string;
  approvalStatus: string;
  createdAtIso: string;
}

export interface BackendGroupLoanSummaryItem {
  id: string;
  groupName: string;
  branchId: string;
  branchName: string;
  branchCode: string;
  memberCount: number;
  pendingApplications: number;
  status: string;
  createdAtIso: string;
}

export interface BackendCollectionSummaryItem {
  id: string;
  customerId: string;
  customerName: string;
  customerPhone?: string;
  loanId: string;
  installment?: string;
  groupId?: string;
  groupName?: string;
  area?: string;
  areaRoute?: string;
  agentName: string;
  dueAmount: number;
  expectedAmount?: number;
  collectedAmount: number;
  status: 'collected' | 'pending' | 'partial' | 'advance' | 'nc' | 'delayed';
  delayedDays?: number;
  ncReasonCode?: string;
  ncRemarks?: string;
  paymentMode?: string;
  receiptNumber?: string;
  date: string;
  time?: string;
  branchId: string;
  branchName: string;
  branchCode?: string;
  geoLocation?: string;
}

const DEFAULT_BRANCHES: BackendBranchMeta[] = [
  { id: 'BR-01', code: 'GL-BR-001', name: 'Main Branch - Anna Nagar', status: 'Active' },
  { id: 'BR-6805', code: 'GL-BR-002', name: 'GOBI MAIN BRANCH', status: 'Active' },
  { id: 'BR-03', code: 'GL-BR-003', name: 'SATHYAMANGALAM', status: 'Active' },
  { id: 'BR-04', code: 'GL-BR-004', name: 'KARUR BRANCH', status: 'Active' },
];

const goldLoanRecords: BackendGoldLoanSummaryItem[] = [];
const businessLoanRecords: BackendBusinessLoanSummaryItem[] = [];
const groupLoanRecords: BackendGroupLoanSummaryItem[] = [];
const collectionRecords: BackendCollectionSummaryItem[] = [];

export function seedCollectionRecordsForTest(records: BackendCollectionSummaryItem[]): void {
  collectionRecords.length = 0;
  collectionRecords.push(...records);
}

export function getCollectionRecordsForTest(): BackendCollectionSummaryItem[] {
  return [...collectionRecords];
}

const MULTI_BRANCH_ROLES = new Set([
  'admin',
  'super_admin',
  'administrator',
  'hr_payroll_manager',
  'hr',
  'area_manager',
  'credit_manager',
  'auditor',
]);

export function normalizeBackendRole(role?: string | null): string {
  return String(role || '')
    .trim()
    .toLowerCase()
    .replace(/[\s-]+/g, '_');
}

export function canAccessAllBranchesBackend(role?: string | null): boolean {
  return MULTI_BRANCH_ROLES.has(normalizeBackendRole(role));
}

export function matchBackendBranchToken(
  token?: string | null,
  branches: BackendBranchMeta[] = DEFAULT_BRANCHES
): BackendBranchMeta | undefined {
  const clean = String(token || '').trim().toLowerCase();
  if (!clean || clean === 'all') return undefined;
  return branches.find(
    (b) =>
      b.id.trim().toLowerCase() === clean ||
      b.code.trim().toLowerCase() === clean ||
      b.name.trim().toLowerCase() === clean
  );
}

export function resolveBackendBranchScope(
  user: AuthenticatedUser | undefined,
  requestedBranchId?: string | null,
  branches: BackendBranchMeta[] = DEFAULT_BRANCHES
):
  | {
      allowed: true;
      viewMode: 'ALL' | 'SINGLE';
      requestedScope: string;
      branchIds: string[];
    }
  | {
      allowed: false;
      status: number;
      error: string;
    } {
  if (!user) {
    return { allowed: false, status: 401, error: '401 Unauthorized: Authentication required.' };
  }

  const activeBranches = branches.filter((b) => b.status === 'Active');
  const rawReq = String(requestedBranchId || '').trim();
  const isAllReq = !rawReq || rawReq.toLowerCase() === 'all';

  if (!canAccessAllBranchesBackend(user.role)) {
    const userBranchMeta = matchBackendBranchToken(user.branchId, activeBranches);
    const assignedBranchId = userBranchMeta?.id || String(user.branchId || '').trim();
    if (!assignedBranchId) {
      return {
        allowed: false,
        status: 403,
        error: '403 Forbidden: No assigned branch configured on account.',
      };
    }
    if (rawReq && rawReq.toLowerCase() === 'all') {
      return {
        allowed: false,
        status: 403,
        error: '403 Forbidden: All Branches consolidated access is not permitted for your role.',
      };
    }
    if (rawReq) {
      const reqMeta = matchBackendBranchToken(rawReq, activeBranches);
      const normalizedReq = reqMeta?.id || rawReq;
      if (normalizedReq.toLowerCase() !== assignedBranchId.toLowerCase()) {
        return {
          allowed: false,
          status: 403,
          error: '403 Forbidden: Cannot access loan records outside your assigned branch.',
        };
      }
    }
    return {
      allowed: true,
      viewMode: 'SINGLE',
      requestedScope: assignedBranchId,
      branchIds: [assignedBranchId],
    };
  }

  if (isAllReq) {
    return {
      allowed: true,
      viewMode: 'ALL',
      requestedScope: 'all',
      branchIds: activeBranches.map((b) => b.id),
    };
  }

  const matched = matchBackendBranchToken(rawReq, activeBranches);
  if (!matched) {
    return {
      allowed: false,
      status: 404,
      error: `404 Not Found: Branch [${rawReq}] does not exist or is inactive.`,
    };
  }

  return {
    allowed: true,
    viewMode: 'SINGLE',
    requestedScope: matched.id,
    branchIds: [matched.id],
  };
}

export function validatePhysicalOperatingBranchForMutation(
  user: AuthenticatedUser | undefined,
  rawBranchId?: string | null,
  branches: BackendBranchMeta[] = DEFAULT_BRANCHES
):
  | { ok: true; branch: BackendBranchMeta }
  | { ok: false; status: number; error: string } {
  if (!user) {
    return { ok: false, status: 401, error: '401 Unauthorized: Authentication required.' };
  }
  const token = String(rawBranchId || '').trim();
  if (!token || token.toLowerCase() === 'all') {
    return {
      ok: false,
      status: 400,
      error:
        '400 Bad Request: A valid physical operating branchId is required for loan/vault mutations (All Branches is a viewing scope only).',
    };
  }

  const matched = matchBackendBranchToken(token, branches);
  if (!matched) {
    return {
      ok: false,
      status: 400,
      error: `400 Bad Request: Unrecognized physical operating branch [${token}].`,
    };
  }

  if (!canAccessAllBranchesBackend(user.role)) {
    const userBranch = matchBackendBranchToken(user.branchId, branches);
    if (!userBranch || userBranch.id !== matched.id) {
      return {
        ok: false,
        status: 403,
        error: '403 Forbidden: Cannot originate or mutate loans outside your assigned branch.',
      };
    }
  }

  return { ok: true, branch: matched };
}

function paginateItems<T>(items: T[], pageRaw: unknown, limitRaw: unknown) {
  const page = Math.max(1, Number.parseInt(String(pageRaw || '1'), 10) || 1);
  const limit = Math.min(200, Math.max(1, Number.parseInt(String(limitRaw || '25'), 10) || 25));
  const total = items.length;
  const totalPages = Math.max(1, Math.ceil(total / limit));
  const safePage = Math.min(page, totalPages);
  const offset = (safePage - 1) * limit;
  return {
    items: items.slice(offset, offset + limit),
    pagination: { page: safePage, limit, total, totalPages },
  };
}

export function getAuthorizedBranchesHandler(req: AuthenticatedRequest, res: Response): void {
  if (!req.user) {
    res.status(401).json({ success: false, error: '401 Unauthorized: Authentication required.' });
    return;
  }
  const canAll = canAccessAllBranchesBackend(req.user.role);
  const visibleBranches = canAll
    ? DEFAULT_BRANCHES
    : DEFAULT_BRANCHES.filter((b) => {
        const userB = matchBackendBranchToken(req.user?.branchId, DEFAULT_BRANCHES);
        return userB ? b.id === userB.id : false;
      });

  res.json({
    success: true,
    canSelectAll: canAll,
    defaultBranchId: canAll ? 'all' : visibleBranches[0]?.id || req.user.branchId || '',
    branches: visibleBranches,
  });
}

export function getModulePendingCountsHandler(req: AuthenticatedRequest, res: Response): void {
  const scope = resolveBackendBranchScope(
    req.user,
    typeof req.query.branchId === 'string' ? req.query.branchId : undefined
  );
  if (!scope.allowed) {
    res.status(scope.status).json({ success: false, error: scope.error });
    return;
  }

  const allowedSet = new Set(scope.branchIds);
  const pendingGoldStatuses = new Set([
    'APPRAISED_AWAITING_VAULT',
    'BM_APPROVED_PENDING_ADMIN',
    'ADMIN_APPROVED_PENDING_BM_FINAL',
    'READY_FOR_DISPOSAL',
    'VAULT_LOCKED_PENDING_UTR',
  ]);
  const pendingBizStatuses = new Set([
    'SUBMITTED_BY_CRO',
    'CM_VERIFIED_PENDING_BM',
    'RETURNED_TO_CRO',
    'BM_APPROVED_PENDING_ADMIN',
    'READY_FOR_DISPOSAL',
  ]);

  const goldPending = goldLoanRecords.filter(
    (g) => allowedSet.has(g.branchId) && pendingGoldStatuses.has(g.status)
  ).length;
  const businessPending = businessLoanRecords.filter(
    (b) => allowedSet.has(b.branchId) && pendingBizStatuses.has(b.status)
  ).length;
  const groupPending = groupLoanRecords
    .filter((grp) => allowedSet.has(grp.branchId))
    .reduce((acc, grp) => acc + grp.pendingApplications, 0);

  res.json({
    success: true,
    viewMode: scope.viewMode,
    branchId: scope.requestedScope,
    counts: {
      gold: goldPending,
      business: businessPending,
      group: groupPending,
    },
  });
}

export function listGoldLoansByScopeHandler(req: AuthenticatedRequest, res: Response): void {
  const scope = resolveBackendBranchScope(
    req.user,
    typeof req.query.branchId === 'string' ? req.query.branchId : undefined
  );
  if (!scope.allowed) {
    res.status(scope.status).json({ success: false, error: scope.error });
    return;
  }

  const allowedSet = new Set(scope.branchIds);
  const search = String(req.query.search || '').trim().toLowerCase();
  const statusFilter = String(req.query.status || '').trim().toUpperCase();

  const filtered = goldLoanRecords.filter((loan) => {
    if (!allowedSet.has(loan.branchId)) return false;
    if (statusFilter && statusFilter !== 'ALL' && loan.status.toUpperCase() !== statusFilter) {
      return false;
    }
    if (!search) return true;
    return (
      loan.id.toLowerCase().includes(search) ||
      loan.packetId.toLowerCase().includes(search) ||
      loan.customerName.toLowerCase().includes(search) ||
      loan.customerMobile.includes(search) ||
      loan.branchName.toLowerCase().includes(search) ||
      loan.branchCode.toLowerCase().includes(search)
    );
  });

  const activeVault = filtered.filter(
    (l) => l.status === 'ACTIVE_IN_VAULT' || l.status.startsWith('OVERDUE')
  );
  const summary = {
    activeVaultPackets: activeVault.length,
    totalGrossWeightGrams:
      Math.round(activeVault.reduce((sum, l) => sum + l.grossWeightGrams, 0) * 1000) / 1000,
    totalNetWeightGrams:
      Math.round(activeVault.reduce((sum, l) => sum + l.netWeightGrams, 0) * 1000) / 1000,
    disbursedGoldCorpus: activeVault.reduce((sum, l) => sum + l.sanctionedAmount, 0),
  };

  const paged = paginateItems(filtered, req.query.page, req.query.limit);
  res.json({
    success: true,
    viewMode: scope.viewMode,
    branchId: scope.requestedScope,
    summary,
    ...paged,
  });
}

export function listBusinessLoansByScopeHandler(req: AuthenticatedRequest, res: Response): void {
  const scope = resolveBackendBranchScope(
    req.user,
    typeof req.query.branchId === 'string' ? req.query.branchId : undefined
  );
  if (!scope.allowed) {
    res.status(scope.status).json({ success: false, error: scope.error });
    return;
  }

  const allowedSet = new Set(scope.branchIds);
  const search = String(req.query.search || '').trim().toLowerCase();
  const statusFilter = String(req.query.status || '').trim().toUpperCase();

  const filtered = businessLoanRecords.filter((loan) => {
    if (!allowedSet.has(loan.branchId)) return false;
    if (statusFilter && statusFilter !== 'ALL' && loan.status.toUpperCase() !== statusFilter) {
      return false;
    }
    if (!search) return true;
    return (
      loan.id.toLowerCase().includes(search) ||
      loan.customerName.toLowerCase().includes(search) ||
      loan.businessName.toLowerCase().includes(search) ||
      loan.primaryMobile.includes(search) ||
      loan.branchName.toLowerCase().includes(search) ||
      loan.branchCode.toLowerCase().includes(search)
    );
  });

  const active = filtered.filter((l) => l.status === 'ACTIVE_COLLECTING');
  const summary = {
    activePortfolioCount: active.length,
    todayCollectionAmount: active.reduce((sum, l) => sum + l.todayCollectedAmount, 0),
    totalCollectedAmount: filtered.reduce((sum, l) => sum + l.collectedAmount, 0),
    pendingBalanceAmount: active.reduce((sum, l) => sum + l.pendingBalanceAmount, 0),
  };

  const paged = paginateItems(filtered, req.query.page, req.query.limit);
  res.json({
    success: true,
    viewMode: scope.viewMode,
    branchId: scope.requestedScope,
    summary,
    ...paged,
  });
}

export function listGroupLoansByScopeHandler(req: AuthenticatedRequest, res: Response): void {
  const scope = resolveBackendBranchScope(
    req.user,
    typeof req.query.branchId === 'string' ? req.query.branchId : undefined
  );
  if (!scope.allowed) {
    res.status(scope.status).json({ success: false, error: scope.error });
    return;
  }

  const allowedSet = new Set(scope.branchIds);
  const search = String(req.query.search || '').trim().toLowerCase();
  const filtered = groupLoanRecords.filter((g) => {
    if (!allowedSet.has(g.branchId)) return false;
    if (!search) return true;
    return (
      g.id.toLowerCase().includes(search) ||
      g.groupName.toLowerCase().includes(search) ||
      g.branchName.toLowerCase().includes(search) ||
      g.branchCode.toLowerCase().includes(search)
    );
  });

  const paged = paginateItems(filtered, req.query.page, req.query.limit);
  res.json({
    success: true,
    viewMode: scope.viewMode,
    branchId: scope.requestedScope,
    ...paged,
  });
}

function hasTamperedPricingOverride(body: any): boolean {
  return Boolean(
    body &&
      (body.overrideInterestRate !== undefined ||
        body.manualInterestRate !== undefined ||
        body.overrideProcessingFee !== undefined ||
        body.overrideAppraiserFee !== undefined ||
        body.overrideInsuranceFee !== undefined)
  );
}

export function createGoldAppraisalGuardHandler(req: AuthenticatedRequest, res: Response): void {
  const check = validatePhysicalOperatingBranchForMutation(req.user, req.body?.branchId);
  if (!check.ok) {
    res.status(check.status).json({ success: false, error: check.error });
    return;
  }
  if (hasTamperedPricingOverride(req.body)) {
    res.status(403).json({
      success: false,
      error: '403 Forbidden: Cannot override Admin-configured Gold Loan interest rates or fees.',
    });
    return;
  }

  const sanctionedAmount = Number(req.body?.sanctionedAmount) || 0;
  const tenure = Math.max(1, Number(req.body?.tenure ?? req.body?.tenureMonths) || 12);
  const tenureUnit = (req.body?.tenureUnit || 'Months') as RateTenureUnit;
  const matchedSlab = resolveActiveRateSlabBackend({
    product: 'GOLD',
    tenure,
    tenureUnit,
    principal: sanctionedAmount,
    branchId: check.branch.id,
  });

  if (!matchedSlab) {
    res.status(422).json({
      success: false,
      error:
        'No authorized interest rate configuration is available for the selected loan parameters. Please contact the Administrator.',
    });
    return;
  }

  // Verify client did not send tampered interestRateAnnual or fee figures inconsistent with the active slab
  if (
    req.body?.interestRateAnnual !== undefined &&
    Math.abs(Number(req.body.interestRateAnnual) - matchedSlab.annualInterestRate) > 0.001
  ) {
    res.status(403).json({
      success: false,
      error: '403 Forbidden: Submitted Gold Loan interest rate does not match authorized Admin configuration.',
    });
    return;
  }

  const financials = calculateLoanFinancialsFromSlab({
    slab: matchedSlab,
    principal: sanctionedAmount,
    tenure,
    tenureUnit,
  });
  markSlabReferencedByLoanBackend(matchedSlab.id);

  const newItem: BackendGoldLoanSummaryItem = {
    id: String(req.body?.id || `GLF-GL-${new Date().getFullYear()}-${goldLoanRecords.length + 1}`),
    packetId: String(req.body?.packetId || `GLF-PKT-${Date.now()}`),
    branchId: check.branch.id,
    branchName: check.branch.name,
    branchCode: check.branch.code,
    customerName: String(req.body?.customerName || '').trim(),
    customerMobile: String(req.body?.customerMobile || '').trim(),
    grossWeightGrams: Number(req.body?.grossWeightGrams) || 0,
    netWeightGrams: Number(req.body?.netWeightGrams) || 0,
    sanctionedAmount,
    interestRateAnnual: financials.annualInterestRate,
    safeLocation: req.body?.safeLocation || {
      safeNumber: 'SAFE-01',
      rackCabinet: 'RACK-A',
      traySlot: 'TRAY-01',
    },
    status: String(req.body?.status || 'APPRAISED_AWAITING_VAULT'),
    approvalStatus: String(req.body?.approvalStatus || 'Pending BM Approval'),
    createdAtIso: new Date().toISOString(),
  };
  goldLoanRecords.unshift(newItem);
  res.status(201).json({ success: true, data: newItem, appliedRateSlab: matchedSlab, pricing: financials });
}

export function createBusinessLoanGuardHandler(req: AuthenticatedRequest, res: Response): void {
  const check = validatePhysicalOperatingBranchForMutation(req.user, req.body?.branchId);
  if (!check.ok) {
    res.status(check.status).json({ success: false, error: check.error });
    return;
  }
  if (hasTamperedPricingOverride(req.body)) {
    res.status(403).json({
      success: false,
      error: '403 Forbidden: Cannot override Admin-configured Business Loan interest rates or fees.',
    });
    return;
  }

  const sanctionedAmount = Number(req.body?.sanctionedAmount ?? req.body?.requestedAmount) || 0;
  const repaymentFrequency = (req.body?.collectionFrequency || req.body?.repaymentFrequency || 'Daily') as RateRepaymentFrequency;
  const tenure = Math.max(1, Number(req.body?.tenureUnits ?? req.body?.tenure) || 100);
  const tenureUnit: RateTenureUnit =
    req.body?.tenureUnit ||
    (repaymentFrequency === 'Daily' ? 'Days' : repaymentFrequency === 'Weekly' ? 'Weeks' : 'Months');

  const matchedSlab = resolveActiveRateSlabBackend({
    product: 'BUSINESS',
    tenure,
    tenureUnit,
    principal: sanctionedAmount,
    repaymentFrequency,
    branchId: check.branch.id,
  });

  if (!matchedSlab) {
    res.status(422).json({
      success: false,
      error:
        'No authorized interest rate configuration is available for the selected loan parameters. Please contact the Administrator.',
    });
    return;
  }

  if (
    req.body?.interestRateAnnual !== undefined &&
    Math.abs(Number(req.body.interestRateAnnual) - matchedSlab.annualInterestRate) > 0.001
  ) {
    res.status(403).json({
      success: false,
      error: '403 Forbidden: Submitted Business Loan interest rate does not match authorized Admin configuration.',
    });
    return;
  }

  const financials = calculateLoanFinancialsFromSlab({
    slab: matchedSlab,
    principal: sanctionedAmount,
    tenure,
    tenureUnit,
    repaymentFrequency,
    insuranceConsentGiven: req.body?.insuranceConsentGiven !== false,
  });
  markSlabReferencedByLoanBackend(matchedSlab.id);

  const newItem: BackendBusinessLoanSummaryItem = {
    id: String(req.body?.id || `GLF-BL-${new Date().getFullYear()}-${businessLoanRecords.length + 1}`),
    branchId: check.branch.id,
    branchName: check.branch.name,
    branchCode: check.branch.code,
    customerName: String(req.body?.customerName || '').trim(),
    businessName: String(req.body?.businessName || '').trim(),
    primaryMobile: String(req.body?.primaryMobile || '').trim(),
    originatingCroName: String(req.body?.originatingCroName || '').trim(),
    sanctionedAmount,
    collectedAmount: 0,
    todayCollectedAmount: 0,
    pendingBalanceAmount: sanctionedAmount,
    status: String(req.body?.status || 'SUBMITTED_BY_CRO'),
    approvalStatus: 'Submitted by CRO',
    createdAtIso: new Date().toISOString(),
  };
  businessLoanRecords.unshift(newItem);
  res.status(201).json({ success: true, data: newItem, appliedRateSlab: matchedSlab, pricing: financials });
}

function getLocalIsoDate(offsetDays = 0): string {
  const d = new Date();
  d.setDate(d.getDate() + offsetDays);
  const year = d.getFullYear();
  const month = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

export function listCollectionsByScopeHandler(req: AuthenticatedRequest, res: Response): void {
  const branchModeQuery = String(req.query.branchMode || '').trim().toUpperCase();
  const rawBranchId = typeof req.query.branchId === 'string' ? req.query.branchId : undefined;

  if (branchModeQuery === 'SINGLE' && (!rawBranchId || rawBranchId.trim().toLowerCase() === 'all')) {
    res.status(400).json({
      success: false,
      error: '400 Bad Request: A physical branchId is required when branchMode is SINGLE.',
    });
    return;
  }

  const requestedToken = branchModeQuery === 'ALL' ? 'all' : rawBranchId;
  const scope = resolveBackendBranchScope(req.user, requestedToken);
  if (!scope.allowed) {
    res.status(scope.status).json({ success: false, error: scope.error });
    return;
  }

  const allowedSet = new Set(scope.branchIds);
  const todayStr = getLocalIsoDate(0);
  const tomorrowStr = getLocalIsoDate(1);
  const yesterdayStr = getLocalIsoDate(-1);

  // Deduplicate by record ID and canonicalize branch metadata so historical aliases match cleanly
  const dedupedById = new Map<string, BackendCollectionSummaryItem>();
  for (const row of collectionRecords) {
    if (!row || !row.id) continue;
    if (dedupedById.has(row.id)) continue;

    const matchedBranch =
      matchBackendBranchToken(row.branchId, DEFAULT_BRANCHES) ||
      matchBackendBranchToken(row.branchCode, DEFAULT_BRANCHES) ||
      matchBackendBranchToken(row.branchName, DEFAULT_BRANCHES);
    const canonicalBranchId = matchedBranch?.id || row.branchId;
    if (!allowedSet.has(canonicalBranchId)) continue;

    dedupedById.set(row.id, {
      ...row,
      branchId: canonicalBranchId,
      branchName: matchedBranch?.name || row.branchName,
      branchCode: matchedBranch?.code || row.branchCode || canonicalBranchId,
    });
  }

  const branchScopedRecords = Array.from(dedupedById.values());

  const tabCounts = {
    today: branchScopedRecords.filter((r) => r.date === 'Today' || r.date === todayStr).length,
    tomorrow: branchScopedRecords.filter((r) => r.date === 'Tomorrow' || r.date === tomorrowStr).length,
    advance: branchScopedRecords.filter((r) => r.status === 'advance').length,
    pending_nc: branchScopedRecords.filter((r) => r.status === 'nc' || r.status === 'pending').length,
    delay_tracking: branchScopedRecords.filter(
      (r) => r.status === 'delayed' || (r.delayedDays !== undefined && r.delayedDays > 0)
    ).length,
    history: branchScopedRecords.filter(
      (r) => r.date !== 'Today' && r.date !== 'Tomorrow' && r.date !== todayStr && r.date !== tomorrowStr
    ).length,
    all: branchScopedRecords.length,
  };

  const category = String(req.query.category || 'today').trim().toLowerCase();
  const targetDate = typeof req.query.date === 'string' ? req.query.date.trim() : '';
  const agent = typeof req.query.agent === 'string' ? req.query.agent.trim() : '';
  const area = typeof req.query.area === 'string' ? req.query.area.trim().toLowerCase() : '';
  const group = typeof req.query.group === 'string' ? req.query.group.trim() : '';
  const search = typeof req.query.search === 'string' ? req.query.search.trim().toLowerCase() : '';

  const filtered = branchScopedRecords.filter((rec) => {
    if (category === 'today') {
      if (rec.date !== 'Today' && rec.date !== todayStr) return false;
    } else if (category === 'tomorrow') {
      if (rec.date !== 'Tomorrow' && rec.date !== tomorrowStr) return false;
    } else if (category === 'advance') {
      if (rec.status !== 'advance') return false;
    } else if (category === 'pending_nc') {
      if (rec.status !== 'nc' && rec.status !== 'pending') return false;
    } else if (category === 'delay_tracking') {
      if (rec.status !== 'delayed' && (!rec.delayedDays || rec.delayedDays <= 0)) return false;
    } else if (category === 'history') {
      if (rec.date === 'Today' || rec.date === 'Tomorrow' || rec.date === todayStr || rec.date === tomorrowStr) {
        return false;
      }
    } else if (targetDate) {
      const matchesDate =
        (targetDate === todayStr && (rec.date === 'Today' || rec.date === todayStr)) ||
        (targetDate === tomorrowStr && (rec.date === 'Tomorrow' || rec.date === tomorrowStr)) ||
        rec.date === targetDate;
      if (!matchesDate) return false;
    }

    if (agent && agent !== 'all' && rec.agentName !== agent) return false;
    if (area && area !== 'all') {
      const recArea = String(rec.area || rec.areaRoute || '').toLowerCase();
      if (!recArea.includes(area)) return false;
    }
    if (group && group !== 'all') {
      if (rec.groupId !== group && rec.groupName !== group) return false;
    }
    if (search) {
      const hay = `${rec.customerName} ${rec.customerId} ${rec.loanId} ${rec.id} ${rec.branchName} ${rec.branchCode || ''}`.toLowerCase();
      if (!hay.includes(search)) return false;
    }
    return true;
  });

  const summary = {
    totalCollected: filtered.reduce((sum, r) => sum + Number(r.collectedAmount || 0), 0),
    pendingCollection: filtered.reduce((sum, r) => {
      if (r.status === 'collected') return sum;
      const expected = Number(r.dueAmount ?? r.expectedAmount ?? 0);
      const collected = Number(r.collectedAmount ?? 0);
      return sum + Math.max(0, expected - collected);
    }, 0),
    todayCollection: filtered
      .filter((r) => r.date === 'Today' || r.date === todayStr)
      .reduce((sum, r) => sum + Number(r.collectedAmount || 0), 0),
    todayPending: filtered
      .filter((r) => (r.date === 'Today' || r.date === todayStr) && r.status !== 'collected')
      .reduce((sum, r) => sum + Math.max(0, Number(r.dueAmount ?? r.expectedAmount ?? 0) - Number(r.collectedAmount ?? 0)), 0),
    ncArrearAmount: filtered
      .filter((r) => String(r.status || '').toLowerCase().includes('nc'))
      .reduce((sum, r) => sum + Math.max(0, Number(r.dueAmount ?? r.expectedAmount ?? 0) - Number(r.collectedAmount ?? 0)), 0),
    yesterdayPending: filtered
      .filter((r) => r.date === yesterdayStr && r.status !== 'collected')
      .reduce((sum, r) => sum + Math.max(0, Number(r.dueAmount ?? r.expectedAmount ?? 0) - Number(r.collectedAmount ?? 0)), 0),
    advanceCollection: filtered
      .filter((r) => r.status === 'advance')
      .reduce((sum, r) => sum + Number(r.collectedAmount || 0), 0),
    delayedCount: filtered.filter((r) => r.status === 'delayed' || (r.delayedDays !== undefined && r.delayedDays > 0)).length,
    totalCount: filtered.length,
    paidCount: filtered.filter((r) => Number(r.collectedAmount || 0) > 0).length,
    pendingCount: filtered.filter((r) => Number(r.dueAmount ?? r.expectedAmount ?? 0) > Number(r.collectedAmount ?? 0)).length,
  };

  const agents = Array.from(new Set(branchScopedRecords.map((r) => r.agentName).filter(Boolean))).sort();
  const areas = Array.from(
    new Set(branchScopedRecords.map((r) => r.area || r.areaRoute || '').filter(Boolean))
  ).sort();
  const groups = Array.from(
    new Map(
      branchScopedRecords
        .filter((r) => r.groupId || r.groupName)
        .map((r) => [r.groupId || r.groupName || '', { id: r.groupId || r.groupName || '', name: r.groupName || r.groupId || '', branchId: r.branchId }])
    ).values()
  );

  const paged = paginateItems(filtered, req.query.page, req.query.limit);
  res.json({
    success: true,
    viewMode: scope.viewMode,
    branchId: scope.requestedScope,
    branchIds: scope.branchIds,
    summary,
    tabCounts,
    filterOptions: { agents, areas, groups },
    ...paged,
  });
}

export function createCollectionEntryGuardHandler(req: AuthenticatedRequest, res: Response): void {
  const check = validatePhysicalOperatingBranchForMutation(req.user, req.body?.branchId);
  if (!check.ok) {
    res.status(check.status).json({ success: false, error: check.error });
    return;
  }

  const newEntry: BackendCollectionSummaryItem = {
    id: String(req.body?.id || `COL-${Date.now()}`),
    customerId: String(req.body?.customerId || '').trim(),
    customerName: String(req.body?.customerName || '').trim(),
    customerPhone: req.body?.customerPhone ? String(req.body.customerPhone).trim() : undefined,
    loanId: String(req.body?.loanId || '').trim(),
    installment: req.body?.installment ? String(req.body.installment) : undefined,
    groupId: req.body?.groupId ? String(req.body.groupId) : undefined,
    groupName: req.body?.groupName ? String(req.body.groupName) : undefined,
    area: req.body?.area ? String(req.body.area) : undefined,
    areaRoute: req.body?.areaRoute ? String(req.body.areaRoute) : undefined,
    agentName: String(req.body?.agentName || '').trim(),
    dueAmount: Number(req.body?.dueAmount) || 0,
    expectedAmount: Number(req.body?.expectedAmount ?? req.body?.dueAmount) || 0,
    collectedAmount: Number(req.body?.collectedAmount) || 0,
    status: (req.body?.status || 'collected') as BackendCollectionSummaryItem['status'],
    delayedDays: req.body?.delayedDays !== undefined ? Number(req.body.delayedDays) : undefined,
    ncReasonCode: req.body?.ncReasonCode ? String(req.body.ncReasonCode) : undefined,
    ncRemarks: req.body?.ncRemarks ? String(req.body.ncRemarks) : undefined,
    paymentMode: req.body?.paymentMode ? String(req.body.paymentMode) : 'Cash',
    receiptNumber: req.body?.receiptNumber ? String(req.body.receiptNumber) : undefined,
    date: String(req.body?.date || getLocalIsoDate(0)),
    time: String(req.body?.time || ''),
    branchId: check.branch.id,
    branchName: check.branch.name,
    branchCode: check.branch.code,
    geoLocation: req.body?.geoLocation ? String(req.body.geoLocation) : undefined,
  };
  collectionRecords.unshift(newEntry);
  res.status(201).json({ success: true, data: newEntry });
}
