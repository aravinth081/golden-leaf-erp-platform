// ──────────────────────────────────────────────────
// Golden Leaf Finance — Investor Service & Data Layer
// Master Investor Directory (Admin Exclusive Access)
// Strictly isolated from Fixed Deposit (FD) records
// ──────────────────────────────────────────────────

import type { Investor, InvestorFormData } from '../types/investor.types';
import { calculateAge, generateInvestorId, isSeniorCitizen } from '../utils/fdCalculations';
import {
  createDocumentWithId,
  updateDocument,
  queryDocuments,
} from './firestore';
import { supabase, isSupabaseConfigured } from '../lib/supabase';

const COLLECTION = 'investors';
const STORAGE_KEY = 'glf_investors_cache_v1';

/**
 * Guard: exclude any FD-originated customer records from the Investor Master Directory
 */
export function isPureInvestorRecord(inv: Investor | null | undefined): boolean {
  if (!inv) return false;
  if (inv.recordSource === 'fd') return false;
  if (String(inv.id || '').startsWith('cust_')) return false;
  if (String(inv.investorId || '').trim().toUpperCase().startsWith('GLF-CUST-')) return false;
  return true;
}

/**
 * Compute metrics strictly from the Investor's own capital contribution fields (never from FDs)
 */
export function normalizeInvestorMetrics(inv: Investor): Investor {
  const principal = Number(inv.investmentAmount) || Number(inv.totalPrincipal) || 0;
  const rate =
    Number(inv.interestRate) > 0
      ? Number(inv.interestRate)
      : inv.category === 'Senior Citizen'
        ? 10.0
        : 12.0;
  const payoutFrequency = inv.payoutFrequency || 'Monthly';
  const monthly =
    payoutFrequency === 'Cumulative'
      ? 0
      : Number(inv.monthlyInterest) > 0
        ? Number(inv.monthlyInterest)
        : principal > 0
          ? Math.round((principal * (rate / 100)) / 12)
          : 0;

  return {
    ...inv,
    recordSource: 'investor',
    activeFDsCount: 0,
    totalPrincipal: principal,
    investmentAmount: principal,
    monthlyInterest: monthly,
    interestRate: rate,
  };
}

export function getLocalInvestors(): Investor[] {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) {
      return [];
    }
    const list: Investor[] = JSON.parse(raw);
    return list.filter(isPureInvestorRecord).map(normalizeInvestorMetrics);
  } catch {
    return [];
  }
}

export function saveLocalInvestors(list: Investor[]): void {
  const pureList = list.filter(isPureInvestorRecord).map(normalizeInvestorMetrics);
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(pureList));
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent('glf_investor_updated', { detail: pureList }));
    }
  } catch (e) {
    console.warn('LocalStorage save failed', e);
  }

  // Persistent Cloud Sync to Supabase
  if (isSupabaseConfigured() && supabase && pureList.length > 0) {
    const upsertRows = pureList.map((inv) => ({
      collection: COLLECTION,
      id: inv.id,
      data: inv,
      is_deleted: false,
      updated_at: new Date().toISOString(),
    }));
    supabase.from('documents').upsert(upsertRows).then(({ error }) => {
      if (error) console.warn('[Supabase] Investor sync error:', error);
    }, (e: unknown) => console.warn('[Supabase] Investor sync failed:', e));
  }
}

/**
 * Quiet local cache write used by READ paths.
 * Must never dispatch events or write to the cloud.
 */
function cacheLocalInvestors(list: Investor[]): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(list));
  } catch (e) {
    console.warn('LocalStorage cache write failed', e);
  }
}

/**
 * Get all pure Investor records with optional branch scoping (never merges FDs)
 */
export async function getInvestors(branchId?: string): Promise<Investor[]> {
  let list: Investor[] = [];
  try {
    const filters = branchId ? [{ field: 'branchId', operator: '==' as const, value: branchId }] : undefined;
    const remote = await queryDocuments<Investor>(COLLECTION, { filters });
    if (remote && remote.length > 0) {
      list = remote;
    }
  } catch (err) {
    console.info('Using local cache for investors', err);
  }

  if (list.length === 0) {
    list = getLocalInvestors();
  }

  const normalized = list.filter(isPureInvestorRecord).map(normalizeInvestorMetrics);

  if (!branchId) {
    cacheLocalInvestors(normalized);
  }

  if (branchId) {
    return normalized.filter((i) => i.branchId === branchId);
  }
  return normalized;
}

/**
 * Get single investor by ID or InvestorID code
 */
export async function getInvestorById(idOrCode: string): Promise<Investor | null> {
  const all = await getInvestors();
  return all.find((i) => i.id === idOrCode || i.investorId === idOrCode) || null;
}

/**
 * Register a new Investor (stored strictly in Investor collection only)
 */
