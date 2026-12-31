// ──────────────────────────────────────────────────
// Golden Leaf Finance — Gold Loan Service
// Daily Gold Rate Master, Appraisal Engine, Vault Register & CRO 3-Field Referrals
// ──────────────────────────────────────────────────

import {
  type GoldLoanRecord,
  type GoldLoanStatus,
  type GoldRateMaster,
  type GoldRateDailyHistoryEntry,
  type CroGoldReferral,
  type GoldAppraisalItem,
  type GoldCaratPurity,
  type GoldRepaymentScheme,
  type GoldInterestPaymentRecord,
  type GoldOverdueNoticeRecord,
  type GoldPendingRedemptionRequest,
  type GoldRedemptionRecord,
} from '../types/goldLoan.types';
import { supabase, isSupabaseConfigured } from '../lib/supabase';
import { fetchLiveIndiaGoldRate } from './goldRateLiveService';
import { matchBranchId } from './creditManagerService';
import {
  isAuthorizedRateAdminRole,
  resolveGoldLoanPrecloseCharge,
} from './loanRateConfigService';
import {
  DEFAULT_INDIA_DUTY_PERCENT,
  deriveCaratRatesFrom22K,
  formatISTDisplayDateTime,
  getTodayISTDateKey,
  isValid22KRate,
  shouldAutoSyncGoldRate,
} from '../utils/goldRateCalculations';
import {
  computeGoldLoanReducingEmi,
  computeGoldLoanTotals,
  normalizeGoldLoanRecord,
} from '../utils/goldLoanCalculations';

const RATE_STORAGE_KEY = 'glf_gold_rate_master_v1';
const RATE_HISTORY_STORAGE_KEY = 'glf_gold_rate_history_v1';
const LOANS_STORAGE_KEY = 'glf_gold_loans_v1';
const REFERRALS_STORAGE_KEY = 'glf_cro_gold_referrals_v1';

export const GOLD_RATE_UPDATED_EVENT = 'glf-gold-rate-updated';
export const GOLD_LOANS_UPDATED_EVENT = 'glf-gold-loans-updated';

const GOLD_STATUS_RANK: Record<GoldLoanStatus, number> = {
  PENDING_APPRAISAL: 0,
  APPRAISED_AWAITING_VAULT: 1,
  BM_APPROVED_PENDING_ADMIN: 2,
  ADMIN_APPROVED_PENDING_BM_FINAL: 3,
  READY_FOR_DISPOSAL: 4,
  VAULT_LOCKED_PENDING_UTR: 4,
  ACTIVE_IN_VAULT: 5,
  OVERDUE_NOTICE_1: 6,
  OVERDUE_NOTICE_2: 7,
  AUCTION_INTIMATION: 8,
  RENEWED_REPLEDGED: 9,
  REDEMPTION_PENDING_ADMIN: 9,
  REDEEMED_PACKET_RELEASED: 10,
};

function pickFresherGoldLoan(localLoan: GoldLoanRecord, cloudLoan: GoldLoanRecord): GoldLoanRecord {
  const localRank = GOLD_STATUS_RANK[localLoan.status] ?? 0;
  const cloudRank = GOLD_STATUS_RANK[cloudLoan.status] ?? 0;
  if (cloudRank > localRank) return cloudLoan;
  if (localRank > cloudRank) return localLoan;
  // Equal stage: prefer cloud as authoritative shared state unless local has newer redemption/payments
  const localPayments = localLoan.interestPayments?.length || 0;
  const cloudPayments = cloudLoan.interestPayments?.length || 0;
  if (localPayments > cloudPayments) return localLoan;
  return cloudLoan;
}

export const DEFAULT_GOLD_RATE: GoldRateMaster = {
  daily22KRatePerGram: 5850,
  maxPermittedLtvPercent: 75,
  updatedAt: new Date().toLocaleDateString('en-IN') + ' 09:00 AM',
  updatedByAdminName: 'Administrator',
  autoUpdateDaily: true,
  mode: 'AUTO_LIVE',
};

export const INITIAL_CRO_REFERRALS: CroGoldReferral[] = [];

export const INITIAL_GOLD_LOANS: GoldLoanRecord[] = [];

export class GoldLoanService {
  private rateMaster: GoldRateMaster = { ...DEFAULT_GOLD_RATE };
  private rateHistory: GoldRateDailyHistoryEntry[] = [];
  private loans: GoldLoanRecord[] = [];
  private referrals: CroGoldReferral[] = [];
  private dirtyLoanIds: Set<string> = new Set();
  private realtimeSeq = 0;
  private inFlightRateSync: Promise<{
    updated: boolean;
    skippedReason?: string;
    error?: string;
    rateMaster: GoldRateMaster;
  }> | null = null;

  constructor() {
    this.loadState();
  }

  private emitRateUpdated() {
    if (typeof window === 'undefined' || typeof window.dispatchEvent !== 'function') return;
    try {
      if (typeof CustomEvent === 'function') {
        window.dispatchEvent(new CustomEvent(GOLD_RATE_UPDATED_EVENT, { detail: this.getRateMaster() }));
      } else if (typeof Event === 'function') {
        window.dispatchEvent(new Event(GOLD_RATE_UPDATED_EVENT));
      }
    } catch {
      // Ignore event dispatch errors in headless test runners
    }
  }

  private emitCollectionsUpdated() {
    if (typeof window === 'undefined' || typeof window.dispatchEvent !== 'function') return;
    try {
      if (typeof CustomEvent === 'function') {
        window.dispatchEvent(new CustomEvent('glf-collections-updated'));
      } else if (typeof Event === 'function') {
        window.dispatchEvent(new Event('glf-collections-updated'));
      }
    } catch {
      // Ignore event dispatch errors in headless test runners
    }
  }

  private emitLoansUpdated() {
    if (typeof window === 'undefined' || typeof window.dispatchEvent !== 'function') return;
    try {
      if (typeof CustomEvent === 'function') {
        window.dispatchEvent(new CustomEvent(GOLD_LOANS_UPDATED_EVENT));
      } else if (typeof Event === 'function') {
        window.dispatchEvent(new Event(GOLD_LOANS_UPDATED_EVENT));
      }
    } catch {
      // Ignore event dispatch errors in headless test runners
    }
  }

  private upsertRateHistoryEntry(master: GoldRateMaster) {
    const dateKey = master.rateDate || getTodayISTDateKey();
    const derived = deriveCaratRatesFrom22K(master.daily22KRatePerGram);
    const entry: GoldRateDailyHistoryEntry = {
      dateKey,
      rate22KPerGram: derived.rate22K,
      rate24KPerGram: master.rate24KPerGram || derived.rate24K,
      rate20KPerGram: master.rate20KPerGram || derived.rate20K,
      rate18KPerGram: master.rate18KPerGram || derived.rate18K,
      maxPermittedLtvPercent: Number(master.maxPermittedLtvPercent) || 75,
      mode: master.mode || 'AUTO_LIVE',
      sourceLabel: master.sourceLabel || (master.mode === 'MANUAL' ? 'Manual Admin Override' : 'Gobichettipalayam (Erode, TN) Live Market'),
      marketLocation: master.marketLocation,
      syncedAtIso: master.syncedAtIso || new Date().toISOString(),
      updatedBy: master.updatedByAdminName || 'System',
    };

    const next = [entry, ...this.rateHistory.filter((h) => h.dateKey !== dateKey)];
    next.sort((a, b) => b.dateKey.localeCompare(a.dateKey));
    this.rateHistory = next.slice(0, 90);
  }

