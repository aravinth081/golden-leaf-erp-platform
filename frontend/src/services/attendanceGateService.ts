// ──────────────────────────────────────────────────
// Golden Leaf Finance — Attendance Gate & Check-In Service
// Enforces mandatory daily attendance check-in for non-admin roles
// with re-callable cloud sync and Late-as-Absent policy support.
// ──────────────────────────────────────────────────

import { isAdminOrSuperAdminRole, type AuthUser } from '../types';
import { supabase, isSupabaseConfigured } from '../lib/supabase';
import { resolveAttendanceStatusForPunch } from '../utils/attendanceRules';
import { getActiveLeaveForDate } from './leaveService';
import {
  assertActiveEmployeeForOperation,
  checkUserAccessEligibility,
} from './employeeOffboardingSecurityService';

export interface AttendanceCheckInRecord {
  user_id: string;
  userName: string;
  role: string;
  date: string; // YYYY-MM-DD
  check_in_time: string; // e.g. "09:05 AM"
  timestamp: number;
  status: 'present' | 'absent';
  isLatePunch?: boolean;
  branchId?: string;
  branchName?: string;
  lat?: number;
  lng?: number;
  address?: string;
}

const STORAGE_KEY = 'glf_attendance_records';
const EMPLOYEES_STORAGE_KEY = 'golden_leaf_attendance';

export const getTodayDateString = (): string => {
  const d = new Date();
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
};

export const getNowTimeString = (): string => {
  return new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', hour12: true });
};

function readLocalCheckIns(): AttendanceCheckInRecord[] {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    const parsed = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? parsed : [];
  } catch (err) {
    console.error('Failed to parse attendance records:', err);
    return [];
  }
}

function writeLocalCheckIns(records: AttendanceCheckInRecord[]): boolean {
  try {
    const nextSerialized = JSON.stringify(records);
    const prevSerialized = localStorage.getItem(STORAGE_KEY);
    if (prevSerialized !== nextSerialized) {
      localStorage.setItem(STORAGE_KEY, nextSerialized);
      return true;
    }
    return false;
  } catch (err) {
    console.error('Failed to persist attendance check-ins:', err);
    return false;
  }
}

function waitUpTo(promise: Promise<unknown>, ms: number): Promise<void> {
  return new Promise((resolve) => {
    let settled = false;
    const finish = () => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      resolve();
    };
    const timer = setTimeout(finish, ms);
    promise.then(finish, finish);
  });
}

let lastGateSyncAt = 0;
let inFlightGateFetch: Promise<AttendanceCheckInRecord[]> | null = null;

/**
 * Fetches check-in records from Supabase read-only, merges cleanly by `${user_id}_${date}`,
 * and dispatches `glf-attendance-synced` if anything changed.
 */
export async function fetchAttendanceCheckInsFromSupabase(
  force: boolean = false
): Promise<AttendanceCheckInRecord[]> {
  const localRecords = readLocalCheckIns();
  if (!isSupabaseConfigured() || !supabase) {
    return localRecords;
  }

  const nowMs = Date.now();
  if (!force && inFlightGateFetch) {
    return inFlightGateFetch;
  }
  if (!force && nowMs - lastGateSyncAt < 2000) {
    return localRecords;
  }

  const fetchPromise = (async (): Promise<AttendanceCheckInRecord[]> => {
    try {
      const { data: rows, error } = await supabase!
        .from('documents')
        .select('data')
        .eq('collection', 'attendance_checkins')
        .eq('is_deleted', false);

      lastGateSyncAt = Date.now();

      if (error || !Array.isArray(rows)) {
        return readLocalCheckIns();
      }

      const byKey = new Map<string, AttendanceCheckInRecord>();
      for (const rec of readLocalCheckIns()) {
        if (!rec?.user_id || !rec?.date) continue;
        byKey.set(`${rec.user_id}_${rec.date}`, rec);
      }

      for (const row of rows) {
        const cloudRec = row?.data as AttendanceCheckInRecord | undefined;
        if (!cloudRec || !cloudRec.user_id || !cloudRec.date) continue;
        const key = `${cloudRec.user_id}_${cloudRec.date}`;
        const existing = byKey.get(key);
        if (!existing || (cloudRec.timestamp || 0) >= (existing.timestamp || 0)) {
          byKey.set(key, cloudRec);
        }
      }

      const merged = Array.from(byKey.values()).sort(
        (a, b) => (b.timestamp || 0) - (a.timestamp || 0)
      );

      const changed = writeLocalCheckIns(merged);
      if (changed && typeof window !== 'undefined') {
        window.dispatchEvent(new CustomEvent('glf-attendance-synced'));
      }
      return merged;
    } catch (e) {
      console.warn('[Supabase] Attendance cloud sync warning:', e);
      return readLocalCheckIns();
    }
  })();

  fetchPromise.finally(() => {
    if (inFlightGateFetch === fetchPromise) {
      inFlightGateFetch = null;
    }
  });

  if (!force) {
    inFlightGateFetch = fetchPromise;
  }

  return fetchPromise;
}

