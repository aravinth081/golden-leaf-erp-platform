// Regression tests for chronological Daily Attendance Report (date ordering,
// month-start to month-end summary, late-as-Absent status, branch isolation, cloud sync & read purity).
declare const process: any;

import { state } from './fakes/supabase';
import {
  recordLiveGPSAttendanceAsync,
  fetchGPSAttendanceFromSupabase,
  type GPSAttendanceRecord,
} from '../src/services/gpsAttendanceService';
import {
  getDailyAttendanceReport,
  getDailyReport,
  formatAttendanceDateDisplay,
  getMonthBounds,
} from '../src/services/reportsDataService';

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

const GPS_STORAGE_KEY = 'glf_gps_attendance_records';
const GATE_STORAGE_KEY = 'glf_attendance_records';
const STAFF_STORAGE_KEY = 'glf_staff_profiles_master_v3';
const BRANCH_STORAGE_KEY = 'golden_leaf_branches_master';

const BRANCH_GOBI = 'BR-6805';
const BRANCH_SATHY = 'BR-6806';

function clearAttendanceCaches() {
  localStorage.removeItem(GPS_STORAGE_KEY);
  localStorage.removeItem(GATE_STORAGE_KEY);
}

function seedBranchesAndStaff() {
  const now = new Date().toISOString();
  localStorage.setItem(
    BRANCH_STORAGE_KEY,
    JSON.stringify([
      {
        id: BRANCH_GOBI,
        companyId: 'GLF-COMP-01',
        code: BRANCH_GOBI,
        name: 'GOBI MAIN BRANCH',
        address: 'Main Road, Gobichettipalayam',
        city: 'Gobichettipalayam',
        state: 'Tamil Nadu',
        pincode: '638452',
        phone: '9876543210',
        email: 'gobi@goldenleaf.finance',
        geoLocation: { latitude: 11.454, longitude: 77.442 },
        geofenceRadius: 200,
        status: 'active',
        isDeleted: false,
        createdAt: now,
        updatedAt: now,
      },
      {
        id: BRANCH_SATHY,
        companyId: 'GLF-COMP-01',
        code: BRANCH_SATHY,
        name: 'SATHYAMANGALAM',
        address: 'Bazaar Street, Sathyamangalam',
        city: 'Sathyamangalam',
        state: 'Tamil Nadu',
        pincode: '638401',
        phone: '9876543299',
        email: 'sathy@goldenleaf.finance',
        geoLocation: { latitude: 11.505, longitude: 77.238 },
        geofenceRadius: 200,
        status: 'active',
        isDeleted: false,
        createdAt: now,
        updatedAt: now,
      },
    ])
  );

  localStorage.setItem(
    STAFF_STORAGE_KEY,
    JSON.stringify([
      {
        id: 'STF-1794883679430-9bna3',
        fullName: 'Murugan',
        employeeId: 'EMP-9430',
        email: 'murugan@goldenleaf.finance',
        mobile: '9876543211',
        role: 'BRANCH_MANAGER',
        branchId: BRANCH_GOBI,
        branchName: 'GOBI MAIN BRANCH',
        username: 'murugan.bm',
        passwordHash: 'hash',
        status: 'active',
        mustChangePassword: false,
        createdBy: 'admin',
        createdAt: now,
        updatedAt: now,
        deletedAt: null,
      },
      {
        id: 'STF-KANTHAN-001',
        fullName: 'KANTHAN',
        employeeId: 'EMP-001',
        email: 'kanthan@goldenleaf.finance',
        mobile: '9876543212',
        role: 'CRO',
        branchId: BRANCH_GOBI,
        branchName: 'GOBI MAIN BRANCH',
        username: 'kanthan.cro',
        passwordHash: 'hash',
        status: 'active',
        mustChangePassword: false,
        createdBy: 'admin',
        createdAt: now,
        updatedAt: now,
        deletedAt: null,
      },
      {
        id: 'STF-ABIRAMI-001',
        fullName: 'Abirami',
        employeeId: 'EMP-003',
        email: 'abirami@goldenleaf.finance',
        mobile: '9876543213',
        role: 'CREDIT_MANAGER',
        branchId: BRANCH_GOBI,
        branchName: 'GOBI MAIN BRANCH',
        username: 'abirami.cm',
        passwordHash: 'hash',
        status: 'active',
        mustChangePassword: false,
        createdBy: 'admin',
        createdAt: now,
        updatedAt: now,
        deletedAt: null,
      },
      {
        id: 'STF-KAVIN-002',
        fullName: 'KAVIN',
        employeeId: 'EMP-002',
        email: 'kavin@goldenleaf.finance',
        mobile: '9876543214',
        role: 'CRO',
        branchId: BRANCH_SATHY,
        branchName: 'SATHYAMANGALAM',
        username: 'kavin.cro',
        passwordHash: 'hash',
        status: 'active',
        mustChangePassword: false,
        createdBy: 'admin',
        createdAt: now,
        updatedAt: now,
        deletedAt: null,
      },
    ])
  );
}