  private loadState() {
    try {
      const storedRate = localStorage.getItem(RATE_STORAGE_KEY);
      if (storedRate) {
        const parsed = JSON.parse(storedRate);
        this.rateMaster = {
          ...DEFAULT_GOLD_RATE,
          ...parsed,
          autoUpdateDaily: parsed?.autoUpdateDaily !== false,
        };
      } else {
        this.rateMaster = { ...DEFAULT_GOLD_RATE };
      }

      const storedHistory = localStorage.getItem(RATE_HISTORY_STORAGE_KEY);
      if (storedHistory) {
        const parsedHistory = JSON.parse(storedHistory);
        this.rateHistory = Array.isArray(parsedHistory)
          ? parsedHistory
              .filter((h: any) => h && typeof h.dateKey === 'string' && isValid22KRate(Number(h.rate22KPerGram)))
              .sort((a: any, b: any) => b.dateKey.localeCompare(a.dateKey))
              .slice(0, 90)
          : [];
      } else {
        this.rateHistory = [];
      }

      const storedLoans = localStorage.getItem(LOANS_STORAGE_KEY);
      const rawLoans = storedLoans ? JSON.parse(storedLoans) : [];
      this.loans = Array.isArray(rawLoans)
        ? rawLoans.map((l: any) => normalizeGoldLoanRecord(l, this.rateMaster))
        : [];

      // Heal corrupt localStorage entries immediately
      if (storedLoans) {
        localStorage.setItem(LOANS_STORAGE_KEY, JSON.stringify(this.loans));
      }

      const storedRefs = localStorage.getItem(REFERRALS_STORAGE_KEY);
      this.referrals = storedRefs ? JSON.parse(storedRefs) : [];
    } catch {
      this.rateMaster = { ...DEFAULT_GOLD_RATE };
      this.rateHistory = [];
      this.loans = [];
      this.referrals = [];
    }

    if (isSupabaseConfigured() && supabase) {
      void (async () => {
        try {
          const { data: rows, error } = await supabase!
            .from('documents')
            .select('collection, data')
            .in('collection', ['gold_loans', 'gold_referrals', 'gold_rate', 'gold_rate_history'])
            .eq('is_deleted', false);
          if (!error && Array.isArray(rows)) {
            const cloudLoans = rows.filter((r: any) => r.collection === 'gold_loans').map((r: any) => r.data).filter(Boolean);
            const cloudRefs = rows.filter((r: any) => r.collection === 'gold_referrals').map((r: any) => r.data).filter(Boolean);
            const cloudRate = rows.find((r: any) => r.collection === 'gold_rate')?.data;
            const cloudHistory = rows
              .filter((r: any) => r.collection === 'gold_rate_history')
              .map((r: any) => r.data)
              .filter((h: any) => h && typeof h.dateKey === 'string' && isValid22KRate(Number(h.rate22KPerGram)));

            if (cloudLoans.length > 0) {
              void this.applyCloudLoans(cloudLoans);
            }
            if (cloudRefs.length > 0) this.referrals = cloudRefs;

            if (cloudHistory.length > 0) {
              const mergedMap = new Map<string, GoldRateDailyHistoryEntry>();
              for (const item of this.rateHistory) mergedMap.set(item.dateKey, item);
              for (const item of cloudHistory) {
                const existing = mergedMap.get(item.dateKey);
                const existingSync = Date.parse(existing?.syncedAtIso || '') || 0;
                const incomingSync = Date.parse(item?.syncedAtIso || '') || 0;
                if (!existing || incomingSync >= existingSync) {
                  mergedMap.set(item.dateKey, item);
                }
              }
              this.rateHistory = Array.from(mergedMap.values())
                .sort((a, b) => b.dateKey.localeCompare(a.dateKey))
                .slice(0, 90);
              try {
                localStorage.setItem(RATE_HISTORY_STORAGE_KEY, JSON.stringify(this.rateHistory));
              } catch {}
            }

            if (cloudRate && isValid22KRate(Number(cloudRate.daily22KRatePerGram))) {
              const localDate = this.rateMaster?.rateDate || '';
              const cloudDate = cloudRate.rateDate || '';
              const localSync = Date.parse(this.rateMaster?.syncedAtIso || '') || 0;
              const cloudSync = Date.parse(cloudRate.syncedAtIso || '') || 0;
              const cloudIsFresher =
                !localDate ||
                (cloudDate && cloudDate > localDate) ||
                (cloudDate === localDate && cloudSync >= localSync);
              if (cloudIsFresher) {
                this.rateMaster = {
                  ...DEFAULT_GOLD_RATE,
                  ...cloudRate,
                  autoUpdateDaily: cloudRate.autoUpdateDaily ?? (this.rateMaster?.autoUpdateDaily ?? true),
                };
                try {
                  localStorage.setItem(RATE_STORAGE_KEY, JSON.stringify(this.rateMaster));
                } catch {}
                this.emitRateUpdated();
              }
            }
          }
        } catch (e: unknown) {
          console.warn('[Supabase] Failed to fetch gold loans:', e);
        }
      })();
    }
  }

  private async saveRateState() {
    try {
      localStorage.setItem(RATE_STORAGE_KEY, JSON.stringify(this.rateMaster));
      localStorage.setItem(RATE_HISTORY_STORAGE_KEY, JSON.stringify(this.rateHistory));
    } catch (e) {
      console.warn('Failed to save gold rate state:', e);
    }

    if (isSupabaseConfigured() && supabase) {
      try {
        const upsertRows = [
          ...this.rateHistory.slice(0, 30).map((entry) => ({
            collection: 'gold_rate_history',
            id: entry.dateKey,
            data: entry,
            is_deleted: false,
            updated_at: new Date().toISOString(),
          })),
          {
            collection: 'gold_rate',
            id: 'master_rate',
            data: this.rateMaster,
            is_deleted: false,
            updated_at: new Date().toISOString(),
          },
        ];
        const { error } = await supabase.from('documents').upsert(upsertRows);
        if (error) {
          console.warn('[Supabase] Gold rate sync error:', error.message);
        }
      } catch (err) {
        console.warn('[Supabase] Gold rate sync error:', err);
      }
    }
  }

  private async persistSingleLoanToCloud(loan: GoldLoanRecord) {
    try {
      localStorage.setItem(LOANS_STORAGE_KEY, JSON.stringify(this.loans));
      localStorage.setItem(REFERRALS_STORAGE_KEY, JSON.stringify(this.referrals));
    } catch (e) {
      console.warn('Failed to persist gold loan locally:', e);
    }

    if (isSupabaseConfigured() && supabase) {
      try {
        const row = {
          collection: 'gold_loans',
          id: loan.id,
          data: loan,
          is_deleted: false,
          updated_at: new Date().toISOString(),
        };
        const { error } = await supabase.from('documents').upsert([row]);
        if (!error) {
          this.dirtyLoanIds.delete(loan.id);
        } else {
          console.warn('[Supabase] Gold loan record sync error:', error.message);
        }
      } catch (err) {
        console.warn('[Supabase] Gold loan record sync error:', err);
      }
    }
  }

