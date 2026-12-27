// ──────────────────────────────────────────────────
// Golden Leaf Finance — Enterprise HR Employee Attendance Service
// Real-Time Database & Supabase Realtime Engine
// Zero Mock Data • Timezone-Aware (Asia/Kolkata) • Multi-Session & Overnight Shifts
// Payroll, Leave, Shift, Correction, Overtime, Notification & Audit Integration
// ──────────────────────────────────────────────────

import type { RealtimeChannel } from '@supabase/supabase-js';
import { supabase, isSupabaseConfigured } from '../lib/supabase';
import { type AuthUser, type UserRole } from '../types/auth.types';
import type {
  AttendanceBreakInterval,
  AttendanceConnectionState,
  AttendanceCorrectionRequest,
  AttendanceDeviceSnapshot,
  AttendanceLocationSnapshot,
  AttendancePolicyConfig,
  AttendancePrimaryStatus,
  AttendanceSecondaryTag,
  AttendanceSourceType,
  AttendanceWorkMode,
  AttendanceWorkSession,
  BulkImportValidationRow,
  CorrectionRequestType,
  HolidayEntry,
  HRAttendanceAuditEntry,
  HRAttendanceEmployeeSummary,
  HRAttendanceNotification,
  LateEarlyViolation,
  LiveAttendanceKPIs,
  MonthlyAttendancePeriodLock,
  MonthlyDayAbbreviation,
  MonthlyMatrixEmployeeRow,
  OvertimeRecord,
  PayrollAttendanceSummary,
  ShiftAssignment,
  ShiftDefinition,
  StoredHRAttendanceRecord,
  UnifiedAttendanceRow,
  WeekdayCode,
} from '../types/hrAttendance.types';
import { getStoredBranches, type DetailedBranch } from './branchService';
import { matchBranchId } from './creditManagerService';
import {
  getAllGPSRecords,
  fetchGPSAttendanceFromSupabase,
  type GPSAttendanceRecord,
} from './gpsAttendanceService';
import {
  getAttendanceRecords as getGateRecords,
  fetchAttendanceCheckInsFromSupabase,
  type AttendanceCheckInRecord,
} from './attendanceGateService';
import {
  getStoredLeaveRequests,
  type LeaveODRequest,
} from './leaveService';
import {
  canActorViewAdminProfiles,
  collectKnownAdminIds,
  filterVisibleRecordsForActor,
  isAdminEmployeeRecord,
  isProtectedAdminEmployeeId,
} from '../utils/adminVisibility';
import { filterClosingNotificationsForRole } from '../utils/featureFlags';
import {
  assertActiveEmployeeForOperation,
  isRelievedLockActive,
} from './employeeOffboardingSecurityService';

// ── Storage Keys (Synced 1:1 to Supabase `documents` collections) ──
export const HR_ATT_KEYS = {
  SHIFTS: 'glf_hr_att_shifts_v1',
  ASSIGNMENTS: 'glf_hr_att_shift_assignments_v1',
  HOLIDAYS: 'glf_hr_att_holidays_v1',
  POLICIES: 'glf_hr_att_policies_v1',
  RECORDS: 'glf_hr_att_records_v1',
  CORRECTIONS: 'glf_hr_att_corrections_v1',
  OVERTIME: 'glf_hr_att_overtime_v1',
  LATE_EARLY: 'glf_hr_att_late_early_v1',
  PERIOD_LOCKS: 'glf_hr_att_period_locks_v1',
  NOTIFICATIONS: 'glf_hr_att_notifications_v1',
  AUDIT_LOGS: 'glf_hr_att_audit_logs_v1',
} as const;

export const HR_ATTENDANCE_UPDATED_EVENT = 'glf_hr_attendance_updated';

const DEFAULT_TIMEZONE = 'Asia/Kolkata';

const DEFAULT_SHIFT: ShiftDefinition = {
  id: 'SHF-DEFAULT',
  name: 'Standard Office & Branch Shift',
  code: 'STD-0930',
  shiftType: 'REGULAR',
  startTime: '09:30',
  endTime: '18:30',
  isOvernight: false,
  graceMinutes: 15,
  breakMinutes: 45,
  halfDayThresholdMinutes: 240,
  fullDayThresholdMinutes: 480,
  overtimeEligible: true,
  overtimeThresholdMinutes: 30,
  weeklyOffDays: ['SUN'],
  branchId: null,
  department: null,
  isActive: true,
  createdBy: 'SYSTEM',
  updatedAt: '2026-01-01T00:00:00.000Z',
};

const DEFAULT_POLICY: AttendancePolicyConfig = {
  id: 'POLICY-DEFAULT',
  branchId: null,
  timezone: DEFAULT_TIMEZONE,
  cutoffMinutesAfterShiftStart: 60,
  graceMinutes: 15,
  markAbsentAfterCutoff: true,
  allowAutoLateDeduction: false,
  lateDeductionRule: 'Disabled by default — late arrival requires HR approval before any payroll impact',
  halfDayHours: 4,
  fullDayHours: 8,
  overtimeMultiplier: 1.5,
  updatedBy: 'SYSTEM',
  updatedAt: '2026-01-01T00:00:00.000Z',
};

// ── Connection & Realtime State ──
let connectionState: AttendanceConnectionState = 'live';
let lastSyncedAtIso: string | null = null;
let lastSyncError: string | null = null;
let cloudSyncInitialized = false;
let cloudFetchInFlight: Promise<void> | null = null;
let activeRealtimeChannel: RealtimeChannel | null = null;
let realtimeRefCount = 0;
const realtimeListeners = new Set<() => void>();

function getStorage(): Storage | null {
  try {
    if (typeof window !== 'undefined' && window.localStorage) return window.localStorage;
    if (typeof globalThis !== 'undefined' && (globalThis as any).localStorage) {
      return (globalThis as any).localStorage;
    }
  } catch {
    // Restricted storage environment
  }
  return null;
}

function readJson<T>(key: string, fallback: T): T {
  const ls = getStorage();
  if (!ls) return fallback;
  try {
    const raw = ls.getItem(key);
    if (!raw) return fallback;
    const parsed = JSON.parse(raw);
    if (Array.isArray(fallback)) {
      return (Array.isArray(parsed) ? parsed : fallback) as T;
    }
    if (fallback !== null && typeof fallback === 'object') {
      if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
        return fallback;
      }
    }
    return parsed as T;
  } catch {
    return fallback;
  }
}

function writeJson<T>(key: string, value: T): void {
  const ls = getStorage();
  if (!ls) return;
  try {
    ls.setItem(key, JSON.stringify(value));
  } catch {
    // Ignore storage quota error
  }
}

function notifyAttendanceSubscribers(): void {
  if (typeof window !== 'undefined' && typeof window.dispatchEvent === 'function') {
    try {
      window.dispatchEvent(new CustomEvent(HR_ATTENDANCE_UPDATED_EVENT));
    } catch {
      // Ignore non-browser dispatch error
    }
  }
  realtimeListeners.forEach((cb) => {
    try {
      cb();
    } catch {
      // Isolate listener error
    }
  });
}

function setConnectionMeta(state: AttendanceConnectionState, err?: string | null): void {
  connectionState = state;
  if (state === 'live') {
    lastSyncedAtIso = new Date().toISOString();
    lastSyncError = null;
  } else if (err !== undefined) {
    lastSyncError = err;
  }
}

export function getAttendanceConnectionStatus(): {
  status: AttendanceConnectionState;
  lastSyncedAt: string | null;
  lastError: string | null;
} {
  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    return {
      status: 'offline',
      lastSyncedAt: lastSyncedAtIso,
      lastError: 'Browser network is offline',
    };
  }
  return {
    status: connectionState,
    lastSyncedAt: lastSyncedAtIso,
    lastError: lastSyncError,
  };
}

// ── Timezone & Date Helpers (Asia/Kolkata Default) ──

export function getISTTodayDateStr(referenceDate: Date = new Date()): string {
  try {
    return referenceDate.toLocaleDateString('en-CA', { timeZone: DEFAULT_TIMEZONE });
  } catch {
    const y = referenceDate.getFullYear();
    const m = String(referenceDate.getMonth() + 1).padStart(2, '0');
    const d = String(referenceDate.getDate()).padStart(2, '0');
    return `${y}-${m}-${d}`;
  }
}

export function getCurrentMinutesOfDayInTimezone(
  referenceDate: Date = new Date(),
  timezone: string = DEFAULT_TIMEZONE
): number {
  try {
    const timeStr = referenceDate.toLocaleTimeString('en-GB', {
      timeZone: timezone,
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
    });
    const [h, m] = timeStr.split(':').map(Number);
    return (h % 24) * 60 + m;
  } catch {
    return referenceDate.getHours() * 60 + referenceDate.getMinutes();
  }
}

export function getIsoMinutesOfDayInTimezone(
  isoOrDate: string,
  timezone: string = DEFAULT_TIMEZONE
): number | null {
  if (!isoOrDate) return null;
  const hhmmOnly = /^\s*(\d{1,2}):(\d{2})(?::\d{2})?\s*(AM|PM)?\s*$/i.exec(isoOrDate);
  if (hhmmOnly) {
    let h = parseInt(hhmmOnly[1], 10);
    const m = parseInt(hhmmOnly[2], 10);
    const mer = hhmmOnly[3]?.toUpperCase();
    if (mer === 'AM') h = h === 12 ? 0 : h;
    else if (mer === 'PM') h = h === 12 ? 12 : h + 12;
    return h * 60 + m;
  }
  const dt = new Date(isoOrDate);
  if (Number.isNaN(dt.getTime())) return null;
  return getCurrentMinutesOfDayInTimezone(dt, timezone);
}

export function parseHHMMToMinutes(hhmm: string): number {
  const m = /^(\d{1,2}):(\d{2})/.exec(String(hhmm || '').trim());
  if (!m) return 9 * 60 + 30;
  return Math.min(23, Math.max(0, Number(m[1]))) * 60 + Math.min(59, Math.max(0, Number(m[2])));
}

export function getWeekdayCode(dateStr: string): WeekdayCode {
  const dt = new Date(`${dateStr}T12:00:00+05:30`);
  const codes: WeekdayCode[] = ['SUN', 'MON', 'TUE', 'WED', 'THU', 'FRI', 'SAT'];
  return codes[dt.getDay()] || 'MON';
}

export function formatMinutesToDuration(mins: number): string {
  const safe = Math.max(0, Math.round(mins));
  const h = Math.floor(safe / 60);
  const m = safe % 60;
  return `${h}h ${String(m).padStart(2, '0')}m`;
}

export function formatTimeDisplay(iso?: string | null, timezone: string = DEFAULT_TIMEZONE): string {
  if (!iso) return '—';
  const dt = new Date(iso);
  if (Number.isNaN(dt.getTime())) return iso;
  try {
    return dt.toLocaleTimeString('en-IN', {
      timeZone: timezone,
      hour: '2-digit',
      minute: '2-digit',
      hour12: true,
    });
  } catch {
    return dt.toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit', hour12: true });
  }
}

export function getMonthDates(periodYYYYMM: string): string[] {
  const match = /^(\d{4})-(\d{2})$/.exec(periodYYYYMM);
  if (!match) return [];
  const year = Number(match[1]);
  const month = Number(match[2]);
  const days = new Date(year, month, 0).getDate();
  const list: string[] = [];
  for (let d = 1; d <= days; d++) {
    list.push(`${year}-${String(month).padStart(2, '0')}-${String(d).padStart(2, '0')}`);
  }
  return list;
}

// ── Cloud Sync & Realtime Subscriptions ──

async function upsertCloudDoc(collection: string, id: string, data: unknown): Promise<void> {
  if (!isSupabaseConfigured() || !supabase) return;
  try {
    const nowIso = new Date().toISOString();
    const { error } = await supabase.from('documents').upsert({
      collection,
      id,
      data,
      is_deleted: false,
      updated_at: nowIso,
    });
    if (error) {
      setConnectionMeta('reconnecting', error.message);
      appendDeduplicatedNotification({
        dedupeKey: `SYNC_FAIL:${collection}:${getISTTodayDateStr()}`,
        eventType: 'SYNC_FAILURE',
        title: 'Attendance Cloud Sync Warning',
        message: `Temporary delay syncing ${collection}: ${error.message}`,
        targetPath: '/employee-management/attendance-live',
        severity: 'WARNING',
      });
    } else {
      setConnectionMeta('live');
    }
  } catch (err: any) {
    setConnectionMeta('reconnecting', err?.message || 'Cloud sync failure');
  }
}

const COLLECTION_TO_KEY: Array<{ collection: string; key: string; singleMap?: boolean }> = [
  { collection: 'hr_att_shifts', key: HR_ATT_KEYS.SHIFTS },
  { collection: 'hr_att_shift_assignments', key: HR_ATT_KEYS.ASSIGNMENTS },
  { collection: 'hr_att_holidays', key: HR_ATT_KEYS.HOLIDAYS },
  { collection: 'hr_att_policies', key: HR_ATT_KEYS.POLICIES },
  { collection: 'hr_att_records', key: HR_ATT_KEYS.RECORDS, singleMap: true },
  { collection: 'hr_att_corrections', key: HR_ATT_KEYS.CORRECTIONS },
  { collection: 'hr_att_overtime', key: HR_ATT_KEYS.OVERTIME },
  { collection: 'hr_att_late_early', key: HR_ATT_KEYS.LATE_EARLY },
  { collection: 'hr_att_period_locks', key: HR_ATT_KEYS.PERIOD_LOCKS },
  { collection: 'hr_att_notifications', key: HR_ATT_KEYS.NOTIFICATIONS },
  { collection: 'hr_att_audit_logs', key: HR_ATT_KEYS.AUDIT_LOGS },
];

