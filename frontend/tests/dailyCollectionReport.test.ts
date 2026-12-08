// Regression tests for unified Daily Collection Report across Group, Business & Gold loans:
// date-stamped storage, Indian D/M/Y parsing, daily/group/collector summaries, branch isolation & cloud sync.
declare const process: any;

import { state, supabase } from './fakes/supabase';
import {
  saveMonitoredCollections,
  fetchMonitoredCollectionsFromSupabase,
  subscribeToLiveCollectionUpdates,
  type MonitoredCollection,
} from '../src/services/monitoringDataService';
import { getTodayStr } from '../src/services/gpsAttendanceService';
import { businessLoanService } from '../src/services/businessLoanService';
import { goldLoanService } from '../src/services/goldLoanService';
import {
  getDailyCollectionReport,
  getCollectionReport,
  normalizeCollectionDateToYmd,
} from '../src/services/reportsDataService';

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

const COLLECTION_KEY = 'glf_monitored_collections_master';
const GROUPS_KEY = 'glf_collection_groups_master';
const CUSTOMERS_KEY = 'glf_monitored_customers_master';
const BRANCHES_KEY = 'golden_leaf_branches_master';

const BR_GOBI = 'BR-6805';
const BR_SATHY = 'BR-6806';

function seedBranchesGroupsAndCustomers() {
  const now = new Date().toISOString();
  localStorage.setItem(
    BRANCHES_KEY,
    JSON.stringify([
      {
        id: BR_GOBI,
        companyId: 'GLF-COMP-01',
        code: BR_GOBI,
        name: 'GOBI MAIN BRANCH',
        address: 'Main Road',
        city: 'Gobichettipalayam',
        state: 'Tamil Nadu',
        pincode: '638452',
        phone: '9876543210',
        email: 'gobi@goldenleaf.finance',
        geoLocation: { latitude: 11.454, longitude: 77.442 },
        geofenceRadius: 200,
        status: 'active',
        isDeleted: false,
        createdAt: now,
        updatedAt: now,
      },
      {
        id: BR_SATHY,
        companyId: 'GLF-COMP-01',
        code: BR_SATHY,
        name: 'SATHYAMANGALAM',
        address: 'Bazaar Street',
        city: 'Sathyamangalam',
        state: 'Tamil Nadu',
        pincode: '638401',
        phone: '9876543299',
        email: 'sathy@goldenleaf.finance',
        geoLocation: { latitude: 11.505, longitude: 77.238 },
        geofenceRadius: 200,
        status: 'active',
        isDeleted: false,
        createdAt: now,
        updatedAt: now,
      },
    ])
  );

  localStorage.setItem(
    GROUPS_KEY,
    JSON.stringify([
      { id: 'GRP-101', name: 'Kaveri Women SHG', branchId: BR_GOBI, branchName: 'GOBI MAIN BRANCH' },
      { id: 'GRP-102', name: 'Bhavani Artisans Group', branchId: BR_GOBI, branchName: 'GOBI MAIN BRANCH' },
    ])
  );

  localStorage.setItem(
    CUSTOMERS_KEY,
    JSON.stringify([
      {
        id: 'CUST-001',
        name: 'Selvi Natarajan',
        phone: '9876500001',
        groupId: 'GRP-101',
        groupName: 'Kaveri Women SHG',
        branchId: BR_GOBI,
        branchName: 'GOBI MAIN BRANCH',
        status: 'Active',
        history: [],
      },
      {
        id: 'CUST-002',
        name: 'Mala Sengodan',
        phone: '9876500002',
        groupId: 'GRP-102',
        groupName: 'Bhavani Artisans Group',
        branchId: BR_GOBI,
        branchName: 'GOBI MAIN BRANCH',
        status: 'Active',
        history: [],
      },
    ])
  );
}