  private async saveState() {
    try {
      localStorage.setItem(RATE_STORAGE_KEY, JSON.stringify(this.rateMaster));
      localStorage.setItem(RATE_HISTORY_STORAGE_KEY, JSON.stringify(this.rateHistory));
      localStorage.setItem(LOANS_STORAGE_KEY, JSON.stringify(this.loans));
      localStorage.setItem(REFERRALS_STORAGE_KEY, JSON.stringify(this.referrals));
    } catch (e) {
      console.warn('Failed to save gold loan state:', e);
    }

    if (isSupabaseConfigured() && supabase) {
      try {
        const upsertRows = [
          ...this.loans.map((l) => ({
            collection: 'gold_loans',
            id: l.id,
            data: l,
            is_deleted: false,
            updated_at: new Date().toISOString(),
          })),
          ...this.referrals.map((ref) => ({
            collection: 'gold_referrals',
            id: ref.id,
            data: ref,
            is_deleted: false,
            updated_at: new Date().toISOString(),
          })),
          ...this.rateHistory.slice(0, 30).map((entry) => ({
            collection: 'gold_rate_history',
            id: entry.dateKey,
            data: entry,
            is_deleted: false,
            updated_at: new Date().toISOString(),
          })),
          {
            collection: 'gold_rate',
            id: 'master_rate',
            data: this.rateMaster,
            is_deleted: false,
            updated_at: new Date().toISOString(),
          },
        ];
        const { error } = await supabase.from('documents').upsert(upsertRows);
        if (error) {
          console.warn('[Supabase] Gold loan sync error:', error.message);
        }
      } catch (err) {
        console.warn('[Supabase] Gold loan sync error:', err);
      }
    }
  }

  // ─── Daily Gold Rate Master & Carat Purity Adjustment ───
  public getRateMaster(): GoldRateMaster {
    return { ...this.rateMaster };
  }

  public getRateHistory(limit = 30): GoldRateDailyHistoryEntry[] {
    return this.rateHistory.slice(0, limit).map((e) => ({ ...e }));
  }

  public async ensureDailyGoldRateSynced(options?: {
    force?: boolean;
    nowMs?: number;
    fetcher?: typeof fetchLiveIndiaGoldRate;
  }): Promise<{
    updated: boolean;
    skippedReason?: string;
    error?: string;
    rateMaster: GoldRateMaster;
  }> {
    if (!options?.fetcher && !options?.force && this.inFlightRateSync) {
      return await this.inFlightRateSync;
    }

    const runSync = async () => {
      const nowMs = options?.nowMs ?? Date.now();
      const check = shouldAutoSyncGoldRate(this.rateMaster, nowMs);
      const needsRegionalUpgrade =
        !options?.fetcher &&
        this.rateMaster.autoUpdateDaily !== false &&
        this.rateMaster.mode !== 'MANUAL' &&
        !this.rateMaster.marketLocation;
      if (!options?.force && !check.shouldSync && !needsRegionalUpgrade) {
        return {
          updated: false,
          skippedReason: check.reason,
          rateMaster: this.getRateMaster(),
        };
      }

      try {
        const fetcher = options?.fetcher ?? fetchLiveIndiaGoldRate;
        const quote = await fetcher({
          indiaDutyPercent: this.rateMaster.indiaDutyPercent ?? DEFAULT_INDIA_DUTY_PERCENT,
          includeGst: this.rateMaster.includeGstInSpotFallback !== false,
        });

        if (!isValid22KRate(quote.rate22KPerGram)) {
          throw new Error('Fetched 22K gold rate failed realistic range validation.');
        }

        const preservedLtv = Number(this.rateMaster.maxPermittedLtvPercent) || 75;
        const preservedAuto = this.rateMaster.autoUpdateDaily !== false;
        const nowDate = new Date(nowMs);
        const rateDate = quote.rateDate || getTodayISTDateKey(nowDate);

        const nextMaster: GoldRateMaster = {
          ...this.rateMaster,
          daily22KRatePerGram: quote.rate22KPerGram,
          rate24KPerGram: quote.rate24KPerGram,
          rate20KPerGram: quote.rate20KPerGram,
          rate18KPerGram: quote.rate18KPerGram,
          maxPermittedLtvPercent: preservedLtv,
          rateDate,
          mode: 'AUTO_LIVE',
          autoUpdateDaily: preservedAuto,
          manualOverrideDate: undefined,
          sourceLabel: quote.sourceLabel,
          sourceProvider: quote.sourceProvider,
          marketLocation: quote.marketLocation || 'Gobichettipalayam, TN',
          spotXauInrPerOz: quote.spotXauInrPerOz,
          syncedAtIso: nowDate.toISOString(),
          updatedAt: formatISTDisplayDateTime(nowDate),
          updatedByAdminName: 'Live Market Auto-Sync',
        };

        this.rateMaster = nextMaster;
        this.upsertRateHistoryEntry(nextMaster);
        await this.saveRateState();
        this.emitRateUpdated();

        return {
          updated: true,
          rateMaster: this.getRateMaster(),
        };
      } catch (err: any) {
        return {
          updated: false,
          error: err?.message || 'Unable to fetch live online gold rate.',
          rateMaster: this.getRateMaster(),
        };
      }
    };

    if (!options?.fetcher) {
      const promise = runSync().finally(() => {
        if (this.inFlightRateSync === promise) {
          this.inFlightRateSync = null;
        }
      });
      this.inFlightRateSync = promise;
      return await promise;
    }

    return await runSync();
  }

  public setAutoUpdateDaily(enabled: boolean): GoldRateMaster {
    this.rateMaster = {
      ...this.rateMaster,
      autoUpdateDaily: enabled,
    };
    void this.saveRateState();
    this.emitRateUpdated();
    return this.getRateMaster();
  }

  public updateRateMaster(
    ratePerGram: number,
    maxLtvPercent: number,
    adminName: string,
    options?: { autoUpdateDaily?: boolean; nowMs?: number }
  ): GoldRateMaster {
    const nowDate = new Date(options?.nowMs ?? Date.now());
    const todayIST = getTodayISTDateKey(nowDate);
    const derived = deriveCaratRatesFrom22K(ratePerGram);

    this.rateMaster = {
      ...this.rateMaster,
      daily22KRatePerGram: derived.rate22K,
      rate24KPerGram: derived.rate24K,
      rate20KPerGram: derived.rate20K,
      rate18KPerGram: derived.rate18K,
      maxPermittedLtvPercent: maxLtvPercent,
      rateDate: todayIST,
      mode: 'MANUAL',
      manualOverrideDate: todayIST,
      autoUpdateDaily: options?.autoUpdateDaily ?? (this.rateMaster.autoUpdateDaily ?? true),
      sourceLabel: 'Manual Admin Override',
      sourceProvider: 'manual',
      syncedAtIso: nowDate.toISOString(),
      updatedAt: formatISTDisplayDateTime(nowDate),
      updatedByAdminName: adminName,
    };
    this.upsertRateHistoryEntry(this.rateMaster);
    void this.saveRateState();
    this.emitRateUpdated();
    return this.getRateMaster();
  }

