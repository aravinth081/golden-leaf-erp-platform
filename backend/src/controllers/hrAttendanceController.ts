// ──────────────────────────────────────────────────
// Golden Leaf Finance — Enterprise HR Employee Attendance Controller
// Authoritative Server-Side Attendance Engine, SSE Live Sync,
// Shift/Overtime/Correction/Policy/Payroll Integration & Audit Trail
// ──────────────────────────────────────────────────

import { Response } from 'express';
import { AuthenticatedRequest, isBackendAdminRole } from '../middleware/authMiddleware';

export interface BackendShift {
  id: string;
  name: string;
  code: string;
  shiftType: 'REGULAR' | 'ROTATIONAL' | 'NIGHT' | 'FLEXIBLE' | 'SPLIT';
  startTime: string; // HH:mm (Asia/Kolkata)
  endTime: string;   // HH:mm
  isOvernight: boolean;
  graceMinutes: number;
  breakMinutes: number;
  halfDayThresholdMinutes: number;
  fullDayThresholdMinutes: number;
  overtimeEligible: boolean;
  overtimeThresholdMinutes: number;
  weeklyOffDays: string[]; // ['SUN']
  branchId?: string | null;
  department?: string | null;
  isActive: boolean;
  createdBy: string;
  updatedAt: string;
}

export interface BackendShiftAssignment {
  id: string;
  employeeId: string;
  shiftId: string;
  branchId?: string | null;
  department?: string | null;
  effectiveFrom: string; // YYYY-MM-DD
  effectiveTo?: string | null;
  assignedBy: string;
  updatedAt: string;
}

export interface BackendHoliday {
  id: string;
  holidayDate: string; // YYYY-MM-DD
  name: string;
  branchId?: string | null;
  holidayType: 'PUBLIC' | 'COMPANY' | 'OPTIONAL' | 'REGIONAL';
  createdBy: string;
}

export interface BackendPolicy {
  id: string;
  branchId?: string | null;
  timezone: string;
  cutoffMinutesAfterShiftStart: number;
  graceMinutes: number;
  markAbsentAfterCutoff: boolean;
  allowAutoLateDeduction: boolean;
  lateDeductionRule: string;
  halfDayHours: number;
  fullDayHours: number;
  overtimeMultiplier: number;
  updatedBy: string;
  updatedAt: string;
}

export interface BackendSessionBreak {
  id: string;
  startAt: string;
  endAt?: string;
  durationMinutes: number;
}

export interface BackendAttendanceSession {
  id: string;
  attendanceRecordId: string;
  employeeId: string;
  attendanceDate: string;
  sessionIndex: number;
  checkInAt: string;
  checkOutAt?: string;
  breaks: BackendSessionBreak[];
  totalBreakMinutes: number;
  workMinutes: number;
  source: string;
  workMode: 'OFFICE' | 'FIELD' | 'WFH';
  locationData?: { lat?: number; lng?: number; address?: string; withinGeofence?: boolean };
  deviceInfo?: { userAgent?: string; deviceLabel?: string };
}

export interface BackendAttendanceRecord {
  id: string;
  employeeId: string;
  employeeName: string;
  department: string;
  designation: string;
  branchId: string;
  branchName: string;
  reportingManager?: string;
  shiftId: string;
  shiftName: string;
  attendanceDate: string; // YYYY-MM-DD
  expectedCheckIn: string;
  actualCheckIn?: string;
  expectedCheckOut: string;
  actualCheckOut?: string;
  breakMinutes: number;
  totalWorkMinutes: number;
  lateMinutes: number;
  earlyExitMinutes: number;
  overtimeMinutes: number;
  primaryStatus:
    | 'Present'
    | 'Absent'
    | 'Late'
    | 'On Leave'
    | 'Half Day'
    | 'Holiday'
    | 'Week Off'
    | 'Working'
    | 'Not Yet Checked In'
    | 'Missing Check-out';
  secondaryStatuses: string[];
  attendanceSource: string;
  workMode: 'OFFICE' | 'FIELD' | 'WFH';
  verificationStatus: 'UNVERIFIED' | 'VERIFIED' | 'FLAGGED' | 'REGULARIZED';
  hrRemarks?: string;
  locationData?: { lat?: number; lng?: number; address?: string; withinGeofence?: boolean };
  deviceInfo?: { userAgent?: string; deviceLabel?: string };
  updatedAt: string;
}

export interface BackendCorrectionRequest {
  id: string;
  employeeId: string;
  employeeName: string;
  branchId: string;
  department: string;
  attendanceDate: string;
  correctionType:
    | 'MISSING_CHECK_IN'
    | 'MISSING_CHECK_OUT'
    | 'INCORRECT_TIME'
    | 'INCORRECT_STATUS'
    | 'DEVICE_CONNECTIVITY';
  requestedCheckIn?: string;
  requestedCheckOut?: string;
  requestedStatus?: string;
  originalSnapshot: Record<string, unknown>;
  reason: string;
  attachmentUrl?: string;
  status: 'PENDING' | 'APPROVED' | 'REJECTED' | 'INFO_REQUESTED';
  requestedAt: string;
  reviewedBy?: string;
  reviewedAt?: string;
  hrRemarks?: string;
}

export interface BackendOvertimeRequest {
  id: string;
  employeeId: string;
  employeeName: string;
  branchId: string;
  department: string;
  attendanceDate: string;
  workedMinutes: number;
  shiftMinutes: number;
  overtimeMinutes: number;
  approvedMinutes: number;
  policyEligible: boolean;
  reason: string;
  status: 'PENDING' | 'APPROVED' | 'REJECTED';
  reviewedBy?: string;
  reviewedAt?: string;
  hrRemarks?: string;
  createdAt: string;
}