async function seedCloudBusinessAndGoldCollections(todayYmd: string) {
  state.rows = [
    {
      collection: 'business_loans',
      id: 'BL-GOBI-1',
      is_deleted: false,
      updated_at: new Date().toISOString(),
      data: {
        id: 'BL-GOBI-1',
        branchId: BR_GOBI,
        branchName: 'GOBI MAIN BRANCH',
        originatingCroId: 'EMP-007',
        originatingCroName: 'SARAVANAN',
        status: 'ACTIVE_COLLECTING',
        customerName: 'Manikandan',
        businessName: 'Velan Grocery',
        exactEmiPerPeriod: 500,
        pendingOutstandingBalance: 15000,
        collections: [
          {
            id: 'BLC-1',
            loanId: 'BL-GOBI-1',
            receiptNo: 'GLF-BL-101',
            collectionType: 'STANDARD',
            amountPaid: 1500,
            installmentsCovered: 3,
            collectionDate: '8/12/2026, 3:20:00 pm',
            collectedByCroId: 'EMP-007',
            collectedByCroName: 'SARAVANAN',
            paymentMode: 'UPI',
          },
          {
            id: 'BLC-DUP',
            loanId: 'BL-GOBI-1',
            receiptNo: 'RCP-DUP-999',
            collectionType: 'STANDARD',
            amountPaid: 1000,
            installmentsCovered: 2,
            collectionDate: '05 Dec 2026',
            collectedByCroId: 'EMP-007',
            collectedByCroName: 'SARAVANAN',
            paymentMode: 'CASH',
          },
        ],
      },
    },
    {
      collection: 'gold_loans',
      id: 'GL-GOBI-1',
      is_deleted: false,
      updated_at: new Date().toISOString(),
      data: {
        id: 'GL-GOBI-1',
        branchId: BR_GOBI,
        branchName: 'GOBI MAIN BRANCH',
        customerName: 'Lakshmi Devi',
        tamperProofPacketSerialNo: 'PKT-2026-09',
        monthlyInterestAmount: 1200,
        status: 'REDEEMED_PACKET_RELEASED',
        interestPayments: [
          {
            id: 'GINT-1',
            receiptNo: 'GLF-GL-201',
            paymentDate: '02/12/2026, 11:15:00 am',
            periodCoveredMonth: 'Dec 2026',
            interestAmountPaid: 1200,
            collectedBy: 'Abirami',
            paymentMode: 'BANK_TRANSFER',
          },
        ],
        redemption: {
          redemptionDate: `${todayYmd}T14:30:00`,
          totalPrincipalPaid: 20000,
          exactDayAccruedInterestPaid: 600,
          totalSettledAmount: 20600,
          receiptNo: 'GLF-REDM-301',
          releasedByBranchManager: 'Murugan',
        },
      },
    },
  ];

  await businessLoanService.syncFromSupabase();
  await goldLoanService.syncFromSupabase();
}

