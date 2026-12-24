// ──────────────────────────────────────────────────
// Golden Leaf Finance — Fixed Deposit (FD) Service
// Complete Maker-Checker, Automation Engines & Operational Queues
// ──────────────────────────────────────────────────

import type {
  FixedDeposit,
  FDCustomer,
  FDStatus,
  FDReferral,
  FDRateSlab,
  FDBoosterRates,
  CertificateTitleOption,
  FDLienDetails,
  FDPrematureDetails,
} from '../types/fd.types';
import {
  computeFDReturns,
  computePrematureClosure,
  generateFDNumber,
  DEFAULT_RATE_SLABS,
  DEFAULT_BOOSTER_RATES,
  normalizeBoosterRates,
  isFDMaturingSoon,
} from '../utils/fdCalculations';
import {
  createDocumentWithId,
  updateDocument,
  getDocument,
  queryDocuments,
} from './firestore';
import { supabase, isSupabaseConfigured } from '../lib/supabase';
import { canAccessFDLeadReferral, isAdminOrSuperAdminRole, type UserRole } from '../types/auth.types';
import { useAuthStore } from '../store';

const FD_COLLECTION = 'fixed_deposits';
const FD_CUSTOMERS_COLLECTION = 'fd_customers';
const REFERRALS_COLLECTION = 'fd_referrals';
const SETTINGS_COLLECTION = 'system_settings';

const STORAGE_KEY_FDS = 'glf_fixed_deposits_cache_v1';
const STORAGE_KEY_FD_CUSTOMERS = 'glf_fd_customers_cache_v1';
const STORAGE_KEY_REFERRALS = 'glf_fd_referrals_cache_v1';
const STORAGE_KEY_SLABS = 'glf_fd_rate_slabs_cache_v1';
const STORAGE_KEY_BOOSTERS = 'glf_fd_booster_rates_cache_v1';
const STORAGE_KEY_SETTINGS = 'glf_fd_settings_cache_v1';

// Initial Seed Fixed Deposits
const INITIAL_FDS: FixedDeposit[] = [];

// Initial Referrals Seed
const INITIAL_REFERRALS: FDReferral[] = [];

export function getLocalFDs(): FixedDeposit[] {
  try {
    const raw = localStorage.getItem(STORAGE_KEY_FDS);
    if (!raw) {
      return [];
    }
    return JSON.parse(raw);
  } catch {
    return [];
  }
}

/**
 * Quiet local cache write used by READ paths: no event, no cloud write.
 * (Announcing a change from a read makes listening pages reload forever.)
 */
function cacheLocalFDs(list: FixedDeposit[]): void {
  try {
    localStorage.setItem(STORAGE_KEY_FDS, JSON.stringify(list));
  } catch (e) {
    console.warn('LocalStorage cache write failed', e);
  }
}

function saveLocalFDs(list: FixedDeposit[]): void {
  try {
    localStorage.setItem(STORAGE_KEY_FDS, JSON.stringify(list));
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent('glf_fd_updated', { detail: list }));
    }
  } catch (e) {
    console.warn('LocalStorage save failed', e);
  }

  // Persistent Cloud Sync to Supabase
  if (isSupabaseConfigured() && supabase && list.length > 0) {
    const upsertRows = list.map((fd) => ({
      collection: FD_COLLECTION,
      id: fd.id,
      data: fd,
      is_deleted: false,
      updated_at: new Date().toISOString(),
    }));
    supabase.from('documents').upsert(upsertRows).then(({ error }) => {
      if (error) console.warn('[Supabase] FD sync error:', error);
    }, (e: unknown) => console.warn('[Supabase] FD sync failed:', e));
  }
}

function getLocalReferrals(): FDReferral[] {
  try {
    const raw = localStorage.getItem(STORAGE_KEY_REFERRALS);
    if (!raw) {
      return [];
    }
    return JSON.parse(raw);
  } catch {
    return [];
  }
}

