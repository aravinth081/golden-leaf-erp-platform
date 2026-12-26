// ──────────────────────────────────────────────────
// Golden Leaf Finance — Resignation & Handover Clearance Panel
// Role-Based Multi-Stage Clearance:
// • CRO:            Stage 1 (BM) → Stage 2 (HR) → Stage 3 (Admin) → Stage 4 (HR Final)
// • Branch Manager: Stage 1 (BM) → Stage 2 (HR) → Stage 3 (Admin) → Stage 4 (HR Final)
// • Credit Manager: Stage 1 (CM) → Stage 2 (HR) → Stage 3 (Admin) → Stage 4 (HR Final)
// • HR Official:    1-Step Direct Approval (HR Submit → Admin Final Approval Only)
// ──────────────────────────────────────────────────

import React, { useState, useEffect, useMemo } from 'react';
import {
  FileText, ShieldCheck, Lock, Clock, CheckCircle2, UserX, Printer, Plus, Award,
  Undo2, XCircle, Send, X, AlertTriangle,
} from 'lucide-react';
import {
  resignationService,
  isHRRole,
  isResignationRelievedStatus,
  getWorkflowTypeForRecord,
  getWorkflowStepsForRecord,
} from '../../services/resignationService';
import {
  type ResignationRecord,
  type ResignationStatus,
} from '../../types/resignation.types';
import { useAuthStore, useUIStore } from '../../store';
import { type UserRole } from '../../types';

import { NoDuesClearanceModal } from './components/NoDuesClearanceModal';
import { RelievingLetterModal } from './components/RelievingLetterModal';
import { Stage1PortfolioReassignmentModal } from './components/Stage1PortfolioReassignmentModal';
import { ResignationApplicationModal } from './components/ResignationApplicationModal';

type ExitQueueTab =
  | 'my_exit'
  | 'stage1_queue'
  | 'stage2_queue'
  | 'stage3_queue'
  | 'stage4_queue'
  | 'all_records';

interface StageDecisionDialogState {
  isOpen: boolean;
  mode: 'STAGE2_HR' | 'STAGE3_ADMIN' | 'STAGE4_HR_FINAL' | 'REJECT';
  record: ResignationRecord | null;
  remarks: string;
}