export interface BackendMonthlySummary {
  id: string;
  period: string;
  employeeId: string;
  employeeName: string;
  branchId: string;
  scheduledWorkingDays: number;
  presentDays: number;
  absentDays: number;
  paidLeaveDays: number;
  unpaidLeaveDays: number;
  halfDays: number;
  approvedOvertimeHours: number;
  payableDays: number;
  lopDays: number;
  lockStatus: 'DRAFT' | 'REVIEWED' | 'APPROVED' | 'LOCKED';
  reviewedBy?: string;
  approvedBy?: string;
  lockedBy?: string;
  updatedAt: string;
}

export interface BackendNotification {
  id: string;
  dedupeKey: string;
  eventType: string;
  employeeId?: string;
  employeeName?: string;
  branchId?: string;
  title: string;
  message: string;
  targetPath: string;
  severity: 'INFO' | 'WARNING' | 'CRITICAL';
  isRead: boolean;
  createdAt: string;
}

export interface BackendAuditLog {
  id: string;
  timestamp: string;
  actorId: string;
  actorRole: string;
  action: string;
  entityId: string;
  previousValue: unknown;
  updatedValue: unknown;
  reason: string;
}

// ── Authoritative Server Stores (backed cleanly until connected to SQL pool) ──
const shiftStore = new Map<string, BackendShift>();
const assignmentStore = new Map<string, BackendShiftAssignment>();
const holidayStore = new Map<string, BackendHoliday>();
const policyStore = new Map<string, BackendPolicy>();
const recordStore = new Map<string, BackendAttendanceRecord>();
const sessionStore = new Map<string, BackendAttendanceSession[]>();
const correctionStore = new Map<string, BackendCorrectionRequest>();
const overtimeStore = new Map<string, BackendOvertimeRequest>();
const monthlySummaryStore = new Map<string, BackendMonthlySummary>();
const notificationStore = new Map<string, BackendNotification>();
const auditLogStore: BackendAuditLog[] = [];
const sseClients = new Set<Response>();

// Seed default policy + default company shift (system config only — NO dummy employees)
shiftStore.set('SHF-DEFAULT', {
  id: 'SHF-DEFAULT',
  name: 'Standard Branch Shift',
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
  updatedAt: new Date().toISOString(),
});

policyStore.set('POLICY-DEFAULT', {
  id: 'POLICY-DEFAULT',
  branchId: null,
  timezone: 'Asia/Kolkata',
  cutoffMinutesAfterShiftStart: 60,
  graceMinutes: 15,
  markAbsentAfterCutoff: true,
  allowAutoLateDeduction: false,
  lateDeductionRule: 'No automatic financial deduction without explicit policy authorization',
  halfDayHours: 4,
  fullDayHours: 8,
  overtimeMultiplier: 1.5,
  updatedBy: 'SYSTEM',
  updatedAt: new Date().toISOString(),
});

function broadcastEvent(event: string, payload: unknown): void {
  const frame = `event: ${event}\ndata: ${JSON.stringify({ timestamp: new Date().toISOString(), payload })}\n\n`;
  for (const res of sseClients) {
    try {
      res.write(frame);
    } catch {
      sseClients.delete(res);
    }
  }
}

function getISTDateString(d: Date = new Date()): string {
  return d.toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' }); // YYYY-MM-DD
}

function parseMinutesOfDay(hhmm: string): number {
  const [h, m] = hhmm.split(':').map((n) => parseInt(n, 10));
  if (Number.isNaN(h) || Number.isNaN(m)) return 570; // 09:30
  return h * 60 + m;
}

function getMinutesOfDayInIST(iso: string): number {
  const d = new Date(iso);
  const parts = d
    .toLocaleTimeString('en-GB', {
      timeZone: 'Asia/Kolkata',
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
    })
    .split(':');
  return Number(parts[0]) * 60 + Number(parts[1]);
}

function resolveShiftForEmployee(employeeId: string, dateStr: string, branchId?: string): BackendShift {
  const assigns = Array.from(assignmentStore.values())
    .filter(
      (a) =>
        a.employeeId === employeeId &&
        a.effectiveFrom <= dateStr &&
        (!a.effectiveTo || a.effectiveTo >= dateStr)
    )
    .sort((a, b) => b.effectiveFrom.localeCompare(a.effectiveFrom));

  if (assigns[0]) {
    const found = shiftStore.get(assigns[0].shiftId);
    if (found) return found;
  }

  if (branchId) {
    const branchShift = Array.from(shiftStore.values()).find(
      (s) => s.branchId === branchId && s.isActive
    );
    if (branchShift) return branchShift;
  }

  return shiftStore.get('SHF-DEFAULT')!;
}

function appendNotification(input: Omit<BackendNotification, 'id' | 'isRead' | 'createdAt'>): void {
  const existing = Array.from(notificationStore.values()).find(
    (n) => n.dedupeKey === input.dedupeKey
  );
  if (existing) return;
  const id = `ATT-NTF-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
  const item: BackendNotification = {
    ...input,
    id,
    isRead: false,
    createdAt: new Date().toISOString(),
  };
  notificationStore.set(id, item);
  broadcastEvent('notification', item);
}

function appendAuditLog(entry: Omit<BackendAuditLog, 'id' | 'timestamp'>): void {
  const log: BackendAuditLog = {
    ...entry,
    id: `ATT-AUD-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    timestamp: new Date().toISOString(),
  };
  auditLogStore.unshift(log);
  if (auditLogStore.length > 2000) auditLogStore.length = 2000;
}

