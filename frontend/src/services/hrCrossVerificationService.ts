// ──────────────────────────────────────────────────
// Golden Leaf Finance — HR Customer Management & Cross-Verification Service
// • Strict Read-Only Access to Original Customer, Group & Loan Records
// • Updates ONLY HR Cross-Verification Checklists & Audit Logs
// • Zero Financial, Loan Approval, Sanction, Disbursement, or Group Mutations
// ──────────────────────────────────────────────────

import { supabase, isSupabaseConfigured } from '../lib/supabase';
import { canSwitchAllBranches, normalizeUserRole, type AuthUser } from '../types/auth.types';
import type {
  ChecklistItemDecision,
  CrossVerificationActionType,
  CrossVerificationAuditEntry,
  CrossVerificationChecklist,
  CrossVerificationLoanType,
  CrossVerificationStatus,
  HRBusinessCustomerSummary,
  HRCollectionGroupSummary,
  HRCrossVerificationRecord,
  HRGoldCustomerSummary,
  HRGroupMemberSummary,
  HRUploadedDocumentItem,
} from '../types/hrCrossVerification.types';
import { getStoredBranches, type DetailedBranch } from './branchService';
import {
  getBranchCollectionGroups,
  getMonitoredCustomers,
  type BranchCollectionGroup,
  type MonitoredCustomer,
} from './monitoringDataService';
import { creditManagerService, matchBranchId, type CreditApplicant } from './creditManagerService';
import { goldLoanService } from './goldLoanService';
import { businessLoanService } from './businessLoanService';

export const HR_CROSS_VERIFICATIONS_KEY = 'glf_hr_cross_verifications_v1';
export const HR_CROSS_VERIFICATION_AUDIT_KEY = 'glf_hr_cross_verification_audit_v1';
export const HR_CROSS_VERIFICATION_EVENT = 'glf-hr-cross-verification-updated';

let isHRVerificationCloudSynced = false;

function getSafeLocalStorage(): Storage | null {
  try {
    if (typeof window !== 'undefined' && window.localStorage) return window.localStorage;
    if (typeof globalThis !== 'undefined' && (globalThis as any).localStorage) {
      return (globalThis as any).localStorage;
    }
  } catch {
    // Ignore storage access restriction
  }
  return null;
}