export async function syncHRAttendanceFromCloud(force: boolean = false): Promise<void> {
  if (!isSupabaseConfigured() || !supabase) {
    setConnectionMeta(
      typeof navigator !== 'undefined' && navigator.onLine === false ? 'offline' : 'live'
    );
    return;
  }
  if (!force && cloudFetchInFlight) return cloudFetchInFlight;

  const task = (async () => {
    try {
      await Promise.all([
        fetchGPSAttendanceFromSupabase(force),
        fetchAttendanceCheckInsFromSupabase(force),
      ]);

      const { data: rows, error } = await supabase!
        .from('documents')
        .select('collection, id, data')
        .in(
          'collection',
          COLLECTION_TO_KEY.map((c) => c.collection)
        )
        .eq('is_deleted', false);

      if (error) {
        setConnectionMeta('reconnecting', error.message);
        return;
      }

      if (Array.isArray(rows) && rows.length > 0) {
        const byCollection = new Map<string, Array<{ id: string; data: any }>>();
        for (const r of rows) {
          const list = byCollection.get(r.collection) || [];
          list.push({ id: r.id, data: r.data });
          byCollection.set(r.collection, list);
        }

        for (const cfg of COLLECTION_TO_KEY) {
          const docs = byCollection.get(cfg.collection);
          if (!docs || docs.length === 0) continue;

          if (cfg.singleMap) {
            const current = readJson<Record<string, StoredHRAttendanceRecord>>(cfg.key, {});
            for (const doc of docs) {
              if (doc.data && doc.id) {
                const ex = current[doc.id];
                if (!ex || (doc.data.updatedAt || '') >= (ex.updatedAt || '')) {
                  current[doc.id] = doc.data;
                }
              }
            }
            writeJson(cfg.key, current);
          } else {
            // Merge arrays cleanly by id while preserving newest
            const existing = readJson<any[]>(cfg.key, []);
            const map = new Map<string, any>();
            for (const item of existing) {
              if (item?.id) map.set(String(item.id), item);
              else if (item?.period) map.set(String(item.period), item);
            }
            for (const doc of docs) {
              const val = doc.data;
              if (!val) continue;
              const k = String(val.id || val.period || doc.id);
              map.set(k, val);
            }
            writeJson(cfg.key, Array.from(map.values()));
          }
        }
      }

      setConnectionMeta('live');
      notifyAttendanceSubscribers();
    } catch (err: any) {
      setConnectionMeta('reconnecting', err?.message || 'Unable to sync attendance');
    }
  })();

  cloudFetchInFlight = task.finally(() => {
    cloudFetchInFlight = null;
  });

  return cloudFetchInFlight;
}

function ensureInitialCloudPull(): void {
  if (!cloudSyncInitialized) {
    cloudSyncInitialized = true;
    void syncHRAttendanceFromCloud(false);
  }
}

export function subscribeHRAttendanceRealtime(onUpdate: () => void): () => void {
  realtimeListeners.add(onUpdate);
  realtimeRefCount++;

  ensureInitialCloudPull();

  const onWindowEvent = () => onUpdate();
  const onOnline = () => {
    setConnectionMeta('reconnecting');
    void syncHRAttendanceFromCloud(true);
  };
  const onOffline = () => {
    setConnectionMeta('offline', 'Network offline');
    onUpdate();
  };

  if (typeof window !== 'undefined') {
    window.addEventListener(HR_ATTENDANCE_UPDATED_EVENT, onWindowEvent);
    window.addEventListener('glf-attendance-updated', onWindowEvent);
    window.addEventListener('glf-attendance-synced', onWindowEvent);
    window.addEventListener('glf_leave_updated', onWindowEvent);
    window.addEventListener('storage', onWindowEvent);
    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);
  }

  if (
    !activeRealtimeChannel &&
    isSupabaseConfigured() &&
    supabase &&
    typeof (supabase as any).channel === 'function'
  ) {
    try {
      activeRealtimeChannel = supabase
        .channel(`hr-att-realtime-${Date.now()}`)
        .on(
          'postgres_changes',
          { event: '*', schema: 'public', table: 'documents' },
          (payload: any) => {
            const col = payload?.new?.collection || payload?.old?.collection;
            if (
              col === 'gps_attendance' ||
              col === 'attendance_checkins' ||
              col === 'leave_requests' ||
              String(col || '').startsWith('hr_att_')
            ) {
              setConnectionMeta('live');
              void syncHRAttendanceFromCloud(true);
            }
          }
        )
        .on(
          'postgres_changes',
          { event: '*', schema: 'public', table: 'staff_users' },
          () => {
            setConnectionMeta('live');
            notifyAttendanceSubscribers();
          }
        )
        .subscribe((status: string) => {
          if (status === 'SUBSCRIBED') {
            setConnectionMeta('live');
            onUpdate();
          } else if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT') {
            setConnectionMeta('reconnecting', `Realtime status: ${status}`);
            onUpdate();
          } else if (status === 'CLOSED') {
            setConnectionMeta('offline');
            onUpdate();
          }
        });
    } catch {
      setConnectionMeta('reconnecting');
    }
  }

  return () => {
    realtimeListeners.delete(onUpdate);
    realtimeRefCount = Math.max(0, realtimeRefCount - 1);
    if (typeof window !== 'undefined') {
      window.removeEventListener(HR_ATTENDANCE_UPDATED_EVENT, onWindowEvent);
      window.removeEventListener('glf-attendance-updated', onWindowEvent);
      window.removeEventListener('glf-attendance-synced', onWindowEvent);
      window.removeEventListener('glf_leave_updated', onWindowEvent);
      window.removeEventListener('storage', onWindowEvent);
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
    }
    if (realtimeRefCount === 0 && activeRealtimeChannel && supabase) {
      try {
        void supabase.removeChannel(activeRealtimeChannel);
      } catch {
        // Ignore cleanup errors
      }
      activeRealtimeChannel = null;
    }
  };
}

// ── Employee Directory Loader (Real Employees Only, Strict Admin Hiding) ──

function normalizeEmpToken(v?: string | null): string {
  return String(v || '').trim().toLowerCase();
}

export function getActiveAttendanceEmployees(
  actorRole?: UserRole | string | null,
  options?: { branchId?: string | null; department?: string | null }
): HRAttendanceEmployeeSummary[] {
  const branches = getStoredBranches();
  const branchLookup = new Map<string, DetailedBranch>();
  for (const b of branches) {
    branchLookup.set(normalizeEmpToken(b.id), b);
    if (b.code) branchLookup.set(normalizeEmpToken(b.code), b);
    branchLookup.set(normalizeEmpToken(b.name), b);
  }

  const resolveBranch = (bId?: string | null, bName?: string | null) => {
    const token = normalizeEmpToken(bId) || normalizeEmpToken(bName);
    const match =
      branchLookup.get(token) ||
      branches.find(
        (b) =>
          (bId && matchBranchId(bId, b.id)) ||
          (bName && matchBranchId(bName, b.name))
      );
    return {
      branchId: match?.id || bId || 'BR-01',
      branchName: match?.name || bName || bId || 'Unassigned Branch',
    };
  };

  const candidates: any[] = [];
  for (const key of [
    'glf_staff_profiles_master_v3',
    'glf_pdf_strict_employees_master',
    'glf_employees_cache',
  ]) {
    const list = readJson<any[]>(key, []);
    if (Array.isArray(list)) {
      candidates.push(...list);
    }
  }

  const knownAdminIds = collectKnownAdminIds();
  const visible = filterVisibleRecordsForActor(candidates, actorRole, knownAdminIds);
  const byIdentity = new Map<string, HRAttendanceEmployeeSummary>();

  for (const raw of visible) {
    if (!raw || typeof raw !== 'object') continue;
    const deleted = Boolean(raw.deletedAt || raw.isDeleted);
    const status = String(raw.status || 'active').trim();
    const upperStatus = status.toUpperCase();
    if (
      deleted ||
      upperStatus === 'INACTIVE' ||
      upperStatus === 'SUSPENDED' ||
      upperStatus.includes('RELIEVED')
    ) {
      continue;
    }

    const empId = String(raw.employeeId || raw.id || '').trim();
    const uid = String(raw.id || empId).trim();
    const name = String(raw.fullName || raw.name || '').trim();
    if (!uid || !name) continue;
    if (raw.relievedLocked || isRelievedLockActive({ employeeId: empId, uid })) {
      continue;
    }
    if (
      !canActorViewAdminProfiles(actorRole) &&
      (isProtectedAdminEmployeeId(empId, knownAdminIds) ||
        isProtectedAdminEmployeeId(uid, knownAdminIds) ||
        isAdminEmployeeRecord(raw, knownAdminIds))
    ) {
      continue;
    }

    // Also ensure Admin accounts are never marked for personal attendance in registers
    if (isAdminEmployeeRecord(raw, knownAdminIds)) continue;

    const dedupeKey = normalizeEmpToken(empId || uid);
    const branchInfo = resolveBranch(raw.branchId, raw.branchName);
    const roleStr = String(raw.role || 'STAFF');
    const dept =
      raw.department ||
      raw.costCenter ||
      (roleStr.toUpperCase().includes('CREDIT')
        ? 'Credit'
        : roleStr.toUpperCase().includes('CRO') || roleStr.toUpperCase().includes('COLLECT')
        ? 'Collections'
        : roleStr.toUpperCase().includes('HR')
        ? 'HR'
        : 'Operations');

    const existing = byIdentity.get(dedupeKey);
    byIdentity.set(dedupeKey, {
      id: existing?.id || uid,
      employeeId: empId || uid,
      name: name || existing?.name || 'Employee',
      photoUrl: raw.photoUrl || existing?.photoUrl,
      role: roleStr,
      department: dept,
      designation:
        raw.designation ||
        (roleStr === 'CRO'
          ? 'Customer Relationship Officer'
          : roleStr.replace(/_/g, ' ')),
      branchId: branchInfo.branchId,
      branchName: branchInfo.branchName,
      reportingManager: raw.reportingManager || existing?.reportingManager || 'Branch Manager',
      status: 'active',
    });
  }

  let result = Array.from(byIdentity.values()).sort((a, b) => a.name.localeCompare(b.name));
  if (options?.branchId && options.branchId !== 'all') {
    result = result.filter(
      (e) =>
        matchBranchId(options.branchId!, e.branchId) ||
        matchBranchId(options.branchId!, e.branchName)
    );
  }
  if (options?.department && options.department !== 'all') {
    const depNorm = options.department.trim().toLowerCase();
    result = result.filter((e) => e.department.toLowerCase() === depNorm);
  }
  return result;
}

// ── Shifts, Assignments, Holidays & Policies ──

export function getShifts(): ShiftDefinition[] {
  ensureInitialCloudPull();
  const stored = readJson<ShiftDefinition[]>(HR_ATT_KEYS.SHIFTS, []);
  if (stored.length === 0) return [DEFAULT_SHIFT];
  const hasDefault = stored.some((s) => s.id === DEFAULT_SHIFT.id);
  return hasDefault ? stored : [DEFAULT_SHIFT, ...stored];
}

export function saveShift(
  input: Omit<ShiftDefinition, 'id' | 'updatedAt'> & { id?: string },
  actor: AuthUser
): ShiftDefinition {
  if (!input.name.trim() || !input.code.trim()) {
    throw new Error('Shift name and code are required.');
  }
  const shifts = readJson<ShiftDefinition[]>(HR_ATT_KEYS.SHIFTS, [DEFAULT_SHIFT]);
  const id = input.id || `SHF-${Date.now()}`;
  const existing = shifts.find((s) => s.id === id) || null;

  const shift: ShiftDefinition = {
    ...input,
    id,
    name: input.name.trim(),
    code: input.code.trim().toUpperCase(),
    updatedAt: new Date().toISOString(),
  };

  const next = [shift, ...shifts.filter((s) => s.id !== id)];
  writeJson(HR_ATT_KEYS.SHIFTS, next);
  void upsertCloudDoc('hr_att_shifts', id, shift);

  appendAuditEntry(actor, existing ? 'EDIT_SHIFT' : 'CREATE_SHIFT', id, existing, shift, `Shift ${shift.name} saved`);
  notifyAttendanceSubscribers();
  return shift;
}

export function getShiftAssignments(): ShiftAssignment[] {
  ensureInitialCloudPull();
  return readJson<ShiftAssignment[]>(HR_ATT_KEYS.ASSIGNMENTS, []);
}

export function assignShiftsBulk(
  params: {
    employeeIds: string[];
    shiftId: string;
    effectiveFrom: string;
    effectiveTo?: string | null;
    branchId?: string | null;
    department?: string | null;
  },
  actor: AuthUser
): ShiftAssignment[] {
  if (!params.employeeIds.length || !params.shiftId || !params.effectiveFrom) {
    throw new Error('Select at least one employee, a shift, and an effective date.');
  }
  const shifts = getShifts();
  const shift = shifts.find((s) => s.id === params.shiftId);
  if (!shift) throw new Error('Selected shift does not exist.');

  const all = getShiftAssignments();
  const nowIso = new Date().toISOString();
  const created: ShiftAssignment[] = [];

  for (const empId of params.employeeIds) {
    if (isRelievedLockActive({ employeeId: empId })) {
      throw new Error(`403 Forbidden: Cannot assign shifts to relieved employee (${empId}).`);
    }
    const id = `ASG-${empId}-${params.effectiveFrom}`;
    const assignment: ShiftAssignment = {
      id,
      employeeId: empId,
      shiftId: params.shiftId,
      branchId: params.branchId || null,
      department: params.department || null,
      effectiveFrom: params.effectiveFrom,
      effectiveTo: params.effectiveTo || null,
      assignedBy: actor.displayName || actor.uid,
      updatedAt: nowIso,
    };
    created.push(assignment);
    void upsertCloudDoc('hr_att_shift_assignments', id, assignment);

    appendDeduplicatedNotification({
      dedupeKey: `SHIFT:${empId}:${params.shiftId}:${params.effectiveFrom}`,
      eventType: 'SHIFT_UPDATE',
      employeeId: empId,
      title: `Shift Assigned: ${shift.name}`,
      message: `Effective ${params.effectiveFrom} (${shift.startTime} - ${shift.endTime}).`,
      targetPath: '/employee-management/shifts',
      severity: 'INFO',
    });
  }

  const createdIds = new Set(created.map((c) => c.id));
  const merged = [...created, ...all.filter((a) => !createdIds.has(a.id))];
  writeJson(HR_ATT_KEYS.ASSIGNMENTS, merged);

  appendAuditEntry(
    actor,
    'BULK_SHIFT_ASSIGNMENT',
    params.shiftId,
    null,
    { employeeIds: params.employeeIds, shiftId: params.shiftId, effectiveFrom: params.effectiveFrom },
    `Assigned shift ${shift.name} to ${params.employeeIds.length} employee(s)`
  );

  notifyAttendanceSubscribers();
  return created;
}

