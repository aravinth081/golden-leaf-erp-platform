// ──────────────────────────────────────────────────
// Golden Leaf Finance — Complete 17-Step Exit & Offboarding Module
// Supports Resignation, Retirement, Contract Completion, Termination & Other Exits
// Strict Guard: Employee Account Deactivation Blocked Before LWD & Clearances
// ──────────────────────────────────────────────────

import React, { useMemo, useState } from 'react';
import {
  Award,
  CheckCircle2,
  ClipboardCheck,
  FileCheck,
  ShieldAlert,
  UserMinus,
  XCircle,
} from 'lucide-react';
import { useAuthStore, useUIStore } from '../../../store';
import {
  advanceExitWorkflowStep,
  getUnifiedEmployeeDirectory,
  initiateExitWorkflow,
  listExitWorkflows,
} from '../../../services/hrEmployeeManagementService';
import type { ExitType, ExitWorkflowRecord, ExitWorkflowStatus } from '../../../types/hrEmployeeManagement.types';
import { ResignationExitPanel } from '../../attendance/ResignationExitPanel';
import { HREmployeeHeaderBar, useHREmployeeSync } from './HREmployeeShared';

const EXIT_STATUS_FILTERS: Array<'all' | ExitWorkflowStatus> = [
  'all',
  'Exit Requested',
  'Under HR Review',
  'Notice Period',
  'Clearance Pending',
  'Settlement Pending',
  'Exit Completed',
  'Cancelled',
];

