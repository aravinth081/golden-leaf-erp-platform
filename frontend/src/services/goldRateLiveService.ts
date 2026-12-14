// ──────────────────────────────────────────────────
// Golden Leaf Finance — Live Online Gold Rate Service
// Zero-API-key Multi-Provider Cascade (Server Proxy + Direct Browser CORS Feeds)
// ──────────────────────────────────────────────────

import {
  DEFAULT_INDIA_DUTY_PERCENT,
  computeIndiaGoldRatesFromSpotXauInr,
  deriveCaratRatesFrom22K,
  getTodayISTDateKey,
  isRetailRateConsistentWithSpot,
  isValid22KRate,
  parseDirectIndiaGoldRatePayload,
  parseSpotXauInrFromPayload,
} from '../utils/goldRateCalculations';

export interface LiveGoldRateQuote {
  rate22KPerGram: number;
  rate24KPerGram: number;
  rate20KPerGram: number;
  rate18KPerGram: number;
  rateDate: string;
  sourceLabel: string;
  sourceProvider: string;
  marketLocation?: string;
  syncedAtIso: string;
  spotXauInrPerOz?: number;
}

export interface FetchLiveGoldRateOptions {
  indiaDutyPercent?: number;
  includeGst?: boolean;
  fetchImpl?: typeof fetch;
  timeoutMs?: number;
  skipServerApi?: boolean;
}

const DEFAULT_TIMEOUT_MS = 5000;

async function fetchJsonWithTimeout(
  url: string,
  fetchFn: typeof fetch,
  timeoutMs: number,
  requireJsonContentType = false
): Promise<any> {
  const controller = typeof AbortController !== 'undefined' ? new AbortController() : undefined;
  const timerId = setTimeout(() => {
    try {
      controller?.abort();
    } catch {
      // Ignore abort errors
    }
  }, timeoutMs);

  try {
    const response = await fetchFn(url, {
      method: 'GET',
      headers: { Accept: 'application/json' },
      signal: controller?.signal,
    });

    if (!response || !response.ok) {
      throw new Error(`HTTP ${response?.status ?? 'error'} from ${url}`);
    }

    if (requireJsonContentType) {
      const contentType =
        typeof response.headers?.get === 'function'
          ? String(response.headers.get('content-type') || '')
          : '';
      if (!contentType.toLowerCase().includes('application/json')) {
        throw new Error(`Non-JSON content-type (${contentType || 'unknown'}) from ${url}`);
      }
    }

    return await response.json();
  } finally {
    clearTimeout(timerId);
  }
}

async function tryServerGoldRateApi(
  fetchFn: typeof fetch,
  dutyPercent: number,
  includeGst: boolean,
  timeoutMs: number
): Promise<LiveGoldRateQuote | null> {
  try {
    const query = `/api/gold-rate?duty=${encodeURIComponent(String(dutyPercent))}&gst=${includeGst ? '1' : '0'}`;
    const data = await fetchJsonWithTimeout(query, fetchFn, timeoutMs, true);
    if (!data || data.ok === false || !isValid22KRate(Number(data.rate22KPerGram))) {
      return null;
    }

    const rate22K = Math.round(Number(data.rate22KPerGram));
    const derived = deriveCaratRatesFrom22K(rate22K);
    const rate24K = Number(data.rate24KPerGram);

    return {
      rate22KPerGram: rate22K,
      rate24KPerGram:
        Number.isFinite(rate24K) && Math.round(rate24K) >= rate22K
          ? Math.round(rate24K)
          : derived.rate24K,
      rate20KPerGram: derived.rate20K,
      rate18KPerGram: derived.rate18K,
      rateDate: String(data.rateDate || getTodayISTDateKey()),
      sourceLabel: String(data.sourceLabel || 'Gobichettipalayam (Erode, TN) Live Market'),
      sourceProvider: String(data.sourceProvider || 'server-api'),
      marketLocation: typeof data.marketLocation === 'string' ? data.marketLocation : 'Gobichettipalayam, TN',
      syncedAtIso: String(data.syncedAtIso || new Date().toISOString()),
      spotXauInrPerOz:
        typeof data.spotXauInrPerOz === 'number' && Number.isFinite(data.spotXauInrPerOz)
          ? data.spotXauInrPerOz
          : undefined,
    };
  } catch {
    return null;
  }
}

async function fetchDirectIndiaBoard(
  fetchFn: typeof fetch,
  todayIST: string,
  timeoutMs: number
) {
  try {
    const payload = await fetchJsonWithTimeout(
      'https://ponn.in/kerala_gold_rate_today.json',
      fetchFn,
      timeoutMs
    );
    return parseDirectIndiaGoldRatePayload(payload, todayIST);
  } catch {
    return null;
  }
}