  // Automatic Carat Rate Formula
  public getRateForPurity(purity: GoldCaratPurity): number {
    const rate22 = Number(this.rateMaster.daily22KRatePerGram) || 5850;
    if (purity === '24K') return this.rateMaster.rate24KPerGram || Math.round(rate22 * (24 / 22));
    if (purity === '22K') return rate22;
    if (purity === '20K') return this.rateMaster.rate20KPerGram || Math.round(rate22 * (20 / 22));
    if (purity === '18K') return this.rateMaster.rate18KPerGram || Math.round(rate22 * (18 / 22));
    return rate22;
  }

  // ─── CRO 3-Field Referral Management ───
  public getCroReferrals(): CroGoldReferral[] {
    return [...this.referrals];
  }

  public createCroReferral(data: {
    customerName: string;
    customerMobile: string;
    employeeId: string;
    branchId?: string;
    notes?: string;
  }): CroGoldReferral {
    const newRef: CroGoldReferral = {
      id: `GLF-REF-${new Date().getFullYear()}-${(this.referrals.length + 1).toString().padStart(3, '0')}`,
      customerName: data.customerName.trim(),
      customerMobile: data.customerMobile.replace(/[^0-9]/g, '').slice(-10),
      employeeId: data.employeeId.trim(),
      referredAt: new Date().toLocaleString('en-IN'),
      branchId: data.branchId || 'BR-01',
      status: 'PENDING',
      notes: data.notes,
    };
    this.referrals.unshift(newRef);
    this.saveState();
    return newRef;
  }

  public markReferralConverted(referralId: string, goldLoanId: string) {
    const idx = this.referrals.findIndex((r) => r.id === referralId);
    if (idx !== -1) {
      this.referrals[idx].status = 'CONVERTED';
      this.referrals[idx].convertedGoldLoanId = goldLoanId;
      this.saveState();
    }
  }

  // ─── Gold Loans Core Operations ───
  private reloadLoansFromStorage(): boolean {
    try {
      const raw = localStorage.getItem(LOANS_STORAGE_KEY);
      if (!raw) return false;
      const parsed = JSON.parse(raw);
      if (!Array.isArray(parsed)) return false;
      const normalized = parsed.map((l: any) => normalizeGoldLoanRecord(l, this.rateMaster));
      const localMap = new Map(this.loans.map((l) => [l.id, l]));
      let changed = false;
      for (const item of normalized) {
        const cur = localMap.get(item.id);
        if (!cur) {
          localMap.set(item.id, item);
          changed = true;
        } else {
          const picked = pickFresherGoldLoan(cur, item);
          if (picked !== cur && JSON.stringify(picked) !== JSON.stringify(cur)) {
            localMap.set(item.id, picked);
            changed = true;
          }
        }
      }
      if (changed) {
        this.loans = Array.from(localMap.values());
      }
      return changed;
    } catch {
      return false;
    }
  }

  private async applyCloudLoans(cloudLoans: any[]): Promise<void> {
    const normalizedCloudLoans = cloudLoans.map((l: any) => normalizeGoldLoanRecord(l, this.rateMaster));
    const mergedMap = new Map<string, GoldLoanRecord>();

    // Preserve any locally created/updated dirty records while merging authoritative cloud state
    for (const cloudLoan of normalizedCloudLoans) {
      mergedMap.set(cloudLoan.id, cloudLoan);
    }
    for (const localLoan of this.loans) {
      const existingCloud = mergedMap.get(localLoan.id);
      if (existingCloud) {
        mergedMap.set(localLoan.id, pickFresherGoldLoan(localLoan, existingCloud));
      } else if (this.dirtyLoanIds.has(localLoan.id)) {
        mergedMap.set(localLoan.id, localLoan);
      }
    }

    const mergedList = Array.from(mergedMap.values());
    const prevSerialized = JSON.stringify(this.loans);
    const nextSerialized = JSON.stringify(mergedList);
    this.loans = mergedList;

    if (prevSerialized !== nextSerialized) {
      try {
        localStorage.setItem(LOANS_STORAGE_KEY, nextSerialized);
      } catch {}
      this.emitLoansUpdated();
      this.emitCollectionsUpdated();
    }
  }

  public async syncFromSupabase(): Promise<GoldLoanRecord[]> {
    this.reloadLoansFromStorage();
    if (!isSupabaseConfigured() || !supabase) return this.loans;
    try {
      const { data: rows, error } = await supabase
        .from('documents')
        .select('data')
        .eq('collection', 'gold_loans')
        .eq('is_deleted', false);
      if (!error && Array.isArray(rows) && rows.length > 0) {
        const cloudLoans = rows.map((r: any) => r.data).filter(Boolean);
        await this.applyCloudLoans(cloudLoans);
      }
    } catch (e: unknown) {
      console.warn('[Supabase] Failed to sync gold loans:', e);
    }
    return this.loans;
  }

  public subscribeRealtime(onUpdate: () => void): () => void {
    const cleanups: Array<() => void> = [];

    if (typeof window !== 'undefined') {
      const handleStorage = (ev: StorageEvent) => {
        if (ev.key === LOANS_STORAGE_KEY) {
          this.reloadLoansFromStorage();
          onUpdate();
        }
      };
      const handleCustom = () => {
        this.reloadLoansFromStorage();
        onUpdate();
      };
      window.addEventListener('storage', handleStorage);
      window.addEventListener(GOLD_LOANS_UPDATED_EVENT, handleCustom);
      cleanups.push(() => {
        window.removeEventListener('storage', handleStorage);
        window.removeEventListener(GOLD_LOANS_UPDATED_EVENT, handleCustom);
      });
    }

    if (
      isSupabaseConfigured() &&
      supabase &&
      typeof (supabase as any).channel === 'function'
    ) {
      try {
        const channelName = `gold_loans:live:${Date.now()}:${++this.realtimeSeq}:${Math.random().toString(36).slice(2, 6)}`;
        const channel = supabase
          .channel(channelName)
          .on(
            'postgres_changes',
            {
              event: '*',
              schema: 'public',
              table: 'documents',
              filter: 'collection=eq.gold_loans',
            },
            (payload: any) => {
              const incoming = payload?.new?.data as GoldLoanRecord | undefined;
              if (incoming?.id) {
                const normalized = normalizeGoldLoanRecord(incoming, this.rateMaster);
                const idx = this.loans.findIndex((l) => l.id === normalized.id);
                if (idx >= 0) {
                  this.loans[idx] = pickFresherGoldLoan(this.loans[idx], normalized);
                } else {
                  this.loans.unshift(normalized);
                }
                try {
                  localStorage.setItem(LOANS_STORAGE_KEY, JSON.stringify(this.loans));
                } catch {}
                this.emitLoansUpdated();
                onUpdate();
              } else {
                void this.syncFromSupabase().then(() => onUpdate());
              }
            }
          )
          .subscribe();
        cleanups.push(() => {
          try {
            void supabase?.removeChannel(channel);
          } catch {}
        });
      } catch (err) {
        console.warn('[Supabase] Gold loan realtime subscribe warning:', err);
      }
    }

    return () => {
      cleanups.forEach((fn) => fn());
    };
  }

