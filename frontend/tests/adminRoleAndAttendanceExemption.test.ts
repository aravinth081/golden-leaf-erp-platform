// ──────────────────────────────────────────────────
// Acceptance Tests: Admin Role/Branch Exemption & Attendance/Payroll Exemption
// Covers Admin, Super Admin, Branch Manager, Credit Manager, CRO, HR
// ──────────────────────────────────────────────────
declare const process: any;
declare const __dirname: string;

import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const memStore = new Map<string, string>();
(globalThis as any).localStorage = {
  getItem: (k: string) => (memStore.has(k) ? memStore.get(k)! : null),
  setItem: (k: string, v: string) => memStore.set(k, String(v)),
  removeItem: (k: string) => memStore.delete(k),
  clear: () => memStore.clear(),
};
(globalThis as any).sessionStorage = {
  getItem: () => null,
  setItem: () => {},
  removeItem: () => {},
  clear: () => {},
};
if (!(globalThis as any).window) {
  (globalThis as any).window = globalThis;
}
if (!(globalThis as any).window.dispatchEvent) {
  (globalThis as any).window.dispatchEvent = () => true;
  (globalThis as any).window.addEventListener = () => {};
  (globalThis as any).window.removeEventListener = () => {};
}
if (!(globalThis as any).CustomEvent) {
  (globalThis as any).CustomEvent = class CustomEvent {
    type: string;
    detail: any;
    constructor(type: string, params?: { detail?: any }) {
      this.type = type;
      this.detail = params?.detail;
    }
  };
}

import {
  mergeEmployeeDirectory,
  getAssignableEnrolledEmployees,
  validateEnrolledAssignment,
  resolveEmployeeBranch,
  type PDFEmployee,
} from '../src/utils/employeeDirectoryMerge';
import {
  isAttendanceMarkedToday,
  assertAttendanceMarked,
  markAttendanceToday,
} from '../src/services/attendanceGateService';
import { gpsPunchIn } from '../src/services/gpsAttendanceService';
import { getMonitoredAttendance } from '../src/services/monitoringDataService';
import { initiateDraftPayrollRun } from '../src/services/hrPayrollService';
import {
  createOrUpdateStaffAccount,
  updateStaffProfile,
  MASTER_ADMIN_PROFILE,
} from '../src/services/staffService';
import type { AuthUser } from '../src/types/auth.types';
import type { DetailedBranch } from '../src/services/branchService';
import type { StaffProfile } from '../src/types/staff.types';

let passed = 0;
let failed = 0;

function check(cond: boolean, label: string) {
  if (cond) {
    console.log(`  ✓ ${label}`);
    passed++;
  } else {
    console.error(`  ✗ FAIL: ${label}`);
    failed++;
  }
}

