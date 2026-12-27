// ──────────────────────────────────────────────────
// Golden Leaf Finance — Weekly & Today's Collections Grouping & BM Verification Helpers
// Pure utilities for:
//  1) Resolving group identities reliably (so collections never lose their group)
//  2) Building the separate "Today's Collections" group & member view under Weekly Collection
//  3) Role checks (Admin, BM, Field Officer enabled; Credit Manager excluded)
//  4) BM verification / approval state updates on recorded today collections
// ──────────────────────────────────────────────────

import type {
  BranchCollectionGroup,
  MonitoredCollection,
  MonitoredCustomer,
  MonitoredLoan,
} from '../services/monitoringDataService';
import { computeCollectionSplit, normalizeLedgerDateIso } from './collectionLedgerRules';
import { extractGroupCode } from './groupEnrollmentHelpers';

export interface TodayMemberEntry {
  borrowerKey: string;
  loanId: string;
  customerId: string;
  customerName: string;
  customerPhone: string;
  branchId: string;
  branchName: string;
  centerName: string;
  groupId: string;
  groupName: string;
  collectionDay?: string;
  installmentNo: string;
  weekNumber: number;
  tenorWeeks: number;
  dueAmount: number;
  recordedTodayAmount: number;
  pendingTodayAmount: number;
  isRecordedToday: boolean;
  todayStatus: 'Recorded' | 'Partial' | 'Not Recorded';
  todayCollectionIds: string[];
  primaryCollectionId?: string;
  paymentMode?: 'Cash' | 'UPI' | 'Bank Transfer';
  receiptNumber?: string;
  collectionTime?: string;
  collectedBy?: string;
  bmVerified: boolean;
  bmVerifiedBy?: string;
  bmVerifiedAt?: string;
  bmVerificationRemarks?: string;
}

export interface TodayGroupSummary {
  key: string;
  groupId: string;
  groupName: string;
  centerName: string;
  collectionDay?: string;
  assignedEmployeeName?: string;
  members: TodayMemberEntry[];
  totalDue: number;
  totalRecordedToday: number;
  totalPendingToday: number;
  recordedCount: number;
  verifiedCount: number;
  pendingVerifyCount: number;
}

function norm(val?: string | null): string {
  return String(val || '').trim().toLowerCase();
}

/**
 * Normalizes a role string and determines whether the actor can access Today's Collections
 * under Weekly Collection (Admin, Branch Manager, Field Officer, HR — explicitly excluding Credit Manager).
 */
export function canAccessWeeklyTodayCollections(rawRole?: string | null): boolean {
  const role = norm(rawRole);
  if (!role || role === 'credit_manager' || role === 'cm') return false;
  return (
    role === 'admin' ||
    role === 'super_admin' ||
    role === 'hr_payroll_manager' ||
    role === 'area_manager' ||
    role === 'branch_manager' ||
    role === 'bm' ||
    role === 'collection_agent' ||
    role === 'cro' ||
    role === 'agent' ||
    role === 'field_officer' ||
    role === 'cre'
  );
}

/**
 * True when the actor can place new collection entries inside Weekly / Today's Collections
 * (Admin, Branch Manager, Field Officer — excluding Credit Manager and HR read-only view).
 */
export function canPlaceTodayCollectionEntry(rawRole?: string | null): boolean {
  const role = norm(rawRole);
  if (role === 'hr_payroll_manager') return false;
  return canAccessWeeklyTodayCollections(rawRole);
}

/**
 * True when the actor can verify / approve that today's collections have come through
 * (Branch Manager and Admin — excluding Credit Manager and Field Officers).
 */
export function canBmVerifyCollections(rawRole?: string | null): boolean {
  const role = norm(rawRole);
  if (!role || role === 'credit_manager' || role === 'cm') return false;
  return (
    role === 'branch_manager' ||
    role === 'bm' ||
    role === 'admin' ||
    role === 'super_admin' ||
    role === 'area_manager'
  );
}

/**
 * Indexes all collection groups by exact id, extracted code, and lowercase name so
 * records with formatted strings like "GRP-001 (ANITHA HOUSE)" still resolve cleanly.
 */