function readJsonStore<T>(key: string, fallback: T): T {
  const ls = getSafeLocalStorage();
  if (!ls) return fallback;
  try {
    const raw = ls.getItem(key);
    if (!raw) return fallback;
    const parsed = JSON.parse(raw);
    if (Array.isArray(fallback)) {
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

function writeJsonStore<T>(key: string, value: T): void {
  const ls = getSafeLocalStorage();
  if (ls) {
    try {
      ls.setItem(key, JSON.stringify(value));
    } catch {
      // Ignore storage quota issues
    }
  }
}

function emitVerificationUpdated(): void {
  if (typeof window === 'undefined' || typeof window.dispatchEvent !== 'function') return;
  try {
    window.dispatchEvent(new CustomEvent(HR_CROSS_VERIFICATION_EVENT));
  } catch {
    // Ignore in non-DOM runners
  }
}

export function canRoleAccessHRCrossVerification(role?: string | null): boolean {
  if (!role || !String(role).trim()) return false;
  const norm = normalizeUserRole(role);
  return norm === 'hr_payroll_manager' || norm === 'admin';
}

export function assertHRCrossVerificationAccess(actor?: AuthUser | null): void {
  const role = actor?.customClaims?.role || (actor as any)?.role;
  if (!canRoleAccessHRCrossVerification(role)) {
    throw new Error(
      '403 Forbidden: Only authorized HR & Admin authorities may perform Customer Cross-Verification.'
    );
  }
}

/**
 * Explicit RBAC guard ensuring HR cannot mutate groups, loans, approvals,
 * collections, or original customer profiles.
 */
export function assertHRRestrictedOperationForbidden(
  role: string | null | undefined,
  operationName: string
): void {
  if (normalizeUserRole(role) === 'hr_payroll_manager') {
    throw new Error(
      `403 Forbidden: HR role has read-only access and is not permitted to perform [${operationName}].`
    );
  }
}

export function buildVerificationRecordKey(
  loanType: CrossVerificationLoanType,
  recordId: string,
  groupId?: string
): string {
  if (loanType === 'GROUP_LOAN' && groupId) {
    return `GROUP_LOAN:${groupId}:${recordId}`;
  }
  return `${loanType}:${recordId}`;
}

export function createDefaultChecklist(
  loanType: CrossVerificationLoanType
): CrossVerificationChecklist {
  const base: CrossVerificationChecklist = {
    customerNameVerified: 'PENDING',
    customerPhoneVerified: 'PENDING',
    nomineeNameVerified: 'PENDING',
    nomineePhoneVerified: 'PENDING',
    residentialAddressVerified: 'PENDING',
  };
  if (loanType === 'BUSINESS_LOAN') {
    base.shopPhotoVerified = 'PENDING';
    base.homePhotoVerified = 'PENDING';
    base.uploadedDocumentsVerified = 'PENDING';
    base.individualDocumentStatuses = {};
  }
  return base;
}

export function computeCrossVerificationStatus(
  loanType: CrossVerificationLoanType,
  checklist: CrossVerificationChecklist,
  explicitAction?: CrossVerificationActionType
): CrossVerificationStatus {
  if (explicitAction === 'REQUEST_CORRECTION') {
    return 'Correction Required';
  }

  const coreDecisions: ChecklistItemDecision[] = [
    checklist.customerNameVerified,
    checklist.customerPhoneVerified,
    checklist.nomineeNameVerified,
    checklist.nomineePhoneVerified,
    checklist.residentialAddressVerified,
  ];

  const businessDecisions: ChecklistItemDecision[] =
    loanType === 'BUSINESS_LOAN'
      ? [
          checklist.shopPhotoVerified || 'PENDING',
          checklist.homePhotoVerified || 'PENDING',
          checklist.uploadedDocumentsVerified || 'PENDING',
        ]
      : [];

  const docDecisions =
    loanType === 'BUSINESS_LOAN' && checklist.individualDocumentStatuses
      ? Object.values(checklist.individualDocumentStatuses)
      : [];

  const allDecisions = [...coreDecisions, ...businessDecisions, ...docDecisions];

  if (
    allDecisions.some((d) => d === 'CORRECTION_REQUIRED' || d === 'MISMATCH') ||
    explicitAction === 'MARK_MISMATCH'
  ) {
    return 'Correction Required';
  }

  const requiredChecks = [...coreDecisions, ...businessDecisions];
  if (requiredChecks.every((d) => d === 'VERIFIED')) {
    return 'Cross-Verified';
  }

  if (allDecisions.some((d) => d === 'VERIFIED')) {
    return 'Partially Verified';
  }

  return 'Pending Verification';
}

function formatISTDateAndTime(now: Date = new Date()): {
  dateStr: string;
  timeStr: string;
  iso: string;
} {
  try {
    const dateStr = now.toLocaleDateString('en-IN', {
      timeZone: 'Asia/Kolkata',
      day: '2-digit',
      month: 'short',
      year: 'numeric',
    });
    const timeStr = now.toLocaleTimeString('en-IN', {
      timeZone: 'Asia/Kolkata',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
      hour12: true,
    });
    return { dateStr, timeStr, iso: now.toISOString() };
  } catch {
    return {
      dateStr: now.toISOString().split('T')[0],
      timeStr: now.toISOString().split('T')[1].slice(0, 8),
      iso: now.toISOString(),
    };
  }
}

export async function syncHRCrossVerificationsFromCloud(): Promise<void> {
  if (!isSupabaseConfigured() || !supabase) return;
  try {
    const { data: rows, error } = await supabase
      .from('documents')
      .select('collection, id, data')
      .in('collection', ['hr_cross_verifications', 'hr_cross_verification_audits'])
      .eq('is_deleted', false);

    if (error || !Array.isArray(rows) || rows.length === 0) return;

    const currentMap = readJsonStore<Record<string, HRCrossVerificationRecord>>(
      HR_CROSS_VERIFICATIONS_KEY,
      {}
    );
    const currentAudits = readJsonStore<CrossVerificationAuditEntry[]>(
      HR_CROSS_VERIFICATION_AUDIT_KEY,
      []
    );
    const seenAuditIds = new Set(currentAudits.map((a) => a.id));

    for (const row of rows) {
      if (row.collection === 'hr_cross_verifications' && row.data?.recordKey) {
        const incoming = row.data as HRCrossVerificationRecord;
        const existing = currentMap[incoming.recordKey];
        if (!existing || (incoming.updatedAt || '') >= (existing.updatedAt || '')) {
          currentMap[incoming.recordKey] = incoming;
        }
      } else if (row.collection === 'hr_cross_verification_audits' && row.data?.id) {
        const audit = row.data as CrossVerificationAuditEntry;
        if (!seenAuditIds.has(audit.id)) {
          seenAuditIds.add(audit.id);
          currentAudits.push(audit);
        }
      }
    }

    currentAudits.sort((a, b) => (b.timestampIso || '').localeCompare(a.timestampIso || ''));
    writeJsonStore(HR_CROSS_VERIFICATIONS_KEY, currentMap);
    writeJsonStore(HR_CROSS_VERIFICATION_AUDIT_KEY, currentAudits);
    emitVerificationUpdated();
  } catch (err) {
    console.warn('[Supabase] HR Cross-Verification sync warning:', err);
  }
}

export function getAllHRCrossVerifications(): Record<string, HRCrossVerificationRecord> {
  if (!isHRVerificationCloudSynced && isSupabaseConfigured() && supabase) {
    isHRVerificationCloudSynced = true;
    void syncHRCrossVerificationsFromCloud();
  }
  return readJsonStore<Record<string, HRCrossVerificationRecord>>(HR_CROSS_VERIFICATIONS_KEY, {});
}

export function getHRCrossVerificationAuditLogs(
  actor?: AuthUser | null
): CrossVerificationAuditEntry[] {
  if (actor) {
    assertHRCrossVerificationAccess(actor);
  }
  const logs = readJsonStore<CrossVerificationAuditEntry[]>(
    HR_CROSS_VERIFICATION_AUDIT_KEY,
    []
  );
  if (!actor) return logs;

  return logs.filter((entry) => isBranchAuthorizedForActor(actor, entry.branchId));
}

function getStoredRawClientRecords(): any[] {
  const combined: any[] = [];
  for (const key of ['glf_clients_cache', 'glf_registered_customers_master']) {
    const list = readJsonStore<any[]>(key, []);
    if (Array.isArray(list)) {
      combined.push(...list);
    }
  }
  return combined;
}

function resolveBranchLabel(
  branchId: string | undefined,
  branchName: string | undefined,
  branches: DetailedBranch[]
): { branchId: string; branchName: string } {
  const cleanId = (branchId || '').trim();
  const cleanName = (branchName || '').trim();
  const match = branches.find(
    (b) =>
      (cleanId && matchBranchId(cleanId, b.id)) ||
      (cleanId && b.code && matchBranchId(cleanId, b.code)) ||
      (cleanName && matchBranchId(cleanName, b.name))
  );
  return {
    branchId: match?.id || cleanId || 'BR-01',
    branchName: match?.name || cleanName || cleanId || 'Main Branch',
  };
}

export function isBranchAuthorizedForActor(
  actor: AuthUser | null | undefined,
  targetBranchId?: string | null,
  targetBranchName?: string | null
): boolean {
  if (!actor) return true;
  const role = actor.customClaims?.role || (actor as any)?.role;
  const normRole = normalizeUserRole(role);
  const homeId = actor.customClaims?.homeBranchId || actor.customClaims?.branchId;
  const homeName = actor.customClaims?.homeBranchName || actor.customClaims?.branchName;

  if (normRole === 'admin') {
    return true;
  }

  if (normRole === 'hr_payroll_manager') {
    const cleanHomeId = String(homeId || '').trim();
    const cleanHomeName = String(homeName || '').trim().toLowerCase();
    // Company-wide HR without an explicitly assigned single branch can access all branches
    if (
      !cleanHomeId ||
      cleanHomeId.toLowerCase() === 'all' ||
      cleanHomeName.includes('all branches') ||
      cleanHomeName.includes('corporate hq')
    ) {
      return true;
    }
    return (
      (Boolean(targetBranchId) && matchBranchId(cleanHomeId, String(targetBranchId))) ||
      (Boolean(targetBranchName) && matchBranchId(cleanHomeId, String(targetBranchName))) ||
      (Boolean(homeName) && Boolean(targetBranchName) && matchBranchId(String(homeName), String(targetBranchName)))
    );
  }

  if (canSwitchAllBranches(role, homeId, homeName)) {
    return true;
  }

  const branchToken = homeId || homeName;
  if (!branchToken || String(branchToken).toLowerCase() === 'all') {
    return false;
  }

  return (
    (Boolean(targetBranchId) && matchBranchId(branchToken, String(targetBranchId))) ||
    (Boolean(targetBranchName) && matchBranchId(branchToken, String(targetBranchName)))
  );
}

function matchesBranchFilter(
  selectedBranchId: string | null | undefined,
  branchId: string,
  branchName: string
): boolean {
  if (!selectedBranchId || selectedBranchId === 'all') return true;
  return matchBranchId(selectedBranchId, branchId) || matchBranchId(selectedBranchId, branchName);
}

function detectDocumentMediaType(fileUrl?: string, fileName?: string): 'IMAGE' | 'PDF' | 'MISSING' {
  const raw = (fileUrl || '').trim();
  if (!raw) return 'MISSING';
  const lowerUrl = raw.toLowerCase();
  const lowerName = (fileName || '').trim().toLowerCase();
  if (
    lowerUrl.startsWith('data:application/pdf') ||
    lowerUrl.includes('.pdf') ||
    lowerUrl.includes('/pdf') ||
    lowerName.endsWith('.pdf')
  ) {
    return 'PDF';
  }
  return 'IMAGE';
}

function firstNonEmpty(...values: unknown[]): string {
  for (const val of values) {
    const s = String(val || '').trim();
    if (s && s !== '—' && s !== '-' && s.toLowerCase() !== 'null' && s.toLowerCase() !== 'undefined') {
      return s;
    }
  }
  return '';
}

function formatFullAddress(parts: {
  address?: string;
  city?: string;
  district?: string;
  state?: string;
  pincode?: string;
}): string {
  const list = [parts.address, parts.city, parts.district, parts.state]
    .map((p) => String(p || '').trim())
    .filter(Boolean);
  const deduped: string[] = [];
  for (const item of list) {
    if (!deduped.some((existing) => existing.toLowerCase().includes(item.toLowerCase()))) {
      deduped.push(item);
    }
  }
  const base = deduped.join(', ');
  const pin = String(parts.pincode || '').trim();
  if (pin && !base.includes(pin)) {
    return base ? `${base} - ${pin}` : pin;
  }
  return base || 'Address not provided';
}

function buildEmptyRecordShell(params: {
  recordKey: string;
  loanType: CrossVerificationLoanType;
  recordId: string;
  groupId?: string;
  groupName?: string;
  branchId: string;
  branchName: string;
  customerId?: string;
  customerName: string;
}): HRCrossVerificationRecord {
  return {
    recordKey: params.recordKey,
    loanType: params.loanType,
    recordId: params.recordId,
    groupId: params.groupId,
    groupName: params.groupName,
    branchId: params.branchId,
    branchName: params.branchName,
    customerId: params.customerId,
    customerName: params.customerName,
    status: 'Pending Verification',
    checklist: createDefaultChecklist(params.loanType),
    remarks: '',
    updatedAt: '',
    history: [],
  };
}

/**
 * Loads all existing collection groups and their members cleanly for HR cross-verification.
 */
export function getHRGroupLoanDirectory(
  actor?: AuthUser | null,
  branchFilterId?: string | null
): HRCollectionGroupSummary[] {
  if (actor) assertHRCrossVerificationAccess(actor);

  const branches = getStoredBranches();
  const verifications = getAllHRCrossVerifications();
  const rawGroups = getBranchCollectionGroups(null);
  const monitoredCustomers = getMonitoredCustomers(null);
  const creditApplicants = creditManagerService.getApplicants();
  const rawClients = getStoredRawClientRecords();

  const findBranch = (token?: string) => {
    const clean = (token || '').trim().toLowerCase();
    return branches.find(
      (b) =>
        b.id.toLowerCase() === clean ||
        (b.code || '').toLowerCase() === clean ||
        b.name.toLowerCase() === clean
    );
  };

  const clientById = new Map<string, any>();
  const applicantById = new Map<string, CreditApplicant>();
  for (const app of creditApplicants) {
    if (app.customerId) applicantById.set(app.customerId.trim().toUpperCase(), app);
    if (app.id) applicantById.set(app.id.trim().toUpperCase(), app);
  }
  for (const cl of rawClients) {
    const id = String(cl?.id || cl?.formData?.clientId || '').trim().toUpperCase();
    if (id && !clientById.has(id)) clientById.set(id, cl);
  }

  return rawGroups
    .map((group: BranchCollectionGroup): HRCollectionGroupSummary | null => {
      const resolvedBranch = resolveBranchLabel(group.branchId, group.branchName, branches);
      if (
        !isBranchAuthorizedForActor(actor, resolvedBranch.branchId, resolvedBranch.branchName) ||
        !matchesBranchFilter(branchFilterId, resolvedBranch.branchId, resolvedBranch.branchName)
      ) {
        return null;
      }

      const groupBranchObj = findBranch(resolvedBranch.branchId) || findBranch(resolvedBranch.branchName);
      const matchesGroupMember = (
        gId: string | undefined,
        gName: string | undefined,
        cBranchId: string | undefined,
        cBranchName: string | undefined
      ) => {
        const sameGroup =
          (gId && gId.trim().toLowerCase() === group.id.trim().toLowerCase()) ||
          (gName && gName.trim().toLowerCase() === group.name.trim().toLowerCase());
        if (!sameGroup) return false;
        const bIdNorm = (cBranchId || '').trim().toLowerCase();
        const bNameNorm = (cBranchName || '').trim().toLowerCase();
        if (!bIdNorm && !bNameNorm) return true;
        if (groupBranchObj) {
          return (
            bIdNorm === groupBranchObj.id.toLowerCase() ||
            (groupBranchObj.code ? bIdNorm === groupBranchObj.code.toLowerCase() : false) ||
            bNameNorm === groupBranchObj.name.toLowerCase() ||
            (groupBranchObj.id.toLowerCase() === 'br-01' &&
              (bIdNorm === 'b1' || bNameNorm.includes('anna nagar')))
          );
        }
        return (
          bIdNorm === resolvedBranch.branchId.toLowerCase() ||
          bNameNorm === resolvedBranch.branchName.toLowerCase()
        );
      };

      const memberMap = new Map<string, HRGroupMemberSummary>();

      const registerMember = (candidate: {
        customerId: string;
        name: string;
        phone: string;
        nomineeName: string;
        nomineePhone: string;
        nomineeRelation?: string;
        address: string;
      }) => {
        const normKey = candidate.customerId.trim().toUpperCase();
        const recordKey = buildVerificationRecordKey('GROUP_LOAN', candidate.customerId, group.id);
        const existingRecord =
          verifications[recordKey] ||
          buildEmptyRecordShell({
            recordKey,
            loanType: 'GROUP_LOAN',
            recordId: candidate.customerId,
            groupId: group.id,
            groupName: group.name,
            branchId: resolvedBranch.branchId,
            branchName: resolvedBranch.branchName,
            customerId: candidate.customerId,
            customerName: candidate.name,
          });

        memberMap.set(normKey, {
          recordKey,
          groupId: group.id,
          groupName: group.name,
          branchId: resolvedBranch.branchId,
          branchName: resolvedBranch.branchName,
          customerId: candidate.customerId,
          customerName: candidate.name,
          customerPhone: candidate.phone || 'Not provided',
          nomineeName: candidate.nomineeName || 'Not provided',
          nomineePhone: candidate.nomineePhone || 'Not provided',
          nomineeRelation: candidate.nomineeRelation,
          residentialAddress: candidate.address,
          verificationStatus: existingRecord.status,
          verificationRecord: existingRecord,
        });
      };

      monitoredCustomers
        .filter((c: MonitoredCustomer) =>
          matchesGroupMember(c.groupId, c.groupName, c.branchId, c.branchName)
        )
        .forEach((c: MonitoredCustomer) => {
          const upperId = c.id.trim().toUpperCase();
          const app = applicantById.get(upperId);
          const rawCl = clientById.get(upperId);
          const fd = rawCl?.formData || rawCl || {};

          registerMember({
            customerId: c.id,
            name: firstNonEmpty(c.name, app?.customerName, fd.fullName, fd.name, c.id),
            phone: firstNonEmpty(c.phone, app?.phone, fd.phone, fd.mobile),
            nomineeName: firstNonEmpty(c.nomineeName, app?.nomineeName, fd.nominee?.name, fd.nomineeName),
            nomineePhone: firstNonEmpty(c.nomineePhone, app?.nomineePhone, fd.nominee?.phone, fd.nomineePhone),
            nomineeRelation: firstNonEmpty(c.nomineeRelation, app?.nomineeRelation, fd.nominee?.relation),
            address: formatFullAddress({
              address: firstNonEmpty(c.address, app?.address, fd.address),
              city: firstNonEmpty(c.city, app?.city, fd.city),
              district: app?.district,
              state: firstNonEmpty(c.state, app?.state, fd.state),
              pincode: firstNonEmpty(c.pincode, app?.pincode, fd.pincode),
            }),
          });
        });

      // Include CreditApplicants assigned to the group who might not be in monitoredCustomers yet
      creditApplicants
        .filter((app) => {
          const appGroupToken = (app.groupName || '').trim();
          const parsedCode = (/^([A-Z0-9_-]+)/i.exec(appGroupToken)?.[1] || '').trim();
          return matchesGroupMember(parsedCode, appGroupToken, app.branchId, undefined);
        })
        .forEach((app) => {
          const upperId = (app.customerId || app.id).trim().toUpperCase();
          if (memberMap.has(upperId)) return;
          registerMember({
            customerId: app.customerId || app.id,
            name: app.customerName,
            phone: app.phone,
            nomineeName: app.nomineeName || '',
            nomineePhone: app.nomineePhone || '',
            nomineeRelation: app.nomineeRelation,
            address: formatFullAddress({
              address: app.address,
              city: app.city,
              district: app.district,
              state: app.state,
              pincode: app.pincode,
            }),
          });
        });

      const members = Array.from(memberMap.values());
      const verifiedCount = members.filter((m) => m.verificationStatus === 'Cross-Verified').length;
      const correctionCount = members.filter(
        (m) => m.verificationStatus === 'Correction Required'
      ).length;
      const partiallyCount = members.filter(
        (m) => m.verificationStatus === 'Partially Verified'
      ).length;

      let groupStatus: CrossVerificationStatus = 'Pending Verification';
      if (correctionCount > 0) {
        groupStatus = 'Correction Required';
      } else if (members.length > 0 && verifiedCount === members.length) {
        groupStatus = 'Cross-Verified';
      } else if (verifiedCount > 0 || partiallyCount > 0) {
        groupStatus = 'Partially Verified';
      }

      return {
        id: group.id,
        name: group.name,
        branchId: resolvedBranch.branchId,
        branchName: resolvedBranch.branchName,
        totalMembers: members.length,
        verificationStatus: groupStatus,
        verifiedCount,
        correctionCount,
        members,
      };
    })
    .filter((g): g is HRCollectionGroupSummary => Boolean(g));
}

/**
 * Loads Gold Loan customer & nominee records ONLY (strips weights, vault trays, gold rates & amounts).
 */
export function getHRGoldLoanCustomers(
  actor?: AuthUser | null,
  branchFilterId?: string | null
): HRGoldCustomerSummary[] {
  if (actor) assertHRCrossVerificationAccess(actor);

  const branches = getStoredBranches();
  const verifications = getAllHRCrossVerifications();
  const monitoredCustomers = getMonitoredCustomers(null);
  const rawClients = getStoredRawClientRecords();

  const findCustomerFallback = (name?: string, mobile?: string) => {
    const cleanPhone = (mobile || '').replace(/\D/g, '').slice(-10);
    const cleanName = (name || '').trim().toLowerCase();
    return (
      monitoredCustomers.find(
        (c) =>
          (cleanPhone && c.phone.replace(/\D/g, '').slice(-10) === cleanPhone) ||
          (cleanName && c.name.trim().toLowerCase() === cleanName)
      ) ||
      rawClients.find((cl) => {
        const p = String(cl?.phone || cl?.formData?.phone || '').replace(/\D/g, '').slice(-10);
        const n = String(cl?.name || cl?.formData?.fullName || '').trim().toLowerCase();
        return (cleanPhone && p === cleanPhone) || (cleanName && n === cleanName);
      })
    );
  };

  return goldLoanService
    .getLoans()
    .map((loan): HRGoldCustomerSummary | null => {
      const resolvedBranch = resolveBranchLabel(loan.branchId, loan.branchName, branches);
      if (
        !isBranchAuthorizedForActor(actor, resolvedBranch.branchId, resolvedBranch.branchName) ||
        !matchesBranchFilter(branchFilterId, resolvedBranch.branchId, resolvedBranch.branchName)
      ) {
        return null;
      }

      const fallback = findCustomerFallback(loan.customerName, loan.customerMobile);
      const recordKey = buildVerificationRecordKey('GOLD_LOAN', loan.id);
      const existingRecord =
        verifications[recordKey] ||
        buildEmptyRecordShell({
          recordKey,
          loanType: 'GOLD_LOAN',
          recordId: loan.id,
          branchId: resolvedBranch.branchId,
          branchName: resolvedBranch.branchName,
          customerId: loan.id,
          customerName: loan.customerName,
        });

      return {
        recordKey,
        loanId: loan.id,
        branchId: resolvedBranch.branchId,
        branchName: resolvedBranch.branchName,
        customerName: loan.customerName || 'Customer',
        customerPhone: firstNonEmpty(loan.customerMobile, fallback?.phone, fallback?.formData?.phone, 'Not provided'),
        nomineeName: firstNonEmpty(
          loan.nomineeName,
          fallback?.nomineeName,
          fallback?.nominee?.name,
          fallback?.formData?.nomineeName,
          'Not provided'
        ),
        nomineePhone: firstNonEmpty(
          loan.nomineePhone,
          fallback?.nomineePhone,
          fallback?.nominee?.phone,
          fallback?.formData?.nomineePhone,
          'Not provided'
        ),
        nomineeRelation: firstNonEmpty(
          loan.nomineeRelationship,
          fallback?.nomineeRelation,
          fallback?.nominee?.relation
        ),
        residentialAddress: formatFullAddress({
          address: firstNonEmpty(loan.customerAddress, fallback?.address, fallback?.formData?.address),
          city: fallback?.city || fallback?.formData?.city,
          state: fallback?.state || fallback?.formData?.state,
          pincode: fallback?.pincode || fallback?.formData?.pincode,
        }),
        verificationStatus: existingRecord.status,
        verificationRecord: existingRecord,
      };
    })
    .filter((item): item is HRGoldCustomerSummary => Boolean(item));
}

/**
 * Loads Business Loan customer, nominee, shop photo, home photo & uploaded documents ONLY
 * (strips sanction amount, EMI, tenure, collection ledger & pre-closure operations).
 */
export function getHRBusinessLoanCustomers(
  actor?: AuthUser | null,
  branchFilterId?: string | null
): HRBusinessCustomerSummary[] {
  if (actor) assertHRCrossVerificationAccess(actor);

  const branches = getStoredBranches();
  const verifications = getAllHRCrossVerifications();
  const monitoredCustomers = getMonitoredCustomers(null);
  const rawClients = getStoredRawClientRecords();

  return businessLoanService
    .getLoans()
    .map((loan): HRBusinessCustomerSummary | null => {
      const resolvedBranch = resolveBranchLabel(loan.branchId, loan.branchName, branches);
      if (
        !isBranchAuthorizedForActor(actor, resolvedBranch.branchId, resolvedBranch.branchName) ||
        !matchesBranchFilter(branchFilterId, resolvedBranch.branchId, resolvedBranch.branchName)
      ) {
        return null;
      }

      const cleanPhone = (loan.primaryMobile || '').replace(/\D/g, '').slice(-10);
      const cleanName = (loan.customerName || '').trim().toLowerCase();
      const linkedCustomer = monitoredCustomers.find(
        (c) =>
          (cleanPhone && c.phone.replace(/\D/g, '').slice(-10) === cleanPhone) ||
          (cleanName && c.name.trim().toLowerCase() === cleanName)
      );
      const linkedClient = rawClients.find((cl) => {
        const p = String(cl?.phone || cl?.formData?.phone || '').replace(/\D/g, '').slice(-10);
        const n = String(cl?.name || cl?.formData?.fullName || '').trim().toLowerCase();
        return (cleanPhone && p === cleanPhone) || (cleanName && n === cleanName);
      });

      const recordKey = buildVerificationRecordKey('BUSINESS_LOAN', loan.id);
      const existingRecord =
        verifications[recordKey] ||
        buildEmptyRecordShell({
          recordKey,
          loanType: 'BUSINESS_LOAN',
          recordId: loan.id,
          branchId: resolvedBranch.branchId,
          branchName: resolvedBranch.branchName,
          customerId: loan.id,
          customerName: loan.customerName,
        });

      const docDecisions = existingRecord.checklist.individualDocumentStatuses || {};
      const shopPhotoUrl = firstNonEmpty(
        loan.shopPhotoUrl,
        loan.documents?.liveShopPhoto?.fileUrl
      ) || undefined;
      const homePhotoUrl = firstNonEmpty(
        loan.homePhotoUrl,
        loan.documents?.homePhoto?.fileUrl,
        (linkedCustomer as any)?.homePhotoUrl,
        linkedClient?.kycData?.homePhotoUrl
      ) || undefined;

      const uploadedDocs: HRUploadedDocumentItem[] = [];
      const registerDoc = (
        id: string,
        name: string,
        category: HRUploadedDocumentItem['category'],
        fileUrl?: string,
        fileName?: string,
        description?: string,
        originalStatus?: string
      ) => {
        const detectedType = detectDocumentMediaType(fileUrl, fileName);
        uploadedDocs.push({
          id,
          name,
          type: detectedType,
          category,
          fileUrl: fileUrl || undefined,
          fileName: fileName || undefined,
          description,
          originalStatus,
          hrDecision: docDecisions[id] || 'PENDING',
        });
      };

      const checklistEntries = [
        {
          id: loan.documents?.applicantAndGuarantorPhotos?.id || 'DOC-1',
          name: loan.documents?.applicantAndGuarantorPhotos?.title || 'Applicant & Guarantor Photos',
          category: 'DOCUMENT' as const,
          item: loan.documents?.applicantAndGuarantorPhotos,
        },
        {
          id: loan.documents?.personalKycProofs?.id || 'DOC-2',
          name: loan.documents?.personalKycProofs?.title || 'Personal KYC Proofs (Aadhaar & PAN)',
          category: 'DOCUMENT' as const,
          item: loan.documents?.personalKycProofs,
        },
        {
          id: loan.documents?.liveShopPhoto?.id || 'DOC-3',
          name: loan.documents?.liveShopPhoto?.title || 'Live Shop Photo with Nameboard',
          category: 'SHOP_PHOTO' as const,
          item: loan.documents?.liveShopPhoto,
          fallbackUrl: shopPhotoUrl,
        },
        {
          id: loan.documents?.homePhoto?.id || 'DOC-HOME',
          name: loan.documents?.homePhoto?.title || 'Customer Residence / Home Photo',
          category: 'HOME_PHOTO' as const,
          item: loan.documents?.homePhoto,
          fallbackUrl: homePhotoUrl,
        },
        {
          id: loan.documents?.businessProof?.id || 'DOC-4',
          name: loan.documents?.businessProof?.title || 'Business Proof (MSME / GST / License)',
          category: 'DOCUMENT' as const,
          item: loan.documents?.businessProof,
        },
        {
          id: loan.documents?.bankingProof?.id || 'DOC-5',
          name: loan.documents?.bankingProof?.title || 'Banking Proof (Passbook / Statement)',
          category: 'DOCUMENT' as const,
          item: loan.documents?.bankingProof,
        },
      ];

      for (const entry of checklistEntries) {
        registerDoc(
          entry.id,
          entry.name,
          entry.category,
          firstNonEmpty(entry.item?.fileUrl, entry.fallbackUrl) || undefined,
          entry.item?.fileName,
          entry.item?.description,
          entry.item?.status
        );
      }

      if (loan.rentalAgreementUrl) {
        registerDoc(
          'DOC-RENT',
          'Shop Rental Agreement',
          'DOCUMENT',
          loan.rentalAgreementUrl,
          'rental-agreement',
          'Commercial Premises Agreement'
        );
      }

      return {
        recordKey,
        loanId: loan.id,
        branchId: resolvedBranch.branchId,
        branchName: resolvedBranch.branchName,
        businessName: loan.businessName,
        customerName: loan.customerName || 'Customer',
        customerPhone: firstNonEmpty(loan.primaryMobile, loan.alternateMobile, 'Not provided'),
        nomineeName: firstNonEmpty(loan.coApplicant?.fullName, loan.fatherOrSpouseName, 'Not provided'),
        nomineePhone: firstNonEmpty(loan.coApplicant?.mobileNo, loan.alternateMobile, 'Not provided'),
        nomineeRelation: loan.coApplicant?.relationship,
        residentialAddress: formatFullAddress({
          address: loan.residentialAddress,
          city: resolvedBranch.branchName,
          pincode: loan.pinCode,
        }),
        shopAddress: loan.shopAddress,
        shopPhotoUrl,
        homePhotoUrl,
        documents: uploadedDocs,
        verificationStatus: existingRecord.status,
        verificationRecord: existingRecord,
      };
    })
    .filter((item): item is HRBusinessCustomerSummary => Boolean(item));
}

/**
 * Updates ONLY HR cross-verification state & immutable audit history.
 * Preserves all original customer, nominee, group, and loan records unchanged.
 */
export function submitHRCrossVerification(
  params: {
    loanType: CrossVerificationLoanType;
    recordId: string;
    groupId?: string;
    groupName?: string;
    branchId: string;
    branchName: string;
    customerId?: string;
    customerName: string;
    checklist: CrossVerificationChecklist;
    action: CrossVerificationActionType;
    remarks: string;
  },
  actor: AuthUser
): HRCrossVerificationRecord {
  assertHRCrossVerificationAccess(actor);

  if (!isBranchAuthorizedForActor(actor, params.branchId, params.branchName)) {
    throw new Error(
      `403 Forbidden: Branch [${params.branchName || params.branchId}] is outside your authorized scope.`
    );
  }

  const trimmedRemarks = String(params.remarks || '').trim();
  if (
    (params.action === 'REQUEST_CORRECTION' || params.action === 'MARK_MISMATCH') &&
    !trimmedRemarks
  ) {
    throw new Error('Verification remarks are required when flagging a mismatch or requesting correction.');
  }

  const recordKey = buildVerificationRecordKey(params.loanType, params.recordId, params.groupId);
  const allRecords = readJsonStore<Record<string, HRCrossVerificationRecord>>(
    HR_CROSS_VERIFICATIONS_KEY,
    {}
  );
  const existing =
    allRecords[recordKey] ||
    buildEmptyRecordShell({
      recordKey,
      loanType: params.loanType,
      recordId: params.recordId,
      groupId: params.groupId,
      groupName: params.groupName,
      branchId: params.branchId,
      branchName: params.branchName,
      customerId: params.customerId,
      customerName: params.customerName,
    });

  const nextChecklist: CrossVerificationChecklist = {
    ...existing.checklist,
    ...params.checklist,
    individualDocumentStatuses: {
      ...(existing.checklist.individualDocumentStatuses || {}),
      ...(params.checklist.individualDocumentStatuses || {}),
    },
  };

  if (params.action === 'MARK_VERIFIED') {
    nextChecklist.customerNameVerified = 'VERIFIED';
    nextChecklist.customerPhoneVerified = 'VERIFIED';
    nextChecklist.nomineeNameVerified = 'VERIFIED';
    nextChecklist.nomineePhoneVerified = 'VERIFIED';
    nextChecklist.residentialAddressVerified = 'VERIFIED';
    if (params.loanType === 'BUSINESS_LOAN') {
      nextChecklist.shopPhotoVerified = 'VERIFIED';
      nextChecklist.homePhotoVerified = 'VERIFIED';
      nextChecklist.uploadedDocumentsVerified = 'VERIFIED';
    }
  } else if (params.action === 'REQUEST_CORRECTION') {
    // Preserve item flags; status helper returns Correction Required
  }

  const previousStatus = existing.status;
  const nextStatus = computeCrossVerificationStatus(params.loanType, nextChecklist, params.action);
  const { dateStr, timeStr, iso } = formatISTDateAndTime();
  const verifiedBy = actor.displayName || actor.email || 'HR Officer';
  const hrEmployeeId = actor.employeeId || actor.uid || 'EMP-HR';

  const auditEntry: CrossVerificationAuditEntry = {
    id: `HRCV-AUD-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    recordKey,
    loanType: params.loanType,
    recordId: params.recordId,
    customerName: params.customerName,
    branchId: params.branchId,
    verifiedBy,
    hrEmployeeId,
    verificationDate: dateStr,
    verificationTime: timeStr,
    timestampIso: iso,
    previousStatus,
    currentStatus: nextStatus,
    action: params.action,
    remarks: trimmedRemarks || `Status updated to ${nextStatus}`,
  };

  const updatedRecord: HRCrossVerificationRecord = {
    ...existing,
    recordKey,
    loanType: params.loanType,
    recordId: params.recordId,
    groupId: params.groupId || existing.groupId,
    groupName: params.groupName || existing.groupName,
    branchId: params.branchId,
    branchName: params.branchName,
    customerId: params.customerId || existing.customerId,
    customerName: params.customerName,
    status: nextStatus,
    checklist: nextChecklist,
    remarks: trimmedRemarks || existing.remarks,
    correctionReason:
      nextStatus === 'Correction Required'
        ? trimmedRemarks || existing.correctionReason
        : undefined,
    verifiedBy,
    hrEmployeeId,
    verificationDate: dateStr,
    verificationTime: timeStr,
    updatedAt: iso,
    history: [auditEntry, ...(existing.history || [])],
  };

  allRecords[recordKey] = updatedRecord;
  writeJsonStore(HR_CROSS_VERIFICATIONS_KEY, allRecords);

  const allAudits = readJsonStore<CrossVerificationAuditEntry[]>(
    HR_CROSS_VERIFICATION_AUDIT_KEY,
    []
  );
  allAudits.unshift(auditEntry);
  writeJsonStore(HR_CROSS_VERIFICATION_AUDIT_KEY, allAudits.slice(0, 500));

  emitVerificationUpdated();

  // Persist permanently to Supabase PostgreSQL without touching original customer/loan rows
  if (isSupabaseConfigured() && supabase) {
    supabase
      .from('documents')
      .upsert([
        {
          collection: 'hr_cross_verifications',
          id: recordKey,
          data: updatedRecord,
          is_deleted: false,
          updated_at: iso,
        },
        {
          collection: 'hr_cross_verification_audits',
          id: auditEntry.id,
          data: auditEntry,
          is_deleted: false,
          created_at: iso,
          updated_at: iso,
        },
      ])
      .then(
        ({ error }) => {
          if (error) console.warn('[Supabase] HR Cross-Verification save warning:', error.message);
        },
        (err: unknown) => {
          console.warn('[Supabase] HR Cross-Verification network warning:', err);
        }
      );
  }

  return updatedRecord;
}
