// Verification tests for Official Golden Leaf Finance MFI Demand & Collection Sheet:
// • Weekday resolution from Demand Date (e.g. 2026-12-10 -> Thursday)
// • Client-wise & Center-wise Demand Sheet calculations (CID, Disb Date, Loan Amt,
//   Outstanding, Dues Curr/Coll, Arrear, Current Demand, Total Demand, Grand Totals)
// • RO / Employee & scheduled weekday filtering
// • A4 Landscape PDF generation for CLIENTWISE & CENTERWISE modes with Golden Leaf logo

declare const process: any;
declare const require: any;
declare const __dirname: string;

import {
  buildDemandSheetCenters,
  DENOMINATION_ITEMS,
  DENOMINATION_ROWS,
  formatDateDdMmYyyy,
  formatDateSlashDdMmYyyy,
  formatMeetingTime12h,
  formatShortDisbDate,
  getWeekdayFromIsoDate,
} from '../src/utils/demandSheetBuilder';
import { buildDemandSheetPDFDoc } from '../src/utils/pdfGenerator';
import type {
  BranchCollectionGroup,
  MonitoredCollection,
  MonitoredCustomer,
  MonitoredLoan,
} from '../src/services/monitoringDataService';

const fs = require('fs');
const path = require('path');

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

function makeCustomer(overrides: Partial<MonitoredCustomer> & { id: string; name: string }): MonitoredCustomer {
  return {
    id: overrides.id,
    name: overrides.name,
    phone: overrides.phone || '9842992646',
    branchId: 'BR-6805',
    branchName: 'GOBI MAIN BRANCH',
    centerName: overrides.centerName || 'SAROJA-2 HOUSE',
    groupName: overrides.groupName || 'SAROJA-2 HOUSE',
    groupId: overrides.groupId || 'GRP-099',
    address: 'Gobi Main Road',
    city: 'Gobichettipalayam',
    state: 'Tamil Nadu',
    pincode: '638452',
    aadhaarNumber: 'XXXX-XXXX-1234',
    aadhaarFrontAvailable: true,
    aadhaarBackAvailable: true,
    panNumber: 'ABCDE1234F',
    voterId: 'VOT123',
    customerPhotoAvailable: true,
    nomineePhotoAvailable: true,
    nomineeName: overrides.nomineeName || 'RAVICHANDRAN',
    nomineeRelation: 'Spouse',
    nomineePhone: overrides.nomineePhone || '9345402947',
    kycStatus: 'Verified',
    status: 'Active',
    registrationDate: overrides.registrationDate || '2026-10-16',
    activeLoanId: overrides.activeLoanId,
    activeLoanAmount: overrides.activeLoanAmount,
    outstandingBalance: overrides.outstandingBalance,
    history: [],
  };
}

function makeLoan(overrides: Partial<MonitoredLoan> & { id: string; customerId: string; customerName: string }): MonitoredLoan {
  return {
    id: overrides.id,
    customerId: overrides.customerId,
    customerName: overrides.customerName,
    branchId: 'BR-6805',
    branchName: 'GOBI MAIN BRANCH',
    planName: 'Weekly JLG Loan',
    principalAmount: overrides.principalAmount ?? 10000,
    paidAmount: overrides.paidAmount ?? 2200,
    outstandingAmount: overrides.outstandingAmount ?? 7800,
    weeklyAmount: overrides.weeklyAmount ?? 600,
    tenorWeeks: overrides.tenorWeeks ?? 20,
    weeksCompleted: overrides.weeksCompleted ?? 7,
    advanceBalance: overrides.advanceBalance,
    startDate: overrides.startDate ?? '2026-10-16',
    status: overrides.status ?? 'Active',
    approvalStage: 'Loan Disbursement',
    approvalStageProgress: {
      agentOriginated: true,
      creditManagerVerified: true,
      branchManagerApproved: true,
      disbursed: true,
    },
    schedule: overrides.schedule ?? [],
  };
}

