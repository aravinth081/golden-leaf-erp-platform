// ──────────────────────────────────────────────────
// Golden Leaf Finance — Branch Report PDF Builder
// Produces complete, multi-section executive PDF statements for Branch Report
// across Day Calendar, Monthly EOD Register, and Branch Overview modes,
// explicitly detailing Collection Amount, Arrear / Pending Amount, and Loan Verticals.
// ──────────────────────────────────────────────────

import type {
  DailyBranchEODReport,
  MonthlyBranchEODCalendar,
} from '../services/dailyBranchEodService';
import type {
  BranchLoanPortfolioSummary,
  BranchReportRow,
  CollectionReportRow,
  PendingReportRow,
} from '../services/reportsDataService';
import type { PDFReportOptions, PDFReportSection } from './pdfLazy';

export interface BranchPdfBuilderInput {
  title?: string;
  subtitle?: string;
  branchText: string;
  viewMode?: 'calendar' | 'register' | 'overview';
  selectedDate?: string;
  branchRows: BranchReportRow[];
  loanPortfolio?: BranchLoanPortfolioSummary | null;
  calendar?: MonthlyBranchEODCalendar;
  dayReport?: DailyBranchEODReport;
  branchCollections?: CollectionReportRow[];
  branchArrears?: PendingReportRow[];
  excludeBranchPortfolio?: boolean;
  fileName?: string;
}

const fmtRs = (num: number): string => `Rs. ${Math.round(num || 0).toLocaleString('en-IN')}`;

/**
 * Builds complete, data-rich PDFReportOptions for Branch Report with zero truncated columns.
 * Includes Branch Summary, Collection Amount, Arrear/Pending Amount, Vertical Loan Portfolio,
 * Daily EOD Register, Collection Receipts, Arrear Accounts, and Originated Loans.
 */