export function buildGroupLookupMap(groups: BranchCollectionGroup[]): Map<string, BranchCollectionGroup> {
  const map = new Map<string, BranchCollectionGroup>();
  for (const g of groups) {
    if (!g) continue;
    const id = norm(g.id);
    const name = norm(g.name);
    if (id) map.set(id, g);
    if (name) map.set(name, g);
    if (id && name) {
      map.set(`${id} (${name})`, g);
      map.set(`${id} - ${name}`, g);
    }
  }
  return map;
}

export function resolveGroupPlanForRecord(
  lookup: Map<string, BranchCollectionGroup>,
  groupId?: string | null,
  groupName?: string | null,
  centerName?: string | null
): BranchCollectionGroup | undefined {
  const candidates = [groupId, groupName, centerName];
  for (const raw of candidates) {
    const exact = norm(raw);
    if (!exact) continue;
    const direct = lookup.get(exact);
    if (direct) return direct;
    const code = norm(extractGroupCode(raw));
    if (code) {
      const byCode = lookup.get(code);
      if (byCode) return byCode;
    }
  }
  return undefined;
}

export function formatResolvedGroupLabel(
  matchedGroup?: BranchCollectionGroup,
  fallbackGroupName?: string | null,
  fallbackGroupId?: string | null
): { groupId: string; groupName: string } {
  if (matchedGroup) {
    const label = matchedGroup.name.toLowerCase().includes(matchedGroup.id.toLowerCase())
      ? matchedGroup.name
      : `${matchedGroup.id} (${matchedGroup.name})`;
    return {
      groupId: matchedGroup.id,
      groupName: label,
    };
  }
  const cleanId = (fallbackGroupId || extractGroupCode(fallbackGroupName) || 'GENERAL').trim();
  const cleanName = (fallbackGroupName || fallbackGroupId || 'General Group').trim();
  return { groupId: cleanId, groupName: cleanName };
}

function normalizePaymentMode(raw?: string): 'Cash' | 'UPI' | 'Bank Transfer' {
  const m = norm(raw);
  if (m.includes('upi')) return 'UPI';
  if (m.includes('bank')) return 'Bank Transfer';
  return 'Cash';
}

function isCollectionOnDate(col: MonitoredCollection, targetDateIso: string): boolean {
  if (!col) return false;
  const colIso = normalizeLedgerDateIso(col.date);
  return colIso === targetDateIso;
}

export interface TodayCollectionBuildInput {
  targetDateIso: string;
  groups: BranchCollectionGroup[];
  customers: MonitoredCustomer[];
  loans: MonitoredLoan[];
  collections: MonitoredCollection[];
  includeAllActiveGroups?: boolean;
}

/**
 * Builds Today's Collections grouped by Group -> Members.
 * Guarantees that any collection recorded on `targetDateIso` ALWAYS displays under its resolved group
 * (even if the group's collectionDay differs or is unset), alongside due borrowers for that day.
 */
