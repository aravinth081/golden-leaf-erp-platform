// ──────────────────────────────────────────────────
// GOLDEN LEAF FINANCE — MONITORING DATA SERVICE
// Authoritative single source of truth for Admin Monitoring views:
// • Customer Monitoring (Customer Management + Digital KYC)
// • Loan Monitoring (Loan Management + 4-Stage Approval Workflow)
// • Collection Monitoring (Daily Collections, Planner & Delay Tracking)
// • Attendance Monitoring (GPS, Selfie, Login/Logout & Reports)
// All data strictly honors branch context (selectedBranchId).
// ──────────────────────────────────────────────────

import { getStoredBranches, type DetailedBranch } from './branchService';
import { matchBranchId } from './creditManagerService';
import {
  getAllGPSRecords,
  getTodayStr,
  formatTime,
  type GPSAttendanceRecord,
} from './gpsAttendanceService';
import { getAttendanceRecords } from './attendanceGateService';
import { getStoredStaffProfiles } from './staffService';
import { isRelievedLockActive } from './employeeOffboardingSecurityService';
import {
  mergeEmployeeDirectory,
  doesEmployeeMatchBranch,
  isCorporateHQBranchName,
  PDF_ROLE_LABELS,
  type PDFEmployee,
} from '../utils/employeeDirectoryMerge';
import type { StaffProfile } from '../types/staff.types';
import { resolveAttendanceStatusForPunch } from '../utils/attendanceRules';
import { supabase, isSupabaseConfigured } from '../lib/supabase';
import {
  addCycleDateOffset,
  normalizeDefaultGroupEmi,
  type LoanCollectionCycle,
} from '../utils/loanCycleRules';
import { filterByBranchIfScoped } from '../utils/croAccessScope';
import { getAuthenticatedSessionRole } from '../utils/adminVisibility';
import { isDailyClosingEnabledForRole } from '../utils/featureFlags';
import { isAdminOrSuperAdminRole } from '../types/auth.types';

// ══════════════════════════════════════════════════════════
// 1. CUSTOMER MONITORING DATA TYPES & METHODS
// ══════════════════════════════════════════════════════════

export interface MonitoredCustomer {
  id: string;
  name: string;
  phone: string;
  branchId: string;
  branchName: string;
  centerName: string;
  groupName: string;
  groupId?: string;
  address: string;
  city: string;
  state: string;
  pincode: string;
  // Digital KYC (Strictly PDF-defined)
  aadhaarNumber: string;
  aadhaarFrontAvailable: boolean;
  aadhaarFrontUrl?: string;
  aadhaarBackAvailable: boolean;
  aadhaarBackUrl?: string;
  panNumber: string;
  voterId: string;
  rationCard?: string;
  customerPhotoAvailable: boolean;
  customerPhotoUrl?: string;
  nomineePhotoAvailable: boolean;
  nomineePhotoUrl?: string;
  nomineeName: string;
  nomineeRelation: string;
  nomineePhone: string;
  nomineeAadhaar?: string;
  nomineePanNumber?: string;
  nomineeVoterId?: string;
  nomineeRationCard?: string;
  kycStatus: 'Verified' | 'Pending' | 'Incomplete' | 'Rejected';
  // Customer Status
  status: 'Active' | 'Inactive';
  registrationDate: string;
  activeLoanId?: string;
  activeLoanAmount?: number;
  outstandingBalance?: number;
  history: {
    date: string;
    event: string;
    remarks: string;
  }[];
}

const SEED_CUSTOMERS: MonitoredCustomer[] = [];


const CUSTOMER_STORAGE_KEY = 'glf_monitored_customers_master';
const GROUPS_STORAGE_KEY = 'glf_collection_groups_master';

export const COLLECTION_WEEKDAYS = [
  'Monday',
  'Tuesday',
  'Wednesday',
  'Thursday',
  'Friday',
  'Saturday',
  'Sunday',
] as const;

export type CollectionWeekday = (typeof COLLECTION_WEEKDAYS)[number];

export interface BranchCollectionGroup {
  id: string;
  name: string;
  groupPhone?: string;
  branchId: string;
  branchName?: string;
  assignedEmployeeId?: string;
  assignedEmployeeName?: string;
  assignedEmployeeRole?: string;
  collectionDay?: CollectionWeekday;
  collectionFrequency?: LoanCollectionCycle;
  loanAmount?: number;
  tenorWeeks?: number;
  interestRateAnnual?: number;
  installmentAmount?: number;
  manualEmiOverride?: boolean;
  totalInterest?: number;
  totalPayable?: number;
  netDisbursement?: number;
  updatedAt?: string;
}

export const SEED_COLLECTION_GROUPS: BranchCollectionGroup[] = [];

let isMonitoringCloudSynced = false;
let lastMonitoringCloudSyncAt = 0;
let activeCloudSyncPromise: Promise<void> | null = null;

/** True once monitoring data has completed at least one cloud sync pass. */
export function hasMonitoringCloudSynced(): boolean {
  return isMonitoringCloudSynced && lastMonitoringCloudSyncAt > 0;
}

function mergeCustomerEnrichmentFromCloud(
  existingList: MonitoredCustomer[],
  clientDocs: any[],
  applicantDocs: any[]
): MonitoredCustomer[] {
  const byId = new Map<string, MonitoredCustomer>();
  for (const c of existingList) {
    if (c?.id) byId.set(c.id, c);
  }

  const pickStr = (...vals: unknown[]): string => {
    for (const v of vals) {
      const s = String(v || '').trim();
      if (s && s !== '—' && s !== '-' && s.toLowerCase() !== 'null' && s.toLowerCase() !== 'undefined') {
        return s;
      }
    }
    return '';
  };

  const parseGrpId = (raw?: string): string => {
    const clean = String(raw || '').trim();
    const m = /^([A-Z0-9_-]+)\s*\(/i.exec(clean);
    if (m) return m[1].toUpperCase();
    const dash = /^([A-Z0-9_-]+)\s*-/i.exec(clean);
    return dash ? dash[1].toUpperCase() : clean;
  };

  for (const doc of clientDocs || []) {
    if (!doc || doc.isDeleted) continue;
    const f = doc.formData || doc;
    const kyc = doc.kycData || {};
    const id = pickStr(doc.id, f.clientId, f.customerId);
    if (!id) continue;
    const prev = byId.get(id);
    const groupLabel = pickStr(prev?.groupName, f.groupId, f.centerName);
    const resolvedGroupId = pickStr(prev?.groupId, f.groupCode, parseGrpId(groupLabel));
    byId.set(id, {
      ...(prev || ({} as MonitoredCustomer)),
      id,
      name: pickStr(prev?.name, f.fullName, f.clientName, f.name) || id,
      spouseName: pickStr((prev as any)?.spouseName, f.guardianName, f.spouseName),
      phone: pickStr(prev?.phone, f.phone, f.mobile),
      alternatePhone: pickStr((prev as any)?.alternatePhone, f.alternatePhone),
      branchId: pickStr(prev?.branchId, f.branchId) || 'BR-01',
      branchName: pickStr(prev?.branchName, f.branchName) || 'Main Branch',
      centerName: pickStr(prev?.centerName, f.centerName, groupLabel) || 'Center 01',
      groupId: resolvedGroupId || groupLabel,
      groupName: groupLabel || resolvedGroupId,
      address: pickStr(prev?.address, f.address),
      city: pickStr(prev?.city, f.city),
      state: pickStr(prev?.state, f.state),
      pincode: pickStr(prev?.pincode, f.pincode),
      aadhaarNumber: pickStr(prev?.aadhaarNumber, f.aadhaarNumber, kyc.aadhaarNumber),
      aadhaarFrontAvailable: Boolean(prev?.aadhaarFrontAvailable || kyc.aadhaarUrl),
      aadhaarBackAvailable: Boolean(prev?.aadhaarBackAvailable || kyc.aadhaarBackUrl),
      aadhaarFrontUrl: pickStr(prev?.aadhaarFrontUrl, kyc.aadhaarUrl),
      aadhaarBackUrl: pickStr(prev?.aadhaarBackUrl, kyc.aadhaarBackUrl),
      panNumber: pickStr(prev?.panNumber, f.panNumber, kyc.panNumber),
      voterId: pickStr(prev?.voterId, f.voterId, kyc.voterId),
      rationCard: pickStr(prev?.rationCard, f.rationCard, kyc.rationCard),
      customerPhotoAvailable: Boolean(prev?.customerPhotoAvailable || kyc.photoUrl),
      nomineePhotoAvailable: Boolean(prev?.nomineePhotoAvailable || kyc.nomineePhotoUrl),
      nomineeName: pickStr(prev?.nomineeName, f.nomineeName),
      nomineeRelation: pickStr(prev?.nomineeRelation, f.nomineeRelation),
      nomineePhone: pickStr(prev?.nomineePhone, f.nomineePhone),
      nomineeAadhaar: pickStr(prev?.nomineeAadhaar, f.nomineeAadhaar),
      nomineePanNumber: pickStr(prev?.nomineePanNumber, f.nomineePanNumber),
      nomineeVoterId: pickStr(prev?.nomineeVoterId, f.nomineeVoterId),
      nomineeRationCard: pickStr(prev?.nomineeRationCard, f.nomineeRationCard),
      kycStatus: prev?.kycStatus || 'Verified',
      status: prev?.status || 'Active',
      registrationDate: pickStr(prev?.registrationDate, f.enrolledDate, doc.createdAt),
      activeLoanAmount: prev?.activeLoanAmount || Number(f.requestedAmount || 0) || undefined,
      history: prev?.history || [],
    } as MonitoredCustomer);
  }

  for (const app of applicantDocs || []) {
    if (!app) continue;
    const id = pickStr(app.customerId, app.clientId);
    if (!id) continue;
    const prev = byId.get(id);
    const guard =
      app.fatherOrSpouseName && String(app.fatherOrSpouseName).trim().toLowerCase() !== 'guardian'
        ? app.fatherOrSpouseName
        : '';
    const groupLabel = pickStr(prev?.groupName, app.groupName, app.centerName);
    byId.set(id, {
      ...(prev || ({} as MonitoredCustomer)),
      id,
      name: pickStr(prev?.name, app.customerName) || id,
      spouseName: pickStr((prev as any)?.spouseName, guard),
      phone: pickStr(prev?.phone, app.phone),
      alternatePhone: pickStr((prev as any)?.alternatePhone, app.alternatePhone),
      branchId: pickStr(prev?.branchId, app.branchId) || 'BR-01',
      branchName: prev?.branchName || 'Main Branch',
      centerName: pickStr(prev?.centerName, app.centerName, groupLabel) || 'Center 01',
      groupId: pickStr(prev?.groupId, parseGrpId(groupLabel)),
      groupName: groupLabel,
      address: pickStr(prev?.address, app.address),
      city: pickStr(prev?.city, app.city),
      state: prev?.state || 'Tamil Nadu',
      pincode: prev?.pincode || '',
      aadhaarNumber: pickStr(prev?.aadhaarNumber, app.aadhaarNumber),
      aadhaarFrontAvailable: Boolean(prev?.aadhaarFrontAvailable || app.aadhaarFrontUrl),
      aadhaarBackAvailable: Boolean(prev?.aadhaarBackAvailable || app.aadhaarBackUrl),
      aadhaarFrontUrl: pickStr(prev?.aadhaarFrontUrl, app.aadhaarFrontUrl),
      aadhaarBackUrl: pickStr(prev?.aadhaarBackUrl, app.aadhaarBackUrl),
      panNumber: pickStr(prev?.panNumber, app.panNumber),
      voterId: pickStr(prev?.voterId, app.voterId),
      rationCard: pickStr(prev?.rationCard, app.rationCard),
      customerPhotoAvailable: Boolean(prev?.customerPhotoAvailable || app.customerPhotoUrl),
      nomineePhotoAvailable: Boolean(prev?.nomineePhotoAvailable || app.nomineePhotoUrl),
      nomineeName: pickStr(prev?.nomineeName, app.nomineeName),
      nomineeRelation: pickStr(prev?.nomineeRelation, app.nomineeRelation),
      nomineePhone: pickStr(prev?.nomineePhone, app.nomineePhone),
      nomineeAadhaar: pickStr(prev?.nomineeAadhaar, app.nomineeAadhaar),
      nomineePanNumber: pickStr(prev?.nomineePanNumber, app.nomineePanNumber),
      nomineeVoterId: pickStr(prev?.nomineeVoterId, app.nomineeVoterId),
      nomineeRationCard: pickStr(prev?.nomineeRationCard, app.nomineeRationCard),
      kycStatus: prev?.kycStatus || 'Verified',
      status: prev?.status || 'Active',
      registrationDate: pickStr(prev?.registrationDate, app.submittedAt),
      activeLoanAmount: prev?.activeLoanAmount || Number(app.loanAmount || 0) || undefined,
      history: prev?.history || [],
    } as MonitoredCustomer);
  }

  return Array.from(byId.values());
}

export async function refreshMonitoringDataFromCloud(force = false): Promise<void> {
  if (!isSupabaseConfigured() || !supabase) return;
  const now = Date.now();
  if (!force && isMonitoringCloudSynced && now - lastMonitoringCloudSyncAt < 10000) {
    return;
  }
  if (activeCloudSyncPromise) return activeCloudSyncPromise;

  isMonitoringCloudSynced = true;
  activeCloudSyncPromise = (async () => {
    try {
      const writeSyncedCache = (
        items: any[],
        storageKey: string,
        eventName?: string,
        allowEmpty = false
      ) => {
        if (items.length === 0 && !allowEmpty) return;
        try {
          const serialized = JSON.stringify(items);
          const prev = localStorage.getItem(storageKey);
          localStorage.setItem(storageKey, serialized);
          if (eventName && prev !== serialized && typeof window !== 'undefined') {
            window.dispatchEvent(new CustomEvent(eventName));
          }
        } catch (quotaErr) {
          console.warn(`[Monitoring] Skipped local cache for ${storageKey} (storage full):`, quotaErr);
        }
      };

      const fetchDocsResult = async (
        collectionName: string,
        maxRows: number
      ): Promise<{ ok: boolean; items: any[] }> => {
        const { data: rows, error } = await supabase!
          .from('documents')
          .select('data')
          .eq('collection', collectionName)
          .eq('is_deleted', false)
          .order('updated_at', { ascending: false })
          .limit(maxRows);
        if (error || !Array.isArray(rows)) return { ok: false, items: [] };
        return { ok: true, items: rows.map((r: any) => r.data).filter(Boolean) };
      };

      const [groupsRes, rawCustomersRes, loansRes, collectionsRes, clientsRes, applicantsRes] =
        await Promise.all([
          fetchDocsResult('collection_groups', 500),
          fetchDocsResult('customers', 1000),
          fetchDocsResult('loans', 1000),
          fetchDocsResult('collections', 1000),
          fetchDocsResult('clients', 1000),
          fetchDocsResult('credit_applicants', 1000),
        ]);

      if (groupsRes.ok) {
        writeSyncedCache(groupsRes.items, GROUPS_STORAGE_KEY, 'glf-collection-groups-updated', true);
      }
      if (rawCustomersRes.ok || clientsRes.ok || applicantsRes.ok) {
        const enrichedCustomers = mergeCustomerEnrichmentFromCloud(
          rawCustomersRes.items,
          clientsRes.items,
          applicantsRes.items
        );
        writeSyncedCache(
          enrichedCustomers,
          CUSTOMER_STORAGE_KEY,
          'glf-customers-updated',
          rawCustomersRes.ok && clientsRes.ok && applicantsRes.ok
        );
      }
      if (loansRes.ok) {
        writeSyncedCache(loansRes.items, LOAN_STORAGE_KEY, 'glf-loans-updated', true);
      }
      if (collectionsRes.ok) {
        writeSyncedCache(
          collectionsRes.items,
          COLLECTION_STORAGE_KEY,
          'glf-collections-updated',
          true
        );
      }
      lastMonitoringCloudSyncAt = Date.now();
    } catch (e: unknown) {
      console.warn('[Supabase] Monitoring cloud sync error:', e);
    } finally {
      activeCloudSyncPromise = null;
    }
  })();

  return activeCloudSyncPromise;
}

// Parsed lists, keyed by the stored string so a write from anywhere invalidates the entry.
const parsedCache = new Map<string, { raw: string; list: any[] }>();

function readList<T>(key: string): T[] {
  const raw = localStorage.getItem(key);
  if (!raw) return [];
  let entry = parsedCache.get(key);
  if (!entry || entry.raw !== raw) {
    const parsed = JSON.parse(raw);
    entry = { raw, list: Array.isArray(parsed) ? parsed.filter(Boolean) : [] };
    parsedCache.set(key, entry);
  }
  return entry.list.slice() as T[]; // callers push/replace items in the returned array
}

function normalizeGroupEmiRecord(group: BranchCollectionGroup): BranchCollectionGroup {
  if (!group || !group.installmentAmount || group.manualEmiOverride) return group;
  const normalized = normalizeDefaultGroupEmi(group.installmentAmount, {
    manualOverride: group.manualEmiOverride,
  });
  if (normalized === group.installmentAmount) return group;
  const tenor = Math.max(1, Number(group.tenorWeeks || 18));
  const principal = Math.max(0, Number(group.loanAmount || 0));
  const totalPayable = normalized * tenor;
  return {
    ...group,
    installmentAmount: normalized,
    totalPayable,
    ...(principal > 0 ? { totalInterest: Math.max(0, totalPayable - principal) } : {}),
  };
}

export function getBranchCollectionGroups(branchId?: string | null): BranchCollectionGroup[] {
  let list: BranchCollectionGroup[] = [];
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      list = readList<BranchCollectionGroup>(GROUPS_STORAGE_KEY).map(normalizeGroupEmiRecord);
    }
  } catch (e) {
    console.warn('Error reading collection groups', e);
  }

  if (!isMonitoringCloudSynced && isSupabaseConfigured() && supabase) {
    void refreshMonitoringDataFromCloud(false);
  }

  if (!branchId || branchId === 'all') return list.filter(Boolean);
  const targetNorm = branchId.trim().toLowerCase();
  let matchedBranch: DetailedBranch | undefined;
  try {
    const branches = getStoredBranches();
    matchedBranch = branches.find(
      (b) =>
        b.id.trim().toLowerCase() === targetNorm ||
        (b.code || '').trim().toLowerCase() === targetNorm ||
        b.name.trim().toLowerCase() === targetNorm
    );
  } catch {
    matchedBranch = undefined;
  }

  const validTokens = new Set<string>(
    [targetNorm, matchedBranch?.id, matchedBranch?.code, matchedBranch?.name]
      .filter((v): v is string => Boolean(v && v.trim()))
      .map((v) => v.trim().toLowerCase())
  );

  return list.filter((g) => {
    if (!g) return false;
    const gBranchId = (g.branchId || '').trim().toLowerCase();
    const gBranchName = (g.branchName || '').trim().toLowerCase();
    if (validTokens.has(gBranchId) || validTokens.has(gBranchName)) return true;
    if (
      validTokens.has('br-01') &&
      (gBranchId === 'b1' || gBranchName.includes('anna nagar'))
    ) {
      return true;
    }
    return false;
  });
}