function makeGPSRecord(opts: {
  employeeId: string;
  employeeName: string;
  role: string;
  branchId: string;
  branchName: string;
  date: string;
  customTime: string;
  isLatePunch?: boolean;
  status?: GPSAttendanceRecord['status'];
}): GPSAttendanceRecord {
  const iso = `${opts.date}T09:00:00.000Z`;
  return {
    id: `GATT-${opts.employeeId}-${opts.date}`,
    employeeId: opts.employeeId,
    employeeName: opts.employeeName,
    role: opts.role,
    branchId: opts.branchId,
    branchName: opts.branchName,
    date: opts.date,
    punchInTime: iso,
    customTime: opts.customTime,
    punchInGPS: {
      lat: 11.454,
      lng: 77.442,
      address: `${opts.branchName} Field Point`,
      accuracy: 10,
    },
    punchInSelfie: '',
    punchInWithinGeofence: true,
    status: opts.status ?? (opts.isLatePunch ? 'absent' : 'present'),
    isLatePunch: opts.isLatePunch,
    updatedAt: iso,
  };
}

async function runGroup1DateOrderingAndMonthIsolation() {
  console.log('\n--- Group 1: Chronological date ordering, month isolation & within-day priority ---');
  state.rows = [];
  state.requests = [];
  clearAttendanceCaches();
  seedBranchesAndStaff();

  // Seed deliberately out-of-order dates in Dec 2026 plus Nov 2026
  const records: GPSAttendanceRecord[] = [
    makeGPSRecord({
      employeeId: 'STF-1794883679430-9bna3',
      employeeName: 'Murugan',
      role: 'branch_manager',
      branchId: BRANCH_GOBI,
      branchName: 'GOBI MAIN BRANCH',
      date: '2026-12-08',
      customTime: '03:23 PM', // exact user screenshot late punch case
      isLatePunch: true,
      status: 'late', // verify legacy 'late' also normalizes to Absent (Late Punch)
    }),
    makeGPSRecord({
      employeeId: 'STF-KANTHAN-001',
      employeeName: 'KANTHAN',
      role: 'collection_agent',
      branchId: BRANCH_GOBI,
      branchName: 'GOBI MAIN BRANCH',
      date: '2026-12-01',
      customTime: '09:05 AM',
    }),
    makeGPSRecord({
      employeeId: 'STF-1794883679430-9bna3',
      employeeName: 'Murugan',
      role: 'branch_manager',
      branchId: BRANCH_GOBI,
      branchName: 'GOBI MAIN BRANCH',
      date: '2026-12-01',
      customTime: '03:23 PM',
    }),
    makeGPSRecord({
      employeeId: 'STF-KANTHAN-001',
      employeeName: 'KANTHAN',
      role: 'collection_agent',
      branchId: BRANCH_GOBI,
      branchName: 'GOBI MAIN BRANCH',
      date: '2026-12-15',
      customTime: '09:20 AM',
    }),
    makeGPSRecord({
      employeeId: 'STF-ABIRAMI-001',
      employeeName: 'Abirami',
      role: 'credit_manager',
      branchId: BRANCH_GOBI,
      branchName: 'GOBI MAIN BRANCH',
      date: '2026-12-05',
      customTime: '09:10 AM',
    }),
    // Out-of-month record that must NOT appear in 2026-12 report
    makeGPSRecord({
      employeeId: 'STF-KANTHAN-001',
      employeeName: 'KANTHAN',
      role: 'collection_agent',
      branchId: BRANCH_GOBI,
      branchName: 'GOBI MAIN BRANCH',
      date: '2026-11-28',
      customTime: '09:00 AM',
    }),
  ];
  localStorage.setItem(GPS_STORAGE_KEY, JSON.stringify(records));

  const fmtDec01 = formatAttendanceDateDisplay('2026-12-01');
  assert(
    fmtDec01.dateDisplay === '01 Dec 2026' && fmtDec01.dayOfWeek === 'Tue',
    `local date formatting produces 01 Dec 2026 (Tue) without UTC shift (got ${fmtDec01.dateDisplay} ${fmtDec01.dayOfWeek})`
  );

  const bounds = getMonthBounds('2026-12');
  assert(
    bounds.monthLabel === 'December 2026' &&
      bounds.startDateLabel === '01 Dec 2026' &&
      bounds.endDateLabel === '31 Dec 2026',
    'getMonthBounds computes full December 2026 bounds'
  );

  const reportAsc = getDailyAttendanceReport({
    mode: 'month',
    month: '2026-12',
    branchId: BRANCH_GOBI,
    sortOrder: 'asc',
  });

  const expectedDates = ['2026-12-01', '2026-12-05', '2026-12-08', '2026-12-15'];
  assert(
    JSON.stringify(reportAsc.recordedDates) === JSON.stringify(expectedDates),
    `recordedDates sorted strictly ascending starting from 1st & excluding Nov (got ${JSON.stringify(reportAsc.recordedDates)})`
  );

  const rowDateOrder: string[] = [];
  for (const r of reportAsc.rows) {
    if (rowDateOrder[rowDateOrder.length - 1] !== r.rawDate) {
      rowDateOrder.push(r.rawDate);
    }
  }
  assert(
    JSON.stringify(rowDateOrder) === JSON.stringify(expectedDates),
    'asc sortOrder emits 2026-12-01 -> 2026-12-05 -> 2026-12-08 -> 2026-12-15'
  );

  // Within 2026-12-01: KANTHAN (Present 09:05 AM) -> Murugan (Absent (Late Punch) 03:23 PM) -> Abirami (Absent)
  const dec01Rows = reportAsc.rows.filter((r) => r.rawDate === '2026-12-01');
  assert(
    dec01Rows.length === 3 &&
      dec01Rows[0].employeeName === 'KANTHAN' &&
      dec01Rows[0].status === 'Present' &&
      dec01Rows[1].employeeName === 'Murugan' &&
      dec01Rows[1].status === 'Absent (Late Punch)' &&
      dec01Rows[2].employeeName === 'Abirami' &&
      dec01Rows[2].status === 'Absent',
    'within-day order puts Present first, then Absent (Late Punch), then Absent'
  );

  // Check descending toggle
  const reportDesc = getDailyAttendanceReport({
    mode: 'month',
    month: '2026-12',
    branchId: BRANCH_GOBI,
    sortOrder: 'desc',
  });
  const descDateOrder: string[] = [];
  for (const r of reportDesc.rows) {
    if (descDateOrder[descDateOrder.length - 1] !== r.rawDate) {
      descDateOrder.push(r.rawDate);
    }
  }
  assert(
    JSON.stringify(descDateOrder) === JSON.stringify([...expectedDates].reverse()),
    'desc sortOrder reverses dates while preserving full recordedDates ascending metadata'
  );
}