function saveLocalReferrals(list: FDReferral[]): void {
  try {
    localStorage.setItem(STORAGE_KEY_REFERRALS, JSON.stringify(list));
  } catch (e) {
    console.warn('LocalStorage save failed', e);
  }

  // Persistent Cloud Sync to Supabase
  if (isSupabaseConfigured() && supabase && list.length > 0) {
    const upsertRows = list.map((ref) => ({
      collection: REFERRALS_COLLECTION,
      id: ref.id,
      data: ref,
      is_deleted: false,
      updated_at: new Date().toISOString(),
    }));
    supabase.from('documents').upsert(upsertRows).then(({ error }) => {
      if (error) console.warn('[Supabase] FD sync error:', error);
    }, (e: unknown) => console.warn('[Supabase] FD sync failed:', e));
  }
}

/**
 * Get all Fixed Deposits (optionally filtered by branch for BM isolation)
 */
export async function getFixedDeposits(branchId?: string): Promise<FixedDeposit[]> {
  try {
    const filters = branchId ? [{ field: 'branchId', operator: '==' as const, value: branchId }] : undefined;
    const remote = await queryDocuments<FixedDeposit>(FD_COLLECTION, { filters });
    if (remote && remote.length > 0) {
      // Don't overwrite the all-branches cache with a branch-scoped subset.
      if (!branchId) cacheLocalFDs(remote);
      return remote;
    }
  } catch (err) {
    console.info('Using local cache for FDs', err);
  }

  const local = getLocalFDs();
  if (branchId) {
    return local.filter((fd) => fd.branchId === branchId);
  }
  return local;
}

/**
 * Get single FD by ID
 */
export async function getFDById(id: string): Promise<FixedDeposit | null> {
  const all = await getFixedDeposits();
  return all.find((fd) => fd.id === id) || null;
}

/**
 * Book a new Fixed Deposit (Maker action)
 */
export async function bookFixedDeposit(
  data: Omit<FixedDeposit, 'id' | 'fdNumber' | 'status' | 'bondIssued' | 'createdAt' | 'updatedAt'>,
  bookedBy: string = 'branch_manager'
): Promise<FixedDeposit> {
  const current = getLocalFDs();
  const nextSeq = current.length + 1;
  const fdNumber = generateFDNumber(nextSeq);

  const newFD: FixedDeposit = {
    ...data,
    id: `fd_${Date.now()}`,
    fdNumber,
    status: 'Pending Approval',
    bondIssued: false,
    bookedBy,
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  };

  try {
    await createDocumentWithId(FD_COLLECTION, newFD.id, newFD);
  } catch (err) {
    console.warn('Firestore write failed, saved locally:', err);
  }

  const updated = [newFD, ...current];
  saveLocalFDs(updated);
  return newFD;
}

/**
 * Approve Fixed Deposit & Issue Bond Number (Checker / Admin action)
 */
export async function approveFixedDeposit(
  id: string,
  approvedBy: string = 'admin'
): Promise<FixedDeposit> {
  const current = getLocalFDs();
  const index = current.findIndex((fd) => fd.id === id);
  if (index === -1) throw new Error('FD not found');

  const updated: FixedDeposit = {
    ...current[index],
    status: 'Active',
    bondIssued: true,
    bondIssuedAt: new Date().toISOString(),
    approvedBy,
    approvedAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  };

  current[index] = updated;
  saveLocalFDs(current);

  try {
    await updateDocument(FD_COLLECTION, id, {
      status: 'Active',
      bondIssued: true,
      bondIssuedAt: updated.bondIssuedAt,
      approvedBy,
      approvedAt: updated.approvedAt,
    });
  } catch (err) {
    console.warn('Firestore update failed:', err);
  }

  return updated;
}

/**
 * Mark Loan Against FD (LAFD) Lien
 */