export function saveBranchCollectionGroups(groups: BranchCollectionGroup[]): void {
  try {
    localStorage.setItem(GROUPS_STORAGE_KEY, JSON.stringify(groups));
    window.dispatchEvent(new CustomEvent('glf-collection-groups-updated'));
  } catch (e) {
    console.error('Failed to save collection groups to localStorage:', e);
  }

  if (isSupabaseConfigured() && supabase && groups.length > 0) {
    const upsertRows = groups.map((g) => ({
      collection: 'collection_groups',
      id: g.id,
      data: g,
      is_deleted: false,
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    }));
    supabase.from('documents').upsert(upsertRows).then(({ error }) => {
      if (error) console.warn('[Supabase] Collection groups sync error:', error);
    }, (e: unknown) => console.warn('[Supabase] Collection groups sync failed:', e));
  }
}

export function generateNextGroupId(branchId?: string): string {
  const all = getBranchCollectionGroups(null);
  const numericIds = all
    .map((g) => {
      const match = g.id.match(/\d+$/);
      return match ? parseInt(match[0], 10) : 0;
    })
    .filter((n) => !isNaN(n));
  const maxId = numericIds.length > 0 ? Math.max(...numericIds) : 0;
  return `GRP-${String(maxId + 1).padStart(3, '0')}`;
}

export function addBranchCollectionGroup(group: BranchCollectionGroup): BranchCollectionGroup {
  const all = getBranchCollectionGroups(null);
  const updated = [...all, group];
  saveBranchCollectionGroups(updated);
  return group;
}

export function updateBranchCollectionGroup(
  groupId: string,
  patch: Partial<BranchCollectionGroup>
): BranchCollectionGroup | null {
  const all = getBranchCollectionGroups(null);
  const index = all.findIndex((g) => g.id === groupId);
  if (index === -1) return null;
  const existing = all[index];
  const rawMerged: BranchCollectionGroup = {
    ...existing,
    ...patch,
    id: groupId,
    updatedAt: patch.updatedAt ?? new Date().toISOString(),
  };
  const updatedGroup = normalizeGroupEmiRecord(rawMerged);
  all[index] = updatedGroup;
  saveBranchCollectionGroups(all);

  // If group name changed, synchronize with customers assigned to this group
  if (patch.name && patch.name !== existing.name) {
    const customers = getMonitoredCustomers(null);
    let customerChanged = false;
    const updatedCusts = customers.map((c) => {
      if (c.groupId === groupId || c.groupName === existing.name) {
        customerChanged = true;
        return { ...c, groupId, groupName: patch.name! };
      }
      return c;
    });
    if (customerChanged) {
      saveMonitoredCustomers(updatedCusts);
    }
  }

  // Propagate group installment changes to non-manually-overridden Credit Manager applicants in the queue
  if (
    patch.installmentAmount !== undefined &&
    updatedGroup.installmentAmount &&
    updatedGroup.installmentAmount > 0
  ) {
    try {
      const rawApps = localStorage.getItem('glf_credit_manager_applicants_v1');
      if (rawApps) {
        const parsedApps = JSON.parse(rawApps);
        if (Array.isArray(parsedApps)) {
          const gIdLower = updatedGroup.id.trim().toLowerCase();
          const gNameLower = (updatedGroup.name || '').trim().toLowerCase();
          let appChanged = false;
          const nextApps = parsedApps.map((app: any) => {
            if (!app || app.manualEmiOverride) return app;
            const grpTok = String(app.groupName || '').trim().toLowerCase();
            const ctrTok = String(app.centerName || '').trim().toLowerCase();
            const matches =
              (gIdLower && (grpTok.includes(gIdLower) || ctrTok.includes(gIdLower))) ||
              (gNameLower && (grpTok.includes(gNameLower) || ctrTok.includes(gNameLower)));
            if (!matches) return app;
            const tenor = Math.max(1, Number(app.recommendedTenor || app.tenorWeeks || updatedGroup.tenorWeeks || 25));
            const principal = Math.max(0, Number(app.recommendedAmount || app.loanAmount || updatedGroup.loanAmount || 0));
            const totalPayable =
              updatedGroup.totalPayable && updatedGroup.tenorWeeks === tenor
                ? Math.round(updatedGroup.totalPayable)
                : Math.round(updatedGroup.installmentAmount! * tenor);
            appChanged = true;
            return {
              ...app,
              proposedEmi: Math.round(updatedGroup.installmentAmount!),
              totalPayable,
              ...(principal > 0 ? { totalInterest: Math.max(0, totalPayable - principal) } : {}),
            };
          });
          if (appChanged) {
            localStorage.setItem('glf_credit_manager_applicants_v1', JSON.stringify(nextApps));
            if (typeof window !== 'undefined') {
              window.dispatchEvent(new CustomEvent('glf_credit_manager_updated'));
            }
          }
        }
      }
    } catch {}
  }

  return updatedGroup;
}

export function deleteBranchCollectionGroup(groupId: string): boolean {
  const all = getBranchCollectionGroups(null);
  const filtered = all.filter((g) => g.id !== groupId);
  if (filtered.length === all.length) return false;
  saveBranchCollectionGroups(filtered);

  if (isSupabaseConfigured() && supabase) {
    supabase
      .from('documents')
      .update({ is_deleted: true, updated_at: new Date().toISOString() })
      .eq('collection', 'collection_groups')
      .eq('id', groupId)
      .then(
        ({ error }) => {
          if (error) console.warn('[Supabase] Collection group delete error:', error);
        },
        (e: unknown) => console.warn('[Supabase] Collection group delete failed:', e)
      );
  }
  return true;
}

/**
 * Returns active, non-admin enrolled employees belonging strictly to the requested branch
 * (merging staff_users profiles + employee documents without inventing mock names).
 */