async function runGroup2MonthEndSummaryAndLateStatus() {
  console.log('\n--- Group 2: Month-end staff summary & 03:23 PM late-as-Absent rule ---');

  const report = getDailyAttendanceReport({
    mode: 'month',
    month: '2026-12',
    branchId: BRANCH_GOBI,
    sortOrder: 'asc',
  });

  const muruganDec08 = report.rows.find(
    (r) => r.rawDate === '2026-12-08' && r.employeeName === 'Murugan'
  );
  assert(
    Boolean(muruganDec08) &&
      muruganDec08!.status === 'Absent (Late Punch)' &&
      muruganDec08!.baseStatus === 'Absent' &&
      muruganDec08!.isLatePunch === true,
    '03:23 PM punch for Murugan resolves strictly to Absent (Late Punch) with baseStatus=Absent'
  );

  const kanthanSummary = report.employeeSummary.find((s) => s.employeeName === 'KANTHAN');
  assert(
    Boolean(kanthanSummary) &&
      kanthanSummary!.presentDays === 2 &&
      kanthanSummary!.lateAbsentDays === 0 &&
      kanthanSummary!.unpunchedAbsentDays === 2 &&
      kanthanSummary!.absentDays === 2 &&
      kanthanSummary!.totalRecordedDays === 4 &&
      kanthanSummary!.attendanceRate === 50 &&
      JSON.stringify(kanthanSummary!.presentDates) === JSON.stringify(['2026-12-01', '2026-12-15']),
    'KANTHAN month-end summary accurately counts 2/4 present days & chronological presentDates'
  );

  const muruganSummary = report.employeeSummary.find((s) => s.employeeName === 'Murugan');
  assert(
    Boolean(muruganSummary) &&
      muruganSummary!.presentDays === 0 &&
      muruganSummary!.lateAbsentDays === 2 &&
      muruganSummary!.unpunchedAbsentDays === 2 &&
      muruganSummary!.absentDays === 4 &&
      muruganSummary!.attendanceRate === 0 &&
      muruganSummary!.presentDates.length === 0,
    'Murugan month-end summary treats 2 late punches + 2 unpunched days as 4 Absent Days (0 Present)'
  );

  const abiramiSummary = report.employeeSummary.find((s) => s.employeeName === 'Abirami');
  assert(
    Boolean(abiramiSummary) &&
      abiramiSummary!.presentDays === 1 &&
      abiramiSummary!.absentDays === 3 &&
      abiramiSummary!.attendanceRate === 25 &&
      JSON.stringify(abiramiSummary!.presentDates) === JSON.stringify(['2026-12-05']),
    'Abirami month-end summary records 1/4 present (25%) on 2026-12-05'
  );
}