export async function markFDLien(
  id: string,
  lienDetails: { loanAmount: number; reason?: string; loanReferenceNo?: string; markedBy?: string }
): Promise<FixedDeposit> {
  const current = getLocalFDs();
  const index = current.findIndex((fd) => fd.id === id);
  if (index === -1) throw new Error('FD not found');

  const target = current[index];
  const fullLien: FDLienDetails = {
    isLienMarked: true,
    loanAmount: lienDetails.loanAmount,
    loanInterestRate: target.effectiveRate + 2.0, // FD Rate + 2.0%
    lienMarkedDate: new Date().toISOString(),
    reason: lienDetails.reason || 'Loan Against Fixed Deposit (LAFD)',
    loanReferenceNo: lienDetails.loanReferenceNo || `LAFD-${Date.now().toString().slice(-6)}`,
    markedBy: lienDetails.markedBy || 'admin',
  };

  const updated: FixedDeposit = {
    ...target,
    status: 'Lien Marked',
    lienDetails: fullLien,
    updatedAt: new Date().toISOString(),
  };

  current[index] = updated;
  saveLocalFDs(current);

  try {
    await updateDocument(FD_COLLECTION, id, {
      status: 'Lien Marked',
      lienDetails: fullLien,
    });
  } catch (err) {
    console.warn('Firestore update failed:', err);
  }

  return updated;
}

/**
 * Remove LAFD Lien once loan is repaid
 */
export async function removeFDLien(id: string): Promise<FixedDeposit> {
  const current = getLocalFDs();
  const index = current.findIndex((fd) => fd.id === id);
  if (index === -1) throw new Error('FD not found');

  const updated: FixedDeposit = {
    ...current[index],
    status: 'Active',
    lienDetails: undefined,
    updatedAt: new Date().toISOString(),
  };

  current[index] = updated;
  saveLocalFDs(current);

  try {
    await updateDocument(FD_COLLECTION, id, {
      status: 'Active',
      lienDetails: null,
    });
  } catch (err) {
    console.warn('Firestore update failed:', err);
  }

  return updated;
}

/**
 * Approve Premature Closure
 */
export async function executePrematureClosure(
  id: string,
  prematureDetails: FDPrematureDetails,
  approvedBy: string = 'admin'
): Promise<FixedDeposit> {
  const current = getLocalFDs();
  const index = current.findIndex((fd) => fd.id === id);
  if (index === -1) throw new Error('FD not found');

  const updated: FixedDeposit = {
    ...current[index],
    status: 'Matured & Settled',
    prematureDetails: {
      ...prematureDetails,
      isPreclosed: true,
      approvedBy,
      approvalDate: new Date().toISOString(),
    },
    updatedAt: new Date().toISOString(),
  };

  current[index] = updated;
  saveLocalFDs(current);

  try {
    await updateDocument(FD_COLLECTION, id, {
      status: 'Matured & Settled',
      prematureDetails: updated.prematureDetails,
    });
  } catch (err) {
    console.warn('Firestore update failed:', err);
  }

  return updated;
}

/**
 * 1-Click FD Renewal Rollover
 */
export async function rolloverFDRenewal(
  id: string,
  mode: 'Principal + Interest' | 'Principal Only',
  approvedBy: string = 'admin'
): Promise<FixedDeposit> {
  const current = getLocalFDs();
  const original = current.find((fd) => fd.id === id);
  if (!original) throw new Error('FD not found');

  // Mark old as settled
  original.status = 'Matured & Settled';
  original.updatedAt = new Date().toISOString();

  // Create renewed FD
  const newPrincipal = mode === 'Principal + Interest' ? original.netMaturityValue : original.principal;
  const returns = computeFDReturns({
    principal: newPrincipal,
    tenureYears: original.tenureYears,
    tenureMonths: original.tenureMonths,
    tenureDays: original.tenureDays,
    scheme: original.scheme,
    payoutFrequency: original.payoutFrequency,
    baseRate: original.baseRate,
    isSeniorCitizen: original.isSeniorCitizen,
    isStaff: original.isStaff,
    isRenewal: true, // Loyalty bonus
    boosterRates: getBoosterRates(),
    taxDeclaration: original.tdsStatus,
  });

  const nextSeq = current.length + 1;
  const renewedFD: FixedDeposit = {
    ...original,
    id: `fd_${Date.now()}`,
    fdNumber: generateFDNumber(nextSeq),
    principal: newPrincipal,
    isRenewal: true,
    effectiveRate: returns.effectiveRate,
    boosterRate: returns.boosterRate,
    valueDate: new Date().toISOString().split('T')[0],
    maturityDate: new Date(Date.now() + original.totalDays * 86400000).toISOString().split('T')[0],
    periodicPayoutAmount: returns.periodicPayoutAmount,
    totalGrossInterest: returns.totalGrossInterest,
    estimatedTDS: returns.estimatedTDS,
    netMaturityValue: returns.netMaturityValue,
    status: 'Active',
    bondIssued: true,
    bondIssuedAt: new Date().toISOString(),
    approvedBy,
    approvedAt: new Date().toISOString(),
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  };

  const updatedList = [renewedFD, ...current];
  saveLocalFDs(updatedList);

  try {
    await updateDocument(FD_COLLECTION, original.id, { status: 'Matured & Settled' });
    await createDocumentWithId(FD_COLLECTION, renewedFD.id, renewedFD);
  } catch (err) {
    console.warn('Firestore write failed for rollover:', err);
  }

  return renewedFD;
}