export const ResignationExitPanel: React.FC = () => {
  const currentUser = useAuthStore((s) => s.user);
  const userRole = ((currentUser?.customClaims?.role || (currentUser as any)?.role || 'admin') as string).toLowerCase() as UserRole;
  const { addToast } = useUIStore();

  const isBranchManager = userRole === 'branch_manager';
  const isAdmin = userRole === 'admin';
  const isHR = isHRRole(userRole);
  const isCreditManager = userRole === 'credit_manager';
  const isCRO = userRole === 'collection_agent';

  const currentEmpId =
    currentUser?.employeeId ||
    currentUser?.uid ||
    (isCRO
      ? 'GLF-EMP-004'
      : isBranchManager
      ? 'GLF-EMP-002'
      : isHR
      ? 'GLF-EMP-003'
      : 'GLF-EMP-010');

  const actorDisplayName =
    currentUser?.displayName ||
    currentUser?.email?.split('@')[0] ||
    (isAdmin ? 'Admin Authority' : isHR ? 'HR Department' : isBranchManager ? 'Branch Manager' : 'Authorized Officer');

  const [activeQueueTab, setActiveQueueTab] = useState<ExitQueueTab>(() =>
    isAdmin ? 'stage3_queue' : isHR ? 'stage2_queue' : isBranchManager ? 'stage1_queue' : 'my_exit'
  );
  const [records, setRecords] = useState<ResignationRecord[]>([]);
  const [searchQuery, setSearchQuery] = useState('');

  // Modals state
  const [isApplyModalOpen, setIsApplyModalOpen] = useState(false);
  const [selectedForStage1, setSelectedForStage1] = useState<ResignationRecord | null>(null);
  const [selectedForNoDues, setSelectedForNoDues] = useState<ResignationRecord | null>(null);
  const [selectedForRelieving, setSelectedForRelieving] = useState<ResignationRecord | null>(null);

  // Stage Approval / Rejection confirmation modal state
  const [decisionDialog, setDecisionDialog] = useState<StageDecisionDialogState>({
    isOpen: false,
    mode: 'STAGE2_HR',
    record: null,
    remarks: '',
  });

  // Withdraw state
  const [withdrawModalRecord, setWithdrawModalRecord] = useState<ResignationRecord | null>(null);
  const [withdrawReason, setWithdrawReason] = useState('');

  const loadData = () => {
    setRecords(resignationService.getResignations(userRole));
  };

  useEffect(() => {
    loadData();
    const handleUpdate = () => loadData();
    window.addEventListener('glf_resignation_updated', handleUpdate);
    window.addEventListener('storage', handleUpdate);
    return () => {
      window.removeEventListener('glf_resignation_updated', handleUpdate);
      window.removeEventListener('storage', handleUpdate);
    };
  }, []);

  // Current employee's own active resignation (excludes withdrawn; shows active or most recent rejected if none active)
  const myResignation = useMemo(() => {
    const active = records.find(
      (r) =>
        r.status !== 'WITHDRAWN' &&
        r.status !== 'REJECTED' &&
        ((currentUser?.uid && r.userUid && r.userUid === currentUser.uid) ||
          r.employeeId.toLowerCase() === currentEmpId.toLowerCase())
    );
    if (active) return active;
    return records.find(
      (r) =>
        r.status === 'REJECTED' &&
        ((currentUser?.uid && r.userUid && r.userUid === currentUser.uid) ||
          r.employeeId.toLowerCase() === currentEmpId.toLowerCase())
    );
  }, [records, currentEmpId, currentUser?.uid]);

  const myActiveNonRejected = useMemo(() => {
    if (!myResignation) return undefined;
    return myResignation.status === 'REJECTED' ? undefined : myResignation;
  }, [myResignation]);

  // Helper check: is this record owned by the currently logged in user?
  const isOwnRecord = (r: ResignationRecord) =>
    (currentUser?.uid && r.userUid && r.userUid === currentUser.uid) ||
    r.employeeId.toLowerCase() === currentEmpId.toLowerCase();

  // Filtered Queues
  const stage1PendingRecords = useMemo(() => {
    return records.filter((r) => r.status === 'SUBMITTED_STAGE_1_PENDING');
  }, [records]);

  const stage2PendingRecords = useMemo(() => {
    return records.filter((r) => r.status === 'STAGE_1_APPROVED_STAGE_2_PENDING');
  }, [records]);

  const stage3PendingRecords = useMemo(() => {
    return records.filter(
      (r) => r.status === 'STAGE_2_APPROVED_STAGE_3_PENDING' || r.status === 'PENDING_ADMIN_SINGLE_STEP'
    );
  }, [records]);

  const stage4PendingRecords = useMemo(() => {
    return records.filter((r) => r.status === 'STAGE_3_APPROVED_STAGE_4_PENDING');
  }, [records]);

  const relievedRecords = useMemo(() => {
    return records.filter((r) => isResignationRelievedStatus(r.status));
  }, [records]);

  const scopedAllRecords = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return records.filter((r) => {
      if (isCreditManager || isCRO) {
        if (!isOwnRecord(r)) return false;
      } else if (isBranchManager) {
        const userBranchId = currentUser?.customClaims?.branchId || '';
        const matchesBranch = userBranchId ? r.branchId === userBranchId : true;
        if (!isOwnRecord(r) && !matchesBranch) return false;
      }
      if (!q) return true;
      return (
        r.id.toLowerCase().includes(q) ||
        r.employeeName.toLowerCase().includes(q) ||
        r.employeeId.toLowerCase().includes(q) ||
        r.designation.toLowerCase().includes(q) ||
        r.branchName.toLowerCase().includes(q)
      );
    });
  }, [records, searchQuery, isCreditManager, isCRO, isBranchManager, currentUser?.customClaims?.branchId, currentEmpId, currentUser?.uid]);

  const openDecisionDialog = (
    mode: StageDecisionDialogState['mode'],
    record: ResignationRecord
  ) => {
    setDecisionDialog({
      isOpen: true,
      mode,
      record,
      remarks: '',
    });
  };

  const handleConfirmDecision = (e: React.FormEvent) => {
    e.preventDefault();
    const { mode, record, remarks } = decisionDialog;
    if (!record) return;

    try {
      if (mode === 'STAGE2_HR') {
        resignationService.approveStage2HR(
          record.id,
          actorDisplayName,
          remarks,
          false,
          userRole,
          currentEmpId,
          currentUser?.uid
        );
        addToast({
          type: 'success',
          title: 'Stage 2 Accepted (HR)',
          message: `${record.employeeName}'s resignation moved to Stage 3 (Admin Approval).`,
        });
      } else if (mode === 'STAGE3_ADMIN') {
        const isOneStepHR = getWorkflowTypeForRecord(record) === 'HR_ONE_STEP';
        resignationService.approveStage3Admin(
          record.id,
          actorDisplayName,
          remarks,
          userRole,
          currentEmpId,
          currentUser?.uid
        );
        addToast({
          type: 'success',
          title: isOneStepHR ? 'HR Resignation Approved (1-Step)' : 'Stage 3 Accepted (Admin)',
          message: isOneStepHR
            ? `${record.employeeName}'s HR resignation finalized directly by Admin. Relieving Letter unlocked.`
            : `${record.employeeName}'s resignation moved to Stage 4 (HR Final Clearance).`,
        });
      } else if (mode === 'STAGE4_HR_FINAL') {
        resignationService.approveStage4HRFinal(
          record.id,
          actorDisplayName,
          remarks,
          userRole,
          currentEmpId,
          currentUser?.uid
        );
        addToast({
          type: 'success',
          title: 'Stage 4 Final Resignation Approved',
          message: `${record.employeeName} marked RELIEVED (INACTIVE). Official Relieving Letter unlocked.`,
        });
      } else if (mode === 'REJECT') {
        if (!remarks.trim()) {
          addToast({
            type: 'warning',
            title: 'Rejection Reason Required',
            message: 'Please provide a clear reason before rejecting.',
          });
          return;
        }
        const roleLabel = isAdmin ? 'Admin' : isHR ? 'HR Department' : 'Branch Manager';
        resignationService.rejectResignationStage(
          record.id,
          actorDisplayName,
          roleLabel,
          remarks,
          userRole,
          currentEmpId,
          currentUser?.uid
        );
        addToast({
          type: 'info',
          title: 'Resignation Request Rejected',
          message: `${record.employeeName}'s request (${record.id}) has been rejected.`,
        });
      }

      setDecisionDialog({ isOpen: false, mode: 'STAGE2_HR', record: null, remarks: '' });
      loadData();
    } catch (err: any) {
      addToast({
        type: 'error',
        title: 'Action Blocked',
        message: err.message || 'Could not process resignation stage.',
      });
    }
  };

  const handleExecuteWithdrawal = (e: React.FormEvent) => {
    e.preventDefault();
    if (!withdrawModalRecord || !withdrawReason.trim()) return;

    try {
      resignationService.withdrawResignation(withdrawModalRecord.id, withdrawReason.trim());
      addToast({
        type: 'info',
        title: 'Resignation Withdrawn',
        message: 'Resignation has been cancelled. Employee retained in active status.',
      });
      setWithdrawModalRecord(null);
      setWithdrawReason('');
      loadData();
    } catch (err: any) {
      addToast({ type: 'error', title: 'Withdrawal Failed', message: err.message });
    }
  };

  const getStatusBadge = (status: ResignationStatus, record?: ResignationRecord) => {
    switch (status) {
      case 'SUBMITTED_STAGE_1_PENDING':
        return (
          <span className="px-2.5 py-1 rounded-full text-[10px] font-bold bg-amber-50 text-amber-800 border border-amber-200">
            Stage 1: Pending BM Approval
          </span>
        );
      case 'STAGE_1_APPROVED_STAGE_2_PENDING':
        return (
          <span className="px-2.5 py-1 rounded-full text-[10px] font-bold bg-blue-50 text-blue-800 border border-blue-200">
            Stage 2: Pending HR Acceptance
          </span>
        );
      case 'STAGE_2_APPROVED_STAGE_3_PENDING':
        return (
          <span className="px-2.5 py-1 rounded-full text-[10px] font-bold bg-purple-50 text-purple-800 border border-purple-200">
            Stage 3: Pending Admin Approval
          </span>
        );
      case 'STAGE_3_APPROVED_STAGE_4_PENDING':
        return (
          <span className="px-2.5 py-1 rounded-full text-[10px] font-bold bg-indigo-50 text-indigo-800 border border-indigo-200">
            Stage 4: Pending HR Final Resignation
          </span>
        );
      case 'PENDING_ADMIN_SINGLE_STEP':
        return (
          <span className="px-2.5 py-1 rounded-full text-[10px] font-bold bg-purple-50 text-purple-800 border border-purple-200">
            HR 1-Step: Pending Admin Approval Only
          </span>
        );
      case 'RESIGNATION_APPROVED_NOTICE_PERIOD':
      case 'SCHEDULED_RELIEVING':
        return (
          <span className="px-2.5 py-1 rounded-full text-[10px] font-bold bg-amber-50 text-amber-800 border border-amber-300">
            Scheduled Relieving • Serving Notice Period ({record?.effectiveRelievingDate || record?.finalLastWorkingDay})
          </span>
        );
      case 'FINAL_APPROVED_RELIEVED':
      case 'STAGE_3_APPROVED_RELIEVED':
        return (
          <span className="px-2.5 py-1 rounded-full text-[10px] font-bold bg-emerald-50 text-emerald-800 border border-emerald-300">
            Resignation Approved • Relieved
          </span>
        );
      case 'REJECTED':
        return (
          <span className="px-2.5 py-1 rounded-full text-[10px] font-bold bg-rose-50 text-rose-700 border border-rose-200">
            Rejected{record?.rejectionInfo?.rejectedRole ? ` (${record.rejectionInfo.rejectedRole})` : ''}
          </span>
        );
      case 'WITHDRAWN':
        return (
          <span className="px-2.5 py-1 rounded-full text-[10px] font-bold bg-slate-100 text-slate-600 border border-slate-300">
            Withdrawn
          </span>
        );
      default:
        return <span className="px-2.5 py-1 rounded-full text-[10px] font-semibold bg-gray-100 text-gray-700">{status}</span>;
    }
  };

  return (
    <div className="space-y-6 font-sans">
      {/* ── Top Header Banner ── */}
      <div className="bg-gradient-to-r from-[#0B1F3A] to-[#1A365D] rounded-3xl p-5 sm:p-6 text-white shadow-md flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div className="flex items-center gap-4">
          <div className="w-12 h-12 rounded-2xl bg-white/10 text-[#D4AF37] flex items-center justify-center shrink-0 border border-white/15">
            <ShieldCheck size={26} />
          </div>
          <div>
            <h2 className="text-base sm:text-lg font-bold text-white tracking-wide">
              Resignation &amp; Handover Clearance
            </h2>
            <p className="text-xs text-slate-300 mt-1 max-w-2xl leading-relaxed">
              {isHR
                ? 'Review Stage 2 & Stage 4 employee clearances, or initiate your 1-step HR resignation to Admin.'
                : isAdmin
                ? 'Review Stage 3 staff/BM/CM clearances (forwarding to Stage 4 HR) and 1-step HR resignation approvals.'
                : 'Initiate your resignation handover or track sequential BM, HR, and Admin approvals.'}
            </p>
          </div>
        </div>

        {/* Action Button: Initiate Resignation (All non-admin staff incl. BM, CM, HR, CRO) */}
        {!isAdmin && (
          <div className="shrink-0">
            {myActiveNonRejected ? (
              <div className="px-4 py-2 rounded-xl bg-white/10 border border-white/20 text-white text-xs font-bold flex items-center gap-1.5">
                <Clock size={14} className="text-[#D4AF37]" />
                <span>Exit Active ({myActiveNonRejected.id})</span>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => setIsApplyModalOpen(true)}
                className="px-5 py-2.5 rounded-xl bg-gradient-to-r from-[#D4AF37] to-[#E5C158] hover:from-[#E5C158] hover:to-[#B8860B] text-[#0B1F3A] font-bold text-xs uppercase tracking-wider flex items-center gap-2 shadow-sm transition-all cursor-pointer"
              >
                <Plus size={15} strokeWidth={2.8} />
                <span>Initiate Resignation</span>
              </button>
            )}
          </div>
        )}
      </div>

      {/* ── Top-Level KPI Ribbon ── */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
        <div className="bg-white rounded-2xl p-4 border border-slate-200/80 shadow-xs">
          <div className="flex items-center justify-between text-slate-500 mb-1">
            <span className="text-[11px] font-bold uppercase tracking-wider">Stage 1: BM Queue</span>
            <Lock size={16} className="text-amber-600" />
          </div>
          <div className="text-2xl font-black text-[#0B1F3A] font-manrope">
            {stage1PendingRecords.length}
          </div>
          <div className="text-[11px] text-amber-800 font-semibold mt-0.5">
            CRO Handover Awaiting BM
          </div>
        </div>

        <div className="bg-white rounded-2xl p-4 border border-slate-200/80 shadow-xs">
          <div className="flex items-center justify-between text-slate-500 mb-1">
            <span className="text-[11px] font-bold uppercase tracking-wider">Stage 2: HR Queue</span>
            <Clock size={16} className="text-blue-600" />
          </div>
          <div className="text-2xl font-black text-[#0B1F3A] font-manrope">
            {stage2PendingRecords.length}
          </div>
          <div className="text-[11px] text-blue-800 font-semibold mt-0.5">
            Awaiting HR Acceptance
          </div>
        </div>

        <div className="bg-white rounded-2xl p-4 border border-slate-200/80 shadow-xs">
          <div className="flex items-center justify-between text-slate-500 mb-1">
            <span className="text-[11px] font-bold uppercase tracking-wider">Stage 3 / Admin Queue</span>
            <ShieldCheck size={16} className="text-purple-600" />
          </div>
          <div className="text-2xl font-black text-[#0B1F3A] font-manrope">
            {stage3PendingRecords.length}
          </div>
          <div className="text-[11px] text-purple-800 font-semibold mt-0.5">
            Awaiting Admin Approval
          </div>
        </div>

        <div className="bg-white rounded-2xl p-4 border border-slate-200/80 shadow-xs">
          <div className="flex items-center justify-between text-slate-500 mb-1">
            <span className="text-[11px] font-bold uppercase tracking-wider">Stage 4 HR Final / Relieved</span>
            <CheckCircle2 size={16} className="text-emerald-600" />
          </div>
          <div className="text-2xl font-black text-[#0B1F3A] font-manrope">
            {stage4PendingRecords.length} <span className="text-sm font-bold text-slate-400">/ {relievedRecords.length}</span>
          </div>
          <div className="text-[11px] text-emerald-800 font-semibold mt-0.5">
            Final HR Pending / Approved
          </div>
        </div>
      </div>

      {/* ── Main Navigation Switcher Tabs ── */}
      <div className="bg-white rounded-3xl border border-slate-200/90 shadow-sm overflow-hidden">
        <div className="p-4 sm:p-5 border-b border-slate-200 bg-slate-50/70 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2 flex-wrap">
            {!isAdmin && (
              <button
                type="button"
                onClick={() => setActiveQueueTab('my_exit')}
                className={`px-4 py-2 rounded-xl text-xs font-bold transition-all flex items-center gap-2 cursor-pointer ${
                  activeQueueTab === 'my_exit'
                    ? 'bg-[#0B1F3A] text-white shadow-sm'
                    : 'bg-white text-slate-600 hover:bg-slate-100 border border-slate-200'
                }`}
              >
                <span>My Exit &amp; Progress</span>
              </button>
            )}

            {(isBranchManager || isAdmin) && (
              <button
                type="button"
                onClick={() => setActiveQueueTab('stage1_queue')}
                className={`px-4 py-2 rounded-xl text-xs font-bold transition-all flex items-center gap-2 relative cursor-pointer ${
                  activeQueueTab === 'stage1_queue'
                    ? 'bg-[#0B1F3A] text-white shadow-sm'
                    : 'bg-white text-slate-600 hover:bg-slate-100 border border-slate-200'
                }`}
              >
                <span>Stage 1: BM Approval</span>
                {stage1PendingRecords.length > 0 && (
                  <span className="px-2 py-0.5 rounded-full bg-amber-500 text-white text-[10px] font-black">
                    {stage1PendingRecords.length}
                  </span>
                )}
              </button>
            )}

            {(isHR || isAdmin) && (
              <button
                type="button"
                onClick={() => setActiveQueueTab('stage2_queue')}
                className={`px-4 py-2 rounded-xl text-xs font-bold transition-all flex items-center gap-2 relative cursor-pointer ${
                  activeQueueTab === 'stage2_queue'
                    ? 'bg-[#0B1F3A] text-white shadow-sm'
                    : 'bg-white text-slate-600 hover:bg-slate-100 border border-slate-200'
                }`}
              >
                <span>Stage 2: HR Review</span>
                {stage2PendingRecords.length > 0 && (
                  <span className="px-2 py-0.5 rounded-full bg-blue-600 text-white text-[10px] font-black">
                    {stage2PendingRecords.length}
                  </span>
                )}
              </button>
            )}

            {(isAdmin || isHR) && (
              <button
                type="button"
                onClick={() => setActiveQueueTab('stage3_queue')}
                className={`px-4 py-2 rounded-xl text-xs font-bold transition-all flex items-center gap-2 relative cursor-pointer ${
                  activeQueueTab === 'stage3_queue'
                    ? 'bg-[#0B1F3A] text-white shadow-sm'
                    : 'bg-white text-slate-600 hover:bg-slate-100 border border-slate-200'
                }`}
              >
                <span>Stage 3: Admin Approval</span>
                {stage3PendingRecords.length > 0 && (
                  <span className="px-2 py-0.5 rounded-full bg-purple-600 text-white text-[10px] font-black">
                    {stage3PendingRecords.length}
                  </span>
                )}
              </button>
            )}

            {(isHR || isAdmin) && (
              <button
                type="button"
                onClick={() => setActiveQueueTab('stage4_queue')}
                className={`px-4 py-2 rounded-xl text-xs font-bold transition-all flex items-center gap-2 relative cursor-pointer ${
                  activeQueueTab === 'stage4_queue'
                    ? 'bg-[#0B1F3A] text-white shadow-sm'
                    : 'bg-white text-slate-600 hover:bg-slate-100 border border-slate-200'
                }`}
              >
                <span>Stage 4: HR Final Release</span>
                {stage4PendingRecords.length > 0 && (
                  <span className="px-2 py-0.5 rounded-full bg-emerald-600 text-white text-[10px] font-black">
                    {stage4PendingRecords.length}
                  </span>
                )}
              </button>
            )}

            <button
              type="button"
              onClick={() => setActiveQueueTab('all_records')}
              className={`px-4 py-2 rounded-xl text-xs font-bold transition-all flex items-center gap-2 cursor-pointer ${
                activeQueueTab === 'all_records'
                  ? 'bg-[#0B1F3A] text-white shadow-sm'
                  : 'bg-white text-slate-600 hover:bg-slate-100 border border-slate-200'
              }`}
            >
              <span>All Exit Records ({scopedAllRecords.length})</span>
            </button>
          </div>

          <div className="relative min-w-[220px]">
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search by Employee, ID, or Ref..."
              className="w-full px-3.5 py-1.5 rounded-xl border border-slate-200 bg-white text-xs text-[#0B1F3A] focus:outline-none focus:border-[#0B1F3A]"
            />
          </div>
        </div>

        {/* ── TAB 1: MY EXIT PROGRESS (EMPLOYEE VIEW) ── */}
        {activeQueueTab === 'my_exit' && (
          <div className="p-6 space-y-6">
            {myResignation ? (
              <div className="space-y-6">
                {myResignation.status === 'REJECTED' && (
                  <div className="p-4 rounded-2xl bg-rose-50 border border-rose-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs">
                    <div className="flex items-start gap-2.5 text-rose-900">
                      <AlertTriangle size={18} className="text-rose-600 shrink-0 mt-0.5" />
                      <div>
                        <div className="font-extrabold">Resignation Application Rejected ({myResignation.id})</div>
                        <p className="text-[11px] text-rose-800 mt-0.5">
                          Rejected by <strong>{myResignation.rejectionInfo?.rejectedBy}</strong> ({myResignation.rejectionInfo?.rejectedRole}) —{' '}
                          {myResignation.rejectionInfo?.reason}
                        </p>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => setIsApplyModalOpen(true)}
                      className="px-4 py-2 rounded-xl bg-[#0B1F3A] text-white font-bold text-xs shrink-0 cursor-pointer"
                    >
                      Re-Initiate Resignation
                    </button>
                  </div>
                )}

                {/* Status Hero Card */}
                <div className="bg-slate-50 border border-slate-200 rounded-3xl p-6 shadow-xs space-y-4">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    <div>
                      <div className="flex items-center gap-2">
                        <span className="text-xs font-bold text-slate-500 uppercase">Resignation Ref:</span>
                        <strong className="font-mono text-sm text-[#0B1F3A]">{myResignation.id}</strong>
                      </div>
                      <h3 className="text-lg font-black text-[#0B1F3A] mt-1 font-display">
                        Notice Period &amp; Handover Approval Tracker
                      </h3>
                      <p className="text-xs text-slate-600">
                        Initiated on <strong>{myResignation.initiationDate}</strong> • Proposed LWD: <strong>{myResignation.finalLastWorkingDay}</strong>
                        {myResignation.handoverNotes ? ` • Handover: ${myResignation.handoverNotes}` : ''}
                      </p>
                    </div>

                    <div className="flex items-center gap-2 flex-wrap">
                      {getStatusBadge(myResignation.status, myResignation)}
                      {!isResignationRelievedStatus(myResignation.status) && myResignation.status !== 'REJECTED' && (
                        <button
                          type="button"
                          onClick={() => setWithdrawModalRecord(myResignation)}
                          className="px-3.5 py-1.5 rounded-xl bg-slate-200 hover:bg-rose-100 hover:text-rose-700 text-slate-700 text-xs font-bold flex items-center gap-1 transition-colors cursor-pointer"
                        >
                          <Undo2 size={13} />
                          <span>Withdraw</span>
                        </button>
                      )}
                    </div>
                  </div>

                  {/* Role-Based Dynamic Stage Timeline (4 Stages for BM/CM/CRO, 1 Step for HR) */}
                  {(() => {
                    const steps = getWorkflowStepsForRecord(myResignation);
                    return (
                      <div className={`grid grid-cols-1 ${steps.length === 1 ? 'sm:grid-cols-1 max-w-xl' : 'sm:grid-cols-2 lg:grid-cols-4'} gap-3 pt-2`}>
                        {steps.map((step) => (
                          <div
                            key={step.stageNumber}
                            className={`p-3.5 rounded-2xl border transition-all ${
                              step.isCompleted
                                ? 'bg-emerald-50 border-emerald-200 text-emerald-950'
                                : step.isCurrent
                                ? 'bg-blue-50/80 border-blue-300 text-[#0B1F3A] ring-1 ring-blue-200'
                                : 'bg-white border-slate-200 text-slate-500'
                            }`}
                          >
                            <div className="font-bold text-xs flex items-center justify-between gap-2">
                              <span>{step.title}</span>
                              {step.isCompleted ? (
                                <CheckCircle2 size={16} className="text-emerald-600 shrink-0" />
                              ) : step.isCurrent ? (
                                <Clock size={15} className="text-blue-600 shrink-0" />
                              ) : (
                                <Lock size={14} className="text-slate-400 shrink-0" />
                              )}
                            </div>
                            <div className="text-[11px] mt-1 leading-relaxed">{step.subtitle}</div>
                            {step.approvedAt && (
                              <div className="text-[10px] text-emerald-700 font-semibold mt-1">{step.approvedAt}</div>
                            )}
                          </div>
                        ))}
                      </div>
                    );
                  })()}

                  {/* Document Generation Quick Actions */}
                  <div className="pt-2 flex items-center justify-end gap-3 flex-wrap">
                    <button
                      type="button"
                      onClick={() => setSelectedForNoDues(myResignation)}
                      className="px-4 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-800 text-xs font-bold flex items-center gap-1.5 transition-colors cursor-pointer"
                    >
                      <Printer size={14} />
                      <span>Print No-Dues &amp; Clearance Form</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => setSelectedForRelieving(myResignation)}
                      className={`px-4 py-2 rounded-xl text-xs font-bold flex items-center gap-1.5 transition-colors cursor-pointer ${
                        isResignationRelievedStatus(myResignation.status)
                          ? 'bg-emerald-700 hover:bg-emerald-800 text-white shadow-xs'
                          : 'bg-slate-100 text-slate-400 border border-slate-200 cursor-not-allowed'
                      }`}
                    >
                      <Award size={14} />
                      <span>Print Relieving Letter</span>
                      {!isResignationRelievedStatus(myResignation.status) && <Lock size={12} />}
                    </button>
                  </div>
                </div>
              </div>
            ) : (
              <div className="text-center py-12 bg-slate-50 border border-slate-200/80 rounded-3xl space-y-3">
                <div className="w-12 h-12 rounded-2xl bg-white border border-slate-200 flex items-center justify-center text-slate-400 mx-auto shadow-2xs">
                  <FileText size={22} />
                </div>
                <h3 className="text-sm font-bold text-[#0B1F3A]">No Active Resignation Record</h3>
                <p className="text-xs text-slate-500 max-w-md mx-auto">
                  You are currently in active service with Goldenleaf Finance. Click <strong>Initiate Resignation</strong> below to submit your exit &amp; handover application.
                </p>
                {!isAdmin && (
                  <button
                    type="button"
                    onClick={() => setIsApplyModalOpen(true)}
                    className="px-5 py-2.5 rounded-xl bg-[#0B1F3A] hover:bg-[#163359] text-white font-bold text-xs inline-flex items-center gap-2 shadow-xs cursor-pointer"
                  >
                    <Plus size={15} />
                    <span>Initiate Resignation</span>
                  </button>
                )}
              </div>
            )}
          </div>
        )}

        {/* ── TAB 2: STAGE 1 QUEUE (BM APPROVAL FOR CRO) ── */}
        {activeQueueTab === 'stage1_queue' && (
          <div className="p-4 space-y-4">
            <div className="p-3.5 rounded-2xl bg-amber-50/70 border border-amber-200 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs">
              <div className="flex items-center gap-2">
                <Lock size={16} className="text-amber-700 shrink-0" />
                <span className="font-bold text-amber-950">
                  Stage 1: Branch Manager Approval &amp; Handover Gate (CRO Resignations)
                </span>
              </div>
              <span className="text-[11px] text-amber-900 font-semibold">
                BM acceptance moves CRO resignation to Stage 2 (HR Review).
              </span>
            </div>

            <div className="overflow-x-auto w-full custom-scrollbar">
              <table className="w-full text-left text-xs border-collapse min-w-[780px]">
                <thead className="bg-slate-100 text-slate-700 uppercase font-bold text-[10.5px]">
                  <tr>
                    <th className="py-3 px-4">Exit ID &amp; Date</th>
                    <th className="py-3 px-4">Applicant</th>
                    <th className="py-3 px-4">Designation &amp; Branch</th>
                    <th className="py-3 px-4">Reason &amp; Handover</th>
                    <th className="py-3 px-4">Proposed LWD</th>
                    <th className="py-3 px-4 text-right">Stage 1 Action (BM)</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {stage1PendingRecords.length === 0 ? (
                    <tr>
                      <td colSpan={6} className="py-8 text-center text-slate-400">
                        No CRO resignations currently pending Stage 1 Branch Manager approval.
                      </td>
                    </tr>
                  ) : (
                    stage1PendingRecords.map((r) => (
                      <tr key={r.id} className="hover:bg-slate-50/70">
                        <td className="py-3.5 px-4 font-mono font-bold text-[#0B1F3A]">
                          <div>{r.id}</div>
                          <div className="text-[10px] font-normal text-slate-500">{r.initiationDate}</div>
                        </td>
                        <td className="py-3.5 px-4">
                          <div className="font-bold text-[#0B1F3A]">{r.employeeName}</div>
                          <div className="text-[11px] text-slate-500 font-mono">{r.employeeId}</div>
                        </td>
                        <td className="py-3.5 px-4">
                          <div className="font-semibold text-slate-800">{r.designation}</div>
                          <div className="text-[10px] text-slate-500">{r.branchName}</div>
                        </td>
                        <td className="py-3.5 px-4 max-w-[260px]">
                          <div className="text-slate-800 line-clamp-2">{r.reason}</div>
                          {r.handoverNotes && (
                            <div className="text-[10px] text-slate-500 mt-0.5 line-clamp-1">Handover: {r.handoverNotes}</div>
                          )}
                        </td>
                        <td className="py-3.5 px-4 font-mono font-bold text-slate-800">{r.finalLastWorkingDay}</td>
                        <td className="py-3.5 px-4 text-right">
                          <div className="flex items-center justify-end gap-1.5">
                            {(isBranchManager || isAdmin) && !isOwnRecord(r) ? (
                              <>
                                <button
                                  type="button"
                                  onClick={() => openDecisionDialog('REJECT', r)}
                                  className="px-3 py-1.5 rounded-xl bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200 text-xs font-bold inline-flex items-center gap-1 cursor-pointer"
                                >
                                  <XCircle size={13} />
                                  <span>Reject</span>
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setSelectedForStage1(r)}
                                  className="px-3.5 py-1.5 rounded-xl bg-[#0B1F3A] hover:bg-[#163359] text-white text-xs font-bold inline-flex items-center gap-1.5 transition-colors shadow-xs cursor-pointer"
                                >
                                  <CheckCircle2 size={13} className="text-[#D4AF37]" />
                                  <span>Accept &amp; Forward to HR</span>
                                </button>
                              </>
                            ) : (
                              <span className="text-[11px] text-amber-700 font-semibold">Pending BM Action</span>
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
        )}

        {/* ── TAB 3: STAGE 2 QUEUE (HR REVIEW & ACCEPTANCE — MOVES TO STAGE 3 ADMIN) ── */}
        {activeQueueTab === 'stage2_queue' && (
          <div className="p-4 space-y-4">
            <div className="p-3.5 rounded-2xl bg-blue-50/70 border border-blue-200 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs">
              <div className="flex items-center gap-2">
                <Clock size={16} className="text-blue-700 shrink-0" />
                <span className="font-bold text-blue-950">
                  Stage 2: HR Review &amp; Acceptance Gate (BM, CM &amp; BM-Approved CRO Requests)
                </span>
              </div>
              <span className="text-[11px] text-blue-900 font-semibold">
                Request advances to Stage 3 (Admin Approval) only after HR accepts here.
              </span>
            </div>

            <div className="overflow-x-auto w-full custom-scrollbar">
              <table className="w-full text-left text-xs border-collapse min-w-[780px]">
                <thead className="bg-slate-100 text-slate-700 uppercase font-bold text-[10.5px]">
                  <tr>
                    <th className="py-3 px-4">Exit ID</th>
                    <th className="py-3 px-4">Applicant</th>
                    <th className="py-3 px-4">Role &amp; Stage 1</th>
                    <th className="py-3 px-4">Reason &amp; Handover</th>
                    <th className="py-3 px-4">Proposed LWD</th>
                    <th className="py-3 px-4 text-right">Stage 2 Action (HR)</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {stage2PendingRecords.length === 0 ? (
                    <tr>
                      <td colSpan={6} className="py-8 text-center text-slate-400">
                        No resignations currently awaiting Stage 2 HR acceptance.
                      </td>
                    </tr>
                  ) : (
                    stage2PendingRecords.map((r) => (
                      <tr key={r.id} className="hover:bg-slate-50/70">
                        <td className="py-3.5 px-4 font-mono font-bold text-[#0B1F3A]">
                          <div>{r.id}</div>
                          <div className="text-[10px] font-normal text-slate-500">{r.initiationDate}</div>
                        </td>
                        <td className="py-3.5 px-4">
                          <div className="font-bold text-[#0B1F3A]">{r.employeeName}</div>
                          <div className="text-[11px] text-slate-500 font-mono">{r.employeeId}</div>
                        </td>
                        <td className="py-3.5 px-4">
                          <div className="font-semibold text-slate-800">{r.designation}</div>
                          <div className="text-[10.5px] text-emerald-700 font-semibold">
                            ✓ {r.stage1.stage1Label || 'Stage 1 Completed'} ({r.branchName})
                          </div>
                        </td>
                        <td className="py-3.5 px-4 max-w-[240px]">
                          <div className="text-slate-800 line-clamp-2">{r.reason}</div>
                          {r.handoverNotes && (
                            <div className="text-[10px] text-slate-500 mt-0.5 line-clamp-1">Handover: {r.handoverNotes}</div>
                          )}
                        </td>
                        <td className="py-3.5 px-4 font-mono font-bold text-emerald-800">{r.finalLastWorkingDay}</td>
                        <td className="py-3.5 px-4 text-right">
                          {(isHR || isAdmin) && !isOwnRecord(r) ? (
                            <div className="flex items-center justify-end gap-1.5">
                              <button
                                type="button"
                                onClick={() => openDecisionDialog('REJECT', r)}
                                className="px-3 py-1.5 rounded-xl bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200 text-xs font-bold inline-flex items-center gap-1 cursor-pointer"
                              >
                                <XCircle size={13} />
                                <span>Reject</span>
                              </button>
                              <button
                                type="button"
                                onClick={() => openDecisionDialog('STAGE2_HR', r)}
                                className="px-3.5 py-1.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold inline-flex items-center gap-1.5 transition-colors shadow-xs cursor-pointer"
                              >
                                <CheckCircle2 size={13} />
                                <span>Accept &amp; Forward to Admin</span>
                              </button>
                            </div>
                          ) : (
                            <span className="text-[11px] text-blue-700 font-semibold">Awaiting HR Acceptance</span>
                          )}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {/* ── TAB 4: STAGE 3 QUEUE (ADMIN ACCEPTANCE + HR 1-STEP FINAL APPROVAL) ── */}
        {activeQueueTab === 'stage3_queue' && (
          <div className="p-4 space-y-4">
            <div className="p-3.5 rounded-2xl bg-purple-50/70 border border-purple-200 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs">
              <div className="flex items-center gap-2">
                <ShieldCheck size={16} className="text-purple-700 shrink-0" />
                <span className="font-bold text-purple-950">
                  Admin Approval Queue — Stage 3 (BM/CM/CRO) &amp; 1-Step Direct HR Resignations
                </span>
              </div>
              <span className="text-[11px] text-purple-900 font-semibold">
                BM/CM/CRO approvals advance to Stage 4 (HR Final); HR resignations finalize directly.
              </span>
            </div>

            <div className="overflow-x-auto w-full custom-scrollbar">
              <table className="w-full text-left text-xs border-collapse min-w-[780px]">
                <thead className="bg-slate-100 text-slate-700 uppercase font-bold text-[10.5px]">
                  <tr>
                    <th className="py-3 px-4">Exit ID</th>
                    <th className="py-3 px-4">Applicant</th>
                    <th className="py-3 px-4">Role &amp; Pipeline</th>
                    <th className="py-3 px-4">Prior Clearance</th>
                    <th className="py-3 px-4">Reason &amp; LWD</th>
                    <th className="py-3 px-4 text-right">Admin Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {stage3PendingRecords.length === 0 ? (
                    <tr>
                      <td colSpan={6} className="py-8 text-center text-slate-400">
                        No resignation applications currently awaiting Admin approval.
                      </td>
                    </tr>
                  ) : (
                    stage3PendingRecords.map((r) => {
                      const isOneStepHR = getWorkflowTypeForRecord(r) === 'HR_ONE_STEP';
                      return (
                        <tr key={r.id} className="hover:bg-slate-50/70">
                          <td className="py-3.5 px-4 font-mono font-bold text-[#0B1F3A]">{r.id}</td>
                          <td className="py-3.5 px-4">
                            <div className="font-bold text-[#0B1F3A]">{r.employeeName}</div>
                            <div className="text-[11px] text-slate-500 font-mono">{r.employeeId}</div>
                          </td>
                          <td className="py-3.5 px-4">
                            <div className="font-semibold text-slate-800">{r.designation}</div>
                            <span
                              className={`inline-block mt-0.5 px-2 py-0.5 rounded-full text-[10px] font-bold ${
                                isOneStepHR
                                  ? 'bg-amber-100 text-amber-800 border border-amber-200'
                                  : 'bg-blue-50 text-blue-700 border border-blue-200'
                              }`}
                            >
                              {isOneStepHR ? 'HR 1-Step Direct Flow' : 'Stage 3 of 4 → Next: HR Final'}
                            </span>
                          </td>
                          <td className="py-3.5 px-4 text-[11px]">
                            {isOneStepHR ? (
                              <span className="text-slate-600 font-semibold">Direct Admin Authorization</span>
                            ) : (
                              <div className="space-y-0.5 text-emerald-800 font-semibold">
                                <div>✓ Stage 1: {r.stage1.approvedBy || 'Completed'}</div>
                                <div>✓ Stage 2 HR: {r.stage2.approvedBy || 'Accepted'}</div>
                              </div>
                            )}
                          </td>
                          <td className="py-3.5 px-4 max-w-[220px]">
                            <div className="text-slate-800 line-clamp-2">{r.reason}</div>
                            <div className="text-[10.5px] font-mono text-slate-500 mt-0.5">LWD: {r.finalLastWorkingDay}</div>
                          </td>
                          <td className="py-3.5 px-4 text-right">
                            {isAdmin ? (
                              <div className="flex items-center justify-end gap-1.5">
                                <button
                                  type="button"
                                  onClick={() => openDecisionDialog('REJECT', r)}
                                  className="px-3 py-1.5 rounded-xl bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200 text-xs font-bold inline-flex items-center gap-1 cursor-pointer"
                                >
                                  <XCircle size={13} />
                                  <span>Reject</span>
                                </button>
                                <button
                                  type="button"
                                  onClick={() => openDecisionDialog('STAGE3_ADMIN', r)}
                                  className="px-4 py-1.5 rounded-xl bg-purple-700 hover:bg-purple-800 text-white text-xs font-bold inline-flex items-center gap-1.5 transition-colors shadow-xs cursor-pointer"
                                >
                                  {isOneStepHR ? <UserX size={13} /> : <CheckCircle2 size={13} />}
                                  <span>{isOneStepHR ? 'Approve HR Resignation' : 'Accept & Move to Stage 4 (HR)'}</span>
                                </button>
                              </div>
                            ) : (
                              <span className="text-[11px] text-purple-700 font-semibold">Awaiting Admin Approval</span>
                            )}
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {/* ── TAB 5: STAGE 4 QUEUE (HR FINAL VERIFICATION & RESIGNATION RELEASE) ── */}
        {activeQueueTab === 'stage4_queue' && (
          <div className="p-4 space-y-4">
            <div className="p-3.5 rounded-2xl bg-emerald-50/80 border border-emerald-200 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs">
              <div className="flex items-center gap-2">
                <Award size={16} className="text-emerald-700 shrink-0" />
                <span className="font-bold text-emerald-950">
                  Stage 4: HR Final Exit Verification &amp; Resignation Grant
                </span>
              </div>
              <span className="text-[11px] text-emerald-900 font-semibold">
                Final HR check completes resignation, deactivates login, and unlocks Relieving Letter.
              </span>
            </div>

            <div className="overflow-x-auto w-full custom-scrollbar">
              <table className="w-full text-left text-xs border-collapse min-w-[780px]">
                <thead className="bg-slate-100 text-slate-700 uppercase font-bold text-[10.5px]">
                  <tr>
                    <th className="py-3 px-4">Exit ID</th>
                    <th className="py-3 px-4">Employee</th>
                    <th className="py-3 px-4">Designation &amp; Branch</th>
                    <th className="py-3 px-4">Stages 1–3 Sign-Offs</th>
                    <th className="py-3 px-4">Final LWD</th>
                    <th className="py-3 px-4 text-right">Stage 4 Action (HR Final)</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {stage4PendingRecords.length === 0 ? (
                    <tr>
                      <td colSpan={6} className="py-8 text-center text-slate-400">
                        No applications currently awaiting Stage 4 HR final resignation clearance.
                      </td>
                    </tr>
                  ) : (
                    stage4PendingRecords.map((r) => (
                      <tr key={r.id} className="hover:bg-slate-50/70">
                        <td className="py-3.5 px-4 font-mono font-bold text-[#0B1F3A]">{r.id}</td>
                        <td className="py-3.5 px-4">
                          <div className="font-bold text-[#0B1F3A]">{r.employeeName}</div>
                          <div className="text-[11px] text-slate-500 font-mono">{r.employeeId}</div>
                        </td>
                        <td className="py-3.5 px-4">
                          <div className="font-semibold text-slate-800">{r.designation}</div>
                          <div className="text-[10px] text-slate-500">{r.branchName}</div>
                        </td>
                        <td className="py-3.5 px-4 text-[11px] text-emerald-800 font-semibold space-y-0.5">
                          <div>✓ S1: {r.stage1.approvedBy || 'Done'}</div>
                          <div>✓ S2 HR: {r.stage2.approvedBy || 'Accepted'}</div>
                          <div>✓ S3 Admin: {r.stage3.approvedBy || 'Accepted'}</div>
                        </td>
                        <td className="py-3.5 px-4 font-mono font-bold text-[#0B1F3A]">{r.finalLastWorkingDay}</td>
                        <td className="py-3.5 px-4 text-right">
                          {(isHR || isAdmin) && !isOwnRecord(r) ? (
                            <div className="flex items-center justify-end gap-1.5">
                              <button
                                type="button"
                                onClick={() => openDecisionDialog('REJECT', r)}
                                className="px-3 py-1.5 rounded-xl bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200 text-xs font-bold inline-flex items-center gap-1 cursor-pointer"
                              >
                                <XCircle size={13} />
                                <span>Reject</span>
                              </button>
                              <button
                                type="button"
                                onClick={() => openDecisionDialog('STAGE4_HR_FINAL', r)}
                                className="px-4 py-1.5 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-bold inline-flex items-center gap-1.5 transition-colors shadow-xs cursor-pointer"
                              >
                                <Award size={13} />
                                <span>Approve Final Resignation</span>
                              </button>
                            </div>
                          ) : (
                            <span className="text-[11px] text-emerald-700 font-semibold">Pending HR Final Clearance</span>
                          )}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {/* ── TAB 6: ALL RECORDS & DOCUMENT REPOSITORY ── */}
        {activeQueueTab === 'all_records' && (
          <div className="p-4 space-y-4">
            <div className="overflow-x-auto w-full custom-scrollbar">
              <table className="w-full text-left text-xs border-collapse min-w-[820px]">
                <thead className="bg-slate-100 text-slate-700 uppercase font-bold text-[10.5px]">
                  <tr>
                    <th className="py-3 px-4">Exit ID</th>
                    <th className="py-3 px-4">Employee Details</th>
                    <th className="py-3 px-4">Role &amp; Branch</th>
                    <th className="py-3 px-4">Pipeline</th>
                    <th className="py-3 px-4">Status</th>
                    <th className="py-3 px-4 text-right">Print Documents</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {scopedAllRecords.length === 0 ? (
                    <tr>
                      <td colSpan={6} className="py-8 text-center text-slate-400">
                        No exit records match your view or search filter.
                      </td>
                    </tr>
                  ) : (
                    scopedAllRecords.map((r) => {
                      const isRelieved = isResignationRelievedStatus(r.status);
                      const isOneStepHR = getWorkflowTypeForRecord(r) === 'HR_ONE_STEP';

                      return (
                        <tr key={r.id} className="hover:bg-slate-50/70">
                          <td className="py-3.5 px-4 font-mono font-bold text-[#0B1F3A]">{r.id}</td>
                          <td className="py-3.5 px-4">
                            <div className="font-bold text-[#0B1F3A]">{r.employeeName}</div>
                            <div className="text-[11px] text-slate-500 font-mono">{r.employeeId}</div>
                          </td>
                          <td className="py-3.5 px-4">
                            <div className="font-semibold text-slate-800">{r.designation}</div>
                            <div className="text-[10px] text-slate-500">{r.branchName}</div>
                          </td>
                          <td className="py-3.5 px-4 text-[11px] font-semibold text-slate-700">
                            {isOneStepHR ? 'HR 1-Step (Admin)' : '4-Stage (S1→HR→Admin→HR)'}
                          </td>
                          <td className="py-3.5 px-4">{getStatusBadge(r.status, r)}</td>
                          <td className="py-3.5 px-4 text-right">
                            <div className="flex items-center justify-end gap-1.5">
                              <button
                                type="button"
                                onClick={() => setSelectedForNoDues(r)}
                                title="Print No-Dues & Handover Form"
                                className="px-2.5 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-800 text-[11px] font-bold flex items-center gap-1 cursor-pointer"
                              >
                                <Printer size={12} />
                                <span>No-Dues</span>
                              </button>

                              <button
                                type="button"
                                onClick={() => setSelectedForRelieving(r)}
                                title={isRelieved ? 'Print Relieving & Experience Letter' : 'Locked until final resignation approval'}
                                className={`px-2.5 py-1.5 rounded-lg text-[11px] font-bold flex items-center gap-1 cursor-pointer ${
                                  isRelieved
                                    ? 'bg-emerald-600 hover:bg-emerald-700 text-white shadow-2xs'
                                    : 'bg-slate-100 text-slate-400 border border-slate-200 cursor-not-allowed'
                                }`}
                              >
                                <Award size={12} />
                                <span>Relieving Letter</span>
                                {!isRelieved && <Lock size={10} />}
                              </button>
                            </div>
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </div>

      {/* ── Modals Integration ── */}
      <ResignationApplicationModal
        isOpen={isApplyModalOpen}
        onClose={() => setIsApplyModalOpen(false)}
        onSuccess={loadData}
      />

      <Stage1PortfolioReassignmentModal
        isOpen={!!selectedForStage1}
        onClose={() => setSelectedForStage1(null)}
        record={selectedForStage1}
        onSuccess={loadData}
      />

      <NoDuesClearanceModal
        isOpen={!!selectedForNoDues}
        onClose={() => setSelectedForNoDues(null)}
        record={selectedForNoDues}
      />

      <RelievingLetterModal
        isOpen={!!selectedForRelieving}
        onClose={() => setSelectedForRelieving(null)}
        record={selectedForRelieving}
      />

      {/* Stage 2 / Stage 3 / Stage 4 / Reject Decision Modal */}
      {decisionDialog.isOpen && decisionDialog.record && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-3xl w-full max-w-lg shadow-2xl border border-slate-200 overflow-hidden font-sans text-xs">
            <div className="bg-[#0B1F3A] px-5 py-4 text-white flex items-center justify-between">
              <div>
                <h3 className="text-sm font-extrabold">
                  {decisionDialog.mode === 'STAGE2_HR'
                    ? 'Stage 2: HR Acceptance → Forward to Admin'
                    : decisionDialog.mode === 'STAGE3_ADMIN'
                    ? getWorkflowTypeForRecord(decisionDialog.record) === 'HR_ONE_STEP'
                      ? 'Approve HR Resignation (1-Step Final)'
                      : 'Stage 3: Admin Acceptance → Forward to HR Final'
                    : decisionDialog.mode === 'STAGE4_HR_FINAL'
                    ? 'Stage 4: HR Final Resignation Clearance'
                    : 'Reject Resignation Request'}
                </h3>
                <p className="text-[11px] text-slate-300">
                  {decisionDialog.record.employeeName} ({decisionDialog.record.employeeId}) • {decisionDialog.record.id}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setDecisionDialog((prev) => ({ ...prev, isOpen: false }))}
                className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-white/10 cursor-pointer"
              >
                <X size={17} />
              </button>
            </div>

            <form onSubmit={handleConfirmDecision} className="p-5 space-y-4">
              <div className="p-3.5 rounded-2xl bg-slate-50 border border-slate-200 space-y-1.5">
                <div className="flex justify-between">
                  <span className="text-slate-500 font-semibold">Designation &amp; Branch:</span>
                  <span className="font-bold text-[#0B1F3A]">
                    {decisionDialog.record.designation} • {decisionDialog.record.branchName}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-500 font-semibold">Proposed LWD:</span>
                  <span className="font-mono font-bold text-emerald-800">{decisionDialog.record.finalLastWorkingDay}</span>
                </div>
                <div className="pt-1 border-t border-slate-200 text-slate-700">
                  <span className="text-[10px] font-bold uppercase text-slate-400 block">Reason &amp; Handover</span>
                  <span>{decisionDialog.record.reason}</span>
                  {decisionDialog.record.handoverNotes && (
                    <div className="text-[11px] text-slate-500 mt-0.5">Handover: {decisionDialog.record.handoverNotes}</div>
                  )}
                </div>
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">
                  {decisionDialog.mode === 'REJECT' ? (
                    <>
                      Rejection Reason <span className="text-red-500">*</span>
                    </>
                  ) : (
                    'Verification & Handover Remarks (Optional)'
                  )}
                </label>
                <textarea
                  required={decisionDialog.mode === 'REJECT'}
                  rows={3}
                  value={decisionDialog.remarks}
                  onChange={(e) => setDecisionDialog((prev) => ({ ...prev, remarks: e.target.value }))}
                  placeholder={
                    decisionDialog.mode === 'REJECT'
                      ? 'Enter mandatory reason for rejecting this resignation stage...'
                      : 'Enter approval confirmation remarks...'
                  }
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-xs text-[#0B1F3A] focus:outline-none focus:border-[#0B1F3A]"
                />
              </div>

              <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setDecisionDialog((prev) => ({ ...prev, isOpen: false }))}
                  className="px-4 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-semibold cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className={`px-4 py-2 rounded-xl text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer ${
                    decisionDialog.mode === 'REJECT'
                      ? 'bg-rose-600 hover:bg-rose-700'
                      : decisionDialog.mode === 'STAGE4_HR_FINAL'
                      ? 'bg-emerald-700 hover:bg-emerald-800'
                      : 'bg-[#0B1F3A] hover:bg-[#163359]'
                  }`}
                >
                  <Send size={12} />
                  <span>
                    {decisionDialog.mode === 'REJECT'
                      ? 'Confirm Rejection'
                      : decisionDialog.mode === 'STAGE4_HR_FINAL'
                      ? 'Grant Final Resignation'
                      : 'Confirm & Approve'}
                  </span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Resignation Withdrawal Modal */}
      {withdrawModalRecord && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-3xl p-6 w-full max-w-md shadow-2xl border border-slate-200">
            <h3 className="text-base font-extrabold text-[#0B1F3A] mb-1">
              Withdraw Resignation Application
            </h3>
            <p className="text-xs text-slate-500 mb-4">
              Are you sure you want to withdraw resignation <strong>{withdrawModalRecord.id}</strong>? Your active service status will be restored.
            </p>

            <form onSubmit={handleExecuteWithdrawal} className="space-y-4">
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">
                  Reason for Resignation Withdrawal <span className="text-red-500">*</span>
                </label>
                <textarea
                  required
                  rows={3}
                  value={withdrawReason}
                  onChange={(e) => setWithdrawReason(e.target.value)}
                  placeholder="Explain why you wish to withdraw your resignation and continue your duties..."
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-xs text-[#0B1F3A] focus:outline-none focus:border-[#0B1F3A]"
                />
              </div>

              <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setWithdrawModalRecord(null)}
                  className="px-4 py-2 rounded-xl bg-slate-100 text-slate-700 text-xs font-semibold cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold cursor-pointer"
                >
                  Confirm Withdrawal
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};

export default ResignationExitPanel;
