// ──────────────────────────────────────────────────
// Golden Leaf Finance — Configurable FD Booster Rates Test Suite
// Verifies booster defaults, normalization, calculation math, persistence & rollover sync
// ──────────────────────────────────────────────────

declare const process: any;

import { state } from './fakes/supabase';
import { invalidateQueryCache } from '../src/lib/queryCache';
import {
  DEFAULT_BOOSTER_RATES,
  normalizeBoosterRates,
  computeFDReturns,
} from '../src/utils/fdCalculations';
import {
  getBoosterRates,
  updateBoosterRates,
  resetBoosterRates,
  syncBoosterRatesFromCloud,
  bookFixedDeposit,
  rolloverFDRenewal,
} from '../src/services/fdService';

let passed = 0;
let failed = 0;

function assert(condition: boolean, testName: string) {
  if (condition) {
    console.log(`  ✓ ${testName}`);
    passed++;
  } else {
    console.error(`  ✗ FAIL: ${testName}`);
    failed++;
  }
}

async function runSuite() {
  console.log('\n======================================================');
  console.log(' RUNNING FD CONFIGURABLE BOOSTER RATES TEST SUITE');
  console.log('======================================================\n');

  const ls = (globalThis as any).localStorage;
  const win = (globalThis as any).window;
  ls.clear();
  state.rows.length = 0;
  state.requests.length = 0;
  invalidateQueryCache();

  // 1. Default constants
  assert(
    DEFAULT_BOOSTER_RATES.seniorCitizen === 1.0 &&
      DEFAULT_BOOSTER_RATES.staff === 1.0 &&
      DEFAULT_BOOSTER_RATES.renewal === 0.25 &&
      DEFAULT_BOOSTER_RATES.bulkDeposit === 0.25 &&
      DEFAULT_BOOSTER_RATES.bulkDepositThreshold === 1500000,
    'DEFAULT_BOOSTER_RATES matches 1.00 / 1.00 / 0.25 / 0.25 @ 15L defaults'
  );

  // 2. computeFDReturns without boosterRates uses exact defaults (+2.50%)
  const defaultAllBoosters = computeFDReturns({
    principal: 1500000,
    tenureYears: 1,
    scheme: 'non-cumulative',
    payoutFrequency: 'Monthly',
    baseRate: 9.0,
    isSeniorCitizen: true,
    isStaff: true,
    isRenewal: true,
    taxDeclaration: '15H',
  });
  assert(
    defaultAllBoosters.boosterRate === 2.5 && defaultAllBoosters.effectiveRate === 11.5,
    `Default boosters sum cleanly to +2.50% (effective 11.50%, got ${defaultAllBoosters.boosterRate} / ${defaultAllBoosters.effectiveRate})`
  );

  // Below bulk threshold excludes bulk booster
  const belowBulk = computeFDReturns({
    principal: 1499999,
    tenureYears: 1,
    scheme: 'non-cumulative',
    baseRate: 9.0,
    isSeniorCitizen: true,
    taxDeclaration: '15H',
  });
  assert(
    belowBulk.boosterRate === 1.0 && belowBulk.effectiveRate === 10.0,
    'Principal below Rs. 15L does not receive bulk booster'
  );

  // 3. Custom booster rates + zero floating-point drift + disabled (0%) booster
  const customCalc = computeFDReturns({
    principal: 1000000,
    tenureYears: 1,
    scheme: 'cumulative',
    baseRate: 9.0,
    isSeniorCitizen: true,
    isStaff: true,
    isRenewal: true,
    boosterRates: {
      seniorCitizen: 0.75,
      staff: 0.5,
      renewal: 0.4,
      bulkDeposit: 0.35,
      bulkDepositThreshold: 1000000,
    },
    taxDeclaration: '15G',
  });
  assert(
    customCalc.boosterRate === 2.0 && customCalc.effectiveRate === 11.0,
    `Custom booster rates sum cleanly without float drift (booster=${customCalc.boosterRate}, effective=${customCalc.effectiveRate})`
  );

  const floatPrecision = computeFDReturns({
    principal: 1000000,
    tenureYears: 1,
    scheme: 'non-cumulative',
    baseRate: 9.1,
    isSeniorCitizen: true,
    isRenewal: true,
    boosterRates: {
      seniorCitizen: 0.1,
      renewal: 0.2,
      bulkDeposit: 0,
      bulkDepositThreshold: 500000,
    },
    taxDeclaration: '15G',
  });
  assert(
    floatPrecision.boosterRate === 0.3 && floatPrecision.effectiveRate === 9.4,
    `Avoids float drift for 0.1 + 0.2 and disables 0% bulk booster (got ${floatPrecision.boosterRate} / ${floatPrecision.effectiveRate})`
  );

  // 4. normalizeBoosterRates clamps, rounds, and falls back safely
  const normalized = normalizeBoosterRates({
    seniorCitizen: -2,
    staff: 15,
    renewal: 0.3333,
    bulkDeposit: Number.NaN,
    bulkDepositThreshold: -500,
  });
  assert(
    normalized.seniorCitizen === 0 &&
      normalized.staff === 10 &&
      normalized.renewal === 0.33 &&
      normalized.bulkDeposit === DEFAULT_BOOSTER_RATES.bulkDeposit &&
      normalized.bulkDepositThreshold === DEFAULT_BOOSTER_RATES.bulkDepositThreshold,
    'normalizeBoosterRates clamps [0,10], rounds to 2 decimals, and preserves fallbacks'
  );

  // 5. Persistence & event dispatch
  assert(
    getBoosterRates().seniorCitizen === 1.0 && getBoosterRates().bulkDepositThreshold === 1500000,
    'getBoosterRates() returns defaults when localStorage is empty'
  );

  let updatedEventCount = 0;
  let lastEventDetail: any = null;
  const listener = (ev: any) => {
    updatedEventCount++;
    lastEventDetail = ev?.detail;
  };
  win.addEventListener('glf_fd_boosters_updated', listener);

  const savedCustom = updateBoosterRates({
    seniorCitizen: 1.25,
    staff: 0.75,
    renewal: 0.5,
    bulkDeposit: 0.4,
    bulkDepositThreshold: 1000000,
  });
  win.removeEventListener('glf_fd_boosters_updated', listener);

  assert(
    updatedEventCount === 1 &&
      lastEventDetail?.seniorCitizen === 1.25 &&
      getBoosterRates().seniorCitizen === 1.25 &&
      getBoosterRates().bulkDepositThreshold === 1000000,
    'updateBoosterRates() persists to localStorage and dispatches glf_fd_boosters_updated'
  );
  assert(
    savedCustom.staff === 0.75 && savedCustom.renewal === 0.5 && savedCustom.bulkDeposit === 0.4,
    'updateBoosterRates() merges and returns normalized values'
  );

  // Cloud sync purity & hydration check
  ls.removeItem('glf_fd_booster_rates_cache_v1');
  state.rows.length = 0;
  invalidateQueryCache();
  state.rows.push({
    collection: 'system_settings',
    id: 'fd_booster_rates',
    data: { seniorCitizen: 1.5, renewal: 0.6 },
    is_deleted: false,
    updated_at: new Date().toISOString(),
  });
  let syncEvents = 0;
  const syncListener = () => {
    syncEvents++;
  };
  win.addEventListener('glf_fd_boosters_updated', syncListener);
  const synced = await syncBoosterRatesFromCloud();
  win.removeEventListener('glf_fd_boosters_updated', syncListener);
  assert(
    synced.seniorCitizen === 1.5 &&
      synced.renewal === 0.6 &&
      getBoosterRates().seniorCitizen === 1.5 &&
      syncEvents === 0,
    'syncBoosterRatesFromCloud() hydrates cache quietly without dispatching reload events'
  );

  // 6. rolloverFDRenewal applies saved custom booster rates
  updateBoosterRates({
    seniorCitizen: 1.25,
    staff: 0.5,
    renewal: 0.6,
    bulkDeposit: 0.4,
    bulkDepositThreshold: 1000000,
  });
  const baseFD = await bookFixedDeposit({
    companyId: 'company_main',
    branchId: 'BR-01',
    branchName: 'Main Branch',
    investorId: 'GLF-CUST-0001',
    investorName: 'TEST DEPOSITOR',
    investorMobile: '9999999999',
    investorPan: 'ABCDE1234F',
    holdingPattern: 'Single Holder',
    scheme: 'cumulative',
    payoutFrequency: 'At Maturity',
    payoutDate: 'Anniversary',
    principal: 500000,
    tenureYears: 1,
    tenureMonths: 0,
    tenureDays: 0,
    totalDays: 365,
    baseRate: 9.0,
    boosterRate: 1.25,
    effectiveRate: 10.25,
    isSeniorCitizen: true,
    isStaff: false,
    isRenewal: false,
    valueDate: '2026-12-08',
    maturityDate: '2027-12-08',
    periodicPayoutAmount: 0,
    totalGrossInterest: 53000,
    tdsStatus: '15H',
    estimatedTDS: 0,
    netMaturityValue: 553000,
    fundingMode: 'NEFT',
    utrNumber: 'UTR-ROLL-01',
    paymentDate: '2026-12-08',
    nominee: { fullName: 'NOMINEE TEST', relationship: 'Spouse', dob: '1980-01-01' },
    maturityInstruction: 'Auto-Renew Principal + Interest',
  });
  const renewedFD = await rolloverFDRenewal(baseFD.id, 'Principal Only', 'Admin');
  // Expected: custom seniorCitizen (1.25) + custom renewal (0.60) = 1.85 booster => 10.85 effective
  assert(
    renewedFD.boosterRate === 1.85 && renewedFD.effectiveRate === 10.85,
    `rolloverFDRenewal() uses saved custom booster rates (got booster=${renewedFD.boosterRate}, effective=${renewedFD.effectiveRate})`
  );

  // Reset restores defaults
  const restored = resetBoosterRates();
  assert(
    restored.seniorCitizen === 1.0 &&
      restored.staff === 1.0 &&
      restored.renewal === 0.25 &&
      restored.bulkDeposit === 0.25 &&
      restored.bulkDepositThreshold === 1500000,
    'resetBoosterRates() restores system defaults'
  );

  console.log('\n------------------------------------------------------');
  console.log(` RESULTS: ${passed} passed, ${failed} failed`);
  console.log('------------------------------------------------------\n');

  if (failed > 0) {
    process.exit(1);
  }
}

runSuite().catch((err) => {
  console.error(err);
  process.exit(1);
});