function resolveReferralActorRole(explicitRole?: UserRole | string | null): UserRole | string | undefined {
  if (explicitRole !== undefined && explicitRole !== null && String(explicitRole).trim() !== '') {
    return explicitRole;
  }
  try {
    return useAuthStore.getState()?.user?.customClaims?.role;
  } catch {
    return undefined;
  }
}

/**
 * FD Referral Engine (Credit Manager & CRO 3-field form)
 * Strictly enforces employee-only submission; Admin & Super Admin are denied.
 */
export async function submitFDReferral(
  customerName: string,
  customerPhone: string,
  employeeCode: string,
  referredByUid: string,
  referredByName: string,
  branchId: string = 'branch_chennai',
  notes?: string,
  actorRole?: UserRole | string
): Promise<FDReferral> {
  const effectiveRole = resolveReferralActorRole(actorRole);
  if (effectiveRole) {
    if (isAdminOrSuperAdminRole(effectiveRole)) {
      throw new Error('403 Forbidden: Admin and Super Admin roles are not permitted to access or submit FD Lead Referrals.');
    }
    if (!canAccessFDLeadReferral(effectiveRole)) {
      throw new Error('403 Forbidden: Current role is not authorized to submit FD Lead Referrals.');
    }
  }

  const current = getLocalReferrals();
  const newReferral: FDReferral = {
    id: `ref_${Date.now()}`,
    companyId: 'company_main',
    branchId,
    customerName: customerName.trim(),
    customerPhone: customerPhone.trim(),
    employeeCode: employeeCode.trim().toUpperCase(),
    referredByUid,
    referredByName,
    status: 'Pending',
    notes,
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  };

  try {
    await createDocumentWithId(REFERRALS_COLLECTION, newReferral.id, newReferral);
  } catch (err) {
    console.warn('Firestore write failed, saved locally:', err);
  }

  const updated = [newReferral, ...current];
  saveLocalReferrals(updated);
  return newReferral;
}

export async function getFDReferrals(
  branchId?: string,
  actorRole?: UserRole | string,
  options?: { oversight?: boolean }
): Promise<FDReferral[]> {
  const effectiveRole = resolveReferralActorRole(actorRole);
  if (effectiveRole && isAdminOrSuperAdminRole(effectiveRole) && !options?.oversight) {
    throw new Error('403 Forbidden: FD Lead Referral employee portal is restricted for Admin and Super Admin roles.');
  }
  const local = getLocalReferrals();
  if (branchId) {
    return local.filter((r) => r.branchId === branchId);
  }
  return local;
}

/**
 * Rate Slabs Management
 */
export function getRateSlabs(): FDRateSlab[] {
  try {
    const raw = localStorage.getItem(STORAGE_KEY_SLABS);
    if (!raw) {
      localStorage.setItem(STORAGE_KEY_SLABS, JSON.stringify(DEFAULT_RATE_SLABS));
      return DEFAULT_RATE_SLABS;
    }
    const parsed = JSON.parse(raw);
    if (Array.isArray(parsed) && !parsed.some((s: any) => s.id === 'slab-444' || s.label?.includes('444'))) {
      const merged: FDRateSlab[] = [
        ...parsed.filter((s: any) => s.id !== 'slab-444'),
        { id: 'slab-444', label: '444 Days (Special Flagship Scheme)', minDays: 444, maxDays: 444, baseRate: 10.0, isActive: true },
      ].sort((a: any, b: any) => a.minDays - b.minDays);
      localStorage.setItem(STORAGE_KEY_SLABS, JSON.stringify(merged));
      return merged;
    }
    return parsed;
  } catch {
    return DEFAULT_RATE_SLABS;
  }
}