function isProtectedAdminPayload(empId?: string | null, role?: string | null): boolean {
  const cleanId = String(empId || '').trim().toUpperCase();
  if (
    cleanId === 'STF-001-ADMIN' ||
    cleanId === 'EMP-ADM-001' ||
    cleanId === 'STF-002-ADMIN-ARAVINTH' ||
    cleanId === 'EMP-ADM-002'
  ) {
    return true;
  }
  return isBackendAdminRole(role);
}

function isBranchScopeAllowed(req: AuthenticatedRequest, targetBranchId?: string | null): boolean {
  if (!req.user) return false;
  const normRole = String(req.user.role || '').toLowerCase();
  if (isBackendAdminRole(normRole) || normRole === 'hr_payroll_manager' || normRole === 'hr' || normRole === 'area_manager') {
    return true;
  }
  if (normRole === 'branch_manager') {
    return Boolean(req.user.branchId && targetBranchId && req.user.branchId === targetBranchId);
  }
  return true;
}

export function streamAttendanceEvents(req: AuthenticatedRequest, res: Response): void {
  res.setHeader('Content-Type', 'text/event-stream');
  res.setHeader('Cache-Control', 'no-cache, no-transform');
  res.setHeader('Connection', 'keep-alive');
  res.flushHeaders?.();

  res.write(
    `event: connected\ndata: ${JSON.stringify({
      status: 'live',
      serverTime: new Date().toISOString(),
      timezone: 'Asia/Kolkata',
    })}\n\n`
  );

  sseClients.add(res);
  const heartbeat = setInterval(() => {
    try {
      res.write(`event: heartbeat\ndata: ${JSON.stringify({ serverTime: new Date().toISOString() })}\n\n`);
    } catch {
      clearInterval(heartbeat);
      sseClients.delete(res);
    }
  }, 20000);

  req.on('close', () => {
    clearInterval(heartbeat);
    sseClients.delete(res);
  });
}

export function listRegister(req: AuthenticatedRequest, res: Response): void {
  const viewerIsAdmin = isBackendAdminRole(req.user?.role);
  const dateFilter = String(req.query.date || '').trim();
  const branchFilter = String(req.query.branchId || '').trim();
  const deptFilter = String(req.query.department || '').trim().toLowerCase();
  const statusFilter = String(req.query.status || '').trim().toLowerCase();
  const search = String(req.query.search || '').trim().toLowerCase();
  const page = Math.max(1, Number(req.query.page) || 1);
  const pageSize = Math.min(200, Math.max(1, Number(req.query.pageSize) || 50));

  let rows = Array.from(recordStore.values()).filter((r) => {
    if (!viewerIsAdmin && isProtectedAdminPayload(r.employeeId)) return false;
    if (!isBranchScopeAllowed(req, r.branchId)) return false;
    if (dateFilter && r.attendanceDate !== dateFilter) return false;
    if (branchFilter && branchFilter !== 'all' && r.branchId !== branchFilter) return false;
    if (deptFilter && deptFilter !== 'all' && r.department.toLowerCase() !== deptFilter) return false;
    if (statusFilter && statusFilter !== 'all') {
      const matchesPrimary = r.primaryStatus.toLowerCase() === statusFilter;
      const matchesSecondary = r.secondaryStatuses.some((s) => s.toLowerCase() === statusFilter);
      if (!matchesPrimary && !matchesSecondary) return false;
    }
    if (search) {
      const hit =
        r.employeeId.toLowerCase().includes(search) ||
        r.employeeName.toLowerCase().includes(search) ||
        r.branchName.toLowerCase().includes(search) ||
        r.department.toLowerCase().includes(search);
      if (!hit) return false;
    }
    return true;
  });

  rows = rows.sort((a, b) => b.attendanceDate.localeCompare(a.attendanceDate) || a.employeeName.localeCompare(b.employeeName));
  const total = rows.length;
  const start = (page - 1) * pageSize;
  const items = rows.slice(start, start + pageSize);

  res.json({
    success: true,
    serverTime: new Date().toISOString(),
    total,
    page,
    pageSize,
    records: items,
  });
}

