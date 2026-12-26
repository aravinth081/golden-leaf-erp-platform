// ──────────────────────────────────────────────────
// Golden Leaf Finance — Enterprise HR Employee Attendance Management Tests
// Validates Real-Time Sync, Cutoff Rules, Overnight Shifts, Breaks, Duplicates,
// Holidays/Week-Offs, Leave Sync, Corrections, Overtime, Bulk Import, Exports,
// Payroll Integration, Period Locks & Admin Privacy
// ──────────────────────────────────────────────────

import assert from 'node:assert';
import {
  ROLE_PERMISSIONS,
  hasPermission,
  type AuthUser,
} from '../src/types/auth.types';
import {
  HR_ATT_KEYS,
  assignShiftsBulk,
  buildMonthlyAttendanceMatrix,
  checkInEmployeeSession,
  checkOutEmployeeSession,
  commitBulkAttendanceImport,
  computeLiveAttendanceKPIs,
  getActiveAttendanceEmployees,
  getDailyAttendanceRegister,
  getHRAttendanceAuditLogs,
  getHRAttendanceNotifications,
  getOvertimeRecords,
  getPayrollAttendanceSummariesForPeriod,
  parseAndValidateBulkAttendanceCSV,
  reviewAndFinalizeMonthlyAttendance,
  reviewCorrectionRequest,
  reviewOvertimeRequest,
  saveAttendancePolicy,
  saveHRManualAttendance,
  saveHoliday,
  saveShift,
  submitCorrectionRequest,
  subscribeHRAttendanceRealtime,
  toggleEmployeeBreak,
} from '../src/services/hrAttendanceService';
import {
  buildAttendanceCSV,
  buildAttendanceExcelXml,
  buildAttendancePDF,
} from '../src/utils/hrAttendanceExport';
import { initiateDraftPayrollRun } from '../src/services/hrPayrollService';

// Setup localStorage & window shims cleanly for Node/jiti execution
if (typeof globalThis.localStorage === 'undefined') {
  const store: Record<string, string> = {};
  (globalThis as any).localStorage = {
    getItem: (k: string) => (k in store ? store[k] : null),
    setItem: (k: string, v: string) => {
      store[k] = String(v);
    },
    removeItem: (k: string) => {
      delete store[k];
    },
    clear: () => {
      for (const k of Object.keys(store)) delete store[k];
    },
  };
}
if (typeof (globalThis as any).window === 'undefined') {
  (globalThis as any).window = {
    localStorage: globalThis.localStorage,
    dispatchEvent: () => true,
    addEventListener: () => {},
    removeEventListener: () => {},
  };
}

let passed = 0;
let failed = 0;

function test(name: string, fn: () => void) {
  try {
    fn();
    console.log(`  ✓ ${name}`);
    passed++;
  } catch (err: any) {
    console.error(`  ✗ ${name}`);
    console.error(`    ${err?.message || err}`);
    failed++;
  }
}

const hrUser: AuthUser = {
  uid: 'uid-hr-01',
  employeeId: 'EMP-HR-001',
  email: 'hr@goldenleaf.in',
  displayName: 'Priya HR',
  photoURL: null,
  phoneNumber: null,
  emailVerified: true,
  customClaims: { role: 'hr_payroll_manager', companyId: 'GLF' },
};

const clearAttendanceStorage = () => {
  Object.values(HR_ATT_KEYS).forEach((k) => localStorage.removeItem(k));
  localStorage.removeItem('glf_leave_od_records_v12');
  localStorage.removeItem('glf_staff_profiles_master_v3');
  localStorage.removeItem('glf_employees_cache');
  localStorage.removeItem('glf_pdf_strict_employees_master');
};

console.log('\n======================================================');
console.log(' HR EMPLOYEE ATTENDANCE MANAGEMENT TEST SUITE');
console.log('======================================================\n');

clearAttendanceStorage();