  public getLoans(): GoldLoanRecord[] {
    this.reloadLoansFromStorage();
    return [...this.loans];
  }

  public getLoanById(id: string): GoldLoanRecord | undefined {
    return this.loans.find((l) => l.id.toLowerCase() === id.toLowerCase());
  }

  public searchLoans(term: string, branchId?: string | null): GoldLoanRecord[] {
    const q = term.toLowerCase().trim();
    const scoped =
      !branchId || String(branchId).trim().toLowerCase() === 'all'
        ? this.getLoans()
        : this.loans.filter((l) => matchBranchId(branchId, l.branchId) || matchBranchId(branchId, l.branchName));
    if (!q) return scoped;
    return scoped.filter(
      (l) =>
        l.customerName.toLowerCase().includes(q) ||
        l.customerMobile.includes(q) ||
        l.id.toLowerCase().includes(q) ||
        l.tamperProofPacketSerialNo.toLowerCase().includes(q) ||
        (l.branchName || '').toLowerCase().includes(q) ||
        (l.branchId || '').toLowerCase().includes(q) ||
        matchBranchId(q, l.branchId) ||
        matchBranchId(q, l.branchName)
    );
  }

  public createGoldLoan(data: Partial<GoldLoanRecord>): GoldLoanRecord {
    const rawBranchId = String(data.branchId || '').trim();
    if (!rawBranchId || rawBranchId.toLowerCase() === 'all') {
      throw new Error('Valid physical operating branchId is required to create a gold loan.');
    }
    const year = new Date().getFullYear();
    const count = this.loans.length + 1;
    const newId = `GLF-GL-${year}-${count.toString().padStart(4, '0')}`;
    const pktNo = data.tamperProofPacketSerialNo || `GLF-PKT-${year}-${(count + 400).toString().padStart(4, '0')}`;

    const bothSigned =
      Boolean(data.dualCustodySignoff?.isCreditManagerAppraised) &&
      Boolean(data.dualCustodySignoff?.isBranchManagerVaultLocked);
    const initialStatus: GoldLoanStatus =
      data.status || (bothSigned ? 'BM_APPROVED_PENDING_ADMIN' : 'APPRAISED_AWAITING_VAULT');

    const newRecord: GoldLoanRecord = normalizeGoldLoanRecord(
      {
        id: newId,
        branchId: data.branchId || 'BR-01',
        branchName: data.branchName || 'Main Branch',
        status: initialStatus,
        createdAt: new Date().toLocaleString('en-IN'),
        updatedAt: new Date().toLocaleString('en-IN'),

        croReferralId: data.croReferralId,
        referringEmployeeId: data.referringEmployeeId,

        customerName: data.customerName || '',
        customerMobile: data.customerMobile || '',
        customerAddress: data.customerAddress || '',
        aadhaarNumber: data.aadhaarNumber || '',
        panNumber: data.panNumber || '',
        nomineeName: data.nomineeName || '',
        nomineeRelationship: data.nomineeRelationship || 'Spouse',
        legalOwnershipDeclared: data.legalOwnershipDeclared ?? true,

        items: data.items || [],
        totalQuantity: data.totalQuantity,
        totalGrossWeightGrams: data.totalGrossWeightGrams,
        totalStoneDeductionGrams: data.totalStoneDeductionGrams,
        totalNetWeightGrams: data.totalNetWeightGrams,
        totalAppraisedEligibleValue: data.totalAppraisedEligibleValue,

        liveOrnamentTrayPhotoUrl: data.liveOrnamentTrayPhotoUrl,
        liveCustomerCounterPhotoUrl: data.liveCustomerCounterPhotoUrl,

        maxEligibleLoanAmount: data.maxEligibleLoanAmount,
        sanctionedLoanAmount: data.sanctionedLoanAmount,
        repaymentScheme: data.repaymentScheme || 'Monthly Interest Servicing',
        tenureMonths: data.tenureMonths || 12,
        interestRateAnnual: data.interestRateAnnual || 12.0,
        monthlyInterestAmount: data.monthlyInterestAmount,
        monthlyEmiAmount: data.monthlyEmiAmount,
        totalInterestPayable: data.totalInterestPayable,
        totalRepayableAmount: data.totalRepayableAmount,
        interestCalculationMethod: data.interestCalculationMethod,
        appraiserFeeAmount: data.appraiserFeeAmount ?? 500,
        netDisbursedAmount: data.netDisbursedAmount,
        maturityDate: data.maturityDate || new Date(Date.now() + 365 * 86400000).toISOString().slice(0, 10),

        tamperProofPacketSerialNo: pktNo,
        safeVaultLocation: data.safeVaultLocation || {
          safeNumber: 'SAFE-01',
          rackCabinet: 'RACK-A',
          traySlot: 'TRAY-01',
        },

        dualCustodySignoff: data.dualCustodySignoff || {
          isCreditManagerAppraised: false,
          isBranchManagerVaultLocked: false,
        },

        interestPayments: [],
        totalInterestCollected: 0,
        overdueNotices: [],
      },
      this.rateMaster
    );

    if (data.croReferralId) {
      this.markReferralConverted(data.croReferralId, newId);
    }

    this.loans.unshift(newRecord);
    this.dirtyLoanIds.add(newRecord.id);
    void this.persistSingleLoanToCloud(newRecord);
    this.emitLoansUpdated();
    this.emitCollectionsUpdated();
    return newRecord;
  }

  // Dual-Custody Digital Vault Sign-off
  public dualCustodyVaultSign(
    loanId: string,
    role: 'credit_manager' | 'branch_manager',
    signerName: string
  ): GoldLoanRecord {
    const loan = this.getLoanById(loanId);
    if (!loan) throw new Error('Loan not found');

    const updatedSignoff = { ...loan.dualCustodySignoff };
    if (role === 'credit_manager') {
      updatedSignoff.isCreditManagerAppraised = true;
      updatedSignoff.creditManagerName = signerName;
      updatedSignoff.creditManagerSignedAt = new Date().toLocaleString('en-IN');
    } else {
      updatedSignoff.isBranchManagerVaultLocked = true;
      updatedSignoff.branchManagerName = signerName;
      updatedSignoff.branchManagerSignedAt = new Date().toLocaleString('en-IN');
    }

    const bothSigned = updatedSignoff.isCreditManagerAppraised && updatedSignoff.isBranchManagerVaultLocked;
    const newStatus: GoldLoanStatus =
      bothSigned && loan.status === 'APPRAISED_AWAITING_VAULT'
        ? 'BM_APPROVED_PENDING_ADMIN'
        : loan.status;

    return this.updateLoan(loanId, {
      dualCustodySignoff: updatedSignoff,
      status: newStatus,
    });
  }

