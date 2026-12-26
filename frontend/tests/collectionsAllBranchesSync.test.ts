// ──────────────────────────────────────────────────
// Test Suite: Collections All Branches Selection, Sync, Canonical Deduplication,
// Real-Time Consolidation, Error Handling, Notifications & Backend Scope Security
// ──────────────────────────────────────────────────

import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const storeMap = new Map<string, string>();
const sessionMap = new Map<string, string>();

const makeStorage = (map: Map<string, string>) => ({
  getItem: (k: string) => (map.has(k) ? map.get(k)! : null),
  setItem: (k: string, v: string) => {
    map.set(k, String(v));
  },
  removeItem: (k: string) => {
    map.delete(k);
  },
  clear: () => {
    map.clear();
  },
  key: (idx: number) => Array.from(map.keys())[idx] ?? null,
  get length() {
    return map.size;
  },
});

const localMock = makeStorage(storeMap);
const sessionMock = makeStorage(sessionMap);
const dispatchedEvents: Array<{ type: string; detail: unknown }> = [];

(globalThis as any).localStorage = localMock;
(globalThis as any).sessionStorage = sessionMock;
(globalThis as any).CustomEvent = class MockCustomEvent<T = unknown> {
  type: string;
  detail: T;
  constructor(type: string, init?: { detail?: T }) {
    this.type = type;
    this.detail = init?.detail as T;
  }
};
(globalThis as any).window = {
  localStorage: localMock,
  sessionStorage: sessionMock,
  dispatchEvent: (ev: any) => {
    dispatchedEvents.push({ type: ev?.type, detail: ev?.detail });
    return true;
  },
  addEventListener: () => {},
  removeEventListener: () => {},
  location: { pathname: '/collections', search: '', hash: '' },
};

function makeRes() {
  const res: any = {
    statusCode: 200,
    body: null,
    status(code: number) {
      this.statusCode = code;
      return this;
    },
    json(payload: any) {
      this.body = payload;
      return this;
    },
  };
  return res;
}

