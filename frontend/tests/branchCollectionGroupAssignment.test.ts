// Regression & feature tests for Integrated Branch Manager Collection Groups:
// • Weekday-only collection day options (Monday–Sunday, no calendar date picker)
// • Branch-scoped enrolled employee lookup (excluding other branches, relieved/suspended, admin, legacy mocks)
// • Creating & updating group employee + weekday assignment in monitoringDataService
// • UI integration inside ApprovalQueuePage & removal of separate BM Sidebar menu item

declare const process: any;
declare const require: any;
declare const __dirname: string;

import {
  COLLECTION_WEEKDAYS,
  addBranchCollectionGroup,
  getBranchCollectionGroups,
  updateBranchCollectionGroup,
  getBranchAssignableEmployees,
  type BranchCollectionGroup,
} from '../src/services/monitoringDataService';
import type { DetailedBranch } from '../src/services/branchService';
import type { StaffProfile } from '../src/types/staff.types';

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

const gobiBranch: DetailedBranch = {
  id: 'BR-6805',
  code: 'GL-BR-002',
  name: 'GOBI MAIN BRANCH',
  address: 'Erode Main Road',
  city: 'Gobichettipalayam',
  state: 'Tamil Nadu',
  pincode: '638452',
  phone: '04285-222222',
  email: 'gobi@goldenleaf.finance',
  manager: 'Murugan',
  openingDate: '2025-02-01',
  maxCapacity: 50,
  status: 'Active',
  totalEmployees: 0,
  activeEmployees: 0,
  presentEmployees: 0,
  absentEmployees: 0,
  attendancePercentage: 0,
  totalCustomers: 0,
  newCustomers: 0,
  activeCustomers: 0,
  pendingVerificationCustomers: 0,
  totalLoanApplications: 0,
  activeLoans: 0,
  pendingLoans: 0,
  approvedLoans: 0,
  rejectedLoans: 0,
  todayCollection: 0,
  weeklyCollection: 0,
  monthlyCollection: 0,
  pendingCollection: 0,
  totalCollectionAmount: 0,
  monthlyTrend: [],
  recentActivities: [],
  attendanceRecords: [],
  agentPerformance: [],
  pendingLoansList: [],
  disbursedLoansList: [],
};

const chennaiBranch: DetailedBranch = {
  ...gobiBranch,
  id: 'BR-01',
  code: 'GL-BR-001',
  name: 'Main Branch (Chennai)',
  city: 'Chennai',
  manager: 'Senthil',
};

function makeStaff(overrides: Partial<StaffProfile> & { id: string; fullName: string }): StaffProfile {
  const now = '2026-12-01T09:00:00.000Z';
  return {
    id: overrides.id,
    employeeId: overrides.employeeId ?? overrides.id,
    username: overrides.username ?? overrides.fullName.toLowerCase().replace(/\s+/g, '.'),
    fullName: overrides.fullName,
    role: overrides.role ?? 'CRO',
    branchId: overrides.branchId ?? 'BR-6805',
    branchName: overrides.branchName ?? 'GOBI MAIN BRANCH',
    mobile: overrides.mobile ?? '9876543210',
    email: overrides.email ?? 'staff@goldenleaf.finance',
    status: overrides.status ?? 'active',
    passwordHash: 'hash',
    mustChangePassword: false,
    createdAt: overrides.createdAt ?? now,
    createdBy: 'admin',
    updatedAt: overrides.updatedAt ?? now,
    deletedAt: null,
  };
}