export function getBranchAssignableEmployees(
  branchIdOrName?: string | null,
  overrides?: {
    staffProfiles?: StaffProfile[];
    employeeDocs?: Partial<PDFEmployee>[];
    branches?: DetailedBranch[];
    includeAllBranchCROs?: boolean;
    fieldOfficersOnly?: boolean;
    includeTestRecords?: boolean;
  }
): PDFEmployee[] {
  const branches = overrides?.branches ?? getStoredBranches();
  const staffProfiles = overrides?.staffProfiles ?? getStoredStaffProfiles();
  const includeAllBranchCROs = overrides?.includeAllBranchCROs === true;
  const fieldOfficersOnly = overrides?.fieldOfficersOnly === true;
  const includeTestRecords = overrides?.includeTestRecords === true;

  let employeeDocs: Partial<PDFEmployee>[] = overrides?.employeeDocs ?? [];
  if (!overrides?.employeeDocs) {
    try {
      const storageObj =
        typeof window !== 'undefined' && window.localStorage
          ? window.localStorage
          : typeof globalThis !== 'undefined'
          ? (globalThis as any).localStorage
          : undefined;
      if (storageObj) {
        const stored =
          storageObj.getItem('glf_pdf_strict_employees_master') ||
          storageObj.getItem('glf_employees_cache');
        if (stored) {
          const parsed = JSON.parse(stored);
          if (Array.isArray(parsed)) {
            employeeDocs = parsed.filter(
              (e: any) =>
                e &&
                typeof e === 'object' &&
                (!e.source || e.source !== 'staff_users' || e.status === 'RELIEVED (INACTIVE)')
            );
          }
        }
      }
    } catch (e) {
      console.warn('Error loading stored employee docs for group assignment:', e);
    }
  }

  const merged = mergeEmployeeDirectory(staffProfiles, employeeDocs, branches).filter(
    (emp) =>
      emp.status === 'active' &&
      !isRelievedLockActive({ uid: emp.staffProfileId, employeeId: emp.id }) &&
      emp.role !== 'admin' &&
      emp.role !== 'hr_payroll_manager' &&
      (!fieldOfficersOnly || emp.role === 'collection_agent') &&
      (includeTestRecords ||
        (!/^EMP-TEST-/i.test(emp.id || '') &&
          !/^STF-TEST-/i.test(emp.staffProfileId || '') &&
          !/^EMP-TEST-/i.test(emp.employeeDocId || '')))
  );

  let scoped = merged;
  const targetClean = (branchIdOrName || '').trim();
  const norm = targetClean.toLowerCase();
  const targetBranch =
    targetClean && norm !== 'all'
      ? branches.find(
          (b) =>
            b.id.trim().toLowerCase() === norm ||
            (b.code || '').trim().toLowerCase() === norm ||
            b.name.trim().toLowerCase() === norm
        )
      : undefined;

  const isInTargetBranch = (emp: PDFEmployee): boolean => {
    if (!targetClean || norm === 'all') return true;
    if (targetBranch) {
      return doesEmployeeMatchBranch(emp, targetBranch);
    }
    const empBranchId = (emp.branchId || '').trim().toLowerCase();
    const empBranchName = (emp.branchName || '').trim().toLowerCase();
    return empBranchId === norm || empBranchName === norm;
  };

  if (targetClean && norm !== 'all') {
    scoped = merged.filter((emp) => {
      if (isInTargetBranch(emp)) return true;
      // Only include cross-branch CROs / Corporate HQ when explicitly enabled
      if (includeAllBranchCROs && emp.role === 'collection_agent') return true;
      if (
        includeAllBranchCROs &&
        ((emp.branchId || '').trim().toUpperCase() === 'ALL' ||
          isCorporateHQBranchName(emp.branchName))
      ) {
        return true;
      }
      return false;
    });
  }

  const roleRank = (role: PDFEmployee['role']): number => {
    if (role === 'collection_agent') return 0;
    if (role === 'credit_manager') return 1;
    if (role === 'branch_manager') return 2;
    return 3;
  };

  return [...scoped].sort((a, b) => {
    const aInBranch = isInTargetBranch(a) ? 0 : 1;
    const bInBranch = isInTargetBranch(b) ? 0 : 1;
    if (aInBranch !== bInBranch) return aInBranch - bInBranch;
    const rDiff = roleRank(a.role) - roleRank(b.role);
    if (rDiff !== 0) return rDiff;
    return a.name.localeCompare(b.name, 'en', { sensitivity: 'base' });
  });
}

// ══════════════════════════════════════════════════════════
// BRANCH-ISOLATED AGENT RESOLUTION (PDF-STRICT & LIVE DYNAMIC)
// ══════════════════════════════════════════════════════════

const SEED_EMPLOYEES_FALLBACK: Array<{ id: string; name: string; role: string; branchId: string; status: string }> = [];

export function getBranchAgents(branchId?: string | null): string[] {
  const agentsSet = new Set<string>();

  // 1. Agents from collection records for this branch
  try {
    const collections = getMonitoredCollections(branchId, 'all');
    collections.forEach((c) => {
      if (c.agentName && c.agentName.trim()) {
        agentsSet.add(c.agentName.trim());
      }
    });
  } catch (e) {
    console.warn('Could not load collections for agent list', e);
  }

  // 2. Agents from Employee Master (localStorage 'glf_pdf_strict_employees_master' or 'glf_employees_cache')
  try {
    let empList: any[] = [];
    const storageObj = typeof window !== 'undefined' ? window.localStorage : (globalThis as any).localStorage;
    if (storageObj) {
      const stored = storageObj.getItem('glf_pdf_strict_employees_master') || storageObj.getItem('glf_employees_cache');
      if (stored) {
        empList = JSON.parse(stored);
      }
    }

    if (Array.isArray(empList)) {
      empList.forEach((emp: any) => {
        if (!emp || !emp.name) return;
        if (emp.status === 'suspended' || emp.status === 'resigned' || emp.status === 'RELIEVED (INACTIVE)') return;

        const isCroRole =
          emp.role === 'collection_agent' ||
          emp.role === 'agent' ||
          emp.role === 'field_officer' ||
          emp.role === 'CRO' ||
          (emp.role && typeof emp.role === 'string' && emp.role.toLowerCase().includes('agent'));

        const branches = getStoredBranches();
        const targetBranchObj =
          branchId && branchId !== 'all'
            ? branches.find(
                (b) =>
                  b.id.toLowerCase() === branchId.toLowerCase() ||
                  (b.code || '').toLowerCase() === branchId.toLowerCase() ||
                  b.name.toLowerCase() === branchId.toLowerCase()
              )
            : undefined;

        const matchesBranch =
          !branchId ||
          branchId === 'all' ||
          (targetBranchObj
            ? doesEmployeeMatchBranch(
                { branchId: emp.branchId || '', branchName: emp.branchName || '' },
                targetBranchObj
              )
            : emp.branchId?.toLowerCase() === branchId.toLowerCase() ||
              emp.branchName?.toLowerCase() === branchId.toLowerCase() ||
              (branchId.toUpperCase() === 'BR-01' &&
                (emp.branchId?.toLowerCase() === 'b1' || emp.branchName?.toLowerCase() === 'main branch')));

        if (matchesBranch && isCroRole && !/^EMP-TEST-/i.test(emp.id || '')) {
          agentsSet.add(emp.name.trim());
        }
      });
    }
  } catch (e) {
    console.warn('Error fetching branch agents from employee master:', e);
  }

  // 3. Active CROs from Staff Profiles scoped strictly to the target branch
  try {
    const branches = getStoredBranches();
    const targetBranchObj =
      branchId && branchId !== 'all'
        ? branches.find(
            (b) =>
              b.id.toLowerCase() === branchId.toLowerCase() ||
              (b.code || '').toLowerCase() === branchId.toLowerCase() ||
              b.name.toLowerCase() === branchId.toLowerCase()
          )
        : undefined;

    getStoredStaffProfiles().forEach((sp) => {
      if (
        !sp ||
        sp.status !== 'active' ||
        sp.role !== 'CRO' ||
        !sp.fullName ||
        /^STF-TEST-/i.test(sp.id || '') ||
        /^EMP-TEST-/i.test(sp.employeeId || '')
      ) {
        return;
      }
      const spMatches =
        !branchId ||
        branchId === 'all' ||
        (targetBranchObj
          ? doesEmployeeMatchBranch(
              { branchId: sp.branchId || '', branchName: sp.branchName || '' },
              targetBranchObj
            )
          : (sp.branchId || '').toLowerCase() === branchId.toLowerCase() ||
            (sp.branchName || '').toLowerCase() === branchId.toLowerCase());
      if (spMatches) {
        agentsSet.add(sp.fullName.trim());
      }
    });
  } catch (e) {
    // Ignore
  }

  // 4. Agents from Branch Service (agentPerformance & attendanceRecords)
  try {
    const branches = getStoredBranches();
    branches.forEach((b) => {
      const matchesBranch = !branchId || branchId === 'all' || b.id.toLowerCase() === branchId.toLowerCase();
      if (matchesBranch) {
        if (b.agentPerformance && Array.isArray(b.agentPerformance)) {
          b.agentPerformance.forEach((ap) => {
            if (ap.agentName && ap.agentName.trim()) {
              agentsSet.add(ap.agentName.trim());
            }
          });
        }
        if (b.attendanceRecords && Array.isArray(b.attendanceRecords)) {
          b.attendanceRecords.forEach((att) => {
            if (att.role?.toLowerCase().includes('agent') && att.employeeName) {
              agentsSet.add(att.employeeName.trim());
            }
          });
        }
      }
    });
  } catch (e) {
    // Ignore
  }

  return Array.from(agentsSet).sort();
}


export function getMonitoredCustomers(branchId?: string | null): MonitoredCustomer[] {
  let list: MonitoredCustomer[] = [];
  try {
    list = readList<MonitoredCustomer>(CUSTOMER_STORAGE_KEY);
  } catch (e) {
    console.warn('Error reading customer records', e);
  }

  return filterByBranchIfScoped(list, branchId);
}

export function saveMonitoredCustomers(customers: MonitoredCustomer[]): void {
  try {
    localStorage.setItem(CUSTOMER_STORAGE_KEY, JSON.stringify(customers));
    window.dispatchEvent(new CustomEvent('glf-customers-updated'));
  } catch (e) {
    console.error('Failed to save customers to localStorage:', e);
  }

  if (isSupabaseConfigured() && supabase && customers.length > 0) {
    const upsertRows = customers.map((c) => ({
      collection: 'customers',
      id: c.id,
      data: c,
      is_deleted: false,
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    }));
    supabase.from('documents').upsert(upsertRows).then(({ error }) => {
      if (error) console.warn('[Supabase] Collection groups sync error:', error);
    }, (e: unknown) => console.warn('[Supabase] Collection groups sync failed:', e));
  }
}

export function addMonitoredCustomer(customer: MonitoredCustomer): MonitoredCustomer {
  const all = getMonitoredCustomers(null);
  const updated = [customer, ...all];
  saveMonitoredCustomers(updated);
  return customer;
}

export function updateMonitoredCustomer(customerId: string, patch: Partial<MonitoredCustomer>): MonitoredCustomer | null {
  const all = getMonitoredCustomers(null);
  const index = all.findIndex((c) => c.id === customerId);
  if (index === -1) return null;
  const existing = all[index];
  const updatedCust: MonitoredCustomer = {
    ...existing,
    ...patch,
    id: customerId, // Preserve customer ID
  };
  all[index] = updatedCust;
  saveMonitoredCustomers(all);
  return updatedCust;
}

let lastCustomerSyncAt = 0;
let inFlightCustomerFetch: Promise<MonitoredCustomer[]> | null = null;

function readLocalMonitoredCustomers(): MonitoredCustomer[] {
  try {
    return readList<MonitoredCustomer>(CUSTOMER_STORAGE_KEY);
  } catch (e) {
    console.warn('Error reading customer records', e);
    return [];
  }
}

function writeLocalMonitoredCustomersIfChanged(customers: MonitoredCustomer[]): boolean {
  try {
    const storageObj =
      typeof window !== 'undefined' ? window.localStorage : (globalThis as any).localStorage;
    if (!storageObj) return false;
    const serialized = JSON.stringify(customers);
    const prev = storageObj.getItem(CUSTOMER_STORAGE_KEY);
    if (prev !== serialized) {
      storageObj.setItem(CUSTOMER_STORAGE_KEY, serialized);
      return true;
    }
  } catch (e) {
    console.warn('[Monitoring] Failed caching customers locally:', e);
  }
  return false;
}

/**
 * Fetches monitored customers from Supabase read-only, merges by id,
 * and dispatches `glf-customers-updated` when new/updated rows arrive.
 */
