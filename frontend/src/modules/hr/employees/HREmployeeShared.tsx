// ──────────────────────────────────────────────────
// Golden Leaf Finance — Centralized Employee Management Shared UI
// Executive Header, Dynamic Branch Context Filter, Live Sync Status,
// Permission Masking Helpers & 8-Tab Complete Employee Profile Modal
// ──────────────────────────────────────────────────

import React, { useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import { useLocation, useNavigate } from 'react-router-dom';
import {
  Building2,
  Calendar,
  CheckCircle2,
  Clock,
  Eye,
  EyeOff,
  FileText,
  Landmark,
  LayoutGrid,
  RefreshCw,
  ShieldCheck,
  UserCheck,
  UserMinus,
  Users,
  X,
} from 'lucide-react';
import { useAuthStore } from '../../../store';
import { getStoredBranches, fetchBranchesFromSupabase, type DetailedBranch } from '../../../services/branchService';
import { fetchStaffUsersFromSupabase } from '../../../services/staffService';
import { getStoredLeaveRequests, getLeaveBalance } from '../../../services/leaveService';
import { getEmployeeMonthlyProfile, getISTTodayDateStr, subscribeHRAttendanceRealtime, syncHRAttendanceFromCloud } from '../../../services/hrAttendanceService';
import { getSalaryRevisions } from '../../../services/hrPayrollService';
import {
  canRoleViewSensitivePII,
  HR_EMPLOYEE_UPDATED_EVENT,
  listEmployeeDocuments,
  listExitWorkflows,
  maskSensitiveValue,
  syncHREmployeeManagementFromCloud,
} from '../../../services/hrEmployeeManagementService';
import type { UnifiedEmployeeRecord } from '../../../types/hrEmployeeManagement.types';
import { Avatar } from '../../../components/ui';

export function useHREmployeeSync() {
  const [tick, setTick] = useState(0);
  const [isSyncing, setIsSyncing] = useState(false);

  useEffect(() => {
    void fetchBranchesFromSupabase();
    void fetchStaffUsersFromSupabase();
    void syncHREmployeeManagementFromCloud(false);

    const bump = () => setTick((t) => t + 1);
    const unsubAtt = subscribeHRAttendanceRealtime(bump);
    const events = [HR_EMPLOYEE_UPDATED_EVENT, 'glf_staff_updated', 'glf_branches_updated', 'storage'];
    events.forEach((ev) => window.addEventListener(ev, bump));
    return () => {
      unsubAtt();
      events.forEach((ev) => window.removeEventListener(ev, bump));
    };
  }, []);

  const triggerSync = async () => {
    setIsSyncing(true);
    try {
      await Promise.all([
        fetchBranchesFromSupabase(),
        fetchStaffUsersFromSupabase(),
        syncHREmployeeManagementFromCloud(true),
        syncHRAttendanceFromCloud(true),
      ]);
      setTick((t) => t + 1);
    } finally {
      setIsSyncing(false);
    }
  };

  return { tick, isSyncing, triggerSync };
}

export const HREmployeeHeaderBar: React.FC<{
  title: string;
  subtitle: string;
  branchId?: string;
  onBranchChange?: (branchId: string) => void;
  isSyncing?: boolean;
  onSync?: () => void;
  actions?: React.ReactNode;
}> = ({ title, subtitle, branchId, onBranchChange, isSyncing, onSync, actions }) => {
  const navigate = useNavigate();
  const location = useLocation();
  const user = useAuthStore((s) => s.user);
  const isBranchManager = (user?.customClaims?.role || '').toLowerCase() === 'branch_manager';
  const branches: DetailedBranch[] = useMemo(() => getStoredBranches(), [branchId]);

  const quickTabs = [
    { path: '/employee-management', label: 'Overview' },
    { path: '/employee-management/directory', label: 'Directory' },
    { path: '/employee-management/onboarding', label: 'Onboarding' },
    { path: '/employee-management/master-kyc', label: 'Master & KYC' },
    { path: '/employee-management/attendance-live', label: 'Live Attendance' },
    { path: '/employee-management/leave', label: 'Leave' },
    { path: '/employee-management/documents', label: 'Documents' },
    { path: '/employee-management/performance', label: 'Performance' },
    { path: '/employee-management/exit', label: 'Exit & Offboarding' },
    { path: '/employee-management/reports', label: 'Reports' },
  ];

  return (
    <div className="space-y-3">
      <div className="bg-gradient-to-r from-[#0B1F3A] via-[#102A4C] to-[#0B1F3A] rounded-2xl p-4 sm:p-5 text-white border border-[#D4AF37]/30 shadow-lg">
        <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
          <div className="space-y-1">
            <div className="flex items-center gap-2 text-[11px] font-bold uppercase tracking-widest text-[#F5D061]">
              <Users size={13} />
              <span>Centralized Employee Management</span>
              <span className="text-white/40">•</span>
              <span className="inline-flex items-center gap-1 text-emerald-300">
                <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse" />
                Live Database
              </span>
            </div>
            <h1 className="text-xl sm:text-2xl font-extrabold tracking-tight">{title}</h1>
            <p className="text-xs sm:text-sm text-slate-300">{subtitle}</p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            {onBranchChange && (
              <div className="flex items-center gap-1.5 bg-white/10 border border-white/15 rounded-xl px-2.5 py-1.5">
                <Building2 size={14} className="text-[#F5D061] shrink-0" />
                <select
                  aria-label="Filter Branch View"
                  value={branchId || 'all'}
                  onChange={(e) => onBranchChange(e.target.value)}
                  disabled={isBranchManager}
                  className="bg-transparent text-xs font-bold text-white outline-none cursor-pointer pr-1"
                >
                  {!isBranchManager && (
                    <option value="all" className="text-[#0B1F3A] bg-white">
                      All Branches
                    </option>
                  )}
                  {branches.map((b) => (
                    <option key={b.id} value={b.id} className="text-[#0B1F3A] bg-white">
                      {b.name} ({b.code})
                    </option>
                  ))}
                </select>
              </div>
            )}

            {onSync && (
              <button
                type="button"
                onClick={onSync}
                disabled={isSyncing}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-white/10 hover:bg-white/20 text-white text-xs font-bold border border-white/15 transition-colors cursor-pointer"
              >
                <RefreshCw size={13} className={isSyncing ? 'animate-spin' : ''} />
                <span>{isSyncing ? 'Syncing...' : 'Refresh Live'}</span>
              </button>
            )}
            {actions}
          </div>
        </div>

        {/* Unified Section Bar */}
        <div className="mt-4 pt-3 border-t border-white/10 flex items-center gap-1.5 overflow-x-auto pb-0.5">
          {quickTabs.map((t) => {
            const active = location.pathname === t.path;
            return (
              <button
                key={t.path}
                type="button"
                onClick={() => navigate(t.path)}
                className={`px-3 py-1.5 rounded-lg text-[11px] font-bold whitespace-nowrap transition-all cursor-pointer ${
                  active
                    ? 'bg-[#D4AF37] text-[#0B1F3A] shadow-sm'
                    : 'bg-white/[0.06] text-slate-200 hover:bg-white/[0.14]'
                }`}
              >
                {t.label}
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
};

export const EmploymentStatusBadge: React.FC<{ status: string }> = ({ status }) => {
  const s = (status || '').toLowerCase();
  const map: Record<string, string> = {
    active: 'bg-emerald-50 text-emerald-700 border-emerald-200',
    probation: 'bg-sky-50 text-sky-700 border-sky-200',
    notice_period: 'bg-amber-50 text-amber-800 border-amber-200',
    pending_activation: 'bg-violet-50 text-violet-700 border-violet-200',
    inactive: 'bg-slate-100 text-slate-600 border-slate-300',
    relieved: 'bg-rose-50 text-rose-700 border-rose-200',
  };
  return (
    <span className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-[11px] font-bold border ${map[s] || map.active}`}>
      {status.replace(/_/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase())}
    </span>
  );
};

export const KYCStatusBadge: React.FC<{ status: string }> = ({ status }) => {
  const s = (status || 'pending').toLowerCase();
  const map: Record<string, string> = {
    verified: 'bg-emerald-50 text-emerald-700 border-emerald-200',
    in_progress: 'bg-amber-50 text-amber-700 border-amber-200',
    pending: 'bg-slate-100 text-slate-700 border-slate-200',
    failed: 'bg-rose-50 text-rose-700 border-rose-200',
  };
  return (
    <span className={`inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-bold border ${map[s] || map.pending}`}>
      {s.replace(/_/g, ' ').toUpperCase()}
    </span>
  );
};

// ── Section 5: Complete 8-Tab Employee Profile Modal ──
type ProfileTabId =
  | 'personal'
  | 'employment'
  | 'kyc'
  | 'bank_salary'
  | 'attendance'
  | 'leave'
  | 'documents'
  | 'exit';

export const CompleteEmployeeProfileModal: React.FC<{
  employee: UnifiedEmployeeRecord | null;
  initialTab?: ProfileTabId;
  onClose: () => void;
}> = ({ employee, initialTab = 'personal', onClose }) => {
  const user = useAuthStore((s) => s.user);
  const actorRole = user?.customClaims?.role;
  const canUnmask = canRoleViewSensitivePII(actorRole);

  const [activeTab, setActiveTab] = useState<ProfileTabId>(initialTab);
  const [revealSensitive, setRevealSensitive] = useState(false);

  useEffect(() => {
    setActiveTab(initialTab);
    setRevealSensitive(false);
  }, [employee?.id, initialTab]);

  const today = getISTTodayDateStr();
  const currentPeriod = today.slice(0, 7);

  const attendanceProfile = useMemo(() => {
    if (!employee) return null;
    return getEmployeeMonthlyProfile(employee.id, currentPeriod, actorRole);
  }, [employee, currentPeriod, actorRole]);

  const leaveData = useMemo(() => {
    if (!employee) return { balance: null, history: [], pendingDays: 0 };
    const history = getStoredLeaveRequests().filter(
      (l) => l.employeeId.toLowerCase() === employee.id.toLowerCase()
    );
    const pendingDays = history
      .filter((l) => l.status === 'PENDING_BRANCH_MANAGER' || l.status === 'PENDING_ADMIN')
      .reduce((sum, l) => sum + (l.durationDays || 1), 0);
    return {
      balance: getLeaveBalance(employee.id),
      history,
      pendingDays,
    };
  }, [employee]);

  const salaryHistory = useMemo(() => {
    if (!employee) return [];
    return getSalaryRevisions().filter(
      (s) => s.employeeId.toLowerCase() === employee.id.toLowerCase()
    );
  }, [employee]);

  const empDocs = useMemo(() => {
    if (!employee) return [];
    return listEmployeeDocuments(actorRole, employee.id);
  }, [employee, actorRole]);

  const empExit = useMemo(() => {
    if (!employee) return null;
    return (
      listExitWorkflows(actorRole).find(
        (x) => x.employeeId.toLowerCase() === employee.id.toLowerCase()
      ) || null
    );
  }, [employee, actorRole]);

  if (!employee) return null;

  const tabs: Array<{ id: ProfileTabId; label: string; icon: React.ReactNode }> = [
    { id: 'personal', label: 'Personal', icon: <Users size={13} /> },
    { id: 'employment', label: 'Employment', icon: <LayoutGrid size={13} /> },
    { id: 'kyc', label: 'KYC Details', icon: <ShieldCheck size={13} /> },
    { id: 'bank_salary', label: 'Bank & Salary', icon: <Landmark size={13} /> },
    { id: 'attendance', label: 'Attendance', icon: <Clock size={13} /> },
    { id: 'leave', label: 'Leave', icon: <Calendar size={13} /> },
    { id: 'documents', label: 'Documents', icon: <FileText size={13} /> },
    { id: 'exit', label: 'Exit Info', icon: <UserMinus size={13} /> },
  ];

  const vault = employee.docVault;
  const sal = employee.activeSalary;

  return createPortal(
    <div className="fixed inset-0 z-[100] bg-black/60 backdrop-blur-xs flex items-center justify-center p-3 sm:p-4">
      <div className="bg-white w-full max-w-5xl max-h-[92vh] rounded-2xl shadow-2xl border border-slate-200 flex flex-col overflow-hidden">
        {/* Modal Header */}
        <div className="bg-[#0B1F3A] text-white px-5 py-4 flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <Avatar name={employee.name} src={employee.photoUrl} size="md" />
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="text-base sm:text-lg font-extrabold truncate">{employee.name}</h2>
                <span className="px-2 py-0.5 rounded-full bg-[#D4AF37] text-[#0B1F3A] text-[11px] font-extrabold">
                  {employee.id}
                </span>
                <EmploymentStatusBadge status={employee.employmentStatus} />
              </div>
              <p className="text-xs text-slate-300 truncate mt-0.5">
                {employee.designation} • {employee.department} • {employee.branchName}
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            {canUnmask && (
              <button
                type="button"
                onClick={() => setRevealSensitive((v) => !v)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-white/10 hover:bg-white/20 text-xs font-bold cursor-pointer"
              >
                {revealSensitive ? <EyeOff size={13} /> : <Eye size={13} />}
                <span>{revealSensitive ? 'Mask PII' : 'Reveal PII'}</span>
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              className="p-1.5 rounded-xl bg-white/10 hover:bg-white/20 text-white cursor-pointer"
            >
              <X size={18} />
            </button>
          </div>
        </div>

        {/* 8-Tab Navigation Strip */}
        <div className="bg-slate-50 border-b border-slate-200 px-4 py-2 flex items-center gap-1.5 overflow-x-auto">
          {tabs.map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setActiveTab(tab.id)}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-bold whitespace-nowrap transition-colors cursor-pointer ${
                activeTab === tab.id
                  ? 'bg-[#0B1F3A] text-[#F5D061] shadow-xs'
                  : 'text-slate-600 hover:bg-slate-200/70'
              }`}
            >
              {tab.icon}
              <span>{tab.label}</span>
            </button>
          ))}
        </div>

        {/* Modal Body */}
        <div className="flex-1 overflow-y-auto p-5 space-y-4">
          {activeTab === 'personal' && (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
              <InfoTile label="Full Name" value={employee.name} />
              <InfoTile label="Date of Birth" value={employee.extended.dob || 'Not Recorded'} />
              <InfoTile label="Gender" value={employee.extended.gender || 'Not Recorded'} />
              <InfoTile label="Mobile Number" value={employee.mobile || 'Not Recorded'} />
              <InfoTile label="Official Email" value={employee.email || 'Not Recorded'} />
              <InfoTile label="Blood Group (Voluntary)" value={employee.extended.bloodGroup || 'Not Provided'} />
              <InfoTile label="Emergency Contact Name" value={employee.extended.emergencyContactName || 'Not Recorded'} />
              <InfoTile label="Emergency Contact Phone" value={employee.extended.emergencyContactPhone || 'Not Recorded'} />
              <div className="sm:col-span-2 lg:col-span-3">
                <InfoTile label="Residential Address" value={employee.extended.address || 'Not Recorded'} />
              </div>
            </div>
          )}

          {activeTab === 'employment' && (
            <div className="space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                <InfoTile label="Employee ID" value={employee.id} />
                <InfoTile label="Branch" value={`${employee.branchName} (${employee.branchId})`} />
                <InfoTile label="Department" value={employee.department} />
                <InfoTile label="Designation" value={employee.designation} />
                <InfoTile label="Reporting Manager" value={employee.reportingManager} />
                <InfoTile label="Joining Date" value={employee.joiningDate} />
                <InfoTile label="Employment Type" value={employee.employmentType.replace(/_/g, ' ').toUpperCase()} />
                <InfoTile label="Probation Period" value={`${employee.extended.probationMonths ?? 6} Months`} />
                <InfoTile label="Confirmation Date" value={employee.extended.confirmationDate || 'Under Probation / Pending'} />
                <InfoTile label="Assigned Shift" value={employee.assignedShiftName} />
                <InfoTile label="Current Employment Status" value={employee.employmentStatus.replace(/_/g, ' ').toUpperCase()} />
              </div>
              {employee.extended.transferHistory && employee.extended.transferHistory.length > 0 && (
                <div className="border border-slate-200 rounded-xl p-4">
                  <h4 className="text-xs font-extrabold uppercase text-[#0B1F3A] mb-2">Branch Transfer History</h4>
                  <div className="space-y-2">
                    {employee.extended.transferHistory.map((t) => (
                      <div key={t.id} className="text-xs flex flex-wrap justify-between bg-slate-50 rounded-lg px-3 py-2">
                        <span className="font-bold text-[#0B1F3A]">{t.fromBranchName} → {t.toBranchName}</span>
                        <span className="text-slate-500">{t.effectiveDate} • {t.reason}</span>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}

          {activeTab === 'kyc' && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <InfoTile
                label="Aadhaar Number & Verification"
                value={`${maskSensitiveValue(vault?.aadhaarNumber, revealSensitive && canUnmask, 4) || 'Not Submitted'} (${vault?.aadhaarVerified ? 'Verified' : 'Pending'})`}
              />
              <InfoTile
                label="PAN Number & Verification"
                value={`${maskSensitiveValue(vault?.panNumber, revealSensitive && canUnmask, 4) || 'Not Submitted'} (${vault?.panVerified ? 'Verified' : 'Pending'})`}
              />
              <InfoTile label="Identity Proof" value={(employee.extended.identityProofStatus || (vault?.panVerified ? 'verified' : 'pending')).toUpperCase()} />
              <InfoTile label="Address Proof" value={(employee.extended.addressProofStatus || (vault?.aadhaarVerified ? 'verified' : 'pending')).toUpperCase()} />
              <InfoTile label="Overall KYC / BGV Status" value={employee.kycStatus.toUpperCase()} />
              <InfoTile label="Cost Center" value={vault?.costCenter || employee.department} />
            </div>
          )}

          {activeTab === 'bank_salary' && (
            <div className="space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                <InfoTile
                  label="Bank Account Number"
                  value={maskSensitiveValue(vault?.bankDetails?.accountNumber, revealSensitive && canUnmask, 4) || 'Not Configured'}
                />
                <InfoTile label="IFSC Code" value={vault?.bankDetails?.ifscCode || 'Not Configured'} />
                <InfoTile label="Bank Name" value={vault?.bankDetails?.bankName || 'Not Configured'} />
                <InfoTile label="Payroll Status" value={sal ? 'Configured & Enrolled' : 'Salary Structure Pending'} />
                <InfoTile label="Monthly Basic Pay" value={sal ? `₹${sal.baseMonthly.toLocaleString('en-IN')}` : '—'} />
                <InfoTile label="Annual CTC" value={sal ? `₹${sal.ctcAnnual.toLocaleString('en-IN')}` : '—'} />
                <InfoTile
                  label="Applicable PF"
                  value={sal ? `Emp ₹${sal.pfEmployeeMonthly} / Empr ₹${sal.pfEmployerMonthly}` : '—'}
                />
                <InfoTile
                  label="Applicable ESI"
                  value={sal ? `Emp ₹${sal.esiEmployeeMonthly} / Empr ₹${sal.esiEmployerMonthly}` : '—'}
                />
              </div>

              <div className="border border-slate-200 rounded-xl overflow-hidden">
                <div className="bg-slate-50 px-4 py-2.5 border-b border-slate-200 text-xs font-extrabold text-[#0B1F3A]">
                  Salary Revision History ({salaryHistory.length})
                </div>
                {salaryHistory.length === 0 ? (
                  <p className="p-4 text-xs text-slate-500">No salary revisions recorded for this employee yet.</p>
                ) : (
                  <table className="w-full text-xs text-left">
                    <thead className="bg-slate-50/70 text-slate-600">
                      <tr>
                        <th className="p-3">Effective From</th>
                        <th className="p-3">Designation</th>
                        <th className="p-3">Basic</th>
                        <th className="p-3">Annual CTC</th>
                        <th className="p-3">Reason</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {salaryHistory.map((rev) => (
                        <tr key={rev.id}>
                          <td className="p-3 font-bold text-[#0B1F3A]">{rev.effectiveFrom}</td>
                          <td className="p-3">{rev.designation}</td>
                          <td className="p-3">₹{rev.baseMonthly.toLocaleString('en-IN')}</td>
                          <td className="p-3 font-semibold">₹{rev.ctcAnnual.toLocaleString('en-IN')}</td>
                          <td className="p-3 text-slate-600">{rev.revisionReason}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                )}
              </div>
            </div>
          )}

          {activeTab === 'attendance' && (
            <div className="space-y-4">
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                <InfoTile label="Today's Status" value={employee.todayAttendanceStatus} />
                <InfoTile label="Present Days (Month)" value={String(attendanceProfile?.summary?.presentDays ?? 0)} />
                <InfoTile label="Absent Days (Month)" value={String(attendanceProfile?.summary?.absentDays ?? 0)} />
                <InfoTile label="Monthly Work Hours" value={`${(attendanceProfile?.summary?.totalWorkingHours ?? 0).toFixed(1)} hrs`} />
                <InfoTile label="Late Entries (Month)" value={String(attendanceProfile?.summary?.lateCount ?? 0)} />
                <InfoTile label="Early Exits (Month)" value={String(attendanceProfile?.summary?.earlyExitCount ?? 0)} />
                <InfoTile label="Overtime Hours" value={`${(attendanceProfile?.summary?.overtimeHours ?? 0).toFixed(1)} hrs`} />
                <InfoTile label="Corrections" value={String(attendanceProfile?.corrections.length ?? 0)} />
              </div>

              <div className="border border-slate-200 rounded-xl overflow-hidden">
                <div className="bg-slate-50 px-4 py-2.5 border-b border-slate-200 text-xs font-extrabold text-[#0B1F3A]">
                  Recent Daily Attendance ({currentPeriod})
                </div>
                {(!attendanceProfile || attendanceProfile.dailyRows.length === 0) ? (
                  <p className="p-4 text-xs text-slate-500">No attendance punches recorded in {currentPeriod}.</p>
                ) : (
                  <div className="max-h-60 overflow-y-auto">
                    <table className="w-full text-xs text-left">
                      <thead className="bg-slate-50 text-slate-600 sticky top-0">
                        <tr>
                          <th className="p-2.5">Date</th>
                          <th className="p-2.5">Check-in</th>
                          <th className="p-2.5">Check-out</th>
                          <th className="p-2.5">Work Mins</th>
                          <th className="p-2.5">Status</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {attendanceProfile.dailyRows.slice(0, 15).map((r) => (
                          <tr key={r.attendanceDate}>
                            <td className="p-2.5 font-bold">{r.attendanceDate}</td>
                            <td className="p-2.5">{r.actualCheckIn || '—'}</td>
                            <td className="p-2.5">{r.actualCheckOut || '—'}</td>
                            <td className="p-2.5">{r.totalWorkingMinutes}m</td>
                            <td className="p-2.5 font-semibold">{r.primaryStatus}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            </div>
          )}

          {activeTab === 'leave' && (
            <div className="space-y-4">
              {leaveData.balance && (
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                  <InfoTile label="Annual Leave Quota" value={`${leaveData.balance.totalAnnualLeave.total} Days`} />
                  <InfoTile label="Used Leave" value={`${leaveData.balance.totalAnnualLeave.used} Days`} />
                  <InfoTile label="Pending Leave" value={`${leaveData.pendingDays} Days`} />
                  <InfoTile label="Available Balance" value={`${leaveData.balance.totalAnnualLeave.remaining} Days`} />
                </div>
              )}
              <div className="border border-slate-200 rounded-xl overflow-hidden">
                <div className="bg-slate-50 px-4 py-2.5 border-b border-slate-200 text-xs font-extrabold text-[#0B1F3A]">
                  Leave & OD Request History ({leaveData.history.length})
                </div>
                {leaveData.history.length === 0 ? (
                  <p className="p-4 text-xs text-slate-500">No leave or OD requests recorded.</p>
                ) : (
                  <table className="w-full text-xs text-left">
                    <thead className="bg-slate-50 text-slate-600">
                      <tr>
                        <th className="p-3">Type</th>
                        <th className="p-3">Dates</th>
                        <th className="p-3">Days</th>
                        <th className="p-3">Status</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {leaveData.history.map((l) => (
                        <tr key={l.id}>
                          <td className="p-3 font-bold text-[#0B1F3A]">{l.leaveType}</td>
                          <td className="p-3">{l.startDate} to {l.endDate}</td>
                          <td className="p-3">{l.durationDays}</td>
                          <td className="p-3 font-semibold">{l.status}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                )}
              </div>
            </div>
          )}

          {activeTab === 'documents' && (
            <div className="space-y-3">
              {empDocs.length === 0 ? (
                <div className="p-6 rounded-xl border border-dashed border-slate-300 text-center text-xs text-slate-500">
                  No uploaded documents found in the private repository for {employee.name}. Upload Resume, Offer Letter, Appointment Letter, ID Card, and Educational documents from Employee Documents.
                </div>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  {empDocs.map((d) => (
                    <div key={d.id} className="p-3.5 rounded-xl border border-slate-200 bg-slate-50/70 flex items-center justify-between gap-3">
                      <div>
                        <p className="text-xs font-extrabold text-[#0B1F3A]">{d.title}</p>
                        <p className="text-[11px] text-slate-500">{d.category} • {d.fileName}</p>
                      </div>
                      <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-white border border-slate-200 uppercase">
                        {d.status}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {activeTab === 'exit' && (
            <div>
              {!empExit ? (
                <div className="p-6 rounded-xl border border-emerald-200 bg-emerald-50/50 flex items-center gap-3 text-xs text-emerald-800 font-semibold">
                  <CheckCircle2 size={18} className="text-emerald-600 shrink-0" />
                  <span>No active resignation or offboarding request for {employee.name}. Account is in good standing.</span>
                </div>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                  <InfoTile label="Exit Type" value={empExit.exitType} />
                  <InfoTile label="Exit Status" value={empExit.status} />
                  <InfoTile label="Notice Period" value={`${empExit.noticePeriodDays} Days`} />
                  <InfoTile label="Approved Last Working Date" value={empExit.approvedLastWorkingDate} />
                  <InfoTile label="Exit Clearance" value={Object.values(empExit.departmentClearances).every(Boolean) ? 'All Cleared' : 'Pending'} />
                  <InfoTile label="Full & Final Settlement" value={empExit.fnfSettlementId ? (empExit.financeApproved ? `${empExit.fnfSettlementId} (Approved)` : `${empExit.fnfSettlementId} (Pending Finance)`) : 'Not Initiated'} />
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>,
    document.body
  );
};

const InfoTile: React.FC<{ label: string; value: string }> = ({ label, value }) => (
  <div className="rounded-xl border border-slate-200 bg-slate-50/60 px-3.5 py-2.5">
    <p className="text-[10px] font-bold uppercase tracking-wider text-slate-500">{label}</p>
    <p className="text-xs sm:text-sm font-bold text-[#0B1F3A] mt-0.5 break-words">{value}</p>
  </div>
);