export function resolveEffectiveShift(
  employeeId: string,
  dateStr: string,
  branchId?: string,
  department?: string
): ShiftDefinition {
  const shifts = getShifts().filter((s) => s.isActive);
  const assignments = getShiftAssignments()
    .filter(
      (a) =>
        normalizeEmpToken(a.employeeId) === normalizeEmpToken(employeeId) &&
        a.effectiveFrom <= dateStr &&
        (!a.effectiveTo || a.effectiveTo >= dateStr)
    )
    .sort((a, b) => b.effectiveFrom.localeCompare(a.effectiveFrom));

  if (assignments[0]) {
    const found = shifts.find((s) => s.id === assignments[0].shiftId);
    if (found) return found;
  }

  if (branchId && department) {
    const match = shifts.find(
      (s) =>
        s.branchId &&
        matchBranchId(branchId, s.branchId) &&
        s.department?.toLowerCase() === department.toLowerCase()
    );
    if (match) return match;
  }

  if (branchId) {
    const match = shifts.find((s) => s.branchId && matchBranchId(branchId, s.branchId) && !s.department);
    if (match) return match;
  }

  if (department) {
    const match = shifts.find(
      (s) => !s.branchId && s.department?.toLowerCase() === department.toLowerCase()
    );
    if (match) return match;
  }

  return shifts.find((s) => s.id === DEFAULT_SHIFT.id) || DEFAULT_SHIFT;
}

export function getHolidays(): HolidayEntry[] {
  ensureInitialCloudPull();
  return readJson<HolidayEntry[]>(HR_ATT_KEYS.HOLIDAYS, []).sort((a, b) =>
    a.holidayDate.localeCompare(b.holidayDate)
  );
}

export function saveHoliday(
  input: Omit<HolidayEntry, 'id'> & { id?: string },
  actor: AuthUser
): HolidayEntry {
  if (!input.holidayDate || !input.name.trim()) {
    throw new Error('Holiday date and name are required.');
  }
  const existing = getHolidays();
  const id = input.id || `HOL-${input.holidayDate}-${Date.now()}`;
  const item: HolidayEntry = {
    ...input,
    id,
    name: input.name.trim(),
    branchId: input.branchId || null,
  };
  writeJson(HR_ATT_KEYS.HOLIDAYS, [item, ...existing.filter((h) => h.id !== id)]);
  void upsertCloudDoc('hr_att_holidays', id, item);
  appendAuditEntry(actor, 'SAVE_HOLIDAY', id, null, item, `Holiday "${item.name}" configured`);
  notifyAttendanceSubscribers();
  return item;
}

export function deleteHoliday(holidayId: string, actor: AuthUser): void {
  const existing = getHolidays();
  const target = existing.find((h) => h.id === holidayId);
  if (!target) return;
  writeJson(
    HR_ATT_KEYS.HOLIDAYS,
    existing.filter((h) => h.id !== holidayId)
  );
  appendAuditEntry(actor, 'DELETE_HOLIDAY', holidayId, target, null, `Removed holiday "${target.name}"`);
  notifyAttendanceSubscribers();
}

export function getAttendancePolicy(branchId?: string | null): AttendancePolicyConfig {
  ensureInitialCloudPull();
  const list = readJson<AttendancePolicyConfig[]>(HR_ATT_KEYS.POLICIES, []);
  if (branchId) {
    const branchPol = list.find((p) => p.branchId && matchBranchId(branchId, p.branchId));
    if (branchPol) return branchPol;
  }
  return list.find((p) => !p.branchId) || DEFAULT_POLICY;
}

export function saveAttendancePolicy(
  policy: Partial<AttendancePolicyConfig>,
  actor: AuthUser
): AttendancePolicyConfig {
  const list = readJson<AttendancePolicyConfig[]>(HR_ATT_KEYS.POLICIES, []);
  const branchId = policy.branchId || null;
  const id = policy.id || (branchId ? `POLICY-${branchId}` : 'POLICY-DEFAULT');
  const prev = list.find((p) => p.id === id) || DEFAULT_POLICY;
  const next: AttendancePolicyConfig = {
    ...prev,
    ...policy,
    id,
    branchId,
    updatedBy: actor.displayName || actor.uid,
    updatedAt: new Date().toISOString(),
  };
  writeJson(HR_ATT_KEYS.POLICIES, [next, ...list.filter((p) => p.id !== id)]);
  void upsertCloudDoc('hr_att_policies', id, next);
  appendAuditEntry(actor, 'UPDATE_ATTENDANCE_POLICY', id, prev, next, 'Updated attendance policy rules');
  notifyAttendanceSubscribers();
  return next;
}

// ── Notifications & Audit Trail ──

function appendDeduplicatedNotification(
  input: Omit<HRAttendanceNotification, 'id' | 'isRead' | 'createdAt'>
): void {
  const list = readJson<HRAttendanceNotification[]>(HR_ATT_KEYS.NOTIFICATIONS, []);
  if (list.some((n) => n.dedupeKey === input.dedupeKey)) return;
  const item: HRAttendanceNotification = {
    ...input,
    id: `NTF-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    isRead: false,
    createdAt: new Date().toISOString(),
  };
  const updated = [item, ...list].slice(0, 200);
  writeJson(HR_ATT_KEYS.NOTIFICATIONS, updated);
  void upsertCloudDoc('hr_att_notifications', item.id, item);
}

export function getHRAttendanceNotifications(
  actorRole?: UserRole | string | null
): HRAttendanceNotification[] {
  ensureInitialCloudPull();
  const sorted = readJson<HRAttendanceNotification[]>(HR_ATT_KEYS.NOTIFICATIONS, []).sort((a, b) =>
    (b.createdAt || '').localeCompare(a.createdAt || '')
  );
  return filterClosingNotificationsForRole(sorted, actorRole || 'hr_payroll_manager');
}

export function markNotificationRead(id: string): void {
  const list = getHRAttendanceNotifications();
  const next = list.map((n) => (n.id === id ? { ...n, isRead: true } : n));
  writeJson(HR_ATT_KEYS.NOTIFICATIONS, next);
  const found = next.find((n) => n.id === id);
  if (found) void upsertCloudDoc('hr_att_notifications', id, found);
  notifyAttendanceSubscribers();
}

export function markAllNotificationsRead(): void {
  const list = getHRAttendanceNotifications().map((n) => ({ ...n, isRead: true }));
  writeJson(HR_ATT_KEYS.NOTIFICATIONS, list);
  notifyAttendanceSubscribers();
}

function appendAuditEntry(
  actor: AuthUser,
  action: string,
  entityId: string,
  previousValue: unknown,
  updatedValue: unknown,
  reason: string,
  extra?: { employeeId?: string; employeeName?: string; attendanceDate?: string }
): HRAttendanceAuditEntry {
  const list = readJson<HRAttendanceAuditEntry[]>(HR_ATT_KEYS.AUDIT_LOGS, []);
  const entry: HRAttendanceAuditEntry = {
    id: `AUD-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    timestamp: new Date().toISOString(),
    actorId: actor.employeeId || actor.uid,
    actorName: actor.displayName || actor.email || 'HR Manager',
    actorRole: actor.customClaims?.role || 'hr_payroll_manager',
    action,
    entityId,
    employeeId: extra?.employeeId,
    employeeName: extra?.employeeName,
    attendanceDate: extra?.attendanceDate,
    previousValue,
    updatedValue,
    reason,
  };
  const next = [entry, ...list].slice(0, 1000);
  writeJson(HR_ATT_KEYS.AUDIT_LOGS, next);
  void upsertCloudDoc('hr_att_audit_logs', entry.id, entry);
  return entry;
}

export function getHRAttendanceAuditLogs(actorRole?: UserRole | string | null): HRAttendanceAuditEntry[] {
  ensureInitialCloudPull();
  const logs = readJson<HRAttendanceAuditEntry[]>(HR_ATT_KEYS.AUDIT_LOGS, []);
  if (canActorViewAdminProfiles(actorRole)) return logs;
  const knownAdminIds = collectKnownAdminIds();
  return logs.filter((l) => !l.employeeId || !isProtectedAdminEmployeeId(l.employeeId, knownAdminIds));
}

// ── Core Attendance Evaluation & Register Builder ──

function matchesEmployee(emp: HRAttendanceEmployeeSummary, candidateId?: string | null, candidateName?: string | null): boolean {
  const cid = normalizeEmpToken(candidateId);
  const cname = normalizeEmpToken(candidateName);
  if (cid && (cid === normalizeEmpToken(emp.employeeId) || cid === normalizeEmpToken(emp.id))) {
    return true;
  }
  if (cname && cname === normalizeEmpToken(emp.name)) {
    return true;
  }
  return false;
}

function isPaidLeaveType(leave: LeaveODRequest): boolean {
  if (leave.category === 'OD') return true;
  const lt = String(leave.leaveType || '').toLowerCase();
  if (lt.includes('unpaid') || lt.includes('lop') || lt.includes('without pay')) return false;
  return true;
}

export function evaluateEmployeeDayRecord(params: {
  employee: HRAttendanceEmployeeSummary;
  dateStr: string;
  shift: ShiftDefinition;
  policy: AttendancePolicyConfig;
  holidays: HolidayEntry[];
  approvedLeaves: LeaveODRequest[];
  storedMap: Record<string, StoredHRAttendanceRecord>;
  gpsRecords: GPSAttendanceRecord[];
  gateRecords: AttendanceCheckInRecord[];
  approvedOvertimeMap: Map<string, OvertimeRecord>;
  todayStr: string;
  nowMinutes: number;
}): UnifiedAttendanceRow {
  const {
    employee,
    dateStr,
    shift,
    policy,
    holidays,
    approvedLeaves,
    storedMap,
    gpsRecords,
    gateRecords,
    approvedOvertimeMap,
    todayStr,
    nowMinutes,
  } = params;

  const recordKey = `${employee.employeeId}_${dateStr}`;
  const stored =
    storedMap[recordKey] ||
    storedMap[`${employee.id}_${dateStr}`] ||
    Object.values(storedMap).find(
      (r) => r.attendanceDate === dateStr && matchesEmployee(employee, r.employeeId, r.employeeName)
    );

  const gpsRec = gpsRecords.find(
    (g) => g.date === dateStr && matchesEmployee(employee, g.employeeId, g.employeeName)
  );
  const gateRec = gateRecords.find(
    (g) => g.date === dateStr && matchesEmployee(employee, g.user_id, g.userName)
  );

  const holiday = holidays.find(
    (h) =>
      h.holidayDate === dateStr &&
      (!h.branchId || matchBranchId(employee.branchId, h.branchId))
  );
  const isWeekOff = shift.weeklyOffDays.includes(getWeekdayCode(dateStr));

  const activeLeave = approvedLeaves.find(
    (l) =>
      l.status === 'APPROVED' &&
      l.startDate <= dateStr &&
      l.endDate >= dateStr &&
      matchesEmployee(employee, l.employeeId || l.userUid, l.employeeName)
  );

  const sessions = stored?.sessions || [];
  const openSession = sessions.find((s) => !s.checkOutAt);
  const onActiveBreak = Boolean(openSession?.breaks?.some((b) => !b.endAt));

  const actualCheckIn =
    stored?.actualCheckIn ||
    gpsRec?.punchInTime ||
    (gateRec?.check_in_time ? `${dateStr} ${gateRec.check_in_time}` : null);

  const actualCheckOut = stored?.actualCheckOut || gpsRec?.punchOutTime || null;

  const startMin = parseHHMMToMinutes(shift.startTime);
  const endMin = parseHHMMToMinutes(shift.endTime);
  const expectedShiftMins =
    shift.isOvernight && endMin <= startMin ? 1440 - startMin + endMin : Math.max(60, endMin - startMin);

  // Calculate worked minutes & break minutes cleanly
  let breakDurationMinutes = Number(stored?.breakMinutes ?? 0);
  let totalWorkingMinutes = Number(stored?.totalWorkMinutes ?? 0);

  if (sessions.length > 0) {
    breakDurationMinutes = sessions.reduce((acc, s) => acc + (s.totalBreakMinutes || 0), 0);
    totalWorkingMinutes = sessions.reduce((acc, s) => {
      if (s.checkOutAt) return acc + (s.workMinutes || 0);
      if (dateStr === todayStr) {
        const elapsed = Math.max(0, Math.round((Date.now() - new Date(s.checkInAt).getTime()) / 60000));
        return acc + Math.max(0, elapsed - (s.totalBreakMinutes || 0));
      }
      return acc;
    }, 0);
  } else if (gpsRec?.totalMinutes && gpsRec.totalMinutes > 0) {
    totalWorkingMinutes = gpsRec.totalMinutes;
  } else if (actualCheckIn && actualCheckOut) {
    const inMs = new Date(actualCheckIn).getTime();
    const outMs = new Date(actualCheckOut).getTime();
    if (!Number.isNaN(inMs) && !Number.isNaN(outMs)) {
      totalWorkingMinutes = Math.max(0, Math.round((outMs - inMs) / 60000) - breakDurationMinutes);
    }
  }

  // Late arrival calculation against assigned shift + grace
  let lateMinutes = Number(stored?.lateMinutes ?? 0);
  if (stored?.lateMinutes === undefined && actualCheckIn) {
    const inMin = getIsoMinutesOfDayInTimezone(actualCheckIn, policy.timezone);
    if (inMin !== null) {
      let delta = inMin - startMin;
      if (shift.isOvernight && inMin < 360 && startMin >= 1080) {
        delta = inMin + 1440 - startMin;
      }
      lateMinutes = delta > shift.graceMinutes ? delta : 0;
    }
  }

  // Early exit calculation
  let earlyExitMinutes = Number(stored?.earlyExitMinutes ?? 0);
  if (stored?.earlyExitMinutes === undefined && actualCheckOut && !openSession) {
    const outMin = getIsoMinutesOfDayInTimezone(actualCheckOut, policy.timezone);
    if (outMin !== null && !shift.isOvernight && outMin < endMin) {
      earlyExitMinutes = endMin - outMin;
    }
  }

  // Overtime detection
  const approvedOt = approvedOvertimeMap.get(`${employee.employeeId}_${dateStr}`);
  const rawOt = Math.max(0, totalWorkingMinutes - expectedShiftMins);
  const overtimeMinutes =
    approvedOt?.status === 'APPROVED'
      ? approvedOt.approvedMinutes
      : stored?.overtimeMinutes ??
        (shift.overtimeEligible && rawOt >= shift.overtimeThresholdMinutes ? rawOt : 0);

  const secondaryTags: AttendanceSecondaryTag[] = [];
  if (lateMinutes > 0) secondaryTags.push('Late');
  if (earlyExitMinutes > 0) secondaryTags.push('Early Exit');
  if (onActiveBreak) secondaryTags.push('On Break');
  const workMode: AttendanceWorkMode = stored?.workMode || 'OFFICE';
  if (workMode === 'WFH') secondaryTags.push('WFH');
  if (workMode === 'FIELD' || activeLeave?.category === 'OD') secondaryTags.push('Field');
  if (overtimeMinutes > 0 && actualCheckOut) secondaryTags.push('Overtime');
  if (stored?.verificationStatus === 'REGULARIZED') secondaryTags.push('Regularized');

  // Resolve primary status cleanly
  let primaryStatus: AttendancePrimaryStatus = 'Not Yet Checked In';
  let attendanceSource: UnifiedAttendanceRow['attendanceSource'] = 'NONE';

  if (stored?.manualStatusOverride) {
    primaryStatus = stored.manualStatusOverride;
    attendanceSource = stored.attendanceSource || 'HR_MANUAL';
  } else if (actualCheckIn) {
    attendanceSource = stored?.attendanceSource || (gpsRec ? 'MOBILE' : gateRec ? 'WEB' : 'WEB');
    if (actualCheckOut && !openSession) {
      if (totalWorkingMinutes > 0 && totalWorkingMinutes < shift.halfDayThresholdMinutes) {
        primaryStatus = 'Half Day';
      } else if (activeLeave?.isHalfDay) {
        primaryStatus = 'Half Day';
      } else {
        primaryStatus = 'Present';
      }
    } else {
      // Checked in, no checkout yet
      if (dateStr < todayStr) {
        // Check if overnight shift is still open today morning
        const overnightGraceActive =
          shift.isOvernight &&
          dateStr === getISTTodayDateStr(new Date(Date.now() - 86400000)) &&
          nowMinutes <= endMin + 120;
        primaryStatus = overnightGraceActive ? 'Working' : 'Missing Check-out';
      } else {
        primaryStatus = 'Working';
      }
    }
  } else if (activeLeave) {
    attendanceSource = 'LEAVE';
    primaryStatus = activeLeave.isHalfDay ? 'Half Day' : 'On Leave';
  } else if (holiday) {
    attendanceSource = 'SYSTEM';
    primaryStatus = 'Holiday';
  } else if (isWeekOff) {
    attendanceSource = 'SYSTEM';
    primaryStatus = 'Week Off';
  } else {
    attendanceSource = 'NONE';
    if (dateStr > todayStr) {
      primaryStatus = 'Not Yet Checked In';
    } else if (dateStr === todayStr) {
      const cutoffMin = startMin + policy.cutoffMinutesAfterShiftStart;
      primaryStatus =
        policy.markAbsentAfterCutoff && nowMinutes > cutoffMin ? 'Absent' : 'Not Yet Checked In';
    } else {
      primaryStatus = 'Absent';
    }
  }

  const locationIn: AttendanceLocationSnapshot | undefined =
    stored?.locationIn ||
    (gpsRec?.punchInGPS
      ? {
          lat: gpsRec.punchInGPS.lat,
          lng: gpsRec.punchInGPS.lng,
          address: gpsRec.punchInGPS.address,
          accuracy: gpsRec.punchInGPS.accuracy,
          withinGeofence: gpsRec.punchInWithinGeofence,
        }
      : undefined);

  const locationOut: AttendanceLocationSnapshot | undefined =
    stored?.locationOut ||
    (gpsRec?.punchOutGPS
      ? {
          lat: gpsRec.punchOutGPS.lat,
          lng: gpsRec.punchOutGPS.lng,
          address: gpsRec.punchOutGPS.address,
          accuracy: gpsRec.punchOutGPS.accuracy,
          withinGeofence: gpsRec.punchOutWithinGeofence,
        }
      : undefined);

  return {
    id: recordKey,
    employeeId: employee.employeeId,
    employeeCode: employee.employeeId,
    employeePhotoUrl: employee.photoUrl,
    employeeName: employee.name,
    department: employee.department,
    designation: employee.designation,
    branchId: employee.branchId,
    branchName: employee.branchName,
    reportingManager: employee.reportingManager,
    assignedShiftId: shift.id,
    assignedShiftName: shift.name,
    attendanceDate: dateStr,
    expectedCheckIn: shift.startTime,
    actualCheckIn,
    expectedCheckOut: shift.endTime,
    actualCheckOut,
    breakDurationMinutes,
    totalWorkingMinutes,
    lateMinutes,
    earlyExitMinutes,
    overtimeMinutes,
    primaryStatus,
    secondaryTags,
    attendanceSource,
    workMode,
    verificationStatus: stored?.verificationStatus || (actualCheckIn ? 'VERIFIED' : 'UNVERIFIED'),
    hrRemarks: stored?.hrRemarks || gpsRec?.lateReason || (activeLeave ? `${activeLeave.leaveType}` : ''),
    onActiveBreak,
    sessions,
    locationIn,
    locationOut,
    deviceInfo: stored?.deviceInfo,
    leaveLabel: activeLeave?.leaveType,
    holidayName: holiday?.name,
  };
}