export async function fetchMonitoredCustomersFromSupabase(
  force: boolean = false
): Promise<MonitoredCustomer[]> {
  const localCustomers = readLocalMonitoredCustomers();
  if (!isSupabaseConfigured() || !supabase) {
    return localCustomers;
  }

  if (!force && inFlightCustomerFetch) {
    return inFlightCustomerFetch;
  }
  if (!force && Date.now() - lastCustomerSyncAt < 2000) {
    return localCustomers;
  }

  const fetchPromise = (async (): Promise<MonitoredCustomer[]> => {
    try {
      const [{ data: rows, error }, { data: clientRows }, { data: appRows }] = await Promise.all([
        supabase!
          .from('documents')
          .select('data')
          .eq('collection', 'customers')
          .eq('is_deleted', false)
          .order('updated_at', { ascending: false })
          .limit(1000),
        supabase!
          .from('documents')
          .select('data')
          .eq('collection', 'clients')
          .eq('is_deleted', false)
          .order('updated_at', { ascending: false })
          .limit(1000),
        supabase!
          .from('documents')
          .select('data')
          .eq('collection', 'credit_applicants')
          .eq('is_deleted', false)
          .order('updated_at', { ascending: false })
          .limit(1000),
      ]);

      lastCustomerSyncAt = Date.now();

      if (error || !Array.isArray(rows)) {
        return readLocalMonitoredCustomers();
      }

      const byId = new Map<string, MonitoredCustomer>();
      for (const c of readLocalMonitoredCustomers()) {
        if (c?.id) byId.set(c.id, c);
      }
      for (const row of rows) {
        const cloudCustomer = row?.data as MonitoredCustomer | undefined;
        if (!cloudCustomer || !cloudCustomer.id) continue;
        const existing = byId.get(cloudCustomer.id);
        byId.set(cloudCustomer.id, existing ? { ...existing, ...cloudCustomer } : cloudCustomer);
      }

      const clientDocs = Array.isArray(clientRows) ? clientRows.map((r: any) => r?.data).filter(Boolean) : [];
      const applicantDocs = Array.isArray(appRows) ? appRows.map((r: any) => r?.data).filter(Boolean) : [];
      const merged = mergeCustomerEnrichmentFromCloud(Array.from(byId.values()), clientDocs, applicantDocs);
      const changed = writeLocalMonitoredCustomersIfChanged(merged);
      if (changed && typeof window !== 'undefined') {
        window.dispatchEvent(new CustomEvent('glf-customers-updated'));
      }
      return merged;
    } catch (e) {
      console.warn('[Supabase] Customers cloud fetch warning:', e);
      return readLocalMonitoredCustomers();
    }
  })();

  fetchPromise.finally(() => {
    if (inFlightCustomerFetch === fetchPromise) {
      inFlightCustomerFetch = null;
    }
  });

  if (!force) {
    inFlightCustomerFetch = fetchPromise;
  }

  return fetchPromise;
}

// ══════════════════════════════════════════════════════════
// 2. LOAN MONITORING DATA TYPES & METHODS
// ══════════════════════════════════════════════════════════

export type ApprovalStage = 'Customer Relationship Officer (CRO)' | 'Credit Manager' | 'Branch Manager' | 'Loan Disbursement';

export interface MonitoredLoan {
  id: string;
  customerId: string;
  customerName: string;
  branchId: string;
  branchName: string;
  planName: string;
  repaymentFrequency?: LoanCollectionCycle;
  principalAmount: number;
  paidAmount: number;
  outstandingAmount: number;
  weeklyAmount: number;
  manualEmiOverride?: boolean;
  tenorWeeks: number;
  weeksCompleted: number;
  startDate: string;
  status: 'Active' | 'Closed' | 'Pending Approval' | 'Disbursed';
  advanceBalance?: number;
  advanceAllocatedForReentry?: boolean;
  advanceAllocatedWeek?: number;
  advanceAllocatedDate?: string;
  advanceAllocatedBy?: string;
  lastCollectionDate?: string;
  lastCollectionReceipt?: string;
  disbursementTransactionId?: string;
  disbursementUtr?: string;
  disbursementMode?: string;
  approvalStage: ApprovalStage;
  approvalStageProgress: {
    agentOriginated: boolean;
    creditManagerVerified: boolean;
    branchManagerApproved: boolean;
    disbursed: boolean;
  };
  schedule: {
    week: number;
    dueDate: string;
    expectedAmount: number;
    status: 'Paid' | 'Pending' | 'Upcoming';
  }[];
}

const SEED_LOANS: MonitoredLoan[] = [];

const LOAN_STORAGE_KEY = 'glf_monitored_loans_master';

function normalizeLoanEmiRecord(loan: MonitoredLoan): MonitoredLoan {
  if (!loan || loan.manualEmiOverride) return loan;
  const normalized = normalizeDefaultGroupEmi(loan.weeklyAmount, {
    manualOverride: loan.manualEmiOverride,
  });
  if (normalized === loan.weeklyAmount) return loan;
  const deltaPerWeek = normalized - Number(loan.weeklyAmount || 0);
  const unpaidCount = Array.isArray(loan.schedule)
    ? loan.schedule.filter((s) => s.status !== 'Paid').length
    : Math.max(0, Number(loan.tenorWeeks || 0) - Number(loan.weeksCompleted || 0));
  const nextSchedule = Array.isArray(loan.schedule)
    ? loan.schedule.map((s) =>
        s.status === 'Paid' ? s : { ...s, expectedAmount: normalized }
      )
    : loan.schedule;
  return {
    ...loan,
    weeklyAmount: normalized,
    outstandingAmount: Math.max(0, Math.round(Number(loan.outstandingAmount || 0) + unpaidCount * deltaPerWeek)),
    schedule: nextSchedule,
  };
}

export function getMonitoredLoans(branchId?: string | null): MonitoredLoan[] {
  let list: MonitoredLoan[] = [];
  try {
    list = readList<MonitoredLoan>(LOAN_STORAGE_KEY).map(normalizeLoanEmiRecord);
  } catch (e) {
    console.warn('Error reading loan records', e);
  }

  return filterByBranchIfScoped(list.filter(Boolean), branchId);
}

/**
 * Updates an active/disbursed loan's scheduled installment EMI manually
 * across MonitoredLoan, its unpaid schedule items, LoanDisbursementTransactions,
 * and uncollected CollectionRecords.
 */
export function updateMonitoredLoanInstallment(
  loanId: string,
  newInstallmentAmount: number,
  options?: { manualOverride?: boolean }
): MonitoredLoan | null {
  const cleanAmount = Math.max(0, Math.round(Number(newInstallmentAmount) || 0));
  if (cleanAmount <= 0) return null;
  const allLoans = getMonitoredLoans('all');
  const idx = allLoans.findIndex((l) => l.id === loanId);
  if (idx === -1) return null;

  const existing = allLoans[idx];
  const oldAmount = Math.max(0, Number(existing.weeklyAmount || 0));
  const delta = cleanAmount - oldAmount;
  const unpaidScheduleCount = Array.isArray(existing.schedule)
    ? existing.schedule.filter((s) => s.status !== 'Paid').length
    : Math.max(0, Number(existing.tenorWeeks || 0) - Number(existing.weeksCompleted || 0));

  const updatedLoan: MonitoredLoan = {
    ...existing,
    weeklyAmount: cleanAmount,
    manualEmiOverride: options?.manualOverride !== false,
    outstandingAmount: Math.max(0, Math.round(Number(existing.outstandingAmount || 0) + unpaidScheduleCount * delta)),
    schedule: Array.isArray(existing.schedule)
      ? existing.schedule.map((s) =>
          s.status === 'Paid' ? s : { ...s, expectedAmount: cleanAmount }
        )
      : existing.schedule,
  };
  allLoans[idx] = updatedLoan;
  saveMonitoredLoans(allLoans);

  // Sync matching unpaid collection records for this loanId
  try {
    const rawCols = readLocalMonitoredCollections();
    let colChanged = false;
    const nextCols = rawCols.map((c) => {
      if (!c || c.loanId !== loanId) return c;
      if (c.status === 'collected' || Number(c.collectedAmount || 0) >= cleanAmount) return c;
      colChanged = true;
      const pendingAmount = Math.max(0, cleanAmount - Number(c.collectedAmount || 0));
      return {
        ...c,
        expectedAmount: cleanAmount,
        dueAmount: cleanAmount,
        pendingAmount,
        manualEmiOverride: true,
      };
    });
    if (colChanged) {
      saveMonitoredCollections(nextCols);
    }
  } catch {}

  // Sync matching transaction ledger entry
  try {
    const txns = getLoanDisbursementTransactions('all');
    let txnChanged = false;
    const nextTxns = txns.map((t) => {
      if (t.id === existing.disbursementTransactionId || `LN-${(t.applicationId || '').replace(/^APP-/, '')}` === loanId) {
        txnChanged = true;
        return { ...t, installmentAmount: cleanAmount, manualEmiOverride: true };
      }
      return t;
    });
    if (txnChanged) {
      localStorage.setItem(TXN_STORAGE_KEY, JSON.stringify(nextTxns));
      if (typeof window !== 'undefined') {
        window.dispatchEvent(new CustomEvent('glf-loan-transactions-updated'));
      }
    }
  } catch {}

  return updatedLoan;
}

export function saveMonitoredLoans(loans: MonitoredLoan[]): void {
  try {
    localStorage.setItem(LOAN_STORAGE_KEY, JSON.stringify(loans));
    window.dispatchEvent(new CustomEvent('glf-loans-updated'));
  } catch (e) {
    console.error('Failed to save loans to localStorage:', e);
  }

  if (isSupabaseConfigured() && supabase && loans.length > 0) {
    const upsertRows = loans.map((loan) => ({
      collection: 'loans',
      id: loan.id,
      data: loan,
      is_deleted: false,
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    }));
    supabase.from('documents').upsert(upsertRows).then(({ error }) => {
      if (error) console.warn('[Supabase] Loans sync error:', error);
    }, (e: unknown) => console.warn('[Supabase] Loans sync failed:', e));
  }
}

let lastLoanSyncAt = 0;
let inFlightLoanFetch: Promise<MonitoredLoan[]> | null = null;

function readLocalMonitoredLoans(): MonitoredLoan[] {
  try {
    return readList<MonitoredLoan>(LOAN_STORAGE_KEY);
  } catch (e) {
    console.warn('Error reading loan records', e);
    return [];
  }
}

function writeLocalMonitoredLoansIfChanged(loans: MonitoredLoan[]): boolean {
  try {
    const serialized = JSON.stringify(loans);
    const prev = localStorage.getItem(LOAN_STORAGE_KEY);
    if (prev !== serialized) {
      localStorage.setItem(LOAN_STORAGE_KEY, serialized);
      return true;
    }
  } catch (e) {
    console.warn('[Monitoring] Failed caching loans locally:', e);
  }
  return false;
}

/**
 * Fetches monitored Group Loans from Supabase read-only, merges by id,
 * and dispatches `glf-loans-updated` when new/updated rows arrive.
 */
export async function fetchMonitoredLoansFromSupabase(
  force: boolean = false
): Promise<MonitoredLoan[]> {
  const localLoans = readLocalMonitoredLoans();
  if (!isSupabaseConfigured() || !supabase) {
    return localLoans;
  }

  if (!force && inFlightLoanFetch) {
    return inFlightLoanFetch;
  }
  if (!force && Date.now() - lastLoanSyncAt < 2000) {
    return localLoans;
  }

  const fetchPromise = (async (): Promise<MonitoredLoan[]> => {
    try {
      const { data: rows, error } = await supabase!
        .from('documents')
        .select('data')
        .eq('collection', 'loans')
        .eq('is_deleted', false)
        .order('updated_at', { ascending: false })
        .limit(1000);

      lastLoanSyncAt = Date.now();

      if (error || !Array.isArray(rows)) {
        return readLocalMonitoredLoans();
      }

      const byId = new Map<string, MonitoredLoan>();
      for (const l of readLocalMonitoredLoans()) {
        if (l?.id) byId.set(l.id, l);
      }
      for (const row of rows) {
        const cloudLoan = row?.data as MonitoredLoan | undefined;
        if (!cloudLoan || !cloudLoan.id) continue;
        const existing = byId.get(cloudLoan.id);
        byId.set(cloudLoan.id, existing ? { ...existing, ...cloudLoan } : cloudLoan);
      }

      const merged = Array.from(byId.values());
      const changed = writeLocalMonitoredLoansIfChanged(merged);
      if (changed && typeof window !== 'undefined') {
        window.dispatchEvent(new CustomEvent('glf-loans-updated'));
      }
      return merged;
    } catch (e) {
      console.warn('[Supabase] Loans cloud fetch warning:', e);
      return readLocalMonitoredLoans();
    }
  })();

  fetchPromise.finally(() => {
    if (inFlightLoanFetch === fetchPromise) {
      inFlightLoanFetch = null;
    }
  });

  if (!force) {
    inFlightLoanFetch = fetchPromise;
  }

  return fetchPromise;
}

// ══════════════════════════════════════════════════════════
// 3. COLLECTION MONITORING DATA TYPES & METHODS
// ══════════════════════════════════════════════════════════

export type MonitoredCollectionCategory =
  | 'all'
  | 'today'
  | 'tomorrow'
  | 'area_route'
  | 'advance'
  | 'pending_nc'
  | 'delay_tracking'
  | 'history';