test('1. Empty database handling produces zero fabricated employees, KPIs, or attendance records', () => {
  const emps = getActiveAttendanceEmployees('hr_payroll_manager');
  assert.strictEqual(emps.length, 0);
  const kpis = computeLiveAttendanceKPIs({ date: '2026-12-21', actorRole: 'hr_payroll_manager' });
  assert.strictEqual(kpis.totalActiveEmployees, 0);
  assert.strictEqual(kpis.presentToday, 0);
  assert.strictEqual(kpis.attendancePercentage, 0);
});

// Seed authentic real employees (including one Admin account that MUST remain hidden/exempt for HR)
localStorage.setItem(
  'glf_staff_profiles_master_v3',
  JSON.stringify([
    {
      id: 'STF-001-ADMIN',
      employeeId: 'EMP-ADM-001',
      fullName: 'Karthikkannan D',
      role: 'ADMIN',
      branchId: null,
      status: 'active',
    },
    {
      id: 'STF-CRO-101',
      employeeId: 'EMP-CRO-101',
      fullName: 'Kavitha M',
      role: 'CRO',
      branchId: 'BR-01',
      branchName: 'Main Branch - Anna Nagar',
      department: 'Collections',
      designation: 'Customer Relationship Officer',
      status: 'active',
    },
    {
      id: 'STF-CM-102',
      employeeId: 'EMP-CM-102',
      fullName: 'Prakash S',
      role: 'CREDIT_MANAGER',
      branchId: 'BR-01',
      branchName: 'Main Branch - Anna Nagar',
      department: 'Credit',
      designation: 'Credit Manager',
      status: 'active',
    },
    {
      id: 'STF-BM-103',
      employeeId: 'EMP-BM-103',
      fullName: 'Meena R',
      role: 'BRANCH_MANAGER',
      branchId: 'BR-02',
      branchName: 'Gobichettipalayam',
      department: 'Operations',
      designation: 'Branch Manager',
      status: 'active',
    },
  ])
);

test('2. HR role has full attendance permissions and strictly hides Admin accounts from attendance rosters', () => {
  const perms = ROLE_PERMISSIONS.hr_payroll_manager;
  for (const p of [
    'attendance:view',
    'attendance:mark',
    'attendance:edit',
    'attendance:approve_corrections',
    'attendance:manage_shifts',
    'attendance:approve_leave',
    'attendance:approve_overtime',
    'attendance:export',
    'attendance:finalize_monthly',
  ]) {
    assert.ok(hasPermission('hr_payroll_manager', p), `Missing ${p}`);
  }
  assert.ok(perms.includes('attendance:finalize_monthly'));

  const visibleEmps = getActiveAttendanceEmployees('hr_payroll_manager');
  assert.strictEqual(visibleEmps.length, 3);
  assert.strictEqual(visibleEmps.some((e) => e.employeeId === 'EMP-ADM-001'), false);
});

test('3. Cutoff rule never marks employees Absent before shift cutoff expires', () => {
  // 2026-12-21 is Monday. At 09:40 AM IST (cutoff is 09:30 + 60m = 10:30 AM), EMP-CRO-101 is Not Yet Checked In
  const morningAt0940 = new Date('2026-12-21T09:40:00+05:30');
  const kpisBeforeCutoff = computeLiveAttendanceKPIs({
    date: '2026-12-21',
    actorRole: 'hr_payroll_manager',
    nowDate: morningAt0940,
  });
  assert.strictEqual(kpisBeforeCutoff.notYetCheckedIn, 3);
  assert.strictEqual(kpisBeforeCutoff.absentToday, 0);

  // At 11:00 AM IST (past cutoff 10:30 AM), unmarked scheduled staff resolve to Absent
  const morningAt1100 = new Date('2026-12-21T11:00:00+05:30');
  const kpisAfterCutoff = computeLiveAttendanceKPIs({
    date: '2026-12-21',
    actorRole: 'hr_payroll_manager',
    nowDate: morningAt1100,
  });
  assert.strictEqual(kpisAfterCutoff.absentToday, 3);
});