export function performCheckIn(req: AuthenticatedRequest, res: Response): void {
  if (!req.user) {
    res.status(401).json({ success: false, error: 'Authentication required.' });
    return;
  }

  const body = req.body || {};
  const employeeId = String(body.employeeId || req.user.uid).trim();
  const employeeName = String(body.employeeName || req.user.email || 'Employee').trim();
  const branchId = String(body.branchId || req.user.branchId || 'BR-01').trim();
  const branchName = String(body.branchName || branchId).trim();
  const department = String(body.department || 'Operations').trim();
  const designation = String(body.designation || 'Staff').trim();
  const source = String(body.source || 'WEB').trim().toUpperCase();
  const workMode = (String(body.workMode || 'OFFICE').trim().toUpperCase() as 'OFFICE' | 'FIELD' | 'WFH');
  const nowIso = new Date().toISOString();
  const attendanceDate = String(body.attendanceDate || getISTDateString()).trim();

  if (isProtectedAdminPayload(employeeId, body.role)) {
    res.status(403).json({
      success: false,
      error: '403 Forbidden: Admin accounts are exempt from personal attendance check-in.',
    });
    return;
  }

  const recordId = `${employeeId}_${attendanceDate}`;
  const existingSessions = sessionStore.get(recordId) || [];
  const hasOpenSession = existingSessions.some((s) => !s.checkOutAt);
  if (hasOpenSession) {
    res.status(409).json({
      success: false,
      error: '409 Conflict: Duplicate check-in prevented. Employee already has an active open work session.',
    });
    return;
  }

  const shift = resolveShiftForEmployee(employeeId, attendanceDate, branchId);
  const existingRecord = recordStore.get(recordId);
  const firstCheckInIso = existingRecord?.actualCheckIn || nowIso;

  // Late evaluation relative to assigned shift start + grace period
  const startMin = parseMinutesOfDay(shift.startTime);
  const checkInMin = getMinutesOfDayInIST(firstCheckInIso);
  let deltaLate = checkInMin - startMin;
  if (shift.isOvernight && checkInMin < 360 && startMin >= 1080) {
    deltaLate = checkInMin + 1440 - startMin;
  }
  const lateMinutes = deltaLate > shift.graceMinutes ? deltaLate : 0;

  const newSession: BackendAttendanceSession = {
    id: `SES-${recordId}-${existingSessions.length + 1}`,
    attendanceRecordId: recordId,
    employeeId,
    attendanceDate,
    sessionIndex: existingSessions.length + 1,
    checkInAt: nowIso,
    breaks: [],
    totalBreakMinutes: 0,
    workMinutes: 0,
    source,
    workMode,
    locationData: body.locationData,
    deviceInfo: body.deviceInfo,
  };
  sessionStore.set(recordId, [...existingSessions, newSession]);

  const secondary: string[] = [];
  if (lateMinutes > 0) secondary.push('Late');
  if (workMode === 'WFH') secondary.push('WFH');
  if (workMode === 'FIELD') secondary.push('Field');

  const record: BackendAttendanceRecord = {
    id: recordId,
    employeeId,
    employeeName,
    department,
    designation,
    branchId,
    branchName,
    reportingManager: body.reportingManager,
    shiftId: shift.id,
    shiftName: shift.name,
    attendanceDate,
    expectedCheckIn: shift.startTime,
    actualCheckIn: firstCheckInIso,
    expectedCheckOut: shift.endTime,
    actualCheckOut: undefined,
    breakMinutes: existingRecord?.breakMinutes || 0,
    totalWorkMinutes: existingRecord?.totalWorkMinutes || 0,
    lateMinutes,
    earlyExitMinutes: 0,
    overtimeMinutes: 0,
    primaryStatus: 'Working',
    secondaryStatuses: secondary,
    attendanceSource: source,
    workMode,
    verificationStatus: existingRecord?.verificationStatus || 'UNVERIFIED',
    hrRemarks: body.remarks || existingRecord?.hrRemarks,
    locationData: body.locationData,
    deviceInfo: body.deviceInfo,
    updatedAt: nowIso,
  };

  recordStore.set(recordId, record);

  if (lateMinutes > 0) {
    appendNotification({
      dedupeKey: `LATE:${employeeId}:${attendanceDate}`,
      eventType: 'LATE_CHECK_IN',
      employeeId,
      employeeName,
      branchId,
      title: `Late Check-in: ${employeeName}`,
      message: `${employeeName} checked in ${lateMinutes}m late for ${shift.name}.`,
      targetPath: '/hr-attendance/late-early',
      severity: 'WARNING',
    });
  }

  broadcastEvent('attendance_updated', record);
  res.status(201).json({ success: true, record, session: newSession });
}

export function performCheckOut(req: AuthenticatedRequest, res: Response): void {
  if (!req.user) {
    res.status(401).json({ success: false, error: 'Authentication required.' });
    return;
  }

  const body = req.body || {};
  const employeeId = String(body.employeeId || req.user.uid).trim();
  const attendanceDate = String(body.attendanceDate || getISTDateString()).trim();
  const nowIso = new Date().toISOString();
  const recordId = `${employeeId}_${attendanceDate}`;

  const existing = recordStore.get(recordId);
  const sessions = sessionStore.get(recordId) || [];
  const openIdx = sessions.findIndex((s) => !s.checkOutAt);

  if (!existing || openIdx === -1) {
    res.status(400).json({
      success: false,
      error: 'No active check-in session found for check-out.',
    });
    return;
  }

  const openSession = { ...sessions[openIdx] };
  // Close any open break automatically at check-out
  openSession.breaks = openSession.breaks.map((brk) => {
    if (brk.endAt) return brk;
    const mins = Math.max(0, Math.round((new Date(nowIso).getTime() - new Date(brk.startAt).getTime()) / 60000));
    return { ...brk, endAt: nowIso, durationMinutes: mins };
  });
  openSession.totalBreakMinutes = openSession.breaks.reduce((acc, b) => acc + b.durationMinutes, 0);
  openSession.checkOutAt = nowIso;
  const grossSessionMins = Math.max(
    0,
    Math.round((new Date(nowIso).getTime() - new Date(openSession.checkInAt).getTime()) / 60000)
  );
  openSession.workMinutes = Math.max(0, grossSessionMins - openSession.totalBreakMinutes);

  const nextSessions = [...sessions];
  nextSessions[openIdx] = openSession;
  sessionStore.set(recordId, nextSessions);

  const totalBreakMinutes = nextSessions.reduce((acc, s) => acc + s.totalBreakMinutes, 0);
  const totalWorkMinutes = nextSessions.reduce((acc, s) => acc + s.workMinutes, 0);

  const shift = shiftStore.get(existing.shiftId) || shiftStore.get('SHF-DEFAULT')!;
  const endMin = parseMinutesOfDay(shift.endTime);
  const startMin = parseMinutesOfDay(shift.startTime);
  const expectedShiftDuration =
    shift.isOvernight && endMin <= startMin ? 1440 - startMin + endMin : Math.max(60, endMin - startMin);
  const outMin = getMinutesOfDayInIST(nowIso);

  let earlyExitMinutes = 0;
  if (!shift.isOvernight && outMin < endMin) {
    earlyExitMinutes = endMin - outMin;
  }

  const rawOvertime = totalWorkMinutes - expectedShiftDuration;
  const overtimeMinutes =
    shift.overtimeEligible && rawOvertime >= shift.overtimeThresholdMinutes ? rawOvertime : 0;

  let primaryStatus: BackendAttendanceRecord['primaryStatus'] = 'Present';
  if (totalWorkMinutes < shift.halfDayThresholdMinutes) {
    primaryStatus = 'Half Day';
  }
  const secondaryStatuses = [...existing.secondaryStatuses.filter((s) => s !== 'Early Exit')];
  if (earlyExitMinutes > 0) secondaryStatuses.push('Early Exit');

  const updated: BackendAttendanceRecord = {
    ...existing,
    actualCheckOut: nowIso,
    breakMinutes: totalBreakMinutes,
    totalWorkMinutes,
    earlyExitMinutes,
    overtimeMinutes,
    primaryStatus,
    secondaryStatuses,
    updatedAt: nowIso,
  };
  recordStore.set(recordId, updated);

  if (overtimeMinutes > 0) {
    const otId = `OT-${recordId}`;
    if (!overtimeStore.has(otId)) {
      const otReq: BackendOvertimeRequest = {
        id: otId,
        employeeId: existing.employeeId,
        employeeName: existing.employeeName,
        branchId: existing.branchId,
        department: existing.department,
        attendanceDate,
        workedMinutes: totalWorkMinutes,
        shiftMinutes: expectedShiftDuration,
        overtimeMinutes,
        approvedMinutes: 0,
        policyEligible: shift.overtimeEligible,
        reason: 'Auto-detected from verified shift work duration',
        status: 'PENDING',
        createdAt: nowIso,
      };
      overtimeStore.set(otId, otReq);
      appendNotification({
        dedupeKey: `OT:${existing.employeeId}:${attendanceDate}`,
        eventType: 'OVERTIME_REQUEST',
        employeeId: existing.employeeId,
        employeeName: existing.employeeName,
        branchId: existing.branchId,
        title: `Overtime Detected: ${existing.employeeName}`,
        message: `${overtimeMinutes}m overtime pending HR approval for ${attendanceDate}.`,
        targetPath: '/hr-attendance/overtime',
        severity: 'INFO',
      });
    }
  }

  broadcastEvent('attendance_updated', updated);
  res.json({ success: true, record: updated, session: openSession });
}