export interface MonitoredCollection {
  id: string;
  customerId: string;
  customerName: string;
  customerPhone?: string;
  branchId: string;
  branchName: string;
  branchCode?: string;
  areaRoute: string;
  area?: string;
  groupId?: string;
  groupName?: string;
  loanId: string;
  installment?: string;
  expectedAmount: number;
  dueAmount?: number;
  manualEmiOverride?: boolean;
  collectedAmount: number;
  pendingAmount: number;
  regularCollectedAmount?: number;
  advanceAmount?: number;
  allocationStatus?: 'Pending Allocation' | 'Allocated';
  allocatedDate?: string;
  allocatedBy?: string;
  allocatedWeek?: number;
  isStandaloneAdvance?: boolean;
  agentName: string;
  agentId?: string;
  date: string; // 'Today' | 'Tomorrow' | YYYY-MM-DD
  time: string;
  status: 'collected' | 'partial' | 'advance' | 'pending' | 'nc' | 'delayed';
  // PDF NC / Delay fields
  ncReasonCode?: string;
  ncRemarks?: string;
  delayedDays?: number;
  paymentMode: string;
  receiptNumber: string;
  geoLocation?: string;
  // BM Verification / Approval status for Today's Collections
  bmVerified?: boolean;
  bmVerifiedBy?: string;
  bmVerifiedAt?: string;
  bmVerificationRemarks?: string;
}

const SEED_COLLECTIONS: MonitoredCollection[] = [];

const COLLECTION_STORAGE_KEY = 'glf_monitored_collections_master';

export function saveMonitoredCollections(collections: MonitoredCollection[]): void {
  try {
    localStorage.setItem(COLLECTION_STORAGE_KEY, JSON.stringify(collections));
    window.dispatchEvent(new CustomEvent('glf-collections-updated'));
  } catch (e) {
    console.error('Failed to save collections to localStorage:', e);
  }

  if (isSupabaseConfigured() && supabase && collections.length > 0) {
    const upsertRows = collections.map((col) => ({
      collection: 'collections',
      id: col.id,
      data: col,
      is_deleted: false,
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    }));
    supabase.from('documents').upsert(upsertRows).then(({ error }) => {
      if (error) console.warn('[Supabase] Collection groups sync error:', error);
    }, (e: unknown) => console.warn('[Supabase] Collection groups sync failed:', e));
  }
}

function getLocalTomorrowStr(): string {
  const d = new Date();
  d.setDate(d.getDate() + 1);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

let lastCollectionSyncAt = 0;
let inFlightCollectionFetch: Promise<MonitoredCollection[]> | null = null;
let collectionRealtimeSeq = 0;

function getDeletedCollectionIdsSet(): Set<string> {
  try {
    const raw = localStorage.getItem('glf_deleted_collection_ids');
    if (!raw) return new Set();
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? new Set(parsed.map(String)) : new Set();
  } catch {
    return new Set();
  }
}

function normalizeCollectionEmiRecord(col: MonitoredCollection): MonitoredCollection {
  if (!col || col.manualEmiOverride) return col;
  const rawDue = Number(col.dueAmount || col.expectedAmount || 0);
  const normalizedDue = normalizeDefaultGroupEmi(rawDue, { manualOverride: col.manualEmiOverride });
  if (normalizedDue === rawDue) return col;
  const collected = Number(col.collectedAmount || 0);
  return {
    ...col,
    expectedAmount: normalizedDue,
    ...(col.dueAmount !== undefined ? { dueAmount: normalizedDue } : {}),
    pendingAmount: col.status === 'collected' ? 0 : Math.max(0, normalizedDue - collected),
  };
}

function readLocalMonitoredCollections(): MonitoredCollection[] {
  try {
    const deletedIds = getDeletedCollectionIdsSet();
    if (typeof window !== 'undefined' && window.localStorage) {
      const list = readList<MonitoredCollection>(COLLECTION_STORAGE_KEY).map(normalizeCollectionEmiRecord);
      return deletedIds.size > 0 ? list.filter((c) => c && !deletedIds.has(c.id)) : list;
    }
    if (typeof localStorage !== 'undefined') {
      const raw = localStorage.getItem(COLLECTION_STORAGE_KEY);
      if (!raw) return [];
      const parsed = JSON.parse(raw);
      const list = Array.isArray(parsed) ? parsed.filter(Boolean).map(normalizeCollectionEmiRecord) : [];
      return deletedIds.size > 0 ? list.filter((c: any) => c && !deletedIds.has(c.id)) : list;
    }
  } catch (e) {
    console.warn('Error reading collection records', e);
  }
  return [];
}

function writeLocalMonitoredCollectionsIfChanged(collections: MonitoredCollection[]): boolean {
  try {
    const serialized = JSON.stringify(collections);
    const prev = localStorage.getItem(COLLECTION_STORAGE_KEY);
    if (prev !== serialized) {
      localStorage.setItem(COLLECTION_STORAGE_KEY, serialized);
      return true;
    }
  } catch (e) {
    console.warn('[Monitoring] Failed caching collections locally:', e);
  }
  return false;
}

/**
 * Fetches collection records from Supabase read-only and merges by id
 * without clobbering historical date entries.
 */
export async function fetchMonitoredCollectionsFromSupabase(
  force: boolean = false
): Promise<MonitoredCollection[]> {
  const localCols = readLocalMonitoredCollections();
  if (!isSupabaseConfigured() || !supabase) {
    return localCols;
  }

  if (!force && inFlightCollectionFetch) {
    return inFlightCollectionFetch;
  }
  if (!force && Date.now() - lastCollectionSyncAt < 2000) {
    return localCols;
  }

  const fetchPromise = (async (): Promise<MonitoredCollection[]> => {
    try {
      const { data: rows, error } = await supabase!
        .from('documents')
        .select('data')
        .eq('collection', 'collections')
        .eq('is_deleted', false)
        .order('updated_at', { ascending: false })
        .limit(1000);

      lastCollectionSyncAt = Date.now();

      if (error || !Array.isArray(rows)) {
        return readLocalMonitoredCollections();
      }

      const deletedIds = getDeletedCollectionIdsSet();
      const cloudIds = new Set<string>();
      const byId = new Map<string, MonitoredCollection>();
      for (const c of readLocalMonitoredCollections()) {
        if (c?.id && !deletedIds.has(c.id)) byId.set(c.id, c);
      }
      for (const row of rows) {
        const cloudCol = row?.data as MonitoredCollection | undefined;
        if (!cloudCol || !cloudCol.id) continue;
        cloudIds.add(cloudCol.id);
        if (deletedIds.has(cloudCol.id)) continue;
        const existing = byId.get(cloudCol.id);
        byId.set(cloudCol.id, existing ? { ...existing, ...cloudCol } : cloudCol);
      }

      // Prune deleted IDs that cloud has confirmed deleted
      if (deletedIds.size > 0) {
        const stillPending = Array.from(deletedIds).filter((id) => cloudIds.has(id));
        try {
          if (stillPending.length === 0) {
            localStorage.removeItem('glf_deleted_collection_ids');
          } else {
            localStorage.setItem('glf_deleted_collection_ids', JSON.stringify(stillPending));
          }
        } catch {}
      }

      const merged = Array.from(byId.values());
      const changed = writeLocalMonitoredCollectionsIfChanged(merged);
      if (changed && typeof window !== 'undefined') {
        window.dispatchEvent(new CustomEvent('glf-collections-updated'));
      }
      return merged;
    } catch (e) {
      console.warn('[Supabase] Collections cloud fetch warning:', e);
      return readLocalMonitoredCollections();
    }
  })();

  fetchPromise.finally(() => {
    if (inFlightCollectionFetch === fetchPromise) {
      inFlightCollectionFetch = null;
    }
  });

  if (!force) {
    inFlightCollectionFetch = fetchPromise;
  }

  return fetchPromise;
}

/**
 * Subscribes to Supabase Realtime updates across collections, business_loans, and gold_loans.
 */
export function subscribeToLiveCollectionUpdates(onUpdate: () => void): () => void {
  if (
    !isSupabaseConfigured() ||
    !supabase ||
    typeof (supabase as any).channel !== 'function'
  ) {
    return () => {};
  }

  const channelName = `monitoring:collections:${Date.now()}:${++collectionRealtimeSeq}:${Math.random().toString(36).slice(2, 7)}`;

  try {
    const channel = supabase.channel(channelName);

    channel
      .on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: 'documents',
          filter: 'collection=eq.collections',
        },
        (payload: any) => {
          const incoming = payload?.new?.data as MonitoredCollection | undefined;
          if (incoming?.id) {
            const current = readLocalMonitoredCollections();
            const idx = current.findIndex((c) => c.id === incoming.id);
            if (idx >= 0) {
              current[idx] = { ...current[idx], ...incoming };
            } else {
              current.unshift(incoming);
            }
            const changed = writeLocalMonitoredCollectionsIfChanged(current);
            if (changed && typeof window !== 'undefined') {
              window.dispatchEvent(new CustomEvent('glf-collections-updated'));
            }
          }
          onUpdate();
        }
      )
      .on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: 'documents',
          filter: 'collection=eq.business_loans',
        },
        () => {
          onUpdate();
        }
      )
      .on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: 'documents',
          filter: 'collection=eq.gold_loans',
        },
        () => {
          onUpdate();
        }
      )
      .on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: 'documents',
          filter: 'collection=eq.loans',
        },
        (payload: any) => {
          const incoming = payload?.new?.data as MonitoredLoan | undefined;
          if (incoming?.id) {
            const current = readLocalMonitoredLoans();
            const idx = current.findIndex((l) => l.id === incoming.id);
            if (idx >= 0) {
              current[idx] = { ...current[idx], ...incoming };
            } else {
              current.unshift(incoming);
            }
            const changed = writeLocalMonitoredLoansIfChanged(current);
            if (changed && typeof window !== 'undefined') {
              window.dispatchEvent(new CustomEvent('glf-loans-updated'));
            }
          }
          onUpdate();
        }
      )
      .on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: 'documents',
          filter: 'collection=eq.customers',
        },
        (payload: any) => {
          const incoming = payload?.new?.data as MonitoredCustomer | undefined;
          if (incoming?.id) {
            const current = readLocalMonitoredCustomers();
            const idx = current.findIndex((c) => c.id === incoming.id);
            if (idx >= 0) {
              current[idx] = { ...current[idx], ...incoming };
            } else {
              current.unshift(incoming);
            }
            const changed = writeLocalMonitoredCustomersIfChanged(current);
            if (changed && typeof window !== 'undefined') {
              window.dispatchEvent(new CustomEvent('glf-customers-updated'));
            }
          }
          onUpdate();
        }
      )
      .on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: 'documents',
          filter: 'collection=eq.fixed_deposits',
        },
        () => {
          onUpdate();
        }
      )
      .on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: 'documents',
          filter: 'collection=eq.eod_settlements',
        },
        () => {
          onUpdate();
        }
      )
      .on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: 'documents',
          filter: 'collection=eq.branches',
        },
        () => {
          onUpdate();
        }
      );

    const sessionRole = getAuthenticatedSessionRole();
    const closingSubscriptionAllowed = !sessionRole || isDailyClosingEnabledForRole(sessionRole);
    if (closingSubscriptionAllowed) {
      channel
        .on(
          'postgres_changes',
          {
            event: '*',
            schema: 'public',
            table: 'documents',
            filter: 'collection=eq.daily_closings',
          },
          () => {
            onUpdate();
          }
        )
        .on(
          'postgres_changes',
          {
            event: '*',
            schema: 'public',
            table: 'documents',
            filter: 'collection=eq.daily_branch_eod_reports',
          },
          () => {
            onUpdate();
          }
        );
    }

    channel.subscribe();

    return () => {
      try {
        void supabase?.removeChannel?.(channel);
      } catch {}
    };
  } catch (err) {
    console.warn('[Supabase] Collection realtime subscribe warning:', err);
    return () => {};
  }
}

function normalizeCollectionDateStr(rawDate?: string | null): string {
  if (!rawDate) return '';
  const clean = String(rawDate).trim();
  if (!clean || clean === 'Today' || clean === 'Tomorrow') return '';

  const isoMatch = /^(\d{4})-(\d{2})-(\d{2})/.exec(clean);
  if (isoMatch) return `${isoMatch[1]}-${isoMatch[2]}-${isoMatch[3]}`;

  const dmyMatch = /^(\d{2})[/-](\d{2})[/-](\d{4})/.exec(clean);
  if (dmyMatch) return `${dmyMatch[3]}-${dmyMatch[2]}-${dmyMatch[1]}`;

  const parsed = new Date(clean);
  if (!Number.isNaN(parsed.getTime())) {
    return `${parsed.getFullYear()}-${String(parsed.getMonth() + 1).padStart(2, '0')}-${String(parsed.getDate()).padStart(2, '0')}`;
  }
  return '';
}