export function updateRateSlabs(slabs: FDRateSlab[]): void {
  localStorage.setItem(STORAGE_KEY_SLABS, JSON.stringify(slabs));
  void createDocumentWithId(SETTINGS_COLLECTION, 'fd_rate_slabs', { slabs } as any);
}

/**
 * Category Booster Rate Configuration (Read/Cache + Persistent Sync)
 */
export function getBoosterRates(): FDBoosterRates {
  try {
    const raw = localStorage.getItem(STORAGE_KEY_BOOSTERS);
    if (!raw) {
      return { ...DEFAULT_BOOSTER_RATES };
    }
    return normalizeBoosterRates(JSON.parse(raw));
  } catch {
    return { ...DEFAULT_BOOSTER_RATES };
  }
}

export function updateBoosterRates(rates: Partial<FDBoosterRates>): FDBoosterRates {
  const normalized = normalizeBoosterRates({ ...getBoosterRates(), ...rates });
  try {
    localStorage.setItem(STORAGE_KEY_BOOSTERS, JSON.stringify(normalized));
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent('glf_fd_boosters_updated', { detail: normalized }));
    }
  } catch (e) {
    console.warn('LocalStorage booster save failed', e);
  }
  void createDocumentWithId(SETTINGS_COLLECTION, 'fd_booster_rates', {
    ...normalized,
    updatedAt: new Date().toISOString(),
  } as any);
  return normalized;
}

export function resetBoosterRates(): FDBoosterRates {
  return updateBoosterRates({ ...DEFAULT_BOOSTER_RATES });
}

export async function syncBoosterRatesFromCloud(): Promise<FDBoosterRates> {
  try {
    const doc = await getDocument<Partial<FDBoosterRates>>(SETTINGS_COLLECTION, 'fd_booster_rates');
    if (doc) {
      const normalized = normalizeBoosterRates(doc);
      try {
        localStorage.setItem(STORAGE_KEY_BOOSTERS, JSON.stringify(normalized));
      } catch {}
      return normalized;
    }
  } catch (err) {
    console.warn('Booster rate sync skipped:', err);
  }
  return getBoosterRates();
}

/**
 * Regulatory Certificate Title Setting
 */
export function getCertificateTitleSetting(): CertificateTitleOption {
  try {
    const saved = localStorage.getItem(STORAGE_KEY_SETTINGS);
    if (saved) {
      const parsed = JSON.parse(saved);
      if (parsed.certTitle) return parsed.certTitle;
    }
  } catch {}
  return 'Fixed Deposit (FD) Bond';
}

export function setCertificateTitleSetting(title: CertificateTitleOption): void {
  try {
    const current = JSON.parse(localStorage.getItem(STORAGE_KEY_SETTINGS) || '{}');
    current.certTitle = title;
    localStorage.setItem(STORAGE_KEY_SETTINGS, JSON.stringify(current));
    void createDocumentWithId(SETTINGS_COLLECTION, 'fd_certificate_title', { certTitle: title } as any);
  } catch (e) {
    console.warn('Setting save error', e);
  }
}

/**
 * 3-Second Visual Clarity Top-Level KPI Ribbon Metrics
 * Scoped by branch for Branch Manager, Company-wide for Admin
 */