export function getDailyAttendanceRegister(options?: {
  date?: string;
  dateFrom?: string;
  dateTo?: string;
  branchId?: string | null;
  department?: string | null;
  status?: string | null;
  search?: string | null;
  actorRole?: UserRole | string | null;
  nowDate?: Date;
}): UnifiedAttendanceRow[] {
  ensureInitialCloudPull();
  const nowDate = options?.nowDate || new Date();
  const todayStr = getISTTodayDateStr(nowDate);
  const startDate = options?.dateFrom || options?.date || todayStr;
  const endDate = options?.dateTo || options?.date || startDate;

  const employees = getActiveAttendanceEmployees(options?.actorRole, {
    branchId: options?.branchId,
    department: options?.department,
  });

  if (employees.length === 0) return [];

  const storedMap = readJson<Record<string, StoredHRAttendanceRecord>>(HR_ATT_KEYS.RECORDS, {});
  const gpsRecords = getAllGPSRecords();
  const gateRecords = getGateRecords();
  const approvedLeaves = getStoredLeaveRequests().filter((l) => l.status === 'APPROVED');
  const holidays = getHolidays();
  const overtimeList = readJson<OvertimeRecord[]>(HR_ATT_KEYS.OVERTIME, []);
  const approvedOtMap = new Map<string, OvertimeRecord>();
  for (const ot of overtimeList) {
    approvedOtMap.set(`${ot.employeeId}_${ot.attendanceDate}`, ot);
  }

  // Build inclusive list of dates (guard against huge ranges > 62 days)
  const dates: string[] = [];
  const cursor = new Date(`${startDate}T12:00:00+05:30`);
  const endCursor = new Date(`${endDate}T12:00:00+05:30`);
  while (!Number.isNaN(cursor.getTime()) && cursor <= endCursor && dates.length < 62) {
    dates.push(getISTTodayDateStr(cursor));
    cursor.setDate(cursor.getDate() + 1);
  }
  if (dates.length === 0) dates.push(todayStr);

  const rows: UnifiedAttendanceRow[] = [];
  for (const dStr of dates) {
    for (const emp of employees) {
      const policy = getAttendancePolicy(emp.branchId);
      const shift = resolveEffectiveShift(emp.employeeId, dStr, emp.branchId, emp.department);
      const nowMinutes = getCurrentMinutesOfDayInTimezone(nowDate, policy.timezone);
      rows.push(
        evaluateEmployeeDayRecord({
          employee: emp,
          dateStr: dStr,
          shift,
          policy,
          holidays,
          approvedLeaves,
          storedMap,
          gpsRecords,
          gateRecords,
          approvedOvertimeMap: approvedOtMap,
          todayStr,
          nowMinutes,
        })
      );
    }
  }

  let filtered = rows;
  if (options?.status && options.status !== 'all') {
    const stNorm = options.status.trim().toLowerCase();
    filtered = filtered.filter(
      (r) =>
        r.primaryStatus.toLowerCase() === stNorm ||
        r.secondaryTags.some((t) => t.toLowerCase() === stNorm) ||
        (stNorm === 'on break' && r.onActiveBreak) ||
        (stNorm === 'overtime' && r.overtimeMinutes > 0) ||
        (stNorm === 'checked out' && Boolean(r.actualCheckOut) && !r.onActiveBreak) ||
        (stNorm === 'scheduled' && r.primaryStatus !== 'Holiday' && r.primaryStatus !== 'Week Off')
    );
  }

  if (options?.search && options.search.trim()) {
    const q = options.search.trim().toLowerCase();
    filtered = filtered.filter(
      (r) =>
        r.employeeName.toLowerCase().includes(q) ||
        r.employeeCode.toLowerCase().includes(q) ||
        r.branchName.toLowerCase().includes(q) ||
        r.department.toLowerCase().includes(q) ||
        r.designation.toLowerCase().includes(q)
    );
  }

  return filtered;
}

// ── Live KPIs & Analytics Charts ──

export function computeLiveAttendanceKPIs(options?: {
  date?: string;
  branchId?: string | null;
  department?: string | null;
  actorRole?: UserRole | string | null;
  nowDate?: Date;
}): LiveAttendanceKPIs {
  const dateStr = options?.date || getISTTodayDateStr(options?.nowDate);
  const rows = getDailyAttendanceRegister({
    date: dateStr,
    branchId: options?.branchId,
    department: options?.department,
    actorRole: options?.actorRole,
    nowDate: options?.nowDate,
  });

  const corrections = getCorrectionRequests(options?.actorRole).filter((c) => {
    if (c.status !== 'PENDING' && c.status !== 'INFO_REQUESTED') return false;
    if (options?.branchId && options.branchId !== 'all' && !matchBranchId(options.branchId, c.branchId)) {
      return false;
    }
    return true;
  });

  const totalActiveEmployees = rows.length;
  const scheduledRows = rows.filter(
    (r) => r.primaryStatus !== 'Holiday' && r.primaryStatus !== 'Week Off'
  );
  const scheduledToday = scheduledRows.length;
  const currentlyWorking = rows.filter((r) => r.primaryStatus === 'Working').length;
  const checkedOut = rows.filter(
    (r) => Boolean(r.actualCheckOut) && (r.primaryStatus === 'Present' || r.primaryStatus === 'Half Day')
  ).length;
  const presentToday = rows.filter(
    (r) =>
      r.primaryStatus === 'Present' ||
      r.primaryStatus === 'Working' ||
      r.primaryStatus === 'Late' ||
      r.primaryStatus === 'Missing Check-out'
  ).length;
  const absentToday = rows.filter((r) => r.primaryStatus === 'Absent').length;
  const notYetCheckedIn = rows.filter((r) => r.primaryStatus === 'Not Yet Checked In').length;
  const onApprovedLeave = rows.filter((r) => r.primaryStatus === 'On Leave').length;
  const lateCheckIns = rows.filter(
    (r) => r.lateMinutes > 0 || r.secondaryTags.includes('Late')
  ).length;
  const earlyCheckOuts = rows.filter(
    (r) => r.earlyExitMinutes > 0 || r.secondaryTags.includes('Early Exit')
  ).length;
  const onBreak = rows.filter((r) => r.onActiveBreak).length;
  const workFromHome = rows.filter((r) => r.workMode === 'WFH' || r.secondaryTags.includes('WFH')).length;
  const fieldEmployees = rows.filter(
    (r) => r.workMode === 'FIELD' || r.secondaryTags.includes('Field')
  ).length;
  const halfDayEmployees = rows.filter((r) => r.primaryStatus === 'Half Day').length;
  const overtimeEmployees = rows.filter((r) => r.overtimeMinutes > 0).length;
  const pendingCorrections = corrections.length;

  const attendancePercentage =
    scheduledToday > 0
      ? Math.round(((presentToday + halfDayEmployees * 0.5) / scheduledToday) * 1000) / 10
      : 0;

  // Trigger deduplicated cutoff / missing checkout notifications accurately
  for (const r of rows) {
    if (r.primaryStatus === 'Absent' && r.attendanceDate === getISTTodayDateStr(options?.nowDate)) {
      appendDeduplicatedNotification({
        dedupeKey: `ABSENT_CUTOFF:${r.employeeId}:${r.attendanceDate}`,
        eventType: 'ABSENT_AFTER_CUTOFF',
        employeeId: r.employeeId,
        employeeName: r.employeeName,
        branchId: r.branchId,
        title: `Absent After Cutoff: ${r.employeeName}`,
        message: `${r.employeeName} did not check in before cutoff for ${r.assignedShiftName}.`,
        targetPath: '/employee-management/attendance-register',
        severity: 'CRITICAL',
      });
    }
    if (r.primaryStatus === 'Missing Check-out') {
      appendDeduplicatedNotification({
        dedupeKey: `MISSING_OUT:${r.employeeId}:${r.attendanceDate}`,
        eventType: 'MISSING_CHECK_OUT',
        employeeId: r.employeeId,
        employeeName: r.employeeName,
        branchId: r.branchId,
        title: `Missing Check-out: ${r.employeeName}`,
        message: `Check-out pending for ${r.employeeName} on ${r.attendanceDate}.`,
        targetPath: '/employee-management/attendance-corrections',
        severity: 'WARNING',
      });
    }
  }

  return {
    totalActiveEmployees,
    scheduledToday,
    presentToday,
    absentToday,
    notYetCheckedIn,
    currentlyWorking,
    onApprovedLeave,
    lateCheckIns,
    earlyCheckOuts,
    checkedOut,
    onBreak,
    workFromHome,
    fieldEmployees,
    halfDayEmployees,
    overtimeEmployees,
    pendingCorrections,
    attendancePercentage,
  };
}