export function buildBranchReportPDFOptions(
  input: BranchPdfBuilderInput
): PDFReportOptions {
  const {
    title = 'Branch Operational, Collection & Arrear Report',
    subtitle,
    branchText,
    viewMode = 'overview',
    selectedDate,
    branchRows,
    loanPortfolio,
    calendar,
    dayReport,
    branchCollections = [],
    branchArrears = [],
    excludeBranchPortfolio = false,
  } = input;

  // Overall branch totals across scoped branchRows
  const totalBranchStaff = branchRows.reduce((s, b) => s + (Number(b.totalEmployees) || 0), 0);
  const totalBranchCustomers = branchRows.reduce((s, b) => s + (Number(b.totalCustomers) || 0), 0);
  const overallCollected = branchRows.reduce((s, b) => s + (Number(b.totalCollections) || 0), 0);
  const overallArrears = branchRows.reduce((s, b) => s + (Number(b.pendingCollections) || 0), 0);
  const overallDisbursed = branchRows.reduce((s, b) => s + (Number(b.totalDisbursedAmount) || 0), 0);
  const overallFDValue = branchRows.reduce((s, b) => s + (Number(b.totalFDValue) || 0), 0);

  const dayTotals = dayReport?.totals;
  const calTotals = calendar?.totals;

  // Pick mode-appropriate headline numbers for Collection & Arrear Amount
  const headlineCollection =
    viewMode === 'calendar' && dayTotals
      ? dayTotals.collectionsAmount > 0
        ? dayTotals.collectionsAmount
        : overallCollected
      : viewMode === 'register' && calTotals
      ? calTotals.collectionsAmount > 0
        ? calTotals.collectionsAmount
        : overallCollected
      : overallCollected;

  const headlineArrear =
    viewMode === 'calendar' && dayTotals
      ? dayTotals.pendingAmount > 0
        ? dayTotals.pendingAmount
        : overallArrears
      : viewMode === 'register' && calTotals
      ? calTotals.pendingAmount > 0
        ? calTotals.pendingAmount
        : overallArrears
      : overallArrears;

  const totalDemand = headlineCollection + headlineArrear;
  const recoveryPct = totalDemand > 0 ? Math.round((headlineCollection / totalDemand) * 100) : 100;

  const primaryManager =
    branchRows.length === 1
      ? branchRows[0].manager
      : branchRows.length > 1
      ? `${branchRows.length} Branches`
      : 'Branch Manager';

  const periodStart =
    viewMode === 'calendar' && dayReport?.dateDisplay
      ? dayReport.dateDisplay
      : viewMode === 'register' && calendar?.startDateLabel
      ? calendar.startDateLabel
      : calendar?.startDateLabel || dayReport?.dateDisplay || 'All-Time Live';

  const periodEnd =
    viewMode === 'calendar' && dayReport?.dateDisplay
      ? dayReport.dateDisplay
      : viewMode === 'register' && calendar?.endDateLabel
      ? calendar.endDateLabel
      : calendar?.endDateLabel || dayReport?.dateDisplay || 'As of Today';

  const highlightsBarParts = [
    `Branch: ${branchText}`,
    `Manager: ${primaryManager}`,
    `Collection Amount: ${fmtRs(headlineCollection)}`,
    `Arrear Amount: ${fmtRs(headlineArrear)}`,
    `Recovery Rate: ${recoveryPct}%`,
  ];
  if (!excludeBranchPortfolio) {
    highlightsBarParts.push(
      `Loan Disbursed: ${fmtRs(overallDisbursed)}`,
      `FD Portfolio: ${fmtRs(overallFDValue)}`
    );
  }
  const highlightsBar = highlightsBarParts.join('   |   ');

  const summaryItems: NonNullable<PDFReportOptions['summaryItems']> = excludeBranchPortfolio
    ? [
        {
          label: 'Collection Amount',
          value: fmtRs(headlineCollection),
          sub:
            viewMode === 'calendar' && dayTotals && dayTotals.collectionsAmount > 0
              ? `${dayTotals.collectionsCount} receipts on ${dayReport?.dateDisplay} | Cumulative: ${fmtRs(overallCollected)}`
              : `Cumulative Branch Collection (${branchCollections.length} receipts)`,
        },
        {
          label: 'Arrear / Pending Amount',
          value: fmtRs(headlineArrear),
          sub:
            viewMode === 'calendar' && dayTotals && dayTotals.pendingAmount > 0
              ? `${dayTotals.pendingCount} due today | Overall Branch Arrears: ${fmtRs(overallArrears)}`
              : `${branchArrears.length} pending accounts | Recovery: ${recoveryPct}%`,
        },
        {
          label: 'Recovery Rate',
          value: `${recoveryPct}%`,
          sub: `Total Demand: ${fmtRs(totalDemand)}`,
        },
        {
          label: 'Branch Staff & Customers',
          value: `${totalBranchStaff} Staff • ${totalBranchCustomers} Cust`,
          sub: `${branchRows.length} Active Branch(es)`,
        },
      ]
    : [
        {
          label: 'Collection Amount',
          value: fmtRs(headlineCollection),
          sub:
            viewMode === 'calendar' && dayTotals && dayTotals.collectionsAmount > 0
              ? `${dayTotals.collectionsCount} receipts on ${dayReport?.dateDisplay} | Cumulative: ${fmtRs(overallCollected)}`
              : `Cumulative Branch Collection (${branchCollections.length} receipts)`,
        },
        {
          label: 'Arrear / Pending Amount',
          value: fmtRs(headlineArrear),
          sub:
            viewMode === 'calendar' && dayTotals && dayTotals.pendingAmount > 0
              ? `${dayTotals.pendingCount} due today | Overall Branch Arrears: ${fmtRs(overallArrears)}`
              : `${branchArrears.length} pending accounts | Recovery: ${recoveryPct}%`,
        },
        {
          label: 'Total Loans Disbursed',
          value: fmtRs(loanPortfolio?.totalPortfolio.totalDisbursed ?? overallDisbursed),
          sub: loanPortfolio
            ? `${loanPortfolio.totalPortfolio.totalLoanCount} Loans | Out: ${fmtRs(loanPortfolio.totalPortfolio.totalOutstanding)}`
            : `${branchRows.reduce((s, b) => s + b.groupLoansCount + b.goldLoansCount + b.businessLoansCount, 0)} Loans`,
        },
        {
          label: 'Branch Staff, Cust & FD',
          value: `${totalBranchStaff} Staff • ${totalBranchCustomers} Cust`,
          sub: `FD Value: ${fmtRs(overallFDValue)}`,
        },
      ];

  // Helper reusable sections
  const branchOverviewHeaders = excludeBranchPortfolio
    ? ['Code', 'Branch Name', 'Manager', 'Staff', 'Cust', 'Collection Amt', 'Arrear Amt', 'Status']
    : [
        'Code',
        'Branch Name',
        'Manager',
        'Staff',
        'Cust',
        'Collection Amt',
        'Arrear Amt',
        'Group Loans',
        'Gold Loans',
        'Business Loans',
        'FD Value',
        'Status',
      ];
  const branchOverviewRows: (string | number)[][] = branchRows.map((b) =>
    excludeBranchPortfolio
      ? [
          b.code,
          b.name,
          b.manager,
          b.totalEmployees,
          b.totalCustomers || 0,
          fmtRs(b.totalCollections),
          fmtRs(b.pendingCollections),
          b.status,
        ]
      : [
          b.code,
          b.name,
          b.manager,
          b.totalEmployees,
          b.totalCustomers || 0,
          fmtRs(b.totalCollections),
          fmtRs(b.pendingCollections),
          `${b.groupLoansCount} (${fmtRs(b.groupLoansAmount)})`,
          `${b.goldLoansCount} (${fmtRs(b.goldLoansAmount)})`,
          `${b.businessLoansCount} (${fmtRs(b.businessLoansAmount)})`,
          fmtRs(b.totalFDValue || 0),
          b.status,
        ]
  );
  const branchOverviewFoot: (string | number)[][] =
    branchRows.length > 0
      ? [
          excludeBranchPortfolio
            ? [
                'TOTAL',
                `${branchRows.length} Branch(es)`,
                primaryManager,
                totalBranchStaff,
                totalBranchCustomers,
                fmtRs(overallCollected),
                fmtRs(overallArrears),
                'Active',
              ]
            : [
                'TOTAL',
                `${branchRows.length} Branch(es)`,
                primaryManager,
                totalBranchStaff,
                totalBranchCustomers,
                fmtRs(overallCollected),
                fmtRs(overallArrears),
                `${branchRows.reduce((s, b) => s + b.groupLoansCount, 0)} (${fmtRs(branchRows.reduce((s, b) => s + b.groupLoansAmount, 0))})`,
                `${branchRows.reduce((s, b) => s + b.goldLoansCount, 0)} (${fmtRs(branchRows.reduce((s, b) => s + b.goldLoansAmount, 0))})`,
                `${branchRows.reduce((s, b) => s + b.businessLoansCount, 0)} (${fmtRs(branchRows.reduce((s, b) => s + b.businessLoansAmount, 0))})`,
                fmtRs(overallFDValue),
                'Active',
              ],
        ]
      : [];

  // Register section data (Monthly EOD Register active days)
  const registerDays = calendar
    ? (() => {
        const active = calendar.days.filter(
          (d) => d.hasActivity || d.isToday || (selectedDate && d.rawDate === selectedDate)
        );
        return active.length > 0 ? active : calendar.days;
      })()
    : [];

  const registerHeaders = [
    'Date & Day',
    'Collection Amount',
    'Arrear / Pending Amt',
    'Group Loans',
    'Gold Loans',
    'Business Loans',
    'Total New Loans',
    'EOD Status',
  ];
  const registerTableRows: (string | number)[][] = registerDays.map((d) => [
    `${d.dateDisplay} (${d.dayOfWeek})`,
    `${fmtRs(d.collectionsAmount)} (${d.collectionsCount})`,
    `${fmtRs(d.pendingAmount)} (${d.pendingCount})`,
    `${d.newGroupLoansCount} (${fmtRs(d.newGroupLoansAmount)})`,
    `${d.goldLoansCount} (${fmtRs(d.goldLoansAmount)})`,
    `${d.businessLoansCount} (${fmtRs(d.businessLoansAmount)})`,
    `${d.totalNewLoansCount} (${fmtRs(d.totalNewLoansAmount)})`,
    d.eodStatus,
  ]);
  const registerFoot: (string | number)[][] = calendar
    ? [
        [
          `MONTH TOTAL (${calendar.monthLabel})`,
          `${fmtRs(calendar.totals.collectionsAmount)} (${calendar.totals.collectionsCount})`,
          `${fmtRs(calendar.totals.pendingAmount)} (${calendar.totals.pendingCount})`,
          `${calendar.totals.newGroupLoansCount} (${fmtRs(calendar.totals.newGroupLoansAmount)})`,
          `${calendar.totals.goldLoansCount} (${fmtRs(calendar.totals.goldLoansAmount)})`,
          `${calendar.totals.businessLoansCount} (${fmtRs(calendar.totals.businessLoansAmount)})`,
          `${calendar.totals.totalNewLoansCount} (${fmtRs(calendar.totals.totalNewLoansAmount)})`,
          `${calendar.activeDays} Active Days`,
        ],
      ]
    : [];

  // Extra Sections builder
  const extraSections: PDFReportSection[] = [];

  // 1. Primary table selection by viewMode, plus secondary inclusion of the other summaries
  let primarySectionTitle = excludeBranchPortfolio
    ? '1. Branch Master Summary — Collection & Arrear Overview'
    : '1. Branch Master Summary — Collection, Arrears & Loan Portfolio';
  let primaryHeaders = branchOverviewHeaders;
  let primaryRows = branchOverviewRows;
  let primaryFoot: (string | number)[][] | undefined =
    branchOverviewFoot.length > 0 ? branchOverviewFoot : undefined;

  if (viewMode === 'calendar' && dayReport) {
    primarySectionTitle = `1. Daily Branch EOD Summary — ${dayReport.dateDisplay} (${dayReport.dayOfWeek})`;
    primaryHeaders = [
      'Branch Code',
      'Branch Name',
      'Manager',
      'Collection Amount',
      'Arrear / Pending Amt',
      'Group Loans',
      'Gold Loans',
      'Business Loans',
      'Total New Loans',
      'EOD Status',
    ];
    primaryRows = dayReport.branchRows.map((b) => [
      b.branchCode,
      b.branchName,
      b.manager,
      `${fmtRs(b.collectionsAmount)} (${b.collectionsCount})`,
      `${fmtRs(b.pendingAmount)} (${b.pendingCount})`,
      `${b.newGroupLoansCount} (${fmtRs(b.newGroupLoansAmount)})`,
      `${b.goldLoansCount} (${fmtRs(b.goldLoansAmount)})`,
      `${b.businessLoansCount} (${fmtRs(b.businessLoansAmount)})`,
      `${b.totalNewLoansCount} (${fmtRs(b.totalNewLoansAmount)})`,
      b.eodStatus,
    ]);
    primaryFoot = [
      [
        'DAY TOTAL',
        dayReport.dateDisplay,
        dayReport.dayOfWeek,
        `${fmtRs(dayReport.totals.collectionsAmount)} (${dayReport.totals.collectionsCount})`,
        `${fmtRs(dayReport.totals.pendingAmount)} (${dayReport.totals.pendingCount})`,
        `${dayReport.totals.newGroupLoansCount} (${fmtRs(dayReport.totals.newGroupLoansAmount)})`,
        `${dayReport.totals.goldLoansCount} (${fmtRs(dayReport.totals.goldLoansAmount)})`,
        `${dayReport.totals.businessLoansCount} (${fmtRs(dayReport.totals.businessLoansAmount)})`,
        `${dayReport.totals.totalNewLoansCount} (${fmtRs(dayReport.totals.totalNewLoansAmount)})`,
        `${dayReport.totals.collectionsCount + dayReport.totals.pendingCount + dayReport.totals.totalNewLoansCount} Events`,
      ],
    ];

    // Also include cumulative Branch Overview so cumulative Collection/Arrears/Staff/FD never disappear
    if (branchOverviewRows.length > 0) {
      extraSections.push({
        title: 'Cumulative Branch Operational, Collection & Arrear Summary',
        badge: `${branchRows.length} Branch(es)`,
        headers: branchOverviewHeaders,
        rows: branchOverviewRows,
        foot: branchOverviewFoot.length > 0 ? branchOverviewFoot : undefined,
      });
    }
  } else if (viewMode === 'register' && calendar) {
    primarySectionTitle = `1. Monthly Branch EOD Register — ${calendar.monthLabel}`;
    primaryHeaders = registerHeaders;
    primaryRows = registerTableRows;
    primaryFoot = registerFoot.length > 0 ? registerFoot : undefined;

    if (branchOverviewRows.length > 0) {
      extraSections.push({
        title: 'Cumulative Branch Operational, Collection & Arrear Summary',
        badge: `${branchRows.length} Branch(es)`,
        headers: branchOverviewHeaders,
        rows: branchOverviewRows,
        foot: branchOverviewFoot.length > 0 ? branchOverviewFoot : undefined,
      });
    }
  }

  // 2. Loan Portfolio Breakdown by Vertical (hidden for Branch Manager when requested)
  if (loanPortfolio && !excludeBranchPortfolio) {
    extraSections.push({
      title: 'Branch Loan Portfolio Breakdown by Vertical',
      badge: `${loanPortfolio.totalPortfolio.totalLoanCount} Total Loans`,
      headers: ['Loan Vertical', 'Loan Count', 'Disbursed Amount', 'Outstanding Amount', 'Pending Approvals'],
      rows: [
        [
          '1. Group Loans',
          loanPortfolio.groupLoans.count,
          fmtRs(loanPortfolio.groupLoans.totalDisbursed),
          fmtRs(loanPortfolio.groupLoans.totalOutstanding),
          loanPortfolio.groupLoans.totalPending,
        ],
        [
          '2. Gold Loans (Vault)',
          loanPortfolio.goldLoans.count,
          fmtRs(loanPortfolio.goldLoans.totalDisbursed),
          fmtRs(loanPortfolio.goldLoans.totalOutstanding),
          loanPortfolio.goldLoans.totalPending,
        ],
        [
          '3. Business Loans',
          loanPortfolio.businessLoans.count,
          fmtRs(loanPortfolio.businessLoans.totalDisbursed),
          fmtRs(loanPortfolio.businessLoans.totalOutstanding),
          loanPortfolio.businessLoans.totalPending,
        ],
      ],
      foot: [
        [
          'TOTAL BRANCH LOAN PORTFOLIO',
          loanPortfolio.totalPortfolio.totalLoanCount,
          fmtRs(loanPortfolio.totalPortfolio.totalDisbursed),
          fmtRs(loanPortfolio.totalPortfolio.totalOutstanding),
          loanPortfolio.totalPortfolio.totalPending,
        ],
      ],
    });
  }

  // 3. Monthly EOD Register (when not already primary)
  if (viewMode !== 'register' && registerTableRows.length > 0 && calendar) {
    extraSections.push({
      title: `Daily Collection & Arrear Register (${calendar.monthLabel})`,
      badge: `${calendar.activeDays} Active Days`,
      headers: registerHeaders,
      rows: registerTableRows,
      foot: registerFoot.length > 0 ? registerFoot : undefined,
    });
  }

  // 4. Collection Receipts Detail (Day-level if present, else Branch Collection Ledger)
  const dayColList = dayReport?.collections || [];
  if (dayColList.length > 0) {
    const sumAmt = dayColList.reduce((s, c) => s + (Number(c.amount) || 0), 0);
    extraSections.push({
      title: `Collection Receipts Ledger — ${dayReport?.dateDisplay || 'Selected Day'}`,
      badge: `${dayColList.length} Receipts | ${fmtRs(sumAmt)}`,
      headers: ['Date / Time', 'Group / Vertical', 'Customer Name', 'Loan ID', 'Receipt No', 'Collected By', 'Collection Amt'],
      rows: dayColList.map((c) => [
        `${c.dateDisplay} ${c.time}`.trim(),
        `${c.groupName || '-'} (${c.loanVertical})`,
        c.customerName,
        c.loanId,
        c.receiptNumber,
        c.collectedBy,
        fmtRs(c.amount),
      ]),
      foot: [['TOTAL COLLECTION RECEIPTS', '-', '-', '-', `${dayColList.length} Receipts`, '-', fmtRs(sumAmt)]],
    });
  } else if (branchCollections.length > 0) {
    const sumAmt = branchCollections.reduce((s, c) => s + (Number(c.amount) || 0), 0);
    extraSections.push({
      title: 'Branch Collection Receipts Ledger',
      badge: `${branchCollections.length} Receipts | ${fmtRs(sumAmt)}`,
      headers: ['Date', 'Group', 'Customer Name', 'Loan ID', 'Collected By', 'Mode', 'Collection Amt'],
      rows: branchCollections.slice(0, 100).map((c) => [
        c.dateDisplay || c.date || '-',
        c.groupName || '-',
        c.customerName,
        c.loanId,
        c.collectedBy || '-',
        c.paymentMode || 'Cash',
        fmtRs(c.amount),
      ]),
      foot: [['TOTAL BRANCH COLLECTIONS', '-', '-', '-', `${branchCollections.length} Receipts`, '-', fmtRs(sumAmt)]],
    });
  }

  // 5. Arrear / Pending Amount Breakdown (Day-level + Branch Pending Ledger)
  const dayPendingList = dayReport?.pendingEntries || [];
  if (dayPendingList.length > 0) {
    const sumArrear = dayPendingList.reduce(
      (s, p) => s + (p.pendingAmount > 0 ? p.pendingAmount : Math.max(0, (p.expectedAmount || 0) - (p.amount || 0))),
      0
    );
    extraSections.push({
      title: `Arrear / Pending Amount Details — ${dayReport?.dateDisplay || 'Selected Day'}`,
      badge: `${dayPendingList.length} Accounts | ${fmtRs(sumArrear)}`,
      headers: ['Group', 'Customer Name', 'Loan ID', 'Assigned CRO', 'Branch', 'Status', 'Arrear Amount'],
      rows: dayPendingList.map((p) => {
        const val = p.pendingAmount > 0 ? p.pendingAmount : Math.max(0, (p.expectedAmount || 0) - (p.amount || 0));
        return [
          p.groupName || '-',
          p.customerName,
          p.loanId,
          p.collectedBy || '-',
          p.branchName || branchText,
          p.status || 'Pending',
          fmtRs(val),
        ];
      }),
      foot: [['TOTAL ARREAR / PENDING', '-', '-', '-', `${dayPendingList.length} Accounts`, '-', fmtRs(sumArrear)]],
    });
  } else if (branchArrears.length > 0) {
    const sumArrear = branchArrears.reduce((s, p) => s + (Number(p.pendingAmount) || 0), 0);
    extraSections.push({
      title: 'Branch Arrear / Pending Amount Register',
      badge: `${branchArrears.length} Accounts | ${fmtRs(sumArrear)}`,
      headers: ['Customer Name', 'Loan ID', 'Assigned CRO', 'Due Amount', 'Reason / Status', 'Branch', 'Arrear Amount'],
      rows: branchArrears.slice(0, 100).map((p) => [
        p.customerName,
        p.loanId,
        p.agentName || '-',
        fmtRs(p.dueAmount),
        p.ncReasonCode || 'Pending Collection',
        p.branchName || branchText,
        fmtRs(p.pendingAmount),
      ]),
      foot: [['TOTAL BRANCH ARREARS', '-', '-', '-', `${branchArrears.length} Accounts`, '-', fmtRs(sumArrear)]],
    });
  }

  // 6. New Loans Originated Today (if any)
  const newLoans = dayReport?.newLoans || [];
  if (newLoans.length > 0) {
    const sumNew = newLoans.reduce((s, l) => s + (Number(l.amount) || 0), 0);
    extraSections.push({
      title: `New Loans Disbursed / Originated — ${dayReport?.dateDisplay || ''}`,
      badge: `${newLoans.length} Loans | ${fmtRs(sumNew)}`,
      headers: ['Loan Vertical', 'Loan ID', 'Customer Name', 'Product / Details', 'Branch', 'Status', 'Loan Amount'],
      rows: newLoans.map((l) => [
        l.vertical,
        l.id,
        l.customerName,
        l.subtitle || '-',
        l.branchName,
        l.status,
        fmtRs(l.amount),
      ]),
      foot: [['TOTAL NEW LOANS', '-', '-', '-', `${newLoans.length} Loans`, '-', fmtRs(sumNew)]],
    });
  }

  return {
    title,
    subtitle:
      subtitle ||
      (excludeBranchPortfolio
        ? `${branchText} • Collection Amount & Arrear Amount Statement`
        : `${branchText} • Complete Collection Amount, Arrear Amount & Multi-Vertical Portfolio Statement`),
    startDate: periodStart,
    endDate: periodEnd,
    branch: branchText,
    highlightsBar,
    sectionTitle: primarySectionTitle,
    headers: primaryHeaders,
    rows: primaryRows,
    foot: primaryFoot,
    summaryItems,
    extraSections: extraSections.length > 0 ? extraSections : undefined,
    orientation: 'landscape',
    fileName:
      input.fileName ||
      `GLF_Branch_Report_${viewMode}_${dayReport?.rawDate || calendar?.monthStr || 'live'}.pdf`,
  };
}
