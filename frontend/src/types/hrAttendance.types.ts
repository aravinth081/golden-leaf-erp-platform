// ──────────────────────────────────────────────────
// Golden Leaf Finance — Enterprise HR Employee Attendance Types
// Real-Time Attendance, Shifts, Overtime, Corrections,
// Monthly Matrix, Notifications, Audit & Payroll Integration
// ──────────────────────────────────────────────────

export type AttendanceConnectionState = 'live' | 'reconnecting' | 'offline';

export type AttendancePrimaryStatus =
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

export type AttendanceSecondaryTag =
  | 'Late'
  | 'Early Exit'
  | 'On Break'
  | 'WFH'
  | 'Field'
  | 'Overtime'
  | 'Regularized';

export type AttendanceSourceType =
  | 'WEB'
  | 'MOBILE'
  | 'BIOMETRIC'
  | 'QR'
  | 'HR_MANUAL'
  | 'IMPORT'
  | 'FIELD'
  | 'WFH';

export type AttendanceWorkMode = 'OFFICE' | 'FIELD' | 'WFH';

export type AttendanceVerificationStatus = 'UNVERIFIED' | 'VERIFIED' | 'FLAGGED' | 'REGULARIZED';

export type ShiftType = 'REGULAR' | 'ROTATIONAL' | 'NIGHT' | 'FLEXIBLE' | 'SPLIT';

export type WeekdayCode = 'SUN' | 'MON' | 'TUE' | 'WED' | 'THU' | 'FRI' | 'SAT';

export interface ShiftDefinition {
  id: string;
  name: string;
  code: string;
  shiftType: ShiftType;
  startTime: string; // HH:mm in company timezone (Asia/Kolkata default)
  endTime: string;
  isOvernight: boolean;
  graceMinutes: number;
  breakMinutes: number;
  halfDayThresholdMinutes: number;
  fullDayThresholdMinutes: number;
  overtimeEligible: boolean;
  overtimeThresholdMinutes: number;
  weeklyOffDays: WeekdayCode[];
  branchId?: string | null;
  department?: string | null;
  isActive: boolean;
  createdBy: string;
  updatedAt: string;
}

export interface ShiftAssignment {
  id: string;
  employeeId: string;
  employeeName?: string;
  shiftId: string;
  branchId?: string | null;
  department?: string | null;
  effectiveFrom: string; // YYYY-MM-DD
  effectiveTo?: string | null;
  assignedBy: string;
  updatedAt: string;
}

export interface HolidayEntry {
  id: string;
  holidayDate: string; // YYYY-MM-DD
  name: string;
  branchId?: string | null; // null => All Branches
  holidayType: 'PUBLIC' | 'COMPANY' | 'OPTIONAL' | 'REGIONAL';
  createdBy: string;
}

