// Regression tests for Branch Report PDF generation across Calendar, Register & Overview modes

import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { buildBranchReportPDFOptions } from '../src/utils/branchReportPdf';
import type {
  BranchLoanPortfolioSummary,
  BranchReportRow,
  CollectionReportRow,
  PendingReportRow,
} from '../src/services/reportsDataService';
import type {
  DailyBranchEODReport,
  MonthlyBranchEODCalendar,
} from '../src/services/dailyBranchEodService';

function runTests(): void {
  let passed = 0;

  const branchRows: BranchReportRow[] = [
    {
      branchId: 'BR-6805',
      code: 'GL-BR-002',
      name: 'GOBI MAIN BRANCH',
      city: 'Erode',
      manager: 'Murugan S',
      totalEmployees: 5,
      totalCustomers: 42,
      totalFDValue: 250000,
      totalCollections: 95000,
      pendingCollections: 5000,
      groupLoansCount: 4,
      groupLoansAmount: 120000,
      goldLoansCount: 1,
      goldLoansAmount: 50000,
      businessLoansCount: 2,
      businessLoansAmount: 80000,
      totalDisbursedAmount: 250000,
      status: 'active',
    },
  ];

  const loanPortfolio: BranchLoanPortfolioSummary = {
    groupLoans: { count: 4, totalDisbursed: 120000, totalOutstanding: 90000, totalPending: 1 },
    goldLoans: { count: 1, totalDisbursed: 50000, totalOutstanding: 45000, totalPending: 0 },
    businessLoans: { count: 2, totalDisbursed: 80000, totalOutstanding: 60000, totalPending: 1 },
    totalPortfolio: {
      totalLoanCount: 7,
      totalDisbursed: 250000,
      totalOutstanding: 195000,
      totalPending: 2,
    },
  };

  const dayReport: DailyBranchEODReport = {
    rawDate: '2026-12-14',
    dateDisplay: '14 December 2026',
    dayOfWeek: 'Monday',
    branchRows: [
      {
        branchId: 'BR-6805',
        branchCode: 'GL-BR-002',
        branchName: 'GOBI MAIN BRANCH',
        city: 'Erode',
        manager: 'Murugan S',
        collectionsAmount: 45000,
        collectionsCount: 12,
        cashCollections: 40000,
        digitalCollections: 5000,
        pendingAmount: 5000,
        pendingCount: 2,
        newGroupLoansCount: 1,
        newGroupLoansAmount: 30000,
        goldLoansCount: 0,
        goldLoansAmount: 0,
        businessLoansCount: 0,
        businessLoansAmount: 0,
        totalNewLoansCount: 1,
        totalNewLoansAmount: 30000,
        eodStatus: 'Active Day',
      },
    ],
    collections: [
      {
        id: 'col-1',
        rawDate: '2026-12-14',
        date: '2026-12-14',
        dateDisplay: '14 Dec 2026',
        dayOfWeek: 'Monday',
        time: '10:15 AM',
        loanVertical: 'Group Loan',
        groupName: 'Malar Sangam',
        customerName: 'Lakshmi R',
        customerId: 'CUST-1',
        loanId: 'LN-101',
        receiptNumber: 'RCP-001',
        collectedBy: 'Saravanan',
        branchId: 'BR-6805',
        branchName: 'GOBI MAIN BRANCH',
        paymentMode: 'Cash',
        expectedAmount: 1500,
        amount: 1500,
        pendingAmount: 0,
        status: 'collected',
      } as any,
    ],
    pendingEntries: [
      {
        id: 'pend-1',
        rawDate: '2026-12-14',
        date: '2026-12-14',
        dateDisplay: '14 Dec 2026',
        dayOfWeek: 'Monday',
        time: '-',
        loanVertical: 'Group Loan',
        groupName: 'Malar Sangam',
        customerName: 'Selvi K',
        customerId: 'CUST-2',
        loanId: 'LN-102',
        receiptNumber: '-',
        collectedBy: 'Saravanan',
        branchId: 'BR-6805',
        branchName: 'GOBI MAIN BRANCH',
        paymentMode: 'Cash',
        expectedAmount: 5000,
        amount: 0,
        pendingAmount: 5000,
        status: 'pending',
      } as any,
    ],
    newLoans: [
      {
        id: 'LN-109',
        vertical: 'Group Loan',
        customerName: 'Kavitha M',
        subtitle: '20 Weeks',
        amount: 30000,
        branchId: 'BR-6805',
        branchName: 'GOBI MAIN BRANCH',
        date: '2026-12-14',
        status: 'Active',
      },
    ],
    totals: {
      collectionsAmount: 45000,
      collectionsCount: 12,
      cashCollections: 40000,
      digitalCollections: 5000,
      pendingAmount: 5000,
      pendingCount: 2,
      newGroupLoansCount: 1,
      newGroupLoansAmount: 30000,
      goldLoansCount: 0,
      goldLoansAmount: 0,
      businessLoansCount: 0,
      businessLoansAmount: 0,
      totalNewLoansCount: 1,
      totalNewLoansAmount: 30000,
    },
    hasActivity: true,
  };

  const calendar: MonthlyBranchEODCalendar = {
    monthStr: '2026-12',
    monthLabel: 'December 2026',
    startDateLabel: '01 Dec 2026',
    endDateLabel: '31 Dec 2026',
    firstWeekday: 2,
    daysInMonth: 31,
    days: [
      {
        dayNumber: 14,
        rawDate: '2026-12-14',
        dateDisplay: '14 Dec 2026',
        dayOfWeek: 'Monday',
        isToday: true,
        collectionsAmount: 45000,
        collectionsCount: 12,
        pendingAmount: 5000,
        pendingCount: 2,
        newGroupLoansCount: 1,
        newGroupLoansAmount: 30000,
        goldLoansCount: 0,
        goldLoansAmount: 0,
        businessLoansCount: 0,
        businessLoansAmount: 0,
        totalNewLoansCount: 1,
        totalNewLoansAmount: 30000,
        eodStatus: 'Active Day',
        eodConfirmed: false,
        hasSavedSnapshot: false,
        hasActivity: true,
      },
    ],
    activeDays: 1,
    totals: {
      collectionsAmount: 45000,
      collectionsCount: 12,
      pendingAmount: 5000,
      pendingCount: 2,
      newGroupLoansCount: 1,
      newGroupLoansAmount: 30000,
      goldLoansCount: 0,
      goldLoansAmount: 0,
      businessLoansCount: 0,
      businessLoansAmount: 0,
      totalNewLoansCount: 1,
      totalNewLoansAmount: 30000,
    },
  };

  const branchCollections: CollectionReportRow[] = dayReport.collections as any;
  const branchArrears: PendingReportRow[] = [
    {
      id: 'pend-1',
      customerName: 'Selvi K',
      loanId: 'LN-102',
      dueAmount: 5000,
      pendingAmount: 5000,
      agentName: 'Saravanan',
      ncReasonCode: 'Out of town',
      branchName: 'GOBI MAIN BRANCH',
      date: '2026-12-14',
    },
  ];

  // Test 1: Calendar mode exports full Day Summary + Cumulative Branch Summary + Portfolio + Register + Receipts + Arrears + New Loans
  {
    const opts = buildBranchReportPDFOptions({
      branchText: 'GOBI MAIN BRANCH',
      viewMode: 'calendar',
      selectedDate: '2026-12-14',
      branchRows,
      loanPortfolio,
      calendar,
      dayReport,
      branchCollections,
      branchArrears,
    });

    assert.ok(opts.highlightsBar?.includes('Collection Amount: Rs. 45,000'));
    assert.ok(opts.highlightsBar?.includes('Arrear Amount: Rs. 5,000'));
    assert.equal(opts.rows.length, 1);
    assert.ok(opts.foot && opts.foot.length === 1);
    assert.ok(opts.summaryItems?.some((s) => s.label === 'Collection Amount' && s.value === 'Rs. 45,000'));
    assert.ok(opts.summaryItems?.some((s) => s.label === 'Arrear / Pending Amount' && s.value === 'Rs. 5,000'));
    assert.ok(
      opts.extraSections &&
        opts.extraSections.some((sec) => sec.title.includes('Cumulative Branch')) &&
        opts.extraSections.some((sec) => sec.title.includes('Loan Portfolio Breakdown')) &&
        opts.extraSections.some((sec) => sec.title.includes('Collection Receipts Ledger')) &&
        opts.extraSections.some((sec) => sec.title.includes('Arrear / Pending Amount Details')) &&
        opts.extraSections.some((sec) => sec.title.includes('New Loans Disbursed')),
      'Calendar PDF must include every detailed section'
    );
    passed++;
  }

  // Test 2: Overview mode includes cumulative Collection Amount (Rs. 95,000), Arrear Amount (Rs. 5,000) & all extra sections
  {
    const opts = buildBranchReportPDFOptions({
      branchText: 'GOBI MAIN BRANCH',
      viewMode: 'overview',
      branchRows,
      loanPortfolio,
      calendar,
      branchCollections,
      branchArrears,
    });

    assert.equal(opts.rows.length, 1);
    assert.equal(opts.rows[0][5], 'Rs. 95,000');
    assert.equal(opts.rows[0][6], 'Rs. 5,000');
    assert.ok(opts.summaryItems?.some((s) => s.label === 'Collection Amount' && s.value === 'Rs. 95,000'));
    assert.ok(opts.summaryItems?.some((s) => s.label === 'Arrear / Pending Amount' && s.value === 'Rs. 5,000'));
    assert.ok(
      opts.extraSections?.some((sec) => sec.title === 'Branch Arrear / Pending Amount Register'),
      'Overview PDF must fall back to branchArrears when dayReport pending is empty'
    );
    passed++;
  }

  // Test 3: Verify both ReportViewPage.tsx and ReportsPage.tsx delegate branch PDF generation cleanly
  {
    const reportViewSrc = fs.readFileSync(
      path.resolve(__dirname, '../src/modules/reports/ReportViewPage.tsx'),
      'utf8'
    );
    assert.ok(reportViewSrc.includes('buildBranchReportPDFOptions'));
    assert.ok(reportViewSrc.includes('Arrear Amount:'));

    const reportsPageSrc = fs.readFileSync(
      path.resolve(__dirname, '../src/modules/reports/ReportsPage.tsx'),
      'utf8'
    );
    assert.ok(reportsPageSrc.includes('buildBranchReportPDFOptions'));
    assert.ok(reportsPageSrc.includes('Arrear Amount:'));
    assert.ok(reportsPageSrc.includes('excludeBranchPortfolio: isBranchManagerRole'));
    assert.ok(reportViewSrc.includes('excludeBranchPortfolio: isBranchManagerRole'));
    assert.ok(reportViewSrc.includes('!isBranchManagerRole && branchLoanPortfolio'));
    passed++;
  }

  // Test 4: Branch Manager role exclusion omits Branch Loan Portfolio Breakdown, Total Loans Disbursed & FD Value while keeping Collection & Arrear Amount
  {
    const opts = buildBranchReportPDFOptions({
      branchText: 'GOBI MAIN BRANCH',
      viewMode: 'overview',
      branchRows,
      loanPortfolio,
      calendar,
      branchCollections,
      branchArrears,
      excludeBranchPortfolio: true,
    });

    assert.ok(opts.highlightsBar?.includes('Collection Amount: Rs. 95,000'));
    assert.ok(opts.highlightsBar?.includes('Arrear Amount: Rs. 5,000'));
    assert.ok(!opts.highlightsBar?.includes('Loan Disbursed:'));
    assert.ok(!opts.highlightsBar?.includes('FD Portfolio:'));
    assert.ok(opts.summaryItems?.some((s) => s.label === 'Collection Amount' && s.value === 'Rs. 95,000'));
    assert.ok(opts.summaryItems?.some((s) => s.label === 'Arrear / Pending Amount' && s.value === 'Rs. 5,000'));
    assert.ok(!opts.summaryItems?.some((s) => s.label === 'Total Loans Disbursed'));
    assert.ok(!opts.summaryItems?.some((s) => s.label.includes('FD')));
    assert.ok(!opts.headers.includes('Group Loans'));
    assert.ok(!opts.headers.includes('FD Value'));
    assert.ok(opts.headers.includes('Collection Amt'));
    assert.ok(opts.headers.includes('Arrear Amt'));
    assert.ok(
      !opts.extraSections?.some((sec) => sec.title.includes('Loan Portfolio Breakdown')),
      'BM Branch Report PDF must exclude Branch Loan Portfolio Breakdown section'
    );
    passed++;
  }

  console.log(`ALL ${passed} BRANCH REPORT PDF TESTS PASSED`);
}

runTests();