  // Branch Manager First-Level Verification (after CM / Appraiser completes appraisal) -> forwards to Admin
  public approveByBranchManager(
    loanId: string,
    bmName: string,
    actorBranchId?: string | null
  ): GoldLoanRecord {
    const loan = this.getLoanById(loanId);
    if (!loan) throw new Error('Loan not found');
    if (loan.status !== 'APPRAISED_AWAITING_VAULT') {
      throw new Error('Only applications awaiting Branch Manager verification can be verified at this stage.');
    }
    if (actorBranchId && actorBranchId !== 'all' && !matchBranchId(actorBranchId, loan.branchId)) {
      throw new Error('Branch mismatch: only the Branch Manager assigned to this loan branch can verify it.');
    }

    const now = new Date().toLocaleString('en-IN');
    return this.updateLoan(loanId, {
      dualCustodySignoff: {
        ...loan.dualCustodySignoff,
        isCreditManagerAppraised: true,
        creditManagerName: loan.dualCustodySignoff?.creditManagerName || 'Appraiser / Credit Manager',
        creditManagerSignedAt: loan.dualCustodySignoff?.creditManagerSignedAt || now,
        isBranchManagerVaultLocked: true,
        branchManagerName: bmName,
        branchManagerSignedAt: now,
        branchManagerBranchId: loan.branchId,
      },
      status: 'BM_APPROVED_PENDING_ADMIN',
      updatedAt: now,
    });
  }

  // Admin Verification & Approval -> returns application back to the same Branch Manager for Final Approval
  public approveByAdminFinal(loanId: string, adminName: string): GoldLoanRecord {
    const loan = this.getLoanById(loanId);
    if (!loan) throw new Error('Loan not found');
    if (loan.status !== 'BM_APPROVED_PENDING_ADMIN') {
      throw new Error('Loan must complete Branch Manager verification before Admin approval.');
    }

    const now = new Date().toLocaleString('en-IN');
    return this.updateLoan(loanId, {
      status: 'ADMIN_APPROVED_PENDING_BM_FINAL',
      adminApprovedByName: adminName,
      adminApprovedAt: now,
      updatedAt: now,
    });
  }

  // Same Branch Manager Final Approval (after Admin Verification & Approval) -> proceeds to Distribution
  public approveByBranchManagerFinal(
    loanId: string,
    bmName: string,
    actorBranchId?: string | null
  ): GoldLoanRecord {
    const loan = this.getLoanById(loanId);
    if (!loan) throw new Error('Loan not found');
    if (loan.status !== 'ADMIN_APPROVED_PENDING_BM_FINAL') {
      throw new Error('Final Approval can only be performed by the Branch Manager after Admin approval.');
    }
    const targetBranch = loan.dualCustodySignoff?.branchManagerBranchId || loan.branchId;
    if (actorBranchId && actorBranchId !== 'all' && !matchBranchId(actorBranchId, targetBranch)) {
      throw new Error('Branch mismatch: application must be final-approved by the same branch Manager who verified it.');
    }

    const now = new Date().toLocaleString('en-IN');
    return this.updateLoan(loanId, {
      status: 'READY_FOR_DISPOSAL',
      bmFinalApprovedByName: bmName,
      bmFinalApprovedAt: now,
      updatedAt: now,
    });
  }

  // Gold Loan Distribution / Disbursement Release after Branch Manager Final Approval
  public disburseGoldLoan(
    loanId: string,
    utr: string,
    actorName: string,
    actorBranchId?: string | null
  ): GoldLoanRecord {
    const loan = this.getLoanById(loanId);
    if (!loan) throw new Error('Loan not found');
    if (loan.status !== 'READY_FOR_DISPOSAL' && loan.status !== 'VAULT_LOCKED_PENDING_UTR') {
      throw new Error('Gold loan cannot be distributed before Branch Manager Final Approval.');
    }
    if (actorBranchId && actorBranchId !== 'all' && !matchBranchId(actorBranchId, loan.branchId)) {
      throw new Error('Branch mismatch: only the assigned Branch Manager can distribute this Gold Loan.');
    }

    return this.updateLoan(loanId, {
      status: 'ACTIVE_IN_VAULT',
      adminUtrReference: utr,
      disbursedAt: new Date().toLocaleString('en-IN'),
      disbursedByAdminName: actorName,
    });
  }

  // Update or Fix Sanction Amount
  public updateLoanSanctionAmount(loanId: string, sanctionedAmount: number): GoldLoanRecord {
    const loan = this.getLoanById(loanId);
    if (!loan) throw new Error('Gold loan not found');

    const cleanAmount = Math.max(0, Number(sanctionedAmount) || 0);
    const rate = Number(loan.interestRateAnnual || 12);
    const tenure = Math.max(1, Number(loan.tenureMonths) || 12);
    const isReducingEmi = loan.repaymentScheme === 'Monthly EMI';
    const emiSummary = isReducingEmi ? computeGoldLoanReducingEmi(cleanAmount, rate, tenure) : null;
    const monthlyInt = emiSummary
      ? Math.round(emiSummary.firstMonthInterest)
      : Math.round((cleanAmount * (rate / 100)) / 12);
    const netDisb = Math.max(0, cleanAmount - (Number(loan.appraiserFeeAmount) || 500));

    return this.updateLoan(loanId, {
      sanctionedLoanAmount: cleanAmount,
      monthlyInterestAmount: monthlyInt,
      monthlyEmiAmount: emiSummary ? emiSummary.monthlyEmi : undefined,
      totalInterestPayable: emiSummary ? emiSummary.totalInterest : undefined,
      totalRepayableAmount: emiSummary ? emiSummary.totalRepayable : undefined,
      interestCalculationMethod: isReducingEmi ? 'REDUCING_BALANCE' : 'INTEREST_ONLY',
      netDisbursedAmount: netDisb,
      updatedAt: new Date().toLocaleString('en-IN'),
    });
  }

  // Record Monthly Interest Payment
  public recordInterestPayment(
    loanId: string,
    amount: number,
    month: string,
    mode: 'CASH' | 'UPI' | 'BANK_TRANSFER',
    collectedBy: string
  ): GoldLoanRecord {
    const loan = this.getLoanById(loanId);
    if (!loan) throw new Error('Loan not found');

    const receipt: GoldInterestPaymentRecord = {
      id: `INT-${Date.now()}`,
      receiptNo: `GLF-GL-REC-${Date.now().toString().slice(-6)}`,
      paymentDate: new Date().toLocaleString('en-IN'),
      periodCoveredMonth: month,
      interestAmountPaid: amount,
      collectedBy,
      paymentMode: mode,
    };

    const updated = this.updateLoan(loanId, {
      interestPayments: [receipt, ...loan.interestPayments],
      totalInterestCollected: loan.totalInterestCollected + amount,
    });
    this.emitCollectionsUpdated();
    return updated;
  }

