// Regression tests for automatic day-by-day online gold rate syncing,
// IST date boundary rollover, spot/retail cross-validation, manual overrides, and history.
declare const process: any;

import {
  computeIndiaGoldRatesFromSpotXauInr,
  deriveCaratRatesFrom22K,
  formatISTDisplayDateTime,
  getTodayISTDateKey,
  isRetailRateConsistentWithSpot,
  isValid22KRate,
  parseDirectIndiaGoldRatePayload,
  parseSpotXauInrFromPayload,
  shouldAutoSyncGoldRate,
} from '../src/utils/goldRateCalculations';
import { fetchLiveIndiaGoldRate, type LiveGoldRateQuote } from '../src/services/goldRateLiveService';
import { GOLD_RATE_UPDATED_EVENT, GoldLoanService } from '../src/services/goldLoanService';

let passed = 0;
let failed = 0;

function assert(cond: boolean, name: string) {
  if (cond) {
    console.log(`  ✓ ${name}`);
    passed++;
  } else {
    console.error(`  ✗ FAIL: ${name}`);
    failed++;
  }
}

function makeJsonResponse(body: any, ok = true, status = 200, contentType = 'application/json') {
  return {
    ok,
    status,
    headers: {
      get: (k: string) => (k.toLowerCase() === 'content-type' ? contentType : null),
    },
    json: async () => body,
  } as any;
}