export function toggleBreak(req: AuthenticatedRequest, res: Response): void {
  if (!req.user) {
    res.status(401).json({ success: false, error: 'Authentication required.' });
    return;
  }
  const body = req.body || {};
  const action = String(body.action || 'START').toUpperCase();
  const employeeId = String(body.employeeId || req.user.uid).trim();
  const attendanceDate = String(body.attendanceDate || getISTDateString()).trim();
  const recordId = `${employeeId}_${attendanceDate}`;
  const sessions = sessionStore.get(recordId) || [];
  const openIdx = sessions.findIndex((s) => !s.checkOutAt);

  if (openIdx === -1) {
    res.status(400).json({ success: false, error: 'No active work session found for break action.' });
    return;
  }

  const nowIso = new Date().toISOString();
  const nextSession = { ...sessions[openIdx], breaks: [...sessions[openIdx].breaks] };

  if (action === 'START') {
    if (nextSession.breaks.some((b) => !b.endAt)) {
      res.status(409).json({ success: false, error: 'Employee already has an active break.' });
      return;
    }
    nextSession.breaks.push({
      id: `BRK-${Date.now()}`,
      startAt: nowIso,
      durationMinutes: 0,
    });
  } else {
    const activeBreakIdx = nextSession.breaks.findIndex((b) => !b.endAt);
    if (activeBreakIdx === -1) {
      res.status(400).json({ success: false, error: 'No active break in progress.' });
      return;
    }
    const startMs = new Date(nextSession.breaks[activeBreakIdx].startAt).getTime();
    const durationMinutes = Math.max(0, Math.round((new Date(nowIso).getTime() - startMs) / 60000));
    nextSession.breaks[activeBreakIdx] = {
      ...nextSession.breaks[activeBreakIdx],
      endAt: nowIso,
      durationMinutes,
    };
    nextSession.totalBreakMinutes = nextSession.breaks.reduce((acc, b) => acc + b.durationMinutes, 0);
  }

  const nextSessions = [...sessions];
  nextSessions[openIdx] = nextSession;
  sessionStore.set(recordId, nextSessions);

  const existing = recordStore.get(recordId);
  if (existing) {
    existing.breakMinutes = nextSessions.reduce((acc, s) => acc + s.totalBreakMinutes, 0);
    existing.updatedAt = nowIso;
    recordStore.set(recordId, existing);
    broadcastEvent('attendance_updated', existing);
  }

  res.json({ success: true, session: nextSession });
}