async function runGroup3BranchIsolationAndDateMetadata() {
  console.log('\n--- Group 3: Branch isolation & period boundary labels ---');

  const gobiReport = getDailyAttendanceReport({
    mode: 'month',
    month: '2026-12',
    branchId: BRANCH_GOBI,
  });
  const allBranchReport = getDailyAttendanceReport({
    mode: 'month',
    month: '2026-12',
    branchId: null,
  });

  assert(
    !gobiReport.rows.some((r) => r.employeeName === 'KAVIN') &&
      allBranchReport.rows.some((r) => r.employeeName === 'KAVIN'),
    'branch-scoped Daily Attendance Report isolates BR-6805 from SATHYAMANGALAM KAVIN'
  );

  const singleDay = getDailyAttendanceReport({
    mode: 'date',
    date: '2026-12-01',
    branchId: BRANCH_GOBI,
  });
  assert(
    singleDay.startDateLabel === '01 Dec 2026' &&
      singleDay.endDateLabel === '01 Dec 2026' &&
      singleDay.recordedDates.length === 1 &&
      singleDay.rows.every((r) => r.rawDate === '2026-12-01'),
    'single-date mode scopes strictly to 01 Dec 2026 with matching boundary labels'
  );

  const dailyOpsDec05 = getDailyReport('2026-12-05', BRANCH_GOBI);
  const attDec05 = getDailyAttendanceReport({
    mode: 'date',
    date: '2026-12-05',
    branchId: BRANCH_GOBI,
  });
  assert(
    dailyOpsDec05.length === 0 &&
      attDec05.rows.length === 3 &&
      attDec05.rows.some((r) => r.employeeName === 'Abirami' && r.status === 'Present'),
    'getDailyReport strictly excludes attendance rows while getDailyAttendanceReport returns all 3 staff attendance rows for 2026-12-05'
  );
}

