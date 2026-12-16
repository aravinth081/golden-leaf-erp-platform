// Verification tests for strict CRO / User-Level Center, Group, Loan & Collection Isolation
// Example: In Karur Branch (GL-BR-004), GRP-008 (ASMA) must only be visible & editable by ASMA
// (and BM / Admin), and strictly hidden from another CRO like INDHU in the same branch.

declare const process: any;

import {
  filterCollectionsForActor,
  filterCustomersForActor,
  filterGroupsForActor,
  filterLoansForActor,
  isCroFieldOfficerRole,
} from '../src/utils/croAccessScope';
import type {
  BranchCollectionGroup,
  MonitoredCollection,
  MonitoredCustomer,
  MonitoredLoan,
} from '../src/services/monitoringDataService';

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

function main() {
  console.log('\n=== CRO / User-Level Center, Group & Collection Isolation Tests ===\n');

  const asmaUser = {
    uid: 'u-asma',
    displayName: 'ASMA',
    employeeId: 'GLF011',
    customClaims: { role: 'collection_agent', branchId: 'GL-BR-004' },
  };
  const indhuUser = {
    uid: 'u-indhu',
    displayName: 'INDHU',
    employeeId: 'GLF012',
    customClaims: { role: 'collection_agent', branchId: 'GL-BR-004' },
  };
  const bmUser = {
    uid: 'u-bm',
    displayName: 'KARUR BM',
    employeeId: 'GLF002',
    customClaims: { role: 'branch_manager', branchId: 'GL-BR-004' },
  };
  const adminUser = {
    uid: 'u-admin',
    displayName: 'ADMIN',
    customClaims: { role: 'admin' },
  };

  assert(
    isCroFieldOfficerRole(asmaUser) &&
      isCroFieldOfficerRole(indhuUser) &&
      !isCroFieldOfficerRole(bmUser) &&
      !isCroFieldOfficerRole(adminUser),
    'Identifies CRO / Field Officer role distinctly from Branch Manager and Admin'
  );

  const groups: BranchCollectionGroup[] = [
    {
      id: 'GRP-008',
      name: 'POONGODI HOUSE',
      branchId: 'GL-BR-004',
      branchName: 'KARUR BRANCH',
      assignedEmployeeId: 'GLF011',
      assignedEmployeeName: 'ASMA',
      assignedEmployeeRole: 'CRO',
      collectionDay: 'Wednesday',
      collectionFrequency: 'Weekly',
      loanAmount: 10000,
      tenorWeeks: 18,
      installmentAmount: 700,
    },
    {
      id: 'GRP-009',
      name: 'LAKSHMI HOUSE',
      branchId: 'GL-BR-004',
      branchName: 'KARUR BRANCH',
      assignedEmployeeId: 'GLF012',
      assignedEmployeeName: 'INDHU',
      assignedEmployeeRole: 'CRO',
      collectionDay: 'Thursday',
      collectionFrequency: 'Weekly',
      loanAmount: 10000,
      tenorWeeks: 18,
      installmentAmount: 700,
    },
  ];

  const customers: MonitoredCustomer[] = [
    {
      id: 'GLF-C-24060',
      name: 'POONGODI',
      phone: '9965052947',
      branchId: 'GL-BR-004',
      branchName: 'KARUR BRANCH',
      centerName: 'POONGODI HOUSE',
      groupId: 'GRP-008',
      groupName: 'POONGODI HOUSE',
      address: 'Karur',
      city: 'Karur',
      state: 'Tamil Nadu',
      pincode: '639001',
      aadhaarNumber: 'XXXX-XXXX-1604',
      aadhaarFrontAvailable: true,
      aadhaarBackAvailable: true,
      panNumber: 'ABCDE1234F',
      voterId: 'VOT1',
      customerPhotoAvailable: true,
      nomineePhotoAvailable: true,
      nomineeName: 'BALASUBRAMANI',
      nomineeRelation: 'Spouse',
      nomineePhone: '8045639675',
      kycStatus: 'Verified',
      status: 'Active',
      registrationDate: '15 Dec 2026',
      activeLoanId: 'LN-2024-023',
      activeLoanAmount: 10000,
      outstandingBalance: 10000,
      history: [],
    },
    {
      id: 'GLF-C-24099',
      name: 'LAKSHMI',
      phone: '9840011223',
      branchId: 'GL-BR-004',
      branchName: 'KARUR BRANCH',
      centerName: 'LAKSHMI HOUSE',
      groupId: 'GRP-009',
      groupName: 'LAKSHMI HOUSE',
      address: 'Karur',
      city: 'Karur',
      state: 'Tamil Nadu',
      pincode: '639001',
      aadhaarNumber: 'XXXX-XXXX-9988',
      aadhaarFrontAvailable: true,
      aadhaarBackAvailable: true,
      panNumber: 'FGHIJ5678K',
      voterId: 'VOT2',
      customerPhotoAvailable: true,
      nomineePhotoAvailable: true,
      nomineeName: 'KUMAR',
      nomineeRelation: 'Spouse',
      nomineePhone: '9840011224',
      kycStatus: 'Verified',
      status: 'Active',
      registrationDate: '15 Dec 2026',
      activeLoanId: 'LN-2024-099',
      activeLoanAmount: 10000,
      outstandingBalance: 10000,
      history: [],
    },
  ];

  const loans: MonitoredLoan[] = [
    {
      id: 'LN-2024-023',
      customerId: 'GLF-C-24060',
      customerName: 'POONGODI',
      branchId: 'GL-BR-004',
      branchName: 'KARUR BRANCH',
      planName: 'Weekly JLG',
      principalAmount: 10000,
      paidAmount: 0,
      outstandingAmount: 12600,
      weeklyAmount: 700,
      tenorWeeks: 18,
      weeksCompleted: 0,
      startDate: '2026-12-15',
      status: 'Active',
      approvalStage: 'Loan Disbursement',
      approvalStageProgress: {
        agentOriginated: true,
        creditManagerVerified: true,
        branchManagerApproved: true,
        disbursed: true,
      },
      schedule: [],
    },
    {
      id: 'LN-2024-099',
      customerId: 'GLF-C-24099',
      customerName: 'LAKSHMI',
      branchId: 'GL-BR-004',
      branchName: 'KARUR BRANCH',
      planName: 'Weekly JLG',
      principalAmount: 10000,
      paidAmount: 0,
      outstandingAmount: 12600,
      weeklyAmount: 700,
      tenorWeeks: 18,
      weeksCompleted: 0,
      startDate: '2026-12-15',
      status: 'Active',
      approvalStage: 'Loan Disbursement',
      approvalStageProgress: {
        agentOriginated: true,
        creditManagerVerified: true,
        branchManagerApproved: true,
        disbursed: true,
      },
      schedule: [],
    },
  ];

  const collections: MonitoredCollection[] = [
    {
      id: 'COL-ASMA-1',
      customerId: 'GLF-C-24060',
      customerName: 'POONGODI',
      branchId: 'GL-BR-004',
      branchName: 'KARUR BRANCH',
      areaRoute: 'POONGODI HOUSE',
      groupId: 'GRP-008',
      groupName: 'POONGODI HOUSE',
      loanId: 'LN-2024-023',
      installment: '01 / 18',
      expectedAmount: 700,
      dueAmount: 700,
      collectedAmount: 700,
      pendingAmount: 0,
      agentId: 'GLF011',
      agentName: 'ASMA',
      date: '2026-12-16',
      time: '09:30 AM',
      status: 'collected',
      paymentMode: 'Cash',
      receiptNumber: 'RCP-101',
    },
    {
      id: 'COL-INDHU-1',
      customerId: 'GLF-C-24099',
      customerName: 'LAKSHMI',
      branchId: 'GL-BR-004',
      branchName: 'KARUR BRANCH',
      areaRoute: 'LAKSHMI HOUSE',
      groupId: 'GRP-009',
      groupName: 'LAKSHMI HOUSE',
      loanId: 'LN-2024-099',
      installment: '01 / 18',
      expectedAmount: 700,
      dueAmount: 700,
      collectedAmount: 0,
      pendingAmount: 700,
      agentId: 'GLF012',
      agentName: 'INDHU',
      date: '2026-12-16',
      time: '09:30 AM',
      status: 'pending',
      paymentMode: 'Cash',
      receiptNumber: 'Pending',
    },
  ];

  // INDHU checks
  const indhuGroups = filterGroupsForActor(groups, indhuUser);
  const indhuCustomers = filterCustomersForActor(customers, groups, indhuUser);
  const indhuLoans = filterLoansForActor(loans, indhuCustomers, groups, indhuUser);
  const indhuCols = filterCollectionsForActor(collections, groups, indhuUser, indhuCustomers);

  assert(
    indhuGroups.length === 1 && indhuGroups[0].id === 'GRP-009',
    'INDHU only sees her assigned group (GRP-009) and never sees ASMA group (GRP-008)'
  );
  assert(
    indhuCustomers.length === 1 && indhuCustomers[0].id === 'GLF-C-24099',
    'INDHU only sees borrowers in her own assigned groups (LAKSHMI only, not POONGODI)'
  );
  assert(
    indhuLoans.length === 1 && indhuLoans[0].id === 'LN-2024-099',
    'INDHU only sees loans in her own assigned groups (LN-2024-099 only)'
  );
  assert(
    indhuCols.length === 1 && indhuCols[0].id === 'COL-INDHU-1',
    'INDHU only sees collection entries for her assigned center/group (COL-INDHU-1 only)'
  );

  // ASMA checks
  const asmaGroups = filterGroupsForActor(groups, asmaUser);
  const asmaCustomers = filterCustomersForActor(customers, groups, asmaUser);
  const asmaLoans = filterLoansForActor(loans, asmaCustomers, groups, asmaUser);
  const asmaCols = filterCollectionsForActor(collections, groups, asmaUser, asmaCustomers);

  assert(
    asmaGroups.length === 1 &&
      asmaGroups[0].id === 'GRP-008' &&
      asmaCustomers.length === 1 &&
      asmaCustomers[0].id === 'GLF-C-24060' &&
      asmaLoans.length === 1 &&
      asmaCols.length === 1,
    'ASMA sees her assigned GRP-008, POONGODI, LN-2024-023 & COL-ASMA-1, and not INDHU groups'
  );

  // Even if an unassigned collection record somehow pointed to GRP-008, INDHU cannot see it
  const strayColOnAsmaGroup: MonitoredCollection = {
    ...collections[0],
    id: 'COL-STRAY',
    agentId: 'GLF012',
    agentName: 'INDHU',
  };
  assert(
    filterCollectionsForActor([strayColOnAsmaGroup], groups, indhuUser, indhuCustomers).length === 0,
    'Center/Group ownership takes precedence: INDHU cannot view/access collections tagged to GRP-008 assigned to ASMA'
  );

  // Branch Manager & Admin retain full visibility
  assert(
    filterGroupsForActor(groups, bmUser).length === 2 &&
      filterCollectionsForActor(collections, groups, bmUser, customers).length === 2 &&
      filterGroupsForActor(groups, adminUser).length === 2,
    'Branch Manager & Admin retain full visibility across all groups and collections in scope'
  );

  console.log(`\n=== ${passed} passed, ${failed} failed ===`);
  process.exit(failed ? 1 : 0);
}

main();