export function manualUpsertAttendance(req: AuthenticatedRequest, res: Response): void {
  if (!req.user) {
    res.status(401).json({ success: false, error: 'Authentication required.' });
    return;
  }
  const body = req.body || {};
  const employeeId = String(body.employeeId || '').trim();
  const attendanceDate = String(body.attendanceDate || '').trim();
  const reason = String(body.reason || 'HR Manual Attendance Entry').trim();

  if (!employeeId || !attendanceDate) {
    res.status(400).json({ success: false, error: 'employeeId and attendanceDate are required.' });
    return;
  }
  if (isProtectedAdminPayload(employeeId, body.role)) {
    res.status(403).json({ success: false, error: '403 Forbidden: Admin accounts are exempt from attendance.' });
    return;
  }

  const period = attendanceDate.slice(0, 7);
  const periodLocked = Array.from(monthlySummaryStore.values()).some(
    (m) => m.period === period && m.employeeId === employeeId && m.lockStatus === 'LOCKED'
  );
  if (periodLocked && !body.reopenAuthorized) {
    res.status(423).json({
      success: false,
      error: `423 Locked: Attendance period [${period}] is finalized & locked for payroll.`,
    });
    return;
  }

  const recordId = `${employeeId}_${attendanceDate}`;
  const previous = recordStore.get(recordId) || null;
  const shift = resolveShiftForEmployee(employeeId, attendanceDate, body.branchId);
  const nowIso = new Date().toISOString();

  const updated: BackendAttendanceRecord = {
    id: recordId,
    employeeId,
    employeeName: String(body.employeeName || previous?.employeeName || employeeId),
    department: String(body.department || previous?.department || 'Operations'),
    designation: String(body.designation || previous?.designation || 'Staff'),
    branchId: String(body.branchId || previous?.branchId || 'BR-01'),
    branchName: String(body.branchName || previous?.branchName || 'Main Branch'),
    reportingManager: body.reportingManager || previous?.reportingManager,
    shiftId: shift.id,
    shiftName: shift.name,
    attendanceDate,
    expectedCheckIn: shift.startTime,
    actualCheckIn: body.actualCheckIn ?? previous?.actualCheckIn,
    expectedCheckOut: shift.endTime,
    actualCheckOut: body.actualCheckOut ?? previous?.actualCheckOut,
    breakMinutes: Number(body.breakMinutes ?? previous?.breakMinutes ?? 0),
    totalWorkMinutes: Number(body.totalWorkMinutes ?? previous?.totalWorkMinutes ?? 0),
    lateMinutes: Number(body.lateMinutes ?? previous?.lateMinutes ?? 0),
    earlyExitMinutes: Number(body.earlyExitMinutes ?? previous?.earlyExitMinutes ?? 0),
    overtimeMinutes: Number(body.overtimeMinutes ?? previous?.overtimeMinutes ?? 0),
    primaryStatus: body.primaryStatus || previous?.primaryStatus || 'Present',
    secondaryStatuses: Array.isArray(body.secondaryStatuses)
      ? body.secondaryStatuses
      : previous?.secondaryStatuses || [],
    attendanceSource: String(body.attendanceSource || 'HR_MANUAL'),
    workMode: body.workMode || previous?.workMode || 'OFFICE',
    verificationStatus: 'VERIFIED',
    hrRemarks: body.hrRemarks || reason,
    updatedAt: nowIso,
  };

  recordStore.set(recordId, updated);
  appendAuditLog({
    actorId: req.user.uid,
    actorRole: req.user.role,
    action: 'HR_MANUAL_ATTENDANCE',
    entityId: recordId,
    previousValue: previous,
    updatedValue: updated,
    reason,
  });

  broadcastEvent('attendance_updated', updated);
  res.json({ success: true, record: updated });
}

export function listCorrections(req: AuthenticatedRequest, res: Response): void {
  const viewerIsAdmin = isBackendAdminRole(req.user?.role);
  const items = Array.from(correctionStore.values()).filter(
    (c) => (viewerIsAdmin || !isProtectedAdminPayload(c.employeeId)) && isBranchScopeAllowed(req, c.branchId)
  );
  res.json({ success: true, corrections: items });
}

export function submitCorrection(req: AuthenticatedRequest, res: Response): void {
  if (!req.user) {
    res.status(401).json({ success: false, error: 'Authentication required.' });
    return;
  }
  const body = req.body || {};
  const employeeId = String(body.employeeId || req.user.uid).trim();
  const attendanceDate = String(body.attendanceDate || '').trim();
  const reason = String(body.reason || '').trim();
  if (!attendanceDate || !reason) {
    res.status(400).json({ success: false, error: 'attendanceDate and reason are required.' });
    return;
  }

  const recordId = `${employeeId}_${attendanceDate}`;
  const originalSnapshot = recordStore.get(recordId) || {};
  const id = `COR-${employeeId}-${attendanceDate}-${Date.now()}`;

  const item: BackendCorrectionRequest = {
    id,
    employeeId,
    employeeName: String(body.employeeName || req.user.email || employeeId),
    branchId: String(body.branchId || req.user.branchId || 'BR-01'),
    department: String(body.department || 'Operations'),
    attendanceDate,
    correctionType: body.correctionType || 'INCORRECT_TIME',
    requestedCheckIn: body.requestedCheckIn,
    requestedCheckOut: body.requestedCheckOut,
    requestedStatus: body.requestedStatus,
    originalSnapshot: { ...originalSnapshot },
    reason,
    attachmentUrl: body.attachmentUrl,
    status: 'PENDING',
    requestedAt: new Date().toISOString(),
  };

  correctionStore.set(id, item);
  appendNotification({
    dedupeKey: `CORR:${id}`,
    eventType: 'CORRECTION_REQUEST',
    employeeId,
    employeeName: item.employeeName,
    branchId: item.branchId,
    title: `Correction Request: ${item.employeeName}`,
    message: `${item.correctionType} on ${attendanceDate} — ${reason}`,
    targetPath: '/hr-attendance/corrections',
    severity: 'WARNING',
  });
  broadcastEvent('correction_updated', item);
  res.status(201).json({ success: true, correction: item });
}

