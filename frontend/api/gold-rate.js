// Vercel Serverless Function / Vite Dev Handler (ESM) — Daily Live India 22K Gold Rate Proxy
// Fetches live South India bullion + global spot XAU/INR with zero required API keys.

const TROY_OUNCE_IN_GRAMS = 31.1034768;
const DEFAULT_DUTY_PERCENT = 6;
const INDIA_GST_PERCENT = 3;
const MIN_VALID_22K = 3000;
const MAX_VALID_22K = 50000;
const IST_OFFSET_MS = 330 * 60 * 1000;
const DAY_MS = 24 * 60 * 60 * 1000;
const FETCH_TIMEOUT_MS = 5000;

function getTodayISTDateKey(date = new Date()) {
  const ist = new Date(date.getTime() + IST_OFFSET_MS);
  const y = ist.getUTCFullYear();
  const m = String(ist.getUTCMonth() + 1).padStart(2, '0');
  const d = String(ist.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function toNum(v) {
  if (typeof v === 'number') return Number.isFinite(v) && v > 0 ? v : null;
  if (typeof v === 'string') {
    const cleaned = v.replace(/[₹,\s]/g, '');
    if (!cleaned) return null;
    const n = Number(cleaned);
    return Number.isFinite(n) && n > 0 ? n : null;
  }
  return null;
}

function isValid22K(rate) {
  return typeof rate === 'number' && Number.isFinite(rate) && rate >= MIN_VALID_22K && rate <= MAX_VALID_22K;
}

function deriveCarats(rate22K) {
  const clean22 = Math.round(rate22K);
  return {
    rate24K: Math.round(clean22 * (24 / 22)),
    rate22K: clean22,
    rate20K: Math.round(clean22 * (20 / 22)),
    rate18K: Math.round(clean22 * (18 / 22)),
  };
}

function parseISTDateKey(raw) {
  if (typeof raw === 'number' && Number.isFinite(raw) && raw > 0) {
    return getTodayISTDateKey(new Date(raw < 1e12 ? raw * 1000 : raw));
  }
  if (typeof raw !== 'string') return null;
  const s = raw.trim();
  if (!s) return null;
  const iso = s.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (iso) return `${iso[1]}-${iso[2]}-${iso[3]}`;
  const dmy = s.match(/^(\d{1,2})[-/](\d{1,2})[-/](\d{4})$/);
  if (dmy) return `${dmy[3]}-${dmy[2].padStart(2, '0')}-${dmy[1].padStart(2, '0')}`;
  const parsed = Date.parse(s);
  return Number.isFinite(parsed) ? getTodayISTDateKey(new Date(parsed)) : null;
}

function parseDirectBoardPayload(payload, todayIST) {
  if (!payload || typeof payload !== 'object') return null;
  const rawDate =
    payload.date ?? payload.rateDate ?? payload.updatedAt ?? payload.updated_at ?? payload.last_updated ?? payload.timestamp;
  const parsedDateKey = parseISTDateKey(rawDate);
  if (rawDate !== undefined && rawDate !== null) {
    if (!parsedDateKey) return null;
    const ageDays = Math.round((Date.parse(`${todayIST}T00:00:00Z`) - Date.parse(`${parsedDateKey}T00:00:00Z`)) / DAY_MS);
    if (!Number.isFinite(ageDays) || ageDays > 4 || ageDays < -1) return null;
  }

  const rates = payload.rates && typeof payload.rates === 'object' ? payload.rates : payload;
  const k22Node = rates.k22 ?? rates['22k'] ?? rates.gold22k;
  const k24Node = rates.k24 ?? rates['24k'] ?? rates.gold24k;

  let raw22 =
    toNum(k22Node?.per_gram ?? k22Node?.gram ?? k22Node) ??
    toNum(payload.price_gram_22k ?? payload.rate22KPerGram ?? payload.k22_per_gram ?? payload.gold_22k);
  if (raw22 === null) {
    const pavan = toNum(k22Node?.per_pavan ?? k22Node?.pavan);
    const per10 = toNum(k22Node?.per_10_gram ?? k22Node?.per_10g);
    if (pavan !== null) raw22 = pavan / 8;
    else if (per10 !== null) raw22 = per10 / 10;
  }

  const rate22K = raw22 !== null ? Math.round(raw22) : NaN;
  if (!isValid22K(rate22K)) return null;

  const raw24 =
    toNum(k24Node?.per_gram ?? k24Node?.gram ?? k24Node) ??
    toNum(payload.price_gram_24k ?? payload.rate24KPerGram ?? payload.k24_per_gram ?? payload.gold_24k);
  const derived = deriveCarats(rate22K);
  const rate24K = raw24 !== null && Math.round(raw24) >= rate22K ? Math.round(raw24) : derived.rate24K;

  return {
    rate22K,
    rate24K,
    rate20K: derived.rate20K,
    rate18K: derived.rate18K,
  };
}

function computeIndiaFromSpot(xauInrPerOz, dutyPercent, includeGst) {
  if (!Number.isFinite(xauInrPerOz) || xauInrPerOz <= 50000 || xauInrPerOz >= 2000000) return null;
  const spot24 = xauInrPerOz / TROY_OUNCE_IN_GRAMS;
  const dutyMult = 1 + Math.max(0, dutyPercent) / 100;
  const gstMult = includeGst ? 1 + INDIA_GST_PERCENT / 100 : 1;
  const rate24K = Math.round(spot24 * dutyMult * gstMult);
  const rate22K = Math.round(rate24K * (22 / 24));
  if (!isValid22K(rate22K)) return null;
  return {
    rate24K,
    rate22K,
    rate20K: Math.round(rate22K * (20 / 22)),
    rate18K: Math.round(rate22K * (18 / 22)),
  };
}

async function fetchJson(url, headers = {}) {
  const controller = typeof AbortController !== 'undefined' ? new AbortController() : undefined;
  const timer = setTimeout(() => {
    try {
      controller?.abort();
    } catch {}
  }, FETCH_TIMEOUT_MS);

  try {
    const res = await fetch(url, {
      method: 'GET',
      headers: { Accept: 'application/json', 'User-Agent': 'GoldenLeafFinance/1.0', ...headers },
      signal: controller?.signal,
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return await res.json();
  } finally {
    clearTimeout(timer);
  }
}

async function fetchText(url) {
  const controller = typeof AbortController !== 'undefined' ? new AbortController() : undefined;
  const timer = setTimeout(() => {
    try {
      controller?.abort();
    } catch {}
  }, FETCH_TIMEOUT_MS);

  try {
    const res = await fetch(url, {
      method: 'GET',
      headers: {
        Accept: 'text/html,application/xhtml+xml,*/*',
        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/125.0.0.0 Safari/537.36',
      },
      signal: controller?.signal,
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return await res.text();
  } finally {
    clearTimeout(timer);
  }
}

function stripHtmlToText(html) {
  return String(html || '')
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&#x20b9;|&\#8377;/gi, '₹')
    .replace(/\s+/g, ' ');
}

function parseBankBazaarHtml(html, todayIST) {
  const text = stripHtmlToText(html);
  const m22 =
    text.match(/22\s*Carat\s*Gold\s*Rate\s*in\s*(?:Erode|Gobichettipalayam|Tamil\s*Nadu)[^₹]{0,160}1\s*gram\s*(?:₹|Rs\.?)\s*([\d,]+)/i) ||
    text.match(/UPDATED\s*DAILY\s*Gold\s*Rate,\s*(?:Erode|Gobichettipalayam|Tamil\s*Nadu)\s*(?:₹|Rs\.?)\s*([\d,]+)\s*\/\s*1\s*gram\s*\(22K\)/i);
  const rate22K = m22 ? Math.round(toNum(m22[1]) || 0) : NaN;
  if (!isValid22K(rate22K)) return null;

  const derived = deriveCarats(rate22K);
  return {
    rate22K,
    rate24K: derived.rate24K,
    rate20K: derived.rate20K,
    rate18K: derived.rate18K,
    rateDate: todayIST,
  };
}

function parseGoodReturnsHtml(html, todayIST) {
  const text = stripHtmlToText(html);
  const m22 =
    text.match(/22k\s*Gold\s*(?:₹|Rs\.?)\s*([\d,]+)\s*\/\s*gm/i) ||
    text.match(/(?:₹|Rs\.?)\s*([\d,]+)\s*per\s*gram\s*for\s*22\s*karat/i);
  const rate22K = m22 ? Math.round(toNum(m22[1]) || 0) : NaN;
  if (!isValid22K(rate22K)) return null;

  const m24 = text.match(/(?:₹|Rs\.?)\s*([\d,]+)\s*per\s*gram\s*for\s*24\s*karat/i);
  const raw24 = m24 ? Math.round(toNum(m24[1]) || 0) : NaN;
  const derived = deriveCarats(rate22K);
  const rate24K = Number.isFinite(raw24) && raw24 >= rate22K ? raw24 : derived.rate24K;

  return {
    rate22K,
    rate24K,
    rate20K: derived.rate20K,
    rate18K: derived.rate18K,
    rateDate: todayIST,
  };
}

async function fetchGobichettipalayamLiveRate(todayIST) {
  const [bbErode, grErode, bbTn] = await Promise.allSettled([
    fetchText('https://www.bankbazaar.com/gold-rate-erode.html').then((h) => parseBankBazaarHtml(h, todayIST)),
    fetchText('https://www.goodreturns.in/gold-rates/erode.html').then((h) => parseGoodReturnsHtml(h, todayIST)),
    fetchText('https://www.bankbazaar.com/gold-rate-tamil-nadu.html').then((h) => parseBankBazaarHtml(h, todayIST)),
  ]);

  const bbE = bbErode.status === 'fulfilled' ? bbErode.value : null;
  const grE = grErode.status === 'fulfilled' ? grErode.value : null;
  const bbT = bbTn.status === 'fulfilled' ? bbTn.value : null;

  const chosen = bbE || grE || bbT;
  if (!chosen) return null;

  // Prefer GoodReturns pure 24K (99.9%) if both sources returned matching 22K rate
  const rate24K = grE && grE.rate22K === chosen.rate22K ? grE.rate24K : chosen.rate24K;
  const provider = bbE ? 'bankbazaar-erode-tn' : grE ? 'goodreturns-erode-tn' : 'bankbazaar-tamil-nadu';

  return {
    rate22K: chosen.rate22K,
    rate24K,
    rate20K: chosen.rate20K,
    rate18K: chosen.rate18K,
    sourceLabel: 'Gobichettipalayam (Erode, TN) Live Market',
    sourceProvider: provider,
    marketLocation: 'Gobichettipalayam, TN',
  };
}

async function fetchOptionalGoldApiIo(todayIST) {
  const apiKey = process.env.GOLDAPI_KEY;
  if (!apiKey) return null;
  try {
    const data = await fetchJson('https://www.goldapi.io/api/XAU/INR', { 'x-access-token': apiKey });
    const raw22 = toNum(data?.price_gram_22k ?? data?.melt_price_per_gram?.['22k']);
    if (!raw22) return null;
    const rate22K = Math.round(raw22);
    if (!isValid22K(rate22K)) return null;
    const raw24 = toNum(data?.price_gram_24k ?? data?.melt_price_per_gram?.['24k']);
    const derived = deriveCarats(rate22K);
    return {
      ok: true,
      rate22KPerGram: rate22K,
      rate24KPerGram: raw24 && Math.round(raw24) >= rate22K ? Math.round(raw24) : derived.rate24K,
      rate20KPerGram: derived.rate20K,
      rate18KPerGram: derived.rate18K,
      rateDate: todayIST,
      sourceLabel: 'Live Online (GoldAPI MCX INR)',
      sourceProvider: 'goldapi-io',
      syncedAtIso: new Date().toISOString(),
      spotXauInrPerOz: toNum(data?.price) ? Math.round(toNum(data.price)) : undefined,
    };
  } catch {
    return null;
  }
}

async function fetchSpotXauInr() {
  try {
    const gp = await fetchJson('https://data-asg.goldprice.org/dbXRates/INR');
    const items = Array.isArray(gp?.items) ? gp.items : [];
    const inr = items.find((it) => String(it?.curr || '').toUpperCase() === 'INR') || (items.length === 1 ? items[0] : null);
    const val = toNum(inr?.xauPrice);
    if (val && val > 50000 && val < 2000000) return { xauInrPerOz: val, provider: 'goldprice-org' };
  } catch {}

  try {
    const ga = await fetchJson('https://api.gold-api.com/price/XAU/INR');
    const val = toNum(ga?.price);
    if (val && val > 50000 && val < 2000000) return { xauInrPerOz: val, provider: 'gold-api-inr' };
  } catch {}

  try {
    const [xauUsdPayload, fxPayload] = await Promise.all([
      fetchJson('https://api.gold-api.com/price/XAU'),
      fetchJson('https://open.er-api.com/v6/latest/USD'),
    ]);
    const xauUsd = toNum(xauUsdPayload?.price);
    const usdInr = toNum(fxPayload?.rates?.INR);
    if (xauUsd && usdInr) {
      const combined = xauUsd * usdInr;
      if (combined > 50000 && combined < 2000000) {
        return { xauInrPerOz: combined, provider: 'gold-api-usd+er-api' };
      }
    }
  } catch {}

  try {
    const fj = await fetchJson('https://cdn.jsdelivr.net/npm/@fawazahmed0/currency-api@latest/v1/currencies/xau.json');
    const val = toNum(fj?.xau?.inr);
    if (val && val > 50000 && val < 2000000) return { xauInrPerOz: val, provider: 'fawazahmed0-jsdelivr' };
  } catch {}

  return null;
}

function sendJson(res, statusCode, body) {
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Cache-Control', 'public, s-maxage=600, stale-while-revalidate=1800');
  if (typeof res.status === 'function' && typeof res.json === 'function') {
    return res.status(statusCode).json(body);
  }
  res.statusCode = statusCode;
  res.end(JSON.stringify(body));
}

export default async function handler(req, res) {
  if (req.method && req.method !== 'GET' && req.method !== 'HEAD') {
    return sendJson(res, 405, { ok: false, error: 'Method not allowed.' });
  }

  try {
    const searchParams = req.query
      ? new URLSearchParams(Object.entries(req.query).map(([k, v]) => [k, Array.isArray(v) ? v[0] : String(v)]))
      : new URL(req.url || '/api/gold-rate', 'http://localhost').searchParams;

    const rawDuty = Number(searchParams.get('duty'));
    const dutyPercent = Number.isFinite(rawDuty) ? Math.min(30, Math.max(0, rawDuty)) : DEFAULT_DUTY_PERCENT;
    const gstParam = searchParams.get('gst');
    const includeGst = gstParam !== '0' && gstParam !== 'false';
    const todayIST = getTodayISTDateKey();

    const [gobiSettled, boardSettled, spotSettled] = await Promise.allSettled([
      fetchGobichettipalayamLiveRate(todayIST),
      fetchJson('https://ponn.in/kerala_gold_rate_today.json').then((p) => parseDirectBoardPayload(p, todayIST)),
      fetchSpotXauInr(),
    ]);

    const gobiLive = gobiSettled.status === 'fulfilled' ? gobiSettled.value : null;
    const directBoard = boardSettled.status === 'fulfilled' ? boardSettled.value : null;
    const spotRaw = spotSettled.status === 'fulfilled' ? spotSettled.value : null;
    const spotComputed = spotRaw ? computeIndiaFromSpot(spotRaw.xauInrPerOz, dutyPercent, includeGst) : null;
    const syncedAtIso = new Date().toISOString();

    if (gobiLive) {
      const consistent =
        !spotComputed ||
        (gobiLive.rate22K >= spotComputed.rate22K * 0.75 &&
          gobiLive.rate22K <= spotComputed.rate22K * 1.35);
      if (consistent) {
        return sendJson(res, 200, {
          ok: true,
          rate22KPerGram: gobiLive.rate22K,
          rate24KPerGram: gobiLive.rate24K,
          rate20KPerGram: gobiLive.rate20K,
          rate18KPerGram: gobiLive.rate18K,
          rateDate: todayIST,
          sourceLabel: gobiLive.sourceLabel,
          sourceProvider: gobiLive.sourceProvider,
          marketLocation: gobiLive.marketLocation,
          syncedAtIso,
          spotXauInrPerOz: spotRaw ? Math.round(spotRaw.xauInrPerOz) : undefined,
        });
      }
    }

    const goldApiQuote = await fetchOptionalGoldApiIo(todayIST);
    if (goldApiQuote) {
      return sendJson(res, 200, { ...goldApiQuote, marketLocation: 'Gobichettipalayam, TN' });
    }

    if (directBoard) {
      const consistent =
        !spotComputed ||
        (directBoard.rate22K >= spotComputed.rate22K * 0.75 &&
          directBoard.rate22K <= spotComputed.rate22K * 1.35);
      if (consistent) {
        return sendJson(res, 200, {
          ok: true,
          rate22KPerGram: directBoard.rate22K,
          rate24KPerGram: directBoard.rate24K,
          rate20KPerGram: directBoard.rate20K,
          rate18KPerGram: directBoard.rate18K,
          rateDate: todayIST,
          sourceLabel: 'Gobichettipalayam (South India 22K Bullion)',
          sourceProvider: 'india-22k-board',
          marketLocation: 'Gobichettipalayam, TN',
          syncedAtIso,
          spotXauInrPerOz: spotRaw ? Math.round(spotRaw.xauInrPerOz) : undefined,
        });
      }
    }

    if (spotComputed && spotRaw) {
      return sendJson(res, 200, {
        ok: true,
        rate22KPerGram: spotComputed.rate22K,
        rate24KPerGram: spotComputed.rate24K,
        rate20KPerGram: spotComputed.rate20K,
        rate18KPerGram: spotComputed.rate18K,
        rateDate: todayIST,
        sourceLabel: 'Gobichettipalayam (Live Spot XAU/INR + India Duty)',
        sourceProvider: spotRaw.provider,
        marketLocation: 'Gobichettipalayam, TN',
        syncedAtIso,
        spotXauInrPerOz: Math.round(spotRaw.xauInrPerOz),
      });
    }

    return sendJson(res, 503, {
      ok: false,
      error: 'Live gold market feeds are temporarily unavailable.',
    });
  } catch (err) {
    return sendJson(res, 500, {
      ok: false,
      error: err?.message || 'Internal error fetching live gold rate.',
    });
  }
}