export const EmployeeExitOffboardingPage: React.FC = () => {
  const user = useAuthStore((s) => s.user);
  const { addToast, selectedBranchId } = useUIStore();
  const actorRole = user?.customClaims?.role;

  const { tick, isSyncing, triggerSync } = useHREmployeeSync();
  const [branchId, setBranchId] = useState(selectedBranchId || 'all');
  const [statusFilter, setStatusFilter] = useState<'all' | ExitWorkflowStatus>('all');
  const [viewMode, setViewMode] = useState<'lifecycle' | 'resignation_stages'>('lifecycle');
  const [selectedExitId, setSelectedExitId] = useState<string | null>(null);

  // Initiate form
  const [empId, setEmpId] = useState('');
  const [exitType, setExitType] = useState<ExitType>('Resignation');
  const [noticeDays, setNoticeDays] = useState('30');
  const [lwdInput, setLwdInput] = useState('');
  const [reason, setReason] = useState('');

  // Step action inputs
  const [handoverTo, setHandoverTo] = useState('');
  const [leaveReviewNote, setLeaveReviewNote] = useState('Leave balance and attendance reconciled');
  const [interviewNote, setInterviewNote] = useState('');

  const employees = useMemo(() => {
    void tick;
    return getUnifiedEmployeeDirectory(actorRole, { branchId }).filter((e) => e.employmentStatus !== 'relieved');
  }, [actorRole, branchId, tick]);

  const workflows = useMemo(() => {
    void tick;
    return listExitWorkflows(actorRole, { branchId, status: statusFilter });
  }, [actorRole, branchId, statusFilter, tick]);

  const activeExit: ExitWorkflowRecord | null = useMemo(
    () => workflows.find((w) => w.id === selectedExitId) || workflows[0] || null,
    [workflows, selectedExitId]
  );

  const handleInitiate = (e: React.FormEvent) => {
    e.preventDefault();
    if (!user || !empId || !reason.trim()) return;
    try {
      const created = initiateExitWorkflow(
        {
          employeeId: empId,
          exitType,
          reason,
          noticePeriodDays: Number(noticeDays || 30),
          requestedLastWorkingDate: lwdInput || undefined,
        },
        user
      );
      setSelectedExitId(created.id);
      setEmpId('');
      setReason('');
      addToast({ type: 'success', title: 'Exit Initiated', message: `${created.employeeName} (${created.exitType}) initiated. Account stays active during notice.` });
    } catch (err: any) {
      addToast({ type: 'error', title: 'Exit Error', message: err?.message || 'Unable to initiate exit.' });
    }
  };

  const runAction = (action: Parameters<typeof advanceExitWorkflowStep>[1], msg: string) => {
    if (!user || !activeExit) return;
    try {
      advanceExitWorkflowStep(activeExit.id, action, user);
      addToast({ type: 'success', title: 'Updated Exit Lifecycle', message: msg });
    } catch (err: any) {
      addToast({ type: 'error', title: 'Action Blocked', message: err?.message || 'Step prerequisite not yet satisfied.' });
    }
  };

  const completedStepsCount = activeExit ? activeExit.steps.filter((s) => s.completed).length : 0;

  return (
    <div className="space-y-5">
      <HREmployeeHeaderBar
        title="Exit & Offboarding Management"
        subtitle="Complete 17-step separation lifecycle: Review, Notice Period, Assets, Department Clearance, FnF Settlement, Letters & Guarded Deactivation."
        branchId={branchId}
        onBranchChange={setBranchId}
        isSyncing={isSyncing}
        onSync={triggerSync}
        actions={
          <div className="flex items-center gap-1 bg-white/10 p-1 rounded-xl">
            <button
              type="button"
              onClick={() => setViewMode('lifecycle')}
              className={`px-3 py-1 rounded-lg text-xs font-bold cursor-pointer ${
                viewMode === 'lifecycle' ? 'bg-[#D4AF37] text-[#0B1F3A]' : 'text-white'
              }`}
            >
              17-Step Offboarding ({workflows.length})
            </button>
            <button
              type="button"
              onClick={() => setViewMode('resignation_stages')}
              className={`px-3 py-1 rounded-lg text-xs font-bold cursor-pointer ${
                viewMode === 'resignation_stages' ? 'bg-[#D4AF37] text-[#0B1F3A]' : 'text-white'
              }`}
            >
              Multi-Stage Resignation Approvals
            </button>
          </div>
        }
      />

      {viewMode === 'resignation_stages' ? (
        <div className="bg-white rounded-2xl border border-slate-200 p-4 shadow-xs">
          <ResignationExitPanel />
        </div>
      ) : (
        <div className="space-y-4">
          {/* Status Indicator Filter Pills */}
          <div className="flex flex-wrap gap-1.5">
            {EXIT_STATUS_FILTERS.map((st) => (
              <button
                key={st}
                type="button"
                onClick={() => setStatusFilter(st)}
                className={`px-3 py-1.5 rounded-xl text-xs font-bold cursor-pointer border ${
                  statusFilter === st
                    ? 'bg-[#0B1F3A] text-[#F5D061] border-[#0B1F3A]'
                    : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'
                }`}
              >
                {st === 'all' ? 'All Exit Requests' : st}
              </button>
            ))}
          </div>

          <div className="grid grid-cols-1 xl:grid-cols-3 gap-5">
            {/* Left Column: Initiate Form + Exit Queue */}
            <div className="space-y-4">
              <form onSubmit={handleInitiate} className="bg-white rounded-2xl border border-slate-200 p-4 shadow-xs space-y-3 text-xs">
                <h2 className="text-sm font-extrabold text-[#0B1F3A] flex items-center gap-2">
                  <UserMinus size={15} className="text-rose-600" />
                  <span>Initiate Employee Exit</span>
                </h2>
                <select required value={empId} onChange={(e) => setEmpId(e.target.value)} className="w-full h-9 px-3 rounded-xl border font-semibold">
                  <option value="">Select Employee</option>
                  {employees.map((e) => (
                    <option key={e.id} value={e.id}>{e.name} ({e.id} • {e.branchName})</option>
                  ))}
                </select>
                <select value={exitType} onChange={(e) => setExitType(e.target.value as ExitType)} className="w-full h-9 px-3 rounded-xl border font-semibold">
                  <option value="Resignation">Resignation</option>
                  <option value="Retirement">Retirement</option>
                  <option value="Contract Completion">Contract Completion</option>
                  <option value="Termination">Termination</option>
                  <option value="Other Authorized Exit">Other Authorized Exit</option>
                </select>
                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label className="block font-bold text-slate-500 mb-1">Notice Days</label>
                    <input type="number" value={noticeDays} onChange={(e) => setNoticeDays(e.target.value)} className="w-full h-9 px-3 rounded-xl border" />
                  </div>
                  <div>
                    <label className="block font-bold text-slate-500 mb-1">Last Working Date</label>
                    <input type="date" value={lwdInput} onChange={(e) => setLwdInput(e.target.value)} className="w-full h-9 px-3 rounded-xl border" />
                  </div>
                </div>
                <textarea required rows={2} placeholder="Exit Reason..." value={reason} onChange={(e) => setReason(e.target.value)} className="w-full p-2.5 rounded-xl border" />
                <button type="submit" className="w-full py-2 rounded-xl bg-rose-600 text-white font-extrabold cursor-pointer">
                  Submit Exit Request
                </button>
              </form>

              <div className="bg-white rounded-2xl border border-slate-200 p-4 shadow-xs space-y-2">
                <h3 className="text-xs font-extrabold uppercase text-slate-500">Exit Cases ({workflows.length})</h3>
                {workflows.length === 0 ? (
                  <p className="text-xs text-slate-500 py-4 text-center">No exit requests match this filter.</p>
                ) : (
                  <div className="space-y-2 max-h-80 overflow-y-auto">
                    {workflows.map((w) => (
                      <button
                        key={w.id}
                        type="button"
                        onClick={() => setSelectedExitId(w.id)}
                        className={`w-full text-left p-3 rounded-xl border transition-all cursor-pointer text-xs ${
                          activeExit?.id === w.id
                            ? 'bg-[#0B1F3A] text-white border-[#0B1F3A]'
                            : 'bg-slate-50 hover:bg-slate-100 border-slate-200 text-[#0B1F3A]'
                        }`}
                      >
                        <div className="flex items-center justify-between font-extrabold">
                          <span>{w.employeeName}</span>
                          <span className="text-[10px] px-2 py-0.5 rounded-full bg-[#D4AF37] text-[#0B1F3A]">
                            {w.status}
                          </span>
                        </div>
                        <p className={`text-[11px] mt-1 ${activeExit?.id === w.id ? 'text-slate-300' : 'text-slate-500'}`}>
                          {w.exitType} • LWD: {w.approvedLastWorkingDate}
                        </p>
                      </button>
                    ))}
                  </div>
                )}
              </div>
            </div>

            {/* Right 2 Columns: 17-Step Interactive Offboarding Stepper & Controls */}
            <div className="xl:col-span-2 bg-white rounded-2xl border border-slate-200 p-5 shadow-xs space-y-4">
              {!activeExit ? (
                <div className="p-10 text-center text-xs text-slate-500">
                  Select an exit workflow case or initiate a new exit on the left to manage clearance, settlement, and account deactivation.
                </div>
              ) : (
                <>
                  <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-3">
                    <div>
                      <h2 className="text-base font-extrabold text-[#0B1F3A]">
                        {activeExit.employeeName} ({activeExit.employeeId}) — {activeExit.exitType}
                      </h2>
                      <p className="text-xs text-slate-500">
                        {activeExit.branchName} • Notice: {activeExit.noticePeriodDays} days • Approved LWD: <b>{activeExit.approvedLastWorkingDate}</b>
                      </p>
                    </div>
                    <div className="flex items-center gap-2">
                      <span className="px-3 py-1 rounded-full bg-amber-50 border border-amber-200 text-amber-800 text-xs font-extrabold">
                        {completedStepsCount} / 17 Steps Completed ({activeExit.status})
                      </span>
                    </div>
                  </div>

                  {/* Interactive Stage Action Controls */}
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
                    <div className="rounded-xl border p-3 space-y-2 bg-slate-50/70">
                      <p className="font-extrabold text-[#0B1F3A] flex items-center gap-1.5"><ClipboardCheck size={14} /> Review, Manager & Handover</p>
                      <div className="flex flex-wrap gap-2">
                        <button type="button" onClick={() => runAction({ type: 'HR_REVIEW' }, 'HR Review verified')} className="px-2.5 py-1.5 rounded-lg bg-[#0B1F3A] text-white font-bold cursor-pointer">
                          3. Complete HR Review
                        </button>
                        <button type="button" onClick={() => runAction({ type: 'MANAGER_APPROVAL' }, 'Reporting Manager approved & Notice Period active')} className="px-2.5 py-1.5 rounded-lg bg-sky-700 text-white font-bold cursor-pointer">
                          4–6. Manager Approve & Confirm LWD
                        </button>
                      </div>
                      <div className="flex gap-1.5">
                        <input
                          value={handoverTo}
                          onChange={(e) => setHandoverTo(e.target.value)}
                          placeholder="Handover Assignee Name"
                          className="flex-1 h-8 px-2.5 rounded-lg border bg-white"
                        />
                        <button type="button" onClick={() => runAction({ type: 'WORK_HANDOVER', workHandoverTo: handoverTo || 'Branch Lead' }, 'Work handover recorded')} className="px-2.5 py-1 rounded-lg bg-emerald-700 text-white font-bold cursor-pointer">
                          7. Handover
                        </button>
                      </div>
                    </div>

                    <div className="rounded-xl border p-3 space-y-2 bg-slate-50/70">
                      <p className="font-extrabold text-[#0B1F3A] flex items-center gap-1.5"><CheckCircle2 size={14} /> Assets & Department Clearance</p>
                      <div className="flex flex-wrap gap-2">
                        {activeExit.assets.map((asset, idx) => (
                          <label key={asset.assetName} className="inline-flex items-center gap-1.5 bg-white px-2 py-1 rounded-lg border cursor-pointer">
                            <input
                              type="checkbox"
                              checked={asset.returned}
                              onChange={(e) => runAction({ type: 'TOGGLE_ASSET', assetIndex: idx, returned: e.target.checked }, `Asset ${asset.assetName} updated`)}
                            />
                            <span>{asset.assetName}</span>
                          </label>
                        ))}
                      </div>
                      <div className="flex flex-wrap gap-2">
                        {(['operations', 'itSecurity', 'financeAccounts', 'hr'] as const).map((dept) => (
                          <label key={dept} className="inline-flex items-center gap-1 bg-white px-2 py-1 rounded-lg border cursor-pointer uppercase text-[10px] font-bold">
                            <input
                              type="checkbox"
                              checked={activeExit.departmentClearances[dept]}
                              onChange={(e) => runAction({ type: 'DEPT_CLEARANCE', department: dept, cleared: e.target.checked }, `${dept} clearance updated`)}
                            />
                            <span>{dept}</span>
                          </label>
                        ))}
                      </div>
                    </div>

                    <div className="rounded-xl border p-3 space-y-2 bg-slate-50/70">
                      <p className="font-extrabold text-[#0B1F3A] flex items-center gap-1.5"><FileCheck size={14} /> Leave Review, FnF & Finance Approval</p>
                      <div className="flex gap-1.5">
                        <input value={leaveReviewNote} onChange={(e) => setLeaveReviewNote(e.target.value)} className="flex-1 h-8 px-2.5 rounded-lg border bg-white" />
                        <button type="button" onClick={() => runAction({ type: 'REVIEW_LEAVE_ATTENDANCE', leaveAdjustmentSummary: leaveReviewNote }, 'Leave & attendance reviewed')} className="px-2.5 py-1 rounded-lg bg-[#0B1F3A] text-white font-bold cursor-pointer">
                          10. Leave Review
                        </button>
                      </div>
                      <div className="flex flex-wrap gap-2">
                        <button type="button" onClick={() => runAction({ type: 'CALCULATE_FNF' }, 'FnF Settlement computed')} className="px-2.5 py-1.5 rounded-lg bg-indigo-700 text-white font-bold cursor-pointer">
                          11. Calculate FnF
                        </button>
                        <button type="button" onClick={() => runAction({ type: 'FINANCE_APPROVAL' }, 'Authorized Finance approval recorded')} className="px-2.5 py-1.5 rounded-lg bg-emerald-700 text-white font-bold cursor-pointer">
                          12. Finance Approve
                        </button>
                      </div>
                    </div>

                    <div className="rounded-xl border p-3 space-y-2 bg-slate-50/70">
                      <p className="font-extrabold text-[#0B1F3A] flex items-center gap-1.5"><Award size={14} /> Exit Interview, Letters & Guarded Deactivation</p>
                      <div className="flex gap-1.5">
                        <input value={interviewNote} onChange={(e) => setInterviewNote(e.target.value)} placeholder="Exit interview notes..." className="flex-1 h-8 px-2.5 rounded-lg border bg-white" />
                        <button type="button" onClick={() => runAction({ type: 'EXIT_INTERVIEW', notes: interviewNote || 'Completed' }, 'Exit interview logged')} className="px-2.5 py-1 rounded-lg bg-slate-700 text-white font-bold cursor-pointer">
                          13. Interview
                        </button>
                      </div>
                      <div className="flex flex-wrap gap-2">
                        <button type="button" onClick={() => runAction({ type: 'ISSUE_LETTERS' }, 'Relieving & Experience certificates issued')} className="px-2.5 py-1.5 rounded-lg bg-[#D4AF37] text-[#0B1F3A] font-extrabold cursor-pointer">
                          14–15. Issue Letters
                        </button>
                        <button
                          type="button"
                          onClick={() => runAction({ type: 'DEACTIVATE_ACCOUNT' }, 'Employee deactivated cleanly; history preserved')}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-rose-700 text-white font-bold cursor-pointer"
                        >
                          <ShieldAlert size={12} /> 16–17. Deactivate & Complete
                        </button>
                        {activeExit.status !== 'Exit Completed' && activeExit.status !== 'Cancelled' && (
                          <button
                            type="button"
                            onClick={() => runAction({ type: 'CANCEL_EXIT', reason: 'Cancelled / Retained by HR' }, 'Exit workflow cancelled')}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-300 bg-white font-bold cursor-pointer"
                          >
                            <XCircle size={12} /> Cancel Exit
                          </button>
                        )}
                      </div>
                    </div>
                  </div>

                  {/* 17-Step Status Tracker Grid */}
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2 pt-2">
                    {activeExit.steps.map((s) => (
                      <div
                        key={s.key}
                        className={`rounded-xl border px-3 py-2 text-[11px] flex items-center justify-between gap-2 ${
                          s.completed
                            ? 'bg-emerald-50/70 border-emerald-200 text-emerald-900'
                            : 'bg-slate-50 border-slate-200 text-slate-500'
                        }`}
                      >
                        <span className="font-bold">{s.label}</span>
                        {s.completed ? <CheckCircle2 size={14} className="text-emerald-600 shrink-0" /> : <span className="text-[10px]">Pending</span>}
                      </div>
                    ))}
                  </div>
                </>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default EmployeeExitOffboardingPage;
