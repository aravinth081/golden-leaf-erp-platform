// ──────────────────────────────────────────────────
// GOLDEN LEAF FINANCE — BRANCH COLLECTION GROUPS PANEL
// Reusable workspace for Branch Manager (embedded in Loan Approval / Group Loans)
// and Admin/Standalone Collection Groups route:
// • Branch-isolated collection group creation & management
// • Branch-scoped real enrolled employee assignment (both on creation & inside group)
// • Day-of-Week ONLY collection schedule (Monday–Sunday, strictly no date picker)
// ──────────────────────────────────────────────────

import React, { useState, useEffect, useMemo, useRef, useCallback } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import {
  Users,
  UserCheck,
  Calendar,
  Plus,
  Search,
  X,
  Building2,
  AlertCircle,
  CheckCircle2,
  Clock,
  ArrowRight,
  ChevronDown,
  Check,
  Save,
  RotateCcw,
  Phone,
  IndianRupee,
  Calculator,
} from 'lucide-react';
import { useAuthStore, useUIStore } from '../../../store';
import { canSwitchAllBranches } from '../../../types';
import { isCreditManagerOnlyRole } from '../../../types/auth.types';
import {
  getStoredBranches,
  fetchBranchesFromSupabase,
  type DetailedBranch,
} from '../../../services/branchService';
import {
  getStoredStaffProfiles,
  fetchStaffUsersFromSupabase,
} from '../../../services/staffService';
import { matchBranchId } from '../../../services/creditManagerService';
import { calculateGroupLoanFees } from '../../../services/groupLoanSlabService';
import {
  LOAN_COLLECTION_CYCLES,
  getCycleDefaultTenure,
  getCyclePerInstallmentSuffix,
  getCycleUnitLabel,
  type LoanCollectionCycle,
} from '../../../utils/loanCycleRules';
import {
  COLLECTION_WEEKDAYS,
  type CollectionWeekday,
  getBranchCollectionGroups,
  addBranchCollectionGroup,
  updateBranchCollectionGroup,
  generateNextGroupId,
  getMonitoredCustomers,
  getBranchAssignableEmployees,
  type BranchCollectionGroup,
  type MonitoredCustomer,
} from '../../../services/monitoringDataService';
import { isLegacyMockEmployee, type PDFEmployee } from '../../../utils/employeeDirectoryMerge';
import type { StaffProfile } from '../../../types/staff.types';
import { supabase, isSupabaseConfigured } from '../../../lib/supabase';

export interface BranchCollectionGroupsPanelProps {
  embedded?: boolean;
  externalBranchId?: string;
  externalBranch?: DetailedBranch | null;
  externalBranches?: DetailedBranch[];
  externalIsBranchScoped?: boolean;
  onSelectExternalBranch?: (branchId: string) => void;
  openCreateTrigger?: number;
  onGroupsCountChange?: (count: number) => void;
}

const DAY_PILL_SHORT_LABELS: Record<CollectionWeekday, string> = {
  Monday: 'Monday',
  Tuesday: 'Tuesday',
  Wednesday: 'Wednesday',
  Thursday: 'Thursday',
  Friday: 'Friday',
  Saturday: 'Saturday',
  Sunday: 'Sunday',
};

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
    case 'admin':
      return 'Admin';
    default:
      return role || 'Staff';
  }
}

function readLocalEmployeeDocs(): Partial<PDFEmployee>[] {
  try {
    const raw =
      localStorage.getItem('glf_pdf_strict_employees_master') ||
      localStorage.getItem('glf_employees_cache');
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (e: any) =>
        e &&
        typeof e === 'object' &&
        !isLegacyMockEmployee(e) &&
        (!e.source || e.source !== 'staff_users' || e.status === 'RELIEVED (INACTIVE)')
    );
  } catch {
    return [];
  }
}

function resolveBranchByToken(
  token: string | null | undefined,
  branches: DetailedBranch[]
): DetailedBranch | undefined {
  if (!token || token === 'all') return undefined;
  const clean = token.trim().toLowerCase();
  return branches.find(
    (b) =>
      b.id.trim().toLowerCase() === clean ||
      (b.code || '').trim().toLowerCase() === clean ||
      b.name.trim().toLowerCase() === clean
  );
}

interface WeekdaySelectorProps {
  value: CollectionWeekday | '';
  onChange: (next: CollectionWeekday | '') => void;
  idPrefix: string;
}

const WeekdaySelector: React.FC<WeekdaySelectorProps> = ({ value, onChange, idPrefix }) => (
  <div className="space-y-2" role="group" aria-label="Select Weekly Collection Day">
    <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
      {COLLECTION_WEEKDAYS.map((day) => {
        const isSelected = value === day;
        return (
          <button
            key={`${idPrefix}-${day}`}
            type="button"
            onClick={() => onChange(isSelected ? '' : day)}
            aria-pressed={isSelected}
            className={`h-9 px-2.5 rounded-xl text-xs font-semibold border transition-all cursor-pointer flex items-center justify-center gap-1.5 ${
              isSelected
                ? 'bg-[#0B1F3A] text-white border-[#0B1F3A] shadow-xs'
                : 'bg-white text-slate-700 border-slate-200 hover:border-[#D4AF37] hover:bg-amber-50/40'
            }`}
          >
            {isSelected && <Check size={12} className="text-[#D4AF37] shrink-0" />}
            <span>{DAY_PILL_SHORT_LABELS[day]}</span>
          </button>
        );
      })}
    </div>
    <p className="text-[10.5px] text-slate-400">
      Weekly collection day only (e.g. Monday or Wednesday) — no specific calendar date required.
    </p>
  </div>
);

