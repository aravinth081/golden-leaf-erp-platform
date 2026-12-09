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
  type GoldRedemptionRecord,
} from '../types/goldLoan.types';
import { supabase, isSupabaseConfigured } from '../lib/supabase';
import { fetchLiveIndiaGoldRate } from './goldRateLiveService';
import {
  DEFAULT_INDIA_DUTY_PERCENT,
  deriveCaratRatesFrom22K,
  formatISTDisplayDateTime,
  getTodayISTDateKey,
  isValid22KRate,
  shouldAutoSyncGoldRate,
} from '../utils/goldRateCalculations';

const RATE_STORAGE_KEY = 'glf_gold_rate_master_v1';
const RATE_HISTORY_STORAGE_KEY = 'glf_gold_rate_history_v1';
const LOANS_STORAGE_KEY = 'glf_gold_loans_v1';
const REFERRALS_STORAGE_KEY = 'glf_cro_gold_referrals_v1';

export const GOLD_RATE_UPDATED_EVENT = 'glf-gold-rate-updated';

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
      sourceLabel: master.sourceLabel || (master.mode === 'MANUAL' ? 'Manual Admin Override' : 'Live Market Auto-Sync'),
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
        ? rawLoans.map((l: any) => {
            const bothSigned =
              Boolean(l.dualCustodySignoff?.isCreditManagerAppraised) &&
              Boolean(l.dualCustodySignoff?.isBranchManagerVaultLocked);
            const status = (l.status === 'APPRAISED_AWAITING_VAULT' && bothSigned)
              ? 'VAULT_LOCKED_PENDING_UTR'
              : l.status;

            const rate22 = Number(this.rateMaster?.daily22KRatePerGram) || 5850;
            const items = Array.isArray(l.items)
              ? l.items.map((i: any) => {
                  const gross = Number(i.grossWeightGrams) || 0;
                  const stone = Number(i.stoneDeductionGrams) || 0;
                  const net = Number(i.netWeightGrams) || Math.max(0, Math.round((gross - stone) * 1000) / 1000);
                  const purity = i.caratPurity || '22K';
                  const ratePerG = Number(i.ratePerGram) || (purity === '24K' ? Math.round(rate22 * (24 / 22)) : purity === '20K' ? Math.round(rate22 * (20 / 22)) : purity === '18K' ? Math.round(rate22 * (18 / 22)) : rate22);
                  const mVal = Number(i.eligibleMarketValue) || Math.round(net * ratePerG);
                  return {
                    ...i,
                    quantity: Number(i.quantity) || 1,
                    grossWeightGrams: gross,
                    stoneDeductionGrams: stone,
                    netWeightGrams: net,
                    caratPurity: purity,
                    ratePerGram: ratePerG,
                    eligibleMarketValue: mVal,
                  };
                })
              : [];

            const totalQty = Number(l.totalQuantity) || items.reduce((acc: number, it: any) => acc + (it.quantity || 1), 0) || 1;
            const totalGross = Number(l.totalGrossWeightGrams) || items.reduce((acc: number, it: any) => acc + (it.grossWeightGrams || 0), 0);
            const totalStone = Number(l.totalStoneDeductionGrams) || items.reduce((acc: number, it: any) => acc + (it.stoneDeductionGrams || 0), 0);
            const totalNet = Number(l.totalNetWeightGrams) || items.reduce((acc: number, it: any) => acc + (it.netWeightGrams || 0), 0);

            let totalAppraised = Number(l.totalAppraisedEligibleValue) || 0;
            if (totalAppraised <= 0) {
              const sumItems = items.reduce((acc: number, it: any) => acc + (it.eligibleMarketValue || 0), 0);
              totalAppraised = sumItems > 0 ? sumItems : Math.round(totalNet * rate22);
            }

            let maxEligible = Number(l.maxEligibleLoanAmount) || 0;
            if (maxEligible <= 0 && totalAppraised > 0) {
              maxEligible = Math.round((totalAppraised * (this.rateMaster?.maxPermittedLtvPercent || 75)) / 100);
            }

            // Heal 0 sanction amount from maxEligible LTV cap
            let sanctioned = Number(l.sanctionedLoanAmount) || 0;
            if (sanctioned <= 0 && Number(l.loanAmount) > 0) {
              sanctioned = Number(l.loanAmount);
            }
            if (sanctioned <= 0 && maxEligible > 0) {
              sanctioned = maxEligible;
            }

            const interestRate = Number(l.interestRateAnnual) || 12.0;
            let monthlyInterest = Number(l.monthlyInterestAmount) || 0;
            if (monthlyInterest <= 0 && sanctioned > 0) {
              monthlyInterest = Math.round((sanctioned * (interestRate / 100)) / 12);
            }

            let netDisbursed = Number(l.netDisbursedAmount) || 0;
            if (netDisbursed <= 0 && sanctioned > 0) {
              netDisbursed = Math.max(0, sanctioned - (Number(l.appraiserFeeAmount) || 500));
            }

            return {
              ...l,
              status,
              totalQuantity: totalQty,
              totalGrossWeightGrams: totalGross,
              totalStoneDeductionGrams: totalStone,
              totalNetWeightGrams: totalNet,
              totalAppraisedEligibleValue: totalAppraised,
              maxEligibleLoanAmount: maxEligible,
              sanctionedLoanAmount: sanctioned,
              monthlyInterestAmount: monthlyInterest,
              netDisbursedAmount: netDisbursed,
              interestRateAnnual: interestRate,
              items,
            };
          })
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

            if (cloudLoans.length > 0) this.loans = cloudLoans;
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
      if (!options?.force && !check.shouldSync) {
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
          spotXauInrPerOz: quote.spotXauInrPerOz,
          syncedAtIso: nowDate.toISOString(),
          updatedAt: formatISTDisplayDateTime(nowDate),
          updatedByAdminName: 'Live Market Auto-Sync',
        };

        this.rateMaster = nextMaster;
        this.upsertRateHistoryEntry(nextMaster);
        await this.saveState();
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
    void this.saveState();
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
    void this.saveState();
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
  public async syncFromSupabase(): Promise<GoldLoanRecord[]> {
    if (!isSupabaseConfigured() || !supabase) return this.loans;
    try {
      const { data: rows, error } = await supabase
        .from('documents')
        .select('data')
        .eq('collection', 'gold_loans')
        .eq('is_deleted', false);
      if (!error && Array.isArray(rows) && rows.length > 0) {
        const cloudLoans = rows.map((r: any) => r.data).filter(Boolean);
        const prevSerialized = JSON.stringify(this.loans);
        const nextSerialized = JSON.stringify(cloudLoans);
        this.loans = cloudLoans;
        if (prevSerialized !== nextSerialized) {
          try {
            localStorage.setItem(LOANS_STORAGE_KEY, nextSerialized);
          } catch {}
          if (typeof window !== 'undefined') {
            window.dispatchEvent(new CustomEvent('glf-collections-updated'));
          }
        }
      }
    } catch (e: unknown) {
      console.warn('[Supabase] Failed to sync gold loans:', e);
    }
    return this.loans;
  }

  public getLoans(): GoldLoanRecord[] {
    return [...this.loans];
  }

  public getLoanById(id: string): GoldLoanRecord | undefined {
    return this.loans.find((l) => l.id.toLowerCase() === id.toLowerCase());
  }

  public searchLoans(term: string): GoldLoanRecord[] {
    const q = term.toLowerCase().trim();
    if (!q) return this.getLoans();
    return this.loans.filter(
      (l) =>
        l.customerName.toLowerCase().includes(q) ||
        l.customerMobile.includes(q) ||
        l.id.toLowerCase().includes(q) ||
        l.tamperProofPacketSerialNo.toLowerCase().includes(q)
    );
  }

  public createGoldLoan(data: Partial<GoldLoanRecord>): GoldLoanRecord {
    const year = new Date().getFullYear();
    const count = this.loans.length + 1;
    const newId = `GLF-GL-${year}-${count.toString().padStart(4, '0')}`;
    const pktNo = data.tamperProofPacketSerialNo || `GLF-PKT-${year}-${(count + 400).toString().padStart(4, '0')}`;

    const bothSigned =
      Boolean(data.dualCustodySignoff?.isCreditManagerAppraised) &&
      Boolean(data.dualCustodySignoff?.isBranchManagerVaultLocked);
    const initialStatus: GoldLoanStatus =
      data.status || (bothSigned ? 'VAULT_LOCKED_PENDING_UTR' : 'APPRAISED_AWAITING_VAULT');

    const newRecord: GoldLoanRecord = {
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

      items: (data.items || []).map((item) => {
        const gross = Number(item.grossWeightGrams) || 0;
        const stone = Number(item.stoneDeductionGrams) || 0;
        const net = Math.max(0, Math.round((gross - stone) * 1000) / 1000);
        const rate = Number(item.ratePerGram) || 0;
        return {
          ...item,
          quantity: Number(item.quantity) || 1,
          grossWeightGrams: gross,
          stoneDeductionGrams: stone,
          netWeightGrams: Number(item.netWeightGrams) || net,
          ratePerGram: rate,
          eligibleMarketValue: Number(item.eligibleMarketValue) || Math.round(net * rate),
        };
      }),
      totalQuantity: Number(data.totalQuantity) || 0,
      totalGrossWeightGrams: Number(data.totalGrossWeightGrams) || 0,
      totalStoneDeductionGrams: Number(data.totalStoneDeductionGrams) || 0,
      totalNetWeightGrams: Number(data.totalNetWeightGrams) || 0,
      totalAppraisedEligibleValue: Number(data.totalAppraisedEligibleValue) || 0,

      liveOrnamentTrayPhotoUrl: data.liveOrnamentTrayPhotoUrl,
      liveCustomerCounterPhotoUrl: data.liveCustomerCounterPhotoUrl,

      maxEligibleLoanAmount: (() => {
        const m = Number(data.maxEligibleLoanAmount) || 0;
        if (m > 0) return m;
        const appVal = Number(data.totalAppraisedEligibleValue) || 0;
        return appVal > 0 ? Math.round(appVal * 0.75) : 0;
      })(),
      sanctionedLoanAmount: (() => {
        const s = Number(data.sanctionedLoanAmount) || 0;
        if (s > 0) return s;
        const m = Number(data.maxEligibleLoanAmount) || (Number(data.totalAppraisedEligibleValue) ? Math.round(Number(data.totalAppraisedEligibleValue) * 0.75) : 0);
        return m > 0 ? m : 0;
      })(),
      repaymentScheme: data.repaymentScheme || 'Monthly Interest Servicing',
      tenureMonths: data.tenureMonths || 12,
      interestRateAnnual: data.interestRateAnnual || 12.0,
      monthlyInterestAmount: (() => {
        const mi = Number(data.monthlyInterestAmount) || 0;
        if (mi > 0) return mi;
        const s = Number(data.sanctionedLoanAmount) || Number(data.maxEligibleLoanAmount) || 0;
        const r = Number(data.interestRateAnnual) || 12.0;
        return s > 0 ? Math.round((s * (r / 100)) / 12) : 0;
      })(),
      appraiserFeeAmount: data.appraiserFeeAmount || 500,
      netDisbursedAmount: (() => {
        const nd = Number(data.netDisbursedAmount) || 0;
        if (nd > 0) return nd;
        const s = Number(data.sanctionedLoanAmount) || Number(data.maxEligibleLoanAmount) || 0;
        return Math.max(0, s - (Number(data.appraiserFeeAmount) || 500));
      })(),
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
    };

    if (data.croReferralId) {
      this.markReferralConverted(data.croReferralId, newId);
    }

    this.loans.unshift(newRecord);
    this.saveState();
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
    const newStatus: GoldLoanStatus = bothSigned ? 'VAULT_LOCKED_PENDING_UTR' : loan.status;

    return this.updateLoan(loanId, {
      dualCustodySignoff: updatedSignoff,
      status: newStatus,
    });
  }

  // Admin Release UTR & Disburse
  public disburseGoldLoan(loanId: string, utr: string, adminName: string): GoldLoanRecord {
    return this.updateLoan(loanId, {
      status: 'ACTIVE_IN_VAULT',
      adminUtrReference: utr,
      disbursedAt: new Date().toLocaleString('en-IN'),
      disbursedByAdminName: adminName,
    });
  }

  // Update or Fix Sanction Amount
  public updateLoanSanctionAmount(loanId: string, sanctionedAmount: number): GoldLoanRecord {
    const loan = this.getLoanById(loanId);
    if (!loan) throw new Error('Gold loan not found');

    const cleanAmount = Math.max(0, Number(sanctionedAmount) || 0);
    const monthlyInt = Math.round((cleanAmount * (Number(loan.interestRateAnnual || 12) / 100)) / 12);
    const netDisb = Math.max(0, cleanAmount - (Number(loan.appraiserFeeAmount) || 500));

    return this.updateLoan(loanId, {
      sanctionedLoanAmount: cleanAmount,
      monthlyInterestAmount: monthlyInt,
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
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent('glf-collections-updated'));
    }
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

  // Redemption & Safe Vault Release
  public redeemAndReleasePacket(
    loanId: string,
    data: {
      principalPaid: number;
      accruedInterestPaid: number;
      branchManagerName: string;
      borrowerSignatureName: string;
    }
  ): GoldLoanRecord {
    const loan = this.getLoanById(loanId);
    if (!loan) throw new Error('Loan not found');

    const total = data.principalPaid + data.accruedInterestPaid;
    const redemption: GoldRedemptionRecord = {
      redemptionDate: new Date().toLocaleString('en-IN'),
      totalPrincipalPaid: data.principalPaid,
      exactDayAccruedInterestPaid: data.accruedInterestPaid,
      totalSettledAmount: total,
      receiptNo: `GLF-REDM-${Date.now().toString().slice(-6)}`,
      isOriginalPawnTicketSurrendered: true,
      isOrnamentTrayMatched: true,
      tamperProofPacketSerialVerified: loan.tamperProofPacketSerialNo,
      releasedByBranchManager: data.branchManagerName,
      borrowerAcknowledgedSignature: data.borrowerSignatureName,
      nocCertificateNo: `GLF-NOC-GL-${Date.now().toString().slice(-6)}`,
    };

    const updated = this.updateLoan(loanId, {
      status: 'REDEEMED_PACKET_RELEASED',
      redemption,
    });
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent('glf-collections-updated'));
    }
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
    this.saveState();
    return this.loans[idx];
  }

  // Vault Audit KPI stats across all branches
  public getVaultStats() {
    const active = this.loans.filter((l) => l.status === 'ACTIVE_IN_VAULT' || l.status.startsWith('OVERDUE'));
    let totalGrossWeight = 0;
    let totalNetWeight = 0;
    let totalDisbursedCorpus = 0;
    let totalPacketsInSafe = active.length;

    active.forEach((l) => {
      totalGrossWeight += l.totalGrossWeightGrams;
      totalNetWeight += l.totalNetWeightGrams;
      totalDisbursedCorpus += l.sanctionedLoanAmount;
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