function main() {
  console.log('\n=== Integrated BM Collection Groups & Staff/Weekday Assignment ===\n');

  // Seed branches cache
  (globalThis as any).localStorage.clear();
  (globalThis as any).localStorage.setItem(
    'golden_leaf_branches_master',
    JSON.stringify([chennaiBranch, gobiBranch])
  );

  // 1. Weekday list validation
  assert(
    Array.isArray(COLLECTION_WEEKDAYS) &&
      COLLECTION_WEEKDAYS.length === 7 &&
      COLLECTION_WEEKDAYS[0] === 'Monday' &&
      COLLECTION_WEEKDAYS[2] === 'Wednesday' &&
      COLLECTION_WEEKDAYS[6] === 'Sunday',
    'COLLECTION_WEEKDAYS lists all 7 weekdays from Monday to Sunday'
  );

  // 2. Branch-scoped real employee resolution
  const staffProfiles: StaffProfile[] = [
    makeStaff({ id: 'EMP-101', fullName: 'Murugan', role: 'BRANCH_MANAGER', branchId: 'BR-6805', branchName: 'GOBI MAIN BRANCH' }),
    makeStaff({ id: 'EMP-102', fullName: 'Kavipriya', role: 'CRO', branchId: 'GL-BR-002', branchName: 'GOBI MAIN BRANCH' }),
    makeStaff({ id: 'EMP-103', fullName: 'Arjun', role: 'CREDIT_MANAGER', branchId: 'BR-6805', branchName: 'GOBI MAIN BRANCH' }),
    makeStaff({ id: 'EMP-104', fullName: 'Deepa', role: 'CRO', branchId: 'BR-6805', branchName: 'GOBI MAIN BRANCH', status: 'inactive' }),
    makeStaff({ id: 'EMP-201', fullName: 'Priya', role: 'CREDIT_MANAGER', branchId: 'BR-01', branchName: 'Main Branch (Chennai)' }),
    makeStaff({ id: 'EMP-999', fullName: 'Aravinth', role: 'ADMIN', branchId: '', branchName: 'Corporate HQ (All Branches)' }),
  ];

  const employeeDocs = [
    {
      id: 'EMP-105',
      name: 'Bala',
      role: 'collection_agent' as const,
      branchId: 'BR-6805',
      branchName: 'GOBI MAIN BRANCH',
      status: 'active' as const,
    },
    {
      id: 'EMP-106',
      name: 'Karthik Raja', // Legacy mock name must be excluded
      role: 'collection_agent' as const,
      branchId: 'BR-6805',
      branchName: 'GOBI MAIN BRANCH',
      status: 'active' as const,
    },
  ];

  const gobiEmployeesById = getBranchAssignableEmployees('BR-6805', {
    staffProfiles,
    employeeDocs,
    branches: [chennaiBranch, gobiBranch],
  });
  const gobiEmployeesByCode = getBranchAssignableEmployees('GL-BR-002', {
    staffProfiles,
    employeeDocs,
    branches: [chennaiBranch, gobiBranch],
  });

  assert(
    gobiEmployeesById.length === 4 &&
      gobiEmployeesById.map((e) => e.name).join(',') === 'Bala,Kavipriya,Arjun,Murugan',
    `getBranchAssignableEmployees('BR-6805') returns only active Gobi staff sorted CRO-first (got ${gobiEmployeesById.map((e) => e.name).join(', ')})`
  );
  assert(
    gobiEmployeesByCode.length === 4 &&
      gobiEmployeesByCode.every((e) => e.name !== 'Priya' && e.name !== 'Deepa' && e.name !== 'Aravinth' && e.name !== 'Karthik Raja'),
    "getBranchAssignableEmployees('GL-BR-002') matches by branch code and excludes other branches, inactive, admin & legacy mock names"
  );

  // Field Officers only (excludes BM / CM / Admin / EMP-TEST-* / other branches)
  const gobiFieldOfficers = getBranchAssignableEmployees('BR-6805', {
    staffProfiles: [
      ...staffProfiles,
      makeStaff({ id: 'EMP-TEST-9991', fullName: 'Kavitha Murugan Updated', role: 'CRO', branchId: 'BR-01', branchName: 'Main Branch (Chennai)' }),
    ],
    employeeDocs,
    branches: [chennaiBranch, gobiBranch],
    includeAllBranchCROs: false,
    fieldOfficersOnly: true,
  });
  assert(
    gobiFieldOfficers.length === 2 &&
      gobiFieldOfficers.map((e) => e.name).join(',') === 'Bala,Kavipriya',
    `fieldOfficersOnly: true returns ONLY active Field Officers of that branch (got ${gobiFieldOfficers.map((e) => e.name).join(', ')})`
  );

  // 3. Event tracking for add & update
  let groupUpdateEvents = 0;
  (globalThis as any).addEventListener('glf-collection-groups-updated', () => {
    groupUpdateEvents++;
  });

  // Create group inside GOBI MAIN BRANCH initially unassigned (or partially set)
  const grp1: BranchCollectionGroup = {
    id: 'GRP-001',
    name: 'Kaveri Magalir Sangam',
    branchId: 'BR-6805',
    branchName: 'GOBI MAIN BRANCH',
    assignedEmployeeId: 'EMP-102',
    assignedEmployeeName: 'Kavipriya',
    assignedEmployeeRole: 'CRO',
    collectionDay: 'Monday',
  };
  const grp2: BranchCollectionGroup = {
    id: 'GRP-002',
    name: 'Malar Self Help Group',
    branchId: 'BR-6805',
    branchName: 'GOBI MAIN BRANCH',
  };
  const grpOtherBranch: BranchCollectionGroup = {
    id: 'GRP-003',
    name: 'Anna Nagar Unit',
    branchId: 'BR-01',
    branchName: 'Main Branch (Chennai)',
    collectionDay: 'Friday',
  };

  addBranchCollectionGroup(grp1);
  addBranchCollectionGroup(grp2);
  addBranchCollectionGroup(grpOtherBranch);

  // Post-creation assignment inside group (assigning employee + Wednesday)
  const updatedGrp2 = updateBranchCollectionGroup('GRP-002', {
    assignedEmployeeId: 'EMP-105',
    assignedEmployeeName: 'Bala',
    assignedEmployeeRole: 'CRO',
    collectionDay: 'Wednesday',
  });

  assert(
    updatedGrp2 !== null &&
      updatedGrp2.assignedEmployeeId === 'EMP-105' &&
      updatedGrp2.assignedEmployeeName === 'Bala' &&
      updatedGrp2.collectionDay === 'Wednesday' &&
      updatedGrp2.name === 'Malar Self Help Group',
    'updateBranchCollectionGroup assigns branch employee and Wednesday schedule after creation'
  );
  assert(
    groupUpdateEvents === 4,
    `addBranchCollectionGroup + updateBranchCollectionGroup dispatched glf-collection-groups-updated (got ${groupUpdateEvents})`
  );

  // Branch resolution via ID, Code, and Name
  const gobiById = getBranchCollectionGroups('BR-6805');
  const gobiByCode = getBranchCollectionGroups('GL-BR-002');
  const gobiByName = getBranchCollectionGroups('GOBI MAIN BRANCH');
  const chennaiGroups = getBranchCollectionGroups('BR-01');

  assert(
    gobiById.length === 2 && gobiByCode.length === 2 && gobiByName.length === 2,
    'getBranchCollectionGroups resolves identically by branch id, code, and name'
  );
  assert(
    chennaiGroups.length === 1 && chennaiGroups[0].id === 'GRP-003',
    'getBranchCollectionGroups strictly isolates groups per branch'
  );

  const reloadedGrp2 = gobiById.find((g) => g.id === 'GRP-002');
  assert(
    reloadedGrp2?.assignedEmployeeName === 'Bala' && reloadedGrp2?.collectionDay === 'Wednesday',
    'Persisted group assignment survives reload from localStorage'
  );

  // 4. Source verification (no standalone BM sidebar link, integrated ApprovalQueuePage, weekday-only UI)
  const srcRoot = path.resolve(__dirname, '../src');
  const sidebarSrc = fs.readFileSync(path.join(srcRoot, 'components/layout/Sidebar.tsx'), 'utf8');
  const approvalSrc = fs.readFileSync(path.join(srcRoot, 'modules/approval/ApprovalQueuePage.tsx'), 'utf8');
  const panelSrc = fs.readFileSync(
    path.join(srcRoot, 'modules/collection/components/BranchCollectionGroupsPanel.tsx'),
    'utf8'
  );
  const dashboardSrc = fs.readFileSync(path.join(srcRoot, 'modules/dashboard/BranchDashboard.tsx'), 'utf8');

  const bmNavBlockMatch = sidebarSrc.match(/BRANCH MANAGER EXCLUSIVE NAVIGATION[\s\S]*?CREDIT MANAGER EXCLUSIVE NAVIGATION/);
  const bmNavBlock = bmNavBlockMatch ? bmNavBlockMatch[0] : '';
  assert(
    !sidebarSrc.includes("label: 'Create Collection Groups'") &&
      bmNavBlock.length > 0 &&
      !bmNavBlock.includes("path: '/collection-groups'"),
    'Sidebar no longer has a separate Create Collection Groups menu item for Branch Manager'
  );
  assert(
    sidebarSrc.includes("path: '/loans/group', label: 'Group Loans', roles: ['collection_agent']") &&
      sidebarSrc.includes("path: '/client/enrollment', label: '↳ Customer Registration', roles: ['collection_agent']"),
    'Sidebar puts Customer Registration directly underneath Group Loans for CRO / Field Officers'
  );
  assert(
    sidebarSrc.includes("path: '/verification/customer', label: 'Group Loans', roles: ['credit_manager']") &&
      !sidebarSrc.includes("label: 'Verification & Approval', icon: <ShieldCheck size={20} />, roles: ['credit_manager']"),
    'Sidebar unifies Group Loans & Verification under Credit Manager'
  );
  assert(
    approvalSrc.includes('BranchCollectionGroupsPanel') &&
      approvalSrc.includes("label: 'Collection Groups'"),
    'ApprovalQueuePage embeds BranchCollectionGroupsPanel inside the BM Loan Approval workspace'
  );
  assert(
    panelSrc.includes('COLLECTION_WEEKDAYS') &&
      panelSrc.includes('getBranchAssignableEmployees') &&
      !/type=["']date["']/i.test(panelSrc),
    'BranchCollectionGroupsPanel uses branch employees + COLLECTION_WEEKDAYS and has ZERO date picker inputs'
  );
  assert(
    dashboardSrc.includes("path: '/approvals?tab=groups'"),
    'BranchDashboard Collection Groups quick-action navigates to /approvals?tab=groups'
  );

  console.log(`\n=== ${passed} passed, ${failed} failed ===`);
  process.exit(failed ? 1 : 0);
}

main();
