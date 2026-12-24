// ──────────────────────────────────────────────────
// Golden Leaf Finance — GPS Attendance Service
// Live GPS Attendance, Late-as-Absent Policy, Instant Cloud & Realtime Sync
// ──────────────────────────────────────────────────

import { getStoredBranches, saveStoredBranches } from './branchService';
import { supabase, isSupabaseConfigured } from '../lib/supabase';
import { uploadImage } from './cloudinary';
import { resolveAttendanceStatusForPunch } from '../utils/attendanceRules';
import { isAdminOrSuperAdminRole } from '../types/auth.types';

const GPS_ATTENDANCE_KEY = 'glf_gps_attendance_records';
const GATE_STORAGE_KEY = 'glf_attendance_records';

export interface GPSLocation {
  lat: number;
  lng: number;
  address: string;
  accuracy: number;
}

export interface GPSAttendanceRecord {
  id: string;
  employeeId: string;
  employeeName: string;
  role: string;
  branchId: string;
  branchName: string;
  date: string; // YYYY-MM-DD

  // Punch In
  punchInTime: string; // ISO timestamp
  customTime?: string;
  punchInGPS: GPSLocation;
  punchInSelfie: string; // base64 data URL
  punchInWithinGeofence: boolean;

  // Punch Out (filled later)
  punchOutTime?: string;
  punchOutGPS?: GPSLocation;
  punchOutSelfie?: string;
  punchOutWithinGeofence?: boolean;

  // Calculated
  totalHoursWorked?: string; // "8h 30m"
  totalMinutes?: number;
  status: 'present' | 'late' | 'absent' | 'outside_location' | 'half_day';
  isLatePunch?: boolean;
  lateReason?: string;
  updatedAt?: string;
}

// ── Helpers ──

export const getTodayStr = (): string => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};

export const getNowISO = (): string => new Date().toISOString();

export const formatTime = (iso: string): string => {
  try {
    return new Date(iso).toLocaleTimeString('en-IN', {
      hour: '2-digit',
      minute: '2-digit',
      hour12: true,
    });
  } catch {
    return iso;
  }
};

export const formatHoursWorked = (minutes: number): string => {
  const h = Math.floor(minutes / 60);
  const m = Math.round(minutes % 60);
  return `${h}h ${m}m`;
};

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

/**
 * Haversine formula to calculate distance between two GPS coordinates.
 * Returns distance in meters.
 */
export const calculateDistance = (
  lat1: number,
  lon1: number,
  lat2: number,
  lon2: number
): number => {
  const R = 6371000;
  const dLat = (lat2 - lat1) * (Math.PI / 180);
  const dLon = (lon2 - lon1) * (Math.PI / 180);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(lat1 * (Math.PI / 180)) *
      Math.cos(lat2 * (Math.PI / 180)) *
      Math.sin(dLon / 2) ** 2;
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return R * c;
};

/**
 * Check if a location is within the branch geofence.
 */
export const isWithinGeofence = (
  empLat: number,
  empLng: number,
  branchLat: number,
  branchLng: number,
  radiusMeters: number = 200
): boolean => {
  const distance = calculateDistance(empLat, empLng, branchLat, branchLng);
  return distance <= radiusMeters;
};

// ── Local Storage & Read/Write Cloud Sync Helpers ──