export function computeAttendanceChartsData(options?: {
  referenceDate?: string;
  branchId?: string | null;
  department?: string | null;
  actorRole?: UserRole | string | null;
}) {
  const refStr = options?.referenceDate || getISTTodayDateStr();
  const refDate = new Date(`${refStr}T12:00:00+05:30`);

  // Weekly Trend (7 days ending at refStr)
  const weeklyStart = new Date(refDate);
  weeklyStart.setDate(weeklyStart.getDate() - 6);
  const weeklyRows = getDailyAttendanceRegister({
    dateFrom: getISTTodayDateStr(weeklyStart),
    dateTo: refStr,
    branchId: options?.branchId,
    department: options?.department,
    actorRole: options?.actorRole,
  });

  const weeklyByDate = new Map<string, UnifiedAttendanceRow[]>();
  for (const r of weeklyRows) {
    const arr = weeklyByDate.get(r.attendanceDate) || [];
    arr.push(r);
    weeklyByDate.set(r.attendanceDate, arr);
  }

  const weeklyTrend = Array.from(weeklyByDate.entries())
    .sort((a, b) => a[0].localeCompare(b[0]))
    .map(([date, list]) => {
      const present = list.filter(
        (r) => r.primaryStatus === 'Present' || r.primaryStatus === 'Working' || r.primaryStatus === 'Half Day'
      ).length;
      const absent = list.filter((r) => r.primaryStatus === 'Absent').length;
      const late = list.filter((r) => r.lateMinutes > 0).length;
      const totalHours = Math.round((list.reduce((s, r) => s + r.totalWorkingMinutes, 0) / 60) * 10) / 10;
      const overtimeHours = Math.round((list.reduce((s, r) => s + r.overtimeMinutes, 0) / 60) * 10) / 10;
      return {
        date: date.slice(5),
        fullDate: date,
        present,
        absent,
        late,
        totalHours,
        overtimeHours,
      };
    });

  // Monthly Trend (1st of reference month -> today/end)
  const period = refStr.slice(0, 7);
  const monthStart = `${period}-01`;
  const monthRows = getDailyAttendanceRegister({
    dateFrom: monthStart,
    dateTo: refStr,
    branchId: options?.branchId,
    department: options?.department,
    actorRole: options?.actorRole,
  });
  const monthByDate = new Map<string, UnifiedAttendanceRow[]>();
  for (const r of monthRows) {
    const arr = monthByDate.get(r.attendanceDate) || [];
    arr.push(r);
    monthByDate.set(r.attendanceDate, arr);
  }
  const monthlyTrend = Array.from(monthByDate.entries())
    .sort((a, b) => a[0].localeCompare(b[0]))
    .map(([date, list]) => {
      const present = list.filter(
        (r) => r.primaryStatus === 'Present' || r.primaryStatus === 'Working' || r.primaryStatus === 'Half Day'
      ).length;
      const absent = list.filter((r) => r.primaryStatus === 'Absent').length;
      const late = list.filter((r) => r.lateMinutes > 0).length;
      const workHours = Math.round((list.reduce((s, r) => s + r.totalWorkingMinutes, 0) / 60) * 10) / 10;
      const otHours = Math.round((list.reduce((s, r) => s + r.overtimeMinutes, 0) / 60) * 10) / 10;
      return { day: date.slice(8), present, absent, late, workHours, otHours };
    });

  // Today rows for Department & Branch breakdowns + Present vs Absent
  const todayRows = weeklyByDate.get(refStr) || [];

  const deptMap = new Map<string, { present: number; absent: number; late: number; leave: number }>();
  const branchMap = new Map<string, { present: number; absent: number; late: number; hours: number }>();

  for (const r of todayRows) {
    const dStat = deptMap.get(r.department) || { present: 0, absent: 0, late: 0, leave: 0 };
    if (r.primaryStatus === 'Present' || r.primaryStatus === 'Working' || r.primaryStatus === 'Half Day') {
      dStat.present++;
    } else if (r.primaryStatus === 'Absent') {
      dStat.absent++;
    } else if (r.primaryStatus === 'On Leave') {
      dStat.leave++;
    }
    if (r.lateMinutes > 0) dStat.late++;
    deptMap.set(r.department, dStat);

    const bStat = branchMap.get(r.branchName) || { present: 0, absent: 0, late: 0, hours: 0 };
    if (r.primaryStatus === 'Present' || r.primaryStatus === 'Working' || r.primaryStatus === 'Half Day') {
      bStat.present++;
    } else if (r.primaryStatus === 'Absent') {
      bStat.absent++;
    }
    if (r.lateMinutes > 0) bStat.late++;
    bStat.hours += Math.round((r.totalWorkingMinutes / 60) * 10) / 10;
    branchMap.set(r.branchName, bStat);
  }

  const departmentWise = Array.from(deptMap.entries()).map(([department, stats]) => ({
    department,
    ...stats,
  }));

  const branchWise = Array.from(branchMap.entries()).map(([branch, stats]) => ({
    branch,
    ...stats,
  }));

  const presentCount = todayRows.filter(
    (r) => r.primaryStatus === 'Present' || r.primaryStatus === 'Working'
  ).length;
  const absentCount = todayRows.filter((r) => r.primaryStatus === 'Absent').length;
  const leaveCount = todayRows.filter((r) => r.primaryStatus === 'On Leave').length;
  const halfDayCount = todayRows.filter((r) => r.primaryStatus === 'Half Day').length;
  const pendingCount = todayRows.filter((r) => r.primaryStatus === 'Not Yet Checked In').length;

  const presentVsAbsent = [
    { name: 'Present / Working', value: presentCount, color: '#059669' },
    { name: 'Absent', value: absentCount, color: '#E11D48' },
    { name: 'On Leave', value: leaveCount, color: '#7C3AED' },
    { name: 'Half Day', value: halfDayCount, color: '#D97706' },
    { name: 'Pending Check-in', value: pendingCount, color: '#64748B' },
  ].filter((x) => x.value > 0);

  return {
    weeklyTrend,
    monthlyTrend,
    departmentWise,
    branchWise,
    presentVsAbsent,
  };
}

// ── Check-in, Check-out, Breaks, HR Manual Attendance ──

export function checkInEmployeeSession(
  params: {
    employeeId: string;
    employeeName?: string;
    branchId?: string;
    branchName?: string;
    department?: string;
    designation?: string;
    role?: string;
    source?: AttendanceSourceType;
    workMode?: AttendanceWorkMode;
    location?: AttendanceLocationSnapshot;
    deviceInfo?: AttendanceDeviceSnapshot;
    remarks?: string;
    timestampIso?: string;
    attendanceDate?: string;
  },
  actor: AuthUser
): StoredHRAttendanceRecord {
  if (isProtectedAdminEmployeeId(params.employeeId) || isAdminEmployeeRecord({ role: params.role })) {
    throw new Error('403 Forbidden: Admin accounts are exempt from personal attendance marking.');
  }
  assertActiveEmployeeForOperation(actor, 'Attendance Check-In');
  if (isRelievedLockActive({ employeeId: params.employeeId })) {
    throw new Error('EMPLOYEE_RELIEVED: Relieved employees cannot mark attendance.');
  }

  const nowIso = params.timestampIso || new Date().toISOString();
  const dateStr = params.attendanceDate || getISTTodayDateStr(new Date(nowIso));
  const recordId = `${params.employeeId}_${dateStr}`;
  const storedMap = readJson<Record<string, StoredHRAttendanceRecord>>(HR_ATT_KEYS.RECORDS, {});
  const existing = storedMap[recordId];

  const existingSessions = existing?.sessions || [];
  if (existingSessions.some((s) => !s.checkOutAt)) {
    throw new Error('Duplicate Check-in Prevented: Employee already has an active open work session.');
  }

  const policy = getAttendancePolicy(params.branchId);
  const shift = resolveEffectiveShift(params.employeeId, dateStr, params.branchId, params.department);
  const firstIn = existing?.actualCheckIn || nowIso;

  const startMin = parseHHMMToMinutes(shift.startTime);
  const inMin = getIsoMinutesOfDayInTimezone(firstIn, policy.timezone);
  let lateMinutes = 0;
  if (inMin !== null) {
    let delta = inMin - startMin;
    if (shift.isOvernight && inMin < 360 && startMin >= 1080) {
      delta = inMin + 1440 - startMin;
    }
    lateMinutes = delta > shift.graceMinutes ? delta : 0;
  }

  const newSession: AttendanceWorkSession = {
    id: `SES-${recordId}-${existingSessions.length + 1}`,
    attendanceRecordId: recordId,
    employeeId: params.employeeId,
    attendanceDate: dateStr,
    sessionIndex: existingSessions.length + 1,
    checkInAt: nowIso,
    breaks: [],
    totalBreakMinutes: 0,
    workMinutes: 0,
    source: params.source || 'WEB',
    workMode: params.workMode || 'OFFICE',
    locationData: params.location,
    deviceInfo: params.deviceInfo,
  };

  const nextRecord: StoredHRAttendanceRecord = {
    ...(existing || {}),
    id: recordId,
    employeeId: params.employeeId,
    employeeName: params.employeeName || existing?.employeeName || params.employeeId,
    branchId: params.branchId || existing?.branchId || 'BR-01',
    branchName: params.branchName || existing?.branchName || params.branchId || 'Main Branch',
    department: params.department || existing?.department || 'Operations',
    designation: params.designation || existing?.designation || 'Staff',
    attendanceDate: dateStr,
    shiftId: shift.id,
    actualCheckIn: firstIn,
    actualCheckOut: undefined,
    lateMinutes,
    attendanceSource: params.source || 'WEB',
    workMode: params.workMode || existing?.workMode || 'OFFICE',
    verificationStatus: 'VERIFIED',
    hrRemarks: params.remarks || existing?.hrRemarks,
    locationIn: existing?.locationIn || params.location,
    deviceInfo: params.deviceInfo || existing?.deviceInfo,
    sessions: [...existingSessions, newSession],
    updatedAt: nowIso,
  };

  storedMap[recordId] = nextRecord;
  writeJson(HR_ATT_KEYS.RECORDS, storedMap);
  void upsertCloudDoc('hr_att_records', recordId, nextRecord);

  if (lateMinutes > 0) {
    ensureLateEarlyViolationRecord({
      employeeId: nextRecord.employeeId,
      employeeName: nextRecord.employeeName,
      branchId: nextRecord.branchId,
      branchName: nextRecord.branchName,
      department: nextRecord.department || 'Operations',
      attendanceDate: dateStr,
      shiftTiming: `${shift.startTime} - ${shift.endTime}`,
      actualCheckIn: firstIn,
      actualCheckOut: nextRecord.actualCheckOut || null,
      lateMinutes,
      earlyExitMinutes: 0,
    });
    appendDeduplicatedNotification({
      dedupeKey: `LATE:${nextRecord.employeeId}:${dateStr}`,
      eventType: 'LATE_CHECK_IN',
      employeeId: nextRecord.employeeId,
      employeeName: nextRecord.employeeName,
      branchId: nextRecord.branchId,
      title: `Late Check-in: ${nextRecord.employeeName}`,
      message: `${lateMinutes}m late for ${shift.name} on ${dateStr}.`,
      targetPath: '/employee-management/late-early',
      severity: 'WARNING',
    });
  }

  appendAuditEntry(
    actor,
    'CHECK_IN',
    recordId,
    existing || null,
    nextRecord,
    params.remarks || `Check-in via ${nextRecord.attendanceSource}`,
    { employeeId: nextRecord.employeeId, employeeName: nextRecord.employeeName, attendanceDate: dateStr }
  );

  notifyAttendanceSubscribers();
  return nextRecord;
}

export function checkOutEmployeeSession(
  params: {
    employeeId: string;
    attendanceDate?: string;
    timestampIso?: string;
    location?: AttendanceLocationSnapshot;
    remarks?: string;
  },
  actor: AuthUser
): StoredHRAttendanceRecord {
  assertActiveEmployeeForOperation(actor, 'Attendance Check-Out');
  if (isRelievedLockActive({ employeeId: params.employeeId })) {
    throw new Error('EMPLOYEE_RELIEVED: Relieved employees cannot mark attendance check-out.');
  }
  const nowIso = params.timestampIso || new Date().toISOString();
  const dateStr = params.attendanceDate || getISTTodayDateStr(new Date(nowIso));
  const recordId = `${params.employeeId}_${dateStr}`;
  const storedMap = readJson<Record<string, StoredHRAttendanceRecord>>(HR_ATT_KEYS.RECORDS, {});
  const existing = storedMap[recordId];

  if (!existing || !existing.sessions?.length) {
    throw new Error('No active check-in session found for check-out.');
  }

  const openIdx = existing.sessions.findIndex((s) => !s.checkOutAt);
  if (openIdx === -1) {
    throw new Error('Duplicate Check-out Prevented: Employee has already checked out.');
  }

  const openSession = { ...existing.sessions[openIdx] };
  openSession.breaks = (openSession.breaks || []).map((b) => {
    if (b.endAt) return b;
    const mins = Math.max(0, Math.round((new Date(nowIso).getTime() - new Date(b.startAt).getTime()) / 60000));
    return { ...b, endAt: nowIso, durationMinutes: mins };
  });
  openSession.totalBreakMinutes = openSession.breaks.reduce((acc, b) => acc + b.durationMinutes, 0);
  openSession.checkOutAt = nowIso;
  const grossMins = Math.max(
    0,
    Math.round((new Date(nowIso).getTime() - new Date(openSession.checkInAt).getTime()) / 60000)
  );
  openSession.workMinutes = Math.max(0, grossMins - openSession.totalBreakMinutes);

  const nextSessions = [...existing.sessions];
  nextSessions[openIdx] = openSession;

  const totalBreakMinutes = nextSessions.reduce((acc, s) => acc + (s.totalBreakMinutes || 0), 0);
  const totalWorkMinutes = nextSessions.reduce((acc, s) => acc + (s.workMinutes || 0), 0);

  const policy = getAttendancePolicy(existing.branchId);
  const shift = resolveEffectiveShift(existing.employeeId, dateStr, existing.branchId, existing.department);
  const startMin = parseHHMMToMinutes(shift.startTime);
  const endMin = parseHHMMToMinutes(shift.endTime);
  const expectedShiftMins =
    shift.isOvernight && endMin <= startMin ? 1440 - startMin + endMin : Math.max(60, endMin - startMin);

  const outMin = getIsoMinutesOfDayInTimezone(nowIso, policy.timezone);
  let earlyExitMinutes = 0;
  if (outMin !== null) {
    if (shift.isOvernight && endMin <= startMin) {
      const normalizedOut = outMin < 720 ? outMin : outMin - 1440;
      if (normalizedOut < endMin) earlyExitMinutes = endMin - normalizedOut;
    } else if (outMin < endMin) {
      earlyExitMinutes = endMin - outMin;
    }
  }

  const rawOt = Math.max(0, totalWorkMinutes - expectedShiftMins);
  const overtimeMinutes =
    shift.overtimeEligible && rawOt >= shift.overtimeThresholdMinutes ? rawOt : 0;

  const updated: StoredHRAttendanceRecord = {
    ...existing,
    actualCheckOut: nowIso,
    breakMinutes: totalBreakMinutes,
    totalWorkMinutes,
    earlyExitMinutes,
    overtimeMinutes,
    locationOut: params.location || existing.locationOut,
    hrRemarks: params.remarks || existing.hrRemarks,
    sessions: nextSessions,
    updatedAt: nowIso,
  };

  storedMap[recordId] = updated;
  writeJson(HR_ATT_KEYS.RECORDS, storedMap);
  void upsertCloudDoc('hr_att_records', recordId, updated);

  if (earlyExitMinutes > 0 || (existing.lateMinutes || 0) > 0) {
    ensureLateEarlyViolationRecord({
      employeeId: updated.employeeId,
      employeeName: updated.employeeName,
      branchId: updated.branchId,
      branchName: updated.branchName,
      department: updated.department || 'Operations',
      attendanceDate: dateStr,
      shiftTiming: `${shift.startTime} - ${shift.endTime}`,
      actualCheckIn: updated.actualCheckIn || null,
      actualCheckOut: nowIso,
      lateMinutes: updated.lateMinutes || 0,
      earlyExitMinutes,
    });
  }

  if (overtimeMinutes > 0) {
    createAutoOvertimeRecord({
      employeeId: updated.employeeId,
      employeeName: updated.employeeName,
      branchId: updated.branchId,
      branchName: updated.branchName,
      department: updated.department || 'Operations',
      attendanceDate: dateStr,
      workedMinutes: totalWorkMinutes,
      shiftMinutes: expectedShiftMins,
      overtimeMinutes,
      policyEligible: shift.overtimeEligible,
    });
  }

  appendAuditEntry(
    actor,
    'CHECK_OUT',
    recordId,
    existing,
    updated,
    params.remarks || `Check-out recorded (${formatMinutesToDuration(totalWorkMinutes)} net worked)`,
    { employeeId: updated.employeeId, employeeName: updated.employeeName, attendanceDate: dateStr }
  );

  notifyAttendanceSubscribers();
  return updated;
}

