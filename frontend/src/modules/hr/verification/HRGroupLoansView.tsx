// ──────────────────────────────────────────────────
// Golden Leaf Finance — HR Group Loan Cross-Verification View
// Strictly Read-Only Group & Member Details + Cross-Verification
// Zero Create Group / Add-Remove Member / Loan Sanction / Collection Actions
// ──────────────────────────────────────────────────

import React, { useEffect, useMemo, useState } from 'react';
import {
  Users,
  Search,
  Eye,
  ShieldCheck,
  MapPin,
  Phone,
  ArrowLeft,
  RotateCcw,
  Building2,
  MessageSquare,
  AlertTriangle,
} from 'lucide-react';
import { useAuthStore, useUIStore } from '../../../store';
import { BranchSwitchPill } from '../../../components/layout/BranchSwitchPill';
import {
  getHRGroupLoanDirectory,
  HR_CROSS_VERIFICATION_EVENT,
  isBranchAuthorizedForActor,
  syncHRCrossVerificationsFromCloud,
} from '../../../services/hrCrossVerificationService';
import { refreshMonitoringDataFromCloud } from '../../../services/monitoringDataService';
import { getStoredBranches } from '../../../services/branchService';
import type {
  CrossVerificationActionType,
  CrossVerificationStatus,
  HRCollectionGroupSummary,
  HRGroupMemberSummary,
} from '../../../types/hrCrossVerification.types';
import {
  HRCrossVerificationModal,
  HRCustomerDetailModal,
  type HRCustomerTarget,
  VERIFICATION_STATUS_OPTIONS,
  VerificationStatusBadge,
} from './HRVerificationShared';

function toMemberTarget(m: HRGroupMemberSummary): HRCustomerTarget {
  return {
    loanType: 'GROUP_LOAN',
    recordId: m.customerId,
    groupId: m.groupId,
    groupName: m.groupName,
    branchId: m.branchId,
    branchName: m.branchName,
    customerId: m.customerId,
    customerName: m.customerName,
    customerPhone: m.customerPhone,
    nomineeName: m.nomineeName,
    nomineePhone: m.nomineePhone,
    nomineeRelation: m.nomineeRelation,
    residentialAddress: m.residentialAddress,
    verificationRecord: m.verificationRecord,
  };
}