export function reviewCorrection(req: AuthenticatedRequest, res: Response): void {
  if (!req.user) {
    res.status(401).json({ success: false, error: 'Authentication required.' });
    return;
  }
  const { id } = req.params;
  const body = req.body || {};
  const decision = String(body.decision || '').toUpperCase();
  const remarks = String(body.hrRemarks || '').trim();
  const existing = correctionStore.get(String(id));

  if (!existing) {
    res.status(404).json({ success: false, error: 'Correction request not found.' });
    return;
  }
  if ((decision === 'REJECTED' || decision === 'INFO_REQUESTED') && !remarks) {
    res.status(400).json({ success: false, error: 'HR remarks are required when rejecting or requesting info.' });
    return;
  }

  const nowIso = new Date().toISOString();
  const nextStatus: BackendCorrectionRequest['status'] =
    decision === 'APPROVED'
      ? 'APPROVED'
      : decision === 'INFO_REQUESTED'
      ? 'INFO_REQUESTED'
      : 'REJECTED';

  const updatedCorr: BackendCorrectionRequest = {
    ...existing,
    status: nextStatus,
    reviewedBy: req.user.uid,
    reviewedAt: nowIso,
    hrRemarks: remarks || existing.hrRemarks,
  };
  correctionStore.set(existing.id, updatedCorr);

  if (nextStatus === 'APPROVED') {
    const recordId = `${existing.employeeId}_${existing.attendanceDate}`;
    const prevRec = recordStore.get(recordId);
    const shift = resolveShiftForEmployee(existing.employeeId, existing.attendanceDate, existing.branchId);
    const nextRec: BackendAttendanceRecord = {
      id: recordId,
      employeeId: existing.employeeId,
      employeeName: existing.employeeName,
      department: existing.department,
      designation: prevRec?.designation || 'Staff',
      branchId: existing.branchId,
      branchName: prevRec?.branchName || existing.branchId,
      shiftId: prevRec?.shiftId || shift.id,
      shiftName: prevRec?.shiftName || shift.name,
      attendanceDate: existing.attendanceDate,
      expectedCheckIn: prevRec?.expectedCheckIn || shift.startTime,
      actualCheckIn: existing.requestedCheckIn || prevRec?.actualCheckIn,
      expectedCheckOut: prevRec?.expectedCheckOut || shift.endTime,
      actualCheckOut: existing.requestedCheckOut || prevRec?.actualCheckOut,
      breakMinutes: prevRec?.breakMinutes || 0,
      totalWorkMinutes: prevRec?.totalWorkMinutes || 480,
      lateMinutes: 0,
      earlyExitMinutes: 0,
      overtimeMinutes: prevRec?.overtimeMinutes || 0,
      primaryStatus: (existing.requestedStatus as any) || 'Present',
      secondaryStatuses: ['Regularized'],
      attendanceSource: prevRec?.attendanceSource || 'HR_CORRECTION',
      workMode: prevRec?.workMode || 'OFFICE',
      verificationStatus: 'REGULARIZED',
      hrRemarks: remarks || `Approved correction (${existing.correctionType})`,
      updatedAt: nowIso,
    };
    recordStore.set(recordId, nextRec);
    appendAuditLog({
      actorId: req.user.uid,
      actorRole: req.user.role,
      action: 'APPROVE_CORRECTION',
      entityId: recordId,
      previousValue: existing.originalSnapshot,
      updatedValue: nextRec,
      reason: remarks || existing.reason,
    });
    broadcastEvent('attendance_updated', nextRec);
  }

  broadcastEvent('correction_updated', updatedCorr);
  res.json({ success: true, correction: updatedCorr });
}

export function listOvertime(req: AuthenticatedRequest, res: Response): void {
  const viewerIsAdmin = isBackendAdminRole(req.user?.role);
  const items = Array.from(overtimeStore.values()).filter(
    (o) => (viewerIsAdmin || !isProtectedAdminPayload(o.employeeId)) && isBranchScopeAllowed(req, o.branchId)
  );
  res.json({ success: true, overtime: items });
}

export function reviewOvertime(req: AuthenticatedRequest, res: Response): void {
  if (!req.user) {
    res.status(401).json({ success: false, error: 'Authentication required.' });
    return;
  }
  const { id } = req.params;
  const body = req.body || {};
  const existing = overtimeStore.get(String(id));
  if (!existing) {
    res.status(404).json({ success: false, error: 'Overtime request not found.' });
    return;
  }
  const decision = String(body.decision || '').toUpperCase() === 'APPROVED' ? 'APPROVED' : 'REJECTED';
  if (decision === 'APPROVED' && !existing.policyEligible) {
    res.status(400).json({ success: false, error: 'Employee shift policy is not overtime-eligible.' });
    return;
  }
  const updated: BackendOvertimeRequest = {
    ...existing,
    status: decision,
    approvedMinutes: decision === 'APPROVED' ? Number(body.approvedMinutes ?? existing.overtimeMinutes) : 0,
    reviewedBy: req.user.uid,
    reviewedAt: new Date().toISOString(),
    hrRemarks: body.hrRemarks || existing.hrRemarks,
  };
  overtimeStore.set(existing.id, updated);
  appendAuditLog({
    actorId: req.user.uid,
    actorRole: req.user.role,
    action: `OVERTIME_${decision}`,
    entityId: existing.id,
    previousValue: existing,
    updatedValue: updated,
    reason: String(body.hrRemarks || 'HR Overtime review'),
  });
  broadcastEvent('overtime_updated', updated);
  res.json({ success: true, overtime: updated });
}

export function listShifts(_req: AuthenticatedRequest, res: Response): void {
  res.json({
    success: true,
    shifts: Array.from(shiftStore.values()),
    assignments: Array.from(assignmentStore.values()),
    holidays: Array.from(holidayStore.values()),
    policies: Array.from(policyStore.values()),
  });
}

