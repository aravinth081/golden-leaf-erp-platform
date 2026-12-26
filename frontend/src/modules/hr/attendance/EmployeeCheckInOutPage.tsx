// ──────────────────────────────────────────────────
// Golden Leaf Finance — Employee Check-in / Check-out Management
// Self & HR Punches, Breaks, Multi-Session/Split Shift Support,
// Genuine Location Capture (when configured/requested) & Duplicate Guard
// ──────────────────────────────────────────────────

import React, { useMemo, useState } from 'react';
import {
  Clock,
  Coffee,
  LogIn,
  LogOut,
  MapPin,
  QrCode,
  ShieldCheck,
  Smartphone,
  UserCheck,
} from 'lucide-react';
import { useAuthStore, useUIStore } from '../../../store';
import type {
  AttendanceLocationSnapshot,
  AttendanceSourceType,
  AttendanceWorkMode,
} from '../../../types/hrAttendance.types';
import {
  checkInEmployeeSession,
  checkOutEmployeeSession,
  formatMinutesToDuration,
  formatTimeDisplay,
  getActiveAttendanceEmployees,
  getDailyAttendanceRegister,
  getISTTodayDateStr,
  toggleEmployeeBreak,
} from '../../../services/hrAttendanceService';
import { acquireExactDeviceLocation } from '../../../utils/exactLocation';
import {
  AttendanceStatusBadge,
  HRAttendanceHeaderBar,
  useHRAttendanceRealtime,
} from './HRAttendanceShared';