export function toggleEmployeeBreak(
  params: {
    employeeId: string;
    action: 'START' | 'END';
    attendanceDate?: string;
    timestampIso?: string;
  },
  actor: AuthUser
): StoredHRAttendanceRecord {
  assertActiveEmployeeForOperation(actor, 'Attendance Break Action');
  if (isRelievedLockActive({ employeeId: params.employeeId })) {
    throw new Error('EMPLOYEE_RELIEVED: Relieved employees cannot perform break actions.');
  }
  const nowIso = params.timestampIso || new Date().toISOString();
  const dateStr = params.attendanceDate || getISTTodayDateStr(new Date(nowIso));
  const recordId = `${params.employeeId}_${dateStr}`;
  const storedMap = readJson<Record<string, StoredHRAttendanceRecord>>(HR_ATT_KEYS.RECORDS, {});
  const existing = storedMap[recordId];

  if (!existing || !existing.sessions?.length) {
    throw new Error('Employee must check in before starting or ending a break.');
  }

  const openIdx = existing.sessions.findIndex((s) => !s.checkOutAt);
  if (openIdx === -1) {
    throw new Error('No open work session found for break action.');
  }

  const targetSession = {
    ...existing.sessions[openIdx],
    breaks: [...(existing.sessions[openIdx].breaks || [])],
  };

  if (params.action === 'START') {
    if (targetSession.breaks.some((b) => !b.endAt)) {
      throw new Error('Employee is already on an active break.');
    }
    const newBreak: AttendanceBreakInterval = {
      id: `BRK-${Date.now()}`,
      startAt: nowIso,
      durationMinutes: 0,
    };
    targetSession.breaks.push(newBreak);
  } else {
    const activeIdx = targetSession.breaks.findIndex((b) => !b.endAt);
    if (activeIdx === -1) {
      throw new Error('No active break to end.');
    }
    const startMs = new Date(targetSession.breaks[activeIdx].startAt).getTime();
    const durationMinutes = Math.max(0, Math.round((new Date(nowIso).getTime() - startMs) / 60000));
    targetSession.breaks[activeIdx] = {
      ...targetSession.breaks[activeIdx],
      endAt: nowIso,
      durationMinutes,
    };
    targetSession.totalBreakMinutes = targetSession.breaks.reduce((acc, b) => acc + b.durationMinutes, 0);
  }

  const nextSessions = [...existing.sessions];
  nextSessions[openIdx] = targetSession;

  const updated: StoredHRAttendanceRecord = {
    ...existing,
    breakMinutes: nextSessions.reduce((acc, s) => acc + (s.totalBreakMinutes || 0), 0),
    sessions: nextSessions,
    updatedAt: nowIso,
  };

  storedMap[recordId] = updated;
  writeJson(HR_ATT_KEYS.RECORDS, storedMap);
  void upsertCloudDoc('hr_att_records', recordId, updated);
  appendAuditEntry(actor, `BREAK_${params.action}`, recordId, existing, updated, `Break ${params.action.toLowerCase()}`);
  notifyAttendanceSubscribers();
  return updated;
}

export function saveHRManualAttendance(
  params: {
    employeeId: string;
    employeeName: string;
    branchId: string;
    branchName: string;
    department?: string;
    designation?: string;
    attendanceDate: string;
    actualCheckIn?: string | null;
    actualCheckOut?: string | null;
    breakMinutes?: number;
    status: AttendancePrimaryStatus;
    workMode?: AttendanceWorkMode;
    source?: AttendanceSourceType;
    remarks: string;
    reopenAuthorized?: boolean;
  },
  actor: AuthUser
): StoredHRAttendanceRecord {
  if (!params.remarks.trim()) {
    throw new Error('Reason / HR remarks are mandatory for manual attendance updates.');
  }
  if (isProtectedAdminEmployeeId(params.employeeId)) {
    throw new Error('403 Forbidden: Admin accounts are exempt from personal attendance.');
  }

  const period = params.attendanceDate.slice(0, 7);
  const lock = getMonthlyLockStatus(period);
  if (lock.status === 'LOCKED' && !params.reopenAuthorized) {
    throw new Error(`423 Locked: Monthly attendance for [${period}] is locked after payroll approval. Reopen with authorization first.`);
  }

  const recordId = `${params.employeeId}_${params.attendanceDate}`;
  const storedMap = readJson<Record<string, StoredHRAttendanceRecord>>(HR_ATT_KEYS.RECORDS, {});
  const prev = storedMap[recordId] || null;
  const nowIso = new Date().toISOString();
  const shift = resolveEffectiveShift(params.employeeId, params.attendanceDate, params.branchId, params.department);
  const policy = getAttendancePolicy(params.branchId);

  let totalWorkMinutes = prev?.totalWorkMinutes || 0;
  const checkInVal = params.actualCheckIn !== undefined ? params.actualCheckIn || undefined : prev?.actualCheckIn;
  const checkOutVal = params.actualCheckOut !== undefined ? params.actualCheckOut || undefined : prev?.actualCheckOut;
  const brkMins = Number(params.breakMinutes ?? prev?.breakMinutes ?? 0);

  if (checkInVal && checkOutVal) {
    const inMs = new Date(checkInVal).getTime();
    const outMs = new Date(checkOutVal).getTime();
    if (!Number.isNaN(inMs) && !Number.isNaN(outMs) && outMs >= inMs) {
      totalWorkMinutes = Math.max(0, Math.round((outMs - inMs) / 60000) - brkMins);
    }
  } else if (params.status === 'Present') {
    totalWorkMinutes = shift.fullDayThresholdMinutes;
  } else if (params.status === 'Half Day') {
    totalWorkMinutes = shift.halfDayThresholdMinutes;
  } else if (params.status === 'Absent' || params.status === 'On Leave') {
    totalWorkMinutes = 0;
  }

  const startMin = parseHHMMToMinutes(shift.startTime);
  let lateMinutes = 0;
  if (checkInVal && params.status !== 'Absent' && params.status !== 'On Leave') {
    const inMin = getIsoMinutesOfDayInTimezone(checkInVal, policy.timezone);
    if (inMin !== null && inMin - startMin > shift.graceMinutes) {
      lateMinutes = inMin - startMin;
    }
  }

  const updated: StoredHRAttendanceRecord = {
    ...(prev || {}),
    id: recordId,
    employeeId: params.employeeId,
    employeeName: params.employeeName,
    branchId: params.branchId,
    branchName: params.branchName,
    department: params.department || prev?.department,
    designation: params.designation || prev?.designation,
    attendanceDate: params.attendanceDate,
    shiftId: shift.id,
    actualCheckIn: checkInVal,
    actualCheckOut: checkOutVal,
    breakMinutes: brkMins,
    totalWorkMinutes,
    lateMinutes,
    manualStatusOverride: params.status,
    attendanceSource: params.source || 'HR_MANUAL',
    workMode: params.workMode || prev?.workMode || 'OFFICE',
    verificationStatus: 'VERIFIED',
    hrRemarks: params.remarks.trim(),
    updatedAt: nowIso,
  };

  storedMap[recordId] = updated;
  writeJson(HR_ATT_KEYS.RECORDS, storedMap);
  void upsertCloudDoc('hr_att_records', recordId, updated);

  appendAuditEntry(
    actor,
    'HR_MANUAL_ATTENDANCE',
    recordId,
    prev,
    updated,
    params.remarks.trim(),
    { employeeId: params.employeeId, employeeName: params.employeeName, attendanceDate: params.attendanceDate }
  );
  notifyAttendanceSubscribers();
  return updated;
}

// ── Bulk CSV / Excel Import ──

export function parseAndValidateBulkAttendanceCSV(
  csvText: string,
  actorRole?: UserRole | string | null
): BulkImportValidationRow[] {
  const lines = String(csvText || '')
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);
  if (lines.length === 0) return [];

  const employees = getActiveAttendanceEmployees(actorRole);
  const empById = new Map(employees.map((e) => [normalizeEmpToken(e.employeeId), e]));
  const storedMap = readJson<Record<string, StoredHRAttendanceRecord>>(HR_ATT_KEYS.RECORDS, {});
  const seenInFile = new Set<string>();

  const hasHeader = lines[0].toLowerCase().includes('employee');
  const dataLines = hasHeader ? lines.slice(1) : lines;

  return dataLines.map((line, idx) => {
    const cols = line.split(',').map((c) => c.trim().replace(/^"|"$/g, ''));
    const [rawEmpId = '', rawDate = '', rawIn = '', rawOut = '', rawStatus = 'Present', rawMode = 'OFFICE', rawRemarks = ''] = cols;
    const errors: string[] = [];

    const matchedEmp = empById.get(normalizeEmpToken(rawEmpId));
    if (!rawEmpId || !matchedEmp) {
      errors.push(`Unknown or inactive Employee ID "${rawEmpId}"`);
    }
    if (!/^\d{4}-\d{2}-\d{2}$/.test(rawDate)) {
      errors.push(`Invalid date "${rawDate}" (expected YYYY-MM-DD)`);
    }

    const validStatuses: AttendancePrimaryStatus[] = ['Present', 'Absent', 'Half Day', 'On Leave', 'Holiday', 'Week Off', 'Late'];
    const matchedStatus = validStatuses.find((s) => s.toLowerCase() === rawStatus.toLowerCase()) || 'Present';
    if (rawStatus && !validStatuses.some((s) => s.toLowerCase() === rawStatus.toLowerCase())) {
      errors.push(`Unsupported status "${rawStatus}"`);
    }

    const workMode: AttendanceWorkMode =
      rawMode.toUpperCase() === 'WFH' ? 'WFH' : rawMode.toUpperCase() === 'FIELD' ? 'FIELD' : 'OFFICE';

    const dupKey = `${normalizeEmpToken(rawEmpId)}_${rawDate}`;
    const isDuplicate = seenInFile.has(dupKey) || Boolean(storedMap[`${matchedEmp?.employeeId || rawEmpId}_${rawDate}`]);
    seenInFile.add(dupKey);

    return {
      rowNumber: idx + (hasHeader ? 2 : 1),
      employeeId: matchedEmp?.employeeId || rawEmpId,
      attendanceDate: rawDate,
      checkIn: rawIn || undefined,
      checkOut: rawOut || undefined,
      status: matchedStatus,
      workMode,
      remarks: rawRemarks || 'Bulk Attendance Import',
      isDuplicate,
      errors,
      valid: errors.length === 0,
    };
  });
}

export function commitBulkAttendanceImport(
  rows: BulkImportValidationRow[],
  options: { overwriteDuplicates?: boolean },
  actor: AuthUser
): { imported: number; skippedDuplicates: number; failed: number } {
  const employees = getActiveAttendanceEmployees(actor.customClaims?.role);
  const empById = new Map(employees.map((e) => [normalizeEmpToken(e.employeeId), e]));

  let imported = 0;
  let skippedDuplicates = 0;
  let failed = 0;

  for (const row of rows) {
    if (!row.valid) {
      failed++;
      continue;
    }
    if (row.isDuplicate && !options.overwriteDuplicates) {
      skippedDuplicates++;
      continue;
    }
    const emp = empById.get(normalizeEmpToken(row.employeeId));
    if (!emp) {
      failed++;
      continue;
    }
    const toIso = (hhmm?: string) => {
      if (!hhmm) return null;
      if (hhmm.includes('T')) return hhmm;
      return `${row.attendanceDate}T${hhmm.length === 5 ? `${hhmm}:00` : hhmm}+05:30`;
    };
    saveHRManualAttendance(
      {
        employeeId: emp.employeeId,
        employeeName: emp.name,
        branchId: emp.branchId,
        branchName: emp.branchName,
        department: emp.department,
        designation: emp.designation,
        attendanceDate: row.attendanceDate,
        actualCheckIn: toIso(row.checkIn),
        actualCheckOut: toIso(row.checkOut),
        status: row.status,
        workMode: row.workMode,
        source: 'IMPORT',
        remarks: row.remarks || 'Bulk CSV/Excel Import',
      },
      actor
    );
    imported++;
  }

  return { imported, skippedDuplicates, failed };
}

// ── Late Entry & Early Exit Management ──

function ensureLateEarlyViolationRecord(params: {
  employeeId: string;
  employeeName: string;
  branchId: string;
  branchName: string;
  department: string;
  attendanceDate: string;
  shiftTiming: string;
  actualCheckIn: string | null;
  actualCheckOut: string | null;
  lateMinutes: number;
  earlyExitMinutes: number;
}): void {
  const list = readJson<LateEarlyViolation[]>(HR_ATT_KEYS.LATE_EARLY, []);
  const id = `LE-${params.employeeId}-${params.attendanceDate}`;
  const existing = list.find((v) => v.id === id);
  const violationType: LateEarlyViolation['violationType'] =
    params.lateMinutes > 0 && params.earlyExitMinutes > 0
      ? 'BOTH'
      : params.lateMinutes > 0
      ? 'LATE'
      : 'EARLY_EXIT';

  const record: LateEarlyViolation = {
    id,
    employeeId: params.employeeId,
    employeeName: params.employeeName,
    branchId: params.branchId,
    branchName: params.branchName,
    department: params.department,
    attendanceDate: params.attendanceDate,
    shiftTiming: params.shiftTiming,
    actualCheckIn: params.actualCheckIn,
    actualCheckOut: params.actualCheckOut,
    lateMinutes: params.lateMinutes,
    earlyExitMinutes: params.earlyExitMinutes,
    violationType,
    employeeExplanation: existing?.employeeExplanation || '',
    hrRemarks: existing?.hrRemarks || '',
    approvalStatus: existing?.approvalStatus || 'PENDING',
    reviewedBy: existing?.reviewedBy,
    reviewedAt: existing?.reviewedAt,
  };

  writeJson(HR_ATT_KEYS.LATE_EARLY, [record, ...list.filter((v) => v.id !== id)]);
  void upsertCloudDoc('hr_att_late_early', id, record);
}