function getIsoDate(offsetDays = 0): string {
  const d = new Date();
  d.setDate(d.getDate() + offsetDays);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

async function main() {
  const { useAuthStore } = await import('../src/store/authStore');
  const { useUIStore } = await import('../src/store/uiStore');
  const {
    getStoredBranches,
    invalidateBranchesCache,
    reconcileCanonicalBranches,
  } = await import('../src/services/branchService');
  const {
    fetchCollectionsRegisterForScope,
    getMonitoredCollections,
    saveMonitoredCollections,
  } = await import('../src/services/monitoringDataService');
  const {
    getBranchDisplayText,
    getBranchScopeCacheKey,
    isAllBranchesValue,
    resolveBranchViewMode,
    resolveEffectiveBranchId,
    resolvePhysicalOperatingBranchId,
  } = await import('../src/utils/branchScope');
  const backendControllerPath = '../../backend/src/controllers/loanBranchController';
  const {
    createCollectionEntryGuardHandler,
    listCollectionsByScopeHandler,
    seedCollectionRecordsForTest,
  } = await import(/* @vite-ignore */ backendControllerPath);

  let passed = 0;

  // ── SCENARIO 1 & 2: HR Role Login Defaults to All Branches Without Overwriting homeBranchId ──
  {
    storeMap.clear();
    sessionMap.clear();
    dispatchedEvents.length = 0;

    const hrUser: any = {
      uid: 'hr-vinayagam',
      employeeId: 'EMP-HR-001',
      email: 'vinayagam@goldenleaf.in',
      displayName: 'VINAYAGAM',
      customClaims: {
        role: 'hr_payroll_manager',
        homeBranchId: 'BR-6805',
        homeBranchName: 'GOBI MAIN BRANCH',
        branchId: 'BR-6805',
        branchName: 'GOBI MAIN BRANCH',
        companyId: 'default',
      },
    };

    useAuthStore.getState().setUser(hrUser);
    const updatedUser = useAuthStore.getState().user;

    assert.equal(
      useUIStore.getState().selectedBranchId,
      'all',
      'HR login must default selectedBranchId to "all" consolidated view'
    );
    assert.equal(
      updatedUser?.customClaims?.homeBranchId,
      'BR-6805',
      'Physical homeBranchId must stay separated from viewing scope'
    );
    assert.equal(
      resolveEffectiveBranchId('all', updatedUser),
      'all',
      'resolveEffectiveBranchId must retain "all" and never revert to GOBI MAIN BRANCH'
    );
    assert.equal(resolveBranchViewMode('all', updatedUser), 'ALL');
    assert.equal(
      resolvePhysicalOperatingBranchId('all', updatedUser),
      '',
      'All Branches must never be used as a physical write branchId'
    );
    assert.equal(getBranchDisplayText('all', undefined, updatedUser), 'All Branches');
    passed += 1;
  }

  // ── SCENARIO 3, 4 & 5: Switch Single Branch -> Switch Back to All Branches -> Page Refresh Persistence ──
  {
    const resGobi = useAuthStore.getState().switchActiveBranch('BR-6805', 'GOBI MAIN BRANCH') as any;
    assert.equal(resGobi?.branchId, 'BR-6805');
    assert.equal(resGobi?.changed, true);
    assert.equal(useUIStore.getState().selectedBranchId, 'BR-6805');
    assert.equal(resolveBranchViewMode(useUIStore.getState().selectedBranchId, useAuthStore.getState().user), 'SINGLE');

    // Switch back to All Branches
    const resAll = useAuthStore.getState().switchActiveBranch('all', 'All Branches') as any;
    assert.equal(resAll?.branchId, 'all');
    assert.equal(resAll?.changed, true);
    assert.equal(useUIStore.getState().selectedBranchId, 'all');
    assert.equal(sessionMock.getItem('glf_selected_branch_id'), 'all');
    assert.equal(localMock.getItem('glf_selected_branch_id'), 'all');

    // Simulate clicking 'all' again repeatedly: changed must be false (no redundant event/notification spam)
    const beforeEventCount = dispatchedEvents.length;
    const resRepeat = useAuthStore.getState().switchActiveBranch('all', 'All Branches') as any;
    assert.equal(resRepeat?.changed, false, 'Repeated selection of active All Branches must be idempotent');
    assert.equal(dispatchedEvents.length, beforeEventCount, 'Must not re-dispatch branch switch events when unchanged');

    // Simulate page refresh retention
    const persistedScope = sessionMock.getItem('glf_selected_branch_id') || localMock.getItem('glf_selected_branch_id');
    assert.equal(persistedScope, 'all', 'All Branches viewing selection must persist across page refreshes');
    passed += 1;
  }

  // ── SCENARIO 6: Canonical Branch Reconciliation & Zero Duplicate Branch Codes/Keys ──
  {
    invalidateBranchesCache();
    const noisyBranches: any[] = [
      { id: 'BR-01', code: 'GL-BR-001', name: 'Main Branch - Anna Nagar', city: 'Chennai', status: 'Active' },
      { id: 'B1', code: 'GL-BR-001', name: 'Main Branch - Anna Nagar', city: 'Chennai', status: 'Active' },
      { id: 'BR-0462', code: '', name: 'GOBI MAIN BRANCH', city: 'Gobichettipalayam', status: 'Active' },
      { id: 'BR-6805', code: 'GL-BR-002', name: 'GOBI MAIN BRANCH', city: 'Gobichettipalayam', status: 'Active' },
      { id: 'BR-03', code: 'GL-BR-003', name: 'SATHYAMANGALAM', city: 'Sathyamangalam', status: 'Active' },
      { id: 'BR-04', code: 'GL-BR-004', name: 'KARUR BRANCH', city: 'Karur', status: 'Active' },
    ];
    localMock.setItem('golden_leaf_branches_master', JSON.stringify(noisyBranches));
    invalidateBranchesCache();

    const reconciled = reconcileCanonicalBranches(noisyBranches);
    const stored = getStoredBranches();
    assert.equal(reconciled.length, 4, 'Legacy duplicate aliases must deduplicate cleanly to 4 unique branches');
    assert.equal(stored.length, 4);

    const ids = new Set(stored.map((b) => b.id));
    const codes = new Set(stored.map((b) => b.code));
    assert.equal(ids.size, stored.length, 'Branch IDs must be strictly unique (zero duplicate React keys)');
    assert.equal(codes.size, stored.length, 'Branch codes must be strictly unique');

    const gobi = stored.find((b) => b.name === 'GOBI MAIN BRANCH');
    assert.equal(gobi?.id, 'BR-6805');
    assert.equal(gobi?.code, 'GL-BR-002');
    passed += 1;
  }

  // ── SCENARIO 7, 8, 9, 13 & 16: Consolidated Collections Aggregation, Zero Double-Count, Abort Cancellation & Realtime Sync ──
  {
    const todayIso = getIsoDate(0);
    const tomorrowIso = getIsoDate(1);
    const yesterdayIso = getIsoDate(-1);

    const fixtureCollections: any[] = [
      {
        id: 'COL-GOBI-1',
        customerId: 'CUST-G1',
        customerName: 'Murugan S',
        branchId: 'BR-0462', // legacy GOBI alias must reconcile to BR-6805 / GL-BR-002!
        branchName: 'GOBI MAIN BRANCH',
        areaRoute: 'Route A - Gobi West',
        area: 'Gobi West',
        groupId: 'GRP-G1',
        groupName: 'Gobi Jasmine SHG',
        loanId: 'LN-G-001',
        expectedAmount: 1000,
        dueAmount: 1000,
        collectedAmount: 1000,
        pendingAmount: 0,
        agentName: 'Senthil CRO',
        date: todayIso,
        time: '10:15 AM',
        status: 'collected',
        paymentMode: 'Cash',
        receiptNumber: 'RCPT-01',
      },
      // Duplicate ID entry to verify zero double-counting
      {
        id: 'COL-GOBI-1',
        customerId: 'CUST-G1',
        customerName: 'Murugan S',
        branchId: 'BR-6805',
        branchName: 'GOBI MAIN BRANCH',
        areaRoute: 'Route A - Gobi West',
        area: 'Gobi West',
        groupId: 'GRP-G1',
        groupName: 'Gobi Jasmine SHG',
        loanId: 'LN-G-001',
        expectedAmount: 1000,
        dueAmount: 1000,
        collectedAmount: 1000,
        pendingAmount: 0,
        agentName: 'Senthil CRO',
        date: todayIso,
        time: '10:15 AM',
        status: 'collected',
        paymentMode: 'Cash',
        receiptNumber: 'RCPT-01',
      },
      {
        id: 'COL-KARUR-1',
        customerId: 'CUST-K1',
        customerName: 'Kavitha R',
        branchId: 'BR-04',
        branchName: 'KARUR BRANCH',
        areaRoute: 'Route B - Karur Central',
        area: 'Karur Central',
        groupId: 'GRP-K1',
        groupName: 'Karur Lotus SHG',
        loanId: 'LN-K-001',
        expectedAmount: 2500,
        dueAmount: 2500,
        collectedAmount: 500,
        pendingAmount: 2000,
        agentName: 'Anand CRO',
        date: todayIso,
        time: '11:00 AM',
        status: 'partial',
        paymentMode: 'UPI',
        receiptNumber: 'RCPT-02',
      },
      {
        id: 'COL-SATHY-1',
        customerId: 'CUST-S1',
        customerName: 'Selvam K',
        branchId: 'BR-03',
        branchName: 'SATHYAMANGALAM',
        areaRoute: 'Route C - Sathy East',
        area: 'Sathy East',
        groupId: 'GRP-S1',
        groupName: 'Sathy Rose SHG',
        loanId: 'LN-S-001',
        expectedAmount: 1500,
        dueAmount: 1500,
        collectedAmount: 0,
        pendingAmount: 1500,
        agentName: 'Kumar CRO',
        date: todayIso,
        time: '11:30 AM',
        status: 'nc',
        delayedDays: 2,
        paymentMode: 'Cash',
        receiptNumber: 'RCPT-03',
      },
      {
        id: 'COL-ANNA-1',
        customerId: 'CUST-A1',
        customerName: 'Deepa V',
        branchId: 'BR-01',
        branchName: 'Main Branch - Anna Nagar',
        areaRoute: 'Route D - Anna Nagar',
        area: 'Anna Nagar',
        groupId: 'GRP-A1',
        groupName: 'Anna Lotus SHG',
        loanId: 'LN-A-001',
        expectedAmount: 1200,
        dueAmount: 1200,
        collectedAmount: 1200,
        pendingAmount: 0,
        agentName: 'Raja CRO',
        date: tomorrowIso,
        time: '09:00 AM',
        status: 'advance',
        paymentMode: 'UPI',
        receiptNumber: 'RCPT-04',
      },
      {
        id: 'COL-KARUR-YEST',
        customerId: 'CUST-K2',
        customerName: 'Malar T',
        branchId: 'BR-04',
        branchName: 'KARUR BRANCH',
        areaRoute: 'Route B - Karur Central',
        area: 'Karur Central',
        groupId: 'GRP-K1',
        groupName: 'Karur Lotus SHG',
        loanId: 'LN-K-002',
        expectedAmount: 800,
        dueAmount: 800,
        collectedAmount: 0,
        pendingAmount: 800,
        agentName: 'Anand CRO',
        date: yesterdayIso,
        time: '04:00 PM',
        status: 'delayed',
        delayedDays: 1,
        paymentMode: 'Cash',
        receiptNumber: 'RCPT-05',
      },
    ];

    saveMonitoredCollections(fixtureCollections);

    const allCols = getMonitoredCollections('all', 'all');
    assert.equal(allCols.length, 5, 'Consolidated All Branches view must deduplicate duplicate collection IDs');
    assert.equal(
      allCols.find((c) => c.id === 'COL-GOBI-1')?.branchCode,
      'GL-BR-002',
      'Canonical branchCode GL-BR-002 must be attached consistently even from legacy BR-0462 records'
    );
    assert.equal(
      getMonitoredCollections('BR-6805', 'all').length,
      1,
      'Single branch GOBI query must only return Gobi records'
    );
    assert.equal(getMonitoredCollections('all', 'today').length, 3);
    assert.equal(getMonitoredCollections('all', 'tomorrow').length, 1);
    assert.equal(getMonitoredCollections('all', 'advance').length, 1);
    assert.equal(getMonitoredCollections('all', 'pending_nc').length, 1);
    assert.equal(getMonitoredCollections('all', 'delay_tracking').length, 2);

    // Distinct cache keys prevent cross-scope data collisions
    assert.notEqual(
      getBranchScopeCacheKey('collections', 'ALL', 'all'),
      getBranchScopeCacheKey('collections', 'SINGLE', 'BR-6805')
    );

    // Async request cancellation when user switches rapidly
    const abortCtrl = new AbortController();
    abortCtrl.abort();
    await assert.rejects(
      () =>
        fetchCollectionsRegisterForScope({
          viewMode: 'ALL',
          branchId: 'all',
          authorizedBranchIds: getStoredBranches().map((b) => b.id),
          signal: abortCtrl.signal,
        }),
      (err: any) => err?.name === 'AbortError'
    );

    // Realtime payment update adds collection across All Branches immediately
    const liveAdded = [
      ...fixtureCollections,
      {
        id: 'COL-GOBI-2',
        customerId: 'CUST-G2',
        customerName: 'Prakash B',
        branchId: 'BR-6805',
        branchName: 'GOBI MAIN BRANCH',
        areaRoute: 'Route A - Gobi East',
        area: 'Gobi East',
        groupId: 'GRP-G1',
        groupName: 'Gobi Jasmine SHG',
        loanId: 'LN-G-002',
        expectedAmount: 2000,
        dueAmount: 2000,
        collectedAmount: 2000,
        pendingAmount: 0,
        agentName: 'Senthil CRO',
        date: todayIso,
        time: '12:00 PM',
        status: 'collected',
        paymentMode: 'UPI',
        receiptNumber: 'RCPT-06',
      },
    ];
    saveMonitoredCollections(liveAdded as any);
    const liveScopeRes = await fetchCollectionsRegisterForScope({
      viewMode: 'ALL',
      branchId: 'all',
      authorizedBranchIds: getStoredBranches().map((b) => b.id),
    });
    assert.equal(liveScopeRes.records.length, 6, 'Realtime saved collection must appear in consolidated scope');

    // ── SCENARIO 14: Toast Deduplication Within Window ──
    const beforeToasts = useUIStore.getState().toasts.length;
    useUIStore.getState().addToast({ type: 'info', title: 'All Branches View', message: 'Loaded 6 records.' });
    useUIStore.getState().addToast({ type: 'info', title: 'All Branches View', message: 'Loaded 6 records.' });
    assert.equal(
      useUIStore.getState().toasts.length,
      beforeToasts + 1,
      'Duplicate toast notifications fired sequentially must be deduplicated cleanly'
    );

    // ── SCENARIO 17 & 18: Backend Consolidated Collections API, Single Branch, Role Isolation & Mutation Guard ──
    seedCollectionRecordsForTest(liveAdded as any);

    // Multi-branch HR (VINAYAGAM) -> Consolidated ALL mode returns all 4 today records across Gobi, Karur, Sathy
    const hrAllReq: any = {
      user: { uid: 'hr-v', role: 'hr_payroll_manager', branchId: 'BR-6805', email: 'vinayagam@goldenleaf.in' },
      query: { branchId: 'all', branchMode: 'ALL', category: 'today' },
    };
    const hrAllRes = makeRes();
    listCollectionsByScopeHandler(hrAllReq, hrAllRes);
    assert.equal(hrAllRes.statusCode, 200);
    assert.equal(hrAllRes.body.viewMode, 'ALL');
    assert.equal(hrAllRes.body.items.length, 4, 'Consolidated Today collections across branches must total 4 unique rows');
    assert.equal(hrAllRes.body.summary.totalCollected, 3500, '1000 + 500 + 0 + 2000 = 3500');
    assert.equal(hrAllRes.body.summary.pendingCollection, 3500, '2000 (Karur) + 1500 (Sathy) = 3500');
    assert.equal(hrAllRes.body.summary.ncArrearAmount, 1500);
    assert.equal(hrAllRes.body.summary.delayedCount, 1);

    // Multi-branch HR -> SINGLE branch KARUR filter
    const hrKarurReq: any = {
      user: { uid: 'hr-v', role: 'hr_payroll_manager', branchId: 'BR-6805', email: 'vinayagam@goldenleaf.in' },
      query: { branchId: 'BR-04', branchMode: 'SINGLE', category: 'all' },
    };
    const hrKarurRes = makeRes();
    listCollectionsByScopeHandler(hrKarurReq, hrKarurRes);
    assert.equal(hrKarurRes.statusCode, 200);
    assert.equal(hrKarurRes.body.viewMode, 'SINGLE');
    assert.equal(hrKarurRes.body.items.length, 2, 'Karur has 2 total records');

    // Single-branch BM trying to query ALL -> 403 Forbidden
    const bmForbiddenAllReq: any = {
      user: { uid: 'bm-1', role: 'branch_manager', branchId: 'BR-6805', email: 'bm@goldenleaf.in' },
      query: { branchId: 'all', category: 'today' },
    };
    const bmForbiddenAllRes = makeRes();
    listCollectionsByScopeHandler(bmForbiddenAllReq, bmForbiddenAllRes);
    assert.equal(bmForbiddenAllRes.statusCode, 403, 'Branch Manager must be blocked from All Branches access');

    // Single-branch BM querying own GOBI branch -> 200 OK scoped strictly to GOBI
    const bmOwnReq: any = {
      user: { uid: 'bm-1', role: 'branch_manager', branchId: 'BR-6805', email: 'bm@goldenleaf.in' },
      query: { branchId: 'BR-6805', category: 'today' },
    };
    const bmOwnRes = makeRes();
    listCollectionsByScopeHandler(bmOwnReq, bmOwnRes);
    assert.equal(bmOwnRes.statusCode, 200);
    assert.equal(bmOwnRes.body.items.length, 2);

    // Mutation endpoint rejects synthetic 'all' branchId with 400 Bad Request
    const mutAllReq: any = {
      user: { uid: 'bm-1', role: 'branch_manager', branchId: 'BR-6805', email: 'bm@goldenleaf.in' },
      body: { branchId: 'all', customerName: 'Test', loanId: 'LN-1', collectedAmount: 100 },
    };
    const mutAllRes = makeRes();
    createCollectionEntryGuardHandler(mutAllReq, mutAllRes);
    assert.equal(mutAllRes.statusCode, 400, 'Write mutations must reject synthetic All Branches branchId');
    passed += 1;
  }

  // ── UI & CODE GUARANTEES: DemandCollectionPage, TopBar, BranchSwitchPill ──
  {
    const pageSrc = fs.readFileSync(
      path.resolve(__dirname, '../src/modules/collection/DemandCollectionPage.tsx'),
      'utf8'
    );
    assert.ok(pageSrc.includes('isAllBranchesMode'), 'DemandCollectionPage must support explicit ALL mode');
    assert.ok(pageSrc.includes("handleBranchSelect('all')"), 'Local Collections dropdown must provide All Branches option');
    assert.ok(pageSrc.includes('b.code || b.id'), 'Local dropdown must render canonical branch codes consistently');
    assert.ok(pageSrc.includes('<th className="py-3 px-4 text-left whitespace-nowrap">Branch</th>'), 'Daily Collection List must display Branch Name & Code column');
    assert.ok(pageSrc.includes('collectionsError'), 'Must render dedicated error banner + Retry on fetch failure without fake zero totals');
    assert.ok(pageSrc.includes("keeping ${isAllBranchesMode ? 'All Branches'"), 'Reset Filters must keep All Branches scope active');
    assert.ok(pageSrc.includes('Operating Scope') && pageSrc.includes('activeScopeDisplayName'), 'Print & PDF export must show All Branches metadata accurately');

    const routesSrc = fs.readFileSync(
      path.resolve(__dirname, '../../backend/src/routes/loanRoutes.ts'),
      'utf8'
    );
    assert.ok(routesSrc.includes("router.get('/collections', listCollectionsByScopeHandler)"), 'Backend loanRoutes must expose consolidated /collections endpoint');
    passed += 1;
  }

  assert.ok(!isAllBranchesValue('BR-6805') && isAllBranchesValue('all'));
  console.log(`✅ All ${passed} Collections All Branches Sync & Consolidated Data assertions PASSED!`);
  process.exit(0);
}

main().catch((err) => {
  console.error('❌ Collections All Branches test failed:', err);
  process.exit(1);
});