test('4. Check-in, Break deduction, Check-out, Late detection, Overtime & Duplicate Punch Guard work end-to-end', () => {
  let realtimeCallbacks = 0;
  const unsub = subscribeHRAttendanceRealtime(() => {
    realtimeCallbacks++;
  });

  // Check in Kavitha at 09:50 AM on 2026-12-21 (20m late > 15m grace) -> triggers Late tag & notification
  checkInEmployeeSession(
    {
      employeeId: 'EMP-CRO-101',
      employeeName: 'Kavitha M',
      branchId: 'BR-01',
      branchName: 'Main Branch - Anna Nagar',
      department: 'Collections',
      role: 'CRO',
      source: 'MOBILE',
      workMode: 'FIELD',
      timestampIso: '2026-12-21T09:50:00+05:30',
      attendanceDate: '2026-12-21',
    },
    hrUser
  );

  // Duplicate check-in must be strictly rejected
  assert.throws(
    () =>
      checkInEmployeeSession(
        {
          employeeId: 'EMP-CRO-101',
          employeeName: 'Kavitha M',
          branchId: 'BR-01',
          timestampIso: '2026-12-21T10:00:00+05:30',
          attendanceDate: '2026-12-21',
        },
        hrUser
      ),
    /Duplicate Check-in Prevented/i
  );

  // Start & end a 30-minute break
  toggleEmployeeBreak(
    { employeeId: 'EMP-CRO-101', action: 'START', attendanceDate: '2026-12-21', timestampIso: '2026-12-21T13:00:00+05:30' },
    hrUser
  );
  toggleEmployeeBreak(
    { employeeId: 'EMP-CRO-101', action: 'END', attendanceDate: '2026-12-21', timestampIso: '2026-12-21T13:30:00+05:30' },
    hrUser
  );

  // Check out at 20:20 PM IST -> gross 630m - 30m break = 600m worked (10h), shift is 540m (9h) => 60m Overtime!
  checkOutEmployeeSession(
    {
      employeeId: 'EMP-CRO-101',
      attendanceDate: '2026-12-21',
      timestampIso: '2026-12-21T20:20:00+05:30',
    },
    hrUser
  );

  // Duplicate check-out must fail cleanly
  assert.throws(
    () =>
      checkOutEmployeeSession(
        { employeeId: 'EMP-CRO-101', attendanceDate: '2026-12-21', timestampIso: '2026-12-21T20:25:00+05:30' },
        hrUser
      ),
    /Duplicate Check-out Prevented/i
  );

  const reg = getDailyAttendanceRegister({ date: '2026-12-21', actorRole: 'hr_payroll_manager' });
  const kavithaRow = reg.find((r) => r.employeeId === 'EMP-CRO-101')!;
  assert.strictEqual(kavithaRow.primaryStatus, 'Present');
  assert.ok(kavithaRow.secondaryTags.includes('Late'));
  assert.ok(kavithaRow.secondaryTags.includes('Field'));
  assert.ok(kavithaRow.secondaryTags.includes('Overtime'));
  assert.strictEqual(kavithaRow.breakDurationMinutes, 30);
  assert.strictEqual(kavithaRow.totalWorkingMinutes, 600);
  assert.strictEqual(kavithaRow.lateMinutes, 20);
  assert.strictEqual(kavithaRow.overtimeMinutes, 60);
  assert.ok(realtimeCallbacks >= 3);

  unsub();

  // Notifications deduplicated check
  const notifs = getHRAttendanceNotifications();
  assert.ok(notifs.some((n) => n.eventType === 'LATE_CHECK_IN' && n.employeeId === 'EMP-CRO-101'));
  assert.ok(notifs.some((n) => n.eventType === 'OVERTIME_REQUEST' && n.employeeId === 'EMP-CRO-101'));
});