function readLocalGPSRecords(): GPSAttendanceRecord[] {
  try {
    const raw = localStorage.getItem(GPS_ATTENDANCE_KEY);
    const parsed = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function writeLocalGPSRecords(records: GPSAttendanceRecord[]): boolean {
  try {
    const nextSerialized = JSON.stringify(records);
    const prevSerialized = localStorage.getItem(GPS_ATTENDANCE_KEY);
    if (prevSerialized !== nextSerialized) {
      localStorage.setItem(GPS_ATTENDANCE_KEY, nextSerialized);
      return true;
    }
    return false;
  } catch {
    return false;
  }
}

function getRecordTimestamp(rec: Partial<GPSAttendanceRecord>): number {
  const raw = rec.updatedAt || rec.punchOutTime || rec.punchInTime;
  if (!raw) return 0;
  const ms = Date.parse(raw);
  return Number.isNaN(ms) ? 0 : ms;
}

function mergeGPSRecordPair(
  a: GPSAttendanceRecord,
  b: GPSAttendanceRecord
): GPSAttendanceRecord {
  const newer = getRecordTimestamp(b) >= getRecordTimestamp(a) ? b : a;
  const older = newer === b ? a : b;
  const punchOutTime = b.punchOutTime || a.punchOutTime;
  return {
    ...older,
    ...newer,
    punchOutTime,
    punchOutGPS: b.punchOutGPS || a.punchOutGPS,
    punchOutSelfie: b.punchOutSelfie || a.punchOutSelfie,
    totalHoursWorked: newer.totalHoursWorked || older.totalHoursWorked,
    totalMinutes: newer.totalMinutes ?? older.totalMinutes,
    isLatePunch: newer.isLatePunch ?? older.isLatePunch,
  };
}

let lastCloudFetchAt = 0;
let inFlightGPSFetch: Promise<GPSAttendanceRecord[]> | null = null;
let realtimeChannelSeq = 0;

/**
 * Fetches all GPS attendance records from Supabase read-only, merges cleanly
 * with localStorage cache, and notifies listeners on changes.
 */
export async function fetchGPSAttendanceFromSupabase(
  force: boolean = false
): Promise<GPSAttendanceRecord[]> {
  const localRecords = readLocalGPSRecords();
  if (!isSupabaseConfigured() || !supabase) {
    return localRecords;
  }

  const nowMs = Date.now();
  if (!force && inFlightGPSFetch) {
    return inFlightGPSFetch;
  }
  if (!force && nowMs - lastCloudFetchAt < 2000) {
    return localRecords;
  }

  const fetchPromise = (async (): Promise<GPSAttendanceRecord[]> => {
    try {
      const { data: rows, error } = await supabase!
        .from('documents')
        .select('data')
        .eq('collection', 'gps_attendance')
        .eq('is_deleted', false);

      lastCloudFetchAt = Date.now();

      if (error || !Array.isArray(rows)) {
        return readLocalGPSRecords();
      }

      const byId = new Map<string, GPSAttendanceRecord>();
      for (const rec of readLocalGPSRecords()) {
        if (rec?.id) byId.set(rec.id, rec);
      }

      for (const row of rows) {
        const cloudRec = row?.data as GPSAttendanceRecord | undefined;
        if (!cloudRec || !cloudRec.id) continue;
        const existing = byId.get(cloudRec.id);
        byId.set(
          cloudRec.id,
          existing ? mergeGPSRecordPair(existing, cloudRec) : cloudRec
        );
      }

      const merged = Array.from(byId.values()).sort(
        (x, y) => getRecordTimestamp(y) - getRecordTimestamp(x)
      );

      const changed = writeLocalGPSRecords(merged);
      if (changed && typeof window !== 'undefined') {
        window.dispatchEvent(new CustomEvent('glf-attendance-updated'));
      }
      return merged;
    } catch (e: unknown) {
      console.warn('[Supabase] Failed to fetch GPS records:', e);
      return readLocalGPSRecords();
    }
  })();

  fetchPromise.finally(() => {
    if (inFlightGPSFetch === fetchPromise) {
      inFlightGPSFetch = null;
    }
  });

  if (!force) {
    inFlightGPSFetch = fetchPromise;
  }

  return fetchPromise;
}

/**
 * Get all GPS attendance records synchronously from localStorage and refresh
 * in the background from Supabase if stale (> 5 seconds).
 */
export const getAllGPSRecords = (): GPSAttendanceRecord[] => {
  if (
    isSupabaseConfigured() &&
    supabase &&
    !inFlightGPSFetch &&
    Date.now() - lastCloudFetchAt > 5000
  ) {
    void fetchGPSAttendanceFromSupabase(false);
  }
  return readLocalGPSRecords();
};

/**
 * Single-row cloud upsert so punches never overwrite sibling attendance rows.
 */
async function upsertSingleGPSRecord(record: GPSAttendanceRecord): Promise<void> {
  if (!isSupabaseConfigured() || !supabase) return;
  try {
    const { error } = await supabase.from('documents').upsert({
      collection: 'gps_attendance',
      id: record.id,
      data: record,
      is_deleted: false,
      created_at: record.punchInTime || new Date().toISOString(),
      updated_at: record.updatedAt || new Date().toISOString(),
    });
    if (error) {
      console.warn('[Supabase] GPS attendance single upsert error:', error);
    }
  } catch (e: unknown) {
    console.warn('[Supabase] GPS attendance single upsert failed:', e);
  }
}

/**
 * Subscribes to Supabase Realtime postgres_changes on both `gps_attendance` and
 * `attendance_checkins` documents so Admin Monitoring updates within sub-seconds.
 */
export function subscribeToLiveAttendanceUpdates(onUpdate: () => void): () => void {
  if (
    !isSupabaseConfigured() ||
    !supabase ||
    typeof (supabase as any).channel !== 'function'
  ) {
    return () => {};
  }

  const channelName = `gps:attendance:${Date.now()}:${++realtimeChannelSeq}:${Math.random().toString(36).slice(2, 7)}`;

  try {
    const channel = supabase.channel(channelName);

    channel
      .on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: 'documents',
          filter: 'collection=eq.gps_attendance',
        },
        (payload: any) => {
          const incoming = payload?.new?.data as GPSAttendanceRecord | undefined;
          if (!incoming || !incoming.id) return;
          const current = readLocalGPSRecords();
          const idx = current.findIndex((r) => r.id === incoming.id);
          if (idx >= 0) {
            current[idx] = mergeGPSRecordPair(current[idx], incoming);
          } else {
            current.unshift(incoming);
          }
          writeLocalGPSRecords(current);
          if (typeof window !== 'undefined') {
            window.dispatchEvent(new CustomEvent('glf-attendance-updated', { detail: incoming }));
          }
          onUpdate();
        }
      )
      .on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: 'documents',
          filter: 'collection=eq.attendance_checkins',
        },
        (payload: any) => {
          const incoming = payload?.new?.data;
          if (!incoming || !incoming.user_id) return;
          try {
            const raw = localStorage.getItem(GATE_STORAGE_KEY);
            const list = raw ? JSON.parse(raw) : [];
            const filtered = Array.isArray(list)
              ? list.filter(
                  (r: any) => !(r.user_id === incoming.user_id && r.date === incoming.date)
                )
              : [];
            localStorage.setItem(GATE_STORAGE_KEY, JSON.stringify([incoming, ...filtered]));
          } catch {
            // ignore cache error
          }
          if (typeof window !== 'undefined') {
            window.dispatchEvent(new CustomEvent('glf-attendance-synced', { detail: incoming }));
          }
          onUpdate();
        }
      )
      .subscribe();

    return () => {
      try {
        void supabase?.removeChannel(channel);
      } catch {
        // ignore cleanup errors
      }
    };
  } catch (err) {
    console.warn('[Supabase] Attendance realtime subscribe warning:', err);
    return () => {};
  }
}

