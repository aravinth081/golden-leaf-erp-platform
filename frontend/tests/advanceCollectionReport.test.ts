// Tests for BM / Admin Advance Collection Report:
// 1. Released Group & Business Advance collections appear automatically in getAdvanceCollectionReport
// 2. Excludes non-advance regular collections
// 3. Captures Member Name, ID, Phone, Collector Name & ID, Amount, Date, Exact Time & Mode
// 4. Preview/Download PDF output renders Ledger + Collector Attribution + Member Summary
// 5. Sidebar includes Advance Collection Report for Branch Manager & Admin

declare const process: any;
declare const require: any;
declare const __dirname: string;

const fs = require('fs');
const path = require('path');

import {
  saveMonitoredCollections,
  saveMonitoredCustomers,
  type MonitoredCollection,
  type MonitoredCustomer,
} from '../src/services/monitoringDataService';
import { businessLoanService } from '../src/services/businessLoanService';
import { getAdvanceCollectionReport } from '../src/services/reportsDataService';
import { buildAdvanceReportPDFOptions } from '../src/utils/advanceReportPdf';
import { buildReportPDFDoc } from '../src/utils/pdfGenerator';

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

localStorage.setItem(
  'glf_branches_master',
  JSON.stringify([
    {
      id: 'BR-6805',
      code: 'GL-BR-002',
      name: 'GOBI MAIN BRANCH',
      address: 'Erode Road',
      city: 'Gobi',
      state: 'Tamil Nadu',
      pincode: '638452',
      phone: '04285-222222',
      email: 'gobi@goldenleaf.finance',
      manager: 'Loki',
      openingDate: '2025-01-01',
      maxCapacity: 50,
      status: 'Active',
    },
  ])
);

const custs: MonitoredCustomer[] = [
  {
    id: 'GLF-C-5001',
    name: 'Malarvizhi S',
    phone: '9876505001',
    branchId: 'BR-6805',
    branchName: 'GOBI MAIN BRANCH',
    centerName: 'GRP-010 - Malar Sangam',
    groupName: 'Malar Sangam',
    groupId: 'GRP-010',
    address: 'Main St',
    city: 'Gobi',
    state: 'Tamil Nadu',
    pincode: '638452',
    aadhaarNumber: '111122223333',
    aadhaarFrontAvailable: true,
    aadhaarBackAvailable: true,
    panNumber: 'ABCDE1234F',
    voterId: 'TN12345',
    customerPhotoAvailable: true,
    nomineePhotoAvailable: false,
    nomineeName: 'Senthil',
    nomineeRelation: 'Spouse',
    nomineePhone: '9876505002',
    kycStatus: 'Verified',
    status: 'Active',
    registrationDate: '2026-12-01',
    history: [],
  },
];
saveMonitoredCustomers(custs);

const cols: MonitoredCollection[] = [
  {
    id: 'COL-ADV-1001',
    customerId: 'GLF-C-5001',
    customerName: 'Malarvizhi S',
    customerPhone: '9876505001',
    branchId: 'BR-6805',
    branchName: 'GOBI MAIN BRANCH',
    areaRoute: 'Malar Sangam',
    groupName: 'Malar Sangam',
    loanId: 'LN-ADV-001',
    installment: 'Advance Collection',
    expectedAmount: 1106,
    dueAmount: 1106,
    collectedAmount: 3500,
    pendingAmount: 0,
    agentName: 'Saravanan',
    agentId: 'GLF-GOB-01',
    date: '2026-12-13',
    time: '11:20 AM',
    status: 'advance',
    paymentMode: 'UPI (Advance Collection)',
    receiptNumber: 'GLF-ADV-261213-111',
    ncRemarks: 'Member paid 3 weeks advance',
  },
  {
    id: 'COL-REG-1002',
    customerId: 'GLF-C-5001',
    customerName: 'Malarvizhi S',
    customerPhone: '9876505001',
    branchId: 'BR-6805',
    branchName: 'GOBI MAIN BRANCH',
    areaRoute: 'Malar Sangam',
    groupName: 'Malar Sangam',
    loanId: 'LN-ADV-001',
    installment: 'Week 4',
    expectedAmount: 1106,
    dueAmount: 1106,
    collectedAmount: 1106,
    pendingAmount: 0,
    agentName: 'Saravanan',
    agentId: 'GLF-GOB-01',
    date: '2026-12-10',
    time: '09:30 AM',
    status: 'collected',
    paymentMode: 'Cash',
    receiptNumber: 'GLF-REG-261210-222',
  },
];
saveMonitoredCollections(cols);