async function runGroup1MultiVerticalAggregationAndDateParsing() {
  console.log('\n--- Group 1: Multi-vertical aggregation, Indian D/M/Y parsing & dedup ---');
  state.rows = [];
  state.requests = [];
  localStorage.removeItem(COLLECTION_KEY);
  seedBranchesGroupsAndCustomers();

  assert(
    normalizeCollectionDateToYmd('8/12/2026, 3:20:00 pm') === '2026-12-08',
    'parses Indian D/M/YYYY hh:mm:ss pm without swapping day & month'
  );
  assert(
    normalizeCollectionDateToYmd('02/12/2026, 11:15:00 am') === '2026-12-02',
    'parses padded DD/MM/YYYY cleanly'
  );
  assert(
    normalizeCollectionDateToYmd('05 Dec 2026') === '2026-12-05',
    'parses DD MMM YYYY cleanly'
  );

  const todayYmd = getTodayStr();
  await seedCloudBusinessAndGoldCollections(todayYmd);

  const monitoredSeed: MonitoredCollection[] = [
    {
      id: 'COL-GL-01',
      customerId: 'CUST-001',
      customerName: 'Selvi Natarajan',
      branchId: BR_GOBI,
      branchName: 'GOBI MAIN BRANCH',
      areaRoute: 'Route A',
      groupId: 'GRP-101', // groupName intentionally omitted to test groupId fallback lookup
      loanId: 'LN-GL-01',
      expectedAmount: 2500,
      collectedAmount: 2500,
      pendingAmount: 0,
      agentName: 'KANTHAN',
      agentId: 'EMP-001',
      date: '2026-12-01',
      time: '09:40 AM',
      status: 'collected',
      paymentMode: 'Cash Collection',
      receiptNumber: 'RCP-2026-1001',
    },
    {
      id: 'COL-GL-02',
      customerId: 'CUST-002', // neither groupId nor groupName -> tests customer lookup
      customerName: 'Mala Sengodan',
      branchId: BR_GOBI,
      branchName: 'GOBI MAIN BRANCH',
      areaRoute: 'Route B',
      loanId: 'LN-GL-02',
      expectedAmount: 3000,
      collectedAmount: 3000,
      pendingAmount: 0,
      agentName: 'KANTHAN',
      agentId: 'EMP-001',
      date: '2026-12-08',
      time: '10:30 AM',
      status: 'advance',
      paymentMode: 'UPI Collection',
      receiptNumber: 'RCP-2026-1002',
    },
    {
      id: 'COL-GL-DUP-RECEIPT',
      customerId: 'CUST-001',
      customerName: 'Duplicate Receipt Check',
      branchId: BR_GOBI,
      branchName: 'GOBI MAIN BRANCH',
      areaRoute: 'Route A',
      groupName: 'Kaveri Women SHG',
      loanId: 'LN-GL-09',
      expectedAmount: 1000,
      collectedAmount: 1000,
      pendingAmount: 0,
      agentName: 'KANTHAN',
      date: '2026-12-05',
      time: '11:00 AM',
      status: 'collected',
      paymentMode: 'Cash',
      receiptNumber: 'RCP-DUP-999', // shares receipt with BLC-DUP; dedup must keep only 1
    },
    {
      id: 'COL-SATHY-01',
      customerId: 'CUST-S1',
      customerName: 'Rani Sathy',
      branchId: BR_SATHY,
      branchName: 'SATHYAMANGALAM',
      areaRoute: 'Sathy West',
      groupName: 'Sathy Greens SHG',
      loanId: 'LN-S1',
      expectedAmount: 4000,
      collectedAmount: 4000,
      pendingAmount: 0,
      agentName: 'KAVIN',
      agentId: 'EMP-002',
      date: '2026-12-05',
      time: '10:00 AM',
      status: 'collected',
      paymentMode: 'Cash',
      receiptNumber: 'RCP-SATHY-01',
    },
  ];
  saveMonitoredCollections(monitoredSeed);

  const report = getDailyCollectionReport({
    mode: 'month',
    month: '2026-12',
    branchId: BR_GOBI,
    sortOrder: 'asc',
  });

  const verticals = new Set(report.rows.map((r) => r.loanVertical));
  assert(
    verticals.has('Group Loan') && verticals.has('Business Loan') && verticals.has('Gold Loan'),
    'aggregates Group Loan, Business Loan, and Gold Loan collections together'
  );

  const selvi = report.rows.find((r) => r.receiptNumber === 'RCP-2026-1001');
  const mala = report.rows.find((r) => r.receiptNumber === 'RCP-2026-1002');
  assert(
    selvi?.groupName === 'Kaveri Women SHG' && mala?.groupName === 'Bhavani Artisans Group',
    'resolves groupName from groupId and customer master fallback'
  );

  const dupMatches = report.rows.filter((r) => r.receiptNumber === 'RCP-DUP-999');
  assert(dupMatches.length === 1, `deduplicates identical receipt numbers (got ${dupMatches.length})`);
}