export function getMonitoredCollections(
  branchId?: string | null,
  category: MonitoredCollectionCategory = 'all',
  targetDate?: string | null
): MonitoredCollection[] {
  const rawList: MonitoredCollection[] = readLocalMonitoredCollections();
  const branches = (() => {
    try {
      return getStoredBranches();
    } catch {
      return [];
    }
  })();

  // Deduplicate by record ID (never double-count) & canonicalize branch metadata
  const dedupedMap = new Map<string, MonitoredCollection>();
  for (const item of rawList) {
    if (!item || !item.id || dedupedMap.has(item.id)) continue;
    const rawBranchId = String(item.branchId || '').trim();
    const rawBranchCode = String(item.branchCode || '').trim();
    const rawBranchName = String(item.branchName || '').trim();
    const matched = branches.find(
      (b) =>
        (rawBranchId && (b.id.trim().toLowerCase() === rawBranchId.toLowerCase() || matchBranchId(rawBranchId, b.id))) ||
        (rawBranchCode && b.code && b.code.trim().toLowerCase() === rawBranchCode.toLowerCase()) ||
        (rawBranchName && (b.name.trim().toLowerCase() === rawBranchName.toLowerCase() || matchBranchId(rawBranchName, b.name)))
    );
    dedupedMap.set(item.id, {
      ...item,
      branchId: matched?.id || rawBranchId || 'BR-01',
      branchName: matched?.name || rawBranchName || matched?.id || 'Branch Office',
      branchCode: matched?.code || rawBranchCode || matched?.id || rawBranchId || 'GL-BR',
    });
  }

  let list = Array.from(dedupedMap.values());

  // Filter by branch (canonical matching across branch ID, code, and name)
  if (branchId && branchId.trim().toLowerCase() !== 'all') {
    list = filterByBranchIfScoped(list, branchId);
  }

  const todayStr = getTodayStr();
  const tomorrowStr = getLocalTomorrowStr();
  const matchesIsoOrRaw = (c: MonitoredCollection, targetIso: string) =>
    c.date === targetIso || normalizeCollectionDateStr(c.date) === targetIso;

  // If a specific targetDate is provided (e.g. YYYY-MM-DD)
  if (targetDate) {
    const targetIso = normalizeCollectionDateStr(targetDate) || targetDate;
    list = list.filter((c) => {
      if (targetIso === todayStr) {
        return c.date === 'Today' || matchesIsoOrRaw(c, todayStr);
      }
      if (targetIso === tomorrowStr) {
        return c.date === 'Tomorrow' || matchesIsoOrRaw(c, tomorrowStr);
      }
      return matchesIsoOrRaw(c, targetIso);
    });
  }

  // Filter by category
  switch (category) {
    case 'today':
      return list.filter((c) => c.date === 'Today' || matchesIsoOrRaw(c, todayStr));
    case 'tomorrow':
      return list.filter((c) => c.date === 'Tomorrow' || matchesIsoOrRaw(c, tomorrowStr));
    case 'advance':
      return list.filter((c) => c.status === 'advance');
    case 'pending_nc':
      return list.filter((c) => c.status === 'nc' || c.status === 'pending');
    case 'delay_tracking':
      return list.filter((c) => c.status === 'delayed' || (c.delayedDays !== undefined && c.delayedDays > 0));
    case 'history':
      return list.filter(
        (c) =>
          c.date !== 'Tomorrow' &&
          c.date !== 'Today' &&
          !matchesIsoOrRaw(c, todayStr) &&
          !matchesIsoOrRaw(c, tomorrowStr)
      );
    case 'area_route':
      return list; // All route-indexed items
    default:
      return list;
  }
}

export async function fetchCollectionsRegisterForScope(params: {
  viewMode: 'ALL' | 'SINGLE';
  branchId: string;
  authorizedBranchIds?: string[];
  category?: MonitoredCollectionCategory;
  targetDate?: string | null;
  signal?: AbortSignal;
}): Promise<{
  records: MonitoredCollection[];
  groups: BranchCollectionGroup[];
  agents: string[];
  viewMode: 'ALL' | 'SINGLE';
  branchId: string;
}> {
  if (params.signal?.aborted) {
    throw new DOMException('Collection request cancelled', 'AbortError');
  }

  if (isSupabaseConfigured() && supabase) {
    await fetchMonitoredCollectionsFromSupabase(false);
    if (params.signal?.aborted) {
      throw new DOMException('Collection request cancelled', 'AbortError');
    }
  }

  const scopeToken = params.viewMode === 'ALL' ? 'all' : params.branchId;
  let records = getMonitoredCollections(scopeToken, params.category || 'all', params.targetDate);
  let groups = getBranchCollectionGroups(scopeToken);
  const agents = getBranchAgents(scopeToken);

  if (params.viewMode === 'ALL' && Array.isArray(params.authorizedBranchIds) && params.authorizedBranchIds.length > 0) {
    const allowedSet = new Set(params.authorizedBranchIds.map((id) => id.trim().toLowerCase()));
    records = records.filter((r) => allowedSet.has(String(r.branchId || '').trim().toLowerCase()));
    groups = groups.filter((g) => allowedSet.has(String(g.branchId || '').trim().toLowerCase()));
  }

  return {
    records,
    groups,
    agents,
    viewMode: params.viewMode,
    branchId: scopeToken,
  };
}

// ══════════════════════════════════════════════════════════
// 4. ATTENDANCE MONITORING DATA TYPES & METHODS
// ══════════════════════════════════════════════════════════

export interface MonitoredAttendance {
  id: string;
  employeeId: string;
  employeeName: string;
  role: string;
  branchId: string;
  branchName: string;
  date: string;
  rawDate?: string;
  loginTime: string;
  logoutTime: string;
  status: 'Present' | 'Late' | 'Absent';
  isLatePunch?: boolean;
  gpsLocation: string;
  lat?: number;
  lng?: number;
  address?: string;
  accuracy?: number;
  punchTimeISO?: string;
  selfieVerified: boolean;
  historyReport: {
    date: string;
    loginTime: string;
    logoutTime: string;
    status: string;
    gpsLocation: string;
    lat?: number;
    lng?: number;
  }[];
}

function formatMonitoringRoleLabel(role?: string | null): string {
  if (!role) return 'Staff Member';
  const key = role.trim().toLowerCase();
  if (PDF_ROLE_LABELS[key]) return PDF_ROLE_LABELS[key];
  if (key.includes('collection') || key.includes('agent') || key === 'cro') {
    return 'Customer Relationship Officer (CRO)';
  }
  if (key.includes('branch')) return 'Branch Manager';
  if (key.includes('credit')) return 'Credit Manager';
  if (key.includes('hr') || key.includes('payroll')) return 'HR & Payroll Finance Manager';
  if (key.includes('admin')) return 'Admin';
  return role;
}

function resolveBranchForRecord(
  branchIdOrName: string | null | undefined,
  fallbackBranchName: string | null | undefined,
  branches: DetailedBranch[]
): { branchId: string; branchName: string } {
  const tokens = [branchIdOrName, fallbackBranchName]
    .filter((v): v is string => Boolean(v && v.trim()))
    .map((v) => v.trim().toLowerCase());

  for (const token of tokens) {
    const matched = branches.find(
      (b) =>
        b.id.trim().toLowerCase() === token ||
        b.name.trim().toLowerCase() === token ||
        b.code.trim().toLowerCase() === token
    );
    if (matched) {
      return { branchId: matched.id, branchName: matched.name };
    }
  }

  const rawId = (branchIdOrName || '').trim();
  const rawName = (fallbackBranchName || '').trim();
  return {
    branchId: rawId || 'BR-01',
    branchName: rawName || rawId || 'Main Branch',
  };
}

function matchesRequestedBranch(
  recBranchId: string,
  recBranchName: string,
  filterBranchId: string,
  branches: DetailedBranch[]
): boolean {
  const filterNorm = filterBranchId.trim().toLowerCase();
  if (!filterNorm) return true;
  const matchedFilterBranch = branches.find(
    (b) =>
      b.id.trim().toLowerCase() === filterNorm ||
      b.name.trim().toLowerCase() === filterNorm ||
      b.code.trim().toLowerCase() === filterNorm
  );
  const recIdNorm = (recBranchId || '').trim().toLowerCase();
  const recNameNorm = (recBranchName || '').trim().toLowerCase();

  if (recIdNorm === filterNorm || recNameNorm === filterNorm) return true;
  if (matchedFilterBranch) {
    const fId = matchedFilterBranch.id.trim().toLowerCase();
    const fName = matchedFilterBranch.name.trim().toLowerCase();
    const fCode = matchedFilterBranch.code.trim().toLowerCase();
    return (
      recIdNorm === fId ||
      recIdNorm === fCode ||
      recNameNorm === fName ||
      recNameNorm.includes(fName)
    );
  }
  return recNameNorm.includes(filterNorm);
}

