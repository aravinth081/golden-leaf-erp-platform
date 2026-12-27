// Regression Test: HR Restored Collections Section & Real-Time Today/Branch/Monthly Performance
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
  computeBranchWiseCollectionSummary,
  computeMonthlyCollectionPerformance,
  computeTodayCollectionSummary,
  parseFlexibleYmd,
  type CollectionAnalyticsDataset,
} from '../src/services/collectionPerformanceService';
import {
  canAccessWeeklyTodayCollections,
  canPlaceTodayCollectionEntry,
} from '../src/utils/weeklyTodayCollections';
import { isDailyClosingEnabledForRole } from '../src/utils/featureFlags';

const refDate = new Date('2026-12-27T12:00:00');

// 1. Flexible Indian + ISO date parsing
assert.equal(parseFlexibleYmd('Today', refDate), '2026-12-27');
assert.equal(parseFlexibleYmd('2026-12-27T09:15:00Z', refDate), '2026-12-27');
assert.equal(parseFlexibleYmd('27/12/2026, 6:15:00 pm', refDate), '2026-12-27');
assert.equal(parseFlexibleYmd('15-12-2026', refDate), '2026-12-15');
assert.equal(parseFlexibleYmd('29/11/2026, 10:00:00 am', refDate), '2026-11-29');

// 2. Real-time aggregation across Group, Business & Gold Loans + Branch-wise + Monthly MTD
const dataset: CollectionAnalyticsDataset = {
  branches: [
    {
      id: 'GL-BR-001',
      code: 'GL-BR-001',
      name: 'Main Branch - Anna Nagar',
      city: 'Chennai',
      manager: 'Ramesh',
      status: 'Active',
    } as any,
    {
      id: 'GL-BR-002',
      code: 'GL-BR-002',
      name: 'GOBI MAIN BRANCH',
      city: 'Gobichettipalayam',
      manager: 'Murugan',
      status: 'Active',
    } as any,
  ],
  monitoredLoans: [],
  monitoredCollections: [
    {
      id: 'COL-1',
      customerId: 'C-1',
      customerName: 'Devi',
      branchId: 'GL-BR-001',
      branchName: 'Main Branch - Anna Nagar',
      areaRoute: 'Route A',
      loanId: 'L-1',
      expectedAmount: 2000,
      collectedAmount: 1500,
      pendingAmount: 500,
      agentName: 'Suresh',
      date: '2026-12-27',
      time: '09:30 AM',
      status: 'partial',
      paymentMode: 'Cash',
      receiptNumber: 'REC-1',
    },
    {
      id: 'COL-2',
      customerId: 'C-2',
      customerName: 'Kala',
      branchId: 'GL-BR-002',
      branchName: 'GOBI MAIN BRANCH',
      areaRoute: 'Route B',
      loanId: 'L-2',
      expectedAmount: 3000,
      collectedAmount: 3000,
      pendingAmount: 0,
      agentName: 'Saravanan',
      date: '2026-12-10',
      time: '11:00 AM',
      status: 'collected',
      paymentMode: 'UPI',
      receiptNumber: 'REC-2',
    },
    {
      id: 'COL-PREV',
      customerId: 'C-3',
      customerName: 'Meena',
      branchId: 'GL-BR-002',
      branchName: 'GOBI MAIN BRANCH',
      areaRoute: 'Route B',
      loanId: 'L-3',
      expectedAmount: 4000,
      collectedAmount: 4000,
      pendingAmount: 0,
      agentName: 'Saravanan',
      date: '2026-11-20',
      time: '11:00 AM',
      status: 'collected',
      paymentMode: 'Cash',
      receiptNumber: 'REC-PREV',
    },
  ],
  businessLoans: [
    {
      id: 'BL-1',
      branchId: 'GL-BR-002',
      branchName: 'GOBI MAIN BRANCH',
      status: 'ACTIVE_REPAYMENT',
      collections: [
        {
          id: 'BLC-1',
          receiptNo: 'REC-BL-1',
          amountPaid: 2500,
          installmentsCovered: 1,
          collectionDate: '27/12/2026, 2:10:00 pm',
          collectedByCroId: 'CRO-1',
          collectedByCroName: 'Kavin',
          paymentMode: 'UPI',
        },
      ],
    } as any,
  ],
  goldLoans: [
    {
      id: 'GL-1',
      branchId: 'GL-BR-001',
      branchName: 'Main Branch - Anna Nagar',
      status: 'DISBURSED_LOCKED',
      interestPayments: [
        {
          id: 'INT-1',
          receiptNo: 'REC-GL-1',
          paymentDate: '27/12/2026, 4:00:00 pm',
          periodCoveredMonth: 'Dec 2026',
          interestAmountPaid: 1000,
          collectedBy: 'BM',
          paymentMode: 'BANK_TRANSFER',
        },
      ],
      overdueNotices: [],
    } as any,
  ],
};

