// ──────────────────────────────────────────────────
// Golden Leaf Finance — Daily Gold Rate Pure Utilities
// IST Calendar Day Rollover, India Duty/GST Spot Calculation & Feed Validation
// ──────────────────────────────────────────────────

import { type GoldRateMaster } from '../types/goldLoan.types';

export const TROY_OUNCE_IN_GRAMS = 31.1034768;
export const DEFAULT_INDIA_DUTY_PERCENT = 6;
export const INDIA_GST_PERCENT = 3;
export const MIN_VALID_22K_RATE_INR = 3000;
export const MAX_VALID_22K_RATE_INR = 50000;
export const INTRADAY_REFRESH_INTERVAL_MS = 15 * 60 * 1000;

const IST_OFFSET_MS = 330 * 60 * 1000;
const DAY_MS = 24 * 60 * 60 * 1000;
const MAX_DIRECT_FEED_AGE_DAYS = 4;

/**
 * Returns the YYYY-MM-DD calendar date key in IST (Asia/Kolkata, UTC+05:30).
 */
export function getTodayISTDateKey(date: Date = new Date()): string {
  const ist = new Date(date.getTime() + IST_OFFSET_MS);
  const year = ist.getUTCFullYear();
  const month = String(ist.getUTCMonth() + 1).padStart(2, '0');
  const day = String(ist.getUTCDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

/**
 * Formats an IST display timestamp like "09/12/2026 12:15 pm" independent of host timezone.
 */
export function formatISTDisplayDateTime(date: Date = new Date()): string {
  const ist = new Date(date.getTime() + IST_OFFSET_MS);
  const day = String(ist.getUTCDate()).padStart(2, '0');
  const month = String(ist.getUTCMonth() + 1).padStart(2, '0');
  const year = ist.getUTCFullYear();
  const hour24 = ist.getUTCHours();
  const minute = String(ist.getUTCMinutes()).padStart(2, '0');
  const ampm = hour24 >= 12 ? 'pm' : 'am';
  const hour12 = String(hour24 % 12 || 12).padStart(2, '0');
  return `${day}/${month}/${year} ${hour12}:${minute} ${ampm}`;
}

/**
 * Validates that a candidate 22K gold rate per gram (INR) is finite and realistic.
 */
export function isValid22KRate(rate: unknown): rate is number {
  return (
    typeof rate === 'number' &&
    Number.isFinite(rate) &&
    rate >= MIN_VALID_22K_RATE_INR &&
    rate <= MAX_VALID_22K_RATE_INR
  );
}

/**
 * Derives 24K, 20K, and 18K per-gram rates from a rounded 22K per-gram rate.
 */
export function deriveCaratRatesFrom22K(rate22K: number): {
  rate24K: number;
  rate22K: number;
  rate20K: number;
  rate18K: number;
} {
  const clean22 = Math.round(Number(rate22K) || 0);
  return {
    rate24K: Math.round(clean22 * (24 / 22)),
    rate22K: clean22,
    rate20K: Math.round(clean22 * (20 / 22)),
    rate18K: Math.round(clean22 * (18 / 22)),
  };
}

/**
 * Converts international spot XAU price in INR per troy ounce to landed India 24K/22K/20K/18K rates.
 */
export function computeIndiaGoldRatesFromSpotXauInr(
  xauInrPerTroyOz: number,
  options?: { indiaDutyPercent?: number; includeGst?: boolean }
): {
  rate24K: number;
  rate22K: number;
  rate20K: number;
  rate18K: number;
  spot24KPerGram: number;
} | null {
  if (typeof xauInrPerTroyOz !== 'number' || !Number.isFinite(xauInrPerTroyOz) || xauInrPerTroyOz <= 0) {
    return null;
  }

  const dutyPercent =
    typeof options?.indiaDutyPercent === 'number' && Number.isFinite(options.indiaDutyPercent)
      ? Math.max(0, options.indiaDutyPercent)
      : DEFAULT_INDIA_DUTY_PERCENT;
  const includeGst = options?.includeGst !== false;

  const spot24KPerGram = xauInrPerTroyOz / TROY_OUNCE_IN_GRAMS;
  const dutyMultiplier = 1 + dutyPercent / 100;
  const gstMultiplier = includeGst ? 1 + INDIA_GST_PERCENT / 100 : 1;

  const rate24K = Math.round(spot24KPerGram * dutyMultiplier * gstMultiplier);
  const rate22K = Math.round(rate24K * (22 / 24));
  if (!isValid22KRate(rate22K)) return null;

  return {
    rate24K,
    rate22K,
    rate20K: Math.round(rate22K * (20 / 22)),
    rate18K: Math.round(rate22K * (18 / 22)),
    spot24KPerGram,
  };
}

function toFinitePositiveNumber(value: unknown): number | null {
  if (typeof value === 'number') {
    return Number.isFinite(value) && value > 0 ? value : null;
  }
  if (typeof value === 'string') {
    const cleaned = value.replace(/[₹,\s]/g, '');
    if (!cleaned) return null;
    const parsed = Number(cleaned);
    return Number.isFinite(parsed) && parsed > 0 ? parsed : null;
  }
  return null;
}

function parseISTDateKeyFromUnknown(raw: unknown): string | null {
  if (typeof raw === 'number' && Number.isFinite(raw) && raw > 0) {
    const ms = raw < 1e12 ? raw * 1000 : raw;
    return getTodayISTDateKey(new Date(ms));
  }
  if (typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;

  // Plain YYYY-MM-DD
  const isoDateOnly = trimmed.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (isoDateOnly) {
    return `${isoDateOnly[1]}-${isoDateOnly[2]}-${isoDateOnly[3]}`;
  }

  // DD-MM-YYYY or DD/MM/YYYY
  const dmy = trimmed.match(/^(\d{1,2})[-/](\d{1,2})[-/](\d{4})$/);
  if (dmy) {
    const day = dmy[1].padStart(2, '0');
    const month = dmy[2].padStart(2, '0');
    return `${dmy[3]}-${month}-${day}`;
  }

  const parsedMs = Date.parse(trimmed);
  if (Number.isFinite(parsedMs)) {
    return getTodayISTDateKey(new Date(parsedMs));
  }
  return null;
}

function dateKeyDiffDays(newerKey: string, olderKey: string): number {
  const newerMs = Date.parse(`${newerKey}T00:00:00Z`);
  const olderMs = Date.parse(`${olderKey}T00:00:00Z`);
  if (!Number.isFinite(newerMs) || !Number.isFinite(olderMs)) return NaN;
  return Math.round((newerMs - olderMs) / DAY_MS);
}

/**
 * Extracts and validates South India 22K & 24K per-gram rates from a direct India bullion board JSON payload.
 */
export function parseDirectIndiaGoldRatePayload(
  payload: unknown,
  todayIST: string = getTodayISTDateKey()
): {
  rate22K: number;
  rate24K: number;
  rate20K: number;
  rate18K: number;
  payloadDateKey: string;
} | null {
  if (!payload || typeof payload !== 'object') return null;
  const obj = payload as Record<string, any>;

  const rawDate =
    obj.date ??
    obj.rateDate ??
    obj.updatedAt ??
    obj.updated_at ??
    obj.last_updated ??
    obj.timestamp;
  const parsedDateKey = parseISTDateKeyFromUnknown(rawDate);
  if (rawDate !== undefined && rawDate !== null) {
    if (!parsedDateKey) return null;
    const ageDays = dateKeyDiffDays(todayIST, parsedDateKey);
    if (!Number.isFinite(ageDays) || ageDays > MAX_DIRECT_FEED_AGE_DAYS || ageDays < -1) {
      return null;
    }
  }

  const rates = obj.rates && typeof obj.rates === 'object' ? obj.rates : obj;
  const k22Node = rates.k22 ?? rates['22k'] ?? rates.gold22k;
  const k24Node = rates.k24 ?? rates['24k'] ?? rates.gold24k;

  let raw22 =
    toFinitePositiveNumber(k22Node?.per_gram ?? k22Node?.gram ?? k22Node) ??
    toFinitePositiveNumber(obj.price_gram_22k ?? obj.rate22KPerGram ?? obj.k22_per_gram ?? obj.gold_22k);
  if (raw22 === null) {
    const perPavan = toFinitePositiveNumber(k22Node?.per_pavan ?? k22Node?.pavan);
    const per10g = toFinitePositiveNumber(k22Node?.per_10_gram ?? k22Node?.per_10g);
    if (perPavan !== null) raw22 = perPavan / 8;
    else if (per10g !== null) raw22 = per10g / 10;
  }

  const rate22K = raw22 !== null ? Math.round(raw22) : NaN;
  if (!isValid22KRate(rate22K)) return null;

  const raw24 =
    toFinitePositiveNumber(k24Node?.per_gram ?? k24Node?.gram ?? k24Node) ??
    toFinitePositiveNumber(obj.price_gram_24k ?? obj.rate24KPerGram ?? obj.k24_per_gram ?? obj.gold_24k);

  const derived = deriveCaratRatesFrom22K(rate22K);
  const rate24K =
    raw24 !== null && Math.round(raw24) >= rate22K
      ? Math.round(raw24)
      : derived.rate24K;

  return {
    rate22K,
    rate24K,
    rate20K: derived.rate20K,
    rate18K: derived.rate18K,
    payloadDateKey: parsedDateKey || todayIST,
  };
}

/**
 * Extracts XAU/INR per troy ounce from supported public JSON spot feeds.
 */
export function parseSpotXauInrFromPayload(
  provider: 'gold-api-inr' | 'goldprice-org' | 'fawazahmed0',
  payload: unknown
): number | null {
  if (!payload || typeof payload !== 'object') return null;
  const obj = payload as Record<string, any>;
  let xauInr: number | null = null;

  if (provider === 'gold-api-inr') {
    xauInr = toFinitePositiveNumber(obj.price);
  } else if (provider === 'goldprice-org') {
    const items = Array.isArray(obj.items) ? obj.items : [];
    const inrItem =
      items.find((it: any) => String(it?.curr || '').toUpperCase() === 'INR') ||
      (items.length === 1 ? items[0] : null);
    xauInr = toFinitePositiveNumber(inrItem?.xauPrice);
  } else if (provider === 'fawazahmed0') {
    xauInr = toFinitePositiveNumber(obj.xau?.inr);
  }

  if (xauInr === null || xauInr <= 50000 || xauInr >= 2000000) {
    return null;
  }
  return xauInr;
}

/**
 * Sanity check ensuring a direct retail board rate matches live spot within 0.75x..1.35x.
 */
export function isRetailRateConsistentWithSpot(retail22K: number, spot22K: number): boolean {
  if (!isValid22KRate(retail22K) || !isValid22KRate(spot22K)) return false;
  return retail22K >= spot22K * 0.75 && retail22K <= spot22K * 1.35;
}

/**
 * Determines whether the daily gold rate should auto-sync at the given timestamp.
 */
export function shouldAutoSyncGoldRate(
  rateMaster: GoldRateMaster,
  nowMs: number = Date.now()
): {
  shouldSync: boolean;
  reason: 'auto_disabled' | 'manual_today' | 'missing_date' | 'new_day' | 'stale_intraday' | 'fresh';
  todayKey: string;
} {
  const todayKey = getTodayISTDateKey(new Date(nowMs));

  if (rateMaster.autoUpdateDaily === false) {
    return { shouldSync: false, reason: 'auto_disabled', todayKey };
  }

  if (rateMaster.mode === 'MANUAL' && rateMaster.manualOverrideDate === todayKey) {
    return { shouldSync: false, reason: 'manual_today', todayKey };
  }

  if (!rateMaster.rateDate) {
    return { shouldSync: true, reason: 'missing_date', todayKey };
  }

  if (rateMaster.rateDate !== todayKey) {
    return { shouldSync: true, reason: 'new_day', todayKey };
  }

  const syncedAtMs = rateMaster.syncedAtIso ? Date.parse(rateMaster.syncedAtIso) : NaN;
  if (!Number.isFinite(syncedAtMs) || nowMs - syncedAtMs >= INTRADAY_REFRESH_INTERVAL_MS) {
    return { shouldSync: true, reason: 'stale_intraday', todayKey };
  }

  return { shouldSync: false, reason: 'fresh', todayKey };
}
