// ──────────────────────────────────────────────────
// GOLDEN LEAF FINANCE — EMPLOYEE MANAGEMENT
// Complete Functional + Unified Workforce Directory
// Module 3 — Employee Management:
// • Unified Directory syncing staff_users (Roles & User Accounts) + employees master
// • Enrolled-Only Employee Assignment (Role, Branch & Operational Status)
// • Branch Assignment (case-insensitive branchId / branchName / Corporate HQ support)
// • Attendance (GPS Location, Selfie Capture, Login/Logout, Attendance Report)
// ──────────────────────────────────────────────────

import React, { useState, useEffect, useMemo, useRef, useCallback } from 'react';
import { createPortal } from 'react-dom';
import { useNavigate, Link } from 'react-router-dom';
import { motion, AnimatePresence } from 'framer-motion';
import {
  X, MapPin, Calendar, Clock,
  ChevronDown, Filter, User, Users,
  Camera, ShieldCheck, FileText, Search,
  Building2, IndianRupee, FileCheck, Briefcase,
  Phone, Mail, RefreshCw, Loader2, RotateCcw,
  UserCheck, PauseCircle, UserCog, UserPlus,
  CheckCircle2, AlertCircle, Home, ChevronRight
} from 'lucide-react';
import { useUIStore, useAuthStore } from '../../store';
import {
  getStoredBranches,
  fetchBranchesFromSupabase,
  type DetailedBranch,
} from '../../services/branchService';
import {
  getAllGPSRecords,
  type GPSAttendanceRecord,
} from '../../services/gpsAttendanceService';
import {
  getStoredStaffProfiles,
  fetchStaffUsersFromSupabase,
  createOrUpdateStaffAccount,
  normalizeStaffUsername,
} from '../../services/staffService';
import { canManageUser, isAdminOrSuperAdminRole, type UserRole } from '../../types/auth.types';
import { filterVisibleRecordsForActor } from '../../utils/adminVisibility';
import { supabase, isSupabaseConfigured } from '../../lib/supabase';
import {
  PDF_ROLES,
  PDF_ROLE_LABELS,
  isLegacyMockEmployee,
  doesEmployeeMatchBranch,
  isCorporateHQEmployee,
  isCorporateHQBranchName,
  mergeEmployeeDirectory,
  getAssignableEnrolledEmployees,
  validateEnrolledAssignment,
  type PDFRole,
  type PDFEmployeeStatus,
  type PDFEmployee,
} from '../../utils/employeeDirectoryMerge';

export type { PDFRole, PDFEmployeeStatus, PDFEmployee };
export { PDF_ROLES, PDF_ROLE_LABELS };

const STORAGE_KEY = 'glf_pdf_strict_employees_master';
const CORPORATE_HQ_FILTER = '__CORPORATE_HQ__';

const ROLE_BADGE_META: Record<
  PDFRole,
  { badgeClass: string; shortLabel: string }
> = {
  admin: {
    badgeClass: 'bg-[#0B1F3A] text-[#D4AF37] border border-[#D4AF37]/40',
    shortLabel: 'Admin',
  },
  hr_payroll_manager: {
    badgeClass: 'bg-[#FAF8F3] text-[#7A5A0B] border border-[#E6D5A7]',
    shortLabel: 'HR & Payroll',
  },
  branch_manager: {
    badgeClass: 'bg-blue-50 text-blue-700 border border-blue-200/90',
    shortLabel: 'Branch Manager',
  },
  credit_manager: {
    badgeClass: 'bg-purple-50 text-purple-700 border border-purple-200/90',
    shortLabel: 'Credit Manager',
  },
  collection_agent: {
    badgeClass: 'bg-emerald-50 text-emerald-700 border border-emerald-200/90',
    shortLabel: 'CRO',
  },
};

const RoleBadgeIcon: React.FC<{ role: PDFRole; size?: number }> = ({ role, size = 13 }) => {
  switch (role) {
    case 'admin':
      return <ShieldCheck size={size} className="text-[#D4AF37] shrink-0" />;
    case 'hr_payroll_manager':
      return <IndianRupee size={size} className="text-[#9A7209] shrink-0" />;
    case 'branch_manager':
      return <Building2 size={size} className="text-blue-600 shrink-0" />;
    case 'credit_manager':
      return <FileCheck size={size} className="text-purple-600 shrink-0" />;
    case 'collection_agent':
    default:
      return <Briefcase size={size} className="text-emerald-600 shrink-0" />;
  }
};

function readLocalEmployeeDocs(): Partial<PDFEmployee>[] {
  try {
    const saved = localStorage.getItem(STORAGE_KEY);
    if (!saved) return [];
    const parsed = JSON.parse(saved);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (e: any) =>
        e &&
        typeof e === 'object' &&
        !isLegacyMockEmployee(e) &&
        (e.source !== 'staff_users' || e.status === 'RELIEVED (INACTIVE)')
    );
  } catch (e) {
    console.warn('Failed to parse stored employees', e);
    return [];
  }
}

function writeEmployeesCacheIfChanged(list: PDFEmployee[], sourceTag: string): void {
  try {
    const serialized = JSON.stringify(list);
    const prev = localStorage.getItem(STORAGE_KEY);
    if (prev !== serialized) {
      localStorage.setItem(STORAGE_KEY, serialized);
      window.dispatchEvent(new CustomEvent('glf-employees-updated', { detail: { source: sourceTag } }));
      window.dispatchEvent(new CustomEvent('glf-storage-sync'));
    }
  } catch (e) {
    console.error('Failed to persist employees cache', e);
  }
}

function formatStatusLabel(status: PDFEmployeeStatus): string {
  if (status === 'RELIEVED (INACTIVE)') return 'Relieved (Inactive)';
  if (status === 'suspended') return 'Suspended';
  return 'Active';
}

function getStatusBadgeClasses(status: PDFEmployeeStatus): { pill: string; dot: string } {
  if (status === 'active') {
    return {
      pill: 'bg-emerald-50 text-emerald-700 border border-emerald-200',
      dot: 'bg-emerald-600',
    };
  }
  if (status === 'RELIEVED (INACTIVE)') {
    return {
      pill: 'bg-slate-100 text-slate-700 border border-slate-300 font-bold',
      dot: 'bg-slate-500',
    };
  }
  return {
    pill: 'bg-amber-50 text-amber-700 border border-amber-200',
    dot: 'bg-amber-600',
  };
}

function getInitials(name: string): string {
  const parts = (name || '').trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return '?';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}

function waitUpTo(promise: Promise<unknown>, ms: number): Promise<void> {
  return new Promise((resolve) => {
    let doneFlag = false;
    const finish = () => {
      if (doneFlag) return;
      doneFlag = true;
      clearTimeout(timer);
      resolve();
    };
    const timer = setTimeout(finish, ms);
    promise.then(finish, finish);
  });
}

async function upsertSingleEmployeeDoc(emp: PDFEmployee): Promise<void> {
  if (!isSupabaseConfigured() || !supabase) return;
  const docId = emp.employeeDocId || emp.id;
  try {
    const { error } = await supabase.from('documents').upsert({
      collection: 'employees',
      id: docId,
      data: {
        ...emp,
        id: docId,
        employeeDocId: docId,
      },
      is_deleted: emp.status === 'RELIEVED (INACTIVE)',
      created_at: emp.createdAt ? new Date(emp.createdAt).toISOString() : new Date().toISOString(),
      updated_at: new Date().toISOString(),
    });
    if (error) {
      console.warn('[Supabase] Employee document upsert warning:', error);
    }
  } catch (err) {
    console.warn('[Supabase] Employee document upsert failed:', err);
  }
}

interface AssignmentFormState {
  role: PDFRole;
  branchId: string;
  status: PDFEmployeeStatus;
}

