// ──────────────────────────────────────────────────
// Golden Leaf Finance — Centralized Employee Directory
// Multi-Filter Searchable Workforce Table, 8-Tab Employee Profile & Action Modals
// ──────────────────────────────────────────────────

import React, { useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import { useNavigate, useSearchParams } from 'react-router-dom';
import {
  ArrowRightLeft,
  Award,
  Calendar,
  Clock,
  Edit3,
  Eye,
  FileText,
  Search,
  UserMinus,
  UserPlus,
  X,
} from 'lucide-react';
import { useAuthStore, useUIStore } from '../../../store';
import { getStoredBranches } from '../../../services/branchService';
import {
  getEmployeeActionPermissions,
  getUnifiedEmployeeDirectory,
  initiateExitWorkflow,
  transferEmployeeBranch,
  updateEmployeeDesignation,
  updateEmployeeExtendedProfile,
} from '../../../services/hrEmployeeManagementService';
import type { ExitType, UnifiedEmployeeRecord } from '../../../types/hrEmployeeManagement.types';
import { Avatar } from '../../../components/ui';
import {
  CompleteEmployeeProfileModal,
  EmploymentStatusBadge,
  HREmployeeHeaderBar,
  KYCStatusBadge,
  useHREmployeeSync,
} from './HREmployeeShared';

export const EmployeeDirectoryPage: React.FC = () => {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const user = useAuthStore((s) => s.user);
  const { addToast, selectedBranchId } = useUIStore();
  const actorRole = user?.customClaims?.role;
  const actorBranchId = user?.customClaims?.branchId || user?.customClaims?.homeBranchId || null;
  const perms = useMemo(() => getEmployeeActionPermissions(actorRole), [actorRole]);

  const { tick, isSyncing, triggerSync } = useHREmployeeSync();

  const [branchId, setBranchId] = useState<string>(
    () => searchParams.get('branch') || (perms.isBranchScopedOnly ? actorBranchId || 'all' : selectedBranchId || 'all')
  );
  const [department, setDepartment] = useState('all');
  const [designation, setDesignation] = useState('all');
  const [employmentType, setEmploymentType] = useState('all');
  const [employmentStatus, setEmploymentStatus] = useState<string>(() => searchParams.get('status') || 'all');
  const [attendanceStatus, setAttendanceStatus] = useState('all');
  const [search, setSearch] = useState('');

  // Modal state
  const [profileModalEmp, setProfileModalEmp] = useState<{
    emp: UnifiedEmployeeRecord;
    tab: 'personal' | 'employment' | 'kyc' | 'bank_salary' | 'attendance' | 'leave' | 'documents' | 'exit';
  } | null>(null);
  const [editEmp, setEditEmp] = useState<UnifiedEmployeeRecord | null>(null);
  const [editForm, setEditForm] = useState({ fullName: '', email: '', mobile: '', reportingManager: '', department: '', address: '' });
  const [transferEmp, setTransferEmp] = useState<UnifiedEmployeeRecord | null>(null);
  const [transferTargetBranch, setTransferTargetBranch] = useState('');
  const [transferReason, setTransferReason] = useState('');
  const [designationEmp, setDesignationEmp] = useState<UnifiedEmployeeRecord | null>(null);
  const [newDesignation, setNewDesignation] = useState('');
  const [newDept, setNewDept] = useState('');
  const [designationRemarks, setDesignationRemarks] = useState('');
  const [exitEmp, setExitEmp] = useState<UnifiedEmployeeRecord | null>(null);
  const [exitType, setExitType] = useState<ExitType>('Resignation');
  const [exitReason, setExitReason] = useState('');
  const [exitNoticeDays, setExitNoticeDays] = useState(30);

  const branches = useMemo(() => {
    void tick;
    return getStoredBranches();
  }, [tick]);

  const allUnfiltered = useMemo(() => {
    void tick;
    return getUnifiedEmployeeDirectory(actorRole, { actorBranchId });
  }, [actorRole, actorBranchId, tick]);

  const departments = useMemo(
    () => Array.from(new Set(allUnfiltered.map((e) => e.department))).sort(),
    [allUnfiltered]
  );
  const designations = useMemo(
    () => Array.from(new Set(allUnfiltered.map((e) => e.designation))).sort(),
    [allUnfiltered]
  );

  const rows = useMemo(() => {
    void tick;
    return getUnifiedEmployeeDirectory(actorRole, {
      branchId,
      department,
      designation,
      employmentType,
      employmentStatus,
      attendanceStatus,
      search,
      actorBranchId,
    });
  }, [actorRole, branchId, department, designation, employmentType, employmentStatus, attendanceStatus, search, actorBranchId, tick]);

  const handleSaveEdit = () => {
    if (!editEmp || !user) return;
    try {
      updateEmployeeExtendedProfile(
        editEmp.id,
        {
          fullName: editForm.fullName,
          email: editForm.email,
          mobile: editForm.mobile,
          reportingManager: editForm.reportingManager,
          department: editForm.department,
          address: editForm.address,
        },
        user
      );
      addToast({ type: 'success', title: 'Profile Updated', message: `Updated ${editEmp.name} successfully.` });
      setEditEmp(null);
    } catch (err: any) {
      addToast({ type: 'error', title: 'Update Failed', message: err?.message || 'Unable to save employee changes.' });
    }
  };

  const handleTransfer = () => {
    if (!transferEmp || !user || !transferTargetBranch) return;
    try {
      transferEmployeeBranch(transferEmp.id, transferTargetBranch, transferReason, user);
      addToast({ type: 'success', title: 'Branch Transferred', message: `${transferEmp.name} transferred successfully.` });
      setTransferEmp(null);
      setTransferReason('');
    } catch (err: any) {
      addToast({ type: 'error', title: 'Transfer Failed', message: err?.message || 'Unable to complete branch transfer.' });
    }
  };

  const handleDesignationSave = () => {
    if (!designationEmp || !user || !newDesignation.trim()) return;
    try {
      updateEmployeeDesignation(designationEmp.id, newDesignation, newDept || undefined, designationRemarks, user);
      addToast({ type: 'success', title: 'Designation Updated', message: `${designationEmp.name} updated to ${newDesignation}.` });
      setDesignationEmp(null);
      setDesignationRemarks('');
    } catch (err: any) {
      addToast({ type: 'error', title: 'Update Failed', message: err?.message || 'Could not update designation.' });
    }
  };

  const handleInitiateExit = () => {
    if (!exitEmp || !user || !exitReason.trim()) return;
    try {
      initiateExitWorkflow(
        { employeeId: exitEmp.id, exitType, reason: exitReason, noticePeriodDays: exitNoticeDays },
        user
      );
      addToast({ type: 'success', title: 'Exit Process Initiated', message: `${exitEmp.name} added to Exit & Offboarding. Account stays active until cleared.` });
      setExitEmp(null);
      setExitReason('');
    } catch (err: any) {
      addToast({ type: 'error', title: 'Exit Request Error', message: err?.message || 'Could not initiate exit workflow.' });
    }
  };

  return (
    <div className="space-y-4">
      <HREmployeeHeaderBar
        title="Employee Directory"
        subtitle="Unified live directory synchronizing Staff Users, Branch Assignments, KYC Verification & Attendance."
        branchId={branchId}
        onBranchChange={setBranchId}
        isSyncing={isSyncing}
        onSync={triggerSync}
        actions={
          perms.canOnboard && (
            <button
              type="button"
              onClick={() => navigate('/employee-management/onboarding')}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#D4AF37] hover:bg-[#c5a02c] text-[#0B1F3A] text-xs font-extrabold cursor-pointer"
            >
              <UserPlus size={14} />
              <span>Add / Onboard</span>
            </button>
          )
        }
      />

      {/* Search & Multi-Filters */}
      <div className="bg-white rounded-2xl border border-slate-200 p-4 shadow-xs grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-7 gap-3">
        <div className="lg:col-span-2 relative">
          <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search ID, name, mobile, email..."
            className="w-full h-9 pl-8 pr-3 rounded-xl border border-slate-200 text-xs font-medium text-[#0B1F3A] focus:outline-none focus:border-[#0B1F3A]"
          />
        </div>
        <select
          value={department}
          onChange={(e) => setDepartment(e.target.value)}
          className="h-9 px-2.5 rounded-xl border border-slate-200 text-xs font-semibold text-[#0B1F3A] bg-slate-50"
        >
          <option value="all">All Departments</option>
          {departments.map((d) => (
            <option key={d} value={d}>{d}</option>
          ))}
        </select>
        <select
          value={designation}
          onChange={(e) => setDesignation(e.target.value)}
          className="h-9 px-2.5 rounded-xl border border-slate-200 text-xs font-semibold text-[#0B1F3A] bg-slate-50"
        >
          <option value="all">All Designations</option>
          {designations.map((d) => (
            <option key={d} value={d}>{d}</option>
          ))}
        </select>
        <select
          value={employmentType}
          onChange={(e) => setEmploymentType(e.target.value)}
          className="h-9 px-2.5 rounded-xl border border-slate-200 text-xs font-semibold text-[#0B1F3A] bg-slate-50"
        >
          <option value="all">All Types</option>
          <option value="full_time">Full-Time</option>
          <option value="consultant">Consultant</option>
          <option value="intern">Intern</option>
        </select>
        <select
          value={employmentStatus}
          onChange={(e) => setEmploymentStatus(e.target.value)}
          className="h-9 px-2.5 rounded-xl border border-slate-200 text-xs font-semibold text-[#0B1F3A] bg-slate-50"
        >
          <option value="all">All Statuses</option>
          <option value="active">Active</option>
          <option value="probation">Probation</option>
          <option value="notice_period">Notice Period</option>
          <option value="inactive">Inactive</option>
          <option value="relieved">Relieved</option>
        </select>
        <select
          value={attendanceStatus}
          onChange={(e) => setAttendanceStatus(e.target.value)}
          className="h-9 px-2.5 rounded-xl border border-slate-200 text-xs font-semibold text-[#0B1F3A] bg-slate-50"
        >
          <option value="all">All Attendance</option>
          <option value="Present">Present</option>
          <option value="Working">Working</option>
          <option value="Late">Late</option>
          <option value="On Leave">On Leave</option>
          <option value="Absent">Absent</option>
          <option value="Not Yet Checked In">Not Yet Checked In</option>
        </select>
      </div>

      {/* Directory Table */}
      <div className="bg-white rounded-2xl border border-slate-200 shadow-xs overflow-hidden">
        <div className="px-4 py-3 border-b border-slate-200 flex items-center justify-between text-xs">
          <span className="font-extrabold text-[#0B1F3A]">Workforce Roster ({rows.length})</span>
          <span className="text-slate-500 font-medium">Admin profiles excluded for non-Admin views</span>
        </div>

        <div className="overflow-x-auto max-h-[65vh]">
          <table className="w-full text-xs text-left border-collapse">
            <thead className="bg-slate-50 text-slate-600 sticky top-0 z-10 border-b border-slate-200">
              <tr>
                <th className="p-3 font-bold">Employee</th>
                <th className="p-3 font-bold">Role & Dept</th>
                <th className="p-3 font-bold">Branch & Manager</th>
                <th className="p-3 font-bold">Contact</th>
                <th className="p-3 font-bold">Joining & Type</th>
                <th className="p-3 font-bold">Status & KYC</th>
                <th className="p-3 font-bold">Today's Att.</th>
                <th className="p-3 font-bold text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {rows.length === 0 ? (
                <tr>
                  <td colSpan={8} className="p-8 text-center text-slate-500">
                    No employees matched the selected branch or filters.
                  </td>
                </tr>
              ) : (
                rows.map((emp) => (
                  <tr key={emp.id} className="hover:bg-slate-50/80 transition-colors">
                    <td className="p-3">
                      <div className="flex items-center gap-2.5">
                        <Avatar name={emp.name} src={emp.photoUrl} size="sm" />
                        <div>
                          <button
                            type="button"
                            onClick={() => setProfileModalEmp({ emp, tab: 'personal' })}
                            className="font-extrabold text-[#0B1F3A] hover:underline text-left cursor-pointer"
                          >
                            {emp.name}
                          </button>
                          <div className="text-[11px] font-mono text-slate-500">{emp.id}</div>
                        </div>
                      </div>
                    </td>
                    <td className="p-3">
                      <div className="font-bold text-[#0B1F3A]">{emp.designation}</div>
                      <div className="text-[11px] text-slate-500">{emp.department}</div>
                    </td>
                    <td className="p-3">
                      <div className="font-bold text-slate-800">{emp.branchName}</div>
                      <div className="text-[11px] text-slate-500">Mgr: {emp.reportingManager}</div>
                    </td>
                    <td className="p-3">
                      <div className="font-semibold text-slate-800">{emp.mobile || '—'}</div>
                      <div className="text-[11px] text-slate-500 truncate max-w-[160px]">{emp.email || '—'}</div>
                    </td>
                    <td className="p-3">
                      <div className="font-semibold text-slate-800">{emp.joiningDate}</div>
                      <div className="text-[10.5px] uppercase text-slate-500">{emp.employmentType.replace(/_/g, ' ')}</div>
                    </td>
                    <td className="p-3 space-y-1">
                      <div><EmploymentStatusBadge status={emp.employmentStatus} /></div>
                      <div><KYCStatusBadge status={emp.kycStatus} /></div>
                    </td>
                    <td className="p-3">
                      <span className="px-2 py-0.5 rounded-lg bg-slate-100 text-slate-700 font-bold text-[11px]">
                        {emp.todayAttendanceStatus}
                      </span>
                    </td>
                    <td className="p-3">
                      <div className="flex items-center justify-end gap-1 flex-wrap max-w-[230px] ml-auto">
                        <IconAction title="View Complete Profile" icon={<Eye size={13} />} onClick={() => setProfileModalEmp({ emp, tab: 'personal' })} />
                        <IconAction title="View Attendance" icon={<Clock size={13} />} onClick={() => setProfileModalEmp({ emp, tab: 'attendance' })} />
                        <IconAction title="View Leave History" icon={<Calendar size={13} />} onClick={() => setProfileModalEmp({ emp, tab: 'leave' })} />
                        <IconAction title="View Documents" icon={<FileText size={13} />} onClick={() => setProfileModalEmp({ emp, tab: 'documents' })} />
                        {perms.canEdit && (
                          <IconAction
                            title="Edit Employee"
                            icon={<Edit3 size={13} />}
                            onClick={() => {
                              setEditEmp(emp);
                              setEditForm({
                                fullName: emp.name,
                                email: emp.email,
                                mobile: emp.mobile,
                                reportingManager: emp.reportingManager,
                                department: emp.department,
                                address: emp.extended.address || '',
                              });
                            }}
                          />
                        )}
                        {perms.canTransferBranch && (
                          <IconAction
                            title="Transfer Branch"
                            icon={<ArrowRightLeft size={13} />}
                            onClick={() => {
                              setTransferEmp(emp);
                              setTransferTargetBranch(emp.branchId);
                            }}
                          />
                        )}
                        {perms.canUpdateDesignation && (
                          <IconAction
                            title="Update Designation"
                            icon={<Award size={13} />}
                            onClick={() => {
                              setDesignationEmp(emp);
                              setNewDesignation(emp.designation);
                              setNewDept(emp.department);
                            }}
                          />
                        )}
                        {perms.canInitiateExit && emp.employmentStatus !== 'relieved' && (
                          <IconAction
                            title="Initiate Exit Process"
                            icon={<UserMinus size={13} />}
                            danger
                            onClick={() => setExitEmp(emp)}
                          />
                        )}
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Complete 8-Tab Profile Modal */}
      <CompleteEmployeeProfileModal
        employee={profileModalEmp?.emp || null}
        initialTab={profileModalEmp?.tab || 'personal'}
        onClose={() => setProfileModalEmp(null)}
      />

      {/* Edit Employee Modal */}
      {editEmp &&
        createPortal(
          <SimpleActionModal title={`Edit Employee: ${editEmp.name}`} onClose={() => setEditEmp(null)}>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
              <ModalInput label="Full Name" value={editForm.fullName} onChange={(v) => setEditForm((p) => ({ ...p, fullName: v }))} />
              <ModalInput label="Mobile" value={editForm.mobile} onChange={(v) => setEditForm((p) => ({ ...p, mobile: v }))} />
              <ModalInput label="Email" value={editForm.email} onChange={(v) => setEditForm((p) => ({ ...p, email: v }))} />
              <ModalInput label="Department" value={editForm.department} onChange={(v) => setEditForm((p) => ({ ...p, department: v }))} />
              <ModalInput label="Reporting Manager" value={editForm.reportingManager} onChange={(v) => setEditForm((p) => ({ ...p, reportingManager: v }))} />
              <ModalInput label="Residential Address" value={editForm.address} onChange={(v) => setEditForm((p) => ({ ...p, address: v }))} />
            </div>
            <div className="mt-4 flex justify-end gap-2">
              <button type="button" onClick={() => setEditEmp(null)} className="px-3 py-1.5 rounded-xl border border-slate-200 text-xs font-bold cursor-pointer">Cancel</button>
              <button type="button" onClick={handleSaveEdit} className="px-4 py-1.5 rounded-xl bg-[#0B1F3A] text-[#F5D061] text-xs font-extrabold cursor-pointer">Save Changes</button>
            </div>
          </SimpleActionModal>,
          document.body
        )}

      {/* Transfer Branch Modal */}
      {transferEmp &&
        createPortal(
          <SimpleActionModal title={`Transfer Branch: ${transferEmp.name}`} onClose={() => setTransferEmp(null)}>
            <div className="space-y-3 text-xs">
              <div>
                <label className="block font-bold text-slate-600 mb-1">Target Branch</label>
                <select
                  value={transferTargetBranch}
                  onChange={(e) => setTransferTargetBranch(e.target.value)}
                  className="w-full h-9 px-3 rounded-xl border border-slate-200 font-semibold"
                >
                  {branches.map((b) => (
                    <option key={b.id} value={b.id}>{b.name} ({b.code})</option>
                  ))}
                </select>
              </div>
              <ModalInput label="Transfer Reason" value={transferReason} onChange={setTransferReason} />
            </div>
            <div className="mt-4 flex justify-end gap-2">
              <button type="button" onClick={() => setTransferEmp(null)} className="px-3 py-1.5 rounded-xl border border-slate-200 text-xs font-bold cursor-pointer">Cancel</button>
              <button type="button" onClick={handleTransfer} className="px-4 py-1.5 rounded-xl bg-[#0B1F3A] text-[#F5D061] text-xs font-extrabold cursor-pointer">Confirm Transfer</button>
            </div>
          </SimpleActionModal>,
          document.body
        )}

      {/* Update Designation Modal */}
      {designationEmp &&
        createPortal(
          <SimpleActionModal title={`Update Designation: ${designationEmp.name}`} onClose={() => setDesignationEmp(null)}>
            <div className="space-y-3 text-xs">
              <ModalInput label="New Designation" value={newDesignation} onChange={setNewDesignation} />
              <ModalInput label="Department" value={newDept} onChange={setNewDept} />
              <ModalInput label="Promotion / Change Remarks" value={designationRemarks} onChange={setDesignationRemarks} />
            </div>
            <div className="mt-4 flex justify-end gap-2">
              <button type="button" onClick={() => setDesignationEmp(null)} className="px-3 py-1.5 rounded-xl border border-slate-200 text-xs font-bold cursor-pointer">Cancel</button>
              <button type="button" onClick={handleDesignationSave} className="px-4 py-1.5 rounded-xl bg-[#0B1F3A] text-[#F5D061] text-xs font-extrabold cursor-pointer">Save Designation</button>
            </div>
          </SimpleActionModal>,
          document.body
        )}

      {/* Initiate Exit Modal */}
      {exitEmp &&
        createPortal(
          <SimpleActionModal title={`Initiate Exit Process: ${exitEmp.name}`} onClose={() => setExitEmp(null)}>
            <div className="space-y-3 text-xs">
              <div>
                <label className="block font-bold text-slate-600 mb-1">Exit Type</label>
                <select
                  value={exitType}
                  onChange={(e) => setExitType(e.target.value as ExitType)}
                  className="w-full h-9 px-3 rounded-xl border border-slate-200 font-semibold"
                >
                  <option value="Resignation">Resignation</option>
                  <option value="Retirement">Retirement</option>
                  <option value="Contract Completion">Contract Completion</option>
                  <option value="Termination">Termination</option>
                  <option value="Other Authorized Exit">Other Authorized Exit</option>
                </select>
              </div>
              <div>
                <label className="block font-bold text-slate-600 mb-1">Notice Period (Days)</label>
                <input
                  type="number"
                  value={exitNoticeDays}
                  onChange={(e) => setExitNoticeDays(Number(e.target.value) || 0)}
                  className="w-full h-9 px-3 rounded-xl border border-slate-200 font-semibold"
                />
              </div>
              <ModalInput label="Exit Reason" value={exitReason} onChange={setExitReason} />
              <p className="text-[11px] text-amber-700 bg-amber-50 border border-amber-200 rounded-xl p-2.5">
                Employee remains active through the notice period and offboarding clearance. Deactivation occurs only after Last Working Date and final approvals.
              </p>
            </div>
            <div className="mt-4 flex justify-end gap-2">
              <button type="button" onClick={() => setExitEmp(null)} className="px-3 py-1.5 rounded-xl border border-slate-200 text-xs font-bold cursor-pointer">Cancel</button>
              <button type="button" onClick={handleInitiateExit} className="px-4 py-1.5 rounded-xl bg-rose-600 text-white text-xs font-extrabold cursor-pointer">Initiate Exit</button>
            </div>
          </SimpleActionModal>,
          document.body
        )}
    </div>
  );
};

const IconAction: React.FC<{ title: string; icon: React.ReactNode; onClick: () => void; danger?: boolean }> = ({
  title,
  icon,
  onClick,
  danger,
}) => (
  <button
    type="button"
    title={title}
    onClick={onClick}
    className={`p-1.5 rounded-lg border cursor-pointer transition-colors ${
      danger
        ? 'bg-rose-50 hover:bg-rose-100 text-rose-700 border-rose-200'
        : 'bg-slate-50 hover:bg-slate-200 text-slate-700 border-slate-200'
    }`}
  >
    {icon}
  </button>
);

const SimpleActionModal: React.FC<{ title: string; onClose: () => void; children: React.ReactNode }> = ({
  title,
  onClose,
  children,
}) => (
  <div className="fixed inset-0 z-[110] bg-black/55 flex items-center justify-center p-4">
    <div className="bg-white w-full max-w-lg rounded-2xl border border-slate-200 shadow-2xl overflow-hidden">
      <div className="bg-[#0B1F3A] text-white px-4 py-3 flex items-center justify-between">
        <h3 className="text-sm font-extrabold">{title}</h3>
        <button type="button" onClick={onClose} className="p-1 rounded-lg hover:bg-white/10 cursor-pointer"><X size={16} /></button>
      </div>
      <div className="p-4">{children}</div>
    </div>
  </div>
);

const ModalInput: React.FC<{ label: string; value: string; onChange: (v: string) => void }> = ({
  label,
  value,
  onChange,
}) => (
  <div>
    <label className="block font-bold text-slate-600 mb-1">{label}</label>
    <input
      type="text"
      value={value}
      onChange={(e) => onChange(e.target.value)}
      className="w-full h-9 px-3 rounded-xl border border-slate-200 font-semibold text-[#0B1F3A]"
    />
  </div>
);

export default EmployeeDirectoryPage;