export function getLateEarlyViolations(options?: {
  branchId?: string | null;
  status?: string | null;
  actorRole?: UserRole | string | null;
}): LateEarlyViolation[] {
  ensureInitialCloudPull();
  const stored = readJson<LateEarlyViolation[]>(HR_ATT_KEYS.LATE_EARLY, []);
  const byId = new Map(stored.map((v) => [v.id, v]));

  // Derive any live violations from recent 30-day attendance register if not stored yet
  const today = getISTTodayDateStr();
  const monthStart = `${today.slice(0, 7)}-01`;
  const regRows = getDailyAttendanceRegister({
    dateFrom: monthStart,
    dateTo: today,
    branchId: options?.branchId,
    actorRole: options?.actorRole,
  });

  for (const r of regRows) {
    if (r.lateMinutes > 0 || r.earlyExitMinutes > 0) {
      const id = `LE-${r.employeeId}-${r.attendanceDate}`;
      if (!byId.has(id)) {
        byId.set(id, {
          id,
          employeeId: r.employeeId,
          employeeName: r.employeeName,
          branchId: r.branchId,
          branchName: r.branchName,
          department: r.department,
          attendanceDate: r.attendanceDate,
          shiftTiming: `${r.expectedCheckIn} - ${r.expectedCheckOut}`,
          actualCheckIn: r.actualCheckIn,
          actualCheckOut: r.actualCheckOut,
          lateMinutes: r.lateMinutes,
          earlyExitMinutes: r.earlyExitMinutes,
          violationType:
            r.lateMinutes > 0 && r.earlyExitMinutes > 0
              ? 'BOTH'
              : r.lateMinutes > 0
              ? 'LATE'
              : 'EARLY_EXIT',
          employeeExplanation: r.hrRemarks || '',
          hrRemarks: '',
          approvalStatus: r.verificationStatus === 'REGULARIZED' ? 'REGULARIZED' : 'PENDING',
        });
      }
    }
  }

  let items = Array.from(byId.values()).sort((a, b) =>
    b.attendanceDate.localeCompare(a.attendanceDate)
  );
  if (!canActorViewAdminProfiles(options?.actorRole)) {
    const knownAdmins = collectKnownAdminIds();
    items = items.filter((v) => !isProtectedAdminEmployeeId(v.employeeId, knownAdmins));
  }
  if (options?.branchId && options.branchId !== 'all') {
    items = items.filter((v) => matchBranchId(options.branchId!, v.branchId));
  }
  if (options?.status && options.status !== 'all') {
    items = items.filter((v) => v.approvalStatus === options.status);
  }
  return items;
}

export function reviewLateEarlyViolation(
  params: {
    violation: LateEarlyViolation;
    decision: 'APPROVED' | 'REGULARIZED' | 'REJECTED';
    hrRemarks: string;
  },
  actor: AuthUser
): LateEarlyViolation {
  if (!params.hrRemarks.trim()) {
    throw new Error('HR remarks are required when reviewing a violation.');
  }
  const list = readJson<LateEarlyViolation[]>(HR_ATT_KEYS.LATE_EARLY, []);
  const nowIso = new Date().toISOString();
  const updated: LateEarlyViolation = {
    ...params.violation,
    approvalStatus: params.decision,
    hrRemarks: params.hrRemarks.trim(),
    reviewedBy: actor.displayName || actor.uid,
    reviewedAt: nowIso,
  };
  writeJson(HR_ATT_KEYS.LATE_EARLY, [updated, ...list.filter((v) => v.id !== updated.id)]);
  void upsertCloudDoc('hr_att_late_early', updated.id, updated);

  if (params.decision === 'REGULARIZED' || params.decision === 'APPROVED') {
    const storedMap = readJson<Record<string, StoredHRAttendanceRecord>>(HR_ATT_KEYS.RECORDS, {});
    const key = `${updated.employeeId}_${updated.attendanceDate}`;
    const prevRec = storedMap[key];
    storedMap[key] = {
      ...(prevRec || {
        id: key,
        employeeId: updated.employeeId,
        employeeName: updated.employeeName,
        branchId: updated.branchId,
        branchName: updated.branchName,
        attendanceDate: updated.attendanceDate,
      }),
      verificationStatus: 'REGULARIZED',
      hrRemarks: updated.hrRemarks,
      updatedAt: nowIso,
    };
    writeJson(HR_ATT_KEYS.RECORDS, storedMap);
  }

  appendAuditEntry(
    actor,
    `LATE_EARLY_${params.decision}`,
    updated.id,
    params.violation,
    updated,
    params.hrRemarks.trim(),
    {
      employeeId: updated.employeeId,
      employeeName: updated.employeeName,
      attendanceDate: updated.attendanceDate,
    }
  );
  notifyAttendanceSubscribers();
  return updated;
}

// ── Overtime Management ──

function createAutoOvertimeRecord(params: {
  employeeId: string;
  employeeName: string;
  branchId: string;
  branchName: string;
  department: string;
  attendanceDate: string;
  workedMinutes: number;
  shiftMinutes: number;
  overtimeMinutes: number;
  policyEligible: boolean;
}): void {
  const list = readJson<OvertimeRecord[]>(HR_ATT_KEYS.OVERTIME, []);
  const id = `OT-${params.employeeId}-${params.attendanceDate}`;
  if (list.some((o) => o.id === id)) return;
  const item: OvertimeRecord = {
    id,
    ...params,
    approvedMinutes: 0,
    reason: 'Auto-detected overtime beyond assigned shift schedule',
    status: 'PENDING',
    createdAt: new Date().toISOString(),
  };
  writeJson(HR_ATT_KEYS.OVERTIME, [item, ...list]);
  void upsertCloudDoc('hr_att_overtime', id, item);
  appendDeduplicatedNotification({
    dedupeKey: `OT:${params.employeeId}:${params.attendanceDate}`,
    eventType: 'OVERTIME_REQUEST',
    employeeId: params.employeeId,
    employeeName: params.employeeName,
    branchId: params.branchId,
    title: `Overtime Request: ${params.employeeName}`,
    message: `${params.overtimeMinutes}m overtime detected on ${params.attendanceDate}.`,
    targetPath: '/employee-management/overtime',
    severity: 'INFO',
  });
}

export function getOvertimeRecords(options?: {
  branchId?: string | null;
  status?: string | null;
  actorRole?: UserRole | string | null;
}): OvertimeRecord[] {
  ensureInitialCloudPull();
  let items = readJson<OvertimeRecord[]>(HR_ATT_KEYS.OVERTIME, []).sort((a, b) =>
    b.attendanceDate.localeCompare(a.attendanceDate)
  );
  if (!canActorViewAdminProfiles(options?.actorRole)) {
    const knownAdmins = collectKnownAdminIds();
    items = items.filter((o) => !isProtectedAdminEmployeeId(o.employeeId, knownAdmins));
  }
  if (options?.branchId && options.branchId !== 'all') {
    items = items.filter((o) => matchBranchId(options.branchId!, o.branchId));
  }
  if (options?.status && options.status !== 'all') {
    items = items.filter((o) => o.status === options.status);
  }
  return items;
}

export function submitOvertimeRequest(
  params: {
    employeeId: string;
    employeeName: string;
    branchId: string;
    branchName: string;
    department: string;
    attendanceDate: string;
    workedMinutes: number;
    shiftMinutes: number;
    overtimeMinutes: number;
    reason: string;
  },
  actor: AuthUser
): OvertimeRecord {
  if (params.overtimeMinutes <= 0 || !params.reason.trim()) {
    throw new Error('Valid overtime minutes and reason are required.');
  }
  const shift = resolveEffectiveShift(params.employeeId, params.attendanceDate, params.branchId, params.department);
  const list = readJson<OvertimeRecord[]>(HR_ATT_KEYS.OVERTIME, []);
  const id = `OT-${params.employeeId}-${params.attendanceDate}`;
  const item: OvertimeRecord = {
    id,
    ...params,
    approvedMinutes: 0,
    policyEligible: shift.overtimeEligible,
    status: 'PENDING',
    createdAt: new Date().toISOString(),
  };
  writeJson(HR_ATT_KEYS.OVERTIME, [item, ...list.filter((o) => o.id !== id)]);
  void upsertCloudDoc('hr_att_overtime', id, item);
  appendDeduplicatedNotification({
    dedupeKey: `OT:${params.employeeId}:${params.attendanceDate}`,
    eventType: 'OVERTIME_REQUEST',
    employeeId: params.employeeId,
    employeeName: params.employeeName,
    branchId: params.branchId,
    title: `Overtime Request: ${params.employeeName}`,
    message: `${params.overtimeMinutes}m overtime submitted for ${params.attendanceDate}.`,
    targetPath: '/employee-management/overtime',
    severity: 'INFO',
  });
  appendAuditEntry(actor, 'SUBMIT_OVERTIME', id, null, item, params.reason, {
    employeeId: params.employeeId,
    employeeName: params.employeeName,
    attendanceDate: params.attendanceDate,
  });
  notifyAttendanceSubscribers();
  return item;
}

export function reviewOvertimeRequest(
  params: {
    overtimeId: string;
    decision: 'APPROVED' | 'REJECTED';
    approvedMinutes?: number;
    hrRemarks: string;
  },
  actor: AuthUser
): OvertimeRecord {
  const list = readJson<OvertimeRecord[]>(HR_ATT_KEYS.OVERTIME, []);
  const existing = list.find((o) => o.id === params.overtimeId);
  if (!existing) throw new Error('Overtime request not found.');
  if (params.decision === 'APPROVED' && !existing.policyEligible) {
    throw new Error('Assigned shift policy does not permit overtime.');
  }
  if (!params.hrRemarks.trim()) {
    throw new Error('HR remarks are required for overtime decision.');
  }

  const nowIso = new Date().toISOString();
  const updated: OvertimeRecord = {
    ...existing,
    status: params.decision,
    approvedMinutes:
      params.decision === 'APPROVED'
        ? Math.max(0, Number(params.approvedMinutes ?? existing.overtimeMinutes))
        : 0,
    reviewedBy: actor.displayName || actor.uid,
    reviewedAt: nowIso,
    hrRemarks: params.hrRemarks.trim(),
  };

  writeJson(HR_ATT_KEYS.OVERTIME, [updated, ...list.filter((o) => o.id !== updated.id)]);
  void upsertCloudDoc('hr_att_overtime', updated.id, updated);
  appendAuditEntry(actor, `OVERTIME_${params.decision}`, updated.id, existing, updated, params.hrRemarks.trim(), {
    employeeId: existing.employeeId,
    employeeName: existing.employeeName,
    attendanceDate: existing.attendanceDate,
  });
  notifyAttendanceSubscribers();
  return updated;
}

// ── Attendance Correction Requests ──

export function getCorrectionRequests(actorRole?: UserRole | string | null): AttendanceCorrectionRequest[] {
  ensureInitialCloudPull();
  const list = readJson<AttendanceCorrectionRequest[]>(HR_ATT_KEYS.CORRECTIONS, []).sort((a, b) =>
    b.requestedAt.localeCompare(a.requestedAt)
  );
  if (canActorViewAdminProfiles(actorRole)) return list;
  const knownAdmins = collectKnownAdminIds();
  return list.filter((c) => !isProtectedAdminEmployeeId(c.employeeId, knownAdmins));
}

export function submitCorrectionRequest(
  params: {
    employeeId: string;
    employeeName: string;
    branchId: string;
    branchName: string;
    department: string;
    attendanceDate: string;
    correctionType: CorrectionRequestType;
    requestedCheckIn?: string;
    requestedCheckOut?: string;
    requestedStatus?: AttendancePrimaryStatus;
    reason: string;
    attachmentUrl?: string;
    attachmentName?: string;
  },
  actor: AuthUser
): AttendanceCorrectionRequest {
  if (!params.attendanceDate || !params.reason.trim()) {
    throw new Error('Attendance date and correction reason are required.');
  }

  const currentRow = getDailyAttendanceRegister({
    date: params.attendanceDate,
    actorRole: 'admin',
  }).find((r) => matchesEmployee({ id: params.employeeId, employeeId: params.employeeId, name: params.employeeName } as any, r.employeeId, r.employeeName));

  const id = `COR-${params.employeeId}-${params.attendanceDate}-${Date.now()}`;
  const reqItem: AttendanceCorrectionRequest = {
    id,
    employeeId: params.employeeId,
    employeeName: params.employeeName,
    branchId: params.branchId,
    branchName: params.branchName,
    department: params.department,
    attendanceDate: params.attendanceDate,
    correctionType: params.correctionType,
    requestedCheckIn: params.requestedCheckIn,
    requestedCheckOut: params.requestedCheckOut,
    requestedStatus: params.requestedStatus || 'Present',
    originalSnapshot: {
      primaryStatus: currentRow?.primaryStatus,
      actualCheckIn: currentRow?.actualCheckIn,
      actualCheckOut: currentRow?.actualCheckOut,
      totalWorkingMinutes: currentRow?.totalWorkingMinutes,
    },
    reason: params.reason.trim(),
    attachmentUrl: params.attachmentUrl,
    attachmentName: params.attachmentName,
    status: 'PENDING',
    requestedAt: new Date().toISOString(),
  };

  const all = readJson<AttendanceCorrectionRequest[]>(HR_ATT_KEYS.CORRECTIONS, []);
  writeJson(HR_ATT_KEYS.CORRECTIONS, [reqItem, ...all]);
  void upsertCloudDoc('hr_att_corrections', id, reqItem);

  appendDeduplicatedNotification({
    dedupeKey: `CORR:${id}`,
    eventType: 'CORRECTION_REQUEST',
    employeeId: params.employeeId,
    employeeName: params.employeeName,
    branchId: params.branchId,
    title: `Correction Request: ${params.employeeName}`,
    message: `${params.correctionType.replace(/_/g, ' ')} on ${params.attendanceDate}`,
    targetPath: '/employee-management/attendance-corrections',
    severity: 'WARNING',
  });

  appendAuditEntry(actor, 'SUBMIT_CORRECTION', id, reqItem.originalSnapshot, reqItem, params.reason, {
    employeeId: params.employeeId,
    employeeName: params.employeeName,
    attendanceDate: params.attendanceDate,
  });

  notifyAttendanceSubscribers();
  return reqItem;
}

