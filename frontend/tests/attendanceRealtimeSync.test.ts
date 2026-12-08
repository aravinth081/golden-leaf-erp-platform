// Regression tests for late-as-Absent attendance rules, cross-session Supabase realtime sync,
// single-row upserts, gate completion after late punch, and GPS checkout reflection.
declare const process: any;

import { state, supabase } from './fakes/supabase';
import type { AuthUser } from '../src/types/auth.types';
import {
  isLatePunchTime,
  resolveAttendanceStatusForPunch,
} from '../src/utils/attendanceRules';
import {
  getTodayStr,
  recordLiveGPSAttendanceAsync,
  recordLiveGPSCheckoutAsync,
  fetchGPSAttendanceFromSupabase,
  subscribeToLiveAttendanceUpdates,
} from '../src/services/gpsAttendanceService';
import {
  markAttendanceTodayAsync,
  isAttendanceMarkedToday,
  fetchAttendanceCheckInsFromSupabase,
} from '../src/services/attendanceGateService';
import { getMonitoredAttendance } from '../src/services/monitoringDataService';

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

const BM_UID = 'STF-1794883679430-9bna3';
const BRANCH_ID = 'BR-6805';
const BRANCH_NAME = 'GOBI MAIN BRANCH';

const bmUser: AuthUser = {
  uid: BM_UID,
  employeeId: 'EMP-9430',
  email: 'murugan@goldenleaf.finance',
  displayName: 'Murugan',
  photoURL: null,
  phoneNumber: '9876543211',
  emailVerified: true,
  customClaims: {
    role: 'branch_manager',
    branchId: BRANCH_ID,
    branchName: BRANCH_NAME,
    companyId: 'GLF-COMP-01',
  },
};

function clearAttendanceCaches() {
  localStorage.removeItem(GPS_STORAGE_KEY);
  localStorage.removeItem(GATE_STORAGE_KEY);
}