export const EmployeeCheckInOutPage: React.FC = () => {
  const user = useAuthStore((s) => s.user);
  const addToast = useUIStore((s) => s.addToast);
  const actorRole = user?.customClaims?.role;
  const { tick, conn, isSyncing, triggerSync } = useHRAttendanceRealtime();

  const todayStr = getISTTodayDateStr();
  const employees = useMemo(() => getActiveAttendanceEmployees(actorRole), [actorRole, tick]);
  const [selectedEmpId, setSelectedEmpId] = useState<string>('');
  const [source, setSource] = useState<AttendanceSourceType>('WEB');
  const [workMode, setWorkMode] = useState<AttendanceWorkMode>('OFFICE');
  const [remarks, setRemarks] = useState('');
  const [captureLocation, setCaptureLocation] = useState(false);
  const [isBusy, setIsBusy] = useState(false);

  const activeEmployee = useMemo(() => {
    if (selectedEmpId) return employees.find((e) => e.employeeId === selectedEmpId) || null;
    return employees[0] || null;
  }, [employees, selectedEmpId]);

  const todayRows = useMemo(
    () => getDailyAttendanceRegister({ date: todayStr, actorRole }),
    [todayStr, actorRole, tick]
  );

  const selectedRow = useMemo(
    () =>
      activeEmployee
        ? todayRows.find((r) => r.employeeId === activeEmployee.employeeId) || null
        : null,
    [todayRows, activeEmployee]
  );

  const getRealDeviceSnapshot = () =>
    typeof navigator !== 'undefined'
      ? {
          userAgent: navigator.userAgent.slice(0, 120),
          platform: (navigator as any).platform || 'Web Browser',
          deviceLabel: source === 'BIOMETRIC' ? 'Biometric Terminal' : source === 'QR' ? 'QR Terminal' : 'Web Workstation',
        }
      : undefined;

  const resolveOptionalGenuineLocation = async (): Promise<AttendanceLocationSnapshot | undefined> => {
    if (!captureLocation) return undefined;
    try {
      const exact = await acquireExactDeviceLocation({ timeoutMs: 8000 });
      return {
        lat: exact.lat,
        lng: exact.lng,
        address: exact.address,
        accuracy: exact.accuracy,
        withinGeofence: true,
      };
    } catch {
      addToast({
        type: 'warning',
        title: 'Location Unavailable',
        message: 'Browser GPS unavailable; recording punch without fabricated location.',
      });
      return undefined;
    }
  };

  const handleCheckIn = async () => {
    if (!user || !activeEmployee) return;
    setIsBusy(true);
    try {
      const location = await resolveOptionalGenuineLocation();
      checkInEmployeeSession(
        {
          employeeId: activeEmployee.employeeId,
          employeeName: activeEmployee.name,
          branchId: activeEmployee.branchId,
          branchName: activeEmployee.branchName,
          department: activeEmployee.department,
          designation: activeEmployee.designation,
          role: activeEmployee.role,
          source,
          workMode,
          location,
          deviceInfo: getRealDeviceSnapshot(),
          remarks: remarks.trim() || undefined,
        },
        user
      );
      addToast({
        type: 'success',
        title: 'Checked In Successfully',
        message: `${activeEmployee.name} checked in (${source} / ${workMode}).`,
      });
      setRemarks('');
    } catch (err: any) {
      addToast({ type: 'error', title: 'Check-in Blocked', message: err?.message });
    } finally {
      setIsBusy(false);
    }
  };

  const handleCheckOut = async () => {
    if (!user || !activeEmployee) return;
    setIsBusy(true);
    try {
      const location = await resolveOptionalGenuineLocation();
      checkOutEmployeeSession(
        {
          employeeId: activeEmployee.employeeId,
          location,
          remarks: remarks.trim() || undefined,
        },
        user
      );
      addToast({
        type: 'success',
        title: 'Checked Out Successfully',
        message: `${activeEmployee.name} work session finalized & hours calculated.`,
      });
      setRemarks('');
    } catch (err: any) {
      addToast({ type: 'error', title: 'Check-out Blocked', message: err?.message });
    } finally {
      setIsBusy(false);
    }
  };

  const handleBreak = (action: 'START' | 'END') => {
    if (!user || !activeEmployee) return;
    try {
      toggleEmployeeBreak({ employeeId: activeEmployee.employeeId, action }, user);
      addToast({
        type: 'info',
        title: action === 'START' ? 'Break Started' : 'Break Ended',
        message: `${activeEmployee.name} break status updated.`,
      });
    } catch (err: any) {
      addToast({ type: 'error', title: 'Break Action Blocked', message: err?.message });
    }
  };

  return (
    <div className="space-y-5 font-jakarta pb-10">
      <HRAttendanceHeaderBar
        title="Employee Check-in / Check-out Management"
        subtitle="Multi-channel attendance capture (Web, Mobile, Field, WFH, HR Manual, Biometric/QR), split shifts & break tracking."
        conn={conn}
        isSyncing={isSyncing}
        onSync={triggerSync}
      />

      {employees.length === 0 ? (
        <div className="bg-white rounded-2xl border border-slate-200 p-12 text-center">
          <p className="text-sm font-extrabold text-[#0B1F3A]">No Enrolled Active Employees Available</p>
          <p className="text-xs text-slate-500 mt-1">
            Add staff members in Employee Master before recording check-ins or check-outs.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
          {/* Control Terminal */}
          <div className="bg-white rounded-2xl border border-slate-200 p-5 space-y-4 shadow-xs">
            <h2 className="text-xs font-extrabold uppercase tracking-wider text-[#0B1F3A] flex items-center gap-2">
              <UserCheck size={15} className="text-[#D4AF37]" />
              <span>Attendance Terminal ({todayStr})</span>
            </h2>

            <div className="space-y-3 text-xs">
              <div>
                <label className="block font-bold text-slate-600 mb-1">Select Employee</label>
                <select
                  value={activeEmployee?.employeeId || ''}
                  onChange={(e) => setSelectedEmpId(e.target.value)}
                  className="w-full h-10 px-3 rounded-xl border border-slate-200 font-bold text-[#0B1F3A] bg-slate-50"
                >
                  {employees.map((e) => (
                    <option key={e.employeeId} value={e.employeeId}>
                      {e.name} ({e.employeeId}) — {e.branchName}
                    </option>
                  ))}
                </select>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-bold text-slate-600 mb-1">Attendance Source</label>
                  <select
                    value={source}
                    onChange={(e) => setSource(e.target.value as AttendanceSourceType)}
                    className="w-full h-10 px-3 rounded-xl border border-slate-200 font-semibold bg-slate-50"
                  >
                    <option value="WEB">Web Portal</option>
                    <option value="MOBILE">Mobile App</option>
                    <option value="HR_MANUAL">HR Manual</option>
                    <option value="FIELD">Field Check-in</option>
                    <option value="WFH">Work From Home</option>
                    <option value="BIOMETRIC">Biometric Sync</option>
                    <option value="QR">QR Attendance</option>
                  </select>
                </div>

                <div>
                  <label className="block font-bold text-slate-600 mb-1">Work Mode</label>
                  <select
                    value={workMode}
                    onChange={(e) => setWorkMode(e.target.value as AttendanceWorkMode)}
                    className="w-full h-10 px-3 rounded-xl border border-slate-200 font-semibold bg-slate-50"
                  >
                    <option value="OFFICE">Office / Branch</option>
                    <option value="FIELD">Field Operations</option>
                    <option value="WFH">Work From Home</option>
                  </select>
                </div>
              </div>

              <label className="flex items-center gap-2 p-2.5 rounded-xl bg-slate-50 border border-slate-200 cursor-pointer">
                <input
                  type="checkbox"
                  checked={captureLocation}
                  onChange={(e) => setCaptureLocation(e.target.checked)}
                />
                <MapPin size={14} className="text-[#0B1F3A]" />
                <span className="font-semibold text-slate-700">
                  Attach live device GPS coordinates (only if granted by browser)
                </span>
              </label>

              <div>
                <label className="block font-bold text-slate-600 mb-1">Session Remarks (Optional)</label>
                <input
                  type="text"
                  value={remarks}
                  onChange={(e) => setRemarks(e.target.value)}
                  placeholder="Shift note, split session note, or WFH reason..."
                  className="w-full h-10 px-3 rounded-xl border border-slate-200"
                />
              </div>

              <div className="grid grid-cols-2 gap-2.5 pt-1">
                <button
                  type="button"
                  disabled={isBusy}
                  onClick={handleCheckIn}
                  className="h-10 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-extrabold inline-flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50"
                >
                  <LogIn size={14} />
                  <span>Check In</span>
                </button>
                <button
                  type="button"
                  disabled={isBusy}
                  onClick={handleCheckOut}
                  className="h-10 rounded-xl bg-[#0B1F3A] hover:bg-[#142B4E] text-[#F5D061] font-extrabold inline-flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50"
                >
                  <LogOut size={14} />
                  <span>Check Out</span>
                </button>
                <button
                  type="button"
                  disabled={isBusy}
                  onClick={() => handleBreak('START')}
                  className="h-9 rounded-xl bg-sky-50 hover:bg-sky-100 text-sky-800 border border-sky-200 font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  <Coffee size={13} />
                  <span>Break Start</span>
                </button>
                <button
                  type="button"
                  disabled={isBusy}
                  onClick={() => handleBreak('END')}
                  className="h-9 rounded-xl bg-amber-50 hover:bg-amber-100 text-amber-800 border border-amber-200 font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  <Clock size={13} />
                  <span>Break End</span>
                </button>
              </div>
            </div>

            <div className="pt-2 border-t border-slate-100 flex flex-wrap gap-2 text-[10.5px] text-slate-500">
              <span className="inline-flex items-center gap-1"><ShieldCheck size={12} className="text-emerald-600" /> Duplicate check-in guard active</span>
              <span className="inline-flex items-center gap-1"><QrCode size={12} className="text-[#0B1F3A]" /> Split &amp; overnight shift ready</span>
              <span className="inline-flex items-center gap-1"><Smartphone size={12} className="text-[#0B1F3A]" /> Server IST timestamps</span>
            </div>
          </div>

          {/* Selected Employee Live Session Detail + Multi-Session List */}
          <div className="lg:col-span-2 bg-white rounded-2xl border border-slate-200 p-5 space-y-4 shadow-xs">
            {selectedRow ? (
              <>
                <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-3">
                  <div>
                    <h3 className="text-base font-extrabold text-[#0B1F3A]">{selectedRow.employeeName}</h3>
                    <p className="text-xs text-slate-500">
                      {selectedRow.employeeCode} • {selectedRow.branchName} • Shift:{' '}
                      {selectedRow.assignedShiftName} ({selectedRow.expectedCheckIn} –{' '}
                      {selectedRow.expectedCheckOut})
                    </p>
                  </div>
                  <AttendanceStatusBadge
                    status={selectedRow.primaryStatus}
                    secondaryTags={selectedRow.secondaryTags}
                    size="md"
                  />
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
                  <div className="p-3 rounded-xl bg-slate-50 border border-slate-200">
                    <span className="text-[10px] font-bold uppercase text-slate-500">First Check-in</span>
                    <div className="font-manrope font-extrabold text-sm text-[#0B1F3A] mt-0.5">
                      {formatTimeDisplay(selectedRow.actualCheckIn)}
                    </div>
                  </div>
                  <div className="p-3 rounded-xl bg-slate-50 border border-slate-200">
                    <span className="text-[10px] font-bold uppercase text-slate-500">Latest Check-out</span>
                    <div className="font-manrope font-extrabold text-sm text-[#0B1F3A] mt-0.5">
                      {formatTimeDisplay(selectedRow.actualCheckOut)}
                    </div>
                  </div>
                  <div className="p-3 rounded-xl bg-slate-50 border border-slate-200">
                    <span className="text-[10px] font-bold uppercase text-slate-500">Break Total</span>
                    <div className="font-manrope font-extrabold text-sm text-[#0B1F3A] mt-0.5">
                      {selectedRow.breakDurationMinutes} mins
                    </div>
                  </div>
                  <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200">
                    <span className="text-[10px] font-bold uppercase text-emerald-700">Net Worked</span>
                    <div className="font-manrope font-extrabold text-sm text-emerald-800 mt-0.5">
                      {formatMinutesToDuration(selectedRow.totalWorkingMinutes)}
                    </div>
                  </div>
                </div>

                {/* Work Sessions & Breaks */}
                <div>
                  <h4 className="text-xs font-extrabold uppercase text-[#0B1F3A] mb-2">
                    Today's Work Sessions ({selectedRow.sessions.length})
                  </h4>
                  {selectedRow.sessions.length === 0 ? (
                    <div className="p-6 rounded-xl border border-dashed border-slate-200 text-center text-xs text-slate-500">
                      No sessions recorded today via Check-in terminal.
                    </div>
                  ) : (
                    <div className="space-y-2">
                      {selectedRow.sessions.map((ses) => (
                        <div
                          key={ses.id}
                          className="p-3 rounded-xl border border-slate-200 bg-slate-50/70 flex flex-wrap items-center justify-between gap-2 text-xs"
                        >
                          <div>
                            <div className="font-bold text-[#0B1F3A]">
                              Session #{ses.sessionIndex} • {ses.source} ({ses.workMode})
                            </div>
                            <div className="text-[11px] text-slate-600 font-manrope mt-0.5">
                              In: {formatTimeDisplay(ses.checkInAt)} • Out:{' '}
                              {ses.checkOutAt ? formatTimeDisplay(ses.checkOutAt) : 'Active'} • Breaks:{' '}
                              {ses.breaks.length} ({ses.totalBreakMinutes}m)
                            </div>
                            {ses.locationData?.address && (
                              <div className="text-[10.5px] text-slate-500 mt-0.5 flex items-center gap-1">
                                <MapPin size={11} /> {ses.locationData.address}
                              </div>
                            )}
                          </div>
                          <span className="font-manrope font-extrabold text-[#0B1F3A]">
                            {ses.checkOutAt ? formatMinutesToDuration(ses.workMinutes) : 'Working'}
                          </span>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </>
            ) : (
              <div className="p-10 text-center text-xs text-slate-500">
                Select an employee to view session status.
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
};

export default EmployeeCheckInOutPage;