async function main() {
  // ── 1. IST Date Rollover & Display Formatting ──
  const beforeIstMidnight = new Date('2026-12-08T18:29:59Z');
  const afterIstMidnight = new Date('2026-12-08T18:30:01Z');
  assert(
    getTodayISTDateKey(beforeIstMidnight) === '2026-12-08',
    '18:29:59 UTC maps to 2026-12-08 in IST'
  );
  assert(
    getTodayISTDateKey(afterIstMidnight) === '2026-12-09',
    '18:30:01 UTC rolls over cleanly to 2026-12-09 in IST'
  );
  assert(
    formatISTDisplayDateTime(new Date('2026-12-09T03:45:00Z')) === '09/12/2026 09:15 am',
    'formats IST morning display timestamp deterministically'
  );

  // ── 2. Spot XAU/INR -> Landed India Rate Calculations & Sanity Checks ──
  const landed = computeIndiaGoldRatesFromSpotXauInr(348000, { indiaDutyPercent: 6, includeGst: true });
  assert(
    Boolean(landed && landed.rate24K > 12000 && landed.rate22K > 11000 && landed.rate20K < landed.rate22K && landed.rate18K < landed.rate20K),
    `spot XAU/INR converts to realistic India 24K/22K/20K/18K rates (got 22K ₹${landed?.rate22K}/g)`
  );
  assert(
    computeIndiaGoldRatesFromSpotXauInr(1000) === null && computeIndiaGoldRatesFromSpotXauInr(-5) === null,
    'rejects unrealistic/negative spot prices'
  );
  assert(isValid22KRate(12010) && !isValid22KRate(450) && !isValid22KRate(NaN), 'isValid22KRate enforces range');

  const derived = deriveCaratRatesFrom22K(12010);
  assert(
    derived.rate24K === Math.round(12010 * (24 / 22)) &&
      derived.rate20K === Math.round(12010 * (20 / 22)) &&
      derived.rate18K === Math.round(12010 * (18 / 22)),
    'deriveCaratRatesFrom22K preserves exact 24/22, 20/22, and 18/22 ratios'
  );

  // ── 3. Payload Parsers & Cross-Validation ──
  const directValid = parseDirectIndiaGoldRatePayload(
    { date: '2026-12-09', rates: { k22: { per_gram: 12010 }, k24: { per_gram: 13102 } } },
    '2026-12-09'
  );
  assert(
    directValid?.rate22K === 12010 && directValid?.rate24K === 13102,
    'parses valid South India bullion JSON payload'
  );

  const directStale = parseDirectIndiaGoldRatePayload(
    { date: '2026-11-20', rates: { k22: { per_gram: 12010 } } },
    '2026-12-09'
  );
  assert(directStale === null, 'rejects stale direct board payload older than 4 days');

  assert(
    parseSpotXauInrFromPayload('gold-api-inr', { price: 348500 }) === 348500 &&
      parseSpotXauInrFromPayload('goldprice-org', { items: [{ curr: 'INR', xauPrice: 349100 }] }) === 349100 &&
      parseSpotXauInrFromPayload('fawazahmed0', { xau: { inr: 347800 } }) === 347800,
    'parses gold-api, goldprice.org, and fawazahmed0 XAU/INR payloads'
  );

  assert(
    isRetailRateConsistentWithSpot(12010, 11850) && !isRetailRateConsistentWithSpot(4000, 12000),
    'isRetailRateConsistentWithSpot validates retail vs live spot parity'
  );

  // ── 4. Multi-Provider Fetch Cascade ──
  // 4A. Server /api/gold-rate works cleanly
  const fromServer = await fetchLiveIndiaGoldRate({
    fetchImpl: (async (url: string) => {
      if (url.startsWith('/api/gold-rate')) {
        return makeJsonResponse({
          ok: true,
          rate22KPerGram: 12025,
          rate24KPerGram: 13118,
          rateDate: '2026-12-09',
          sourceLabel: 'Live Online (India 22K Bullion)',
          sourceProvider: 'india-22k-board',
        });
      }
      throw new Error('should not hit external API when server succeeds');
    }) as any,
  });
  assert(
    fromServer.rate22KPerGram === 12025 && fromServer.sourceProvider === 'india-22k-board',
    'uses /api/gold-rate first when JSON response is valid'
  );

  // 4B. Server returns HTML fallback -> skips cleanly & uses direct board + spot cross-validation
  const fromBoard = await fetchLiveIndiaGoldRate({
    fetchImpl: (async (url: string) => {
      if (url.startsWith('/api/gold-rate')) {
        return makeJsonResponse('<!doctype html>', true, 200, 'text/html');
      }
      if (url.includes('ponn.in')) {
        return makeJsonResponse({
          date: getTodayISTDateKey(),
          rates: { k22: { per_gram: 12040 }, k24: { per_gram: 13135 } },
        });
      }
      if (url.includes('api.gold-api.com/price/XAU/INR')) {
        return makeJsonResponse({ price: 348000 });
      }
      throw new Error('unexpected URL ' + url);
    }) as any,
  });
  assert(
    fromBoard.rate22KPerGram === 12040 && fromBoard.sourceProvider === 'india-22k-board',
    'ignores HTML SPA fallback on /api/gold-rate and cross-validates direct India board'
  );

  // 4C. Direct board fails -> uses XAU/USD * open.er-api.com USD/INR spot fallback
  const fromUsdFx = await fetchLiveIndiaGoldRate({
    skipServerApi: true,
    fetchImpl: (async (url: string) => {
      if (url.includes('ponn.in')) return makeJsonResponse({}, false, 503);
      if (url.includes('price/XAU/INR')) return makeJsonResponse({}, false, 500);
      if (url === 'https://api.gold-api.com/price/XAU') return makeJsonResponse({ price: 3760 });
      if (url.includes('open.er-api.com')) return makeJsonResponse({ rates: { INR: 92.65 } });
      throw new Error('unexpected fallback');
    }) as any,
  });
  assert(
    fromUsdFx.sourceProvider === 'gold-api-usd+er-api' && isValid22KRate(fromUsdFx.rate22KPerGram),
    `falls back to XAU/USD * USD/INR calculation (got ₹${fromUsdFx.rate22KPerGram}/g)`
  );

  // 4D. USD+FX fails -> uses fawazahmed0 jsDelivr mirror
  const fromFawaz = await fetchLiveIndiaGoldRate({
    skipServerApi: true,
    fetchImpl: (async (url: string) => {
      if (url.includes('cdn.jsdelivr.net')) return makeJsonResponse({ xau: { inr: 349000 } });
      return makeJsonResponse({}, false, 503);
    }) as any,
  });
  assert(
    fromFawaz.sourceProvider === 'fawazahmed0-jsdelivr' && isValid22KRate(fromFawaz.rate22KPerGram),
    `falls back to fawazahmed0 jsDelivr CDN (got ₹${fromFawaz.rate22KPerGram}/g)`
  );

  // 4E. All feeds fail -> rejects cleanly
  let allFailed = false;
  try {
    await fetchLiveIndiaGoldRate({
      skipServerApi: true,
      fetchImpl: (async () => makeJsonResponse({}, false, 503)) as any,
    });
  } catch {
    allFailed = true;
  }
  assert(allFailed, 'throws clean error when every online provider is unreachable');

  // ── 5. GoldLoanService Day-by-Day Rollover, LTV Preservation & Manual Override ──
  const ls = (globalThis as any).localStorage;
  ls.clear();
  // Seed undated legacy rate with custom 65% LTV (matching Admin setup)
  ls.setItem(
    'glf_gold_rate_master_v1',
    JSON.stringify({
      daily22KRatePerGram: 12010,
      maxPermittedLtvPercent: 65,
      updatedAt: '08/12/2026 09:00 am',
      updatedByAdminName: 'Administrator',
    })
  );

  const service = new GoldLoanService();
  let eventCount = 0;
  const onEvent = () => {
    eventCount++;
  };
  (globalThis as any).window?.addEventListener?.(GOLD_RATE_UPDATED_EVENT, onEvent);

  const day1MorningMs = Date.parse('2026-12-09T04:00:00Z'); // 09:30 AM IST Dec 9
  const day1Fetcher = async (): Promise<LiveGoldRateQuote> => {
    const derivedRates = deriveCaratRatesFrom22K(12085);
    return {
      rate22KPerGram: derivedRates.rate22K,
      rate24KPerGram: derivedRates.rate24K,
      rate20KPerGram: derivedRates.rate20K,
      rate18KPerGram: derivedRates.rate18K,
      rateDate: '2026-12-09',
      sourceLabel: 'Live Online (India 22K Bullion)',
      sourceProvider: 'india-22k-board',
      syncedAtIso: new Date(day1MorningMs).toISOString(),
    };
  };

  const syncDay1 = await service.ensureDailyGoldRateSynced({ nowMs: day1MorningMs, fetcher: day1Fetcher });
  assert(
    syncDay1.updated === true &&
      syncDay1.rateMaster.daily22KRatePerGram === 12085 &&
      syncDay1.rateMaster.maxPermittedLtvPercent === 65 &&
      syncDay1.rateMaster.mode === 'AUTO_LIVE' &&
      syncDay1.rateMaster.rateDate === '2026-12-09',
    'auto-syncs undated rate on Day 1 while preserving 65% LTV'
  );
  assert(eventCount >= 1, 'dispatches GOLD_RATE_UPDATED_EVENT on rate sync');

  // Within 15 min -> skips cleanly
  const syncDay1Soon = await service.ensureDailyGoldRateSynced({
    nowMs: day1MorningMs + 5 * 60 * 1000,
    fetcher: day1Fetcher,
  });
  assert(
    syncDay1Soon.updated === false && syncDay1Soon.skippedReason === 'fresh',
    'skips redundant sync within 15-minute intraday window'
  );

  // After 16 min -> refreshes intraday automatically
  const syncDay1Stale = await service.ensureDailyGoldRateSynced({
    nowMs: day1MorningMs + 16 * 60 * 1000,
    fetcher: async () => ({
      ...(await day1Fetcher()),
      rate22KPerGram: 12110,
      ...(() => {
        const d = deriveCaratRatesFrom22K(12110);
        return { rate24KPerGram: d.rate24K, rate20KPerGram: d.rate20K, rate18KPerGram: d.rate18K };
      })(),
    }),
  });
  assert(
    syncDay1Stale.updated === true && syncDay1Stale.rateMaster.daily22KRatePerGram === 12110,
    'refreshes intraday after 15 minutes when in AUTO_LIVE mode'
  );

  // Admin saves Manual override for today
  const day1AfternoonMs = day1MorningMs + 3 * 60 * 60 * 1000;
  const manualMaster = service.updateRateMaster(12150, 65, 'Aravinth', { nowMs: day1AfternoonMs });
  assert(
    manualMaster.mode === 'MANUAL' &&
      manualMaster.manualOverrideDate === '2026-12-09' &&
      manualMaster.daily22KRatePerGram === 12150,
    'manual Admin save sets MANUAL mode and locks override for today'
  );

  // Auto-sync later today respects Manual override
  const day1NightMs = day1MorningMs + 10 * 60 * 60 * 1000;
  const syncRespectManual = await service.ensureDailyGoldRateSynced({ nowMs: day1NightMs, fetcher: day1Fetcher });
  assert(
    syncRespectManual.updated === false &&
      syncRespectManual.skippedReason === 'manual_today' &&
      service.getRateMaster().daily22KRatePerGram === 12150,
    'auto-sync respects manual Admin rate for remainder of same IST day'
  );

  // Force sync breaks manual lock immediately
  const forcedToday = await service.ensureDailyGoldRateSynced({
    force: true,
    nowMs: day1NightMs,
    fetcher: day1Fetcher,
  });
  assert(
    forcedToday.updated === true && forcedToday.rateMaster.mode === 'AUTO_LIVE' && forcedToday.rateMaster.daily22KRatePerGram === 12085,
    'force: true immediately fetches online live rate despite same-day manual override'
  );

  // Re-lock Manual on Day 1, then advance to Day 2 IST -> automatically resumes AUTO_LIVE!
  service.updateRateMaster(12150, 65, 'Aravinth', { nowMs: day1NightMs });
  const day2MorningMs = Date.parse('2026-12-10T03:35:00Z'); // 09:05 AM IST Dec 10
  const syncDay2 = await service.ensureDailyGoldRateSynced({
    nowMs: day2MorningMs,
    fetcher: async () => {
      const d = deriveCaratRatesFrom22K(12240);
      return {
        rate22KPerGram: d.rate22K,
        rate24KPerGram: d.rate24K,
        rate20KPerGram: d.rate20K,
        rate18KPerGram: d.rate18K,
        rateDate: '2026-12-10',
        sourceLabel: 'Live Online (India 22K Bullion)',
        sourceProvider: 'india-22k-board',
        syncedAtIso: new Date(day2MorningMs).toISOString(),
      };
    },
  });
  assert(
    syncDay2.updated === true &&
      syncDay2.rateMaster.daily22KRatePerGram === 12240 &&
      syncDay2.rateMaster.mode === 'AUTO_LIVE' &&
      syncDay2.rateMaster.rateDate === '2026-12-10' &&
      syncDay2.rateMaster.maxPermittedLtvPercent === 65,
    'Day 2 IST automatically resumes online auto-sync over yesterday manual override'
  );

  const history = service.getRateHistory();
  assert(
    history.length === 2 &&
      history[0].dateKey === '2026-12-10' &&
      history[0].rate22KPerGram === 12240 &&
      history[1].dateKey === '2026-12-09' &&
      history[1].rate22KPerGram === 12150,
    `stores day-by-day history newest-first (${history.map((h) => `${h.dateKey}:${h.rate22KPerGram}`).join(', ')})`
  );

  // Purity formula follows updated 22K rate dynamically
  assert(
    service.getRateForPurity('22K') === 12240 &&
      service.getRateForPurity('24K') === deriveCaratRatesFrom22K(12240).rate24K &&
      service.getRateForPurity('18K') === deriveCaratRatesFrom22K(12240).rate18K,
    'getRateForPurity calculates 24K/22K/18K cleanly from latest synced rate'
  );

  // Offline / fetch failure retains previous valid rate cleanly
  const day3MorningMs = Date.parse('2026-12-11T03:35:00Z');
  const offlineDay3 = await service.ensureDailyGoldRateSynced({
    nowMs: day3MorningMs,
    fetcher: async () => {
      throw new Error('Network offline');
    },
  });
  assert(
    offlineDay3.updated === false &&
      Boolean(offlineDay3.error) &&
      service.getRateMaster().daily22KRatePerGram === 12240,
    'retains previous valid rate safely when online feeds fail'
  );

  // Disabling autoUpdateDaily skips auto-sync
  service.setAutoUpdateDaily(false);
  const pausedCheck = shouldAutoSyncGoldRate(service.getRateMaster(), day3MorningMs);
  assert(
    pausedCheck.shouldSync === false && pausedCheck.reason === 'auto_disabled',
    'disabling autoUpdateDaily pauses automatic sync cleanly'
  );

  // ── 7. Gobichettipalayam (Erode, TN) Regional Live Market & Auto-Upgrade ──
  const gobiApiQuote = await fetchLiveIndiaGoldRate({
    fetchImpl: (async (url: string) => {
      if (String(url).startsWith('/api/gold-rate')) {
        return makeJsonResponse({
          ok: true,
          rate22KPerGram: 11775,
          rate24KPerGram: 12846,
          rateDate: '2026-12-14',
          sourceLabel: 'Gobichettipalayam (Erode, TN) Live Market',
          sourceProvider: 'bankbazaar-erode-tn',
          marketLocation: 'Gobichettipalayam, TN',
        });
      }
      return makeJsonResponse({}, false, 404);
    }) as any,
  });
  assert(
    gobiApiQuote.rate22KPerGram === 11775 &&
      gobiApiQuote.marketLocation === 'Gobichettipalayam, TN' &&
      gobiApiQuote.sourceLabel === 'Gobichettipalayam (Erode, TN) Live Market',
    '/api/gold-rate preserves Gobichettipalayam, TN market location and live label'
  );

  // Legacy non-regional cached rate for same day auto-upgrades once via live global sync
  ls.clear();
  ls.setItem(
    'glf_gold_rate_master_v1',
    JSON.stringify({
      daily22KRatePerGram: 11700,
      maxPermittedLtvPercent: 65,
      mode: 'AUTO_LIVE',
      autoUpdateDaily: true,
      rateDate: '2026-12-14',
      syncedAtIso: '2026-12-14T05:59:00.000Z',
      sourceLabel: 'Live Online (India 22K Bullion)',
      updatedAt: '14/12/2026 11:29 am',
      updatedByAdminName: 'Live Market Auto-Sync',
    })
  );
  const legacyService = new GoldLoanService();
  const prevFetch = (globalThis as any).fetch;
  (globalThis as any).fetch = async (url: string) => {
    if (String(url).startsWith('/api/gold-rate')) {
      return makeJsonResponse({
        ok: true,
        rate22KPerGram: 11775,
        rate24KPerGram: 12846,
        rateDate: '2026-12-14',
        sourceLabel: 'Gobichettipalayam (Erode, TN) Live Market',
        sourceProvider: 'bankbazaar-erode-tn',
        marketLocation: 'Gobichettipalayam, TN',
      });
    }
    throw new Error(`Unexpected fetch URL: ${url}`);
  };
  try {
    const upgradeRes = await legacyService.ensureDailyGoldRateSynced({
      nowMs: Date.parse('2026-12-14T06:00:00Z'),
    });
    assert(
      upgradeRes.updated === true &&
        upgradeRes.rateMaster.daily22KRatePerGram === 11775 &&
        upgradeRes.rateMaster.marketLocation === 'Gobichettipalayam, TN' &&
        upgradeRes.rateMaster.sourceLabel === 'Gobichettipalayam (Erode, TN) Live Market',
      'auto-upgrades non-regional cached rate to Gobichettipalayam, TN live market'
    );

    const repeatCheck = await legacyService.ensureDailyGoldRateSynced({
      nowMs: Date.parse('2026-12-14T06:05:00Z'),
    });
    assert(
      repeatCheck.updated === false && repeatCheck.skippedReason === 'fresh',
      'subsequent sync on same day does not refetch once Gobichettipalayam, TN is cached'
    );
  } finally {
    (globalThis as any).fetch = prevFetch;
  }

  (globalThis as any).window?.removeEventListener?.(GOLD_RATE_UPDATED_EVENT, onEvent);

  console.log(`\n=== ${passed} passed, ${failed} failed ===`);
  process.exit(failed ? 1 : 0);
}

main().catch((err) => {
  console.error('Unhandled test error:', err);
  process.exit(1);
});