/**
 * Get today's GPS attendance record for an employee.
 */
export const getTodayGPSRecord = (employeeId: string): GPSAttendanceRecord | null => {
  const today = getTodayStr();
  const records = getAllGPSRecords();
  return records.find((r) => r.employeeId === employeeId && r.date === today) || null;
};

/**
 * Check if employee has punched in today.
 */
export const hasPunchedInToday = (employeeId: string): boolean => {
  return getTodayGPSRecord(employeeId) !== null;
};

/**
 * Check if employee has punched out today.
 */
export const hasPunchedOutToday = (employeeId: string): boolean => {
  const record = getTodayGPSRecord(employeeId);
  return record !== null && !!record.punchOutTime;
};

/**
 * Determine attendance status based on punch-in time (after 9:30 AM -> absent)
 * and geofence compliance.
 */
const determineStatus = (
  punchInTime: string,
  withinGeofence: boolean,
  customTime?: string
): GPSAttendanceRecord['status'] => {
  return resolveAttendanceStatusForPunch({
    punchTimeISO: punchInTime,
    customTimeStr: customTime,
    withinGeofence,
  }).gpsStatus;
};

/**
 * Punch In — create a new attendance record for today.
 */
export const gpsPunchIn = (data: {
  employeeId: string;
  employeeName: string;
  role: string;
  branchId: string;
  branchName: string;
  gps: GPSLocation;
  selfie: string;
  withinGeofence: boolean;
}): GPSAttendanceRecord => {
  if (isAdminOrSuperAdminRole(data.role)) {
    throw new Error('Administrative Exemption: Admin and Super Admin accounts do not require personal attendance punch-in.');
  }

  const today = getTodayStr();
  const now = getNowISO();

  if (hasPunchedInToday(data.employeeId)) {
    throw new Error('Already punched in today.');
  }

  const evalRes = resolveAttendanceStatusForPunch({
    punchTimeISO: now,
    withinGeofence: data.withinGeofence,
  });

  const record: GPSAttendanceRecord = {
    id: `GATT-${data.employeeId}-${today}`,
    employeeId: data.employeeId,
    employeeName: data.employeeName,
    role: data.role,
    branchId: data.branchId,
    branchName: data.branchName,
    date: today,
    punchInTime: now,
    punchInGPS: data.gps,
    punchInSelfie: data.selfie,
    punchInWithinGeofence: data.withinGeofence,
    status: evalRes.gpsStatus,
    isLatePunch: evalRes.isLatePunch,
    lateReason: evalRes.isLatePunch ? 'Late Punch (After 9:30 AM)' : undefined,
    updatedAt: now,
  };

  const existing = readLocalGPSRecords();
  writeLocalGPSRecords([record, ...existing]);
  void upsertSingleGPSRecord(record);

  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent('glf-attendance-updated', { detail: record }));
  }

  if (data.selfie && data.selfie.startsWith('data:')) {
    uploadImage(data.selfie, `attendance/${data.employeeId}`)
      .then((res) => {
        if (res?.secure_url) {
          record.punchInSelfie = res.secure_url;
          record.updatedAt = getNowISO();
          const current = readLocalGPSRecords();
          const idx = current.findIndex((r) => r.id === record.id);
          if (idx >= 0) {
            current[idx] = { ...current[idx], punchInSelfie: res.secure_url, updatedAt: record.updatedAt };
            writeLocalGPSRecords(current);
            void upsertSingleGPSRecord(current[idx]);
          }
        }
      })
      .catch((e) => console.warn('[Cloudinary] Attendance selfie upload warning:', e));
  }

  return record;
};