async function fetchSpotXauInrCascade(
  fetchFn: typeof fetch,
  timeoutMs: number
): Promise<{ xauInrPerOz: number; provider: string } | null> {
  // 1. Direct XAU/INR from gold-api.com
  try {
    const payload = await fetchJsonWithTimeout('https://api.gold-api.com/price/XAU/INR', fetchFn, timeoutMs);
    const parsed = parseSpotXauInrFromPayload('gold-api-inr', payload);
    if (parsed !== null) {
      return { xauInrPerOz: parsed, provider: 'gold-api-inr' };
    }
  } catch {
    // Continue cascade
  }

  // 2. XAU/USD (gold-api.com) * USD/INR (open.er-api.com)
  try {
    const [xauUsdPayload, fxPayload] = await Promise.all([
      fetchJsonWithTimeout('https://api.gold-api.com/price/XAU', fetchFn, timeoutMs),
      fetchJsonWithTimeout('https://open.er-api.com/v6/latest/USD', fetchFn, timeoutMs),
    ]);
    const xauUsd = Number(xauUsdPayload?.price);
    const usdToInr = Number(fxPayload?.rates?.INR);
    if (Number.isFinite(xauUsd) && xauUsd > 500 && Number.isFinite(usdToInr) && usdToInr > 20) {
      const combined = xauUsd * usdToInr;
      if (combined > 50000 && combined < 2000000) {
        return { xauInrPerOz: combined, provider: 'gold-api-usd+er-api' };
      }
    }
  } catch {
    // Continue cascade
  }

  // 3. fawazahmed0 Currency API via jsDelivr CDN
  try {
    const payload = await fetchJsonWithTimeout(
      'https://cdn.jsdelivr.net/npm/@fawazahmed0/currency-api@latest/v1/currencies/xau.json',
      fetchFn,
      timeoutMs
    );
    const parsed = parseSpotXauInrFromPayload('fawazahmed0', payload);
    if (parsed !== null) {
      return { xauInrPerOz: parsed, provider: 'fawazahmed0-jsdelivr' };
    }
  } catch {
    // Continue cascade
  }

  // 4. fawazahmed0 Cloudflare Pages mirror
  try {
    const payload = await fetchJsonWithTimeout(
      'https://latest.currency-api.pages.dev/v1/currencies/xau.json',
      fetchFn,
      timeoutMs
    );
    const parsed = parseSpotXauInrFromPayload('fawazahmed0', payload);
    if (parsed !== null) {
      return { xauInrPerOz: parsed, provider: 'fawazahmed0-pages' };
    }
  } catch {
    // Exhausted browser CORS spot cascade
  }

  return null;
}

/**
 * Fetches live online India 22K gold rates (per gram INR) using zero-API-key
 * server endpoint + direct CORS browser fallback cascade.
 */
export async function fetchLiveIndiaGoldRate(
  options?: FetchLiveGoldRateOptions
): Promise<LiveGoldRateQuote> {
  const fetchFn = options?.fetchImpl ?? (typeof fetch !== 'undefined' ? fetch : undefined);
  if (!fetchFn) {
    throw new Error('Fetch API is unavailable in this environment.');
  }

  const dutyPercent =
    typeof options?.indiaDutyPercent === 'number' && Number.isFinite(options.indiaDutyPercent)
      ? Math.max(0, options.indiaDutyPercent)
      : DEFAULT_INDIA_DUTY_PERCENT;
  const includeGst = options?.includeGst !== false;
  const timeoutMs = options?.timeoutMs ?? DEFAULT_TIMEOUT_MS;
  const todayIST = getTodayISTDateKey();

  // Hop 1: Try our own Vercel / Vite /api/gold-rate proxy (supports IBJA/bullion sources server-side)
  if (!options?.skipServerApi) {
    const serverQuote = await tryServerGoldRateApi(fetchFn, dutyPercent, includeGst, timeoutMs);
    if (serverQuote) return serverQuote;
  }

  // Hop 2: Direct CORS browser feeds in parallel (India 22K board + Live Spot XAU/INR)
  const [boardResult, spotResult] = await Promise.allSettled([
    fetchDirectIndiaBoard(fetchFn, todayIST, timeoutMs),
    fetchSpotXauInrCascade(fetchFn, timeoutMs),
  ]);

  const directBoard = boardResult.status === 'fulfilled' ? boardResult.value : null;
  const spotRaw = spotResult.status === 'fulfilled' ? spotResult.value : null;
  const spotComputed = spotRaw
    ? computeIndiaGoldRatesFromSpotXauInr(spotRaw.xauInrPerOz, {
        indiaDutyPercent: dutyPercent,
        includeGst,
      })
    : null;

  const syncedAtIso = new Date().toISOString();

  if (directBoard) {
    const isConsistent =
      !spotComputed || isRetailRateConsistentWithSpot(directBoard.rate22K, spotComputed.rate22K);
    if (isConsistent) {
      return {
        rate22KPerGram: directBoard.rate22K,
        rate24KPerGram: directBoard.rate24K,
        rate20KPerGram: directBoard.rate20K,
        rate18KPerGram: directBoard.rate18K,
        rateDate: todayIST,
        sourceLabel: 'Live Online (India 22K Bullion)',
        sourceProvider: 'india-22k-board',
        syncedAtIso,
        spotXauInrPerOz: spotRaw ? Math.round(spotRaw.xauInrPerOz) : undefined,
      };
    }
  }

  if (spotComputed && spotRaw) {
    return {
      rate22KPerGram: spotComputed.rate22K,
      rate24KPerGram: spotComputed.rate24K,
      rate20KPerGram: spotComputed.rate20K,
      rate18KPerGram: spotComputed.rate18K,
      rateDate: todayIST,
      sourceLabel: 'Live Online (Global Spot XAU/INR + India Duty)',
      sourceProvider: spotRaw.provider,
      syncedAtIso,
      spotXauInrPerOz: Math.round(spotRaw.xauInrPerOz),
    };
  }

  throw new Error('Unable to fetch live online gold rate from market feeds.');
}