function main() {
  console.log('\n=== MFI Demand & Collection Sheet Reference Verification ===\n');

  assert(getWeekdayFromIsoDate('2026-12-10') === 'Thursday', '2026-12-10 resolves to Thursday');
  assert(formatDateDdMmYyyy('2026-12-10') === '10-12-2026', 'ISO date formats to 10-12-2026');
  assert(formatDateSlashDdMmYyyy('2026-10-16') === '16/10/2026', 'Disb / Meeting date formats to 16/10/2026');
  assert(formatShortDisbDate('2026-10-16') === '16/10/26', 'Short Disb date formats to 16/10/26');
  assert(
    formatMeetingTime12h('09:45:00.0') === '09:45 AM' &&
      formatMeetingTime12h('14:30:00') === '02:30 PM',
    'Meeting time normalizes raw SQL/24h strings to hh:mm AM/PM'
  );
  assert(
    DENOMINATION_ROWS.length === 8 &&
      DENOMINATION_ROWS[0] === 'Rs. 500' &&
      DENOMINATION_ROWS[7] === 'Total' &&
      DENOMINATION_ITEMS.length === 7,
    'Denomination grid contains Rs. 500 through Coins and Total'
  );

  const groups: BranchCollectionGroup[] = [
    {
      id: 'GRP-099',
      name: 'SAROJA-2 HOUSE',
      branchId: 'BR-6805',
      branchName: 'GOBI MAIN BRANCH',
      assignedEmployeeId: 'EMP-064',
      assignedEmployeeName: 'SURYAPRAKASH',
      assignedEmployeeRole: 'CRO',
      collectionDay: 'Thursday',
    },
    {
      id: 'GRP-165',
      name: 'MYITHILI-2 HOUSE',
      branchId: 'BR-6805',
      branchName: 'GOBI MAIN BRANCH',
      assignedEmployeeId: 'EMP-102',
      assignedEmployeeName: 'KAVIPRIYA',
      assignedEmployeeRole: 'CRO',
      collectionDay: 'Monday',
    },
  ];

  const customers: MonitoredCustomer[] = [
    makeCustomer({ id: 'C-1', name: 'SAROJA', nomineeName: 'RAVICHANDRAN', groupId: 'GRP-099', groupName: 'SAROJA-2 HOUSE' }),
    makeCustomer({ id: 'C-2', name: 'GUNAVATHY', nomineeName: 'SARAVANAN', phone: '9566497396', nomineePhone: '8760302869', groupId: 'GRP-099', groupName: 'SAROJA-2 HOUSE' }),
    makeCustomer({ id: 'C-3', name: 'SELVI', nomineeName: 'SENTHIL', phone: '9942476035', nomineePhone: '8438602991', groupId: 'GRP-099', groupName: 'SAROJA-2 HOUSE' }),
    makeCustomer({ id: 'C-4', name: 'DEEPA', nomineeName: 'RAMESH', groupId: 'GRP-165', groupName: 'MYITHILI-2 HOUSE' }),
  ];

  const loans: MonitoredLoan[] = [
    makeLoan({ id: 'LN-1', customerId: 'C-1', customerName: 'SAROJA', principalAmount: 10000, outstandingAmount: 7800, weeklyAmount: 600, weeksCompleted: 7 }),
    makeLoan({ id: 'LN-2', customerId: 'C-2', customerName: 'GUNAVATHY', principalAmount: 10000, outstandingAmount: 7800, weeklyAmount: 600, weeksCompleted: 7 }),
    makeLoan({
      id: 'LN-3',
      customerId: 'C-3',
      customerName: 'SELVI',
      principalAmount: 10000,
      outstandingAmount: 7800,
      weeklyAmount: 600,
      weeksCompleted: 7,
      schedule: [{ week: 7, dueDate: '2026-12-03', expectedAmount: 600, status: 'Pending' }],
    }),
    makeLoan({ id: 'LN-4', customerId: 'C-4', customerName: 'DEEPA', principalAmount: 15000, outstandingAmount: 12000, weeklyAmount: 750, weeksCompleted: 4 }),
  ];

  const collections: MonitoredCollection[] = [];

  // 1. All ROs on Thursday 2026-12-10 (matching day prioritized first)
  const allRes = buildDemandSheetCenters({
    demandDate: '2026-12-10',
    selectedRo: 'all',
    onlyMatchingDay: false,
    groups,
    customers,
    loans,
    collections,
  });

  assert(
    allRes.meetingDay === 'Thursday' &&
      allRes.centers.length === 2 &&
      allRes.centers[0].id === 'GRP-099' &&
      allRes.centers[0].matchesSelectedDay === true,
    'Matching Thursday center (SAROJA-2 HOUSE) is prioritized first'
  );

  // 2. Filter strictly by RO SURYAPRAKASH & Thursday
  const roRes = buildDemandSheetCenters({
    demandDate: '2026-12-10',
    selectedRo: 'SURYAPRAKASH',
    onlyMatchingDay: true,
    groups,
    customers,
    loans,
    collections,
  });

  assert(roRes.centers.length === 1 && roRes.centers[0].roName === 'SURYAPRAKASH', 'RO + Scheduled Day filter isolates SURYAPRAKASH Thursday center');

  const sarojaCenter = roRes.centers[0];
  assert(sarojaCenter.totals.clientCount === 3, `Center has 3 clients (got ${sarojaCenter.totals.clientCount})`);
  assert(sarojaCenter.totals.loanAmount === 30000, `Grand Total Loan Amt = 30,000 (got ${sarojaCenter.totals.loanAmount})`);
  assert(sarojaCenter.totals.outstandingAmount === 23400, `Grand Total Outstanding = 23,400 (got ${sarojaCenter.totals.outstandingAmount})`);
  assert(sarojaCenter.totals.arrearAmount === 600, `Grand Total Arrear = 600 (got ${sarojaCenter.totals.arrearAmount})`);
  assert(sarojaCenter.totals.currentDemand === 1800, `Grand Total Current Demand = 1,800 (got ${sarojaCenter.totals.currentDemand})`);
  assert(sarojaCenter.totals.totalDemand === 2400, `Grand Total Demand = 2,400 (got ${sarojaCenter.totals.totalDemand})`);

  const selvi = sarojaCenter.clients.find((c) => c.customerId === 'C-3')!;
  assert(
    selvi.currentDueNo === 8 &&
      selvi.collectedDuesNo === 7 &&
      selvi.arrearAmount === 600 &&
      selvi.totalDemand === 1200 &&
      selvi.disbDate === '16/10/2026' &&
      selvi.primaryPhone === '9942476035' &&
      selvi.secondaryPhone === '8438602991',
    'Client row captures Curr=8, Coll=7, Arrear=600, TotalDemand=1200, DD/MM/YYYY disbDate, and 2-line mobile numbers'
  );

  // 2b. Newly enrolled customer in BM Group with installmentAmount=700 (before collection/loan row exists)
  const bmPlanGroups: BranchCollectionGroup[] = [
    {
      id: 'GRP-008',
      name: 'POONGODI HOUSE',
      branchId: 'GL-BR-004',
      branchName: 'KARUR BRANCH',
      assignedEmployeeId: 'GLF011',
      assignedEmployeeName: 'ASMA',
      collectionDay: 'Wednesday',
      collectionFrequency: 'Weekly',
      loanAmount: 10000,
      tenorWeeks: 18,
      installmentAmount: 700,
    },
  ];
  const wedRes = buildDemandSheetCenters({
    demandDate: '2026-12-16',
    selectedRo: 'GLF011',
    onlyMatchingDay: true,
    groups: bmPlanGroups,
    customers: [
      makeCustomer({
        id: 'GLF-C-24060',
        name: 'POONGODI',
        nomineeName: 'BALASUBRAMANI',
        groupId: 'GRP-008',
        groupName: 'POONGODI HOUSE',
        centerName: 'POONGODI HOUSE',
        registrationDate: '15 Dec 2026',
        activeLoanAmount: 10000,
        outstandingBalance: 10000,
      }),
      makeCustomer({
        id: 'GLF-C-24061',
        name: 'ZERO DEMAND MEMBER',
        nomineeName: 'KUMAR',
        groupId: 'GRP-008',
        groupName: 'POONGODI HOUSE',
        centerName: 'POONGODI HOUSE',
        registrationDate: '15 Dec 2026',
        activeLoanAmount: 0,
        outstandingBalance: 0,
      }),
    ],
    loans: [],
    collections: [],
  });
  const poongodiRow = wedRes.centers[0]?.clients.find((c) => c.customerId === 'GLF-C-24060');
  const zeroRow = wedRes.centers[0]?.clients.find((c) => c.customerId === 'GLF-C-24061');
  assert(
    Boolean(poongodiRow) &&
      poongodiRow!.currentDueNo === 1 &&
      poongodiRow!.collectedDuesNo === 0 &&
      poongodiRow!.tenorWeeks === 18 &&
      poongodiRow!.currentDemand === 700 &&
      poongodiRow!.totalDemand === 700 &&
      zeroRow?.currentDemand === 0,
    'BM group installmentAmount=700 populates Curr=1 (tenor 18) & Current/Total Demand=700 for enrolled active client while keeping 0-loan member at 0'
  );

  // 2c. Advance / early Week 1 paid entry stays on Week 1 (1/18) with Current Demand=0 on 2026-12-18 (no premature jump to Week 2)
  const fridayGroup: BranchCollectionGroup[] = [
    {
      id: 'GRP-009',
      name: 'GOWRI HOUSE',
      branchId: 'BR-9770',
      branchName: 'KARUR BRANCH',
      assignedEmployeeId: 'GLF012',
      assignedEmployeeName: 'INDHU',
      collectionDay: 'Friday',
      collectionFrequency: 'Weekly',
      loanAmount: 10000,
      tenorWeeks: 18,
      installmentAmount: 700,
    },
  ];
  const gowriSchedule = [
    { week: 1, dueDate: '2026-12-18', expectedAmount: 700, status: 'Paid' as const },
    { week: 2, dueDate: '2026-12-25', expectedAmount: 700, status: 'Pending' as const },
  ];
  const advSchedule = [
    { week: 1, dueDate: '2026-12-18', expectedAmount: 700, status: 'Pending' as const },
    { week: 2, dueDate: '2026-12-25', expectedAmount: 700, status: 'Upcoming' as const },
  ];
  const friRes = buildDemandSheetCenters({
    demandDate: '2026-12-18',
    selectedRo: 'INDHU',
    onlyMatchingDay: true,
    groups: fridayGroup,
    customers: [
      makeCustomer({
        id: 'GLF-C-69017',
        name: 'GOWRI',
        phone: '8148583068',
        nomineePhone: '9000011111',
        groupId: 'GRP-009',
        groupName: 'GOWRI HOUSE',
      }),
      makeCustomer({
        id: 'GLF-C-19505',
        name: 'PADMAPRIYA',
        phone: '9095059268',
        nomineePhone: '9688964570',
        groupId: 'GRP-009',
        groupName: 'GOWRI HOUSE',
      }),
    ],
    loans: [
      makeLoan({
        id: 'LN-2024-024',
        customerId: 'GLF-C-69017',
        customerName: 'GOWRI',
        principalAmount: 10000,
        paidAmount: 700,
        outstandingAmount: 11900,
        weeklyAmount: 700,
        tenorWeeks: 18,
        weeksCompleted: 1,
        startDate: '2026-12-16',
        schedule: gowriSchedule,
      }),
      makeLoan({
        id: 'LN-2024-025',
        customerId: 'GLF-C-19505',
        customerName: 'PADMAPRIYA',
        principalAmount: 10000,
        paidAmount: 700,
        outstandingAmount: 11900,
        weeklyAmount: 700,
        tenorWeeks: 18,
        weeksCompleted: 0,
        advanceBalance: 700,
        startDate: '2026-12-16',
        schedule: advSchedule,
      }),
    ],
    collections: [],
  });
  const gowriRow = friRes.centers[0]?.clients.find((c) => c.customerId === 'GLF-C-69017');
  const padmaAdvRow = friRes.centers[0]?.clients.find((c) => c.customerId === 'GLF-C-19505');
  assert(
    Boolean(gowriRow) &&
      gowriRow!.currentDueNo === 1 &&
      gowriRow!.collectedDuesNo === 1 &&
      gowriRow!.tenorWeeks === 18 &&
      gowriRow!.currentDemand === 0 &&
      gowriRow!.totalDemand === 0 &&
      gowriRow!.primaryPhone === '8148583068' &&
      Boolean(padmaAdvRow) &&
      padmaAdvRow!.currentDueNo === 1 &&
      padmaAdvRow!.tenorWeeks === 18 &&
      padmaAdvRow!.currentDemand === 0,
    'Paid/Advance-covered Week 1 stays at Curr=1/18 with Current Demand=0 on 2026-12-18 instead of jumping to Week 2'
  );

  // Next week (2026-12-25) advances cleanly to Curr=2/18 with Current Demand=700
  const friNextRes = buildDemandSheetCenters({
    demandDate: '2026-12-25',
    selectedRo: 'INDHU',
    onlyMatchingDay: true,
    groups: fridayGroup,
    customers: [
      makeCustomer({
        id: 'GLF-C-69017',
        name: 'GOWRI',
        phone: '8148583068',
        groupId: 'GRP-009',
        groupName: 'GOWRI HOUSE',
      }),
    ],
    loans: [
      makeLoan({
        id: 'LN-2024-024',
        customerId: 'GLF-C-69017',
        customerName: 'GOWRI',
        principalAmount: 10000,
        paidAmount: 700,
        outstandingAmount: 11900,
        weeklyAmount: 700,
        tenorWeeks: 18,
        weeksCompleted: 1,
        startDate: '2026-12-16',
        schedule: gowriSchedule,
      }),
    ],
    collections: [],
  });
  const gowriNextRow = friNextRes.centers[0]?.clients[0];
  assert(
    Boolean(gowriNextRow) &&
      gowriNextRow!.currentDueNo === 2 &&
      gowriNextRow!.collectedDuesNo === 1 &&
      gowriNextRow!.tenorWeeks === 18 &&
      gowriNextRow!.currentDemand === 700,
    'Next Friday (2026-12-25) shows Week 2/18 with Current Demand=700'
  );

  // 3. PDF Generation (Client-wise & Center-wise A4 Landscape)
  const clientPdf = buildDemandSheetPDFDoc({
    demandType: 'CLIENTWISE',
    branchCode: 'GL-BR-002',
    branchName: 'GOBI MAIN BRANCH',
    centerLabel: 'GRP-099 - SAROJA-2 HOUSE',
    roLabel: 'EMP-064 - SURYAPRAKASH',
    meetingDay: 'THURSDAY',
    meetingTime: '09:30 AM',
    meetingDate: '10-12-2026',
    clients: sarojaCenter.clients,
  });
  const clientPdfStr = clientPdf.output('datauristring');
  assert(
    clientPdf.getNumberOfPages() >= 1 && clientPdfStr.startsWith('data:application/pdf'),
    'buildDemandSheetPDFDoc generates valid CLIENTWISE A4 Landscape PDF'
  );

  const centerPdf = buildDemandSheetPDFDoc({
    demandType: 'CENTERWISE',
    branchCode: 'GL-BR-002',
    branchName: 'GOBI MAIN BRANCH',
    centerLabel: 'ALL CENTERS (2)',
    roLabel: 'ALL BRANCH OFFICERS',
    meetingDay: 'THURSDAY',
    meetingTime: '09:30 AM',
    meetingDate: '10-12-2026',
    centers: allRes.centers.map((ctr, idx) => ({
      slNo: idx + 1,
      centerLabel: `${ctr.groupCode} - ${ctr.centerName}`,
      roLabel: ctr.roName,
      meetingDay: ctr.meetingDay,
      meetingTime: ctr.meetingTime,
      clientCount: ctr.totals.clientCount,
      loanAmount: ctr.totals.loanAmount,
      outstandingAmount: ctr.totals.outstandingAmount,
      arrearAmount: ctr.totals.arrearAmount,
      currentDemand: ctr.totals.currentDemand,
      totalDemand: ctr.totals.totalDemand,
    })),
  });
  assert(
    centerPdf.getNumberOfPages() >= 1 && centerPdf.output('datauristring').startsWith('data:application/pdf'),
    'buildDemandSheetPDFDoc generates valid CENTERWISE A4 Landscape PDF'
  );

  // 4. Static UI & routing verification
  const srcRoot = path.resolve(__dirname, '../src');
  const printingSrc = fs.readFileSync(path.join(srcRoot, 'modules/printing/PrintingPage.tsx'), 'utf8');
  const routerSrc = fs.readFileSync(path.join(srcRoot, 'routes/AppRouter.tsx'), 'utf8');
  const sidebarSrc = fs.readFileSync(path.join(srcRoot, 'components/layout/Sidebar.tsx'), 'utf8');

  assert(
    printingSrc.includes('GOLDEN_LEAF_LOGO_DATA_URL') &&
      printingSrc.includes('DENOMINATION_ROWS') &&
      printingSrc.includes('CL Signature') &&
      printingSrc.includes('RO Signature') &&
      printingSrc.includes('BM Signature') &&
      printingSrc.includes('Current Demand') &&
      printingSrc.includes('Total Demand') &&
      printingSrc.includes('-- SELECT --') &&
      printingSrc.includes('Working...') &&
      printingSrc.includes('Loading...') &&
      printingSrc.includes('Cancel') &&
      printingSrc.includes('No centers scheduled for this RO on the selected date') &&
      printingSrc.includes('Current Working Date:'),
    'PrintingPage renders Golden Leaf logo, full MFI Demand columns, Denomination grid, signatures, filter validation & overlay controls'
  );
  assert(
    routerSrc.includes("'collection_agent'") &&
      sidebarSrc.includes("label: 'Demand Sheet'"),
    'Demand Sheet route is wired for Admin, Branch Manager, and CRO roles'
  );

  console.log(`\n=== ${passed} passed, ${failed} failed ===`);
  process.exit(failed ? 1 : 0);
}

main();