/**
 * Retrieve all check-in attendance records from storage & refresh from Supabase when stale.
 */
export const getAttendanceRecords = (): AttendanceCheckInRecord[] => {
  if (
    isSupabaseConfigured() &&
    supabase &&
    !inFlightGateFetch &&
    Date.now() - lastGateSyncAt > 5000
  ) {
    void fetchAttendanceCheckInsFromSupabase(false);
  }
  return readLocalCheckIns();
};

/**
 * Checks if the given user has marked attendance / checked in for today
 * (includes both on-time Present and late-punch Absent check-ins so users aren't trapped).
 * Admin, Area Manager, and Auditor roles remain exempt.
 */
export const isAttendanceMarkedToday = (user?: AuthUser | null): boolean => {
  if (!user) return false;
  if (!checkUserAccessEligibility(user).allowed) {
    return false;
  }

  const role = user.customClaims?.role;
  if (isAdminOrSuperAdminRole(role) || role === 'area_manager' || role === 'auditor') {
    return true;
  }

  const todayStr = getTodayDateString();
  const userDisplayName = user.displayName || '';

  // 1. Check in dedicated attendance check-in records
  const records = getAttendanceRecords();
  const hasDedicatedRecord = records.some(
    (r) =>
      r.date === todayStr &&
      (r.user_id === user.uid ||
        (userDisplayName && r.userName?.toLowerCase() === userDisplayName.toLowerCase())) &&
      (r.status === 'present' || Boolean(r.isLatePunch) || Boolean(r.check_in_time))
  );
  if (hasDedicatedRecord) return true;

  // 2. Check in golden_leaf_attendance employee profiles
  try {
    const rawEmps = localStorage.getItem(EMPLOYEES_STORAGE_KEY);
    if (rawEmps) {
      const emps = JSON.parse(rawEmps);
      const matchedEmp = emps.find(
        (e: any) =>
          e.id === user.uid ||
          (userDisplayName && e.name?.toLowerCase() === userDisplayName.toLowerCase())
      );
      if (matchedEmp?.records?.[todayStr]?.checkIn) {
        return true;
      }
    }
  } catch (err) {
    console.error('Failed to read employee attendance:', err);
  }

  return false;
};

/**
 * Get today's check-in details for the user if available.
 */
export const getTodayCheckInRecord = (user?: AuthUser | null): AttendanceCheckInRecord | null => {
  if (!user) return null;
  const todayStr = getTodayDateString();
  const records = getAttendanceRecords();
  const userDisplayName = user.displayName || '';
  const record = records.find(
    (r) =>
      (r.user_id === user.uid ||
        (userDisplayName && r.userName?.toLowerCase() === userDisplayName.toLowerCase())) &&
      r.date === todayStr
  );
  return record || null;
};