export function getFDKPIMetrics(branchId?: string, fdsOverride?: FixedDeposit[]) {
  const all = fdsOverride ?? getLocalFDs();
  const list = branchId ? all.filter((fd) => fd.branchId === branchId) : all;

  const activeFDs = list.filter((fd) => fd.status === 'Active');
  const maturingFDs = list.filter((fd) => isFDMaturingSoon(fd, 30));
  const pendingFDs = list.filter((fd) => fd.status === 'Pending Approval');
  const lienFDs = list.filter((fd) => fd.status === 'Lien Marked');

  // Total FD Corpus: Active + Cumulative Pool
  const totalCorpus = activeFDs.reduce((sum, fd) => sum + (fd.principal || 0), 0);

  // This Month Payout: 1st & 5th queue
  const monthlyPayoutCommitment = activeFDs
    .filter((fd) => fd.scheme === 'non-cumulative' && fd.payoutFrequency === 'Monthly')
    .reduce((sum, fd) => sum + (fd.periodicPayoutAmount || 0), 0);

  return {
    totalCorpus,
    activeBondsCount: activeFDs.length,
    monthlyPayoutCommitment,
    maturingCount: maturingFDs.length,
    pendingCount: pendingFDs.length,
    lienCount: lienFDs.length,
    totalCount: list.length,
  };
}

// ──────────────────────────────────────────────────
// Dedicated FD Customer Directory (Strictly Isolated from Investor Master)
// ──────────────────────────────────────────────────

function normalizeFDCustomerCode(rawCode?: string): string {
  return String(rawCode || '').trim().replace(/^GLF-INV-/i, 'GLF-CUST-');
}

function getRawLocalFDCustomers(): FDCustomer[] {
  try {
    const raw = localStorage.getItem(STORAGE_KEY_FD_CUSTOMERS);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function cacheLocalFDCustomers(list: FDCustomer[]): void {
  try {
    localStorage.setItem(STORAGE_KEY_FD_CUSTOMERS, JSON.stringify(list));
  } catch (e) {
    console.warn('LocalStorage cache write failed', e);
  }
}

export function saveLocalFDCustomers(list: FDCustomer[]): void {
  try {
    localStorage.setItem(STORAGE_KEY_FD_CUSTOMERS, JSON.stringify(list));
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent('glf_fd_customer_updated', { detail: list }));
    }
  } catch (e) {
    console.warn('LocalStorage save failed', e);
  }

  if (isSupabaseConfigured() && supabase && list.length > 0) {
    const upsertRows = list.map((cust) => ({
      collection: FD_CUSTOMERS_COLLECTION,
      id: cust.id,
      data: cust,
      is_deleted: false,
      updated_at: new Date().toISOString(),
    }));
    supabase.from('documents').upsert(upsertRows).then(({ error }) => {
      if (error) console.warn('[Supabase] FD customer sync error:', error);
    }, (e: unknown) => console.warn('[Supabase] FD customer sync failed:', e));
  }
}

function fdMatchesCustomer(
  fd: FixedDeposit,
  cust: Pick<FDCustomer, 'id' | 'customerId' | 'investorId' | 'pan' | 'primaryMobile'>
): boolean {
  if (!fd) return false;
  const fId = String(fd.investorId || '').trim().toUpperCase();
  const cCustId = String(cust.customerId || '').trim().toUpperCase();
  const cInvId = String(cust.investorId || '').trim().toUpperCase();
  const cId = String(cust.id || '').trim().toUpperCase();
  if (fId && (fId === cCustId || fId === cInvId || fId === cId)) return true;

  const fPan = String(fd.investorPan || '').trim().toUpperCase();
  const cPan = String(cust.pan || '').trim().toUpperCase();
  if (fPan && cPan && fPan === cPan) return true;

  const fMob = String(fd.investorMobile || '').replace(/\D/g, '');
  const cMob = String(cust.primaryMobile || '').replace(/\D/g, '');
  if (fMob && cMob && fMob === cMob) return true;

  return false;
}

function computeFDStatsForDepositor(linked: FixedDeposit[]) {
  const activeFDs = linked.filter(
    (f) => f.status === 'Active' || f.status === 'Maturing Soon' || f.status === 'Lien Marked'
  );
  const totalPrincipal = linked.reduce((sum, f) => sum + (Number(f.principal) || 0), 0);
  const monthlyInterest = activeFDs.reduce((sum, f) => {
    if (f.monthlyPayout && f.monthlyPayout > 0) return sum + Number(f.monthlyPayout);
    if (f.periodicPayoutAmount && f.payoutFrequency === 'Monthly') return sum + Number(f.periodicPayoutAmount);
    if (f.periodicPayoutAmount && f.payoutFrequency === 'Quarterly') {
      return sum + Math.round(Number(f.periodicPayoutAmount) / 3);
    }
    if (f.periodicPayoutAmount && f.payoutFrequency === 'Yearly') {
      return sum + Math.round(Number(f.periodicPayoutAmount) / 12);
    }
    return sum + Math.round((Number(f.principal) * (Number(f.effectiveRate) / 100)) / 12);
  }, 0);

  return {
    activeFDsCount: activeFDs.length,
    totalPrincipal,
    monthlyInterest,
  };
}