test('5. Overnight shift calculates working hours, grace & early exit across midnight accurately', () => {
  const nightShift = saveShift(
    {
      name: 'Night Security Vault Shift',
      code: 'NIGHT-VAULT',
      shiftType: 'NIGHT',
      startTime: '22:00',
      endTime: '06:00',
      isOvernight: true,
      graceMinutes: 15,
      breakMinutes: 30,
      halfDayThresholdMinutes: 240,
      fullDayThresholdMinutes: 480,
      overtimeEligible: true,
      overtimeThresholdMinutes: 30,
      weeklyOffDays: ['SUN'],
      branchId: 'BR-01',
      department: 'Credit',
      isActive: true,
      createdBy: hrUser.uid,
    },
    hrUser
  );

  assignShiftsBulk(
    {
      employeeIds: ['EMP-CM-102'],
      shiftId: nightShift.id,
      effectiveFrom: '2026-12-01',
    },
    hrUser
  );

  checkInEmployeeSession(
    {
      employeeId: 'EMP-CM-102',
      employeeName: 'Prakash S',
      branchId: 'BR-01',
      department: 'Credit',
      timestampIso: '2026-12-22T22:05:00+05:30',
      attendanceDate: '2026-12-22',
    },
    hrUser
  );

  checkOutEmployeeSession(
    {
      employeeId: 'EMP-CM-102',
      attendanceDate: '2026-12-22',
      timestampIso: '2026-12-23T06:05:00+05:30',
    },
    hrUser
  );

  const reg = getDailyAttendanceRegister({ date: '2026-12-22', actorRole: 'hr_payroll_manager' });
  const prakash = reg.find((r) => r.employeeId === 'EMP-CM-102')!;
  assert.strictEqual(prakash.assignedShiftName, 'Night Security Vault Shift');
  assert.strictEqual(prakash.lateMinutes, 0);
  assert.strictEqual(prakash.earlyExitMinutes, 0);
  assert.strictEqual(prakash.totalWorkingMinutes, 480);
  assert.strictEqual(prakash.primaryStatus, 'Present');
});

test('6. Holidays, Week-offs & Approved Leave (Paid vs Unpaid) synchronize into Register & Monthly Matrix', () => {
  saveHoliday(
    {
      holidayDate: '2026-12-25',
      name: 'Christmas Holiday',
      branchId: null,
      holidayType: 'PUBLIC',
      createdBy: hrUser.uid,
    },
    hrUser
  );

  // Seed approved Paid Leave for EMP-BM-103 on 2026-12-21 & Unpaid Leave on 2026-12-22
  localStorage.setItem(
    'glf_leave_od_records_v12',
    JSON.stringify([
      {
        id: 'LV-01',
        employeeId: 'EMP-BM-103',
        employeeName: 'Meena R',
        role: 'branch_manager',
        roleTitle: 'Branch Manager',
        branchId: 'BR-02',
        branchName: 'Gobichettipalayam',
        category: 'LEAVE',
        leaveType: 'Casual Leave (CL)',
        startDate: '2026-12-21',
        endDate: '2026-12-21',
        durationDays: 1,
        isHalfDay: false,
        reason: 'Family function',
        status: 'APPROVED',
        appliedAt: '2026-12-20T10:00:00Z',
        appliedAtDisplay: '20 Dec 2026',
        approverRole: 'admin',
      },
      {
        id: 'LV-02',
        employeeId: 'EMP-BM-103',
        employeeName: 'Meena R',
        role: 'branch_manager',
        roleTitle: 'Branch Manager',
        branchId: 'BR-02',
        branchName: 'Gobichettipalayam',
        category: 'LEAVE',
        leaveType: 'Unpaid Leave (LOP)',
        startDate: '2026-12-22',
        endDate: '2026-12-22',
        durationDays: 1,
        isHalfDay: false,
        reason: 'Extended personal travel',
        status: 'APPROVED',
        appliedAt: '2026-12-20T10:00:00Z',
        appliedAtDisplay: '20 Dec 2026',
        approverRole: 'admin',
      },
    ])
  );

  const christmasReg = getDailyAttendanceRegister({ date: '2026-12-25', actorRole: 'hr_payroll_manager' });
  assert.strictEqual(christmasReg[0].primaryStatus, 'Holiday');
  assert.strictEqual(christmasReg[0].holidayName, 'Christmas Holiday');

  const sundayReg = getDailyAttendanceRegister({ date: '2026-12-20', actorRole: 'hr_payroll_manager' });
  assert.strictEqual(sundayReg[0].primaryStatus, 'Week Off');

  const matrix = buildMonthlyAttendanceMatrix('2026-12', { actorRole: 'hr_payroll_manager' });
  const meena = matrix.rows.find((r) => r.employeeId === 'EMP-BM-103')!;
  assert.strictEqual(meena.dayCodes['2026-12-25'], 'H');
  assert.strictEqual(meena.dayCodes['2026-12-20'], 'WO');
  assert.strictEqual(meena.dayCodes['2026-12-21'], 'L');
  assert.strictEqual(meena.dayCodes['2026-12-22'], 'L');
  assert.strictEqual(meena.paidLeaveDays, 1);
  assert.strictEqual(meena.unpaidLeaveDays, 1);
});

