// ──────────────────────────────────────────────────
// Golden Leaf Finance — HR Employee Attendance Management Router
// Protected by JWT Auth & Granular Attendance Permissions
// ──────────────────────────────────────────────────

import { Router } from 'express';
import { authenticateToken, requireAttendancePermission } from '../middleware/authMiddleware';
import {
  bulkAssignShifts,
  finalizeMonthlyAttendance,
  getPayrollAttendanceSummary,
  listAuditLogs,
  listCorrections,
  listNotifications,
  listOvertime,
  listRegister,
  listShifts,
  manualUpsertAttendance,
  markNotificationRead,
  performCheckIn,
  performCheckOut,
  reviewCorrection,
  reviewOvertime,
  streamAttendanceEvents,
  submitCorrection,
  toggleBreak,
  upsertShift,
} from '../controllers/hrAttendanceController';

const router = Router();

router.use(authenticateToken);

// Real-time Server-Sent Events stream
router.get('/stream', requireAttendancePermission('attendance:view'), streamAttendanceEvents);

// Daily Attendance Register (with server-side pagination, search & filters)
router.get('/register', requireAttendancePermission('attendance:view', { allowSelfEmployee: true }), listRegister);

// Employee Self & HR Check-in / Check-out / Breaks
router.post('/check-in', requireAttendancePermission('attendance:mark', { allowSelfEmployee: true }), performCheckIn);
router.post('/check-out', requireAttendancePermission('attendance:mark', { allowSelfEmployee: true }), performCheckOut);
router.post('/break', requireAttendancePermission('attendance:mark', { allowSelfEmployee: true }), toggleBreak);

// HR Manual Attendance Update
router.put('/manual', requireAttendancePermission('attendance:edit'), manualUpsertAttendance);

// Attendance Correction Requests
router.get('/corrections', requireAttendancePermission('attendance:view', { allowSelfEmployee: true }), listCorrections);
router.post('/corrections', requireAttendancePermission('attendance:mark', { allowSelfEmployee: true }), submitCorrection);
router.put('/corrections/:id/review', requireAttendancePermission('attendance:approve_corrections'), reviewCorrection);

// Overtime Management
router.get('/overtime', requireAttendancePermission('attendance:view', { allowSelfEmployee: true }), listOvertime);
router.put('/overtime/:id/review', requireAttendancePermission('attendance:approve_overtime'), reviewOvertime);

// Shift, Roster, Holidays & Policies
router.get('/shifts', requireAttendancePermission('attendance:view', { allowSelfEmployee: true }), listShifts);
router.put('/shifts', requireAttendancePermission('attendance:manage_shifts'), upsertShift);
router.post('/shifts/assign-bulk', requireAttendancePermission('attendance:manage_shifts'), bulkAssignShifts);

// Monthly Attendance Review / Lock / Payroll Sync
router.post('/monthly/finalize', requireAttendancePermission('attendance:finalize_monthly'), finalizeMonthlyAttendance);
router.get('/payroll-summary/:period', requireAttendancePermission('attendance:view'), getPayrollAttendanceSummary);

// Real-time Notifications & Immutable Audit Logs
router.get('/notifications', requireAttendancePermission('attendance:view'), listNotifications);
router.put('/notifications/:id/read', requireAttendancePermission('attendance:view'), markNotificationRead);
router.get('/audit-logs', requireAttendancePermission('attendance:view'), listAuditLogs);

export default router;
