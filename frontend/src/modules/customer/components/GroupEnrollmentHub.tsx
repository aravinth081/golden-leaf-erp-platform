// ──────────────────────────────────────────────────
// GOLDEN LEAF FINANCE — GROUP ENROLLMENT HUB
// Embedded inside Customer Registration / Group Enrollment:
// • Select existing Center / Group → instantly view all enrolled members (1.1, 1.2, ...)
// • Filter members by Client Status (ALL / APPROVED / PENDING / REJECTED)
// • Click "Modify" on any member to hydrate their complete saved profile into the form
// • Click "+ New Group" to create a new Collection Group right inside Enrollment
//   with branch employee assignment & weekday-only schedule (no date picker)
// ──────────────────────────────────────────────────

import React, { useState, useEffect, useMemo, useCallback } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import {
  Users,
  Plus,
  UserPlus,
  Pencil,
  Calendar,
  UserCheck,
  X,
  Check,
  AlertCircle,
  Search,
  ChevronDown,
  ChevronUp,
  Phone,
  IndianRupee,
  Calculator,
} from 'lucide-react';
import { useAuthStore, useUIStore } from '../../../store';
import {
  COLLECTION_WEEKDAYS,
  type CollectionWeekday,
  addBranchCollectionGroup,
  generateNextGroupId,
  getBranchAssignableEmployees,
  getBranchCollectionGroups,
  getMonitoredCustomers,
  type BranchCollectionGroup,
  type MonitoredCustomer,
} from '../../../services/monitoringDataService';
import { calculateGroupLoanFees } from '../../../services/groupLoanSlabService';
import {
  LOAN_COLLECTION_CYCLES,
  getCycleDefaultTenure,
  getCyclePerInstallmentSuffix,
  getCycleUnitLabel,
  type LoanCollectionCycle,
} from '../../../utils/loanCycleRules';
import { getClients, type ClientData } from '../../../services/clientService';
import {
  filterCustomersForActor,
  filterGroupsForActor,
} from '../../../utils/croAccessScope';
import { creditManagerService, type CreditApplicant } from '../../../services/creditManagerService';
import { getStoredBranches } from '../../../services/branchService';
import { getStoredStaffProfiles, fetchStaffUsersFromSupabase } from '../../../services/staffService';
import {
  getEnrolledMembersForGroup,
  type EnrolledGroupMember,
  type GroupMemberStatusFilter,
} from '../../../utils/groupEnrollmentHelpers';
import type { StaffProfile } from '../../../types/staff.types';

export interface GroupEnrollmentHubProps {
  branchId: string;
  branchName: string;
  selectedGroupId: string;
  editingClientId: string | null;
  onSelectGroup: (group: BranchCollectionGroup | null) => void;
  onModifyMember: (member: EnrolledGroupMember, group: BranchCollectionGroup) => void;
  onStartNewMemberInGroup: (group: BranchCollectionGroup) => void;
  refreshRevision?: number;
}

function formatShortRole(role?: string | null): string {
  switch (role) {
    case 'collection_agent':
      return 'CRO';
    case 'credit_manager':
      return 'Credit Manager';
    case 'branch_manager':
      return 'Branch Manager';
    case 'hr_payroll_manager':
      return 'HR & Payroll';
    default:
      return role || 'Staff';
  }
}