test('7. Attendance Correction preserves original snapshot & updates Register immediately upon HR Approval', () => {
  const corr = submitCorrectionRequest(
    {
      employeeId: 'EMP-CRO-101',
      employeeName: 'Kavitha M',
      branchId: 'BR-01',
      branchName: 'Main Branch - Anna Nagar',
      department: 'Collections',
      attendanceDate: '2026-12-18',
      correctionType: 'MISSING_CHECK_IN',
      requestedCheckIn: '09:30',
      requestedCheckOut: '18:30',
      requestedStatus: 'Present',
      reason: 'Field biometric sync delayed',
    },
    hrUser
  );

  assert.strictEqual(corr.status, 'PENDING');
  const approved = reviewCorrectionRequest(
    {
      correctionId: corr.id,
      decision: 'APPROVED',
      hrRemarks: 'Verified with Branch Manager field sheet',
    },
    hrUser
  );
  assert.strictEqual(approved.status, 'APPROVED');

  const row = getDailyAttendanceRegister({ date: '2026-12-18', actorRole: 'hr_payroll_manager' }).find(
    (r) => r.employeeId === 'EMP-CRO-101'
  )!;
  assert.strictEqual(row.primaryStatus, 'Present');
  assert.strictEqual(row.verificationStatus, 'REGULARIZED');

  const audits = getHRAttendanceAuditLogs('hr_payroll_manager');
  assert.ok(audits.some((a) => a.action === 'HR_MANUAL_ATTENDANCE' && a.employeeId === 'EMP-CRO-101'));
});