export function getMonitoredAttendance(
  branchId?: string | null,
  selectedDate?: string | null
): MonitoredAttendance[] {
  const branches = getStoredBranches();
  const gpsRecords: GPSAttendanceRecord[] = getAllGPSRecords();
  const gateRecords = getAttendanceRecords();

  const results: MonitoredAttendance[] = [];
  const processedKeys = new Set<string>();

  const d = new Date();
  const todayStr = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

  const isAllDates = selectedDate === 'all';
  let targetDate = todayStr;
  if (selectedDate && selectedDate !== 'today' && selectedDate !== 'all') {
    if (selectedDate === 'yesterday') {
      const y = new Date(d);
      y.setDate(y.getDate() - 1);
      targetDate = `${y.getFullYear()}-${String(y.getMonth() + 1).padStart(2, '0')}-${String(y.getDate()).padStart(2, '0')}`;
    } else {
      targetDate = selectedDate;
    }
  }

  const formatDateDisplay = (dateVal: string) => {
    try {
      const dt = new Date(dateVal.includes('T') ? dateVal : `${dateVal}T00:00:00`);
      if (!isNaN(dt.getTime())) {
        const formatted = dt.toLocaleDateString('en-US', {
          month: 'short',
          day: 'numeric',
          year: 'numeric',
        });
        if (dateVal === todayStr) return `Today (${formatted})`;
        return formatted;
      }
    } catch {}
    return dateVal;
  };

  // 1. IF 'all': Show all historical attendance records across all dates
  if (isAllDates) {
    gpsRecords.forEach((g) => {
      const resolvedBranch = resolveBranchForRecord(g.branchId, g.branchName, branches);
      if (
        branchId &&
        !matchesRequestedBranch(resolvedBranch.branchId, resolvedBranch.branchName, branchId, branches)
      ) {
        return;
      }

      const evalRes = resolveAttendanceStatusForPunch({
        punchTimeISO: g.punchInTime,
        customTimeStr: g.customTime,
        withinGeofence: g.punchInWithinGeofence,
        existingStatus: g.status,
        isLatePunch: g.isLatePunch,
      });

      const lat = g.punchInGPS?.lat ?? 0;
      const lng = g.punchInGPS?.lng ?? 0;
      const address =
        g.punchInGPS?.address ||
        (lat !== 0 ? `${lat.toFixed(4)}° N, ${lng.toFixed(4)}° E` : 'Field Location (GPS Verified)');
      const punchTimeFormatted = g.customTime || (g.punchInTime ? formatTime(g.punchInTime) : '09:00 AM');
      const punchOutFormatted = g.punchOutTime
        ? formatTime(g.punchOutTime)
        : g.date === todayStr
        ? 'In Progress'
        : '05:00 PM';

      results.push({
        id: g.id,
        employeeId: g.employeeId,
        employeeName: g.employeeName,
        role: formatMonitoringRoleLabel(g.role),
        branchId: resolvedBranch.branchId,
        branchName: resolvedBranch.branchName,
        date: formatDateDisplay(g.date),
        rawDate: g.date,
        loginTime: punchTimeFormatted,
        logoutTime: punchOutFormatted,
        status: evalRes.displayStatus,
        isLatePunch: evalRes.isLatePunch,
        gpsLocation: lat !== 0 ? `${lat.toFixed(4)}° N, ${lng.toFixed(4)}° E • ${address}` : address,
        lat,
        lng,
        address,
        accuracy: g.punchInGPS?.accuracy || 15,
        punchTimeISO: g.punchInTime,
        selfieVerified: true,
        historyReport: [],
      });
    });

    gateRecords.forEach((gr) => {
      const hasMatchingGps = results.some(
        (r) =>
          r.rawDate === gr.date &&
          (r.employeeId.toLowerCase() === gr.user_id.toLowerCase() ||
            (gr.userName && r.employeeName.toLowerCase() === gr.userName.toLowerCase()))
      );
      if (hasMatchingGps) return;

      const resolvedBranch = resolveBranchForRecord(gr.branchId, gr.branchName, branches);
      if (
        branchId &&
        !matchesRequestedBranch(resolvedBranch.branchId, resolvedBranch.branchName, branchId, branches)
      ) {
        return;
      }

      const evalRes = resolveAttendanceStatusForPunch({
        customTimeStr: gr.check_in_time,
        withinGeofence: true,
        existingStatus: gr.status,
        isLatePunch: gr.isLatePunch,
      });

      const lat = gr.lat ?? 0;
      const lng = gr.lng ?? 0;
      const address =
        gr.address ||
        (lat !== 0 ? `${lat.toFixed(4)}° N, ${lng.toFixed(4)}° E` : 'Gate Punch • Live Field Location');

      results.push({
        id: `GATE-${gr.user_id}-${gr.date}`,
        employeeId: gr.user_id,
        employeeName: gr.userName,
        role: formatMonitoringRoleLabel(gr.role),
        branchId: resolvedBranch.branchId,
        branchName: resolvedBranch.branchName,
        date: formatDateDisplay(gr.date),
        rawDate: gr.date,
        loginTime: gr.check_in_time,
        logoutTime: gr.date === todayStr ? 'In Progress' : '05:00 PM',
        status: evalRes.displayStatus,
        isLatePunch: evalRes.isLatePunch,
        gpsLocation: lat !== 0 ? `${lat.toFixed(4)}° N, ${lng.toFixed(4)}° E • ${address}` : address,
        lat,
        lng,
        address,
        accuracy: 15,
        punchTimeISO: gr.timestamp ? new Date(gr.timestamp).toISOString() : undefined,
        selfieVerified: true,
        historyReport: [],
      });
    });

    results.sort((a, b) => {
      const dateCmp = (b.rawDate || '').localeCompare(a.rawDate || '');
      if (dateCmp !== 0) return dateCmp;
      return (b.punchTimeISO || '').localeCompare(a.punchTimeISO || '');
    });
    return results;
  }

  // 2. SPECIFIC DATE: Build authoritative staff roster from staff_users + employees master
  let storedEmployeeDocs: any[] = [];
  try {
    const storageObj =
      typeof window !== 'undefined' ? window.localStorage : (globalThis as any).localStorage;
    if (storageObj) {
      const stored =
        storageObj.getItem('glf_pdf_strict_employees_master') ||
        storageObj.getItem('glf_employees_cache');
      if (stored) {
        const parsed = JSON.parse(stored);
        if (Array.isArray(parsed)) storedEmployeeDocs = parsed;
      }
    }
  } catch (e) {
    console.warn('Could not read stored employees for attendance monitoring', e);
  }

  const unifiedRoster = mergeEmployeeDirectory(
    getStoredStaffProfiles(),
    storedEmployeeDocs,
    branches
  ).filter(
    (emp) =>
      !isAdminOrSuperAdminRole(emp.role) &&
      emp.status !== 'suspended' &&
      emp.status !== 'RELIEVED (INACTIVE)'
  );

  const markProcessed = (...keys: Array<string | undefined | null>) => {
    keys.forEach((k) => {
      const clean = (k || '').trim().toLowerCase();
      if (clean) processedKeys.add(clean);
    });
  };

  // Match each enrolled staff member (covering BOTH id, staffProfileId, employeeDocId & fullName)
  unifiedRoster.forEach((emp) => {
    const candidateIds = new Set(
      [emp.id, emp.staffProfileId, emp.employeeDocId]
        .filter((v): v is string => Boolean(v && v.trim()))
        .map((v) => v.trim().toLowerCase())
    );
    const nameKey = emp.name.trim().toLowerCase();

    const matchedBranch = branches.find((b) => doesEmployeeMatchBranch(emp, b));
    const resolvedBranch = matchedBranch
      ? { branchId: matchedBranch.id, branchName: matchedBranch.name }
      : resolveBranchForRecord(emp.branchId, emp.branchName, branches);

    if (
      branchId &&
      !matchesRequestedBranch(resolvedBranch.branchId, resolvedBranch.branchName, branchId, branches)
    ) {
      return;
    }

    const empGps = gpsRecords.filter((g) => {
      const gId = (g.employeeId || '').trim().toLowerCase();
      const gName = (g.employeeName || '').trim().toLowerCase();
      return (gId && candidateIds.has(gId)) || (nameKey && gName === nameKey);
    });
    const datePunch = empGps.find((g) => g.date === targetDate);

    const gatePunch = gateRecords.find((gr) => {
      if (gr.date !== targetDate) return false;
      const uId = (gr.user_id || '').trim().toLowerCase();
      const uName = (gr.userName || '').trim().toLowerCase();
      return (uId && candidateIds.has(uId)) || (nameKey && uName === nameKey);
    });

    markProcessed(
      emp.id,
      emp.staffProfileId,
      emp.employeeDocId,
      emp.name,
      datePunch?.employeeId,
      gatePunch?.user_id
    );

    const historyReport = empGps.map((g) => {
      const hEval = resolveAttendanceStatusForPunch({
        punchTimeISO: g.punchInTime,
        customTimeStr: g.customTime,
        withinGeofence: g.punchInWithinGeofence,
        existingStatus: g.status,
        isLatePunch: g.isLatePunch,
      });
      return {
        date: g.date,
        loginTime: g.customTime || (g.punchInTime ? formatTime(g.punchInTime) : '—'),
        logoutTime: g.punchOutTime ? formatTime(g.punchOutTime) : '05:00 PM',
        status: hEval.isLatePunch ? 'Absent (Late Punch)' : hEval.displayStatus,
        gpsLocation: g.punchInGPS
          ? `${g.punchInGPS.lat.toFixed(4)}° N, ${g.punchInGPS.lng.toFixed(4)}° E • ${g.punchInGPS.address}`
          : '—',
        lat: g.punchInGPS?.lat,
        lng: g.punchInGPS?.lng,
      };
    });

    const roleName = formatMonitoringRoleLabel(emp.role);

    if (datePunch) {
      const punchEval = resolveAttendanceStatusForPunch({
        punchTimeISO: datePunch.punchInTime,
        customTimeStr: datePunch.customTime,
        withinGeofence: datePunch.punchInWithinGeofence,
        existingStatus: datePunch.status,
        isLatePunch: datePunch.isLatePunch,
      });

      const lat = datePunch.punchInGPS?.lat ?? 0;
      const lng = datePunch.punchInGPS?.lng ?? 0;
      const address =
        datePunch.punchInGPS?.address ||
        (lat !== 0 ? `${lat.toFixed(4)}° N, ${lng.toFixed(4)}° E` : `${resolvedBranch.branchName} Field Location`);

      results.push({
        id: datePunch.id,
        employeeId: emp.id,
        employeeName: emp.name,
        role: roleName,
        branchId: resolvedBranch.branchId,
        branchName: resolvedBranch.branchName,
        date: formatDateDisplay(targetDate),
        rawDate: targetDate,
        loginTime:
          datePunch.customTime ||
          (datePunch.punchInTime ? formatTime(datePunch.punchInTime) : '09:00 AM'),
        logoutTime: datePunch.punchOutTime
          ? formatTime(datePunch.punchOutTime)
          : targetDate === todayStr
          ? 'In Progress'
          : '05:00 PM',
        status: punchEval.displayStatus,
        isLatePunch: punchEval.isLatePunch,
        gpsLocation: lat !== 0 ? `${lat.toFixed(4)}° N, ${lng.toFixed(4)}° E • ${address}` : address,
        lat,
        lng,
        address,
        accuracy: datePunch.punchInGPS?.accuracy || 15,
        punchTimeISO: datePunch.punchInTime,
        selfieVerified: true,
        historyReport,
      });
    } else if (gatePunch) {
      const gateEval = resolveAttendanceStatusForPunch({
        customTimeStr: gatePunch.check_in_time,
        withinGeofence: true,
        existingStatus: gatePunch.status,
        isLatePunch: gatePunch.isLatePunch,
      });

      const lat = gatePunch.lat ?? 0;
      const lng = gatePunch.lng ?? 0;
      const address =
        gatePunch.address ||
        (lat !== 0 ? `${lat.toFixed(4)}° N, ${lng.toFixed(4)}° E` : 'Gate Punch • Live Field Location');

      results.push({
        id: `GATE-${emp.id}-${targetDate}`,
        employeeId: emp.id,
        employeeName: emp.name,
        role: roleName,
        branchId: resolvedBranch.branchId,
        branchName: resolvedBranch.branchName,
        date: formatDateDisplay(targetDate),
        rawDate: targetDate,
        loginTime: gatePunch.check_in_time,
        logoutTime: targetDate === todayStr ? 'In Progress' : '05:00 PM',
        status: gateEval.displayStatus,
        isLatePunch: gateEval.isLatePunch,
        gpsLocation: lat !== 0 ? `${lat.toFixed(4)}° N, ${lng.toFixed(4)}° E • ${address}` : address,
        lat,
        lng,
        address,
        accuracy: 15,
        punchTimeISO: gatePunch.timestamp ? new Date(gatePunch.timestamp).toISOString() : undefined,
        selfieVerified: true,
        historyReport,
      });
    } else {
      // Check legacy branch attendanceRecords for today only
      let legacyBranchAtt: any = null;
      if (targetDate === todayStr) {
        for (const b of branches) {
          const found = (b.attendanceRecords || []).find((att) => {
            const aId = (att.employeeId || '').trim().toLowerCase();
            const aName = (att.employeeName || '').trim().toLowerCase();
            return (aId && candidateIds.has(aId)) || (nameKey && aName === nameKey);
          });
          if (found) {
            legacyBranchAtt = found;
            break;
          }
        }
      }

      if (legacyBranchAtt && legacyBranchAtt.loginTime && legacyBranchAtt.loginTime !== '—') {
        const legacyEval = resolveAttendanceStatusForPunch({
          customTimeStr: legacyBranchAtt.loginTime,
          withinGeofence: legacyBranchAtt.gpsLocation?.withinGeofence ?? true,
          existingStatus: legacyBranchAtt.status,
        });
        const lat = legacyBranchAtt.gpsLocation?.lat ?? 0;
        const lng = legacyBranchAtt.gpsLocation?.lng ?? 0;
        const address = legacyBranchAtt.gpsLocation?.address || 'Live Branch Punch';

        results.push({
          id: legacyBranchAtt.id || `BRATT-${emp.id}-${targetDate}`,
          employeeId: emp.id,
          employeeName: emp.name,
          role: roleName,
          branchId: resolvedBranch.branchId,
          branchName: resolvedBranch.branchName,
          date: formatDateDisplay(targetDate),
          rawDate: targetDate,
          loginTime: legacyBranchAtt.loginTime,
          logoutTime: legacyBranchAtt.logoutTime || 'In Progress',
          status: legacyEval.displayStatus,
          isLatePunch: legacyEval.isLatePunch,
          gpsLocation: lat !== 0 ? `${lat.toFixed(4)}° N, ${lng.toFixed(4)}° E • ${address}` : address,
          lat,
          lng,
          address,
          accuracy: 15,
          selfieVerified: Boolean(legacyBranchAtt.selfieVerified),
          historyReport,
        });
      } else {
        results.push({
          id: `ATT-${emp.id}-${targetDate}`,
          employeeId: emp.id,
          employeeName: emp.name,
          role: roleName,
          branchId: resolvedBranch.branchId,
          branchName: resolvedBranch.branchName,
          date: formatDateDisplay(targetDate),
          rawDate: targetDate,
          loginTime: '—',
          logoutTime: '—',
          status: 'Absent',
          isLatePunch: false,
          gpsLocation: 'Location pending punch',
          selfieVerified: false,
          historyReport,
        });
      }
    }
  });

  // Include any cloud GPS punches whose staff profile hasn't synced locally yet (Admin/Super Admin excluded from compliance)
  gpsRecords.forEach((g) => {
    if (g.date !== targetDate || isAdminOrSuperAdminRole(g.role)) return;
    const key = (g.employeeId || '').trim().toLowerCase();
    const nameKey = (g.employeeName || '').trim().toLowerCase();
    if ((key && processedKeys.has(key)) || (nameKey && processedKeys.has(nameKey))) return;

    const resolvedBranch = resolveBranchForRecord(g.branchId, g.branchName, branches);
    if (
      branchId &&
      !matchesRequestedBranch(resolvedBranch.branchId, resolvedBranch.branchName, branchId, branches)
    ) {
      return;
    }

    markProcessed(g.employeeId, g.employeeName);
    const evalRes = resolveAttendanceStatusForPunch({
      punchTimeISO: g.punchInTime,
      customTimeStr: g.customTime,
      withinGeofence: g.punchInWithinGeofence,
      existingStatus: g.status,
      isLatePunch: g.isLatePunch,
    });
    const lat = g.punchInGPS?.lat ?? 0;
    const lng = g.punchInGPS?.lng ?? 0;
    const address =
      g.punchInGPS?.address ||
      (lat !== 0 ? `${lat.toFixed(4)}° N, ${lng.toFixed(4)}° E` : 'Field Location (GPS Verified)');

    results.push({
      id: g.id,
      employeeId: g.employeeId,
      employeeName: g.employeeName,
      role: formatMonitoringRoleLabel(g.role),
      branchId: resolvedBranch.branchId,
      branchName: resolvedBranch.branchName,
      date: formatDateDisplay(targetDate),
      rawDate: targetDate,
      loginTime: g.customTime || (g.punchInTime ? formatTime(g.punchInTime) : '09:00 AM'),
      logoutTime: g.punchOutTime
        ? formatTime(g.punchOutTime)
        : targetDate === todayStr
        ? 'In Progress'
        : '05:00 PM',
      status: evalRes.displayStatus,
      isLatePunch: evalRes.isLatePunch,
      gpsLocation: lat !== 0 ? `${lat.toFixed(4)}° N, ${lng.toFixed(4)}° E • ${address}` : address,
      lat,
      lng,
      address,
      accuracy: g.punchInGPS?.accuracy || 15,
      punchTimeISO: g.punchInTime,
      selfieVerified: true,
      historyReport: [],
    });
  });

  // Include any remaining cloud gate check-ins whose staff profile hasn't synced locally yet
  gateRecords.forEach((gr) => {
    if (gr.date !== targetDate) return;
    const key = (gr.user_id || '').trim().toLowerCase();
    const nameKey = (gr.userName || '').trim().toLowerCase();
    if ((key && processedKeys.has(key)) || (nameKey && processedKeys.has(nameKey))) return;

    const resolvedBranch = resolveBranchForRecord(gr.branchId, gr.branchName, branches);
    if (
      branchId &&
      !matchesRequestedBranch(resolvedBranch.branchId, resolvedBranch.branchName, branchId, branches)
    ) {
      return;
    }

    markProcessed(gr.user_id, gr.userName);
    const evalRes = resolveAttendanceStatusForPunch({
      customTimeStr: gr.check_in_time,
      withinGeofence: true,
      existingStatus: gr.status,
      isLatePunch: gr.isLatePunch,
    });
    const lat = gr.lat ?? 0;
    const lng = gr.lng ?? 0;
    const address =
      gr.address ||
      (lat !== 0 ? `${lat.toFixed(4)}° N, ${lng.toFixed(4)}° E` : 'Gate Punch • Live Field Location');

    results.push({
      id: `GATE-${gr.user_id}-${targetDate}`,
      employeeId: gr.user_id,
      employeeName: gr.userName,
      role: formatMonitoringRoleLabel(gr.role),
      branchId: resolvedBranch.branchId,
      branchName: resolvedBranch.branchName,
      date: formatDateDisplay(targetDate),
      rawDate: targetDate,
      loginTime: gr.check_in_time,
      logoutTime: targetDate === todayStr ? 'In Progress' : '05:00 PM',
      status: evalRes.displayStatus,
      isLatePunch: evalRes.isLatePunch,
      gpsLocation: lat !== 0 ? `${lat.toFixed(4)}° N, ${lng.toFixed(4)}° E • ${address}` : address,
      lat,
      lng,
      address,
      accuracy: 15,
      punchTimeISO: gr.timestamp ? new Date(gr.timestamp).toISOString() : undefined,
      selfieVerified: true,
      historyReport: [],
    });
  });

  // Sort live punched staff first (newest punch at top), then unpunched alphabetically
  results.sort((a, b) => {
    const aPunched = a.loginTime !== '—';
    const bPunched = b.loginTime !== '—';
    if (aPunched !== bPunched) return aPunched ? -1 : 1;
    if (aPunched && bPunched) {
      const timeCmp = (b.punchTimeISO || '').localeCompare(a.punchTimeISO || '');
      if (timeCmp !== 0) return timeCmp;
    }
    return a.employeeName.localeCompare(b.employeeName, 'en', { sensitivity: 'base' });
  });

  return results;
}