  // Overdue Notices Generation
  public generateOverdueNotice(
    loanId: string,
    stage: 'NOTICE_1' | 'NOTICE_2' | 'AUCTION_INTIMATION',
    demandedAmount: number
  ): GoldLoanRecord {
    const loan = this.getLoanById(loanId);
    if (!loan) throw new Error('Loan not found');

    const notice: GoldOverdueNoticeRecord = {
      stage,
      generatedDate: new Date().toLocaleDateString('en-IN'),
      dispatchMode: 'SMS',
      daysOverdue: 15,
      demandedAmount,
      auctionScheduledDate: stage === 'AUCTION_INTIMATION' ? '2026-05-15' : undefined,
    };

    let nextStatus: GoldLoanStatus = 'OVERDUE_NOTICE_1';
    if (stage === 'NOTICE_2') nextStatus = 'OVERDUE_NOTICE_2';
    if (stage === 'AUCTION_INTIMATION') nextStatus = 'AUCTION_INTIMATION';

    return this.updateLoan(loanId, {
      status: nextStatus,
      overdueNotices: [notice, ...loan.overdueNotices],
    });
  }

  // Shared settlement & pre-closure computation for BM closure requests and Admin final release
  private computeRedemptionBreakdown(
    loan: GoldLoanRecord,
    data: {
      principalPaid: number;
      accruedInterestPaid: number;
      closureType?: 'MATURITY_CLOSE' | 'PRECLOSE';
      preclosureChargeMode?: 'PERCENTAGE' | 'FLAT' | 'WAIVED';
      preclosureChargePercent?: number;
      preclosureChargeAmount?: number;
      preclosureWaiverReason?: string;
      actorRole?: string;
    }
  ) {
    const closureType = data.closureType || 'MATURITY_CLOSE';
    const resolvedPreclose = resolveGoldLoanPrecloseCharge({
      loan,
      principal: data.principalPaid,
    });
    const canOverride =
      isAuthorizedRateAdminRole(data.actorRole) &&
      (data.preclosureChargeMode !== undefined ||
        data.preclosureChargeAmount !== undefined ||
        data.preclosureChargePercent !== undefined);

    const preclosureChargeMode =
      closureType === 'PRECLOSE'
        ? canOverride
          ? data.preclosureChargeMode || resolvedPreclose.mode
          : resolvedPreclose.mode
        : undefined;
    const preclosureChargePercent =
      closureType === 'PRECLOSE'
        ? canOverride
          ? data.preclosureChargeMode === 'WAIVED'
            ? 0
            : data.preclosureChargePercent ?? resolvedPreclose.chargePercent
          : resolvedPreclose.chargePercent
        : 0;
    const preclosureChargeAmount =
      closureType === 'PRECLOSE'
        ? canOverride
          ? data.preclosureChargeMode === 'WAIVED'
            ? 0
            : Math.max(0, Math.round(data.preclosureChargeAmount ?? resolvedPreclose.chargeAmount))
          : resolvedPreclose.chargeAmount
        : 0;
    const preclosureWaiverReason =
      closureType === 'PRECLOSE'
        ? canOverride
          ? data.preclosureWaiverReason || resolvedPreclose.waiverReason
          : resolvedPreclose.waiverReason
        : undefined;

    const totalSettledAmount =
      data.principalPaid + data.accruedInterestPaid + preclosureChargeAmount;

    return {
      closureType,
      preclosureChargeMode,
      preclosureChargePercent,
      preclosureChargeAmount,
      preclosureWaiverReason,
      totalSettledAmount,
    };
  }

  // Step 1 (Branch Manager): Submit gold loan closure request to Admin for approval (cannot close directly)
  public requestRedemptionClosureApproval(
    loanId: string,
    data: {
      principalPaid: number;
      accruedInterestPaid: number;
      closureType?: 'MATURITY_CLOSE' | 'PRECLOSE';
      preclosureChargeMode?: 'PERCENTAGE' | 'FLAT' | 'WAIVED';
      preclosureChargePercent?: number;
      preclosureChargeAmount?: number;
      preclosureWaiverReason?: string;
      actorRole?: string;
      branchManagerName: string;
      borrowerSignatureName: string;
    }
  ): GoldLoanRecord {
    const loan = this.getLoanById(loanId);
    if (!loan) throw new Error('Loan not found');
    if (loan.status === 'REDEEMED_PACKET_RELEASED') {
      throw new Error('This Gold Loan is already closed and released.');
    }

    const breakdown = this.computeRedemptionBreakdown(loan, data);
    const pendingRedemption: GoldPendingRedemptionRequest = {
      requestedAt: new Date().toLocaleString('en-IN'),
      requestedByName: data.branchManagerName || 'Branch Manager',
      requestedByRole: data.actorRole || 'branch_manager',
      branchId: loan.branchId,
      principalPaid: data.principalPaid,
      accruedInterestPaid: data.accruedInterestPaid,
      closureType: breakdown.closureType,
      preclosureChargeMode: breakdown.preclosureChargeMode,
      preclosureChargePercent: breakdown.preclosureChargePercent,
      preclosureChargeAmount: breakdown.preclosureChargeAmount,
      preclosureWaiverReason: breakdown.preclosureWaiverReason,
      totalSettledAmount: breakdown.totalSettledAmount,
      borrowerSignatureName: data.borrowerSignatureName,
      isOriginalPawnTicketSurrendered: true,
      isOrnamentTrayMatched: true,
    };

    const updated = this.updateLoan(loanId, {
      status: 'REDEMPTION_PENDING_ADMIN',
      pendingRedemption,
    });
    this.emitCollectionsUpdated();
    return updated;
  }

