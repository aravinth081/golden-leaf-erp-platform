// Verification tests for Group Enrollment Hub (Existing Group Members Roster,
// Modify Member Hydration, Status Filtering, and New Group Creation inside Enrollment)

declare const process: any;
declare const require: any;
declare const __dirname: string;

import {
  buildEnrollmentFormPatchFromMember,
  extractGroupCode,
  getEnrolledMembersForGroup,
} from '../src/utils/groupEnrollmentHelpers';
import type {
  BranchCollectionGroup,
  MonitoredCustomer,
} from '../src/services/monitoringDataService';
import type { ClientData } from '../src/services/clientService';
import type { CreditApplicant } from '../src/services/creditManagerService';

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

function main() {
  console.log('\n=== Group Enrollment Hub & Member Modify Tests ===\n');

  assert(extractGroupCode('GRP-010 (ANITHA HOUSE)') === 'GRP-010', 'extractGroupCode parses GRP-010 (ANITHA HOUSE)');
  assert(extractGroupCode('GRP-099 - SAROJA-2 HOUSE') === 'GRP-099', 'extractGroupCode parses GRP-099 - SAROJA-2 HOUSE');

  const anithaGroup: BranchCollectionGroup = {
    id: 'GRP-010',
    name: 'ANITHA HOUSE',
    branchId: 'BR-6805',
    branchName: 'GOBI MAIN BRANCH',
    assignedEmployeeId: 'EMP-064',
    assignedEmployeeName: 'SURYAPRAKASH',
    collectionDay: 'Thursday',
  };

  const clients: ClientData[] = [
    {
      id: 'GLF-C-10001',
      isDeleted: false,
      createdAt: new Date('2026-10-16'),
      kycData: { aadhaarNumber: '123456789012', voterId: 'ZVA0547372' },
      formData: {
        clientId: 'GLF-C-10001',
        fullName: 'RAJESWARI',
        guardianName: 'SENTHILKUMAR',
        phone: '8526935088',
        dob: '20-02-1986',
        age: '40',
        gender: 'female',
        maritalStatus: 'married',
        occupation: 'Tailoring & Garment Works',
        monthlyIncome: '25000',
        monthlyExpenses: '10000',
        address: '39 KURUKUSTREET KAVANDAPADI',
        city: 'KAVINDAPADI',
        district: 'ERODE',
        state: 'TAMIL NADU',
        pincode: '638455',
        branchId: 'BR-6805',
        centerName: 'GRP-010 - ANITHA HOUSE',
        groupId: 'GRP-010 (ANITHA HOUSE)',
        aadhaarNumber: '123456789012',
        voterId: 'ZVA0547372',
        nomineeName: 'SENTHILKUMAR',
        nomineeRelation: 'Spouse',
        nomineePhone: '9095103031',
        requestedAmount: '10000',
      },
    },
  ];

  const customers: MonitoredCustomer[] = [
    {
      id: 'GLF-C-10001',
      name: 'RAJESWARI',
      phone: '8526935088',
      branchId: 'BR-6805',
      branchName: 'GOBI MAIN BRANCH',
      centerName: 'GRP-010 - ANITHA HOUSE',
      groupId: 'GRP-010',
      groupName: 'ANITHA HOUSE',
      address: '39 KURUKUSTREET KAVANDAPADI',
      city: 'KAVINDAPADI',
      state: 'TAMIL NADU',
      pincode: '638455',
      aadhaarNumber: '123456789012',
      aadhaarFrontAvailable: true,
      aadhaarBackAvailable: true,
      panNumber: '',
      voterId: 'ZVA0547372',
      customerPhotoAvailable: true,
      nomineePhotoAvailable: false,
      nomineeName: 'SENTHILKUMAR',
      nomineeRelation: 'Spouse',
      nomineePhone: '9095103031',
      kycStatus: 'Verified',
      status: 'Active',
      registrationDate: '16 Oct 2026',
      activeLoanId: 'SAS00562',
      activeLoanAmount: 10000,
      history: [],
    },
    {
      id: 'GLF-C-10002',
      name: 'ANITHA',
      phone: '9842992646',
      branchId: 'BR-6805',
      branchName: 'GOBI MAIN BRANCH',
      centerName: 'GRP-010 - ANITHA HOUSE',
      groupId: 'GRP-010',
      groupName: 'ANITHA HOUSE',
      address: 'Gobi',
      city: 'Gobi',
      state: 'Tamil Nadu',
      pincode: '638452',
      aadhaarNumber: '222233334444',
      aadhaarFrontAvailable: false,
      aadhaarBackAvailable: false,
      panNumber: '',
      voterId: '',
      customerPhotoAvailable: false,
      nomineePhotoAvailable: false,
      nomineeName: 'RAVICHANDRAN',
      nomineeRelation: 'Spouse',
      nomineePhone: '9345402947',
      kycStatus: 'Pending',
      status: 'Active',
      registrationDate: '16 Oct 2026',
      history: [],
    },
    {
      id: 'GLF-C-99999',
      name: 'OTHER GROUP CLIENT',
      phone: '9000000000',
      branchId: 'BR-6805',
      branchName: 'GOBI MAIN BRANCH',
      centerName: 'GRP-099 - SAROJA-2 HOUSE',
      groupId: 'GRP-099',
      groupName: 'SAROJA-2 HOUSE',
      address: 'Gobi',
      city: 'Gobi',
      state: 'Tamil Nadu',
      pincode: '638452',
      aadhaarNumber: '',
      aadhaarFrontAvailable: false,
      aadhaarBackAvailable: false,
      panNumber: '',
      voterId: '',
      customerPhotoAvailable: false,
      nomineePhotoAvailable: false,
      nomineeName: '',
      nomineeRelation: '',
      nomineePhone: '',
      kycStatus: 'Verified',
      status: 'Active',
      registrationDate: '16 Oct 2026',
      history: [],
    },
  ];

  const applicants: CreditApplicant[] = [];

  const allMembers = getEnrolledMembersForGroup(
    anithaGroup,
    { clients, customers, applicants },
    'ALL'
  );
  assert(
    allMembers.length === 2 &&
      allMembers[0].clientName === 'ANITHA' &&
      allMembers[0].slotId === '1.1' &&
      allMembers[1].clientName === 'RAJESWARI' &&
      allMembers[1].slotId === '1.2',
    `Group roster returns only ANITHA HOUSE members deduplicated with slots 1.1 & 1.2 (got ${allMembers.map((m) => `${m.slotId}:${m.clientName}`).join(', ')})`
  );

  const approvedOnly = getEnrolledMembersForGroup(
    anithaGroup,
    { clients, customers, applicants },
    'APPROVED'
  );
  assert(
    approvedOnly.length === 1 && approvedOnly[0].clientName === 'RAJESWARI',
    'APPROVED status filter isolates approved group members cleanly'
  );

  const rajeswari = approvedOnly[0];
  const patch = buildEnrollmentFormPatchFromMember(rajeswari, anithaGroup);
  assert(
    patch.clientId === 'GLF-C-10001' &&
      patch.fullName === 'RAJESWARI' &&
      patch.guardianName === 'SENTHILKUMAR' &&
      patch.nomineeName === 'SENTHILKUMAR' &&
      patch.pincode === '638455' &&
      patch.monthlyIncome === '25000' &&
      patch.requestedAmount === '10000' &&
      patch.groupId === 'GRP-010 (ANITHA HOUSE)',
    'Modify member patch hydrates full saved customer, nominee, address, income, and loan fields'
  );

  // Source assertions
  const srcRoot = path.resolve(__dirname, '../src');
  const regSrc = fs.readFileSync(
    path.join(srcRoot, 'modules/customer/CustomerRegistrationPage.tsx'),
    'utf8'
  );
  const hubSrc = fs.readFileSync(
    path.join(srcRoot, 'modules/customer/components/GroupEnrollmentHub.tsx'),
    'utf8'
  );

  assert(
    regSrc.includes('GroupEnrollmentHub') && regSrc.includes('GOLDEN_LEAF_LOGO_DATA_URL'),
    'CustomerRegistrationPage integrates GroupEnrollmentHub and official Golden Leaf Finance logo'
  );
  assert(
    hubSrc.includes('New Group Create') &&
      hubSrc.includes('Client Status') &&
      hubSrc.includes('Modify') &&
      hubSrc.includes('COLLECTION_WEEKDAYS') &&
      !/type=["']date["']/i.test(hubSrc),
    'GroupEnrollmentHub includes New Group Create, Client Status, Modify, weekday-only schedule & zero date pickers'
  );

  console.log(`\n=== ${passed} passed, ${failed} failed ===`);
  process.exit(failed ? 1 : 0);
}

main();