const VerifiedEnrolledCard: React.FC<{
  employee: PDFEmployee;
  currentBranchLabel: string;
  onChangeEmployee?: () => void;
}> = ({ employee, currentBranchLabel, onChangeEmployee }) => (
  <div className="p-3.5 rounded-xl bg-[#FAF8F3]/80 border border-[#E6D5A7] space-y-2.5">
    <div className="flex items-start justify-between gap-2">
      <div className="flex items-center gap-3 min-w-0">
        <div className="w-10 h-10 rounded-xl bg-[#0B1F3A] text-[#D4AF37] font-bold text-xs flex items-center justify-center shrink-0 border border-[#D4AF37]/40 shadow-xs">
          {getInitials(employee.name)}
        </div>
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="font-display font-bold text-sm text-[#0B1F3A] truncate">{employee.name}</span>
            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200/80 text-[10px] font-semibold">
              <CheckCircle2 size={10} />
              Enrolled
            </span>
          </div>
          <div className="flex flex-wrap items-center gap-2 mt-0.5 text-[11px] text-slate-500">
            <span className="font-manrope font-semibold tabular-nums text-[#0B1F3A] bg-white px-2 py-0.5 rounded-md border border-[#E6D5A7]/80">
              {employee.id}
            </span>
            {employee.username && <span className="font-medium">@{employee.username}</span>}
          </div>
        </div>
      </div>
      {onChangeEmployee && (
        <button
          type="button"
          onClick={onChangeEmployee}
          className="text-[11px] font-semibold text-[#7A5A0B] hover:text-[#0B1F3A] underline underline-offset-2 shrink-0 cursor-pointer"
        >
          Change
        </button>
      )}
    </div>

    <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 pt-2 border-t border-[#E6D5A7]/60 text-[11px]">
      <div className="flex items-center gap-1.5 text-slate-600 min-w-0 font-manrope tabular-nums">
        <Phone size={11} className="text-[#9A7209] shrink-0" />
        <span className="truncate font-medium">{employee.phone || 'No mobile listed'}</span>
      </div>
      <div className="flex items-center gap-1.5 text-slate-600 min-w-0">
        <Mail size={11} className="text-[#9A7209] shrink-0" />
        <span className="truncate font-medium">{employee.email || 'No email listed'}</span>
      </div>
      <div className="flex items-center gap-1.5 text-slate-600 min-w-0">
        <Building2 size={11} className="text-[#9A7209] shrink-0" />
        <span className="truncate font-medium">{currentBranchLabel}</span>
      </div>
    </div>
  </div>
);

const AssignmentControls: React.FC<{
  form: AssignmentFormState;
  onChange: (next: AssignmentFormState) => void;
  targetEmployee: PDFEmployee;
  currentActorRole: UserRole;
  assignableRoles: { value: PDFRole; label: string }[];
  branches: DetailedBranch[];
  resolveBranchName: (id: string) => string;
  locked?: boolean;
}> = ({
  form,
  onChange,
  targetEmployee,
  currentActorRole,
  assignableRoles,
  branches,
  resolveBranchName,
  locked = false,
}) => {
  const canEditRole = !locked && canManageUser(currentActorRole, targetEmployee.role);
  const showHQOption =
    form.role === 'admin' ||
    form.role === 'hr_payroll_manager' ||
    form.role === 'collection_agent' ||
    form.branchId === CORPORATE_HQ_FILTER;
  const hasKnownBranch =
    form.branchId === CORPORATE_HQ_FILTER || branches.some((b) => b.id === form.branchId);

  return (
    <div className="space-y-4">
      <div>
        <label className="block text-[11px] font-semibold text-slate-600 uppercase tracking-wider mb-1.5">
          Role Assignment *
        </label>
        <select
          value={form.role}
          disabled={!canEditRole}
          onChange={(e) => {
            const nextRole = e.target.value as PDFRole;
            const allowsHQ =
              nextRole === 'admin' ||
              nextRole === 'hr_payroll_manager' ||
              nextRole === 'collection_agent';
            const firstActive = branches.find((b) => b.status === 'Active') || branches[0];
            const nextBranchId =
              !allowsHQ && form.branchId === CORPORATE_HQ_FILTER
                ? firstActive?.id || ''
                : form.branchId;
            onChange({ ...form, role: nextRole, branchId: nextBranchId });
          }}
          className="w-full px-3.5 h-10 rounded-xl border border-slate-200/90 focus:outline-none focus:border-[#D4AF37] focus:ring-2 focus:ring-[#D4AF37]/15 text-[13px] text-[#0B1F3A] bg-white font-medium cursor-pointer disabled:bg-slate-100 disabled:cursor-not-allowed transition-all"
        >
          {!assignableRoles.some((r) => r.value === targetEmployee.role) && (
            <option value={targetEmployee.role}>
              {PDF_ROLE_LABELS[targetEmployee.role] || targetEmployee.role}
            </option>
          )}
          {assignableRoles.map((r) => (
            <option key={r.value} value={r.value}>
              {r.label}
            </option>
          ))}
        </select>
      </div>

      <div>
        <label className="block text-[11px] font-semibold text-slate-600 uppercase tracking-wider mb-1.5">
          Branch Assignment *
        </label>
        <select
          value={form.branchId}
          disabled={locked}
          onChange={(e) => onChange({ ...form, branchId: e.target.value })}
          className="w-full px-3.5 h-10 rounded-xl border border-slate-200/90 focus:outline-none focus:border-[#D4AF37] focus:ring-2 focus:ring-[#D4AF37]/15 text-[13px] text-[#0B1F3A] bg-white font-medium cursor-pointer disabled:bg-slate-100 disabled:cursor-not-allowed transition-all"
        >
          {showHQOption && (
            <option value={CORPORATE_HQ_FILTER}>
              {form.role === 'collection_agent'
                ? 'All Branches (Multi-Branch CRO Access)'
                : 'Corporate HQ (All Branches)'}
            </option>
          )}
          {!hasKnownBranch && form.branchId && (
            <option value={form.branchId}>{resolveBranchName(form.branchId)}</option>
          )}
          {branches.map((b) => (
            <option key={b.id} value={b.id}>
              {b.name} ({b.code}){b.status === 'Disabled' ? ' — Disabled' : ''}
            </option>
          ))}
        </select>
      </div>

      <div>
        <label className="block text-[11px] font-semibold text-slate-600 uppercase tracking-wider mb-1.5">
          Operational Status *
        </label>
        <select
          value={form.status}
          disabled={locked}
          onChange={(e) =>
            onChange({ ...form, status: e.target.value as PDFEmployeeStatus })
          }
          className="w-full px-3.5 h-10 rounded-xl border border-slate-200/90 focus:outline-none focus:border-[#D4AF37] focus:ring-2 focus:ring-[#D4AF37]/15 text-[13px] text-[#0B1F3A] bg-white font-medium cursor-pointer disabled:bg-slate-100 disabled:cursor-not-allowed transition-all"
        >
          <option value="active">Active</option>
          <option value="suspended">Suspended</option>
          {targetEmployee.status === 'RELIEVED (INACTIVE)' && (
            <option value="RELIEVED (INACTIVE)">Relieved (Inactive)</option>
          )}
        </select>
      </div>
    </div>
  );
};

export const EmployeeListPage: React.FC = () => {
  const navigate = useNavigate();
  const { addToast } = useUIStore();
  const currentUser = useAuthStore((s) => s.user);
  const currentActorRole = (currentUser?.customClaims?.role || 'admin') as UserRole;
  const assignableRoles = PDF_ROLES.filter((r) => canManageUser(currentActorRole, r.value));
  const isAdminActor = isAdminOrSuperAdminRole(currentActorRole);
  const visibleDirectoryRoles = useMemo(
    () => (isAdminActor ? PDF_ROLES : PDF_ROLES.filter((r) => r.value !== 'admin')),
    [isAdminActor]
  );

  // Global branch context + local Corporate HQ override (keeps global store clean)
  const selectedBranchId = useUIStore((s) => s.selectedBranchId);
  const setSelectedBranchId = useUIStore((s) => s.setSelectedBranchId);
  const [corporateHQOnly, setCorporateHQOnly] = useState(false);

  // Branches & Employees state (instant synchronous hydration from local sources)
  const [branches, setBranches] = useState<DetailedBranch[]>(() => getStoredBranches());
  const [employees, setEmployees] = useState<PDFEmployee[]>(() =>
    filterVisibleRecordsForActor(
      mergeEmployeeDirectory(
        getStoredStaffProfiles(currentActorRole),
        readLocalEmployeeDocs(),
        getStoredBranches()
      ),
      currentActorRole
    )
  );

  // Filter & Search States
  const [searchQuery, setSearchQuery] = useState('');
  const [roleFilter, setRoleFilter] = useState<'all' | PDFRole>('all');
  const [statusFilter, setStatusFilter] = useState<'all' | 'active' | 'suspended' | 'relieved'>('all');

  // Sync & Action Locks
  const [isSyncing, setIsSyncing] = useState(false);
  const isSyncingRef = useRef(false);
  const [isSavingAssign, setIsSavingAssign] = useState(false);
  const isSavingAssignRef = useRef(false);

  // Modals
  const [showAssignModal, setShowAssignModal] = useState(false);
  const [assignSearch, setAssignSearch] = useState('');
  const [selectedAssignId, setSelectedAssignId] = useState('');
  const [editingEmployee, setEditingEmployee] = useState<PDFEmployee | null>(null);
  const [attendanceEmployee, setAttendanceEmployee] = useState<PDFEmployee | null>(null);

  // Enrolled Assignment Form State (for Modal 1 & Modal 2)
  const [assignForm, setAssignForm] = useState<AssignmentFormState>({
    role: 'collection_agent',
    branchId: '',
    status: 'active',
  });

  const [editForm, setEditForm] = useState<AssignmentFormState>({
    role: 'collection_agent',
    branchId: '',
    status: 'active',
  });

  // Read-only cloud hydration + unified merge (never writes back to Supabase on read)
  const syncDirectory = useCallback(async () => {
    if (isSyncingRef.current) return;
    isSyncingRef.current = true;
    setIsSyncing(true);

    try {
      const fetchCloudEmployees = async () => {
        if (!isSupabaseConfigured() || !supabase) return [] as Partial<PDFEmployee>[];
        try {
          const { data: rows, error } = await supabase
            .from('documents')
            .select('data')
            .eq('collection', 'employees')
            .eq('is_deleted', false);
          if (!error && Array.isArray(rows)) {
            return rows.map((r: any) => r.data).filter(Boolean) as Partial<PDFEmployee>[];
          }
        } catch (err) {
          console.warn('[Supabase] Failed to fetch employees collection:', err);
        }
        return [] as Partial<PDFEmployee>[];
      };

      const [loadedBranches, staffProfiles, cloudEmployeeDocs] = await Promise.all([
        fetchBranchesFromSupabase(),
        fetchStaffUsersFromSupabase(currentActorRole),
        fetchCloudEmployees(),
      ]);

      const resolvedBranches =
        Array.isArray(loadedBranches) && loadedBranches.length > 0
          ? loadedBranches
          : getStoredBranches();

      const localDocs = readLocalEmployeeDocs();
      const docMap = new Map<string, Partial<PDFEmployee>>();
      localDocs.forEach((d) => {
        const key = (d.employeeDocId || d.id || '').trim().toUpperCase();
        if (key) docMap.set(key, d);
      });
      cloudEmployeeDocs.forEach((d) => {
        const key = (d.employeeDocId || d.id || '').trim().toUpperCase();
        if (key) docMap.set(key, d);
      });

      const mergedAll = mergeEmployeeDirectory(
        staffProfiles,
        Array.from(docMap.values()),
        resolvedBranches
      );
      const visibleEmployees = filterVisibleRecordsForActor(mergedAll, currentActorRole);

      setBranches(resolvedBranches);
      setEmployees(visibleEmployees);
      if (isAdminActor) {
        writeEmployeesCacheIfChanged(mergedAll, 'employee_list_page');
      }
    } catch (err) {
      console.warn('Directory sync warning:', err);
    } finally {
      isSyncingRef.current = false;
      setIsSyncing(false);
    }
  }, []);

  // Mount & cross-module live event synchronization
  useEffect(() => {
    void syncDirectory();

    const handleStaffOrEmployeeEvent = (ev: Event) => {
      const source = (ev as CustomEvent)?.detail?.source;
      if (source === 'employee_list_page') return;
      void syncDirectory();
    };

    const handleBranchesUpdated = () => {
      setBranches(getStoredBranches());
      void syncDirectory();
    };

    const handleFocus = () => {
      void syncDirectory();
    };

    window.addEventListener('glf-staff-updated', handleStaffOrEmployeeEvent);
    window.addEventListener('glf-employees-updated', handleStaffOrEmployeeEvent);
    window.addEventListener('glf_employee_updated', handleStaffOrEmployeeEvent);
    window.addEventListener('glf-branches-updated', handleBranchesUpdated);
    window.addEventListener('focus', handleFocus);

    return () => {
      window.removeEventListener('glf-staff-updated', handleStaffOrEmployeeEvent);
      window.removeEventListener('glf-employees-updated', handleStaffOrEmployeeEvent);
      window.removeEventListener('glf_employee_updated', handleStaffOrEmployeeEvent);
      window.removeEventListener('glf-branches-updated', handleBranchesUpdated);
      window.removeEventListener('focus', handleFocus);
    };
  }, [syncDirectory]);

  // Escape key handling (ignored while saving so in-flight mutations are protected)
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (!isSavingAssignRef.current) {
          setShowAssignModal(false);
          setEditingEmployee(null);
        }
        setAttendanceEmployee(null);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, []);

  // Helper: Resolve branch display name cleanly
  const resolveBranchName = useCallback(
    (empOrBranchId: PDFEmployee | string): string => {
      if (typeof empOrBranchId === 'string') {
        if (!empOrBranchId) return 'All Branches';
        const lower = empOrBranchId.trim().toLowerCase();
        const found = branches.find(
          (b) =>
            b.id.trim().toLowerCase() === lower ||
            b.name.trim().toLowerCase() === lower ||
            b.code.trim().toLowerCase() === lower
        );
        return found ? found.name : empOrBranchId;
      }

      if (isAdminOrSuperAdminRole(empOrBranchId.role)) {
        return 'All Branches';
      }

      if (empOrBranchId.branchName) {
        const matched = branches.find((b) => doesEmployeeMatchBranch(empOrBranchId, b));
        return matched ? matched.name : empOrBranchId.branchName;
      }
      if (!empOrBranchId.branchId) {
        return empOrBranchId.role === 'admin' || empOrBranchId.role === 'hr_payroll_manager'
          ? 'Corporate HQ (All Branches)'
          : 'Unassigned';
      }
      return resolveBranchName(empOrBranchId.branchId);
    },
    [branches]
  );

  // Branch filter resolution
  const activeBranchContext = useMemo(
    () => (corporateHQOnly ? undefined : branches.find((b) => b.id === selectedBranchId)),
    [branches, selectedBranchId, corporateHQOnly]
  );
  const isValidBranchContext = Boolean(!corporateHQOnly && selectedBranchId && activeBranchContext);

  const branchDropdownValue = corporateHQOnly
    ? CORPORATE_HQ_FILTER
    : isValidBranchContext
    ? selectedBranchId || ''
    : '';

  const handleBranchDropdownChange = (val: string) => {
    if (val === CORPORATE_HQ_FILTER) {
      setCorporateHQOnly(true);
      setSelectedBranchId(null);
    } else {
      setCorporateHQOnly(false);
      setSelectedBranchId(val ? val : null);
    }
  };

  // Counts per branch & Corporate HQ
  const corporateHQCount = useMemo(
    () => employees.filter((e) => isCorporateHQEmployee(e, branches)).length,
    [employees, branches]
  );

  // Scoped employees after Branch Context filter (used for Status/Role pill counts and KPI strip)
  const branchScopedEmployees = useMemo(() => {
    return employees.filter((emp) => {
      if (corporateHQOnly) {
        return isCorporateHQEmployee(emp, branches);
      }
      if (isValidBranchContext && activeBranchContext) {
        return doesEmployeeMatchBranch(emp, activeBranchContext);
      }
      return true;
    });
  }, [employees, corporateHQOnly, isValidBranchContext, activeBranchContext, branches]);

  // Final displayed employees after Search + Role + Status filters
  const displayedEmployees = useMemo(() => {
    const query = searchQuery.trim().toLowerCase();

    return branchScopedEmployees.filter((emp) => {
      if (roleFilter !== 'all' && emp.role !== roleFilter) return false;

      if (statusFilter === 'active' && emp.status !== 'active') return false;
      if (statusFilter === 'suspended' && emp.status !== 'suspended') return false;
      if (statusFilter === 'relieved' && emp.status !== 'RELIEVED (INACTIVE)') return false;

      if (query) {
        const cleanHandleQuery = query.replace(/^@+/, '');
        const roleLabel = (PDF_ROLE_LABELS[emp.role] || emp.role).toLowerCase();
        const branchLabel = resolveBranchName(emp).toLowerCase();
        const matchesQuery =
          emp.name.toLowerCase().includes(query) ||
          emp.id.toLowerCase().includes(query) ||
          (cleanHandleQuery.length > 0 &&
            (emp.username || '').toLowerCase().includes(cleanHandleQuery)) ||
          (emp.phone || '').toLowerCase().includes(query) ||
          (emp.email || '').toLowerCase().includes(query) ||
          roleLabel.includes(query) ||
          branchLabel.includes(query);
        if (!matchesQuery) return false;
      }

      return true;
    });
  }, [branchScopedEmployees, roleFilter, statusFilter, searchQuery, resolveBranchName]);

  // KPI Metrics computed across branch-scoped directory
  const kpiStats = useMemo(() => {
    const total = branchScopedEmployees.length;
    const active = branchScopedEmployees.filter((e) => e.status === 'active').length;
    const suspended = branchScopedEmployees.filter((e) => e.status === 'suspended').length;
    const relieved = branchScopedEmployees.filter((e) => e.status === 'RELIEVED (INACTIVE)').length;
    const activeBranchesCount = branches.filter((b) =>
      branchScopedEmployees.some((e) => doesEmployeeMatchBranch(e, b))
    ).length;
    const hqInScopeCount = branchScopedEmployees.filter((e) =>
      isCorporateHQEmployee(e, branches)
    ).length;

    return { total, active, suspended, relieved, activeBranchesCount, hqInScopeCount };
  }, [branchScopedEmployees, branches]);

  const roleCounts = useMemo(() => {
    const counts: Record<PDFRole, number> = {
      admin: 0,
      hr_payroll_manager: 0,
      branch_manager: 0,
      credit_manager: 0,
      collection_agent: 0,
    };
    branchScopedEmployees.forEach((e) => {
      if (counts[e.role] !== undefined) counts[e.role] += 1;
    });
    return counts;
  }, [branchScopedEmployees]);

  const hasActiveFilters = Boolean(
    searchQuery.trim() ||
      roleFilter !== 'all' ||
      statusFilter !== 'all' ||
      corporateHQOnly ||
      isValidBranchContext
  );

  const resetAllFilters = () => {
    setSearchQuery('');
    setRoleFilter('all');
    setStatusFilter('all');
    setCorporateHQOnly(false);
    setSelectedBranchId(null);
  };

  const buildInitialAssignmentForm = useCallback(
    (emp: PDFEmployee): AssignmentFormState => {
      const matchedBranch = branches.find((b) => doesEmployeeMatchBranch(emp, b));
      const isHQ = isCorporateHQEmployee(emp, branches);
      const firstActive = branches.find((b) => b.status === 'Active') || branches[0];
      return {
        role: emp.role,
        branchId: matchedBranch
          ? matchedBranch.id
          : isHQ
          ? CORPORATE_HQ_FILTER
          : emp.branchId || firstActive?.id || '',
        status: emp.status,
      };
    },
    [branches]
  );

  // Eligible enrolled candidates for Modal 1 (newest enrolled first, plus all older enrolled)
  const assignableCandidates = useMemo(
    () => getAssignableEnrolledEmployees(employees, assignSearch),
    [employees, assignSearch]
  );

  const selectedAssignEmployee = useMemo(
    () =>
      selectedAssignId
        ? employees.find((e) => e.id === selectedAssignId) || null
        : null,
    [employees, selectedAssignId]
  );

  const handleOpenAssignModal = () => {
    setAssignSearch('');
    setSelectedAssignId('');
    const firstActive = branches.find((b) => b.status === 'Active') || branches[0];
    setAssignForm({
      role: 'collection_agent',
      branchId: firstActive ? firstActive.id : '',
      status: 'active',
    });
    setShowAssignModal(true);
    void syncDirectory();
  };

  const handleSelectEnrolledCandidate = (emp: PDFEmployee) => {
    if (isAdminOrSuperAdminRole(emp.role)) {
      addToast({
        type: 'info',
        title: 'Administrative Exemption',
        message: 'Admin and Super Admin accounts cannot be reassigned via Employee Assignment.',
      });
      return;
    }
    setSelectedAssignId(emp.id);
    setAssignForm(buildInitialAssignmentForm(emp));
  };

  // Open Row Assignment Modal (Modal 2) — strictly disabled for Admin & Super Admin accounts
  const handleOpenRowAssign = (emp: PDFEmployee) => {
    if (isAdminOrSuperAdminRole(emp.role)) {
      addToast({
        type: 'info',
        title: 'Administrative Exemption',
        message: 'Admin and Super Admin accounts hold organization-wide All Branches authority and cannot be reassigned.',
      });
      return;
    }
    setEditingEmployee(emp);
    setEditForm(buildInitialAssignmentForm(emp));
  };

  // ── UNIFIED ENROLLED ASSIGNMENT PERSISTENCE ──
  const commitEmployeeAssignment = async (
    targetId: string,
    payload: AssignmentFormState
  ): Promise<boolean> => {
    if (isSavingAssignRef.current) return false;

    const validation = validateEnrolledAssignment(targetId, employees);
    if (!validation.valid || !validation.employee) {
      addToast({
        type: 'error',
        title: 'Enrolled Employee Required',
        message:
          validation.error ||
          'Only enrolled employees can be assigned. Please select an enrolled employee from the list.',
      });
      return false;
    }

    const target = validation.employee;
    if (isAdminOrSuperAdminRole(target.role) || isAdminOrSuperAdminRole(payload.role)) {
      addToast({
        type: 'error',
        title: 'Assignment Restricted',
        message: 'Admin and Super Admin accounts cannot be reassigned, demoted, or bound to a branch via Employee Assignment.',
      });
      return false;
    }
    const actor = currentUser || {
      uid: 'admin',
      email: 'admin@goldenleaf.finance',
      displayName: 'Administrator',
      photoURL: null,
      phoneNumber: null,
      emailVerified: true,
      customClaims: { role: 'admin', companyId: 'default' },
    };

    const effectiveRole = canManageUser(currentActorRole, target.role)
      ? payload.role
      : target.role;

    const allowsHQ =
      effectiveRole === 'admin' ||
      effectiveRole === 'hr_payroll_manager' ||
      effectiveRole === 'collection_agent';
    const isHQSelection =
      payload.branchId === CORPORATE_HQ_FILTER ||
      (allowsHQ && (!payload.branchId || isCorporateHQBranchName(payload.branchId)));

    const matchedBranch = !isHQSelection
      ? branches.find((b) => b.id === payload.branchId || b.name === payload.branchId)
      : undefined;

    const resolvedBranchId = isHQSelection
      ? effectiveRole === 'collection_agent'
        ? 'ALL'
        : ''
      : matchedBranch
      ? matchedBranch.id
      : payload.branchId;
    const resolvedBranchName = isHQSelection
      ? effectiveRole === 'collection_agent'
        ? 'All Branches (Multi-Branch CRO)'
        : 'Corporate HQ (All Branches)'
      : matchedBranch
      ? matchedBranch.name
      : resolveBranchName(payload.branchId);

    isSavingAssignRef.current = true;
    setIsSavingAssign(true);

    try {
      const nowISO = new Date().toISOString();

      if (target.staffProfileId) {
        await createOrUpdateStaffAccount(
          {
            id: target.staffProfileId,
            name: target.name,
            username: target.username || normalizeStaffUsername(target.name),
            role: effectiveRole,
            branchId: isHQSelection ? null : resolvedBranchId || null,
            branchName: resolvedBranchName,
            phone: target.phone,
            email: target.email,
            status: payload.status === 'active' ? 'active' : 'on_hold',
          },
          actor
        );
        window.dispatchEvent(
          new CustomEvent('glf-staff-updated', { detail: { source: 'employee_list_page' } })
        );
      }

      const updatedEmp: PDFEmployee = {
        ...target,
        role: effectiveRole,
        branchId: resolvedBranchId,
        branchName: resolvedBranchName,
        status: payload.status,
        updatedAt: nowISO,
      };

      if (target.employeeDocId || target.source === 'employees') {
        await waitUpTo(upsertSingleEmployeeDoc(updatedEmp), 800);
      }

      const nextList = employees.map((emp) =>
        emp.id === target.id ? updatedEmp : emp
      );
      setEmployees(nextList);
      writeEmployeesCacheIfChanged(nextList, 'employee_list_page');

      addToast({
        type: 'success',
        title: 'Assignment Updated',
        message: `${target.name} (${target.id}) assigned as ${PDF_ROLE_LABELS[effectiveRole]} at ${resolvedBranchName}.`,
      });

      return true;
    } catch (err: any) {
      addToast({
        type: 'error',
        title: 'Assignment Failed',
        message: err?.message || 'Could not save role & branch assignment.',
      });
      return false;
    } finally {
      isSavingAssignRef.current = false;
      setIsSavingAssign(false);
    }
  };

  const handleAssignModalSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const ok = await commitEmployeeAssignment(selectedAssignId, assignForm);
    if (ok) {
      setShowAssignModal(false);
      setSelectedAssignId('');
      setAssignSearch('');
    }
  };

  const handleRowAssignSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingEmployee) return;
    const ok = await commitEmployeeAssignment(editingEmployee.id, editForm);
    if (ok) {
      setEditingEmployee(null);
    }
  };

  // ── ATTENDANCE DATA RESOLUTION (matches any of emp.id / staffProfileId / employeeDocId / name) ──
  const getAttendanceForEmployee = useCallback(
    (emp: PDFEmployee) => {
      const candidateIds = new Set(
        [emp.id, emp.staffProfileId, emp.employeeDocId]
          .filter((v): v is string => Boolean(v && v.trim()))
          .map((v) => v.trim().toLowerCase())
      );
      const nameLower = emp.name.trim().toLowerCase();

      const matchesEmployee = (attId?: string, attName?: string) => {
        if (attId && candidateIds.has(attId.trim().toLowerCase())) return true;
        if (attName && attName.trim().toLowerCase() === nameLower) return true;
        return false;
      };

      const branchRecords: {
        id: string;
        date: string;
        loginTime: string;
        logoutTime: string;
        gpsLocation: string;
        selfieAvailable: boolean;
        status: string;
      }[] = [];

      branches.forEach((b) => {
        (b.attendanceRecords || []).forEach((att) => {
          if (matchesEmployee(att.employeeId, att.employeeName)) {
            branchRecords.push({
              id: att.id,
              date: 'Today',
              loginTime: att.loginTime,
              logoutTime: att.logoutTime,
              gpsLocation: att.gpsLocation
                ? `${att.gpsLocation.lat.toFixed(4)}° N, ${att.gpsLocation.lng.toFixed(4)}° E • ${att.gpsLocation.address}`
                : 'Not available',
              selfieAvailable: att.selfieVerified,
              status: att.status,
            });
          }
        });
      });

      const allGps = getAllGPSRecords().filter((r: GPSAttendanceRecord) =>
        matchesEmployee(r.employeeId, r.employeeName)
      );

      const formattedGPS = allGps.map((r: GPSAttendanceRecord) => ({
        id: r.id,
        date: r.date,
        loginTime: r.punchInTime
          ? new Date(r.punchInTime).toLocaleTimeString('en-IN', {
              hour: '2-digit',
              minute: '2-digit',
              hour12: true,
            })
          : 'Not available',
        logoutTime: r.punchOutTime
          ? new Date(r.punchOutTime).toLocaleTimeString('en-IN', {
              hour: '2-digit',
              minute: '2-digit',
              hour12: true,
            })
          : 'Not available',
        gpsLocation: r.punchInGPS
          ? `${r.punchInGPS.lat.toFixed(4)}° N, ${r.punchInGPS.lng.toFixed(4)}° E • ${r.punchInGPS.address}`
          : 'Not available',
        selfieAvailable: Boolean(r.punchInSelfie),
        status:
          r.status === 'present'
            ? 'Present'
            : r.isLatePunch || r.status === 'late'
            ? 'Absent (Late Punch)'
            : 'Absent',
      }));

      const combined = [...formattedGPS, ...branchRecords];
      return combined.filter(
        (rec, index, self) => index === self.findIndex((t) => t.id === rec.id)
      );
    },
    [branches]
  );

  const selectedAttendanceRecords = attendanceEmployee
    ? getAttendanceForEmployee(attendanceEmployee)
    : [];
  const latestAttendance = selectedAttendanceRecords[0] || null;
  const activeDeploymentPct =
    kpiStats.total > 0 ? Math.round((kpiStats.active / kpiStats.total) * 100) : 0;

  return (
    <motion.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      className="p-3 sm:p-5 lg:p-6 flex flex-col gap-5 pb-12 font-sans max-w-full text-[#0B1F3A]"
    >
      {/* ── EXECUTIVE BREADCRUMB & HEADER ── */}
      <div className="space-y-3">
        <nav className="flex items-center gap-1.5 flex-wrap" aria-label="Breadcrumb">
          <Link
            to="/dashboard"
            className="text-slate-400 hover:text-[#9A7209] transition-colors p-1 rounded-md hover:bg-slate-100"
            title="Dashboard"
          >
            <Home size={13} />
          </Link>
          <ChevronRight size={12} className="text-slate-300" />
          <Link
            to="/dashboard"
            className="text-xs font-semibold text-slate-500 hover:text-[#0B1F3A] transition-colors px-1.5 py-0.5 rounded hover:bg-slate-100"
          >
            Admin
          </Link>
          <ChevronRight size={12} className="text-slate-300" />
          <span className="text-xs font-bold text-[#0B1F3A] px-2 py-0.5 bg-slate-100/80 rounded-md">
            Employee Management
          </span>
        </nav>

        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-center gap-3.5">
            <div className="w-11 h-11 rounded-2xl bg-[#0B1F3A] border border-[#D4AF37]/40 flex items-center justify-center text-[#D4AF37] shadow-sm shrink-0">
              <Users size={20} />
            </div>
            <div>
              <h1 className="text-2xl font-display font-bold text-[#0B1F3A] tracking-tight leading-tight">
                Employee Management
              </h1>
              <p className="text-xs sm:text-[13px] text-slate-500 mt-0.5">
                Assign roles, branches, and operational status for enrolled employees, and track attendance.
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2.5 flex-wrap">
            <button
              type="button"
              onClick={() => void syncDirectory()}
              disabled={isSyncing}
              className="h-10 px-3.5 rounded-xl bg-white hover:bg-slate-50 text-[#0B1F3A] font-semibold text-xs border border-slate-200/90 shadow-2xs inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-60 whitespace-nowrap transition-colors"
              title="Refresh Employee Directory"
            >
              <RefreshCw size={14} className={`text-[#0B1F3A] ${isSyncing ? 'animate-spin' : ''}`} />
              <span className="hidden sm:inline">{isSyncing ? 'Syncing...' : 'Refresh'}</span>
            </button>
            <button
              type="button"
              onClick={handleOpenAssignModal}
              className="h-10 px-4 rounded-xl bg-gradient-to-b from-[#E5C158] to-[#C9A227] hover:from-[#ECCB69] hover:to-[#D4AF37] text-[#0B1F3A] font-bold text-xs shadow-sm inline-flex items-center gap-2 transition-all active:scale-95 cursor-pointer whitespace-nowrap"
            >
              <UserCog size={15} strokeWidth={2.25} />
              <span>Assign Employee</span>
            </button>
          </div>
        </div>
      </div>

      {/* ── EXECUTIVE KPI SUMMARY RIBBON ── */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        {/* Total Staff */}
        <div className="bg-white rounded-2xl border border-slate-200/90 px-5 py-4 shadow-[0_1px_4px_rgba(11,31,58,0.04)] hover:border-slate-300/90 transition-colors flex flex-col justify-between gap-3">
          <div className="h-8 flex items-center justify-between gap-2">
            <span className="text-[10.5px] font-bold text-slate-500 uppercase tracking-[0.07em]">
              Total Staff
            </span>
            <div className="w-9 h-9 rounded-xl bg-[#FAF8F3] border border-[#E6D5A7] flex items-center justify-center text-[#9A7209] shrink-0">
              <Users size={18} />
            </div>
          </div>
          <div className="flex items-baseline gap-2.5 flex-wrap">
            <span className="font-manrope font-extrabold text-[26px] leading-none text-[#0B1F3A] tabular-nums">
              {kpiStats.total}
            </span>
            <span className="text-[11px] font-semibold px-2 py-0.5 rounded-full bg-[#FAF8F3] text-[#7A5A0B] border border-[#E6D5A7]">
              {branchScopedEmployees.length !== employees.length ? 'Scoped' : 'Company-Wide'}
            </span>
          </div>
          <div className="pt-2.5 border-t border-slate-100 flex items-center gap-1.5 text-[11.5px] text-slate-500 font-medium">
            <span className="w-1.5 h-1.5 rounded-full bg-[#D4AF37] shrink-0" />
            <span className="truncate font-manrope tabular-nums">
              {branchScopedEmployees.length !== employees.length
                ? `of ${employees.length} company-wide`
                : 'Synced company roster'}
            </span>
          </div>
        </div>

        {/* Active Staff */}
        <div className="bg-white rounded-2xl border border-slate-200/90 px-5 py-4 shadow-[0_1px_4px_rgba(11,31,58,0.04)] hover:border-slate-300/90 transition-colors flex flex-col justify-between gap-3">
          <div className="h-8 flex items-center justify-between gap-2">
            <span className="text-[10.5px] font-bold text-slate-500 uppercase tracking-[0.07em]">
              Active Staff
            </span>
            <div className="w-9 h-9 rounded-xl bg-emerald-50 border border-emerald-200/80 flex items-center justify-center text-emerald-700 shrink-0">
              <UserCheck size={18} />
            </div>
          </div>
          <div className="flex items-baseline gap-2.5 flex-wrap">
            <span className="font-manrope font-extrabold text-[26px] leading-none text-[#0B1F3A] tabular-nums">
              {kpiStats.active}
            </span>
            <span className="text-[11px] font-manrope font-semibold tabular-nums px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200/80">
              {activeDeploymentPct}% Active
            </span>
          </div>
          <div className="pt-2.5 border-t border-slate-100 flex items-center gap-1.5 text-[11.5px] text-slate-500 font-medium">
            <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 shrink-0" />
            <span className="truncate">
              {kpiStats.total > 0 ? 'Active operational workforce' : 'No active staff'}
            </span>
          </div>
        </div>

        {/* Suspended / On Hold */}
        <div className="bg-white rounded-2xl border border-slate-200/90 px-5 py-4 shadow-[0_1px_4px_rgba(11,31,58,0.04)] hover:border-slate-300/90 transition-colors flex flex-col justify-between gap-3">
          <div className="h-8 flex items-center justify-between gap-2">
            <span className="text-[10.5px] font-bold text-slate-500 uppercase tracking-[0.07em]">
              Suspended / On Hold
            </span>
            <div className="w-9 h-9 rounded-xl bg-amber-50 border border-amber-200/80 flex items-center justify-center text-amber-700 shrink-0">
              <PauseCircle size={18} />
            </div>
          </div>
          <div className="flex items-baseline gap-2.5 flex-wrap">
            <span
              className={`font-manrope font-extrabold text-[26px] leading-none tabular-nums ${
                kpiStats.suspended > 0 ? 'text-amber-700' : 'text-[#0B1F3A]'
              }`}
            >
              {kpiStats.suspended}
            </span>
            <span
              className={`text-[11px] font-semibold px-2 py-0.5 rounded-full border ${
                kpiStats.suspended === 0
                  ? 'bg-slate-50 text-slate-600 border-slate-200/80'
                  : 'bg-amber-50 text-amber-700 border-amber-200/80'
              }`}
            >
              {kpiStats.suspended === 0 ? 'Clear' : 'On Hold'}
            </span>
          </div>
          <div className="pt-2.5 border-t border-slate-100 flex items-center gap-1.5 text-[11.5px] text-slate-500 font-medium">
            <span
              className={`w-1.5 h-1.5 rounded-full shrink-0 ${
                kpiStats.suspended > 0 ? 'bg-amber-500' : 'bg-slate-400'
              }`}
            />
            <span className="truncate font-manrope tabular-nums">
              {kpiStats.relieved > 0
                ? `${kpiStats.relieved} relieved archive`
                : 'Access temporarily held'}
            </span>
          </div>
        </div>

        {/* Assigned Branches */}
        <div className="bg-white rounded-2xl border border-slate-200/90 px-5 py-4 shadow-[0_1px_4px_rgba(11,31,58,0.04)] hover:border-slate-300/90 transition-colors flex flex-col justify-between gap-3">
          <div className="h-8 flex items-center justify-between gap-2">
            <span className="text-[10.5px] font-bold text-slate-500 uppercase tracking-[0.07em]">
              Assigned Branches
            </span>
            <div className="w-9 h-9 rounded-xl bg-slate-100 border border-slate-200/90 flex items-center justify-center text-[#0B1F3A] shrink-0">
              <Building2 size={18} />
            </div>
          </div>
          <div className="flex items-baseline gap-2.5 flex-wrap">
            <span className="font-manrope font-extrabold text-[26px] leading-none text-[#0B1F3A] tabular-nums">
              {kpiStats.activeBranchesCount}
            </span>
            <span className="text-[11px] font-semibold px-2 py-0.5 rounded-full bg-slate-100 text-[#0B1F3A] border border-slate-200/90">
              Coverage
            </span>
          </div>
          <div className="pt-2.5 border-t border-slate-100 flex items-center gap-1.5 text-[11.5px] text-slate-500 font-medium">
            <span className="w-1.5 h-1.5 rounded-full bg-[#0B1F3A] shrink-0" />
            <span className="truncate font-manrope tabular-nums">
              {kpiStats.hqInScopeCount > 0
                ? `+ ${kpiStats.hqInScopeCount} Corporate HQ`
                : `Across ${branches.length} ${branches.length === 1 ? 'branch' : 'branches'}`}
            </span>
          </div>
        </div>
      </div>

      {/* ── UNIFIED SEARCH, BRANCH CONTEXT & ROLE/STATUS FILTERS ── */}
      <div className="bg-white rounded-2xl border border-slate-200/90 p-4 sm:p-5 shadow-xs flex flex-col gap-3.5">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          {/* Search Input */}
          <div className="relative flex-1 min-w-[220px]">
            <Search size={15} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search by employee name, ID, @username, phone, role, or branch..."
              className="h-10 w-full pl-9 pr-9 rounded-xl bg-slate-50/60 focus:bg-white border border-slate-200/90 focus:border-[#D4AF37] focus:ring-2 focus:ring-[#D4AF37]/15 text-xs font-medium text-[#0B1F3A] placeholder:text-slate-400 focus:outline-none transition-all"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => setSearchQuery('')}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 rounded-md text-slate-400 hover:text-[#0B1F3A] hover:bg-slate-200/60 cursor-pointer"
                title="Clear search"
              >
                <X size={13} />
              </button>
            )}
          </div>

          {/* Branch Context Selector + Status Pills */}
          <div className="flex flex-wrap items-center gap-2.5">
            <div className="flex items-center gap-2">
              <Filter size={14} className="text-[#9A7209] shrink-0" />
              <div className="relative min-w-[230px] sm:min-w-[260px]">
                <select
                  value={branchDropdownValue}
                  onChange={(e) => handleBranchDropdownChange(e.target.value)}
                  className="h-10 w-full appearance-none pl-3.5 pr-9 rounded-xl bg-slate-50/60 hover:bg-white border border-slate-200/90 focus:border-[#D4AF37] focus:ring-2 focus:ring-[#D4AF37]/15 text-xs font-semibold text-[#0B1F3A] cursor-pointer focus:outline-none transition-all"
                >
                  <option value="">All Branches ({employees.length} Total Employees)</option>
                  {branches.map((b) => {
                    const count = employees.filter((e) => doesEmployeeMatchBranch(e, b)).length;
                    return (
                      <option key={b.id} value={b.id}>
                        {b.name} ({count} {count === 1 ? 'Employee' : 'Employees'})
                      </option>
                    );
                  })}
                  {corporateHQCount > 0 && (
                    <option value={CORPORATE_HQ_FILTER}>
                      Corporate HQ / All Branches ({corporateHQCount} {corporateHQCount === 1 ? 'Employee' : 'Employees'})
                    </option>
                  )}
                </select>
                <ChevronDown
                  size={14}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none"
                />
              </div>
            </div>

            {/* Status Filter Pills */}
            <div className="inline-flex items-center gap-1 p-1 rounded-xl bg-slate-100/80 border border-slate-200/80">
              <button
                type="button"
                onClick={() => setStatusFilter('all')}
                className={`h-8 px-3 rounded-lg text-xs font-semibold whitespace-nowrap inline-flex items-center gap-1 transition-all cursor-pointer ${
                  statusFilter === 'all'
                    ? 'bg-[#0B1F3A] text-white shadow-xs'
                    : 'text-slate-600 hover:text-[#0B1F3A] hover:bg-white/60'
                }`}
              >
                <span>All</span>
                <span className="font-manrope tabular-nums">({kpiStats.total})</span>
              </button>
              <button
                type="button"
                onClick={() => setStatusFilter('active')}
                className={`h-8 px-3 rounded-lg text-xs font-semibold whitespace-nowrap inline-flex items-center gap-1.5 transition-all cursor-pointer ${
                  statusFilter === 'active'
                    ? 'bg-emerald-600 text-white shadow-xs'
                    : 'text-slate-600 hover:text-emerald-700 hover:bg-white/60'
                }`}
              >
                <span className={`w-1.5 h-1.5 rounded-full ${statusFilter === 'active' ? 'bg-white' : 'bg-emerald-500'}`} />
                <span>Active</span>
                <span className="font-manrope tabular-nums">({kpiStats.active})</span>
              </button>
              <button
                type="button"
                onClick={() => setStatusFilter('suspended')}
                className={`h-8 px-3 rounded-lg text-xs font-semibold whitespace-nowrap inline-flex items-center gap-1.5 transition-all cursor-pointer ${
                  statusFilter === 'suspended'
                    ? 'bg-amber-600 text-white shadow-xs'
                    : 'text-slate-600 hover:text-amber-700 hover:bg-white/60'
                }`}
              >
                <span className={`w-1.5 h-1.5 rounded-full ${statusFilter === 'suspended' ? 'bg-white' : 'bg-amber-500'}`} />
                <span>Suspended</span>
                <span className="font-manrope tabular-nums">({kpiStats.suspended})</span>
              </button>
              {kpiStats.relieved > 0 && (
                <button
                  type="button"
                  onClick={() => setStatusFilter('relieved')}
                  className={`h-8 px-3 rounded-lg text-xs font-semibold whitespace-nowrap inline-flex items-center gap-1 transition-all cursor-pointer ${
                    statusFilter === 'relieved'
                      ? 'bg-slate-700 text-white shadow-xs'
                      : 'text-slate-600 hover:text-slate-800 hover:bg-white/60'
                  }`}
                >
                  <span>Relieved</span>
                  <span className="font-manrope tabular-nums">({kpiStats.relieved})</span>
                </button>
              )}
            </div>
          </div>
        </div>

        {/* Role Filter Pills + Reset Action */}
        <div className="flex flex-wrap items-center justify-between gap-2 pt-3 border-t border-slate-100">
          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              onClick={() => setRoleFilter('all')}
              className={`h-8 px-3 rounded-xl text-xs font-semibold whitespace-nowrap inline-flex items-center gap-1 transition-all cursor-pointer border ${
                roleFilter === 'all'
                  ? 'bg-[#0B1F3A] text-white border-[#0B1F3A] shadow-xs'
                  : 'bg-slate-50 text-slate-600 border-slate-200/90 hover:bg-slate-100 hover:text-[#0B1F3A]'
              }`}
            >
              <span>All Roles</span>
              <span className="font-manrope tabular-nums">({branchScopedEmployees.length})</span>
            </button>
            {visibleDirectoryRoles.map((r) => {
              const count = roleCounts[r.value] || 0;
              const isSelected = roleFilter === r.value;
              const badgeMeta = ROLE_BADGE_META[r.value];
              return (
                <button
                  key={r.value}
                  type="button"
                  onClick={() => setRoleFilter(isSelected ? 'all' : r.value)}
                  className={`h-8 px-3 rounded-xl text-xs font-semibold whitespace-nowrap inline-flex items-center gap-1.5 transition-all cursor-pointer border ${
                    isSelected
                      ? `${badgeMeta.badgeClass} ring-2 ring-[#D4AF37]/40 shadow-xs`
                      : 'bg-white text-slate-600 border-slate-200/90 hover:bg-slate-50 hover:text-[#0B1F3A]'
                  }`}
                >
                  <RoleBadgeIcon role={r.value} size={12} />
                  <span>{badgeMeta.shortLabel}</span>
                  <span className="text-[11px] font-manrope tabular-nums opacity-80">({count})</span>
                </button>
              );
            })}
          </div>

          {hasActiveFilters && (
            <button
              type="button"
              onClick={resetAllFilters}
              className="h-8 px-3 rounded-lg bg-[#FAF8F3] hover:bg-[#F4ECD6] text-[#7A5A0B] border border-[#E6D5A7] text-xs font-semibold inline-flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap"
            >
              <RotateCcw size={12} />
              <span>Reset Filters</span>
            </button>
          )}
        </div>
      </div>

      {/* ── MAIN EMPLOYEE DIRECTORY TABLE ── */}
      <div className="bg-white rounded-2xl border border-slate-200/90 shadow-xs overflow-hidden">
        {/* Table Header Bar */}
        <div className="bg-gradient-to-r from-[#0B1F3A] via-[#12294A] to-[#19355E] border-b border-white/10 px-5 sm:px-6 py-4 flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-3">
            <h2 className="text-sm font-display font-bold text-white tracking-wide uppercase">
              Employee Directory
            </h2>
            {isSyncing && (
              <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-white/10 border border-white/15 text-[11px] text-[#D4AF37] font-medium">
                <Loader2 size={11} className="animate-spin" />
                <span>Syncing</span>
              </span>
            )}
          </div>
          <span className="px-2.5 py-0.5 rounded-full bg-white/10 border border-white/15 text-xs text-slate-200 font-manrope font-semibold tabular-nums">
            {displayedEmployees.length === employees.length
              ? `${employees.length} ${employees.length === 1 ? 'Employee' : 'Employees'}`
              : `Showing ${displayedEmployees.length} of ${employees.length} Employees`}
          </span>
        </div>

        {/* Table Content */}
        <div className="overflow-x-auto w-full custom-scrollbar">
          {displayedEmployees.length === 0 ? (
            <div className="p-12 text-center flex flex-col items-center justify-center">
              <div className="w-12 h-12 rounded-2xl bg-[#FAF8F3] border border-[#E6D5A7] flex items-center justify-center text-[#9A7209] mb-3">
                <User size={22} />
              </div>
              <h3 className="text-sm font-display font-bold text-[#0B1F3A]">
                No matching employees found
              </h3>
              <p className="text-xs text-slate-500 max-w-sm mt-1 mb-4">
                {hasActiveFilters
                  ? 'No staff members match the active branch, role, status, or search filter.'
                  : 'No employee records are currently registered in the directory.'}
              </p>
              {hasActiveFilters ? (
                <button
                  type="button"
                  onClick={resetAllFilters}
                  className="h-9 px-4 rounded-xl bg-white hover:bg-slate-50 text-[#0B1F3A] font-semibold text-xs transition-colors border border-slate-200/90 shadow-2xs inline-flex items-center gap-2 cursor-pointer"
                >
                  <RotateCcw size={13} />
                  <span>Clear Filters</span>
                </button>
              ) : isAdminActor ? (
                <button
                  type="button"
                  onClick={() => navigate('/admin/staff-profiles')}
                  className="h-9 px-4 rounded-xl bg-gradient-to-b from-[#E5C158] to-[#C9A227] hover:from-[#ECCB69] hover:to-[#D4AF37] text-[#0B1F3A] font-bold text-xs transition-all shadow-sm inline-flex items-center gap-2 cursor-pointer"
                >
                  <UserPlus size={14} />
                  <span>Enroll Staff in Staff Profiles</span>
                </button>
              ) : (
                <div className="inline-flex items-center gap-2 px-3.5 py-2 rounded-xl bg-[#FAF8F3] border border-[#E6D5A7] text-[#7A5A0B] text-xs font-medium">
                  <AlertCircle size={14} className="shrink-0" />
                  <span>Employees must be enrolled by an Admin before branch &amp; role assignment.</span>
                </div>
              )}
            </div>
          ) : (
            <table className="w-full text-left text-xs border-collapse font-sans min-w-[820px]">
              <thead>
                <tr className="bg-[#FAF8F3] border-b border-[#E6D5A7]/60 text-[#7A5A0B] font-semibold text-[10.5px] uppercase tracking-[0.06em]">
                  <th className="py-3.5 px-5 text-left whitespace-nowrap">Employee</th>
                  <th className="py-3.5 px-3 text-left whitespace-nowrap">Role</th>
                  <th className="py-3.5 px-3 text-left whitespace-nowrap">Branch</th>
                  <th className="py-3.5 px-3 text-left whitespace-nowrap">Contact</th>
                  <th className="py-3.5 px-3 text-center whitespace-nowrap">Status</th>
                  <th className="py-3.5 px-5 text-right whitespace-nowrap">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {displayedEmployees.map((emp, idx) => {
                  const roleLabel = PDF_ROLE_LABELS[emp.role] || emp.role;
                  const roleMeta = ROLE_BADGE_META[emp.role] || ROLE_BADGE_META.collection_agent;
                  const branchName = resolveBranchName(emp);
                  const isHQ = isCorporateHQBranchName(branchName);
                  const statusStyle = getStatusBadgeClasses(emp.status);

                  return (
                    <tr
                      key={emp.id}
                      className={`transition-colors ${
                        idx % 2 === 1 ? 'bg-slate-50/35 hover:bg-[#FAF8F3]/60' : 'bg-white hover:bg-[#FAF8F3]/60'
                      }`}
                    >
                      {/* 1. EMPLOYEE (Avatar + Name + Single-line EMP ID & @username) */}
                      <td className="py-3.5 px-5 text-left">
                        <div className="flex items-center gap-3">
                          <div className="w-9 h-9 rounded-xl bg-[#0B1F3A] text-[#D4AF37] font-bold text-xs flex items-center justify-center shrink-0 border border-[#D4AF37]/30 shadow-2xs">
                            {getInitials(emp.name)}
                          </div>
                          <div className="min-w-0">
                            <div
                              className="font-jakarta font-bold text-[#0B1F3A] text-[13px] truncate max-w-[180px]"
                              title={emp.name}
                            >
                              {emp.name}
                            </div>
                            <div className="flex items-center gap-1.5 mt-0.5 flex-nowrap max-w-[195px]">
                              <span className="shrink-0 text-[10.5px] text-[#0B1F3A] font-manrope font-semibold tabular-nums bg-slate-100 px-1.5 py-0.5 rounded-md border border-slate-200/90">
                                {emp.id}
                              </span>
                              {emp.username && (
                                <span
                                  className="text-[11px] text-slate-500 font-medium truncate"
                                  title={`@${emp.username}`}
                                >
                                  @{emp.username}
                                </span>
                              )}
                            </div>
                          </div>
                        </div>
                      </td>

                      {/* 2. ROLE (Compact Institutional Badge) */}
                      <td className="py-3.5 px-3 text-left whitespace-nowrap">
                        <span
                          className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11.5px] font-semibold whitespace-nowrap ${roleMeta.badgeClass}`}
                          title={roleLabel}
                        >
                          <RoleBadgeIcon role={emp.role} size={12} />
                          <span>{roleMeta.shortLabel}</span>
                        </span>
                      </td>

                      {/* 3. BRANCH */}
                      <td className="py-3.5 px-3 text-left whitespace-nowrap">
                        <div className="inline-flex items-center gap-1.5 text-xs font-medium text-[#0B1F3A]">
                          {isHQ ? (
                            <Building2 size={13} className="text-[#9A7209] shrink-0" />
                          ) : (
                            <MapPin size={13} className="text-[#9A7209] shrink-0" />
                          )}
                          <span className="truncate max-w-[155px]" title={branchName}>
                            {branchName}
                          </span>
                        </div>
                      </td>

                      {/* 4. CONTACT */}
                      <td className="py-3.5 px-3 text-left">
                        {emp.phone || emp.email ? (
                          <div className="flex flex-col gap-0.5">
                            {emp.phone && (
                              <span className="inline-flex items-center gap-1.5 font-manrope font-semibold tabular-nums text-xs text-[#0B1F3A] whitespace-nowrap">
                                <Phone size={11} className="text-slate-400 shrink-0" />
                                <span>{emp.phone}</span>
                              </span>
                            )}
                            {emp.email && (
                              <span
                                className="inline-flex items-center gap-1.5 text-[11px] text-slate-500 truncate max-w-[175px]"
                                title={emp.email}
                              >
                                <Mail size={11} className="text-slate-400 shrink-0" />
                                <span className="truncate">{emp.email}</span>
                              </span>
                            )}
                          </div>
                        ) : (
                          <span className="text-[11px] text-slate-400 italic">Not listed</span>
                        )}
                      </td>

                      {/* 5. STATUS */}
                      <td className="py-3.5 px-3 text-center whitespace-nowrap">
                        <span
                          className={`whitespace-nowrap inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-semibold ${statusStyle.pill}`}
                        >
                          <span className={`w-1.5 h-1.5 rounded-full ${statusStyle.dot}`} />
                          <span>{formatStatusLabel(emp.status)}</span>
                        </span>
                      </td>

                      {/* 6. ACTIONS (View Profile/Attendance + Role/Branch Assign for applicable employees) */}
                      <td className="py-3.5 px-5 text-right whitespace-nowrap">
                        <div className="inline-flex items-center justify-end gap-1.5">
                          <button
                            type="button"
                            onClick={() => setAttendanceEmployee(emp)}
                            className="h-8 px-2.5 rounded-lg bg-white hover:bg-[#FAF8F3] text-[#0B1F3A] text-xs font-semibold border border-slate-200/90 hover:border-[#E6D5A7] shadow-2xs inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer transition-colors"
                            title={
                              isAdminOrSuperAdminRole(emp.role)
                                ? `View Profile details for ${emp.name}`
                                : `View Attendance details for ${emp.name}`
                            }
                          >
                            <Calendar size={13} className="text-[#9A7209]" />
                            <span>View</span>
                          </button>
                          {!isAdminOrSuperAdminRole(emp.role) && (
                            <button
                              type="button"
                              onClick={() => handleOpenRowAssign(emp)}
                              className="h-8 px-2.5 rounded-lg bg-[#0B1F3A] hover:bg-[#132F58] text-white text-xs font-semibold shadow-2xs inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer transition-colors"
                              title={`Assign role & branch for ${emp.name}`}
                            >
                              <UserCog size={13} className="text-[#D4AF37]" />
                              <span>Assign</span>
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          )}
        </div>

        {/* Table Footer */}
        {displayedEmployees.length > 0 && (
          <div className="px-6 py-3 bg-[#FAF8F3]/60 border-t border-slate-100 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500">
            <span>
              Showing{' '}
              <span className="font-manrope font-bold text-[#0B1F3A] tabular-nums">
                {displayedEmployees.length}
              </span>{' '}
              of{' '}
              <span className="font-manrope font-bold text-[#0B1F3A] tabular-nums">
                {employees.length}
              </span>{' '}
              enrolled employees
            </span>
            <span>
              Active:{' '}
              <span className="font-manrope font-semibold text-emerald-700 tabular-nums">
                {kpiStats.active}
              </span>{' '}
              &bull; Suspended:{' '}
              <span className="font-manrope font-semibold text-amber-700 tabular-nums">
                {kpiStats.suspended}
              </span>
              {kpiStats.relieved > 0 && (
                <>
                  {' '}
                  &bull; Relieved:{' '}
                  <span className="font-manrope font-semibold text-slate-700 tabular-nums">
                    {kpiStats.relieved}
                  </span>
                </>
              )}
            </span>
          </div>
        )}
      </div>

      {/* ════════════════════════════════════════════════ */}
      {/* MODAL 1: ASSIGN ENROLLED EMPLOYEE (NO DUMMY TEXT) */}
      {/* ════════════════════════════════════════════════ */}
      {typeof document !== 'undefined' && createPortal(
        <AnimatePresence>
          {showAssignModal && (
            <div
              onClick={() => {
                if (!isSavingAssignRef.current) setShowAssignModal(false);
              }}
              className="fixed inset-0 z-[100] flex items-center justify-center p-3 sm:p-4 bg-slate-950/65 backdrop-blur-sm cursor-pointer font-sans"
            >
              <motion.div
                onClick={(e) => e.stopPropagation()}
                initial={{ scale: 0.95, opacity: 0 }}
                animate={{ scale: 1, opacity: 1 }}
                exit={{ scale: 0.95, opacity: 0 }}
                className="bg-white rounded-2xl border border-slate-200/90 w-[min(95vw,580px)] max-h-[90dvh] flex flex-col overflow-hidden shadow-2xl relative font-sans cursor-default"
              >
                {/* Header */}
                <div className="bg-gradient-to-r from-[#0B1F3A] via-[#12294A] to-[#19355E] border-b-2 border-[#D4AF37]/75 px-5 sm:px-6 py-4 flex items-center justify-between text-white shrink-0">
                  <div className="flex items-center gap-2.5 min-w-0">
                    <div className="min-w-0">
                      <h3 className="text-sm font-display font-bold text-white uppercase tracking-wider truncate">
                        Assign Enrolled Employee
                      </h3>
                      <p className="text-[11px] text-slate-300 mt-0.5 truncate">
                        Select a verified enrolled employee to assign role, branch &amp; status.
                      </p>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => setShowAssignModal(false)}
                    disabled={isSavingAssign}
                    className="p-1 rounded-lg text-slate-300 hover:text-white hover:bg-white/10 transition-colors min-h-[36px] min-w-[36px] flex items-center justify-center cursor-pointer disabled:opacity-40 shrink-0"
                    aria-label="Close modal"
                  >
                    <X size={18} />
                  </button>
                </div>

                {/* Form */}
                <form
                  onSubmit={handleAssignModalSubmit}
                  className="p-5 sm:p-6 space-y-4 overflow-y-auto custom-scrollbar flex-1 text-xs font-sans"
                >
                  {!selectedAssignEmployee || isAdminOrSuperAdminRole(selectedAssignEmployee.role) ? (
                    <div className="space-y-3">
                      <div className="flex items-center justify-between gap-2">
                        <label className="text-[11px] font-semibold text-slate-600 uppercase tracking-wider">
                          Select Enrolled Employee *
                        </label>
                        <span className="px-2.5 py-0.5 rounded-full bg-[#FAF8F3] border border-[#E6D5A7] text-[10.5px] font-manrope font-semibold tabular-nums text-[#7A5A0B]">
                          {assignableCandidates.length} Enrolled
                        </span>
                      </div>

                      {/* Picker Search */}
                      <div className="relative">
                        <Search
                          size={14}
                          className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none"
                        />
                        <input
                          type="text"
                          value={assignSearch}
                          onChange={(e) => setAssignSearch(e.target.value)}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter') e.preventDefault();
                          }}
                          placeholder="Search enrolled employees by name, ID, @username, or mobile..."
                          className="h-10 w-full pl-9 pr-9 rounded-xl bg-slate-50/60 focus:bg-white border border-slate-200/90 focus:border-[#D4AF37] focus:ring-2 focus:ring-[#D4AF37]/15 text-xs font-medium text-[#0B1F3A] placeholder:text-slate-400 focus:outline-none transition-all"
                        />
                        {assignSearch && (
                          <button
                            type="button"
                            onClick={() => setAssignSearch('')}
                            className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 rounded text-slate-400 hover:text-[#0B1F3A] cursor-pointer"
                            title="Clear search"
                          >
                            <X size={12} />
                          </button>
                        )}
                      </div>

                      {/* Scrollable Enrolled Directory Picker */}
                      {assignableCandidates.length === 0 ? (
                        <div className="p-5 rounded-xl bg-[#FAF8F3] border border-[#E6D5A7] text-center space-y-3">
                          <div className="flex items-center justify-center gap-2 text-[#7A5A0B] font-bold text-xs">
                            <AlertCircle size={16} />
                            <span>No enrolled employee matches this search</span>
                          </div>
                          <p className="text-[11px] text-slate-600 max-w-md mx-auto">
                            Only previously or newly enrolled employees can be assigned a role and
                            branch here. Un-enrolled names cannot be added directly.
                          </p>
                          {isAdminActor && (
                            <div className="flex flex-wrap items-center justify-center gap-2 pt-1">
                              <button
                                type="button"
                                onClick={() => {
                                  setShowAssignModal(false);
                                  navigate('/admin/staff-profiles');
                                }}
                                className="h-8 inline-flex items-center gap-1.5 px-3 rounded-lg bg-[#0B1F3A] hover:bg-[#132F58] text-white font-semibold text-[11px] cursor-pointer transition-colors"
                              >
                                <UserPlus size={12} className="text-[#D4AF37]" />
                                <span>Staff Profile Management</span>
                              </button>
                              <button
                                type="button"
                                onClick={() => {
                                  setShowAssignModal(false);
                                  navigate('/admin/roles-permissions');
                                }}
                                className="h-8 inline-flex items-center gap-1.5 px-3 rounded-lg bg-white hover:bg-slate-50 text-[#0B1F3A] border border-slate-200/90 font-semibold text-[11px] cursor-pointer transition-colors"
                              >
                                <ShieldCheck size={12} className="text-[#9A7209]" />
                                <span>Roles &amp; Permissions</span>
                              </button>
                            </div>
                          )}
                        </div>
                      ) : (
                        <div className="max-h-60 overflow-y-auto custom-scrollbar rounded-xl border border-slate-200/90 divide-y divide-slate-100 bg-white">
                          {assignableCandidates.map((cand) => {
                            const roleMeta =
                              ROLE_BADGE_META[cand.role] || ROLE_BADGE_META.collection_agent;
                            const candBranch = resolveBranchName(cand);
                            return (
                              <button
                                key={cand.id}
                                type="button"
                                onClick={() => handleSelectEnrolledCandidate(cand)}
                                className="w-full px-3.5 py-2.5 flex items-center justify-between gap-3 text-left hover:bg-[#FAF8F3]/70 transition-colors cursor-pointer group"
                              >
                                <div className="flex items-center gap-3 min-w-0">
                                  <div className="w-9 h-9 rounded-xl bg-[#0B1F3A] text-[#D4AF37] font-bold text-xs flex items-center justify-center shrink-0 border border-[#D4AF37]/30">
                                    {getInitials(cand.name)}
                                  </div>
                                  <div className="min-w-0">
                                    <div className="flex flex-wrap items-center gap-1.5">
                                      <span className="font-display font-bold text-xs text-[#0B1F3A] truncate">
                                        {cand.name}
                                      </span>
                                      {cand.isRecentlyEnrolled && (
                                        <span className="px-1.5 py-0.5 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200 text-[9.5px] font-bold uppercase tracking-wide">
                                          New
                                        </span>
                                      )}
                                    </div>
                                    <div className="flex flex-wrap items-center gap-1.5 text-[10.5px] text-slate-500 mt-0.5">
                                      <span className="font-manrope font-semibold tabular-nums text-[#0B1F3A]">{cand.id}</span>
                                      {cand.username && <span>&bull; @{cand.username}</span>}
                                      <span>&bull; {candBranch}</span>
                                    </div>
                                  </div>
                                </div>

                                <div className="flex items-center gap-2 shrink-0">
                                  <span
                                    className={`hidden sm:inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-semibold whitespace-nowrap ${roleMeta.badgeClass}`}
                                  >
                                    <RoleBadgeIcon role={cand.role} size={10} />
                                    <span>{roleMeta.shortLabel}</span>
                                  </span>
                                  <span className="px-2.5 py-1 rounded-lg bg-[#FAF8F3] border border-[#E6D5A7]/80 group-hover:bg-[#0B1F3A] group-hover:border-[#0B1F3A] text-[#7A5A0B] group-hover:text-white text-[10.5px] font-semibold transition-colors">
                                    Select
                                  </span>
                                </div>
                              </button>
                            );
                          })}
                        </div>
                      )}
                    </div>
                  ) : (
                    <div className="space-y-4">
                      <div>
                        <div className="text-[11px] font-semibold text-slate-500 uppercase tracking-wider mb-1.5">
                          Verified Enrolled Employee
                        </div>
                        <VerifiedEnrolledCard
                          employee={selectedAssignEmployee}
                          currentBranchLabel={resolveBranchName(selectedAssignEmployee)}
                          onChangeEmployee={() => setSelectedAssignId('')}
                        />
                      </div>

                      <AssignmentControls
                        form={assignForm}
                        onChange={setAssignForm}
                        targetEmployee={selectedAssignEmployee}
                        currentActorRole={currentActorRole}
                        assignableRoles={assignableRoles}
                        branches={branches}
                        resolveBranchName={resolveBranchName}
                      />
                    </div>
                  )}

                  {/* Footer */}
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-4 border-t border-slate-100">
                    <div>
                      {isAdminActor && (
                        <button
                          type="button"
                          onClick={() => {
                            setShowAssignModal(false);
                            navigate('/admin/staff-profiles');
                          }}
                          className="text-[11px] font-semibold text-[#7A5A0B] hover:text-[#0B1F3A] hover:underline underline-offset-2 cursor-pointer"
                        >
                          Need to enroll a new employee? Open Staff Profiles &rarr;
                        </button>
                      )}
                    </div>
                    <div className="flex items-center justify-end gap-2.5">
                      <button
                        type="button"
                        onClick={() => setShowAssignModal(false)}
                        disabled={isSavingAssign}
                        className="h-10 px-4 rounded-xl bg-white hover:bg-slate-50 text-[#0B1F3A] font-semibold border border-slate-200/90 cursor-pointer transition-colors disabled:opacity-50"
                      >
                        Cancel
                      </button>
                      <button
                        type="submit"
                        disabled={
                          !selectedAssignEmployee ||
                          isAdminOrSuperAdminRole(selectedAssignEmployee.role) ||
                          isSavingAssign
                        }
                        className="h-10 inline-flex items-center justify-center gap-2 px-5 rounded-xl bg-gradient-to-b from-[#E5C158] to-[#C9A227] hover:from-[#ECCB69] hover:to-[#D4AF37] text-[#0B1F3A] font-bold text-xs shadow-sm cursor-pointer transition-all disabled:opacity-50 disabled:cursor-not-allowed"
                      >
                        {isSavingAssign && (
                          <Loader2 size={14} className="animate-spin text-[#0B1F3A]" />
                        )}
                        <span>{isSavingAssign ? 'Saving...' : 'Save Assignment'}</span>
                      </button>
                    </div>
                  </div>
                </form>
              </motion.div>
            </div>
          )}
        </AnimatePresence>,
        document.body
      )}

      {/* ════════════════════════════════════════════════ */}
      {/* MODAL 2: ASSIGN / UPDATE ROLE & BRANCH FOR ROW   */}
      {/* ════════════════════════════════════════════════ */}
      {typeof document !== 'undefined' && createPortal(
        <AnimatePresence>
          {editingEmployee && !isAdminOrSuperAdminRole(editingEmployee.role) && (
            <div
              onClick={() => {
                if (!isSavingAssignRef.current) setEditingEmployee(null);
              }}
              className="fixed inset-0 z-[100] flex items-center justify-center p-3 sm:p-4 bg-slate-950/65 backdrop-blur-sm cursor-pointer font-sans"
            >
              <motion.div
                onClick={(e) => e.stopPropagation()}
                initial={{ scale: 0.95, opacity: 0 }}
                animate={{ scale: 1, opacity: 1 }}
                exit={{ scale: 0.95, opacity: 0 }}
                className="bg-white rounded-2xl border border-slate-200/90 w-[min(95vw,540px)] max-h-[90dvh] flex flex-col overflow-hidden shadow-2xl relative font-sans cursor-default"
              >
                {/* Header */}
                <div className="bg-gradient-to-r from-[#0B1F3A] via-[#12294A] to-[#19355E] border-b-2 border-[#D4AF37]/75 px-5 sm:px-6 py-4 flex items-center justify-between text-white shrink-0">
                  <div className="flex items-center gap-2.5 min-w-0">
                    <h3 className="text-sm font-display font-bold text-white uppercase tracking-wider truncate">
                      Assign Role &amp; Branch: {editingEmployee.name}
                    </h3>
                  </div>
                  <button
                    type="button"
                    onClick={() => setEditingEmployee(null)}
                    disabled={isSavingAssign}
                    className="p-1 rounded-lg text-slate-300 hover:text-white hover:bg-white/10 transition-colors min-h-[36px] min-w-[36px] flex items-center justify-center cursor-pointer disabled:opacity-40 shrink-0"
                    aria-label="Close modal"
                  >
                    <X size={18} />
                  </button>
                </div>

                {/* Form */}
                <form
                  onSubmit={handleRowAssignSubmit}
                  className="p-5 sm:p-6 space-y-4 overflow-y-auto custom-scrollbar flex-1 text-xs font-sans"
                >
                  <VerifiedEnrolledCard
                    employee={editingEmployee}
                    currentBranchLabel={resolveBranchName(editingEmployee)}
                  />

                  {editingEmployee.status === 'RELIEVED (INACTIVE)' && (
                    <div className="p-3 rounded-xl bg-[#FAF8F3] border border-[#E6D5A7] text-[#7A5A0B] text-[11px] flex items-center gap-2">
                      <AlertCircle size={14} className="shrink-0" />
                      <span>
                        Exit clearance finalized for this relieved employee. Role &amp; branch
                        assignment is locked.
                      </span>
                    </div>
                  )}

                  <AssignmentControls
                    form={editForm}
                    onChange={setEditForm}
                    targetEmployee={editingEmployee}
                    currentActorRole={currentActorRole}
                    assignableRoles={assignableRoles}
                    branches={branches}
                    resolveBranchName={resolveBranchName}
                    locked={editingEmployee.status === 'RELIEVED (INACTIVE)'}
                  />

                  {/* Footer */}
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-4 border-t border-slate-100">
                    <div>
                      {isAdminActor && (
                        <button
                          type="button"
                          onClick={() => {
                            setEditingEmployee(null);
                            navigate('/admin/staff-profiles');
                          }}
                          className="text-[11px] font-semibold text-[#7A5A0B] hover:text-[#0B1F3A] hover:underline underline-offset-2 cursor-pointer"
                        >
                          Edit profile details in Staff Profiles &rarr;
                        </button>
                      )}
                    </div>
                    <div className="flex items-center justify-end gap-2.5">
                      <button
                        type="button"
                        onClick={() => setEditingEmployee(null)}
                        disabled={isSavingAssign}
                        className="h-10 px-4 rounded-xl bg-white hover:bg-slate-50 text-[#0B1F3A] font-semibold border border-slate-200/90 cursor-pointer transition-colors disabled:opacity-50"
                      >
                        {editingEmployee.status === 'RELIEVED (INACTIVE)' ? 'Close' : 'Cancel'}
                      </button>
                      {editingEmployee.status !== 'RELIEVED (INACTIVE)' && (
                        <button
                          type="submit"
                          disabled={isSavingAssign}
                          className="h-10 inline-flex items-center justify-center gap-2 px-5 rounded-xl bg-gradient-to-b from-[#E5C158] to-[#C9A227] hover:from-[#ECCB69] hover:to-[#D4AF37] text-[#0B1F3A] font-bold text-xs shadow-sm cursor-pointer transition-all disabled:opacity-70"
                        >
                          {isSavingAssign && (
                            <Loader2 size={14} className="animate-spin text-[#0B1F3A]" />
                          )}
                          <span>{isSavingAssign ? 'Saving...' : 'Save Assignment'}</span>
                        </button>
                      )}
                    </div>
                  </div>
                </form>
              </motion.div>
            </div>
          )}
        </AnimatePresence>,
        document.body
      )}

      {/* ════════════════════════════════════════════════ */}
      {/* MODAL 3: ATTENDANCE DETAILS                      */}
      {/* ════════════════════════════════════════════════ */}
      {typeof document !== 'undefined' && createPortal(
        <AnimatePresence>
          {attendanceEmployee && (
            <div
              onClick={() => setAttendanceEmployee(null)}
              className="fixed inset-0 z-[100] flex items-center justify-center p-3 sm:p-4 bg-slate-950/65 backdrop-blur-sm cursor-pointer font-sans"
            >
              <motion.div
                onClick={(e) => e.stopPropagation()}
                initial={{ scale: 0.95, opacity: 0 }}
                animate={{ scale: 1, opacity: 1 }}
                exit={{ scale: 0.95, opacity: 0 }}
                className="bg-white rounded-2xl border border-slate-200/90 w-[min(94vw,640px)] max-h-[90dvh] flex flex-col overflow-hidden shadow-2xl relative font-sans cursor-default"
              >
                {/* Header */}
                <div className="bg-gradient-to-r from-[#0B1F3A] via-[#12294A] to-[#19355E] border-b-2 border-[#D4AF37]/75 px-5 sm:px-6 py-4 flex items-center justify-between text-white shrink-0">
                  <div className="flex items-center gap-2.5 min-w-0">
                    <div className="min-w-0">
                      <h3 className="text-sm font-display font-bold text-white uppercase tracking-wider truncate">
                        {isAdminOrSuperAdminRole(attendanceEmployee.role)
                          ? `Admin Profile: ${attendanceEmployee.name}`
                          : `Attendance: ${attendanceEmployee.name}`}
                      </h3>
                      <div className="text-[11px] text-slate-300 font-manrope font-semibold tabular-nums mt-0.5 truncate">
                        {attendanceEmployee.id} &bull; {PDF_ROLE_LABELS[attendanceEmployee.role]}
                      </div>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => setAttendanceEmployee(null)}
                    className="p-1 rounded-lg text-slate-300 hover:text-white hover:bg-white/10 transition-colors min-h-[36px] min-w-[36px] flex items-center justify-center cursor-pointer shrink-0"
                    aria-label="Close modal"
                  >
                    <X size={18} />
                  </button>
                </div>

                {/* Body */}
                <div className="p-5 sm:p-6 space-y-4 overflow-y-auto custom-scrollbar flex-1 text-xs font-sans">
                  {/* Employee Identification Card */}
                  <div className="bg-[#FAF8F3]/70 p-3.5 rounded-xl border border-[#E6D5A7]/70 grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
                    <div>
                      <span className="text-[10.5px] font-semibold text-slate-500 uppercase tracking-wider block">Employee</span>
                      <span className="font-bold text-[#0B1F3A] mt-0.5 block">{attendanceEmployee.name}</span>
                    </div>
                    <div>
                      <span className="text-[10.5px] font-semibold text-slate-500 uppercase tracking-wider block">Branch</span>
                      <span className="font-bold text-[#0B1F3A] mt-0.5 block">
                        {resolveBranchName(attendanceEmployee)}
                      </span>
                    </div>
                    <div>
                      <span className="text-[10.5px] font-semibold text-slate-500 uppercase tracking-wider block">Role</span>
                      <span className="font-bold text-[#0B1F3A] mt-0.5 block">
                        {PDF_ROLE_LABELS[attendanceEmployee.role]}
                      </span>
                    </div>
                    <div>
                      <span className="text-[10.5px] font-semibold text-slate-500 uppercase tracking-wider block">Status</span>
                      <span
                        className={`font-bold mt-0.5 block ${
                          attendanceEmployee.status === 'active'
                            ? 'text-emerald-700'
                            : attendanceEmployee.status === 'RELIEVED (INACTIVE)'
                            ? 'text-slate-700'
                            : 'text-amber-700'
                        }`}
                      >
                        {formatStatusLabel(attendanceEmployee.status)}
                      </span>
                    </div>
                  </div>

                  {/* Admin Organization-Wide Authority Summary OR Employee Attendance Breakdown */}
                  {isAdminOrSuperAdminRole(attendanceEmployee.role) ? (
                    <div className="space-y-3">
                      <div className="p-4 rounded-xl bg-[#FAF8F3] border border-[#E6D5A7] flex items-start gap-3">
                        <ShieldCheck size={18} className="text-[#9A7209] shrink-0 mt-0.5" />
                        <div className="space-y-1">
                          <p className="text-xs font-bold text-[#0B1F3A]">
                            System Administrator &bull; Organization-Wide All Branches Authority
                          </p>
                          <p className="text-[11px] text-slate-600 leading-relaxed">
                            Admin and Super Admin accounts operate across All Branches without branch assignment
                            restrictions and are exempt from daily punch-in, GPS tracking, and attendance deductions.
                          </p>
                        </div>
                      </div>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                        <div className="p-3.5 rounded-xl bg-slate-50/70 border border-slate-200/90">
                          <span className="text-[10.5px] font-semibold text-slate-500 uppercase tracking-wider block">
                            Contact Mobile
                          </span>
                          <span className="text-xs font-manrope font-bold tabular-nums text-[#0B1F3A] mt-1 block">
                            {attendanceEmployee.phone || 'Not listed'}
                          </span>
                        </div>
                        <div className="p-3.5 rounded-xl bg-slate-50/70 border border-slate-200/90">
                          <span className="text-[10.5px] font-semibold text-slate-500 uppercase tracking-wider block">
                            Email Address
                          </span>
                          <span className="text-xs font-semibold text-[#0B1F3A] mt-1 block truncate">
                            {attendanceEmployee.email || 'Not listed'}
                          </span>
                        </div>
                      </div>
                    </div>
                  ) : latestAttendance ? (
                    <div className="space-y-3">
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                        <div className="p-3.5 rounded-xl bg-slate-50/70 border border-slate-200/90">
                          <div className="flex items-center gap-1.5 text-[11px] text-slate-500 font-semibold uppercase tracking-wider mb-1">
                            <Clock size={13} className="text-[#9A7209]" />
                            <span>Login Time</span>
                          </div>
                          <div className="text-sm font-manrope font-bold tabular-nums text-[#0B1F3A]">
                            {latestAttendance.loginTime || 'Not available'}
                          </div>
                        </div>

                        <div className="p-3.5 rounded-xl bg-slate-50/70 border border-slate-200/90">
                          <div className="flex items-center gap-1.5 text-[11px] text-slate-500 font-semibold uppercase tracking-wider mb-1">
                            <Clock size={13} className="text-[#9A7209]" />
                            <span>Logout Time</span>
                          </div>
                          <div className="text-sm font-manrope font-bold tabular-nums text-[#0B1F3A]">
                            {latestAttendance.logoutTime || 'Not available'}
                          </div>
                        </div>
                      </div>

                      <div className="p-3.5 rounded-xl bg-slate-50/70 border border-slate-200/90">
                        <div className="flex items-center gap-1.5 text-[11px] text-slate-500 font-semibold uppercase tracking-wider mb-1">
                          <MapPin size={13} className="text-[#9A7209]" />
                          <span>GPS Location</span>
                        </div>
                        <div className="text-xs font-manrope font-semibold tabular-nums text-[#0B1F3A] leading-relaxed">
                          {latestAttendance.gpsLocation || 'Not available'}
                        </div>
                      </div>

                      <div className="p-3.5 rounded-xl bg-slate-50/70 border border-slate-200/90">
                        <div className="flex items-center gap-1.5 text-[11px] text-slate-500 font-semibold uppercase tracking-wider mb-1">
                          <Camera size={13} className="text-[#9A7209]" />
                          <span>Selfie Capture</span>
                        </div>
                        {latestAttendance.selfieAvailable ? (
                          <div className="flex items-center gap-2 text-emerald-700 font-semibold">
                            <ShieldCheck size={16} />
                            <span>Selfie Verified with GPS Punch</span>
                          </div>
                        ) : (
                          <div className="text-xs text-slate-500 font-medium">Selfie not available</div>
                        )}
                      </div>
                    </div>
                  ) : (
                    <div className="p-5 text-center bg-slate-50/70 rounded-xl border border-slate-200/90 text-slate-500">
                      <p className="font-semibold text-xs text-[#0B1F3A]">
                        No attendance records available for this employee
                      </p>
                      <p className="text-[11px] mt-1 text-slate-400">
                        GPS location, selfie, login time, and logout time will appear once attendance
                        is logged.
                      </p>
                    </div>
                  )}

                  {/* Attendance Report (shown for non-Admin employees, or when historical records exist) */}
                  {(!isAdminOrSuperAdminRole(attendanceEmployee.role) || selectedAttendanceRecords.length > 0) && (
                    <div>
                      <h4 className="font-bold text-[#0B1F3A] text-xs uppercase tracking-wider mb-2 flex items-center gap-1.5">
                        <FileText size={13} className="text-[#9A7209]" />
                        <span>Attendance Report</span>
                      </h4>

                      {selectedAttendanceRecords.length === 0 ? (
                        <div className="p-3 bg-slate-50/70 rounded-xl border border-slate-200/90 text-center text-slate-400 text-xs">
                          No report records available.
                        </div>
                      ) : (
                        <div className="border border-slate-200/90 rounded-xl overflow-x-auto custom-scrollbar overscroll-x-contain">
                          <table className="w-full text-left text-xs">
                            <thead>
                              <tr className="bg-[#FAF8F3] text-[#7A5A0B] font-semibold border-b border-[#E6D5A7]/60 text-[10.5px] uppercase tracking-[0.06em]">
                                <th className="py-2.5 px-3 whitespace-nowrap">Date</th>
                                <th className="py-2.5 px-3 whitespace-nowrap">Login</th>
                                <th className="py-2.5 px-3 whitespace-nowrap">Logout</th>
                                <th className="py-2.5 px-3 whitespace-nowrap">Status</th>
                              </tr>
                            </thead>
                            <tbody className="divide-y divide-slate-100">
                              {selectedAttendanceRecords.map((rec) => (
                                <tr key={rec.id} className="hover:bg-[#FAF8F3]/60 transition-colors">
                                  <td className="py-2.5 px-3 font-manrope font-semibold tabular-nums text-[#0B1F3A] whitespace-nowrap">{rec.date}</td>
                                  <td className="py-2.5 px-3 font-manrope tabular-nums whitespace-nowrap">{rec.loginTime}</td>
                                  <td className="py-2.5 px-3 font-manrope tabular-nums whitespace-nowrap">{rec.logoutTime}</td>
                                  <td className="py-2.5 px-3 whitespace-nowrap">
                                    <span
                                      className={`inline-block px-2 py-0.5 rounded-full font-semibold text-[10.5px] border whitespace-nowrap ${
                                        rec.status === 'Present'
                                          ? 'bg-emerald-50 text-emerald-700 border-emerald-200/80'
                                          : 'bg-rose-50 text-rose-700 border-rose-200/80'
                                      }`}
                                    >
                                      {rec.status}
                                    </span>
                                  </td>
                                </tr>
                              ))}
                            </tbody>
                          </table>
                        </div>
                      )}
                    </div>
                  )}

                  {/* Footer */}
                  <div className="flex justify-end pt-3 border-t border-slate-100">
                    <button
                      type="button"
                      onClick={() => setAttendanceEmployee(null)}
                      className="h-10 px-5 rounded-xl bg-white hover:bg-slate-50 text-[#0B1F3A] font-semibold border border-slate-200/90 cursor-pointer text-xs transition-colors"
                    >
                      Close
                    </button>
                  </div>
                </div>
              </motion.div>
            </div>
          )}
        </AnimatePresence>,
        document.body
      )}
    </motion.div>
  );
};

export default EmployeeListPage;