/**
 * Punch Out — update today's record with checkout data.
 */
export const gpsPunchOut = (data: {
  employeeId: string;
  gps: GPSLocation;
  selfie: string;
  withinGeofence: boolean;
}): GPSAttendanceRecord => {
  const today = getTodayStr();
  const now = getNowISO();
  const records = readLocalGPSRecords();

  const idx = records.findIndex((r) => r.employeeId === data.employeeId && r.date === today);
  if (idx === -1) {
    throw new Error('No punch-in record found for today. Cannot punch out.');
  }
  if (records[idx].punchOutTime) {
    throw new Error('Already punched out today.');
  }

  const punchInMs = new Date(records[idx].punchInTime).getTime();
  const punchOutMs = new Date(now).getTime();
  const totalMinutes = Math.max(0, (punchOutMs - punchInMs) / (1000 * 60));

  let status = records[idx].status;
  if (status === 'present' && totalMinutes < 240) {
    status = 'half_day';
  }

  const updated: GPSAttendanceRecord = {
    ...records[idx],
    punchOutTime: now,
    punchOutGPS: data.gps,
    punchOutSelfie: data.selfie,
    punchOutWithinGeofence: data.withinGeofence,
    totalHoursWorked: formatHoursWorked(totalMinutes),
    totalMinutes: Math.round(totalMinutes),
    status,
    updatedAt: now,
  };

  records[idx] = updated;
  writeLocalGPSRecords(records);
  void upsertSingleGPSRecord(updated);

  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent('glf-attendance-updated', { detail: updated }));
  }

  return updated;
};