export function buildTodayCollectionGroups(input: TodayCollectionBuildInput): TodayGroupSummary[] {
  const targetIso = normalizeLedgerDateIso(input.targetDateIso) || input.targetDateIso;
  const [ry, rm, rd] = targetIso.split('-').map(Number);
  const dt = ry && rm && rd ? new Date(ry, rm - 1, rd) : new Date();
  const targetWeekday = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'][dt.getDay()];

  const groupLookup = buildGroupLookupMap(input.groups);
  const customerById = new Map<string, MonitoredCustomer>();
  for (const c of input.customers) {
    if (c?.id) customerById.set(c.id, c);
  }

  // Group today's non-standalone-advance collections by loanId / customerId and track active groups today
  const todayColsByLoan = new Map<string, MonitoredCollection[]>();
  const todayColsByCust = new Map<string, MonitoredCollection[]>();
  const todayRecordedLoanIds = new Set<string>();
  const groupsWithTodayActivity = new Set<string>();

  for (const col of input.collections) {
    if (!col || !isCollectionOnDate(col, targetIso)) continue;
    if (computeCollectionSplit(col).isStandaloneAdvance) continue;

    const colCust = customerById.get(col.customerId);
    const colMatchedGrp = resolveGroupPlanForRecord(
      groupLookup,
      col.groupId || colCust?.groupId,
      col.groupName || colCust?.groupName,
      col.area || colCust?.centerName
    );
    const colResolved = formatResolvedGroupLabel(
      colMatchedGrp,
      col.groupName || colCust?.groupName,
      col.groupId || colCust?.groupId
    );
    groupsWithTodayActivity.add(norm(colResolved.groupId || colResolved.groupName));

    if (col.loanId) {
      todayRecordedLoanIds.add(col.loanId);
      const arr = todayColsByLoan.get(col.loanId) || [];
      arr.push(col);
      todayColsByLoan.set(col.loanId, arr);
    } else if (col.customerId) {
      const arr = todayColsByCust.get(col.customerId) || [];
      arr.push(col);
      todayColsByCust.set(col.customerId, arr);
    }
  }

  const groupMap = new Map<string, TodayGroupSummary>();
  const ensureGroupBucket = (
    matchedGroup: BranchCollectionGroup | undefined,
    fallbackGroupId?: string | null,
    fallbackGroupName?: string | null,
    fallbackCenterName?: string | null
  ): TodayGroupSummary => {
    const resolved = formatResolvedGroupLabel(matchedGroup, fallbackGroupName, fallbackGroupId);
    const key = norm(resolved.groupId || resolved.groupName);
    const existing = groupMap.get(key);
    if (existing) return existing;
    const created: TodayGroupSummary = {
      key,
      groupId: resolved.groupId,
      groupName: resolved.groupName,
      centerName: fallbackCenterName || matchedGroup?.name || 'Center 01',
      collectionDay: matchedGroup?.collectionDay,
      assignedEmployeeName: matchedGroup?.assignedEmployeeName,
      members: [],
      totalDue: 0,
      totalRecordedToday: 0,
      totalPendingToday: 0,
      recordedCount: 0,
      verifiedCount: 0,
      pendingVerifyCount: 0,
    };
    groupMap.set(key, created);
    return created;
  };

  const processedLoanIds = new Set<string>();

  // 1. Walk active loans (and loans with today collections)
  for (const loan of input.loans) {
    if (!loan) continue;
    const loanTodayCols = [
      ...(todayColsByLoan.get(loan.id) || []),
      ...((!loan.id && loan.customerId ? todayColsByCust.get(loan.customerId) : []) || []),
    ];
    const hasTodayEntry = loanTodayCols.length > 0;
    if (loan.status !== 'Active' && !hasTodayEntry) continue;

    const customer = customerById.get(loan.customerId);
    const matchedGroup = resolveGroupPlanForRecord(
      groupLookup,
      customer?.groupId || loanTodayCols[0]?.groupId,
      customer?.groupName || loanTodayCols[0]?.groupName,
      customer?.centerName || loanTodayCols[0]?.area
    );

    const resolvedForFilter = formatResolvedGroupLabel(
      matchedGroup,
      customer?.groupName || loanTodayCols[0]?.groupName,
      customer?.groupId || loanTodayCols[0]?.groupId
    );
    const groupKeyForFilter = norm(resolvedForFilter.groupId || resolvedForFilter.groupName);

    const groupWeekday = norm(matchedGroup?.collectionDay);
    const isScheduledToday = !groupWeekday || groupWeekday === norm(targetWeekday);
    const loanStartIso = normalizeLedgerDateIso(loan.startDate);
    const isDisbursedOnOrAfterTarget = Boolean(loanStartIso && loanStartIso >= targetIso);

    const includeLoan =
      hasTodayEntry ||
      groupsWithTodayActivity.has(groupKeyForFilter) ||
      Boolean(input.includeAllActiveGroups) ||
      (isScheduledToday && !isDisbursedOnOrAfterTarget);

    if (!includeLoan) continue;

    processedLoanIds.add(loan.id);

    const dueAmt = Number(loan.weeklyAmount || matchedGroup?.installmentAmount || loanTodayCols[0]?.dueAmount || 0);
    const recordedAmt = loanTodayCols.reduce((sum, c) => sum + Math.max(0, Number(c.collectedAmount || 0)), 0);
    const pendingAmt = Math.max(0, dueAmt - recordedAmt);
    const isRecorded = recordedAmt > 0;
    const todayStatus: TodayMemberEntry['todayStatus'] =
      recordedAmt <= 0 ? 'Not Recorded' : pendingAmt > 0 ? 'Partial' : 'Recorded';

    const paidColsWithValue = loanTodayCols.filter((c) => Number(c.collectedAmount || 0) > 0);
    const allPaidVerified =
      paidColsWithValue.length > 0 && paidColsWithValue.every((c) => Boolean(c.bmVerified));
    const latestCol = paidColsWithValue[0] || loanTodayCols[0];

    const tenor = Number(loan.tenorWeeks || matchedGroup?.tenorWeeks || 20);
    const paidWeeks = Math.max(0, Number(loan.weeksCompleted || 0));
    const weekNumber = isRecorded ? Math.max(1, Math.min(tenor, paidWeeks || 1)) : Math.min(tenor, paidWeeks + 1);
    const installmentNo = latestCol?.installment || `${String(weekNumber).padStart(2, '0')} / ${tenor}`;

    const bucket = ensureGroupBucket(
      matchedGroup,
      customer?.groupId || latestCol?.groupId,
      customer?.groupName || latestCol?.groupName,
      customer?.centerName || latestCol?.area
    );

    const member: TodayMemberEntry = {
      borrowerKey: `${loan.id}__${loan.customerId}`,
      loanId: loan.id,
      customerId: loan.customerId,
      customerName: loan.customerName || customer?.name || latestCol?.customerName || 'Registered Customer',
      customerPhone: customer?.phone || latestCol?.customerPhone || '',
      branchId: loan.branchId || customer?.branchId || 'BR-01',
      branchName: loan.branchName || customer?.branchName || 'Main Branch',
      centerName: bucket.centerName,
      groupId: bucket.groupId,
      groupName: bucket.groupName,
      collectionDay: matchedGroup?.collectionDay,
      installmentNo,
      weekNumber,
      tenorWeeks: tenor,
      dueAmount: dueAmt,
      recordedTodayAmount: recordedAmt,
      pendingTodayAmount: pendingAmt,
      isRecordedToday: isRecorded,
      todayStatus,
      todayCollectionIds: paidColsWithValue.map((c) => c.id),
      primaryCollectionId: latestCol?.id,
      paymentMode: latestCol ? normalizePaymentMode(latestCol.paymentMode) : undefined,
      receiptNumber: latestCol?.receiptNumber && latestCol.receiptNumber !== 'Pending' ? latestCol.receiptNumber : undefined,
      collectionTime: latestCol?.time,
      collectedBy: latestCol?.agentName,
      bmVerified: allPaidVerified,
      bmVerifiedBy: latestCol?.bmVerifiedBy,
      bmVerifiedAt: latestCol?.bmVerifiedAt,
      bmVerificationRemarks: latestCol?.bmVerificationRemarks,
    };

    bucket.members.push(member);
    bucket.totalDue += dueAmt;
    bucket.totalRecordedToday += recordedAmt;
    bucket.totalPendingToday += pendingAmt;
    if (isRecorded) {
      bucket.recordedCount += 1;
      if (allPaidVerified) bucket.verifiedCount += 1;
      else bucket.pendingVerifyCount += 1;
    }
  }

  // 2. Include any standalone today collection records whose loan wasn't in `loans`
  for (const col of input.collections) {
    if (!col || !isCollectionOnDate(col, targetIso)) continue;
    if (computeCollectionSplit(col).isStandaloneAdvance) continue;
    if (col.loanId && processedLoanIds.has(col.loanId)) continue;
    if (col.loanId) processedLoanIds.add(col.loanId);

    const customer = customerById.get(col.customerId);
    const matchedGroup = resolveGroupPlanForRecord(
      groupLookup,
      col.groupId || customer?.groupId,
      col.groupName || customer?.groupName,
      col.area || customer?.centerName
    );
    const bucket = ensureGroupBucket(
      matchedGroup,
      col.groupId || customer?.groupId,
      col.groupName || customer?.groupName,
      col.area || customer?.centerName
    );

    const dueAmt = Number(col.dueAmount || col.expectedAmount || matchedGroup?.installmentAmount || col.collectedAmount || 0);
    const recordedAmt = Math.max(0, Number(col.collectedAmount || 0));
    const pendingAmt = Math.max(0, dueAmt - recordedAmt);
    const isRecorded = recordedAmt > 0;
    const todayStatus: TodayMemberEntry['todayStatus'] =
      recordedAmt <= 0 ? 'Not Recorded' : pendingAmt > 0 ? 'Partial' : 'Recorded';

    const member: TodayMemberEntry = {
      borrowerKey: `${col.loanId || col.id}__${col.customerId}`,
      loanId: col.loanId || col.id,
      customerId: col.customerId,
      customerName: col.customerName || customer?.name || 'Registered Customer',
      customerPhone: col.customerPhone || customer?.phone || '',
      branchId: col.branchId || customer?.branchId || 'BR-01',
      branchName: col.branchName || customer?.branchName || 'Main Branch',
      centerName: bucket.centerName,
      groupId: bucket.groupId,
      groupName: bucket.groupName,
      collectionDay: matchedGroup?.collectionDay,
      installmentNo: col.installment || `01 / ${matchedGroup?.tenorWeeks || 20}`,
      weekNumber: 1,
      tenorWeeks: matchedGroup?.tenorWeeks || 20,
      dueAmount: dueAmt,
      recordedTodayAmount: recordedAmt,
      pendingTodayAmount: pendingAmt,
      isRecordedToday: isRecorded,
      todayStatus,
      todayCollectionIds: isRecorded ? [col.id] : [],
      primaryCollectionId: col.id,
      paymentMode: normalizePaymentMode(col.paymentMode),
      receiptNumber: col.receiptNumber && col.receiptNumber !== 'Pending' ? col.receiptNumber : undefined,
      collectionTime: col.time,
      collectedBy: col.agentName,
      bmVerified: isRecorded && Boolean(col.bmVerified),
      bmVerifiedBy: col.bmVerifiedBy,
      bmVerifiedAt: col.bmVerifiedAt,
      bmVerificationRemarks: col.bmVerificationRemarks,
    };

    bucket.members.push(member);
    bucket.totalDue += dueAmt;
    bucket.totalRecordedToday += recordedAmt;
    bucket.totalPendingToday += pendingAmt;
    if (isRecorded) {
      bucket.recordedCount += 1;
      if (member.bmVerified) bucket.verifiedCount += 1;
      else bucket.pendingVerifyCount += 1;
    }
  }

  return Array.from(groupMap.values())
    .filter((g) => g.members.length > 0)
    .sort((a, b) => {
      // Prioritize groups that already have today's recorded entries, then alphabetical
      if (b.totalRecordedToday !== a.totalRecordedToday) {
        return b.totalRecordedToday - a.totalRecordedToday;
      }
      return a.groupName.localeCompare(b.groupName);
    });
}

/**
 * Marks the specified collection record IDs as BM-verified / approved with verifier metadata.
 */
export function applyBmCollectionVerification(
  collections: MonitoredCollection[],
  collectionIds: string[],
  verifierName: string,
  remarks?: string,
  verifiedAtIso: string = new Date().toISOString()
): { updated: MonitoredCollection[]; verifiedCount: number } {
  const idSet = new Set(collectionIds.filter(Boolean));
  if (idSet.size === 0) return { updated: collections, verifiedCount: 0 };

  let verifiedCount = 0;
  const updated = collections.map((col) => {
    if (!col || !idSet.has(col.id)) return col;
    if (col.bmVerified) return col;
    verifiedCount += 1;
    return {
      ...col,
      bmVerified: true,
      bmVerifiedBy: verifierName || 'Branch Manager',
      bmVerifiedAt: verifiedAtIso,
      bmVerificationRemarks: remarks || col.bmVerificationRemarks || 'Verified & approved by Branch Manager',
    };
  });

  return { updated, verifiedCount };
}