function enrichFDCustomersWithDeposits(customers: FDCustomer[], fds: FixedDeposit[]): FDCustomer[] {
  const enriched: FDCustomer[] = customers.map((cust) => {
    const linked = fds.filter((fd) => fdMatchesCustomer(fd, cust));
    const stats = computeFDStatsForDepositor(linked);
    return {
      ...cust,
      customerId: cust.customerId || normalizeFDCustomerCode(cust.investorId),
      recordSource: 'fd',
      ...stats,
    };
  });

  // Synthesize FDCustomer records strictly from historical Fixed Deposits (never from Investor Master)
  const unmatchedFDs = fds.filter((fd) => !enriched.some((c) => fdMatchesCustomer(fd, c)));
  const grouped = new Map<string, FixedDeposit[]>();
  for (const fd of unmatchedFDs) {
    const key =
      String(fd.investorPan || '').trim().toUpperCase() ||
      String(fd.investorId || '').trim().toUpperCase() ||
      String(fd.investorMobile || '').replace(/\D/g, '') ||
      fd.id;
    const arr = grouped.get(key) || [];
    arr.push(fd);
    grouped.set(key, arr);
  }

  for (const [, groupFDs] of grouped) {
    const first = groupFDs[0];
    const displayCustId = normalizeFDCustomerCode(first.investorId) || 'GLF-CUST-0000';
    const stats = computeFDStatsForDepositor(groupFDs);
    enriched.push({
      id: `fdcust_${first.investorId || first.id}`,
      customerId: displayCustId,
      investorId: first.investorId || displayCustId,
      companyId: first.companyId || 'company_main',
      branchId: first.branchId || 'BR-01',
      branchName: first.branchName || 'Main Branch',
      category: first.isSeniorCitizen ? 'Senior Citizen' : 'Individual',
      fullName: first.investorName || 'FD Depositor',
      fatherSpouseName: '',
      dob: '1980-01-01',
      age: first.isSeniorCitizen ? 60 : 45,
      gender: 'Male',
      primaryMobile: first.investorMobile || '',
      address: {
        doorNo: '',
        street: '',
        town: '',
        district: '',
        state: 'Tamil Nadu',
        pinCode: '',
      },
      pan: first.investorPan || '',
      aadhaar: '',
      taxDeclaration: first.tdsStatus || 'Standard TDS',
      kycStatus: first.investorPan ? 'Verified' : 'Pending',
      documents: {},
      bankAccount: {
        holderName: first.investorName || '',
        bankName: 'On File',
        branchName: first.branchName || '',
        accountNumber: '',
        ifsc: '',
        accountType: 'Savings',
        payoutMode: 'NEFT',
      },
      recordSource: 'fd',
      createdAt: first.createdAt || new Date().toISOString(),
      updatedAt: first.updatedAt || new Date().toISOString(),
      ...stats,
    });
  }

  return enriched;
}

export function getLocalFDCustomers(): FDCustomer[] {
  return enrichFDCustomersWithDeposits(getRawLocalFDCustomers(), getLocalFDs());
}

export async function getFDCustomers(branchId?: string): Promise<FDCustomer[]> {
  let rawCustomers: FDCustomer[] = [];
  try {
    const filters = branchId ? [{ field: 'branchId', operator: '==' as const, value: branchId }] : undefined;
    const remote = await queryDocuments<FDCustomer>(FD_CUSTOMERS_COLLECTION, { filters });
    if (remote && remote.length > 0) {
      rawCustomers = remote;
    }
  } catch (err) {
    console.info('Using local cache for FD customers', err);
  }

  if (rawCustomers.length === 0) {
    rawCustomers = getRawLocalFDCustomers();
  } else if (!branchId) {
    cacheLocalFDCustomers(rawCustomers);
  }

  let fds: FixedDeposit[] = [];
  try {
    fds = await getFixedDeposits(branchId);
  } catch {
    fds = getLocalFDs();
  }

  const enriched = enrichFDCustomersWithDeposits(rawCustomers, fds);
  return branchId ? enriched.filter((c) => c.branchId === branchId) : enriched;
}