function syncLiveAttendanceInternal(data: {
  employeeId: string;
  employeeName: string;
  role: string;
  branchId: string;
  branchName: string;
  gps: GPSLocation;
  selfie?: string;
  withinGeofence?: boolean;
  customTime?: string;
  hoursWorked?: string;
  date?: string;
}): { record: GPSAttendanceRecord; syncPromise: Promise<void> } {
  if (isAdminOrSuperAdminRole(data.role)) {
    throw new Error('Administrative Exemption: Admin and Super Admin accounts do not require personal GPS attendance.');
  }
  const today = data.date || getTodayStr();
  const now = getNowISO();
  const records = readLocalGPSRecords();

  const withinGeofence = data.withinGeofence ?? true;
  const evalRes = resolveAttendanceStatusForPunch({
    punchTimeISO: now,
    customTimeStr: data.customTime,
    withinGeofence,
  });
  const computedStatus = determineStatus(now, withinGeofence, data.customTime);

  const existingIdx = records.findIndex(
    (r) =>
      (r.employeeId.toLowerCase() === data.employeeId.toLowerCase() ||
        r.employeeName.trim().toLowerCase() === data.employeeName.trim().toLowerCase()) &&
      r.date === today
  );

  const record: GPSAttendanceRecord = {
    id: existingIdx >= 0 ? records[existingIdx].id : `GATT-${data.employeeId}-${today}`,
    employeeId: data.employeeId,
    employeeName: data.employeeName,
    role: data.role,
    branchId: data.branchId,
    branchName: data.branchName,
    date: today,
    punchInTime: existingIdx >= 0 ? records[existingIdx].punchInTime : now,
    customTime: data.customTime || (existingIdx >= 0 ? records[existingIdx].customTime : undefined),
    punchInGPS: data.gps,
    punchInSelfie: data.selfie || (existingIdx >= 0 ? records[existingIdx].punchInSelfie : ''),
    punchInWithinGeofence: withinGeofence,
    totalHoursWorked:
      data.hoursWorked || (existingIdx >= 0 ? records[existingIdx].totalHoursWorked : '8h 00m'),
    status: computedStatus,
    isLatePunch: evalRes.isLatePunch,
    lateReason: evalRes.isLatePunch ? 'Late Punch (After 9:30 AM)' : undefined,
    updatedAt: now,
  };

  if (existingIdx >= 0) {
    records[existingIdx] = record;
  } else {
    records.unshift(record);
  }

  writeLocalGPSRecords(records);
  const syncPromise = upsertSingleGPSRecord(record);

  // Sync with matching stored branch only (avoid hardcoding BR-01 fallback)
  try {
    const branches = getStoredBranches();
    const targetBranchId = (data.branchId || '').trim().toLowerCase();
    const targetBranchName = (data.branchName || '').trim().toLowerCase();
    let branchUpdated = false;

    branches.forEach((b) => {
      const bId = b.id.trim().toLowerCase();
      const bCode = b.code.trim().toLowerCase();
      const bName = b.name.trim().toLowerCase();

      const match =
        (targetBranchId && (bId === targetBranchId || bCode === targetBranchId || bName === targetBranchId)) ||
        (targetBranchName &&
          (bName === targetBranchName ||
            bName.includes(targetBranchName) ||
            targetBranchName.includes(bName)));

      if (match) {
        if (!b.attendanceRecords) b.attendanceRecords = [];
        const attIdx = b.attendanceRecords.findIndex(
          (a) =>
            a.employeeId.toLowerCase() === data.employeeId.toLowerCase() ||
            a.employeeName.trim().toLowerCase() === data.employeeName.trim().toLowerCase()
        );
        const attEntry: any = {
          id: `ATT-${data.employeeId}-${today}`,
          employeeId: data.employeeId,
          employeeName: data.employeeName,
          role:
            data.role === 'collection_agent'
              ? 'Customer Relationship Officer (CRO)'
              : data.role,
          loginTime: data.customTime || formatTime(record.punchInTime),
          logoutTime: '05:00 PM',
          gpsLocation: {
            lat: data.gps.lat,
            lng: data.gps.lng,
            address: data.gps.address,
            withinGeofence,
          },
          selfieVerified: true,
          status: evalRes.displayStatus,
        };
        if (attIdx >= 0) {
          b.attendanceRecords[attIdx] = attEntry;
        } else {
          b.attendanceRecords.unshift(attEntry);
        }
        branchUpdated = true;
      }
    });

    if (branchUpdated) {
      saveStoredBranches(branches);
    }
  } catch (err) {
    console.error('Failed syncing to stored branches:', err);
  }

  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent('glf-attendance-updated', { detail: record }));
  }

  return { record, syncPromise };
}

/**
 * Record or update live GPS attendance synchronously (fires cloud sync in background).
 */