// ══════════════════════════════════════════════════════════
// 5. ADMIN FINAL APPROVAL & DISBURSEMENT TRANSACTIONS LEDGER
// ══════════════════════════════════════════════════════════

export interface LoanDisbursementTransaction {
  id: string;
  loanCategory: 'Group Loan' | 'Business Loan';
  applicationId: string;
  applicationNumber: string;
  customerId: string;
  customerName: string;
  customerPhone?: string;
  branchId: string;
  branchName: string;
  groupName?: string;
  repaymentFrequency: LoanCollectionCycle;
  principalAmount: number;
  netDisbursedAmount: number;
  installmentAmount: number;
  manualEmiOverride?: boolean;
  tenorUnits: number;
  utrNumber: string;
  disbursementMode: 'NEFT' | 'IMPS' | 'RTGS' | 'Bank Transfer' | 'Cash Counter';
  bankName?: string;
  accountNumber?: string;
  ifscCode?: string;
  approvedByAdmin: string;
  branchManagerApprovedBy?: string;
  creditManagerVerifiedBy?: string;
  originatedByCro?: string;
  status: 'Disbursed' | 'Settled';
  disbursedAt: string;
}

const TXN_STORAGE_KEY = 'glf_loan_disbursement_transactions';

export function getLoanDisbursementTransactions(branchId?: string | null): LoanDisbursementTransaction[] {
  let list: LoanDisbursementTransaction[] = [];
  try {
    const raw = localStorage.getItem(TXN_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) list = parsed.filter(Boolean);
    }
  } catch (e) {
    console.warn('Error reading disbursement transactions:', e);
  }

  // Trigger lightweight cloud hydration from Supabase documents table
  if (isSupabaseConfigured() && supabase) {
    supabase
      .from('documents')
      .select('data')
      .eq('collection', 'loan_transactions')
      .eq('is_deleted', false)
      .order('updated_at', { ascending: false })
      .limit(500)
      .then(({ data: rows, error }) => {
        if (error || !Array.isArray(rows) || rows.length === 0) return;
        const cloudItems = rows.map((r: any) => r.data).filter(Boolean) as LoanDisbursementTransaction[];
        if (cloudItems.length === 0) return;
        const byId = new Map<string, LoanDisbursementTransaction>();
        for (const item of list) if (item?.id) byId.set(item.id, item);
        for (const item of cloudItems) if (item?.id) byId.set(item.id, item);
        const merged = Array.from(byId.values()).sort((a, b) =>
          (b.disbursedAt || '').localeCompare(a.disbursedAt || '')
        );
        try {
          const nextSerialized = JSON.stringify(merged);
          const prevSerialized = localStorage.getItem(TXN_STORAGE_KEY);
          localStorage.setItem(TXN_STORAGE_KEY, nextSerialized);
          if (prevSerialized !== nextSerialized && typeof window !== 'undefined') {
            window.dispatchEvent(new CustomEvent('glf-loan-transactions-updated'));
          }
        } catch {
          // ignore storage quota
        }
      });
  }

  const sorted = [...list]
    .map((t) => {
      if (!t || t.manualEmiOverride) return t;
      const norm = normalizeDefaultGroupEmi(t.installmentAmount, { manualOverride: t.manualEmiOverride });
      return norm !== t.installmentAmount ? { ...t, installmentAmount: norm } : t;
    })
    .sort((a, b) => (b.disbursedAt || '').localeCompare(a.disbursedAt || ''));
  if (!branchId || branchId === 'all') return sorted;
  const target = branchId.trim().toLowerCase();
  return sorted.filter(
    (t) =>
      (t.branchId || '').trim().toLowerCase() === target ||
      (t.branchName || '').trim().toLowerCase() === target
  );
}

export function recordLoanDisbursementTransaction(
  txn: Omit<LoanDisbursementTransaction, 'id' | 'disbursedAt'> & {
    id?: string;
    disbursedAt?: string;
  }
): LoanDisbursementTransaction {
  const existing = getLoanDisbursementTransactions('all');
  const nextId =
    txn.id ||
    `TXN-${new Date().toISOString().slice(0, 10).replace(/-/g, '')}-${String(existing.length + 1).padStart(4, '0')}`;
  const entry: LoanDisbursementTransaction = {
    ...txn,
    id: nextId,
    disbursedAt: txn.disbursedAt || new Date().toISOString(),
  };

  const deduped = [entry, ...existing.filter((t) => t.id !== entry.id && t.applicationId !== entry.applicationId)];
  try {
    localStorage.setItem(TXN_STORAGE_KEY, JSON.stringify(deduped));
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent('glf-loan-transactions-updated'));
    }
  } catch (e) {
    console.warn('Error saving disbursement transaction:', e);
  }

  if (isSupabaseConfigured() && supabase) {
    supabase
      .from('documents')
      .upsert({
        collection: 'loan_transactions',
        id: entry.id,
        data: entry,
        is_deleted: false,
        created_at: entry.disbursedAt,
        updated_at: entry.disbursedAt,
      })
      .then(({ error }) => {
        if (error) console.warn('[Supabase] loan_transactions sync warning:', error);
      });
  }

  return entry;
}

/**
 * Activates or updates a MonitoredLoan record with a clean cycle-aware installment schedule
 * once Admin executes final approval & disbursement transaction release.
 */
export function upsertDisbursedMonitoredLoan(params: {
  loanId: string;
  customerId: string;
  customerName: string;
  branchId: string;
  branchName: string;
  planName: string;
  principalAmount: number;
  totalPayable: number;
  installmentAmount: number;
  manualEmiOverride?: boolean;
  tenorUnits: number;
  repaymentFrequency: LoanCollectionCycle;
  collectionDay?: string;
  startDate?: string;
  disbursementTransactionId: string;
  disbursementUtr: string;
  disbursementMode: string;
}): MonitoredLoan {
  const startDate = params.startDate || new Date().toISOString().slice(0, 10);
  const count = Math.max(1, Math.round(params.tenorUnits || 1));
  const resolvedInstallment = normalizeDefaultGroupEmi(params.installmentAmount, {
    manualOverride: params.manualEmiOverride,
  });
  const resolvedTotalPayable =
    resolvedInstallment !== Math.round(params.installmentAmount)
      ? resolvedInstallment * count
      : Math.round(params.totalPayable || params.principalAmount);

  const resolveWeeklyDueDate = (weekNum: number): string => {
    if (params.repaymentFrequency !== 'Weekly' || !params.collectionDay) {
      return addCycleDateOffset(startDate, params.repaymentFrequency, weekNum);
    }
    const dayIndexMap: Record<string, number> = {
      sunday: 0, monday: 1, tuesday: 2, wednesday: 3, thursday: 4, friday: 5, saturday: 6,
    };
    const targetDay = dayIndexMap[params.collectionDay.trim().toLowerCase()];
    if (targetDay === undefined) {
      return addCycleDateOffset(startDate, params.repaymentFrequency, weekNum);
    }
    const [y, m, d] = startDate.split('-').map(Number);
    const dt = new Date(y, m - 1, d);
    let delta = (targetDay - dt.getDay() + 7) % 7;
    if (delta === 0) delta = 7;
    dt.setDate(dt.getDate() + delta + (weekNum - 1) * 7);
    return `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}-${String(dt.getDate()).padStart(2, '0')}`;
  };

  const schedule: MonitoredLoan['schedule'] = Array.from({ length: count }, (_, idx) => {
    const dueDate = resolveWeeklyDueDate(idx + 1);
    return {
      week: idx + 1,
      dueDate,
      expectedAmount: resolvedInstallment,
      status: idx === 0 ? 'Pending' : 'Upcoming',
    };
  });

  const loan: MonitoredLoan = {
    id: params.loanId,
    customerId: params.customerId,
    customerName: params.customerName,
    branchId: params.branchId,
    branchName: params.branchName,
    planName: params.planName,
    repaymentFrequency: params.repaymentFrequency,
    principalAmount: Math.round(params.principalAmount),
    paidAmount: 0,
    outstandingAmount: resolvedTotalPayable,
    weeklyAmount: resolvedInstallment,
    manualEmiOverride: params.manualEmiOverride,
    tenorWeeks: count,
    weeksCompleted: 0,
    startDate,
    status: 'Active',
    disbursementTransactionId: params.disbursementTransactionId,
    disbursementUtr: params.disbursementUtr,
    disbursementMode: params.disbursementMode,
    approvalStage: 'Loan Disbursement',
    approvalStageProgress: {
      agentOriginated: true,
      creditManagerVerified: true,
      branchManagerApproved: true,
      disbursed: true,
    },
    schedule,
  };

  const allLoans = getMonitoredLoans('all');
  const nextLoans = [loan, ...allLoans.filter((l) => l.id !== loan.id && l.customerId !== loan.customerId)];
  saveMonitoredLoans(nextLoans);
  return loan;
}