async function runGroup4CloudRoundTripAndReadPurity() {
  console.log('\n--- Group 4: Cloud round-trip across dates & strict read-path purity ---');

  state.rows = [];
  state.requests = [];
  clearAttendanceCaches();
  seedBranchesAndStaff();

  const gpsCoord = {
    lat: 11.454,
    lng: 77.442,
    address: 'Gobi Main Road',
    accuracy: 10,
  };

  await recordLiveGPSAttendanceAsync({
    employeeId: 'STF-KANTHAN-001',
    employeeName: 'KANTHAN',
    role: 'collection_agent',
    branchId: BRANCH_GOBI,
    branchName: 'GOBI MAIN BRANCH',
    gps: gpsCoord,
    withinGeofence: true,
    customTime: '09:10 AM',
    date: '2026-12-02',
  });

  await recordLiveGPSAttendanceAsync({
    employeeId: 'STF-1794883679430-9bna3',
    employeeName: 'Murugan',
    role: 'branch_manager',
    branchId: BRANCH_GOBI,
    branchName: 'GOBI MAIN BRANCH',
    gps: gpsCoord,
    withinGeofence: true,
    customTime: '03:23 PM',
    date: '2026-12-08',
  });

  // Simulate separate Admin session clearing local attendance cache before fetching cloud
  clearAttendanceCaches();
  await fetchGPSAttendanceFromSupabase(true);

  // Verify report reads perform ZERO writes to cloud
  state.requests = [];
  const cloudReport = getDailyAttendanceReport({
    mode: 'month',
    month: '2026-12',
    branchId: BRANCH_GOBI,
    sortOrder: 'asc',
  });
  const writesDuringReportRead = state.requests.filter((r) => r.op !== 'select');

  assert(
    writesDuringReportRead.length === 0,
    `getDailyAttendanceReport performs 0 cloud writes (got ${writesDuringReportRead.length})`
  );
  assert(
    cloudReport.recordedDates[0] === '2026-12-02' &&
      cloudReport.recordedDates.includes('2026-12-08'),
    `cloud-fetched December dates sorted chronologically (got ${JSON.stringify(cloudReport.recordedDates)})`
  );
  const dec02Kanthan = cloudReport.rows.find(
    (r) => r.rawDate === '2026-12-02' && r.employeeName === 'KANTHAN'
  );
  const dec08Murugan = cloudReport.rows.find(
    (r) => r.rawDate === '2026-12-08' && r.employeeName === 'Murugan'
  );
  assert(
    dec02Kanthan?.status === 'Present' && dec08Murugan?.status === 'Absent (Late Punch)',
    'cloud round-trip preserves Present for 09:10 AM and Absent (Late Punch) for 03:23 PM'
  );
}

async function main() {
  console.log('\n=== Daily Attendance Report Chronological & Month-End Tests ===');
  await runGroup1DateOrderingAndMonthIsolation();
  await runGroup2MonthEndSummaryAndLateStatus();
  await runGroup3BranchIsolationAndDateMetadata();
  await runGroup4CloudRoundTripAndReadPurity();

  console.log(`\n=== ${passed} passed, ${failed} failed ===`);
  process.exit(failed ? 1 : 0);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