export const recordLiveGPSAttendance = (data: {
  employeeId: string;
  employeeName: string;
  role: string;
  branchId: string;
  branchName: string;
  gps: GPSLocation;
  selfie?: string;
  withinGeofence?: boolean;
  customTime?: string;
  hoursWorked?: string;
  date?: string;
}): GPSAttendanceRecord => {
  return syncLiveAttendanceInternal(data).record;
};

/**
 * Async variant that waits up to 1500ms for Supabase persistence to settle before redirecting
 * so Admin Monitoring immediately reflects the punch across browsers/devices.
 */
export async function recordLiveGPSAttendanceAsync(data: {
  employeeId: string;
  employeeName: string;
  role: string;
  branchId: string;
  branchName: string;
  gps: GPSLocation;
  selfie?: string;
  withinGeofence?: boolean;
  customTime?: string;
  hoursWorked?: string;
  date?: string;
}): Promise<GPSAttendanceRecord> {
  const { record, syncPromise } = syncLiveAttendanceInternal(data);
  await waitUpTo(syncPromise, 1500);
  return record;
}

/**
 * Records checkout time + optional live GPS location and syncs to Supabase immediately.
 */
export async function recordLiveGPSCheckoutAsync(data: {
  employeeId: string;
  employeeName: string;
  date?: string;
  gps?: GPSLocation;
}): Promise<GPSAttendanceRecord | null> {
  const today = data.date || getTodayStr();
  const now = getNowISO();
  const records = readLocalGPSRecords();

  const idx = records.findIndex(
    (r) =>
      r.date === today &&
      (r.employeeId.toLowerCase() === data.employeeId.toLowerCase() ||
        r.employeeName.trim().toLowerCase() === data.employeeName.trim().toLowerCase())
  );

  if (idx === -1) return null;

  const existing = records[idx];
  const punchInMs = new Date(existing.punchInTime).getTime();
  const punchOutMs = new Date(now).getTime();
  const totalMinutes = !Number.isNaN(punchInMs)
    ? Math.max(0, (punchOutMs - punchInMs) / (1000 * 60))
    : 480;

  const updated: GPSAttendanceRecord = {
    ...existing,
    punchOutTime: now,
    punchOutGPS: data.gps || existing.punchOutGPS,
    punchOutWithinGeofence: true,
    totalHoursWorked: formatHoursWorked(totalMinutes),
    totalMinutes: Math.round(totalMinutes),
    updatedAt: now,
  };

  records[idx] = updated;
  writeLocalGPSRecords(records);

  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent('glf-attendance-updated', { detail: updated }));
  }

  await waitUpTo(upsertSingleGPSRecord(updated), 1500);
  return updated;
}

/**
 * Get records for a specific employee (history).
 */
export const getEmployeeRecords = (employeeId: string): GPSAttendanceRecord[] => {
  return getAllGPSRecords().filter((r) => r.employeeId === employeeId);
};

/**
 * Get records with filters (for admin report).
 */
export const getFilteredRecords = (filters?: {
  employeeId?: string;
  branchId?: string;
  date?: string;
  dateFrom?: string;
  dateTo?: string;
  status?: string;
  search?: string;
}): GPSAttendanceRecord[] => {
  let records = getAllGPSRecords();

  if (filters?.employeeId) {
    records = records.filter((r) => r.employeeId === filters.employeeId);
  }
  if (filters?.branchId && filters.branchId !== 'all') {
    records = records.filter((r) => r.branchId === filters.branchId);
  }
  if (filters?.date) {
    records = records.filter((r) => r.date === filters.date);
  }
  if (filters?.dateFrom) {
    records = records.filter((r) => r.date >= filters.dateFrom!);
  }
  if (filters?.dateTo) {
    records = records.filter((r) => r.date <= filters.dateTo!);
  }
  if (filters?.status && filters.status !== 'all') {
    records = records.filter((r) => r.status === filters.status);
  }
  if (filters?.search) {
    const q = filters.search.toLowerCase();
    records = records.filter(
      (r) =>
        r.employeeName.toLowerCase().includes(q) ||
        r.employeeId.toLowerCase().includes(q) ||
        r.branchName.toLowerCase().includes(q)
    );
  }

  return records;
};

/**
 * Seed demo records (Neutralized - 100% Real Attendance only).
 */
export const seedDemoGPSRecords = (): void => {
  // Mock data completely disabled - production real attendance only
};