export const GroupEnrollmentHub: React.FC<GroupEnrollmentHubProps> = ({
  branchId,
  branchName,
  selectedGroupId,
  editingClientId,
  onSelectGroup,
  onModifyMember,
  onStartNewMemberInGroup,
  refreshRevision = 0,
}) => {
  const currentUser = useAuthStore((s) => s.user);
  const addToast = useUIStore((s) => s.addToast);
  const rawRole = (currentUser?.customClaims?.role || (currentUser as any)?.role || 'cro')
    .toString()
    .toLowerCase();
  const isCroRole =
    rawRole === 'cro' ||
    rawRole === 'collection_agent' ||
    rawRole === 'agent' ||
    rawRole === 'field_officer';

  const [groups, setGroups] = useState<BranchCollectionGroup[]>([]);
  const [clients, setClients] = useState<ClientData[]>([]);
  const [customers, setCustomers] = useState<MonitoredCustomer[]>([]);
  const [applicants, setApplicants] = useState<CreditApplicant[]>([]);
  const [staffProfiles, setStaffProfiles] = useState<StaffProfile[]>(() =>
    getStoredStaffProfiles()
  );

  const [statusFilter, setStatusFilter] = useState<GroupMemberStatusFilter>('ALL');
  const [memberSearch, setMemberSearch] = useState('');
  const [isRosterExpanded, setIsRosterExpanded] = useState(true);

  // New Group Modal State
  const [isNewGroupOpen, setIsNewGroupOpen] = useState(false);
  const [newGroupId, setNewGroupId] = useState('');
  const [newGroupName, setNewGroupName] = useState('');
  const [newGroupPhone, setNewGroupPhone] = useState('');
  const [newGroupBranchId, setNewGroupBranchId] = useState('');
  const [newGroupEmpId, setNewGroupEmpId] = useState('');
  const [newGroupDay, setNewGroupDay] = useState<CollectionWeekday | ''>('');
  const [newGroupFrequency, setNewGroupFrequency] = useState<LoanCollectionCycle>('Weekly');
  const [newGroupLoanAmount, setNewGroupLoanAmount] = useState<string>('25000');
  const [newGroupTenorUnits, setNewGroupTenorUnits] = useState<string>('25');
  const [newGroupManualPayable, setNewGroupManualPayable] = useState<string | null>(null);
  const [groupIdError, setGroupIdError] = useState('');
  const [groupNameError, setGroupNameError] = useState('');

  const newGroupFeeCalc = useMemo(
    () =>
      calculateGroupLoanFees(
        Number(newGroupLoanAmount) || 0,
        Number(newGroupTenorUnits) || 0,
        undefined,
        newGroupFrequency
      ),
    [newGroupLoanAmount, newGroupTenorUnits, newGroupFrequency]
  );

  const newGroupIsManualPayable = newGroupManualPayable !== null;
  const effectiveNewGroupPayable =
    newGroupIsManualPayable && newGroupManualPayable.trim() !== ''
      ? Math.max(0, Math.round(Number(newGroupManualPayable) || 0))
      : newGroupIsManualPayable
      ? 0
      : newGroupFeeCalc.weeklyEMI;

  const loadSources = useCallback(async () => {
    const branchGroups = getBranchCollectionGroups(branchId || null);
    const visibleGroups = isCroRole ? filterGroupsForActor(branchGroups, currentUser) : branchGroups;
    setGroups(visibleGroups);
    const branchCustomers = getMonitoredCustomers(branchId || null);
    setCustomers(
      isCroRole ? filterCustomersForActor(branchCustomers, branchGroups, currentUser) : branchCustomers
    );
    setApplicants(creditManagerService.getApplicants());
    try {
      const loadedClients = await getClients();
      setClients(Array.isArray(loadedClients) ? loadedClients : []);
    } catch {
      setClients([]);
    }
  }, [branchId, isCroRole, currentUser]);

  useEffect(() => {
    void loadSources();
    const handleSync = () => {
      setStaffProfiles(getStoredStaffProfiles());
      void loadSources();
    };
    window.addEventListener('glf-collection-groups-updated', handleSync);
    window.addEventListener('glf-customers-updated', handleSync);
    window.addEventListener('glf-employees-updated', handleSync);
    window.addEventListener('glf-staff-updated', handleSync);
    window.addEventListener('storage', handleSync);
    return () => {
      window.removeEventListener('glf-collection-groups-updated', handleSync);
      window.removeEventListener('glf-customers-updated', handleSync);
      window.removeEventListener('glf-employees-updated', handleSync);
      window.removeEventListener('glf-staff-updated', handleSync);
      window.removeEventListener('storage', handleSync);
    };
  }, [loadSources, refreshRevision]);

  // Read-only cloud staff sync so branch employee list stays fresh
  useEffect(() => {
    let cancelled = false;
    void fetchStaffUsersFromSupabase()
      .then((list) => {
        if (!cancelled && Array.isArray(list) && list.length > 0) {
          setStaffProfiles(list);
        }
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, []);

  const activeNewGroupBranchId =
    branchId && branchId.trim().toLowerCase() !== 'all' ? branchId : newGroupBranchId;

  const branchEmployees = useMemo(
    () =>
      getBranchAssignableEmployees(activeNewGroupBranchId || '', {
        branches: getStoredBranches(),
        staffProfiles,
        includeAllBranchCROs: false,
        fieldOfficersOnly: true,
      }),
    [activeNewGroupBranchId, staffProfiles]
  );

  const selectedGroup = useMemo(() => {
    if (!selectedGroupId) return null;
    const clean = selectedGroupId.trim().toLowerCase();
    return (
      groups.find(
        (g) =>
          g.id.toLowerCase() === clean ||
          g.name.toLowerCase() === clean ||
          `${g.id} (${g.name})`.toLowerCase() === clean
      ) || null
    );
  }, [groups, selectedGroupId]);

  // All members for this group (for total count) + filtered list for table
  const allGroupMembers = useMemo(
    () =>
      getEnrolledMembersForGroup(
        selectedGroup,
        { clients, customers, applicants },
        'ALL'
      ),
    [selectedGroup, clients, customers, applicants]
  );

  const filteredMembers = useMemo(() => {
    const byStatus =
      statusFilter === 'ALL'
        ? allGroupMembers
        : allGroupMembers.filter((m) => m.status === statusFilter);
    const q = memberSearch.trim().toLowerCase();
    if (!q) return byStatus;
    return byStatus.filter(
      (m) =>
        m.clientName.toLowerCase().includes(q) ||
        m.slotId.toLowerCase().includes(q) ||
        m.accountId.toLowerCase().includes(q) ||
        m.clientId.toLowerCase().includes(q) ||
        m.phone.toLowerCase().includes(q) ||
        m.nomineeName.toLowerCase().includes(q)
    );
  }, [allGroupMembers, statusFilter, memberSearch]);

  // Member counts per group for dropdown clarity
  const groupCountMap = useMemo(() => {
    const map = new Map<string, number>();
    groups.forEach((g) => {
      map.set(
        g.id,
        getEnrolledMembersForGroup(g, { clients, customers, applicants }, 'ALL').length
      );
    });
    return map;
  }, [groups, clients, customers, applicants]);

  const handleOpenNewGroup = () => {
    const isAllMode = !branchId || branchId.trim().toLowerCase() === 'all';
    const initialPhysicalBranch = isAllMode ? '' : branchId;
    setNewGroupBranchId(initialPhysicalBranch);
    setNewGroupId(generateNextGroupId(initialPhysicalBranch || getStoredBranches()[0]?.id || 'BR-01'));
    setNewGroupName('');
    setNewGroupPhone('');
    setGroupIdError('');
    setGroupNameError('');
    setNewGroupDay('');
    setNewGroupFrequency('Weekly');
    setNewGroupLoanAmount('25000');
    setNewGroupTenorUnits('25');
    setNewGroupManualPayable(null);

    // Auto-prefill logged-in user if they belong to this branch employee list
    const myName = (currentUser?.displayName || '').trim().toLowerCase();
    const myEmpId = ((currentUser as any)?.employeeId || '').trim().toLowerCase();
    const matchedSelf = branchEmployees.find(
      (e) =>
        (myEmpId && e.id.toLowerCase() === myEmpId) ||
        (myName && e.name.trim().toLowerCase() === myName)
    );
    setNewGroupEmpId(matchedSelf?.id || '');
    setIsNewGroupOpen(true);
  };

  const handleCreateNewGroup = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmedId = newGroupId.trim().toUpperCase();
    const trimmedName = newGroupName.trim();
    const cleanPhone = newGroupPhone.replace(/\D/g, '').slice(0, 10);
    const parsedAmount = Math.max(0, Number(newGroupLoanAmount) || 0);
    const parsedTenor = Math.max(
      1,
      Math.round(Number(newGroupTenorUnits) || getCycleDefaultTenure(newGroupFrequency))
    );
    let hasError = false;

    if (!trimmedId) {
      setGroupIdError('Group ID is required.');
      hasError = true;
    } else {
      const duplicate = getBranchCollectionGroups(null).find(
        (g) => g.id.toLowerCase() === trimmedId.toLowerCase()
      );
      if (duplicate) {
        setGroupIdError(`Group ID "${trimmedId}" already exists.`);
        hasError = true;
      }
    }

    if (!trimmedName) {
      setGroupNameError('Group / Center name is required.');
      hasError = true;
    } else {
      const duplicateName = groups.find(
        (g) => g.name.toLowerCase() === trimmedName.toLowerCase()
      );
      if (duplicateName) {
        setGroupNameError(`A group named "${trimmedName}" already exists in this branch.`);
        hasError = true;
      }
    }

    if (hasError) return;

    const chosenEmp = newGroupEmpId
      ? branchEmployees.find((emp) => emp.id === newGroupEmpId)
      : undefined;
    const feeSummary = calculateGroupLoanFees(
      parsedAmount,
      parsedTenor,
      undefined,
      newGroupFrequency
    );
    const finalPayable =
      newGroupManualPayable !== null && newGroupManualPayable.trim() !== ''
        ? Math.max(0, Math.round(Number(newGroupManualPayable) || 0))
        : feeSummary.weeklyEMI;
    const finalTotalPayable =
      newGroupManualPayable !== null && newGroupManualPayable.trim() !== ''
        ? finalPayable * parsedTenor
        : feeSummary.totalPayable;
    const finalTotalInterest =
      newGroupManualPayable !== null && newGroupManualPayable.trim() !== ''
        ? Math.max(0, finalTotalPayable - parsedAmount)
        : feeSummary.totalInterest;

    const targetBranchToken =
      branchId && branchId.trim().toLowerCase() !== 'all' ? branchId : newGroupBranchId;
    const storedBranches = getStoredBranches();
    const targetBranch = storedBranches.find(
      (b) =>
        b.id.toLowerCase() === String(targetBranchToken || '').trim().toLowerCase() ||
        (b.code || '').toLowerCase() === String(targetBranchToken || '').trim().toLowerCase()
    );
    if (!targetBranchToken || targetBranchToken.trim().toLowerCase() === 'all' || !targetBranch) {
      addToast({
        type: 'error',
        title: 'Operating Branch Required',
        message: 'Please select a physical operating branch for this new collection group.',
      });
      return;
    }

    const created: BranchCollectionGroup = {
      id: trimmedId,
      name: trimmedName,
      ...(cleanPhone ? { groupPhone: cleanPhone } : {}),
      branchId: targetBranch.id,
      branchName: targetBranch.name,
      ...(chosenEmp
        ? {
            assignedEmployeeId: chosenEmp.id,
            assignedEmployeeName: chosenEmp.name,
            assignedEmployeeRole: formatShortRole(chosenEmp.role),
          }
        : {}),
      ...(newGroupDay ? { collectionDay: newGroupDay } : {}),
      collectionFrequency: newGroupFrequency,
      ...(parsedAmount > 0 || finalPayable > 0
        ? {
            ...(parsedAmount > 0 ? { loanAmount: parsedAmount } : {}),
            tenorWeeks: parsedTenor,
            interestRateAnnual: feeSummary.interestRate,
            installmentAmount: finalPayable,
            manualEmiOverride: newGroupIsManualPayable,
            totalInterest: finalTotalInterest,
            totalPayable: finalTotalPayable,
            ...(parsedAmount > 0 ? { netDisbursement: feeSummary.netDisbursement } : {}),
          }
        : { tenorWeeks: parsedTenor }),
      updatedAt: new Date().toISOString(),
    };

    addBranchCollectionGroup(created);
    setIsNewGroupOpen(false);
    setIsRosterExpanded(true);
    void loadSources();
    onSelectGroup(created);

    addToast({
      type: 'success',
      title: 'New Group Created & Selected',
      message: `${created.id} — ${created.name} is ready. Enroll members below.`,
    });
  };

  return (
    <div className="bg-white rounded-2xl border border-slate-200/90 shadow-[0_4px_20px_rgba(11,31,58,0.05)] overflow-hidden">
      {/* Top Group Selector & Action Header */}
      <div className="p-4 sm:p-5 bg-gradient-to-b from-slate-50/90 to-white border-b border-slate-200/80 space-y-3.5">
        <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-3.5">
          <div className="flex-1 min-w-0">
            <div className="flex items-center justify-between gap-2 mb-2">
              <label
                htmlFor="group-enrollment-selector"
                className="text-xs font-bold uppercase tracking-wider text-[#0B1F3A] flex items-center gap-2"
              >
                <span className="w-6 h-6 rounded-lg bg-[#0B1F3A] text-[#D4AF37] inline-flex items-center justify-center shadow-2xs">
                  <Users size={13} />
                </span>
                <span>Group Enrollment — Select Existing Center / Group</span>
              </label>
              <span className="text-[11px] font-semibold text-slate-600 bg-slate-100 border border-slate-200/80 px-2.5 py-0.5 rounded-full font-manrope tabular-nums">
                {groups.length} Branch Group{groups.length === 1 ? '' : 's'}
              </span>
            </div>
            <select
              id="group-enrollment-selector"
              value={selectedGroup?.id || ''}
              onChange={(e) => {
                const chosen = groups.find((g) => g.id === e.target.value) || null;
                setStatusFilter('ALL');
                setMemberSearch('');
                setIsRosterExpanded(true);
                onSelectGroup(chosen);
              }}
              className="w-full h-[44px] px-3.5 rounded-xl bg-white border border-slate-200 hover:border-slate-300 text-xs sm:text-sm font-semibold text-[#0B1F3A] focus:outline-none focus:border-[#D4AF37] focus:ring-2 focus:ring-[#D4AF37]/20 cursor-pointer shadow-2xs transition-colors"
            >
              <option value="">-- Select Center / Group to View Members or Enroll --</option>
              {groups.map((g) => {
                const count = groupCountMap.get(g.id) ?? 0;
                const freq = g.collectionFrequency || 'Weekly';
                const metaParts = [
                  !branchId || branchId.trim().toLowerCase() === 'all' ? g.branchName : null,
                  `${count} Member${count === 1 ? '' : 's'}`,
                  g.groupPhone ? `Tel: ${g.groupPhone}` : null,
                  g.loanAmount ? `₹${g.loanAmount.toLocaleString('en-IN')}` : null,
                  g.tenorWeeks ? `${g.tenorWeeks} ${getCycleUnitLabel(freq)}` : null,
                  g.installmentAmount
                    ? `₹${g.installmentAmount.toLocaleString('en-IN')} ${getCyclePerInstallmentSuffix(freq)}`
                    : null,
                  g.collectionDay ? g.collectionDay : freq,
                  g.assignedEmployeeName ? g.assignedEmployeeName : null,
                ].filter(Boolean);
                return (
                  <option key={g.id} value={g.id}>
                    {g.id} — {g.name.toUpperCase()} ({metaParts.join(' • ')})
                  </option>
                );
              })}
            </select>
          </div>

          <div className="flex flex-wrap items-center gap-2.5 shrink-0">
            {!isCroRole ? (
              <button
                type="button"
                onClick={handleOpenNewGroup}
                className="h-[44px] px-4 rounded-xl bg-[#D4AF37] hover:bg-[#C6A02E] active:scale-[0.98] text-[#0B1F3A] font-bold text-xs uppercase tracking-wider flex items-center gap-1.5 shadow-sm transition-all cursor-pointer"
              >
                <Plus size={15} className="stroke-[2.5]" />
                <span>New Group Create</span>
              </button>
            ) : (
              <span className="h-[44px] px-3.5 rounded-xl bg-slate-100 border border-slate-200 text-slate-600 font-semibold text-[11px] flex items-center">
                Groups &amp; EMI managed by BM
              </span>
            )}

            {selectedGroup && (
              <button
                type="button"
                onClick={() => onStartNewMemberInGroup(selectedGroup)}
                className="h-[44px] px-4 rounded-xl bg-[#0B1F3A] hover:bg-[#132C50] active:scale-[0.98] text-white font-bold text-xs uppercase tracking-wider flex items-center gap-1.5 shadow-sm transition-all cursor-pointer"
              >
                <UserPlus size={14} className="text-[#D4AF37]" />
                <span>Add Member</span>
              </button>
            )}
          </div>
        </div>

        {/* Selected Group Summary Strip */}
        {selectedGroup && (
          <div className="flex flex-wrap items-center justify-between gap-2.5 px-3.5 py-2.5 rounded-xl bg-slate-50/90 border border-slate-200/80">
            <div className="flex flex-wrap items-center gap-2 text-xs">
              <span className="px-2.5 py-1 rounded-lg bg-[#0B1F3A] text-[#D4AF37] font-bold font-mono text-[11px] tracking-wide">
                {selectedGroup.id}
              </span>
              <span className="font-bold text-[#0B1F3A] text-sm uppercase tracking-tight pr-1">
                {selectedGroup.name}
              </span>
              {selectedGroup.groupPhone && (
                <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-white text-amber-800 border border-amber-200/90 text-[11px] font-semibold font-manrope tabular-nums shadow-2xs">
                  <Phone size={11} className="text-amber-600" />
                  {selectedGroup.groupPhone}
                </span>
              )}
              <span
                className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border text-[11px] font-semibold shadow-2xs ${
                  selectedGroup.assignedEmployeeName
                    ? 'bg-emerald-50/80 text-emerald-700 border-emerald-200/80'
                    : 'bg-white text-slate-600 border-slate-200'
                }`}
              >
                <UserCheck size={11} />
                {selectedGroup.assignedEmployeeName || 'Unassigned RO'}
              </span>
              <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-blue-50/80 text-blue-700 border border-blue-200/80 text-[11px] font-semibold shadow-2xs">
                <Calendar size={11} />
                {selectedGroup.collectionFrequency || 'Weekly'}
                {selectedGroup.collectionDay ? ` • ${selectedGroup.collectionDay}` : ''}
              </span>
              {selectedGroup.loanAmount ? (
                <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[#FAF8F3] text-[#0B1F3A] border border-[#E6D5A7] text-[11px] font-bold font-manrope tabular-nums shadow-2xs">
                  <IndianRupee size={11} className="text-[#9A7209]" />
                  ₹{selectedGroup.loanAmount.toLocaleString('en-IN')}
                  {selectedGroup.tenorWeeks
                    ? ` • ${selectedGroup.tenorWeeks} ${getCycleUnitLabel(selectedGroup.collectionFrequency || 'Weekly')}`
                    : ''}
                  {selectedGroup.installmentAmount
                    ? ` • ₹${selectedGroup.installmentAmount.toLocaleString('en-IN')} ${getCyclePerInstallmentSuffix(selectedGroup.collectionFrequency || 'Weekly')}`
                    : ''}
                </span>
              ) : null}
              <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-white text-slate-700 border border-slate-200 text-[11px] font-bold font-manrope tabular-nums shadow-2xs">
                {allGroupMembers.length} Enrolled Member{allGroupMembers.length === 1 ? '' : 's'}
              </span>
            </div>

            <button
              type="button"
              onClick={() => setIsRosterExpanded((prev) => !prev)}
              className="px-3 py-1.5 rounded-lg bg-white hover:bg-slate-100 border border-slate-200 text-[11px] font-semibold text-[#0B1F3A] flex items-center gap-1.5 cursor-pointer transition-colors shadow-2xs"
            >
              <span>{isRosterExpanded ? 'Hide Group Members' : 'Show Group Members'}</span>
              {isRosterExpanded ? <ChevronUp size={13} /> : <ChevronDown size={13} />}
            </button>
          </div>
        )}
      </div>

      {/* Group Members Roster Table (Client Id, Client Name, Account Id, Mobile & Nominee, Status, Modify) */}
      <AnimatePresence initial={false}>
        {selectedGroup && isRosterExpanded && (
          <motion.div
            initial={{ height: 0, opacity: 0 }}
            animate={{ height: 'auto', opacity: 1 }}
            exit={{ height: 0, opacity: 0 }}
            transition={{ duration: 0.16 }}
            className="overflow-hidden"
          >
            <div className="p-4 sm:p-5 space-y-3.5 bg-white">
              {/* Filter Toolbar: Client Status + Member Search */}
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-slate-50/70 px-3.5 py-2.5 rounded-xl border border-slate-200/80">
                <div className="flex items-center gap-2.5">
                  <label
                    htmlFor="group-member-status-filter"
                    className="text-[11px] font-bold uppercase tracking-wider text-slate-500 shrink-0"
                  >
                    Client Status
                  </label>
                  <select
                    id="group-member-status-filter"
                    value={statusFilter}
                    onChange={(e) => setStatusFilter(e.target.value as GroupMemberStatusFilter)}
                    className="h-[36px] px-3 rounded-lg bg-white border border-slate-200 text-xs font-bold text-[#0B1F3A] focus:outline-none focus:border-[#D4AF37] cursor-pointer shadow-2xs"
                  >
                    <option value="ALL">ALL ({allGroupMembers.length})</option>
                    <option value="APPROVED">
                      APPROVED ({allGroupMembers.filter((m) => m.status === 'APPROVED').length})
                    </option>
                    <option value="PENDING">
                      PENDING ({allGroupMembers.filter((m) => m.status === 'PENDING').length})
                    </option>
                    <option value="REJECTED">
                      REJECTED ({allGroupMembers.filter((m) => m.status === 'REJECTED').length})
                    </option>
                  </select>
                </div>

                <div className="relative flex-1 max-w-xs">
                  <Search
                    size={13}
                    className="text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
                  />
                  <input
                    type="text"
                    value={memberSearch}
                    onChange={(e) => setMemberSearch(e.target.value)}
                    placeholder="Filter member name, ID, phone..."
                    className="w-full h-[36px] pl-8 pr-8 rounded-lg bg-white border border-slate-200 text-xs text-[#0B1F3A] focus:outline-none focus:border-[#D4AF37] shadow-2xs"
                  />
                  {memberSearch && (
                    <button
                      type="button"
                      onClick={() => setMemberSearch('')}
                      className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 cursor-pointer"
                      aria-label="Clear member search"
                    >
                      <X size={13} />
                    </button>
                  )}
                </div>
              </div>

              {filteredMembers.length === 0 ? (
                <div className="py-8 px-4 text-center rounded-xl border border-dashed border-slate-200 bg-slate-50/70">
                  <p className="text-xs font-bold text-[#0B1F3A]">
                    {allGroupMembers.length === 0
                      ? `No members enrolled in ${selectedGroup.name} yet`
                      : `No ${statusFilter.toLowerCase()} members match your search`}
                  </p>
                  <p className="text-[11px] text-slate-500 mt-0.5">
                    Fill the registration form above to enroll Member 1.1 into this group.
                  </p>
                </div>
              ) : (
                <div className="overflow-x-auto border border-slate-200/90 rounded-xl shadow-2xs">
                  <table className="w-full text-xs text-left border-collapse min-w-[660px]">
                    <thead>
                      <tr className="bg-slate-50/95 border-b border-slate-200 text-slate-600">
                        <th className="py-3 px-3.5 font-bold uppercase tracking-wider text-[10.5px] text-center w-24">
                          Client Id
                        </th>
                        <th className="py-3 px-3.5 font-bold uppercase tracking-wider text-[10.5px]">
                          Client Name
                        </th>
                        <th className="py-3 px-3.5 font-bold uppercase tracking-wider text-[10.5px]">
                          Account Id
                        </th>
                        <th className="py-3 px-3.5 font-bold uppercase tracking-wider text-[10.5px]">
                          Mobile &amp; Nominee
                        </th>
                        <th className="py-3 px-3.5 font-bold uppercase tracking-wider text-[10.5px] text-center">
                          Status
                        </th>
                        <th className="py-3 px-3.5 font-bold uppercase tracking-wider text-[10.5px] text-center w-28">
                          Modify
                        </th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 bg-white">
                      {filteredMembers.map((member) => {
                        const isEditing = editingClientId === member.clientId;
                        return (
                          <tr
                            key={member.clientId}
                            className={`transition-colors ${
                              isEditing
                                ? 'bg-amber-50/70'
                                : 'hover:bg-slate-50/90'
                            }`}
                          >
                            <td className="py-3 px-3.5 text-center">
                              <span className="inline-flex items-center justify-center min-w-[40px] px-2 py-0.5 rounded-md bg-slate-100 border border-slate-200/80 font-mono text-[11px] font-bold text-[#0B1F3A] tabular-nums">
                                {member.slotId}
                              </span>
                            </td>
                            <td className="py-3 px-3.5">
                              <div className="font-bold text-[#0B1F3A] uppercase tracking-tight text-xs">
                                {member.clientName}
                              </div>
                              {member.spouseOrGuardian && (
                                <div className="text-[11px] text-slate-500 mt-0.5">
                                  C/o {member.spouseOrGuardian}
                                </div>
                              )}
                            </td>
                            <td className="py-3 px-3.5">
                              <span className="font-mono text-[11.5px] font-semibold text-slate-700 bg-slate-50 px-2 py-0.5 rounded border border-slate-200/70 tabular-nums">
                                {member.accountId}
                              </span>
                            </td>
                            <td className="py-3 px-3.5">
                              <div className="font-manrope tabular-nums font-semibold text-[#0B1F3A]">
                                {member.phone}
                              </div>
                              {member.nomineeName && (
                                <div className="text-[11px] text-slate-500 mt-0.5">
                                  Nominee: {member.nomineeName}
                                </div>
                              )}
                            </td>
                            <td className="py-3 px-3.5 text-center">
                              <span
                                className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[10.5px] font-bold border ${
                                  member.status === 'APPROVED'
                                    ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                                    : member.status === 'REJECTED'
                                    ? 'bg-rose-50 text-rose-700 border-rose-200'
                                    : 'bg-amber-50 text-amber-800 border-amber-200'
                                }`}
                              >
                                <span
                                  className={`w-1.5 h-1.5 rounded-full ${
                                    member.status === 'APPROVED'
                                      ? 'bg-emerald-500'
                                      : member.status === 'REJECTED'
                                      ? 'bg-rose-500'
                                      : 'bg-amber-500'
                                  }`}
                                />
                                {member.status}
                              </span>
                            </td>
                            <td className="py-3 px-3.5 text-center">
                              <button
                                type="button"
                                onClick={() => onModifyMember(member, selectedGroup)}
                                className={`px-3.5 py-1.5 rounded-lg font-semibold text-[11px] inline-flex items-center gap-1.5 transition-all cursor-pointer shadow-2xs ${
                                  isEditing
                                    ? 'bg-[#D4AF37] text-[#0B1F3A] border border-[#C6A02E]'
                                    : 'bg-white hover:bg-[#0B1F3A] text-[#0B1F3A] hover:text-white border border-slate-200 hover:border-[#0B1F3A]'
                                }`}
                              >
                                <Pencil size={11} />
                                <span>{isEditing ? 'Editing' : 'Modify'}</span>
                              </button>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* New Group Creation Modal (Right Inside Enrollment) */}
      <AnimatePresence>
        {isNewGroupOpen && (
          <div
            onClick={(e) => {
              if (e.target === e.currentTarget) setIsNewGroupOpen(false);
            }}
            className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-[#0B1F3A]/60 backdrop-blur-xs cursor-pointer"
          >
            <motion.div
              onClick={(e) => e.stopPropagation()}
              initial={{ scale: 0.96, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              exit={{ scale: 0.96, opacity: 0 }}
              className="bg-white rounded-2xl border border-slate-200 w-[min(95vw,520px)] max-h-[90dvh] overflow-hidden shadow-2xl flex flex-col cursor-default"
            >
              <div className="bg-[#0B1F3A] px-5 py-4 flex items-center justify-between text-white border-b border-white/10">
                <div>
                  <h3 className="text-sm font-bold uppercase tracking-wider !text-white text-white font-display">
                    New Group Create
                  </h3>
                  <p className="text-[11px] text-slate-300 mt-0.5">
                    {branchName} • Create a new JLG group and start enrolling members
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setIsNewGroupOpen(false)}
                  className="w-8 h-8 rounded-lg flex items-center justify-center text-slate-300 hover:text-white hover:bg-white/10 cursor-pointer"
                  aria-label="Close new group modal"
                >
                  <X size={16} />
                </button>
              </div>

              <form
                onSubmit={handleCreateNewGroup}
                className="p-5 space-y-4 overflow-y-auto custom-scrollbar"
              >
                {(!branchId || branchId.trim().toLowerCase() === 'all') && (
                  <div>
                    <label className="block text-[11px] font-bold text-slate-700 uppercase tracking-wider mb-1.5">
                      Physical Operating Branch *
                    </label>
                    <select
                      required
                      value={newGroupBranchId}
                      onChange={(e) => {
                        const nextBId = e.target.value;
                        setNewGroupBranchId(nextBId);
                        setNewGroupEmpId('');
                        if (nextBId) {
                          setNewGroupId(generateNextGroupId(nextBId));
                        }
                      }}
                      className="w-full h-[40px] px-3 rounded-xl bg-amber-50/40 border border-amber-300 text-xs font-bold text-[#0B1F3A] focus:outline-none focus:border-[#D4AF37]"
                    >
                      <option value="">-- Select Physical Branch for New Group --</option>
                      {getStoredBranches().map((b) => (
                        <option key={b.id} value={b.id}>
                          {b.name} {b.code ? `(${b.code})` : ''}
                        </option>
                      ))}
                    </select>
                  </div>
                )}

                <div className="grid grid-cols-1 sm:grid-cols-6 gap-3">
                  <div className="sm:col-span-2">
                    <label className="block text-[11px] font-bold text-slate-700 uppercase tracking-wider mb-1.5">
                      Group ID *
                    </label>
                    <input
                      type="text"
                      required
                      value={newGroupId}
                      onChange={(e) => {
                        setNewGroupId(e.target.value);
                        if (groupIdError) setGroupIdError('');
                      }}
                      placeholder="GRP-001"
                      className="w-full h-[40px] px-3 rounded-xl border border-slate-200 text-xs font-manrope tabular-nums font-bold text-[#0B1F3A] focus:outline-none focus:border-[#D4AF37]"
                    />
                    {groupIdError && (
                      <p className="text-[10.5px] text-rose-600 mt-1 flex items-center gap-1">
                        <AlertCircle size={11} />
                        <span>{groupIdError}</span>
                      </p>
                    )}
                  </div>

                  <div className="sm:col-span-2">
                    <label className="block text-[11px] font-bold text-slate-700 uppercase tracking-wider mb-1.5">
                      Group / Center Name *
                    </label>
                    <input
                      type="text"
                      required
                      value={newGroupName}
                      onChange={(e) => {
                        setNewGroupName(e.target.value);
                        if (groupNameError) setGroupNameError('');
                      }}
                      placeholder="e.g. ANITHA HOUSE"
                      className="w-full h-[40px] px-3 rounded-xl border border-slate-200 text-xs font-semibold text-[#0B1F3A] focus:outline-none focus:border-[#D4AF37]"
                    />
                    {groupNameError && (
                      <p className="text-[10.5px] text-rose-600 mt-1 flex items-center gap-1">
                        <AlertCircle size={11} />
                        <span>{groupNameError}</span>
                      </p>
                    )}
                  </div>

                  <div className="sm:col-span-2">
                    <label className="block text-[11px] font-bold text-slate-700 uppercase tracking-wider mb-1.5">
                      Group Phone
                    </label>
                    <input
                      type="tel"
                      maxLength={10}
                      value={newGroupPhone}
                      onChange={(e) =>
                        setNewGroupPhone(e.target.value.replace(/\D/g, '').slice(0, 10))
                      }
                      placeholder="10-digit mobile"
                      className="w-full h-[40px] px-3 rounded-xl border border-slate-200 text-xs font-manrope tabular-nums font-bold text-[#0B1F3A] focus:outline-none focus:border-[#D4AF37]"
                    />
                  </div>
                </div>

                <div>
                  <div className="flex items-center justify-between mb-1.5">
                    <label
                      htmlFor="new-group-ro-select"
                      className="text-[11px] font-bold text-slate-700 uppercase tracking-wider"
                    >
                      Assign Branch Field Officer (CRO)
                    </label>
                    <span className="text-[10px] font-semibold text-emerald-700 bg-emerald-50 px-2 py-0.5 rounded font-manrope tabular-nums">
                      {branchEmployees.length} Branch Field {branchEmployees.length === 1 ? 'Officer' : 'Officers'}
                    </span>
                  </div>
                  <select
                    id="new-group-ro-select"
                    value={newGroupEmpId}
                    onChange={(e) => setNewGroupEmpId(e.target.value)}
                    className="w-full h-[40px] px-3 rounded-xl bg-white border border-slate-200 text-xs font-semibold text-[#0B1F3A] focus:outline-none focus:border-[#D4AF37] cursor-pointer"
                  >
                    <option value="">-- Select Field Officer (Optional) --</option>
                    {branchEmployees.map((emp) => (
                      <option key={emp.id} value={emp.id}>
                        {emp.name} — {formatShortRole(emp.role)} ({emp.id})
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-[11px] font-bold text-slate-700 uppercase tracking-wider mb-1.5">
                    Collection Frequency
                  </label>
                  <div className="grid grid-cols-4 gap-1.5">
                    {LOAN_COLLECTION_CYCLES.map((cycle) => (
                      <button
                        key={cycle}
                        type="button"
                        onClick={() => {
                          setNewGroupFrequency(cycle);
                          setNewGroupTenorUnits(String(getCycleDefaultTenure(cycle)));
                          setNewGroupManualPayable(null);
                        }}
                        className={`h-9 rounded-xl text-xs font-bold border transition-all cursor-pointer ${
                          newGroupFrequency === cycle
                            ? 'bg-[#0B1F3A] text-white border-[#0B1F3A]'
                            : 'bg-white text-slate-700 border-slate-200 hover:border-[#D4AF37]'
                        }`}
                      >
                        {cycle}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="rounded-xl bg-[#FAF8F3] border border-[#E6D5A7] p-3 space-y-2.5">
                  <div className="flex items-center justify-between text-[11px] font-bold text-[#0B1F3A]">
                    <span className="flex items-center gap-1 uppercase">
                      <Calculator size={13} className="text-[#9A7209]" />
                      Group Loan &amp; Installment Plan
                    </span>
                    <span className="font-manrope tabular-nums text-emerald-700">
                      ₹{effectiveNewGroupPayable.toLocaleString('en-IN')}{' '}
                      {getCyclePerInstallmentSuffix(newGroupFrequency)}
                    </span>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                    <div>
                      <label className="block text-[10px] font-bold text-slate-600 uppercase mb-1">
                        Loan Amount (₹)
                      </label>
                      <input
                        type="number"
                        min={0}
                        step={500}
                        value={newGroupLoanAmount}
                        onChange={(e) => {
                          setNewGroupLoanAmount(e.target.value);
                          setNewGroupManualPayable(null);
                        }}
                        className="w-full h-9 px-2.5 rounded-lg bg-white border border-slate-200 text-xs font-manrope tabular-nums font-bold text-[#0B1F3A]"
                      />
                    </div>
                    <div>
                      <label className="block text-[10px] font-bold text-slate-600 uppercase mb-1">
                        {getCycleUnitLabel(newGroupFrequency)}
                      </label>
                      <input
                        type="number"
                        min={1}
                        value={newGroupTenorUnits}
                        onChange={(e) => {
                          setNewGroupTenorUnits(e.target.value);
                          setNewGroupManualPayable(null);
                        }}
                        className="w-full h-9 px-2.5 rounded-lg bg-white border border-slate-200 text-xs font-manrope tabular-nums font-bold text-[#0B1F3A]"
                      />
                    </div>
                    <div>
                      <div className="flex items-center justify-between mb-1">
                        <label
                          htmlFor="new-group-payable-manual"
                          className="block text-[10px] font-bold text-emerald-700 uppercase"
                        >
                          Payable {getCyclePerInstallmentSuffix(newGroupFrequency)} (₹)
                        </label>
                        {newGroupIsManualPayable && (
                          <button
                            type="button"
                            onClick={() => setNewGroupManualPayable(null)}
                            className="text-[9px] font-bold text-[#9A7209] hover:underline cursor-pointer"
                          >
                            Auto
                          </button>
                        )}
                      </div>
                      <input
                        id="new-group-payable-manual"
                        type="number"
                        min={0}
                        value={
                          newGroupIsManualPayable
                            ? newGroupManualPayable ?? ''
                            : String(newGroupFeeCalc.weeklyEMI)
                        }
                        onChange={(e) => setNewGroupManualPayable(e.target.value)}
                        onBlur={() => {
                          if (newGroupManualPayable !== null && newGroupManualPayable.trim() === '') {
                            setNewGroupManualPayable(null);
                          }
                        }}
                        className="w-full h-9 px-2.5 rounded-lg bg-white border border-emerald-300 text-xs font-manrope tabular-nums font-extrabold text-emerald-700 focus:outline-none focus:border-[#D4AF37]"
                      />
                    </div>
                  </div>
                </div>

                {(newGroupFrequency === 'Weekly' || newGroupFrequency === '15 Days') && (
                  <div>
                    <label className="block text-[11px] font-bold text-slate-700 uppercase tracking-wider mb-1.5">
                      Collection Day (Day Only)
                    </label>
                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                      {COLLECTION_WEEKDAYS.map((day) => {
                        const active = newGroupDay === day;
                        return (
                          <button
                            key={day}
                            type="button"
                            onClick={() => setNewGroupDay(active ? '' : day)}
                            className={`h-9 px-2 rounded-xl text-xs font-semibold border transition-all cursor-pointer flex items-center justify-center gap-1 ${
                              active
                                ? 'bg-[#0B1F3A] text-white border-[#0B1F3A]'
                                : 'bg-white text-slate-700 border-slate-200 hover:border-[#D4AF37]'
                            }`}
                          >
                            {active && <Check size={12} className="text-[#D4AF37]" />}
                            <span>{day}</span>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                )}

                <div className="flex items-center gap-3 pt-2 border-t border-slate-100">
                  <button
                    type="submit"
                    className="flex-1 h-[42px] rounded-xl bg-[#D4AF37] hover:bg-[#c49f2f] text-[#0B1F3A] font-bold text-xs uppercase tracking-wider shadow-xs cursor-pointer"
                  >
                    Create &amp; Select Group
                  </button>
                  <button
                    type="button"
                    onClick={() => setIsNewGroupOpen(false)}
                    className="px-5 h-[42px] rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold text-xs cursor-pointer"
                  >
                    Cancel
                  </button>
                </div>
              </form>
            </motion.div>
          </div>
        )}
      </AnimatePresence>
    </div>
  );
};

export default GroupEnrollmentHub;