  // Step 2 (Admin Only): Approve BM closure request and finalize Gold Loan close + ornament release
  // Supports optional Admin pre-close charge reduction ("less") or full waiver overrides.
  public approveAndCloseRedemption(
    loanId: string,
    adminName: string,
    actorRole?: string,
    adminOverrides?: {
      closureType?: 'MATURITY_CLOSE' | 'PRECLOSE';
      preclosureChargeMode?: 'PERCENTAGE' | 'FLAT' | 'WAIVED';
      preclosureChargePercent?: number;
      preclosureChargeAmount?: number;
      preclosureWaiverReason?: string;
      accruedInterestPaid?: number;
    }
  ): GoldLoanRecord {
    if (!isAuthorizedRateAdminRole(actorRole)) {
      throw new Error('Only Admin can approve and finalize Gold Loan closure.');
    }
    const loan = this.getLoanById(loanId);
    if (!loan) throw new Error('Loan not found');
    if (loan.status !== 'REDEMPTION_PENDING_ADMIN' || !loan.pendingRedemption) {
      throw new Error('Gold Loan is not awaiting Admin closure approval.');
    }

    const req = loan.pendingRedemption;
    const hasAdminOverride = Boolean(
      adminOverrides &&
        (adminOverrides.closureType !== undefined ||
          adminOverrides.preclosureChargeMode !== undefined ||
          adminOverrides.preclosureChargeAmount !== undefined ||
          adminOverrides.preclosureChargePercent !== undefined ||
          adminOverrides.preclosureWaiverReason !== undefined ||
          adminOverrides.accruedInterestPaid !== undefined)
    );
    const effectiveInterestPaid =
      adminOverrides?.accruedInterestPaid !== undefined
        ? Math.max(0, Math.round(adminOverrides.accruedInterestPaid))
        : req.accruedInterestPaid;

    const finalBreakdown = hasAdminOverride
      ? this.computeRedemptionBreakdown(loan, {
          principalPaid: req.principalPaid,
          accruedInterestPaid: effectiveInterestPaid,
          closureType: adminOverrides?.closureType ?? req.closureType,
          preclosureChargeMode: adminOverrides?.preclosureChargeMode ?? req.preclosureChargeMode,
          preclosureChargePercent: adminOverrides?.preclosureChargePercent ?? req.preclosureChargePercent,
          preclosureChargeAmount: adminOverrides?.preclosureChargeAmount ?? req.preclosureChargeAmount,
          preclosureWaiverReason: adminOverrides?.preclosureWaiverReason ?? req.preclosureWaiverReason,
          actorRole,
        })
      : {
          closureType: req.closureType,
          preclosureChargeMode: req.preclosureChargeMode,
          preclosureChargePercent: req.preclosureChargePercent,
          preclosureChargeAmount: req.preclosureChargeAmount,
          preclosureWaiverReason: req.preclosureWaiverReason,
          totalSettledAmount: req.totalSettledAmount,
        };

    const redemption: GoldRedemptionRecord = {
      redemptionDate: new Date().toLocaleString('en-IN'),
      closureType: finalBreakdown.closureType,
      preclosureChargeMode: finalBreakdown.preclosureChargeMode,
      preclosureChargePercent: finalBreakdown.preclosureChargePercent,
      preclosureChargeAmount: finalBreakdown.preclosureChargeAmount,
      preclosureWaiverReason: finalBreakdown.preclosureWaiverReason,
      totalPrincipalPaid: req.principalPaid,
      exactDayAccruedInterestPaid: effectiveInterestPaid,
      totalSettledAmount: finalBreakdown.totalSettledAmount,
      receiptNo: `GLF-REDM-${Date.now().toString().slice(-6)}`,
      isOriginalPawnTicketSurrendered: req.isOriginalPawnTicketSurrendered,
      isOrnamentTrayMatched: req.isOrnamentTrayMatched,
      tamperProofPacketSerialVerified: loan.tamperProofPacketSerialNo,
      releasedByBranchManager: adminName || 'Admin',
      releasedByRole: 'admin',
      borrowerAcknowledgedSignature: req.borrowerSignatureName,
      nocCertificateNo: `GLF-NOC-GL-${Date.now().toString().slice(-6)}`,
    };

    const updated = this.updateLoan(loanId, {
      status: 'REDEEMED_PACKET_RELEASED',
      redemption,
      pendingRedemption: undefined,
    });
    this.emitCollectionsUpdated();
    return updated;
  }

  // Optional (Admin Only): Return a closure request back to Active Vault
  public rejectRedemptionClosureRequest(
    loanId: string,
    actorRole?: string
  ): GoldLoanRecord {
    if (!isAuthorizedRateAdminRole(actorRole)) {
      throw new Error('Only Admin can return a Gold Loan closure request.');
    }
    const loan = this.getLoanById(loanId);
    if (!loan) throw new Error('Loan not found');
    if (loan.status !== 'REDEMPTION_PENDING_ADMIN') {
      return loan;
    }
    const updated = this.updateLoan(loanId, {
      status: 'ACTIVE_IN_VAULT',
      pendingRedemption: undefined,
    });
    this.emitCollectionsUpdated();
    return updated;
  }

  // Redemption & Safe Vault Release (Strictly requires Admin; non-Admin submits for Admin approval)
  public redeemAndReleasePacket(
    loanId: string,
    data: {
      principalPaid: number;
      accruedInterestPaid: number;
      closureType?: 'MATURITY_CLOSE' | 'PRECLOSE';
      preclosureChargeMode?: 'PERCENTAGE' | 'FLAT' | 'WAIVED';
      preclosureChargePercent?: number;
      preclosureChargeAmount?: number;
      preclosureWaiverReason?: string;
      actorRole?: string;
      branchManagerName: string;
      borrowerSignatureName: string;
    }
  ): GoldLoanRecord {
    if (!isAuthorizedRateAdminRole(data.actorRole)) {
      return this.requestRedemptionClosureApproval(loanId, data);
    }

    const loan = this.getLoanById(loanId);
    if (!loan) throw new Error('Loan not found');

    const breakdown = this.computeRedemptionBreakdown(loan, data);
    const redemption: GoldRedemptionRecord = {
      redemptionDate: new Date().toLocaleString('en-IN'),
      closureType: breakdown.closureType,
      preclosureChargeMode: breakdown.preclosureChargeMode,
      preclosureChargePercent: breakdown.preclosureChargePercent,
      preclosureChargeAmount: breakdown.preclosureChargeAmount,
      preclosureWaiverReason: breakdown.preclosureWaiverReason,
      totalPrincipalPaid: data.principalPaid,
      exactDayAccruedInterestPaid: data.accruedInterestPaid,
      totalSettledAmount: breakdown.totalSettledAmount,
      receiptNo: `GLF-REDM-${Date.now().toString().slice(-6)}`,
      isOriginalPawnTicketSurrendered: true,
      isOrnamentTrayMatched: true,
      tamperProofPacketSerialVerified: loan.tamperProofPacketSerialNo,
      releasedByBranchManager: data.branchManagerName || 'Admin',
      releasedByRole: 'admin',
      borrowerAcknowledgedSignature: data.borrowerSignatureName,
      nocCertificateNo: `GLF-NOC-GL-${Date.now().toString().slice(-6)}`,
    };

    const updated = this.updateLoan(loanId, {
      status: 'REDEEMED_PACKET_RELEASED',
      redemption,
      pendingRedemption: undefined,
    });
    this.emitCollectionsUpdated();
    return updated;
  }

  private updateLoan(id: string, updates: Partial<GoldLoanRecord>): GoldLoanRecord {
    const idx = this.loans.findIndex((l) => l.id === id);
    if (idx === -1) throw new Error('Gold Loan not found');
    this.loans[idx] = {
      ...this.loans[idx],
      ...updates,
      updatedAt: new Date().toLocaleString('en-IN'),
    };
    const updated = this.loans[idx];
    this.dirtyLoanIds.add(updated.id);
    void this.persistSingleLoanToCloud(updated);
    this.emitLoansUpdated();
    this.emitCollectionsUpdated();
    return updated;
  }

  // Vault Audit KPI stats across all branches
  public getVaultStats() {
    const active = this.loans.filter((l) => l.status === 'ACTIVE_IN_VAULT' || l.status.startsWith('OVERDUE'));
    let totalGrossWeight = 0;
    let totalNetWeight = 0;
    let totalDisbursedCorpus = 0;
    let totalPacketsInSafe = active.length;

    active.forEach((l) => {
      const totals = computeGoldLoanTotals(l, this.rateMaster.daily22KRatePerGram);
      totalGrossWeight += totals.totalGrossWeightGrams;
      totalNetWeight += totals.totalNetWeightGrams;
      totalDisbursedCorpus += Number(l.sanctionedLoanAmount) || 0;
    });

    return {
      totalPacketsInSafe,
      totalGrossWeight: Math.round(totalGrossWeight * 1000) / 1000,
      totalNetWeight: Math.round(totalNetWeight * 1000) / 1000,
      totalDisbursedCorpus,
    };
  }
}

export const goldLoanService = new GoldLoanService();
