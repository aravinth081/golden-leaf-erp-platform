declare const process: any;

import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import type { AuthUser } from '../src/types';

function installMockStorage(): void {
  const mkStore = () => {
    const m = new Map<string, string>();
    return {
      getItem: (k: string) => (m.has(k) ? m.get(k)! : null),
      setItem: (k: string, v: string) => {
        m.set(k, String(v));
      },
      removeItem: (k: string) => {
        m.delete(k);
      },
      clear: () => m.clear(),
    };
  };
  (globalThis as any).localStorage = mkStore();
  (globalThis as any).sessionStorage = mkStore();
  (globalThis as any).window = {
    localStorage: (globalThis as any).localStorage,
    dispatchEvent: () => true,
    addEventListener: () => {},
    removeEventListener: () => {},
  };
  (globalThis as any).CustomEvent = class PolyfillCustomEvent extends Event {
    detail: any;
    constructor(type: string, init?: { detail?: any }) {
      super(type);
      this.detail = init?.detail;
    }
  };
}

installMockStorage();

import { useAuthStore } from '../src/store/authStore';
import { useUIStore } from '../src/store/uiStore';
import { computeLiveBranchDashboardMetrics } from '../src/utils/branchDashboardMetrics';
import {
  getInitialDashboardStats,
  getInitialTodayCollectionStats,
  getBranchPerformanceData,
} from '../src/services/dashboardService';
import { getStoredBranches } from '../src/services/branchService';
import {
  getMonitoredCustomers,
  getMonitoredLoans,
  getMonitoredCollections,
  saveMonitoredCollections,
} from '../src/services/monitoringDataService';

let passed = 0;