export function reviewCorrectionRequest(
  params: {
    correctionId: string;
    decision: 'APPROVED' | 'REJECTED' | 'INFO_REQUESTED';
    hrRemarks: string;
  },
  actor: AuthUser
): AttendanceCorrectionRequest {
  const list = readJson<AttendanceCorrectionRequest[]>(HR_ATT_KEYS.CORRECTIONS, []);
  const existing = list.find((c) => c.id === params.correctionId);
  if (!existing) throw new Error('Correction request not found.');
  if ((params.decision === 'REJECTED' || params.decision === 'INFO_REQUESTED') && !params.hrRemarks.trim()) {
    throw new Error('HR remarks are required when rejecting or requesting additional information.');
  }

  const nowIso = new Date().toISOString();
  const updatedCorr: AttendanceCorrectionRequest = {
    ...existing,
    status: params.decision,
    reviewedBy: actor.displayName || actor.uid,
    reviewedAt: nowIso,
    hrRemarks: params.hrRemarks.trim() || `Decision: ${params.decision}`,
  };

  writeJson(HR_ATT_KEYS.CORRECTIONS, [updatedCorr, ...list.filter((c) => c.id !== updatedCorr.id)]);
  void upsertCloudDoc('hr_att_corrections', updatedCorr.id, updatedCorr);

  if (params.decision === 'APPROVED') {
    const toIso = (val?: string) => {
      if (!val) return undefined;
      if (val.includes('T')) return val;
      return `${existing.attendanceDate}T${val.length === 5 ? `${val}:00` : val}+05:30`;
    };
    const storedRec = saveHRManualAttendance(
      {
        employeeId: existing.employeeId,
        employeeName: existing.employeeName,
        branchId: existing.branchId,
        branchName: existing.branchName,
        department: existing.department,
        attendanceDate: existing.attendanceDate,
        actualCheckIn: toIso(existing.requestedCheckIn) ?? existing.originalSnapshot.actualCheckIn ?? null,
        actualCheckOut: toIso(existing.requestedCheckOut) ?? existing.originalSnapshot.actualCheckOut ?? null,
        status: existing.requestedStatus || 'Present',
        source: 'HR_MANUAL',
        remarks: params.hrRemarks.trim() || `Approved correction (${existing.correctionType})`,
        reopenAuthorized: true,
      },
      actor
    );
    const storedMap = readJson<Record<string, StoredHRAttendanceRecord>>(HR_ATT_KEYS.RECORDS, {});
    if (storedMap[storedRec.id]) {
      storedMap[storedRec.id].verificationStatus = 'REGULARIZED';
      writeJson(HR_ATT_KEYS.RECORDS, storedMap);
      void upsertCloudDoc('hr_att_records', storedRec.id, storedMap[storedRec.id]);
    }
  } else {
    appendAuditEntry(
      actor,
      `CORRECTION_${params.decision}`,
      updatedCorr.id,
      existing,
      updatedCorr,
      params.hrRemarks.trim(),
      {
        employeeId: existing.employeeId,
        employeeName: existing.employeeName,
        attendanceDate: existing.attendanceDate,
      }
    );
  }

  notifyAttendanceSubscribers();
  return updatedCorr;
}

// ── Monthly Attendance Matrix, Period Locks & Payroll Integration ──

export function buildMonthlyAttendanceMatrix(
  periodYYYYMM: string,
  options?: { branchId?: string | null; department?: string | null; search?: string | null; actorRole?: UserRole | string | null }
): { dates: string[]; rows: MonthlyMatrixEmployeeRow[] } {
  const dates = getMonthDates(periodYYYYMM);
  if (dates.length === 0) return { dates: [], rows: [] };

  const todayStr = getISTTodayDateStr();
  const startDate = dates[0];
  const endDate = dates[dates.length - 1];
  const employees = getActiveAttendanceEmployees(options?.actorRole, {
    branchId: options?.branchId,
    department: options?.department,
  });

  const regRows = getDailyAttendanceRegister({
    dateFrom: startDate,
    dateTo: endDate,
    branchId: options?.branchId,
    department: options?.department,
    actorRole: options?.actorRole,
  });

  const regByKey = new Map<string, UnifiedAttendanceRow>();
  for (const r of regRows) {
    regByKey.set(`${r.employeeId}_${r.attendanceDate}`, r);
  }

  const approvedLeaves = getStoredLeaveRequests().filter((l) => l.status === 'APPROVED');
  const approvedOtMap = new Map<string, OvertimeRecord>();
  for (const ot of getOvertimeRecords({ actorRole: options?.actorRole })) {
    if (ot.status === 'APPROVED' && ot.attendanceDate.startsWith(periodYYYYMM)) {
      approvedOtMap.set(`${ot.employeeId}_${ot.attendanceDate}`, ot);
    }
  }

  let rows: MonthlyMatrixEmployeeRow[] = employees.map((emp) => {
    const policy = getAttendancePolicy(emp.branchId);
    const dayCodes: Record<string, MonthlyDayAbbreviation> = {};
    let scheduledWorkingDays = 0;
    let presentDays = 0;
    let absentDays = 0;
    let paidLeaveDays = 0;
    let unpaidLeaveDays = 0;
    let halfDays = 0;
    let approvedOtMins = 0;
    let totalWorkMins = 0;
    let lateCount = 0;
    let earlyExitCount = 0;

    for (const dStr of dates) {
      const row = regByKey.get(`${emp.employeeId}_${dStr}`);
      if (!row) {
        dayCodes[dStr] = '-';
        continue;
      }

      totalWorkMins += row.totalWorkingMinutes;
      if (row.lateMinutes > 0) lateCount++;
      if (row.earlyExitMinutes > 0) earlyExitCount++;
      const ot = approvedOtMap.get(`${emp.employeeId}_${dStr}`);
      if (ot) approvedOtMins += ot.approvedMinutes;

      if (row.primaryStatus === 'Holiday') {
        dayCodes[dStr] = 'H';
        continue;
      }
      if (row.primaryStatus === 'Week Off') {
        dayCodes[dStr] = 'WO';
        continue;
      }

      scheduledWorkingDays++;
      if (dStr > todayStr) {
        dayCodes[dStr] = '-';
        continue;
      }

      if (row.workMode === 'WFH' && (row.primaryStatus === 'Present' || row.primaryStatus === 'Working')) {
        dayCodes[dStr] = 'WFH';
        presentDays += 1;
      } else if (row.primaryStatus === 'Present' || row.primaryStatus === 'Working' || row.primaryStatus === 'Late') {
        dayCodes[dStr] = 'P';
        presentDays += 1;
      } else if (row.primaryStatus === 'Missing Check-out') {
        dayCodes[dStr] = 'MC';
        presentDays += 1; // Present at workplace pending checkout completion
      } else if (row.primaryStatus === 'Half Day') {
        dayCodes[dStr] = 'HD';
        halfDays += 1;
      } else if (row.primaryStatus === 'On Leave') {
        dayCodes[dStr] = 'L';
        const leave = approvedLeaves.find(
          (l) =>
            l.startDate <= dStr &&
            l.endDate >= dStr &&
            matchesEmployee(emp, l.employeeId || l.userUid, l.employeeName)
        );
        if (leave && !isPaidLeaveType(leave)) {
          unpaidLeaveDays += 1;
        } else {
          paidLeaveDays += 1;
        }
      } else if (row.primaryStatus === 'Absent') {
        dayCodes[dStr] = 'A';
        absentDays += 1;
      } else {
        dayCodes[dStr] = '-';
      }
    }

    // Do NOT deduct for late arrival unless explicit authorized policy permits it
    const policyLateLop = policy.allowAutoLateDeduction ? Math.floor(lateCount / 3) * 0.5 : 0;
    const rawLop = absentDays + unpaidLeaveDays + halfDays * 0.5 + policyLateLop;
    const payableDays = Math.max(0, Math.round((dates.length - rawLop) * 100) / 100);
    const lopDays = Math.round(rawLop * 100) / 100;
    const attendancePercentage =
      scheduledWorkingDays > 0
        ? Math.min(100, Math.round(((presentDays + halfDays * 0.5 + paidLeaveDays) / scheduledWorkingDays) * 1000) / 10)
        : 0;

    return {
      employeeId: emp.employeeId,
      employeeCode: emp.employeeId,
      employeeName: emp.name,
      department: emp.department,
      designation: emp.designation,
      branchId: emp.branchId,
      branchName: emp.branchName,
      dayCodes,
      scheduledWorkingDays,
      presentDays,
      absentDays,
      paidLeaveDays,
      unpaidLeaveDays,
      halfDays,
      payableDays,
      overtimeHours: Math.round((approvedOtMins / 60) * 100) / 100,
      lopDays,
      totalWorkingHours: Math.round((totalWorkMins / 60) * 100) / 100,
      lateCount,
      earlyExitCount,
      attendancePercentage,
    };
  });

  if (options?.search && options.search.trim()) {
    const q = options.search.trim().toLowerCase();
    rows = rows.filter(
      (r) =>
        r.employeeName.toLowerCase().includes(q) ||
        r.employeeCode.toLowerCase().includes(q) ||
        r.branchName.toLowerCase().includes(q) ||
        r.department.toLowerCase().includes(q)
    );
  }

  return { dates, rows };
}

export function getMonthlyLockStatus(period: string): MonthlyAttendancePeriodLock {
  ensureInitialCloudPull();
  const locks = readJson<MonthlyAttendancePeriodLock[]>(HR_ATT_KEYS.PERIOD_LOCKS, []);
  return locks.find((l) => l.period === period) || { period, status: 'DRAFT' };
}

export function reviewAndFinalizeMonthlyAttendance(
  params: { period: string; action: 'REVIEW' | 'APPROVE' | 'LOCK' | 'REOPEN'; reason?: string },
  actor: AuthUser
): MonthlyAttendancePeriodLock {
  const locks = readJson<MonthlyAttendancePeriodLock[]>(HR_ATT_KEYS.PERIOD_LOCKS, []);
  const prev = locks.find((l) => l.period === params.period) || {
    period: params.period,
    status: 'DRAFT' as const,
  };
  if (params.action === 'REOPEN' && !params.reason?.trim()) {
    throw new Error('Authorization reason is required to reopen a finalized/locked attendance period.');
  }
  const nowIso = new Date().toISOString();
  const actorName = actor.displayName || actor.uid;

  const next: MonthlyAttendancePeriodLock = {
    ...prev,
    period: params.period,
    status:
      params.action === 'REVIEW'
        ? 'REVIEWED'
        : params.action === 'APPROVE'
        ? 'APPROVED'
        : params.action === 'LOCK'
        ? 'LOCKED'
        : 'DRAFT',
    reviewedBy: params.action === 'REVIEW' ? actorName : prev.reviewedBy,
    reviewedAt: params.action === 'REVIEW' ? nowIso : prev.reviewedAt,
    approvedBy: params.action === 'APPROVE' ? actorName : prev.approvedBy,
    approvedAt: params.action === 'APPROVE' ? nowIso : prev.approvedAt,
    lockedBy: params.action === 'LOCK' ? actorName : undefined,
    lockedAt: params.action === 'LOCK' ? nowIso : undefined,
    reopenReason: params.action === 'REOPEN' ? params.reason?.trim() : prev.reopenReason,
  };

  writeJson(HR_ATT_KEYS.PERIOD_LOCKS, [next, ...locks.filter((l) => l.period !== params.period)]);
  void upsertCloudDoc('hr_att_period_locks', params.period, next);

  appendAuditEntry(
    actor,
    `MONTHLY_ATTENDANCE_${next.status}`,
    params.period,
    prev,
    next,
    params.reason?.trim() || `Monthly attendance ${next.status.toLowerCase()} for ${params.period}`
  );
  notifyAttendanceSubscribers();
  return next;
}

export function getPayrollAttendanceSummariesForPeriod(
  period: string,
  actorRole?: UserRole | string | null
): PayrollAttendanceSummary[] {
  const { rows } = buildMonthlyAttendanceMatrix(period, { actorRole });
  const lock = getMonthlyLockStatus(period);
  return rows.map((r) => ({
    employeeId: r.employeeId,
    employeeName: r.employeeName,
    branchId: r.branchId,
    period,
    totalWorkingDays: r.scheduledWorkingDays,
    scheduledWorkingDays: r.scheduledWorkingDays,
    presentDays: r.presentDays,
    paidLeaveDays: r.paidLeaveDays,
    unpaidLeaveDays: r.unpaidLeaveDays,
    halfDays: r.halfDays,
    approvedOvertimeHours: r.overtimeHours,
    payableDays: r.payableDays,
    lopDays: r.lopDays,
    periodLockStatus: lock.status,
  }));
}

// ── Individual Employee Attendance Profile ──

export function getEmployeeMonthlyProfile(
  employeeId: string,
  periodYYYYMM: string,
  actorRole?: UserRole | string | null
): {
  employee: HRAttendanceEmployeeSummary | null;
  dailyRows: UnifiedAttendanceRow[];
  summary: MonthlyMatrixEmployeeRow | null;
  corrections: AttendanceCorrectionRequest[];
  overtime: OvertimeRecord[];
} {
  const employees = getActiveAttendanceEmployees(actorRole);
  const employee =
    employees.find(
      (e) =>
        normalizeEmpToken(e.employeeId) === normalizeEmpToken(employeeId) ||
        normalizeEmpToken(e.id) === normalizeEmpToken(employeeId)
    ) || null;

  if (!employee) {
    return { employee: null, dailyRows: [], summary: null, corrections: [], overtime: [] };
  }

  const dates = getMonthDates(periodYYYYMM);
  const dailyRows = dates.length
    ? getDailyAttendanceRegister({
        dateFrom: dates[0],
        dateTo: dates[dates.length - 1],
        actorRole,
      }).filter((r) => matchesEmployee(employee, r.employeeId, r.employeeName))
    : [];

  const matrix = buildMonthlyAttendanceMatrix(periodYYYYMM, { actorRole });
  const summary =
    matrix.rows.find((r) => matchesEmployee(employee, r.employeeId, r.employeeName)) || null;

  const corrections = getCorrectionRequests(actorRole).filter((c) =>
    matchesEmployee(employee, c.employeeId, c.employeeName)
  );
  const overtime = getOvertimeRecords({ actorRole }).filter((o) =>
    matchesEmployee(employee, o.employeeId, o.employeeName)
  );

  return { employee, dailyRows, summary, corrections, overtime };
}