function buildAndPersistCheckIn(
  user: AuthUser,
  customTime?: string,
  gps?: { lat?: number; lng?: number; address?: string }
): { record: AttendanceCheckInRecord; syncPromise: Promise<void> } {
  assertActiveEmployeeForOperation(user, 'Attendance Check-In');
  if (isAdminOrSuperAdminRole(user.customClaims?.role)) {
    throw new Error(
      'Administrative Exemption: Admin and Super Admin accounts are exempt from personal attendance check-in.'
    );
  }
  const todayStr = getTodayDateString();
  const activeLeave = getActiveLeaveForDate(todayStr, user);
  if (activeLeave) {
    throw new Error(
      `Attendance Blocked: You have an active Leave (${activeLeave.leaveType}) on ${todayStr}. Attendance cannot be marked on a leave day.`
    );
  }
  const timeStr = customTime || getNowTimeString();
  const nowIso = new Date().toISOString();

  const evalRes = resolveAttendanceStatusForPunch({
    punchTimeISO: nowIso,
    customTimeStr: timeStr,
    withinGeofence: true,
  });

  const recordStatus: 'present' | 'absent' = evalRes.isLatePunch ? 'absent' : 'present';

  const record: AttendanceCheckInRecord = {
    user_id: user.uid,
    userName: user.displayName || user.email || 'User',
    role: user.customClaims?.role || 'collection_agent',
    date: todayStr,
    check_in_time: timeStr,
    timestamp: Date.now(),
    status: recordStatus,
    isLatePunch: evalRes.isLatePunch,
    branchId: user.customClaims?.branchId,
    branchName: user.customClaims?.branchName,
    lat: gps?.lat,
    lng: gps?.lng,
    address: gps?.address,
  };

  // 1. Save to dedicated check-in table
  const existing = readLocalCheckIns().filter(
    (r) => !(r.user_id === user.uid && r.date === todayStr)
  );
  writeLocalCheckIns([record, ...existing]);

  // 2. Sync to golden_leaf_attendance employee table
  try {
    const rawEmps = localStorage.getItem(EMPLOYEES_STORAGE_KEY);
    if (rawEmps) {
      const emps = JSON.parse(rawEmps);
      const dayNum = new Date().getDate();
      const userDisplayName = user.displayName || '';
      const updatedEmps = emps.map((emp: any) => {
        const matches =
          emp.id === user.uid ||
          (userDisplayName && emp.name?.toLowerCase() === userDisplayName.toLowerCase());

        if (matches) {
          const currentRec = emp.records?.[todayStr] || {};
          return {
            ...emp,
            records: {
              ...emp.records,
              [todayStr]: {
                dateStr: todayStr,
                dayNumber: dayNum,
                status: recordStatus,
                checkIn: currentRec.checkIn || timeStr,
                checkOut: currentRec.checkOut,
                workingHours: currentRec.checkOut ? 'Completed' : 'In Progress',
                notes:
                  currentRec.notes ||
                  (evalRes.isLatePunch ? 'Late Punch (Marked Absent)' : 'Daily Morning Check-In'),
              },
            },
          };
        }
        return emp;
      });
      localStorage.setItem(EMPLOYEES_STORAGE_KEY, JSON.stringify(updatedEmps));
    }
  } catch (err) {
    console.error('Failed to sync employee record:', err);
  }

  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent('glf-attendance-checked-in', { detail: record }));
  }

  const syncPromise =
    isSupabaseConfigured() && supabase
      ? Promise.resolve(
          supabase
            .from('documents')
            .upsert({
              collection: 'attendance_checkins',
              id: `att_${record.user_id}_${record.date}`,
              data: record,
              is_deleted: false,
              created_at: nowIso,
              updated_at: nowIso,
            })
            .then(
              ({ error }) => {
                if (error) {
                  console.warn('[Supabase] Attendance check-in save error:', error.message);
                }
              },
              (err: unknown) => {
                console.warn('[Supabase] Attendance check-in network error:', err);
              }
            )
        )
      : Promise.resolve();

  return { record, syncPromise };
}

/**
 * Mark Attendance / Check In for today synchronously.
 */
export const markAttendanceToday = (
  user: AuthUser,
  customTime?: string,
  gps?: { lat?: number; lng?: number; address?: string }
): AttendanceCheckInRecord => {
  return buildAndPersistCheckIn(user, customTime, gps).record;
};

/**
 * Async check-in helper awaiting bounded cloud persistence before redirect.
 */
export async function markAttendanceTodayAsync(
  user: AuthUser,
  customTime?: string,
  gps?: { lat?: number; lng?: number; address?: string }
): Promise<AttendanceCheckInRecord> {
  const { record, syncPromise } = buildAndPersistCheckIn(user, customTime, gps);
  await waitUpTo(syncPromise, 1500);
  return record;
}

/**
 * Service/API layer middleware check.
 * Throws an error if a non-admin user attempts an operation without marking attendance.
 */
export const assertAttendanceMarked = (user?: AuthUser | null, operationName?: string): void => {
  if (!user) {
    throw new Error('Unauthorized: Authentication required.');
  }
  const role = user.customClaims?.role;
  if (isAdminOrSuperAdminRole(role) || role === 'area_manager' || role === 'auditor') {
    return;
  }
  if (!isAttendanceMarkedToday(user)) {
    throw new Error(
      `Attendance Required: You must mark attendance / check-in before performing "${operationName || 'this action'}".`
    );
  }
};