// Today Collection (All Branches): 1500 (Group cash) + 2500 (Business UPI) + 1000 (Gold Bank) = 5000
const todayAll = computeTodayCollectionSummary('all', dataset, refDate);
assert.equal(todayAll.collectedAmount, 5000);
assert.equal(todayAll.cashAmount, 1500);
assert.equal(todayAll.upiBankAmount, 3500);
assert.equal(todayAll.pendingAmount, 500);
assert.equal(todayAll.groupCollected, 1500);
assert.equal(todayAll.businessCollected, 2500);
assert.equal(todayAll.goldCollected, 1000);
assert.equal(todayAll.collectedReceiptsCount, 3);

// Single Branch Scope (GOBI MAIN BRANCH): Today = 2500, MTD = 2500 + 3000 = 5500
const todayGobi = computeTodayCollectionSummary('GL-BR-002', dataset, refDate);
assert.equal(todayGobi.collectedAmount, 2500);
assert.equal(todayGobi.pendingAmount, 0);

// Branch-wise performance (All Branches shows both active branches sorted by todayCollected desc, then monthCollected desc)
const branchRows = computeBranchWiseCollectionSummary('all', dataset, refDate);
assert.equal(branchRows.length, 2);
assert.equal(branchRows[0].branchId, 'GL-BR-002');
assert.equal(branchRows[0].todayCollected, 2500);
assert.equal(branchRows[1].todayCollected, 2500);
const gobiRow = branchRows.find((b) => b.branchId === 'GL-BR-002')!;
const chennaiRow = branchRows.find((b) => b.branchId === 'GL-BR-001')!;
assert.equal(gobiRow.monthCollected, 5500);
assert.equal(chennaiRow.monthCollected, 2500);

// Monthly Collection Performance (Dec 2026)
const monthlyAll = computeMonthlyCollectionPerformance('all', '2026-12', dataset, refDate);
assert.equal(monthlyAll.monthKey, '2026-12');
assert.equal(monthlyAll.monthLabel, 'December 2026');
assert.equal(monthlyAll.monthCollected, 8000); // 1500 + 3000 + 2500 + 1000
assert.equal(monthlyAll.previousMonthCollected, 4000);
assert.equal(monthlyAll.monthOverMonthPercent, 100);
assert.equal(monthlyAll.activeCollectionDays, 2); // Dec 10 and Dec 27
assert.equal(monthlyAll.peakDayAmount, 5000);
assert.equal(monthlyAll.peakDayLabel, '27 Dec');
assert.equal(monthlyAll.dailySeries.length, 27);

// 3. Truthful empty state when zero records exist
const emptyToday = computeTodayCollectionSummary(
  'all',
  {
    branches: dataset.branches,
    monitoredCollections: [],
    monitoredLoans: [],
    businessLoans: [],
    goldLoans: [],
  },
  refDate
);
assert.equal(emptyToday.collectedAmount, 0);
assert.equal(emptyToday.collectedReceiptsCount, 0);

// 4. HR role permissions & read-only Weekly Today Collections guard + Daily Closing remains disabled
assert.equal(canAccessWeeklyTodayCollections('hr_payroll_manager'), true);
assert.equal(canPlaceTodayCollectionEntry('hr_payroll_manager'), false);
assert.equal(isDailyClosingEnabledForRole('hr_payroll_manager'), false);

const sidebarSrc = fs.readFileSync(
  path.resolve(__dirname, '../src/components/layout/Sidebar.tsx'),
  'utf8'
);
assert.ok(sidebarSrc.includes("path: '/collections-hr'"), 'Sidebar must restore Collections for HR');
assert.ok(sidebarSrc.includes("path: '/collections/dashboard', label: 'Collection Performance', roles: ['hr_payroll_manager']"), 'HR Collections must include Collection Performance');

const routerSrc = fs.readFileSync(
  path.resolve(__dirname, '../src/routes/AppRouter.tsx'),
  'utf8'
);
assert.ok(
  routerSrc.includes("path: '/collections/daily'") &&
    routerSrc.includes("'hr_payroll_manager', 'area_manager', 'branch_manager'"),
  'AppRouter must grant HR access to collection routes'
);

console.log('HR COLLECTIONS & REALTIME ANALYTICS TESTS PASSED');
process.exit(0);