export const BranchCollectionGroupsPanel: React.FC<BranchCollectionGroupsPanelProps> = ({
  embedded = false,
  externalBranchId,
  externalBranch,
  externalBranches,
  externalIsBranchScoped,
  openCreateTrigger = 0,
  onGroupsCountChange,
}) => {
  const user = useAuthStore((s) => s.user);
  const selectedBranchId = useUIStore((s) => s.selectedBranchId);
  const setSelectedBranchId = useUIStore((s) => s.setSelectedBranchId);
  const addToast = useUIStore((s) => s.addToast);

  const rawRole = (user?.customClaims?.role || (user as any)?.role || '').toString().toLowerCase();
  const isCreditManagerRole = isCreditManagerOnlyRole(rawRole);
  const userBranchClaim = user?.customClaims?.branchId || (user as any)?.branchId;
  const userBranchNameClaim = user?.customClaims?.branchName || (user as any)?.branchName;
  const isBranchScoped =
    typeof externalIsBranchScoped === 'boolean'
      ? externalIsBranchScoped
      : !canSwitchAllBranches(rawRole);

  // ── 1. BRANCH CONTEXT ──
  const [branches, setBranches] = useState<DetailedBranch[]>(() =>
    externalBranches && externalBranches.length > 0 ? externalBranches : getStoredBranches()
  );
  const [internalBranch, setInternalBranch] = useState<DetailedBranch | null>(null);
  const [isBranchDropdownOpen, setIsBranchDropdownOpen] = useState(false);
  const [isModalBranchDropdownOpen, setIsModalBranchDropdownOpen] = useState(false);
  const branchDropdownRef = useRef<HTMLDivElement>(null);
  const modalBranchDropdownRef = useRef<HTMLDivElement>(null);

  // ── 2. READ-ONLY HYDRATION SOURCES FOR BRANCH EMPLOYEES ──
  const [staffProfiles, setStaffProfiles] = useState<StaffProfile[]>(() =>
    getStoredStaffProfiles()
  );
  const [employeeDocs, setEmployeeDocs] = useState<Partial<PDFEmployee>[]>(() =>
    readLocalEmployeeDocs()
  );

  // Sync external branches if provided
  useEffect(() => {
    if (externalBranches && externalBranches.length > 0) {
      setBranches(externalBranches);
    }
  }, [externalBranches]);

  // Resolve active branch in standalone mode
  useEffect(() => {
    if (embedded) return;
    const list = externalBranches && externalBranches.length > 0 ? externalBranches : getStoredBranches();
    let target: DetailedBranch | undefined;

    const findBranchClaimMatch = (claim?: string | null): DetailedBranch | undefined => {
      if (!claim || claim === 'all') return undefined;
      const clean = claim.trim().toLowerCase();
      return (
        list.find(
          (b) =>
            b.id.trim().toLowerCase() === clean ||
            (b.code || '').trim().toLowerCase() === clean ||
            b.name.trim().toLowerCase() === clean
        ) ||
        list.find(
          (b) =>
            matchBranchId(claim, b.id) ||
            matchBranchId(claim, b.name) ||
            (b.code ? matchBranchId(claim, b.code) : false)
        )
      );
    };

    if (isBranchScoped) {
      target = findBranchClaimMatch(userBranchClaim) || findBranchClaimMatch(userBranchNameClaim);
      if (!target && list.length > 0) {
        target = list[0];
      }
    } else {
      const preferredToken =
        selectedBranchId && selectedBranchId !== 'all'
          ? selectedBranchId
          : user?.customClaims?.homeBranchId ||
            userBranchClaim ||
            user?.customClaims?.homeBranchName ||
            userBranchNameClaim;

      target = findBranchClaimMatch(preferredToken);
      if (!target && list.length > 0) {
        target = list[0];
      }
    }

    if (target) {
      setInternalBranch(target);
      if (selectedBranchId !== target.id) {
        setSelectedBranchId(target.id);
      }
      setBranches(isBranchScoped ? [target] : list);
    }
  }, [
    embedded,
    externalBranches,
    isBranchScoped,
    user?.customClaims?.homeBranchId,
    user?.customClaims?.homeBranchName,
    userBranchClaim,
    userBranchNameClaim,
    selectedBranchId,
    setSelectedBranchId,
  ]);

  const effectiveBranch = useMemo(() => {
    if (embedded) {
      if (externalBranch) return externalBranch;
      if (externalBranchId && externalBranchId !== 'all') {
        return resolveBranchByToken(externalBranchId, branches) || null;
      }
      return null;
    }
    return internalBranch;
  }, [embedded, externalBranch, externalBranchId, branches, internalBranch]);

  const activeBranchId = embedded
    ? externalBranchId || effectiveBranch?.id || 'BR-01'
    : internalBranch?.id || 'BR-01';
  const currentBranchName =
    effectiveBranch?.name ||
    (activeBranchId === 'all' ? 'All Operating Branches' : activeBranchId);
  const currentBranchDisplayCode =
    effectiveBranch?.code || (activeBranchId === 'all' ? 'ALL' : activeBranchId);

  // One-time read-only cloud hydration for enrolled branch employees (never writes on read)
  useEffect(() => {
    let cancelled = false;
    const refreshLocalSources = () => {
      if (cancelled) return;
      if (!externalBranches || externalBranches.length === 0) {
        const latestBranches = getStoredBranches();
        if (latestBranches.length > 0) setBranches(latestBranches);
      }
      setStaffProfiles(getStoredStaffProfiles());
      setEmployeeDocs(readLocalEmployeeDocs());
    };

    const hydrateEmployeesReadOnly = async () => {
      if (!isSupabaseConfigured() || !supabase) return;
      try {
        const fetchCloudEmployees = async () => {
          try {
            const { data: rows, error } = await supabase!
              .from('documents')
              .select('data')
              .eq('collection', 'employees')
              .eq('is_deleted', false);
            if (!error && Array.isArray(rows)) {
              return rows.map((r: any) => r.data).filter(Boolean) as Partial<PDFEmployee>[];
            }
          } catch (err) {
            console.warn('[BranchCollectionGroups] Employees read error:', err);
          }
          return [] as Partial<PDFEmployee>[];
        };

        const [loadedBranches, loadedStaff, cloudEmployeeDocs] = await Promise.all([
          fetchBranchesFromSupabase(),
          fetchStaffUsersFromSupabase(),
          fetchCloudEmployees(),
        ]);

        if (cancelled) return;
        if (Array.isArray(loadedBranches) && loadedBranches.length > 0 && !externalBranches?.length) {
          setBranches(isBranchScoped && effectiveBranch ? [effectiveBranch] : loadedBranches);
        }
        if (Array.isArray(loadedStaff) && loadedStaff.length > 0) {
          setStaffProfiles(loadedStaff);
        }
        if (cloudEmployeeDocs.length > 0) {
          const mergedDocs = [...readLocalEmployeeDocs()];
          const seen = new Set(
            mergedDocs
              .map((d) => (d.employeeDocId || d.id || '').trim().toUpperCase())
              .filter(Boolean)
          );
          cloudEmployeeDocs.forEach((doc) => {
            const key = (doc.employeeDocId || doc.id || '').trim().toUpperCase();
            if (key && !seen.has(key)) {
              seen.add(key);
              mergedDocs.push(doc);
            } else if (key) {
              const idx = mergedDocs.findIndex(
                (d) => (d.employeeDocId || d.id || '').trim().toUpperCase() === key
              );
              if (idx >= 0) mergedDocs[idx] = { ...mergedDocs[idx], ...doc };
            }
          });
          setEmployeeDocs(mergedDocs);
        }
      } catch (err) {
        console.warn('[BranchCollectionGroups] Read-only employee hydration skipped:', err);
      }
    };

    void hydrateEmployeesReadOnly();

    window.addEventListener('glf-employees-updated', refreshLocalSources);
    window.addEventListener('glf-staff-updated', refreshLocalSources);
    window.addEventListener('glf-storage-sync', refreshLocalSources);
    window.addEventListener('storage', refreshLocalSources);
    return () => {
      cancelled = true;
      window.removeEventListener('glf-employees-updated', refreshLocalSources);
      window.removeEventListener('glf-staff-updated', refreshLocalSources);
      window.removeEventListener('glf-storage-sync', refreshLocalSources);
      window.removeEventListener('storage', refreshLocalSources);
    };
  }, [externalBranches, isBranchScoped, effectiveBranch]);

  // ── 3. GROUPS & CUSTOMERS STATE ──
  const [groups, setGroups] = useState<BranchCollectionGroup[]>([]);
  const [allCustomers, setAllCustomers] = useState<MonitoredCustomer[]>([]);
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [isCreateModalOpen, setIsCreateModalOpen] = useState(false);
  const [selectedGroupDetails, setSelectedGroupDetails] =
    useState<BranchCollectionGroup | null>(null);

  const loadData = useCallback(() => {
    try {
      setIsLoading(true);
      const branchGroups = getBranchCollectionGroups(
        activeBranchId === 'all' ? null : activeBranchId
      );
      setGroups(branchGroups);
      onGroupsCountChange?.(branchGroups.length);

      const custs = getMonitoredCustomers(null);
      setAllCustomers(custs);
    } catch (err) {
      console.error('Failed to load collection groups:', err);
      addToast({
        type: 'error',
        title: 'Data Load Error',
        message: 'Unable to load collection groups for this branch.',
      });
    } finally {
      setIsLoading(false);
    }
  }, [activeBranchId, onGroupsCountChange, addToast]);

  useEffect(() => {
    loadData();
    const handleSync = () => loadData();
    window.addEventListener('glf-collection-groups-updated', handleSync);
    window.addEventListener('glf-customers-updated', handleSync);
    window.addEventListener('storage', handleSync);
    return () => {
      window.removeEventListener('glf-collection-groups-updated', handleSync);
      window.removeEventListener('glf-customers-updated', handleSync);
      window.removeEventListener('storage', handleSync);
    };
  }, [loadData]);

  // Keep selectedGroupDetails synced if updated externally
  useEffect(() => {
    if (!selectedGroupDetails) return;
    const latest = groups.find((g) => g.id === selectedGroupDetails.id);
    if (
      latest &&
      (latest.assignedEmployeeId !== selectedGroupDetails.assignedEmployeeId ||
        latest.collectionDay !== selectedGroupDetails.collectionDay ||
        latest.name !== selectedGroupDetails.name)
    ) {
      setSelectedGroupDetails(latest);
    }
  }, [groups, selectedGroupDetails]);

  // ── 4. SEARCH & DAY FILTERING ──
  const [searchQuery, setSearchQuery] = useState('');
  const [dayFilter, setDayFilter] = useState<string>('all');
  const searchInputRef = useRef<HTMLInputElement>(null);

  const filteredGroups = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return groups.filter((g) => {
      if (dayFilter === 'unset' && g.collectionDay) return false;
      if (
        dayFilter !== 'all' &&
        dayFilter !== 'unset' &&
        (g.collectionDay || '') !== dayFilter
      ) {
        return false;
      }
      if (!q) return true;
      return (
        g.name.toLowerCase().includes(q) ||
        g.id.toLowerCase().includes(q) ||
        (g.assignedEmployeeName || '').toLowerCase().includes(q) ||
        (g.assignedEmployeeId || '').toLowerCase().includes(q) ||
        (g.collectionDay || '').toLowerCase().includes(q)
      );
    });
  }, [groups, searchQuery, dayFilter]);

  // ── 5. CUSTOMER RELATIONSHIP HELPER ──
  const getAssignedCustomers = useCallback(
    (group: BranchCollectionGroup): MonitoredCustomer[] => {
      const groupBranch = resolveBranchByToken(group.branchId || group.branchName, branches);
      return allCustomers.filter((c) => {
        const sameGroup =
          c.groupId === group.id ||
          c.groupName?.trim().toLowerCase() === group.name.trim().toLowerCase();
        if (!sameGroup) return false;

        const cBranchId = (c.branchId || '').trim().toLowerCase();
        const cBranchName = (c.branchName || '').trim().toLowerCase();
        if (groupBranch) {
          return (
            cBranchId === groupBranch.id.toLowerCase() ||
            (groupBranch.code ? cBranchId === groupBranch.code.toLowerCase() : false) ||
            cBranchName === groupBranch.name.toLowerCase() ||
            (groupBranch.id.toLowerCase() === 'br-01' &&
              (cBranchId === 'b1' || cBranchName.includes('anna nagar')))
          );
        }
        return (
          cBranchId === (group.branchId || '').trim().toLowerCase() ||
          cBranchName === (group.branchName || '').trim().toLowerCase()
        );
      });
    },
    [allCustomers, branches]
  );

  // ── 6. CREATE MODAL STATE ──
  const defaultModalBranchId =
    activeBranchId !== 'all'
      ? activeBranchId
      : effectiveBranch?.id || branches[0]?.id || 'BR-01';

  const [modalBranchId, setModalBranchId] = useState<string>(defaultModalBranchId);
  const [focusedModalBranchIndex, setFocusedModalBranchIndex] = useState<number>(0);
  const [groupIdInput, setGroupIdInput] = useState('');
  const [idError, setIdError] = useState('');
  const [groupNameInput, setGroupNameInput] = useState('');
  const [nameError, setNameError] = useState('');
  const [createGroupPhone, setCreateGroupPhone] = useState('');
  const [phoneError, setPhoneError] = useState('');
  const [createEmployeeId, setCreateEmployeeId] = useState('');
  const [createCollectionDay, setCreateCollectionDay] = useState<CollectionWeekday | ''>('');
  const [createFrequency, setCreateFrequency] = useState<LoanCollectionCycle>('Weekly');
  const [createLoanAmount, setCreateLoanAmount] = useState<string>('25000');
  const [createTenorUnits, setCreateTenorUnits] = useState<string>('25');
  const [createManualPayable, setCreateManualPayable] = useState<string | null>(null);

  const createFeeCalc = useMemo(
    () =>
      calculateGroupLoanFees(
        Number(createLoanAmount) || 0,
        Number(createTenorUnits) || 0,
        undefined,
        createFrequency
      ),
    [createLoanAmount, createTenorUnits, createFrequency]
  );

  const createIsManualPayable = createManualPayable !== null;
  const effectiveCreatePayable =
    createIsManualPayable && createManualPayable.trim() !== ''
      ? Math.max(0, Math.round(Number(createManualPayable) || 0))
      : createIsManualPayable
      ? 0
      : createFeeCalc.weeklyEMI;
  const effectiveCreateTotalPayable = createIsManualPayable
    ? effectiveCreatePayable * Math.max(1, createFeeCalc.weeks)
    : createFeeCalc.totalPayable;
  const effectiveCreateTotalInterest = createIsManualPayable
    ? Math.max(0, effectiveCreateTotalPayable - createFeeCalc.principal)
    : createFeeCalc.totalInterest;

  const selectedModalBranch =
    resolveBranchByToken(modalBranchId, branches) || effectiveBranch || branches[0];

  useEffect(() => {
    if (!isCreateModalOpen && defaultModalBranchId && modalBranchId !== defaultModalBranchId) {
      setModalBranchId(defaultModalBranchId);
    }
  }, [isCreateModalOpen, defaultModalBranchId, modalBranchId]);

  const createModalEmployees = useMemo(
    () =>
      getBranchAssignableEmployees(selectedModalBranch?.id || modalBranchId, {
        staffProfiles,
        employeeDocs,
        branches,
        includeAllBranchCROs: false,
        fieldOfficersOnly: true,
      }),
    [selectedModalBranch?.id, modalBranchId, staffProfiles, employeeDocs, branches]
  );

  // Reset selected employee when changing branch in Create modal if not in that branch
  useEffect(() => {
    if (!createEmployeeId) return;
    const stillValid = createModalEmployees.some((e) => e.id === createEmployeeId);
    if (!stillValid) setCreateEmployeeId('');
  }, [createEmployeeId, createModalEmployees]);

  // ── 7. INSIDE-GROUP DETAILS & ASSIGNMENT MODAL STATE ──
  const [detailEmployeeId, setDetailEmployeeId] = useState('');
  const [detailCollectionDay, setDetailCollectionDay] = useState<CollectionWeekday | ''>('');
  const [detailGroupPhone, setDetailGroupPhone] = useState('');
  const [detailFrequency, setDetailFrequency] = useState<LoanCollectionCycle>('Weekly');
  const [detailLoanAmount, setDetailLoanAmount] = useState<string>('');
  const [detailTenorUnits, setDetailTenorUnits] = useState<string>('');
  const [detailManualPayable, setDetailManualPayable] = useState<string | null>(null);
  const assignmentSectionRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!selectedGroupDetails) return;
    setDetailEmployeeId(selectedGroupDetails.assignedEmployeeId || '');
    setDetailCollectionDay(selectedGroupDetails.collectionDay || '');
    setDetailGroupPhone(selectedGroupDetails.groupPhone || '');
    const cycle = selectedGroupDetails.collectionFrequency || 'Weekly';
    setDetailFrequency(cycle);
    setDetailLoanAmount(
      selectedGroupDetails.loanAmount ? String(selectedGroupDetails.loanAmount) : ''
    );
    setDetailTenorUnits(
      selectedGroupDetails.tenorWeeks ? String(selectedGroupDetails.tenorWeeks) : ''
    );
    const autoCalc = calculateGroupLoanFees(
      Number(selectedGroupDetails.loanAmount) || 0,
      Number(selectedGroupDetails.tenorWeeks) || 0,
      undefined,
      cycle
    );
    if (
      selectedGroupDetails.installmentAmount &&
      selectedGroupDetails.installmentAmount !== autoCalc.weeklyEMI
    ) {
      setDetailManualPayable(String(selectedGroupDetails.installmentAmount));
    } else {
      setDetailManualPayable(null);
    }
  }, [selectedGroupDetails]);

  const detailFeeCalc = useMemo(
    () =>
      calculateGroupLoanFees(
        Number(detailLoanAmount) || 0,
        Number(detailTenorUnits) || 0,
        undefined,
        detailFrequency
      ),
    [detailLoanAmount, detailTenorUnits, detailFrequency]
  );

  const detailIsManualPayable = detailManualPayable !== null;
  const effectiveDetailPayable =
    detailIsManualPayable && detailManualPayable.trim() !== ''
      ? Math.max(0, Math.round(Number(detailManualPayable) || 0))
      : detailIsManualPayable
      ? 0
      : detailFeeCalc.weeklyEMI;

  const detailsModalEmployees = useMemo(() => {
    if (!selectedGroupDetails) return [];
    const targetBranch =
      resolveBranchByToken(
        selectedGroupDetails.branchId || selectedGroupDetails.branchName || activeBranchId,
        branches
      ) || effectiveBranch;
    return getBranchAssignableEmployees(
      targetBranch?.id ||
        selectedGroupDetails.branchId ||
        selectedGroupDetails.branchName ||
        activeBranchId,
      {
        staffProfiles,
        employeeDocs,
        branches,
        includeAllBranchCROs: false,
        fieldOfficersOnly: true,
      }
    );
  }, [selectedGroupDetails, activeBranchId, effectiveBranch, staffProfiles, employeeDocs, branches]);

  const hasPreservedAssignedEmployee = useMemo(() => {
    if (!detailEmployeeId) return false;
    return !detailsModalEmployees.some((e) => e.id === detailEmployeeId);
  }, [detailEmployeeId, detailsModalEmployees]);

  const detailAssignmentDirty = useMemo(() => {
    if (!selectedGroupDetails) return false;
    return (
      detailEmployeeId !== (selectedGroupDetails.assignedEmployeeId || '') ||
      detailCollectionDay !== (selectedGroupDetails.collectionDay || '') ||
      detailGroupPhone.trim() !== (selectedGroupDetails.groupPhone || '').trim() ||
      detailFrequency !== (selectedGroupDetails.collectionFrequency || 'Weekly') ||
      (Number(detailLoanAmount) || 0) !== (selectedGroupDetails.loanAmount || 0) ||
      (Number(detailTenorUnits) || 0) !== (selectedGroupDetails.tenorWeeks || 0) ||
      effectiveDetailPayable !== (selectedGroupDetails.installmentAmount || 0)
    );
  }, [
    selectedGroupDetails,
    detailEmployeeId,
    detailCollectionDay,
    detailGroupPhone,
    detailFrequency,
    detailLoanAmount,
    detailTenorUnits,
    effectiveDetailPayable,
  ]);

  // ── 8. DROPDOWN & KEYBOARD HANDLERS ──
  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      if (branchDropdownRef.current && !branchDropdownRef.current.contains(event.target as Node)) {
        setIsBranchDropdownOpen(false);
      }
      if (
        modalBranchDropdownRef.current &&
        !modalBranchDropdownRef.current.contains(event.target as Node)
      ) {
        setIsModalBranchDropdownOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (isModalBranchDropdownOpen) {
          setIsModalBranchDropdownOpen(false);
        } else if (isCreateModalOpen) {
          setIsCreateModalOpen(false);
        } else if (selectedGroupDetails) {
          setSelectedGroupDetails(null);
        }
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isCreateModalOpen, selectedGroupDetails, isModalBranchDropdownOpen]);

  const handleSelectBranch = (branch: DetailedBranch) => {
    useAuthStore.getState().switchActiveBranch(branch.id, branch.name);
    setInternalBranch(branch);
    setIsBranchDropdownOpen(false);
    addToast({
      type: 'info',
      title: 'Branch Switched',
      message: `Viewing collection groups for ${branch.name} (${branch.code || branch.id})`,
    });
  };

  const handleSelectModalBranch = (branch: DetailedBranch) => {
    setModalBranchId(branch.id);
    setIsModalBranchDropdownOpen(false);
    if (!groupIdInput || groupIdInput.startsWith('GRP-')) {
      setGroupIdInput(generateNextGroupId(branch.id));
    }
  };

  const handleModalBranchKeyDown = (e: React.KeyboardEvent) => {
    if (!isModalBranchDropdownOpen) {
      if (e.key === 'ArrowDown' || e.key === 'ArrowUp' || e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        const curIdx = branches.findIndex((b) => b.id === modalBranchId);
        setFocusedModalBranchIndex(curIdx >= 0 ? curIdx : 0);
        setIsModalBranchDropdownOpen(true);
      }
      return;
    }

    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setFocusedModalBranchIndex((prev) => (prev + 1) % branches.length);
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setFocusedModalBranchIndex((prev) => (prev - 1 + branches.length) % branches.length);
    } else if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      const chosen = branches[focusedModalBranchIndex];
      if (chosen) handleSelectModalBranch(chosen);
    } else if (e.key === 'Escape') {
      e.preventDefault();
      setIsModalBranchDropdownOpen(false);
    }
  };

  const handleOpenCreate = useCallback(() => {
    if (isCreditManagerRole) return;
    const startBranch =
      activeBranchId !== 'all'
        ? activeBranchId
        : effectiveBranch?.id || branches[0]?.id || 'BR-01';
    setModalBranchId(startBranch);
    setIsModalBranchDropdownOpen(false);
    setGroupIdInput(generateNextGroupId(startBranch));
    setIdError('');
    setGroupNameInput('');
    setNameError('');
    setCreateGroupPhone('');
    setPhoneError('');
    setCreateEmployeeId('');
    setCreateCollectionDay('');
    setCreateFrequency('Weekly');
    setCreateLoanAmount('25000');
    setCreateTenorUnits('25');
    setCreateManualPayable(null);
    setIsCreateModalOpen(true);
  }, [isCreditManagerRole, activeBranchId, effectiveBranch, branches]);

  // Listen to parent header CTA trigger (0 initial so mounting with trigger >= 1 opens create modal)
  const lastCreateTriggerRef = useRef<number>(0);
  useEffect(() => {
    if (openCreateTrigger > 0 && openCreateTrigger !== lastCreateTriggerRef.current) {
      lastCreateTriggerRef.current = openCreateTrigger;
      handleOpenCreate();
    }
  }, [openCreateTrigger, handleOpenCreate]);

  const handleCreateGroup = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmedId = groupIdInput.trim().toUpperCase();
    const trimmedName = groupNameInput.trim();
    const cleanPhone = createGroupPhone.replace(/\D/g, '').slice(0, 10);
    const parsedAmount = Math.max(0, Number(createLoanAmount) || 0);
    const parsedTenor = Math.max(1, Math.round(Number(createTenorUnits) || getCycleDefaultTenure(createFrequency)));
    let hasError = false;

    if (!trimmedId) {
      setIdError('Group identifier is required.');
      hasError = true;
    } else {
      const allGroups = getBranchCollectionGroups(null);
      const duplicateId = allGroups.find(
        (g) => g.id.toLowerCase() === trimmedId.toLowerCase()
      );
      if (duplicateId) {
        setIdError(`Group ID "${trimmedId}" is already in use.`);
        hasError = true;
      }
    }

    if (!trimmedName) {
      setNameError('Collection group name is required.');
      hasError = true;
    } else {
      const branchGroups = getBranchCollectionGroups(modalBranchId);
      const duplicateName = branchGroups.find(
        (g) => g.name.toLowerCase() === trimmedName.toLowerCase()
      );
      if (duplicateName) {
        setNameError(`A collection group named "${trimmedName}" already exists in this branch.`);
        hasError = true;
      }
    }

    if (cleanPhone && cleanPhone.length < 10) {
      setPhoneError('Enter a valid 10-digit group phone number.');
      hasError = true;
    }

    if (hasError) return;

    try {
      const targetBranch =
        resolveBranchByToken(modalBranchId, branches) || effectiveBranch;
      const targetBranchName = targetBranch?.name || currentBranchName;
      const chosenEmp = createEmployeeId
        ? createModalEmployees.find((emp) => emp.id === createEmployeeId)
        : undefined;
      const feeSummary = calculateGroupLoanFees(parsedAmount, parsedTenor, undefined, createFrequency);
      const finalPayable =
        createManualPayable !== null && createManualPayable.trim() !== ''
          ? Math.max(0, Math.round(Number(createManualPayable) || 0))
          : feeSummary.weeklyEMI;
      const finalTotalPayable =
        createManualPayable !== null && createManualPayable.trim() !== ''
          ? finalPayable * parsedTenor
          : feeSummary.totalPayable;
      const finalTotalInterest =
        createManualPayable !== null && createManualPayable.trim() !== ''
          ? Math.max(0, finalTotalPayable - parsedAmount)
          : feeSummary.totalInterest;

      const newGroup: BranchCollectionGroup = {
        id: trimmedId,
        name: trimmedName,
        ...(cleanPhone ? { groupPhone: cleanPhone } : {}),
        branchId: targetBranch?.id || modalBranchId,
        branchName: targetBranchName,
        ...(chosenEmp
          ? {
              assignedEmployeeId: chosenEmp.id,
              assignedEmployeeName: chosenEmp.name,
              assignedEmployeeRole: formatShortRole(chosenEmp.role),
            }
          : {}),
        ...(createCollectionDay ? { collectionDay: createCollectionDay } : {}),
        collectionFrequency: createFrequency,
        ...(parsedAmount > 0 || finalPayable > 0
          ? {
              ...(parsedAmount > 0 ? { loanAmount: parsedAmount } : {}),
              tenorWeeks: parsedTenor,
              interestRateAnnual: feeSummary.interestRate,
              installmentAmount: finalPayable,
              manualEmiOverride: createIsManualPayable,
              totalInterest: finalTotalInterest,
              totalPayable: finalTotalPayable,
              ...(parsedAmount > 0 ? { netDisbursement: feeSummary.netDisbursement } : {}),
            }
          : {
              tenorWeeks: parsedTenor,
            }),
        updatedAt: new Date().toISOString(),
      };

      addBranchCollectionGroup(newGroup);
      setIsCreateModalOpen(false);

      if (!embedded && modalBranchId !== activeBranchId && !isBranchScoped) {
        setSelectedBranchId(newGroup.branchId);
      } else {
        loadData();
      }

      const cycleText = `${parsedTenor} ${getCycleUnitLabel(createFrequency)} • ₹${finalPayable.toLocaleString('en-IN')} ${getCyclePerInstallmentSuffix(createFrequency)}`;
      if (!chosenEmp || (!createCollectionDay && (createFrequency === 'Weekly' || createFrequency === '15 Days'))) {
        // Post-creation inside-group flow: open created group directly so BM can pick employee & day
        setSelectedGroupDetails(newGroup);
        addToast({
          type: 'success',
          title: 'Group Created — Complete Staff Assignment',
          message: `"${trimmedName}" (${cycleText}) saved and visible to CRO. Assign a worked member & collection day inside.`,
        });
      } else {
        addToast({
          type: 'success',
          title: 'Group Created & Synced to CRO',
          message: `"${trimmedName}" assigned to ${chosenEmp.name} • ${parsedAmount > 0 ? `₹${parsedAmount.toLocaleString('en-IN')} (${cycleText})` : createFrequency}.`,
        });
      }
    } catch (err) {
      console.error('Failed to create collection group:', err);
      addToast({
        type: 'error',
        title: 'Creation Failed',
        message: 'Unable to create collection group. Please try again.',
      });
    }
  };

  const handleSaveGroupAssignment = () => {
    if (!selectedGroupDetails) return;

    const matchedEmp = detailEmployeeId
      ? detailsModalEmployees.find((emp) => emp.id === detailEmployeeId)
      : undefined;
    const cleanPhone = detailGroupPhone.replace(/\D/g, '').slice(0, 10);
    const parsedAmount = Math.max(0, Number(detailLoanAmount) || 0);
    const parsedTenor = Math.max(1, Math.round(Number(detailTenorUnits) || getCycleDefaultTenure(detailFrequency)));
    const feeSummary = calculateGroupLoanFees(parsedAmount, parsedTenor, undefined, detailFrequency);
    const finalPayable =
      detailManualPayable !== null && detailManualPayable.trim() !== ''
        ? Math.max(0, Math.round(Number(detailManualPayable) || 0))
        : feeSummary.weeklyEMI;
    const finalTotalPayable =
      detailManualPayable !== null && detailManualPayable.trim() !== ''
        ? finalPayable * parsedTenor
        : feeSummary.totalPayable;
    const finalTotalInterest =
      detailManualPayable !== null && detailManualPayable.trim() !== ''
        ? Math.max(0, finalTotalPayable - parsedAmount)
        : feeSummary.totalInterest;

    const patch: Partial<BranchCollectionGroup> = {
      assignedEmployeeId: detailEmployeeId || undefined,
      assignedEmployeeName: detailEmployeeId
        ? matchedEmp?.name || selectedGroupDetails.assignedEmployeeName || detailEmployeeId
        : undefined,
      assignedEmployeeRole: detailEmployeeId
        ? matchedEmp
          ? formatShortRole(matchedEmp.role)
          : selectedGroupDetails.assignedEmployeeRole
        : undefined,
      collectionDay: detailCollectionDay || undefined,
      groupPhone: cleanPhone || undefined,
      collectionFrequency: detailFrequency,
      loanAmount: parsedAmount > 0 ? parsedAmount : undefined,
      tenorWeeks: parsedTenor,
      interestRateAnnual: parsedAmount > 0 ? feeSummary.interestRate : undefined,
      installmentAmount: parsedAmount > 0 || finalPayable > 0 ? finalPayable : undefined,
      manualEmiOverride: detailIsManualPayable,
      totalInterest: parsedAmount > 0 || finalPayable > 0 ? finalTotalInterest : undefined,
      totalPayable: parsedAmount > 0 || finalPayable > 0 ? finalTotalPayable : undefined,
      netDisbursement: parsedAmount > 0 ? feeSummary.netDisbursement : undefined,
      updatedAt: new Date().toISOString(),
    };

    const updated = updateBranchCollectionGroup(selectedGroupDetails.id, patch);
    if (!updated) {
      addToast({
        type: 'error',
        title: 'Update Failed',
        message: 'Could not save employee, phone, and group loan terms.',
      });
      return;
    }

    setSelectedGroupDetails(updated);
    loadData();

    const empSummary = updated.assignedEmployeeName
      ? `${updated.assignedEmployeeName}`
      : 'Unassigned';
    const daySummary = updated.collectionDay ? `Every ${updated.collectionDay}` : detailFrequency;

    addToast({
      type: 'success',
      title: 'Group Terms & Staff Saved (Synced to CRO)',
      message: `${updated.name}: Staff set to ${empSummary} • ${daySummary}${parsedAmount > 0 ? ` • ₹${parsedAmount.toLocaleString('en-IN')} / ${parsedTenor} ${getCycleUnitLabel(detailFrequency)}` : ''}.`,
    });
  };

  const assignedCount = useMemo(
    () => groups.filter((g) => Boolean(g.assignedEmployeeId || g.assignedEmployeeName)).length,
    [groups]
  );

  return (
    <div className={embedded ? 'space-y-4 font-sans text-[#0B1F3A]' : 'space-y-6 font-sans antialiased text-[#0B1F3A] pb-12'}>
      {/* ── 1. STANDALONE HEADER (Hidden when embedded inside ApprovalQueuePage) ── */}
      {!embedded && (
        <div className="bg-[#0B1F3A] rounded-2xl p-6 sm:p-7 shadow-[0_4px_20px_rgba(11,31,58,0.12)] border border-[#0B1F3A]/60 flex flex-col md:flex-row md:items-center justify-between gap-5 text-white relative z-30">
          <div className="space-y-1.5">
            <div className="flex flex-wrap items-center gap-2.5">
              <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-white font-display">
                Collection Groups
              </h1>

              {isBranchScoped ? (
                <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-[11px] font-semibold tracking-wide bg-white/10 text-white border border-white/20 shadow-xs">
                  <Building2 size={12} className="text-[#D4AF37] shrink-0" />
                  <span className="truncate max-w-[260px]">
                    {currentBranchName} ({currentBranchDisplayCode})
                  </span>
                </div>
              ) : (
                <div className="relative inline-block" ref={branchDropdownRef}>
                  <button
                    type="button"
                    onClick={() => setIsBranchDropdownOpen((prev) => !prev)}
                    className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-[11px] font-semibold tracking-wide transition-all cursor-pointer shadow-xs select-none ${
                      isBranchDropdownOpen
                        ? 'bg-white/20 text-white border border-[#D4AF37] ring-2 ring-[#D4AF37]/40'
                        : 'bg-white/10 hover:bg-white/15 text-white border border-white/20 hover:border-white/30'
                    }`}
                    aria-haspopup="listbox"
                    aria-expanded={isBranchDropdownOpen}
                    aria-label="Switch Branch"
                  >
                    <Building2 size={12} className="text-[#D4AF37] shrink-0" />
                    <span className="truncate max-w-[190px] sm:max-w-[260px]">
                      {currentBranchName} ({currentBranchDisplayCode})
                    </span>
                    <ChevronDown
                      size={12}
                      className={`text-slate-300 shrink-0 transition-transform duration-200 ${
                        isBranchDropdownOpen ? 'rotate-180 text-[#D4AF37]' : ''
                      }`}
                    />
                  </button>

                  {isBranchDropdownOpen && (
                    <div className="absolute left-0 top-full mt-2 w-72 sm:w-80 bg-[#0B1F3A] border border-[#243E66] shadow-[0_16px_40px_rgba(0,0,0,0.5)] rounded-2xl overflow-hidden py-1.5 z-50 font-sans">
                      <div className="px-4 py-2 border-b border-white/[0.08] text-[10.5px] font-bold text-slate-400 uppercase tracking-wider flex items-center justify-between">
                        <span>Select Branch</span>
                        <span className="text-[#D4AF37] text-[10px] font-semibold">
                          {branches.length} Branches
                        </span>
                      </div>
                      <div className="max-h-[280px] overflow-y-auto no-scrollbar py-1 divide-y divide-white/[0.04]">
                        {branches.map((b) => {
                          const isSelected = b.id === activeBranchId;
                          return (
                            <button
                              key={b.id}
                              type="button"
                              onClick={() => handleSelectBranch(b)}
                              className={`w-full flex items-center justify-between px-4 py-2.5 text-left text-xs transition-all cursor-pointer outline-none ${
                                isSelected
                                  ? 'bg-[#D4AF37]/15 text-[#F5D061] font-bold'
                                  : 'text-white hover:bg-white/[0.08]'
                              }`}
                            >
                              <div className="min-w-0 flex-1 pr-3">
                                <div className="truncate font-bold text-xs">{b.name}</div>
                                <div className="text-[11px] text-slate-400 flex items-center gap-2 mt-0.5">
                                  <span className="font-manrope text-[#D4AF37] font-semibold">
                                    {b.code || b.id}
                                  </span>
                                  <span>•</span>
                                  <span>{b.city}</span>
                                </div>
                              </div>
                              {isSelected && (
                                <Check size={15} className="text-[#D4AF37] shrink-0 ml-2" />
                              )}
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  )}
                </div>
              )}
            </div>
            <p className="text-xs sm:text-sm text-slate-300 font-medium">
              Create collection groups, assign branch employees, and set weekly collection days.
            </p>
          </div>

          {!isCreditManagerRole && (
            <button
              type="button"
              onClick={handleOpenCreate}
              className="inline-flex items-center justify-center gap-2 px-6 py-3 min-h-[44px] rounded-xl bg-[#D4AF37] hover:bg-[#c49f2f] active:bg-[#b08d24] text-[#0B1F3A] font-bold text-xs sm:text-sm shadow-md transition-all duration-200 cursor-pointer shrink-0 w-full sm:w-auto"
              aria-label="Create Collection Group"
            >
              <Plus size={16} className="stroke-[3]" />
              <span>Create Collection Group</span>
            </button>
          )}
        </div>
      )}

      {/* ── 2. TOOLBAR: SEARCH + DAY FILTER + CREATE BUTTON ── */}
      <div className="bg-white rounded-2xl border border-slate-200/90 p-3.5 sm:p-4 shadow-[0_1px_3px_rgba(15,23,42,0.03)] flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5 flex-1">
          <div className="relative flex-1 max-w-md">
            <Search
              size={15}
              className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none"
            />
            <input
              ref={searchInputRef}
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search group name, ID, assigned employee, or day..."
              className="w-full h-[42px] pl-10 pr-4 text-xs bg-slate-50/90 border border-slate-200 rounded-xl focus:outline-none focus:border-[#D4AF37] focus:ring-2 focus:ring-[#D4AF37]/25 focus:bg-white text-[#0B1F3A] placeholder:text-slate-400 transition-colors"
              aria-label="Search collection group"
            />
          </div>

          <div className="flex items-center gap-2">
            <div className="relative">
              <Calendar
                size={13}
                className="absolute left-3 top-1/2 -translate-y-1/2 text-[#9A7209] pointer-events-none"
              />
              <select
                value={dayFilter}
                onChange={(e) => setDayFilter(e.target.value)}
                aria-label="Filter by collection day"
                className="h-[42px] pl-8 pr-7 text-xs font-semibold bg-slate-50/90 border border-slate-200 rounded-xl text-[#0B1F3A] focus:outline-none focus:border-[#D4AF37] focus:bg-white cursor-pointer"
              >
                <option value="all">All Collection Days</option>
                {COLLECTION_WEEKDAYS.map((day) => (
                  <option key={day} value={day}>
                    {day}
                  </option>
                ))}
                <option value="unset">Day Not Set</option>
              </select>
            </div>

            {(searchQuery || dayFilter !== 'all') && (
              <button
                type="button"
                onClick={() => {
                  setSearchQuery('');
                  setDayFilter('all');
                }}
                className="h-[42px] w-[42px] rounded-xl border border-slate-200 hover:bg-slate-100 text-slate-500 flex items-center justify-center cursor-pointer shrink-0"
                title="Reset Filters"
                aria-label="Reset Filters"
              >
                <RotateCcw size={14} />
              </button>
            )}
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between sm:justify-end gap-2.5">
          <div className="flex items-center gap-2 text-[11px] font-medium text-slate-500 bg-slate-50 border border-slate-200/80 px-3 py-2 rounded-xl font-manrope tabular-nums">
            <span>
              <strong className="text-[#0B1F3A]">{groups.length}</strong> Groups
            </span>
            <span className="text-slate-300">•</span>
            <span>
              <strong className="text-emerald-700">{assignedCount}</strong> Staff Assigned
            </span>
          </div>

          {!isCreditManagerRole && (
            <button
              type="button"
              onClick={handleOpenCreate}
              className="inline-flex items-center justify-center gap-1.5 px-4 h-[42px] rounded-xl bg-[#D4AF37] hover:bg-[#c49f2f] active:bg-[#b08d24] text-[#0B1F3A] font-bold text-xs shadow-xs transition-all cursor-pointer shrink-0"
            >
              <Plus size={15} className="stroke-[2.5]" />
              <span>Create Collection Group</span>
            </button>
          )}
        </div>
      </div>

      {/* ── 3. GROUP DIRECTORY GRID ── */}
      {isLoading ? (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {[1, 2, 3].map((n) => (
            <div
              key={n}
              className="bg-white rounded-2xl border border-slate-200 p-5 space-y-4 animate-pulse"
            >
              <div className="flex justify-between items-center">
                <div className="h-4 bg-slate-200 rounded w-16" />
                <div className="h-4 bg-slate-200 rounded w-28" />
              </div>
              <div className="h-6 bg-slate-200 rounded w-3/4" />
              <div className="h-14 bg-slate-100 rounded-xl" />
              <div className="h-9 bg-slate-100 rounded-xl" />
            </div>
          ))}
        </div>
      ) : filteredGroups.length === 0 ? (
        <div className="bg-white rounded-2xl border border-slate-200/90 p-10 text-center shadow-xs">
          <div className="w-12 h-12 bg-slate-100 rounded-2xl flex items-center justify-center mx-auto mb-3 text-slate-400">
            <Users size={24} />
          </div>
          <h3 className="text-sm sm:text-base font-bold font-display text-[#0B1F3A] mb-1">
            {searchQuery || dayFilter !== 'all'
              ? 'No collection groups match your filters'
              : 'No collection groups found'}
          </h3>
          <p className="text-xs text-slate-500 max-w-md mx-auto mb-5">
            {searchQuery || dayFilter !== 'all'
              ? 'Try clearing your search or day filter to view all branch groups.'
              : 'Create a collection group for this branch, then assign an enrolled employee and weekly collection day.'}
          </p>
          {searchQuery || dayFilter !== 'all' ? (
            <button
              type="button"
              onClick={() => {
                setSearchQuery('');
                setDayFilter('all');
              }}
              className="px-4 py-2 rounded-xl text-xs font-bold text-[#0B1F3A] bg-slate-100 hover:bg-slate-200 transition-colors cursor-pointer"
            >
              Reset Filters
            </button>
          ) : !isCreditManagerRole ? (
            <button
              type="button"
              onClick={handleOpenCreate}
              className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-[#D4AF37] hover:bg-[#c49f2f] text-[#0B1F3A] font-bold text-xs transition-colors cursor-pointer"
            >
              <Plus size={14} className="stroke-[2.5]" />
              <span>Create Collection Group</span>
            </button>
          ) : null}
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4 items-stretch">
          {filteredGroups.map((group) => {
            const assignedCustomers = getAssignedCustomers(group);
            const customerCount = assignedCustomers.length;
            const hasEmployee = Boolean(group.assignedEmployeeName || group.assignedEmployeeId);

            return (
              <div
                key={group.id}
                onClick={() => setSelectedGroupDetails(group)}
                className="bg-white rounded-2xl border border-slate-200/90 hover:border-[#D4AF37]/60 shadow-[0_2px_8px_rgba(15,23,42,0.04)] hover:shadow-md transition-all duration-200 flex flex-col justify-between overflow-hidden cursor-pointer group p-5 relative"
              >
                <div className="space-y-3.5">
                  {/* Top Row */}
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2 min-w-0">
                      <div className="w-8 h-8 rounded-xl bg-slate-100 border border-slate-200/80 text-[#0B1F3A] flex items-center justify-center group-hover:bg-[#0B1F3A] group-hover:text-[#D4AF37] transition-colors shrink-0">
                        <Users size={15} />
                      </div>
                      <span className="px-2.5 py-0.5 rounded-lg bg-slate-100 text-[#0B1F3A] text-[11px] font-bold font-manrope tabular-nums tracking-wide border border-slate-200/70 truncate">
                        {group.id}
                      </span>
                    </div>

                    <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-slate-50 border border-slate-200/80 text-[10.5px] font-medium text-slate-600 truncate max-w-[52%]">
                      <Building2 size={11} className="text-[#D4AF37] shrink-0" />
                      <span className="truncate">{group.branchName || currentBranchName}</span>
                    </span>
                  </div>

                  {/* Group Title & Member Status */}
                  <div>
                    <h3 className="text-[15.5px] font-bold font-display text-[#0B1F3A] group-hover:text-[#1E3A8A] transition-colors leading-snug tracking-tight line-clamp-1">
                      {group.name}
                    </h3>
                    <div className="flex flex-wrap items-center gap-1.5 mt-1.5">
                      <span
                        className={`inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full text-[10.5px] font-semibold ${
                          customerCount > 0
                            ? 'bg-emerald-50 text-emerald-700 border border-emerald-200/80'
                            : 'bg-slate-100 text-slate-500 border border-slate-200/70'
                        }`}
                      >
                        <span
                          className={`w-1.5 h-1.5 rounded-full ${
                            customerCount > 0 ? 'bg-emerald-500' : 'bg-slate-400'
                          }`}
                        />
                        <span className="font-manrope tabular-nums">
                          {customerCount > 0
                            ? `${customerCount} Customer${customerCount === 1 ? '' : 's'}`
                            : 'No Members Yet'}
                        </span>
                      </span>
                      {group.groupPhone && (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-slate-100 text-[#0B1F3A] border border-slate-200/80 text-[10.5px] font-bold font-manrope tabular-nums">
                          <Phone size={10} className="text-[#D4AF37]" />
                          <span>{group.groupPhone}</span>
                        </span>
                      )}
                    </div>
                  </div>

                  {/* Assigned Employee & Schedule Strip */}
                  <div className="grid grid-cols-2 gap-2 pt-0.5">
                    <div
                      className={`rounded-xl p-2.5 border ${
                        hasEmployee
                          ? 'bg-emerald-50/50 border-emerald-200/70'
                          : 'bg-amber-50/70 border-amber-200/80'
                      }`}
                    >
                      <span className="text-[9.5px] font-bold uppercase tracking-wider text-slate-400 flex items-center gap-1">
                        <UserCheck
                          size={10}
                          className={hasEmployee ? 'text-emerald-600' : 'text-amber-600'}
                        />
                        <span>Worked Staff</span>
                      </span>
                      <span
                        className={`text-xs font-bold block truncate mt-0.5 ${
                          hasEmployee ? 'text-[#0B1F3A]' : 'text-amber-800'
                        }`}
                        title={group.assignedEmployeeName || 'Unassigned'}
                      >
                        {group.assignedEmployeeName || 'Unassigned'}
                      </span>
                      {group.assignedEmployeeRole && (
                        <span className="text-[10px] text-slate-500 font-medium block truncate">
                          {group.assignedEmployeeRole}
                        </span>
                      )}
                    </div>

                    <div
                      className={`rounded-xl p-2.5 border ${
                        group.collectionDay || group.collectionFrequency
                          ? 'bg-blue-50/50 border-blue-200/70'
                          : 'bg-slate-50 border-slate-200/80'
                      }`}
                    >
                      <span className="text-[9.5px] font-bold uppercase tracking-wider text-slate-400 flex items-center gap-1">
                        <Calendar
                          size={10}
                          className={group.collectionDay || group.collectionFrequency ? 'text-blue-600' : 'text-slate-400'}
                        />
                        <span>{group.collectionFrequency || 'Weekly'} Cycle</span>
                      </span>
                      <span
                        className={`text-xs font-bold block truncate mt-0.5 ${
                          group.collectionDay ? 'text-[#0B1F3A]' : 'text-slate-600'
                        }`}
                      >
                        {group.collectionDay
                          ? `Every ${group.collectionDay}`
                          : group.collectionFrequency || 'Day Not Set'}
                      </span>
                      <span className="text-[10px] text-slate-500 font-medium block truncate font-manrope tabular-nums">
                        {group.tenorWeeks
                          ? `${group.tenorWeeks} ${getCycleUnitLabel(group.collectionFrequency || 'Weekly')}`
                          : 'Weekly Schedule'}
                      </span>
                    </div>
                  </div>

                  {/* Group Loan Amount & Installment Terms Ribbon */}
                  {(group.loanAmount || group.installmentAmount) && (
                    <div className="rounded-xl bg-[#FAF8F3] border border-[#E6D5A7] px-3 py-2 flex items-center justify-between gap-2 text-xs">
                      <div>
                        <span className="text-[9px] font-bold uppercase tracking-wider text-slate-400 block">
                          Loan Amount
                        </span>
                        <span className="font-manrope font-extrabold text-[#0B1F3A] tabular-nums">
                          ₹{(group.loanAmount || 0).toLocaleString('en-IN')}
                        </span>
                      </div>
                      <div className="text-right">
                        <span className="text-[9px] font-bold uppercase tracking-wider text-slate-400 block">
                          Per {getCycleUnitLabel(group.collectionFrequency || 'Weekly').replace(/s$/, '')} Payable
                        </span>
                        <span className="font-manrope font-extrabold text-emerald-700 tabular-nums">
                          ₹{(group.installmentAmount || 0).toLocaleString('en-IN')}{' '}
                          {getCyclePerInstallmentSuffix(group.collectionFrequency || 'Weekly')}
                        </span>
                      </div>
                    </div>
                  )}
                </div>

                {/* Bottom Card Action */}
                <div className="mt-4 pt-3 border-t border-slate-100">
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      setSelectedGroupDetails(group);
                    }}
                    className="w-full h-[38px] px-3.5 rounded-xl bg-slate-50 group-hover:bg-[#0B1F3A] border border-slate-200/80 group-hover:border-[#0B1F3A] text-[#0B1F3A] group-hover:text-white font-bold text-xs flex items-center justify-between transition-all duration-200 cursor-pointer"
                    aria-label={`Assign staff and view details for ${group.name}`}
                  >
                    <span>Assign Staff, Day & View Details</span>
                    <ArrowRight
                      size={13}
                      className="text-slate-400 group-hover:text-[#D4AF37] group-hover:translate-x-0.5 transition-all shrink-0"
                    />
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* ── 4. CREATE COLLECTION GROUP MODAL ── */}
      <AnimatePresence>
        {isCreateModalOpen && (
          <div
            onClick={(e) => {
              if (e.target === e.currentTarget) setIsCreateModalOpen(false);
            }}
            className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-[#0B1F3A]/60 backdrop-blur-xs cursor-pointer"
          >
            <motion.div
              onClick={(e) => e.stopPropagation()}
              initial={{ scale: 0.96, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              exit={{ scale: 0.96, opacity: 0 }}
              className="bg-white rounded-2xl border border-slate-200 w-[min(95vw,660px)] max-h-[90dvh] overflow-hidden shadow-2xl relative font-sans flex flex-col !m-0 cursor-default"
            >
              {/* Modal Header */}
              <div className="bg-[#0B1F3A] px-5 sm:px-6 py-4 flex items-center justify-between text-white border-b border-white/10 shrink-0">
                <div>
                  <h3 className="text-sm font-bold uppercase tracking-wider !text-white text-white font-display">
                    Create Collection Group
                  </h3>
                  <p className="text-[11px] text-slate-300 mt-0.5">
                    Set group name, phone, worked staff, cycle &amp; loan installment plan
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setIsCreateModalOpen(false)}
                  className="w-8 h-8 rounded-lg flex items-center justify-center text-slate-300 hover:text-white hover:bg-white/10 transition-colors cursor-pointer"
                  aria-label="Close modal"
                >
                  <X size={16} />
                </button>
              </div>

              {/* Modal Form */}
              <form
                onSubmit={handleCreateGroup}
                className="p-5 sm:p-6 space-y-4 overflow-y-auto custom-scrollbar flex-1"
              >
                {/* 1. Branch Context */}
                <div>
                  <label className="block text-[11px] font-bold text-slate-700 uppercase tracking-wider mb-1.5">
                    Authorized Branch Context
                  </label>
                  {isBranchScoped ? (
                    <div className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 bg-slate-50 text-xs font-semibold text-[#0B1F3A] flex items-center gap-2">
                      <Building2 size={14} className="text-[#D4AF37] shrink-0" />
                      <span className="truncate">
                        {selectedModalBranch?.name} (
                        {selectedModalBranch?.code || selectedModalBranch?.id})
                      </span>
                    </div>
                  ) : (
                    <div className="relative" ref={modalBranchDropdownRef}>
                      <button
                        type="button"
                        onClick={() => setIsModalBranchDropdownOpen((prev) => !prev)}
                        onKeyDown={handleModalBranchKeyDown}
                        className={`w-full px-3.5 py-2.5 rounded-xl border text-xs font-semibold text-[#0B1F3A] flex items-center justify-between gap-2 transition-all cursor-pointer outline-none ${
                          isModalBranchDropdownOpen
                            ? 'bg-white border-blue-600 ring-2 ring-blue-500/20'
                            : 'bg-slate-50 hover:bg-slate-100/80 border-slate-200'
                        }`}
                        aria-haspopup="listbox"
                        aria-expanded={isModalBranchDropdownOpen}
                        aria-label="Select Branch"
                      >
                        <div className="flex items-center gap-2 truncate">
                          <Building2 size={14} className="text-[#D4AF37] shrink-0" />
                          <span className="truncate">
                            {selectedModalBranch?.name} (
                            {selectedModalBranch?.code || selectedModalBranch?.id})
                          </span>
                        </div>
                        <ChevronDown
                          size={14}
                          className={`text-slate-400 shrink-0 transition-transform duration-200 ${
                            isModalBranchDropdownOpen ? 'rotate-180 text-blue-600' : ''
                          }`}
                        />
                      </button>

                      {isModalBranchDropdownOpen && (
                        <div
                          role="listbox"
                          className="absolute left-0 right-0 top-full mt-1.5 bg-[#0B1F3A] border border-[#243E66] shadow-[0_16px_40px_rgba(0,0,0,0.55)] rounded-2xl overflow-hidden py-1.5 z-50 font-sans"
                        >
                          <div className="px-3.5 py-2 border-b border-white/[0.08] text-[10.5px] font-bold text-slate-400 uppercase tracking-wider flex items-center justify-between">
                            <span>Select Branch</span>
                            <span className="text-[#D4AF37] text-[10px] font-semibold">
                              {branches.length} Branches
                            </span>
                          </div>
                          <div className="max-h-[220px] overflow-y-auto no-scrollbar py-1 divide-y divide-white/[0.04]">
                            {branches.map((b, idx) => {
                              const isSelected = b.id === modalBranchId;
                              const isFocused = idx === focusedModalBranchIndex;
                              return (
                                <button
                                  key={b.id}
                                  type="button"
                                  role="option"
                                  aria-selected={isSelected}
                                  onMouseEnter={() => setFocusedModalBranchIndex(idx)}
                                  onClick={() => handleSelectModalBranch(b)}
                                  className={`w-full flex items-center justify-between px-3.5 py-2.5 text-left text-xs transition-all cursor-pointer outline-none ${
                                    isFocused
                                      ? 'bg-white/[0.15] ring-1 ring-inset ring-[#D4AF37]'
                                      : isSelected
                                      ? 'bg-[#D4AF37]/15'
                                      : 'hover:bg-white/[0.08]'
                                  } ${isSelected ? 'text-[#F5D061] font-bold' : 'text-white'}`}
                                >
                                  <div className="min-w-0 flex-1 pr-2">
                                    <div className="truncate font-bold text-xs">{b.name}</div>
                                    <div className="text-[11px] text-slate-400 flex items-center gap-1.5 mt-0.5">
                                      <span className="font-manrope text-[#D4AF37] font-semibold">
                                        {b.code || b.id}
                                      </span>
                                      <span>•</span>
                                      <span>{b.city}</span>
                                    </div>
                                  </div>
                                  {isSelected && (
                                    <Check size={14} className="text-[#D4AF37] shrink-0 ml-1" />
                                  )}
                                </button>
                              );
                            })}
                          </div>
                        </div>
                      )}
                    </div>
                  )}
                </div>

                {/* 2. Group Identifier, Name & Group Contact Phone */}
                <div className="grid grid-cols-1 sm:grid-cols-6 gap-3">
                  <div className="sm:col-span-2">
                    <label className="block text-[11px] font-bold text-slate-700 uppercase tracking-wider mb-1.5">
                      Group ID <span className="text-rose-500">*</span>
                    </label>
                    <input
                      type="text"
                      required
                      value={groupIdInput}
                      onChange={(e) => {
                        setGroupIdInput(e.target.value);
                        if (idError) setIdError('');
                      }}
                      placeholder="e.g. GRP-001"
                      className={`w-full px-3.5 py-2.5 rounded-xl bg-white border ${
                        idError ? 'border-rose-400 ring-2 ring-rose-100' : 'border-slate-200'
                      } text-xs font-manrope tabular-nums font-bold text-[#0B1F3A] placeholder:text-slate-400 focus:outline-none focus:border-[#D4AF37] focus:ring-2 focus:ring-[#D4AF37]/20 transition-all`}
                    />
                    {idError && (
                      <p className="text-[10.5px] font-medium text-rose-500 mt-1 flex items-center gap-1">
                        <AlertCircle size={11} />
                        <span>{idError}</span>
                      </p>
                    )}
                  </div>

                  <div className="sm:col-span-2">
                    <label className="block text-[11px] font-bold text-slate-700 uppercase tracking-wider mb-1.5">
                      Collection Group Name <span className="text-rose-500">*</span>
                    </label>
                    <input
                      type="text"
                      required
                      value={groupNameInput}
                      onChange={(e) => {
                        setGroupNameInput(e.target.value);
                        if (nameError) setNameError('');
                      }}
                      placeholder="e.g. Malar Magalir Sangam"
                      className={`w-full px-3.5 py-2.5 rounded-xl bg-white border ${
                        nameError ? 'border-rose-400 ring-2 ring-rose-100' : 'border-slate-200'
                      } text-xs font-semibold text-[#0B1F3A] placeholder:text-slate-400 focus:outline-none focus:border-[#D4AF37] focus:ring-2 focus:ring-[#D4AF37]/20 transition-all`}
                    />
                    {nameError && (
                      <p className="text-[10.5px] font-medium text-rose-500 mt-1 flex items-center gap-1">
                        <AlertCircle size={11} />
                        <span>{nameError}</span>
                      </p>
                    )}
                  </div>

                  <div className="sm:col-span-2">
                    <label
                      htmlFor="create-group-phone"
                      className="block text-[11px] font-bold text-slate-700 uppercase tracking-wider mb-1.5"
                    >
                      Group Phone Number
                    </label>
                    <div className="relative">
                      <Phone
                        size={13}
                        className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none"
                      />
                      <input
                        id="create-group-phone"
                        type="tel"
                        maxLength={10}
                        value={createGroupPhone}
                        onChange={(e) => {
                          setCreateGroupPhone(e.target.value.replace(/\D/g, '').slice(0, 10));
                          if (phoneError) setPhoneError('');
                        }}
                        placeholder="10-digit group mobile"
                        className={`w-full pl-8 pr-3 py-2.5 rounded-xl bg-white border ${
                          phoneError ? 'border-rose-400 ring-2 ring-rose-100' : 'border-slate-200'
                        } text-xs font-manrope tabular-nums font-bold text-[#0B1F3A] placeholder:text-slate-400 focus:outline-none focus:border-[#D4AF37] focus:ring-2 focus:ring-[#D4AF37]/20 transition-all`}
                      />
                    </div>
                    {phoneError && (
                      <p className="text-[10.5px] font-medium text-rose-500 mt-1 flex items-center gap-1">
                        <AlertCircle size={11} />
                        <span>{phoneError}</span>
                      </p>
                    )}
                  </div>
                </div>

                {/* 3. Branch Field Officer Assignment (Selected Branch CROs Only) */}
                <div className="pt-1 border-t border-slate-100">
                  <div className="flex items-center justify-between mb-1.5">
                    <label
                      htmlFor="create-group-employee"
                      className="block text-[11px] font-bold text-slate-700 uppercase tracking-wider"
                    >
                      Assign Group — Field Officer (CRO)
                    </label>
                    <span className="text-[10.5px] font-semibold text-emerald-700 bg-emerald-50 border border-emerald-200/80 px-2 py-0.5 rounded-md font-manrope tabular-nums">
                      {createModalEmployees.length} Branch Field {createModalEmployees.length === 1 ? 'Officer' : 'Officers'}
                    </span>
                  </div>
                  <select
                    id="create-group-employee"
                    value={createEmployeeId}
                    onChange={(e) => setCreateEmployeeId(e.target.value)}
                    className="w-full h-[42px] px-3.5 rounded-xl bg-white border border-slate-200 text-xs font-semibold text-[#0B1F3A] focus:outline-none focus:border-[#D4AF37] focus:ring-2 focus:ring-[#D4AF37]/20 cursor-pointer"
                  >
                    <option value="">
                      Assign later (opens group assignment right after creation)
                    </option>
                    {createModalEmployees.map((emp) => (
                      <option key={emp.id} value={emp.id}>
                        {emp.name} — {formatShortRole(emp.role)} ({emp.id})
                        {emp.branchName ? ` • ${emp.branchName}` : ''}
                      </option>
                    ))}
                  </select>
                  {createModalEmployees.length === 0 && (
                    <p className="text-[10.5px] text-amber-700 mt-1 flex items-center gap-1">
                      <AlertCircle size={11} className="shrink-0" />
                      <span>
                        No active Field Officers (CROs) are currently assigned under{' '}
                        {selectedModalBranch?.name || modalBranchId}. You can create the group now
                        and assign a Field Officer once enrolled.
                      </span>
                    </p>
                  )}
                </div>

                {/* 4. Collection Frequency (Daily / Weekly / 15 Days / Monthly) & Collection Day */}
                <div className="pt-1 border-t border-slate-100 space-y-3">
                  <div>
                    <label className="block text-[11px] font-bold text-slate-700 uppercase tracking-wider mb-1.5">
                      Collection Frequency (Unified Loan Rule)
                    </label>
                    <div className="grid grid-cols-4 gap-2">
                      {LOAN_COLLECTION_CYCLES.map((cycle) => {
                        const isSelected = createFrequency === cycle;
                        return (
                          <button
                            key={cycle}
                            type="button"
                            onClick={() => {
                              setCreateFrequency(cycle);
                              setCreateTenorUnits(String(getCycleDefaultTenure(cycle)));
                              setCreateManualPayable(null);
                            }}
                            className={`py-2 px-2 rounded-xl border text-xs font-bold transition-all cursor-pointer ${
                              isSelected
                                ? 'bg-[#0B1F3A] text-white border-[#0B1F3A] shadow-xs ring-2 ring-[#D4AF37]/30'
                                : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
                            }`}
                          >
                            {cycle}
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  {(createFrequency === 'Weekly' || createFrequency === '15 Days') && (
                    <div>
                      <label className="block text-[11px] font-bold text-slate-700 uppercase tracking-wider mb-1.5">
                        Collection Day (Day Only)
                      </label>
                      <WeekdaySelector
                        value={createCollectionDay}
                        onChange={setCreateCollectionDay}
                        idPrefix="create"
                      />
                    </div>
                  )}
                </div>

                {/* 5. Group Loan Amount (Manual Type + Quick Select), Weeks/Installments & Live Payable Summary */}
                <div className="rounded-2xl bg-[#FAF8F3] border border-[#E6D5A7] p-4 space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-[#0B1F3A]">
                      <Calculator size={14} className="text-[#9A7209]" />
                      <span>Group Loan Amount &amp; {getCycleUnitLabel(createFrequency)} Plan</span>
                    </div>
                    <span className="text-[10px] font-bold text-[#7A5A0B] bg-white border border-[#E6D5A7] px-2 py-0.5 rounded-full">
                      Rate: {createFeeCalc.interestRate}% p.a. ({createFrequency})
                    </span>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label
                        htmlFor="create-group-loan-amount"
                        className="block text-[10.5px] font-bold text-slate-700 uppercase tracking-wider mb-1"
                      >
                        Loan Amount (Manual Entry ₹)
                      </label>
                      <div className="relative">
                        <IndianRupee
                          size={13}
                          className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-500 pointer-events-none"
                        />
                        <input
                          id="create-group-loan-amount"
                          type="number"
                          min={0}
                          step={500}
                          value={createLoanAmount}
                          onChange={(e) => {
                            setCreateLoanAmount(e.target.value);
                            setCreateManualPayable(null);
                          }}
                          placeholder="Type amount e.g. 25000"
                          className="w-full pl-8 pr-3 py-2 rounded-xl bg-white border border-slate-200 text-xs font-manrope tabular-nums font-extrabold text-[#0B1F3A] focus:outline-none focus:border-[#D4AF37] focus:ring-2 focus:ring-[#D4AF37]/20"
                        />
                      </div>
                      <div className="flex flex-wrap gap-1 mt-1.5">
                        {[10000, 15000, 20000, 25000, 30000, 50000].map((amt) => (
                          <button
                            key={amt}
                            type="button"
                            onClick={() => {
                              setCreateLoanAmount(String(amt));
                              setCreateManualPayable(null);
                            }}
                            className={`px-2 py-0.5 rounded-md text-[10px] font-bold cursor-pointer transition-colors ${
                              Number(createLoanAmount) === amt
                                ? 'bg-[#0B1F3A] text-white'
                                : 'bg-white text-slate-600 border border-slate-200 hover:bg-slate-100'
                            }`}
                          >
                            ₹{amt >= 1000 ? `${amt / 1000}k` : amt}
                          </button>
                        ))}
                      </div>
                    </div>

                    <div>
                      <label
                        htmlFor="create-group-tenor"
                        className="block text-[10.5px] font-bold text-slate-700 uppercase tracking-wider mb-1"
                      >
                        Tenure ({getCycleUnitLabel(createFrequency)})
                      </label>
                      <input
                        id="create-group-tenor"
                        type="number"
                        min={1}
                        value={createTenorUnits}
                        onChange={(e) => {
                          setCreateTenorUnits(e.target.value);
                          setCreateManualPayable(null);
                        }}
                        placeholder="e.g. 25"
                        className="w-full px-3.5 py-2 rounded-xl bg-white border border-slate-200 text-xs font-manrope tabular-nums font-extrabold text-[#0B1F3A] focus:outline-none focus:border-[#D4AF37] focus:ring-2 focus:ring-[#D4AF37]/20"
                      />
                      <div className="flex flex-wrap gap-1 mt-1.5">
                        {(createFrequency === 'Daily'
                          ? [60, 100, 150, 200]
                          : createFrequency === 'Weekly'
                          ? [15, 20, 25, 30, 50]
                          : [6, 12, 18, 24]
                        ).map((preset) => (
                          <button
                            key={preset}
                            type="button"
                            onClick={() => {
                              setCreateTenorUnits(String(preset));
                              setCreateManualPayable(null);
                            }}
                            className={`px-2 py-0.5 rounded-md text-[10px] font-bold cursor-pointer transition-colors ${
                              Number(createTenorUnits) === preset
                                ? 'bg-[#0B1F3A] text-white'
                                : 'bg-white text-slate-600 border border-slate-200 hover:bg-slate-100'
                            }`}
                          >
                            {preset} {createFrequency === 'Daily' ? 'D' : createFrequency === 'Weekly' ? 'W' : createFrequency === '15 Days' ? 'C' : 'M'}
                          </button>
                        ))}
                      </div>
                    </div>
                  </div>

                  {/* Clear Live Payable Preview + Manual Payable Entry */}
                  <div className="rounded-xl bg-[#0B1F3A] text-white p-3.5 grid grid-cols-1 sm:grid-cols-3 gap-3 sm:gap-2 text-center shadow-xs items-center">
                    <div className="sm:border-r sm:border-white/10 sm:pr-2">
                      <span className="text-[9.5px] font-semibold uppercase tracking-wider text-slate-300 block">
                        Loan Amount
                      </span>
                      <span className="text-sm font-black font-manrope tabular-nums text-white mt-0.5 block">
                        ₹{createFeeCalc.principal.toLocaleString('en-IN')}
                      </span>
                    </div>
                    <div className="sm:border-r sm:border-white/10 sm:px-2">
                      <span className="text-[9.5px] font-semibold uppercase tracking-wider text-slate-300 block">
                        Total {getCycleUnitLabel(createFrequency)}
                      </span>
                      <span className="text-sm font-black font-manrope tabular-nums text-[#F5D061] mt-0.5 block">
                        {createFeeCalc.weeks} {getCycleUnitLabel(createFrequency)}
                      </span>
                    </div>
                    <div className="sm:pl-2">
                      <div className="flex items-center justify-center gap-1.5 mb-1">
                        <label
                          htmlFor="create-group-payable-manual"
                          className="text-[9.5px] font-semibold uppercase tracking-wider text-emerald-300 cursor-pointer"
                        >
                          Payable {getCyclePerInstallmentSuffix(createFrequency)}
                        </label>
                        {createIsManualPayable && (
                          <button
                            type="button"
                            onClick={() => setCreateManualPayable(null)}
                            className="text-[9px] font-bold px-1.5 py-0.5 rounded bg-white/15 hover:bg-white/25 text-[#F5D061] cursor-pointer transition-colors"
                            title="Reset to auto-calculated EMI"
                          >
                            Auto
                          </button>
                        )}
                      </div>
                      <div className="relative max-w-[140px] mx-auto">
                        <span className="absolute left-2.5 top-1/2 -translate-y-1/2 text-xs font-black text-emerald-300 pointer-events-none">
                          ₹
                        </span>
                        <input
                          id="create-group-payable-manual"
                          type="number"
                          min={0}
                          value={
                            createIsManualPayable
                              ? createManualPayable ?? ''
                              : String(createFeeCalc.weeklyEMI)
                          }
                          onChange={(e) => setCreateManualPayable(e.target.value)}
                          onBlur={() => {
                            if (createManualPayable !== null && createManualPayable.trim() === '') {
                              setCreateManualPayable(null);
                            }
                          }}
                          aria-label={`Manual Payable ${getCyclePerInstallmentSuffix(createFrequency)}`}
                          placeholder={String(createFeeCalc.weeklyEMI)}
                          className="w-full h-8 pl-6 pr-2 rounded-lg bg-white/10 hover:bg-white/15 focus:bg-white text-center text-sm font-black font-manrope tabular-nums text-emerald-300 focus:text-[#0B1F3A] border border-emerald-400/40 focus:border-[#D4AF37] focus:outline-none transition-colors"
                        />
                      </div>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center justify-between text-[10.5px] text-slate-600 font-medium px-0.5 gap-2">
                    <span>
                      Interest: <strong>₹{effectiveCreateTotalInterest.toLocaleString('en-IN')}</strong> • Total Repayable:{' '}
                      <strong>₹{effectiveCreateTotalPayable.toLocaleString('en-IN')}</strong>
                      {createIsManualPayable && (
                        <span className="ml-1.5 text-[10px] font-bold text-amber-700 bg-amber-50 border border-amber-200 px-1.5 py-0.5 rounded">
                          Manual Payable
                        </span>
                      )}
                    </span>
                    <span>
                      Net Disbursal: <strong className="text-emerald-700">₹{createFeeCalc.netDisbursement.toLocaleString('en-IN')}</strong>
                    </span>
                  </div>
                </div>

                {/* Buttons */}
                <div className="flex items-center gap-3 pt-2 border-t border-slate-100">
                  <button
                    type="submit"
                    className="flex-1 h-[44px] rounded-xl bg-[#D4AF37] hover:bg-[#c49f2f] active:bg-[#b08d24] text-[#0B1F3A] font-bold text-xs sm:text-sm shadow-sm transition-all cursor-pointer"
                  >
                    Create Collection Group
                  </button>
                  <button
                    type="button"
                    onClick={() => setIsCreateModalOpen(false)}
                    className="px-5 h-[44px] rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold text-xs sm:text-sm transition-all cursor-pointer"
                  >
                    Cancel
                  </button>
                </div>
              </form>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* ── 5. INSIDE-GROUP ASSIGNMENT & CUSTOMER DETAILS MODAL ── */}
      <AnimatePresence>
        {selectedGroupDetails && (
          <div
            onClick={(e) => {
              if (e.target === e.currentTarget) setSelectedGroupDetails(null);
            }}
            className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-[#0B1F3A]/60 backdrop-blur-xs cursor-pointer"
          >
            <motion.div
              onClick={(e) => e.stopPropagation()}
              initial={{ scale: 0.96, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              exit={{ scale: 0.96, opacity: 0 }}
              className="bg-white rounded-2xl border border-slate-200 w-[min(95vw,700px)] max-h-[88vh] overflow-hidden shadow-2xl relative font-sans flex flex-col !m-0 cursor-default"
            >
              {/* Header */}
              <div className="bg-[#0B1F3A] px-5 sm:px-6 py-4 flex items-center justify-between text-white border-b border-white/10 shrink-0">
                <div className="min-w-0 pr-3">
                  <h3 className="text-sm sm:text-base font-bold !text-white text-white font-display truncate">
                    {selectedGroupDetails.name}
                  </h3>
                  <p className="text-[11px] text-slate-300 font-manrope tabular-nums mt-0.5 truncate">
                    {selectedGroupDetails.id} •{' '}
                    {selectedGroupDetails.branchName || currentBranchName}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setSelectedGroupDetails(null)}
                  className="w-8 h-8 rounded-lg flex items-center justify-center text-slate-300 hover:text-white hover:bg-white/10 transition-colors cursor-pointer shrink-0"
                  aria-label="Close details"
                >
                  <X size={16} />
                </button>
              </div>

              {/* Body */}
              <div className="p-5 sm:p-6 overflow-y-auto space-y-5 custom-scrollbar">
                {/* Summary Strip */}
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 bg-slate-50 p-4 rounded-xl border border-slate-200/80">
                  <div>
                    <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider block">
                      Enrolled Customers
                    </span>
                    <span className="text-base sm:text-lg font-bold text-[#0B1F3A] font-manrope tabular-nums mt-0.5 block">
                      {getAssignedCustomers(selectedGroupDetails).length} Customers
                    </span>
                  </div>
                  <div>
                    <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider block">
                      Worked Staff
                    </span>
                    <span className="text-xs sm:text-sm font-bold text-[#0B1F3A] truncate block mt-1">
                      {selectedGroupDetails.assignedEmployeeName || 'Unassigned'}
                    </span>
                  </div>
                  <div>
                    <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider block">
                      Schedule &amp; Phone
                    </span>
                    <span className="text-xs sm:text-sm font-bold text-[#0B1F3A] truncate block mt-1">
                      {selectedGroupDetails.collectionDay
                        ? `Every ${selectedGroupDetails.collectionDay}`
                        : selectedGroupDetails.collectionFrequency || 'Weekly'}
                    </span>
                    {selectedGroupDetails.groupPhone && (
                      <span className="text-[11px] font-manrope font-semibold text-slate-500 block">
                        {selectedGroupDetails.groupPhone}
                      </span>
                    )}
                  </div>
                  <div>
                    <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider block">
                      Loan / Payable
                    </span>
                    <span className="text-xs sm:text-sm font-bold text-emerald-700 font-manrope tabular-nums truncate block mt-1">
                      {selectedGroupDetails.loanAmount
                        ? `₹${selectedGroupDetails.loanAmount.toLocaleString('en-IN')}`
                        : 'Not Set'}
                    </span>
                    {selectedGroupDetails.installmentAmount ? (
                      <span className="text-[11px] font-manrope font-semibold text-slate-600 block">
                        ₹{selectedGroupDetails.installmentAmount.toLocaleString('en-IN')}{' '}
                        {getCyclePerInstallmentSuffix(selectedGroupDetails.collectionFrequency || 'Weekly')}
                      </span>
                    ) : null}
                  </div>
                </div>

                {/* Inside-Group Employee, Phone & Loan Cycle Assignment Section */}
                <div
                  ref={assignmentSectionRef}
                  className="p-4 sm:p-5 rounded-2xl bg-[#FAF8F3]/70 border border-[#E6D5A7] space-y-4"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <h4 className="text-xs font-bold uppercase tracking-wider text-[#0B1F3A] flex items-center gap-1.5">
                        <UserCheck size={14} className="text-[#9A7209]" />
                        <span>Worked Employee, Phone &amp; Loan Plan</span>
                      </h4>
                      <p className="text-[11px] text-slate-500 mt-0.5">
                        Updates sync immediately to CRO Customer Enrollment for{' '}
                        {selectedGroupDetails.branchName || currentBranchName}.
                      </p>
                    </div>
                    <span className="text-[10.5px] font-bold text-emerald-700 bg-white border border-emerald-200 px-2.5 py-1 rounded-full font-manrope tabular-nums">
                      {detailsModalEmployees.length} Branch Field {detailsModalEmployees.length === 1 ? 'Officer' : 'Officers'}
                    </span>
                  </div>

                  {/* Branch Field Officer Dropdown & Phone */}
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                    <div className="sm:col-span-2">
                      <label
                        htmlFor="detail-group-employee"
                        className="block text-[11px] font-bold text-slate-700 uppercase tracking-wider mb-1.5"
                      >
                        Assigned Field Officer (CRO)
                      </label>
                      <select
                        id="detail-group-employee"
                        value={detailEmployeeId}
                        onChange={(e) => setDetailEmployeeId(e.target.value)}
                        className="w-full h-[42px] px-3.5 rounded-xl bg-white border border-slate-200 text-xs font-semibold text-[#0B1F3A] focus:outline-none focus:border-[#D4AF37] focus:ring-2 focus:ring-[#D4AF37]/20 cursor-pointer"
                      >
                        <option value="">-- Unassigned / Select Field Officer --</option>
                        {hasPreservedAssignedEmployee && detailEmployeeId && (
                          <option value={detailEmployeeId}>
                            {selectedGroupDetails.assignedEmployeeName || detailEmployeeId} (Currently
                            Assigned • {detailEmployeeId})
                          </option>
                        )}
                        {detailsModalEmployees.map((emp) => (
                          <option key={emp.id} value={emp.id}>
                            {emp.name} — {formatShortRole(emp.role)} ({emp.id})
                            {emp.branchName ? ` • ${emp.branchName}` : ''}
                          </option>
                        ))}
                      </select>
                    </div>

                    <div>
                      <label
                        htmlFor="detail-group-phone"
                        className="block text-[11px] font-bold text-slate-700 uppercase tracking-wider mb-1.5"
                      >
                        Group Phone
                      </label>
                      <input
                        id="detail-group-phone"
                        type="tel"
                        maxLength={10}
                        value={detailGroupPhone}
                        onChange={(e) =>
                          setDetailGroupPhone(e.target.value.replace(/\D/g, '').slice(0, 10))
                        }
                        placeholder="10-digit mobile"
                        className="w-full h-[42px] px-3.5 rounded-xl bg-white border border-slate-200 text-xs font-manrope tabular-nums font-bold text-[#0B1F3A] focus:outline-none focus:border-[#D4AF37] focus:ring-2 focus:ring-[#D4AF37]/20"
                      />
                    </div>
                  </div>
                  {detailsModalEmployees.length === 0 && (
                    <p className="text-[11px] text-amber-700 flex items-center gap-1">
                      <AlertCircle size={12} className="shrink-0" />
                      <span>
                        No active Field Officers (CROs) found for{' '}
                        {selectedGroupDetails.branchName || currentBranchName}.
                      </span>
                    </p>
                  )}

                  {/* Frequency + Loan Amount + Tenure */}
                  <div className="space-y-3">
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
                              setDetailFrequency(cycle);
                              if (!detailTenorUnits) {
                                setDetailTenorUnits(String(getCycleDefaultTenure(cycle)));
                              }
                              setDetailManualPayable(null);
                            }}
                            className={`py-2 rounded-xl border text-xs font-bold transition-all cursor-pointer ${
                              detailFrequency === cycle
                                ? 'bg-[#0B1F3A] text-white border-[#0B1F3A]'
                                : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
                            }`}
                          >
                            {cycle}
                          </button>
                        ))}
                      </div>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 items-end">
                      <div>
                        <label
                          htmlFor="detail-group-loan-amount"
                          className="block text-[10.5px] font-bold text-slate-700 uppercase tracking-wider mb-1"
                        >
                          Loan Amount (₹)
                        </label>
                        <input
                          id="detail-group-loan-amount"
                          type="number"
                          min={0}
                          step={500}
                          value={detailLoanAmount}
                          onChange={(e) => {
                            setDetailLoanAmount(e.target.value);
                            setDetailManualPayable(null);
                          }}
                          placeholder="e.g. 25000"
                          className="w-full h-[38px] px-3 rounded-xl bg-white border border-slate-200 text-xs font-manrope tabular-nums font-bold text-[#0B1F3A]"
                        />
                      </div>
                      <div>
                        <label
                          htmlFor="detail-group-tenor"
                          className="block text-[10.5px] font-bold text-slate-700 uppercase tracking-wider mb-1"
                        >
                          Tenure ({getCycleUnitLabel(detailFrequency)})
                        </label>
                        <input
                          id="detail-group-tenor"
                          type="number"
                          min={1}
                          value={detailTenorUnits}
                          onChange={(e) => {
                            setDetailTenorUnits(e.target.value);
                            setDetailManualPayable(null);
                          }}
                          placeholder="e.g. 25"
                          className="w-full h-[38px] px-3 rounded-xl bg-white border border-slate-200 text-xs font-manrope tabular-nums font-bold text-[#0B1F3A]"
                        />
                      </div>
                      <div className="rounded-xl bg-[#0B1F3A] text-white px-3 py-1.5">
                        <div className="flex items-center justify-between gap-1 mb-0.5">
                          <label
                            htmlFor="detail-group-payable-manual"
                            className="text-[9px] font-bold uppercase tracking-wider text-emerald-300 cursor-pointer"
                          >
                            Payable {getCyclePerInstallmentSuffix(detailFrequency)} (Manual)
                          </label>
                          {detailIsManualPayable && (
                            <button
                              type="button"
                              onClick={() => setDetailManualPayable(null)}
                              className="text-[9px] font-bold px-1.5 py-0.5 rounded bg-white/15 hover:bg-white/25 text-[#F5D061] cursor-pointer"
                            >
                              Auto
                            </button>
                          )}
                        </div>
                        <div className="relative">
                          <span className="absolute left-2 top-1/2 -translate-y-1/2 text-xs font-black text-emerald-300 pointer-events-none">
                            ₹
                          </span>
                          <input
                            id="detail-group-payable-manual"
                            type="number"
                            min={0}
                            value={
                              detailIsManualPayable
                                ? detailManualPayable ?? ''
                                : String(detailFeeCalc.weeklyEMI)
                            }
                            onChange={(e) => setDetailManualPayable(e.target.value)}
                            onBlur={() => {
                              if (detailManualPayable !== null && detailManualPayable.trim() === '') {
                                setDetailManualPayable(null);
                              }
                            }}
                            className="w-full h-7 pl-5 pr-2 rounded-lg bg-white/10 focus:bg-white text-right text-sm font-black font-manrope tabular-nums text-emerald-300 focus:text-[#0B1F3A] border border-emerald-400/30 focus:border-[#D4AF37] focus:outline-none"
                          />
                        </div>
                      </div>
                    </div>
                  </div>

                  {/* Weekly Day Selector */}
                  <div>
                    <div className="flex items-center justify-between mb-1.5">
                      <label className="block text-[11px] font-bold text-slate-700 uppercase tracking-wider">
                        Collection Day (Day of Week Only)
                      </label>
                      {detailCollectionDay && (
                        <button
                          type="button"
                          onClick={() => setDetailCollectionDay('')}
                          className="text-[10.5px] font-semibold text-slate-500 hover:text-[#0B1F3A] underline cursor-pointer"
                        >
                          Clear Day
                        </button>
                      )}
                    </div>
                    <WeekdaySelector
                      value={detailCollectionDay}
                      onChange={setDetailCollectionDay}
                      idPrefix="detail"
                    />
                  </div>

                  <div className="flex items-center justify-end pt-1">
                    <button
                      type="button"
                      onClick={handleSaveGroupAssignment}
                      disabled={!detailAssignmentDirty}
                      className={`inline-flex items-center gap-1.5 px-5 h-[40px] rounded-xl font-bold text-xs transition-all ${
                        detailAssignmentDirty
                          ? 'bg-[#0B1F3A] hover:bg-[#132C50] text-white shadow-sm cursor-pointer'
                          : 'bg-slate-200 text-slate-500 cursor-not-allowed'
                      }`}
                    >
                      <Save size={13} className={detailAssignmentDirty ? 'text-[#D4AF37]' : ''} />
                      <span>Save Group Details &amp; Assignment</span>
                    </button>
                  </div>
                </div>

                {/* Assigned Customers List */}
                <div>
                  <div className="flex items-center justify-between mb-3">
                    <h4 className="text-xs font-bold uppercase tracking-wider text-slate-600">
                      Assigned Customers ({getAssignedCustomers(selectedGroupDetails).length})
                    </h4>
                    <span className="text-[11px] text-slate-400">
                      Assigned via Customer Management
                    </span>
                  </div>

                  {getAssignedCustomers(selectedGroupDetails).length === 0 ? (
                    <div className="text-center py-7 px-4 bg-slate-50/80 rounded-xl border border-dashed border-slate-200">
                      <Users size={22} className="text-slate-400 mx-auto mb-2" />
                      <p className="text-xs font-semibold text-slate-600 mb-0.5">
                        No customers assigned to this group yet.
                      </p>
                      <p className="text-[11px] text-slate-400">
                        Assign customers to this group under Customer Management → Group Assignment.
                      </p>
                    </div>
                  ) : (
                    <div className="border border-slate-200 rounded-xl overflow-hidden shadow-xs overflow-x-auto">
                      <table className="w-full text-left text-xs border-collapse min-w-[480px]">
                        <thead>
                          <tr className="bg-slate-50 border-b border-slate-200 text-slate-500 font-bold uppercase text-[10px] tracking-wider">
                            <th className="py-2.5 px-3.5">Customer ID</th>
                            <th className="py-2.5 px-3.5">Name</th>
                            <th className="py-2.5 px-3.5">Contact</th>
                            <th className="py-2.5 px-3.5">KYC</th>
                            <th className="py-2.5 px-3.5 text-right">Status</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100">
                          {getAssignedCustomers(selectedGroupDetails).map((cust) => (
                            <tr key={cust.id} className="hover:bg-slate-50/70 transition-colors">
                              <td className="py-2.5 px-3.5 font-manrope tabular-nums font-bold text-slate-700">
                                {cust.id}
                              </td>
                              <td className="py-2.5 px-3.5 font-semibold text-[#0B1F3A]">
                                {cust.name}
                              </td>
                              <td className="py-2.5 px-3.5 font-manrope tabular-nums text-slate-600">
                                {cust.phone}
                              </td>
                              <td className="py-2.5 px-3.5">
                                <span
                                  className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold ${
                                    cust.kycStatus === 'Verified'
                                      ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                                      : 'bg-amber-50 text-amber-700 border border-amber-200'
                                  }`}
                                >
                                  {cust.kycStatus === 'Verified' ? (
                                    <CheckCircle2 size={10} />
                                  ) : (
                                    <Clock size={10} />
                                  )}
                                  {cust.kycStatus}
                                </span>
                              </td>
                              <td className="py-2.5 px-3.5 text-right font-medium">
                                <span
                                  className={`text-[11px] font-bold ${
                                    cust.status === 'Active' ? 'text-emerald-600' : 'text-slate-400'
                                  }`}
                                >
                                  {cust.status}
                                </span>
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                </div>
              </div>

              {/* Footer */}
              <div className="p-4 bg-slate-50 border-t border-slate-200 flex items-center justify-end shrink-0">
                <button
                  type="button"
                  onClick={() => setSelectedGroupDetails(null)}
                  className="px-5 py-2.5 rounded-xl text-xs font-bold text-white bg-[#0B1F3A] hover:bg-[#0B1F3A]/90 transition-colors cursor-pointer"
                >
                  Close
                </button>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>
    </div>
  );
};

export default BranchCollectionGroupsPanel;