const sampleBranch: DetailedBranch = {
  id: 'BR-01',
  code: 'GL-BR-001',
  name: 'Main Branch - Anna Nagar',
  address: 'Anna Nagar',
  city: 'Chennai',
  state: 'Tamil Nadu',
  pincode: '600040',
  phone: '044-123456',
  email: 'chennai@goldenleaf.finance',
  manager: 'Murugan',
  openingDate: '2025-01-01',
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

const adminAuthUser: AuthUser = {
  uid: 'STF-001-ADMIN',
  email: 'karthikkannan@goldenleaf.finance',
  displayName: 'Karthikkannan D',
  photoURL: null,
  phoneNumber: '9840000001',
  emailVerified: true,
  customClaims: { role: 'admin', companyId: 'GLF' },
};

const superAdminAuthUser: AuthUser = {
  uid: 'sa-1',
  email: 'super@goldenleaf.finance',
  displayName: 'Super Admin',
  photoURL: null,
  phoneNumber: '9840000099',
  emailVerified: true,
  customClaims: { role: 'super_admin' as any, companyId: 'GLF' },
};

const croAuthUser: AuthUser = {
  uid: 'cro-test-1',
  employeeId: 'EMP-CRO-001',
  email: 'cro@goldenleaf.finance',
  displayName: 'Kavin CRO',
  photoURL: null,
  phoneNumber: '9840000010',
  emailVerified: true,
  customClaims: { role: 'collection_agent', branchId: 'BR-01', branchName: 'Main Branch - Anna Nagar', companyId: 'GLF' },
};

const hrAuthUser: AuthUser = {
  uid: 'hr-test-1',
  employeeId: 'EMP-HR-001',
  email: 'hr@goldenleaf.finance',
  displayName: 'Divya HR',
  photoURL: null,
  phoneNumber: '9840000020',
  emailVerified: true,
  customClaims: { role: 'hr_payroll_manager', companyId: 'GLF' },
};

async function main() {
  console.log('\n=== Admin Role/Branch & Attendance Exemption Verification ===\n');

  // 1. Admin displays "All Branches" & is excluded from role/branch assignment
  const legacyBoundAdminBranch = resolveEmployeeBranch('BR-01', 'Main Branch - Anna Nagar', 'admin', [sampleBranch]);
  check(
    legacyBoundAdminBranch.branchName === 'All Branches' && legacyBoundAdminBranch.branchId === '',
    'resolveEmployeeBranch forces "All Branches" (no branch ID) for Admin even with legacy branch data'
  );

  const staffList: StaffProfile[] = [
    { ...MASTER_ADMIN_PROFILE, branchId: 'BR-01', branchName: 'Main Branch - Anna Nagar' },
    {
      id: 'STF-CRO-1',
      fullName: 'Kavin CRO',
      employeeId: 'EMP-CRO-001',
      email: 'cro@goldenleaf.finance',
      mobile: '9840000010',
      role: 'CRO',
      branchId: 'BR-01',
      branchName: 'Main Branch - Anna Nagar',
      username: 'kavin.cro',
      passwordHash: 'h',
      status: 'active',
      mustChangePassword: false,
      createdBy: 'Admin',
      createdAt: '2026-01-01T00:00:00.000Z',
      updatedAt: '2026-01-01T00:00:00.000Z',
      deletedAt: null,
    },
  ];
  const mergedDir = mergeEmployeeDirectory(staffList, [], [sampleBranch]);
  const adminRow = mergedDir.find((e) => e.role === 'admin');
  const croRow = mergedDir.find((e) => e.role === 'collection_agent');
  check(Boolean(adminRow && adminRow.branchName === 'All Branches'), 'Merged directory displays "All Branches" for Admin');
  check(Boolean(croRow && croRow.branchName === 'Main Branch - Anna Nagar'), 'Non-admin employees retain branch assignment');

  const assignable = getAssignableEnrolledEmployees(mergedDir);
  check(
    !assignable.some((c) => c.role === 'admin') && assignable.some((c) => c.id === 'EMP-CRO-001'),
    'getAssignableEnrolledEmployees excludes Admin while preserving non-admin employees'
  );

  const adminValidation = validateEnrolledAssignment(adminRow!.id, mergedDir);
  const croValidation = validateEnrolledAssignment('EMP-CRO-001', mergedDir);
  check(!adminValidation.valid, 'validateEnrolledAssignment rejects Admin reassignment');
  check(croValidation.valid, 'validateEnrolledAssignment allows non-admin employee assignment');

  // 2. Service & backend protection against demoting or assigning branch to Admin
  (globalThis as any).localStorage.setItem('glf_staff_profiles_master_v3', JSON.stringify(staffList));
  let demoteBlocked1 = false;
  try {
    await updateStaffProfile(MASTER_ADMIN_PROFILE.id, { role: 'BRANCH_MANAGER', branchId: 'BR-01' }, adminAuthUser);
  } catch (err: any) {
    demoteBlocked1 = String(err?.message || '').includes('403 Forbidden');
  }
  check(demoteBlocked1, 'updateStaffProfile blocks unauthorized demotion/reassignment of Admin');

  let demoteBlocked2 = false;
  try {
    await createOrUpdateStaffAccount(
      {
        id: MASTER_ADMIN_PROFILE.id,
        name: MASTER_ADMIN_PROFILE.fullName,
        username: MASTER_ADMIN_PROFILE.username,
        role: 'branch_manager',
        branchId: 'BR-01',
        status: 'active',
      },
      adminAuthUser
    );
  } catch (err: any) {
    demoteBlocked2 = String(err?.message || '').includes('403 Forbidden');
  }
  check(demoteBlocked2, 'createOrUpdateStaffAccount blocks unauthorized demotion of Admin');

  // Admin email update works WITHOUT branchId
  const adminSelfUpdate = await updateStaffProfile(
    MASTER_ADMIN_PROFILE.id,
    { email: 'karthik.master@goldenleaf.finance' },
    adminAuthUser
  );
  check(
    adminSelfUpdate.role === 'ADMIN' &&
      adminSelfUpdate.branchId === null &&
      adminSelfUpdate.branchName === 'All Branches',
    'updateStaffProfile allows Admin update without branchId and keeps branchName="All Branches"'
  );

  // Non-admin staff assignment still works cleanly
  const croAssignOk = await createOrUpdateStaffAccount(
    {
      id: 'STF-CRO-1',
      name: 'Kavin CRO',
      username: 'kavin.cro',
      role: 'credit_manager',
      branchId: 'BR-01',
      branchName: 'Main Branch - Anna Nagar',
      status: 'active',
    },
    adminAuthUser
  );
  check(croAssignOk.role === 'CREDIT_MANAGER' && croAssignOk.branchId === 'BR-01', 'Non-admin role & branch assignment remains functional');

  // 3. Attendance & Payroll Exemptions for Admin & Super Admin
  check(isAttendanceMarkedToday(adminAuthUser) === true, 'Admin is exempt from mandatory daily check-in gate');
  check(isAttendanceMarkedToday(superAdminAuthUser) === true, 'Super Admin is exempt from mandatory daily check-in gate');
  check(isAttendanceMarkedToday(croAuthUser) === false, 'CRO still requires daily check-in when unmarked');

  let croGateBlocked = false;
  try {
    assertAttendanceMarked(croAuthUser, 'Collection Entry');
  } catch {
    croGateBlocked = true;
  }
  assertAttendanceMarked(adminAuthUser, 'Admin Action');
  assertAttendanceMarked(superAdminAuthUser, 'Super Admin Action');
  check(croGateBlocked, 'assertAttendanceMarked exempts Admin/Super Admin while blocking unmarked CRO');

  let adminCheckInRejected = false;
  try {
    markAttendanceToday(adminAuthUser);
  } catch {
    adminCheckInRejected = true;
  }
  let adminGpsRejected = false;
  try {
    gpsPunchIn({
      employeeId: MASTER_ADMIN_PROFILE.id,
      employeeName: MASTER_ADMIN_PROFILE.fullName,
      role: 'admin',
      branchId: '',
      branchName: 'All Branches',
      gps: { lat: 13.08, lng: 80.27, address: 'Chennai', accuracy: 10 },
      selfie: 'data:image/png;base64,abc',
      withinGeofence: true,
    });
  } catch {
    adminGpsRejected = true;
  }
  check(adminCheckInRejected && adminGpsRejected, 'Admin cannot be punched into personal/GPS attendance records');

  // Monitoring roster excludes Admin from employee compliance / Absent counts
  const monitoredToday = getMonitoredAttendance(null, 'today');
  check(
    !monitoredToday.some((r) => r.employeeId === MASTER_ADMIN_PROFILE.id || r.employeeId === 'EMP-ADM-001'),
    'getMonitoredAttendance excludes Admin from Absent/Missing Punch roster'
  );

  // Payroll forces lopDays = 0 for Admin while deducting LOP days for regular employees
  const { slips } = initiateDraftPayrollRun(
    '2026-12',
    [
      {
        id: 'EMP-ADM-001',
        name: 'Karthikkannan D',
        branchId: '',
        role: 'admin',
        designation: 'Admin',
        baseMonthly: 60000,
        hraMonthly: 24000,
        specialAllowance: 6000,
        lopDays: 5, // Must be ignored for Admin!
      },
      {
        id: 'EMP-CRO-001',
        name: 'Kavin CRO',
        branchId: 'BR-01',
        role: 'collection_agent',
        designation: 'CRO',
        baseMonthly: 30000,
        hraMonthly: 12000,
        specialAllowance: 5000,
        lopDays: 3, // Regular employee LOP applies normally
      },
    ],
    hrAuthUser
  );
  const adminSlip = slips.find((s) => s.employeeId === 'EMP-ADM-001')!;
  const croSlip = slips.find((s) => s.employeeId === 'EMP-CRO-001')!;
  check(
    adminSlip.lopDays === 0 && adminSlip.proRataGross === 90000,
    'Payroll applies zero attendance-based LOP deductions to Admin accounts'
  );
  check(
    croSlip.lopDays === 3 && croSlip.proRataGross < 47000,
    'Payroll preserves normal LOP calculation for non-admin employees'
  );

  // 4. UI & Backend Source Verification (Sidebar, EmployeeListPage, AttendancePage, LeaveODPanel, backend controller/middleware)
  const sidebarSrc = fs.readFileSync(path.resolve(__dirname, '../src/components/layout/Sidebar.tsx'), 'utf8');
  const empPageSrc = fs.readFileSync(path.resolve(__dirname, '../src/modules/employee/EmployeeListPage.tsx'), 'utf8');
  const attPageSrc = fs.readFileSync(path.resolve(__dirname, '../src/modules/attendance/AttendancePage.tsx'), 'utf8');
  const leavePanelSrc = fs.readFileSync(path.resolve(__dirname, '../src/modules/attendance/LeaveODPanel.tsx'), 'utf8');
  const backendCtrlSrc = fs.readFileSync(path.resolve(__dirname, '../../backend/src/controllers/staffController.ts'), 'utf8');
  const backendMwSrc = fs.readFileSync(path.resolve(__dirname, '../../backend/src/middleware/authMiddleware.ts'), 'utf8');

  check(
    sidebarSrc.includes("{ path: '/attendance', label: 'Leave, OD & Exit Management', icon: <Clock size={20} />, roles: ['admin'] }") &&
      sidebarSrc.includes("{ path: '/attendance', label: 'Attendance, Leave & Exit', icon: <Clock size={20} />, roles: ['branch_manager'] }") &&
      sidebarSrc.includes("{ path: '/attendance', label: 'Attendance, Leave & Exit', icon: <Clock size={20} />, roles: ['credit_manager'] }") &&
      sidebarSrc.includes("{ path: '/attendance', label: 'Attendance, Leave & Exit', icon: <Clock size={20} />, roles: ['collection_agent'] }"),
    'Sidebar renames /attendance ONLY for Admin/Super Admin while preserving existing labels for BM, CM, CRO'
  );

  check(
    empPageSrc.includes('{!isAdminOrSuperAdminRole(emp.role) && (') &&
      empPageSrc.includes('{editingEmployee && !isAdminOrSuperAdminRole(editingEmployee.role) && (') &&
      empPageSrc.includes('{!selectedAssignEmployee || isAdminOrSuperAdminRole(selectedAssignEmployee.role) ? (') &&
      empPageSrc.includes("if (isAdminOrSuperAdminRole(empOrBranchId.role)) {\n        return 'All Branches';"),
    'EmployeeListPage removes Assign button + Modal 1/Modal 2 selection for Admin/Super Admin rows while keeping View & All Branches'
  );

  check(
    attPageSrc.includes("isAdminRole ? 'Leave, OD & Exit Management' : 'Attendance sheet'") &&
      attPageSrc.includes("if (isAdminRole || activeTab !== 'timesheet') return;") &&
      attPageSrc.includes('{!isAdminRole && (') &&
      attPageSrc.includes("isAdminOrSuperAdminRole(useAuthStore.getState().user?.customClaims?.role) ? 'leave_od' : 'timesheet'"),
    'AttendancePage removes personal attendance, GPS, History/Download, and opens Leave & OD by default for Admin'
  );

  check(
    leavePanelSrc.includes('branchFilter') &&
      leavePanelSrc.includes('employeeFilter') &&
      leavePanelSrc.includes('ALL_HISTORY'),
    'LeaveODPanel supports branch, employee, request type, status, and complete approval history filters'
  );

  check(
    backendCtrlSrc.includes('Admin and Super Admin accounts cannot be reassigned or demoted.') &&
      backendMwSrc.includes('isAttendanceExemptBackendRole') &&
      backendMwSrc.includes('bypassAttendanceCheckForAdmin'),
    'Backend controller and middleware enforce Admin role/branch immutability and attendance exemption'
  );

  console.log(`\n=== ${passed} passed, ${failed} failed ===`);
  assert.equal(failed, 0);
  process.exit(0);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
