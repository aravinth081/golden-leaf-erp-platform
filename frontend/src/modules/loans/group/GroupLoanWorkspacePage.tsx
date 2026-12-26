// ──────────────────────────────────────────────────
// Golden Leaf Finance — CRO / Field Officer Group Loan Flow
// Step 1: Select or Create Collection Group & Loan Terms
// Step 2: Directly open Customer Registration right underneath smoothly
// ──────────────────────────────────────────────────

import React, { useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Users,
  UserPlus,
  ArrowRight,
  Building2,
  ClipboardList,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Sparkles,
} from 'lucide-react';
import { useAuthStore, useUIStore } from '../../../store';
import { getStoredBranches } from '../../../services/branchService';
import { type BranchCollectionGroup } from '../../../services/monitoringDataService';
import { GroupEnrollmentHub } from '../../customer/components/GroupEnrollmentHub';
import { canSwitchAllBranches, normalizeUserRole } from '../../../types';
import { BranchSwitchPill } from '../../../components/layout/BranchSwitchPill';
import {
  formatBranchLabel,
  isAllBranchesValue,
  resolveEffectiveBranchId,
} from '../../../utils/branchScope';
import { HRGroupLoansView } from '../../hr/verification/HRGroupLoansView';

export const GroupLoanWorkspacePage: React.FC = () => {
  const currentUser = useAuthStore((s) => s.user);
  const userRole = normalizeUserRole(currentUser?.customClaims?.role || (currentUser as any)?.role);
  if (userRole === 'hr_payroll_manager') {
    return <HRGroupLoansView />;
  }
  return <GroupLoanWorkspaceInner />;
};