async function runGroup2ChronologicalSummariesAndTotals() {
  console.log('\n--- Group 2: Chronological ordering, daily totals, group & collector summaries ---');

  const asc = getDailyCollectionReport({
    mode: 'month',
    month: '2026-12',
    branchId: BR_GOBI,
    sortOrder: 'asc',
  });

  const datesAsc = asc.dailySummaries.map((d) => d.rawDate);
  const sortedAsc = [...datesAsc].sort((a, b) => a.localeCompare(b));
  assert(
    JSON.stringify(datesAsc) === JSON.stringify(sortedAsc) && datesAsc[0] === '2026-12-01',
    `dailySummaries sorted strictly ascending from Dec 01 (got ${JSON.stringify(datesAsc)})`
  );

  const desc = getDailyCollectionReport({
    mode: 'month',
    month: '2026-12',
    branchId: BR_GOBI,
    sortOrder: 'desc',
  });
  assert(
    JSON.stringify(desc.dailySummaries.map((d) => d.rawDate)) ===
      JSON.stringify([...datesAsc].reverse()),
    'sortOrder="desc" reverses dailySummaries cleanly'
  );

  const dec01Summary = asc.dailySummaries.find((d) => d.rawDate === '2026-12-01');
  const dec02Summary = asc.dailySummaries.find((d) => d.rawDate === '2026-12-02');
  assert(
    dec01Summary?.totalCollected === 2500 &&
      dec01Summary?.cashAmount === 2500 &&
      dec01Summary?.digitalAmount === 0 &&
      dec01Summary?.groupsCovered.includes('Kaveri Women SHG') &&
      dec01Summary?.collectorsActive.includes('KANTHAN'),
    'Dec 01 summary computes exact Cash total (2500), group, and collector'
  );
  assert(
    dec02Summary?.totalCollected === 1200 &&
      dec02Summary?.digitalAmount === 1200 &&
      dec02Summary?.collectorsActive.includes('Abirami'),
    'Dec 02 Gold Loan BANK_TRANSFER counted under digitalAmount (1200) for Abirami'
  );

  const kanthanCol = asc.collectorSummaries.find((c) => c.collectorName === 'KANTHAN');
  assert(
    Boolean(kanthanCol) && kanthanCol!.totalCollected >= 5500 && kanthanCol!.activeDays >= 2,
    'collectorSummaries attributes cumulative amounts and days per collector'
  );

  const todayYmd = getTodayStr();
  if (todayYmd.startsWith('2026-12-')) {
    const todaySum = asc.dailySummaries.find((d) => d.rawDate === todayYmd);
    assert(
      asc.totals.todayCollected === (todaySum?.totalCollected || 0) && asc.totals.todayCollected > 0,
      `totals.todayCollected matches live today sum (${asc.totals.todayCollected})`
    );
  } else {
    assert(asc.totals.todayCollected >= 0, 'totals.todayCollected computed cleanly');
  }
}

async function runGroup3FiltersBranchIsolationAndModes() {
  console.log('\n--- Group 3: Group/Collector filters, branch isolation & period modes ---');

  const byGroup = getDailyCollectionReport({
    mode: 'month',
    month: '2026-12',
    branchId: BR_GOBI,
    groupFilter: 'Bhavani Artisans Group',
  });
  assert(
    byGroup.rows.length === 1 &&
      byGroup.rows[0].customerName === 'Mala Sengodan' &&
      byGroup.availableGroups.includes('Kaveri Women SHG'),
    'groupFilter scopes rows to selected group while preserving availableGroups picker list'
  );

  const byCollector = getDailyCollectionReport({
    mode: 'month',
    month: '2026-12',
    branchId: BR_GOBI,
    collectorFilter: 'Abirami',
  });
  assert(
    byCollector.rows.length === 1 && byCollector.rows[0].collectedBy === 'Abirami',
    'collectorFilter scopes rows to selected collector'
  );

  const sathyOnly = getDailyCollectionReport({
    mode: 'month',
    month: '2026-12',
    branchId: BR_SATHY,
  });
  assert(
    sathyOnly.rows.length === 1 && sathyOnly.rows[0].customerName === 'Rani Sathy',
    'strict branch isolation separates BR-6806 SATHYAMANGALAM from BR-6805'
  );

  const dec01Only = getDailyCollectionReport({
    mode: 'date',
    date: '2026-12-01',
    branchId: BR_GOBI,
  });
  assert(
    dec01Only.startDateLabel === '01 Dec 2026' &&
      dec01Only.endDateLabel === '01 Dec 2026' &&
      dec01Only.rows.every((r) => r.rawDate === '2026-12-01'),
    'specific-date mode filters accurately with matching boundary labels'
  );

  const allReport = getCollectionReport(BR_GOBI);
  assert(
    allReport.length >= 6 && allReport.every((r) => r.branchId === BR_GOBI),
    'getCollectionReport maintains backward compatibility with rich fields'
  );
}