function seedDirectory() {
  const now = new Date().toISOString();
  localStorage.setItem(
    BRANCH_STORAGE_KEY,
    JSON.stringify([
      {
        id: BRANCH_ID,
        companyId: 'GLF-COMP-01',
        code: BRANCH_ID,
        name: BRANCH_NAME,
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
    ])
  );

  localStorage.setItem(
    STAFF_STORAGE_KEY,
    JSON.stringify([
      {
        id: BM_UID,
        fullName: 'Murugan',
        employeeId: 'EMP-9430',
        email: 'murugan@goldenleaf.finance',
        mobile: '9876543211',
        role: 'BRANCH_MANAGER',
        branchId: BRANCH_ID,
        branchName: BRANCH_NAME,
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
        id: 'STF-ADMIN-001',
        fullName: 'Aravinth Admin',
        employeeId: 'ADM-001',
        email: 'admin@goldenleaf.finance',
        mobile: '9999999999',
        role: 'ADMIN',
        branchId: null,
        branchName: 'All Branches',
        username: 'admin',
        passwordHash: 'hash',
        status: 'active',
        mustChangePassword: false,
        createdBy: 'system',
        createdAt: now,
        updatedAt: now,
        deletedAt: null,
      },
    ])
  );
}

async function runGroup1CutoffRules() {
  console.log('\n--- Group 1: 9:30 AM cutoff & late-as-Absent status resolution ---');

  assert(!isLatePunchTime(undefined, '09:00 AM'), '09:00 AM is on time');
  assert(!isLatePunchTime(undefined, '09:30 AM'), '09:30 AM (exact cutoff) is on time');
  assert(isLatePunchTime(undefined, '09:31 AM'), '09:31 AM is marked late');
  assert(isLatePunchTime(undefined, '10:15 AM'), '10:15 AM is marked late');
  assert(isLatePunchTime(undefined, '03:35 PM'), '03:35 PM is marked late');

  assert(!isLatePunchTime('2026-12-08T09:30:00'), 'ISO 09:30:00 local time is on time');
  assert(isLatePunchTime('2026-12-08T09:31:00'), 'ISO 09:31:00 local time is late');

  const onTime0900 = resolveAttendanceStatusForPunch({ customTimeStr: '09:00 AM' });
  assert(
    onTime0900.gpsStatus === 'present' &&
      onTime0900.displayStatus === 'Present' &&
      onTime0900.isLatePunch === false,
    '09:00 AM resolves to Present with isLatePunch=false'
  );

  const onTime0930 = resolveAttendanceStatusForPunch({ customTimeStr: '09:30 AM' });
  assert(
    onTime0930.gpsStatus === 'present' &&
      onTime0930.displayStatus === 'Present' &&
      onTime0930.isLatePunch === false,
    '09:30 AM resolves to Present with isLatePunch=false'
  );

  const late0931 = resolveAttendanceStatusForPunch({ customTimeStr: '09:31 AM' });
  assert(
    late0931.gpsStatus === 'absent' &&
      late0931.displayStatus === 'Absent' &&
      late0931.isLatePunch === true,
    '09:31 AM resolves to Absent with isLatePunch=true'
  );

  const late1015 = resolveAttendanceStatusForPunch({ customTimeStr: '10:15 AM' });
  assert(
    late1015.gpsStatus === 'absent' &&
      late1015.displayStatus === 'Absent' &&
      late1015.isLatePunch === true,
    '10:15 AM resolves to Absent with isLatePunch=true'
  );

  const late0335 = resolveAttendanceStatusForPunch({ customTimeStr: '03:35 PM' });
  assert(
    late0335.gpsStatus === 'absent' &&
      late0335.displayStatus === 'Absent' &&
      late0335.isLatePunch === true,
    '03:35 PM resolves to Absent with isLatePunch=true'
  );

  const legacyLate = resolveAttendanceStatusForPunch({ existingStatus: 'late' });
  assert(
    legacyLate.gpsStatus === 'absent' &&
      legacyLate.displayStatus === 'Absent' &&
      legacyLate.isLatePunch === true,
    'legacy "late" status normalizes to Absent with isLatePunch=true'
  );
}

async function runGroup2And3BMToAdminSyncAndGate() {
  console.log('\n--- Group 2 & 3: BM -> Supabase single-row upsert -> Admin Monitoring sync & Gate ---');

  state.rows = [];
  state.requests = [];
  state.listeners = [];
  clearAttendanceCaches();
  seedDirectory();

  const punchTimestamp = new Date().toISOString();
  const gpsPayload = {
    lat: 11.45412,
    lng: 77.44234,
    address: 'Gobi Main Road, Gobichettipalayam',
    accuracy: 8,
    timestamp: punchTimestamp,
  };

  // Late punch under BM session (10:15 AM)
  const gpsRec = await recordLiveGPSAttendanceAsync({
    employeeId: BM_UID,
    employeeName: 'Murugan',
    role: 'branch_manager',
    branchId: BRANCH_ID,
    branchName: BRANCH_NAME,
    gps: gpsPayload as any,
    withinGeofence: true,
    customTime: '10:15 AM',
  });

  const gateRec = await markAttendanceTodayAsync(bmUser, '10:15 AM', {
    lat: 11.45412,
    lng: 77.44234,
    address: 'Gobi Main Road, Gobichettipalayam',
  });

  assert(
    gpsRec.status === 'absent' && gpsRec.isLatePunch === true,
    'BM late GPS punch records status="absent" and isLatePunch=true'
  );
  assert(
    gateRec.status === 'absent' && gateRec.isLatePunch === true,
    'BM late gate punch records status="absent" and isLatePunch=true'
  );

  // Group 3 check right after late punch
  assert(
    isAttendanceMarkedToday(bmUser) === true,
    'Group 3: isAttendanceMarkedToday remains true after late punch (no re-punch lock)'
  );

  const cloudGpsRows = state.rows.filter((r) => r.collection === 'gps_attendance');
  const cloudGateRows = state.rows.filter((r) => r.collection === 'attendance_checkins');
  assert(cloudGpsRows.length === 1, `single-row upsert creates 1 gps_attendance row (got ${cloudGpsRows.length})`);
  assert(cloudGateRows.length === 1, `single-row upsert creates 1 attendance_checkins row (got ${cloudGateRows.length})`);

  // Simulate separate Admin browser session: clear local attendance caches while preserving staff/branch master
  clearAttendanceCaches();
  state.requests = [];

  const fetchedGps = await fetchGPSAttendanceFromSupabase(true);
  const fetchedGate = await fetchAttendanceCheckInsFromSupabase(true);

  const writesDuringRead = state.requests.filter((r) => r.op !== 'select');
  assert(writesDuringRead.length === 0, `cloud attendance fetches perform zero writes (got ${writesDuringRead.length})`);
  assert(fetchedGps.length === 1, `Admin fetches 1 GPS attendance record from Supabase (got ${fetchedGps.length})`);
  assert(fetchedGate.length === 1, `Admin fetches 1 gate check-in record from Supabase (got ${fetchedGate.length})`);

  const monitoredBranchLate = getMonitoredAttendance(BRANCH_ID, 'today');
  const muruganBranchMatches = monitoredBranchLate.filter(
    (m) => m.employeeId === BM_UID || m.employeeName === 'Murugan'
  );
  assert(
    muruganBranchMatches.length === 1,
    `Admin branch monitoring shows Murugan exactly once (got ${muruganBranchMatches.length})`
  );

  const mLate = muruganBranchMatches[0];
  assert(
    mLate?.status === 'Absent' && mLate?.isLatePunch === true,
    'Admin monitoring shows late punch Murugan as Absent with isLatePunch=true'
  );
  assert(mLate?.loginTime === '10:15 AM', `Admin monitoring preserves late punch time (got ${mLate?.loginTime})`);
  assert(
    mLate?.lat === 11.45412 &&
      mLate?.lng === 77.44234 &&
      (mLate?.address || '').includes('Gobi Main Road'),
    'Admin monitoring preserves exact GPS coordinates and address'
  );

  const monitoredAll = getMonitoredAttendance(null, 'today');
  const adminListed = monitoredAll.some(
    (m) => m.employeeId === 'STF-ADMIN-001' || m.employeeName === 'Aravinth Admin'
  );
  assert(!adminListed, 'Admin accounts are excluded from staff Absent attendance roster');

  // Test On-Time punch (09:15 AM) across BM -> Cloud -> Admin
  state.rows = [];
  clearAttendanceCaches();

  await recordLiveGPSAttendanceAsync({
    employeeId: BM_UID,
    employeeName: 'Murugan',
    role: 'branch_manager',
    branchId: BRANCH_ID,
    branchName: BRANCH_NAME,
    gps: gpsPayload as any,
    withinGeofence: true,
    customTime: '09:15 AM',
  });
  await markAttendanceTodayAsync(bmUser, '09:15 AM', {
    lat: 11.45412,
    lng: 77.44234,
    address: 'Gobi Main Road, Gobichettipalayam',
  });

  clearAttendanceCaches();
  await fetchGPSAttendanceFromSupabase(true);
  await fetchAttendanceCheckInsFromSupabase(true);

  const monitoredOnTime = getMonitoredAttendance(BRANCH_ID, 'today').filter(
    (m) => m.employeeId === BM_UID || m.employeeName === 'Murugan'
  );
  assert(monitoredOnTime.length === 1, `on-time Admin monitoring shows Murugan once (got ${monitoredOnTime.length})`);
  assert(
    monitoredOnTime[0]?.status === 'Present' && monitoredOnTime[0]?.isLatePunch === false,
    'on-time 09:15 AM punch shows status=Present and isLatePunch=false'
  );

  // Realtime subscription behavior & safety when .channel is absent
  let realtimeCallbacks = 0;
  const channelsBefore = state.channelsCreated;
  const unsub = subscribeToLiveAttendanceUpdates(() => {
    realtimeCallbacks++;
  });
  state.listeners.forEach((cb) =>
    cb({
      eventType: 'INSERT',
      table: 'documents',
      new: { collection: 'gps_attendance', id: gpsRec.id, data: gpsRec },
      old: {},
    })
  );
  await new Promise((resolve) => setTimeout(resolve, 250));
  assert(
    state.channelsCreated > channelsBefore && state.listeners.length > 0 && realtimeCallbacks >= 1,
    `subscribeToLiveAttendanceUpdates subscribes and invokes callback on realtime change (callbacks=${realtimeCallbacks})`
  );
  unsub();

  const origChannel = (supabase as any).channel;
  let threwWithoutChannel = false;
  try {
    (supabase as any).channel = undefined;
    const noopUnsub = subscribeToLiveAttendanceUpdates(() => {});
    noopUnsub();
  } catch {
    threwWithoutChannel = true;
  } finally {
    (supabase as any).channel = origChannel;
  }
  assert(!threwWithoutChannel, 'subscribeToLiveAttendanceUpdates is safe when supabase.channel is absent');
}

async function runGroup4CheckoutSync() {
  console.log('\n--- Group 4: GPS checkout updates punchOutTime & syncs to Admin Monitoring ---');

  const today = getTodayStr();
  const checkedOut = await recordLiveGPSCheckoutAsync({
    employeeId: BM_UID,
    employeeName: 'Murugan',
    date: today,
    gps: {
      lat: 11.45455,
      lng: 77.44299,
      address: 'Gobi Main Road Exit',
      accuracy: 6,
      timestamp: new Date().toISOString(),
    } as any,
  });

  assert(Boolean(checkedOut?.punchOutTime), 'recordLiveGPSCheckoutAsync sets punchOutTime');

  // Clear Admin caches and re-fetch from Supabase
  clearAttendanceCaches();
  await fetchGPSAttendanceFromSupabase(true);
  await fetchAttendanceCheckInsFromSupabase(true);

  const monitoredAfterCheckout = getMonitoredAttendance(BRANCH_ID, 'today').filter(
    (m) => m.employeeId === BM_UID || m.employeeName === 'Murugan'
  );
  assert(
    monitoredAfterCheckout.length === 1 &&
      Boolean(monitoredAfterCheckout[0]?.logoutTime) &&
      monitoredAfterCheckout[0]?.logoutTime !== 'In Progress',
    `Admin monitoring reflects updated logoutTime after cloud re-fetch (got ${monitoredAfterCheckout[0]?.logoutTime})`
  );
}

async function main() {
  console.log('\n=== Attendance Realtime Sync & Late-as-Absent Rules Tests ===');
  await runGroup1CutoffRules();
  await runGroup2And3BMToAdminSyncAndGate();
  await runGroup4CheckoutSync();

  console.log(`\n=== ${passed} passed, ${failed} failed ===`);
  process.exit(failed ? 1 : 0);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