const GroupLoanWorkspaceInner: React.FC = () => {
  const navigate = useNavigate();
  const currentUser = useAuthStore((s) => s.user);
  const selectedStoreBranchId = useUIStore((s) => s.selectedBranchId);

  const userRole = (currentUser?.customClaims?.role || '').toString().toLowerCase();
  const canSwitch = canSwitchAllBranches(
    userRole,
    currentUser?.customClaims?.homeBranchId || currentUser?.customClaims?.branchId,
    currentUser?.customClaims?.homeBranchName || currentUser?.customClaims?.branchName
  );

  const { activeBranchId, activeBranchName } = useMemo(() => {
    const list = getStoredBranches();
    const resolvedId = resolveEffectiveBranchId(selectedStoreBranchId, currentUser, list);
    if (isAllBranchesValue(resolvedId)) {
      return {
        activeBranchId: 'all',
        activeBranchName: 'All Branches',
      };
    }
    const label = formatBranchLabel(
      resolvedId || currentUser?.customClaims?.branchId || list[0]?.id,
      currentUser?.customClaims?.branchName || list[0]?.name,
      list
    );
    return {
      activeBranchId: resolvedId || list[0]?.id || 'BR-01',
      activeBranchName: label.name,
    };
  }, [currentUser, selectedStoreBranchId]);

  const [selectedGroup, setSelectedGroup] = useState<BranchCollectionGroup | null>(null);
  const [isRegistrationPanelOpen, setIsRegistrationPanelOpen] = useState<boolean>(true);
  const addToast = useUIStore((s) => s.addToast);

  const handleOpenRegistration = (group?: BranchCollectionGroup | null, editClientId?: string) => {
    const targetGroup = group || selectedGroup;
    if (isAllBranchesValue(activeBranchId) && !targetGroup && !editClientId) {
      addToast({
        type: 'warning',
        title: 'Select Group or Operating Branch',
        message: 'When viewing All Branches, please select a Collection Group or switch to a physical branch before onboarding.',
      });
      return;
    }
    const params = new URLSearchParams();
    if (targetGroup?.id) {
      params.set('groupId', targetGroup.id);
      if (targetGroup.branchId) {
        params.set('branchId', targetGroup.branchId);
      }
    } else if (activeBranchId && !isAllBranchesValue(activeBranchId)) {
      params.set('branchId', activeBranchId);
    }
    if (editClientId) {
      params.set('editClientId', editClientId);
    }
    const query = params.toString();
    navigate(query ? `/client/enrollment?${query}` : '/client/enrollment');
  };

  return (
    <div className="w-full max-w-[1440px] mx-auto px-3 sm:px-6 lg:px-8 py-4 sm:py-6 space-y-5 font-body">
      {/* Header */}
      <div className="rounded-2xl bg-gradient-to-r from-[#0B1F3A] via-[#132B4C] to-[#0B1F3A] text-white p-5 sm:p-6 shadow-md border border-[#1E3A5F]">
        <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-4">
          <div className="space-y-1.5">
            <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-white/10 border border-white/15 text-[11px] font-bold uppercase tracking-wider text-[#F5D061]">
              <Users size={13} />
              <span>Group Loan Field Desk</span>
            </div>
            <h1 className="text-xl sm:text-2xl font-display font-bold tracking-tight text-white">
              Group Loan &amp; Center Enrollment
            </h1>
            <p className="text-xs sm:text-sm text-slate-300 max-w-2xl">
              Manage branch JLG collection groups, verify loan terms, and smoothly open Customer Registration directly underneath for member onboarding.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            {canSwitch ? (
              <BranchSwitchPill allowAllForAdmin pendingSource="group" />
            ) : (
              <div className="inline-flex items-center gap-1.5 h-9 px-3 rounded-xl bg-white/10 border border-white/20 text-xs font-bold text-white">
                <Building2 size={13} className="text-[#D4AF37]" />
                <span>{activeBranchName}</span>
              </div>
            )}
            <button
              type="button"
              onClick={() => handleOpenRegistration(selectedGroup)}
              className="inline-flex items-center gap-2 h-10 px-4 rounded-xl bg-[#D4AF37] hover:bg-[#C9A227] text-[#0B1F3A] text-xs font-extrabold uppercase tracking-wider shadow-sm transition-all cursor-pointer active:scale-[0.98]"
            >
              <UserPlus size={15} />
              <span>Customer Registration</span>
              <ArrowRight size={14} />
            </button>
          </div>
        </div>
      </div>

      {/* Section 1: Group Loan & Collection Group Hub */}
      <GroupEnrollmentHub
        branchId={activeBranchId}
        branchName={activeBranchName}
        selectedGroupId={selectedGroup?.id || ''}
        editingClientId={null}
        onSelectGroup={(group) => setSelectedGroup(group)}
        onModifyMember={(member, group) => handleOpenRegistration(group, member.clientId)}
        onStartNewMemberInGroup={(group) => handleOpenRegistration(group)}
      />

      {/* Section 2: Direct Customer Registration Access Right Underneath Group Loan */}
      <div className="rounded-2xl bg-white border border-slate-200/90 shadow-[0_2px_12px_rgba(11,31,58,0.05)] overflow-hidden">
        <button
          type="button"
          onClick={() => setIsRegistrationPanelOpen((prev) => !prev)}
          className="w-full px-5 py-4 bg-gradient-to-r from-[#FAF8F3] to-white border-b border-slate-200/80 flex items-center justify-between gap-3 text-left cursor-pointer hover:bg-[#FAF8F3] transition-colors"
        >
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-10 h-10 rounded-xl bg-[#0B1F3A] text-[#F5D061] flex items-center justify-center shrink-0 shadow-xs">
              <ClipboardList size={18} />
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-2 flex-wrap">
                <h2 className="text-sm sm:text-base font-bold text-[#0B1F3A]">
                  Customer Registration
                </h2>
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-50 border border-emerald-200 text-emerald-700 text-[10.5px] font-bold">
                  <Sparkles size={11} />
                  <span>Direct Group Loan Onboarding</span>
                </span>
              </div>
              <p className="text-xs text-slate-500 mt-0.5 truncate">
                {selectedGroup
                  ? `Selected Group: ${selectedGroup.id} — ${selectedGroup.name} (${selectedGroup.collectionFrequency || 'Weekly'})`
                  : `Branch: ${activeBranchName} — Open full Customer Registration & KYC entry form`}
              </p>
            </div>
          </div>

          <span className="inline-flex items-center gap-1 text-xs font-bold text-[#0B1F3A] shrink-0">
            {isRegistrationPanelOpen ? (
              <>
                <span>Collapse</span>
                <ChevronUp size={16} />
              </>
            ) : (
              <>
                <span>Expand</span>
                <ChevronDown size={16} />
              </>
            )}
          </span>
        </button>

        {isRegistrationPanelOpen && (
          <div className="p-5 sm:p-6 bg-white flex flex-col lg:flex-row lg:items-center lg:justify-between gap-5">
            <div className="space-y-3 flex-1">
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div className="rounded-xl bg-slate-50 border border-slate-200/80 p-3">
                  <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400 block">
                    Authorized Branch
                  </span>
                  <span className="text-xs font-bold text-[#0B1F3A] mt-0.5 block truncate">
                    {activeBranchName}
                  </span>
                </div>
                <div className="rounded-xl bg-slate-50 border border-slate-200/80 p-3">
                  <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400 block">
                    Selected Collection Group
                  </span>
                  <span className="text-xs font-bold text-[#0B1F3A] mt-0.5 block truncate">
                    {selectedGroup ? `${selectedGroup.id} • ${selectedGroup.name}` : 'Choose or auto-select in form'}
                  </span>
                </div>
                <div className="rounded-xl bg-slate-50 border border-slate-200/80 p-3">
                  <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400 block">
                    Approval Workflow
                  </span>
                  <span className="text-xs font-bold text-emerald-700 mt-0.5 inline-flex items-center gap-1">
                    <CheckCircle2 size={12} />
                    <span>CRO → Credit Manager → BM → Admin</span>
                  </span>
                </div>
              </div>
              <p className="text-xs text-slate-500">
                Opening Customer Registration carries forward your active branch{selectedGroup ? ` and ${selectedGroup.name} group loan terms` : ''}, including KYC uploads, guarantor consent, and EMI setup.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-3 shrink-0">
              <button
                type="button"
                onClick={() => handleOpenRegistration(selectedGroup)}
                className="inline-flex items-center justify-center gap-2.5 px-6 py-3 rounded-xl bg-[#0B1F3A] hover:bg-[#132B4C] text-white text-xs font-extrabold uppercase tracking-wider shadow-md transition-all cursor-pointer active:scale-[0.98]"
              >
                <UserPlus size={16} className="text-[#F5D061]" />
                <span>
                  {selectedGroup
                    ? `Open Customer Registration (${selectedGroup.id})`
                    : 'Open Customer Registration'}
                </span>
                <ArrowRight size={14} className="text-[#F5D061]" />
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};

export default GroupLoanWorkspacePage;