export interface AttendancePolicyConfig {
  id: string;
  branchId?: string | null;
  timezone: string; // Default: Asia/Kolkata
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

export interface AttendanceBreakInterval {
  id: string;
  startAt: string;
  endAt?: string;
  durationMinutes: number;
}

export interface AttendanceLocationSnapshot {
  lat: number;
  lng: number;
  address?: string;
  accuracy?: number;
  withinGeofence?: boolean;
}

export interface AttendanceDeviceSnapshot {
  deviceLabel?: string;
  platform?: string;
  userAgent?: string;
}

export interface AttendanceWorkSession {
  id: string;
  attendanceRecordId: string;
  employeeId: string;
  attendanceDate: string;
  sessionIndex: number;
  checkInAt: string;
  checkOutAt?: string;
  breaks: AttendanceBreakInterval[];
  totalBreakMinutes: number;
  workMinutes: number;
  source: AttendanceSourceType;
  workMode: AttendanceWorkMode;
  locationData?: AttendanceLocationSnapshot;
  deviceInfo?: AttendanceDeviceSnapshot;
}

export interface StoredHRAttendanceRecord {
  id: string; // `${employeeId}_${attendanceDate}`
  employeeId: string;
  employeeName: string;
  branchId: string;
  branchName: string;
  department?: string;
  designation?: string;
  attendanceDate: string; // YYYY-MM-DD
  shiftId?: string;
  actualCheckIn?: string; // ISO
  actualCheckOut?: string; // ISO
  breakMinutes?: number;
  totalWorkMinutes?: number;
  lateMinutes?: number;
  earlyExitMinutes?: number;
  overtimeMinutes?: number;
  manualStatusOverride?: AttendancePrimaryStatus;
  attendanceSource?: AttendanceSourceType;
  workMode?: AttendanceWorkMode;
  verificationStatus?: AttendanceVerificationStatus;
  hrRemarks?: string;
  locationIn?: AttendanceLocationSnapshot;
  locationOut?: AttendanceLocationSnapshot;
  deviceInfo?: AttendanceDeviceSnapshot;
  sessions?: AttendanceWorkSession[];
  updatedAt: string;
}

export interface HRAttendanceEmployeeSummary {
  id: string;
  employeeId: string;
  name: string;
  photoUrl?: string;
  role: string;
  department: string;
  designation: string;
  branchId: string;
  branchName: string;
  reportingManager: string;
  status: string;
}

export interface UnifiedAttendanceRow {
  id: string; // `${employeeId}_${attendanceDate}`
  employeeId: string;
  employeeCode: string;
  employeePhotoUrl?: string;
  employeeName: string;
  department: string;
  designation: string;
  branchId: string;
  branchName: string;
  reportingManager: string;
  assignedShiftId: string;
  assignedShiftName: string;
  attendanceDate: string; // YYYY-MM-DD
  expectedCheckIn: string;
  actualCheckIn: string | null;
  expectedCheckOut: string;
  actualCheckOut: string | null;
  breakDurationMinutes: number;
  totalWorkingMinutes: number;
  lateMinutes: number;
  earlyExitMinutes: number;
  overtimeMinutes: number;
  primaryStatus: AttendancePrimaryStatus;
  secondaryTags: AttendanceSecondaryTag[];
  attendanceSource: AttendanceSourceType | 'LEAVE' | 'SYSTEM' | 'NONE';
  workMode: AttendanceWorkMode;
  verificationStatus: AttendanceVerificationStatus;
  hrRemarks: string;
  onActiveBreak: boolean;
  sessions: AttendanceWorkSession[];
  locationIn?: AttendanceLocationSnapshot;
  locationOut?: AttendanceLocationSnapshot;
  deviceInfo?: AttendanceDeviceSnapshot;
  leaveLabel?: string;
  holidayName?: string;
}

export interface LiveAttendanceKPIs {
  totalActiveEmployees: number;
  scheduledToday: number;
  presentToday: number;
  absentToday: number;
  notYetCheckedIn: number;
  currentlyWorking: number;
  onApprovedLeave: number;
  lateCheckIns: number;
  earlyCheckOuts: number;
  checkedOut: number;
  onBreak: number;
  workFromHome: number;
  fieldEmployees: number;
  halfDayEmployees: number;
  overtimeEmployees: number;
  pendingCorrections: number;
  attendancePercentage: number;
}

export type CorrectionRequestType =
  | 'MISSING_CHECK_IN'
  | 'MISSING_CHECK_OUT'
  | 'INCORRECT_TIME'
  | 'INCORRECT_STATUS'
  | 'DEVICE_CONNECTIVITY';

export type CorrectionStatus = 'PENDING' | 'APPROVED' | 'REJECTED' | 'INFO_REQUESTED';

export interface AttendanceCorrectionRequest {
  id: string;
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
  originalSnapshot: {
    primaryStatus?: AttendancePrimaryStatus;
    actualCheckIn?: string | null;
    actualCheckOut?: string | null;
    totalWorkingMinutes?: number;
  };
  reason: string;
  attachmentUrl?: string;
  attachmentName?: string;
  status: CorrectionStatus;
  requestedAt: string;
  reviewedBy?: string;
  reviewedAt?: string;
  hrRemarks?: string;
}

export interface OvertimeRecord {
  id: string;
  employeeId: string;
  employeeName: string;
  branchId: string;
  branchName: string;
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

export interface LateEarlyViolation {
  id: string;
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
  violationType: 'LATE' | 'EARLY_EXIT' | 'BOTH';
  employeeExplanation: string;
  hrRemarks: string;
  approvalStatus: 'PENDING' | 'APPROVED' | 'REGULARIZED' | 'REJECTED';
  reviewedBy?: string;
  reviewedAt?: string;
}

export type MonthlyDayAbbreviation = 'P' | 'A' | 'L' | 'HD' | 'WO' | 'H' | 'WFH' | 'MC' | '-';

export interface MonthlyMatrixEmployeeRow {
  employeeId: string;
  employeeCode: string;
  employeeName: string;
  department: string;
  designation: string;
  branchId: string;
  branchName: string;
  dayCodes: Record<string, MonthlyDayAbbreviation>; // date YYYY-MM-DD -> code
  scheduledWorkingDays: number;
  presentDays: number;
  absentDays: number;
  paidLeaveDays: number;
  unpaidLeaveDays: number;
  halfDays: number;
  payableDays: number;
  overtimeHours: number;
  lopDays: number;
  totalWorkingHours: number;
  lateCount: number;
  earlyExitCount: number;
  attendancePercentage: number;
}

export interface MonthlyAttendancePeriodLock {
  period: string; // YYYY-MM
  status: 'DRAFT' | 'REVIEWED' | 'APPROVED' | 'LOCKED';
  reviewedBy?: string;
  reviewedAt?: string;
  approvedBy?: string;
  approvedAt?: string;
  lockedBy?: string;
  lockedAt?: string;
  reopenReason?: string;
}

export interface PayrollAttendanceSummary {
  employeeId: string;
  employeeName: string;
  branchId: string;
  period: string;
  totalWorkingDays: number;
  scheduledWorkingDays: number;
  presentDays: number;
  paidLeaveDays: number;
  unpaidLeaveDays: number;
  halfDays: number;
  approvedOvertimeHours: number;
  payableDays: number;
  lopDays: number;
  periodLockStatus: MonthlyAttendancePeriodLock['status'];
}

export interface HRAttendanceNotification {
  id: string;
  dedupeKey: string;
  eventType:
    | 'LATE_CHECK_IN'
    | 'MISSING_CHECK_OUT'
    | 'CORRECTION_REQUEST'
    | 'LEAVE_APPLICATION'
    | 'OVERTIME_REQUEST'
    | 'SHIFT_UPDATE'
    | 'ABSENT_AFTER_CUTOFF'
    | 'SYNC_FAILURE'
    | 'MONTHLY_APPROVAL_REMINDER';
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

export interface HRAttendanceAuditEntry {
  id: string;
  timestamp: string;
  actorId: string;
  actorName: string;
  actorRole: string;
  action: string;
  entityId: string;
  employeeId?: string;
  employeeName?: string;
  attendanceDate?: string;
  previousValue: unknown;
  updatedValue: unknown;
  reason: string;
}

export interface BulkImportValidationRow {
  rowNumber: number;
  employeeId: string;
  attendanceDate: string;
  checkIn?: string;
  checkOut?: string;
  status: AttendancePrimaryStatus;
  workMode: AttendanceWorkMode;
  remarks?: string;
  isDuplicate: boolean;
  errors: string[];
  valid: boolean;
}