export async function createFDCustomer(
  data: Omit<
    FDCustomer,
    'id' | 'customerId' | 'investorId' | 'activeFDsCount' | 'totalPrincipal' | 'monthlyInterest' | 'recordSource' | 'createdAt' | 'updatedAt'
  >
): Promise<FDCustomer> {
  const existingStored = getRawLocalFDCustomers();
  const existingFDs = getLocalFDs();
  const allNums = [
    ...existingStored.map((c) => c.customerId || c.investorId),
    ...existingFDs.map((f) => f.investorId),
  ].map((code) => {
    const m = String(code || '').match(/GLF-(?:CUST|INV)-(\d+)/i);
    return m ? parseInt(m[1], 10) : 0;
  });
  const nextSeq = Math.max(0, existingStored.length, ...allNums) + 1;
  const customerId = `GLF-CUST-${String(nextSeq).padStart(4, '0')}`;

  const newCustomer: FDCustomer = {
    ...data,
    id: `cust_${Date.now()}`,
    customerId,
    investorId: customerId,
    activeFDsCount: 0,
    totalPrincipal: 0,
    monthlyInterest: 0,
    recordSource: 'fd',
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  };

  try {
    await createDocumentWithId(FD_CUSTOMERS_COLLECTION, newCustomer.id, newCustomer);
  } catch (err) {
    console.warn('Firestore write failed, saved locally:', err);
  }

  saveLocalFDCustomers([newCustomer, ...existingStored]);
  return newCustomer;
}

export async function updateFDCustomer(id: string, updates: Partial<FDCustomer>): Promise<FDCustomer> {
  const rawStored = getRawLocalFDCustomers();
  const rawIdx = rawStored.findIndex((c) => c.id === id || c.customerId === id || c.investorId === id);

  let updatedCustomer: FDCustomer;
  if (rawIdx !== -1) {
    updatedCustomer = {
      ...rawStored[rawIdx],
      ...updates,
      recordSource: 'fd',
      updatedAt: new Date().toISOString(),
    };
    rawStored[rawIdx] = updatedCustomer;
    saveLocalFDCustomers(rawStored);
    try {
      await updateDocument(FD_CUSTOMERS_COLLECTION, updatedCustomer.id, { ...updates, recordSource: 'fd' });
    } catch (err) {
      console.warn('Firestore FD customer update failed:', err);
    }
    return updatedCustomer;
  }

  const derived = getLocalFDCustomers().find((c) => c.id === id || c.customerId === id || c.investorId === id);
  if (!derived) throw new Error('FD customer not found');

  updatedCustomer = {
    ...derived,
    ...updates,
    recordSource: 'fd',
    updatedAt: new Date().toISOString(),
  };
  saveLocalFDCustomers([updatedCustomer, ...rawStored]);
  try {
    await createDocumentWithId(FD_CUSTOMERS_COLLECTION, updatedCustomer.id, updatedCustomer);
  } catch (err) {
    console.warn('Firestore FD customer persist failed:', err);
  }
  return updatedCustomer;
}

export function searchFDCustomersLocally(queryText: string, branchId?: string): FDCustomer[] {
  const list = getLocalFDCustomers();
  const q = queryText.trim().toLowerCase();
  if (!q) return [];

  return list.filter((cust) => {
    const matchesBranch = !branchId || cust.branchId === branchId;
    const matchesQuery =
      cust.primaryMobile.toLowerCase().includes(q) ||
      cust.fullName.toLowerCase().includes(q) ||
      cust.pan.toLowerCase().includes(q) ||
      cust.customerId.toLowerCase().includes(q) ||
      cust.investorId.toLowerCase().includes(q);
    return matchesBranch && matchesQuery;
  });
}