// Also add a Business Loan Advance collection
const biz = businessLoanService.createApplication({
  branchId: 'BR-6805',
  branchName: 'GOBI MAIN BRANCH',
  customerName: 'Karthik Stores',
  primaryMobile: '9876509999',
  sanctionedAmount: 50000,
  netDisbursementAmount: 48100,
  exactEmiPerPeriod: 600,
  collectionFrequency: 'Daily',
  tenureUnits: 100,
  originatingCroId: 'GLF-GOB-02',
  originatingCroName: 'Kavipriya',
});
businessLoanService.recordCollection(
  biz.id,
  2400,
  4,
  'ADVANCE',
  'CASH',
  'GLF-GOB-02',
  'Kavipriya',
  '4 days advance paid at shop'
);

const report = getAdvanceCollectionReport({
  mode: 'all',
  branchId: 'BR-6805',
  sortOrder: 'desc',
});

assert(report.rows.length === 2, 'Includes both Group Advance and Business Advance records');
assert(
  !report.rows.some((r) => r.receiptNumber === 'GLF-REG-261210-222'),
  'Excludes non-advance regular installment collection'
);
assert(
  report.totals.totalAdvanceAmount === 5900 && report.totals.uniqueMembersCount === 2,
  'Computes exact total advance amount (Rs. 5,900) and unique member count (2)'
);

const groupAdvRow = report.rows.find((r) => r.receiptNumber === 'GLF-ADV-261213-111');
assert(
  Boolean(
    groupAdvRow &&
      groupAdvRow.customerName === 'Malarvizhi S' &&
      groupAdvRow.collectedBy === 'Saravanan' &&
      groupAdvRow.collectorId === 'GLF-GOB-01' &&
      groupAdvRow.time === '11:20 AM' &&
      groupAdvRow.dateDisplay === '13 Dec 2026' &&
      groupAdvRow.advanceAmount === 3500
  ),
  'Preserves Member, Collector Name & ID, Exact Time, Date & Amount on Advance row'
);
assert(
  report.collectorSummaries.length === 2 &&
    report.collectorSummaries.some((c) => c.collectorName === 'Saravanan' && c.totalAdvanceAmount === 3500) &&
    report.collectorSummaries.some((c) => c.collectorName === 'Kavipriya' && c.totalAdvanceAmount === 2400),
  'Tracks who collected how much advance in collectorSummaries'
);

// Check PDF Preview / Download content
const pdfOpts = buildAdvanceReportPDFOptions({
  title: 'Advance Collection Report',
  branchText: 'GOBI MAIN BRANCH',
  periodTag: 'all',
  report,
});
const pdfDoc = buildReportPDFDoc(pdfOpts);
const rawPdf = pdfDoc.output();

assert(
  rawPdf.includes('Malarvizhi S') &&
    rawPdf.includes('Saravanan') &&
    rawPdf.includes('GLF-ADV-261213-111') &&
    rawPdf.includes('11:20 AM') &&
    rawPdf.includes('Rs. 3,500') &&
    rawPdf.includes('COLLECTOR-WISE ADVANCE HOLDING') &&
    rawPdf.includes('MEMBER-WISE TOTAL ADVANCE SUMMARY'),
  'Advance Collection PDF contains Member, Collector, Exact Time, Receipt, Amount, and Summary Tables'
);

// Check Sidebar navigation contains Advance Collection Report for BM & Admin
const sidebarSrc = fs.readFileSync(
  path.resolve(__dirname, '../src/components/layout/Sidebar.tsx'),
  'utf8'
);
assert(
  sidebarSrc.includes("path: '/reports/advance', label: 'Advance Collection Report', roles: ['branch_manager']") &&
    sidebarSrc.includes("path: '/reports/advance', label: 'Advance Collection Report', roles: ['admin']"),
  'Sidebar exposes Advance Collection Report under Reports for Branch Manager and Admin'
);

console.log(`\nSummary: ${passed} passed, ${failed} failed.`);
if (failed > 0) process.exit(1);