test('8. Overtime approval gates Payroll Overtime integration; late arrivals do NOT auto-deduct without policy', () => {
  // Ensure auto late deduction stays disabled by default
  saveAttendancePolicy({ allowAutoLateDeduction: false }, hrUser);

  const otList = getOvertimeRecords({ actorRole: 'hr_payroll_manager' });
  const kavithaOt = otList.find((o) => o.employeeId === 'EMP-CRO-101' && o.attendanceDate === '2026-12-21')!;
  assert.ok(kavithaOt);

  // Before approval -> 0 approved overtime hours in payroll summary
  const prePayroll = getPayrollAttendanceSummariesForPeriod('2026-12', 'hr_payroll_manager').find(
    (s) => s.employeeId === 'EMP-CRO-101'
  )!;
  assert.strictEqual(prePayroll.approvedOvertimeHours, 0);

  reviewOvertimeRequest(
    {
      overtimeId: kavithaOt.id,
      decision: 'APPROVED',
      approvedMinutes: 60,
      hrRemarks: 'Month-end recovery drive verified',
    },
    hrUser
  );

  const postPayroll = getPayrollAttendanceSummariesForPeriod('2026-12', 'hr_payroll_manager').find(
    (s) => s.employeeId === 'EMP-CRO-101'
  )!;
  assert.strictEqual(postPayroll.approvedOvertimeHours, 1);

  // Initiate real Payroll Draft run using attendance LOP + Approved Overtime Pay
  const { slips } = initiateDraftPayrollRun(
    '2026-12',
    [
      {
        id: 'EMP-CRO-101',
        name: 'Kavitha M',
        branchId: 'BR-01',
        role: 'collection_agent',
        designation: 'CRO',
        baseMonthly: 24000,
        hraMonthly: 9600,
        specialAllowance: 2400,
        lopDays: postPayroll.lopDays,
        paidLeaveDays: postPayroll.paidLeaveDays,
        unpaidLeaveDays: postPayroll.unpaidLeaveDays,
        halfDays: postPayroll.halfDays,
        approvedOvertimeHours: postPayroll.approvedOvertimeHours,
        overtimePay: 225,
        payableDays: postPayroll.payableDays,
      },
    ],
    hrUser
  );
  assert.strictEqual(slips[0].approvedOvertimeHours, 1);
  assert.strictEqual(slips[0].overtimePay, 225);

  // Lock monthly attendance period & verify manual edits are blocked until reopened
  const lock = reviewAndFinalizeMonthlyAttendance(
    { period: '2026-12', action: 'LOCK' },
    hrUser
  );
  assert.strictEqual(lock.status, 'LOCKED');

  assert.throws(
    () =>
      saveHRManualAttendance(
        {
          employeeId: 'EMP-CRO-101',
          employeeName: 'Kavitha M',
          branchId: 'BR-01',
          branchName: 'Main Branch',
          attendanceDate: '2026-12-19',
          status: 'Present',
          remarks: 'Attempt edit while locked',
        },
        hrUser
      ),
    /423 Locked/i
  );

  // Authorized reopen restores editable state with audit log
  const reopened = reviewAndFinalizeMonthlyAttendance(
    { period: '2026-12', action: 'REOPEN', reason: 'CFO approved overtime adjustment' },
    hrUser
  );
  assert.strictEqual(reopened.status, 'DRAFT');
});

test('9. Bulk CSV Import validates errors, detects duplicates & commits valid rows', () => {
  const csv = [
    'employeeId,attendanceDate,checkIn,checkOut,status,workMode,remarks',
    'EMP-CM-102,2026-12-19,09:30,18:30,Present,OFFICE,Verified roster',
    'EMP-UNKNOWN-999,2026-12-19,09:30,18:30,Present,OFFICE,Bad employee',
    'EMP-CRO-101,2026-12-21,09:30,18:30,Present,OFFICE,Duplicate existing date',
  ].join('\n');

  const validated = parseAndValidateBulkAttendanceCSV(csv, 'hr_payroll_manager');
  assert.strictEqual(validated.length, 3);
  assert.strictEqual(validated[0].valid, true);
  assert.strictEqual(validated[1].valid, false);
  assert.strictEqual(validated[2].isDuplicate, true);

  const res = commitBulkAttendanceImport(validated, { overwriteDuplicates: false }, hrUser);
  assert.strictEqual(res.imported, 1);
  assert.strictEqual(res.skippedDuplicates, 1);
  assert.strictEqual(res.failed, 1);
});

test('10. Attendance report generators produce valid CSV, Excel XML & PDF outputs', () => {
  const reg = getDailyAttendanceRegister({ date: '2026-12-21', actorRole: 'hr_payroll_manager' });
  const payload = {
    fileName: 'test_report',
    title: 'Daily Attendance Report',
    headers: ['Emp ID', 'Name', 'Status', 'Worked'],
    rows: reg.map((r) => [r.employeeCode, r.employeeName, r.primaryStatus, r.totalWorkingMinutes]),
  };
  const csv = buildAttendanceCSV(payload);
  assert.ok(csv.includes('Kavitha M'));
  const xls = buildAttendanceExcelXml(payload);
  assert.ok(xls.includes('<Workbook') && xls.includes('Kavitha M'));
  const pdf = buildAttendancePDF(payload);
  assert.ok(pdf.output('arraybuffer').byteLength > 500);
});

console.log(`\nSUMMARY: ${passed} passed, ${failed} failed\n`);
process.exit(failed > 0 ? 1 : 0);
