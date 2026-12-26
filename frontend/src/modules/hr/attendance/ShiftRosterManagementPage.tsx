// ──────────────────────────────────────────────────
// Golden Leaf Finance — Shift & Roster Management
// Regular, Rotational, Night, Flexible & Split Shifts
// Bulk Employee Assignment • Holidays • Attendance Policy Rules
// ──────────────────────────────────────────────────

import React, { useMemo, useState } from 'react';
import { Calendar, Clock, Plus, Settings, Trash2, Users } from 'lucide-react';
import { useAuthStore, useUIStore } from '../../../store';
import { getStoredBranches } from '../../../services/branchService';
import type { ShiftDefinition, ShiftType, WeekdayCode } from '../../../types/hrAttendance.types';
import {
  assignShiftsBulk,
  deleteHoliday,
  getActiveAttendanceEmployees,
  getAttendancePolicy,
  getHolidays,
  getISTTodayDateStr,
  getShiftAssignments,
  getShifts,
  saveAttendancePolicy,
  saveHoliday,
  saveShift,
} from '../../../services/hrAttendanceService';
import { HRAttendanceHeaderBar, useHRAttendanceRealtime } from './HRAttendanceShared';

const WEEKDAYS: WeekdayCode[] = ['SUN', 'MON', 'TUE', 'WED', 'THU', 'FRI', 'SAT'];