export async function createInvestor(
  data: InvestorFormData,
  companyId: string = 'company_main',
  _registeredBy: string = 'admin'
): Promise<Investor> {
  const current = getLocalInvestors();
  const maxSeq = current.reduce((max, item) => {
    const match = String(item.investorId || '').match(/GLF-INV-(\d+)/i);
    const num = match ? parseInt(match[1], 10) : 0;
    return num > max ? num : max;
  }, current.length);
  const nextSeq = maxSeq + 1;
  const investorId = generateInvestorId(nextSeq);
  const age = calculateAge(data.dob);

  const principal = Number(data.investmentAmount) || 0;
  const isSenior = isSeniorCitizen(data.dob);
  const interestRate = Number(data.interestRate) > 0 ? Number(data.interestRate) : (isSenior ? 10.0 : 12.0);
  const tenureMonths = Number(data.tenureMonths) || 12;
  const tenureYears = Number(data.tenureYears) || Math.max(1, Math.round(tenureMonths / 12));
  const payoutFrequency = data.payoutFrequency || 'Monthly';
  const investmentDate = data.investmentDate || new Date().toISOString().slice(0, 10);

  const calcMaturityDate = () => {
    if (data.maturityDate) return data.maturityDate;
    const d = new Date(investmentDate);
    d.setMonth(d.getMonth() + tenureMonths);
    return d.toISOString().slice(0, 10);
  };
  const maturityDate = calcMaturityDate();

  const monthlyInterest =
    payoutFrequency === 'Cumulative' || principal <= 0
      ? 0
      : Math.round((principal * (interestRate / 100)) / 12);
  const totalInterestPayable =
    data.totalInterestPayable ?? Math.round(principal * (interestRate / 100) * (tenureMonths / 12));
  const maturityAmount = data.maturityAmount ?? (principal + totalInterestPayable);
  const bondNumber = `GLF/INV-BOND/${new Date().getFullYear()}/${String(nextSeq).padStart(4, '0')}`;

  const newInvestor: Investor = {
    id: `inv_${Date.now()}`,
    investorId,
    companyId,
    branchId: data.branchId || 'CORPORATE',
    branchName: data.branchName || 'Golden Leaf Finance (Company-Wide)',
    category: data.category,
    fullName: data.fullName.trim(),
    fatherSpouseName: data.fatherSpouseName.trim(),
    dob: data.dob,
    age,
    gender: data.gender,
    primaryMobile: data.primaryMobile.trim(),
    secondaryMobile: data.secondaryMobile?.trim() || '',
    email: data.email?.trim() || '',
    address: {
      doorNo: data.doorNo.trim(),
      street: data.street.trim(),
      town: data.town.trim(),
      district: data.district.trim(),
      state: data.state.trim(),
      pinCode: data.pinCode.trim(),
    },
    pan: data.pan.trim().toUpperCase(),
    aadhaar: data.aadhaar.trim(),
    taxDeclaration: data.taxDeclaration,
    kycStatus: data.pan && data.aadhaar ? 'Verified' : 'Pending',
    documents: data.documents || {},
    bankAccount: {
      holderName: data.bankHolderName.trim(),
      bankName: data.bankName.trim(),
      branchName: data.bankBranch.trim(),
      accountNumber: data.accountNumber.trim(),
      ifsc: data.ifsc.trim().toUpperCase(),
      accountType: data.accountType,
      payoutMode: data.payoutMode,
    },
    activeFDsCount: 0,
    totalPrincipal: principal,
    investmentAmount: principal,
    interestRate,
    tenureYears,
    tenureMonths,
    payoutFrequency,
    investmentDate,
    maturityDate,
    totalInterestPayable,
    maturityAmount,
    bondNumber,
    monthlyInterest,
    recordSource: 'investor',
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  };

  try {
    await createDocumentWithId(COLLECTION, newInvestor.id, newInvestor);
  } catch (err) {
    console.warn('Firestore write failed, saved locally:', err);
  }

  const updated = [newInvestor, ...current];
  saveLocalInvestors(updated);
  return newInvestor;
}

/**
 * Update existing investor
 */
export async function updateInvestor(
  id: string,
  updates: Partial<Investor>
): Promise<Investor> {
  const current = getLocalInvestors();
  const index = current.findIndex((i) => i.id === id);
  if (index === -1) throw new Error('Investor not found');

  const updatedInvestor = normalizeInvestorMetrics({
    ...current[index],
    ...updates,
    recordSource: 'investor',
    updatedAt: new Date().toISOString(),
  });

  current[index] = updatedInvestor;
  saveLocalInvestors(current);

  try {
    await updateDocument(COLLECTION, id, { ...updates, recordSource: 'investor' });
  } catch (err) {
    console.warn('Firestore update failed:', err);
  }

  return updatedInvestor;
}

/**
 * Instant Search Engine strictly within Investor Master Directory
 */
export function searchInvestorsLocally(queryText: string, branchId?: string): Investor[] {
  const list = getLocalInvestors();
  const q = queryText.trim().toLowerCase();
  if (!q) return [];

  return list.filter((inv) => {
    const matchesBranch = !branchId || inv.branchId === branchId;
    const matchesQuery =
      inv.primaryMobile.includes(q) ||
      inv.fullName.toLowerCase().includes(q) ||
      inv.pan.toLowerCase().includes(q) ||
      inv.investorId.toLowerCase().includes(q);
    return matchesBranch && matchesQuery;
  });
}

/**
 * Aggregate KPI stats strictly for the Investor module (never merges FD values)
 */
export function getInvestorMetrics(branchId?: string) {
  const all = getLocalInvestors();
  const filtered = branchId ? all.filter((i) => i.branchId === branchId) : all;

  return {
    totalInvestors: filtered.length,
    totalPrincipal: filtered.reduce((sum, i) => sum + (Number(i.investmentAmount) || Number(i.totalPrincipal) || 0), 0),
    totalMonthlyInterest: filtered.reduce((sum, i) => sum + (Number(i.monthlyInterest) || 0), 0),
    totalActiveFDs: 0,
    seniorCitizens: filtered.filter((i) => i.category === 'Senior Citizen' || i.age >= 60).length,
    verifiedKYC: filtered.filter((i) => i.kycStatus === 'Verified').length,
    pendingKYC: filtered.filter((i) => i.kycStatus === 'Pending').length,
  };
}