async function runGroup4CloudRoundTripAndReadPurity() {
  console.log('\n--- Group 4: Cloud round-trip sync & strict read-path purity ---');
  state.rows = [];
  state.requests = [];
  localStorage.removeItem(COLLECTION_KEY);
  seedBranchesGroupsAndCustomers();

  const cloudCol1: MonitoredCollection = {
    id: 'COL-CLOUD-1',
    customerId: 'CUST-001',
    customerName: 'Selvi Natarajan',
    branchId: BR_GOBI,
    branchName: 'GOBI MAIN BRANCH',
    areaRoute: 'Route A',
    groupName: 'Kaveri Women SHG',
    loanId: 'LN-C1',
    expectedAmount: 2500,
    collectedAmount: 2500,
    pendingAmount: 0,
    agentName: 'KANTHAN',
    agentId: 'EMP-001',
    date: '2026-12-03',
    time: '09:30 AM',
    status: 'collected',
    paymentMode: 'Cash',
    receiptNumber: 'RCP-CLD-01',
  };
  const cloudCol2: MonitoredCollection = {
    ...cloudCol1,
    id: 'COL-CLOUD-2',
    customerId: 'CUST-002',
    customerName: 'Mala Sengodan',
    groupName: 'Bhavani Artisans Group',
    loanId: 'LN-C2',
    collectedAmount: 3500,
    date: '2026-12-06',
    receiptNumber: 'RCP-CLD-02',
  };

  saveMonitoredCollections([cloudCol1, cloudCol2]);
  // Give fire-and-forget supabase upsert microtask a tick to write into fake state.rows
  await new Promise((r) => setTimeout(r, 20));

  // Clear local collection cache to simulate fresh Admin session
  localStorage.removeItem(COLLECTION_KEY);
  state.requests = [];

  const fetched = await fetchMonitoredCollectionsFromSupabase(true);
  const writesDuringFetch = state.requests.filter((r) => r.op !== 'select');
  assert(writesDuringFetch.length === 0, `fetchMonitoredCollectionsFromSupabase performs 0 writes (got ${writesDuringFetch.length})`);
  assert(fetched.length === 2, `fetches both historical dates cleanly from Supabase (got ${fetched.length})`);

  state.requests = [];
  const report = getDailyCollectionReport({
    mode: 'month',
    month: '2026-12',
    branchId: BR_GOBI,
    sortOrder: 'asc',
  });
  const writesDuringReport = state.requests.filter((r) => r.op !== 'select');
  assert(writesDuringReport.length === 0, `getDailyCollectionReport performs 0 cloud writes (got ${writesDuringReport.length})`);
  assert(
    report.dailySummaries.some((d) => d.rawDate === '2026-12-03' && d.totalCollected === 2500) &&
      report.dailySummaries.some((d) => d.rawDate === '2026-12-06' && d.totalCollected === 3500),
    'Admin cloud sync restores both Dec 03 and Dec 06 daily totals accurately'
  );

  // Realtime safety check when .channel is absent
  const origChannel = (supabase as any).channel;
  let safe = true;
  try {
    (supabase as any).channel = undefined;
    const unsub = subscribeToLiveCollectionUpdates(() => {});
    unsub();
  } catch {
    safe = false;
  } finally {
    (supabase as any).channel = origChannel;
  }
  assert(safe, 'subscribeToLiveCollectionUpdates is safe when supabase.channel is absent');
}

async function main() {
  console.log('\n=== Daily Collection Report Unified Chronological Tests ===');
  await runGroup1MultiVerticalAggregationAndDateParsing();
  await runGroup2ChronologicalSummariesAndTotals();
  await runGroup3FiltersBranchIsolationAndModes();
  await runGroup4CloudRoundTripAndReadPurity();

  console.log(`\n=== ${passed} passed, ${failed} failed ===`);
  process.exit(failed ? 1 : 0);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