function runTests(): void {
  const today = new Date();
  const todayIso = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, '0')}-${String(today.getDate()).padStart(2, '0')}`;

  // Seed branches (including Sathyamangalam with stale metadata to ensure live metrics override it)
  localStorage.setItem(
    'golden_leaf_branches_master',
    JSON.stringify([
      {
        id: 'BR-01',
        code: 'GL-BR-001',
        name: 'Main Branch - Anna Nagar',
        city: 'Chennai',
        state: 'Tamil Nadu',
        status: 'Active',
        totalCustomers: 999,
        totalLoanApplications: 999,
        todayCollection: 999999,
      },
      {
        id: 'BR-1003',
        code: 'GL-BR-003',
        name: 'SATHYAMANGALAM',
        city: 'Sathyamangalam',
        state: 'Tamil Nadu',
        status: 'Active',
        totalCustomers: 88,
        totalLoanApplications: 77,
        todayCollection: 55000,
        pendingCollection: 25000,
      },
      {
        id: 'BR-1004',
        code: 'GL-BR-004',
        name: 'KARUR BRANCH',
        city: 'Karur',
        state: 'Tamil Nadu',
        status: 'Active',
      },
    ])
  );

  // Seed live customers, loans, and collections for BR-01 and BR-04 (while BR-03 is genuinely empty)
  localStorage.setItem(
    'glf_monitored_customers_master',
    JSON.stringify([
      { id: 'C-1', name: 'Anitha', branchId: 'BR-01', branchName: 'Main Branch - Anna Nagar', status: 'Active', kycStatus: 'Verified' },
      { id: 'C-2', name: 'Meena', branchId: 'BR-01', branchName: 'Main Branch - Anna Nagar', status: 'Active', kycStatus: 'Pending' },
      { id: 'C-3', name: 'Kavitha', branchId: 'GL-BR-004', branchName: 'KARUR BRANCH', status: 'Active', kycStatus: 'Verified' },
    ])
  );
  localStorage.setItem(
    'glf_monitored_loans_master',
    JSON.stringify([
      { id: 'L-1', branchId: 'BR-01', branchName: 'Main Branch - Anna Nagar', status: 'Active', principalAmount: 50000, outstandingAmount: 40000, paidAmount: 10000 },
      { id: 'L-2', branchId: 'GL-BR-004', branchName: 'KARUR BRANCH', status: 'Disbursed', principalAmount: 30000, outstandingAmount: 27000, paidAmount: 3000 },
    ])
  );
  localStorage.setItem(
    'glf_monitored_collections_master',
    JSON.stringify([
      { id: 'COL-1', branchId: 'BR-01', branchName: 'Main Branch - Anna Nagar', date: todayIso, status: 'collected', collectedAmount: 1200, dueAmount: 1200, paymentMode: 'Cash' },
      { id: 'COL-2', branchId: 'BR-1004', branchName: 'KARUR BRANCH', date: todayIso, status: 'pending', collectedAmount: 0, dueAmount: 800, paymentMode: 'Cash' },
    ])
  );

  // Test 1: Super Admin login defaults to consolidated All Branches across both stores & sessionStorage
  {
    const adminUser: AuthUser = {
      uid: 'admin-subash',
      employeeId: 'EMP-ADMIN-01',
      email: 'subash@goldenleaf.in',
      displayName: 'subash',
      photoURL: null,
      phoneNumber: null,
      emailVerified: true,
      customClaims: {
        role: 'admin',
        branchId: 'BR-1004',
        branchName: 'KARUR BRANCH',
        homeBranchId: 'BR-1004',
        homeBranchName: 'KARUR BRANCH',
        companyId: 'default',
      },
    };
    useAuthStore.getState().setUser(adminUser);
    assert.equal(useAuthStore.getState().user?.customClaims?.branchId, 'all');
    assert.equal(useUIStore.getState().selectedBranchId, 'all');
    assert.equal(sessionStorage.getItem('glf_selected_branch_id'), 'all');
    passed++;
  }

  // Test 2: Switching to BR-1003 then switching back to All Branches keeps AuthStore, UIStore & sessionStorage identical
  {
    useAuthStore.getState().switchActiveBranch('BR-1003', 'SATHYAMANGALAM');
    assert.equal(useAuthStore.getState().user?.customClaims?.branchId, 'BR-1003');
    assert.equal(useUIStore.getState().selectedBranchId, 'BR-1003');
    assert.equal(sessionStorage.getItem('glf_selected_branch_id'), 'BR-1003');

    useAuthStore.getState().switchActiveBranch('all', 'All Branches');
    assert.equal(useAuthStore.getState().user?.customClaims?.branchId, 'all');
    assert.equal(useUIStore.getState().selectedBranchId, 'all');
    assert.equal(sessionStorage.getItem('glf_selected_branch_id'), 'all');
    passed++;
  }

  // Test 3: All Branches totals equal exact live sum across branches, and empty branch BR-1003 shows 0 (not stale metadata)
  {
    const allStats = getInitialDashboardStats('all');
    const br1Stats = getInitialDashboardStats('BR-01');
    const br3Stats = getInitialDashboardStats('BR-1003');
    const br4ByCodeStats = getInitialDashboardStats('GL-BR-004');
    const br4ByIdStats = getInitialDashboardStats('BR-1004');

    assert.equal(allStats.totalCustomers, 3);
    assert.equal(allStats.totalLoans, 2);
    assert.equal(allStats.totalOutstanding, 67000);
    assert.equal(br1Stats.totalCustomers, 2);
    assert.equal(br1Stats.totalLoans, 1);
    assert.equal(br3Stats.totalCustomers, 0);
    assert.equal(br3Stats.totalLoans, 0);
    assert.equal(br4ByCodeStats.totalCustomers, 1);
    assert.equal(br4ByIdStats.totalCustomers, 1);
    assert.equal(br4ByIdStats.totalLoans, 1);

    const allToday = getInitialTodayCollectionStats('all');
    const br1Today = getInitialTodayCollectionStats('BR-01');
    const br3Today = getInitialTodayCollectionStats('BR-1003');
    const br4Today = getInitialTodayCollectionStats('BR-1004');
    assert.equal(allToday.collectedAmount, 1200);
    assert.equal(allToday.pendingAmount, 800);
    assert.equal(br1Today.collectedAmount, 1200);
    assert.equal(br3Today.collectedAmount, 0);
    assert.equal(br3Today.pendingAmount, 0);
    assert.equal(br4Today.pendingAmount, 800);

    // Monitored getters match seamlessly across branch ID and branch Code
    assert.equal(getMonitoredCustomers('GL-BR-004').length, 1);
    assert.equal(getMonitoredCustomers('BR-1004').length, 1);
    assert.equal(getMonitoredLoans('BR-1004').length, 1);
    assert.equal(getMonitoredCollections('GL-BR-004', 'all').length, 1);

    const perfRows = getBranchPerformanceData('all');
    const br3Perf = perfRows.find((r) => r.id === 'BR-1003');
    assert.ok(br3Perf, 'Expected SATHYAMANGALAM branch row in Branch Performance');
    assert.equal(br3Perf.todayCollectionNum, 0);
    assert.equal(br3Perf.customersCount, 0);
    passed++;
  }

  // Test 4: Static verification of real-time sync triggers & branch consistency across Admin components
  {
    const adminDashSrc = fs.readFileSync(
      path.resolve(__dirname, '../src/modules/dashboard/AdminDashboard.tsx'),
      'utf-8'
    );
    assert.ok(
      adminDashSrc.includes('refreshMonitoringDataFromCloud(isManual)') &&
        adminDashSrc.includes('syncRequestIdRef.current') &&
        adminDashSrc.includes('fetchBranchesFromSupabase()'),
      'AdminDashboard must sync live cloud data on switch/refresh with race-condition guard'
    );

    const topBarSrc = fs.readFileSync(
      path.resolve(__dirname, '../src/components/layout/TopBar.tsx'),
      'utf-8'
    );
    assert.ok(
      topBarSrc.includes("switchActiveBranch('all', 'All Branches')"),
      'TopBar All Branches option must invoke switchActiveBranch("all", "All Branches")'
    );

    const custMonSrc = fs.readFileSync(
      path.resolve(__dirname, '../src/modules/customer/CustomerMonitoringPage.tsx'),
      'utf-8'
    );
    assert.ok(
      custMonSrc.includes('refreshMonitoringDataFromCloud(false)'),
      'CustomerMonitoringPage must sync real-time cloud updates'
    );

    const colMonSrc = fs.readFileSync(
      path.resolve(__dirname, '../src/modules/collection/CollectionMonitoringPage.tsx'),
      'utf-8'
    );
    assert.ok(
      colMonSrc.includes('refreshMonitoringDataFromCloud(false)'),
      'CollectionMonitoringPage must sync real-time cloud updates'
    );
    passed++;
  }

  // Test 5: Live BranchDashboard metrics builder aggregates collections, loans, attendance & CRO performance
  {
    const branches = getStoredBranches();
    const karurBranch = branches.find((b) => b.id === 'BR-1004') || branches[0];
    assert.ok(karurBranch, 'Expected branch record for live dashboard metrics check');

    const dtNow = new Date();
    const todayIso = `${dtNow.getFullYear()}-${String(dtNow.getMonth() + 1).padStart(2, '0')}-${String(dtNow.getDate()).padStart(2, '0')}`;
    saveMonitoredCollections([
      {
        id: 'COL-LIVE-1',
        customerId: 'CUS-1',
        customerName: 'Karur Live Client',
        branchId: karurBranch.id,
        branchName: karurBranch.name,
        areaRoute: 'Karur North',
        groupName: 'Karur Gold Group',
        loanId: 'LN-KARUR-1',
        expectedAmount: 1400,
        dueAmount: 1400,
        collectedAmount: 1400,
        pendingAmount: 0,
        agentName: 'Suresh CRO',
        agentId: 'CRO-101',
        date: todayIso,
        time: '10:15 AM',
        status: 'collected',
        paymentMode: 'Cash',
        receiptNumber: 'REC-LIVE-1',
      },
    ]);

    const metrics = computeLiveBranchDashboardMetrics(karurBranch, todayIso);
    assert.equal(metrics.todayCollection, 1400);
    assert.ok(metrics.disbursedCount >= 1 && metrics.totalDisbursedAmount > 0);
    assert.ok(metrics.totalCustomers >= 1);
    assert.equal(metrics.agentPerformanceList.length, 1);
    assert.equal(metrics.agentPerformanceList[0].agentName, 'Suresh CRO');
    assert.equal(metrics.totalAgentCollected, 1400);

    const branchDashSrc = fs.readFileSync(
      path.resolve(__dirname, '../src/modules/dashboard/BranchDashboard.tsx'),
      'utf-8'
    );
    assert.ok(
      branchDashSrc.includes('computeLiveBranchDashboardMetrics') &&
        branchDashSrc.includes('subscribeToLiveCollectionUpdates') &&
        branchDashSrc.includes('refreshMonitoringDataFromCloud'),
      'BranchDashboard must compute live KPI metrics and subscribe to real-time updates'
    );
    passed++;
  }

  console.log(`ALL ${passed} ADMIN BRANCH REALTIME CONSISTENCY TESTS PASSED`);
  process.exit(0);
}

runTests();