export const ShiftRosterManagementPage: React.FC = () => {
  const user = useAuthStore((s) => s.user);
  const addToast = useUIStore((s) => s.addToast);
  const actorRole = user?.customClaims?.role;
  const { tick, conn, isSyncing, triggerSync } = useHRAttendanceRealtime();

  const [tab, setTab] = useState<'shifts' | 'assign' | 'holidays' | 'policy'>('shifts');

  const shifts = useMemo(() => getShifts(), [tick]);
  const assignments = useMemo(() => getShiftAssignments(), [tick]);
  const holidays = useMemo(() => getHolidays(), [tick]);
  const defaultPolicy = useMemo(() => getAttendancePolicy(null), [tick]);
  const branches = useMemo(() => getStoredBranches(), [tick]);
  const employees = useMemo(() => getActiveAttendanceEmployees(actorRole), [actorRole, tick]);

  // Create / Edit Shift State
  const [editingShiftId, setEditingShiftId] = useState<string | undefined>(undefined);
  const [shiftName, setShiftName] = useState('');
  const [shiftCode, setShiftCode] = useState('');
  const [shiftType, setShiftType] = useState<ShiftType>('REGULAR');
  const [startTime, setStartTime] = useState('09:30');
  const [endTime, setEndTime] = useState('18:30');
  const [isOvernight, setIsOvernight] = useState(false);
  const [graceMinutes, setGraceMinutes] = useState(15);
  const [breakMinutes, setBreakMinutes] = useState(45);
  const [halfDayMins, setHalfDayMins] = useState(240);
  const [fullDayMins, setFullDayMins] = useState(480);
  const [otEligible, setOtEligible] = useState(true);
  const [otThresholdMins, setOtThresholdMins] = useState(30);
  const [weeklyOffs, setWeeklyOffs] = useState<WeekdayCode[]>(['SUN']);
  const [shiftBranchId, setShiftBranchId] = useState('');
  const [shiftDept, setShiftDept] = useState('');

  // Bulk Shift Assignment State
  const [selectedEmpIds, setSelectedEmpIds] = useState<string[]>([]);
  const [assignShiftId, setAssignShiftId] = useState('');
  const [effectiveFrom, setEffectiveFrom] = useState(() => getISTTodayDateStr());
  const [effectiveTo, setEffectiveTo] = useState('');

  // Holiday State
  const [holidayDate, setHolidayDate] = useState(() => getISTTodayDateStr());
  const [holidayName, setHolidayName] = useState('');
  const [holidayBranchId, setHolidayBranchId] = useState('');
  const [holidayType, setHolidayType] = useState<'PUBLIC' | 'COMPANY' | 'OPTIONAL' | 'REGIONAL'>('PUBLIC');

  // Policy State
  const [polCutoffMins, setPolCutoffMins] = useState(defaultPolicy.cutoffMinutesAfterShiftStart);
  const [polGraceMins, setPolGraceMins] = useState(defaultPolicy.graceMinutes);
  const [polMarkAbsent, setPolMarkAbsent] = useState(defaultPolicy.markAbsentAfterCutoff);
  const [polAutoLateDeduct, setPolAutoLateDeduct] = useState(defaultPolicy.allowAutoLateDeduction);
  const [polOtMultiplier, setPolOtMultiplier] = useState(defaultPolicy.overtimeMultiplier);

  const loadShiftForEdit = (s: ShiftDefinition) => {
    setEditingShiftId(s.id);
    setShiftName(s.name);
    setShiftCode(s.code);
    setShiftType(s.shiftType);
    setStartTime(s.startTime);
    setEndTime(s.endTime);
    setIsOvernight(s.isOvernight);
    setGraceMinutes(s.graceMinutes);
    setBreakMinutes(s.breakMinutes);
    setHalfDayMins(s.halfDayThresholdMinutes);
    setFullDayMins(s.fullDayThresholdMinutes);
    setOtEligible(s.overtimeEligible);
    setOtThresholdMins(s.overtimeThresholdMinutes);
    setWeeklyOffs(s.weeklyOffDays);
    setShiftBranchId(s.branchId || '');
    setShiftDept(s.department || '');
  };

  const resetShiftForm = () => {
    setEditingShiftId(undefined);
    setShiftName('');
    setShiftCode('');
    setShiftType('REGULAR');
    setStartTime('09:30');
    setEndTime('18:30');
    setIsOvernight(false);
    setGraceMinutes(15);
    setBreakMinutes(45);
    setHalfDayMins(240);
    setFullDayMins(480);
    setOtEligible(true);
    setOtThresholdMins(30);
    setWeeklyOffs(['SUN']);
    setShiftBranchId('');
    setShiftDept('');
  };

  const handleSaveShift = (e: React.FormEvent) => {
    e.preventDefault();
    if (!user) return;
    try {
      saveShift(
        {
          id: editingShiftId,
          name: shiftName,
          code: shiftCode,
          shiftType,
          startTime,
          endTime,
          isOvernight,
          graceMinutes,
          breakMinutes,
          halfDayThresholdMinutes: halfDayMins,
          fullDayThresholdMinutes: fullDayMins,
          overtimeEligible: otEligible,
          overtimeThresholdMinutes: otThresholdMins,
          weeklyOffDays: weeklyOffs,
          branchId: shiftBranchId || null,
          department: shiftDept.trim() || null,
          isActive: true,
          createdBy: user.uid,
        },
        user
      );
      addToast({ type: 'success', title: 'Shift Saved', message: `Shift "${shiftName}" active in roster engine.` });
      resetShiftForm();
    } catch (err: any) {
      addToast({ type: 'error', title: 'Save Failed', message: err?.message });
    }
  };

  const handleBulkAssign = (e: React.FormEvent) => {
    e.preventDefault();
    if (!user) return;
    try {
      const targetShiftId = assignShiftId || shifts[0]?.id;
      const list = assignShiftsBulk(
        {
          employeeIds: selectedEmpIds,
          shiftId: targetShiftId,
          effectiveFrom,
          effectiveTo: effectiveTo || null,
        },
        user
      );
      addToast({
        type: 'success',
        title: 'Shifts Assigned',
        message: `Assigned shift to ${list.length} employee(s) effective ${effectiveFrom}.`,
      });
      setSelectedEmpIds([]);
    } catch (err: any) {
      addToast({ type: 'error', title: 'Assignment Failed', message: err?.message });
    }
  };

  const handleAddHoliday = (e: React.FormEvent) => {
    e.preventDefault();
    if (!user) return;
    try {
      saveHoliday(
        {
          holidayDate,
          name: holidayName,
          branchId: holidayBranchId || null,
          holidayType,
          createdBy: user.uid,
        },
        user
      );
      addToast({ type: 'success', title: 'Holiday Added', message: `${holidayName} (${holidayDate}) added.` });
      setHolidayName('');
    } catch (err: any) {
      addToast({ type: 'error', title: 'Failed', message: err?.message });
    }
  };

  const handleSavePolicy = (e: React.FormEvent) => {
    e.preventDefault();
    if (!user) return;
    saveAttendancePolicy(
      {
        cutoffMinutesAfterShiftStart: polCutoffMins,
        graceMinutes: polGraceMins,
        markAbsentAfterCutoff: polMarkAbsent,
        allowAutoLateDeduction: polAutoLateDeduct,
        overtimeMultiplier: polOtMultiplier,
      },
      user
    );
    addToast({ type: 'success', title: 'Policy Updated', message: 'Company attendance policy saved.' });
  };

  return (
    <div className="space-y-5 font-jakarta pb-10">
      <HRAttendanceHeaderBar
        title="Shift & Roster Management"
        subtitle="Configure Regular, Rotational, Night/Overnight, Flexible & Split shifts, effective assignments, holidays & policies."
        conn={conn}
        isSyncing={isSyncing}
        onSync={triggerSync}
      />

      <div className="flex flex-wrap gap-2">
        {[
          { id: 'shifts', label: `Shifts Master (${shifts.length})`, icon: <Clock size={14} /> },
          { id: 'assign', label: `Employee Shift Assignments (${assignments.length})`, icon: <Users size={14} /> },
          { id: 'holidays', label: `Holiday Calendar (${holidays.length})`, icon: <Calendar size={14} /> },
          { id: 'policy', label: 'Attendance Policy', icon: <Settings size={14} /> },
        ].map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => setTab(t.id as any)}
            className={`px-3.5 py-2 rounded-xl text-xs font-bold border inline-flex items-center gap-1.5 cursor-pointer ${
              tab === t.id ? 'bg-[#0B1F3A] text-[#F5D061] border-[#0B1F3A]' : 'bg-white text-slate-700 border-slate-200'
            }`}
          >
            {t.icon}
            <span>{t.label}</span>
          </button>
        ))}
      </div>

      {/* TAB 1: Shifts Master */}
      {tab === 'shifts' && (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
          <form onSubmit={handleSaveShift} className="bg-white rounded-2xl border border-slate-200 p-5 space-y-3 text-xs shadow-xs">
            <h3 className="text-xs font-extrabold uppercase text-[#0B1F3A] flex items-center gap-1.5">
              <Plus size={14} className="text-[#D4AF37]" />
              <span>{editingShiftId ? 'Edit Shift' : 'Create New Shift'}</span>
            </h3>

            <div className="grid grid-cols-2 gap-2.5">
              <div>
                <label className="block font-bold mb-1">Shift Name *</label>
                <input required value={shiftName} onChange={(e) => setShiftName(e.target.value)} placeholder="Night Vault Shift" className="w-full h-9 px-3 rounded-xl border border-slate-200" />
              </div>
              <div>
                <label className="block font-bold mb-1">Code *</label>
                <input required value={shiftCode} onChange={(e) => setShiftCode(e.target.value)} placeholder="NIGHT-01" className="w-full h-9 px-3 rounded-xl border border-slate-200 uppercase" />
              </div>
            </div>

            <div className="grid grid-cols-3 gap-2.5">
              <div>
                <label className="block font-bold mb-1">Shift Type</label>
                <select value={shiftType} onChange={(e) => setShiftType(e.target.value as ShiftType)} className="w-full h-9 px-2 rounded-xl border border-slate-200 font-semibold">
                  <option value="REGULAR">Regular</option>
                  <option value="ROTATIONAL">Rotational</option>
                  <option value="NIGHT">Night</option>
                  <option value="FLEXIBLE">Flexible</option>
                  <option value="SPLIT">Split</option>
                </select>
              </div>
              <div>
                <label className="block font-bold mb-1">Start (IST)</label>
                <input type="time" value={startTime} onChange={(e) => setStartTime(e.target.value)} className="w-full h-9 px-2 rounded-xl border border-slate-200" />
              </div>
              <div>
                <label className="block font-bold mb-1">End (IST)</label>
                <input type="time" value={endTime} onChange={(e) => setEndTime(e.target.value)} className="w-full h-9 px-2 rounded-xl border border-slate-200" />
              </div>
            </div>

            <div className="grid grid-cols-2 gap-2.5">
              <div>
                <label className="block font-bold mb-1">Grace (mins)</label>
                <input type="number" min={0} max={120} value={graceMinutes} onChange={(e) => setGraceMinutes(Number(e.target.value) || 0)} className="w-full h-9 px-3 rounded-xl border border-slate-200" />
              </div>
              <div>
                <label className="block font-bold mb-1">Break Allowance (mins)</label>
                <input type="number" min={0} max={180} value={breakMinutes} onChange={(e) => setBreakMinutes(Number(e.target.value) || 0)} className="w-full h-9 px-3 rounded-xl border border-slate-200" />
              </div>
            </div>

            <div className="grid grid-cols-2 gap-2.5">
              <div>
                <label className="block font-bold mb-1">Branch Scope</label>
                <select value={shiftBranchId} onChange={(e) => setShiftBranchId(e.target.value)} className="w-full h-9 px-2 rounded-xl border border-slate-200">
                  <option value="">Company-wide</option>
                  {branches.map((b) => (
                    <option key={b.id} value={b.id}>{b.name}</option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block font-bold mb-1">Department Scope</label>
                <input value={shiftDept} onChange={(e) => setShiftDept(e.target.value)} placeholder="Optional (e.g. Operations)" className="w-full h-9 px-3 rounded-xl border border-slate-200" />
              </div>
            </div>

            <div>
              <label className="block font-bold mb-1">Weekly Off Days</label>
              <div className="flex flex-wrap gap-1.5">
                {WEEKDAYS.map((day) => {
                  const active = weeklyOffs.includes(day);
                  return (
                    <button
                      key={day}
                      type="button"
                      onClick={() =>
                        setWeeklyOffs((prev) =>
                          prev.includes(day) ? prev.filter((x) => x !== day) : [...prev, day]
                        )
                      }
                      className={`px-2 py-1 rounded-lg border text-[10.5px] font-bold cursor-pointer ${
                        active ? 'bg-[#0B1F3A] text-[#F5D061] border-[#0B1F3A]' : 'bg-slate-50 text-slate-600 border-slate-200'
                      }`}
                    >
                      {day}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="flex flex-wrap gap-4 pt-1">
              <label className="inline-flex items-center gap-1.5 font-semibold cursor-pointer">
                <input type="checkbox" checked={isOvernight} onChange={(e) => setIsOvernight(e.target.checked)} />
                <span>Overnight Shift</span>
              </label>
              <label className="inline-flex items-center gap-1.5 font-semibold cursor-pointer">
                <input type="checkbox" checked={otEligible} onChange={(e) => setOtEligible(e.target.checked)} />
                <span>Overtime Eligible</span>
              </label>
            </div>

            <div className="flex gap-2 pt-2">
              <button type="submit" className="flex-1 h-9 rounded-xl bg-[#0B1F3A] text-[#F5D061] font-extrabold cursor-pointer">
                {editingShiftId ? 'Update Shift' : 'Create Shift'}
              </button>
              {editingShiftId && (
                <button type="button" onClick={resetShiftForm} className="px-3 h-9 rounded-xl border font-bold cursor-pointer">
                  Cancel
                </button>
              )}
            </div>
          </form>

          <div className="lg:col-span-2 bg-white rounded-2xl border border-slate-200 overflow-hidden shadow-xs">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-[#0B1F3A] text-[#F5D061] text-[10.5px] font-bold uppercase">
                  <tr>
                    <th className="py-3 px-4">Shift</th>
                    <th className="py-3 px-4">Type &amp; Timing</th>
                    <th className="py-3 px-4">Grace / Break</th>
                    <th className="py-3 px-4">Week Off</th>
                    <th className="py-3 px-4 text-right">Edit</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {shifts.map((s) => (
                    <tr key={s.id} className="hover:bg-slate-50">
                      <td className="py-3 px-4">
                        <div className="font-bold text-[#0B1F3A]">{s.name}</div>
                        <div className="text-[10.5px] text-slate-500 font-manrope">{s.code}</div>
                      </td>
                      <td className="py-3 px-4">
                        <span className="font-bold">{s.shiftType}</span> • {s.startTime} – {s.endTime}
                        {s.isOvernight && <span className="ml-1.5 px-1.5 py-0.5 rounded bg-indigo-50 text-indigo-700 text-[10px] font-bold">Overnight</span>}
                      </td>
                      <td className="py-3 px-4 font-manrope">{s.graceMinutes}m grace • {s.breakMinutes}m break</td>
                      <td className="py-3 px-4 font-bold">{s.weeklyOffDays.join(', ')}</td>
                      <td className="py-3 px-4 text-right">
                        <button type="button" onClick={() => loadShiftForEdit(s)} className="px-2.5 py-1 rounded-lg bg-slate-100 hover:bg-slate-200 font-bold cursor-pointer">
                          Edit
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* TAB 2: Bulk & Individual Assignments */}
      {tab === 'assign' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
          <form onSubmit={handleBulkAssign} className="bg-white rounded-2xl border border-slate-200 p-5 space-y-3 text-xs shadow-xs">
            <h3 className="text-xs font-extrabold uppercase text-[#0B1F3A]">Bulk &amp; Effective-Date Shift Assignment</h3>
            <div>
              <label className="block font-bold mb-1">Target Shift</label>
              <select value={assignShiftId || shifts[0]?.id || ''} onChange={(e) => setAssignShiftId(e.target.value)} className="w-full h-9 px-3 rounded-xl border border-slate-200 font-bold">
                {shifts.map((s) => (
                  <option key={s.id} value={s.id}>{s.name} ({s.startTime}–{s.endTime})</option>
                ))}
              </select>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block font-bold mb-1">Effective From *</label>
                <input type="date" required value={effectiveFrom} onChange={(e) => setEffectiveFrom(e.target.value)} className="w-full h-9 px-3 rounded-xl border border-slate-200" />
              </div>
              <div>
                <label className="block font-bold mb-1">Effective To (Optional)</label>
                <input type="date" value={effectiveTo} onChange={(e) => setEffectiveTo(e.target.value)} className="w-full h-9 px-3 rounded-xl border border-slate-200" />
              </div>
            </div>
            <div>
              <div className="flex justify-between items-center mb-1">
                <label className="font-bold">Select Employees ({selectedEmpIds.length} selected)</label>
                <button
                  type="button"
                  onClick={() =>
                    setSelectedEmpIds(
                      selectedEmpIds.length === employees.length ? [] : employees.map((e) => e.employeeId)
                    )
                  }
                  className="text-[11px] font-bold text-[#0B1F3A] underline cursor-pointer"
                >
                  {selectedEmpIds.length === employees.length ? 'Clear All' : 'Select All Active'}
                </button>
              </div>
              <div className="max-h-56 overflow-y-auto border border-slate-200 rounded-xl divide-y divide-slate-100">
                {employees.length === 0 ? (
                  <div className="p-4 text-center text-slate-500">No active employees found.</div>
                ) : (
                  employees.map((e) => (
                    <label key={e.employeeId} className="flex items-center gap-2.5 p-2.5 hover:bg-slate-50 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={selectedEmpIds.includes(e.employeeId)}
                        onChange={() =>
                          setSelectedEmpIds((prev) =>
                            prev.includes(e.employeeId)
                              ? prev.filter((x) => x !== e.employeeId)
                              : [...prev, e.employeeId]
                          )
                        }
                      />
                      <div>
                        <div className="font-bold text-[#0B1F3A]">{e.name}</div>
                        <div className="text-[10.5px] text-slate-500">{e.employeeId} • {e.branchName} • {e.department}</div>
                      </div>
                    </label>
                  ))
                )}
              </div>
            </div>
            <button type="submit" disabled={selectedEmpIds.length === 0} className="w-full h-10 rounded-xl bg-[#0B1F3A] text-[#F5D061] font-extrabold cursor-pointer disabled:opacity-50">
              Assign Shift to Selected ({selectedEmpIds.length})
            </button>
          </form>

          <div className="bg-white rounded-2xl border border-slate-200 overflow-hidden shadow-xs">
            <div className="p-4 bg-slate-50 border-b text-xs font-extrabold text-[#0B1F3A] uppercase">
              Effective Shift Assignment History
            </div>
            {assignments.length === 0 ? (
              <div className="p-10 text-center text-xs text-slate-500">
                All employees currently follow their branch/department or default shift schedule.
              </div>
            ) : (
              <div className="overflow-x-auto max-h-[380px]">
                <table className="w-full text-left text-xs">
                  <thead className="bg-slate-50 border-b text-[10.5px] font-bold uppercase text-slate-600">
                    <tr>
                      <th className="py-2.5 px-4">Employee ID</th>
                      <th className="py-2.5 px-4">Shift</th>
                      <th className="py-2.5 px-4">Effective Window</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {assignments.map((a) => {
                      const sh = shifts.find((s) => s.id === a.shiftId);
                      return (
                        <tr key={a.id}>
                          <td className="py-2.5 px-4 font-bold text-[#0B1F3A]">{a.employeeId}</td>
                          <td className="py-2.5 px-4">{sh?.name || a.shiftId}</td>
                          <td className="py-2.5 px-4 font-manrope">
                            {a.effectiveFrom} &rarr; {a.effectiveTo || 'Ongoing'}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      )}

      {/* TAB 3: Holiday Calendar */}
      {tab === 'holidays' && (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
          <form onSubmit={handleAddHoliday} className="bg-white rounded-2xl border border-slate-200 p-5 space-y-3 text-xs shadow-xs">
            <h3 className="text-xs font-extrabold uppercase text-[#0B1F3A]">Add Company / Branch Holiday</h3>
            <div>
              <label className="block font-bold mb-1">Holiday Date *</label>
              <input type="date" required value={holidayDate} onChange={(e) => setHolidayDate(e.target.value)} className="w-full h-9 px-3 rounded-xl border border-slate-200" />
            </div>
            <div>
              <label className="block font-bold mb-1">Holiday Name *</label>
              <input required value={holidayName} onChange={(e) => setHolidayName(e.target.value)} placeholder="e.g. Pongal Festival" className="w-full h-9 px-3 rounded-xl border border-slate-200" />
            </div>
            <div>
              <label className="block font-bold mb-1">Branch Applicability</label>
              <select value={holidayBranchId} onChange={(e) => setHolidayBranchId(e.target.value)} className="w-full h-9 px-3 rounded-xl border border-slate-200">
                <option value="">All Branches (Company-wide)</option>
                {branches.map((b) => (
                  <option key={b.id} value={b.id}>{b.name}</option>
                ))}
              </select>
            </div>
            <div>
              <label className="block font-bold mb-1">Type</label>
              <select value={holidayType} onChange={(e) => setHolidayType(e.target.value as any)} className="w-full h-9 px-3 rounded-xl border border-slate-200">
                <option value="PUBLIC">Public Holiday</option>
                <option value="COMPANY">Company Holiday</option>
                <option value="REGIONAL">Regional Holiday</option>
                <option value="OPTIONAL">Optional Holiday</option>
              </select>
            </div>
            <button type="submit" className="w-full h-9 rounded-xl bg-[#0B1F3A] text-[#F5D061] font-extrabold cursor-pointer">
              Add Holiday
            </button>
          </form>

          <div className="lg:col-span-2 bg-white rounded-2xl border border-slate-200 overflow-hidden shadow-xs">
            {holidays.length === 0 ? (
              <div className="p-10 text-center text-xs text-slate-500">No holidays configured yet.</div>
            ) : (
              <table className="w-full text-left text-xs">
                <thead className="bg-[#0B1F3A] text-[#F5D061] text-[10.5px] font-bold uppercase">
                  <tr>
                    <th className="py-3 px-4">Date</th>
                    <th className="py-3 px-4">Holiday Name</th>
                    <th className="py-3 px-4">Scope</th>
                    <th className="py-3 px-4">Type</th>
                    <th className="py-3 px-4 text-right">Remove</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {holidays.map((h) => (
                    <tr key={h.id}>
                      <td className="py-2.5 px-4 font-manrope font-bold text-[#0B1F3A]">{h.holidayDate}</td>
                      <td className="py-2.5 px-4 font-bold">{h.name}</td>
                      <td className="py-2.5 px-4">{h.branchId ? branches.find((b) => b.id === h.branchId)?.name || h.branchId : 'All Branches'}</td>
                      <td className="py-2.5 px-4">{h.holidayType}</td>
                      <td className="py-2.5 px-4 text-right">
                        {user && (
                          <button type="button" onClick={() => deleteHoliday(h.id, user)} className="p-1.5 rounded-lg bg-rose-50 text-rose-700 cursor-pointer">
                            <Trash2 size={13} />
                          </button>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
        </div>
      )}

      {/* TAB 4: Policy Config */}
      {tab === 'policy' && (
        <form onSubmit={handleSavePolicy} className="bg-white rounded-2xl border border-slate-200 p-6 max-w-2xl space-y-4 text-xs shadow-xs">
          <h3 className="text-sm font-extrabold text-[#0B1F3A]">Company Attendance &amp; Payroll Cutoff Policy</h3>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className="block font-bold mb-1">Absent Cutoff (mins after shift start)</label>
              <input type="number" min={15} max={360} value={polCutoffMins} onChange={(e) => setPolCutoffMins(Number(e.target.value) || 60)} className="w-full h-9 px-3 rounded-xl border border-slate-200 font-manrope font-bold" />
            </div>
            <div>
              <label className="block font-bold mb-1">Default Grace Period (mins)</label>
              <input type="number" min={0} max={60} value={polGraceMins} onChange={(e) => setPolGraceMins(Number(e.target.value) || 0)} className="w-full h-9 px-3 rounded-xl border border-slate-200 font-manrope font-bold" />
            </div>
            <div>
              <label className="block font-bold mb-1">Overtime Multiplier</label>
              <input type="number" step="0.25" min={1} max={3} value={polOtMultiplier} onChange={(e) => setPolOtMultiplier(Number(e.target.value) || 1.5)} className="w-full h-9 px-3 rounded-xl border border-slate-200 font-manrope font-bold" />
            </div>
          </div>

          <label className="flex items-center gap-2.5 p-3 rounded-xl bg-slate-50 border border-slate-200 cursor-pointer">
            <input type="checkbox" checked={polMarkAbsent} onChange={(e) => setPolMarkAbsent(e.target.checked)} />
            <span className="font-semibold">
              Mark employee Absent only after shift start + cutoff elapsed (keeps status "Not Yet Checked In" beforehand)
            </span>
          </label>

          <label className="flex items-center gap-2.5 p-3 rounded-xl bg-amber-50 border border-amber-200 cursor-pointer">
            <input type="checkbox" checked={polAutoLateDeduct} onChange={(e) => setPolAutoLateDeduct(e.target.checked)} />
            <span className="font-semibold text-amber-900">
              Enable automatic LOP deduction for repeated late arrivals (disabled by default per HR protection policy)
            </span>
          </label>

          <button type="submit" className="px-5 py-2.5 rounded-xl bg-[#0B1F3A] text-[#F5D061] font-extrabold cursor-pointer">
            Save Attendance Policy
          </button>
        </form>
      )}
    </div>
  );
};

export default ShiftRosterManagementPage;