export function upsertShift(req: AuthenticatedRequest, res: Response): void {
  if (!req.user) {
    res.status(401).json({ success: false, error: 'Authentication required.' });
    return;
  }
  const b = req.body || {};
  if (!b.name || !b.code) {
    res.status(400).json({ success: false, error: 'Shift name and code are required.' });
    return;
  }
  const id = String(b.id || `SHF-${Date.now()}`);
  const shift: BackendShift = {
    id,
    name: String(b.name).trim(),
    code: String(b.code).trim().toUpperCase(),
    shiftType: b.shiftType || 'REGULAR',
    startTime: String(b.startTime || '09:30'),
    endTime: String(b.endTime || '18:30'),
    isOvernight: Boolean(b.isOvernight),
    graceMinutes: Number(b.graceMinutes ?? 15),
    breakMinutes: Number(b.breakMinutes ?? 45),
    halfDayThresholdMinutes: Number(b.halfDayThresholdMinutes ?? 240),
    fullDayThresholdMinutes: Number(b.fullDayThresholdMinutes ?? 480),
    overtimeEligible: b.overtimeEligible !== false,
    overtimeThresholdMinutes: Number(b.overtimeThresholdMinutes ?? 30),
    weeklyOffDays: Array.isArray(b.weeklyOffDays) ? b.weeklyOffDays : ['SUN'],
    branchId: b.branchId || null,
    department: b.department || null,
    isActive: b.isActive !== false,
    createdBy: req.user.uid,
    updatedAt: new Date().toISOString(),
  };
  shiftStore.set(id, shift);
  broadcastEvent('shift_updated', shift);
  res.json({ success: true, shift });
}

export function bulkAssignShifts(req: AuthenticatedRequest, res: Response): void {
  if (!req.user) {
    res.status(401).json({ success: false, error: 'Authentication required.' });
    return;
  }
  const { employeeIds, shiftId, effectiveFrom, effectiveTo } = req.body || {};
  if (!Array.isArray(employeeIds) || !shiftId || !effectiveFrom) {
    res.status(400).json({ success: false, error: 'employeeIds[], shiftId, and effectiveFrom are required.' });
    return;
  }
  const created: BackendShiftAssignment[] = [];
  for (const empId of employeeIds) {
    const id = `ASG-${empId}-${effectiveFrom}`;
    const item: BackendShiftAssignment = {
      id,
      employeeId: String(empId),
      shiftId: String(shiftId),
      effectiveFrom: String(effectiveFrom),
      effectiveTo: effectiveTo ? String(effectiveTo) : null,
      assignedBy: req.user.uid,
      updatedAt: new Date().toISOString(),
    };
    assignmentStore.set(id, item);
    created.push(item);
  }
  broadcastEvent('shift_updated', created);
  res.json({ success: true, count: created.length, assignments: created });
}

export function finalizeMonthlyAttendance(req: AuthenticatedRequest, res: Response): void {
  if (!req.user) {
    res.status(401).json({ success: false, error: 'Authentication required.' });
    return;
  }
  const { period, summaries, action } = req.body || {};
  if (!period || !Array.isArray(summaries)) {
    res.status(400).json({ success: false, error: 'period (YYYY-MM) and summaries[] are required.' });
    return;
  }
  const lockStatus: BackendMonthlySummary['lockStatus'] =
    action === 'LOCK' ? 'LOCKED' : action === 'REOPEN' ? 'DRAFT' : 'APPROVED';
  const nowIso = new Date().toISOString();

  for (const s of summaries) {
    const id = `${period}_${s.employeeId}`;
    const item: BackendMonthlySummary = {
      ...s,
      id,
      period,
      lockStatus,
      approvedBy: lockStatus === 'APPROVED' ? req.user.uid : s.approvedBy,
      lockedBy: lockStatus === 'LOCKED' ? req.user.uid : undefined,
      updatedAt: nowIso,
    };
    monthlySummaryStore.set(id, item);
  }

  appendAuditLog({
    actorId: req.user.uid,
    actorRole: req.user.role,
    action: `MONTHLY_ATTENDANCE_${lockStatus}`,
    entityId: String(period),
    previousValue: null,
    updatedValue: { period, lockStatus, count: summaries.length },
    reason: String(req.body?.reason || `Monthly attendance ${lockStatus}`),
  });
  broadcastEvent('monthly_attendance_updated', { period, lockStatus });
  res.json({ success: true, period, lockStatus, count: summaries.length });
}

export function getPayrollAttendanceSummary(req: AuthenticatedRequest, res: Response): void {
  const period = String(req.params.period || '').trim();
  const viewerIsAdmin = isBackendAdminRole(req.user?.role);
  const items = Array.from(monthlySummaryStore.values()).filter(
    (m) => m.period === period && (viewerIsAdmin || !isProtectedAdminPayload(m.employeeId))
  );
  res.json({ success: true, period, summaries: items });
}

export function listNotifications(_req: AuthenticatedRequest, res: Response): void {
  const items = Array.from(notificationStore.values()).sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  res.json({ success: true, notifications: items });
}

export function markNotificationRead(req: AuthenticatedRequest, res: Response): void {
  const item = notificationStore.get(String(req.params.id));
  if (!item) {
    res.status(404).json({ success: false, error: 'Notification not found.' });
    return;
  }
  item.isRead = true;
  notificationStore.set(item.id, item);
  res.json({ success: true, notification: item });
}

export function listAuditLogs(req: AuthenticatedRequest, res: Response): void {
  const viewerIsAdmin = isBackendAdminRole(req.user?.role);
  const logs = auditLogStore.filter((l) => viewerIsAdmin || !isProtectedAdminPayload(l.entityId));
  res.json({ success: true, auditLogs: logs });
}