export const HRGroupLoansView: React.FC<{
  embedded?: boolean;
  externalSearch?: string;
  externalStatusFilter?: 'all' | CrossVerificationStatus;
  externalBranchFilter?: string;
}> = ({
  embedded = false,
  externalSearch,
  externalStatusFilter,
  externalBranchFilter,
}) => {
  const user = useAuthStore((s) => s.user);
  const selectedBranchId = useUIStore((s) => s.selectedBranchId);

  const [refreshTick, setRefreshTick] = useState(0);
  const [localSearch, setLocalSearch] = useState('');
  const [localStatusFilter, setLocalStatusFilter] = useState<'all' | CrossVerificationStatus>('all');
  const [localBranchFilter, setLocalBranchFilter] = useState<string>('all');
  const [selectedGroupId, setSelectedGroupId] = useState<string | null>(null);

  const [detailTarget, setDetailTarget] = useState<HRCustomerTarget | null>(null);
  const [verifyState, setVerifyState] = useState<{
    target: HRCustomerTarget;
    action?: CrossVerificationActionType;
  } | null>(null);

  const effectiveSearch = externalSearch !== undefined ? externalSearch : localSearch;
  const effectiveStatus = externalStatusFilter !== undefined ? externalStatusFilter : localStatusFilter;
  const effectiveBranch =
    externalBranchFilter !== undefined
      ? externalBranchFilter
      : localBranchFilter !== 'all'
      ? localBranchFilter
      : selectedBranchId || 'all';

  useEffect(() => {
    void refreshMonitoringDataFromCloud(false);
    void syncHRCrossVerificationsFromCloud();
    const bump = () => setRefreshTick((t) => t + 1);
    const events = [
      HR_CROSS_VERIFICATION_EVENT,
      'glf-collection-groups-updated',
      'glf-customers-updated',
      'storage',
    ];
    events.forEach((ev) => window.addEventListener(ev, bump));
    return () => events.forEach((ev) => window.removeEventListener(ev, bump));
  }, []);

  const authorizedBranches = useMemo(() => {
    return getStoredBranches().filter((b) => isBranchAuthorizedForActor(user, b.id, b.name));
  }, [user, refreshTick]);

  const groups = useMemo<HRCollectionGroupSummary[]>(() => {
    void refreshTick;
    return getHRGroupLoanDirectory(user, effectiveBranch === 'all' ? null : effectiveBranch);
  }, [user, effectiveBranch, refreshTick]);

  const filteredGroups = useMemo(() => {
    const q = effectiveSearch.trim().toLowerCase();
    return groups.filter((grp) => {
      if (effectiveStatus !== 'all') {
        const hasStatus =
          grp.verificationStatus === effectiveStatus ||
          grp.members.some((m) => m.verificationStatus === effectiveStatus);
        if (!hasStatus) return false;
      }
      if (!q) return true;
      if (
        grp.name.toLowerCase().includes(q) ||
        grp.id.toLowerCase().includes(q) ||
        grp.branchName.toLowerCase().includes(q)
      ) {
        return true;
      }
      return grp.members.some(
        (m) =>
          m.customerName.toLowerCase().includes(q) ||
          m.customerPhone.toLowerCase().includes(q) ||
          m.nomineeName.toLowerCase().includes(q) ||
          m.nomineePhone.toLowerCase().includes(q)
      );
    });
  }, [groups, effectiveSearch, effectiveStatus]);

  const activeGroup = useMemo(() => {
    if (!selectedGroupId) return null;
    return filteredGroups.find((g) => g.id === selectedGroupId) || groups.find((g) => g.id === selectedGroupId) || null;
  }, [selectedGroupId, filteredGroups, groups]);

  const filteredMembers = useMemo(() => {
    if (!activeGroup) return [];
    const q = effectiveSearch.trim().toLowerCase();
    return activeGroup.members.filter((m) => {
      if (effectiveStatus !== 'all' && m.verificationStatus !== effectiveStatus) return false;
      if (!q) return true;
      return (
        m.customerName.toLowerCase().includes(q) ||
        m.customerPhone.toLowerCase().includes(q) ||
        m.nomineeName.toLowerCase().includes(q) ||
        m.nomineePhone.toLowerCase().includes(q) ||
        activeGroup.name.toLowerCase().includes(q) ||
        activeGroup.id.toLowerCase().includes(q)
      );
    });
  }, [activeGroup, effectiveSearch, effectiveStatus]);

  return (
    <div className="space-y-5 font-sans">
      {!embedded && (
        <div className="bg-[#0B1F3A] rounded-2xl px-5 sm:px-6 py-4 border border-[#243E66] flex flex-col lg:flex-row lg:items-center justify-between gap-4 shadow-sm">
          <div>
            <div className="text-[10px] font-bold uppercase tracking-wider text-[#F5D061]">
              HR Customer Cross-Verification &bull; Read-Only Group Registry
            </div>
            <h1 className="text-lg sm:text-xl font-extrabold text-white tracking-tight mt-0.5">
              Group Loan Customer Cross-Verification
            </h1>
            <p className="text-xs text-slate-300 mt-1">
              Inspect existing collection groups, review member &amp; nominee details, and log verification remarks.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2.5">
            <BranchSwitchPill allowAllForAdmin pendingSource="group" />
            <span className="px-3 py-1.5 rounded-xl bg-white/10 border border-white/15 text-xs font-bold text-white font-manrope tabular-nums">
              {groups.length} {groups.length === 1 ? 'Group' : 'Groups'}
            </span>
          </div>
        </div>
      )}

      {!embedded && (
        <div className="bg-white rounded-2xl border border-slate-200 p-4 flex flex-col lg:flex-row lg:items-center gap-3 shadow-2xs">
          <div className="relative flex-1 min-w-[220px]">
            <Search size={15} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              value={localSearch}
              onChange={(e) => setLocalSearch(e.target.value)}
              placeholder="Search by customer, phone, nominee, nominee phone, group name, or group ID..."
              className="w-full h-10 pl-10 pr-4 rounded-xl bg-slate-50 border border-slate-200 focus:border-[#D4AF37] focus:bg-white text-xs text-[#0B1F3A] outline-none"
            />
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <select
              value={localBranchFilter}
              onChange={(e) => setLocalBranchFilter(e.target.value)}
              className="h-10 px-3 rounded-xl bg-slate-50 border border-slate-200 text-xs font-semibold text-[#0B1F3A] outline-none"
            >
              <option value="all">All Authorized Branches</option>
              {authorizedBranches.map((b) => (
                <option key={b.id} value={b.id}>
                  {b.name} ({b.code})
                </option>
              ))}
            </select>
            <select
              value={localStatusFilter}
              onChange={(e) => setLocalStatusFilter(e.target.value as any)}
              className="h-10 px-3 rounded-xl bg-slate-50 border border-slate-200 text-xs font-semibold text-[#0B1F3A] outline-none"
            >
              <option value="all">All Verification Statuses</option>
              {VERIFICATION_STATUS_OPTIONS.map((st) => (
                <option key={st} value={st}>
                  {st}
                </option>
              ))}
            </select>
            {(localSearch || localStatusFilter !== 'all' || localBranchFilter !== 'all') && (
              <button
                type="button"
                onClick={() => {
                  setLocalSearch('');
                  setLocalStatusFilter('all');
                  setLocalBranchFilter('all');
                }}
                className="h-10 px-3 rounded-xl bg-[#FAF8F3] border border-[#E6D5A7] text-[#7A5A0B] text-xs font-bold inline-flex items-center gap-1 cursor-pointer"
              >
                <RotateCcw size={12} />
                <span>Reset</span>
              </button>
            )}
          </div>
        </div>
      )}

      {/* Group Member Detail View when Group Opened */}
      {activeGroup ? (
        <div className="bg-white rounded-2xl border border-slate-200 overflow-hidden shadow-xs">
          <div className="bg-gradient-to-r from-[#0B1F3A] via-[#12294A] to-[#19355E] px-5 py-4 border-b-2 border-[#D4AF37]/75 flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-3 min-w-0">
              <button
                type="button"
                onClick={() => setSelectedGroupId(null)}
                className="h-8 px-3 rounded-xl bg-white/10 hover:bg-white/20 text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer shrink-0"
              >
                <ArrowLeft size={13} />
                <span>All Groups</span>
              </button>
              <div className="min-w-0">
                <div className="text-[10px] font-bold uppercase tracking-wider text-[#F5D061]">
                  {activeGroup.id} &bull; {activeGroup.branchName}
                </div>
                <h2 className="text-sm sm:text-base font-bold text-white truncate">
                  {activeGroup.name} — Group Members ({filteredMembers.length})
                </h2>
              </div>
            </div>
            <VerificationStatusBadge status={activeGroup.verificationStatus} />
          </div>

          {filteredMembers.length === 0 ? (
            <div className="p-10 text-center text-xs text-slate-500">
              No group members match the active search or verification status filter.
            </div>
          ) : (
            <div className="divide-y divide-slate-100">
              {filteredMembers.map((member) => {
                const target = toMemberTarget(member);
                return (
                  <div
                    key={member.recordKey}
                    className="p-4 sm:p-5 hover:bg-[#FAF8F3]/50 transition-colors flex flex-col lg:flex-row lg:items-center justify-between gap-4"
                  >
                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 flex-1 text-xs">
                      <div>
                        <span className="text-[10px] font-bold uppercase text-slate-400 block">
                          Customer Full Name
                        </span>
                        <span className="font-bold text-[#0B1F3A] text-sm">{member.customerName}</span>
                        <span className="block text-[11px] font-manrope tabular-nums text-slate-600 mt-0.5 inline-flex items-center gap-1">
                          <Phone size={11} className="text-[#D4AF37]" />
                          {member.customerPhone}
                        </span>
                      </div>

                      <div>
                        <span className="text-[10px] font-bold uppercase text-slate-400 block">
                          Nominee &amp; Phone
                        </span>
                        <span className="font-semibold text-[#0B1F3A]">
                          {member.nomineeName}
                          {member.nomineeRelation ? ` (${member.nomineeRelation})` : ''}
                        </span>
                        <span className="block text-[11px] font-manrope tabular-nums text-slate-600 mt-0.5">
                          {member.nomineePhone}
                        </span>
                      </div>

                      <div>
                        <span className="text-[10px] font-bold uppercase text-slate-400 block">
                          Complete Residential Address
                        </span>
                        <span className="text-slate-700 font-medium inline-flex items-start gap-1">
                          <MapPin size={12} className="text-[#D4AF37] shrink-0 mt-0.5" />
                          <span>{member.residentialAddress}</span>
                        </span>
                      </div>

                      <div className="flex flex-col items-start justify-center gap-1">
                        <span className="text-[10px] font-bold uppercase text-slate-400 block">
                          Cross-Verification Status
                        </span>
                        <VerificationStatusBadge status={member.verificationStatus} />
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-2 shrink-0">
                      <button
                        type="button"
                        onClick={() => setDetailTarget(target)}
                        className="h-8 px-3 rounded-xl bg-white hover:bg-slate-100 border border-slate-200 text-[#0B1F3A] font-bold text-[11px] inline-flex items-center gap-1 cursor-pointer"
                      >
                        <Eye size={12} />
                        <span>View Details</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => setVerifyState({ target })}
                        className="h-8 px-3 rounded-xl bg-[#0B1F3A] hover:bg-[#163864] text-white font-bold text-[11px] inline-flex items-center gap-1 cursor-pointer"
                      >
                        <ShieldCheck size={12} className="text-[#D4AF37]" />
                        <span>Cross-Verify</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => setVerifyState({ target, action: 'ADD_REMARKS' })}
                        className="h-8 px-3 rounded-xl bg-[#FAF8F3] hover:bg-[#F3E9CB] border border-[#E6D5A7] text-[#7A5A0B] font-bold text-[11px] inline-flex items-center gap-1 cursor-pointer"
                      >
                        <MessageSquare size={12} />
                        <span>Add Remarks</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => setVerifyState({ target, action: 'REQUEST_CORRECTION' })}
                        className="h-8 px-3 rounded-xl bg-rose-50 hover:bg-rose-100 border border-rose-200 text-rose-700 font-bold text-[11px] inline-flex items-center gap-1 cursor-pointer"
                      >
                        <AlertTriangle size={12} />
                        <span>Request Correction</span>
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      ) : (
        /* Collection Groups Table */
        <div className="bg-white rounded-2xl border border-slate-200 overflow-hidden shadow-xs">
          <div className="bg-gradient-to-r from-[#0B1F3A] via-[#12294A] to-[#19355E] px-5 py-3.5 border-b-2 border-[#D4AF37]/75 flex items-center justify-between gap-2">
            <h2 className="text-xs sm:text-sm font-bold text-white uppercase tracking-wider flex items-center gap-2">
              <Users size={15} className="text-[#D4AF37]" />
              <span>Existing Collection Groups ({filteredGroups.length})</span>
            </h2>
            <span className="text-[11px] text-slate-300">Read-Only Group &amp; Member Verification</span>
          </div>

          {filteredGroups.length === 0 ? (
            <div className="p-10 text-center text-xs text-slate-500">
              No existing collection groups match your branch or filter selection.
            </div>
          ) : (
            <div className="overflow-x-auto custom-scrollbar">
              <table className="w-full text-left text-xs min-w-[740px]">
                <thead>
                  <tr className="bg-[#FAF8F3] text-[#7A5A0B] border-b border-[#E6D5A7]/70 text-[10.5px] font-bold uppercase tracking-wider">
                    <th className="py-3 px-4">Group Name</th>
                    <th className="py-3 px-4">Group ID</th>
                    <th className="py-3 px-4">Branch Name</th>
                    <th className="py-3 px-4 text-center">Total Members</th>
                    <th className="py-3 px-4">Verification Status</th>
                    <th className="py-3 px-4 text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {filteredGroups.map((grp) => (
                    <tr key={grp.id} className="hover:bg-[#FAF8F3]/50 transition-colors">
                      <td className="py-3.5 px-4 font-bold text-[#0B1F3A]">{grp.name}</td>
                      <td className="py-3.5 px-4 font-manrope font-semibold tabular-nums text-slate-700">
                        {grp.id}
                      </td>
                      <td className="py-3.5 px-4 text-slate-700">
                        <span className="inline-flex items-center gap-1.5">
                          <Building2 size={12} className="text-[#D4AF37]" />
                          {grp.branchName}
                        </span>
                      </td>
                      <td className="py-3.5 px-4 text-center font-manrope font-bold tabular-nums text-[#0B1F3A]">
                        {grp.totalMembers}
                      </td>
                      <td className="py-3.5 px-4">
                        <VerificationStatusBadge status={grp.verificationStatus} />
                      </td>
                      <td className="py-3.5 px-4 text-right">
                        <button
                          type="button"
                          onClick={() => setSelectedGroupId(grp.id)}
                          className="h-8 px-3.5 rounded-xl bg-[#0B1F3A] hover:bg-[#163864] text-white font-bold text-[11px] inline-flex items-center gap-1.5 cursor-pointer"
                        >
                          <Users size={12} className="text-[#D4AF37]" />
                          <span>View Members</span>
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      <HRCustomerDetailModal
        target={detailTarget}
        onClose={() => setDetailTarget(null)}
        onOpenVerify={(t) => setVerifyState({ target: t })}
      />

      <HRCrossVerificationModal
        target={verifyState?.target || null}
        initialAction={verifyState?.action}
        onClose={() => setVerifyState(null)}
        onUpdated={() => setRefreshTick((t) => t + 1)}
      />
    </div>
  );
};
